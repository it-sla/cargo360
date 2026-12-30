from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.models import Customer, Hawb, Party
from app.services.hawb_service import today_local
from tests.helpers import MAWB, body, fees, get, make_mawb, post, set_charge_defaults

HAWB_OUT_ORDER = (
    "hawb_no mawb_no airline booking_date direction freight_term service won_type incoterm "
    "customer shipper "
    "consignee destination_airport country_code product ae chargeable_kg actual_kg volumetric_kg "
    "pieces selling_rate af "
    "fuel pu tc c16 c79 c90 origin_charge hawb_fee freight_revenue mawb_fee mawb_fee_overridden "
    "profit our_profit ups_share margin_pct profit_per_kg cost_per_kg sell_rate_per_kg is_console "
    "is_legacy inquiry_id remarks created_at updated_at dimensions delivered_on delivery_overdue "
    "delivery_business_days"
).split()


def test_sprint_demo_three_hawb_console_and_total_change(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    for no, kg in (("HAWB000001", "100"), ("HAWB000002", "200"), ("HAWB000003", "300")):
        assert post(client, staff_h, body(ids, no, kg)).status_code == 201
    assert fees(client, staff_h) == {
        "HAWB000001": "166.67",
        "HAWB000002": "333.33",
        "HAWB000003": "500.00",
    }
    assert get(client, staff_h, "HAWB000001")["profit"] == "833.33"

    r = client.patch(f"/api/v1/mawbs/{MAWB}", json={"total_cost": "1200.00"}, headers=staff_h)
    assert r.status_code == 200 and r.json()["warnings"] == []
    assert fees(client, staff_h) == {
        "HAWB000001": "200.00",
        "HAWB000002": "400.00",
        "HAWB000003": "600.00",
    }
    assert get(client, staff_h, "HAWB000001")["profit"] == "800.00"
    assert get(client, staff_h, "HAWB000003")["profit"] == "2400.00"  # af 10.00/kg x 300 kg
    mawb = client.get(f"/api/v1/mawbs/{MAWB}", headers=staff_h).json()
    assert mawb["allocated_total"] == "1200.00" and mawb["is_console"] is True


def test_create_returns_data_and_warnings_with_documented_field_order(
    client, ids, staff_h, admin_h
):
    make_mawb(client, staff_h, total="2778.07")
    # pu/tc/c16/c79/c90 are no longer client-supplied — DTD's admin-configured defaults drive
    # them. Flat pu_min/tc_min (rate 0) reproduces vector 4.1's pu=25/tc=10 regardless of kg.
    set_charge_defaults(
        client,
        admin_h,
        "DTD",
        pu_rate_per_kg="0",
        pu_min="25.00",
        tc_rate_per_kg="0",
        tc_min="10.00",
        c16="15.00",
        c79="15.00",
        c90="20.00",
    )
    payload = body(
        ids, "5000000001", "800.00", af="3400.00", shipper_id=ids["shipper"].id,
        product_id=ids["product"].id, ae_id=ids["ae"].id, pieces=32,
    )  # fmt: skip
    r = post(client, staff_h, payload)
    assert r.status_code == 201, r.text
    assert set(r.json()) == {"data", "warnings"}
    out = r.json()["data"]
    assert list(out) == HAWB_OUT_ORDER
    # vector 4.1 through the API
    assert out["origin_charge"] == "85.00" and out["hawb_fee"] == "3485.00"
    assert out["freight_revenue"] == "3400.00" and out["mawb_fee"] == "2778.07"
    assert out["profit"] == "621.93" and out["margin_pct"] == "18.29"
    assert out["profit_per_kg"] == "0.78" and out["cost_per_kg"] == "3.47"
    assert out["sell_rate_per_kg"] == "4.25"  # af / chargeable kg
    assert out["airline"]["iata_code"] == "CX" and out["country_code"] == "US"
    assert out["customer"] == {"id": ids["customer"].id, "name": "Demo Customer"}
    assert out["destination_airport"]["code"] == "JFK" and out["ae"]["initials"] == "AJ"
    assert out["is_console"] is False and out["is_legacy"] is False
    assert out["chargeable_kg"] == "800.00" and out["selling_rate"] == "10.00"
    assert out["mawb_fee_overridden"] is False and out["inquiry_id"] is None
    assert get(client, staff_h, "5000000001") == out


def test_hawb_no_is_trimmed_upper_cased_and_validated(client, ids, staff_h):
    make_mawb(client, staff_h)
    r = post(client, staff_h, body(ids, "  abc123  ", "10"))
    assert r.status_code == 201 and r.json()["data"]["hawb_no"] == "ABC123"
    assert get(client, staff_h, "abc123")["hawb_no"] == "ABC123"
    short = post(client, staff_h, body(ids, "ABC12", "10"))
    assert short.status_code == 422 and short.json()["error"]["field"] == "hawb_no"
    symbols = post(client, staff_h, body(ids, "ABC-1234", "10"))
    assert symbols.status_code == 422 and symbols.json()["error"]["code"] == "VALIDATION_ERROR"


def test_duplicate_hawb_is_409(client, ids, staff_h):
    make_mawb(client, staff_h)
    assert post(client, staff_h, body(ids, "HAWB000001", "10")).status_code == 201
    r = post(client, staff_h, body(ids, "hawb000001", "20"))
    assert r.status_code == 409
    assert r.json()["error"] == {
        "code": "HAWB_DUPLICATE",
        "message": "HAWB HAWB000001 already exists",
        "field": "hawb_no",
    }


def test_unknown_mawb_is_404_on_mawb_no(client, ids, staff_h):
    r = post(client, staff_h, body(ids, "HAWB000001", "10", mawb_no="160-00000000"))
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND" and r.json()["error"]["field"] == "mawb_no"


def test_booking_date_limit_is_today_plus_30(client, ids, staff_h):
    make_mawb(client, staff_h)
    limit = today_local() + timedelta(days=30)
    ok = post(client, staff_h, body(ids, "HAWB000001", "10", booking_date=limit.isoformat()))
    assert ok.status_code == 201
    too_far = limit + timedelta(days=1)
    r = post(client, staff_h, body(ids, "HAWB000002", "10", booking_date=too_far.isoformat()))
    assert r.status_code == 422
    assert (
        r.json()["error"]["code"] == "DATE_TOO_FAR" and r.json()["error"]["field"] == "booking_date"
    )


def test_inactive_or_missing_reference_is_422(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    ids["shipper"].is_active = False
    db.flush()
    r = post(client, staff_h, body(ids, "HAWB000001", "10"))
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "REFERENCE_INACTIVE"
    assert r.json()["error"]["field"] == "shipper_id"
    ids["shipper"].is_active = True
    db.flush()
    missing = post(client, staff_h, body(ids, "HAWB000001", "10", shipper_id=999999))
    assert missing.status_code == 422 and missing.json()["error"]["field"] == "shipper_id"
    assert get(client, staff_h, "HAWB000001")["error"]["code"] == "NOT_FOUND"  # nothing was saved


def test_validation_of_numbers(client, ids, staff_h):
    make_mawb(client, staff_h)
    for field, value in (
        ("selling_rate", "0"),
        ("selling_rate", "-1.00"),
        ("af", "-1.00"),
        ("af", "10000000000.00"),
        ("direction", "SIDEWAYS"),
    ):
        r = post(client, staff_h, body(ids, "HAWB000001", "10", **{field: value}))
        assert r.status_code == 422, (field, value)
        assert r.json()["error"]["code"] == "VALIDATION_ERROR"
        assert r.json()["error"]["field"] == field


def test_dimension_lines_are_validated(client, ids, staff_h):
    make_mawb(client, staff_h)
    for bad in ({"actual_kg": "0"}, {"pieces": 0}, {"length_cm": "0"}, {"height_cm": "-1"}):
        payload = body(ids, "HAWB000001", "10")
        payload["dimensions"][0].update(bad)
        r = post(client, staff_h, payload)
        assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR", bad
    payload = body(ids, "HAWB000001", "10")
    payload["dimensions"] = []
    assert post(client, staff_h, payload).status_code == 422
    for computed in ("chargeable_kg", "pieces"):  # these are not accepted as input
        payload = body(ids, "HAWB000001", "10")
        payload[computed] = "5"
        assert post(client, staff_h, payload).status_code == 422, computed


def test_mawb_fee_and_override_flag_must_agree(client, ids, staff_h):
    make_mawb(client, staff_h)
    missing_fee = post(client, staff_h, body(ids, "HAWB000001", "10", mawb_fee_overridden=True))
    assert missing_fee.status_code == 422 and missing_fee.json()["error"]["field"] == "mawb_fee"
    stray_fee = post(client, staff_h, body(ids, "HAWB000001", "10", mawb_fee="5.00"))
    assert stray_fee.status_code == 422 and stray_fee.json()["error"]["field"] == "mawb_fee"


def _make_inquiry(client, headers, **over):
    payload = {
        "inquiry_date": "2026-01-01",
        "direction": "EXPORT",
        "shipper_text": "Demo Shipper",
        **over,
    }
    r = client.post("/api/v1/inquiries", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_linking_inquiry_sets_won_and_unknown_inquiry_is_404(client, ids, staff_h):
    make_mawb(client, staff_h)
    missing = post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=999999))
    assert missing.status_code == 404 and missing.json()["error"]["field"] == "inquiry_id"

    inquiry_id = _make_inquiry(client, staff_h)
    r = post(client, staff_h, body(ids, "HAWB000002", "10", inquiry_id=inquiry_id))
    assert r.status_code == 201, r.text
    assert r.json()["data"]["inquiry_id"] == inquiry_id
    inquiry = client.get(f"/api/v1/inquiries/{inquiry_id}", headers=staff_h).json()
    assert inquiry["status"] == "WON" and inquiry["hawb_no"] == "HAWB000002"


def test_linking_an_already_linked_inquiry_is_409(client, ids, staff_h):
    make_mawb(client, staff_h)
    inquiry_id = _make_inquiry(client, staff_h)
    assert (
        post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=inquiry_id)).status_code
        == 201
    )
    r = post(client, staff_h, body(ids, "HAWB000002", "10", inquiry_id=inquiry_id))
    assert r.status_code == 409 and r.json()["error"]["code"] == "INQUIRY_ALREADY_LINKED"


def test_deleting_linked_hawb_reopens_inquiry_to_pipeline(client, ids, staff_h):
    make_mawb(client, staff_h)
    inquiry_id = _make_inquiry(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=inquiry_id))
    assert client.delete("/api/v1/hawbs/HAWB000001", headers=staff_h).status_code == 204
    inquiry = client.get(f"/api/v1/inquiries/{inquiry_id}", headers=staff_h).json()
    assert inquiry["status"] == "PIPELINE" and inquiry["hawb_no"] is None


def test_unlinking_inquiry_via_patch_reopens_it_to_pipeline(client, ids, staff_h):
    make_mawb(client, staff_h)
    inquiry_id = _make_inquiry(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=inquiry_id))
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"inquiry_id": None}, headers=staff_h)
    assert r.status_code == 200 and r.json()["data"]["inquiry_id"] is None
    assert (
        client.get(f"/api/v1/inquiries/{inquiry_id}", headers=staff_h).json()["status"]
        == "PIPELINE"
    )


def test_override_on_one_hawb_reproduces_case_d(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    post(client, staff_h, body(ids, "HAWB000003", "300"))
    r = post(
        client, staff_h, body(ids, "HAWB000001", "50", mawb_fee_overridden=True, mawb_fee="400.00")
    )
    assert r.status_code == 201
    assert r.json()["warnings"] == []
    assert fees(client, staff_h) == {
        "HAWB000001": "400.00",
        "HAWB000002": "150.00",
        "HAWB000003": "450.00",
    }
    assert get(client, staff_h, "HAWB000001")["mawb_fee_overridden"] is True


def test_deleting_a_hawb_resplits_the_rest(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    for no, kg in (("HAWB000001", "100"), ("HAWB000002", "200"), ("HAWB000003", "300")):
        post(client, staff_h, body(ids, no, kg))
    r = client.delete("/api/v1/hawbs/HAWB000003", headers=staff_h)
    assert r.status_code == 204 and r.content == b""
    assert fees(client, staff_h) == {"HAWB000001": "333.33", "HAWB000002": "666.67"}
    assert get(client, staff_h, "HAWB000001")["profit"] == "666.67"
    assert get(client, staff_h, "HAWB000003")["error"]["code"] == "NOT_FOUND"
    assert get(client, staff_h, "HAWB000001")["is_console"] is True
    client.delete("/api/v1/hawbs/HAWB000002", headers=staff_h)
    assert get(client, staff_h, "HAWB000001")["is_console"] is False
    assert fees(client, staff_h) == {"HAWB000001": "1000.00"}


def test_only_staff_can_delete(client, ids, admin_h, staff_h, viewer_h):
    """ADMIN lost Shipments access entirely (ADR-023) — only STAFF can delete a HAWB now."""
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    for headers in (admin_h, viewer_h):
        r = client.delete("/api/v1/hawbs/HAWB000001", headers=headers)
        assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"
    assert client.delete("/api/v1/hawbs/NOSUCH123", headers=staff_h).status_code == 404
    assert get(client, staff_h, "HAWB000001")["hawb_no"] == "HAWB000001"


def test_viewer_cannot_create_or_edit(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h)
    assert post(client, viewer_h, body(ids, "HAWB000001", "10")).status_code == 403
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"remarks": "x"}, headers=viewer_h)
    assert r.status_code == 403


def test_negative_profit_saves_and_warns(client, ids, staff_h):
    make_mawb(client, staff_h, total="1500.00")
    r = post(client, staff_h, body(ids, "HAWB000001", "10", af="1000.00"))
    assert r.status_code == 201
    assert r.json()["data"]["profit"] == "-500.00"
    codes = [w["code"] for w in r.json()["warnings"]]
    assert "NEGATIVE_PROFIT" in codes
    warning = next(w for w in r.json()["warnings"] if w["code"] == "NEGATIVE_PROFIT")
    assert warning["hawb_no"] == "HAWB000001" and warning["message"]
    assert get(client, staff_h, "HAWB000001")["profit"] == "-500.00"


def test_margin_under_five_percent_warns_low_margin(client, ids, staff_h):
    make_mawb(client, staff_h, total="960.00")
    r = post(client, staff_h, body(ids, "HAWB000001", "10", af="1000.00"))
    assert r.json()["data"]["margin_pct"] == "4.00"
    assert [w["code"] for w in r.json()["warnings"]] == ["LOW_MARGIN"]
    make_mawb(client, staff_h, mawb_no="160-11111111", total="900.00")
    ok = post(client, staff_h, body(ids, "HAWB000002", "10", mawb_no="160-11111111", af="1000.00"))
    assert ok.json()["warnings"] == []  # exactly 10% margin


def test_allocation_warnings_are_returned_without_a_hawb_number(client, ids, staff_h):
    make_mawb(client, staff_h, total="500.00")
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    r = post(
        client, staff_h, body(ids, "HAWB000001", "100", mawb_fee_overridden=True, mawb_fee="600.00")
    )
    by_code = {w["code"]: w for w in r.json()["warnings"]}
    assert {"ALLOCATION_NEGATIVE", "CONSOLE_COST_MISMATCH"} <= set(by_code)
    assert by_code["ALLOCATION_NEGATIVE"]["hawb_no"] is None
    assert fees(client, staff_h) == {"HAWB000001": "600.00", "HAWB000002": "0.00"}


def test_patch_changes_weight_and_resplits(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    assert fees(client, staff_h) == {"HAWB000001": "500.00", "HAWB000002": "500.00"}
    heavier = {"pieces": 1, "length_cm": "1", "breadth_cm": "1", "height_cm": "1"}
    r = client.patch(
        "/api/v1/hawbs/HAWB000001",
        json={"dimensions": [{**heavier, "actual_kg": "300"}]},
        headers=staff_h,
    )
    assert r.status_code == 200
    assert fees(client, staff_h) == {"HAWB000001": "750.00", "HAWB000002": "250.00"}
    # the weight follows the dimension lines; af stays the typed 1000.00 (Q65)
    assert (r.json()["data"]["chargeable_kg"], r.json()["data"]["af"]) == ("300.00", "1000.00")
    assert r.json()["data"]["profit"] == "250.00"
    typed = client.patch("/api/v1/hawbs/HAWB000001", json={"chargeable_kg": "5"}, headers=staff_h)
    assert typed.status_code == 422 and typed.json()["error"]["field"] == "chargeable_kg"


def test_patch_recalculates_stored_outputs_from_the_current_service_default(
    client, ids, staff_h, admin_h
):
    set_charge_defaults(client, admin_h, "DTD", pu_min="25.00")
    make_mawb(client, staff_h, total="500.00")
    post(client, staff_h, body(ids, "HAWB000001", "10", af="1000.00"))
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"af": "2000.00"}, headers=staff_h)
    out = r.json()["data"]  # typed af 2000.00
    assert (out["freight_revenue"], out["origin_charge"], out["hawb_fee"]) == (
        "2000.00",
        "25.00",
        "2025.00",
    )
    assert out["profit"] == "1500.00"


def test_patch_cannot_set_a_charge_field_directly(client, ids, staff_h):
    make_mawb(client, staff_h, total="500.00")
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"pu": "25.00"}, headers=staff_h)
    assert r.status_code == 422  # pu is not a writable field anymore


def test_changing_service_on_patch_picks_up_the_new_service_default(client, ids, staff_h, admin_h):
    set_charge_defaults(client, admin_h, "DTD", tc_min="10.00")
    set_charge_defaults(client, admin_h, "DTA", tc_min="40.00")
    make_mawb(client, staff_h, total="500.00")
    post(client, staff_h, body(ids, "HAWB000001", "10", service="DTD"))
    assert get(client, staff_h, "HAWB000001")["tc"] == "10.00"
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"service": "DTA"}, headers=staff_h)
    assert r.json()["data"]["tc"] == "40.00"


def test_admin_can_change_a_default_and_existing_hawbs_pick_it_up_on_their_next_save(
    client, ids, staff_h, admin_h
):
    """'No overrides' means a HAWB's charges always track the *current* default for its
    service — not a value frozen at creation time (developer request, 2026-10-02)."""
    set_charge_defaults(client, admin_h, "DTD", tc_min="10.00")
    make_mawb(client, staff_h, total="500.00")
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    assert get(client, staff_h, "HAWB000001")["tc"] == "10.00"

    set_charge_defaults(client, admin_h, "DTD", tc_min="99.00")
    r = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"remarks": "unrelated edit"}, headers=staff_h
    )
    assert r.json()["data"]["tc"] == "99.00"


def test_patch_toggles_override_on_and_off(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    on = client.patch(
        "/api/v1/hawbs/HAWB000001",
        json={"mawb_fee_overridden": True, "mawb_fee": "300.00"},
        headers=staff_h,
    )
    assert on.status_code == 200
    assert fees(client, staff_h) == {"HAWB000001": "300.00", "HAWB000002": "700.00"}
    value = client.patch("/api/v1/hawbs/HAWB000001", json={"mawb_fee": "400.00"}, headers=staff_h)
    assert value.status_code == 200
    assert fees(client, staff_h) == {"HAWB000001": "400.00", "HAWB000002": "600.00"}
    off = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"mawb_fee_overridden": False}, headers=staff_h
    )
    assert off.status_code == 200 and off.json()["data"]["mawb_fee_overridden"] is False
    assert fees(client, staff_h) == {"HAWB000001": "500.00", "HAWB000002": "500.00"}
    bad = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"mawb_fee_overridden": True}, headers=staff_h
    )
    assert bad.status_code == 422 and bad.json()["error"]["field"] == "mawb_fee"
    stray = client.patch("/api/v1/hawbs/HAWB000001", json={"mawb_fee": "1.00"}, headers=staff_h)
    assert stray.status_code == 422 and stray.json()["error"]["field"] == "mawb_fee"


def test_moving_a_hawb_resplits_both_mawbs(client, ids, staff_h):
    make_mawb(client, staff_h, "160-10000001", "1000.00")
    make_mawb(client, staff_h, "160-22222222", "600.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    post(client, staff_h, body(ids, "HAWB000003", "100", mawb_no="160-22222222"))
    r = client.patch("/api/v1/hawbs/HAWB000002", json={"mawb_no": "160-22222222"}, headers=staff_h)
    assert r.status_code == 200 and r.json()["data"]["mawb_no"] == "160-22222222"
    assert fees(client, staff_h, "160-10000001") == {"HAWB000001": "1000.00"}
    assert fees(client, staff_h, "160-22222222") == {"HAWB000002": "300.00", "HAWB000003": "300.00"}
    missing = client.patch(
        "/api/v1/hawbs/HAWB000002", json={"mawb_no": "160-00000000"}, headers=staff_h
    )
    assert missing.status_code == 404 and missing.json()["error"]["field"] == "mawb_no"


def test_patch_rejects_hawb_no_nulls_and_unknown_hawb(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    url = "/api/v1/hawbs/HAWB000001"
    assert client.patch(url, json={"hawb_no": "NEWNUMBER1"}, headers=staff_h).status_code == 422
    nulled = client.patch(url, json={"shipper_id": None}, headers=staff_h)
    assert nulled.status_code == 422 and nulled.json()["error"]["field"] == "shipper_id"
    assert (
        client.patch("/api/v1/hawbs/NOSUCH123", json={"remarks": "x"}, headers=staff_h).status_code
        == 404
    )
    cleared = client.patch(url, json={"remarks": "note", "product_id": None}, headers=staff_h)
    assert cleared.json()["data"]["remarks"] == "note"


def test_editing_a_hawb_is_not_blocked_by_an_unchanged_inactive_shipper(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    ids["shipper"].is_active = False
    db.flush()
    ok = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"remarks": "still editable"}, headers=staff_h
    )
    assert ok.status_code == 200
    other = Party(name="Other Shipper", is_active=False)
    db.add(other)
    db.flush()
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"shipper_id": other.id}, headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "REFERENCE_INACTIVE"


def test_failed_request_leaves_no_partial_changes(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    bad = post(client, staff_h, body(ids, "HAWB000002", "100", shipper_id=999999))
    assert bad.status_code == 422
    assert fees(client, staff_h) == {"HAWB000001": "1000.00"}


def test_created_and_updated_by_are_recorded(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    from app.models import Hawb

    hawb = db.get(Hawb, "HAWB000001")
    assert hawb.created_by_user_id is not None
    assert hawb.created_by_user_id == hawb.updated_by_user_id


def test_service_is_required(client, ids, staff_h):
    make_mawb(client, staff_h)
    r = post(client, staff_h, body(ids, "HAWB000001", "10", service=None))
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"
    assert r.json()["error"]["field"] == "service"


@pytest.mark.parametrize("service", ["ATD", "ATA"])
def test_airport_origin_service_zeroes_pu_even_if_the_default_is_nonzero(
    client, ids, staff_h, admin_h, service
):
    # Defensive: even if an admin mis-sets a nonzero pu rate+min for ATD/ATA, no pick-up is
    # charged (02-business-rules.md §5.1).
    set_charge_defaults(client, admin_h, service, pu_rate_per_kg="1", pu_min="1.00")
    make_mawb(client, staff_h)
    r = post(client, staff_h, body(ids, "HAWB000001", "10", service=service))
    assert r.status_code == 201, r.text
    assert r.json()["data"]["pu"] == "0.00"


@pytest.mark.parametrize("service", ["ATD", "ATA"])
@pytest.mark.parametrize(
    ("kg", "tc", "origin"), [("80", "15.00", "20.00"), ("560", "33.60", "38.60")]
)
def test_airport_origin_origin_charge_is_tc_plus_16(client, ids, staff_h, service, kg, tc, origin):
    # ADR-041: TC = max(kg x 0.06, 15), c16 = 5, PU/79/90 = 0 (seeded defaults).
    make_mawb(client, staff_h)
    r = post(client, staff_h, body(ids, "HAWB000001", kg, service=service))
    assert r.status_code == 201, r.text
    d = r.json()["data"]
    assert [d[k] for k in ("pu", "tc", "c16", "c79", "c90", "origin_charge")] == [
        "0.00", tc, "5.00", "0.00", "0.00", origin,
    ]  # fmt: skip


@pytest.mark.parametrize("service", ["ATD", "ATA", "DTD", "DTA"])
def test_every_service_charges_the_flat_fees(client, ids, staff_h, admin_h, service):
    set_charge_defaults(client, admin_h, service, c16="5.00", c79="15.00", c90="25.00")
    make_mawb(client, staff_h)
    r = post(client, staff_h, body(ids, "HAWB000001", "10", service=service))
    assert r.status_code == 201, r.text
    out = r.json()["data"]
    assert (out["c16"], out["c79"], out["c90"]) == ("5.00", "15.00", "25.00")


@pytest.mark.parametrize("service", ["DTD", "DTA"])
def test_door_origin_service_computes_pu_and_tc_from_weight(client, ids, staff_h, admin_h, service):
    set_charge_defaults(
        client, admin_h, service, pu_rate_per_kg="0.09", pu_min="25.00",
        tc_rate_per_kg="0.06", tc_min="15.00",
    )  # fmt: skip
    make_mawb(client, staff_h)
    # 100 kg: below both minimums.
    below = post(client, staff_h, body(ids, "HAWB000001", "100", service=service))
    assert (below.json()["data"]["pu"], below.json()["data"]["tc"]) == ("25.00", "15.00")
    # 500 kg: above both minimums -> rate * kg.
    above = post(client, staff_h, body(ids, "HAWB000002", "500", service=service))
    assert (above.json()["data"]["pu"], above.json()["data"]["tc"]) == ("45.00", "30.00")


def test_unrelated_patch_does_not_touch_other_fields(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", service="ATD"))
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"remarks": "note"}, headers=staff_h)
    assert r.status_code == 200
    assert r.json()["data"]["remarks"] == "note"


def test_profit_is_split_in_half_and_a_loss_is_not_split(client, ids, staff_h):
    make_mawb(client, staff_h, total="1500.00")
    r = post(client, staff_h, body(ids, "HAWB000001", "10", af="3958.40"))
    data = r.json()["data"]
    assert (data["profit"], data["our_profit"], data["ups_share"]) == (
        "2458.40", "1229.20", "1229.20",
    )  # fmt: skip
    assert get(client, staff_h, "HAWB000001")["our_profit"] == "1229.20"
    # editing af re-splits the stored halves
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"af": "1000.00"}, headers=staff_h)
    assert r.json()["data"]["our_profit"] is None  # profit -500.00: a loss is not split
    assert r.json()["data"]["ups_share"] is None
    assert r.json()["data"]["profit"] == "-500.00"


def test_preview_returns_the_profit_split(client, ids, staff_h):
    make_mawb(client, staff_h, total="1500.00")
    r = client.post(
        "/api/v1/calc/preview",
        json={"mawb_no": "160-10000001", "hawb_no": "HAWB000009", "chargeable_kg": "10",
              "service": "DTD", "af": "3958.40"},
        headers=staff_h,
    )  # fmt: skip
    hawb = r.json()["data"]["hawb"] if "data" in r.json() else r.json()["hawb"]
    assert hawb["our_profit"] == "1229.20" and hawb["ups_share"] == "1229.20"


# --- Q62: new HAWB numbers are 10 digits (+ optional T); the consignee needs a postal code ---


def test_new_hawb_no_is_ten_digits_or_nine_digits_and_t(client, ids, staff_h, monkeypatch):
    import app.schemas.hawb as hawb_schemas

    monkeypatch.setattr(hawb_schemas, "STRICT_NEW_HAWB_NO", True)
    make_mawb(client, staff_h)
    ok = post(client, staff_h, body(ids, "1234567890", "10"))
    assert ok.status_code == 201 and ok.json()["data"]["hawb_no"] == "1234567890"
    with_t = post(client, staff_h, body(ids, " 123456789t ", "10"))
    assert with_t.status_code == 201 and with_t.json()["data"]["hawb_no"] == "123456789T"
    # the number is the key, so a repeat is a duplicate
    assert post(client, staff_h, body(ids, "123456789T", "10")).status_code == 409
    bad_numbers = (
        "123456789",  # 9 characters
        "12345678901",  # 11 characters
        "1234567890T",  # 11 characters: the T replaces the 10th digit
        "ABCDEFGHIJ",
        "T123456789",
        "12345T7890",
        "12345678TT",
    )
    for bad in bad_numbers:
        r = post(client, staff_h, body(ids, bad, "10"))
        assert r.status_code == 422 and r.json()["error"]["field"] == "hawb_no", bad


def test_consignee_is_required_and_needs_a_postal_code(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    missing = body(ids, "HAWB000001", "10")
    del missing["consignee_id"]
    r = post(client, staff_h, missing)
    assert r.status_code == 422 and r.json()["error"]["field"] == "consignee_id"

    no_postal = Party(name="No Postal Co")
    db.add(no_postal)
    db.flush()
    r = post(client, staff_h, body(ids, "HAWB000001", "10", consignee_id=no_postal.id))
    assert r.status_code == 422 and r.json()["error"]["field"] == "consignee_id"
    assert "postal code" in r.json()["error"]["message"]
    assert post(client, staff_h, body(ids, "HAWB000001", "10")).status_code == 201

    # changing to a consignee without a postal code is refused; other edits are fine
    r = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"consignee_id": no_postal.id}, headers=staff_h
    )
    assert r.status_code == 422 and r.json()["error"]["field"] == "consignee_id"
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"remarks": "ok"}, headers=staff_h)
    assert r.status_code == 200


def test_editing_a_hawb_whose_old_consignee_has_no_postal_code_still_works(
    client, db, ids, staff_h
):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    hawb = db.get(Hawb, "HAWB000001")
    old = Party(name="Old Consignee")  # imported before postal codes were required
    db.add(old)
    db.flush()
    hawb.consignee_id = old.id
    db.flush()
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"remarks": "fine"}, headers=staff_h)
    assert r.status_code == 200, r.text
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"consignee_id": old.id}, headers=staff_h)
    assert r.status_code == 200  # unchanged consignee: not re-checked


def test_party_postal_code_has_light_checks(client, admin_h):
    ok = client.post(
        "/api/v1/parties", json={"name": "P One", "postal_code": "SW1A 1AA"}, headers=admin_h
    )
    assert ok.status_code == 201, ok.text
    for bad in ("1", "12", "!!!!!", "12345678901", "-12345"):
        r = client.post(
            "/api/v1/parties", json={"name": "P Bad", "postal_code": bad}, headers=admin_h
        )
        assert r.status_code == 422, bad


# --- Q62: the shipper is the customer ---


def test_customer_comes_from_the_shipper_and_is_created_once(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    first = Party(name="Brand New Exports")
    db.add(first)
    db.flush()
    r = post(client, staff_h, body(ids, "HAWB000001", "10", shipper_id=first.id))
    created = r.json()["data"]["customer"]
    assert created["name"] == "Brand New Exports" and r.json()["data"]["shipper"]["id"] == first.id
    # a second HAWB for the same shipper reuses that customer; a same-named customer (any case)
    # that already exists is reused too
    r = post(client, staff_h, body(ids, "HAWB000002", "10", shipper_id=first.id))
    assert r.json()["data"]["customer"]["id"] == created["id"]
    db.add(Customer(name="Existing Co"))
    other = Party(name="EXISTING CO")
    db.add(other)
    db.flush()
    existing = db.scalar(select(Customer).where(Customer.name == "Existing Co"))
    r = post(client, staff_h, body(ids, "HAWB000003", "10", shipper_id=other.id))
    assert r.json()["data"]["customer"]["id"] == existing.id
    # changing the shipper changes the customer with it
    r = client.patch("/api/v1/hawbs/HAWB000001", json={"shipper_id": other.id}, headers=staff_h)
    assert r.json()["data"]["customer"]["id"] == existing.id


def test_shipper_is_required_and_customer_is_not_accepted(client, ids, staff_h):
    make_mawb(client, staff_h)
    no_shipper = body(ids, "HAWB000001", "10")
    del no_shipper["shipper_id"]
    r = post(client, staff_h, no_shipper)
    assert r.status_code == 422 and r.json()["error"]["field"] == "shipper_id"
    r = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"customer_id": ids["customer"].id}, headers=staff_h
    )
    assert r.status_code in (404, 422)


# --- Q62: incoterm (DDP / DDU) belongs to PP shipments ---


def test_incoterm_is_required_for_pp_and_refused_otherwise(client, ids, staff_h):
    make_mawb(client, staff_h)
    missing = body(ids, "HAWB000001", "10")
    del missing["incoterm"]
    r = post(client, staff_h, missing)
    assert r.status_code == 422 and "incoterm" in r.text
    assert post(client, staff_h, body(ids, "HAWB000001", "10", incoterm="CIF")).status_code == 422
    fc = post(client, staff_h, body(ids, "HAWB000002", "10", freight_term="FC", incoterm="DDP"))
    assert fc.status_code == 422
    ok_fc = post(client, staff_h, body(ids, "HAWB000003", "10", freight_term="FC", incoterm=None))
    assert ok_fc.status_code == 201 and ok_fc.json()["data"]["incoterm"] is None
    ok = post(client, staff_h, body(ids, "HAWB000004", "10", incoterm="DDU"))
    assert ok.status_code == 201 and ok.json()["data"]["incoterm"] == "DDU"
    assert get(client, staff_h, "HAWB000004")["incoterm"] == "DDU"


def test_incoterm_follows_the_freight_term_on_edit(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", incoterm="DDP"))
    url = "/api/v1/hawbs/HAWB000001"
    assert (
        client.patch(url, json={"incoterm": "DDU"}, headers=staff_h).json()["data"]["incoterm"]
        == "DDU"
    )
    # leaving PP clears it; coming back to PP needs a value again
    r = client.patch(url, json={"freight_term": "FC"}, headers=staff_h)
    assert r.status_code == 200 and r.json()["data"]["incoterm"] is None
    r = client.patch(url, json={"freight_term": "PP"}, headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "incoterm"
    r = client.patch(url, json={"freight_term": "PP", "incoterm": "DDP"}, headers=staff_h)
    assert r.status_code == 200 and r.json()["data"]["incoterm"] == "DDP"
    assert client.patch(url, json={"incoterm": "XYZ"}, headers=staff_h).status_code == 422


def test_incoterm_filter_and_an_old_pp_row_without_one_stays_editable(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", incoterm="DDP"))
    post(client, staff_h, body(ids, "HAWB000002", "10", incoterm="DDU"))
    r = client.get("/api/v1/hawbs", params={"incoterm": "DDU"}, headers=staff_h).json()
    assert [h["hawb_no"] for h in r["items"]] == ["HAWB000002"]
    db.get(Hawb, "HAWB000001").incoterm = None  # an old PP row from before the field existed
    db.flush()
    ok = client.patch("/api/v1/hawbs/HAWB000001", json={"remarks": "x"}, headers=staff_h)
    assert ok.status_code == 200 and ok.json()["data"]["incoterm"] is None


# --- Q62: dimension lines, higher-of weight, af = selling rate x chargeable weight ---

LINES = [
    {"pieces": 3, "length_cm": "40", "breadth_cm": "30", "height_cm": "20", "actual_kg": "10"},
    {"pieces": 2, "length_cm": "50", "breadth_cm": "40", "height_cm": "30", "actual_kg": "18"},
]


def test_create_computes_weight_pieces_and_af_from_the_lines(client, ids, staff_h):
    make_mawb(client, staff_h)
    payload = body(ids, "HAWB000001", "10", selling_rate="5.30", af="169.60")
    payload["dimensions"] = LINES
    out = post(client, staff_h, payload).json()["data"]
    # volumetric (72000 + 120000) / 6000 = 32.00 beats actual 28.00
    assert (out["actual_kg"], out["volumetric_kg"], out["chargeable_kg"]) == (
        "28.00", "32.00", "32.00",
    )  # fmt: skip
    assert out["pieces"] == 5 and out["af"] == "169.60"  # typed, not rate x kg (Q65)
    assert out["freight_revenue"] == "169.60"  # af, no fuel on new rows
    assert [(d["line_no"], d["pieces"], d["length_cm"]) for d in out["dimensions"]] == [
        (1, 3, "40.00"),
        (2, 2, "50.00"),
    ]
    assert get(client, staff_h, "HAWB000001")["dimensions"] == out["dimensions"]


def test_editing_lines_and_rate_recomputes_everything(client, ids, staff_h):
    make_mawb(client, staff_h)
    payload = body(ids, "HAWB000001", "10", selling_rate="5.30", af="169.60")
    payload["dimensions"] = LINES
    post(client, staff_h, payload)
    url = "/api/v1/hawbs/HAWB000001"
    r = client.patch(url, json={"selling_rate": "6.00"}, headers=staff_h)
    assert (r.json()["data"]["af"], r.json()["data"]["chargeable_kg"]) == ("169.60", "32.00")
    one_line = [{**LINES[0], "actual_kg": "50"}]
    r = client.patch(url, json={"dimensions": one_line}, headers=staff_h)
    out = r.json()["data"]
    assert (out["chargeable_kg"], out["pieces"], out["af"]) == ("50.00", 3, "169.60")
    assert (
        len(out["dimensions"]) == 1
        and get(client, staff_h, "HAWB000001")["dimensions"] == (out["dimensions"])
    )
    for typed in ({"chargeable_kg": "9"}, {"pieces": 9}):
        assert client.patch(url, json=typed, headers=staff_h).status_code == 422
    assert (
        client.patch(url, json={"remarks": "x"}, headers=staff_h).json()["data"]["af"] == "169.60"
    )


def test_an_old_row_without_lines_is_typed_by_hand_until_it_gets_lines(client, db, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    hawb = db.get(Hawb, "HAWB000001")
    for line in list(hawb.dimensions):
        db.delete(line)
    hawb.actual_kg = hawb.volumetric_kg = None
    db.flush()
    db.expire(hawb)
    url = "/api/v1/hawbs/HAWB000001"
    r = client.patch(
        url, json={"chargeable_kg": "20", "af": "321.50", "pieces": 4}, headers=staff_h
    )
    assert r.status_code == 200, r.text
    assert (r.json()["data"]["chargeable_kg"], r.json()["data"]["af"]) == ("20.00", "321.50")
    r = client.patch(url, json={"dimensions": [LINES[0]], "selling_rate": "2.50"}, headers=staff_h)
    out = r.json()["data"]  # now computed: volumetric 72000/6000 = 12.00 vs actual 10.00
    assert (out["chargeable_kg"], out["af"], out["pieces"]) == ("12.00", "321.50", 3)
    assert client.patch(url, json={"chargeable_kg": "9"}, headers=staff_h).status_code == 422


def test_deleting_a_hawb_deletes_its_lines(client, db, ids, staff_h):
    from app.models import HawbDimension

    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    assert db.scalar(select(func.count()).select_from(HawbDimension)) == 1
    assert client.delete("/api/v1/hawbs/HAWB000001", headers=staff_h).status_code == 204
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(HawbDimension)) == 0


# --- consignee postal code travels with the HAWB (atomic) ---


def _party_without_postal(client, headers, name="No Postal Ltd"):
    r = client.post("/api/v1/parties", json={"name": name}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _postal_of(client, headers, party_id):
    r = client.get("/api/v1/parties", params={"id": party_id, "active": "all"}, headers=headers)
    assert r.json()["total"] == 1
    return r.json()["items"][0]["postal_code"]


def test_postal_code_is_saved_with_the_hawb_in_one_step(client, ids, staff_h):
    make_mawb(client, staff_h)
    party = _party_without_postal(client, staff_h)
    payload = body(ids, "HAWB000001", "10", consignee_id=party)
    assert post(client, staff_h, payload).status_code == 422  # still required without a code
    assert _postal_of(client, staff_h, party) is None
    r = post(client, staff_h, {**payload, "consignee_postal": "SW1A 1AA"})
    assert r.status_code == 201, r.text
    assert _postal_of(client, staff_h, party) == "SW1A 1AA"


def test_failed_save_leaves_the_party_untouched(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    party = _party_without_postal(client, staff_h, "Another Ltd")
    dup = body(ids, "HAWB000001", "10", consignee_id=party, consignee_postal="99999")
    assert post(client, staff_h, dup).status_code == 409  # duplicate HAWB number
    assert _postal_of(client, staff_h, party) is None


def test_bad_postal_code_is_rejected_and_patch_can_set_it(client, ids, staff_h):
    make_mawb(client, staff_h)
    party = _party_without_postal(client, staff_h)
    bad = post(client, staff_h, body(ids, "HAWB000001", "10", consignee_postal="!"))
    assert bad.status_code == 422
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    url = "/api/v1/hawbs/HAWB000001"
    r = client.patch(
        url, json={"consignee_id": party, "consignee_postal": "10115"}, headers=staff_h
    )
    assert r.status_code == 200, r.text
    assert _postal_of(client, staff_h, party) == "10115"
    # changing only the code of the current consignee works too
    r = client.patch(url, json={"consignee_postal": "10117"}, headers=staff_h)
    assert r.status_code == 200 and _postal_of(client, staff_h, party) == "10117"
