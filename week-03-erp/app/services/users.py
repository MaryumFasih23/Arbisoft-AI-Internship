import logging
import uuid
from typing import Final

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    EmailAlreadyRegisteredError,
    PrimaryAdminProtectedError,
    UserNotFoundError,
)
from app.core.passwords import PasswordHasher
from app.models import RoleName, SessionRevocationReason
from app.repositories import role_history as role_history_repo
from app.repositories import sessions as sessions_repo
from app.repositories import user_management as management_repo
from app.repositories import users as users_repo
from app.repositories.role_history import RoleHistoryRecord
from app.repositories.sessions import Principal
from app.repositories.user_management import UserFilters, UserRecord

logger = logging.getLogger(__name__)

_EMAIL_CONSTRAINT: Final = "uq_users_email"


class UserService:
    """Admin-side user management. Callers must already be authorised as admins."""

    def __init__(self, session: AsyncSession, hasher: PasswordHasher) -> None:
        self._session = session
        self._hasher = hasher

    async def create(
        self, *, email: str, full_name: str, password: str, role: RoleName, actor: Principal
    ) -> UserRecord:
        # Release the connection held since authentication: hashing is slow and needs none.
        await self._session.rollback()
        password_hash = await self._hasher.hash(password)
        user_id = await users_repo.create_user_if_absent(
            self._session,
            email=email,
            password_hash=password_hash,
            full_name=full_name,
            role=role,
            assigned_by_id=actor.user_id,
        )
        if user_id is None:
            raise EmailAlreadyRegisteredError
        user = await self._commit(user_id)
        logger.info(
            "user created",
            extra={"user_id": str(user_id), "role": role, "actor_id": str(actor.user_id)},
        )
        return user

    async def search(
        self, filters: UserFilters, *, limit: int, offset: int
    ) -> tuple[list[UserRecord], int]:
        return await management_repo.list_users(self._session, filters, limit=limit, offset=offset)

    async def update_profile(
        self, user_id: uuid.UUID, changes: dict[str, object], *, actor: Principal
    ) -> UserRecord:
        user = await self._lock(user_id)
        if user.is_primary_admin and actor.user_id != user_id:
            raise PrimaryAdminProtectedError
        try:
            await management_repo.update_user(self._session, user_id, changes)
        except IntegrityError as exc:
            await self._session.rollback()
            if _EMAIL_CONSTRAINT in str(exc.orig):
                raise EmailAlreadyRegisteredError from exc
            raise
        updated = await self._commit(user_id)
        logger.info(
            "user updated",
            extra={
                "user_id": str(user_id),
                "fields": sorted(changes),
                "actor_id": str(actor.user_id),
            },
        )
        return updated

    async def change_role(
        self, user_id: uuid.UUID, role: RoleName, *, actor: Principal
    ) -> UserRecord:
        """Assign a role, record it and revoke the user's sessions in one transaction.

        Assigning the role a user already holds changes nothing, so retries are safe.
        """
        user = await self._lock(user_id)
        if user.role is role:
            return user
        if user.is_primary_admin:
            raise PrimaryAdminProtectedError
        await role_history_repo.replace_role(
            self._session,
            user_id,
            previous_role=user.role,
            new_role=role,
            assigned_by_id=actor.user_id,
        )
        await sessions_repo.revoke_user_sessions(
            self._session, [user_id], SessionRevocationReason.ROLE_CHANGED
        )
        updated = await self._commit(user_id)
        logger.info(
            "user role changed",
            extra={
                "user_id": str(user_id),
                "previous_role": user.role,
                "role": role,
                "actor_id": str(actor.user_id),
            },
        )
        return updated

    async def set_active(
        self, user_id: uuid.UUID, is_active: bool, *, actor: Principal
    ) -> UserRecord:
        user = await self._lock(user_id)
        if user.is_active is is_active:
            return user
        if user.is_primary_admin:
            raise PrimaryAdminProtectedError
        changes: dict[str, object] = {"is_active": is_active}
        if is_active:
            # Otherwise the next cleanup would remove a long-inactive account straight away.
            changes["activated_at"] = func.now()
        await management_repo.update_user(self._session, user_id, changes)
        if not is_active:
            await sessions_repo.revoke_user_sessions(
                self._session, [user_id], SessionRevocationReason.USER_DEACTIVATED
            )
        updated = await self._commit(user_id)
        logger.info(
            "user status changed",
            extra={
                "user_id": str(user_id),
                "is_active": is_active,
                "actor_id": str(actor.user_id),
            },
        )
        return updated

    async def role_history(
        self, user_id: uuid.UUID, *, limit: int, offset: int
    ) -> tuple[list[RoleHistoryRecord], int]:
        # History outlives the account, so it stays readable after removal.
        if not await management_repo.user_ever_existed(self._session, user_id):
            raise UserNotFoundError
        return await role_history_repo.list_role_history(
            self._session, user_id, limit=limit, offset=offset
        )

    async def _lock(self, user_id: uuid.UUID) -> UserRecord:
        user = await management_repo.lock_user(self._session, user_id)
        if user is None:
            raise UserNotFoundError
        return user

    async def _commit(self, user_id: uuid.UUID) -> UserRecord:
        """Read the final state inside the transaction, then commit it."""
        user = await self.get(user_id)
        await self._session.commit()
        return user

    async def get(self, user_id: uuid.UUID) -> UserRecord:
        user = await management_repo.get_user(self._session, user_id)
        if user is None:
            raise UserNotFoundError
        return user
