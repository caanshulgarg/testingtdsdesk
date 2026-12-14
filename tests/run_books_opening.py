"""python3 run_books_opening.py - a client's books are never saved while they are still opening (next-fix-books-opening).

openBooksNow (src/js/18) first puts up a bare placeholder ({cid, loading: true}) and then reads the client's books from this
browser's store. Saving that placeholder wrote {cid, <the part just set>} over the client's whole store. Made-up data only;
the REAL saveBooks, openBooks, Books store (IndexedDB) and BookItems; only the opening's own read of the store is held
(a large client's read takes seconds), so every step below happens while the books are still opening:
  i.   Payroll: Keep with the books / Replace them are disabled, "Opening <client>'s books…" beside them; nothing written
  ii.  ITR: its controls are disabled with the same line; nothing written
  iii. saveBooks() on the placeholder: refused ({ok: false, why}), the plain words shown, the store byte-identical
  iv.  a live item arriving meanwhile: not taken nor recorded as received (the opening's pull fetches it: viii), store not wiped
  v.   once open: Keep with the books saves, and every other part of the stored books is byte-identical
  vi.  books opened from this browser's copy (cached) and a client with no copy here still save while they open
  vii. no sync push (BookSync blob or BookItems) of the placeholder; tried again later
 check round 1 (the cloud stubbed, every call recorded; made-up rows):
  viii. a live item taken while the books open (a copy here, or none and no sync record): never sent as removed, and in
        the books once open (the opening's own pull fetches it: nothing is recorded as received meanwhile)
  ix.   an item taken (one new, one changed) and then the store read fails: the page says so; reopened, nothing is sent
        as removed or reverted, and both come in; no push retried while the books never opened
  x.    a client with no copy here, prefetched (Prefetch.rush) while it is opened: nothing sent as removed, all in the books
  xi.   the older sync path (client_books): a pull in flight while the books open, then a save: the other person's
        challan in the books, the store and every copy sent (not reverted)
  xii.  the store cannot be read on opening: not opened as empty books; the ITR says so, its controls off, store untouched
  xiii. the older sync path: a copy missing parts the server has is never sent without them
 check round 2:
  xiv.  the once-a-minute cloud refresh (src/js/44-lookup.js) and a server job's load (TCloud.openLoad) while the books
        open: nothing put into the placeholder, a save meanwhile refused, the store byte-identical, the books open whole
  xv.   a copy wiped by the old bug and never sent ({cid, salary: [one month]}), opened again: nothing removed on the
        server (live items and the older blob path), the server's other months and parts come back; a removal the
        person makes afterwards (and on a copy never wiped) is still sent
  xvi.  this browser's store cannot be opened at all (site storage blocked): the books open as before (from the cloud),
        a save says it is not kept here, no error
 check round 3:
  xvii. a client whose items came in behind the page (the prefetch: no entries list): a change and a removal made here
        while offline, then reopened: both sent, not undone; not every item fetched again
  xviii. the store cannot be read back while the opening rushes the client's prefetch: nothing written, not opened empty,
        nothing removed on the server
  xix.  the store closed under the page for good, the client opened again (the empty books): nothing removed on the
        server, the server's items come in
 check round 4 (sync not on yet as the books open: a reload opens the last client before the firm is known, or the
 page started offline; then sync starts):
  xx.   the wiped copy of xv (live items: Live.catchUp, BookSync.tick; the older blob path: BookSync.tick): nothing removed
        on the server, the server's months come back; a removal the person makes afterwards is still sent
  xxi.  the empty books of xix: nothing removed on the server
 check round 5 (the wiped-copy reset made before anything changes the copy, and kept where it lasts):
  xxii. a wiped copy of a client not opened here, brought in by the prefetch (FinCom's cloud copy) before it is opened:
        nothing removed on the server, its months come back
  xxiii. a wiped copy opened with sync off, an entries list saved (a Tally read), the page reloaded (or another client
        opened and this one again), then sync starts: nothing removed on the server (both sync paths)
  xxiv. a wiped copy opened before sync is on, one month changed and another removed, then sync starts: the change and
        the removal reach the server, the other months untouched, nothing said of someone else (both sync paths)
 check round 6 (the server's salary held as ONE list without row ids, what an ordinary Payroll keep sends; a salary list
 is sent only when every month the server's list holds is in the copy or was taken out by the person):
  xxv.  a wiped copy opened (sync late, or on at opening), then sync starts: the server keeps its months (both paths)
  xxvi. a month added as Payroll adds it (a row without an id), then a wiped copy of another month: the server keeps all
  xxvii. the older blob path: the wiped-copy check run before the client is opened (BookSync.ready, as the prefetch and a
        save of a client not open run it): the server keeps its months once the client is opened
  xxviii. the person's own changes still sync (both paths): Payroll's Replace them for a month kept, a new salary sheet
        on the 24Q page with fewer months, and Remove the salary sheet
 check round 7:
  xxix. the older blob path (salary kept without ids), a wiped copy, then live item sync turned on with the client's items
        empty (the first move to items, BookItems.fromBlob): the items get the blob's months and the one kept here
  xxx.  the salary refill's read on its way while the client is opened again: nothing written to the store while the books
        open (both paths); once open the months are filled and sent
  xxxi. salary rows with ids, a Payroll keep (one list), a 24Q sheet with Jul and Aug, a plain reopen: the server and a
        second browser hold Jul and Aug only (the old rows not brought back)
  xxxii. a month kept while the refill's read is on its way: kept in the books, this browser's copy and the server
 fix round 8 (made-up rows):
  xxxiii. the server holds salary rows an older build held back (May-Sep) under one list ([Oct]); a browser with no copy, or
        with the one month, opens the client and sync starts, then a TDS page and a save: no row is removed, the server
        holds May-Oct; the books the server's list as it is
  xxxiv. a copy wiped by an ITR save (ITR only, or salary and ITR), both paths, sync late and on at opening: the server's
        ITR state keeps its fields, with the copy's own fields laid over them; the server's other ITR items stay
  xxxv. the older blob path with a record from before salary rows had ids, a wiped copy whose opening is cut short by
        opening another client, then a save of it and its opening: the copy's own month is kept with the server's
 fix round 9 (made-up rows):
  xxxvi. held-back rows of another employee in a month the copy (or the server's one list) holds: Emp B's Oct row next to
        Emp A's May-Sep under [Oct, Emp A] (a browser with no copy, with the one month, a copy found wiped), and T01/T02
        May-Oct under a list of a third person's Oct row: nothing removed on the server; a copy not found wiped takes the
        server's list as it is; a copy found wiped holds what the server shows once its list went up as rows (as on base),
        and a month the person then removes there is removed on the server
  xxxvii. a month taken out under one list elsewhere (Jul): a healthy browser sends nothing at opening; Jul stays out
  xxxviii. a removal of 4 months held back (most of the part) in a save that adds 15 rows: later passes remove them
  xxxix. a copy wiped by an ITR accept() or addVersion() (both paths, sync late and on at opening): the server's accepted
        notes and versions stay with the copy's new one
 fix round 10 (made-up rows):
  xl.   synced, Jul taken out elsewhere under one list, then this copy wiped (an ITR save, or the salary bug; sync late and
        on at opening): Jul stays out of the server and the books; after a reload and an Oct edit nothing sent holds Jul,
        nothing is removed
  xli.  a browser with no copy of the client (xxxvii's and xxxvi's server rows): nothing sent at opening, Jul stays out,
        the books hold the server's list as it is and the server keeps every row
BOOKSOPEN_ONLY=r5 (r6, r7, r8, r9, r10) runs the round 5 (6, 7, 8, 9, 10) sections alone; BOOKSOPEN_ONLY=main the sections before them (each part runs
in under 10 minutes; the whole file takes longer).
Runs on the React build: TDSDESK_SITE=../app/dist-test (cd app && npm run build:test)."""
import os, sys, json, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BOOKSOPEN_PORT") or 8731)
OUT = os.path.join(HERE, "out", "books-opening"); os.makedirs(OUT, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
SHEET = "\n".join([
    "Emp Code,Employee Name,Days Paid,Basic,HRA,Gross Salary,PF (Employee),Prof Tax,TDS,Net Pay,Month",
    "T01,Made Up Person One,31,20000,8000,28000,1800,200,1000,25000,Oct-2026",
    "T02,Made Up Person Two,31,15000,6000,21000,1800,200,0,19000,Oct-2026",
])
tmp = tempfile.mkdtemp(prefix="bo-", dir=OUT); SF = os.path.join(tmp, "salary-oct.csv"); open(SF, "w").write(SHEET)
NAME = "Alpha Sample Traders Pvt Ltd"
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
KEPT = {"name": "Kept Person", "code": "", "month": "202610", "date": "", "days": 31, "gross": 10000, "tds": 0, "profTax": 0, "pf": 0, "esi": 0, "net": 10000, "pfEr": 0, "esiEr": 0, "earn": {}, "ded": {}, "otherDed": 0, "src": "manual"}
# made-up books: 5 entries, 2 ledgers in the map, a challan, an allocation, a PAN; saved to this browser's store by the
# real Books.save, then opened (the real openBooks) and saved once, so the store is as an opening leaves it
SEED = """async ([name, o]) => { S.firm.firmName = "Sample & Co";
  window.loadRegisters = async () => {}; window.SheetAI = undefined; Cloud.on = () => false;
  S.account = {me: {role: "owner", name: "Made-up Person"}};
  const mk = (id, nm) => { const co = newCompany({name: nm}); co.id = id; co.stats = {}; S.companies[id] = co; S.data[id] = {parties: {}, entries: {}, loaded: true}; co.payrollMethod = {value: "journal", by: "made.up@example.com", at: "2026-11-01T10:00:00Z"}; return co; };
  mk("c1", name); mk("c3", "Gamma Sample LLP");
  const b = {cid: "c1", vouchers: [], meta: {from: "20260401", to: "20270331"}, challans: [{id: "chMU0", section: "194C", amt: 500, date: "20261007"}], alloc: {"mv0": "chMU0"}, pans: {"Made Up Vendor": "AAAPZ1234Z"}, salary: o.salary || []};
  for (let i = 0; i < 5; i++) b.vouchers.push({id: "mv" + i, date: "202610" + String(1 + i).padStart(2, "0"), type: "Journal", no: String(i + 1), narr: "Made-up entry " + i, ent: [{l: "Rent", a: -1000 - i}, {l: "Cash", a: 1000 + i}]});
  b.map = {Rent: {group: "Indirect Expenses"}, Cash: {group: "Cash-in-Hand"}};
  await Books.save("c1", b); Books.mem.clear();
  S.books = null; S.coId = "c1"; await openBooks("c1"); await saveBooks(); await (Books.q.c1 || Promise.resolve());
  S.view = "company"; S.tab = "books"; S.booksTab = o.tab || "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
# the client's records in this browser's store, exactly as stored
RAW = """async (cid) => { await (Books.q[cid] || Promise.resolve()); const r = await IDBStore.gets(Books.K(cid)); return JSON.stringify(r); }"""
PARTS = """async (cid) => { await (Books.q[cid] || Promise.resolve()); const [e, w] = await IDBStore.gets(Books.K(cid)); const d = Object.assign({}, (w && w.d) || {}); const o = {}; Object.keys(d).sort().forEach((k) => { if (d[k] !== undefined) o[k] = JSON.stringify(d[k]); });
  return {e: JSON.stringify(e && e.v), n: (e && e.v || []).length, parts: o}; }"""
# the opening's own read of the store held (the next Books.load only); everything else reads the store as it is
HOLD = """() => { if (!window.__realLoad) window.__realLoad = Books.load; window.__rel = null;
  Books.load = function(cid) { Books.load = window.__realLoad; return new Promise((ok) => { window.__rel = () => ok(window.__realLoad.call(Books, cid)); }); }; }"""
REOPEN = """(cid) => { S.books = null; Books.mem.clear(); openBooks(cid); render(); return S.books && S.books.loading && !S.books.cached && !Array.isArray(S.books.vouchers); }"""
RELEASE = """async (cid) => { if (window.__rel) window.__rel(); window.__rel = null; const t0 = Date.now(); while ((!S.books || S.books.cid !== cid || S.books.loading) && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 400)); await (Books.q[cid] || Promise.resolve()); return !!(S.books && S.books.cid === cid && !S.books.loading); }"""
# a stubbed cloud: every call recorded; client_book_items served from window.__rows[cid] (items saved are added there, as
# the server does); client_books (the older path) from window.__blob
CLOUD = """(items) => { window.__calls = []; window.__rows = window.__rows || {}; window.__sq = window.__sq || 100;
  Cloud.on = () => true; Cloud.st.firm = 'f-made-up'; Cloud.st.me = 'me-made-up'; Cloud.st.mfa = false; Cloud.sess = () => ({user_id: 'me-made-up', access_token: 'x'});
  BookSync.off = false; BookItems.off = !items; try { TCloud.on = () => false; } catch (e) {} try { Live.start = () => {}; } catch (e) {} try { CloudDocs.on = () => false; } catch (e) {}
  Cloud.api = async (path, o) => { path = String(path); const body = o && o.body ? JSON.parse(JSON.stringify(o.body)) : null; window.__calls.push({path, body});
    let m = /^client_book_items\\?select=key.*client_id=eq\\.([^&]+)(?:&key=eq\\.([^&]+))?.*seq=gt\\.(\\d+)/.exec(path);
    if (m) return (window.__rows[decodeURIComponent(m[1])] || []).filter((r) => r.seq > +m[3] && (!m[2] || r.key === m[2]));
    m = /^client_book_items\\?select=seq&client_id=eq\\.([^&]+)&seq=gt\\.(\\d+)/.exec(path);
    if (m) return (window.__rows[decodeURIComponent(m[1])] || []).filter((r) => r.seq > +m[2]).map((r) => ({seq: r.seq}));
    if (/rpc\\/save_book_items/.test(path)) { const l = window.__rows[body.p_client] = window.__rows[body.p_client] || [];
      const out = body.p_items.map((x) => { const q = ++window.__sq; l.push({seq: q, key: x.k, item: x.i, ord: x.o, data: x.d, deleted: !!x.del, updated_at: new Date().toISOString(), updated_by: 'me-made-up'}); return {seq: q}; }); return {ok: true, items: out}; }
    if (/rpc\\/save_client_books/.test(path)) { const b = window.__blob || {rev: 0}; if ((body.p_base || 0) !== b.rev) return {ok: false, rev: b.rev, data: b.data, updated_by: b.by};
      window.__blob = {rev: b.rev + 1, data: body.p_data, by: 'me-made-up'}; return {ok: true, rev: b.rev + 1}; }
    if (/^client_books\\?/.test(path)) return window.__blob && window.__blob.rev ? [{rev: window.__blob.rev, data: JSON.parse(JSON.stringify(window.__blob.data)), updated_at: new Date().toISOString(), updated_by: window.__blob.by}] : [];
    if (/^rpc\\//.test(path)) return {ok: true};
    return []; };
  return true; }"""
SENT = """() => window.__calls.filter((c) => /save_book_items/.test(c.path)).flatMap((c) => c.body.p_items)"""
BLOBS = """() => window.__calls.filter((c) => /save_client_books/.test(c.path)).map((c) => ({base: c.body.p_base, keys: Object.keys(c.body.p_data || {}).sort(), challans: ((c.body.p_data || {}).challans || []).map((x) => x.id)}))"""
def row(seq, key, item, data, ord=None, by="other-made-up"): return {"seq": seq, "key": key, "item": item, "ord": ord, "data": data, "deleted": False, "updated_at": "2026-12-01T10:00:00Z", "updated_by": by}
TAKE = """async ([cid, rows]) => { await BookItems.queue(cid, () => BookItems.take(cid, rows, {first: false, cursor: true})); return true; }"""
# the opening's own read of the store held, and then failed (a store error)
HOLDF = """() => { if (!window.__realLoad) window.__realLoad = Books.load; window.__relf = null;
  Books.load = function(cid) { Books.load = window.__realLoad; return new Promise((ok, no) => { window.__relf = () => no(new Error('made-up store read error')); }); }; }"""
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def page(br, o):
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(URL); pg.wait_for_timeout(800); pg.evaluate(READY); pg.wait_for_timeout(300)
    pg.evaluate("() => { window.__toasts = []; const t = window.toast; window.toast = function(m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; }")
    pg.evaluate(SEED, [NAME, o]); settle(pg, 700)
    return ctx, pg
def upload(pg):
    pg.set_input_files("[data-sheet-in]", SF); settle(pg, 600)
    if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
    pg.wait_for_selector("[data-step=read]", timeout=10000)
def toasts(pg): return pg.evaluate("() => window.__toasts.slice()")
def opening_line(pg, sel):
    return pg.inner_text(sel) if pg.locator(sel).count() else ""
LINE = "Opening " + NAME + "’s books…"
BOOKSYNC_WAIT = 6500
ONLY = os.environ.get("BOOKSOPEN_ONLY", "")     # "r5": only the check round 5 sections
class _Only(Exception): pass

# check round 5 (xxii-xxiv): the wiped-copy reset is made before anything changes the copy, and kept where it lasts
SAL5 = [dict(KEPT, name="Made Up Emp %d" % m, month="2026%02d" % m) for m in (7, 8, 9)]
WIPE5 = "async () => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', salary: [Object.assign({}, %s, {name: 'Made Up Emp 10', month: '202610'})]}); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }" % json.dumps(KEPT)
LIVE5 = """(cid) => { const m = new Map(); (window.__rows[cid] || []).forEach((r) => m.set(r.key + '|' + r.item, r)); return [...m.values()].filter((r) => !r.deleted).map((r) => [r.key, r.item, r.data]); }"""
FORGET = "() => { delete BookItems.st.c1; BookSync.st = {}; BookSync.checked = {}; BookSync.due = {}; Books.mem.clear(); }"
# FinCom's cloud copy of one big book, stubbed (its status and ledgers; the entries are not brought in for a big book)
TC5 = """() => { TCloud.on = () => true; TCloud.st = {};
  TCloud.rpc = async (fn, args) => { window.__calls.push({path: 'tc/' + fn, body: args}); if (fn === 'tally_status') return [{book: 'bk-made-up', company: 'Made Up Co', from: '2026-04-01', entries: 70000, ledgersAt: 'L1'}]; return []; };
  TCloud.restAll = async (path) => { window.__calls.push({path: 'tc/' + path}); return [{name: 'Rent', parent: 'Indirect Expenses', open: '0'}, {name: 'Cash', parent: 'Cash-in-Hand', open: '0'}]; };
  TCloud.groupsInto = async () => {}; return true; }"""
def srv_months(pg, items):
    if items: return sorted(x[2]["month"] for x in pg.evaluate(LIVE5, "c1") if x[0] == "salary" and x[1].startswith("#"))
    return sorted(x["month"] for x in pg.evaluate("() => (window.__blob.data.salary || [])"))
def srv_has(pg, items):
    if items:
        cl = pg.evaluate(LIVE5, "c1"); return {"map": sorted(x[1] for x in cl if x[0] == "map" and x[1][:1] == "."), "ch": [x[1] for x in cl if x[0] == "challans" and x[1][:1] == "#"]}
    d = pg.evaluate("() => window.__blob.data"); return {"map": sorted("." + k for k in (d.get("map") or {})), "ch": ["#" + c["id"] for c in (d.get("challans") or [])]}
def dels_of(pg): return [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
def bk_months(pg): return sorted(pg.evaluate("() => (S.books.salary || []).map((x) => x.month)"))
def synced(pg, items):
    pg.evaluate(CLOUD, items)
    if items: pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
    else: pg.evaluate("async () => { TDS24Q.dedRows(); await saveBooks(); await BookSync.push('c1'); await new Promise((r) => setTimeout(r, 500)); }")
def sync_starts(pg, items):
    if items: pg.evaluate("async () => { Cloud.st.firm = 'f-made-up'; Live.catchUp(); await new Promise((r) => setTimeout(r, 3000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, 3000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, 3000)); }")
    else: pg.evaluate("async () => { Cloud.st.firm = 'f-made-up'; await BookSync.tick(); await new Promise((r) => setTimeout(r, 4000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, %d)); }" % BOOKSYNC_WAIT)

def round5(br):
    print("== xxii. a wiped copy of a client not opened here, brought in by the prefetch (FinCom's cloud copy) before it is opened")
    ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
    synced(pg, True)
    # a colleague's change comes in, so this browser's cursor moves on (the prefetch's item read is then passed over)
    pg.evaluate("async () => { const q = ++window.__sq; window.__rows.c1.push({seq: q, key: 'pans', item: '.Other Made Up Vendor', ord: null, data: 'AAAPO1234Z', deleted: false, updated_at: new Date().toISOString(), updated_by: 'other-made-up'}); await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
    pg.evaluate("async () => { S.books = null; S.coId = 'c3'; await openBooks('c3'); await new Promise((r) => setTimeout(r, 800)); }")
    pg.evaluate(WIPE5); pg.evaluate(FORGET); pg.evaluate("() => { window.__calls = []; }"); pg.evaluate(TC5)
    r = pg.evaluate("""async () => { const m = await loadFirstOpen(); const P = m.Prefetch || window.Prefetch; P.input = 0; P.WAIT = 20; P.ok = () => true; P.slow = () => false;
      await P.items('c1'); await P.books('c1', S.companies.c1); TCloud.on = () => false;
      const b = await Books.read('c1'); return {cloud: !!(b && b.meta && b.meta.cloud), sal: ((b && b.salary) || []).map((x) => x.month)}; }""")
    pg.evaluate("() => { S.books = null; S.coId = 'c1'; Books.mem.clear(); openBooks('c1'); }")
    pg.wait_for_function("() => S.books && S.books.cid === 'c1' && !S.books.loading", timeout=15000)
    pg.wait_for_timeout(5000)
    d = dels_of(pg)
    ok(not d, "xxii. nothing sent as removed (prefetched %s; %s)" % (r, d))
    sm = srv_months(pg, True)
    ok(sm[:3] == ["202607", "202608", "202609"], "xxii. the server keeps the other months (%s)" % sm)
    m = bk_months(pg)
    ok(m[:3] == ["202607", "202608", "202609"] and "202610" in m, "xxii. the books hold the server's months and the one kept here (%s)" % m)
    ctx.close()

    for items, reset in ((True, "reload"), (True, "switch"), (False, "reload")):
        mode = ("live items" if items else "older blob path") + ", " + reset
        print("== xxiii (%s). a wiped copy opened with sync off; an entries list saved (a Tally read); the page reloaded; then sync starts" % mode)
        ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
        synced(pg, items)
        pg.evaluate(WIPE5); pg.evaluate(FORGET)
        pg.evaluate("async () => { window.__calls = []; Cloud.st.firm = null; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }")
        st = pg.evaluate("""async () => { const b = S.books; b.vouchers = [{id: 'tv1', date: '20261015', type: 'Journal', no: '1', narr: 'Made-up entry from Tally', ent: [{l: 'Rent', a: -700}, {l: 'Cash', a: 700}]}];
          b.meta = {from: '20260401', to: '20270331'}; await saveBooks(); await (Books.q.c1 || Promise.resolve()); const s = await Books.read('c1'); return Array.isArray(s && s.vouchers); }""")
        if reset == "reload": pg.evaluate(FORGET); pg.evaluate("async () => { Cloud.st.firm = null; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }")
        else: pg.evaluate("async () => { S.coId = 'c3'; await openBooks('c3'); await new Promise((r) => setTimeout(r, 800)); S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }")
        sync_starts(pg, items)
        h = srv_has(pg, items); sm = srv_months(pg, items)
        if items:
            d = dels_of(pg)
            ok(st and not d, "xxiii (%s). nothing sent as removed (%s)" % (mode, d))
        ok(sm[:3] == ["202607", "202608", "202609"] and h["map"] == [".Cash", ".Rent"] and "#chMU0" in h["ch"], "xxiii (%s). the server keeps its months, map and challan (%s, %s)" % (mode, sm, h))
        m = bk_months(pg)
        ok(m[:3] == ["202607", "202608", "202609"] and "202610" in m, "xxiii (%s). the books hold the server's months and the one kept here (%s)" % (mode, m))
        ctx.close()

    for items in (True, False):
        mode = "live items" if items else "older blob path"
        print("== xxiv (%s). a wiped copy opened before sync is on; the person changes one month and removes another; then sync starts" % mode)
        ctx, pg = page(br, {"salary": SAL5 + [dict(KEPT, name="Made Up Emp 10", month="202610"), dict(KEPT, name="Made Up Emp 11", month="202611")], "tab": "import"}); settle(pg, 300)
        synced(pg, items)
        pg.evaluate("""async () => { const keep = JSON.parse(JSON.stringify(S.books.salary.filter((r) => r.month >= '202610')));
          const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', salary: keep}); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }""")
        pg.evaluate(FORGET)
        pg.evaluate("async () => { window.__calls = []; window.__toasts = []; Cloud.st.firm = ''; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1200)); }")
        r = pg.evaluate("""async () => { const x = S.books.salary.find((r) => r.month === '202610'); x.tds = 777; const was = S.books.salary; S.books.salary = S.books.salary.filter((r) => r.month !== '202611'); if (BookSync.dropMonths) BookSync.dropMonths(S.books, was);
          await saveBooks(); await (Books.q.c1 || Promise.resolve()); return S.books.salary.map((r) => r.month + ':' + r.tds); }""")
        sync_starts(pg, items)
        if items:
            cl = pg.evaluate(LIVE5, "c1")
            srv = sorted("%s:%s" % (x[2]["month"], x[2].get("tds")) for x in cl if x[0] == "salary" and x[1].startswith("#"))
            d = dels_of(pg)
            ok(len(d) == 1 and d[0][0] == "salary", "xxiv (%s). only the month removed is sent as removed (%s)" % (mode, d))
        else:
            srv = sorted("%s:%s" % (x["month"], x.get("tds")) for x in pg.evaluate("() => (window.__blob.data.salary || [])"))
        ok(srv == ["202607:0", "202608:0", "202609:0", "202610:777"], "xxiv (%s). the server: the change kept, the removal made, the other months untouched (%s; edited %s)" % (mode, srv, r))
        bk = sorted(pg.evaluate("() => (S.books.salary || []).map((r) => r.month + ':' + r.tds)"))
        ok(bk == ["202607:0", "202608:0", "202609:0", "202610:777"], "xxiv (%s). the books the same (%s)" % (mode, bk))
        t = [x for x in toasts(pg) if "someone else" in x or "changed the same" in x]
        ok(not t, "xxiv (%s). nothing said of someone else (%s)" % (mode, t))
        ctx.close()


# check round 6 (xxv-xxviii): the server's salary held as one list item without row ids (an ordinary Payroll keep)
# as the real table: one row per (key, item), the latest; history not replayed
COMPACT6 = """() => { const c = () => { Object.keys(window.__rows || {}).forEach((cid) => { const m = new Map(); window.__rows[cid].slice().sort((a, b) => a.seq - b.seq).forEach((r) => { m.delete(r.key + '|' + r.item); m.set(r.key + '|' + r.item, r); }); window.__rows[cid] = [...m.values()]; }); };
  c(); if (!window.__wrapped) { window.__wrapped = 1; const api = Cloud.api; Cloud.api = async function (path, o) { const r = await api.apply(this, arguments); if (/save_book_items/.test(String(path))) c(); return r; }; } }"""
# the synced salary as Payroll keeps it: rows without ids (saved and sent: the server then holds one list)
STRIP6 = """async () => { S.books.salary = S.books.salary.map((r) => { const x = Object.assign({}, r); delete x.id; return x; }); await saveBooks(); await (Books.q.c1 || Promise.resolve());
  if (BookItems.on()) { await BookItems.push('c1'); } else { await BookSync.push('c1'); } await new Promise((r) => setTimeout(r, 1500)); }"""
def wipe6(month): return WIPE5.replace("Made Up Emp 10', month: '202610'", "Made Up Emp %s', month: '%s'" % (month[-2:], month))
def mo6(r): return r.get("month") or str(r.get("date") or "")[:7]
def srv_months6(pg, items):
    if not items: return sorted(mo6(r) for r in pg.evaluate("() => (window.__blob.data.salary || [])"))
    cl = [x for x in pg.evaluate(LIVE5, "c1") if x[0] == "salary"]
    whole = [x[2] for x in cl if x[1] == "" and isinstance(x[2], list)]
    if whole: return sorted(mo6(r) for r in whole[0])
    return sorted(mo6(x[2]) for x in cl if x[1].startswith("#"))
OPEN6 = "async (late) => { window.__calls = []; window.__toasts = []; Cloud.st.firm = late ? '' : 'f-made-up'; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }"
def wiped_shape(pg, items):
    if items: return [(x[1], type(x[2]).__name__) for x in pg.evaluate(LIVE5, "c1") if x[0] == "salary"]
    return [(r.get("month"), bool(r.get("id"))) for r in pg.evaluate("() => window.__blob.data.salary || []")]

def round6(br):
    for items, late in ((True, True), (True, False), (False, True), (False, False)):
        mode = ("live items" if items else "older blob path") + (", sync late" if late else ", sync on at opening")
        print("== xxv (%s). the server holds the salary as one list without ids; a wiped copy is opened, then sync starts" % mode)
        ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
        synced(pg, items); pg.evaluate(COMPACT6); pg.evaluate(STRIP6)
        shape = wiped_shape(pg, items)
        pg.evaluate(WIPE5); pg.evaluate(FORGET); pg.evaluate(OPEN6, late)
        sync_starts(pg, items)
        sm = srv_months6(pg, items)
        ok(sm == ["202607", "202608", "202609", "202610"], "xxv (%s). the server keeps its months and gets the one kept here (%s; held before %s)" % (mode, sm, shape))
        m = bk_months(pg)
        ok(m == ["202607", "202608", "202609", "202610"], "xxv (%s). the books hold the server's months and the one kept here (%s)" % (mode, m))
        ctx.close()

    print("== xxvi (live items). a month added as Payroll adds it (no id: one list on the server), then a wiped copy of another month, sync late")
    ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
    synced(pg, True); pg.evaluate(COMPACT6)
    pg.evaluate("""async (k) => { S.books.salary = S.books.salary.concat([Object.assign({}, k, {name: 'Made Up Emp 10', month: '202610'})]); await saveBooks(); await (Books.q.c1 || Promise.resolve());
      await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 1500)); }""", KEPT)
    shape = wiped_shape(pg, True)
    pg.evaluate(wipe6("202611")); pg.evaluate(FORGET); pg.evaluate(OPEN6, True)
    sync_starts(pg, True)
    sm = srv_months6(pg, True)
    ok(sm == ["202607", "202608", "202609", "202610", "202611"], "xxvi. the server keeps Jul-Oct and gets Nov (%s; held before %s)" % (sm, shape))
    m = bk_months(pg)
    ok(m == ["202607", "202608", "202609", "202610", "202611"], "xxvi. the books the same (%s)" % m)
    ctx.close()

    for how in ("ready", "save"):
        print("== xxvii (older blob path, %s). the wiped-copy check run before the client is opened, then it is opened" % how)
        ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
        synced(pg, False)
        pg.evaluate(WIPE5); pg.evaluate(FORGET)
        pg.evaluate("async () => { window.__calls = []; S.books = null; S.coId = 'c3'; await openBooks('c3'); await new Promise((r) => setTimeout(r, 800)); }")
        if how == "ready": pg.evaluate("async () => { await BookSync.ready('c1'); }")
        else: pg.evaluate("async () => { const b = await Books.read('c1'); b.salary[0].tds = 5; await saveBooks(null, b); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); }")
        pg.evaluate("async () => { S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }")
        sync_starts(pg, False)
        sm = srv_months6(pg, False)
        ok(sm == ["202607", "202608", "202609", "202610"], "xxvii (%s). the server keeps its months and gets the one kept here (%s)" % (how, sm))
        m = bk_months(pg)
        ok(m == ["202607", "202608", "202609", "202610"], "xxvii (%s). the books the same (%s)" % (how, m))
        ctx.close()

    for items in (True, False):
        mode = "live items" if items else "older blob path"
        print("== xxviii (%s). the person's own changes to a salary list without ids still sync" % mode)
        ctx, pg = page(br, {"salary": SAL5[1:] + [dict(KEPT, name="Made Up Emp 10", month="202610")]}); settle(pg, 300)
        synced(pg, items); pg.evaluate(COMPACT6); pg.evaluate(STRIP6)
        # Payroll: Replace them for October (kept already)
        pg.wait_for_selector("[data-payroll]", timeout=15000)
        upload(pg)
        if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 600)
        if pg.locator("[data-keep-sure]").count(): pg.click("[data-keep-sure]"); settle(pg, 600)
        pg.wait_for_timeout(BOOKSYNC_WAIT if not items else 3000)
        pg.evaluate("async () => { await BookSync.tick(); await new Promise((r) => setTimeout(r, %d)); }" % BOOKSYNC_WAIT)
        sm = srv_months6(pg, items)
        names = sorted(r.get("name") for r in pg.evaluate("() => (S.books.salary || []).filter((r) => r.month === '202610')"))
        if items:
            cl = [x for x in pg.evaluate(LIVE5, "c1") if x[0] == "salary"]
            whole = [x[2] for x in cl if x[1] == "" and isinstance(x[2], list)]
            srvn = sorted(r.get("name") for r in (whole[0] if whole else [x[2] for x in cl if x[1].startswith("#")]) if r.get("month") == "202610")
        else:
            srvn = sorted(r.get("name") for r in pg.evaluate("() => window.__blob.data.salary || []") if r.get("month") == "202610")
        ok(sm == ["202608", "202609", "202610", "202610"] and srvn == ["Made Up Person One", "Made Up Person Two"] and srvn == names, "xxviii (%s). Payroll's Replace them reaches the server (%s, %s; books %s)" % (mode, sm, srvn, names))
        # the 24Q page: a new salary sheet with August alone (July, September and October taken out by the person)
        r = pg.evaluate("""async () => { const csv = 'Employee Name,PAN,Month,Gross Salary,TDS\\nMade Up New Person,AAAPN1234Q,Aug-2026,30000,900\\n';
          const inp = document.createElement('input'); inp.type = 'file'; inp.id = 'salaryIn'; inp.style.display = 'none'; document.body.appendChild(inp);
          const dt = new DataTransfer(); dt.items.add(new File([csv], 'salary-aug.csv', {type: 'text/csv'})); inp.files = dt.files;
          inp.dispatchEvent(new Event('change', {bubbles: true})); const t0 = Date.now();
          while (!(S.books.salary || []).some((x) => x.name === 'Made Up New Person') && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
          inp.remove(); return (S.books.salary || []).map((x) => x.name + ':' + (x.month || x.date)); }""")
        pg.wait_for_timeout(3000)
        pg.evaluate("async () => { await BookSync.tick(); await new Promise((r) => setTimeout(r, %d)); }" % BOOKSYNC_WAIT)
        sm = srv_months6(pg, items)
        ok(len(sm) == 1 and len(r) == 1, "xxviii (%s). a new salary sheet on the 24Q page with fewer months reaches the server (%s; books %s)" % (mode, sm, r))
        # the 24Q page: Remove the salary sheet
        pg.evaluate("() => { doAct('salaryClear'); }"); pg.wait_for_timeout(400)
        if pg.locator("[data-cbx=yes]").count(): pg.click("[data-cbx=yes]")
        pg.wait_for_timeout(3000)
        pg.evaluate("async () => { await BookSync.tick(); await new Promise((r) => setTimeout(r, %d)); }" % BOOKSYNC_WAIT)
        sm = srv_months6(pg, items); m = bk_months(pg)
        ok(sm == [] and m == [], "xxviii (%s). Remove the salary sheet reaches the server (%s; books %s)" % (mode, sm, m))
        ctx.close()


# check round 7 (xxix-xxxii)
# the salary months on the server, whatever its shape (rows, or one list), duplicates kept
SRV7 = """() => { const m = new Map(); (window.__rows.c1 || []).forEach((r) => m.set(r.key + '|' + r.item, r)); const live = [...m.values()].filter((r) => !r.deleted && r.key === 'salary');
  const w = live.find((r) => r.item === '' && Array.isArray(r.data)); const rows = w ? w.data : live.filter((r) => r.item[0] === '#').map((r) => r.data);
  return rows.map((x) => x.month || String(x.date || '').slice(0, 7).replace('-', '')).sort(); }"""
BKM7 = "() => (S.books.salary || []).map((x) => x.month || String(x.date || '').slice(0, 7).replace('-', '')).sort()"
STORED7 = "async () => { await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); const b = await Books.read('c1'); return ((b && b.salary) || []).map((r) => r.month).sort(); }"
# every write of c1 to this browser's store, with whether its books were still opening then
WATCH7 = """() => { window.__w = []; if (window.__watch) return; window.__watch = 1; const sv = Books.save; Books.save = function (cid, d) { if (cid === 'c1') window.__w.push({opening: BookSync.opening('c1'), sal: ((d && d.salary) || []).map((x) => x.month).sort().join(',')}); return sv.apply(this, arguments); }; }"""
SHEET7 = """async (csv) => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.id = 'salaryIn'; inp.style.display = 'none'; document.body.appendChild(inp);
  const dt = new DataTransfer(); dt.items.add(new File([csv], 'salary.csv', {type: 'text/csv'})); inp.files = dt.files;
  const n0 = JSON.stringify(S.books.salary || []);
  inp.dispatchEvent(new Event('change', {bubbles: true})); const t0 = Date.now();
  while (JSON.stringify(S.books.salary || []) === n0 && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 500)); inp.remove(); return (S.books.salary || []).map((x) => x.name + ':' + (x.month || x.date)); }"""
RELOAD7 = "async (firm) => { delete BookItems.st.c1; BookSync.st = {}; BookSync.checked = {}; BookSync.due = {}; BookSync.gone = {}; Books.mem.clear(); window.__calls = []; Cloud.st.firm = firm; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }"
# the refill's read of the server's salary (live: key=salary; blob: client_books) held 1.5 s; 300 ms into it the person
# keeps Nov as Payroll keeps it (a row without an id, then saveBooks)
EDIT7 = """(nov) => { const api = Cloud.api; window.__edits = 0; Cloud.api = async function (path, o) { const p = String(path);
  const hit = window.__arm && (/client_book_items\\?.*&key=eq\\.salary/.test(p) || /^client_books\\?/.test(p));
  if (hit && window.__skip > 0) { window.__skip--; return api.apply(this, arguments); }
  if (hit) { window.__arm = false; const r = await api.apply(this, arguments);
    await new Promise((ok) => setTimeout(ok, 300));
    if (S.books && S.books.cid === 'c1' && !S.books.loading) { S.books.salary = (S.books.salary || []).concat([Object.assign({}, nov)]); window.__edits++; await saveBooks(); }
    await new Promise((ok) => setTimeout(ok, 1200)); return r; }
  return api.apply(this, arguments); }; }"""
def emp7(m): return dict(KEPT, name="Made Up Emp %d" % m, month="2026%02d" % m)

def round7(br):
    for late in (True, False):
        mode = "sync late" if late else "sync on at opening"
        print("== xxix (%s). the older blob path (salary kept without ids), a wiped copy, then live item sync on with the client's items empty" % mode)
        ctx, pg = page(br, {"tab": "import", "salary": []}); settle(pg, 300)
        pg.evaluate(CLOUD, False)
        pg.evaluate("async () => { await BookSync.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
        pg.evaluate("async (r) => { S.books.salary = r; await saveBooks(); await BookSync.push('c1'); await new Promise((ok) => setTimeout(ok, 1200)); }", SAL5)
        blob = pg.evaluate("() => (window.__blob.data.salary || []).map((x) => x.month)")
        pg.evaluate(WIPE5)
        pg.evaluate("""async (late) => { window.__calls = []; window.__rows = {}; BookItems.off = false; await IDBStore.write([['bookitems:c1', null]]);
          S.books = null; Books.mem.clear(); BookItems.st = {}; BookSync.st = {}; BookSync.checked = {}; if (late) Cloud.st.firm = '';
          S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 2500)); }""", late)
        pg.evaluate("async () => { Cloud.st.firm = 'f-made-up'; await BookSync.tick(); await new Promise((r) => setTimeout(r, 3000)); try { Live.catchUp(); } catch (e) {} await new Promise((r) => setTimeout(r, 3000)); }")
        sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
        ok(sm == ["202607", "202608", "202609", "202610"], "xxix (%s). the items keep the blob's months and get the one kept here (%s; blob %s)" % (mode, sm, blob))
        ok(bm == ["202607", "202608", "202609", "202610"], "xxix (%s). the books the same (%s)" % (mode, bm))
        ctx.close()

    print("== xxx (live items). the salary refill's read on its way while the client is opened again (its store read held)")
    ctx, pg = page(br, {"tab": "import", "salary": SAL5}); settle(pg, 300)
    pg.evaluate(CLOUD, True); pg.evaluate(COMPACT6)
    pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
    pg.evaluate("async (r) => { S.books.salary = S.books.salary.concat([r]); await saveBooks(); await new Promise((ok) => setTimeout(ok, 1500)); }", emp7(10))
    pg.evaluate(wipe6("202611"))
    pg.evaluate("""async () => { window.__calls = []; S.books = null; Books.mem.clear(); BookItems.st = {}; BookSync.st = {}; BookSync.checked = {}; Cloud.st.firm = '';
      S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500)); }""")
    pg.evaluate(WATCH7)
    pg.evaluate("""() => { const api = Cloud.api; window.__heldSal = null;
      Cloud.api = (path, o) => { if (/client_book_items\\?.*&key=eq\\.salary/.test(String(path)) && !window.__heldSal) return new Promise((ok) => { window.__heldSal = () => ok(api(path, o)); }); return api(path, o); }; }""")
    pg.evaluate("() => { Cloud.st.firm = 'f-made-up'; BookSync.tick(); }")
    for _ in range(60):
        pg.wait_for_timeout(200)
        if pg.evaluate("() => !!window.__heldSal"): break
    held = pg.evaluate("() => !!window.__heldSal")
    pg.evaluate("() => { if (!window.__heldSal) window.__heldSal = () => {}; }")
    pg.evaluate(HOLD)
    pg.evaluate("() => { openBooks('c3'); }"); pg.wait_for_timeout(600)
    pg.evaluate("() => { S.coId = 'c1'; openBooks('c1'); render(); }"); pg.wait_for_timeout(300)
    opening = pg.evaluate("() => BookSync.opening('c1')")
    pg.evaluate("() => { window.__w = []; window.__heldSal(); }"); pg.wait_for_timeout(2000)
    w = pg.evaluate("() => window.__w")
    ok(held and opening and not [x for x in w if x["opening"]], "xxx (live items). nothing written to the store while the books open (%s; read held %s, opening %s)" % (w, held, opening))
    pg.evaluate(RELEASE, "c1"); pg.wait_for_timeout(500)
    pg.evaluate("async () => { try { Live.catchUp(); } catch (e) {} await BookSync.tick(); await new Promise((r) => setTimeout(r, 5000)); }")
    sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
    ok(sm == ["202607", "202608", "202609", "202610", "202611"] and bm == sm, "xxx (live items). once open the months are filled and sent (server %s, books %s)" % (sm, bm))
    ctx.close()

    print("== xxx (older blob path). the salary refill's read on its way while the client is opened again (its store read held)")
    ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
    synced(pg, False); pg.evaluate(COMPACT6); pg.evaluate(STRIP6)
    pg.evaluate("(h) => { window.__holdNow = new Function('(' + h + ')()'); }", HOLD)
    pg.evaluate(WATCH7)
    pg.evaluate("""() => { const api = Cloud.api; Cloud.api = async function (path, o) { const p = String(path);
      if (window.__arm && /^client_books\\?/.test(p)) { window.__arm = false; const r = await api.apply(this, arguments);
        S.books = null; S.coId = 'c3'; await openBooks('c3'); await new Promise((ok) => setTimeout(ok, 300));
        window.__holdNow(); S.books = null; S.coId = 'c1'; openBooks('c1'); window.__ph = BookSync.opening('c1');
        await new Promise((ok) => setTimeout(ok, 200)); return r; }
      return api.apply(this, arguments); }; }""")
    pg.evaluate(WIPE5); pg.evaluate(FORGET); pg.evaluate(OPEN6, True)
    pg.evaluate("() => { window.__arm = true; window.__w = []; }")
    pg.evaluate("async () => { Cloud.st.firm = 'f-made-up'; await BookSync.push('c1'); }")
    ph = pg.evaluate("() => window.__ph"); w = pg.evaluate("() => window.__w")
    ok(ph and not [x for x in w if x["opening"]], "xxx (older blob path). nothing written to the store while the books open (%s; opening %s)" % (w, ph))
    pg.evaluate(RELEASE, "c1"); pg.wait_for_timeout(6000)
    pg.evaluate("async () => { await BookSync.tick(); await new Promise((r) => setTimeout(r, 7000)); }")
    sm = srv_months6(pg, False); bm = bk_months(pg)
    ok(sm == ["202607", "202608", "202609", "202610"] and bm == sm, "xxx (older blob path). once open the months are filled and sent (server %s, books %s)" % (sm, bm))
    ctx.close()

    print("== xxxi (live items). salary rows with ids, a Payroll keep (one list), a 24Q sheet with Jul and Aug, then a plain reopen")
    cA, A = page(br, {"salary": [emp7(m) for m in (7, 8, 9, 10)], "tab": "import"}); settle(A, 300)
    synced(A, True); A.evaluate(COMPACT6)
    A.evaluate("""async (k) => { const b = S.books, before = b.salary; b.salary = b.salary.concat([k]); BookSync.dropMonths(b, before); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2000)); }""", emp7(11))
    A.evaluate(SHEET7, "Employee Name,PAN,Month,Gross Salary,TDS\nMade Up New Jul,AAAPN1234Q,Jul-2026,30000,900\nMade Up New Aug,AAAPN1235Q,Aug-2026,30000,900\n")
    A.evaluate("async () => { await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2000)); }")
    A.evaluate(RELOAD7, "f-made-up")
    sync_starts(A, True)
    sm = A.evaluate(SRV7); bm = A.evaluate(BKM7)
    ok(sm == ["202607", "202608"], "xxxi. the server holds Jul and Aug only (%s)" % sm)
    ok(bm == ["202607", "202608"], "xxxi. the books Jul and Aug (%s)" % bm)
    cB, B = page(br, {"salary": [], "tab": "import"}); settle(B, 300)
    B.evaluate("async () => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', vouchers: [], meta: {from: '20260401', to: '20270331'}}); Cloud.on = on; }")
    B.evaluate("(s) => { const o = JSON.parse(s); window.__rows = o.rows; window.__sq = o.sq; }", A.evaluate("() => JSON.stringify({rows: window.__rows || {}, sq: window.__sq || 100})"))
    B.evaluate(FORGET); B.evaluate(CLOUD, True)
    B.evaluate(RELOAD7, "f-made-up"); sync_starts(B, True)
    bm = B.evaluate(BKM7)
    ok(bm == ["202607", "202608"], "xxxi. a second browser's books Jul and Aug (%s)" % bm)
    cA.close(); cB.close()

    for items, how, skip in ((True, "wiped", 0), (True, "other", 0), (False, "wiped", 1)):
        mode = ("live items" if items else "older blob path") + ", " + ("a wiped copy" if how == "wiped" else "another computer's month not pulled yet")
        print("== xxxii (%s). a month kept while the salary refill's read is on its way" % mode)
        ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
        synced(pg, items); pg.evaluate(COMPACT6); pg.evaluate(STRIP6)
        pg.evaluate(EDIT7, emp7(11)); pg.evaluate("(n) => { window.__skip = n; }", skip)
        want = ["202607", "202608", "202609", "202610", "202611"]
        if how == "wiped":
            pg.evaluate(WIPE5); pg.evaluate(FORGET); pg.evaluate(OPEN6, True)
            pg.evaluate("() => { window.__arm = true; }")
            sync_starts(pg, items)
        else:
            want = want + ["202612"]
            pg.evaluate("""(k) => { const l = window.__rows.c1; const cur = l.filter((r) => r.key === 'salary' && r.item === '').pop(); const q = ++window.__sq;
              l.push({seq: q, key: 'salary', item: '', ord: null, data: cur.data.concat([k]), deleted: false, updated_at: new Date().toISOString(), updated_by: 'other-made-up'}); }""", emp7(12))
            pg.evaluate("() => { window.__arm = true; }")
            pg.evaluate("""async (k) => { S.books.salary = S.books.salary.concat([k]); await saveBooks(); await (Books.q.c1 || Promise.resolve());
              await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 4000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, 7000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, 7000)); }""", emp7(10))
        edits = pg.evaluate("() => window.__edits")
        sm = srv_months6(pg, items); bm = bk_months(pg); st = pg.evaluate(STORED7)
        ok(edits == 1 and sm == want, "xxxii (%s). the server keeps the month kept meanwhile (%s; kept during the read %s)" % (mode, sm, edits))
        ok(bm == want and st == want, "xxxii (%s). the books and this browser's copy the same (books %s, copy %s)" % (mode, bm, st))
        ctx.close()


# fix round 8 (xxxiii-xxxiv)
def held8():
    sal = [dict(emp7(m), id="sal:mu%02d-1" % m) for m in (5, 6, 7, 8, 9)]
    out = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)]
    return out + [row(107, "salary", "", [emp7(10)])]
HIDDEN8 = "() => { const m = new Map(); (window.__rows.c1 || []).forEach((r) => m.set(r.key + '|' + r.item, r)); return [...m.values()].filter((r) => r.key === 'salary' && r.item[0] === '#' && !r.deleted).map((r) => r.data.month).sort(); }"
ITR8 = {"2026|state": {"form": "ITR-3", "resident": "RES", "regime": "new", "pfAdmin": 1200, "accepted": {"chk-made-up-1": {"note": "Made-up note", "at": "2026-11-20", "by": "made.up@example.com"}},
        "versions": [{"n": 1, "at": "2026-11-21", "by": "made.up@example.com"}], "at": "2026-11-21T10:00:00Z", "by": "made.up@example.com"},
        "2026|ais-made-up": {"kind": "ais", "label": "AIS", "key": "ais", "name": "ais-made-up.json", "size": 10, "sha": "abc", "at": "2026-11-20", "by": "made.up@example.com", "data": {"x": 1}}}
PATCH8 = {"2026|state": {"esiCode": "MADEUP0001", "at": "2026-12-01T09:00:00Z", "by": "made.up@example.com"}}
def srv_itr8(pg, items):
    if items: return {x[1][1:]: x[2] for x in pg.evaluate(LIVE5, "c1") if x[0] == "itr" and x[1][:1] == "."}
    return (pg.evaluate("() => window.__blob.data") or {}).get("itr") or {}

def round8(br):
    for who in ("fresh", "one month"):
        print("== xxxiii (%s). salary rows an older build held back (May-Sep) under one list ([Oct]); the client opened, sync starts" % who)
        ctx, pg = page(br, {"salary": [] if who == "fresh" else [emp7(10)], "tab": "import"}); settle(pg, 300)
        if who == "fresh": pg.evaluate("async () => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', vouchers: [], meta: {from: '20260401', to: '20270331'}}); await (Books.q.c1 || Promise.resolve()); Cloud.on = on; }")
        pg.evaluate("(r) => { window.__rows = {c1: r}; window.__sq = 200; }", held8())
        pg.evaluate(FORGET); pg.evaluate(CLOUD, True); pg.evaluate(COMPACT6)
        pg.evaluate(RELOAD7, "f-made-up"); sync_starts(pg, True)
        pg.evaluate("async () => { TDS24Q.dedRows(); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 3000)); }")
        dels = [x for x in dels_of(pg) if x[0] == "salary"]
        hid = pg.evaluate(HIDDEN8); sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
        want = ["202605", "202606", "202607", "202608", "202609", "202610"]
        ok(not dels and [m for m in hid if m < "202610"] == want[:5], "xxxiii (%s). no salary row removed on the server (removed %s; rows there %s)" % (who, dels, hid))
        ok(sm == want, "xxxiii (%s). the server's salary holds May-Oct (%s)" % (who, sm))
        # (fix round 9) a copy not found wiped takes the server's list as it is, as before (only a copy found wiped gets the
        # held-back rows, and a month removed there is removed on the server: xxxvi)
        ok(bm == ["202610"], "xxxiii (%s). the books hold the server's list as it is (%s)" % (who, bm))
        ctx.close()

    for shape in ("itr", "salary and itr"):
        for items, late in ((True, True), (True, False), (False, True), (False, False)):
            mode = shape + ", " + ("live items" if items else "older blob path") + (", sync late" if late else ", sync on at opening")
            print("== xxxiv (%s). a copy wiped by an ITR save; the server holds the client's ITR state" % mode)
            ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
            pg.evaluate("async (it) => { S.books.itr = it; await saveBooks(); await (Books.q.c1 || Promise.resolve()); }", ITR8)
            synced(pg, items)
            if items: pg.evaluate(COMPACT6)
            wiped = {"cid": "c1", "itr": PATCH8}
            if shape != "itr": wiped["salary"] = [dict(KEPT, name="Made Up Emp 10", month="202610")]
            pg.evaluate("async (w) => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', w); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }", wiped)
            pg.evaluate(FORGET); pg.evaluate(OPEN6, late)
            sync_starts(pg, items)
            si = srv_itr8(pg, items); st = si.get("2026|state") or {}
            lost = [k for k in ("form", "resident", "regime", "pfAdmin", "accepted", "versions") if st.get(k) != ITR8["2026|state"][k]]
            ok(not lost and st.get("esiCode") == "MADEUP0001", "xxxiv (%s). the server's ITR state keeps its fields (lost %s) with the copy's own (esiCode %s)" % (mode, lost, st.get("esiCode")))
            ok("2026|ais-made-up" in si, "xxxiv (%s). the server's other ITR item stays (%s)" % (mode, sorted(si)))
            bi = (pg.evaluate("() => S.books.itr || {}") or {}).get("2026|state") or {}
            ok(bi.get("form") == "ITR-3" and bi.get("esiCode") == "MADEUP0001", "xxxiv (%s). the books hold both (%s)" % (mode, sorted(bi)))
            if shape != "itr":
                sm = srv_months6(pg, items)
                ok(sm == ["202607", "202608", "202609", "202610"], "xxxiv (%s). the server's salary keeps its months and the copy's (%s)" % (mode, sm))
            ctx.close()


    print("== xxxv (older blob path). a record from before salary rows had ids; a wiped copy's opening cut short by another client's, then a save and its opening")
    ctx, pg = page(br, {"tab": "import", "salary": SAL5}); settle(pg, 300)
    pg.evaluate(CLOUD, False)
    pg.evaluate("async () => { await BookSync.pull('c1'); await new Promise((r) => setTimeout(r, 2500)); }")
    pg.evaluate("""async () => { const strip = (l) => (l || []).map((r) => { const x = Object.assign({}, r); delete x.id; return x; });
      window.__blob.data.salary = strip(window.__blob.data.salary); const m = await IDBStore.get('booksync:c1'); m.base.salary = strip(m.base.salary); await IDBStore.write([['booksync:c1', m]]); }""")
    pg.evaluate(WIPE5)
    pg.evaluate("""async () => { window.__calls = []; S.books = null; Books.mem.clear(); BookItems.st = {}; BookSync.st = {}; BookSync.checked = {};
      S.coId = 'c3'; await openBooks('c3'); await new Promise((r) => setTimeout(r, 600));
      const real = BookSync.lacking; let rel; const gate = new Promise((ok) => { rel = ok; });
      BookSync.lacking = async function (cid, saved) { const r = await real.call(this, cid, saved); await gate; return r; };
      S.coId = 'c1'; const p1 = openBooks('c1'); await new Promise((r) => setTimeout(r, 300));
      S.coId = 'c3'; const p3 = openBooks('c3'); rel(); await p1; await p3; BookSync.lacking = real; await new Promise((r) => setTimeout(r, 300));
      const c1 = Object.assign({}, await Books.load('c1', true)); c1.meta = {from: '20260401', to: '20270331'}; await saveBooks({}, c1); await new Promise((r) => setTimeout(r, 500));
      S.coId = 'c1'; S.books = null; Books.mem.clear(); await openBooks('c1'); await new Promise((r) => setTimeout(r, 3000));
      await BookSync.tick(); await new Promise((r) => setTimeout(r, 3000)); }""")
    sm = srv_months6(pg, False); bm = bk_months(pg)
    ok(sm == ["202607", "202608", "202609", "202610"], "xxxv. the server keeps its months and gets the copy's own (%s)" % sm)
    ok(bm == sm, "xxxv. the books the same (%s)" % bm)
    ctx.close()

# fix round 9 (xxxvi-xxxix; made-up rows)
COMPACT9 = COMPACT6
HID9 = "() => { const m = new Map(); (window.__rows.c1 || []).forEach((r) => m.set(r.key + '|' + r.item, r)); return [...m.values()].filter((r) => r.key === 'salary' && r.item[0] === '#' && !r.deleted).map((r) => r.data.month + ':' + r.data.name).sort(); }"
def fresh9(pg): pg.evaluate("async () => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', vouchers: [], meta: {from: '20260401', to: '20270331'}}); await (Books.q.c1 || Promise.resolve()); Cloud.on = on; }")
def serve9(pg, rows, fresh):
    if fresh: fresh9(pg)
    pg.evaluate("(r) => { window.__rows = {c1: r}; window.__sq = 300; }", rows)
    pg.evaluate(FORGET); pg.evaluate(CLOUD, True); pg.evaluate(COMPACT9)
    pg.evaluate(RELOAD7, "f-made-up"); sync_starts(pg, True)
def sal_dels9(pg): return [x for x in dels_of(pg) if x[0] == "salary"]
# the copy found wiped (BookSync.distrust): synced with the server's rows, then the copy saved as the old bug left it
WIPED9 = """async (rows) => { window.__rows = {c1: rows}; window.__sq = 300; await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 300));
  const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', salary: [Object.assign({}, %s, {name: 'Made Up Emp 10', month: '202610'})]}); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }""" % json.dumps(KEPT)
def emp9(name, m, eid=None):
    r = dict(KEPT, name=name, month="2026%02d" % m)
    if eid: r["id"] = eid
    return r

def round9(br):
    # xxxvi (findings 1, 6): a held-back row of another employee in a month the copy (or the server's one list) also holds
    for who in ("fresh", "one month", "wiped"):
        print("== xxxvi (%s). held-back rows May-Sep of Emp A and Oct of Emp B under one list [Oct, Emp A]" % who)
        sal = [dict(emp7(m), id="sal:mu%02d-1" % m) for m in (5, 6, 7, 8, 9)] + [emp9("Made Up Emp B", 10, "sal:mub10-1")]
        rows = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)] + [row(120, "salary", "", [emp7(10)])]
        ctx, pg = page(br, {"salary": [] if who == "fresh" else [emp7(10)], "tab": "import"}); settle(pg, 300)
        if who == "wiped":
            pg.evaluate(CLOUD, True); pg.evaluate("() => { Cloud.st.firm = ''; }"); pg.evaluate(WIPED9, rows); pg.evaluate(FORGET); pg.evaluate(COMPACT9)
            pg.evaluate(RELOAD7, "f-made-up"); sync_starts(pg, True)
        else: serve9(pg, rows, who == "fresh")
        pg.evaluate("async () => { TDS24Q.dedRows(); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 3000)); }")
        dels = sal_dels9(pg); hid = pg.evaluate(HID9); bm = pg.evaluate(BKM7)
        ok(not dels, "xxxvi (%s). no salary row removed on the server (removed %s)" % (who, dels))
        ok("202610:Made Up Emp B" in hid and len([h for h in hid if h < "202610"]) == 5, "xxxvi (%s). the server keeps Emp B's Oct row and May-Sep (%s)" % (who, hid))
        if who == "wiped":
            sm = pg.evaluate(SRV7)
            # (fix round 10) the copy's list went up as rows (as on base, the server then shows the rows its list hid); the
            # books hold what the server shows, and a month the person removes there is removed on the server
            ok(bm == sm and [m for m in sm if m < "202610"] == ["202605", "202606", "202607", "202608", "202609"], "xxxvi (wiped). the books hold what the server shows (books %s, server %s)" % (bm, sm))
            pg.evaluate("async () => { const b = S.books, was = b.salary; b.salary = b.salary.filter((r) => r.month !== '202606'); BookSync.dropMonths(b, was); window.__calls = []; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 3000)); }")
            sm = pg.evaluate(SRV7); hid = pg.evaluate(HID9)
            ok("202606" not in sm and not [h for h in hid if h.startswith("202606")] and "202610:Made Up Emp B" in hid, "xxxvi (wiped). a month the person removes (Jun) is removed on the server, Emp B's Oct row stays (%s; rows %s)" % (sm, hid))
        else:
            ok("202610" in bm and not [m for m in bm if m < "202610"], "xxxvi (%s). a copy not found wiped takes the server's list as it is (%s)" % (who, bm))
        ctx.close()
    print("== xxxvi (two employees a month). rows of T01 and T02 May-Oct held back under one list holding a third person's Oct row")
    sal = [dict(emp9("Made Up Emp %s" % e, m, "sal:mu%02d-%s" % (m, e)), code=e) for m in (5, 6, 7, 8, 9, 10) for e in ("T01", "T02")]
    rows = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)] + [row(130, "salary", "", [dict(emp9("Made Up Late Joiner", 10), code="Z9")])]
    ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
    serve9(pg, rows, True)
    dels = sal_dels9(pg); hid = pg.evaluate(HID9)
    ok(not dels and len([h for h in hid if h.startswith("202610")]) == 2 and len(hid) == 12, "xxxvi (two employees a month). nothing removed, the server keeps all 12 rows (removed %s; Oct rows %s)" % (dels, [h for h in hid if h.startswith("202610")]))
    # the person then replaces Oct (as Payroll's Replace them does) on a copy whose Oct row has an id: only that row goes
    pg.evaluate("""async (n) => { TDS24Q.dedRows(); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500));
      const b = S.books, was = b.salary; b.salary = b.salary.filter((r) => r.month !== '202610').concat([n]); BookSync.dropMonths(b, was); window.__calls = [];
      await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); TDS24Q.dedRows(); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }""", dict(emp9("Made Up New Oct", 10), code="N1"))
    dels = sal_dels9(pg); hid = pg.evaluate(HID9); bm = pg.evaluate("() => S.books.salary.map((x) => x.month + ':' + x.name).sort()")
    ok(len([h for h in hid if h.startswith("202610:Made Up Emp T0")]) == 2 and not [d for d in dels if "-T0" in d[1]], "xxxvi (two employees a month). Oct replaced here: the held-back T01/T02 Oct rows stay (removed %s; rows %s)" % (dels, hid))
    ok("202610:Made Up New Oct" in bm and "202610:Made Up Late Joiner" not in bm, "xxxvi (two employees a month). the books hold the new Oct row only (%s)" % bm)
    ctx.close()

    # (next-fix-pay-stale, the review of 087802817: P1-P3) nothing on the server is removed by itself: Oct replaced here (as
    # Payroll's Keep) while another computer's Oct row is on the server and not yet taken here; days later another
    # computer's Sep row, and an unrelated edit here. Only the row this copy replaced goes; no month-wide mark exists
    print("== xxxvi (no removal by itself). P1-P3: another computer's rows survive Keep and an unrelated edit")
    sal = [dict(emp9("Made Up Emp %s" % e, m, "sal:mu%02d-%s" % (m, e)), code=e) for m in (9, 10) for e in ("T01", "T02")]
    rows = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)]
    ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
    serve9(pg, rows, True)
    pg.evaluate("async () => { TDS24Q.dedRows(); await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }")
    ok(pg.evaluate("() => typeof BookSync.keptWhole") == "undefined", "P2. no month-wide removal mark exists (BookSync.keptWhole gone)")
    pg.evaluate("""async (n) => { const b = S.books, was = b.salary; b.salary = b.salary.filter((r) => r.month !== '202610').concat([n]); BookSync.dropMonths(b, was);
      window.__rows.c1.push({seq: ++window.__sq, key: 'salary', item: '#sal:b-new-oct', ord: 9, data: Object.assign({}, n, {id: 'sal:b-new-oct', name: 'Made Up B Typed Oct', code: 'B9'}), deleted: false, updated_at: new Date().toISOString(), updated_by: 'other-b'});
      window.__calls = []; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }""", dict(emp9("Made Up New Oct", 10, "sal:new-oct"), code="N1"))
    dels = sal_dels9(pg); hid = pg.evaluate(HID9)
    ok("202610:Made Up B Typed Oct" in hid and not [d for d in dels if "b-new-oct" in d[1]], "P1. another computer's Oct row not yet taken here survives Keep (removed %s)" % dels)
    pg.evaluate("""async () => { const n = window.__rows.c1.find((r) => r.item === '#sal:mu09-T01').data;
      window.__rows.c1.push({seq: ++window.__sq, key: 'salary', item: '#sal:b-sep', ord: 10, data: Object.assign({}, n, {id: 'sal:b-sep', name: 'Made Up B Sep Arrears', code: 'B8'}), deleted: false, updated_at: new Date().toISOString(), updated_by: 'other-b'});
      S.books.pans = Object.assign({}, S.books.pans, {'Made Up Other': 'AAAPZ9999Z'}); const st = BookItems.st.c1; if (st) st.clean = null;
      window.__calls = []; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }""")
    dels = sal_dels9(pg); hid = pg.evaluate(HID9)
    ok("202609:Made Up B Sep Arrears" in hid and not dels, "P3. a later row from another computer survives an unrelated edit here (removed %s)" % dels)
    ctx.close()

    # xxxvii (finding 2): a month taken out under one list (elsewhere) stays out for a copy not found wiped
    print("== xxxvii. held-back rows May-Sep, then one list [May, Jun, Aug, Sep, Oct] (Jul taken out elsewhere); a healthy browser opens the client")
    sal = [dict(emp7(m), id="sal:mu%02d-1" % m) for m in (5, 6, 7, 8, 9)]
    rows = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)]
    rows += [row(107, "salary", "", [emp7(m) for m in (5, 6, 7, 8, 9, 10)]), row(108, "salary", "", [emp7(m) for m in (5, 6, 8, 9, 10)])]
    ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
    serve9(pg, rows, True)
    at_open = [(x["k"], x["i"], bool(x.get("del"))) for x in pg.evaluate(SENT) if x["k"] == "salary"]
    pg.evaluate("async () => { window.__calls = []; const r = S.books.salary.find((x) => x.month === '202610'); r.net = 9999; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }")
    sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
    ok(not at_open, "xxxvii. nothing of the salary sent at opening (%s)" % at_open)
    ok(sm == ["202605", "202606", "202608", "202609", "202610"] and bm == sm, "xxxvii. Jul stays out of the server and the books after an Oct edit (server %s, books %s)" % (sm, bm))
    ctx.close()

    # xxxviii (finding 4): a removal held back for being most of the part, sent with new rows, then a later pass
    print("== xxxviii. Apr-Jul removed in one save with 15 rows added (the removal held back), then later passes")
    def r9(e, m): return dict(KEPT, name="Made Up Emp %s" % e, month=("2026%02d" % m) if m > 3 else ("2027%02d" % m), id="sal:mu%s%02d" % (e, m))
    LIVEM = "() => { const m = new Map(); (window.__rows.c1 || []).forEach((r) => m.set(r.key + '|' + r.item, r)); return [...new Set([...m.values()].filter((r) => !r.deleted && r.key === 'salary' && r.item[0] === '#').map((r) => r.data.month))].sort(); }"
    ctx, pg = page(br, {"salary": [r9("A", m) for m in (4, 5, 6, 7, 8, 9)], "tab": "import"}); settle(pg, 300)
    synced(pg, True); pg.evaluate("async () => { await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 1500)); }")
    before = pg.evaluate(LIVEM)
    add9 = [r9(e, m) for e in "BC" for m in (8, 9, 10, 11, 12, 1, 2)] + [r9("A", 10)]
    pg.evaluate("""async (add) => { const b = S.books, was = b.salary; b.salary = b.salary.filter((x) => !['202604','202605','202606','202607'].includes(x.month)).concat(add);
      BookSync.dropMonths(b, was); window.__calls = []; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }""", add9)
    for _ in range(2): pg.evaluate("async () => { await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); }")
    sm = pg.evaluate(LIVEM); bm = sorted(set(bk_months(pg)))
    gone = ["202604", "202605", "202606", "202607"]
    ok(before[:4] == gone and not [m for m in gone if m in sm], "xxxviii. the months removed are removed on the server (before %s, after %s)" % (before, sm))
    ok(not [m for m in gone if m in bm] and "202608" in bm, "xxxviii. and stay out of the books (%s)" % bm)
    ctx.close()

    # xxxix (findings 3, 5): a copy wiped by an ITR accept() or addVersion()
    ACC = {"2026|state": {"accepted": {"chk-made-up-2": {"note": "Second made-up note", "at": "2026-12-01", "by": "made.up@example.com"}}, "at": "2026-12-01T09:00:00Z", "by": "made.up@example.com"}}
    VER = {"2026|state": {"versions": [{"n": 9, "at": "2026-12-01", "by": "made.up@example.com"}], "at": "2026-12-01T09:00:00Z", "by": "made.up@example.com"}}
    for kind, patch in (("accept", ACC), ("version", VER)):
        for items, late in ((True, True), (True, False), (False, True), (False, False)):
            mode = kind + ", " + ("live items" if items else "older blob path") + (", sync late" if late else ", sync on at opening")
            print("== xxxix (%s). a copy wiped by an ITR %s; the server holds the client's ITR state" % (mode, kind))
            ctx, pg = page(br, {"salary": SAL5, "tab": "import"}); settle(pg, 300)
            pg.evaluate("async (it) => { S.books.itr = it; await saveBooks(); await (Books.q.c1 || Promise.resolve()); }", ITR8)
            synced(pg, items)
            if items: pg.evaluate(COMPACT6)
            pg.evaluate("async (w) => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', w); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }", {"cid": "c1", "itr": patch})
            pg.evaluate(FORGET); pg.evaluate(OPEN6, late)
            sync_starts(pg, items)
            st = (srv_itr8(pg, items).get("2026|state") or {}); bi = (pg.evaluate("() => S.books.itr || {}") or {}).get("2026|state") or {}
            if kind == "accept":
                a, b = sorted((st.get("accepted") or {}).keys()), sorted((bi.get("accepted") or {}).keys())
                ok(a == ["chk-made-up-1", "chk-made-up-2"] and b == a, "xxxix (%s). the server's accepted note stays with the copy's new one (server %s, books %s)" % (mode, a, b))
            else:
                a, b = sorted(v.get("n") for v in (st.get("versions") or [])), sorted(v.get("n") for v in (bi.get("versions") or []))
                ok(a == [1, 9] and b == a, "xxxix (%s). the server's version stays with the copy's new one (server %s, books %s)" % (mode, a, b))
            ok(st.get("form") == "ITR-3" and st.get("regime") == "new", "xxxix (%s). the server's other fields stay (%s)" % (mode, sorted(st)))
            ctx.close()

# fix round 10 (xl-xli; made-up rows): a month taken out elsewhere never comes back, on a copy found wiped or a browser
# with no copy of the client at all (a new computer, site data cleared)
NOCOPY10 = """async () => { const on = Cloud.on; Cloud.on = () => false; await (Books.q.c1 || Promise.resolve()); S.books = null; Books.mem.clear();
  await IDBStore.write(Books.K('c1').map((k) => [k, null]).concat([['bookitems:c1', null], ['booksync:c1', null], ['salgone:c1', null]])); Cloud.on = on; }"""
def jul10():
    sal = [dict(emp7(m), id="sal:mu%02d-1" % m) for m in (5, 6, 7, 8, 9)]
    return [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)] + [row(107, "salary", "", [emp7(m) for m in (5, 6, 7, 8, 9, 10)])]
def edit10(pg): pg.evaluate("async () => { window.__calls = []; const r = S.books.salary.find((x) => x.month === '202610'); r.net = 9999; await saveBooks(); await (Books.q.c1 || Promise.resolve()); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2500)); await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2000)); }")

def round10(br):
    # xl (wipe finding 1): synced, Jul taken out elsewhere, then this copy wiped (by an ITR save or by the salary bug)
    for shape in ("itr", "salary"):
        for late in (False, True):
            mode = shape + (", sync late" if late else ", sync on at opening")
            print("== xl (%s). a copy found wiped after Jul was taken out elsewhere under one list" % mode)
            ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
            pg.evaluate(CLOUD, True); pg.evaluate("() => { Cloud.st.firm = 'f-made-up'; }")
            pg.evaluate("async (rows) => { window.__rows = {c1: rows}; window.__sq = 300; await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 500)); }", jul10() + [row(109, "itr", "", {"$t": "obj"}), row(110, "itr", ".2026|state", ITR8["2026|state"])])
            pg.evaluate(COMPACT6)
            pg.evaluate("(r) => { window.__rows.c1.push(r); }", row(150, "salary", "", [emp7(m) for m in (5, 6, 8, 9, 10)]))
            pg.evaluate("async (w) => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', w); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }",
                        {"cid": "c1", "salary": [emp7(10)]} if shape == "salary" else {"cid": "c1", "itr": {"2026|state": {"accepted": {"chk-made-up-2": {"note": "Made-up note 2", "at": "2026-12-01", "by": "made.up@example.com"}}, "at": "2026-12-01T09:00:00Z", "by": "made.up@example.com"}}})
            pg.evaluate(FORGET); pg.evaluate(RELOAD7, "" if late else "f-made-up"); sync_starts(pg, True)
            pg.evaluate("async () => { await BookItems.push('c1'); await new Promise((r) => setTimeout(r, 2000)); }")
            sent = pg.evaluate(SENT); sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
            ok(sm == ["202605", "202606", "202608", "202609", "202610"] and bm == sm, "xl (%s). opened: Jul stays out of the server and the books (server %s, books %s)" % (mode, sm, bm))
            pg.evaluate(FORGET); pg.evaluate(RELOAD7, "f-made-up"); sync_starts(pg, True)
            sent += pg.evaluate(SENT); edit10(pg); sent += pg.evaluate(SENT)
            sal = [x for x in sent if x["k"] == "salary"]
            jul = [x["i"] for x in sal if not x.get("del") and ((x["i"] == "" and isinstance(x.get("d"), list) and [r for r in x["d"] if r.get("month") == "202607"]) or (x["i"][:1] == "#" and isinstance(x.get("d"), dict) and x["d"].get("month") == "202607"))]
            bm = pg.evaluate(BKM7)
            ok(not jul and "202607" not in bm, "xl (%s). after a reload and an Oct edit nothing sent holds Jul and the books lack it (Jul sent in %s; books %s)" % (mode, jul, bm))
            ok(not [x for x in sal if x.get("del")] and len([h for h in pg.evaluate(HID9) if h < "202610"]) >= 5, "xl (%s). no salary row removed on the server" % mode)
            ctx.close()

    # xli (sync finding 2, regression finding 5): a browser with no copy of the client opens it
    print("== xli (Jul). no copy here; held-back rows May-Sep, then one list [May, Jun, Aug, Sep, Oct] (Jul taken out elsewhere)")
    ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
    pg.evaluate(NOCOPY10)
    serve9(pg, jul10() + [row(108, "salary", "", [emp7(m) for m in (5, 6, 8, 9, 10)])], False)
    at_open = [(x["k"], x["i"], bool(x.get("del"))) for x in pg.evaluate(SENT) if x["k"] == "salary"]
    edit10(pg)
    sm = pg.evaluate(SRV7); bm = pg.evaluate(BKM7)
    ok(not at_open, "xli (Jul). nothing of the salary sent at opening (%s)" % at_open)
    ok(sm == ["202605", "202606", "202608", "202609", "202610"] and bm == sm, "xli (Jul). Jul stays out of the server and the books after an Oct edit (server %s, books %s)" % (sm, bm))
    ctx.close()
    print("== xli (held). no copy here; held-back rows May-Sep of Emp A and Oct of Emp B under one list [Oct, Emp A]")
    sal = [dict(emp7(m), id="sal:mu%02d-1" % m) for m in (5, 6, 7, 8, 9)] + [emp9("Made Up Emp B", 10, "sal:mub10-1")]
    rows = [row(101, "salary", "", {"$t": "arr"})] + [row(102 + n, "salary", "#" + x["id"], x, n) for n, x in enumerate(sal)] + [row(120, "salary", "", [emp7(10)])]
    ctx, pg = page(br, {"salary": [], "tab": "import"}); settle(pg, 300)
    pg.evaluate(NOCOPY10)
    serve9(pg, rows, False)
    at_open = [(x["k"], x["i"], bool(x.get("del"))) for x in pg.evaluate(SENT) if x["k"] == "salary"]
    edit10(pg)
    hid = pg.evaluate(HID9); bm = pg.evaluate(BKM7)
    ok(not at_open and not sal_dels9(pg), "xli (held). nothing of the salary sent at opening, nothing removed (%s)" % at_open)
    ok(bm == ["202610"] and len(hid) == 6, "xli (held). the books hold the server's list as it is and the server keeps every row (books %s, rows %s)" % (bm, hid))
    ctx.close()

with sync_playwright() as p:
    br = p.chromium.launch()
    try:
        if ONLY == "r5": round5(br); raise _Only()
        if ONLY == "r6": round6(br); raise _Only()
        if ONLY == "r7": round7(br); raise _Only()
        if ONLY == "r8": round8(br); raise _Only()
        if ONLY == "r9": round9(br); raise _Only()
        if ONLY == "r10": round10(br); raise _Only()
        print("== i. Payroll: Keep with the books while the books open")
        ctx, pg = page(br, {})
        pg.wait_for_selector("[data-payroll]", timeout=15000)
        upload(pg)
        s0 = pg.evaluate(RAW, "c1"); p0 = pg.evaluate(PARTS, "c1")
        ok(p0["n"] == 5 and "Rent" in p0["parts"].get("map", ""), "i. the store holds the client's books (5 entries, 2 ledgers)")
        pg.evaluate(HOLD)
        ok(pg.evaluate(REOPEN, "c1"), "i. the books are the bare placeholder while the store is read")
        settle(pg, 300)
        keep = pg.locator("[data-keep]")
        ok(keep.count() == 1 and keep.is_disabled(), "i. Keep with the books is disabled while the books open")
        ok(LINE in opening_line(pg, "[data-step=read] [data-opening]"), "i. 'Opening <client>'s books…' beside it (%r)" % opening_line(pg, "[data-step=read] [data-opening]"))
        pg.screenshot(path=os.path.join(OUT, "01-payroll-opening.png"))
        if keep.count() and not keep.is_disabled(): keep.click(); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "i. nothing written: the stored books byte-identical")
        print("== v. once the books are open: Keep with the books saves; every other part byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "v. the books opened")
        settle(pg, 300)
        ok(pg.locator("[data-keep]").count() == 1 and not pg.locator("[data-keep]").is_disabled() and not pg.locator("[data-opening]").count(), "v. Keep with the books back, no opening line")
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 800)
        p1 = pg.evaluate(PARTS, "c1")
        same = p1["e"] == p0["e"] and all(p1["parts"].get(k) == p0["parts"].get(k) for k in set(p0["parts"]) | set(p1["parts"]) if k != "salary")
        ok(same, "v. every other part of the books byte-identical (entries %d)" % p1["n"])
        ok("Made Up Person One" in p1["parts"].get("salary", "") and "Made Up Person Two" in p1["parts"].get("salary", ""), "v. the salaries saved")
        ctx.close()

        print("== i (b). Replace them while the books open")
        ctx, pg = page(br, {"salary": [KEPT]})
        pg.wait_for_selector("[data-payroll]", timeout=15000)
        upload(pg)
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 500)
        ok(pg.locator("[data-keep-sure]").count() == 1, "i. the month has salaries kept: Replace them is asked")
        s0 = pg.evaluate(RAW, "c1")
        pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); settle(pg, 300)
        rep = pg.locator("[data-keep-sure]")
        # (the placeholder holds no salaries, so the question is not shown; held open from this browser's copy, it is, disabled: below)
        ok(rep.count() == 0, "i. Replace them is not there to press while the books open (the placeholder holds no salaries)")
        ok(pg.locator("[data-keep]").count() == 1 and pg.locator("[data-keep]").is_disabled() and LINE in opening_line(pg, "[data-step=read] [data-opening]"), "i. nor Keep with the books (disabled), 'Opening <client>'s books…' beside it")
        if rep.count() and not rep.is_disabled(): rep.click(); settle(pg, 600)
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "i. nothing written by Replace: the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "i. the books opened")
        # the books opened from this browser's copy and still loading (cached): Replace them shown, disabled, said
        pg.evaluate("() => { window.__realUsage = window.usageSoon; window.__urel = null; window.usageSoon = (b) => new Promise((ok) => { window.__urel = () => ok(window.__realUsage(b)); }); }")
        pg.evaluate(REOPEN, "c1"); pg.wait_for_function("() => S.books && S.books.cid === 'c1' && S.books.cached && S.books.loading", timeout=10000); pg.evaluate("() => render()"); settle(pg, 300)
        rep = pg.locator("[data-keep-sure]")
        ok(rep.count() == 1 and rep.is_disabled() and LINE in opening_line(pg, "[data-replace-warn] [data-opening]"), "i. books still loading from this browser's copy: Replace them disabled, 'Opening <client>'s books…' beside it")
        pg.evaluate("() => { window.__urel && window.__urel(); window.usageSoon = window.__realUsage; }"); settle(pg, 600)
        ok(pg.locator("[data-keep-sure]").count() == 1 and not pg.locator("[data-keep-sure]").is_disabled(), "i. once open: Replace them can be pressed")
        ctx.close()

        print("== ii. ITR while the books open")
        ctx, pg = page(br, {"tab": "itr"})
        pg.wait_for_selector("[data-itr-form]", timeout=20000); settle(pg, 400)
        s0 = pg.evaluate(RAW, "c1")
        pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); settle(pg, 300)
        sel = pg.locator("[data-itr-form]")
        ok(sel.count() == 1 and sel.is_disabled(), "ii. the ITR's controls are disabled while the books open")
        ok(LINE in opening_line(pg, "[data-itr-opening]"), "ii. 'Opening <client>'s books…' on the ITR (%r)" % opening_line(pg, "[data-itr-opening]"))
        pg.screenshot(path=os.path.join(OUT, "02-itr-opening.png"))
        if sel.count() and not sel.is_disabled(): sel.select_option("ITR-3"); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "ii. nothing written: the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "ii. the books opened")
        settle(pg, 300)
        ok(pg.locator("[data-itr-form]").count() == 1 and not pg.locator("[data-itr-form]").is_disabled() and not pg.locator("[data-itr-opening]").count(), "ii. once open: the ITR's controls back")
        p0 = pg.evaluate(PARTS, "c1")
        pg.locator("[data-itr-form]").select_option("ITR-3"); settle(pg, 700)
        p1 = pg.evaluate(PARTS, "c1")
        ok("ITR-3" in p1["parts"].get("itr", "") and p1["e"] == p0["e"] and all(p1["parts"].get(k) == p0["parts"].get(k) for k in set(p0["parts"]) | set(p1["parts"]) if k != "itr"), "ii. once open: the form chosen is saved, every other part byte-identical")
        ctx.close()

        print("== iii. saveBooks() on the placeholder")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate("() => { window.__toasts = []; }")
        pg.evaluate(HOLD); ok(pg.evaluate(REOPEN, "c1"), "iii. the bare placeholder")
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Only This', month: '202610'}]; return await saveBooks(); }")
        ok(bool(r) and r.get("ok") is False and r.get("why") == "The books are still opening. Try again in a moment.", "iii. saveBooks refuses: %s" % r)
        ok("The books are still opening. Try again in a moment." in toasts(pg), "iii. the plain words shown (%s)" % toasts(pg)[-2:])
        ok(pg.evaluate(RAW, "c1") == s0, "iii. the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "iii. the books opened")
        ok(pg.evaluate("() => (S.books.salary || []).length") == 0 and pg.evaluate("() => (S.books.vouchers || []).length") == 5, "iii. the refused save left nothing behind; the books opened whole")
        ctx.close()
        print("== iv. a live item arriving while the books open")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1")
        # iv. a change from the server arriving while the books open (a live item, the 45-second round, the prefetch)
        pg.evaluate("""async () => { await BookItems.queue('c1', () => BookItems.take('c1', [{key: 'challans', item: '#chLive1', ord: 1, data: {id: 'chLive1', section: '194J', amt: 777, date: '20261009'}, seq: 5, updated_at: new Date().toISOString(), updated_by: 'someone-else'}], {first: false, cursor: false})); }""")
        settle(pg, 300)
        ok(pg.evaluate(RAW, "c1") == s0, "iv. the item arriving while the books open: the store not written (not wiped)")
        ok("The books are still opening. Try again in a moment." not in toasts(pg), "iv. a change from the server says nothing about the opening")
        ok(pg.evaluate(RELEASE, "c1"), "iv. the books opened")
        settle(pg, 800)
        # (check round 1) not taken while the books open, nor recorded as received: the opening's own pull fetches it again
        # into the books opened (viii, with the cloud); the books opened whole
        got = pg.evaluate("async () => { const m = await IDBStore.get('bookitems:c1'); return {n: (S.books.vouchers || []).length, old: (S.books.challans || []).some((c) => c.id === 'chMU0'), map: Object.keys(S.books.map || {}).length, seq: (m && m.seq) || 0, base: !!(m && m.base && m.base['challans\\u0001#chLive1'])}; }")
        ok(got["old"] and got["n"] == 5 and got["map"] >= 2 and got["seq"] < 5 and not got["base"], "iv. the books opened whole; the item not recorded as received (fetched again by the opening's pull) (%s)" % got)
        pl = pg.evaluate(PARTS, "c1")
        ok("chMU0" in pl["parts"].get("challans", "") and pl["n"] == 5 and "Rent" in pl["parts"].get("map", ""), "iv. the store whole (entries %d)" % pl["n"])
        ctx.close()
        print("== vii. no sync push of the books while they open")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1")
        # vii. a push while the books open: nothing sent, tried again
        r7 = pg.evaluate("""async () => { const c = {rpc: 0, api: 0, sch: 0, isch: 0}; const keep = {on: BookSync.on, loadBase: BookSync.loadBase, rpc: BookSync.rpc, api: Cloud.api, sch: BookSync.schedule, isch: BookItems.schedule};
          BookSync.on = () => true; BookSync.loadBase = async (cid) => { const s = BookSync.of(cid); s.rev = 0; s.base = null; return s; };
          BookSync.rpc = async () => { c.rpc++; return {ok: true, rev: 1}; }; Cloud.api = async () => { c.api++; return {ok: true, items: []}; };
          BookSync.schedule = () => { c.sch++; }; BookItems.schedule = () => { c.isch++; };
          const race = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 1500))]);
          await race(BookSync.push('c1')); BookSync.on = keep.on; await race(BookItems.pushNow('c1'));
          await new Promise((r) => setTimeout(r, 2600));
          Object.assign(BookSync, {loadBase: keep.loadBase, rpc: keep.rpc, schedule: keep.sch}); Cloud.api = keep.api; BookItems.schedule = keep.isch; return c; }""")
        ok(r7["rpc"] == 0 and r7["api"] == 0, "vii. nothing sent while the books open (blob %d, items %d)" % (r7["rpc"], r7["api"]))
        ok(r7["sch"] >= 1 and r7["isch"] >= 1, "vii. both tried again later (%s)" % r7)
        ok(pg.evaluate(RAW, "c1") == s0, "vii. the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "vii. the books opened")
        ctx.close()

        print("== vi. books opened from this browser's copy (cached), and a client with no copy here, save while opening")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate("() => { window.__realUsage = window.usageSoon; window.__urel = null; window.usageSoon = (b) => new Promise((ok) => { window.__urel = () => ok(window.__realUsage(b)); }); }")
        pg.evaluate(REOPEN, "c1")
        pg.wait_for_function("() => S.books && S.books.cid === 'c1' && S.books.cached && S.books.loading", timeout=10000)
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Cached Save Person', month: '202610'}]; return await saveBooks(); }")
        pb = pg.evaluate(PARTS, "c1")
        ok(not (r and r.get("ok") is False) and "Cached Save Person" in pb["parts"].get("salary", "") and pb["n"] == 5 and "Rent" in pb["parts"].get("map", ""), "vi (b). the cached copy saves while opening (entries %d)" % pb["n"])
        pg.evaluate("async () => { window.__urel && window.__urel(); }"); settle(pg, 600)
        ok(pg.evaluate("async () => (await IDBStore.gets(Books.K('c3'))).every((x) => !x)"), "vi (c). c3 has no copy in this browser")
        pg.evaluate("() => { S.coId = 'c3'; }"); pg.evaluate(REOPEN, "c3")
        pg.wait_for_function("() => S.books && S.books.cid === 'c3' && S.books.loading && Array.isArray(S.books.vouchers)", timeout=10000)
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Empty Shell Person', month: '202610'}]; return await saveBooks(); }")
        pc = pg.evaluate(PARTS, "c3")
        ok(not (r and r.get("ok") is False) and "Empty Shell Person" in pc["parts"].get("salary", ""), "vi (c). the empty shell of a client with no copy here saves while opening")
        pg.evaluate("async () => { window.__urel && window.__urel(); window.usageSoon = window.__realUsage; }"); settle(pg, 400)
        ctx.close()

        for mode in ("cached", "shell"):
            print("== viii (%s). a live item taken while the books open is never sent as removed" % mode)
            ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
            pg.evaluate(CLOUD, True)
            pg.evaluate("async () => { delete BookItems.st.c1; await BookItems.push('c1'); }")      # first sync: the server holds every item
            if mode == "shell":       # a browser with no copy of the client and no sync record (the server holds the items)
                pg.evaluate("async () => { await IDBStore.write(Books.K('c1').map((k) => [k, null]).concat([['bookitems:c1', null]])); delete BookItems.st.c1; Books.mem.clear(); Books.vk = {}; }")
            live = row(500, "challans", "#chLive1", {"id": "chLive1", "section": "194J", "amt": 777, "date": "20261009"}, 9)
            pg.evaluate("(r) => { window.__rows.c1.push(r); }", live)
            pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); pg.evaluate("() => { window.__calls = []; }")
            pg.evaluate(TAKE, ["c1", [live]])
            ok(pg.evaluate(RELEASE, "c1"), "viii (%s). the books opened" % mode)
            pg.wait_for_timeout(4500)
            dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
            ok(not dels, "viii (%s). nothing sent as removed (%s)" % (mode, dels))
            got = pg.evaluate("() => ({live: (S.books.challans || []).some((c) => c.id === 'chLive1'), old: (S.books.challans || []).some((c) => c.id === 'chMU0'), map: Object.keys(S.books.map || {}).length, n: (S.books.vouchers || []).length})")
            ok(got["live"] and got["old"] and got["map"] >= 2 and (mode == "shell" or got["n"] == 5), "viii (%s). the live item in the books once open, nothing else lost (%s)" % (mode, got))
            ok("chLive1" in pg.evaluate(PARTS, "c1")["parts"].get("challans", ""), "viii (%s). and in the store" % mode)
            ctx.close()

        print("== ix. items taken while the books open, then the store read fails; reopened")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        pg.evaluate("async () => { delete BookItems.st.c1; await BookItems.push('c1'); }")
        new1 = row(500, "challans", "#chLive1", {"id": "chLive1", "section": "194J", "amt": 777, "date": "20261009"}, 9)
        chg = row(501, "challans", "#chMU0", {"id": "chMU0", "section": "194C", "amt": 999, "date": "20261007"}, 0)
        pg.evaluate("(r) => { window.__rows.c1.push(...r); }", [new1, chg])
        pg.evaluate(HOLDF); pg.evaluate(REOPEN, "c1"); pg.evaluate("() => { window.__calls = []; }")
        pg.evaluate(TAKE, ["c1", [new1, chg]])
        pg.evaluate("() => window.__relf()")
        pg.wait_for_function("() => S.books && S.books.openFailed", timeout=10000); settle(pg, 400)
        ok(pg.locator("text=could not be opened").count() >= 1, "ix. the page says the books could not be opened")
        n0 = pg.evaluate("""async () => { let n = 0; const rp = BookItems.pushNow; BookItems.pushNow = function (c) { n++; return rp.call(BookItems, c); };
          BookItems.schedule('c1'); await new Promise((r) => setTimeout(r, 5000)); BookItems.pushNow = rp; return n; }""")
        ok(n0 <= 1, "ix. no push tried again and again while the books never opened (%d in 5 s)" % n0)
        # reopened (as after Reload FinCom: what this browser kept of the sync read again)
        pg.evaluate("async () => { delete BookItems.st.c1; BookSync.st = {}; S.books = null; Books.mem.clear(); await openBooks('c1'); }")
        pg.wait_for_timeout(4500)
        sent = pg.evaluate(SENT)
        dels = [(x["k"], x["i"]) for x in sent if x.get("del")]
        back = [x for x in sent if x.get("i") == "#chMU0" and (x.get("d") or {}).get("amt") == 500]
        ok(not dels and not back, "ix. reopened: nothing sent as removed or reverted (removed %s, reverted %d)" % (dels, len(back)))
        got = pg.evaluate("() => ({live: (S.books.challans || []).some((c) => c.id === 'chLive1'), amt: ((S.books.challans || []).find((c) => c.id === 'chMU0') || {}).amt, n: (S.books.vouchers || []).length})")
        ok(got["live"] and got["amt"] == 999 and got["n"] == 5, "ix. both items in the books reopened (%s)" % got)
        ctx.close()

        print("== x. a client with no copy here, prefetched while it is opened")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        rows = [row(1, "challans", "", {"$t": "arr"}), row(2, "challans", "#chA", {"id": "chA", "section": "194C", "amt": 100, "date": "20261001"}, 0),
                row(3, "challans", "#chB", {"id": "chB", "section": "194J", "amt": 200, "date": "20261002"}, 1),
                row(4, "pans", "", {"$t": "obj"}), row(5, "pans", ".Made Up Vendor", "AAAPZ1234Z")]
        pg.evaluate("(r) => { window.__rows.c3 = r; window.__calls = []; }", rows)
        r = pg.evaluate("""async () => { Books.mem.clear(); S.books = null; S.coId = 'c3';
          // Prefetch.items' read and take (nothing here yet), rushed by the opening (Prefetch is loaded with the first opening:
          // its rush as src/js/98 has it, if not loaded yet)
          const P = (typeof Prefetch === 'object' && Prefetch) || (window.Prefetch = {cur: '', curP: null, rush(cid) { return this.cur === cid && this.curP ? this.curP : Promise.resolve(); }});
          P.cur = 'c3'; let go; const gate = new Promise((ok) => { go = ok; });
          P.curP = BookItems.queue('c3', async () => { await gate; const rows = await BookItems.fetch('c3', 0); if (rows.length) await BookItems.take('c3', rows, {first: true, cursor: true}); });
          const op = openBooks('c3'); go(); await op; await P.curP; P.cur = ''; P.curP = null;
          await new Promise((ok) => setTimeout(ok, 4500));
          return {open: !!(S.books && S.books.cid === 'c3' && !S.books.loading), challans: (S.books.challans || []).map((c) => c.id).sort(), pans: Object.keys(S.books.pans || {})}; }""")
        dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
        ok(not dels, "x. nothing sent as removed (%s)" % dels)
        ok(r["open"] and r["challans"] == ["chA", "chB"] and r["pans"] == ["Made Up Vendor"], "x. every item in the books (%s)" % r)
        ctx.close()

        print("== xi. the older sync path: a pull in flight while the books open, then a save")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, False)
        pg.evaluate("""async () => { const work = BookSync.work(S.books); await BookSync.keepBase('c1', 1, work);
          const theirs = JSON.parse(JSON.stringify(work)); theirs.challans.push({id: 'chOther', section: '194J', amt: 999, date: '20261011'});
          window.__blob = {rev: 2, data: theirs, by: 'other-made-up'};
          const real = BookSync.fetch; window.__fgo = null; BookSync.fetch = function (cid) { BookSync.fetch = real; return new Promise((ok) => { window.__fgo = () => ok(real.call(BookSync, cid)); }); };
          window.__pull = BookSync.pull('c1'); window.__calls = []; }""")
        pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1")
        pg.evaluate("async () => { window.__fgo(); await window.__pull; }")
        ok(pg.evaluate(RELEASE, "c1"), "xi. the books opened")
        pg.wait_for_timeout(2500)
        pg.evaluate("async () => { S.books.pans = Object.assign({}, S.books.pans, {'Made Up Vendor': 'AAAPZ9999Z'}); await saveBooks(); }")
        pg.wait_for_timeout(BOOKSYNC_WAIT)
        got = pg.evaluate("async () => { const st = await Books.load('c1'); return {open: (S.books.challans || []).map((c) => c.id), store: ((st || {}).challans || []).map((c) => c.id), cloud: ((window.__blob.data || {}).challans || []).map((c) => c.id), rev: window.__blob.rev}; }")
        ok("chOther" in got["open"] and "chOther" in got["store"], "xi. the other person's challan in the books and the store (%s)" % got)
        bl = pg.evaluate(BLOBS)
        ok("chOther" in got["cloud"] and bl and all("chOther" in b["challans"] for b in bl), "xi. never sent without it; the server keeps it (%s)" % bl)
        ctx.close()

        print("== xii. the store cannot be read on opening")
        ctx, pg = page(br, {"tab": "itr"}); pg.wait_for_selector("[data-itr-form]", timeout=20000); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1")
        pg.evaluate("() => { const real = IDBStore.gets; IDBStore.gets = function () { IDBStore.gets = real; return Promise.reject(new Error('made-up store read error')); }; }")
        pg.evaluate("(cid) => { S.books = null; Books.mem.clear(); openBooks(cid); render(); }", "c1")
        pg.wait_for_function("() => S.books && S.books.cid === 'c1' && (S.books.openFailed || !S.books.loading)", timeout=15000); settle(pg, 500)
        st = pg.evaluate("() => ({failed: S.books.openFailed || '', loading: !!S.books.loading, n: (S.books.vouchers || []).length})")
        ok(bool(st["failed"]), "xii. the books are not opened as empty books (%s)" % st)
        line = opening_line(pg, "[data-itr-opening]")
        ok("could not be opened" in line and pg.locator("[data-itr-form]").is_disabled(), "xii. the ITR says so (%r), its controls off" % line)
        if not pg.locator("[data-itr-form]").is_disabled(): pg.locator("[data-itr-form]").select_option("ITR-3"); settle(pg, 700)
        ok(pg.evaluate(RAW, "c1") == s0, "xii. the stored books byte-identical")
        ctx.close()

        print("== xiii. the older sync path: a copy missing parts is never sent without them")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, False)
        pg.evaluate("""async () => { const work = BookSync.work(S.books); await BookSync.keepBase('c1', 5, work); window.__blob = {rev: 5, data: JSON.parse(JSON.stringify(work)), by: 'me-made-up'};
          await Books.save('c1', {cid: 'c1', salary: [{name: 'Only Row', month: '202610', gross: 1}]}); await (Books.q.c1 || Promise.resolve());
          window.__calls = []; S.books = null; Books.mem.clear(); await openBooks('c1'); }""")
        pg.wait_for_timeout(BOOKSYNC_WAIT)
        bl = pg.evaluate(BLOBS); cl = pg.evaluate("() => Object.keys(window.__blob.data || {}).sort()")
        ok(bl and all({"challans", "map", "pans", "alloc"} <= set(b["keys"]) for b in bl) and {"challans", "map", "pans", "alloc"} <= set(cl), "xiii. every copy sent keeps the parts (%s; the server's: %s)" % (bl, cl))
        ctx.close()

        print("== xiv. the once-a-minute cloud refresh and a job's load while the books open")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); pg.evaluate("() => { window.__toasts = []; }")
        r = pg.evaluate("""async () => { const k0 = Object.keys(S.books).sort().join(',');
          // FinCom's cloud copy stubbed (made up): a large book (answered from its totals: its ledgers put into the books)
          TCloud.on = () => true; TCloud.has = () => true; TCloud.status = async () => [{book: 'bk-made-up', company: 'ZZ MADE UP', from: '2026-04-01', entries: 1e9, ledgersAt: 'x'}];
          TCloud.splitLoad = async () => null; TCloud.restAll = async () => [{name: 'Rent', parent: 'Indirect Expenses', open: 0}]; TCloud.groupsInto = async () => {};
          TCloud.calcVer = async () => null; try { TCloudUp.retry = async () => false; } catch (e) {} LK.live = () => false; S.lkFr = null;
          if (S.books && S.books.cid === S.coId && !document.hidden && typeof LK === 'object') await LK.autoFresh(false, true);      // the interval's own body
          await TCloud.openLoad('c1', {full: true}).catch(() => {});                                                               // a server job finished
          const k1 = Object.keys(S.books).sort().join(',');
          const r = await saveBooks({fromCloud: true});                                                                              // any save meanwhile
          TCloud.on = () => false;      // (the opening's own load, once open, is not this check's)
          return {k0, k1, r: r || null}; }""")
        ok(r["k0"] == r["k1"], "xiv. nothing put into the books while they open (%s -> %s)" % (r["k0"], r["k1"]))
        ok(bool(r["r"]) and r["r"].get("ok") is False, "xiv. a save meanwhile refused (%s)" % r["r"])
        ok(pg.evaluate(RAW, "c1") == s0, "xiv. the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "xiv. the books opened")
        got = pg.evaluate("() => ({n: (S.books.vouchers || []).length, ch: (S.books.challans || []).map((c) => c.id), pans: Object.keys(S.books.pans || {}), alloc: Object.keys(S.books.alloc || {})})")
        ok(got["n"] == 5 and got["ch"] == ["chMU0"] and got["pans"] == ["Made Up Vendor"] and got["alloc"] == ["mv0"], "xiv. the books opened whole (%s)" % got)
        ctx.close()

        SAL = [dict(KEPT, name="Made Up Emp %d" % m, month="2026%02d" % m) for m in (7, 8, 9)]
        WIPE = "async () => { const on = Cloud.on; Cloud.on = () => false; await Books.save('c1', {cid: 'c1', salary: [Object.assign({}, %s, {name: 'Made Up Emp 10', month: '202610'})]}); await (Books.q.c1 || Promise.resolve()); Books.mem.clear(); Cloud.on = on; }" % json.dumps(KEPT)
        # the server's items as they stand (the last row of each), not removed
        LIVE = """(cid) => { const m = new Map(); (window.__rows[cid] || []).forEach((r) => m.set(r.key + '|' + r.item, r)); return [...m.values()].filter((r) => !r.deleted).map((r) => [r.key, r.item, r.data]); }"""
        def months(pg):
            return sorted(pg.evaluate("() => (S.books.salary || []).map((x) => x.month)"))
        for mode in ("wiped", "blobwiped"):
            items = mode == "wiped"
            print("== xv (%s). a copy wiped by the old bug (one month's salary only), not sent before, opened again" % mode)
            ctx, pg = page(br, {"salary": SAL, "tab": "import"}); settle(pg, 300)
            pg.evaluate(CLOUD, items)
            if items: pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
            else: pg.evaluate("async () => { await BookSync.push('c1'); await new Promise((r) => setTimeout(r, 500)); }")
            if items:
                sal0 = [x for x in pg.evaluate(LIVE, "c1") if x[0] == "salary" and x[1].startswith("#")]
                ok(len(sal0) == 3, "xv (wiped). the server holds the three months as items (%d)" % len(sal0))
            else:
                ok(sorted(x["month"] for x in pg.evaluate("() => window.__blob.data.salary")) == ["202607", "202608", "202609"], "xv (blobwiped). the server holds the three months")
            pg.evaluate("() => { window.__calls = []; }")
            pg.evaluate(WIPE)
            pg.evaluate("() => { S.books = null; openBooks('c1'); }")
            pg.wait_for_timeout(7000 if items else BOOKSYNC_WAIT + 1500)
            if items:
                sent = pg.evaluate(SENT); dels = [(x["k"], x["i"]) for x in sent if x.get("del")]
                ok(not dels, "xv (wiped). nothing sent as removed (%s)" % dels)
                cl = pg.evaluate(LIVE, "c1")
                cm = sorted(x[2]["month"] for x in cl if x[0] == "salary" and x[1].startswith("#"))
                ok(cm[:3] == ["202607", "202608", "202609"], "xv (wiped). the server keeps the other months (%s)" % cm)
                ok(any(x[0] == "challans" and x[1] == "#chMU0" for x in cl) and any(x[0] == "map" and x[1] == ".Rent" for x in cl), "xv (wiped). and its other parts")
            else:
                blob = pg.evaluate("() => ({keys: Object.keys(window.__blob.data).sort(), sal: (window.__blob.data.salary || []).map((x) => x.month).sort()})")
                ok(blob["sal"][:3] == ["202607", "202608", "202609"] and {"challans", "map", "pans", "alloc"} <= set(blob["keys"]), "xv (blobwiped). the server keeps the other months and parts (%s)" % blob)
            m = months(pg)
            ok(m[:3] == ["202607", "202608", "202609"] and "202610" in m, "xv (%s). the books hold the server's months and the one kept here (%s)" % (mode, m))
            ok(pg.evaluate("() => (S.books.challans || []).some((c) => c.id === 'chMU0') && !!(S.books.map || {}).Rent"), "xv (%s). the server's other parts back in the books" % mode)
            if items:
                # a removal the person makes now is still sent
                gone = pg.evaluate("async () => { const x = (S.books.salary || []).find((r) => r.month === '202607'); if (!x) return ''; const was = S.books.salary; S.books.salary = S.books.salary.filter((r) => r !== x); if (BookSync.dropMonths) BookSync.dropMonths(S.books, was); window.__calls = []; await saveBooks(); return x.id || ''; }")
                pg.wait_for_timeout(4000)
                dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
                ok(gone and ("salary", "#" + gone) in dels, "xv (wiped). a month the person removes afterwards is removed on the server (%s; %s)" % (gone, dels))
            ctx.close()
        print("== xv (b). a removal on a copy never wiped is sent as before")
        ctx, pg = page(br, {"salary": SAL, "tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True); pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
        gone = pg.evaluate("async () => { const x = (S.books.salary || []).find((r) => r.month === '202608'); if (!x) return ''; const was = S.books.salary; S.books.salary = S.books.salary.filter((r) => r !== x); if (BookSync.dropMonths) BookSync.dropMonths(S.books, was); window.__calls = []; await saveBooks(); return x.id || ''; }")
        pg.wait_for_timeout(4000)
        dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
        ok(gone and dels == [("salary", "#" + gone)], "xv (b). the month removed is removed on the server, nothing else (%s)" % dels)
        ctx.close()

        print("== xvi. this browser's store cannot be opened at all (site storage blocked)")
        ctx = br.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_init_script("""(() => { const real = indexedDB.open.bind(indexedDB); indexedDB.open = function (name, v) { if (/tdsdesk-work/.test(String(name))) { const r = {}; setTimeout(() => { r.error = new DOMException('made-up: storage blocked', 'UnknownError'); r.onerror && r.onerror({target: r}); }, 5); return r; } return real(name, v); }; })()""")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        pg.goto(URL); pg.wait_for_timeout(1200); pg.evaluate(READY); pg.wait_for_timeout(300)
        r = pg.evaluate("""async (name) => { S.firm.firmName = "Sample & Co"; window.loadRegisters = async () => {}; Cloud.on = () => false; S.account = {me: {role: "owner", name: "Made-up Person"}};
          window.__toasts = []; const t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); };
          const co = newCompany({name}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
          S.books = null; S.coId = "c1"; S.view = "company"; S.tab = "books"; S.booksTab = "import"; await openBooks("c1"); render(); await new Promise((r) => setTimeout(r, 800));
          const st = {loading: !!S.books.loading, failed: S.books.openFailed || ""}; let err = "";
          try { S.books.salary = [{name: 'Made Up Emp', month: '202610'}]; await saveBooks(); await saveBooks(); } catch (e) { err = String(e && e.message || e); }
          return Object.assign(st, {err, toasts: window.__toasts.filter((x) => /cannot keep/.test(x))}); }""", NAME)
        ok(not r["loading"] and not r["failed"], "xvi. the books open (as before: from the cloud, nothing here to lose) (%s)" % r)
        ok(not r["err"] and len(r["toasts"]) == 1, "xvi. a save says once that it is not kept here, no error (%s)" % r)
        ctx.close()

        print("== xvii. a client whose items came in behind the page (no entries list): a change and a removal not sent yet, reopened")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        rows = [row(1, "challans", "", {"$t": "arr"}), row(2, "challans", "#chA", {"id": "chA", "section": "194C", "amt": 100, "date": "20261001"}, 0),
                row(3, "challans", "#chB", {"id": "chB", "section": "194J", "amt": 200, "date": "20261002"}, 1),
                row(4, "pans", "", {"$t": "obj"}), row(5, "pans", ".Made Up Vendor", "AAAPZ1234Z")]
        pg.evaluate("(r) => { window.__rows.c3 = r; }", rows)
        # c1 open; c3's items brought in behind the page, as Prefetch.items does (its read and take, first: true)
        r = pg.evaluate("""async () => { const rows = await BookItems.fetch('c3', 0); await BookItems.queue('c3', () => BookItems.take('c3', rows, {first: true, cursor: true}));
          await (Books.q.c3 || Promise.resolve()); const st = await Books.read('c3'); return {arr: Array.isArray(st && st.vouchers), ch: ((st || {}).challans || []).map((c) => c.id)}; }""")
        ok(not r["arr"] and r["ch"] == ["chA", "chB"], "xvii. stored with its items and no entries list, as the prefetch leaves it (%s)" % r)
        pg.evaluate("async () => { S.books = null; Books.mem.clear(); S.coId = 'c3'; await openBooks('c3'); await new Promise((r) => setTimeout(r, 3000)); }")
        # the person changes chA and removes chB while the server cannot be reached: kept here, nothing sent
        pg.evaluate("""async () => { window.__realApi = Cloud.api; Cloud.api = async (path, o) => { if (/save_book_items/.test(String(path))) throw new Error('made-up: Failed to fetch'); return window.__realApi(path, o); };
          S.books.challans = S.books.challans.filter((c) => c.id !== 'chB').map((c) => c.id === 'chA' ? Object.assign({}, c, {amt: 777}) : c); await saveBooks(); await new Promise((r) => setTimeout(r, 3000)); }""")
        # reloaded (what the page held of the sync dropped), back online
        pg.evaluate("async () => { Cloud.api = window.__realApi; delete BookItems.st.c3; BookSync.st = {}; Books.mem.clear(); window.__calls = []; S.books = null; await openBooks('c3'); await new Promise((r) => setTimeout(r, 5000)); }")
        sent = pg.evaluate(SENT)
        ok(any(x["i"] == "#chA" and (x.get("d") or {}).get("amt") == 777 for x in sent) and any(x["i"] == "#chB" and x.get("del") for x in sent), "xvii. the change and the removal are sent (%s)" % [(x["i"], x.get("del"), (x.get("d") or {}).get("amt")) for x in sent])
        got = pg.evaluate("() => ({open: (S.books.challans || []).map((c) => c.id + ':' + c.amt), server: (() => { const m = new Map(); (window.__rows.c3 || []).forEach((r) => m.set(r.item, r)); return [...m.values()].filter((r) => r.key === 'challans' && r.item[0] === '#').map((r) => r.item + ':' + (r.deleted ? 'removed' : r.data.amt)).sort(); })()})")
        ok(got["open"] == ["chA:777"] and got["server"] == ["#chA:777", "#chB:removed"], "xvii. the books and the server hold them (%s)" % got)
        full = [c["path"] for c in pg.evaluate("() => window.__calls") if "client_book_items?select=" in c["path"] and "seq=gt.0&" in c["path"]]
        ok(not full, "xvii. reopened: not every item fetched again (%s)" % full[:2])
        ctx.close()

        print("== xviii. the store cannot be read back while the prefetch of the client is rushed by its opening")
        ctx, pg = page(br, {"tab": "import", "salary": [dict(KEPT, name="Made Up Emp 7", month="202607")]}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
        s0 = pg.evaluate(PARTS, "c1")
        r = pg.evaluate("""async () => {
          const m = await window.loadFirstOpen(); const P = m.Prefetch || window.Prefetch;
          TCloud.on = () => true; TCloud.has = () => true; TCloud.status = async () => [{book: 'bk-made-up', company: 'ZZ MADE UP', from: '2026-04-01', entries: 1e9, ledgersAt: 'x'}];
          TCloud.splitLoad = async () => null; TCloud.restAll = async () => [{name: 'Rent', parent: 'Indirect Expenses', open: 0}, {name: 'Cash', parent: 'Cash-in-Hand', open: 0}]; TCloud.groupsInto = async () => {};
          TCloud.calcVer = async () => null; try { TCloudUp.retry = async () => false; } catch (e) {} LK.live = () => false;
          P.who = 'me-made-up'; P.firm = 'f-made-up'; P.input = 0;
          // this browser's copy of c1 cannot be read back (writes still work: Chrome's 'failed to read large IndexedDB value')
          const real = IDBStore.gets; IDBStore.gets = function (keys) { if ((keys || []).some((k) => /^bk[ew]:c1$/.test(k)) && window.__failRead) return Promise.reject(new Error('made-up: failed to read large IndexedDB value')); return real.apply(IDBStore, arguments); };
          window.__failRead = true; window.__calls = [];
          S.books = null; Books.mem.clear(); S.coId = 'c1';
          const one = P.one('c1'); const op = openBooks('c1');
          await one; await op; await new Promise((r) => setTimeout(r, 4000));
          window.__failRead = false; TCloud.on = () => false;
          return {failed: (S.books || {}).openFailed || '', n: (S.books.vouchers || []).length, ch: (S.books.challans || []).map((c) => c.id)}; }""")
        s1 = pg.evaluate(PARTS, "c1")
        ok(s1 == s0, "xviii. the stored books byte-identical (parts before %s, after %s)" % (sorted(s0["parts"]), sorted(s1["parts"])))
        ok(bool(r["failed"]) and not r["n"] and not r["ch"], "xviii. not opened as empty books: the page says they could not be opened (%s)" % r)
        pg.evaluate("async () => { S.books.challans = (S.books.challans || []).concat([{id: 'chNew', section: '194J', amt: 50, date: '20261101'}]); await saveBooks(); await new Promise((r) => setTimeout(r, 3000)); }")
        dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
        ok(not dels, "xviii. nothing sent as removed (%s)" % dels)
        ctx.close()

        print("== xix. the store closed under the page for good (another tab), the client opened again: the empty books")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
        r = pg.evaluate("""async () => { window.__calls = [];
          if (IDBStore.db) IDBStore.db.close(); IDBStore.vc = 1; IDBStore.db = null; IDBStore.dbp = null;
          S.books = null; Books.mem.clear(); await openBooks('c1'); await new Promise((r) => setTimeout(r, 5000));
          return {failed: S.books.openFailed || '', noStore: !!S.books.noStore, ch: (S.books.challans || []).map((c) => c.id), map: Object.keys(S.books.map || {}).sort()}; }""")
        dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
        ok(not dels, "xix. nothing sent as removed (%s)" % dels)
        ok(not r["failed"] and r["noStore"] and r["ch"] == ["chMU0"] and "Rent" in r["map"], "xix. the books open with the server's items (%s)" % r)
        ctx.close()

        # check round 4: the wiped-copy check, and the reset for books opened empty, run before the first sync once sync
        # starts, not only when sync is on as the books open (a reload opens the last client before the firm is known;
        # a page started offline)
        RELOAD = "() => { delete BookItems.st.c1; BookSync.st = {}; BookSync.checked = {}; BookSync.due = {}; Books.mem.clear(); }"
        for mode, items, start in (("wiped, firm late", True, "catchUp"), ("wiped, started offline", True, "tick"), ("blobwiped, started offline", False, "tick")):
            print("== xx (%s). a copy wiped by the old bug, opened before sync is on, then sync starts" % mode)
            ctx, pg = page(br, {"salary": SAL, "tab": "import"}); settle(pg, 300)
            pg.evaluate(CLOUD, items)
            if items: pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
            else: pg.evaluate("async () => { await BookSync.push('c1'); await new Promise((r) => setTimeout(r, 500)); }")
            pg.evaluate(WIPE)
            pg.evaluate(RELOAD)
            r = pg.evaluate("""async (late) => { window.__calls = []; Cloud.st.firm = late ? '' : null; S.books = null; S.coId = 'c1'; await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500));
              return {loading: !!S.books.loading, syncOn: BookSync.on(), calls: window.__calls.map((c) => c.path).filter((x) => /book/.test(x))}; }""", start == "catchUp")
            ok(not r["loading"] and not r["syncOn"] and not r["calls"], "xx (%s). opened with sync not on yet, nothing sent (%s)" % (mode, r))
            if start == "catchUp": pg.evaluate("() => { Cloud.st.firm = 'f-made-up'; Live.catchUp(); }"); pg.wait_for_timeout(5000)
            else: pg.evaluate("async () => { Cloud.st.firm = 'f-made-up'; await BookSync.tick(); await new Promise((r) => setTimeout(r, 4000)); await BookSync.tick(); await new Promise((r) => setTimeout(r, BOOKSYNC_WAIT)); }".replace("BOOKSYNC_WAIT", str(BOOKSYNC_WAIT)))
            if items:
                dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
                ok(not dels, "xx (%s). nothing sent as removed (%s)" % (mode, dels))
                cl = pg.evaluate(LIVE, "c1")
                cm = sorted(x[2]["month"] for x in cl if x[0] == "salary" and x[1].startswith("#"))
                ok(cm[:3] == ["202607", "202608", "202609"] and any(x[0] == "challans" and x[1] == "#chMU0" for x in cl), "xx (%s). the server keeps the other months and parts (%s)" % (mode, cm))
            else:
                blob = pg.evaluate("() => ({keys: Object.keys(window.__blob.data).sort(), sal: (window.__blob.data.salary || []).map((x) => x.month).sort()})")
                ok(blob["sal"][:3] == ["202607", "202608", "202609"] and {"challans", "map", "pans", "alloc"} <= set(blob["keys"]), "xx (%s). the server keeps the other months and parts (%s)" % (mode, blob))
            m = months(pg)
            ok(m[:3] == ["202607", "202608", "202609"] and "202610" in m, "xx (%s). the books hold the server's months and the one kept here (%s)" % (mode, m))
            if items:
                gone = pg.evaluate("async () => { const x = (S.books.salary || []).find((r) => r.month === '202607'); if (!x) return ''; const was = S.books.salary; S.books.salary = S.books.salary.filter((r) => r !== x); if (BookSync.dropMonths) BookSync.dropMonths(S.books, was); window.__calls = []; await saveBooks(); return x.id || ''; }")
                pg.wait_for_timeout(4000)
                dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
                ok(gone and dels == [("salary", "#" + gone)], "xx (%s). a month the person removes afterwards is removed on the server, nothing else (%s; %s)" % (mode, gone, dels))
            ctx.close()

        print("== xxi. the store closed under the page, the client opened again (the empty books) before the firm is known, then sync starts")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate(CLOUD, True)
        pg.evaluate("async () => { await BookItems.pull('c1'); await new Promise((r) => setTimeout(r, 800)); }")
        r = pg.evaluate("""async () => { window.__calls = [];
          if (IDBStore.db) IDBStore.db.close(); IDBStore.vc = 1; IDBStore.db = null; IDBStore.dbp = null; Cloud.st.firm = '';
          S.books = null; Books.mem.clear(); await openBooks('c1'); await new Promise((r) => setTimeout(r, 1500));
          Cloud.st.firm = 'f-made-up'; Live.catchUp(); await new Promise((r) => setTimeout(r, 5000));
          return {failed: S.books.openFailed || '', noStore: !!S.books.noStore, ch: (S.books.challans || []).map((c) => c.id), map: Object.keys(S.books.map || {}).sort()}; }""")
        dels = [(x["k"], x["i"]) for x in pg.evaluate(SENT) if x.get("del")]
        ok(not dels, "xxi. nothing sent as removed (%s)" % dels)
        ok(not r["failed"] and r["ch"] == ["chMU0"] and "Rent" in r["map"], "xxi. the books open with the server's items (%s)" % r)
        ctx.close()
        if ONLY == "main": raise _Only()
        round5(br)
        round6(br)
        round7(br)
        round8(br)
        round9(br)
        round10(br)
    except _Only: pass
    finally:
        br.close()
print("page errors:", errors[:5])
ok(not errors, "no page error")
print("\n%d failed" % len(fails) if fails else "\nALL BOOKS-OPENING CHECKS PASSED")
sys.exit(1 if fails else 0)
