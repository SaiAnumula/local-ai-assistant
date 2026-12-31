#!/usr/bin/env python3
"""Glimmer Reading List - Python stdlib + SQLite server. Listens on 127.0.0.1:8799 only."""
import json
import os
import sqlite3
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.environ.get("GLIMMER_DB", os.path.join(DATA_DIR, "reading_list.db"))
HOST = "127.0.0.1"
PORT = int(os.environ.get("GLIMMER_PORT", "8799"))
ANILIST_URL = "https://graphql.anilist.co"
SHELVES = ("reading", "want", "waiting", "finished")

os.makedirs(DATA_DIR, exist_ok=True)


def now():
    return datetime.now(timezone.utc).isoformat()


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS series (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            anilist_id INTEGER UNIQUE,
            title TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            cover TEXT NOT NULL DEFAULT '',
            volumes_total INTEGER,
            publication_status TEXT NOT NULL DEFAULT '',
            format TEXT NOT NULL DEFAULT '',
            shelf TEXT NOT NULL DEFAULT 'want' CHECK (shelf IN ('reading','want','waiting','finished')),
            current_volume INTEGER NOT NULL DEFAULT 0,
            rating REAL NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    conn.commit()
    conn.close()


def row_to_dict(r):
    return {k: r[k] for k in r.keys()}


def anilist_query(query, variables):
    payload = json.dumps({"query": query, "variables": variables}).encode()
    req = urllib.request.Request(
        ANILIST_URL, data=payload,
        headers={"Content-Type": "application/json", "Accept": "application/json",
                 "User-Agent": "GlimmerReadingList/1.0 (local personal app)"},
    )
    with urllib.request.urlopen(req, timeout=12) as resp:
        data = json.loads(resp.read().decode())
    if data.get("errors"):
        raise ValueError(data["errors"][0].get("message", "AniList error"))
    return data["data"]


SEARCH_QUERY = """
query ($q: String) {
  Page(perPage: 12) {
    media(search: $q, isAdult: false, sort: SEARCH_MATCH) {
      id title { romaji english native } coverImage { large extraLarge }
      status volumes chapters format
      staff(perPage: 8) { edges { role node { name { full } } } }
    }
  }
}
"""

DETAIL_QUERY = """
query ($id: Int) {
  Media(id: $id) {
    id title { romaji english native } coverImage { large extraLarge }
    status volumes chapters format
    staff(perPage: 8) { edges { role node { name { full } } } }
  }
}
"""

AUTHOR_ROLES = ("Story", "Art", "Original work", "Manuscript", "Novel", "Author", "Illustration")


def extract_author(staff):
    names = []
    for edge in (staff or {}).get("edges", []):
        role = (edge.get("role") or "").strip()
        if not role or "Translat" in role or "Lettering" in role:
            continue
        base = role.split("(")[0].strip()
        if any(base.startswith(r) or base == r for r in AUTHOR_ROLES) or "Story & Art" in base:
            name = ((edge.get("node") or {}).get("name") or {}).get("full")
            if name and name not in names:
                names.append(name)
    return ", ".join(names[:3])


def normalize_media(m):
    title = m.get("title") or {}
    cover = m.get("coverImage") or {}
    return {
        "anilist_id": m.get("id"),
        "title": title.get("english") or title.get("romaji") or title.get("native") or "Untitled",
        "author": extract_author(m.get("staff")),
        "cover": cover.get("extraLarge") or cover.get("large") or "",
        "volumes_total": m.get("volumes"),
        "publication_status": m.get("status") or "",
        "format": m.get("format") or "",
        "chapters": m.get("chapters"),
    }


def validate_series(data, partial=False):
    if not partial or "shelf" in data:
        if data.get("shelf") not in SHELVES:
            raise ValueError("shelf must be one of: " + ", ".join(SHELVES))
    if not partial or "title" in data:
        if not str(data.get("title", "")).strip():
            raise ValueError("title is required")
    if "current_volume" in data:
        try:
            cv = int(data["current_volume"])
        except (TypeError, ValueError):
            raise ValueError("current_volume must be an integer")
        if cv < 0:
            raise ValueError("current_volume cannot be negative")
    if "rating" in data:
        try:
            r = float(data["rating"])
        except (TypeError, ValueError):
            raise ValueError("rating must be a number")
        if r < 0 or r > 5:
            raise ValueError("rating must be between 0 and 5")
    if "volumes_total" in data and data.get("volumes_total") not in (None, ""):
        try:
            vt = int(data["volumes_total"])
        except (TypeError, ValueError):
            raise ValueError("volumes_total must be an integer")
        if vt < 0:
            raise ValueError("volumes_total cannot be negative")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"{self.address_string()} - {fmt % args}", flush=True)

    # ---------- helpers ----------
    def send_json(self, status, obj):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode())
        except (ValueError, UnicodeDecodeError):
            return None

    def serve_static(self, path):
        rel = path.lstrip("/") or "index.html"
        if rel == "":
            rel = "index.html"
        file_path = os.path.normpath(os.path.join(STATIC_DIR, rel))
        if not file_path.startswith(STATIC_DIR) or not os.path.isfile(file_path):
            self.send_error(404, "Not found")
            return
        types = {".html": "text/html; charset=utf-8", ".css": "text/css",
                 ".js": "application/javascript", ".svg": "image/svg+xml",
                 ".png": "image/png", ".ico": "image/x-icon"}
        self.send_response(200)
        self.send_header("Content-Type", types.get(os.path.splitext(file_path)[1], "application/octet-stream"))
        self.send_header("Content-Length", str(os.path.getsize(file_path)))
        self.end_headers()
        with open(file_path, "rb") as f:
            self.wfile.write(f.read())

    # ---------- API ----------
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/api/series":
            conn = get_db()
            rows = conn.execute(
                "SELECT * FROM series ORDER BY shelf, title COLLATE NOCASE"
            ).fetchall()
            conn.close()
            self.send_json(200, [row_to_dict(r) for r in rows])
            return
        if path.startswith("/api/series/"):
            try:
                sid = int(path.rsplit("/", 1)[-1])
            except ValueError:
                self.send_json(400, {"error": "bad id"}); return
            conn = get_db()
            row = conn.execute("SELECT * FROM series WHERE id=?", (sid,)).fetchone()
            conn.close()
            if not row:
                self.send_json(404, {"error": "not found"}); return
            self.send_json(200, row_to_dict(row))
            return
        if path == "/api/search":
            q = (parse_qs(parsed.query).get("q") or [""])[0].strip()
            if not q:
                self.send_json(400, {"error": "q is required"}); return
            try:
                data = anilist_query(SEARCH_QUERY, {"q": q})
            except urllib.error.URLError as e:
                self.send_json(502, {"error": f"could not reach AniList: {e}"}); return
            except ValueError as e:
                self.send_json(502, {"error": str(e)}); return
            media = (data.get("Page") or {}).get("media") or []
            media = [m for m in media if m.get("format") in ("MANGA", "NOVEL")]
            self.send_json(200, [normalize_media(m) for m in media])
            return
        if path == "/api/cover":
            from urllib.parse import urlparse as _up
            target = (parse_qs(parsed.query).get("url") or [""])[0]
            parsed_target = _up(target)
            if parsed_target.scheme != "https" or not parsed_target.netloc.endswith("anilist.co"):
                self.send_json(400, {"error": "only AniList cover URLs are allowed"}); return
            try:
                req = urllib.request.Request(target, headers={"User-Agent": "GlimmerReadingList/1.0"})
                with urllib.request.urlopen(req, timeout=12) as resp:
                    body = resp.read()
                    ctype = resp.headers.get_content_type() or "image/jpeg"
                if not ctype.startswith("image/"):
                    self.send_error(502, "cover was not an image"); return
            except Exception as e:
                self.send_error(502, f"could not fetch cover: {e}"); return
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(body)
            return
        if path.startswith("/api/"):
            self.send_json(404, {"error": "not found"}); return
        self.serve_static(path)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self.read_json()
        if body is None:
            self.send_json(400, {"error": "invalid JSON"}); return

        if path == "/api/series":
            try:
                validate_series(body)
            except ValueError as e:
                self.send_json(400, {"error": str(e)}); return
            ts = now()
            conn = get_db()
            try:
                cur = conn.execute(
                    """INSERT INTO series (anilist_id, title, author, cover, volumes_total,
                       publication_status, format, shelf, current_volume, rating, notes,
                       created_at, updated_at)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (body.get("anilist_id"), body.get("title", "").strip(),
                     body.get("author", ""), body.get("cover", ""),
                     body.get("volumes_total") or None, body.get("publication_status", ""),
                     body.get("format", ""), body["shelf"],
                     int(body.get("current_volume") or 0), float(body.get("rating") or 0),
                     body.get("notes", ""), ts, ts),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM series WHERE id=?", (cur.lastrowid,)).fetchone()
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json(409, {"error": "already on your list"}); return
            conn.close()
            self.send_json(201, row_to_dict(row))
            return

        if path == "/api/add":
            aid = body.get("anilist_id")
            shelf = body.get("shelf", "want")
            if not isinstance(aid, int):
                self.send_json(400, {"error": "anilist_id is required"}); return
            if shelf not in SHELVES:
                self.send_json(400, {"error": "bad shelf"}); return
            try:
                data = anilist_query(DETAIL_QUERY, {"id": aid})
            except urllib.error.URLError as e:
                self.send_json(502, {"error": f"could not reach AniList: {e}"}); return
            except ValueError as e:
                self.send_json(502, {"error": str(e)}); return
            if not data.get("Media"):
                self.send_json(404, {"error": "AniList entry not found"}); return
            if data["Media"].get("format") not in ("MANGA", "NOVEL"):
                self.send_json(400, {"error": "only manga and novels can be added"}); return
            item = normalize_media(data["Media"])
            ts = now()
            conn = get_db()
            try:
                cur = conn.execute(
                    """INSERT INTO series (anilist_id, title, author, cover, volumes_total,
                       publication_status, format, shelf, current_volume, rating, notes,
                       created_at, updated_at)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (item["anilist_id"], item["title"], item["author"], item["cover"],
                     item["volumes_total"], item["publication_status"], item["format"],
                     shelf, 0, 0, "", ts, ts),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM series WHERE id=?", (cur.lastrowid,)).fetchone()
            except sqlite3.IntegrityError:
                conn.close()
                self.send_json(409, {"error": "already on your list"}); return
            conn.close()
            self.send_json(201, row_to_dict(row))
            return

        if path.startswith("/api/series/") and path.endswith("/progress"):
            try:
                sid = int(path.split("/")[3])
            except (ValueError, IndexError):
                self.send_json(400, {"error": "bad id"}); return
            delta = body.get("delta", 1)
            try:
                delta = int(delta)
            except (TypeError, ValueError):
                self.send_json(400, {"error": "delta must be an integer"}); return
            conn = get_db()
            row = conn.execute("SELECT * FROM series WHERE id=?", (sid,)).fetchone()
            if not row:
                conn.close(); self.send_json(404, {"error": "not found"}); return
            new_vol = row["current_volume"] + delta
            if new_vol < 0:
                new_vol = 0
            if row["volumes_total"] and new_vol > row["volumes_total"]:
                new_vol = row["volumes_total"]
            conn.execute("UPDATE series SET current_volume=?, updated_at=? WHERE id=?",
                         (new_vol, now(), sid))
            conn.commit()
            updated = conn.execute("SELECT * FROM series WHERE id=?", (sid,)).fetchone()
            conn.close()
            self.send_json(200, row_to_dict(updated))
            return

        self.send_json(404, {"error": "not found"})

    def do_PUT(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/series/") or parsed.path.endswith("/progress"):
            self.send_json(404, {"error": "not found"}); return
        try:
            sid = int(parsed.path.rsplit("/", 1)[-1])
        except ValueError:
            self.send_json(400, {"error": "bad id"}); return
        body = self.read_json()
        if body is None:
            self.send_json(400, {"error": "invalid JSON"}); return
        try:
            validate_series(body, partial=True)
        except ValueError as e:
            self.send_json(400, {"error": str(e)}); return
        conn = get_db()
        row = conn.execute("SELECT * FROM series WHERE id=?", (sid,)).fetchone()
        if not row:
            conn.close(); self.send_json(404, {"error": "not found"}); return
        fields = {
            "title": body.get("title", row["title"]),
            "author": body.get("author", row["author"]),
            "cover": body.get("cover", row["cover"]),
            "volumes_total": body.get("volumes_total", row["volumes_total"]) or None,
            "publication_status": body.get("publication_status", row["publication_status"]),
            "format": body.get("format", row["format"]),
            "shelf": body.get("shelf", row["shelf"]),
            "current_volume": int(body.get("current_volume", row["current_volume"])),
            "rating": float(body.get("rating", row["rating"])),
            "notes": body.get("notes", row["notes"]),
        }
        if fields["volumes_total"] and fields["current_volume"] > fields["volumes_total"]:
            fields["current_volume"] = fields["volumes_total"]
        conn.execute(
            """UPDATE series SET title=?, author=?, cover=?, volumes_total=?,
               publication_status=?, format=?, shelf=?, current_volume=?,
               rating=?, notes=?, updated_at=? WHERE id=?""",
            (*fields.values(), now(), sid),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM series WHERE id=?", (sid,)).fetchone()
        conn.close()
        self.send_json(200, row_to_dict(updated))

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/series/"):
            self.send_json(404, {"error": "not found"}); return
        try:
            sid = int(parsed.path.rsplit("/", 1)[-1])
        except ValueError:
            self.send_json(400, {"error": "bad id"}); return
        conn = get_db()
        cur = conn.execute("DELETE FROM series WHERE id=?", (sid,))
        conn.commit()
        conn.close()
        if cur.rowcount == 0:
            self.send_json(404, {"error": "not found"}); return
        self.send_json(200, {"deleted": sid})


def main():
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Glimmer Reading List on http://{HOST}:{PORT}  (db: {DB_PATH})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()