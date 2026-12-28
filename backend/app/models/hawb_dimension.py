from decimal import Decimal

from sqlalchemy import CheckConstraint, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column


class HawbDimension(Base):
    """One dimension line of a HAWB (Q62): pieces of one size and their actual weight."""

    __tablename__ = "hawb_dimensions"
    __table_args__ = (
        UniqueConstraint("hawb_no", "line_no", name="uq_hawb_dimensions_hawb_line"),
        CheckConstraint("pieces >= 1", name="pieces_positive"),
        CheckConstraint("length_cm > 0", name="length_cm_positive"),
        CheckConstraint("breadth_cm > 0", name="breadth_cm_positive"),
        CheckConstraint("height_cm > 0", name="height_cm_positive"),
        CheckConstraint("actual_kg > 0", name="actual_kg_positive"),
    )

    id: Mapped[int] = id_column()
    hawb_no: Mapped[str] = mapped_column(
        String(20), ForeignKey("hawbs.hawb_no", ondelete="CASCADE"), index=True
    )
    line_no: Mapped[int]
    pieces: Mapped[int]
    length_cm: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    breadth_cm: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    height_cm: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    actual_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2))
