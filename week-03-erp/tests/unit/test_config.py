import pytest
from pydantic import ValidationError

from tests.conftest import SettingsFactory


def test_rejects_non_async_database_driver(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError, match="postgresql\\+asyncpg"):
        make_settings(database_url="postgresql://user:pass@localhost/db")


def test_splits_comma_separated_cors_origins(make_settings: SettingsFactory) -> None:
    settings = make_settings(cors_allowed_origins="http://a.test, http://b.test,")

    assert settings.cors_allowed_origins == ["http://a.test", "http://b.test"]


def test_rejects_invalid_pool_size(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError):
        make_settings(db_pool_size=0)


def test_settings_are_immutable(make_settings: SettingsFactory) -> None:
    settings = make_settings()

    with pytest.raises(ValidationError):
        settings.db_pool_size = 99  # type: ignore[misc]
