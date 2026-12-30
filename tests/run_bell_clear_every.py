"""python3 run_bell_clear_every.py - the bell's Clear all leaves nothing that can be cleared (the owner, 30-Dec-2026:
"notification is not working as it should be... 4 notification remained and it did not delete..").
Every notification in the bell has a Clear, or says why it stays ("Needs your answer", with its buttons): "entries may have been renumbered", the meeting, the "happened by itself" note each have a Clear and go with Clear all;
the ledger-drop question, a held posting and an access ask stay, marked. Cleared, a notification stays cleared on the next poll and
after a reload (read back from the cloud); something NEW (another ask, a renumber from another day) shows.
Offline; FinCom's cloud made up in the page. Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bell_clear_every.py"""
import os, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8427), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the firm's cloud as the bell reads it: one summary, a pending ledger drop, a renumber, an access ask, a held posting
CLOUD = """(db) => { window.__db = db || []; const now = new Date().toISOString();
  window.__asks = [{id: 71, user_id: "u-2", client_id: "C1", asked_at: now}];
  window.__held = [{id: 81, client_id: "C1", company: "ZZ CO", n: 2, created_by: "u-2", created_at: now, access_held_at: now, access_held_why: "No longer has the client"}];
  window.__renum = [{key: "renumber|ZZ CO", kind: "renumber", cid: "C1", company: "ZZ CO", day: "2026-12-01", days: ["2026-12-01"], n: 4, pc: "OFFICE", text: "4 entries may have been renumbered in ZZ CO"}];
  S.companies = Object.assign(S.companies || {}, {C1: {id: "C1", name: "ZZ CO"}});
  S.account = Object.assign({}, S.account || {}, {me: {user_id: "u-1", role: "owner"}, firm: {balance: 1000, warn_at: 0}});
  S.storeKind = "db";
  Cloud.on = () => true; Cloud.st.firm = "f-1"; Cloud.st.email = "me@zz.test"; Cloud.st.error = null;
  Cloud.st.members = [{user_id: "u-1", email: "me@zz.test", name: "Me", role: "owner"}, {user_id: "u-2", email: "staff@zz.test", name: "Ravi", role: "staff", active: true}];
  Cloud.sess = () => ({user_id: "u-1", user: {id: "u-1"}});
  Cloud.api = async (path) => { path = String(path);
    if (/flags_for_me/.test(path)) return {subusers: true};
    if (/^access_asks/.test(path)) return window.__asks.slice();
    if (/^tally_post_jobs/.test(path)) return window.__held.slice();
    return []; };
  TCloud.on = () => true; (TCloud.pane = TCloud.pane || {}).bridgeAlertsAt = Date.now() + 864e5;
  Rec.firm = () => "f-1"; Rec.gapsOf = () => ({byClient: {}}); Rec.silentOf = () => []; Rec.unkGroups = () => [];
  Rec.renumberNeeds = () => window.__renum.slice(); AlertHub.waitingRows = () => [];
  Rec.alertsOf = () => [{id: 501, kind: "summary", client_id: "C1", words: "Today: 9 lines applied", at: now, data: {}},
    {id: 502, kind: "summary", client_id: "C1", book_id: "b1", words: "ZZ CO: Tally lists 40 ledgers, 9 fewer than before", at: now, data: {what: "ledger_drop", state: "pending", drop: 9, names: ["Old ledger"]}}];
  Rec.alertRead = async () => {}; if (typeof FCTell === "object") FCTell.bell = () => [];
  window.fcNotInTally = () => [];
  window.__qat = window.__qat || Date.now(); S.quiet = {text: "Audit ran on its own: 3 findings.", at: window.__qat};
  AlertClear.rpc = async (fn, a) => {
    if (fn === "alert_dismiss"){ const b = "b" + (window.__db.length + 1); a.p_items.forEach(x => window.__db.push({key: x.key, fp: x.fp, batch: b})); return {ok: true, batch: b, n: a.p_items.length}; }
    if (fn === "alert_dismissals_list") return window.__db.map(r => Object.assign({}, r));
    return {ok: true}; };
  AlertClear.reset(); try { Object.keys(localStorage).filter(k => /^fincom:alert/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e){}
  S.alertsOpen = true; render(); return true; }"""
ITEMS = """() => [...document.querySelectorAll("[data-alerts-panel] li.al-item")].map(li => ({
  text: li.querySelector("[data-alert-text]") ? li.querySelector("[data-alert-text]").innerText : "",
  clear: !!li.querySelector("[data-alert-clear]"), need: li.querySelector("[data-alert-need]") ? li.querySelector("[data-alert-need]").innerText : "",
  acts: li.querySelectorAll("[data-alert-act], [data-ledger-drop-confirm], [data-ledger-drop-keep]").length }))"""
def open_page(pg, db=None):
    pg.goto("http://localhost:8427/"); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(800)
    pg.evaluate(CLOUD, db); pg.wait_for_timeout(1500)   # Sub.jsx and notInTally.js fetched, the asks read
    pg.evaluate("() => { window.fcNotInTally = () => []; render(); }"); pg.wait_for_timeout(400)
def poll(pg):
    pg.evaluate("async () => { AlertClear.st.at = 0; AlertClear.rowsNow(); await AlertClear.load(); window.fcNotInTally = () => []; render(); }"); pg.wait_for_timeout(600)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1280, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    open_page(pg)
    it = pg.evaluate(ITEMS)
    print("  bell:", [(x["text"][:40], x["clear"], x["need"]) for x in it])
    ok(len(it) >= 6, "the bell lists every source (%d items)" % len(it))
    ok(all(x["clear"] or x["need"] for x in it), "every notification has a Clear, or says why it stays (%s)" % [x["text"][:30] for x in it if not (x["clear"] or x["need"])])
    ok(all(x["acts"] for x in it if x["need"]), "what stays has its own buttons to answer it")
    pg.evaluate("() => document.querySelector('[data-alerts-clear-all]').click()"); pg.wait_for_timeout(800)
    left = pg.evaluate(ITEMS)
    ok(all(x["need"] and not x["clear"] for x in left), "Clear all: nothing that can be cleared is left (%s)" % [x["text"][:30] for x in left if not x["need"]])
    ok(sorted(x["text"][:6] for x in left) == sorted(["ZZ CO:", "2 entr", "Ravi a"]), "… only the ledger question, the held posting and the access ask stay, marked (%s)" % [x["text"][:30] for x in left])
    ok(pg.locator("[data-alerts-clear-all]").count() == 0, "… and Clear all is not offered when nothing more can be cleared")
    poll(pg)
    ok(len(pg.evaluate(ITEMS)) == len(left), "the next poll: nothing cleared comes back")
    db = pg.evaluate("window.__db")
    qat = pg.evaluate("window.__qat"); open_page(pg, db); pg.evaluate("(t) => { S.quiet.at = t; render(); }", qat); poll(pg)
    ok(len(pg.evaluate(ITEMS)) == len(left), "after a reload (read back from the cloud): nothing cleared comes back")
    pg.evaluate("""() => { window.__asks.push({id: 72, user_id: "u-2", client_id: "C1", asked_at: new Date().toISOString()});
      window.__renum = [Object.assign({}, window.__renum[0], {days: ["2026-12-01", "2026-12-20"]})]; S.quiet = {text: "Bank read on its own.", at: Date.now() + 1}; return true; }""")
    pg.evaluate("() => { window.FCSubBell && window.FCSubBell(); }"); pg.wait_for_timeout(300)
    # the asks are read again (Sub.jsx reads at most once a minute; the Tally page opened forces it)
    pg.evaluate("() => { if (typeof CloudJobs === 'object') CloudJobs.at = Date.now(); render(); }"); pg.wait_for_timeout(1200)
    now = [x["text"] for x in pg.evaluate(ITEMS)]
    ok(any("renumbered" in t for t in now), "a NEW renumber (a later day, the first day the same) shows")
    ok(any("Bank read on its own" in t for t in now), "a NEW 'happened by itself' note shows")
    ok(sum("asks for access" in t for t in now) == 2, "a NEW access ask shows, beside the one waiting (%s)" % [t[:30] for t in now])
    # phone width: the marked items and Clear inside the screen
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(400)
    over = pg.evaluate("() => [...document.querySelectorAll('[data-alerts-panel] [data-alert-need], [data-alerts-panel] [data-alert-clear]')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length")
    ok(over == 0, "phone (390 px): every Clear and 'Needs your answer' inside the screen")
    ok(not errors, "no page errors %s" % errors[:3])
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
