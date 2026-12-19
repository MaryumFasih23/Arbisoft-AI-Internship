from datetime import UTC, datetime
from ipaddress import IPv4Address, IPv6Address, ip_address
from typing import Any

from fastapi import APIRouter, Request, Response, status

from app.api.deps import AuthServiceDep, CurrentPrincipal
from app.models.auth_session import USER_AGENT_MAX_LENGTH
from app.schemas.auth import CurrentUserResponse, LoginRequest, RefreshRequest, TokenResponse
from app.services.auth import ClientInfo, TokenPair

router = APIRouter(prefix="/auth", tags=["auth"])

_UNAUTHORIZED: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Invalid credentials or token"}
}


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


def _token_response(tokens: TokenPair) -> TokenResponse:
    now = datetime.now(UTC)
    return TokenResponse(
        access_token=tokens.access_token,
        refresh_token=tokens.refresh_token,
        expires_in=max(int((tokens.access_expires_at - now).total_seconds()), 0),
        refresh_expires_in=max(int((tokens.refresh_expires_at - now).total_seconds()), 0),
    )


@router.post("/login", response_model=TokenResponse, responses=_UNAUTHORIZED)
async def login(payload: LoginRequest, request: Request, auth: AuthServiceDep) -> TokenResponse:
    """Exchange email and password for an access token and a refresh token."""
    tokens = await auth.login(payload.email, payload.password, _client_info(request))
    return _token_response(tokens)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    responses={
        **_UNAUTHORIZED,
        status.HTTP_409_CONFLICT: {
            "description": "Token was just rotated by a concurrent request; use the newest token"
        },
    },
)
async def refresh(payload: RefreshRequest, auth: AuthServiceDep) -> TokenResponse:
    """Rotate the refresh token. Sessions not refreshed within the idle timeout expire."""
    return _token_response(await auth.refresh(payload.refresh_token))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, responses=_UNAUTHORIZED)
async def logout(principal: CurrentPrincipal, auth: AuthServiceDep) -> Response:
    """Revoke the current session; its access and refresh tokens stop working immediately."""
    await auth.logout(principal)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT, responses=_UNAUTHORIZED)
async def logout_all(principal: CurrentPrincipal, auth: AuthServiceDep) -> Response:
    """Revoke every active session of the current user, on all devices."""
    await auth.logout_all(principal)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=CurrentUserResponse, responses=_UNAUTHORIZED)
async def read_current_user(principal: CurrentPrincipal) -> CurrentUserResponse:
    """Return the authenticated user with their current role."""
    return CurrentUserResponse(
        id=principal.user_id,
        email=principal.email,
        full_name=principal.full_name,
        role=principal.role,
    )
