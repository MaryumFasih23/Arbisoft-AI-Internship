import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import ColumnElement, Row, Select, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Role, RoleName, User

_LIKE_ESCAPE = "\\"


@dataclass(frozen=True, slots=True)
class UserRecord:
    id: uuid.UUID
    email: str
    full_name: str
    role: RoleName
    is_active: bool
    is_primary_admin: bool
    last_login_at: datetime | None
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class UserFilters:
    role: RoleName | None = None
    is_active: bool | None = None
    search: str | None = None

    def conditions(self) -> list[ColumnElement[bool]]:
        conditions: list[ColumnElement[bool]] = []
        if self.role is not None:
            role_id = select(Role.id).where(Role.name == self.role).scalar_subquery()
            conditions.append(User.role_id == role_id)
        if self.is_active is not None:
            conditions.append(User.is_active.is_(self.is_active))
        if self.search is not None:
            pattern = _contains_pattern(self.search)
            conditions.append(
                or_(
                    User.email.ilike(pattern, escape=_LIKE_ESCAPE),
                    User.full_name.ilike(pattern, escape=_LIKE_ESCAPE),
                )
            )
        return conditions


def _contains_pattern(term: str) -> str:
    """Match the term literally: % and _ typed by the caller are not wildcards."""
    for character in (_LIKE_ESCAPE, "%", "_"):
        term = term.replace(character, _LIKE_ESCAPE + character)
    return f"%{term}%"


def _select_records() -> "Select[*tuple[Any, ...]]":
    return select(
        User.id,
        User.email,
        User.full_name,
        Role.name,
        User.is_active,
        User.is_primary_admin,
        User.last_login_at,
        User.created_at,
        User.updated_at,
    ).join(Role, Role.id == User.role_id)


async def get_user(session: AsyncSession, user_id: uuid.UUID) -> UserRecord | None:
    row = (await session.execute(_select_records().where(User.id == user_id))).one_or_none()
    return _to_record(row) if row else None


async def list_users(
    session: AsyncSession, filters: UserFilters, *, limit: int, offset: int
) -> tuple[list[UserRecord], int]:
    conditions = filters.conditions()
    total = await session.scalar(select(func.count()).select_from(User).where(*conditions))
    rows = await session.execute(
        _select_records()
        .where(*conditions)
        # The id breaks ties so pages never overlap or skip rows.
        .order_by(User.created_at.desc(), User.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return [_to_record(row) for row in rows], total or 0


async def lock_user(session: AsyncSession, user_id: uuid.UUID) -> UserRecord | None:
    """Load a user and hold its row lock until commit, serialising changes to that account.

    Lock first, read second: locking through the role join would make a transaction that
    waited re-check the join against the old role and find no row at all.
    """
    # NO KEY UPDATE still lets other transactions insert rows referencing the user.
    lock = select(User.id).where(User.id == user_id).with_for_update(key_share=True)
    if await session.scalar(lock) is None:
        return None
    return await get_user(session, user_id)


async def update_user(session: AsyncSession, user_id: uuid.UUID, values: dict[str, object]) -> None:
    await session.execute(update(User).where(User.id == user_id).values(values))


def _to_record(row: "Row[*tuple[Any, ...]]") -> UserRecord:
    return UserRecord(
        id=row[0],
        email=row[1],
        full_name=row[2],
        role=RoleName(row[3]),
        is_active=row[4],
        is_primary_admin=row[5],
        last_login_at=row[6],
        created_at=row[7],
        updated_at=row[8],
    )
