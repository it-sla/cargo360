from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_admin
from app.models import MonthlyTarget
from app.schemas.target import MonthlyTargetIn, MonthlyTargetOut, MonthPath

router = APIRouter(prefix="/targets", tags=["targets"], dependencies=[Depends(require_admin)])


@router.get("")
def list_targets(
    year: int = Query(..., ge=2000, le=2100), db: Session = Depends(get_db)
) -> list[MonthlyTargetOut]:
    rows = db.scalars(
        select(MonthlyTarget)
        .where(MonthlyTarget.month >= date(year, 1, 1), MonthlyTarget.month <= date(year, 12, 1))
        .order_by(MonthlyTarget.month)
    )
    return list(rows)


@router.put("/{yyyy_mm}")
def upsert_target(
    yyyy_mm: MonthPath, body: MonthlyTargetIn, db: Session = Depends(get_db)
) -> MonthlyTargetOut:
    year, month = (int(part) for part in yyyy_mm.split("-"))
    target_month = date(year, month, 1)
    with transaction(db):
        target = db.scalar(select(MonthlyTarget).where(MonthlyTarget.month == target_month))
        if target is None:
            target = MonthlyTarget(month=target_month, **body.model_dump())
            db.add(target)
        else:
            target.grate_target = body.grate_target
            target.weight_target_kg = body.weight_target_kg
        db.flush()
    return target
