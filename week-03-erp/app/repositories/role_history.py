import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models import Role, RoleAssignment, RoleName, User


@dataclass(frozen=True, slots=True)
class RoleHistoryRecord:
    id: int
    user_id: uuid.UUID
    role: RoleName
    previous_role: RoleName | None
    assigned_by_id: uuid.UUID | None
    assigned_by_email: str | None
    assigned_at: datetime
    deactivated_at: datetime | None


async def replace_role(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    previous_role: RoleName,
    new_role: RoleName,
    assigned_by_id: uuid.UUID,
) -> None:
    """Move a user to a new role and record it. The caller must hold the user's row lock."""
    rows = await session.execute(
        select(Role.name, Role.id).where(Role.name.in_([previous_role, new_role]))
    )
    role_ids = {row[0]: row[1] for row in rows}
    # clock_timestamp() rather than now(): now() is the transaction start, which can precede
    # the previous change when this transaction had to wait for the row lock.
    changed_at = await session.scalar(
        update(RoleAssignment)
        .where(RoleAssignment.user_id == user_id, RoleAssignment.deactivated_at.is_(None))
        .values(deactivated_at=func.clock_timestamp())
        .returning(RoleAssignment.deactivated_at)
    )
    await session.execute(
        insert(RoleAssignment).values(
            user_id=user_id,
            role_id=role_ids[new_role],
            previous_role_id=role_ids[previous_role],
            assigned_by_id=assigned_by_id,
            assigned_at=changed_at or func.clock_timestamp(),
        )
    )
    await session.execute(update(User).where(User.id == user_id).values(role_id=role_ids[new_role]))


async def list_role_history(
    session: AsyncSession, user_id: uuid.UUID, *, limit: int, offset: int
) -> tuple[list[RoleHistoryRecord], int]:
    previous_role, actor = aliased(Role), aliased(User)
    total = await session.scalar(
        select(func.count()).select_from(RoleAssignment).where(RoleAssignment.user_id == user_id)
    )
    rows = await session.execute(
        select(
            RoleAssignment.id,
            RoleAssignment.user_id,
            Role.name,
            previous_role.name,
            RoleAssignment.assigned_by_id,
            actor.email,
            RoleAssignment.assigned_at,
            RoleAssignment.deactivated_at,
        )
        .join(Role, Role.id == RoleAssignment.role_id)
        .outerjoin(previous_role, previous_role.id == RoleAssignment.previous_role_id)
        .outerjoin(actor, actor.id == RoleAssignment.assigned_by_id)
        .where(RoleAssignment.user_id == user_id)
        .order_by(RoleAssignment.assigned_at.desc(), RoleAssignment.id.desc())
        .limit(limit)
        .offset(offset)
    )
    records = [
        RoleHistoryRecord(
            id=row[0],
            user_id=row[1],
            role=RoleName(row[2]),
            previous_role=RoleName(row[3]) if row[3] else None,
            assigned_by_id=row[4],
            assigned_by_email=row[5],
            assigned_at=row[6],
            deactivated_at=row[7],
        )
        for row in rows
    ]
    return records, total or 0
