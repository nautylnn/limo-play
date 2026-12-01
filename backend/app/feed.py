import asyncio
import time
from datetime import datetime, timezone

import httpx

from .models import FeedResponse, FeedSection, MediaType
from .providers import fetch_spotify, fetch_vnexpress, fetch_youtube
from .settings import Settings


class FeedService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._cached: FeedResponse | None = None
        self._cached_at = 0.0
        self._lock = asyncio.Lock()

    def invalidate(self) -> None:
        self._cached_at = 0.0

    async def get_feed(self) -> FeedResponse:
        if self._cached and time.monotonic() - self._cached_at < self.settings.cache_ttl_seconds:
            return self._cached

        async with self._lock:
            if self._cached and time.monotonic() - self._cached_at < self.settings.cache_ttl_seconds:
                return self._cached
            timeout = httpx.Timeout(self.settings.provider_timeout_seconds)
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                youtube, spotify, news = await asyncio.gather(
                    fetch_youtube(client, self.settings),
                    fetch_spotify(client, self.settings),
                    fetch_vnexpress(client, self.settings),
                )

            sections = [
                FeedSection(id="youtube", media_type=MediaType.YOUTUBE, eyebrow="XEM NGAY", title="Video nổi bật", items=youtube[0]),
                FeedSection(id="spotify", media_type=MediaType.SPOTIFY, eyebrow="NGHE NGAY", title="Âm nhạc cho chuyến đi", items=spotify[0]),
                FeedSection(id="vnexpress", media_type=MediaType.ARTICLE, eyebrow="CẬP NHẬT", title="Tin mới từ VNExpress", items=news[0]),
            ]
            self._cached = FeedResponse(
                generated_at=datetime.now(timezone.utc), demo_mode=youtube[1] or spotify[1] or news[1], sections=sections,
            )
            self._cached_at = time.monotonic()
            return self._cached
