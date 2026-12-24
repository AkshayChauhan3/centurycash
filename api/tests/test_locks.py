import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.fields import today

ROUNDS = int(os.environ.get("RACE_ROUNDS", 25))


def lock(person, account, through="2026-01-31", **seen):
    if not seen:
        seen = person.ok("GET", f"/accounts/{account}/lock-preview?through={through}")
    keys = ("through", "count", "closing_paise", "in_paise", "out_paise")
    return "POST", f"/accounts/{account}/lock", {"json": {k: {**seen, "through": through}[k] for k in keys}}


def test_lock_stops_everyone(admin, ramesh, shop, home):  # AC11, E8
    inside = ramesh.add(shop, date="2026-01-31")
    outside = ramesh.add(shop, date="2026-02-01")
    elsewhere = admin.add(home, date="2026-01-10")
    method, path, body = lock(admin, shop)
    admin.ok(method, path, **body)

    for person in (ramesh, admin):
        new = person.entry(shop, date="2026-01-31")
        answer = person.refused("ENTRY_LOCKED", "POST", "/entries", json=new)
        assert answer["locked_through"] == "2026-01-31"
        for entry, changes in (
            (inside, {"note": "x"}),
            (inside, {"date": "2026-02-01"}),
            (outside, {"date": "2026-01-31"}),
        ):
            method, path, body = person.edit(entry, **changes)
            person.refused("ENTRY_LOCKED", method, path, **body)
        person.refused("ENTRY_LOCKED", "DELETE", f"/entries/{inside['id']}?version=1")

    for entry, target in ((elsewhere, shop), (inside, home)):
        method, path, body = admin.edit(entry, account_id=target)
        admin.refused("ENTRY_LOCKED", method, path, **body)

    method, path, body = ramesh.edit(outside, note="still open")
    ramesh.ok(method, path, **body)
    admin.add(home, date="2026-01-31")  # Other accounts stay open.


def test_summary_and_second_lock(admin, shop):  # AC13, E24
    admin.add(shop, 50000, "in", "2026-01-05")
    admin.add(shop, 20000, "out", "2026-01-31")
    admin.add(shop, 10000, "out", "2026-02-10")
    method, path, body = lock(admin, shop)
    assert admin.ok(method, path, **body) == {
        "through": "2026-01-31",
        "opening_paise": 100000,
        "in_paise": 50000,
        "out_paise": 20000,
        "count": 2,
        "closing_paise": 130000,
    }
    for same_or_earlier in ("2026-01-31", "2026-01-01"):
        preview = f"/accounts/{shop}/lock-preview?through={same_or_earlier}"
        admin.refused("LOCK_MUST_MOVE_FORWARD", "GET", preview)
    method, path, body = lock(admin, shop, "2026-02-28")
    second = admin.ok(method, path, **body)
    assert (second["opening_paise"], second["count"], second["closing_paise"]) == (130000, 1, 120000)


def test_future_lock_is_refused(admin, shop):  # E23
    tomorrow = (today() + timedelta(days=1)).isoformat()
    admin.refused("FUTURE_DATE", "GET", f"/accounts/{shop}/lock-preview?through={tomorrow}")
    method, path, body = lock(admin, shop)
    body["json"]["through"] = tomorrow
    admin.refused("FUTURE_DATE", method, path, **body)


def test_opening_balance_is_fixed_after_lock(admin, shop):  # E25
    method, path, body = lock(admin, shop)
    admin.ok(method, path, **body)
    change = {"opening_balance_paise": 1}
    admin.refused("OPENING_BALANCE_LOCKED", "PATCH", f"/accounts/{shop}", json=change)
    admin.ok("PATCH", f"/accounts/{shop}", json={"name": "Till", "opening_balance_paise": 100000})


def test_admin_never_locks_unseen_numbers(admin, ramesh, shop):  # E29
    method, path, body = lock(admin, shop)
    ramesh.add(shop, 500)
    answer = admin.refused("LOCK_TOTALS_CHANGED", method, path, **body)
    assert answer["summary"]["out_paise"] == 500
    method, path, body = lock(admin, shop, **answer["summary"])
    assert admin.ok(method, path, **body)["out_paise"] == 500


@pytest.mark.parametrize("action", ["add", "edit"])
def test_save_and_lock_at_the_same_moment(admin, ramesh, action):  # E9
    """Whoever wins, the locked record must equal the entries that exist."""

    def one_round(number: int) -> bool:
        account = admin.ok("POST", "/accounts", json={"name": f"{action} {number}"})["id"]
        admin.ok("PATCH", f"/users/{ramesh.id}", json={"accounts": {account: {}}})
        if action == "add":
            save = ("POST", "/entries", {"json": ramesh.entry(account)})
        else:
            save = ramesh.edit(ramesh.add(account), amount_paise=70000)
        close = lock(admin, account)

        with ThreadPoolExecutor(2) as pool:
            saving = pool.submit(ramesh.call, save[0], save[1], **save[2])
            time.sleep(number % 5 * 0.01)  # Both sides get a chance to be first.
            locking = pool.submit(admin.call, close[0], close[1], **close[2])
            saved, locked = saving.result(), locking.result()

        assert saved.is_success != locked.is_success, (saved.text, locked.text)
        real = admin.ok("GET", f"/entries/totals?account_id={account}")
        if locked.is_success:
            assert saved.json()["code"] == "ENTRY_LOCKED"
            assert real["out_paise"] == locked.json()["out_paise"]
        else:
            assert locked.json()["code"] == "LOCK_TOTALS_CHANGED"
        return locked.is_success

    results = [one_round(number) for number in range(ROUNDS)]
    print(f"{action}: lock won {sum(results)} of {ROUNDS}")
