import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from ipaddress import IPv4Address, IPv6Address

from sqlalchemy import ColumnElement, and_, delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuthSession, Role, RoleName, SessionRevocationReason, User
from app.repositories.attendance import AttendancePolicy, attendance_due


@dataclass(frozen=True, slots=True)
class Principal:
    """The authenticated caller, resolved from the database on every request."""

    user_id: uuid.UUID
    session_id: uuid.UUID
    email: str
    full_name: str
    role: RoleName


@dataclass(frozen=True, slots=True)
class AuthenticatedSession:
    principal: Principal
    attendance_due: bool


@dataclass(frozen=True, slots=True)
class RotatedSession:
    user_id: uuid.UUID
    expires_at: datetime
    attendance_due: bool


@dataclass(frozen=True, slots=True)
class SessionState:
    refresh_token_jti: uuid.UUID
    previous_refresh_token_jti: uuid.UUID | None
    within_reuse_grace: bool
    is_usable: bool


@dataclass(frozen=True, slots=True)
class SessionTimes:
    started_at: datetime
    last_refreshed_at: datetime
    expires_at: datetime
    absolute_expires_at: datetime


def _is_live() -> tuple[ColumnElement[bool], ...]:
    """A session is usable while unrevoked, not idle-expired and its user is active."""
    return (
        AuthSession.revoked_at.is_(None),
        AuthSession.expires_at > func.now(),
        User.is_active.is_(True),
    )


async def create_session(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    refresh_token_jti: uuid.UUID,
    expires_at: datetime,
    absolute_expires_at: datetime,
    user_agent: str | None,
    ip_address: IPv4Address | IPv6Address | None,
) -> None:
    await session.execute(
        insert(AuthSession).values(
            id=session_id,
            user_id=user_id,
            refresh_token_jti=refresh_token_jti,
            expires_at=expires_at,
            absolute_expires_at=absolute_expires_at,
            user_agent=user_agent,
            ip_address=ip_address,
        )
    )


async def get_authenticated_session(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    attendance_policy: AttendancePolicy,
) -> AuthenticatedSession | None:
    """One indexed query: validates the session, loads the role, checks attendance."""
    row = (
        await session.execute(
            select(
                User.id,
                AuthSession.id,
                User.email,
                User.full_name,
                Role.name,
                attendance_due(attendance_policy),
            )
            .join(User, User.id == AuthSession.user_id)
            .join(Role, Role.id == User.role_id)
            .where(AuthSession.id == session_id, AuthSession.user_id == user_id, *_is_live())
        )
    ).one_or_none()
    if row is None:
        return None
    principal = Principal(
        user_id=row[0], session_id=row[1], email=row[2], full_name=row[3], role=RoleName(row[4])
    )
    return AuthenticatedSession(principal=principal, attendance_due=row[5])


async def rotate_refresh_token(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    presented_jti: uuid.UUID,
    new_jti: uuid.UUID,
    idle_timeout: timedelta,
    attendance_policy: AttendancePolicy,
) -> RotatedSession | None:
    """Compare-and-swap rotation: succeeds only if `presented_jti` is still current.

    Concurrent refreshes with the same token serialise on the row lock; after the first
    commits, the others re-evaluate the WHERE clause, see a different JTI and match nothing.
    The idle expiry slides forward but never past the absolute expiry.
    """
    row = (
        await session.execute(
            update(AuthSession)
            .where(
                AuthSession.id == session_id,
                AuthSession.user_id == user_id,
                AuthSession.refresh_token_jti == presented_jti,
                User.id == AuthSession.user_id,
                *_is_live(),
            )
            .values(
                previous_refresh_token_jti=AuthSession.refresh_token_jti,
                refresh_token_jti=new_jti,
                last_refreshed_at=func.now(),
                expires_at=func.least(func.now() + idle_timeout, AuthSession.absolute_expires_at),
            )
            .returning(
                AuthSession.user_id, AuthSession.expires_at, attendance_due(attendance_policy)
            )
        )
    ).one_or_none()
    if row is None:
        return None
    return RotatedSession(user_id=row[0], expires_at=row[1], attendance_due=row[2])


async def get_session_times(session: AsyncSession, session_id: uuid.UUID) -> SessionTimes | None:
    row = (
        await session.execute(
            select(
                AuthSession.created_at,
                AuthSession.last_refreshed_at,
                AuthSession.expires_at,
                AuthSession.absolute_expires_at,
            ).where(AuthSession.id == session_id)
        )
    ).one_or_none()
    return SessionTimes(*row) if row else None


async def get_session_state(
    session: AsyncSession, *, session_id: uuid.UUID, user_id: uuid.UUID, reuse_grace: timedelta
) -> SessionState | None:
    row = (
        await session.execute(
            select(
                AuthSession.refresh_token_jti,
                AuthSession.previous_refresh_token_jti,
                AuthSession.last_refreshed_at > func.now() - reuse_grace,
                and_(*_is_live()),
            )
            .join(User, User.id == AuthSession.user_id)
            .where(AuthSession.id == session_id, AuthSession.user_id == user_id)
        )
    ).one_or_none()
    return SessionState(*row) if row else None


async def revoke_session(
    session: AsyncSession, session_id: uuid.UUID, reason: SessionRevocationReason
) -> None:
    await session.execute(
        update(AuthSession)
        .where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=func.now(), revoked_reason=reason)
    )


async def revoke_user_sessions(
    session: AsyncSession, user_ids: Sequence[uuid.UUID], reason: SessionRevocationReason
) -> int:
    # Served by the partial index on user_id WHERE revoked_at IS NULL.
    result = await session.execute(
        update(AuthSession)
        .where(AuthSession.user_id.in_(user_ids), AuthSession.revoked_at.is_(None))
        .values(revoked_at=func.now(), revoked_reason=reason)
    )
    return int(getattr(result, "rowcount", 0))


async def delete_expired_sessions(
    session: AsyncSession, *, retention: timedelta, limit: int
) -> int:
    """Delete up to `limit` sessions that expired at least `retention` ago; returns how many."""
    expired = (
        select(AuthSession.id)
        .where(AuthSession.expires_at <= func.now() - retention)
        .order_by(AuthSession.expires_at)
        .limit(limit)
        .with_for_update(skip_locked=True)
        .cte("expired")
    )
    deleted = await session.scalars(
        delete(AuthSession)
        .where(AuthSession.id.in_(select(expired.c.id)))
        .returning(AuthSession.id)
        .execution_options(synchronize_session=False)
    )
    return len(deleted.all())
