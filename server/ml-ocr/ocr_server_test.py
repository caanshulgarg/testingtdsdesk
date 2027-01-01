"""python3 server/ml-ocr/ocr_server_test.py - the Mumbai OCR server (ocr_server.py): the shared key is required, the size,
type and pixel limits, a file that is not the image it says refused, busy refused at once (the gateway then asks Google),
the worker's pipe (a page over its time budget: the worker killed, the lock freed, the next page read; a dead worker
started again), and one real page read through it (RapidOCR in the worker). Made-up pages only."""
import http.client, io, json, os, sys, tempfile, threading, time, unittest
from http.server import ThreadingHTTPServer
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ocr_server as O

KEY = "k" * 40


def png(w=400, h=120, text=""):
    im = Image.new("RGB", (w, h), "white")
    if text: ImageDraw.Draw(im).text((20, 40), text, fill="black", font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30))
    b = io.BytesIO(); im.save(b, "PNG"); return b.getvalue()


class FakeRead:
    """as Worker: run(img) -> ocr_page's answer, {"ok": False, "error"} when the worker failed, None when busy"""
    def __init__(self, hold=0, answer=None):
        self.hold, self.seen, self.answer, self.lock = hold, [], answer, threading.Lock()

    def run(self, img):
        if not self.lock.acquire(timeout=0.2):
            return None
        try:
            self.seen.append(len(img)); time.sleep(self.hold)
            return self.answer or {"ok": True, "why": "", "words": [{"s": "made", "x": 1, "y": 2, "w": 3, "h": 4, "conf": 99}], "lines": 1, "text": "made", "secs": 0}
        finally:
            self.lock.release()


def serve(read):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), O.make_handler(KEY, read))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def post(srv, body=None, key=KEY, ctype="image/png", headers=None, path="/ocr"):
    c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=30)
    h = {"Content-Type": ctype, **({"X-Ocr-Key": key} if key is not None else {}), **(headers or {})}
    c.request("POST", path, body=png() if body is None else body, headers=h)
    r = c.getresponse()
    return r.status, json.loads(r.read() or b"{}")


class Server(unittest.TestCase):
    def setUp(self):
        self.read = FakeRead(); self.srv = serve(self.read)

    def tearDown(self):
        self.srv.shutdown(); self.srv.server_close()

    def test_answers(self):
        code, j = post(self.srv)
        self.assertEqual((code, j["ok"], j["words"][0]["s"]), (200, True, "made"))
        self.assertEqual(self.read.seen, [len(png())])

    def test_key_required(self):
        for key in (None, "", "wrong", KEY[:-1], KEY + "x"):
            self.assertEqual(post(self.srv, key=key)[0], 401, key)
        self.assertEqual(self.read.seen, [], "nothing read without the key")

    def test_short_key_refused_at_start(self):
        with self.assertRaises(SystemExit):
            O.make_handler("short", FakeRead())

    def test_limits(self):
        self.assertEqual(post(self.srv, headers={"Content-Length": str(O.MAX_BYTES + 1)})[0], 413, "over 8 MB: refused from Content-Length, unread")
        self.assertEqual(post(self.srv, ctype="application/pdf")[0], 415, "not an image type")
        self.assertEqual(post(self.srv, body=b"")[0], 400, "no image")
        self.assertEqual(post(self.srv, path="/other")[0], 404)
        self.assertEqual(post(self.srv, body=b"%PDF-1.7 made up")[0], 400, "says png, is not")
        self.assertEqual(post(self.srv, body=png(), ctype="image/jpeg")[0], 400, "says jpeg, is png")
        self.assertEqual(post(self.srv, body=b"\x89PNG\r\n\x1a\n" + b"\0" * 50)[0], 400, "a png's start, then junk")
        self.assertEqual(O.MAX_PIXELS, 12_000_000, "the app sends at most 3000 px a side (9 megapixels)")
        big = png(4000, 3100)   # 12.4 megapixels in a small file
        self.assertLess(len(big), O.MAX_BYTES)
        self.assertEqual(post(self.srv, body=big)[0], 413, "over 12 megapixels")
        self.assertEqual(self.read.seen, [], "nothing was read")

    def test_busy_refused_not_queued(self):
        srv = serve(FakeRead(hold=1.0))
        try:
            out = []
            t = threading.Thread(target=lambda: out.append(post(srv)[0])); t.start()
            time.sleep(0.3)
            t0 = time.time()
            self.assertEqual(post(srv)[0], 503, "a second page while one is being read")
            self.assertLess(time.time() - t0, 0.9)
            t.join()
            self.assertEqual(out, [200])
        finally:
            srv.shutdown(); srv.server_close()

    def test_worker_failure_is_503(self):
        srv = serve(FakeRead(answer={"ok": False, "error": "too slow (over 15 s)"}))
        try:
            self.assertEqual(post(srv), (503, {"ok": False, "error": "too slow (over 15 s)"}))
        finally:
            srv.shutdown(); srv.server_close()

    def test_health(self):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_address[1], timeout=5)
        c.request("GET", "/health"); self.assertEqual(c.getresponse().status, 200)


FAKE = r'''
import json, sys, time
inp, out = sys.stdin.buffer, sys.stdout.buffer
while True:
    head = inp.readline()
    if not head: break
    img = inp.read(int(head))
    if img == b"slow": time.sleep(30)
    if img == b"die": sys.exit(1)
    out.write((json.dumps({"ok": True, "n": len(img)}) + "\n").encode()); out.flush()
'''


class WorkerPipe(unittest.TestCase):
    def test_budget_restart_and_lock(self):
        with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as f:
            f.write(FAKE)
        try:
            w = O.Worker([sys.executable, f.name], page_secs=1.0)
            self.assertEqual(w.run(b"abcd"), {"ok": True, "n": 4})
            t0 = time.time()
            r = w.run(b"slow")
            self.assertEqual(r["ok"], False); self.assertIn("too slow", r["error"])
            self.assertLess(time.time() - t0, 3, "given up at the page's budget, not after the page")
            self.assertTrue(w.lock.acquire(timeout=0.1), "the lock was freed"); w.lock.release()
            self.assertEqual(w.run(b"xy"), {"ok": True, "n": 2}, "the next page read by a new worker")
            r = w.run(b"die")
            self.assertEqual(r["ok"], False, "the worker died: an error, not a hang")
            self.assertEqual(w.run(b"z"), {"ok": True, "n": 1}, "started again")
            w.p.kill()
        finally:
            os.unlink(f.name)


class RealPage(unittest.TestCase):
    def test_read_through_the_server(self):
        w = O.Worker([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ocr_page.py"), "--serve"])
        srv = serve(w)
        try:
            code, j = post(srv, body=png(700, 120, "GSTIN 27AAPFS1234K1Z5"))
            self.assertEqual(code, 200)
            self.assertTrue(j["ok"], j)
            self.assertIn("27AAPFS1234K1Z5", "".join(j["text"].split()))
            code, j = post(srv, body=png())   # a blank page: read, but not ok, so the gateway asks Google
            self.assertEqual((code, j["ok"], j["why"]), (200, False, "no text found"))
        finally:
            srv.shutdown(); srv.server_close(); w.p.kill()


if __name__ == "__main__":
    unittest.main(verbosity=2)
