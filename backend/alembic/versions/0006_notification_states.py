"""notification_states

Revision ID: 0006_notification_states
Revises: 0005_inquiry_product
Create Date: 2026-10-05 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0006_notification_states"
down_revision = "0005_inquiry_product"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notification_states",
        sa.Column("id", sa.Integer(), sa.Identity(always=True), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("item_key", sa.String(length=120), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("snoozed_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_notification_states_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_notification_states"),
        sa.UniqueConstraint("user_id", "item_key", name="uq_notification_states_user_id"),
    )


def downgrade() -> None:
    op.drop_table("notification_states")
