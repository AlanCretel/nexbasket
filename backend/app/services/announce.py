"""The notification "Anna put milk, eggs and 12 more on Groceries" to the others who share a list (kind ``added`` of
``services/geraete.py``).

Somebody who plans the week's shopping puts on dozens of things. So nothing goes out at once: what one person puts on
one list is collected and told in one line, once that person has put nothing more on it for ``QUIET`` (five minutes),
at the latest ``LATEST`` (thirty minutes) after the first thing.

- **What counts** is what stands on the list anew for the others: something added (typed, picked, "buy again", from a
  widget), moved there from another list, or wanted anew long after it was bought. Not: a quantity that went up, or a
  tick taken back as a slip. The routes call ``note`` in the transaction of the change itself.
- **What is told** is right when it goes out, not when it was written: only what is still open on that list, with the
  label it has now. For each person only what came after they last looked at the list and after they joined it; nobody
  hears their own, a list they keep quiet or one they no longer share. Nothing left to tell: nothing goes out.
- **A restart loses nothing and tells nothing twice.** What waits is in the table ``announcements``; it leaves the
  table in one transaction before the message goes out.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..models import Account, utcnow
from ..models_basket import Announcement, BasketList, Entry, ListMember
from ..security import account_out
from ..vendor import nexgeraete
from . import geraete

logger = logging.getLogger("nexbasket.app")

#: So long the person must have put nothing more on the list before the others hear of it.
QUIET = timedelta(minutes=5)
#: And so long after the first thing they hear of it in any case.
LATEST = timedelta(minutes=30)
#: What waited longer than this (the server was off for days, or a backup was put back) is no news any more.
STALE = timedelta(days=1)
#: Seconds between two looks at what waits.
EVERY = 10.0


def note(db: Session, row: BasketList, by: int, entry_id: str) -> None:
    """``by`` put this entry on the list. Saved with the caller's own ``commit``; nothing while no relay is named or
    nobody shares the list."""
    if not geraete.relay_url():
        return
    if row.owner_id == by and db.scalar(select(ListMember.id).where(ListMember.list_id == row.id).limit(1)) is None:
        return
    db.add(Announcement(list_id=row.id, by=by, entry_id=entry_id, at=utcnow()))


def _due(waiting: list[Announcement], now: datetime) -> bool:
    times = [one.at for one in waiting]
    return now - max(times) >= QUIET or now - min(times) >= LATEST


def _people(db: Session, row: BasketList) -> dict[int, datetime | None]:
    """Everybody on the list and since when things on it are news to them: their last look or, for a member who never
    looked, the moment they joined."""
    people: dict[int, datetime | None] = {row.owner_id: row.owner_seen_at}
    for member in db.scalars(select(ListMember).where(ListMember.list_id == row.id)):
        people[member.account_id] = max(member.added_at, member.seen_at or member.added_at)
    return people


def _messages(db: Session, list_id: int, by: int, waiting: list[Announcement]) -> list[tuple[int, dict[str, object]]]:
    """Who hears what about these waiting things, as it stands now."""
    row = db.get(BasketList, list_id)
    author = db.get(Account, by)
    if row is None or author is None:
        return []
    there = {entry.id: entry.label for entry in db.scalars(
        select(Entry).where(Entry.list_id == list_id, Entry.done_at.is_(None)))}
    news = [(one.at, there[one.entry_id]) for one in waiting if one.entry_id in there]
    found = []
    for account_id, since in sorted(_people(db, row).items()):
        account = db.get(Account, account_id)
        if (account_id == by or account is None or account_out(account)
                or list_id in geraete.quiet_lists(account)):
            continue
        things = list(dict.fromkeys(label for at, label in news if since is None or at > since))
        if not things:
            continue
        text = geraete.line(geraete.language_of(account), author.shown_name, things, row.name)
        found.append((account_id, nexgeraete.push.message(geraete.ADDED, row.name, text, list=list_id)))
    return found


def flush(now: datetime | None = None) -> int:
    """Tells what is due; to how many devices."""
    now = now or utcnow()
    messages: list[tuple[int, dict[str, object]]] = []
    with SessionLocal() as db:
        bundles: dict[tuple[int, int], list[Announcement]] = defaultdict(list)
        for one in db.scalars(select(Announcement).order_by(Announcement.id)):
            bundles[(one.list_id, one.by)].append(one)
        told: list[int] = []
        for (list_id, by), waiting in bundles.items():
            if not _due(waiting, now):
                continue
            told += [one.id for one in waiting]
            messages += _messages(db, list_id, by, [one for one in waiting if now - one.at < STALE])
        if not told:
            return 0
        # Out of the table before anything goes out: whatever happens now, nobody hears it twice.
        for start in range(0, len(told), 500):
            db.execute(delete(Announcement).where(Announcement.id.in_(told[start:start + 500])))
        db.commit()
    # No ``collapse``: a second message about a list joins the first in its stack on the device (one thread per list)
    # instead of taking its place, or what the first one named would be lost.
    return sum(geraete.tell(account_id, geraete.ADDED, body) for account_id, body in messages)


async def run_forever(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), EVERY)
        except TimeoutError:
            pass
        else:
            return
        try:
            await asyncio.to_thread(flush)
        except Exception:  # what could not be told now is still in the table
            logger.exception("Telling what is new on shared lists failed")


__all__ = ["EVERY", "LATEST", "QUIET", "STALE", "flush", "note", "run_forever"]
