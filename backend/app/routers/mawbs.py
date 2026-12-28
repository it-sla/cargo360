from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.models import User
from app.schemas.common import Page, PageParams, WithWarnings
from app.schemas.mawb import (
    AirlineRef,
    MawbDetail,
    MawbIn,
    MawbLookup,
    MawbNoPath,
    MawbOut,
    MawbPatch,
)
from app.services import mawb_service as svc

router = APIRouter(prefix="/mawbs", tags=["mawbs"], dependencies=[Depends(require_staff)])


@router.get("")
def list_mawbs(
    q: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    airline_id: int | None = None,
    console: bool | None = None,
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
) -> Page[MawbOut]:
    items, total = svc.list_mawbs(db, params, q, date_from, date_to, airline_id, console)
    return Page(items=items, total=total, page=params.page, page_size=params.page_size)


@router.get("/lookup/{mawb_no}")
def lookup(mawb_no: MawbNoPath, db: Session = Depends(get_db)) -> MawbLookup:
    mawb = svc.find_by_no(db, mawb_no)
    if mawb:
        out = svc.to_out(mawb, svc.stats_for(db, [mawb.id]).get(mawb.id))
        return MawbLookup(exists=True, mawb=out, airline_guess=None)
    guess = svc.airline_for_number(db, mawb_no)
    return MawbLookup(
        exists=False,
        mawb=None,
        airline_guess=AirlineRef.model_validate(guess) if guess else None,
    )


@router.get("/{mawb_no}")
def get_mawb(mawb_no: MawbNoPath, db: Session = Depends(get_db)) -> MawbDetail:
    return svc.to_detail(db, svc.get_or_404(db, mawb_no))


@router.post("", status_code=201)
def create_mawb(
    body: MawbIn, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> MawbOut:
    return svc.to_out(svc.create_mawb(db, body.model_dump(), user))


@router.patch("/{mawb_no}")
def patch_mawb(
    mawb_no: MawbNoPath,
    body: MawbPatch,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> WithWarnings[MawbOut]:
    mawb = svc.get_or_404(db, mawb_no)
    warnings = svc.update_mawb(db, mawb, body.model_dump(exclude_unset=True), user)
    return WithWarnings(
        data=svc.to_out(mawb, svc.stats_for(db, [mawb.id]).get(mawb.id)), warnings=warnings
    )
