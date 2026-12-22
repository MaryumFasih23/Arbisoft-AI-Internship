import asyncio
from datetime import UTC, datetime, time, timedelta

import pytest
from pydantic import ValidationError

from app.jobs.scheduler import Schedule, run_on_schedule
from app.services.cleanup import CleanupOutcome, CleanupResult
from tests.conftest import SettingsFactory

DAILY = Schedule(at=time(2), interval=timedelta(hours=24))
NOW = datetime(2026, 1, 15, 12, tzinfo=UTC)


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        ("2026-01-15T01:59:59+00:00", "2026-01-14T02:00:00+00:00"),
        ("2026-01-15T02:00:00+00:00", "2026-01-15T02:00:00+00:00"),
        ("2026-01-15T23:00:00+00:00", "2026-01-15T02:00:00+00:00"),
        # The same moment expressed in another offset.
        ("2026-01-15T07:00:00+05:00", "2026-01-15T02:00:00+00:00"),
    ],
)
def test_latest_daily_time(now: str, expected: str) -> None:
    assert DAILY.latest(datetime.fromisoformat(now)) == datetime.fromisoformat(expected)


def test_shorter_intervals_count_from_the_configured_time() -> None:
    schedule = Schedule(at=time(2, 30), interval=timedelta(hours=6))

    assert schedule.latest(NOW) == datetime(2026, 1, 15, 8, 30, tzinfo=UTC)


async def test_retries_the_same_time_until_it_is_settled() -> None:
    stop = asyncio.Event()
    attempts: list[datetime] = []

    async def run(scheduled_for: datetime) -> CleanupResult:
        attempts.append(scheduled_for)
        if len(attempts) == 1:
            raise ConnectionError
        if len(attempts) == 2:
            return CleanupResult(CleanupOutcome.BUSY)
        asyncio.get_running_loop().call_later(0.05, stop.set)
        return CleanupResult(CleanupOutcome.COMPLETED)

    await run_on_schedule(run, DAILY, retry_seconds=0.01, stop=stop, clock=lambda: NOW)

    # Once completed it waits for the next day instead of running again.
    assert attempts == [datetime(2026, 1, 15, 2, tzinfo=UTC)] * 3


async def test_moves_on_to_the_next_time() -> None:
    stop = asyncio.Event()
    clock = iter([NOW, NOW + timedelta(days=1), NOW + timedelta(days=1), NOW + timedelta(days=2)])
    handled: list[datetime] = []

    async def run(scheduled_for: datetime) -> CleanupResult:
        handled.append(scheduled_for)
        if len(handled) == 2:
            stop.set()
        return CleanupResult(CleanupOutcome.COMPLETED)

    await run_on_schedule(run, DAILY, retry_seconds=1, stop=stop, clock=lambda: next(clock))

    assert [slot.day for slot in handled] == [15, 16]


def test_settings_are_validated(make_settings: SettingsFactory) -> None:
    assert make_settings(cleanup_time_utc="03:15").cleanup_time_utc == time(3, 15)
    with pytest.raises(ValidationError, match="CLEANUP_TIME_UTC"):
        make_settings(cleanup_time_utc="03:15+05:00")
    with pytest.raises(ValidationError, match="INACTIVE_USER_THRESHOLD_DAYS"):
        make_settings(
            inactive_user_threshold_days=1,
            session_idle_timeout_seconds=86_400,
            session_absolute_lifetime_seconds=172_800,
        )


def test_staff_activity_minimum_is_configurable(make_settings: SettingsFactory) -> None:
    assert make_settings().staff_min_daily_activity == timedelta(minutes=10)
    assert make_settings(staff_min_daily_activity_minutes=25).staff_min_daily_activity == timedelta(
        minutes=25
    )
    for invalid in (0, 1441):
        with pytest.raises(ValidationError):
            make_settings(staff_min_daily_activity_minutes=invalid)
