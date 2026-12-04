"""python3 run_masters_bar.py [--shots DIR] - next-fix-masters-bar (03-Dec-2026; staging: a person pressed Update from Tally for
one client and saw NO progress bar while FinCom Bridge 2.5.22 read the company's masters; it "started reading master" and
seemed never to finish, but finished after some minutes). The bridge's read (not the ledgers-only read: no count asked first)
sent ledger_progress read 0 of 0, not done, again every ~20 s for minutes while it read the groups, natures and the books'
masters (cost centres, opening bills), then the ledgers (4,214 of 4,214), then done. The same company was also open in
ANOTHER Windows login's Tally on the same computer (that login's computer key is the one the company's row names); the
progress row was this login's. Made-up firm, logins, clients and companies only (run_tally_simple.py's stand-in cloud).
Written before the fix. On every place a person starts or watches an update of a client's books from Tally:
  1. the Tally page's row, before any press (the read started by the bridge or elsewhere): "Reading from Tally now", a
     moving bar, and words that say what is read now ("Reading groups and opening bills from Tally… ledgers next", and
     "· 1 min so far" a minute on), not "Starting with the ledgers" for minutes
  2. the Tally page's row, Update from Tally pressed there: right after the press a bar and words; 4 minutes of read 0 of 0
     later the row never says "Not updated" / "no answer from Tally" / "Not started" while FinCom's cloud says it is being
     read; the bar stays; when the ledgers come "4,214 of 4,214 ledgers"; done: no bar
  3. the client's Books › From Tally: Update from Tally pressed there (the status line's, tally_want_update): the masters'
     line shows the bar and the same words while the cloud says the masters are read, and goes when done
  4. the header's Tally icon: Update from Tally pressed there (a client linked and open in this login's Tally): a bar and
     the words under its answer while read
  5. the Ledgers page shares Books › From Tally's bar (LedgerBar): driven at the end on the made-up books (2b)
  6. no computer's name or Windows login on any of these places
An independent review of the fix (03-Dec-2026), each case failing before its fix:
  1/3. the words of read 0 of 0 claim no activity that may be false (the bridge re-sends 0 of 0 while it WAITS for
     typing in Tally, and for a ledgers-only read with no count): "Reading from Tally… ledgers next · N min so far"
  3b. while the cloud says 0 of 0 and the bridge says why it waits (keepWait): that reason, never the reading words; the
     read's own stall reason (x.why) is not wiped
  7a. steps 3 and 4 check that Update from Tally was pressed (it was inside an "if")
  7b. tally_progress_now failing after one live answer: within minutes the bar goes, Update from Tally is pressable again
     and the old late / "Not updated" ways come back; a kept answer from before leaving is not shown as fresh on return
  7c. live dropping without done: the bar goes
  4.  "· N min so far" after leaving and coming back during a later read starts again (never "15 min so far")
  2.  polling (the page's clock run by hand, a stand-in cloud counting the calls): off the Tally page about once a minute
     while idle, while another book of the firm is read, or while only entries are read; every 4 s only while the masters
     of the book on screen are read; the Tally page as before (10 s idle); the Ledgers page marks its book
  5.  the Tally icon's popover agrees with its bar: never "Waiting for Tally · Open <company> in Tally" above a reading bar
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_masters_bar.py"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
import ledpage_setup as L
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MASTERS_BAR_PORT", "9593"))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
LATEST = {"setup": {"version": "2.5.22", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "sha256": "ef" * 32}}
PC = "MADEUPSRV9"; UA, UB = PC + "\\made-up-a", PC + "\\made-up-b"
WREN, PLUM, TEAL = "Wren Textiles", "Plum Hardware", "Teal Mills"
WRENC, PLUMC, TEALC = "WREN TEXTILES PVT LTD", "PLUM HARDWARE", "TEAL MILLS"   # (Teal: linked, open in no Tally)
WORDS = "Reading from Tally… ledgers next"
BAD = re.compile(r"Not updated|no answer from Tally|Not started|Starting with the ledgers|groups and opening bills", re.I)
WAITW = "someone is working in Tally on this computer"

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" and "could not be drawn" in m.text else None)
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.clock.install()   # (time flows as usual; run_for jumps it on: the minutes of a read, the polling counted)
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
               {"company": PLUMC, "client_id": "NAME:" + PLUM, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": TEALC, "client_id": "NAME:" + TEAL, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"}]
        books = {k: T.book(k) for k in (WREN, PLUM, TEAL)}
        ids = E(T.SETUP, [[dA, dB], cos, [], "owner", [WREN, PLUM, TEAL], True, books])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.22", bridgeId="go-7"), "9150": TS.ping(9150, False, UB, version="2.5.22", bridgeId="go-8")})
        E(TS.FORGET); E(TS.MINE, ["linked", "go-7", dA["id"]])
        # the stand-in cloud: the counts, the per-book progress (tally_period_status's ledger, window.__lp) and 224's
        # tally_progress_now (window.__now), both "at" now while the bridge keeps telling it
        E("""() => { window.__ledgers = {}; ['Wren Textiles', 'Plum Hardware', 'Teal Mills'].forEach((k) => { window.__ledgers['bk-' + k] = Array.from({length: 300}, (_, i) => ({name: 'L' + i})); });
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
            if (fn === 'tally_progress_now') { window.__nowN = (window.__nowN || 0) + 1; if (window.__nowFail) throw new Error(window.__nowFail);
              const at = new Date().toISOString();
              return {ok: true, at, books: window.__now.map((b) => JSON.parse(JSON.stringify(b).replace(/"NOW"/g, JSON.stringify(at))))}; }
            return rpc(fn, a); }; }""")
        BOOK = lambda live, read=0, of=0, done=False, name=WREN, ent=False: {"book": "bk-" + name, "client": "", "masters": {"live": live, "read": read, "of": of, "done": done, "at": "NOW"},
                                                         "entries": {"live": ent, "left": 40 if ent else 0, "done": 2 if ent else 0, "at": "NOW" if ent else None}, "upTo": None, "upAt": None}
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

        print("== 4. (first, while this login's own bridge is fresh) the header's Tally icon: Update from Tally pressed there (Plum: linked, open in this login's own Tally)")
        POP = "header.top .tally-pop"
        ASK = "(c) => (typeof TallyAsk === 'object' && TallyAsk[c] ? TallyAsk[c].at : 0)"
        E("(c) => { location.hash = '#/c/' + encodeURIComponent(c); if (typeof Route === 'object' && Route.apply) Route.apply(location.hash); }", ids[PLUM]); pg.wait_for_timeout(2000)
        if n("header.top [data-tally-icon]"):
            pg.click("header.top [data-tally-icon]"); pg.wait_for_timeout(1500)
            a0 = E(ASK, ids[PLUM])
            ok(n(POP + ' [data-tally-pop-act="update"]') == 1, "4. the Tally icon's Update from Tally is there (%s)" % txt(POP)[:200])
            if n(POP + ' [data-tally-pop-act="update"]'): pg.click(POP + ' [data-tally-pop-act="update"]')
            ok(until(lambda: E(ASK, ids[PLUM]) > a0, 4000), "4. Update from Tally was pressed (the ask's time moved)")
            E("(b) => { window.__now = [b]; }", BOOK(True, name=PLUM))
            ok(until(lambda: n(POP + " [role=progressbar]") == 1, 16000), "4. the Tally icon: a bar while read (%s)" % txt(POP)[:240])
            ok(WORDS in txt(POP), "4. the Tally icon: the words (%s)" % txt(POP)[:240])
            shot("4-tally-icon-groups.png", POP)
            no_pc("the Tally icon", txt(POP))
            pg.keyboard.press("Escape")
        else: ok(False, "4. the header's Tally icon is there")
        E("() => { window.__now = []; }"); cloud(False, 300, 300, True); tally_page()
        print("== 1. the Tally page's row: the bridge reading (read 0 of 0) before any press")
        cloud(True)
        ok(until(lambda: pg.get_attribute(MC(WREN), "data-tpg-masters") == "reading" and n(BAR(MC(WREN))) == 1), "1. Reading from Tally now with its bar (%s)" % txt(MC(WREN)))
        ok(n(BAR(MC(WREN)) + ".indet") == 1, "1. a moving bar (no total known)")
        ok(WORDS in txt(MC(WREN)) and not BAD.search(txt(MC(WREN))), "1. the words say what is read now: %s… (%s)" % (WORDS, txt(MC(WREN))))
        # (the bridge telling it again for a minute: the minutes so far, so the person sees it go on)
        ok(until(lambda: "1 min so far" in txt(MC(WREN)), 75000), "1. a minute on: '· 1 min so far' (%s)" % txt(MC(WREN)))
        shot("1-tally-row-groups.png", R(WREN))
        no_pc("the Tally page's row", txt(R(WREN)))

        print("== 2. Update from Tally pressed on the Tally page's row")
        cloud(False, 300, 300, True)
        ok(until(lambda: pg.get_attribute(MC(WREN), "data-tpg-masters") == "done" and n(R(WREN) + " [data-tsm-update]") == 1, 20000), "2. back to up to date, its Update from Tally (%s)" % txt(R(WREN)))
        pg.click(R(WREN) + " [data-tsm-update]")
        ok(until(lambda: n(BAR(MC(WREN))) == 1, 3000), "2. right after the press: a bar (%s)" % txt(MC(WREN)))
        ok("0 ledgers so far" not in txt(MC(WREN)), "2. right after the press: never '0 ledgers so far' (%s)" % txt(MC(WREN)))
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
        # (the masters line's own Update from Tally: the status line's is not offered for a client whose books are not in)
        RUN = "(c) => ((window.FCRunState || {})[c] || {}).at || 0"
        a0 = E(RUN, ids[WREN])
        ok(n(M + " [data-masters-update]") == 1 and pg.is_enabled(M + " [data-masters-update]"), "3. its Update from Tally is there (%s)" % txt(M)[-240:])
        if n(M + " [data-masters-update]"): pg.click(M + " [data-masters-update]")
        pg.wait_for_timeout(800)
        ok(E(RUN, ids[WREN]) > a0, "3. Update from Tally was pressed (its run's time: %s > %s)" % (E(RUN, ids[WREN]), a0))
        cloud(True)
        ok(until(lambda: n(M + " [data-tco-now] [role=progressbar]") == 1, 16000), "3. the cloud's bar on Books › From Tally while it says the masters are read (%s)" % txt(M)[-240:])
        ok(WORDS in txt(M) and not BAD.search(txt(M)), "3. its words: %s… (%s)" % (WORDS, txt(M)[-240:]))
        shot("3-books-from-tally-groups.png", M)
        no_pc("Books › From Tally", txt("#app [data-upload-page]"))
        cloud(True, 4214, 4214)
        ok(until(lambda: "4,214 of 4,214" in txt(M), 16000), "3. the ledgers' count (%s)" % txt(M)[-240:])
        cloud(False, 4214, 4214, True)
        ok(until(lambda: n(M + " [role=progressbar]") == 0, 20000), "3. done: no bar (%s)" % txt(M)[-240:])

        cloud(False, 4214, 4214, True)

        def client_page(cid, what=""):
            E("([c, w]) => { location.hash = '#/c/' + encodeURIComponent(c) + w; if (typeof Route === 'object' && Route.apply) Route.apply(location.hash); }", [cid, what])
            pg.wait_for_timeout(2500)
        def books_page(cid):
            client_page(cid, "/from-tally")
        timer = lambda: E("() => FCTallyNow.state().timer")
        NOWBAR = "#app [data-upload-page] [data-masters] [data-tco-now]"
        UPD = "#app [data-upload-page] [data-masters-update]"

        print("== 5. the Tally icon's popover agrees with its bar (a client whose company is open in no Tally)")
        E("([w, t]) => { window.__now = [w, t]; }", [BOOK(False, 4214, 4214, True), BOOK(True, name=TEAL)])
        client_page(ids[TEAL])
        if n("header.top [data-tally-icon]"):
            pg.click("header.top [data-tally-icon]")
            ok(until(lambda: n(POP + " [role=progressbar]") == 1, 16000), "5. Teal's popover: the cloud's bar (%s)" % txt(POP)[:240])
            head, line = txt(POP + " [data-tally-pop-word]"), txt(POP + " [data-tally-pop-line]")
            ok(head != "Waiting for Tally" and not re.search(r"Open .* in Tally", line), "5. its head agrees with the bar: not 'Waiting for Tally · Open … in Tally' (%s · %s)" % (head, line))
            ok(re.search(r"Reading", head) is not None, "5. its head says reading (%s)" % head)
            no_pc("the Tally icon (Teal)", txt(POP))
            shot("5-tally-icon-agrees.png", POP)
            pg.keyboard.press("Escape")
        else: ok(False, "5. the header's Tally icon is there")
        cloud(False, 4214, 4214, True)

        print("== 3b. the cloud says 0 of 0 while the bridge waits for typing to stop: its reason, not the reading words")
        books_page(ids[WREN])
        E("(w) => { window.__devs.forEach((d) => Object.values(d.info.bridges || {}).forEach((b) => { b.keepWait = {reason: 'userInTally', words: 'Waiting: ' + w + '.', since: new Date().toISOString()}; })); return TCloud.refreshPane({all: true}); }", WAITW)
        cloud(True)
        ok(until(lambda: WAITW in txt(M), 16000), "3b. Books › From Tally says why it waits (%s)" % txt(M)[-240:])
        ok(WORDS not in txt(M), "3b. never the reading words while it waits (%s)" % txt(M)[-240:])
        E("() => { window.__devs.forEach((d) => Object.values(d.info.bridges || {}).forEach((b) => { delete b.keepWait; })); return TCloud.refreshPane({all: true}); }")
        ok(until(lambda: WORDS in txt(M) and WAITW not in txt(M), 16000), "3b. the wait over: the reading words again (%s)" % txt(M)[-240:])

        print("== 7c. live dropping without done: the bar goes")
        cloud(True, 100, 4214)
        ok(until(lambda: "100 of 4,214" in txt(M), 16000), "7c. 100 of 4,214 (%s)" % txt(M)[-240:])
        cloud(False, 100, 4214, False)
        ok(until(lambda: n(NOWBAR) == 0 and n(UPD) == 1 and pg.is_enabled(UPD), 20000), "7c. the bar gone, Update from Tally pressable (%s)" % txt(M)[-240:])

        print("== 7b. tally_progress_now failing after one live answer: back to the old ways within minutes")
        ok(n(UPD) == 1 and pg.is_enabled(UPD), "7b. Update from Tally is there")
        if n(UPD): pg.click(UPD)
        cloud(True)
        ok(until(lambda: n(NOWBAR) == 1 and pg.is_disabled(UPD), 16000), "7b. the bar, Updating… (%s)" % txt(M)[-240:])
        E("() => { window.__nowFail = 'HTTP 500: internal error'; }")
        back_at = None
        for i in range(10):
            pg.clock.run_for(60000); pg.wait_for_timeout(600)
            if n(NOWBAR) == 0 and n(UPD) == 1 and pg.is_enabled(UPD): back_at = i + 1; break
        ok(back_at is not None and back_at <= 8, "7b. within 8 minutes the bar is gone and Update from Tally is pressable (%s min; %s)" % (back_at, txt(M)[-240:]))
        ok(not E("() => FCTallyNow.nowOn()"), "7b. the old answer is nothing now (nowOn false)")
        ok(re.search(r"Not updated|No progress from Tally|no answer from Tally", txt(M)) is not None, "7b. the old late / 'Not updated' words are back (%s)" % txt(M)[-240:])
        E("() => { window.__nowFail = ''; }"); pg.clock.run_for(35000); pg.wait_for_timeout(800)
        ok(E("() => FCTallyNow.nowOn()"), "7b. it answers again: on again")

        print("== 7b'. a kept answer from before leaving is not shown as fresh on return")
        cloud(True)
        ok(until(lambda: n(NOWBAR) == 1, 16000), "7b'. the bar (%s)" % txt(M)[-240:])
        client_page(ids[WREN])
        pg.clock.run_for(3000); pg.wait_for_timeout(300)
        ok(not timer(), "7b'. nothing that shows a read on screen: polling stopped")
        E("() => { window.__nowFail = 'HTTP 500: internal error'; }")
        pg.clock.run_for(90000)
        books_page(ids[WREN])
        ok(n(NOWBAR) == 0, "7b'. back after 90 s with the cloud failing: no bar from the kept answer (%s)" % txt(M)[-240:])
        E("() => { window.__nowFail = ''; }"); pg.clock.run_for(35000)
        ok(until(lambda: n(NOWBAR) == 1, 16000), "7b'. it answers again: the bar (%s)" % txt(M)[-240:])

        print("== 4b. '· N min so far' after leaving and coming back during a later read")
        cloud(False, 4214, 4214, True); tally_page(); pg.clock.run_for(12000); cloud(True)
        ok(until(lambda: WORDS in txt(MC(WREN))), "4b. the Tally page: the words (%s)" % txt(MC(WREN)))
        for _ in range(5): pg.clock.run_for(60000)
        pg.wait_for_timeout(800)
        ok(re.search(r"[4-6] min so far", txt(MC(WREN))) is not None, "4b. five minutes on: about 5 min so far (%s)" % txt(MC(WREN)))
        client_page(ids[WREN])
        pg.clock.run_for(3000); pg.wait_for_timeout(300)
        ok(not timer(), "4b. left: polling stopped")
        for _ in range(10): pg.clock.run_for(60000)
        tally_page()
        ok(until(lambda: WORDS in txt(MC(WREN))), "4b. back: the words (%s)" % txt(MC(WREN)))
        mm = re.search(r"(\d+) min so far", txt(MC(WREN)))
        ok(not mm or int(mm.group(1)) <= 1, "4b. back: the minutes start again, never '15 min so far' (%s)" % txt(MC(WREN)))
        cloud(False, 4214, 4214, True)

        print("== 2. polling: how often tally_progress_now is asked (the page's clock run by hand)")
        def count(ms):
            E("() => { window.__nowN = 0; }"); pg.clock.run_for(ms); pg.wait_for_timeout(300)
            return E("() => window.__nowN")
        books_page(ids[WREN])
        MK = '[data-tally-now="bk-%s"]' % WREN
        ok(n(MK) == 1 and n('[data-tally-now=""]') == 0, "2. Books › From Tally marks its book, once; no marker without a book (%d)" % n(MK))
        c = count(120000); ok(1 <= c <= 3, "2. Books › From Tally, nothing read: about once a minute (%d in 2 min)" % c)
        E("([w, p]) => { window.__now = [w, p]; }", [BOOK(False, 4214, 4214, True), BOOK(True, 10, 300, name=PLUM)])
        c = count(120000); ok(c <= 3, "2. Books › From Tally, another book of the firm read: still about once a minute (%d in 2 min)" % c)
        E("(w) => { window.__now = [w]; }", BOOK(False, 4214, 4214, True, ent=True))
        c = count(120000); ok(c <= 3, "2. Books › From Tally, only the entries of this book read: still about once a minute (%d in 2 min)" % c)
        cloud(True, 10, 4214); pg.clock.run_for(61000)   # (seen at the next look, a minute at most)
        c = count(120000); ok(c >= 20, "2. Books › From Tally, this book's masters read: every 4 s (%d in 2 min)" % c)
        cloud(False, 4214, 4214, True)
        tally_page()
        c = count(120000); ok(10 <= c <= 14, "2. the Tally page, nothing read: every 10 s as before (%d in 2 min)" % c)
        E("([w, p]) => { window.__now = [w, p]; }", [BOOK(False, 4214, 4214, True), BOOK(True, 10, 300, name=PLUM)])
        c = count(120000); ok(c >= 20, "2. the Tally page, any book read: every 4 s as before (%d in 2 min)" % c)
        cloud(False, 4214, 4214, True)

        print("== 2b. the Ledgers page (the made-up books of tests/fixtures/books): its marker, its polling, its bar")
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E(L.CLIENT, L.BOOKS); pg.wait_for_timeout(600)
        E("""() => { const co = S.companies[S.books.cid];
          Cloud.on = () => true; Cloud.st.firm = 'f-1'; Cloud.api = async () => []; TCloud.on = () => true; TCloud.has = (x) => x === co.id;
          TCloud.st[co.id] = {at: Date.now(), books: [{book: 'bk-1', company: 'ZZ TEST CO', from: '2026-04-01', ledgersAt: new Date(Date.now() - 3600e3).toISOString(), ledgers: 300}]};
          TCloud.status = async () => TCloud.st[co.id].books; TCloud.restAll = async () => [];
          window.__nowN = 0; window.__now = [];
          TCloud.rpc = async (fn, a) => { if (fn === 'tally_status') return TCloud.st[co.id].books;
            if (fn === 'tally_progress_now') { window.__nowN++; const at = new Date().toISOString(); return {ok: true, at, books: JSON.parse(JSON.stringify(window.__now).replace(/"NOW"/g, JSON.stringify(at)))}; }
            return {ok: true}; };
          Ledgers.st = {}; S.lmView = ''; S.ledQ = ''; TaxLed.go('all'); }""")
        pg.wait_for_timeout(3000)
        LB = lambda live, read=0, of=0, book="bk-1", ent=False: {"book": book, "client": "", "masters": {"live": live, "read": read, "of": of, "done": not live, "at": "NOW"},
                                                               "entries": {"live": ent, "left": 40 if ent else 0, "done": 2 if ent else 0, "at": "NOW" if ent else None}, "upTo": None, "upAt": None}
        setnow = lambda *b: E("(b) => { window.__now = b; }", list(b))
        setnow(LB(False))
        ok(n("#app [data-led-status]") == 1, "2b. the Ledgers page's status is there (%s)" % txt("#app [data-led-status]")[:160])
        ok(until(lambda: n('[data-tally-now="bk-1"]') >= 1, 8000), "2b. the Ledgers page marks its book (%d)" % n('[data-tally-now="bk-1"]'))
        ok(n('[data-tally-now=""]') == 0, "2b. no marker without its book")
        c = count(120000); ok(1 <= c <= 3, "2b. Ledgers page, nothing read: about once a minute (%d in 2 min)" % c)
        setnow(LB(False), LB(True, 10, 300, book="bk-other"))
        c = count(120000); ok(c <= 3, "2b. Ledgers page, another book of the firm read: still about once a minute (%d in 2 min)" % c)
        setnow(LB(False, ent=True))
        c = count(120000); ok(c <= 3, "2b. Ledgers page, only this book's entries read: still about once a minute (%d in 2 min)" % c)
        setnow(LB(True)); pg.clock.run_for(61000)   # (seen at the next look, a minute at most)
        c = count(120000); ok(c >= 20, "2b. Ledgers page, this book's masters read: every 4 s (%d in 2 min)" % c)
        ok(until(lambda: n('#app [data-led-status] [data-tco-where="ledgers"] [role=progressbar]') == 1 and WORDS in txt("#app [data-led-status]"), 8000), "2b. the Ledgers page shows the bar and the words (%s)" % txt("#app [data-led-status]")[:200])
        setnow(LB(False))
        ok(until(lambda: n('#app [data-led-status] [role=progressbar]') == 0, 10000), "2b. done: no bar (%s)" % txt("#app [data-led-status]")[:200])

        br.close()
    print("errors", errors[:5])
    print("PASSED" if not fails and not errors else "FAILED: %d" % (len(fails) + len(errors)))
    sys.exit(1 if fails or errors else 0)

if __name__ == "__main__":
    main()
