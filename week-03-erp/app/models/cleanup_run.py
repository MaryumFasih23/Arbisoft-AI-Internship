from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import BigInteger, CheckConstraint, Enum, Identity, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CleanupStatus(StrEnum):
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class CleanupRun(Base):
    """One execution of the daily cleanup.

    The unique `scheduled_for` lets any number of scheduler processes agree on who handles a
    scheduled time. Manual runs have no scheduled time.
    """

    __tablename__ = "cleanup_runs"
    __table_args__ = (
        CheckConstraint("(status = 'running') = (finished_at IS NULL)", name="finished_consistent"),
        CheckConstraint("removed_users >= 0", name="removed_users_non_negative"),
        CheckConstraint("deactivated_staff >= 0", name="deactivated_staff_non_negative"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    scheduled_for: Mapped[datetime | None] = mapped_column(unique=True)
    status: Mapped[CleanupStatus] = mapped_column(
        Enum(
            CleanupStatus,
            name="cleanup_status",
            native_enum=False,
            create_constraint=True,
            length=16,
            values_callable=lambda members: [member.value for member in members],
        ),
        server_default=text("'running'"),
    )
    # Users without activity after this moment were removed.
    inactive_since: Mapped[datetime]
    removed_users: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # Business day whose staff activity was checked; NULL for runs from before that check existed.
    activity_date: Mapped[date | None]
    deactivated_staff: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    started_at: Mapped[datetime] = mapped_column(server_default=func.now())
    finished_at: Mapped[datetime | None]
    error_type: Mapped[str | None] = mapped_column(String(100))
