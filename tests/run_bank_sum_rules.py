"""python3 run_bank_sum_rules.py - the Bank page of 18-Dec-2026 (the owner, Safari, staging): "why we are showing 270 in rules ..
why is the amber line .. it should have an option to delete". New look, made-up client and lines only.
Rules (app/src/parts/BankSettings.jsx RulesPanel, app/src/newlook/Bank.jsx):
  1. the tab's count is what the panel lists: written rules, firm-wide rules and the rules learned from choices (b.rules,
     which the tab counted and the panel never showed: "Rules 270" over "No rules for … yet");
  2. the learned ones are listed (party, money, ledger) with Forget; Forget one: it leaves the list, the books' rules and the
     tab's count; Forget all learned asks first.
The amber line (app/src/parts/BankChecks.jsx FixBanner, app/src/lib/bankSum.js):
  3. a statement whose kept figures are from an earlier reading (summaryOk false, totals of fewer lines) but whose lines now
     agree (opening - withdrawals + deposits = closing, every line counted, one set aside among them): no amber line, and
     its kept figures are put right (summaryOk true, the totals of its lines), saved with the statement;
  4. lines that do not agree: the line says the sum, the closing and the gap in rupees; a line of exactly the gap is offered
     (Show this line); one of half the gap, as read on the wrong side;
  5. Dismiss (×): the line goes, st.sumOff kept with the statement (its record), still gone after the statement is opened
     again; a change of the gap brings it back;
  6. no page errors.
SHOTS=<dir>: screenshots."""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BSR_PORT") or 8527)
SHOTS = os.environ.get("SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# 12 lines from an opening of 2,00,000: the running balance carried line by line; line 0 set aside (ignored)
SETUP = r"""async () => {
  const G = "Zeta Demo Advisory Pvt Ltd", BANK = "Demo Bank ··0042";
  const c = newCompany({name: G, gstin: "09AAKCZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0042", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const amts = [46250, 14000, 15000, 38250, 33032, 17400, 250000, 130680, 20000, 200000, 65624, 54000], cr = new Set([6, 9]);
  let bal = 200000;
  const rows = amts.map((a, i) => { const isCr = cr.has(i); bal = Math.round((bal + (isCr ? a : -a)) * 100) / 100;
    return {id: "s1-" + i, fp: "a1|2026-10-" + String(8 + i).padStart(2, "0") + "|" + i, date: "2026-10-" + String(8 + i).padStart(2, "0"), debit: isCr ? 0 : a, credit: isCr ? a : 0, balance: bal,
      narr: (isCr ? "NEFT CR DEMO PAYER " : "NEFT DR DEMO PAYEE ") + i, dec: {name: (isCr ? "DEMO PAYER " : "DEMO PAYEE ") + i, mode: "NEFT"}, ledger: "", state: i === 0 ? "ignored" : "attention", balOk: true, userSet: false, page: 1}; });
  const st = {id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0042", from: "2026-10-08", to: "2026-10-19", n: rows.length, opening: 200000, closing: bal,
    totDr: 656817, totCr: 17400, summaryOk: false, fileName: "Demo 0042.pdf", uploadedAt: "2026-10-31T09:09:10.242Z", counts: {attention: 11, ignored: 1}};
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rowsOf: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: "Salary Payable", group: "Current Liabilities"}, {name: "Office Rent", group: "Indirect Expenses"}], importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 2000, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null,
    hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  rows.forEach(r => { S.bank.keys[r.fp] = "s1"; });
  // three rules learned from choices, one written
  const at = "2026-12-01T10:00:00Z";
  S.bank.rules = [{key: "DEMO PAYEE 1", dir: "out", ledger: "Salary Payable", auto: true, label: "DEMO PAYEE 1", at}, {key: "DEMO PAYEE 2", dir: "out", ledger: "Office Rent", auto: true, label: "DEMO PAYEE 2", at},
    {key: "DEMO PAYER 6", dir: "in", ledger: "Salary Payable", auto: true, label: "DEMO PAYER 6", at}];
  const w = newRule({}); w.when.text = ["DEMO PAYEE 3"]; w.when.dir = "out"; w.then.ledger = "Office Rent"; S.bank.wrules = [w];
  window.__saved = []; const sb = window.saveBank; window.saveBank = function (w) { window.__saved.push(JSON.stringify(w || {})); return sb.apply(this, arguments); };
  S.nlBankTab = "lines"; render();
  return {closing: bal, wrules: S.bank.wrules.length};
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1500, "height": 1000}, device_scale_factor=2 if SHOTS else 1)
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    s0 = pg.evaluate(SETUP); pg.wait_for_timeout(2500)
    # 3. lines that agree: no amber line, the kept figures put right
    st = pg.evaluate("() => { const s = S.bank.stmts[0]; return {ok: s.summaryOk, dr: s.totDr, cr: s.totCr, saved: window.__saved.slice()}; }")
    ok(pg.locator("[data-bank-checked-banner]").count() == 0 and "do not agree with its lines" not in pg.inner_text("#app"),
       "3. the lines agree (2,00,000 - withdrawals + deposits = %s): no amber line" % s0["closing"])
    ok(st["ok"] is True and st["dr"] == 434236 and st["cr"] == 450000 and any("stmts" in x for x in st["saved"]),
       "   and the statement's kept figures are put right and saved: summaryOk %s, withdrawals %s, deposits %s (were 6,56,817 and 17,400)" % (st["ok"], st["dr"], st["cr"]))
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "bank-sum-agrees.png"))
    # 4. a gap: the closing misread by 54,000 (exactly one line), then by 2 x 33,032 (a line on the wrong side)
    pg.evaluate("() => { const s = S.bank.stmts[0]; s.closing = Math.round((s.closing + 54000) * 100) / 100; s.summaryOk = false; render(); }"); pg.wait_for_timeout(800)
    t = pg.locator("[data-bank-checked-banner]").inner_text() if pg.locator("[data-bank-checked-banner]").count() else ""
    ok("gap of ₹54,000.00" in t and "but it closes at" in t and "One line of exactly ₹54,000.00" in t and pg.locator("[data-bank-checked-banner] .linkbtn", has_text="Show this line").count() == 1,
       "4. a gap of 54,000: said with the sum and the closing, the one line of exactly the gap offered (%s)" % t[:240].replace("\n", " "))
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "bank-sum-gap.png"))
    pg.locator("[data-bank-checked-banner] .linkbtn", has_text="Show this line").click(); pg.wait_for_timeout(500)
    ok(pg.evaluate("() => (S.bank.focus && S.bank.focus.ids || []).join(',')") == "s1-11", "   Show this line shows the line of 54,000 (s1-11)")
    pg.evaluate("() => { S.bank.focus = null; const s = S.bank.stmts[0]; s.closing = Math.round((s.closing - 54000 - 2 * 33032) * 100) / 100; render(); }"); pg.wait_for_timeout(800)
    t = pg.locator("[data-bank-checked-banner]").inner_text() if pg.locator("[data-bank-checked-banner]").count() else ""
    ok("gap of ₹66,064.00" in t and "wrong side" in t, "   a gap of twice a line (66,064): that line offered as read on the wrong side (%s)" % t[-160:].replace("\n", " "))
    # 5. Dismiss
    pg.locator("[data-bank-sum-dismiss]").click(); pg.wait_for_timeout(800)
    st = pg.evaluate("() => { const s = S.bank.stmts[0]; return {off: s.sumOff, saved: window.__saved.slice(-2)}; }")
    ok(pg.locator("[data-bank-checked-banner]").count() == 0 and st["off"] == -66064 and any("stmts" in x for x in st["saved"]),
       "5. Dismiss: the amber line goes, kept with the statement (sumOff %s, saved with the statements)" % st["off"])
    pg.evaluate("() => { S.nlBankTab = 'stmts'; render(); }"); pg.wait_for_timeout(500); pg.evaluate("() => { S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(800)
    ok(pg.locator("[data-bank-checked-banner]").count() == 0, "   still gone after going to Statements and back")
    pg.evaluate("() => { const s = S.bank.stmts[0]; s.closing = Math.round((s.closing + 1000) * 100) / 100; render(); }"); pg.wait_for_timeout(800)
    ok(pg.locator("[data-bank-checked-banner]").count() == 1 and "gap of ₹65,064.00" in pg.locator("[data-bank-checked-banner]").inner_text(), "   the gap changed (65,064): the amber line is back")
    # 1-2. Rules: the tab's count is what the panel lists
    pg.evaluate("() => { const s = S.bank.stmts[0]; s.closing = Math.round((s.closing + 65064) * 100) / 100; render(); }"); pg.wait_for_timeout(500)
    n_tab = pg.evaluate("() => { const e = document.querySelector('[data-nl-banktab=rules] .nl-tab-n'); return e ? e.textContent : ''; }")
    pg.locator("[data-nl-banktab=rules]").click(); pg.wait_for_timeout(1200)
    firm = pg.evaluate("() => firmRules().length")
    learned = pg.locator("[data-bank-learned]")
    ok(n_tab == str(s0["wrules"] + firm + 3) and learned.count() == 1 and learned.get_attribute("data-bank-learned") == "3",
       "1. the Rules tab says %s: %d written + %d firm-wide + %d learned, the learned ones in the panel (%s)" % (n_tab, s0["wrules"], firm, 3, learned.get_attribute("data-bank-learned") if learned.count() else "none"))
    learned.locator("summary").click(); pg.wait_for_timeout(400)
    rows = pg.locator("[data-bank-learned] tbody tr").all_inner_texts()
    ok(len(rows) == 3 and "DEMO PAYEE 2" in rows[1] and "Office Rent" in rows[1] and "going out" in rows[1], "2. the learned rules listed: %s" % [r.replace("\t", " | ") for r in rows])
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "bank-rules-learned.png"), full_page=True)
    pg.locator('[data-learned-forget="DEMO PAYEE 2"]').click(); pg.wait_for_timeout(800)
    n_tab2 = pg.evaluate("() => { const e = document.querySelector('[data-nl-banktab=rules] .nl-tab-n'); return e ? e.textContent : ''; }")
    ok(pg.evaluate("() => S.bank.rules.map(r => r.key).join(',')") == "DEMO PAYEE 1,DEMO PAYER 6" and n_tab2 == str(int(n_tab) - 1) and pg.locator("[data-bank-learned] tbody tr").count() == 2
       and any("rules" in x for x in pg.evaluate("() => window.__saved.slice(-1)")),
       "   Forget DEMO PAYEE 2: gone from the list, the books' rules and the count (%s -> %s), saved" % (n_tab, n_tab2))
    pg.locator("[data-bank-learned] button", has_text="Forget all learned").click(); pg.wait_for_timeout(600)
    ok(pg.locator(".modal, [role=dialog], [data-confirm]").count() > 0 and "Forget all 2 saved rules?" in pg.inner_text("body"), "   Forget all learned asks first")
    ok(not errors, "6. no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
