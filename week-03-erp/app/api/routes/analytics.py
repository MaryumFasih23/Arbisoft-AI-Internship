from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import AnalyticsServiceDep
from app.api.openapi import ADMIN_ONLY
from app.api.permissions import require_admin
from app.schemas.analytics import (
    AttendanceCountsResponse,
    AttendanceReportResponse,
    CustomerCountsResponse,
    CustomerReportResponse,
    DailyAttendanceCounts,
    DailyCustomerCounts,
)
from app.schemas.common import DateRangeParams

router = APIRouter(
    prefix="/analytics", tags=["analytics"], dependencies=[require_admin], responses=ADMIN_ONLY
)

DateRangeQuery = Annotated[DateRangeParams, Query()]


@router.get("/customers", response_model=CustomerReportResponse)
async def read_customer_statistics(
    params: DateRangeQuery, analytics: AnalyticsServiceDep
) -> CustomerReportResponse:
    """Customer logins per day and for the range (default: the last 30 days, at most 366)."""
    report = await analytics.customers(params.date_from, params.date_to)
    return CustomerReportResponse(
        timezone=report.timezone,
        date_from=report.date_range.start,
        date_to=report.date_range.end,
        summary=CustomerCountsResponse.model_validate(report.summary),
        days=[DailyCustomerCounts(date=day, **asdict(counts)) for day, counts in report.days],
    )


@router.get("/attendance", response_model=AttendanceReportResponse)
async def read_attendance_statistics(
    params: DateRangeQuery, analytics: AnalyticsServiceDep
) -> AttendanceReportResponse:
    """Employee attendance per day and for the range (default: the last 30 days, at most 366)."""
    report = await analytics.attendance(params.date_from, params.date_to)
    return AttendanceReportResponse(
        timezone=report.timezone,
        date_from=report.date_range.start,
        date_to=report.date_range.end,
        summary=AttendanceCountsResponse.model_validate(report.summary),
        days=[DailyAttendanceCounts(date=day, **asdict(counts)) for day, counts in report.days],
    )
