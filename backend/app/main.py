import asyncio
from contextlib import asynccontextmanager, suppress
from ipaddress import IPv4Address, IPv4Network
from urllib.parse import urlencode
from time import monotonic

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.middleware.cors import CORSMiddleware

from .access import ServerMetrics, create_access_router
from .account_store import AccountStore
from .feed import FeedService
from .latest import LatestFeed, LatestService
from .models import FeedResponse, HealthResponse, MediaType, MusicPlaylistResponse, SearchResponse
from .search import SearchService
from .settings import get_settings
from .topics import TopicCatalog, TopicContent, catalog, topics_by_id
from .streaming import router as streaming_router
from .events import router as events_router

settings = get_settings()
account_store = AccountStore(settings)
metrics = ServerMetrics()
feed_service = FeedService(settings, account_store)
search_service = SearchService(settings)
latest_service = LatestService(settings)


@asynccontextmanager
async def lifespan(_: FastAPI):
    account_store.initialize()
    account_store.open()
    if feed_service.durations:
        feed_service.durations.wake = asyncio.Event()
    duration_worker = asyncio.create_task(feed_service.durations.worker()) if feed_service.durations else None
    latest_worker = asyncio.create_task(latest_service.run())
    reset_worker = asyncio.create_task(feed_service.run_periodic_reset(search_service.clear))
    warmup = asyncio.create_task(feed_service.get_feed()) if settings.warm_feed else None
    try:
        yield
    finally:
        if warmup:
            warmup.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await warmup
        await search_service.close()
        for worker in (latest_worker, reset_worker, duration_worker):
            if worker is None:
                continue
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker
        account_store.close()

app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    description="Backend tổng hợp metadata YouTube, Spotify và RSS VNExpress cho Limo Play.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["*"],
)
app.include_router(streaming_router)
app.include_router(events_router)
app.include_router(create_access_router(settings, account_store, metrics, latest_service, feed_service))


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    if request.url.path.startswith("/api/v1/auth/"):
        return JSONResponse({"detail": "Invalid username or password format."}, status_code=422)
    return await request_validation_exception_handler(request, error)


class RequestMetrics:
    """Measure HTTP requests inline without creating a task and stream per request."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        started = monotonic()
        recorded = False

        async def observed_send(message):
            nonlocal recorded
            if message["type"] == "http.response.start":
                metrics.record(message["status"], monotonic() - started, scope["path"])
                recorded = True
            await send(message)

        try:
            await self.app(scope, receive, observed_send)
        finally:
            if not recorded:
                metrics.record(500, monotonic() - started, scope["path"])


app.add_middleware(RequestMetrics)


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok", service=settings.app_name)


@app.get("/pair", response_class=HTMLResponse, include_in_schema=False)
async def pair(request: Request) -> HTMLResponse:
    # The QR points to this page so standard Android scanners can open an HTTP(S) URL.
    target = request.url
    host = target.hostname or ""
    if target.scheme == "http":
        try:
            ip = IPv4Address(host)
        except ValueError as error:
            raise HTTPException(status_code=400, detail="Pairing requires a private LAN IPv4 address.") from error
        private_networks = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
        if target.port != 8000 or not any(ip in IPv4Network(network) for network in private_networks):
            raise HTTPException(status_code=400, detail="Pairing requires a private LAN IPv4 address on port 8000.")
    if target.scheme not in ("http", "https") or not host:
        raise HTTPException(status_code=400, detail="Invalid pairing URL.")
    query = urlencode({"server": f"{target.scheme}://{target.netloc}"})
    return HTMLResponse(
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>Connect Limo Play</title>'
        '<body style="font:20px system-ui;padding:24px"><h1>Limo Play</h1>'
        f'<p><a href="limoplay://pair?{query}">Open Limo Play / Mở Limo Play</a></p>'
        '<p>Confirm the server address in the installed app.</p></body></html>',
        headers={"Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"},
    )


@app.get("/api/v1/feed", response_model=FeedResponse)
async def feed(refresh: bool = Query(False, description="Bỏ cache và lấy nội dung mới")) -> FeedResponse:
    if refresh:
        feed_service.invalidate()
    return await feed_service.get_feed()


@app.get("/api/v1/latest", response_model=LatestFeed)
async def latest() -> LatestFeed:
    return latest_service.snapshot


@app.get("/api/v1/search", response_model=SearchResponse)
async def search(
    category: MediaType,
    q: str = Query(..., min_length=2, max_length=100),
) -> SearchResponse:
    query = " ".join(q.split())
    if len(query) < 2:
        raise HTTPException(status_code=422, detail="Enter at least two characters.")
    return await search_service.search(category, query)


@app.get("/api/v1/music/playlist/{playlist_id}", response_model=MusicPlaylistResponse)
async def music_playlist(playlist_id: str) -> MusicPlaylistResponse:
    res = await feed_service.get_music_playlist(playlist_id)
    if res is None:
        raise HTTPException(status_code=404, detail="Unknown music playlist.")
    return res


@app.get("/api/v1/topics", response_model=TopicCatalog)
async def list_topics() -> TopicCatalog:
    return catalog


@app.get("/api/v1/topics/{topic_id}/content", response_model=TopicContent)
async def topic_content(topic_id: str) -> TopicContent:
    topic = topics_by_id.get(topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="Unknown topic.")
    results = await asyncio.gather(*(search_service.search(kind, topic.queries[kind]) for kind in MediaType))
    return TopicContent(sources=dict(zip(MediaType, results, strict=True)))
