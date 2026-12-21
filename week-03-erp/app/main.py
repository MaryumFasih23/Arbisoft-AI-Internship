from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.api.routes.auth import CSRF_HEADER
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import REQUEST_ID_HEADER, RequestContextMiddleware
from app.core.passwords import PasswordHasher
from app.core.tokens import TokenCodec
from app.db.session import create_engine, create_session_factory
from app.services.admin_bootstrap import ensure_admin_account


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    engine = create_engine(settings)
    session_factory = create_session_factory(engine)
    password_hasher = PasswordHasher(settings)
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.password_hasher = password_hasher
    app.state.token_codec = TokenCodec(settings)
    try:
        if settings.admin_bootstrap_enabled:
            await ensure_admin_account(session_factory, settings, password_hasher)
        yield
    finally:
        # Close pooled connections so shutdown never leaves sockets open on the server.
        await engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings

    if settings.cors_allowed_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_allowed_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Authorization", "Content-Type", REQUEST_ID_HEADER, CSRF_HEADER],
            expose_headers=[REQUEST_ID_HEADER],
        )
    app.add_middleware(RequestContextMiddleware, access_log_enabled=settings.access_log_enabled)

    register_exception_handlers(app)
    app.include_router(api_router)
    return app
