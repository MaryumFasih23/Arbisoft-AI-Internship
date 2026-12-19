import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuthSession, Role, RoleName, User

PLACEHOLDER_PASSWORD_HASH = "not-a-real-hash"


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
