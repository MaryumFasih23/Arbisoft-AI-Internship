import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api.deps import UserServiceDep
from app.api.openapi import ADMIN_ONLY, NOT_FOUND, Responses
from app.api.permissions import AdminPrincipal, require_admin
from app.models import RoleName
from app.repositories.user_management import UserFilters
from app.schemas.common import Page, PageDep
from app.schemas.users import (
    RoleChangeRequest,
    RoleHistoryResponse,
    StatusChangeRequest,
    UserCreateRequest,
    UserResponse,
    UserUpdateRequest,
)

# The router-level dependency protects every route here, including ones added later.
router = APIRouter(
    prefix="/users", tags=["users"], dependencies=[require_admin], responses=ADMIN_ONLY
)

_EMAIL_TAKEN: Responses = {status.HTTP_409_CONFLICT: {"description": "Email already registered"}}


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses={**_EMAIL_TAKEN},
)
async def create_user(
    payload: UserCreateRequest,
    request: Request,
    response: Response,
    admin: AdminPrincipal,
    users: UserServiceDep,
) -> UserResponse:
    """Create an account that can log in immediately with the given password."""
    user = await users.create(
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
        role=payload.role,
        actor=admin,
    )
    response.headers["Location"] = request.app.url_path_for("read_user", user_id=str(user.id))
    return UserResponse.model_validate(user)


@router.get("", response_model=Page[UserResponse])
async def list_users(
    page: PageDep,
    users: UserServiceDep,
    role: RoleName | None = None,
    is_active: bool | None = None,
    search: Annotated[
        str | None,
        Query(
            min_length=2,
            max_length=100,
            pattern=r"^[^\x00-\x1f\x7f]*$",
            description="Case-insensitive match on part of the email or full name",
        ),
    ] = None,
) -> Page[UserResponse]:
    """List users, newest first."""
    filters = UserFilters(role=role, is_active=is_active, search=search)
    records, total = await users.search(filters, limit=page.limit, offset=page.offset)
    return Page(
        items=[UserResponse.model_validate(record) for record in records],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.get("/{user_id}", response_model=UserResponse, responses={**NOT_FOUND})
async def read_user(user_id: uuid.UUID, users: UserServiceDep) -> UserResponse:
    return UserResponse.model_validate(await users.get(user_id))


@router.patch("/{user_id}", response_model=UserResponse, responses={**NOT_FOUND, **_EMAIL_TAKEN})
async def update_user(
    user_id: uuid.UUID, payload: UserUpdateRequest, admin: AdminPrincipal, users: UserServiceDep
) -> UserResponse:
    user = await users.update_profile(user_id, payload.changes(), actor=admin)
    return UserResponse.model_validate(user)


@router.put("/{user_id}/role", response_model=UserResponse, responses={**NOT_FOUND})
async def change_user_role(
    user_id: uuid.UUID, payload: RoleChangeRequest, admin: AdminPrincipal, users: UserServiceDep
) -> UserResponse:
    """Assign a role. The user's sessions are revoked, so they must log in again."""
    return UserResponse.model_validate(await users.change_role(user_id, payload.role, actor=admin))


@router.put("/{user_id}/status", response_model=UserResponse, responses={**NOT_FOUND})
async def change_user_status(
    user_id: uuid.UUID, payload: StatusChangeRequest, admin: AdminPrincipal, users: UserServiceDep
) -> UserResponse:
    """Activate or deactivate an account. Deactivation revokes the user's sessions."""
    user = await users.set_active(user_id, payload.is_active, actor=admin)
    return UserResponse.model_validate(user)


@router.get(
    "/{user_id}/role-history",
    response_model=Page[RoleHistoryResponse],
    responses={**NOT_FOUND},
)
async def read_role_history(
    user_id: uuid.UUID, page: PageDep, users: UserServiceDep
) -> Page[RoleHistoryResponse]:
    """Every role the user has held, newest first."""
    records, total = await users.role_history(user_id, limit=page.limit, offset=page.offset)
    return Page(
        items=[RoleHistoryResponse.model_validate(record) for record in records],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )
