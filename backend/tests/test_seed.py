from sqlalchemy import func, select, text

from app.models import (
    AccountExecutive,
    Airline,
    Airport,
    Product,
    ServiceChargeDefault,
    Setting,
    User,
)
from app.security import verify_password
from app.seed import seed


def counts(db) -> dict:
    return {
        model.__name__: db.scalar(select(func.count()).select_from(model))
        for model in (
            Airline,
            Airport,
            Product,
            AccountExecutive,
            Setting,
            ServiceChargeDefault,
            User,
        )
    }


def test_seed_row_counts(db):
    assert counts(db) == {
        "Airline": 19,
        "Airport": 39,
        "Product": 14,
        "AccountExecutive": 9,
        "Setting": 3,
        "ServiceChargeDefault": 4,
        "User": 1,
    }
    assert db.scalar(select(Airport.code).where(Airport.code == "KTM")) == "KTM"
    assert db.scalar(select(User.role)) == "ADMIN"


def test_seed_is_idempotent(db):
    before = counts(db)
    admin_hash = db.scalar(select(User.password_hash))
    seed(db)
    assert counts(db) == before
    assert db.scalar(select(User.password_hash)) == admin_hash


def test_seed_repairs_a_missing_row(db):
    db.execute(text("delete from products where name = 'TEA'"))
    seed(db)
    assert db.scalar(select(func.count()).select_from(Product)) == 14


def test_admin_password_is_hashed_with_bcrypt(db):
    from app.config import get_settings

    admin = db.scalar(select(User))
    assert admin.password_hash != get_settings().SEED_ADMIN_PASSWORD
    assert verify_password(get_settings().SEED_ADMIN_PASSWORD, admin.password_hash)
