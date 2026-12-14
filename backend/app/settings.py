from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_YOUTUBE_NEWS_CHANNELS = (
    "UCabsTV34JwALXKGMqHpvUiA,"  # VTV24
    "UCIW9cGgoRuGJnky3K3tbzNg,"  # Thanh Nien
    "UC47WI-kZXFf0H_f7pvaNCEQ"   # Tuoi Tre
)

DEFAULT_YOUTUBE_ESPORTS_CHANNELS = (
    "UCvqRdlKsE5Q8mf8YXbdIJLw,"  # LoL Esports
    "UCpnQwjzvDm1MOMtZV2zkVpA,"  # Lien Quan Mobile eSports-Garena
    "UCA1d3HFGFUmkKr2JIUA5Vlw"   # VALORANT Champions Tour
)

DEFAULT_YOUTUBE_SPORTS_CHANNELS = (
    "UC9xeuekJd88ku9LDcmGdUOA,"  # Kplus Sports
    "UCbxWTKqVmD_AMeOIcKFhQ3Q,"  # TV360 The Thao
    "UCbdlxg0t8O7WGPrFsVcz6Gg"   # VTVcab - On Champions League
)

DEFAULT_YOUTUBE_MUSIC_CHANNELS = (
    "UCWu91J5KWEj1bQhCBuGeJxw,"  # Den Vau Official
    "UCZW5lIUz93q_aZIkJPAC0IQ,"  # 88rising
    "UC_aEa8K-EOJ3D6gOs7HcyNg,"  # NCS
    "UCXIyz409s7bNWVcM-vjfdVA"   # Majestic Casual
)

DEFAULT_NEWS_RSS_URLS = (
    "https://vnexpress.net/rss/tin-moi-nhat.rss,"
    "https://thanhnien.vn/rss/home.rss,"
    "https://tuoitre.vn/rss/tin-moi-nhat.rss"
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    account_db_path: str = "data/limoplay.sqlite3"
    allow_insecure_lan_auth: bool = False

    app_name: str = "Limo Play API"
    youtube_api_key: str | None = None
    youtube_query: str = "tin tức thời sự Việt Nam"
    youtube_news_channels: str = DEFAULT_YOUTUBE_NEWS_CHANNELS
    youtube_esports_channels: str = DEFAULT_YOUTUBE_ESPORTS_CHANNELS
    youtube_sports_channels: str = DEFAULT_YOUTUBE_SPORTS_CHANNELS
    youtube_music_channels: str = DEFAULT_YOUTUBE_MUSIC_CHANNELS
    spotify_client_id: str | None = None
    spotify_client_secret: str | None = None
    spotify_query: str = "Top Hits Vietnam"
    vnexpress_rss_url: str = "https://vnexpress.net/rss/tin-moi-nhat.rss"
    news_rss_urls: str = DEFAULT_NEWS_RSS_URLS
    provider_timeout_seconds: float = 8.0
    search_cache_entries: int = Field(default=512, ge=1, le=2048)
    search_concurrency: int = Field(default=8, ge=1, le=64)
    warm_feed: bool = False
    cache_ttl_seconds: int = 300
    music_cache_ttl_seconds: int = 43200
    items_per_provider: int = 10
    news_items_count: int = 30
    youtube_items_per_category: int = 10
    latest_poll_seconds: int = Field(300, ge=60, le=3600)
    latest_youtube_channels: str = DEFAULT_YOUTUBE_NEWS_CHANNELS
    latest_youtube_music_channels: str = DEFAULT_YOUTUBE_MUSIC_CHANNELS
    latest_spotify_artists: str = "5dfZ5uSmzR7VQK0udbAVpf"


@lru_cache
def get_settings() -> Settings:
    return Settings()
