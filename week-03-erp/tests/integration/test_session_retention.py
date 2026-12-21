from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.models import Attendance, AuthSession, CustomerLogin
from app.repositories import sessions as sessions_repo
from app.services.retention import purge_expired_data
from tests.conftest import SettingsFactory
from tests.factories import create_auth_session, create_user

RETENTION = timedelta(days=30)
MOMENT = timedelta(microseconds=1)


async def _expire(session: AsyncSession, record: AuthSession, *, ago: timedelta) -> None:
    """Move a session into the past so that it expired `ago` before this transaction began."""
    expired_at = func.now() - ago
    await session.execute(
        update(AuthSession)
        .where(AuthSession.id == record.id)
        .values(
            created_at=expired_at - timedelta(hours=1),
            last_refreshed_at=expired_at - timedelta(minutes=10),
            expires_at=expired_at,
            absolute_expires_at=expired_at + timedelta(hours=11),
        )
    )


@pytest.mark.parametrize(
    ("ago", "deleted"), [(RETENTION - MOMENT, 0), (RETENTION, 1), (RETENTION + MOMENT, 1)]
)
async def test_sessions_are_deleted_once_the_retention_has_passed(
    db_session: AsyncSession, ago: timedelta, deleted: int
) -> None:
    record = await create_auth_session(db_session, await create_user(db_session))
    await _expire(db_session, record, ago=ago)

    assert (
        await sessions_repo.delete_expired_sessions(db_session, retention=RETENTION, limit=10)
        == deleted
    )


async def test_history_survives_the_deletion_of_its_session(
    db_engine: AsyncEngine, db_session: AsyncSession, make_settings: SettingsFactory
) -> None:
    user = await create_user(db_session)
    old = [await create_auth_session(db_session, user) for _ in range(5)]
    live = await create_auth_session(db_session, user)
    today = datetime.now(UTC).date()
    db_session.add(Attendance(user_id=user.id, attendance_date=today, session_id=old[0].id))
    db_session.add(CustomerLogin(user_id=user.id, login_date=today, session_id=old[1].id))
    for record in old:
        await _expire(db_session, record, ago=2 * RETENTION)
    live_id = live.id
    await db_session.commit()
    settings = make_settings(cleanup_batch_size=2)

    assert await purge_expired_data(db_engine, settings) == 5
    assert await purge_expired_data(db_engine, settings) == 0

    assert list(await db_session.scalars(select(AuthSession.id))) == [live_id]
    assert list(await db_session.scalars(select(Attendance.session_id))) == [None]
    assert list(await db_session.scalars(select(CustomerLogin.session_id))) == [None]


def test_sessions_are_kept_while_they_prove_activity(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValueError, match="SESSION_RETENTION_DAYS"):
        make_settings(session_retention_days=6, inactive_user_threshold_days=7)
