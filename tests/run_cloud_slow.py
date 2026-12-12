"""python3 tests/run_cloud_slow.py - FinCom's cloud slow, down or busy (staging, 11-Dec-2026: the database stopped answering
for about 3 hours, then for about 5 minutes Supabase answered 429, 401, 500, 503 and 522). Pages said "Could not bring in
the cloud copy. Something went wrong on this page", the Payroll page stayed on "Saving the matching to FinCom's cloud…",
and an opening during the outage ended on "FinCom did not open".
FinCom's cloud is stood in for by this test's own answers (Playwright route interception of the Supabase address); made-up
firm, login and data only. Checks:
  1. the cloud down when FinCom opens (no connection; then no answer at all): FinCom still opens from this computer's copy,
     no "FinCom did not open"; the one quiet banner says it works offline, and goes once the cloud answers again
  2. the cloud down while working: a read fails in plain words ("FinCom's cloud isn't answering"), never "Something went
     wrong on this page" (not even for a program error seen during the outage); the banner shows, and clears on the
     next answer
  3. 429 then OK: the read is tried again by itself and succeeds
  4. 503, 522, 503 then OK: tried again by itself, succeeds; the banner showed meanwhile and is gone after
  5. 401 then a token refresh (the refresh itself first answered 429): the refresh is tried again by itself, the read
     succeeds; five reads at once with the token endpoint busy: a few refreshes, not a storm
  6. a write that is not safe to repeat (a posting's queue call) answered 503: sent once only, never again by itself; said
     in plain words
  7. the Payroll page's wait for the cloud (coToCloud) with the cloud not answering: ends within about 30 s with a clear
     message
  8. no page errors
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_cloud_slow.py"""
import os, re, json, time, glob, threading, functools, http.server
from urllib.parse import urlparse, parse_qs
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("CLOUD_SLOW_PORT") or 0)      # 0: any free port
class Pages(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Pages, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % srv.server_address[1]

fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# ---------- the made-up cloud ----------
# mode: "ok" answers; "down" no connection; "hang" never answers. script: answers given first, each once, to the first
# request whose path matches ([regex, status, body, headers])
SC = {"mode": "ok", "access": "A1", "refresh": "R1", "n": 1, "script": [], "log": [], "token429_until": 0}
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type, prefer, x-upsert, x-client-info, accept, range, content-encoding",
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "Access-Control-Expose-Headers": "content-range, retry-after"}
def out(route, status, body=None, headers=None):
    h = dict(CORS); h["Content-Type"] = "application/json"; h.update(headers or {})
    route.fulfill(status=status, headers=h, body="" if body is None else (body if isinstance(body, str) else json.dumps(body)))
def cloud(route):
    rq = route.request; u = urlparse(rq.url); p = u.path; q = parse_qs(u.query)
    if rq.method == "OPTIONS": return out(route, 204)
    SC["log"].append((rq.method, p + ("?" + u.query if u.query else ""), time.time()))
    if SC["mode"] == "down": return route.abort("internetdisconnected")
    if SC["mode"] == "hang": return None          # never answered
    for i, (rx, st, body, hd) in enumerate(SC["script"]):
        if re.search(rx, p + "?" + u.query):
            SC["script"].pop(i); return out(route, st, body, hd)
    if p == "/auth/v1/token":
        b = {}
        try: b = json.loads(rq.post_data or "{}")
        except Exception: pass
        if q.get("grant_type") == ["refresh_token"]:
            if time.time() < SC["token429_until"]: return out(route, 429, {"code": 429, "error_code": "over_request_rate_limit", "msg": "Request rate limit reached"}, {"Retry-After": "1"})
            if b.get("refresh_token") != SC["refresh"]: return out(route, 400, {"error": "invalid_grant", "error_code": "refresh_token_not_found", "error_description": "Invalid Refresh Token"})
            SC["n"] += 1; SC["access"] = "A%d" % SC["n"]; SC["refresh"] = "R%d" % SC["n"]
            return out(route, 200, {"access_token": SC["access"], "refresh_token": SC["refresh"], "expires_in": 3600, "user": {"id": "u1", "email": "owner@zz-firm.in"}})
        return out(route, 400, {"msg": "not here"})
    if p == "/auth/v1/user": return out(route, 200, {"id": "u1", "email": "owner@zz-firm.in", "factors": []})
    if p.startswith("/auth/v1/"): return out(route, 200, {})
    if p == "/functions/v1/zz_fn": return out(route, 200, {"ok": True})
    if p.startswith("/functions/v1/"): return out(route, 404, {"msg": "no such function"})
    if p.startswith("/rest/v1/"):
        if (rq.headers.get("authorization") or "").replace("Bearer ", "") != SC["access"]: return out(route, 401, {"code": "PGRST301", "message": "JWT expired"})
        if p == "/rest/v1/members": return out(route, 200, [{"user_id": "u1", "firm_id": "F1", "name": "Owner", "email": "owner@zz-firm.in", "role": "owner", "active": True}])
        if p == "/rest/v1/rpc/mfa_status": return out(route, 200, {"required": False, "enrolled": False, "admin": False, "aal": "aal1", "ok": True})
        if p == "/rest/v1/rpc/my_account": return out(route, 200, {"me": {"role": "owner", "email": "owner@zz-firm.in", "name": "Owner"}, "firm": {"balance": 100, "name": "ZZ Made-up Associates"}, "people": [], "modules": [], "usage": []})
        if p == "/rest/v1/zz_list": return out(route, 200, [{"id": "zz1"}, {"id": "zz2"}])
        if p.startswith("/rest/v1/rpc/"): return out(route, 200, {})
        return out(route, 200, [])
    return out(route, 404, {"message": "not here"})
CLOUD_RX = re.compile(r"^https://[a-z0-9]+\.supabase\.co/")
def calls(rx, since=0): return [x for x in SC["log"] if re.search(rx, x[1]) and x[2] >= since]

SESS = """(() => { const k = 'tdsdesk-test:cloudsess'; try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({access_token: 'A1', refresh_token: 'R1', at: Date.now(), expires_in: 3600, email: 'owner@zz-firm.in', user_id: 'u1'}));
  localStorage.setItem('tdsdesk-test:cloud', JSON.stringify({email: 'owner@zz-firm.in', auto: false})); } catch (e) {} })()"""
# every text the banner showed, kept by the page
WATCH = """() => { if (window.__bn) return; window.__bn = []; const look = () => { const b = document.querySelector('[data-cloud-banner]'); const t = b && !b.hidden && b.getClientRects().length ? b.textContent : '';
  if (t && window.__bn[window.__bn.length - 1] !== t) window.__bn.push(t); }; setInterval(look, 100); }"""
def banner(pg):
    return pg.evaluate("() => { const b = document.querySelector('[data-cloud-banner]'); return b && !b.hidden && b.getClientRects().length ? b.textContent : ''; }")
def wait_banner(pg, gone, ms):
    t0 = time.time()
    while time.time() - t0 < ms / 1000:
        if bool(banner(pg)) != gone: return True
        pg.wait_for_timeout(250)
    return False
def opened(pg):
    return pg.evaluate("""() => ({firm: typeof S === 'object' && !!S.firm, frame: document.querySelectorAll('[data-boot-part]').length, stuck: document.querySelectorAll('[data-boot-stuck]').length,
      notOpen: /FinCom did not open/.test(document.body.innerText), app: !!document.querySelector('#app .react-host, #react-root > *')})""")
def api(pg, path, opts=None):
    return pg.evaluate("""async ([p, o]) => { const t0 = Date.now(); try { const r = await Cloud.api(p, o || undefined); return {ok: true, r, ms: Date.now() - t0}; }
      catch (e) { return {ok: false, msg: String((e && e.message) || e), name: e && e.name, ms: Date.now() - t0, said: (typeof plainMessage === 'function' && plainMessage('Could not bring in the cloud copy: ' + ((e && e.message) || e)) || {}).text || ('Could not bring in the cloud copy: ' + ((e && e.message) || e))}; } }""", [path, opts])

with sync_playwright() as p:
    br = p.chromium.launch()
    def context():
        c = br.new_context(viewport={"width": 1400, "height": 900}); c.add_init_script(SESS); c.route(CLOUD_RX, cloud); return c
    def page(c):
        pg = c.new_page(); pg.on("pageerror", lambda e: errors.append(str(e))); return pg

    # 1. the cloud down when FinCom opens
    for mode, what in (("down", "no connection to the cloud"), ("hang", "the cloud not answering at all")):
        SC["mode"] = mode; ctx = context(); pg = page(ctx); t0 = time.time()
        pg.goto(URL, wait_until="commit"); pg.wait_for_timeout(2000); pg.evaluate(WATCH)
        pg.wait_for_timeout(max(0, int(26000 - (time.time() - t0) * 1000)))
        o = opened(pg)
        ok(o["firm"] and o["app"] and not o["frame"] and not o["stuck"] and not o["notOpen"], "1. %s at opening: FinCom opened from this computer's copy, no 'FinCom did not open' (%s)" % (what, o))
        b = banner(pg)
        ok("Working offline" in b and "kept on this computer" in b, "   the quiet banner says so: %r" % b)
        SC["mode"] = "ok"
        ok(wait_banner(pg, True, 45000), "   the cloud answers again: the banner goes by itself (%r)" % banner(pg))
        ctx.unroute_all(behavior="ignoreErrors"); ctx.close()

    SC["mode"] = "ok"; ctx = context(); pg = page(ctx)
    pg.goto(URL); pg.wait_for_timeout(4000); pg.evaluate(WATCH)
    pg.wait_for_function("() => typeof Cloud === 'object' && Cloud.st && Cloud.st.firm === 'F1'", timeout=20000)
    # 2. the cloud down while working
    SC["mode"] = "down"
    r = api(pg, "zz_list?select=id")
    ok(not r["ok"] and "isn’t answering" in r["msg"] and "Something went wrong" not in r["said"], "2. a read with the cloud down fails in plain words: %r (said: %r)" % (r.get("msg"), r.get("said")))
    ok(wait_banner(pg, False, 5000) and "Working offline" in banner(pg), "   the banner shows: %r" % banner(pg))
    # the browser's own network failure, said anywhere: the cloud's words, never "Something went wrong"
    pg.evaluate("() => toast('Could not bring in the cloud copy: Failed to fetch')"); pg.wait_for_timeout(300)
    t = pg.inner_text("#toast")
    ok("Something went wrong" not in t and "FinCom’s cloud" in t, "   a 'Failed to fetch' is said as the cloud's: %r" % t[:160])
    # (review) a program error is never re-worded as the cloud's, outage or not
    pg.evaluate("() => toast(\"Could not bring in the cloud copy: Cannot read properties of undefined (reading 'length')\")"); pg.wait_for_timeout(300)
    t = pg.inner_text("#toast")
    ok("FinCom’s cloud" not in t, "   a program error during the outage keeps its own words: %r" % t[:100])
    pg.evaluate("() => toastHide()")
    SC["mode"] = "ok"
    r = api(pg, "zz_list?select=id")
    ok(r["ok"] and wait_banner(pg, True, 3000), "   the cloud back: the read works and the banner is gone (%s, %r)" % (r.get("ok"), banner(pg)))

    # 3. 429 then OK
    t0 = time.time(); SC["script"] = [[r"^/rest/v1/zz_list", 429, {"message": "Too many requests"}, {"Retry-After": "1"}]]
    r = api(pg, "zz_list?select=id")
    ok(r["ok"] and r["r"] == [{"id": "zz1"}, {"id": "zz2"}] and len(calls(r"^/rest/v1/zz_list", t0)) == 2, "3. 429 then OK: tried again by itself and succeeded (%s, %d requests, %d ms)" % (r.get("ok"), len(calls(r"^/rest/v1/zz_list", t0)), r["ms"]))

    # 4. 503, 522, 503 then OK
    pg.evaluate("() => { window.__bn = []; }")
    t0 = time.time(); SC["script"] = [[r"^/rest/v1/zz_list", 503, {"code": "PGRST002", "message": "Could not query the database for the schema cache. Retrying."}, {}],
                                      [r"^/rest/v1/zz_list", 522, "<html>error code: 522</html>", {"Content-Type": "text/html"}],
                                      [r"^/rest/v1/zz_list", 503, "", {}]]
    r = api(pg, "zz_list?select=id"); seen = pg.evaluate("() => window.__bn.slice()")
    ok(r["ok"] and len(calls(r"^/rest/v1/zz_list", t0)) == 4, "4. 503, 522, 503 then OK: tried again by itself and succeeded (%s, %d requests, %d ms)" % (r.get("ok"), len(calls(r"^/rest/v1/zz_list", t0)), r["ms"]))
    ok(any("FinCom’s cloud" in x for x in seen) and wait_banner(pg, True, 2000), "   the banner showed meanwhile (%r) and is gone after" % seen[:2])
    # the same, never OK: plain words, not "Cloud error 522"
    SC["script"] = [[r"^/rest/v1/zz_list", 522, "<html>error code: 522</html>", {"Content-Type": "text/html"}] for _ in range(8)]
    r = api(pg, "zz_list?select=id"); SC["script"] = []
    ok(not r["ok"] and "FinCom’s cloud" in r["msg"] and "522" not in r["said"] and "Something went wrong" not in r["said"], "   522 every time: said plainly: %r" % r.get("said"))
    api(pg, "zz_list?select=id")

    # 5. 401 then a token refresh (the refresh first answered 429)
    t0 = time.time(); SC["n"] += 1; SC["access"] = "A%d" % SC["n"]      # the token the page holds no longer works
    SC["script"] = [[r"^/auth/v1/token\?grant_type=refresh_token", 429, {"code": 429, "error_code": "over_request_rate_limit", "msg": "Request rate limit reached"}, {"Retry-After": "1"}]]
    r = api(pg, "zz_list?select=id")
    tok = pg.evaluate("() => Cloud.sess().access_token")
    ok(r["ok"] and tok == SC["access"] and len(calls(r"^/auth/v1/token", t0)) == 2, "5. 401, the refresh busy (429) then OK: refreshed by itself, the read succeeded (%s, %d refreshes asked)" % (r.get("ok"), len(calls(r"^/auth/v1/token", t0))))
    t0 = time.time(); SC["n"] += 1; SC["access"] = "A%d" % SC["n"]; SC["token429_until"] = time.time() + 4
    rs = pg.evaluate("""async () => { const p = []; for (let i = 0; i < 5; i++) p.push(Cloud.api('zz_list?select=id').then(() => 'ok', (e) => String(e.message || e)));
      return Promise.all(p); }""")
    n = len(calls(r"^/auth/v1/token", t0))
    ok(all(x == "ok" for x in rs) and n <= 5, "   five reads with the token endpoint busy for 4 s: all succeeded, %d refreshes asked (no storm): %s" % (n, rs))

    # 6. a write that is not safe to repeat
    t0 = time.time(); SC["script"] = [[r"^/rest/v1/rpc/tally_post_enqueue", 503, "", {}], [r"^/rest/v1/rpc/tally_post_enqueue", 503, "", {}]]
    r = api(pg, "rpc/tally_post_enqueue", {"method": "POST", "body": {"p_zz": 1}}); SC["script"] = []
    ok(not r["ok"] and len(calls(r"^/rest/v1/rpc/tally_post_enqueue", t0)) == 1 and "FinCom’s cloud" in r["msg"] and "Something went wrong" not in r["said"],
       "6. a posting's queue call answered 503: sent once only (%d), said plainly: %r" % (len(calls(r"^/rest/v1/rpc/tally_post_enqueue", t0)), r.get("msg")))
    pg.wait_for_timeout(300); api(pg, "zz_list?select=id")
    # (review) never sent again: a merge upsert of records, a DELETE with a condition, a rpc that resumes; a DELETE by key is
    def once(path, opts, rx, want):
        t0 = time.time(); SC["script"] = [[rx, 503, "", {}], [rx, 503, "", {}]]
        r = api(pg, path, opts); SC["script"] = []; n = len(calls(rx, t0)); pg.wait_for_timeout(200); api(pg, "zz_list?select=id")
        ok(n == want, "6. %s %s answered 503: sent %d time(s) (%d expected)" % ((opts or {}).get("method", "GET"), path.split("?")[0], n, want))
    once("records?on_conflict=firm_id,kind,id", {"method": "POST", "headers": {"Prefer": "resolution=merge-duplicates,return=minimal"}, "body": [{"id": "zz"}]}, r"^/rest/v1/records", 1)
    once("zz_rows?id=eq.zz1&updated_at=eq.2026-12-11T10:00:00Z", {"method": "DELETE"}, r"^/rest/v1/zz_rows", 1)
    once("rpc/tally_read_resume", {"method": "POST", "body": {}}, r"^/rest/v1/rpc/tally_read_resume", 1)
    once("zz_rows?id=eq.zz1", {"method": "DELETE"}, r"^/rest/v1/zz_rows", 3)
    # a 500 with the database's own error: an answer (its words), sent once, no banner
    t0 = time.time(); SC["script"] = [[r"^/rest/v1/zz_list", 500, {"code": "P0001", "message": "zz made-up refusal"}, {}]]
    r = api(pg, "zz_list?select=id"); b = banner(pg)
    ok(not r["ok"] and r["msg"] == "zz made-up refusal" and len(calls(r"^/rest/v1/zz_list", t0)) == 1 and not b, "6. a 500 with a database error: its own words, sent once, no banner (%r, %r)" % (r.get("msg"), b))
    # an edge function's own 429 (its JSON): left as it is, not tried again, no busy banner; a gateway's 522 page: the cloud's words
    t0 = time.time(); SC["script"] = [[r"^/functions/v1/zz_fn", 429, {"ok": False, "kind": "rate", "error": "zz made-up limit", "retry_after": 30}, {}]]
    r = pg.evaluate("() => Cloud.fn('zz_fn', {}).then(() => 'ok', (e) => e.message + '|' + e.kind)"); b = banner(pg)
    ok(r == "zz made-up limit|rate" and len(calls(r"^/functions/v1/zz_fn", t0)) == 1 and not b, "6. a function's own 429: its words and kind, sent once, no banner (%r, %r)" % (r, b))
    SC["script"] = [[r"^/functions/v1/zz_fn", 522, "<html>error code: 522</html>", {"Content-Type": "text/html"}]]
    r = pg.evaluate("() => Cloud.fn('zz_fn', {}).then(() => 'ok', (e) => e.message)"); SC["script"] = []
    ok("FinCom’s cloud" in r, "   a gateway's 522 page for a function: the cloud's words (%r)" % r)
    api(pg, "zz_list?select=id")
    # the token's refresh: re-sent only within 8 s of its first send; a re-send met by "already used" never signs out
    t0 = time.time(); SC["script"] = [[r"^/auth/v1/token\?grant_type=refresh_token", 503, "", {}] for _ in range(8)]
    r = pg.evaluate("() => Cloud.refreshToken().then(() => 'ok', (e) => String(e.message || e))"); SC["script"] = []
    sends = calls(r"^/auth/v1/token", t0); span = (sends[-1][2] - sends[0][2]) if sends else 99
    ok(r != "ok" and 1 < len(sends) <= 5 and span <= 8.5 and pg.evaluate("Cloud.on()"), "5. a refresh answered 503 each time: %d sends within %.1f s (at most 8), still signed in (%r)" % (len(sends), span, r[:80]))
    t0 = time.time(); SC["script"] = [[r"^/auth/v1/token\?grant_type=refresh_token", 503, "", {}],
                                      [r"^/auth/v1/token\?grant_type=refresh_token", 400, {"code": 400, "error_code": "refresh_token_already_used", "msg": "Invalid Refresh Token: Already Used"}, {}]]
    r = pg.evaluate("() => Cloud.refreshToken().then(() => 'ok', (e) => String(e.message || e))"); SC["script"] = []; pg.wait_for_timeout(800)
    ok(len(calls(r"^/auth/v1/token", t0)) == 2 and pg.evaluate("Cloud.on()") and pg.locator('[data-act="cloudSignIn"]').count() == 0, "5. a re-sent refresh met by 'already used': not signed out (%r)" % r[:80])
    api(pg, "zz_list?select=id")

    # 7. Payroll's wait for the cloud, the cloud not answering
    chunk = [os.path.basename(f) for f in glob.glob(os.path.join(SITE, "assets", "Payroll-*.js"))]
    pg.evaluate("(f) => import('./assets/' + f).catch(() => null)", chunk[0] if chunk else "none.js"); pg.wait_for_timeout(500)
    SC["mode"] = "hang"
    r = pg.evaluate("""async () => { const P = window.FinComPayroll; if (!P || !P.coToCloud) return {none: true}; const t0 = Date.now();
      const co = {id: 'zzc1', name: 'ZZ Made-up Traders', payrollLines: {}}; const r = await P.coToCloud(co, '202611'); return {r, ms: Date.now() - t0}; }""")
    SC["mode"] = "ok"
    ok(not r.get("none") and not r["r"]["ok"] and r["ms"] <= 35000 and "FinCom’s cloud" in r["r"]["why"], "7. Payroll's wait for the cloud ends within 35 s with a clear message (%s)" % r)
    # the cloud answering, with other settings than the ones here: its own words, not "isn't answering"
    r = pg.evaluate("""async () => { const co = {id: 'zzc2', name: 'ZZ Other Traders', payrollLines: {}}; return await window.FinComPayroll.coToCloud(co, '202611', 6000); }""")
    ok(not r["ok"] and "isn’t answering" not in r["why"], "7. the cloud answering with other settings: not said as the cloud down (%r)" % r["why"][:90])
    pg.wait_for_timeout(500)
    ok("Something went wrong" not in pg.inner_text("body"), "   nothing on the page says 'Something went wrong'")
    ctx.unroute_all(behavior="ignoreErrors"); ctx.close()
    br.close()
srv.shutdown()
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "8. no page errors %s" % errs[:3])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
