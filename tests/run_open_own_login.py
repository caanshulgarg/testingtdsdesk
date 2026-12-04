"""python3 run_open_own_login.py [--shots DIR] - next-open-own-login (the owner, 03-Dec-2026, again: "I have earlier asked you to
show only show tally opened on the computer on which it is opened"). Real case: a client showed "Open" for the owner
because two OTHER Windows logins had its company open in their Tally; the owner's own Tally did not. On the Tally page the
In Tally column ("Open" / "Not open"), the chips "Open in Tally now" / "Not open in Tally", the In Tally filter, their
counts and the sort "Open in Tally first" say Open ONLY when the company is open in the Tally of the login this browser
is on (this login's own bridge). Made-up firm, server, logins, clients and companies only (run_tally_simple.py's
stand-in cloud). Written before the fix.
  1. a company open only in two other logins' Tally of the same server: "Not open" in its row; not counted in "Open in
     Tally now", counted in "Not open in Tally"; the row's State line still says it is read from those logins' Tally
     ("Being read from 2 logins' Tally"), never a computer's name or a Windows login
  2. a company open in this login's own Tally: "Open", counted in "Open in Tally now"; the chip shows only it; the sort
     "Open in Tally first" puts it first; the filter "Not open in Tally" keeps the other two
  3. a company open nowhere: "Not open"
  4. this browser on no Tally computer (no bridge of this login reachable, e.g. the owner on a laptop): nothing is "Open"
     (nothing is open in this person's Tally); "Open in Tally now" counts 0; the State line still says where it is read from
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_open_own_login.py"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("OPEN_OWN_PORT", "9597"))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
LATEST = {"setup": {"version": "2.5.22", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "sha256": "ef" * 32}}
PC = "MADEUPSRV7"; UA, UB, UC = PC + "\\made-up-a", PC + "\\made-up-b", PC + "\\made-up-c"
KITE, LARK, MOSS = "Kite Foods", "Lark Paper", "Moss Tiles"
KITEC, LARKC, MOSSC = "KITE FOODS", "LARK PAPER", "MOSS TILES"
SHARED = "Being read from 2 logins’ Tally"

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.clock.install()   # (time flows as usual; run_for: the read view's minute)
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        TB = "#app [data-tsm-table]"
        R = lambda name: TB + ' tr[data-tsm-row="%s"]' % name
        IO = lambda name: pg.get_attribute(R(name) + " [data-tpt-intally]", "data-tpt-intally") if n(R(name) + " [data-tpt-intally]") else None
        ST = lambda name: txt(R(name) + ' [data-tsm-col="state"]')
        CHIP = lambda k: int(pg.get_attribute(TB + ' [data-tpf-chip="%s"] [data-tpf-n]' % k, "data-tpf-n") or -1) if n(TB + ' [data-tpf-chip="%s"]' % k) else -1
        shown_rows = lambda: [x.get_attribute("data-tsm-row") for x in pg.locator(TB + " tr[data-tsm-row]").all()]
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
            ok(PC not in s and not re.search(r"made-up-[abc]", s), "%s: no computer's name or Windows login (%s)" % (where, s[:160]))

        # three Windows logins on one server: this login's own (a) has Lark open; b and c have Kite open; Moss open nowhere
        up = {"port": 9000, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}
        dA = T.dev(7, PC, "made-up-a", tally="open", opened=(LARKC,), version="2.5.22", rec=(LARKC,), beat={"bridgePort": 9101, "windowsUser": UA}, ports=[up])
        dB = T.dev(8, PC, "made-up-b", tally="open", opened=(KITEC,), version="2.5.22", rec=(KITEC,), beat={"bridgePort": 9150, "windowsUser": UB}, ports=[dict(up, port=9010)])
        dC = T.dev(6, PC, "made-up-c", tally="open", opened=(KITEC,), version="2.5.22", rec=(KITEC,), beat={"bridgePort": 9160, "windowsUser": UC}, ports=[dict(up, port=9020)])
        cos = [{"company": KITEC, "client_id": "NAME:" + KITE, "device_id": dB["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": LARKC, "client_id": "NAME:" + LARK, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": MOSSC, "client_id": "NAME:" + MOSS, "device_id": dA["id"], "gstin": "", "last_seen": "ago:30"}]
        books = {k: T.book(k) for k in (KITE, LARK, MOSS)}
        ids = E(T.SETUP, [[dA, dB, dC], cos, [], "owner", [KITE, LARK, MOSS], True, books])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        def own_bridge():
            E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.22", bridgeId="go-7"), "9150": TS.ping(9150, False, UB, version="2.5.22", bridgeId="go-8"),
                         "9160": TS.ping(9160, False, UC, version="2.5.22", bridgeId="go-6")})
            E(TS.FORGET); E(TS.MINE, ["linked", "go-7", dA["id"]])
        own_bridge()
        # FinCom's cloud's read view (migration 146): Kite served by the two other logins' bridges at once
        E("""([kite, b, c]) => { const L = globalThis.LinkRec;
          if (L && !L.__of0) { L.__of0 = L.ofName.bind(L); L.ofName = (nm) => { const k = String(nm || '').trim().toUpperCase();
            const m = {'KITE FOODS': 'bk-Kite Foods', 'LARK PAPER': 'bk-Lark Paper', 'MOSS TILES': 'bk-Moss Tiles'}[k];
            return m ? {book_id: m, company_name: k} : L.__of0(nm); }; }
          const now = new Date().toISOString();
          window.__view = [{book: 'bk-Kite Foods', linkDevice: b, linkHeardAt: now, serving: [{device: b, bridge: 'go-8', linked: true}, {device: c, bridge: 'go-6'}]}];
          const rpc = TCloud.rpc;
          TCloud.rpc = async (fn, a) => fn === 'tally_read_view' ? {ok: true, books: JSON.parse(JSON.stringify(window.__view))} : rpc(fn, a); }""", [KITE, dB["id"], dC["id"]])
        def tally_page():
            E("() => { Object.values(TCloud.st || {}).forEach(s => { if (s) delete s.ledN; }); S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; navHome('tally'); }")
            pg.wait_for_timeout(3000)
        tally_page()
        pg.clock.run_for(61000)   # (the read view is read again once a minute, at the next drawing; drawn again to show it)
        for _ in range(6): E("() => render()"); pg.wait_for_timeout(500)
        ok(until(lambda: IO(LARK) is not None and IO(KITE) is not None and SHARED in ST(KITE), 20000), "0. the three rows and Kite's State line (%s | %s)" % (txt(R(KITE))[:160], txt(R(LARK))[:120]))

        print("== 1. open only in two other logins' Tally")
        ok(IO(KITE) == "away" and "Not open" in txt(R(KITE) + " [data-tpt-intally]"), "1. Kite: Not open (%s)" % txt(R(KITE) + " [data-tpt-intally]"))
        ok(SHARED in ST(KITE), "1. Kite's State line still says where it is read from: %s (%s)" % (SHARED, ST(KITE)))
        no_pc("1. Kite's row", txt(R(KITE)))

        print("== 2. open in this login's own Tally")
        ok(IO(LARK) == "open" and txt(R(LARK) + " [data-tpt-intally]").startswith("Open"), "2. Lark: Open (%s)" % txt(R(LARK) + " [data-tpt-intally]"))
        print("== 3. open nowhere")
        ok(IO(MOSS) == "away", "3. Moss: Not open (%s)" % txt(R(MOSS) + " [data-tpt-intally]"))
        ok(CHIP("open") == 1, "2. 'Open in Tally now' counts 1, Lark only (%d)" % CHIP("open"))
        ok(CHIP("away") == 2, "1. 'Not open in Tally' counts 2, Kite and Moss (%d)" % CHIP("away"))
        shot("open-own-1.png", TB)
        shot("open-own-chips.png", TB + " [data-tpf-chips]")
        pg.click(TB + ' [data-tpf-chip="open"]'); pg.wait_for_timeout(600)
        ok(shown_rows() == [LARK], "2. the chip 'Open in Tally now' shows Lark only (%s)" % shown_rows())
        pg.click(TB + ' [data-tpf-chip="away"]'); pg.wait_for_timeout(600)
        ok(sorted(shown_rows()) == sorted([KITE, MOSS]), "1. the chip 'Not open in Tally' shows Kite and Moss (%s)" % shown_rows())
        pg.click(TB + ' [data-tpf-chip="all"]'); pg.wait_for_timeout(400)
        E("() => { S.tsm = Object.assign(S.tsm || {}, {fopen: 'away'}); render(); }"); pg.wait_for_timeout(600)
        ok(sorted(shown_rows()) == sorted([KITE, MOSS]), "2. the filter 'Not open in Tally' keeps Kite and Moss (%s)" % shown_rows())
        E("() => { S.tsm = Object.assign(S.tsm || {}, {fopen: 'any', sort: 'open', dir: 1}); render(); }"); pg.wait_for_timeout(600)
        ok(shown_rows()[:1] == [LARK], "2. the sort 'Open in Tally first': Lark first (%s)" % shown_rows())
        E("() => { S.tsm = Object.assign(S.tsm || {}, {sort: 'need'}); render(); }"); pg.wait_for_timeout(400)

        print("== 4. this browser on no Tally computer (no bridge of this login reachable)")
        E(TS.PINGS, {}); E(TS.FORGET); E(TS.MINE, ["none", "", ""])
        E("() => { try { if (globalThis.FCOwn && FCOwn.reset) FCOwn.reset(); } catch (e) {} render(); }")
        ok(until(lambda: IO(LARK) == "away", 20000), "4. no bridge of this login: Lark is Not open (%s)" % txt(R(LARK) + " [data-tpt-intally]"))
        ok(IO(KITE) == "away" and IO(MOSS) == "away", "4. nothing is Open (%s, %s)" % (IO(KITE), IO(MOSS)))
        ok(CHIP("open") == 0, "4. 'Open in Tally now' counts 0 (%d)" % CHIP("open"))
        ok(SHARED in ST(KITE), "4. Kite's State line still says where it is read from (%s)" % ST(KITE))
        no_pc("4. the table", txt(TB))
        shot("open-own-nobridge.png", TB)

        br.close()
    print("errors", errors[:5])
    print("PASSED" if not fails and not errors else "FAILED: %d" % (len(fails) + len(errors)))
    sys.exit(1 if fails or errors else 0)

if __name__ == "__main__":
    main()
