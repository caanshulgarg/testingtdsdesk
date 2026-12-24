"""python3 tests/run_hang_clients_render.py - the Clients page (home/clients) with many clients, at a 4x slower CPU
(next-fix-clients-fast, after next-fix-hang d9bce366d: its author saw 2-4 s for a drawing of 400 clients there, the time in
each row's Tally status worked out again at every drawing).
Signed in to a stand-in of FinCom's cloud with the made-up firm of tally_shapes.py and N (default 400) more made-up
clients, each with a GSTIN and three Tally companies (this year's and two earlier years', the same GSTIN): every fifth
not linked, every fourth open in Tally, the rest linked and closed. Checks:
  1. Today -> the sidebar's Clients at a 4x slower CPU: the longest task within NAV_MS (default 600: the
     whole page changes; the code before: 1.6-2.3 s, now 140-540 ms here, the most on a busy machine);
  2. render() on the Clients page at a 4x slower CPU: the longest task within LONG_MS (default 300;
     before: 1.3-2.5 s, now 100-180 ms);
  3. every client listed (the list scrolled to its end: more than 300 are drawn in parts); the rows (each row's text, its Tally chip's word, title and marks) the same as the code before
     this change drew them (tests/fixtures/clients-render-before.json; times of day and dates masked: the made-up data's
     times follow the clock); CLIENTS_DUMP=path writes them (how the fixture was made, on the build before);
  4. nothing kept from an earlier drawing: a linked client's company released in place (as tallyReleaseClient does) and a client's
     name changed, then render(): that row says so at once, and its chip (word and marks; its tip also has TLight's
     30-second words, src/js/49 TLight.work, kept outside a drawing as before) is what a fresh drawing says.
Run on the React build: app/dist-test, or TDSDESK_SITE."""
import os, sys, re, json, copy, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tally_shapes as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANG_CLIENTS_PORT") or 9591)
N = int(os.environ.get("N") or 400)
CPU = float(os.environ.get("CPU") or 4)
LONG_MS = int(os.environ.get("LONG_MS") or 300)
NAV_MS = int(os.environ.get("NAV_MS") or 600)
BEFORE = os.path.join(HERE, "fixtures", "clients-render-before.json")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
LATEST = {"setup": {"version": "2.5.3", "url": "https://x.example/assets/bridge-go/FinComBridge-Setup-2.5.3.exe", "sha256": "ab" * 32}}
READY = "() => typeof S === 'object' && S && S.firm && typeof Cloud === 'object' && Cloud.st && !!Cloud.st.lastSync && typeof render === 'function'"
L = "ABCDEFGHJKLMNPQRSTUVWXYZ"

def firm(n):
    fx = TS.make()
    devs = [d for d in fx["tally_devices"] if d.get("info")]
    base = fx["clients"][0]
    for i in range(n):
        cid = "cr%08d" % i; nm = "MADE UP CLIENT %03d PRIVATE LIMITED" % i; d = devs[i % len(devs)]; at = d["info"]["beat"]["at"]
        g = "27" + L[i % 24] + L[(i // 24) % 24] + "ZZP%04d" % i + "Q1Z" + L[i % 7]
        c = copy.deepcopy(base); c.update({"id": cid, "name": nm, "gstin": g, "tally_name": nm + " 2026-27", "deleted": False, "updated_at": "2026-06-01T00:%02d:%02d.000Z" % (i // 60, i % 60)})
        c["data"] = dict(c["data"], id=cid, name=nm, gstin=g, pan=g[2:12], tallyName=nm + " 2026-27", bankAccounts=[], stats={"drafts": i % 3, "waiting": i % 5, "dups": i % 2, "check": i % 7 == 0})
        fx["clients"].append(c)
        linked = i % 5 != 1
        for y, fy in enumerate(("2026-27", "2025-26", "2024-25")):
            co = nm + " " + fy; bk = "bk-r-%d-%d" % (i, y); mine = linked and y == 0
            fx["tally_companies"].append({"book_id": bk, "company": co, "client_id": cid if mine else None, "device_id": d["id"], "firm_id": fx["firm"], "gstin": g, "first_seen": at, "last_seen": at,
                                          "linked_at": at if mine else None, "linked_by": fx["uid"] if mine else None})
            if mine:
                fx["tally_links"].append({"book_id": bk, "client_id": cid, "firm_id": fx["firm"], "company_name": co, "state": "linked", "device_id": d["id"], "computer": TS.PC,
                                          "linked_at": at, "linked_by": fx["uid"], "how": "picked", "posting_allowed": True, "updated_at": at, "version": 1})
            op = y == 0 and i % 4 == 0
            d["info"]["beat"]["companies"].append({"name": co, "open": op, "phase": "live", "waiting": 0, "at": at})
            if op: d["info"]["beat"]["open"].append(co)
    return fx

LT = "() => { window.__lt = []; if (!window.__lto) { window.__lto = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))); window.__lto.observe({type: 'longtask'}); } }"
# each row: its text, and its Tally chip's word, title and marks; times of day and dates masked (the data's times follow the clock)
ROWS = r"""() => Array.from(document.querySelectorAll('#app tr')).map(tr => { const b = tr.querySelector('[data-tally-chip-at="clients"]');
  const m = (s) => String(s || '').replace(/\d{1,2}[:.]\d{2}( ?[AaPp][Mm])?/g, 'HH:MM').replace(/\d{1,2}[- ](\w{3})[- ]\d{2,4}/g, 'DD-MMM-YY').replace(/\d+ (second|minute|hour|day)s?/g, 'N $1s');
  return [m(tr.innerText), b ? [b.innerText, m(b.title), b.dataset.tally, b.dataset.tallyChip, b.dataset.tallyLineTip, b.className].join(' | ') : ''].join(' || '); })"""
CHIPN = "() => document.querySelectorAll('#app [data-tally-chip-at=\"clients\"]').length"
DRAW = "() => { const t = performance.now(); render(); return new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(Math.round(performance.now() - t)), 0))); }"

def main():
    fx = firm(N); cloud = TS.FakeCloud(fx)
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://localhost:%d/" % PORT
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(args=["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"])
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
            pg.add_init_script(TS.signin_script(fx))
            ctx.route("https://*.supabase.co/**", cloud.route)
            ctx.route("https://*.sentry.io/**", lambda r: r.fulfill(status=200, body="{}"))
            ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
            ctx.route("http://127.0.0.1:*/**", TS.bridges("own253"))
            pg.goto(base + "#/today", wait_until="domcontentloaded", timeout=120000)
            pg.wait_for_function(READY, timeout=90000)
            pg.wait_for_function("() => typeof LinkRec === 'object' && LinkRec.ready() && typeof TLight === 'object' && (TLight.st.devs || []).length > 0 && (TLight.st.cos || []).length > %d && !!globalThis.LinkWord" % N, timeout=90000)
            pg.wait_for_timeout(6000)
            pg.evaluate("() => FinComNav.go(() => navHome('today'))"); pg.wait_for_timeout(2500)
            cdp = ctx.new_cdp_session(pg); slow = lambda r: cdp.send("Emulation.setCPUThrottlingRate", {"rate": r})
            # 1. the sidebar's Clients, from Today, at a slower CPU
            slow(CPU); pg.evaluate(LT)
            pg.click("#side button.side-link[data-bar][title='Clients']")
            pg.wait_for_timeout(6000)
            lt = pg.evaluate("window.__lt.slice()"); where = pg.evaluate("S.view + '/' + S.homeTab")
            ok(where == "home/clients" and max(lt or [0]) <= NAV_MS, "1. Today -> Clients at %gx: the longest task %d ms (at most %d; tasks %s), on %s" % (CPU, max(lt or [0]), NAV_MS, lt[:6], where))
            # 2. a drawing of the page (as every soonRender, a beat or the cloud's answer asks), at a slower CPU
            pg.wait_for_timeout(1500); pg.evaluate(LT)
            took = [pg.evaluate(DRAW) for _ in range(3)]
            lt = pg.evaluate("window.__lt.slice()")
            ok(max(lt or [0]) <= LONG_MS, "2. render() on Clients at %gx: drawn in %s ms, the longest task %d ms (at most %d)" % (CPU, took, max(lt or [0]), LONG_MS))
            slow(1)
            # 3. every client, the rows as the code before drew them
            n = pg.evaluate("Object.values(S.companies).filter(c => c && !c.deleted).length")
            # (a list of more than 300 clients is drawn in parts as it is scrolled, ListTable step: scrolled to its end)
            for _ in range(40):
                if pg.evaluate(CHIPN) >= n: break
                pg.evaluate("() => { const r = document.querySelectorAll('#app table[data-list=\"clients\"] > tbody > tr'); r[r.length - 1].scrollIntoView(); }"); pg.wait_for_timeout(400)
            rows = pg.evaluate(ROWS)
            words = sorted(set(r.split(" || ")[1].split(" | ")[0].lstrip("●◐○ ") for r in rows if " || " in r and r.split(" || ")[1]))
            chips = len([r for r in rows if " || " in r and r.split(" || ")[1]])
            ok(n >= N and chips == n, "3. every client listed (%d of %d), their words %s" % (chips, n, words))
            if os.environ.get("CLIENTS_DUMP"): json.dump(rows, open(os.environ["CLIENTS_DUMP"], "w"), indent=0)
            if os.path.exists(BEFORE):
                was = json.load(open(BEFORE)); diff = [(a, b) for a, b in zip(was, rows) if a != b]
                ok(len(was) == len(rows) and not diff, "   the rows as the code before drew them (%d; different: %d, first %s)" % (len(rows), len(diff), diff[:1]))
            # 4. a change in the data shows at the next drawing: client 5's company released (its rows changed in place, as tallyReleaseClient does), client 2 renamed
            nm = "MADE UP CLIENT 005 PRIVATE LIMITED"; co = nm + " 2026-27"
            chip = "(id) => { const tr = Array.from(document.querySelectorAll('#app tr')).find(t => t.innerText.includes(id)); const b = tr && tr.querySelector('[data-tally-chip-at=\"clients\"]'); return b ? b.innerText + ' | ' + b.dataset.tallyChip + ' ' + b.dataset.tally : null; }"
            a = pg.evaluate(chip, nm)
            pg.evaluate("""() => { [].concat(TLight.st.cos || [], (TCloud.pane && TCloud.pane.companies) || []).forEach(r => { if (r && r.client_id === 'cr00000005') r.client_id = null; });
              S.companies.cr00000002.name = 'MADE UP CLIENT 002 RENAMED'; render(); }""")
            b = pg.evaluate(chip, nm); named = pg.evaluate("() => document.querySelector('#app').innerText.includes('MADE UP CLIENT 002 RENAMED')")
            pg.evaluate("() => FinComNav.go(() => navHome('today'))"); pg.wait_for_timeout(1500)
            pg.evaluate("() => FinComNav.go(() => navHome('clients'))"); pg.wait_for_timeout(2500)
            c = pg.evaluate(chip, nm)
            ok(a != b and b == c and (b or '').startswith('◐ Not linked') and named, "4. a company released and a client renamed show at the next drawing: %r -> %r (a fresh drawing: %r), renamed %s" % (a, b, c, named))
            br.close()
    finally:
        srv.shutdown()
    errs = [e for e in errors if "supabase" not in e.lower()]
    ok(not errs, "no page errors %s" % errs[:3])
    print("all passed" if not fails else "%d FAILED" % len(fails))
    sys.exit(1 if fails else 0)
main()
