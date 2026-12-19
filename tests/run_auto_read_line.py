"""python3 run_auto_read_line.py [--shots DIR] - next-auto-read (the owner, 19-Dec-2026: "I want 100% reading ... I will ask team
to open the company"; migration 250's tally_unread_status). On the Tally page, each linked company whose entries FinCom
lacks and that is open in no Tally gets one plain line: "<N> entries from <first>–<last> are not read yet. Open <company>
in Tally on <the computer's label> and leave it open; FinCom reads them by itself." Never a computer's name or a Windows
login; no line for a company open now (FinCom is reading it) or with nothing missing; the line clears itself once read.
Made-up firm, computers, clients and companies only (run_masters_bar.py's stand-in cloud).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_auto_read_line.py"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STAB_PORT", "8391"))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
PC, PC2 = "MADEUPSRV9", "MADEUPDESK4"
WREN, TEAL = "Wren Textiles", "Teal Mills"
WRENC, TEALC = "WREN TEXTILES PVT LTD", "TEAL MILLS"

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.clock.install()
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        R = lambda name: '#app [data-tsm-table] tr[data-tsm-row="%s"]' % name
        UL = lambda name: R(name) + " [data-tpg-unread]"
        def until(cond, ms=14000):
            t = time.time() + ms / 1000.0
            while time.time() < t:
                try:
                    if cond(): return True
                except Exception: pass
                pg.wait_for_timeout(250)
            return False
        # Wren open on this login's computer; Teal linked, last on another computer, open in no Tally
        dA = T.dev(7, PC, "made-up-a", tally="open", opened=(WRENC,), version="2.5.22", rec=(WRENC,), beat={"bridgePort": 9101, "windowsUser": PC + "\\made-up-a"})
        dC = T.dev(8, PC2, "made-up-c", tally="open", opened=(), version="2.5.22", rec=(), beat={"bridgePort": 9150, "windowsUser": PC2 + "\\made-up-c"})
        cos = [{"company": WRENC, "client_id": "NAME:" + WREN, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": TEALC, "client_id": "NAME:" + TEAL, "device_id": dC["id"], "gstin": "", "last_seen": "ago:30"}]
        # the stand-in cloud's tally_unread_status, kept over the setup's own TCloud.rpc (which draws the page at once)
        E("""() => { window.__ur = {}; let base = TCloud.rpc;
          Object.defineProperty(TCloud, 'rpc', { configurable: true, set(f) { base = f; }, get() { const b = base; return async (fn, a) => {
            if (fn === 'tally_unread_status') window.__urN = (window.__urN || 0) + 1;
            if (fn === 'tally_unread_status') return window.__ur[a.p_book] || {ok: true, n: 0, from: null, to: null};
            return b(fn, a); }; } }); }""")
        E("() => { window.__ur['bk-Teal Mills'] = {ok: true, n: 587, from: '20261206', to: '20261208'}; window.__ur['bk-Wren Textiles'] = {ok: true, n: 9, from: '20261201', to: '20261201'}; }")
        ids = E(T.SETUP, [[dA, dC], cos, [], "owner", [WREN, TEAL], True, {k: T.book(k) for k in (WREN, TEAL)}])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        E(TS.PINGS, {"9101": TS.ping(9101, True, PC + "\\made-up-a", version="2.5.22", bridgeId="go-7")})
        E(TS.FORGET); E(TS.MINE, ["linked", "go-7", dA["id"]])
        E("() => { S.view = 'home'; S.coId = null; S.tsm = null; navHome('tally'); }"); pg.wait_for_timeout(3000)

        print("== 1. Teal (open in no Tally, 587 entries missing): the line")
        ok(until(lambda: n(UL(TEAL)) == 1), "the line is there (%s)" % txt(R(TEAL))[:300])
        s = txt(UL(TEAL))
        ok(re.fullmatch(r"587 entries from 6-Dec-2026–8-Dec-2026 are not read yet\. Open TEAL MILLS in Tally on Computer \w+ and leave it open; FinCom reads them by itself\.", s) is not None, "its words (%s)" % s)
        ok(txt(R(TEAL) + " [data-tpg-ew]") == "Not all read", "never Up to date above it (%s)" % txt(R(TEAL) + " [data-tpg-ew]"))
        ok(PC2 not in s and "made-up" not in s, "no computer's name or Windows login (%s)" % s)
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True); pg.wait_for_timeout(400); pg.locator(R(TEAL)).first.screenshot(path=os.path.join(SHOTS, "auto-read-line.png"))
            print("  shot:", os.path.join(SHOTS, "auto-read-line.png"))
        print("== 2. Wren (open now, FinCom reading it): no line")
        ok(n(R(WREN)) == 1 and n(UL(WREN)) == 0, "no line while open (%s)" % txt(R(WREN))[:200])
        print("== 3. read: the line clears itself")
        E("() => { window.__ur['bk-Teal Mills'] = {ok: true, n: 0, from: null, to: null}; }")
        pg.clock.run_for(301000)
        ok(until(lambda: n(UL(TEAL)) == 0, 20000), "gone once read (%s)" % txt(R(TEAL))[:200])
        ok(not errors, "no page errors (%s)" % errors[:2])
        br.close()
    srv.shutdown()
    print("\n%d failed" % len(fails) if fails else "\nall passed")
    sys.exit(1 if fails else 0)

main()
