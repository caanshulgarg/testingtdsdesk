"""python3 tests/run_subusers_ui.py - sub-users, the app's screens (PLAN §6.4; branch next-subusers-app), made-up firm and
data only, on a phone (390x844) and a desktop (1366x900), with the console flag "subusers" on (flags_for_me answers it):
  Admin (Anand)
    1. People: each person with their role (Admin / Sub-user / look only / Invited · waiting / Switched off), their
       clients' count and last sign-in; Clients › opens a person
    2. Add person: name, email, Admin or Sub-user, Can change work (off = look only), clients picked with a search; the
       admin function gets invite_person with role readonly and the client_ids picked
    3. Give clients: N of M given, search, Give all / Remove all (on the list shown), the filters, Undo, Save: the admin
       function gets set_clients with exactly the clients added and taken
    4. a client's People (Client setup › People): the Admins and the people given it; Remove and Give to a person send
       set_clients for that one client; recent work by person
  Sub-user (Priya)
    5. Clients and Today say "your N clients"; billing (Plan and credit), backups and Tally computers / bridge set-up are
       not shown (an Admin sees them)
    6. a link to a client not theirs: the no-access page, with no client name or id; Ask calls rpc/access_ask (the table
       has no insert grant)
    7. at sign-in / on return, this device's copy (IndexedDB) of a client not in my_clients() is cleared, the others kept;
       a 42501 not_your_client clears that client's copy and says access was taken away, and that what they sent and was
       not yet in Tally is held for an Admin; a held posting's words on Post are "Held for an Admin"
  Admin (Anand), the rest of the design
    9. held postings (D3, migration 289's access_held_at): on the Tally page and in the bell, whose and which client, with
       Send (rpc/tally_post_access_send) and Cancel (rpc/tally_post_cancel); no Clear in the bell (never silent)
   10. access asks in the bell (only open ones: answered_at=is.null): Give (set_clients for that one client; the cloud
       answers the ask) and Dismiss (rpc/access_ask_dismiss {p_ask}, migration 290: gone for every Admin); a cloud
       without 290 (PGRST202) hides it on this device as before; a refusal (42501) keeps it and says so
   11. the warning before Remove (a client's People, and Save in Give clients when a client is taken): "<name> last worked
       4 min ago · 2 postings waiting — these will wait for you." (activity, tally_post_jobs), then Remove sends set_clients
  8. no page errors
With the flag off (flags_for_me: {}), the Admin's People is the old one and nothing of the above shows.
The cloud is this test's own answers (Playwright route interception). Screenshots (deviceScaleFactor 2) to SUBUSERS_SHOTS
(default tests/out/subusers). Run on the React build: TDSDESK_SITE=../app/dist-test python3 tests/run_subusers_ui.py"""
import os, re, json, time, threading, functools, http.server
from urllib.parse import urlparse, parse_qs, unquote
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
OUT = os.environ.get("SUBUSERS_SHOTS") or os.path.join(HERE, "out", "subusers"); os.makedirs(OUT, exist_ok=True)
class Pages(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", int(os.environ.get("SUBUSERS_PORT") or 0)), functools.partial(Pages, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % srv.server_address[1]
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# ---------- the made-up firm ----------
DOM = "@mehra-assoc.example"
P = [("u-a", "Anand Mehra", "anand", "owner", True), ("u-p", "Priya Shah", "priya", "staff", True), ("u-r", "Rahul Kumar", "rahul", "staff", True),
     ("u-n", "Neha Joshi", "neha", "readonly", True), ("u-v", "Vikram Sethi", "vikram", "staff", True), ("u-s", "Sunil Dev", "sunil", "staff", False)]
MEMBERS = [{"user_id": u, "firm_id": "F1", "name": n, "email": e + DOM, "role": r, "active": a} for u, n, e, r, a in P]
CLIENTS = [("c-mari", "Marigold Lane Traders", "09AAKFM1234C1Z5"), ("c-tama", "Tamarind Freight Lines Pvt Ltd", "27AAFCT4321K1Z8"), ("c-copp", "Copperleaf Studios", "29AAGCC5555L1Z1"),
           ("c-blue", "Bluefin Packaging Co", "07AABCB9876D1Z2"), ("c-juni", "Juniper Office Supplies", ""), ("c-saff", "Saffron Hill Retail LLP", ""),
           ("c-kest", "Kestrel Agro Foods", "24AAHCK7788M1Z4"), ("c-lotu", "Lotus Creek Hospitality", "32AABFL2211P1Z9")]
PRIYA = ["c-mari", "c-tama", "c-copp", "c-saff", "c-kest"]
GRANTS = [{"user_id": "u-p", "client_id": c, "given_by": "u-a", "given_at": "2026-12-12T10:00:00Z"} for c in PRIYA] + \
         [{"user_id": "u-r", "client_id": c, "given_by": "u-a", "given_at": "2026-11-03T10:00:00Z"} for c in ("c-mari", "c-blue")] + \
         [{"user_id": "u-n", "client_id": "c-copp", "given_by": "u-a", "given_at": "2026-11-20T10:00:00Z"}, {"user_id": "u-v", "client_id": "c-lotu", "given_by": "u-a", "given_at": "2026-12-20T10:00:00Z"}]
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
SEEN = [{"user_id": "u-p", "at": now}, {"user_id": "u-r", "at": "2026-12-26T09:00:00Z"}, {"user_id": "u-n", "at": "2026-12-24T09:00:00Z"}, {"user_id": "u-a", "at": now}, {"user_id": "u-s", "at": "2026-11-30T09:00:00Z"}]
RECENT = [{"user_id": "u-p", "at": now, "what": "tally.post", "detail": "Posted 14 bank lines to Tally"}, {"user_id": "u-r", "at": "2026-12-26T17:05:00Z", "what": "entry.approve", "detail": "Confirmed 6 purchase bills"}]
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "Access-Control-Expose-Headers": "content-range"}
ago4 = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 240))
HELD0 = [{"id": "J-held-1", "client_id": "c-copp", "company": "Copperleaf Studios", "n": 3, "created_by": "u-p", "created_at": ago4, "access_held_at": ago4, "access_held_why": "Priya Shah no longer has this client"},
         {"id": "J-held-2", "client_id": "c-kest", "company": "Kestrel Agro Foods", "n": 1, "created_by": "u-r", "created_at": ago4, "access_held_at": ago4, "access_held_why": "Rahul Kumar was switched off"}]
ASKS0 = [{"id": 71, "user_id": "u-p", "client_id": "c-blue", "asked_at": ago4}, {"id": 72, "user_id": "u-r", "client_id": "c-lotu", "asked_at": ago4}]
LOG = []          # (who, method, path, body)
STATE = {"flag": True, "mine": list(PRIYA), "held": [], "asks": [], "dismiss": "ok"}
def out(route, status, body=None):
    h = dict(CORS); h["Content-Type"] = "application/json"
    route.fulfill(status=status, headers=h, body="" if body is None else json.dumps(body))
def cloud(who):
    me = next(m for m in MEMBERS if m["user_id"] == who)
    def h(route):
        rq = route.request; u = urlparse(rq.url); p = u.path
        if rq.method == "OPTIONS": return out(route, 204)
        try: body = json.loads(rq.post_data or "null")
        except Exception: body = None
        LOG.append((who, rq.method, p + ("?" + unquote(u.query) if u.query else ""), body))
        if p == "/auth/v1/user": return out(route, 200, {"id": who, "email": me["email"], "factors": []})
        if p.startswith("/auth/v1/"): return out(route, 200, {"access_token": "T-" + who, "refresh_token": "R-" + who, "expires_in": 3600, "user": {"id": who, "email": me["email"]}})
        if p == "/functions/v1/admin":
            if me["role"] != "owner": return out(route, 403, {"ok": False, "error": "Only an Admin can do this."})
            if (body or {}).get("action") == "set_clients":   # 290's trigger: a give answers that person's open asks for it
                uid = next((m["user_id"] for m in MEMBERS if m["email"] == (body or {}).get("email")), None)
                for a in STATE["asks"]:
                    if a["user_id"] == uid and a["client_id"] in ((body or {}).get("add") or []) and not a.get("answered_at"): a["answered_at"] = now; a["answer"] = "given"
            return out(route, 200, {"ok": True, "note": "Invite sent." if (body or {}).get("action") == "invite_person" else "Saved."})
        if p.startswith("/functions/v1/"): return out(route, 404, {"msg": "no such function"})
        if p == "/rest/v1/members": return out(route, 200, MEMBERS)
        if p == "/rest/v1/member_clients": return out(route, 200, GRANTS if me["role"] == "owner" else [g for g in GRANTS if g["user_id"] == who])
        if p == "/rest/v1/activity" and "user_id=eq." in u.query: return out(route, 200, [{"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 240))}])
        if p == "/rest/v1/activity": return out(route, 200, RECENT if "client_id=" in u.query else SEEN if rq.method == "GET" else None)
        if p == "/rest/v1/access_asks": return out(route, 200, [a for a in STATE["asks"] if not ("answered_at=is.null" in u.query and a.get("answered_at"))] if me["role"] == "owner" else []) if rq.method == "GET" else out(route, 403, {"code": "42501", "message": "permission denied for table access_asks"})
        if p == "/rest/v1/rpc/access_ask_dismiss":   # migration 290: an Admin of the firm only; a cloud without it: PGRST202
            if STATE["dismiss"] == "missing": return out(route, 404, {"code": "PGRST202", "message": "Could not find the function public.access_ask_dismiss(p_ask) in the schema cache"})
            if me["role"] != "owner" or STATE["dismiss"] == "refused": return out(route, 403, {"code": "42501", "message": "admin_only", "hint": "Only an Admin of the firm can do this."})
            a = next((a for a in STATE["asks"] if a["id"] == (body or {}).get("p_ask") and not a.get("answered_at")), None)
            if not a: return out(route, 200, {"ok": False, "error": "This request was answered already (or is not of your firm)."})
            a["answered_at"] = now; a["answer"] = "dismissed"; return out(route, 200, {"ok": True, "ask": a["id"]})
        if p == "/rest/v1/rpc/access_ask": return out(route, 200, {"ok": True, "asked": True})
        if p == "/rest/v1/tally_post_jobs" and "access_held_at=not.is.null" in u.query: return out(route, 200, STATE["held"] if me["role"] == "owner" else [])
        if p == "/rest/v1/tally_post_jobs" and "created_by=eq." in u.query: return out(route, 200, [{"id": "J-w1"}, {"id": "J-w2"}])
        if p in ("/rest/v1/rpc/tally_post_access_send", "/rest/v1/rpc/tally_post_cancel"):
            j = (body or {}).get("p_job") or (body or {}).get("p_id"); STATE["held"] = [x for x in STATE["held"] if x["id"] != j]
            return out(route, 200, {"ok": True})
        if p == "/rest/v1/records" and "c-taken" in u.query: return out(route, 403, {"code": "42501", "message": "not_your_client", "details": None, "hint": None})
        if p == "/rest/v1/rpc/my_clients": return out(route, 200, STATE["mine"] if me["role"] != "owner" else [c[0] for c in CLIENTS])
        if p == "/rest/v1/rpc/flags_for_me": return out(route, 200, {"subusers": True} if STATE["flag"] else {})
        if p == "/rest/v1/rpc/mfa_status": return out(route, 200, {"required": False, "enrolled": False, "admin": False, "aal": "aal1", "ok": True})
        if p == "/rest/v1/rpc/my_account": return out(route, 200, {"me": {"role": me["role"], "email": me["email"], "name": me["name"]}, "firm": {"id": "F1", "balance": 5000, "name": "ZZ Mehra Made-up Associates"}, "people": [], "modules": [], "usage": []})
        if p.startswith("/rest/v1/rpc/"): return out(route, 200, {})
        return out(route, 200, [])
    return h
CLOUD_RX = re.compile(r"^https://[a-z0-9]+\.supabase\.co/")
def sess(who):
    me = next(m for m in MEMBERS if m["user_id"] == who)
    return """(() => { try { localStorage.setItem('tdsdesk-test:cloudsess', JSON.stringify({access_token: 'T-%s', refresh_token: 'R-%s', at: Date.now(), expires_in: 3600, email: '%s', user_id: '%s'}));
      localStorage.setItem('tdsdesk-test:cloud', JSON.stringify({email: '%s', auto: false})); localStorage.setItem('fincom:newlook:%s', 'on'); } catch (e) {} })()""" % (who, who, me["email"], who, me["email"], me["email"].lower())
SEED = """(ids) => { const all = %s; for (const [id, name, gstin] of all) { if (!ids.includes(id)) continue; const c = newCompany({name, gstin}); c.id = id; c.stats = {drafts: name.length %% 13, waiting: name.length %% 4};
  S.companies[id] = c; S.data[id] = {parties: {}, entries: {}, loaded: true}; } render(); }""" % json.dumps(CLIENTS)
def calls(who, rx): return [x for x in LOG if x[0] == who and re.search(rx, x[1] + " " + x[2])]
def fn_calls(who, action): return [x[3] for x in LOG if x[0] == who and x[2] == "/functions/v1/admin" and (x[3] or {}).get("action") == action]
def wait(pg, js, ms=15000):
    t0 = time.time()
    while time.time() - t0 < ms / 1000:
        try:
            if pg.evaluate(js): return True
        except Exception: pass
        pg.wait_for_timeout(150)
    return False
def text(pg, sel): return pg.evaluate("(s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }", sel)
def alltext(pg, sel): return pg.evaluate("(s) => { const e = document.querySelector(s); return e ? e.textContent : ''; }", sel)
def shot(pg, name, dev): pg.evaluate("() => { try { toastHide(); } catch (e) {} }"); pg.wait_for_timeout(350); pg.screenshot(path=os.path.join(OUT, "%s-%s.png" % (name, dev)))

def open_as(br, who, vp, dev):
    phone = dev == "phone"
    ctx = br.new_context(viewport=vp, device_scale_factor=2, is_mobile=phone, has_touch=phone)
    ctx.add_init_script(sess(who)); ctx.route(CLOUD_RX, cloud(who))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append("%s/%s: %s" % (who, dev, str(e)[:200])))
    pg.goto(URL); ok(wait(pg, "typeof S === 'object' && S.account && S.account.me && !signInNeeded()", 40000), "%s (%s): signed in to the made-up firm" % (who, dev))
    wait(pg, "window.FinComFlags && FinComFlags.on('subusers') === %s" % ("true" if STATE["flag"] else "false"), 15000)
    pg.wait_for_timeout(800)
    return ctx, pg

def admin(br, vp, dev):
    L = "[admin %s] " % dev
    ctx, pg = open_as(br, "u-a", vp, dev)
    pg.evaluate(SEED, [c[0] for c in CLIENTS])
    print("== 1. People " + L)
    pg.evaluate("goSettings('account')")
    ok(wait(pg, "!!document.querySelector('[data-su-people]')"), L + "the People list (Settings › Sign-in and people)")
    ok(wait(pg, "document.querySelectorAll('[data-su-person]').length === 6"), L + "six people (%s)" % pg.evaluate("document.querySelectorAll('[data-su-person]').length"))
    roles = pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-su-person]')].map(r => [r.getAttribute('data-su-person').split('@')[0], (r.querySelector('[data-su-role]') || {}).textContent]))")
    ok(roles == {"anand": "Admin", "priya": "Sub-user", "rahul": "Sub-user", "neha": "Sub-user · look only", "vikram": "Invited · waiting", "sunil": "Switched off"}, L + "each role pill (%s)" % roles)
    row = alltext(pg, '[data-su-person="priya%s"]' % DOM)
    ok("5 clients" in row and "Today" in row, L + "Priya: 5 clients, last active today (%r)" % row[:120])
    ok("All 8" in text(pg, '[data-su-person="anand%s"]' % DOM), L + "the Admin: All 8")
    ok(pg.locator('[data-su-open="anand%s"]' % DOM).count() == 0 and pg.locator('[data-su-open="sunil%s"]' % DOM).count() == 0, L + "no Clients › for an Admin or a person switched off")
    foot = text(pg, "[data-su-foot]")
    ok("6 people" in foot and "1 admin" in foot and "4 sub-users" in foot and "1 client has nobody" in foot, L + "the foot: %r" % foot)
    shot(pg, "a-people", dev)

    print("== 2. Add person " + L)
    pg.click("[data-su-add]")
    ok(wait(pg, "!!document.querySelector('[data-su-addform]')"), L + "Add person opens")
    pg.fill("[data-su-name]", "Vani Rao"); pg.fill("[data-su-email]", "vani.rao@example.in")
    pg.click('[data-su-choice="sub"]'); pg.click("[data-su-work]")
    pg.fill(".su-find", "kest")
    ok(pg.locator("[data-su-addform] [data-su-client]").count() == 1, L + "the search finds Kestrel only")
    pg.click('[data-su-addform] [data-su-client="c-kest"]'); pg.fill(".su-find", "")
    pg.click('[data-su-addform] [data-su-client="c-juni"]')
    ok("2 clients" in text(pg, "[data-su-send]"), L + "Send invite · 2 clients (%r)" % text(pg, "[data-su-send]"))
    pg.evaluate("window.scrollTo(0, 0)"); shot(pg, "b-add-person", dev)
    pg.click("[data-su-send]")
    ok(wait(pg, "!!document.querySelector('[data-su-people]')"), L + "back to the People list after sending")
    inv = fn_calls("u-a", "invite_person")
    ok(inv and inv[-1]["email"] == "vani.rao@example.in" and inv[-1]["role"] == "readonly" and sorted(inv[-1]["client_ids"]) == ["c-juni", "c-kest"] and inv[-1]["name"] == "Vani Rao",
       L + "invite_person: role readonly (look only), client_ids picked (%s)" % (inv[-1] if inv else None))

    print("== 3. Give clients " + L)
    pg.click('[data-su-person="priya%s"] [data-k="label"], [data-su-person="priya%s"] td:first-child' % (DOM, DOM))
    ok(wait(pg, "!!document.querySelector('[data-su-give]')"), L + "Give clients for Priya")
    ok("5 of 8" in text(pg, ".su-count"), L + "5 of 8 given (%r)" % text(pg, ".su-count"))
    ok("also Rahul" in text(pg, '[data-su-give] [data-su-client="c-mari"]') and "nobody has it" in text(pg, '[data-su-give] [data-su-client="c-juni"]'),
       L + "who else has each client: also Rahul; nobody has it")
    pg.click('[data-su-filter="nobody"]'); ok(pg.locator("[data-su-give] [data-su-client]").count() == 1, L + "Nobody has it: Juniper only")
    pg.click('[data-su-filter="all"]')
    pg.fill(".su-find", "lotus"); pg.click('[data-su-all="give"]'); pg.fill(".su-find", "")
    ok("1 change" in text(pg, "[data-su-bar]") and "+ Lotus Creek Hospitality" in text(pg, "[data-su-changes]"), L + "search + Give all: 1 change (%r)" % text(pg, "[data-su-bar]"))
    pg.click('[data-su-filter="given"]'); pg.click('[data-su-all="remove"]'); pg.click('[data-su-filter="all"]')
    ok("0 of 8" in text(pg, ".su-count") and "5 changes" in text(pg, "[data-su-bar]"), L + "Given + Remove all: 0 of 8, 5 changes (%r)" % text(pg, "[data-su-bar]"))
    pg.click("[data-su-undo]")
    ok(pg.locator("[data-su-bar]").count() == 0 and "5 of 8" in text(pg, ".su-count"), L + "Undo: back to 5 of 8, nothing to save")
    pg.click('[data-su-give] [data-su-client="c-blue"]'); pg.click('[data-su-give] [data-su-client="c-copp"]')
    ch = text(pg, "[data-su-changes]")
    ok("2 changes" in text(pg, "[data-su-bar]") and "+ Bluefin Packaging Co" in ch and "− Copperleaf Studios" in ch, L + "the bar lists the changes (%r)" % ch)
    shot(pg, "c-assign-clients", dev)
    nsc0 = len(fn_calls("u-a", "set_clients"))
    pg.click("[data-su-save]")
    print("== 11. the warning before taking a client " + L)
    ok(wait(pg, "(document.querySelector('[data-su-takewarn-line]') || {}).textContent === 'Priya last worked 4 min ago · 2 postings waiting — these will wait for you.'"),
       L + "Save with a client taken: the warning first (%r)" % text(pg, "[data-su-takewarn-line]"))
    ok("Take Copperleaf Studios from Priya?" in text(pg, "[data-su-takewarn]") and len(fn_calls("u-a", "set_clients")) == nsc0, L + "nothing sent before Remove is pressed")
    w = [x[2] for x in LOG if x[0] == "u-a" and ("created_by=eq.u-p" in x[2] or "user_id=eq.u-p" in x[2])]
    ok(any("client_id=in.(c-copp)" in x and "status=eq.waiting" in x for x in w) and any("/rest/v1/activity" in x and "client_id=in.(c-copp)" in x for x in w), L + "asked for Priya's last work and waiting postings on Copperleaf (%s)" % w[-2:])
    shot(pg, "j-remove-warn", dev)
    pg.click("[data-su-take-go]")
    ok(wait(pg, "!document.querySelector('[data-su-save]:disabled')"), L + "saved")
    sc = fn_calls("u-a", "set_clients")
    ok(sc and sc[-1] == {"action": "set_clients", "email": "priya" + DOM, "add": ["c-blue"], "remove": ["c-copp"]}, L + "set_clients with exactly + Bluefin, − Copperleaf (%s)" % (sc[-1] if sc else None))
    pg.click("[data-su-role-open]"); ok(wait(pg, "!!document.querySelector('[data-su-rolebox]')"), L + "Role: the three choices")
    pg.click("[data-su-back]")

    print("== 4. a client's People " + L)
    pg.evaluate("openCompany('c-mari').then(() => goTab('copeople'))")
    ok(wait(pg, "!!document.querySelector('[data-su-client-people]')"), L + "Client setup › People")
    hs = pg.evaluate("[...document.querySelectorAll('[data-su-holder]')].map(e => e.getAttribute('data-su-holder').split('@')[0])")
    ok(hs == ["anand", "priya", "rahul"], L + "who can open it: the Admin, Priya, Rahul (%s)" % hs)
    ok(wait(pg, "document.querySelector('[data-su-client-people]').innerText.includes('Posted 14 bank lines')"), L + "recent work, by person")
    shot(pg, "d-client-access", dev)
    pg.click('[data-su-remove="rahul%s"]' % DOM)
    ok(wait(pg, "(document.querySelector('[data-su-takewarn-line]') || {}).textContent === 'Rahul last worked 4 min ago · 2 postings waiting — these will wait for you.'"), L + "Remove: the warning (%r)" % text(pg, "[data-su-takewarn-line]"))
    pg.click("[data-su-take-keep]"); ok(pg.locator("[data-su-takewarn]").count() == 0 and fn_calls("u-a", "set_clients")[-1]["email"] != "rahul" + DOM, L + "Keep: nothing taken")
    pg.click('[data-su-remove="rahul%s"]' % DOM); wait(pg, "!!document.querySelector('[data-su-take-go]:not(:disabled)')")
    shot(pg, "k-client-remove-warn", dev)
    pg.click("[data-su-take-go]"); pg.wait_for_timeout(1200)
    ok(wait(pg, "true") and fn_calls("u-a", "set_clients")[-1] == {"action": "set_clients", "email": "rahul" + DOM, "add": [], "remove": ["c-mari"]}, L + "Remove: set_clients takes this client only")
    pg.select_option("[data-su-give-pick]", "neha" + DOM); pg.click("[data-su-give-to]")
    ok(wait(pg, "true") and fn_calls("u-a", "set_clients")[-1] == {"action": "set_clients", "email": "neha" + DOM, "add": ["c-mari"], "remove": []}, L + "Give to a person: set_clients gives this client only")
    pg.evaluate("goSettings('firm')"); pg.wait_for_timeout(500)
    ok(pg.locator('[data-set-item="plan"]').count() == 1, L + "an Admin sees Plan and credit")
    ok(any("member_clients" in x[2] and "taken_at=is.null" in x[2] for x in LOG if x[0] == "u-a"), L + "member_clients read without the rows taken away (taken_at)")

    print("== 9. held postings " + L)
    STATE["held"] = [dict(x) for x in HELD0]; STATE["asks"] = [dict(x) for x in ASKS0]
    pg.evaluate("navHome('tally')")
    ok(wait(pg, "document.querySelectorAll('[data-su-held-job]').length === 2", 20000), L + "the Tally page: both held postings")
    h = text(pg, "[data-su-held]")
    ok("2 postings are held for you" in h and "Copperleaf Studios" in h and "made by Priya" in h and "Kestrel Agro Foods" in h and "made by Rahul" in h, L + "whose and which client (%r)" % h[:200])
    q = [x[2] for x in LOG if x[0] == "u-a" and "access_held_at=not.is.null" in x[2]]
    ok(q and "status=eq.waiting" in q[-1], L + "read by the column access_held_at, waiting only (%s)" % (q[-1] if q else None))
    pg.evaluate("window.scrollTo(0, 0)"); shot(pg, "h-held-tally", dev)
    pg.click('[data-su-held-job="J-held-2"] [data-su-held-cancel]')
    ok(wait(pg, "!document.querySelector('[data-su-held-job=\"J-held-2\"]')"), L + "Cancel: gone from the page")
    c = calls("u-a", r"rpc/tally_post_cancel"); ok(c and c[-1][3] == {"p_id": "J-held-2"}, L + "Cancel: rpc/tally_post_cancel {p_id} (%s)" % (c[-1][3] if c else None))

    print("== 9/10. the bell " + L)
    pg.click("[data-bell]")
    ok(wait(pg, "!!document.querySelector('[data-alert-key=\"su-held:J-held-1\"]') && !!document.querySelector('[data-alert-key=\"su-ask:71\"]')"), L + "the bell: the held posting and the asks")
    b = text(pg, '[data-alert-key="su-held:J-held-1"]')
    ok("3 entries for Copperleaf Studios, made by Priya Shah, are held for an Admin" in b and "Nothing of it was sent to Tally" in b, L + "held, in the bell (%r)" % b[:160])
    ok(pg.locator('[data-alert-key="su-held:J-held-1"] [data-alert-clear]').count() == 0, L + "a held posting has no Clear (it never goes silent)")
    ok("Priya Shah asks for access to Bluefin Packaging Co" in text(pg, '[data-alert-key="su-ask:71"]'), L + "the ask: who and which client")
    shot(pg, "i-bell", dev)
    pg.click('[data-alert-key="su-held:J-held-1"] [data-alert-act="su-held-send"]')
    ok(wait(pg, "!document.querySelector('[data-alert-key=\"su-held:J-held-1\"]')"), L + "Send: gone from the bell")
    c = calls("u-a", r"rpc/tally_post_access_send"); ok(c and c[-1][3] == {"p_job": "J-held-1"}, L + "Send: rpc/tally_post_access_send {p_job} (%s)" % (c[-1][3] if c else None))
    pg.click('[data-alert-key="su-ask:71"] [data-alert-act="su-ask-give"]')
    ok(wait(pg, "!document.querySelector('[data-alert-key=\"su-ask:71\"]')"), L + "Give: the ask goes")
    ok(fn_calls("u-a", "set_clients")[-1] == {"action": "set_clients", "email": "priya" + DOM, "add": ["c-blue"], "remove": []}, L + "Give: set_clients gives that client only (%s)" % fn_calls("u-a", "set_clients")[-1])
    n0 = len(fn_calls("u-a", "set_clients"))
    pg.click('[data-alert-key="su-ask:72"] [data-alert-act="su-ask-dismiss"]')
    ok(wait(pg, "!document.querySelector('[data-alert-key=\"su-ask:72\"]')") and len(fn_calls("u-a", "set_clients")) == n0, L + "Dismiss: the ask goes, nothing given")
    c = calls("u-a", r"rpc/access_ask_dismiss"); ok(c and c[-1][3] == {"p_ask": 72}, L + "Dismiss: rpc/access_ask_dismiss {p_ask} (%s)" % (c[-1][3] if c else None))
    ok([a.get("answer") for a in STATE["asks"]] == ["given", "dismissed"], L + "the cloud has both answered: given, dismissed (%s)" % [a.get("answer") for a in STATE["asks"]])
    q = [x[2] for x in LOG if x[0] == "u-a" and x[2].startswith("/rest/v1/access_asks")]
    ok(q and all("answered_at=is.null" in x for x in q), L + "asks read open ones only (answered_at=is.null) (%s)" % (q[-1] if q else None))
    # a fresh read (another Admin, or this one later): the answered asks do not come back; then a cloud without 290 and a refusal
    STATE["asks"] += [{"id": 73, "user_id": "u-v", "client_id": "c-juni", "asked_at": ago4}, {"id": 74, "user_id": "u-r", "client_id": "c-saff", "asked_at": ago4}]
    pg.evaluate("() => { CloudJobs.at = Date.now(); render(); }")   # the list of postings changed: the bell reads again
    ok(wait(pg, "!!document.querySelector('[data-alert-key=\"su-ask:73\"]') && !!document.querySelector('[data-alert-key=\"su-ask:74\"]')"), L + "a fresh read: the new asks are in the bell")
    ok(pg.evaluate("!document.querySelector('[data-alert-key=\"su-ask:71\"]') && !document.querySelector('[data-alert-key=\"su-ask:72\"]')"), L + "a fresh read: the answered asks (given, dismissed) do not come back")
    STATE["dismiss"] = "missing"
    pg.click('[data-alert-key="su-ask:73"] [data-alert-act="su-ask-dismiss"]')
    ok(wait(pg, "!document.querySelector('[data-alert-key=\"su-ask:73\"]')"), L + "a cloud without 290 (PGRST202): Dismiss hides it on this device, as before")
    STATE["dismiss"] = "refused"; pg.evaluate("() => { try { toastHide(); } catch (e) {} }")
    pg.click('[data-alert-key="su-ask:74"] [data-alert-act="su-ask-dismiss"]')
    ok(wait(pg, "/admin|Admin/.test((document.getElementById('toast') || {}).textContent || '')", 8000) and pg.evaluate("!!document.querySelector('[data-alert-key=\"su-ask:74\"]')"), L + "a refusal (42501): the ask stays and the toast says so (%r)" % alltext(pg, "#toast")[:120])
    STATE["dismiss"] = "ok"; STATE["held"] = []; STATE["asks"] = []
    ctx.close()

def subuser(br, vp, dev):
    L = "[sub-user %s] " % dev
    STATE["mine"] = list(PRIYA)
    ctx, pg = open_as(br, "u-p", vp, dev)
    pg.evaluate(SEED, PRIYA)
    print("== 5. the lines, Admin-only items hidden " + L)
    pg.evaluate("navHome('clients')")
    ok(wait(pg, "!!document.querySelector('[data-su-line=clients]')"), L + "Clients: the banner")
    ok("5 clients" in text(pg, "[data-su-line=clients]") and "Anand" in text(pg, "[data-su-line=clients]"), L + "You see the 5 clients Anand gave you (%r)" % text(pg, "[data-su-line=clients]"))
    ok(pg.locator("[data-su-add], [data-su-people]").count() == 0, L + "no Add person, no People list")
    ok(pg.locator("[data-credit]").count() == 0, L + "no credit in the top bar")
    shot(pg, "e1-subuser-clients", dev)
    pg.evaluate("navHome('today')")
    ok(wait(pg, "!!document.querySelector('[data-su-line=today]')") and "your 5 clients" in text(pg, "[data-su-line=today]"), L + "Today: counts are for your 5 clients (%r)" % text(pg, "[data-su-line=today]"))
    ok(pg.locator("[data-first-home], [data-first-steps]").count() == 0 and "FinCom Bridge installed" not in pg.evaluate("document.body.innerText"), L + "Today: no firm set-up steps (an Admin's)")
    shot(pg, "e2-subuser-today", dev)
    pg.evaluate("goSettings('firm')"); pg.wait_for_timeout(600)
    items = pg.evaluate("[...document.querySelectorAll('[data-set-item]')].map(e => e.getAttribute('data-set-item'))")
    ok(items and not set(items) & {"plan", "bridge", "tcloud"}, L + "Settings: no Plan and credit, no Tally computers (%s)" % items)
    pg.evaluate("goSettings('plan')"); pg.wait_for_timeout(400)
    ok(pg.evaluate("S.settingsTab") == "plan" and pg.locator("[data-set-item=plan]").count() == 0 and "credit left" not in pg.evaluate("document.querySelector('#app').innerText.toLowerCase()"), L + "Plan and credit asked by its address: not drawn")
    pg.evaluate("goSettings('account')"); pg.wait_for_timeout(800)
    ok("Backups" not in pg.evaluate("document.querySelector('#app').innerText") and pg.locator("[data-su-people]").count() == 0, L + "Sign-in and people: no backups, no People admin")
    pg.evaluate("navHome('tally')")
    ok(wait(pg, "!!document.querySelector('[data-su-admin-only=tally]')") and pg.locator("[data-for-support], [data-nl-this]").count() == 0, L + "Tally page: bridge set-up and computers left to an Admin")

    print("== 6. a link to a client not theirs " + L)
    pg.evaluate("location.hash = '#/c/c-blue/dash'")
    ok(wait(pg, "!!document.querySelector('[data-su-noaccess]')"), L + "the no-access page")
    body = pg.evaluate("document.body.innerText")
    ok("You don’t have this client" in body and "Bluefin" not in body and "c-blue" not in body and "07AABCB9876D1Z2" not in body, L + "no client name, id or GSTIN on the page")
    shot(pg, "f-no-access", dev)
    pg.click("[data-su-ask]")
    ok(wait(pg, "!!document.querySelector('[data-su-asked]')"), L + "Ask Anand (Admin): asked")
    ask = calls("u-p", r"^POST /rest/v1/rpc/access_ask$")
    ok(ask and ask[-1][3] == {"p_client": "c-blue"} and not calls("u-p", r"^POST /rest/v1/access_asks"), L + "rpc/access_ask {p_client}, never an insert (%s)" % (ask[-1][3] if ask else None))

    print("== 7. this device's copy " + L)
    SEED_IDB = """async () => { const w = []; for (const id of ['c-mari', 'c-gone', 'c-taken']) { w.push(['companies/' + id, {id, name: 'Kept ' + id}], ['companies/' + id + '/entries/e1', {id: 'e1'}], ['file:' + id + ':f1', {name: 'x.pdf'}], ['tcup:' + id + ':2026-04-01-2026-04-30', {name: 'd.xml'}]); }
      await IDBStore.write(w); for (const id of ['c-new', 'c-taken']) { const c = newCompany({name: 'Zz ' + id}); c.id = id; S.companies[id] = c; S.data[id] = {parties: {}, entries: {}, loaded: true}; } return S.storeKind; }"""
    KEYS = "async () => { const all = []; await IDBStore.run(db => new Promise(ok => { const q = db.transaction('docs').objectStore('docs').openKeyCursor(); q.onsuccess = () => { const c = q.result; if (c) { all.push(String(c.key)); c.continue(); } else ok(); }; })); return all.filter(k => /c-(mari|gone|taken)/.test(k)).sort(); }"
    kind = pg.evaluate(SEED_IDB); ok(kind == "idb", L + "the local store is IndexedDB (%s)" % kind)
    # c-gone (only in this device's store) was taken away while the page was closed; c-new was made here and is not sent
    # yet (D1: theirs once it reaches the server), so it stays
    STATE["mine"] = [c for c in PRIYA] + ["c-taken"]
    n0 = len(calls("u-p", "rpc/my_clients"))
    pg.evaluate("() => { document.dispatchEvent(new Event('visibilitychange')); render(); }")
    pg.wait_for_timeout(2000)
    ok(len(calls("u-p", "rpc/my_clients")) > n0, L + "on return: my_clients asked")
    ok(pg.evaluate("!!S.companies['c-new']"), L + "a client made here and not sent yet is kept")
    ks = pg.evaluate(KEYS)
    ok(not [k for k in ks if "c-gone" in k], L + "IndexedDB: nothing of c-gone left (%s)" % [k for k in ks if "c-gone" in k])
    ok(len([k for k in ks if "c-mari" in k]) >= 4 and len([k for k in ks if "c-taken" in k]) == 4, L + "the clients still given are kept (%s)" % ks)
    STATE["mine"] = list(PRIYA)
    pg.evaluate("Cloud.api('records?select=id&client_id=eq.c-taken').catch(() => {})")
    ok(wait(pg, "!!document.querySelector('[data-su-noaccess]') && !S.companies['c-taken']", 10000), L + "42501 not_your_client: that client's copy cleared, the page says so")
    ok("taken away" in text(pg, "[data-su-noaccess]") and "Zz c-taken" not in pg.evaluate("document.body.innerText"), L + "“Your access to this client was taken away”, no name")
    ok("held for an Admin" in text(pg, "[data-su-noaccess]"), L + "and what they sent, not yet in Tally, is held for an Admin")
    hw = pg.evaluate("postWaitWhy({id: 'J1', status: 'waiting', company: 'Marigold Lane Traders', message: 'Held for an Admin: Priya Shah no longer has this client. Nothing of it was sent to Tally. An Admin can Send it on or Cancel it.'})")
    ok(hw.startswith("Held for an Admin: nothing of it was sent to Tally"), L + "a held posting's words on Post (%r)" % hw)
    pg.wait_for_timeout(500)
    ks = pg.evaluate(KEYS)
    ok(not [k for k in ks if "c-taken" in k] and len([k for k in ks if "c-mari" in k]) >= 4, L + "IndexedDB: nothing of c-taken left, c-mari kept (%s)" % ks)
    shot(pg, "g-access-taken", dev)
    ctx.close()

def flag_off(br):
    STATE["flag"] = False
    n0 = len(LOG)
    ctx, pg = open_as(br, "u-a", {"width": 1366, "height": 900}, "desktop")
    pg.evaluate(SEED, [c[0] for c in CLIENTS]); pg.evaluate("goSettings('account')"); pg.wait_for_timeout(1500)
    ok(pg.locator("[data-su-people]").count() == 0 and pg.locator("#npRole").count() == 1, "[flag off] the old People and its form, no sub-user screens")
    ctx.close(); ctx, pg = open_as(br, "u-p", {"width": 1366, "height": 900}, "desktop")
    pg.evaluate(SEED, PRIYA); pg.evaluate("navHome('clients')"); pg.wait_for_timeout(800)
    ok(pg.locator("[data-su-line]").count() == 0, "[flag off] no 'your N clients' line for staff")
    ok(pg.evaluate("window.FCSubBell().length") == 0 and not [x for x in LOG[n0:] if re.search(r"access_held_at|access_asks|rpc/access_ask", x[2])], "[flag off] no held postings or asks read, nothing in the bell")
    pg.evaluate("goSettings('firm')"); pg.wait_for_timeout(600)
    ok(pg.locator('[data-set-item="plan"]').count() == 1, "[flag off] staff still see Plan and credit as today")
    ctx.close(); STATE["flag"] = True

with sync_playwright() as p:
    br = p.chromium.launch()
    for dev, vp in (("phone", {"width": 390, "height": 844}), ("desktop", {"width": 1366, "height": 900})):
        admin(br, vp, dev); subuser(br, vp, dev)
    flag_off(br)
    br.close()
ok(not errors, "8. no page errors (%s)" % errors[:3])
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d failed:\n  %s" % (len(fails), "\n  ".join(fails))))
raise SystemExit(1 if fails else 0)
