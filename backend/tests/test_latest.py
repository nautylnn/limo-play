import asyncio

import httpx
from fastapi.testclient import TestClient

from app import main
from app.latest import LatestService
from app.models import MediaType
from app.settings import Settings

VIDEO_FEED = b"""
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <entry><yt:videoId>M7lc1UVf-VE</yt:videoId><title>Older</title>
    <published>2026-11-06T06:00:00+00:00</published></entry>
  <entry><yt:videoId>aqz-KE-bpKQ</yt:videoId><title>Newer</title>
    <published>2026-11-07T06:00:00+00:00</published></entry>
</feed>
"""
NEWS_FEED = b"""
<rss><channel><item><title>News</title><link>https://vnexpress.net/article</link>
<pubDate>Sat, 07 Nov 2026 10:00:00 +0700</pubDate></item></channel></rss>
"""


def test_latest_endpoint_keeps_previous_source_data_when_one_provider_fails(monkeypatch):
    settings = Settings(
        spotify_client_id="", spotify_client_secret="",
        latest_youtube_channels="UCvqRdlKsE5Q8mf8YXbdIJLw,UCabcdefghijklmnopqrstuv",
    )
    service = LatestService(settings)
    fail_news = False

    def handler(request):
        if request.url.host == "www.youtube.com":
            return httpx.Response(200, content=VIDEO_FEED)
        return httpx.Response(503) if fail_news else httpx.Response(200, content=NEWS_FEED)

    async def run():
        nonlocal fail_news
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            await service.refresh(client)
            old_news = service.snapshot.sources[MediaType.ARTICLE]
            assert old_news.items[0].published_at == "2026-11-07T03:00:00+00:00"
            fail_news = True
            await service.refresh(client)
            new_news = service.snapshot.sources[MediaType.ARTICLE]
            assert new_news.last_success_at == old_news.last_success_at
            assert new_news.items == old_news.items
            diagnostics = service.diagnostics()
            rss = [row for row in diagnostics["sources"] if row["group"] == "article"]
            assert rss and all(row["status"] == "stale" and row["itemCount"] for row in rss)
            assert all(row["lastSuccessAt"] and "://" not in row["label"] for row in rss)

    asyncio.run(run())
    monkeypatch.setattr(main, "latest_service", service)

    async def idle():
        await asyncio.Event().wait()

    # The endpoint must only read the cached snapshot.
    monkeypatch.setattr(service, "run", idle)
    with TestClient(main.app) as client:
        result = client.get("/api/v1/latest")

    assert result.status_code == 200
    assert result.json()["checkedAt"]
    sources = result.json()["sources"]
    assert sources["article"]["status"] == "stale"
    assert sources["spotify"]["status"] == "ready"
    assert sources["spotify"]["items"][0]["card"]["badge"] == "NEW RELEASE"
    assert sources["youtube"]["status"] == "ready"
    assert [item["card"]["title"] for item in sources["youtube"]["items"]] == ["Newer", "Older"]


def test_spotify_preserves_date_precision_and_respects_retry_after():
    service = LatestService(Settings(
        spotify_client_id="test-id", spotify_client_secret="test-secret",
        vnexpress_rss_url="", latest_youtube_channels="", latest_spotify_artists="5dfZ5uSmzR7VQK0udbAVpf",
    ))
    album_calls = 0
    token_calls = 0

    def handler(request):
        nonlocal album_calls, token_calls
        if request.url.host == "accounts.spotify.com":
            token_calls += 1
            return httpx.Response(200, json={"access_token": "test-token"})
        album_calls += 1
        assert request.headers["authorization"] == "Bearer test-token"
        assert request.url.params["include_groups"] == "album,single"
        if album_calls > 1:
            return httpx.Response(429, headers={"Retry-After": "600"})
        return httpx.Response(200, json={"items": [{
            "id": "1V77kA4O1MlAUwfyBONfp1", "name": "A release", "release_date": "2026-11",
            "release_date_precision": "month", "artists": [{"name": "An artist"}],
        }]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            for _ in range(3):
                await service.refresh(client)

    asyncio.run(run())
    source = service.snapshot.sources[MediaType.SPOTIFY]
    assert source.status == "stale"
    assert source.items[0].published_at == "2026-11"
    assert source.items[0].card.web_url == "https://open.spotify.com/album/1V77kA4O1MlAUwfyBONfp1"
    assert album_calls == token_calls == 2
