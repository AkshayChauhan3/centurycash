"""Cash in and cash out. Every save checks access and the lock in one transaction."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from google.cloud.firestore import Query as FirestoreQuery

from .accounts import account_doc
from .auth import CurrentUser, User, load_user
from .errors import ApiError, not_found
from .fields import Amount, Day, EntryType, Input, Note, now, today
from .firebase import get_db, in_transaction, read
from .totals import entry_query, totals

router = APIRouter(prefix="/api/entries")

CONTENT = ("account_id", "type", "amount_paise", "date", "note")


class EntryContent(Input):
    account_id: str
    type: EntryType
    amount_paise: Amount
    date: Day
    note: Note = ""

    def content(self) -> dict:
        return {
            **self.model_dump(include=set(CONTENT)),
            "date": self.date.isoformat(),
        }


class NewEntry(EntryContent):
    id: UUID


class EntryChanges(EntryContent):
    version: int


def entry_doc(entry_id: str):
    return get_db().document(f"entries/{entry_id}")


def view(entry_id: str, data: dict) -> dict:
    hidden = {"deleted", "created_at", "updated_at"}
    return {"id": entry_id, **{k: v for k, v in data.items() if k not in hidden}}


def refuse_closed(user: User, account_id: str, day: str, transaction) -> None:
    """Stop unless this user may write in this account on this day."""
    account = read(account_doc(account_id), transaction)
    if not account or not user.can_use(account_id):
        raise ApiError(403, "ACCOUNT_NOT_ASSIGNED")
    if not account["active"]:
        raise ApiError(409, "ACCOUNT_INACTIVE")
    locked = account["locked_through"]
    if locked and day <= locked:
        raise ApiError(409, "ENTRY_LOCKED", locked_through=locked)


def refuse_future(day: str) -> None:
    if day > today().isoformat():
        raise ApiError(422, "FUTURE_DATE")


def own_entry(user: User, entry_id: str, transaction=None) -> dict:
    """The entry, or "not found" for a stranger so that nothing is revealed."""
    data = read(entry_doc(entry_id), transaction)
    if not data or data["deleted"] or not (user.is_admin or data["user_id"] == user.id):
        raise not_found()
    return data


@router.post("", status_code=201)
def add_entry(body: NewEntry, caller: CurrentUser) -> dict:
    entry_id, content = str(body.id), body.content()
    refuse_future(content["date"])

    def save(transaction):
        user = load_user(caller.id, transaction)
        saved = read(entry_doc(entry_id), transaction)
        if saved:
            # The same form sent twice: answer with the entry already saved.
            if saved["user_id"] != user.id:
                raise ApiError(409, "ENTRY_ID_USED")
            return saved
        refuse_closed(user, body.account_id, content["date"], transaction)
        data = {
            **content,
            "user_id": user.id,
            "version": 1,
            "deleted": False,
            "created_at": now(),
            "updated_at": now(),
        }
        transaction.create(entry_doc(entry_id), data)
        return data

    return view(entry_id, in_transaction(save))


def change(caller: User, entry_id: str, version: int, content: dict | None) -> dict:
    """Edit an entry, or delete it when content is None. Keeps the old values."""

    def save(transaction):
        user = load_user(caller.id, transaction)
        old = own_entry(user, entry_id, transaction)
        if old["version"] != version:
            raise ApiError(409, "ENTRY_CHANGED")
        refuse_closed(user, old["account_id"], old["date"], transaction)
        if content and (
            (content["account_id"], content["date"]) != (old["account_id"], old["date"])
        ):
            refuse_closed(user, content["account_id"], content["date"], transaction)

        at = now()
        changes = {
            **(content or {"deleted": True}),
            "version": version + 1,
            "updated_at": at,
        }
        doc = entry_doc(entry_id)
        transaction.update(doc, changes)
        transaction.create(
            doc.collection("history").document(str(version + 1)),
            {
                "version": version + 1,
                "action": "edited" if content else "deleted",
                "by_id": user.id,
                "by_name": user.name,
                "at": at,
                "before": {name: old[name] for name in CONTENT},
                "after": content,
            },
        )
        return {**old, **changes}

    return view(entry_id, in_transaction(save))


@router.patch("/{entry_id}")
def edit_entry(entry_id: UUID, body: EntryChanges, user: CurrentUser) -> dict:
    content = body.content()
    refuse_future(content["date"])
    return change(user, str(entry_id), body.version, content)


@router.delete("/{entry_id}")
def delete_entry(entry_id: UUID, version: int, user: CurrentUser) -> dict:
    return change(user, str(entry_id), version, None)


def entry_filters(
    user: CurrentUser,
    account_id: str | None = None,
    user_id: str | None = None,
    type: EntryType | None = None,
    start: Day | None = None,
    end: Day | None = None,
) -> dict:
    return {
        "account_id": account_id,
        # A user always gets only their own entries, whatever they ask for.
        "user_id": user_id if user.is_admin else user.id,
        "type": type,
        "start": start and start.isoformat(),
        "end": end and end.isoformat(),
    }


Filters = Annotated[dict, Depends(entry_filters)]


@router.get("")
def list_entries(
    user: CurrentUser,
    filters: Filters,
    after: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> dict:
    newest = FirestoreQuery.DESCENDING
    query = (
        entry_query(**filters)
        .order_by("date", direction=newest)
        .order_by("created_at", direction=newest)
    )
    if after:
        last = entry_doc(str(after)).get()
        if not last.exists or not (user.is_admin or last.get("user_id") == user.id):
            raise not_found()
        query = query.start_after(last)
    docs = list(query.limit(limit + 1).stream())
    rows = [view(doc.id, doc.to_dict()) for doc in docs[:limit]]
    return {"entries": rows, "next": rows[-1]["id"] if len(docs) > limit else None}


@router.get("/totals")
def entry_totals(filters: Filters) -> dict:
    return totals(**filters)


@router.get("/{entry_id}/history")
def entry_history(entry_id: UUID, user: CurrentUser) -> list[dict]:
    own_entry(user, str(entry_id))
    docs = entry_doc(str(entry_id)).collection("history").order_by("version").stream()
    return [doc.to_dict() for doc in docs]
