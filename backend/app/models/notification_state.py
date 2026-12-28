from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class NotificationState(Base):
    """Per-user read / snooze / dismiss state of a derived notification, keyed by a stable
    item key (e.g. `CUSTOMER_DECLINING:12:2026-10`). The notification itself is never stored."""

    __tablename__ = "notification_states"
    __table_args__ = (UniqueConstraint("user_id", "item_key"),)

    id: Mapped[int] = id_column()
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    item_key: Mapped[str] = mapped_column(String(120))
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    snoozed_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = timestamp_column()
