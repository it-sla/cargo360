from datetime import datetime

from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class FollowUp(Base):
    """Something to ask the analyst about a HAWB (ADR-042). A to-do list only: the actual
    correction is made on the HAWB itself. `hawb_no` has no FK — it may not be in the system yet."""

    __tablename__ = "follow_ups"

    id: Mapped[int] = id_column()
    hawb_no: Mapped[str | None] = mapped_column(String(20))
    issue: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = timestamp_column()
