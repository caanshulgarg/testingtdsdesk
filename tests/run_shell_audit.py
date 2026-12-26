"""python3 run_shell_audit.py - the shell audit's fixes (next-fix-shell-audit), offline with made-up clients:
  SHELL-01 a look-only member (role readonly) sees no Add client, no Add and open, no Save, read-only boxes on Firm
           details, TDS rates and Client setup, and one line "Look-only access: you can view but not change."; an owner
           (and offline, no role) still gets every control
  SHELL-02 email, month and search boxes are the same box as the text boxes (height, 1 px border)
  SHELL-05 a client page on a phone (390 px) shows the client's whole name in the header
  SHELL-06 the phone Clients total card names its numbers (To review, Ready to post, Needs you)
  SHELL-08 "Clear filters" only while a filter is set (Clients, Compliance)
  SHELL-11 sign-out: changes not sent are said, with Send now first (never dropped); "This is a shared computer"
           ticked at sign-in ticks "Also remove this firm's work" by default; not ticked, it stays unticked
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_shell_audit.py  (SHOTS=dir saves screenshots)"""
import os, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
SHOTS = os.environ.get("SHOTS", "")
PORT = int(os.environ.get("SHELL_PORT") or 8634)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = """() => { const mk = (name, gstin, st) => { const c = newCompany({name, gstin}); c.stats = st; S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c); return c.id; };
  window.CID = mk('Alpha Traders Private Limited', '', {drafts: 3, waiting: 1}); mk('Chandra Textiles LLP', '', {dups: 2}); mk('Bharat Exports', '', {});
  S.firm.firmName = 'Demo & Associates'; render(); }"""
fails = []
def ok(c, w):
    print(("ok   " if c else "FAIL ") + w, flush=True)
    if not c: fails.append(w)
def shot(pg, name):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); pg.screenshot(path=os.path.join(SHOTS, name + ".png"))
def page(br, phone=False):
    kw = dict(viewport={"width": 390, "height": 844} if phone else {"width": 1440, "height": 900}, device_scale_factor=2)
    if phone: kw.update(is_mobile=True, has_touch=True)
    ctx = br.new_context(**kw); pg = ctx.new_page(); pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1200); pg.evaluate(BOOT); pg.wait_for_timeout(500); pg.evaluate(SEED); pg.wait_for_timeout(300)
    return ctx, pg
def go(pg, js, wait=1200):
    pg.evaluate("() => { S.view = 'home'; S.coId = null; S.addingCo = false; " + js + " }"); pg.wait_for_timeout(wait)
LOOK = """() => ({ btns: [...document.querySelectorAll('#app button')].filter(b => b.offsetParent && !b.matches(':disabled') && /^(Add client|Add and open|Save|Remove this client)$/.test(b.innerText.trim())).map(b => b.innerText.trim()),
  editable: [...document.querySelectorAll('#app input:not([type=hidden]):not([type=search]), #app textarea, #app select')].filter(e => e.offsetParent && !e.matches(':disabled') && !e.readOnly).length,
  note: [...document.querySelectorAll('#app [data-look-only]')].filter(e => e.offsetParent).map(e => e.innerText.trim()) })"""
NOTE = "Look-only access: you can view but not change."
SCREENS = [("clients", "navHome('clients')"), ("addclient", "navHome('clients'); doAct('addCo')"), ("firm", "goSettings('firm')"), ("rates", "goSettings('rates')"),
           ("csetup", "openCompany(CID); setTimeout(() => { S.tab = 'settings'; render(); }, 300)")]
with sync_playwright() as p:
    br = p.chromium.launch()
    print("== SHELL-01 look-only")
    ctx, pg = page(br)
    for name, js in SCREENS:   # offline, no role: every control as before
        go(pg, js); i = pg.evaluate(LOOK)
        if name in ("clients", "addclient"): ok(("Add client" if name == "clients" else "Add and open") in i["btns"] and not i["note"], "%s (may change): the button is there, no look-only line (%s)" % (name, i))
        else: ok(i["editable"] > 0 and not i["note"], "%s (may change): boxes open (%s)" % (name, i))
    pg.evaluate("() => { S.account = {me: {role: 'readonly', email: 'look@example.test'}, members: []}; render(); }")
    for name, js in SCREENS:
        go(pg, js); i = pg.evaluate(LOOK); shot(pg, "ro-" + name)
        ok(not i["btns"] and i["editable"] == 0 and i["note"] == [NOTE], "%s (look-only): no Add/Save, no open box, one line (%s)" % (name, i))
    go(pg, "goSettings('firm')")
    pg.evaluate("() => { window.__fn = S.firm.firmName; }")
    try: pg.fill('#app label:has-text("Firm name") input', "Changed", timeout=1500)
    except Exception: pass
    ok(pg.evaluate("S.firm.firmName === window.__fn"), "look-only: typing in Firm name changes nothing")
    pg.evaluate("() => { S.account = {me: {role: 'staff', email: 's@example.test'}, members: []}; render(); }")
    go(pg, "goSettings('firm')"); i = pg.evaluate(LOOK)
    ok(i["editable"] > 0 and not i["note"], "staff: Firm details open again (%s)" % i)
    pg.evaluate("() => { delete S.account; render(); }")

    print("== SHELL-02 email, month and search boxes")
    go(pg, "navHome('clients'); doAct('addCo')")
    b = pg.evaluate("""() => { const box = (e) => { const s = getComputedStyle(e); return [Math.round(e.getBoundingClientRect().height), s.borderTopWidth, s.paddingLeft]; };
      const f = document.querySelector('#app #ncName').closest('label'); const em = document.createElement('input'); em.type = 'email'; f.appendChild(em);
      const se = document.createElement('input'); se.type = 'search'; f.appendChild(se);
      const r = {text: box(f.querySelector('#ncName')), month: box(document.querySelector('#app input[type=month]')), email: box(em), search: box(se)}; em.remove(); se.remove(); return r; }""")
    ok(b["month"] == b["text"] and b["email"] == b["text"] and b["search"] == b["text"], "month, email and search boxes as the text box (%s)" % b)
    ctx.close()

    print("== SHELL-08 Clear filters")
    ctx, pg = page(br)
    go(pg, "navHome('clients')")
    ok(pg.locator("#app [data-fb-clear]").count() == 0, "Clients: no Clear filters with nothing typed")
    pg.fill("#app input[placeholder^='Name, GSTIN']", "Alpha"); pg.wait_for_timeout(500)
    ok(pg.locator("#app [data-fb-clear]").count() == 1, "Clients: Clear filters once a word is typed")
    pg.click("#app [data-fb-clear]"); pg.wait_for_timeout(400)
    ok(pg.locator("#app [data-fb-clear]").count() == 0 and pg.input_value("#app input[placeholder^='Name, GSTIN']") == "", "Clients: Clear empties the box and goes")
    go(pg, "navHome('compliance')", 2500)
    ok(pg.locator("#app [data-fb-clear]").count() == 0, "Compliance: no Clear filters with no filter")
    ctx.close()

    print("== SHELL-05, SHELL-06 phone")
    ctx, pg = page(br, phone=True)
    go(pg, "navHome('clients')"); pg.wait_for_timeout(400); shot(pg, "phone-clients")
    pg.evaluate("document.querySelector('#app [data-list-foot]') && document.querySelector('#app [data-list-foot]').scrollIntoView()"); pg.wait_for_timeout(200)
    foot = pg.evaluate("[...document.querySelectorAll('#app [data-list-foot] td')].filter(t => t.offsetParent).map(t => (getComputedStyle(t, '::before').content || '').replace(/\"/g, '') + '=' + t.innerText.trim())")
    ok(all(any(x.startswith(l + "=") for x in foot) for l in ("To review", "Ready to post", "Needs you")), "Clients total card: its numbers named (%s)" % foot)
    shot(pg, "phone-clients-foot")
    go(pg, "openCompany(CID); setTimeout(() => { S.tab = 'dash'; render(); }, 300)", 2000)
    c = pg.evaluate("""() => { const e = document.querySelector('#cobar .crumb-co'); if (!e) return null; const r = e.getBoundingClientRect();
      return {text: e.innerText.replace(/\\s+/g, ' ').trim(), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, w: Math.round(r.width), right: Math.round(r.right)}; }""")
    ok(c and c["text"].startswith("Alpha Traders Private Limited") and not c["cut"] and c["right"] <= 390, "phone client page: the whole client name in the header (%s)" % c)
    ok(not pg.evaluate("document.documentElement.scrollWidth > innerWidth"), "phone client page: no sideways scroll")
    shot(pg, "phone-client-dash")
    go(pg, "openCompany(CID); setTimeout(() => { S.tab = 'settings'; render(); }, 300)", 2000); shot(pg, "phone-client-setup")
    ok(not pg.errs, "no page errors (%s)" % pg.errs[:2])
    ctx.close()

    print("== SHELL-11 sign-out")
    ctx, pg = page(br)
    STUB = """(o) => { window.__so = null; window.__pend = o.pend; window.__sent = 0; Cloud.on = () => true; ['tdsdesk:keep', 'tdsdesk-test:keep'].forEach((k) => localStorage.setItem(k, o.shared ? '0' : '1'));   // (a test build's key is tdsdesk-test:)
      window.cloudChanges = () => ({changes: new Array(window.__pend).fill({}), seen: {}});
      window.cloudSync = async () => { window.__sent++; if (o.sends) window.__pend = 0; };
      window.signOutHere = (m, clear) => { window.__so = {m, clear: !!clear}; }; doAct('signOutNow'); }"""
    dlg = lambda: pg.evaluate("(document.querySelector('#confirmBox .cbx') || {}).innerText || ''")
    btns = lambda: pg.evaluate("[...document.querySelectorAll('#confirmBox [data-cbx]')].map(b => b.innerText.trim())")
    checked = lambda: pg.evaluate("(document.getElementById('cbxCheck') || {}).checked")
    # not shared, nothing pending: as before (the box offered, unticked)
    pg.evaluate(STUB, {"pend": 0, "shared": False, "sends": True}); pg.wait_for_timeout(300)
    ok("Sign out of FinCom?" in dlg() and checked() is False, "own computer: Sign out, remove-box unticked (%s)" % dlg()[:80])
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": False}, "own computer: signed out, the copy kept (%s)" % pg.evaluate("window.__so"))
    # shared, nothing pending: the remove-box ticked
    pg.evaluate(STUB, {"pend": 0, "shared": True, "sends": True}); pg.wait_for_timeout(300)
    ok(checked() is True and "shared computer" in dlg(), "shared computer: remove-box ticked, and why (%s)" % dlg()[:160])
    shot(pg, "signout-shared")
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": True}, "shared computer: signed out and this firm's work removed (%s)" % pg.evaluate("window.__so"))
    # shared, 2 pending: said first, Send now; it sends, then the sign-out with the box ticked
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": True}); pg.wait_for_timeout(300)
    ok("2 changes" in dlg() and "not" in dlg() and btns()[-1] == "Send now" and pg.evaluate("window.__so") is None, "pending: said plainly, Send now first (%s · %s)" % (dlg()[:120], btns()))
    shot(pg, "signout-pending")
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(600)
    ok(pg.evaluate("window.__sent") == 1 and "Sign out of FinCom?" in dlg() and checked() is True, "Send now: sent, then Sign out with the box ticked (%s)" % dlg()[:60])
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": True}, "after sending: signed out, removed (%s)" % pg.evaluate("window.__so"))
    # pending and the send fails: still signed in, nothing removed
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": False}); pg.wait_for_timeout(300)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(600)
    ok(pg.evaluate("window.__so") is None and not dlg(), "send failed: still signed in, nothing removed")
    # pending, "Sign out, keep them here": signed out, never removed (even on a shared computer)
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": False}); pg.wait_for_timeout(300)
    pg.click('#confirmBox [data-cbx="alt"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": False}, "keep them here: signed out, the unsent work kept (%s)" % pg.evaluate("window.__so"))
    # pending, Cancel: nothing
    pg.evaluate(STUB, {"pend": 2, "shared": False, "sends": True}); pg.wait_for_timeout(300)
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") is None and pg.evaluate("window.__sent") == 0, "Cancel: still signed in, nothing sent")
    ok(not pg.errs, "no page errors (%s)" % pg.errs[:2])
    ctx.close(); br.close()
print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
