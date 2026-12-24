"""Totals are always added up by Firestore from the entries, never stored."""

from google.cloud.firestore_v1.base_query import FieldFilter

from .firebase import get_db

FIRST_DAY = "0000-00-00"
LAST_DAY = "9999-99-99"


def entry_query(
    account_id: str | None = None,
    user_id: str | None = None,
    type: str | None = None,
    start: str | None = None,
    end: str | None = None,
):
    query = get_db().collection("entries").where(
        filter=FieldFilter("deleted", "==", False)
    )
    for name, value in (("account_id", account_id), ("user_id", user_id), ("type", type)):
        if value is not None:
            query = query.where(filter=FieldFilter(name, "==", value))
    # Always limit by date, so that one set of indexes serves every query.
    return query.where(filter=FieldFilter("date", ">=", start or FIRST_DAY)).where(
        filter=FieldFilter("date", "<=", end or LAST_DAY)
    )


def totals(transaction=None, type: str | None = None, **filters) -> dict:
    result = {"in_paise": 0, "out_paise": 0, "count": 0}
    for kind in ("in", "out"):
        if type not in (None, kind):
            continue
        query = entry_query(type=kind, **filters)
        rows = (
            query.count(alias="count")
            .sum("amount_paise", alias="sum")
            .get(transaction=transaction)
        )
        values = {item.alias: item.value for item in rows[0]}
        result[f"{kind}_paise"] = int(values["sum"] or 0)
        result["count"] += int(values["count"])
    return result


def balance(account_id: str, opening: int, end: str | None = None, transaction=None) -> int:
    sums = totals(transaction, account_id=account_id, end=end)
    return opening + sums["in_paise"] - sums["out_paise"]
