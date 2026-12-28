"""mawb consignee_address and postal_code

Revision ID: 0004_mawb_consignee_fields
Revises: 0003_weight_charges
Create Date: 2026-10-04 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0004_mawb_consignee_fields"
down_revision = "0003_weight_charges"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("mawbs", sa.Column("consignee_address", sa.Text(), nullable=True))
    op.add_column("mawbs", sa.Column("postal_code", sa.String(20), nullable=True))


def downgrade() -> None:
    op.drop_column("mawbs", "postal_code")
    op.drop_column("mawbs", "consignee_address")
