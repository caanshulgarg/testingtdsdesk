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
  7. the review of 03-Dec-2026 (F1, F2): signed in, the account (my_account) comes after the first frames. "off" kept for
     the person: the new look is never drawn, not even for a frame; the menu is not folded to icons; a settings deep link
     (#/settings/autopost) survives; the same with "off" kept under the account's own casing (before); switched off before
     the account came: still off once it comes, and after a reload. The cloud is never reached (every request refused);
  8. signed out: Integrations neither in the new firm menu nor in search; signed in: in both;
  9. the review's F3: the new look's Bank, a client with no statement: the Statements tab offers More: Bank settings and
     Restore a deleted statement (when one was deleted), as the classic empty page does.
TDSDESK_SHOTS=<dir> keeps screenshots (deviceScaleFactor 2). NLD_PORT (8977)."""
import os, re, json, subprocess, threading, functools, http.server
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
    pg.goto(URL); pg.evaluate(OPEN); drawn(pg)
    return ctx, pg
# the app drawn: the menu's items there (instead of a fixed wait)
def drawn(pg, sel="#side .side-link[data-side]"): pg.wait_for_selector(sel, timeout=30000); pg.wait_for_timeout(200)
def seed(pg): pg.evaluate(SEED, BOOKS); pg.wait_for_function("() => document.querySelector(\"#side .side-link[data-side='Bank']\")", timeout=30000); pg.wait_for_timeout(300)
def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))
def reopen(pg): pg.reload(); pg.evaluate(OPEN); drawn(pg)

# signed in (a made-up sign-in kept in this browser, as Cloud.signIn keeps it), the account not come yet: every request
# to the cloud refused, so S.account comes only when the test sets it. NL_SEEN: whether the new look was drawn at all
EMAIL = "made.up@example.test"
SESS = "try { localStorage.setItem('tdsdesk-test:cloudsess', JSON.stringify({access_token: 'zz-made-up', refresh_token: 'zz', at: Date.now(), expires_in: 3600, email: '%s', user_id: 'u-zz'})); } catch (e) {}"
NL_SEEN = """(() => { window.__nlSeen = 0; new MutationObserver(() => { if (document.documentElement.classList.contains('nl')) window.__nlSeen++; })
  .observe(document, {attributes: true, subtree: true, attributeFilter: ['class']}); })();"""
ACCOUNT = "(e) => { S.account = {me: {email: e, role: 'owner', name: 'Made-up Person'}, firm: {name: 'Sample & Co'}}; render(); }"
def signed(br, w=1280, init=(), hash_=""):
    ctx = br.new_context(viewport={"width": w, "height": 860}, device_scale_factor=2)
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    for sc in [WD_OFF, NL_SEEN] + list(init): ctx.add_init_script(sc)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto(URL + hash_)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app') && document.querySelector('#app').children.length", timeout=30000)
    pg.wait_for_timeout(600)
    return ctx, pg
FOLDED = "() => !!document.querySelector('#side.side-folded')"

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
    # ux wave 1: no Integrations item in the menu (its Tally card only led to the Tally page); its page is reached from Settings
    ok("Integrations" not in side, "signed in: the firm menu has no Integrations item (%s)" % side)
    pg.evaluate("() => goSettings(null)"); pg.wait_for_timeout(900)
    if pg.locator("#app [data-set-integrations]").count():
        pg.click("#app [data-set-integrations]"); pg.wait_for_timeout(1200)
    ok(pg.evaluate("() => S.homeTab") == "integrations" and "Clients' books" in pg.evaluate(LIT), "Settings › Integrations opens its page, Clients' books (the Tally item) lit (%s)" % pg.evaluate(LIT))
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
    print("7. signed in, the account comes later (the review's F1, F2)")
    off = "try { localStorage.setItem('fincom:newlook:%s', 'off'); } catch (e) {}"
    ctx, pg = signed(br, init=[SESS % EMAIL, off % EMAIL], hash_="#/settings/autopost")
    ok(pg.evaluate("() => Cloud.on() && !S.account"), "signed in, the account not come yet")
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0, "\"off\" kept: the new look never drawn before the account (%s frames)" % pg.evaluate("() => window.__nlSeen"))
    ok(pg.evaluate("() => S.homeTab === 'rules' && S.settingsTab === 'autopost'"), "the deep link #/settings/autopost kept (%s)" % pg.evaluate("() => [S.homeTab, S.settingsTab, location.hash]"))
    pg.evaluate(ACCOUNT, EMAIL); pg.wait_for_timeout(500)
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0, "the account come: still the classic look, never the new one")
    ok(not pg.evaluate(FOLDED), "the menu not folded to icons (1280 px wide, the classic look)")
    ok(pg.evaluate("() => S.homeTab === 'rules' && S.settingsTab === 'autopost' && /settings\\/autopost/.test(location.hash)"), "the deep link still open (%s)" % pg.evaluate("() => [S.homeTab, S.settingsTab, location.hash]"))
    shot(pg, "5-signed-in-off-kept")
    ctx.close()
    # "off" kept (before) under the account's own casing; the sign-in kept in small letters
    ctx, pg = signed(br, init=[SESS % EMAIL, off % "Made.Up@Example.test"])
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0, "\"off\" kept under Made.Up@Example.test: the classic look before the account")
    pg.evaluate(ACCOUNT, "Made.Up@Example.test"); pg.wait_for_timeout(500)
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0 and not pg.evaluate(FOLDED), "and after it (the account says Made.Up@Example.test): classic, the menu not folded")
    ctx.close()
    # the sign-in kept with capitals, the account in small letters: one key
    ctx, pg = signed(br, init=[SESS % "Made.Up@Example.test", off % EMAIL])
    pg.evaluate(ACCOUNT, EMAIL); pg.wait_for_timeout(500)
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0, "the sign-in Made.Up@Example.test, \"off\" kept in small letters: classic throughout")
    ctx.close()
    # nothing kept: the new look; switched off before the account comes: kept once it comes, and after a reload
    ctx, pg = signed(br, init=[SESS % EMAIL])
    ok(pg.evaluate(NL), "nothing kept, signed in: the new look (the default)")
    ok(pg.evaluate(FOLDED), "the new look under 1400 px: the menu folded to icons (until the person chooses)")
    pg.evaluate("() => window.FCNewLook.set(false)"); pg.wait_for_timeout(400)
    ok(not pg.evaluate(NL) and not pg.evaluate(FOLDED), "switched off before the account: classic, and the menu's words back (it follows the look)")
    pg.evaluate(ACCOUNT, EMAIL); pg.wait_for_timeout(500)
    ok(not pg.evaluate(NL), "the account come: still off (F2)")
    ok(pg.evaluate("(k) => localStorage.getItem(k)", "fincom:newlook:" + EMAIL) == "off", "\"off\" kept under the person's email")
    pg.evaluate("() => { window.__nlSeen = 0; }")
    pg.reload(); pg.wait_for_function("() => typeof S === 'object' && S && S.firm", timeout=30000); pg.wait_for_timeout(800)
    ok(not pg.evaluate(NL) and pg.evaluate("() => window.__nlSeen") == 0, "after a reload: off from the first frame")
    ctx.close()

    print("8. Integrations: not when signed out, in the menu and in search; signed in, in both")
    ctx, pg = page(br, init=["try { localStorage.setItem('%s', 'on'); } catch (e) {}" % KEY])
    pg.evaluate("() => navHome('clients')"); pg.wait_for_timeout(500)
    ok(pg.evaluate("() => !Cloud.on()") and "Integrations" not in pg.evaluate(SIDE), "signed out: no Integrations in the firm menu (%s)" % pg.evaluate(SIDE))
    RES = "() => [...document.querySelectorAll('[data-nl-result]')].map((e) => e.innerText.trim())"
    pg.keyboard.press("Control+k"); pg.wait_for_selector("[data-nl-q]"); pg.fill("[data-nl-q]", "integrations"); pg.wait_for_timeout(300)
    ok(not any(r.startswith("Integrations") for r in pg.evaluate(RES)), "signed out: search does not offer Integrations (%s)" % pg.evaluate(RES))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.evaluate("() => { Cloud.on = () => true; render(); }"); pg.wait_for_timeout(400)
    pg.keyboard.press("Control+k"); pg.wait_for_selector("[data-nl-q]"); pg.fill("[data-nl-q]", "integrations"); pg.wait_for_timeout(300)
    ok(any(r.startswith("Integrations") for r in pg.evaluate(RES)), "signed in: search offers Integrations (%s)" % pg.evaluate(RES))
    ctx.close()

    print("9. the new look's Bank, no statement yet: More: Bank settings, Restore a deleted statement (the review's F3)")
    ctx, pg = page(br, init=["try { localStorage.setItem('%s', 'on'); } catch (e) {}" % KEY])
    seed(pg)
    pg.evaluate("""() => { Trash.list = async () => [{label: 'Made-up Bank 01-Oct-2026 to 31-Oct-2026', at: '2026-11-20T10:00:00Z', by: 'Made-up Person', reason: ''}];
      window.__restored = 0; window.restoreStatement = async () => { window.__restored++; }; goClient('bank'); }""")
    pg.wait_for_selector("[data-nl-stmts]", timeout=20000); pg.wait_for_timeout(600)
    ok(pg.evaluate("() => (B().stmts || []).length === 0"), "the client has no statement")
    ok(pg.locator("[data-nl-banktab=stmts][aria-current=page]").count() == 1, "the Statements tab open")
    more = pg.locator("[data-nl-stmts] [data-bank-empty-more]")
    ok(more.count() == 1, "the empty Statements tab has More")
    items = []
    if more.count():
        more.locator("summary").click(); pg.wait_for_timeout(300)
        items = pg.evaluate("() => [...document.querySelectorAll('[data-bank-empty-more] .more-item')].map((e) => e.innerText.trim().split('\\n')[0])")
    ok(items == ["Bank settings", "Restore a deleted statement"], "More: Bank settings, Restore a deleted statement (%s)" % items)
    shot(pg, "6-newlook-bank-empty-more")
    if "Restore a deleted statement" in items:
        pg.click("[data-bank-empty-more] .more-item:has-text('Restore a deleted statement')"); pg.wait_for_timeout(400)
        ok(pg.evaluate("() => window.__restored") == 1, "Restore a deleted statement restores (the classic action, restoreStatement)")
    if "Bank settings" in items:
        more.locator("summary").click(); pg.wait_for_timeout(300)
        pg.click("[data-bank-empty-more] .more-item:has-text('Bank settings')"); pg.wait_for_timeout(600)
        ok(pg.locator(".bk-overlay").count() == 1, "Bank settings opens the bank's settings")
    ctx.close()
    br.close()
srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%d failed" % len(fails) if fails else "\nALL OK")
raise SystemExit(1 if fails else 0)
