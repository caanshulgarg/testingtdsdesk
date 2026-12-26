"""python3 run_bank_type_speed.py - typing on the Bank page with a long statement does not block the page (next-fix-page-blocked).

Sentry FINCOM-APP-STAGING-17 (30-Nov-2026) and the bank events of -K, -G, -V: route client/bank, invoker DIV.oninput, the
page blocked 2-7 s, nearly all of it script. Each keystroke in the search box redraws the page (bankSearch: FinComReact.redraw,
then render() 250 ms later), and each drawing re-set two values on the page's root, every time: the Bank bar's
--toast-lift (removed in its effect's clean-up, set again) and the Assistant launcher's --ask-fab-space (set to 0px in its
clean-up, then to its place). A value on <html> is inherited by every element, so each change made the browser work out the
style of the whole page again, about 0.8 s with 1,750 lines shown on this machine, 4 times a drawing, twice a keystroke.

Clearing the search with every line shown blocked the page over 30 s: the table's "More" marks (markClipped) measured a line,
marked it, measured the next, so the browser laid the whole table out again for each of 1,400 lines.
Now: the search filters once typing pauses (the box keeps the letters itself); the root's values change only when they
change; the marks are measured first, then set; the panel's place (--bk-top) is measured only while it is open; a line's
ledger list (#acBox) does not have the launcher go over the page's 15,000 buttons again; Arc's table's hover rule has no :has().

A made-up client, a made-up statement of 2,000 lines, the Assistant's launcher on (as when signed in). Per keystroke: from the
key to the next frame drawn, in Chromium. Twice: as the statement opens (100 lines drawn), and with all of them shown (as after
scrolling to its end: 1,750, the lines in Tally for over a day are not listed).
  1. the search box: each key under the bound; the drawing 250 ms after the last key, and Clear, under 2 s (the watch's
     "Page blocked"; Clear with every line shown under CLEAR_ALL_MS, 6 s: 3 s here, 1,400 lines put back in the page, and
     over 30 s before); the lines found are the ones shown, the cursor stays in the box with every letter
  2. the "set them all to" box and a line's ledger box: each key under the bound
  3. as before: the toast above the Bank bar (--toast-lift), the launcher's room at the foot (--ask-fab-space)
Bounds (this machine: 40-90 ms a key as it opens, up to about 300 ms in a line's box with 1,750 lines drawn; before, 2-9 s
a key in the search box and 1.2 s in a line's box): BOUND_MS (150) as the statement opens; with every line shown
BOUND_ALL_MS (250) in the search and "set them all to" boxes and three times that in a line's box (each key there redraws the
ledger list, and every change to a page this long costs the browser about 0.1 s of style: the page's :has() rules).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_type_speed.py"""
import os, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TYPE_SPEED_PORT") or 8171)
N = int(os.environ.get("N") or 2000)
BOUND = float(os.environ.get("BOUND_MS") or 150)
BOUND_ALL = float(os.environ.get("BOUND_ALL_MS") or 250)
BLOCK = 2000   # the watch's "Page blocked" (app/src/hangWatch.js LONG_MS)
CLEAR_ALL = float(os.environ.get("CLEAR_ALL_MS") or 6000)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

# a made-up client and statement: 60 made-up parties, every eighth line in Tally, the rest to do or suggested or ready
SETUP = """([N, LIMIT]) => {
  const c = newCompany({name: "ZZ MADE UP TRADERS", gstin: "09AAAAA0000A1Z5"}); c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}];
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const parties = Array.from({length: 60}, (_, i) => "MADEUP PARTY " + i);
  const states = ["attention", "suggested", "attention", "ready", "suggested", "attention", "sent", "attention"];
  let bal = 2500000;
  const rows = Array.from({length: N}, (_, i) => { const out = i % 3 !== 1, amt = [2000, 28788, 2970, 1000, 100000, 5.9, 16200, 1482][i % 8] * (1 + (i % 5) / 10), p = parties[i % 60];
    bal += out ? -amt : amt;
    const d = new Date(Date.UTC(2026, 3, 1) + Math.floor(i / 8) * 86400000).toISOString().slice(0, 10);
    return {id: "r" + i, fp: "fp" + i, date: d, debit: out ? r2(amt) : 0, credit: out ? 0 : r2(amt), bal: r2(bal),
      narr: (out ? "UPI/DR/" : "NEFT CR ") + p + "/UTR" + (100000 + i) + "/PAYMENT FOR INVOICE " + i, dec: {name: p, mode: out ? "UPI" : "NEFT", utr: "UTR" + (100000 + i)},
      ledger: states[i % 8] === "attention" ? "" : p, state: states[i % 8], tally: states[i % 8] === "sent" ? {guid: "g" + i} : undefined, balOk: true,
      why: states[i % 8] === "attention" ? ["No ledger found for this party."] : []}; });
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "ICICI", acct: "0214", from: rows[0].date, to: rows[N - 1].date, opening: 2500000, closing: bal, totDr: 0, totCr: 0}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: parties.map((p) => ({name: p, group: "Sundry Creditors"})).concat([{name: "ICICI Bank", group: "Bank Accounts"}, {name: "MADEUP CHARGES", group: "Indirect Expenses"}]), importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "all", grouped: false, showSettings: false, q: "", limit: LIMIT, pendingRule: null, busy: "",
    createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  // signed in, the Assistant on: its launcher at the foot of the page (parts/AssistantLauncher.jsx)
  Cloud.on = () => true; ASST.st().settings = {enabled: true};
  render(); }"""
LONG = """() => { window.__lf = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push(Math.round(e.duration)))).observe({type: 'long-animation-frame', buffered: false}); } catch (e) {} }"""
NEXT_FRAME = "() => new Promise((d) => requestAnimationFrame(() => setTimeout(() => d(performance.now()), 0)))"

with sync_playwright() as p:
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    br = p.chromium.launch()

    def case(limit, bound, label):
        print(label)
        pg = br.new_page(viewport={"width": 1440, "height": 900}); errors.clear(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.route("https://**/*", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.evaluate(SETUP, [N, limit]); pg.wait_for_timeout(4000)
        # (next-fix-bank-speed4: the lines in sight drawn, the others standing in the rows around them, their words hidden
        # until found: ListTable's win)
        rows = lambda: pg.locator("#app table.bk-table tbody tr[data-rid]").count() + pg.locator("#app table.bk-table tbody [data-lt-find]").count()
        shown = rows()
        ok(shown == min(limit, 1750), "  a made-up statement of %d lines, %d of them drawn" % (N, shown))
        ok(pg.locator("[data-asst-launch]").count() == 1, "  the Assistant's launcher is on the page")
        pg.evaluate(LONG)
        def typein(sel, text):
            pg.click(sel); pg.wait_for_timeout(300); pg.evaluate("() => { window.__lf = []; }")
            times = []
            for ch in text:
                t0 = pg.evaluate("performance.now()"); pg.keyboard.type(ch); t1 = pg.evaluate(NEXT_FRAME)
                times.append(round(t1 - t0))
            pg.wait_for_timeout(1500)   # the drawing 250 ms after the last key (bankSearch: later("bq", render, 250))
            return times, sorted(pg.evaluate("window.__lf"), reverse=True)
        t, lf = typein('#app input[aria-label="Search the statement"]', "PARTY 1")
        print("       search, per key (ms):", t, " long frames:", lf[:4])
        ok(max(t) < bound, "  1. each key in the search box under %d ms (the slowest %d ms)" % (bound, max(t)))
        ok(not lf or lf[0] < BLOCK, "  1. the drawing after typing under %d ms (%s)" % (BLOCK, lf[:1] or "no long frame"))
        n = pg.evaluate("bankVisibleRows().length")
        ok(n == pg.evaluate("B().rows.filter((r) => /PARTY 1/i.test(r.narr) && !bankOld(r)).length") and rows() == min(n, limit) and n > 0, "  1. the lines found are the ones shown (%d)" % n)
        ok(pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Search the statement" and pg.input_value('#app input[aria-label="Search the statement"]') == "PARTY 1",
           "  1. the cursor stays in the box, with every letter typed")
        t2, lf2 = typein('#app input[aria-label="Ledger for all found"]', "MADEUP")
        print("       set them all to, per key (ms):", t2, " long frames:", lf2[:4])
        ok(max(t2) < bound, "  2. each key in \"set them all to\" under %d ms (the slowest %d ms)" % (bound, max(t2)))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(200); pg.evaluate("() => { window.__lf = []; }")
        pg.click('#app .bk-found button:has-text("Clear")'); pg.wait_for_timeout(2500)
        lf = sorted(pg.evaluate("window.__lf"), reverse=True)
        ok(rows() == shown and pg.input_value('#app input[aria-label="Search the statement"]') == "", "  1. Clear: the box empty, every line drawn again (%d)" % rows())
        # every line drawn again after Clear: about 3 s here (1,400 lines put back in the page), was over 30 s
        cb = BLOCK if limit <= 100 else CLEAR_ALL
        ok(not lf or lf[0] < cb, "  1. Clear under %d ms (%s)" % (cb, lf[:1] or "no long frame"))
        att = pg.evaluate("B().rows.find((r) => r.state === 'attention').id")
        lb = bound if limit <= 100 else bound * 3
        t3, lf3 = typein('#app input[data-bled="%s"]' % att, "MADEUP CH")
        print("       a line's ledger box, per key (ms):", t3, " long frames:", lf3[:4])
        ok(max(t3) < lb, "  2. each key in a line's ledger box under %d ms (the slowest %d ms)" % (lb, max(t3)))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        root = pg.evaluate("() => { const h = document.documentElement.style; return [h.getPropertyValue('--toast-lift'), h.getPropertyValue('--ask-fab-space')]; }")
        ok(root[0].endswith("px") and int(root[0][:-2]) > 0, "  3. the toast stays above the Bank bar (--toast-lift %s)" % root[0])
        ok(root[1].endswith("px"), "  3. the launcher's room at the foot is kept (--ask-fab-space %s)" % root[1])
        ok(not errors, "  no page errors" + ("" if not errors else ": " + errors[0]))
        pg.close()

    case(100, BOUND, "A. as the statement opens (100 lines drawn)")
    case(N, BOUND_ALL, "B. every line shown")
    br.close(); srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
