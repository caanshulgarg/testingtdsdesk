"""python3 run_mixed_batch_id.py - a Tally id for a batch with an entry altered (next-fix-post-speed, 09-Dec-2026).
Tally's answer for a batch where FinCom's REMOTEID altered an entry already there (created + altered) is not a run of new
ids one after another: its last id and count are not shown as this entry's id or as a range (Post page: postTallyIdOf;
Ask FinCom's card: tallyIdOf). A batch with nothing altered is shown as before. Made-up data only.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_mixed_batch_id.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MIXED_BATCH_PORT") or 8379)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_function("() => typeof postTallyIdOf === 'function'", timeout=60000)
    E = pg.evaluate
    e = "{id: 'b1', x: {invoiceNo: 'MU/7'}, tally: {}}"
    r = E("() => postTallyIdOf(%s, {batchEnd: '9005', batchN: 3, created: 3, altered: 0, ok: true}, null, [], null)" % e)
    ok(r.get("batchEnd") == "9005" and r.get("batchN") == 3, "a batch of 3 new entries: shown as a batch, as before (%s)" % r)
    r = E("() => postTallyIdOf(%s, {batchEnd: '9005', batchN: 3, created: 2, altered: 1, ok: true}, null, [], null)" % e)
    ok(not r.get("batchEnd") and not r.get("vch"), "created 2 + altered 1: no batch range, no id guessed (%s)" % r)
    r = E("() => postTallyIdOf(%s, {batchEnd: '9005', batchN: 1, created: 0, altered: 1, ok: true}, null, [], null)" % e)
    ok(r.get("vch") != "9005", "one entry altered: its batch end is not shown as its id (%s)" % r)
    r = E("() => postTallyIdOf(%s, {vchId: '9004', batchEnd: '9005', batchN: 3, altered: 1, ok: true}, null, [], null)" % e)
    ok(r.get("vch") == "9004", "the bridge's exact id still shown in a mixed batch (%s)" % r)
    r = E("() => postTallyIdOf(%s, null, {batch_end: '9005', batch_n: 2, altered: 1}, [], null)" % e)
    ok(not r.get("batchEnd"), "the cloud's ids of a mixed batch: no range (%s)" % r)
    r = E("() => postTallyIdOf({id: 'b1', x: {}, tally: {batchEnd: '9005', batchN: 1, altered: 1}}, null, null, [], null)")
    ok(r.get("vch") != "9005", "the entry's own record of a mixed batch: no id guessed (%s)" % r)
    b.close()
ok(not errors, "no page errors %s" % errors[:2])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails))
