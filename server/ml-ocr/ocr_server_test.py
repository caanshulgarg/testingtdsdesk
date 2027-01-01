"""python3 server/ml-ocr/ocr_server_test.py - the Mumbai OCR server (ocr_server.py): the shared key is required, the size,
type and pixel limits, a file that is not the image it says refused, busy refused at once (the gateway then asks Google),
and one real page read through it (RapidOCR). Made-up pages only."""
import http.client, io, json, os, sys, threading, time, unittest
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
    def __init__(self, hold=0):
        self.hold, self.seen = hold, []

    def __call__(self, img):
        self.seen.append(len(img)); time.sleep(self.hold)
        return {"ok": True, "why": "", "words": [{"s": "made", "x": 1, "y": 2, "w": 3, "h": 4, "conf": 99}], "lines": 1, "text": "made", "secs": 0}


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
            O.make_handler("short")

    def test_limits(self):
        self.assertEqual(post(self.srv, headers={"Content-Length": str(O.MAX_BYTES + 1)})[0], 413, "over 8 MB: refused from Content-Length, unread")
        self.assertEqual(post(self.srv, ctype="application/pdf")[0], 415, "not an image type")
        self.assertEqual(post(self.srv, body=b"")[0], 400, "no image")
        self.assertEqual(post(self.srv, path="/other")[0], 404)
        self.assertEqual(post(self.srv, body=b"%PDF-1.7 made up")[0], 400, "says png, is not")
        self.assertEqual(post(self.srv, body=png(), ctype="image/jpeg")[0], 400, "says jpeg, is png")
        self.assertEqual(post(self.srv, body=b"\x89PNG\r\n\x1a\n" + b"\0" * 50)[0], 400, "a png's start, then junk")
        big = png(8000, 6000)   # 48 megapixels in a small file
        self.assertLess(len(big), O.MAX_BYTES)
        self.assertEqual(post(self.srv, body=big)[0], 413, "over 40 megapixels")
        self.assertEqual(self.read.seen, [], "nothing was read")

    def test_busy_refused_not_queued(self):
        srv = serve(FakeRead(hold=O.WAIT_SECS + 1.5))
        try:
            out = []
            t = threading.Thread(target=lambda: out.append(post(srv)[0])); t.start()
            time.sleep(0.3)
            t0 = time.time()
            self.assertEqual(post(srv)[0], 503, "a second page while one is being read")
            self.assertLess(time.time() - t0, O.WAIT_SECS + 1)
            t.join()
            self.assertEqual(out, [200])
        finally:
            srv.shutdown(); srv.server_close()

    def test_health(self):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_address[1], timeout=5)
        c.request("GET", "/health"); self.assertEqual(c.getresponse().status, 200)


class RealPage(unittest.TestCase):
    def test_read_through_the_server(self):
        srv = serve(O.ocr_page.read)
        try:
            code, j = post(srv, body=png(700, 120, "GSTIN 27AAPFS1234K1Z5"))
            self.assertEqual(code, 200)
            self.assertTrue(j["ok"], j)
            self.assertIn("27AAPFS1234K1Z5", "".join(j["text"].split()))
            code, j = post(srv, body=png())   # a blank page: read, but not ok, so the gateway asks Google
            self.assertEqual((code, j["ok"], j["why"]), (200, False, "no text found"))
        finally:
            srv.shutdown(); srv.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
