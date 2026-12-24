"""The admin's overview."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from fastapi import APIRouter

from .accounts import list_accounts
from .auth import Admin
from .fields import Day, today
from .firebase import get_db
from .totals import totals

router = APIRouter(prefix="/api/dashboard")

CHART_DAYS = 14


@router.get("")
def dashboard(admin: Admin, start: Day | None = None, end: Day | None = None) -> dict:
    period = {"start": start and start.isoformat(), "end": end and end.isoformat()}
    users = {
        doc.id: doc.get("name") for doc in get_db().collection("users").stream()
    }
    last = today()
    days = [
        (last - timedelta(days=back)).isoformat()
        for back in reversed(range(CHART_DAYS))
    ]
    with ThreadPoolExecutor(16) as pool:
        whole = pool.submit(totals, **period)
        accounts = pool.submit(list_accounts, admin)
        per_user = {
            user_id: pool.submit(totals, user_id=user_id, **period) for user_id in users
        }
        per_day = {day: pool.submit(totals, start=day, end=day) for day in days}

        rows = accounts.result()
        return {
            "balance_paise": sum(row["balance_paise"] for row in rows),
            "totals": whole.result(),
            "accounts": rows,
            "users": [
                {"id": user_id, "name": users[user_id], **result.result()}
                for user_id, result in per_user.items()
                if result.result()["count"]
            ],
            "days": [{"date": day, **per_day[day].result()} for day in days],
        }
