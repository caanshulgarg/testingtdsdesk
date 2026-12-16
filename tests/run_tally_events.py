"""python3 run_tally_events.py - FinCom Bridge 2.1.3 reads Tally only after an event, so FinCom says how a client's Tally
stands in one line, from the bridge's heartbeat, with one button, Update from Tally:
  - "Tally open on NWS144 · last read 15:34", "Tally is closed on NWS144", "NWS144 is offline",
    "Tally is not answering on NWS144 since 12:28", "Background reading paused on NWS144";
  - on the Post page's status line ("Posting into ZZ TEST · Tally open on NWS144 · read 15:34 IST · Update from Tally", what is
    wrong on a second line: second pass of 02-Oct-2026), in the Tally panel of the top bar, and on the Tally page;
  - Update from Tally sends the event (tally_want_update for the client); opening the client wakes its Tally computer once
    (tally-ingest, kind "wake", what "open"), and not again within five minutes;
  - "Books as of 15:34 · Update from Tally" where the client's books figures are shown (MIS).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_tally_events.py"""
import os, re, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8241), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
SETUP = """async () => {
  const c = newCompany({name: "ZZ Test Client", gstin: ""}); c.tallyName = "ZZ TEST"; choiceConfirm(c, "postTo", "ZZ TEST");
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  const o = newCompany({name: "Other Client", gstin: ""}); o.tallyName = "OTHER CO";
  S.companies[o.id] = o; S.data[o.id] = {parties: {}, entries: {}, loaded: true}; o.stats = {};
  const t = new Date(); t.setHours(15, 34, 0, 0);
  const pad = n => String(n).padStart(2, "0"), local = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":00";
  window.__read = local(t);
  window.__rpc = []; window.__wake = [];
  Cloud.on = () => true; Cloud.st.firm = {id: "f-1"}; Cloud.st.members = [];
  TCloud.rpc = async (fn, a) => { window.__rpc.push([fn, JSON.parse(JSON.stringify(a || {}))]); return fn === "tally_want_update" ? {ok: true} : null; };
  TCloud.restAll = async () => []; Cloud.api = async () => [];
  TCloudUp.post = async (body) => { window.__wake.push(JSON.parse(JSON.stringify(body))); return {ok: true, woken: 1}; };
  window.__beat = () => ({at: new Date().toISOString(), every: 30, tally: true, tallyState: "open", events: true, nightlyAt: "02:00", paused: false, notAnsweringSince: "",
    lastRead: window.__read, companies: [{name: "ZZ TEST", open: true, at: window.__read, phase: "live", waiting: 0, lastRead: window.__read},
      {name: "OTHER CO", open: true, at: window.__read, phase: "live", waiting: 0, lastRead: window.__read}], open: ["ZZ TEST", "OTHER CO"]});
  window.__dev = {id: "d-1", name: "Office computer", revoked: false, last_seen: new Date().toISOString(), info: {computer: "NWS144", user: "anshul", beat: window.__beat()}};
  // the heartbeat as FinCom reads it (tally_devices, tally_companies): no database here
  TLight.refresh = function(){};
  TLight.st = {at: Date.now(), busy: false, by: {}, devs: [window.__dev],
    cos: [{company: "ZZ TEST", client_id: c.id, device_id: "d-1"}, {company: "OTHER CO", client_id: o.id, device_id: "d-1"}]};
  TCloud.pane = Object.assign(TCloud.pane, {devices: [window.__dev], companies: TLight.st.cos, busy: "", err: "", at: Date.now()});
  document.body.classList.add("is-test");
  await openCompany(c.id);
  goStep("post", "bills");
  return [c.id, o.id];
}"""
STATE = """(x) => { const b = window.__dev.info.beat; Object.assign(b, {tallyState: "open", tally: true, paused: false, notAnsweringSince: ""}, x.beat || {});
  window.__dev.info.beat.at = new Date(Date.now() - (x.ageMin || 0) * 60000).toISOString(); BeatSeen[window.__dev.id] = null; TallySteady.reset(); render(); }"""
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Kolkata"); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8241/"); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    cid, oid = E(SETUP); pg.wait_for_timeout(900)
    # opening the client wakes its Tally computer once
    w = E("window.__wake")
    ok(len(w) == 1 and w[0].get("kind") == "wake" and w[0].get("what") == "open" and w[0].get("client") == cid,
       "opening the client wakes its Tally computer for one light update (%s)" % w)
    E("async (id) => { await openCompany(id); goStep('post', 'bills'); }", cid); pg.wait_for_timeout(500)
    ok(len(E("window.__wake")) == 1, "opened again within five minutes: no second wake")
    # 1. Tally open, with the last read
    line = lambda sel="#app [data-post-problem]": pg.inner_text(sel).replace("\n", " ").strip() if pg.locator(sel).count() else ""
    # next-tally-icon (27-Oct-2026): no status line on the page; its words are postStatusFor's, read here as the line was;
    # Update from Tally is in the header's Tally icon's popover; what stops a posting is said once Post was pressed, plainly
    PL = """() => { const s = postStatusFor(CO()); return 'Posting into ' + s.company + (s.on ? ' on ' + s.on : '') + (s.where ? ' · ' + s.where : '') +
      (s.reading ? ' · Reading now…' : s.read ? ' · read ' + tallyHm(s.read) : '') + (s.where ? ' · Update from Tally' : ''); }"""
    pline = lambda: E(PL)
    # the steady sign (11-Oct-2026): the connection in the sign's words
    ok(re.fullmatch(r"Posting into ZZ TEST on Computer [A-Z0-9]{3,} · Linked · read 15:34 IST · Update from Tally", pline()) is not None and line() == "" and pg.locator("#app [data-post-line]").count() == 0, "Post page: the line's words, not on the page: %r" % pline())
    pg.click("header.top [data-tally-icon]"); pg.wait_for_selector("header.top [data-tally-pop-act=update]", timeout=15000)
    ok(pg.locator("header.top [data-tally-pop-act=update]").count() == 1, "the header's Tally icon: one button, Update from Tally")
    pg.click("header.top [data-tally-pop-act=update]"); pg.wait_for_timeout(400); pg.keyboard.press("Escape")
    ok(["tally_want_update", {"p_client": cid, "press": True}] in E("window.__rpc"), "Update from Tally sends the event (tally_want_update for the client)")
    # 2. Tally closed
    E(STATE, {"beat": {"tallyState": "closed", "tally": False}}); pg.wait_for_timeout(300)
    ok(line() == "", "Tally closed, before Post is pressed: nothing on the page (%r)" % line())
    E("() => { S.postTried = S.coId; render(); }"); pg.wait_for_timeout(300)
    # next-link-record (the owner's step 2): Waiting for Tally, one plain line (next-tally-icon: no computer named)
    ok(line() == "Not sent to Tally. Open ZZ TEST in Tally.", "Tally closed (first sight): Waiting for Tally's one line: %r" % line())
    # 3. the computer offline (three heartbeats missed)
    E(STATE, {"ageMin": 10}); pg.wait_for_timeout(300)
    ok(line() == "Not sent to Tally. Open ZZ TEST in Tally.", "the computer offline: Waiting for Tally's one line: %r" % line())
    # 4. Tally not answering (requirement 12)
    E(STATE, {"beat": {"tallyState": "busy", "notAnsweringSince": "2026-10-02T12:28:00"}}); pg.wait_for_timeout(300)
    l4 = line()
    ok(l4 == "Not sent to Tally. Tally is not answering.", "Tally not answering: %r" % l4)
    # 5. background reading paused in the tray
    E(STATE, {"beat": {"paused": True}}); pg.wait_for_timeout(300)
    ok(line().startswith("Not sent to Tally. Reading from Tally is paused.") and pg.locator("#app [data-post-problem] [data-post-action]").inner_text() == "Update from Tally", "paused: %r" % line())
    E(STATE, {}); pg.wait_for_timeout(300)
    # the Tally panel of the top bar says the same line
    E("() => doAct('tallyPanel')"); pg.wait_for_timeout(400)
    pl = line("[data-panel-tally-line] [data-tally-line-text]")
    # (next-tally-own-status: the company is read in another's Tally of the firm: the data's words, never "Tally open")
    ok(pl.startswith("Last entry from Tally received "), "the Tally panel: %r" % pl)
    E("() => doAct('tallyPanelClose')"); pg.wait_for_timeout(300)
    # round 66: the outdated "Clients' Tally" lines on the Tally page are gone; another client's own line (its Tally panel)
    # has Update from Tally, for that client
    E("async (id) => { await openCompany(id); S.tallyPanel = true; render(); }", oid); pg.wait_for_timeout(900)
    ol = line("[data-panel-tally-line] [data-tally-line-text]")
    ok(ol.startswith("Last entry from Tally received "), "another client's Tally panel: its line (%r)" % ol)
    E("() => { window.__rpc = []; }")
    pg.locator('[data-overlay="tallypanel"] [data-update-now]').first.click(); pg.wait_for_timeout(400)
    ok(["tally_want_update", {"p_client": oid, "press": True}] in E("window.__rpc"), "Update from Tally on another client's line asks for that client")
    # round 3 A (14-Oct-2026): not on the page (MIS) any more; "Books up to … · read 15:34 · Update from Tally" in the Tally panel,
    # "Books as of 15:34" and why under its Details
    E("(id) => { S.books = {cid: id, vouchers: [], meta: {}, busy: ''}; goClient('books:mis'); }", cid); pg.wait_for_timeout(800)
    ok(pg.locator("#app [data-books-asof]").count() == 0 and "Books as of" not in pg.inner_text("#app"), "MIS: no 'Books as of' line on the page")
    E("() => { S.tallyPanel = true; render(); }"); pg.wait_for_timeout(700)
    PB = '[data-overlay="tallypanel"] [data-panel-books]'
    ao = pg.inner_text(PB) if pg.locator(PB).count() else ""
    ok("read 15:34" in ao and "Update from Tally" in ao, "the Tally panel: %r" % ao)
    tip = pg.get_attribute(PB + " [data-books-asof]", "title") if pg.locator(PB + " [data-books-asof]").count() else ""
    ok("Tally cannot send its changes by itself" in (tip or ""), "it says why (Details): entries made in Tally come in at the next update")
    E("() => { S.tallyPanel = false; render(); }"); pg.wait_for_timeout(400)
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails))
