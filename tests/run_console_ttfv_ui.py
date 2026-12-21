"""python3 run_console_ttfv_ui.py - the console's Time to first value (branch next-ttfv, design board 4) in Chromium
(Playwright), against tests/console_stand.ts (a fake Supabase Auth and the REAL console-admin router and modules; made-up
firms in place of migration 264's ttfv_firms). The built console (CONSOLE_DIST, else built into $TMPDIR) is served with
console/_headers' own headers, the CSP included (only upgrade-insecure-requests left out: plain http here).
  1. Owner: the menu has it; the three headline figures; each step's median, firms reaching it, stopped here (row 5 —);
     firms stuck right now with the step, how long and the last message, in plain words (no computer or login names)
  2. 90 days: the older firm counted too
  3. Billing, Support and Viewer: no menu entry; the address says not for your role
  4. phone (390 px): no sideways scroll; the screenshot (deviceScaleFactor 2) to SHOT (default $TMPDIR/ttfv-dashboard.png)
  5. no page error and no CSP or Trusted Types violation"""
import os, sys, time, socket, subprocess, threading, functools, http.server
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, ".."))
from playwright.sync_api import sync_playwright
SUPA = "https://qbocskaiewaxqcvaunzc.supabase.co"
PAGE_PORT, STAND_PORT = int(os.environ.get("STAB_PORT", 8386)), int(os.environ.get("STAB_PORT", 8386)) + 1
ORIGIN = "http://localhost:%d" % PAGE_PORT
SHOT = os.environ.get("SHOT") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "ttfv-dashboard.png")
DENO = os.environ.get("DENO") or subprocess.run(["sh", "-c", "command -v deno"], capture_output=True, text=True).stdout.strip()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w); sys.stdout.flush()
    if not c: fails.append(w)

dist = os.environ.get("CONSOLE_DIST") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "console-ttfv-dist")
if not os.environ.get("CONSOLE_DIST"):
    r = subprocess.run(["npx", "vite", "build"], cwd=os.path.join(ROOT, "console"), env=dict(os.environ, CONSOLE_OUT=dist), capture_output=True, text=True)
    if r.returncode: print(r.stdout[-2000:], r.stderr[-2000:]); sys.exit(1)
HDRS, rule = {}, None
for line in open(os.path.join(ROOT, "console", "_headers")):
    if line.startswith("/"): rule = line.strip()
    elif rule == "/*" and line.startswith("  ") and ":" in line and not line.strip().startswith("!"):
        k, v = line.strip().split(":", 1); HDRS[k.strip()] = v.strip()
HDRS["Content-Security-Policy"] = HDRS["Content-Security-Policy"].replace("; upgrade-insecure-requests", "")
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        for k, v in HDRS.items(): self.send_header(k, v)
        super().end_headers()
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PAGE_PORT), functools.partial(H, directory=dist))
threading.Thread(target=srv.serve_forever, daemon=True).start()
stand = subprocess.Popen([DENO, "run", "--allow-net", "--no-lock", os.path.join(HERE, "console_stand.ts"), str(STAND_PORT), ORIGIN], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for _ in range(600):
    try: socket.create_connection(("127.0.0.1", STAND_PORT), 0.2).close(); break
    except OSError: time.sleep(0.1)
errors, csp = [], []
def forward(route):
    rq = route.request
    try: route.fulfill(response=route.fetch(url="http://127.0.0.1:%d%s" % (STAND_PORT, rq.url[len(SUPA):]), headers=rq.all_headers()))
    except Exception as e:
        if "has been closed" in str(e): return
        route.abort(); errors.append("forward: " + str(e))
def new_page(br, **kw):
    ctx = br.new_context(**kw)
    pg = ctx.new_page()
    pg.route(SUPA + "/**", forward)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: (csp.append(m.text) if "Content Security Policy" in m.text or "Trusted Type" in m.text else None))
    pg.add_init_script("document.addEventListener('securitypolicyviolation', e => console.error('Content Security Policy violation: ' + e.violatedDirective + ' ' + e.blockedURI))")
    return ctx, pg
PW = {"owner": "Owner-pass-123", "billing": "Billing-pass-123", "support": "Support-pass-123", "viewer": "Viewer-pass-123"}
def sign_in(pg, who):
    pg.goto(ORIGIN + "/")
    pg.fill("input[type=email]", who + "@fincom.live"); pg.fill("input[type=password]", PW[who]); pg.click("button:has-text('Continue')")
    pg.wait_for_selector("input[autocomplete=one-time-code]")
    pg.fill("input[autocomplete=one-time-code]", "123456"); pg.click("button:has-text('Sign in')")
    pg.wait_for_selector("[data-testid=tiles]")
cells = lambda pg: pg.eval_on_selector_all("[data-testid=ttfv-steps] tbody tr", "rs => rs.map(r => [...r.cells].map(c => c.innerText.trim()))")
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx, pg = new_page(br, viewport={"width": 1280, "height": 900})
        sign_in(pg, "owner")
        ok(pg.locator("nav a:has-text('Time to first value')").count() == 1, "1. Owner: the menu has Time to first value")
        pg.goto(ORIGIN + "/#/ttfv"); pg.wait_for_selector("[data-testid=ttfv-steps]")
        tile = lambda t: pg.inner_text("[data-testid=%s]" % t)
        # made-up firms (console_stand.ts ttfvFirms): to first value 9, 15, 12, 11 minutes -> median 11:30
        ok("11:30" in tile("ttfv-median") and "Target 10:00" in tile("ttfv-median"), "   median time to first value 11:30, target 10:00 (%r)" % tile("ttfv-median"))
        ok("44%" in tile("ttfv-share") and "4 of 9 firms" in tile("ttfv-share"), "   4 of 9 firms reached the health check (%r)" % tile("ttfv-share"))
        ok("Bridge installed and Tally answering" in tile("ttfv-slowest"), "   slowest step (%r)" % tile("ttfv-slowest"))
        c = cells(pg)
        ok([r[0] for r in c] == ["1 · Sign up and firm set up", "2 · Bridge installed and Tally answering", "3 · Company linked", "4 · Last 7 days read", "5 · Health check opened"], "   the five steps (%s)" % c)
        ok(c[0][1:] == ["1:00", "9 of 9", "3"] and c[1][1:] == ["5:30", "6 of 9", "0"] and c[2][1:] == ["2:00", "6 of 9", "2"] and c[3][1:] == ["2:30", "4 of 9", "0"] and c[4][3] == "—",
           "   median time, firms reaching it, stopped here; row 5 — (%s)" % c)
        st = pg.inner_text("[data-testid=ttfv-stuck]")
        ok("Verma & Verma" in st and "Bridge not installed yet" in st and "Desai Partners" in st and "Bridge installed, Tally not answering" in st
           and "The pairing code was wrong" in st and "Nair Accounting" in st and "Company linked, last 7 days not read yet" in st and "for 3 hours" in st,
           "   firms stuck right now: the step, how long, the last message")
        ok("Joshi Associates" not in st and "Rao Bansal" not in st and "Mehta" not in st, "   moving now (8 minutes) and quiet for 2 weeks: not stuck")
        body = pg.inner_text("main") if pg.locator("main").count() else pg.inner_text("body")
        ok(not any(w in body for w in ("OFFICE", "PC1", "LAPTOP", "Windows user")), "   no computer or login names")
        pg.click("button.seg-b:has-text('90 days')"); pg.wait_for_selector("[data-testid=ttfv-share]:has-text('of 10 firms')")
        ok("5 of 10 firms" in tile("ttfv-share") and "last 90 days" in pg.inner_text(".page-head"), "2. 90 days: the older firm counted too (%r)" % tile("ttfv-share"))
        for who in ("billing", "support", "viewer"):
            c2, p2 = new_page(br, viewport={"width": 1280, "height": 900})
            sign_in(p2, who)
            menu = p2.locator("nav a:has-text('Time to first value')").count()
            p2.goto(ORIGIN + "/#/ttfv"); p2.wait_for_selector("h1:has-text('Not for your role')")
            ok(menu == 0, "3. %s: no menu entry, the address says not for your role" % who)
            c2.close()
        c3, p3 = new_page(br, viewport={"width": 390, "height": 844}, device_scale_factor=2)
        sign_in(p3, "owner"); p3.goto(ORIGIN + "/#/ttfv"); p3.wait_for_selector("[data-testid=ttfv-steps]")
        ok(p3.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "4. phone (390 px): no sideways scroll")
        c3.close()
        c4, p4 = new_page(br, viewport={"width": 1280, "height": 900}, device_scale_factor=2)
        sign_in(p4, "owner"); p4.goto(ORIGIN + "/#/ttfv"); p4.wait_for_selector("[data-testid=ttfv-steps]"); p4.wait_for_timeout(300)
        p4.screenshot(path=SHOT, full_page=True); ok(os.path.getsize(SHOT) > 10000, "   the screenshot: " + SHOT)
        c4.close(); br.close()
    ok(not errors, "5. no page error (%s)" % errors[:3]); ok(not csp, "   no CSP / Trusted Types violation (%s)" % csp[:3])
finally:
    stand.terminate(); srv.shutdown()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
