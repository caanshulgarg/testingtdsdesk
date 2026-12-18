"""python3 run_gst_wait_ui.py - no GSTR-3B figure before its table-4 credit is in (next-zero-exceptions, third review M1).
The credit (app/src/lib/itcFinal.js) comes in a file of its own with app/src/lib/gstr1Fix.js; until it is in, the page
works out no 3B at all (app/src/lib/gstWait.js), the MIS says "Working out GST..." and keeps nothing worked out without it,
and My MIS (which imports that file itself) is drawn only with it. That file failing even after FinCom's one refresh:
reported to Sentry, a banner, GST figures paused. On the React build (app/dist-test, or TDSDESK_SITE), the made-up books
of tests/fixtures/books (mymis_stand.py). Made-up data only.
  1. a cold open straight to My MIS with that file held back: no 3B worked out (GSTR.threeBm says not ready), the MIS's
     compliance says gstWait with no figure, a run is not kept (b.mis.last untouched, the run says gstWait); once the file
     is in: My MIS's GST summary drawn with the figures of the MIS's own compliance;
  2. that file failing twice (FinCom refreshes once, it fails again): reported (window.__fincomReport), the banner "Part of
     FinCom could not load - GST figures are paused. Reload to try again", GST still not worked out, and the MIS says so."""
import os, sys, re, time
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from mymis_stand import SETUP, start, mymis, W, cell, serve, BOOKS, MASTER, PORT as SPORT
PORT = int(os.environ.get("GSTWAIT_PORT") or 8394); serve(PORT)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
FILE = re.compile(r".*/assets/gstr1Fix-[^/]*\.js(\?.*)?$")
# Sentry's report hook, as src/sentry.js puts it, caught here (and never replaced by the real one)
HOOK = """window.__reports = []; Object.defineProperty(window, '__fincomReport', {configurable: true, get(){ return (e, g) => window.__reports.push([String(e && e.message || e), String(g || '')]); }, set(v){}});"""
PAUSED = "Part of FinCom could not load \u2014 GST figures are paused. Reload to try again."

with sync_playwright() as p:
    br = p.chromium.launch()
    print("1. a cold open straight to My MIS, the credit's file held back")
    ctx = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    held = []
    def hold(route):
        held.append(route)
    ctx.route(FILE, hold)
    cid = start(pg)
    pg.evaluate("goClient('books:mymis')"); W(pg, 1500)
    st = pg.evaluate("""() => { const b = S.books, last0 = b.mis && b.mis.last; let threw = '';
      try { GSTR.threeBm(GSTR.months()[0], ''); } catch (e) { threw = String(e.message); }
      const c = MIS.compliance(b.vouchers.reduce((a, v) => v.date < a ? v.date : a, '99999999'), b.vouchers.reduce((a, v) => v.date > a ? v.date : a, '0'));
      const r = MIS.runNow(Audit.fyStart(MIS.shift(Audit.today(), 0, 0)), Audit.today());
      return {ok: MIS.gstOk(), threw, wait: c.gstWait, n: c.gst.length, runWait: !!(r && r.gstWait), kept: (b.mis && b.mis.last) === last0, mymis: !!document.querySelector('[data-mymis]')}; }""")
    ok(len(held) >= 1 and not st["ok"], "the credit's file asked for and held back: GST not ready (%s asks)" % len(held))
    ok(st["threw"] == "Working out GST\u2026", "no 3B worked out without its credit: GSTR.threeBm says not ready (%r)" % st["threw"])
    ok(st["wait"] is True and st["n"] == 0, "the MIS's compliance: gstWait, and no GST figure at all (never 0)")
    ok(st["runWait"] and st["kept"], "a run of the MIS meanwhile says gstWait and is not kept (b.mis.last untouched)")
    ok(not st["mymis"], "My MIS is not drawn before its file with the credit is in")
    for r in held: r.continue_()
    ctx.unroute(FILE)
    for _ in range(80):
        if pg.locator("[data-mymis]").count(): break
        W(pg, 100)
    W(pg, 600)
    if pg.locator('[data-mm-tpl="gst"]').count(): pg.click('[data-mm-tpl="gst"]'); W(pg, 1500)
    after = pg.evaluate("""() => { const b = S.books, ms = GSTR.months(), f = ms[0] + '01', t = ms[ms.length - 1] + '28', c = MIS.compliance(f, t);
      return {ok: MIS.gstOk(), wait: c.gstWait, due: c.gst.reduce((a, g) => a + g.due, 0), cells: [...document.querySelectorAll('[data-mm-block] [data-mm-cell]')].length, txt: (document.querySelector('[data-mymis]') || {}).innerText || ''}; }""")
    ok(after["ok"] and after["wait"] is False, "once the file is in: GST ready, the compliance gives its figures")
    ok(after["cells"] > 0 and "Working out GST" not in after["txt"], "My MIS's GST summary drawn with figures (%s cells)" % after["cells"])
    ctx.close()

    print("2. the credit's file failing twice")
    ctx = br.new_context(viewport={"width": 1366, "height": 900}, service_workers="block"); ctx.add_init_script(HOOK)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    asks = []
    def fail(route):
        asks.append(route.request.url); route.abort()
    ctx.route(FILE, fail)
    pg.goto("http://localhost:%d/" % SPORT[0]); W(pg, 6000)   # (FinCom refreshes once by itself; the file fails again)
    for _ in range(60):
        if pg.locator("[data-gst-paused]").count(): break
        W(pg, 250)
    ban = pg.locator("[data-gst-paused]")
    ok(len(asks) >= 2, "asked for twice (before and after FinCom's one refresh: %s)" % len(asks))
    ok(ban.count() == 1 and PAUSED in ban.inner_text() and ban.is_visible(), "a visible banner: %r" % (ban.inner_text() if ban.count() else ""))
    rep = pg.evaluate("() => window.__reports")
    ok(any(g in ("gst-credit-file", "chunk-failed") for _, g in rep), "reported to Sentry as an error, not only a breadcrumb (%s)" % rep)
    cid = pg.evaluate(SETUP, {"books": BOOKS, "master": MASTER, "items": []}); W(pg, 600)
    st = pg.evaluate("""() => { let threw = ''; try { GSTR.threeBm(GSTR.months()[0], ''); } catch (e) { threw = String(e.message); }
      const ms = GSTR.months(), c = MIS.compliance(ms[0] + '01', ms[ms.length - 1] + '28'); return {threw, wait: c.gstWait, n: c.gst.length, paused: !!window.FCGstPaused}; }""")
    ok(st["threw"] == PAUSED and st["wait"] and st["n"] == 0 and st["paused"], "GST figures stay paused, said in the same words (%r)" % st["threw"])
    ctx.close()
    ok(not [e for e in errors if "gstr1Fix" not in e and "dynamically imported" not in e and "GST" not in e], "no other page errors (%s)" % errors[:3])
    br.close()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
