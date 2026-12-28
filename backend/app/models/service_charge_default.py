from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import SERVICES, Base, in_list

# pu/tc are weight-based (rate per kg, with a minimum); c16/c79/c90 are flat amounts
# (02-business-rules.md §5.1.1). fuel is no longer here — staff enter it per shipment.
RATE_COLUMNS = ("pu_rate_per_kg", "tc_rate_per_kg")
MIN_COLUMNS = ("pu_min", "tc_min")
FLAT_COLUMNS = ("c16", "c79", "c90")
CHARGE_COLUMNS = (*RATE_COLUMNS, *MIN_COLUMNS, *FLAT_COLUMNS)


def _money(precision: int = 12, scale: int = 2) -> Mapped[Decimal]:
    return mapped_column(Numeric(precision, scale), server_default=text("0"))


class ServiceChargeDefault(Base):
    """Admin-editable default charge amounts per `service` — every non-legacy HAWB's
    pu/tc/c16/c79/c90 always come from here (02-business-rules.md §5.1.1), never from client
    input. pu/tc are `max(chargeable_kg * rate, min)`; c16/c79/c90 are flat. `fuel` is staff
    input per shipment, same as `af`. These change roughly every quarter."""

    __tablename__ = "service_charge_defaults"
    __table_args__ = (
        CheckConstraint(in_list("service", SERVICES), name="service"),
        *(CheckConstraint(f"{c} >= 0", name=f"{c}_nonneg") for c in CHARGE_COLUMNS),
    )

    service: Mapped[str] = mapped_column(String(3), primary_key=True)
    # Rates need more than 2 decimal places (e.g. 0.09/kg) to stay exact.
    pu_rate_per_kg: Mapped[Decimal] = _money(precision=8, scale=4)
    pu_min: Mapped[Decimal] = _money()
    tc_rate_per_kg: Mapped[Decimal] = _money(precision=8, scale=4)
    tc_min: Mapped[Decimal] = _money()
    c16: Mapped[Decimal] = _money()
    c79: Mapped[Decimal] = _money()
    c90: Mapped[Decimal] = _money()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
