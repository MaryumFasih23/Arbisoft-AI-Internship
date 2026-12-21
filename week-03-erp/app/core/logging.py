import json
import logging
import re
import sys
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any, Final

from app.core.config import LogLevel

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)

# Attributes every LogRecord carries; anything else was passed through `extra=` by the caller.
_RESERVED_ATTRS: Final = frozenset(
    logging.LogRecord("", 0, "", 0, "", None, None).__dict__.keys() | {"message", "asctime"}
)
# Defence in depth: even if a caller passes one of these keys, its value never reaches the logs.
_SENSITIVE_KEYS: Final = frozenset(
    {"password", "token", "access_token", "refresh_token", "authorization", "secret", "cookie"}
)
_REDACTED: Final = "[REDACTED]"
# PostgreSQL quotes rejected values, sometimes the whole row, in the detail line of an error.
_DATABASE_DETAIL: Final = re.compile(r"^DETAIL: .*$", re.MULTILINE)


class JsonFormatter(logging.Formatter):
    """Emits one JSON object per line so logs can be ingested by any aggregator."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        request_id = request_id_var.get()
        if request_id is not None:
            payload["request_id"] = request_id
        for key, value in record.__dict__.items():
            if key not in _RESERVED_ATTRS and not key.startswith("_"):
                payload[key] = _REDACTED if key.lower() in _SENSITIVE_KEYS else value
        if record.exc_info:
            exception = self.formatException(record.exc_info)
            payload["exception"] = _DATABASE_DETAIL.sub(f"DETAIL: {_REDACTED}", exception)
        return json.dumps(payload, default=str)


def configure_logging(level: LogLevel) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())

    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level.value)

    # Route server logs through the same JSON handler; our middleware writes the access log.
    for name in ("uvicorn", "uvicorn.error"):
        server_logger = logging.getLogger(name)
        server_logger.handlers.clear()
        server_logger.propagate = True
    logging.getLogger("uvicorn.access").disabled = True
