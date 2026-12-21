from typing import Any

from fastapi import status

type Responses = dict[int | str, dict[str, Any]]

UNAUTHORIZED: Responses = {
    status.HTTP_401_UNAUTHORIZED: {"description": "Invalid credentials or token"}
}
ADMIN_ONLY: Responses = {
    **UNAUTHORIZED,
    status.HTTP_403_FORBIDDEN: {"description": "The caller is not an admin"},
}
NOT_FOUND: Responses = {status.HTTP_404_NOT_FOUND: {"description": "User not found"}}
