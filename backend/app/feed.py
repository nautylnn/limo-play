from weakref import WeakValueDictionary
import asyncio
import time
from contextlib import suppress
from datetime import datetime, timezone
from typing import Callable

import httpx

from .duration_cache import DurationCache, active_cache
from .account_store import AccountStore
from .catalog_management import Catalog
from .models import FeedResponse, FeedSection, MediaType, MusicPlaylistResponse
from .providers import (
    PINNED_YTM_PLAYLISTS,
    fetch_spotify,
    fetch_vnexpress,
    fetch_youtube,
    fetch_youtube_news_rss,
    fetch_youtube_music_rss,
    fetch_ytm_playlist_tracks,
)
from .settings import Settings


class FeedService:
    def __init__(self, settings: Settings, store: AccountStore | None = None):
        self.settings = settings
        self.store = store
        self.durations = DurationCache(store.path.with_name("video-durations.sqlite3"), settings) if store else None
        self.fills = self.hits = 0
        self._catalog_revision = 0
        self._cached: FeedResponse | None = None
        self._cached_at = 0.0
        self._music_cached: tuple[list, bool] | None = None
        self._music_cached_at = 0.0
        self._playlist_cached: dict[str, tuple[MusicPlaylistResponse, float]] = {}
        self._lock = asyncio.Lock()
        self._loading = None
        self._playlist_locks = WeakValueDictionary()

        self._snapshot = None
        self._epoch = None
        self._next_check = 0.0

    def _catalog(self):
        if not self.store:
            return None
        # Same-process publish invalidates immediately. Poll for other writers.
        epoch = self.store.catalog_epoch
        now = time.monotonic()
        if self._epoch is not epoch or now >= self._next_check:
            self._snapshot = self.store.read_catalog()
            self._epoch = epoch
            self._next_check = now + 0.5
        return self._snapshot

    def invalidate(self, *, include_music: bool = True) -> None:
        self._cached = None
        if include_music:
            self._music_cached = None
            self._playlist_cached.clear()

    async def _video(self, client: httpx.AsyncClient, catalog: Catalog | None):
        token = active_cache.set(self.durations)
        try:
            if catalog and catalog.revision:
                return await fetch_youtube_news_rss(client, self.settings, configured_groups=catalog.video_groups())
            return await fetch_youtube(client, self.settings)
        finally:
            active_cache.reset(token)

    async def clear_durations(self):
        async with self._lock:
            await self.durations.clear()
            self.invalidate(include_music=False)

    async def _music(self, client: httpx.AsyncClient, catalog: Catalog | None):
        if catalog and catalog.revision:
            playlists = catalog.enabled_playlists()
            original_cards = {playlist_id: card_id for card_id, _, playlist_id in PINNED_YTM_PLAYLISTS}
            entries = [(original_cards.get(item.id, f"ytm-chart-{item.id}"), item) for item in playlists]
            playlist_groups = {card_id: item.category_id for card_id, item in entries}
            cards, demo = await fetch_youtube_music_rss(
                client, self.settings, playlists=[(card_id, item.title, item.id) for card_id, item in entries],
                limit=max(30, len(playlists) + 20),
            )
            enabled = {category.id for category in catalog.music_categories if category.enabled}
            for card in cards:
                card.category_id = playlist_groups.get(card.id, "new_release")
                if card.category == "playlist" and card.category_id != "charts":
                    card.badge = "PLAYLIST"
            return [card for card in cards if card.category_id in enabled], demo
        return await fetch_spotify(client, self.settings)

    async def get_feed(self) -> FeedResponse:
        # A cold burst waits on one broadcast, never a queue of lock handoffs.
        while self._loading is not None:
            await self._loading.wait()
        catalog = self._catalog()
        revision = catalog.revision if catalog else 0
        now = time.monotonic()
        if (self._cached and self._catalog_revision == revision and self._music_cached
                and now - self._cached_at < self.settings.cache_ttl_seconds
                and now - self._music_cached_at < self.settings.music_cache_ttl_seconds):
            self.hits += 1
            return self._cached
        self._loading = asyncio.Event()
        try:
            return await self._fill()
        finally:
            self._loading.set()
            self._loading = None

    async def _fill(self) -> FeedResponse:
        async with self._lock:
            catalog = self._catalog()
            revision = catalog.revision if catalog else 0
            if revision != self._catalog_revision:
                self.invalidate()
                self._catalog_revision = revision
            now = time.monotonic()
            music_valid = (
                self._music_cached is not None
                and now - self._music_cached_at < self.settings.music_cache_ttl_seconds
            )
            timeout = httpx.Timeout(self.settings.provider_timeout_seconds)
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                if music_valid and self._music_cached is not None:
                    youtube, news = await asyncio.gather(
                        self._video(client, catalog),
                        fetch_vnexpress(client, self.settings),
                    )
                    spotify = self._music_cached
                else:
                    youtube, spotify, news = await asyncio.gather(
                        self._video(client, catalog),
                        self._music(client, catalog),
                        fetch_vnexpress(client, self.settings),
                    )
                    self._music_cached = spotify
                    self._music_cached_at = time.monotonic()

            self.fills += 1
            sections = [
                FeedSection(id="youtube", media_type=MediaType.YOUTUBE, eyebrow="XEM NGAY", title="Video mới", items=youtube[0]),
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
        catalog = self._catalog()
        if catalog and catalog.revision:
            pinned_meta = {item.id: item.title for item in catalog.enabled_playlists()}
        if playlist_id not in pinned_meta:
            return None
        now = time.monotonic()
        cached = self._playlist_cached.get(playlist_id)
        if cached and now - cached[1] < self.settings.music_cache_ttl_seconds:
            return cached[0].model_copy(update={"title": pinned_meta[playlist_id]})
        async with self._playlist_locks.setdefault(playlist_id, asyncio.Lock()):
            cached = self._playlist_cached.get(playlist_id)
            if cached and time.monotonic() - cached[1] < self.settings.music_cache_ttl_seconds:
                return cached[0].model_copy(update={"title": pinned_meta[playlist_id]})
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
