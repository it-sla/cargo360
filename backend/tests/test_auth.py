from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.routing import APIRoute

from app.config import get_settings
from app.main import app
from tests.factories import headers_for, make_user


def login(client, username, password):
    return client.post("/api/v1/auth/login", json={"username": username, "password": password})


def test_seeded_admin_can_login_and_read_me(client):
    settings = get_settings()
    r = login(client, settings.SEED_ADMIN_USERNAME, settings.SEED_ADMIN_PASSWORD)
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "ADMIN"
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json() == body["user"]
    assert set(me.json()) == {"id", "username", "full_name", "role", "is_active"}


def test_token_claims(client):
    settings = get_settings()
    token = login(client, settings.SEED_ADMIN_USERNAME, settings.SEED_ADMIN_PASSWORD).json()[
        "access_token"
    ]
    claims = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])
    assert claims["role"] == "ADMIN"
    assert claims["sub"].isdigit()
    hours = (
        datetime.fromtimestamp(claims["exp"], timezone.utc) - datetime.now(timezone.utc)
    ).total_seconds() / 3600
    assert 11.9 < hours <= settings.JWT_EXPIRE_HOURS


def test_login_is_case_insensitive_on_username(client, db):
    user = make_user(db, "STAFF", password="password1")
    assert login(client, user.username.upper(), "password1").status_code == 200


def test_wrong_password_is_401(client, db):
    user = make_user(db, "STAFF", password="password1")
    r = login(client, user.username, "wrong-password")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"


def test_unknown_user_is_401(client):
    assert login(client, "nobody", "password1").status_code == 401


def test_inactive_user_cannot_login(client, db):
    user = make_user(db, "STAFF", password="password1", is_active=False)
    r = login(client, user.username, "password1")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"


def test_me_without_or_with_bad_token_is_401(client, db):
    assert client.get("/api/v1/auth/me").status_code == 401
    bad = {"Authorization": "Bearer not-a-token"}
    assert client.get("/api/v1/auth/me", headers=bad).status_code == 401
    user = make_user(db, "STAFF")
    expired = jwt.encode(
        {
            "sub": str(user.id),
            "role": "STAFF",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
        },
        get_settings().JWT_SECRET,
        algorithm="HS256",
    )
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert r.status_code == 401


def test_token_of_deactivated_user_stops_working(client, db):
    user = make_user(db, "STAFF")
    headers = headers_for(user)
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
    user.is_active = False
    db.flush()
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


def test_staff_cannot_create_users(client, staff_h):
    body = {"username": "x1", "full_name": "X", "role": "STAFF", "password": "password1"}
    r = client.post("/api/v1/users", json=body, headers=staff_h)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "FORBIDDEN"


def test_viewer_cannot_list_users(client, viewer_h):
    assert client.get("/api/v1/users", headers=viewer_h).status_code == 403


def test_admin_user_management(client, admin_h):
    body = {
        "username": " NewUser ",
        "full_name": "New User",
        "role": "VIEWER",
        "password": "password1",
    }
    created = client.post("/api/v1/users", json=body, headers=admin_h)
    assert created.status_code == 201
    user = created.json()
    assert user["username"] == "newuser"
    assert "password" not in user and "password_hash" not in user

    listed = client.get("/api/v1/users", headers=admin_h).json()
    assert {"items", "total", "page", "page_size"} == set(listed)
    assert "newuser" in [u["username"] for u in listed["items"]]

    patched = client.patch(
        f"/api/v1/users/{user['id']}",
        json={"role": "STAFF", "password": "another-pass"},
        headers=admin_h,
    )
    assert patched.status_code == 200
    assert patched.json()["role"] == "STAFF"
    assert login(client, "newuser", "another-pass").status_code == 200
    assert login(client, "newuser", "password1").status_code == 401

    client.patch(f"/api/v1/users/{user['id']}", json={"is_active": False}, headers=admin_h)
    assert login(client, "newuser", "another-pass").status_code == 401


def test_duplicate_username_is_409(client, admin_h):
    body = {"username": "dupe", "full_name": "D", "role": "STAFF", "password": "password1"}
    assert client.post("/api/v1/users", json=body, headers=admin_h).status_code == 201
    r = client.post("/api/v1/users", json={**body, "username": "DUPE"}, headers=admin_h)
    assert r.status_code == 409
    assert r.json()["error"] == {
        "code": "NAME_DUPLICATE",
        "message": "A record with this username already exists",
        "field": "username",
    }


def test_short_password_and_bad_role_are_422(client, admin_h):
    body = {"username": "shorty", "full_name": "S", "role": "STAFF", "password": "short"}
    r = client.post("/api/v1/users", json=body, headers=admin_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "password"
    r = client.post(
        "/api/v1/users", json={**body, "password": "password1", "role": "BOSS"}, headers=admin_h
    )
    assert r.status_code == 422 and r.json()["error"]["field"] == "role"


def test_patch_unknown_user_is_404(client, admin_h):
    r = client.patch("/api/v1/users/999999", json={"full_name": "Z"}, headers=admin_h)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND"


PUBLIC = {"/api/v1/health", "/api/v1/auth/login"}
PROTECTED_ROUTES = [
    (method, route.path)
    for route in app.routes
    if isinstance(route, APIRoute) and route.path not in PUBLIC
    for method in route.methods
]


@pytest.mark.parametrize(("method", "path"), PROTECTED_ROUTES)
def test_every_route_except_health_and_login_requires_a_token(client, method, path):
    concrete = path.replace("{", "").replace("}", "")  # path params become plain segments
    r = client.request(method, concrete)
    assert r.status_code == 401, (method, path)
    assert r.json()["error"]["code"] == "UNAUTHORIZED"
