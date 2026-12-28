"""rate_quotes: saved calculator quotes, linked to an inquiry (Q67)

Revision ID: 0017_rate_quotes
Revises: 0016_mawb_destination
Create Date: 2026-12-27 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0017_rate_quotes"
down_revision = "0016_mawb_destination"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rate_quotes",
        sa.Column("id", sa.Integer(), sa.Identity(always=True), nullable=False),
        sa.Column("inquiry_id", sa.Integer(), nullable=False),
        sa.Column("country", sa.String(2), nullable=False),
        sa.Column("inputs", postgresql.JSONB(), nullable=False),
        sa.Column("lines", postgresql.JSONB(), nullable=False),
        sa.Column("chargeable_kg", sa.Numeric(10, 2), nullable=False),
        sa.Column("total", sa.Numeric(12, 2), nullable=False),
        sa.Column("per_kg", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("created_by_user_id", sa.Integer(), nullable=False),
        sa.CheckConstraint("country = 'US'", name=op.f("ck_rate_quotes_country")),
        sa.ForeignKeyConstraint(
            ["inquiry_id"],
            ["inquiries.id"],
            name=op.f("fk_rate_quotes_inquiry_id_inquiries"),
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"],
            ["users.id"],
            name=op.f("fk_rate_quotes_created_by_user_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rate_quotes")),
    )
    op.create_index(op.f("ix_rate_quotes_inquiry_id"), "rate_quotes", ["inquiry_id"])


def downgrade() -> None:
    op.drop_table("rate_quotes")
