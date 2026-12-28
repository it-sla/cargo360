"""inquiries: INQUIRY stage before PIPELINE, plus optional incoterm, postal code, dimensions (Q71)

Revision ID: 0018_inquiry_stage
Revises: 0017_rate_quotes
Create Date: 2026-12-28 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0018_inquiry_stage"
down_revision = "0017_rate_quotes"
branch_labels = None
depends_on = None


def _status(values: str, default: str) -> None:
    op.drop_constraint(op.f("ck_inquiries_status"), "inquiries", type_="check")
    op.create_check_constraint(op.f("ck_inquiries_status"), "inquiries", f"status IN ({values})")
    op.alter_column("inquiries", "status", server_default=sa.text(f"'{default}'"))


def upgrade() -> None:
    # existing rows stay PIPELINE (developer decision, Q71)
    _status("'INQUIRY', 'PIPELINE', 'WON', 'LOST'", "INQUIRY")
    op.add_column("inquiries", sa.Column("incoterm", sa.String(3)))
    op.add_column("inquiries", sa.Column("consignee_postal", sa.String(10)))
    op.add_column("inquiries", sa.Column("dimensions", postgresql.JSONB()))
    op.create_check_constraint(
        op.f("ck_inquiries_incoterm"), "inquiries", "incoterm IN ('DDP', 'DDU')"
    )


def downgrade() -> None:
    op.execute("UPDATE inquiries SET status = 'PIPELINE' WHERE status = 'INQUIRY'")
    op.drop_constraint(op.f("ck_inquiries_incoterm"), "inquiries", type_="check")
    for column in ("dimensions", "consignee_postal", "incoterm"):
        op.drop_column("inquiries", column)
    _status("'PIPELINE', 'WON', 'LOST'", "PIPELINE")
