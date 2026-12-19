import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, ForeignKey, Identity, Index, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.sql import utc_today


class CustomerLogin(Base):
    """One row per customer per UTC day on which they logged in.

    Storing daily uniques instead of every login event bounds table growth and turns
    "unique customers on day D" into an index range count. The partial unique index
    guarantees a customer can have exactly one first-ever login, even under races.
    """

    __tablename__ = "customer_logins"
    __table_args__ = (
        UniqueConstraint("user_id", "login_date"),
        Index(
            "uq_customer_logins_user_id_first_login",
            "user_id",
            unique=True,
            postgresql_where=text("is_first_login"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    # Indexed for daily customer statistics.
    login_date: Mapped[date] = mapped_column(server_default=utc_today(), index=True)
    is_first_login: Mapped[bool] = mapped_column(server_default=text("false"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("auth_sessions.id", ondelete="SET NULL")
    )
    first_logged_in_at: Mapped[datetime] = mapped_column(server_default=func.now())
