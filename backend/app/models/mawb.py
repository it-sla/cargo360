from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.airline import Airline
from app.models.airport import Airport
from app.models.base import Base, id_column


class Mawb(Base):
    __tablename__ = "mawbs"
    __table_args__ = (
        CheckConstraint(r"mawb_no ~ '^\d{3}-\d{8}$'", name="mawb_no_format"),
        CheckConstraint("total_cost >= 0", name="total_cost_nonneg"),
    )

    id: Mapped[int] = id_column()
    mawb_no: Mapped[str] = mapped_column(String(12), unique=True)
    airline_id: Mapped[int] = mapped_column(ForeignKey("airlines.id"))
    origin_airport_id: Mapped[int] = mapped_column(ForeignKey("airports.id"))
    destination_airport_id: Mapped[int | None] = mapped_column(ForeignKey("airports.id"))
    flight_date: Mapped[date | None]
    total_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    notes: Mapped[str | None] = mapped_column(Text)
    consignee_address: Mapped[str | None] = mapped_column(Text)
    postal_code: Mapped[str | None] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    airline: Mapped[Airline] = relationship()
    origin_airport: Mapped[Airport] = relationship(foreign_keys=[origin_airport_id])
    destination_airport: Mapped[Airport | None] = relationship(
        foreign_keys=[destination_airport_id]
    )
