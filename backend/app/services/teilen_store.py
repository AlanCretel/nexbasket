"""The shared module teilen (``vendor/nexteilen``) over nexbasket's own tables: a shopping list is the thing (kind
``list``), its owner is ``lists.owner_id``, ``list_members`` holds who has it and with which role, the accounts of the
server are the people.

- **Levels:** the module's ``read`` and ``edit``. The table keeps nexbasket's own roles ``view`` and ``edit``
  (``LEVEL_OF``), which ``/lists`` answers and the iPhone app reads. No ``manage``: only the owner shares a list.
- **No link for guests, no handover.** A list is shared with accounts of this server only, and the lists of a deleted
  account go with it (``basket_accounts``). The store still answers the module's questions about a guest link.
- **Mail** "X shared the shopping list … with you" for a new share, on from the start; each person switches it off for
  itself on My account › Notifications (``preferences["share_mail"]``). Nothing on a changed level, a share taken back
  or a person leaving.
- **The live stream** hears every change after it is saved (``tell``): the owner and everybody on the list "the list
  changed", whoever is off it now "the list is gone".
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, tzinfo
from typing import Any

from fastapi import Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..models import OPERATOR, Account
from ..models_basket import ROLE_EDIT, ROLE_VIEW, BasketList, ListMember
from ..security import account_out, decrypt_secret, encrypt_secret
from ..vendor import nexpost, nexteilen
from . import live, settings_service
from .post_store import PostStore

KIND = "list"
#: Where the button of the mail leads: the list's page.
LINK = "/l/{id}"
#: The stored role of a member and the module's level.
LEVEL_OF = {ROLE_VIEW: nexteilen.READ, ROLE_EDIT: nexteilen.EDIT}
ROLE_OF = {level: role for role, level in LEVEL_OF.items()}
#: The context of a sealed token (no list has a link for guests; the store still answers the module).
TOKEN_CONTEXT = "nexbasket-share-link"
#: Profile pictures: the page's address, and the one a paired device's key opens.
PICTURES = "/api/avatars"
APP_PICTURES = "/api/app/1/avatars"


def configure() -> None:
    nexteilen.configure(nexteilen.AppConfig(
        app_name="nexbasket",
        kinds=(nexteilen.Kind(
            KIND,
            levels=(nexteilen.READ, nexteilen.EDIT),
            guest=False,
            # Who only reads a shopping list cannot tick anything off, so the dialog starts with edit.
            default_level=nexteilen.EDIT,
            phrase={"de": "die Einkaufsliste „{name}“", "en": "the shopping list “{name}”",
                    "fr": "la liste de courses « {name} »"},
            thing_id=int,
        ),),
    ))


class TeilenStore:
    """``nexteilen.Store`` inside one session. ``app`` true: asked by a paired device, whose key opens the pictures
    under ``/api/app/1`` only. ``origin`` the tab that asks, for the live stream."""

    def __init__(self, db: Session, *, base: str = "", app: bool = False, origin: str = "") -> None:
        self.db = db
        self.base = base
        self.app = app
        self.origin = origin
        #: Whose share ended here; they hear it once it is saved (``tell``).
        self.ended: set[int] = set()
        self._post: PostStore | None = None

    # --- Things and shares --------------------------------------------------------------------------------------

    def _member(self, list_id: int, account_id: int) -> ListMember | None:
        return self.db.scalar(select(ListMember).where(ListMember.list_id == list_id,
                                                       ListMember.account_id == account_id))

    def thing(self, kind: str, thing_id: Any) -> nexteilen.Thing | None:
        row = self.db.get(BasketList, int(thing_id)) if kind == KIND else None
        if row is None:
            return None
        return nexteilen.Thing(kind=KIND, id=row.id, name=row.name, owner=row.owner_id, link=LINK.format(id=row.id))

    def shares(self, kind: str, thing_id: Any) -> list[nexteilen.Share]:
        if kind != KIND:
            return []
        rows = self.db.scalars(select(ListMember).where(ListMember.list_id == int(thing_id))
                               .order_by(ListMember.added_at, ListMember.id))
        return [nexteilen.Share(account=row.account_id, level=LEVEL_OF[row.role], since=row.added_at) for row in rows]

    def set_share(self, kind: str, thing_id: Any, account: Any, level: str, change: nexteilen.Change) -> None:
        member = self._member(int(thing_id), int(account))
        if member is None:
            self.db.add(ListMember(list_id=int(thing_id), account_id=int(account), role=ROLE_OF[level]))
        else:
            member.role = ROLE_OF[level]
        self.db.flush()

    def remove_share(self, kind: str, thing_id: Any, account: Any, change: nexteilen.Change) -> None:
        self.db.execute(delete(ListMember).where(ListMember.list_id == int(thing_id),
                                                 ListMember.account_id == int(account)))
        self.ended.add(int(account))

    # --- People -----------------------------------------------------------------------------------------------

    def _person(self, row: Account) -> nexteilen.Person:
        gone = account_out(row)
        picture = ""
        if row.avatar_at is not None and not gone:
            picture = f"{APP_PICTURES if self.app else PICTURES}/{row.id}?v={int(row.avatar_at.timestamp())}"
        return nexteilen.Person(id=row.id, name=row.shown_name, picture=picture, blocked=gone)

    def people(self) -> list[nexteilen.Person]:
        return [self._person(row) for row in self.db.scalars(select(Account).where(Account.deleted_at.is_(None)))]

    def person(self, account: Any) -> nexteilen.Person | None:
        row = self.db.get(Account, int(account))
        return self._person(row) if row is not None else None

    def person_by_address(self, address: str) -> nexteilen.Person | None:
        rows = self.db.scalars(select(Account).where(func.lower(Account.email) == address.strip().lower(),
                                                     Account.deleted_at.is_(None))).all()
        return self._person(rows[0]) if len(rows) == 1 else None

    # --- A link for guests: no list has one ----------------------------------------------------------------------

    def guest_link(self, kind: str, thing_id: Any) -> nexteilen.GuestLink | None:
        return None

    def save_guest_link(self, kind: str, thing_id: Any, link: nexteilen.GuestLink) -> None:
        raise RuntimeError("lists have no link for guests")

    def remove_guest_link(self, kind: str, thing_id: Any) -> None:
        return None

    def guest_link_by_hash(self, token_hash: str) -> tuple[str, Any, nexteilen.GuestLink] | None:
        return None

    def guest_links_allowed(self) -> bool:
        return False

    def seal(self, text: str) -> str:
        return encrypt_secret(text, TOKEN_CONTEXT)

    def unseal(self, sealed: str) -> str:
        return decrypt_secret(sealed, TOKEN_CONTEXT)

    def time_zone(self, account: Any) -> tzinfo:
        # nexbasket keeps no time zone per account; only a guest link's last day would need one.
        return UTC

    def base_url(self) -> str:
        return self.base

    # --- Mail ---------------------------------------------------------------------------------------------------

    def _post_store(self) -> PostStore:
        self._post = self._post or PostStore(self.db)
        return self._post

    def share_mail(self, account: Any) -> bool:
        row = self.db.get(Account, int(account))
        return row is None or share_mail_of(row)

    def notify(self, account: Any) -> Any:
        return self._post_store().recipient(account)

    def send(self, letter: Any) -> None:
        nexpost.outbox.queue(self._post_store(), letter)

    def commit(self) -> None:
        self.db.commit()


def share_mail_of(account: Account) -> bool:
    """Whether the account wants the mail of a new share: on until it switched it off (only an explicit ``False`` in
    its preferences counts)."""
    preferences = account.preferences if isinstance(account.preferences, dict) else {}
    return preferences.get("share_mail") is not False


def set_share_mail(account: Account, on: bool) -> None:
    account.preferences = {**(account.preferences if isinstance(account.preferences, dict) else {}), "share_mail": on}


def _store(request: Request, *, app: bool) -> Iterator[TeilenStore]:
    with SessionLocal() as db:
        yield TeilenStore(db, base=settings_service.public_url(db) or str(request.base_url).rstrip("/"), app=app,
                          origin=request.headers.get("x-nexbasket-client", "")[:64])


def browser_store(request: Request) -> Iterator[TeilenStore]:
    """The dependency of the module's routes for the page: a store over a session of its own."""
    yield from _store(request, app=False)


def app_store(request: Request) -> Iterator[TeilenStore]:
    """The same for a paired device."""
    yield from _store(request, app=True)


def viewer_of(account: Account) -> nexteilen.Viewer:
    return nexteilen.Viewer(id=account.id, operator=account.role == OPERATOR, language=account.language or "")


def tell(store: TeilenStore, viewer: nexteilen.Viewer, kind: str, thing_id: Any) -> None:
    """After a change is saved (the module's ``on_change``): the owner and everybody on the list load it anew; for
    whoever was taken off or left, the list is gone from every open window and device."""
    row = store.db.get(BasketList, int(thing_id))
    if row is not None:
        audience = {row.owner_id, *(share.account for share in store.shares(kind, thing_id))}
        live.publish(audience, row.id, "list", viewer.id, store.origin)
    if store.ended:
        live.publish(store.ended, int(thing_id), "gone", viewer.id, store.origin)
