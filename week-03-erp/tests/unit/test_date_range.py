from datetime import date

import pytest

from app.core.exceptions import InvalidDateRangeError
from app.services.analytics import MAX_RANGE_DAYS, DateRange, resolve_range

TODAY = date(2026, 3, 10)


@pytest.mark.parametrize(
    ("date_from", "date_to", "expected"),
    [
        (None, None, DateRange(date(2026, 2, 9), TODAY)),
        (date(2026, 3, 1), None, DateRange(date(2026, 3, 1), TODAY)),
        (None, date(2026, 1, 30), DateRange(date(2026, 1, 1), date(2026, 1, 30))),
        (TODAY, TODAY, DateRange(TODAY, TODAY)),
    ],
)
def test_fills_in_missing_bounds(
    date_from: date | None, date_to: date | None, expected: DateRange
) -> None:
    assert resolve_range(date_from, date_to, today=TODAY) == expected


def test_includes_both_ends() -> None:
    assert len(resolve_range(None, None, today=TODAY).days()) == 30
    assert DateRange(TODAY, TODAY).days() == [TODAY]


def test_accepts_a_full_leap_year_but_nothing_longer() -> None:
    leap_year = resolve_range(date(2024, 1, 1), date(2024, 12, 31), today=TODAY)
    assert len(leap_year.days()) == MAX_RANGE_DAYS

    with pytest.raises(InvalidDateRangeError):
        resolve_range(date(2024, 1, 1), date(2025, 1, 1), today=TODAY)
