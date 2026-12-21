"""Guards against query-count regressions (N+1, extra round trips) and connection leaks."""

import asyncio
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.models import RoleName
from tests.factories import (
    ANALYTICS_URL,
    LOGIN_URL,
    ME_URL,
    REFRESH_URL,
    bearer,
    create_account,
    login,
)


@contextmanager
def count_queries(engine: AsyncEngine) -> Iterator[list[str]]:
    statements: list[str] = []

    def record(*args: Any) -> None:
        statements.append(args[2])

    event.listen(engine.sync_engine, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", record)


async def test_authenticated_request_uses_a_single_query(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession
) -> None:
    user = await create_account(db_session, app.state.password_hasher)
    tokens = await login(client, user.email)

    with count_queries(app.state.engine) as statements:
        response = await client.get(ME_URL, headers=bearer(tokens["access_token"]))

    assert response.status_code == 200
    assert len(statements) == 1


async def test_login_and_refresh_query_budgets(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession
) -> None:
    user = await create_account(db_session, app.state.password_hasher)

    with count_queries(app.state.engine) as login_statements:
        tokens = await login(client, user.email)
    with count_queries(app.state.engine) as refresh_statements:
        response = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})

    assert response.status_code == 200
    # Login: check throttle, load credentials, update login metadata, insert session.
    assert len(login_statements) == 4
    # Refresh: one compare-and-swap UPDATE ... RETURNING.
    assert len(refresh_statements) == 1


async def test_customer_login_adds_a_single_query(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession
) -> None:
    customer = await create_account(db_session, app.state.password_hasher, role=RoleName.CUSTOMER)

    with count_queries(app.state.engine) as statements:
        await login(client, customer.email)

    assert len(statements) == 5


@pytest.mark.parametrize("report", ["customers", "attendance"])
async def test_analytics_report_uses_a_single_aggregate_query(
    app: FastAPI, client: AsyncClient, admin_headers: dict[str, str], report: str
) -> None:
    with count_queries(app.state.engine) as statements:
        response = await client.get(f"{ANALYTICS_URL}/{report}", headers=admin_headers)

    assert response.status_code == 200
    # One query authenticates the admin, one builds the report.
    assert len(statements) == 2


async def test_connections_are_returned_to_pool_after_success_and_failure(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession
) -> None:
    user = await create_account(db_session, app.state.password_hasher)
    tokens = await login(client, user.email)

    await asyncio.gather(
        *(client.get(ME_URL, headers=bearer(tokens["access_token"])) for _ in range(30)),
        *(client.get(ME_URL, headers=bearer("invalid")) for _ in range(10)),
        *(
            client.post(LOGIN_URL, json={"email": user.email, "password": "wrong"})
            for _ in range(3)
        ),
    )

    assert app.state.engine.pool.checkedout() == 0
