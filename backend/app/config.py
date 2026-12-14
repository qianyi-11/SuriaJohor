"""App settings, read from environment variables or backend/.env.

Every external service is optional: if a key is missing, that feature falls
back to a safe offline mode instead of failing, so the app always runs.
"""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "SuriaJohor API"
    environment: str = "development"

    # Database: SQLite locally; set to the Supabase Postgres URL in production.
    database_url: str = "sqlite:///./suriajohor.db"

    # Comma-separated list of frontend origins allowed to call the API.
    cors_origins: str = "http://localhost:3000"

    # Auth (JWT signing secret - change in production).
    jwt_secret: str = "dev-only-change-me"
    jwt_expiry_hours: int = 24
    # One-click "View as" switch for judges and demos: signs in as a demo account, no password.
    # Set DEMO_LOGIN=false to turn it off (e.g. after the competition).
    demo_login: bool = True

    # Google Maps Platform (Solar API). Empty = use footprint-based estimate.
    google_maps_api_key: str = ""
    # Our own hard cap, kept below Google's free allowance (10,000/month).
    google_solar_daily_cap: int = 250

    # Claude API for bill reading. Empty = demo mode with a sample bill result.
    anthropic_api_key: str = ""
    claude_model: str = "claude-opus-5-5"
    # Our own hard stop on bill readings per day, for everyone together.
    claude_daily_cap: int = 60

    # PVGIS (free, no key).
    pvgis_base_url: str = "https://re.jrc.ec.europa.eu/api/v5_3"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
