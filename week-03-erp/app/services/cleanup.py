import logging
import time
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.db.session import create_session_factory
from app.models import SessionRevocationReason
from app.repositories import cleanup as cleanup_repo
from app.repositories import sessions as sessions_repo
from app.repositories.cleanup import ActivityPolicy, StartedRun

logger = logging.getLogger(__name__)


class CleanupOutcome(StrEnum):
    COMPLETED = "completed"
    ALREADY_COMPLETED = "already_completed"
    BUSY = "busy"


@dataclass(frozen=True, slots=True)
class CleanupResult:
    outcome: CleanupOutcome
    removed_users: int = 0
    deactivated_staff: int = 0


class InactiveUserCleanup:
    """The daily cleanup of inactive accounts, in two steps:

    1. Soft-deletes users without activity for the configured period.
    2. Deactivates staff who logged in on the previous business day but were active for less
       than the configured minimum that day.

    Safe to repeat and to start anywhere at any time: a database lock prevents overlapping runs,
    each batch is one short transaction, and a user who was handled is never selected again.
    """

    def __init__(self, engine: AsyncEngine, settings: Settings) -> None:
        self._engine = engine
        self._session_factory = create_session_factory(engine)
        self._threshold = settings.inactive_user_threshold
        self._activity_policy = ActivityPolicy(
            minimum=settings.staff_min_daily_activity,
            timezone=settings.business_timezone,
        )
        self._batch_size = settings.cleanup_batch_size

    async def run(self, scheduled_for: datetime | None = None) -> CleanupResult:
        """Run both steps. A given `scheduled_for` is completed at most once; a manual run has
        none and can be repeated at will."""
        async with cleanup_repo.cleanup_lock(self._engine) as acquired:
            if not acquired:
                logger.info("cleanup skipped: another process is running it")
                return CleanupResult(CleanupOutcome.BUSY)

            async with self._session_factory() as session:
                run = await cleanup_repo.start_run(
                    session,
                    scheduled_for=scheduled_for,
                    threshold=self._threshold,
                    timezone=self._activity_policy.timezone,
                )
                await session.commit()
            if run is None:
                logger.info(
                    "cleanup skipped: already completed", extra={"scheduled_for": scheduled_for}
                )
                return CleanupResult(CleanupOutcome.ALREADY_COMPLETED)
            return await self._execute(run, scheduled_for)

    async def _execute(self, run: StartedRun, scheduled_for: datetime | None) -> CleanupResult:
        started = time.perf_counter()
        context = {
            "run_id": run.id,
            "trigger": "manual" if scheduled_for is None else "scheduled",
            "scheduled_for": scheduled_for,
            "inactive_since": run.inactive_since,
            "activity_date": run.activity_date,
        }
        logger.info("cleanup started", extra=context)
        removed = deactivated = 0
        try:
            while batch := await self._remove_batch(run):
                removed += batch
            while batch := await self._deactivate_batch(run):
                deactivated += batch
        except Exception as exc:
            # Finished batches stay; the failed one was rolled back.
            counts = {"removed_users": removed, "deactivated_staff": deactivated}
            logger.warning("cleanup failed", extra={**context, **counts})
            await self._finish(run, exc)
            raise
        await self._finish(run)
        logger.info(
            "cleanup completed",
            extra={
                **context,
                "removed_users": removed,
                "deactivated_staff": deactivated,
                "duration_ms": round((time.perf_counter() - started) * 1000),
            },
        )
        return CleanupResult(CleanupOutcome.COMPLETED, removed, deactivated)

    async def _remove_batch(self, run: StartedRun) -> int:
        async with self._session_factory() as session:
            user_ids = await cleanup_repo.lock_inactive_users(
                session, run.inactive_since, limit=self._batch_size
            )
            if user_ids:
                await cleanup_repo.mark_users_removed(session, run.id, user_ids)
                await sessions_repo.revoke_user_sessions(
                    session, user_ids, SessionRevocationReason.USER_REMOVED
                )
                await session.commit()
        return len(user_ids)

    async def _deactivate_batch(self, run: StartedRun) -> int:
        async with self._session_factory() as session:
            user_ids = await cleanup_repo.lock_low_activity_staff(
                session, run.activity_date, self._activity_policy, limit=self._batch_size
            )
            if user_ids:
                await cleanup_repo.mark_staff_deactivated(session, run.id, user_ids)
                await sessions_repo.revoke_user_sessions(
                    session, user_ids, SessionRevocationReason.USER_DEACTIVATED
                )
                await session.commit()
                # The audit trail of who was deactivated and why, without another table.
                logger.info(
                    "staff deactivated for low activity",
                    extra={
                        "run_id": run.id,
                        "activity_date": run.activity_date,
                        "user_ids": [str(user_id) for user_id in user_ids],
                    },
                )
        return len(user_ids)

    async def _finish(self, run: StartedRun, error: Exception | None = None) -> None:
        async with self._session_factory() as session:
            await cleanup_repo.finish_run(session, run.id, error=error)
            await session.commit()
