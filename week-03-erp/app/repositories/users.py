import uuid
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import case, exists, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Role, RoleAssignment, RoleName, User
from app.models.role import ADMIN_ROLE_ID


@dataclass(frozen=True, slots=True)
class LoginCandidate:
    id: uuid.UUID
    password_hash: str
    is_active: bool
    is_locked: bool


async def get_login_candidate(session: AsyncSession, email: str) -> LoginCandidate | None:
    # Select only what authentication needs; the lock is evaluated with the database clock
    # so every application instance agrees on it.
    row = (
        await session.execute(
            select(
                User.id,
                User.password_hash,
                User.is_active,
                func.coalesce(User.locked_until > func.now(), False).label("is_locked"),
            ).where(User.email == email, User.deleted_at.is_(None))
        )
    ).one_or_none()
    return LoginCandidate(*row) if row else None


async def record_failed_login(
    session: AsyncSession, user_id: uuid.UUID, *, max_attempts: int, lockout: timedelta
) -> bool:
    """Atomically count a failure and lock the account at the threshold.

    A single UPDATE avoids a read-modify-write race between concurrent attempts.
    Returns whether this failure locked the account.
    """
    reaches_limit = User.failed_login_attempts + 1 >= max_attempts
    locked = (
        await session.execute(
            update(User)
            .where(User.id == user_id)
            .values(
                failed_login_attempts=case(
                    (reaches_limit, 0), else_=User.failed_login_attempts + 1
                ),
                locked_until=case((reaches_limit, func.now() + lockout), else_=User.locked_until),
            )
            .returning(reaches_limit)
        )
    ).scalar_one()
    return bool(locked)


async def record_successful_login(
    session: AsyncSession, user_id: uuid.UUID, *, new_password_hash: str | None
) -> RoleName | None:
    """Update login metadata and return the current role; None if deactivated meanwhile.

    The UPDATE locks the user row, so a login and a role change or deactivation of the same
    account run one after the other and the new session cannot escape revocation.
    """
    values: dict[str, object] = {
        "last_login_at": func.now(),
        "failed_login_attempts": 0,
        "locked_until": None,
    }
    if new_password_hash is not None:
        values["password_hash"] = new_password_hash
    role = select(Role.name).where(Role.id == User.role_id).correlate(User).scalar_subquery()
    role_name = await session.scalar(
        update(User).where(User.id == user_id, User.is_active).values(values).returning(role)
    )
    return RoleName(role_name) if role_name is not None else None


async def primary_admin_exists(session: AsyncSession) -> bool:
    return bool(await session.scalar(select(exists().where(User.is_primary_admin))))


async def mark_primary_admin(session: AsyncSession, email: str) -> uuid.UUID | None:
    """Flag an existing active admin account; return None if the email is not one."""
    user_id: uuid.UUID | None = await session.scalar(
        update(User)
        .where(User.email == email, User.role_id == ADMIN_ROLE_ID, User.is_active)
        .values(is_primary_admin=True)
        .returning(User.id)
    )
    return user_id


async def create_user_if_absent(
    session: AsyncSession,
    *,
    email: str,
    password_hash: str,
    full_name: str,
    role: RoleName,
    assigned_by_id: uuid.UUID | None,
    is_primary_admin: bool = False,
) -> uuid.UUID | None:
    """Insert a user and its first role-history row; return None if the email already exists.

    ON CONFLICT makes this safe when several instances run it concurrently: the losers
    wait for the winner's transaction and then insert nothing.
    """
    role_id = select(Role.id).where(Role.name == role).scalar_subquery()
    user_id = (
        await session.execute(
            insert(User)
            .values(
                email=email,
                password_hash=password_hash,
                full_name=full_name,
                role_id=role_id,
                is_primary_admin=is_primary_admin,
            )
            .on_conflict_do_nothing()
            .returning(User.id)
        )
    ).scalar_one_or_none()
    if user_id is not None:
        await session.execute(
            insert(RoleAssignment).values(
                user_id=user_id, role_id=role_id, assigned_by_id=assigned_by_id
            )
        )
    return user_id
