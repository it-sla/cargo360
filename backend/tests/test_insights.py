from datetime import timedelta

from app.services.hawb_service import today_local
from tests.helpers import body, make_mawb, post


def insights(client, headers):
    r = client.get("/api/v1/reports/insights", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def codes_of(cards):
    return {c["code"] for c in cards}


# --- LOSS_SHIPMENTS -----------------------------------------------------------------------


def test_loss_shipments_fires(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000001", total="150.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBI00001", "10", mawb_no="160-30000001", af="100.00", booking_date=today),
    )
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["LOSS_SHIPMENTS"]["severity"] == "critical"
    assert cards["LOSS_SHIPMENTS"]["title"] == "1 loss-making shipments this month (-$50.00)"


def test_loss_shipments_absent_when_no_loss(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000002", total="50.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBI00002", "10", mawb_no="160-30000002", af="100.00", booking_date=today),
    )
    assert "LOSS_SHIPMENTS" not in codes_of(insights(client, viewer_h))


def test_fc_shipment_does_not_count_in_insights(client, ids, staff_h, viewer_h):
    """ADR-044: insight cards count PP/IFC only, like the reports."""
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000009", total="150.00")
    fc = body(ids, "HAWBI00009", "10", mawb_no="160-30000009", af="100.00", booking_date=today)
    post(client, staff_h, {**fc, "freight_term": "FC"})
    assert "LOSS_SHIPMENTS" not in codes_of(insights(client, viewer_h))


# --- LOW_MARGIN_SHIPMENTS -------------------------------------------------------------------


def test_low_margin_shipments_fires(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000003", total="980.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBI00003", "10", mawb_no="160-30000003", af="1000.00", booking_date=today),
    )
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["LOW_MARGIN_SHIPMENTS"]["title"] == "1 shipments below 5% margin"


def test_low_margin_shipments_absent_above_floor(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000009", total="500.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBI00009", "10", mawb_no="160-30000009", af="1000.00", booking_date=today),
    )
    assert "LOW_MARGIN_SHIPMENTS" not in codes_of(insights(client, viewer_h))


# --- TARGET_PACE ----------------------------------------------------------------------------


def test_target_pace_fires_with_a_target(client, ids, staff_h, admin_h, viewer_h):
    today = today_local()
    month_start = today.replace(day=1)
    client.put(
        f"/api/v1/targets/{month_start.strftime('%Y-%m')}",
        json={"grate_target": "1000.00", "weight_target_kg": "500.00"},
        headers=admin_h,
    )
    make_mawb(client, staff_h, mawb_no="160-30000004", total="500.00")
    post(
        client,
        staff_h,
        body(
            ids,
            "HAWBI00004",
            "10",
            mawb_no="160-30000004",
            af="1000.00",
            booking_date=today.isoformat(),
        ),
    )
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert "TARGET_PACE" in cards
    assert cards["TARGET_PACE"]["severity"] in ("info", "warning")
    assert "GRATE at" in cards["TARGET_PACE"]["title"]


def test_target_pace_absent_without_a_target(client, ids, staff_h, viewer_h):
    assert "TARGET_PACE" not in codes_of(insights(client, viewer_h))


# --- CUSTOMER_AT_RISK ------------------------------------------------------------------------


def test_customer_at_risk_fires(client, ids, staff_h, viewer_h):
    today = today_local()
    d1 = (today - timedelta(days=100)).isoformat()
    d2 = (today - timedelta(days=90)).isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000005", total="10.00")
    post(client, staff_h, body(ids, "HAWBI00005", "10", mawb_no="160-30000005", booking_date=d1))
    make_mawb(client, staff_h, mawb_no="160-30000006", total="10.00")
    post(client, staff_h, body(ids, "HAWBI00006", "10", mawb_no="160-30000006", booking_date=d2))

    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["CUSTOMER_AT_RISK"]["title"] == "1 regular customers have not shipped in 60 days"


def test_customer_at_risk_absent_with_a_recent_shipment(client, ids, staff_h, viewer_h):
    today = today_local()
    d1 = (today - timedelta(days=100)).isoformat()
    make_mawb(client, staff_h, mawb_no="160-30000007", total="10.00")
    post(client, staff_h, body(ids, "HAWBI00007", "10", mawb_no="160-30000007", booking_date=d1))
    make_mawb(client, staff_h, mawb_no="160-30000008", total="10.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBI00008", "10", mawb_no="160-30000008", booking_date=today.isoformat()),
    )
    assert "CUSTOMER_AT_RISK" not in codes_of(insights(client, viewer_h))


# --- LANE_COST_RISE --------------------------------------------------------------------------


def test_lane_cost_rise_fires(client, ids, staff_h, viewer_h):
    today = today_local()
    prev_day = (today.replace(day=1) - timedelta(days=1)).isoformat()
    this_day = today.isoformat()

    for i in range(3):
        mawb_no = f"160-3100000{i}"
        make_mawb(client, staff_h, mawb_no=mawb_no, total="100.00")
        post(
            client,
            staff_h,
            body(ids, f"HAWBL0{i}PREV", "10", mawb_no=mawb_no, booking_date=prev_day),
        )
    for i in range(3):
        mawb_no = f"160-3200000{i}"
        make_mawb(client, staff_h, mawb_no=mawb_no, total="120.00")
        post(
            client,
            staff_h,
            body(ids, f"HAWBL0{i}THIS", "10", mawb_no=mawb_no, booking_date=this_day),
        )

    cards = [c for c in insights(client, viewer_h) if c["code"] == "LANE_COST_RISE"]
    assert len(cards) == 1
    assert "KTM-JFK" in cards[0]["title"] and "20.00" in cards[0]["title"]


def test_lane_cost_rise_absent_with_fewer_than_three_hawbs(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-33000001", total="120.00")
    post(
        client,
        staff_h,
        body(ids, "HAWBLONE001", "10", mawb_no="160-33000001", booking_date=today),
    )
    assert "LANE_COST_RISE" not in codes_of(insights(client, viewer_h))


# --- CONSOLE_VS_SINGLE -----------------------------------------------------------------------


def test_console_vs_single_fires(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-34000001", total="300.00")
    for i in range(3):
        post(
            client,
            staff_h,
            body(
                ids, f"HAWBC0{i}CONS", "10", mawb_no="160-34000001", af="100.00", booking_date=today
            ),
        )
    for i in range(3):
        mawb_no = f"160-3500000{i}"
        make_mawb(client, staff_h, mawb_no=mawb_no, total="50.00")
        post(
            client,
            staff_h,
            body(ids, f"HAWBS0{i}SNGL", "10", mawb_no=mawb_no, af="100.00", booking_date=today),
        )

    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["CONSOLE_VS_SINGLE"]["severity"] == "info"
    assert "Console profit/kg" in cards["CONSOLE_VS_SINGLE"]["title"]


def test_console_vs_single_absent_with_fewer_than_three(client, ids, staff_h, viewer_h):
    today = today_local().isoformat()
    make_mawb(client, staff_h, mawb_no="160-36000001", total="10.00")
    post(
        client, staff_h, body(ids, "HAWBCS00001", "10", mawb_no="160-36000001", booking_date=today)
    )
    assert "CONSOLE_VS_SINGLE" not in codes_of(insights(client, viewer_h))


# --- ALLOCATION_MISMATCH ---------------------------------------------------------------------


def test_allocation_mismatch_fires(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h, mawb_no="160-37000001", total="500.00")
    post(
        client,
        staff_h,
        body(
            ids,
            "HAWBM00001",
            "100",
            mawb_no="160-37000001",
            mawb_fee_overridden=True,
            mawb_fee="600.00",
        ),
    )
    post(client, staff_h, body(ids, "HAWBM00002", "100", mawb_no="160-37000001"))

    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["ALLOCATION_MISMATCH"]["title"] == "1 MAWBs where HAWB shares do not add up"


def test_allocation_mismatch_absent_when_balanced(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h, mawb_no="160-38000001", total="100.00")
    post(client, staff_h, body(ids, "HAWBM00003", "10", mawb_no="160-38000001"))
    assert "ALLOCATION_MISMATCH" not in codes_of(insights(client, viewer_h))


# --- WEIGHT_TARGET_PACE ----------------------------------------------------------------------


def _set_target(client, admin_h, grate="1000.00", weight="500.00"):
    month = today_local().replace(day=1).strftime("%Y-%m")
    client.put(
        f"/api/v1/targets/{month}",
        json={"grate_target": grate, "weight_target_kg": weight},
        headers=admin_h,
    )


def test_weight_target_pace_fires_with_a_target(client, ids, staff_h, admin_h, viewer_h):
    _set_target(client, admin_h)
    make_mawb(client, staff_h, mawb_no="160-31000001", total="50.00")
    post(
        client,
        staff_h,
        body(
            ids,
            "HAWBW00001",
            "10",
            mawb_no="160-31000001",
            af="100.00",
            booking_date=today_local().isoformat(),
        ),
    )
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["WEIGHT_TARGET_PACE"]["title"].startswith("Weight at 2.00% of target")
    assert cards["WEIGHT_TARGET_PACE"]["severity"] == "warning"


def test_weight_target_pace_absent_without_a_target(client, ids, staff_h, viewer_h):
    assert "WEIGHT_TARGET_PACE" not in codes_of(insights(client, viewer_h))


# --- MARGIN_DROP -----------------------------------------------------------------------------


def _hawb_in(client, ids, staff_h, n, when, af, fee):
    make_mawb(client, staff_h, mawb_no=f"160-3200000{n}", total=fee)
    post(
        client,
        staff_h,
        body(ids, f"HAWBM0000{n}", "10", mawb_no=f"160-3200000{n}", af=af, booking_date=when),
    )


def test_margin_drop_fires(client, ids, staff_h, viewer_h):
    today = today_local()
    last_month = (today.replace(day=1) - timedelta(days=5)).isoformat()
    _hawb_in(client, ids, staff_h, 1, last_month, "1000.00", "100.00")  # 90.00% margin
    for n in (2, 3, 4):
        _hawb_in(client, ids, staff_h, n, today.isoformat(), "100.00", "95.00")  # 5.00% margin
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["MARGIN_DROP"]["title"] == "Margin down 85.00 pts vs last month (90.00% → 5.00%)"


def test_margin_drop_absent_when_margins_are_equal(client, ids, staff_h, viewer_h):
    today = today_local()
    last_month = (today.replace(day=1) - timedelta(days=5)).isoformat()
    _hawb_in(client, ids, staff_h, 1, last_month, "100.00", "50.00")
    for n in (2, 3, 4):
        _hawb_in(client, ids, staff_h, n, today.isoformat(), "100.00", "50.00")
    assert "MARGIN_DROP" not in codes_of(insights(client, viewer_h))


# --- STALE_INQUIRIES -------------------------------------------------------------------------


def _inquiry(client, staff_h, days_ago):
    when = (today_local() - timedelta(days=days_ago)).isoformat()
    r = client.post(
        "/api/v1/inquiries",
        json={"inquiry_date": when, "direction": "EXPORT", "shipper_text": "Demo Shipper"},
        headers=staff_h,
    )
    assert r.status_code == 201, r.text


def test_stale_inquiries_fires(client, ids, staff_h, viewer_h):
    _inquiry(client, staff_h, 31)  # never moved to the pipeline: not stale (Q71)
    assert "STALE_INQUIRIES" not in codes_of(insights(client, viewer_h))
    listed = client.get("/api/v1/inquiries", headers=staff_h).json()["items"]
    client.post(f"/api/v1/inquiries/{listed[0]['id']}/pipeline", headers=staff_h)
    cards = {c["code"]: c for c in insights(client, viewer_h)}
    assert cards["STALE_INQUIRIES"]["title"] == (
        "1 inquiries have been in the pipeline for more than 30 days"
    )


def test_stale_inquiries_absent_for_a_recent_inquiry(client, ids, staff_h, viewer_h):
    _inquiry(client, staff_h, 5)
    assert "STALE_INQUIRIES" not in codes_of(insights(client, viewer_h))
