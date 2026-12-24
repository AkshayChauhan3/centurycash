from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from conftest import MAX_PAISE, db, only_old


@pytest.fixture
def clock(monkeypatch):
    from app import fields

    def set_to(*parts):
        monkeypatch.setattr(fields, "now", lambda: datetime(*parts, tzinfo=ZoneInfo("Asia/Kolkata")))

    return set_to


@pytest.mark.parametrize("amount", [None, 0, -500, 10.555, "500", MAX_PAISE + 1])
def test_wrong_amounts(ramesh, shop, amount):  # E1, E2
    body = ramesh.entry(shop, amount)
    answer = ramesh.refused("INVALID_INPUT", "POST", "/entries", json=body)
    assert answer["field"] == "amount_paise"


def test_largest_amount(ramesh, shop):
    assert ramesh.add(shop, MAX_PAISE)["amount_paise"] == MAX_PAISE


@only_old
def test_dates_follow_india_time(ramesh, shop, clock):  # E5, E6
    clock(2026, 1, 31, 23, 59)
    ramesh.add(shop, date="2026-01-31")
    tomorrow = ramesh.entry(shop, date="2026-02-01")
    ramesh.refused("FUTURE_DATE", "POST", "/entries", json=tomorrow)
    clock(2026, 2, 1, 0, 1)
    ramesh.ok("POST", "/entries", json=tomorrow)
    wrong = ramesh.entry(shop, date="2026-02-30")
    ramesh.refused("INVALID_INPUT", "POST", "/entries", json=wrong)


def test_notes(ramesh, shop):  # E18
    ramesh.add(shop, note="")
    assert ramesh.add(shop, note="x" * 500)["note"] == "x" * 500
    assert ramesh.add(shop, note="<b>ચા</b>")["note"] == "<b>ચા</b>"
    long = ramesh.entry(shop, note="x" * 501)
    ramesh.refused("INVALID_INPUT", "POST", "/entries", json=long)


def test_same_form_twice_saves_once(ramesh, meena, shop):  # E7
    body = ramesh.entry(shop)
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda _: ramesh.call("POST", "/entries", json=body), range(4)))
    assert {answer.status_code for answer in answers} == {201}
    assert len(ramesh.ok("GET", "/entries")["entries"]) == 1
    meena.refused("ENTRY_ID_USED", "POST", "/entries", json=body)


def test_other_peoples_entries_stay_hidden(admin, ramesh, meena, shop):  # AC7, E14
    entry = ramesh.add(shop)
    mine = meena.add(shop, 700)
    method, path, body = meena.edit(entry)
    meena.refused("NOT_FOUND", method, path, **body)
    meena.refused("NOT_FOUND", "DELETE", f"{path}?version=1")
    meena.refused("NOT_FOUND", "GET", f"{path}/history")
    meena.refused("NOT_FOUND", "GET", f"{path}/speech")
    meena.refused("NOT_FOUND", "GET", f"/entries?after={entry['id']}")
    # Asking for someone else still returns only your own.
    assert meena.ok("GET", f"/entries?user_id={ramesh.id}")["entries"] == [mine]
    assert meena.ok("GET", f"/entries/totals?user_id={ramesh.id}")["out_paise"] == 700
    assert len(admin.ok("GET", "/entries")["entries"]) == 2


def test_balance_follows_permission(admin, ramesh, shop):  # AC12, E19, E22
    def balance():
        return ramesh.ok("GET", "/accounts")[0].get("balance_paise")

    def allow(accounts):
        admin.ok("PATCH", f"/users/{ramesh.id}", json={"accounts": accounts})

    ramesh.add(shop, 150000)  # More than the account holds.
    assert balance() is None
    allow({shop: {"can_see_balance": True}})
    assert balance() == -50000
    allow({shop: {"can_see_balance": False}})
    assert balance() is None
    allow({})
    assert ramesh.ok("GET", "/accounts") == []


def test_edit_and_history(admin, ramesh, shop):  # AC10, E10
    entry = ramesh.add(shop, 500, note="tea")
    method, path, body = ramesh.edit(entry, amount_paise=600)
    assert ramesh.ok(method, path, **body)["version"] == 2
    admin.refused("ENTRY_CHANGED", method, path, **body)
    method, path, body = admin.edit(entry, amount_paise=700, version=2)
    admin.ok(method, path, **body)
    ramesh.ok("DELETE", f"{path}?version=3")

    assert ramesh.ok("GET", "/entries")["entries"] == []
    assert ramesh.ok("GET", "/entries/totals")["count"] == 0
    ramesh.refused("NOT_FOUND", "DELETE", f"{path}?version=4")

    saved = db.collection(f"entries/{entry['id']}/history").order_by("version")
    rows = [doc.to_dict() for doc in saved.stream()]
    assert [(r["action"], r["by_name"]) for r in rows] == [
        ("edited", "Ramesh"),
        ("edited", "Admin"),
        ("deleted", "Ramesh"),
    ]
    assert rows[0]["before"]["amount_paise"] == 500
    assert rows[0]["after"]["amount_paise"] == 600


def test_history_is_shown_to_the_owner(admin, ramesh, shop):
    entry = ramesh.add(shop, 500)
    method, path, body = admin.edit(entry, amount_paise=600)
    admin.ok(method, path, **body)
    assert ramesh.ok("GET", f"{path}/history")[0]["by_name"] == "Admin"


def test_removed_user_can_look_but_not_change(admin, ramesh, shop, home):  # E11
    entry = ramesh.add(shop)
    admin.ok("PATCH", f"/users/{ramesh.id}", json={"accounts": {home: {}}})
    assert ramesh.ok("GET", "/entries")["entries"] == [entry]
    method, path, body = ramesh.edit(entry, account_id=home)
    ramesh.refused("ACCOUNT_NOT_ASSIGNED", method, path, **body)
    ramesh.refused("ACCOUNT_NOT_ASSIGNED", "DELETE", f"{path}?version=1")


def test_edit_cannot_move_to_unassigned_account(ramesh, shop, home):
    method, path, body = ramesh.edit(ramesh.add(shop), account_id=home)
    ramesh.refused("ACCOUNT_NOT_ASSIGNED", method, path, **body)


def test_unknown_entry(ramesh):
    ramesh.refused("NOT_FOUND", "DELETE", f"/entries/{uuid4()}?version=1")
