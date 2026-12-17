"""python3 run_bank_footer_heal.py - a statement kept before next-fix-bank-narration, whose lines have a page's footer or
head joined to their narration, has it cut off when it is opened on the Bank page, on its lines not yet posted only
(src/js/96-bank-foot.js bankFootHeal, from BankBar in app/src/screens/Bank.jsx). Made-up rows only. Checked:
(1) a Ready line and a line to review: the footer / the next page's head cut off, kept so (saved);
(2) a line sent to Tally keeps its narration as posted; a narration naming a bank is left as it is;
(3) no page error.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_footer_heal.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8436), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

FOOT = " HDFC BANK LIMITED Contents of this statement will be considered correct if no error is reported within 30 days of receipt of statement."
SETUP = r"""(FOOT) => {
  const c = newCompany({name: "Demo Traders Pvt Ltd", gstin: "09AAKFD1234C1Z5"}); c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "4321", ledger: "Demo Bank"}];
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const row = (i, narr, x) => Object.assign({id: "s1-" + i, fp: "fp" + i, date: "2026-01-0" + (i + 1), debit: 100 + i, credit: 0, balance: 5000 - i, narr, dec: {mode: "OTHER", name: ""}, state: "attention", ledger: "", userSet: false, balOk: true, page: 1}, x || {});
  const rows = [row(0, "CASH DEPOSIT BY -MADEUP PERSON - FAKE GAR 0000011120260001 DEN NOWHERE" + FOOT, {state: "ready", ledger: "Cash"}),
    row(1, "NEFT DR-FAKE0000001-ORBIT DUMMY HARDWARE HDFC BANK LIMITED Page No .: 4 Account Branch : MADEUP NAGAR Address : 12, FAKE ROAD"),
    row(2, "UPI-PEBBLE INVENTED DAIRY 0000123456789012" + FOOT, {state: "sent", ledger: "Pebble", tally: {at: "2026-01-05T10:00:00+05:30", by: "x"}}),
    row(3, "ACH/HDFC BANK LIMITED/FAKE0000000000000001/0000000000001")];
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Demo Bank", acct: "4321", from: "2026-01-01", to: "2026-01-31", n: rows.length, fileName: "demo.pdf"}], cur: "s1", rowsOf: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Demo Bank", group: "Bank Accounts"}], importedAt: new Date().toISOString()}, newLed: [], keys: {}, books: {}, filter: "review", grouped: false,
    showSettings: false, q: "", limit: 100, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  render();
  return c.id;
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8436/"); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    cid = E(SETUP, FOOT); pg.wait_for_timeout(2500)
    n = E("B().rows.map(r => r.narr)")
    ok(n[0] == "CASH DEPOSIT BY -MADEUP PERSON - FAKE GAR 0000011120260001 DEN NOWHERE", "(1) a Ready line: the footer cut off (%r)" % n[0])
    ok(n[1] == "NEFT DR-FAKE0000001-ORBIT DUMMY HARDWARE", "(1) a line to review: the next page's head cut off (%r)" % n[1])
    ok(n[2] == "UPI-PEBBLE INVENTED DAIRY 0000123456789012" + FOOT, "(2) a line sent to Tally: as posted")
    ok(n[3] == "ACH/HDFC BANK LIMITED/FAKE0000000000000001/0000000000001", "(2) a narration naming a bank: as it was")
    pg.wait_for_timeout(1500)
    kept = E("(cid) => BankDB.get('stmt:' + cid + ':s1').then(r => (r || []).map(x => x.narr))", cid)
    ok(kept and kept[0] == n[0] and kept[1] == n[1], "(1) kept so (%s)" % (kept and kept[:2]))
    br.close()
ok(not errors, "(3) no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
