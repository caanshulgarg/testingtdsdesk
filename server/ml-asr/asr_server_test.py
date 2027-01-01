"""python3 server/ml-asr/asr_server_test.py - the Mumbai voice server (asr_server.py) with a fake TinyASR worker and fake
audio: the shared key is required, the size, length, type and language limits, the hints capped, busy refused at once
(the edge function then asks Groq), and the worker's pipe protocol (a dead worker restarted). Made-up data only."""
import base64, http.client, json, os, sys, tempfile, threading, time, unittest
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import asr_server as A

KEY = "k" * 40
SEC = 16000 * 4   # bytes of PCM in one second


class FakeWorker:
    def __init__(self, answer=(True, "hi", "made up words"), hold=0):
        self.answer, self.hold, self.seen, self.lock = answer, hold, [], threading.Lock()

    def run(self, lang, pcm, phrases):
        if not self.lock.acquire(timeout=0.2):
            return None
        try:
            self.seen.append((lang, len(pcm), phrases))
            time.sleep(self.hold)
            return self.answer
        finally:
            self.lock.release()


def serve(worker, decode=lambda b: b"\0" * (SEC * 5)):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), A.make_handler(KEY, worker, decode))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def post(srv, body=b"clip", key=KEY, lang="hi", ctype="audio/webm", headers=None):
    c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=10)
    h = {"Content-Type": ctype, **({"X-Asr-Key": key} if key is not None else {}), **(headers or {})}
    c.request("POST", "/asr?lang=" + lang, body=body, headers=h)
    r = c.getresponse()
    return r.status, json.loads(r.read() or b"{}")


class Server(unittest.TestCase):
    def setUp(self):
        self.w = FakeWorker()
        self.srv = serve(self.w)

    def tearDown(self):
        self.srv.shutdown(); self.srv.server_close()

    def test_answers(self):
        code, j = post(self.srv)
        self.assertEqual((code, j["ok"], j["text"], j["lang"]), (200, True, "made up words", "hi"))
        self.assertEqual(self.w.seen[0][:2], ("hi", SEC * 5))

    def test_key_required(self):
        for key in (None, "", "wrong", KEY[:-1], KEY + "x"):
            self.assertEqual(post(self.srv, key=key)[0], 401, key)
        self.assertEqual(self.w.seen, [], "the worker never ran without the key")

    def test_short_key_refused_at_start(self):
        with self.assertRaises(SystemExit):
            A.make_handler("short", self.w)

    def test_limits(self):
        self.assertEqual(post(self.srv, headers={"Content-Length": str(A.MAX_BYTES + 1)})[0], 413, "over 5 MB: refused from Content-Length, unread")
        self.assertEqual(post(self.srv, ctype="application/pdf")[0], 415, "not audio")
        self.assertEqual(post(self.srv, lang="fr")[0], 400, "a language other than en, hi or auto")
        self.assertEqual(post(self.srv, body=b"")[0], 400, "no audio")
        long = serve(self.w, decode=lambda b: b"\0" * (SEC * 61))
        try:
            self.assertEqual(post(long)[0], 413, "over 60 s of audio")
        finally:
            long.shutdown(); long.server_close()
        bad = serve(self.w, decode=lambda b: None)
        try:
            self.assertEqual(post(bad)[0], 400, "not readable audio")
        finally:
            bad.shutdown(); bad.server_close()
        self.assertEqual(self.w.seen, [], "the worker never ran")

    def test_hints_capped(self):
        names = "\n".join("Made Up Party %d Traders" % i for i in range(400)) + "\n" + "X" * 500
        post(self.srv, headers={"X-Asr-Phrases": base64.b64encode(names.encode()).decode()})
        got = self.w.seen[-1][2]
        self.assertEqual(len(got), A.MAX_PHRASES)
        self.assertTrue(all(len(x) <= 80 for x in got))
        post(self.srv, headers={"X-Asr-Phrases": "not base64!"})
        self.assertEqual(self.w.seen[-1][2], [], "unreadable hints: none")

    def test_busy_refused_not_queued(self):
        slow = FakeWorker(hold=1.0)
        srv = serve(slow)
        try:
            out = []
            t = threading.Thread(target=lambda: out.append(post(srv)[0])); t.start()
            time.sleep(0.2)
            self.assertEqual(post(srv)[0], 503, "a second clip while the worker is busy")
            t.join()
            self.assertEqual(out, [200])
        finally:
            srv.shutdown(); srv.server_close()

    def test_worker_error_is_503(self):
        srv = serve(FakeWorker(answer=(False, "heard ta", "")))
        try:
            self.assertEqual(post(srv, lang="auto")[0], 503)
        finally:
            srv.shutdown(); srv.server_close()

    def test_health(self):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_address[1], timeout=5)
        c.request("GET", "/health"); self.assertEqual(c.getresponse().status, 200)


FAKE = r'''
import sys
inp, out = sys.stdin.buffer, sys.stdout.buffer
while True:
    head = inp.readline()
    if not head: break
    lang, n, k = head.split(); n, k = int(n), int(k)
    ph = [inp.readline().decode().strip() for _ in range(k)]
    pcm = inp.read(n * 4)
    if lang == b"en" and ph == ["die"]: sys.exit(1)
    if lang == b"en" and ph == ["hang"]:
        import time; time.sleep(60)
    out.write(("OK %s\t%d samples, %d hints\n" % (lang.decode(), len(pcm) // 4, len(ph))).encode()); out.flush()
'''


class WorkerPipe(unittest.TestCase):
    def test_protocol_and_restart(self):
        with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as f:
            f.write(FAKE)
        try:
            w = A.Worker([sys.executable, f.name])
            self.assertEqual(w.run("hi", b"\0" * 400, ["Made Up Co"]), (True, "hi", "100 samples, 1 hints"))
            self.assertEqual(w.run("en", b"", ["die"])[0], False, "the worker died: an error, not a hang")
            self.assertEqual(w.run("en", b"\0" * 8, []), (True, "en", "2 samples, 0 hints"), "started again")
            w.p.kill()
            slow = A.Worker([sys.executable, f.name], timeout=1)
            t0 = time.time()
            self.assertEqual(slow.run("en", b"", ["hang"]), (False, "timeout", ""), "a hung worker: timeout, not a held lock")
            self.assertLess(time.time() - t0, 5)
            self.assertEqual(slow.run("hi", b"\0" * 4, []), (True, "hi", "1 samples, 0 hints"), "started again after the timeout")
            slow.p.kill()
        finally:
            os.unlink(f.name)


if __name__ == "__main__":
    unittest.main(verbosity=2)
