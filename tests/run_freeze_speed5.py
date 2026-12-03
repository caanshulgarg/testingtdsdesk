"""python3 tests/run_freeze_speed5.py - the "Page blocked" freeze of 03-Dec-2026 on staging d5e86f9b5 (next-fix-freezes-5).

The report: a client pressed in the client switcher (ui_el button[data-side-client]) from a client's Books page (route
client/books): one frame of 2,046 ms, all script. Reproduced here with run_freeze_speed4.py's made-up firm (the
fixture's large books: 51,758 entries; 410 clients; 2,500 bills on the large client; 3,000 bank lines) at a 4x slower CPU:
a client sitting on its Books page, then the large client chosen in the switcher. Leaving a client's Books page leaves
that client's books open (S.books); the large client's books are then opened again, and the first drawing worked out
their ledger masters (Ledgers.books, src/js/58), which matched every draft to its ledgers in ONE task (ledgersChanged ->
billAutoAll, src/js/24): 1.2-2.1 s here before, on every Books tab. Yesterday's fix (billAutoAllSoon, run_freeze_speed4)
matched them a part a task when the books opened, but this second, whole matching came right after it. Opening the
client from its Overview or Bank (S2 of run_freeze_speed4) kept the large client's books open, so the masters were not
worked out again and it never showed. Now that matching is a part a task too (ledgersChanged's soon: billAutoAllSoon).
Made-up data only. Checks:
  E1. every draft's party and expense ledgers, how they were found and the supplier's history: ledgersChanged with soon
      (a part a task) as ledgersChanged without it (all at once, the code before), on the same drafts; and Client setup's
      ledgers the same after each;
  E3. Client setup's ledgers matched (autoMapCompanyLedgers, now with the ledgers' answers kept for the call, Ledgers.run)
      as without (the code before), from a copy of the client with its GST, TDS and round-off ledgers emptied;
  E2. after the switch from another client's Books page has settled: every draft as billAutoAll (all at once) gives it
      from the same start, nothing left for ledgersChanged without soon to change (Client setup, bank lines, drafts),
      every client's counts as refreshStats gives them, the large client open on its Overview, not loading;
  S1-S3. from another client's Books page (From Tally, TDS, GST) the large client chosen in the switcher: the longest frame
      within SWITCH_MS (default 400; 1.2-2.1 s before), each tried up to 3 times, the best kept, every try said.
Told, not checked: the longest frame when the switcher itself is opened from the large client's Books page.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_freeze_speed5.py"""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FREEZE_PORT") or 8425)
CPU = float(os.environ.get("FREEZE_CPU") or 4)
SWITCH_MS = int(os.environ.get("SWITCH_MS") or 400)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

root = tempfile.mkdtemp(prefix="freeze5-")
os.symlink(os.path.abspath(SITE), os.path.join(root, "site"))
big = os.environ.get("BIG_DIR")
if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
    big = os.path.join(root, "bigxml")
    subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
# the made-up firm of run_freeze_speed4.py (its seeding, word for word)
def part(f, name):
    return open(os.path.join(HERE, f)).read().split(name + ' = """', 1)[1].split('"""', 1)[0]
SEED = part("run_hang_gst_year.py", "SEED").replace("\\\\", "\\")
BILLS_JS = part("run_freeze_speed.py", "BILLS_JS")
MORE, BANK_JS, LOAF = part("run_freeze_speed4.py", "MORE"), part("run_freeze_speed4.py", "BANK_JS"), part("run_freeze_speed4.py", "LOAF")
F = '["partyLedger", "partyFrom", "partyNote", "partyAuto", "partyFromTally", "partyHist", "expenseLedger", "expenseFrom", "expenseAuto"]'
# the drafts as the matching found them before it ran (and what is read back), Client setup's ledgers and the bank lines
HELP = """() => { const F = %s;
  window.__f5 = {
    drafts: (cid) => Object.values(D(cid).entries).filter(e => e.status === "draft").sort((a, b) => a.id < b.id ? -1 : 1),
    read: (es) => es.map(e => JSON.stringify(F.map(k => e[k] === undefined ? null : e[k]))),
    // (as run_freeze_speed4's: each draft's fields as first seen here, then what the matching finds taken away)
    base: new Map(),
    reset: (es) => { const B = window.__f5.base; es.forEach(e => { if (!B.has(e.id)) B.set(e.id, JSON.stringify(F.map(k => e[k])));
      const v = JSON.parse(B.get(e.id)); F.forEach((k, i) => { if (v[i] === null || v[i] === undefined) delete e[k]; else e[k] = v[i]; });
      delete e.partyHist; delete e.partyFrom; delete e.expenseFrom; e.partyAuto = true; e.expenseAuto = true; e.partyLedger = ""; e.expenseLedger = ""; }); },
    co: (cid) => { const c = Object.assign({}, CO(cid)); delete c.stats; delete c.updatedAt; return JSON.stringify(c); },
    bank: (cid) => S.bank && S.bank.cid === cid ? JSON.stringify(S.bank.rows.map(r => [r.id, r.state, r.ledger || "", !!r.userSet, r.source || ""])) : "",
    same: (a, b) => { let n = 0; const diff = []; a.forEach((x, i) => { if (x === b[i]) n++; else if (diff.length < 2) diff.push([i, x.slice(0, 160), String(b[i]).slice(0, 160)]); }); return {n, diff}; },
  }; }""" % F
# E1: ledgersChanged with soon (a part a task) against ledgersChanged without it (the code before: all at once)
SAME_SOON = """async (cid) => { const f = window.__f5, es = f.drafts(cid);
  f.reset(es); Ledgers.ver++;
  const t0 = performance.now(); ledgersChanged(cid); const oldMs = performance.now() - t0;
  const was = f.read(es), co0 = f.co(cid), bk0 = f.bank(cid);
  f.reset(es); Ledgers.ver++;
  const orig = window.billAutoAllSoon; let p = null, calls = 0;
  window.billAutoAllSoon = function(c){ calls++; return (p = orig.apply(this, arguments)); };
  // (the stand-in stays until the parts end: billAutoAllSoon keeps its run on the function its name gives)
  let syncMs = 0;
  try { const t1 = performance.now(); ledgersChanged(cid, true); syncMs = performance.now() - t1; if (p) await p; } finally { window.billAutoAllSoon = orig; }
  const now = f.read(es), s = f.same(was, now);
  return {n: es.length, same: s.n, diff: s.diff, calls, co: co0 === f.co(cid), bank: bk0 === f.bank(cid), bankRows: bk0 ? JSON.parse(bk0).length : 0,
    party: es.filter(e => e.partyLedger).length, hist: es.filter(e => e.partyHist).length, exp: es.filter(e => e.expenseFrom).length, oldMs: Math.round(oldMs), syncMs: Math.round(syncMs)}; }"""
# E2: after the switch settled, against billAutoAll (all at once) from the same start, and nothing left to change
AFTER = """(cid) => { const f = window.__f5, es = f.drafts(cid), now = f.read(es), co0 = f.co(cid), bk0 = f.bank(cid);
  // nothing left for the matching of before to change
  const mapped = ledgersChanged(cid), again = f.read(es), left = f.same(now, again);
  const leftCo = co0 === f.co(cid), leftBank = bk0 === f.bank(cid);
  // billAutoAll from the start the switch had
  f.reset(es); Ledgers.ver++; billAutoAll(cid); const ref = f.read(es), s = f.same(ref, now);
  return {n: es.length, same: s.n, diff: s.diff, left: left.n, leftDiff: left.diff, mapped: (mapped || []).length, leftCo, leftBank,
    party: es.filter(e => e.partyLedger).length, view: [S.coId === cid, S.view + "/" + S.tab, !!(S.books && S.books.cid === cid && !S.books.loading)]}; }"""
# E3: Client setup's ledgers matched with the ledgers' answers kept for the call (Ledgers.run) as without (the code before),
# from a copy of the client with its GST, TDS and round-off ledgers emptied (so each has to be found)
AUTOMAP = """(cid) => { if (typeof autoMapCompanyLedgersNow !== "function") return {err: "no autoMapCompanyLedgersNow"};
  const blank = () => { const c = JSON.parse(JSON.stringify(CO(cid))); c.gst = {}; c.tdsLedgers = {}; c.roundOff = ""; delete c.choices; return c; };
  const a = blank(), b = blank(); Ledgers.ver++;
  const t0 = performance.now(), ca = autoMapCompanyLedgersNow(a), oldMs = performance.now() - t0;
  const t1 = performance.now(), cb = autoMapCompanyLedgers(b), newMs = performance.now() - t1;
  const J = (x) => JSON.stringify(x, (k, v) => k === "at" ? undefined : v);   // (a guess's time apart)
  return {n: ca.length, same: J(ca) === J(cb) && J(a) === J(b), diff: J(a) === J(b) ? "" : [J(a).slice(0, 200), J(b).slice(0, 200)], oldMs: Math.round(oldMs), newMs: Math.round(newMs),
    found: Object.values(b.gst).filter(Boolean).length + Object.values(b.tdsLedgers).filter(Boolean).length}; }"""
STATS = "() => Object.keys(S.companies).sort().map(id => { const s = Object.assign({}, S.companies[id].stats || {}); delete s.updatedAt; return id + ':' + JSON.stringify(Object.keys(s).sort().map(k => [k, s[k]])); })"

def best(pg, cdp, act, wait, limit, tries=3, before=None):
    got = []
    for k in range(tries):
        if before: before(k)
        pg.evaluate("() => { window.__lf = []; }")
        if CPU > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        act(k); pg.wait_for_timeout(wait)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        lf = sorted(pg.evaluate("window.__lf.splice(0)"), key=lambda x: -x["d"])
        got.append((lf[0]["d"] if lf else 0, lf[:1]))
        if got[-1][0] <= limit: break
    b = min(got, key=lambda x: x[0])
    return b[0], [g[0] for g in got], b[1]

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"]); ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused")); cdp = ctx.new_cdp_session(pg)
        pg.goto("http://localhost:%d/site/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(1500); cid = seed["cid"]
        n = pg.evaluate(MORE, 410); pg.wait_for_timeout(800)
        nb = pg.evaluate(BILLS_JS, 2500); pg.evaluate("() => { refreshStats(S.books.cid); render(); }"); pg.wait_for_timeout(1000)
        nk = pg.evaluate(BANK_JS, 3000)
        pg.evaluate("() => saveBooks()"); pg.wait_for_timeout(1500)
        ok(seed["n"] > 50000 and n > 410 and nb == 2500 and nk == 3000, "made-up data: %d entries in the books, %d clients, %d bills, %d bank lines" % (seed["n"], n, nb, nk))
        pg.evaluate(HELP)
        big = pg.evaluate("(cid) => CO(cid).name", cid)
        other = pg.evaluate("() => Object.values(S.companies).find(c => /Client 001/.test(c.name)).id")
        # ---- E1: on the large client's Overview, its books' masters the ledger list (as run_freeze_speed4's E2; the Bank page's
        # made-up list of 122 ledgers, once loaded, would be the list instead and find no expense ledger)
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(4000)
        a = pg.evaluate(SAME_SOON, cid)
        ok(a["n"] > 1500 and a["same"] == a["n"] and a["calls"] == 1 and a["co"] and a["bank"] and a["party"] > 1000 and a["hist"] > 100 and a["exp"] > 100,
           "E1. ledgersChanged a part a task as all at once: %d of %d drafts the same (%d with a party ledger, %d with Tally's history, %d with an expense ledger found); Client setup the same %s, %d bank lines the same %s; drafts matched a part a task %s time(s) (all at once %d ms, its own task now %d ms)%s"
           % (a["same"], a["n"], a["party"], a["hist"], a["exp"], a["co"], a["bankRows"], a["bank"], a["calls"], a["oldMs"], a["syncMs"], "" if not a["diff"] else " differ: %s" % a["diff"]))
        m = pg.evaluate(AUTOMAP, cid)
        ok(not m.get("err") and m["same"] and m["n"] > 0 and m["found"] > 0, "E3. Client setup's ledgers matched with the ledgers' answers kept for the call as without: the same %s (%s changes, %s ledgers found; without %s ms, with %s ms)%s"
           % (m.get("same"), m.get("n"), m.get("found"), m.get("oldMs"), m.get("newMs"), " (%s)" % m["err"] if m.get("err") else "") + (" differ: %s" % m["diff"] if m.get("diff") else ""))
        # ---- S1-S3: from another client's Books page, the large client chosen in the switcher
        def open_sw():
            if pg.is_visible('#side button[data-side-client]'): pg.click('#side button[data-side-client]')
            else: pg.evaluate("() => openSwitcher()")
        def from_books(tab):
            def before(k):
                pg.keyboard.press("Escape")
                pg.evaluate("(c) => { if (S.coId !== c) openCompany(c); }", other); pg.wait_for_timeout(2500)
                pg.evaluate("([c, t]) => Route.apply('#/c/' + c + '/books/' + t)", [other, tab]); pg.wait_for_timeout(5000)
                open_sw(); pg.wait_for_timeout(1000)
            return before
        def pick(k): pg.click('#modal .swlist li:has-text("%s")' % big)
        for name, tab in [("S1", "import"), ("S2", "tds"), ("S3", "gst")]:
            pg.evaluate(LOAF)
            ms, tries, worst = best(pg, cdp, pick, 9000, SWITCH_MS, before=from_books(tab))
            where = pg.evaluate("() => [S.view + '/' + S.tab, S.books && S.books.cid === S.coId && !S.books.loading]")
            ok(ms <= SWITCH_MS and where[1], "%s. from another client's Books page (%s), the large client chosen in the switcher at a %gx slower CPU: the longest frame %d ms (at most %d; 1.2-2.1 s before), tries %s %s; open %s"
               % (name, tab, CPU, ms, SWITCH_MS, tries, worst, where))
        # ---- E2: what the last switch left, once its background work ended
        pg.wait_for_timeout(6000)
        st0 = pg.evaluate(STATS); pg.evaluate("() => Object.keys(S.companies).forEach(id => refreshStats(id))"); st1 = pg.evaluate(STATS)
        e = pg.evaluate(AFTER, cid)
        ok(e["same"] == e["n"] and e["n"] > 1500 and e["party"] > 100, "E2. after the switch: every draft as billAutoAll gives it from the same start (%d of %d the same, %d with a party ledger)%s" % (e["same"], e["n"], e["party"], "" if not e["diff"] else " differ: %s" % e["diff"]))
        ok(e["left"] == e["n"] and e["mapped"] == 0 and e["leftCo"] and e["leftBank"], "    nothing left for the matching of before to change: drafts %d of %d, Client setup %s (%d mapped), bank lines %s%s" % (e["left"], e["n"], e["leftCo"], e["mapped"], e["leftBank"], "" if not e["leftDiff"] else " differ: %s" % e["leftDiff"]))
        ok(st0 == st1, "    every client's counts as refreshStats gives them (%d clients, %d differ)" % (len(st1), sum(1 for x, y in zip(st0, st1) if x != y)))
        ok(e["view"][0] and e["view"][1] == "company/dash" and e["view"][2], "    the large client open on its Overview, its books open: %s" % e["view"])
        # ---- told, not checked: the switcher opened from the large client's Books page
        def to_books(k):
            pg.keyboard.press("Escape"); pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/books/import')", cid); pg.wait_for_timeout(4000)
        s4, tries, worst = best(pg, cdp, lambda k: open_sw(), 2000, 0, tries=2, before=to_books)
        print("  (told) the switcher opened from the large client's Books page: the longest frame %d ms at a %gx slower CPU, tries %s %s" % (s4, CPU, tries, worst))
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
