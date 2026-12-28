"""mawbs.destination_airport_id: the gateway (IATA code of the destination port), typed by staff (Q65)

Revision ID: 0016_mawb_destination
Revises: 0015_delivered_on
Create Date: 2026-12-23 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0016_mawb_destination"
down_revision = "0015_delivered_on"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("mawbs", sa.Column("destination_airport_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f("fk_mawbs_destination_airport_id_airports"),
        "mawbs",
        "airports",
        ["destination_airport_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_mawbs_destination_airport_id_airports"), "mawbs", type_="foreignkey"
    )
    op.drop_column("mawbs", "destination_airport_id")
