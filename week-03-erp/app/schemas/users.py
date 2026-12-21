import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.models import RoleName
from app.models.user import FULL_NAME_MAX_LENGTH
from app.schemas.auth import PASSWORD_MAX_LENGTH, NormalisedEmail

PASSWORD_MIN_LENGTH = 12

FullName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=FULL_NAME_MAX_LENGTH,
        pattern=r"^[^\x00-\x1f\x7f]*$",  # no control characters
    ),
]


class UserCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: NormalisedEmail
    full_name: FullName
    password: str = Field(
        min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH, repr=False
    )
    role: RoleName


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
