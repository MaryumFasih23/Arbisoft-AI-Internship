"""Guards against query-count regressions (N+1, extra round trips) and connection leaks."""

import asyncio
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from tests.factories import LOGIN_URL, ME_URL, REFRESH_URL, bearer, create_account, login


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
    # Login: load credentials, insert session, update login metadata.
    assert len(login_statements) == 3
    # Refresh: one compare-and-swap UPDATE ... RETURNING.
    assert len(refresh_statements) == 1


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
