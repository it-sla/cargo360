from datetime import datetime

from sqlalchemy import CHAR, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class Airport(Base):
    __tablename__ = "airports"

    id: Mapped[int] = id_column()
    code: Mapped[str] = mapped_column(CHAR(3), unique=True)
    city: Mapped[str | None] = mapped_column(String(100))
    country_code: Mapped[str | None] = mapped_column(CHAR(2))
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[datetime] = timestamp_column()
