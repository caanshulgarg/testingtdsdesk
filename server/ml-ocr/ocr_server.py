"""fincom-ocr: scanned pages and bill photos read on FinCom's own Mumbai server (RapidOCR PP-OCRv5, ocr_page.py), so the
page stays in India. Called only by the edge function gateway, which falls back to Google Vision on any error, delay,
refusal or ok=false. Same pattern as the voice server (server/ml-asr/asr_server.py).
  GET  /health -> {"ok": true}
  POST /ocr    headers: X-Ocr-Key (the shared key), Content-Type image/png|jpeg|webp; body: the page (at most 8 MB,
       40 megapixels) -> 200 with ocr_page's JSON {ok, why, words, lines, text, secs} | {"ok": false, "error"} with
       401/400/411/413/415/503
The page is read from memory and never written to disk; the log has the status, the size, the word count and the time
only (never the words). Listens on 127.0.0.1 only; Caddy in front gives it https. One page at a time: a second one
waiting more than WAIT_SECS is refused at once (503), and the gateway asks Google instead."""
import hmac, io, json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ocr_page

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 40_000_000         # a small file can unpack to a huge image (a decompression bomb): refused before reading
WAIT_SECS = 2
MAGIC = {"image/png": (b"\x89PNG\r\n\x1a\n",), "image/jpeg": (b"\xff\xd8\xff",), "image/webp": (b"RIFF",)}


def pixels(img):
    """width x height from the image's header (Pillow reads only the header here); None when it is not an image."""
    try:
        from PIL import Image
        with Image.open(io.BytesIO(img)) as im:
            return im.size[0] * im.size[1]
    except Exception:
        return None


def make_handler(key, read=ocr_page.read, lock=None):
    if len(key) < 32:
        raise SystemExit("OCR_KEY must be at least 32 characters")
    lock = lock or threading.Lock()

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
                return 413, {"ok": False, "error": "at most 40 megapixels"}, n
            if not lock.acquire(timeout=WAIT_SECS):
                return 503, {"ok": False, "error": "busy"}, n
            try:
                return 200, read(img), n
            finally:
                lock.release()

    return H


def main():
    port = int(os.environ.get("OCR_PORT", "8092"))
    srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(os.environ.get("OCR_KEY", "")))
    ocr_page._ocr()   # models loaded before the first page, so it is not the one that waits
    print("fincom-ocr on 127.0.0.1:%d" % port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
