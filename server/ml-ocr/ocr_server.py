"""fincom-ocr: scanned pages and bill photos read on FinCom's own Mumbai server (RapidOCR PP-OCRv5, ocr_page.py), so the
page stays in India. Called only by the edge function gateway, which falls back to Google Vision on any error, delay,
refusal or ok=false. Same pattern as the voice server (server/ml-asr/asr_server.py).
  GET  /health -> {"ok": true}
  POST /ocr    headers: X-Ocr-Key (the shared key), Content-Type image/png|jpeg|webp; body: the page (at most 8 MB,
       12 megapixels) -> 200 with ocr_page's JSON {ok, why, words, lines, text, secs} | {"ok": false, "error"} with
       401/400/411/413/415/503
The page is read from memory and never written to disk; the log has the status, the size, the word count and the time
only (never the words). Listens on 127.0.0.1 only; Caddy in front gives it https. One page at a time, read by a worker
process (ocr_page.py --serve, models loaded once): a second page waiting more than WAIT_SECS is refused at once (503), and
a page taking more than PAGE_SECS has its worker killed (503; a new one starts), so a page the gateway gave up on (it
waits 20 s) never holds the lock. The gateway then asks Google."""
import hmac, io, json, os, select, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 12_000_000         # the app sends at most 3000 px a side; a small file can unpack to a huge image: refused unread
WAIT_SECS = 2
PAGE_SECS = 15                  # WAIT_SECS + PAGE_SECS stays under the gateway's 20 s
MAGIC = {"image/png": (b"\x89PNG\r\n\x1a\n",), "image/jpeg": (b"\xff\xd8\xff",), "image/webp": (b"RIFF",)}


def pixels(img):
    """width x height from the image's header (Pillow reads only the header here); None when it is not an image."""
    try:
        from PIL import Image
        with Image.open(io.BytesIO(img)) as im:
            return im.size[0] * im.size[1]
    except Exception:
        return None


class Worker:
    """ocr_page.py --serve in a child process; one page at a time; killed and started again when a page takes longer
    than page_secs or the child dies. Pipe: "<bytes>\n" + the image in; one JSON line out."""
    def __init__(self, cmd, page_secs=PAGE_SECS):
        self.cmd, self.page_secs, self.p, self.lock = cmd, page_secs, None, threading.Lock()

    def _start(self):
        self.p = subprocess.Popen(self.cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=sys.stderr)

    def _fail(self, why):
        if self.p is not None:
            self.p.kill(); self.p.wait(); self.p.stdin.close(); self.p.stdout.close()
        self._start()   # the models load again now, not on the next page's time
        return {"ok": False, "error": why}

    def run(self, img):
        """-> ocr_page's answer; {"ok": False, "error"} when the worker was too slow or died; None when busy."""
        if not self.lock.acquire(timeout=WAIT_SECS):
            return None
        try:
            if self.p is None or self.p.poll() is not None:
                self._start()
            try:
                self.p.stdin.write(b"%d\n" % len(img) + img)
                self.p.stdin.flush()
            except (BrokenPipeError, OSError):
                return self._fail("the worker stopped")
            if not select.select([self.p.stdout], [], [], self.page_secs)[0]:
                return self._fail("too slow (over %d s)" % self.page_secs)
            line = self.p.stdout.readline()
            try:
                return json.loads(line)
            except ValueError:
                return self._fail("the worker stopped")
        finally:
            self.lock.release()


def make_handler(key, worker):
    if len(key) < 32:
        raise SystemExit("OCR_KEY must be at least 32 characters")

    class H(BaseHTTPRequestHandler):
        server_version = "fincom-ocr"
        sys_version = ""

        def log_message(self, fmt, *args):   # the default log line; ours is below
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
            code, body, n = self.answer()
            self.close_connection = True   # a refused body may be unread
            self.send(code, body)
            print("%s POST /ocr %d %dKB ok=%s words=%d %dms" % (time.strftime("%Y-%m-%dT%H:%M:%S"), code, n // 1024, body.get("ok"),
                                                              len(body.get("words") or ()), (time.time() - t0) * 1000), flush=True)

        def answer(self):
            if self.path != "/ocr":
                return 404, {"ok": False, "error": "not here"}, 0
            if not hmac.compare_digest(self.headers.get("X-Ocr-Key", "").encode(), key.encode()):
                return 401, {"ok": False, "error": "key wrong"}, 0
            ctype = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
            if ctype not in MAGIC:
                return 415, {"ok": False, "error": "send png, jpeg or webp"}, 0
            try:
                n = int(self.headers.get("Content-Length", ""))
            except ValueError:
                return 411, {"ok": False, "error": "Content-Length needed"}, 0
            if n > MAX_BYTES:
                return 413, {"ok": False, "error": "at most 8 MB"}, n
            if n <= 0:
                return 400, {"ok": False, "error": "no image"}, 0
            img = self.rfile.read(n)
            if len(img) != n:
                return 400, {"ok": False, "error": "the image was cut short"}, n
            px = pixels(img) if img.startswith(MAGIC[ctype]) else None
            if px is None:
                return 400, {"ok": False, "error": "not a %s image" % ctype.split("/")[1]}, n
            if px > MAX_PIXELS:
                return 413, {"ok": False, "error": "at most 12 megapixels"}, n
            r = worker.run(img)
            if r is None:
                return 503, {"ok": False, "error": "busy"}, n
            return (200 if "error" not in r else 503), r, n

    return H


def main():
    port = int(os.environ.get("OCR_PORT", "8092"))
    worker = Worker([sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), "ocr_page.py"), "--serve"])
    worker._start()   # models loaded before the first page, so it is not the one that waits
    srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(os.environ.get("OCR_KEY", ""), worker))
    print("fincom-ocr on 127.0.0.1:%d" % port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
