import asyncio

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.passwords import PasswordHasher
from app.db.session import create_engine, create_session_factory
from app.models import RoleAssignment, RoleName, User
from app.services.admin_bootstrap import ensure_admin_account
from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD, SettingsFactory
from tests.factories import create_user, role_id


@pytest.fixture
def hasher(settings: Settings) -> PasswordHasher:
    return PasswordHasher(settings)


async def _count(session: AsyncSession, model: type[User] | type[RoleAssignment]) -> int:
    return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def test_creates_admin_with_role_history(
    db_session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    await ensure_admin_account(session_factory, settings, hasher)

    admin = (await db_session.execute(select(User).where(User.email == ADMIN_EMAIL))).scalar_one()
    assert admin.role_id == await role_id(db_session, RoleName.ADMIN)
    assert admin.is_primary_admin
    assert (await hasher.verify(admin.password_hash, ADMIN_PASSWORD)).is_valid
    history = (await db_session.execute(select(RoleAssignment))).scalar_one()
    assert history.user_id == admin.id
    assert history.assigned_by_id is None


async def test_concurrent_bootstrap_creates_exactly_one_admin(
    db_session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    await asyncio.gather(
        *(ensure_admin_account(session_factory, settings, hasher) for _ in range(8))
    )
    await ensure_admin_account(session_factory, settings, hasher)

    assert await _count(db_session, User) == 1
    assert await _count(db_session, RoleAssignment) == 1


async def test_never_modifies_existing_account(
    db_session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    existing = await create_user(db_session, role=RoleName.STAFF, email=ADMIN_EMAIL)

    await ensure_admin_account(session_factory, settings, hasher)

    refreshed = await db_session.get(User, existing.id, populate_existing=True)
    assert refreshed is not None
    assert refreshed.role_id == await role_id(db_session, RoleName.STAFF)
    assert refreshed.password_hash == existing.password_hash


async def test_marks_admin_created_before_the_primary_flag_existed(
    db_session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    existing = await create_user(db_session, role=RoleName.ADMIN, email=ADMIN_EMAIL)

    await ensure_admin_account(session_factory, settings, hasher)

    refreshed = await db_session.get(User, existing.id, populate_existing=True)
    assert refreshed is not None
    assert refreshed.is_primary_admin
    assert await _count(db_session, User) == 1


async def test_does_not_recreate_admin_after_email_change(
    db_session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    await ensure_admin_account(session_factory, settings, hasher)
    await db_session.execute(update(User).values(email="renamed@example.com"))
    await db_session.commit()

    await ensure_admin_account(session_factory, settings, hasher)

    assert await _count(db_session, User) == 1


async def test_gives_up_after_bounded_retries_when_database_unreachable(
    make_settings: SettingsFactory,
) -> None:
    settings = make_settings(
        database_url="postgresql+asyncpg://nobody:nothing@127.0.0.1:1/missing",
        db_connect_timeout_seconds=1,
        admin_bootstrap_max_attempts=2,
    )
    engine = create_engine(settings)
    try:
        with pytest.raises(OSError):  # noqa: PT011  # any connection-level failure
            await ensure_admin_account(
                create_session_factory(engine), settings, PasswordHasher(settings)
            )
    finally:
        await engine.dispose()
