from datetime import timedelta
from itertools import product

import pytest

from app.fields import now, today
from app.firebase import get_db


def test_filters_and_totals_agree(admin, ramesh, shop, home):  # AC8
    for person, account, kind, date in product(
        (admin, ramesh), (shop, home), ("in", "out"), ("2026-01-31", "2026-02-01")
    ):
        if person is ramesh and account == home:
            continue
        person.add(account, 100 if kind == "in" else 30, kind, date)

    everything = admin.ok("GET", "/entries")["entries"]
    choices = {
        "account_id": (None, shop, home),
        "user_id": (None, "admin", ramesh.id),
        "type": (None, "in", "out"),
        "start": (None, "2026-02-01"),
        "end": (None, "2026-01-31"),
    }
    for values in product(*choices.values()):
        chosen = {k: v for k, v in zip(choices, values) if v}
        expected = [
            row
            for row in everything
            if all(row[k] == chosen[k] for k in ("account_id", "user_id", "type") if k in chosen)
            and row["date"] >= chosen.get("start", "")
            and row["date"] <= chosen.get("end", "9")
        ]
        assert admin.ok("GET", "/entries", params=chosen)["entries"] == expected
        assert admin.ok("GET", "/entries/totals", params=chosen) == {
            "in_paise": sum(r["amount_paise"] for r in expected if r["type"] == "in"),
            "out_paise": sum(r["amount_paise"] for r in expected if r["type"] == "out"),
            "count": len(expected),
        }


def test_five_thousand_entries(admin, shop):  # E20
    writer = get_db().bulk_writer()
    for number in range(5000):
        writer.set(
            get_db().document(f"entries/00000000-0000-4000-8000-{number:012d}"),
            {
                "account_id": shop, "user_id": "admin", "type": "in", "amount_paise": 101,
                "date": f"2026-01-{number % 31 + 1:02d}", "note": "", "version": 1,
                "deleted": False, "created_at": now(), "updated_at": now(),
            },
        )
    writer.close()
    assert admin.ok("GET", "/entries/totals") == {"in_paise": 505000, "out_paise": 0, "count": 5000}
    assert admin.ok("GET", "/accounts")[0]["balance_paise"] == 605000

    seen, after = [], None
    for _ in range(4):
        page = admin.ok("GET", "/entries", params={"limit": 100} | ({"after": after} if after else {}))
        seen += page["entries"]
        after = page["next"]
    assert len({row["id"] for row in seen}) == 400
    assert [r["date"] for r in seen] == sorted((r["date"] for r in seen), reverse=True)


def test_last_page_has_no_next(admin, shop):
    for _ in range(3):
        admin.add(shop)
    first = admin.ok("GET", "/entries?limit=2")
    last = admin.ok("GET", f"/entries?limit=2&after={first['next']}")
    assert len(last["entries"]) == 1 and last["next"] is None
    assert admin.ok("GET", "/entries?limit=3")["next"] is None


def test_dashboard_against_hand_count(admin, ramesh, shop, home):  # AC9
    day = today().isoformat()
    old = (today() - timedelta(days=20)).isoformat()
    ramesh.add(shop, 50000, "out", day)
    admin.add(home, 20000, "in", day)
    admin.add(shop, 1000, "in", old)
    result = admin.ok("GET", f"/dashboard?start={day}&end={day}")
    # Opening 1,00,000 paise. All entries: +20,000 +1,000 -50,000.
    assert result["balance_paise"] == 71000
    assert result["totals"] == {"in_paise": 20000, "out_paise": 50000, "count": 2}
    assert {r["name"]: r["balance_paise"] for r in result["accounts"]} == {
        "Shop Cash": 51000, "Home Cash": 20000,
    }
    assert {r["name"]: r["out_paise"] for r in result["users"]} == {"Admin": 0, "Ramesh": 50000}
    assert len(result["days"]) == 14
    assert result["days"][-1] == {"date": day, "in_paise": 20000, "out_paise": 50000, "count": 2}


def test_empty_dashboard(admin):  # E3
    result = admin.ok("GET", "/dashboard")
    assert result["balance_paise"] == 0 and result["accounts"] == [] and result["users"] == []


@pytest.mark.parametrize("path", ["/entries?limit=0", "/entries?limit=101", "/entries?type=x"])
def test_wrong_filters(admin, path):
    admin.refused("INVALID_INPUT", "GET", path)
