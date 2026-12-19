import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Final

import jwt

from app.core.config import Settings
from app.core.exceptions import InvalidTokenError

# Upper bound on accepted token size; rejects oversized input before any parsing work.
MAX_TOKEN_LENGTH: Final = 4096
_REQUIRED_CLAIMS: Final = ["exp", "iat", "iss", "aud", "sub", "sid", "jti", "typ"]
_CLOCK_SKEW_LEEWAY: Final = timedelta(seconds=5)


class TokenType(StrEnum):
    ACCESS = "access"
    REFRESH = "refresh"


@dataclass(frozen=True, slots=True)
class TokenClaims:
    user_id: uuid.UUID
    session_id: uuid.UUID
    token_id: uuid.UUID
    expires_at: datetime


class TokenCodec:
    """Signs and verifies JWTs.

    Tokens carry identity only (user, session, token id). Authorisation data such as the
    role is read from the database on each request, so role changes and deactivation take
    effect immediately instead of when an outstanding token expires.
    """

    def __init__(self, settings: Settings) -> None:
        self._key = settings.jwt_secret_key.get_secret_value()
        self._algorithm = settings.jwt_algorithm
        self._issuer = settings.jwt_issuer
        self._audience = settings.jwt_audience
        self._access_ttl = timedelta(seconds=settings.access_token_ttl_seconds)

    def issue_access_token(
        self, *, user_id: uuid.UUID, session_id: uuid.UUID, now: datetime
    ) -> tuple[str, datetime]:
        expires_at = now + self._access_ttl
        token = self._encode(TokenType.ACCESS, user_id, session_id, uuid.uuid4(), now, expires_at)
        return token, expires_at

    def issue_refresh_token(
        self,
        *,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        token_id: uuid.UUID,
        now: datetime,
        expires_at: datetime,
    ) -> str:
        return self._encode(TokenType.REFRESH, user_id, session_id, token_id, now, expires_at)

    def decode(self, token: str, expected_type: TokenType) -> TokenClaims:
        if not token or len(token) > MAX_TOKEN_LENGTH:
            raise InvalidTokenError
        try:
            payload = jwt.decode(
                token,
                self._key,
                algorithms=[self._algorithm],
                audience=self._audience,
                issuer=self._issuer,
                leeway=_CLOCK_SKEW_LEEWAY,
                options={"require": _REQUIRED_CLAIMS},
            )
            if payload["typ"] != expected_type:
                raise InvalidTokenError
            return TokenClaims(
                user_id=uuid.UUID(payload["sub"]),
                session_id=uuid.UUID(payload["sid"]),
                token_id=uuid.UUID(payload["jti"]),
                expires_at=datetime.fromtimestamp(payload["exp"], tz=UTC),
            )
        except (jwt.PyJWTError, ValueError, TypeError) as exc:
            raise InvalidTokenError from exc

    def _encode(
        self,
        token_type: TokenType,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        token_id: uuid.UUID,
        issued_at: datetime,
        expires_at: datetime,
    ) -> str:
        payload = {
            "iss": self._issuer,
            "aud": self._audience,
            "sub": str(user_id),
            "sid": str(session_id),
            "jti": str(token_id),
            "typ": token_type.value,
            "iat": issued_at,
            "exp": expires_at,
        }
        return jwt.encode(payload, self._key, algorithm=self._algorithm)
