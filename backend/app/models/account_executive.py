from datetime import datetime

from sqlalchemy import ForeignKey, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class AccountExecutive(Base):
    __tablename__ = "account_executives"

    id: Mapped[int] = id_column()
    initials: Mapped[str] = mapped_column(String(5), unique=True)
    full_name: Mapped[str | None] = mapped_column(String(100))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), unique=True)
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[datetime] = timestamp_column()
