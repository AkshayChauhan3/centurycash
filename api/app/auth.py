"""Who is calling, and the admin login that comes from the environment."""

import hashlib
import hmac
import os
import secrets
import time
from dataclasses import dataclass, field
from typing import Annotated

from fastapi import APIRouter, Depends, Header
from firebase_admin import auth
from google.auth.exceptions import TransportError
from pydantic import TypeAdapter

from .errors import ApiError
from .fields import Input, Language, Username
from .firebase import get_app, get_db, is_local, read

router = APIRouter(prefix="/api")

ADMIN_ID = "admin"
MIN_ADMIN_PASSWORD = 8


def login_email(username: str) -> str:
    # Firebase wants an email. ".invalid" can never be a real address, so
    # nobody can receive a password reset for it.
    return f"{username}@hisab.invalid"


@dataclass(frozen=True)
class User:
    id: str
    name: str
    username: str
    role: str
    active: bool
    screen_lang: str
    voice_lang: str
    sessions_valid_from: int = 0
    accounts: dict[str, dict] = field(default_factory=dict)

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    def can_use(self, account_id: str) -> bool:
        return self.is_admin or account_id in self.accounts

    def can_see_balance(self, account_id: str) -> bool:
        return self.is_admin or bool(
            self.accounts.get(account_id, {}).get("can_see_balance")
        )


def load_user(user_id: str, transaction=None) -> User:
    data = read(get_db().document(f"users/{user_id}"), transaction)
    if not data or not data["active"]:
        raise ApiError(401, "LOGIN_REQUIRED")
    return User(id=user_id, **data)


def current_user(authorization: Annotated[str, Header()] = "") -> User:
    token = authorization.removeprefix("Bearer ")
    if not token:
        raise ApiError(401, "LOGIN_REQUIRED")
    try:
        claims = auth.verify_id_token(token, get_app(), clock_skew_seconds=10)
    except (ValueError, auth.InvalidIdTokenError) as error:
        raise ApiError(401, "LOGIN_REQUIRED") from error
    except (auth.CertificateFetchError, TransportError) as error:
        raise ApiError(503, "BUSY") from error
    user = load_user(claims["uid"])
    # A new PIN ends every older login at once.
    if claims["auth_time"] < user.sessions_valid_from:
        raise ApiError(401, "LOGIN_REQUIRED")
    return user


def admin_only(user: Annotated[User, Depends(current_user)]) -> User:
    if not user.is_admin:
        raise ApiError(403, "ADMIN_ONLY")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
Admin = Annotated[User, Depends(admin_only)]


def _hash(username: str, password: str, salt: str) -> str:
    text = f"{username}\n{password}".encode()
    return hashlib.scrypt(text, salt=salt.encode(), n=2**14, r=8, p=1).hex()


def ensure_admin() -> None:
    """Make the admin login match ADMIN_USERNAME and ADMIN_PASSWORD."""
    username = TypeAdapter(Username).validate_python(os.environ["ADMIN_USERNAME"])
    password = os.environ["ADMIN_PASSWORD"]
    if len(password) < MIN_ADMIN_PASSWORD:
        raise RuntimeError(
            f"ADMIN_PASSWORD needs at least {MIN_ADMIN_PASSWORD} characters"
        )

    db, app = get_db(), get_app()
    setting = db.document("settings/admin_login")
    saved = read(setting)
    if saved and hmac.compare_digest(
        saved["hash"], _hash(username, password, saved["salt"])
    ):
        return  # Unchanged. Setting it again would log the admin out.

    login = {"email": login_email(username), "password": password}
    try:
        auth.update_user(ADMIN_ID, app=app, **login)
    except auth.UserNotFoundError:
        auth.create_user(uid=ADMIN_ID, app=app, **login)

    db.document(f"users/{ADMIN_ID}").set(
        {
            "name": "Admin",
            "username": username,
            "role": "admin",
            "active": True,
            "accounts": {},
            "sessions_valid_from": int(time.time()),
            **({} if saved else {"screen_lang": "en", "voice_lang": "en"}),
        },
        merge=True,
    )
    salt = secrets.token_hex(16)
    setting.set({"salt": salt, "hash": _hash(username, password, salt)})


@router.get("/config")
def config() -> dict:
    """What the browser needs to log in. The web API key is public by design."""
    return {
        "projectId": os.environ["GOOGLE_CLOUD_PROJECT"],
        "apiKey": os.environ.get("FIREBASE_WEB_API_KEY", "local"),
        "local": is_local(),
    }


def me_view(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "role": user.role,
        "screen_lang": user.screen_lang,
        "voice_lang": user.voice_lang,
    }


@router.get("/me")
def me(user: CurrentUser) -> dict:
    return me_view(user)


class Settings(Input):
    screen_lang: Language | None = None
    voice_lang: Language | None = None


@router.patch("/me")
def change_settings(body: Settings, user: CurrentUser) -> dict:
    changes = body.model_dump(exclude_none=True)
    if changes:
        get_db().document(f"users/{user.id}").update(changes)
    return me_view(load_user(user.id))
