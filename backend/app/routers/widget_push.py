"""``PUT`` and ``DELETE /api/app/1/widgets/push``: where the widgets of a paired device hear that something changed
(``services/widget_push.py``). A server that offers it names ``widget_push`` in ``hello`` and ``me``."""

from __future__ import annotations

from fastapi import APIRouter, Response
from pydantic import BaseModel

from ..deps import DbSession
from ..errors import error
from ..services import widget_push
from .geraete import APP, Device

app = APIRouter(prefix=APP, tags=["app"], include_in_schema=False)


class TicketIn(BaseModel):
    ticket: str


@app.put("/widgets/push", summary="The relay's ticket for this device's widgets", status_code=204)
def put_ticket(payload: TicketIn, caller: Device, db: DbSession) -> Response:
    if not widget_push.register(db, int(caller.device.id), int(caller.holder.id), payload.ticket):
        raise error("invalid_input", "The ticket is not usable.", 422)
    return Response(status_code=204)


@app.delete("/widgets/push", summary="No widget on this device any more", status_code=204)
def drop_ticket(caller: Device, db: DbSession) -> Response:
    widget_push.unregister(db, int(caller.device.id))
    return Response(status_code=204)
