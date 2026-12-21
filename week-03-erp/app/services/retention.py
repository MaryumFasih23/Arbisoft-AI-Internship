import logging
from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.db.session import create_session_factory
from app.repositories import login_throttles as login_throttles_repo
from app.repositories import sessions as sessions_repo

logger = logging.getLogger(__name__)


async def purge_expired_data(engine: AsyncEngine, settings: Settings) -> int:
    """Delete operational rows that no longer have any effect; returns the sessions deleted.

    Attendance and customer logins stay and only lose the link to their session. Processes that
    run this at the same time skip each other's rows.
    """
    session_factory = create_session_factory(engine)
    async with session_factory() as session:
        await login_throttles_repo.delete_expired(
            session, window=timedelta(seconds=settings.login_throttle_window_seconds)
        )
        await session.commit()

    deleted = 0
    while True:
        async with session_factory() as session:
            batch = await sessions_repo.delete_expired_sessions(
                session, retention=settings.session_retention, limit=settings.cleanup_batch_size
            )
            await session.commit()
        if batch == 0:
            break
        deleted += batch
    logger.info("expired sessions deleted", extra={"deleted_sessions": deleted})
    return deleted
