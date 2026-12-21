from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Attendance, RoleName, User
from app.repositories.attendance import SessionAttendance
from app.services.attendance import AttendanceStatus, resolve_status
from tests.factories import (
    ATTENDANCE_URL,
    bearer,
    create_account,
    create_user,
    login,
    set_session_start,
)

OWN_ATTENDANCE_URL = f"{ATTENDANCE_URL}/me"
TODAY = date(2026, 5, 2)
NOW = datetime(2026, 5, 2, 9, tzinfo=UTC)


@pytest.mark.parametrize(
    ("recorded_at", "counts_for", "expected"),
    [
        (None, TODAY, AttendanceStatus.IN_PROGRESS),
        (NOW, TODAY, AttendanceStatus.RECORDED),
        # Started shortly before midnight: it will count for tomorrow.
        (None, TODAY + timedelta(days=1), AttendanceStatus.IN_PROGRESS),
        # Ran past midnight after earning yesterday's record.
        (None, TODAY - timedelta(days=1), AttendanceStatus.NEW_SESSION_REQUIRED),
        (NOW, TODAY - timedelta(days=1), AttendanceStatus.RECORDED),
    ],
)
def test_status(recorded_at: datetime | None, counts_for: date, expected: AttendanceStatus) -> None:
    attendance = SessionAttendance(
        today=TODAY,
        recorded_at=recorded_at,
        session_started_at=NOW,
        eligible_at=NOW,
        counts_for=counts_for,
    )
    assert resolve_status(attendance) is expected


@pytest.fixture
async def staff(app: FastAPI, db_session: AsyncSession) -> User:
    return await create_account(db_session, app.state.password_hasher, role=RoleName.STAFF)


async def test_staff_follow_their_progress_until_recorded(
    client: AsyncClient, db_session: AsyncSession, staff: User
) -> None:
    token = (await login(client, staff.email))["access_token"]

    before = (await client.get(OWN_ATTENDANCE_URL, headers=bearer(token))).json()
    await set_session_start(db_session, token, datetime.now(UTC) - timedelta(minutes=30))
    after = (await client.get(OWN_ATTENDANCE_URL, headers=bearer(token))).json()

    assert before["status"] == "in_progress"
    assert before["recorded_at"] is None
    waiting = datetime.fromisoformat(before["eligible_at"]) - datetime.fromisoformat(
        before["session_started_at"]
    )
    assert waiting == timedelta(minutes=30)
    # The request itself recorded the attendance it then reports.
    assert after["status"] == "recorded"
    assert after["recorded_at"] is not None


@pytest.mark.parametrize("role", [RoleName.ADMIN, RoleName.CUSTOMER])
async def test_only_staff_have_an_attendance_status(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession, role: RoleName
) -> None:
    user = await create_account(db_session, app.state.password_hasher, role=role)
    token = (await login(client, user.email))["access_token"]

    assert (await client.get(OWN_ATTENDANCE_URL, headers=bearer(token))).status_code == 403
    assert (await client.get(OWN_ATTENDANCE_URL)).status_code == 401


async def test_admin_searches_attendance_by_employee(
    client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str]
) -> None:
    for email in ("sara.khan@example.com", "omar@example.com"):
        user = await create_user(db_session, email=email)
        db_session.add(Attendance(user_id=user.id, attendance_date=TODAY))
    await db_session.commit()

    async def emails(term: str) -> list[str]:
        response = await client.get(ATTENDANCE_URL, params={"search": term}, headers=admin_headers)
        assert response.json()["total"] == len(response.json()["items"])
        return [item["employee_email"] for item in response.json()["items"]]

    assert await emails("KHAN") == ["sara.khan@example.com"]
    assert await emails("%%") == []
