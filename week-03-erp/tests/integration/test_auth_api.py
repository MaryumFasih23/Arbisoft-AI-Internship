import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.passwords import PasswordHasher
from app.models import AuthSession, RoleName, SessionRevocationReason, User
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, SettingsFactory, http_client, running_app
from tests.factories import (
    DEFAULT_PASSWORD,
    LOGIN_URL,
    LOGOUT_ALL_URL,
    LOGOUT_URL,
    ME_URL,
    REFRESH_URL,
    bearer,
    create_account,
    login,
    role_id,
)


@pytest.fixture
def hasher(app: FastAPI) -> PasswordHasher:
    password_hasher: PasswordHasher = app.state.password_hasher
    return password_hasher


@pytest.fixture
async def staff(db_session: AsyncSession, hasher: PasswordHasher) -> User:
    return await create_account(db_session, hasher, role=RoleName.STAFF)


async def _session_row(db_session: AsyncSession, access_token: str) -> AuthSession:
    session_id = uuid.UUID(jwt.decode(access_token, options={"verify_signature": False})["sid"])
    row = await db_session.get(AuthSession, session_id, populate_existing=True)
    assert row is not None
    return row


class TestLogin:
    async def test_bootstrapped_admin_can_log_in(self, client: AsyncClient) -> None:
        tokens = await login(client, ADMIN_EMAIL, ADMIN_PASSWORD)

        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        assert me.json()["role"] == RoleName.ADMIN

    async def test_returns_token_pair_and_records_session(
        self, client: AsyncClient, db_session: AsyncSession, staff: User, settings: Settings
    ) -> None:
        response = await client.post(
            LOGIN_URL,
            json={"email": staff.email.upper(), "password": DEFAULT_PASSWORD},
            headers={"User-Agent": "pytest-agent"},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["token_type"] == "bearer"
        assert settings.access_token_ttl_seconds - 2 <= body["expires_in"]
        assert body["expires_in"] <= settings.access_token_ttl_seconds
        assert body["refresh_expires_in"] <= settings.session_idle_timeout_seconds
        session_row = await _session_row(db_session, body["access_token"])
        assert session_row.user_id == staff.id
        assert session_row.user_agent == "pytest-agent"
        user = await db_session.get(User, staff.id, populate_existing=True)
        assert user is not None
        assert user.last_login_at is not None

    async def test_wrong_password_and_unknown_email_are_indistinguishable(
        self, client: AsyncClient, staff: User
    ) -> None:
        wrong_password = await client.post(
            LOGIN_URL, json={"email": staff.email, "password": "wrong-password"}
        )
        unknown_email = await client.post(
            LOGIN_URL, json={"email": "nobody@example.com", "password": "wrong-password"}
        )

        for response in (wrong_password, unknown_email):
            assert response.status_code == 401
            assert response.headers["WWW-Authenticate"] == "Bearer"
        assert wrong_password.json()["error"]["code"] == unknown_email.json()["error"]["code"]
        assert wrong_password.json()["error"]["message"] == unknown_email.json()["error"]["message"]

    async def test_inactive_user_cannot_log_in(
        self, client: AsyncClient, db_session: AsyncSession, hasher: PasswordHasher
    ) -> None:
        user = await create_account(db_session, hasher, is_active=False)

        response = await client.post(
            LOGIN_URL, json={"email": user.email, "password": DEFAULT_PASSWORD}
        )

        assert response.status_code == 401

    async def test_account_locks_after_repeated_failures(
        self, client: AsyncClient, staff: User, settings: Settings
    ) -> None:
        for _ in range(settings.max_failed_login_attempts):
            await client.post(LOGIN_URL, json={"email": staff.email, "password": "bad-guess"})

        response = await client.post(
            LOGIN_URL, json={"email": staff.email, "password": DEFAULT_PASSWORD}
        )

        assert response.status_code == 401

    async def test_success_resets_failed_attempt_counter(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        await client.post(LOGIN_URL, json={"email": staff.email, "password": "bad-guess"})

        await login(client, staff.email)

        user = await db_session.get(User, staff.id, populate_existing=True)
        assert user is not None
        assert user.failed_login_attempts == 0

    @pytest.mark.parametrize(
        "payload",
        [
            {},
            {"email": "not-an-email", "password": "x"},
            {"email": "a@example.com", "password": ""},
            {"email": "a@example.com", "password": "x" * 129},
            {"email": "a@example.com", "password": "x", "role": "admin"},
        ],
    )
    async def test_rejects_invalid_payloads(
        self, client: AsyncClient, payload: dict[str, str]
    ) -> None:
        response = await client.post(LOGIN_URL, json=payload)

        assert response.status_code == 422

    async def test_concurrent_logins_create_independent_sessions(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        results = await asyncio.gather(*(login(client, staff.email) for _ in range(10)))

        for tokens in results:
            me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
            assert me.status_code == 200
        count = await db_session.scalar(select(func.count()).where(AuthSession.user_id == staff.id))
        assert count == 10


class TestAccessToken:
    async def test_me_returns_current_user(self, client: AsyncClient, staff: User) -> None:
        tokens = await login(client, staff.email)

        response = await client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert response.status_code == 200
        assert response.json() == {
            "id": str(staff.id),
            "email": staff.email,
            "full_name": staff.full_name,
            "role": "staff",
        }

    @pytest.mark.parametrize(
        "headers",
        [{}, {"Authorization": "Bearer"}, {"Authorization": "Basic abc"}],
    )
    async def test_missing_credentials_return_401(
        self, client: AsyncClient, headers: dict[str, str]
    ) -> None:
        response = await client.get(ME_URL, headers=headers)

        assert response.status_code == 401
        assert response.json()["error"]["code"] == "not_authenticated"

    async def test_garbage_token_returns_401(self, client: AsyncClient) -> None:
        response = await client.get(ME_URL, headers=bearer("not.a.jwt"))

        assert response.status_code == 401
        assert response.json()["error"]["code"] == "invalid_token"

    async def test_refresh_token_is_rejected_as_access_token(
        self, client: AsyncClient, staff: User
    ) -> None:
        tokens = await login(client, staff.email)

        response = await client.get(ME_URL, headers=bearer(tokens["refresh_token"]))

        assert response.status_code == 401

    async def test_expired_access_token_returns_401(
        self, client: AsyncClient, staff: User, settings: Settings
    ) -> None:
        tokens = await login(client, staff.email)
        claims = jwt.decode(tokens["access_token"], options={"verify_signature": False})
        claims["exp"] = int((datetime.now(UTC) - timedelta(minutes=1)).timestamp())
        expired = jwt.encode(claims, settings.jwt_secret_key.get_secret_value(), "HS256")

        response = await client.get(ME_URL, headers=bearer(expired))

        assert response.status_code == 401

    async def test_role_change_takes_effect_immediately(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        await db_session.execute(
            update(User)
            .where(User.id == staff.id)
            .values(role_id=await role_id(db_session, RoleName.CUSTOMER))
        )
        await db_session.commit()

        response = await client.get(ME_URL, headers=bearer(tokens["access_token"]))

        assert response.json()["role"] == RoleName.CUSTOMER

    async def test_deactivation_invalidates_access_and_refresh(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        await db_session.execute(update(User).where(User.id == staff.id).values(is_active=False))
        await db_session.commit()

        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        refreshed = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})

        assert me.status_code == 401
        assert refreshed.status_code == 401


class TestRefresh:
    async def test_rotates_tokens_and_extends_session(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        before = await _session_row(db_session, tokens["access_token"])
        session_id, old_jti, old_expiry = before.id, before.refresh_token_jti, before.expires_at

        response = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})

        assert response.status_code == 200
        rotated = response.json()
        assert rotated["refresh_token"] != tokens["refresh_token"]
        after = await _session_row(db_session, rotated["access_token"])
        assert after.id == session_id
        assert after.expires_at >= old_expiry
        assert after.previous_refresh_token_jti == old_jti
        assert after.refresh_token_jti != old_jti
        me = await client.get(ME_URL, headers=bearer(rotated["access_token"]))
        assert me.status_code == 200

    async def test_session_expires_without_refresh_within_idle_timeout(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        session_row = await _session_row(db_session, tokens["access_token"])
        # Simulate 10 minutes passing without a refresh.
        await db_session.execute(
            update(AuthSession)
            .where(AuthSession.id == session_row.id)
            .values(expires_at=func.now() - text("interval '1 second'"))
        )
        await db_session.commit()

        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        refreshed = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})

        assert me.status_code == 401
        assert refreshed.status_code == 401

    async def test_refresh_never_extends_past_absolute_lifetime(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)
        session_row = await _session_row(db_session, tokens["access_token"])
        await db_session.execute(
            update(AuthSession)
            .where(AuthSession.id == session_row.id)
            .values(
                expires_at=func.now() + text("interval '30 seconds'"),
                absolute_expires_at=func.now() + text("interval '30 seconds'"),
            )
        )
        await db_session.commit()

        response = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})

        assert response.status_code == 200
        assert response.json()["refresh_expires_in"] <= 30
        assert response.json()["expires_in"] <= 30

    async def test_concurrent_refreshes_have_exactly_one_winner(
        self, client: AsyncClient, staff: User
    ) -> None:
        tokens = await login(client, staff.email)

        responses = await asyncio.gather(
            *(
                client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})
                for _ in range(10)
            )
        )

        statuses = sorted(response.status_code for response in responses)
        assert statuses == [200] + [409] * 9
        winner = next(response for response in responses if response.status_code == 200)
        # Losing the race must not punish the user: the session and new tokens stay valid.
        me = await client.get(ME_URL, headers=bearer(winner.json()["access_token"]))
        assert me.status_code == 200

    async def test_access_token_is_rejected_as_refresh_token(
        self, client: AsyncClient, staff: User
    ) -> None:
        tokens = await login(client, staff.email)

        response = await client.post(REFRESH_URL, json={"refresh_token": tokens["access_token"]})

        assert response.status_code == 401

    async def test_unknown_session_is_rejected(
        self, client: AsyncClient, staff: User, settings: Settings
    ) -> None:
        tokens = await login(client, staff.email)
        claims = jwt.decode(tokens["refresh_token"], options={"verify_signature": False})
        claims["sid"] = str(uuid.uuid4())
        forged = jwt.encode(claims, settings.jwt_secret_key.get_secret_value(), "HS256")

        response = await client.post(REFRESH_URL, json={"refresh_token": forged})

        assert response.status_code == 401


async def test_replayed_refresh_token_revokes_session(
    make_settings: SettingsFactory,
    migrated_database: None,
    clean_database: None,
    db_session: AsyncSession,
) -> None:
    async with (
        running_app(make_settings(refresh_reuse_grace_seconds=0)) as application,
        http_client(application) as client,
    ):
        user = await create_account(db_session, application.state.password_hasher)
        stolen = await login(client, user.email)
        legitimate = (
            await client.post(REFRESH_URL, json={"refresh_token": stolen["refresh_token"]})
        ).json()

        replay = await client.post(REFRESH_URL, json={"refresh_token": stolen["refresh_token"]})

        assert replay.status_code == 401
        session_row = await _session_row(db_session, legitimate["access_token"])
        assert session_row.revoked_reason is SessionRevocationReason.TOKEN_REUSE
        # Both the attacker's and the victim's tokens are now dead.
        me = await client.get(ME_URL, headers=bearer(legitimate["access_token"]))
        assert me.status_code == 401


class TestLogout:
    async def test_logout_revokes_access_and_refresh_tokens(
        self, client: AsyncClient, db_session: AsyncSession, staff: User
    ) -> None:
        tokens = await login(client, staff.email)

        response = await client.post(LOGOUT_URL, headers=bearer(tokens["access_token"]))

        assert response.status_code == 204
        session_row = await _session_row(db_session, tokens["access_token"])
        assert session_row.revoked_reason is SessionRevocationReason.LOGOUT
        me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
        refreshed = await client.post(REFRESH_URL, json={"refresh_token": tokens["refresh_token"]})
        assert me.status_code == 401
        assert refreshed.status_code == 401

    async def test_logout_requires_authentication(self, client: AsyncClient) -> None:
        response = await client.post(LOGOUT_URL)

        assert response.status_code == 401

    async def test_logout_leaves_other_sessions_active(
        self, client: AsyncClient, staff: User
    ) -> None:
        first = await login(client, staff.email)
        second = await login(client, staff.email)

        await client.post(LOGOUT_URL, headers=bearer(first["access_token"]))

        me = await client.get(ME_URL, headers=bearer(second["access_token"]))
        assert me.status_code == 200

    async def test_logout_all_revokes_every_session(self, client: AsyncClient, staff: User) -> None:
        sessions = [await login(client, staff.email) for _ in range(3)]

        response = await client.post(LOGOUT_ALL_URL, headers=bearer(sessions[0]["access_token"]))

        assert response.status_code == 204
        for tokens in sessions:
            me = await client.get(ME_URL, headers=bearer(tokens["access_token"]))
            assert me.status_code == 401
