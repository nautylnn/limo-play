import asyncio

import httpx
import pytest

from app import providers
from app.settings import Settings


@pytest.mark.parametrize("key", [None, "fixture-key"])
def test_large_rss_video_feed_and_cache(monkeypatch, key):
    monkeypatch.setattr(providers, "_video_lengths", providers.OrderedDict())
    batches = []
    probes = []
    ids = [f"Vid{i:08d}" for i in range(60)]

    def respond(request):
        if request.url.path == "/feeds/videos.xml":
            group = int(request.url.params["channel_id"][-1])
            entries = "".join(
                f"<entry><yt:videoId>{vid}</yt:videoId><title>Clip</title></entry>"
                for vid in ids[group*10:group*10+10]
            )
            return httpx.Response(200, text=f'<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">{entries}</feed>')
        if request.url.host == "www.googleapis.com":
            batch = request.url.params["id"].split(",")
            batches.append(len(batch))
            return httpx.Response(200, json={"items": [
                {"id": vid, "snippet": {"liveBroadcastContent": "none"},
                 "contentDetails": {"duration": "PT3M"}}
                for vid in batch if vid != ids[0]
            ]})
        vid = request.url.params["v"]
        probes.append(vid)
        return httpx.Response(200, text='"lengthSeconds":"9","videoDetails":{"videoId":"' + vid + '","lengthSeconds":"180"}')

    async def verify():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            for _ in range(2):
                cards, demo = await providers.fetch_youtube_news_rss(
                    client, Settings(youtube_api_key=key, youtube_items_per_category=10),
                    configured_groups=[(str(i), "TEST", ["UC" + str(i)*22]) for i in range(6)],
                )
                assert not demo and len(cards) == 60
                assert all(c.duration_seconds == 180 for c in cards)

    asyncio.run(verify())
    assert batches == ([50, 10] if key else [])
    assert sorted(probes) == ([ids[0]] if key else ids)


def test_live_upcoming_and_failed_probe_are_excluded(monkeypatch):
    monkeypatch.setattr(providers, "_video_lengths", providers.OrderedDict())
    cards = [providers.youtube_demo()[0].model_copy(update={
        "id": f"yt-Vid{i:08d}", "duration_seconds": None, "is_live": False,
    }) for i in range(3)]
    probes = []

    def respond(request):
        if request.url.host == "www.googleapis.com":
            return httpx.Response(200, json={"items": [
                {"id": f"Vid{i:08d}", "snippet": {"liveBroadcastContent": state}}
                for i, state in enumerate(["live", "upcoming"])
            ]})
        probes.append(request.url.params["v"])
        return httpx.Response(503)

    async def verify():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            await providers.enrich_feed_durations(client, Settings(youtube_api_key="test"), cards)

    asyncio.run(verify())
    assert cards[0].is_live
    assert all(c.duration_seconds is None for c in cards)
    assert probes == ["Vid00000002"]