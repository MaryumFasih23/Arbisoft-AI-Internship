"""Add soft deletion of users.

Revision ID: b7e2f95d4a31
Revises: a6d40e5b2c18
Create Date: 2026-12-21

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7e2f95d4a31"
down_revision: str | Sequence[str] | None = "a6d40e5b2c18"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_REASON_CONSTRAINT = "ck_auth_sessions_session_revocation_reason"
_PREVIOUS_REASONS = "'logout', 'logout_all', 'token_reuse', 'user_deactivated', 'role_changed'"
_EXISTING = sa.text("deleted_at IS NULL")


def upgrade() -> None:
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "activated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    # Reactivations were not recorded before, so accounts keep the start of this release as their
    # activation time and get a full inactivity period before the first cleanup can remove them.
    op.create_check_constraint(
        op.f("ck_users_deleted_users_inactive"), "users", "deleted_at IS NULL OR NOT is_active"
    )

    op.drop_constraint("uq_users_email", "users", type_="unique")
    op.create_index("uq_users_email", "users", ["email"], unique=True, postgresql_where=_EXISTING)
    op.drop_index("ix_users_created_at_id", table_name="users")
    op.create_index(
        "ix_users_created_at_id", "users", ["created_at", "id"], postgresql_where=_EXISTING
    )
    op.drop_index("ix_users_last_login_at", table_name="users")
    op.create_index(
        "ix_users_last_sign_in",
        "users",
        [sa.text("GREATEST(activated_at, last_login_at)"), "id"],
        postgresql_where=sa.text("deleted_at IS NULL AND NOT is_primary_admin"),
    )
    op.create_index(
        "ix_auth_sessions_user_id_last_refreshed_at",
        "auth_sessions",
        ["user_id", "last_refreshed_at"],
    )

    op.drop_constraint(op.f(_REASON_CONSTRAINT), "auth_sessions", type_="check")
    op.create_check_constraint(
        op.f(_REASON_CONSTRAINT),
        "auth_sessions",
        f"revoked_reason IN ({_PREVIOUS_REASONS}, 'user_removed')",
    )


def downgrade() -> None:
    op.execute(
        "UPDATE auth_sessions SET revoked_reason = 'user_deactivated' "
        "WHERE revoked_reason = 'user_removed'"
    )
    op.drop_constraint(op.f(_REASON_CONSTRAINT), "auth_sessions", type_="check")
    op.create_check_constraint(
        op.f(_REASON_CONSTRAINT), "auth_sessions", f"revoked_reason IN ({_PREVIOUS_REASONS})"
    )

    op.drop_index("ix_auth_sessions_user_id_last_refreshed_at", table_name="auth_sessions")
    op.drop_index("ix_users_last_sign_in", table_name="users")
    op.create_index("ix_users_last_login_at", "users", ["last_login_at"])
    op.drop_index("ix_users_created_at_id", table_name="users")
    op.create_index("ix_users_created_at_id", "users", ["created_at", "id"])
    # Removed users become deactivated ones. Their address may be in use again, and the previous
    # schema allows each address once.
    op.execute(
        "UPDATE users SET email = 'removed-' || id || '@deleted.invalid' "
        "WHERE deleted_at IS NOT NULL"
    )
    op.drop_index("uq_users_email", table_name="users")
    op.create_unique_constraint("uq_users_email", "users", ["email"])
    op.drop_constraint(op.f("ck_users_deleted_users_inactive"), "users", type_="check")
    op.drop_column("users", "activated_at")
    op.drop_column("users", "deleted_at")
