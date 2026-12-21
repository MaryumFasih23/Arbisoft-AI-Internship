import uuid
from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, model_validator

from app.models import RoleName
from app.models.user import FULL_NAME_MAX_LENGTH
from app.schemas.auth import PASSWORD_MAX_LENGTH, NormalisedEmail
from app.schemas.common import PageParams

PASSWORD_MIN_LENGTH = 12
_NO_CONTROL_CHARACTERS = r"^[^\x00-\x1f\x7f]*$"

FullName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=FULL_NAME_MAX_LENGTH,
        pattern=_NO_CONTROL_CHARACTERS,
    ),
]


class UserListParams(PageParams):
    role: RoleName | None = None
    is_active: bool | None = None
    search: str | None = Field(
        default=None,
        min_length=2,
        max_length=100,
        pattern=_NO_CONTROL_CHARACTERS,
        description="Case-insensitive match on part of the email or full name",
    )


class UserCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: NormalisedEmail
    full_name: FullName
    password: str = Field(
        min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH, repr=False
    )
    role: RoleName


class UserUpdateRequest(BaseModel):
    """Partial update: omitted fields keep their value. Role and status have own endpoints."""

    model_config = ConfigDict(extra="forbid")

    email: NormalisedEmail | None = None
    full_name: FullName | None = None

    @model_validator(mode="after")
    def _require_a_change(self) -> Self:
        changes = self.changes()
        if not changes:
            raise ValueError("provide at least one field to update")
        if None in changes.values():
            raise ValueError("fields cannot be null")
        return self

    def changes(self) -> dict[str, object]:
        return self.model_dump(exclude_unset=True)


class RoleChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: RoleName


class StatusChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: StrictBool


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    role: RoleName
    is_active: bool
    is_primary_admin: bool
    last_login_at: datetime | None
    created_at: datetime
    updated_at: datetime


class RoleHistoryResponse(BaseModel):
    """One period during which the user held `role`."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: uuid.UUID
    role: RoleName
    previous_role: RoleName | None
    assigned_by_id: uuid.UUID | None = Field(description="Null when assigned by the system")
    assigned_by_email: str | None
    assigned_at: datetime = Field(description="When the role was assigned and became active")
    deactivated_at: datetime | None = Field(description="Null while the role is active")
