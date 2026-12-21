import asyncio
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.models import (
    Attendance,
    AuthSession,
    CleanupRun,
    CleanupStatus,
    CustomerLogin,
    RoleAssignment,
    RoleName,
    SessionRevocationReason,
    User,
)
from app.repositories import cleanup as cleanup_repo
from app.repositories import users as users_repo
from app.services.cleanup import CleanupOutcome, InactiveUserCleanup
from tests.conftest import ADMIN_EMAIL, SettingsFactory
from tests.factories import (
    ANALYTICS_URL,
    ATTENDANCE_URL,
    DEFAULT_PASSWORD,
    LOGIN_URL,
    ME_URL,
    USERS_URL,
    bearer,
    create_account,
    create_auth_session,
    create_user,
    login,
)

WEEK = timedelta(days=7)
MOMENT = timedelta(microseconds=1)
CUTOFF = datetime(2026, 1, 8, 12, tzinfo=UTC)
SLOT = datetime(2026, 1, 15, 2, tzinfo=UTC)

CleanupFactory = Callable[..., InactiveUserCleanup]


@pytest.fixture
def make_cleanup(db_engine: AsyncEngine, make_settings: SettingsFactory) -> CleanupFactory:
    def factory(**overrides: Any) -> InactiveUserCleanup:
        return InactiveUserCleanup(db_engine, make_settings(**overrides))

    return factory


@pytest.fixture
def cleanup(make_cleanup: CleanupFactory) -> InactiveUserCleanup:
    return make_cleanup()


async def _set_activity(
    session: AsyncSession,
    user: User,
    *,
    activated_at: datetime,
    last_login_at: datetime | None = None,
) -> None:
    await session.execute(
        update(User)
        .where(User.id == user.id)
        .values(activated_at=activated_at, last_login_at=last_login_at)
    )
    await session.commit()


async def _inactive_user(session: AsyncSession, role: RoleName = RoleName.STAFF) -> User:
    user = await create_user(session, role=role)
    long_ago = datetime.now(UTC) - 2 * WEEK
    await _set_activity(session, user, activated_at=long_ago, last_login_at=long_ago)
    return user


async def _removed_ids(session: AsyncSession) -> set[uuid.UUID]:
    return set(await session.scalars(select(User.id).where(User.deleted_at.is_not(None))))


class TestInactivity:
    """The threshold is inclusive: seven full days without activity is inactive."""

    async def _selected(self, session: AsyncSession) -> list[uuid.UUID]:
        selected = await cleanup_repo.lock_inactive_users(session, CUTOFF, limit=10)
        await session.rollback()
        return selected

    @pytest.mark.parametrize(
        ("last_activity", "is_inactive"),
        [(CUTOFF - MOMENT, True), (CUTOFF, True), (CUTOFF + MOMENT, False)],
    )
    @pytest.mark.parametrize("activity", ["creation", "login", "refresh"])
    async def test_boundary_for_every_kind_of_activity(
        self, db_session: AsyncSession, activity: str, last_activity: datetime, is_inactive: bool
    ) -> None:
        user = await create_user(db_session)
        expected = [user.id] if is_inactive else []
        earlier = CUTOFF - WEEK
        if activity == "creation":  # and never logged in
            await _set_activity(db_session, user, activated_at=last_activity)
        elif activity == "login":
            await _set_activity(db_session, user, activated_at=earlier, last_login_at=last_activity)
        else:
            await _set_activity(db_session, user, activated_at=earlier, last_login_at=earlier)
            auth_session = await create_auth_session(db_session, user)
            # A session that ended since then still proves when the user was active.
            auth_session.last_refreshed_at = last_activity
            auth_session.revoked_at = last_activity
            auth_session.revoked_reason = SessionRevocationReason.LOGOUT
            await db_session.commit()

        assert await self._selected(db_session) == expected

    async def test_oldest_first_and_limited(self, db_session: AsyncSession) -> None:
        users = [await create_user(db_session) for _ in range(3)]
        for days, user in enumerate(users):
            await _set_activity(db_session, user, activated_at=CUTOFF - timedelta(days=days))

        selected = await cleanup_repo.lock_inactive_users(db_session, CUTOFF, limit=2)

        assert selected == [users[2].id, users[1].id]


async def test_removes_inactive_users_and_keeps_active_ones(
    cleanup: InactiveUserCleanup, db_session: AsyncSession
) -> None:
    inactive = [await _inactive_user(db_session, role) for role in RoleName]
    active = await create_user(db_session)
    auth_session = await create_auth_session(db_session, inactive[0])
    await db_session.execute(
        update(AuthSession).values(last_refreshed_at=datetime.now(UTC) - 2 * WEEK)
    )
    await db_session.commit()

    result = await cleanup.run()

    assert result.outcome is CleanupOutcome.COMPLETED
    assert result.removed_users == 3
    assert await _removed_ids(db_session) == {user.id for user in inactive}
    await db_session.refresh(auth_session)
    assert auth_session.revoked_reason is SessionRevocationReason.USER_REMOVED
    await db_session.refresh(active)
    assert active.is_active
    assert active.deleted_at is None


async def test_primary_admin_is_never_removed(
    client: AsyncClient, cleanup: InactiveUserCleanup, db_session: AsyncSession
) -> None:
    long_ago = datetime.now(UTC) - 52 * WEEK
    await db_session.execute(update(User).values(activated_at=long_ago, last_login_at=long_ago))
    await db_session.commit()

    assert (await cleanup.run()).removed_users == 0
    admin = (await db_session.scalars(select(User))).one()
    assert admin.email == ADMIN_EMAIL
    assert admin.deleted_at is None


async def test_reactivation_starts_a_new_inactivity_period(
    client: AsyncClient,
    cleanup: InactiveUserCleanup,
    db_session: AsyncSession,
    admin_headers: dict[str, str],
) -> None:
    user = await _inactive_user(db_session)
    for is_active in (False, True):
        response = await client.put(
            f"{USERS_URL}/{user.id}/status", json={"is_active": is_active}, headers=admin_headers
        )
        assert response.status_code == 200

    assert (await cleanup.run()).removed_users == 0


class TestRemovedUsers:
    @pytest.fixture
    async def removed(
        self,
        app: FastAPI,
        client: AsyncClient,
        db_session: AsyncSession,
        cleanup: InactiveUserCleanup,
    ) -> tuple[User, str]:
        """A customer with a login and an attendance record who was then removed."""
        user = await create_account(db_session, app.state.password_hasher, role=RoleName.CUSTOMER)
        token = (await login(client, user.email))["access_token"]
        db_session.add_all(
            [
                Attendance(user_id=user.id, attendance_date=date(2026, 1, 1)),
                RoleAssignment(user_id=user.id, role_id=user.role_id),
            ]
        )
        long_ago = datetime.now(UTC) - 2 * WEEK
        await _set_activity(db_session, user, activated_at=long_ago, last_login_at=long_ago)
        await db_session.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user.id)
            .values(last_refreshed_at=long_ago)
        )
        await db_session.commit()
        assert (await cleanup.run()).removed_users == 1
        return user, token

    async def test_cannot_use_old_tokens_or_log_in(
        self, client: AsyncClient, removed: tuple[User, str]
    ) -> None:
        user, token = removed
        credentials = {"email": user.email, "password": DEFAULT_PASSWORD}

        assert (await client.get(ME_URL, headers=bearer(token))).status_code == 401
        assert (await client.post(LOGIN_URL, json=credentials)).status_code == 401

    async def test_disappear_from_user_management(
        self, client: AsyncClient, admin_headers: dict[str, str], removed: tuple[User, str]
    ) -> None:
        user, _ = removed
        url = f"{USERS_URL}/{user.id}"

        for params in ({}, {"is_active": "false"}, {"search": user.email}):
            listed = (await client.get(USERS_URL, params=params, headers=admin_headers)).json()
            assert user.email not in [item["email"] for item in listed["items"]]
        assert (await client.get(url, headers=admin_headers)).status_code == 404
        reactivation = await client.put(
            f"{url}/status", json={"is_active": True}, headers=admin_headers
        )
        assert reactivation.status_code == 404

    async def test_history_and_statistics_are_kept(
        self, client: AsyncClient, admin_headers: dict[str, str], removed: tuple[User, str]
    ) -> None:
        user, _ = removed

        async def get(url: str, **params: str) -> dict[str, Any]:
            response = await client.get(url, params=params, headers=admin_headers)
            assert response.status_code == 200
            body: dict[str, Any] = response.json()
            return body

        attendance = await get(ATTENDANCE_URL, search=user.email)
        roles = await get(f"{USERS_URL}/{user.id}/role-history")
        customers = await get(f"{ANALYTICS_URL}/customers")
        assert attendance["items"][0]["employee_email"] == user.email
        assert [item["role"] for item in roles["items"]] == ["customer"]
        assert customers["summary"] == {
            "total_logins": 1,
            "unique_customers": 1,
            "new_customers": 1,
        }

    async def test_address_can_be_registered_again(
        self,
        client: AsyncClient,
        db_session: AsyncSession,
        admin_headers: dict[str, str],
        removed: tuple[User, str],
    ) -> None:
        user, _ = removed
        response = await client.post(
            USERS_URL,
            json={
                "email": user.email,
                "full_name": "Returning Person",
                "password": DEFAULT_PASSWORD,
                "role": "customer",
            },
            headers=admin_headers,
        )

        assert response.status_code == 201
        assert response.json()["id"] != str(user.id)
        await login(client, user.email)
        # The new account is a new customer; the old one's figures are untouched.
        firsts = select(func.count()).where(CustomerLogin.is_first_login)
        assert await db_session.scalar(firsts) == 2


class TestExecution:
    async def test_repeating_a_run_changes_nothing(
        self, cleanup: InactiveUserCleanup, db_session: AsyncSession
    ) -> None:
        user = await _inactive_user(db_session)
        await cleanup.run()
        await db_session.refresh(user)
        first_deleted_at = user.deleted_at

        assert (await cleanup.run()).removed_users == 0
        await db_session.refresh(user)
        assert user.deleted_at == first_deleted_at

    async def test_works_through_batches(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        for _ in range(5):
            await _inactive_user(db_session)

        result = await make_cleanup(cleanup_batch_size=2).run()

        assert result.removed_users == 5
        run = (await db_session.scalars(select(CleanupRun))).one()
        assert (run.status, run.removed_users) == (CleanupStatus.COMPLETED, 5)

    async def test_one_of_many_processes_handles_a_scheduled_time(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        for _ in range(4):
            await _inactive_user(db_session)

        results = await asyncio.gather(
            *(make_cleanup(cleanup_batch_size=1).run(SLOT) for _ in range(6))
        )

        completed = [r for r in results if r.outcome is CleanupOutcome.COMPLETED]
        assert [r.removed_users for r in completed] == [4]
        assert (await make_cleanup().run(SLOT)).outcome is CleanupOutcome.ALREADY_COMPLETED
        assert await db_session.scalar(select(func.count()).select_from(CleanupRun)) == 1

    async def test_does_not_overlap_a_run_in_progress(
        self, cleanup: InactiveUserCleanup, db_engine: AsyncEngine, db_session: AsyncSession
    ) -> None:
        user = await _inactive_user(db_session)

        async with cleanup_repo.cleanup_lock(db_engine) as acquired:
            assert acquired
            assert (await cleanup.run()).outcome is CleanupOutcome.BUSY
        await db_session.refresh(user)
        assert user.deleted_at is None

        assert (await cleanup.run()).removed_users == 1

    async def test_failure_keeps_finished_batches_and_can_be_retried(
        self,
        make_cleanup: CleanupFactory,
        db_session: AsyncSession,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        for _ in range(3):
            await _inactive_user(db_session)
        cleanup = make_cleanup(cleanup_batch_size=1)
        revoke = cleanup_repo.mark_users_removed
        calls = 0

        async def fail_on_second_batch(*args: Any) -> None:
            nonlocal calls
            calls += 1
            await revoke(*args)
            if calls == 2:
                raise ConnectionError

        with monkeypatch.context() as patch:
            patch.setattr(cleanup_repo, "mark_users_removed", fail_on_second_batch)
            with pytest.raises(ConnectionError):
                await cleanup.run(SLOT)

        assert len(await _removed_ids(db_session)) == 1
        run = (await db_session.scalars(select(CleanupRun))).one()
        assert (run.status, run.error_type) == (CleanupStatus.FAILED, "ConnectionError")
        await db_session.rollback()

        assert (await cleanup.run(SLOT)).removed_users == 2
        await db_session.refresh(run)
        assert (run.status, run.removed_users) == (CleanupStatus.COMPLETED, 3)

    async def test_takes_over_the_run_of_a_crashed_process(
        self, cleanup: InactiveUserCleanup, db_session: AsyncSession
    ) -> None:
        db_session.add(CleanupRun(scheduled_for=SLOT, inactive_since=SLOT - WEEK))
        await _inactive_user(db_session)

        result = await cleanup.run(SLOT)

        assert (result.outcome, result.removed_users) == (CleanupOutcome.COMPLETED, 1)


class TestUserBecomingActive:
    async def test_login_in_progress_saves_the_user(
        self,
        cleanup: InactiveUserCleanup,
        db_session: AsyncSession,
        session_factory: async_sessionmaker[AsyncSession],
    ) -> None:
        user = await _inactive_user(db_session)

        async with session_factory() as login_transaction:
            await users_repo.record_successful_login(
                login_transaction, user.id, new_password_hash=None
            )
            assert (await cleanup.run()).removed_users == 0
            await login_transaction.commit()

        assert (await cleanup.run()).removed_users == 0

    async def test_login_waiting_for_the_cleanup_is_refused(
        self,
        db_session: AsyncSession,
        session_factory: async_sessionmaker[AsyncSession],
    ) -> None:
        user = await _inactive_user(db_session)
        cutoff = datetime.now(UTC) - WEEK
        run = CleanupRun(inactive_since=cutoff)
        db_session.add(run)
        await db_session.commit()

        async def log_in() -> RoleName | None:
            async with session_factory() as session:
                role = await users_repo.record_successful_login(
                    session, user.id, new_password_hash=None
                )
                await session.commit()
                return role

        locked = await cleanup_repo.lock_inactive_users(db_session, cutoff, limit=10)
        waiting_login = asyncio.create_task(log_in())
        await asyncio.sleep(0.1)
        assert not waiting_login.done()
        await cleanup_repo.mark_users_removed(db_session, run.id, locked)
        await db_session.commit()

        assert await waiting_login is None
