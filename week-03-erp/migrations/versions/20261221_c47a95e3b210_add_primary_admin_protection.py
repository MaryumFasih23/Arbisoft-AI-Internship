"""Add primary admin protection.

Revision ID: c47a95e3b210
Revises: 8b1f0c2d4e67
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c47a95e3b210"
down_revision: str | Sequence[str] | None = "8b1f0c2d4e67"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Existing databases are flagged by the admin bootstrap, which knows the configured account.
    op.add_column(
        "users",
        sa.Column("is_primary_admin", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_users_primary_admin_protected"),
        "users",
        "NOT is_primary_admin OR (is_active AND role_id = 1)",
    )
    op.create_index(
        "uq_users_primary_admin",
        "users",
        ["is_primary_admin"],
        unique=True,
        postgresql_where=sa.text("is_primary_admin"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_users_primary_admin",
        table_name="users",
        postgresql_where=sa.text("is_primary_admin"),
    )
    op.drop_constraint(op.f("ck_users_primary_admin_protected"), "users", type_="check")
    op.drop_column("users", "is_primary_admin")
