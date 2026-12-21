from datetime import UTC, datetime
from ipaddress import IPv4Address, IPv6Address, ip_address
from typing import Final, Literal, TypedDict

from fastapi import APIRouter, Request, Response, status

from app.api.deps import AuthServiceDep, CurrentPrincipal, SettingsDep
from app.api.openapi import UNAUTHORIZED
from app.core.config import Settings
from app.core.exceptions import InvalidTokenError
from app.models.auth_session import USER_AGENT_MAX_LENGTH
from app.schemas.auth import (
    CurrentUserResponse,
    LoginRequest,
    RefreshRequest,
    SessionResponse,
    TokenResponse,
)
from app.services.auth import ClientInfo, TokenPair

CSRF_HEADER: Final = "X-Requested-With"
_COOKIE_PATH: Final = "/api/v1/auth"

router = APIRouter(prefix="/auth", tags=["auth"])


class _CookieScope(TypedDict):
    path: str
    secure: bool
    httponly: bool
    samesite: Literal["strict"]


def _client_info(request: Request) -> ClientInfo:
    user_agent = request.headers.get("user-agent")
    return ClientInfo(
        user_agent=user_agent[:USER_AGENT_MAX_LENGTH] if user_agent else None,
        ip_address=_parse_ip(request.client.host if request.client else None),
    )


def _parse_ip(host: str | None) -> IPv4Address | IPv6Address | None:
    if host is None:
        return None
    try:
        return ip_address(host)
    except ValueError:
        return None


def _token_response(
    tokens: TokenPair, response: Response, settings: Settings, *, use_cookie: bool
) -> TokenResponse:
    now = datetime.now(UTC)
    refresh_expires_in = max(int((tokens.refresh_expires_at - now).total_seconds()), 0)
    if use_cookie:
        response.set_cookie(
            settings.refresh_cookie_name,
            tokens.refresh_token,
            max_age=refresh_expires_in,
            **_cookie_scope(settings),
        )
    return TokenResponse(
        access_token=tokens.access_token,
        refresh_token=None if use_cookie else tokens.refresh_token,
        expires_in=max(int((tokens.access_expires_at - now).total_seconds()), 0),
        refresh_expires_in=refresh_expires_in,
    )


def _signed_out(settings: Settings) -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(settings.refresh_cookie_name, **_cookie_scope(settings))
    return response


def _cookie_scope(settings: Settings) -> _CookieScope:
    """Invisible to scripts, never sent cross-site, and sent only to these endpoints."""
    return {
        "path": _COOKIE_PATH,
        "secure": settings.refresh_cookie_secure,
        "httponly": True,
        "samesite": "strict",
    }


def _cookie_token(request: Request, settings: Settings) -> str:
    """Read the refresh cookie of a browser request.

    SameSite=Strict already blocks cross-site requests. Requiring a custom header as well means
    no HTML form can trigger a refresh and any cross-origin script needs CORS approval first.
    """
    token = request.cookies.get(settings.refresh_cookie_name)
    if token is None or CSRF_HEADER not in request.headers:
        raise InvalidTokenError
    return token


@router.post(
    "/login",
    response_model=TokenResponse,
    responses={
        **UNAUTHORIZED,
        status.HTTP_429_TOO_MANY_REQUESTS: {
            "description": "Too many failed logins from this client address"
        },
    },
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    auth: AuthServiceDep,
    settings: SettingsDep,
) -> TokenResponse:
    """Exchange email and password for an access token and a refresh token."""
    tokens = await auth.login(payload.email, payload.password, _client_info(request))
    return _token_response(tokens, response, settings, use_cookie=payload.use_cookie)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    responses={
        **UNAUTHORIZED,
        status.HTTP_409_CONFLICT: {
            "description": "Token was just rotated by a concurrent request; use the newest token"
        },
    },
)
async def refresh(
    request: Request,
    response: Response,
    auth: AuthServiceDep,
    settings: SettingsDep,
    payload: RefreshRequest | None = None,
) -> TokenResponse:
    """Rotate the refresh token. Sessions not refreshed within the idle timeout expire.

    Send the token in the body, or send no body and the `X-Requested-With` header to use the
    cookie set by a browser login. The new token is returned the same way.
    """
    use_cookie = payload is None
    token = payload.refresh_token if payload else _cookie_token(request, settings)
    tokens = await auth.refresh(token)
    return _token_response(tokens, response, settings, use_cookie=use_cookie)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, responses=UNAUTHORIZED)
async def logout(
    principal: CurrentPrincipal, auth: AuthServiceDep, settings: SettingsDep
) -> Response:
    """Revoke the current session; its access and refresh tokens stop working immediately."""
    await auth.logout(principal)
    return _signed_out(settings)


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT, responses=UNAUTHORIZED)
async def logout_all(
    principal: CurrentPrincipal, auth: AuthServiceDep, settings: SettingsDep
) -> Response:
    """Revoke every active session of the current user, on all devices."""
    await auth.logout_all(principal)
    return _signed_out(settings)


@router.get("/session", response_model=SessionResponse, responses=UNAUTHORIZED)
async def read_session(principal: CurrentPrincipal, auth: AuthServiceDep) -> SessionResponse:
    """Return the current session's timeline. Reading it does not extend the session."""
    return SessionResponse.model_validate(await auth.session_times(principal))


@router.get("/me", response_model=CurrentUserResponse, responses=UNAUTHORIZED)
async def read_current_user(principal: CurrentPrincipal) -> CurrentUserResponse:
    """Return the authenticated user with their current role."""
    return CurrentUserResponse(
        id=principal.user_id,
        email=principal.email,
        full_name=principal.full_name,
        role=principal.role,
    )
