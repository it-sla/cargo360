"""customer_from_shipper: the shipper is the customer (Q62)

Revision ID: 0012_customer_from_shipper
Revises: 0011_profit_split
Create Date: 2026-12-21 00:00:00.000000
"""

from alembic import op

revision = "0012_customer_from_shipper"
down_revision = "0011_profit_split"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Customers that exist only as a shipper name on some HAWB (same rule as the app: one
    # customer per shipper name, case-insensitive).
    op.execute(
        """
        INSERT INTO customers (name)
        SELECT DISTINCT ON (lower(left(trim(p.name), 200))) left(trim(p.name), 200)
        FROM hawbs h
        JOIN parties p ON p.id = h.shipper_id
        WHERE h.direction = 'EXPORT'
          AND NOT EXISTS (
            SELECT 1 FROM customers c WHERE lower(c.name) = lower(left(trim(p.name), 200))
        )
        ORDER BY lower(left(trim(p.name), 200))
        """
    )
    # Point every EXPORT HAWB at the customer named like its shipper. IMPORT HAWBs are left as
    # they are: there the shipper is the foreign supplier, not the customer (Q63, open).
    op.execute(
        """
        UPDATE hawbs h SET customer_id = c.id
        FROM parties p, customers c
        WHERE p.id = h.shipper_id
          AND h.direction = 'EXPORT'
          AND lower(c.name) = lower(left(trim(p.name), 200))
          AND h.customer_id <> c.id
        """
    )


def downgrade() -> None:
    # Data-only change; the previous customer assignment is not kept (see the pg_dump backup).
    pass
