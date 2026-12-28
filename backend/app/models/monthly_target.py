from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class MonthlyTarget(Base):
    __tablename__ = "monthly_targets"
    __table_args__ = (
        CheckConstraint("extract(day from month) = 1", name="month_first_day"),
        CheckConstraint("grate_target >= 0", name="grate_target_nonneg"),
        CheckConstraint("weight_target_kg >= 0", name="weight_target_kg_nonneg"),
    )

    id: Mapped[int] = id_column()
    month: Mapped[date] = mapped_column(unique=True)
    grate_target: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    weight_target_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = timestamp_column()
