"""inquiries.product_id

Revision ID: 0005_inquiry_product
Revises: 0004_mawb_consignee_fields
Create Date: 2026-10-05 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0005_inquiry_product"
down_revision = "0004_mawb_consignee_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("inquiries", sa.Column("product_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_inquiries_product_id_products", "inquiries", "products", ["product_id"], ["id"]
    )


def downgrade() -> None:
    op.drop_constraint("fk_inquiries_product_id_products", "inquiries", type_="foreignkey")
    op.drop_column("inquiries", "product_id")
