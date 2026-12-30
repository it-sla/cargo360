import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

from alembic import command
from app.config import get_settings
from app.models import Base, Customer, Mawb
from tests.conftest import alembic_config
from tests.factories import make_hawb, make_masters

# Copied from docs/03-data-model.md §3 (column order as documented).
DOC_COLUMNS = {
    "users": "id username full_name role password_hash is_active created_at",
    "account_executives": "id initials full_name user_id is_active created_at",
    "airlines": "id iata_code name awb_prefix is_active created_at",
    "airports": "id code city country_code is_active created_at",
    "products": "id name is_active created_at",
    "customers": "id name is_active created_at",
    "parties": "id name address postal_code is_active created_at",
    "mawbs": (
        "id mawb_no airline_id origin_airport_id destination_airport_id flight_date total_cost "
        "notes "
        "consignee_address postal_code created_at updated_at created_by_user_id updated_by_user_id"
    ),
    "hawbs": (
        "hawb_no mawb_id booking_date direction freight_term service won_type incoterm customer_id "
        "shipper_id consignee_id destination_airport_id product_id ae_id chargeable_kg actual_kg "
        "volumetric_kg "
        "pieces selling_rate af fuel pu tc c16 c79 c90 mawb_fee mawb_fee_overridden origin_charge "
        "hawb_fee freight_revenue profit our_profit ups_share is_legacy inquiry_id remarks "
        "delivered_on created_at updated_at "
        "created_by_user_id updated_by_user_id"
    ),
    "hawb_dimensions": "id hawb_no line_no pieces length_cm breadth_cm height_cm actual_kg",
    "inquiries": (
        "id inquiry_date direction ae_id customer_id shipper_text consignee_text "
        "destination_airport_id product_id airline_id chargeable_kg pieces freight_term service "
        "incoterm consignee_postal dimensions won_type offered_rate "
        "status lost_reason remarks created_at updated_at created_by_user_id "
        "updated_by_user_id"
    ),
    "monthly_targets": "id month grate_target weight_target_kg created_at",
    "rate_quotes": (
        "id inquiry_id country inputs lines chargeable_kg total per_kg created_at "
        "created_by_user_id"
    ),
    "settings": "key value",
    "import_issues": (
        "id source_file sheet excel_row code message hawb_no raw remarks resolved_at created_at"
    ),
    "follow_ups": "id hawb_no issue note resolved_at created_at",
    "notification_states": ("id user_id item_key seen_at snoozed_until dismissed_at created_at"),
    "service_charge_defaults": (
        "service pu_rate_per_kg pu_min tc_rate_per_kg tc_min c16 c79 c90 "
        "updated_at updated_by_user_id"
    ),
}


def violated(db, statement) -> str:
    with pytest.raises(IntegrityError) as exc, db.begin_nested():
        statement()
        db.flush()
    return exc.value.orig.diag.constraint_name


def test_model_columns_match_the_doc():
    assert set(Base.metadata.tables) == set(DOC_COLUMNS)
    for table, columns in DOC_COLUMNS.items():
        assert list(Base.metadata.tables[table].columns.keys()) == columns.split(), table


def test_database_columns_match_the_doc(db):
    inspector = inspect(db.connection())
    for table, columns in DOC_COLUMNS.items():
        assert {c["name"] for c in inspector.get_columns(table)} == set(columns.split()), table


def test_hawb_no_check(db):
    m = make_masters(db)
    name = violated(db, lambda: db.add(make_hawb(m, hawb_no="abc")))
    assert name == "ck_hawbs_hawb_no_format"


def test_valid_hawb_inserts(db):
    m = make_masters(db)
    db.add(make_hawb(m))
    db.flush()


def test_mawb_no_check(db):
    m = make_masters(db)
    bad = Mawb(
        mawb_no="160--1234",
        airline_id=m["airline"].id,
        origin_airport_id=m["origin"].id,
        total_cost=0,
    )
    assert violated(db, lambda: db.add(bad)) == "ck_mawbs_mawb_no_format"


def test_customer_names_unique_ignoring_case(db):
    db.add(Customer(name="Acme"))
    db.flush()
    assert violated(db, lambda: db.add(Customer(name="ACME"))) == "uq_customers_name"


def test_negative_money_rejected(db):
    m = make_masters(db)
    assert violated(db, lambda: db.add(make_hawb(m, af=-1))) == "ck_hawbs_af_nonneg"


def test_migration_upgrade_and_downgrade_round_trip(monkeypatch):
    base_url = make_url(get_settings().DATABASE_URL)
    scratch = "cargo360_migrate_check"
    admin = create_engine(base_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS {scratch}"))
        conn.execute(text(f"CREATE DATABASE {scratch}"))
    scratch_url = base_url.set(database=scratch)
    monkeypatch.setenv("DATABASE_URL", scratch_url.render_as_string(hide_password=False))
    try:
        cfg = alembic_config()
        command.upgrade(cfg, "head")
        engine = create_engine(scratch_url)
        assert set(inspect(engine).get_table_names()) - {"alembic_version"} == set(DOC_COLUMNS)
        command.downgrade(cfg, "base")
        assert set(inspect(engine).get_table_names()) == {"alembic_version"}
        engine.dispose()
    finally:
        with admin.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {scratch} WITH (FORCE)"))
        admin.dispose()
