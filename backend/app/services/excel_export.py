from datetime import datetime
from io import BytesIO
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.styles import Font

from app.config import get_settings
from app.schemas.hawb import HawbOut
from app.services.calc import ServiceChargeRates, legacy_origin_split, weight_cost

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# Column order is HawbOut's field order (04-api 4.5.1). Only these headers differ from the field.
HEADER_LABELS = {
    "c16": "16 Document preparation",
    "c79": "79 Airway bill preparation",
    "c90": "90 Export customs clearance fee",
}
# Reference objects are flattened to one value.
FLATTEN = {
    "airline": "iata_code",
    "customer": "name",
    "shipper": "name",
    "consignee": "name",
    "destination_airport": "code",
    "product": "name",
    "ae": "initials",
}
TWO_DECIMALS = {
    "chargeable_kg", "actual_kg", "volumetric_kg", "selling_rate", "af", "fuel", "pu", "tc",
    "c16", "c79", "c90",
    "origin_charge", "hawb_fee", "freight_revenue", "mawb_fee", "profit", "margin_pct",
    "profit_per_kg", "cost_per_kg", "sell_rate_per_kg", "pu2", "tc3", "our_profit", "ups_share",
}  # fmt: skip
FIELDS = [
    f
    for f in HawbOut.model_fields
    if f not in ("dimensions", "delivered_on", "delivery_overdue", "delivery_business_days")
]  # not in the sheet


def _cell_value(field: str, value):
    if field in FLATTEN:
        return getattr(value, FLATTEN[field]) if value is not None else None
    if isinstance(value, datetime):  # Excel has no time zones: write local wall-clock time
        return value.astimezone(ZoneInfo(get_settings().APP_TIMEZONE)).replace(tzinfo=None)
    return value


def _number_format(field: str) -> str | None:
    if field == "profit":  # a loss shows red with a minus sign
        return "0.00;[Red]-0.00"
    if field in TWO_DECIMALS:
        return "0.00"
    if field == "booking_date":
        return "yyyy-mm-dd"
    if field in ("created_at", "updated_at"):
        return "yyyy-mm-dd hh:mm"
    return None


# Billing detail layout (ADR-039): the developer's "Monthly Shipment Billing Detail" CHARGES
# sheet, header for header. HAWB FEE/Profit = hawb_fee, Total A.F = freight_revenue (02 §2).
BILLING_COLUMNS = [
    ("Date", "booking_date"), ("Export/Import", "direction"), ("Shipper", "shipper"),
    ("Consignee", "consignee"), ("Weight", "chargeable_kg"), ("PCS", "pieces"),
    ("MAWB FEE", "mawb_fee"), ("HAWB FEE/Profit", "hawb_fee"), ("Total A.F", "freight_revenue"),
    ("Air Freight", "af"), ("Fuel", "fuel"), ("Origin Charges", "origin_charge"), ("PU", "pu"),
    ("TC", "tc"), ("16", "c16"), ("79", "c79"), ("90", "c90"),
    ("Destination", "destination_airport"), ("Mode", "service"), ("Rate", "selling_rate"),
    ("Airline", "airline"), ("MAWB", "mawb_no"), ("HAWB", "hawb_no"),
    ("PU2", "pu2"), ("TC3", "tc3"),
    ("Profit", "profit"), ("Our Profit", "our_profit"), ("UPS Share", "ups_share"),
]  # fmt: skip
SPLIT_FIELDS = ("pu", "tc", "c16", "c79", "c90")


def _billing_extras(row: HawbOut, rates: dict[str, ServiceChargeRates]) -> dict:
    """Report-only values (nothing is stored): the PU/TC/16/79/90 split for a legacy row whose
    whole origin total sits in `pu`, and PU2/TC3 = kg × the DTD per-kg rates (the sheet fills
    them for every service). Legacy rows keep the imported values when the split doesn't add
    up to the stored `origin_charge` (e.g. ATD while Q53 is open) or the service is blank."""
    extras = {}
    if "DTD" in rates:
        extras["pu2"] = weight_cost(rates["DTD"].pu_rate_per_kg, row.chargeable_kg)
        extras["tc3"] = weight_cost(rates["DTD"].tc_rate_per_kg, row.chargeable_kg)
    if row.is_legacy and row.service in rates:
        split = legacy_origin_split(rates[row.service], row.chargeable_kg, row.origin_charge)
        if split:
            extras.update({f: getattr(split, f) for f in SPLIT_FIELDS})
    return extras


def build_billing_workbook(rows: list[HawbOut], rates: dict[str, ServiceChargeRates]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "CHARGES"
    sheet.append([label for label, _ in BILLING_COLUMNS])
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for row in rows:
        values = []
        extras = _billing_extras(row, rates)
        for _, f in BILLING_COLUMNS:
            v = _cell_value(f, extras[f] if f in extras else getattr(row, f, None))
            if f == "direction":
                v = v.title()  # EXPORT → Export, as in the sheet
            elif f == "destination_airport" and v and row.country_code:
                v = f"{v}/{row.country_code}"  # ORD/US, as in the sheet
            values.append(v)
        sheet.append(values)
    for column, (_, field) in enumerate(BILLING_COLUMNS, start=1):
        number_format = _number_format(field)
        if number_format:
            for (cell,) in sheet.iter_rows(min_row=2, min_col=column, max_col=column):
                cell.number_format = number_format
    sheet.freeze_panes = "A2"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def build_workbook(rows: list[HawbOut]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "HAWBs"
    sheet.append([HEADER_LABELS.get(f, f) for f in FIELDS])
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for row in rows:
        sheet.append([_cell_value(f, getattr(row, f)) for f in FIELDS])
    for column, field in enumerate(FIELDS, start=1):
        number_format = _number_format(field)
        if number_format:
            for (cell,) in sheet.iter_rows(min_row=2, min_col=column, max_col=column):
                cell.number_format = number_format
    sheet.freeze_panes = "A2"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
