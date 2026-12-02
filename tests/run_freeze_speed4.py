"""python3 tests/run_freeze_speed4.py - the "Page blocked" freezes of 02-Dec-2026 on release c19ee56d4 (next-fix-freezes-4).

Reproduced here with a made-up firm (the fixture's large books: 51,758 entries; 410 clients with counts; 2,500 bills on the
large client; 3,000 bank lines in three statements, with written rules and suggestions) at a 4x slower CPU:
1/2. Bank, after ✓ (last_ui accept) or one of Arc's buttons (last_ui arc), 2.1-2.2 s in IDBRequest.onsuccess (legacy.js
   char 576,555: BankDB.get's answer): a bank record coming back live (Realtime gives every computer each saved row, the
   saver's too; a colleague's change, or this computer's own save with a change made since) was applied by cloudApplyNow,
   which (a) wrote out every record of the firm (stableStr) to compare the few coming in, (b) read the open statement
   again drawing the page three times in that task (the "loading" page, the whole table and its style, once more), and
   (c) counted every client's bills again (refreshStats x 410). Here 2.2 s before. Now: only the records coming in are
   written out; the statement is read again quietly and drawn once after; the counts of a client whose bank or sales
   records came in (they are counts of its bills) and of every other client a few clients a task after.
3. A client opened from the switcher (last_ui side-client; the tag named React's click handler BM, the longest script
   WITH a file: the long one had none), 2.0-2.1 s: the task finishing the books' opening (usageSoon's setTimeout, a native
   resolver, so no file) matched every draft's ledgers (billAutoAll): each supplier asked went through all 51,758 entries
   again (Ledgers.vouchers) and its history twice a draft (partyExpensesFromTally). 1.4-3.6 s here before. Now the entries
   are put under each ledger they name once, the history worked out once a supplier in a run, and the drafts are matched a
   part a task after the books are drawn (billAutoAllSoon), the same answers.
5. Bank from the sidebar (last_ui bar): the statement's first drawing; its parts measured and set values on <html> one
   after the other, each read after a value set working out the whole page's style again. The table's box and the bar's
   height are now set at the frame's start. Told here, not checked: 1.5-1.9 s here (2.2 s before).
Made-up data only. Checks:
  E1. Ledgers.vouchers as before (a copy of it here) for every ledger of the books: the same entries in the same order;
  E2. every draft's party and expense ledgers, how they were found and the supplier's history, from billAutoAllSoon as
      from billAutoAll with the copies of Ledgers.vouchers and partyExpensesFromTally before;
  E3. a colleague's change of the open statement coming in live: taken (the line, the page's tab, its rows kept), and
      every client's counts, once the others are counted, as refreshStats gives them; this computer's own save coming
      back unchanged takes nothing;
  S1. that change coming in on the Bank page: the longest frame within ECHO_MS (default 400; 2.2 s before);
  S2. the large client opened from the switcher, its books opened again: the longest frame within OPEN_MS (default 450;
      1.4-3.6 s before).
Each timing tried up to 3 times, the best kept (a shared machine), every try said.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_freeze_speed4.py"""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FREEZE_PORT") or 8424)
CPU = float(os.environ.get("FREEZE_CPU") or 4)
ECHO_MS = int(os.environ.get("ECHO_MS") or 400)
OPEN_MS = int(os.environ.get("OPEN_MS") or 450)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

root = tempfile.mkdtemp(prefix="freeze4-")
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
SEED = open(os.path.join(HERE, "run_hang_gst_year.py")).read().split('SEED = """', 1)[1].split('"""', 1)[0].replace("\\\\", "\\")
BILLS_JS = open(os.path.join(HERE, "run_freeze_speed.py")).read().split('BILLS_JS = """', 1)[1].split('"""', 1)[0]
MORE = """(n) => { for (let i = 0; i < n; i++){ const o = newCompany({name: "ZZ Made Up Client " + String(i).padStart(3, "0") + (i % 3 ? " Traders" : " Pvt Ltd"), gstin: ""}); S.companies[o.id] = o; D(o.id).loaded = true;
  o.stats = {drafts: i % 5, check: i % 7, records: 10}; } render(); return Object.keys(S.companies).length; }"""
# three made-up statements (the last opened the largest), written rules (half of them set lines ready, half suggest)
BANK_JS = """async (N) => { const cid = S.books.cid, c = CO(cid); c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}, {id: "a2", bank: "HDFC", acct: "7781", ledger: "HDFC Bank"}];
  const pl = Object.keys(S.books.ledInfo).filter(n => Ledgers.cls(cid, n) === "party").slice(0, 120);
  const states = ["attention", "suggested", "attention", "ready", "suggested", "ready", "sent", "ready", "suggested", "attention"];
  const parts = [[N * 0.2 | 0, "a2"], [N * 0.3 | 0, "a1"], [N * 0.5 | 0, "a1"]], stmts = []; let k0 = 0;
  for (const [n, acct] of parts){ let bal = 2500000; const sid = "s" + (stmts.length + 1);
    const rows = Array.from({length: n}, (_, j) => { const i = k0 + j, out = i % 3 !== 1, amt = [2000, 28788, 2970, 1000, 100000, 5.9, 16200, 1482][i % 8] * (1 + (i % 5) / 10), p = pl[i % pl.length];
      bal += out ? -amt : amt; const st = states[i % states.length];
      const d = new Date(Date.UTC(2026, 3, 1) + Math.floor(j / 8) * 86400000).toISOString().slice(0, 10);
      return {id: "r" + i, fp: "fp" + i, date: d, debit: out ? r2(amt) : 0, credit: out ? 0 : r2(amt), bal: r2(bal),
        narr: (out ? "UPI/DR/" : "NEFT CR ") + p + "/UTR" + (100000 + i) + "/PAYMENT FOR INVOICE " + i, dec: {name: p, mode: out ? "UPI" : "NEFT", utr: "UTR" + (100000 + i)},
        ledger: st === "attention" ? "" : p, state: st, source: st === "suggested" ? (i % 2 ? "rule" : "party") : undefined, tally: st === "sent" ? {guid: "g" + i} : undefined, balOk: true,
        why: st === "attention" ? ["No ledger found for this party."] : []}; });
    k0 += n;
    stmts.push({id: sid, acctId: acct, bank: acct === "a1" ? "ICICI" : "HDFC", acct: acct === "a1" ? "0214" : "7781", from: rows[0].date, to: rows[n - 1].date, opening: 2500000, closing: bal, totDr: 0, totCr: 0, n});
    await BankDB.set("stmt:" + cid + ":" + sid, rows); }
  await BankDB.set("stmts:" + cid, stmts);
  await BankDB.set("ledgers:" + cid, {list: pl.map((n) => ({name: n, group: "Sundry Creditors"})).concat([{name: "ICICI Bank", group: "Bank Accounts"}, {name: "HDFC Bank", group: "Bank Accounts"}]), importedAt: new Date().toISOString(), live: true});
  const wr = pl.slice(0, 50).map((p, i) => newRule({id: "zr" + i, name: "zz rule " + i, when: {text: [{op: "has", v: p.toLowerCase().split(" ").slice(0, 2).join(" ")}], dir: i % 3 ? "out" : "any", amtMin: "", amtMax: "", modes: [], acNo: "", account: "any", from: "", to: ""},
    then: {action: "set", ledger: p, kind: "", vtype: "", tdsNature: "", tdsAtPay: false, splits: [], narr: "", ready: i % 2 === 0}}));
  await BankDB.set("wrules:" + cid, wr);
  return k0; }"""
LOAF = """() => { window.__lf = []; if (window.__lfo) return; window.__lfo = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({d: Math.round(e.duration),
  s: (e.scripts || []).map((x) => [Math.round(x.duration), String(x.sourceURL || '').split('/').pop().split('?')[0], x.sourceFunctionName || '', x.invoker || '']).filter((x) => x[0] > 30).slice(0, 4)})));
  window.__lfo.observe({type: 'long-animation-frame'}); }"""
# E1: Ledgers.vouchers before (a copy), against the one now, for every ledger of the books
SAME_V = """(cid) => { const bk = S.books, t = new Date(Date.now() - 2 * 365 * 86400000), since = t.getFullYear() + String(t.getMonth() + 1).padStart(2, "0") + String(t.getDate()).padStart(2, "0");
  const old = (ledger) => { const key = normName(ledger); return bk.vouchers.filter(v => !v.cancel && !v.opt && String(v.date) >= since && (v.ent || []).some(e => normName(e.l) === key)).map(v => ({date: String(v.date), no: v.no || "", narr: v.narr || "", type: v.type || "", ent: v.ent || []})); };
  const names = Object.keys(bk.ledInfo || {}).concat(["zz none such", "Zz None Such.", "ICICI Bank"]);
  let same = 0, n = 0, found = 0; const diff = [];
  names.forEach(l => { n++; const a = JSON.stringify(Ledgers.vouchers(cid, l)), b = JSON.stringify(old(l)); if (a === b) same++; else if (diff.length < 2) diff.push([l, a.length, b.length]); if (b !== "[]") found++; });
  return {n, same, found, diff}; }"""
# E2: every draft's ledgers from billAutoAllSoon as from billAutoAll with the copies of before
FIELDS = '["partyLedger", "partyFrom", "partyNote", "partyAuto", "partyFromTally", "partyHist", "expenseLedger", "expenseFrom", "expenseAuto"]'
SAME_AUTO = """async (cid) => { const F = %s, es = Object.values(D(cid).entries).filter(e => e.status === "draft");
  const base = new Map(es.map(e => [e, JSON.stringify(F.map(k => e[k]))]));
  const reset = () => { es.forEach(e => { const v = JSON.parse(base.get(e)); F.forEach((k, i) => { if (v[i] === null || v[i] === undefined) delete e[k]; else e[k] = v[i]; }); delete e.partyHist; delete e.partyFrom; delete e.expenseFrom; e.partyAuto = true; e.expenseAuto = true; e.partyLedger = ""; e.expenseLedger = ""; }); Ledgers.ver++; };
  const read = () => es.map(e => JSON.stringify(F.map(k => e[k] === undefined ? null : e[k])));
  // before: Ledgers.vouchers (every entry gone through for each ledger asked) and partyExpensesFromTally (no run memo)
  const bk = S.books, t = new Date(Date.now() - 2 * 365 * 86400000), since = t.getFullYear() + String(t.getMonth() + 1).padStart(2, "0") + String(t.getDate()).padStart(2, "0"), vc = new Map();
  const oldV = function(c, ledger){ if (!ledger) return null; const key = normName(ledger); if (vc.has(key)) return vc.get(key);
    const out = bk.vouchers.filter(v => !v.cancel && !v.opt && String(v.date) >= since && (v.ent || []).some(e => normName(e.l) === key)).map(v => ({date: String(v.date), no: v.no || "", narr: v.narr || "", type: v.type || "", ent: v.ent || []})); vc.set(key, out); return out; };
  const oldPx = function(partyLedger, c){ c = c || S.coId; const vs = partyLedger ? Ledgers.vouchers(c, partyLedger) : null; if (!vs) return null;
    const key = normName(partyLedger), count = {}; let bills = 0;
    vs.forEach(v => { const mine = (v.ent || []).filter(e => normName(e.l) === key); if (!mine.length || !(mine.reduce((x, e) => x + num(e.a), 0) > 0)) return; bills++; const seen = new Set();
      (v.ent || []).forEach(e => { if (!(num(e.a) < 0) || normName(e.l) === key || isTaxLike(e.l) || seen.has(e.l)) return; const cl = Ledgers.cls(c, e.l);
        if (cl ? !["expense", "asset"].includes(cl) : NOT_EXPENSE.test(((ledgerInfo(e.l) || {}).group) || "")) return; seen.add(e.l);
        const x = count[e.l] || (count[e.l] = {ledger: e.l, n: 0, amount: 0, amts: [], narr: []}); x.n++; x.amount = r2(x.amount + Math.abs(num(e.a))); x.amts.push(Math.abs(num(e.a))); if (v.narr && x.narr.length < 12) x.narr.push(v.narr); }); });
    const all = Object.values(count).sort((x, y) => y.n - x.n || y.amount - x.amount); return {at: new Date().toISOString(), bills, all, top: all.slice(0, 4).map(t => ({ledger: t.ledger, n: t.n, amount: t.amount}))}; };
  reset();
  const nv = Ledgers.vouchers, npx = window.partyExpensesFromTally; Ledgers.vouchers = oldV; window.partyExpensesFromTally = oldPx;
  let nOld = 0; const t0 = performance.now();
  try { Ledgers.run(() => Object.values(D(cid).entries || {}).forEach(e => { if (e.status === "draft" && billAutoLedgers(e, cid)) nOld++; })); } finally { Ledgers.vouchers = nv; window.partyExpensesFromTally = npx; }
  const oldMs = performance.now() - t0, was = read();
  reset();
  if (typeof billAutoAllSoon !== "function") return {err: "no billAutoAllSoon", n: es.length};
  const t1 = performance.now(), nNew = await billAutoAllSoon(cid), newMs = performance.now() - t1, now = read();
  let same = 0; const diff = [];
  was.forEach((x, i) => { if (x === now[i]) same++; else if (diff.length < 2) diff.push([es[i].id, x.slice(0, 160), now[i].slice(0, 160)]); });
  return {n: es.length, same, diff, nOld, nNew, hist: es.filter(e => e.partyHist).length, exp: es.filter(e => e.expenseFrom).length, party: es.filter(e => e.partyLedger).length, oldMs: Math.round(oldMs), newMs: Math.round(newMs)}; }""" % FIELDS
# a colleague's change of the open statement (part 0), as Realtime brings it (or this computer's own save, unchanged)
ECHO = """(own) => { const b = B(), rows = b.rows.slice(0, CLOUD_CHUNK).map(r => JSON.parse(JSON.stringify(r)));
  const r = rows.filter(x => x.state === 'suggested' && !b.sticky.has(x.id))[own ? 0 : 1]; if (r && !own){ r.state = 'ready'; r.userSet = true; r.ledger = exactLedger(r.ledger) || r.ledger; }
  window.__echo = {kind: 'bank_rows', id: b.cid + ':' + b.cur + ':0', client_id: b.cid, data: {rows}, deleted: false, updated_at: new Date().toISOString(), updated_by: 'zz-colleague'};
  return r ? r.id : null; }"""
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
        ok(seed["n"] > 50000 and n > 410 and nb == 2500 and nk == 3000, "made-up data: %d entries in the books, %d clients, %d bills, %d bank lines in 3 statements" % (seed["n"], n, nb, nk))
        # ---- E1, E2
        v = pg.evaluate(SAME_V, cid)
        ok(v["same"] == v["n"] and v["found"] > 100, "E1. Ledgers.vouchers as before for every ledger of the books: %d of %d the same (%d with entries)%s" % (v["same"], v["n"], v["found"], "" if not v["diff"] else " differ: %s" % v["diff"]))
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(4000)
        a = pg.evaluate(SAME_AUTO, cid)
        ok(not a.get("err") and a["same"] == a["n"] and a["hist"] > 100 and a["exp"] > 100 and a["party"] > 1000,
           "E2. every draft's ledgers from billAutoAllSoon as from billAutoAll before: %s of %s the same (%s with a party ledger, %s with Tally's history, %s with an expense ledger found; before %s ms in one task, now %s ms in parts)%s"
           % (a.get("same"), a.get("n"), a.get("party"), a.get("hist"), a.get("exp"), a.get("oldMs"), a.get("newMs"), "" if not a.get("diff") else " differ: %s" % a["diff"]) + (" (%s)" % a["err"] if a.get("err") else ""))
        # ---- E3, S1: the Bank page, a colleague's change coming in live
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/bank')", cid); pg.wait_for_timeout(7000)
        pg.evaluate(LOAF)
        own = pg.evaluate(ECHO, True)
        took_own = pg.evaluate("() => cloudApply([window.__echo])")
        pg.wait_for_timeout(1500)
        state = {}
        def colleague(k):
            state["id"] = pg.evaluate(ECHO, False)
            pg.evaluate("() => { window.__view = [B().filter, B().limit, B().cur]; Live.rec('records', window.__echo); }")
        s1, tries, worst = best(pg, cdp, colleague, 6000, ECHO_MS)
        pg.wait_for_timeout(4000)   # the other clients' counts, a few a task
        got = pg.evaluate("(id) => { const r = B().rows.find(x => x.id === id); return {state: r && r.state, user: r && r.userSet, view: [B().filter, B().limit, B().cur], was: window.__view, loading: !!B().loading, shown: document.querySelectorAll('#app [data-accept], #app tbody tr').length}; }", state["id"])
        st0 = pg.evaluate(STATS); pg.evaluate("() => Object.keys(S.companies).forEach(id => refreshStats(id))"); st1 = pg.evaluate(STATS)
        ok(took_own == 0 and got["state"] == "ready" and got["user"] and got["view"] == got["was"] and not got["loading"] and got["shown"] > 20,
           "E3. a colleague's change coming in live: the line taken (%s, set by hand %s), the page as it was (%s), %d rows shown; this computer's own save coming back took %s" % (got["state"], got["user"], got["view"], got["shown"], took_own))
        ok(st0 == st1, "    every client's counts, once the others are counted, as refreshStats gives them (%d clients, %d differ)" % (len(st1), sum(1 for x, y in zip(st0, st1) if x != y)))
        ok(s1 <= ECHO_MS, "S1. that change on the Bank page at a %gx slower CPU: the longest frame %d ms (at most %d; 2.2 s before), tries %s %s" % (CPU, s1, ECHO_MS, tries, worst))
        # ---- S2: the large client opened from the switcher, after another (its books opened again)
        other = pg.evaluate("() => Object.values(S.companies).find(c => /Client 001/.test(c.name)).id")
        def away(k):
            pg.evaluate("(id) => openCompany(id)", other); pg.wait_for_timeout(5000)
            # (each try as the first opening of the day: the drafts' ledgers matched again, Ledgers.ver as when the ledgers come)
            pg.evaluate("() => { Ledgers.ver++; openSwitcher(); }"); pg.wait_for_timeout(1000)
        def open_big(k):
            pg.click('#modal .swlist li:has-text("ZZ BIG GST")')
        s2, tries, worst = best(pg, cdp, open_big, 9000, OPEN_MS, before=away)
        now = pg.evaluate("() => [S.coId === S.books.cid, S.view + '/' + S.tab, !S.books.loading]")
        ok(s2 <= OPEN_MS and now[0] and now[2], "S2. the large client opened from the switcher, its books opened again: the longest frame %d ms (at most %d; 1.4-3.6 s before), tries %s %s; open %s" % (s2, OPEN_MS, tries, worst, now))
        # ---- told, not checked: the Bank page from the sidebar
        def to_bank(k): pg.click('#side button[data-side="Bank"]')
        def from_dash(k): pg.evaluate("(cid) => { S.bank = null; Route.apply('#/c/' + cid + '/dash'); }", cid); pg.wait_for_timeout(5000)
        s5, tries, worst = best(pg, cdp, to_bank, 8000, 0, tries=2, before=from_dash)
        print("  (told) Bank from the sidebar: the longest frame %d ms at a %gx slower CPU (2.2 s before), tries %s %s" % (s5, CPU, tries, worst))
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
