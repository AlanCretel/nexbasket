"""nexteilen contract tests: nexbasket's adapter (copied once from the module's template, now nexbasket's file).

The contract tests in ``backend/tests/nexteilen/`` run the module inside nexbasket: its real app (``app.main``), its
browser sessions and paired devices, its ``TeilenStore`` over ``lists`` and ``list_members``
(``app/services/teilen_store.py``). The thing is a shopping list (``read``/``edit``), what a person sees is
``GET /api/lists``. No list has a link for guests, and nothing is handed over.

The database is the one of the test session (``tests/conftest.py`` empties it before every test).
"""

from __future__ import annotations

import itertools
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from teilen_contract import StandardAdapter

from tests.conftest import make_account, new_client, pair_device

#: The accounts of the contract: username and role. The owner is an operator, as whoever set the server up.
ROLES = {"owner": ("olga", "operator"), "friend": ("finn", "member"), "other": ("ana", "member")}
_names = itertools.count(1)


class Adapter(StandardAdapter):
    package = "app.vendor.nexteilen"
    post_package = "app.vendor.nexpost"
    prefix = "/api/sharing"
    app_prefix: str | None = "/api/app/1/sharing"
    hello: str | None = "/api/app/1/hello"
    has_owner = True
    words_places: tuple[str, ...] = ("frontend/src",)
    old_words_kept: tuple[tuple[str, str, str], ...] = ()
    hands_over = False

    def start(self) -> None:
        self.accounts = {role: make_account(name, rank) for role, (name, rank) in ROLES.items()}
        self.clients: list[Any] = []

    def stop(self) -> None:
        for client in self.clients:
            client.close()

    def client(self, role: str) -> Any:
        made = new_client(self.accounts.get(role))
        self.clients.append(made)
        return made

    def device(self, role: str) -> Any:
        from fastapi.testclient import TestClient

        from app.main import app

        key = pair_device(self.accounts[role].id)
        made = TestClient(app, base_url="http://testserver", headers={"Authorization": f"Bearer {key}"})
        self.clients.append(made)
        return made

    def account_id(self, role: str) -> Any:
        return self.accounts[role].id

    def address(self, role: str) -> str:
        return self.accounts[role].email

    def thing(self) -> tuple[str, Any]:
        made = self.client("owner").post("/api/lists", json={"name": f"Groceries {next(_names)}"})
        assert made.status_code == 201, made.text
        return "list", made.json()["id"]

    def sees(self, role: str, kind: str, thing_id: Any) -> bool:
        listed = self.client(role).get("/api/lists")
        assert listed.status_code == 200, listed.text
        return any(row["id"] == thing_id for row in listed.json())

    def switch_share_mail(self, role: str, on: bool) -> None:
        answer = self.client(role).put("/api/me/share-mail", json={"on": on})
        assert answer.status_code == 200, answer.text
        assert answer.json()["share_mail"] is on

    def block(self, role: str) -> None:
        self._block(role, True)

    def unblock(self, role: str) -> None:
        self._block(role, False)

    def _block(self, role: str, blocked: bool) -> None:
        from app.db import SessionLocal
        from app.models import Account, utcnow

        with SessionLocal() as db:
            row = db.get(Account, self.accounts[role].id)
            assert row is not None
            row.blocked_at = utcnow() if blocked else None
            db.commit()

    @contextmanager
    def store(self) -> Iterator[Any]:
        from app.db import SessionLocal
        from app.services.teilen_store import TeilenStore

        with SessionLocal() as db:
            yield TeilenStore(db, base="https://basket.example.com")
