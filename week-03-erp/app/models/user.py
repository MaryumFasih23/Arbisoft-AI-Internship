import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.role import ADMIN_ROLE_ID, Role

EMAIL_MAX_LENGTH = 254  # RFC 5321 path limit
FULL_NAME_MAX_LENGTH = 100


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        # Emails are normalised to lower case by the application; the database enforces it
        # so the unique constraint is effectively case-insensitive.
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        CheckConstraint("length(trim(full_name)) > 0", name="full_name_not_blank"),
        CheckConstraint("failed_login_attempts >= 0", name="failed_login_attempts_non_negative"),
        # The primary admin can be neither demoted nor deactivated, whatever the caller does.
        CheckConstraint(
            f"NOT is_primary_admin OR (is_active AND role_id = {ADMIN_ROLE_ID})",
            name="primary_admin_protected",
        ),
        CheckConstraint("deleted_at IS NULL OR NOT is_active", name="deleted_users_inactive"),
        # Unique among existing accounts: a removed user's address can be registered again.
        Index("uq_users_email", "email", unique=True, postgresql_where=text("deleted_at IS NULL")),
        # Serves the default admin listing order without sorting the table.
        Index(
            "ix_users_created_at_id",
            "created_at",
            "id",
            postgresql_where=text("deleted_at IS NULL"),
        ),
        # Lets the cleanup job find inactive accounts, oldest first, without scanning the rest.
        Index(
            "ix_users_last_sign_in",
            text("GREATEST(activated_at, last_login_at)"),
            "id",
            postgresql_where=text("deleted_at IS NULL AND NOT is_primary_admin"),
        ),
        # Trigram index: substring search on email or name without a sequential scan.
        Index(
            "ix_users_search_trgm",
            "email",
            "full_name",
            postgresql_using="gin",
            postgresql_ops={"email": "gin_trgm_ops", "full_name": "gin_trgm_ops"},
        ),
        Index(
            "uq_users_primary_admin",
            "is_primary_admin",
            unique=True,
            postgresql_where=text("is_primary_admin"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, default=uuid.uuid4, server_default=func.gen_random_uuid()
    )
    email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH))
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(FULL_NAME_MAX_LENGTH))
    role_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT"), index=True
    )
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    is_primary_admin: Mapped[bool] = mapped_column(server_default=text("false"))
    failed_login_attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    locked_until: Mapped[datetime | None]
    last_login_at: Mapped[datetime | None]
    # Creation or latest reactivation: inactivity is never counted from before this moment.
    activated_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Set when the account is removed. The row stays because history refers to it.
    deleted_at: Mapped[datetime | None]

    # lazy="raise" forbids implicit lazy loading, which is illegal under asyncio and the
    # usual cause of N+1 queries; callers must load related rows explicitly.
    role: Mapped[Role] = relationship(lazy="raise")
