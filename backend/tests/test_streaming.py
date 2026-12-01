from urllib.parse import urljoin
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
from app.streaming import signer


@pytest.fixture
def client():
    with TestClient(app) as instance:
        yield instance


def auth(client):
    token = client.post("/api/v2/auth/device", json={"installationId": str(uuid4())}).json()["accessToken"]
    return token, {"Authorization": f"Bearer {token}"}


def connect(client, room, token):
    return client.websocket_connect(f"/ws/v2/sessions/{room}")


def command(ws, action, version, **extra):
    msg = {"type": "command", "commandId": str(uuid4()), "expectedVersion": version, "action": action, **extra}
    ws.send_json(msg)
    return msg


def test_health_and_catalog(client):
    assert client.get("/api/v2/health").json()["mediaReady"] is True
    assert client.get("/api/v2/channels").status_code == 401
    _, headers = auth(client)
    assert client.get("/api/v2/channels", headers=headers).status_code == 200
    items = client.get("/api/v2/channels/limo-video/items", headers=headers).json()["items"]
    assert len(items) == 2
    assert all(item["ready"] and item["playbackMode"] == "hls" for item in items)


def test_signed_hls_manifest_variant_and_segment(client):
    _, headers = auth(client)
    source = client.post("/api/v2/playback/token", headers=headers, json={"assetId": "demo-pattern"}).json()
    manifest = client.get(source["url"])
    assert manifest.status_code == 200 and manifest.text.startswith("#EXTM3U")
    assert "application/vnd.apple.mpegurl" in manifest.headers["content-type"]
    variant_name = next(line for line in manifest.text.splitlines() if line and not line.startswith("#"))
    variant_url = urljoin(source["url"], variant_name)
    variant = client.get(variant_url)
    segment_name = next(line for line in variant.text.splitlines() if line and not line.startswith("#"))
    segment = client.get(urljoin(variant_url, segment_name))
    assert segment.status_code == 200 and len(segment.content) > 1000
    assert "video/mp2t" in segment.headers["content-type"]
    assert client.get(source["url"].replace("demo-pattern/", "demo-colors/", 1)).status_code == 403
    assert client.post("/api/v2/playback/token", headers=headers, json={"assetId": "youtube-id"}).status_code == 404


def test_expired_tampered_token_and_traversal(client):
    token, _ = signer.issue("media", -1, assetId="demo-pattern")
    assert client.get(f"/media/demo-pattern/{token}/master.m3u8").status_code == 401
    token, _ = signer.issue("media", 900, assetId="demo-pattern")
    assert client.get(f"/media/demo-pattern/{token}x/master.m3u8").status_code == 401
    assert client.get(f"/media/demo-pattern/{token}/..%5C..%5Capp%5Cmain.py").status_code == 404


def test_two_clients_play_pause_seek_and_reconnect(client):
    token1, _ = auth(client)
    token2, _ = auth(client)
    room = f"TEST-{uuid4().hex[:8]}".upper()
    with connect(client, room, token1) as first:
        first.send_json({"type": "auth", "token": token1})
        assert first.receive_json()["members"] == 1
        with connect(client, room, token2) as second:
            second.send_json({"type": "auth", "token": token2})
            assert first.receive_json()["members"] == second.receive_json()["members"] == 2
            command(first, "load", 0, itemId="demo-pattern")
            assert first.receive_json()["version"] == second.receive_json()["version"] == 1
            command(second, "play", 1)
            assert first.receive_json()["state"] == second.receive_json()["state"] == "playing"
            command(first, "seek", 2, positionMs=30000)
            left, right = first.receive_json(), second.receive_json()
            assert left["version"] == right["version"] == 3
            assert 30000 <= left["positionMs"] < 31000
            command(second, "pause", 3)
            assert first.receive_json()["state"] == second.receive_json()["state"] == "paused"
        assert first.receive_json()["members"] == 1
        with connect(client, room, token2) as rejoined:
            rejoined.send_json({"type": "auth", "token": token2})
            snapshot = rejoined.receive_json()
            assert snapshot["version"] == 4 and snapshot["positionMs"] >= 30000
            first.receive_json()


def test_stale_duplicate_and_invalid_commands(client):
    token, _ = auth(client)
    room = f"TEST-{uuid4().hex[:8]}".upper()
    with connect(client, room, token) as ws:
        ws.send_json({"type": "auth", "token": token})
        ws.receive_json()
        msg = command(ws, "load", 0, itemId="demo-pattern")
        assert ws.receive_json()["version"] == 1
        ws.send_json(msg)
        assert ws.receive_json()["version"] == 1  # idempotent retry
        command(ws, "play", 0)
        assert ws.receive_json()["code"] == "VERSION_CONFLICT"
        assert ws.receive_json()["state"] == "paused"
        command(ws, "load", 1, itemId="spotify-track")
        assert ws.receive_json()["code"] == "INVALID_ITEM"
        command(ws, "seek", 1, positionMs=-5)
        assert ws.receive_json()["code"] == "INVALID_COMMAND"
        ws.send_json(["not an object"])
        assert ws.receive_json()["code"] == "INVALID_COMMAND"


def test_rooms_are_isolated_and_room_codes_validated(client):
    token, headers = auth(client)
    assert client.post("/api/v2/sessions/join", headers=headers, json={"roomId": "../secret"}).status_code == 422
    room = f"TEST-{uuid4().hex[:8]}".upper()
    with connect(client, room, token) as ws:
        ws.send_json({"type": "auth", "token": token})
        ws.receive_json()
        command(ws, "load", 0, itemId="demo-colors")
        ws.receive_json()
        other = client.post("/api/v2/sessions/join", headers=headers, json={"roomId": f"OTHER-{uuid4().hex[:8]}"}).json()
        assert other["snapshot"]["itemId"] is None
        assert other["snapshot"]["version"] == 0


def test_websocket_rejects_bad_auth(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/v2/sessions/LIMO-001") as ws:
            ws.send_json({"type": "auth", "token": "bad-token"})
            ws.receive_json()


def test_console_served(client):
    response = client.get("/demo")
    assert response.status_code == 200
    assert "Room controller" in response.text


def test_personal_media_requests_do_not_change_room_state(client):
    token, headers = auth(client)
    _, other_headers = auth(client)
    room = f"TEST-{uuid4().hex[:8]}".upper()
    with connect(client, room, token) as ws:
        ws.send_json({"type": "auth", "token": token})
        ws.receive_json()
        command(ws, "load", 0, itemId="demo-pattern")
        initial = ws.receive_json()
        first = client.post("/api/v2/playback/token", headers=headers, json={"assetId": "demo-colors"})
        second = client.post("/api/v2/playback/token", headers=other_headers, json={"assetId": "demo-pattern"})
        assert first.status_code == second.status_code == 200
        assert first.json()["url"] != second.json()["url"]
        snapshot = client.post("/api/v2/sessions/join", headers=headers, json={"roomId": room}).json()["snapshot"]
        for field in ("itemId", "version", "state", "positionMs", "members"):
            assert snapshot[field] == initial[field]
