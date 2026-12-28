"""06-reports-and-insights.md §4: ten insight rules, evaluated in this exact order.
Only cards whose condition is true are returned."""

import calendar
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, aliased

from app.models import Airport, Hawb, Inquiry, Mawb, MonthlyTarget
from app.services.calc import round2
from app.services.hawb_service import margin_floor, today_local
from app.services.reports import EXCLUDED_FREIGHT_TERM

ZERO = Decimal("0.00")
# ADR-044: shipment-based cards count PP/IFC only, like the reports.
COUNTED = Hawb.freight_term != EXCLUDED_FREIGHT_TERM


def _money(value: Decimal) -> str:
    return f"{value:.2f}"


def _month_start(d: date) -> date:
    return d.replace(day=1)


def _previous_month_range(month_start: date) -> tuple[date, date]:
    last_day_prev = month_start - timedelta(days=1)
    return _month_start(last_day_prev), last_day_prev


def _card(code: str, severity: str, title: str, link: str) -> dict:
    return {"code": code, "severity": severity, "title": title, "detail": title, "link": link}


def _loss_shipments(db: Session, month_start: date, today: date) -> dict | None:
    n, total = db.execute(
        select(func.count(), func.coalesce(func.sum(Hawb.profit), 0)).where(
            COUNTED, Hawb.booking_date >= month_start, Hawb.booking_date <= today, Hawb.profit < 0
        )
    ).one()
    if not n:
        return None
    loss = round2(abs(Decimal(total)))
    title = f"{n} loss-making shipments this month (-${_money(loss)})"
    return _card("LOSS_SHIPMENTS", "critical", title, "/shipments?profit_negative=true")


def _low_margin_shipments(
    db: Session, month_start: date, today: date, floor: Decimal
) -> dict | None:
    # NULLIF avoids a division-by-zero error for zero-revenue rows; those rows then compare
    # against NULL and are correctly excluded (margin_pct is null for them, 02 §2).
    margin_expr = Hawb.profit / func.nullif(Hawb.freight_revenue, 0) * 100
    n = db.scalar(
        select(func.count()).where(
            COUNTED,
            Hawb.booking_date >= month_start,
            Hawb.booking_date <= today,
            margin_expr >= 0,
            margin_expr < floor,
        )
    )
    if not n:
        return None
    title = f"{n} shipments below {floor}% margin"
    return _card("LOW_MARGIN_SHIPMENTS", "warning", title, "/shipments")


def _target_pace(db: Session, month_start: date, today: date) -> dict | None:
    target = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == month_start))
    if target is None or target.grate_target == 0:
        return None
    profit = db.scalar(
        select(func.coalesce(func.sum(Hawb.profit), 0)).where(
            COUNTED, Hawb.booking_date >= month_start, Hawb.booking_date <= today
        )
    )
    achieved_pct = round2(Decimal(profit) / target.grate_target * 100)
    days_in_month = calendar.monthrange(month_start.year, month_start.month)[1]
    days_elapsed = (today - month_start).days + 1
    days_left = days_in_month - days_elapsed
    elapsed_fraction = Decimal(days_elapsed) / Decimal(days_in_month)
    pace = round2(achieved_pct / elapsed_fraction)
    severity = "info" if pace >= 100 else "warning"
    title = f"GRATE at {achieved_pct}% of target with {days_left} days left"
    return _card("TARGET_PACE", severity, title, "/dashboard/trend")


MARGIN_DROP_POINTS = Decimal("3.00")
MARGIN_DROP_MIN_HAWBS = 3
STALE_INQUIRY_DAYS = 30


def _weight_target_pace(db: Session, month_start: date, today: date) -> dict | None:
    target = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == month_start))
    if target is None or target.weight_target_kg == 0:
        return None
    kg = db.scalar(
        select(func.coalesce(func.sum(Hawb.chargeable_kg), 0)).where(
            COUNTED, Hawb.booking_date >= month_start, Hawb.booking_date <= today
        )
    )
    achieved_pct = round2(Decimal(kg) / target.weight_target_kg * 100)
    days_in_month = calendar.monthrange(month_start.year, month_start.month)[1]
    days_elapsed = (today - month_start).days + 1
    days_left = days_in_month - days_elapsed
    pace = round2(achieved_pct / (Decimal(days_elapsed) / Decimal(days_in_month)))
    severity = "info" if pace >= 100 else "warning"
    title = f"Weight at {achieved_pct}% of target with {days_left} days left"
    return _card("WEIGHT_TARGET_PACE", severity, title, "/dashboard/trend")


def _margin_for(db: Session, date_from: date, date_to: date) -> tuple[int, Decimal | None]:
    n, profit, revenue = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(Hawb.profit), 0),
            func.coalesce(func.sum(Hawb.freight_revenue), 0),
        ).where(COUNTED, Hawb.booking_date >= date_from, Hawb.booking_date <= date_to)
    ).one()
    revenue = Decimal(revenue)
    return n, (round2(Decimal(profit) / revenue * 100) if revenue > 0 else None)


def _margin_drop(db: Session, month_start: date, today: date) -> dict | None:
    this_n, this_margin = _margin_for(db, month_start, today)
    prev_start, prev_end = _previous_month_range(month_start)
    _, prev_margin = _margin_for(db, prev_start, prev_end)
    if this_n < MARGIN_DROP_MIN_HAWBS or this_margin is None or prev_margin is None:
        return None
    drop = round2(prev_margin - this_margin)
    if drop <= MARGIN_DROP_POINTS:
        return None
    title = f"Margin down {drop} pts vs last month ({prev_margin}% → {this_margin}%)"
    return _card("MARGIN_DROP", "warning", title, "/dashboard/trend")


def _stale_inquiries(db: Session, today: date) -> dict | None:
    n = db.scalar(
        select(func.count()).where(
            Inquiry.status == "PIPELINE",
            Inquiry.inquiry_date < today - timedelta(days=STALE_INQUIRY_DAYS),
        )
    )
    if not n:
        return None
    title = f"{n} inquiries have been in the pipeline for more than {STALE_INQUIRY_DAYS} days"
    return _card("STALE_INQUIRIES", "warning", title, "/dashboard/pipeline")


def _customer_at_risk(db: Session, today: date) -> dict | None:
    last_180 = today - timedelta(days=180)
    last_60 = today - timedelta(days=60)
    rows = db.execute(
        select(Hawb.customer_id)
        .where(COUNTED, Hawb.booking_date >= last_180, Hawb.booking_date <= today)
        .group_by(Hawb.customer_id)
        .having(func.count() >= 2, func.max(Hawb.booking_date) < last_60)
    ).all()
    if not rows:
        return None
    title = f"{len(rows)} regular customers have not shipped in 60 days"
    return _card("CUSTOMER_AT_RISK", "warning", title, "/dashboard/customers")


def _lane_cost_per_kg(db: Session, date_from: date, date_to: date) -> dict:
    origin = aliased(Airport)
    dest = aliased(Airport)
    rows = db.execute(
        select(
            origin.code,
            dest.code,
            func.count().label("n"),
            func.coalesce(func.sum(Hawb.mawb_fee), 0).label("mawb_fee"),
            func.coalesce(func.sum(Hawb.chargeable_kg), 0).label("kg"),
        )
        .join(Mawb, Hawb.mawb_id == Mawb.id)
        .join(origin, Mawb.origin_airport_id == origin.id)
        .join(dest, Hawb.destination_airport_id == dest.id)
        .where(COUNTED, Hawb.booking_date >= date_from, Hawb.booking_date <= date_to)
        .group_by(origin.code, dest.code)
    ).all()
    result = {}
    for origin_code, dest_code, n, mawb_fee, kg in rows:
        kg_d = Decimal(kg)
        cost_per_kg = round2(Decimal(mawb_fee) / kg_d) if kg_d != 0 else None
        result[(origin_code, dest_code)] = (n, cost_per_kg)
    return result


def _lane_cost_rise(db: Session, month_start: date, today: date) -> list[dict]:
    prev_start, prev_end = _previous_month_range(month_start)
    this_month = _lane_cost_per_kg(db, month_start, today)
    last_month = _lane_cost_per_kg(db, prev_start, prev_end)
    candidates = []
    for lane, (n_this, cost_this) in this_month.items():
        n_last, cost_last = last_month.get(lane, (0, None))
        if n_this < 3 or n_last < 3 or not cost_last or cost_this is None:
            continue
        rise_pct = round2((cost_this - cost_last) / cost_last * 100)
        if rise_pct > 10:
            candidates.append((lane, rise_pct))
    candidates.sort(key=lambda c: c[1], reverse=True)
    cards = []
    for (origin_code, dest_code), rise_pct in candidates[:3]:
        lane_key = f"{origin_code}-{dest_code}"
        title = f"Cost/kg up {rise_pct}% on {lane_key}"
        cards.append(_card("LANE_COST_RISE", "warning", title, f"/dashboard/lanes?lane={lane_key}"))
    return cards


def _console_vs_single(db: Session, month_start: date, today: date) -> dict | None:
    mawb_counts = select(Hawb.mawb_id, func.count().label("n")).group_by(Hawb.mawb_id).subquery()
    is_console = case((mawb_counts.c.n > 1, True), else_=False)
    rows = db.execute(
        select(
            is_console.label("is_console"),
            func.count().label("shipments"),
            func.coalesce(func.sum(Hawb.profit), 0).label("profit"),
            func.coalesce(func.sum(Hawb.chargeable_kg), 0).label("kg"),
        )
        .join(mawb_counts, mawb_counts.c.mawb_id == Hawb.mawb_id)
        .where(COUNTED, Hawb.booking_date >= month_start, Hawb.booking_date <= today)
        .group_by(is_console)
    ).all()
    buckets = {r.is_console: r for r in rows}
    console, single = buckets.get(True), buckets.get(False)
    if not console or not single or console.shipments < 3 or single.shipments < 3:
        return None
    a = round2(Decimal(console.profit) / Decimal(console.kg)) if console.kg else ZERO
    b = round2(Decimal(single.profit) / Decimal(single.kg)) if single.kg else ZERO
    title = f"Console profit/kg ${_money(a)} vs single ${_money(b)}"
    return _card("CONSOLE_VS_SINGLE", "info", title, "/dashboard/operations")


def _allocation_mismatch(db: Session) -> dict | None:
    rows = db.execute(
        select(Mawb.id)
        .join(Hawb, Hawb.mawb_id == Mawb.id)
        .group_by(Mawb.id, Mawb.total_cost)
        .having(func.coalesce(func.sum(Hawb.mawb_fee), 0) != Mawb.total_cost)
    ).all()
    if not rows:
        return None
    title = f"{len(rows)} MAWBs where HAWB shares do not add up"
    return _card("ALLOCATION_MISMATCH", "warning", title, "/mawbs")


def get_insights(db: Session) -> list[dict]:
    today = today_local()
    month_start = _month_start(today)
    floor = margin_floor(db)

    cards: list[dict] = []
    for maybe in (
        _loss_shipments(db, month_start, today),
        _low_margin_shipments(db, month_start, today, floor),
        _margin_drop(db, month_start, today),
        _target_pace(db, month_start, today),
        _weight_target_pace(db, month_start, today),
        _customer_at_risk(db, today),
        _stale_inquiries(db, today),
    ):
        if maybe:
            cards.append(maybe)
    cards.extend(_lane_cost_rise(db, month_start, today))
    for maybe in (
        _console_vs_single(db, month_start, today),
        _allocation_mismatch(db),
    ):
        if maybe:
            cards.append(maybe)
    return cards
