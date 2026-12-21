"""Add indexes for user listing and search.

Revision ID: d92e6b7f1c34
Revises: c47a95e3b210
Create Date: 2026-12-21

"""

from collections.abc import Sequence

from alembic import op

revision: str = "d92e6b7f1c34"
down_revision: str | Sequence[str] | None = "c47a95e3b210"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # pg_trgm is a trusted extension: the database owner can create it without superuser rights.
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.create_index("ix_users_created_at_id", "users", ["created_at", "id"], unique=False)
    op.create_index(
        "ix_users_search_trgm",
        "users",
        ["email", "full_name"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"email": "gin_trgm_ops", "full_name": "gin_trgm_ops"},
    )


def downgrade() -> None:
    # The extension stays: other objects in the database may rely on it.
    op.drop_index("ix_users_search_trgm", table_name="users", postgresql_using="gin")
    op.drop_index("ix_users_created_at_id", table_name="users")
