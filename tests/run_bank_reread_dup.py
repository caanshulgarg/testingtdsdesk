"""python3 run_bank_reread_dup.py - a statement read again by a newer reader never lets a line be posted twice
(next-fix-bank-narration, review of 61954fea3). A line's fingerprint ends with its narration's first 30 letters; the newer
reader reads some narrations better (a footer or a reference out of them), so those lines get new fingerprints. Made-up
rows only. Statement s1 as the older reader read it: 3 lines, 2 posted to Tally. Checked:
(1) s1 deleted, the same statement read anew and uploaded: the 2 posted lines are marked posted before (markGone: by
    date, amounts and balance), and posting asks first ("2 entries were posted before; post again?");
(2) guard 1 of a posting (bankGuard1): the 2 lines this computer posted, known by the tags kept by date, amounts and
    balance as the statement was deleted (bankTagBal, and so as a statement opens), are left out and marked to be asked
    (never taken as In Tally by that alone); answered Post again, they go;
(3) s1 still here, the statement read anew uploaded: every line is already here, so s1 opens (BankOverlap.take returns no
    lines and s1), said on the file's card with Add them anyway (the lines then come in held as repeats); only one line
    read differently, or a line s1 does not have: as before;
(4) a line with no balance is never matched by date and amount alone; no page error;
(5) one day's 100 out / 100 in / 100 out (lines 1 and 3 alike by date, amount and balance): line 1 posted, line 3 posts as
    itself; two such lines in a statement: neither is taken by that tag;
(6) Not in Tally and Undo take both tags off: the line posts again.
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
    rr = E("() => B().reread")
    ok(rr and rr.get("sid") == "s1" and rr.get("n") == 2, "(3) and the file's card is told so: 2 lines read a little differently (%s)" % rr)
    card = E("() => { bankSayHeld(B(), {name: 'feb.pdf'}, 's1'); const c = bankSayCards(B()).slice(-1)[0] || {}; return {title: c.title || '', text: c.text || '', acts: (c.acts || []).map(a => a.label)}; }")
    ok("already here" in card["title"] and "Add them anyway" in card["acts"], "(3) the card: \"%s\" with %s" % (card["title"], card["acts"]))
    k = E("async () => { const b = B(); b.rereadKeep = 'feb.pdf'; const rows = window.__new(), parsed = {rows, meta: {}, source: 'pdf'}, x = await bankTake(parsed, window.__acc, b, 's8', 'Sample Works Pvt Ltd', checkBalances(rows.map(r => Object.assign({}, r)), {}), {name: 'feb.pdf'}, 'h8'); return {rows: x.rows.length, held: x.held}; }")
    ok(k == {"rows": 2, "held": 2}, "(3) Add them anyway: the 2 lines come in held as repeats, each with Keep it (%s)" % k)
    ok(E("() => B().rereadKeep === undefined"), "(3) Add them anyway is taken once: nothing left over for a later upload")
    # (the card's own Add them anyway: run its act and see the flag cleared after the upload, whatever it did)
    k3 = E("""async () => { const b = B(); b.reread = {sid: 's1', n: 2, file: 'feb.pdf'}; delete b.rereadKeep; bankSayHeld(b, {name: 'feb.pdf'}, 's1'); const c = bankSayCards(b).slice(-1)[0];
      const o = window.uploadStatements; let during = null; window.uploadStatements = async () => { during = b.rereadKeep; throw new Error('stop'); };
      try { await bankSayAct(b, c.id, 1); } catch (e) {} await new Promise(r => setTimeout(r, 50)); window.uploadStatements = o; return {during, after: b.rereadKeep === undefined}; }""")
    ok(k3 == {"during": "feb.pdf", "after": True}, "(3) the card's Add them anyway: the flag set for its upload, cleared after it even when the upload fails (%s)" % k3)
    one = E("async () => { const b = B(), rows = window.__new().map((r, i) => i ? Object.assign({}, r, {narr: window.__old()[i].narr, ref: ''}) : r), parsed = {rows, meta: {}, source: 'pdf'}; const x = await bankTake(parsed, window.__acc, b, 's7', 'Sample Works Pvt Ltd', checkBalances(rows.map(r => Object.assign({}, r)), {}), {name: 'feb.pdf'}, 'h7'); return {rows: x.rows.length, held: x.held}; }")
    ok(one == {"rows": 1, "held": 1}, "(3) only one line read differently: not taken as already here, held as a repeat as before (%s)" % one)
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
    st = E("() => { const b = B(); b.rows.forEach(r => { r.state = 'ready'; delete r.goneSent; }); const ids = bankGuard1(b, null); return {states: b.rows.map(r => r.state), ids, marked: b.rows.map(r => !!(r.goneSent && r.goneSent.bal))}; }")
    ok(st["states"] == ["ready", "ready", "ready"] and st["ids"] == [E("B().rows[1].id")] and st["marked"] == [True, False, True],
       "(2) guard 1: the 2 lines known by date, amounts and balance are left out of the posting and marked to be asked, never taken as In Tally by that alone (%s)" % st)
    st3 = E("() => { const b = B(); b.rows.forEach(r => { if (r.goneSent) r.goneSent.ok = true; }); const ids = bankGuard1(b, null); return {states: b.rows.map(r => r.state), ids}; }")
    ok(st3["states"] == ["ready", "ready", "ready"] and st3["ids"] is None, "(2) once answered Post again: they go (%s)" % st3)
    st2 = E("() => { const b = B(); b.rows.forEach(r => { r.state = 'ready'; delete r.goneSent; }); const t = b.postedTags; Object.keys(t).filter(k => k.startsWith('b:')).forEach(k => delete t[k]); const ids = bankGuard1(b, null); return {states: b.rows.map(r => r.state), ids}; }")
    ok(st2["states"] == ["ready", "ready", "ready"] and st2["ids"] is None, "(2) without those tags (as before this fix): none caught by guard 1 (%s)" % st2)
    # (5) review of 7740f444b, F1: one day, 100 out (balance 900), 100 in (1000), 100 out (900): lines 1 and 3 share date,
    # amount and balance; line 1 posted, then line 3 posted: never taken as In Tally, never held (its own statement has line 1)
    f1 = E("""() => { const b = B(), A = window.__acc.id, mk = (i, dr, cr, bal, narr, state) => ({id: 'f-' + i, fp: [A, '2026-10-05', dr, cr, bal, narr].join('|'), date: '2026-10-05', debit: dr, credit: cr, balance: bal, narr, state, ledger: 'X', dec: {}});
      b.rows = [mk(1, 100, 0, 900, 'neft to x', 'sent'), mk(2, 0, 100, 1000, 'neft return x', 'intally'), mk(3, 100, 0, 900, 'neft to x retry', 'ready')];
      b.postedTags = {}; b.postedTags[fpHash(b.rows[0].fp)] = '2026-10-05T10:00:00Z';
      const ids = bankGuard1(b, null); markGone(b); return {s3: b.rows[2].state, ids, gone: !!b.rows[2].goneSent}; }""")
    ok(f1 == {"s3": "ready", "ids": None, "gone": False}, "(5) F1: line 3 of the same day posts as itself: not In Tally, not held, not marked (%s)" % f1)
    f1b = E("""() => { const b = B(); const src = b.rows[0]; b.rows = [Object.assign({}, b.rows[2], {id: 'g-3', fp: b.rows[2].fp + 'x', state: 'ready'}), Object.assign({}, b.rows[2], {id: 'g-4', fp: b.rows[2].fp + 'y', state: 'ready'})];
      const ids = bankGuard1(b, null); return {s: b.rows.map(r => r.state), ids}; }""")
    ok(f1b["s"] == ["ready", "ready"] and f1b["ids"] is None, "(5) a statement with two lines of that date, amount and balance: neither is taken by it (%s)" % f1b)
    # (7) final review: a Bank drawing with 1,000 lines marked stays quick (bankBalIdx once a drawing, not once a line)
    perf = E("""() => { const b = B(), A = window.__acc.id, keep = b.rows, tags = b.postedTags; b.rows = []; b.postedTags = {};
      for (let i = 0; i < 1000; i++){ const r = {id: 'p-' + i, fp: [A, '2026-09-01', 0, 10 + i, 5000 + i, 'old ' + i].join('|'), state: 'sent'}; b.postedTags[fpHash(r.fp)] = '2026-09-02T10:00:00Z'; b.rows.push(r); }
      bankTagBal(b, b.rows); b.rows = b.rows.map((r, i) => ({id: 'q-' + i, fp: [A, '2026-09-01', 0, 10 + i, 5000 + i, 'new ' + i].join('|'), state: 'ready'}));
      const t0 = performance.now(); const m = markGone(b); markGone(b); const ms = performance.now() - t0; b.rows = keep; b.postedTags = tags; return {n: m.n, ms}; }""")
    ok(perf["n"] == 1000 and perf["ms"] < 150, "(7) 1,000 lines marked by date, amounts and balance, two drawings: %.0f ms" % perf["ms"])
    both = E("""async () => { const b = B(), keep = b.rows; const A = window.__acc.id, f1 = [A, '2026-01-02', 0, 100, 900, 'n1'].join('|'); b.postedTags['b:' + fpHash(bankFpBal(f1))] = '2026-01-02T10:00:00Z\\nzzz';
      b.rows = [{id: 'w-1', fp: f1, state: 'ready', goneSent: {at: '2026-01-02', bal: 1}}, {id: 'w-2', fp: 'x|2', state: 'ready', goneSent: {at: '2026-01-03'}}];
      let body = ''; const o = window.askConfirm; window.askConfirm = async (q) => { body = q.body; return false; }; await bankGoneAsk(b, null); window.askConfirm = o; b.rows = keep; return body; }""")
    ok("deleted" in both and "same date, amount and balance" in both, "(7) the question says both kinds when it covers both: %s" % both[:200])
    # (6) F2: posted, reopened (tagged by balance too), Not in Tally / Undo: the line posts again
    for how in ["notintally", "undo"]:
        r6 = E("""(how) => { const b = B(), A = window.__acc.id; const r = {id: 'h-1', fp: [A, '2026-11-02', 0, 250, 1250, 'upi in'].join('|'), date: '2026-11-02', debit: 0, credit: 250, balance: 1250, narr: 'upi in', state: 'sent', ledger: 'X', dec: {}};
          b.rows = [r]; b.postedTags = {}; b.postedTags[fpHash(r.fp)] = '2026-11-03T10:00:00Z'; bankTagBal(b, b.rows);
          const had = Object.keys(b.postedTags).length;
          if (how === 'undo') bankClearPosting(r, 'ready'); else { r.state = 'ready'; bankUntag(b, r); }
          const left = Object.keys(b.postedTags).length, ids = bankGuard1(b, null); return {had, left, state: r.state, ids}; }""", how)
        ok(r6 == {"had": 2, "left": 0, "state": "ready", "ids": None}, "(6) F2 %s: both tags taken off, Post sends it again (%s)" % (how, r6))
    # (4) no balance: never by date and amount alone
    nob = E("() => [bankFpBal('a1|2026-02-01|0|100||cash'), bankFpBal('a1|2026-02-01|0|0|500|note'), bankFpBal('a1|2026-02-01|0|100|500|cash')]")
    ok(nob == ["", "", "a1|2026-02-01|0|100|500"], "(4) a line with no balance, or no amount, has no such key (%s)" % nob)
    br.close()
ok(not errors, "(4) no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
