"""python3 run_masters_bar.py [--shots DIR] - next-fix-masters-bar (03-Dec-2026; staging: a person pressed Update from Tally for
one client and saw NO progress bar while FinCom Bridge 2.5.22 read the company's masters; it "started reading master" and
seemed never to finish, but finished after some minutes). The bridge's read (not the ledgers-only read: no count asked first)
sent ledger_progress read 0 of 0, not done, again every ~20 s for minutes while it read the groups, natures and the books'
masters (cost centres, opening bills), then the ledgers (4,214 of 4,214), then done. The same company was also open in
ANOTHER Windows login's Tally on the same computer (that login's computer key is the one the company's row names); the
progress row was this login's. Made-up firm, logins, clients and companies only (run_tally_simple.py's stand-in cloud).
Written before the fix. On every place a person starts or watches an update of a client's books from Tally:
  1. the Tally page's row, before any press (the read started by the bridge or elsewhere): "Reading from Tally now", a
     moving bar, and words that say what is read now ("Reading groups and opening bills from Tally… ledgers next"), not
     "Starting with the ledgers" for minutes
  2. the Tally page's row, Update from Tally pressed there: right after the press a bar and words; 4 minutes of read 0 of 0
     later the row never says "Not updated" / "no answer from Tally" / "Not started" while FinCom's cloud says it is being
     read; the bar stays; when the ledgers come "4,214 of 4,214 ledgers"; done: no bar
  3. the client's Books › From Tally: Update from Tally pressed there (the status line's, tally_want_update): the masters'
     line shows the bar and the same words while the cloud says the masters are read, and goes when done
  4. the header's Tally icon: Update from Tally pressed there: a bar and the words under its answer while read
  5. the Ledgers page (Books › Ledgers): the bar while read
  6. no computer's name or Windows login on any of these places
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_masters_bar.py"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MASTERS_BAR_PORT", "9593"))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
LATEST = {"setup": {"version": "2.5.22", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "sha256": "ef" * 32}}
PC = "MADEUPSRV9"; UA, UB = PC + "\\made-up-a", PC + "\\made-up-b"
WREN, PLUM = "Wren Textiles", "Plum Hardware"
WRENC, PLUMC = "WREN TEXTILES PVT LTD", "PLUM HARDWARE"
WORDS = "Reading groups and opening bills from Tally"
BAD = re.compile(r"Not updated|no answer from Tally|Not started|Starting with the ledgers", re.I)

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" and "could not be drawn" in m.text else None)
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        TB = "#app [data-tsm-table]"
        R = lambda name: TB + ' tr[data-tsm-row="%s"]' % name
        MC = lambda name: R(name) + " [data-tpg-masters]"
        BAR = lambda cell: cell + " [role=progressbar]"
        def until(cond, ms=14000):
            t = time.time() + ms / 1000.0
            while time.time() < t:
                try:
                    if cond(): return True
                except Exception: pass
                pg.wait_for_timeout(250)
            return False
        def shot(name, sel=None):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); pg.wait_for_timeout(400)
            if sel: pg.locator(sel).first.screenshot(path=os.path.join(SHOTS, name))
            else: pg.screenshot(path=os.path.join(SHOTS, name))
        def no_pc(where, s):
            ok(PC not in s and "made-up-a" not in s and "made-up-b" not in s, "6. %s: no computer's name or Windows login (%s)" % (where, s[:160]))

        # two Windows logins on one server, both with the company open; the company's row names the OTHER login's key
        # (as on staging); this login's own bridge is A's
        upA = {"port": 9000, "ok": True, "skipped": False, "n": 2, "error": "", "reason": "open"}
        dA = T.dev(7, PC, "made-up-a", tally="open", opened=(WRENC, PLUMC), version="2.5.22", rec=(WRENC, PLUMC), beat={"bridgePort": 9101, "windowsUser": UA}, ports=[upA])
        dB = T.dev(8, PC, "made-up-b", tally="open", opened=(WRENC,), version="2.5.22", rec=(WRENC,), beat={"bridgePort": 9150, "windowsUser": UB}, ports=[dict(upA, port=9010, n=1)])
        cos = [{"company": WRENC, "client_id": "NAME:" + WREN, "device_id": dB["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": PLUMC, "client_id": "NAME:" + PLUM, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"}]
        books = {k: T.book(k) for k in (WREN, PLUM)}
        ids = E(T.SETUP, [[dA, dB], cos, [], "owner", [WREN, PLUM], True, books])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.22", bridgeId="go-7"), "9150": TS.ping(9150, False, UB, version="2.5.22", bridgeId="go-8")})
        E(TS.FORGET); E(TS.MINE, ["linked", "go-7", dA["id"]])
        # the stand-in cloud: the counts, the per-book progress (tally_period_status's ledger, window.__lp) and 224's
        # tally_progress_now (window.__now), both "at" now while the bridge keeps telling it
        E("""() => { window.__ledgers = {}; ['Wren Textiles', 'Plum Hardware'].forEach((k) => { window.__ledgers['bk-' + k] = Array.from({length: 300}, (_, i) => ({name: 'L' + i})); });
          window.__lp = {}; window.__now = []; window.__want = 0;
          const api = Cloud.api;
          Cloud.api = async (p, o) => { if (/^tally_groups\\?/.test(p)) return Array.from({length: 40}, (_, i) => ({name: 'G' + i}));
            if (/^tally_ledger_rounds\\?/.test(p)) return []; return api(p, o); };
          TCloud.restAll = (u) => Cloud.api(u);
          const rpc = TCloud.rpc;
          TCloud.rpc = async (fn, a) => { if (fn === 'tally_fetch_summary') return {ok: true, books: []};
            if (fn === 'tally_want_update') { window.__want++; return {ok: true}; }
            if (fn === 'tally_period_status') { const v = window.__lp[a.p_book]; return {ok: true, pull: null, ledger: v ? Object.assign({}, v, {at: new Date().toISOString()}) : null}; }
            if (fn === 'tally_catchup_status') return {ok: true, n: 0, left: 0, held: 0};
            if (fn === 'tally_progress_now') { const at = new Date().toISOString();
              return {ok: true, at, books: window.__now.map((b) => JSON.parse(JSON.stringify(b).replace(/"NOW"/g, JSON.stringify(at))))}; }
            return rpc(fn, a); }; }""")
        BOOK = lambda live, read=0, of=0, done=False: {"book": "bk-" + WREN, "client": "", "masters": {"live": live, "read": read, "of": of, "done": done, "at": "NOW"},
                                                         "entries": {"live": False, "left": 0, "done": 0, "at": None}, "upTo": None, "upAt": None}
        def cloud(live, read=0, of=0, done=False):
            E("([b, lp]) => { window.__now = [b]; window.__lp['bk-Wren Textiles'] = lp; }", [BOOK(live, read, of, done), {"round": "r-9", "read": read, "of": of, "done": done} if (live or done) else None])
        cloud(False, 300, 300, True)
        def tally_page():
            E("() => { Object.values(TCloud.st || {}).forEach(s => { if (s) delete s.ledN; }); S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; navHome('tally'); }")
            pg.wait_for_timeout(3000)
        tally_page()
        # (the first look, before the stand-in above answered, is asked again at once, as when 224 is applied)
        E("() => { if (typeof FCTallyNow === 'object') FCTallyNow.nowForget(); }"); pg.wait_for_timeout(2500)
        ok(n(MC(WREN)) == 1 and pg.get_attribute(MC(WREN), "data-tpg-masters") == "done", "0. Wren starts up to date (%s)" % txt(MC(WREN)))

        print("== 1. the Tally page's row: the bridge reading (read 0 of 0) before any press")
        cloud(True)
        ok(until(lambda: pg.get_attribute(MC(WREN), "data-tpg-masters") == "reading" and n(BAR(MC(WREN))) == 1), "1. Reading from Tally now with its bar (%s)" % txt(MC(WREN)))
        ok(n(BAR(MC(WREN)) + ".indet") == 1, "1. a moving bar (no total known)")
        ok(WORDS in txt(MC(WREN)) and not BAD.search(txt(MC(WREN))), "1. the words say what is read now: %s… (%s)" % (WORDS, txt(MC(WREN))))
        shot("1-tally-row-groups.png", R(WREN))
        no_pc("the Tally page's row", txt(R(WREN)))

        print("== 2. Update from Tally pressed on the Tally page's row")
        cloud(False, 300, 300, True)
        ok(until(lambda: pg.get_attribute(MC(WREN), "data-tpg-masters") == "done" and n(R(WREN) + " [data-tsm-update]") == 1, 20000), "2. back to up to date, its Update from Tally (%s)" % txt(R(WREN)))
        pg.click(R(WREN) + " [data-tsm-update]")
        ok(until(lambda: n(BAR(MC(WREN))) == 1, 3000), "2. right after the press: a bar (%s)" % txt(MC(WREN)))
        cloud(True)
        ok(until(lambda: WORDS in txt(MC(WREN)) and n(BAR(MC(WREN))) == 1), "2. the bridge started: the words and the bar (%s)" % txt(MC(WREN)))
        # four minutes of read 0 of 0, the bridge telling it again every 20 s (the read's own clocks moved back)
        E("(cid) => { const x = (S.tcoSync || {})[cid]; const m = (window.FCRunState || {})[cid]; const d = 4 * 60000;"
          " if (x) { x.at -= d; if (x.moveAt) x.moveAt -= d; (x.samples || []).forEach((s) => { s.t -= d; }); } if (m && m.at) m.at -= d; if (x && m) m.at = x.at; }", ids[WREN])
        pg.wait_for_timeout(13000)
        row = txt(R(WREN))
        ok(not BAD.search(row), "2. 4 minutes on: no 'Not updated' / 'no answer' / 'Not started' while the cloud says it is read (%s)" % row[:260])
        ok(n(BAR(MC(WREN))) == 1 and WORDS in txt(MC(WREN)), "2. 4 minutes on: the bar and the words stay (%s)" % txt(MC(WREN)))
        cloud(True, 4214, 4214)
        ok(until(lambda: "4,214 of 4,214 ledgers" in txt(MC(WREN))), "2. the ledgers: 4,214 of 4,214 ledgers (%s)" % txt(MC(WREN)))
        ok(not BAD.search(txt(R(WREN))), "2. still no failure words (%s)" % txt(R(WREN))[:200])
        cloud(False, 4214, 4214, True)
        ok(until(lambda: n(BAR(MC(WREN))) == 0 and pg.get_attribute(MC(WREN), "data-tpg-masters") == "done", 20000), "2. done: no bar (%s)" % txt(MC(WREN)))

        print("== 3. the client's Books › From Tally, Update from Tally pressed there")
        E("(c) => { S.tcoSync = {}; location.hash = '#/c/' + encodeURIComponent(c) + '/from-tally'; if (typeof Route === 'object' && Route.apply) Route.apply(location.hash); else openCompany(c).then(() => { S.tab = 'books'; S.booksTab = 'import'; render(); }); }", ids[WREN])
        pg.wait_for_timeout(4000)
        M = "#app [data-upload-page] [data-masters]"
        ok(n(M) == 1, "3. the masters' line is there (%s)" % txt(M)[:160])
        w0 = E("() => window.__want")
        if n("#app [data-upload-page] [data-up-status] ~ [data-update-now], #app [data-upload-page] [data-update-now]"):
            pg.locator("#app [data-upload-page] [data-update-now]").first.click()
        pg.wait_for_timeout(800)
        cloud(True)
        ok(until(lambda: n(M + " [role=progressbar]") == 1, 16000), "3. a bar on Books › From Tally while the cloud says the masters are read (%s)" % txt(M)[:200])
        ok(WORDS in txt(M) and not BAD.search(txt(M)), "3. its words: %s… (%s)" % (WORDS, txt(M)[:200]))
        shot("3-books-from-tally-groups.png", M)
        no_pc("Books › From Tally", txt("#app [data-upload-page]"))
        cloud(True, 4214, 4214)
        ok(until(lambda: "4,214 of 4,214" in txt(M), 16000), "3. the ledgers' count (%s)" % txt(M)[:200])
        cloud(False, 4214, 4214, True)
        ok(until(lambda: n(M + " [role=progressbar]") == 0, 20000), "3. done: no bar (%s)" % txt(M)[:200])

        print("== 4. the header's Tally icon: Update from Tally pressed there")
        cloud(True)
        POP = "header.top .tally-pop"
        E("(c) => { location.hash = '#/c/' + encodeURIComponent(c); if (typeof Route === 'object' && Route.apply) Route.apply(location.hash); }", ids[WREN]); pg.wait_for_timeout(2000)
        if n("header.top [data-tally-icon]"):
            pg.click("header.top [data-tally-icon]"); pg.wait_for_timeout(1500)
            if n(POP + ' [data-tally-pop-act="update"]'): pg.click(POP + ' [data-tally-pop-act="update"]')
            ok(until(lambda: n(POP + " [role=progressbar]") == 1, 16000), "4. the Tally icon: a bar while read (%s)" % txt(POP)[:240])
            ok(WORDS in txt(POP), "4. the Tally icon: the words (%s)" % txt(POP)[:240])
            shot("4-tally-icon-groups.png", POP)
            no_pc("the Tally icon", txt(POP))
            pg.keyboard.press("Escape")
        else: ok(False, "4. the header's Tally icon is there")

        print("== 5. the Ledgers page")
        cloud(True)
        E("(c) => { location.hash = '#/c/' + encodeURIComponent(c) + '/books/tds/ledgers'; if (typeof Route === 'object' && Route.apply) Route.apply(location.hash); }", ids[WREN]); pg.wait_for_timeout(3500)
        LS = "#app [data-led-status]"
        ok(n(LS) >= 1, "5. the Ledgers page's status line is there (%s)" % E("() => (location.hash + ' | ' + document.querySelector('#app').innerText.slice(0, 160))").replace("\n", " "))
        ok(until(lambda: n(LS + " [role=progressbar]") >= 1, 16000), "5. the Ledgers page: a bar while read (%s)" % txt(LS)[:200])
        ok(WORDS in txt(LS), "5. the Ledgers page: the words (%s)" % txt(LS)[:200])
        no_pc("the Ledgers page", txt(LS))
        cloud(False, 4214, 4214, True)
        ok(until(lambda: n(LS + " [role=progressbar]") == 0, 20000), "5. done: no bar")
        br.close()
    print("errors", errors[:5])
    print("PASSED" if not fails and not errors else "FAILED: %d" % (len(fails) + len(errors)))
    sys.exit(1 if fails or errors else 0)

if __name__ == "__main__":
    main()
