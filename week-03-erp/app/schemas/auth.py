import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.core.tokens import MAX_TOKEN_LENGTH
from app.models import RoleName

# Upper bound protects the server from hashing arbitrarily large inputs (DoS).
PASSWORD_MAX_LENGTH = 128

NormalisedEmail = Annotated[EmailStr, StringConstraints(strip_whitespace=True, to_lower=True)]


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: NormalisedEmail
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH, repr=False)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105  # OAuth2 scheme name
    expires_in: int = Field(description="Seconds until the access token expires")
    refresh_expires_in: int = Field(
        description="Seconds until the session expires unless the token is refreshed"
    )


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(min_length=1, max_length=MAX_TOKEN_LENGTH, repr=False)


class CurrentUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: RoleName
