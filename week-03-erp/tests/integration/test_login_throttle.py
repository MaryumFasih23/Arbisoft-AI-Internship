from datetime import timedelta
from ipaddress import ip_address

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LoginThrottle
from app.repositories import login_throttles as login_throttles_repo
from tests.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    SettingsFactory,
    http_client,
    running_app,
)
from tests.factories import LOGIN_URL

WRONG_PASSWORD = "wrong-password"
WINDOW = timedelta(minutes=15)


async def _attempt(client: AsyncClient, email: str, password: str = WRONG_PASSWORD) -> int:
    response = await client.post(LOGIN_URL, json={"email": email, "password": password})
    return response.status_code


async def test_one_client_cannot_try_many_accounts(
    make_settings: SettingsFactory, migrated_database: None, db_session: AsyncSession
) -> None:
    async with (
        running_app(make_settings(login_throttle_max_failures=3)) as app,
        http_client(app) as client,
    ):
        attempts = [await _attempt(client, f"person{n}@example.com") for n in range(4)]
        assert attempts == [401, 401, 401, 429]
        # The right password does not help either, or the limit would confirm a correct guess.
        assert await _attempt(client, ADMIN_EMAIL, ADMIN_PASSWORD) == 429

        await db_session.execute(
            update(LoginThrottle).values(window_started_at=func.now() - WINDOW)
        )
        await db_session.commit()
        assert await _attempt(client, ADMIN_EMAIL, ADMIN_PASSWORD) == 200
        # The first failure of a new window starts counting from one.
        assert await _attempt(client, "person@example.com") == 401
        assert await _attempt(client, ADMIN_EMAIL, ADMIN_PASSWORD) == 200


async def test_successful_logins_are_not_limited(
    make_settings: SettingsFactory, migrated_database: None, clean_database: None
) -> None:
    async with (
        running_app(make_settings(login_throttle_max_failures=1)) as app,
        http_client(app) as client,
    ):
        assert [await _attempt(client, ADMIN_EMAIL, ADMIN_PASSWORD) for _ in range(3)] == [200] * 3


@pytest.mark.parametrize(
    ("first", "second", "counted_together"),
    [
        ("2001:db8::1", "2001:db8::ffff", True),
        ("2001:db8::1", "2001:db8:0:1::1", False),
        ("192.0.2.1", "::ffff:192.0.2.1", True),
        ("192.0.2.1", "192.0.2.2", False),
    ],
)
async def test_addresses_of_one_subscriber_count_together(
    db_session: AsyncSession, first: str, second: str, counted_together: bool
) -> None:
    await login_throttles_repo.record_failure(db_session, ip_address(first), window=WINDOW)

    assert counted_together is await login_throttles_repo.is_throttled(
        db_session, ip_address(second), max_failures=1, window=WINDOW
    )


async def test_expired_windows_are_deleted(db_session: AsyncSession) -> None:
    for address in ("192.0.2.1", "192.0.2.2"):
        await login_throttles_repo.record_failure(db_session, ip_address(address), window=WINDOW)
    await db_session.execute(
        update(LoginThrottle)
        .where(LoginThrottle.client == ip_address("192.0.2.1"))
        .values(window_started_at=func.now() - WINDOW)
    )

    await login_throttles_repo.delete_expired(db_session, window=WINDOW)

    remaining = await db_session.scalars(select(LoginThrottle.client))
    assert [str(client) for client in remaining] == ["192.0.2.2"]
