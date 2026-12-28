from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.schemas.common import Money, ORMModel


def _text(max_length: int, upper: bool = False, pattern: str | None = None):
    return Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            to_upper=upper,
            min_length=1,
            max_length=max_length,
            pattern=pattern,
        ),
    ]


# Postal code (Q62): a plain entry with light checks, 3-10 letters/digits, spaces or hyphens.
POSTAL_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9 \-]{1,8}[A-Za-z0-9]$"
PostalCode = _text(10, pattern=POSTAL_PATTERN)

# Case conversion runs after the pattern check, so the patterns accept both cases.
IataCode = _text(3, upper=True, pattern=r"^[A-Za-z0-9]{2,3}$")
AwbPrefix = _text(3, pattern=r"^[0-9]{3}$")
AirportCode = _text(3, upper=True, pattern=r"^[A-Za-z]{3}$")
CountryCode = _text(2, upper=True, pattern=r"^[A-Za-z]{2}$")
Initials = _text(5, upper=True)


class Patch(BaseModel):
    """Base for PATCH bodies: only the fields sent are changed, unknown fields are rejected.

    Fields that are NOT NULL in the database are typed without None, so an explicit
    null is a validation error while an omitted field simply keeps its default of None.
    """

    model_config = ConfigDict(extra="forbid")

    is_active: bool = None


class AirlineIn(BaseModel):
    iata_code: IataCode
    name: _text(100)
    awb_prefix: AwbPrefix


class AirlinePatch(Patch):
    iata_code: IataCode = None
    name: _text(100) = None
    awb_prefix: AwbPrefix = None


class AirlineOut(ORMModel):
    id: int
    iata_code: str
    name: str
    awb_prefix: str
    is_active: bool


class AirportIn(BaseModel):
    code: AirportCode
    city: _text(100) | None = None
    country_code: CountryCode | None = None


class AirportPatch(Patch):
    code: AirportCode = None
    city: _text(100) | None = None
    country_code: CountryCode | None = None


class AirportOut(ORMModel):
    id: int
    code: str
    city: str | None
    country_code: str | None
    is_active: bool


class ProductIn(BaseModel):
    name: _text(100, upper=True)


class ProductPatch(Patch):
    name: _text(100, upper=True) = None


class ProductOut(ORMModel):
    id: int
    name: str
    is_active: bool


class CustomerIn(BaseModel):
    name: _text(200)


class CustomerPatch(Patch):
    name: _text(200) = None


class CustomerOut(ORMModel):
    id: int
    name: str
    is_active: bool


class CustomerMergeIn(BaseModel):
    merge_id: int


class CustomerMergeOut(BaseModel):
    kept: CustomerOut
    merged: CustomerOut
    hawbs_reassigned: int
    inquiries_reassigned: int


class CustomerSummaryHawb(ORMModel):
    hawb_no: str
    booking_date: date
    freight_revenue: Money


class CustomerSummaryOut(BaseModel):
    shipments: int
    recent: list[CustomerSummaryHawb]


class CustomerDuplicatePair(BaseModel):
    a: CustomerOut
    b: CustomerOut
    score: float


class CustomerDuplicateCandidatesOut(BaseModel):
    pairs: list[CustomerDuplicatePair]


class CustomerNameRow(BaseModel):
    id: int
    name: str
    shipments: int


class CustomerDuplicateGroupsOut(BaseModel):
    groups: list[list[CustomerNameRow]]
    check: list[list[CustomerNameRow]]


class PartyIn(BaseModel):
    name: _text(300)
    address: str | None = None
    postal_code: PostalCode | None = None


class PartyPatch(Patch):
    name: _text(300) = None
    address: str | None = None
    postal_code: PostalCode | None = None


class PartyOut(ORMModel):
    id: int
    name: str
    address: str | None
    postal_code: str | None
    is_active: bool


class AccountExecutiveIn(BaseModel):
    initials: Initials
    full_name: _text(100) | None = None
    user_id: int | None = None


class AccountExecutivePatch(Patch):
    initials: Initials = None
    full_name: _text(100) | None = None
    user_id: int | None = None


class AccountExecutiveOut(ORMModel):
    id: int
    initials: str
    full_name: str | None
    user_id: int | None
    is_active: bool
