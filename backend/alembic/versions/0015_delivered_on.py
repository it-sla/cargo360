"""delivered_on: the date a HAWB was delivered (Q64)

Revision ID: 0015_delivered_on
Revises: 0014_dimensions
Create Date: 2026-12-21 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0015_delivered_on"
down_revision = "0014_dimensions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hawbs", sa.Column("delivered_on", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("hawbs", "delivered_on")
