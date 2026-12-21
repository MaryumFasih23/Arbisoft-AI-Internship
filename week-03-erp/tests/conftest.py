import os
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.db.session import create_engine, create_session_factory
from app.main import create_app
from tests.factories import bearer, login

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5432/erp_test"
)
ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "Admin-Password-123!"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
# Roles are reference data seeded by the migration, so they survive between tests.
_MUTABLE_TABLES = (
    "login_throttles, cleanup_runs, customer_logins, attendance, role_assignments, "
    "auth_sessions, users"
)

SettingsFactory = Callable[..., Settings]


def alembic_config() -> Config:
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    config.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)
    config.attributes["configure_logger"] = False
    return config


@pytest.fixture(scope="session")
def make_settings() -> SettingsFactory:
    def factory(**overrides: Any) -> Settings:
        values: dict[str, Any] = {
            "environment": "test",
            "database_url": TEST_DATABASE_URL,
            "access_log_enabled": False,
            "log_level": "WARNING",
            "jwt_secret_key": "test-secret-key-that-is-long-enough-for-hs256",
            "admin_email": ADMIN_EMAIL,
            "admin_password": ADMIN_PASSWORD,
            # Minimum Argon2 cost keeps the suite fast; production uses the defaults.
            "password_hash_time_cost": 1,
            "password_hash_memory_cost_kib": 1024,
            "password_hash_parallelism": 1,
        }
        values.update(overrides)
        return Settings(_env_file=None, **values)

    return factory


@pytest.fixture(scope="session")
def settings(make_settings: SettingsFactory) -> Settings:
    return make_settings()


@pytest.fixture(scope="session")
def migrated_database() -> None:
    """Build the schema through the real migrations so they are exercised by every run."""
    config = alembic_config()
    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.fixture(scope="session")
async def db_engine(migrated_database: None, settings: Settings) -> AsyncIterator[AsyncEngine]:
    engine = create_engine(settings)
    yield engine
    await engine.dispose()


@pytest.fixture(scope="session")
def session_factory(db_engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return create_session_factory(db_engine)


@pytest.fixture
async def clean_database(db_engine: AsyncEngine) -> AsyncIterator[None]:
    yield
    async with db_engine.begin() as connection:
        await connection.execute(text(f"TRUNCATE {_MUTABLE_TABLES} RESTART IDENTITY CASCADE"))


@pytest.fixture
async def db_session(
    session_factory: async_sessionmaker[AsyncSession], clean_database: None
) -> AsyncIterator[AsyncSession]:
    async with session_factory() as session:
        yield session


@asynccontextmanager
async def running_app(settings: Settings) -> AsyncIterator[FastAPI]:
    application = create_app(settings)
    async with application.router.lifespan_context(application):
        yield application


@asynccontextmanager
async def http_client(application: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=application, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.fixture
async def app(
    settings: Settings, migrated_database: None, clean_database: None
) -> AsyncIterator[FastAPI]:
    async with running_app(settings) as application:
        yield application


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with http_client(app) as test_client:
        yield test_client


@pytest.fixture
async def admin_headers(client: AsyncClient) -> dict[str, str]:
    """Authorization header of the bootstrapped primary admin."""
    return bearer((await login(client, ADMIN_EMAIL, ADMIN_PASSWORD))["access_token"])
