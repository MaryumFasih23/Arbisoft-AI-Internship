from datetime import date
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Attendance, CustomerLogin, RoleName
from app.repositories import customer_logins as customer_logins_repo
from tests.conftest import SettingsFactory, http_client, running_app
from tests.factories import (
    ANALYTICS_URL,
    bearer,
    create_account,
    create_auth_session,
    create_user,
    login,
)

CUSTOMERS_URL = f"{ANALYTICS_URL}/customers"
STAFF_ATTENDANCE_URL = f"{ANALYTICS_URL}/attendance"


async def _get(
    client: AsyncClient, headers: dict[str, str], url: str, **params: str
) -> dict[str, Any]:
    response = await client.get(url, params=params, headers=headers)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _counts(total: int, unique: int, new: int) -> dict[str, int]:
    return {"total_logins": total, "unique_customers": unique, "new_customers": new}


async def _add_logins(db_session: AsyncSession, *logins: tuple[int, bool]) -> None:
    """One customer's logins, given as (day of January 2026, first ever)."""
    customer = await create_user(db_session, role=RoleName.CUSTOMER)
    db_session.add_all(
        CustomerLogin(user_id=customer.id, login_date=date(2026, 1, day), is_first_login=first)
        for day, first in logins
    )
    await db_session.commit()


class TestCustomerStatistics:
    async def test_distinguishes_total_unique_and_new(
        self, client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str]
    ) -> None:
        # Outside the range on purpose: 1 and 6 January.
        await _add_logins(db_session, (1, True), (2, False), (4, False))
        await _add_logins(db_session, (2, True), (2, False), (2, False), (4, False))
        await _add_logins(db_session, (4, True), (6, False))

        body = await _get(
            client, admin_headers, CUSTOMERS_URL, date_from="2026-01-02", date_to="2026-01-05"
        )

        assert body["timezone"] == "UTC"
        assert (body["date_from"], body["date_to"]) == ("2026-01-02", "2026-01-05")
        assert body["days"] == [
            {"date": "2026-01-02", **_counts(4, 2, 1)},
            {"date": "2026-01-03", **_counts(0, 0, 0)},
            {"date": "2026-01-04", **_counts(3, 3, 1)},
            {"date": "2026-01-05", **_counts(0, 0, 0)},
        ]
        # Three customers in total, not 2 + 3: each is counted once over the range.
        assert body["summary"] == _counts(7, 3, 2)

    async def test_real_logins_appear_in_the_default_range(
        self,
        app: FastAPI,
        client: AsyncClient,
        db_session: AsyncSession,
        admin_headers: dict[str, str],
    ) -> None:
        customer = await create_account(
            db_session, app.state.password_hasher, role=RoleName.CUSTOMER
        )
        for _ in range(3):
            await login(client, customer.email)

        body = await _get(client, admin_headers, CUSTOMERS_URL)

        assert len(body["days"]) == 30
        assert body["summary"] == _counts(3, 1, 1)

    async def test_range_without_activity_returns_zeros(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        body = await _get(
            client, admin_headers, CUSTOMERS_URL, date_from="2020-02-28", date_to="2020-03-01"
        )

        assert [day["date"] for day in body["days"]] == ["2020-02-28", "2020-02-29", "2020-03-01"]
        assert body["summary"] == _counts(0, 0, 0)


class TestBusinessTimezone:
    @pytest.mark.parametrize("timezone", ["Pacific/Kiritimati", "Pacific/Pago_Pago"])
    async def test_login_is_recorded_on_the_business_day(
        self,
        make_settings: SettingsFactory,
        migrated_database: None,
        db_session: AsyncSession,
        timezone: str,
    ) -> None:
        """These zones are 25 hours apart, so at any moment their dates differ."""
        async with (
            running_app(make_settings(business_timezone=timezone)) as app,
            http_client(app) as client,
        ):
            customer = await create_account(
                db_session, app.state.password_hasher, role=RoleName.CUSTOMER
            )
            await login(client, customer.email)

        row = (
            await db_session.execute(select(CustomerLogin.logged_in_at, CustomerLogin.login_date))
        ).one()
        assert row.login_date == row.logged_in_at.astimezone(ZoneInfo(timezone)).date()

    async def test_recorded_days_match_the_database_clock(self, db_session: AsyncSession) -> None:
        customer = await create_user(db_session, role=RoleName.CUSTOMER)
        auth_session = await create_auth_session(db_session, customer)
        await customer_logins_repo.record_login(
            db_session, user_id=customer.id, session_id=auth_session.id, timezone="Asia/Karachi"
        )

        login_date, local_now = (
            await db_session.execute(
                select(CustomerLogin.login_date, func.timezone("Asia/Karachi", func.now()))
            )
        ).one()
        assert login_date == local_now.date()


async def test_attendance_statistics(
    client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str]
) -> None:
    first, second = [await create_user(db_session) for _ in range(2)]
    db_session.add_all(
        Attendance(user_id=user.id, attendance_date=date(2026, 1, day))
        for user, day in ((first, 1), (second, 1), (first, 3))
    )
    await db_session.commit()

    body = await _get(
        client, admin_headers, STAFF_ATTENDANCE_URL, date_from="2026-01-01", date_to="2026-01-03"
    )

    assert body["days"] == [
        {"date": "2026-01-01", "attendance_records": 2, "unique_employees": 2},
        {"date": "2026-01-02", "attendance_records": 0, "unique_employees": 0},
        {"date": "2026-01-03", "attendance_records": 1, "unique_employees": 1},
    ]
    assert body["summary"] == {"attendance_records": 3, "unique_employees": 2}


@pytest.mark.parametrize("url", [CUSTOMERS_URL, STAFF_ATTENDANCE_URL])
class TestAccessAndValidation:
    @pytest.mark.parametrize("role", [RoleName.STAFF, RoleName.CUSTOMER])
    async def test_non_admins_are_refused(
        self,
        app: FastAPI,
        client: AsyncClient,
        db_session: AsyncSession,
        url: str,
        role: RoleName,
    ) -> None:
        user = await create_account(db_session, app.state.password_hasher, role=role)
        tokens = await login(client, user.email)

        response = await client.get(url, headers=bearer(tokens["access_token"]))

        assert response.status_code == 403
        assert (await client.get(url)).status_code == 401

    @pytest.mark.parametrize(
        "params",
        [
            {"date_from": "2026-01-02", "date_to": "2026-01-01"},
            {"date_from": "2025-01-01", "date_to": "2026-01-02"},
            {"date_from": "9999-12-31"},
            {"date_to": "0001-01-01"},
            {"date_from": "not-a-date"},
        ],
    )
    async def test_rejects_invalid_ranges(
        self, client: AsyncClient, admin_headers: dict[str, str], url: str, params: dict[str, str]
    ) -> None:
        response = await client.get(url, params=params, headers=admin_headers)

        assert response.status_code == 422
