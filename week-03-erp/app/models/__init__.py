"""Importing this package registers every model on the shared metadata (used by Alembic)."""

from app.models.role import Role, RoleName
from app.models.user import User

__all__ = ["Role", "RoleName", "User"]
