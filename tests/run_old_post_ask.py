"""python3 run_old_post_ask.py - a posting waiting 12 hours asks a person (next-fix-cloud3, migration 228; the owner: "Yes,
it should ask..ideally it should not stop"). FinCom's cloud does not hand such a posting to FinCom Bridge until a person
says so; the Post page shows one plain line for it, "Waiting since 23-Nov 14:10 — post it now?", with Post now and Cancel
(app/src/parts/OldPostAsk.jsx). Made-up data only; FinCom's cloud stubbed in the page. Checked:
  1. no held posting: no line, the page as before; the read asks only for postings held by 228's rule (waiting, older than
     12 hours, never handed out, no attempts, not confirmed) of this client
  2. a held posting: one line in those words (India time), two buttons; nothing else of the page changes
  3. Post now: tally_post_confirm_old(job, true), the line goes, said in a toast; Cancel: (job, false), the same
  4. a cloud without 228 (the column missing: the read fails): no line, no error
  5. nothing asked of Tally or FinCom Bridge
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8973 python3 run_old_post_ask.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8973)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CO = "ZZ Test Old Ask Traders"
# FinCom's cloud: the held postings in window.__held (null: the read fails as on a cloud without 228), every call recorded
STUB = """(co) => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.__rest = []; window.__rpc = []; window.__bcalls = []; window.__held = [];
  Bridge.on = () => true; Bridge.up = () => false; Bridge.call = async (url) => { window.__bcalls.push(String(url)); throw {message: "not stubbed"}; };
  window.ensureTallyCompany = async () => co; window.syncLedgersFromTally = async () => true; window.postReconcile = () => 0; window.autoPostTo = async () => {};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  TCloud.restAll = async (path) => { window.__rest.push(String(path));
    if (/^tally_post_jobs\\?select=id,created_at&/.test(path)) { if (window.__held === null) throw new Error('column tally_post_jobs.confirmed_at does not exist'); return window.__held.slice(); }
    return []; };
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]); if (fn === "tally_post_confirm_old") { window.__held = window.__held.filter(j => j.id !== args.p_job); return {ok: true, state: args.p_go ? "confirmed" : "cancelled"}; } return {ok: true}; };
  Cloud.api = async () => []; }"""
NEWCO = """async (co) => {
  const c = newCompany({name: "ZZ Test Old Ask", gstin: "09AANFZ3202D1ZR"}); c.tallyName = co;
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  choiceConfirm(c, "postTo", co);
  await openCompany(c.id); refreshStats(c.id); goStep("post", "bills"); render(); return c.id; }"""
# a fresh read: the cache keyed by the list of postings (CloudJobs.at) is moved on
AGAIN = "() => { if (typeof CloudJobs === 'object') CloudJobs.at = Date.now() + Math.random(); render(); }"
PAGE = "() => { const p = document.querySelector('[data-post-page]'); if (!p) return ''; const c = p.cloneNode(true); c.querySelectorAll('[data-old-post]').forEach(x => x.remove()); return c.innerText; }"

with sync_playwright() as p:
    br = p.chromium.launch()
    A = br.new_page(viewport={"width": 1280, "height": 900}); A.on("pageerror", lambda e: errors.append(str(e)))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(600)
    A.evaluate(STUB, CO)
    cid = A.evaluate(NEWCO, CO); A.wait_for_timeout(1500)
    ok(A.locator("[data-post-page]").count() == 1, "the Post page is open")

    print("1. no held posting")
    A.evaluate(AGAIN); A.wait_for_timeout(800)
    reads = [x for x in A.evaluate("() => window.__rest") if x.startswith("tally_post_jobs?select=id,created_at&")]
    ok(A.locator("[data-old-post]").count() == 0, "no line")
    want = ["client_id=eq." + cid, "status=eq.waiting", "confirmed_at=is.null", "taken_by=is.null", "taken_at=is.null", "first_taken_at=is.null", "or=(attempts.is.null,attempts.eq.0)", "created_at=lt."]
    ok(len(reads) >= 1 and all(w in reads[-1] for w in want), "the read asks for 228's held postings of this client (%s)" % (reads[-1:] or reads))
    import urllib.parse, datetime
    lt = urllib.parse.unquote(reads[-1].split("created_at=lt.")[1].split("&")[0]) if reads else ""
    age = (datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(lt.replace("Z", "+00:00"))).total_seconds() / 3600 if lt else 0
    ok(11.9 < age < 12.1, "made more than 12 hours ago (%.2f h)" % age)
    before = A.evaluate(PAGE)

    print("2. a held posting: one plain line")
    # made 23-Nov-2026 14:10 India time (08:40 UTC)
    A.evaluate("() => { window.__held = [{id: '00000001-0000-0000-0000-0000000000a1', created_at: '2026-11-23T08:40:00+00:00'}]; }")
    A.evaluate(AGAIN); A.wait_for_timeout(800)
    line = A.locator("[data-old-post]")
    ok(line.count() == 1, "one line (%d)" % line.count())
    txt = line.first.inner_text() if line.count() else ""
    ok(txt.startswith("Waiting since 23-Nov 14:10 — post it now?"), "in those words (%r)" % txt)
    ok(A.locator("[data-old-post] button").all_inner_texts() == ["Post now", "Cancel"], "two buttons: Post now, Cancel (%s)" % A.locator("[data-old-post] button").all_inner_texts())
    ok(A.evaluate(PAGE) == before, "nothing else of the page changes")
    print("3. Post now, Cancel")
    A.locator("[data-old-post-go]").first.click(); A.wait_for_timeout(800)
    rpc = [x for x in A.evaluate("() => window.__rpc") if x[0] == "tally_post_confirm_old"]
    ok(rpc == [["tally_post_confirm_old", {"p_job": "00000001-0000-0000-0000-0000000000a1", "p_go": True}]], "Post now: the cloud told (%s)" % rpc)
    ok(A.locator("[data-old-post]").count() == 0 and "goes to Tally" in (A.evaluate("() => window.__toasts.slice(-1)[0]") or ""), "the line goes; said (%s)" % A.evaluate("() => window.__toasts.slice(-1)[0]"))
    A.evaluate("() => { window.__held = [{id: '00000002-0000-0000-0000-0000000000a2', created_at: '2026-12-01T18:35:00+00:00'}]; window.__rpc = []; }")
    A.evaluate(AGAIN); A.wait_for_timeout(800)
    txt = A.locator("[data-old-post]").first.inner_text() if A.locator("[data-old-post]").count() else ""
    ok(txt.startswith("Waiting since 02-Dec 00:05 — post it now?"), "the date in India time (%r)" % txt)
    if os.environ.get("SHOTS"):
        os.makedirs(os.environ["SHOTS"], exist_ok=True); A.locator("[data-old-post]").first.scroll_into_view_if_needed(); A.screenshot(path=os.path.join(os.environ["SHOTS"], "old-post-ask.png"))
    A.locator("[data-old-post-cancel]").first.click(); A.wait_for_timeout(800)
    rpc = [x for x in A.evaluate("() => window.__rpc") if x[0] == "tally_post_confirm_old"]
    ok(rpc == [["tally_post_confirm_old", {"p_job": "00000002-0000-0000-0000-0000000000a2", "p_go": False}]], "Cancel: the cloud told (%s)" % rpc)
    ok(A.locator("[data-old-post]").count() == 0 and "Cancelled" in (A.evaluate("() => window.__toasts.slice(-1)[0]") or ""), "the line goes; said (%s)" % A.evaluate("() => window.__toasts.slice(-1)[0]"))
    print("4. a cloud without 228")
    A.evaluate("() => { window.__held = null; }"); A.evaluate(AGAIN); A.wait_for_timeout(800)
    ok(A.locator("[data-old-post]").count() == 0 and A.evaluate(PAGE) == before, "no line; the page as before")
    print("5. nothing asked of Tally or FinCom Bridge")
    ok(A.evaluate("() => window.__bcalls") == [], "no call to the bridge (%s)" % A.evaluate("() => window.__bcalls"))
    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
