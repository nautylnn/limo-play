"""Bounded duration metadata for the public video feed only."""
import asyncio
import logging
import sqlite3
import time
from collections import OrderedDict
from contextlib import closing
from contextvars import ContextVar

import httpx

logger = logging.getLogger(__name__)
active_cache = ContextVar("feed_duration_cache", default=None)
TTL = 30 * 86400
LIMIT = 5000


class DurationCache:
    def __init__(self, path, settings):
        self.path = path
        self.settings = settings
        self.ram = OrderedDict()
        self.lock = asyncio.Lock()
        self.cards = []
        self.pending = []
        self.hits = 0
        self.wake = asyncio.Event()

    def disk(self, operation, values=None):
        now = time.time()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=1)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS durations(id TEXT PRIMARY KEY, seconds REAL, expires REAL, used REAL)")
            # Migrate the dedicated duration DB once, before cleanup or inserts.
            if db.execute("PRAGMA user_version").fetchone()[0] == 0:
                db.execute("BEGIN IMMEDIATE")
                if db.execute("PRAGMA user_version").fetchone()[0] == 0:
                    db.execute("UPDATE durations SET expires = expires + ?", (TTL - 7 * 86400,))
                    db.execute("PRAGMA user_version = 1")
            if operation == "touch":
                db.executemany("UPDATE durations SET used=? WHERE id=?", [(now, v) for v in values])
                return
            if operation == "get":
                rows = {}
                for vid in values:
                    row = db.execute("SELECT seconds,expires FROM durations WHERE id=? AND expires>?", (vid, now)).fetchone()
                    if row:
                        rows[vid] = row
                db.executemany("UPDATE durations SET used=? WHERE id=?", [(now, v) for v in rows])
                return rows
            if operation == "clear":
                db.execute("DELETE FROM durations")
            if operation in ("save", "cleanup"):
                db.execute("DELETE FROM durations WHERE expires<=?", (now,))
                if values:
                    db.executemany("INSERT OR REPLACE INTO durations VALUES(?,?,?,?)",
                                   [(v, s, now + TTL, now) for v, s in values.items()])
                db.execute("DELETE FROM durations WHERE id IN (SELECT id FROM durations ORDER BY used DESC, rowid DESC LIMIT -1 OFFSET ?)", (LIMIT,))
            return db.execute("SELECT COUNT(*) FROM durations WHERE expires>?", (now,)).fetchone()[0]

    async def io(self, op, values=None):
        try:
            return await asyncio.to_thread(self.disk, op, values)
        except (OSError, sqlite3.Error):
            logger.warning("Duration store unavailable during %s", op, exc_info=True)
            if op == "clear":
                raise
            return {} if op == "get" else None

    async def resolve(self, client, cards, background=False):
        from .providers import _resolve_lengths, _youtube_video_id_from_card as key
        async with self.lock:
            if background:
                cards = self.pending
                if not cards:
                    return
            now = time.monotonic()
            ids = {key(c) for c in cards if key(c) and not c.is_live and not c.duration_seconds}
            missing = {v for v in ids if self.ram.get(v, (0,))[0] <= now}
            if ids - missing:
                await self.io("touch", ids - missing)
            rows = await self.io("get", missing) if missing else {}
            self.hits += len(rows)
            for vid, (seconds, expires) in rows.items():
                self.ram[vid] = (now + min(21600, expires - time.time()), seconds)
            await _resolve_lengths(client, self.settings, cards, self.ram)
            while len(self.ram) > 2048:
                self.ram.popitem(last=False)
            fresh = {key(c): c.duration_seconds for c in cards if key(c) in missing
                     and key(c) not in rows and c.duration_seconds and not c.is_live}
            if fresh:
                await self.io("save", fresh)
            if not background:
                self.cards = cards
            self.pending = [c for c in cards if key(c) and not c.duration_seconds and not c.is_live]
            if self.pending and not background:
                self.wake.set()

    async def worker(self):
        from .providers import watch_wait
        deadline = 0
        while True:
            if time.monotonic() >= deadline:
                await self.io("cleanup")
                deadline = time.monotonic() + 86400
            try:
                await asyncio.wait_for(self.wake.wait(), max(0, deadline - time.monotonic()))
            except TimeoutError:
                continue
            self.wake.clear()
            for delay in (2, 10, 30):
                if not self.pending or self.wake.is_set():
                    break
                await asyncio.sleep(delay)
                while watch_wait() and self.pending:
                    await asyncio.sleep(min(30, watch_wait()))
                if self.wake.is_set():
                    break
                try:
                    async with httpx.AsyncClient(timeout=4, follow_redirects=True) as client:
                        await self.resolve(client, [], background=True)
                except Exception:
                    logger.exception("Video duration retry failed")

    async def clear(self):
        async with self.lock:
            await self.io("clear")
            self.ram.clear()
            self.pending = []
            self.cards = []
            self.hits = 0
            self.wake.clear()

    async def stats(self):
        from .providers import watch_wait
        count = await self.io("count")
        return dict(retrySeconds=watch_wait(), total=len(self.cards), known=sum(bool(c.duration_seconds) for c in self.cards),
                    live=sum(c.is_live for c in self.cards), unresolved=len(self.pending),
                    ram=sum(t > time.monotonic() for t, _ in self.ram.values()), disk=count,
                    diskHits=self.hits, bytes=self.path.stat().st_size if self.path.exists() else None)
