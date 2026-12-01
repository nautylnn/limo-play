import base64
import asyncio
import html
import re
import xml.etree.ElementTree as ET
from hashlib import sha1
from urllib.parse import urlparse

import httpx

from .demo import NEWS_IMAGE, news_demo, spotify_demo, youtube_demo
from .models import MediaCard, MediaType
from .settings import Settings

IMAGE_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)', re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")


def youtube_duration(value: str) -> int | None:
    match = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value)
    if not match:
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    total = days * 86400 + hours * 3600 + minutes * 60 + seconds
    return total or None


async def enrich_youtube(client: httpx.AsyncClient, settings: Settings, cards: list[MediaCard]) -> None:
    if not cards or not settings.youtube_api_key:
        return
    try:
        async with asyncio.timeout(1.5):
            response = await client.get("https://www.googleapis.com/youtube/v3/videos", params={
                "part": "contentDetails,snippet", "id": ",".join(card.id.removeprefix("yt-") for card in cards),
                "key": settings.youtube_api_key,
            })
        response.raise_for_status()
        by_id = {item["id"]: item for item in response.json().get("items", []) if item.get("id")}
        for card in cards:
            item = by_id.get(card.id.removeprefix("yt-"), {})
            live = item.get("snippet", {}).get("liveBroadcastContent")
            if live is not None:
                card.is_live = live == "live"
            card.duration_seconds = None if card.is_live or live == "upcoming" else youtube_duration(item.get("contentDetails", {}).get("duration", ""))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, TimeoutError):
        # Duration failure must not discard a usable search result.
        pass


async def fetch_youtube(
    client: httpx.AsyncClient, settings: Settings, *, query: str | None = None,
) -> tuple[list[MediaCard], bool]:
    if not settings.youtube_api_key:
        return youtube_demo(), True

    try:
        response = await client.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "part": "snippet", "type": "video", "maxResults": settings.items_per_provider,
                "q": query if query is not None else settings.youtube_query,
                "regionCode": "VN", "relevanceLanguage": "vi",
                **({"videoEmbeddable": "true"} if query is not None else {}),
                "safeSearch": "moderate", "key": settings.youtube_api_key,
            },
        )
        response.raise_for_status()
        cards: list[MediaCard] = []
        for item in response.json().get("items", []):
            video_id = item.get("id", {}).get("videoId")
            snippet = item.get("snippet", {})
            if not video_id:
                continue
            thumbnail = snippet.get("thumbnails", {}).get("high") or snippet.get("thumbnails", {}).get("medium") or {}
            cards.append(MediaCard(
                id=f"yt-{video_id}", media_type=MediaType.YOUTUBE,
                title=html.unescape(snippet.get("title", "Video YouTube")),
                subtitle=html.unescape(snippet.get("channelTitle", "YouTube")),
                description=html.unescape(snippet.get("description", "")) or None,
                is_live=snippet.get("liveBroadcastContent") == "live",
                image_url=thumbnail.get("url", f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"),
                deep_link=f"vnd.youtube://watch?v={video_id}",
                web_url=f"https://www.youtube.com/watch?v={video_id}",
                badge="YOUTUBE", action_label="XEM VIDEO",
            ))
        await enrich_youtube(client, settings, cards)
        return (cards, False) if cards or query is not None else (youtube_demo(), True)
    except (httpx.HTTPError, ValueError, KeyError):
        return youtube_demo(), True


async def fetch_spotify_token(client: httpx.AsyncClient, settings: Settings) -> str:
    credentials = f"{settings.spotify_client_id}:{settings.spotify_client_secret}".encode()
    response = await client.post(
        "https://accounts.spotify.com/api/token",
        data={"grant_type": "client_credentials"},
        headers={"Authorization": f"Basic {base64.b64encode(credentials).decode()}"},
    )
    response.raise_for_status()
    return response.json()["access_token"]


async def fetch_spotify(
    client: httpx.AsyncClient, settings: Settings, *, query: str | None = None,
) -> tuple[list[MediaCard], bool]:
    if not settings.spotify_client_id or not settings.spotify_client_secret:
        return spotify_demo(), True

    try:
        token = await fetch_spotify_token(client, settings)
        response = await client.get(
            "https://api.spotify.com/v1/search",
            params={
                "q": query if query is not None else settings.spotify_query,
                "type": "track,playlist",
                "limit": min(settings.items_per_provider, 10), "market": "VN",
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        response.raise_for_status()
        cards: list[MediaCard] = []
        result = response.json()
        for item in (result.get("tracks") or {}).get("items", []):
            if not item or not item.get("id"):
                continue
            track_id = item["id"]
            artists = ", ".join(artist["name"] for artist in item.get("artists", []) if artist.get("name"))
            images = (item.get("album") or {}).get("images") or []
            cards.append(MediaCard(
                id=f"sp-track-{track_id}", media_type=MediaType.SPOTIFY,
                title=item.get("name", "Spotify track"), subtitle=artists or "Spotify",
                duration_seconds=item["duration_ms"] / 1000 if isinstance(item.get("duration_ms"), (int, float)) and item["duration_ms"] > 0 else None,
                image_url=images[0]["url"] if images else "",
                deep_link=f"spotify:track:{track_id}", web_url=f"https://open.spotify.com/track/{track_id}",
                badge="SPOTIFY", action_label="NGHE NHẠC",
            ))
        for item in (result.get("playlists") or {}).get("items", []):
            if not item:
                continue
            spotify_id = item.get("id")
            images = item.get("images") or []
            if not spotify_id or (not images and query is None):
                continue
            owner = (item.get("owner") or {}).get("display_name") or "Spotify"
            cards.append(MediaCard(
                id=f"sp-{spotify_id}", media_type=MediaType.SPOTIFY,
                title=item.get("name", "Spotify playlist"), subtitle=owner,
                description=TAG_RE.sub("", item.get("description") or "") or None,
                image_url=images[0]["url"] if images else "", deep_link=f"spotify:playlist:{spotify_id}",
                web_url=item.get("external_urls", {}).get("spotify", f"https://open.spotify.com/playlist/{spotify_id}"),
                badge="SPOTIFY", action_label="NGHE NHẠC",
            ))
        return (cards, False) if cards or query is not None else (spotify_demo(), True)
    except (httpx.HTTPError, ValueError, KeyError):
        return spotify_demo(), True


def _safe_http_url(value: str | None) -> str | None:
    if not value:
        return None
    parsed = urlparse(value.strip())
    return value.strip() if parsed.scheme in {"http", "https"} else None


async def fetch_vnexpress(
    client: httpx.AsyncClient, settings: Settings, *, limit: int | None = None,
) -> tuple[list[MediaCard], bool]:
    try:
        response = await client.get(settings.vnexpress_rss_url)
        response.raise_for_status()
        entries = parse_vnexpress(response.content, limit if limit is not None else settings.items_per_provider)
        cards = [card for card, _ in entries]
        return (cards or news_demo(), not bool(cards))
    except (httpx.HTTPError, ET.ParseError, ValueError):
        return news_demo(), True


def parse_vnexpress(content: bytes, limit: int) -> list[tuple[MediaCard, str | None]]:
    root = ET.fromstring(content)
    if root.tag != "rss" or root.find("channel") is None:
        raise ValueError("Unexpected VnExpress RSS document")
    entries = []
    for item in root.findall("./channel/item")[:limit]:
        title = html.unescape(item.findtext("title") or "Tin mới VNExpress").strip()
        link = _safe_http_url(item.findtext("link"))
        description_html = html.unescape(item.findtext("description") or "")
        image_match = IMAGE_RE.search(description_html)
        if not link:
            continue
        image_url = _safe_http_url(image_match.group(1)) if image_match else None
        item_id = sha1(link.encode(), usedforsecurity=False).hexdigest()[:14]
        card = MediaCard(
            id=f"news-{item_id}", media_type=MediaType.ARTICLE, title=title,
            subtitle="VNExpress", description=TAG_RE.sub("", description_html).strip() or None,
            image_url=image_url or NEWS_IMAGE, web_url=link,
            badge="VNEXPRESS", action_label="ĐỌC BÁO",
        )
        entries.append((card, item.findtext("pubDate")))
    return entries
