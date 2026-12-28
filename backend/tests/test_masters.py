import pytest

from tests.factories import make_user

# path -> (create body, expected stored values, same record in another case, search text, field)
RESOURCES = {
    "airlines": (
        {"iata_code": " zy ", "name": "Zed Airways", "awb_prefix": "998"},
        {"iata_code": "ZY", "name": "Zed Airways", "awb_prefix": "998"},
        {"iata_code": "Zy", "name": "Other", "awb_prefix": "997"},
        "zed air",
        "iata_code",
    ),
    "airports": (
        {"code": "zqz", "city": "Zedville", "country_code": "zz"},
        {"code": "ZQZ", "city": "Zedville", "country_code": "ZZ"},
        {"code": "ZqZ"},
        "zedvil",
        "code",
    ),
    "products": (
        {"name": " zed goods "},
        {"name": "ZED GOODS"},
        {"name": "zed Goods"},
        "ed goo",
        "name",
    ),
    "customers": (
        {"name": "Zed Trading Co"},
        {"name": "Zed Trading Co"},
        {"name": "ZED TRADING CO"},
        "TRADING co",
        "name",
    ),
    "parties": (
        {"name": "Zed Shipper Ltd", "address": "1 Zed Road"},
        {"name": "Zed Shipper Ltd", "address": "1 Zed Road"},
        {"name": "zed shipper ltd"},
        "shipper LTD",
        "name",
    ),
    "account-executives": (
        {"initials": "zz", "full_name": "Zed Person"},
        {"initials": "ZZ", "full_name": "Zed Person", "user_id": None},
        {"initials": "Zz"},
        "zed per",
        "initials",
    ),
}
PATHS = list(RESOURCES)


def url(path, suffix=""):
    return f"/api/v1/{path}{suffix}"


@pytest.mark.parametrize("path", PATHS)
def test_create_normalises_and_returns_the_record(client, staff_h, path):
    body, expected, *_ = RESOURCES[path]
    r = client.post(url(path), json=body, headers=staff_h)
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["is_active"] is True and isinstance(out["id"], int)
    assert {k: out[k] for k in expected} == expected


@pytest.mark.parametrize("path", PATHS)
def test_viewer_cannot_read_or_write_masters(client, viewer_h, path):
    """Masters is ADMIN+STAFF only (ADR-023); VIEWER is Dashboard-only."""
    assert client.get(url(path), headers=viewer_h).status_code == 403
    body = RESOURCES[path][0]
    r = client.post(url(path), json=body, headers=viewer_h)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "FORBIDDEN"
    assert (
        client.patch(url(path, "/1"), json={"is_active": False}, headers=viewer_h).status_code
        == 403
    )


@pytest.mark.parametrize("path", PATHS)
def test_admin_can_read_and_write_masters(client, admin_h, path):
    assert client.get(url(path), headers=admin_h).status_code == 200
    body = RESOURCES[path][0]
    assert client.post(url(path), json=body, headers=admin_h).status_code == 201


@pytest.mark.parametrize("path", PATHS)
def test_duplicate_is_409_name_duplicate_ignoring_case(client, staff_h, path):
    body, _, other_case, _, field = RESOURCES[path]
    assert client.post(url(path), json=body, headers=staff_h).status_code == 201
    dup = {**body, **other_case}
    if path == "airlines":
        dup["awb_prefix"] = "997"  # only the iata_code should collide
    r = client.post(url(path), json=dup, headers=staff_h)
    assert r.status_code == 409, r.text
    error = r.json()["error"]
    assert error["code"] == "NAME_DUPLICATE" and error["field"] == field


@pytest.mark.parametrize("path", PATHS)
def test_search_is_case_insensitive_contains(client, staff_h, path):
    body, expected, _, search, _ = RESOURCES[path]
    client.post(url(path), json=body, headers=staff_h)
    for text in (search, search.upper(), search.lower()):
        found = client.get(url(path), params={"q": text}, headers=staff_h).json()
        assert found["total"] == 1, (text, found)
        assert found["items"][0]["id"]
    assert (
        client.get(url(path), params={"q": "no-such-thing-xyz"}, headers=staff_h).json()["total"]
        == 0
    )


@pytest.mark.parametrize("path", PATHS)
def test_active_filter_and_deactivation(client, staff_h, path):
    body, _, _, search, _ = RESOURCES[path]
    created = client.post(url(path), json=body, headers=staff_h).json()
    r = client.patch(url(path, f"/{created['id']}"), json={"is_active": False}, headers=staff_h)
    assert r.status_code == 200 and r.json()["is_active"] is False

    def total(active=None):
        params = {"q": search, **({"active": active} if active else {})}
        return client.get(url(path), params=params, headers=staff_h).json()["total"]

    assert total() == 0  # default: active only
    assert total("true") == 0
    assert total("false") == 1
    assert total("all") == 1


@pytest.mark.parametrize("path", PATHS)
def test_patch_updates_and_unknown_id_is_404(client, staff_h, path):
    body, _, _, _, field = RESOURCES[path]
    created = client.post(url(path), json=body, headers=staff_h).json()
    r = client.patch(url(path, f"/{created['id']}"), json={"is_active": False}, headers=staff_h)
    assert r.json()["id"] == created["id"] and r.json()[field] == created[field]
    missing = client.patch(url(path, "/999999"), json={"is_active": False}, headers=staff_h)
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "NOT_FOUND"
    unknown = client.patch(url(path, f"/{created['id']}"), json={"bogus": 1}, headers=staff_h)
    assert unknown.status_code == 422 and unknown.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("path", PATHS)
def test_list_is_paged(client, staff_h, path):
    r = client.get(url(path), params={"page_size": 2, "active": "all"}, headers=staff_h).json()
    assert set(r) == {"items", "total", "page", "page_size"}
    assert r["page"] == 1 and r["page_size"] == 2 and len(r["items"]) <= 2
    assert client.get(url(path), params={"page_size": 201}, headers=staff_h).status_code == 422


def test_party_postal_code_round_trips_through_create_and_patch(client, staff_h):
    r = client.post(
        url("parties"),
        json={"name": "Postal Test Ltd", "address": "1 Road", "postal_code": "44600"},
        headers=staff_h,
    )
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["postal_code"] == "44600"

    patched = client.patch(
        url("parties", f"/{out['id']}"), json={"postal_code": "44601"}, headers=staff_h
    )
    assert patched.status_code == 200 and patched.json()["postal_code"] == "44601"


def test_seeded_airlines_can_be_searched_by_code_or_name(client, staff_h):
    r = client.get(url("airlines"), params={"q": "cx"}, headers=staff_h).json()
    assert [a["awb_prefix"] for a in r["items"]] == ["160"]


def test_airport_code_must_be_three_letters(client, staff_h):
    r = client.post(url("airports"), json={"code": "AB"}, headers=staff_h)
    assert r.status_code == 422
    assert r.json()["error"] == {
        "code": "VALIDATION_ERROR",
        "message": r.json()["error"]["message"],
        "field": "code",
    }


def test_airline_prefix_must_be_three_digits(client, staff_h):
    body = {"iata_code": "QQ", "name": "Q Air", "awb_prefix": "12A"}
    r = client.post(url("airlines"), json=body, headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "awb_prefix"


def test_patch_cannot_null_a_required_field(client, staff_h):
    created = client.post(url("customers"), json={"name": "Nullable Co"}, headers=staff_h).json()
    r = client.patch(url("customers", f"/{created['id']}"), json={"name": None}, headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "name"


def test_account_executive_user_link(client, db, staff_h):
    user = make_user(db, "STAFF")
    ok = client.post(
        url("account-executives"), json={"initials": "qa", "user_id": user.id}, headers=staff_h
    )
    assert ok.status_code == 201 and ok.json()["user_id"] == user.id

    again = client.post(
        url("account-executives"), json={"initials": "qb", "user_id": user.id}, headers=staff_h
    )
    assert again.status_code == 409 and again.json()["error"]["field"] == "user_id"

    missing = client.post(
        url("account-executives"), json={"initials": "qc", "user_id": 999999}, headers=staff_h
    )
    assert missing.status_code == 422
    assert missing.json()["error"]["code"] == "REFERENCE_INACTIVE"
