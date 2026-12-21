"""Refresh tokens for browsers travel only in an HttpOnly cookie."""

from datetime import datetime, timedelta

from httpx import AsyncClient, Response

from tests.conftest import ADMIN_EMAIL, ADMIN_PASSWORD
from tests.factories import LOGIN_URL, LOGOUT_URL, REFRESH_URL, bearer, login

SESSION_URL = "/api/v1/auth/session"
COOKIE_NAME = "erp_refresh"
BROWSER_HEADER = {"X-Requested-With": "erp-web"}


async def _browser_login(client: AsyncClient) -> Response:
    response = await client.post(
        LOGIN_URL, json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD, "use_cookie": True}
    )
    assert response.status_code == 200
    return response


def _cookie(response: Response) -> str:
    """The raw value; the test client drops Secure cookies because it speaks plain HTTP."""
    header = response.headers["set-cookie"]
    assert header.startswith(f"{COOKIE_NAME}=")
    return str(header.split(";")[0].removeprefix(f"{COOKIE_NAME}="))


async def _browser_refresh(
    client: AsyncClient, token: str, headers: dict[str, str] | None = None
) -> Response:
    return await client.post(
        REFRESH_URL,
        headers={
            "Cookie": f"{COOKIE_NAME}={token}",
            **(BROWSER_HEADER if headers is None else headers),
        },
    )


async def test_login_hides_the_refresh_token_from_scripts(client: AsyncClient) -> None:
    response = await _browser_login(client)

    assert response.json()["refresh_token"] is None
    assert _cookie(response) not in response.text
    attributes = {part.strip().lower() for part in response.headers["set-cookie"].split(";")[1:]}
    assert {"httponly", "secure", "samesite=strict", "path=/api/v1/auth"} <= attributes


async def test_refresh_rotates_the_cookie(client: AsyncClient) -> None:
    first = _cookie(await _browser_login(client))

    response = await _browser_refresh(client, first)

    assert response.status_code == 200
    assert response.json()["refresh_token"] is None
    assert _cookie(response) != first
    # The rotated-out cookie is refused, as for any other client.
    assert (await _browser_refresh(client, first)).status_code == 409


async def test_cookie_refresh_requires_the_custom_header(client: AsyncClient) -> None:
    token = _cookie(await _browser_login(client))

    assert (await _browser_refresh(client, token, headers={})).status_code == 401
    # The refused request did not consume the token.
    assert (await _browser_refresh(client, token)).status_code == 200


async def test_refresh_without_any_token_is_refused(client: AsyncClient) -> None:
    assert (await client.post(REFRESH_URL, headers=BROWSER_HEADER)).status_code == 401


async def test_logout_clears_the_cookie_and_revokes_the_session(client: AsyncClient) -> None:
    signed_in = await _browser_login(client)

    response = await client.post(LOGOUT_URL, headers=bearer(signed_in.json()["access_token"]))

    assert response.status_code == 204
    assert _cookie(response) == '""'
    assert "max-age=0" in response.headers["set-cookie"].lower()
    assert (await _browser_refresh(client, _cookie(signed_in))).status_code == 401


async def test_token_clients_receive_no_cookie(client: AsyncClient) -> None:
    response = await client.post(LOGIN_URL, json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})

    assert response.json()["refresh_token"]
    assert "set-cookie" not in response.headers


async def test_session_status_reports_the_idle_deadline_without_extending_it(
    client: AsyncClient,
) -> None:
    headers = bearer((await login(client, ADMIN_EMAIL, ADMIN_PASSWORD))["access_token"])

    first = (await client.get(SESSION_URL, headers=headers)).json()
    second = (await client.get(SESSION_URL, headers=headers)).json()

    assert first == second
    idle = datetime.fromisoformat(first["expires_at"]) - datetime.fromisoformat(first["started_at"])
    assert abs(idle - timedelta(minutes=10)) < timedelta(seconds=5)
    assert (await client.get(SESSION_URL)).status_code == 401
