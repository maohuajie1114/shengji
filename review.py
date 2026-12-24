"""Double Up match/review server. Standard library only, listen on loopback."""
from __future__ import annotations

import argparse
from functools import lru_cache
import hashlib
from http.client import HTTPConnection, HTTPException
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
MANUAL = ROOT / "build" / ("manual.exe" if os.name == "nt" else "manual")
MODES = {"ai": str(MODEL), "base": "base", "random": "random"}
FILES = {"index.html": "text/html", "style.css": "text/css", "logo.svg": "image/svg+xml",
         "localization.js": "text/javascript",
         "locales/site.zh-CN.js": "text/javascript", "locales/rules.zh-CN.js": "text/javascript",
         "locales/matches.zh-CN.js": "text/javascript", "locales/record.zh-CN.js": "text/javascript",
         "navigation.css": "text/css", "rulebook.js": "text/javascript",
         "manual.html": "text/html", "manual.js": "text/javascript", "manual.css": "text/css",
         "prelude.js": "text/javascript", "prelude.css": "text/css",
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
            messages = {b"play not found":"Play not found.", b"bad alternative":"The candidates have changed. Generate the match again.",
                        b"game not found":"Game not found.", b"invalid lead":"Lead cards of the same suit. All trumps count as one suit.",
                        b"wrong count":"Play the same number of cards as the leader.",
                        b"invalid follow":"Follow suit, matching tractors first and then pairs. If short, play all cards of that suit."}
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
                    raise ValueError("Select valid cards from your hand.")
                choice = "cards="+",".join(values)
            else:
                choice = integer("option", 3)
                if not choice:
                    raise ValueError("Choose another candidate.")
            branch = (integer("game", 511), integer("trick", 24), integer("play", 3), choice)
        return "application/json", replay(seed, a, b, branch, model_id())
    name = "index.html" if url.path == "/" else url.path[1:]
    if name not in FILES:
        raise FileNotFoundError(name)
    return FILES[name], (WEB / name).read_bytes()


def manual(data):
    """Send only one hand, the public play history and an optional known kitty."""
    def integer(value, lo, hi):
        if type(value) is not int or not lo <= value <= hi:
            raise ValueError("Value out of range.")
        return value

    def array(values, lo, hi):
        if not isinstance(values, list) or not lo <= len(values) <= hi:
            raise ValueError("Invalid card or record count.")
        return values

    def cards(values, lo=0, hi=25):
        array(values, lo, hi)
        return [len(values), *(integer(c, 0, 53) for c in values)]

    if not isinstance(data, dict):
        raise ValueError("Unrecognized game record.")
    moves = array(data["moves"], 0, 100)
    target = integer(data.get("evalIndex", -1), -2, len(moves)-1)
    seq = [integer(x,3,14) for x in array(data["levels"],2,2)]
    seq.extend([integer(data["dealer"],0,3), integer(data["trump"],-1,3),
                integer(data["owner"],-1,3), target])
    seq.extend(cards(data["hand"],25,25))
    seq.extend(cards(data.get("kitty",[]),0,8))
    for exposed in array(data.get("shown",[[],[],[],[]]),4,4):
        seq.extend(cards(exposed))
    # Even when a saved game is reviewed, no later move reaches the evaluator.
    if target != -1:
        moves = moves[:target+1] if target >= 0 else []
    seq.append(len(moves))
    for move in moves:
        if not isinstance(move,dict):
            raise ValueError("Invalid play format.")
        seq.append(integer(move["seat"],0,3))
        seq.extend(cards(move["cards"],1))
        seq.extend(cards(move.get("attempt",[])))
        seq.append(integer(move.get("penalty",0),0,125))
    if not MANUAL.is_file():
        raise RuntimeError("The recording engine is missing. Stop the server and open start game.cmd.")
    with SLOTS:
        proc = subprocess.run([MANUAL, MODEL], input=(" ".join(map(str,seq))+"\n").encode(),
                              capture_output=True, timeout=30, cwd=ROOT)
    if proc.returncode:
        raise RuntimeError("The local engine failed. Check the record and try again.")
    result = json.loads(proc.stdout)
    result["model"] = model_id()
    return result


class ReviewServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can silently attach two listeners to the same port.
    allow_reuse_address = os.name != "nt"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/api/manual":
            return self.send_error(404)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            length=int(self.headers.get("Content-Length","0"))
            if not 0<length<=65536:
                return self.send_error(413)
            payload=json.loads(self.rfile.read(length))
            result=manual(payload)
            code=400 if "error" in result else 200
        except (KeyError, ValueError, TypeError, RecursionError) as exc:
            code,result=400,{"error":str(exc)}
        except (RuntimeError, subprocess.TimeoutExpired, OSError) as exc:
            self.log_error("%s",exc)
            code,result=503,{"error":"The rating engine is unavailable. Restart the local server."}
        self.reply(code,"application/json",json.dumps(result,ensure_ascii=False).encode())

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
        self.reply(code,kind,data)

    def reply(self,code,kind,data):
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


def review_running(port):
    """Reuse the browser's local storage origin if the running server supports both pages."""
    conn = HTTPConnection("127.0.0.1", port, timeout=1)
    try:
        conn.request("GET", "/localization.js")
        response = conn.getresponse()
        page = (WEB / "localization.js").read_bytes()
        return response.status == 200 and response.read(len(page)+1) == page
    except (OSError, HTTPException):
        return False
    finally:
        conn.close()


def serve(port, launch):
    if not all(path.is_file() for path in (EXE, MANUAL, MODEL)):
        raise FileNotFoundError("Run build.ps1 and check models/champion.txt first.")
    if launch and port and review_running(port):
        webbrowser.open(f"http://127.0.0.1:{port}/")
        return
    try:
        server = ReviewServer(("127.0.0.1", port), Handler)
    except OSError:
        if not launch:
            raise
        server = ReviewServer(("127.0.0.1", 0), Handler)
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
