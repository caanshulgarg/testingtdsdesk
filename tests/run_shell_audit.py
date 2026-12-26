"""python3 run_shell_audit.py - the shell audit's fixes (next-fix-shell-audit), offline with made-up clients:
  SHELL-01 a look-only member (role readonly) sees no Add client, no Add and open, no Save, read-only boxes on Firm
           details, TDS rates and Client setup, and one line "Look-only access: you can view but not change."; an owner
           (and offline, no role) still gets every control
  SHELL-02 email, month and search boxes are the same box as the text boxes (height, 1 px border)
  SHELL-05 a client page on a phone (390 px) shows the client's whole name in the header
  SHELL-06 the phone Clients total card names its numbers (To review, Ready to post, Needs you)
  SHELL-08 "Clear filters" only while a filter is set (Clients, Compliance)
  SHELL-11 sign-out: work not sent is said, with Send now first (never dropped); the remove box is never ticked by itself,
           and ticking it with anything not sent (or kept only here) asks a second time, naming what is deleted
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
    # the review of 5cbc3dfb1: look-only still reads and copies (read-only boxes, not switched off), and the controls that
    # only show (a row's Edit, the Tax year, sort and filter) still work; Save, Add, Remove and the like are off
    f = pg.evaluate("""() => { const e = document.querySelector('#app label:has(> span) input[type=text]'); if (!e) return null; e.focus(); e.select();
      return {ro: e.readOnly, off: e.matches(':disabled'), focused: document.activeElement === e, picked: e.selectionEnd - e.selectionStart, len: e.value.length}; }""")
    ok(f and f["ro"] and not f["off"] and f["focused"] and f["picked"] == f["len"] > 0, "look-only: Firm name is read-only, not switched off: it takes focus and its text can be selected to copy (%s)" % f)
    go(pg, "goSettings('rates')")
    r = pg.evaluate("""() => { const b = [...document.querySelectorAll('#app button')].find(x => /Restore default rates/.test(x.innerText)); const i = document.querySelector('#app [data-statement] input');
      return {restoreOff: !!b && b.matches(':disabled'), boxRo: !!i && i.readOnly && !i.matches(':disabled')}; }""")
    ok(r["restoreOff"] and r["boxRo"], "look-only TDS rates: the rate boxes read-only (copyable), Restore default rates off (%s)" % r)
    pg.evaluate("() => { S.data[CID].parties = {p1: {id: 'p1', name: 'Kumar Rentals', pan: 'ABCPK1234F', ytd: {}}}; }")
    go(pg, "openCompany(CID); setTimeout(() => { S.partySel = null; S.tab = 'deductees'; render(); }, 300)", 1800)
    d = pg.evaluate("""() => { const sel = [...document.querySelectorAll('#app label')].find(l => /^Tax year/.test(l.innerText)); const s = sel && sel.querySelector('select');
      const btn = (t) => [...document.querySelectorAll('#app button')].find(x => x.innerText.trim() === t || x.getAttribute('aria-label') === t);
      const add = btn('Add supplier'), edit = btn('Edit Kumar Rentals'), sortb = document.querySelector('#app [data-list="suppliers"] thead button, #app [data-list="suppliers"] thead .colf');
      return {year: !!s && !s.matches(':disabled'), add: !!add && add.matches(':disabled'), edit: !!edit && !edit.matches(':disabled'), sort: !sortb || !sortb.matches(':disabled')}; }""")
    ok(d["year"] and d["add"] and d["edit"] and d["sort"], "look-only Suppliers: Tax year and the row's Edit still work, sort and filter too; Add supplier off (%s)" % d)
    try: pg.click('#app button[aria-label="Edit Kumar Rentals"]', timeout=3000); pg.wait_for_timeout(600)
    except Exception: pass
    ok(pg.evaluate("S.partySel") == "p1" and pg.locator("#app h2:has-text('Kumar Rentals')").count() > 0, "look-only: a row's Edit opens its detail to read")
    shot(pg, "ro-suppliers")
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
    tick = lambda: pg.check("#cbxCheck")
    # not shared, nothing pending: as before (the box offered, unticked)
    pg.evaluate(STUB, {"pend": 0, "shared": False, "sends": True}); pg.wait_for_timeout(400)
    ok("Sign out of FinCom?" in dlg() and checked() is False, "own computer: Sign out, remove-box unticked (%s)" % dlg()[:80])
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": False}, "own computer: signed out, the copy kept (%s)" % pg.evaluate("window.__so"))
    # shared, nothing pending: never ticked by itself (re-check of 39db839b7), and no claim that everything was sent
    pg.evaluate(STUB, {"pend": 0, "shared": True, "sends": True}); pg.wait_for_timeout(400)
    ok(checked() is False and "Everything made here" not in dlg(), "shared computer: the remove box is not ticked by itself, no claim made (%s)" % dlg()[:160])
    shot(pg, "signout-shared")
    tick(); pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(500)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": True}, "shared computer, ticked by the person, nothing at risk: signed out and removed (%s)" % pg.evaluate("window.__so"))
    # shared, 2 pending: said first, Send now; it sends, then the sign-out (box unticked)
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": True}); pg.wait_for_timeout(400)
    ok("2 changes" in dlg() and "not" in dlg() and btns()[-1] == "Send now" and pg.evaluate("window.__so") is None, "pending: said plainly, Send now first (%s · %s)" % (dlg()[:120], btns()))
    shot(pg, "signout-pending")
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(700)
    ok(pg.evaluate("window.__sent") >= 1 and "Sign out of FinCom?" in dlg() and checked() is False and "Still not sent" not in dlg(), "Send now: sent, then Sign out, the box unticked (%s)" % dlg()[:60])
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    # pending and the send fails: the sign-out says what is still not sent; Cancel keeps you signed in
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": False}); pg.wait_for_timeout(400)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(700)
    ok("Still not sent" in dlg() and checked() is False, "send failed: the sign-out lists what is still not sent, unticked (%s)" % dlg()[:160])
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") is None, "send failed, Cancel: still signed in, nothing removed")
    # pending, "Sign out, keep it here": signed out, never removed
    pg.evaluate(STUB, {"pend": 2, "shared": True, "sends": False}); pg.wait_for_timeout(400)
    pg.click('#confirmBox [data-cbx="alt"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") == {"m": "Signed out.", "clear": False}, "keep it here: signed out, the unsent work kept (%s)" % pg.evaluate("window.__so"))
    # pending, Cancel: nothing
    pg.evaluate(STUB, {"pend": 2, "shared": False, "sends": True}); pg.wait_for_timeout(400)
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__so") is None and pg.evaluate("window.__sent") == 0, "Cancel: still signed in, nothing sent")
    ok(not pg.errs, "no page errors (%s)" % pg.errs[:2])
    ctx.close()

    # the review of 5cbc3dfb1 (H1): what is not proven sent is never removed. Only the network is stood in for (Cloud.api,
    # the session); cloudChanges, BookItems, the bank and the sign-out are the app's own
    print("== SHELL-11 review: unsent work is never removed")
    NET = """(o) => { window.__net = o.net; Cloud.on = () => true; Cloud.st.firm = 'F1'; Cloud.st.mfa = null; Cloud.sess = () => ({access_token: 'A1', user_id: 'u1', email: 'o@example.test'});
      ['tdsdesk:keep', 'tdsdesk-test:keep'].forEach((k) => localStorage.setItem(k, o.shared ? '0' : '1'));
      Cloud.api = async (path, opt) => { if (window.__net !== 'on') throw new Error('Failed to fetch'); return /^rpc\//.test(path) ? {} : (opt && opt.method && opt.method !== 'GET') ? null : []; };
      window.__cleared = undefined; if (!window.__realClear) { window.__realClear = clearLocalCopy; window.clearLocalCopy = async (...a) => (window.__cleared = await window.__realClear(...a)); }
      window.signOutHere0 = window.signOutHere0 || signOutHere; }"""
    dlg = lambda: pg.evaluate("(document.querySelector('#confirmBox .cbx') || {}).innerText || ''")
    checked = lambda: pg.evaluate("(document.getElementById('cbxCheck') || {}).checked")
    has_alpha = lambda: pg.evaluate("Object.values(S.companies).some(c => /Alpha Traders/.test(c.name))")
    # (1) BookItems failing offline: sign-out never deletes it
    ctx, pg = page(br)
    pg.evaluate(NET, {"net": "on", "shared": True}); pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500)
    pg.evaluate(NET, {"net": "off", "shared": True})
    pg.evaluate("() => { const s = BookItems.st[CID] || (BookItems.st[CID] = {seq: 0, base: {}, chain: Promise.resolve()}); BookItems.schedule(CID); }"); pg.wait_for_timeout(4000)
    bi = pg.evaluate("(() => { const s = BookItems.st[CID] || {}; return {timer: !!s.timer, error: String(s.error || '')}; })()")
    pg.evaluate("doAct('signOutNow')"); pg.wait_for_timeout(1500)
    t = dlg()
    ok("not sent" in t.lower() and checked() is not True, "BookItems not sent (%s): sign-out says so first, nothing ticked to remove (%s)" % (bi, t[:140]))
    ok(pg.evaluate("clearLocalCopy().then(r => r)") is False and has_alpha(), "BookItems not sent: removing this computer's copy is refused, the work stays")
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    # a books push that failed (its error kept, as pushNow leaves it), the rest of the sync clean: still refused
    pg.evaluate("() => { Live.saved(); const s = BookItems.st[CID]; clearTimeout(s.timer); s.timer = null; s.error = 'Failed to fetch'; BookItems.push = async () => 0; }")
    w = pg.evaluate("unsentWork(false)")
    ok(any("1 client\u2019s books are not sent yet" in x["t"] for x in w) and pg.evaluate("clearLocalCopy().then(r => r)") is False and has_alpha(), "a books push that failed (Live saved): listed (%s) and removal refused" % w)
    ctx.close()
    # (2) client A's bank changed offline, then client B opened: cloudChanges no longer sees it; it is kept
    ctx, pg = page(br)
    pg.evaluate(NET, {"net": "on", "shared": True})
    pg.evaluate("() => { window.CID2 = Object.keys(S.companies).find(k => k !== CID); }")
    pg.evaluate("loadBank(CID, true)"); pg.wait_for_timeout(1200)
    pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500)
    pg.evaluate(NET, {"net": "off", "shared": True})
    pg.evaluate("() => { B().rules.push({id: 'r1', match: 'SWIGGY', ledger: 'Staff Welfare'}); saveBank({rules: true}); }"); pg.wait_for_timeout(2500)
    pg.evaluate("loadBank(CID2, true)"); pg.wait_for_timeout(1200)
    pg.evaluate(NET, {"net": "on", "shared": True}); pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500); pg.evaluate("cloudPushNow()"); pg.wait_for_timeout(1500)
    # the sync is clean now (nothing pending, Live saved): only A's bank, no longer held, is unsent
    seen = pg.evaluate("[cloudChanges().changes.length, Live.sv.state]")
    pg.evaluate("doAct('signOutNow')"); pg.wait_for_timeout(1500)
    t = dlg()
    ok(seen == [0, "saved"] and "1 bank statement or sales list changed here is not sent yet" in t and checked() is not True, "A's bank changed offline, B opened, the rest synced (cloudChanges, Live: %s): sign-out says A's bank is not sent (%s)" % (seen, t[:160]))
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("clearLocalCopy().then(r => r)") is False and has_alpha(), "only A's bank unsent: removing this computer's copy is refused")
    pg.evaluate(NET, {"net": "off", "shared": True})
    pg.evaluate("doAct('signOutNow')"); pg.wait_for_timeout(1500)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(3000)   # Send now, the network still off
    ok("Still not sent" in dlg() and checked() is False and pg.evaluate("window.__cleared") is None, "Send now offline: the sign-out lists it as still not sent, nothing removed (%s)" % dlg()[:120])
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(pg.evaluate("clearLocalCopy().then(r => r)") is False and has_alpha(), "A's bank not sent: removing this computer's copy is refused")
    # (3) everything sent: the box is ticked and the data is removed
    pg.evaluate(NET, {"net": "on", "shared": True})
    pg.evaluate("doAct('signOutNow')"); pg.wait_for_timeout(1500)
    if "Sign out of FinCom?" not in dlg(): pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(4000)   # Send now sends A's bank
    t = dlg(); shot(pg, "signout-all-sent")
    ok("Sign out of FinCom?" in t and checked() is False and "Still not sent" not in t, "everything sent: Sign out, the remove box not ticked by itself (shared computer) (%s)" % t[:120])
    pg.check("#cbxCheck")
    with pg.expect_navigation(timeout=15000):
        pg.click('#confirmBox [data-cbx="yes"]')
    pg.wait_for_timeout(1500); pg.evaluate(BOOT); pg.wait_for_timeout(800)
    ok(not has_alpha(), "everything sent: this firm's work removed from this computer (%d clients left)" % pg.evaluate("Object.keys(S.companies).length"))
    ctx.close()

    # the re-check of 39db839b7: documents, a statement left unsent when another is opened, and "Remove anyway"
    print("== SHELL-11 re-check: documents, statements, remove anyway")
    ctx, pg = page(br)
    pg.evaluate(NET, {"net": "on", "shared": True}); pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500); pg.evaluate("cloudPushNow()"); pg.wait_for_timeout(1200)
    pg.evaluate("() => { CloudDocs.queue.push({cid: CID, id: 'e1', file: new Blob(['x']), kind: 'bill', tries: 0}); }")
    w = [x["t"] for x in pg.evaluate("unsentWork(false)")]
    ok(any("1 document is still being uploaded" in x for x in w), "documents waiting to upload: listed before sign-out (%s)" % w)
    pg.evaluate("() => { CloudDocs.queue.length = 0; S.firm.cloudDocs = false; }")
    w = [x["t"] for x in pg.evaluate("unsentWork(false)")]
    ok(any("keeps documents on this computer only" in x and "removing deletes them" in x for x in w), "documents kept on this computer only (cloudDocs off): said (%s)" % w)
    pg.evaluate("() => { delete S.firm.cloudDocs; }")
    # statement X changed offline, statement Y opened, sync clean: X is still listed
    pg.evaluate("""async () => { const row = (id) => ({id, date: '2026-04-01', narr: 'UPI ' + id, debit: 100, credit: 0, balance: 1000, state: 'review'});
      const st = (id) => ({id, bank: 'ICICI', acctId: '', from: '2026-04-01', to: '2026-04-30', n: 2, fileName: id + '.xlsx'});
      await BankDB.set('stmts:' + CID, [st('X'), st('Y')]); await BankDB.set('stmt:' + CID + ':X', [row('x1'), row('x2')]); await BankDB.set('stmt:' + CID + ':Y', [row('y1'), row('y2')]);
      await loadBank(CID, true); await openStatement('X', true); }"""); pg.wait_for_timeout(800)
    pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500); pg.evaluate("cloudPushNow()"); pg.wait_for_timeout(1200)
    base = pg.evaluate("[cloudChanges().changes.length, unsentList()]")
    pg.evaluate(NET, {"net": "off", "shared": True})
    pg.evaluate("() => { const b = B(); b.rows[0].state = 'ready'; b.rows[0].ledger = 'Rent'; saveBank({rows: true}); }"); pg.wait_for_timeout(2500)
    pg.evaluate("openStatement('Y', true)"); pg.wait_for_timeout(800)
    pg.evaluate(NET, {"net": "on", "shared": True}); pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500); pg.evaluate("cloudPushNow()"); pg.wait_for_timeout(1200)
    xy = pg.evaluate("[cloudChanges().changes.length, Live.sv.state, unsentList()]")
    w = [x["t"] for x in pg.evaluate("unsentWork(false)")]
    ok(xy[0] == 0 and xy[1] == "saved" and ("bank:%s:X" % pg.evaluate("CID")) in xy[2] and any("bank statement" in x for x in w),
       "statement X changed offline, Y opened, synced (before %s; after %s): X still listed as not sent (%s)" % (base, xy, w))
    pg.evaluate("sendAllNow()"); pg.wait_for_timeout(5000)
    ok(not pg.evaluate("unsentList()") and pg.evaluate("S.bank.cur") == "Y", "Send now opens X, sends it, and Y is open again (%s, open %s)" % (pg.evaluate("unsentList()"), pg.evaluate("S.bank.cur")))
    # remove anyway: something not sent, the box ticked by the person: a second, plain warning naming it, then removed
    pg.evaluate(NET, {"net": "off", "shared": False})
    pg.evaluate("() => { const b = B(); b.rows[1].state = 'ready'; b.rows[1].ledger = 'Rent'; saveBank({rows: true}); BankDB.set('wrules:' + CID, [{id: 'w1', match: 'ZOMATO', ledger: 'Staff Welfare'}]); }"); pg.wait_for_timeout(2500)
    def to_warning():
        pg.evaluate("doAct('signOutNow')"); pg.wait_for_selector('#confirmBox h2:text-is("Work not sent yet")', timeout=20000)
        pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_selector('#confirmBox h2:text-is("Sign out of FinCom?")', timeout=20000)   # Send now, offline: nothing goes
        pg.check("#cbxCheck"); pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_selector('#confirmBox h2:text-is("Remove anyway?")', timeout=20000)
    to_warning()
    t = dlg(); okb = pg.evaluate("(document.querySelector('#confirmBox [data-cbx=yes]') || {}).innerText || ''"); shot(pg, "signout-remove-anyway")
    ok("Remove anyway?" in t and "bank statement" in t and "1 client\u2019s own bank rules" in t and okb.startswith("Remove anyway, discarding"), "ticked with work not sent: a second warning names it (%s · %s)" % (t.replace("\n", " ")[:220], okb))
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(500)
    ok(has_alpha() and pg.evaluate("window.__cleared") is None and not dlg(), "the warning's Cancel: still signed in, nothing removed")
    to_warning()
    with pg.expect_navigation(timeout=15000):
        pg.click('#confirmBox [data-cbx="yes"]')
    pg.wait_for_timeout(1500); pg.evaluate(BOOT); pg.wait_for_timeout(800)
    ok(not has_alpha(), "Remove anyway: removed as chosen (%d clients left)" % pg.evaluate("Object.keys(S.companies).length"))
    ctx.close()

    # before release (review of 690d154a5): documents counted by their own record; statements written in the background
    # or by Tally's read-back are noted; the dialog's count is the items it lists
    print("== SHELL-11 before release: documents' owners, background statements, counts")
    ctx, pg = page(br)
    pg.evaluate(NET, {"net": "on", "shared": False}); pg.evaluate("cloudSync(true)"); pg.wait_for_timeout(2500); pg.evaluate("cloudPushNow()"); pg.wait_for_timeout(1200)
    pg.evaluate("() => { window.CID2 = Object.keys(S.companies).find(k => k !== CID); }")
    d0 = pg.evaluate("docsNotUp()")
    pg.evaluate("""async () => { const f = new Blob(['%PDF']);
      await BankDB.set('stmts:' + CID2, [{id: 'S1', bank: 'ICICI', fileName: 's1.pdf', n: 0, docPath: 'F1/x/st-S1'}, {id: 'S2', bank: 'ICICI', fileName: 's2.pdf', n: 0}]);
      await BankDB.set('sales:' + CID2, [{id: 'V1', docPath: 'F1/x/sv-V1'}, {id: 'V2', docOf: 'V1'}]);
      await IDBStore.write([['file:' + CID2 + ':st:S1', f], ['file:' + CID2 + ':st:S2', f], ['file:' + CID2 + ':sv:V1', f]]); }""")
    d1 = pg.evaluate("docsNotUp()")
    ok(d0 == 0 and d1 == 1, "documents: an uploaded statement's and invoice's files are not counted, the statement never uploaded is (%d, then %d)" % (d0, d1))
    pg.evaluate("() => IDBStore.write([['file:' + CID2 + ':st:S1', null], ['file:' + CID2 + ':st:S2', null], ['file:' + CID2 + ':sv:V1', null]])")
    pg.evaluate("() => BankDB.set('stmts:' + CID2, [])")
    # a statement read in the background for a client not open, and one Tally read back for a statement not open, offline
    pg.evaluate(NET, {"net": "off", "shared": False})
    pg.evaluate("""async () => { const row = (id, x) => Object.assign({id, date: '2026-04-01', narr: 'UPI ' + id, debit: 100, credit: 0, balance: 1000, state: 'review'}, x || {});
      await bankFileAway(CID2, {id: 'Z', bank: 'HDFC', acctId: '', from: '2026-05-01', to: '2026-05-31', n: 1, fileName: 'hdfc-may.pdf'}, [row('z1')], {}, new File(['%PDF'], 'hdfc-may.pdf'));
      await BankDB.set('stmt:' + CID2 + ':W', [row('w1', {checking: true, state: 'sent'})]);
      await bankAfterCheck(CID2, 'W', {results: [{id: 'w1', ok: true, verified: true, guid: 'g1'}]}, 'T', null); }"""); pg.wait_for_timeout(800)
    marks = pg.evaluate("unsentList()")
    ok(("bank:%s:Z" % pg.evaluate("CID2")) in marks and ("bank:%s:W" % pg.evaluate("CID2")) in marks, "a statement read in the background, and Tally's read-back of one not open: both noted (%s)" % marks)
    pg.evaluate("() => { S.firm.cloudDocs = false; }")
    pg.evaluate("doAct('signOutNow')"); pg.wait_for_selector('#confirmBox h2:text-is("Work not sent yet")', timeout=20000)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_selector('#confirmBox h2:text-is("Sign out of FinCom?")', timeout=20000)
    pg.check("#cbxCheck"); pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_selector('#confirmBox h2:text-is("Remove anyway?")', timeout=20000)
    shot(pg, "signout-remove-anyway-counts")
    r = pg.evaluate("""() => { const lis = [...document.querySelectorAll('#confirmBox li')].map(l => l.innerText.trim());
      return {lis, text: document.querySelector('#confirmBox .cbx').innerText, ok: document.querySelector('#confirmBox [data-cbx=yes]').innerText.trim()}; }""")
    import re as _re
    total = sum(int(_re.match(r"(\d+)", x).group(1)) for x in r["lis"] if _re.match(r"(\d+)", x))
    m = _re.search(r"discarding (\d+) item", r["ok"])
    ok("hdfc-may.pdf" in r["text"] and "bank statement W" in r["text"], "the ticked Remove names the background statement and the read-back one (%s)" % r["text"].replace("\n", " ")[:260])
    ok(all(_re.match(r"\d+ ", x) for x in r["lis"]) and m and int(m.group(1)) == total, "Discarding N = the items listed (%s = %s)" % (r["ok"], r["lis"]))
    ok(not any("keeps documents on this computer only" in x for x in r["lis"]) and "keeps documents on this computer only" in r["text"], "the documents-on-this-computer line is a warning, not a counted item")
    pg.click('#confirmBox [data-cbx="no"]'); pg.wait_for_timeout(300)
    ok(has_alpha() and pg.evaluate("window.__cleared") is None, "Cancel: nothing removed")
    ctx.close(); br.close()
print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
