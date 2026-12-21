"""Add the log of inactive-user cleanup runs.

Revision ID: c8f3a06e5b42
Revises: b7e2f95d4a31
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c8f3a06e5b42"
down_revision: str | Sequence[str] | None = "b7e2f95d4a31"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cleanup_runs",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "status", sa.String(length=16), server_default=sa.text("'running'"), nullable=False
        ),
        sa.Column("inactive_since", sa.DateTime(timezone=True), nullable=False),
        sa.Column("removed_users", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_type", sa.String(length=100), nullable=True),
        sa.CheckConstraint(
            "status IN ('running', 'completed', 'failed')",
            name=op.f("ck_cleanup_runs_cleanup_status"),
        ),
        sa.CheckConstraint(
            "(status = 'running') = (finished_at IS NULL)",
            name=op.f("ck_cleanup_runs_finished_consistent"),
        ),
        sa.CheckConstraint(
            "removed_users >= 0", name=op.f("ck_cleanup_runs_removed_users_non_negative")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cleanup_runs")),
        sa.UniqueConstraint("scheduled_for", name=op.f("uq_cleanup_runs_scheduled_for")),
    )


def downgrade() -> None:
    op.drop_table("cleanup_runs")
