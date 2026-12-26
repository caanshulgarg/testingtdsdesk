"""python3 run_post_send_again.py - a posting FinCom's cloud failed because it waited over 6 hours for a FinCom Bridge that
was off (assistant-night's postings sweep, server/assistant-night/postsweep.js; next-fix-stuck-postings):
  1. Post to Tally › Errors says the sweep's plain words ("FinCom Bridge was off for over 6 hours, so this was not posted.
     Send it again when the bridge is on."), never "Tally said";
  2. its button is Send again, and it queues the same posting again (tally_post_enqueue with the posting's id, no
     payload: the existing Retry); the row then waits for Tally;
  3. a posting failed for another reason keeps Post again;
  4. Home names the client: "N entries for <client> were not posted: Tally could not be reached for over 6 hours." and its
     link opens that client's Post to Tally › Errors; a dismissed posting is not counted;
  5. no computer or Windows user on either page.
Offline, made-up company and postings. Run on the React build:
TDSDESK_SITE=../app/dist-test python3 run_post_send_again.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
PORT = int(os.environ.get("PW_PORT") or 8957)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test")))
H.func.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CO = "Demo Traders Pvt Ltd"
WORDS = "Tally could not be reached for over 6 hours (FinCom Bridge off, or the company not open in Tally), so this was not posted. Send it again once both are on."
J1, J2, J3 = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"
SETUP = """([co, words, j1, j2, j3]) => {
  const a = newCompany({name: co, gstin: "07AAACD1234E1Z5"}); S.companies[a.id] = a;
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const ids = (p, n) => Array.from({length: n}, (_, i) => p + i);
  TLight.st.devs = [{id: "dev-demo", name: "PC-DEMO1 · DEMO\\\\asha", info: {computer: "PC-DEMO1", beat: {at: ago(60 * 30)}, bridges: {}}}]; TLight.st.at = Date.now();
  const job = (id, msg, n, o) => Object.assign({id, client_id: a.id, company: co, status: "failed", n, done: 0, created_at: ago(60 * 30), updated_at: ago(5), target_bridge: null, taken_by: null,
    message: msg, entry_ids: ids("ent-" + id.slice(0, 4) + "-", n), items: ids("ent-" + id.slice(0, 4) + "-", n).map((x) => ({id: x, kind: "voucher", state: "waiting"})), results: []}, o || {});
  CloudJobs.list = [job(j1, words, 3), job(j2, "This posting was meant for another Tally computer", 1),
                    job(j3, words, 2, {dismissed_at: ago(1), client_id: "another-client"})];
  CloudJobs.at = Date.now(); CloudJobs.load = async () => {};
  TCloud.on = () => true; window.canPostTally = () => true;
  window.__t = []; const t0 = window.toast; window.toast = (m) => { window.__t.push(String(m)); return t0 && t0(m); };
  window.__rpc = []; TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]); if (fn === "tally_post_enqueue") { const j = CloudJobs.list.find((x) => x.id === args.p_id); if (j) Object.assign(j, {status: "waiting", message: "Retry: waiting for the Tally computer", updated_at: new Date().toISOString(), attempts: 1}); return {ok: true, id: args.p_id, retry: true}; } return {ok: true}; };
  return a.id; }"""
TXT = "() => document.querySelector('#app').innerText"
NAMES = ["PC-DEMO1", "asha", "DEMO\\", "go-demo11"]
named = lambda t: [n for n in NAMES if n in t]

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1366, "height": 768})
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(800)
    cid = pg.evaluate(SETUP, [CO, WORDS, J1, J2, J3]); pg.wait_for_timeout(300)

    print("4. Home: the client named, with its link")
    pg.evaluate("() => { S.coId = null; navHome('today'); render(); }"); pg.wait_for_timeout(1200)
    home = pg.locator("[data-home-off-failed]")
    ht = home.first.inner_text() if home.count() else ""
    ok(home.count() == 1, "one line for the client (%d)" % home.count())
    ok(ht.startswith("3 entries for " + CO + " were not posted: Tally could not be reached for over 6 hours."), "the line: %r" % ht)
    ok("See them and send again" in ht, "its link: %r" % ht)
    ok(not named(pg.evaluate(TXT)), "no computer or login on Home (%s)" % named(pg.evaluate(TXT)))
    pg.locator("[data-home-off-failed-go]").first.click(); pg.wait_for_timeout(1800); pg.evaluate("render()"); pg.wait_for_timeout(600)
    ok(pg.evaluate("() => S.coId") == cid and pg.evaluate("(c) => (S.postTabs || {})[c]", cid) == "errors", "the link opens the client's Post to Tally › Errors")

    print("1. Post to Tally: the plain words, never Tally said")
    txt = pg.evaluate(TXT)
    ok(WORDS in txt, "the sweep's words on the row")
    ok("Tally said: FinCom Bridge" not in txt, "never \"Tally said\"")
    ok(pg.evaluate("(w) => postReasonFor(w).id", WORDS) == "bridgeoff", "the reasons table knows the words")
    ok(not named(txt), "no computer or login on Post to Tally (%s)" % named(txt))
    # (next-fix-tally-audit, TALLY-01/04) the sweep's real reasons: known, plain, Send again; a stuck one: look in Tally first
    NEW = ["Posting into Tally is not allowed for this posting now: the company isn't linked to a Tally company yet: an owner must choose it on the Tally page. Nothing was posted; send it again after that.",
           "Not posted: for over 6 hours the company " + CO + " was not open in Tally on any computer with FinCom Bridge. Send it again once it is open.",
           "Not posted: for over 6 hours the Tally computer was off (FinCom Bridge off, last heard 11-Dec-2026 09:00 IST). Send it again once it is on with " + CO + " open in Tally."]
    for w in NEW:
        r = pg.evaluate("(w) => { const r = postReasonFor(w); return [r.id, r.again, r.reason, r.fix, FCOffFailed({status: 'failed', message: w})]; }", w)
        ok(r[0] == "bridgeoff" and r[1] is True and r[4] is True and not r[2].startswith("Tally said") and r[3].startswith("Send it again"), "known, Send again: %r" % r)
    ok(pg.evaluate("(w) => postReasonFor(w).reason", NEW[0]) == "Posting into Tally is not allowed for this posting now: the company isn't linked to a Tally company yet: an owner must choose it on the Tally page", "the reason in full")
    STUCK = "Stopped waiting on 26-Dec-2026 20:00 IST (nothing happened since 23-Nov-2026 15:51 IST): 231 of 674 entries are in Tally; the other 443 were not finished: the company " + CO + " was not open in Tally. Look in Tally before you send them again: mark posted what is there, then send the rest again."
    r = pg.evaluate("(w) => { const r = postReasonFor(w); return [r.id, r.again, r.reason, FCOffFailed({status: 'failed', message: w})]; }", STUCK)
    ok(r[0] == "stuckstop" and r[1] is False and r[2].endswith("was not open in Tally") and r[3] is False, "a stuck posting: look in Tally first, no Send again: %r" % r)
    if os.environ.get("TDSDESK_SHOTS"): pg.screenshot(path=os.environ["TDSDESK_SHOTS"] + "/post-send-again.png", full_page=True)

    print("2/3. Send again for the sweep's postings, Post again for the others")
    sa = pg.locator("#app [data-send-again]")
    ok(sa.count() == 3 and all(t.strip() == "Send again" for t in sa.all_inner_texts()), "Send again on each of its 3 entries (%d: %s)" % (sa.count(), sa.all_inner_texts()))
    other = pg.locator("#app [data-retry]:not([data-send-again])")
    ok(other.count() == 1 and all(t.strip() == "Post again" for t in other.all_inner_texts()), "the posting failed for another reason keeps Post again (%s)" % other.all_inner_texts())
    sa.first.click(); pg.wait_for_timeout(900)
    rpc = pg.evaluate("() => window.__rpc")
    ok(any(c[0] == "tally_post_enqueue" and c[1].get("p_id") == J1 and c[1].get("p_payload") == {} for c in rpc), "the same posting queued again by its id (%s)" % rpc)
    ok(any("Queued again" in t for t in pg.evaluate("() => window.__t")), "said: %s" % pg.evaluate("() => window.__t"))
    pg.evaluate("render()"); pg.wait_for_timeout(600)
    ok(pg.locator("#app [data-send-again]").count() == 0 and WORDS not in pg.evaluate(TXT), "after Send again: no Send again left, the words gone")
    pg.evaluate("() => { S.coId = null; navHome('today'); render(); }"); pg.wait_for_timeout(1000)
    ok(pg.locator("[data-home-off-failed]").count() == 0, "Home's line gone once it was sent again")
    ok(not errors, "no page errors (%s)" % errors[:2])
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
