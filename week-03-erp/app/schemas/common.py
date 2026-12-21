from datetime import date
from typing import Annotated, Self

from fastapi import Query
from pydantic import BaseModel, ConfigDict, Field, model_validator

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
MAX_OFFSET = 100_000
EARLIEST_DATE = date(2000, 1, 1)
NO_CONTROL_CHARACTERS = r"^[^\x00-\x1f\x7f]*$"

UserSearch = Annotated[
    str | None,
    Field(
        min_length=2,
        max_length=100,
        pattern=NO_CONTROL_CHARACTERS,
        description="Case-insensitive match on part of the email or full name",
    ),
]


class Page[Item](BaseModel):
    items: list[Item]
    total: int
    limit: int
    offset: int


class PageParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)
    offset: int = Field(default=0, ge=0, le=MAX_OFFSET)


class DateRangeParams(BaseModel):
    """Inclusive range of calendar days in the business time zone."""

    model_config = ConfigDict(extra="forbid")

    date_from: date | None = Field(default=None, ge=EARLIEST_DATE)
    date_to: date | None = Field(default=None, ge=EARLIEST_DATE)

    @model_validator(mode="after")
    def _require_ordered_dates(self) -> Self:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("date_from must not be after date_to")
        return self


PageQuery = Annotated[PageParams, Query()]
