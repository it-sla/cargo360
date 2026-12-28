from pydantic import BaseModel

from app.schemas.common import Money, MoneyIn, ORMModel, PerKgRate, PerKgRateIn


class ServiceChargeDefaultIn(BaseModel):
    pu_rate_per_kg: PerKgRateIn
    pu_min: MoneyIn
    tc_rate_per_kg: PerKgRateIn
    tc_min: MoneyIn
    c16: MoneyIn
    c79: MoneyIn
    c90: MoneyIn


class ServiceChargeDefaultOut(ORMModel):
    service: str
    pu_rate_per_kg: PerKgRate
    pu_min: Money
    tc_rate_per_kg: PerKgRate
    tc_min: Money
    c16: Money
    c79: Money
    c90: Money
