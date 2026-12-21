"""python3 run_console_nocode_ui.py - migration 267's switch OFF (the owner, 21-Dec-2026: "Dont use totp as of now, just by
passord it ahould open"), in Chromium (Playwright), against tests/console_stand.ts started with CONSOLE_REQUIRE_CODE=off
(the REAL console-admin router and modules). Same harness as run_console_ui.py.
  1. password only: the owner (who has an authenticator) reaches the Dashboard with no code asked; a login with no
     authenticator is not enrolled (no QR) and its factors are untouched; a login that is not a console admin: refused
  2. the owner sees the banner; Support does not; Support has no Settings
  3. Settings > Sign-in: "Turn the authenticator code back on" (reason, change history with the "[aal1] " user agent);
     the tab reloads and asks for the code; after the code: the Dashboard, no banner, no Sign-in card"""
import os, sys, json, time, socket, subprocess, threading, functools, http.server
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, ".."))
from playwright.sync_api import sync_playwright
SUPA = "https://qbocskaiewaxqcvaunzc.supabase.co"
PAGE_PORT, STAND_PORT = int(os.environ.get("CONSOLE_PAGE_PORT", 8191)), int(os.environ.get("CONSOLE_STAND_PORT", 8192))
ORIGIN = "http://localhost:%d" % PAGE_PORT
DENO = os.environ.get("DENO") or subprocess.run(["sh", "-c", "command -v deno"], capture_output=True, text=True).stdout.strip()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w); sys.stdout.flush()
    if not c: fails.append(w)

dist = os.environ.get("CONSOLE_DIST") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "console-dist")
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
stand = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env=CONSOLE_REQUIRE_CODE", "--no-lock", os.path.join(HERE, "console_stand.ts"), str(STAND_PORT), ORIGIN],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=dict(os.environ, CONSOLE_REQUIRE_CODE="off"))
for _ in range(600):
    try: socket.create_connection(("127.0.0.1", STAND_PORT), 0.2).close(); break
    except OSError: time.sleep(0.1)
def stand_get(path):
    import urllib.request
    return json.loads(urllib.request.urlopen("http://127.0.0.1:%d/%s" % (STAND_PORT, path)).read())

errors, seen = [], []
def forward(route):
    rq = route.request
    if "/auth/v1/factors" in rq.url: seen.append(rq.method + " " + rq.url[len(SUPA):])
    try: route.fulfill(response=route.fetch(url="http://127.0.0.1:%d%s" % (STAND_PORT, rq.url[len(SUPA):]), headers=rq.all_headers()))
    except Exception as e: route.abort(); errors.append("forward: " + str(e))
def new_page(br):
    ctx = br.new_context(viewport={"width": 1360, "height": 900})
    pg = ctx.new_page()
    pg.route(SUPA + "/**", forward)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, pg
def password(pg, email, pw):
    pg.goto(ORIGIN + "/"); pg.fill("input[type=email]", email); pg.fill("input[type=password]", pw); pg.click("button:has-text('Continue')")
BANNER = "Sign-in without authenticator code is on (owner's choice). Turn it back on in Settings."

try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        print("== 1. password only")
        ctx, pg = new_page(br)
        password(pg, "owner@fincom.live", "Owner-pass-123")
        pg.wait_for_selector("[data-testid=tiles]")
        ok(pg.query_selector("input[autocomplete=one-time-code]") is None and not seen, "the owner (has an authenticator): Dashboard after the password, no code asked (%s)" % seen)
        ok(pg.inner_text("[data-testid=nocode-banner]").strip() == BANNER, "the owner sees the banner")
        pg.reload(); pg.wait_for_selector("[data-testid=tiles]")
        ok(pg.query_selector("[data-testid=nocode-banner]") is not None, "a reload keeps the tab signed in (aal1), banner still there")
        owner = (ctx, pg)
        ctx2, pg2 = new_page(br)
        password(pg2, "new@fincom.live", "Newbie-pass-123")
        pg2.wait_for_selector("[data-testid=tiles]")
        ok(pg2.query_selector("img.qr") is None and not seen, "a login with no authenticator: no enrolment, no QR, straight in")
        ctx2.close()
        ctx2, pg2 = new_page(br)
        password(pg2, "stranger@fincom.live", "Stranger-pass-123")
        pg2.wait_for_selector("text=This login is not a console admin.")
        ok(pg2.query_selector("[data-testid=tiles]") is None, "not a console admin: still refused")
        ctx2.close()
        print("== 2. Support")
        ctx2, pg2 = new_page(br)
        password(pg2, "support@fincom.live", "Support-pass-123")
        pg2.wait_for_selector("[data-testid=tiles]")
        ok(pg2.query_selector("[data-testid=nocode-banner]") is None and pg2.query_selector("[data-nav=settings]") is None, "Support: no banner, no Settings")
        ctx2.close()
        print("== 3. back on")
        ctx, pg = owner
        pg.click("[data-testid=nocode-banner] a"); pg.wait_for_selector("[data-testid=signin-settings]")
        pg.click("[data-action='settings.signin_code_on']")
        pg.fill("textarea[name=reason]", "Authenticator set up on my phone")
        pg.click("[data-testid=reason-confirm]")
        pg.wait_for_selector("input[autocomplete=one-time-code]")
        ok("6-digit code" in pg.inner_text("body"), "after turning it on: the tab reloads and asks for the code")
        row = [r for r in stand_get("__audit") if r["action"] == "settings.signin_code_on"]
        ok(len(row) == 1 and row[0]["reason"] == "Authenticator set up on my phone" and str(row[0]["user_agent"]).startswith("[aal1] ")
           and row[0]["after"] == {"require_code": True}, "in the change history, with the reason and \"[aal1] \" (%s)" % row)
        ok(all(str(r.get("user_agent") or "").startswith("[aal1] ") for r in stand_get("__audit") if r.get("user_agent") is not None), "every change-history row of these aal1 sessions says aal1")
        pg.fill("input[autocomplete=one-time-code]", "123456"); pg.click("button:has-text('Sign in')")
        pg.wait_for_selector("[data-testid=billing-settings]")   # the reload kept #/settings
        ok(pg.query_selector("[data-testid=nocode-banner]") is None, "after the code: back in, no banner")
        ok(pg.query_selector("[data-testid=signin-settings]") is None, "Settings: no Sign-in card (turning it off is not offered)")
        pg.click("[data-nav=dashboard]"); pg.wait_for_selector("[data-testid=tiles]")
        ok(pg.query_selector("[data-testid=nocode-banner]") is None, "Dashboard, no banner")
        ctx.close()
        ctx2, pg2 = new_page(br)
        password(pg2, "support@fincom.live", "Support-pass-123")
        pg2.wait_for_selector("input[autocomplete=one-time-code]")
        ok(True, "a new sign-in now asks for the code")
        ctx2.close()
        ok(not errors, "no page error (%s)" % errors[:3])
        br.close()
finally:
    stand.terminate(); srv.shutdown()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
