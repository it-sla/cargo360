from decimal import Decimal
from typing import Annotated, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel, ConfigDict, Field, PlainSerializer
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

T = TypeVar("T")

# Output: JSON string with exactly 2 decimals ("1234.50").
Money = Annotated[Decimal, PlainSerializer(lambda d: f"{d:.2f}", return_type=str, when_used="json")]
# Input: non-negative, max 2 decimals, fits NUMERIC(12,2) (max 9,999,999,999.99).
MoneyIn = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
# Input: kg, NUMERIC(10,2).
KgIn = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]

# A per-kg charge rate (e.g. 0.09), NUMERIC(8,4) — needs more precision than Money.
PerKgRate = Annotated[
    Decimal, PlainSerializer(lambda d: f"{d:.4f}", return_type=str, when_used="json")
]
PerKgRateIn = Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=4)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class Warning_(ORMModel):
    code: str
    message: str
    hawb_no: str | None = None


class WithWarnings(BaseModel, Generic[T]):
    data: T
    warnings: list[Warning_]


class PageParams:
    def __init__(
        self,
        page: int = Query(1, ge=1),
        page_size: int = Query(50, ge=1, le=200),
    ):
        self.page = page
        self.page_size = page_size


def paginate(
    db: Session, stmt: Select, params: PageParams, options: tuple = ()
) -> tuple[list, int]:
    """`options` (eager loading) apply to the page query only, not to the count."""
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    page_stmt = stmt.options(*options).limit(params.page_size)
    rows = db.scalars(page_stmt.offset((params.page - 1) * params.page_size)).unique().all()
    return list(rows), total
