"""Локальная проверка без облака: отдаёт site/ и эмулирует вызов функций Supabase (pr_*)
поверх локального PostgreSQL, в котором выполнен supabase/priem.sql. Только для разработки.

    PR_PG_DSN="postgresql://postgres@localhost:5432/postgres" python -m backend.dev_server --port 8200
"""
from __future__ import annotations

import argparse
import json
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

SITE = Path(__file__).resolve().parent.parent / "site"
FN_RE = re.compile(r"^/rest/v1/rpc/(pr_[a-z_]+)$")
ARG_RE = re.compile(r"^p_[a-z_]+$")


class Handler(SimpleHTTPRequestHandler):
    dsn = ""

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(SITE), **kw)

    def log_message(self, *a):
        pass

    def send_body(self, code: int, body: bytes, ctype: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/js/config.js":
            return self.send_body(200, ('window.PRIEM_CONFIG = { mode: "supabase", supabaseUrl: location.origin, '
                                        'supabaseKey: "sb_publishable_local_test", nameEntry: false };').encode(), "text/javascript")
        super().do_GET()

    def do_POST(self):
        m = FN_RE.match(self.path)
        if not m or not self.headers.get("apikey"):
            return self.send_body(404, b'{"message":"not found"}', "application/json")
        try:
            args = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            if not all(ARG_RE.match(k) for k in args):
                raise ValueError
            params = [Jsonb(v) if isinstance(v, (dict, list)) else v for v in args.values()]
            named = ", ".join(f"{k} => %s" for k in args)
            with psycopg.connect(self.dsn) as con:
                con.execute("set local role anon")
                row = con.execute(f"select to_jsonb({m.group(1)}({named}))", params).fetchone()
            self.send_body(200, json.dumps(row[0], ensure_ascii=False).encode(), "application/json")
        except psycopg.Error as e:
            code = e.sqlstate or ""
            status = 401 if code == "42501" else 404 if code == "42883" else 400
            self.send_body(status, json.dumps({"code": code, "message": e.diag.message_primary}, ensure_ascii=False).encode(), "application/json")
        except ValueError:
            self.send_body(400, b'{"message":"bad request"}', "application/json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8200)
    a = ap.parse_args()
    Handler.dsn = os.environ["PR_PG_DSN"]
    print(f"http://localhost:{a.port}")
    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
