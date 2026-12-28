from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_viewer
from app.models import User
from app.schemas.notification import NotificationsOut, SeenIn, SnoozeIn
from app.services import notifications as svc

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(
    category: str | None = None,
    user: User = Depends(require_viewer),
    db: Session = Depends(get_db),
) -> NotificationsOut:
    return svc.list_notifications(db, user, category)


@router.post("/seen", status_code=204)
def mark_seen(
    body: SeenIn, user: User = Depends(require_viewer), db: Session = Depends(get_db)
) -> Response:
    svc.mark_seen(db, user, body.keys)
    return Response(status_code=204)


@router.post("/seen-all", status_code=204)
def mark_all_seen(user: User = Depends(require_viewer), db: Session = Depends(get_db)) -> Response:
    svc.mark_all_seen(db, user)
    return Response(status_code=204)


@router.post("/snooze", status_code=204)
def snooze(
    body: SnoozeIn, user: User = Depends(require_viewer), db: Session = Depends(get_db)
) -> Response:
    svc.snooze(db, user, body.key, body.days)
    return Response(status_code=204)
