"""Sharing a shopping list with other accounts of the server: the routes of the shared module teilen
(``vendor/nexteilen``), for the page under ``/api/sharing`` and for a paired iPhone or iPad under
``/api/app/1/sharing`` (``hello.features`` and ``me`` name ``shares``).

``GET people`` (also ``?address=``), ``GET list/{id}`` (the owner's dialog), ``PUT list/{id}/people/{account}``
``{"level": "read" | "edit"}``, ``DELETE list/{id}/people/{account}`` (the own id: leave, 204). nexbasket's side is
``services/teilen_store.py``.
"""

from __future__ import annotations

from fastapi import APIRouter

from ..deps import Account
from ..errors import error
from ..services import teilen_store
from ..vendor import nexteilen
from ..vendor.nexteilen import api as nexteilen_api
from .geraete import APP

teilen_store.configure()


def _viewer(account: Account) -> nexteilen.Viewer:
    return teilen_store.viewer_of(account)


def _refuse(code: str, message: str, status: int, field: str = "") -> Exception:
    return error(code, message, status, field=field or None)


router: APIRouter = nexteilen_api.router(viewer=_viewer, store=teilen_store.browser_store, prefix="/api/sharing",
                                         error=_refuse, on_change=teilen_store.tell)
app: APIRouter = nexteilen_api.router(viewer=_viewer, store=teilen_store.app_store, prefix=f"{APP}/sharing",
                                      error=_refuse, on_change=teilen_store.tell)
