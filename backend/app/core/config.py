from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "OpenGov Intelligence Explorer"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # Security & Admin Access
    ADMIN_API_KEY: str = "krio_admin_secret_key_change_me"
    RATE_LIMIT_PER_MINUTE: int = 120

    # User Authentication & Sessions
    SESSION_COOKIE_NAME: str = "krio_session"
    SESSION_TTL_HOURS: int = 24
    SESSION_REMEMBER_DAYS: int = 30
    ALLOW_PUBLIC_REGISTRATION: bool = True
    BOOTSTRAP_ADMIN_EMAIL: str | None = None
    BOOTSTRAP_ADMIN_PASSWORD: str | None = None
    BOOTSTRAP_ADMIN_NAME: str = "KRIO Administrator"
    ENABLE_DEMO_USER: bool = True
    DEMO_USER_EMAIL: str = "demo@krio.lexgov.in"
    DEMO_USER_PASSWORD: str = "KrioDemo@2026"
    DEMO_USER_NAME: str = "Demo Analyst"

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:change_me_in_env@localhost:5432/opengov_db"
    SYNC_DATABASE_URL: str = (
        "postgresql+psycopg://postgres:change_me_in_env@localhost:5432/opengov_db"
    )
    DB_ECHO: bool = False
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20

    # Redis / Queue
    REDIS_URL: str = "redis://localhost:6379/0"

    # Scraping & Crawler Settings
    CRAWLER_USER_AGENT: str = (
        "OpenGov-Bot/1.0 (+https://github.com/opengov/explorer; public registry compliance bot)"
    )
    CRAWLER_DELAY_SECONDS: float = 1.0
    CRAWLER_MAX_RETRIES: int = 5
    CRAWLER_BACKOFF_FACTOR: float = 1.5
    CRAWLER_REQUEST_TIMEOUT: float = 30.0
    ENABLE_ROBOTS_TXT_CHECK: bool = True
    AUTO_SEED_FALLBACK: bool = True

    # Scheduler Settings
    SCHEDULE_INTERVAL_HOURS: int = 6
    ENABLE_SCHEDULER_ON_STARTUP: bool = True

    # CORS
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8001",
        "http://127.0.0.1:8001",
        "https://krio-rust.vercel.app",
    ]

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        """Enforce strict production secret and database configuration guards."""
        if self.ENVIRONMENT.lower() == "production":
            insecure_defaults = [
                "krio_admin_secret_key_change_me",
                "change_me",
                "secret",
                "admin",
            ]
            if not self.ADMIN_API_KEY or self.ADMIN_API_KEY.lower() in insecure_defaults:
                raise ValueError(
                    "CRITICAL SECURITY FAILURE: ADMIN_API_KEY cannot be empty or use default placeholder in production! "
                    "Configure a strong cryptographic secret in production environment variables."
                )

            if "change_me_in_env" in self.DATABASE_URL or "change_me_in_env" in self.SYNC_DATABASE_URL:
                raise ValueError(
                    "CRITICAL CONFIGURATION FAILURE: DATABASE_URL must not contain placeholder credentials ('change_me_in_env') in production! "
                    "Provide verified database credentials in environment variables."
                )

        return self

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="allow",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
