import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from ipaddress import IPv4Address, IPv6Address
from typing import NoReturn

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import (
    InvalidCredentialsError,
    InvalidTokenError,
    RefreshConflictError,
    TooManyLoginAttemptsError,
)
from app.core.passwords import PasswordHasher
from app.core.tokens import TokenClaims, TokenCodec, TokenType
from app.models import RoleName, SessionRevocationReason
from app.repositories import attendance as attendance_repo
from app.repositories import customer_logins as customer_logins_repo
from app.repositories import login_throttles as login_throttles_repo
from app.repositories import sessions as sessions_repo
from app.repositories import users as users_repo
from app.repositories.attendance import AttendancePolicy
from app.repositories.sessions import Principal, SessionTimes

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class ClientInfo:
    user_agent: str | None
    ip_address: IPv4Address | IPv6Address | None


@dataclass(frozen=True, slots=True)
class TokenPair:
    access_token: str
    access_expires_at: datetime
    refresh_token: str
    refresh_expires_at: datetime


class AuthService:
    """Authentication use cases. Each public method is one short database transaction."""

    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        hasher: PasswordHasher,
        codec: TokenCodec,
    ) -> None:
        self._session = session
        self._settings = settings
        self._hasher = hasher
        self._codec = codec
        self._idle_timeout = timedelta(seconds=settings.session_idle_timeout_seconds)
        self._attendance_policy = AttendancePolicy.from_settings(settings)
        self._throttle_window = timedelta(seconds=settings.login_throttle_window_seconds)
        self._absolute_lifetime = timedelta(seconds=settings.session_absolute_lifetime_seconds)

    async def login(self, email: str, password: str, client: ClientInfo) -> TokenPair:
        if client.ip_address is not None and await login_throttles_repo.is_throttled(
            self._session,
            client.ip_address,
            max_failures=self._settings.login_throttle_max_failures,
            window=self._throttle_window,
        ):
            logger.warning("login refused: too many failures from this client")
            raise TooManyLoginAttemptsError
        candidate = await users_repo.get_login_candidate(self._session, email)
        # Return the connection while hashing: queued logins must not exhaust the pool.
        await self._session.rollback()
        if candidate is None or candidate.is_locked:
            # Spend the same hashing time as a real check so timing reveals nothing.
            await self._hasher.verify_dummy(password)
            await self._register_failed_login(client)
            raise InvalidCredentialsError

        verification = await self._hasher.verify(candidate.password_hash, password)
        if not verification.is_valid:
            await self._register_failed_login(client, candidate.id)
            raise InvalidCredentialsError
        if not candidate.is_active:
            raise InvalidCredentialsError

        new_hash = await self._hasher.hash(password) if verification.needs_rehash else None
        role = await users_repo.record_successful_login(
            self._session, candidate.id, new_password_hash=new_hash
        )
        if role is None:
            raise InvalidCredentialsError
        now = datetime.now(UTC)
        session_id, refresh_jti = uuid.uuid4(), uuid.uuid4()
        expires_at = now + self._idle_timeout
        await sessions_repo.create_session(
            self._session,
            session_id=session_id,
            user_id=candidate.id,
            refresh_token_jti=refresh_jti,
            expires_at=expires_at,
            absolute_expires_at=now + self._absolute_lifetime,
            user_agent=client.user_agent,
            ip_address=client.ip_address,
        )
        if role is RoleName.CUSTOMER:
            await customer_logins_repo.record_login(
                self._session,
                user_id=candidate.id,
                session_id=session_id,
                timezone=self._settings.business_timezone,
            )
        await self._session.commit()
        logger.info(
            "login succeeded", extra={"user_id": str(candidate.id), "session_id": str(session_id)}
        )
        return self._issue_tokens(candidate.id, session_id, refresh_jti, now, expires_at)

    async def refresh(self, refresh_token: str) -> TokenPair:
        """Rotate the refresh token and extend the session's idle window.

        Every successful refresh invalidates the presented token. Presenting an old token
        again means it was either raced by a concurrent refresh (benign, within the grace
        window) or stolen and replayed, in which case the whole session is revoked.
        """
        claims = self._codec.decode(refresh_token, TokenType.REFRESH)
        new_jti = uuid.uuid4()
        rotated = await sessions_repo.rotate_refresh_token(
            self._session,
            session_id=claims.session_id,
            user_id=claims.user_id,
            presented_jti=claims.token_id,
            new_jti=new_jti,
            idle_timeout=self._idle_timeout,
            attendance_policy=self._attendance_policy,
        )
        if rotated is None:
            await self._reject_refresh(claims)
        if rotated.attendance_due:
            await self._record_attendance(claims.session_id)
        await self._session.commit()
        return self._issue_tokens(
            claims.user_id, claims.session_id, new_jti, datetime.now(UTC), rotated.expires_at
        )

    async def _reject_refresh(self, claims: TokenClaims) -> NoReturn:
        state = await sessions_repo.get_session_state(
            self._session,
            session_id=claims.session_id,
            user_id=claims.user_id,
            reuse_grace=timedelta(seconds=self._settings.refresh_reuse_grace_seconds),
        )
        if state is None or not state.is_usable:
            raise InvalidTokenError
        if state.previous_refresh_token_jti == claims.token_id and state.within_reuse_grace:
            raise RefreshConflictError
        await sessions_repo.revoke_session(
            self._session, claims.session_id, SessionRevocationReason.TOKEN_REUSE
        )
        await self._session.commit()
        logger.warning(
            "refresh token reuse detected; session revoked",
            extra={"user_id": str(claims.user_id), "session_id": str(claims.session_id)},
        )
        raise InvalidTokenError

    async def logout(self, principal: Principal) -> None:
        await sessions_repo.revoke_session(
            self._session, principal.session_id, SessionRevocationReason.LOGOUT
        )
        await self._session.commit()

    async def logout_all(self, principal: Principal) -> None:
        revoked = await sessions_repo.revoke_user_sessions(
            self._session, [principal.user_id], SessionRevocationReason.LOGOUT_ALL
        )
        await self._session.commit()
        logger.info(
            "all sessions revoked", extra={"user_id": str(principal.user_id), "count": revoked}
        )

    async def session_times(self, principal: Principal) -> SessionTimes:
        times = await sessions_repo.get_session_times(self._session, principal.session_id)
        if times is None:
            raise InvalidTokenError
        return times

    async def authenticate(self, access_token: str) -> Principal:
        """Resolve an access token to the caller, verifying the session is still live.

        The database check (one indexed query) is what makes logout, session expiry,
        deactivation and role changes effective immediately, not at token expiry. The same
        query reports whether a staff session has just earned its attendance record.
        """
        claims = self._codec.decode(access_token, TokenType.ACCESS)
        authenticated = await sessions_repo.get_authenticated_session(
            self._session,
            session_id=claims.session_id,
            user_id=claims.user_id,
            attendance_policy=self._attendance_policy,
        )
        if authenticated is None:
            raise InvalidTokenError
        if authenticated.attendance_due:
            await self._record_attendance(claims.session_id)
            await self._session.commit()
        return authenticated.principal

    async def _record_attendance(self, session_id: uuid.UUID) -> None:
        if await attendance_repo.record_attendance(
            self._session, session_id, self._attendance_policy
        ):
            logger.info("attendance recorded", extra={"session_id": str(session_id)})

    async def _register_failed_login(
        self, client: ClientInfo, user_id: uuid.UUID | None = None
    ) -> None:
        if client.ip_address is not None:
            await login_throttles_repo.record_failure(
                self._session, client.ip_address, window=self._throttle_window
            )
        if user_id is None:
            await self._session.commit()
            return
        locked = await users_repo.record_failed_login(
            self._session,
            user_id,
            max_attempts=self._settings.max_failed_login_attempts,
            lockout=timedelta(seconds=self._settings.account_lockout_seconds),
        )
        await self._session.commit()
        logger.warning(
            "login failed: wrong password", extra={"user_id": str(user_id), "locked": locked}
        )

    def _issue_tokens(
        self,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        refresh_jti: uuid.UUID,
        now: datetime,
        session_expires_at: datetime,
    ) -> TokenPair:
        access_token, access_expires_at = self._codec.issue_access_token(
            user_id=user_id, session_id=session_id, now=now
        )
        # The refresh token lives exactly as long as the session's idle window.
        refresh_token = self._codec.issue_refresh_token(
            user_id=user_id,
            session_id=session_id,
            token_id=refresh_jti,
            now=now,
            expires_at=session_expires_at,
        )
        return TokenPair(
            access_token=access_token,
            access_expires_at=min(access_expires_at, session_expires_at),
            refresh_token=refresh_token,
            refresh_expires_at=session_expires_at,
        )
