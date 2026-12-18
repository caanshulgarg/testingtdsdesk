"""python3 run_ml_speed.py - the time to suggest ledgers for a statement (suggestAll over every line, as a statement opens),
with and without Tally's own entries as history (the ML plan's phase 0: app/src/lib/learnLoop.js). Made-up client: 5,000
bank lines of 800 parties, 600 ledgers, 3,000 remembered decisions and 20,000 Tally Payment and Receipt entries. Runs on
any build (TDSDESK_SITE): on a build without learnLoop the Tally entries are simply not read. Prints the times (median of
5 after a first, cold run) and fails when a warm run takes over MAX_MS (default 1500)."""
import os, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MLS_PORT") or 8547)
MAX_MS = float(os.environ.get("MAX_MS") or 1500)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

SETUP = r"""async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
  const G = "Zeta Demo Advisory Pvt Ltd", BANK = "Demo Bank ··0042";
  const c = newCompany({name: G, gstin: "09AAKCZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0042", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const A = ["SHREE", "BALAJI", "KAPOOR", "MEHTA", "ORION", "NOVA", "DELTA", "GREEN", "SAI", "OM", "JAI", "RAVI", "STAR", "UNITED", "ROYAL", "NEW", "GLOBAL", "PRIME", "SUN", "MOON"];
  const Bw = ["TRADERS", "LOGISTICS", "ENTERPRISES", "SOFTLABS", "PRINTERS", "CATERERS", "COURIERS", "AGENCIES", "MOTORS", "PHARMA", "STEELS", "TEXTILES", "FOODS", "SOLUTIONS", "SERVICES", "INDUSTRIES", "SALES", "HARDWARE", "ELECTRICALS", "PAPERS"];
  const parties = []; for (let i = 0; i < 800; i++) parties.push(pick(A) + " " + pick(A) + " " + pick(Bw) + (i % 3 ? "" : " " + i));
  const heads = ["Office Rent", "Repairs and Maintenance", "Freight Outward", "Freight Inward", "Printing and Stationery", "Staff Welfare", "Courier Charges", "Software Expenses", "Travelling Expenses", "Professional Fees", "Advertisement", "Electricity", "Telephone", "Conveyance"];
  const ledgers = [{name: BANK, group: "Bank Accounts"}, {name: "Suspense A/c", group: "Suspense A/c"}].concat(heads.map(h => ({name: h, group: "Indirect Expenses"})));
  for (let i = 0; i < 586; i++) ledgers.push({name: "Party Ledger " + i, group: i % 2 ? "Sundry Creditors" : "Sundry Debtors"});
  const ledOf = new Map(parties.map((p, i) => [p, i % 4 === 0 ? pick(heads) : "Party Ledger " + (i % 586)]));
  const modes = [n => "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N" + Math.floor(rnd() * 1e9), n => "UPI/" + Math.floor(rnd() * 1e11) + "/" + n + "/" + n.split(" ")[0].toLowerCase() + "@okaxis/Payment", n => "IMPS/" + Math.floor(rnd() * 1e11) + "/" + n + "/HDFC", n => "BY TRANSFER-NEFT*" + n + "*" + Math.floor(rnd() * 1e7)];
  const rows = [];
  for (let i = 0; i < 5000; i++){ const n = pick(parties), out = rnd() < 0.7, d = "2026-" + String(1 + Math.floor(rnd() * 11)).padStart(2, "0") + "-" + String(1 + Math.floor(rnd() * 27)).padStart(2, "0");
    const r = {id: "s1-" + i, fp: "a1|" + d + "|" + i, date: d, debit: out ? 100 + Math.floor(rnd() * 90000) : 0, credit: out ? 0 : 100 + Math.floor(rnd() * 90000), balance: 0, narr: pick(modes)(n), ledger: "", state: "attention", balOk: true, userSet: false, page: 1, _p: n};
    r.dec = decodeNarr(r.narr, G); rows.push(r); }
  const st = {id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0042", from: "2026-01-01", to: "2026-11-30", n: rows.length, opening: 0, closing: 0, summaryOk: true, fileName: "Demo.pdf", uploadedAt: "2026-11-30T09:09:10.242Z", counts: {attention: rows.length}};
  const hist = {};
  rows.slice(0, 3000).forEach(r => { hist["h" + r.fp] = {k: r.dec.key, p: partyKey(r.dec), t: narrTokens(r).join(" "), l: ledOf.get(r._p), d: r.debit ? "out" : "in", dt: r.date, s: "you", h: "hand"}; });
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rowsOf: "s1", rows, rules: [], wrules: [], ledgers: {list: ledgers, importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 2000, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null,
    hist: {rows: hist}, histVer: 1, postedTags: {}, salesRef: []};
  const vs = [];
  for (let i = 0; i < 20000; i++){ const n = pick(parties), out = rnd() < 0.7, y = 2024 + Math.floor(rnd() * 3), m = 1 + Math.floor(rnd() * 12), l = rnd() < 0.9 ? ledOf.get(n) : pick(heads), a = 100 + Math.floor(rnd() * 90000);
    vs.push({id: "v" + i, date: y + String(m).padStart(2, "0") + "15", type: out ? "Payment" : "Receipt", no: String(i), party: l, narr: pick(modes)(n).slice(0, 120), ent: [{l, a: out ? -a : a}, {l: BANK, a: out ? a : -a}], cancel: false, opt: false, src: "daybook"}); }
  vs.sort((a, b) => a.date.localeCompare(b.date));
  window.__vs = vs;
  S.nlBankTab = "lines"; render();
  return {rows: rows.length, vouchers: vs.length, hist: Object.keys(hist).length, ledgers: ledgers.length};
}"""
RUN = r"""async (withBooks) => { const b = S.bank; S.books = withBooks ? {cid: b.cid, vouchers: window.__vs, map: {}} : null;
  const reset = () => b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}));
  reset(); b.histVer++; let t = performance.now(); suggestAll(b.rows); const cold = performance.now() - t;
  const long = []; let po = null;
  try { po = new PerformanceObserver(l => l.getEntries().forEach(e => long.push(Math.round(e.duration)))); po.observe({type: "longtask"}); } catch (e) {}
  t = performance.now(); if (window.__learnLoop && window.__learnLoop.tallyReady) await window.__learnLoop.tallyReady(); const build = performance.now() - t;
  await new Promise(r => setTimeout(r, 300)); if (po) po.disconnect();
  const ts = [];
  for (let k = 0; k < 5; k++){ reset(); t = performance.now(); suggestAll(b.rows); ts.push(performance.now() - t); }
  ts.sort((a, c) => a - c);
  return {cold: Math.round(cold), build: Math.round(build), longest: long.length ? Math.max(...long) : 0, warm: Math.round(ts[2]), withLedger: b.rows.filter(r => r.ledger).length, ready: b.rows.filter(r => r.state === "ready").length, ll: !!window.__learnLoop, stats: window.__learnLoop ? JSON.stringify(window.__learnLoop.stats) : ""}; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1500, "height": 1000})
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    n = pg.evaluate(SETUP); pg.wait_for_timeout(4000)
    print("  made up:", json.dumps(n))
    a = pg.evaluate(RUN, False); b = pg.evaluate(RUN, True)
    print("  without Tally's entries: first %d ms, then %d ms; %d lines with a ledger, %d ready (learnLoop %s)" % (a["cold"], a["warm"], a["withLedger"], a["ready"], a["ll"]))
    print("  with 20,000 Tally entries: first %d ms (their index read behind the page meanwhile: %d ms, longest task %d ms), then %d ms; %d lines with a ledger, %d ready" % (b["cold"], b["build"], b["longest"], b["warm"], b["withLedger"], b["ready"]))
    print("  behind the page:", b["stats"])
    ok(a["warm"] <= MAX_MS and b["warm"] <= MAX_MS, "a warm suggestion of 5,000 lines within %d ms (%d, %d)" % (MAX_MS, a["warm"], b["warm"]))
    print("RESULT " + json.dumps({"without": a, "with": b}))
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
