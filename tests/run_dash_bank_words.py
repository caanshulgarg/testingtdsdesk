"""python3 run_dash_bank_words.py - the client Overview's Bank card, and the new look's list of statements, never say a
statement is fine when it is not (next-dash-words-tests). Made-up lines only. For every mix of: a line held by the
running-balance check (badRows), a line a person let through with "Amount checked" (okRows), a filtered sheet holding
only some of the bank's lines (gapRows), opening and closing that do not agree with the lines (summaryOk false), and pages
not read (cut), the card:
  1 says "Every line fits the running balance" only when none of them is so, and never "adds up";
  2 says each one that is so, in plain words, and the count that needs a person (the held lines) first;
  3 nor does the repair's message when no line is held; the list of statements (new look) says a filtered sheet and pages not read too, also beside held lines.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_dash_bank_words.py"""
import os, itertools, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("DBW_PORT") or 8391)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

SIGNIN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CLIENT = r"""async () => {
  const c = newCompany({name: "Zeta Test Traders"}); c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: "Zeta Bank"}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); window.__cid = c.id; return c.id; }"""
# o: {bad, ok, gap, sum, cut}; four made-up lines, opening 1,000.00
BANK = r"""(o) => {
  const L = (i, date, debit, credit, balance) => ({id: "s1-" + i, fp: "fp-s1-" + i, date, debit, credit, balance, narr: "NEFT LINE " + i, state: "ready", ledger: "Sundry", userSet: true, balOk: true});
  const rows = [L(0, "2026-08-04", 0, 500, 1500), L(1, "2026-08-05", 200, 0, 1300), L(2, "2026-08-06", 50, 0, 1250), L(3, "2026-08-07", 0, 100, 1350)];
  if (o.bad) rows[1].balOk = false, rows[1].state = "attention";
  if (o.ok) { const r = rows[2]; r.balOk = null; r.amtOk = {date: r.date, debit: r.debit, credit: r.credit, by: "a.person@example.com", at: "2026-08-10T10:00:00Z"}; }
  const st = {id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-08-04", to: "2026-08-07", n: 4, opening: 1000, closing: 1350,
    badRows: o.bad ? 1 : 0, okRows: o.ok ? 1 : 0, gapRows: o.gap ? 2 : 0, summaryOk: o.sum ? false : true, fileName: "made-up.pdf", uploadedAt: "2026-08-10T10:00:00Z"};
  if (o.cut) st.cut = [3, 5, ""];
  S.bank = {cid: window.__cid, loading: false, stmts: [st], cur: "s1", rows, rules: [], wrules: [], ledgers: {list: [], live: true}, newLed: [], keys: {}, books: {}, filter: "all",
    grouped: false, q: "", limit: 500, sel: new Set(), sticky: new Set(), hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  render(); }"""
CARD = "() => { const c = document.querySelector('#app .dash-card[data-tone=sky]'); return c ? c.innerText : null; }"
FLAGS = ("bad", "ok", "gap", "sum", "cut")
WORDS = {"bad": "1 line does not fit the running balance", "ok": "1 entry was checked by a person", "gap": "only some of the bank",
         "sum": "opening and closing do not agree with its lines", "cut": "Pages 4 to 5 were not read"}

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(SIGNIN); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(CLIENT); E("goClient('dash')"); pg.wait_for_timeout(800)
    pg.click("#app [data-dash-more] > summary"); pg.wait_for_timeout(300)
    for bits in itertools.product((0, 1), repeat=len(FLAGS)):
        o = dict(zip(FLAGS, bits)); on = [k for k in FLAGS if o[k]]
        E(BANK, o)
        pg.wait_for_function("() => { const c = document.querySelector('#app .dash-card[data-tone=sky] .note'); return c && c.innerText.length > 0; }", timeout=10000)
        t = E(CARD) or ""
        note = t[t.find("Closing"):] if "Closing" in t else t
        name = "+".join(on) or "clean"
        if not on:
            ok("Every line fits the running balance" in note, "%s: says every line fits (%s)" % (name, note.replace("\n", " ")[:160]))
            continue
        # (next-fix-bank-plus, 04-Dec-2026) the opening and closing are said only with a line held; alone, nothing to say
        if on == ["sum"]:
            ok(WORDS["sum"] not in note, "sum: the opening/closing words only with a line held (%s)" % note.replace("\n", " ")[:160])
            continue
        if o["sum"] and not o["bad"]: on = [k for k in on if k != "sum"]
        said = [k for k in on if WORDS[k] in note]
        first = not o["bad"] or note.find(WORDS["bad"]) <= min(note.find(WORDS[k]) for k in on)
        ok("Every line fits" not in note and "adds up" not in note and said == on and first,
           "%s: never fine, says each%s (%s)" % (name, ", the held line first" if o["bad"] else "", note.replace("\n", " ")[:200]))
    # (review) lines with no balance are never checked: never "Every line fits" for them; one unread page; plurals
    E(BANK, {}); E("() => { S.bank.rows.forEach(r => { r.balance = null; r.balOk = null; }); render(); }"); pg.wait_for_timeout(300)
    t = E(CARD) or ""
    ok("Every line fits" not in t and "no running balance, so its lines were not checked" in t, "no balance at all: not called fine (%s)" % t.replace("\n", " ")[-120:])
    E(BANK, {}); E("() => { S.bank.rows.slice(2).forEach(r => { r.balance = null; r.balOk = null; }); render(); }"); pg.wait_for_timeout(300)
    t = E(CARD) or ""
    ok("Every line fits" not in t and "2 lines have no balance to check" in t, "some lines with no balance: said (%s)" % t.replace("\n", " ")[-120:])
    E(BANK, {}); E("() => { S.bank.rows[1].balOk = false; S.bank.rows[2].balOk = false; S.bank.stmts[0].cut = [4, 5]; render(); }"); pg.wait_for_timeout(300)
    t = E(CARD) or ""
    ok("2 lines do not fit the running balance" in t and "Page 5 was not read" in t, "plural held lines, one unread page (%s)" % t.replace("\n", " ")[-140:])
    # (review 6) a line held only because the statement does not show its side (sideAsk): said as the Bank banner says it,
    # never "does not fit the running balance", nor the opening/closing words for it alone
    E(BANK, {"bad": 1, "sum": 1}); E("() => { const r = S.bank.rows[1]; r.sideAsk = true; r.unsure = true; S.bank.stmts[0].askRows = 1; render(); }"); pg.wait_for_timeout(300)
    t = E(CARD) or ""
    ok("1 line: the statement does not show whether money was paid out or received" in t and "fit the running balance" not in t and WORDS["sum"] not in t, "a line held only to ask its side: the banner's words, nothing more (%s)" % t.replace("\n", " ")[-200:])
    # the repair (Read those pages again) with no line held: never "Every line fits" beside totals that disagree or pages not read
    for o in ({"sum": 1}, {"cut": 1}, {}):
        E(BANK, o); E("() => { window.__t = []; if (!window.__t0) { const t0 = window.__t0 = window.toast; window.toast = function (m) { window.__t.push(String(m)); return t0.apply(this, arguments); }; } }")
        E("fixBreaks()"); pg.wait_for_timeout(200)
        t = " ".join(E("window.__t"))
        good = ("Every line already fits" in t) if not o else ("Every line" not in t and ("do not agree" in t if "sum" in o else "not read" in t))
        ok(good, "the repair, %s: %s" % ("+".join(o) or "clean", t[:160]))
    # 3: the new look's list of statements
    p2 = br.new_page(viewport={"width": 1440, "height": 700}); p2.on("pageerror", lambda e: errors.append(str(e)))
    p2.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    p2.goto("http://localhost:%d/" % PORT); p2.wait_for_timeout(2500); p2.evaluate(SIGNIN); p2.wait_for_timeout(800)
    p2.evaluate(CLIENT); p2.evaluate("() => { S.tab = 'bank'; S.view = 'company'; }")
    if p2.evaluate("!!window.loadBankOverlap && !window.BankOverlap"): p2.evaluate("window.loadBankOverlap()")
    for o, want in (({"gap": 1}, ["only some of the bank"]), ({"cut": 1}, ["ages were not read"]), ({"bad": 1, "cut": 1, "gap": 1}, ["1 line does not agree with the running balance", "ages were not read", "only some of the bank"]),
                    ({"bad": 1, "sum": 1, "ask": 1}, ["1 line: the statement does not show whether money was paid out or received"])):
        p2.evaluate(BANK, o)
        if o.get("ask"): p2.evaluate("() => { const r = S.bank.rows[1]; r.sideAsk = true; r.unsure = true; S.bank.stmts[0].askRows = 1; }")
        p2.evaluate("() => { S.nlBankTab = 'stmts'; render(); }"); p2.wait_for_timeout(1000)
        li = p2.evaluate("(document.querySelector('[data-nl-stmt=\"s1\"]') || {}).innerText || ''")
        ok(li and all(w in li for w in want) and not (o.get("ask") and ("agree with the running balance" in li or "opening and closing" in li)), "the list of statements, %s: says %s (%s)" % ("+".join(o), want, li.replace("\n", " ")[:200]))
    p2.close()
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
