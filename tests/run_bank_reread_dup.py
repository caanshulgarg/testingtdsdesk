"""python3 run_bank_reread_dup.py - a statement read again by a newer reader never lets a line be posted twice
(next-fix-bank-narration, review of 61954fea3). A line's fingerprint ends with its narration's first 30 letters; the newer
reader reads some narrations better (a footer or a reference out of them), so those lines get new fingerprints. Made-up
rows only. Statement s1 as the older reader read it: 3 lines, 2 posted to Tally. Checked:
(1) s1 deleted, the same statement read anew and uploaded: the 2 posted lines are marked posted before (markGone: by
    date, amounts and balance), and posting asks first ("2 entries were posted before; post again?");
(2) guard 1 of a posting (bankGuard1): the 2 lines this computer posted are taken as In Tally, by the tags kept by date,
    amounts and balance as the statement was deleted (bankTagBal), and so as a statement opens;
(3) s1 still here, the statement read anew uploaded: every line is already here, so s1 opens (BankOverlap.take returns no
    lines and s1), no new statement of held lines only; with a line s1 does not have: that line comes in as before;
(4) a line with no balance is never matched by date and amount alone; no page error.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_reread_dup.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8437), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

SETUP = r"""async () => {
  if (typeof loadPart === "function") await loadPart("bankdecide", true);
  if (typeof loadBankOverlap === "function") await loadBankOverlap();
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09AAKFS1234C1Z5"}); c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "9876", ledger: "Demo Bank"}];
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const acc = c.bankAccounts[0];
  const raw = (d, dr, cr, bal, narr, ref) => ({date: d, valueDate: "", narr, ref: ref || "", page: 1, debit: dr, credit: cr, balance: bal});
  // the older reading: the reference inside the narration, the footer joined; the newer: both out of it
  window.__old = () => [raw("2026-02-01", 0, 175000, 425000, "CASH DEPOSIT 0000011120260009 HDFC BANK LIMITED Contents of this statement will be considered correct"),
    raw("2026-02-02", 500, 0, 424500, "NEFT DR ALPHA SUPPLIES"), raw("2026-02-03", 120, 0, 424380, "IMPS 0000000000000077 DR GAMMA")];
  window.__new = () => [raw("2026-02-01", 0, 175000, 425000, "CASH DEPOSIT", "0000011120260009"),
    raw("2026-02-02", 500, 0, 424500, "NEFT DR ALPHA SUPPLIES"), raw("2026-02-03", 120, 0, 424380, "IMPS DR GAMMA", "0000000000000077")];
  window.__acc = acc;
  const k1 = bankNewRows(window.__old(), acc, {}, [], "s1", c.name), r1 = k1.rows;
  [0, 2].forEach(i => { Object.assign(r1[i], {state: "sent", ledger: "Somebody", sentAt: "2026-02-1" + i + "T10:00:00.000Z"}); });
  const posted = {}; [0, 2].forEach(i => { posted[fpHash(r1[i].fp)] = "2026-02-1" + i + "T10:00:00.000Z"; });
  await BankDB.set("stmt:" + c.id + ":s1", r1);
  S.bank = {cid: c.id, loading: false, cur: "s1", rowsOf: "s1", rows: r1, rules: [], wrules: [], keys: Object.assign({}, k1.nk),
    stmts: [{id: "s1", acctId: "a1", bank: "Demo Bank", acct: "9876", from: "2026-02-01", to: "2026-02-03", n: 3, fileName: "feb.pdf"}],
    ledgers: {list: [{name: "Demo Bank", group: "Bank Accounts"}], importedAt: new Date().toISOString()}, newLed: [], books: {}, filter: "review", grouped: false,
    showSettings: false, q: "", limit: 100, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: posted, salesRef: []};
  window.confirmTyped = async () => ({reason: "test"});
  return c.id;
}"""
TAKE = r"""async (extra) => { const b = B(), rows = window.__new().concat(extra ? [{date: "2026-02-04", valueDate: "", narr: "UPI NEW LINE", ref: "", page: 1, debit: 10, credit: 0, balance: 424370}] : []);
  const parsed = {rows, meta: {}, source: "pdf", method: "PDF without headings"}, chk = checkBalances(rows.map(r => Object.assign({}, r)), {});
  const x = await bankTake(parsed, window.__acc, b, "s9", "Sample Works Pvt Ltd", chk, {name: "feb.pdf"}, "h9");
  return {rows: x.rows.length, top: x.top || "", held: x.held, states: x.rows.map(r => r.state)}; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8437/"); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    # (3) first: s1 still here
    E(SETUP); pg.wait_for_timeout(300)
    t = E(TAKE, False)
    ok(t["rows"] == 0 and t["top"] == "s1", "(3) s1 here, the statement read anew: every line already here, s1 opens (%s)" % t)
    t2 = E(TAKE, True)
    ok(t2["rows"] == 3 and t2["held"] == 2 and t2["states"].count("ignored") == 2, "(3) with a line s1 does not have: it comes in, the 2 changed lines held as repeats as before (%s)" % t2)
    # (2) a statement opened tags its posted lines by date, amounts and balance (BankBar)
    E("() => render()"); pg.wait_for_timeout(1200)
    nb = E("Object.keys(B().postedTags).filter(k => k.startsWith('b:')).length")
    ok(nb == 2, "(2) the statement open: its 2 posted lines tagged by date, amounts and balance too (%d)" % nb)
    # (1) delete s1 (its tags as they were before this build: by fingerprint only), upload anew
    E("() => { const t = B().postedTags; Object.keys(t).filter(k => k.startsWith('b:')).forEach(k => delete t[k]); }")
    E("(async () => deleteStatement('s1'))()"); pg.wait_for_timeout(1500)
    ok(len(E("B().hist.gone || {}")) == 2 and E("Object.keys(B().postedTags).filter(k => k.startsWith('b:')).length") == 2, "(2) deleting s1 keeps its posted lines' tags by date, amounts and balance (as it keeps hist.gone)")
    E("""(() => { const b = B(), x = bankNewRows(window.__new(), window.__acc, b.keys, b.stmts, 's3', 'Sample Works Pvt Ltd'); Object.assign(b.keys, x.nk);
      b.stmts.push({id: 's3', acctId: 'a1', bank: 'Demo Bank', acct: '9876', from: '2026-02-01', to: '2026-02-03', n: 3, fileName: 'feb.pdf'});
      b.cur = 's3'; b.rowsOf = 's3'; b.rows = x.rows; b.filter = 'review'; render(); })()"""); pg.wait_for_timeout(1200)
    fpsNew = E("B().rows.map(r => r.fp)"); gone = E("Object.keys(B().hist.gone)")
    ok(not any(f in gone for f in fpsNew[0:1] + fpsNew[2:3]), "the 2 changed lines have new fingerprints (the case reviewed)")
    marked = E("B().rows.map(r => !!r.goneSent)")
    ok(marked == [True, False, True], "(1) the 2 lines posted before are marked posted before (%s)" % marked)
    E("() => { B().rows.forEach(r => { r.ledger = 'Some Ledger'; r.state = 'ready'; }); window.__reached = 0; window.ensureTallyCompany = async () => { window.__reached++; return null; }; render(); }")
    E("() => { postBankToTally(); }"); pg.wait_for_timeout(800)
    title = E("(document.querySelector('#confirmBox h2') || {}).innerText || ''")
    ok("2 entries were posted before; post again?" in title, "(1) posting asks first: %s" % title)
    if title: pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(400)
    # (2) guard 1 by the tags kept by date, amounts and balance
    st = E("() => { const b = B(); b.rows.forEach(r => { r.state = 'ready'; delete r.goneSent; }); bankGuard1(b, null); return b.rows.map(r => r.state); }")
    ok(st == ["intally", "ready", "intally"], "(2) guard 1: the 2 lines this computer posted taken as In Tally (%s)" % st)
    st2 = E("() => { const b = B(); b.rows.forEach(r => { r.state = 'ready'; }); const t = b.postedTags; Object.keys(t).filter(k => k.startsWith('b:')).forEach(k => delete t[k]); bankGuard1(b, null); return b.rows.map(r => r.state); }")
    ok(st2 == ["ready", "ready", "ready"], "(2) without those tags (as before this fix): none caught by guard 1 (%s)" % st2)
    # (4) no balance: never by date and amount alone
    nob = E("() => [bankFpBal('a1|2026-02-01|0|100||cash'), bankFpBal('a1|2026-02-01|0|0|500|note'), bankFpBal('a1|2026-02-01|0|100|500|cash')]")
    ok(nob == ["", "", "a1|2026-02-01|0|100|500"], "(4) a line with no balance, or no amount, has no such key (%s)" % nob)
    br.close()
ok(not errors, "(4) no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
