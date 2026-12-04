"""python3 run_bank_amount_checked.py - a bank line held by the running-balance check, let through by a person who checked
its amount against the bank's statement (next-bank-amount-checked; the owner, 30-Nov-2026: "bank posting should not be
held"). Made-up lines only. Checked:
 R1 the line's own details: one plain sentence and "Amount checked"; nothing else sets it
 R2 what was confirmed is kept (date, withdrawal, deposit, who, when), shown in the details and the line's history;
    a changed amount drops it and the line is held again (at Post too)
 R3 the row keeps a neutral mark; the header never says "adds up" while a line is checked or the totals disagree;
    the statement counts it apart (okRows), the held count stays true
 R4 confirming a line Claude read without its balance never lets the next line through
 R5 auto-posting stops on it, in plain words; the repair does not say every line fits
 R6 Post sends it (guard 3 lets it through), counted as posted
 R7 "Not checked" takes it back: held again
Screenshots (deviceScaleFactor 2) when BAC_SHOTS is set.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_amount_checked.py"""
import os, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BAC_PORT") or 8387)
SHOTS = os.environ.get("BAC_SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

SETUP = r"""async (o) => {
  const G = "Zeta Test Traders", BANK = "Zeta Bank", RCPT = "Sundry Receipts", PAY = "Sundry Payments";
  const c = newCompany({name: G}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  // opening 1,000.00; the bank's copy: +500 1,500 / -200 1,300 / -50 1,250 / +100 1,350. Line 2 read as 300 (misread)
  const L = (i, date, debit, credit, balance, x) => Object.assign({id: "s1-" + i, fp: "fp-s1-" + i, date, debit, credit, balance, dirSure: true, narr: (credit ? "NEFT CR PARTY " : "NEFT DR VENDOR ") + i,
    dec: {name: (credit ? "PARTY " : "VENDOR ") + i, mode: "NEFT"}, ledger: credit ? RCPT : PAY, state: "ready", userSet: true}, x || {});
  const rows = o.claude ? [L(0, "2026-08-04", 0, 500, 1500, {needBal: true}), L(1, "2026-08-05", 200, 0, null, {needBal: true}), L(2, "2026-08-06", 50, 0, o.nextBal || 1250, {needBal: true}), L(3, "2026-08-07", 0, 100, 1350, {needBal: true})]
    : [L(0, "2026-08-04", 0, 500, 1500), L(1, "2026-08-05", 300, 0, 1300), L(2, "2026-08-06", 50, 0, 1250), L(3, "2026-08-07", 0, 100, 1350)];
  const meta = {opening: 1000, closing: 1350}, chk = checkBalances(rows, meta);
  // (a statement read before this change: the line after one without a balance was let through then)
  if (o.claude && o.nextBal) rows[2].balOk = true, chk.bad = 1;
  const st = {id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-08-04", to: "2026-08-07", n: 4, opening: 1000, closing: 1350, badRows: chk.bad, okRows: 0, gapRows: 0, summaryOk: chk.summaryOk, fileName: "made-up.pdf", uploadedAt: new Date().toISOString()};
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: PAY, group: "Sundry Creditors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true;
  window.checkBankBalance = async () => null; window.dupCopy = async () => null; window.postReconcile = () => 0; window.bankSentHeal = async () => ({n: 0, rows: []});
  Object.assign(Bridge.st, {state: "up", version: "2.5.1", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true;
  window.__sent = []; window.__toasts = [];
  const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Bridge.post = async (p) => { const ids = p.vouchers.map(v => v.id); window.__sent.push(ids); return {ok: true, company: G, results: ids.map(id => ({id, ok: true, verified: true, guid: "g-" + id}))}; };
  if (window.loadBankOverlap && !window.BankOverlap) await window.loadBankOverlap();
  render(); return {bad: chk.bad, summaryOk: chk.summaryOk}; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}, device_scale_factor=2); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    shot = lambda name, sel=None: (os.makedirs(SHOTS, exist_ok=True), (pg.locator(sel).first.screenshot(path=os.path.join(SHOTS, name)) if sel else pg.screenshot(path=os.path.join(SHOTS, name)))) if SHOTS else None
    s0 = E(SETUP, {}); pg.wait_for_timeout(800)
    ok(s0["bad"] == 1 and E("B().rows[1].balOk") is False, "line 2 (300 read where the bank shows 200) is held (%s)" % s0)
    # (review 2, item 5) the words are seen: a measured box at every width, never the 0-px header
    box = "(sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), t: e.innerText}; }"
    for w in (390, 1024, 1440, 1920):
        pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(300)
        bx = E(box, "[data-bank-held]")
        ok(bx and bx["w"] >= min(300, w - 60) and bx["h"] >= 20 and "1 line doesn\u2019t match the bank\u2019s running balance" in bx["t"] and "won\u2019t post it yet" in bx["t"], "%d px: the held line is said, seen (%s)" % (w, bx and {k: bx[k] for k in ("w", "h")}))
        if SHOTS and w == 390: pg.locator("[data-bank-held]").screenshot(path=os.path.join(SHOTS, "5-banner-held-390px.png"))
    pg.set_viewport_size({"width": 1440, "height": 950}); pg.wait_for_timeout(300)
    if SHOTS: pg.locator("[data-bank-held]").screenshot(path=os.path.join(SHOTS, "5-banner-held.png"))
    ok("adds up" not in E("(document.querySelector('.bk-check') || {}).innerText || ''") and "do not agree" not in E("(document.querySelector('.bk-check') || {}).innerText || ''"), "no unseen words left in the header")
    # R1: the line's own details
    E("() => { B().drawer = 's1-1'; render(); }"); pg.wait_for_timeout(500)
    dr = E("(document.querySelector('[data-amt-check]') || {}).innerText || ''")
    ok("does not follow the running balance" in dr and "may be missing from this file" in dr and E("!!document.querySelector('[data-amt-check] [data-drawer-act=amountok]')"), "the details: one plain sentence and Amount checked: %s" % dr[:200])
    shot("1-held-line-details.png", "[data-bank-drawer]")
    nAuto = E("document.querySelectorAll('[data-drawer-act=amountok]').length")
    ok(nAuto == 1, "one button, on that line only (%d)" % nAuto)
    # R6 before: Post holds it (guard 3)
    E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(300)
    ok(E("window.__sent") == [["s1-0", "s1-2", "s1-3"]] and E("B().rows[1].state") == "attention", "unchecked, Post leaves it out (%s)" % E("window.__sent"))
    # R1/R2: press
    E("() => { B().rows.forEach(r => { if (r.id === 's1-1') r.state = 'ready'; }); B().filter = 'all'; B().drawer = 's1-1'; render(); }"); pg.wait_for_timeout(400)
    E("document.querySelector('[data-drawer-act=amountok]').click()"); pg.wait_for_timeout(500)
    a = E("B().rows[1].amtOk") or {}
    ok(a.get("date") == "2026-08-05" and a.get("debit") == 300 and a.get("credit") == 0 and a.get("by") and a.get("at"), "what was confirmed is kept: date, withdrawal, deposit, who, when (%s)" % a)
    dd = E("(document.querySelector('[data-amt-checked]') || {}).innerText || ''"); hist = E("(document.querySelector('[data-drawer-history]') || {}).innerText || ''")
    ok(dd.startswith("Amount checked by ") and "Not checked" in dd and "Amount checked by" in hist, "the details say who checked it and when, and its history keeps it: %s | %s" % (dd[:90], hist[-120:].replace("\n", " ")))
    shot("2-checked-line-details.png", "[data-bank-drawer]")
    # R3: row mark, header, counts
    mk = E("(() => { const m = document.querySelector('[data-rid=\"s1-1\"] [data-amt-ok]'); return m ? m.title : ''; })()")
    ok(mk.startswith("Amount checked by"), "its row keeps a neutral mark with who checked it: %s" % mk)
    shot("3-checked-line-row.png", "[data-rid=\"s1-1\"]")
    for w in (390, 1440):
        pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(300)
        bx = E(box, "[data-bank-checked-banner]")
        ok(bx and bx["w"] >= min(300, w - 60) and bx["h"] >= 20 and "1 entry was checked by a person" in bx["t"], "%d px: the checked line is said, seen (%s)" % (w, bx and {k: bx[k] for k in ("w", "h")}))
    pg.set_viewport_size({"width": 1440, "height": 950}); pg.wait_for_timeout(300)
    bn = E("(document.querySelector('[data-bank-checked-banner]') || {}).innerText || ''")
    # (next-fix-bank-plus, 05-Dec-2026) the opening and closing are said only with lines held
    ok("1 entry was checked by a person" in bn and "opening and closing do not agree" not in bn, "the statement's note, seen on the page, says it (no opening/closing words without held lines): %s" % bn)
    if SHOTS:
        E("() => { B().drawer = null; render(); }"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(SHOTS, "4-statement-with-checked-line.png"), clip={"x": 60, "y": 40, "width": 1380, "height": 420})
    stc = E("(() => { const s = curStmt(); return {bad: s.badRows, ok: s.okRows}; })()")
    ok(stc == {"bad": 0, "ok": 1}, "the statement counts it apart (%s)" % stc)
    E("() => { curStmt().summaryOk = false; render(); }"); pg.wait_for_timeout(300)
    hd = E("(document.querySelector('[data-bank-checked-banner]') || {}).innerText || ''")
    ok("opening and closing do not agree" not in hd and "adds up" not in hd, "with the totals not agreeing too: still no opening/closing words without held lines: %s" % hd[:150])
    E("() => { curStmt().summaryOk = true; render(); }")
    # R5: auto-posting, the repair
    ap = E("""(async () => { if (typeof AutoPost !== 'object' && window.loadAutoPost) await window.loadAutoPost(); if (typeof AutoPost !== 'object') return null;
      try { const o = AutoPost.bankCheck(B().rows[1], {env: {}, cfg: {}, idx: new Map()}); return o.stops; } catch (e){ return 'threw ' + e.message; } })()""")
    ok(isinstance(ap, list) and any("a person checked its amount" in x for x in ap), "auto-posting stops on it, in plain words (%s)" % ap)
    E("window.__toasts = []; fixBreaks()"); pg.wait_for_timeout(300)
    ok(not any("Every line already fits" in t for t in E("window.__toasts")), "the repair never says every line fits: %s" % E("window.__toasts"))
    # R6: Post sends it
    E("() => { window.__sent = []; }")
    E("postBankToTally(['s1-1'])"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(300)
    ok(E("window.__sent") == [["s1-1"]] and E("B().rows[1].state") == "sent" and (E("B().postReport") or {}).get("posted") == 1, "Post sends it, counted as posted (%s)" % E("window.__sent"))
    # R7 and R2 (a change): a fresh statement
    E(SETUP, {}); pg.wait_for_timeout(400)
    E("() => { B().drawer = 's1-1'; render(); }"); pg.wait_for_timeout(300)
    E("document.querySelector('[data-drawer-act=amountok]').click()"); pg.wait_for_timeout(300)
    E("document.querySelector('[data-drawer-act=amountundo]').click()"); pg.wait_for_timeout(300)
    ok(E("B().rows[1].balOk") is False and not E("B().rows[1].amtOk") and E("curStmt().badRows") == 1 and E("!!document.querySelector('[data-amt-check]')"), "Not checked: held again, the button back")
    hist = E("(document.querySelector('[data-drawer-history]') || {}).innerText || ''")
    ok("Check taken back by" in hist, "its history keeps both: %s" % hist[-160:].replace("\n", " "))
    E("document.querySelector('[data-drawer-act=amountok]').click()"); pg.wait_for_timeout(300)
    E("() => { const r = B().rows[1]; r.debit = 310; window.__sent = []; render(); }"); pg.wait_for_timeout(300)
    ok(not E("document.querySelector('[data-rid=\"s1-1\"] [data-amt-ok]')"), "its amount changed: no longer marked as checked")
    E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(300)
    ok("s1-1" not in (E("window.__sent") or [[]])[0] and E("B().rows[1].balOk") is False and not E("B().rows[1].amtOk"), "and at Post it is held again, not sent (%s)" % E("window.__sent"))
    # R4: a line Claude read without its balance; the next line's balance is wrong (a statement read before this change let it through)
    E(SETUP, {"claude": True, "nextBal": 1100}); pg.wait_for_timeout(400)
    E("() => { B().drawer = 's1-1'; render(); }"); pg.wait_for_timeout(300)
    dr = E("(document.querySelector('[data-amt-check]') || {}).innerText || ''")
    ok("Claude read this line without its balance" in dr, "a Claude line without its balance says so: %s" % dr[:100])
    E("document.querySelector('[data-drawer-act=amountok]').click()"); pg.wait_for_timeout(300)
    ok(E("B().rows[1].balOk") is None and E("B().rows[2].balOk") is False and E("curStmt().badRows") == 1, "confirmed; the next line (1,100 where 1,250 is due) is held, never let through (%s)" % E("B().rows.map(r => r.balOk)"))
    # (review 2, item 2) the new look's list of statements says it too
    p2 = br.new_page(viewport={"width": 1440, "height": 700}, device_scale_factor=2); p2.on("pageerror", lambda e: errors.append(str(e)))
    p2.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    p2.goto("http://localhost:%d/" % PORT); p2.wait_for_timeout(2500); p2.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); p2.wait_for_timeout(800)
    p2.evaluate(SETUP, {}); p2.wait_for_timeout(500)
    p2.evaluate("() => { const r = B().rows[1]; r.amtOk = {date: r.date, debit: r.debit, credit: r.credit, by: 'a.person@example.com', at: new Date().toISOString()}; r.balOk = null; Object.assign(curStmt(), {badRows: 0, okRows: 1, summaryOk: false}); S.nlBankTab = 'stmts'; render(); }"); p2.wait_for_timeout(1200)
    li = p2.evaluate("(document.querySelector('[data-nl-stmt=\"s1\"]') || {}).innerText || ''")
    ok("1 entry was checked by a person" in li and "opening and closing do not agree" not in li, "the list of statements says it: %s" % li.replace("\n", " ")[:160])
    if SHOTS and li: p2.locator("[data-nl-stmts]").screenshot(path=os.path.join(SHOTS, "6-statements-list.png"))
    p2.close()
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
