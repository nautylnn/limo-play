from weakref import WeakValueDictionary
import asyncio
import time
import unicodedata
from collections import OrderedDict

import httpx

from .demo import news_demo, spotify_demo, youtube_demo
from .models import MediaCard, MediaType, SearchResponse
from .providers import fetch_spotify, fetch_vnexpress, fetch_youtube
from .settings import Settings

RSS_LIMIT = 100
RESULT_LIMIT = 20
DEMO_SOURCES = {
    MediaType.ARTICLE: news_demo,
    MediaType.SPOTIFY: spotify_demo,
    MediaType.YOUTUBE: youtube_demo,
}


def _fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.lower().replace("đ", "d"))
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def _match(cards: list[MediaCard], query: str) -> list[MediaCard]:
    terms = _fold(query).split()
    matches = []
    for card in cards:
        text = _fold(" ".join((card.title, card.subtitle, card.description or "")))
        if all(term in text for term in terms):
            matches.append(card)
    return matches[:RESULT_LIMIT]


class SearchService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._cache: OrderedDict[tuple[MediaType, str], tuple[float, SearchResponse]] = OrderedDict()
        # Active callers keep a strong reference until the last waiter exits.
        self.fills = self.hits = 0
        self._locks = WeakValueDictionary()
        self._slots = asyncio.Semaphore(settings.search_concurrency)
        self._client = None

    async def close(self):
        if self._client is not None:
            await self._client.aclose()
            self._client = None
        self._slots = asyncio.Semaphore(self.settings.search_concurrency)

    def clear(self) -> None:
        self._cache.clear()

    async def search(self, kind: MediaType, query: str) -> SearchResponse:
        # All article queries share one recent RSS snapshot.
        key = (kind, "" if kind == MediaType.ARTICLE else query)
        try:
            async with asyncio.timeout(min(self.settings.provider_timeout_seconds, 6.0)):
                async with self._locks.setdefault(key, asyncio.Lock()):
                    cached = self._cache.get(key)
                    if cached and cached[0] > time.monotonic():
                        self._cache.move_to_end(key)
                        self.hits += 1
                        result = cached[1]
                    else:
                        async with self._slots:
                            self.fills += 1
                            result = await self._load(kind, query)
                        ttl = 15 if result.scope == "demo" else self.settings.cache_ttl_seconds
                        self._cache[key] = (time.monotonic() + ttl, result)
                        self._cache.move_to_end(key)
                        if len(self._cache) > self.settings.search_cache_entries:
                            self._cache.popitem(last=False)
        except TimeoutError:
            return SearchResponse(items=_match(DEMO_SOURCES[kind](), query), scope="demo")

        if result.scope != "provider":
            return SearchResponse(items=_match(result.items, query), scope=result.scope)
        return result

    async def _load(self, kind: MediaType, query: str) -> SearchResponse:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=self.settings.provider_timeout_seconds, follow_redirects=True)
        client = self._client
        if kind == MediaType.ARTICLE:
            cards, demo = await fetch_vnexpress(client, self.settings, limit=RSS_LIMIT)
            return SearchResponse(items=cards, scope="demo" if demo else "rss")

        fetch = fetch_youtube if kind == MediaType.YOUTUBE else fetch_spotify
        cards, demo = await fetch(client, self.settings, query=query)
        return SearchResponse(items=cards[:RESULT_LIMIT], scope="demo" if demo else "provider")
