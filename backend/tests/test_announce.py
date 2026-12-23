"""What others put on a shared list, told once they are done (``services/announce.py``): the wait and its limit, what
counts as new, what is told when it goes out, who hears it, and that a restart neither loses nor repeats it. The clock
is the test's own; nothing here waits."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select, update

from app.db import SessionLocal, engine, init_db
from app.models import Account, utcnow
from app.models_basket import Announcement, ListMember
from app.routers import lists as lists_router
from app.services import announce, geraete
from tests.conftest import make_account, new_client, share_list


class Clock:
    """Starts now and only goes on when told. ``minutes`` looks at what waits every ten seconds on the way, as the
    server does."""

    def __init__(self) -> None:
        self.now = utcnow() + timedelta(seconds=1)

    def __call__(self) -> datetime:
        return self.now

    def minutes(self, count: float) -> None:
        end = self.now + timedelta(minutes=count)
        while self.now < end:
            self.now = min(end, self.now + timedelta(seconds=announce.EVERY))
            announce.flush()

    def sleep(self, count: float) -> None:
        """The server is off meanwhile."""
        self.now += timedelta(minutes=count)


Told = list[tuple[int, dict[str, Any], str]]


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    found = Clock()
    monkeypatch.setattr(lists_router, "utcnow", found)
    monkeypatch.setattr(announce, "utcnow", found)
    return found


@pytest.fixture
def told(monkeypatch: pytest.MonkeyPatch) -> Told:
    found: Told = []

    def tell(account_id: int, kind: str, body: dict[str, Any], *, collapse: str = "", quiet: bool = False) -> int:
        assert kind == geraete.ADDED and not quiet
        found.append((account_id, body, collapse))
        return 1

    monkeypatch.setattr(geraete, "relay_url", lambda: "https://relay.example")
    monkeypatch.setattr(geraete, "tell", tell)
    return found


def lines(told: Told) -> list[str]:
    return [body["text"] for _account, body, _collapse in told]


class Home:
    """Anna's list Groceries, shared with Kim, and a list of her own nobody shares."""

    def __init__(self) -> None:
        self.anna, self.kim = make_account("anna"), make_account("kim")
        self.by_anna, self.by_kim = new_client(self.anna), new_client(self.kim)
        self.list = self.by_anna.post("/api/lists", json={"name": "Groceries"}).json()["id"]
        self.own = self.by_anna.post("/api/lists", json={"name": "Workshop"}).json()["id"]
        share_list(self.by_anna, self.list, self.kim)

    def add(self, label: str, by: TestClient | None = None, to: int | None = None, **more: Any) -> str:
        answer = (by or self.by_anna).post(f"/api/lists/{to or self.list}/entries", json={"label": label, **more})
        assert answer.status_code == 200, answer.text
        return answer.json()["entry"]["id"]

    def ok(self, by: TestClient, method: str, path: str, **more: Any) -> None:
        answer = by.request(method, f"/api/{path}", **more)
        assert answer.status_code in (200, 204), answer.text


@pytest.fixture
def home(clock: Clock, told: Told) -> Iterator[Home]:
    found = Home()
    yield found
    found.by_anna.close()
    found.by_kim.close()


def waiting() -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(Announcement)) or 0


# --- when -------------------------------------------------------------------------------------------------------


def test_the_values_the_owner_asked_for() -> None:
    assert timedelta(minutes=5) == announce.QUIET
    assert timedelta(minutes=30) == announce.LATEST


def test_a_weeks_shopping_is_one_notification_five_minutes_after_the_last_thing(
        home: Home, clock: Clock, told: Told) -> None:
    for number in range(15):
        home.add(["Milk", "Eggs", "Bread"][number] if number < 3 else f"Thing {number}")
        clock.minutes(1.5)
    assert told == [], "still planning: 22 minutes, never five without something new"
    clock.minutes(3.3)
    assert told == []
    clock.minutes(0.5)
    assert [(account, body["title"], body["list"]) for account, body, _ in told] == [
        (home.kim.id, "Groceries", home.list)]
    assert lines(told) == ["Anna put Milk, Eggs, Bread and 12 more on Groceries."]
    clock.minutes(120)
    assert len(told) == 1 and waiting() == 0


def test_after_half_an_hour_the_others_hear_in_any_case(home: Home, clock: Clock, told: Told) -> None:
    for number in range(20):
        home.add(f"Thing {number}")
        clock.minutes(2)
        if number == 13:
            assert told == [], "28 minutes"
    assert len(told) == 1, "40 minutes of planning: the first message after thirty"
    clock.minutes(10)
    assert len(told) == 2, "and one for the rest"
    assert "Thing 0, Thing 1, Thing 2 and 12 more" in lines(told)[0]
    assert "Thing 15, Thing 16, Thing 17 and 2 more" in lines(told)[1]
    # Neither takes the other's place on the device: they share a stack there (one thread per list).
    assert [collapse for *_, collapse in told] == ["", ""]


def test_everybody_has_their_own_wait(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.minutes(4)
    home.add("Beer", by=home.by_kim)
    clock.minutes(1.1)
    assert [(account, body["text"]) for account, body, _ in told] == [(home.kim.id, "Anna put Milk on Groceries.")]
    clock.minutes(4)
    assert (told[1][0], told[1][1]["text"]) == (home.anna.id, "Kim put Beer on Groceries.")


# --- what counts as new -----------------------------------------------------------------------------------------


def test_bought_again_is_new(home: Home, clock: Clock, told: Told) -> None:
    home.ok(home.by_anna, "POST", f"entries/{home.add('Milk')}/done")
    clock.minutes(60)
    assert told == []
    home.add("Milk", again=True)
    clock.minutes(6)
    assert lines(told) == ["Anna put Milk on Groceries."]


def test_put_back_long_after_it_was_bought_is_new_and_a_slip_is_not(home: Home, clock: Clock, told: Told) -> None:
    milk = home.add("Milk", by=home.by_kim)
    clock.minutes(6)
    told.clear()
    home.ok(home.by_kim, "POST", f"entries/{milk}/done")
    clock.minutes(29)
    home.ok(home.by_anna, "POST", f"entries/{milk}/undone")
    clock.minutes(60)
    assert told == [], "a tick taken back is no news"
    home.ok(home.by_kim, "POST", f"entries/{milk}/done")
    clock.minutes(31)
    home.ok(home.by_anna, "POST", f"entries/{milk}/undone")
    clock.minutes(6)
    assert [(account, body["text"]) for account, body, _ in told] == [(home.kim.id, "Anna put Milk on Groceries.")]
    # The list says the same: new for Kim, put there by Anna.
    summary = next(one for one in home.by_kim.get("/api/lists").json() if one["id"] == home.list)
    assert summary["new"] == 1


def test_moved_to_a_shared_list_is_new_there(home: Home, clock: Clock, told: Told) -> None:
    glue = home.add("Glue", to=home.own)
    clock.minutes(30)
    home.ok(home.by_kim, "POST", f"lists/{home.list}/seen")
    clock.minutes(30)
    assert told == [] and waiting() == 0, "nobody shares the workshop's list"
    home.ok(home.by_anna, "POST", f"entries/{glue}/move", json={"list_id": home.list})
    assert next(one for one in home.by_kim.get("/api/lists").json() if one["id"] == home.list)["new"] == 1
    clock.minutes(6)
    assert lines(told) == ["Anna put Glue on Groceries."]


def test_a_higher_quantity_is_not_new(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.minutes(6)
    told.clear()
    home.add("Milk")
    milk = home.add("Milk", to=home.own)
    home.ok(home.by_anna, "POST", f"entries/{milk}/move", json={"list_id": home.list})
    clock.minutes(60)
    assert told == []


def test_the_same_step_sent_twice_tells_once(home: Home, clock: Clock, told: Told) -> None:
    for _ in range(2):
        home.add("Milk", id="11111111-aaaa")
    assert waiting() == 1
    clock.minutes(6)
    assert lines(told) == ["Anna put Milk on Groceries."]


# --- right when it goes out -------------------------------------------------------------------------------------


def test_what_is_gone_bought_or_moved_away_is_not_named(home: Home, clock: Clock, told: Told) -> None:
    entries = {label: home.add(label) for label in ("Milk", "Eggs", "Bread", "Jam")}
    home.ok(home.by_anna, "DELETE", f"entries/{entries['Milk']}")
    home.ok(home.by_kim, "POST", f"entries/{entries['Eggs']}/done")
    home.ok(home.by_anna, "POST", f"entries/{entries['Bread']}/move", json={"list_id": home.own})
    home.ok(home.by_anna, "PATCH", f"entries/{entries['Jam']}", json={"label": "Plum jam"})
    clock.minutes(6)
    assert lines(told) == ["Anna put Plum jam on Groceries."]


def test_nothing_left_nothing_told(home: Home, clock: Clock, told: Told) -> None:
    home.ok(home.by_anna, "DELETE", f"entries/{home.add('Milk')}")
    clock.minutes(60)
    assert told == [] and waiting() == 0


def test_a_deleted_list_takes_what_waits_along(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    home.ok(home.by_anna, "DELETE", f"lists/{home.list}")
    assert waiting() == 0
    clock.minutes(60)
    assert told == []


# --- who ---------------------------------------------------------------------------------------------------------


def test_who_looked_since_the_last_thing_hears_nothing(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.minutes(1)
    home.ok(home.by_kim, "POST", f"lists/{home.list}/seen")
    clock.minutes(60)
    assert told == []
    # The owner's look counts the same way.
    home.add("Beer", by=home.by_kim)
    clock.minutes(1)
    home.ok(home.by_anna, "POST", f"lists/{home.list}/seen")
    clock.minutes(60)
    assert told == []


def test_who_looked_in_between_hears_only_of_what_came_after(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.minutes(1)
    home.ok(home.by_kim, "POST", f"lists/{home.list}/seen")
    clock.minutes(1)
    home.add("Eggs")
    clock.minutes(6)
    assert lines(told) == ["Anna put Eggs on Groceries."]


def test_a_muted_list_and_somebody_who_left_hear_nothing(home: Home, clock: Clock, told: Told) -> None:
    mila, olli = make_account("mila"), make_account("olli")
    for person in (mila, olli):
        share_list(home.by_anna, home.list, person)
    clock.minutes(1)
    home.add("Milk")
    with SessionLocal() as db:
        db.execute(update(Account).where(Account.id == mila.id).values(preferences={"quiet_lists": [home.list]}))
        db.commit()
    with new_client(olli) as by_olli:
        home.ok(by_olli, "DELETE", f"sharing/list/{home.list}/people/{olli.id}")
    clock.minutes(6)
    # Neither Anna herself, nor Mila (quiet), nor Olli (left).
    assert [account for account, *_ in told] == [home.kim.id]


def test_what_stood_there_before_somebody_joined_is_no_news_to_them(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.minutes(1)
    mila = make_account("mila")
    share_list(home.by_anna, home.list, mila)
    with SessionLocal() as db:
        db.execute(update(ListMember).where(ListMember.account_id == mila.id).values(added_at=clock.now))
        db.commit()
    clock.minutes(1)
    home.add("Eggs")
    clock.minutes(6)
    assert {account: body["text"] for account, body, _ in told} == {
        home.kim.id: "Anna put Milk and Eggs on Groceries.", mila.id: "Anna put Eggs on Groceries."}


# --- a restart ---------------------------------------------------------------------------------------------------


def test_what_waits_outlives_a_restart(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    home.add("Eggs")
    clock.minutes(2)
    # Nothing of it is in the memory of the process: the table alone says what is due.
    clock.sleep(20)
    announce.flush()
    assert lines(told) == ["Anna put Milk and Eggs on Groceries."]
    announce.flush()
    assert len(told) == 1


def test_a_restart_while_it_goes_out_tells_nothing_twice(home: Home, clock: Clock,
                                                          monkeypatch: pytest.MonkeyPatch) -> None:
    tries = []

    def dies(*_args: Any, **_more: Any) -> int:
        tries.append(1)
        raise KeyboardInterrupt

    monkeypatch.setattr(geraete, "tell", dies)
    home.add("Milk")
    clock.sleep(6)
    with pytest.raises(KeyboardInterrupt):
        announce.flush()
    announce.flush()
    assert len(tries) == 1


def test_a_failed_change_announces_nothing(home: Home, clock: Clock, told: Told,
                                           monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lists_router, "_prune", lambda *_: (_ for _ in ()).throw(OverflowError))
    home.by_anna.post(f"/api/lists/{home.list}/entries", json={"label": "Milk"})
    assert waiting() == 0


def test_what_waited_for_days_is_dropped(home: Home, clock: Clock, told: Told) -> None:
    home.add("Milk")
    clock.sleep(60 * 25)
    announce.flush()
    assert told == [] and waiting() == 0


def test_a_database_of_0_1_0_gets_the_table_at_the_start(home: Home, clock: Clock, told: Told) -> None:
    with engine.begin() as connection:
        connection.exec_driver_sql("DROP TABLE announcements")
    init_db()
    assert "ix_announcements_list_by" in {one["name"] for one in inspect(engine).get_indexes("announcements")}
    home.add("Milk")
    clock.minutes(6)
    assert len(told) == 1


def test_nothing_waits_without_a_relay(home: Home, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(geraete, "relay_url", lambda: "")
    home.add("Milk")
    assert waiting() == 0


def test_the_settings_say_that_it_is_collected() -> None:
    assert "ein paar Minuten" in geraete.ADDED_KIND.hint["de"]
    assert "a few minutes" in geraete.ADDED_KIND.hint["en"]
