def put_target(client, headers, yyyy_mm, grate="10000.00", kg="5000.00"):
    return client.put(
        f"/api/v1/targets/{yyyy_mm}",
        json={"grate_target": grate, "weight_target_kg": kg},
        headers=headers,
    )


def test_create_and_list_targets_by_year(client, admin_h):
    assert put_target(client, admin_h, "2026-01").status_code == 200
    assert put_target(client, admin_h, "2026-02", grate="12000.00", kg="6000.00").status_code == 200

    r = client.get("/api/v1/targets", params={"year": 2026}, headers=admin_h)
    assert r.status_code == 200
    rows = r.json()
    assert [row["month"] for row in rows] == ["2026-01-01", "2026-02-01"]
    assert rows[0]["grate_target"] == "10000.00"
    assert rows[1]["weight_target_kg"] == "6000.00"


def test_put_target_upserts_and_rereads_correctly(client, admin_h):
    put_target(client, admin_h, "2026-03", grate="1000.00", kg="100.00")
    r = put_target(client, admin_h, "2026-03", grate="2000.00", kg="200.00")
    assert r.status_code == 200
    assert r.json()["grate_target"] == "2000.00" and r.json()["weight_target_kg"] == "200.00"

    listed = client.get("/api/v1/targets", params={"year": 2026}, headers=admin_h).json()
    assert len([row for row in listed if row["month"] == "2026-03-01"]) == 1


def test_bad_month_format_is_422(client, admin_h):
    r = client.put(
        "/api/v1/targets/2026-13",
        json={"grate_target": "1.00", "weight_target_kg": "1.00"},
        headers=admin_h,
    )
    assert r.status_code == 422


def test_staff_and_viewer_cannot_use_targets(client, staff_h, viewer_h):
    assert put_target(client, staff_h, "2026-04").status_code == 403
    assert client.get("/api/v1/targets", params={"year": 2026}, headers=viewer_h).status_code == 403


def test_targets_require_a_token(client):
    r = client.get("/api/v1/targets", params={"year": 2026})
    assert r.status_code == 401
