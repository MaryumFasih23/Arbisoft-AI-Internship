import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api.deps import UserServiceDep
from app.api.openapi import ADMIN_ONLY, NOT_FOUND, Responses
from app.api.permissions import AdminPrincipal, require_admin
from app.models import RoleName
from app.repositories.user_management import UserFilters
from app.schemas.common import Page, PageDep
from app.schemas.users import UserCreateRequest, UserResponse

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
