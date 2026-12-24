import httpx
import pytest
from conftest import FIRESTORE, PROJECT, db, http

DOCS = (
    f"{FIRESTORE}/v1/projects/{PROJECT}/databases/(default)/documents"
)


@pytest.fixture
def login_token(admin) -> str:
    return admin.headers["Authorization"].removeprefix("Bearer ")


def test_health():
    response = http.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("logged_in", [False, True])
def test_direct_firestore_access_is_refused(logged_in, login_token):
    db.document("foundation/check").set({"value": 1050})
    headers = {"Authorization": f"Bearer {login_token}"} if logged_in else {}

    read = httpx.get(f"{DOCS}/foundation/check", headers=headers)
    write = httpx.patch(
        f"{DOCS}/foundation/check",
        headers=headers,
        json={"fields": {"value": {"integerValue": "1"}}},
    )

    assert read.status_code == 403
    assert write.status_code == 403
