"""프로필: face (emoji or letter), face color, one-line bio

Revision ID: d2f7b3c8e5a9
Revises: c4e8a2f6d1b5
Create Date: 2026-12-07 13:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd2f7b3c8e5a9'
down_revision: Union[str, Sequence[str], None] = 'c4e8a2f6d1b5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('face', sa.String(), nullable=True))
    op.add_column('users', sa.Column('face_bg', sa.String(), nullable=True))
    op.add_column('users', sa.Column('bio', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'bio')
    op.drop_column('users', 'face_bg')
    op.drop_column('users', 'face')
