import httpx
import pytest
from fastapi.testclient import TestClient

from app import main, search
from app.models import MediaType
from app.settings import Settings


@pytest.fixture
def api(monkeypatch):
    settings = Settings(
        youtube_api_key="test-key", spotify_client_id="test-id", spotify_client_secret="test-secret",
    )
    monkeypatch.setattr(main, "search_service", search.SearchService(settings))
    with TestClient(main.app) as client:
        yield client


def upstream(monkeypatch, handler):
    real_client = httpx.AsyncClient

    def client(**kwargs):
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(search.httpx, "AsyncClient", client)


def test_video_query_uses_provider_once_and_preserves_empty_results(api, monkeypatch):
    queries = []

    def handler(request):
        params = request.url.params
        if request.url.path.endswith('/videos'):
            return httpx.Response(200, json={"items": [{"id": "M7lc1UVf-VE", "contentDetails": {"duration": "PT3M"}}]})
        assert params["type"] == "video"
        assert params["videoEmbeddable"] == "true"
        queries.append(params["q"])
        items = [] if params["q"] == "no match" else [
            {"id": {"videoId": "M7lc1UVf-VE"}, "snippet": {"title": "Example video"}},
        ]
        return httpx.Response(200, json={"items": items})

    upstream(monkeypatch, handler)
    for _ in range(2):
        response = api.get("/api/v1/search", params={"category": "youtube", "q": "  Dota  2  "})
        assert response.status_code == 200
        assert response.json()["items"][0]["mediaType"] == "youtube"
        assert response.json()["items"][0]["durationSeconds"] == 180
    empty = api.get("/api/v1/search", params={"category": "youtube", "q": "no match"})
    assert empty.json() == {"items": [], "scope": "provider"}
    assert queries == ["Dota 2", "no match"]


def test_music_returns_tracks_and_playlists(api, monkeypatch):
    def handler(request):
        if request.url.host == "accounts.spotify.com":
            return httpx.Response(200, json={"access_token": "test-token"})
        assert request.url.params["q"] == "V-Pop"
        assert request.url.params["type"] == "track,playlist"
        return httpx.Response(200, json={
            "tracks": {"items": [{"id": "11dFghVXANMlKmJXsNCbNl", "name": "Track", "duration_ms": 180500, "artists": [{"name": "Artist"}]}]},
            "playlists": {"items": [None, {"id": "37i9dQZF1DXcBWIGoYBM5M", "name": "Playlist"}]},
        })

    upstream(monkeypatch, handler)
    result = api.get("/api/v1/search", params={"category": "spotify", "q": "V-Pop"}).json()
    assert result["scope"] == "provider"
    assert [item["mediaType"] for item in result["items"]] == ["spotify", "spotify"]
    assert [item["deepLink"].split(":")[1] for item in result["items"]] == ["track", "playlist"]
    assert result["items"][0]["durationSeconds"] == 180.5
    assert result["items"][1]["durationSeconds"] is None


def test_news_ignores_accents_and_reuses_rss_snapshot(api, monkeypatch):
    calls = []

    def handler(request):
        calls.append(request.url)
        return httpx.Response(200, content=(
            "<rss><channel><item><title>Đường phố Hà Nội</title>"
            "<link>https://vnexpress.net/article</link></item></channel></rss>"
        ).encode())

    upstream(monkeypatch, handler)
    response = api.get("/api/v1/search", params={"category": "article", "q": "duong ha noi"})
    assert response.json()["items"][0]["title"] == "Đường phố Hà Nội"
    calls_after_first = len(calls)
    assert calls_after_first >= 1
    empty = api.get("/api/v1/search", params={"category": "article", "q": "đá bóng"})
    assert empty.json() == {"items": [], "scope": "rss"}
    assert len(calls) == calls_after_first


def test_provider_failure_is_labelled_and_only_matches_own_category(api, monkeypatch):
    upstream(monkeypatch, lambda _: httpx.Response(429))
    result = api.get("/api/v1/search", params={"category": MediaType.YOUTUBE.value, "q": "viet nam"}).json()
    assert result["scope"] == "demo"
    assert [item["id"] for item in result["items"]] == ["yt-demo-1"]


@pytest.mark.parametrize("category, query", [("all", "news"), ("article", "   "), ("spotify", "x" * 101)])
def test_invalid_search_requests(api, category, query):
    assert api.get("/api/v1/search", params={"category": category, "q": query}).status_code == 422
