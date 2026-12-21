from datetime import datetime
from ipaddress import IPv4Address, IPv6Address

from sqlalchemy import Integer, func, text
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LoginThrottle(Base):
    """Failed logins of one client address in its current window.

    Complements the per-account lockout, which does not notice one client trying many accounts.
    Kept in PostgreSQL so that every application instance shares the count.
    """

    __tablename__ = "login_throttles"

    client: Mapped[IPv4Address | IPv6Address] = mapped_column(INET, primary_key=True)
    window_started_at: Mapped[datetime] = mapped_column(server_default=func.now())
    failures: Mapped[int] = mapped_column(Integer, server_default=text("1"))
