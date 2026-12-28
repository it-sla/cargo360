from io import BytesIO

import pytest
from openpyxl import load_workbook
from sqlalchemy import select

from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Customer,
    Hawb,
    Party,
    Product,
)
from tests.helpers import body, make_mawb, post

URL = "/api/v1/hawbs"
A1, A2, A3, A4 = "HAWBAAA001", "HAWBAAA002", "HAWBBBB003", "HAWBBBB004"


@pytest.fixture
def data(client, db, staff_h):
    """Four HAWBs on three MAWBs with different attributes (profits: A1 0, A2 0, A3 -50, A4 90)."""
    alpha, beta = Customer(name="Alpha Corp"), Customer(name="Beta Ltd")
    cons = Party(name="List Consignee", postal_code="10001")
    ship_alpha, ship_beta = Party(name="Alpha Corp"), Party(name="Beta Ltd")  # shipper = customer
    db.add_all([alpha, beta, cons, ship_alpha, ship_beta])
    db.flush()

    def one(model, **where):
        return db.scalar(select(model).filter_by(**where))

    ref = {
        "alpha": alpha,
        "beta": beta,
        "jfk": one(Airport, code="JFK"),
        "lax": one(Airport, code="LAX"),
        "lhr": one(Airport, code="LHR"),
        "aj": one(AccountExecutive, initials="AJ"),
        "bd": one(AccountExecutive, initials="BD"),
        "tea": one(Product, name="TEA"),
        "carpet": one(Product, name="CARPET"),
        "cx": one(Airline, iata_code="CX"),
        "qr": one(Airline, iata_code="QR"),
    }
    make_mawb(client, staff_h, "160-10000001", "1000.00")
    make_mawb(client, staff_h, "157-11111111", "100.00")
    make_mawb(client, staff_h, "098-22222222", "10.00")

    def add(hawb_no, mawb_no, booking_date, customer, airport, kg, af, **extra):
        parties = {
            "shipper": ship_alpha if customer is alpha else ship_beta,
            "consignee": cons,
            "jfk": airport,
        }
        payload = body(parties, hawb_no, kg, mawb_no, af=af, booking_date=booking_date, **extra)
        if payload["freight_term"] != "PP":
            del payload["incoterm"]  # incoterm belongs to PP shipments only (Q62)
        r = post(client, staff_h, payload)
        assert r.status_code == 201, r.text

    main = "160-10000001"
    a = {"ae_id": ref["aj"].id, "product_id": ref["tea"].id, "service": "DTD"}
    b = {"ae_id": ref["bd"].id, "product_id": ref["carpet"].id, "freight_term": "FC"} | {
        "service": "DTA"
    }
    c = {"ae_id": ref["aj"].id, "direction": "IMPORT", "freight_term": "IFC", "service": "ATD"}
    d = {"product_id": ref["tea"].id, "direction": "IMPORT", "service": "ATA"}
    add(A1, main, "2026-01-05", alpha, ref["jfk"], "100", "500.00", **a)
    add(A2, main, "2026-01-20", alpha, ref["lax"], "100", "500.00", **b)
    add(A3, "157-11111111", "2026-02-10", beta, ref["lhr"], "10", "50.00", **c)
    add(A4, "098-22222222", "2026-03-01", beta, ref["jfk"], "5", "100.00", **d)
    db.get(Hawb, A4).is_legacy = True
    db.flush()
    return ref


def numbers(client, headers, **params):
    r = client.get(URL, params=params, headers=headers)
    assert r.status_code == 200, r.text
    return [h["hawb_no"] for h in r.json()["items"]]


def test_default_sort_is_newest_booking_first_and_lists_the_documented_fields(
    client, data, staff_h
):
    r = client.get(URL, headers=staff_h).json()
    assert [h["hawb_no"] for h in r["items"]] == [A4, A3, A2, A1]
    assert (r["total"], r["page"], r["page_size"]) == (4, 1, 50)
    first = r["items"][0]
    assert first["mawb_no"] == "098-22222222" and first["airline"]["iata_code"] == "AI"
    assert first["profit"] == "90.00" and first["is_legacy"] is True
    assert r["items"][3]["is_console"] is True and first["is_console"] is False


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"q": "aaa"}, [A2, A1]),
        ({"q": "HAWBAAA001"}, [A1]),
        ({"q": "hawbaaa001"}, [A1]),
        ({"q": "157-1111"}, [A3]),
        ({"q": "beta"}, [A4, A3]),
        ({"q": "no-such-thing"}, []),
        ({"date_from": "2026-02-01"}, [A4, A3]),
        ({"date_to": "2026-01-31"}, [A2, A1]),
        ({"date_from": "2026-01-20", "date_to": "2026-02-10"}, [A3, A2]),
        ({"direction": "IMPORT"}, [A4, A3]),
        ({"direction": "EXPORT"}, [A2, A1]),
        ({"freight_term": "FC"}, [A2]),
        ({"freight_term": "IFC"}, [A3]),
        ({"service": "ATD"}, [A3]),
        ({"is_legacy": "true"}, [A4]),
        ({"is_legacy": "false"}, [A3, A2, A1]),
        ({"profit_negative": "true"}, [A3]),
    ],
)
def test_simple_filters(client, data, staff_h, params, expected):
    assert numbers(client, staff_h, **params) == expected


@pytest.mark.parametrize(
    ("param", "key", "expected"),
    [
        ("customer_id", "alpha", [A2, A1]),
        ("customer_id", "beta", [A4, A3]),
        ("destination_airport_id", "jfk", [A4, A1]),
        ("destination_airport_id", "lhr", [A3]),
        ("airline_id", "cx", [A2, A1]),
        ("airline_id", "qr", [A3]),
        ("ae_id", "aj", [A3, A1]),
        ("ae_id", "bd", [A2]),
        ("product_id", "tea", [A4, A1]),
        ("product_id", "carpet", [A2]),
    ],
)
def test_id_filters(client, data, staff_h, param, key, expected):
    assert numbers(client, staff_h, **{param: data[key].id}) == expected


def test_country_code_filter_is_case_insensitive(client, data, staff_h):
    assert numbers(client, staff_h, country_code="US") == [A4, A2, A1]
    assert numbers(client, staff_h, country_code="us") == [A4, A2, A1]
    assert numbers(client, staff_h, country_code="GB") == [A3]


def test_filters_combine(client, data, staff_h):
    both = numbers(client, staff_h, country_code="US", direction="EXPORT", ae_id=data["bd"].id)
    assert both == [A2]


@pytest.mark.parametrize(
    ("sort", "expected"),
    [
        ("booking_date", [A1, A2, A3, A4]),
        ("-booking_date", [A4, A3, A2, A1]),
        ("profit", [A3, A1, A2, A4]),
        ("-profit", [A4, A1, A2, A3]),
    ],
)
def test_sorting(client, data, staff_h, sort, expected):
    assert numbers(client, staff_h, sort=sort) == expected


def test_paging(client, data, staff_h):
    page2 = client.get(URL, params={"page": 2, "page_size": 3}, headers=staff_h).json()
    assert [h["hawb_no"] for h in page2["items"]] == [A1]
    assert (page2["total"], page2["page"], page2["page_size"]) == (4, 2, 3)


def test_bad_filter_values_are_422(client, staff_h):
    for params in ({"sort": "hawb_no"}, {"direction": "SIDEWAYS"}, {"date_from": "yesterday"}):
        r = client.get(URL, params=params, headers=staff_h)
        assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"


EXPECTED_HEADERS = (
    "hawb_no mawb_no airline booking_date direction freight_term service won_type incoterm "
    "customer shipper "
    "consignee destination_airport country_code product ae chargeable_kg actual_kg volumetric_kg "
    "pieces selling_rate af "
    "fuel pu tc 16_Document_preparation 79_Airway_bill_preparation "
    "90_Export_customs_clearance_fee origin_charge hawb_fee freight_revenue mawb_fee "
    "mawb_fee_overridden profit our_profit ups_share margin_pct profit_per_kg cost_per_kg "
    "sell_rate_per_kg is_console "
    "is_legacy inquiry_id remarks created_at updated_at"
).split()


def sheet_for(client, headers, **params):
    r = client.get(f"{URL}/export.xlsx", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r, load_workbook(BytesIO(r.content)).active


def test_export_is_an_excel_file_with_documented_columns(client, data, staff_h):
    r, sheet = sheet_for(client, staff_h)
    assert r.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert "attachment" in r.headers["content-disposition"]
    headers = [c.value.replace(" ", "_") for c in sheet[1]]
    assert headers == EXPECTED_HEADERS
    labels = [c.value for c in sheet[1]]
    assert labels[25:28] == [
        "16 Document preparation",
        "79 Airway bill preparation",
        "90 Export customs clearance fee",
    ]
    assert labels[24] == "tc" and labels[28] == "origin_charge"


def test_export_rows_match_the_list_total_and_order(client, data, staff_h):
    listed = client.get(URL, headers=staff_h).json()
    _, sheet = sheet_for(client, staff_h)
    assert sheet.max_row - 1 == listed["total"]
    assert [row[0].value for row in sheet.iter_rows(min_row=2)] == [
        h["hawb_no"] for h in listed["items"]
    ]


def test_export_uses_the_same_filters_and_sort(client, data, staff_h):
    params = {"direction": "IMPORT", "sort": "profit"}
    listed = client.get(URL, params=params, headers=staff_h).json()
    _, sheet = sheet_for(client, staff_h, **params)
    assert sheet.max_row - 1 == listed["total"] == 2
    assert [row[0].value for row in sheet.iter_rows(min_row=2)] == [A3, A4]


def test_export_flattens_references_and_writes_numbers_with_two_decimals(client, data, staff_h):
    _, sheet = sheet_for(client, staff_h, q=A1)
    row = {sheet.cell(1, c).value: sheet.cell(2, c) for c in range(1, sheet.max_column + 1)}
    assert row["hawb_no"].value == A1 and row["mawb_no"].value == "160-10000001"
    assert row["airline"].value == "CX" and row["customer"].value == "Alpha Corp"
    assert row["destination_airport"].value == "JFK" and row["ae"].value == "AJ"
    assert row["product"].value == "TEA" and row["country_code"].value == "US"
    assert row["shipper"].value == "Alpha Corp"  # shipper = customer (Q62)
    for name in ("af", "profit", "mawb_fee", "chargeable_kg", "margin_pct"):
        assert isinstance(row[name].value, int | float), name
        # a loss shows red with a minus sign in the profit column (Q60)
        expected = "0.00;[Red]-0.00" if name == "profit" else "0.00"
        assert row[name].number_format == expected, name
    assert row["af"].value == 500 and row["mawb_fee"].value == 500 and row["profit"].value == 0
    assert row["is_console"].value is True and row["is_legacy"].value is False
    assert row["booking_date"].number_format == "yyyy-mm-dd"


def test_export_of_an_empty_result_is_just_the_header_row(client, data, staff_h):
    _, sheet = sheet_for(client, staff_h, q="no-such-thing")
    assert sheet.max_row == 1


def test_billing_report_has_the_billing_sheet_columns_and_date_range(client, data, staff_h):
    params = {"date_from": "2026-01-01", "date_to": "2026-01-31"}
    r = client.get(f"{URL}/billing.xlsx", params=params, headers=staff_h)
    assert r.status_code == 200, r.text
    assert 'filename="billing-2026-01-01-to-2026-01-31.xlsx"' in r.headers["content-disposition"]
    sheet = load_workbook(BytesIO(r.content)).active
    assert sheet.title == "CHARGES"
    labels = [c.value for c in sheet[1]]
    assert labels[:9] == [
        "Date", "Export/Import", "Shipper", "Consignee", "Weight", "PCS",
        "MAWB FEE", "HAWB FEE/Profit", "Total A.F",
    ]  # fmt: skip
    assert labels[-5:] == ["PU2", "TC3", "Profit", "Our Profit", "UPS Share"] and len(labels) == 28
    # January only, oldest first.
    assert [row[22].value for row in sheet.iter_rows(min_row=2)] == [A1, A2]
    row = {labels[i]: c.value for i, c in enumerate(sheet[2])}
    assert row["Export/Import"] == "Export" and row["Destination"] == "JFK/US"
    assert row["Mode"] == "DTD" and row["Airline"] == "CX" and row["MAWB"] == "160-10000001"
    assert row["Air Freight"] == 500 and row["MAWB FEE"] == 500
    assert row["Total A.F"] == row["Air Freight"] + row["Fuel"]
    assert row["HAWB FEE/Profit"] == row["Total A.F"] + row["Origin Charges"]
    assert sheet.cell(2, 1).number_format == "yyyy-mm-dd"


def billing_rows(client, headers):
    r = client.get(
        f"{URL}/billing.xlsx",
        params={"date_from": "2026-01-01", "date_to": "2026-03-31"},
        headers=headers,
    )
    sheet = load_workbook(BytesIO(r.content)).active
    labels = [c.value for c in sheet[1]]
    return {row[22].value: dict(zip(labels, (c.value for c in row), strict=True))
            for row in sheet.iter_rows(min_row=2)}  # fmt: skip


def make_lump_sum(db, hawb_no, origin):
    """A legacy row as imported: the whole origin total in `pu` (07-excel-import.md §2)."""
    h = db.get(Hawb, hawb_no)
    h.is_legacy = True
    h.pu, h.tc, h.c16, h.c79, h.c90, h.origin_charge = origin, 0, 0, 0, 0, origin
    db.flush()


def test_billing_report_splits_a_legacy_dtd_origin_total_without_changing_the_row(
    client, db, data, staff_h
):
    make_lump_sum(db, A1, "85.00")  # A1: 100 kg DTD -> 25 + 15 + 5 + 15 + 25
    row = billing_rows(client, staff_h)[A1]
    assert [row[k] for k in ("Origin Charges", "PU", "TC", "16", "79", "90")] == [
        85, 25, 15, 5, 15, 25,
    ]  # fmt: skip
    assert (row["PU2"], row["TC3"]) == (9, 6)  # 100 kg x 0.09 / 0.06, before the minimum
    assert db.get(Hawb, A1).pu == 85 and db.get(Hawb, A1).tc == 0  # the stored row is untouched


def test_billing_report_keeps_the_imported_total_when_the_split_does_not_add_up(
    client, db, data, staff_h
):
    make_lump_sum(db, A3, "30.00")  # A3: ATD 10 kg, formula gives 20 -> not 30
    row = billing_rows(client, staff_h)[A3]
    assert [row[k] for k in ("Origin Charges", "PU", "TC", "16", "79", "90")] == [
        30, 30, 0, 0, 0, 0,
    ]  # fmt: skip
    assert (row["PU2"], row["TC3"]) == (0.9, 0.6)  # DTD rates are used for every service


def test_billing_report_splits_a_legacy_atd_origin_total(client, db, data, staff_h):
    make_lump_sum(db, A3, "20.00")  # A3: ATD 10 kg -> TC 15 (minimum) + 16 -> 5, ADR-041
    row = billing_rows(client, staff_h)[A3]
    assert [row[k] for k in ("Origin Charges", "PU", "TC", "16", "79", "90")] == [
        20, 0, 15, 5, 0, 0,
    ]  # fmt: skip


def test_billing_report_leaves_non_legacy_rows_as_stored(client, data, staff_h):
    row = billing_rows(client, staff_h)[A2]  # A2: DTA, created in the app
    assert [row[k] for k in ("PU", "TC", "16", "79", "90")] == [25, 15, 5, 15, 25]
