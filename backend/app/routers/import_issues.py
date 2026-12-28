from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.errors import AppError
from app.models import ImportIssue
from app.services import importer as svc

router = APIRouter(prefix="/import-issues", tags=["import"], dependencies=[Depends(require_admin)])


class ImportIssueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source_file: str
    sheet: str
    excel_row: int
    code: str
    message: str
    hawb_no: str | None
    raw: dict
    remarks: str | None
    resolved_at: datetime | None
    created_at: datetime


class RetryIn(BaseModel):
    mawb_no: str = Field(pattern=r"^\d{3}-\d{8}$")


def _open_issue(db: Session, issue_id: int) -> ImportIssue:
    issue = db.get(ImportIssue, issue_id)
    if issue is None or issue.resolved_at is not None:
        raise AppError(404, "NOT_FOUND", f"Open import issue {issue_id} not found")
    return issue


@router.get("")
def list_issues(resolved: bool = False, db: Session = Depends(get_db)) -> list[ImportIssueOut]:
    flag = ImportIssue.resolved_at.is_not(None) if resolved else ImportIssue.resolved_at.is_(None)
    q = select(ImportIssue).where(flag).order_by(ImportIssue.source_file, ImportIssue.excel_row)
    return [ImportIssueOut.model_validate(i) for i in db.scalars(q)]


@router.post("/{issue_id}/retry")
def retry(issue_id: int, body: RetryIn, db: Session = Depends(get_db)) -> ImportIssueOut:
    issue = _open_issue(db, issue_id)
    svc.retry_issue(db, issue, body.mawb_no)
    db.refresh(issue)
    return ImportIssueOut.model_validate(issue)


@router.post("/{issue_id}/dismiss")
def dismiss(issue_id: int, db: Session = Depends(get_db)) -> ImportIssueOut:
    issue = _open_issue(db, issue_id)
    issue.resolved_at = func.now()
    db.commit()
    db.refresh(issue)
    return ImportIssueOut.model_validate(issue)
