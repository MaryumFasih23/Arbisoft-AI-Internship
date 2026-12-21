import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Attendance, AuthSession, RoleName, User
from tests.conftest import SettingsFactory, http_client, running_app
from tests.factories import (
    ATTENDANCE_URL,
    LOGOUT_URL,
    ME_URL,
    REFRESH_URL,
    bearer,
    create_account,
    create_user,
    login,
    set_session_start,
)
from tests.integration.test_resource_usage import count_queries

THRESHOLD = timedelta(minutes=30)
ONE_MINUTE = timedelta(minutes=1)


@pytest.fixture
async def staff(app: FastAPI, db_session: AsyncSession) -> User:
    return await create_account(db_session, app.state.password_hasher, role=RoleName.STAFF)


async def _login_started(
    client: AsyncClient, db_session: AsyncSession, user: User, *, ago: timedelta
) -> dict[str, str]:
    tokens = await login(client, user.email)
    await set_session_start(db_session, tokens["access_token"], datetime.now(UTC) - ago)
    return tokens


async def _dates(db_session: AsyncSession, user: User) -> list[date]:
    rows = await db_session.scalars(
        select(Attendance.attendance_date)
        .where(Attendance.user_id == user.id)
        .order_by(Attendance.attendance_date)
    )
    return list(rows)


async def _refresh(client: AsyncClient, tokens: dict[str, str]) -> dict[str, str]:
    response = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})
    assert response.status_code == 200
    rotated: dict[str, str] = response.json()
    return rotated


class TestEligibility:
    async def test_session_shorter_than_threshold_does_not_qualify(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await _login_started(client, db_session, staff, ago=THRESHOLD - ONE_MINUTE)

        await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        await _refresh(client, tokens)

        assert await _dates(db_session, staff) == []

    async def test_authenticated_request_records_attendance_after_threshold(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await _login_started(client, db_session, staff, ago=THRESHOLD)

        response = await client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert response.status_code == 200
        assert len(await _dates(db_session, staff)) == 1

    async def test_refreshes_preserve_the_session_start(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        """Refreshing never restarts the clock, and a refresh alone can earn attendance."""
        tokens = await _login_started(client, db_session, staff, ago=THRESHOLD - ONE_MINUTE)
        tokens = await _refresh(client, tokens)
        assert await _dates(db_session, staff) == []

        # One more minute passes; only the original start counts.
        await db_session.execute(
            update(AuthSession).values(created_at=AuthSession.created_at - ONE_MINUTE)
        )
        await db_session.commit()
        await _refresh(client, tokens)

        assert len(await _dates(db_session, staff)) == 1

    async def test_expired_session_does_not_qualify_and_new_login_starts_over(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        old = await _login_started(client, db_session, staff, ago=THRESHOLD)
        await db_session.execute(
            update(AuthSession).values(expires_at=func.now() - timedelta(seconds=1))
        )
        await db_session.commit()

        expired = await client.get(ME_URL, headers=bearer(old["access_token"]))
        new = await login(client, staff.email)
        await client.get(ME_URL, headers=bearer(new["access_token"]))

        assert expired.status_code == 401
        assert await _dates(db_session, staff) == []

    async def test_revoked_session_does_not_qualify(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        await client.post(LOGOUT_URL, headers=bearer(tokens["access_token"]))
        await set_session_start(db_session, tokens["access_token"], datetime.now(UTC) - THRESHOLD)

        response = await client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert response.status_code == 401
        assert await _dates(db_session, staff) == []

    async def test_separate_short_sessions_do_not_add_up(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        for _ in range(2):
            tokens = await _login_started(client, db_session, staff, ago=timedelta(minutes=20))
            await client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert await _dates(db_session, staff) == []

    @pytest.mark.parametrize("role", [RoleName.CUSTOMER, RoleName.ADMIN])
    async def test_only_staff_receive_attendance(
        self, app: FastAPI, client: AsyncClient, db_session: AsyncSession, role: RoleName
    ) -> None:
        user = await create_account(db_session, app.state.password_hasher, role=role)
        tokens = await _login_started(client, db_session, user, ago=THRESHOLD)

        await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        await _refresh(client, tokens)

        assert await _dates(db_session, user) == []


class TestDuplicatePrevention:
    async def test_concurrent_requests_across_sessions_record_once(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        sessions = [
            await _login_started(client, db_session, staff, ago=THRESHOLD) for _ in range(3)
        ]

        responses = await asyncio.gather(
            *(
                client.get(ME_URL, headers=bearer(tokens["access_token"]))
                for tokens in sessions * 5
            ),
            *(
                client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})
                for tokens in sessions
            ),
        )

        assert {response.status_code for response in responses} == {200}
        assert len(await _dates(db_session, staff)) == 1

    async def test_no_extra_queries_once_recorded(
        self, app: FastAPI, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await _login_started(client, db_session, staff, ago=THRESHOLD)
        headers = bearer(tokens["access_token"])
        await client.get(ME_URL, headers=headers)

        with count_queries(app.state.engine) as statements:
            await client.get(ME_URL, headers=headers)

        assert len(statements) == 1


class TestBusinessDay:
    """Sessions reach the 30-minute mark around midnight in Karachi (UTC+5)."""

    @pytest.fixture
    async def karachi_client(
        self, make_settings: SettingsFactory, migrated_database: None, clean_database: None
    ) -> AsyncIterator[AsyncClient]:
        settings = make_settings(business_timezone="Asia/Karachi")
        async with running_app(settings) as application, http_client(application) as client:
            yield client

    @pytest.mark.parametrize(
        ("login_utc", "expected"),
        [
            # 23:29 local login qualifies at 23:59 the same day.
            (datetime(2026, 3, 10, 18, 29, tzinfo=UTC), date(2026, 3, 10)),
            # 23:30 local login qualifies at exactly midnight, on the next day.
            (datetime(2026, 3, 10, 18, 30, tzinfo=UTC), date(2026, 3, 11)),
            # Same UTC day as above, but already the next business day at login.
            (datetime(2026, 3, 10, 20, 0, tzinfo=UTC), date(2026, 3, 11)),
        ],
    )
    async def test_day_is_when_the_threshold_was_reached(
        self,
        app: FastAPI,
        karachi_client: AsyncClient,
        db_session: AsyncSession,
        login_utc: datetime,
        expected: date,
    ) -> None:
        user = await create_account(db_session, app.state.password_hasher)
        tokens = await login(karachi_client, user.email)
        await set_session_start(db_session, tokens["access_token"], login_utc)

        await karachi_client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert await _dates(db_session, user) == [expected]


class TestAttendanceListing:
    @pytest.fixture
    async def employees(self, db_session: AsyncSession) -> list[User]:
        users = [await create_user(db_session) for _ in range(2)]
        db_session.add_all(
            Attendance(user_id=user.id, attendance_date=date(2026, 1, day))
            for user in users
            for day in (1, 2, 3)
        )
        await db_session.commit()
        return users

    async def test_filters_by_employee_and_inclusive_dates(
        self, client: AsyncClient, admin_headers: dict[str, str], employees: list[User]
    ) -> None:
        response = await client.get(
            ATTENDANCE_URL,
            params={
                "employee_id": str(employees[0].id),
                "date_from": "2026-01-02",
                "date_to": "2026-01-03",
            },
            headers=admin_headers,
        )

        assert response.status_code == 200
        body = response.json()
        assert body["total"] == 2
        assert [item["attendance_date"] for item in body["items"]] == ["2026-01-03", "2026-01-02"]
        assert {item["employee_id"] for item in body["items"]} == {str(employees[0].id)}
        assert body["items"][0]["employee_email"] == employees[0].email

    @pytest.mark.usefixtures("employees")
    async def test_paginates_all_records(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        pages = [
            (
                await client.get(
                    ATTENDANCE_URL, params={"limit": 4, "offset": offset}, headers=admin_headers
                )
            ).json()
            for offset in (0, 4)
        ]

        assert [page["total"] for page in pages] == [6, 6]
        assert len({item["id"] for page in pages for item in page["items"]}) == 6

    async def test_unknown_employee_has_no_records(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        response = await client.get(
            ATTENDANCE_URL, params={"employee_id": str(uuid.uuid4())}, headers=admin_headers
        )

        assert response.json()["items"] == []

    @pytest.mark.parametrize(
        "params",
        [
            {"date_from": "2026-02-01", "date_to": "2026-01-01"},
            {"date_from": "yesterday"},
            {"employee_id": "42"},
            {"employe_id": str(uuid.uuid4())},
        ],
    )
    async def test_rejects_invalid_filters(
        self, client: AsyncClient, admin_headers: dict[str, str], params: dict[str, str]
    ) -> None:
        response = await client.get(ATTENDANCE_URL, params=params, headers=admin_headers)

        assert response.status_code == 422

    @pytest.mark.parametrize("role", [RoleName.STAFF, RoleName.CUSTOMER])
    async def test_non_admins_are_refused(
        self, app: FastAPI, client: AsyncClient, db_session: AsyncSession, role: RoleName
    ) -> None:
        user = await create_account(db_session, app.state.password_hasher, role=role)
        tokens = await login(client, user.email)

        response = await client.get(ATTENDANCE_URL, headers=bearer(tokens["access_token"]))

        assert response.status_code == 403
        assert (await client.get(ATTENDANCE_URL)).status_code == 401
