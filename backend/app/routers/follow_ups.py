"""Analyst follow-ups (ADR-042): HAWBs to ask the analyst about, tracked until resolved."""

from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.errors import AppError
from app.models import FollowUp

router = APIRouter(prefix="/follow-ups", tags=["follow-ups"], dependencies=[Depends(require_admin)])


class FollowUpOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    hawb_no: str | None
    issue: str
    note: str | None
    resolved_at: datetime | None
    created_at: datetime


class FollowUpIn(BaseModel):
    hawb_no: str | None = Field(default=None, max_length=20)
    issue: str = Field(min_length=1)
    note: str | None = None


class FollowUpPatch(BaseModel):
    issue: str | None = Field(default=None, min_length=1)
    note: str | None = None


def _get(db: Session, follow_up_id: int) -> FollowUp:
    item = db.get(FollowUp, follow_up_id)
    if item is None:
        raise AppError(404, "NOT_FOUND", f"Follow-up {follow_up_id} not found")
    return item


def _saved(db: Session, item: FollowUp) -> FollowUpOut:
    db.commit()
    db.refresh(item)
    return FollowUpOut.model_validate(item)


@router.get("")
def list_follow_ups(resolved: bool = False, db: Session = Depends(get_db)) -> list[FollowUpOut]:
    flag = FollowUp.resolved_at.is_not(None) if resolved else FollowUp.resolved_at.is_(None)
    q = select(FollowUp).where(flag).order_by(FollowUp.hawb_no, FollowUp.id)
    return [FollowUpOut.model_validate(i) for i in db.scalars(q)]


@router.post("", status_code=201)
def create_follow_up(body: FollowUpIn, db: Session = Depends(get_db)) -> FollowUpOut:
    data = body.model_dump()
    data["issue"] = data["issue"].strip()
    if not data["issue"]:
        raise AppError(422, "VALIDATION_ERROR", "Issue is required", "issue")
    data["hawb_no"] = (data["hawb_no"] or "").strip().upper() or None
    item = FollowUp(**data)
    db.add(item)
    return _saved(db, item)


@router.patch("/{follow_up_id}")
def update_follow_up(
    follow_up_id: int, body: FollowUpPatch, db: Session = Depends(get_db)
) -> FollowUpOut:
    item = _get(db, follow_up_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    return _saved(db, item)


@router.post("/{follow_up_id}/resolve")
def resolve_follow_up(follow_up_id: int, db: Session = Depends(get_db)) -> FollowUpOut:
    item = _get(db, follow_up_id)
    if item.resolved_at is None:
        item.resolved_at = func.now()
    return _saved(db, item)
