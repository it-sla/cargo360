"""weight-based pu/tc charges, fuel back to per-shipment input

Revision ID: 0003_weight_charges
Revises: 0002_postal_charges
Create Date: 2026-10-02 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003_weight_charges"
down_revision: str | None = "0002_postal_charges"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 02-business-rules.md §5.1.1
DTD_DTA = {"pu_rate_per_kg": 0.09, "pu_min": 25, "tc_rate_per_kg": 0.06, "tc_min": 15}
ATD_ATA = {"pu_rate_per_kg": 0, "pu_min": 0, "tc_rate_per_kg": 0, "tc_min": 0}
FLAT = {"c16": 5, "c79": 15, "c90": 25}


def upgrade() -> None:
    op.drop_constraint(
        op.f("ck_service_charge_defaults_fuel_nonneg"), "service_charge_defaults", type_="check"
    )
    op.drop_constraint(
        op.f("ck_service_charge_defaults_pu_nonneg"), "service_charge_defaults", type_="check"
    )
    op.drop_constraint(
        op.f("ck_service_charge_defaults_tc_nonneg"), "service_charge_defaults", type_="check"
    )
    op.drop_column("service_charge_defaults", "fuel")
    op.drop_column("service_charge_defaults", "pu")
    op.drop_column("service_charge_defaults", "tc")

    op.add_column(
        "service_charge_defaults",
        sa.Column("pu_rate_per_kg", sa.Numeric(8, 4), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "service_charge_defaults",
        sa.Column("pu_min", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "service_charge_defaults",
        sa.Column("tc_rate_per_kg", sa.Numeric(8, 4), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "service_charge_defaults",
        sa.Column("tc_min", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_pu_rate_per_kg_nonneg"),
        "service_charge_defaults",
        "pu_rate_per_kg >= 0",
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_pu_min_nonneg"),
        "service_charge_defaults",
        "pu_min >= 0",
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_tc_rate_per_kg_nonneg"),
        "service_charge_defaults",
        "tc_rate_per_kg >= 0",
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_tc_min_nonneg"),
        "service_charge_defaults",
        "tc_min >= 0",
    )

    scd = sa.table(
        "service_charge_defaults",
        sa.column("service", sa.String),
        sa.column("pu_rate_per_kg", sa.Numeric),
        sa.column("pu_min", sa.Numeric),
        sa.column("tc_rate_per_kg", sa.Numeric),
        sa.column("tc_min", sa.Numeric),
        sa.column("c16", sa.Numeric),
        sa.column("c79", sa.Numeric),
        sa.column("c90", sa.Numeric),
    )
    conn = op.get_bind()
    conn.execute(sa.update(scd).values(**FLAT))
    conn.execute(scd.update().where(scd.c.service.in_(["DTD", "DTA"])).values(**DTD_DTA))
    conn.execute(scd.update().where(scd.c.service.in_(["ATD", "ATA"])).values(**ATD_ATA))


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_service_charge_defaults_pu_rate_per_kg_nonneg"),
        "service_charge_defaults",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_service_charge_defaults_pu_min_nonneg"), "service_charge_defaults", type_="check"
    )
    op.drop_constraint(
        op.f("ck_service_charge_defaults_tc_rate_per_kg_nonneg"),
        "service_charge_defaults",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_service_charge_defaults_tc_min_nonneg"), "service_charge_defaults", type_="check"
    )
    op.drop_column("service_charge_defaults", "pu_rate_per_kg")
    op.drop_column("service_charge_defaults", "pu_min")
    op.drop_column("service_charge_defaults", "tc_rate_per_kg")
    op.drop_column("service_charge_defaults", "tc_min")

    op.add_column(
        "service_charge_defaults",
        sa.Column("fuel", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "service_charge_defaults",
        sa.Column("pu", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
    )
    op.add_column(
        "service_charge_defaults",
        sa.Column("tc", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_fuel_nonneg"), "service_charge_defaults", "fuel >= 0"
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_pu_nonneg"), "service_charge_defaults", "pu >= 0"
    )
    op.create_check_constraint(
        op.f("ck_service_charge_defaults_tc_nonneg"), "service_charge_defaults", "tc >= 0"
    )
