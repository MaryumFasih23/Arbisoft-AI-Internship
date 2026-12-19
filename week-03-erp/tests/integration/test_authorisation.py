from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.permissions import require_roles
from app.models import RoleName
from app.repositories.sessions import Principal
from tests.factories import bearer, create_account, login

ADMIN_ONLY = "/_probe/admin-only"
EMPLOYEES = "/_probe/employees"


@pytest.fixture
def app_with_protected_routes(app: FastAPI) -> FastAPI:
    @app.get(ADMIN_ONLY)
    async def admin_only(
        principal: Annotated[Principal, Depends(require_roles(RoleName.ADMIN))],
    ) -> dict[str, str]:
        return {"role": principal.role}

    @app.get(EMPLOYEES)
    async def employees(
        principal: Annotated[Principal, Depends(require_roles(RoleName.ADMIN, RoleName.STAFF))],
    ) -> dict[str, str]:
        return {"role": principal.role}

    return app


@pytest.mark.usefixtures("app_with_protected_routes")
@pytest.mark.parametrize(
    ("role", "path", "expected_status"),
    [
        (RoleName.ADMIN, ADMIN_ONLY, 200),
        (RoleName.STAFF, ADMIN_ONLY, 403),
        (RoleName.CUSTOMER, ADMIN_ONLY, 403),
        (RoleName.ADMIN, EMPLOYEES, 200),
        (RoleName.STAFF, EMPLOYEES, 200),
        (RoleName.CUSTOMER, EMPLOYEES, 403),
    ],
)
async def test_require_roles_enforces_allowed_roles(
    app: FastAPI,
    client: AsyncClient,
    db_session: AsyncSession,
    role: RoleName,
    path: str,
    expected_status: int,
) -> None:
    user = await create_account(db_session, app.state.password_hasher, role=role)
    tokens = await login(client, user.email)

    response = await client.get(path, headers=bearer(tokens["access_token"]))

    assert response.status_code == expected_status
    if expected_status == 403:
        assert response.json()["error"]["code"] == "permission_denied"


@pytest.mark.usefixtures("app_with_protected_routes")
async def test_protected_route_requires_authentication(client: AsyncClient) -> None:
    response = await client.get(ADMIN_ONLY)

    assert response.status_code == 401


def test_require_roles_needs_at_least_one_role() -> None:
    with pytest.raises(ValueError, match="at least one role"):
        require_roles()
