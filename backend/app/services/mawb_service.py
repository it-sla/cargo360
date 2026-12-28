from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.db import transaction
from app.errors import AppError
from app.models import Airline, Airport, Hawb, Mawb, User
from app.schemas.common import PageParams, paginate
from app.schemas.mawb import MawbDetail, MawbOut
from app.services.app_settings import get_setting
from app.services.calc import CalcWarning
from app.services.hawb_service import recalculate_mawb

ZERO = Decimal("0.00")


@dataclass(frozen=True)
class MawbStats:
    hawb_count: int = 0
    total_kg: Decimal = ZERO
    total_revenue: Decimal = ZERO
    total_profit: Decimal = ZERO
    allocated_total: Decimal = ZERO


def stats_for(db: Session, mawb_ids: list[int]) -> dict[int, MawbStats]:
    if not mawb_ids:
        return {}
    rows = db.execute(
        select(
            Hawb.mawb_id,
            func.count(),
            func.sum(Hawb.chargeable_kg),
            func.sum(Hawb.freight_revenue),
            func.sum(Hawb.profit),
            func.sum(Hawb.mawb_fee),
        )
        .where(Hawb.mawb_id.in_(mawb_ids))
        .group_by(Hawb.mawb_id)
    )
    return {r[0]: MawbStats(*r[1:]) for r in rows}


def to_out(mawb: Mawb, stats: MawbStats | None = None) -> MawbOut:
    st = stats or MawbStats()
    return MawbOut(
        id=mawb.id,
        mawb_no=mawb.mawb_no,
        airline=mawb.airline,
        origin_airport=mawb.origin_airport,
        destination_airport=mawb.destination_airport,
        flight_date=mawb.flight_date,
        total_cost=mawb.total_cost,
        notes=mawb.notes,
        consignee_address=mawb.consignee_address,
        postal_code=mawb.postal_code,
        is_console=st.hawb_count > 1,
        hawb_count=st.hawb_count,
        total_chargeable_kg=st.total_kg,
        total_freight_revenue=st.total_revenue,
        total_profit=st.total_profit,
        allocated_total=st.allocated_total,
    )


def to_detail(db: Session, mawb: Mawb) -> MawbDetail:
    out = to_out(mawb, stats_for(db, [mawb.id]).get(mawb.id))
    hawbs = db.scalars(
        select(Hawb)
        .where(Hawb.mawb_id == mawb.id)
        .options(selectinload(Hawb.customer), selectinload(Hawb.destination_airport))
        .order_by(Hawb.hawb_no)
    ).all()
    return MawbDetail(**out.model_dump(), hawbs=hawbs)


def find_by_no(db: Session, mawb_no: str) -> Mawb | None:
    return db.scalar(select(Mawb).where(Mawb.mawb_no == mawb_no))


def get_or_404(db: Session, mawb_no: str, field: str = "mawb_no") -> Mawb:
    mawb = find_by_no(db, mawb_no)
    if mawb is None:
        raise AppError(404, "NOT_FOUND", f"MAWB {mawb_no} does not exist", field)
    return mawb


def airline_for_number(db: Session, mawb_no: str) -> Airline | None:
    return db.scalar(
        select(Airline).where(Airline.awb_prefix == mawb_no[:3], Airline.is_active.is_(True))
    )


def list_mawbs(
    db: Session,
    params: PageParams,
    q: str | None,
    date_from: date | None,
    date_to: date | None,
    airline_id: int | None,
    console: bool | None,
) -> tuple[list[MawbOut], int]:
    counts = select(Hawb.mawb_id, func.count().label("n")).group_by(Hawb.mawb_id).subquery("counts")
    stmt = select(Mawb).outerjoin(counts, counts.c.mawb_id == Mawb.id)
    if q:
        stmt = stmt.where(Mawb.mawb_no.icontains(q, autoescape=True))
    if date_from:
        stmt = stmt.where(Mawb.flight_date >= date_from)
    if date_to:
        stmt = stmt.where(Mawb.flight_date <= date_to)
    if airline_id:
        stmt = stmt.where(Mawb.airline_id == airline_id)
    if console is True:
        stmt = stmt.where(counts.c.n > 1)
    elif console is False:
        stmt = stmt.where(func.coalesce(counts.c.n, 0) <= 1)
    stmt = stmt.order_by(Mawb.flight_date.desc().nulls_last(), Mawb.id.desc())
    rows, total = paginate(db, stmt, params)
    stats = stats_for(db, [m.id for m in rows])
    return [to_out(m, stats.get(m.id)) for m in rows], total


def _check_destination(db: Session, airport_id: int | None) -> None:
    if airport_id is not None and db.get(Airport, airport_id) is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            f"Airport {airport_id} does not exist",
            "destination_airport_id",
        )


def create_mawb(db: Session, data: dict, user: User) -> Mawb:
    _check_destination(db, data.get("destination_airport_id"))
    airline = airline_for_number(db, data["mawb_no"])
    if airline is None:
        raise AppError(
            422,
            "MAWB_PREFIX_UNKNOWN",
            f"No active airline has AWB prefix {data['mawb_no'][:3]}",
            "mawb_no",
        )
    if find_by_no(db, data["mawb_no"]):
        raise AppError(409, "MAWB_DUPLICATE", f"MAWB {data['mawb_no']} already exists", "mawb_no")
    origin_code = get_setting(db, "origin_airport_code")
    origin = db.scalars(select(Airport).where(Airport.code == origin_code)).one()
    mawb = Mawb(
        **data,
        airline_id=airline.id,
        origin_airport_id=origin.id,
        created_by_user_id=user.id,
        updated_by_user_id=user.id,
    )
    with transaction(db):
        db.add(mawb)
        db.flush()
    return mawb


def update_mawb(db: Session, mawb: Mawb, changes: dict, user: User) -> list[CalcWarning]:
    warnings: list[CalcWarning] = []
    _check_destination(db, changes.get("destination_airport_id"))
    with transaction(db):
        for name, value in changes.items():
            setattr(mawb, name, value)
        mawb.updated_by_user_id = user.id
        db.flush()
        if "total_cost" in changes:
            warnings = recalculate_mawb(db, mawb)
    return warnings
