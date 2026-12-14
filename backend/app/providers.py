import asyncio
import base64
import html
import json
import re
import xml.etree.ElementTree as ET
from collections import OrderedDict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha1
from time import monotonic
from urllib.parse import urljoin, urlparse

import httpx

from .demo import NEWS_IMAGE, news_demo, spotify_demo, youtube_demo
from .models import MediaCard, MediaType
from .settings import Settings

ATOM_NS = "{http://www.w3.org/2005/Atom}"
YT_NS = "{http://www.youtube.com/xml/schemas/2015}"
MEDIA_NS = "{http://search.yahoo.com/mrss/}"
IMAGE_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)', re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
PARAGRAPH_RE = re.compile(r"<p[^>]*>(.*?)</p>", re.IGNORECASE | re.DOTALL)
OG_IMAGE_RE = re.compile(
    r'<meta[^>]+(?:property|name)=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
OG_DESC_RE = re.compile(
    r'<meta[^>]+(?:property|name)=["\']og:description["\'][^>]+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
TOP_HEADLINE_RE = re.compile(
    r'<h[123][^>]*>\s*<a[^>]+href=["\']([^"\']+(?:\.html|\.htm))["\'][^>]*>(.*?)</a>',
    re.IGNORECASE | re.DOTALL,
)
YT_IS_LIVE_RE = re.compile(r'"isLive"\s*:\s*true')
WATCH_UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
)
DESKTOP_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
RSS_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept": "application/rss+xml, application/xml, text/xml, */*",
}
NEWS_HOMEPAGES: tuple[tuple[str, str, str], ...] = (
    ("https://vnexpress.net", "VnExpress", "VNEXPRESS"),
    ("https://thanhnien.vn", "Thanh Niên", "THANH NIÊN"),
    ("https://tuoitre.vn", "Tuổi Trẻ", "TUỔI TRẺ"),
)
PINNED_YTM_PLAYLISTS: tuple[tuple[str, str, str], ...] = (
    ("ytm-pl-daily-global", "Daily Top 100 Global", "PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0"),
    ("ytm-pl-daily-vn", "Daily Top 100 Vietnam", "PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ"),
)


def _youtube_atom_cards(
    content: bytes,
    *,
    media_type: MediaType = MediaType.YOUTUBE,
    skip_shorts: bool = False,
    badge: str | None = None,
    category: str | None = None,
) -> list[tuple[str, MediaCard]]:
    root = ET.fromstring(content)
    if root.tag != ATOM_NS + "feed":
        raise ValueError("Unexpected YouTube Atom document")
    entries: list[tuple[str, MediaCard]] = []
    for entry in root.findall(ATOM_NS + "entry"):
        video_id = (entry.findtext(YT_NS + "videoId") or "").strip()
        title = (entry.findtext(ATOM_NS + "title") or "").strip()
        if not title or not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII):
            continue
        link_el = entry.find(ATOM_NS + "link")
        href = link_el.attrib.get("href", "") if link_el is not None else ""
        if skip_shorts and "/shorts/" in href:
            continue
        author_default = "YouTube Music" if media_type == MediaType.SPOTIFY else "YouTube News"
        author = (entry.findtext(f"{ATOM_NS}author/{ATOM_NS}name") or author_default).strip()
        description = (entry.findtext(f"{MEDIA_NS}group/{MEDIA_NS}description") or "").strip()
        published = (entry.findtext(ATOM_NS + "published") or "").strip()
        if media_type == MediaType.SPOTIFY:
            card = MediaCard(
                id=f"ytm-{video_id}",
                media_type=MediaType.SPOTIFY,
                title=html.unescape(title),
                subtitle=html.unescape(author),
                description=html.unescape(description[:280]) if description else None,
                image_url=f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
                deep_link=f"https://music.youtube.com/watch?v={video_id}",
                web_url=f"https://music.youtube.com/watch?v={video_id}",
                badge=badge or "NEW RELEASE",
                category=category or "new_release",
                action_label="NGHE NHẠC",
            )
        else:
            card = MediaCard(
                id=f"yt-{video_id}",
                media_type=MediaType.YOUTUBE,
                title=html.unescape(title),
                subtitle=html.unescape(author),
                description=html.unescape(description[:280]) if description else None,
                image_url=f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
                deep_link=f"vnd.youtube://watch?v={video_id}",
                web_url=f"https://www.youtube.com/watch?v={video_id}",
                badge=badge or "YOUTUBE",
                category=category,
                action_label="XEM VIDEO",
            )
        entries.append((published, card))
    return entries


def _youtube_news_cards(content: bytes) -> list[tuple[str, MediaCard]]:
    return _youtube_atom_cards(content, media_type=MediaType.YOUTUBE, skip_shorts=False)


def _youtube_video_id_from_card(card: MediaCard) -> str | None:
    if card.id.startswith("yt-"):
        candidate = card.id.removeprefix("yt-")
        return candidate if re.fullmatch(r"[\w-]{11}", candidate, re.ASCII) else None
    if card.id.startswith("ytm-"):
        candidate = card.id.removeprefix("ytm-")
        return candidate if re.fullmatch(r"[\w-]{11}", candidate, re.ASCII) else None
    return None


# Process-local, bounded by video ID so category edits can reuse known lengths.
_video_lengths: OrderedDict[str, tuple[float, float]] = OrderedDict()


async def enrich_feed_durations(client: httpx.AsyncClient, settings: Settings, cards: list[MediaCard]) -> None:
    from .duration_cache import active_cache
    cache = active_cache.get()
    if cache is not None:
        return await cache.resolve(client, cards)
    await _resolve_lengths(client, settings, cards, _video_lengths)


async def _resolve_lengths(client, settings, cards, lengths):
    pending: dict[str, MediaCard] = {}
    now = monotonic()
    for card in cards:
        vid = _youtube_video_id_from_card(card)
        if not vid or card.is_live or card.duration_seconds is not None:
            continue
        cached = lengths.get(vid)
        if cached and cached[0] > now:
            card.duration_seconds = cached[1]
            lengths.move_to_end(vid)
        else:
            pending.setdefault(vid, card)
    if not pending:
        return

    async def resolve():
        blocked = set()
        if settings.youtube_api_key:
            ids = list(pending)
            for start in range(0, len(ids), 50):
                batch = ids[start:start + 50]
                blocked.update(await enrich_youtube(client, settings, [pending[v] for v in batch]))
        await enrich_youtube_watch_durations(client, [c for v, c in pending.items() if v not in blocked])

    try:
        # Return partial results before the phone's 11s feed deadline.
        async with asyncio.timeout(5):
            await resolve()
    except TimeoutError:
        pass
    for vid, card in pending.items():
        if card.duration_seconds and not card.is_live:
            lengths[vid] = (monotonic() + 21600, card.duration_seconds)
            lengths.move_to_end(vid)
            if len(lengths) > 2048:
                lengths.popitem(last=False)
    for card in cards:
        original = pending.get(_youtube_video_id_from_card(card))
        if original and not card.is_live and card.duration_seconds is None:
            card.duration_seconds, card.is_live = original.duration_seconds, original.is_live



_watch_resume = 0.0


def watch_wait():
    return max(0, int(_watch_resume - monotonic() + 0.999))


async def enrich_youtube_watch_durations(client: httpx.AsyncClient, cards: list[MediaCard]) -> None:
    """Estimate duration & live state directly from YouTube watch HTML without an API key."""
    targets = [(card, _youtube_video_id_from_card(card)) for card in cards if card.duration_seconds is None and not card.is_live]
    targets = [(card, vid) for card, vid in targets if vid]
    if not targets:
        return

    sem = asyncio.Semaphore(8)

    async def probe(card: MediaCard, video_id: str) -> None:
        global _watch_resume
        async with sem:
            if watch_wait():
                return
            try:
                async with asyncio.timeout(3.5):
                    resp = await client.get(
                        f"https://www.youtube.com/watch?v={video_id}",
                        headers={"User-Agent": WATCH_UA, "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8"},
                    )
                if resp.status_code == 429:
                    retry = resp.headers.get("Retry-After", "")
                    delay = int(retry) if retry.isdecimal() and len(retry) <= 8 else 900
                    _watch_resume = max(_watch_resume, monotonic() + max(60, delay))
                    return
                if resp.status_code != 200:
                    return
                body = resp.text
                details = re.search(r'"videoDetails"\s*:\s*(?=\{)', body)
                if details:
                    info, _ = json.JSONDecoder().raw_decode(body, details.end())
                    if info.get("videoId") != video_id:
                        return
                    if info.get("isLive") or info.get("isUpcoming") or '"isUpcoming":true' in body:
                        card.is_live = bool(info.get("isLive"))
                        return
                    seconds = int(info.get("lengthSeconds") or 0)
                else:
                    card.is_live = bool(YT_IS_LIVE_RE.search(body))
                    if card.is_live or '"isUpcoming":true' in body:
                        return
                    meta = re.search(r'itemprop="duration"\s+content="([^"]+)"', body)
                    seconds = youtube_duration(meta.group(1)) if meta else None
                    if not seconds:
                        lengths = re.findall(r'"lengthSeconds"\s*:\s*"(\d+)"', body)
                        if len(lengths) == 1:
                            seconds = int(lengths[0])
                if seconds and seconds > 0:
                    card.duration_seconds = float(seconds)
            except (httpx.HTTPError, ValueError, TimeoutError):
                pass

    await asyncio.gather(*(probe(card, vid) for card, vid in targets), return_exceptions=True)


async def enrich_article_durations(client: httpx.AsyncClient, cards: list[MediaCard]) -> None:
    """Estimate full-article reading duration (~220 wpm) and fill missing thumbnails/summaries."""
    targets = [
        card
        for card in cards
        if card.media_type == MediaType.ARTICLE
        and (card.duration_seconds is None or card.image_url == NEWS_IMAGE or not card.description)
    ]
    if not targets:
        return

    sem = asyncio.Semaphore(8)

    async def probe(card: MediaCard) -> None:
        async with sem:
            try:
                async with asyncio.timeout(3.5):
                    resp = await client.get(
                        card.web_url,
                        headers={"User-Agent": WATCH_UA, "Accept-Language": "vi-VN,vi;q=0.9"},
                    )
                if resp.status_code != 200:
                    return
                raw_html = resp.text
                if card.image_url == NEWS_IMAGE:
                    img_m = OG_IMAGE_RE.search(raw_html)
                    if img_m:
                        og_img = _safe_http_url(html.unescape(img_m.group(1)))
                        if og_img:
                            card.image_url = og_img
                if not card.description:
                    desc_m = OG_DESC_RE.search(raw_html)
                    if desc_m:
                        og_desc = html.unescape(TAG_RE.sub("", desc_m.group(1))).strip()
                        if og_desc:
                            card.description = og_desc
                if card.duration_seconds is None:
                    cleaned = SCRIPT_STYLE_RE.sub(" ", raw_html)
                    words = 0
                    for para in PARAGRAPH_RE.findall(cleaned):
                        text = html.unescape(TAG_RE.sub(" ", para)).strip()
                        para_words = len(text.split())
                        if para_words >= 6:
                            words += para_words
                    if words >= 40:
                        card.duration_seconds = float(max(60, round(words / 220 * 60)))
            except (httpx.HTTPError, ValueError, TimeoutError):
                pass

    await asyncio.gather(*(probe(card) for card in targets), return_exceptions=True)


async def fetch_youtube_news_rss(
    client: httpx.AsyncClient, settings: Settings, *, limit: int | None = None,
    configured_groups: list[tuple[str, str, list[str]]] | None = None,
) -> tuple[list[MediaCard], bool]:
    groups: list[tuple[str, str, list[str]]] = []
    for cat_id, badge, raw_channels in (
        ("news", "TIN TỨC", settings.youtube_news_channels),
        ("esports", "ESPORTS", settings.youtube_esports_channels),
        ("sports", "THỂ THAO", settings.youtube_sports_channels),
    ):
        ids = [
            item.strip()
            for item in raw_channels.split(",")
            if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", item.strip())
        ]
        if ids:
            groups.append((cat_id, badge, ids[:8]))

    if configured_groups is not None:
        groups = [(key, label, channels) for key, label, channels in configured_groups if channels]
    if not groups:
        return ([], False) if configured_groups is not None else (youtube_demo(), True)

    async def load_group(cat_id: str, badge: str, channel_ids: list[str]) -> list[MediaCard]:
        async def load_channel(channel_id: str) -> list[tuple[str, MediaCard]]:
            response = await client.get(
                "https://www.youtube.com/feeds/videos.xml",
                params={"channel_id": channel_id},
            )
            response.raise_for_status()
            return _youtube_atom_cards(
                response.content,
                media_type=MediaType.YOUTUBE,
                skip_shorts=False,
                badge=badge,
                category=cat_id,
            )

        batches = await asyncio.gather(*(load_channel(cid) for cid in channel_ids), return_exceptions=True)
        merged: dict[str, tuple[str, MediaCard]] = {}
        for batch in batches:
            if isinstance(batch, BaseException):
                continue
            for published, card in batch:
                existing = merged.get(card.id)
                if existing is None or published > existing[0]:
                    merged[card.id] = (published, card)
        ordered = [card for _, card in sorted(merged.values(), key=lambda pair: pair[0], reverse=True)]
        return ordered[: settings.youtube_items_per_category]

    group_lists = await asyncio.gather(*(load_group(c, b, ids) for c, b, ids in groups))
    combined = _interleave_news(list(group_lists), limit if limit is not None else settings.youtube_items_per_category * len(groups))
    if not combined:
        return ([], True) if configured_groups is not None else (youtube_demo(), True)
    await enrich_feed_durations(client, settings, combined)
    return combined, False


async def fetch_ytm_pinned_playlists(
    client: httpx.AsyncClient, playlists: list[tuple[str, str, str]] | None = None,
) -> tuple[list[MediaCard], bool]:
    async def load_one(card_id: str, title: str, playlist_id: str) -> tuple[MediaCard, bool]:
        image_url = f"https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80"
        ok = False
        try:
            resp = await client.get(
                "https://www.youtube.com/feeds/videos.xml",
                params={"playlist_id": playlist_id},
            )
            if resp.status_code == 200:
                m = re.search(r'<media:thumbnail\b[^>]*\burl=["\']([^"\']+)["\']', resp.text)
                if m and _safe_http_url(m.group(1)):
                    image_url = m.group(1)
                    ok = True
        except (httpx.HTTPError, ValueError):
            pass
        card = MediaCard(
            id=card_id,
            media_type=MediaType.SPOTIFY,
            title=title,
            subtitle="YouTube Music Charts",
            image_url=image_url,
            deep_link=f"https://music.youtube.com/playlist?list={playlist_id}",
            web_url=f"https://music.youtube.com/playlist?list={playlist_id}",
            badge="TOP 100",
            category="playlist",
            action_label="NGHE NHẠC",
        )
        return card, ok

    entries = PINNED_YTM_PLAYLISTS if playlists is None else playlists
    results = await asyncio.gather(*(load_one(cid, title, pid) for cid, title, pid in entries))
    return [card for card, _ in results], any(ok for _, ok in results)


def parse_ytm_new_releases_payload(payload: dict, limit: int = 20) -> list[MediaCard]:
    cards: list[MediaCard] = []
    seen: set[str] = set()

    def walk(node: object) -> None:
        if len(cards) >= limit:
            return
        if isinstance(node, dict):
            if "musicTwoRowItemRenderer" in node:
                r = node["musicTwoRowItemRenderer"]
                nav = r.get("navigationEndpoint", {})
                vid = (nav.get("watchEndpoint", {}).get("videoId") or "").strip()
                title = "".join(x.get("text", "") for x in r.get("title", {}).get("runs", [])).strip()
                sub = "".join(x.get("text", "") for x in r.get("subtitle", {}).get("runs", [])).strip()
                thumbs = (
                    r.get("thumbnailRenderer", {})
                    .get("musicThumbnailRenderer", {})
                    .get("thumbnail", {})
                    .get("thumbnails", [])
                )
                img = thumbs[-1].get("url", "") if thumbs else ""
                if title and re.fullmatch(r"[\w-]{11}", vid, re.ASCII) and vid not in seen:
                    seen.add(vid)
                    cards.append(
                        MediaCard(
                            id=f"ytm-{vid}",
                            media_type=MediaType.SPOTIFY,
                            title=html.unescape(title),
                            subtitle=html.unescape(sub) or "YouTube Music",
                            image_url=_safe_http_url(img) or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                            deep_link=f"https://music.youtube.com/watch?v={vid}",
                            web_url=f"https://music.youtube.com/watch?v={vid}",
                            badge="NEW RELEASE",
                            category="new_release",
                            action_label="NGHE NHẠC",
                        )
                    )
            elif "musicResponsiveListItemRenderer" in node:
                r = node["musicResponsiveListItemRenderer"]
                cols = r.get("flexColumns", [])
                title = (
                    "".join(
                        x.get("text", "")
                        for x in cols[0].get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {}).get("runs", [])
                    ).strip()
                    if cols
                    else ""
                )
                sub = (
                    "".join(
                        x.get("text", "")
                        for x in cols[1].get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {}).get("runs", [])
                    ).strip()
                    if len(cols) > 1
                    else ""
                )
                vid = (r.get("playlistItemData", {}).get("videoId") or "").strip()
                thumbs = (
                    r.get("thumbnail", {})
                    .get("musicThumbnailRenderer", {})
                    .get("thumbnail", {})
                    .get("thumbnails", [])
                )
                img = thumbs[-1].get("url", "") if thumbs else ""
                if title and re.fullmatch(r"[\w-]{11}", vid, re.ASCII) and vid not in seen:
                    seen.add(vid)
                    cards.append(
                        MediaCard(
                            id=f"ytm-{vid}",
                            media_type=MediaType.SPOTIFY,
                            title=html.unescape(title),
                            subtitle=html.unescape(sub) or "YouTube Music",
                            image_url=_safe_http_url(img) or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                            deep_link=f"https://music.youtube.com/watch?v={vid}",
                            web_url=f"https://music.youtube.com/watch?v={vid}",
                            badge="NEW RELEASE",
                            category="new_release",
                            action_label="NGHE NHẠC",
                        )
                    )
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(payload)
    return cards


def _parse_clock_duration(text: str) -> int | None:
    parts = [p.strip() for p in text.strip().split(":")]
    if not (2 <= len(parts) <= 3) or not all(p.isdigit() for p in parts):
        return None
    nums = [int(p) for p in parts]
    if len(nums) == 2:
        total = nums[0] * 60 + nums[1]
    else:
        total = nums[0] * 3600 + nums[1] * 60 + nums[2]
    return total or None


def _ytm_runs_text(node: dict | None) -> str:
    if not isinstance(node, dict):
        return ""
    return "".join(x.get("text", "") for x in node.get("runs", []) if isinstance(x, dict)).strip()


def parse_ytm_playlist_payload(payload: dict, limit: int = 100) -> list[MediaCard]:
    cards: list[MediaCard] = []
    seen: set[str] = set()

    def walk(node: object) -> None:
        if len(cards) >= limit:
            return
        if isinstance(node, dict):
            if "musicResponsiveListItemRenderer" in node:
                r = node["musicResponsiveListItemRenderer"]
                cols = r.get("flexColumns", [])
                title = (
                    _ytm_runs_text(cols[0].get("musicResponsiveListItemFlexColumnRenderer", {}).get("text"))
                    if cols
                    else ""
                )
                sub = (
                    _ytm_runs_text(cols[1].get("musicResponsiveListItemFlexColumnRenderer", {}).get("text"))
                    if len(cols) > 1
                    else ""
                )
                fixed_cols = r.get("fixedColumns", [])
                dur_text = (
                    _ytm_runs_text(
                        fixed_cols[0].get("musicResponsiveListItemFixedColumnRenderer", {}).get("text")
                    )
                    if fixed_cols
                    else ""
                )
                vid = (r.get("playlistItemData", {}).get("videoId") or "").strip()
                if not vid:
                    vid = (
                        r.get("overlay", {})
                        .get("musicItemThumbnailOverlayRenderer", {})
                        .get("content", {})
                        .get("musicPlayButtonRenderer", {})
                        .get("playNavigationEndpoint", {})
                        .get("watchEndpoint", {})
                        .get("videoId")
                        or ""
                    ).strip()
                thumbs = (
                    r.get("thumbnail", {})
                    .get("musicThumbnailRenderer", {})
                    .get("thumbnail", {})
                    .get("thumbnails", [])
                )
                img = thumbs[-1].get("url", "") if thumbs else ""
                if title and re.fullmatch(r"[\w-]{11}", vid, re.ASCII) and vid not in seen:
                    seen.add(vid)
                    rank = len(cards) + 1
                    cards.append(
                        MediaCard(
                            id=f"ytm-{vid}",
                            media_type=MediaType.SPOTIFY,
                            title=html.unescape(title),
                            subtitle=html.unescape(sub) or "YouTube Music",
                            duration_seconds=_parse_clock_duration(dur_text),
                            image_url=_safe_http_url(img) or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                            deep_link=f"https://music.youtube.com/watch?v={vid}",
                            web_url=f"https://music.youtube.com/watch?v={vid}",
                            badge=f"#{rank}",
                            category="playlist_track",
                            action_label="NGHE NHẠC",
                        )
                    )
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(payload)
    return cards


async def fetch_ytm_playlist_tracks(
    client: httpx.AsyncClient, playlist_id: str, limit: int = 100
) -> list[MediaCard]:
    browse_id = playlist_id if playlist_id.startswith("VL") else f"VL{playlist_id}"
    try:
        async with asyncio.timeout(8.0):
            resp = await client.post(
                "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false",
                json={
                    "context": {
                        "client": {
                            "clientName": "WEB_REMIX",
                            "clientVersion": "1.20241120.01.00",
                            "hl": "vi",
                            "gl": "VN",
                        }
                    },
                    "browseId": browse_id,
                },
                headers={
                    "User-Agent": DESKTOP_UA,
                    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
                    "Origin": "https://music.youtube.com",
                    "Referer": "https://music.youtube.com/",
                },
            )
        if resp.status_code != 200:
            return []
        return parse_ytm_playlist_payload(resp.json(), limit=limit)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, TimeoutError):
        return []


async def fetch_ytm_new_releases(client: httpx.AsyncClient, limit: int = 20) -> list[MediaCard]:
    try:
        async with asyncio.timeout(5.0):
            resp = await client.post(
                "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false",
                json={
                    "context": {
                        "client": {
                            "clientName": "WEB_REMIX",
                            "clientVersion": "1.20241120.01.00",
                            "hl": "vi",
                            "gl": "VN",
                        }
                    },
                    "browseId": "FEmusic_new_releases",
                },
                headers={
                    "User-Agent": DESKTOP_UA,
                    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
                    "Origin": "https://music.youtube.com",
                    "Referer": "https://music.youtube.com/",
                },
            )
        if resp.status_code != 200:
            return []
        return parse_ytm_new_releases_payload(resp.json(), limit=limit)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, TimeoutError):
        return []


async def fetch_youtube_music_rss(
    client: httpx.AsyncClient, settings: Settings, *, limit: int | None = None,
    playlists: list[tuple[str, str, str]] | None = None,
) -> tuple[list[MediaCard], bool]:
    (pinned, pinned_ok), releases = await asyncio.gather(
        fetch_ytm_pinned_playlists(client) if playlists is None else fetch_ytm_pinned_playlists(client, playlists),
        fetch_ytm_new_releases(client, limit=20),
    )

    tracks = releases
    if not tracks:
        channel_ids = [
            item.strip()
            for item in settings.youtube_music_channels.split(",")
            if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", item.strip())
        ]
        if channel_ids:
            async def load_channel(channel_id: str) -> list[tuple[str, MediaCard]]:
                response = await client.get(
                    "https://www.youtube.com/feeds/videos.xml",
                    params={"channel_id": channel_id},
                )
                response.raise_for_status()
                return _youtube_atom_cards(
                    response.content,
                    media_type=MediaType.SPOTIFY,
                    skip_shorts=True,
                    badge="NEW RELEASE",
                    category="new_release",
                )

            batches = await asyncio.gather(*(load_channel(cid) for cid in channel_ids[:8]), return_exceptions=True)
            merged: dict[str, tuple[str, MediaCard]] = {}
            for batch in batches:
                if isinstance(batch, BaseException):
                    continue
                for published, card in batch:
                    existing = merged.get(card.id)
                    if existing is None or published > existing[0]:
                        merged[card.id] = (published, card)
            tracks = [card for _, card in sorted(merged.values(), key=lambda pair: pair[0], reverse=True)][:20]

    if not tracks and not pinned_ok:
        return (pinned, True) if playlists is not None else (spotify_demo(), True)

    await enrich_youtube_watch_durations(client, tracks[:20])
    target_limit = limit if limit is not None else max(settings.items_per_provider, 24)
    return (pinned + tracks)[:target_limit], not bool(tracks)


def youtube_duration(value: str) -> int | None:
    match = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value)
    if not match:
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    total = days * 86400 + hours * 3600 + minutes * 60 + seconds
    return total or None


async def enrich_youtube(client: httpx.AsyncClient, settings: Settings, cards: list[MediaCard]) -> set[str]:
    blocked: set[str] = set()
    if not cards or not settings.youtube_api_key:
        return blocked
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
            if live in ("live", "upcoming"):
                blocked.add(card.id.removeprefix("yt-"))
            if live is not None:
                card.is_live = live == "live"
            card.duration_seconds = None if card.is_live or live == "upcoming" else youtube_duration(item.get("contentDetails", {}).get("duration", ""))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, TimeoutError):
        # Duration failure must not discard a usable search result.
        pass
    return blocked


async def fetch_youtube(
    client: httpx.AsyncClient, settings: Settings, *, query: str | None = None,
) -> tuple[list[MediaCard], bool]:
    if not settings.youtube_api_key:
        if query is None:
            return await fetch_youtube_news_rss(client, settings)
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
        limit = 30 if query is not None else None
        return await fetch_youtube_music_rss(client, settings, limit=limit)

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


def _detect_news_source(link: str, default_name: str, default_badge: str) -> tuple[str, str]:
    host = (urlparse(link).hostname or "").lower()
    if host == "thanhnien.vn" or host.endswith(".thanhnien.vn"):
        return "Thanh Niên", "THANH NIÊN"
    if host == "tuoitre.vn" or host.endswith(".tuoitre.vn"):
        return "Tuổi Trẻ", "TUỔI TRẺ"
    if host == "vnexpress.net" or host.endswith(".vnexpress.net"):
        return "VnExpress", "VNEXPRESS"
    return default_name, default_badge


def _interleave_news(batches: list[list[MediaCard]], limit: int) -> list[MediaCard]:
    ordered: list[MediaCard] = []
    seen: set[str] = set()
    max_len = max((len(batch) for batch in batches), default=0)
    for idx in range(max_len):
        for batch in batches:
            if idx < len(batch):
                card = batch[idx]
                if card.id not in seen:
                    seen.add(card.id)
                    ordered.append(card)
                    if len(ordered) >= limit:
                        return ordered
    return ordered


def _rss_timestamp(pub_date: str | None) -> float:
    if not pub_date:
        return 0.0
    try:
        dt = parsedate_to_datetime(pub_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except (ValueError, TypeError, OverflowError):
        return 0.0


async def fetch_homepage_top_stories(client: httpx.AsyncClient) -> list[MediaCard]:
    """Fetch the #1 top story showcased on VnExpress, Thanh Nien, and Tuoi Tre homepages."""
    async def load_home(home_url: str, src_name: str, src_badge: str) -> MediaCard | None:
        try:
            async with asyncio.timeout(5.0):
                resp = await client.get(home_url, headers={"User-Agent": DESKTOP_UA, "Accept-Language": "vi-VN,vi;q=0.9"})
            if resp.status_code != 200:
                return None
            for match in TOP_HEADLINE_RE.finditer(resp.text):
                href = urljoin(home_url, html.unescape(match.group(1)).strip())
                safe_url = _safe_http_url(href)
                title = html.unescape(TAG_RE.sub("", match.group(2))).strip()
                if not safe_url or len(title) < 12:
                    continue
                item_id = sha1(safe_url.encode(), usedforsecurity=False).hexdigest()[:14]
                return MediaCard(
                    id=f"news-{item_id}",
                    media_type=MediaType.ARTICLE,
                    title=title,
                    subtitle=src_name,
                    image_url=NEWS_IMAGE,
                    web_url=safe_url,
                    badge=f"TOP · {src_badge}",
                    category="top",
                    action_label="ĐỌC BÁO",
                )
        except (httpx.HTTPError, ValueError, TimeoutError):
            pass
        return None

    results = await asyncio.gather(*(load_home(url, name, badge) for url, name, badge in NEWS_HOMEPAGES))
    return [card for card in results if card is not None]


async def fetch_vnexpress(
    client: httpx.AsyncClient, settings: Settings, *, limit: int | None = None,
) -> tuple[list[MediaCard], bool]:
    target_limit = limit if limit is not None else settings.news_items_count
    raw_urls = [u.strip() for u in settings.news_rss_urls.split(",") if _safe_http_url(u)]
    primary = _safe_http_url(settings.vnexpress_rss_url)
    if primary and primary not in raw_urls:
        raw_urls.insert(0, primary)
    if not raw_urls:
        return news_demo(), True

    per_feed_limit = max(target_limit, 25)

    async def load_feed(rss_url: str) -> list[tuple[MediaCard, str | None]]:
        response = await client.get(rss_url, headers=RSS_HEADERS)
        response.raise_for_status()
        src_name, src_badge = _detect_news_source(rss_url, "VnExpress", "VNEXPRESS")
        return parse_vnexpress(response.content, per_feed_limit, source_name=src_name, badge=src_badge)

    feed_task = asyncio.gather(*(load_feed(url) for url in raw_urls[:6]), return_exceptions=True)
    if limit is None:
        results, top_cards = await asyncio.gather(feed_task, fetch_homepage_top_stories(client))
    else:
        results = await feed_task
        top_cards = []

    raw_batches = [batch for batch in results if isinstance(batch, list) and batch]
    if not raw_batches and not top_cards:
        return news_demo(), True

    seen_urls: set[str] = {card.web_url for card in top_cards}
    seen_ids: set[str] = {card.id for card in top_cards}

    per_source_batches: list[list[MediaCard]] = []
    for batch in raw_batches:
        dated: list[tuple[float, int, MediaCard]] = []
        for idx, (card, pub_date) in enumerate(batch):
            if card.web_url in seen_urls or card.id in seen_ids:
                continue
            seen_urls.add(card.web_url)
            seen_ids.add(card.id)
            card.category = "latest"
            dated.append((_rss_timestamp(pub_date), -idx, card))
        dated.sort(key=lambda row: (row[0], row[1]), reverse=True)
        if dated:
            per_source_batches.append([row[2] for row in dated])

    remaining_slots = max(0, target_limit - len(top_cards))
    latest_cards = _interleave_news(per_source_batches, remaining_slots)
    cards = top_cards + latest_cards
    if not cards:
        return news_demo(), True
    if target_limit <= 35:
        await enrich_article_durations(client, cards)
    return cards, False


def parse_vnexpress(
    content: bytes,
    limit: int,
    *,
    source_name: str = "VnExpress",
    badge: str = "VNEXPRESS",
) -> list[tuple[MediaCard, str | None]]:
    root = ET.fromstring(content)
    if root.tag != "rss" or root.find("channel") is None:
        raise ValueError("Unexpected RSS document")
    entries = []
    for item in root.findall("./channel/item")[:limit]:
        title = html.unescape(item.findtext("title") or f"Tin mới {source_name}").strip()
        link = _safe_http_url(item.findtext("link"))
        description_html = html.unescape(item.findtext("description") or "")
        image_match = IMAGE_RE.search(description_html)
        if not link:
            continue
        image_url = _safe_http_url(image_match.group(1)) if image_match else None
        if not image_url:
            enclosure = item.find("enclosure")
            if enclosure is not None:
                image_url = _safe_http_url(enclosure.attrib.get("url"))
        if not image_url:
            media_el = item.find(f"{MEDIA_NS}content") or item.find(f"{MEDIA_NS}thumbnail")
            if media_el is not None:
                image_url = _safe_http_url(media_el.attrib.get("url"))
        src_name, src_badge = _detect_news_source(link, source_name, badge)
        item_id = sha1(link.encode(), usedforsecurity=False).hexdigest()[:14]
        card = MediaCard(
            id=f"news-{item_id}", media_type=MediaType.ARTICLE, title=title,
            subtitle=src_name, description=TAG_RE.sub("", description_html).strip() or None,
            image_url=image_url or NEWS_IMAGE, web_url=link,
            badge=src_badge, action_label="ĐỌC BÁO",
        )
        entries.append((card, item.findtext("pubDate")))
    return entries
