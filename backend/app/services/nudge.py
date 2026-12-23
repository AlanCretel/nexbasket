"""The silent nudge to the iPhone and iPad app: whenever a list an account sees changes (whatever wakes the open
windows, ``services/live.py``), every paired device of the account with a ticket gets one silent push of the kind
``changed`` (``quiet``: no alert, the app wakes in the background, syncs and draws its widgets anew). As nextime's
``apppush``; the owner's wish of 22.12.2026: the number in the widgets must follow without opening the app.

Changes come in bursts: an account is nudged ``DELAY`` seconds after its first change and then at most every ``GAP``
seconds (Apple holds back silent pushes that come too often). It is a nudge, not the data: kept in memory only, a
restart may drop one, and the app still syncs when it opens. The device that made the change is nudged too; it syncs
once more and finds nothing new.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from collections.abc import Callable

from . import geraete, live

logger = logging.getLogger("nexbasket.app")

#: Seconds from the first change of a burst to its nudge, and the least time between two nudges of an account.
DELAY = 5.0
GAP = 30.0
#: The relay takes at most this many characters of ``collapse``.
COLLAPSE_MAX = 64

_lock = threading.Lock()
#: Per account: when its nudge is due (monotonic), and when it was last nudged.
_due: dict[int, float] = {}
_last: dict[int, float] = {}
#: What the clock is; the tests set their own.
clock: Callable[[], float] = time.monotonic


def note(account_ids: set[int], _device: int | None = None) -> None:
    """Something these accounts see changed (called by ``live.publish``)."""
    if not account_ids or not geraete.relay_url():
        return
    now = clock()
    with _lock:
        for account_id in account_ids:
            if account_id not in _due:
                _due[account_id] = max(now + DELAY, _last.get(account_id, -GAP) + GAP)


def register() -> None:
    if note not in live.CHANGED:
        live.CHANGED.append(note)


def collapse(account_id: int) -> str:
    """One mark per account and server: a newer nudge replaces one Apple still holds."""
    return f"nb-{geraete.server_id()}-{account_id}"[:COLLAPSE_MAX]


def flush(now: float | None = None) -> int:
    """Sends the nudges that are due; to how many devices."""
    now = clock() if now is None else now
    with _lock:
        due = sorted(account_id for account_id, at in _due.items() if at <= now)
        for account_id in due:
            _due.pop(account_id, None)
            _last[account_id] = now
    sent = 0
    for account_id in due:
        body = {"type": geraete.CHANGED, "account": account_id, "server": geraete.server_id()}
        sent += geraete.tell(account_id, geraete.CHANGED, body, collapse=collapse(account_id), quiet=True)
    return sent


async def run_forever(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.to_thread(flush)
        except Exception:  # a nudge never stops the server
            logger.exception("App nudges failed")
        try:
            await asyncio.wait_for(stop.wait(), 1.0)
        except TimeoutError:
            continue


def forget() -> None:
    """For the tests."""
    with _lock:
        _due.clear()
        _last.clear()


register()
