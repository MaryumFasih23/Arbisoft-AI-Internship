import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta

from app.core.config import Settings
from app.services.cleanup import CleanupOutcome, CleanupResult

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Schedule:
    """Fixed UTC times: `at`, and every `interval` before and after it.

    Every process derives the same times from the same settings, which is what lets the database
    recognise that two of them are handling the same one.
    """

    at: time
    interval: timedelta

    @classmethod
    def from_settings(cls, settings: Settings) -> "Schedule":
        return cls(
            at=settings.cleanup_time_utc, interval=timedelta(hours=settings.cleanup_interval_hours)
        )

    def latest(self, now: datetime) -> datetime:
        """The most recent scheduled time at or before `now`."""
        anchor = datetime.combine(datetime(1970, 1, 1, tzinfo=UTC), self.at, tzinfo=UTC)
        return anchor + (now - anchor) // self.interval * self.interval


async def run_on_schedule(
    run: Callable[[datetime], Awaitable[CleanupResult]],
    schedule: Schedule,
    *,
    retry_seconds: float,
    stop: asyncio.Event,
    clock: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> None:
    """Handle each scheduled time once, until `stop` is set.

    The latest scheduled time is handled at startup, so a run missed while no process was up is
    caught up. After a failure, or while another process is busy with it, the same time is tried
    again after `retry_seconds`.
    """
    while not stop.is_set():
        scheduled_for = schedule.latest(clock())
        try:
            result = await run(scheduled_for)
            is_settled = result.outcome is not CleanupOutcome.BUSY
        except Exception:
            logger.exception("scheduled cleanup failed", extra={"scheduled_for": scheduled_for})
            is_settled = False

        until_next = (scheduled_for + schedule.interval - clock()).total_seconds()
        delay = max(until_next if is_settled else min(retry_seconds, until_next), 0)
        logger.info("next cleanup attempt", extra={"in_seconds": round(delay)})
        try:
            await asyncio.wait_for(stop.wait(), timeout=delay)
        except TimeoutError:
            continue
