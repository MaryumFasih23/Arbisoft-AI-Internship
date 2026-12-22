"""Support the low-activity staff check: record it in each cleanup run, and index logins by time.

Revision ID: f6b2d8e41a95
Revises: e47d0a92b5c6
Create Date: 2026-12-22

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f6b2d8e41a95"
down_revision: str | Sequence[str] | None = "e47d0a92b5c6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("cleanup_runs", sa.Column("activity_date", sa.Date(), nullable=True))
    op.add_column(
        "cleanup_runs",
        sa.Column("deactivated_staff", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_cleanup_runs_deactivated_staff_non_negative"),
        "cleanup_runs",
        "deactivated_staff >= 0",
    )
    op.create_index(op.f("ix_auth_sessions_created_at"), "auth_sessions", ["created_at"])


def downgrade() -> None:
    op.drop_index(op.f("ix_auth_sessions_created_at"), table_name="auth_sessions")
    op.drop_constraint(
        op.f("ck_cleanup_runs_deactivated_staff_non_negative"), "cleanup_runs", type_="check"
    )
    op.drop_column("cleanup_runs", "deactivated_staff")
    op.drop_column("cleanup_runs", "activity_date")
