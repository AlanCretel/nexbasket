"""nexbasket's side of the shared module teilen (``services/teilen_store.py``, ``routers/sharing.py``): what the lists
answer after sharing, who hears it on the live stream, the pictures' addresses, the mail. What sharing itself does is
the module's contract (``tests/nexteilen``)."""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db import SessionLocal
from app.main import app
from app.models import Account, utcnow
from app.models_accounts import MailOutbox
from app.models_basket import ListMember
from app.services import live

from .conftest import make_account, new_client, pair_device, share_list


def _list(client: TestClient, name: str = "Groceries") -> int:
    return client.post("/api/lists", json={"name": name}).json()["id"]


def _device(account: Account) -> TestClient:
    key = pair_device(account.id)
    return TestClient(app, base_url="http://testserver", headers={"Authorization": f"Bearer {key}"})


@pytest.fixture
def heard(monkeypatch: pytest.MonkeyPatch) -> list[tuple[set[int], int, str, int | None, str]]:
    """What the live stream is told: whom, which list, what, by whom, from which tab."""
    found: list[tuple[set[int], int, str, int | None, str]] = []

    def publish(account_ids: set[int], list_id: int, kind: str, by: int | None = None, origin: str = "",
                device: int | None = None) -> None:
        found.append((set(account_ids), list_id, kind, by, origin))

    monkeypatch.setattr(live, "publish", publish)
    return found


def test_the_lists_keep_their_roles_and_members(client: TestClient, account: Account) -> None:
    anna, ben = make_account("anna"), make_account("ben")
    list_id = _list(client)
    share_list(client, list_id, anna, "edit")
    dialog = share_list(client, list_id, ben, "read")
    assert [(row["person"]["name"], row["level"]) for row in dialog["people"]] == [("Anna", "edit"), ("Ben", "read")]
    for person, role in ((account, "owner"), (anna, "edit"), (ben, "view")):
        with new_client(person) as browser:
            shown = browser.get("/api/lists").json()[0]
        assert shown["role"] == role
        assert [(member["id"], member["role"]) for member in shown["members"]] == [
            (account.id, "owner"), (anna.id, "edit"), (ben.id, "view")]
        assert set(shown["members"][0]) == {"id", "name", "display_name", "avatar_at", "role"}


def test_the_dialog_starts_with_edit_in_the_browser_and_on_a_device(client: TestClient, account: Account) -> None:
    list_id = _list(client)
    for shown in (client.get(f"/api/sharing/list/{list_id}"),
                  _device(account).get(f"/api/app/1/sharing/list/{list_id}")):
        assert shown.json()["default_level"] == "edit"
        assert shown.json()["levels"] == ["read", "edit"], "reading only stays a choice"


def test_another_level_keeps_what_the_member_has_seen(client: TestClient, account: Account) -> None:
    anna = make_account("anna")
    list_id = _list(client)
    share_list(client, list_id, anna, "edit")
    with new_client(anna) as browser:
        browser.post(f"/api/lists/{list_id}/seen")
    with SessionLocal() as db:
        seen = db.query(ListMember).one().seen_at
    share_list(client, list_id, anna, "read")
    with SessionLocal() as db:
        member = db.query(ListMember).one()
        assert (member.role, member.seen_at) == ("view", seen) and seen is not None


def test_everybody_on_the_list_hears_a_change_and_the_one_taken_off_that_it_is_gone(
        client: TestClient, account: Account, heard: list[Any]) -> None:
    anna, ben = make_account("anna"), make_account("ben")
    list_id = _list(client)
    share_list(client, list_id, anna)
    heard.clear()
    tab = client.headers["X-Nexbasket-Client"]
    share_list(client, list_id, ben)
    assert heard == [({account.id, anna.id, ben.id}, list_id, "list", account.id, tab)]
    heard.clear()
    share_list(client, list_id, ben, "read")
    assert heard == [({account.id, anna.id, ben.id}, list_id, "list", account.id, tab)]
    heard.clear()
    # The same once more changes nothing and tells nobody.
    share_list(client, list_id, ben, "read")
    assert heard == []
    assert client.delete(f"/api/sharing/list/{list_id}/people/{ben.id}").status_code == 200
    assert heard == [({account.id, anna.id}, list_id, "list", account.id, tab),
                     ({ben.id}, list_id, "gone", account.id, tab)]


def test_a_member_leaves_from_its_device_and_the_others_hear_it(client: TestClient, account: Account,
                                                                heard: list[Any]) -> None:
    anna = make_account("anna")
    list_id = _list(client)
    share_list(client, list_id, anna)
    heard.clear()
    with _device(anna) as device:
        # Who else has the list is the owner's to see; leaving needs no look at it.
        refused = device.get(f"/api/app/1/sharing/list/{list_id}")
        assert (refused.status_code, refused.json()["detail"]["code"]) == (403, "share_not_allowed")
        left = device.delete(f"/api/app/1/sharing/list/{list_id}/people/{anna.id}")
        assert (left.status_code, left.content) == (204, b"")
        assert device.get("/api/app/1/lists").json() == []
    assert heard == [({account.id}, list_id, "list", anna.id, ""), ({anna.id}, list_id, "gone", anna.id, "")]


def test_the_stream_itself_carries_it(client: TestClient, account: Account) -> None:
    """Not only the call: the queue of an open window of the one taken off."""
    import asyncio

    from app.services import teilen_store
    from app.vendor import nexteilen

    anna = make_account("anna")
    list_id = _list(client)
    share_list(client, list_id, anna)

    async def run() -> dict[str, Any]:
        pair = live.subscribe(anna.id)
        try:
            with SessionLocal() as db:
                store = teilen_store.TeilenStore(db, origin="tab-one")
                viewer = nexteilen.Viewer(id=account.id)
                nexteilen.rules.unshare(store, viewer, "list", list_id, anna.id)
                store.commit()
                teilen_store.tell(store, viewer, "list", list_id)
            return json.loads(await asyncio.wait_for(pair[1].get(), 2))
        finally:
            live.unsubscribe(anna.id, pair)

    assert asyncio.run(run()) == {"list": list_id, "kind": "gone", "by": account.id, "origin": "tab-one"}


def test_a_picture_has_the_address_its_reader_can_open(client: TestClient, account: Account) -> None:
    anna = make_account("anna")
    with SessionLocal() as db:
        row = db.get(Account, anna.id)
        assert row is not None
        row.avatar, row.avatar_at = b"webp", utcnow()
        db.commit()
    for reader, prefix in ((client, "/api"), (_device(account), "/api/app/1")):
        people = reader.get(f"{prefix}/sharing/people").json()["people"]
        picture = people[0]["picture"]
        assert picture.startswith(f"{prefix}/avatars/{anna.id}?v=")
        assert reader.get(picture).status_code == 200


def test_the_mail_names_the_list_in_the_words_of_nexbasket(client: TestClient, account: Account) -> None:
    anna, ben = make_account("anna"), make_account("ben")
    with SessionLocal() as db:
        found = db.get(Account, anna.id)
        assert found is not None
        found.language = "de"
        db.commit()
    client.put("/api/settings", json={"public_url": "https://basket.example.com"})
    list_id = _list(client, "Party")
    share_list(client, list_id, anna)
    with new_client(ben) as browser:
        assert browser.get("/api/auth/me").json()["share_mail"] is True
        assert browser.put("/api/me/share-mail", json={"on": False}).json()["share_mail"] is False
        assert browser.get("/api/auth/me").json()["share_mail"] is False
    share_list(client, list_id, ben)
    with SessionLocal() as db:
        letters = [json.loads(row.letter) for row in db.query(MailOutbox)]
    assert len(letters) == 1
    text = json.dumps(letters[0], ensure_ascii=False)
    assert "Tester hat „Party“ mit dir geteilt" in text
    assert "die Einkaufsliste „Party“" in text
    assert f"https://basket.example.com/l/{list_id}" in text


def test_the_choice_of_the_mail_leaves_the_other_preferences_alone(client: TestClient, account: Account) -> None:
    list_id = _list(client)
    with _device(account) as device:
        device.put(f"/api/app/1/lists/{list_id}/quiet", json={"quiet": True})
        client.put("/api/me/share-mail", json={"on": False})
        assert device.get("/api/app/1/me").json()["profile"]["quiet_lists"] == [list_id]


def test_the_routes_of_before_are_gone(client: TestClient, account: Account) -> None:
    anna = make_account("anna")
    list_id = _list(client)
    assert client.get("/api/people").status_code == 404
    assert client.post(f"/api/lists/{list_id}/members", json={"account_id": anna.id}).status_code == 404
    assert client.delete(f"/api/lists/{list_id}/members/{anna.id}").status_code == 404
    assert len(client.get("/api/lists").json()[0]["members"]) == 1
