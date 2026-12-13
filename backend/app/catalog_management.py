import re
from typing import Annotated

from pydantic import Field, StringConstraints, model_validator

from .models import CamelModel
from .providers import PINNED_YTM_PLAYLISTS
from .settings import Settings

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=90)]
CategoryId = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_-]{0,39}$")]
ChannelId = Annotated[str, StringConstraints(pattern=r"^UC[A-Za-z0-9_-]{22}$")]
PlaylistId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{10,120}$")]


class Category(CamelModel):
    id: CategoryId
    label_vi: Name
    label_en: Name
    enabled: bool = True


class Channel(CamelModel):
    id: ChannelId
    label: Name
    category_id: CategoryId
    enabled: bool = True


class Playlist(CamelModel):
    id: PlaylistId
    title: Name
    category_id: CategoryId
    enabled: bool = True


class Catalog(CamelModel):
    revision: int = Field(default=0, ge=0)
    video_categories: list[Category] = Field(max_length=16)
    video_channels: list[Channel] = Field(max_length=40)
    music_categories: list[Category] = Field(max_length=16)
    music_playlists: list[Playlist] = Field(max_length=24)

    @model_validator(mode="after")
    def validate_links(self) -> "Catalog":
        for rows in (self.video_categories, self.video_channels, self.music_categories, self.music_playlists):
            if len({row.id for row in rows}) != len(rows):
                raise ValueError("Duplicate IDs are not allowed within a list.")
        video_ids = {row.id for row in self.video_categories}
        music_ids = {row.id for row in self.music_categories}
        if "all" in video_ids | music_ids:
            raise ValueError("The ID 'all' is reserved for the All filter.")
        for rows, ids in ((self.video_channels, video_ids), (self.music_playlists, music_ids)):
            if any(row.category_id not in ids for row in rows):
                raise ValueError("Move or remove linked sources before deleting a category.")
        return self

    def video_groups(self) -> list[tuple[str, str, list[str]]]:
        return [
            (category.id, category.label_en.upper(), [
                row.id for row in self.video_channels if row.enabled and row.category_id == category.id
            ])
            for category in self.video_categories if category.enabled
        ]

    def enabled_playlists(self) -> list[Playlist]:
        active = {category.id for category in self.music_categories if category.enabled}
        return [row for row in self.music_playlists if row.enabled and row.category_id in active]

    def public_categories(self) -> dict:
        return {
            "revision": self.revision,
            "videoCategories": [category for category in self.video_categories if category.enabled],
            "musicCategories": [category for category in self.music_categories if category.enabled],
        }


def default_catalog(settings: Settings) -> Catalog:
    groups = (
        ("news", "Tin tức", "News", settings.youtube_news_channels),
        ("esports", "Esports", "Esports", settings.youtube_esports_channels),
        ("sports", "Thể thao", "Sports", settings.youtube_sports_channels),
    )
    channels = {}
    for key, _, _, values in groups:
        for item in values.split(",")[:8]:
            channel_id = item.strip()
            if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel_id):
                channels.setdefault(channel_id, Channel(id=channel_id, label=channel_id, category_id=key))
    return Catalog(
        video_categories=[Category(id=key, label_vi=vi, label_en=en) for key, vi, en, _ in groups],
        video_channels=list(channels.values()),
        music_categories=[
            Category(id="charts", label_vi="Bảng xếp hạng", label_en="Charts"),
            Category(id="new_release", label_vi="Mới phát hành", label_en="New releases"),
        ],
        music_playlists=[Playlist(id=pid, title=title, category_id="charts") for _, title, pid in PINNED_YTM_PLAYLISTS],
    )
