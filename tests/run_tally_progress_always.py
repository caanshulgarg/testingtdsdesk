"""python3 run_tally_progress_always.py [--shots DIR] - next-tally-progress-always (the owner, 30-Nov-2026, said "multiple
times": "while FinCom is reading a company's masters and entries from Tally, no progress bar shows at all"; a bar for masters
and for entries every time reading happens, and a plain "Updated up to <date>"). The Tally page's ONE source:
tally_progress_now() (migration 224), every book of the firm in one call, whichever way the reading happens. Made-up firm,
login, clients and companies only (the stand-in cloud of run_tally_simple.py). Written before the code. Checks:
  0. a cloud without 224: Update from Tally pressed here once and ended, then the bridge reads again by itself: the bar
     shows (before: never again in that tab)
  1. masters being read, total known: "Reading from Tally now · 7,560 of 12,195 ledgers", its bar at 62, also for a
     company the computers' beats do not show open; no call of the old per-book progress while 224 answers
  2. masters being read, total not known: a moving bar (no value) and "2,000 ledgers so far"
  3. entries being brought by FinCom itself (no Bring books): "Reading from Tally now · 12 of 40 days", its bar at 30;
     no second line of "missed days"
  4. done: no bar; "✓ Updated up to <today>" and "Last updated today HH:MM"; a book behind: "Updated up to 12-Oct-2026",
     plain (no warning colour); a book with entries but no unbroken run yet: "Not complete yet", never "Not brought yet"
  5. read again every 4 s while something is read; the bar clears within seconds once the cloud says done
  6. a phone (390 px): no sideways scroll, the bars inside the card
  Review of 30-Nov-2026 (written before the fixes):
  0b (A4). a cloud without 224 looks exactly as before: "✓ Up to date · Last entry …", "Up to 12-Oct-2026 · N days to
     bring" in amber, the missed-days line
  3b (S3). a long run's start: a moving bar and "Starting with the days" / "2 days read today", never "0 of 906"
  4 (A5). the date on one line ("12-Oct-2026" never broken at its hyphens)
  7 (A2). one book's answer changing at each look: only its row is drawn again (no other row changes, no whole-page
     drawing from the looks)
  8 (A1). a failure that is not "no 224" (a 500): the last answer stays and is asked again in about 30 s; "no 224":
     the page as before at once
  9 (A3). another firm signed in: nothing of the first firm's shows, its own answer asked at once
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_tally_progress_always.py"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PROGRESS_ALWAYS_PORT", "9587"))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
LATEST = {"setup": {"version": "2.5.19", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.19.exe", "sha256": "cd" * 32}}
PC = "SRV11"; UA = PC + "\\made-up-p"
HERON, PINE, QUILL, ROWAN, TEAL = "Heron Fabrics", "Pine Logistics", "Quill Papers", "Rowan Foods", "Teal Ceramics"
HERC, PINC, QUIC, ROWC, TEAC = "HERON FABRICS", "PINE LOGISTICS", "QUILL PAPERS", "ROWAN FOODS", "TEAL CERAMICS"

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1); pg.on("pageerror", lambda e: errors.append(str(e)))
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
        EC = lambda name: R(name) + " [data-tpg-entries]"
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
            os.makedirs(SHOTS, exist_ok=True); pg.wait_for_timeout(300)
            if sel: pg.locator(sel).screenshot(path=os.path.join(SHOTS, name))
            else: pg.screenshot(path=os.path.join(SHOTS, name), full_page=True)

        up = {"port": 9039, "ok": True, "skipped": False, "n": 4, "error": "", "reason": "open"}
        dA = T.dev(7, PC, "made-up-p", tally="open", opened=(HERC, PINC, ROWC, TEAC), version="2.5.19", rec=(HERC, PINC, ROWC, TEAC), beat={"bridgePort": 9101, "windowsUser": UA}, ports=[up])
        cos = [{"company": c, "client_id": "NAME:" + k, "device_id": dA["id"], "gstin": "", "last_seen": "ago:3000" if c == QUIC else "ago:0.5"}
               for k, c in ((HERON, HERC), (PINE, PINC), (QUILL, QUIC), (ROWAN, ROWC), (TEAL, TEAC))]
        books = {k: T.book(k) for k in (HERON, PINE, QUILL, ROWAN, TEAL)}
        books[ROWAN][0]["to"] = "2026-10-12"   # (a book behind, as FinCom held it before 224)
        E(T.SETUP, [[dA], cos, [], "owner", [HERON, PINE, QUILL, ROWAN, TEAL], True, books])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []]); E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.19", bridgeId="go-11")}); E(TS.FORGET); E(TS.MINE, ["", "", ""])
        # the stand-in cloud: the ledger and group counts, the old per-book progress (tally_period_status's ledger) and 224's
        # tally_progress_now (window.__now: null = a cloud without 224)
        E("""() => { window.__ledgers = {}; ['Heron Fabrics', 'Pine Logistics', 'Quill Papers', 'Rowan Foods', 'Teal Ceramics'].forEach((k) => { window.__ledgers['bk-' + k] = Array.from({length: 300}, (_, i) => ({name: 'L' + i})); });
          window.__lp = {}; window.__lpAsked = 0; window.__now = null; window.__nowAsked = [];
          const api = Cloud.api;
          Cloud.api = async (p, o) => { if (/^tally_groups\\?/.test(p)) return Array.from({length: 40}, (_, i) => ({name: 'G' + i}));
            if (/^tally_ledger_rounds\\?/.test(p)) return []; return api(p, o); };
          TCloud.restAll = (u) => Cloud.api(u);
          const rpc = TCloud.rpc;
          TCloud.rpc = async (fn, a) => { if (fn === 'tally_fetch_summary') return {ok: true, books: []};
            if (fn === 'tally_period_status') { window.__lpAsked++; const v = window.__lp[a.p_book]; return {ok: true, pull: null, ledger: v ? Object.assign({}, v, {at: new Date().toISOString()}) : null}; }
            if (fn === 'tally_catchup_status') return {ok: true, n: 40, left: 28, held: 0};
            if (fn === 'tally_progress_now') { window.__nowAsked.push(Date.now()); if (window.__nowFail) throw new Error(window.__nowFail); if (!window.__now) throw new Error('PGRST202 Could not find the function public.tally_progress_now');
              if (window.__bump) window.__now[0].masters.read += 100;
              const at = new Date().toISOString(); return {ok: true, at, books: window.__now.map((b) => JSON.parse(JSON.stringify(b).replace(/"NOW"/g, JSON.stringify(at))))}; }
            return rpc(fn, a); }; }""")
        E("() => { navHome('clients'); }"); pg.wait_for_timeout(500)
        E("() => { Object.values(TCloud.st || {}).forEach(s => { if (s) delete s.ledN; }); const G = window.FCGroupCounts || {}; Object.keys(G).forEach(k => delete G[k]); S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; navHome('tally'); }")
        pg.wait_for_timeout(3500)
        ok(n(MC(HERON)) == 1 and pg.get_attribute(MC(HERON), "data-tpg-masters") == "done", "0. Heron starts up to date (%s)" % txt(MC(HERON)))

        print("== 0. a cloud without 224: a read pressed here ended, then the bridge's own read")
        hid = E("(n) => Object.values(S.companies || {}).find((c) => c.name === n).id", HERON)
        E("(cid) => { S.tcoSync = S.tcoSync || {}; S.tcoSync[cid] = { cid, company: 'HERON FABRICS', at: Date.now() - 600000, end: Date.now() - 500000, err: '', late: false, led: 300, prog: null, la0: 'x' }; }", hid)
        E("() => { window.__lp['bk-Heron Fabrics'] = {round: 'r-own', read: 1500, of: 3000, done: false}; }")
        ok(until(lambda: pg.get_attribute(MC(HERON), "data-tpg-masters") == "reading" and n(BAR(MC(HERON))) == 1, 26000), "0. the bar shows for the bridge's own read after a press here ended (%s)" % txt(MC(HERON)))
        E("() => { window.__lp = {}; }")

        print("== 0b (A4). a cloud without 224: the Entries column exactly as before")
        until(lambda: txt(EC(HERON)).startswith("✓ Up to date"))
        eh, er = txt(EC(HERON)), txt(EC(ROWAN))
        ok(re.match(r"✓ Up to date Last entry ", eh) is not None, "0b. Heron: ✓ Up to date · Last entry <when> (%s)" % eh)
        ok(re.match(r"Up to 12-Oct-2026 \d+ days to bring", er) is not None and "warn" in (pg.get_attribute(EC(ROWAN) + " [data-tpg-ew]", "class") or ""), "0b. Rowan: Up to 12-Oct-2026 · N days to bring, amber (%s)" % er)
        ok(not E("() => FCTallyNow.nowOn()"), "0b. 224 not there: nowOn false")

        print("== 1. masters being read, total known (224)")
        NOWB = lambda: E("() => window.__nowAsked.length")
        E("""() => { window.__now = [
            {book: 'bk-Heron Fabrics', client: '', masters: {live: true, read: 7560, of: 12195, done: false, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: null, upAt: null},
            {book: 'bk-Quill Papers', client: '', masters: {live: true, read: 120, of: 400, done: false, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: null, upAt: null}]; }""")
        # (224 applied while the page is open: the next look after 10 minutes finds it; here at once)
        E("() => FCTallyNow.nowForget()")
        a0 = E("() => window.__lpAsked")
        ok(until(lambda: "7,560 of 12,195 ledgers" in txt(MC(HERON))), "1. Heron: Reading from Tally now · 7,560 of 12,195 ledgers (%s)" % txt(MC(HERON)))
        mh = txt(MC(HERON))
        ok(pg.get_attribute(MC(HERON), "data-tpg-masters") == "reading" and "Reading from Tally now" in mh, "1. its words (%s)" % mh)
        ok(pg.get_attribute(BAR(MC(HERON)), "aria-valuenow") == "62", "1. its bar at 62 (%s)" % pg.get_attribute(BAR(MC(HERON)), "aria-valuenow"))
        ok(pg.get_attribute(MC(QUILL), "data-tpg-masters") == "reading" and n(BAR(MC(QUILL))) == 1 and "120 of 400 ledgers" in txt(MC(QUILL)), "1. Quill (its beat old): the cloud says it is read, so the bar shows (%s)" % txt(MC(QUILL)))
        shot("1-masters-known-total.png", R(HERON))
        pg.wait_for_timeout(6000)
        ok(E("() => window.__lpAsked") == a0, "1. no per-book progress call while 224 answers (%d more)" % (E("() => window.__lpAsked") - a0))

        print("== 2. masters being read, total not known")
        E("""() => { window.__now.push({book: 'bk-Pine Logistics', client: '', masters: {live: true, read: 2000, of: 0, done: false, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: null, upAt: null}); }""")
        ok(until(lambda: "2,000 ledgers so far" in txt(MC(PINE))), "2. Pine: 2,000 ledgers so far (%s)" % txt(MC(PINE)))
        ok(n(BAR(MC(PINE)) + ".indet") == 1 and pg.get_attribute(BAR(MC(PINE)), "aria-valuenow") is None, "2. a moving bar, no value")
        shot("2-masters-total-unknown.png", R(PINE))

        print("== 3. entries brought by FinCom itself")
        E("""() => { window.__now.push({book: 'bk-Rowan Foods', client: '', masters: {live: false, read: 300, of: 300, done: true, at: 'NOW'}, entries: {live: true, left: 28, done: 12, at: 'NOW'}, upTo: '2026-10-12', upAt: 'NOW'}); }""")
        ok(until(lambda: "12 of 40 days" in txt(EC(ROWAN))), "3. Rowan: Reading from Tally now · 12 of 40 days (%s)" % txt(EC(ROWAN)))
        ok(pg.get_attribute(EC(ROWAN), "data-tpg-entries") == "going" and txt(EC(ROWAN)).startswith("Reading from Tally now"), "3. its words (%s)" % txt(EC(ROWAN)))
        ok(pg.get_attribute(BAR(EC(ROWAN)), "aria-valuenow") == "30", "3. its bar at 30 (%s)" % pg.get_attribute(BAR(EC(ROWAN)), "aria-valuenow"))
        ok(n(EC(ROWAN) + " [data-tpg-catchup]") == 0, "3. no second line of missed days")
        shot("3-entries-reading.png", R(ROWAN))

        print("== 3b (S3). a long run's start")
        E("""() => { window.__now.push({book: 'bk-Teal Ceramics', client: '', masters: {live: false, read: 300, of: 300, done: true, at: 'NOW'}, entries: {live: true, left: 906, done: 0, at: 'NOW'}, upTo: '2026-10-12', upAt: 'NOW'}); }""")
        ok(until(lambda: "Starting with the days" in txt(EC(TEAL))), "3b. 0 of 906: Starting with the days (%s)" % txt(EC(TEAL)))
        ok(n(BAR(EC(TEAL)) + ".indet") == 1 and "906" not in txt(EC(TEAL)), "3b. a moving bar, never 0 of 906")
        E("() => { window.__now[window.__now.length - 1].entries = {live: true, left: 900, done: 2, at: 'NOW'}; }")
        ok(until(lambda: "2 days read today" in txt(EC(TEAL))), "3b. 2 of 902: 2 days read today, a moving bar (%s)" % txt(EC(TEAL)))
        ok(n(BAR(EC(TEAL)) + ".indet") == 1, "3b. still moving, not a bar stuck near 0")

        print("== 4. done: Updated up to")
        today = E("() => { const t = new Date(Date.now() + 5.5 * 3600e3 - 86400e3); return t.toISOString().slice(0, 10); }")   # (224 says yesterday at most)
        MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        tw = "%d-%s-%s" % (int(today[8:10]), MON[int(today[5:7]) - 1], today[:4])
        E("""(today) => { window.__now = [
            {book: 'bk-Heron Fabrics', client: '', masters: {live: false, read: 12195, of: 12195, done: true, at: 'NOW'}, entries: {live: false, left: 0, done: 40, at: 'NOW'}, upTo: today, upAt: 'NOW'},
            {book: 'bk-Quill Papers', client: '', masters: {live: false, read: 400, of: 400, done: true, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: today, upAt: 'NOW'},
            {book: 'bk-Pine Logistics', client: '', masters: {live: false, read: 2000, of: 2000, done: true, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: null, upAt: 'NOW'},
            {book: 'bk-Rowan Foods', client: '', masters: {live: false, read: 300, of: 300, done: true, at: 'NOW'}, entries: {live: false, left: 3, done: 40, at: null}, upTo: '2026-10-12', upAt: 'NOW'},
            {book: 'bk-Teal Ceramics', client: '', masters: {live: false, read: 300, of: 300, done: true, at: 'NOW'}, entries: {live: false, left: 0, done: 0, at: null}, upTo: today, upAt: 'NOW'}]; }""", today)
        t0 = time.time()
        ok(until(lambda: n(BAR(MC(HERON))) == 0 and pg.get_attribute(MC(HERON), "data-tpg-masters") == "done", 9000), "5. the masters bar clears once the cloud says done (%.1f s)" % (time.time() - t0))
        ok(until(lambda: n(BAR(EC(ROWAN))) == 0), "4. Rowan's entries bar clears")
        eh = txt(EC(HERON))
        ok(eh.startswith("✓ Updated up to " + tw) and re.search(r"Last updated today \d\d:\d\d", eh), "4. Heron: ✓ Updated up to %s · Last updated today HH:MM (%s)" % (tw, eh))
        er = txt(EC(ROWAN))
        ok(er.startswith("Updated up to 12-Oct-2026") and "Last updated today" in er and "days to bring" not in er, "4. Rowan behind: Updated up to 12-Oct-2026 (%s)" % er)
        ok("warn" not in (pg.get_attribute(EC(ROWAN) + " [data-tpg-ew]", "class") or ""), "4. plain words, no warning colour")
        ep = txt(EC(PINE))
        ok(ep.startswith("Not complete yet") and "Not brought" not in ep, "4. Pine (entries, no unbroken run yet): Not complete yet (%s)" % ep)
        nw = E("(s) => { const d = document.querySelector(s + ' [data-tpg-ew] .tpg-date'); return d ? [d.textContent, getComputedStyle(d).whiteSpace] : null; }", EC(ROWAN))
        ok(nw == ["12-Oct-2026", "nowrap"], "4 (A5). the date kept on one line (%s)" % nw)
        shot("4-done-updated-up-to.png", R(HERON))
        shot("4b-behind-updated-up-to.png", R(ROWAN))

        print("== 5. read again every 4 s while something is read")
        E("""() => { window.__now[0].masters = {live: true, read: 100, of: 12195, done: false, at: 'NOW'}; }""")
        ok(until(lambda: n(BAR(MC(HERON))) == 1), "5. a new read shows its bar within the 10 s look (%s)" % txt(MC(HERON)))
        E("() => { window.__nowAsked = []; }"); pg.wait_for_timeout(12500)
        ts = E("() => window.__nowAsked")
        gaps = [round((b - a) / 1000.0, 1) for a, b in zip(ts, ts[1:])]
        ok(len(ts) >= 2 and gaps and max(gaps) <= 5.5, "5. while read: every 4 s or so (%s)" % gaps)
        E("""() => { window.__now[0].masters = {live: false, read: 12195, of: 12195, done: true, at: 'NOW'}; }""")
        pg.wait_for_timeout(5000); E("() => { window.__nowAsked = []; }"); pg.wait_for_timeout(21000)
        ts = E("() => window.__nowAsked")
        ok(1 <= len(ts) <= 3, "5. nothing read: every 10 s (%d calls in 21 s)" % len(ts))

        print("== 6. a phone")
        E("""() => { window.__now[0].masters = {live: true, read: 7560, of: 12195, done: false, at: 'NOW'}; window.__now[3].entries = {live: true, left: 28, done: 12, at: 'NOW'}; }""")
        until(lambda: n(BAR(MC(HERON))) == 1 and n(BAR(EC(ROWAN))) == 1)
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(1200)
        sw = E("() => document.documentElement.scrollWidth")
        ok(sw <= 390, "6. no sideways scroll (%d px)" % sw)
        inside = E("(s) => [...document.querySelectorAll(s)].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= 390 && r.width > 20; })", TB + " [role=progressbar]")
        ok(inside and n(TB + " [role=progressbar]") >= 2, "6. the bars inside the card (%d bars)" % n(TB + " [role=progressbar]"))
        shot("6-phone-masters.png", R(HERON)); shot("6-phone-entries.png", R(ROWAN))
        E("() => { window.__now[3].entries = {live: false, left: 3, done: 40, at: null}; }")
        until(lambda: n(BAR(EC(ROWAN))) == 0)
        shot("6-phone-behind.png", R(ROWAN))
        lines = E("(s) => { const d = document.querySelector(s + ' [data-tpg-ew] .tpg-date'); return d ? d.getClientRects().length : -1; }", EC(ROWAN))
        ok(lines == 1, "6 (A5). a phone: the date on one line (%d boxes)" % lines)
        pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(800)

        print("== 7 (A2). one book changing at each look: only its row drawn again")
        E("""() => { const at = new Date().toISOString(); window.__now.forEach((b) => { const s = JSON.stringify(b).replace(/"NOW"/g, JSON.stringify(at)); Object.assign(b, JSON.parse(s)); });
          window.__now[0].masters = {live: true, read: 1000, of: 12195, done: false, at}; window.__bump = true; }""")
        until(lambda: n(BAR(MC(HERON))) == 1)
        pg.wait_for_timeout(4500)
        E("""(heron) => { window.__mut = {}; const rows = [...document.querySelectorAll('#app [data-tsm-table] tr[data-tsm-row]')];
          window.__mo = rows.map((r) => { const k = r.getAttribute('data-tsm-row'); window.__mut[k] = 0; const o = new MutationObserver((m) => { window.__mut[k] += m.length; }); o.observe(r, {subtree: true, childList: true, characterData: true, attributes: true}); return o; });
          window.__rd0 = FCTallyNow.state().redraws; window.__ask0 = window.__nowAsked.length; window.__h0 = document.querySelector('#app [data-tsm-table] tr[data-tsm-row="' + heron + '"] [data-tpg-masters]').innerText; }""", HERON)
        pg.wait_for_timeout(13000)
        r7 = E("() => ({mut: window.__mut, redraws: FCTallyNow.state().redraws - window.__rd0, asks: window.__nowAsked.length - window.__ask0, h0: window.__h0})")
        E("() => { (window.__mo || []).forEach((o) => o.disconnect()); window.__bump = false; }")
        others = {k: v for k, v in r7["mut"].items() if k != HERON}
        ok(r7["asks"] >= 3, "7. at least 3 looks in 13 s (%d)" % r7["asks"])
        ok(r7["mut"].get(HERON, 0) > 0 and txt(MC(HERON)) != r7["h0"], "7. Heron's row drawn again with its new count (%s)" % txt(MC(HERON)))
        ok(all(v == 0 for v in others.values()), "7. no other row changed (%s)" % others)
        ok(r7["redraws"] == 0, "7. no whole-page drawing from the looks (%d)" % r7["redraws"])

        print("== 8 (A1). a failure that is not 'no 224'")
        E("() => { window.__nowFail = 'HTTP 500: internal error'; window.__nowAsked = []; }")
        pg.wait_for_timeout(12000)
        ok(n(BAR(MC(HERON))) == 1 and E("() => FCTallyNow.nowOn()"), "8. a 500: the last answer stays on screen (%s)" % txt(MC(HERON)))
        pg.wait_for_timeout(24000)
        ts = E("() => window.__nowAsked")
        gaps = [round((b - a) / 1000.0, 1) for a, b in zip(ts, ts[1:])]
        ok(len(ts) >= 2 and all(25 <= g <= 36 for g in gaps), "8. asked again in about 30 s (%s)" % gaps)
        E("() => { window.__nowFail = 'PGRST202 Could not find the function public.tally_progress_now'; FCTallyNow.nowForget(); }")
        ok(until(lambda: not E("() => FCTallyNow.nowOn()") and n(BAR(MC(HERON))) == 0, 15000), "8. no 224: the page as before (%s)" % txt(MC(HERON)))
        ok(until(lambda: txt(EC(HERON)).startswith("✓ Up to date")), "8. the old Entries words back (%s)" % txt(EC(HERON)))

        print("== 9 (A3). another firm signed in")
        E("() => { window.__nowFail = ''; FCTallyNow.nowForget(); }")
        ok(until(lambda: E("() => FCTallyNow.nowOn()"), 15000), "9. 224 answers again")
        f0 = E("() => { const f = Cloud.st.firm; window.__firm0 = f; return typeof f === 'object' ? f.id : f; }")
        E("() => { window.__nowAsked = []; window.__now = [{book: 'bk-Other', client: '', masters: {live: false, read: 0, of: 0, done: false, at: null}, entries: {live: false, left: 0, done: 0, at: null}, upTo: null, upAt: null}];"
          " const f = window.__firm0; Cloud.st.firm = typeof f === 'object' ? Object.assign({}, f, {id: 'ffffffff-0000-4000-8000-00000000f9f9'}) : 'ffffffff-0000-4000-8000-00000000f9f9'; }")
        pg.wait_for_timeout(1500)
        st9 = E("() => [FCTallyNow.nowOn(), FCTallyNow.nowOf('bk-Heron Fabrics'), window.__nowAsked.length]")
        ok(st9[1] is None, "9. the first firm's answer is never shown for the second (%s)" % st9)
        ok(until(lambda: E("() => window.__nowAsked.length") >= 1, 3000), "9. the new firm's answer asked at once (%s)" % E("() => window.__nowAsked.length"))
        E("() => { Cloud.st.firm = window.__firm0; }")
        br.close()
    print("errors", errors[:5])
    print("PASSED" if not fails and not errors else "FAILED: %d" % (len(fails) + len(errors)))
    sys.exit(1 if fails or errors else 0)

if __name__ == "__main__":
    main()
