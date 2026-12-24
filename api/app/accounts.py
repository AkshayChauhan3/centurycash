"""Cash accounts and the permanent hisab lock."""

from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Query

from .auth import Admin, CurrentUser
from .errors import ApiError, not_found
from .fields import Day, Input, Name, OpeningBalance, now, today
from .firebase import get_db, in_transaction, read
from .totals import balance, totals

router = APIRouter(prefix="/api/accounts")


class NewAccount(Input):
    name: Name
    opening_balance_paise: OpeningBalance = 0


class AccountChanges(Input):
    name: Name | None = None
    opening_balance_paise: OpeningBalance | None = None
    active: bool | None = None


def account_doc(account_id: str):
    return get_db().document(f"accounts/{account_id}")


def refuse_taken_name(name: str, own_id: str | None = None) -> None:
    for doc in get_db().collection("accounts").stream():
        if doc.id != own_id and doc.get("name").casefold() == name.casefold():
            raise ApiError(409, "ACCOUNT_NAME_TAKEN")


def list_accounts(user) -> list[dict]:
    def view(doc) -> dict:
        data = doc.to_dict()
        shown = {
            "id": doc.id,
            "name": data["name"],
            "active": data["active"],
            "locked_through": data["locked_through"],
        }
        if user.is_admin:
            shown["opening_balance_paise"] = data["opening_balance_paise"]
        if user.can_see_balance(doc.id):
            shown["balance_paise"] = balance(doc.id, data["opening_balance_paise"])
        return shown

    docs = [d for d in get_db().collection("accounts").stream() if user.can_use(d.id)]
    with ThreadPoolExecutor(8) as pool:
        rows = list(pool.map(view, docs))
    return sorted(rows, key=lambda row: (not row["active"], row["name"].casefold()))


@router.get("")
def get_accounts(user: CurrentUser) -> list[dict]:
    return list_accounts(user)


@router.post("", status_code=201)
def create_account(body: NewAccount, _: Admin) -> dict:
    refuse_taken_name(body.name)
    _, doc = get_db().collection("accounts").add(
        {**body.model_dump(), "active": True, "locked_through": None}
    )
    return {"id": doc.id}


@router.patch("/{account_id}")
def change_account(account_id: str, body: AccountChanges, _: Admin) -> dict:
    changes = body.model_dump(exclude_none=True)
    if body.name:
        refuse_taken_name(body.name, account_id)

    def save(transaction):
        account = read(account_doc(account_id), transaction)
        if not account:
            raise not_found()
        opening = changes.get("opening_balance_paise")
        if (
            account["locked_through"]
            and opening is not None
            and opening != account["opening_balance_paise"]
        ):
            raise ApiError(409, "OPENING_BALANCE_LOCKED")
        if changes:
            transaction.update(account_doc(account_id), changes)

    in_transaction(save)
    return {"id": account_id}


def lock_summary(account_id: str, through: str, transaction=None) -> dict:
    """The numbers the admin settles. Refuses a date that cannot be locked."""
    account = read(account_doc(account_id), transaction)
    if not account:
        raise not_found()
    locked = account["locked_through"]
    if through > today().isoformat():
        raise ApiError(422, "FUTURE_DATE")
    if locked and through <= locked:
        raise ApiError(409, "LOCK_MUST_MOVE_FORWARD", locked_through=locked)

    # Everything up to the date; earlier locks are taken from their own record.
    everything = totals(transaction, account_id=account_id, end=through)
    before = {"in_paise": 0, "out_paise": 0, "count": 0}
    if locked:
        before = totals(transaction, account_id=account_id, end=locked)
    opening = account["opening_balance_paise"]
    return {
        "through": through,
        "opening_paise": opening + before["in_paise"] - before["out_paise"],
        "in_paise": everything["in_paise"] - before["in_paise"],
        "out_paise": everything["out_paise"] - before["out_paise"],
        "count": everything["count"] - before["count"],
        "closing_paise": opening + everything["in_paise"] - everything["out_paise"],
    }


class Lock(Input):
    """The date, and the numbers the admin saw when confirming."""

    through: Day
    count: int
    closing_paise: int
    in_paise: int
    out_paise: int


@router.get("/{account_id}/lock-preview")
def preview_lock(account_id: str, _: Admin, through: Day = Query()) -> dict:
    return lock_summary(account_id, through.isoformat())


@router.post("/{account_id}/lock")
def lock_account(account_id: str, body: Lock, admin: Admin) -> dict:
    through = body.through.isoformat()

    def save(transaction):
        summary = lock_summary(account_id, through, transaction)
        seen = body.model_dump(exclude={"through"})
        if any(summary[name] != value for name, value in seen.items()):
            raise ApiError(409, "LOCK_TOTALS_CHANGED", summary=summary)
        doc = account_doc(account_id)
        transaction.update(doc, {"locked_through": through})
        transaction.create(
            doc.collection("locks").document(through),
            {**summary, "by_id": admin.id, "by_name": admin.name, "at": now()},
        )
        return summary

    return in_transaction(save)
