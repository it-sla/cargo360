"""One realistic day of entry, end to end through the HTTP API (the 'integration' layer)."""

import random
from datetime import date, timedelta
from decimal import Decimal as D
from io import BytesIO

from openpyxl import load_workbook

from app.services import calc
from tests.helpers import MAWB, body, get, make_mawb, post

DIM = {"length_cm": "40", "breadth_cm": "30", "height_cm": "20"}


def test_console_day_from_entry_to_export(client, ids, staff_h, viewer_h, monkeypatch):
    monkeypatch.setattr("app.schemas.hawb.STRICT_NEW_HAWB_NO", True)  # the real 10-char rule
    make_mawb(client, staff_h, total="1000.00")
    # HAWB 1: 3 boxes 40x30x20 (12 kg volumetric) weighing 30 kg -> billed 30 kg at 10.00
    a = body(ids, "1234567890", "30", selling_rate="10.00")
    a["dimensions"] = [{**DIM, "pieces": 3, "actual_kg": "30"}]
    # HAWB 2 (the "+" button: same MAWB): 60 kg volumetric beats 20 kg actual at 4.50
    b = body(ids, "123456789T", "20", selling_rate="4.50", af="270.00")
    b["dimensions"] = [
        {"pieces": 15, "length_cm": "40", "breadth_cm": "30", "height_cm": "20", "actual_kg": "20"}
    ]
    ra, rb = post(client, staff_h, a), post(client, staff_h, b)
    assert ra.status_code == 201 and rb.status_code == 201, (ra.text, rb.text)
    da, db_ = ra.json()["data"], rb.json()["data"]
    assert (da["chargeable_kg"], da["af"]) == ("30.00", "300.00")
    assert (db_["chargeable_kg"], db_["af"]) == ("60.00", "270.00")
    # the 1000.00 MAWB cost is split by weight 30:60
    fees = [get(client, staff_h, n)["mawb_fee"] for n in ("1234567890", "123456789T")]
    assert fees == ["333.33", "666.67"]
    # duplicate number is refused, a bad number never reaches the database
    assert post(client, staff_h, a).status_code == 409
    for bad in ("12345", "HAWB000001", "12345678901", "123456789X"):
        assert post(client, staff_h, {**a, "hawb_no": bad}).status_code == 422, bad
    # profit = af - mawb_fee (300.00 - 333.33): a loss is not split with UPS
    first = get(client, staff_h, "1234567890")
    assert (first["profit"], first["our_profit"], first["ups_share"]) == ("-33.33", None, None)
    # the second HAWB makes 270.00 - 666.67: also a loss; type a higher AF so it is split
    r = client.patch("/api/v1/hawbs/123456789T", json={"af": "1200.00"}, headers=staff_h)
    assert (r.json()["data"]["profit"], r.json()["data"]["our_profit"]) == ("533.33", "266.67")
    # a flight a month ago and no delivered-on date flags both; delivering one clears it
    when = (date.today() - timedelta(days=30)).isoformat()
    client.patch(f"/api/v1/mawbs/{MAWB}", json={"flight_date": when}, headers=staff_h)
    assert get(client, staff_h, "1234567890")["delivery_overdue"] is True
    client.patch("/api/v1/hawbs/1234567890", json={"delivered_on": when}, headers=staff_h)
    assert get(client, staff_h, "1234567890")["delivery_overdue"] is False
    assert get(client, staff_h, "123456789T")["delivery_overdue"] is True
    # list + filter + export all agree
    rows = client.get("/api/v1/hawbs", params={"incoterm": "DDP"}, headers=staff_h).json()["items"]
    assert {r["hawb_no"] for r in rows} == {"1234567890", "123456789T"}
    sheet = load_workbook(
        BytesIO(client.get("/api/v1/hawbs/export.xlsx", headers=staff_h).content)
    ).active
    assert sheet.max_row == 3 and "delivery_overdue" not in [c.value for c in sheet[1]]
    # a viewer is locked out of the entry API
    # viewers only see dashboards: the entry API is closed to them in both directions
    assert client.get("/api/v1/hawbs", headers=viewer_h).status_code == 403
    patch = client.patch("/api/v1/hawbs/1234567890", json={"remarks": "x"}, headers=viewer_h)
    assert patch.status_code == 403


def test_chargeable_weight_matches_a_brute_force_model():
    rng = random.Random(62)
    for _ in range(300):
        lines = [
            calc.DimensionLine(
                rng.randint(1, 9),
                D(rng.randint(5, 120)),
                D(rng.randint(5, 120)),
                D(rng.randint(5, 120)),
                D(rng.randint(1, 400)) / 4,
            )
            for _ in range(rng.randint(1, 4))
        ]
        actual = sum(line.actual_kg for line in lines)
        volume = sum(
            line.pieces * line.length_cm * line.breadth_cm * line.height_cm for line in lines
        )
        w = calc.chargeable_weight(lines)
        assert w.actual_kg == actual.quantize(D("0.01"))
        assert abs(w.volumetric_kg - volume / 6000) <= D("0.005")
        assert w.chargeable_kg == max(w.actual_kg, w.volumetric_kg)
