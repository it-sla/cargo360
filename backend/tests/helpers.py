from decimal import Decimal

from tests.factories import make_hawb  # noqa: F401

MAWB = "160-10000001"


def jfk_id(client, headers=None) -> int:
    """The id of a seeded destination airport (a MAWB needs one, Q65). Read straight from the
    test DB, so any role (a viewer in a permission test) can build a valid MAWB body."""
    from sqlalchemy import select

    from app.db import get_db
    from app.main import app
    from app.models import Airport

    return app.dependency_overrides[get_db]().scalar(
        select(Airport.id).where(Airport.code == "JFK")
    )


def make_mawb(client, headers, mawb_no=MAWB, total="1000.00"):
    r = client.post(
        "/api/v1/mawbs",
        json={
            "mawb_no": mawb_no,
            "total_cost": total,
            "destination_airport_id": jfk_id(client, headers),
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text


def body(ids, hawb_no, kg, mawb_no=MAWB, **over):
    """A valid new-HAWB payload. `kg` is one 1 cm dimension line weighing `kg`; `af` is typed
    (Q65) and defaults to 10.00 per kg; the selling rate (information only) is 10.00."""
    pieces = over.pop("pieces", 1)
    af = Decimal(str(over.pop("af", Decimal(str(kg)) * 10)))
    base = {
        "hawb_no": hawb_no,
        "mawb_no": mawb_no,
        "booking_date": "2026-01-03",
        "direction": "EXPORT",
        "freight_term": "PP",
        "incoterm": "DDP",
        "service": "DTD",
        "shipper_id": ids["shipper"].id,
        "consignee_id": ids["consignee"].id,
        "destination_airport_id": ids["jfk"].id,
        "dimensions": [
            {
                "pieces": pieces,
                "length_cm": "1",
                "breadth_cm": "1",
                "height_cm": "1",
                "actual_kg": str(kg),
            }
        ],
        "selling_rate": "10.00",
        "af": f"{af:.2f}",
    }
    return {**base, **over}


def post(client, headers, payload):
    return client.post("/api/v1/hawbs", json=payload, headers=headers)


ZERO_CHARGES = {
    "pu_rate_per_kg": "0",
    "pu_min": "0.00",
    "tc_rate_per_kg": "0",
    "tc_min": "0.00",
    "c16": "0.00",
    "c79": "0.00",
    "c90": "0.00",
}


def set_charge_defaults(client, admin_h, service, **over):
    """pu/tc/c16/c79/c90 are never client-supplied on a HAWB (developer request, 2026-10-02)
    -- tests that need specific charges set the admin-configured default instead."""
    body = {**ZERO_CHARGES, **over}
    r = client.put(f"/api/v1/charge-defaults/{service}", json=body, headers=admin_h)
    assert r.status_code == 200, r.text
    return r.json()


def fees(client, headers, mawb_no=MAWB):
    hawbs = client.get(f"/api/v1/mawbs/{mawb_no}", headers=headers).json()["hawbs"]
    return {h["hawb_no"]: h["mawb_fee"] for h in hawbs}


def get(client, headers, hawb_no):
    return client.get(f"/api/v1/hawbs/{hawb_no}", headers=headers).json()
