import os
from pathlib import Path

from app.config import get_settings

# Safety: point the whole app at the test database BEFORE app.db is imported.
_test_url = get_settings().TEST_DATABASE_URL
assert _test_url, "TEST_DATABASE_URL must be set (see .env.example)"
assert _test_url.rsplit("/", 1)[-1].endswith("_test"), "refusing to test a non-test database"
os.environ["DATABASE_URL"] = _test_url
get_settings.cache_clear()

import pytest  # noqa: E402

import app.schemas.hawb as hawb_schemas  # noqa: E402

# Tests use readable HAWB labels (HAWB000001); the 10-digit rule is tested on its own.
hawb_schemas.STRICT_NEW_HAWB_NO = False
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from app.db import engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    AccountExecutive,
    Airport,
    Customer,
    Party,
    Product,
)
from app.seed import seed  # noqa: E402
from tests.factories import headers_for, make_user  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parent.parent


def alembic_config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return cfg


@pytest.fixture(scope="session", autouse=True)
def _migrated_database() -> None:
    command.upgrade(alembic_config(), "head")
    with Session(engine) as session:
        seed(session)


@pytest.fixture
def db() -> Session:
    """A session inside a transaction that is rolled back after every test.

    create_savepoint lets services call commit() without making data permanent.
    """
    connection = engine.connect()
    outer = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield session
    session.close()
    outer.rollback()
    connection.close()


@pytest.fixture
def client(db: Session) -> TestClient:
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def admin_h(db: Session) -> dict:
    return headers_for(make_user(db, "ADMIN"))


@pytest.fixture
def staff_h(db: Session) -> dict:
    return headers_for(make_user(db, "STAFF"))


@pytest.fixture
def viewer_h(db: Session) -> dict:
    return headers_for(make_user(db, "VIEWER"))


@pytest.fixture
def ids(db):
    customer = Customer(name="Demo Customer")
    shipper = Party(name="Demo Customer")  # the shipper is the customer (Q62)
    consignee = Party(name="Demo Consignee", postal_code="10001")
    db.add_all([customer, shipper, consignee])
    db.flush()
    return {
        "customer": customer,
        "shipper": shipper,
        "consignee": consignee,
        "jfk": db.scalar(select(Airport).where(Airport.code == "JFK")),
        "product": db.scalar(select(Product).where(Product.name == "TEA")),
        "ae": db.scalar(select(AccountExecutive).where(AccountExecutive.initials == "AJ")),
    }
