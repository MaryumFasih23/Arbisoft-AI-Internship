import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EmailAlreadyRegisteredError, UserNotFoundError
from app.core.passwords import PasswordHasher
from app.models import RoleName
from app.repositories import user_management as management_repo
from app.repositories import users as users_repo
from app.repositories.sessions import Principal
from app.repositories.user_management import UserFilters, UserRecord

logger = logging.getLogger(__name__)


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
        user = await self.get(user_id)
        await self._session.commit()
        logger.info(
            "user created",
            extra={"user_id": str(user_id), "role": role, "actor_id": str(actor.user_id)},
        )
        return user

    async def search(
        self, filters: UserFilters, *, limit: int, offset: int
    ) -> tuple[list[UserRecord], int]:
        return await management_repo.list_users(self._session, filters, limit=limit, offset=offset)

    async def get(self, user_id: uuid.UUID) -> UserRecord:
        user = await management_repo.get_user(self._session, user_id)
        if user is None:
            raise UserNotFoundError
        return user
