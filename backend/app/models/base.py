from datetime import datetime

from sqlalchemy import DateTime, Identity, MetaData, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_name)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

ROLES = ("ADMIN", "STAFF", "VIEWER")
DIRECTIONS = ("EXPORT", "IMPORT")
FREIGHT_TERMS = ("PP", "FC", "IFC")
SERVICES = ("DTD", "DTA", "ATD", "ATA")
WON_TYPES = ("LOCAL", "NOMINATED")
INCOTERMS = ("DDP", "DDU")  # PP shipments only (Q62)
INQUIRY_STATUSES = ("INQUIRY", "PIPELINE", "WON", "LOST")


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def in_list(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def id_column() -> Mapped[int]:
    return mapped_column(Identity(always=True), primary_key=True)


def timestamp_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())
