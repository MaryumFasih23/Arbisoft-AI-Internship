from typing import ClassVar

from fastapi import status


class AppError(Exception):
    """Base for expected, client-facing failures. The message is safe to return to clients."""

    status_code: ClassVar[int] = status.HTTP_400_BAD_REQUEST
    code: ClassVar[str] = "bad_request"
    default_message: ClassVar[str] = "The request could not be processed"
    headers: ClassVar[dict[str, str] | None] = None

    def __init__(self, message: str | None = None) -> None:
        self.message = message or self.default_message
        super().__init__(self.message)


class _BearerAuthError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    headers = {"WWW-Authenticate": "Bearer"}  # noqa: RUF012  # read-only class constant


class InvalidCredentialsError(_BearerAuthError):
    # One message for unknown email, wrong password, locked and inactive accounts, so the
    # response never reveals which accounts exist.
    code = "invalid_credentials"
    default_message = "Incorrect email or password"


class TooManyLoginAttemptsError(AppError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    code = "too_many_attempts"
    default_message = "Too many failed sign-in attempts. Please try again later."


class InvalidTokenError(_BearerAuthError):
    code = "invalid_token"
    default_message = "The token is invalid, expired or revoked"


class NotAuthenticatedError(_BearerAuthError):
    code = "not_authenticated"
    default_message = "Authentication credentials were not provided"


class RefreshConflictError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "refresh_conflict"
    default_message = "This refresh token was just rotated by a concurrent request"


class PermissionDeniedError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "permission_denied"
    default_message = "You do not have permission to perform this action"


class UserNotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "user_not_found"
    default_message = "User not found"


class EmailAlreadyRegisteredError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "email_already_registered"
    default_message = "An account with this email already exists"


class InvalidDateRangeError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "invalid_date_range"
    default_message = "The date range is not valid"


class PrimaryAdminProtectedError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "primary_admin_protected"
    default_message = (
        "The primary admin cannot be demoted or deactivated, and only it can edit its own details"
    )
