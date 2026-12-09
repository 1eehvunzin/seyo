"""follows (팔로우: follow a maker; no messages)

Revision ID: e5a1c9d3f7b2
Revises: d2f7b3c8e5a9
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e5a1c9d3f7b2"
down_revision: Union[str, Sequence[str], None] = "d2f7b3c8e5a9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "follows",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("follower_id", sa.String(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("maker_id", sa.String(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("follower_id", "maker_id"),
    )
    op.create_index("ix_follows_follower_id", "follows", ["follower_id"])
    op.create_index("ix_follows_maker_id", "follows", ["maker_id"])


def downgrade() -> None:
    op.drop_index("ix_follows_maker_id", "follows")
    op.drop_index("ix_follows_follower_id", "follows")
    op.drop_table("follows")
