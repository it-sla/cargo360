"""Marking label (ADR-060)."""

from io import BytesIO

from openpyxl import load_workbook

from tests.helpers import body, make_mawb, post

URL = "/api/v1/marking"


def test_fills_from_shipment_with_console_pieces(client, ids, staff_h):
    make_mawb(client, staff_h, mawb_no="607-12345675", total="100.00")
    for no, pieces in (("1234567890T", 6), ("1234567891", 4)):
        payload = body(ids, no, "100", mawb_no="607-12345675", af="500.00", pieces=pieces)
        r = post(client, staff_h, payload)
        assert r.status_code == 201, r.text

    r = client.get(URL, params={"hawb_no": "1234567890t"}, headers=staff_h)

    assert r.status_code == 200, r.text
    data = r.json()
    assert data["consignee"] == "Demo Consignee"
    assert data["mawb"] == "607 - 1234 5675 / 10"
    assert data["hawb"] == "123 456 7890T / 6"
    assert data["destination"] == "JFK"


def test_unknown_hawb_and_staff_only(client, staff_h, viewer_h):
    assert client.get(URL, params={"hawb_no": "nope"}, headers=staff_h).status_code == 404
    assert client.get(URL, params={"hawb_no": "nope"}, headers=viewer_h).status_code == 403
    assert client.post(f"{URL}/export.xlsx", json={}, headers=viewer_h).status_code == 403


def test_export_keeps_format_with_two_labels(client, staff_h):
    payload = {"consignee": "=1+1", "mawb": "607 - 1234 5675 / 6", "destination": "JFK"}
    r = client.post(f"{URL}/export.xlsx", json=payload, headers=staff_h)

    assert r.status_code == 200
    sheet = load_workbook(BytesIO(r.content)).active
    for ref in ("A1", "A9"):
        assert sheet[ref].value == "=1+1" and sheet[ref].data_type == "s"
        assert sheet[ref].font.sz == 72
    assert sheet["B3"].value == sheet["B11"].value == "607 - 1234 5675 / 6"
    assert sheet["A6"].value == sheet["A14"].value == "KTM"
    assert sheet["E6"].value == sheet["E14"].value == "JFK"
    assert "A1:H1" in {str(m) for m in sheet.merged_cells.ranges}
