import uuid
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import InvalidTokenError
from app.repositories import attendance as attendance_repo
from app.repositories.attendance import AttendancePolicy, SessionAttendance


class AttendanceStatus(StrEnum):
    RECORDED = "recorded"
    IN_PROGRESS = "in_progress"
    # This session earned an earlier day (it ran past midnight); only a new login can earn today.
    NEW_SESSION_REQUIRED = "new_session_required"


@dataclass(frozen=True, slots=True)
class AttendanceOverview:
    status: AttendanceStatus
    timezone: str
    today: date
    recorded_at: datetime | None
    session_started_at: datetime
    eligible_at: datetime
    counts_for: date


def resolve_status(attendance: SessionAttendance) -> AttendanceStatus:
    if attendance.recorded_at is not None:
        return AttendanceStatus.RECORDED
    if attendance.counts_for < attendance.today:
        return AttendanceStatus.NEW_SESSION_REQUIRED
    return AttendanceStatus.IN_PROGRESS


async def session_attendance_overview(
    session: AsyncSession, settings: Settings, session_id: uuid.UUID
) -> AttendanceOverview:
    policy = AttendancePolicy.from_settings(settings)
    attendance = await attendance_repo.get_session_attendance(session, session_id, policy)
    if attendance is None:
        raise InvalidTokenError
    return AttendanceOverview(
        status=resolve_status(attendance),
        timezone=policy.timezone,
        today=attendance.today,
        recorded_at=attendance.recorded_at,
        session_started_at=attendance.session_started_at,
        eligible_at=attendance.eligible_at,
        counts_for=attendance.counts_for,
    )
