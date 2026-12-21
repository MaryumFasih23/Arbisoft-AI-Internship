import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import DateRangeParams, PageParams, UserSearch
from app.services.attendance import AttendanceStatus


class AttendanceListParams(DateRangeParams, PageParams):
    employee_id: uuid.UUID | None = None
    search: UserSearch = None


class SessionAttendanceResponse(BaseModel):
    """The caller's attendance today and what the current session still contributes."""

    model_config = ConfigDict(from_attributes=True)

    status: AttendanceStatus
    timezone: str = Field(description="Time zone that defines the calendar days")
    today: date
    recorded_at: datetime | None = Field(description="When today's attendance was recorded")
    session_started_at: datetime
    eligible_at: datetime = Field(description="When this session reaches the required time")
    counts_for: date = Field(description="Calendar day that this session counts for")


class AttendanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: uuid.UUID
    employee_name: str
    employee_email: str
    attendance_date: date = Field(description="Calendar day in the business time zone")
    marked_at: datetime = Field(description="When the server recorded the attendance (UTC)")
