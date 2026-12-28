from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, model_validator

from app.schemas.calc import UsLine, UsQuoteIn
from app.schemas.common import Money, ORMModel

CustomerName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
]


class QuoteIn(BaseModel):
    """Save a quote onto an inquiry, or onto a new one for `customer_name` (Q67).

    No amounts are accepted: the server recalculates from the inputs."""

    country: Literal["US"] = "US"
    quote: UsQuoteIn
    inquiry_id: int | None = None
    customer_name: CustomerName | None = None

    @model_validator(mode="after")
    def _one_target(self):
        if (self.inquiry_id is None) == (self.customer_name is None):
            raise ValueError("Give either an inquiry or a customer name")
        return self


class QuoteOut(ORMModel):
    id: int
    inquiry_id: int
    inquiry_status: str
    customer_name: str | None
    country: str
    inputs: dict
    lines: list[UsLine]
    chargeable_kg: Money
    total: Money
    per_kg: Money
    created_at: datetime
    created_by: str
