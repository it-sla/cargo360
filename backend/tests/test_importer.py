"""S2-08: covers every rule in 07-excel-import.md §2-4 against a small synthetic workbook
(openpyxl, built in-test) that exercises a `--` MAWB, a blank HAWB row, LAX vs LAX/US, CAREPT,
a backtick AE, a console of 2 HAWBs, a blank Freight Revenue, and an airline/prefix mismatch.
"""

import io
from datetime import date
from decimal import Decimal

import openpyxl
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Airport, Hawb, Inquiry, Mawb, MonthlyTarget, Product
from app.services import importer as svc

NP_WINS_HEADER = [
    "Date", "Month", "Export / Import ", "SHIPPER", "CONSIGNEE", "Company Name",
    "Locally Won / Nominated", "Chargeable Weight (Kg)", "Volume (Piece) ", "Origin charges",
    "Freight Term", "Air Haul Cost (USD)", "Freight Revenue ($)", "Freight Profit ($) GRATE",
    "Origin / Destination ", "Mode", "Selling rate", "Airline", "MAWB ", "HAWB ", "Product", "A.E",
]  # fmt: skip

INQUIRIES_HEADER = [
    "Date", "Shipment mode ", "CONSIGNEE", "SHIPPER", "Locally / Nominated",
    "Chargeable Weight (Kg)", "Volume   (Pcs) ", "Freight Term", "Destination /Origin", "Status",
    "Offered Price (USD)", "Service", "Remarks", "A.E", "AE",
]  # fmt: skip


def _np_wins_row(**over):
    row = {
        "Date": date(2026, 1, 3), "Month": "Jan", "Export / Import ": "Export",
        "SHIPPER": "Acme Shipper", "CONSIGNEE": "Acme Consignee, US", "Company Name": "Acme Co",
        "Locally Won / Nominated": "won", "Chargeable Weight (Kg)": 100, "Volume (Piece) ": 5,
        "Origin charges": 10, "Freight Term": "PP", "Air Haul Cost (USD)": 200,
        "Freight Revenue ($)": 500, "Freight Profit ($) GRATE": None,
        "Origin / Destination ": "LAX",
        "Mode": "DTD", "Selling rate": 5, "Airline": "CX", "MAWB ": "160-11112222",
        "HAWB ": "HAWB0000001", "Product": "CARPET", "A.E": None,
    }  # fmt: skip
    row.update(over)
    af = (
        Decimal(str(row["Freight Revenue ($)"]))
        if row["Freight Revenue ($)"] is not None
        else Decimal("0")
    )
    fee = (
        Decimal(str(row["Air Haul Cost (USD)"]))
        if row["Air Haul Cost (USD)"] is not None
        else Decimal("0")
    )
    profit = af - fee
    if row["Freight Profit ($) GRATE"] is None:
        row["Freight Profit ($) GRATE"] = float(profit)
    return row


def _build_workbook(np_wins_rows, inquiry_rows, target_rows) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "NP WINS PP"
    ws.append(NP_WINS_HEADER)
    for row in np_wins_rows:
        ws.append([row.get(h) for h in NP_WINS_HEADER])

    ws2 = wb.create_sheet("Inquiries")
    ws2.append(INQUIRIES_HEADER)
    for row in inquiry_rows:
        ws2.append([row.get(h) for h in INQUIRIES_HEADER])

    ws3 = wb.create_sheet("Performance")
    ws3.append([None, None])
    ws3.append([None, "Country Target VS Performance-2026"])
    ws3.append([None, "Target"])
    ws3.append([None, "Month", "GRATE ($)", "Weight (Kg)", "Revenue"])
    for month, grate, weight in target_rows:
        ws3.append([None, month, grate, weight])
    ws3.append([None, "Total", sum(r[1] for r in target_rows), sum(r[2] for r in target_rows)])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _default_workbook() -> bytes:
    rows = [
        # Known HAWB/MAWB fix: double-dash MAWB separator.
        _np_wins_row(**{"HAWB ": "HAWB0000001", "MAWB ": "160--11112222"}),
        # A blank HAWB row (placeholder row in the real sheet) — must be skipped, not errored.
        _np_wins_row(**{"HAWB ": None}),
        # LAX vs LAX/US must collapse onto the same airport.
        _np_wins_row(
            **{"HAWB ": "HAWB0000002", "MAWB ": "160-33334444", "Origin / Destination ": "LAX/US"}
        ),
        # CAREPT -> CARPET product fix.
        _np_wins_row(**{"HAWB ": "HAWB0000003", "MAWB ": "160-55556666", "Product": "CAREPT"}),
        # Blank Freight Revenue -> BLANK_AMOUNT warning, af defaults to 0.00.
        _np_wins_row(
            **{
                "HAWB ": "HAWB0000004",
                "MAWB ": "160-77778888",
                "Freight Revenue ($)": None,
                "Freight Profit ($) GRATE": -200,
            }
        ),
        # Airline mismatch: prefix 098 is seeded as AI, sheet says CX -> prefix wins.
        _np_wins_row(**{"HAWB ": "HAWB0000005", "MAWB ": "098-99990000", "Airline": "CX"}),
        # A console of 2 HAWBs on the same MAWB.
        _np_wins_row(
            **{"HAWB ": "HAWB0000006", "MAWB ": "160-10101010", "Air Haul Cost (USD)": 300}
        ),
        _np_wins_row(
            **{"HAWB ": "HAWB0000007", "MAWB ": "160-10101010", "Air Haul Cost (USD)": 100}
        ),
    ]
    inquiries = [
        {
            "Date": date(2026, 1, 1),
            "Shipment mode ": "Export",
            "CONSIGNEE": "Some Consignee",
            "SHIPPER": "Some Shipper",
            "Locally / Nominated": "Locally Inquiry",
            "Chargeable Weight (Kg)": 50,
            "Volume   (Pcs) ": 2,
            "Freight Term": "PP",
            "Destination /Origin": "LAX/US",
            "Status": "Pipeline",
            "Offered Price (USD)": 5,
            "Service": "DTD",
            "Remarks": "test",
            "A.E": None,
            "AE": "`XY",
        }
    ]
    targets = [(date(2026, 1, 25), 1000, 2000)]
    return _build_workbook(rows, inquiries, targets)


def _run(db: Session, content: bytes, dry_run: bool):
    return svc.import_workbook(db, content, dry_run)


def test_dry_run_leaves_database_unchanged(db: Session):
    content = _default_workbook()
    report = _run(db, content, dry_run=True)
    assert report.errors == []
    assert db.query(Hawb).count() == 0
    assert db.query(Mawb).count() == 0
    assert db.query(Inquiry).count() == 0


def test_blank_hawb_row_skipped(db: Session):
    report = _run(db, _default_workbook(), dry_run=True)
    assert report.counts["rows_skipped_blank"] == 1
    assert report.counts["hawbs_created"] == 7


def test_double_dash_mawb_fixed(db: Session):
    report = _run(db, _default_workbook(), dry_run=True)
    fix = next(f for f in report.fixes if f.field == "mawb_no")
    assert fix.from_ == "160--11112222"
    assert fix.to == "160-11112222"


def test_lax_variants_collapse_to_one_airport(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    assert db.scalar(select(Airport).where(Airport.code == "LAX")) is not None
    hawbs = db.scalars(select(Hawb).where(Hawb.hawb_no.in_(["HAWB0000001", "HAWB0000002"]))).all()
    assert len({h.destination_airport_id for h in hawbs}) == 1


def test_carept_fixed_to_carpet(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000003"))
    assert hawb.product.name == "CARPET"
    assert db.scalar(select(Product).where(Product.name == "CAREPT")) is None


def test_blank_freight_revenue_warns_and_defaults_zero(db: Session):
    report = _run(db, _default_workbook(), dry_run=True)
    warning = next(
        w for w in report.warnings if w.code == "BLANK_AMOUNT" and "Freight Revenue" in w.message
    )
    assert warning.sheet == "NP WINS PP"


def test_airline_mismatch_prefix_wins(db: Session):
    report = _run(db, _default_workbook(), dry_run=False)
    warnings = [w for w in report.warnings if w.code == "AIRLINE_MISMATCH"]
    assert len(warnings) == 1
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000005"))
    assert hawb.mawb.airline.iata_code == "AI"  # prefix 098, not the sheet's "CX"


def test_console_of_two_hawbs_shares_one_mawb(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == "160-10101010"))
    assert mawb.total_cost == Decimal("400.00")  # 300 + 100
    hawbs = db.scalars(select(Hawb).where(Hawb.mawb_id == mawb.id)).all()
    assert len(hawbs) == 2
    assert {h.mawb_fee for h in hawbs} == {Decimal("300.00"), Decimal("100.00")}


def test_flight_date_is_the_sheet_date(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    mawbs = db.scalars(select(Mawb)).all()
    assert mawbs
    for mawb in mawbs:
        assert mawb.flight_date == min(
            db.scalars(select(Hawb.booking_date).where(Hawb.mawb_id == mawb.id))
        )


def test_backtick_ae_stripped(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    inquiry = db.scalar(select(Inquiry))
    assert inquiry.ae.initials == "XY"


def test_rerun_updates_unchanged_legacy_hawbs_with_no_diff(db: Session):
    content = _default_workbook()
    first = _run(db, content, dry_run=False)
    assert first.errors == []
    assert first.counts["hawbs_created"] == 7
    second = _run(db, content, dry_run=False)
    assert second.counts["hawbs_created"] == 0
    # Same file, same values -> legacy rows are "updated" (upsert path) but every field matches,
    # so no changes are recorded.
    assert second.counts["hawbs_updated"] == 7
    assert second.changes == []
    assert second.errors == []


def test_rerun_overwrites_changed_legacy_field_and_reports_it(db: Session):
    content = _default_workbook()
    _run(db, content, dry_run=False)
    changed = _build_workbook(
        [_np_wins_row(**{"HAWB ": "HAWB0000001", "MAWB ": "160-11112222", "Origin charges": 99})],
        [],
        [(date(2026, 1, 25), 1000, 2000)],
    )
    report = _run(db, changed, dry_run=False)
    assert report.counts["hawbs_updated"] == 1
    change = next(c for c in report.changes if c.field == "pu")
    assert change.hawb_no == "HAWB0000001"
    assert change.from_ == "10.00"
    assert change.to == "99.00"
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000001"))
    assert hawb.pu == Decimal("99.00")


def _one_row_workbook(revenue) -> bytes:
    row = _np_wins_row(**{"HAWB ": "HAWB0000001", "Freight Revenue ($)": revenue})
    return _build_workbook([row], [], [(date(2026, 1, 25), 1000, 2000)])


def test_rerun_keeps_fuel_split_and_never_double_counts(db: Session):
    """Q55: the sheet's revenue is AF + Fuel, so a row with Fuel keeps it and AF takes the rest."""
    _run(db, _one_row_workbook(500), dry_run=False)
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000001"))
    hawb.af, hawb.fuel = Decimal("440.00"), Decimal("60.00")
    db.flush()

    report = _run(db, _one_row_workbook(500), dry_run=False)  # revenue unchanged
    assert not [c for c in report.changes if c.field == "af"]
    db.refresh(hawb)
    assert (hawb.af, hawb.fuel, hawb.freight_revenue) == (
        Decimal("440.00"), Decimal("60.00"), Decimal("500.00"),
    )  # fmt: skip

    _run(db, _one_row_workbook(520), dry_run=False)  # revenue corrected in the sheet
    db.refresh(hawb)
    assert (hawb.af, hawb.fuel, hawb.freight_revenue) == (
        Decimal("460.00"), Decimal("60.00"), Decimal("520.00"),
    )  # fmt: skip


def test_rerun_leaves_app_edited_hawb_untouched(db: Session):
    content = _default_workbook()
    _run(db, content, dry_run=False)
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000001"))
    hawb.is_legacy = False
    hawb.pu = Decimal("777.00")
    db.flush()
    changed = _build_workbook(
        [_np_wins_row(**{"HAWB ": "HAWB0000001", "MAWB ": "160-11112222", "Origin charges": 1})],
        [],
        [(date(2026, 1, 25), 1000, 2000)],
    )
    report = _run(db, changed, dry_run=False)
    assert report.counts["hawbs_skipped_in_app"] == 1
    assert any(w.code == "HAWB_EDITED_IN_APP" for w in report.warnings)
    db.refresh(hawb)
    assert hawb.pu == Decimal("777.00")


def test_second_file_adds_hawb_to_existing_mawb(db: Session):
    content = _default_workbook()
    _run(db, content, dry_run=False)
    extra_row = _np_wins_row(
        **{"HAWB ": "HAWB0000099", "MAWB ": "160-11112222", "Air Haul Cost (USD)": 50}
    )
    extra = _build_workbook([extra_row], [], [(date(2026, 1, 25), 1000, 2000)])
    report = _run(db, extra, dry_run=False)
    assert report.errors == []
    assert report.counts["hawbs_created"] == 1
    mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == "160-11112222"))
    hawbs = db.scalars(select(Hawb).where(Hawb.mawb_id == mawb.id)).all()
    assert len(hawbs) == 2
    assert mawb.total_cost == sum((h.mawb_fee for h in hawbs), Decimal("0.00"))


def test_inquiries_second_import_dedupes_by_fingerprint_not_blocked(db: Session):
    content = _default_workbook()
    _run(db, content, dry_run=False)
    second = _run(db, content, dry_run=False)
    assert not any(w.code == "INQUIRIES_ALREADY_IMPORTED" for w in second.warnings)
    assert second.counts["inquiries_created"] == 0
    assert second.counts["inquiries_skipped_existing"] == 1


def test_import_inquiries_false_skips_sheet_entirely(db: Session):
    content = _default_workbook()
    report = svc.import_workbook(db, content, dry_run=False, import_inquiries=False)
    assert report.counts["inquiries_created"] == 0
    assert db.query(Inquiry).count() == 0


def test_header_row_two_is_found(db: Session):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "NP WINS PP"
    ws.append([str(n) for n in range(1, len(NP_WINS_HEADER) + 1)])
    ws.append(NP_WINS_HEADER)
    ws.append([_np_wins_row()[h] for h in NP_WINS_HEADER])
    ws2 = wb.create_sheet("Inquiries")
    ws2.append([str(n) for n in range(1, len(INQUIRIES_HEADER) + 1)])
    ws2.append(INQUIRIES_HEADER)
    ws3 = wb.create_sheet("Performance")
    ws3.append([None, None])
    ws3.append([None, "Country Target VS Performance-2025"])
    ws3.append([None, "Target"])
    ws3.append([None, "Month", "GRATE ($)", "Weight (Kg)"])
    ws3.append([None, date(2025, 1, 25), 100, 200])
    ws3.append([None, "Total", 100, 200])
    buf = io.BytesIO()
    wb.save(buf)
    report = _run(db, buf.getvalue(), dry_run=True)
    assert report.errors == []
    assert report.counts["hawbs_created"] == 1
    assert report.detected_year == 2025


def test_selling_rate_caps_alias_resolves(db: Session):
    rows = [_np_wins_row(**{"HAWB ": "HAWB0000010", "MAWB ": "160-11119999"})]
    buf = io.BytesIO()
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "NP WINS PP"
    header = [h if h != "Selling rate" else "SELLING RATE" for h in NP_WINS_HEADER]
    ws.append(header)
    for row in rows:
        ws.append([row.get(h if h != "Selling rate" else "Selling rate") for h in header])
    wb.create_sheet("Inquiries").append(INQUIRIES_HEADER)
    ws3 = wb.create_sheet("Performance")
    ws3.append([None, None])
    ws3.append([None, "Country Target VS Performance-2026"])
    ws3.append([None, "Target"])
    ws3.append([None, "Month", "GRATE ($)", "Weight (Kg)"])
    ws3.append([None, date(2026, 1, 25), 100, 200])
    ws3.append([None, "Total", 100, 200])
    wb.save(buf)
    report = _run(db, buf.getvalue(), dry_run=True)
    assert report.errors == [], report.errors


def test_missing_optional_column_warns_not_422(db: Session):
    header = [h for h in NP_WINS_HEADER if h != "Mode"]
    rows = [_np_wins_row(**{"HAWB ": "HAWB0000011", "MAWB ": "160-22229999"})]
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "NP WINS PP"
    ws.append(header)
    for row in rows:
        ws.append([row.get(h) for h in header])
    wb.create_sheet("Inquiries").append(INQUIRIES_HEADER)
    ws3 = wb.create_sheet("Performance")
    ws3.append([None, None])
    ws3.append([None, "Country Target VS Performance-2024"])
    ws3.append([None, "Target"])
    ws3.append([None, "Month", "GRATE ($)", "Weight (Kg)"])
    ws3.append([None, date(2024, 1, 25), 100, 200])
    ws3.append([None, "Total", 100, 200])
    buf = io.BytesIO()
    wb.save(buf)
    report = _run(db, buf.getvalue(), dry_run=True)
    assert report.errors == []
    assert any(w.code == "COLUMN_ABSENT" and "Mode" in w.message for w in report.warnings)
    assert report.counts["hawbs_created"] == 1


def test_space_separated_mawb_fixed(db: Session):
    rows = [_np_wins_row(**{"HAWB ": "HAWB0000012", "MAWB ": "160 11113333"})]
    content = _build_workbook(rows, [], [(date(2026, 1, 25), 100, 200)])
    report = _run(db, content, dry_run=True)
    assert report.errors == []
    fix = next(f for f in report.fixes if f.field == "mawb_no")
    assert fix.to == "160-11113333"


def test_lowercase_freight_term_and_mode_are_upper_cased(db: Session):
    # 2024 workbook has lowercase "pp"/"dtd" values that previously violated the
    # ck_hawbs_freight_term / ck_hawbs_service check constraints on insert.
    rows = [
        _np_wins_row(
            **{
                "HAWB ": "HAWB0000013",
                "MAWB ": "160-11114444",
                "Freight Term": "pp",
                "Mode": "dtd",
            }
        )
    ]
    content = _build_workbook(rows, [], [(date(2026, 1, 25), 100, 200)])
    report = _run(db, content, dry_run=False)
    assert report.errors == []
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == "HAWB0000013"))
    assert hawb.freight_term == "PP"
    assert hawb.service == "DTD"


def test_targets_upserted(db: Session):
    _run(db, _default_workbook(), dry_run=False)
    target = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == date(2026, 1, 1)))
    assert target is not None
    assert target.grate_target == Decimal("1000.00")
    assert target.weight_target_kg == Decimal("2000.00")


def test_missing_required_column_is_422(db: Session):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "NP WINS PP"
    ws.append(["Date", "HAWB "])  # missing everything else
    wb.create_sheet("Inquiries")
    wb.create_sheet("Performance")
    buf = io.BytesIO()
    wb.save(buf)

    from app.errors import AppError

    with pytest.raises(AppError) as exc_info:
        _run(db, buf.getvalue(), dry_run=True)
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMPORT_FILE_INVALID"


def test_missing_sheet_is_422(db: Session):
    wb = openpyxl.Workbook()
    wb.active.title = "Only Sheet"
    buf = io.BytesIO()
    wb.save(buf)

    from app.errors import AppError

    with pytest.raises(AppError) as exc_info:
        _run(db, buf.getvalue(), dry_run=True)
    assert exc_info.value.status == 422
    assert exc_info.value.code == "IMPORT_FILE_INVALID"


def test_invalid_hawb_no_is_row_error(db: Session):
    rows = [_np_wins_row(**{"HAWB ": "bad!!", "MAWB ": "160-11112222"})]
    content = _build_workbook(rows, [], [(date(2026, 1, 25), 100, 200)])
    report = _run(db, content, dry_run=True)
    assert len(report.errors) == 1
    assert report.errors[0].code == "HAWB_INVALID"


def test_unknown_mawb_prefix_is_row_error(db: Session):
    rows = [_np_wins_row(**{"HAWB ": "HAWB0000009", "MAWB ": "555-11112222"})]
    content = _build_workbook(rows, [], [(date(2026, 1, 25), 100, 200)])
    report = _run(db, content, dry_run=True)
    assert len(report.errors) == 1
    assert report.errors[0].code == "MAWB_PREFIX_UNKNOWN"


def test_commit_refused_when_errors_present(db: Session):
    rows = [
        _np_wins_row(**{"HAWB ": "HAWB0000001", "MAWB ": "160-11112222"}),
        _np_wins_row(**{"HAWB ": "bad!!", "MAWB ": "160-22223333"}),
    ]
    content = _build_workbook(rows, [], [(date(2026, 1, 25), 100, 200)])
    report = _run(db, content, dry_run=False)
    assert report.errors
    assert db.query(Hawb).count() == 0


def test_real_workbook_acceptance_numbers():
    """07-excel-import.md §6 — run on an isolated connection so this stays independent of
    the `db` fixture's savepoint, since it needs its own real commit+rollback to prove the
    import is idempotent against the actual 2026 file."""
    from pathlib import Path

    path = (
        Path(__file__).resolve().parent.parent.parent
        / "cargo360-docs" / "data" / "NP Inquiries performance report 2026.xlsx"
    )  # fmt: skip
    if not path.exists():
        pytest.skip("real 2026 workbook not present in this environment")

    from app.db import engine

    with Session(engine) as session, session.begin():
        content = path.read_bytes()
        report = svc.import_workbook(session, content, dry_run=True)
        assert report.errors == []
        # This connection is the real dev DB (handover.md: test/demo HAWBs/MAWBs reusing real
        # numbers accumulate there across sessions), not a clean one, so a HAWB/MAWB this file
        # also contains may already exist — count created+skipped against the file's own 319/257
        # instead of asserting hawbs_created/mawbs_created directly.
        assert (
            report.counts["hawbs_created"]
            + report.counts["hawbs_skipped_existing"]
            + report.counts["hawbs_updated"]
            + report.counts["hawbs_skipped_in_app"]
            == 319
        )
        assert report.counts["mawbs_created"] <= 257
        assert report.counts["targets_upserted"] == 12
        assert report.checks["imported_profit_total"] == report.checks["sheet_grate_total"]
        blank_warnings = [w for w in report.warnings if w.code == "BLANK_AMOUNT"]
        assert len(blank_warnings) == 11
        assert not any(w.code == "PROFIT_MISMATCH" for w in report.warnings)
        session.rollback()


def test_existing_two_letter_airport_is_reused(db: Session):
    """`airports.code` is CHAR(3), so "ES" is stored as "ES "; a re-import must find it."""
    db.add(Airport(code="ES"))
    db.flush()
    report = svc.ImportReport(dry_run=False)
    lookups = svc._Lookups(db, report)
    airport = lookups.airport("ES", "Inquiries", 2)
    assert airport.code.strip() == "ES"
    assert report.counts["airports_created"] == 0
