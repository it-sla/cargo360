from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import SessionLocal
from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Product,
    ServiceChargeDefault,
    Setting,
    User,
)
from app.security import hash_password

# awb_prefix, iata_code, name (03-data-model §4.1). GP / 8D names are still to be confirmed.
AIRLINES = [
    ("098", "AI", "Air India"),
    ("157", "QR", "Qatar Airways"),
    ("141", "FZ", "flydubai"),
    ("160", "CX", "Cathay Pacific"),
    ("217", "TG", "Thai Airways"),
    ("229", "KU", "Kuwait Airways"),
    ("232", "MH", "Malaysia Airlines"),
    ("235", "TK", "Turkish Airlines"),
    ("275", "GP", "GP"),
    ("285", "RA", "Nepal Airlines"),
    ("312", "6E", "IndiGo"),
    ("319", "8D", "8D"),
    ("435", "3L", "Air Arabia Abu Dhabi"),
    ("514", "G9", "Air Arabia"),
    ("603", "UL", "SriLankan Airlines"),
    ("607", "EY", "Etihad Airways"),
    ("618", "SQ", "Singapore Airlines"),
    ("624", "PG", "Bangkok Airways"),
    ("910", "WY", "Oman Air"),
]

# 03-data-model §4.2
AIRPORTS = (
    "KTM:NP AMS:NL ATL:US BCN:ES BRU:BE BUD:HU CDG:FR CGN:DE DEL:IN DFW:US DXB:AE FCO:IT "
    "FRA:DE GVA:CH JFK:US LAX:US LHR:GB LIS:PT MEX:MX MIA:US MIL:IT MRS:FR MUC:DE MXP:IT "
    "ORD:US OSA:JP SFO:US SIN:SG STO:SE SYD:AU SZX:CN TLV:IL TPE:TW TYO:JP YUL:CA YVR:CA "
    "YYC:CA YYZ:CA ZRH:CH"
).split()

PRODUCTS = [
    "CARPET",
    "FELT",
    "HANDICRAFT",
    "GARMENT",
    "LEATHER",
    "TEA",
    "DOG CHEW",
    "STATUE",
    "CRAFTS",
    "COTTON ITEMS",
    "PAPER GOODS",
    "AIRCRAFT PARTS",
    "MEDICAL EQUIPMENT",
    "YARNS",
]

ACCOUNT_EXECUTIVES = ["AJ", "AP", "AS", "BD", "DN", "PR", "PS", "RT", "SB"]

SETTINGS = {
    "margin_floor_pct": "5",
    "origin_airport_code": "KTM",
    "timezone": "Asia/Kathmandu",
}

# 02-business-rules.md §5.1.1 — admin-editable via /admin/charges.
_DTD_DTA_RATES = {
    "pu_rate_per_kg": "0.09",
    "pu_min": "25",
    "tc_rate_per_kg": "0.06",
    "tc_min": "15",
}
_ATD_ATA_RATES = {
    "pu_rate_per_kg": "0",
    "pu_min": "0",
    "tc_rate_per_kg": "0.06",
    "tc_min": "15",
}
_DTD_DTA_FLAT = {"c16": "5", "c79": "15", "c90": "25"}
_ATD_ATA_FLAT = {"c16": "5", "c79": "0", "c90": "0"}  # ADR-041
SERVICE_CHARGE_DEFAULTS = [
    {"service": s, **_DTD_DTA_RATES, **_DTD_DTA_FLAT}
    if s in ("DTD", "DTA")
    else {"service": s, **_ATD_ATA_RATES, **_ATD_ATA_FLAT}
    for s in ("DTD", "DTA", "ATD", "ATA")
]

# users.full_name is NOT NULL and the docs give no name for the seeded admin.
ADMIN_FULL_NAME = "Administrator"


def _insert_ignoring_existing(db: Session, model, rows: list[dict]) -> None:
    db.execute(insert(model).values(rows).on_conflict_do_nothing())


def seed(db: Session) -> bool:
    """Idempotent: existing rows are left untouched. Returns False if no admin is configured."""
    _insert_ignoring_existing(
        db,
        Airline,
        [{"awb_prefix": p, "iata_code": c, "name": n} for p, c, n in AIRLINES],
    )
    airports = []
    for item in AIRPORTS:
        code, country = item.split(":")
        airports.append(
            {"code": code, "country_code": country, "city": "Kathmandu" if code == "KTM" else None}
        )
    _insert_ignoring_existing(db, Airport, airports)
    _insert_ignoring_existing(db, Product, [{"name": n} for n in PRODUCTS])
    _insert_ignoring_existing(db, AccountExecutive, [{"initials": i} for i in ACCOUNT_EXECUTIVES])
    _insert_ignoring_existing(db, Setting, [{"key": k, "value": v} for k, v in SETTINGS.items()])
    _insert_ignoring_existing(db, ServiceChargeDefault, SERVICE_CHARGE_DEFAULTS)

    settings = get_settings()
    admin_made = False
    if settings.SEED_ADMIN_USERNAME and settings.SEED_ADMIN_PASSWORD:
        username = settings.SEED_ADMIN_USERNAME.strip().lower()
        if db.scalar(select(User.id).where(User.username == username)) is None:
            db.add(
                User(
                    username=username,
                    full_name=ADMIN_FULL_NAME,
                    role="ADMIN",
                    password_hash=hash_password(settings.SEED_ADMIN_PASSWORD),
                )
            )
        admin_made = True
    db.commit()
    return admin_made


def main() -> None:
    with SessionLocal() as db:
        if not seed(db):
            print("SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD not set: admin user not created")
        else:
            print("Seed complete")


if __name__ == "__main__":
    main()
