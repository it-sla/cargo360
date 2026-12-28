from fastapi import APIRouter, Depends, UploadFile
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas.importer import ImportReportOut
from app.services import importer as svc

router = APIRouter(prefix="/import", tags=["import"], dependencies=[Depends(require_admin)])


@router.post("/workbook")
async def import_workbook(
    file: UploadFile,
    dry_run: bool = True,
    import_inquiries: bool = True,
    skip_errors: bool = False,
    db: Session = Depends(get_db),
) -> ImportReportOut:
    content = await file.read()
    report = svc.import_workbook(
        db, content, dry_run, import_inquiries, skip_errors, file.filename or "workbook.xlsx"
    )
    return ImportReportOut.model_validate(report, from_attributes=True)
