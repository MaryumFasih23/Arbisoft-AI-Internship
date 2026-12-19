import json
import logging

from app.core.logging import JsonFormatter, request_id_var


def _format(record_extra: dict[str, object]) -> dict[str, object]:
    record = logging.LogRecord("test", logging.INFO, __file__, 1, "hello %s", ("world",), None)
    for key, value in record_extra.items():
        setattr(record, key, value)
    return json.loads(JsonFormatter().format(record))  # type: ignore[no-any-return]


def test_formats_record_as_json_with_extras() -> None:
    payload = _format({"user_id": "abc"})

    assert payload["message"] == "hello world"
    assert payload["level"] == "INFO"
    assert payload["user_id"] == "abc"


def test_redacts_sensitive_extra_fields() -> None:
    payload = _format({"password": "p@ss", "refresh_token": "tok"})

    assert payload["password"] == "[REDACTED]"
    assert payload["refresh_token"] == "[REDACTED]"


def test_includes_request_id_from_context() -> None:
    token = request_id_var.set("req-1")
    try:
        payload = _format({})
    finally:
        request_id_var.reset(token)

    assert payload["request_id"] == "req-1"
