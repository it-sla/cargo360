from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_staff
from app.schemas.calc import PreviewHawb, PreviewIn, PreviewOut, UsQuoteIn, UsQuoteOut
from app.services import hawb_service, quote_service

router = APIRouter(prefix="/calc", tags=["calc"], dependencies=[Depends(require_staff)])


@router.post("/preview")
def preview(body: PreviewIn, db: Session = Depends(get_db)) -> PreviewOut:
    totals, fee, console, warnings, charges = hawb_service.preview(db, body.model_dump())
    return PreviewOut(
        hawb=PreviewHawb(
            chargeable_kg=charges["chargeable_kg"],
            actual_kg=charges["actual_kg"],
            volumetric_kg=charges["volumetric_kg"],
            af=charges["af"],
            selling_total=charges["selling_total"],
            pu=charges["pu"],
            tc=charges["tc"],
            c16=charges["c16"],
            c79=charges["c79"],
            c90=charges["c90"],
            origin_charge=totals.origin_charge,
            hawb_fee=totals.hawb_fee,
            freight_revenue=totals.freight_revenue,
            mawb_fee=fee,
            profit=totals.profit,
            our_profit=totals.our_profit,
            ups_share=totals.ups_share,
            margin_pct=totals.margin_pct,
            profit_per_kg=totals.profit_per_kg,
            cost_per_kg=totals.cost_per_kg,
            sell_rate_per_kg=totals.sell_rate_per_kg,
        ),
        console=console,
        warnings=warnings,
    )


@router.post("/us")
def us_calculator(body: UsQuoteIn, db: Session = Depends(get_db)) -> UsQuoteOut:
    return quote_service.calculate_us(db, body)
