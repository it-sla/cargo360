"""import_issues

Revision ID: 0007_import_issues
Revises: 0006_notification_states
Create Date: 2026-10-05 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0007_import_issues"
down_revision = "0006_notification_states"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "import_issues",
        sa.Column("id", sa.Integer(), sa.Identity(always=True), nullable=False),
        sa.Column("source_file", sa.String(length=255), nullable=False),
        sa.Column("sheet", sa.String(length=50), nullable=False),
        sa.Column("excel_row", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("hawb_no", sa.String(length=20), nullable=True),
        sa.Column("raw", postgresql.JSONB(), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name="pk_import_issues"),
    )


def downgrade() -> None:
    op.drop_table("import_issues")
