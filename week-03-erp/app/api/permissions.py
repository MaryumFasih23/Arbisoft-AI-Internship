from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends

from app.api.deps import CurrentPrincipal
from app.core.exceptions import PermissionDeniedError
from app.models import RoleName
from app.repositories.sessions import Principal


def require_roles(*allowed: RoleName) -> Callable[[Principal], Awaitable[Principal]]:
    """Build a dependency that admits only callers holding one of `allowed` roles.

    The role comes from the database on every request (see AuthService.authenticate),
    so a demoted user loses access on their very next request.

    Usage: ``principal: Annotated[Principal, Depends(require_roles(RoleName.ADMIN))]``
    """
    if not allowed:
        raise ValueError("require_roles needs at least one role")
    allowed_roles = frozenset(allowed)

    async def dependency(principal: CurrentPrincipal) -> Principal:
        if principal.role not in allowed_roles:
            raise PermissionDeniedError
        return principal

    return dependency


require_admin = Depends(require_roles(RoleName.ADMIN))
AdminPrincipal = Annotated[Principal, require_admin]
