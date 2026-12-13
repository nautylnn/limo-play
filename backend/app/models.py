from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, serialize_by_alias=True)


class MediaType(str, Enum):
    YOUTUBE = "youtube"
    SPOTIFY = "spotify"
    ARTICLE = "article"


class MediaCard(CamelModel):
    id: str
    media_type: MediaType
    title: str
    subtitle: str
    description: str | None = None
    duration_seconds: float | None = Field(default=None, gt=0)
    is_live: bool = False
    image_url: str
    deep_link: str | None = None
    web_url: str
    badge: str
    category: str | None = None
    category_id: str | None = None
    action_label: str


class FeedSection(CamelModel):
    id: str
    media_type: MediaType
    eyebrow: str
    title: str
    items: list[MediaCard]


class FeedResponse(CamelModel):
    generated_at: datetime
    demo_mode: bool
    refresh_interval_seconds: int = 300
    sections: list[FeedSection]


class SearchResponse(CamelModel):
    items: list[MediaCard]
    scope: Literal["provider", "rss", "demo"]


class MusicPlaylistResponse(CamelModel):
    id: str
    title: str
    web_url: str
    items: list[MediaCard]


class HealthResponse(CamelModel):
    status: str
    service: str
