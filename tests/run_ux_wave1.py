"""python3 tests/run_ux_wave1.py - UX wave 1 (the first-time-user audit: FinCom must work like SaaS with no training). In the
built app (TDSDESK_SITE, default app/dist-test), signed out on this computer, made-up clients and the made-up books of
tests/fixtures/books; FinCom Bridge is never there (every request to 127.0.0.1 refused and counted). Every name is invented.
  3. an empty firm's Home: one primary button "Add your first client", the 3 steps (Add client -> Connect Tally -> Books
     come in), no four 0 tiles, the words under it name the same button
  1. Add client's "Add and open": the client opens on its Home (client/dash), not Client settings > Tally
  4. one checklist: the client's Home "N of 6 done" and Client settings' count are the same steps, the same N
  6. Client settings > Tally, not linked: one way to choose ("Choose Tally company…"), not two
  5. the sidebar: no Integrations (its page and address still work, from Settings), Daily Check and Meetings only once a
     client has books; a client's "Tally" keeps the client's menu, its Tally item marked
 10. the Tally page: plain words ("Tally is open", "Tally not found on this computer"), no "Windows login", "own port",
     "Masters", "has not reported…", "on port" on the main view; the ports and computers under Advanced (for support)
  7. FinCom Bridge never answered in this browser: looked for when the Tally page opens and after Check again, then nothing
     for minutes (at most every 5); once a bridge has answered here, every 5 s as before
  9. Books > From Tally: Connect Tally the primary (Update from Tally once connected); the file upload (Day Book, Alt+F2,
     XML) folded under "No Bridge? Upload a file exported from Tally"
  8. TDS: a return of a past quarter not filed is "Overdue: … was due 31 Jul 2025", never "Due now"
  2. Help: support_list answering something that is not a list (an error object) shows no tickets, no crash; Getting
     started speaks of the menu as it is (no "Tally chip at the top", no "under All clients")
 12. Payroll with nothing kept: plain words (no "FinCom's copy of Tally") and the three ways in
 13. Purchase's Upload bills and Bank's Upload statement: primary buttons
 11. Payroll's "Tally may refuse N employees" box: tests/run_payroll_redesign.py (its title, the first choice, and no box
     after a post that includes the heads), run here too unless UX1_PAYROLL=0
Screenshots (1440x900, scale 2) when SHOTS is set: SHOTS/ux1-<name>-<TAG>.png (TAG: after, or $TAG). UX1_PORT (8619)."""
import os, re, sys, json, time, subprocess, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("TDSDESK_DATA", os.path.join(HERE, "fixtures", "books"))   # made-up books only
from playwright.sync_api import sync_playwright
from books_data import CACHE
import run_tally_firstlink as FLT   # its stand-in for FinCom's cloud (SETUP, FRESH)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UX1_PORT") or 8619)
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("TAG", "after")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
MAIN = "() => { const a = document.querySelector('#app'); if (!a) return ''; const c = a.cloneNode(true); c.querySelectorAll('[data-for-support]').forEach((x) => x.remove()); document.body.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px'; const t = c.innerText; c.remove(); return t.replace(/\\s+/g, ' '); }"
TREE = "() => (window.__nlTree ? window.__nlTree() : []).flatMap(([, xs]) => xs.map((x) => x.label + (x.on ? '*' : '')))"
SIDE = "() => [...document.querySelectorAll('#side .side-link[data-side]')].filter((b) => b.offsetParent).map((b) => b.getAttribute('data-side') + (b.getAttribute('aria-current') === 'page' ? '*' : ''))"
SEED_BOOKS = """([books]) => { const c = CO(); c.tan = 'DELT12345A'; const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id});
  S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books); refreshStats(c.id); Store.saveCompany(c); if (typeof saveBooks === 'function') saveBooks(); render(); return b.vouchers.length; }"""
PINGS = []
def on_bridge(route):
    PINGS.append(time.time()); route.abort("connectionrefused")

def main():
    books = json.load(open(CACHE))
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), on_bridge)
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.25", "url": "FinComBridge-Setup-2.5.25.exe", "sha256": "ab" * 32}})))
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        def settle(ms=500):
            pg.wait_for_timeout(ms)
            try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=15000)
            except Exception: pass
        def shot(name, full=False):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); E("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(250)
            pg.screenshot(path=os.path.join(SHOTS, "ux1-%s-%s.png" % (name, TAG)), full_page=full)
        def tryit(name, fn):
            try: fn()
            except Exception as e: ok(False, "%s: %s" % (name, str(e).splitlines()[0][:200]))

        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1500); E(READY); settle(1200)
        E("() => { S.firm.firmName = 'Made Up & Co'; Store.saveFirm(); navHome('today'); }"); settle(800)

        def s3():
            print("== 3. an empty firm's Home")
            ok(n("#app [data-first-home]") == 1 and n("#app .metric") == 0, "one start, no four 0 tiles (%d tiles)" % n("#app .metric"))
            prim = E("() => [...document.querySelectorAll('#app .btn.primary')].filter((b) => b.offsetParent).map((b) => b.innerText.trim())")
            ok(prim == ["Add your first client"], "one primary button: Add your first client (%s)" % prim)
            steps = E("() => [...document.querySelectorAll('#app [data-first-step] b')].map((b) => b.innerText.trim())")
            ok(steps == ["1. Add client", "2. Connect Tally", "3. Books come in"], "the 3 steps: Add client → Connect Tally → Books come in (%s)" % steps)
            hint = txt("#app [data-first-home] [data-list-empty]")
            ok("Add your first client" in hint and "Use Add your first client" not in hint, "the words under it name the same button (%s)" % hint)
            shot("empty-home")
            side = E(SIDE)
            ok("Integrations" not in side and "Daily Check" not in side and "Meetings" not in side and "Clients' books" in side, "5. the firm's menu: no Integrations, no Daily Check or Meetings before a client has books (%s)" % side)
        tryit("3", s3)

        def s1():
            print("== 1. Add client › Add and open: the client's Home")
            if n("#app [data-first-add]"): pg.click("#app [data-first-add]")
            else: E("doAct('addCo')")
            settle(500); pg.fill("#ncName", "Kestrel Test Traders Pvt Ltd"); pg.fill("#ncGstin", "07AAGCL4827M1Z3")
            pg.click("button:has-text('Add and open')"); settle(1800)
            st = E("() => [S.view, S.tab, location.hash]")
            ok(st[0] == "company" and st[1] == "dash" and "cotally" not in st[2], "opened on the client's Home (%s)" % st)
            ok(n("#app .onb, #app [data-onb-folded]") == 1, "its getting-ready list is there")
            shot("client-home")
        tryit("1", s1)

        def s4():
            print("== 4. one checklist, one count")
            home = re.search(r"(\d+) of (\d+) done", txt("#app .onb") or txt("#app [data-onb-folded]"))
            E("() => { S.tab = 'settings'; S.step = null; render(); }")
            pg.wait_for_selector("#app [data-set-progress]", timeout=10000); settle(300)
            prog = pg.get_attribute("#app [data-set-progress]", "data-set-progress"); words = txt("#app [data-set-progress]")
            ok(bool(home) and prog == "%s/%s" % (home.group(1), home.group(2)) and ("%s of %s" % (home.group(1), home.group(2))) in words,
               "Home: %s of %s done; Client settings: %s (%s)" % (home and home.group(1), home and home.group(2), prog, words))
            pg.click("#app [data-set-progress-go]"); settle(800)
            ok(E("S.tab") == "dash", "its link opens the client's Home, where each step has its button")
        tryit("4", s4)

        def s6():
            print("== 6. Client settings › Tally, not linked: one way to choose")
            E("() => { S.tab = 'cotally'; render(); }"); settle(800)
            line = txt("#app [data-tally-one]")
            ok(n("#app [data-tally-one] [data-tally-one-pick]") == 1 and n("#app [data-tally-one] [data-tally-one-go]") == 0 and "Choose on Tally page" not in line,
               "one: Choose Tally company… (%s)" % line)
            pg.click("#app [data-tally-one-pick]"); settle(800)
            ok(n("#app [data-tlk-pick-box]") == 1 and n("#app [data-tlk-pick-connect]") == 1, "it opens the picker here; no company seen yet: Connect Tally in it (%s)" % txt("#app [data-tlk-pick-box]")[:160])
        tryit("6", s6)

        def s5():
            print("== 5. a client's Tally keeps the client's menu")
            E("() => goClient('dash')"); settle(800)
            pg.locator("#side .side-link[data-side=\"Clients' books\"]").first.click(); settle(1500)
            side = E(SIDE)
            ok(E("[S.view, S.homeTab]") == ["home", "tally"] and "Bank" in side and "Purchase" in side and "Clients' books*" in side and "Clients" not in side,
               "the Tally page, the client's menu kept, Tally marked (%s)" % side)
            ok(n("#side [data-side-client='change']") == 1, "the client's card as in the client (not 'Back to')")
            E("() => goIntegrations('')"); settle(1000)
            ok(E("S.homeTab") == "integrations" and n("#app [data-guard]") == 0, "Integrations' page still opens at its address")
        tryit("5", s5)

        def s10():
            print("== 10. the Tally page in plain words (not connected)")
            E("() => { S.tallyFocus = ''; S.tallyTab = 'computers'; navHome('tally'); }"); settle(2500)
            main = E(MAIN)
            bad = [w for w in ["Windows login", "own port", "Masters", "has not reported", "on port", "this login"] if w in main]
            ok(not bad, "no jargon on the main view (%s)" % bad)
            ok(n("#app [data-nl-this]") == 0, "the ports and computers are not on the main view")
            shot("tally-page")
            if n("#app [data-support-toggle]"):
                pg.click("#app [data-support-toggle]"); settle(1200)
                ok(n("#app [data-for-support] [data-nl-this]") == 1, "they are under Advanced (for support)")
                pg.click("#app [data-support-toggle]"); settle(300)
        tryit("10", s10)

        def s7():
            print("== 7. no bridge ever answered here: looked for at the open and on Check again, then not every few seconds")
            # signed in (FinCom's cloud stood in for as tests/run_tally_firstlink.py does: no computer heard yet)
            E(FLT.FRESH); E(FLT.SETUP, [[], []]); E("() => { S.tallyFocus = ''; navHome('today'); }"); settle(600)
            PINGS.clear(); E("() => { S.tallyFocus = ''; S.tallyTab = 'computers'; navHome('tally'); }"); pg.wait_for_timeout(4000)
            ok(len(PINGS) > 0, "the Tally page opened: looked for (%d requests)" % len(PINGS))
            main = E(MAIN); bad = [w for w in ["Windows login", "own port", "Masters", "has not reported", "on port", "this login"] if w in main]
            ok(not bad, "10. signed in, no computer heard: no jargon on the main view (%s)" % bad)
            shot("tally-page-signedin", full=True)
            ok(E("() => typeof Bridge.everSeen === 'function' && !Bridge.everSeen()"), "nothing has ever answered in this browser")
            # a person's ask 3 minutes ago (Download pressed: installing): still looked for, up to 10 minutes after it
            E("() => { const F = window.FCFirstLink.FL, H = window.FCTallyConnect.HERE, t = Date.now(); F.watchAt = t - 200000; H.askAt = t - 200000; F.scanAt = t; H.lastAny = null; return true; }")
            pg.wait_for_timeout(1500); PINGS.clear(); pg.wait_for_timeout(12000)
            ok(len(PINGS) > 0, "3 minutes after a person's ask: still looked for (%d requests)" % len(PINGS))
            # past both windows, the last look just now: the watch rests
            E("() => { const F = window.FCFirstLink.FL, H = window.FCTallyConnect.HERE, t = Date.now(); F.watchAt = t - 700000; H.askAt = t - 700000; F.scanAt = t; H.lastAny = null; return true; }")
            pg.wait_for_timeout(1500); PINGS.clear(); pg.wait_for_timeout(12000)
            ok(len(PINGS) == 0, "for 12 s after the open window: no request to this computer (%d)" % len(PINGS))
            ck = pg.locator("#app button:has-text('Check again')")
            if ck.count():
                PINGS.clear(); ck.first.click(); pg.wait_for_timeout(6000)
                ok(len(PINGS) > 0, "Check again: looked for at once (%d requests)" % len(PINGS))
            else: ok(False, "Check again on the page")
            # once a bridge has answered here: as before, the light look every 5 s
            E("() => { Bridge.everSeen = () => true; const F = window.FCFirstLink.FL, H = window.FCTallyConnect.HERE, t = Date.now(); F.watchAt = t - 200000; H.askAt = t - 200000; F.scanAt = t; H.lastAny = null; return true; }")
            pg.wait_for_timeout(1000); PINGS.clear(); pg.wait_for_timeout(12000)
            ok(len(PINGS) > 0, "a bridge seen here before: looked for every few seconds as before (%d requests in 12 s)" % len(PINGS))
            E("() => { delete Bridge.everSeen; navHome('today'); }"); settle(500)

        def sbooks():
            print("== the made-up books for the client")
            E("() => goClient('dash')"); settle(800)
            nv = E(SEED_BOOKS, [books]); settle(1200)
            ok(nv > 0, "%d made-up entries" % nv)
            E("() => navHome('today')"); settle(600)
            ok("Daily Check" in E(SIDE), "5. a client with books: Daily Check in the menu (%s)" % E(SIDE))
            E("() => goClient('dash')"); settle(800)
        tryit("books", sbooks)

        def s9():
            print("== 9. Books › From Tally: the Bridge first, the file folded")
            E("() => goClient('books:import')"); settle(1500)
            ok(n("#app [data-up-bridge=off]") == 1 and txt("#app [data-up-connect]") == "Connect Tally" and "primary" in (pg.get_attribute("#app [data-up-connect]", "class") or ""),
               "not connected: Connect Tally, the primary")
            ok(n("#app details[data-up-fold]") == 1 and E("() => !document.querySelector('#app details[data-up-fold]').open") and txt("#app details[data-up-fold] > summary") == "No Bridge? Upload a file exported from Tally",
               "the upload folded: No Bridge? Upload a file exported from Tally")
            ok(n("#app details[data-up-fold] [data-up-older]") == 1 and n("#app details[data-up-fold] [data-howto]") == 1 and n("#app details[data-up-fold] [data-up-drop]") == 1, "Day Book, Alt+F2 and XML only inside the fold")
            shot("from-tally")
            E("() => { window.__bo = [Bridge.on, Bridge.up]; Bridge.on = () => true; Bridge.up = () => true; render(); }"); settle(600)
            ok(n("#app [data-up-bridge=on]") == 1 and txt("#app [data-up-bridge=on] [data-update-now]") == "Update from Tally" and "primary" in (pg.get_attribute("#app [data-up-bridge=on] [data-update-now]", "class") or ""),
               "connected: Update from Tally, the primary")
            E("() => { Bridge.on = window.__bo[0]; Bridge.up = window.__bo[1]; render(); }"); settle(300)
        tryit("9", s9)

        def s8():
            print("== 8. TDS: overdue, never 'due now', for a past quarter")
            E("() => goClient('books:tds')"); settle(2500)
            pg.wait_for_selector("#app [data-due-now]", timeout=20000)
            line = txt("#app [data-due-now]"); fy = E("S.tdsFy")
            today = E("() => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)")
            m = re.search(r"due (\d+) (\w{3}) (\d{4})", line)
            months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
            d = "%s-%02d-%02d" % (m.group(3), months.index(m.group(2)) + 1, int(m.group(1))) if m else ""
            if line.startswith("Overdue:"):
                ok("was due" in line and d and d < today, "%s: %s (before today, %s)" % (fy, line, today))
            else:
                ok(not line.startswith("Due now:") or (d and d >= today), "%s: Due now is a date still to come (%s)" % (fy, line))
            ok(not (line.startswith("Due now:") and d and d < today), "no past date called due now (%s)" % line)
            shot("tds")
        tryit("8", s8)

        def s13():
            print("== 13. Purchase and Bank: the upload a primary button")
            E("() => goClient('bills')"); settle(1500)
            b = pg.locator("#app [data-empty-act]")
            ok(b.count() >= 1 and "primary" in (b.first.get_attribute("class") or "") and b.first.inner_text().strip() == "Upload bills", "Purchase: Upload bills, primary")
            E("() => goClient('bank')"); settle(1500)
            b = pg.locator("#app [data-nl-bank-upload]")
            ok(b.count() == 1 and "primary" in (b.get_attribute("class") or "") and b.inner_text().strip() == "Upload statement", "Bank: Upload statement, primary")
        tryit("13", s13)

        def s12():
            print("== 12. Payroll with nothing kept")
            E("() => goClient('books:payroll')"); settle(1800)
            pg.wait_for_selector("#app [data-same-from]", timeout=15000)
            w = txt("#app [data-same-from]")
            ok("copy of Tally" not in w and "Nothing earlier to copy yet" in w, "plain words (%s)" % w)
            ok(n("#app [data-sheet-in]") == 1 and n("#app [data-manual]") == 1 and n("#app [data-same-last]") == 1, "the three ways in")
            ok(n("#app [data-rules-open]") == 0, "no '0 saved layouts'")
        tryit("12", s12)

        def s2():
            print("== 2. Help: an answer that is not a list; Getting started")
            E("() => navHome('help')"); settle(1200)
            g = E("() => { const a = GUIDE.A.start; return [a.what, ...a.steps].join(' '); }")
            ok("Tally chip" not in g and "under All clients" not in g and "Add client" in g and "Connect Tally" in g, "Getting started speaks of the menu as it is")
            E("() => supArt('start')"); settle(400)
            shot("help")
            e0 = len(errors)
            E("""() => { window.__sup = [SUP.on, Cloud.rpc]; SUP.on = () => true; S.account = S.account || {me: {role: 'owner'}};
              Cloud.rpc = async (fn) => (fn === 'support_list' ? {code: 'PGRST116', message: 'made-up error'} : null); const s = SUP.st(); s.list = null; s.loading = false; supTab('tickets'); }""")
            settle(1500)
            ok(len(errors) == e0 and E("() => Array.isArray(SUP.st().list) && SUP.counts() === 0") and n("#app [data-guard]") == 0, "no crash: no tickets, the count 0 (%s)" % errors[e0:][:2])
            E("() => { SUP.st().list = {made: 'up'}; return SUP.counts(); }")
            ok(len(errors) == e0, "SUP.counts() of a list that is not one: 0, no TypeError")
            E("() => { SUP.on = window.__sup[0]; Cloud.rpc = window.__sup[1]; const s = SUP.st(); s.tab = 'guide'; s.list = null; render(); }"); settle(300)
        tryit("2", s2)
        tryit("7", s7)
        br.close()

    if os.environ.get("UX1_PAYROLL", "1") != "0":
        print("== 11. Payroll: tests/run_payroll_redesign.py")
        r = subprocess.run([sys.executable, os.path.join(HERE, "run_payroll_redesign.py")], capture_output=True, text=True, env=dict(os.environ, TDSDESK_SITE=SITE), timeout=900)
        out = r.stdout
        mine = [l for l in out.splitlines() if "Fix screen's title" in l or "the first choice chosen" in l or "no “Tally may refuse” box" in l or "past payroll entries" in l]
        for l in mine: print("   " + l.strip())
        ok(len(mine) >= 4 and all(l.strip().startswith("ok") for l in mine), "the Fix box: 'Tally may refuse', the first choice chosen, gone after the post (%d lines)" % len(mine))

main()
print("\n%d failed, %d page errors" % (len(fails), len(errors)))
for e in errors[:5]: print("  page error:", e[:300])
sys.exit(1 if fails or errors else 0)
