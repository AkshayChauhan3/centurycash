import pytest
from conftest import Person, ask_firebase, http, sign_in

from app import users
from app.auth import ensure_admin


def test_login_is_required():
    assert http.get("/api/me").json() == {"code": "LOGIN_REQUIRED"}
    bad = http.get("/api/me", headers={"Authorization": "Bearer nonsense"})
    assert bad.status_code == 401


def test_a_self_made_login_gets_nothing():  # G4
    stranger = ("stranger@example.com", "123456")
    ask_firebase("signUp", *stranger)
    token = ask_firebase("signInWithPassword", *stranger)
    assert token
    assert http.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_admin_login_follows_the_environment(admin, monkeypatch):
    ensure_admin()
    admin.ok("GET", "/me")  # An unchanged restart keeps the login.

    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "another-password")
    ensure_admin()
    assert sign_in("owner", "owner-password") is None
    assert Person("boss", "another-password").ok("GET", "/me")["role"] == "admin"

    monkeypatch.setenv("ADMIN_PASSWORD", "short")
    with pytest.raises(RuntimeError):
        ensure_admin()


def test_users_cannot_do_admin_work(ramesh, shop):
    for method, path in (
        ("GET", "/users"),
        ("POST", "/users"),
        ("PATCH", f"/accounts/{shop}"),
        ("POST", f"/accounts/{shop}/lock"),
        ("GET", "/dashboard"),
    ):
        ramesh.refused("ADMIN_ONLY", method, path)


def test_settings_are_kept(ramesh):
    ramesh.ok("PATCH", "/me", json={"screen_lang": "gu", "voice_lang": "hi"})
    me = Person("ramesh", "123456").ok("GET", "/me")
    assert (me["screen_lang"], me["voice_lang"]) == ("gu", "hi")
    ramesh.refused("INVALID_INPUT", "PATCH", "/me", json={"screen_lang": "fr"})


def test_accounts(admin, shop, home):
    admin.ok("PATCH", f"/accounts/{shop}", json={"name": "Counter"})
    admin.refused("ACCOUNT_NAME_TAKEN", "POST", "/accounts", json={"name": "counter"})
    admin.refused("INVALID_INPUT", "POST", "/accounts", json={"name": "  "})
    names = {row["name"]: row["balance_paise"] for row in admin.ok("GET", "/accounts")}
    assert names == {"Counter": 100000, "Home Cash": 0}


def test_inactive_account_keeps_history(admin, shop, ramesh):  # E13
    entry = ramesh.add(shop)
    admin.ok("PATCH", f"/accounts/{shop}", json={"active": False})
    ramesh.refused("ACCOUNT_INACTIVE", "POST", "/entries", json=ramesh.entry(shop))
    ramesh.refused("ACCOUNT_INACTIVE", *ramesh.edit(entry)[:2], **ramesh.edit(entry)[2])
    assert ramesh.ok("GET", "/entries")["entries"] == [entry]
    assert admin.ok("GET", "/accounts")[0]["balance_paise"] == 50000


def test_user_sees_only_assigned_accounts(ramesh, shop, home):  # AC2
    rows = ramesh.ok("GET", "/accounts")
    assert [row["id"] for row in rows] == [shop]
    assert "balance_paise" not in rows[0] and "opening_balance_paise" not in rows[0]
    ramesh.refused("ACCOUNT_NOT_ASSIGNED", "POST", "/entries", json=ramesh.entry(home))


def test_taken_username_and_bad_input(admin, ramesh):  # E28
    body = {"name": "Other", "username": "RAMESH", "pin": "654321"}
    admin.refused("USERNAME_TAKEN", "POST", "/users", json=body)
    new = {"name": "Other", "username": "other", "pin": "654321"}
    for wrong in ({"pin": "1234"}, {"pin": "abcdef"}, {"username": "a b"}, {"accounts": {"x": {}}}):
        admin.refused("INVALID_INPUT", "POST", "/users", json=new | wrong)


def test_failed_creation_leaves_no_half_user(admin, monkeypatch):  # E28
    body = {"name": "Other", "username": "other", "pin": "654321"}
    with monkeypatch.context() as broken:
        broken.setattr(users, "user_doc", lambda _: 1 / 0)
        with pytest.raises(ZeroDivisionError):
            admin.call("POST", "/users", json=body)
    admin.ok("POST", "/users", json=body)


def test_new_pin_ends_old_logins(admin, ramesh, monkeypatch):
    # Logins count whole seconds, so pretend the reset came a moment later.
    monkeypatch.setattr(users.time, "time", lambda: 4102444800)
    admin.ok("POST", f"/users/{ramesh.id}/pin", json={"pin": "999999"})
    ramesh.refused("LOGIN_REQUIRED", "GET", "/me")
    assert sign_in("ramesh", "123456") is None
    assert sign_in("ramesh", "999999")


def test_deactivated_user_is_out_at_once(admin, ramesh, shop):  # E12
    ramesh.add(shop)
    admin.ok("PATCH", f"/users/{ramesh.id}", json={"active": False})
    ramesh.refused("LOGIN_REQUIRED", "GET", "/me")
    ramesh.refused("LOGIN_REQUIRED", "POST", "/entries", json=ramesh.entry(shop))
    assert admin.ok("GET", "/entries")["entries"][0]["user_id"] == ramesh.id
    assert "Ramesh" in [row["name"] for row in admin.ok("GET", "/users")]


def test_admin_cannot_be_changed_as_a_user(admin):
    admin.refused("NOT_FOUND", "PATCH", "/users/admin", json={"active": False})
    admin.refused("NOT_FOUND", "POST", "/users/admin/pin", json={"pin": "123456"})
