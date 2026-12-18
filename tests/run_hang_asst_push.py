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
     state that never was): never sent as removed from one without being added to the other (next-fix-asst-hang2: the
     part read before the save is read again, and the move goes whole);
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
  10. these books saved during every pass (a busy page): every pass stays sliced (Books.SLICE never changed), the change
     sent by the first pass; s.editAt not moved by the passes sent again (the timer set directly, not schedule()).
  (next-fix-asst-hang2, review of 378086e58)
  11. these books saved every second during an assistant-style upload, a change here among the saves: at 1x no task over
     TASK_MS, at SPEED_CPU every pass sliced and no step of it over BUSY_MS (default TASK_MS); the change sent within PASSES_N
     (default 2) passes of it; the record then what a full pass gives;
  12. a part of the program gone for good (its file 404 after FinCom was updated): the older path's push tried again after
     a growing wait, 8 times at most (it was every 1.5 s for ever), said in plain words; a second failure says "FinCom was
     updated — reload to continue" once, with Reload, told to Sentry;
  13. the slice reader (lib/jsonSlices.js) not loaded: tried again twice, 16 s apart, then said and told the same way (it
     was silent).
  (next-fix-asst-hang3, review of 4b95372c4)
  14. these books saved at EVERY turn the pass gives the browser (a save in each Books.pause), a change and a removal in a
     large part (the ledger map, read over many slices: torn each time), a removal in a small one, an allocation moved
     from one part to another half way: the change and both removals reach the server within PASSES_MAX (default 4)
     passes (a part torn TEARS passes running is read alone in one go; a removal goes when the item was missing too when
     the read was done, parts.$end), never removed from one part before it is added to the other; at 1x no task of the pass
     over TASK_MS; the record then what a full pass gives;
  15. "FinCom was updated" only for a run of failures of the same file lasting 30 s with the line up: two failures 1 s
     apart say nothing, a success or a failure with the line down starts the run again, another file's failures are its
     own; Reload pressed with the line down says "You’re offline — reload when you’re back online" and nothing else (no
     loadPart, no service worker or caches cleared);
  16. a part of the books gone since the clean pass (its text no longer kept in s.clean): the pass with nothing changed
     takes the fast way again (nothing parsed, cut or hashed).
  (review of 787c89663)
  17. an item moved out of ledInfo before a pass and back in during it (into a part read already), or moved twice (on
     the server under a third part): never removed from the server while it is in the books (parts.$end, the keys once
     the read is done; no removal in a pass where an item there at the end was neither read nor on the server).
Made-up data only. ASST_PUSH_PORT (8347), SPEED_CPU (4), TASK_MS (200), BEAT_MS (300), AUDIT_MS (2000), PAGE_MS (300),
BUSY_MS (TASK_MS), PASSES_N (2), PASSES_MAX (4).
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
        # (next-fix-asst-hang2) the parts read before the save are read again (alloc is small: in one go), so the books are
        # read as they were at one moment: the move is sent whole by that pass, or (read not at one moment) nothing of it is
        # removed until a pass reads it whole; never the removal without the addition
        whole = [["alloc", ".zz-k|TDS", "zz-from"], ["allocFrom", ".zz-k|TDS", "gone"]]
        ok(r["hit"] and sorted(r["first"]) in (whole, []) and not (["allocFrom", ".zz-k|TDS", "gone"] in r["first"] and ["alloc", ".zz-k|TDS", "zz-from"] not in r["first"]), "5. an edit across two parts half way through the read: never removed from one part without being added to the other (%s)" % r["first"])
        ok(sorted(r["first"] + r["then"]) == whole, "5. the move sent whole: added to alloc, taken out of allocFrom (%s then %s)" % (r["first"], r["then"]))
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
        # (the client's queue idle first: a pass left from 6 could send the change before this one)
        pg.evaluate(settle)
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], p0 = Books.pause, z0 = Books.SLICE; let n = 0;
          b.alloc = Object.assign({}, b.alloc, {'zz-u|TDS': 'zz-ch-u'}); await saveBooks();
          Books.SLICE = 0; Books.pause = function(){ n++; return p0.apply(this, arguments); };
          const timer = !!st.timer, pn = BookItems.pushNow; let passes = 0, ret = []; BookItems.pushNow = function(){ passes++; return pn.apply(this, arguments).then((v) => { ret.push(v); return v; }, (e) => { ret.push(String(e)); throw e; }); };
          window.__sent = []; window.dispatchEvent(new Event('beforeunload')); const during = Books.SLICE;
          await st.chain; BookItems.pushNow = pn; Books.pause = p0; const sent = window.__sent.map(x => [x.k, x.i]);
          await new Promise((r) => setTimeout(r, 1200)); const after = Books.SLICE; Books.SLICE = z0;
          return {n, during, after, sent, timer, passes, ret}; }""")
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

        # 10. (re-review; next-fix-asst-hang2) a busy page: a save of THESE books during every pass. Every pass stays sliced
        # (the browser's turn between slices; Books.SLICE never changed: it was set to 1e9 for the third pass, a whole-books
        # task of 0.9-4 s at 4x), the change sent by the first pass after it, s.editAt the last save's own
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], z0 = Books.SLICE, p0 = Books.pause, ps0 = BookItems.pushNow; let n = 0, saves = [], armed = false, gave = [], slice = [];
          Books.SLICE = 1; window.__sent = []; window.__push = [];
          BookItems.pushNow = function(){ armed = true; gave.push(0); return ps0.apply(this, arguments); };
          Books.pause = function(){ gave[gave.length - 1]++; slice.push(Books.SLICE); if (armed){ armed = false; n++; b.alloc = Object.assign({}, b.alloc, {'zz-busy|TDS': 'zz-ch-' + n}); saves.push(saveBooks()); } return p0.apply(this, arguments); };
          const sent = () => window.__sent.some(x => x.i === '.zz-busy|TDS');
          let by = null; window.__sent.push = function(...a){ if (by === null && a.some(x => x.i === '.zz-busy|TDS')) by = gave.length; return Array.prototype.push.apply(this, a); };
          b.alloc = Object.assign({}, b.alloc, {'zz-busy|TDS': 'zz-ch-0'}); await saveBooks();
          const t0 = performance.now(); while (!sent() && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
          const passes = by; Books.pause = p0; BookItems.pushNow = ps0; await Promise.all(saves); const sliceAfter = Books.SLICE; Books.SLICE = z0;
          const e1 = st.editAt; await new Promise((r) => setTimeout(r, 600)); await st.chain; await new Promise((r) => setTimeout(r, 600)); await st.chain;
          return {sent: sent(), passes, gave: gave.slice(0, passes), n, sliceAfter, wide: slice.filter(z => z !== 1).length, editSame: st.editAt === e1, last: (window.__sent.filter(x => x.i === '.zz-busy|TDS').pop() || {}).d, now: b.alloc['zz-busy|TDS']}; }""")
        ok(r["sent"] and r["passes"] <= 2 and r["sliceAfter"] == 1 and not r["wide"] and all(g > 0 for g in r["gave"]), "10. saved during every pass: every pass sliced (turns given %s, Books.SLICE never changed), the change sent by pass %d (%s)" % (r["gave"], r["passes"], r))
        ok(r["editSame"] and r["last"] == r["now"], "10. s.editAt not moved by the passes sent again; the last change is the one sent (%s)" % r)
        f4 = pg.evaluate(FULL)
        ok(not f4["nbad"] and not f4["extra"], "10. the record holds, item for item, what a full pass gives (%s)" % f4)

        # 11. (next-fix-asst-hang2, review of 378086e58) these books saved every second during an assistant-style upload (as
        # the upload and the page's own work save them), a change here among them: at 1x no task over TASK_MS; at SPEED_CPU
        # every pass stays sliced (no step of it over BUSY_MS); the change sent within PASSES_N passes of it
        def busy(rate, tag):
            pg.evaluate(settle); pg.wait_for_timeout(1500)
            cpu(rate)
            r = pg.evaluate("""async (o) => { const b = S.books, cid = b.cid, st = BookItems.st[cid], p0 = Books.pause, ps0 = BookItems.pushNow, z0 = Books.SLICE, K = 'zz-mine' + o.tag + '|TDS';
              // (step: the pass's own work between two turns it gives the browser, the longest of each pass)
              let saves = 0, starts = 0, at = null, gave = [], wide = 0, from = 0, step = []; window.__lf = []; window.__sent = []; window.__push = [];
              const lf2 = [], ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration > 150) lf2.push({ms: Math.round(e.duration), scripts: (e.scripts || []).filter(x => x.duration > 20).map(x => [x.invoker, x.sourceFunctionName, x.sourceCharPosition, Math.round(x.duration)])}); })); ob.observe({type: 'long-animation-frame'});
              BookItems.pushNow = function(){ starts++; gave.push(0); step.push(0); from = performance.now(); return ps0.apply(this, arguments); };
              const where = [];
              Books.pause = function(){ const t = performance.now(); if (gave.length){ gave[gave.length - 1]++; step[step.length - 1] = Math.max(step[step.length - 1], Math.round(t - from)); if (t - from > 150) where.push([Math.round(t - from), String(new Error().stack).split('\\n').slice(2, 5).map(x => x.trim().slice(0, 60)).join(' | ')]); } if (Books.SLICE !== z0) wide++;
                return p0.apply(this, arguments).then((v) => { from = performance.now(); return v; }); };
              // (saved every second, as the upload and the page's own work save them: an allocation changed each time)
              const iv = setInterval(() => { saves++; b.alloc = Object.assign({}, b.alloc, {['zz-tick' + o.tag + '|TDS']: 'zz-t' + saves});
                if (saves === 2){ b.alloc = Object.assign({}, b.alloc, {[K]: 'zz-ch-' + o.tag}); at = starts; }
                saveBooks(); }, 1000);
              ASST.upload([new File([o.bill], 'zz-bill-' + o.tag + '.txt', {type: 'text/plain'})]);
              const t0 = performance.now(), sentAt = () => window.__sent.some(x => x.i === '.' + K);
              let by = null; window.__sent.push = function(...a){ if (by === null && a.some(x => x.i === '.' + K)) by = starts; return Array.prototype.push.apply(this, a); };
              while (performance.now() - t0 < 9000) await new Promise((r) => setTimeout(r, 50));
              clearInterval(iv); await st.chain; await new Promise((r) => setTimeout(r, 1200)); await st.chain;
              Books.pause = p0; BookItems.pushNow = ps0; ob.disconnect();
              return {where, lf2, saves, at, by, starts, gave, step, wide, slice: Books.SLICE === z0, lf: window.__lf.slice(), sent: sentAt(), up: AUpload.pending().map((u) => [u.name, u.state])}; }""", {"tag": tag, "bill": bill})
            cpu(1)
            # (GST's months worked out ahead while idle, as in 1, and the saves' own hand-off to the engine's worker, Engine.drive,
            # are the saves' work, not this pass's: reported, not counted)
            pass_lf = [x for x in r["lf"] if x["s"] != "IdleRequestCallback"]
            lg = max([x["ms"] for x in pass_lf] or [0]); idle = max([x["ms"] for x in r["lf"] if x["s"] == "IdleRequestCallback"] or [0])
            n = (r["by"] - r["at"]) if r["by"] is not None and r["at"] is not None else None
            print("     %gx: longest task %d ms (idle callbacks %d), the pass's longest step %d ms, %d saves, %d passes, turns given %s, steps %s, longest frames %s" % (rate, lg, idle, max(r["step"] or [0]), r["saves"], r["starts"], r["gave"], r["step"], sorted(r["lf"], key=lambda x: -x["ms"])[:6]), flush=True)
            if r["lf2"]: print("       frames over 150 ms, by script: %s" % r["lf2"][:6], flush=True)
            if r["where"]: print("       the pass's steps over 150 ms, ended at: %s" % r["where"][:6], flush=True)
            return r, lg, n
        PASSES_N = int(os.environ.get("PASSES_N") or 2); BUSY_MS = int(os.environ.get("BUSY_MS") or TASK_MS)
        r, lg, n = busy(1, "a")
        ok(r["sent"] and n is not None and n <= PASSES_N, "11. saved every second during an upload, at 1x: the change here sent within %s passes of it (%s; at most %d)" % (n, {k: r[k] for k in ("saves", "at", "by", "starts")}, PASSES_N))
        ok(lg <= TASK_MS and r["slice"] and not r["wide"] and all(g > 0 for g in r["gave"]), "11. at 1x: the longest task %d ms (at most %d), every pass sliced (turns %s, its longest step %d ms)" % (lg, TASK_MS, r["gave"], max(r["step"])))
        r, lg, n = busy(CPU, "b")
        ok(r["sent"] and n is not None and n <= PASSES_N, "11. saved every second during an upload, at %gx: the change here sent within %s passes of it (%s; at most %d)" % (CPU, n, {k: r[k] for k in ("saves", "at", "by", "starts")}, PASSES_N))
        ok(max(r["step"]) <= BUSY_MS and r["slice"] and not r["wide"] and all(g > 0 for g in r["gave"]), "11. at %gx: every pass sliced (turns %s, Books.SLICE never changed), its longest step %d ms (at most %d; the longest task of the page %d ms)" % (CPU, r["gave"], max(r["step"]), BUSY_MS, lg))
        f5 = pg.evaluate(settle); f5 = pg.evaluate(FULL)
        ok(not f5["nbad"] and not f5["extra"], "11. the record holds, item for item, what a full pass gives (%s)" % f5)

        # 12. (next-fix-asst-hang2) a part of the program gone for good (a tab opened before FinCom was updated: its file's
        # name now answers 404): the older path's push tried again with a growing wait, 8 times at most (it was every 1.5 s for
        # ever); a second failure says "FinCom was updated — reload to continue" once, with Reload, and is told to Sentry
        r = pg.evaluate("""async () => { const keep = {pushOld: BookSync.pushOld, pullOld: BookSync.pullOld, merge: BookSync.merge}, lp = window.loadPart, st0 = window.setTimeout, rep = window.__fincomReport, off0 = BookItems.off;
          delete BookSync.pushOld; delete BookSync.pullOld; delete BookSync.merge; BookSync.pf = {}; partGone.said = 0; document.querySelectorAll('[data-part-gone]').forEach((d) => d.remove());
          const told = [], waits = [], cid = 'zz-gone', dn = Date.now, fe0 = window.fetch; let T = dn(), saidAt = 0;
          window.fetch = function(u){ return /build\.json/.test(String(u)) ? Promise.resolve(new Response('{"build":"zz-newer"}')) : fe0.apply(this, arguments); };
          window.__fincomReport = (e, g) => told.push([String(e && e.message).slice(0, 80), g]);
          window.loadPart = (k, q) => k === 'blob' ? Promise.reject(new TypeError('Failed to fetch dynamically imported module: ' + location.origin + '/site/assets/96-books-blob-zzgone.js')) : lp(k, q);
          const out = {};
          try {
            BookItems.off = true;
            // (next-fix-asst-hang3) the clock moved on by each wait: the run of failures lasts 1.5, 4.5, 10.5, 22.5, 46.5 s...
            Date.now = () => T;
            window.setTimeout = function(f, ms){ if (ms >= 1000){ waits.push(ms); T += ms; } return st0(() => {}, 1e9); };
            for (let i = 0; i < 10; i++){ await BookSync.blob(cid, 1); if (!saidAt && told.length) saidAt = i + 1; }
            window.setTimeout = st0; Date.now = dn; out.saidAt = saidAt; await new Promise((r) => st0(r, 500));
            out.timer = BookSync.of(cid).timer; out.tries = BookSync.of(cid).tries; out.error = BookSync.of(cid).error;
            const d = document.querySelector('[data-part-gone]');
            out.say = d ? d.innerText : ''; out.count = document.querySelectorAll('[data-part-gone]').length; out.button = !!(d && d.querySelector('button'));
            // Reload asked for and the file comes this time: the message goes
            window.loadPart = lp; if (d) d.querySelector('button').click(); await new Promise((r) => st0(r, 1500));
            out.after = document.querySelectorAll('[data-part-gone]').length;
          } finally { window.setTimeout = st0; Date.now = dn; window.fetch = fe0; Object.assign(BookSync, keep); window.loadPart = lp; window.__fincomReport = rep; BookItems.off = off0; delete BookSync.st[cid]; }
          out.told = told; out.waits = waits; return out; }""")
        ok(r["saidAt"] == 6, "12. said at the failure the run of failures reached 30 s (the 6th, 46.5 s on; not the 2nd, 1.5 s on): %s" % r["saidAt"])
        ok(r["waits"] == [1500, 3000, 6000, 12000, 24000, 48000, 60000, 60000] and r["tries"] == 10 and not r["timer"], "12. a push of the older path tried again after 1.5, 3, 6, 12, 24, 48, 60, 60 s, then not by itself (waits %s, tries %s)" % (r["waits"], r["tries"]))
        ok(r["error"] and "could not load a part" in r["error"] and "Failed to fetch" not in r["error"], "12. said on the client in plain words (%s)" % r["error"])
        ok(r["count"] == 1 and "FinCom was updated" in r["say"] and "reload to continue" in r["say"] and r["button"], "12. gone for good: said once on the page, with Reload (%s)" % r["say"])
        ok(len(r["told"]) == 1 and "blob" in r["told"][0][0] and r["told"][0][1] == "part", "12. told to Sentry once (%s)" % r["told"])
        ok(r["after"] == 0, "12. Reload asked for and the file came: the message goes (%s)" % r["after"])

        # 13. (next-fix-asst-hang2) the books' slice reader (lib/jsonSlices.js) not loaded: tried again once, then said with a
        # reload and told to Sentry (it was import(...).catch(() => {}): the whole books read in one task again, silently)
        # (next-fix-asst-hang3) tried again twice, 16 s apart (a fake clock, the 16 s waits run at once): said at the third
        r = pg.evaluate("""async () => { const lp = window.loadPart, rep = window.__fincomReport, told = [], asked = [], st0 = window.setTimeout, dn = Date.now, fe0 = window.fetch; let T = dn();
          window.fetch = function(u){ return /build\.json/.test(String(u)) ? Promise.resolve(new Response('{"build":"zz-newer"}')) : fe0.apply(this, arguments); };
          BookSync.pf = {}; partGone.said = 0; document.querySelectorAll('[data-part-gone]').forEach((d) => d.remove());
          window.__fincomReport = (e, g) => told.push([String(e && e.message).slice(0, 80), g]);
          window.loadPart = (k, q) => { asked.push([k, !!q, told.length, T]); return k === 'slices' ? Promise.reject(new TypeError('Failed to fetch dynamically imported module: zz/jsonSlices-zz.js')) : Promise.resolve(); };
          const waits = []; Date.now = () => T;
          window.setTimeout = function(f, ms, ...a){ if (ms === 16e3){ waits.push(ms); return st0(() => { T += ms; f(...a); }, 50); } return st0.apply(this, arguments); };
          try { BookSync.lazy(); await new Promise((r) => st0(r, 1500)); }
          finally { window.loadPart = lp; window.__fincomReport = rep; window.setTimeout = st0; Date.now = dn; window.fetch = fe0; }
          const d = document.querySelector('[data-part-gone="slices"]'), say = d ? d.innerText : ''; document.querySelectorAll('[data-part-gone]').forEach((x) => x.remove()); partGone.said = 0; BookSync.pf = {};
          const sl = asked.filter(a => a[0] === 'slices'); return {asked: sl.map(a => [a[1], a[2], a[3] - sl[0][3]]), waits, say, told}; }""")
        ok([a[2] for a in r["asked"]] == [0, 16000, 32000] and all(a[0] for a in r["asked"]) and [a[1] for a in r["asked"]] == [0, 0, 0], "13. the slice reader not loaded: tried again twice, 16 s apart, quietly until then (%s)" % r["asked"])
        ok("FinCom was updated" in r["say"] and len(r["told"]) == 1 and "slices" in r["told"][0][0], "13. then said with a reload, told to Sentry (%s, %s)" % (r["say"], r["told"]))
        main = open(os.path.join(HERE, "..", "app", "src", "main.jsx")).read()
        ok("BookSync.lazy()" in main and 'k === "slices" ? import("./lib/jsonSlices.js")' in main and 'import("./lib/jsonSlices.js").catch(() => {})' not in main, "13. main.jsx fetches it through BookSync.lazy (no silent catch)")
        # 14. (next-fix-asst-hang3, review of 4b95372c4) these books saved at EVERY turn the pass gives the browser: a large
        # part (the ledgers' details, ledInfo: over SMALL, read over many slices) torn on every read, every removal held while
        # the saves went on. A change and a removal in ledInfo, a removal in a small part (alloc), an allocation moved from
        # allocFrom to alloc half way through the first pass. (a) each save changes an allocation (another part): ledInfo's
        # second read is its first, char for char, so it is taken; (b) each save changes ledInfo itself: torn twice running,
        # then read alone in one go
        PASSES_MAX = int(os.environ.get("PASSES_MAX") or 4)
        def every_turn(hit, tag):
            pg.evaluate(settle); pg.wait_for_timeout(1500)
            return pg.evaluate("""async (o) => { const b = S.books, cid = b.cid, st = BookItems.st[cid], p0 = Books.pause, ps0 = BookItems.pushNow, ow = BookSync.openWorkParts, K = 'zz-mv' + o.tag + '|TDS';
          const P = 'ledInfo', mk = Object.keys(b[P]).filter(x => b[P][x] && typeof b[P][x] === 'object'), chg = mk[o.tag === 'a' ? 21 : 31], gone = mk[o.tag === 'a' ? 23 : 33];
          b.alloc = Object.assign({}, b.alloc, {['zz-out' + o.tag + '|TDS']: 'zz-ch-out'}); b.allocFrom = Object.assign({}, b.allocFrom || {}, {[K]: 'zz-mv'}); await saveBooks(); clearTimeout(st.timer); await BookItems.push(cid); clearTimeout(st.timer);
          const pLen = JSON.stringify(b[P]).length;
          let saves = 0, inPass = false, starts = 0, moved = 0, torn = [], step = [], from = 0; const sentBy = {}, lf = [];
          const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration > 50) lf.push({ms: Math.round(e.duration), s: ((e.scripts || []).slice().sort((a, c) => c.duration - a.duration)[0] || {}).invoker || '', pass: inPass}); })); ob.observe({type: 'long-animation-frame'});
          BookSync.openWorkParts = async function(){ const r = await ow.apply(this, arguments); if (r) torn.push((r.$torn || []).slice()); return r; };
          BookItems.pushNow = async function(){ starts++; inPass = true; step.push(0); from = performance.now(); try { return await ps0.apply(this, arguments); } finally { inPass = false; } };
          // (slices of 8 ms: ledInfo, about 15 ms to read at 1x, always over several turns, however busy the computer)
          const z0 = Books.SLICE; Books.SLICE = 8;
          // a save at every turn: (a) an allocation changed, (b) a ledger's details changed in place; saveBooks, as the page's
          // own work does; (a) the 3rd turn of the 1st pass moves an allocation from allocFrom to alloc
          Books.pause = function(){ const t = performance.now(); if (inPass){ step[step.length - 1] = Math.max(step[step.length - 1], Math.round(t - from)); saves++;
              if (o.hit === 'alloc'){ const a = Object.assign({}, b.alloc, {['zz-every' + o.tag + '|TDS']: 'zz-e' + saves});
                if (starts === 1 && saves === 3){ const f = Object.assign({}, b.allocFrom); delete f[K]; b.allocFrom = f; a[K] = 'zz-mv'; moved = starts; }
                b.alloc = a; }
              else b[P]['zz-tick ' + o.tag] = {zzN: saves};
              saveBooks(); }
            return p0.apply(this, arguments).then((v) => { from = performance.now(); return v; }); };
          window.__sent = []; const order = [];
          window.__sent.push = function(...a){ a.forEach((x) => { const id = x.k + '|' + x.i + (x.del ? '|gone' : ''); order.push(id); if (!(id in sentBy)) sentBy[id] = starts; }); return Array.prototype.push.apply(this, a); };
          // the change and the removals here, then the passes (each 300 ms after the last, by their own timer)
          b[P] = Object.assign({}, b[P], {[chg]: Object.assign({}, b[P][chg], {zzEvery: o.tag})}); const m2 = Object.assign({}, b[P]); delete m2[gone]; b[P] = m2;
          const a2 = Object.assign({}, b.alloc); delete a2['zz-out' + o.tag + '|TDS']; b.alloc = a2; await saveBooks();
          const want = [P + '|.' + chg, P + '|.' + gone + '|gone', 'alloc|.zz-out' + o.tag + '|TDS|gone'].concat(o.hit === 'alloc' ? ['alloc|.' + K, 'allocFrom|.' + K + '|gone'] : []);
          const t0 = performance.now(); while (want.some((w) => !(w in sentBy)) && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 100));
          Books.pause = p0; BookItems.pushNow = ps0; BookSync.openWorkParts = ow; Books.SLICE = z0; ob.disconnect(); await st.chain;
          await new Promise((r) => setTimeout(r, 1200)); await st.chain; await new Promise((r) => setTimeout(r, 1200)); await st.chain;
          return {pLen, saves, starts, moved, torn: torn.slice(0, 6), step, sentBy: want.map((w) => [w, sentBy[w]]), addAt: order.indexOf('alloc|.' + K), goneAt: order.indexOf('allocFrom|.' + K + '|gone'),
                  lf: lf.filter((x) => x.pass && x.s !== 'IdleRequestCallback').sort((a, c) => c.ms - a.ms).slice(0, 5), lfAll: lf.sort((a, c) => c.ms - a.ms).slice(0, 5)}; }""", {"hit": hit, "tag": tag})
        for hit, tag in (("alloc", "a"), ("ledInfo", "b")):
            r = every_turn(hit, tag)
            print("     14%s. saves change %s: ledInfo %d characters, %d saves, %d passes, torn per pass %s, the pass's steps %s, longest frames in a pass %s (all %s)" % (tag, hit, r["pLen"], r["saves"], r["starts"], r["torn"], r["step"], r["lf"], r["lfAll"]), flush=True)
            by = dict(r["sentBy"]); lg = max([x["ms"] for x in r["lf"]] or [0])
            ok(r["pLen"] >= 5e5 and r["saves"] >= 10, "14%s. saved at every turn the pass gives (%d saves in %d passes); ledInfo %d characters (over SMALL: read in slices)" % (tag, r["saves"], r["starts"], r["pLen"]))
            ok(all(v is not None and v <= PASSES_MAX for v in by.values()), "14%s. the change and the removals reach the server within %d passes: %s" % (tag, PASSES_MAX, r["sentBy"]))
            if hit == "alloc":
                ok(all(v == 1 for k, v in by.items() if not k.startswith("allocFrom")) and not any("ledInfo" in t for t in r["torn"]), "14a. saves of another part: ledInfo (read over several turns, a save at each) taken by the first pass (read again, the same text), never torn (%s, torn %s)" % (r["sentBy"], r["torn"]))
                ok(r["moved"] == 1 and 0 <= r["addAt"] < r["goneAt"] and by["alloc|.zz-mva|TDS"] <= by["allocFrom|.zz-mva|TDS|gone"] <= 2, "14a. the allocation moved half way: added to alloc first, removed from allocFrom by the next pass (%s)" % r["sentBy"])
            else:
                ok(len(r["torn"]) >= 3 and all("ledInfo" in t for t in r["torn"][:2]) and "ledInfo" not in r["torn"][2] and all(v == 3 for k, v in by.items() if k.startswith("ledInfo|")), "14b. saves of ledInfo itself: torn twice running, then read alone in one go by the third pass, its change and removal sent by it (%s, torn %s)" % (r["sentBy"], r["torn"]))
            ok(lg <= TASK_MS and max(r["step"] or [0]) <= TASK_MS, "14%s. at 1x: the longest task of a pass %d ms, its longest step %d ms (at most %d)" % (tag, lg, max(r["step"] or [0]), TASK_MS))
            f6 = pg.evaluate(settle); f6 = pg.evaluate(FULL)
            ok(not f6["nbad"] and not f6["extra"], "14%s. the record holds, item for item, what a full pass gives (%s)" % (tag, f6))

        # 15. (next-fix-asst-hang3) "FinCom was updated — reload to continue" only for a run of failures of the same file that
        # lasts 30 s with the line up (a fake clock); Reload with the line down says so and does nothing else
        r = pg.evaluate("""async () => { const lp = window.loadPart, rep = window.__fincomReport, dn = Date.now, told = [], out = {}; let T = dn(), fail = new Set(), off = false, asked = 0;
          const on0 = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine'); Object.defineProperty(navigator, 'onLine', {configurable: true, get: () => !off});
          const reset = () => { BookSync.pf = {}; partGone.said = 0; told.length = 0; document.querySelectorAll('[data-part-gone]').forEach((d) => d.remove()); };
          // (said: told to Sentry, at once; the page's words come once build.json is read)
          const said = () => told.length, fe0 = window.fetch; let bj = 'newer';
          window.fetch = function(u){ return /build\.json/.test(String(u)) ? (bj === 'fail' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(new Response(JSON.stringify({build: bj === 'same' ? window.__fincomBuild : 'zz-newer'})))) : fe0.apply(this, arguments); };
          const at = async (s, k) => { T = t0 + s * 1000; await BookSync.part(k).catch(() => {}); const n = said(); await new Promise((r) => setTimeout(r, 60)); return n; };
          window.__fincomReport = (e, g) => told.push(g); Date.now = () => T;
          window.loadPart = (k, q) => { asked++; return fail.has(k) ? Promise.reject(new TypeError('Failed to fetch dynamically imported module: zz/' + k + '-zz.js')) : Promise.resolve(); };
          const t0 = dn();
          try {
            reset(); fail = new Set(['blob']);
            out.blips = [await at(0, 'blob'), await at(1, 'blob'), await at(20, 'blob')];
            reset(); out.success = [await at(0, 'blob'), await at(25, 'blob')]; fail.clear(); out.success.push(await at(26, 'blob')); fail.add('blob');
            out.success.push(await at(40, 'blob'), await at(60, 'blob'), await at(75, 'blob'));
            reset(); fail = new Set(['blob', 'slices']); out.files = [await at(0, 'blob'), await at(35, 'slices'), await at(50, 'slices'), await at(66, 'slices')];
            // (review of 787c89663) a laptop asleep between two failures: two failures, hours apart, are not a run
            reset(); fail = new Set(['blob']); out.sleep = [await at(0, 'blob'), await at(3600, 'blob')];
            // build.json names this page's build, or cannot be read: "couldn't load part of itself", Try again (quietly)
            const words = async (how) => { reset(); bj = how; await at(0, 'blob'); await at(16, 'blob'); await at(32, 'blob'); await new Promise((r) => setTimeout(r, 400));
              const d = document.querySelector('[data-part-gone]'); return {say: d ? d.innerText : '', net: !!(d && d.hasAttribute('data-part-net'))}; };
            out.same = await words('same'); out.failed = await words('fail');
            { const d = document.querySelector('[data-part-gone]'), b = d && d.querySelector('button'); asked = 0; let cl = 0; const ck = window.caches && caches.keys; if (ck) caches.keys = function(){ cl++; return ck.apply(this, arguments); };
              if (b) b.click(); await new Promise((r) => setTimeout(r, 600)); out.tryAgain = {asked, cleared: cl, still: document.querySelectorAll('[data-part-gone]').length}; if (ck) caches.keys = ck; }
            bj = 'newer';
            reset(); fail = new Set(['blob']); out.offline = [await at(0, 'blob')]; off = true; out.offline.push(await at(40, 'blob')); off = false; out.offline.push(await at(50, 'blob'), await at(79, 'blob'), await at(81, 'blob')); await new Promise((r) => setTimeout(r, 400));
            // Reload with the line down: said, nothing else
            const d = document.querySelector('[data-part-gone]'), b = d && d.querySelector('button');
            let cleared = 0; const gr = navigator.serviceWorker && navigator.serviceWorker.getRegistrations, ck = window.caches && caches.keys;
            if (gr) navigator.serviceWorker.getRegistrations = function(){ cleared++; return gr.apply(this, arguments); };
            if (ck) caches.keys = function(){ cleared++; return ck.apply(this, arguments); };
            off = true; asked = 0; if (b) b.click(); await new Promise((r) => setTimeout(r, 800));
            out.offlineSay = d ? d.innerText : ''; out.offlineAsked = asked; out.cleared = cleared; out.still = said();
            off = false; fail.clear(); if (b) b.click(); await new Promise((r) => setTimeout(r, 800));
            out.onlineAsked = asked; out.after = document.querySelectorAll('[data-part-gone]').length; out.all = [...document.querySelectorAll('[data-part-gone]')].map((x) => x.innerText);
            if (gr) navigator.serviceWorker.getRegistrations = gr; if (ck) caches.keys = ck;
          } finally { window.loadPart = lp; window.__fincomReport = rep; Date.now = dn; window.fetch = fe0; delete navigator.onLine; reset(); }
          out.told = told.length; out.onLine = navigator.onLine; return out; }""")
        ok(r["blips"] == [0, 0, 0], "15. failures 0, 1 and 20 s on: nothing said (it said FinCom was updated at the second) %s" % r["blips"])
        ok(r["success"] == [0, 0, 0, 0, 0, 1], "15. a success at 26 s starts the run again: said at 75 s, not at 40 or 60 s %s" % r["success"])
        ok(r["files"] == [0, 0, 0, 1], "15. another file's failures are its own run (blob at 0 s, slices at 35-66 s: said at 66 s) %s" % r["files"])
        ok(r["sleep"] == [0, 0], "15. a failure, then one an hour on (a laptop asleep between): not a run, nothing said %s" % r["sleep"])
        ok(r["same"]["net"] and r["failed"]["net"] and "FinCom was updated" not in r["same"]["say"] and "couldn’t load part of itself — check the connection" in r["same"]["say"] and "couldn’t load part of itself" in r["failed"]["say"] and "updated" not in r["failed"]["say"], "15. updated only when build.json names another build: the same build %s, build.json not read %s" % (r["same"], r["failed"]))
        ok(r["tryAgain"]["asked"] == 1 and r["tryAgain"]["cleared"] == 0 and r["tryAgain"]["still"] == 1, "15. Try again: the file asked for quietly, no service worker or caches touched (%s)" % r["tryAgain"])
        ok(r["offline"] == [0, 0, 0, 0, 1], "15. a failure with the line down starts the run again (said at 81 s, 31 s after 50 s) %s" % r["offline"])
        ok("offline" in r["offlineSay"] and "reload when you’re back online" in r["offlineSay"] and r["offlineAsked"] == 0 and r["cleared"] == 0 and r["still"] == 1, "15. Reload with the line down: says so, nothing loaded, no service worker or caches touched (%s)" % {k: r[k] for k in ("offlineSay", "offlineAsked", "cleared", "still")})
        ok(r["onlineAsked"] == 1 and r["after"] == 0 and r["onLine"] is True, "15. Reload with the line back: the file asked for, the message gone (%s)" % {k: r[k] for k in ("onlineAsked", "after", "all")})

        # 16. (next-fix-asst-hang3) a part gone from the books since the clean pass: its text not kept in s.clean, so the
        # pass with nothing changed takes the fast way again (nothing parsed, cut or hashed)
        pg.evaluate(settle)
        r = pg.evaluate("""async () => { const b = S.books, cid = b.cid, st = BookItems.st[cid], k = BookSync.keys().find((x) => b[x] === undefined), sp = BookItems.split, stop = () => clearTimeout(st.timer);
          b[k] = {'zz-part': 'zz-1'}; await saveBooks(); stop(); await BookItems.push(cid); stop();
          const had = !!(st.clean && st.clean.parts && k in st.clean.parts);
          delete b[k]; await saveBooks(); stop(); await BookItems.push(cid); stop();
          const kept = !!(st.clean && st.clean.parts && k in st.clean.parts), stale = st.clean ? Object.keys(st.clean.parts).filter((x) => b[x] === undefined) : ['no clean'];
          let splits = 0; BookItems.split = function(){ splits++; return sp.apply(this, arguments); };
          window.__sent = []; try { await BookItems.push(cid); } finally { BookItems.split = sp; } stop();
          // (parts.$end: every item's key, one step, taken when a save landed during the read; timed on these books)
          const w = {}; BookSync.keys().forEach((x) => { if (b[x] !== undefined) w[x] = b[x]; }); let ms = []; for (let i = 0; i < 5; i++){ const t = performance.now(); new Set(sp.call(BookItems, w).keys()); ms.push(Math.round(performance.now() - t)); }
          return {k, had, kept, stale, splits, ms, sent: window.__sent.length}; }""")
        print("     16. parts.$end taken in %s ms at 1x" % r["ms"], flush=True)
        ok(r["had"] and not r["kept"] and not r["stale"], "16. the part %s gone from the books: its text dropped from s.clean (stale keys %s)" % (r["k"], r["stale"]))
        ok(r["splits"] == 0 and r["sent"] == 0, "16. then nothing changed: the fast way (nothing cut into items: %d), nothing sent" % r["splits"])
        # 17. (review of 787c89663) $was taken at the start alone removed an item still in the books. (a) the reviewer's repro:
        # an item of ledInfo moved to audit and saved, then a pass; half way (ledInfo read, audit not yet) moved back to
        # ledInfo and saved: ledInfo's copy was sent as removed and audit's never sent, the server had it in neither.
        # (b) moved twice: on the server under A; moved to audit before the pass, then to ledInfo (read already) during it
        for case in ("back", "twice"):
            pg.evaluate(settle)
            r = pg.evaluate("""async (how) => { const b = S.books, cid = b.cid, st = BookItems.st[cid], stop = () => clearTimeout(st.timer), X = 'zz-moving ' + how, P1 = 'ledInfo', P2 = 'audit';
              const A = how === 'back' ? P1 : BookSync.keys().filter((k) => b[k] === undefined)[1], ik = (k) => BookItems.ik(k, '.' + X), v = {zz: 'moving ' + how};
              b[A] = Object.assign({}, b[A] || {}, {[X]: v}); await saveBooks(); stop(); await BookItems.push(cid); stop();
              const on0 = st.base[ik(A)];
              const m1 = Object.assign({}, b[A]); delete m1[X]; b[A] = m1; b[P2] = Object.assign({}, b[P2], {[X]: v}); await saveBooks(); stop();
              // during the pass: when audit is first read (ledInfo read already: after the start's keys), moved to ledInfo and saved
              let cur = b[P2], acc = 0, armed = false, fired = false;
              Object.defineProperty(b, P2, {configurable: true, enumerable: true, get(){ if (armed && ++acc === 1 && !fired){ fired = true; const a = Object.assign({}, cur); delete a[X]; cur = a; b[P1] = Object.assign({}, b[P1], {[X]: v}); saveBooks(); } return cur; }, set(x){ cur = x; }});
              const ow = BookSync.openWorkParts; BookSync.openWorkParts = async function(){ armed = true; try { return await ow.apply(this, arguments); } finally { armed = false; } };
              window.__sent = []; try { await BookItems.pushNow(cid); } finally { BookSync.openWorkParts = ow; const c = cur; delete b[P2]; b[P2] = c; } stop();
              const srv = (k) => st.base[ik(k)] && st.base[ik(k)] !== 'gone';
              const sent1 = window.__sent.filter((x) => x.i === '.' + X).map((x) => [x.k, !!x.del]), after1 = [...new Set([A, P1, P2])].filter(srv);
              window.__sent = []; await BookItems.push(cid); stop(); await BookItems.push(cid); stop();
              const ks = [...new Set([A, P1, P2])], after2 = ks.filter(srv), local = ks.filter((k) => b[k] && X in b[k]);
              const m3 = Object.assign({}, b[P1]); delete m3[X]; b[P1] = m3; if (A !== P1) delete b[A]; await saveBooks(); stop(); await BookItems.push(cid); stop();
              return {A, on0: !!on0, fired, sent1, after1, after2, local}; }""", case)
            ok(r["on0"] and r["fired"] and len(r["after1"]) >= 1, "17%s. moved %s during a pass: the server holds it in a part after that pass (%s)" % ("a" if case == "back" else "b", case, r))
            ok(r["local"] == ["ledInfo"] and r["after2"] == ["ledInfo"], "17%s. then the server holds it where the books do, ledInfo, alone (%s)" % ("a" if case == "back" else "b", r))
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
