from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Final
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import InvalidDateRangeError
from app.repositories import analytics as analytics_repo
from app.repositories.analytics import AttendanceCounts, CustomerCounts, Statistics

DEFAULT_RANGE_DAYS: Final = 30
MAX_RANGE_DAYS: Final = 366


@dataclass(frozen=True, slots=True)
class DateRange:
    """Inclusive range of business days."""

    start: date
    end: date

    def days(self) -> list[date]:
        return [self.start + timedelta(days=n) for n in range((self.end - self.start).days + 1)]


@dataclass(frozen=True, slots=True)
class Report[Counts]:
    timezone: str
    date_range: DateRange
    summary: Counts
    days: list[tuple[date, Counts]]


def resolve_range(date_from: date | None, date_to: date | None, *, today: date) -> DateRange:
    """Fill in missing bounds: up to today, and 30 days long."""
    end = date_to or today
    start = date_from or end - timedelta(days=DEFAULT_RANGE_DAYS - 1)
    if start > end:
        raise InvalidDateRangeError("date_from must not be after date_to or today")
    if (end - start).days >= MAX_RANGE_DAYS:
        raise InvalidDateRangeError(f"The date range must not exceed {MAX_RANGE_DAYS} days")
    return DateRange(start=start, end=end)


class AnalyticsService:
    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
        self._timezone = settings.business_timezone

    async def customers(
        self, date_from: date | None, date_to: date | None
    ) -> Report[CustomerCounts]:
        date_range = self._range(date_from, date_to)
        statistics = await analytics_repo.customer_statistics(
            self._session, date_range.start, date_range.end
        )
        return self._report(date_range, statistics, CustomerCounts())

    async def attendance(
        self, date_from: date | None, date_to: date | None
    ) -> Report[AttendanceCounts]:
        date_range = self._range(date_from, date_to)
        statistics = await analytics_repo.attendance_statistics(
            self._session, date_range.start, date_range.end
        )
        return self._report(date_range, statistics, AttendanceCounts())

    def _range(self, date_from: date | None, date_to: date | None) -> DateRange:
        today = datetime.now(ZoneInfo(self._timezone)).date()
        return resolve_range(date_from, date_to, today=today)

    def _report[Counts](
        self, date_range: DateRange, statistics: Statistics[Counts], no_activity: Counts
    ) -> Report[Counts]:
        """List every day of the range, including days without any activity."""
        return Report(
            timezone=self._timezone,
            date_range=date_range,
            summary=statistics.summary,
            days=[(day, statistics.by_day.get(day, no_activity)) for day in date_range.days()],
        )
