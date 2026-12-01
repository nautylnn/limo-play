from fastapi.testclient import TestClient

from app.main import app
from app.models import MediaCard, MediaType


client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_media_card_uses_mobile_contract() -> None:
    card = MediaCard(
        id="x", media_type=MediaType.YOUTUBE, title="T", subtitle="S",
        image_url="https://example.com/image.jpg", deep_link="vnd.youtube://watch?v=x",
        web_url="https://youtube.com/watch?v=x", badge="YOUTUBE", action_label="XEM VIDEO",
    )
    payload = card.model_dump(mode="json", by_alias=True)
    assert payload["mediaType"] == "youtube"
    assert payload["deepLink"].startswith("vnd.youtube://")
    assert "media_type" not in payload


def test_openapi_has_feed_endpoint() -> None:
    schema = client.get("/openapi.json").json()
    assert "/api/v1/feed" in schema["paths"]
