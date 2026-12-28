from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, id_column
from app.models.inquiry import Inquiry
from app.models.user import User


class RateQuote(Base):
    """A calculator quote shared with a customer (Q67). Never edited: a change is a new row."""

    __tablename__ = "rate_quotes"
    __table_args__ = (CheckConstraint("country = 'US'", name="country"),)

    id: Mapped[int] = id_column()
    inquiry_id: Mapped[int] = mapped_column(ForeignKey("inquiries.id"), index=True)
    country: Mapped[str] = mapped_column(String(2))
    inputs: Mapped[dict] = mapped_column(JSONB)  # what was typed, for "copy to calculator"
    lines: Mapped[list] = mapped_column(JSONB)  # breakdown as quoted; money as strings
    chargeable_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))

    inquiry: Mapped[Inquiry] = relationship()
    created_by: Mapped[User] = relationship()
