"""python3 tests/run_hang_purchase_click.py - "Page blocked" by a click on a client's Purchase page (FINCOM-APP-STAGING-K,
staging 08-Dec-2026 15:57 IST, build mxejers5-39bc31 = d5862822e: 2,056 ms in one frame, 2,043 ms of it script, 44 ms
layout; one script, React's click handler X3 = dispatchDiscreteEvent, invoker DIV.onclick, a button, route client/invoices).
Every click on Purchase draws the page again in the click's own task (render: flushSync), and with many bills to review:
  - the review table drew 300 rows, each with a box to choose the payment type; laying them out, the browser measured
    every payment type of every row (whyPass, parts/WhyNotes.jsx, reads the page's layout in the same task, so it is
    script time in the report); a sort by a column compared the bills with localeCompare and its options, which makes a
    collator for each comparison (16,000 for 1,500 bills). Sorting by Bill no. took 2.3 s at 4x, opening a bill 1.4 s,
    "Review them in a table" 1.7 s;
  - the list of bills one at a time drew every bill (each with its TDS worked out, Tag: compute): 0.5-0.6 s a click.
Now the review table draws 100 rows and 100 more as the row under them comes near, its payment type boxes have a width of
their own (the one they took), the sort uses one collator, and a list of more than 500 bills draws 300 at a time; every
bill is still reached by scrolling, in the same order.
Made-up firm and client only: DRAFTS (default 1500) made-up bills to review (half with lines), 2,400 made-up bills
posted through made-up postings of the cloud (the last one failed, half of its bills refused), 600 approved, 150
duplicates, 100 no entry, 50 deleted. The CPU 4x slower (CPU). Checks:
  1. each click's frame (its long animation frame, or the click's own handler when longer), the median of REPS (default
     5), within its limit at 4x (LIMITS; CLICK_MS for one limit for all): a bill in the list (450 ms; 570-630 before,
     300-340 after), "Review them in a table" (1,200; 1,500-1,700 before, 720-920 after), the table sorted by Bill no.
     (1,200; 1,850-2,000 before, 610-870 after), a bill opened from the table (1,000; 900-1,300 before, 520-750 after),
     "One at a time" (1,000; 1,050-1,350 before, 350-650 after);
  2. the same bills: the table sorted by Bill no. lists every bill to review, scrolled to its end, in the order the old
     comparison (localeCompare) gives; the list one at a time reaches every bill, and its last one opens; the payment
     type boxes 140 px wide, as before.
Runs on the React build: app/dist-test (cd app && npm run legacy && npm run build:test), or TDSDESK_SITE."""
import os, sys, threading, functools, http.server, statistics
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANG_PURCHASE_PORT") or 8357)
# each click's limit (CLICK_MS: one for all), at 4x; staging (d5862822e) here, the medians: 570-630, 1,500-1,700,
# 1,850-2,000, 900-1,300, 1,050-1,350 ms; after the fix 300-340, 720-920, 610-870, 520-750, 350-650 ms
LIMITS = {"row": 450, "table": 1200, "sort": 1200, "open": 1000, "one": 1000}
if os.environ.get("CLICK_MS"): LIMITS = {k: int(os.environ["CLICK_MS"]) for k in LIMITS}
CPU = float(os.environ.get("CPU") or 4)
REPS = int(os.environ.get("REPS") or 5)
DRAFTS = int(os.environ.get("DRAFTS") or 1500)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=os.path.abspath(SITE))); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()

# a made-up client with made-up bills in every state
CLIENT = """() => { const c = newCompany({name: 'ZZ Made Up Purchase Co', gstin: '07AAGCL4827M1Z3'}); S.companies[c.id] = c; S.coId = c.id; S.view = 'company'; S.tab = 'invoices'; S.loadingCo = false; render(); return c.id; }"""
SEED = """([cid, nd]) => { const d = S.data[cid] = S.data[cid] || {parties: {}, entries: {}}; d.loaded = true;
  d.entries = d.entries || {}; d.parties = d.parties || {};
  const words = ['printer repair and courier charges', 'office rent for the month', 'electricity bill', 'internet broadband', 'legal consultancy fees', 'freight and cartage'];
  const mkG = (i) => { const b = '07AAZPQ' + String(1000 + i % 9000) + 'K1Z'; return b + gstinCheckChar(b + '0'); };
  for (let i = 0; i < nd; i++){ const e = newEntry('zz-bill-' + i + '.pdf'); e.id = 'zzd' + i; const total = 1000 + (i * 37) % 90000;
    e.x = Object.assign(e.x || {}, {vendorName: 'Made Up Vendor ' + (i % 400), vendorGstin: i % 3 ? mkG(i % 400) : '', vendorPan: '', invoiceNo: 'ZZ-' + ((i * 7919) % 100000),
      invoiceDate: '2026-0' + (1 + i % 9) + '-1' + (i % 9), total, taxable: Math.round(total / 1.18), description: words[i % words.length]});
    if (i % 2) e.x.items = [{desc: 'Made-up line', hsn: '9983', qty: 1, rate: e.x.taxable, taxable: e.x.taxable, gstRate: 18}];
    e.status = 'draft'; d.entries[e.id] = e; }
  const list = [], t0 = Date.parse('2026-10-01T10:00:00Z'), nj = 6, per = 400; let k = 0;
  for (let j = 0; j < nj; j++){ const ids = [], items = [], results = [], at = new Date(t0 + j * 3600e3).toISOString(), last = j === nj - 1;
    for (let i = 0; i < per; i++, k++){ const e = newEntry('zz-post-' + k + '.pdf'); e.id = 'zzp' + k; e.status = 'approved'; e.approvedAt = '2026-09-01T10:00:00Z';
      e.x = Object.assign(e.x || {}, {vendorName: 'Made Up Vendor ' + (k % 300), invoiceNo: 'ZP-' + k, invoiceDate: '2026-08-1' + (k % 9), total: 1000 + k % 9000, taxable: 900});
      const no = last && i % 2 === 1; if (!no){ e.exportedAt = at; e.postVerified = true; }
      d.entries[e.id] = e; ids.push(e.id); items.push({id: e.id, state: no ? 'failed' : 'in_tally', reason: no ? 'Made-up refusal' : ''}); results.push({id: e.id, ok: !no, message: no ? 'Made-up refusal' : 'Created'}); }
    list.push({id: 'zzjob' + j, client_id: cid, company: 'Made Up Co', status: last ? 'failed' : 'done', done: per, n: per, message: '', results, items, entry_ids: ids, created_at: at, updated_at: at, created_by: 'zz'}); }
  CloudJobs.list = list.reverse(); CloudJobs.at = Date.now();
  const mk = (st, i) => { const e = newEntry('zz-more-' + st + i + '.pdf'); e.id = 'zzm' + st.slice(0, 3) + i; e.status = st;
    e.x = Object.assign(e.x || {}, {vendorName: 'Made Up Vendor ' + (i % 300), invoiceNo: 'ZM-' + st[0] + i, invoiceDate: '2026-07-1' + (i % 9), total: 2000 + i % 5000, taxable: 1700});
    if (st === 'approved') e.approvedAt = '2026-09-01T10:00:00Z';
    if (st === 'duplicate') e.dupOf = {entryId: 'zzd' + i, msg: 'Same bill number and supplier as a bill already here'};
    d.entries[e.id] = e; };
  [['approved', 600], ['duplicate', 150], ['rejected', 100], ['deleted', 50]].forEach(([st, n]) => { for (let i = 0; i < n; i++) mk(st, i); });
  refreshStats(cid); return {n: Object.keys(d.entries).length}; }"""
# the click's frame: the long animation frame the click ran in, and the click's handler (window's capture to its bubbling)
INSTR = """() => { window.__loaf = []; window.__ck = null;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__loaf.push([e.startTime, e.duration]))).observe({type: 'long-animation-frame'});
  window.addEventListener('click', () => { window.__ck = {t0: performance.now()}; }, true);
  window.addEventListener('click', () => { if (window.__ck) window.__ck.ms = performance.now() - window.__ck.t0; }, false); }"""
PREP = """([cid, table]) => { S.view = 'company'; S.coId = cid; S.tab = 'invoices'; S.step = null; S.filter = 'draft'; S.reviewTable = table; S.drawerOpen = false;
  S.revSel = new Set(); S.selected = null; S.listSort = {}; render(); window.scrollTo(0, 0); }"""
FRAME = """() => { const ck = window.__ck || {}, t0 = ck.t0 || 0, f = window.__loaf.filter(([s, d]) => s <= t0 + 1 && s + d >= t0 - 1);
  return Math.round(Math.max(ck.ms || 0, ...f.map(([, d]) => d))); }"""

def frame(pg, cdp, cid, table, sel, pre=None):
    pg.evaluate(PREP, [cid, table]); pg.wait_for_timeout(700)
    if pre: pre(); pg.wait_for_timeout(700)
    pg.evaluate("() => { window.__loaf = []; window.__ck = null; }")
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    try:
        pg.locator(sel).first.click(timeout=5000)
        pg.wait_for_timeout(1200)
    finally:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    pg.wait_for_timeout(300)
    return pg.evaluate(FRAME)

def grow_all(pg, rows_sel, sentinel_sel, most=80):
    """scroll the row standing for the rows not drawn yet into view until none is left"""
    for _ in range(most):
        if not pg.evaluate("(q) => { const s = document.querySelector(q); if (s) s.scrollIntoView({block: 'end'}); return !!s; }", sentinel_sel): break
        pg.wait_for_timeout(300)
    return pg.locator(rows_sel).count(), pg.locator(sentinel_sel).count()

try:
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        cid = pg.evaluate(CLIENT); pg.wait_for_timeout(2500)   # (the new client's own loading over first)
        seed = pg.evaluate(SEED, [cid, DRAFTS])
        pg.evaluate(PREP, [cid, False]); pg.wait_for_timeout(3000)
        n = pg.evaluate("(c) => [Object.values(D(c).entries).filter((e) => e.status === 'draft').length, S.tab]", cid)
        ok(n[0] == DRAFTS and n[1] == "invoices" and seed["n"] == DRAFTS + 3300, "a made-up client on Purchase: %d made-up bills, %d to review (%s)" % (seed["n"], n[0], n[1]))
        pg.evaluate(INSTR); cdp = pg.context.new_cdp_session(pg)
        print("\n1. Each click's frame at %gx (median of %d)" % (CPU, REPS))
        to_table = lambda: pg.evaluate("() => { S.reviewTable = true; render(); }")
        cases = [
            ("row", "a bill in the list of bills", False, "#app .queue li:nth-child(6) button", None),
            ("table", "Review them in a table", False, "#app .desk button:has-text('Review them in a table')", None),
            ("sort", "the table sorted by Bill no.", True, "#app table[data-list=rev] thead th button:has-text('Bill no.')", None),
            ("open", "a bill opened from the table", True, "#app table[data-list=rev] tbody tr:nth-child(4) td.pt .pn", None),
            ("one", "One at a time", True, "#app .revfilter button:has-text('One at a time')", None),
        ]
        for k, name, table, sel, pre in cases:
            t = [frame(pg, cdp, cid, table, sel, pre) for _ in range(REPS)]
            ok(statistics.median(t) <= LIMITS[k], "   %s: %d ms (at most %d; %s)" % (name, statistics.median(t), LIMITS[k], t))
        print("\n2. The same bills, every one reached")
        pg.evaluate(PREP, [cid, True]); pg.wait_for_timeout(800)
        pg.locator("#app table[data-list=rev] thead th button:has-text('Bill no.')").first.click(); pg.wait_for_timeout(800)
        got, left = grow_all(pg, "#app table[data-list=rev] tbody tr:not([data-lt-grow])", "#app table[data-list=rev] tbody tr[data-lt-grow]")
        drawn = pg.evaluate("() => [...document.querySelectorAll('#app table[data-list=rev] tbody tr:not([data-lt-grow])')].map((tr) => tr.cells[2].innerText.trim())")
        old = pg.evaluate("""(c) => Object.values(D(c).entries).filter((e) => e.status === 'draft').sort(byDate).map((e, i) => [e.x.invoiceNo || '', i])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en', {numeric: true, sensitivity: 'base'}) || a[1] - b[1]).map((x) => x[0] || '—')""", cid)
        ok(got == DRAFTS and left == 0 and drawn == old, "   the table sorted by Bill no.: %d rows once scrolled to its end (%d still to draw), in localeCompare's order: %s (%s ...)" % (got, left, drawn == old, drawn[:4]))
        w = pg.evaluate("() => { const s = [...document.querySelectorAll('#app table[data-list=rev] tbody select')]; return [Math.min(...s.map((x) => x.offsetWidth)), Math.max(...s.map((x) => x.offsetWidth))]; }")
        ok(w[0] == w[1] == 140, "   the payment type boxes %s px wide (140, as before)" % w)
        pg.evaluate(PREP, [cid, False]); pg.wait_for_timeout(800)
        got, left = grow_all(pg, "#app .queue li:not([data-lt-grow])", "#app .queue li[data-lt-grow]")
        last = pg.evaluate("(c) => Object.values(D(c).entries).filter((e) => e.status === 'draft').sort(byDate).pop().id", cid)
        pg.locator("#app .queue li:not([data-lt-grow]) button").last.click(); pg.wait_for_timeout(800)
        ok(got == DRAFTS and left == 0 and pg.evaluate("() => S.selected") == last and pg.locator("#app .queue li:last-child button[aria-current=true]").count() == 1,
           "   the list one at a time: %d bills once scrolled to its end (%d still to draw); its last one opens (%s)" % (got, left, last))
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
