"""Use business days for attendance.

Revision ID: f3a7c81b9d05
Revises: e15d3a8c6f72
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f3a7c81b9d05"
down_revision: str | Sequence[str] | None = "e15d3a8c6f72"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The UTC default could silently record the wrong business day, so the date is now explicit.
    op.alter_column("attendance", "attendance_date", server_default=None)
    op.create_index(
        "ix_attendance_attendance_date_id", "attendance", ["attendance_date", "id"], unique=False
    )
    op.drop_index("ix_attendance_attendance_date", table_name="attendance")


def downgrade() -> None:
    op.create_index(
        "ix_attendance_attendance_date", "attendance", ["attendance_date"], unique=False
    )
    op.drop_index("ix_attendance_attendance_date_id", table_name="attendance")
    op.alter_column(
        "attendance",
        "attendance_date",
        server_default=sa.text("(timezone('utc', now()))::date"),
    )
