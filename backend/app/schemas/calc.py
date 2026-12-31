from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import KgIn, Money, MoneyIn, Warning_
from app.schemas.hawb import DimensionIn, HawbNo, MawbNo, RateIn, Service
from app.schemas.masters import AirportCode

ZERO = Decimal("0.00")


class PreviewIn(BaseModel):
    """Either `dimensions` (+ `selling_rate`) for new-style rows, where the chargeable weight is
    computed (Q62), or `chargeable_kg` for old imported rows. `af` is always typed (Q65)."""

    mawb_no: MawbNo
    hawb_no: HawbNo
    dimensions: list[DimensionIn] | None = Field(None, min_length=1)
    selling_rate: RateIn | None = None
    chargeable_kg: KgIn | None = None
    service: Service
    af: MoneyIn = ZERO
    fuel: MoneyIn = ZERO
    mawb_fee_overridden: bool = False
    mawb_fee: MoneyIn | None = None
    total_cost: MoneyIn | None = None  # only used when the MAWB does not exist yet

    @model_validator(mode="after")
    def _weight_source(self):
        if self.dimensions is None and self.chargeable_kg is None:
            raise ValueError("give dimensions or chargeable_kg")
        return self


class SellingIn(BaseModel):
    """Weight and selling total before a MAWB or HAWB exists (the inquiry form, Q72)."""

    dimensions: list[DimensionIn] | None = Field(None, min_length=1)
    chargeable_kg: KgIn | None = None
    selling_rate: RateIn | None = None

    @model_validator(mode="after")
    def _weight_source(self):
        if self.dimensions is None and self.chargeable_kg is None:
            raise ValueError("give dimensions or chargeable_kg")
        return self


class SellingOut(BaseModel):
    actual_kg: Money | None
    volumetric_kg: Money | None
    chargeable_kg: Money
    selling_total: Money | None


class PreviewHawb(BaseModel):
    # pu/tc/c16/c79/c90: the computed charge lines for `service`/`chargeable_kg` — the
    # frontend displays these rather than computing them (CLAUDE.md R4).
    chargeable_kg: Money
    actual_kg: Money | None
    volumetric_kg: Money | None
    af: Money
    selling_total: Money | None
    pu: Money
    tc: Money
    c16: Money
    c79: Money
    c90: Money
    origin_charge: Money
    hawb_fee: Money
    freight_revenue: Money
    mawb_fee: Money
    profit: Money
    our_profit: Money | None
    ups_share: Money | None
    margin_pct: Money | None
    profit_per_kg: Money
    cost_per_kg: Money
    sell_rate_per_kg: Money


class ConsoleRow(BaseModel):
    hawb_no: str
    chargeable_kg: Money
    mawb_fee: Money
    overridden: bool


class PreviewOut(BaseModel):
    hawb: PreviewHawb
    console: list[ConsoleRow]
    warnings: list[Warning_]


class UsRatesIn(BaseModel):
    """What is typed or ticked in the calculator, besides the service term and the weight."""

    zone: Literal["NORMAL", "B1", "B2", "B3"] = "NORMAL"
    af_per_kg: RateIn = Decimal("0")  # typed by hand
    margin_per_kg: RateIn = Decimal("0")
    surcharges: set[Literal["residential", "lift_gate", "forwarding"]] = set()


class UsQuoteIn(UsRatesIn):
    term: Literal["DTD", "DTA", "ATD"]
    chargeable_kg: KgIn | None = None  # typed, unless there are dimension lines
    dimensions: list[DimensionIn] = []
    destination: AirportCode | None = None  # the lane, KTM to here; does not change the price

    @model_validator(mode="after")
    def _weight_source(self):
        if self.chargeable_kg is None and not self.dimensions:
            raise ValueError("Give the chargeable kg or the dimension lines")
        return self


class UsLine(BaseModel):
    code: str
    label: str
    amount: Money
    per_kg: Money


class UsTotals(BaseModel):
    amount: Money
    margin: Money
    total: Money
    per_kg: Money


class UsQuoteOut(BaseModel):
    lines: list[UsLine]
    totals: UsTotals
    chargeable_kg: Money
    actual_kg: Money | None = None
    volumetric_kg: Money | None = None
