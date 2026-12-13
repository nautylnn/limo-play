import asyncio
import logging
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Literal
from urllib.parse import urlsplit

import httpx

from .models import CamelModel, MediaCard, MediaType
from .providers import (
    RSS_HEADERS,
    _youtube_atom_cards,
    enrich_youtube,
    enrich_youtube_watch_durations,
    fetch_spotify_token,
    parse_vnexpress,
)
from .settings import Settings

LOG = logging.getLogger(__name__)
ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"
MAX_ITEMS = 20


class LatestItem(CamelModel):
    card: MediaCard
    published_at: str | None


class LatestSource(CamelModel):
    status: Literal["pending", "ready", "partial", "stale", "error", "disabled"]
    last_success_at: datetime | None = None
    items: list[LatestItem] = []


class LatestFeed(CamelModel):
    poll_seconds: int
    checked_at: datetime | None = None
    sources: dict[MediaType, LatestSource]


def _utc_string(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat(timespec="seconds")


def _rss_date(value: str | None) -> str | None:
    if value:
        try:
            return _utc_string(parsedate_to_datetime(value))
        except (ValueError, TypeError, OverflowError):
            pass
    return None


def _atom_date(value: str | None) -> str | None:
    if value:
        try:
            return _utc_string(datetime.fromisoformat(value))
        except ValueError:
            pass
    return None


def parse_youtube_atom(content: bytes, *, media_type: MediaType = MediaType.YOUTUBE) -> list[LatestItem]:
    root = ET.fromstring(content)
    if root.tag != ATOM + "feed":
        raise ValueError("Unexpected YouTube Atom document")
    skip_shorts = media_type == MediaType.SPOTIFY
    cards_with_published = _youtube_atom_cards(content, media_type=media_type, skip_shorts=skip_shorts)
    return [
        LatestItem(card=card, published_at=_atom_date(published))
        for published, card in cards_with_published
    ]


def parse_spotify_releases(payload: dict) -> list[LatestItem]:
    items = []
    for album in payload["items"]:
        album_id = album.get("id") or ""
        if not re.fullmatch(r"[A-Za-z0-9]{22}", album_id) or not album.get("name"):
            continue
        images = album.get("images") or []
        artists = ", ".join(artist["name"] for artist in album.get("artists", []) if artist.get("name"))
        published = album.get("release_date") or ""
        items.append(LatestItem(
            card=MediaCard(
                id=f"sp-album-{album_id}", media_type=MediaType.SPOTIFY, title=album["name"],
                subtitle=artists or "Spotify", image_url=images[0]["url"] if images else "",
                deep_link=f"spotify:album:{album_id}", web_url=f"https://open.spotify.com/album/{album_id}",
                badge="SPOTIFY", action_label="MỞ SPOTIFY",
            ),
            published_at=published if re.fullmatch(r"\d{4}(-\d{2}){0,2}", published) else None,
        ))
    return items


def _ids(value: str, pattern: str) -> tuple[str, ...]:
    ids = tuple(dict.fromkeys(part.strip() for part in value.split(",") if part.strip()))
    if len(ids) > 8 or any(not re.fullmatch(pattern, item) for item in ids):
        raise ValueError("Configure up to eight valid IDs per latest-feed provider in backend/.env")
    return ids


class LatestService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.channels = _ids(settings.latest_youtube_channels, r"UC[A-Za-z0-9_-]{22}")
        self.use_spotify_api = bool(settings.spotify_client_id and settings.spotify_client_secret)
        self.artists = _ids(settings.latest_spotify_artists, r"[A-Za-z0-9]{22}") if self.use_spotify_api else ()
        self.music_channels = _ids(settings.latest_youtube_music_channels, r"UC[A-Za-z0-9_-]{22}")
        article_targets = (
            tuple(dict.fromkeys(part.strip() for part in settings.news_rss_urls.split(",") if part.strip()))
            if settings.vnexpress_rss_url
            else ()
        )
        if settings.vnexpress_rss_url and settings.vnexpress_rss_url not in article_targets:
            article_targets = (settings.vnexpress_rss_url,) + article_targets
        self.targets = {
            MediaType.ARTICLE: article_targets,
            MediaType.YOUTUBE: self.channels,
            MediaType.SPOTIFY: self.artists if self.use_spotify_api else self.music_channels,
        }
        self._cache: dict[tuple[MediaType, str], tuple[datetime, list[LatestItem]]] = {}
        self._spotify_retry_at = 0.0
        self._target_ok: dict[tuple[MediaType, str], bool] = {}
        self.snapshot = LatestFeed(
            poll_seconds=settings.latest_poll_seconds,
            sources={
                kind: LatestSource(status="pending" if ids else "disabled")
                for kind, ids in self.targets.items()
            },
        )

    def diagnostics(self) -> dict:
        now = datetime.now(timezone.utc)
        rows = []
        for kind, targets in self.targets.items():
            group = self.snapshot.sources[kind]
            for target in targets:
                key = (kind, target)
                cache = self._cache.get(key)
                success = self._target_ok.get(key)
                state = "ready" if success else "stale" if cache else "error" if success is False else group.status
                updated_at, items = cache if cache else (None, [])
                rows.append({
                    "group": kind.value, "label": urlsplit(target).hostname if kind == MediaType.ARTICLE else target,
                    "status": state, "lastSuccessAt": updated_at,
                    "ageSeconds": int((now - updated_at).total_seconds()) if updated_at else None,
                    "itemCount": len(items),
                })
        return {"checkedAt": self.snapshot.checked_at, "pollSeconds": self.snapshot.poll_seconds, "sources": rows}

    async def run(self):
        async with httpx.AsyncClient(timeout=self.settings.provider_timeout_seconds, follow_redirects=True) as client:
            while True:
                await self.refresh(client)
                await asyncio.sleep(self.settings.latest_poll_seconds)

    async def refresh(self, client: httpx.AsyncClient):
        sources = await asyncio.gather(*(self._group(client, kind) for kind in MediaType))
        self.snapshot = LatestFeed(
            poll_seconds=self.settings.latest_poll_seconds, checked_at=datetime.now(timezone.utc),
            sources=dict(zip(MediaType, sources, strict=True)),
        )

    async def _group(self, client: httpx.AsyncClient, kind: MediaType) -> LatestSource:
        ids = self.targets[kind]
        if not ids:
            return LatestSource(status="disabled")

        successes = 0
        if kind == MediaType.SPOTIFY and self.use_spotify_api:
            if time.monotonic() >= self._spotify_retry_at:
                try:
                    token = await fetch_spotify_token(client, self.settings)
                except (httpx.HTTPError, ValueError, KeyError) as error:
                    self._record_failure(kind, error)
                    for target in ids:
                        self._target_ok[(kind, target)] = False
                else:
                    # Stop the batch on 429 so remaining artists respect Retry-After.
                    for target in ids:
                        if time.monotonic() < self._spotify_retry_at:
                            break
                        successes += await self._target(client, kind, target, token)
        else:
            successes = sum(await asyncio.gather(*(self._target(client, kind, target) for target in ids)))

        cached = [self._cache[(kind, target)] for target in ids if (kind, target) in self._cache]
        by_id = {}
        for _, entries in sorted(cached, key=lambda batch: batch[0]):
            by_id.update((item.card.id, item) for item in entries)
        items = sorted(by_id.values(), key=lambda item: item.published_at or "", reverse=True)[:MAX_ITEMS]
        status = "ready" if successes == len(ids) else "partial" if successes else "stale" if cached else "error"
        return LatestSource(
            status=status, last_success_at=max((checked for checked, _ in cached), default=None), items=items,
        )

    async def _target(self, client: httpx.AsyncClient, kind: MediaType, target: str, token: str = "") -> bool:
        try:
            if kind == MediaType.ARTICLE:
                response = await client.get(target, headers=RSS_HEADERS)
                response.raise_for_status()
                items = [
                    LatestItem(card=card, published_at=_rss_date(published))
                    for card, published in parse_vnexpress(response.content, MAX_ITEMS)
                ]
            elif kind == MediaType.YOUTUBE:
                response = await client.get("https://www.youtube.com/feeds/videos.xml", params={"channel_id": target})
                response.raise_for_status()
                items = parse_youtube_atom(response.content)
                await enrich_youtube(client, self.settings, [item.card for item in items])
            elif not self.use_spotify_api:
                response = await client.get("https://www.youtube.com/feeds/videos.xml", params={"channel_id": target})
                response.raise_for_status()
                items = parse_youtube_atom(response.content, media_type=MediaType.SPOTIFY)[:10]
                await enrich_youtube_watch_durations(client, [item.card for item in items])
            else:
                response = await client.get(
                    f"https://api.spotify.com/v1/artists/{target}/albums",
                    params={"include_groups": "album,single", "market": "VN", "limit": 10},
                    headers={"Authorization": f"Bearer {token}"},
                )
                response.raise_for_status()
                items = parse_spotify_releases(response.json())
        except (httpx.HTTPError, ET.ParseError, ValueError, KeyError, TypeError, AttributeError) as error:
            self._record_failure(kind, error)
            self._target_ok[(kind, target)] = False
            return False
        self._target_ok[(kind, target)] = True
        self._cache[(kind, target)] = (datetime.now(timezone.utc), items)
        return True

    def _record_failure(self, kind: MediaType, error: Exception):
        # Avoid logging URLs or credential-bearing request details.
        code = error.response.status_code if isinstance(error, httpx.HTTPStatusError) else None
        LOG.warning("Latest feed %s failed (%s)", kind.value, code or type(error).__name__)
        if kind == MediaType.SPOTIFY and code == 429:
            delay = error.response.headers.get("Retry-After", "")
            seconds = int(delay) if delay.isascii() and delay.isdecimal() else self.settings.latest_poll_seconds
            self._spotify_retry_at = time.monotonic() + max(seconds, self.settings.latest_poll_seconds)
