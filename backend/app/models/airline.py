from datetime import datetime

from sqlalchemy import CHAR, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class Airline(Base):
    __tablename__ = "airlines"

    id: Mapped[int] = id_column()
    iata_code: Mapped[str] = mapped_column(String(3), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    awb_prefix: Mapped[str] = mapped_column(CHAR(3), unique=True)
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[datetime] = timestamp_column()
