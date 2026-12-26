"""python3 run_add_client_tally.py - "Add client" (02-Oct-2026; 23-Oct-2026, next-fix-tally-link: Pick from Tally): the
Tally companies the bridge here sees open and the ones the firm's Tally computers reported, not linked to a client, are
offered first; "Add as client" adds the client with that company as its Tally name and links it in one step (sent to the
server, then tally_company_link). A company linked to another client is not offered. 23-Oct-2026 (next-tally-suvit): the
rows are the Tally page's own Companies in Tally rows (data-tco-row), with the same pill ("Connected": open in Tally on
this computer). 24-Oct-2026 (next-tally-one-page): Add client picks no Tally company; its "Add it from the Tally page"
opens Companies in Tally, where Add as client does the same (every company listed, a linked one with its client).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_add_client_tally.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from own_seed import OWN
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8206), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8206/"); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    # (next-tally-own-status: the made-up computer is this person's own Tally computer, own_seed.py)
    pg.evaluate(OWN, ["go-1", "office"]); pg.wait_for_function("() => !!window.FCOwn", timeout=30000)
    pg.evaluate("""() => { const g = newCompany({name: 'Testing AAD'}); S.companies[g.id] = g;
      window.__calls = [];
      Bridge.up = () => true; Bridge.st = Object.assign(Bridge.st || {}, {state: 'ok', open: [{name: 'ZZ TEST'}], sessions: []});
      TCloud.on = () => true; TCloud.refreshPane = async () => {};
      TCloud.pane.devices = [{id: 'd1', name: 'Office computer', revoked: false, info: {computer: 'NWS144', beat: {open: ['ZZ TEST']}}}];
      TCloud.pane.companies = [{company: 'ZZ TEST', client_id: null, gstin: ''}, {company: 'GARG SHEKHAR & COMPANY', client_id: g.id, gstin: '09AANFG3202D1ZR'}];
      // (the Tally page reads the computers' beats from TLight, the one live read: the same made-up computer there)
      const now = new Date().toISOString(); TLight.refresh = () => {}; TLight.st.at = Date.now();
      TLight.st.devs = [{id: 'd1', name: 'Office computer', revoked: false, last_seen: now, main_bridge: 'go-1', info: {beat: {at: now, every: 30, tally: true, tallyState: 'open', open: ['ZZ TEST'], companies: []}, bridges: {'go-1': {at: now, user: 'office'}}}}];
      TLight.st.cos = TCloud.pane.companies.map((c) => Object.assign({device_id: 'd1', last_seen: now}, c));
      TCloud.link = async (c, id) => { window.__calls.push(['link', c, id]); return true; };
      window.cloudPushNow = async () => { window.__calls.push(['push']); };
      TCloudUp.post = async (b) => { if (b && b.kind === 'link_now') window.__calls.push(['link_now', b.company]); return {ok: true, linked: true, device: 'd-1'}; };   // next-tally-linknow
      doAct('addCo'); }""")
    pg.wait_for_timeout(600)
    # 24-Oct-2026 (next-tally-one-page): Add client picks no Tally company; its one button opens the Tally page's list
    ok(pg.locator("#app [data-tco-list=add]").count() == 0 and pg.locator("#app [data-add-tally-go]").count() == 1, "Add client: no Pick from Tally; 'Add it from the Tally page'")
    pg.click("#app [data-add-tally-go]"); pg.wait_for_timeout(1200)
    # next-tally-page-redesign: each row's old answers ("Tally company: …", "Open in Tally: …") are in its More ▾ › Answers
    pg.evaluate("() => { S.tsm = Object.assign(S.tsm || {}, {details: 'all'}); render(); }")
    try: pg.wait_for_selector('#app [data-tsm-table] tr[data-tsm-row="ZZ TEST"]', timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(500)
    # 02-Nov-2026 (next-tally-simple): the Tally page's one table: a row a client, and a row for each company open in Tally
    # that no client has ("Not chosen yet", Choose the client: the picker, + New client with this name inside it)
    # (next-tally-simple2: the answers in the row's More ▾ › Answers, the light row right under it: read with the row)
    rows = pg.evaluate("[...document.querySelectorAll('#app [data-tsm-table] tr[data-tsm-row]')].map(r => { const nx = r.nextElementSibling, lt = nx && nx.matches('tr[data-tpt-light]') ? ' ' + nx.innerText : ''; return [r.getAttribute('data-tsm-row'), (r.innerText + lt).replace(/\\s+/g, ' '), r.getAttribute('data-tsm-kind')]; })")
    zz = [r for r in rows if r[0] == "ZZ TEST"]
    ok(zz and zz[0][2] == "company" and "Not chosen yet" in zz[0][1] and "Open in Tally: “ZZ TEST”" in zz[0][1] and "Link" in zz[0][1] and "Add as client" not in zz[0][1],
       "the Tally page: ZZ TEST, open in Tally, no client yet, Link to a client (no Add as client) (%s)" % (zz and zz[0][1]))
    gs = [r for r in rows if r[0] == "Testing AAD"]
    ok(gs and "Tally company: GARG SHEKHAR & COMPANY" in gs[0][1] and "Add as client" not in gs[0][1] and not [r for r in rows if r[0] == "GARG SHEKHAR & COMPANY"],
       "GARG SHEKHAR & COMPANY is its client Testing AAD's row, not offered to add (%s)" % (gs and gs[0][1]))
    pg.click('#app [data-tsm-row="ZZ TEST"] [data-tsm-act=choose]'); pg.wait_for_timeout(250)   # Task D: + New client inside the picker
    pg.click('#app [data-tsm-row="ZZ TEST"] [data-tco-add-new]'); pg.wait_for_timeout(1500)
    r = pg.evaluate("(() => { const c = Object.values(S.companies).find(x => x.name === 'ZZ TEST'); return {postTo: c.postTo || '', tally: c.tallyName, id: c.id, calls: window.__calls, home: S.homeTab}; })()")
    # the owner, 26-Oct-2026: linking a client to its Tally company also allows posting into it (postToOnLink)
    ok(r["tally"] == "ZZ TEST" and r["home"] == "tally" and r["postTo"] == "ZZ TEST", "added (the page stays on the list): Tally name ZZ TEST; posting allowed into it by the link (%s)" % {k: r[k] for k in ("tally", "home", "postTo")})
    c = [x for x in r["calls"] if x[0] != "link_now"]
    ok(c[:2] == [["push"], ["link", "ZZ TEST", r["id"]]] and all(x[0] != "link_now" for x in r["calls"]), "sent to the server (the cloud has the company: no link_now), then linked to ZZ TEST in the cloud (%s)" % r["calls"])
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails))
