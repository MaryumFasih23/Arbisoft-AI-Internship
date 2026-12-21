import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Final

from sqlalchemy import exists, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.models import AuthSession, CleanupRun, CleanupStatus, User

# Arbitrary application-wide key of the advisory lock held during a cleanup.
_LOCK_KEY: Final = 7_203_514_862


@dataclass(frozen=True, slots=True)
class StartedRun:
    id: int
    inactive_since: datetime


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
    session: AsyncSession, *, scheduled_for: datetime | None, threshold: timedelta
) -> StartedRun | None:
    """Log the start of a run; None if this scheduled time was already completed.

    Call it while holding the cleanup lock. An unfinished run found then belongs to a process
    that failed or died, so it is taken over; `removed_users` keeps counting from where it was.
    """
    statement = insert(CleanupRun).values(
        scheduled_for=scheduled_for, inactive_since=func.now() - threshold
    )
    statement = statement.on_conflict_do_update(
        index_elements=["scheduled_for"],
        set_={
            "status": CleanupStatus.RUNNING,
            "inactive_since": statement.excluded.inactive_since,
            "started_at": func.now(),
            "finished_at": None,
            "error_type": None,
        },
        where=CleanupRun.status != CleanupStatus.COMPLETED,
    )
    row = (
        await session.execute(statement.returning(CleanupRun.id, CleanupRun.inactive_since))
    ).one_or_none()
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
