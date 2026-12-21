"""Record every customer login instead of one row per day.

Revision ID: a6d40e5b2c18
Revises: f3a7c81b9d05
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a6d40e5b2c18"
down_revision: str | Sequence[str] | None = "f3a7c81b9d05"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("customer_logins", "first_logged_in_at", new_column_name="logged_in_at")
    op.alter_column("customer_logins", "login_date", server_default=None)
    op.drop_constraint("uq_customer_logins_user_id_login_date", "customer_logins", type_="unique")
    op.create_index(
        "ix_customer_logins_login_date_user_id",
        "customer_logins",
        ["login_date", "user_id"],
        unique=False,
        postgresql_include=["is_first_login"],
    )
    op.drop_index("ix_customer_logins_login_date", table_name="customer_logins")


def downgrade() -> None:
    # The previous schema holds one row per customer and day: keep each day's first login.
    op.execute(
        """
        DELETE FROM customer_logins AS later
        USING customer_logins AS earlier
        WHERE later.user_id = earlier.user_id
          AND later.login_date = earlier.login_date
          AND later.id > earlier.id
        """
    )
    op.create_index("ix_customer_logins_login_date", "customer_logins", ["login_date"])
    op.drop_index("ix_customer_logins_login_date_user_id", table_name="customer_logins")
    op.create_unique_constraint(
        "uq_customer_logins_user_id_login_date", "customer_logins", ["user_id", "login_date"]
    )
    op.alter_column(
        "customer_logins",
        "login_date",
        server_default=sa.text("(timezone('utc', now()))::date"),
    )
    op.alter_column("customer_logins", "logged_in_at", new_column_name="first_logged_in_at")
