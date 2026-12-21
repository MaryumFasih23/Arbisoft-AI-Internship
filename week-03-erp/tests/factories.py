import uuid
from datetime import UTC, datetime, timedelta

import jwt
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.passwords import PasswordHasher
from app.models import AuthSession, Role, RoleName, User

PLACEHOLDER_PASSWORD_HASH = "not-a-real-hash"
DEFAULT_PASSWORD = "Correct-Horse-42!"
LOGIN_URL = "/api/v1/auth/login"
REFRESH_URL = "/api/v1/auth/refresh"
ME_URL = "/api/v1/auth/me"
LOGOUT_URL = "/api/v1/auth/logout"
LOGOUT_ALL_URL = "/api/v1/auth/logout-all"
USERS_URL = "/api/v1/users"
ATTENDANCE_URL = "/api/v1/attendance"
ANALYTICS_URL = "/api/v1/analytics"


async def role_id(session: AsyncSession, name: RoleName) -> int:
    return (await session.execute(select(Role.id).where(Role.name == name))).scalar_one()


async def create_user(
    session: AsyncSession,
    *,
    role: RoleName = RoleName.STAFF,
    email: str | None = None,
    password_hash: str = PLACEHOLDER_PASSWORD_HASH,
    is_active: bool = True,
) -> User:
    user = User(
        email=email or f"user-{uuid.uuid4().hex[:12]}@example.com",
        password_hash=password_hash,
        full_name="Test User",
        role_id=await role_id(session, role),
        is_active=is_active,
    )
    session.add(user)
    await session.commit()
    return user


async def create_account(
    session: AsyncSession,
    hasher: PasswordHasher,
    *,
    role: RoleName = RoleName.STAFF,
    password: str = DEFAULT_PASSWORD,
    is_active: bool = True,
) -> User:
    """A user with a real password hash, able to log in through the API."""
    return await create_user(
        session, role=role, password_hash=await hasher.hash(password), is_active=is_active
    )


async def create_auth_session(session: AsyncSession, user: User) -> AuthSession:
    now = datetime.now(UTC)
    auth_session = AuthSession(
        user_id=user.id,
        refresh_token_jti=uuid.uuid4(),
        expires_at=now + timedelta(minutes=10),
        absolute_expires_at=now + timedelta(hours=12),
    )
    session.add(auth_session)
    await session.commit()
    return auth_session


async def login(
    client: AsyncClient, email: str, password: str = DEFAULT_PASSWORD
) -> dict[str, str]:
    response = await client.post(LOGIN_URL, json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    tokens: dict[str, str] = response.json()
    return tokens


def bearer(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


async def set_session_start(session: AsyncSession, access_token: str, started_at: datetime) -> None:
    """Move a login into the past, standing in for time passing on the server."""
    claims = jwt.decode(access_token, options={"verify_signature": False})
    await session.execute(
        update(AuthSession)
        .where(AuthSession.id == uuid.UUID(claims["sid"]))
        .values(created_at=started_at)
    )
    await session.commit()
