"""The widgets of the iPhone and iPad app follow without the app being woken: WidgetKit's own push (iOS 26,
``WidgetPushHandler``). The relay takes ``{ticket, widget: true, collapse}`` and tells iOS only that something changed;
the widget then asks this server itself (``Shared/WidgetLook.swift`` in nexbasket-ios). It works without permission for
notifications and stands beside the silent nudge ``changed`` (``services/nudge.py``), which wakes the app.

Apple gives widgets a budget of these pushes, so none is wasted:

- **Only when what a widget shows changes** (``picture``): what is open on the account's lists and was bought last, the
  lists' names, symbols and colours. Not a note, a shop, "seen" or a word learned.
- **Not to the device that made the change** when nobody else changed anything meanwhile: its app and its widgets draw
  their own steps at once.
- **After ``QUIET`` seconds without another change**, at the latest ``LATEST`` after the first one, and at most every
  ``GAP`` seconds per account. The last change always goes out in the end: what the widgets of a device were last told
  is kept with its ticket (``shown``), so a restart looks once at every device and tells those that are behind.

Only a 410 drops the ticket. What may pass (no connection, 429, 5xx) is tried again after ``GAP``.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..models_basket import ROLE_VIEW, BasketList, Entry, ListMember
from ..models_widget import WidgetPush
from ..vendor.nexgeraete import SWITCH_APP
from ..vendor.nexgeraete.push import COLLAPSE_MAX, TICKET_MAX
from . import geraete, live

logger = logging.getLogger("nexbasket.app")

#: What ``hello`` and ``me`` name while a relay is set: the app brings the ticket of its widgets.
FEATURE = "widget_push"
#: Seconds without another change before the widgets hear of it, and the longest they wait while changes keep coming.
QUIET = 20.0
LATEST = 120.0
#: The least time between two pushes to the widgets of an account.
GAP = 300.0
#: How many of the things bought last a widget shows ("Buy again").
RECENT = 8


@dataclass
class _Waiting:
    first: float
    last: float
    #: Who changed something: a device's id, ``None`` for a browser or somebody else's device.
    by: set[int | None] = field(default_factory=set)


_lock = threading.Lock()
_waiting: dict[int, _Waiting] = {}
_told: dict[int, float] = {}
#: What the clock is; the tests set their own.
clock: Callable[[], float] = time.monotonic


# --- The ticket of a device ---------------------------------------------------------------------------------------


def register(db: Session, device_id: int, account_id: int, ticket: str) -> bool:
    """The widgets of this device hear from now on; False for a ticket nobody could use. One ticket belongs to one
    device of the account: a device paired again brings it along."""
    if not ticket or len(ticket) > TICKET_MAX:
        return False
    row = db.get(WidgetPush, device_id)
    if row is None or row.ticket != ticket:
        db.execute(delete(WidgetPush).where(
            WidgetPush.account_id == account_id,
            or_(WidgetPush.device_id == device_id, WidgetPush.ticket == ticket)))
        db.expire_all()
        db.add(WidgetPush(device_id=device_id, account_id=account_id, ticket=ticket, shown=""))
    db.commit()
    return True


def unregister(db: Session, device_id: int) -> None:
    db.execute(delete(WidgetPush).where(WidgetPush.device_id == device_id))
    db.commit()


# --- What the widgets show ----------------------------------------------------------------------------------------


def picture(db: Session, account_id: int) -> str:
    """A mark of what the widgets of this account show; the same as before: they need not hear of it."""
    member = {one.list_id: one.role for one in
              db.scalars(select(ListMember).where(ListMember.account_id == account_id))}
    lists = db.scalars(select(BasketList).where(or_(BasketList.owner_id == account_id, BasketList.id.in_(member)))
                       .order_by(BasketList.id)).all()

    def thing(entry: Entry) -> list[Any]:
        return [entry.id, entry.label, entry.own_label, entry.item, entry.variant, entry.icon, entry.cat, entry.qty,
                entry.unit]

    found = []
    for row in lists:
        there = db.scalars(select(Entry).where(Entry.list_id == row.id, Entry.done_at.is_(None))
                           .order_by(Entry.added_at, Entry.id))
        bought = db.scalars(select(Entry).where(Entry.list_id == row.id, Entry.done_at.is_not(None))
                            .order_by(Entry.done_at.desc(), Entry.id).limit(RECENT))
        found.append([row.id, row.name, row.icon, row.color, member.get(row.id) == ROLE_VIEW,
                      [thing(entry) for entry in there], [thing(entry) for entry in bought]])
    return hashlib.sha256(json.dumps(found, ensure_ascii=False).encode("utf-8")).hexdigest()


# --- When they hear ------------------------------------------------------------------------------------------------


def note(account_ids: set[int], device: int | None = None) -> None:
    """Something these accounts see changed (called by ``live.publish``), made on ``device`` where a paired one did
    it."""
    if not account_ids or not geraete.relay_url():
        return
    now = clock()
    with _lock:
        for account_id in account_ids:
            waiting = _waiting.setdefault(account_id, _Waiting(first=now, last=now))
            waiting.last = now
            waiting.by.add(device)


def _due(account_id: int, waiting: _Waiting) -> float:
    return max(min(waiting.last + QUIET, waiting.first + LATEST), _told.get(account_id, float("-inf")) + GAP)


def collapse(account_id: int) -> str:
    """One mark per account and server: a newer push takes the place of one Apple still holds."""
    return f"nbw-{geraete.server_id()}-{account_id}"[:COLLAPSE_MAX]


def _keep(db: Session, device_id: int, ticket: str, shown: str) -> None:
    """The widgets behind this ticket know ``shown`` now. By the ticket: while the relay was asked, the device may have
    been disconnected or brought a new one."""
    db.execute(update(WidgetPush).where(WidgetPush.device_id == device_id, WidgetPush.ticket == ticket)
               .values(shown=shown))
    db.commit()


def _tell(account_id: int, by: set[int | None]) -> tuple[int, bool]:
    """Tells the widgets that are behind; how many devices took it, and whether one has to be tried again."""
    sent, again = 0, False
    with SessionLocal() as db:
        rows = db.execute(select(WidgetPush.device_id, WidgetPush.ticket, WidgetPush.shown)
                          .where(WidgetPush.account_id == account_id)).all()
        if not rows:
            return 0, False
        store = geraete.GeraeteStore(db)
        holder = store.holder(account_id)
        relay = geraete.relay_url()
        if holder is None or holder.out or not relay or not store.switch(SWITCH_APP):
            return 0, False
        now = picture(db, account_id)
        for row in rows:
            device_id, ticket, shown = row
            device = store.device(device_id)
            if shown == now or device is None:
                continue
            # "Background sync" switched off on the device: its widgets do not hear either.
            if not device.kinds.get(geraete.CHANGED, True):
                continue
            if by == {device_id} and shown:
                _keep(db, device_id, ticket, now)
                continue
            body = {"ticket": ticket, "widget": True, "collapse": collapse(account_id)}
            try:
                status = geraete.send(f"{relay}/v1/send", body)
            except (OSError, ValueError) as error:
                logger.info("Push to the widgets of one device failed: %s", type(error).__name__)
                again = True
                continue
            if status == 410:
                logger.info("A widget ticket is gone; removing it")
                db.execute(delete(WidgetPush).where(WidgetPush.device_id == device_id, WidgetPush.ticket == ticket))
                db.commit()
            elif status == 429 or status >= 500:
                logger.info("Push to the widgets of one device failed: HTTP %s", status)
                again = True
            else:
                # Refused for good (an older relay): the same push again would hear the same.
                if status == 200:
                    sent += 1
                else:
                    logger.warning("The relay refused a push to widgets: HTTP %s", status)
                _keep(db, device_id, ticket, now)
    if sent:
        logger.info("Push to widgets devices=%s", sent)
    return sent, again


def flush() -> int:
    """Tells what is due; to how many devices."""
    now = clock()
    with _lock:
        due = {account_id: _waiting.pop(account_id) for account_id in
               sorted(one for one, waiting in _waiting.items() if _due(one, waiting) <= now)}
    total = 0
    for account_id, waiting in due.items():
        try:
            sent, again = _tell(account_id, waiting.by)
        except Exception:  # one account never keeps the others waiting
            logger.exception("Telling the widgets of an account failed")
            sent, again = 0, True
        total += sent
        with _lock:
            if sent or again:
                _told[account_id] = now
            if again:
                kept = _waiting.setdefault(account_id, _Waiting(first=now, last=now))
                kept.by |= waiting.by
    return total


def catch_up() -> None:
    """After a start: whatever changed before the server went down and was not told yet is told now."""
    with SessionLocal() as db:
        accounts = set(db.scalars(select(WidgetPush.account_id).distinct()))
    note(accounts)


async def run_forever(stop: asyncio.Event) -> None:
    try:
        await asyncio.to_thread(catch_up)
    except Exception:
        logger.exception("Looking for widgets that are behind failed")
    while not stop.is_set():
        try:
            await asyncio.to_thread(flush)
        except Exception:  # a push never stops the server
            logger.exception("Telling the widgets failed")
        try:
            await asyncio.wait_for(stop.wait(), 1.0)
        except TimeoutError:
            continue


def forget() -> None:
    """For the tests."""
    with _lock:
        _waiting.clear()
        _told.clear()


if note not in live.CHANGED:
    live.CHANGED.append(note)


__all__ = ["FEATURE", "GAP", "LATEST", "QUIET", "catch_up", "collapse", "flush", "forget", "note", "picture",
           "register", "run_forever", "unregister"]
