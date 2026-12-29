from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.schemas.marking import Marking
from app.services import marking as svc

router = APIRouter(prefix="/marking", tags=["marking"], dependencies=[Depends(require_staff)])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("")
def get_marking(hawb_no: str, db: Session = Depends(get_db)) -> Marking:
    return svc.for_hawb(db, hawb_no)


@router.post("/export.xlsx")
def export_marking(body: Marking) -> Response:
    return Response(
        svc.to_xlsx(body),
        media_type=XLSX,
        headers={"Content-Disposition": 'attachment; filename="marking.xlsx"'},
    )
