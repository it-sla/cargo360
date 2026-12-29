"""All aggregation happens in SQL here (06-reports-and-insights.md §1-3, §5), never in
Python loops over HAWBs. Money/percent fields are formatted as strings (CLAUDE.md R3)."""

from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import Select, and_, case, func, or_, select, true
from sqlalchemy.orm import Session, aliased

from app.errors import AppError
from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Customer,
    Hawb,
    Inquiry,
    Mawb,
    MonthlyTarget,
    Product,
)
from app.services.calc import round2
from app.services.hawb_service import today_local

ZERO = Decimal("0.00")
UNKNOWN = "UNKNOWN"
# ADR-044: reports count PP/IFC only, like the workbook's Performance sheet. FC (collect) shows
# only when the `freight_term=FC` filter asks for it.
EXCLUDED_FREIGHT_TERM = "FC"

# Chargeable-kg bands (ADR-055): [low, high) so decimals never fall between or into two.
WEIGHT_BANDS = (
    ("lt70", "Below 70 kg", None, 70),
    ("70_100", "70 to <100 kg", 70, 100),
    ("100_150", "100 to <150 kg", 100, 150),
    ("150_200", "150 to <200 kg", 150, 200),
    ("200_300", "200 to <300 kg", 200, 300),
    ("300_500", "300 to <500 kg", 300, 500),
    ("500_1000", "500 to <1,000 kg", 500, 1000),
    ("1000_plus", "1,000+ kg", 1000, None),
)


def _in_band(low: int | None, high: int | None):
    parts = []
    if low is not None:
        parts.append(Hawb.chargeable_kg >= low)
    if high is not None:
        parts.append(Hawb.chargeable_kg < high)
    return and_(*parts)


def _weight_condition(value: str):
    bands = {key: (low, high) for key, _, low, high in WEIGHT_BANDS}
    keys = [k.strip() for k in value.split(",") if k.strip()]
    if not keys or any(k not in bands for k in keys):
        raise AppError(422, "VALIDATION_ERROR", "Unknown weight range", "weight_range")
    return or_(*(_in_band(*bands[k]) for k in keys))


@dataclass
class ReportFilters:
    date_from: date | None = None
    date_to: date | None = None
    direction: str | None = None
    freight_term: str | None = None
    service: str | None = None
    ae_id: int | None = None
    product_id: int | None = None
    customer_id: int | None = None
    airline_id: int | None = None
    destination_airport_id: int | None = None
    country_code: str | None = None
    include_legacy: bool = True
    weight_range: str | None = None  # comma-separated WEIGHT_BANDS keys
    with_fc: bool = False  # lists (not totals) may show FC rows too
    sort: str = "-profit"
    compare: str = "yoy"  # "yoy" = same period last year (ADR-021), "pop" = previous period

    def resolved(self) -> tuple[date, date]:
        """Default: first day of the current year to today (06 §1)."""
        today = today_local()
        return (self.date_from or today.replace(month=1, day=1), self.date_to or today)


def _dec(value) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(value or 0)


def _money(value: Decimal) -> str:
    return f"{value:.2f}"


def _money_or_none(value: Decimal | None) -> str | None:
    return None if value is None else _money(value)


def _apply(stmt: Select, f: ReportFilters) -> Select:
    """Joins Mawb and the destination Airport (every report needs at least one of their
    columns) and applies every common filter (06 §1)."""
    date_from, date_to = f.resolved()
    stmt = (
        stmt.join(Mawb, Hawb.mawb_id == Mawb.id)
        .join(Airport, Hawb.destination_airport_id == Airport.id)
        .where(Hawb.booking_date >= date_from, Hawb.booking_date <= date_to)
    )
    for value, column in (
        (f.direction, Hawb.direction),
        (f.freight_term, Hawb.freight_term),
        (f.service, Hawb.service),
        (f.ae_id, Hawb.ae_id),
        (f.product_id, Hawb.product_id),
        (f.customer_id, Hawb.customer_id),
        (f.destination_airport_id, Hawb.destination_airport_id),
        (f.airline_id, Mawb.airline_id),
    ):
        if value is not None:
            stmt = stmt.where(column == value)
    if f.freight_term is None and not f.with_fc:
        stmt = stmt.where(Hawb.freight_term != EXCLUDED_FREIGHT_TERM)
    if f.country_code is not None:
        stmt = stmt.where(Airport.country_code == f.country_code.strip().upper())
    if not f.include_legacy:
        stmt = stmt.where(Hawb.is_legacy.is_(False))
    if f.weight_range:
        stmt = stmt.where(_weight_condition(f.weight_range))
    return stmt


def _agg_cols() -> dict:
    return {
        "shipments": func.count(Hawb.hawb_no).label("shipments"),
        "mawbs": func.count(func.distinct(Hawb.mawb_id)).label("mawbs"),
        "chargeable_kg": func.sum(Hawb.chargeable_kg).label("chargeable_kg"),
        "freight_revenue": func.sum(Hawb.freight_revenue).label("freight_revenue"),
        "mawb_fee": func.sum(Hawb.mawb_fee).label("mawb_fee"),
        "origin_charge": func.sum(Hawb.origin_charge).label("origin_charge"),
        "hawb_fee": func.sum(Hawb.hawb_fee).label("hawb_fee"),
        "profit": func.sum(Hawb.profit).label("profit"),
        "our_profit": func.sum(Hawb.our_profit).label("our_profit"),
        "ups_share": func.sum(Hawb.ups_share).label("ups_share"),
        "af": func.sum(Hawb.af).label("af"),
    }


def _sort_expr(sort: str, agg: dict):
    name = sort.lstrip("-")
    col = agg[name]
    return col.desc() if sort.startswith("-") else col.asc()


def _row_to_metric(key: str, label: str, row) -> dict:
    kg = _dec(row.chargeable_kg)
    freight_revenue = _dec(row.freight_revenue)
    mawb_fee = _dec(row.mawb_fee)
    profit = _dec(row.profit)
    af = _dec(row.af)
    margin_pct = round2(profit / freight_revenue * 100) if freight_revenue != 0 else None
    return {
        "key": key,
        "label": label,
        "shipments": row.shipments or 0,
        "mawbs": row.mawbs or 0,
        "chargeable_kg": _money(round2(kg)),
        "freight_revenue": _money(round2(freight_revenue)),
        "mawb_fee": _money(round2(mawb_fee)),
        "origin_charge": _money(round2(_dec(row.origin_charge))),
        "hawb_fee": _money(round2(_dec(row.hawb_fee))),
        "profit": _money(round2(profit)),
        "our_profit": _money(round2(_dec(row.our_profit))),
        "ups_share": _money(round2(_dec(row.ups_share))),
        "margin_pct": _money_or_none(margin_pct),
        "profit_per_kg": _money(round2(profit / kg)) if kg != 0 else "0.00",
        "cost_per_kg": _money(round2(mawb_fee / kg)) if kg != 0 else "0.00",
        "sell_rate_per_kg": _money(round2(af / kg)) if kg != 0 else "0.00",
    }


def _totals_row(db: Session, f: ReportFilters) -> dict:
    agg = _agg_cols()
    row = db.execute(_apply(select(*agg.values()), f)).one()
    return _row_to_metric("TOTAL", "TOTAL", row)


def _same_day_last_year(d: date) -> date:
    """Feb 29 has no same day in a non-leap year before it, so falls back to Feb 28
    (06-reports-and-insights.md §1: KPI comparison is against the same period last year)."""
    try:
        return d.replace(year=d.year - 1)
    except ValueError:
        return d.replace(year=d.year - 1, day=28)


def compare_range(date_from: date, date_to: date, mode: str) -> tuple[date, date]:
    """The period a report is compared against: the same dates one year earlier (`yoy`) or the
    equally long period immediately before `date_from` (`pop`)."""
    if mode == "pop":
        length = (date_to - date_from).days + 1
        prev_to = date_from - timedelta(days=1)
        return prev_to - timedelta(days=length - 1), prev_to
    return _same_day_last_year(date_from), _same_day_last_year(date_to)


def _win_rate(db: Session, condition, date_from: date, date_to: date) -> dict:
    """06 §5: WON / (WON+LOST+PIPELINE) * 100, on inquiry_date, null when there are none.
    Inquiries not yet in the pipeline are counted but stay out of the rate (Q71)."""
    rows = db.execute(
        select(Inquiry.status, func.count())
        .where(condition, Inquiry.inquiry_date >= date_from, Inquiry.inquiry_date <= date_to)
        .group_by(Inquiry.status)
    ).all()
    counts = dict(rows)
    total = sum(counts.values())
    won = counts.get("WON", 0)
    rated = total - counts.get("INQUIRY", 0)
    win_rate_pct = round2(Decimal(won) / Decimal(rated) * 100) if rated else None
    return {"inquiries": total, "won": won, "win_rate_pct": _money_or_none(win_rate_pct)}


def kpis(db: Session, f: ReportFilters) -> dict:
    current = _totals_row(db, f)

    mawb_counts = select(Hawb.mawb_id, func.count().label("n")).group_by(Hawb.mawb_id).subquery()
    is_console = case((mawb_counts.c.n > 1, True), else_=False)
    stmt = (
        _apply(
            select(
                is_console.label("is_console"),
                func.count(func.distinct(Hawb.mawb_id)).label("n"),
            ),
            f,
        )
        .join(mawb_counts, mawb_counts.c.mawb_id == Hawb.mawb_id)
        .group_by(is_console)
    )
    # "consoles"/"singles" count MAWBs (06 §3: "consoles (MAWBs with >1 HAWB)"), not shipments.
    counts = {row.is_console: row.n for row in db.execute(stmt)}

    date_from, date_to = f.resolved()
    prev_from, prev_to = compare_range(date_from, date_to, f.compare)
    previous_period = _totals_row(db, replace(f, date_from=prev_from, date_to=prev_to))

    current["active_customers"] = (
        db.scalar(_apply(select(func.count(func.distinct(Hawb.customer_id))), f)) or 0
    )
    current["win_rate_pct"] = _win_rate(db, true(), date_from, date_to)["win_rate_pct"]
    current["consoles"] = counts.get(True, 0)
    current["singles"] = counts.get(False, 0)
    current["previous_period"] = previous_period
    return current


def by_country(db: Session, f: ReportFilters) -> dict:
    agg = _agg_cols()
    stmt = _apply(select(Airport.country_code, *agg.values()), f).group_by(Airport.country_code)
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    rows = [
        _row_to_metric(r.country_code or UNKNOWN, r.country_code or "Unknown", r)
        for r in db.execute(stmt)
    ]
    return {"rows": rows, "totals": _totals_row(db, f)}


def _destination_label(code: str, city: str | None, country_code: str | None) -> str:
    if city and country_code:
        return f"{code} — {city} ({country_code})"
    return code


def _previous_by(db: Session, f: ReportFilters, rows_fn, key) -> dict:
    """The comparison-period row for each group (ADR-031), keyed like `rows_fn`'s rows."""
    prev_from, prev_to = compare_range(*f.resolved(), f.compare)
    return {key(r): r for r in rows_fn(db, replace(f, date_from=prev_from, date_to=prev_to))}


def _previous_metric(prev_row, key: str, label: str) -> dict | None:
    return None if prev_row is None else _row_to_metric(key, label, prev_row)


def _destination_rows(db: Session, f: ReportFilters):
    agg = _agg_cols()
    stmt = _apply(
        select(Airport.id, Airport.code, Airport.city, Airport.country_code, *agg.values()), f
    ).group_by(Airport.id, Airport.code, Airport.city, Airport.country_code)
    return db.execute(stmt.order_by(_sort_expr(f.sort, agg)))


def by_destination(db: Session, f: ReportFilters) -> dict:
    previous = _previous_by(db, f, _destination_rows, lambda r: r.id)
    rows = []
    for r in _destination_rows(db, f):
        label = _destination_label(r.code, r.city, r.country_code)
        metric = _row_to_metric(r.code, label, r)
        metric["id"] = r.id
        metric["previous_period"] = _previous_metric(previous.get(r.id), r.code, label)
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def by_lane(db: Session, f: ReportFilters) -> dict:
    agg = _agg_cols()
    origin = aliased(Airport)
    stmt = (
        _apply(select(origin.code.label("origin_code"), Airport.code, Airport.id, *agg.values()), f)
        .join(origin, Mawb.origin_airport_id == origin.id)
        .group_by(origin.code, Airport.code, Airport.id)
    )
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    date_from, date_to = f.resolved()
    rows = []
    for r in db.execute(stmt):
        key = f"{r.origin_code}-{r.code}"
        metric = _row_to_metric(key, key, r)
        metric["id"] = r.id  # destination airport, for the shipment drill-down
        win = _win_rate(db, Inquiry.destination_airport_id == r.id, date_from, date_to)
        metric["inquiries"] = win["inquiries"]
        metric["win_rate_pct"] = win["win_rate_pct"]
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def _customer_rows(db: Session, f: ReportFilters):
    agg = _agg_cols()
    last_booking = func.max(Hawb.booking_date).label("last_booking_date")
    stmt = (
        _apply(select(Customer.id, Customer.name, last_booking, *agg.values()), f)
        .join(Customer, Hawb.customer_id == Customer.id)
        .group_by(Customer.id, Customer.name)
    )
    return db.execute(stmt.order_by(_sort_expr(f.sort, agg)))


def by_customer(db: Session, f: ReportFilters) -> dict:
    previous = _previous_by(db, f, _customer_rows, lambda r: r.id)
    rows = []
    for r in _customer_rows(db, f):
        metric = _row_to_metric(str(r.id), r.name, r)
        metric["last_booking_date"] = (
            r.last_booking_date.isoformat() if r.last_booking_date else None
        )
        metric["id"] = r.id
        metric["previous_period"] = _previous_metric(previous.get(r.id), str(r.id), r.name)
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def _shipment_list(
    db: Session,
    f: ReportFilters,
    q: str,
    page: int,
    page_size: int,
    order: str = "desc",
    *where,
) -> dict:
    """Ordered by booking date; `q` matches HAWB no, MAWB no or customer name."""
    stmt = _apply(
        select(Hawb, Airport.code, Mawb.mawb_no, Customer.name.label("customer")), f
    ).outerjoin(Customer, Hawb.customer_id == Customer.id)
    if where:
        stmt = stmt.where(*where)
    if q.strip():
        stmt = stmt.where(
            or_(
                *(
                    c.icontains(q.strip(), autoescape=True)
                    for c in (Hawb.hawb_no, Mawb.mawb_no, Customer.name)
                )
            )
        )
    total = db.scalar(
        select(func.count()).select_from(stmt.with_only_columns(Hawb.hawb_no).subquery())
    )
    by_date = Hawb.booking_date.asc() if order == "asc" else Hawb.booking_date.desc()
    stmt = stmt.order_by(by_date, Hawb.hawb_no)
    rows = db.execute(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return {
        "rows": [
            {
                "hawb_no": h.hawb_no,
                "mawb_no": mawb_no,
                "booking_date": h.booking_date.isoformat(),
                "customer": customer,
                "destination": code,
                "chargeable_kg": _money(round2(h.chargeable_kg)),
                "pieces": h.pieces,
                "service": h.service,
                "freight_term": h.freight_term,
                "freight_revenue": _money(round2(h.freight_revenue)),
                "mawb_fee": _money(round2(h.mawb_fee)),
                "profit": _money(round2(h.profit)),
                "ups_share": _money_or_none(h.ups_share),
                "our_profit": _money_or_none(h.our_profit),
                "margin_pct": _money_or_none(
                    round2(h.profit / h.freight_revenue * 100) if h.freight_revenue else None
                ),
            }
            for h, code, mawb_no, customer in rows
        ],
        "total": total,
    }


def shipments(
    db: Session,
    f: ReportFilters,
    q: str,
    page: int,
    page_size: int,
    order: str,
    origin: str | None,
    shipment_type: str | None,
) -> dict:
    """The shipments behind a lane, weight range or console/single figure."""
    where = []
    if origin:
        where.append(
            Mawb.origin_airport_id.in_(select(Airport.id).where(Airport.code == origin.upper()))
        )
    if shipment_type:
        # same rule as `consoles`: every HAWB on the MAWB counts, filtered or not
        consoles_ = select(Hawb.mawb_id).group_by(Hawb.mawb_id).having(func.count() > 1)
        where.append(
            Hawb.mawb_id.in_(consoles_)
            if shipment_type == "CONSOLE"
            else Hawb.mawb_id.not_in(consoles_)
        )
    return _shipment_list(db, f, q, page, page_size, order, *where)


def airline_shipments(
    db: Session, f: ReportFilters, q: str, page: int, page_size: int, order: str = "desc"
) -> dict:
    """The shipments behind one Airline Analysis row, so FC stays out as it does there."""
    airline = db.get(Airline, f.airline_id)
    if airline is None:
        raise AppError(404, "NOT_FOUND", f"airline {f.airline_id} not found")
    return {
        "airline": {
            "id": airline.id,
            "name": airline.name,
            "iata_code": airline.iata_code,
            "awb_prefix": airline.awb_prefix,
        },
        **_shipment_list(db, f, q, page, page_size, order),
    }


def customer_shipments(
    db: Session, f: ReportFilters, q: str, page: int, page_size: int, order: str = "desc"
) -> dict:
    """One customer's profile header and shipment list (Q70). FC rows are listed (marked by
    their term) although totals leave them out (ADR-044)."""
    customer = db.get(Customer, f.customer_id)
    if customer is None:
        raise AppError(404, "NOT_FOUND", f"customer {f.customer_id} not found")
    first, last = db.execute(
        select(func.min(Hawb.booking_date), func.max(Hawb.booking_date)).where(
            Hawb.customer_id == customer.id
        )
    ).one()
    return {
        "customer": {
            "id": customer.id,
            "name": customer.name,
            "is_active": customer.is_active,
            "first_booking": first.isoformat() if first else None,
            "last_booking": last.isoformat() if last else None,
        },
        **_shipment_list(db, replace(f, with_fc=True), q, page, page_size, order),
    }


def by_airline(db: Session, f: ReportFilters) -> dict:
    agg = _agg_cols()
    stmt = (
        _apply(select(Airline.id, Airline.iata_code, Airline.name, *agg.values()), f)
        .join(Airline, Mawb.airline_id == Airline.id)
        .group_by(Airline.id)
    )
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    totals = _totals_row(db, f)
    total_kg = Decimal(totals["chargeable_kg"])
    rows = []
    for r in db.execute(stmt):
        metric = _row_to_metric(r.iata_code, r.name, r)
        metric["id"] = r.id
        kg = Decimal(metric["chargeable_kg"])
        metric["kg_share_pct"] = _money(round2(kg / total_kg * 100)) if total_kg != 0 else None
        rows.append(metric)
    return {"rows": rows, "totals": totals}


def by_month(db: Session, f: ReportFilters) -> dict:
    agg = _agg_cols()
    month_col = func.date_trunc("month", Hawb.booking_date).label("month")
    stmt = _apply(select(month_col, *agg.values()), f).group_by(month_col)
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    rows = []
    for r in db.execute(stmt):
        month_date = r.month.date() if hasattr(r.month, "date") else r.month
        key = month_date.strftime("%Y-%m")
        metric = _row_to_metric(key, key, r)
        target = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == month_date))
        if target:
            metric["grate_target"] = _money(round2(target.grate_target))
            metric["weight_target_kg"] = _money(round2(target.weight_target_kg))
            profit = Decimal(metric["profit"])
            kg = Decimal(metric["chargeable_kg"])
            metric["grate_achievement_pct"] = (
                _money(round2(profit / target.grate_target * 100))
                if target.grate_target != 0
                else None
            )
            metric["weight_achievement_pct"] = (
                _money(round2(kg / target.weight_target_kg * 100))
                if target.weight_target_kg != 0
                else None
            )
        else:
            metric["grate_target"] = None
            metric["weight_target_kg"] = None
            metric["grate_achievement_pct"] = None
            metric["weight_achievement_pct"] = None
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def _ae_rows(db: Session, f: ReportFilters):
    agg = _agg_cols()
    stmt = (
        _apply(select(AccountExecutive.id, AccountExecutive.initials, *agg.values()), f)
        .join(AccountExecutive, Hawb.ae_id == AccountExecutive.id, isouter=True)
        .group_by(AccountExecutive.id, AccountExecutive.initials)
    )
    return db.execute(stmt.order_by(_sort_expr(f.sort, agg)))


def by_ae(db: Session, f: ReportFilters) -> dict:
    previous = _previous_by(db, f, _ae_rows, lambda r: r.id)
    date_from, date_to = f.resolved()
    rows = []
    for r in _ae_rows(db, f):
        key = r.initials or UNKNOWN
        metric = _row_to_metric(key, key, r)
        condition = Inquiry.ae_id == r.id if r.id is not None else Inquiry.ae_id.is_(None)
        win = _win_rate(db, condition, date_from, date_to)
        metric["inquiries"] = win["inquiries"]
        metric["won_inquiries"] = win["won"]
        metric["win_rate_pct"] = win["win_rate_pct"]
        metric["id"] = r.id
        metric["previous_period"] = _previous_metric(previous.get(r.id), key, key)
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def _product_rows(db: Session, f: ReportFilters):
    agg = _agg_cols()
    stmt = (
        _apply(select(Product.id, Product.name, *agg.values()), f)
        .join(Product, Hawb.product_id == Product.id, isouter=True)
        .group_by(Product.id, Product.name)
    )
    return db.execute(stmt.order_by(_sort_expr(f.sort, agg)))


def by_product(db: Session, f: ReportFilters) -> dict:
    previous = _previous_by(db, f, _product_rows, lambda r: r.id)
    rows = []
    for r in _product_rows(db, f):
        key = r.name or UNKNOWN
        metric = _row_to_metric(key, r.name or "Unknown", r)
        metric["id"] = r.id
        metric["previous_period"] = _previous_metric(previous.get(r.id), key, r.name or "Unknown")
        rows.append(metric)
    return {"rows": rows, "totals": _totals_row(db, f)}


def consoles(db: Session, f: ReportFilters) -> dict:
    mawb_counts = select(Hawb.mawb_id, func.count().label("n")).group_by(Hawb.mawb_id).subquery()
    group_key = case((mawb_counts.c.n > 1, "CONSOLE"), else_="SINGLE").label("group_key")
    agg = _agg_cols()
    stmt = (
        _apply(select(group_key, *agg.values()), f)
        .join(mawb_counts, mawb_counts.c.mawb_id == Hawb.mawb_id)
        .group_by(group_key)
    )
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    rows = [_row_to_metric(r.group_key, r.group_key, r) for r in db.execute(stmt)]
    return {"rows": rows, "totals": _totals_row(db, f)}


PIPELINE_STATUS_ORDER = ("INQUIRY", "PIPELINE", "WON", "LOST")


def pipeline(db: Session, f: ReportFilters) -> dict:
    """Inquiries have no `booking_date`/airline/product, so filters map onto their own
    matching columns instead (`date_from`/`date_to` on `inquiry_date`)."""
    date_from, date_to = f.resolved()
    conditions = [Inquiry.inquiry_date >= date_from, Inquiry.inquiry_date <= date_to]
    for value, column in (
        (f.direction, Inquiry.direction),
        (f.freight_term, Inquiry.freight_term),
        (f.service, Inquiry.service),
        (f.ae_id, Inquiry.ae_id),
        (f.customer_id, Inquiry.customer_id),
        (f.destination_airport_id, Inquiry.destination_airport_id),
    ):
        if value is not None:
            conditions.append(column == value)

    rows = db.execute(
        select(
            Inquiry.status,
            func.count().label("count"),
            func.sum(Inquiry.chargeable_kg).label("chargeable_kg"),
        )
        .where(*conditions)
        .group_by(Inquiry.status)
    ).all()
    by_status = {
        r.status: {
            "status": r.status,
            "count": r.count,
            "chargeable_kg": _money(round2(_dec(r.chargeable_kg))),
        }
        for r in rows
    }
    counts = {r.status: r.count for r in rows}
    total = sum(counts.values()) - counts.get("INQUIRY", 0)
    win_rate_pct = round2(Decimal(counts.get("WON", 0)) / Decimal(total) * 100) if total else None
    return {
        "rows": [by_status[s] for s in PIPELINE_STATUS_ORDER if s in by_status],
        "win_rate_pct": _money_or_none(win_rate_pct),
    }


def _by_hawb_column(db: Session, f: ReportFilters, column, label=lambda v: v) -> dict:
    agg = _agg_cols()
    stmt = _apply(select(column.label("group_key"), *agg.values()), f).group_by(column)
    stmt = stmt.order_by(_sort_expr(f.sort, agg))
    rows = [
        _row_to_metric(r.group_key or UNKNOWN, label(r.group_key) or "Unknown", r)
        for r in db.execute(stmt)
    ]
    return {"rows": rows, "totals": _totals_row(db, f)}


def by_service(db: Session, f: ReportFilters) -> dict:
    return _by_hawb_column(db, f, Hawb.service)


def by_freight_term(db: Session, f: ReportFilters) -> dict:
    return _by_hawb_column(db, f, Hawb.freight_term)


def by_won_type(db: Session, f: ReportFilters) -> dict:
    return _by_hawb_column(db, f, Hawb.won_type)


def by_direction(db: Session, f: ReportFilters) -> dict:
    return _by_hawb_column(db, f, Hawb.direction)


def customer_mix(db: Session, f: ReportFilters) -> dict:
    """New vs returning customers per month (new = the customer's first-ever HAWB falls in
    that month, across all dates) plus the share of profit held by the top 5 / top 10."""
    first = (
        select(Hawb.customer_id, func.min(Hawb.booking_date).label("first_date"))
        .group_by(Hawb.customer_id)
        .subquery()
    )
    month_col = func.date_trunc("month", Hawb.booking_date).label("month")
    first_month = func.date_trunc("month", first.c.first_date)
    new_col = func.count(
        func.distinct(case((first_month == month_col, Hawb.customer_id), else_=None))
    )
    stmt = (
        _apply(
            select(
                month_col,
                func.count(func.distinct(Hawb.customer_id)).label("active"),
                new_col.label("new"),
            ),
            f,
        )
        .join(first, first.c.customer_id == Hawb.customer_id)
        .group_by(month_col)
        .order_by(month_col)
    )
    months = []
    for r in db.execute(stmt):
        month_date = r.month.date() if hasattr(r.month, "date") else r.month
        months.append(
            {
                "month": month_date.strftime("%Y-%m"),
                "active_customers": r.active,
                "new_customers": r.new,
                "returning_customers": r.active - r.new,
            }
        )

    customers = by_customer(db, replace(f, sort="-profit"))
    total_profit = Decimal(customers["totals"]["profit"])
    ranked = [Decimal(row["profit"]) for row in customers["rows"]]

    def share(n: int) -> str | None:
        if total_profit == 0:
            return None
        return _money(round2(sum(ranked[:n], ZERO) / total_profit * 100))

    return {
        "months": months,
        "top5_profit_share_pct": share(5),
        "top10_profit_share_pct": share(10),
    }


def _inquiry_conditions(f: ReportFilters) -> list:
    """Inquiries have no booking_date/airline/product, so filters map onto their own columns."""
    date_from, date_to = f.resolved()
    conditions = [Inquiry.inquiry_date >= date_from, Inquiry.inquiry_date <= date_to]
    for value, column in (
        (f.direction, Inquiry.direction),
        (f.freight_term, Inquiry.freight_term),
        (f.service, Inquiry.service),
        (f.ae_id, Inquiry.ae_id),
        (f.customer_id, Inquiry.customer_id),
        (f.destination_airport_id, Inquiry.destination_airport_id),
    ):
        if value is not None:
            conditions.append(column == value)
    return conditions


def lost_reasons(db: Session, f: ReportFilters) -> dict:
    reason = func.coalesce(func.nullif(func.trim(Inquiry.lost_reason), ""), "No reason given")
    rows = db.execute(
        select(
            reason.label("reason"),
            func.count().label("count"),
            func.sum(Inquiry.chargeable_kg).label("chargeable_kg"),
        )
        .where(Inquiry.status == "LOST", *_inquiry_conditions(f))
        .group_by(reason)
        .order_by(func.count().desc(), reason)
    )
    return {
        "rows": [
            {
                "reason": r.reason,
                "count": r.count,
                "chargeable_kg": _money(round2(_dec(r.chargeable_kg))),
            }
            for r in rows
        ]
    }


def inquiry_trend(db: Session, f: ReportFilters) -> dict:
    month_col = func.date_trunc("month", Inquiry.inquiry_date).label("month")
    won = func.count(case((Inquiry.status == "WON", 1)))
    rated = func.count(case((Inquiry.status != "INQUIRY", 1)))  # Q71, as in _win_rate
    rows = db.execute(
        select(month_col, func.count().label("inquiries"), won.label("won"), rated.label("rated"))
        .where(*_inquiry_conditions(f))
        .group_by(month_col)
        .order_by(month_col)
    )
    out = []
    for r in rows:
        month_date = r.month.date() if hasattr(r.month, "date") else r.month
        rate = round2(Decimal(r.won) / Decimal(r.rated) * 100) if r.rated else None
        out.append(
            {
                "month": month_date.strftime("%Y-%m"),
                "inquiries": r.inquiries,
                "won": r.won,
                "win_rate_pct": _money_or_none(rate),
            }
        )
    return {"rows": out}


def quote_vs_actual(db: Session, f: ReportFilters) -> dict:
    """Per destination, on WON inquiries linked to a HAWB: mean quoted offered_rate vs the
    actual sell rate/kg (Σaf ÷ Σkg) of those linked HAWBs."""
    rows = db.execute(
        select(
            Airport.code,
            func.count().label("won"),
            func.avg(Inquiry.offered_rate).label("avg_offered"),
            func.sum(Hawb.af).label("af"),
            func.sum(Hawb.chargeable_kg).label("kg"),
        )
        .select_from(Inquiry)
        .join(Hawb, Hawb.inquiry_id == Inquiry.id)
        .join(Airport, Inquiry.destination_airport_id == Airport.id)
        .where(Inquiry.status == "WON", Inquiry.offered_rate.is_not(None), *_inquiry_conditions(f))
        .group_by(Airport.code)
        .order_by(func.count().desc(), Airport.code)
    )
    out = []
    for r in rows:
        kg = _dec(r.kg)
        out.append(
            {
                "key": r.code,
                "won": r.won,
                "avg_offered_rate": _money(round2(_dec(r.avg_offered))),
                "actual_sell_rate_per_kg": _money(round2(_dec(r.af) / kg)) if kg != 0 else None,
            }
        )
    return {"rows": out}


def search(db: Session, q: str) -> list[dict]:
    """VIEWER's Universal Search: active customers, destination airports, AEs by name/code."""
    q = q.strip()
    if not q:
        return []
    results = []
    for kind, model, label, cols in (
        ("customer", Customer, Customer.name, (Customer.name,)),
        ("destination", Airport, Airport.code, (Airport.code, Airport.city)),
        (
            "ae",
            AccountExecutive,
            AccountExecutive.initials,
            (AccountExecutive.initials, AccountExecutive.full_name),
        ),
    ):
        stmt = (
            select(model.id, label.label("label"))
            .where(model.is_active.is_(True), or_(*(c.icontains(q, autoescape=True) for c in cols)))
            .order_by(label)
            .limit(8)
        )
        results += [{"type": kind, "id": r.id, "label": r.label} for r in db.execute(stmt)]
    return results


def filter_options(db: Session) -> dict:
    """Active master values for the dashboard filter dropdowns, so VIEWER doesn't need Masters."""
    out = {}
    for key, model, label in (
        ("aes", AccountExecutive, AccountExecutive.initials),
        ("products", Product, Product.name),
        ("customers", Customer, Customer.name),
        ("airlines", Airline, Airline.iata_code),
        ("airports", Airport, Airport.code),
    ):
        rows = db.execute(
            select(model.id, label.label("label")).where(model.is_active.is_(True)).order_by(label)
        )
        out[key] = [{"id": r.id, "label": r.label} for r in rows]
    return out


def _per_customer(db: Session, f: ReportFilters, date_from: date, date_to: date) -> dict:
    stmt = (
        _apply(
            select(
                Customer.id,
                Customer.name,
                func.sum(Hawb.freight_revenue).label("revenue"),
                func.sum(Hawb.profit).label("profit"),
                func.count(Hawb.hawb_no).label("shipments"),
                func.sum(Hawb.chargeable_kg).label("kg"),
            ),
            replace(f, date_from=date_from, date_to=date_to),
        )
        .join(Customer, Hawb.customer_id == Customer.id)
        .group_by(Customer.id, Customer.name)
    )
    return {r.id: r for r in db.execute(stmt)}


def customer_movers(db: Session, f: ReportFilters) -> dict:
    """Which customers grew or shrank in freight revenue versus the compare period. A customer
    with no current revenue is a decliner (change = -prev); one with no previous revenue is a
    gainer with `growth_pct` null (new)."""
    date_from, date_to = f.resolved()
    prev_from, prev_to = compare_range(date_from, date_to, f.compare)
    current = _per_customer(db, f, date_from, date_to)
    previous = _per_customer(db, f, prev_from, prev_to)

    scored = []
    for cid in current.keys() | previous.keys():
        cur, prev = current.get(cid), previous.get(cid)
        cur_rev = _dec(cur.revenue) if cur else ZERO
        prev_rev = _dec(prev.revenue) if prev else ZERO
        change = cur_rev - prev_rev
        if change == 0:
            continue
        row = {
            "customer_id": cid,
            "label": (cur or prev).name,
            "prev_revenue": _money(round2(prev_rev)),
            "cur_revenue": _money(round2(cur_rev)),
            "change": _money(round2(change)),
            "growth_pct": _money(round2(change / prev_rev * 100)) if prev_rev != 0 else None,
            "cur_profit": _money(round2(_dec(cur.profit))) if cur else "0.00",
            "shipments": cur.shipments if cur else 0,
            "chargeable_kg": _money(round2(_dec(cur.kg))) if cur else "0.00",
        }
        scored.append((change, row))
    scored.sort(key=lambda s: s[0], reverse=True)
    return {
        "compare": f.compare,
        "current": {"from": date_from.isoformat(), "to": date_to.isoformat()},
        "previous": {"from": prev_from.isoformat(), "to": prev_to.isoformat()},
        "gainers": [row for change, row in scored if change > 0],
        "decliners": [row for change, row in reversed(scored) if change < 0],
    }


def _band_col():
    return case(*((_in_band(low, high), key) for key, _, low, high in WEIGHT_BANDS)).label("band")


def _share(value: Decimal, total: Decimal) -> str | None:
    """Percentage contribution; None when it would mislead (no total, or a negative value)."""
    return _money(round2(value / total * 100)) if total > 0 and value >= 0 else None


def _weight_metric(key: str, label: str, row, prev, totals: dict) -> dict:
    metric = _row_to_metric(key, label, row)
    previous = _row_to_metric(key, label, prev)
    n, kg = metric["shipments"], Decimal(metric["chargeable_kg"])
    if not n:
        metric.update(margin_pct=None, profit_per_kg=None, cost_per_kg=None, sell_rate_per_kg=None)
    metric["avg_kg"] = _money(round2(kg / n)) if n else None
    metric["shipments_share_pct"] = _share(Decimal(n), Decimal(totals["shipments"]))
    for field, name in (
        ("chargeable_kg", "kg"),
        ("freight_revenue", "revenue"),
        ("profit", "profit"),
        ("our_profit", "our_profit"),
    ):
        metric[f"{name}_share_pct"] = _share(Decimal(metric[field]), Decimal(totals[field]))
    metric["shipments_change"] = n - previous["shipments"]
    metric["kg_change"] = _money(kg - Decimal(previous["chargeable_kg"]))
    metric["profit_change"] = _money(Decimal(metric["profit"]) - Decimal(previous["profit"]))
    return metric


def by_weight_range(db: Session, f: ReportFilters) -> dict:
    """All eight bands in fixed order, empty ones included, plus totals and the change
    against the comparison period."""
    prev_from, prev_to = compare_range(*f.resolved(), f.compare)
    prev_f = replace(f, date_from=prev_from, date_to=prev_to)
    agg = _agg_cols()
    band = _band_col()

    def grouped(filters: ReportFilters) -> dict:
        stmt = _apply(select(band, *agg.values()), filters).group_by(band)
        return {r.band: r for r in db.execute(stmt)}

    def total(filters: ReportFilters):
        return db.execute(_apply(select(*agg.values()), filters)).one()

    current, previous = grouped(f), grouped(prev_f)
    # An empty aggregate (all zero/null) stands in for a band with no shipments.
    nothing = db.execute(_apply(select(*agg.values()), f).where(Hawb.hawb_no.is_(None))).one()
    totals = _totals_row(db, f)
    rows = [
        _weight_metric(key, label, current.get(key, nothing), previous.get(key, nothing), totals)
        for key, label, _, _ in WEIGHT_BANDS
    ]
    return {
        "rows": rows,
        "totals": _weight_metric("TOTAL", "TOTAL", total(f), total(prev_f), totals),
    }


def customer_weight_mix(db: Session, f: ReportFilters) -> dict:
    """Top 10 customers by gross profit, split across the weight bands."""
    top = _customer_rows(db, replace(f, sort="-profit")).fetchmany(10)
    band = _band_col()
    agg = _agg_cols()
    stmt = (
        _apply(select(Hawb.customer_id, band, *agg.values()), f)
        .where(Hawb.customer_id.in_([r.id for r in top]))
        .group_by(Hawb.customer_id, band)
    )
    found = {(r.customer_id, r.band): r for r in db.execute(stmt)}

    def cell(row) -> dict:
        return {
            "shipments": row.shipments if row else 0,
            "chargeable_kg": _money(round2(_dec(row.chargeable_kg if row else 0))),
            "profit": _money(round2(_dec(row.profit if row else 0))),
        }

    return {
        "ranges": [{"key": key, "label": label} for key, label, _, _ in WEIGHT_BANDS],
        "rows": [
            {
                "id": r.id,
                "label": r.name,
                "total": cell(r),
                "cells": {key: cell(found.get((r.id, key))) for key, *_ in WEIGHT_BANDS},
            }
            for r in top
        ],
    }
