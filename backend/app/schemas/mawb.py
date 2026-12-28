from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import Path
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.schemas.common import Money, MoneyIn, ORMModel

MAWB_NO_PATTERN = r"^[0-9]{3}-[0-9]{8}$"
MawbNo = Annotated[str, StringConstraints(strip_whitespace=True, pattern=MAWB_NO_PATTERN)]
MawbNoPath = Annotated[str, Path(pattern=MAWB_NO_PATTERN)]


class AirlineRef(ORMModel):
    id: int
    iata_code: str
    name: str


class AirportRef(ORMModel):
    id: int
    code: str


class NamedRef(ORMModel):
    id: int
    name: str


class HawbSummary(ORMModel):
    hawb_no: str
    booking_date: date
    customer: NamedRef
    destination_airport: AirportRef
    chargeable_kg: Money
    freight_revenue: Money
    mawb_fee: Money
    mawb_fee_overridden: bool
    profit: Money


class MawbOut(ORMModel):
    id: int
    mawb_no: str
    airline: AirlineRef
    origin_airport: AirportRef
    destination_airport: AirportRef | None
    flight_date: date | None
    total_cost: Money
    notes: str | None
    consignee_address: str | None
    postal_code: str | None
    is_console: bool
    hawb_count: int
    total_chargeable_kg: Money
    total_freight_revenue: Money
    total_profit: Money
    allocated_total: Money


class MawbDetail(MawbOut):
    hawbs: list[HawbSummary]


class MawbIn(BaseModel):
    mawb_no: MawbNo
    destination_airport_id: int  # the gateway, typed by staff (Q65)
    flight_date: date | None = None
    total_cost: MoneyIn
    notes: str | None = None
    consignee_address: str | None = None
    postal_code: str | None = None


class MawbPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination_airport_id: int = None
    flight_date: date | None = None
    total_cost: MoneyIn = None
    notes: str | None = None
    consignee_address: str | None = None
    postal_code: str | None = None


class MawbLookup(BaseModel):
    exists: bool
    mawb: MawbOut | None
    airline_guess: AirlineRef | None


ZERO = Decimal("0.00")
