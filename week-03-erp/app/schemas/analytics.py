from datetime import date

from pydantic import BaseModel, ConfigDict, Field


class CustomerCountsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total_logins: int = Field(description="Every successful customer login")
    unique_customers: int = Field(description="Distinct customers who logged in")
    new_customers: int = Field(description="Customers whose first-ever login was in the period")


class AttendanceCountsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    attendance_records: int = Field(description="Attendance records (one per employee per day)")
    unique_employees: int = Field(description="Distinct employees with attendance")


class DailyCustomerCounts(CustomerCountsResponse):
    date: date


class DailyAttendanceCounts(AttendanceCountsResponse):
    date: date


class _ReportResponse(BaseModel):
    timezone: str = Field(description="Time zone that defines the calendar days")
    date_from: date
    date_to: date


class CustomerReportResponse(_ReportResponse):
    summary: CustomerCountsResponse = Field(description="Counts over the whole range")
    days: list[DailyCustomerCounts] = Field(description="Every day, including those without logins")


class AttendanceReportResponse(_ReportResponse):
    summary: AttendanceCountsResponse = Field(description="Counts over the whole range")
    days: list[DailyAttendanceCounts] = Field(
        description="Every day, including those without attendance"
    )
