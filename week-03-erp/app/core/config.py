from datetime import time, timedelta
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Literal, Self
from zoneinfo import available_timezones

from pydantic import EmailStr, Field, PostgresDsn, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class LogLevel(StrEnum):
    DEBUG = "DEBUG"
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"


class Settings(BaseSettings):
    """Application configuration, validated once at startup so misconfiguration fails fast."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    app_name: str = "Arbisoft ERP API"
    environment: Environment = Environment.DEVELOPMENT
    log_level: LogLevel = LogLevel.INFO
    access_log_enabled: bool = True
    cors_allowed_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)

    database_url: PostgresDsn
    db_pool_size: int = Field(default=10, ge=1, le=100)
    db_max_overflow: int = Field(default=10, ge=0, le=100)
    db_pool_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    db_pool_recycle_seconds: int = Field(default=1800, ge=60)
    db_connect_timeout_seconds: float = Field(default=5.0, gt=0, le=60)
    db_statement_timeout_ms: int = Field(default=5000, ge=100, le=600_000)
    db_readiness_timeout_seconds: float = Field(default=2.0, gt=0, le=30)

    jwt_secret_key: SecretStr = Field(min_length=32)
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    jwt_issuer: str = "arbisoft-erp"
    jwt_audience: str = "arbisoft-erp-api"
    access_token_ttl_seconds: int = Field(default=300, ge=30, le=3600)
    # A session dies if it is not refreshed within this window (the 10-minute requirement).
    session_idle_timeout_seconds: int = Field(default=600, ge=60, le=86_400)
    # Hard cap on a session's lifetime regardless of refreshes; forces periodic re-login.
    session_absolute_lifetime_seconds: int = Field(default=43_200, ge=300, le=2_592_000)
    # Window in which presenting the just-rotated refresh token is treated as a benign
    # concurrent refresh (409) rather than token theft (session revoked).
    refresh_reuse_grace_seconds: int = Field(default=10, ge=0, le=60)

    # Browser clients receive the refresh token in an HttpOnly cookie. Browsers accept Secure
    # cookies on http://localhost; turn this off only to develop on another plain-HTTP host.
    refresh_cookie_name: str = Field(default="erp_refresh", pattern=r"^[A-Za-z0-9_-]+$")
    refresh_cookie_secure: bool = True

    max_failed_login_attempts: int = Field(default=5, ge=1, le=100)
    account_lockout_seconds: int = Field(default=900, ge=1, le=86_400)
    # Per client address, across all accounts. Generous because an office may share one address.
    login_throttle_max_failures: int = Field(default=50, ge=1, le=10_000)
    login_throttle_window_seconds: int = Field(default=900, ge=1, le=86_400)

    # Calendar days (attendance, statistics) follow this IANA time zone; timestamps stay in UTC.
    business_timezone: str = "UTC"
    # Continuous authenticated time after which a staff session earns attendance.
    attendance_threshold_seconds: int = Field(default=1800, ge=60, le=86_400)

    # Daily removal of inactive users, run by the separate cleanup process (app.jobs.cleanup).
    inactive_user_threshold_days: int = Field(default=7, ge=1, le=3650)
    # The same process deactivates staff who logged in on the previous business day but were
    # active for less than this in total that day.
    staff_min_daily_activity_minutes: int = Field(default=10, ge=1, le=1440)
    cleanup_time_utc: time = time(2, 0)
    cleanup_interval_hours: int = Field(default=24, ge=1, le=168)
    cleanup_batch_size: int = Field(default=500, ge=1, le=5000)
    cleanup_retry_seconds: int = Field(default=300, ge=1, le=3600)
    # The same process deletes sessions this many days after they expired.
    session_retention_days: int = Field(default=30, ge=1, le=3650)

    # Argon2id cost parameters (defaults follow the RFC 9106 low-memory profile).
    password_hash_time_cost: int = Field(default=3, ge=1, le=10)
    password_hash_memory_cost_kib: int = Field(default=65_536, ge=1024, le=1_048_576)
    password_hash_parallelism: int = Field(default=4, ge=1, le=16)
    # Bounds concurrent hashes so a login burst cannot exhaust memory (memory_cost each).
    password_hash_max_concurrency: int = Field(default=4, ge=1, le=64)

    admin_email: EmailStr
    admin_password: SecretStr = Field(min_length=12, max_length=128)
    admin_full_name: str = Field(default="System Administrator", min_length=1, max_length=100)
    admin_bootstrap_enabled: bool = True
    admin_bootstrap_max_attempts: int = Field(default=5, ge=1, le=20)

    @field_validator("database_url")
    @classmethod
    def _require_async_driver(cls, value: PostgresDsn) -> PostgresDsn:
        if value.scheme not in {"postgresql", "postgres", "postgresql+asyncpg"}:
            raise ValueError("DATABASE_URL must start with 'postgresql://' (asyncpg is the driver)")
        return value

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("admin_email")
    @classmethod
    def _normalise_admin_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("business_timezone")
    @classmethod
    def _require_known_timezone(cls, value: str) -> str:
        if value not in available_timezones():
            raise ValueError("BUSINESS_TIMEZONE must be an IANA time zone such as 'Asia/Karachi'")
        return value

    @field_validator("cleanup_time_utc")
    @classmethod
    def _require_plain_time(cls, value: time) -> time:
        if value.tzinfo is not None:
            raise ValueError("CLEANUP_TIME_UTC is always UTC; write it without an offset")
        return value

    @model_validator(mode="after")
    def _validate_durations(self) -> Self:
        if self.access_token_ttl_seconds > self.session_idle_timeout_seconds:
            raise ValueError(
                "ACCESS_TOKEN_TTL_SECONDS must not exceed SESSION_IDLE_TIMEOUT_SECONDS"
            )
        if self.session_idle_timeout_seconds > self.session_absolute_lifetime_seconds:
            raise ValueError(
                "SESSION_IDLE_TIMEOUT_SECONDS must not exceed SESSION_ABSOLUTE_LIFETIME_SECONDS"
            )
        if self.attendance_threshold_seconds >= self.session_absolute_lifetime_seconds:
            raise ValueError(
                "ATTENDANCE_THRESHOLD_SECONDS must be below SESSION_ABSOLUTE_LIFETIME_SECONDS"
            )
        # A session that can still be refreshed must always count as recent activity. The cleanup
        # relies on this to never race with a refresh.
        if self.session_idle_timeout_seconds >= self.inactive_user_threshold.total_seconds():
            raise ValueError(
                "SESSION_IDLE_TIMEOUT_SECONDS must be shorter than INACTIVE_USER_THRESHOLD_DAYS"
            )
        # The last refresh of a session counts as activity, so keep it as long as it can matter.
        if self.session_retention_days < self.inactive_user_threshold_days:
            raise ValueError(
                "SESSION_RETENTION_DAYS must not be below INACTIVE_USER_THRESHOLD_DAYS"
            )
        if self.is_production and not self.refresh_cookie_secure:
            raise ValueError("REFRESH_COOKIE_SECURE must stay enabled in production")
        return self

    @property
    def inactive_user_threshold(self) -> timedelta:
        return timedelta(days=self.inactive_user_threshold_days)

    @property
    def staff_min_daily_activity(self) -> timedelta:
        return timedelta(minutes=self.staff_min_daily_activity_minutes)

    @property
    def session_retention(self) -> timedelta:
        return timedelta(days=self.session_retention_days)

    @property
    def is_production(self) -> bool:
        return self.environment is Environment.PRODUCTION


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg,unused-ignore]  # values come from the environment
