"""inquiries: optional airline being quoted (Q72)

Revision ID: 0019_inquiry_airline
Revises: 0018_inquiry_stage
Create Date: 2026-12-30 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0019_inquiry_airline"
down_revision = "0018_inquiry_stage"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("inquiries", sa.Column("airline_id", sa.Integer()))
    op.create_foreign_key(
        op.f("fk_inquiries_airline_id_airlines"), "inquiries", "airlines", ["airline_id"], ["id"]
    )


def downgrade() -> None:
    op.drop_column("inquiries", "airline_id")
