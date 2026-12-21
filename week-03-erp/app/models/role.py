from enum import StrEnum
from typing import Final

from sqlalchemy import SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAtMixin

# Seeded by the initial migration; needed where the database must enforce a rule by role.
ADMIN_ROLE_ID: Final = 1


class RoleName(StrEnum):
    ADMIN = "admin"
    STAFF = "staff"
    CUSTOMER = "customer"


class Role(CreatedAtMixin, Base):
    """Lookup table of roles. Rows are seeded by migrations with stable identifiers."""

    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    name: Mapped[str] = mapped_column(String(32), unique=True)
    description: Mapped[str] = mapped_column(String(255))
