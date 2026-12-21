import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, ForeignKey, Identity, Index, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CustomerLogin(Base):
    """One row per successful customer login; token refreshes are not logins.

    Rows never change, except that the link to a deleted session is cleared, so a later role change
    cannot alter past statistics. The partial unique index guarantees a customer has exactly one
    first-ever login, even under races.
    """

    __tablename__ = "customer_logins"
    __table_args__ = (
        # Covers every statistic, so date-range reports never read the table itself.
        Index(
            "ix_customer_logins_login_date_user_id",
            "login_date",
            "user_id",
            postgresql_include=["is_first_login"],
        ),
        Index(
            "uq_customer_logins_user_id_first_login",
            "user_id",
            unique=True,
            postgresql_where=text("is_first_login"),
        ),
        # Lets PostgreSQL unlink rows quickly when their session is deleted.
        Index(
            "ix_customer_logins_session_id",
            "session_id",
            postgresql_where=text("session_id IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    logged_in_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Calendar day in the business time zone, computed when the login is recorded.
    login_date: Mapped[date]
    is_first_login: Mapped[bool] = mapped_column(server_default=text("false"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("auth_sessions.id", ondelete="SET NULL")
    )
