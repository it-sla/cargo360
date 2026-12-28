from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.account_executive import AccountExecutive
from app.models.airport import Airport
from app.models.base import (
    DIRECTIONS,
    FREIGHT_TERMS,
    INCOTERMS,
    SERVICES,
    WON_TYPES,
    Base,
    in_list,
)
from app.models.customer import Customer
from app.models.hawb_dimension import HawbDimension
from app.models.mawb import Mawb
from app.models.party import Party
from app.models.product import Product

MONEY_INPUT_COLUMNS = ("af", "fuel", "pu", "tc", "c16", "c79", "c90", "mawb_fee")


def _money() -> Mapped[Decimal]:
    return mapped_column(Numeric(12, 2), server_default=text("0"))


class Hawb(Base):
    __tablename__ = "hawbs"
    __table_args__ = (
        CheckConstraint(r"hawb_no ~ '^[0-9A-Z]{6,20}$'", name="hawb_no_format"),
        CheckConstraint(in_list("direction", DIRECTIONS), name="direction"),
        CheckConstraint(in_list("freight_term", FREIGHT_TERMS), name="freight_term"),
        CheckConstraint(in_list("service", SERVICES), name="service"),
        CheckConstraint(in_list("won_type", WON_TYPES), name="won_type"),
        CheckConstraint(in_list("incoterm", INCOTERMS), name="incoterm"),
        CheckConstraint("incoterm IS NULL OR freight_term = 'PP'", name="incoterm_pp_only"),
        CheckConstraint("chargeable_kg > 0", name="chargeable_kg_positive"),
        CheckConstraint("pieces >= 0", name="pieces_nonneg"),
        *(CheckConstraint(f"{c} >= 0", name=f"{c}_nonneg") for c in MONEY_INPUT_COLUMNS),
    )

    hawb_no: Mapped[str] = mapped_column(String(20), primary_key=True)
    mawb_id: Mapped[int] = mapped_column(ForeignKey("mawbs.id", ondelete="RESTRICT"), index=True)
    booking_date: Mapped[date] = mapped_column(index=True)
    direction: Mapped[str] = mapped_column(String(6))
    freight_term: Mapped[str] = mapped_column(String(3))
    service: Mapped[str | None] = mapped_column(String(3))
    won_type: Mapped[str] = mapped_column(String(9), server_default=text("'LOCAL'"))
    incoterm: Mapped[str | None] = mapped_column(String(3))
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), index=True)
    shipper_id: Mapped[int | None] = mapped_column(ForeignKey("parties.id"))
    consignee_id: Mapped[int | None] = mapped_column(ForeignKey("parties.id"))
    destination_airport_id: Mapped[int] = mapped_column(ForeignKey("airports.id"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"))
    ae_id: Mapped[int | None] = mapped_column(ForeignKey("account_executives.id"), index=True)
    chargeable_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    actual_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    volumetric_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    pieces: Mapped[int] = mapped_column(server_default=text("0"))
    selling_rate: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    af: Mapped[Decimal] = _money()
    fuel: Mapped[Decimal] = _money()
    pu: Mapped[Decimal] = _money()
    tc: Mapped[Decimal] = _money()
    c16: Mapped[Decimal] = _money()
    c79: Mapped[Decimal] = _money()
    c90: Mapped[Decimal] = _money()
    mawb_fee: Mapped[Decimal] = _money()
    mawb_fee_overridden: Mapped[bool] = mapped_column(server_default=text("false"))
    origin_charge: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    hawb_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    freight_revenue: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    profit: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    our_profit: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    ups_share: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    is_legacy: Mapped[bool] = mapped_column(server_default=text("false"))
    inquiry_id: Mapped[int | None] = mapped_column(ForeignKey("inquiries.id"), unique=True)
    remarks: Mapped[str | None] = mapped_column(Text)
    delivered_on: Mapped[date | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    mawb: Mapped[Mawb] = relationship()
    customer: Mapped[Customer] = relationship()
    shipper: Mapped[Party | None] = relationship(foreign_keys=[shipper_id])
    consignee: Mapped[Party | None] = relationship(foreign_keys=[consignee_id])
    destination_airport: Mapped[Airport] = relationship()
    product: Mapped[Product | None] = relationship()
    ae: Mapped[AccountExecutive | None] = relationship()
    dimensions: Mapped[list[HawbDimension]] = relationship(
        order_by=HawbDimension.line_no, cascade="all, delete-orphan", passive_deletes=True
    )
