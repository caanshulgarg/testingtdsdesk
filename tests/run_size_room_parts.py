"""python3 run_size_room_parts.py - next-size-room's files of their own, each blocked, then reachable again: what the person sees.

  1. the guide's words (src/js/34-help-texts.js): blocked, "How this tab works" says "The guide couldn't be loaded. Check the
     connection and press Try again." with Try again; asked three times, one Sentry report; Try again with the line back
     shows the guide;
  2. the seldom-used parts (src/js/22-rare-parts.js): blocked, the OCR test, a ledger list's file, the 2B Excel and the bills'
     register each say plainly that a part of FinCom could not be loaded (never the browser's "Failed to fetch…", never the
     offline words "your work is kept here"), one Sentry report for all of them; with the line back each works;
  3. Motion's drag and layout (app/src/arc/lib/calm-motion-max.js): blocked, nothing on the page changes (no message: nothing
     drawn depends on it), one Sentry report at most, a drawer opens and closes; with the line back it comes.
Made-up data only. Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("SRP_PORT") or 8394)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
books = json.load(open(CACHE))
# a line that saves data (nothing fetched ahead); every report to Sentry counted (src/sentry.js sets __fincomReport)
INIT = """Object.defineProperty(navigator, 'connection', {get: () => ({saveData: true, effectiveType: '4g', downlink: 10})});
  window.__reports = []; let rep = null;
  Object.defineProperty(window, '__fincomReport', {configurable: true, set(f) { rep = f; }, get() { return (e, g) => { window.__reports.push(String(e && e.message)); try { if (rep) rep(e, g); } catch (x) {} }; }});"""
SEED = """(books) => { S.firm.firmName = "Made Up Firm";
  const c = newCompany({name: "Made Up Traders Private Limited", gstin: "07AAGCL4827M1Z3"}); c.tan = "DELT12345A"; S.companies[c.id] = c; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.coId = c.id; S.view = "company"; S.tab = "dash"; S.loadingCo = false;
  const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id}); S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books);
  window.__bk = S.books; refreshStats(c.id); Store.saveFirm(); Store.saveCompany(c); render(); return c.id; }"""
BAD = ["Failed to fetch", "dynamically imported", "kept here", "sent when it is back", "retry="]
blocked = set()
def route(r):
    u = r.request.url
    if any("/assets/" + k + "-" in u for k in blocked): return r.abort()
    return r.continue_()
def page(br):
    ctx = br.new_context(viewport={"width": 1400, "height": 900}, accept_downloads=True)
    ctx.add_init_script(INIT); ctx.route("**/*", route)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.goto(URL); pg.wait_for_timeout(2000)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    pg.wait_for_timeout(800); pg.evaluate(SEED, books); pg.wait_for_timeout(1500)
    return ctx, pg
reports = lambda pg, w: [r for r in pg.evaluate("window.__reports") if w in r]
plain = lambda t: t and not any(b in t for b in BAD)
TOASTS = "() => { window.__toasts = []; const t = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; }"
def last_toast(pg):
    pg.wait_for_timeout(600)
    shown = pg.evaluate("(document.getElementById('toast') || {}).innerText || ''")
    return shown

try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        print("1. the guide's words blocked")
        blocked.add("34-help-texts"); ctx, pg = page(br)
        pg.evaluate("() => { S.view = 'company'; S.tab = 'books'; S.booksTab = 'gst'; S.gstPart = 'r1'; S.gstYm = '202511'; S.gstReg = '07'; render(); }"); pg.wait_for_timeout(2500)
        ok(pg.locator(".help-btn").count() >= 1, "the button is drawn though the words cannot come")
        pg.locator(".help-btn").first.click(); pg.wait_for_timeout(2500)
        t = pg.inner_text("#helpPanel") if pg.locator("#helpPanel").count() else ""
        ok("The guide couldn\u2019t be loaded. Check the connection and press Try again." in t and plain(t), "plain words: %s" % t.replace("\n", " ")[:160])
        for i in range(2):
            pg.click("#helpPanel [data-help-retry]"); pg.wait_for_timeout(2000)
        t = pg.inner_text("#helpPanel")
        ok("couldn\u2019t be loaded" in t and pg.locator("#helpPanel [data-help-retry]").count() == 1, "Try again, still blocked: said again, with Try again")
        r = reports(pg, "34-help-texts")
        ok(len(r) == 1 and "retry=" not in r[0], "told to Sentry once, by the file's name (%r)" % r)
        blocked.discard("34-help-texts")
        pg.click("#helpPanel [data-help-retry]"); pg.wait_for_timeout(2500)
        t = pg.inner_text("#helpPanel")
        ok("GSTR-1" in t and "what it is for" in t.lower(), "the line back, Try again: the guide is shown")
        ctx.close()

        print("2. the seldom-used parts blocked")
        blocked.add("22-rare-parts"); ctx, pg = page(br); pg.evaluate(TOASTS)
        pg.evaluate("() => testFreeOcr()"); pg.wait_for_timeout(2500)
        m = pg.evaluate("S.ocrTest") or {}
        ok(m.get("ok") is False and "couldn\u2019t load its OCR part" in m.get("msg", "").replace("'", "\u2019") and "press the test again" in m.get("msg", "") and plain(m.get("msg")), "the OCR test: %s" % m.get("msg"))
        pg.evaluate("() => { S.view = 'company'; S.tab = 'bank'; render(); }"); pg.wait_for_timeout(1500)
        pg.evaluate("() => { window.B = window.B || (() => null); }")
        pg.evaluate("() => importLedgerList(new File(['<ENVELOPE></ENVELOPE>'], 'ledgers.xml', {type: 'text/xml'}))"); t = last_toast(pg)
        tl = pg.evaluate("window.__toasts.slice(-1)[0] || ''")
        ok("couldn't load a part of itself" in tl and "choose the file again" in tl and plain(t), "a ledger list's file: %s (shown: %s)" % (tl, t[:120]))
        pg.evaluate("() => doAct('twoBExcel')"); t = last_toast(pg)
        ok("couldn't load a part of itself" in t.replace("\u2019", "'") and "try again" in t and plain(t), "the 2B Excel: %s" % t[:160])
        pg.evaluate("""() => { const e = newEntry("Manual entry"); Object.assign(e.x, {vendorName: "Made Up Supplier", invoiceNo: "MU/9", invoiceDate: "2026-07-01", taxable: 1000, total: 1180, cgst: 90, sgst: 90});
          e.status = "approved"; e.snapshot = compute(e); S.data[S.coId].entries[e.id] = e; }""")
        pg.evaluate("() => exportCsv()"); t = last_toast(pg)
        ok("couldn't load a part of itself" in t.replace("\u2019", "'") and plain(t), "the register: %s" % t[:160])
        r = reports(pg, "22-rare-parts")
        ok(len(r) == 1 and "retry=" not in r[0], "four uses, told to Sentry once (%r)" % r)
        blocked.discard("22-rare-parts")
        pg.mouse.click(5, 5)
        pg.evaluate("() => testFreeOcr()")
        try: pg.wait_for_function("S.ocrTest && !S.ocrTest.busy && S.ocrTest.msg", timeout=90000)
        except Exception: pass
        m = pg.evaluate("S.ocrTest") or {}
        ok(m.get("ok") is True, "the line back, the test pressed again: %s" % m.get("msg"))
        with pg.expect_download(timeout=30000) as d:
            pg.evaluate("() => exportCsv()")
        ok(d.value.suggested_filename.endswith(".csv"), "and the register downloads (%s)" % d.value.suggested_filename)
        ctx.close()

        print("3. Motion's drag and layout blocked")
        blocked.add("calm-motion-max"); ctx, pg = page(br); pg.wait_for_timeout(3000)
        ok(pg.locator("[data-lazy-failed], [data-stale-reload]").count() == 0, "nothing said on the page (nothing drawn depends on it)")
        pg.evaluate("() => { S.view = 'company'; S.tab = 'dash'; S.tallyPanel = true; render(); }"); pg.wait_for_timeout(1500)
        box = pg.evaluate("() => { const e = document.querySelector('[data-overlay=tallypanel]'); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.width), getComputedStyle(e).opacity]; }")
        ok(box and box[0] > 200 and float(box[1]) > 0.9, "a drawer (the Tally panel) opens as before (%r)" % (box,))
        pg.evaluate("() => doAct('tallyPanelClose')"); pg.wait_for_timeout(1200)
        ok(pg.locator("[data-overlay=tallypanel]").count() == 0, "and closes")
        r = reports(pg, "calm-motion-max")
        ok(len(r) <= 1, "told to Sentry once at most (%r)" % r)
        blocked.discard("calm-motion-max")
        pg.evaluate("() => window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(2500)
        ok(pg.evaluate("performance.getEntriesByType('resource').filter((r) => /calm-motion-max-/.test(r.name) && r.responseEnd > 0 && (r.responseStatus || 200) < 400).length") >= 1, "the line back: the file comes")
        ctx.close()
        br.close()
finally:
    srv.shutdown()
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors" + ("" if not errs else ": " + " | ".join(errs[:4])))
print("\n" + ("%d FAILED" % len(fails) if fails else "all passed")); sys.exit(1 if fails else 0)
