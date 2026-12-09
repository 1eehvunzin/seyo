"""users.handle (unique @아이디) and users.photo

Revision ID: a9c3e5f7b1d2
Revises: f8b2d4e6a1c3
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9c3e5f7b1d2"
down_revision: Union[str, Sequence[str], None] = "f8b2d4e6a1c3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("handle", sa.String(), nullable=True))
    op.add_column("users", sa.Column("photo", sa.String(), nullable=True))
    op.create_index("ix_users_handle", "users", ["handle"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_handle", "users")
    op.drop_column("users", "photo")
    op.drop_column("users", "handle")
