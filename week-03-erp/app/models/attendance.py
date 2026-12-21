import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, ForeignKey, Identity, Index, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Attendance(Base):
    """At most one attendance record per employee per business day.

    The unique constraint makes marking attendance idempotent and race-free across
    application instances (INSERT ... ON CONFLICT DO NOTHING); its leading `user_id`
    column also serves per-employee lookups.
    """

    __tablename__ = "attendance"
    __table_args__ = (
        UniqueConstraint("user_id", "attendance_date"),
        # Serves date filters and the newest-first listing order without a sort.
        Index("ix_attendance_attendance_date_id", "attendance_date", "id"),
        # Lets PostgreSQL unlink rows quickly when their session is deleted.
        Index(
            "ix_attendance_session_id",
            "session_id",
            postgresql_where=text("session_id IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    # Calendar day in the business time zone, computed when the record is written.
    attendance_date: Mapped[date]
    # The session whose continuous activity qualified the attendance; kept even if purged.
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("auth_sessions.id", ondelete="SET NULL")
    )
    marked_at: Mapped[datetime] = mapped_column(server_default=func.now())
