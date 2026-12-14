"""Собирает Edge Function ИИ-коннектора в build/priem-mcp и (с --deploy) публикует её в Supabase.

    python -m backend.build_connector            # только сборка
    python -m backend.build_connector --deploy   # сборка и публикация (нужен доступ к API Supabase)

Функция публикуется без проверки JWT: доступ даёт только ключ коннектора в адресе.
"""
from __future__ import annotations

import json
import shutil
import sys
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "priem-mcp"
SLUG = "priem-mcp"
FILES = {"index.ts": ROOT / "connector" / "index.ts", "mcp.js": ROOT / "connector" / "mcp.js",
         "engine.js": ROOT / "site" / "js" / "engine.js", "report.js": ROOT / "site" / "js" / "report.js"}


def build() -> Path:
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    for name, src in FILES.items():
        shutil.copy(src, OUT / name)
    form = json.loads((ROOT / "site" / "form.json").read_text("utf-8"))
    (OUT / "form.js").write_text("export default " + json.dumps(form, ensure_ascii=False) + ";\n", "utf-8")
    return OUT


def deploy(ref: str) -> None:
    boundary = uuid.uuid4().hex
    parts = [("metadata", "metadata.json", json.dumps({"entrypoint_path": "index.ts", "name": SLUG, "verify_jwt": False}).encode(), "application/json")]
    for f in sorted(OUT.iterdir()):
        parts.append(("file", f.name, f.read_bytes(), "application/javascript"))
    body = b""
    for field, fname, data, ctype in parts:
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{fname}\"\r\n"
                 f"Content-Type: {ctype}\r\n\r\n").encode() + data + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/functions/deploy?slug={SLUG}", data=body, method="POST",
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=120) as r:
        print(r.status, r.read().decode()[:300])


if __name__ == "__main__":
    build()
    print(f"Собрано: {OUT}")
    if "--deploy" in sys.argv:
        cfg = json.loads((ROOT / "deploy" / "priem-supabase.json").read_text())
        deploy(cfg["url"].split("//")[1].split(".")[0])
