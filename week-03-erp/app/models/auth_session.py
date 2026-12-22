import uuid
from datetime import datetime
from enum import StrEnum
from ipaddress import IPv4Address, IPv6Address

from sqlalchemy import CheckConstraint, Enum, ForeignKey, Index, String, Uuid, func, text
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

USER_AGENT_MAX_LENGTH = 512


class SessionRevocationReason(StrEnum):
    LOGOUT = "logout"
    LOGOUT_ALL = "logout_all"
    TOKEN_REUSE = "token_reuse"  # noqa: S105  # enum label, not a credential
    USER_DEACTIVATED = "user_deactivated"
    ROLE_CHANGED = "role_changed"
    USER_REMOVED = "user_removed"


class AuthSession(Base):
    """Server-side record of one login, the source of truth for token validity.

    A refresh token is valid only while it matches `refresh_token_jti`, so rotating the
    refresh token is a single compare-and-swap UPDATE. `previous_refresh_token_jti` lets
    the service tell a benign concurrent refresh apart from a replayed (stolen) token.
    """

    __tablename__ = "auth_sessions"
    __table_args__ = (
        CheckConstraint("expires_at <= absolute_expires_at", name="idle_expiry_within_absolute"),
        CheckConstraint("absolute_expires_at > created_at", name="absolute_expiry_after_creation"),
        CheckConstraint(
            "(revoked_at IS NULL) = (revoked_reason IS NULL)", name="revocation_fields_consistent"
        ),
        # Partial index: revoking or counting a user's live sessions never scans dead rows.
        Index(
            "ix_auth_sessions_user_id_active",
            "user_id",
            postgresql_where=text("revoked_at IS NULL"),
        ),
        # Answers "when was this user last active?" for the inactive-user cleanup.
        Index("ix_auth_sessions_user_id_last_refreshed_at", "user_id", "last_refreshed_at"),
        # Finds the logins of one business day for the low-activity check.
        Index("ix_auth_sessions_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    refresh_token_jti: Mapped[uuid.UUID]
    previous_refresh_token_jti: Mapped[uuid.UUID | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_refreshed_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Idle expiry: pushed forward on every successful refresh, capped by the absolute expiry.
    # Indexed for the daily deletion of old sessions.
    expires_at: Mapped[datetime] = mapped_column(index=True)
    absolute_expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    revoked_reason: Mapped[SessionRevocationReason | None] = mapped_column(
        Enum(
            SessionRevocationReason,
            name="session_revocation_reason",
            native_enum=False,
            create_constraint=True,
            length=32,
            values_callable=lambda members: [member.value for member in members],
        )
    )
    user_agent: Mapped[str | None] = mapped_column(String(USER_AGENT_MAX_LENGTH))
    ip_address: Mapped[IPv4Address | IPv6Address | None] = mapped_column(INET)
