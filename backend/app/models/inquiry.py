from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.account_executive import AccountExecutive
from app.models.airline import Airline
from app.models.airport import Airport
from app.models.base import (
    DIRECTIONS,
    FREIGHT_TERMS,
    INQUIRY_STATUSES,
    SERVICES,
    WON_TYPES,
    Base,
    id_column,
    in_list,
)
from app.models.customer import Customer
from app.models.product import Product


class Inquiry(Base):
    __tablename__ = "inquiries"
    __table_args__ = (
        CheckConstraint(in_list("direction", DIRECTIONS), name="direction"),
        CheckConstraint(in_list("freight_term", FREIGHT_TERMS), name="freight_term"),
        CheckConstraint(in_list("service", SERVICES), name="service"),
        CheckConstraint(in_list("won_type", WON_TYPES), name="won_type"),
        CheckConstraint(in_list("status", INQUIRY_STATUSES), name="status"),
        CheckConstraint("incoterm IN ('DDP', 'DDU')", name="incoterm"),
        CheckConstraint("chargeable_kg > 0", name="chargeable_kg_positive"),
        CheckConstraint("pieces >= 0", name="pieces_nonneg"),
        CheckConstraint("status <> 'LOST' OR lost_reason IS NOT NULL", name="lost_reason_required"),
    )

    id: Mapped[int] = id_column()
    inquiry_date: Mapped[date]
    direction: Mapped[str] = mapped_column(String(6))
    ae_id: Mapped[int | None] = mapped_column(ForeignKey("account_executives.id"))
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"))
    shipper_text: Mapped[str | None] = mapped_column(String(300))
    consignee_text: Mapped[str | None] = mapped_column(String(300))
    destination_airport_id: Mapped[int | None] = mapped_column(ForeignKey("airports.id"))
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"))
    # the airline being quoted (Q72); the MAWB's own airline still comes from its prefix
    airline_id: Mapped[int | None] = mapped_column(ForeignKey("airlines.id"))
    chargeable_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    pieces: Mapped[int | None]
    freight_term: Mapped[str | None] = mapped_column(String(3))
    service: Mapped[str | None] = mapped_column(String(3))
    # Optional (Q71): carried to Entry on a win. `dimensions` holds DimensionIn lines as JSON.
    incoterm: Mapped[str | None] = mapped_column(String(3))
    consignee_postal: Mapped[str | None] = mapped_column(String(10))
    dimensions: Mapped[list[dict] | None] = mapped_column(JSONB(none_as_null=True))
    won_type: Mapped[str] = mapped_column(String(9), server_default=text("'LOCAL'"))
    offered_rate: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    status: Mapped[str] = mapped_column(String(8), server_default=text("'INQUIRY'"))
    lost_reason: Mapped[str | None] = mapped_column(Text)
    remarks: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    ae: Mapped[AccountExecutive | None] = relationship()
    customer: Mapped[Customer | None] = relationship()
    destination_airport: Mapped[Airport | None] = relationship()
    product: Mapped[Product | None] = relationship()
    airline: Mapped[Airline | None] = relationship()
