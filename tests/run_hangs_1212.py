"""python3 tests/run_hangs_1212.py - next-fix-hangs-1212: four "Page blocked" reports of staging (Sentry, 12-Dec-2026), each
measured in the built app (TDSDESK_SITE, default app/dist-test) on made-up data, the CPU 4x slower where it says so
(Emulation.setCPUThrottlingRate), each step timed with the browser's long-animation-frame entries.

How the reports are read (app/src/hangWatch.js): "where frame" is one frame over 2 s; "where heartbeat" is the page's 1 s
setInterval coming over 3 s late, with the long frames (over 150 ms) of the gap ("frames"); "script" is the longest
script of those frames (file:function, the function where the browser entered it: a promise's continuation is named by
where it resumed); cause "unlisted" is a frame whose time was mostly in no script the browser lists (an extension's
script or the browser's own work: tests/run_hang_outside.py, the constant ~2.04 s wait of FINCOM-APP-STAGING-K).

  A. FINCOM-APP-STAGING-Z (client/bank, release 8ee7fa8a7: heartbeat 3,525 ms late with ONE long frame of ~270 ms, soonGo
     148 ms of it; just after a pick in Post's ledger question, select[data-post-ask-pick]). A heartbeat that late with
     almost no long frame is the page's timers held back, not a frame: Books.pause gave the browser its turn with
     scheduler.yield, whose continuation runs before every timer, so the books read behind the page (a client's Day Book
     brought in, Books.importDayBook / copyOut: seconds of 30 ms slices, none a long frame) held every setTimeout and
     setInterval of the page until it ended, while clicks and drawings went on. On the Bank page (3,000 made-up lines,
     4,000 ledgers, the ledger question open), at 4x: a made-up Day Book (mis_big_books.py's, four times over) read by
     Books.importDayBook while a 1 s timer runs and a ledger is picked in the question: the timer never later than HB_MS
     (1,500); every voucher read; the pick taken. At 4x, the pick itself: no frame over PICK_MS (400), the page not drawn again (render).
  B. FINCOM-APP-STAGING-1S (client/dash, release 9b2d8e625: a frame of 2,607 ms, 2,050 "unlisted" (the outside wait) and
     556 ms of script, 548 of it Realtime's ws.onmessage, legacy.js pos 1376286 = Live's onmessage in that build). Live.got
     passed a Day Book job's row (tally_jobs) to TCloud.jobRow, which drew the whole page in the message (render), as
     Rec.lineIn did for each Sync activity line. On a client's page with large made-up books (18,000 entries, 3,000 bills,
     400 clients), at 4x: a job's row coming in takes at most MSG_MS (40) in its message; a burst of 10 rows draws the
     page at most twice, and at least once (the job is shown); a recorder line likewise.
  C. FINCOM-APP-STAGING-1J (client/invoices, release 9b2d8e625: a frame of 2,102 ms, 2,082 "unlisted", 16 ms of script,
     invoker DIV.onclick, ui_el td[data-sort]: a click on a CELL of the Purchase list, td[data-sort] being every body cell
     of a ListTable, not the header). Not reproduced as the app's work: the app's own part was 16 ms; the rest is the
     outside wait's shape (B of tests/run_hang_outside.py). Kept as a guard: on Purchase's table with 900 made-up bills,
     at 4x, a click on a cell and a click on a column's heading (sorting the 900) each within CLICK_MS (1,200).
  D. FINCOM-APP-STAGING-M (home/tally, release 9b2d8e625: a frame of 2,434 ms, all one script, legacy.js pos 953086 =
     Cloud.readText's continuation, invoker Promise.resolve: the code run in the microtasks of a cloud answer). The answer
     was tally_devices (TLight.refresh, every 30 s): the Clients column (TLight.work, hooked in src/js/98) asked tallyServe
     of every linked company, and each ask worked out the name -> GUID list of every computer's beat again (linked
     companies x companies reported), and LinkRec.overlay looked each company's row up in every link record. A made-up
     firm of 1,000 linked clients and 1,000 other companies (tests/tally_shapes.py's stand-in cloud), the Tally page, at
     4x: the computers read again (TLight.refresh), the script run on the answer (the one the report named) within
     REFRESH_MS (600; 1.4-2.4 s before); the Clients column the same as worked out afresh (the beats' lists copied,
     nothing kept). (The Tally page's own staged drawing, TallyCompanies' timer, is another task, not measured here.)
Made-up data only. HANGS_PORT (8573), SPEED_CPU (4), HB_MS (1500), PICK_MS (400), MSG_MS (40), CLICK_MS (1200),
REFRESH_MS (600), N (1000), M (1000), TRIES (2), PARTS (ABCD), BIG_DIR (a folder with mis_big_books.py's Master.xml and
DayBook.xml). Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_hangs_1212.py"""
import os, sys, ast, re, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import tally_shapes as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANGS_PORT") or 8573)
CPU = float(os.environ.get("SPEED_CPU") or 4)
HB_MS = int(os.environ.get("HB_MS") or 1500)
PICK_MS = int(os.environ.get("PICK_MS") or 400)
MSG_MS = int(os.environ.get("MSG_MS") or 40)
CLICK_MS = int(os.environ.get("CLICK_MS") or 1200)
REFRESH_MS = int(os.environ.get("REFRESH_MS") or 600)
N = int(os.environ.get("N") or 1000)
M = int(os.environ.get("M") or 1000)
TRIES = int(os.environ.get("TRIES") or 2)
PARTS = os.environ.get("PARTS") or "ABCD"
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def src(f): return open(os.path.join(HERE, f)).read()
# a constant of another test (its text, as run_redraw_hangs.py takes SEED)
def const(f, name):
    m = re.search(r'^%s = ("""(.*?)"""|"[^\n]*")$' % name, src(f), re.S | re.M); return ast.literal_eval(m.group(1))
SEED = const("run_hang_gst_year.py", "SEED").replace("j < 14", "j < 5")
BILLS_JS = const("run_freeze_speed.py", "BILLS_JS")
B2 = {k: const("run_basics_2.py", k) for k in ("READY", "GST", "STUB", "SETL", "NEWCO", "LINK")}
READY = B2["READY"]

# every long frame (over 50 ms) from now: its time, its style and layout, its scripts
WATCH = """() => { window.__lf = []; if (window.__lfObs) return; window.__lfObs = true;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration < 50) return; window.__lf.push({t: Math.round(e.startTime), d: Math.round(e.duration),
    sl: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0,
    sc: e.scripts.map((x) => [Math.round(x.duration), x.sourceFunctionName || x.invoker, (x.sourceURL || '').split('/').pop().split('?')[0]]).slice(0, 4)}); })).observe({type: 'long-animation-frame', buffered: false});
  window.__draws = 0; const r0 = window.render; window.render = function () { window.__draws++; return r0.apply(this, arguments); }; }"""
TAKE = "() => window.__lf.splice(0)"
def longest(lf): return max([x["d"] for x in lf] + [0])
def top(lf, n=3): return sorted(lf, key=lambda x: -x["d"])[:n]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

# ---------------------------------------------------------------------------------------------------- A. the Bank page
NL, NR = 4000, 3000
LEDS = [["Zeta Bank", "Bank Accounts", ""], ["Zeta Bank OD", "Bank OD A/c", ""], ["Omega Bank", "Bank Accounts", "998877665544"], ["Sundry Receipts", "Sundry Debtors", ""], ["Cash", "Cash-in-Hand", ""]] + \
       [["Made Up Party %04d" % i, ["Sundry Debtors", "Sundry Creditors", "Indirect Expenses"][i % 3], ""] for i in range(NL)]
BANK_ROWS = """(n) => { const c = CO(), rows = [];
  for (let i = 0; i < n; i++) rows.push({id: "s1-" + i, fp: "fp-h1212-" + i, date: "2026-09-" + String(1 + i % 28).padStart(2, "0"), debit: i % 2 ? 500 + i : 0, credit: i % 2 ? 0 : 1000 + i,
    narr: "NEFT CR MADE UP PARTY " + (i % 900) + " REF" + i, dec: {name: "MADE UP PARTY " + (i % 900), mode: "NEFT"}, ledger: "Made Up Party " + String(i % 900).padStart(4, "0"), state: i % 5 ? "ready" : "suggested", balOk: true, userSet: true});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "XXXXXXXX4455", from: "2026-04-01", to: "2026-09-30"}], cur: "s1",
    rows, rules: [], wrules: [], ledgers: {list: window.__leds, importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  render(); return c.id; }"""
# the page's 1 s timer, as the hang watch's heartbeat (the largest gap between two of its ticks), while a Day Book is read
# by the books' own reader, the way a client's books are brought in behind the page
READ_BEHIND = """async () => { const g = []; let b = performance.now(); const iv = setInterval(() => { const n = performance.now(); g.push(Math.round(n - b)); b = n; }, 1000);
  const buf = await (await fetch("/__big/DayBook.xml")).arrayBuffer(), blob = new Blob([buf, buf, buf, buf], {type: "text/xml"});
  window.__hb = g; window.__read = null; const t0 = performance.now();
  window.__reading = Books.importDayBook(blob).then((r) => { window.__read = {n: r.vouchers.length, first: r.vouchers[0] && r.vouchers[0].id, last: r.vouchers[r.vouchers.length - 1] && r.vouchers[r.vouchers.length - 1].id, ms: Math.round(performance.now() - t0)};
    setTimeout(() => clearInterval(iv), 1200); });
  return true; }"""

def part_a(br, base):
    print("== A. FINCOM-APP-STAGING-Z: the Bank page, a ledger picked in Post's question while books are read behind the page")
    got_hb, got_pick = [], []
    for k in range(TRIES):
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); A = ctx.new_page(); A.on("pageerror", lambda e: errors.append(str(e)[:300]))
        A.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        A.goto(base); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(800)
        G = A.evaluate(B2["GST"])
        A.evaluate("async () => { if (window.loadPart) await window.loadPart('bankdecide'); }")
        A.evaluate(B2["STUB"], [G, LEDS]); cid = A.evaluate(B2["NEWCO"], G); A.wait_for_timeout(600)
        A.evaluate("() => { CO().bankAccounts[0].acct = 'XXXXXXXX4455'; }")
        A.evaluate(BANK_ROWS, NR); A.wait_for_timeout(1500); A.evaluate(B2["SETL"], cid); A.evaluate(B2["STUB"], [G, LEDS])
        A.evaluate(B2["LINK"], ["ZZ Basics Traders"]); A.evaluate("() => { choiceConfirm(CO(), 'postTo', 'ZZ Basics Traders'); render(); }"); A.wait_for_timeout(1500)
        A.locator("#app [data-bank-post]").first.click(); A.wait_for_selector("#app [data-post-ask=ledger] [data-post-ask-pick]", timeout=20000); A.wait_for_timeout(1500)
        if k == 0:
            n = A.evaluate("() => [B().rows.length, (Ledgers.st[S.coId] || {list: []}).list.length, document.querySelectorAll('#app tr').length]")
            ok(n[0] == NR and n[1] >= NL, "made-up Bank page: %d lines (%d drawn), %d ledgers; the ledger question open" % (n[0], n[2], n[1]))
        A.evaluate(WATCH)
        # 1. the books read behind the page (at 4x), a pick made meanwhile
        cdp = ctx.new_cdp_session(A); cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        try:
            A.evaluate(READ_BEHIND); A.wait_for_timeout(1500)
            A.select_option("#app [data-post-ask-pick]", "Zeta Bank")
            A.wait_for_function("() => !!window.__read", timeout=240000, polling=500); A.wait_for_timeout(1500)
        finally: cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        hb, rd = A.evaluate("() => window.__hb"), A.evaluate("() => window.__read")
        picked = A.evaluate("() => { const s = document.querySelector('#app [data-post-ask-pick]'); return s ? s.value : ''; }")
        got_hb.append(max(hb + [0]))
        print("    try %d: a Day Book of %d vouchers read in %d ms at %gx; the 1 s timer's gaps %s" % (k + 1, rd["n"], rd["ms"], CPU, hb))
        if k == 0:
            ok(rd["n"] > 10000 and rd["first"] and rd["last"], "the Day Book read whole behind the page (%d vouchers)" % rd["n"])
            ok(picked == "Zeta Bank" and A.locator("#app [data-post-ask-go]").is_enabled(), "the pick taken meanwhile (%r), Post in the question on" % picked)
        # 2. a pick at 4x: the question alone drawn again
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank OD"); A.wait_for_timeout(1200)
        A.evaluate(TAKE); A.evaluate("() => { window.__draws = 0; }")
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        try: A.select_option("#app [data-post-ask-pick]", "Zeta Bank"); A.wait_for_timeout(2500)
        finally: cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        lf, draws = A.evaluate(TAKE), A.evaluate("() => window.__draws")
        got_pick.append((longest(lf), draws))
        print("    try %d: the pick at %gx: longest frame %d ms, the page drawn %d times; %s" % (k + 1, CPU, longest(lf), draws, json.dumps(top(lf))))
        ctx.close()
        if max(hb + [0]) <= HB_MS and longest(lf) <= PICK_MS: break
    ok(min(got_hb) <= HB_MS, "books read behind the page: the page's 1 s timer never later than %d ms (best try's longest gap %d ms; every try %s)" % (HB_MS, min(got_hb), got_hb))
    b = min(got_pick)
    ok(b[0] <= PICK_MS and b[1] == 0, "a pick in the question at %gx: no frame over %d ms, the page not drawn again (best %s; every try %s)" % (CPU, PICK_MS, b, got_pick))

# ---------------------------------------------------------------------------------------------------- B, C: a client's page with large books
MORE = """(n) => { for (let i = 0; i < n; i++){ const c = newCompany({name: 'Made Up Client ' + i}); S.companies[c.id] = c; } return Object.keys(S.companies).length; }"""
# a Realtime message, as Live's socket hands it over (the message's own time: Live.got and what runs in its microtasks)
MSG = """([kind, n]) => new Promise((res) => { const cid = S.coId, out = [];
  if (kind === 'job') Live.jobsTopic = Live.jobsTopic || 'realtime:made-up-jobs'; else { Live.recorderTopic = Live.recorderTopic || 'realtime:made-up-rec'; Rec.act = {rows: [], at: Date.now(), busy: false, cid: ''}; }
  window.__draws = 0; let i = 0;
  const one = () => { const at = new Date().toISOString();
    const rec = kind === 'job' ? {id: 'made-up-job-1', client_id: cid, kind: 'daybook', status: 'running', done: i + 1, total: 40, message: 'of Oct 2026', updated_at: at, created_at: at}
      : {id: 500 + i, client_id: cid, book_id: 'made-up-book', company: 'MADE UP CO', event: 'created', state: 'applied', received_at: at, vch_type: 'Sales', vch_no: String(i)};
    const m = {topic: kind === 'job' ? Live.jobsTopic : Live.recorderTopic, event: 'postgres_changes', payload: {data: {table: kind === 'job' ? 'tally_jobs' : 'tally_recorder_lines', type: 'INSERT', record: rec}}};
    const t0 = performance.now(); Live.got(m); Promise.resolve().then(() => out.push(Math.round(performance.now() - t0)));
    if (++i < n) setTimeout(one, 40); else setTimeout(() => res({ms: out, draws: window.__draws, jobs: kind === 'job' ? (TCloud.jobs[cid] || []).map(j => j.done) : (Rec.act.rows || []).length}), 2500); };
  one(); })"""

def books_page(br, base):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg.goto(base); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1000)
    seed = pg.evaluate(SEED); pg.wait_for_timeout(1500)
    return ctx, pg, seed

def part_b(br, base):
    print("== B. FINCOM-APP-STAGING-1S: Realtime's rows on a client's page with large books")
    got = []
    for k in range(TRIES):
        ctx, pg, seed = books_page(br, base)
        nb = pg.evaluate(BILLS_JS, 3000); ncl = pg.evaluate(MORE, 400)
        pg.evaluate("() => { refreshStats(S.books.cid); S.view = 'company'; S.tab = 'dash'; render(); }"); pg.wait_for_timeout(2500)
        pg.evaluate(WATCH)
        cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        try: job, rec = pg.evaluate(MSG, ["job", 10]), pg.evaluate(MSG, ["rec", 10])
        finally: cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        where = pg.evaluate("() => S.view + '/' + S.tab")
        got.append((max(job["ms"] + rec["ms"]), job, rec))
        print("    try %d (%s): a job's row %s ms each, drawn %d times; a recorder line %s ms each, drawn %d times" % (k + 1, where, job["ms"], job["draws"], rec["ms"], rec["draws"]))
        if k == 0: ok(seed["n"] >= 15000 and ncl >= 400 and where == "company/dash", "made-up books: %d entries, 3,000 bills, %d clients; a client's dashboard open" % (seed["n"], ncl))
        ctx.close()
        if got[-1][0] <= MSG_MS: break
    b = min(got, key=lambda x: x[0])
    ok(b[0] <= MSG_MS, "a Day Book job's row or a recorder line in Realtime's message at %gx: at most %d ms each (best try's worst %d ms; every try %s)" % (CPU, MSG_MS, b[0], [x[0] for x in got]))
    job, rec = b[1], b[2]
    ok(1 <= job["draws"] <= 2 and job["jobs"] == [10], "a burst of 10 job rows: the page drawn %d times (once or twice), the job shown as its last row says (%s)" % (job["draws"], job["jobs"]))
    ok(1 <= rec["draws"] <= 2 and rec["jobs"] == 10, "a burst of 10 recorder lines: the page drawn %d times, Sync activity's lines all there (%s)" % (rec["draws"], rec["jobs"]))

def part_c(br, base):
    print("== C. FINCOM-APP-STAGING-1J: Purchase's table with 900 bills, a click on a cell and on a heading")
    got = []
    for k in range(TRIES):
        ctx, pg, seed = books_page(br, base)
        pg.evaluate(BILLS_JS, 900)
        pg.evaluate("() => { refreshStats(S.books.cid); S.view = 'company'; S.tab = 'invoices'; S.step = null; S.filter = 'draft'; S.reviewTable = true; render(); }"); pg.wait_for_timeout(3000)
        pg.evaluate(WATCH)
        rows = pg.evaluate("() => document.querySelectorAll('#app td[data-sort]').length")
        cell = "#app tbody td[data-sort]"
        head = pg.evaluate("""() => { const t = document.querySelector('#app td[data-sort]'); const tb = t && t.closest('table'); const h = tb && [...tb.querySelectorAll('thead th')].find((x) => /amount|total|date/i.test(x.innerText) && x.querySelector('button, [role=button]') || /amount|total|date/i.test(x.innerText));
          if (!h) return ''; h.setAttribute('data-h1212', ''); return h.innerText.trim().slice(0, 30); }""")
        cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        try:
            pg.evaluate(TAKE); pg.locator(cell).nth(5).click(); pg.wait_for_timeout(2500); a = pg.evaluate(TAKE)
            hb = pg.locator("#app [data-h1212]"); clicked = hb.count() > 0
            if clicked: (hb.locator("button").first if hb.locator("button").count() else hb).click(); pg.wait_for_timeout(3500)
            b = pg.evaluate(TAKE)
        finally: cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        sorted_ = pg.evaluate("() => JSON.stringify(S.listSort || {})")
        got.append(max(longest(a), longest(b)))
        print("    try %d: %d cells; a cell %d ms %s; the heading %r %d ms (sort %s) %s" % (k + 1, rows, longest(a), json.dumps(top(a, 2)), head, longest(b), sorted_, json.dumps(top(b, 2))))
        if k == 0: ok(rows >= 300 and clicked and sorted_ != "{}", "Purchase's table drawn (900 made-up bills, %d cells drawn), sorted by a heading (%s)" % (rows, sorted_))
        ctx.close()
        if got[-1] <= CLICK_MS: break
    ok(min(got) <= CLICK_MS, "a click on a cell and a sort at %gx: no frame over %d ms (best %d ms; every try %s)" % (CPU, CLICK_MS, min(got), got))

# ---------------------------------------------------------------------------------------------------- D. the Tally page of a large firm
def part_d(br):
    print("== D. FINCOM-APP-STAGING-M: the Tally page of a firm with %d linked clients and %d other companies, the computers read again" % (N, M))
    spec = {"__file__": os.path.join(HERE, "run_tally_style_hang.py"), "__name__": "tally_style"}
    exec(compile(src("run_tally_style_hang.py").replace("\nmain()", "\n"), "run_tally_style_hang.py", "exec"), spec)
    fx = spec["firm"](N, M); cloud = TS.FakeCloud(fx)
    srv = http.server.ThreadingHTTPServer(("localhost", PORT + 1), functools.partial(Quiet, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    got = []
    try:
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.add_init_script(TS.signin_script(fx, "localStorage.setItem('fincom:newlook:support@example.com', 'on');"))
        ctx.route("https://*.supabase.co/**", cloud.route)
        ctx.route("https://*.sentry.io/**", lambda r: r.fulfill(status=200, body="{}"))
        ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(spec["LATEST"])))
        ctx.route("http://127.0.0.1:*/**", TS.bridges("own253"))
        pg.goto("http://localhost:%d/#/today" % (PORT + 1), wait_until="domcontentloaded", timeout=120000)
        pg.wait_for_function(spec["READY"], timeout=120000)
        pg.wait_for_function("() => typeof LinkRec === 'object' && LinkRec.ready() && typeof TLight === 'object' && (TLight.st.devs || []).length > 0", timeout=90000)
        pg.click("#side [data-side=\"Clients' books\"]"); pg.wait_for_timeout(12000)
        pg.evaluate(WATCH)
        cdp = ctx.new_cdp_session(pg)
        for k in range(TRIES):
            pg.evaluate(TAKE)
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
            try: pg.evaluate("() => { TLight.st.at = 0; TLight.st.busy = false; return TLight.refresh(); }"); pg.wait_for_timeout(4000)
            finally: cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
            # the answer's own work: the script entered where the answer's text was read (Cloud.readText's continuation,
            # what the report named), in the frames of the next 4 s
            lf = pg.evaluate(TAKE); ans = [x[0] for f in lf for x in f["sc"] if re.search(r"read\.then|Promise\.resolve|Response\.(json|text)", str(x[1]))]
            got.append(max(ans + [0]))
            print("    try %d: the computers read again at %gx: the answer's script %s ms; longest frame %d ms %s" % (k + 1, CPU, ans, longest(lf), json.dumps(top(lf, 2))))
            if got[-1] <= REFRESH_MS: break
            pg.wait_for_timeout(2000)
        where = pg.evaluate("() => S.view + '/' + S.homeTab")
        nco = pg.evaluate("() => [(TLight.st.cos || []).filter(c => c.client_id).length, Object.keys(TLight.st.by || {}).length, (TLight.st.devs || []).reduce((n, d) => n + ((((d.info || {}).beat || {}).companies) || []).length, 0)]")
        ok(where == "home/tally" and nco[0] >= N and nco[1] >= N and nco[2] >= N + M, "the Tally page; %d linked companies, the Clients column for %d clients, %d companies in the computers' beats" % tuple(nco))
        ok(0 < min(got) <= REFRESH_MS, "the computers read again (tally_devices) at %gx: the work run on the answer within %d ms (best %d ms; every try %s)" % (CPU, REFRESH_MS, min(got), got))
        # the same answers as worked out afresh: every computer's beat copied (new arrays, nothing kept for them)
        same = pg.evaluate("""() => { const cos = (TLight.st.cos || []).filter(c => c.client_id), devs = TLight.st.devs, now = Date.now(), a = JSON.stringify(TLight.work(cos, devs, now));
          const keep = TLight.st.devs; TLight.st.devs = JSON.parse(JSON.stringify(keep)); let b; try { b = JSON.stringify(TLight.work(cos, TLight.st.devs, now)); } finally { TLight.st.devs = keep; }
          const sv = cos.slice(0, 50).map(c => { const s = tallyServe(LinkRec.nameOf(c.rec) || c.company, {rec: c.rec, device: c.device_id}); return s ? s.dev.id + '|' + s.id + '|' + s.how : ''; });
          return {same: a === b, n: a.length, served: sv.filter(Boolean).length}; }""")
        ok(same["same"] and same["n"] > 1000 and same["served"] > 0, "the Clients column the same as worked out afresh (%s)" % same)
        ctx.close()
    finally:
        srv.shutdown()

root = tempfile.mkdtemp(prefix="hangs1212-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://localhost:%d/review/" % PORT
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192", "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"])
        if "A" in PARTS: part_a(br, base)
        if "B" in PARTS: part_b(br, base)
        if "C" in PARTS: part_c(br, base)
        if "D" in PARTS: part_d(br)
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
