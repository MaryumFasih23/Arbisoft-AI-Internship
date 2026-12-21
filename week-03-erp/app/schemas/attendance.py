import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import DateRangeParams, PageParams


class AttendanceListParams(DateRangeParams, PageParams):
    employee_id: uuid.UUID | None = None


class AttendanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: uuid.UUID
    employee_name: str
    employee_email: str
    attendance_date: date = Field(description="Calendar day in the business time zone")
    marked_at: datetime = Field(description="When the server recorded the attendance (UTC)")
