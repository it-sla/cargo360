from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, timestamp_column


class ImportIssue(Base):
    """A workbook row a `skip_errors` import could not load (07-excel-import.md §8). `raw` keeps
    the row's original cells so it can be retried once the developer supplies a corrected MAWB."""

    __tablename__ = "import_issues"

    id: Mapped[int] = id_column()
    source_file: Mapped[str] = mapped_column(String(255))
    sheet: Mapped[str] = mapped_column(String(50))
    excel_row: Mapped[int] = mapped_column(Integer)
    code: Mapped[str] = mapped_column(String(50))
    message: Mapped[str] = mapped_column(Text)
    hawb_no: Mapped[str | None] = mapped_column(String(20))
    raw: Mapped[dict] = mapped_column(JSONB)
    # A computed hint toward the fix (e.g. "dropped leading zero"), never a guessed MAWB itself —
    # the developer still supplies and confirms the actual correction by hand (07 §8).
    remarks: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = timestamp_column()
