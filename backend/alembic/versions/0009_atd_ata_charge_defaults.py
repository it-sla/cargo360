"""ATD/ATA origin charges: TC weight-based, c16 only (ADR-041)

Data-only: updates the ATD/ATA rows that still hold the old seeded defaults; a row an admin
has already edited is left alone.

Revision ID: 0009_atd_ata_charge_defaults
Revises: 0008_import_issue_remarks
Create Date: 2026-11-23 00:00:00.000000
"""

from alembic import op

revision = "0009_atd_ata_charge_defaults"
down_revision = "0008_import_issue_remarks"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE service_charge_defaults
        SET tc_rate_per_kg = 0.06, tc_min = 15, c79 = 0, c90 = 0
        WHERE service IN ('ATD', 'ATA')
          AND pu_rate_per_kg = 0 AND pu_min = 0 AND tc_rate_per_kg = 0 AND tc_min = 0
          AND c16 = 5 AND c79 = 15 AND c90 = 25
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE service_charge_defaults
        SET tc_rate_per_kg = 0, tc_min = 0, c79 = 15, c90 = 25
        WHERE service IN ('ATD', 'ATA')
          AND pu_rate_per_kg = 0 AND pu_min = 0 AND tc_rate_per_kg = 0.06 AND tc_min = 15
          AND c16 = 5 AND c79 = 0 AND c90 = 0
        """
    )
