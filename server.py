"""Serve the offline app and accept authenticated cleanup statistics."""

import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import unicodedata
from contextlib import closing
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
API = "/api/cleanup"
ACCOUNT_API = "/api/account-sync"
API_PATHS = {API, ACCOUNT_API}
MAX_BODY = 131_072
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9._~-]{24,256}")
PAGE_SIZE = 200


def validate_events(data, *, empty=False):
    events = data.get("events") if isinstance(data, dict) else None
    if not isinstance(events, list) or not (0 if empty else 1) <= len(events) <= 100:
        raise ValueError("invalid batch")
    rows = []
    for event in events:
        if not isinstance(event, dict) or set(event) != {"id", "at", "source", "count", "bytes", "unknown"}:
            raise ValueError("invalid event fields")
        key, at, source = event["id"], event["at"], event["source"]
        count, size, unknown = event["count"], event["bytes"], event["unknown"]
        if not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{32}", key) or source not in ("local", "ios", "folder"):
            raise ValueError("invalid event identity")
        if not isinstance(at, str) or len(at) > 36 or "T" not in at:
            raise ValueError("invalid event timestamp")
        moment = datetime.fromisoformat(at)
        if moment.tzinfo is None:
            raise ValueError("missing time zone")
        if any(type(value) is not int for value in (count, size, unknown)):
            raise ValueError("invalid totals")
        if not (1 <= count <= 10_000_000 and 0 <= size <= 2**53 - 1 and 0 <= unknown <= count):
            raise ValueError("invalid totals")
        rows.append((key, moment.astimezone(timezone.utc).isoformat(), source, count, size, unknown))
    return rows


def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""
            CREATE TABLE IF NOT EXISTS cleanup(
                id TEXT PRIMARY KEY, at TEXT NOT NULL, source TEXT NOT NULL,
                count INTEGER NOT NULL, bytes INTEGER NOT NULL, unknown INTEGER NOT NULL
            )
        """)
        db.executescript("""
            CREATE TABLE IF NOT EXISTS accounts(
                username TEXT PRIMARY KEY, salt BLOB NOT NULL, password_hash BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_cleanup(
                sequence INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL,
                id TEXT NOT NULL, at TEXT NOT NULL, source TEXT NOT NULL,
                count INTEGER NOT NULL, bytes INTEGER NOT NULL, unknown INTEGER NOT NULL,
                UNIQUE(username, id), FOREIGN KEY(username) REFERENCES accounts(username)
            );
            CREATE INDEX IF NOT EXISTS account_cleanup_sequence ON account_cleanup(username, sequence);
        """)


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def account_fields(data):
    if not isinstance(data, dict) or set(data) != {"username", "password", "intent", "cursor", "events"}:
        raise ValueError("invalid account request")
    username = data["username"]
    if not isinstance(username, str):
        raise ValueError("invalid username")
    username = unicodedata.normalize("NFKC", username.strip()).lower()
    if not (2 <= len(username) <= 40 and username[0].isalnum() and
            all(char.isalnum() or char in "._-" for char in username)):
        raise ValueError("invalid username")
    password, intent, cursor = data["password"], data["intent"], data["cursor"]
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        raise ValueError("invalid password")
    if intent not in ("register", "sync") or type(cursor) is not int or not 0 <= cursor < 2**53:
        raise ValueError("invalid intent or cursor")
    return username, password, intent, cursor, validate_events(data, empty=True)


class ArchiveServer(ThreadingHTTPServer):
    def __init__(self, address, db_path, token, origins):
        self.db_path = db_path
        self.token = token
        self.origins = origins
        super().__init__(address, ArchiveHandler)


class ArchiveHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript",
        ".webmanifest": "application/manifest+json",
        ".woff2": "font/woff2",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        path = urlsplit(self.path).path
        if path in API_PATHS:
            origin = self.headers.get("Origin")
            if origin in self.server.origins:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; "
                             "style-src 'self' 'unsafe-inline'; "
                             "connect-src 'self' https: http://localhost:* http://127.0.0.1:* http://[::1]:*; "
                             "object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def respond(self, status, verdict):
        result = json.dumps(verdict, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)

    def authorized(self):
        token = self.server.token
        if not token:
            self.respond(503, {"error": "sync is disabled"})
            return False
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided.encode(), ("Bearer " + token).encode()):
            self.respond(401, {"error": "unauthorized"})
            return False
        return True

    def do_OPTIONS(self):
        if self.path not in API_PATHS or self.headers.get("Origin") not in self.server.origins:
            self.send_error(404)
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if urlsplit(self.path).path != API:
            super().do_GET()
            return
        if not self.authorized():
            return
        with closing(sqlite3.connect(self.server.db_path)) as db:
            total = db.execute("""
                SELECT COUNT(*), COALESCE(SUM(count), 0), COALESCE(SUM(bytes), 0), COALESCE(SUM(unknown), 0)
                FROM cleanup
            """).fetchone()
        self.respond(200, dict(zip(("sessions", "count", "bytes", "unknown"), total)))

    def do_POST(self):
        if self.path not in API_PATHS:
            self.send_error(404)
            return
        if self.path == API and not self.authorized():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                self.respond(413, {"error": "invalid payload length"})
                return
            self.connection.settimeout(12)
            data = json.loads(self.rfile.read(length).decode())
            if self.path == ACCOUNT_API:
                fields = account_fields(data)
            else:
                rows = validate_events(data)
        except (ValueError, TypeError, OSError, OverflowError, RecursionError):
            self.respond(400, {"error": "invalid_request"})
            return
        if self.path == ACCOUNT_API:
            self.sync_account(*fields)
            return
        try:
            with closing(sqlite3.connect(self.server.db_path, timeout=8)) as db, db:
                db.executemany("""
                    INSERT INTO cleanup(id, at, source, count, bytes, unknown)
                    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
                """, rows)
        except sqlite3.Error:
            self.respond(503, {"error": "storage unavailable"})
            return
        self.respond(200, {"accepted": len(rows)})

    def sync_account(self, username, password, intent, cursor, events):
        try:
            with closing(sqlite3.connect(self.server.db_path, timeout=8)) as db, db:
                account = db.execute("SELECT salt, password_hash FROM accounts WHERE username = ?", (username,)).fetchone()
                if account is None:
                    if intent != "register":
                        self.respond(404, {"error": "no_account"})
                        return
                    salt = secrets.token_bytes(16)
                    digest = password_hash(password, salt)
                    created = db.execute("""
                        INSERT INTO accounts(username, salt, password_hash) VALUES (?, ?, ?)
                        ON CONFLICT(username) DO NOTHING
                    """, (username, salt, digest))
                    if created.rowcount == 0:
                        account = db.execute("SELECT salt, password_hash FROM accounts WHERE username = ?", (username,)).fetchone()
                if account and not hmac.compare_digest(password_hash(password, account[0]), account[1]):
                    self.respond(409 if intent == "register" else 401,
                                 {"error": "account_exists" if intent == "register" else "bad_credentials"})
                    return
                db.executemany("""
                    INSERT INTO account_cleanup(username, id, at, source, count, bytes, unknown)
                    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(username, id) DO NOTHING
                """, [(username, *event) for event in events])
                rows = db.execute("""
                    SELECT sequence, id, at, source, count, bytes, unknown FROM account_cleanup
                    WHERE username = ? AND sequence > ? ORDER BY sequence LIMIT ?
                """, (username, cursor, PAGE_SIZE + 1)).fetchall()
        except sqlite3.Error:
            self.respond(503, {"error": "storage unavailable"})
            return
        fields = ("id", "at", "source", "count", "bytes", "unknown")
        page = rows[:PAGE_SIZE]
        self.respond(200, {"cursor": page[-1][0] if page else cursor, "more": len(rows) > PAGE_SIZE,
                           "events": [dict(zip(fields, row[1:])) for row in page]})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8782)
    parser.add_argument("--db", type=Path, default=ROOT / "data" / "cleanup.sqlite3")
    args = parser.parse_args()
    token = os.environ.get("PHOTO_SYNC_TOKEN", "")
    if token and not TOKEN_PATTERN.fullmatch(token):
        parser.error("PHOTO_SYNC_TOKEN must contain 24 to 256 URL-safe ASCII characters.")
    origins = {origin.strip() for origin in os.environ.get("PHOTO_ALLOWED_ORIGINS", "").split(",") if origin.strip()}
    initialize(args.db)
    with ArchiveServer((args.host, args.port), args.db, token, origins) as server:
        print(f"PhotoArchive http://{args.host}:{args.port}/ (manual account sync)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
