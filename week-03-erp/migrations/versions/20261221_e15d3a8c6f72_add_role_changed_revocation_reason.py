"""Allow sessions to be revoked because of a role change.

Revision ID: e15d3a8c6f72
Revises: d92e6b7f1c34
Create Date: 2026-12-21

"""

from collections.abc import Sequence

from alembic import op

revision: str = "e15d3a8c6f72"
down_revision: str | Sequence[str] | None = "d92e6b7f1c34"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CONSTRAINT = "ck_auth_sessions_session_revocation_reason"
_PREVIOUS_REASONS = "'logout', 'logout_all', 'token_reuse', 'user_deactivated'"


def upgrade() -> None:
    op.drop_constraint(op.f(_CONSTRAINT), "auth_sessions", type_="check")
    op.create_check_constraint(
        op.f(_CONSTRAINT),
        "auth_sessions",
        f"revoked_reason IN ({_PREVIOUS_REASONS}, 'role_changed')",
    )


def downgrade() -> None:
    op.execute(
        "UPDATE auth_sessions SET revoked_reason = 'logout_all' "
        "WHERE revoked_reason = 'role_changed'"
    )
    op.drop_constraint(op.f(_CONSTRAINT), "auth_sessions", type_="check")
    op.create_check_constraint(
        op.f(_CONSTRAINT), "auth_sessions", f"revoked_reason IN ({_PREVIOUS_REASONS})"
    )
