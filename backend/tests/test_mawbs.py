from decimal import Decimal

from sqlalchemy import select

from app.models import Airline, Airport, Customer, Mawb
from tests.factories import make_hawb
from tests.helpers import jfk_id

URL = "/api/v1/mawbs"
MAWB_FIELDS = {
    "id",
    "mawb_no",
    "airline",
    "origin_airport",
    "destination_airport",
    "flight_date",
    "total_cost",
    "notes",
    "consignee_address",
    "postal_code",
    "is_console",
    "hawb_count",
    "total_chargeable_kg",
    "total_freight_revenue",
    "total_profit",
    "allocated_total",
}


def create(client, headers, mawb_no="160-10000001", total_cost="1000.00", **extra):
    body = {
        "mawb_no": mawb_no,
        "total_cost": total_cost,
        "destination_airport_id": jfk_id(client, headers),
        **extra,
    }
    return client.post(URL, json=body, headers=headers)


def add_hawbs(db, mawb_no, specs):
    """specs: [(hawb_no, kg, freight_revenue, mawb_fee, profit)] inserted straight into the DB."""
    mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == mawb_no))
    customer = Customer(name=f"Cust {mawb_no}")
    db.add(customer)
    db.flush()
    dest = db.scalar(select(Airport).where(Airport.code == "JFK"))
    parents = {"mawb": mawb, "customer": customer, "dest": dest}
    for hawb_no, kg, revenue, fee, profit in specs:
        db.add(
            make_hawb(
                parents,
                hawb_no=hawb_no,
                chargeable_kg=Decimal(kg),
                freight_revenue=Decimal(revenue),
                mawb_fee=Decimal(fee),
                profit=Decimal(profit),
            )
        )
    db.flush()


def test_create_returns_every_field_of_mawb_out(client, staff_h):
    r = create(client, staff_h, flight_date="2026-02-01", notes="first")
    assert r.status_code == 201, r.text
    out = r.json()
    assert set(out) == MAWB_FIELDS
    assert out["airline"]["iata_code"] == "CX"
    assert out["origin_airport"]["code"] == "KTM"
    assert out["total_cost"] == "1000.00"
    assert out["flight_date"] == "2026-02-01" and out["notes"] == "first"
    assert out["is_console"] is False and out["hawb_count"] == 0
    assert out["total_chargeable_kg"] == "0.00" and out["allocated_total"] == "0.00"


def test_lookup_new_number_guesses_the_airline_from_the_prefix(client, staff_h):
    r = client.get(f"{URL}/lookup/160-10000001", headers=staff_h)
    assert r.status_code == 200
    body = r.json()
    assert body["exists"] is False and body["mawb"] is None
    assert body["airline_guess"]["iata_code"] == "CX"


def test_lookup_existing_number_returns_the_mawb(client, staff_h):
    create(client, staff_h)
    body = client.get(f"{URL}/lookup/160-10000001", headers=staff_h).json()
    assert body["exists"] is True and body["airline_guess"] is None
    assert set(body["mawb"]) == MAWB_FIELDS


def test_lookup_unknown_prefix_has_no_guess_and_bad_format_is_422(client, staff_h):
    body = client.get(f"{URL}/lookup/999-11111111", headers=staff_h).json()
    assert body == {"exists": False, "mawb": None, "airline_guess": None}
    r = client.get(f"{URL}/lookup/160--1234", headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "mawb_no"


def test_unknown_prefix_is_422(client, staff_h):
    r = create(client, staff_h, mawb_no="999-11111111")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "MAWB_PREFIX_UNKNOWN"
    assert r.json()["error"]["field"] == "mawb_no"


def test_inactive_airline_prefix_is_unknown(client, db, staff_h):
    db.execute(
        Airline.__table__.update().where(Airline.awb_prefix == "160").values(is_active=False)
    )
    assert create(client, staff_h).json()["error"]["code"] == "MAWB_PREFIX_UNKNOWN"


def test_duplicate_is_409(client, staff_h):
    assert create(client, staff_h).status_code == 201
    r = create(client, staff_h)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "MAWB_DUPLICATE"


def test_create_validation_and_permissions(client, staff_h, viewer_h):
    bad_format = create(client, staff_h, mawb_no="160--1234")
    assert bad_format.status_code == 422 and bad_format.json()["error"]["field"] == "mawb_no"
    negative = create(client, staff_h, total_cost="-1.00")
    assert negative.status_code == 422 and negative.json()["error"]["field"] == "total_cost"
    three_decimals = create(client, staff_h, total_cost="1.005")
    assert three_decimals.status_code == 422
    assert create(client, viewer_h).status_code == 403


def test_mawb_no_is_trimmed(client, staff_h):
    assert create(client, staff_h, mawb_no=" 160-10000001 ").json()["mawb_no"] == "160-10000001"


def test_get_returns_hawbs_and_totals(client, db, staff_h):
    create(client, staff_h, total_cost="1000.00")
    add_hawbs(
        db,
        "160-10000001",
        [
            ("HAWB000001", "100", "500.00", "400.00", "100.00"),
            ("HAWB000002", "300", "900.00", "600.00", "300.00"),
        ],
    )
    out = client.get(f"{URL}/160-10000001", headers=staff_h).json()
    assert out["is_console"] is True and out["hawb_count"] == 2
    assert out["total_chargeable_kg"] == "400.00"
    assert out["total_freight_revenue"] == "1400.00"
    assert out["total_profit"] == "400.00"
    assert out["allocated_total"] == "1000.00"
    assert [h["hawb_no"] for h in out["hawbs"]] == ["HAWB000001", "HAWB000002"]
    first = out["hawbs"][0]
    assert first["customer"]["name"] == "Cust 160-10000001"
    assert first["destination_airport"]["code"] == "JFK"
    assert first["mawb_fee"] == "400.00" and first["profit"] == "100.00"


def test_get_unknown_is_404(client, staff_h):
    r = client.get(f"{URL}/160-00000000", headers=staff_h)
    assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_FOUND"


def test_patch_updates_fields_and_returns_data_and_warnings(client, staff_h):
    create(client, staff_h)
    r = client.patch(
        f"{URL}/160-10000001",
        json={"flight_date": "2026-03-01", "notes": "moved", "total_cost": "1200.00"},
        headers=staff_h,
    )
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"data", "warnings"} and body["warnings"] == []
    assert body["data"]["total_cost"] == "1200.00"
    assert body["data"]["flight_date"] == "2026-03-01" and body["data"]["notes"] == "moved"
    cleared = client.patch(f"{URL}/160-10000001", json={"flight_date": None}, headers=staff_h)
    assert cleared.json()["data"]["flight_date"] is None


def test_patch_rejects_bad_input_and_unknown_mawb(client, staff_h, viewer_h):
    create(client, staff_h)
    assert (
        client.patch(f"{URL}/160-10000001", json={"total_cost": None}, headers=staff_h).status_code
        == 422
    )
    assert (
        client.patch(
            f"{URL}/160-10000001", json={"mawb_no": "160-11111111"}, headers=staff_h
        ).status_code
        == 422
    )
    assert (
        client.patch(f"{URL}/160-10000001", json={"notes": "x"}, headers=viewer_h).status_code
        == 403
    )
    assert (
        client.patch(f"{URL}/160-00000000", json={"notes": "x"}, headers=staff_h).status_code == 404
    )


def test_list_filters(client, db, staff_h):
    create(client, staff_h, "160-10000001", flight_date="2026-01-10")
    create(client, staff_h, "157-11111111", flight_date="2026-02-10")
    create(client, staff_h, "160-22222222")
    add_hawbs(
        db,
        "160-10000001",
        [("HAWB000001", "1", "0", "0", "0"), ("HAWB000002", "1", "0", "0", "0")],
    )
    add_hawbs(db, "157-11111111", [("HAWB000003", "1", "0", "0", "0")])

    def numbers(**params):
        r = client.get(URL, params=params, headers=staff_h).json()
        return sorted(m["mawb_no"] for m in r["items"])

    assert numbers() == ["157-11111111", "160-10000001", "160-22222222"]
    assert numbers(q="0000001") == ["160-10000001"]
    assert numbers(console="true") == ["160-10000001"]
    assert numbers(console="false") == ["157-11111111", "160-22222222"]
    assert numbers(date_from="2026-02-01") == ["157-11111111"]
    assert numbers(date_to="2026-01-31") == ["160-10000001"]
    cx = db.scalar(select(Airline.id).where(Airline.iata_code == "CX"))
    assert numbers(airline_id=cx) == ["160-10000001", "160-22222222"]
    page = client.get(URL, params={"page_size": 1}, headers=staff_h).json()
    assert page["total"] == 3 and len(page["items"]) == 1
