import uuid

from sqlalchemy import Date, cast, exists, func, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CustomerLogin


async def record_login(
    session: AsyncSession, *, user_id: uuid.UUID, session_id: uuid.UUID, timezone: str
) -> None:
    """Record one successful customer login and whether it is the customer's first ever.

    The login transaction already holds the user's row lock, so concurrent logins of one
    customer reach this statement one at a time and each sees the rows of those before it.
    The partial unique index on first logins backs this up at the database level.
    """
    has_logged_in = exists().where(CustomerLogin.user_id == user_id, CustomerLogin.is_first_login)
    await session.execute(
        insert(CustomerLogin).values(
            user_id=user_id,
            session_id=session_id,
            login_date=cast(func.timezone(timezone, func.now()), Date),
            is_first_login=~has_logged_in,
        )
    )
