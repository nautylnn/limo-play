from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Limo Play API"
    youtube_api_key: str | None = None
    youtube_query: str = "du lịch Việt Nam âm nhạc"
    spotify_client_id: str | None = None
    spotify_client_secret: str | None = None
    spotify_query: str = "V-Pop"
    vnexpress_rss_url: str = "https://vnexpress.net/rss/tin-moi-nhat.rss"
    provider_timeout_seconds: float = 8.0
    cache_ttl_seconds: int = 300
    items_per_provider: int = 10
    latest_poll_seconds: int = Field(300, ge=60, le=3600)
    latest_youtube_channels: str = "UCvqRdlKsE5Q8mf8YXbdIJLw"
    latest_spotify_artists: str = "5dfZ5uSmzR7VQK0udbAVpf"


@lru_cache
def get_settings() -> Settings:
    return Settings()
