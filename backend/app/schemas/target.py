from datetime import date
from typing import Annotated

from fastapi import Path
from pydantic import BaseModel

from app.schemas.common import Money, MoneyIn, ORMModel

MonthPath = Annotated[str, Path(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


class MonthlyTargetIn(BaseModel):
    grate_target: MoneyIn
    weight_target_kg: MoneyIn


class MonthlyTargetOut(ORMModel):
    month: date
    grate_target: Money
    weight_target_kg: Money
