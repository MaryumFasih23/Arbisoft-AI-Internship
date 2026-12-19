import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import Settings
from app.core.exceptions import InvalidTokenError
from app.core.tokens import MAX_TOKEN_LENGTH, TokenCodec, TokenType
from tests.conftest import SettingsFactory

USER_ID = uuid.uuid4()
SESSION_ID = uuid.uuid4()


@pytest.fixture
def codec(settings: Settings) -> TokenCodec:
    return TokenCodec(settings)


def _raw_token(settings: Settings, **overrides: object) -> str:
    now = datetime.now(UTC)
    payload: dict[str, object] = {
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "sub": str(USER_ID),
        "sid": str(SESSION_ID),
        "jti": str(uuid.uuid4()),
        "typ": "access",
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    payload.update(overrides)
    return jwt.encode(
        {k: v for k, v in payload.items() if v is not None},
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )


def test_access_token_round_trip(codec: TokenCodec, settings: Settings) -> None:
    now = datetime.now(UTC)
    token, expires_at = codec.issue_access_token(user_id=USER_ID, session_id=SESSION_ID, now=now)

    claims = codec.decode(token, TokenType.ACCESS)

    assert claims.user_id == USER_ID
    assert claims.session_id == SESSION_ID
    assert expires_at - now == timedelta(seconds=settings.access_token_ttl_seconds)


def test_refresh_token_round_trip_preserves_token_id(codec: TokenCodec) -> None:
    now = datetime.now(UTC)
    token_id = uuid.uuid4()
    token = codec.issue_refresh_token(
        user_id=USER_ID,
        session_id=SESSION_ID,
        token_id=token_id,
        now=now,
        expires_at=now + timedelta(minutes=10),
    )

    assert codec.decode(token, TokenType.REFRESH).token_id == token_id


def test_refresh_token_cannot_be_used_as_access_token(codec: TokenCodec) -> None:
    now = datetime.now(UTC)
    token = codec.issue_refresh_token(
        user_id=USER_ID,
        session_id=SESSION_ID,
        token_id=uuid.uuid4(),
        now=now,
        expires_at=now + timedelta(minutes=10),
    )

    with pytest.raises(InvalidTokenError):
        codec.decode(token, TokenType.ACCESS)


def test_rejects_expired_token(codec: TokenCodec, settings: Settings) -> None:
    past = datetime.now(UTC) - timedelta(hours=1)
    token = _raw_token(settings, iat=past, exp=past + timedelta(minutes=5))

    with pytest.raises(InvalidTokenError):
        codec.decode(token, TokenType.ACCESS)


def test_rejects_token_signed_with_another_key(
    codec: TokenCodec, make_settings: SettingsFactory
) -> None:
    other = TokenCodec(make_settings(jwt_secret_key="another-secret-key-that-is-long-enough!!"))
    token, _ = other.issue_access_token(
        user_id=USER_ID, session_id=SESSION_ID, now=datetime.now(UTC)
    )

    with pytest.raises(InvalidTokenError):
        codec.decode(token, TokenType.ACCESS)


def test_rejects_unsigned_none_algorithm_token(codec: TokenCodec, settings: Settings) -> None:
    payload = jwt.decode(_raw_token(settings), options={"verify_signature": False})
    unsigned = jwt.encode(payload, key=None, algorithm="none")

    with pytest.raises(InvalidTokenError):
        codec.decode(unsigned, TokenType.ACCESS)


@pytest.mark.parametrize(
    "overrides",
    [
        {"aud": "another-audience"},
        {"iss": "another-issuer"},
        {"sid": None},
        {"jti": None},
        {"sub": "not-a-uuid"},
        {"typ": "something-else"},
    ],
)
def test_rejects_tampered_or_incomplete_claims(
    codec: TokenCodec, settings: Settings, overrides: dict[str, object]
) -> None:
    with pytest.raises(InvalidTokenError):
        codec.decode(_raw_token(settings, **overrides), TokenType.ACCESS)


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c", "x" * (MAX_TOKEN_LENGTH + 1)])
def test_rejects_malformed_tokens(codec: TokenCodec, token: str) -> None:
    with pytest.raises(InvalidTokenError):
        codec.decode(token, TokenType.ACCESS)
