"""Shipment marking label (the "Lost Marking" sheet): one page with the same label twice."""

import re
from io import BytesIO
from pathlib import Path

from openpyxl import load_workbook
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Hawb
from app.schemas.marking import Marking

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "marking.xlsx"
CELLS = {
    "consignee": "A1",
    "carrier": "B2",
    "flight": "F2",
    "mawb": "B3",
    "hawb": "B4",
    "destination": "E6",
}
SECOND_LABEL_OFFSET = 8  # the second copy of the label starts 8 rows lower
ORIGIN = "KTM"


def _mawb_label(mawb_no: str, pieces: int) -> str:
    m = re.fullmatch(r"(\d{3})-(\d{4})(\d+)", mawb_no)
    number = f"{m[1]} - {m[2]} {m[3]}" if m else mawb_no
    return f"{number} / {pieces}"


def _hawb_label(hawb_no: str, pieces: int) -> str:
    m = re.fullmatch(r"(\d{3})(\d{3})(\d+T?)", hawb_no)
    number = " ".join(m.groups()) if m else hawb_no
    return f"{number} / {pieces}"


def for_hawb(db: Session, hawb_no: str) -> Marking:
    hawb = db.scalar(select(Hawb).where(Hawb.hawb_no == hawb_no.strip().upper()))
    if hawb is None:
        raise AppError(404, "NOT_FOUND", "No shipment with this HAWB number")
    mawb = hawb.mawb
    # A console MAWB carries the pieces of all its HAWBs.
    mawb_pieces = db.scalar(select(func.sum(Hawb.pieces)).where(Hawb.mawb_id == mawb.id))
    return Marking(
        consignee=hawb.consignee.name if hawb.consignee else "",
        carrier=mawb.airline.name,
        flight=mawb.airline.iata_code,
        mawb=_mawb_label(mawb.mawb_no, mawb_pieces or 0),
        hawb=_hawb_label(hawb.hawb_no, hawb.pieces or 0),
        destination=hawb.destination_airport.code,
    )


def to_xlsx(marking: Marking) -> bytes:
    workbook = load_workbook(TEMPLATE)
    sheet = workbook.active
    values = {**marking.model_dump(), "origin": ORIGIN}
    for field, ref in {**CELLS, "origin": "A6"}.items():
        first = sheet[ref]
        for row in (first.row, first.row + SECOND_LABEL_OFFSET):
            cell = sheet.cell(row, first.column)
            cell.value = values[field]
            cell.data_type = "s"  # typed text is never a formula
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
