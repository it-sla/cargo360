"""Weight range analytics (Q69, ADR-055)."""

from decimal import Decimal

import pytest

from tests.helpers import body, make_mawb, post

URL = "/api/v1/reports/by-weight-range"
YEAR = {"date_from": "2026-01-01", "date_to": "2026-12-31"}


def add(client, staff_h, ids, no, kg, af="1000.00", total="100.00", **extra):
    mawb = f"160-{10000000 + no}"
    make_mawb(client, staff_h, mawb_no=mawb, total=total)
    payload = body(ids, f"HAWBW{no:04d}", kg, mawb_no=mawb, af=af)
    post(client, staff_h, {**payload, "booking_date": "2026-03-05", **extra})


def get(client, viewer_h, url=URL, **params):
    r = client.get(url, params={**YEAR, **params}, headers=viewer_h)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize(
    ("kg", "key"),
    [
        ("0.01", "lt70"),
        ("69.99", "lt70"),
        ("70", "70_100"),
        ("99.99", "70_100"),
        ("100", "100_150"),
        ("149.99", "100_150"),
        ("150", "150_200"),
        ("199.99", "150_200"),
        ("200", "200_300"),
        ("299.99", "200_300"),
        ("300", "300_500"),
        ("499.99", "300_500"),
        ("500", "500_1000"),
        ("999.99", "500_1000"),
        ("1000", "1000_plus"),
    ],
)
def test_boundaries(client, ids, staff_h, viewer_h, kg, key):
    add(client, staff_h, ids, 1, kg)
    rows = get(client, viewer_h)["rows"]
    assert [r["key"] for r in rows if r["shipments"]] == [key]


def test_rows_reconcile_and_handle_losses_and_empty_ranges(client, ids, staff_h, viewer_h):
    add(client, staff_h, ids, 1, "80", af="300.00")  # profit 200
    add(client, staff_h, ids, 2, "90", af="50.00")  # loss -50
    add(client, staff_h, ids, 3, "400", af="700.00")  # profit 600
    out = get(client, viewer_h)
    rows = {r["key"]: r for r in out["rows"]}
    assert len(out["rows"]) == 8 and out["rows"][0]["key"] == "lt70"
    kpis = get(client, viewer_h, "/api/v1/reports/kpis")
    for field in ("shipments", "chargeable_kg", "freight_revenue", "profit", "our_profit"):
        assert out["totals"][field] == kpis[field]
    assert sum(Decimal(r["profit"]) for r in out["rows"]) == Decimal(out["totals"]["profit"])
    mid = rows["70_100"]
    assert mid["profit"] == "150.00" and mid["avg_kg"] == "85.00"
    assert mid["profit_per_kg"] == "0.88"  # 150 / 170, not the mean of the two rows
    assert mid["profit_share_pct"] == "20.00" and mid["shipments_share_pct"] == "66.67"
    empty = rows["1000_plus"]
    assert empty["shipments"] == 0 and empty["profit_per_kg"] is None
    assert empty["margin_pct"] is None and empty["avg_kg"] is None


def test_negative_range_has_no_profit_share(client, ids, staff_h, viewer_h):
    add(client, staff_h, ids, 1, "80", af="50.00")
    add(client, staff_h, ids, 2, "400", af="700.00")
    rows = {r["key"]: r for r in get(client, viewer_h)["rows"]}
    assert rows["70_100"]["profit"] == "-50.00" and rows["70_100"]["profit_share_pct"] is None


def test_filter_applies_to_every_report_and_previous_period(client, ids, staff_h, viewer_h):
    add(client, staff_h, ids, 1, "80")
    add(client, staff_h, ids, 2, "400")
    add(client, staff_h, ids, 3, "1200", booking_date="2025-03-05")
    add(client, staff_h, ids, 4, "85", freight_term="FC")
    kpis = get(client, viewer_h, "/api/v1/reports/kpis", weight_range="70_100,1000_plus")
    assert kpis["shipments"] == 1 and kpis["previous_period"]["shipments"] == 1
    out = get(client, viewer_h, weight_range="70_100")
    assert out["totals"]["shipments"] == 1
    assert out["totals"]["shipments_change"] == 1
    big = get(client, viewer_h)["rows"][-1]
    assert big["shipments_change"] == -1 and big["kg_change"] == "-1200.00"


def test_empty_result_and_bad_key(client, viewer_h, staff_h):
    out = get(client, viewer_h)
    assert out["totals"]["shipments"] == 0 and out["totals"]["avg_kg"] is None
    r = client.get(URL, params={"weight_range": "big"}, headers=viewer_h)
    assert r.status_code == 422 and r.json()["error"]["field"] == "weight_range"
    assert client.get(URL, headers=staff_h).status_code == 403


def test_customer_weight_mix(client, ids, staff_h, viewer_h):
    add(client, staff_h, ids, 1, "80", af="300.00")
    add(client, staff_h, ids, 2, "400", af="700.00")
    out = get(client, viewer_h, "/api/v1/reports/customer-weight-mix")
    (row,) = out["rows"]
    assert row["id"] == ids["customer"].id and row["total"]["profit"] == "800.00"
    assert row["cells"]["70_100"] == {
        "shipments": 1,
        "chargeable_kg": "80.00",
        "profit": "200.00",
    }
    assert row["cells"]["lt70"]["shipments"] == 0


def test_customer_shipments(client, staff_h, viewer_h, ids):
    """Q70: a customer's list shows FC rows too, though totals leave them out."""
    add(client, staff_h, ids, 90, "100.00")
    add(client, staff_h, ids, 91, "50.00", freight_term="FC", incoterm=None)
    url = "/api/v1/reports/customer-shipments"
    cid = get(client, viewer_h, "/api/v1/reports/by-customer")["rows"][0]["id"]
    out = get(client, viewer_h, url, customer_id=cid)
    assert out["total"] == 2 and out["customer"]["first_booking"] == "2026-03-05"
    assert {r["freight_term"] for r in out["rows"]} == {"PP", "FC"}
    assert get(client, viewer_h, url, customer_id=cid, q="0091")["total"] == 1
    assert get(client, viewer_h, url, customer_id=cid, page=2, page_size=1)["total"] == 2
    assert client.get(url, params={"customer_id": cid}, headers=staff_h).status_code == 403
    assert client.get(url, params={"customer_id": 999999}, headers=viewer_h).status_code == 404


def test_report_shipments(client, staff_h, viewer_h, ids):
    """The lane, weight-range and console/single drill-downs, ordered by booking date."""
    add(client, staff_h, ids, 95, "80.00", booking_date="2026-02-01")
    add(client, staff_h, ids, 96, "400.00")
    url = "/api/v1/reports/shipments"
    out = get(client, viewer_h, url)
    assert [r["booking_date"] for r in out["rows"]] == ["2026-03-05", "2026-02-01"]
    out = get(client, viewer_h, url, order="asc")
    assert [r["booking_date"] for r in out["rows"]] == ["2026-02-01", "2026-03-05"]
    assert get(client, viewer_h, url, weight_range="70_100")["total"] == 1
    assert get(client, viewer_h, url, shipment_type="SINGLE")["total"] == 2
    assert get(client, viewer_h, url, shipment_type="CONSOLE")["total"] == 0
    (lane,) = get(client, viewer_h, "/api/v1/reports/by-lane")["rows"]
    origin = lane["key"].split("-")[0]
    hit = get(client, viewer_h, url, origin=origin, destination_airport_id=lane["id"])
    assert hit["total"] == lane["shipments"] == 2
    assert get(client, viewer_h, url, origin="ZZZ")["total"] == 0
    assert client.get(url, headers=staff_h).status_code == 403


def test_airline_shipments(client, staff_h, viewer_h, ids):
    """The list behind an Airline Analysis row has the same shipments and money as that row."""
    add(client, staff_h, ids, 92, "100.00")
    add(client, staff_h, ids, 93, "80.00", af="10.00")  # a loss: not split
    add(client, staff_h, ids, 94, "50.00", freight_term="FC", incoterm=None)
    (row,) = get(client, viewer_h, "/api/v1/reports/by-airline")["rows"]
    url = "/api/v1/reports/airline-shipments"
    out = get(client, viewer_h, url, airline_id=row["id"])
    assert out["airline"]["name"] == row["label"]
    assert out["total"] == row["shipments"] == 2
    for field in ("freight_revenue", "mawb_fee", "profit"):
        assert sum(Decimal(r[field]) for r in out["rows"]) == Decimal(row[field])
    lost = next(r for r in out["rows"] if r["profit"].startswith("-"))
    assert lost["our_profit"] is None and lost["margin_pct"].startswith("-")
    assert get(client, viewer_h, url, airline_id=row["id"], q="10000092")["total"] == 1
    assert get(client, viewer_h, url, airline_id=row["id"], q=lost["customer"])["total"] == 2
    assert get(client, viewer_h, url, airline_id=row["id"], date_to="2026-01-01")["total"] == 0
    assert client.get(url, params={"airline_id": row["id"]}, headers=staff_h).status_code == 403
    assert client.get(url, params={"airline_id": 999999}, headers=viewer_h).status_code == 404
