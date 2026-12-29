"""Load history workbooks (docs/07-excel-import.md). Started as a one-time load of the 2026
workbook; now also loads 2024/2025 history and supports re-running a later snapshot of the
same year (legacy rows are updated in place, see `_import_np_wins`)."""

import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

import openpyxl
import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Customer,
    Hawb,
    ImportIssue,
    Inquiry,
    Mawb,
    MonthlyTarget,
    Party,
    Product,
)
from app.services.app_settings import get_setting
from app.services.calc import air_freight_excluding_fuel
from app.services.hawb_service import recalculate_mawb

ZERO = Decimal("0.00")
HAWB_PATTERN = re.compile(r"^[0-9A-Z]{6,20}$")
MAWB_PATTERN = re.compile(r"^\d{3}-\d{8}$")
PRODUCT_FIXES = {"CAREPT": "CARPET", "PAPER GGODS": "PAPER GOODS"}

SHEET_NP_WINS = "NP WINS PP"
SHEET_INQUIRIES = "Inquiries"
SHEET_PERFORMANCE = "Performance"
REQUIRED_SHEETS = (SHEET_NP_WINS, SHEET_INQUIRIES, SHEET_PERFORMANCE)

# Canonical column name -> accepted spellings seen across the 2024/2025/2026 workbooks. Matched
# case-insensitively, on top of the existing whitespace-collapsing `_norm_header`.
NP_WINS_ALIASES: dict[str, tuple[str, ...]] = {
    "HAWB": ("HAWB",),
    "MAWB": ("MAWB",),
    "Airline": ("Airline",),
    "Date": ("Date",),
    "Export / Import": ("Export / Import",),
    "Freight Term": ("Freight Term",),
    "Mode": ("Mode",),
    "Locally Won / Nominated": ("Locally Won / Nominated", "Locally / Nominated"),
    "Company Name": ("Company Name",),
    "SHIPPER": ("SHIPPER",),
    "CONSIGNEE": ("CONSIGNEE",),
    "Origin / Destination": ("Origin / Destination",),
    "Product": ("Product",),
    "A.E": ("A.E", "AE"),
    "Chargeable Weight (Kg)": ("Chargeable Weight (Kg)",),
    "Volume (Piece)": ("Volume (Piece)", "Volume (Pcs)"),
    "Selling rate": ("Selling rate", "SELLING RATE"),
    "Freight Revenue ($)": ("Freight Revenue ($)",),
    "Origin charges": ("Origin charges",),
    "Air Haul Cost (USD)": ("Air Haul Cost (USD)",),
    "Freight Profit ($) GRATE": ("Freight Profit ($) GRATE",),
}
# Columns a row cannot be imported without.
NP_WINS_REQUIRED = (
    "HAWB",
    "MAWB",
    "Airline",
    "Date",
    "Export / Import",
    "Freight Term",
    "SHIPPER",
    "CONSIGNEE",
    "Origin / Destination",
    "Chargeable Weight (Kg)",
    "Freight Revenue ($)",
    "Air Haul Cost (USD)",
)
# Present in some years, absent in others (e.g. 2024 has no Mode/Company Name/Origin
# charges/A.E) — a missing one warns once and reads as blank for every row, not a 422.
NP_WINS_OPTIONAL = tuple(c for c in NP_WINS_ALIASES if c not in NP_WINS_REQUIRED)

INQUIRIES_ALIASES: dict[str, tuple[str, ...]] = {
    "Date": ("Date",),
    "Shipment mode": ("Shipment mode",),
    "SHIPPER": ("SHIPPER",),
    "CONSIGNEE": ("CONSIGNEE",),
    "Locally / Nominated": ("Locally / Nominated", "Locally Won / Nominated"),
    "Chargeable Weight (Kg)": ("Chargeable Weight (Kg)",),
    "Volume (Pcs)": ("Volume (Pcs)", "Volume (Piece)"),
    "Freight Term": ("Freight Term",),
    "Destination /Origin": ("Destination /Origin",),
    "Status": ("Status",),
    "Offered Price (USD)": ("Offered Price (USD)",),
    "Service": ("Service",),
    "Remarks": ("Remarks",),
    "AE": ("AE", "A.E"),
}
INQUIRIES_REQUIRED = (
    "Date",
    "Shipment mode",
    "SHIPPER",
    "CONSIGNEE",
    "Status",
)
INQUIRIES_OPTIONAL = tuple(c for c in INQUIRIES_ALIASES if c not in INQUIRIES_REQUIRED)

# Fields on Hawb that an upsert of an existing legacy row is allowed to overwrite from the
# workbook (everything staged below except identity/linkage columns — see `_import_np_wins`).
HAWB_UPDATABLE_FIELDS = (
    "booking_date",
    "direction",
    "freight_term",
    "service",
    "won_type",
    "customer_id",
    "shipper_id",
    "consignee_id",
    "destination_airport_id",
    "product_id",
    "ae_id",
    "chargeable_kg",
    "pieces",
    "selling_rate",
    "af",
    "pu",
    "mawb_fee",
)


def _norm_header(value: object) -> object:
    if not isinstance(value, str):
        return value
    return re.sub(r"\s+", " ", value.strip())


def _blank(value: object) -> bool:
    return (
        value is None or (isinstance(value, float) and pd.isna(value)) or str(value).strip() == ""
    )


def _text(value: object) -> str | None:
    if _blank(value):
        return None
    return str(value).strip()


def _as_decimal(value: object) -> Decimal | None:
    if _blank(value):
        return None
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


@dataclass
class ImportError_:
    sheet: str
    row: int
    code: str
    message: str


@dataclass
class ImportWarning_:
    sheet: str
    row: int
    code: str
    message: str


@dataclass
class ImportFix:
    sheet: str
    row: int
    field: str
    from_: str
    to: str


@dataclass
class ImportChange:
    """One field a re-import overwrote on an existing legacy HAWB (decision: "Excel wins, report
    changes" — handover.md 2026-10-04)."""

    hawb_no: str
    field: str
    from_: str
    to: str


@dataclass
class ImportReport:
    dry_run: bool
    detected_year: int | None = None
    counts: dict[str, int] = field(
        default_factory=lambda: {
            "hawbs_created": 0,
            "hawbs_updated": 0,
            "hawbs_skipped_in_app": 0,
            "mawbs_created": 0,
            "hawbs_skipped_existing": 0,
            "rows_skipped_blank": 0,
            "inquiries_created": 0,
            "inquiries_skipped_existing": 0,
            "inquiries_skipped_other_year": 0,
            "targets_upserted": 0,
            "customers_created": 0,
            "parties_created": 0,
            "airports_created": 0,
            "products_created": 0,
            "aes_created": 0,
            "issues_recorded": 0,
        }
    )
    checks: dict[str, str] = field(default_factory=dict)
    errors: list[ImportError_] = field(default_factory=list)
    warnings: list[ImportWarning_] = field(default_factory=list)
    fixes: list[ImportFix] = field(default_factory=list)
    changes: list[ImportChange] = field(default_factory=list)


class _Lookups:
    """Find-or-create caches for the masters touched by the import, scoped to one run."""

    def __init__(self, db: Session, report: ImportReport):
        self.db = db
        self.report = report
        self.customers: dict[str, Customer] = {
            c.name.lower(): c for c in db.scalars(select(Customer))
        }
        self.parties: dict[str, Party] = {p.name.lower(): p for p in db.scalars(select(Party))}
        self.products: dict[str, Product] = {p.name.upper(): p for p in db.scalars(select(Product))}
        # `code` is CHAR(3): a 2-letter code comes back space-padded ("ES "), so key it trimmed.
        self.airports: dict[str, Airport] = {a.code.strip(): a for a in db.scalars(select(Airport))}
        self.aes: dict[str, AccountExecutive] = {
            a.initials.upper(): a for a in db.scalars(select(AccountExecutive))
        }
        self.airlines_by_prefix: dict[str, Airline] = {
            a.awb_prefix: a for a in db.scalars(select(Airline))
        }

    def customer(self, name: str) -> Customer:
        key = name.lower()
        if key not in self.customers:
            c = Customer(name=name)
            self.db.add(c)
            self.db.flush()
            self.customers[key] = c
            self.report.counts["customers_created"] += 1
        return self.customers[key]

    def party(self, name: str) -> Party:
        key = name.lower()
        if key not in self.parties:
            p = Party(name=name)
            self.db.add(p)
            self.db.flush()
            self.parties[key] = p
            self.report.counts["parties_created"] += 1
        return self.parties[key]

    def product(self, raw: str) -> Product:
        name = raw.strip().upper()
        name = PRODUCT_FIXES.get(name, name)
        if name not in self.products:
            p = Product(name=name)
            self.db.add(p)
            self.db.flush()
            self.products[name] = p
            self.report.counts["products_created"] += 1
        return self.products[name]

    def airport(self, raw: str, sheet: str, row: int) -> Airport:
        cleaned = raw.strip().replace(".", "/")
        code = cleaned[:3].upper()
        country = cleaned[4:6].upper() if len(cleaned) >= 6 and cleaned[3] == "/" else None
        if code not in self.airports:
            a = Airport(code=code, country_code=country)
            self.db.add(a)
            self.db.flush()
            self.airports[code] = a
            self.report.counts["airports_created"] += 1
            self.report.warnings.append(
                ImportWarning_(sheet, row, "AIRPORT_CREATED", f"Created airport {code}")
            )
        return self.airports[code]

    def ae(self, raw: str) -> AccountExecutive:
        initials = raw.lstrip("`").strip().upper()
        if initials not in self.aes:
            a = AccountExecutive(initials=initials)
            self.db.add(a)
            self.db.flush()
            self.aes[initials] = a
            self.report.counts["aes_created"] += 1
        return self.aes[initials]


def _find_header_row(raw: pd.DataFrame, required_any: tuple[str, ...], max_scan: int = 5) -> int:
    """Scan the first `max_scan` rows for the one containing every name in `required_any`
    (after whitespace-normalising + case-folding each cell) — covers the 2025 workbook, whose
    NP WINS/Inquiries header sits in row 2, not row 1."""
    wanted = {w.lower() for w in required_any}
    for i in range(min(max_scan, len(raw))):
        cells = {str(_norm_header(c)).lower() for c in raw.iloc[i] if not _blank(c)}
        if wanted <= cells:
            return i
    raise AppError(
        422,
        "IMPORT_FILE_INVALID",
        f"Could not find a header row containing {', '.join(required_any)}",
    )


def _resolve_columns(df: pd.DataFrame, aliases: dict[str, tuple[str, ...]]) -> dict[str, str]:
    """Map canonical name -> the actual column label present in `df`, matching case-insensitively
    against each alias. Returns only canonical names that were found."""
    by_lower = {str(c).lower(): c for c in df.columns}
    resolved: dict[str, str] = {}
    for canonical, spellings in aliases.items():
        for spelling in spellings:
            actual = by_lower.get(spelling.lower())
            if actual is not None:
                resolved[canonical] = actual
                break
    return resolved


def _load_sheets(content: bytes) -> dict[str, pd.DataFrame]:
    try:
        wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        sheet_names = set(wb.sheetnames)
        wb.close()
    except Exception as error:
        raise AppError(422, "IMPORT_FILE_INVALID", "Could not read the uploaded file") from error

    missing = [s for s in REQUIRED_SHEETS if s not in sheet_names]
    if missing:
        raise AppError(
            422, "IMPORT_FILE_INVALID", f"Workbook is missing sheet(s): {', '.join(missing)}"
        )

    sheets: dict[str, pd.DataFrame] = {}
    for name, anchor in ((SHEET_NP_WINS, ("Date", "HAWB")), (SHEET_INQUIRIES, ("Date", "Status"))):
        raw = pd.read_excel(io.BytesIO(content), sheet_name=name, header=None, engine="openpyxl")
        header_row = _find_header_row(raw, anchor)
        df = raw.iloc[header_row + 1 :].reset_index(drop=True)
        df.columns = [_norm_header(c) for c in raw.iloc[header_row]]
        sheets[name] = df
    sheets[SHEET_PERFORMANCE] = pd.read_excel(
        io.BytesIO(content), sheet_name=SHEET_PERFORMANCE, header=None, engine="openpyxl"
    )
    return sheets


def _check_columns(resolved: dict[str, str], required: tuple[str, ...], sheet: str) -> None:
    missing = [c for c in required if c not in resolved]
    if missing:
        raise AppError(
            422,
            "IMPORT_FILE_INVALID",
            f"Sheet '{sheet}' is missing column(s): {', '.join(missing)}",
        )


def _warn_optional_absent(
    resolved: dict[str, str], optional: tuple[str, ...], sheet: str, report: ImportReport
) -> None:
    for name in optional:
        if name not in resolved:
            report.warnings.append(
                ImportWarning_(
                    sheet, 0, "COLUMN_ABSENT", f"Column '{name}' not present, treated as blank"
                )
            )


def _normalise_hawb_no(raw: object) -> str:
    if isinstance(raw, float) and raw.is_integer():
        return str(int(raw)).strip().upper()
    return str(raw).strip().upper()


def _normalise_mawb_no(raw: object) -> tuple[str, bool]:
    original = str(raw).strip()
    digits = re.sub(r"[\s-]", "", original)
    if re.fullmatch(r"\d{11}", digits):  # `160 1000 0023` -> `160-10000023`
        fixed = f"{digits[:3]}-{digits[3:]}"
    else:
        fixed = re.sub(r"\s+", "-", original)
        fixed = re.sub(r"-{2,}", "-", fixed)
    return fixed, fixed != original


def _detect_year(
    performance_df: pd.DataFrame, np_wins_df: pd.DataFrame, date_col: str
) -> int | None:
    """Prefer the 'Country Target VS Performance-YYYY' title cell; fall back to the modal year
    of the NP WINS Date column."""
    for value in performance_df.iloc[:5].to_numpy().flatten():
        if isinstance(value, str) and "Performance-" in value:
            match = re.search(r"Performance-(\d{4})", value)
            if match:
                return int(match.group(1))
    years = [
        pd.Timestamp(v).year
        for v in np_wins_df[date_col]
        if not _blank(v) and hasattr(pd.Timestamp(v), "year")
    ]
    if not years:
        return None
    return Counter(years).most_common(1)[0][0]


def _import_np_wins(
    db: Session,
    df: pd.DataFrame,
    lookups: _Lookups,
    report: ImportReport,
    origin_airport_id: int,
    detected_year: int | None,
) -> None:
    cols = _resolve_columns(df, NP_WINS_ALIASES)
    _check_columns(cols, NP_WINS_REQUIRED, SHEET_NP_WINS)
    _warn_optional_absent(cols, NP_WINS_OPTIONAL, SHEET_NP_WINS, report)

    def g(row: pd.Series, canonical: str) -> object:
        actual = cols.get(canonical)
        return row[actual] if actual is not None else None

    # Hawb.mawb_id is NOT NULL, but new MAWB rows are only known once every HAWB has been
    # scanned (one mawbs row per distinct mawb_no, cost = sum of its HAWBs' mawb_fee) — so new
    # rows are staged here and only turned into Hawb ORM objects per MAWB group, below. Updates
    # to an existing MAWB/HAWB are applied immediately since they don't need this grouping.
    mawb_rows: dict[str, list[dict]] = {}
    mawb_costs: dict[str, Decimal] = {}
    seen_hawbs: set[str] = set()
    touched_mawbs: set[str] = set()

    for i, row in df.iterrows():
        excel_row = i + 2
        if _blank(g(row, "HAWB")):
            report.counts["rows_skipped_blank"] += 1
            continue

        hawb_no = _normalise_hawb_no(g(row, "HAWB"))
        if not HAWB_PATTERN.match(hawb_no):
            report.errors.append(
                ImportError_(
                    SHEET_NP_WINS, excel_row, "HAWB_INVALID", f"Invalid HAWB no. '{hawb_no}'"
                )
            )
            continue
        if hawb_no in seen_hawbs:
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS,
                    excel_row,
                    "DUPLICATE_HAWB_IN_FILE",
                    f"HAWB {hawb_no} appears more than once in this file, later rows skipped",
                )
            )
            continue
        seen_hawbs.add(hawb_no)

        mawb_no, fixed = _normalise_mawb_no(g(row, "MAWB"))
        if not MAWB_PATTERN.match(mawb_no):
            short = _mawb_short_segment(mawb_no)
            detail = " (second segment has 7 digits, not the required 8)" if short else ""
            report.errors.append(
                ImportError_(
                    SHEET_NP_WINS,
                    excel_row,
                    "MAWB_INVALID",
                    f"Invalid MAWB no. '{mawb_no}'{detail}",
                )
            )
            continue
        if fixed:
            report.fixes.append(
                ImportFix(SHEET_NP_WINS, excel_row, "mawb_no", str(g(row, "MAWB")).strip(), mawb_no)
            )

        airline = lookups.airlines_by_prefix.get(mawb_no[:3])
        if airline is None:
            known = _known_airline_under_other_prefix(
                mawb_no[:3], _text(g(row, "Airline")) or "", lookups
            )
            detail = (
                f" (sheet says {known.iata_code.upper()}, already seeded under prefix "
                f"{known.awb_prefix})"
                if known is not None
                else ""
            )
            report.errors.append(
                ImportError_(
                    SHEET_NP_WINS,
                    excel_row,
                    "MAWB_PREFIX_UNKNOWN",
                    f"Unknown AWB prefix {mawb_no[:3]}{detail}",
                )
            )
            continue
        sheet_airline = _text(g(row, "Airline"))
        if sheet_airline and sheet_airline.strip().upper() != airline.iata_code.upper():
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS,
                    excel_row,
                    "AIRLINE_MISMATCH",
                    f"Sheet says {sheet_airline}, prefix says {airline.iata_code} (prefix wins)",
                )
            )

        chargeable_kg = _as_decimal(g(row, "Chargeable Weight (Kg)"))
        if chargeable_kg is None or chargeable_kg <= 0:
            report.errors.append(
                ImportError_(
                    SHEET_NP_WINS, excel_row, "VALIDATION_ERROR", "Chargeable weight must be > 0"
                )
            )
            continue

        booking_date = pd.Timestamp(g(row, "Date")).date()
        direction = (
            "IMPORT" if str(g(row, "Export / Import")).strip().lower().startswith("i") else "EXPORT"
        )
        freight_term = (_text(g(row, "Freight Term")) or "PP").upper()
        mode_raw = _text(g(row, "Mode"))
        mode = mode_raw.upper() if mode_raw else None
        won_type = (
            "NOMINATED" if "nominat" in str(g(row, "Locally Won / Nominated")).lower() else "LOCAL"
        )

        company_name = _text(g(row, "Company Name"))
        shipper_name = _text(g(row, "SHIPPER"))
        if not company_name or company_name == "0":
            company_name = shipper_name
        customer = lookups.customer(company_name) if company_name else None
        if customer is None:
            report.errors.append(
                ImportError_(
                    SHEET_NP_WINS, excel_row, "VALIDATION_ERROR", "No customer or shipper name"
                )
            )
            continue
        shipper = lookups.party(shipper_name) if shipper_name else None
        consignee_name = _text(g(row, "CONSIGNEE"))
        consignee = lookups.party(consignee_name) if consignee_name else None

        dest_raw = _text(g(row, "Origin / Destination"))
        if not dest_raw:
            report.errors.append(
                ImportError_(SHEET_NP_WINS, excel_row, "VALIDATION_ERROR", "Missing destination")
            )
            continue
        destination = lookups.airport(dest_raw, SHEET_NP_WINS, excel_row)

        product_raw = _text(g(row, "Product"))
        product = lookups.product(product_raw) if product_raw else None
        ae_raw = _text(g(row, "A.E"))
        ae = lookups.ae(ae_raw) if ae_raw else None

        pieces_val = g(row, "Volume (Piece)")
        pieces = int(pieces_val) if not _blank(pieces_val) else 0
        selling_rate = _as_decimal(g(row, "Selling rate"))

        af = _as_decimal(g(row, "Freight Revenue ($)"))
        if af is None:
            af = ZERO
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS, excel_row, "BLANK_AMOUNT", "Blank Freight Revenue, used 0.00"
                )
            )
        pu = _as_decimal(g(row, "Origin charges")) or ZERO
        mawb_fee = _as_decimal(g(row, "Air Haul Cost (USD)"))
        if mawb_fee is None:
            mawb_fee = ZERO
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS, excel_row, "BLANK_AMOUNT", "Blank Air Haul Cost, used 0.00"
                )
            )

        staged = {
            "hawb_no": hawb_no,
            "booking_date": booking_date,
            "direction": direction,
            "freight_term": freight_term,
            "service": mode,
            "won_type": won_type,
            "customer_id": customer.id,
            "shipper_id": shipper.id if shipper else None,
            "consignee_id": consignee.id if consignee else None,
            "destination_airport_id": destination.id,
            "product_id": product.id if product else None,
            "ae_id": ae.id if ae else None,
            "chargeable_kg": chargeable_kg,
            "pieces": pieces,
            "selling_rate": selling_rate,
            "af": af,
            "fuel": ZERO,
            "pu": pu,
            "tc": ZERO,
            "c16": ZERO,
            "c79": ZERO,
            "c90": ZERO,
            "mawb_fee": mawb_fee,
            "mawb_fee_overridden": True,
            "origin_charge": ZERO,
            "hawb_fee": ZERO,
            "freight_revenue": ZERO,
            "profit": ZERO,
            "is_legacy": True,
            "_expected_profit": _as_decimal(g(row, "Freight Profit ($) GRATE")),
            "_excel_row": excel_row,
        }

        existing = db.get(Hawb, hawb_no)
        if existing is None:
            mawb_rows.setdefault(mawb_no, []).append(staged)
            mawb_costs[mawb_no] = mawb_costs.get(mawb_no, ZERO) + mawb_fee
            report.counts["hawbs_created"] += 1
            continue

        if not existing.is_legacy:
            report.counts["hawbs_skipped_in_app"] += 1
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS,
                    excel_row,
                    "HAWB_EDITED_IN_APP",
                    f"HAWB {hawb_no} was created/edited in the app, left untouched",
                )
            )
            continue

        # Legacy row, already in the DB: Excel wins on a re-import, but every changed field is
        # reported (decision: "Excel wins, report changes" — handover.md 2026-10-04).
        if existing.mawb.mawb_no != mawb_no:
            report.warnings.append(
                ImportWarning_(
                    SHEET_NP_WINS,
                    excel_row,
                    "MAWB_REASSIGN_SKIPPED",
                    f"HAWB {hawb_no} now under MAWB {mawb_no} in the sheet, "
                    f"was {existing.mawb.mawb_no}; MAWB left unchanged",
                )
            )
        # The sheet's revenue is Air Freight + Fuel. A row whose Fuel was entered (or loaded,
        # Q55) keeps it: Air Freight takes the rest, so freight revenue is never counted twice.
        if existing.fuel > 0 and staged["af"] >= existing.fuel:
            staged["af"] = air_freight_excluding_fuel(staged["af"], existing.fuel)
        for fname in HAWB_UPDATABLE_FIELDS:
            old = getattr(existing, fname)
            new = staged[fname]
            if old != new:
                report.changes.append(ImportChange(hawb_no, fname, str(old), str(new)))
                setattr(existing, fname, new)
        report.counts["hawbs_updated"] += 1
        touched_mawbs.add(existing.mawb.mawb_no)

    profit_total = ZERO
    grate_total = ZERO
    for mawb_no, staged_rows in mawb_rows.items():
        mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == mawb_no))
        if mawb is None:
            mawb = Mawb(
                mawb_no=mawb_no,
                airline_id=lookups.airlines_by_prefix[mawb_no[:3]].id,
                origin_airport_id=origin_airport_id,
                total_cost=ZERO,
            )
            db.add(mawb)
            db.flush()
            report.counts["mawbs_created"] += 1

        # The sheet's "Date" is the flight date (developer, 2026-12-29). Keep a typed one.
        if mawb.flight_date is None:
            mawb.flight_date = min(s["booking_date"] for s in staged_rows)

        hawbs = []
        for staged in staged_rows:
            expected_profit = staged.pop("_expected_profit")
            excel_row = staged.pop("_excel_row")
            hawb = Hawb(**staged, mawb_id=mawb.id)
            db.add(hawb)
            hawbs.append((hawb, expected_profit, excel_row))
        db.flush()

        # total_cost is recomputed from every HAWB actually attached to the MAWB (not just this
        # file's rows), so re-importing a file that adds a HAWB to an already-existing MAWB
        # doesn't double count the earlier HAWBs' fees.
        mawb.total_cost = sum(
            (h.mawb_fee for h in db.scalars(select(Hawb).where(Hawb.mawb_id == mawb.id))), ZERO
        )
        db.flush()
        touched_mawbs.add(mawb_no)

        recalculate_mawb(db, mawb)
        db.flush()
        for hawb, expected_profit, excel_row in hawbs:
            profit_total += hawb.profit
            if expected_profit is not None:
                grate_total += expected_profit
                if abs(hawb.profit - expected_profit) > Decimal("0.01"):
                    report.warnings.append(
                        ImportWarning_(
                            SHEET_NP_WINS,
                            excel_row,
                            "PROFIT_MISMATCH",
                            f"HAWB {hawb.hawb_no}: imported profit {hawb.profit} "
                            f"!= sheet {expected_profit}",
                        )
                    )

    for mawb_no in touched_mawbs - set(mawb_rows):
        mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == mawb_no))
        if mawb is not None:
            recalculate_mawb(db, mawb)
            db.flush()

    report.checks["sheet_grate_total"] = f"{grate_total:.2f}"
    report.checks["imported_profit_total"] = f"{profit_total:.2f}"


def _inquiry_fingerprint(
    inquiry_date: date,
    shipper_text: str | None,
    consignee_text: str | None,
    chargeable_kg: Decimal | None,
    destination_airport_id: int | None,
) -> tuple:
    return (
        inquiry_date,
        (shipper_text or "").lower(),
        (consignee_text or "").lower(),
        chargeable_kg,
        destination_airport_id,
    )


def _import_inquiries(
    db: Session,
    df: pd.DataFrame,
    lookups: _Lookups,
    report: ImportReport,
    detected_year: int | None,
) -> None:
    cols = _resolve_columns(df, INQUIRIES_ALIASES)
    _check_columns(cols, INQUIRIES_REQUIRED, SHEET_INQUIRIES)
    _warn_optional_absent(cols, INQUIRIES_OPTIONAL, SHEET_INQUIRIES, report)

    def g(row: pd.Series, canonical: str) -> object:
        actual = cols.get(canonical)
        return row[actual] if actual is not None else None

    existing_fingerprints: set[tuple] = set()
    for inq in db.scalars(select(Inquiry)):
        existing_fingerprints.add(
            _inquiry_fingerprint(
                inq.inquiry_date,
                inq.shipper_text,
                inq.consignee_text,
                inq.chargeable_kg,
                inq.destination_airport_id,
            )
        )

    for i, row in df.iterrows():
        excel_row = i + 2
        date_raw = g(row, "Date")
        if _blank(date_raw):
            report.counts["rows_skipped_blank"] += 1
            continue
        inquiry_date = pd.Timestamp(date_raw).date()

        if detected_year is not None and inquiry_date.year != detected_year:
            report.counts["inquiries_skipped_other_year"] += 1
            continue

        direction = (
            "IMPORT" if str(g(row, "Shipment mode")).strip().lower().startswith("i") else "EXPORT"
        )
        shipper_text = _text(g(row, "SHIPPER"))
        consignee_text = _text(g(row, "CONSIGNEE"))
        won_type = (
            "NOMINATED" if "nominat" in str(g(row, "Locally / Nominated")).lower() else "LOCAL"
        )
        chargeable_kg = _as_decimal(g(row, "Chargeable Weight (Kg)"))
        if chargeable_kg is not None and chargeable_kg <= 0:
            chargeable_kg = None
        pieces_val = g(row, "Volume (Pcs)")
        pieces = int(pieces_val) if not _blank(pieces_val) else None
        freight_term_raw = _text(g(row, "Freight Term"))
        freight_term = freight_term_raw.upper() if freight_term_raw else None
        dest_raw = _text(g(row, "Destination /Origin"))
        destination = lookups.airport(dest_raw, SHEET_INQUIRIES, excel_row) if dest_raw else None
        offered_rate = _as_decimal(g(row, "Offered Price (USD)"))
        service_raw = _text(g(row, "Service"))
        service = service_raw.upper() if service_raw else None
        remarks = _text(g(row, "Remarks"))
        ae_raw = _text(g(row, "AE"))
        ae = lookups.ae(ae_raw) if ae_raw else None

        fingerprint = _inquiry_fingerprint(
            inquiry_date,
            shipper_text,
            consignee_text,
            chargeable_kg,
            destination.id if destination else None,
        )
        if fingerprint in existing_fingerprints:
            report.counts["inquiries_skipped_existing"] += 1
            continue
        existing_fingerprints.add(fingerprint)

        db.add(
            Inquiry(
                inquiry_date=inquiry_date,
                direction=direction,
                ae_id=ae.id if ae else None,
                customer_id=None,
                shipper_text=shipper_text,
                consignee_text=consignee_text,
                destination_airport_id=destination.id if destination else None,
                chargeable_kg=chargeable_kg,
                pieces=pieces,
                freight_term=freight_term,
                service=service,
                won_type=won_type,
                offered_rate=offered_rate,
                status="PIPELINE",
                remarks=remarks,
            )
        )
        report.counts["inquiries_created"] += 1
    db.flush()


def _import_targets(db: Session, df: pd.DataFrame, report: ImportReport) -> None:
    header_row = None
    header_col = None
    for i in range(min(10, len(df))):
        for j in range(min(3, df.shape[1])):
            if _norm_header(df.iat[i, j]) == "Month":
                header_row, header_col = i, j
                break
        if header_row is not None:
            break
    if header_row is None:
        raise AppError(
            422, "IMPORT_FILE_INVALID", "Could not find the 'Month' header in Performance"
        )

    month_col, grate_col, weight_col = header_col, header_col + 1, header_col + 2
    for i in range(header_row + 1, len(df)):
        cell = df.iat[i, month_col]
        if _norm_header(cell) == "Total":
            break
        if _blank(cell):
            continue
        month_date: date = pd.Timestamp(cell).date().replace(day=1)
        grate = _as_decimal(df.iat[i, grate_col]) or ZERO
        weight = _as_decimal(df.iat[i, weight_col]) or ZERO
        existing = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == month_date))
        if existing:
            existing.grate_target = grate
            existing.weight_target_kg = weight
        else:
            db.add(MonthlyTarget(month=month_date, grate_target=grate, weight_target_kg=weight))
        report.counts["targets_upserted"] += 1
    db.flush()


def _jsonable(value: object) -> object:
    if _blank(value):
        return None
    if isinstance(value, date):
        return value.isoformat()
    return value.item() if hasattr(value, "item") else value


def _mawb_short_segment(mawb_no: str) -> re.Match | None:
    """Matches when the MAWB looks like it's missing a leading zero: a valid 3-digit prefix but
    only 7 digits after the dash instead of the required 8. Shared by the error message itself
    and the parked-issue remark, so the two never say something different about the same row."""
    return re.match(r"^(\d{3})-(\d{7})$", mawb_no)


def _known_airline_under_other_prefix(
    prefix: str, sheet_airline: str, lookups: "_Lookups"
) -> object | None:
    """The sheet's own Airline cell matches an already-seeded airline, just under a different
    prefix than the one on this row's MAWB — i.e. the same airline, not a genuinely unknown one."""
    code_upper = sheet_airline.strip().upper() if sheet_airline else ""
    if not code_upper:
        return None
    for airline in lookups.airlines_by_prefix.values():
        if airline.iata_code.upper() == code_upper and airline.awb_prefix != prefix:
            return airline
    return None


def _issue_remarks(
    code: str, mawb_raw: object, sheet_airline: str, lookups: "_Lookups"
) -> str | None:
    """A computed hint toward the fix, shown next to the parked row (07 §8) — never a guessed
    MAWB itself, just where to look on the paper AWB. `None` when nothing useful can be said."""
    mawb_no, _ = _normalise_mawb_no(mawb_raw)
    if code == "MAWB_PREFIX_UNKNOWN":
        airline = _known_airline_under_other_prefix(mawb_no[:3], sheet_airline, lookups)
        if airline is not None:
            return (
                f"Prefix {mawb_no[:3]} isn't seeded, but the sheet's own Airline column "
                f"says {airline.iata_code.upper()}, already seeded under prefix "
                f"{airline.awb_prefix} — likely the same airline on a second prefix; verify "
                "against the paper AWB."
            )
        return None
    if code == "MAWB_INVALID":
        m = _mawb_short_segment(mawb_no)
        if m:
            return (
                f"Second segment has 7 digits ({m.group(2)}), not the required 8 — check for a "
                f"dropped leading zero on the paper AWB (e.g. {m.group(1)}-0{m.group(2)})."
            )
        return None
    return None


def _record_issues(
    db: Session, df: pd.DataFrame, report: ImportReport, source_file: str, lookups: "_Lookups"
) -> None:
    """Park every NP WINS row error as an open `import_issues` row (07 section 8). `df` is the
    staging frame, so `excel_row - 2` is the row's index in it (same arithmetic as
    `_import_np_wins`)."""
    open_rows = {
        i.excel_row
        for i in db.scalars(
            select(ImportIssue).where(
                ImportIssue.source_file == source_file, ImportIssue.resolved_at.is_(None)
            )
        )
    }
    cols = _resolve_columns(df, NP_WINS_ALIASES)
    for err in report.errors:
        if err.sheet != SHEET_NP_WINS or err.row in open_rows:
            continue
        row = df.iloc[err.row - 2]
        hawb = _text(row[cols["HAWB"]])
        db.add(
            ImportIssue(
                source_file=source_file,
                sheet=err.sheet,
                excel_row=err.row,
                code=err.code,
                message=err.message,
                hawb_no=_normalise_hawb_no(hawb)[:20] if hawb else None,
                raw={str(k): _jsonable(v) for k, v in row.items() if not _blank(k)},
                remarks=_issue_remarks(
                    err.code, row[cols["MAWB"]], _text(row[cols["Airline"]]) or "", lookups
                ),
            )
        )
        report.counts["issues_recorded"] += 1


def retry_issue(db: Session, issue: ImportIssue, mawb_no: str) -> ImportReport:
    """Re-run one parked row through the normal NP WINS path with a corrected MAWB number."""
    report = ImportReport(dry_run=False)
    origin_code = get_setting(db, "origin_airport_code")
    origin = db.scalar(select(Airport).where(Airport.code == origin_code))
    df = pd.DataFrame([issue.raw])
    df[_resolve_columns(df, NP_WINS_ALIASES)["MAWB"]] = mawb_no
    try:
        _import_np_wins(db, df, _Lookups(db, report), report, origin.id, None)
    except Exception:
        db.rollback()
        raise
    if report.errors:
        db.rollback()
        raise AppError(422, "VALIDATION_ERROR", report.errors[0].message, "mawb_no")
    issue.resolved_at = func.now()
    db.commit()
    return report


def import_workbook(
    db: Session,
    content: bytes,
    dry_run: bool,
    import_inquiries: bool = True,
    skip_errors: bool = False,
    source_file: str = "workbook.xlsx",
) -> ImportReport:
    report = ImportReport(dry_run=dry_run)
    sheets = _load_sheets(content)

    origin_code = get_setting(db, "origin_airport_code")
    origin = db.scalar(select(Airport).where(Airport.code == origin_code))
    if origin is None:
        raise AppError(422, "IMPORT_FILE_INVALID", f"Origin airport {origin_code} is not seeded")

    np_wins_cols = _resolve_columns(sheets[SHEET_NP_WINS], NP_WINS_ALIASES)
    date_col = np_wins_cols.get("Date", "Date")
    report.detected_year = _detect_year(sheets[SHEET_PERFORMANCE], sheets[SHEET_NP_WINS], date_col)

    # A dry run, and a commit attempt that produced errors, both execute fully and then roll
    # back (07-excel-import.md §5: "A dry run executes everything inside a transaction and
    # rolls it back... A commit is refused if the same file produces any errors").
    try:
        lookups = _Lookups(db, report)
        _import_np_wins(db, sheets[SHEET_NP_WINS], lookups, report, origin.id, report.detected_year)
        if import_inquiries:
            _import_inquiries(db, sheets[SHEET_INQUIRIES], lookups, report, report.detected_year)
        _import_targets(db, sheets[SHEET_PERFORMANCE], report)
    except Exception:
        db.rollback()
        raise

    if dry_run or (report.errors and not skip_errors):
        db.rollback()
    else:
        if report.errors:
            _record_issues(db, sheets[SHEET_NP_WINS], report, source_file, lookups)
        db.commit()

    return report
