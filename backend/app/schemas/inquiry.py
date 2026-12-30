from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.calc import UsRatesIn
from app.schemas.common import KgIn, Money, ORMModel
from app.schemas.hawb import (
    AeRef,
    DimensionIn,
    Direction,
    FreightTerm,
    Incoterm,
    RateIn,
    Service,
    WonType,
)
from app.schemas.masters import PostalCode
from app.schemas.mawb import AirlineRef, AirportRef, NamedRef

LostReason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class InquiryQuoteIn(UsRatesIn):
    """The calculator boxes on the inquiry form (Q73). The term and weight are the inquiry's own
    `service` and `dimensions` / `chargeable_kg`."""

    model_config = ConfigDict(extra="forbid")

    country: Literal["US"] = "US"


class InquiryIn(BaseModel):
    """Fields from 03-data-model.md §3.10 except status (always INQUIRY on create)."""

    inquiry_date: date
    direction: Direction
    ae_id: int | None = None
    customer_id: int | None = None
    shipper_text: str | None = None
    consignee_text: str | None = None
    destination_airport_id: int | None = None
    product_id: int | None = None
    airline_id: int | None = None
    chargeable_kg: KgIn | None = None
    pieces: int | None = Field(None, ge=0)
    freight_term: FreightTerm | None = None
    service: Service | None = None
    incoterm: Incoterm | None = None
    consignee_postal: PostalCode | None = None
    # when given, chargeable_kg and pieces are computed from the lines, as on a HAWB
    dimensions: list[DimensionIn] | None = Field(None, min_length=1)
    won_type: WonType = "LOCAL"
    offered_rate: RateIn | None = None  # null with a `quote`: the quote's per kg
    quote: InquiryQuoteIn | None = None
    remarks: str | None = None

    @model_validator(mode="after")
    def _shipper_required(self):
        if self.customer_id is None and not (self.shipper_text or "").strip():
            raise ValueError("Shipper is required")
        return self


class InquiryPatch(BaseModel):
    """Editable fields; status only moves via the stage endpoints or a HAWB link (04-api §4.7)."""

    model_config = ConfigDict(extra="forbid")

    inquiry_date: date = None
    direction: Direction = None
    ae_id: int | None = None
    customer_id: int | None = None
    shipper_text: str | None = None
    consignee_text: str | None = None
    destination_airport_id: int | None = None
    product_id: int | None = None
    airline_id: int | None = None
    chargeable_kg: KgIn | None = None
    pieces: int | None = Field(None, ge=0)
    freight_term: FreightTerm = None
    service: Service | None = None
    incoterm: Incoterm | None = None
    consignee_postal: PostalCode | None = None
    # when given, chargeable_kg and pieces are computed from the lines, as on a HAWB
    dimensions: list[DimensionIn] | None = Field(None, min_length=1)
    won_type: WonType = None
    offered_rate: RateIn | None = None  # null with a `quote`: the quote's per kg
    quote: InquiryQuoteIn | None = None
    remarks: str | None = None


class LostIn(BaseModel):
    lost_reason: LostReason


class InquiryOut(ORMModel):
    id: int
    inquiry_date: date
    direction: str
    ae: AeRef | None
    customer: NamedRef | None
    shipper_text: str | None
    consignee_text: str | None
    destination_airport: AirportRef | None
    product: NamedRef | None
    airline: AirlineRef | None
    chargeable_kg: Money | None
    pieces: int | None
    freight_term: str | None
    service: str | None
    incoterm: str | None
    consignee_postal: str | None
    dimensions: list[dict] | None
    won_type: str
    offered_rate: Money | None
    status: str
    lost_reason: str | None
    hawb_no: str | None
    days_open: int | None  # calendar days since inquiry_date, only while it is still open
    remarks: str | None
    created_at: datetime
    updated_at: datetime


class InquiryDetail(InquiryOut):
    """One inquiry, plus the saved parties whose name is exactly its shipper/consignee text."""

    shipper_party: NamedRef | None = None
    consignee_party: NamedRef | None = None
    quote_inputs: dict | None = None  # the latest saved quote's boxes, to change them again


class InquiryCounts(BaseModel):
    INQUIRY: int = 0
    PIPELINE: int = 0
    WON: int = 0
    LOST: int = 0
    needs_entry: int = 0


class PipelineAges(BaseModel):
    """How many pipeline inquiries have waited this many days (before the `age` filter)."""

    d0_7: int = 0
    d8_30: int = 0
    d31_90: int = 0
    d90_plus: int = 0


class PipelineCustomer(BaseModel):
    customer: str | None
    count: int
    chargeable_kg: Money
    oldest_days: int
    newest_days: int
    inquiries: list[InquiryOut]


class PipelineBoard(BaseModel):
    total: int
    chargeable_kg: Money
    ages: PipelineAges
    groups: list[PipelineCustomer]
