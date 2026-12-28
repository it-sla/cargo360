from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_admin
from app.errors import AppError
from app.models import ServiceChargeDefault, User
from app.schemas.charge_defaults import ServiceChargeDefaultIn, ServiceChargeDefaultOut

router = APIRouter(prefix="/charge-defaults", tags=["charge-defaults"])

Service = Literal["DTD", "DTA", "ATD", "ATA"]


@router.get("")
def list_charge_defaults(db: Session = Depends(get_db)) -> list[ServiceChargeDefaultOut]:
    rows = db.scalars(select(ServiceChargeDefault).order_by(ServiceChargeDefault.service))
    return list(rows)


@router.put("/{service}")
def update_charge_default(
    service: Service,
    body: ServiceChargeDefaultIn,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ServiceChargeDefaultOut:
    row = db.get(ServiceChargeDefault, service)
    if row is None:
        raise AppError(404, "NOT_FOUND", f"No charge defaults row for {service}")
    with transaction(db):
        for name, value in body.model_dump().items():
            setattr(row, name, value)
        row.updated_by_user_id = user.id
    return row
