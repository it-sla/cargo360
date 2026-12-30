from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.models import User
from app.schemas.common import Page, PageParams
from app.schemas.inquiry import (
    InquiryCounts,
    InquiryDetail,
    InquiryIn,
    InquiryOut,
    InquiryPatch,
    LostIn,
    PipelineBoard,
)
from app.services import inquiry_service as svc

router = APIRouter(prefix="/inquiries", tags=["inquiries"], dependencies=[Depends(require_staff)])


@router.get("")
def list_inquiries(
    status: str | None = None,
    ae_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    destination_airport_id: int | None = None,
    q: str | None = None,
    needs_entry: bool = False,
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
) -> Page[InquiryOut]:
    f = svc.InquiryFilters(
        status, ae_id, date_from, date_to, destination_airport_id, q, needs_entry
    )
    items, total = svc.list_inquiries(db, f, params)
    return Page(items=items, total=total, page=params.page, page_size=params.page_size)


@router.get("/counts")
def count_inquiries(
    ae_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    destination_airport_id: int | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
) -> InquiryCounts:
    f = svc.InquiryFilters(None, ae_id, date_from, date_to, destination_airport_id, q)
    return svc.count_stages(db, f)


@router.get("/pipeline")
def pipeline_board(
    age: Literal["d0_7", "d8_30", "d31_90", "d90_plus"] | None = None,
    ae_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    destination_airport_id: int | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
) -> PipelineBoard:
    f = svc.InquiryFilters(None, ae_id, date_from, date_to, destination_airport_id, q)
    return svc.pipeline_board(db, f, age)


@router.get("/{inquiry_id}")
def get_inquiry(inquiry_id: int, db: Session = Depends(get_db)) -> InquiryDetail:
    return svc.to_detail(db, svc.get_or_404(db, inquiry_id))


@router.post("", status_code=201)
def create_inquiry(
    body: InquiryIn, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> InquiryOut:
    return svc.to_out(db, svc.create_inquiry(db, body.model_dump(), user))


@router.patch("/{inquiry_id}")
def patch_inquiry(
    inquiry_id: int,
    body: InquiryPatch,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> InquiryOut:
    inquiry = svc.get_or_404(db, inquiry_id)
    changes = body.model_dump(exclude_unset=True)
    if body.quote:
        changes["quote"] = body.quote.model_dump()  # with its defaults
    return svc.to_out(db, svc.update_inquiry(db, inquiry, changes, user))


@router.post("/{inquiry_id}/pipeline")
def move_to_pipeline(
    inquiry_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> InquiryOut:
    inquiry = svc.get_or_404(db, inquiry_id)
    return svc.to_out(db, svc.move_stage(db, inquiry, "PIPELINE", ("INQUIRY",), user))


@router.post("/{inquiry_id}/won")
def mark_won(
    inquiry_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> InquiryOut:
    inquiry = svc.get_or_404(db, inquiry_id)
    return svc.to_out(db, svc.move_stage(db, inquiry, "WON", ("INQUIRY", "PIPELINE"), user))


@router.post("/{inquiry_id}/lost")
def mark_lost(
    inquiry_id: int,
    body: LostIn,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> InquiryOut:
    inquiry = svc.get_or_404(db, inquiry_id)
    return svc.to_out(db, svc.mark_lost(db, inquiry, body.lost_reason, user))


@router.post("/{inquiry_id}/reopen")
def reopen_inquiry(
    inquiry_id: int, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> InquiryOut:
    inquiry = svc.get_or_404(db, inquiry_id)
    return svc.to_out(db, svc.reopen(db, inquiry, user))
