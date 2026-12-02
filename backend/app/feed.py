import asyncio
import time
from contextlib import suppress
from datetime import datetime, timezone
from typing import Callable

import httpx

from .models import FeedResponse, FeedSection, MediaType, MusicPlaylistResponse
from .providers import (
    PINNED_YTM_PLAYLISTS,
    fetch_spotify,
    fetch_vnexpress,
    fetch_youtube,
    fetch_ytm_playlist_tracks,
)
from .settings import Settings


class FeedService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._cached: FeedResponse | None = None
        self._cached_at = 0.0
        self._music_cached: tuple[list, bool] | None = None
        self._music_cached_at = 0.0
        self._playlist_cached: dict[str, tuple[MusicPlaylistResponse, float]] = {}
        self._lock = asyncio.Lock()

    def invalidate(self, *, include_music: bool = True) -> None:
        self._cached_at = 0.0
        if include_music:
            self._music_cached_at = 0.0
            self._playlist_cached.clear()

    async def get_feed(self) -> FeedResponse:
        now = time.monotonic()
        if (
            self._cached
            and now - self._cached_at < self.settings.cache_ttl_seconds
            and self._music_cached
            and now - self._music_cached_at < self.settings.music_cache_ttl_seconds
        ):
            return self._cached

        async with self._lock:
            now = time.monotonic()
            music_valid = (
                self._music_cached is not None
                and now - self._music_cached_at < self.settings.music_cache_ttl_seconds
            )
            if (
                self._cached
                and now - self._cached_at < self.settings.cache_ttl_seconds
                and music_valid
            ):
                return self._cached

            timeout = httpx.Timeout(self.settings.provider_timeout_seconds)
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                if music_valid and self._music_cached is not None:
                    youtube, news = await asyncio.gather(
                        fetch_youtube(client, self.settings),
                        fetch_vnexpress(client, self.settings),
                    )
                    spotify = self._music_cached
                else:
                    youtube, spotify, news = await asyncio.gather(
                        fetch_youtube(client, self.settings),
                        fetch_spotify(client, self.settings),
                        fetch_vnexpress(client, self.settings),
                    )
                    self._music_cached = spotify
                    self._music_cached_at = time.monotonic()

            sections = [
                FeedSection(id="youtube", media_type=MediaType.YOUTUBE, eyebrow="XEM NGAY", title="Video mới · Tin tức, Esports & Thể thao", items=youtube[0]),
                FeedSection(id="spotify", media_type=MediaType.SPOTIFY, eyebrow="NGHE NGAY", title="YouTube Music · Top 100 & Mới phát hành", items=spotify[0]),
                FeedSection(id="vnexpress", media_type=MediaType.ARTICLE, eyebrow="CẬP NHẬT", title="Tin nổi bật & Mới nhất · VnExpress, Thanh Niên, Tuổi Trẻ", items=news[0]),
            ]
            self._cached = FeedResponse(
                generated_at=datetime.now(timezone.utc),
                demo_mode=youtube[1] or spotify[1] or news[1],
                refresh_interval_seconds=self.settings.cache_ttl_seconds,
                sections=sections,
            )
            self._cached_at = time.monotonic()
            return self._cached

    async def get_music_playlist(self, playlist_id: str) -> MusicPlaylistResponse | None:
        pinned_meta = {pid: title for _, title, pid in PINNED_YTM_PLAYLISTS}
        if playlist_id not in pinned_meta:
            return None
        now = time.monotonic()
        cached = self._playlist_cached.get(playlist_id)
        if cached and now - cached[1] < self.settings.music_cache_ttl_seconds:
            return cached[0]
        timeout = httpx.Timeout(max(8.0, self.settings.provider_timeout_seconds))
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            tracks = await fetch_ytm_playlist_tracks(client, playlist_id, limit=100)
        res = MusicPlaylistResponse(
            id=playlist_id,
            title=pinned_meta[playlist_id],
            web_url=f"https://music.youtube.com/playlist?list={playlist_id}",
            items=tracks,
        )
        if tracks:
            self._playlist_cached[playlist_id] = (res, time.monotonic())
        return res

    async def run_periodic_reset(self, on_reset: Callable[[], None] | None = None) -> None:
        interval = max(1, self.settings.cache_ttl_seconds)
        while True:
            await asyncio.sleep(interval)
            self.invalidate(include_music=False)
            if on_reset is not None:
                on_reset()
            with suppress(Exception):
                await self.get_feed()
