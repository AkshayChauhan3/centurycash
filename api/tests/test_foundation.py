import httpx
import pytest
from fastapi.testclient import TestClient

from app.firebase import get_db
from app.main import app

DOCS = (
    "http://127.0.0.1:8080/v1/projects/demo-hisab/databases/(default)/documents"
)


@pytest.fixture
def login_token() -> str:
    response = httpx.post(
        "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp",
        params={"key": "local"},
        json={"returnSecureToken": True},
    )
    return response.raise_for_status().json()["idToken"]


def test_health():
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_api_can_use_firestore():
    doc = get_db().document("foundation/check")
    doc.set({"value": 1050})
    assert doc.get().to_dict() == {"value": 1050}


@pytest.mark.parametrize("logged_in", [False, True])
def test_direct_firestore_access_is_refused(logged_in, login_token):
    get_db().document("foundation/check").set({"value": 1050})
    headers = {"Authorization": f"Bearer {login_token}"} if logged_in else {}

    read = httpx.get(f"{DOCS}/foundation/check", headers=headers)
    write = httpx.patch(
        f"{DOCS}/foundation/check",
        headers=headers,
        json={"fields": {"value": {"integerValue": "1"}}},
    )

    assert read.status_code == 403
    assert write.status_code == 403
