from datetime import date, timedelta

from app.models import Party
from app.services.hawb_service import today_local
from app.services.reports import compare_range
from tests.helpers import body, make_mawb, post

NOTES = "/api/v1/notifications"


def _seed(client, db, ids, staff_h):
    """Decliner: 2000 -> 500 (-75%). Gainer: 1500 -> 3000 (+100%). Small: 100 -> 400 (under the
    $1,000 floor). Current = last 30 days, previous = the 30 days before."""
    gainer = Party(name="Gainer Co")  # a shipper is the customer (Q62)
    small = Party(name="Small Co")
    db.add_all([gainer, small])
    db.flush()
    today = today_local()
    cur, prev = (today - timedelta(days=5)).isoformat(), (today - timedelta(days=40)).isoformat()
    make_mawb(client, staff_h, total="10.00")
    plan = [
        ("HAWBN00001", ids["shipper"], prev, "2000.00"),
        ("HAWBN00002", ids["shipper"], cur, "500.00"),
        ("HAWBN00003", gainer, prev, "1500.00"),
        ("HAWBN00004", gainer, cur, "3000.00"),
        ("HAWBN00005", small, prev, "100.00"),
        ("HAWBN00006", small, cur, "400.00"),
    ]
    for hawb_no, customer, when, af in plan:
        r = post(
            client,
            staff_h,
            body(ids, hawb_no, "10", booking_date=when, af=af, shipper_id=customer.id),
        )
        assert r.status_code == 201, r.text


def test_compare_range_pop_and_yoy():
    assert compare_range(date(2026, 3, 1), date(2026, 3, 31), "yoy") == (
        date(2025, 3, 1),
        date(2025, 3, 31),
    )
    assert compare_range(date(2026, 3, 1), date(2026, 3, 31), "pop") == (
        date(2026, 1, 29),
        date(2026, 2, 28),
    )
    assert compare_range(date(2024, 2, 29), date(2024, 2, 29), "yoy")[0] == date(2023, 2, 28)


def test_customer_movers_pop(client, db, ids, staff_h, viewer_h):
    _seed(client, db, ids, staff_h)
    today = today_local()
    params = {
        "date_from": (today - timedelta(days=29)).isoformat(),
        "date_to": today.isoformat(),
        "compare": "pop",
    }
    r = client.get("/api/v1/reports/customer-movers", params=params, headers=viewer_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["compare"] == "pop"
    loser = out["decliners"][0]
    assert loser["label"] == "Demo Customer" and loser["change"] == "-1500.00"
    assert loser["growth_pct"] == "-75.00" and loser["cur_revenue"] == "500.00"
    assert [g["label"] for g in out["gainers"]][0] == "Gainer Co"
    assert out["gainers"][0]["growth_pct"] == "100.00"


def test_kpis_previous_period_follows_compare_mode(client, db, ids, staff_h, viewer_h):
    _seed(client, db, ids, staff_h)
    today = today_local()
    params = {
        "date_from": (today - timedelta(days=29)).isoformat(),
        "date_to": today.isoformat(),
    }
    pop = client.get(
        "/api/v1/reports/kpis", params={**params, "compare": "pop"}, headers=viewer_h
    ).json()
    yoy = client.get("/api/v1/reports/kpis", params=params, headers=viewer_h).json()
    assert pop["previous_period"]["shipments"] == 3
    assert yoy["previous_period"]["shipments"] == 0


def test_notifications_threshold_and_state(client, db, ids, staff_h, viewer_h):
    _seed(client, db, ids, staff_h)
    out = client.get(NOTES, headers=viewer_h).json()
    customer_items = {i["code"]: i for i in out["items"] if i["code"].startswith("CUSTOMER_")}
    assert "Demo Customer" in customer_items["CUSTOMER_DECLINING"]["title"]
    assert "75%" in customer_items["CUSTOMER_DECLINING"]["title"]
    assert "Gainer Co" in customer_items["CUSTOMER_GROWING"]["title"]
    assert not any("Small Co" in i["title"] for i in out["items"])  # under the $1,000 floor
    assert out["unread_count"] == len(out["items"]) and "Customer" in out["categories"]

    key = customer_items["CUSTOMER_DECLINING"]["key"]
    assert client.post(f"{NOTES}/seen", json={"keys": [key]}, headers=viewer_h).status_code == 204
    after = client.get(NOTES, headers=viewer_h).json()
    assert after["unread_count"] == out["unread_count"] - 1
    assert next(i for i in after["items"] if i["key"] == key)["seen"] is True

    assert client.post(f"{NOTES}/seen-all", headers=viewer_h).status_code == 204
    assert client.get(NOTES, headers=viewer_h).json()["unread_count"] == 0

    client.post(f"{NOTES}/snooze", json={"key": key, "days": 7}, headers=viewer_h)
    keys = {i["key"] for i in client.get(NOTES, headers=viewer_h).json()["items"]}
    assert key not in keys
    gain_key = customer_items["CUSTOMER_GROWING"]["key"]
    client.post(f"{NOTES}/snooze", json={"key": gain_key, "days": None}, headers=viewer_h)
    keys = {i["key"] for i in client.get(NOTES, headers=viewer_h).json()["items"]}
    assert gain_key not in keys

    only = client.get(NOTES, params={"category": "Targets"}, headers=viewer_h).json()
    assert all(i["category"] == "Targets" for i in only["items"])


def test_notifications_are_viewer_only(client, staff_h, admin_h):
    for headers in (staff_h, admin_h):
        assert client.get(NOTES, headers=headers).status_code == 403
        assert client.post(f"{NOTES}/seen-all", headers=headers).status_code == 403


def test_weight_target_pace_is_in_the_targets_category(client, db, ids, staff_h, admin_h, viewer_h):
    month = today_local().replace(day=1).strftime("%Y-%m")
    client.put(
        f"/api/v1/targets/{month}",
        json={"grate_target": "1000.00", "weight_target_kg": "500.00"},
        headers=admin_h,
    )
    items = client.get(NOTES, headers=viewer_h).json()["items"]
    categories = {i["code"]: i["category"] for i in items}
    assert categories["WEIGHT_TARGET_PACE"] == "Targets"
