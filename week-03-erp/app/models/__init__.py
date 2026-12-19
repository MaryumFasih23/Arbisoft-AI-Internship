"""Importing this package registers every model on the shared metadata (used by Alembic)."""

from app.models.role import Role, RoleName
from app.models.role_assignment import RoleAssignment
from app.models.user import User

__all__ = ["Role", "RoleAssignment", "RoleName", "User"]
