import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, ForeignKey, Identity, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.sql import utc_today


class Attendance(Base):
    """At most one attendance record per employee per UTC day.

    The unique constraint makes marking attendance idempotent and race-free across
    application instances (INSERT ... ON CONFLICT DO NOTHING); its leading `user_id`
    column also serves per-employee lookups.
    """

    __tablename__ = "attendance"
    __table_args__ = (UniqueConstraint("user_id", "attendance_date"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    # Indexed for daily attendance statistics.
    attendance_date: Mapped[date] = mapped_column(server_default=utc_today(), index=True)
    # The session whose continuous activity qualified the attendance; kept even if purged.
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("auth_sessions.id", ondelete="SET NULL")
    )
    marked_at: Mapped[datetime] = mapped_column(server_default=func.now())
