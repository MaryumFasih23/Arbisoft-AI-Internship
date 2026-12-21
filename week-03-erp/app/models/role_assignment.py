import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Identity,
    Index,
    SmallInteger,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RoleAssignment(Base):
    """Audit trail of every role a user has held, one row per period of activity.

    A role is active from `assigned_at` until `deactivated_at`; NULL marks the current one.
    The partial unique index makes two simultaneously active roles impossible.

    `users.role_id` is the authoritative current role (one indexed lookup per request);
    this table records how it got there. Both are written in the same transaction.
    Foreign keys use RESTRICT so history can never be silently deleted.
    """

    __tablename__ = "role_assignments"
    __table_args__ = (
        CheckConstraint(
            "previous_role_id IS DISTINCT FROM role_id", name="role_differs_from_previous"
        ),
        CheckConstraint("deactivated_at >= assigned_at", name="deactivated_after_assignment"),
        Index("ix_role_assignments_user_id_assigned_at", "user_id", "assigned_at"),
        Index(
            "uq_role_assignments_user_id_active",
            "user_id",
            unique=True,
            postgresql_where=text("deactivated_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    role_id: Mapped[int] = mapped_column(SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT"))
    previous_role_id: Mapped[int | None] = mapped_column(
        SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT")
    )
    # NULL means the change was made by the system (for example admin bootstrap).
    assigned_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    assigned_at: Mapped[datetime] = mapped_column(server_default=func.now())
    deactivated_at: Mapped[datetime | None]
