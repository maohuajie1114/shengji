"""Double Up match/review server. Standard library only, listen on loopback."""
from __future__ import annotations

import argparse
from functools import lru_cache
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import threading
from urllib.parse import parse_qs, urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
EXE = ROOT / "build" / ("doubleup.exe" if os.name == "nt" else "doubleup")
MODEL = ROOT / "models" / "champion.txt"
MODES = {"ai": str(MODEL), "base": "base", "random": "random"}
FILES = {"index.html": "text/html", "style.css": "text/css", "logo.svg": "image/svg+xml",
         "app.js": "text/javascript", "replay.js": "text/javascript", "sample.js": "text/javascript"}
SLOTS = threading.BoundedSemaphore(3)


def model_id():
    return hashlib.sha256(MODEL.read_bytes().strip()).hexdigest()[:12]


@lru_cache(maxsize=24)
def replay(seed, a, b, branch, version):
    with SLOTS:
        cmd = [EXE, "replay", str(seed), MODES[a], MODES[b], *map(str, branch)]
        p = subprocess.run(cmd, capture_output=True, timeout=30, cwd=ROOT)
        if p.returncode:
            messages = {b"play not found":"找不到出牌位置", b"bad alternative":"候选已变化，请重新生成",
                        b"game not found":"找不到该局", b"invalid lead":"领出须选同一门的牌，所有主牌算一门。",
                        b"wrong count":"跟牌张数必须与首家实际打出的张数一致。",
                        b"invalid follow":"请优先跟足同门牌，依次匹配拖拉机和对子。同门不足时须全部跟出。"}
            if branch and p.stderr.strip() in messages:
                raise ValueError(messages[p.stderr.strip()])
            raise RuntimeError(p.stderr.decode(errors="replace"))
        data = json.loads(p.stdout)
        data["model"] = version
        return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def request(path):
    url = urlsplit(path)
    if url.path in ("/api/match", "/api/branch"):
        q = parse_qs(url.query, strict_parsing=True, max_num_fields=8)
        def integer(key, upper):
            value = q[key][0]
            if not value.isascii() or not value.isdigit() or not 0 <= int(value) <= upper:
                raise ValueError(key)
            return int(value)
        seed = integer("seed", 4294967295)
        a, b = q.get("a", ["ai"])[0], q.get("b", ["base"])[0]
        if a not in MODES or b not in MODES:
            raise ValueError("Invalid player")
        branch = ()
        if url.path == "/api/branch":
            if "cards" in q:
                values = q["cards"][0].split(",")
                if ("option" in q or not 1<=len(values)<=25 or
                        any(not c.isascii() or not c.isdigit() or len(c)>2 or int(c)>53 for c in values)):
                    raise ValueError("请选择有效的手牌。")
                choice = "cards="+",".join(values)
            else:
                choice = integer("option", 3)
                if not choice:
                    raise ValueError("请选择其他候选。")
            branch = (integer("game", 511), integer("trick", 24), integer("play", 3), choice)
        return "application/json", replay(seed, a, b, branch, model_id())
    name = "index.html" if url.path == "/" else url.path[1:]
    if name not in FILES:
        raise FileNotFoundError(name)
    return FILES[name], (WEB / name).read_bytes()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        code = 200
        try:
            kind, data = request(self.path)
        except FileNotFoundError:
            return self.send_error(404)
        except (KeyError, ValueError) as exc:
            code, kind = 400, "application/json"
            data = json.dumps({"error": str(exc)}).encode()
        except (RuntimeError, subprocess.TimeoutExpired) as e:
            self.log_error("%s", e)
            return self.send_error(503, "Engine failed")
        self.send_response(code)
        self.send_header("Content-Type", kind+"; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                         "frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def serve(port, launch):
    if not EXE.is_file() or not MODEL.is_file():
        raise FileNotFoundError("Run build.ps1 and check models/champion.txt first.")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:
        if not launch:
            raise
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Double Up  {url}\nPress Ctrl+C to stop.", flush=True)
        if launch:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=18765)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--sample", action="store_true")
    args = ap.parse_args()
    if args.sample:
        data = replay(42, "ai", "base", (), model_id())
        (WEB / "sample.js").write_bytes(b"window.SAMPLE="+data+b";\n")
    else:
        serve(args.port, not args.no_browser)
