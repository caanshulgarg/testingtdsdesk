"""python3 run_handover_ask.py - the owner's one word for a posting another computer of the firm could finish (next-handover,
review of 8880c3ee6, B1 and B2; app/src/parts/HandoverAsk.jsx). FinCom's cloud moves a posting stuck on the computer that
started it by itself only when that computer is heard from and has had Tally closed (or the company not open) for 30
minutes, and the other computer reads the company from the same network folder; otherwise it asks the owner
(tally_post_jobs.timing.handoverNeed). Made-up data only; FinCom's cloud stubbed in the page. Checked:
  1. nothing asked: no line, the page as before
  2. the computer that started it not heard from: one plain line, one button "That computer is no longer used: let another
     computer of the firm finish this posting"; no computer and no Windows user named
  3. the same books not known (another folder): its own words and button; both: both said
  4. the owner presses it: tally-ingest "handover_ok" with the posting's id and the time of the ask shown (re-review 1: the
     cloud takes the click only for the ask it makes now); then the line says who said so and when, good for 2 hours
  4b. (re-review 1) the owner's word older than 2 hours: asked again; an ask made before the posting was last taken (a
     stall that ended): not shown
  5. not the owner (staff): the words, no button ("Only the firm's owner ...")
  6. nothing asked of Tally or FinCom Bridge; no page errors
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8974 python3 run_handover_ask.py (SHOTS=<folder>: a picture,
device scale 2)"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8974)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CO = "ZZ Test Heron Traders"
STUB = """(co) => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.__rest = []; window.__up = []; window.__bcalls = []; window.__ho = [];
  Bridge.on = () => true; Bridge.up = () => false; Bridge.call = async (url) => { window.__bcalls.push(String(url)); throw {message: "not stubbed"}; };
  window.ensureTallyCompany = async () => co; window.syncLedgersFromTally = async () => true; window.postReconcile = () => 0; window.autoPostTo = async () => {};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  TCloud.restAll = async (path) => { window.__rest.push(String(path)); if (/^tally_post_jobs\\?select=id,company,timing,taken_at&/.test(path)) return window.__ho.slice(); return []; };
  TCloud.rpc = async () => ({ok: true});
  TCloudUp.post = async (body, who) => { window.__up.push([body, who]);
    if (body.kind === "handover_ok") { const j = window.__ho.find(x => x.id === body.id); window.__okAt = new Date(Date.now() - 60000).toISOString(); j.timing.handoverOk = {by: "u-owner-zz", at: window.__okAt, bridge: j.timing.handoverNeed.bridge, why: j.timing.handoverNeed.why}; }
    return {ok: true}; };
  S.account = Object.assign({}, S.account || {}, {me: {user_id: "u-owner-zz", role: "owner"}});
  Cloud.api = async () => []; }"""
NEWCO = """async (co) => {
  const c = newCompany({name: "ZZ Test Heron", gstin: "09AANFZ3202D1ZR"}); c.tallyName = co;
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  choiceConfirm(c, "postTo", co);
  await openCompany(c.id); refreshStats(c.id); goStep("post", "bills"); render(); return c.id; }"""
AGAIN = "() => { if (typeof CloudJobs === 'object') CloudJobs.at = Date.now() + Math.random(); if (window.FCHandoverAsk) { window.FCHandoverAsk.at = {}; window.FCHandoverAsk.seen = {}; } render(); }"
PAGE = "() => { const p = document.querySelector('[data-post-page]'); if (!p) return ''; const c = p.cloneNode(true); c.querySelectorAll('[data-handover-ask],[data-handover-ok]').forEach(x => x.remove()); return c.innerText; }"
NEED = lambda jid, why: "() => { window.__ho = [{id: '%s', company: '%s', timing: {handoverNeed: {at: '2026-12-17T04:00:00Z', bridge: 'go-aaaa00000001', why: %s}}}]; }" % (jid, CO, why)

with sync_playwright() as p:
    br = p.chromium.launch()
    A = br.new_page(viewport={"width": 1100, "height": 700}, device_scale_factor=2); A.on("pageerror", lambda e: errors.append(str(e)))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(600)
    A.evaluate(STUB, CO)
    cid = A.evaluate(NEWCO, CO); A.wait_for_timeout(1500)
    ok(A.locator("[data-post-page]").count() == 1, "the Post page is open")

    print("1. nothing asked")
    A.evaluate(AGAIN); A.wait_for_timeout(800)
    reads = [x for x in A.evaluate("() => window.__rest") if x.startswith("tally_post_jobs?select=id,company,timing,taken_at&")]
    ok(A.locator("[data-handover-ask],[data-handover-ok]").count() == 0, "no line")
    ok(len(reads) >= 1 and all(w in reads[-1] for w in ["client_id=eq." + cid, "status=eq.waiting", "taken_by=not.is.null"]), "the read asks for this client's waiting postings (%s)" % reads[-1:])
    before = A.evaluate(PAGE)

    print("2. the computer that started it not heard from")
    A.evaluate(NEED("00000001-0000-0000-0000-0000000000b1", "['silent']")); A.evaluate(AGAIN); A.wait_for_timeout(800)
    box = A.locator("[data-handover-ask]")
    txt = box.first.inner_text() if box.count() else ""
    ok(box.count() == 1 and "has not been heard from" in txt and "off the internet" in txt and CO in txt, "one plain line (%r)" % txt)
    btn = A.locator("[data-handover-go]").all_inner_texts()
    ok(btn == ["That computer is no longer used: let another computer of the firm finish this posting"], "one button in plain words (%s)" % btn)
    ok(not any(w in txt for w in ("PC-", "\\\\", "go-aaaa")), "no computer, Windows user or bridge named")
    ok(A.evaluate(PAGE) == before, "nothing else of the page changes")
    if os.environ.get("SHOTS"):
        os.makedirs(os.environ["SHOTS"], exist_ok=True); box.first.scroll_into_view_if_needed()
        A.screenshot(path=os.path.join(os.environ["SHOTS"], "handover-ask-silent.png"))

    print("3. the same books not known; both")
    A.evaluate(NEED("00000001-0000-0000-0000-0000000000b2", "['place']")); A.evaluate(AGAIN); A.wait_for_timeout(800)
    txt = A.locator("[data-handover-ask]").first.inner_text() if A.locator("[data-handover-ask]").count() else ""
    ok("same books" in txt and "copy or a backup" in txt and A.locator("[data-handover-go]").all_inner_texts() == ["That computer's Tally has the same books: let it finish this posting"], "another folder (%r)" % txt)
    A.evaluate(NEED("00000001-0000-0000-0000-0000000000b3", "['silent', 'place']")); A.evaluate(AGAIN); A.wait_for_timeout(800)
    txt = A.locator("[data-handover-ask]").first.inner_text() if A.locator("[data-handover-ask]").count() else ""
    ok("not been heard from" in txt and "same books" in txt, "both said (%r)" % txt)
    if os.environ.get("SHOTS"): A.screenshot(path=os.path.join(os.environ["SHOTS"], "handover-ask-both.png"))

    print("4. the owner presses it")
    A.locator("[data-handover-go]").first.click(); A.wait_for_timeout(1000)
    up = [x for x in A.evaluate("() => window.__up") if x[0].get("kind") == "handover_ok"]
    ok(len(up) == 1 and up[0][0] == {"kind": "handover_ok", "id": "00000001-0000-0000-0000-0000000000b3", "at": "2026-12-17T04:00:00Z"} and up[0][1] == {"client": cid}, "tally-ingest told: the posting's id and the time of the ask shown (%s)" % up)
    A.evaluate(AGAIN); A.wait_for_timeout(800)
    said = A.locator("[data-handover-ok]").first.inner_text() if A.locator("[data-handover-ok]").count() else ""
    when = A.evaluate("() => { const d = new Date(Date.parse(window.__okAt) + 19800000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '-' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getUTCMonth()] + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }")
    ok(A.locator("[data-handover-ask]").count() == 0 and ("you said so on " + when + " (good for 2 hours)") in said and "checked in Tally" in said, "then who said so and when, good for 2 hours (%r)" % said)
    if os.environ.get("SHOTS"): A.screenshot(path=os.path.join(os.environ["SHOTS"], "handover-ask-done.png"))

    print("4b. the word run out; an ask from before the posting was last taken")
    A.evaluate("() => { window.__ho[0].timing.handoverOk.at = new Date(Date.now() - 2 * 3600000 - 60000).toISOString(); }"); A.evaluate(AGAIN); A.wait_for_timeout(800)
    ok(A.locator("[data-handover-ok]").count() == 0 and A.locator("[data-handover-ask]").count() == 1, "the owner's word older than 2 hours: asked again")
    A.evaluate(NEED("00000001-0000-0000-0000-0000000000b5", "['silent']"))
    A.evaluate("() => { window.__ho[0].taken_at = '2026-12-17T04:10:00Z'; }"); A.evaluate(AGAIN); A.wait_for_timeout(800)
    ok(A.locator("[data-handover-ask],[data-handover-ok]").count() == 0, "an ask from before the posting was taken again: not shown")

    print("5. not the owner")
    A.evaluate("() => { S.account.me = {user_id: 'u-staff-zz', role: 'staff'}; }")
    A.evaluate(NEED("00000001-0000-0000-0000-0000000000b4", "['silent']")); A.evaluate(AGAIN); A.wait_for_timeout(800)
    txt = A.locator("[data-handover-ask]").first.inner_text() if A.locator("[data-handover-ask]").count() else ""
    ok(A.locator("[data-handover-go]").count() == 0 and "Only the firm's owner" in txt, "the words, no button (%r)" % txt)

    print("6. nothing asked of Tally or FinCom Bridge")
    ok(A.evaluate("() => window.__bcalls") == [], "no call to the bridge (%s)" % A.evaluate("() => window.__bcalls"))
    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
