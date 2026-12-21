from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotAuthenticatedError
from app.core.passwords import PasswordHasher
from app.core.tokens import TokenCodec
from app.repositories.sessions import Principal
from app.services.analytics import AnalyticsService
from app.services.auth import AuthService
from app.services.users import UserService

# auto_error=False so missing credentials use our error envelope instead of FastAPI's.
_bearer_scheme = HTTPBearer(auto_error=False)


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


async def get_current_principal(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Security(_bearer_scheme)],
    auth: AuthServiceDep,
) -> Principal:
    if credentials is None:
        raise NotAuthenticatedError
    return await auth.authenticate(credentials.credentials)


CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]


def get_user_service(request: Request, session: DbSession) -> UserService:
    return UserService(session, request.app.state.password_hasher)


UserServiceDep = Annotated[UserService, Depends(get_user_service)]


def get_analytics_service(session: DbSession, settings: SettingsDep) -> AnalyticsService:
    return AnalyticsService(session, settings)


AnalyticsServiceDep = Annotated[AnalyticsService, Depends(get_analytics_service)]
