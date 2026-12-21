import asyncio
import logging
from typing import Final

from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.passwords import PasswordHasher
from app.models import RoleName
from app.repositories import users as users_repo

logger = logging.getLogger(__name__)

_RETRY_BASE_DELAY_SECONDS: Final = 1.0
_RETRY_MAX_DELAY_SECONDS: Final = 10.0


async def ensure_admin_account(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    """Create the configured administrator unless a primary admin already exists.

    Idempotent and safe to run on every instance at startup: the insert uses
    ON CONFLICT DO NOTHING, so concurrent instances cannot create duplicates. Once a primary
    admin exists the configured credentials are ignored, so restarts cannot reset its password,
    recreate it after an email change or alter someone's role. Transient connection failures
    are retried, which is safe precisely because the operation is idempotent.
    """
    for attempt in range(1, settings.admin_bootstrap_max_attempts + 1):
        try:
            await _ensure_admin_once(session_factory, settings, hasher)
        except (OperationalError, OSError) as exc:
            if attempt == settings.admin_bootstrap_max_attempts:
                raise
            delay = min(_RETRY_BASE_DELAY_SECONDS * 2 ** (attempt - 1), _RETRY_MAX_DELAY_SECONDS)
            logger.warning(
                "admin bootstrap failed, retrying",
                extra={"attempt": attempt, "delay_s": delay, "error_type": type(exc).__name__},
            )
            await asyncio.sleep(delay)
        else:
            return


async def _ensure_admin_once(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    hasher: PasswordHasher,
) -> None:
    async with session_factory() as session:
        if await users_repo.primary_admin_exists(session):
            return
        # Databases created before the flag existed already hold the configured admin.
        marked_id = await users_repo.mark_primary_admin(session, settings.admin_email)
        if marked_id is not None:
            await session.commit()
            logger.info("primary admin marked", extra={"user_id": str(marked_id)})
            return

        # Hash only when an insert is likely, so routine restarts skip the expensive work.
        password_hash = await hasher.hash(settings.admin_password.get_secret_value())
        created_id = await users_repo.create_user_if_absent(
            session,
            email=settings.admin_email,
            password_hash=password_hash,
            full_name=settings.admin_full_name,
            role=RoleName.ADMIN,
            assigned_by_id=None,
            is_primary_admin=True,
        )
        await session.commit()
        primary_admin_ready = created_id is not None or await users_repo.primary_admin_exists(
            session
        )

    if created_id is not None:
        logger.info("admin account created", extra={"user_id": str(created_id)})
    elif not primary_admin_ready:
        logger.warning("configured admin email belongs to a non-admin account; left unchanged")
