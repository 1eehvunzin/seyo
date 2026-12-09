"""ratings (마켓 별점)

Revision ID: f8b2d4e6a1c3
Revises: e5a1c9d3f7b2
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f8b2d4e6a1c3"
down_revision: Union[str, Sequence[str], None] = "e5a1c9d3f7b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ratings",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("page_id", sa.String(), sa.ForeignKey("pages.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rater", sa.String(), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("page_id", "rater"),
    )
    op.create_index("ix_ratings_page_id", "ratings", ["page_id"])


def downgrade() -> None:
    op.drop_index("ix_ratings_page_id", "ratings")
    op.drop_table("ratings")
