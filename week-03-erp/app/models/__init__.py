"""Importing this package registers every model on the shared metadata (used by Alembic)."""

from app.models.attendance import Attendance
from app.models.auth_session import AuthSession, SessionRevocationReason
from app.models.cleanup_run import CleanupRun, CleanupStatus
from app.models.customer_login import CustomerLogin
from app.models.role import Role, RoleName
from app.models.role_assignment import RoleAssignment
from app.models.user import User

__all__ = [
    "Attendance",
    "AuthSession",
    "CleanupRun",
    "CleanupStatus",
    "CustomerLogin",
    "Role",
    "RoleAssignment",
    "RoleName",
    "SessionRevocationReason",
    "User",
]
