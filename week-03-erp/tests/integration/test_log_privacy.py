import logging

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import JsonFormatter


async def test_database_errors_are_logged_without_the_row(db_session: AsyncSession) -> None:
    """PostgreSQL and SQLAlchemy both quote the rejected values, password hash included."""
    with pytest.raises(IntegrityError) as failure:
        await db_session.execute(
            text(
                "INSERT INTO users (id, email, password_hash, full_name, role_id) "
                "VALUES (gen_random_uuid(), :email, :password_hash, 'Name', 1)"
            ),
            {"email": "UPPER@example.com", "password_hash": "the-password-hash"},
        )
    error = failure.value
    record = logging.LogRecord(
        "app", logging.ERROR, __file__, 1, "failed", None, (type(error), error, error.__traceback__)
    )

    logged = JsonFormatter().format(record)

    assert "CheckViolation" in logged
    assert "the-password-hash" not in logged
    assert "UPPER@example.com" not in logged
