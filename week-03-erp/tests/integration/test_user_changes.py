import asyncio
import itertools
import uuid
from datetime import datetime
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import RoleName, User
from app.repositories import user_management as management_repo
from tests.conftest import ADMIN_EMAIL
from tests.factories import (
    DEFAULT_PASSWORD,
    LOGIN_URL,
    ME_URL,
    REFRESH_URL,
    USERS_URL,
    bearer,
    create_account,
    login,
)


@pytest.fixture
async def staff(client: AsyncClient, admin_headers: dict[str, str]) -> dict[str, Any]:
    """A staff member created through the API, so role history starts at creation."""
    response = await client.post(
        USERS_URL,
        json={
            "email": "staff@example.com",
            "full_name": "Staff Member",
            "password": DEFAULT_PASSWORD,
            "role": "staff",
        },
        headers=admin_headers,
    )
    user: dict[str, Any] = response.json()
    return user


@pytest.fixture
async def primary_admin_id(db_session: AsyncSession, app: FastAPI) -> uuid.UUID:
    return (await db_session.scalars(select(User.id).where(User.is_primary_admin))).one()


async def _history(
    client: AsyncClient, headers: dict[str, str], user_id: str
) -> list[dict[str, Any]]:
    response = await client.get(
        f"{USERS_URL}/{user_id}/role-history", params={"limit": 100}, headers=headers
    )
    assert response.status_code == 200
    items: list[dict[str, Any]] = response.json()["items"]
    assert response.json()["total"] == len(items)
    return items


def _assert_contiguous(history: list[dict[str, Any]]) -> None:
    """Newest first: one open period, and each older one ends exactly as the next begins."""
    assert history[0]["deactivated_at"] is None
    for newer, older in itertools.pairwise(history):
        assert older["deactivated_at"] == newer["assigned_at"]
        assert newer["previous_role"] == older["role"]
        assert datetime.fromisoformat(older["assigned_at"]) <= datetime.fromisoformat(
            older["deactivated_at"]
        )


class TestRoleChange:
    async def test_records_history_with_actor_and_periods(
        self,
        client: AsyncClient,
        admin_headers: dict[str, str],
        staff: dict[str, Any],
        primary_admin_id: uuid.UUID,
    ) -> None:
        for role in ("customer", "admin"):
            response = await client.put(
                f"{USERS_URL}/{staff['id']}/role", json={"role": role}, headers=admin_headers
            )
            assert response.status_code == 200
            assert response.json()["role"] == role

        history = await _history(client, admin_headers, staff["id"])

        assert [entry["role"] for entry in history] == ["admin", "customer", "staff"]
        assert history[-1]["previous_role"] is None
        assert {entry["assigned_by_id"] for entry in history} == {str(primary_admin_id)}
        assert {entry["assigned_by_email"] for entry in history} == {ADMIN_EMAIL}
        _assert_contiguous(history)

    async def test_revokes_sessions_and_new_login_has_new_role(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        old = await login(client, staff["email"])

        await client.put(
            f"{USERS_URL}/{staff['id']}/role", json={"role": "customer"}, headers=admin_headers
        )

        assert (await client.get(ME_URL, headers=bearer(old["access_token"]))).status_code == 401
        refreshed = await client.post(REFRESH_URL, json={"refresh_token": old["refresh_token"]})
        assert refreshed.status_code == 401
        new = await login(client, staff["email"])
        me = await client.get(ME_URL, headers=bearer(new["access_token"]))
        assert me.json()["role"] == "customer"

    async def test_demoted_admin_loses_access_immediately(
        self,
        app: FastAPI,
        client: AsyncClient,
        db_session: AsyncSession,
        admin_headers: dict[str, str],
    ) -> None:
        other = await create_account(db_session, app.state.password_hasher, role=RoleName.ADMIN)
        headers = bearer((await login(client, other.email))["access_token"])
        assert (await client.get(USERS_URL, headers=headers)).status_code == 200

        await client.put(
            f"{USERS_URL}/{other.id}/role", json={"role": "staff"}, headers=admin_headers
        )

        assert (await client.get(USERS_URL, headers=headers)).status_code == 401

    async def test_repeating_the_same_assignment_changes_nothing(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        tokens = await login(client, staff["email"])

        response = await client.put(
            f"{USERS_URL}/{staff['id']}/role", json={"role": "staff"}, headers=admin_headers
        )

        assert response.status_code == 200
        assert len(await _history(client, admin_headers, staff["id"])) == 1
        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        assert me.status_code == 200

    async def test_concurrent_changes_keep_history_consistent(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        roles = ["customer", "admin", "staff"] * 5

        responses = await asyncio.gather(
            *(
                client.put(
                    f"{USERS_URL}/{staff['id']}/role", json={"role": role}, headers=admin_headers
                )
                for role in roles
            )
        )

        assert {response.status_code for response in responses} == {200}
        history = await _history(client, admin_headers, staff["id"])
        _assert_contiguous(history)
        user = await client.get(f"{USERS_URL}/{staff['id']}", headers=admin_headers)
        assert user.json()["role"] == history[0]["role"]

    async def test_failure_midway_rolls_everything_back(
        self,
        client: AsyncClient,
        admin_headers: dict[str, str],
        staff: dict[str, Any],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        async def fail(*_: object) -> int:
            raise RuntimeError("simulated failure after the role was written")

        monkeypatch.setattr("app.repositories.sessions.revoke_user_sessions", fail)

        response = await client.put(
            f"{USERS_URL}/{staff['id']}/role", json={"role": "admin"}, headers=admin_headers
        )

        assert response.status_code == 500
        user = await client.get(f"{USERS_URL}/{staff['id']}", headers=admin_headers)
        assert user.json()["role"] == "staff"
        assert len(await _history(client, admin_headers, staff["id"])) == 1


class TestStatusChange:
    async def test_deactivation_blocks_access_and_reactivation_needs_new_login(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        tokens = await login(client, staff["email"])
        url = f"{USERS_URL}/{staff['id']}/status"
        credentials = {"email": staff["email"], "password": DEFAULT_PASSWORD}

        deactivated = await client.put(url, json={"is_active": False}, headers=admin_headers)

        assert deactivated.json()["is_active"] is False
        assert (await client.post(LOGIN_URL, json=credentials)).status_code == 401

        await client.put(url, json={"is_active": True}, headers=admin_headers)

        # Reactivation must not bring the old session back to life.
        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        assert me.status_code == 401
        assert (await client.post(LOGIN_URL, json=credentials)).status_code == 200

    async def test_login_racing_with_deactivation_is_rejected(
        self,
        client: AsyncClient,
        session_factory: async_sessionmaker[AsyncSession],
        staff: dict[str, Any],
    ) -> None:
        """The login passes its password check, then waits on the admin's row lock."""
        user_id = uuid.UUID(staff["id"])
        async with session_factory() as admin_session:
            await management_repo.lock_user(admin_session, user_id)
            pending = asyncio.create_task(
                client.post(LOGIN_URL, json={"email": staff["email"], "password": DEFAULT_PASSWORD})
            )
            await asyncio.sleep(0.5)
            assert not pending.done()
            await management_repo.update_user(admin_session, user_id, {"is_active": False})
            await admin_session.commit()

        assert (await pending).status_code == 401


class TestProfileUpdate:
    async def test_updates_only_the_given_fields(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        response = await client.patch(
            f"{USERS_URL}/{staff['id']}",
            json={"email": "Renamed@Example.com"},
            headers=admin_headers,
        )

        assert response.status_code == 200
        assert response.json()["email"] == "renamed@example.com"
        assert response.json()["full_name"] == staff["full_name"]
        await login(client, "renamed@example.com")

    async def test_rejects_email_of_another_account(
        self, client: AsyncClient, admin_headers: dict[str, str], staff: dict[str, Any]
    ) -> None:
        response = await client.patch(
            f"{USERS_URL}/{staff['id']}", json={"email": ADMIN_EMAIL}, headers=admin_headers
        )

        assert response.status_code == 409

    @pytest.mark.parametrize(
        "payload", [{}, {"full_name": None}, {"role": "admin"}, {"password_hash": "x"}]
    )
    async def test_rejects_empty_null_and_unknown_fields(
        self,
        client: AsyncClient,
        admin_headers: dict[str, str],
        staff: dict[str, Any],
        payload: dict[str, Any],
    ) -> None:
        response = await client.patch(
            f"{USERS_URL}/{staff['id']}", json=payload, headers=admin_headers
        )

        assert response.status_code == 422


class TestPrimaryAdminProtection:
    @pytest.mark.parametrize(
        ("method", "suffix", "payload"),
        [
            ("PUT", "/role", {"role": "staff"}),
            ("PUT", "/status", {"is_active": False}),
            ("PATCH", "", {"email": "takeover@example.com"}),
        ],
    )
    async def test_other_admins_cannot_touch_primary_admin(
        self,
        app: FastAPI,
        client: AsyncClient,
        db_session: AsyncSession,
        primary_admin_id: uuid.UUID,
        method: str,
        suffix: str,
        payload: dict[str, Any],
    ) -> None:
        other = await create_account(db_session, app.state.password_hasher, role=RoleName.ADMIN)
        headers = bearer((await login(client, other.email))["access_token"])

        response = await client.request(
            method, f"{USERS_URL}/{primary_admin_id}{suffix}", json=payload, headers=headers
        )

        assert response.status_code == 403
        assert response.json()["error"]["code"] == "primary_admin_protected"

    async def test_primary_admin_can_rename_but_not_demote_itself(
        self, client: AsyncClient, admin_headers: dict[str, str], primary_admin_id: uuid.UUID
    ) -> None:
        url = f"{USERS_URL}/{primary_admin_id}"

        renamed = await client.patch(url, json={"full_name": "Boss"}, headers=admin_headers)
        demoted = await client.put(f"{url}/role", json={"role": "staff"}, headers=admin_headers)

        assert renamed.status_code == 200
        assert demoted.status_code == 403
