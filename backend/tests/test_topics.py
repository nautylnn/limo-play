from fastapi.testclient import TestClient

from app import main
from app.models import MediaType, SearchResponse


def test_editorial_catalog_has_twenty_unique_topics_with_three_source_queries():
    with TestClient(main.app) as client:
        response = client.get("/api/v1/topics")

    assert response.status_code == 200
    data = response.json()
    assert data["reviewedOn"] == "2026-11-07"
    topics = data["topics"]
    assert len({topic["id"] for topic in topics}) == len(topics) >= 20
    for topic in topics:
        assert set(topic["queries"]) == {kind.value for kind in MediaType}
        assert all(2 <= len(query) <= 100 for query in topic["queries"].values())
        assert topic["referenceUrl"].startswith("https://")


def test_topic_search_uses_provider_specific_queries_and_preserves_scope(monkeypatch):
    queries = {}

    async def search(kind, query):
        queries[kind.value] = query
        return SearchResponse(items=[], scope="rss" if kind == MediaType.ARTICLE else "demo")

    monkeypatch.setattr(main.search_service, "search", search)
    with TestClient(main.app) as client:
        result = client.get("/api/v1/topics/worlds-2026/content")
        missing = client.get("/api/v1/topics/unknown/content")

    assert result.status_code == 200
    assert queries == main.topics_by_id["worlds-2026"].queries
    assert result.json()["sources"] == {
        "article": {"items": [], "scope": "rss"},
        "spotify": {"items": [], "scope": "demo"},
        "youtube": {"items": [], "scope": "demo"},
    }
    assert missing.status_code == 404
