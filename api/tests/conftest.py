"""Tests call the API from outside, like a browser, with the local Firebase.

They use their own project there, so they never touch the data you try by hand. A
"demo-" project can never reach a real one.

API=old tests the Python API instead of the TypeScript one."""

import os
import socket
import subprocess
import time
from datetime import date, datetime
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

# One project per run, so test files can run at the same time.
PROJECT = f"demo-hisab-test-{os.getpid()}"
os.environ.update(
    GOOGLE_CLOUD_PROJECT=PROJECT,
    FIRESTORE_EMULATOR_HOST="127.0.0.1:8080",
    FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099",
    ADMIN_USERNAME="owner",
    ADMIN_PASSWORD="owner-password",
)

import httpx  # noqa: E402
import pytest  # noqa: E402
from google.auth.credentials import AnonymousCredentials  # noqa: E402
from google.cloud import firestore  # noqa: E402

FIRESTORE = "http://127.0.0.1:8080"
AUTH = "http://127.0.0.1:9099"
ROOT = Path(__file__).parents[2]
RULES = ROOT / "firestore.rules"
WEB = ROOT / "web"
MAX_PAISE = 999_999_999_00
OLD = os.environ.get("API") == "old"
only_old = pytest.mark.skipif(not OLD, reason="tested in web/server for the new API")

db = firestore.Client(project=PROJECT, credentials=AnonymousCredentials())


def now() -> datetime:
    return datetime.now(ZoneInfo("Asia/Kolkata"))


def today() -> date:
    return now().date()


if OLD:
    from fastapi.testclient import TestClient

    from app.main import app

    http = TestClient(app)
else:
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        PORT = free.getsockname()[1]
    http = httpx.Client(base_url=f"http://127.0.0.1:{PORT}", timeout=60)


@pytest.fixture(scope="session", autouse=True)
def api():
    if OLD:
        yield
        return
    server = subprocess.Popen(
        ["node", "server/dev.ts"], cwd=WEB, env={**os.environ, "PORT": str(PORT)}
    )
    try:
        for _ in range(100):
            assert server.poll() is None, "The API stopped"
            try:
                http.get("/api/health")
                break
            except httpx.ConnectError:
                time.sleep(0.1)
        yield
    finally:
        server.terminate()
        server.wait()


def set_admin(username: str, password: str) -> bool:
    """Set the admin login the way the owner does. False when it was refused."""
    env = {**os.environ, "ADMIN_USERNAME": username, "ADMIN_PASSWORD": password}
    if OLD:
        from app.auth import ensure_admin

        os.environ.update(env)
        try:
            ensure_admin()
            return True
        except RuntimeError:
            return False
        finally:
            os.environ.update(ADMIN_USERNAME="owner", ADMIN_PASSWORD="owner-password")
    return subprocess.run(["node", "scripts/set-admin.ts"], cwd=WEB, env=env).returncode == 0


def login_email(username: str) -> str:
    return f"{username}@hisab.invalid"


def create_admin() -> None:
    """Written directly, because running the command before every test is slow."""
    httpx.post(
        f"{AUTH}/identitytoolkit.googleapis.com/v1/projects/{PROJECT}/accounts",
        headers={"Authorization": "Bearer owner"},
        json={"localId": "admin", "email": login_email("owner"), "password": "owner-password"},
    ).raise_for_status()
    db.document("users/admin").set(
        {
            "name": "Admin", "username": "owner", "role": "admin", "active": True,
            "accounts": {}, "sessions_valid_from": 0, "screen_lang": "en", "voice_lang": "en",
        }
    )


@pytest.fixture(scope="session", autouse=True)
def rules():
    files = [{"name": "firestore.rules", "content": RULES.read_text()}]
    httpx.put(
        f"{FIRESTORE}/emulator/v1/projects/{PROJECT}:securityRules",
        json={"rules": {"files": files}},
    ).raise_for_status()


@pytest.fixture(autouse=True)
def empty_firebase():
    httpx.delete(
        f"{FIRESTORE}/emulator/v1/projects/{PROJECT}/databases/(default)/documents"
    ).raise_for_status()
    httpx.delete(f"{AUTH}/emulator/v1/projects/{PROJECT}/accounts").raise_for_status()
    create_admin()


def ask_firebase(action: str, email: str, password: str) -> str | None:
    """Log in or sign up like a browser. The header picks the test project."""
    response = httpx.post(
        f"{AUTH}/identitytoolkit.googleapis.com/v1/accounts:{action}",
        params={"key": "local"},
        headers={"Authorization": "Bearer owner"},
        json={
            "email": email,
            "password": password,
            "returnSecureToken": True,
            "targetProjectId": PROJECT,
        },
    )
    return response.json().get("idToken")


def sign_in(username: str, password: str) -> str | None:
    return ask_firebase("signInWithPassword", login_email(username), password)


class Person:
    """Someone logged in, with short helpers for the API."""

    def __init__(self, username: str, password: str, id: str = "admin"):
        self.id = id
        self.headers = {"Authorization": f"Bearer {sign_in(username, password)}"}

    def call(self, method: str, path: str, **options):
        return http.request(method, f"/api{path}", headers=self.headers, **options)

    def ok(self, method: str, path: str, **options):
        response = self.call(method, path, **options)
        assert response.is_success, response.text
        return response.json()

    def refused(self, code: str, method: str, path: str, **options) -> dict:
        response = self.call(method, path, **options)
        assert not response.is_success, response.text
        assert response.json()["code"] == code
        return response.json()

    def entry(self, account: str, amount=50000, type="out", date="2026-01-10", **more):
        return {
            "id": str(uuid4()),
            "account_id": account,
            "type": type,
            "amount_paise": amount,
            "date": date,
            "note": "",
            **more,
        }

    def add(self, account: str, *args, **more) -> dict:
        return self.ok("POST", "/entries", json=self.entry(account, *args, **more))

    def edit(self, entry: dict, **changes) -> tuple:
        body = {k: v for k, v in entry.items() if k not in ("id", "user_id")}
        return "PATCH", f"/entries/{entry['id']}", {"json": {**body, **changes}}


@pytest.fixture
def admin() -> Person:
    return Person("owner", "owner-password")


@pytest.fixture
def shop(admin) -> str:
    body = {"name": "Shop Cash", "opening_balance_paise": 100000}
    return admin.ok("POST", "/accounts", json=body)["id"]


@pytest.fixture
def home(admin) -> str:
    return admin.ok("POST", "/accounts", json={"name": "Home Cash"})["id"]


@pytest.fixture
def staff(admin):
    def create(username: str, accounts: dict) -> Person:
        body = {
            "name": username.title(),
            "username": username,
            "pin": "123456",
            "accounts": accounts,
        }
        user = admin.ok("POST", "/users", json=body)
        return Person(username, "123456", user["id"])

    return create


@pytest.fixture
def ramesh(staff, shop) -> Person:
    return staff("ramesh", {shop: {"can_see_balance": False}})


@pytest.fixture
def meena(staff, shop) -> Person:
    return staff("meena", {shop: {"can_see_balance": False}})
