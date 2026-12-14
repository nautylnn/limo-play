"""Isolated API with offline provider responses and pre-authenticated test accounts."""
import asyncio
import base64
import hashlib
import os
import time

from uvicorn import run

from app import feed, search
from app.main import account_store, app, feed_service, search_service
from app.models import MediaCard, MediaType
from app.providers import PINNED_YTM_PLAYLISTS

USERS = 1000
DELAY_SECONDS = int(os.environ.get("LOAD_PROVIDER_DELAY_MS", "15")) / 1000
if not 0 <= DELAY_SECONDS <= 4:
    raise ValueError("LOAD_PROVIDER_DELAY_MS must be between 0 and 4000")


def item(kind):
    return MediaCard(
        id="fixture", media_type=kind, title="Load fixture", subtitle="Limo Play",
        image_url="", web_url="https://www.youtube.com/watch?v=M7lc1UVf-VE",
        badge="TEST", action_label="Open", duration_seconds=95,
    )


async def video(*args, **kwargs):
    await asyncio.sleep(DELAY_SECONDS)
    return [item(MediaType.YOUTUBE)], False


async def music(*args, **kwargs):
    await asyncio.sleep(DELAY_SECONDS)
    return [item(MediaType.SPOTIFY)], False


async def news(*args, **kwargs):
    await asyncio.sleep(DELAY_SECONDS)
    return [], False


async def playlist(*args, **kwargs):
    await asyncio.sleep(DELAY_SECONDS)
    return [item(MediaType.SPOTIFY)]


@app.get("/load-fixture", include_in_schema=False)
async def fixture():
    return {"mode": "isolated", "users": USERS, "providerDelayMs": round(DELAY_SECONDS * 1000), "playlistId": PINNED_YTM_PLAYLISTS[0][2]}


@app.get("/load-cache", include_in_schema=False)
async def cache_stats():
    return {route: {"hit": svc.hits, "miss": svc.fills}
            for route, svc in (("feed", feed_service), ("search", search_service))}


if __name__ == "__main__":
    account_store.initialize()
    with account_store.connection() as db:
        for i in range(1, USERS + 1):
            username = f"bench_{i}"
            token = base64.urlsafe_b64encode(hashlib.sha256(username.encode()).digest()).decode().rstrip("=")
            db.execute("INSERT OR IGNORE INTO accounts(username, role, salt, password_hash) VALUES(?,?,?,?)",
                       (username, "user", b"", b""))
            db.execute("INSERT OR REPLACE INTO sessions VALUES(?,?,?)",
                       (account_store.token_key(token), username, int(time.time()) + 3600))
    feed.fetch_youtube = feed.fetch_youtube_news_rss = search.fetch_youtube = video
    feed.fetch_spotify = feed.fetch_youtube_music_rss = music
    feed.fetch_vnexpress = news
    feed.fetch_ytm_playlist_tracks = playlist
    run(app, host="0.0.0.0", port=8000, access_log=False)
