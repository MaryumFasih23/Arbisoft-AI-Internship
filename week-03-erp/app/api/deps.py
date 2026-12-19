from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.passwords import PasswordHasher
from app.core.tokens import TokenCodec
from app.services.auth import AuthService


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


async def get_db_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Provide one session per request and always return its connection to the pool.

    Services own commit boundaries; anything left uncommitted (for example after an
    exception) is rolled back when the session closes.
    """
    async with request.app.state.session_factory() as session:
        yield session


SettingsDep = Annotated[Settings, Depends(get_app_settings)]
DbSession = Annotated[AsyncSession, Depends(get_db_session)]


def get_auth_service(request: Request, session: DbSession, settings: SettingsDep) -> AuthService:
    hasher: PasswordHasher = request.app.state.password_hasher
    codec: TokenCodec = request.app.state.token_codec
    return AuthService(session, settings, hasher, codec)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
