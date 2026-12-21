import pytest
from pydantic import ValidationError

from tests.conftest import SettingsFactory


def test_rejects_other_database_drivers(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError, match="must start with"):
        make_settings(database_url="postgresql+psycopg2://user:pass@localhost/db")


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


def test_rejects_access_token_outliving_session_idle_timeout(
    make_settings: SettingsFactory,
) -> None:
    with pytest.raises(ValidationError, match="ACCESS_TOKEN_TTL_SECONDS"):
        make_settings(access_token_ttl_seconds=900, session_idle_timeout_seconds=600)


def test_rejects_short_jwt_secret(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError):
        make_settings(jwt_secret_key="too-short")


def test_rejects_weak_admin_password(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError):
        make_settings(admin_password="short")


def test_normalises_admin_email(make_settings: SettingsFactory) -> None:
    assert make_settings(admin_email="  Admin@Example.COM ").admin_email == "admin@example.com"


def test_secrets_are_masked_in_repr(make_settings: SettingsFactory) -> None:
    settings = make_settings()

    assert settings.jwt_secret_key.get_secret_value() not in repr(settings)
    assert settings.admin_password.get_secret_value() not in repr(settings)


def test_rejects_unknown_business_timezone(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError, match="BUSINESS_TIMEZONE"):
        make_settings(business_timezone="Mars/Olympus")


def test_rejects_attendance_threshold_no_session_can_reach(
    make_settings: SettingsFactory,
) -> None:
    with pytest.raises(ValidationError, match="ATTENDANCE_THRESHOLD_SECONDS"):
        make_settings(attendance_threshold_seconds=3600, session_absolute_lifetime_seconds=3600)


def test_production_requires_secure_refresh_cookies(make_settings: SettingsFactory) -> None:
    with pytest.raises(ValidationError, match="REFRESH_COOKIE_SECURE"):
        make_settings(environment="production", refresh_cookie_secure=False)
