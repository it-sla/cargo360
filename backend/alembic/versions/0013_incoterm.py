"""incoterm: DDP / DDU on PP shipments (Q62)

Revision ID: 0013_incoterm
Revises: 0012_customer_from_shipper
Create Date: 2026-12-21 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0013_incoterm"
down_revision = "0012_customer_from_shipper"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hawbs", sa.Column("incoterm", sa.String(length=3), nullable=True))
    op.create_check_constraint(
        op.f("ck_hawbs_incoterm"), "hawbs", "incoterm IN ('DDP', 'DDU')"
    )
    op.create_check_constraint(
        op.f("ck_hawbs_incoterm_pp_only"), "hawbs", "incoterm IS NULL OR freight_term = 'PP'"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_hawbs_incoterm_pp_only"), "hawbs", type_="check")
    op.drop_constraint(op.f("ck_hawbs_incoterm"), "hawbs", type_="check")
    op.drop_column("hawbs", "incoterm")
