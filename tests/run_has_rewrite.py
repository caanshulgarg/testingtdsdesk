"""python3 tests/run_has_rewrite.py - the :has() rules taken out of the hot path match the same elements (next-fix-freezes-2).

A :has() over a common element (any button, .note, the first child of anything) made the browser do more at every change
to the page: on a Bank page of 1,750 lines each change cost about 165 ms of style, 45 ms of it without any :has() rule
(tests/run_freeze_speed.py). Three families are now plain selectors, with the same specificity:
  - header.top .headrow:has(> .sbar) ...      -> .headrow.headrow-sbar ...  (the head row, app/src/TopBar.jsx, never holds a
    .sbar: these match nothing, before and after); .headrow:not(:has(> .sbar)) -> .headrow:not(.headrow-sbar) (every one)
  - .asst-panel > :first-child:has(h2) ...    -> .asst-panel > div:first-child ...  (a drawer's header, which holds its h2)
  - .asst-card:has(> .asst-tablewrap) ...     -> .asst-card.asst-card-table ...  (set where the card draws its table)
Checks, on real pages (Clients, Today, a client's Overview, Purchase, Bank, Sales, GST, Settings, the Assistant open with
an answer that has a table, one with none, one with no rows; the check before filing drawer) at 1440 and 390 px wide, in
the light theme, in the dark one and with the new look: for every element of the page, each old selector (kept here)
matches it exactly when its new one does; the built CSS has the new selectors and none of the old.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_has_rewrite.py"""
import os, sys, glob, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HAS_PORT") or 8431)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

PAIRS = [
    ("header.top .headrow:has(> .sbar)", "header.top .headrow.headrow-sbar"),
    ("header.top .headrow:has(> .sbar) > .tbar", "header.top .headrow.headrow-sbar > .tbar"),
    ("header.top .headrow:has(> .sbar) > .topright", "header.top .headrow.headrow-sbar > .topright"),
    ("header.top .headrow:has(> .sbar) > .sbar", "header.top .headrow.headrow-sbar > .sbar"),
    ("header.top .headrow:has(> .sbar) > .sbar button", "header.top .headrow.headrow-sbar > .sbar button"),
    ("header.top .headrow:not(:has(> .sbar))", "header.top .headrow:not(.headrow-sbar)"),
    (".asst-panel > :first-child:has(h2)", ".asst-panel > div:first-child"),
    (".asst-panel > :first-child:has(h2) h2", ".asst-panel > div:first-child h2"),
    (".asst-panel > :first-child:has(h2) > button", ".asst-panel > div:first-child > button"),
    (".asst-card:has(> .asst-tablewrap)", ".asst-card.asst-card-table"),
    (".asst-card:has(> .asst-tablewrap) > header", ".asst-card.asst-card-table > header"),
    (".asst-card:has(> .asst-tablewrap) > .note", ".asst-card.asst-card-table > .note"),
    (".asst-card:has(> .asst-tablewrap) > .linkbtn", ".asst-card.asst-card-table > .linkbtn"),
]
SAME = """(pairs) => { const els = [...document.querySelectorAll('*')], bad = [], hits = {};
  for (const [a, b] of pairs){ let n = 0; for (const el of els){ const x = el.matches(a), y = el.matches(b); if (x) n++; if (x !== y && bad.length < 5) bad.push([a, b, el.tagName + '.' + el.className]); } hits[a] = n; }
  return {n: els.length, bad, hits}; }"""
# a made-up client with bills, a statement and sales invoices; the Assistant shown (signed in, on) with made-up answers
SETUP = """async () => {
  const c = newCompany({name: "ZZ MADE UP TRADERS", gstin: "09AAAAA0000A1Z5"}); c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}];
  S.companies[c.id] = c; D(c.id).loaded = true; const d = S.data[c.id] = S.data[c.id] || {parties: {}, entries: {}}; d.loaded = true;
  for (let i = 0; i < 30; i++){ const e = newEntry('zz-' + i + '.pdf'); e.id = 'zz' + i; e.x = Object.assign(e.x || {}, {vendorName: 'Made Up Vendor ' + (i % 7), invoiceNo: 'ZZ-' + i, invoiceDate: '2026-04-1' + (i % 9), total: 1180 + i, taxable: 1000 + i}); e.status = i % 3 ? 'draft' : 'approved'; d.entries[e.id] = e; }
  const rows = Array.from({length: 40}, (_, i) => ({id: "r" + i, fp: "fp" + i, date: "2026-04-" + String(1 + i % 28).padStart(2, "0"), debit: i % 2 ? 0 : 100 + i, credit: i % 2 ? 200 + i : 0, bal: 1000, narr: "UPI/MADEUP PARTY " + (i % 5), dec: {name: "MADEUP PARTY " + (i % 5)}, ledger: i % 3 ? "MADEUP PARTY " + (i % 5) : "", state: ["attention", "ready", "suggested", "sent"][i % 4], balOk: true, why: []}));
  await BankDB.set("stmts:" + c.id, [{id: "s1", acctId: "a1", bank: "ICICI", acct: "0214", from: rows[0].date, to: rows[39].date, opening: 1000, closing: 1000, n: 40}]); await BankDB.set("stmt:" + c.id + ":s1", rows);
  Cloud.on = () => true; ASST.st().settings = {enabled: true};
  return c.id; }"""
ASK = """() => { const t = ASST.turns(); t.length = 0;
  t.push({id: 'zt1', q: 'Made-up question one', text: 'A made-up answer with a table.', done: true, labels: ['books'],
    results: [{tool: 'ledger', label: 'books', title: 'Made-up table', columns: [{k: 'date', label: 'Date', t: 'date'}, {k: 'amt', label: 'Amount', t: 'amount'}], rows: [{date: '2026-04-01', amt: 100}, {date: '2026-04-02', amt: 250}]},
      {tool: 'none', label: 'books', title: 'Nothing found', none: true, why: 'Made-up reason.', columns: [], rows: []},
      {tool: 'empty', label: 'books', title: 'No rows', columns: [{k: 'amt', label: 'Amount', t: 'amount'}], rows: []}]});
  ASST.open(); ASST.draw(); }"""
PAGES = [("clients", "() => navHome('clients')"), ("today", "() => navHome('today')"),
         ("overview", "(cid) => Route.apply('#/c/' + cid + '/dash')"), ("purchase", "() => goClient('bills')"),
         ("bank", "() => goClient('bank')"), ("sales", "() => goClient('sales')"), ("gst", "() => goClient('books:gst')"),
         ("settings", "() => goSettings(null)")]

css = "".join(open(f).read() for f in glob.glob(os.path.join(SITE, "assets", "*.css")) + glob.glob(os.path.join(SITE, "*.css")))
print("0. the built CSS")
flat = css.replace(" ", "")
ok(all(x in flat for x in (".headrow.headrow-sbar", ".headrow:not(.headrow-sbar)", ".asst-panel>div:first-child", ".asst-card.asst-card-table"))
   and not any(x in flat for x in (":has(>.sbar)", ":first-child:has(h2)", ":has(>.asst-tablewrap)")),
   "the new selectors are in the built CSS, none of the old (%d bytes of CSS)" % len(css))
with sync_playwright() as p:
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    br = p.chromium.launch()
    for scheme in ("light", "dark", "newlook"):
        for w, h in ((1440, 900), (390, 844)):
            print("%s, %d px" % (scheme, w))
            pg = br.new_page(viewport={"width": w, "height": h}, color_scheme="dark" if scheme == "dark" else "light"); pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused")); pg.route("https://**/*", lambda r: r.abort("connectionrefused"))
            pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
            pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
            cid = pg.evaluate(SETUP)
            if scheme == "newlook": pg.evaluate("() => { if (typeof setNewLook === 'function') setNewLook(true); else document.documentElement.classList.add('nl'); render(); }")
            pg.wait_for_timeout(600)
            total, hits = 0, {}
            for name, js in PAGES:
                pg.evaluate("(cid) => { if (cid) { S.coId = S.coId || cid; } }", cid)
                if name == "overview": pg.evaluate(js, cid)
                else: pg.evaluate(js)
                pg.wait_for_timeout(1500)
                for asst in (False, True):
                    if asst: pg.evaluate(ASK); pg.wait_for_timeout(900)
                    r = pg.evaluate(SAME, [list(x) for x in PAIRS]); total += r["n"]
                    for k, v in r["hits"].items(): hits[k] = hits.get(k, 0) + v
                    ok(not r["bad"], "   %s%s: every one of %d elements matched by each old selector exactly when by its new one%s" % (name, " with the Assistant open" if asst else "", r["n"], "" if not r["bad"] else ": %s" % r["bad"]))
                    if asst: pg.evaluate("() => ASST.close()"); pg.wait_for_timeout(500)
            # the check before filing (parts/PreFile.jsx), a drawer of its own with the same panel class
            try:
                pg.evaluate("() => { if (typeof PreFile === 'object' && PreFile.open) PreFile.open('gst', '09', '202604'); }"); pg.wait_for_timeout(800)
                r = pg.evaluate(SAME, [list(x) for x in PAIRS]); np = pg.evaluate("document.querySelectorAll('.asst-panel').length")
                ok(not r["bad"], "   the check before filing (drawers open: %d): the same elements (%d)" % (np, r["n"]))
                pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
            except Exception as e: print("       (the check before filing not opened here: %s)" % str(e)[:80])
            ok(hits.get(".asst-card:has(> .asst-tablewrap)", 0) > 0 and hits.get(".asst-panel > :first-child:has(h2)", 0) > 0 and hits.get("header.top .headrow:not(:has(> .sbar))", 0) > 0,
               "   the rules were met on these pages: %s" % {k.split(" ")[-1] if len(k) > 40 else k: v for k, v in hits.items() if v})
            pg.close()
    br.close(); srv.shutdown()
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
