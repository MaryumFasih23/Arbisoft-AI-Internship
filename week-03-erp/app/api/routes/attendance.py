from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import DbSession, SettingsDep
from app.api.openapi import ADMIN_ONLY, UNAUTHORIZED
from app.api.permissions import require_admin, require_roles
from app.models import RoleName
from app.repositories.attendance import AttendanceFilters, list_attendance
from app.repositories.sessions import Principal
from app.schemas.attendance import (
    AttendanceListParams,
    AttendanceResponse,
    SessionAttendanceResponse,
)
from app.schemas.common import Page
from app.services.attendance import session_attendance_overview

router = APIRouter(
    prefix="/attendance", tags=["attendance"], dependencies=[require_admin], responses=ADMIN_ONLY
)
staff_router = APIRouter(prefix="/attendance", tags=["attendance"], responses=UNAUTHORIZED)

StaffPrincipal = Annotated[Principal, Depends(require_roles(RoleName.STAFF))]


@staff_router.get(
    "/me",
    response_model=SessionAttendanceResponse,
    responses={status.HTTP_403_FORBIDDEN: {"description": "The caller is not staff"}},
)
async def read_own_attendance(
    principal: StaffPrincipal, session: DbSession, settings: SettingsDep
) -> SessionAttendanceResponse:
    """Whether today's attendance is recorded and when this session becomes eligible."""
    overview = await session_attendance_overview(session, settings, principal.session_id)
    return SessionAttendanceResponse.model_validate(overview)


@router.get("", response_model=Page[AttendanceResponse])
async def read_attendance(
    params: Annotated[AttendanceListParams, Query()], session: DbSession
) -> Page[AttendanceResponse]:
    """Employee attendance, newest day first."""
    filters = AttendanceFilters(
        employee_id=params.employee_id,
        search=params.search,
        date_from=params.date_from,
        date_to=params.date_to,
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
