"""Changes reach every open window at once: one stream of Server-Sent Events per window.

A change only says which list changed; the window asks for the list again. That keeps the stream small, and a
window that missed something (asleep, offline) is right again with its next request.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from collections import defaultdict
from collections.abc import Callable

_lock = threading.Lock()
_queues: dict[int, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]]] = defaultdict(set)

#: A window that does not read is dropped from the queue's end instead of filling the memory.
QUEUE_SIZE = 100


def subscribe(account_id: int) -> tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]:
    pair = (asyncio.get_running_loop(), asyncio.Queue[str](QUEUE_SIZE))
    with _lock:
        _queues[account_id].add(pair)
    return pair


def unsubscribe(account_id: int, pair: tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]) -> None:
    with _lock:
        _queues[account_id].discard(pair)
        if not _queues[account_id]:
            del _queues[account_id]


def _put(queue: asyncio.Queue[str], text: str) -> None:
    try:
        queue.put_nowait(text)
    except asyncio.QueueFull:
        pass


#: Called with the accounts on every change they hear of, outside the lock (the iPhone app's nudge,
#: ``services/nudge.py``, and the push to its widgets, ``services/widget_push.py``), with the paired device that made
#: the change, ``None`` for a browser.
CHANGED: list[Callable[[set[int], int | None], None]] = []


def publish(account_ids: set[int], list_id: int, kind: str, by: int | None = None, origin: str = "",
            device: int | None = None) -> None:
    """Tell every window of these accounts that ``list_id`` changed. Safe from any thread."""
    for callback in CHANGED:
        try:
            callback(set(account_ids), device)
        except Exception:  # a listener never stops a change from being told
            logging.getLogger("nexbasket.live").exception("A listener of changes failed")
    text = json.dumps({"list": list_id, "kind": kind, "by": by, "origin": origin})
    with _lock:
        targets = [pair for account_id in account_ids for pair in _queues.get(account_id, ())]
    for loop, queue in targets:
        try:
            loop.call_soon_threadsafe(_put, queue, text)
        except RuntimeError:
            # The loop of a window that just closed.
            continue
