import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.schemas.common import KgIn, Money, MoneyIn, ORMModel
from app.schemas.masters import PostalCode
from app.schemas.mawb import MAWB_NO_PATTERN, AirlineRef, AirportRef, NamedRef

# Trimmed and upper-cased first (02-business-rules §5); the pattern check runs before the
# case conversion inside pydantic, so it accepts lowercase letters too.
HawbNo = Annotated[
    str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[0-9A-Za-z]{6,20}$")
]
# New HAWBs: 10 characters, either 10 digits or 9 digits + T (Q62; the 65 T numbers in the
# imported data are all 9 digits + T). Old imported numbers keep the
# looser HawbNo shape above. The tests switch this off (conftest) because they use readable
# labels like HAWB000001; tests/test_hawbs.py turns it back on for the rule itself.
STRICT_NEW_HAWB_NO = True
_NEW_HAWB_NO = re.compile(r"^([0-9]{10}|[0-9]{9}T)$")
MawbNo = Annotated[str, StringConstraints(strip_whitespace=True, pattern=MAWB_NO_PATTERN)]
RateIn = Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=2)]
# The selling rate drives `af` (Q62), so a new HAWB needs one above zero.
SellingRateIn = Annotated[Decimal, Field(gt=0, max_digits=8, decimal_places=2)]
CmIn = Annotated[Decimal, Field(gt=0, max_digits=8, decimal_places=2)]

Direction = Literal["EXPORT", "IMPORT"]
FreightTerm = Literal["PP", "FC", "IFC"]
Service = Literal["DTD", "DTA", "ATD", "ATA"]
WonType = Literal["LOCAL", "NOMINATED"]
Incoterm = Literal["DDP", "DDU"]

ZERO = Decimal("0.00")


class DimensionIn(BaseModel):
    """One dimension line (Q62): `pieces` boxes of L × B × H cm weighing `actual_kg` together."""

    pieces: int = Field(ge=1)
    length_cm: CmIn
    breadth_cm: CmIn
    height_cm: CmIn
    actual_kg: KgIn


class DimensionOut(ORMModel):
    line_no: int
    pieces: int
    length_cm: Money
    breadth_cm: Money
    height_cm: Money
    actual_kg: Money


class HawbIn(BaseModel):
    """`pu`/`tc`/`c16`/`c79`/`c90` are not accepted here — the backend always computes them
    from the HAWB's `service` and `chargeable_kg` via the admin-configured `/charge-defaults`
    row (02-business-rules.md §5.1.1): staff can no longer type a per-shipment value for them.
    `af` is typed by staff and already includes any fuel (Q65): there is no `fuel` input."""

    model_config = ConfigDict(extra="forbid")

    hawb_no: HawbNo
    mawb_no: MawbNo
    booking_date: date
    direction: Direction
    freight_term: FreightTerm
    service: Service | None = None
    won_type: WonType = "LOCAL"
    incoterm: Incoterm | None = None  # PP shipments only, and required for them (Q62)
    shipper_id: int  # the shipper is the customer (Q62); `customer` is derived from it
    consignee_id: int
    destination_airport_id: int
    product_id: int | None = None
    ae_id: int | None = None
    # `chargeable_kg`, `actual_kg`, `volumetric_kg` and `pieces` are computed from the
    # dimension lines (calc.chargeable_weight, Q62). `af` is typed (Q65).
    dimensions: list[DimensionIn] = Field(min_length=1)
    selling_rate: SellingRateIn
    af: MoneyIn
    mawb_fee_overridden: bool = False
    mawb_fee: MoneyIn | None = None
    inquiry_id: int | None = None
    remarks: str | None = None
    delivered_on: date | None = None
    # saved onto the consignee in the same transaction as the HAWB (Q62), so a failed save
    # never leaves a half-done change on the party
    consignee_postal: PostalCode | None = None

    @model_validator(mode="after")
    def _incoterm_goes_with_pp(self):
        if self.freight_term == "PP" and self.incoterm is None:
            raise ValueError("incoterm (DDP or DDU) is required for a PP shipment")
        if self.freight_term != "PP" and self.incoterm is not None:
            raise ValueError("incoterm is only for PP shipments")
        return self

    @field_validator("hawb_no")
    @classmethod
    def _ten_digits_and_optional_t(cls, v: str) -> str:
        if STRICT_NEW_HAWB_NO and not _NEW_HAWB_NO.match(v):
            raise ValueError("HAWB no. must be 10 characters: 10 digits, or 9 digits followed by T")
        return v


class HawbPatch(BaseModel):
    """Partial HawbIn. `hawb_no` cannot change. Fields that are NOT NULL in the database are
    typed without None, so an explicit null is rejected while an omitted field is untouched.
    No `pu`/`tc`/`c16`/`c79`/`c90` — see HawbIn's docstring."""

    model_config = ConfigDict(extra="forbid")

    mawb_no: MawbNo = None
    booking_date: date = None
    direction: Direction = None
    freight_term: FreightTerm = None
    service: Service | None = None
    won_type: WonType = None
    incoterm: Incoterm | None = None
    shipper_id: int = None
    consignee_id: int = None
    destination_airport_id: int = None
    product_id: int | None = None
    ae_id: int | None = None
    # A row with dimension lines gets chargeable_kg / pieces computed (sending them is a
    # 422); a row without (old imports) keeps editing them directly. `af` is always typed.
    dimensions: list[DimensionIn] = Field(None, min_length=1)
    chargeable_kg: KgIn = None
    pieces: int = Field(None, ge=0)
    selling_rate: RateIn | None = None
    af: MoneyIn = None
    fuel: MoneyIn = None
    mawb_fee_overridden: bool = None
    mawb_fee: MoneyIn | None = None
    inquiry_id: int | None = None
    remarks: str | None = None
    delivered_on: date | None = None
    # saved onto the consignee in the same transaction as the HAWB (Q62), so a failed save
    # never leaves a half-done change on the party
    consignee_postal: PostalCode | None = None


class AeRef(ORMModel):
    id: int
    initials: str


class HawbOut(ORMModel):
    """Field order is the contract (04-api §4.5.1) and is also the Excel column order."""

    hawb_no: str
    mawb_no: str
    airline: AirlineRef
    booking_date: date
    direction: str
    freight_term: str
    service: str | None
    won_type: str
    incoterm: str | None
    customer: NamedRef
    shipper: NamedRef | None
    consignee: NamedRef | None
    destination_airport: AirportRef
    country_code: str | None
    product: NamedRef | None
    ae: AeRef | None
    chargeable_kg: Money
    actual_kg: Money | None
    volumetric_kg: Money | None
    pieces: int
    selling_rate: Money | None
    af: Money
    fuel: Money
    pu: Money
    tc: Money
    c16: Money
    c79: Money
    c90: Money
    origin_charge: Money
    hawb_fee: Money
    freight_revenue: Money
    mawb_fee: Money
    mawb_fee_overridden: bool
    profit: Money
    our_profit: Money | None
    ups_share: Money | None
    margin_pct: Money | None
    profit_per_kg: Money
    cost_per_kg: Money
    sell_rate_per_kg: Money
    is_console: bool
    is_legacy: bool
    inquiry_id: int | None
    remarks: str | None
    created_at: datetime
    updated_at: datetime
    dimensions: list[DimensionOut]
    delivered_on: date | None
    delivery_overdue: bool
    delivery_business_days: int | None  # Mon-Fri days from booking to delivery
