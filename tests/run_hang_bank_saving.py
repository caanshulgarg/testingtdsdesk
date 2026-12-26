"""python3 tests/run_hang_bank_saving.py - "Page blocked" on Bank after a cloud answer (FINCOM-APP-STAGING-M, staging
26-Dec-2026 09:17 UTC, release fincom-app-f58d1b70e, build my408022-a968e3: 4,713 ms of script, invoker Promise.resolve
at character 955324 of legacy.js, route client/bank, last_ui input, ui_el input:text). Character 955324 is Cloud.readText
(src/js/27): the turn was what ran after a small answer from FinCom's cloud (Sentry's namesDecode "context line" is only
line 1 of the file). On a large client's Bank page that turn saved the client (Ledgers' cloud read -> ledgersChanged ->
Store.saveCompany -> cloudSoon -> Live.saving) or ended a save (cloudPushNow -> Live.saved), and each said "Saving…" /
"Saved 09:17" by drawing the WHOLE page again at once (Live.top -> renderTop -> FinComReact.redraw): every bank line drawn
(thousands once the list is scrolled to its end) re-rendered for a chip in the top bar, then the page's own drawing did it
once more. Now the chip is drawn by itself (FinComReact.chip, app/src/store.js, as the switcher and the Assistant's panel);
the page is drawn by whatever changed it, as before.
Made-up data only: a client of LEDGERS (4,000) ledgers and a statement of LINES (5,000) lines, most to review, every
line drawn (as after scrolling to the end). Signed in to a stand-in for FinCom's cloud (every request answered here,
nothing leaves the machine). Checks:
  1. Live.saving() and Live.saved() on that page: each within CHIP_MS (default 60; a whole drawing was 400-800 ms here,
     2 s at a 4x slower CPU), the chip saying "Saving…", then "Saved hh:mm";
  2. a client saved there (Store.saveCompany, as ledgersChanged does after the ledger list is read): within CHIP_MS,
     "Saving…" shown; the save sent (the stand-in got the client) and "Saved" shown after it, with no long task over
     LONG_MS (default 300) from the save to its end;
  3. the page as before: the same lines drawn, and a drawing of the page (render) still shows the chip's state;
  4. (review of 0a8d25556) a look-only member's change to the books' work refused by the server (42501): on the Books page
     the "Look-only access" note shows at once (no other drawing), the chip says look-only, never "Saved" nor "Saving…";
     on Bank, another change: nothing sent, the chip still look-only, not "Saving…";
  5. a save of the books' work that failed, then went through: the "Not saved to the server yet" note shown, then gone at
     once when the retry clears it;
  6. the sidebar's "Synced hh:mm" follows the chip (drawn with it), without the whole page.
Runs on the React build: TDSDESK_SITE=../app/dist-test (default) python3 tests/run_hang_bank_saving.py"""
import os, sys, re, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BANK_SAVING_PORT") or 8641)
LEDGERS = int(os.environ.get("LEDGERS") or 4000)
LINES = int(os.environ.get("LINES") or 5000)
CHIP_MS = float(os.environ.get("CHIP_MS") or 60)
LONG_MS = float(os.environ.get("LONG_MS") or 300)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 20); go(); })"
LT = "() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({type: 'longtask', buffered: true}); }"
# the longest task from t0 on
LONGEST = "(t0) => Math.round(window.__lt.filter((x) => x[0] >= t0 - 5).reduce((a, x) => Math.max(a, x[1]), 0))"
# a client of nL ledgers, a statement of nB lines: a fifth ready, a fifth suggested, the rest with no ledger yet
BANK = """async ([nL, nB]) => {
  const c = newCompany({name: 'Made Up Bank Client', gstin: ''}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  c.bankAccounts = [{id: 'a1', bank: 'Made Up Bank', acct: '0001', ledger: 'Made Up Bank'}];
  const leds = [{name: 'Made Up Bank', group: 'Bank Accounts'}, {name: 'Made Up Cash', group: 'Cash-in-Hand'}];
  for (let i = 0; i < nL; i++) leds.push({name: 'Made Up Ledger ' + i, group: i % 3 ? 'Sundry Creditors' : 'Sundry Debtors'});
  const words = ['MADEUP SHOP', 'MADEUP RENT', 'MADEUP POWER', 'MADEUP FUEL', 'MADEUP CAB', 'MADEUP FOOD'];
  const rows = Array.from({length: nB}, (_, i) => { const w = words[i % words.length] + ' ' + (i * 7919 % 100000), k = i % 5;
    return {id: 's1-' + i, fp: 'fp' + i, date: '2025-05-' + String(1 + i % 28).padStart(2, '0'), debit: i % 2 ? 0 : 100 + i, credit: i % 2 ? 100 + i : 0, bal: 0,
      narr: 'UPI/' + (400000000000 + i) + '/' + w, dec: {name: w, mode: 'UPI', utr: String(400000000000 + i)}, ledger: k < 2 ? 'Made Up Ledger ' + (i % nL) : '',
      state: k === 0 ? 'ready' : k === 1 ? 'suggested' : 'attention', source: k === 1 ? 'history' : '', balOk: true, why: []}; });
  await BankDB.set('stmts:' + c.id, [{id: 's1', acctId: 'a1', bank: 'Made Up Bank', acct: '0001', from: '2025-05-01', to: '2025-05-28', opening: 0, closing: 0, n: nB, counts: countStates(rows)}]);
  await BankDB.set('stmt:' + c.id + ':s1', rows);
  await BankDB.set('ledgers:' + c.id, {list: leds, importedAt: new Date().toISOString(), live: true});
  Store.saveCompany(c); return c.id; }"""
# signed in to the stand-in (no request reaches a real cloud: every one is answered by route() below)
SIGN_IN = """() => { Cloud.setSess({access_token: 't', refresh_token: 'r', at: Date.now(), expires_in: 3600, user_id: 'u-made-up', email: 'made-up@zz.test'});
  Cloud.st.firm = 'f-made-up'; Cloud.st.state = 'ok'; Cloud.st.role = 'owner'; Live.sv = {state: 'saved', at: Date.now() - 120000}; render(); }"""
CHIP = "() => { const e = document.querySelector('.tsave'); return e ? e.textContent : ''; }"
SENT, SBI, MODE = [], [], ["ok"]
def answer(route):
    req = route.request
    if req.method != "GET" and "/rest/v1/clients" in req.url: SENT.append(req.url)
    # the books' work (BookItems, src/js/54): taken, refused as for a look-only member, or failed once
    if "/rest/v1/rpc/save_book_items" in req.url:
        SBI.append(MODE[0])
        if MODE[0] == "refuse": return route.fulfill(status=403, body='{"code": "42501", "message": "permission denied: not allowed for a look-only member"}', content_type="application/json")
        if MODE[0] == "fail": return route.fulfill(status=400, body='{"message": "made up failure"}', content_type="application/json")
        return route.fulfill(status=200, body='{"ok": true, "items": []}', content_type="application/json")
    # (a cloud without the setting-by-setting merge, migration 233: the client sent whole, as before; app/src/lib/firmMerge.js)
    body = '{"ok": false, "missing": true}' if "/rest/v1/rpc/record_merge" in req.url else "[]"
    route.fulfill(status=200, body=body, content_type="application/json")

try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.route(re.compile(r"^https://[^/]+/(rest|auth|functions|storage|realtime)/v1/.*"), answer)
        pg.goto(URL); pg.evaluate(READY)
        cid = pg.evaluate(BANK, [LEDGERS, LINES])
        pg.goto("about:blank"); pg.goto(URL + "#/today"); pg.evaluate(READY); pg.evaluate(LT); pg.wait_for_timeout(800)
        pg.evaluate("(cid) => { openCompany(cid).then(() => goClient('bank')); }", cid)
        pg.wait_for_function("() => typeof B === 'function' && B() && B().rows.length > 0 && !B().sugRun && document.querySelector('#app table[data-list=\\'bank\\'] tbody tr')", timeout=120000)
        pg.evaluate(SIGN_IN); pg.wait_for_timeout(1500)
        # every line to review drawn, as after scrolling the list to its end (next-fix-bank-speed4: the lines in sight drawn,
        # the others standing in the rows above and below them, their words hidden until found: ListTable's win)
        pg.evaluate("() => { const b = B(); b.filter = 'review'; b.limit = 100000; render(); }"); pg.wait_for_timeout(2500)
        drawn = pg.evaluate("() => (document.querySelectorAll('#app table[data-list=\\'bank\\'] tbody tr[data-rid]').length + document.querySelectorAll('#app table[data-list=\\'bank\\'] [data-lt-find]').length)")
        print("1. Saving… and Saved on a Bank page of %d lines drawn" % drawn)
        ok(drawn >= LINES * 3 // 5, "the lines to review drawn (%d)" % drawn)
        pg.wait_for_timeout(1500)
        r = pg.evaluate("""() => { const chip = () => (document.querySelector('.tsave') || {}).textContent || '';
          let t = performance.now(); Live.saving(); const a = performance.now() - t, sa = chip();
          t = performance.now(); Live.saved(); const b = performance.now() - t, sb = chip();
          return {a: Math.round(a), b: Math.round(b), sa, sb}; }""")
        ok(r["a"] <= CHIP_MS and r["sa"] == "Saving…", "Live.saving(): %d ms (within %d), the chip says %r" % (r["a"], CHIP_MS, r["sa"]))
        ok(r["b"] <= CHIP_MS and r["sb"].startswith("Saved "), "Live.saved(): %d ms (within %d), the chip says %r" % (r["b"], CHIP_MS, r["sb"]))

        print("2. the client saved on that page (as ledgersChanged does after the ledger list is read)")
        pg.wait_for_timeout(1500)
        SENT.clear(); t0 = pg.evaluate("() => performance.now()")
        r = pg.evaluate("""(cid) => { const t = performance.now(); CO(cid).bankNote = 'made up ' + Date.now(); Store.saveCompany(CO(cid));
          return {ms: Math.round(performance.now() - t), chip: (document.querySelector('.tsave') || {}).textContent || ''}; }""", cid)
        ok(r["ms"] <= CHIP_MS and r["chip"] == "Saving…", "Store.saveCompany: %d ms (within %d), the chip says %r" % (r["ms"], CHIP_MS, r["chip"]))
        pg.wait_for_function("() => Live.sv.state === 'saved'", timeout=20000); pg.wait_for_timeout(1500)
        lt = pg.evaluate(LONGEST, t0)
        ok(len(SENT) > 0 and pg.evaluate(CHIP).startswith("Saved "), "the save sent (%d client save(s) to the stand-in), the chip says %r" % (len(SENT), pg.evaluate(CHIP)))
        ok(lt <= LONG_MS, "from the save to its end: the longest task %d ms (within %d)" % (lt, LONG_MS))

        print("3. the page as before")
        n2 = pg.evaluate("() => { render(); return (document.querySelectorAll('#app table[data-list=\\'bank\\'] tbody tr[data-rid]').length + document.querySelectorAll('#app table[data-list=\\'bank\\'] [data-lt-find]').length); }")
        ok(n2 == drawn, "the same lines drawn after a drawing of the page (%d, %d)" % (drawn, n2))
        pg.evaluate("() => { Live.saving(); render(); }")
        ok(pg.evaluate(CHIP) == "Saving…", "a drawing of the page shows the chip's state (%r)" % pg.evaluate(CHIP))
        pg.evaluate("() => { Live.sv = {state: 'saved', at: Date.now()}; }")

        NOTE = "() => document.querySelector('#app').innerText"
        LOOK = "Look-only access: changes here are not saved for the firm"
        print("4. a look-only member: the change refused")
        pg.evaluate("() => goClient('books')"); pg.wait_for_timeout(2500)
        MODE[0] = "refuse"; SBI.clear()
        pg.evaluate("(cid) => BookItems.schedule(cid)", cid)
        pg.wait_for_function("(cid) => BookSync.of(cid).readonly === true", arg=cid, timeout=20000)
        chip = pg.evaluate(CHIP)
        ok(SBI == ["refuse"] and LOOK in pg.evaluate(NOTE), "the note shows at once on the Books page (%r)" % [x for x in pg.evaluate(NOTE).split("\n") if "Look-only" in x][:1])
        ok(chip and not chip.startswith("Saved") and chip != "Saving…" and "Look-only" in chip, "the chip says %r (not Saved, not Saving…)" % chip)
        pg.evaluate("() => goClient('bank')"); pg.wait_for_timeout(2500)
        pg.evaluate("(cid) => BookItems.schedule(cid)", cid); pg.wait_for_timeout(1500)
        chip = pg.evaluate(CHIP)
        ok(SBI == ["refuse"] and "Look-only" in chip, "on Bank, another change: nothing sent (%d sends), the chip says %r" % (len(SBI), chip))

        print("5. a failed save of the books' work, then the retry")
        pg.evaluate("(cid) => { BookSync.of(cid).readonly = false; Live.sv = {state: 'saved', at: Date.now()}; goClient('books'); }", cid); pg.wait_for_timeout(2500)
        MODE[0] = "fail"
        pg.evaluate("(cid) => { CO(cid).madeUpEdit = 1; BookItems.st[cid].clean = null; BookItems.schedule(cid); }", cid)
        pg.wait_for_function("(cid) => !!(BookItems.st[cid] || {}).error", arg=cid, timeout=20000); pg.wait_for_timeout(500)
        ok("Not saved to the server yet" in pg.evaluate(NOTE), "the failure is said by the work")
        MODE[0] = "ok"
        pg.evaluate("(cid) => BookItems.schedule(cid)", cid)
        pg.wait_for_function("(cid) => !(BookItems.st[cid] || {}).error", arg=cid, timeout=20000); pg.wait_for_timeout(300)
        ok("Not saved to the server yet" not in pg.evaluate(NOTE) and pg.evaluate(CHIP).startswith("Saved "), "the retry went through: the note gone at once, the chip says %r" % pg.evaluate(CHIP))

        print("6. the sidebar's Synced time")
        pg.evaluate("() => goClient('bank')"); pg.wait_for_timeout(2500)
        r = pg.evaluate("""() => { const at = new Date(2026, 0, 1, 7, 42).getTime(); Cloud.st.lastSync = at; Live.saving(); Live.saved();
          return [(document.querySelector('[data-trust-short]') || {}).textContent || '', 'Synced ' + fmtTime(at)]; }""")
        ok(r[0] == r[1], "the sidebar says %r (%r)" % (r[0], r[1]))
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors (%s)" % "; ".join(errors[:3]))
print("\n" + ("%d FAILED" % len(fails) if fails else "all passed")); sys.exit(1 if fails else 0)
