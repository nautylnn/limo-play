import asyncio
from types import SimpleNamespace


from app import duration_cache, providers
from app.duration_cache import DurationCache
from app.settings import Settings


def test_expiry_lru_and_clear(tmp_path, monkeypatch):
    clock = [100]
    monkeypatch.setattr(duration_cache, "time", SimpleNamespace(time=lambda: clock[0]))
    cache = DurationCache(tmp_path / "cache.db", Settings())
    assert cache.disk("save", {str(i): 60 for i in range(5000)}) == 5000
    clock[0] += 1
    cache.disk("touch", ["0"])
    clock[0] += 1
    assert cache.disk("save", {"5000": 90}) == 5000
    assert set(cache.disk("get", ["0", "1", "5000"])) == {"0", "5000"}
    clock[0] += duration_cache.TTL - 1
    assert cache.disk("cleanup") == 1
    assert cache.disk("clear") == 0


def test_retry_updates_feed_and_restart_uses_disk(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(providers, "_watch_resume", 0)

    async def probe(client, cards):
        calls.append(len(cards))
        if len(calls) == 2:
            cards[0].duration_seconds = 180
    monkeypatch.setattr(providers, "enrich_youtube_watch_durations", probe)
    def card():
        return providers.youtube_demo()[0].model_copy(update={
            "id": "yt-abcdefghijk", "duration_seconds": None, "is_live": False})
    async def check():
        cache = DurationCache(tmp_path / "cache.db", Settings(youtube_api_key=None))
        worker = asyncio.create_task(cache.worker())
        try:
            await asyncio.sleep(.05)
            first = card()
            await cache.resolve(None, [first])
            assert first.duration_seconds is None
            for _ in range(60):
                if (await cache.stats())["disk"]:
                    break
                await asyncio.sleep(.1)
            assert first.duration_seconds == 180
            second = DurationCache(cache.path, cache.settings)
            clone = card()
            await second.resolve(None, [clone])
            assert clone.duration_seconds == 180 and second.hits == 1
            assert calls == [1, 1]
            await second.clear()
            assert (await second.stats())["disk"] == 0 and not second.ram
        finally:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)
    asyncio.run(check())


def test_watch_rate_limit_pauses_requests(monkeypatch):
    import httpx
    monkeypatch.setattr(providers, "_watch_resume", 0)
    calls = []

    def limited(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "120"})

    async def verify():
        card = providers.youtube_demo()[0].model_copy(update={
            "id": "yt-abcdefghijk", "duration_seconds": None, "is_live": False})
        async with httpx.AsyncClient(transport=httpx.MockTransport(limited)) as client:
            for _ in range(2):
                await providers.enrich_youtube_watch_durations(client, [card])
        assert 0 < providers.watch_wait() <= 120
        assert len(calls) == 1 and card.duration_seconds is None

    asyncio.run(verify())


def test_legacy_and_new_expiry_after_restart(tmp_path, monkeypatch):
    import sqlite3

    day = 86400
    path = tmp_path / "legacy.db"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE durations(id TEXT PRIMARY KEY, seconds REAL, expires REAL, used REAL)")
    db.execute("INSERT INTO durations VALUES ('old', 123, ?, 0)", (7 * day,))
    db.commit()
    db.close()
    clock = [day]
    monkeypatch.setattr(duration_cache, "time", SimpleNamespace(time=lambda: clock[0]))
    cache = DurationCache(path, Settings())
    assert cache.disk("cleanup") == 1
    cache.disk("save", {"new": 45})
    restarted = DurationCache(path, Settings())
    assert restarted.disk("get", ["old", "new"]) == {
        "old": (123, 30 * day), "new": (45, 31 * day)
    }
    clock[0] = 30 * day
    assert restarted.disk("cleanup") == 1
    clock[0] += day
    assert restarted.disk("cleanup") == 0
