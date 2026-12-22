"""The second cleanup step: staff who logged in on the previous business day but were active for
less than the minimum that day are deactivated."""

import asyncio
import logging
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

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
    RoleAssignment,
    RoleName,
    SessionRevocationReason,
    User,
)
from app.repositories import cleanup as cleanup_repo
from app.repositories import users as users_repo
from app.repositories.cleanup import ActivityPolicy
from app.services.cleanup import CleanupOutcome, InactiveUserCleanup
from tests.conftest import SettingsFactory
from tests.factories import (
    DEFAULT_PASSWORD,
    LOGIN_URL,
    ME_URL,
    USERS_URL,
    bearer,
    create_account,
    create_user,
    login,
)

DAY = date(2026, 1, 14)
DAY_START = datetime.combine(DAY, time(), tzinfo=UTC)
# Scheduled times on the following day: their previous business day is DAY.
SLOT = datetime(2026, 1, 15, 2, tzinfo=UTC)
LATER_SLOT = SLOT + timedelta(hours=6)
MINIMUM = timedelta(minutes=10)
MOMENT = timedelta(microseconds=1)
POLICY = ActivityPolicy(minimum=MINIMUM, timezone="UTC")

CleanupFactory = Callable[..., InactiveUserCleanup]


def at(hour: int, minute: int = 0, *, day: date = DAY) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=UTC)


@pytest.fixture
def make_cleanup(db_engine: AsyncEngine, make_settings: SettingsFactory) -> CleanupFactory:
    def factory(**overrides: Any) -> InactiveUserCleanup:
        return InactiveUserCleanup(db_engine, make_settings(**overrides))

    return factory


async def _make_established(session: AsyncSession, user: User) -> User:
    """Activated well before DAY, and recently signed in so the inactivity step keeps it."""
    await session.execute(
        update(User)
        .where(User.id == user.id)
        .values(activated_at=DAY_START - timedelta(days=30), last_login_at=func.now())
    )
    await session.commit()
    await session.refresh(user)
    return user


async def _staff(session: AsyncSession, role: RoleName = RoleName.STAFF) -> User:
    return await _make_established(session, await create_user(session, role=role))


async def _session(
    session: AsyncSession,
    user: User,
    login_at: datetime,
    last_refreshed_at: datetime | None = None,
    *,
    revoked_at: datetime | None = None,
) -> AuthSession:
    """A session that was active from `login_at` until `last_refreshed_at`."""
    last_refreshed_at = last_refreshed_at or login_at
    auth_session = AuthSession(
        user_id=user.id,
        refresh_token_jti=uuid.uuid4(),
        created_at=login_at,
        last_refreshed_at=last_refreshed_at,
        expires_at=last_refreshed_at + timedelta(minutes=10),
        absolute_expires_at=login_at + timedelta(hours=12),
        revoked_at=revoked_at,
        revoked_reason=SessionRevocationReason.LOGOUT if revoked_at else None,
    )
    session.add(auth_session)
    await session.commit()
    return auth_session


async def _selected(
    session: AsyncSession, policy: ActivityPolicy = POLICY, day: date = DAY
) -> set[uuid.UUID]:
    """Who the next batch would lock, from a separate transaction that then lets them go."""
    async with AsyncSession(session.bind) as other:
        return set(await cleanup_repo.lock_low_activity_staff(other, day, policy, limit=100))


class TestActivity:
    """Activity on a day is the time covered by the user's sessions, clipped to that day."""

    @pytest.mark.parametrize(
        ("active_for", "is_low"),
        [(MINIMUM - MOMENT, True), (MINIMUM, False), (MINIMUM + MOMENT, False)],
    )
    async def test_boundary(
        self, db_session: AsyncSession, active_for: timedelta, is_low: bool
    ) -> None:
        user = await _staff(db_session)
        await _session(db_session, user, at(9), at(9) + active_for)

        assert await _selected(db_session) == ({user.id} if is_low else set())

    async def test_ended_sessions_count(self, db_session: AsyncSession) -> None:
        user = await _staff(db_session)
        await _session(db_session, user, at(9), at(9, 12), revoked_at=at(9, 13))

        assert await _selected(db_session) == set()

    async def test_parallel_sessions_are_not_counted_twice(self, db_session: AsyncSession) -> None:
        overlapping, separate = await _staff(db_session), await _staff(db_session)
        six_minutes = timedelta(minutes=6)
        for login_at in (at(9), at(9, 1)):  # 9:00 to 9:06 and 9:01 to 9:07
            await _session(db_session, overlapping, login_at, login_at + six_minutes)
        for login_at in (at(9), at(14)):
            await _session(db_session, separate, login_at, login_at + six_minutes)

        assert await _selected(db_session) == {overlapping.id}

    async def test_only_time_within_the_day_counts(self, db_session: AsyncSession) -> None:
        late = await _staff(db_session)
        # 23:58 until 01:00 the next day: two minutes on DAY.
        await _session(db_session, late, at(23, 58), at(1, day=DAY + timedelta(days=1)))

        assert await _selected(db_session) == {late.id}

    @pytest.mark.parametrize(("until", "is_low"), [(at(0, 6), True), (at(0, 8), False)])
    async def test_a_session_from_the_night_before_counts_from_midnight(
        self, db_session: AsyncSession, until: datetime, is_low: bool
    ) -> None:
        user = await _staff(db_session)
        await _session(db_session, user, at(23, 50, day=DAY - timedelta(days=1)), until)
        await _session(db_session, user, at(9), at(9, 3))  # 6 or 8 minutes, plus 3

        assert await _selected(db_session) == ({user.id} if is_low else set())

    async def test_follows_the_business_time_zone(self, db_session: AsyncSession) -> None:
        karachi = ZoneInfo("Asia/Karachi")  # UTC+5: DAY runs from 19:00 UTC the day before
        policy = ActivityPolicy(minimum=MINIMUM, timezone="Asia/Karachi")
        on_day, after_day = await _staff(db_session), await _staff(db_session)
        await _session(db_session, on_day, datetime.combine(DAY, time(0, 30), tzinfo=karachi))
        await _session(db_session, after_day, at(20))  # 01:00 the next day in Karachi

        assert await _selected(db_session, policy) == {on_day.id}


class TestWhoIsChecked:
    async def test_only_staff_who_logged_in_that_day(self, db_session: AsyncSession) -> None:
        staff = await _staff(db_session)
        await _session(db_session, staff, at(9))
        for role in (RoleName.ADMIN, RoleName.CUSTOMER):
            await _session(db_session, await _staff(db_session, role), at(9))
        absent = await _staff(db_session)
        await _session(db_session, absent, at(9, day=DAY - timedelta(days=1)))
        await _session(db_session, absent, at(9, day=DAY + timedelta(days=1)))

        assert await _selected(db_session) == {staff.id}

    async def test_skips_inactive_and_removed_staff(self, db_session: AsyncSession) -> None:
        deactivated = await _staff(db_session)
        removed = await _staff(db_session)
        await db_session.execute(update(User).values(is_active=False))
        await db_session.execute(
            update(User).where(User.id == removed.id).values(deleted_at=func.now())
        )
        await db_session.commit()
        for user in (deactivated, removed):
            await _session(db_session, user, at(9))

        assert await _selected(db_session) == set()

    @pytest.mark.parametrize("change", ["reactivation", "creation", "role_change"])
    async def test_skips_staff_changed_since_the_day_began(
        self, db_session: AsyncSession, change: str
    ) -> None:
        user = await _staff(db_session)
        await _session(db_session, user, at(9))
        if change == "role_change":
            db_session.add(RoleAssignment(user_id=user.id, role_id=user.role_id, assigned_at=at(8)))
        else:  # activated_at records creation and the latest reactivation alike
            await db_session.execute(
                update(User).where(User.id == user.id).values(activated_at=at(8))
            )
        await db_session.commit()

        assert await _selected(db_session) == set()

    async def test_works_through_batches_in_id_order(self, db_session: AsyncSession) -> None:
        users = [await _staff(db_session) for _ in range(3)]
        for user in users:
            await _session(db_session, user, at(9))

        selected = await cleanup_repo.lock_low_activity_staff(db_session, DAY, POLICY, limit=2)

        assert selected == sorted(user.id for user in users)[:2]


async def _low_activity_staff(session: AsyncSession) -> tuple[User, AuthSession]:
    """A staff member who logged in on DAY without further activity, and is signed in now."""
    user = await _staff(session)
    await _session(session, user, at(9))
    today = await _session(session, user, datetime.now(UTC))
    return user, today


async def _active_staff(session: AsyncSession) -> User:
    user = await _staff(session)
    await _session(session, user, at(9), at(9, 30))
    return user


class TestCleanupRun:
    async def test_deactivates_low_activity_staff_and_keeps_their_history(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        user, live_session = await _low_activity_staff(db_session)
        active = await _active_staff(db_session)
        db_session.add(Attendance(user_id=user.id, attendance_date=date(2026, 1, 2)))
        await db_session.commit()

        result = await make_cleanup().run(SLOT)

        assert (result.outcome, result.deactivated_staff) == (CleanupOutcome.COMPLETED, 1)
        for row in (user, active, live_session):
            await db_session.refresh(row)
        assert (user.is_active, user.deleted_at) == (False, None)
        assert active.is_active
        assert live_session.revoked_reason is SessionRevocationReason.USER_DEACTIVATED
        run = (await db_session.scalars(select(CleanupRun))).one()
        assert (run.status, run.activity_date, run.deactivated_staff, run.removed_users) == (
            CleanupStatus.COMPLETED,
            DAY,
            1,
            0,
        )
        # Nothing is deleted: sessions and attendance stay for reports and audits.
        sessions = select(func.count()).where(AuthSession.user_id == user.id)
        assert await db_session.scalar(sessions) == 2
        assert await db_session.scalar(select(func.count()).select_from(Attendance)) == 1

    async def test_threshold_is_configurable(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        user = await _staff(db_session)
        await _session(db_session, user, at(9), at(9, 6))

        result = await make_cleanup(staff_min_daily_activity_minutes=5).run(SLOT)

        assert result.deactivated_staff == 0

    async def test_primary_admin_is_never_deactivated(
        self, client: AsyncClient, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        admin = (await db_session.scalars(select(User).where(User.is_primary_admin))).one()
        await _make_established(db_session, admin)
        await _session(db_session, admin, at(9))

        assert (await make_cleanup().run(SLOT)).deactivated_staff == 0
        await db_session.refresh(admin)
        assert admin.is_active

    async def test_inactive_staff_are_removed_rather_than_deactivated(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        user, _ = await _low_activity_staff(db_session)
        long_ago = DAY_START - timedelta(days=30)
        await db_session.execute(
            update(User).where(User.id == user.id).values(last_login_at=long_ago)
        )
        await db_session.execute(update(AuthSession).values(last_refreshed_at=long_ago))
        await db_session.commit()

        result = await make_cleanup().run(SLOT)

        assert (result.removed_users, result.deactivated_staff) == (1, 0)

    async def test_manual_run_checks_yesterday_in_the_business_time_zone(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        timezone = "Pacific/Kiritimati"  # UTC+14: often a different date from UTC
        yesterday = datetime.now(ZoneInfo(timezone)).date() - timedelta(days=1)

        await make_cleanup(business_timezone=timezone).run()

        run = (await db_session.scalars(select(CleanupRun))).one()
        assert (run.scheduled_for, run.activity_date) == (None, yesterday)

    async def test_logs_the_run(
        self,
        make_cleanup: CleanupFactory,
        db_session: AsyncSession,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        user, _ = await _low_activity_staff(db_session)
        caplog.set_level(logging.INFO, logger="app.services.cleanup")

        await make_cleanup().run(SLOT)

        records = {record.getMessage(): record.__dict__ for record in caplog.records}
        assert records["staff deactivated for low activity"]["user_ids"] == [str(user.id)]
        completed = records["cleanup completed"]
        assert (completed["trigger"], completed["activity_date"]) == ("scheduled", DAY)
        assert (completed["removed_users"], completed["deactivated_staff"]) == (0, 1)


class TestDeactivatedStaff:
    async def test_cannot_use_old_tokens_or_log_in(
        self,
        app: FastAPI,
        client: AsyncClient,
        make_cleanup: CleanupFactory,
        db_session: AsyncSession,
    ) -> None:
        user = await create_account(db_session, app.state.password_hasher)
        token = (await login(client, user.email))["access_token"]
        await _make_established(db_session, user)
        await _session(db_session, user, at(9))

        assert (await make_cleanup().run(SLOT)).deactivated_staff == 1

        credentials = {"email": user.email, "password": DEFAULT_PASSWORD}
        assert (await client.get(ME_URL, headers=bearer(token))).status_code == 401
        assert (await client.post(LOGIN_URL, json=credentials)).status_code == 401

    async def test_reactivation_by_an_admin_is_not_undone(
        self,
        client: AsyncClient,
        admin_headers: dict[str, str],
        make_cleanup: CleanupFactory,
        db_session: AsyncSession,
    ) -> None:
        user, _ = await _low_activity_staff(db_session)
        cleanup = make_cleanup()
        assert (await cleanup.run(SLOT)).deactivated_staff == 1

        response = await client.put(
            f"{USERS_URL}/{user.id}/status", json={"is_active": True}, headers=admin_headers
        )
        assert response.status_code == 200

        # Another run the same day checks the same business day again.
        assert (await cleanup.run(LATER_SLOT)).deactivated_staff == 0
        await db_session.refresh(user)
        assert user.is_active


class TestExecution:
    async def test_repeating_a_run_changes_nothing(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        user, _ = await _low_activity_staff(db_session)
        cleanup = make_cleanup()
        assert (await cleanup.run(SLOT)).deactivated_staff == 1

        assert (await cleanup.run(SLOT)).outcome is CleanupOutcome.ALREADY_COMPLETED
        assert (await cleanup.run(LATER_SLOT)).deactivated_staff == 0
        await db_session.refresh(user)
        assert not user.is_active

    async def test_works_through_batches(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        for _ in range(5):
            await _low_activity_staff(db_session)
        await _active_staff(db_session)

        result = await make_cleanup(cleanup_batch_size=2).run(SLOT)

        assert result.deactivated_staff == 5

    async def test_one_of_many_processes_handles_a_scheduled_time(
        self, make_cleanup: CleanupFactory, db_session: AsyncSession
    ) -> None:
        for _ in range(4):
            await _low_activity_staff(db_session)

        results = await asyncio.gather(
            *(make_cleanup(cleanup_batch_size=1).run(SLOT) for _ in range(6))
        )

        completed = [r for r in results if r.outcome is CleanupOutcome.COMPLETED]
        assert [r.deactivated_staff for r in completed] == [4]
        assert await db_session.scalar(select(func.count()).select_from(CleanupRun)) == 1

    async def test_failure_keeps_finished_batches_and_can_be_retried(
        self,
        make_cleanup: CleanupFactory,
        db_session: AsyncSession,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        for _ in range(3):
            await _low_activity_staff(db_session)
        cleanup = make_cleanup(cleanup_batch_size=1)
        deactivate = cleanup_repo.mark_staff_deactivated
        calls = 0

        async def fail_on_second_batch(*args: Any) -> None:
            nonlocal calls
            calls += 1
            await deactivate(*args)
            if calls == 2:
                raise ConnectionError

        with monkeypatch.context() as patch:
            patch.setattr(cleanup_repo, "mark_staff_deactivated", fail_on_second_batch)
            with pytest.raises(ConnectionError):
                await cleanup.run(SLOT)

        run = (await db_session.scalars(select(CleanupRun))).one()
        assert (run.status, run.deactivated_staff) == (CleanupStatus.FAILED, 1)
        await db_session.rollback()

        assert (await cleanup.run(SLOT)).deactivated_staff == 2
        await db_session.refresh(run)
        assert (run.status, run.deactivated_staff) == (CleanupStatus.COMPLETED, 3)

    async def test_a_user_being_changed_is_left_for_the_next_run(
        self, db_session: AsyncSession, session_factory: async_sessionmaker[AsyncSession]
    ) -> None:
        user, _ = await _low_activity_staff(db_session)

        async with session_factory() as login_transaction:
            await users_repo.record_successful_login(
                login_transaction, user.id, new_password_hash=None
            )
            # The locked row is skipped rather than waited for.
            assert await _selected(db_session) == set()
            await login_transaction.commit()

        # The login does not change DAY's activity, so the next run still finds the user.
        assert await _selected(db_session) == {user.id}
