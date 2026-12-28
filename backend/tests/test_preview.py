from decimal import Decimal

from sqlalchemy import func, select

from app.models import Hawb, Mawb
from tests.helpers import MAWB, body, get, make_mawb, post, set_charge_defaults

URL = "/api/v1/calc/preview"


def preview_body(hawb_no, kg, mawb_no=MAWB, **over):
    """A preview of a new-style HAWB: one 1 cm dimension line weighing `kg`, a typed `af`
    (default 10.00 per kg) and a 10.00 selling rate, exactly like tests.helpers.body."""
    af = Decimal(str(over.pop("af", Decimal(str(kg)) * 10)))
    base = {
        "mawb_no": mawb_no,
        "hawb_no": hawb_no,
        "dimensions": [
            {
                "pieces": 1,
                "length_cm": "1",
                "breadth_cm": "1",
                "height_cm": "1",
                "actual_kg": str(kg),
            }
        ],
        "selling_rate": "10.00",
        "af": f"{af:.2f}",
        "service": "DTD",
    }
    return {**base, **over}


def row_counts(db):
    return (
        db.scalar(select(func.count()).select_from(Hawb)),
        db.scalar(select(func.count()).select_from(Mawb)),
    )


def test_preview_for_a_new_hawb_on_an_existing_console_shows_everyone(client, db, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    post(client, staff_h, body(ids, "HAWB000002", "200"))
    before = row_counts(db)

    r = client.post(URL, json=preview_body("HAWB000003", "300"), headers=staff_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert set(out) == {"hawb", "console", "warnings"}
    assert out["console"] == [
        {
            "hawb_no": "HAWB000001",
            "chargeable_kg": "100.00",
            "mawb_fee": "166.67",
            "overridden": False,
        },
        {
            "hawb_no": "HAWB000002",
            "chargeable_kg": "200.00",
            "mawb_fee": "333.33",
            "overridden": False,
        },
        {
            "hawb_no": "HAWB000003",
            "chargeable_kg": "300.00",
            "mawb_fee": "500.00",
            "overridden": False,
        },
    ]
    # 300 kg on DTD's seeded defaults: pu=max(300*0.09,25)=27, tc=max(300*0.06,15)=18.
    assert out["hawb"] == {
        "chargeable_kg": "300.00",
        "actual_kg": "300.00",
        "volumetric_kg": "0.00",
        "af": "3000.00",
        "selling_total": "3000.00",
        "pu": "27.00",
        "tc": "18.00",
        "c16": "5.00",
        "c79": "15.00",
        "c90": "25.00",
        "origin_charge": "90.00",
        "hawb_fee": "3090.00",
        "freight_revenue": "3000.00",
        "mawb_fee": "500.00",
        "profit": "2500.00",
        "our_profit": "1250.00",
        "ups_share": "1250.00",
        "margin_pct": "83.33",
        "profit_per_kg": "8.33",
        "cost_per_kg": "1.67",
        "sell_rate_per_kg": "10.00",
    }
    assert out["warnings"] == []
    assert row_counts(db) == before
    assert get(client, staff_h, "HAWB000003")["error"]["code"] == "NOT_FOUND"


def test_preview_does_not_change_saved_hawbs(client, db, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    client.post(URL, json=preview_body("HAWB000002", "100"), headers=staff_h)
    assert get(client, staff_h, "HAWB000001")["mawb_fee"] == "1000.00"


def test_preview_for_an_unknown_mawb_uses_total_cost_and_is_single(client, db, staff_h):
    before = row_counts(db)
    body_ = preview_body(
        "HAWB000001", "50", mawb_no="160-33333333", total_cost="400.00", af="1000.00"
    )
    out = client.post(URL, json=body_, headers=staff_h).json()
    assert [(c["hawb_no"], c["mawb_fee"]) for c in out["console"]] == [("HAWB000001", "400.00")]
    assert out["hawb"]["mawb_fee"] == "400.00" and out["hawb"]["profit"] == "600.00"
    assert row_counts(db) == before


def test_preview_for_an_unknown_mawb_needs_total_cost(client, staff_h):
    r = client.post(
        URL, json=preview_body("HAWB000001", "50", mawb_no="160-33333333"), headers=staff_h
    )
    assert r.status_code == 422 and r.json()["error"]["field"] == "total_cost"


def test_preview_replaces_a_saved_hawb_with_the_same_number(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000001", "100"))
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    out = client.post(URL, json=preview_body("HAWB000001", "300"), headers=staff_h).json()
    assert [(c["hawb_no"], c["mawb_fee"]) for c in out["console"]] == [
        ("HAWB000001", "750.00"),
        ("HAWB000002", "250.00"),
    ]
    assert get(client, staff_h, "HAWB000001")["mawb_fee"] == "500.00"  # not saved


def test_preview_with_an_override(client, ids, staff_h):
    make_mawb(client, staff_h, total="1000.00")
    post(client, staff_h, body(ids, "HAWB000002", "100"))
    payload = preview_body("HAWB000001", "50", mawb_fee_overridden=True, mawb_fee="400.00")
    out = client.post(URL, json=payload, headers=staff_h).json()
    assert out["console"][0] == {
        "hawb_no": "HAWB000001",
        "chargeable_kg": "50.00",
        "mawb_fee": "400.00",
        "overridden": True,
    }
    assert out["console"][1]["mawb_fee"] == "600.00"
    bad = client.post(
        URL, json=preview_body("HAWB000001", "50", mawb_fee_overridden=True), headers=staff_h
    )
    assert bad.status_code == 422 and bad.json()["error"]["field"] == "mawb_fee"


def test_preview_matches_what_saving_produces(client, ids, staff_h, admin_h):
    set_charge_defaults(client, admin_h, "DTD", pu_min="5.00", c16="1.25")
    make_mawb(client, staff_h, total="2778.07")
    post(client, staff_h, body(ids, "HAWB000001", "33", af="495.00"))
    extras = {"af": "770.00"}  # 77 kg at 10.00 per kg
    previewed = client.post(URL, json=preview_body("HAWB000002", "77", **extras), headers=staff_h)
    saved = post(client, staff_h, body(ids, "HAWB000002", "77", **extras)).json()
    for field, value in previewed.json()["hawb"].items():
        if field != "selling_total":  # preview only: rate x chargeable kg, shown for information
            assert saved["data"][field] == value, field
    assert previewed.json()["warnings"] == saved["warnings"]
    assert previewed.json()["warnings"]  # this scenario really does produce warnings


def test_preview_of_an_old_row_takes_weight_and_af_directly(client, staff_h):
    make_mawb(client, staff_h, total="100.00")
    payload = {
        "mawb_no": MAWB,
        "hawb_no": "HAWB000001",
        "chargeable_kg": "40",
        "af": "400.00",
        "service": "DTD",
    }
    hawb = client.post(URL, json=payload, headers=staff_h).json()["hawb"]
    assert (hawb["chargeable_kg"], hawb["af"], hawb["actual_kg"]) == ("40.00", "400.00", None)
    assert (
        client.post(URL, json={**payload, "chargeable_kg": None}, headers=staff_h).status_code
        == 422
    )


def test_preview_weight_is_the_higher_of_actual_and_volumetric(client, staff_h):
    make_mawb(client, staff_h, total="100.00")
    payload = preview_body("HAWB000001", "40", af="500.00")
    # 2 lines: 3 x 40x30x20 = 72000 cm3 and 2 x 50x40x30 = 120000 cm3 -> 192000 / 6000 = 32 kg
    payload["dimensions"] = [
        {"pieces": 3, "length_cm": "40", "breadth_cm": "30", "height_cm": "20", "actual_kg": "10"},
        {"pieces": 2, "length_cm": "50", "breadth_cm": "40", "height_cm": "30", "actual_kg": "18"},
    ]
    payload["selling_rate"] = "5.30"
    payload["af"] = "169.60"
    hawb = client.post(URL, json=payload, headers=staff_h).json()["hawb"]
    # actual 28.00 < volumetric 32.00 -> billed on 32.00 kg; the selling total is 32.00 x 5.30
    assert hawb["selling_total"] == "169.60"
    assert (hawb["actual_kg"], hawb["volumetric_kg"], hawb["chargeable_kg"]) == (
        "28.00", "32.00", "32.00",
    )  # fmt: skip
    assert hawb["af"] == "169.60"
    payload["dimensions"][0]["actual_kg"] = "20"  # actual 38.00 now beats volumetric 32.00
    hawb = client.post(URL, json=payload, headers=staff_h).json()["hawb"]
    assert (hawb["chargeable_kg"], hawb["selling_total"], hawb["af"]) == (
        "38.00",
        "201.40",
        "169.60",
    )  # fmt: skip  (af stays typed)


def test_preview_returns_warnings(client, staff_h):
    payload = preview_body("HAWB000001", "10", mawb_no="160-33333333", total_cost="1500.00")
    out = client.post(URL, json=payload, headers=staff_h).json()
    assert [(w["code"], w["hawb_no"]) for w in out["warnings"]] == [
        ("NEGATIVE_PROFIT", "HAWB000001"),
        ("LOW_MARGIN", "HAWB000001"),
    ]


def test_bad_input_is_422(client, staff_h):
    payload = preview_body("HAWB000001", "10", mawb_no="160-33333333", total_cost="100.00")
    bad = client.post(URL, json={**payload, "chargeable_kg": "0"}, headers=staff_h)
    assert bad.status_code == 422 and bad.json()["error"]["field"] == "chargeable_kg"


def test_viewer_cannot_preview(client, viewer_h):
    payload = preview_body("HAWB000001", "10", mawb_no="160-33333333", total_cost="100.00")
    assert client.post(URL, json=payload, headers=viewer_h).status_code == 403


def test_us_calculator_endpoint(client, staff_h, viewer_h):
    payload = {
        "term": "DTA",
        "chargeable_kg": "100",
        "af_per_kg": "2.50",
        "margin_per_kg": "0.10",
    }
    r = client.post("/api/v1/calc/us", json=payload, headers=staff_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert [line["code"] for line in out["lines"]] == ["af", "origin", "hg"]
    assert out["lines"][2]["amount"] == "15.00" and out["totals"]["margin"] == "10.00"
    assert client.post("/api/v1/calc/us", json=payload, headers=viewer_h).status_code == 403


def test_us_calculator_from_dimensions(client, staff_h):
    line = {
        "pieces": 2,
        "length_cm": "60",
        "breadth_cm": "50",
        "height_cm": "40",
        "actual_kg": "30",
    }
    r = client.post("/api/v1/calc/us", json={"term": "DTA", "dimensions": [line]}, headers=staff_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["actual_kg"], out["volumetric_kg"], out["chargeable_kg"]) == (
        "30.00",
        "40.00",
        "40.00",
    )
    assert out["lines"][2]["amount"] == "6.00"  # H/G on the chargeable 40 kg
    assert client.post("/api/v1/calc/us", json={"term": "DTA"}, headers=staff_h).status_code == 422
