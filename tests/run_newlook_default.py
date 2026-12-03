"""python3 run_newlook_default.py - the owner (03-Dec-2026): "in the new look, I can not see payroll entries .. can you pls
check and make new as default". Offline, made-up data, on the React build (app/dist-test):
  1. the new look is the default: a person who never chose gets it (navigator.webdriver made false in an init script, as
     in a person's browser; nothing is stored until the person chooses);
  2. "off" kept for a person is respected (the classic look), and "on" too;
  3. the switch (the firm menu) still works and is remembered after a reload, both ways;
  4. under browser automation (navigator.webdriver true, as in every other test) with nothing stored the classic look stays
     (the hundreds of tests written for it keep testing it; tests of the new look store "on");
  5. Payroll in the new look: the client menu has Payroll after Sales, lit on the payroll page, no row of Books' or
     Returns' tabs over it; the months kept (the payroll entries) are shown and on top, Open shows the employees' rows;
     the same as in the classic look; on a phone, More lists Payroll;
     search (Ctrl+K) finds it;
  6. the audit of the old menu: FinCom Books (books:fb) is in Books' row of pages, lit when open; Integrations is in the
     firm menu when signed in, as in the classic look.
TDSDESK_SHOTS=<dir> keeps screenshots (deviceScaleFactor 2). NLD_PORT (8977)."""
import os, json, subprocess, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("NLD_PORT") or 8977)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))))
srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
SHOTS = os.environ.get("TDSDESK_SHOTS", "")
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# the made-up books, the engine's own shape (as run_payroll_flex_ui.py)
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Salary Payable": "Provisions" };
process.stdout.write(JSON.stringify(booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }))));
"""
BOOKS = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
WD_OFF = "Object.defineProperty(Navigator.prototype, 'webdriver', {get: () => false, configurable: true});"
KEY = "fincom:newlook:local"
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# a client with two months of salary kept with the books (made-up names and figures)
SEED = """(b) => { S.firm.firmName = "Sample & Co";
  const co = newCompany({name: "Sample Traders Pvt Ltd", gstin: "07ZZZPX1234Z1Z5"}); co.id = "c1"; co.pan = "ZZZCX1234Z"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  co.payrollMethod = {value: "journal", by: "Made-up Person", at: "2026-11-01T10:00:00Z"};
  const row = (name, m, basic, hra, tds) => ({name, code: "", month: m, days: 30, earn: {Basic: basic, HRA: hra}, gross: basic + hra, tds, profTax: 0, pf: 0, esi: 0, net: basic + hra - tds, src: "sheet"});
  b.cid = "c1"; b.salary = [row("Ravi Kumar", "202610", 25000, 10000, 1500), row("Asha Verma", "202610", 30000, 12000, 2000), row("Ravi Kumar", "202609", 25000, 10000, 1500), row("Asha Verma", "202609", 30000, 12000, 2000)];
  S.books = b; S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  window.saveBooks = async () => {}; window.loadRegisters = async () => {}; window.openBooks = async () => {};
  S.view = "company"; S.tab = "dash"; S.step = null; S.loadingCo = false; render(); return true; }"""
SIDE = "() => [...document.querySelectorAll('#side .side-link[data-side]')].map((e) => e.dataset.side)"
LIT = "() => [...document.querySelectorAll('#side .side-link[data-side][aria-current=page]')].map((e) => e.dataset.side)"
NL = "() => document.documentElement.classList.contains('nl')"
# every element of the selector: shown, with a size, and on top at its middle (nothing drawn over it)
SEEN = """(sel) => [...document.querySelectorAll(sel)].map((e) => { e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect();
  const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
  return {t: e.innerText.trim().slice(0, 80), w: Math.round(r.width), h: Math.round(r.height), top: !!at && (e === at || e.contains(at))}; })"""

def page(br, w=1440, h=900, init=(), phone=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=phone, has_touch=phone)
    for s in init: ctx.add_init_script(s)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_timeout(2000); pg.evaluate(OPEN); pg.wait_for_timeout(900)
    return ctx, pg
def seed(pg): pg.evaluate(SEED, BOOKS); pg.wait_for_timeout(1500)
def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))
def reopen(pg): pg.reload(); pg.wait_for_timeout(2000); pg.evaluate(OPEN); pg.wait_for_timeout(900)

def payroll(pg, look):
    """the payroll page from the menu; what it shows"""
    seed(pg)
    side = pg.evaluate(SIDE)
    ok("Payroll" in side, look + ": the client menu has Payroll (%s)" % side)
    if "Payroll" not in side:
        pg.evaluate("() => goClient('books:payroll')")
    else:
        pg.click("#side .side-link[data-side='Payroll']")
    pg.wait_for_selector("[data-payroll]", timeout=15000); pg.wait_for_timeout(1200)
    ok(pg.evaluate("() => S.tab === 'books' && booksTab() === 'payroll'"), look + ": Payroll opens the payroll page (books:payroll)")
    ok(pg.evaluate(LIT) == ["Payroll"], look + ": Payroll lit, nothing else (%s)" % pg.evaluate(LIT))
    kept = pg.evaluate(SEEN, "[data-kept]")
    ok(len(kept) == 2 and all(k["w"] > 100 and k["h"] > 10 and k["top"] for k in kept), look + ": the two months kept are shown, on top (%s)" % kept)
    ok(len(kept) == 2 and "Oct 2026" in kept[0]["t"] and "2 employees" in kept[0]["t"] and "77,000" in kept[0]["t"], look + ": Oct 2026 · 2 employees · gross 77,000 (%s)" % (kept[0]["t"] if kept else ""))
    starts = pg.evaluate(SEEN, "[data-sheet-in], [data-manual]")
    ok(pg.locator("[data-manual]").count() == 1 and pg.locator("[data-sheet-in]").count() == 1, look + ": Salary sheet and Enter by hand offered")
    if pg.locator("[data-kept-open='202610']").count(): pg.click("[data-kept-open='202610']"); pg.wait_for_timeout(500)
    if pg.locator("[data-more=employees] .pr-more-btn").count(): pg.click("[data-more=employees] .pr-more-btn"); pg.wait_for_timeout(400)
    emp = pg.evaluate(SEEN, "[data-employees] tbody tr")
    ok(len(emp) == 2 and "Ravi Kumar" in emp[0]["t"] and all(e["top"] and e["h"] > 10 for e in emp), look + ": Open: the employees' rows shown (%s)" % emp)
    ok(pg.locator("[data-preview=journal]").count() == 1, look + ": the month's payroll journal shown")
    return {"kept": [k["t"] for k in kept], "emp": [e["t"] for e in emp], "starts": len(starts), "tabs": pg.locator("[data-nl-tabs]").count()}

with sync_playwright() as p:
    br = p.chromium.launch()
    print("1. never chosen, a person's browser: the new look")
    ctx, pg = page(br, init=[WD_OFF])
    ok(pg.evaluate("() => navigator.webdriver") is False, "navigator.webdriver is false here, as in a person's browser")
    ok(pg.evaluate(NL), "the new look is on")
    ok(pg.evaluate("() => window.FCNewLook.on()") is True, "FCNewLook.on() is true")
    ok(pg.evaluate("(k) => localStorage.getItem(k)", KEY) is None, "nothing stored until the person chooses")
    pg.evaluate("() => navHome('clients')"); pg.wait_for_timeout(800)
    side = pg.evaluate(SIDE)
    ok(side[:3] == ["Home", "Clients", "Due dates"], "the new firm menu (%s)" % side)
    print("3. the switch: off from the firm menu, kept after a reload, on again")
    pg.locator(".firmbtn").click(); pg.wait_for_timeout(300)
    sw = pg.locator("[data-newlook-switch]")
    ok(sw.count() == 1 and sw.get_attribute("data-newlook-switch") == "on", "the firm menu says the new look is on")
    if sw.count(): sw.click(); pg.wait_for_timeout(1000)
    ok(not pg.evaluate(NL), "switched off at once")
    ok(pg.evaluate("(k) => localStorage.getItem(k)", KEY) == "off", "\"off\" kept for this person")
    reopen(pg)
    ok(not pg.evaluate(NL), "still off after a reload")
    pg.evaluate("() => navHome('clients')"); pg.wait_for_timeout(800)
    ok("Compliance" in pg.evaluate(SIDE), "the classic firm menu")
    pg.locator(".firmbtn").click(); pg.wait_for_timeout(300)
    sw = pg.locator("[data-newlook-switch]")
    ok(sw.count() == 1 and sw.get_attribute("data-newlook-switch") == "off", "the firm menu offers the new look again")
    if sw.count(): sw.click(); pg.wait_for_timeout(1000)
    ok(pg.evaluate(NL) and pg.evaluate("(k) => localStorage.getItem(k)", KEY) == "on", "on again, \"on\" kept")
    reopen(pg)
    ok(pg.evaluate(NL), "still on after a reload")
    ctx.close()

    print("2. \"off\" kept: the classic look; \"on\" kept: the new look")
    ctx, pg = page(br, init=[WD_OFF, "try { localStorage.setItem('%s', 'off'); } catch (e) {}" % KEY])
    ok(not pg.evaluate(NL), "\"off\": the classic look")
    ok(pg.evaluate("() => window.FCNewLook.on()") is False, "\"off\": FCNewLook.on() is false")
    ctx.close()
    ctx, pg = page(br, init=["try { localStorage.setItem('%s', 'on'); } catch (e) {}" % KEY])
    ok(pg.evaluate(NL), "\"on\" (under automation too): the new look")
    ctx.close()

    print("4. under automation, nothing stored: the classic look (the other tests' setting)")
    ctx, pg = page(br)
    ok(pg.evaluate("() => navigator.webdriver") is True and not pg.evaluate(NL), "navigator.webdriver true and nothing stored: classic")
    ctx.close()

    print("5. Payroll in the new look, then in the classic look")
    ctx, pg = page(br, init=["try { localStorage.setItem('%s', 'on'); } catch (e) {}" % KEY])
    seed(pg)
    ok(pg.evaluate(NL), "the new look")
    side = pg.evaluate(SIDE)
    ok(side[:5] == ["Home", "Bank", "Purchase", "Sales", "Payroll"], "the client menu: Payroll after Sales (%s)" % side)
    shot(pg, "1-newlook-client-menu-payroll")
    new = payroll(pg, "new look")
    ok(new["tabs"] == 0, "new look: no row of Books' or Returns' tabs over Payroll")
    pg.keyboard.press("Control+k"); pg.wait_for_timeout(300); pg.fill("[data-nl-q]", "payroll"); pg.wait_for_timeout(300)
    res = pg.evaluate("() => [...document.querySelectorAll('[data-nl-result=Pages]')].map((e) => e.innerText.trim())")
    ok(any(r.startswith("Payroll · Sample Traders") for r in res), "search (Ctrl+K) finds the Payroll page (%s)" % res)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
    shot(pg, "2-newlook-payroll-page")
    print("6. FinCom Books in Books' row; Integrations in the firm menu when signed in")
    pg.evaluate("() => goClient('books:reports')"); pg.wait_for_timeout(1500)
    tabs = pg.evaluate("() => [...document.querySelectorAll('[data-nl-tabs=books] [data-nl-tab]')].map((e) => e.dataset.nlTab)")
    ok("fb" in tabs, "Books' row has FinCom Books (%s)" % tabs)
    if pg.locator("[data-nl-tab=fb]").count(): pg.click("[data-nl-tab=fb]"); pg.wait_for_timeout(1800)
    ok(pg.evaluate("() => S.tab === 'books' && booksTab() === 'fb'"), "FinCom Books opens books:fb")
    ok(pg.evaluate(LIT) == ["Books"] and pg.locator("[data-nl-tab=fb][aria-current=page]").count() == 1, "Books lit, FinCom Books the page shown (%s)" % pg.evaluate(LIT))
    pg.evaluate("() => { Cloud.on = () => true; navHome('clients'); }"); pg.wait_for_timeout(900)
    side = pg.evaluate(SIDE)
    ok("Integrations" in side, "signed in: the firm menu has Integrations (%s)" % side)
    if "Integrations" in side:
        pg.click("#side .side-link[data-side='Integrations']"); pg.wait_for_timeout(1200)
        ok(pg.evaluate("() => S.homeTab") == "integrations" and "Integrations" in pg.evaluate(LIT), "Integrations opens, lit (%s)" % pg.evaluate(LIT))
    ctx.close()
    ctx, pg = page(br)
    old = payroll(pg, "classic")
    ok(new["kept"] == old["kept"] and new["emp"] == old["emp"] and new["starts"] == old["starts"], "the payroll page shows the same in both looks (new %s, classic %s)" % (new, old))
    shot(pg, "3-classic-payroll-page")
    ctx.close()

    print("5b. a phone, new look: More lists Payroll")
    ctx, pg = page(br, 390, 844, init=["try { localStorage.setItem('%s', 'on'); } catch (e) {}" % KEY], phone=True)
    seed(pg)
    pg.click("#side .side-more"); pg.wait_for_timeout(500)
    more = pg.evaluate("() => [...document.querySelectorAll('[data-side-sheet] .side-link[data-side]')].map((e) => e.dataset.side)")
    ok("Payroll" in more, "More has Payroll (%s)" % more)
    if "Payroll" in more:
        pg.click("[data-side-sheet] .side-link[data-side='Payroll']"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-payroll]").count() == 1 and pg.locator("[data-kept]").count() == 2, "Payroll opens from More, its months shown")
        ok(pg.evaluate("() => document.scrollingElement.scrollWidth <= innerWidth + 1"), "no sideways scroll")
    shot(pg, "4-newlook-phone-payroll")
    ctx.close()
    br.close()
srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%d failed" % len(fails) if fails else "\nALL OK")
raise SystemExit(1 if fails else 0)
