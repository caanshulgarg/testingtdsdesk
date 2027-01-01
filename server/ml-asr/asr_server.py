"""fincom-asr: voice typing's listening on FinCom's own Mumbai server (TinyASR, Telegram, Apache-2.0), so the voice stays
in India. Called only by the edge function fincom-transcribe, which falls back to Groq's Whisper on any error or delay.
  GET  /health -> {"ok": true}
  POST /asr?lang=en|hi|auto   headers: X-Asr-Key (the shared key), Content-Type audio/*, optional X-Asr-Phrases
       (base64 of UTF-8 names, one a line, to bias towards); body: the clip (webm, ogg, mp4 or wav; at most 5 MB, 60 s)
       -> {"ok": true, "text", "lang", "secs", "ms"} | {"ok": false, "error"} with 401/400/413/415/503
The audio and the words are never written anywhere: the log has the status, the seconds and the time taken only.
Listens on 127.0.0.1 only; Caddy in front gives it https. Standard library only (python3 on Ubuntu)."""
import base64, hmac, json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

MAX_BYTES = 5 * 1024 * 1024
MAX_SECS = 60
MAX_PHRASES_B64 = 32 * 1024     # the header; at most MAX_PHRASES names of 80 characters are used
MAX_PHRASES = 300
WAIT_SECS = 4                   # a clip waiting longer than this for the one worker is refused: Whisper takes it
RUN_SECS = 40                   # a 60 s clip takes ~7 s; a worker still busy after this is killed (and started again)
TYPES = {"audio/webm", "video/webm", "audio/ogg", "audio/mp4", "video/mp4", "audio/x-m4a", "audio/m4a", "audio/aac",
         "audio/wav", "audio/x-wav", "audio/wave"}
LANGS = {"en", "hi", "auto"}


class Worker:
    """The one TinyASR process (models loaded once, ~120 MB each); one clip at a time; restarted if it dies."""
    def __init__(self, cmd, timeout=RUN_SECS):
        self.cmd, self.p, self.lock, self.timeout = cmd, None, threading.Lock(), timeout

    def _start(self):
        self.p = subprocess.Popen(self.cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=sys.stderr)

    def run(self, lang, pcm, phrases):
        """-> (ok, lang or error, text); None when the worker is busy for longer than WAIT_SECS."""
        if not self.lock.acquire(timeout=WAIT_SECS):
            return None
        try:
            if self.p is None or self.p.poll() is not None:
                self._start()
            head = "%s %d %d\n" % (lang, len(pcm) // 4, len(phrases))
            p, hung = self.p, []
            # a watchdog for the write and the read alike: a hung worker is killed, so the lock is never held forever
            dog = threading.Timer(self.timeout, lambda: (hung.append(1), p.kill()))
            dog.start()
            try:
                self.p.stdin.write(head.encode() + "".join(x + "\n" for x in phrases).encode() + pcm)
                self.p.stdin.flush()
                line = self.p.stdout.readline().decode("utf-8", "replace").rstrip("\n")
            except (BrokenPipeError, OSError):
                line = ""
            finally:
                dog.cancel()
            if line.startswith("OK "):
                got, _, text = line[3:].partition("\t")
                return True, got, text.strip()
            if not line:
                self.p.kill(); self.p.wait(); self.p = None
                return False, "timeout" if hung else "the worker stopped", ""
            return False, line[4:][:200], ""
        finally:
            self.lock.release()


def decode(audio, ffmpeg="ffmpeg"):
    """The clip -> mono 16 kHz float32 little-endian PCM (bytes), at most MAX_SECS + 1 s; None when it is not audio."""
    try:
        r = subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-i", "pipe:0", "-t", str(MAX_SECS + 1), "-vn",
                            "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"], input=audio, capture_output=True, timeout=20)
    except (subprocess.TimeoutExpired, OSError):
        return None
    return r.stdout if r.returncode == 0 and r.stdout else None


def phrases_of(header):
    """X-Asr-Phrases -> the names (at most MAX_PHRASES, each trimmed to 80 characters, no empty ones); [] when unreadable."""
    if not header or len(header) > MAX_PHRASES_B64:
        return []
    try:
        raw = base64.b64decode(header, validate=True).decode("utf-8")
    except Exception:
        return []
    out = [" ".join(x.split())[:80] for x in raw.split("\n")]
    return [x for x in out if x][:MAX_PHRASES]


def make_handler(key, worker, decode_fn=decode):
    if len(key) < 32:
        raise SystemExit("ASR_KEY must be at least 32 characters")

    class H(BaseHTTPRequestHandler):
        server_version = "fincom-asr"
        sys_version = ""

        def log_message(self, fmt, *args):   # the default would log the query string; ours are logged below
            pass

        def send(self, code, body):
            b = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            if self.path == "/health":
                return self.send(200, {"ok": True})
            self.send(404, {"ok": False, "error": "not here"})

        def do_POST(self):
            t0 = time.time()
            code, body = self.answer(t0)
            self.close_connection = True   # a refused body may be unread
            self.send(code, body)
            print("%s POST /asr %d %.1fs audio %dms" % (time.strftime("%Y-%m-%dT%H:%M:%S"), code, body.get("secs", 0), (time.time() - t0) * 1000), flush=True)

        def answer(self, t0):
            u = urlparse(self.path)
            if u.path != "/asr":
                return 404, {"ok": False, "error": "not here"}
            if not hmac.compare_digest(self.headers.get("X-Asr-Key", "").encode(), key.encode()):
                return 401, {"ok": False, "error": "key wrong"}
            lang = (parse_qs(u.query).get("lang") or ["auto"])[0].lower()
            if lang not in LANGS:
                return 400, {"ok": False, "error": "lang must be en, hi or auto"}
            if self.headers.get("Content-Type", "").split(";")[0].strip().lower() not in TYPES:
                return 415, {"ok": False, "error": "send webm, ogg, mp4 or wav"}
            try:
                n = int(self.headers.get("Content-Length", ""))
            except ValueError:
                return 411, {"ok": False, "error": "Content-Length needed"}
            if n > MAX_BYTES:
                return 413, {"ok": False, "error": "at most 5 MB"}
            if n <= 0:
                return 400, {"ok": False, "error": "no audio"}
            audio = self.rfile.read(n)
            if len(audio) != n:
                return 400, {"ok": False, "error": "the clip was cut short"}
            pcm = decode_fn(audio)
            if pcm is None:
                return 400, {"ok": False, "error": "not audio this server can read"}
            secs = len(pcm) / 4 / 16000
            if secs > MAX_SECS + 0.5:
                return 413, {"ok": False, "error": "at most 60 seconds", "secs": secs}
            r = worker.run(lang, pcm, phrases_of(self.headers.get("X-Asr-Phrases", "")))
            if r is None:
                return 503, {"ok": False, "error": "busy", "secs": secs}
            ok, got, text = r
            if not ok:
                return 503, {"ok": False, "error": got, "secs": secs}
            return 200, {"ok": True, "text": text, "lang": got, "secs": round(secs, 2), "ms": int((time.time() - t0) * 1000)}

    return H


def main():
    key = os.environ.get("ASR_KEY", "")
    models = os.environ.get("ASR_MODELS", "/opt/fincom-asr/models")
    worker = Worker([os.environ.get("ASR_WORKER", "/opt/fincom-asr/bin/fincom-asr-worker"), models, os.environ.get("ASR_THREADS", "2")])
    port = int(os.environ.get("ASR_PORT", "8091"))
    srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(key, worker))
    print("fincom-asr on 127.0.0.1:%d" % port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
