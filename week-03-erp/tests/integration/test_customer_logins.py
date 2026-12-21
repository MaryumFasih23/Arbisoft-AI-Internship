import asyncio

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CustomerLogin, RoleName, User
from tests.factories import (
    LOGIN_URL,
    REFRESH_URL,
    USERS_URL,
    create_account,
    login,
)


@pytest.fixture
async def customer(app: FastAPI, db_session: AsyncSession) -> User:
    return await create_account(db_session, app.state.password_hasher, role=RoleName.CUSTOMER)


async def _first_login_flags(db_session: AsyncSession, user: User) -> list[bool]:
    rows = await db_session.scalars(
        select(CustomerLogin.is_first_login)
        .where(CustomerLogin.user_id == user.id)
        .order_by(CustomerLogin.id)
    )
    return list(rows)


async def test_only_the_first_ever_login_is_flagged(
    client: AsyncClient, db_session: AsyncSession, customer: User
) -> None:
    # The account exists already: creating it is not a login.
    assert await _first_login_flags(db_session, customer) == []

    for _ in range(3):
        await login(client, customer.email)

    assert await _first_login_flags(db_session, customer) == [True, False, False]


async def test_concurrent_first_logins_flag_exactly_one(
    client: AsyncClient, db_session: AsyncSession, customer: User
) -> None:
    await asyncio.gather(*(login(client, customer.email) for _ in range(10)))

    flags = await _first_login_flags(db_session, customer)
    assert len(flags) == 10
    assert flags.count(True) == 1


async def test_refresh_and_failed_login_are_not_logins(
    client: AsyncClient, db_session: AsyncSession, customer: User
) -> None:
    tokens = await login(client, customer.email)

    refreshed = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})
    failed = await client.post(LOGIN_URL, json={"email": customer.email, "password": "wrong"})

    assert refreshed.status_code == 200
    assert failed.status_code == 401
    assert await _first_login_flags(db_session, customer) == [True]


@pytest.mark.parametrize("role", [RoleName.STAFF, RoleName.ADMIN])
async def test_other_roles_are_not_tracked(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession, role: RoleName
) -> None:
    user = await create_account(db_session, app.state.password_hasher, role=role)

    await login(client, user.email)

    assert await _first_login_flags(db_session, user) == []


async def test_role_changes_leave_past_logins_untouched(
    client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str], customer: User
) -> None:
    async def assign(role: RoleName) -> None:
        response = await client.put(
            f"{USERS_URL}/{customer.id}/role", json={"role": role}, headers=admin_headers
        )
        assert response.status_code == 200

    await login(client, customer.email)
    await assign(RoleName.STAFF)
    await login(client, customer.email)
    assert await _first_login_flags(db_session, customer) == [True]

    # Returning to the customer role does not make them a new customer again.
    await assign(RoleName.CUSTOMER)
    await login(client, customer.email)
    assert await _first_login_flags(db_session, customer) == [True, False]
