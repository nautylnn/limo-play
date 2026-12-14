import asyncio
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from threading import Lock
from contextlib import contextmanager
from pathlib import Path
from typing import Literal

from .catalog_management import Catalog, default_catalog
from .models import MediaCard
from .settings import Settings

Role = Literal["user", "admin"]
SESSION_SECONDS = 8 * 60 * 60
MAX_FAVORITES = 200


class Conflict(Exception):
    pass


def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**16, r=8, p=2, maxmem=128 * 1024 * 1024)


class AccountStore:
    def __init__(self, settings: Settings):
        self.path = Path(settings.account_db_path)
        self.defaults = default_catalog(settings)
        self.catalog_epoch = object()
        self._pending_likes = []
        self._db_lock = Lock()
        self._db = None
        self._worker = None

    async def run_db(self, method, *args):
        return await asyncio.get_running_loop().run_in_executor(self._worker, method, *args)

    def open(self):
        # One owner at a time across FastAPI worker threads, including commit.
        with self._db_lock:
            if self._db is None:
                self._db = sqlite3.connect(self.path, timeout=5, check_same_thread=False)
                self._db.row_factory = sqlite3.Row
                self._db.execute("PRAGMA foreign_keys = ON")
                self._db.execute("PRAGMA journal_mode=WAL")
                self._db.execute("PRAGMA synchronous=FULL")
                self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="account-db")

    def close(self):
        if self._worker is not None:
            self._worker.shutdown()
            self._worker = None
        with self._db_lock:
            if self._db is not None:
                self._db.close()
                self._db = None

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS accounts (
                    username TEXT PRIMARY KEY,
                    role TEXT NOT NULL CHECK(role IN ('user','admin')),
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    preferences TEXT NOT NULL DEFAULT '{}'
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS favorites (
                    username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
                    item_key TEXT NOT NULL,
                    card TEXT NOT NULL,
                    added_at INTEGER NOT NULL,
                    PRIMARY KEY(username, item_key)
                );
                CREATE TABLE IF NOT EXISTS catalog (
                    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                    revision INTEGER NOT NULL,
                    body TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS catalog_history (
                    revision INTEGER PRIMARY KEY,
                    body TEXT NOT NULL,
                    actor TEXT,
                    action TEXT NOT NULL,
                    created_at INTEGER,
                    restored_from INTEGER
                );
                CREATE TABLE IF NOT EXISTS catalog_drafts (
                    username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
                    body TEXT NOT NULL
                );
            """)

    @contextmanager
    def connection(self):
        with self._db_lock:
            if self._db is not None:
                with self._db as db:
                    yield db
                return
            # CLI tools and setup have no application lifespan.
            db = sqlite3.connect(self.path, timeout=5)
            db.row_factory = sqlite3.Row
            try:
                with db:
                    db.execute("PRAGMA foreign_keys = ON")
                    yield db
            finally:
                db.close()

    def create_account(self, username: str, password: str, role: Role = "user") -> None:
        salt = secrets.token_bytes(16)
        encoded = password_hash(password, salt)
        try:
            with self.connection() as db:
                db.execute("INSERT INTO accounts(username, role, salt, password_hash) VALUES(?,?,?,?)",
                           (username, role, salt, encoded))
        except sqlite3.IntegrityError as error:
            raise Conflict("Username already exists.") from error

    def login(self, username: str, password: str) -> tuple[str, str] | None:
        with self.connection() as db:
            record = db.execute("SELECT * FROM accounts WHERE username = ?", (username,)).fetchone()
        calculated = password_hash(password, record["salt"] if record else b"\0" * 16)
        if not hmac.compare_digest(calculated, record["password_hash"] if record else b"\0" * len(calculated)) or not record:
            return None
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with self.connection() as db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
            db.execute("INSERT INTO sessions VALUES(?,?,?)", (self.token_key(token), username, now + SESSION_SECONDS))
        return token, record["role"]

    @staticmethod
    def token_key(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def identity(self, token: str) -> tuple[str, str] | None:
        with self.connection() as db:
            record = db.execute("""
                SELECT accounts.username, accounts.role FROM sessions JOIN accounts USING(username)
                WHERE token_hash = ? AND expires_at > ?
            """, (self.token_key(token), int(time.time()))).fetchone()
        return (record["username"], record["role"]) if record else None

    def logout(self, token: str) -> None:
        with self.connection() as db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (self.token_key(token),))

    def profile(self, username: str) -> dict:
        with self.connection() as db:
            account = db.execute("SELECT role, preferences FROM accounts WHERE username=?", (username,)).fetchone()
            rows = db.execute("SELECT card FROM favorites WHERE username=? ORDER BY added_at DESC, item_key",
                              (username,)).fetchall()
        return {
            "username": username,
            "role": account["role"],
            "preferences": json.loads(account["preferences"]),
            "favorites": [MediaCard.model_validate_json(record["card"]) for record in rows],
        }

    def save_preference(self, username: str, group: str, value: str) -> None:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT preferences FROM accounts WHERE username=?", (username,)).fetchone()
            preferences = json.loads(current["preferences"])
            preferences[group] = value
            db.execute("UPDATE accounts SET preferences=? WHERE username=?", (json.dumps(preferences), username))

    async def enqueue_favorite(self, username: str, card: MediaCard, liked: bool):
        # Group only requests arriving in the same short window. Resolve after commit.
        loop = asyncio.get_running_loop()
        result = loop.create_future()
        batch = self._pending_likes
        batch.append(((username, card, liked), result))
        if len(batch) == 1:
            loop.call_later(0.002, self._flush_likes, batch)
        if len(batch) >= 32:
            self._pending_likes = []
        await result

    def _flush_likes(self, batch):
        if self._pending_likes is batch:
            self._pending_likes = []
        writes = [args for args, _ in batch]
        work = asyncio.get_running_loop().run_in_executor(self._worker, self._write_likes, writes)

        def completed(task):
            try:
                errors = task.result()
            except Exception as error:
                errors = [error] * len(batch)
            for (_, result), error in zip(batch, errors):
                if result.done():
                    continue
                if error is None:
                    result.set_result(None)
                else:
                    result.set_exception(error)

        work.add_done_callback(completed)

    def _write_likes(self, writes):
        errors = []
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            for args in writes:
                try:
                    self._apply_like(db, *args)
                except Conflict as conflict:
                    # The per-user limit is checked before any mutation.
                    errors.append(conflict)
                else:
                    errors.append(None)
        return errors

    @staticmethod
    def _apply_like(db, username: str, card: MediaCard, liked: bool):
        key = f"{card.media_type.value}:{card.id}"
        if liked:
            exists = db.execute("SELECT card FROM favorites WHERE username=? AND item_key=?", (username, key)).fetchone()
            payload = card.model_dump_json()
            if exists and exists["card"] == payload:
                return
            if not exists and db.execute("SELECT COUNT(*) FROM favorites WHERE username=?", (username,)).fetchone()[0] >= MAX_FAVORITES:
                raise Conflict("Up to 200 favorites can be saved.")
            db.execute("""
                INSERT INTO favorites VALUES(?,?,?,?)
                ON CONFLICT(username, item_key) DO UPDATE SET card=excluded.card
            """, (username, key, payload, time.time_ns()))
        else:
            db.execute("DELETE FROM favorites WHERE username=? AND item_key=?", (username, key))

    def read_catalog(self) -> Catalog:
        with self.connection() as db:
            row = db.execute("SELECT body FROM catalog WHERE singleton=1").fetchone()
        return Catalog.model_validate_json(row["body"]) if row else self.defaults

    def read_draft(self, username: str) -> Catalog | None:
        with self.connection() as db:
            row = db.execute("SELECT body FROM catalog_drafts WHERE username=?", (username,)).fetchone()
        return Catalog.model_validate_json(row["body"]) if row else None

    def save_draft(self, username: str, catalog: Catalog) -> None:
        with self.connection() as db:
            db.execute("""
                INSERT INTO catalog_drafts VALUES(?,?)
                ON CONFLICT(username) DO UPDATE SET body=excluded.body
            """, (username, catalog.model_dump_json()))

    def discard_draft(self, username: str) -> None:
        with self.connection() as db:
            db.execute("DELETE FROM catalog_drafts WHERE username=?", (username,))

    def catalog_history(self, before: int | None = None) -> list[dict]:
        with self.connection() as db:
            rows = db.execute("""
                SELECT revision, actor, action, created_at AS createdAt, restored_from AS restoredFrom
                FROM catalog_history WHERE (? IS NULL OR revision < ?) ORDER BY revision DESC LIMIT 25
            """, (before, before)).fetchall()
        return [dict(row) for row in rows]

    def historical_catalog(self, revision: int) -> Catalog | None:
        with self.connection() as db:
            row = db.execute("SELECT body FROM catalog_history WHERE revision=?", (revision,)).fetchone()
        return Catalog.model_validate_json(row["body"]) if row else None

    def save_catalog(self, catalog: Catalog, actor: str) -> Catalog:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            published = self._publish(db, catalog, actor)
        self.catalog_epoch = object()  # Only after commit.
        return published

    def restore_catalog(self, revision: int, expected_revision: int, actor: str) -> Catalog | None:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT body FROM catalog_history WHERE revision=?", (revision,)).fetchone()
            if row is None:
                return None
            catalog = Catalog.model_validate_json(row["body"]).model_copy(update={"revision": expected_revision})
            published = self._publish(db, catalog, actor, restored_from=revision)
        self.catalog_epoch = object()  # Only after commit.
        return published

    def _publish(self, db, catalog: Catalog, actor: str, *, restored_from: int | None = None) -> Catalog:
        row = db.execute("SELECT body FROM catalog WHERE singleton=1").fetchone()
        current = Catalog.model_validate_json(row["body"]) if row else self.defaults
        if catalog.revision != current.revision:
            raise Conflict("The catalog was updated. Reload it and apply your changes again.")
        next_catalog = catalog.model_copy(update={"revision": current.revision + 1})
        db.execute("INSERT OR IGNORE INTO catalog_history VALUES(?,?,NULL,'baseline',NULL,NULL)",
                   (current.revision, current.model_dump_json()))
        db.execute("""
            INSERT INTO catalog VALUES(1,?,?)
            ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision, body=excluded.body
        """, (next_catalog.revision, next_catalog.model_dump_json()))
        action = "publish" if restored_from is None else "restore"
        db.execute("INSERT INTO catalog_history VALUES(?,?,?,?,?,?)",
                   (next_catalog.revision, next_catalog.model_dump_json(), actor, action, int(time.time()), restored_from))
        if restored_from is None:
            db.execute("DELETE FROM catalog_drafts WHERE username=? AND json_extract(body, '$.revision') <= ?",
                       (actor, current.revision))
        return next_catalog
