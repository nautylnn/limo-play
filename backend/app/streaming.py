"""Single-worker LAN demo: signed HLS delivery and server-authoritative rooms.

Media bytes use HTTP. WebSocket messages contain playback state only.
Enrollment is intentionally open for this classroom demo; it is not production auth.
"""
import asyncio
import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

MEDIA_ROOT = Path(__file__).resolve().parent.parent / "media"
ASSETS = [
    {"id": "demo-pattern", "title": "Motion Lab", "subtitle": "90-second HLS test pattern", "durationMs": 90000, "accent": "#c6f36c"},
    {"id": "demo-colors", "title": "Color Journey", "subtitle": "90-second HLS color and audio test", "durationMs": 90000, "accent": "#84c9ff"},
]
ASSET_IDS = {asset["id"] for asset in ASSETS}
ROOM_RE = re.compile(r"^[A-Z0-9-]{1,24}$")


class DemoSigner:
    def __init__(self):
        # Restart invalidates tokens. Do not put this key in the app or logs.
        self.key = secrets.token_bytes(32)

    def issue(self, kind: str, ttl: int, **claims):
        payload = {"kind": kind, "exp": int(time.time()) + ttl, **claims}
        body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
        signature = hmac.new(self.key, body.encode(), hashlib.sha256).hexdigest()
        return f"{body}.{signature}", payload["exp"]

    def verify(self, token: str, kind: str):
        try:
            body, signature = token.split(".")
            expected = hmac.new(self.key, body.encode(), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(signature, expected):
                raise ValueError()
            payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
            if payload["kind"] != kind or payload["exp"] <= time.time():
                raise ValueError()
            return payload
        except (ValueError, KeyError, TypeError, UnicodeError):
            raise HTTPException(401, "Token invalid or expired") from None


signer = DemoSigner()
router = APIRouter()


def device(authorization: str | None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Device token required")
    return signer.verify(authorization[7:], "device")


class AuthRequest(BaseModel):
    installationId: str = Field(min_length=8, max_length=100)


class JoinRequest(BaseModel):
    roomId: str = "LIMO-001"


class PlaybackRequest(BaseModel):
    assetId: str


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["command"]
    commandId: str = Field(min_length=1, max_length=100)
    expectedVersion: int = Field(ge=0, strict=True)
    action: Literal["load", "play", "pause", "seek"]
    itemId: str | None = None
    positionMs: int | None = Field(default=None, ge=0, le=90000, strict=True)


@dataclass
class Room:
    id: str
    item_id: str | None = None
    state: str = "paused"
    position: float = 0
    changed_at: float = field(default_factory=time.monotonic)
    version: int = 0
    # Each connection is a separate passenger. No identity is broadcast.
    clients: dict = field(default_factory=dict)
    recent_commands: dict = field(default_factory=dict)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    last_used: float = field(default_factory=time.monotonic)

    def current_position(self):
        elapsed = (time.monotonic() - self.changed_at) * 1000 if self.state == "playing" else 0
        return min(90000, self.position + elapsed)

    def snapshot(self):
        position = self.current_position()
        return {"type": "snapshot", "roomId": self.id, "itemId": self.item_id,
                "state": "paused" if position >= 90000 else self.state,
                "positionMs": round(position), "version": self.version,
                "members": len(self.clients), "serverTimestamp": round(time.time() * 1000)}


rooms: dict[str, Room] = {}


def get_room(room_id: str):
    room_id = room_id.strip().upper()
    if not ROOM_RE.fullmatch(room_id):
        raise HTTPException(422, "Use 1-24 letters, digits, or hyphens for the room code")
    if room_id not in rooms:
        for key, room in list(rooms.items()):
            if not room.clients and time.monotonic() - room.last_used > 3600:
                del rooms[key]
        if len(rooms) >= 100:
            raise HTTPException(503, "Demo room limit reached")
        rooms[room_id] = Room(room_id)
    rooms[room_id].last_used = time.monotonic()
    return rooms[room_id]


async def broadcast(room: Room):
    payload = room.snapshot()
    async def send(ws):
        try:
            await asyncio.wait_for(ws.send_json(payload), timeout=1)
        except (Exception, asyncio.TimeoutError):
            room.clients.pop(ws, None)
    await asyncio.gather(*(send(ws) for ws in list(room.clients)))


@router.post("/api/v2/auth/device")
async def authenticate(body: AuthRequest):
    token, expires = signer.issue("device", 3600, deviceId=body.installationId)
    return {"accessToken": token, "expiresAt": expires, "mode": "open-demo-enrollment"}


@router.get("/api/v2/channels")
async def channels(authorization: str | None = Header(None)):
    device(authorization)
    return {"channels": [{"id": "limo-video", "title": "Limo Originals", "type": "video"}]}


@router.get("/api/v2/channels/{channel_id}/items")
async def catalog(channel_id: str, authorization: str | None = Header(None)):
    device(authorization)
    if channel_id != "limo-video":
        raise HTTPException(404, "Channel not found")
    return {"items": [{**asset, "provider": "limoPlay", "playbackMode": "hls",
                       "rightsStatus": "approved", "ready": (MEDIA_ROOT / asset["id"] / "master.m3u8").is_file()}
                      for asset in ASSETS]}


@router.post("/api/v2/sessions/join")
async def join(body: JoinRequest, authorization: str | None = Header(None)):
    device(authorization)
    room = get_room(body.roomId)
    return {"sessionId": room.id, "snapshot": room.snapshot()}


@router.post("/api/v2/playback/token")
async def playback(body: PlaybackRequest, request: Request, authorization: str | None = Header(None)):
    claims = device(authorization)
    if body.assetId not in ASSET_IDS:
        raise HTTPException(404, "Approved asset not found")
    if not (MEDIA_ROOT / body.assetId / "master.m3u8").is_file():
        raise HTTPException(503, "Demo media missing. Run scripts/generate_demo_media.py")
    token, expiry = signer.issue("media", 900, assetId=body.assetId, deviceId=claims["deviceId"])
    url = request.url_for("hls_file", asset_id=body.assetId, token=token, filename="master.m3u8")
    return {"url": str(url), "expiresAt": expiry, "contentType": "hls"}


@router.get("/media/{asset_id}/{token}/{filename:path}", name="hls_file")
async def hls_file(asset_id: str, token: str, filename: str):
    claims = signer.verify(token, "media")
    if asset_id not in ASSET_IDS or claims.get("assetId") != asset_id:
        raise HTTPException(403, "Token does not permit this asset")
    asset_root = (MEDIA_ROOT / asset_id).resolve()
    path = (asset_root / filename).resolve()
    if not path.is_relative_to(asset_root) or path.suffix not in {".m3u8", ".ts"} or not path.is_file():
        raise HTTPException(404, "Media file not found")
    return FileResponse(path, media_type="application/vnd.apple.mpegurl" if path.suffix == ".m3u8" else "video/mp2t",
                        headers={"Cache-Control": "private, no-store"})


@router.get("/api/v2/health")
async def streaming_health():
    return {"status": "ok", "mode": "single-worker-demo", "activeRooms": len(rooms),
            "mediaReady": all((MEDIA_ROOT / a / "master.m3u8").is_file() for a in ASSET_IDS)}


@router.websocket("/ws/v2/sessions/{room_id}")
async def room_socket(ws: WebSocket, room_id: str):
    await ws.accept()
    room = None
    try:
        # Auth is sent in the first frame, never in a URL/access log.
        message = await asyncio.wait_for(ws.receive_json(), timeout=5)
        if message.get("type") != "auth":
            raise HTTPException(401, "Authenticate first")
        claims = signer.verify(message.get("token", ""), "device")
        room = get_room(room_id)
        async with room.lock:
            if len(room.clients) >= 8:
                raise HTTPException(429, "Demo room capacity is 8 clients")
            room.clients[ws] = claims["deviceId"]
            await broadcast(room)
        while True:
            try:
                message = await asyncio.wait_for(ws.receive_json(), timeout=3)
            except asyncio.TimeoutError:
                async with room.lock:
                    # Heartbeat snapshots also provide current position/presence.
                    await ws.send_json(room.snapshot())
                if claims["exp"] <= time.time():
                    await ws.close(code=4401, reason="Device token expired")
                    break
                continue
            if claims["exp"] <= time.time():
                await ws.close(code=4401, reason="Device token expired")
                break
            if not isinstance(message, dict):
                await ws.send_json({"type": "error", "code": "INVALID_COMMAND", "message": "Expected a JSON object"})
                continue
            try:
                command = Command.model_validate(message)
            except ValidationError:
                await ws.send_json({"type": "error", "code": "INVALID_COMMAND", "message": "Invalid playback command"})
                continue
            async with room.lock:
                room.last_used = time.monotonic()
                key = (claims["deviceId"], command.commandId)
                if key in room.recent_commands:
                    await ws.send_json(room.snapshot())
                    continue
                if command.expectedVersion != room.version:
                    await ws.send_json({"type": "error", "code": "VERSION_CONFLICT", "message": "Room changed. State refreshed; try again."})
                    await ws.send_json(room.snapshot())
                    continue
                if (command.action == "load" and command.itemId not in ASSET_IDS) or (command.action != "load" and not room.item_id):
                    await ws.send_json({"type": "error", "code": "INVALID_ITEM", "message": "Select approved Limo media first"})
                    continue
                if command.action == "seek" and command.positionMs is None:
                    await ws.send_json({"type": "error", "code": "INVALID_COMMAND", "message": "Seek position required"})
                    continue
                room.position = room.current_position()
                if command.action == "load":
                    room.item_id, room.position, room.state = command.itemId, 0, "paused"
                elif command.action == "play":
                    if room.position >= 90000:
                        room.position = 0
                    room.state = "playing"
                elif command.action == "pause":
                    room.state = "paused"
                else:
                    room.position = command.positionMs
                room.changed_at = time.monotonic()
                room.version += 1
                room.recent_commands[key] = True
                if len(room.recent_commands) > 100:
                    del room.recent_commands[next(iter(room.recent_commands))]
                await broadcast(room)
    except (HTTPException, asyncio.TimeoutError, ValueError, TypeError, AttributeError):
        await ws.close(code=4401, reason="Invalid session or authentication")
    except WebSocketDisconnect:
        pass
    finally:
        if room is not None:
            async with room.lock:
                room.clients.pop(ws, None)
                room.last_used = time.monotonic()
                await broadcast(room)


@router.get("/demo", include_in_schema=False)
async def demo_console():
    return FileResponse(Path(__file__).parent / "room_console.html", media_type="text/html")
