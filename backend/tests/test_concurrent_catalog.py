import asyncio

from app import feed, search
from app.models import MediaType
from app.settings import Settings


def test_parallel_search_with_shared_client_and_duplicate_keys(monkeypatch):
    clients = []
    active = peak = 0

    async def provider(client, settings, query):
        nonlocal active, peak
        clients.append(client)
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0)
        active -= 1
        return [], False

    monkeypatch.setattr(search, "fetch_youtube", provider)

    async def check():
        service = search.SearchService(Settings(search_concurrency=2))
        try:
            await asyncio.gather(*(service.search(MediaType.YOUTUBE, str(i % 5)) for i in range(40)))
            assert peak == 2 and len(set(clients)) == 1
            assert service.fills == len(clients) == 5
            assert service.hits == 35
        finally:
            await service.close()
        assert clients[0].is_closed

    asyncio.run(check())


def test_cold_feed_and_playlist_share_load(monkeypatch):
    calls = []

    async def source(*args, **kwargs):
        await asyncio.sleep(0)
        return [], False

    async def playlist(*args, **kwargs):
        calls.append(1)
        await asyncio.sleep(0)
        return search.youtube_demo()[:1]

    for name in ("fetch_youtube", "fetch_vnexpress", "fetch_spotify"):
        monkeypatch.setattr(feed, name, source)
    monkeypatch.setattr(feed, "fetch_ytm_playlist_tracks", playlist)

    async def check():
        service = feed.FeedService(Settings())
        await asyncio.gather(*(service.get_feed() for _ in range(50)))
        assert (service.fills, service.hits) == (1, 49)
        pid = feed.PINNED_YTM_PLAYLISTS[0][2]
        await asyncio.gather(*(service.get_music_playlist(pid) for _ in range(20)))
        assert len(calls) == 1

    asyncio.run(check())


def test_shared_sqlite_rollback_and_account_isolation(tmp_path):
    import pytest
    from app.account_store import AccountStore

    store = AccountStore(Settings(account_db_path=str(tmp_path / "users.db")))
    store.initialize()
    store.open()
    try:
        with store.connection() as db:
            db.executemany("INSERT INTO accounts(username,role,salt,password_hash) VALUES(?,?,?,?)",
                           [(str(i), "user", b"", b"") for i in range(10)])
        with pytest.raises(ValueError):
            with store.connection() as db:
                db.execute("DELETE FROM accounts")
                raise ValueError("rollback")
        card = search.youtube_demo()[0]

        async def update(i):
            name = str(i)
            item = card.model_copy(update={"id": name})
            await store.enqueue_favorite(name, item, True)
            await store.enqueue_favorite(name, item, True)
            assert [v.id for v in store.profile(name)["favorites"]] == [name]

        async def exercise():
            await asyncio.gather(*(update(i) for i in range(10)))

        asyncio.run(exercise())
    finally:
        store.close()


def test_search_eviction(monkeypatch):
    async def provider(*args, **kwargs):
        return [], False

    monkeypatch.setattr(search, "fetch_youtube", provider)

    async def check():
        service = search.SearchService(Settings(search_cache_entries=2))
        try:
            for query in ("AA", "BB", "AA", "CC", "BB"):
                await service.search(MediaType.YOUTUBE, query)
            assert (service.hits, service.fills) == (1, 4)
        finally:
            await service.close()

    asyncio.run(check())


def test_batch_rejects_only_account_at_limit(tmp_path, monkeypatch):
    from app import account_store

    monkeypatch.setattr(account_store, "MAX_FAVORITES", 1)
    store = account_store.AccountStore(Settings(account_db_path=str(tmp_path / "limits.db")))
    store.initialize()
    with store.connection() as db:
        db.executemany("INSERT INTO accounts(username,role,salt,password_hash) VALUES(?,?,?,?)",
                       [(name, "user", b"", b"") for name in ("a", "b")])
    card = search.youtube_demo()[0]

    async def check():
        results = await asyncio.gather(
            store.enqueue_favorite("a", card, True),
            store.enqueue_favorite("a", card.model_copy(update={"id": "other"}), True),
            store.enqueue_favorite("b", card, True),
            return_exceptions=True,
        )
        assert results[0] is results[2] is None
        assert isinstance(results[1], account_store.Conflict)
        for name in ("a", "b"):
            assert [c.id for c in store.profile(name)["favorites"]] == [card.id]

    asyncio.run(check())
