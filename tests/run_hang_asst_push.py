"""python3 tests/run_hang_asst_push.py - "Page blocked" after an assistant upload on Purchase (FINCOM-APP-STAGING-1Y, staging
18-Dec-2026 06:08:51 UTC, release fincom-app-33f41ab64, build mxs1kgog-1574cd: heartbeat 4,582 ms late, 3,360 ms of script in
16 scripts, the longest 1,475 ms, invoker TimerHandler:setTimeout at character 1377229 of legacy.js; route client/invoices,
last_ui asst-upload-input, focus textarea#asstQ; the same shape as FINCOM-APP-STAGING-1R on client/sales).
What the report says, read in that build (33f41ab64's legacy.js, the staging build 485 characters longer before this
point: its other script, 1384097, is Live's ws.onmessage at 1383612): character 1376744 is BookItems.schedule's 300 ms timer,
the pass that sends a client's changed items (BookItems.pushNow, src/js/54). The context line Sentry shows (namesDecode's
entity regex, then match2b's prompt for GSTR-2B as "postContext") is only the first lines of the file: the hang watch
reports a script's character as a column of line 1 (app/src/hangWatch.js), so it is not where the time went.
The cause: a change from another computer (Live's message; the upload's own save or any colleague's) is taken into the
record of what the server holds (s.base, s.bv), and the next pass then found "the record changed since the last clean
pass" and cut EVERY part of the books into items and hashed each again (14,446 items, the audit run's 10 MB among them),
in one task: 0.85 s here, 3.9 s at 4x (an office PC). Now each part changed in the record since the clean pass is known
(BookItems.touch, s.tp), and only those parts and the parts whose text changed are looked at; the parts are read as text
(BookSync.openWorkParts), parsed, cut and hashed in slices (Books.slicer: the browser's turn between, a message not a timer).
The parts' text is JSON.stringify's own (app/src/lib/jsonSlices.js, out of legacy.js), checked part for part.
On made-up books (the fixture's large client copied 14 times, 51,758 entries, as run_hang_gst_year.py makes them), the
Purchase page, the assistant open, FinCom's cloud answered by this test's own server (the app's own Cloud.api), the CPU
SPEED_CPU (4) times slower (Emulation.setCPUThrottlingRate) for the timed steps:
  1. a made-up bill uploaded in the assistant while a colleague's change comes live (an allocation), then a save here
     and the pass after it: no task (long animation frame) over TASK_MS (default 200; it was 3,857 ms at 4x) from the
     upload to the pass's end, but GST's months worked out ahead while the page is idle after the drawing the change
     brought (GSTR.warmSoon, an idle callback of its own, 0.19-0.24 s at 4x: at most PAGE_MS, default 300); a 50 ms timer
     never later than BEAT_MS (default 300); the top bar says Saving… while the pass runs; nothing sent
     (the change is the server's own), and the record holds, item for item, what a full pass gives;
  2. the same result as a full pass (every item of the books compared with the record, the old way), case by case, each
     after a colleague's change so the record moved: a change here in another part (sent alone), a change here to the item
     that came (the later change here sent), an item taken out here (sent as removed), nothing changed (nothing sent,
     nothing hashed), each pass's longest task within TASK_MS; and the audit run changed: its changed items sent, the longest
     task within AUDIT_MS (default 2000; it was 4,551 at 4x): the run's list is ONE item of 10 MB, parsed and hashed in one
     piece (about 1.5 s at 4x; an item is the smallest thing the server keeps, so this is what remains);
  3. the pass with nothing changed and no change come: within TASK_MS, nothing hashed;
  (review of d0d110e40: slicing let other work in between)
  4. a change from another computer taken in the middle of a pass (as TDSReg.fresh did, outside the client's queue; it
     now reads through it): that pass sends neither an old version of the item that came nor an item just added as
     removed: it sends nothing and goes again (s.bv, s.base and BOOKS_REV seen before and after the read and the cut);
  5. an edit here between the parts' slices, an allocation moved from one part to another after the first was read (a
     state that never was): nothing sent from that read; then the move sent whole;
  6. the older one-blob path's file (src/js/96-books-blob.js) not loaded: push and pull say so on the client and do not
     throw, a push is tried again on its timer, tick goes on; a client whose blob is not brought over is not sent as
     items over an empty record (s.blobWait) until it is, then it is;
  7. leaving the page (beforeunload): the last pass not given the browser's turn between its slices, the change sent;
     slicing back after a second if the page stays.
  (re-review of 131424cf8)
  8. the blob file not loaded, then another computer saves this client's items: the pass goes through (no loop of
     pullNow and pushNow);
  9. another client's books saved every 50 ms (prefetch) during this client's pass: not sent again (each books' own save
     count, b.saveN, not the page's BOOKS_REV);
  10. these books saved during every pass (a busy page): the pass is sent again twice at most, then read without a turn
     between slices and sent; s.editAt not moved by the passes sent again (the timer set directly, not schedule()).
Made-up data only. ASST_PUSH_PORT (8347), SPEED_CPU (4), TASK_MS (200), BEAT_MS (300), AUDIT_MS (2000), PAGE_MS (300).
Runs on the React build: TDSDESK_SITE=../app/dist-test python3 run_hang_asst_push.py
BIG_DIR=a folder with Master.xml and DayBook.xml from mis_big_books.py (made in a temporary folder when not given)."""

import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("ASST_PUSH_PORT") or 8347)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = int(os.environ.get("TASK_MS") or 200)
BEAT_MS = int(os.environ.get("BEAT_MS") or 300)
AUDIT_MS = int(os.environ.get("AUDIT_MS") or 2000)
PAGE_MS = int(os.environ.get("PAGE_MS") or 300)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

root = tempfile.mkdtemp(prefix="hangbooks-")
os.symlink(os.path.abspath(SITE), os.path.join(root, "site"))
big = os.environ.get("BIG_DIR")
if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
    big = os.path.join(root, "bigxml")
    subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    # FinCom's cloud: the page hands this server the answer it computed, and gets it back over the network
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0); b = self.rfile.read(n)
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
SEED = open(os.path.join(HERE, "run_hang_gst_year.py")).read().split('SEED = """', 1)[1].split('"""', 1)[0].replace("\\\\", "\\")

# the cloud copy of these books (the same entries, each day kept), 5 new entries the bridge sent; FinCom's cloud answered
# from it, over a real request (the app's own Cloud.api: its wait, its stream); every item sent kept in window.__sent
CLOUD = r"""(NEW) => {
  const b = S.books;
  b.vouchers.forEach((v) => { if (v.alt == null || v.alt === "") v.alt = 100; });
  const days = {}; b.vouchers.forEach(v => { days[v.date] = "A1"; });
  const iso = d => d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8), now = new Date().toISOString();
  b.meta.cloud = {book: "zzbook", company: "ZZ BIG GST", ledgersAt: "L1", days, at: now};
  b.meta.copy = {book: "zzbook", seen: "S0", at: now, daysAt: "D1", fullAt: now};
  // the audit ran today (it is not due again): what repeats with each new entry, not the day's first audit
  const a = Audit.defaultRange(b); Audit.run(a.from, a.to, "by hand");
  const src = b.vouchers.slice(-400).filter(v => (v.ent || []).length >= 2 && Books.isSale(v)).slice(0, NEW);
  const heads = src.map((v, k) => ({guid: "zznew-" + k, day: iso(v.date), alter_id: 900 + k, vtype: v.type, vno: "ZN" + k, party: v.party, narration: "zz new", cancelled: false, optional: false, deleted_at: null,
    gstin: v.gstin || "", pos: v.pos || "", ref: "", ref_date: null, cmp_gstin: "", irn: "", irn_ack_date: null, tds_tally: null, tds_tally_alter_id: null}));
  const lines = []; src.forEach((v, k) => v.ent.forEach(e => lines.push({guid: "zznew-" + k, ledger: e.l, amount: e.a, hsn: e.h || null, rate: e.gr == null ? null : e.gr})));
  const thin = b.vouchers.map(v => ({guid: v.id, alter_id: v.alt, deleted_at: null, tds_tally_alter_id: null})).concat(heads.map(h => ({guid: h.guid, alter_id: h.alter_id, deleted_at: null, tds_tally_alter_id: null})));
  thin.sort((x, y) => x.guid < y.guid ? -1 : 1);
  window.__calls = []; window.__sent = [];
  const page = (rows, path) => { const m = /limit=(\d+)&offset=(\d+)/.exec(path); return m ? rows.slice(+m[2], +m[2] + +m[1]) : rows; };
  const want = (path) => { const g = /guid=in\.\(([^)]*)\)/.exec(decodeURIComponent(path)); return g ? new Set(g[1].split(",").map(s => s.replace(/"/g, ""))) : null; };
  const answer = (path, o) => {
    if (/^rpc\/tally_status/.test(path)) return [{book: "zzbook", from: iso(b.meta.from), entries: b.vouchers.length, ledgersAt: "L1", company: "ZZ BIG GST", daysAt: "D2"}];
    if (/^rpc\/tally_days_list/.test(path)) return page(Object.keys(days).sort().map(d => ({day: d, at: "A1"})), path);
    if (/^rpc\/save_book_items/.test(path)){ window.__sendAt = window.__sendAt || performance.now(); const body = JSON.parse(o.body); window.__sent.push(...body.p_items); return {ok: true, items: []}; }
    if (/^rpc\//.test(path)) return [];
    if (/^tally_recorder_lines\?select=applied_at/.test(path)) return [{applied_at: "S1"}];
    if (/^tally_recorder_lines\?select=object_guid/.test(path)) return page(heads.map(h => ({object_guid: h.guid})), path);
    if (/^tally_vouchers\?select=guid,alter_id,deleted_at/.test(path)) return page(thin, path);
    if (/^tally_vouchers\?select=/.test(path)){ const w = want(path); return page(heads.filter(h => !w || w.has(h.guid)), path); }
    if (/^tally_lines\?/.test(path)){ const w = want(path); return page(lines.filter(l => !w || w.has(l.guid)), path); }
    return [];
  };
  Cloud.on = () => true; Cloud.st.firm = "zzfirm"; Cloud.st.state = "ok"; Cloud.sess = () => ({user_id: "zzu", access_token: "zzt", email: "zz@zz.in"}); Cloud.fresh = async () => {};
  const cfg0 = Cloud.cfg.bind(Cloud); Cloud.cfg = () => Object.assign({}, cfg0(), {url: location.origin + "/__cloud", key: "zz", auto: false});
  const f0 = window.fetch;
  window.fetch = function (u, o) { const m = /\/__cloud\/rest\/v1\/(.*)$/.exec(String(u)); if (!m) return f0.apply(this, arguments);
    window.__calls.push(m[1].slice(0, 60)); return f0.call(this, "/__echo", {method: "POST", body: JSON.stringify(answer(m[1], o)), signal: o && o.signal}); };
  try { Live.start = () => {}; } catch (e) {}
  return {heads: heads.length, thin: thin.length};
}"""
FULL = """() => { const cid = S.books.cid, s = BookItems.st[cid], w = JSON.parse(BookSync.workStr(S.books)), m = BookItems.split(w); let bad = [], n = 0;
  m.forEach((x, key) => { n++; if (!BookItems.same(s.base[key], x.k, x.i, x.d, x.o)) bad.push(key); });
  const extra = Object.keys(s.base).filter(k => s.base[k] !== 'gone' && !m.has(k));
  return {n, bad: bad.slice(0, 5), nbad: bad.length, extra: extra.slice(0, 5)}; }"""

# the long frames (LoAF) and a 50 ms timer's lateness; each pass timed, with how many items it hashed; what it sent
INSTR = """() => { window.__lf = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration > 50) window.__lf.push({ms: Math.round(e.duration), s: ((e.scripts || []).slice().sort((a, c) => c.duration - a.duration)[0] || {}).invoker || '', pos: ((e.scripts || []).slice().sort((a, c) => c.duration - a.duration)[0] || {}).sourceCharPosition}); })).observe({type: 'long-animation-frame'});
  window.__push = []; const p = BookItems.pushNow; BookItems.pushNow = async function(cid){ const t0 = performance.now(); let h = 0; const hh = BookItems.h; BookItems.h = function(){ h++; return hh.apply(this, arguments); };
    window.__saving = window.__saving || (Live.sv && Live.sv.state === 'saving' && !!document.querySelector('body') && /Saving/.test(document.body.innerText));
    try { return await p.apply(this, arguments); } finally { BookItems.h = hh; window.__push.push({ms: Math.round(performance.now() - t0), hashed: h}); } };
  window.__beat = () => { window.__late = 0; let t = performance.now(); clearInterval(window.__iv); window.__iv = setInterval(() => { const n = performance.now(); window.__late = Math.max(window.__late, n - t - 50); t = n; }, 50); };
  window.__beat(); }"""
# a colleague's change, come live (Realtime's row): an allocation by default
REMOTE = """(o) => { const cid = S.books.cid; let key = o.key, item = o.item, data = o.data;
  if (key === 'map'){ const b = S.books, k = Object.keys(b.map).filter(x => b.map[x] && typeof b.map[x] === 'object')[o.n || 7]; item = '.' + k; data = Object.assign({}, b.map[k], {zzRemote: o.tag || 1}); window.__rk = k; }
  BookItems.remote({client_id: cid, key, item, ord: null, data, deleted: false, seq: 900000 + (o.seq || 0), updated_at: new Date(Date.now() - 60000).toISOString(), updated_by: 'zz-colleague'}); return item; }"""
# what a full pass sends (the old way): every item of the books' work whose hash is not the record's, and every item of a
# part here that the record holds and the books do not (as removed)
EXPECT = """() => { const cid = S.books.cid, s = BookItems.st[cid], w = JSON.parse(BookSync.workStr(S.books)), m = BookItems.split(w), out = [];
  m.forEach((x, key) => { if (!BookItems.same(s.base[key], x.k, x.i, x.d, x.o)) out.push([x.k, x.i, false]); });
  Object.keys(s.base).forEach((key) => { if (s.base[key] === 'gone' || m.has(key)) return; const [k, i] = key.split('\\u0001'); if (k in w) out.push([k, i, true]); });
  return out.sort(); }"""
SENT = "() => window.__sent.map(x => [x.k, x.i, !!x.del]).sort()"
settle = "async () => { for (let i = 0; i < 2; i++){ await new Promise(r => setTimeout(r, 1200)); await BookItems.st[S.books.cid].chain; } }"

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"]); pg = br.new_page(viewport={"width": 1400, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
        cdp = pg.context.new_cdp_session(pg)
        cpu = lambda r: cdp.send("Emulation.setCPUThrottlingRate", {"rate": r})
        pg.goto("http://localhost:%d/site/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(1500)
        ok(seed["n"] > 50000, "large made-up books: %d entries" % seed["n"])
        pg.evaluate(CLOUD, 5)
        pg.evaluate("() => { Cloud.rpc = async (fn) => fn === 'asst_settings' ? {enabled: true, owner: true, default_on: true, consent: true} : {}; S.account = Object.assign(S.account || {}, {me: {role: 'owner', email: 'zz@zz.in'}, firm: {name: 'ZZ firm'}}); }")
        pg.evaluate("() => saveBooks()"); pg.wait_for_timeout(1500)
        pg.evaluate("async () => { await BookItems.push(S.books.cid); await BookItems.push(S.books.cid); }"); pg.wait_for_timeout(500)
        pg.evaluate("() => { S.tab = 'invoices'; S.step = null; render(); }"); pg.wait_for_timeout(2500)
        pg.evaluate("() => ASST.loadSettings(true).then(() => ASST.open())"); pg.wait_for_timeout(2500)
        ok(pg.evaluate("() => /\\/purchase\\//.test(location.hash) && !!document.querySelector('[data-asst-upload-input]')"), "the Purchase page, the assistant open (%s)" % pg.evaluate("location.hash"))
        f0 = pg.evaluate(FULL)
        ok(f0["n"] > 10000 and not f0["nbad"] and not f0["extra"], "the server holds every item of the books' work (%s)" % f0)
        # the books read as text a slice at a time: JSON.stringify's own text, part for part (and a few odd shapes)
        tx = pg.evaluate("""async () => { const b = S.books, p = await BookSync.openWorkParts(b.cid), sl = Books.slicer(); let bad = [], n = 0;
          BookSync.keys().forEach((k) => { if (b[k] === undefined) return; n++; if (p[k] !== JSON.stringify(b[k])) bad.push(k); });
          const odd = [{a: undefined, f() {}, d: new Date(0), m: new Map([[1, 2]]), n: [1, undefined, () => 1, , NaN, -0], o: Object.create(null), t: {toJSON: () => 'zz'}, '2': 'two', s: 'é"\\u2028'}, [[{x: [undefined]}]], 'zz', 5, null];
          for (const v of odd) if (await window.jsonSliced(v, sl) !== JSON.stringify(v)) bad.push(JSON.stringify(v));
          return {loaded: typeof window.jsonSliced === 'function', n, bad}; }""")
        ok(tx["loaded"] and tx["n"] > 10 and not tx["bad"], "the books' parts read a slice at a time: JSON.stringify's own text, part for part (%s)" % tx)
        pg.evaluate(INSTR)
        pg.evaluate("async () => { window.__sent = []; await BookItems.push(S.books.cid); }")

        # 1. the upload, a colleague's change live, the pass after it
        bill = "TAX INVOICE\nInvoice No: ZZ/0042\nInvoice Date: 12-12-2026\nMade-up Supplier Pvt Ltd\nGSTIN 07AAGCL4827M1Z3\nTaxable value 10,000.00\nIGST 1,800.00\nTotal 11,800.00\n"
        cpu(CPU)
        pg.evaluate("() => { window.__lf = []; window.__push = []; window.__sent = []; window.__saving = false; window.__beat(); }")
        pg.evaluate("(t) => ASST.upload([new File([t], 'zz-bill.txt', {type: 'text/plain'})])", bill)
        pg.evaluate(REMOTE, {"key": "alloc", "item": ".zz-row-1|TDS", "data": "zz-ch-1", "seq": 1})
        # taken (Live's 200 ms gathering), then a save here (the page's own: what any change here does), its pass 300 ms on
        pg.wait_for_function("() => (S.books.alloc || {})['zz-row-1|TDS'] === 'zz-ch-1'", timeout=60000, polling=100)
        pg.evaluate("() => saveBooks()")
        pg.wait_for_function("() => window.__push.length >= 1 && AUpload.pending().every((u) => u.state === 'ready' || u.state === 'failed')", timeout=120000, polling=200)
        pg.evaluate(settle); pg.wait_for_timeout(800)
        m = pg.evaluate("() => ({lf: window.__lf.slice(), push: window.__push.slice(), late: Math.round(window.__late), saving: window.__saving, sent: window.__sent.length, up: AUpload.pending().map((u) => [u.name, u.state, u.kind])})")
        cpu(1)
        # (GST's months worked out ahead while the page is idle, GSTR.warmSoon after the drawing the change brought: an idle
        # callback of its own, not this pass; held to PAGE_MS)
        warm = max([x["ms"] for x in m["lf"] if x["s"] == "IdleRequestCallback"] or [0])
        longest = max([x["ms"] for x in m["lf"] if x["s"] != "IdleRequestCallback"] or [0])
        ok(m["up"] and m["up"][0][1] == "ready", "1. the made-up bill uploaded (%s)" % m["up"])
        ok(longest <= TASK_MS, "1. at %gx: the longest task %d ms (at most %d; it was 3,857 in the pass), frames over 100 ms %s, passes %s" % (CPU, longest, TASK_MS, [x for x in m["lf"] if x["ms"] > 100], m["push"]))
        ok(warm <= PAGE_MS, "1. GST's months worked out ahead while idle (not this pass): %d ms (at most %d)" % (warm, PAGE_MS))
        ok(m["late"] <= BEAT_MS, "1. a 50 ms timer at most %d ms late (at most %d)" % (m["late"], BEAT_MS))
        ok(m["saving"], "1. the top bar says Saving… while the pass runs")
        ok(m["sent"] == 0 and max(x["hashed"] for x in m["push"]) < 50, "1. nothing sent (the change is the server's), %s items hashed (it was 14,446)" % [x["hashed"] for x in m["push"]])
        f1 = pg.evaluate(FULL)
        ok(not f1["nbad"] and not f1["extra"], "1. the record holds, item for item, what a full pass gives (%s)" % f1)

        # 2. the same as a full pass, case by case, each after a colleague's change (the record moved since the clean pass)
        def case(name, js, remote, max_ms=TASK_MS):
            # (the drawing after the change came, and the GST months it warms ahead while the page is idle, done first: not this pass)
            pg.evaluate(REMOTE, remote); pg.evaluate(settle); pg.wait_for_timeout(2500)
            pg.evaluate(js); want = pg.evaluate(EXPECT)
            cpu(CPU); pg.evaluate("() => { window.__lf = []; window.__push = []; window.__sent = []; }")
            # (a save here while the pass runs, the cloud copy's own read among them: that pass sends nothing and goes again,
            # 300 ms on: what the passes sent together, once the client's queue is idle)
            pg.evaluate("async () => { await BookItems.push(S.books.cid); }"); pg.wait_for_timeout(300)
            r = pg.evaluate("() => ({lf: window.__lf.slice(), push: window.__push.slice()})"); cpu(1)
            pg.evaluate(settle); pg.wait_for_timeout(300)
            got = pg.evaluate(SENT); lg = max([x["ms"] for x in r["lf"]] or [0])
            ok(got == want and lg <= max_ms, "2. %s: sent %s, a full pass sends %s; the longest task %d ms at %gx (at most %d), %s %s" % (name, got[:4], want[:4], lg, CPU, max_ms, r["push"], [x for x in r["lf"] if x["ms"] > 150]))
            return got
        g = case("a change here in another part", "() => { S.books.alloc = Object.assign({}, S.books.alloc, {'zz-row-2|TDS': 'zz-ch-2'}); }", {"key": "map", "n": 9, "tag": 2, "seq": 2})
        ok(g == [["alloc", ".zz-row-2|TDS", False]], "   that item alone (%s)" % g)
        g = case("a change here to the item that came, later", "() => { const k = window.__rk; S.books.map[k] = Object.assign({}, S.books.map[k], {zzHere: 1}); BookItems.st[S.books.cid].editAt = Date.now(); }", {"key": "map", "n": 11, "tag": 3, "seq": 3})
        ok(len(g) == 1 and g[0][0] == "map" and not g[0][2], "   the later change here sent (%s)" % g)
        g = case("an item taken out here", "() => { const b = S.books, a = Object.assign({}, b.alloc); delete a['zz-row-2|TDS']; b.alloc = a; }", {"key": "map", "n": 13, "tag": 4, "seq": 4})
        ok(g == [["alloc", ".zz-row-2|TDS", True]], "   sent as removed (%s)" % g)
        g = case("nothing changed here", "() => {}", {"key": "alloc", "item": ".zz-row-3|TDS", "data": "zz-ch-3", "seq": 5})
        ok(g == [], "   nothing sent (%s)" % g)
        g = case("the audit run changed (10 MB)", "() => { const b = S.books; b.audit = JSON.parse(JSON.stringify(b.audit)); const ks = Object.keys(b.audit).filter(k => b.audit[k] && typeof b.audit[k] === 'object'); ks.slice(0, 3).forEach((k) => { b.audit[k].zz = 1; }); window.__ak = ks.length; }", {"key": "map", "n": 15, "tag": 5, "seq": 6}, AUDIT_MS)
        ok(g and all(x[0] == "audit" for x in g), "   the audit run's changed items sent (%d)" % len(g))
        f2 = pg.evaluate(FULL)
        ok(not f2["nbad"] and not f2["extra"], "2. the record holds, item for item, what a full pass gives (%s)" % f2)

        # 3. nothing changed, nothing come
        cpu(CPU); pg.evaluate("() => { window.__lf = []; window.__push = []; window.__sent = []; }")
        pg.evaluate("async () => { await BookItems.push(S.books.cid); }"); pg.wait_for_timeout(300)
        r = pg.evaluate("() => ({lf: window.__lf.slice(), push: window.__push.slice(), sent: window.__sent.length})"); cpu(1)
        lg = max([x["ms"] for x in r["lf"]] or [0])
        ok(r["sent"] == 0 and r["push"][0]["hashed"] == 0 and lg <= TASK_MS, "3. nothing changed: nothing sent, nothing hashed, the longest task %d ms at %gx (%s)" % (lg, CPU, r["push"]))

        # 4. (review) a change from another computer taken in the middle of a pass (as TDSReg.fresh did, outside the queue):
        # the pass sends neither the old version of the item that came (Y) nor the item just added (Z) as removed
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], stop = () => clearTimeout(st.timer);
          b.alloc = Object.assign({}, b.alloc, {'zz-y|TDS': 'zz-ch-y0'}); await saveBooks(); stop(); await BookItems.push(cid);
          b.alloc = Object.assign({}, b.alloc, {'zz-w|TDS': 'zz-ch-w'}); await saveBooks(); stop();
          const row = (item, data, n) => ({client_id: cid, key: 'alloc', item, ord: null, data, deleted: false, seq: 910000 + n, updated_at: new Date(Date.now() - 60000).toISOString(), updated_by: 'zz-colleague'});
          const z0 = Books.SLICE, p0 = Books.pause; let armed = true; Books.SLICE = 0;
          Books.pause = async function(){ if (armed){ armed = false; await BookItems.take(cid, [row('.zz-y|TDS', 'zz-ch-y1', 1), row('.zz-z|TDS', 'zz-ch-z', 2)], {first: false, cursor: false}); stop(); } return p0.apply(this, arguments); };
          window.__sent = [];
          try { await BookItems.pushNow(cid); } finally { Books.SLICE = z0; Books.pause = p0; }
          const first = window.__sent.map(x => [x.k, x.i, x.del ? 'gone' : x.d]); stop();
          window.__sent = []; await BookItems.push(cid); stop();
          return {took: !armed, first, then: window.__sent.map(x => [x.k, x.i, x.del ? 'gone' : x.d]), y: b.alloc['zz-y|TDS'], z: b.alloc['zz-z|TDS']}; }""")
        bad = [x for x in r["first"] if (x[1] == ".zz-y|TDS" and x[2] != "zz-ch-y1") or (x[1] == ".zz-z|TDS" and x[2] == "gone")]
        ok(r["took"] and not bad and r["y"] == "zz-ch-y1" and r["z"] == "zz-ch-z", "4. a take in the middle of a pass: nothing old nor removed sent (%s; the pass sent %s, then %s)" % (bad, r["first"], r["then"]))
        ok(r["first"] == [] and r["then"] == [["alloc", ".zz-w|TDS", "zz-ch-w"]], "4. that pass sends nothing and goes again: the change here alone sent (%s)" % r["then"])
        ok("BookItems.pull(b.cid)" in open(os.path.join(HERE, "..", "src", "js", "79-challan-register.js")).read() and "BookItems.pullNow(b.cid)" not in open(os.path.join(HERE, "..", "src", "js", "79-challan-register.js")).read(), "4. TDSReg.fresh reads through the client's queue (BookItems.pull)")

        # 5. (review) an edit here between the parts' slices, across two parts (an allocation moved from allocFrom to alloc
        # after alloc was read): the pass would see it in neither and send it as removed; it sends nothing and goes again
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], stop = () => clearTimeout(st.timer), K = 'zz-k|TDS';
          b.allocFrom = Object.assign({}, b.allocFrom || {}, {[K]: 'zz-from'}); await saveBooks(); stop(); await BookItems.push(cid); stop();
          const ow = BookSync.openWorkParts, k0 = BookSync.keys; let hit = false;
          BookSync.openWorkParts = function(){ BookSync.openWorkParts = ow;
            BookSync.keys = function(){ BookSync.keys = k0; const ks = k0.call(this); return {[Symbol.iterator]: function* (){ for (const k of ks){ if (k === 'allocFrom' && !hit){ hit = true;
              const f = Object.assign({}, b.allocFrom); delete f[K]; b.allocFrom = f; b.alloc = Object.assign({}, b.alloc, {[K]: 'zz-from'}); saveBooks(); } yield k; } }}; };
            return ow.apply(this, arguments); };
          window.__sent = []; await BookItems.pushNow(cid); stop();
          const first = window.__sent.map(x => [x.k, x.i, x.del ? 'gone' : x.d]);
          window.__sent = []; await BookItems.push(cid); stop();
          return {hit, first, then: window.__sent.map(x => [x.k, x.i, x.del ? 'gone' : x.d]).sort()}; }""")
        ok(r["hit"] and r["first"] == [], "5. an edit across two parts half way through the read: nothing sent from that read (%s)" % r["first"])
        ok(r["then"] == [["alloc", ".zz-k|TDS", "zz-from"], ["allocFrom", ".zz-k|TDS", "gone"]], "5. then the move sent whole: added to alloc, taken out of allocFrom (%s)" % r["then"])
        f3 = pg.evaluate(FULL)
        ok(not f3["nbad"] and not f3["extra"], "4-5. the record holds, item for item, what a full pass gives (%s)" % f3)

        # 6. (review) the older path's file (src/js/96-books-blob.js) cannot be loaded: push and pull say so on the client and
        # do not throw, a push is tried again on its timer, tick goes on; a client whose blob is not brought over is not sent
        # as items over an empty record (s.blobWait) until it is
        r = pg.evaluate("""async () => { const keep = {pushOld: BookSync.pushOld, pullOld: BookSync.pullOld, merge: BookSync.merge}, lp = window.loadPart, f0 = BookSync.fetch, off0 = BookItems.off;
          delete BookSync.pushOld; delete BookSync.pullOld; delete BookSync.merge;
          window.loadPart = (k, q) => k === 'blob' ? Promise.reject(new Error('zz offline')) : lp(k, q);
          const out = {};
          try {
            BookItems.off = true; let threw = '';
            try { await BookSync.push('zz-blob'); } catch (e){ threw += 'push '; }
            out.push = {error: BookSync.of('zz-blob').error, timer: !!BookSync.of('zz-blob').timer};
            try { await BookSync.pull(S.books.cid); } catch (e){ threw += 'pull '; }
            try { await BookSync.tick(); out.tick = true; } catch (e){ threw += 'tick '; }
            out.threw = threw; clearTimeout(BookSync.of('zz-blob').timer); BookSync.of('zz-blob').timer = null; delete BookSync.st['zz-blob'];
            BookItems.off = off0;
            BookSync.fetch = async (c) => c === 'zz-blob2' ? {rev: 3, data: {alloc: {'zz-b|TDS': 'zz-ch-b'}}, updated_by: 'zz-colleague'} : f0.call(BookSync, c);
            window.__sent = [];
            out.pull1 = await BookItems.pull('zz-blob2').then(() => 'ok', (e) => String(e.message || e));
            out.push1 = await BookItems.push('zz-blob2').then(() => 'ok', (e) => String(e.message || e));
            out.sent1 = window.__sent.length; out.wait1 = BookItems.st['zz-blob2'].blobWait;
          } finally { Object.assign(BookSync, keep); window.loadPart = lp; BookItems.off = off0; }
          window.__sent = [];
          out.push2 = await BookItems.push('zz-blob2').then(() => 'ok', (e) => String(e.message || e));
          out.wait2 = BookItems.st['zz-blob2'].blobWait; out.sent2 = window.__sent.map(x => [x.k, x.i]);
          BookSync.fetch = f0; return out; }""")
        ok(not r["threw"] and r["push"]["error"] and r["push"]["timer"] and r.get("tick"), "6. the older path's file not loaded: push and pull do not throw, the error said, the push's timer kept, tick goes on (%s)" % r)
        ok(r["wait1"] == 1 and r["sent1"] == 0 and r["pull1"] != "ok", "6. its blob not brought over: nothing sent as items (%s)" % r)
        ok(r["push2"] == "ok" and not r["wait2"] and [x for x in r["sent2"] if x == ["alloc", ".zz-b|TDS"]], "6. once loaded, the blob is brought over and sent (%s)" % r)

        # 7. (review) leaving the page: the last pass is not given the browser's turn between slices (as before slicing)
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], p0 = Books.pause, z0 = Books.SLICE; let n = 0;
          b.alloc = Object.assign({}, b.alloc, {'zz-u|TDS': 'zz-ch-u'}); await saveBooks();
          Books.SLICE = 0; Books.pause = function(){ n++; return p0.apply(this, arguments); };
          window.__sent = []; window.dispatchEvent(new Event('beforeunload')); const during = Books.SLICE;
          await st.chain; Books.pause = p0; const sent = window.__sent.map(x => [x.k, x.i]);
          await new Promise((r) => setTimeout(r, 1200)); const after = Books.SLICE; Books.SLICE = z0;
          return {n, during, after, sent}; }""")
        ok(r["n"] == 0 and r["during"] >= 1e9 and r["after"] == 0 and ["alloc", ".zz-u|TDS"] in r["sent"], "7. leaving the page: the last pass runs without a turn between slices, the change sent, slicing back after a second (%s)" % r)

        # 8. (re-review) the blob file not loaded, then another computer saves this client's items: the pass goes through
        # (items came: no blob to bring over), never pullNow -> pushNow -> pullNow for ever
        r = pg.evaluate("""async () => { const keep = {pushOld: BookSync.pushOld, pullOld: BookSync.pullOld, merge: BookSync.merge}, lp = window.loadPart, f0 = BookSync.fetch, sn = BookItems.since, pn = BookItems.pullNow;
          let pulls = 0, rows = []; const cid = 'zz-blob3', out = {};
          delete BookSync.pushOld; delete BookSync.pullOld; delete BookSync.merge;
          window.loadPart = (k, q) => k === 'blob' ? Promise.reject(new Error('zz offline')) : lp(k, q);
          BookSync.fetch = async (c) => c === cid ? {rev: 2, data: {alloc: {'zz-c|TDS': 'zz-ch-c'}}, updated_by: 'zz-colleague'} : f0.call(BookSync, c);
          BookItems.since = async function(c, st){ return c === cid ? rows.splice(0) : sn.apply(this, arguments); };
          BookItems.pullNow = function(){ pulls++; return pn.apply(this, arguments); };
          try {
            out.pull1 = await BookItems.pull(cid).then(() => 'ok', (e) => String(e.message || e)); out.wait1 = BookItems.st[cid].blobWait;
            rows = [{key: 'alloc', item: '', ord: null, data: {$t: 'obj'}, deleted: false, seq: 5, updated_by: 'zz-colleague', updated_at: new Date().toISOString()},
                    {key: 'alloc', item: '.zz-d|TDS', ord: null, data: 'zz-ch-d', deleted: false, seq: 6, updated_by: 'zz-colleague', updated_at: new Date().toISOString()}];
            pulls = 0;
            out.push = await Promise.race([BookItems.push(cid).then(() => 'ok', (e) => String(e.message || e)), new Promise((r) => setTimeout(() => r('still running after 10 s'), 10000))]);
            out.pulls = pulls; out.wait2 = BookItems.st[cid].blobWait; out.seq = BookItems.st[cid].seq;
          } finally { Object.assign(BookSync, keep); window.loadPart = lp; BookSync.fetch = f0; BookItems.since = sn; BookItems.pullNow = pn; }
          return out; }""")
        ok(r["wait1"] == 1 and r["push"] == "ok" and r["pulls"] <= 2 and not r["wait2"] and r["seq"] >= 6, "8. blob file not loaded, then items saved elsewhere: the pass goes through, pulled %d time(s), no loop (%s)" % (r["pulls"], r))

        # 9. (re-review) prefetch saving ANOTHER client's books every 50 ms while this client's pass reads in slices: the pass
        # is not sent again (its own books' saves alone count), the change sent at once
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], stop = () => clearTimeout(st.timer), z0 = Books.SLICE;
          const other = {cid: 'zz-other', alloc: {}, map: {}}; let n = 0;
          b.alloc = Object.assign({}, b.alloc, {'zz-p|TDS': 'zz-ch-p'}); await saveBooks(); stop();
          const iv = setInterval(() => { n++; other.alloc = {['zz-o' + n]: 'x'}; saveBooks({fromCloud: true}, other).catch(() => {}); }, 50);
          Books.SLICE = 1; window.__sent = []; const t0 = performance.now();
          try { await BookItems.push(cid); } finally { Books.SLICE = z0; }
          const ms = Math.round(performance.now() - t0); clearInterval(iv); stop();
          return {n, ms, redo: st.redo || 0, sent: window.__sent.map(x => [x.k, x.i])}; }""")
        ok(r["n"] >= 2 and r["redo"] == 0 and ["alloc", ".zz-p|TDS"] in r["sent"], "9. another client's books saved %d times during the pass (%d ms): not sent again, the change sent (%s)" % (r["n"], r["ms"], r))

        # 10. (re-review) a busy page: a save of THESE books during every pass: sent again twice, then read without
        # a turn between slices and sent; s.editAt is the last save's own (the passes sent again do not move it)
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], z0 = Books.SLICE, p0 = Books.pause, ps0 = BookItems.pass; let n = 0, saves = [], armed = false;
          Books.SLICE = 1; window.__sent = []; window.__push = [];
          BookItems.pass = function(){ armed = true; return ps0.apply(this, arguments); };
          Books.pause = function(){ if (armed){ armed = false; n++; b.alloc = Object.assign({}, b.alloc, {'zz-busy|TDS': 'zz-ch-' + n}); saves.push(saveBooks()); } return p0.apply(this, arguments); };
          const sent = () => window.__sent.some(x => x.i === '.zz-busy|TDS');
          b.alloc = Object.assign({}, b.alloc, {'zz-busy|TDS': 'zz-ch-0'}); await saveBooks();
          const t0 = performance.now(); while (!sent() && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
          Books.pause = p0; BookItems.pass = ps0; Books.SLICE = z0; await Promise.all(saves); const passes = window.__push.length, sliceAfter = Books.SLICE, redo = st.redo || 0;
          const e1 = st.editAt; await new Promise((r) => setTimeout(r, 600)); await st.chain; await new Promise((r) => setTimeout(r, 600)); await st.chain;
          return {sent: sent(), passes, n, redo, sliceAfter, z0, editSame: st.editAt === e1, last: (window.__sent.filter(x => x.i === '.zz-busy|TDS').pop() || {}).d, now: b.alloc['zz-busy|TDS']}; }""")
        ok(r["sent"] and r["passes"] <= 3 and r["sliceAfter"] == r["z0"], "10. saved during every pass: sent again twice at most, then sent (passes %d; %s)" % (r["passes"], r))
        ok(r["editSame"] and r["last"] == r["now"] and r["redo"] == 0, "10. s.editAt not moved by the passes sent again; the last change is the one sent (%s)" % r)
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
