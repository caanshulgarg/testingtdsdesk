"""python3 tests/run_bank_salary_stall.py - Sentry FINCOM-APP-STAGING-G, 15-Dec-2026 11:15:10 UTC, release fincom-app-3e93724e1
(the release that brought salary matching to the Bank page): "Page blocked", where "stall" (the hang watch's worker heard
nothing from the page for 6 s: app/src/hangWatch.js), route client/bank, ms 6009, last_ui nl-banktab, ui_s 0 (a tab of
the Bank page pressed in the second before the page went silent), no frame and no script named (the worker's report: the
page never came back to say what ran).

The cause (found here, made-up firm below, before the fix): after a reload (F5) on the Bank page the newest statement is
opened and suggested in parts (next-fix-bank-open, bankSuggestSoft), but the salary match's file asks for the client's
books (bankSalWant, src/js/22-bank-salary.js, from suggestAll's bankSalaryWant), and when they come the whole statement was
suggested again in ONE task, twice: by ledgersChanged (src/js/24: the books' ledger list is new; with the nearLedgers index
of every ledger built again) and by bankSalWant (the salary sheets are here), each then saved, and the page drawn with
every shown line's new ledger worked out for the new ledger list (NewLed.similar). At 4x: 1.3 s + 0.6 s of suggestAll for
1,500 lines, a task of 1.7-2.0 s; seconds on a bigger client, right after whatever the person pressed then (a tab of the
Bank page). An upload suggested its lines in one go too (1.0 s). Now a statement of more than 200 lines is suggested again
in parts (bankSuggestAgain -> bankSuggestSoft, saved once all are; an upload's in parts as it is read), and a drawing whose
ledger list is new and long leaves the new-ledger offers to NewLed.warm (in parts, then drawn).

In the built app (TDSDESK_SITE, default app/dist-test), made-up data only: a firm that runs payroll ("ZZ Payroll Works"):
books of NV (15,000) made-up entries and 4,188 ledgers (tests/mis_big_books.py's masters, Salary Payable among them),
salary sheets for six months (Jun-Nov 2026) of NE (30) employees kept with the books, Tally's payroll read (each month's
payroll entry keeps Salary Payable by employee), and three statements of NR (1,500) lines each, every fourth needing a
ledger, two of them holding each employee's salary payment of three months (90 lines). With the computer SPEED_CPU (4)
times slower, on each of these the statement's lines never suggested in one go (suggestAll's own run at most SYNC_MS,
150 ms: the cause; before the fix 1.3 s and 0.6 s in (1), 1.0 s in (3)) and no task over TASK_MS (650 ms; before the fix
1.7-2.0 s in (1), 1.1 s in (3)):
 (1) F5: the Bank page opened, the client's books coming BOOKS_MS (5 s) later (Books.load held by the test, as a slow read
     of a big client's books): the newest statement opened and suggested in parts, the books come (ledgersChanged), the
     salary match's file asked for them (bankSalWant), its lines suggested again, in parts, and saved; every salary line
     then Salary Payable with its employee-month, and so in this browser's store; the lines with no ledger offered a new
     one (NewLed, worked out in parts once the ledger list is new). The books' own opening goes on in the test's timer
     (no file): said, not checked; every script of the app's own: none over TASK_MS;
 (1b) the same with the books open and the salary match's own file SAL_MS (5 s) late (past the 3 s a suggestion waits);
 (2) another statement chosen (openStatement), its salary lines matched;
 (3) a big statement with salary payments uploaded (uploadStatements, a CSV of NR lines), its lines suggested in parts;
 (4) Confirm all suggestions (bankAcceptRows), then Post (postBankToTally, FinCom Bridge stood in for).
TASK_MS is 650, not run_bank_open_hang.py's 400: what is left of these paths at 4x is the Bank page's own drawing and its
layout (padForBars) and the CSV's reading, 0.3-0.5 s on this machine from one run to the next, none of it a suggestion.
Made-up data only. STALL_PORT (8627), SPEED_CPU, TASK_MS, NV, NR, NE, BIG_DIR (a folder with mis_big_books.py's Master.xml
and DayBook.xml), STALL_PROFILE=1 (where the time of the long tasks went).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_salary_stall.py"""
import os, sys, time, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STALL_PORT") or 8627)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = int(os.environ.get("TASK_MS") or 650)
# a suggestion of the statement's lines in one go (suggestAll's own run, not in parts): at most SYNC_MS
SYNC_MS = int(os.environ.get("SYNC_MS") or 150)
NV = int(os.environ.get("NV") or 15000)
NR = int(os.environ.get("NR") or 1500)
NE = int(os.environ.get("NE") or 30)
BOOKS_MS = int(os.environ.get("BOOKS_MS") or 5000)
SAL_MS = int(os.environ.get("SAL_MS") or 5000)
DELAY = {"ms": 0}
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        # (1b) the salary match's own file, held as on a slow line
        if DELAY["ms"] and "22-bank-salary" in self.path: time.sleep(DELAY["ms"] / 1000)
        return super().do_GET()

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the firm, its books with the salary sheets and Tally's payroll (kept in this browser's store as a save keeps them), and
# three statements (in the bank store); returns the CSV of a fourth statement, to upload
SEED = r"""async ([nv, nr, ne]) => {
  const c = newCompany({name: "ZZ Payroll Works", gstin: "07AAGCZ4827M1Z3"}); c.id = "cSal"; c.tallyName = "ZZ Payroll Works";
  c.bankAccounts = [0, 1, 2].map(i => ({id: "a" + i, bank: "Zeta Bank", acct: "00998877665" + i, last4: "665" + i, ledger: "Zeta Bank " + i}));
  c.payrollPayable = "Salary Payable";
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__big/Master.xml")), db = await Books.importDayBook(await get("/__big/DayBook.xml"));
  const out = [];
  for (let j = 0; out.length < nv; j++) for (const v of db.vouchers){ if (out.length >= nv) break; const w = j ? JSON.parse(JSON.stringify(v)) : v; if (j){ w.id = v.id + "-" + j; if (w.guid) w.guid = v.guid + "-" + j; } out.push(w); }
  // made-up employees: a first name and a surname each, a code, a net pay a month
  const FN = ["Kavita", "Arjun", "Meera", "Rohan", "Sanjay", "Leela", "Tarun", "Nisha", "Vikram", "Pooja", "Harish", "Divya", "Manoj", "Rekha", "Suresh", "Anita"];
  const SN = ["Rao", "Nair", "Pillai", "Mehta", "Das", "Iyer", "Kulkarni", "Bose", "Menon", "Joshi", "Shetty", "Gupta"];
  const emps = []; for (let i = 0; i < ne; i++) emps.push({name: FN[i % FN.length] + " " + SN[(i * 5 + Math.floor(i / FN.length)) % SN.length], code: "EMP" + String(101 + i), net: 21000 + ((i * 3917) % 40000) + (i % 3) * 0.5});
  const MONS = ["202606", "202607", "202608", "202609", "202610", "202611"], last = ym => ym.slice(0, 4) + "-" + ym.slice(4) + "-" + String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(4), 0)).getUTCDate());
  const netOf = (e, m) => Math.round((e.net + m * 250) * 100) / 100;
  const salary = []; MONS.forEach((ym, m) => emps.forEach(e => salary.push({name: e.name, code: e.code, pan: "", month: ym, date: last(ym), gross: netOf(e, m), tds: 0, profTax: 0, pf: 0, esi: 0, net: netOf(e, m), earn: {}, ded: {}, src: "sheet:r" + m})));
  const allocs = [], vouchers = {};
  MONS.forEach((ym, m) => { const g = "g-pr-" + ym, d = last(ym).replace(/-/g, ""); vouchers[g] = {alter: 1, day: d, type: "Payroll", no: String(m + 1), narr: ""};
    emps.forEach(e => { allocs.push({guid: g, day: d, head: "Salary Payable", employee: e.name, amt: netOf(e, m)}); allocs.push({guid: g, day: d, head: "Staff Salaries", employee: e.name, amt: -netOf(e, m)}); }); });
  const payroll = {book: "bk-1", at: new Date().toISOString(), employees: emps.map((e, i) => ({guid: "emp-" + i, name: e.name, parent: "", category: "", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: {"Salary Payable": {type: "", stat: "", it: ""}, "Staff Salaries": {type: "Earnings for Employees", stat: "", it: "Basic Salary"}}, allocs, pays: [], vouchers};
  const b = {cid: c.id, vouchers: out, challans: [], alloc: {}, meta: Object.assign({}, db.meta), ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans, salary, payroll};
  b.map = Books.mapLedgers(b.vouchers, {});
  await Books.saveHere(c.id, b);
  // the parties' names as the bank writes them (run_bank_open_hang.py's): the ledger's own, a letter changed, cut short, a
  // UPI handle, made up
  const parties = Object.keys(ms.info).filter(n => /Traders \d|Supplies \d/.test(n)).sort();
  const SY = ["ka", "ri", "mo", "ta", "ve", "lu", "si", "no", "pa", "de", "zo", "ha", "mi", "ru", "be", "fi", "go"];
  const word = n => { let s = ""; do { s += SY[n % SY.length]; n = Math.floor(n / SY.length); } while (n); return s.toUpperCase(); };
  const MW = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  // each employee's salary of three months, paid in the first days of the month after: [date, amount, narration]
  const pays = (mons) => { const p = []; mons.forEach(m => emps.forEach((e, i) => { const ym = MONS[m], nx = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(4), 1 + i % 5)).toISOString().slice(0, 10);
    p.push([nx, netOf(e, m), "NEFT DR-HDFC0001234-" + e.name.toUpperCase() + "-NETBANK, MUM-N" + (123456 + m * 100 + i) + "-SALARY " + MW[+ym.slice(4) - 1]]); })); return p; };
  const lines = (s, sal) => { const rows = [];
    for (let i = 0; i < nr; i++){
      const k = (i / 4 + s) % 6, led = parties[(i * 37 + s * 101) % parties.length].toUpperCase(), q = sal[Math.floor(i * sal.length / nr)];
      // (every n-th line a salary payment, in date order with the rest)
      if (sal.length && i % Math.floor(nr / sal.length) === 0 && Math.floor(i / Math.floor(nr / sal.length)) < sal.length){ const [d, amt, narr] = sal[Math.floor(i / Math.floor(nr / sal.length))]; rows.push({date: d, debit: amt, credit: 0, narr, open: true}); continue; }
      const d = (q ? q[0] : "2026-0" + (4 + i % 6) + "-01").slice(0, 8) + String(1 + i % 28).padStart(2, "0"), amt = 500 + ((i * 7919 + s * 13) % 90000) + (i % 4) * 0.25, open = i % 4 === 0;
      const party = k === 0 ? led : k === 1 ? led.slice(0, 3) + (led[3] === "A" ? "E" : "A") + led.slice(4) : k === 2 ? led.replace(/\s+/g, "").slice(0, 11) : word(i % 700 + 40) + " " + word((i * 7) % 300 + 20) + " TRADERS";
      const narr = k === 4 ? "UPI/" + (700000000 + i * 31 + s) + "/" + led.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14) + "@okzeta/PAYMENT" : "NEFT/N" + (900000 + i * 31 + s) + "/" + party + "/MADE UP";
      rows.push({date: d, debit: i % 3 ? amt : 0, credit: i % 3 ? 0 : amt, narr, open});
    }
    return rows; };
  const SAL = {0: pays([0, 1, 2]), 1: [], 2: pays([3, 4, 5])};
  const stmts = [], keys = {};
  for (let s = 0; s < 3; s++){
    const sid = "st" + s, rows = lines(s, SAL[s]).map((x, i) => ({id: sid + "-" + i, fp: "fp-sal-" + sid + "-" + i, date: x.date, debit: x.debit, credit: x.credit, balance: 0, narr: x.narr, dec: decodeNarr(x.narr, c.name),
      ledger: x.open ? "" : "Zeta Bank Charges", state: x.open ? "attention" : "ready", balOk: true, userSet: !x.open, why: []}));
    rows.forEach((r, i) => { keys["sal|" + sid + "|" + i] = sid; });
    stmts.push({id: sid, acctId: "a" + s, bank: "Zeta Bank", acct: "00998877665" + s, from: "2026-04-01", to: "2026-12-31", n: rows.length, fileName: "made-up-statement-" + s + ".csv", counts: countStates(rows)});
    await BankDB.set("stmt:" + c.id + ":" + sid, rows);
    if (s === 2) await BankDB.set("zz:st2", rows);
  }
  await BankDB.set("stmts:" + c.id, stmts); await BankDB.set("keys:" + c.id, keys);
  // a fourth statement, to upload: the same months' salary, another account (CSV as net banking gives it)
  const up = lines(5, pays([3, 4, 5])).sort((x, y) => x.date.localeCompare(y.date)); let bal = 9000000;
  const dmy = d => d.slice(8, 10) + "-" + d.slice(5, 7) + "-" + d.slice(0, 4);
  const csv = "Date,Narration,Withdrawal,Deposit,Balance\n" + up.map(x => { bal = Math.round((bal - x.debit + x.credit) * 100) / 100; return [dmy(x.date), '"' + x.narr.replace(/"/g, "") + '"', x.debit ? x.debit.toFixed(2) : "", x.credit ? x.credit.toFixed(2) : "", bal.toFixed(2)].join(","); }).join("\n") + "\n";
  return {n: out.length, sal: salary.length, csv}; }"""
# every frame over 50 ms and its scripts (as the hang watch reads them, app/src/hangWatch.js), and every task over 50 ms
WATCH = """() => { window.__lf = []; window.__lt = []; window.__sa = [];
  if (typeof suggestAll === 'function' && !suggestAll.__w){ const f = suggestAll; window.suggestAll = function (rows, o, go){ const t = performance.now();
    try { return f.apply(this, arguments); } finally { window.__sa.push([Math.round(performance.now() - t), (rows || []).length, !!go]); } }; window.suggestAll.__w = 1; }
  if (window.__o) return; window.__o = 1;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration < 50) return; window.__lf.push({d: Math.round(e.duration),
    sc: e.scripts.map((x) => [Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '', (x.sourceURL || '').split('/').pop().split('?')[0]])}); })).observe({type: 'long-animation-frame'});
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask'}); }"""
# the page's salary lines: [lines, with an employee-month, of them Salary Payable]
SAL = """() => { const b = B(), s = (b && b.rows || []).filter((r) => /-SALARY [A-Z]{3}$/.test(r.narr || ''));
  return [s.length, s.filter((r) => r.sal && (r.sal.keys || []).length).length, s.filter((r) => r.ledger === 'Salary Payable').length]; }"""
# done: (wait) holds, the books not loading, no suggestion run going, for 1.5 s on end
UNTIL = """async (wait) => { const t0 = performance.now(), f = (0, eval)(wait); let calm = 0;
  while (performance.now() - t0 < 180000){ await new Promise((r) => setTimeout(r, 100));
    const b = B(), on = !!(b && !b.loading && !b.sugRun && !(S.books && S.books.loading) && !(b.busy || '').trim() && f());
    calm = on ? calm + 100 : 0; if (calm >= 1500) return Math.round(performance.now() - t0); }
  return -1; }"""

FN = os.environ.get("STALL_FN")
def profile_top(prof, n=int(os.environ.get("STALL_TOP") or 14)):
    # (as run_bank_open_hang.py) the samples split into tasks at the idle ones; for each long task, its functions
    nodes = {x["id"]: x for x in prof["nodes"]}; parent = {}
    for x in prof["nodes"]:
        for c in x.get("children") or []: parent[c] = x["id"]
    name = lambda f: "%s %s:%d:%d" % (f["functionName"] or "(anon)", f["url"].rsplit("/", 1)[-1].split("?")[0], f["lineNumber"], f["columnNumber"])
    dt = prof.get("timeDeltas") or []; smp = prof.get("samples") or []
    tasks, cur = [], None
    for i, sid in enumerate(smp):
        d = dt[i + 1] if i + 1 < len(dt) else 0
        if nodes[sid]["callFrame"]["functionName"] == "(idle)":
            if cur: tasks.append(cur); cur = None
            continue
        cur = cur or {"ms": 0, "incl": {}}; cur["ms"] += d / 1000
        seen, x = set(), sid
        while x is not None:
            k = name(nodes[x]["callFrame"])
            if k not in seen and not k.startswith("("): seen.add(k); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
            if FN and nodes[x]["callFrame"]["functionName"] == FN and parent.get(x) is not None:
                p1 = parent[x]; p2 = parent.get(p1); c = "  <- " + name(nodes[p1]["callFrame"]) + (" <- " + name(nodes[p2]["callFrame"]) if p2 is not None else "")
                if c not in seen: seen.add(c); cur["incl"][c] = cur["incl"].get(c, 0) + d / 1000
            x = parent.get(x)
    if cur: tasks.append(cur)
    return [(t["ms"], sorted(t["incl"].items(), key=lambda kv: -kv[1])[:n]) for t in sorted(tasks, key=lambda t: -t["ms"])[:3] if t["ms"] > 100]

def slow(pg, cdp, what, js, arg, wait="() => true", need=True, books_late=False):
    """js started with the computer CPU times slower, until the page is done with it: the longest task and frame"""
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    pg.evaluate(WATCH); pg.wait_for_timeout(500); pg.evaluate("() => { window.__lf.splice(0); window.__lt.splice(0); window.__sa.splice(0); }")
    prof = os.environ.get("STALL_PROFILE")
    if prof: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    pg.evaluate("([js, a]) => { window.__t0 = performance.now(); window.__res = undefined; Promise.resolve((0, eval)(js)(a)).then((x) => { window.__res = x; }, (e) => { window.__res = 'error: ' + e; }); }", [js, arg])
    done = pg.evaluate(UNTIL, wait)
    lf, lt, sa = pg.evaluate("() => [window.__lf.splice(0), window.__lt.splice(0), window.__sa.splice(0)]")
    if prof:
        for ms, top in profile_top(cdp.send("Profiler.stop")["profile"]):
            print("    a task of %d ms (profiled):" % ms); [print("      %7.0f ms  %s" % (v, k)) for k, v in top]
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    top_t = max(lt + [0]); top_f = max([f["d"] for f in lf] + [0])
    for f in sorted(lf, key=lambda x: -x["d"])[:2]: print("    frame %d ms: %s" % (f["d"], f["sc"][:3]))
    print("  %s: longest task %d ms, longest frame %d ms, %d tasks over 50 ms, done after %d ms" % (what, top_t, top_f, len(lt), done))
    if need: ok(done >= 0, "%s: done (%d ms)" % (what, done))
    top_s = max([x[0] for x in sa] + [0])
    print("  %s: suggestAll's own runs (ms, lines, in parts): %s" % (what, sorted(sa, key=lambda x: -x[0])[:4]))
    ok(top_s <= SYNC_MS, "%s: the lines never suggested in one go (suggestAll's longest own run %d ms, at most %d)" % (what, top_s, SYNC_MS))
    if not books_late:
        ok(top_t <= TASK_MS, "%s, the computer %gx slower: no task over %d ms (%d ms)" % (what, CPU, TASK_MS, top_t))
    else:
        # (1) the books made late by this test (Books.load after a timer of the test's own, a script with no file): their
        # opening goes on in that timer's task (the books from this browser's store, LedMaster.refresh, the page drawn
        # with them: 0.5-0.8 s at 4x for these books, whatever the Bank page does; the books' own, as on any page, said
        # here, not checked). Every script of the app's own files: none over TASK_MS
        app = max([x[0] for f in lf for x in f["sc"] if x[3]] + [0]); own = max([x[0] for f in lf for x in f["sc"] if not x[3]] + [0])
        print("  %s: the app's longest script %d ms; the books' opening (in the test's timer) %d ms" % (what, app, own))
        ok(app <= TASK_MS, "%s, the computer %gx slower: no script of the app's over %d ms (%d ms)" % (what, CPU, TASK_MS, app))
    return top_t

# FinCom Bridge stood in for (run_bank_partial_post.py's, short): every voucher sent is created
STAND = r"""(G) => { const T = window.__T = {jobs: {}, sent: 0};
  Object.assign(Bridge.st, {state: "up", version: "2.4.9", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: G, port: 9000}); Bridge.ensureProven = async () => true; Bridge.refresh = async () => true;
  window.tallyCall = async () => ({ok: true, vouchers: []});
  let last = 5000;
  Bridge.call = async (path, body) => {
    if (path === "/jobs" && body){ const vs = [].concat(body.vouchers || []); T.sent += vs.length;
      const results = vs.map(v => { last++; return {id: v.id, kind: "voucher", ok: true, verified: false, byReply: true, company: G, lastVchId: String(last), created: 1, altered: 0, errors: 0, exceptions: 0, ignored: 0, sentAt: new Date().toISOString(), batchN: vs.length, batchEnd: String(last), message: ""}; });
      T.jobs[body.jobId] = {id: body.jobId, status: "done", company: G, total: vs.length, done: vs.length, results, finishedAt: new Date().toISOString(), checking: false, message: "Posted"};
      return {id: body.jobId, status: "running", company: G, total: vs.length, done: 0, results: []}; }
    const m = /^\/jobs\?id=(.+)$/.exec(path); if (m) return JSON.parse(JSON.stringify(T.jobs[decodeURIComponent(m[1])] || {status: "done", results: []}));
    if (path === "/status") return {ok: true, linkGuid: true};
    return {ok: true}; };
  choiceConfirm(CO(), "postTo", G); CO().bankAccounts.forEach(a => choiceConfirm(CO(), "bank:" + a.id, "Zeta Bank Charges"));
  return true; }"""

def run(br, base):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
    ctx.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.goto(base); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
    seed = pg.evaluate(SEED, [NV, NR, NE])
    ok(seed["n"] == NV and seed["sal"] == 6 * NE, "the firm's books: %d made-up entries, %d salary rows (%d employees, six months)" % (seed["n"], seed["sal"], NE))
    # (1) F5 on the Bank page: the page opened afresh, the client's books not open; the Bank page loads its newest statement,
    # suggested in parts while the salary match's file asks for the books (read from the cloud on a slow line: BOOKS_MS)
    cdp = ctx.new_cdp_session(pg)
    cdp.send("Network.enable"); cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
    pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1500)
    ok(pg.evaluate("() => !(S.books && S.books.cid === 'cSal')"), "(1) after the reload the client's books are not open")
    pg.evaluate("(ms) => { const l = Books.load.bind(Books); Books.load = async (...a) => { await new Promise((r) => setTimeout(r, ms)); return l(...a); }; }", BOOKS_MS)
    print("(1) F5: the Bank page opened, its books coming %d ms later (the salary match asks for them, then the lines are suggested again); the computer %gx slower" % (BOOKS_MS, CPU))
    slow(pg, cdp, "(1) F5, the books late", "(cid) => { S.coId = cid; S.view = 'company'; S.tab = 'bank'; render(); loadBank(cid); }", "cSal",
         "() => S.books && S.books.cid === 'cSal' && !S.books.loading && B().cur === 'st2' && B().rows.filter((r) => r.sal).length >= %d" % (3 * NE), books_late=True)
    s = pg.evaluate(SAL)
    ok(s == [3 * NE, 3 * NE, 3 * NE], "(1) every salary payment of st2 matched to its employee-month, Salary Payable (%s)" % s)
    nl = pg.evaluate("""() => new Promise((r) => { const t0 = performance.now(); const go = () => { const n = document.querySelectorAll('#app [data-nl-tag], #app [data-nl-all]').length;
      if (n || performance.now() - t0 > 15000) return r(n); setTimeout(go, 100); }; go(); })""")
    ok(nl > 0, "(1) the lines with no ledger are offered a new one, worked out after the books came (%d shown)" % nl)
    pg.evaluate("() => bankFlush()"); pg.wait_for_timeout(1000)
    kept = pg.evaluate("async () => ((await BankDB.get('stmt:cSal:st2')) || []).filter((r) => r.sal && r.ledger === 'Salary Payable').length")
    ok(kept == 3 * NE, "(1) and so in this browser's store: saved once suggested again (%d)" % kept)
    if os.environ.get("STALL_ONLY") == "1": ctx.close(); return
    # (1b) the same, the books open and the salary match's own file late (SAL_MS: past the 3 s a suggestion run waits)
    pg.evaluate("async () => { await BankDB.set('stmt:cSal:st2', await BankDB.get('zz:st2')); }")
    pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1500)
    pg.evaluate("async (cid) => { S.coId = cid; S.view = 'company'; await openBooks(cid); }", "cSal"); pg.wait_for_timeout(2000)
    DELAY["ms"] = SAL_MS
    print("(1b) F5: the Bank page opened, the books open, the salary match's file coming %d ms later; the computer %gx slower" % (SAL_MS, CPU))
    slow(pg, cdp, "(1b) F5, the salary file late", "(cid) => { S.tab = 'bank'; render(); loadBank(cid); }", "cSal",
         "() => typeof bankSalaryMatch === 'function' && B().cur === 'st2' && B().rows.filter((r) => r.sal).length >= %d" % (3 * NE))
    DELAY["ms"] = 0
    s = pg.evaluate(SAL)
    ok(s == [3 * NE, 3 * NE, 3 * NE], "(1b) every salary payment of st2 matched once the file came (%s)" % s)
    # (2) another statement chosen
    print("(2) statement st0 chosen; the computer %gx slower" % CPU)
    slow(pg, cdp, "(2) st0 chosen", "(sid) => openStatement(sid)", "st0", "() => B().cur === 'st0' && B().rows.length > 0")
    s = pg.evaluate(SAL)
    ok(s == [3 * NE, 3 * NE, 3 * NE], "(2) st0's salary payments matched (%s)" % s)
    # (2b) the employee-months st0's lines now hold are kept with st0 (st.links, saved once its lines were suggested on
    # opening), so a statement uploaded after it (a few of st0's salary payments again, another account) takes none of them
    pg.evaluate("() => bankFlush()"); pg.wait_for_timeout(1000)
    held = pg.evaluate("""async () => { const l = ((await BankDB.get('stmts:cSal')) || []).find((s) => s.id === 'st0'); return ((l && l.links && l.links.p) || []).length; }""")
    ok(held == 3 * NE, "(2b) st0's salary months kept with it once it was opened (%d of %d)" % (held, 3 * NE))
    again = pg.evaluate(r"""async () => { window.charge = async () => true;
      const pay = B().rows.filter((r) => r.sal).slice(0, 3), dmy = (d) => d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4);
      const csv = 'Date,Narration,Withdrawal,Deposit,Balance\n' + pay.map((r, i) => [dmy(r.date), '"' + r.narr + ' AGAIN"', r.debit.toFixed(2), '', (100000 - i).toFixed(2)].join(',')).join('\n') + '\n';
      await uploadStatements([new File([csv], 'made-up-salary-again.csv', {type: 'text/csv'})], null, {byHand: true});
      const t0 = performance.now(); while (B().sugRun && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
      const had = new Set(pay.flatMap((r) => r.sal.keys)), mine = B().rows.filter((r) => /AGAIN"?$/.test(r.narr));
      return [mine.length, mine.filter((r) => r.sal && (r.sal.keys || []).some((k) => had.has(k))).length, B().cur, mine.map((r) => [r.ledger, r.state, JSON.stringify(r.sal || null).slice(0, 120)])]; }""")
    print("  (2b) the lines uploaded again: %s" % again[3])
    ok(again[0] == 3 and again[1] == 0, "(2b) a statement uploaded after it does not take st0's salary months again (%s)" % again[:3])
    # (3) a big statement with salary payments uploaded
    print("(3) a statement of %d lines with salary payments uploaded; the computer %gx slower" % (NR, CPU))
    pg.evaluate("() => { window.charge = async () => true; }")
    slow(pg, cdp, "(3) uploaded", "(csv) => uploadStatements([new File([csv], 'made-up-salary-statement.csv', {type: 'text/csv'})], null, {byHand: true})", seed["csv"],
         "() => window.__res !== undefined && B().rows.length >= %d" % NR)
    s = pg.evaluate(SAL)
    print("  the statement uploaded: %s; %s" % (s, str(pg.evaluate("() => window.__res"))[:200]))
    # (4) Confirm all suggestions, then Post, on st0
    pg.evaluate("(sid) => openStatement(sid)", "st0"); pg.evaluate(UNTIL, "() => B().cur === 'st0'")
    print("(4) Confirm all suggestions on st0, then Post; the computer %gx slower" % CPU)
    slow(pg, cdp, "(4) Confirm all", "() => bankAcceptRows(null)", None, "() => B().rows.filter((r) => r.state === 'suggested').length === 0")
    n = pg.evaluate("() => [B().rows.filter((r) => r.state === 'ready').length, B().rows.filter((r) => r.state === 'ready' && r.ledger === 'Salary Payable').length]")
    ok(n[1] == 3 * NE, "(4) the salary lines confirmed with the rest (%s ready)" % n)
    pg.evaluate(STAND, "ZZ Payroll Works")
    slow(pg, cdp, "(4) Post", "() => postBankToTally()", None, "() => window.__res !== undefined", need=False)
    sent = pg.evaluate("() => [window.__T.sent, B().rows.filter((r) => r.state === 'sent').length]")
    print("  posted: %s" % sent)
    ctx.close()

root = tempfile.mkdtemp(prefix="banksalstall-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"])
        run(br, "http://localhost:%d/review/" % PORT)
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
