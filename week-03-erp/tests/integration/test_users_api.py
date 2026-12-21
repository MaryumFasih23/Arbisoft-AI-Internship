import asyncio
import uuid
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.router import API_V1_PREFIX
from app.api.routes import users
from app.models import RoleName
from tests.conftest import ADMIN_EMAIL
from tests.factories import (
    DEFAULT_PASSWORD,
    ME_URL,
    USERS_URL,
    bearer,
    create_account,
    create_user,
    login,
)


def _payload(**overrides: Any) -> dict[str, Any]:
    return {
        "email": "new.person@example.com",
        "full_name": "New Person",
        "password": DEFAULT_PASSWORD,
        "role": "staff",
        **overrides,
    }


class TestCreateUser:
    @pytest.mark.parametrize("role", list(RoleName))
    async def test_created_user_can_log_in_with_assigned_role(
        self, client: AsyncClient, admin_headers: dict[str, str], role: RoleName
    ) -> None:
        response = await client.post(
            USERS_URL,
            json=_payload(email="New.Person@Example.com", role=role),
            headers=admin_headers,
        )

        assert response.status_code == 201
        body = response.json()
        assert body["email"] == "new.person@example.com"
        assert body["role"] == role
        assert body["is_active"] is True
        assert body["is_primary_admin"] is False
        assert response.headers["Location"] == f"{USERS_URL}/{body['id']}"
        tokens = await login(client, "new.person@example.com")
        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        assert me.json()["role"] == role

    async def test_never_returns_password_material(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        created = await client.post(USERS_URL, json=_payload(), headers=admin_headers)
        listed = await client.get(USERS_URL, headers=admin_headers)

        for response in (created, listed):
            assert "password" not in response.text
            assert "argon2" not in response.text

    async def test_concurrent_duplicates_create_one_account(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        responses = await asyncio.gather(
            *(client.post(USERS_URL, json=_payload(), headers=admin_headers) for _ in range(5))
        )

        assert sorted(response.status_code for response in responses) == [201] + [409] * 4
        conflict = next(response for response in responses if response.status_code == 409)
        assert conflict.json()["error"]["code"] == "email_already_registered"

    @pytest.mark.parametrize(
        "overrides",
        [
            {"email": "not-an-email"},
            {"full_name": "   "},
            {"full_name": "bad\x00name"},
            {"password": "too-short"},
            {"password": "x" * 129},
            {"role": "superuser"},
            {"is_primary_admin": True},
        ],
    )
    async def test_rejects_invalid_payloads(
        self, client: AsyncClient, admin_headers: dict[str, str], overrides: dict[str, Any]
    ) -> None:
        response = await client.post(USERS_URL, json=_payload(**overrides), headers=admin_headers)

        assert response.status_code == 422


class TestReadUsers:
    async def test_filters_by_role_status_and_search(
        self, client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str]
    ) -> None:
        staff = await create_user(db_session, email="ayesha_khan@example.com")
        await create_user(db_session, role=RoleName.CUSTOMER)
        inactive = await create_user(db_session, is_active=False)

        async def ids(**params: Any) -> set[str]:
            response = await client.get(USERS_URL, params=params, headers=admin_headers)
            assert response.status_code == 200
            assert response.json()["total"] == len(response.json()["items"])
            return {item["id"] for item in response.json()["items"]}

        assert await ids(role="staff") == {str(staff.id), str(inactive.id)}
        assert await ids(role="staff", is_active=True) == {str(staff.id)}
        assert await ids(search="AYESHA_K") == {str(staff.id)}
        # LIKE wildcards are matched literally, not interpreted.
        assert await ids(search="%%") == set()
        assert await ids(search="ayesha%khan") == set()

    async def test_pages_cover_every_user_exactly_once(
        self, client: AsyncClient, db_session: AsyncSession, admin_headers: dict[str, str]
    ) -> None:
        expected = {str((await create_user(db_session)).id) for _ in range(6)}

        seen: list[str] = []
        for offset in (0, 3, 6):
            page = await client.get(
                USERS_URL, params={"limit": 3, "offset": offset}, headers=admin_headers
            )
            assert page.json()["total"] == 7
            seen += [item["id"] for item in page.json()["items"] if item["email"] != ADMIN_EMAIL]

        assert len(seen) == 6
        assert set(seen) == expected

    @pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}])
    async def test_rejects_out_of_range_pagination(
        self, client: AsyncClient, admin_headers: dict[str, str], params: dict[str, int]
    ) -> None:
        response = await client.get(USERS_URL, params=params, headers=admin_headers)

        assert response.status_code == 422

    async def test_unknown_user_returns_404(
        self, client: AsyncClient, admin_headers: dict[str, str]
    ) -> None:
        response = await client.get(f"{USERS_URL}/{uuid.uuid4()}", headers=admin_headers)

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "user_not_found"


@pytest.mark.parametrize("role", [RoleName.STAFF, RoleName.CUSTOMER])
async def test_non_admins_cannot_use_any_user_endpoint(
    app: FastAPI, client: AsyncClient, db_session: AsyncSession, role: RoleName
) -> None:
    user = await create_account(db_session, app.state.password_hasher, role=role)
    headers = bearer((await login(client, user.email))["access_token"])
    routes = [
        (method, route.path.replace("{user_id}", str(user.id)))
        for route in users.router.routes
        if isinstance(route, APIRoute)
        for method in route.methods or ()
    ]

    assert routes
    for method, path in routes:
        url = f"{API_V1_PREFIX}{path}"
        assert (await client.request(method, url, headers=headers)).status_code == 403
        assert (await client.request(method, url)).status_code == 401
