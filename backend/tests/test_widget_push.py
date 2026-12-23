"""The push to the app's widgets (``services/widget_push.py``, ``routers/widget_push.py``): the ticket of a device, when
its widgets hear, and how few of these pushes there are."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db import SessionLocal
from app.main import app
from app.models import Account, AppDevice, utcnow
from app.models_widget import WidgetPush
from app.services import geraete, widget_push
from tests.conftest import make_account, new_client, share_list
from tests.test_app1 import app_client, pair


class Relay:
    """What went out, and what the relay answers."""

    def __init__(self) -> None:
        self.posts: list[dict[str, Any]] = []
        self.status = 200
        self.now = 1000.0
        self.error: Exception | None = None

    def send(self, url: str, body: dict[str, Any]) -> int:
        assert url == "https://relay.example/v1/send"
        self.posts.append(body)
        if self.error is not None:
            raise self.error
        return self.status

    def after(self, seconds: float) -> int:
        self.now += seconds
        return widget_push.flush()

    def tickets(self) -> list[str]:
        """The tickets told since the last look."""
        found = [post["ticket"] for post in self.posts]
        self.posts.clear()
        return found


@pytest.fixture
def relay(monkeypatch: pytest.MonkeyPatch) -> Iterator[Relay]:
    found = Relay()
    monkeypatch.setattr(geraete, "relay_url", lambda: "https://relay.example")
    monkeypatch.setattr(geraete.Hooks, "send", staticmethod(found.send))
    monkeypatch.setattr(widget_push, "clock", lambda: found.now)
    widget_push.forget()
    yield found
    widget_push.forget()


def phone(account: Account, ticket: str, name: str = "Kims iPhone") -> TestClient:
    device = app_client(pair(account, name))
    assert device.put("/api/app/1/widgets/push", json={"ticket": ticket}).status_code == 204
    return device


def new_list(client: TestClient, name: str = "Groceries") -> int:
    return client.post("/api/lists", json={"name": name}).json()["id"]


def put(client: TestClient, list_id: int, label: str, base: str = "/api") -> str:
    answer = client.post(f"{base}/lists/{list_id}/entries", json={"label": label, "icon": "other", "cat": "other"})
    assert answer.status_code == 200, answer.text
    return answer.json()["entry"]["id"]


def tickets_kept() -> dict[int, str]:
    with SessionLocal() as db:
        return {row.device_id: row.ticket for row in db.query(WidgetPush)}


# --- What the server offers ----------------------------------------------------------------------------------------


def test_the_way_is_named_only_while_there_is_a_relay(monkeypatch: pytest.MonkeyPatch) -> None:
    with TestClient(app) as client:
        monkeypatch.setattr(geraete, "relay_url", lambda: "https://relay.example")
        assert "widget_push" in client.get("/api/app/1/hello").json()["features"]
        monkeypatch.setattr(geraete, "relay_url", lambda: "")
        assert "widget_push" not in client.get("/api/app/1/hello").json()["features"]


def test_only_a_paired_device_brings_a_ticket(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser:
        assert browser.put("/api/app/1/widgets/push", json={"ticket": "w1"}).status_code == 401
        assert browser.delete("/api/app/1/widgets/push").status_code == 401
    with app_client(pair(kim)) as device:
        for bad in ("", "x" * 2001):
            answer = device.put("/api/app/1/widgets/push", json={"ticket": bad})
            assert answer.status_code == 422
            assert answer.json()["detail"]["code"] == "invalid_input"
    assert tickets_kept() == {}


# --- The push ------------------------------------------------------------------------------------------------------


def test_the_widgets_of_everybody_on_the_list_hear_nothing_but_that(relay: Relay) -> None:
    kim, anna, olli = make_account("kim"), make_account("anna"), make_account("olli")
    with new_client(anna) as browser, phone(kim, "w-kim"), phone(anna, "w-anna"), phone(olli, "w-olli"):
        shared = new_list(browser)
        share_list(browser, shared, kim)
        put(browser, shared, "Milch")
        assert relay.after(widget_push.QUIET - 1) == 0
        assert relay.after(1) == 2
        assert sorted(relay.posts, key=lambda post: post["ticket"]) == [
            {"ticket": "w-anna", "widget": True, "collapse": widget_push.collapse(anna.id)},
            {"ticket": "w-kim", "widget": True, "collapse": widget_push.collapse(kim.id)},
        ]
        assert all(len(post["collapse"]) <= 64 for post in relay.posts)


def test_a_burst_is_one_push_and_the_last_change_follows(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        groceries = new_list(browser)
        for label in ("Milch", "Eier", "Brot"):
            put(browser, groceries, label)
            assert relay.after(10) == 0, "somebody is still at it"
        assert relay.after(10) == 1
        relay.tickets()
        # The next change waits for the distance, however quiet it is, and then goes out.
        put(browser, groceries, "Tee")
        assert relay.after(widget_push.QUIET) == 0
        assert relay.after(widget_push.GAP - widget_push.QUIET - 1) == 0
        assert relay.after(1) == 1
        assert relay.after(widget_push.GAP * 3) == 0, "once"


def test_who_never_stops_is_heard_in_between(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        groceries = new_list(browser)
        sent = 0
        for turn in range(int(widget_push.LATEST // 10) + 1):
            put(browser, groceries, f"Ding {turn}")
            sent += relay.after(10)
        assert sent == 1


def test_only_what_a_widget_shows_counts(relay: Relay) -> None:
    kim, anna = make_account("kim"), make_account("anna")
    with new_client(anna) as browser, new_client(kim) as other, phone(kim, "w-kim"):
        groceries = new_list(browser)
        share_list(browser, groceries, kim)
        milk = put(browser, groceries, "Milch")
        relay.after(widget_push.QUIET)
        assert relay.tickets() == ["w-kim"]

        def told(status: int) -> list[str]:
            assert status < 300
            relay.after(widget_push.GAP + widget_push.QUIET)
            return relay.tickets()

        assert told(browser.patch(f"/api/entries/{milk}", json={"comment": "die grüne", "store": "Edeka"}).status_code) == []
        assert told(other.post(f"/api/lists/{groceries}/seen").status_code) == []
        thing = {"name": "Luftballons", "icon": "other", "cat": "other"}
        assert told(browser.post(f"/api/lists/{groceries}/items", json=thing).status_code) == []
        # Put on and taken off again before anybody was told: as before.
        slip = put(browser, groceries, "Versehen")
        assert told(browser.delete(f"/api/entries/{slip}").status_code) == []

        assert told(browser.patch(f"/api/entries/{milk}", json={"qty": 3}).status_code) == ["w-kim"]
        assert told(browser.post(f"/api/entries/{milk}/done").status_code) == ["w-kim"]
        look = {"name": "Lebensmittel", "icon": "house", "color": ""}
        assert told(browser.patch(f"/api/lists/{groceries}", json=look).status_code) == ["w-kim"]
        assert told(browser.delete(f"/api/lists/{groceries}").status_code) == ["w-kim"], "it goes from the widget too"


def test_the_device_that_did_it_knows_already(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-phone") as device, phone(kim, "w-pad", "Kims iPad"):
        groceries = new_list(browser)
        relay.after(widget_push.QUIET)
        assert sorted(relay.tickets()) == ["w-pad", "w-phone"]
        put(device, groceries, "Milch", "/api/app/1")
        relay.after(widget_push.GAP + widget_push.QUIET)
        assert relay.tickets() == ["w-pad"]
        # Somebody else at it in the same burst: both hear.
        put(device, groceries, "Eier", "/api/app/1")
        put(browser, groceries, "Brot")
        relay.after(widget_push.GAP + widget_push.QUIET)
        assert sorted(relay.tickets()) == ["w-pad", "w-phone"]


# --- When it cannot be told ----------------------------------------------------------------------------------------


def test_a_ticket_the_relay_no_longer_knows_goes(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        groceries = new_list(browser)
        relay.status = 410
        assert relay.after(widget_push.QUIET) == 0
        assert tickets_kept() == {}
        relay.posts.clear()
        put(browser, groceries, "Milch")
        relay.after(widget_push.GAP * 2)
        assert relay.posts == []


@pytest.mark.parametrize("trouble", [503, 429, OSError("no way out")])
def test_what_may_pass_is_tried_again(relay: Relay, trouble: int | OSError) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        new_list(browser)
        if isinstance(trouble, int):
            relay.status = trouble
        else:
            relay.error = trouble
        assert relay.after(widget_push.QUIET) == 0
        assert relay.tickets() == ["w-kim"]
        assert relay.after(widget_push.QUIET) == 0
        assert relay.posts == [], "not at once"
        relay.status, relay.error = 200, None
        assert relay.after(widget_push.GAP) == 1
        assert list(tickets_kept().values()) == ["w-kim"]


def test_an_older_relay_is_not_asked_again_and_again(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        new_list(browser)
        relay.status = 400
        relay.after(widget_push.QUIET)
        assert relay.tickets() == ["w-kim"]
        assert relay.after(widget_push.GAP * 3) == 0
        assert relay.posts == []
        assert list(tickets_kept().values()) == ["w-kim"]


def test_a_restart_loses_no_change_and_repeats_none(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim"):
        groceries = new_list(browser)
        relay.after(widget_push.QUIET)
        relay.tickets()
        widget_push.forget()
        widget_push.catch_up()
        relay.after(widget_push.QUIET)
        assert relay.posts == [], "nothing happened"
        put(browser, groceries, "Milch")
        widget_push.forget()
        widget_push.catch_up()
        assert relay.after(widget_push.QUIET) == 1


# --- The ticket goes ------------------------------------------------------------------------------------------------


def test_no_widget_no_ticket(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim") as device:
        assert device.delete("/api/app/1/widgets/push").status_code == 204
        assert device.delete("/api/app/1/widgets/push").status_code == 204
        assert tickets_kept() == {}
        new_list(browser)
        relay.after(widget_push.QUIET)
        assert relay.posts == []


def test_it_goes_with_the_device(relay: Relay) -> None:
    kim = make_account("kim")
    with phone(kim, "w-kim") as device:
        assert device.delete("/api/app/1/device").status_code == 204
    assert tickets_kept() == {}
    with phone(kim, "w-kim"):
        with SessionLocal() as db:
            assert geraete.disconnect_all(db, kim.id) == 1
        assert tickets_kept() == {}
    with phone(kim, "w-kim"):
        with SessionLocal() as db:
            db.delete(db.get(Account, kim.id))
            db.commit()
        assert tickets_kept() == {}


@pytest.mark.parametrize("out", ["blocked_at", "deleted_at"])
def test_an_account_that_is_out_hears_nothing(relay: Relay, out: str) -> None:
    kim, anna = make_account("kim"), make_account("anna")
    with new_client(anna) as browser, phone(kim, "w-kim"):
        groceries = new_list(browser)
        share_list(browser, groceries, kim)
        with SessionLocal() as db:
            setattr(db.get(Account, kim.id), out, utcnow())
            db.commit()
        put(browser, groceries, "Milch")
        relay.after(widget_push.QUIET)
        assert relay.posts == []


def test_switched_off_background_sync_counts_for_widgets_and_refused_notifications_do_not(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim") as device:
        # Never a ticket for notifications (refused on the device): the widgets hear all the same.
        with SessionLocal() as db:
            assert db.query(AppDevice).one().push_ticket is None
        groceries = new_list(browser)
        assert relay.after(widget_push.QUIET) == 1
        assert device.put("/api/app/1/push/kinds", json={"changed": False}).status_code == 200
        put(browser, groceries, "Milch")
        assert relay.after(widget_push.GAP) == 0


def test_a_device_paired_again_takes_its_ticket_along(relay: Relay) -> None:
    kim = make_account("kim")
    with phone(kim, "w-kim"), phone(kim, "w-kim", "Kims iPhone, again"):
        assert len(tickets_kept()) == 1
        with SessionLocal() as db:
            assert db.get(AppDevice, next(iter(tickets_kept()))).name == "Kims iPhone, again"
    # Another account with the same phone keeps its own.
    with phone(make_account("anna"), "w-kim"):
        assert len(tickets_kept()) == 2


def test_the_same_ticket_again_changes_nothing(relay: Relay) -> None:
    kim = make_account("kim")
    with new_client(kim) as browser, phone(kim, "w-kim") as device:
        new_list(browser)
        assert relay.after(widget_push.QUIET) == 1
        assert device.put("/api/app/1/widgets/push", json={"ticket": "w-kim"}).status_code == 204
        with SessionLocal() as db:
            assert db.query(WidgetPush).one().shown != "", "what its widgets know is kept"
