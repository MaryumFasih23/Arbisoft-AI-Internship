from sqlalchemy import ColumnElement, or_

from app.models import User

_LIKE_ESCAPE = "\\"


def matches_user(term: str) -> ColumnElement[bool]:
    """Case-insensitive match on part of the email or name, served by the trigram index."""
    pattern = _contains_pattern(term)
    return or_(
        User.email.ilike(pattern, escape=_LIKE_ESCAPE),
        User.full_name.ilike(pattern, escape=_LIKE_ESCAPE),
    )


def _contains_pattern(term: str) -> str:
    """Match the term literally: % and _ typed by the caller are not wildcards."""
    for character in (_LIKE_ESCAPE, "%", "_"):
        term = term.replace(character, _LIKE_ESCAPE + character)
    return f"%{term}%"
