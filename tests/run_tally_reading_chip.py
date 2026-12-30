"""python3 run_tally_reading_chip.py - the Tally page's "Reading now" chip (the owner, 30-Dec-2026: "why showing 26 reading
now when tally is not opened at all"): a client counts as Reading now only while its company is open in a live Tally of the
firm. Made-up names only; the scene of run_tally_filters.py. Exits 1 on a failure.
  1. a masters read of a company open in a live Tally (Orbit): counted
  2. the same read of a company open in no Tally (Larkspur): its cell still says it, never counted
"""
import os, sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_READING_PORT", "9577"))
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
LATEST = {"setup": {"version": "2.5.4", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.4.exe", "sha256": "cd" * 32}}
ORBIT, LARK = "Orbit Space", "Larkspur & Co"

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E = lambda js, *a: pg.evaluate(js, *a)
        o1 = T.dev(5, "OFFICE-SERVER", "made-up-o1", tally="open", opened=("ORBIT SPACE",), version="2.5.4", rec=("ORBIT SPACE",), beat={"bridgePort": 9101, "windowsUser": "PC01\\made-up-o1"},
                   ports=[{"port": 9041, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}])
        c9 = [{"company": "ORBIT SPACE", "client_id": "NAME:" + ORBIT, "device_id": o1["id"], "gstin": "", "last_seen": "ago:0.5"},
              {"company": "LARKSPUR CO", "client_id": "NAME:" + LARK, "device_id": o1["id"], "gstin": "", "last_seen": "ago:3000"}]
        E(T.SETUP, [[o1], c9, [], "owner", [ORBIT, LARK], True, {ORBIT: T.book(ORBIT), LARK: T.book(LARK)}])
        E("() => { window.__linksApi = false; }"); E(TS.EXTRA, [[], [], [], {}, []]); E(TS.PINGS, {}); E(TS.FORGET)
        E(TS.MINE, ["", "", ""]); E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; navHome('tally'); }")
        pg.wait_for_timeout(3500)
        chip = lambda: E("() => { const b = document.querySelector('#app [data-tpf-chip=reading] [data-tpf-n]'); return b ? Number(b.getAttribute('data-tpf-n')) : -1; }")
        row = lambda k: '#app [data-tsm-table] tr[data-tsm-row="%s"]' % k
        ma = lambda k: pg.get_attribute(row(k) + " [data-tpg-masters]", "data-tpg-masters")
        read = """([c, co]) => { S.tcoSync = S.tcoSync || {}; S.tcoSync[c] = {cid: c, company: co, at: Date.now() - 400000, via: 'cloud', err: '', end: 0, late: false, led: null, prog: null, why: 'made up', la0: '', samples: []}; render(); }"""
        print("== 1. a read of a company open in a live Tally")
        E(read, [pg.get_attribute(row(ORBIT), "data-tsm-cid"), "ORBIT SPACE"]); pg.wait_for_timeout(700)
        ok(ma(ORBIT) in ("reading", "waiting") and chip() == 1, "1. Orbit open in a live Tally, its read counted (%s, %s)" % (ma(ORBIT), chip()))
        print("== 2. the same read of a company open in no Tally")
        E(read, [pg.get_attribute(row(LARK), "data-tsm-cid"), "LARKSPUR CO"]); pg.wait_for_timeout(700)
        ok(ma(LARK) in ("reading", "waiting") and chip() == 1, "2. Larkspur open nowhere: its cell says it (%s), never Reading now (%s)" % (ma(LARK), chip()))
        ok(not errors, "no page errors (%s)" % errors[:2])
        br.close()
    srv.shutdown()
    print("\n%d failure(s)" % len(fails) if fails else "\nall passed")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
