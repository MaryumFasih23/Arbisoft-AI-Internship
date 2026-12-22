import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Final

from sqlalchemy import (
    ColumnElement,
    Date,
    DateTime,
    Interval,
    cast,
    exists,
    func,
    literal,
    select,
    type_coerce,
    update,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.models import AuthSession, CleanupRun, CleanupStatus, Role, RoleAssignment, RoleName, User

# Arbitrary application-wide key of the advisory lock held during a cleanup.
_LOCK_KEY: Final = 7_203_514_862


@dataclass(frozen=True, slots=True)
class StartedRun:
    id: int
    inactive_since: datetime
    activity_date: date


@dataclass(frozen=True, slots=True)
class ActivityPolicy:
    """How much activity a staff member needs on each business day they log in."""

    minimum: timedelta
    timezone: str


@asynccontextmanager
async def cleanup_lock(engine: AsyncEngine) -> AsyncIterator[bool]:
    """Hold the cluster-wide cleanup lock; yields False if another process has it.

    PostgreSQL releases the lock when the connection ends, so a crashed process cannot leave it
    behind. Autocommit keeps the connection from sitting in an open transaction meanwhile.
    """
    async with engine.connect() as connection:
        connection = await connection.execution_options(isolation_level="AUTOCOMMIT")
        acquired = bool(await connection.scalar(select(func.pg_try_advisory_lock(_LOCK_KEY))))
        try:
            yield acquired
        finally:
            if acquired:
                await connection.execute(select(func.pg_advisory_unlock(_LOCK_KEY)))


async def start_run(
    session: AsyncSession, *, scheduled_for: datetime | None, threshold: timedelta, timezone: str
) -> StartedRun | None:
    """Log the start of a run; None if this scheduled time was already completed.

    The activity date is the business day before the one containing the scheduled time, or the
    current time for a manual run: the latest day that has fully ended.

    Call it while holding the cleanup lock. An unfinished run found then belongs to a process
    that failed or died, so it is taken over; the counts keep going from where they were.
    """
    reference = func.coalesce(literal(scheduled_for, DateTime(timezone=True)), func.now())
    statement = insert(CleanupRun).values(
        scheduled_for=scheduled_for,
        inactive_since=func.now() - threshold,
        activity_date=cast(func.timezone(timezone, reference), Date) - 1,
    )
    statement = statement.on_conflict_do_update(
        index_elements=["scheduled_for"],
        set_={
            "status": CleanupStatus.RUNNING,
            "inactive_since": statement.excluded.inactive_since,
            "activity_date": statement.excluded.activity_date,
            "started_at": func.now(),
            "finished_at": None,
            "error_type": None,
        },
        where=CleanupRun.status != CleanupStatus.COMPLETED,
    )
    returning = statement.returning(
        CleanupRun.id,
        CleanupRun.inactive_since,
        type_coerce(CleanupRun.activity_date, Date),  # never NULL: this statement sets it
    )
    row = (await session.execute(returning)).one_or_none()
    return StartedRun(*row) if row else None


async def finish_run(session: AsyncSession, run_id: int, *, error: Exception | None = None) -> None:
    await session.execute(
        update(CleanupRun)
        .where(CleanupRun.id == run_id)
        .values(
            status=CleanupStatus.FAILED if error else CleanupStatus.COMPLETED,
            finished_at=func.clock_timestamp(),
            error_type=type(error).__name__ if error else None,
        )
    )


async def lock_inactive_users(
    session: AsyncSession, inactive_since: datetime, *, limit: int
) -> list[uuid.UUID]:
    """Lock the next users whose last activity is at or before `inactive_since`.

    Activity is the latest of: creation or reactivation, login, and session refresh.

    A login updates the user row. If it is in progress the row is skipped; if it finished after
    this query began, PostgreSQL re-checks the row before locking it and drops the user. If this
    lock comes first, the login waits and then finds the account removed. A refresh needs a live
    session, which by configuration was active far more recently than the threshold.
    """
    refreshed_later = exists().where(
        AuthSession.user_id == User.id, AuthSession.last_refreshed_at > inactive_since
    )
    last_sign_in = func.greatest(User.activated_at, User.last_login_at)
    rows = await session.scalars(
        select(User.id)
        .where(
            User.deleted_at.is_(None),
            ~User.is_primary_admin,
            last_sign_in <= inactive_since,
            ~refreshed_later,
        )
        .order_by(last_sign_in, User.id)
        .limit(limit)
        .with_for_update(key_share=True, skip_locked=True)
    )
    return list(rows)


async def mark_users_removed(session: AsyncSession, run_id: int, user_ids: list[uuid.UUID]) -> None:
    """Soft-delete locked users and count them in the run, in the caller's transaction."""
    await session.execute(
        update(User)
        .where(User.id.in_(user_ids))
        .values(deleted_at=func.now(), is_active=False)
        .execution_options(synchronize_session=False)
    )
    await session.execute(
        update(CleanupRun)
        .where(CleanupRun.id == run_id)
        .values(removed_users=CleanupRun.removed_users + len(user_ids))
        .execution_options(synchronize_session=False)
    )


def _day_start(day: date, timezone: str) -> ColumnElement[datetime]:
    """The moment a business day begins: midnight in the business time zone."""
    return func.timezone(timezone, cast(literal(day, Date), DateTime))


def _activity_on(
    day_start: ColumnElement[datetime], day_end: ColumnElement[datetime]
) -> ColumnElement[timedelta]:
    """Total active time of the user in the enclosing query within [day_start, day_end).

    A session is active from login until its last refresh: the span in which the server saw it
    in use. The browser refreshes on user activity at most every fifth of the idle timeout, so
    this can fall short of the real time by that much, never exceed it. Parallel sessions (two
    tabs or devices) are merged first, so the same minute never counts twice.
    """
    active = func.tstzrange(
        func.greatest(AuthSession.created_at, day_start),
        func.least(AuthSession.last_refreshed_at, day_end),
    )
    periods = (
        select(func.unnest(func.range_agg(active)).label("period"))
        .where(
            AuthSession.user_id == User.id,
            AuthSession.created_at < day_end,
            # Served by the (user_id, last_refreshed_at) index.
            AuthSession.last_refreshed_at > day_start,
        )
        .correlate(User)
        .subquery()
    )
    timestamp = DateTime(timezone=True)
    length = func.upper(periods.c.period, type_=timestamp) - func.lower(
        periods.c.period, type_=timestamp
    )
    total = select(func.coalesce(func.sum(length), timedelta(0))).select_from(periods)
    return type_coerce(total.scalar_subquery(), Interval)


async def lock_low_activity_staff(
    session: AsyncSession, activity_date: date, policy: ActivityPolicy, *, limit: int
) -> list[uuid.UUID]:
    """Lock the next active staff who logged in on `activity_date` but were active for less
    than the minimum that day.

    Only users who were staff, and active, for the whole check are considered: a role change or
    a reactivation since the day began excludes the user, so an admin's decision is never
    overridden by activity from before it. The primary admin is excluded too.

    Concurrent logins and admin changes lock the user row: such rows are skipped, and a row
    changed after this query began is re-checked before it is locked.
    """
    day_start = _day_start(activity_date, policy.timezone)
    day_end = _day_start(activity_date + timedelta(days=1), policy.timezone)
    staff_role_id = select(Role.id).where(Role.name == RoleName.STAFF).scalar_subquery()
    logged_in = exists().where(
        AuthSession.user_id == User.id,
        AuthSession.created_at >= day_start,
        AuthSession.created_at < day_end,
        AuthSession.last_refreshed_at >= day_start,
    )
    role_changed = exists().where(
        RoleAssignment.user_id == User.id, RoleAssignment.assigned_at >= day_start
    )
    rows = await session.scalars(
        select(User.id)
        .where(
            User.role_id == staff_role_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            ~User.is_primary_admin,
            User.activated_at < day_start,
            ~role_changed,
            logged_in,
            _activity_on(day_start, day_end) < policy.minimum,
        )
        .order_by(User.id)
        .limit(limit)
        .with_for_update(key_share=True, skip_locked=True)
    )
    return list(rows)


async def mark_staff_deactivated(
    session: AsyncSession, run_id: int, user_ids: list[uuid.UUID]
) -> None:
    """Deactivate locked staff and count them in the run, in the caller's transaction."""
    await session.execute(
        update(User)
        .where(User.id.in_(user_ids))
        .values(is_active=False)
        .execution_options(synchronize_session=False)
    )
    await session.execute(
        update(CleanupRun)
        .where(CleanupRun.id == run_id)
        .values(deactivated_staff=CleanupRun.deactivated_staff + len(user_ids))
        .execution_options(synchronize_session=False)
    )
