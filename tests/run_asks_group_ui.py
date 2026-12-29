"""python3 tests/run_asks_group_ui.py - Daily Check's From clients with grouped questions (migration 295,
next-asks-norepeat-1229), in the built app (app/dist-test) with a stand-in for the cloud (tests/daily_fixture.mjs dbRows plus
made-up groups: 14 rent payments to one landlord under one question; one line answered before):
  1. one row a question: the group shows its lines' total, their dates and "14 lines"; the tab counts questions, not lines
  2. opened: the question's words, its history, and the 14 lines (date, amount, the bank's words)
  3. "answered before": its own row, Answered, the history says why
  4. Send: only the group's question goes (one numbered question, never 14)
  5. a phone (iPhone 13): no sideways scroll
SHOTS=<dir>: saves the screenshots (desktop 1440x900, iPhone 13, deviceScaleFactor 2). UI_PORT (8474)."""
import os, sys, json, subprocess, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UI_PORT") or 8474)
SHOTS = os.environ.get("SHOTS", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
ROWS = json.loads(subprocess.run(["node", "-e", "import('./daily_fixture.mjs').then(m => process.stdout.write(JSON.stringify(m.dbRows())))"], cwd=HERE, capture_output=True, text=True, check=True).stdout)

# made-up groups for client d1: 14 rent payments to one landlord, one question; one line answered before
U = lambda n: "00000000-0000-4000-9000-%012d" % n
HEAD_TEXT = ("14 payments to Sample Landlord from 05-Jan-2025 to 05-Feb-2026, ₹3,50,000 in all: what are they for? Bills, salary or advances? "
             "The lines: 05-Jan ₹25,000; 05-Feb ₹25,000; 05-Mar ₹25,000; 05-Apr ₹25,000; 05-May ₹25,000; 05-Jun ₹25,000; 05-Jul ₹25,000; 05-Aug ₹25,000; and 6 more.")
MON = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]
for i in range(14):
    d = ("2025" if i < 12 else "2026") + MON[i % 12] + "05"
    fid, aid = U(i + 1), U(100 + i)
    ROWS["night_findings"].append({"id": fid, "client_id": "d1", "kind": "bank_no_bill", "key": "bank:s1:g%d" % i, "state": "ask",
        "facts": {"amt": 25000, "party": "Sample Landlord", "date": d, "dir": "out", "short": "Paid for what?", "title": "", "narr": "UPI/SAMPLELANDLORD/RENT/%04d" % (1000 + i),
                  "ask_text": "₹25,000 paid to Sample Landlord: what is it for?", "gk": "bank:out:upi:landlord@bank", "gn": 14, "gtext": HEAD_TEXT},
        "evidence": [], "candidates": [], "last_seen": "2026-12-29", "undone_at": None})
    ROWS["client_asks"].append({"id": aid, "client_id": "d1", "finding_id": fid, "week": "2026-12-28", "text": HEAD_TEXT if i == 0 else "₹25,000 paid to Sample Landlord: what is it for?",
        "edited": None, "state": "draft", "answer": None, "closed_by": None, "group_of": None if i == 0 else U(100),
        "history": [{"at": "2026-12-29T03:20:00+05:30", "what": "Found by the night check" if i == 0 else "Found by the night check: put under the open question of 29-Dec, not asked again"}],
        "created_at": "2026-12-29T03:20:00+05:30"})
ROWS["night_findings"].append({"id": U(50), "client_id": "d1", "kind": "bank_no_bill", "key": "bank:s1:p1", "state": "ask",
    "facts": {"amt": 4100, "party": "Sample Power Co", "date": "20261205", "dir": "out", "short": "Paid for what?", "title": "", "ask_text": "₹4,100 paid to Sample Power Co on 05-Dec: what is it for?"},
    "evidence": [], "candidates": [], "last_seen": "2026-12-29", "undone_at": None})
ROWS["client_asks"].append({"id": U(150), "client_id": "d1", "finding_id": U(50), "week": "2026-12-28", "text": "₹4,100 paid to Sample Power Co on 05-Dec: what is it for?", "edited": None,
    "state": "answered", "answer": "Electricity bill for the shop", "closed_by": None, "group_of": None,
    "history": [{"at": "2026-12-29T03:20:00+05:30", "what": "Answered before: the client's reply to the same question of 14-Nov: Electricity bill for the shop (not asked again)"}], "created_at": "2026-12-29T03:20:00+05:30"})

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = """([rows, role]) => { S.firm.firmName = "Sample & Co";
  rows.clients.forEach((c) => { const co = newCompany({name: c.name}); co.id = c.id; co.stats = {}; S.companies[c.id] = co; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; });
  S.coId = "d1"; S.account = {me: {role, name: "Made-up Person"}};
  window.__dc = {calls: []};
  const R = rows;
  Cloud.on = () => true;
  Cloud.api = async (path, o) => { o = o || {}; window.__dc.calls.push([path, o.method || "GET", o.body || null]); const t = path.split("?")[0];
    if (t.startsWith("rpc/")) return {ok: true}; if (o.method && o.method !== "GET") return null;
    const m = path.match(/[?&]client_id=eq\\.([^&]+)/), rows = JSON.parse(JSON.stringify(R[t] || []));
    return m ? rows.filter((x) => x.client_id === decodeURIComponent(m[1])) : rows; };
  Cloud.fn = async (name, body) => { window.__dc.calls.push(["fn:" + name, "POST", body]); return {ok: true, test: true, to: ["office@samplefirm.example"]}; };
  S.view = "home"; navHome("daily"); return true; }"""
HIDE = "body.is-test::after{display:none!important}.is-test header.top{box-shadow:none!important}.is-test .side-brand::after{display:none!important}"
def settle(pg, ms=500):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page]')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def shot(pg, name, full=True):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); pg.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)
HEAD_ROW = "[data-row='%s']" % U(1)

with sync_playwright() as p:
    br = p.chromium.launch()
    for dev in ("desktop", "iphone13"):
        o = dict(viewport={"width": 1440, "height": 900}, device_scale_factor=2) if dev == "desktop" else dict(p.devices["iPhone 13"])
        o["device_scale_factor"] = 2
        ctx = br.new_context(**o); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(1500); pg.evaluate(READY); pg.wait_for_timeout(500)
        if SHOTS: pg.add_style_tag(content=HIDE)
        pg.evaluate(SEED, [ROWS, "owner"]); pg.wait_for_selector("[data-daily]", timeout=15000); settle(pg)
        pg.click("[data-tab=clients]"); settle(pg, 250)
        if dev == "desktop":
            tab = pg.locator("[data-tab=clients]").inner_text().replace("\n", " ")
            ok(tab.strip().endswith("9"), "1. the tab counts questions (7 + the group + the answered one = 9), not 22 lines (%s)" % tab)
            ok(pg.locator(".dc-lines-n").count() == 1 and pg.locator(".dc-lines-n").inner_text() == "14 lines", "1. the group's row says 14 lines")
            ok("₹3,50,000" in pg.locator(HEAD_ROW).inner_text() and pg.locator("[data-row='%s']" % U(2)).count() == 0, "1. one row for the group, with the lines' total; its other lines are not rows")
        shot(pg, "1-from-clients-grouped-" + dev)
        pg.click(HEAD_ROW + " .dc-open"); settle(pg, 250)
        ok(pg.locator("[data-group-lines] li").count() == 14 and "SAMPLELANDLORD" in pg.locator("[data-group-lines]").inner_text(), "2. opened: the 14 lines with date, amount and the bank's words (" + dev + ")")
        shot(pg, "2-group-open-" + dev)
        pg.click(HEAD_ROW + " .dc-open"); settle(pg, 150)
        pg.click("[data-row='%s'] .dc-open" % U(50)); settle(pg, 250)
        ok("Answered before" in pg.locator("[data-row='%s']" % U(50)).inner_text() and "Electricity bill for the shop" in pg.locator("[data-row='%s']" % U(50)).inner_text(), "3. answered before: its own row, the reply and why (" + dev + ")")
        shot(pg, "3-answered-before-" + dev)
        if dev == "desktop":
            pg.click("[data-client=d1] .dc-gh button:has-text('Send')"); settle(pg, 400)
            txt = pg.locator("[data-daily], .dc-send, body").first.inner_text()
            ok(txt.count("14 payments to Sample Landlord") >= 1 and "₹25,000 paid to Sample Landlord: what is it for?" not in txt, "4. Send: the group's question once, never its 14 lines one by one")
            shot(pg, "4-send-grouped-" + dev)
        else:
            ok(pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), "5. iPhone 13: no sideways scroll")
        ctx.close()
    br.close()
ok(not errors, "no page errors (%s)" % errors[:3])
srv.shutdown()
print(("%d failed" % len(fails)) if fails else "all passed")
sys.exit(1 if fails else 0)
