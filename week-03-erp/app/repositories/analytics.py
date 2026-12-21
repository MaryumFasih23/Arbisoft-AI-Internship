from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.models import Attendance, CustomerLogin


@dataclass(frozen=True, slots=True)
class CustomerCounts:
    total_logins: int = 0
    unique_customers: int = 0
    new_customers: int = 0


@dataclass(frozen=True, slots=True)
class AttendanceCounts:
    attendance_records: int = 0
    unique_employees: int = 0


@dataclass(frozen=True, slots=True)
class Statistics[Counts]:
    """Counts for the whole range and for each day that had activity."""

    summary: Counts
    by_day: dict[date, Counts]


async def customer_statistics(
    session: AsyncSession, date_from: date, date_to: date
) -> Statistics[CustomerCounts]:
    return await _aggregate(
        session,
        CustomerLogin.login_date,
        date_from,
        date_to,
        CustomerCounts,
        func.count(),
        func.count(CustomerLogin.user_id.distinct()),
        func.count().filter(CustomerLogin.is_first_login),
    )


async def attendance_statistics(
    session: AsyncSession, date_from: date, date_to: date
) -> Statistics[AttendanceCounts]:
    return await _aggregate(
        session,
        Attendance.attendance_date,
        date_from,
        date_to,
        AttendanceCounts,
        func.count(),
        func.count(Attendance.user_id.distinct()),
    )


async def _aggregate[Counts](
    session: AsyncSession,
    day: InstrumentedAttribute[date],
    date_from: date,
    date_to: date,
    counts_type: type[Counts],
    *counts: ColumnElement[Any],
) -> Statistics[Counts]:
    """Aggregate per day and over the whole range in one query.

    The range total needs its own grouping set: a customer active on three days is three daily
    uniques but one unique customer, so daily figures cannot simply be added up.
    """
    rows = await session.execute(
        select(day, *counts)
        .where(day.between(date_from, date_to))
        .group_by(func.grouping_sets(day, text("()")))
    )
    summary = counts_type()
    by_day: dict[date, Counts] = {}
    for row in rows:
        if row[0] is None:
            summary = counts_type(*row[1:])
        else:
            by_day[row[0]] = counts_type(*row[1:])
    return Statistics(summary=summary, by_day=by_day)
