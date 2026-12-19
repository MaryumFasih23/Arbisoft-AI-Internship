import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Index, SmallInteger, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RoleAssignment(Base):
    """Append-only audit trail of every role a user has held.

    `users.role_id` is the authoritative current role (one indexed lookup per request);
    this table records how it got there. Both are written in the same transaction.
    Foreign keys use RESTRICT so history can never be silently deleted.
    """

    __tablename__ = "role_assignments"
    __table_args__ = (
        CheckConstraint(
            "previous_role_id IS DISTINCT FROM role_id", name="role_differs_from_previous"
        ),
        Index("ix_role_assignments_user_id_assigned_at", "user_id", "assigned_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    role_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT")
    )
    previous_role_id: Mapped[int | None] = mapped_column(
        SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT")
    )
    # NULL means the change was made by the system (for example admin bootstrap).
    assigned_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    assigned_at: Mapped[datetime] = mapped_column(server_default=func.now())
