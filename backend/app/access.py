from collections import OrderedDict, deque
from dataclasses import dataclass
from ipaddress import ip_address, ip_network
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic, process_time, time
from typing import Annotated, Literal
from urllib.parse import urlsplit
import shutil

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import ConfigDict, Field, StringConstraints, field_validator

from .account_store import AccountStore, Conflict, SESSION_SECONDS
from .catalog_management import Catalog, CategoryId
from .latest import LatestService
from .models import CamelModel, MediaCard, MediaType
from .settings import Settings

Username = Annotated[str, StringConstraints(to_lower=True, strip_whitespace=True, pattern=r"^[a-z0-9_]{3,32}$")]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
bearer = HTTPBearer(auto_error=False)
admin_files = Path(__file__).with_name("admin_web")
private_networks = tuple(map(ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7")))
security_headers = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}


class Credentials(CamelModel):
    model_config = ConfigDict(extra="ignore")
    username: Username
    password: Password


class PreferenceChange(CamelModel):
    group: Literal["news", "music", "video"]
    value: CategoryId


class CatalogRestore(CamelModel):
    expected_revision: int = Field(ge=0)


class FavoriteChange(CamelModel):
    liked: bool
    item: MediaCard

    @field_validator("item")
    @classmethod
    def validate_card(cls, card: MediaCard) -> MediaCard:
        if len(card.model_dump_json()) > 12000 or not 1 <= len(card.id) <= 256 or not card.title.strip():
            raise ValueError("Invalid favorite item.")
        hosts = {
            MediaType.ARTICLE: ("vnexpress.net", "thanhnien.vn", "tuoitre.vn"),
            MediaType.SPOTIFY: ("youtube.com", "youtu.be", "spotify.com"),
            MediaType.YOUTUBE: ("youtube.com", "youtu.be"),
        }[card.media_type]
        parsed = urlsplit(card.web_url)
        hostname = parsed.hostname or ""
        if (parsed.scheme != "https" or parsed.username is not None or parsed.password is not None
                or parsed.port is not None or not any(hostname == host or hostname.endswith("." + host) for host in hosts)):
            raise ValueError("Unsupported favorite link.")
        return card


@dataclass(frozen=True)
class Identity:
    username: str
    role: str
    token: str


class AuthThrottle:
    def __init__(self):
        self.lock = Lock()
        self.attempts = OrderedDict()
        self.concurrent = BoundedSemaphore(2)

    def consume(self, host: str) -> None:
        now = monotonic()
        with self.lock:
            while self.attempts and now - next(iter(self.attempts.values()))[-1] >= 60:
                self.attempts.popitem(last=False)
            if host not in self.attempts and len(self.attempts) >= 2048:
                raise HTTPException(429, "Authentication temporarily busy.")
            history = self.attempts.setdefault(host, deque())
            while history and now - history[0] >= 60:
                history.popleft()
            if len(history) >= 10:
                raise HTTPException(429, "Too many attempts. Try again in a minute.")
            history.append(now)
            self.attempts.move_to_end(host)


# Fixed labels and a bounded time window keep metrics independent of user-supplied paths.
METRIC_GROUPS = ("feed", "search", "content", "account", "other")
LATENCY_BOUNDS = (25, 50, 100, 200, 400, 700, 1000, 2000, 5000, 10000)
BUCKET_SECONDS = 30
BUCKET_COUNT = 30


class ServerMetrics:
    def __init__(self):
        self.started_at = monotonic()
        self.cpu_at_start = process_time()
        self.requests = 0
        self.errors = 0
        self.total_ms = 0.0
        self.lock = Lock()
        self.buckets: dict[int, dict[str, list[int]]] = {}

    def record(self, status: int, seconds: float, path: str = "") -> None:
        route = path.split("/")[3:4]
        group = {
            "feed": "feed", "search": "search", "auth": "account", "me": "account",
            "catalog": "content", "latest": "content", "music": "content", "topics": "content",
        }.get(route[0] if route else "", "other")
        duration = seconds * 1000
        bound = next((i for i, limit in enumerate(LATENCY_BOUNDS) if duration <= limit), len(LATENCY_BOUNDS))
        slot = int(time()) // BUCKET_SECONDS
        with self.lock:
            self.requests += 1
            self.errors += int(status >= 500)
            self.total_ms += duration
            self.buckets = {k: v for k, v in self.buckets.items() if slot - BUCKET_COUNT <= k <= slot}
            stats = self.buckets.setdefault(slot, {}).setdefault(group, [0] * (2 + len(LATENCY_BOUNDS) + 1))
            stats[0] += 1
            stats[1] += int(status >= 500)
            stats[2 + bound] += 1

    def trends(self) -> dict:
        slot = int(time()) // BUCKET_SECONDS
        with self.lock:
            slots = [(key, {group: stats.copy() for group, stats in self.buckets.get(key, {}).items()})
                     for key in range(slot - BUCKET_COUNT, slot)]
        groups = {}
        for group in ("all", *METRIC_GROUPS):
            points = []
            for key, values in slots:
                records = values.values() if group == "all" else (values[group],) if group in values else ()
                total, errors, *bins = [sum(items) for items in zip(*records)] if records else [0, 0]
                cumulative = 0
                p95 = None
                for index, count in enumerate(bins):
                    cumulative += count
                    if total and cumulative * 100 >= 95 * total:
                        p95 = LATENCY_BOUNDS[index] if index < len(LATENCY_BOUNDS) else None
                        break
                points.append({"timestamp": key * BUCKET_SECONDS, "requests": total, "requestRate": total / BUCKET_SECONDS,
                               "serverErrorPercent": 100 * errors / total if total else None, "p95Ms": p95,
                               "p95AboveRange": total > 0 and p95 is None})
            groups[group] = points
        return {"bucketSeconds": BUCKET_SECONDS, "groups": groups}

    def snapshot(self, database: Path) -> dict:
        uptime = monotonic() - self.started_at
        disk = shutil.disk_usage(database.parent)
        memory = None
        try:
            for line in Path("/proc/self/status").read_text().splitlines():
                if line.startswith("VmRSS:"):
                    memory = int(line.split()[1]) * 1024
                    break
        except OSError:
            pass
        return {
            "uptimeSeconds": round(uptime),
            "cpuAveragePercent": round(100 * (process_time() - self.cpu_at_start) / max(uptime, 1), 1),
            "processMemoryBytes": memory,
            "diskTotalBytes": disk.total,
            "diskFreeBytes": disk.free,
            "databaseBytes": database.stat().st_size,
            "requests": self.requests,
            "serverErrors": self.errors,
            "averageResponseMs": round(self.total_ms / max(self.requests, 1), 1),
        }


def create_access_router(
    settings: Settings, store: AccountStore, metrics: ServerMetrics, latest: LatestService | None = None, feed_service=None,
) -> APIRouter:
    router = APIRouter()
    throttle = AuthThrottle()

    def require_secure_transport(request: Request) -> None:
        if request.url.scheme == "https":
            return
        try:
            peer = ip_address(request.client.host if request.client else "")
            if peer.is_loopback and request.url.hostname in {"localhost", "127.0.0.1", "::1"}:
                return
            if settings.allow_insecure_lan_auth and any(peer in network for network in private_networks):
                return
        except ValueError:
            pass
        raise HTTPException(403, "Account features require HTTPS. Use the backend's local web console for administration.")

    async def current_identity(
        request: Request,
        auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> Identity:
        if auth is None:
            raise HTTPException(401, "Sign in first.", headers={"WWW-Authenticate": "Bearer"})
        require_secure_transport(request)
        identity = await store.run_db(store.identity, auth.credentials) if len(auth.credentials) == 43 else None
        if identity is None:
            raise HTTPException(401, "Session expired. Sign in again.", headers={"WWW-Authenticate": "Bearer"})
        return Identity(*identity, auth.credentials)

    def admin(identity: Annotated[Identity, Depends(current_identity)]) -> Identity:
        if identity.role != "admin":
            raise HTTPException(403, "Administrator access required.")
        return identity

    @router.get("/admin", include_in_schema=False)
    def admin_page():
        return FileResponse(admin_files / "index.html", media_type="text/html", headers=security_headers)

    @router.get("/admin/logo.png", include_in_schema=False)
    def admin_logo():
        return FileResponse(admin_files / "logo.png", media_type="image/png", headers=security_headers)

    @router.get("/admin/style.css", include_in_schema=False)
    def admin_style():
        return FileResponse(admin_files / "style.css", media_type="text/css", headers=security_headers)

    @router.get("/admin/app.js", include_in_schema=False)
    def admin_script():
        return FileResponse(admin_files / "app.js", media_type="text/javascript", headers=security_headers)

    @router.get("/api/v1/auth/config")
    def auth_config(request: Request, response: Response):
        require_secure_transport(request)
        response.headers["Cache-Control"] = "no-store"
        return {"available": True}

    @router.post("/api/v1/auth/register", status_code=201)
    def register(body: Credentials, request: Request):
        require_secure_transport(request)
        throttle.consume(request.client.host if request.client else "")
        if body.username in {"admin", "root", "guest", "administrator"}:
            raise HTTPException(422, "Choose another username.")
        if not throttle.concurrent.acquire(blocking=False):
            raise HTTPException(429, "Authentication temporarily busy.")
        try:
            store.create_account(body.username, body.password)
        except Conflict as error:
            raise HTTPException(409, str(error)) from error
        finally:
            throttle.concurrent.release()
        return {"username": body.username, "role": "user"}

    @router.post("/api/v1/auth/login")
    def login(body: Credentials, request: Request, response: Response):
        require_secure_transport(request)
        throttle.consume(request.client.host if request.client else "")
        if not throttle.concurrent.acquire(blocking=False):
            raise HTTPException(429, "Authentication temporarily busy.")
        try:
            result = store.login(body.username, body.password)
        finally:
            throttle.concurrent.release()
        if result is None:
            raise HTTPException(401, "Invalid username or password.")
        token, role = result
        response.headers["Cache-Control"] = "no-store"
        return {"token": token, "username": body.username, "role": role, "expiresIn": SESSION_SECONDS}

    @router.post("/api/v1/auth/logout", status_code=204)
    def logout(identity: Annotated[Identity, Depends(current_identity)]):
        store.logout(identity.token)

    @router.get("/api/v1/catalog")
    def public_catalog():
        return store.read_catalog().public_categories()

    @router.get("/api/v1/me")
    async def profile(identity: Annotated[Identity, Depends(current_identity)], response: Response):
        response.headers["Cache-Control"] = "no-store"
        return await store.run_db(store.profile, identity.username)

    @router.put("/api/v1/me/preferences", status_code=204)
    def save_preferences(body: PreferenceChange, identity: Annotated[Identity, Depends(current_identity)]):
        catalog = store.read_catalog()
        available = {
            "news": {"all", "vnexpress", "thanhnien", "tuoitre"},
            "video": {"all", *(row.id for row in catalog.video_categories if row.enabled)},
            "music": {"all", *(row.id for row in catalog.music_categories if row.enabled)},
        }
        if body.value not in available[body.group]:
            raise HTTPException(422, "A selected category is unavailable. Refresh and try again.")
        store.save_preference(identity.username, body.group, body.value)

    @router.put("/api/v1/me/favorites", status_code=204)
    async def save_favorite(body: FavoriteChange, identity: Annotated[Identity, Depends(current_identity)]):
        try:
            await store.enqueue_favorite(identity.username, body.item, body.liked)
        except Conflict as error:
            raise HTTPException(409, str(error)) from error

    @router.get("/api/v1/admin/catalog", response_model=Catalog)
    def admin_catalog(_: Annotated[Identity, Depends(admin)]):
        return store.read_catalog()

    @router.put("/api/v1/admin/catalog", response_model=Catalog)
    def update_catalog(body: Catalog, actor: Annotated[Identity, Depends(admin)]):
        try:
            return store.save_catalog(body, actor.username)
        except Conflict as error:
            raise HTTPException(409, str(error)) from error

    @router.get("/api/v1/admin/video-cache")
    async def video_cache(_: Annotated[Identity, Depends(admin)]):
        if feed_service is None:
            raise HTTPException(503, "Feed unavailable")
        return await feed_service.durations.stats()

    @router.post("/api/v1/admin/video-cache/clear", status_code=204)
    async def clear_video_cache(_: Annotated[Identity, Depends(admin)]):
        if feed_service is None:
            raise HTTPException(503, "Feed unavailable")
        await feed_service.clear_durations()

    @router.get("/api/v1/admin/resources")
    def resources(_: Annotated[Identity, Depends(admin)]):
        return metrics.snapshot(store.path)

    @router.get("/api/v1/admin/catalog/draft", response_model=Catalog | None)
    def get_draft(actor: Annotated[Identity, Depends(admin)]):
        return store.read_draft(actor.username)

    @router.put("/api/v1/admin/catalog/draft", status_code=204)
    def save_draft(body: Catalog, actor: Annotated[Identity, Depends(admin)]):
        store.save_draft(actor.username, body)

    @router.post("/api/v1/admin/catalog/draft/discard", status_code=204)
    def discard_draft(actor: Annotated[Identity, Depends(admin)]):
        store.discard_draft(actor.username)

    @router.get("/api/v1/admin/catalog/history")
    def catalog_history(_: Annotated[Identity, Depends(admin)], before: int | None = Query(None, ge=0)):
        return store.catalog_history(before)

    @router.get("/api/v1/admin/catalog/history/{revision}", response_model=Catalog)
    def revision_detail(revision: int, _: Annotated[Identity, Depends(admin)]):
        catalog = store.historical_catalog(revision)
        if catalog is None:
            raise HTTPException(404, "Catalog revision not found.")
        return catalog

    @router.post("/api/v1/admin/catalog/history/{revision}/restore", response_model=Catalog)
    def restore_revision(revision: int, body: CatalogRestore, actor: Annotated[Identity, Depends(admin)]):
        try:
            catalog = store.restore_catalog(revision, body.expected_revision, actor.username)
        except Conflict as error:
            raise HTTPException(409, str(error)) from error
        if catalog is None:
            raise HTTPException(404, "Catalog revision not found.")
        return catalog

    @router.get("/api/v1/admin/metrics")
    def trends(_: Annotated[Identity, Depends(admin)]):
        return metrics.trends()

    @router.get("/api/v1/admin/sources")
    async def sources(_: Annotated[Identity, Depends(admin)]):
        return latest.diagnostics() if latest is not None else {"checkedAt": None, "sources": []}

    return router
