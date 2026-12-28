"""follow_ups

Revision ID: 0010_follow_ups
Revises: 0009_atd_ata_charge_defaults
Create Date: 2026-11-23 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0010_follow_ups"
down_revision = "0009_atd_ata_charge_defaults"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "follow_ups",
        sa.Column("id", sa.Integer(), sa.Identity(always=True), nullable=False),
        sa.Column("hawb_no", sa.String(length=20), nullable=True),
        sa.Column("issue", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name="pk_follow_ups"),
    )


def downgrade() -> None:
    op.drop_table("follow_ups")
