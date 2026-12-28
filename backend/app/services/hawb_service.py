import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.config import get_settings
from app.db import transaction
from app.errors import AppError
from app.models import (
    AccountExecutive,
    Airport,
    Customer,
    Hawb,
    HawbDimension,
    Inquiry,
    Mawb,
    Party,
    Product,
    ServiceChargeDefault,
    User,
)
from app.schemas.common import PageParams, paginate
from app.schemas.hawb import HawbOut
from app.schemas.masters import POSTAL_PATTERN
from app.services.app_settings import get_setting
from app.services.calc import (
    CalcWarning,
    DimensionLine,
    HawbInputs,
    HawbTotals,
    ServiceChargeRates,
    calculate_console,
    chargeable_weight,
    compute_hawb,
    selling_total,
    service_charges,
)
from app.services.delivery import delivery_overdue, working_days_after

ZERO = Decimal("0.00")
MAX_DAYS_AHEAD = 30

# input field -> master model it points to (must exist and be active)
REFERENCES = {
    "shipper_id": Party,
    "consignee_id": Party,
    "destination_airport_id": Airport,
    "product_id": Product,
    "ae_id": AccountExecutive,
}
CHARGES = ("af", "fuel", "pu", "tc", "c16", "c79", "c90")
LOAD_OPTIONS = (
    joinedload(Hawb.mawb).joinedload(Mawb.airline),
    joinedload(Hawb.customer),
    selectinload(Hawb.dimensions),
    joinedload(Hawb.shipper),
    joinedload(Hawb.consignee),
    joinedload(Hawb.destination_airport),
    joinedload(Hawb.product),
    joinedload(Hawb.ae),
)


def today_local() -> date:
    return datetime.now(ZoneInfo(get_settings().APP_TIMEZONE)).date()


def normalise_hawb_no(value: str) -> str:
    return value.strip().upper()


def margin_floor(db: Session) -> Decimal:
    return Decimal(get_setting(db, "margin_floor_pct", "5"))


def find_mawb(db: Session, mawb_no: str) -> Mawb:
    mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == mawb_no))
    if mawb is None:
        raise AppError(404, "NOT_FOUND", f"MAWB {mawb_no} does not exist", "mawb_no")
    return mawb


def get_hawb(db: Session, hawb_no: str) -> Hawb:
    hawb = db.scalar(
        select(Hawb).where(Hawb.hawb_no == normalise_hawb_no(hawb_no)).options(*LOAD_OPTIONS)
    )
    if hawb is None:
        raise AppError(404, "NOT_FOUND", f"HAWB {hawb_no} does not exist", "hawb_no")
    return hawb


def console_counts(db: Session, mawb_ids: set[int]) -> dict[int, int]:
    if not mawb_ids:
        return {}
    rows = db.execute(
        select(Hawb.mawb_id, func.count()).where(Hawb.mawb_id.in_(mawb_ids)).group_by(Hawb.mawb_id)
    )
    return dict(rows.all())


def to_out(hawb: Hawb, counts: dict[int, int]) -> HawbOut:
    t: HawbTotals = compute_hawb(
        hawb.af, hawb.fuel, hawb.pu, hawb.tc, hawb.c16, hawb.c79, hawb.c90,
        hawb.mawb_fee, hawb.chargeable_kg,
    )  # fmt: skip
    return HawbOut(
        hawb_no=hawb.hawb_no,
        mawb_no=hawb.mawb.mawb_no,
        airline=hawb.mawb.airline,
        booking_date=hawb.booking_date,
        direction=hawb.direction,
        freight_term=hawb.freight_term,
        service=hawb.service,
        won_type=hawb.won_type,
        incoterm=hawb.incoterm,
        customer=hawb.customer,
        shipper=hawb.shipper,
        consignee=hawb.consignee,
        destination_airport=hawb.destination_airport,
        country_code=hawb.destination_airport.country_code,
        product=hawb.product,
        ae=hawb.ae,
        chargeable_kg=hawb.chargeable_kg,
        actual_kg=hawb.actual_kg,
        volumetric_kg=hawb.volumetric_kg,
        pieces=hawb.pieces,
        selling_rate=hawb.selling_rate,
        af=hawb.af,
        fuel=hawb.fuel,
        pu=hawb.pu,
        tc=hawb.tc,
        c16=hawb.c16,
        c79=hawb.c79,
        c90=hawb.c90,
        origin_charge=hawb.origin_charge,
        hawb_fee=hawb.hawb_fee,
        freight_revenue=hawb.freight_revenue,
        mawb_fee=hawb.mawb_fee,
        mawb_fee_overridden=hawb.mawb_fee_overridden,
        profit=hawb.profit,
        our_profit=hawb.our_profit,
        ups_share=hawb.ups_share,
        margin_pct=t.margin_pct,
        profit_per_kg=t.profit_per_kg,
        cost_per_kg=t.cost_per_kg,
        sell_rate_per_kg=t.sell_rate_per_kg,
        is_console=counts.get(hawb.mawb_id, 0) > 1,
        is_legacy=hawb.is_legacy,
        inquiry_id=hawb.inquiry_id,
        remarks=hawb.remarks,
        created_at=hawb.created_at,
        updated_at=hawb.updated_at,
        dimensions=hawb.dimensions,
        delivered_on=hawb.delivered_on,
        # imported rows never had a delivery date, so they are not chased
        delivery_overdue=not hawb.is_legacy
        and delivery_overdue(hawb.booking_date, hawb.delivered_on, date.today()),
        delivery_business_days=working_days_after(hawb.booking_date, hawb.delivered_on)
        if hawb.delivered_on
        else None,
    )


def out_for(db: Session, hawb: Hawb) -> HawbOut:
    return to_out(hawb, console_counts(db, {hawb.mawb_id}))


def _inputs_from(h: Hawb) -> HawbInputs:
    return HawbInputs(
        h.hawb_no,
        h.chargeable_kg,
        *(getattr(h, c) for c in CHARGES),
        mawb_fee_overridden=h.mawb_fee_overridden,
        mawb_fee=h.mawb_fee,
    )


def recalculate_mawb(db: Session, mawb: Mawb) -> list[CalcWarning]:
    """Re-split the MAWB cost over all its HAWBs and refresh their stored outputs."""
    hawbs = list(db.scalars(select(Hawb).where(Hawb.mawb_id == mawb.id)))
    if not hawbs:
        return []
    result = calculate_console(mawb.total_cost, [_inputs_from(h) for h in hawbs], margin_floor(db))
    for h in hawbs:
        t = result.totals[h.hawb_no]
        h.mawb_fee = result.fees[h.hawb_no]
        h.origin_charge = t.origin_charge
        h.hawb_fee = t.hawb_fee
        h.freight_revenue = t.freight_revenue
        h.profit = t.profit
        h.our_profit = t.our_profit
        h.ups_share = t.ups_share
    db.flush()
    return result.warnings


def preview(
    db: Session, data: dict
) -> tuple[HawbTotals, Decimal, list[dict], list[CalcWarning], dict[str, Decimal]]:
    """Same calculation as a save, without writing anything (04-api §4.6). The returned dict
    is the computed pu/tc/c16/c79/c90 for the previewed HAWB, so the frontend can show those
    lines without doing the math itself (CLAUDE.md R4)."""
    check_fee_rule(data["mawb_fee_overridden"], data["mawb_fee"])
    if data.get("dimensions"):
        derived = derive_weights(data["dimensions"], data.get("selling_rate"))
    else:  # an old row: the weight is typed directly
        derived = {
            "chargeable_kg": data["chargeable_kg"],
            "actual_kg": None,
            "volumetric_kg": None,
        }
    data = {**data, "chargeable_kg": derived["chargeable_kg"]}
    charges = charges_from_service(db, data["service"], data["chargeable_kg"])
    data = {**data, **charges}
    hawb_no = data["hawb_no"]
    mawb = db.scalar(select(Mawb).where(Mawb.mawb_no == data["mawb_no"]))
    if mawb:
        total_cost = mawb.total_cost
        saved = db.scalars(select(Hawb).where(Hawb.mawb_id == mawb.id, Hawb.hawb_no != hawb_no))
        inputs = [_inputs_from(h) for h in saved]
    else:
        total_cost = data["total_cost"]
        if total_cost is None:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "total_cost is required when the MAWB does not exist",
                "total_cost",
            )
        inputs = []
    inputs.append(
        HawbInputs(
            hawb_no,
            data["chargeable_kg"],
            *(data[c] for c in CHARGES),
            mawb_fee_overridden=data["mawb_fee_overridden"],
            mawb_fee=data["mawb_fee"] or ZERO,
        )
    )
    result = calculate_console(total_cost, inputs, margin_floor(db))
    console = [
        {
            "hawb_no": i.hawb_no,
            "chargeable_kg": i.chargeable_kg,
            "mawb_fee": result.fees[i.hawb_no],
            "overridden": i.mawb_fee_overridden,
        }
        for i in sorted(inputs, key=lambda i: i.hawb_no)
    ]
    rate = data.get("selling_rate")
    total = selling_total(rate, derived["chargeable_kg"]) if rate else None
    out = {**charges, **derived, "af": data["af"], "selling_total": total}
    return result.totals[hawb_no], result.fees[hawb_no], console, result.warnings, out


def derive_weights(lines: list[dict], selling_rate: Decimal | None) -> dict:
    """Chargeable weight, its parts and total pieces from the dimension lines (Q62). `af` is
    typed by staff (Q65); `selling_rate` only feeds the preview's selling total."""
    weights = chargeable_weight([DimensionLine(**line) for line in lines])
    return {
        "chargeable_kg": weights.chargeable_kg,
        "actual_kg": weights.actual_kg,
        "volumetric_kg": weights.volumetric_kg,
        "pieces": sum(line["pieces"] for line in lines),
    }


def _line_dicts(hawb: Hawb) -> list[dict]:
    return [
        {
            "pieces": d.pieces,
            "length_cm": d.length_cm,
            "breadth_cm": d.breadth_cm,
            "height_cm": d.height_cm,
            "actual_kg": d.actual_kg,
        }
        for d in hawb.dimensions
    ]


def check_fee_rule(overridden: bool, fee: Decimal | None) -> None:
    if overridden and fee is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "mawb_fee is required when overridden",
            "mawb_fee",
        )
    if not overridden and fee is not None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "mawb_fee must be null unless overridden",
            "mawb_fee",
        )


# Airport-origin services: the customer delivers to the airport themselves, so pick-up is
# never charged (02-business-rules.md §5.1). Trucking (tc) and the flat fees come from the
# admin-configured row, like every other service.
AIRPORT_ORIGIN_SERVICES = ("ATD", "ATA")


def require_service(service: str | None) -> None:
    if service is None:
        raise AppError(422, "VALIDATION_ERROR", "service is required", "service")


def _rates(defaults: ServiceChargeDefault, service: str) -> ServiceChargeRates:
    airport = service in AIRPORT_ORIGIN_SERVICES
    return ServiceChargeRates(
        pu_rate_per_kg=ZERO if airport else defaults.pu_rate_per_kg,
        pu_min=ZERO if airport else defaults.pu_min,
        tc_rate_per_kg=defaults.tc_rate_per_kg,
        tc_min=defaults.tc_min,
        c16=defaults.c16,
        c79=defaults.c79,
        c90=defaults.c90,
    )


def all_service_rates(db: Session) -> dict[str, ServiceChargeRates]:
    """Current admin rates for every service (the billing report's legacy-row split)."""
    return {d.service: _rates(d, d.service) for d in db.scalars(select(ServiceChargeDefault))}


def charges_from_service(db: Session, service: str, chargeable_kg: Decimal) -> dict[str, Decimal]:
    """pu/tc/c16/c79/c90 are never client-supplied (developer request, 2026-10-02) — they
    always come from the admin-configured `/charge-defaults` row for the HAWB's `service` and
    `chargeable_kg` (02-business-rules.md §5.1.1: pu/tc = `max(kg * rate, min)`, c16/c79/c90
    flat). pu is forced to 0.00 for airport-origin services regardless of what the admin
    panel has stored there (§5.1) — `fuel` is not here, it's client input like `af`."""
    rates = _rates(db.get(ServiceChargeDefault, service), service)
    charges = service_charges(rates, chargeable_kg)
    return {
        "pu": charges.pu,
        "tc": charges.tc,
        "c16": charges.c16,
        "c79": charges.c79,
        "c90": charges.c90,
    }


def _check_fields(db: Session, values: dict) -> None:
    """Business checks for the fields being written (`values` holds only those fields)."""
    booking_date = values.get("booking_date")
    if booking_date and booking_date > today_local() + timedelta(days=MAX_DAYS_AHEAD):
        raise AppError(
            422,
            "DATE_TOO_FAR",
            f"Booking date cannot be more than {MAX_DAYS_AHEAD} days in the future",
            "booking_date",
        )
    for field, model in REFERENCES.items():
        ref_id = values.get(field)
        if ref_id is not None:
            ref = db.get(model, ref_id)
            if ref is None or not ref.is_active:
                raise AppError(
                    422, "REFERENCE_INACTIVE", f"{field} {ref_id} is missing or inactive", field
                )


def customer_for_shipper(db: Session, shipper_id: int) -> Customer:
    """The shipper is the customer (Q62): reports group by `customer`, so every shipper maps to
    the customer row with the same name (case-insensitive), created on first use."""
    name = db.get(Party, shipper_id).name.strip()[:200]
    customer = db.scalar(select(Customer).where(func.lower(Customer.name) == name.lower()))
    if customer is None:
        customer = Customer(name=name)
        db.add(customer)
        db.flush()
    return customer


def _check_incoterm(hawb: Hawb, changes: dict) -> None:
    """DDP/DDU belong to PP shipments only (Q62). Moving a shipment off PP clears it; moving it
    to PP, or setting it, needs a value. Unrelated edits of an old PP row without one are fine."""
    term = changes.get("freight_term", hawb.freight_term)
    incoterm = changes.get("incoterm", hawb.incoterm)
    touched = "freight_term" in changes or "incoterm" in changes
    if term != "PP":
        if "incoterm" in changes and changes["incoterm"] is not None:
            raise AppError(422, "VALIDATION_ERROR", "incoterm is only for PP shipments", "incoterm")
        changes["incoterm"] = None
    elif touched and incoterm is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "incoterm (DDP or DDU) is required for a PP shipment",
            "incoterm",
        )


def _derive_on_update(hawb: Hawb, changes: dict, new_lines: list[dict] | None) -> None:
    """A HAWB with dimension lines has its weight and pieces computed (Q62); one without
    (old imports) keeps typing them. Sending dimension lines to an old row switches it over.
    `af` is always typed (Q65)."""
    if not hawb.dimensions and new_lines is None:
        return
    for field in ("chargeable_kg", "pieces"):
        if field in changes:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                f"{field} is computed from the dimension lines",
                field,
            )
    if new_lines is None:
        return
    rate = changes.get("selling_rate", hawb.selling_rate)
    if rate is None or rate <= 0:
        raise AppError(422, "VALIDATION_ERROR", "selling_rate is required", "selling_rate")
    changes.update(derive_weights(new_lines, rate))
    changes["_new_lines"] = new_lines


def check_consignee_postal(
    db: Session, consignee_id: int | None, new_postal: str | None = None
) -> None:
    """A HAWB's consignee must have a postal code (Q62). Old consignees without one are filled
    in the first time they are used on a HAWB, so this runs on create and when the consignee
    changes, never on an unrelated edit. A `new_postal` sent with the HAWB counts as the code
    (the schema already checked its format)."""
    if new_postal and consignee_id is not None and db.get(Party, consignee_id) is not None:
        return
    party = db.get(Party, consignee_id) if consignee_id is not None else None
    if party is None or not party.postal_code or not re.match(POSTAL_PATTERN, party.postal_code):
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "The consignee needs a postal code (3-10 letters, digits, spaces or hyphens)",
            "consignee_id",
        )


def _link_inquiry(db: Session, hawb_no: str, inquiry_id: int) -> Inquiry:
    """Validate an inquiry can be linked to `hawb_no` (04-api §4.5, §4.7). Caller sets WON."""
    inquiry = db.get(Inquiry, inquiry_id)
    if inquiry is None:
        raise AppError(404, "NOT_FOUND", f"Inquiry {inquiry_id} does not exist", "inquiry_id")
    other = db.scalar(
        select(Hawb.hawb_no).where(Hawb.inquiry_id == inquiry_id, Hawb.hawb_no != hawb_no)
    )
    if other:
        raise AppError(
            409,
            "INQUIRY_ALREADY_LINKED",
            f"Inquiry {inquiry_id} is already linked to HAWB {other}",
            "inquiry_id",
        )
    return inquiry


def check_delivered_on(booking_date: date, delivered_on: date | None) -> None:
    if delivered_on and delivered_on < booking_date:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "The delivery date cannot be before the booking date",
            "delivered_on",
        )


def create_hawb(db: Session, data: dict, user: User) -> tuple[Hawb, list[CalcWarning]]:
    data = dict(data)
    hawb_no = data["hawb_no"]
    if db.get(Hawb, hawb_no):
        raise AppError(409, "HAWB_DUPLICATE", f"HAWB {hawb_no} already exists", "hawb_no")
    mawb = find_mawb(db, data.pop("mawb_no"))
    check_fee_rule(data["mawb_fee_overridden"], data["mawb_fee"])
    require_service(data["service"])
    check_delivered_on(data["booking_date"], data.get("delivered_on"))
    lines = data.pop("dimensions")
    data.update(derive_weights(lines, data["selling_rate"]))
    _check_fields(db, data)
    postal = data.pop("consignee_postal", None)
    check_consignee_postal(db, data.get("consignee_id"), postal)
    data["customer_id"] = customer_for_shipper(db, data["shipper_id"]).id
    inquiry = _link_inquiry(db, hawb_no, data["inquiry_id"]) if data.get("inquiry_id") else None

    if data["mawb_fee"] is None:
        data["mawb_fee"] = ZERO  # placeholder, replaced by the allocation below
    data.update(charges_from_service(db, data["service"], data["chargeable_kg"]))
    hawb = Hawb(
        **data,
        mawb_id=mawb.id,
        origin_charge=ZERO,
        hawb_fee=ZERO,
        freight_revenue=ZERO,
        profit=ZERO,
        created_by_user_id=user.id,
        updated_by_user_id=user.id,
    )
    hawb.dimensions = [HawbDimension(line_no=n, **line) for n, line in enumerate(lines, 1)]
    with transaction(db):
        if postal:
            db.get(Party, data["consignee_id"]).postal_code = postal
        db.add(hawb)
        db.flush()
        if inquiry is not None:
            inquiry.status = "WON"
        warnings = recalculate_mawb(db, mawb)
    return get_hawb(db, hawb_no), warnings


def update_hawb(
    db: Session, hawb_no: str, changes: dict, user: User
) -> tuple[Hawb, list[CalcWarning]]:
    hawb = get_hawb(db, hawb_no)
    changes = dict(changes)
    if "delivered_on" in changes or "booking_date" in changes:
        check_delivered_on(
            changes.get("booking_date", hawb.booking_date),
            changes.get("delivered_on", hawb.delivered_on),
        )
    old_mawb = hawb.mawb
    old_inquiry_id = hawb.inquiry_id
    inquiry_changing = "inquiry_id" in changes and changes["inquiry_id"] != old_inquiry_id
    new_inquiry = (
        _link_inquiry(db, hawb_no, changes["inquiry_id"])
        if inquiry_changing and changes["inquiry_id"] is not None
        else None
    )

    overridden = changes.get("mawb_fee_overridden", hawb.mawb_fee_overridden)
    if "mawb_fee" in changes:
        fee = changes["mawb_fee"]
    else:
        fee = hawb.mawb_fee if overridden and hawb.mawb_fee_overridden else None
    if "mawb_fee_overridden" in changes or "mawb_fee" in changes:
        check_fee_rule(overridden, fee)
    new_mawb = find_mawb(db, changes.pop("mawb_no")) if "mawb_no" in changes else old_mawb
    _check_fields(db, changes)
    postal = changes.pop("consignee_postal", None)
    if postal or ("consignee_id" in changes and changes["consignee_id"] != hawb.consignee_id):
        check_consignee_postal(db, changes.get("consignee_id", hawb.consignee_id), postal)
    new_lines = changes.pop("dimensions", None)
    _derive_on_update(hawb, changes, new_lines)
    _check_incoterm(hawb, changes)
    if "shipper_id" in changes and changes["shipper_id"] != hawb.shipper_id:
        changes["customer_id"] = customer_for_shipper(db, changes["shipper_id"]).id
    # Charges always track the current service default on every save (developer request,
    # 2026-10-02) — except legacy rows, whose pu/fuel/etc hold historical, pre-this-system
    # values (05-frontend.md §5: "PU holds the old total origin charge") and must never be
    # silently rewritten by an unrelated edit.
    if not hawb.is_legacy:
        new_service = changes.get("service", hawb.service)
        new_kg = changes.get("chargeable_kg", hawb.chargeable_kg)
        require_service(new_service)
        changes.update(charges_from_service(db, new_service, new_kg))

    new_lines = changes.pop("_new_lines", None)
    with transaction(db):
        if postal:
            db.get(Party, changes.get("consignee_id", hawb.consignee_id)).postal_code = postal
        if new_lines is not None:
            hawb.dimensions.clear()
            db.flush()  # delete the old lines before the new ones reuse their line numbers
            hawb.dimensions = [
                HawbDimension(line_no=n, **line) for n, line in enumerate(new_lines, 1)
            ]
        for name, value in changes.items():
            setattr(hawb, name, value)
        if "mawb_fee_overridden" in changes or "mawb_fee" in changes:
            hawb.mawb_fee = fee if overridden else ZERO
        hawb.mawb_id = new_mawb.id
        hawb.updated_by_user_id = user.id
        db.flush()
        if inquiry_changing:
            if old_inquiry_id is not None:
                old_inquiry = db.get(Inquiry, old_inquiry_id)
                if old_inquiry is not None:
                    old_inquiry.status = "PIPELINE"
            if new_inquiry is not None:
                new_inquiry.status = "WON"
        warnings = recalculate_mawb(db, new_mawb)
        if new_mawb.id != old_mawb.id:
            warnings += recalculate_mawb(db, old_mawb)
    return get_hawb(db, hawb_no), warnings


def delete_hawb(db: Session, hawb_no: str) -> None:
    hawb = get_hawb(db, hawb_no)
    mawb = hawb.mawb
    inquiry_id = hawb.inquiry_id
    with transaction(db):
        db.delete(hawb)
        db.flush()
        if inquiry_id is not None:
            inquiry = db.get(Inquiry, inquiry_id)
            if inquiry is not None:
                inquiry.status = "PIPELINE"
        recalculate_mawb(db, mawb)


SORTS = {
    "booking_date": (Hawb.booking_date.asc(), Hawb.hawb_no.asc()),
    "-booking_date": (Hawb.booking_date.desc(), Hawb.hawb_no.asc()),
    "profit": (Hawb.profit.asc(), Hawb.hawb_no.asc()),
    "-profit": (Hawb.profit.desc(), Hawb.hawb_no.asc()),
}


@dataclass
class HawbFilters:
    q: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    customer_id: int | None = None
    destination_airport_id: int | None = None
    country_code: str | None = None
    airline_id: int | None = None
    ae_id: int | None = None
    product_id: int | None = None
    direction: str | None = None
    freight_term: str | None = None
    incoterm: str | None = None
    service: str | None = None
    is_legacy: bool | None = None
    profit_negative: bool | None = None
    sort: str = "-booking_date"


def filtered_query(f: HawbFilters):
    stmt = (
        select(Hawb)
        .join(Mawb, Hawb.mawb_id == Mawb.id)
        .join(Customer, Hawb.customer_id == Customer.id)
        .join(Airport, Hawb.destination_airport_id == Airport.id)
    )
    if f.q:
        stmt = stmt.where(
            or_(
                Hawb.hawb_no.icontains(f.q, autoescape=True),
                Mawb.mawb_no.icontains(f.q, autoescape=True),
                Customer.name.icontains(f.q, autoescape=True),
            )
        )
    conditions = [
        (f.date_from, lambda v: Hawb.booking_date >= v),
        (f.date_to, lambda v: Hawb.booking_date <= v),
        (f.customer_id, lambda v: Hawb.customer_id == v),
        (f.destination_airport_id, lambda v: Hawb.destination_airport_id == v),
        (f.country_code, lambda v: Airport.country_code == v.strip().upper()),
        (f.airline_id, lambda v: Mawb.airline_id == v),
        (f.ae_id, lambda v: Hawb.ae_id == v),
        (f.product_id, lambda v: Hawb.product_id == v),
        (f.direction, lambda v: Hawb.direction == v),
        (f.freight_term, lambda v: Hawb.freight_term == v),
        (f.incoterm, lambda v: Hawb.incoterm == v),
        (f.service, lambda v: Hawb.service == v),
        (f.is_legacy, lambda v: Hawb.is_legacy.is_(v)),
    ]
    for value, condition in conditions:
        if value is not None:
            stmt = stmt.where(condition(value))
    if f.profit_negative:
        stmt = stmt.where(Hawb.profit < 0)
    return stmt.order_by(*SORTS[f.sort])


def list_hawbs(db: Session, f: HawbFilters, params: PageParams) -> tuple[list[HawbOut], int]:
    rows, total = paginate(db, filtered_query(f), params, options=LOAD_OPTIONS)
    counts = console_counts(db, {h.mawb_id for h in rows})
    return [to_out(h, counts) for h in rows], total


def all_hawbs(db: Session, f: HawbFilters) -> list[HawbOut]:
    rows = db.scalars(filtered_query(f).options(*LOAD_OPTIONS)).unique().all()
    counts = console_counts(db, {h.mawb_id for h in rows})
    return [to_out(h, counts) for h in rows]
