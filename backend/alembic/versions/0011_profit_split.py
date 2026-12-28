"""profit_split: our_profit / ups_share (Q60, ADR-045)

Revision ID: 0011_profit_split
Revises: 0010_follow_ups
Create Date: 2026-12-21 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0011_profit_split"
down_revision = "0010_follow_ups"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hawbs", sa.Column("our_profit", sa.Numeric(12, 2), nullable=True))
    op.add_column("hawbs", sa.Column("ups_share", sa.Numeric(12, 2), nullable=True))
    # Backfill: a positive profit is split in half (ROUND_HALF_UP = Postgres round() on a
    # positive numeric); UPS gets the rest so the halves add up exactly. Losses stay NULL.
    op.execute("UPDATE hawbs SET our_profit = round(profit / 2, 2) WHERE profit > 0")
    op.execute("UPDATE hawbs SET ups_share = profit - our_profit WHERE profit > 0")


def downgrade() -> None:
    op.drop_column("hawbs", "ups_share")
    op.drop_column("hawbs", "our_profit")
