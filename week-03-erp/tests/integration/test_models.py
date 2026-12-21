import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.base import Base
from app.models import (
    Attendance,
    AuthSession,
    CustomerLogin,
    Role,
    RoleAssignment,
    RoleName,
    SessionRevocationReason,
    User,
)
from tests.factories import create_auth_session, create_user, role_id


async def _assert_integrity_error(session: AsyncSession, instance: object) -> None:
    session.add(instance)
    with pytest.raises(IntegrityError):
        await session.commit()
    await session.rollback()


async def test_migrations_match_models(db_engine: AsyncEngine) -> None:
    def diff(connection: Connection) -> list[object]:
        differences: list[object] = compare_metadata(
            MigrationContext.configure(connection), Base.metadata
        )
        return differences

    async with db_engine.connect() as connection:
        assert await connection.run_sync(diff) == []


async def test_roles_are_seeded(db_session: AsyncSession) -> None:
    names = (await db_session.execute(select(Role.name).order_by(Role.id))).scalars().all()

    assert names == [RoleName.ADMIN, RoleName.STAFF, RoleName.CUSTOMER]


class TestUserConstraints:
    async def test_rejects_duplicate_email(self, db_session: AsyncSession) -> None:
        await create_user(db_session, email="dup@example.com")

        await _assert_integrity_error(
            db_session,
            User(
                email="dup@example.com",
                password_hash="x",
                full_name="Other",
                role_id=await role_id(db_session, RoleName.STAFF),
            ),
        )

    async def test_rejects_non_lowercase_email(self, db_session: AsyncSession) -> None:
        await _assert_integrity_error(
            db_session,
            User(
                email="Mixed@Example.com",
                password_hash="x",
                full_name="Name",
                role_id=await role_id(db_session, RoleName.STAFF),
            ),
        )

    async def test_rejects_blank_full_name(self, db_session: AsyncSession) -> None:
        await _assert_integrity_error(
            db_session,
            User(
                email="blank@example.com",
                password_hash="x",
                full_name="   ",
                role_id=await role_id(db_session, RoleName.STAFF),
            ),
        )

    @pytest.mark.parametrize("change", [{"is_active": False}, {"role_id": 2}])
    async def test_database_protects_primary_admin(
        self, db_session: AsyncSession, change: dict[str, object]
    ) -> None:
        admin = await create_user(db_session, role=RoleName.ADMIN)
        await db_session.execute(
            update(User).where(User.id == admin.id).values(is_primary_admin=True)
        )
        await db_session.commit()

        with pytest.raises(IntegrityError):
            await db_session.execute(update(User).where(User.id == admin.id).values(change))
        await db_session.rollback()

    async def test_rejects_unknown_role(self, db_session: AsyncSession) -> None:
        await _assert_integrity_error(
            db_session,
            User(email="norole@example.com", password_hash="x", full_name="N", role_id=99),
        )

    async def test_timestamps_are_timezone_aware(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        created_at = (
            await db_session.execute(select(User.created_at).where(User.id == user.id))
        ).scalar_one()

        assert created_at.tzinfo is not None
        assert created_at.utcoffset() == timedelta(0)


class TestRoleAssignmentHistory:
    async def test_records_previous_role_and_actor(self, db_session: AsyncSession) -> None:
        admin = await create_user(db_session, role=RoleName.ADMIN)
        user = await create_user(db_session, role=RoleName.STAFF)
        staff_id = await role_id(db_session, RoleName.STAFF)
        customer_id = await role_id(db_session, RoleName.CUSTOMER)

        db_session.add_all(
            [
                RoleAssignment(user_id=user.id, role_id=staff_id, deactivated_at=func.now()),
                RoleAssignment(
                    user_id=user.id,
                    role_id=customer_id,
                    previous_role_id=staff_id,
                    assigned_by_id=admin.id,
                ),
            ]
        )
        await db_session.commit()

        history = (
            await db_session.execute(
                select(RoleAssignment.previous_role_id, RoleAssignment.assigned_by_id)
                .where(RoleAssignment.user_id == user.id)
                .order_by(RoleAssignment.id)
            )
        ).all()
        assert history == [(None, None), (staff_id, admin.id)]

    async def test_rejects_assignment_to_same_role(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        staff_id = await role_id(db_session, RoleName.STAFF)

        await _assert_integrity_error(
            db_session,
            RoleAssignment(user_id=user.id, role_id=staff_id, previous_role_id=staff_id),
        )

    async def test_rejects_two_active_roles(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        db_session.add(RoleAssignment(user_id=user.id, role_id=user.role_id))
        await db_session.commit()

        await _assert_integrity_error(
            db_session,
            RoleAssignment(user_id=user.id, role_id=await role_id(db_session, RoleName.CUSTOMER)),
        )

    async def test_history_prevents_user_deletion(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        db_session.add(RoleAssignment(user_id=user.id, role_id=user.role_id))
        await db_session.commit()

        with pytest.raises(IntegrityError):
            await db_session.execute(delete(User).where(User.id == user.id))
        await db_session.rollback()


class TestAuthSessionConstraints:
    async def test_deleting_user_cascades_to_sessions(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        await create_auth_session(db_session, user)

        await db_session.execute(delete(User).where(User.id == user.id))
        await db_session.commit()

        assert await db_session.scalar(select(func.count()).select_from(AuthSession)) == 0

    async def test_revocation_requires_reason(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        auth_session = await create_auth_session(db_session, user)

        with pytest.raises(IntegrityError):
            await db_session.execute(
                update(AuthSession)
                .where(AuthSession.id == auth_session.id)
                .values(revoked_at=func.now())
            )
        await db_session.rollback()

    async def test_stores_revocation_reason(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        auth_session = await create_auth_session(db_session, user)

        await db_session.execute(
            update(AuthSession)
            .where(AuthSession.id == auth_session.id)
            .values(revoked_at=func.now(), revoked_reason=SessionRevocationReason.LOGOUT)
        )
        await db_session.commit()

        reason = await db_session.scalar(
            select(AuthSession.revoked_reason).where(AuthSession.id == auth_session.id)
        )
        assert reason is SessionRevocationReason.LOGOUT

    async def test_idle_expiry_cannot_exceed_absolute_expiry(
        self, db_session: AsyncSession
    ) -> None:
        user = await create_user(db_session)
        now = datetime.now(UTC)

        await _assert_integrity_error(
            db_session,
            AuthSession(
                user_id=user.id,
                refresh_token_jti=user.id,
                expires_at=now + timedelta(hours=2),
                absolute_expires_at=now + timedelta(hours=1),
            ),
        )


class TestAttendanceConstraints:
    async def test_one_record_per_user_per_day(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        db_session.add(Attendance(user_id=user.id, attendance_date=date(2026, 1, 1)))
        await db_session.commit()

        await _assert_integrity_error(
            db_session, Attendance(user_id=user.id, attendance_date=date(2026, 1, 1))
        )

    async def test_concurrent_marking_creates_single_record(
        self, db_session: AsyncSession, session_factory: async_sessionmaker[AsyncSession]
    ) -> None:
        user = await create_user(db_session)

        async def mark() -> None:
            async with session_factory() as session:
                await session.execute(
                    insert(Attendance)
                    .values(user_id=user.id, attendance_date=date(2026, 1, 1))
                    .on_conflict_do_nothing(index_elements=["user_id", "attendance_date"])
                )
                await session.commit()

        await asyncio.gather(*(mark() for _ in range(10)))

        count = await db_session.scalar(select(func.count()).where(Attendance.user_id == user.id))
        assert count == 1

    async def test_purging_session_keeps_attendance(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session)
        auth_session = await create_auth_session(db_session, user)
        attendance = Attendance(
            user_id=user.id, session_id=auth_session.id, attendance_date=date(2026, 1, 1)
        )
        db_session.add(attendance)
        await db_session.commit()

        await db_session.execute(delete(AuthSession).where(AuthSession.id == auth_session.id))
        await db_session.commit()

        session_id = await db_session.scalar(
            select(Attendance.session_id).where(Attendance.id == attendance.id)
        )
        assert session_id is None


class TestCustomerLoginConstraints:
    async def test_keeps_every_login_of_a_day(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session, role=RoleName.CUSTOMER)
        db_session.add_all(
            CustomerLogin(user_id=user.id, login_date=date(2026, 1, 1)) for _ in range(2)
        )
        await db_session.commit()

        assert await db_session.scalar(select(func.count()).select_from(CustomerLogin)) == 2

    async def test_only_one_first_login_per_customer(self, db_session: AsyncSession) -> None:
        user = await create_user(db_session, role=RoleName.CUSTOMER)
        db_session.add(
            CustomerLogin(user_id=user.id, login_date=date(2026, 1, 1), is_first_login=True)
        )
        await db_session.commit()

        await _assert_integrity_error(
            db_session,
            CustomerLogin(user_id=user.id, login_date=date(2026, 1, 2), is_first_login=True),
        )


async def test_failed_transaction_leaves_no_partial_writes(db_session: AsyncSession) -> None:
    staff_id = await role_id(db_session, RoleName.STAFF)
    user = User(email="atomic@example.com", password_hash="x", full_name="A", role_id=staff_id)
    db_session.add(user)
    await db_session.flush()
    # Invalid history row: the whole transaction, including the user, must roll back.
    db_session.add(RoleAssignment(user_id=user.id, role_id=staff_id, previous_role_id=staff_id))

    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()

    assert await db_session.scalar(select(func.count()).select_from(User)) == 0
