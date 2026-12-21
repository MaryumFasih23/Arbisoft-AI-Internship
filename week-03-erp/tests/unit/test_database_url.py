import ssl

import pytest

from app.db.url import connection_options

NEON_QUERY = "channel_binding=require&sslmode=require"


def test_plain_url_is_kept() -> None:
    url, connect_args = connection_options("postgresql+asyncpg://user:p%40ss@localhost:5433/erp")

    assert url.render_as_string(hide_password=False) == (
        "postgresql+asyncpg://user:p%40ss@localhost:5433/erp"
    )
    assert connect_args == {}


@pytest.mark.parametrize("host", ["ep-a-b-1", "ep-a-b-1-pooler"])
def test_neon_url_uses_the_direct_host_and_verifies_the_server(host: str) -> None:
    url, connect_args = connection_options(
        f"postgresql://user:secret@{host}.us-east-2.aws.neon.tech/neondb?{NEON_QUERY}"
    )

    assert url.render_as_string(hide_password=False) == (
        "postgresql+asyncpg://user:secret@ep-a-b-1.us-east-2.aws.neon.tech/neondb"
    )
    context = connect_args["ssl"]
    assert context.check_hostname
    assert context.verify_mode is ssl.CERT_REQUIRED


def test_other_hosts_keep_their_name() -> None:
    url, connect_args = connection_options("postgres://u:p@db-pooler.example.com/x?sslmode=disable")

    assert url.host == "db-pooler.example.com"
    assert connect_args == {"ssl": "disable"}
