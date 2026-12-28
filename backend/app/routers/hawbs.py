from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.models import User
from app.schemas.common import Page, PageParams, WithWarnings
from app.schemas.hawb import (
    Direction,
    FreightTerm,
    HawbIn,
    HawbOut,
    HawbPatch,
    Incoterm,
    Service,
)
from app.services import excel_export
from app.services import hawb_service as svc
from app.services.hawb_service import HawbFilters

router = APIRouter(prefix="/hawbs", tags=["hawbs"], dependencies=[Depends(require_staff)])


def hawb_filters(
    q: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    customer_id: int | None = None,
    destination_airport_id: int | None = None,
    country_code: str | None = None,
    airline_id: int | None = None,
    ae_id: int | None = None,
    product_id: int | None = None,
    direction: Direction | None = None,
    freight_term: FreightTerm | None = None,
    incoterm: Incoterm | None = None,
    service: Service | None = None,
    is_legacy: bool | None = None,
    profit_negative: bool | None = None,
    sort: Literal["booking_date", "-booking_date", "profit", "-profit"] = "-booking_date",
) -> HawbFilters:
    return HawbFilters(**locals())


@router.get("")
def list_hawbs(
    filters: HawbFilters = Depends(hawb_filters),
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
) -> Page[HawbOut]:
    items, total = svc.list_hawbs(db, filters, params)
    return Page(items=items, total=total, page=params.page, page_size=params.page_size)


@router.get("/export.xlsx")
def export_hawbs(
    filters: HawbFilters = Depends(hawb_filters), db: Session = Depends(get_db)
) -> Response:
    content = excel_export.build_workbook(svc.all_hawbs(db, filters))
    return Response(
        content,
        media_type=excel_export.XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": 'attachment; filename="hawbs.xlsx"'},
    )


@router.get("/billing.xlsx")
def export_billing(
    date_from: date | None = None, date_to: date | None = None, db: Session = Depends(get_db)
) -> Response:
    """Billing detail report (ADR-039): every HAWB booked in the range, oldest first."""
    filters = hawb_filters(date_from=date_from, date_to=date_to, sort="booking_date")
    content = excel_export.build_billing_workbook(
        svc.all_hawbs(db, filters), svc.all_service_rates(db)
    )
    name = f"billing-{date_from or 'start'}-to-{date_to or 'today'}.xlsx"
    return Response(
        content,
        media_type=excel_export.XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get("/{hawb_no}")
def get_hawb(hawb_no: str, db: Session = Depends(get_db)) -> HawbOut:
    return svc.out_for(db, svc.get_hawb(db, hawb_no))


@router.post("", status_code=201)
def create_hawb(
    body: HawbIn, user: User = Depends(require_staff), db: Session = Depends(get_db)
) -> WithWarnings[HawbOut]:
    hawb, warnings = svc.create_hawb(db, body.model_dump(), user)
    return WithWarnings(data=svc.out_for(db, hawb), warnings=warnings)


@router.patch("/{hawb_no}")
def patch_hawb(
    hawb_no: str,
    body: HawbPatch,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> WithWarnings[HawbOut]:
    hawb, warnings = svc.update_hawb(db, hawb_no, body.model_dump(exclude_unset=True), user)
    return WithWarnings(data=svc.out_for(db, hawb), warnings=warnings)


@router.delete("/{hawb_no}", status_code=204)
def delete_hawb(hawb_no: str, db: Session = Depends(get_db)) -> Response:
    svc.delete_hawb(db, hawb_no)
    return Response(status_code=204)
