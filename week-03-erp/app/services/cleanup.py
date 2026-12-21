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
from app.repositories.cleanup import StartedRun

logger = logging.getLogger(__name__)


class CleanupOutcome(StrEnum):
    COMPLETED = "completed"
    ALREADY_COMPLETED = "already_completed"
    BUSY = "busy"


@dataclass(frozen=True, slots=True)
class CleanupResult:
    outcome: CleanupOutcome
    removed_users: int = 0


class InactiveUserCleanup:
    """Soft-deletes users without activity for the configured period.

    Safe to repeat and to start anywhere at any time: a database lock prevents overlapping runs,
    each batch is one short transaction, and a removed user is never selected again.
    """

    def __init__(self, engine: AsyncEngine, settings: Settings) -> None:
        self._engine = engine
        self._session_factory = create_session_factory(engine)
        self._threshold = settings.inactive_user_threshold
        self._batch_size = settings.cleanup_batch_size

    async def run(self, scheduled_for: datetime | None = None) -> CleanupResult:
        """Remove inactive users. A given `scheduled_for` is completed at most once."""
        async with cleanup_repo.cleanup_lock(self._engine) as acquired:
            if not acquired:
                logger.info("cleanup skipped: another process is running it")
                return CleanupResult(CleanupOutcome.BUSY)

            async with self._session_factory() as session:
                run = await cleanup_repo.start_run(
                    session, scheduled_for=scheduled_for, threshold=self._threshold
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
            "scheduled_for": scheduled_for,
            "inactive_since": run.inactive_since,
        }
        logger.info("cleanup started", extra=context)
        removed = 0
        try:
            while batch := await self._remove_batch(run):
                removed += batch
        except Exception as exc:
            # Finished batches stay removed; the failed one was rolled back.
            logger.warning("cleanup failed", extra={**context, "removed_users": removed})
            await self._finish(run, exc)
            raise
        await self._finish(run)
        logger.info(
            "cleanup completed",
            extra={
                **context,
                "removed_users": removed,
                "duration_ms": round((time.perf_counter() - started) * 1000),
            },
        )
        return CleanupResult(CleanupOutcome.COMPLETED, removed)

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

    async def _finish(self, run: StartedRun, error: Exception | None = None) -> None:
        async with self._session_factory() as session:
            await cleanup_repo.finish_run(session, run.id, error=error)
            await session.commit()
