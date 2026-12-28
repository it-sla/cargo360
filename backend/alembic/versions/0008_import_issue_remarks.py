"""import_issue remarks

Revision ID: 0008_import_issue_remarks
Revises: 0007_import_issues
Create Date: 2026-10-07 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0008_import_issue_remarks"
down_revision = "0007_import_issues"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("import_issues", sa.Column("remarks", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("import_issues", "remarks")
