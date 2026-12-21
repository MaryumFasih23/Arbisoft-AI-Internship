"""Add activity periods to role assignments.

Revision ID: 8b1f0c2d4e67
Revises: 5c9a7e388057
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "8b1f0c2d4e67"
down_revision: str | Sequence[str] | None = "5c9a7e388057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "role_assignments", sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True)
    )
    # Existing history: each assignment ended when the user's next one began.
    op.execute(
        """
        UPDATE role_assignments AS ra
        SET deactivated_at = periods.next_assigned_at
        FROM (
            SELECT id, lead(assigned_at) OVER (
                PARTITION BY user_id ORDER BY assigned_at, id
            ) AS next_assigned_at
            FROM role_assignments
        ) AS periods
        WHERE periods.id = ra.id AND periods.next_assigned_at IS NOT NULL
        """
    )
    op.create_check_constraint(
        op.f("ck_role_assignments_deactivated_after_assignment"),
        "role_assignments",
        "deactivated_at >= assigned_at",
    )
    op.create_index(
        "uq_role_assignments_user_id_active",
        "role_assignments",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("deactivated_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_role_assignments_user_id_active",
        table_name="role_assignments",
        postgresql_where=sa.text("deactivated_at IS NULL"),
    )
    op.drop_constraint(
        op.f("ck_role_assignments_deactivated_after_assignment"), "role_assignments", type_="check"
    )
    op.drop_column("role_assignments", "deactivated_at")
