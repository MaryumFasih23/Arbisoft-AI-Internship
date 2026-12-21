"""Index references to sessions, so deleting old sessions does not scan the history tables.

Revision ID: e47d0a92b5c6
Revises: d19b4c7e8f63
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e47d0a92b5c6"
down_revision: str | Sequence[str] | None = "d19b4c7e8f63"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("attendance", "customer_logins"):
        op.create_index(
            f"ix_{table}_session_id",
            table,
            ["session_id"],
            postgresql_where=sa.text("session_id IS NOT NULL"),
        )


def downgrade() -> None:
    for table in ("customer_logins", "attendance"):
        op.drop_index(f"ix_{table}_session_id", table_name=table)
