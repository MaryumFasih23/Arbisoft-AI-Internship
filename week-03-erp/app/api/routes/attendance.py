from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import DbSession
from app.api.openapi import ADMIN_ONLY
from app.api.permissions import require_admin
from app.repositories.attendance import AttendanceFilters, list_attendance
from app.schemas.attendance import AttendanceListParams, AttendanceResponse
from app.schemas.common import Page

router = APIRouter(
    prefix="/attendance", tags=["attendance"], dependencies=[require_admin], responses=ADMIN_ONLY
)


@router.get("", response_model=Page[AttendanceResponse])
async def read_attendance(
    params: Annotated[AttendanceListParams, Query()], session: DbSession
) -> Page[AttendanceResponse]:
    """Employee attendance, newest day first."""
    filters = AttendanceFilters(
        employee_id=params.employee_id, date_from=params.date_from, date_to=params.date_to
    )
    records, total = await list_attendance(
        session, filters, limit=params.limit, offset=params.offset
    )
    return Page(
        items=[AttendanceResponse.model_validate(record) for record in records],
        total=total,
        limit=params.limit,
        offset=params.offset,
    )
