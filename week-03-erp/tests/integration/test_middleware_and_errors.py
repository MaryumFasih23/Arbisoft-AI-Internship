import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from pydantic import BaseModel


class _Payload(BaseModel):
    password: str
    age: int


@pytest.fixture
def app_with_probe_routes(app: FastAPI) -> FastAPI:
    @app.post("/_probe/validate")
    async def validate(payload: _Payload) -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/_probe/crash")
    async def crash() -> None:
        raise RuntimeError("secret internal detail")

    return app


async def test_response_carries_generated_request_id_and_security_headers(
    client: AsyncClient,
) -> None:
    response = await client.get("/health/live")

    assert len(response.headers["X-Request-ID"]) == 32
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Cache-Control"] == "no-store"


async def test_valid_client_request_id_is_propagated(client: AsyncClient) -> None:
    response = await client.get("/health/live", headers={"X-Request-ID": "trace-123"})

    assert response.headers["X-Request-ID"] == "trace-123"


async def test_malicious_client_request_id_is_replaced(client: AsyncClient) -> None:
    response = await client.get("/health/live", headers={"X-Request-ID": "bad\nvalue" * 20})

    assert response.headers["X-Request-ID"] != "bad\nvalue" * 20
    assert len(response.headers["X-Request-ID"]) == 32


async def test_unknown_route_uses_error_envelope(client: AsyncClient) -> None:
    response = await client.get("/does-not-exist")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "http_error"
    assert response.json()["error"]["request_id"] == response.headers["X-Request-ID"]


@pytest.mark.usefixtures("app_with_probe_routes")
async def test_validation_error_never_echoes_submitted_values(client: AsyncClient) -> None:
    response = await client.post(
        "/_probe/validate", json={"password": "hunter2-secret", "age": "not-a-number"}
    )

    assert response.status_code == 422
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    assert "hunter2-secret" not in response.text
    assert body["details"][0]["loc"] == ["body", "age"]


@pytest.mark.usefixtures("app_with_probe_routes")
async def test_unexpected_error_returns_sanitised_500(client: AsyncClient) -> None:
    response = await client.get("/_probe/crash")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret internal detail" not in response.text
    assert "Traceback" not in response.text
