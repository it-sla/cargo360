from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.db import transaction
from app.errors import AppError
from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Customer,
    Hawb,
    Inquiry,
    Party,
    Product,
    User,
)
from app.schemas.calc import UsQuoteIn
from app.schemas.common import PageParams, paginate
from app.schemas.inquiry import (
    InquiryCounts,
    InquiryDetail,
    InquiryOut,
    PipelineAges,
    PipelineBoard,
    PipelineCustomer,
)
from app.services import quote_service
from app.services.calc import DimensionLine, chargeable_weight

LOAD_OPTIONS = (
    joinedload(Inquiry.ae),
    joinedload(Inquiry.customer),
    joinedload(Inquiry.destination_airport),
    joinedload(Inquiry.product),
    joinedload(Inquiry.airline),
)

REFERENCES = {
    "ae_id": AccountExecutive,
    "customer_id": Customer,
    "destination_airport_id": Airport,
    "product_id": Product,
    "airline_id": Airline,
}


def get_or_404(db: Session, inquiry_id: int) -> Inquiry:
    inquiry = db.get(Inquiry, inquiry_id, options=LOAD_OPTIONS)
    if inquiry is None:
        raise AppError(404, "NOT_FOUND", f"Inquiry {inquiry_id} does not exist")
    return inquiry


def to_out(db: Session, inquiry: Inquiry) -> InquiryOut:
    """`hawb_no` is derived from the linked HAWB, if any (not a column on `inquiries`)."""
    return _out(inquiry, db.scalar(select(Hawb.hawb_no).where(Hawb.inquiry_id == inquiry.id)))


def days_open(inquiry: Inquiry) -> int | None:
    if inquiry.status not in ("INQUIRY", "PIPELINE"):
        return None
    return max((date.today() - inquiry.inquiry_date).days, 0)


def _out(inquiry: Inquiry, hawb_no: str | None) -> InquiryOut:
    return InquiryOut(
        id=inquiry.id,
        inquiry_date=inquiry.inquiry_date,
        direction=inquiry.direction,
        ae=inquiry.ae,
        customer=inquiry.customer,
        shipper_text=inquiry.shipper_text,
        consignee_text=inquiry.consignee_text,
        destination_airport=inquiry.destination_airport,
        product=inquiry.product,
        airline=inquiry.airline,
        chargeable_kg=inquiry.chargeable_kg,
        pieces=inquiry.pieces,
        freight_term=inquiry.freight_term,
        service=inquiry.service,
        incoterm=inquiry.incoterm,
        consignee_postal=inquiry.consignee_postal,
        dimensions=inquiry.dimensions,
        won_type=inquiry.won_type,
        offered_rate=inquiry.offered_rate,
        status=inquiry.status,
        lost_reason=inquiry.lost_reason,
        hawb_no=hawb_no,
        days_open=days_open(inquiry),
        remarks=inquiry.remarks,
        created_at=inquiry.created_at,
        updated_at=inquiry.updated_at,
    )


def to_detail(db: Session, inquiry: Inquiry) -> InquiryDetail:
    def party(name: str | None) -> Party | None:
        if not name or not name.strip():
            return None
        return db.scalar(
            select(Party).where(func.lower(Party.name) == name.strip().lower(), Party.is_active)
        )

    quote = quote_service.latest_quote(db, inquiry.id)
    return InquiryDetail(
        **to_out(db, inquiry).model_dump(),
        shipper_party=party(inquiry.shipper_text),
        consignee_party=party(inquiry.consignee_text),
        quote_inputs=quote.inputs if quote else None,
    )


def is_linked(db: Session, inquiry_id: int) -> bool:
    return db.scalar(select(Hawb.hawb_no).where(Hawb.inquiry_id == inquiry_id)) is not None


def _check_fields(db: Session, values: dict) -> None:
    for field, model in REFERENCES.items():
        ref_id = values.get(field)
        if ref_id is not None:
            ref = db.get(model, ref_id)
            if ref is None or not ref.is_active:
                raise AppError(
                    422, "REFERENCE_INACTIVE", f"{field} {ref_id} is missing or inactive", field
                )


def _apply_values(inquiry: Inquiry, values: dict) -> None:
    for name, value in values.items():
        setattr(inquiry, name, value)
    if values.get("dimensions"):
        inquiry.dimensions = [
            {k: str(v) if isinstance(v, Decimal) else v for k, v in line.items()}
            for line in values["dimensions"]
        ]
    if inquiry.dimensions:
        lines = [
            DimensionLine(
                pieces=line["pieces"],
                **{k: Decimal(v) for k, v in line.items() if k != "pieces"},
            )
            for line in inquiry.dimensions
        ]
        inquiry.chargeable_kg = chargeable_weight(lines).chargeable_kg
        inquiry.pieces = sum(line.pieces for line in lines)
    if inquiry.freight_term != "PP":
        inquiry.incoterm = None  # PP only, as on a HAWB (Q62)


def _save_quote(db: Session, inquiry: Inquiry, rates: dict, values: dict, user: User) -> None:
    """The calculator boxes of the inquiry form (Q73), with the inquiry's own term and weight."""
    if inquiry.service not in ("DTD", "DTA", "ATD"):
        raise AppError(
            422, "VALIDATION_ERROR", "The calculator needs service DTD, DTA or ATD", "service"
        )
    if inquiry.chargeable_kg is None:
        raise AppError(422, "VALIDATION_ERROR", "The calculator needs a weight", "chargeable_kg")
    airport_id = inquiry.destination_airport_id
    code = db.get(Airport, airport_id).code.strip() if airport_id else ""
    quote = UsQuoteIn(
        **{k: v for k, v in rates.items() if k != "country"},
        term=inquiry.service,
        destination=code if len(code) == 3 else None,  # a few old codes have 2 letters
        dimensions=inquiry.dimensions or [],
        chargeable_kg=None if inquiry.dimensions else inquiry.chargeable_kg,
    )
    row = quote_service.add_quote(db, inquiry, quote, rates["country"], user)
    if values.get("offered_rate") is None:  # else staff typed their own rate
        inquiry.offered_rate = row.per_kg


def create_inquiry(db: Session, data: dict, user: User) -> Inquiry:
    rates = data.pop("quote", None)
    _check_fields(db, data)
    inquiry = Inquiry(status="INQUIRY", created_by_user_id=user.id, updated_by_user_id=user.id)
    _apply_values(inquiry, data)
    with transaction(db):
        db.add(inquiry)
        db.flush()
        if rates:
            _save_quote(db, inquiry, rates, data, user)
            db.flush()
    return get_or_404(db, inquiry.id)


def update_inquiry(db: Session, inquiry: Inquiry, changes: dict, user: User) -> Inquiry:
    rates = changes.pop("quote", None)
    _check_fields(db, changes)
    with transaction(db):
        _apply_values(inquiry, changes)
        if rates:
            _save_quote(db, inquiry, rates, changes, user)
        inquiry.updated_by_user_id = user.id
        db.flush()
    return get_or_404(db, inquiry.id)


def move_stage(
    db: Session, inquiry: Inquiry, status: str, allowed_from: tuple[str, ...], user: User
) -> Inquiry:
    if inquiry.status not in allowed_from:
        raise AppError(
            422, "VALIDATION_ERROR", f"A {inquiry.status} inquiry cannot move to {status}", "status"
        )
    with transaction(db):
        inquiry.status = status
        inquiry.updated_by_user_id = user.id
        db.flush()
    return get_or_404(db, inquiry.id)


def mark_lost(db: Session, inquiry: Inquiry, lost_reason: str, user: User) -> Inquiry:
    if is_linked(db, inquiry.id):
        raise AppError(409, "INQUIRY_ALREADY_LINKED", "Inquiry is linked to a HAWB")
    with transaction(db):
        inquiry.status = "LOST"
        inquiry.lost_reason = lost_reason
        inquiry.updated_by_user_id = user.id
        db.flush()
    return get_or_404(db, inquiry.id)


def reopen(db: Session, inquiry: Inquiry, user: User) -> Inquiry:
    if is_linked(db, inquiry.id):
        raise AppError(409, "INQUIRY_ALREADY_LINKED", "Inquiry is linked to a HAWB")
    with transaction(db):
        inquiry.status = "PIPELINE"
        inquiry.lost_reason = None
        inquiry.updated_by_user_id = user.id
        db.flush()
    return get_or_404(db, inquiry.id)


@dataclass
class InquiryFilters:
    status: str | None = None
    ae_id: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    destination_airport_id: int | None = None
    q: str | None = None
    needs_entry: bool = False


# won, but its HAWB has not been entered yet (Q71)
_NEEDS_ENTRY = (Inquiry.status == "WON") & ~(
    select(Hawb.hawb_no).where(Hawb.inquiry_id == Inquiry.id).exists()
)


def count_stages(db: Session, f: InquiryFilters) -> InquiryCounts:
    base = filtered_query(f).order_by(None)
    by_status = db.execute(
        base.with_only_columns(Inquiry.status, func.count()).group_by(Inquiry.status)
    ).all()
    needs_entry = db.scalar(base.where(_NEEDS_ENTRY).with_only_columns(func.count()))
    return InquiryCounts(**dict(by_status), needs_entry=needs_entry)


def filtered_query(f: InquiryFilters):
    stmt = select(Inquiry).outerjoin(Customer, Inquiry.customer_id == Customer.id)
    if f.q:
        stmt = stmt.where(
            or_(
                Customer.name.icontains(f.q, autoescape=True),
                Inquiry.shipper_text.icontains(f.q, autoescape=True),
                Inquiry.consignee_text.icontains(f.q, autoescape=True),
            )
        )
    conditions = [
        (f.status, lambda v: Inquiry.status == v),
        (f.ae_id, lambda v: Inquiry.ae_id == v),
        (f.date_from, lambda v: Inquiry.inquiry_date >= v),
        (f.date_to, lambda v: Inquiry.inquiry_date <= v),
        (f.destination_airport_id, lambda v: Inquiry.destination_airport_id == v),
    ]
    for value, condition in conditions:
        if value is not None:
            stmt = stmt.where(condition(value))
    if f.needs_entry:
        stmt = stmt.where(_NEEDS_ENTRY)
    return stmt.order_by(Inquiry.inquiry_date.desc(), Inquiry.id.desc())


def list_inquiries(
    db: Session, f: InquiryFilters, params: PageParams
) -> tuple[list[InquiryOut], int]:
    rows, total = paginate(db, filtered_query(f), params, options=LOAD_OPTIONS)
    return [to_out(db, r) for r in rows], total


AGE_BANDS = ((7, "d0_7"), (30, "d8_30"), (90, "d31_90"))


def _age_band(days: int) -> str:
    return next((name for limit, name in AGE_BANDS if days <= limit), "d90_plus")


def pipeline_board(db: Session, f: InquiryFilters, age: str | None) -> PipelineBoard:
    """Every PIPELINE inquiry grouped by customer (saved customer, else the typed shipper name,
    ignoring case), newest first. ponytail: not paged; add paging if it grows to thousands."""
    f.status = "PIPELINE"
    ages = PipelineAges()
    groups: dict[str, list[InquiryOut]] = {}
    for inquiry in db.scalars(filtered_query(f).options(*LOAD_OPTIONS)):
        out = _out(inquiry, None)  # a linked inquiry is WON, so there is never a HAWB here
        band = _age_band(out.days_open)
        setattr(ages, band, getattr(ages, band) + 1)
        if age is None or age == band:
            groups.setdefault(_customer_name(out).lower(), []).append(out)

    def kg(rows: list[InquiryOut]) -> Decimal:
        return sum((r.chargeable_kg or Decimal(0) for r in rows), Decimal(0))

    return PipelineBoard(
        total=sum(len(rows) for rows in groups.values()),
        chargeable_kg=sum((kg(rows) for rows in groups.values()), Decimal(0)),
        ages=ages,
        groups=[
            PipelineCustomer(
                customer=_customer_name(rows[0]) or None,
                count=len(rows),
                chargeable_kg=kg(rows),
                oldest_days=max(r.days_open for r in rows),
                newest_days=min(r.days_open for r in rows),
                inquiries=rows,
            )
            for rows in groups.values()
        ],
    )


def _customer_name(inquiry: InquiryOut) -> str:
    return (inquiry.customer.name if inquiry.customer else inquiry.shipper_text or "").strip()
