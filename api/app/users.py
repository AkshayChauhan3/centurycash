"""Staff logins, their accounts, and who may see which balance."""

import time

from fastapi import APIRouter
from firebase_admin import auth

from .auth import ADMIN_ID, Admin, login_email
from .errors import ApiError, not_found
from .fields import Input, Language, Name, Pin, Username
from .firebase import get_app, get_db, in_transaction, read

router = APIRouter(prefix="/api/users")


class Access(Input):
    can_see_balance: bool = False


class NewUser(Input):
    name: Name
    username: Username
    pin: Pin
    accounts: dict[str, Access] = {}
    language: Language = "en"


class UserChanges(Input):
    name: Name | None = None
    active: bool | None = None
    accounts: dict[str, Access] | None = None


class NewPin(Input):
    pin: Pin


def user_doc(user_id: str):
    # The admin login comes from the environment and cannot be changed here.
    if user_id == ADMIN_ID:
        raise not_found()
    return get_db().document(f"users/{user_id}")


def refuse_unknown_accounts(accounts: dict[str, Access] | None) -> None:
    known = {doc.id for doc in get_db().collection("accounts").stream()}
    if not set(accounts or {}) <= known:
        raise ApiError(422, "INVALID_INPUT", field="accounts")


@router.get("")
def get_users(_: Admin) -> list[dict]:
    rows = [
        {
            "id": doc.id,
            **{
                name: doc.get(name)
                for name in ("name", "username", "role", "active", "accounts")
            },
        }
        for doc in get_db().collection("users").stream()
    ]
    return sorted(rows, key=lambda row: (not row["active"], row["name"].casefold()))


@router.post("", status_code=201)
def create_user(body: NewUser, _: Admin) -> dict:
    refuse_unknown_accounts(body.accounts)
    try:
        login = auth.create_user(
            email=login_email(body.username), password=body.pin, app=get_app()
        )
    except auth.EmailAlreadyExistsError as error:
        raise ApiError(409, "USERNAME_TAKEN") from error

    data = body.model_dump(exclude={"pin", "language"})
    try:
        user_doc(login.uid).create(
            {
                **data,
                "role": "user",
                "active": True,
                "screen_lang": body.language,
                "voice_lang": body.language,
                "sessions_valid_from": 0,
            }
        )
    except Exception:
        # Without its record the login is useless and would block the username.
        auth.delete_user(login.uid, get_app())
        raise
    return {"id": login.uid}


@router.patch("/{user_id}")
def change_user(user_id: str, body: UserChanges, _: Admin) -> dict:
    refuse_unknown_accounts(body.accounts)
    changes = body.model_dump(exclude_none=True)

    def save(transaction):
        if not read(user_doc(user_id), transaction):
            raise not_found()
        if changes:
            transaction.update(user_doc(user_id), changes)

    in_transaction(save)
    return {"id": user_id}


@router.post("/{user_id}/pin")
def reset_pin(user_id: str, body: NewPin, _: Admin) -> dict:
    if not read(user_doc(user_id)):
        raise not_found()
    auth.update_user(user_id, password=body.pin, app=get_app())
    user_doc(user_id).update({"sessions_valid_from": int(time.time())})
    return {"id": user_id}
