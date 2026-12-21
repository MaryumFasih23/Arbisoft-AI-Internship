from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings
from app.db.url import connection_options


def create_engine(settings: Settings) -> AsyncEngine:
    """Build the process-wide connection pool.

    Server-side timeouts protect the database from runaway queries and from connections
    left idle inside an open transaction, which would otherwise hold locks indefinitely.
    """
    url, connect_args = connection_options(str(settings.database_url))
    return create_async_engine(
        url,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_timeout=settings.db_pool_timeout_seconds,
        pool_recycle=settings.db_pool_recycle_seconds,
        pool_pre_ping=True,
        # Statement parameters include password hashes and emails; keep them out of error logs.
        hide_parameters=True,
        connect_args={
            **connect_args,
            "timeout": settings.db_connect_timeout_seconds,
            "server_settings": {
                "application_name": "arbisoft-erp-api",
                "timezone": "UTC",
                "statement_timeout": str(settings.db_statement_timeout_ms),
                "idle_in_transaction_session_timeout": str(settings.db_statement_timeout_ms * 2),
            },
        },
    )


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    # expire_on_commit=False lets services return loaded objects after commit
    # without triggering implicit (and, under asyncio, illegal) lazy refreshes.
    return async_sessionmaker(engine, expire_on_commit=False, autoflush=False)
