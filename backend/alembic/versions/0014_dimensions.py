"""dimensions: dimension lines, actual and volumetric weight (Q62)

Revision ID: 0014_dimensions
Revises: 0013_incoterm
Create Date: 2026-12-21 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0014_dimensions"
down_revision = "0013_incoterm"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hawbs", sa.Column("actual_kg", sa.Numeric(10, 2), nullable=True))
    op.add_column("hawbs", sa.Column("volumetric_kg", sa.Numeric(10, 2), nullable=True))
    op.create_table(
        "hawb_dimensions",
        sa.Column("id", sa.Integer(), sa.Identity(always=True), nullable=False),
        sa.Column("hawb_no", sa.String(length=20), nullable=False),
        sa.Column("line_no", sa.Integer(), nullable=False),
        sa.Column("pieces", sa.Integer(), nullable=False),
        sa.Column("length_cm", sa.Numeric(8, 2), nullable=False),
        sa.Column("breadth_cm", sa.Numeric(8, 2), nullable=False),
        sa.Column("height_cm", sa.Numeric(8, 2), nullable=False),
        sa.Column("actual_kg", sa.Numeric(10, 2), nullable=False),
        sa.ForeignKeyConstraint(
            ["hawb_no"],
            ["hawbs.hawb_no"],
            name=op.f("fk_hawb_dimensions_hawb_no_hawbs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hawb_dimensions")),
        sa.UniqueConstraint("hawb_no", "line_no", name=op.f("uq_hawb_dimensions_hawb_line")),
        sa.CheckConstraint("pieces >= 1", name=op.f("ck_hawb_dimensions_pieces_positive")),
        sa.CheckConstraint("length_cm > 0", name=op.f("ck_hawb_dimensions_length_cm_positive")),
        sa.CheckConstraint("breadth_cm > 0", name=op.f("ck_hawb_dimensions_breadth_cm_positive")),
        sa.CheckConstraint("height_cm > 0", name=op.f("ck_hawb_dimensions_height_cm_positive")),
        sa.CheckConstraint("actual_kg > 0", name=op.f("ck_hawb_dimensions_actual_kg_positive")),
    )
    op.create_index(op.f("ix_hawb_dimensions_hawb_no"), "hawb_dimensions", ["hawb_no"])


def downgrade() -> None:
    op.drop_index(op.f("ix_hawb_dimensions_hawb_no"), table_name="hawb_dimensions")
    op.drop_table("hawb_dimensions")
    op.drop_column("hawbs", "volumetric_kg")
    op.drop_column("hawbs", "actual_kg")
