import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import ColumnElement, Date, and_, cast, exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import Attendance, AuthSession, Role, RoleName, User
from app.repositories.user_search import matches_user


@dataclass(frozen=True, slots=True)
class AttendancePolicy:
    threshold: timedelta
    timezone: str

    @classmethod
    def from_settings(cls, settings: Settings) -> "AttendancePolicy":
        return cls(
            threshold=timedelta(seconds=settings.attendance_threshold_seconds),
            timezone=settings.business_timezone,
        )


@dataclass(frozen=True, slots=True)
class AttendanceRecord:
    id: int
    employee_id: uuid.UUID
    employee_name: str
    employee_email: str
    attendance_date: date
    marked_at: datetime


@dataclass(frozen=True, slots=True)
class SessionAttendance:
    """How one staff session relates to attendance, evaluated with the database clock."""

    today: date
    recorded_at: datetime | None  # today's record, whichever session earned it
    session_started_at: datetime
    eligible_at: datetime
    counts_for: date  # business day this session earns, or already earned


@dataclass(frozen=True, slots=True)
class AttendanceFilters:
    employee_id: uuid.UUID | None = None
    search: str | None = None
    date_from: date | None = None
    date_to: date | None = None

    def conditions(self) -> list[ColumnElement[bool]]:
        conditions: list[ColumnElement[bool]] = []
        if self.employee_id is not None:
            conditions.append(Attendance.user_id == self.employee_id)
        if self.search is not None:
            matching_users = select(User.id).where(matches_user(self.search))
            conditions.append(Attendance.user_id.in_(matching_users))
        if self.date_from is not None:
            conditions.append(Attendance.attendance_date >= self.date_from)
        if self.date_to is not None:
            conditions.append(Attendance.attendance_date <= self.date_to)
        return conditions


def _qualified_at(policy: AttendancePolicy) -> ColumnElement[datetime]:
    # created_at is set by the database at login and never touched by a refresh, so it marks
    # the start of the continuous period.
    return AuthSession.created_at + policy.threshold


def _qualified_date(policy: AttendancePolicy) -> ColumnElement[date]:
    """Business day on which the session reached the threshold, however late it is recorded."""
    return cast(func.timezone(policy.timezone, _qualified_at(policy)), Date)


def attendance_due(policy: AttendancePolicy) -> ColumnElement[bool]:
    """Whether the session in an enclosing AuthSession/User query has unrecorded attendance."""
    staff_role_id = select(Role.id).where(Role.name == RoleName.STAFF).scalar_subquery()
    already_recorded = exists().where(
        Attendance.user_id == AuthSession.user_id,
        Attendance.attendance_date == _qualified_date(policy),
    )
    return and_(
        User.role_id == staff_role_id,
        _qualified_at(policy) <= func.now(),
        ~already_recorded.correlate(AuthSession),
    )


async def record_attendance(
    session: AsyncSession, session_id: uuid.UUID, policy: AttendancePolicy
) -> bool:
    """Record attendance earned by a live session; return whether a row was added.

    The unique constraint decides between concurrent requests and parallel sessions of the
    same employee: one insert wins and the others do nothing.
    """
    recorded_id = await session.scalar(
        insert(Attendance)
        .from_select(
            ["user_id", "attendance_date", "session_id"],
            select(AuthSession.user_id, _qualified_date(policy), AuthSession.id)
            .join(User, User.id == AuthSession.user_id)
            .where(AuthSession.id == session_id, attendance_due(policy)),
        )
        .on_conflict_do_nothing(index_elements=["user_id", "attendance_date"])
        .returning(Attendance.id)
    )
    return recorded_id is not None


async def get_session_attendance(
    session: AsyncSession, session_id: uuid.UUID, policy: AttendancePolicy
) -> SessionAttendance | None:
    today = cast(func.timezone(policy.timezone, func.now()), Date)
    recorded_at = (
        select(Attendance.marked_at)
        .where(Attendance.user_id == AuthSession.user_id, Attendance.attendance_date == today)
        .correlate(AuthSession)
        .scalar_subquery()
    )
    row = (
        await session.execute(
            select(
                today,
                recorded_at,
                AuthSession.created_at,
                _qualified_at(policy),
                _qualified_date(policy),
            ).where(AuthSession.id == session_id)
        )
    ).one_or_none()
    return SessionAttendance(*row) if row else None


async def list_attendance(
    session: AsyncSession, filters: AttendanceFilters, *, limit: int, offset: int
) -> tuple[list[AttendanceRecord], int]:
    conditions = filters.conditions()
    total = await session.scalar(select(func.count()).select_from(Attendance).where(*conditions))
    rows = await session.execute(
        select(
            Attendance.id,
            Attendance.user_id,
            User.full_name,
            User.email,
            Attendance.attendance_date,
            Attendance.marked_at,
        )
        .join(User, User.id == Attendance.user_id)
        .where(*conditions)
        .order_by(Attendance.attendance_date.desc(), Attendance.id.desc())
        .limit(limit)
        .offset(offset)
    )
    records = [
        AttendanceRecord(
            id=row[0],
            employee_id=row[1],
            employee_name=row[2],
            employee_email=row[3],
            attendance_date=row[4],
            marked_at=row[5],
        )
        for row in rows
    ]
    return records, total or 0
