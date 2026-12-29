from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_viewer
from app.services import insights as insights_svc
from app.services import reports as svc

router = APIRouter(prefix="/reports", tags=["reports"], dependencies=[Depends(require_viewer)])

Sort = Literal[
    "profit",
    "-profit",
    "shipments",
    "-shipments",
    "chargeable_kg",
    "-chargeable_kg",
    "freight_revenue",
    "-freight_revenue",
]


def report_filters(
    date_from: date | None = None,
    date_to: date | None = None,
    direction: str | None = None,
    freight_term: str | None = None,
    service: str | None = None,
    ae_id: int | None = None,
    product_id: int | None = None,
    customer_id: int | None = None,
    airline_id: int | None = None,
    destination_airport_id: int | None = None,
    country_code: str | None = None,
    include_legacy: bool = True,
    weight_range: str | None = None,
    sort: Sort = "-profit",
    compare: Literal["pop", "yoy"] = "yoy",
) -> svc.ReportFilters:
    return svc.ReportFilters(**locals())


@router.get("/kpis")
def kpis(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.kpis(db, f)


@router.get("/by-country")
def by_country(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_country(db, f)


@router.get("/by-destination")
def by_destination(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_destination(db, f)


@router.get("/by-lane")
def by_lane(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.by_lane(db, f)


@router.get("/by-customer")
def by_customer(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_customer(db, f)


@router.get("/customer-shipments")
def customer_shipments(
    customer_id: int,
    q: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    order: Literal["asc", "desc"] = "desc",
    f: svc.ReportFilters = Depends(report_filters),
    db: Session = Depends(get_db),
) -> dict:
    return svc.customer_shipments(db, f, q, page, page_size, order)


@router.get("/airline-shipments")
def airline_shipments(
    airline_id: int,
    q: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    order: Literal["asc", "desc"] = "desc",
    f: svc.ReportFilters = Depends(report_filters),
    db: Session = Depends(get_db),
) -> dict:
    return svc.airline_shipments(db, f, q, page, page_size, order)


@router.get("/shipments")
def shipments(
    q: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    order: Literal["asc", "desc"] = "desc",
    origin: str | None = None,
    shipment_type: Literal["CONSOLE", "SINGLE"] | None = None,
    f: svc.ReportFilters = Depends(report_filters),
    db: Session = Depends(get_db),
) -> dict:
    return svc.shipments(db, f, q, page, page_size, order, origin, shipment_type)


@router.get("/by-airline")
def by_airline(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_airline(db, f)


@router.get("/by-month")
def by_month(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.by_month(db, f)


@router.get("/by-ae")
def by_ae(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.by_ae(db, f)


@router.get("/by-product")
def by_product(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_product(db, f)


@router.get("/consoles")
def consoles(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.consoles(db, f)


@router.get("/pipeline")
def pipeline(f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)) -> dict:
    return svc.pipeline(db, f)


@router.get("/insights")
def insights(db: Session = Depends(get_db)) -> list[dict]:
    return insights_svc.get_insights(db)


@router.get("/by-service")
def by_service(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_service(db, f)


@router.get("/by-freight-term")
def by_freight_term(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_freight_term(db, f)


@router.get("/by-won-type")
def by_won_type(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_won_type(db, f)


@router.get("/by-direction")
def by_direction(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_direction(db, f)


@router.get("/customer-mix")
def customer_mix(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.customer_mix(db, f)


@router.get("/lost-reasons")
def lost_reasons(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.lost_reasons(db, f)


@router.get("/inquiry-trend")
def inquiry_trend(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.inquiry_trend(db, f)


@router.get("/quote-vs-actual")
def quote_vs_actual(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.quote_vs_actual(db, f)


@router.get("/search")
def search(q: str = "", db: Session = Depends(get_db)) -> list[dict]:
    return svc.search(db, q)


@router.get("/filter-options")
def filter_options(db: Session = Depends(get_db)) -> dict:
    return svc.filter_options(db)


@router.get("/customer-movers")
def customer_movers(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.customer_movers(db, f)


@router.get("/by-weight-range")
def by_weight_range(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.by_weight_range(db, f)


@router.get("/customer-weight-mix")
def customer_weight_mix(
    f: svc.ReportFilters = Depends(report_filters), db: Session = Depends(get_db)
) -> dict:
    return svc.customer_weight_mix(db, f)
