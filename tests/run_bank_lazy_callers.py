"""python3 run_bank_lazy_callers.py - the Bank page's parts that load late (next-fix-bank-plus, review 3; made-up data only).
  A. the app's first file late: legacy.js opened a statement before the bank lines' checks (src/js/22-bank-guards.js) were
     there ("bankClaims is not defined" on a reload straight into a Bank page, and the figures were not healed on opening).
     Here the checks are taken away while a client's Bank page opens and put back 0.4 s later: no page error, the
     statement opens, its stale figures are healed (totals 3,500 / 500, the check true);
  B. a cold reload straight to #/c/<id>/bank: the statement shows, no page error;
  C. Read again, needed only on the Bank page, lives in the Bank screen's own file (src/js/96-bank-overlap.js): the
     banner's "Read page 1 again", More > "Read this statement again" each wait for that file and then say what to do;
  D. an upload whose file names no account number, for a client with two accounts: the question which account
     (bankAskAccount, in that file too) is asked, and the statement goes to the account chosen.
In the classic and the new look. Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_lazy_callers.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BLC_PORT") or 0)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); PORT = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
HOOK = """() => { window.__toasts = window.__toasts || []; if (!window.__hooked){ window.__hooked = 1; const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); }; } }"""
SETUP = r"""async (held) => {
  const c = newCompany({name: "Demo Lazy Traders", gstin: "09AAKFD1234C1Z5"});
  c.bankAccounts = [{id: "a1", bank: "Demo Bank", last4: "7890", acct: "001234567890", ledger: "Demo Bank 7890"}, {id: "a2", bank: "Demo Bank", last4: "4455", acct: "009900114455", ledger: "Demo Bank 4455"}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c);
  const row = (i, date, debit, credit, balance) => ({id: "s1-" + i, fp: "f" + i, date, debit, credit, balance, narr: "UPI/MADEUP " + i + "/x@ok", page: 1, ref: "", valueDate: "", noAmt: false,
    state: "attention", ledger: "", userSet: false, splits: [], dec: {mode: "UPI", name: "MADEUP " + i}, balOk: true});
  const rows = [row(0, "2026-11-01", 2000, 0, 8000), row(1, "2026-11-02", 0, 500, 8500), row(2, "2026-11-03", 1500, 0, 7000)];
  if (held) Object.assign(rows[1], {credit: 5000, balOk: false});
  // stale stored figures (healed on opening when no line is held) and lines to suggest for (suggestAll, bankClaims)
  const s1 = {id: "s1", acctId: "a1", bank: "Demo Bank", from: "2026-11-01", to: "2026-11-03", n: 3, fileName: "demo-nov.pdf", method: "PDF with headings", opening: 10000, closing: 7000,
    totDr: 99999, totCr: 1, summaryOk: false, badRows: held ? 1 : 0};
  await BankDB.set("stmts:" + c.id, [s1]); await BankDB.set("stmt:" + c.id + ":s1", rows); await BankDB.set("keys:" + c.id, {});
  return c.id; }"""
STATE = "() => { const st = (typeof curStmt === 'function') && curStmt(); return {cur: (typeof B === 'function' && B()) ? B().cur : null, tab: S.tab, st: st ? {totDr: st.totDr, totCr: st.totCr, summaryOk: st.summaryOk} : null}; }"
# the bank lines' checks taken away, a Bank page opened, the checks put back 0.4 s later (the app's first file arriving late)
LATE = r"""async (cid) => {
  const names = ["bankClaims", "stmtRefigure", "checkBalances", "bankLinks", "bankHidKey", "bankHidden", "stmtMissing", "stmtMissingWords", "bankAccIs", "bankLineProblem", "stmtTotals"];
  const kept = {}; names.forEach(n => { kept[n] = globalThis[n]; delete globalThis[n]; });
  S.bank = null; S.coId = cid; S.view = "company"; S.tab = "bank";
  const p = loadBank(cid).catch(e => { window.__lateErr = String(e && e.message || e); });
  await new Promise(r => setTimeout(r, 400));
  Object.assign(globalThis, kept);
  await p; await new Promise(r => setTimeout(r, 300)); render();
  return window.__lateErr || ""; }"""

with sync_playwright() as p:
    br = p.chromium.launch()
    for look in ["classic", "new"]:
        print("== the %s look" % look)
        ctx = br.new_context(viewport={"width": 1366, "height": 900})
        ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % ("on" if look == "new" else "off"))
        pg = ctx.new_page(); errors = []; pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        E = pg.evaluate
        pg.goto("http://localhost:%d/" % PORT); E(OPEN); pg.wait_for_timeout(800); E(HOOK)
        cid = E(SETUP, False)

        print("A. the bank lines' checks late")
        err = E(LATE, cid); pg.wait_for_timeout(600)
        s = E(STATE)
        ok(not err and not errors, "no error while the checks were not there yet (%s %s)" % (err, errors[:2]))
        ok(s["cur"] == "s1" and s["st"] and s["st"]["totDr"] == 3500 and s["st"]["totCr"] == 500 and s["st"]["summaryOk"] is True, "the statement opened and its figures were healed once the checks came (%s)" % s)

        print("B. a cold reload straight into the Bank page")
        cid = E(SETUP, False)
        E("(cid) => { S.coId = cid; goClient('bank'); }", cid); pg.wait_for_timeout(1500)
        url = pg.url
        errors.clear(); pg.goto(url); E(OPEN); E(HOOK)
        pg.wait_for_function("() => typeof B === 'function' && B() && B().cur === 's1' && !B().loading", timeout=20000)
        pg.wait_for_timeout(800)
        s = E(STATE)
        ok("/bank" in url and s["cur"] == "s1" and s["st"]["summaryOk"] is True and not errors, "%s: the statement shows, healed, no page error (%s %s)" % (url.split("#")[-1], s, errors[:2]))

        print("C. Read again from the banner and from More")
        cid = E(SETUP, True)
        E("(cid) => { S.bank = null; S.coId = cid; goClient('bank'); }", cid)
        pg.wait_for_function("() => typeof B === 'function' && B() && B().cur === 's1' && !B().loading", timeout=20000); pg.wait_for_timeout(800)
        E("() => { window.__toasts = []; }")
        pg.click("[data-fix-best]"); pg.wait_for_timeout(1200)
        t = E("window.__toasts")
        ok(any("The statement file is not on this computer. Choose demo-nov.pdf again" in x for x in t), "the banner's 'Read page 1 again': it asks for the file (%s)" % t[-1:])
        E("() => { window.__toasts = []; }")
        pg.click("details.bk-menu > summary"); pg.wait_for_timeout(200)
        pg.click("details.bk-menu button:has-text('Read this statement again')"); pg.wait_for_timeout(1200)
        t = E("window.__toasts")
        ok(any("The statement file is not on this computer" in x for x in t) and E("B().fixAll === true"), "More > Read this statement again: the same, the whole statement to be read (%s)" % t[-1:])
        ok(E("typeof fixBreaks === 'function' && typeof readPagesAgain === 'function' && typeof bankReconcile === 'function' && typeof bankAskAccount === 'function'"), "Read again's parts came with the Bank screen's own file")

        print("D. which account, for a file with no account number")
        csv = "Demo Bank\nDate,Narration,Withdrawal,Deposit,Balance\n05/12/2026,UPI/MADEUP SHOP/x@ok,250.00,,9750.00\n06/12/2026,NEFT CR MADEUP CO,,1000.00,10750.00\n"
        E("() => { window.__toasts = []; window.__ask = null; const a0 = window.askConfirm; window.askConfirm = async (o) => { window.__ask = {title: o.title, body: o.body}; return {data: 'a2'}; }; window.__a0 = a0; }")
        E("async (t) => { await uploadStatements([new File([t], 'demo-dec.csv', {type: 'text/csv'})], null, {byHand: true}); }", csv); pg.wait_for_timeout(1200)
        ask = E("window.__ask") or {}
        last = E("JSON.parse(JSON.stringify(B().stmts[B().stmts.length - 1]))")
        ok("Which bank account is demo-dec.csv?" in (ask.get("title") or "") and "No account number could be read" in (ask.get("body") or ""), "the question is asked: %s" % (ask.get("title"),))
        ok(last.get("acctId") == "a2" and last.get("n") == 2, "the statement went to the account chosen (%s, %s lines)" % (last.get("acctId"), last.get("n")))
        ok(not errors, "no page errors (%s)" % errors[:3])
        ctx.close()
    br.close()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
