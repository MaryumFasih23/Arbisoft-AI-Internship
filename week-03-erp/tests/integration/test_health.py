from httpx import ASGITransport, AsyncClient

from app.main import create_app
from tests.conftest import SettingsFactory


async def test_liveness_returns_ok(client: AsyncClient) -> None:
    response = await client.get("/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": None}


async def test_readiness_reports_database_ok(client: AsyncClient) -> None:
    response = await client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


async def test_readiness_returns_503_when_database_unreachable(
    make_settings: SettingsFactory,
) -> None:
    settings = make_settings(
        database_url="postgresql+asyncpg://nobody:nothing@127.0.0.1:1/missing",
        db_connect_timeout_seconds=1,
        db_readiness_timeout_seconds=1,
        admin_bootstrap_enabled=False,
    )
    app = create_app(settings)

    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        response = await client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unreachable"}
