from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.db import transaction
from app.errors import AppError
from app.models import Airport, Customer, Inquiry, RateQuote, User
from app.schemas.calc import UsQuoteIn, UsQuoteOut
from app.schemas.common import PageParams, paginate
from app.schemas.quote import QuoteIn, QuoteOut
from app.services import hawb_service
from app.services.calc import DimensionLine, chargeable_weight, us_quote

LOAD_OPTIONS = (
    joinedload(RateQuote.inquiry).joinedload(Inquiry.customer),
    joinedload(RateQuote.created_by),
)


def calculate_us(db: Session, body: UsQuoteIn) -> UsQuoteOut:
    kg, weights = body.chargeable_kg, None
    if body.dimensions:  # same billing weight as HAWB entry (Q62)
        weights = chargeable_weight([DimensionLine(**d.model_dump()) for d in body.dimensions])
        kg = weights.chargeable_kg
    charges = hawb_service.charges_from_service(db, body.term, kg)
    lines, totals = us_quote(
        body.term,
        body.zone,
        kg,
        sum(charges.values()),
        body.margin_per_kg,
        body.af_per_kg,
        body.surcharges,
    )
    return UsQuoteOut(
        lines=lines,
        totals=totals,
        chargeable_kg=kg,
        actual_kg=weights.actual_kg if weights else None,
        volumetric_kg=weights.volumetric_kg if weights else None,
    )


def to_out(q: RateQuote) -> QuoteOut:
    inquiry = q.inquiry
    return QuoteOut(
        id=q.id,
        inquiry_id=q.inquiry_id,
        inquiry_status=inquiry.status,
        customer_name=inquiry.customer.name if inquiry.customer else inquiry.shipper_text,
        country=q.country,
        inputs=q.inputs,
        lines=q.lines,
        chargeable_kg=q.chargeable_kg,
        total=q.total,
        per_kg=q.per_kg,
        created_at=q.created_at,
        created_by=q.created_by.full_name,
    )


def latest_quote(db: Session, inquiry_id: int) -> RateQuote | None:
    return db.scalar(
        select(RateQuote)
        .where(RateQuote.inquiry_id == inquiry_id)
        .order_by(RateQuote.id.desc())
        .limit(1)
    )


def add_quote(db: Session, inquiry: Inquiry, quote: UsQuoteIn, country: str, user: User):
    """Add a quote row inside the caller's transaction; an unchanged quote adds none."""
    if inquiry.status not in ("INQUIRY", "PIPELINE"):
        raise AppError(422, "VALIDATION_ERROR", "Only an open inquiry takes a quote", "inquiry_id")
    result = calculate_us(db, quote)
    last = latest_quote(db, inquiry.id)
    if (
        last is not None
        and UsQuoteIn(**last.inputs) == quote
        and (last.country, last.total) == (country, result.totals.total)
    ):
        return last
    row = RateQuote(
        inquiry_id=inquiry.id,
        country=country,
        inputs=quote.model_dump(mode="json"),
        lines=[line.model_dump(mode="json") for line in result.lines],
        chargeable_kg=result.chargeable_kg,
        total=result.totals.total,
        per_kg=result.totals.per_kg,
        created_by_user_id=user.id,
    )
    db.add(row)
    db.flush()
    return row


def _copy_to_inquiry(db: Session, inquiry: Inquiry, quote: UsQuoteIn, row: RateQuote) -> None:
    """The inquiry shows what was quoted last, so its own form can change it later (Q73)."""
    inquiry.service = quote.term
    if quote.destination:
        airport = db.scalar(
            select(Airport).where(Airport.code == quote.destination, Airport.is_active)
        )
        if airport is None:
            raise AppError(
                422,
                "REFERENCE_INACTIVE",
                f"Airport {quote.destination} is missing or inactive",
                "destination",
            )
        inquiry.destination_airport_id = airport.id
    inquiry.offered_rate = row.per_kg
    if quote.dimensions:
        inquiry.dimensions = [d.model_dump(mode="json") for d in quote.dimensions]
        inquiry.pieces = sum(d.pieces for d in quote.dimensions)
    elif inquiry.chargeable_kg != row.chargeable_kg:
        inquiry.dimensions = None  # the sizes gave another weight
    inquiry.chargeable_kg = row.chargeable_kg


def save_quote(db: Session, body: QuoteIn, user: User) -> QuoteOut:
    """The inquiry's offered rate always takes the latest saved per kg (Q67)."""
    with transaction(db):
        if body.inquiry_id is not None:
            inquiry = db.get(Inquiry, body.inquiry_id)
            if inquiry is None:
                raise AppError(404, "NOT_FOUND", f"Inquiry {body.inquiry_id} does not exist")
        else:
            inquiry = Inquiry(
                inquiry_date=date.today(),
                direction="EXPORT",
                shipper_text=body.customer_name,
                status="INQUIRY",
                created_by_user_id=user.id,
            )
            db.add(inquiry)
            db.flush()
        quote = add_quote(db, inquiry, body.quote, body.country, user)
        _copy_to_inquiry(db, inquiry, body.quote, quote)
        inquiry.updated_by_user_id = user.id
        db.flush()
    return to_out(db.get(RateQuote, quote.id, options=LOAD_OPTIONS, populate_existing=True))


def list_quotes(
    db: Session, inquiry_id: int | None, q: str | None, params: PageParams
) -> tuple[list[QuoteOut], int]:
    stmt = select(RateQuote).join(Inquiry).outerjoin(Customer, Inquiry.customer_id == Customer.id)
    if inquiry_id is not None:
        stmt = stmt.where(RateQuote.inquiry_id == inquiry_id)
    if q:
        stmt = stmt.where(
            or_(
                func.coalesce(Customer.name, "").icontains(q, autoescape=True),
                Inquiry.shipper_text.icontains(q, autoescape=True),
            )
        )
    stmt = stmt.order_by(RateQuote.created_at.desc(), RateQuote.id.desc())
    rows, total = paginate(db, stmt, params, options=LOAD_OPTIONS)
    return [to_out(r) for r in rows], total
