from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.models import User
from app.schemas.common import Page, PageParams
from app.schemas.quote import QuoteIn, QuoteOut
from app.services import quote_service as svc

router = APIRouter(prefix="/quotes", tags=["quotes"], dependencies=[Depends(require_staff)])


@router.get("")
def list_quotes(
    inquiry_id: int | None = None,
    q: str | None = None,
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
) -> Page[QuoteOut]:
    items, total = svc.list_quotes(db, inquiry_id, q, params)
    return Page(items=items, total=total, page=params.page, page_size=params.page_size)


@router.post("", status_code=201)
def save_quote(
    body: QuoteIn, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> QuoteOut:
    return svc.save_quote(db, body, user)
