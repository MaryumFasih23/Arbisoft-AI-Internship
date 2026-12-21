import ssl
from typing import Any, Final

from sqlalchemy import URL, make_url

_ENCRYPTED_MODES: Final = frozenset({"require", "verify-ca", "verify-full"})
_NEON_DOMAIN: Final = ".neon.tech"


def connection_options(database_url: str) -> tuple[URL, dict[str, Any]]:
    """Turn any PostgreSQL URL into a SQLAlchemy URL and connect arguments for asyncpg.

    Hosting providers publish URLs for libpq, whose `sslmode` and `channel_binding` parameters
    asyncpg does not take. Channel binding protects against an impostor server; verifying the
    server's certificate, which plain `sslmode=require` would skip, does so here.
    """
    url = make_url(database_url).set(drivername="postgresql+asyncpg")
    connect_args: dict[str, Any] = {}

    sslmode = url.query.get("sslmode")
    if sslmode in _ENCRYPTED_MODES:
        connect_args["ssl"] = ssl.create_default_context()
    elif sslmode is not None:
        connect_args["ssl"] = sslmode
    url = url.difference_update_query(["sslmode", "channel_binding"])

    # Neon's pooled address shares connections between transactions, which breaks the timeouts,
    # prepared statements and advisory lock used here. The application has its own pool.
    host = url.host or ""
    if host.endswith(_NEON_DOMAIN):
        endpoint, _, domain = host.partition(".")
        url = url.set(host=f"{endpoint.removesuffix('-pooler')}.{domain}")
    return url, connect_args
