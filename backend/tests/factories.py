from datetime import date
from decimal import Decimal
from uuid import uuid4

from sqlalchemy.orm import Session

from app.models import Airline, Airport, Customer, Hawb, Mawb, User
from app.security import create_access_token, hash_password


def make_masters(db: Session) -> dict:
    """Minimal parent rows needed to insert a MAWB and a HAWB (models tests only)."""
    airline = Airline(iata_code="ZZ", name="Test Air", awb_prefix="999")
    origin = Airport(code="ZKT")
    dest = Airport(code="ZZZ")
    customer = Customer(name="Test Customer")
    db.add_all([airline, origin, dest, customer])
    db.flush()
    mawb = Mawb(
        mawb_no="999-12345678",
        airline_id=airline.id,
        origin_airport_id=origin.id,
        total_cost=Decimal("100.00"),
    )
    db.add(mawb)
    db.flush()
    return {"airline": airline, "origin": origin, "dest": dest, "customer": customer, "mawb": mawb}


def make_hawb(m: dict, **overrides) -> Hawb:
    values = dict(
        hawb_no="ABC123",
        mawb_id=m["mawb"].id,
        booking_date=date(2026, 1, 3),
        direction="EXPORT",
        freight_term="PP",
        customer_id=m["customer"].id,
        destination_airport_id=m["dest"].id,
        chargeable_kg=Decimal("10.00"),
        origin_charge=Decimal("0"),
        hawb_fee=Decimal("0"),
        freight_revenue=Decimal("0"),
        profit=Decimal("0"),
    )
    values.update(overrides)
    return Hawb(**values)


def make_user(
    db: Session, role: str = "STAFF", password: str = "password1", is_active: bool = True
) -> User:
    user = User(
        username=f"{role.lower()}-{uuid4().hex[:8]}",
        full_name=f"Test {role.title()}",
        role=role,
        password_hash=hash_password(password),
        is_active=is_active,
    )
    db.add(user)
    db.flush()
    return user


def headers_for(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}
