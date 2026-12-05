"""python3 tests/run_hang_post_marks.py - "Page blocked" on the Purchase screen's Post to Tally (found 05-Dec-2026 while
fixing another freeze): a made-up client with 1,200 bills, 800 of them sent to Tally and not confirmed, blocked the page
for about 39 s at full CPU, in one timer of the Post chunk (PostStep's setTimeout: PostMarks.load, PostChecks.load,
postReconcile, PostIds.load, PostReg.load, TallyProof.check, then each bill sent and not confirmed checked afresh,
PostCheck.run), with about 2 s of forced layout.
The cause: PostCheck.run (src/js/59-post-preview.js) drew the whole page (render, React's flushSync) once to show the bill
"Checking Tally now…" and again, with refreshStats (every bill's counts, postBills), once its check came back. The timer
starts one check a bill, so for 800 bills 800 drawings of a page of 1,200 rows, and with no bridge here (the check comes
back at once, in the same task) 800 more drawings and 800 refreshStats: about the square of the bills in one task.
Now the checks started together from the page draw the page and count the bills once (PostCheck.soon: one drawing for the
checks started or come back in the same task); "Check now" on one bill draws at once as before.
Made-up data only. Checks:
  1. no bridge here (each check comes back at once): opening Post to Tally (#/c/<id>/post/bills) with BILLS (default
     1,200) made-up bills, two in three sent and not confirmed: no task over LONG_MS (default 2,000; 39-112 s before,
     under 300 ms after),
     the page drawn a few times (thousands before); every bill sent was checked ("Not checked yet: FinCom Bridge is not
     running on this computer") and stays under Errors;
  2. a made-up bridge here answering each bill's read after a few ms, a quarter of the bills found in its vouchers: no
     task over LONG_MS while the answers come (51-57 s before, under 200 ms after); the bills found are confirmed in Tally, the rest not found;
  3. the same buckets, Errors rows and checks' words as the build before the fix (DIGEST), in both cases.
Runs on the React build: app/dist-test (cd app && npm run legacy && npm run build:test), or TDSDESK_SITE."""
import os, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANG_MARKS_PORT") or 8354)
BILLS = int(os.environ.get("BILLS") or 1200)
LONG_MS = int(os.environ.get("LONG_MS") or 2000)
WAIT_S = int(os.environ.get("WAIT_S") or 180)
DIGEST = os.environ.get("DIGEST") or "39E88ACF/923D63FF"   # what the build before the fix (66238fa38) shows, cases 1 and 2
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# a made-up client: N approved bills, two in three sent to Tally (through the bridge, 50 hours ago) and not confirmed
SETUP = """([name, n, pre]) => {
  const at = new Date(Date.now() - 50 * 3600e3).toISOString(), made = new Date(Date.now() - 400 * 3600e3).toISOString();
  const c = newCompany({name, gstin: ""}); c.tallyName = name; S.companies[c.id] = c; c.stats = {};
  const entries = {};
  for (let i = 0; i < n; i++){ const id = pre + String(i).padStart(5, "0"), sent = i % 3 !== 0;
    entries[id] = {id, status: "approved", createdAt: made, fileName: id + ".pdf", natureId: "contract", uncertain: [], exportedAt: sent ? at : undefined, postedVia: sent ? "bridge" : undefined, postVerified: false,
      x: {vendorName: "Made Up Vendor " + (i % 97), invoiceNo: "ZM-" + i, invoiceDate: "2026-10-" + String(1 + i % 28).padStart(2, "0"), taxable: 1000 + i, cgst: 90, sgst: 90, total: 1180 + i}}; }
  S.data[c.id] = {parties: {}, entries, loaded: true}; refreshStats(c.id); return c.id; }"""
# the page's drawings counted, the long tasks seen
INSTR = """() => { window.__lt = []; window.__draws = 0;
  if (!window.__wrapped){ window.__wrapped = 1; const r = window.render; window.render = function(){ window.__draws++; return r.apply(this, arguments); };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask'}); } }"""
# a made-up bridge here: each bill's read answered after a few ms, the vouchers of the bills i % 4 === 1 (FinCom's tag)
BRIDGE = """(cid) => { const co = CO(cid), ids = Object.keys(D(cid).entries).filter((id) => +id.slice(3) % 4 === 1), vs = ids.map((id, k) => ({guid: 'zg-' + id, number: String(k + 1), date: '20261001', type: 'Purchase', narration: 'Made-up bill TDSDesk:' + id, entries: []}));
  window.__tv = window.tallyVia; window.tallyVia = (c) => c && c.id === cid ? 'bridge' : window.__tv(c);
  window.__bc = Bridge.call; let k = 0; window.__asked = 0;
  Bridge.call = (url) => /^\\/vouchers\\?/.test(url) ? new Promise((r) => { window.__asked++; setTimeout(() => r({vouchers: vs}), 5 + (k++ * 7) % 60); }) : window.__bc.apply(Bridge, arguments); return vs.length; }"""
UNBRIDGE = "() => { window.tallyVia = window.__tv; Bridge.call = window.__bc; }"
BUSY = "(cid) => Object.keys(D(cid).entries).filter((id) => PostCheck.st[id] && PostCheck.st[id].busy).length"
# what the page counts and says, as text: the buckets, the Errors rows with their state, each bill's check's words
FIGS = """(cid) => { const b = postBills(cid), v = Object.values(D(cid).entries).sort((a, c) => +a.id.slice(3) - +c.id.slice(3));
  const errs = postTabRows(cid, 'errors').shown.map((x) => x.key + ':' + x.st.code).sort();
  return JSON.stringify([['ready', 'attention', 'sending', 'unknown', 'refused'].map((k) => [k, b[k].map((e) => e.id)]), errs, postTabCounts(cid),
    v.map((e) => [e.id, !!e.postVerified, billInTally(e), PostCheck.view(e).state, PostCheck.view(e).text.replace(/\\d\\d:\\d\\d/g, 'hh:mm'), (PostCheck.st[e.id] || {}).found ? 'found' : '-'])]); }"""
HASH = "(s) => { let h = 2166136261; for (const c of s){ h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).toUpperCase(); }"
SUM = """(cid) => { const v = Object.values(D(cid).entries), sent = v.filter((e) => e.exportedAt), b = postBills(cid);
  return {sent: sent.length, checked: sent.filter((e) => PostCheck.st[e.id] && !PostCheck.st[e.id].busy).length, confirmed: v.filter((e) => e.postVerified).length,
    notfound: sent.filter((e) => PostCheck.view(e).state === 'notfound').length, nobridge: sent.filter((e) => /FinCom Bridge is not running/.test(PostCheck.view(e).text)).length,
    ready: b.ready.length, attention: b.attention.length, shown: document.querySelectorAll('#app [data-post-page]').length}; }"""

def settle(pg, cid):
    for _ in range(WAIT_S * 2):
        pg.wait_for_timeout(500)
        if pg.evaluate(BUSY, cid) == 0:
            pg.wait_for_timeout(1500)
            if pg.evaluate(BUSY, cid) == 0: return True
    return False

digests = []
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1366, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(1500)
    for case, name in ((1, "Made Up Traders One"), (2, "Made Up Traders Two")):
        print("\n%d. %s" % (case, "No bridge here: each check comes back at once" if case == 1 else "A made-up bridge here answering after a few ms, a quarter of the bills found"))
        cid = pg.evaluate(SETUP, [name, BILLS, "zm" + "ab"[case - 1]])   # ids of their own (PostCheck.st is by entry id)
        pg.evaluate("(c) => Route.apply('#/c/' + c + '/dash')", cid); pg.wait_for_timeout(2500)
        found = pg.evaluate(BRIDGE, cid) if case == 2 else 0
        pg.evaluate(INSTR)
        pg.evaluate("(c) => Route.apply('#/c/' + c + '/post/bills')", cid)
        done = settle(pg, cid)
        m = pg.evaluate("() => ({lt: window.__lt.slice(), draws: window.__draws, asked: window.__asked || 0})")
        s = pg.evaluate(SUM, cid)
        worst = max(m["lt"] or [0])
        ok(done and s["shown"] == 1, "Post to Tally open for a made-up client of %d bills, %d sent and not confirmed; the checks finished: %s" % (BILLS, s["sent"], done))
        ok(worst <= LONG_MS, "   no task over %d ms: the longest %d ms (%d long tasks over 50 ms; the page drawn %d times)" % (LONG_MS, worst, len(m["lt"]), m["draws"]))
        if case == 1:
            ok(s["checked"] == s["sent"] and s["nobridge"] == s["sent"] and s["confirmed"] == 0 and s["attention"] == s["sent"] and s["ready"] == BILLS - s["sent"],
               "   every bill sent checked (%d), each \"Not checked yet: FinCom Bridge is not running on this computer\" (%d), %d confirmed; %d ready, %d under Errors"
               % (s["checked"], s["nobridge"], s["confirmed"], s["ready"], s["attention"]))
        else:
            want = len([i for i in range(BILLS) if i % 3 and i % 4 == 1])
            ok(m["asked"] == s["sent"] and s["checked"] == s["sent"] and s["confirmed"] == want and s["notfound"] == s["sent"] - want and s["attention"] == s["sent"] - want,
               "   each bill sent read once from the bridge (%d), %d found and confirmed in Tally (%d of the bridge's %d vouchers are bills sent), %d not found and under Errors"
               % (m["asked"], s["confirmed"], want, found, s["notfound"]))
            pg.evaluate(UNBRIDGE)
        digests.append(pg.evaluate(HASH, pg.evaluate(FIGS, cid)))
    print("\n3. The same as the build before the fix")
    ok("/".join(digests) == DIGEST, "the buckets, Errors rows, counts and each bill's check: %s (%s)" % ("/".join(digests), DIGEST))
    br.close()
srv.shutdown()
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
