"""python3 tests/run_hang_asst_entries.py - "Page blocked" on Purchase with Ask FinCom's drafted entries open (FINCOM-APP-STAGING-22,
staging 29-Dec-2026 06:34 UTC, release fincom-app-dcb27701b, build my88siyg-230c26: 4,725 ms of script in one task, invoker
MessagePort.onmessage, index-BNuX5duR.js:R at character 38042 = React's scheduler (performWorkUntilDeadline): a drawing React
scheduled by itself, not the page's render(); route client/invoices, the assistant used with uploaded files before it).
The drafted entries' card (app/src/parts/AssistantEntries.jsx EntriesCard) draws itself when its ledger list comes, when a
save is written (Drafts.save(...).then(draw)), on each change, and when its file arrives (a lazy part: React's own task).
Each drawing worked the client's whole Tally ledger list out again: ledgerIndex (every ledger's ledKey), for every line
whose ledger is not in Tally closest() over every ledger again (ledKey of each, then a sort), and a <datalist> of every
ledger, new elements each time. A large client (thousands of ledgers) and a draft of many vouchers: seconds a drawing.
Now the list's keys and index are worked out once per list (lib/asstEntries.js), closest() reads them, and the datalist is
made once per list (useMemo) and filled before it is put in the page (a new list is a new <datalist>: an option added to
a datalist in the page is told to every box using it, one by one); the same names in the same order. Here at 4x (12,000
ledgers, 40 vouchers): the card's first drawing 6,477 -> 841 ms, a key typed 2,587 -> 138 ms, the save after it 2,474 ms -> none
over 100 ms.
The React build (app/dist-test, or TDSDESK_SITE), FinCom's cloud stood in as run_assistant_entries.py does (its SETUP),
the client's Tally ledgers NL (default 12000) made up, the answer a draft of NV (default 40) vouchers of 4 lines, 2 of them
ledgers Tally does not have; the CPU SPEED_CPU (4) times slower:
  1. the answer comes and the card is drawn (its file, its first drawing with every ledger): no task (long animation frame)
     over FIRST_MS (default 1500; it was 6,477);
  2. a ledger typed on a line (each key draws the card): no task over TASK_MS (default 400; it was 2,587); the save a second
     later (it draws the card): none either (it was 2,474);
  3. the same names to pick as the old way (closest() over every ledger, worked out here in the test), for every red line,
     the same red lines, Post and Download blocked; a name picked clears its line; the datalist holds every ledger.
Made-up data only. HANG_ENT_PORT (8461), SPEED_CPU (4), FIRST_MS (1500), TASK_MS (400), NL (12000), NV (40).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_hang_asst_entries.py"""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANG_ENT_PORT") or 8461)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = int(os.environ.get("TASK_MS") or 400)
FIRST_MS = int(os.environ.get("FIRST_MS") or 1500)
NL = int(os.environ.get("NL") or 12000)
NV = int(os.environ.get("NV") or 40)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

G = "LEADS INSURANCE BROKERS PVT LTD"
SETUP = open(os.path.join(HERE, "run_assistant_entries.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0].replace("\\\\", "\\")
# a large client's ledgers: suppliers, expenses, banks (made up), the six of the SETUP among them
BIG = """(nl) => { const g = ['Sundry Creditors', 'Sundry Debtors', 'Indirect Expenses', 'Direct Expenses', 'Bank Accounts', 'Duties & Taxes'];
  const w = ['TRADERS', 'ENTERPRISES', 'PVT LTD', 'Charges', 'Expenses', 'Payable', 'Rent', 'Services', 'LLP', 'Industries'];
  for (let i = 0; i < nl; i++) window.__ledgers.push({name: 'ZZ ' + ['Alpha', 'Beta', 'Gamma', 'Delta', 'Omega'][i % 5] + ' ' + i + ' ' + w[i % w.length], parent: g[i % g.length]}); return window.__ledgers.length; }"""
# the answer: draft_entries with NV vouchers, each with two ledgers Tally does not have (typed names close to many ledgers)
ANSWER = """([cid, nv]) => { const vouchers = [];
  for (let i = 0; i < nv; i++) vouchers.push({n: i + 1, type: "Journal", date: "2026-09-30", narration: "Bill " + i, dr: 2000, cr: 2000, problems: [], notes: [],
    lines: [{ledger: "Rent " + (i % 7), typed: "Rent " + (i % 7), known: false, choices: i % 2 ? ["Office Rent", "Rent Payable"] : [], dr: 1000, cr: 0},
            {ledger: "Electricity Charges", known: true, choices: [], dr: 1000, cr: 0},
            {ledger: "ZZ Alpha Traders " + i, typed: "Alpha Traders", known: false, choices: [], dr: 0, cr: 1500},
            {ledger: "HDFC BANK LTD", known: true, choices: [], dr: 0, cr: 500}]});
  __push({t: "tool", name: "draft_entries", label: "Drafting the entries"});
  __push({t: "result", id: 1, tool: "draft_entries", kind: "entries", title: "Entries drafted (not posted)", client: cid, clientName: "Leads Insurance Private Limited", params: {}, columns: [], rows: [],
    vouchers, period: {from: "2025-04-01", to: "2027-03-31"}, problems: [], ok: false, noBooks: false});
  __push({t: "done", text: "Drafted.", labels: ["entries"], links: [], citations: {ok: [], dropped: []}, verdicts: [], unchecked: []});
  __close(); }"""
LF = """() => { window.__lf = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration > 100) window.__lf.push({ms: Math.round(e.duration),
  s: (e.scripts || []).slice().sort((a, c) => c.duration - a.duration).slice(0, 2).map((s) => (s.invoker || '') + ' ' + String(s.sourceURL || '').split('/').pop().split('?')[0] + ':' + (s.sourceFunctionName || '') + ' ' + Math.round(s.duration))}); })).observe({type: 'long-animation-frame'}); }"""
TAKE = "() => { const x = window.__lf; window.__lf = []; return x; }"
CARD = "[data-asst-panel] [data-asst-entries]"
# the old way, worked out here: every red line's names to pick (the server's choices that Tally has, then closest() over
# every ledger), as AssistantEntries.jsx drew them before
OLD = """(card) => { const list = window.__ledgers.map((l) => ({name: l.name})), key = (s) => String(typeof ledNm === 'function' ? ledNm(s) : s || '').normalize('NFC').replace(/\\s+/g, ' ').trim().toLowerCase();
  const has = new Set(list.map((l) => key(l.name)));
  const closest = (typed) => { const k = key(typed), ws = k.split(' ').filter((w) => w.length > 1); if (!k) return [];
    const score = (l) => { const lk = key(l.name); return (lk.startsWith(k) ? 4 : 0) + (lk.includes(k) ? 2 : 0) + ws.filter((w) => lk.includes(w)).length; };
    return list.map((l) => [l, score(l)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0].name.length - b[0].name.length).slice(0, 5).map((x) => x[0].name); };
  const want = [], got = [];
  document.querySelectorAll(card + ' [data-ent-line]').forEach((r) => { const v = r.querySelector('[data-ent-ledger]').value, d = r.closest('[data-ent-id]');
    const bad = !!v.trim() && !has.has(key(v));
    if (bad) { const res = asstDrafts.by[window.__cid] && Object.values(asstDrafts.by[window.__cid])[0]; const vi = +d.getAttribute('data-ent-v'), li = +r.getAttribute('data-ent-line');
      const ch = (res.vouchers[vi].lines[li].choices || []).filter((c) => has.has(key(c)));
      want.push(ch.concat(closest(v)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 5)); }
    if (r.classList.contains('bad')) got.push(Array.from(r.querySelectorAll('[data-ent-choice]')).map((b) => b.getAttribute('data-ent-choice'))); });
  return {want, got, n: want.length}; }"""

try:
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1400, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
        cdp = pg.context.new_cdp_session(pg); cpu = lambda r: cdp.send("Emulation.setCPUThrottlingRate", {"rate": r})
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        cid = pg.evaluate(SETUP, G); pg.wait_for_timeout(400)
        n = pg.evaluate(BIG, NL)
        # the Purchase page, the assistant open on it
        pg.evaluate("() => { S.tab = 'invoices'; S.step = null; render(); }"); pg.wait_for_timeout(1500)
        pg.evaluate("ASST.open()"); pg.wait_for_timeout(900)
        pg.evaluate(LF)
        # 1. the answer, and the card drawn
        cpu(CPU); pg.evaluate(TAKE)
        pg.fill("#asstQ", "make the entries for these bills"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
        pg.evaluate(ANSWER, [cid, NV])
        pg.wait_for_selector(CARD + " [data-ent-v='%d']" % (NV - 1), timeout=120000)
        pg.wait_for_timeout(3000)
        lf = pg.evaluate(TAKE); cpu(1)
        big = max([x["ms"] for x in lf] or [0])
        ok(pg.evaluate("location.hash").find("/purchase") >= 0, "the Purchase page, %d ledgers, the card of %d vouchers (%s)" % (n, NV, pg.evaluate("location.hash")))
        ok(big <= FIRST_MS, "1. at %gx: the answer and its card: the longest task %d ms (at most %d) %s" % (CPU, big, FIRST_MS, [x for x in lf if x["ms"] > 200][:4]))
        # 2. a ledger typed on a line, key by key; then the save
        cpu(CPU); pg.evaluate(TAKE)
        box = pg.locator(CARD + " [data-ent-v='3'] [data-ent-line='0'] [data-ent-ledger]")
        box.click(); box.press("End"); box.press_sequentially("x", delay=50)
        pg.wait_for_timeout(2500)
        lf = pg.evaluate(TAKE); cpu(1)
        big = max([x["ms"] for x in lf] or [0])
        ok(big <= TASK_MS, "2. at %gx: a key typed in a ledger, and the save after it: the longest task %d ms (at most %d) %s" % (CPU, big, TASK_MS, [x for x in lf if x["ms"] > 200][:4]))
        log = pg.evaluate("() => { const d = Object.values(asstDrafts.by[window.__cid])[0]; return d.log.map((x) => x.what); }")
        ok(any("changed:" in x and "ledger" in x for x in log), "   the change logged (%s)" % log[-1:])
        # 3. the same names to pick, the same red lines, blocked; a pick clears its line
        r = pg.evaluate(OLD, CARD)
        ok(r["n"] == 2 * NV and r["want"] == r["got"], "3. every red line (%d) offers the same names as the old way (first: %s / %s)" % (r["n"], r["got"][:1], r["want"][:1]))
        ok(pg.get_attribute(CARD, "data-ready") == "no" and pg.evaluate("(s) => document.querySelector(s + ' [data-ent-xml]').disabled", CARD), "   Post and Download blocked")
        first = r["got"][0][0] if r["got"] and r["got"][0] else ""
        pg.click(CARD + " [data-ent-v='0'] tr.bad [data-ent-choice]"); pg.wait_for_timeout(500)
        ok(pg.input_value(CARD + " [data-ent-v='0'] [data-ent-line='0'] [data-ent-ledger]") == first and pg.locator(CARD + " [data-ent-v='0'] tr.bad").count() == 1,
           "   a name picked (%s) clears its line" % first)
        dl = pg.evaluate("(s) => { const d = document.querySelector(s + ' datalist'); return d ? d.options.length : -1; }", CARD)
        ok(dl == n, "   the datalist holds every ledger (%d of %d)" % (dl, n))
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
