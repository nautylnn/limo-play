import asyncio
from copy import deepcopy
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import feed
from app.access import ServerMetrics, create_access_router
from app.account_store import AccountStore
from app.models import MediaCard
from app.settings import Settings

PASSWORD = "example-password"
ADMIN_ROUTE = "/api/v1/admin/catalog"
ITEM = {
    "id": "test-video", "mediaType": "youtube", "title": "Test video", "subtitle": "Test channel",
    "imageUrl": "", "webUrl": "https://www.youtube.com/watch?v=3fumBcKC6RE",
    "badge": "YOUTUBE", "actionLabel": "Watch",
}


@pytest.fixture
def system(tmp_path):
    settings = Settings(account_db_path=str(tmp_path / "limoplay.sqlite3"))
    store = AccountStore(settings)
    store.initialize()
    store.create_account("owner", PASSWORD, "admin")
    app = FastAPI()
    app.include_router(create_access_router(settings, store, ServerMetrics(), feed_service=feed.FeedService(settings, store)))
    with TestClient(app, base_url="https://testserver") as client:
        yield client, store, settings


def login(client, username):
    response = client.post("/api/v1/auth/login", json={"username": username, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["token"]}


def register(client, username):
    response = client.post("/api/v1/auth/register", json={
        "username": username, "password": PASSWORD, "role": "admin",
    })
    assert response.status_code == 201
    assert response.json()["role"] == "user"
    return login(client, username)


def test_guest_user_and_admin_permissions(system):
    client, _, _ = system
    assert client.get("/api/v1/catalog").status_code == 200
    assert client.get("/api/v1/me").status_code == 401
    assert client.get(ADMIN_ROUTE).status_code == 401
    user = register(client, "viewer")
    assert client.get(ADMIN_ROUTE, headers=user).status_code == 403
    assert client.put(ADMIN_ROUTE, headers=user, json={}).status_code == 403
    assert client.get("/api/v1/admin/resources", headers=user).status_code == 403
    admin = login(client, "owner")
    assert client.get(ADMIN_ROUTE, headers=admin).status_code == 200
    assert client.get("/api/v1/admin/resources", headers=admin).json()["databaseBytes"] > 0
    assert client.get("/admin").status_code == 200
    assert client.get("/admin/app.js").status_code == 200
    assert client.post("/api/v1/auth/logout", headers=admin).status_code == 204
    assert client.get(ADMIN_ROUTE, headers=admin).status_code == 401
    assert client.get("http://testserver/api/v1/auth/config").status_code == 403


def test_preferences_and_favorites_are_isolated_and_persist(system):
    client, store, settings = system
    first = register(client, "viewer")
    second = register(client, "other")
    assert client.put("/api/v1/me/preferences", headers=first, json={"group": "news", "value": "tuoitre"}).status_code == 204
    assert client.put("/api/v1/me/preferences", headers=first, json={"group": "video", "value": "missing"}).status_code == 422
    for _ in range(2):
        assert client.put("/api/v1/me/favorites", headers=first, json={"item": ITEM, "liked": True}).status_code == 204
    first_profile = client.get("/api/v1/me", headers=first).json()
    assert len(first_profile["favorites"]) == 1
    assert first_profile["preferences"] == {"news": "tuoitre"}
    assert client.get("/api/v1/me", headers=second).json()["favorites"] == []
    assert AccountStore(settings).profile("viewer")["preferences"] == {"news": "tuoitre"}
    assert client.put("/api/v1/me/favorites", headers=first, json={"item": ITEM, "liked": False}).status_code == 204
    assert store.profile("viewer")["favorites"] == []


def test_published_catalog_updates_categories_sources_and_cached_feed(system, monkeypatch):
    client, store, settings = system
    admin = login(client, "owner")
    original = client.get(ADMIN_ROUTE, headers=admin).json()
    draft = deepcopy(original)
    draft["videoCategories"].insert(0, {"id": "gaming", "labelVi": "Trò chơi", "labelEn": "Gaming"})
    draft["videoChannels"][0]["categoryId"] = "gaming"
    draft["videoCategories"][-1]["enabled"] = False
    draft["musicPlaylists"][0]["title"] = "Chart updated"
    saved = client.put(ADMIN_ROUTE, headers=admin, json=draft)
    assert saved.status_code == 200, saved.text
    assert client.put(ADMIN_ROUTE, headers=admin, json=original).status_code == 409
    assert [item["id"] for item in client.get("/api/v1/catalog").json()["videoCategories"]] == ["gaming", "news", "esports"]
    assert AccountStore(settings).read_catalog().revision == 1

    async def youtube(_client, _settings, *, configured_groups):
        assert configured_groups[0][0] == "gaming"
        assert configured_groups[0][2][0] == draft["videoChannels"][0]["id"]
        return [MediaCard.model_validate({**ITEM, "category": "gaming"})], False

    async def music(_client, _settings, *, playlists, limit):
        assert limit >= len(playlists)
        return [MediaCard.model_validate({
            **ITEM, "id": card_id, "title": title, "mediaType": "spotify",
            "category": "playlist", "webUrl": f"https://music.youtube.com/playlist?list={pid}",
        }) for card_id, title, pid in playlists], False

    async def news(_client, _settings):
        return [], False

    monkeypatch.setattr(feed, "fetch_youtube_news_rss", youtube)
    monkeypatch.setattr(feed, "fetch_youtube_music_rss", music)
    monkeypatch.setattr(feed, "fetch_vnexpress", news)
    monkeypatch.setattr(feed, "time", SimpleNamespace(monotonic=lambda: 10.0))
    service = feed.FeedService(settings, store)
    result = asyncio.run(service.get_feed())
    assert result.sections[0].items[0].category == "gaming"
    assert result.sections[1].items[0].title == "Chart updated"
    assert result.sections[1].items[0].category_id == "charts"
    revision = saved.json()
    revision["musicPlaylists"][0]["enabled"] = False
    assert client.put(ADMIN_ROUTE, headers=admin, json=revision).status_code == 200
    result = asyncio.run(service.get_feed())
    assert "Chart updated" not in {card.title for card in result.sections[1].items}
    assert asyncio.run(service.get_music_playlist(revision["musicPlaylists"][0]["id"])) is None


def test_http_account_access_is_opt_in_and_private(system):
    _, store, settings = system
    demo_settings = settings.model_copy(update={"allow_insecure_lan_auth": True})
    app = FastAPI()
    app.include_router(create_access_router(demo_settings, store, ServerMetrics()))
    private = TestClient(app, base_url="http://192.168.1.50:8000", client=("192.168.1.30", 45000))
    assert private.get("/api/v1/auth/config").status_code == 200
    assert login(private, "owner")
    public = TestClient(app, base_url="http://192.168.1.50:8000", client=("8.8.8.8", 45000))
    assert public.get("/api/v1/auth/config").status_code == 403


def test_draft_preview_publishing_conflict_and_rollback(system):
    client, store, settings = system
    admin = login(client, "owner")
    store.create_account("editor", PASSWORD, "admin")
    other = login(client, "editor")
    user = register(client, "viewer")
    baseline = client.get(ADMIN_ROUTE, headers=admin).json()
    draft_route = ADMIN_ROUTE + "/draft"
    history = ADMIN_ROUTE + "/history"
    assert client.get(draft_route, headers=user).status_code == 403
    assert client.get(history, headers=user).status_code == 403
    assert client.get("/api/v1/admin/sources", headers=user).status_code == 403
    assert client.get("/api/v1/admin/metrics", headers=user).status_code == 403

    draft = deepcopy(baseline)
    draft["musicCategories"][0]["labelVi"] = "Nhạc được tuyển chọn"
    assert client.put(draft_route, json=draft, headers=admin).status_code == 204
    assert client.get(draft_route, headers=other).json() is None
    assert AccountStore(settings).read_draft("owner").music_categories[0].label_vi == "Nhạc được tuyển chọn"
    assert client.get("/api/v1/catalog").json()["revision"] == baseline["revision"]

    result = client.put(ADMIN_ROUTE, json=draft, headers=admin)
    assert result.status_code == 200, result.text
    assert client.get(draft_route, headers=admin).json() is None
    revision = result.json()["revision"]
    assert client.put(ADMIN_ROUTE, json=baseline, headers=other).status_code == 409
    assert client.post(history + "/0/restore", json={"expectedRevision": 0}, headers=other).status_code == 409
    restored = client.post(history + "/0/restore", json={"expectedRevision": revision}, headers=other)
    assert restored.status_code == 200, restored.text
    assert restored.json() == {**baseline, "revision": revision + 1}
    audit = client.get(history, headers=admin).json()
    assert [(row["action"], row["actor"]) for row in audit] == [
        ("restore", "editor"), ("publish", "owner"), ("baseline", None),
    ]
    assert audit[0]["restoredFrom"] == 0
    assert client.get(history + "?before=1", headers=admin).json() == [audit[-1]]


def test_trends_bucket_status_and_route_group(monkeypatch):
    from app import access

    monkeypatch.setattr(access, "time", lambda: 60)
    metrics = ServerMetrics()
    metrics.record(200, 0.09, "/api/v1/feed")
    metrics.record(503, 0.6, "/api/v1/feed")
    metrics.record(200, 0.035, "/api/v1/search")
    monkeypatch.setattr(access, "time", lambda: 90)
    trend = metrics.trends()["groups"]
    assert trend["feed"][-1] == {
        "timestamp": 60, "requests": 2, "requestRate": 2 / 30,
        "serverErrorPercent": 50, "p95Ms": 700, "p95AboveRange": False,
    }
    assert trend["all"][-1]["requests"] == 3
    assert trend["search"][-1]["p95Ms"] == 50


def test_admin_duration_cache_permissions(system):
    client, store, settings = system
    path = "/api/v1/admin/video-cache"
    user = register(client, "viewer")
    assert client.get(path).status_code == 401
    assert client.post(path + "/clear", headers=user).status_code == 403
    admin = login(client, "owner")
    assert client.get(path, headers=admin).json()["disk"] == 0
    assert client.post(path + "/clear", headers=admin).status_code == 204
    assert client.get("/api/v1/me", headers=user).status_code == 200
