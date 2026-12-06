"""python3 run_no_names_signout.py - next-fix-no-names, fix round 2 of the run after check round 1 (06-Dec-2026):
the computers' beat sentences are worded when they are read, for whoever is signed in. Signing out (this tab keeps its
copy, no reload) drops the lists read, so the next person in the same tab never sees the earlier person's wording: the
page reads the computers again and words them for the person signed in now.
Made-up names only. Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_no_names_signout.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("NONAMES_SIGNOUT_PORT", "8467"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
ERR = "open C:\\Users\\qxanshul\\Documents\\gst.xlsx: Access is denied."
SETUP = """([err, who]) => {
  const devs = () => [{id: "d-qx-1", name: "QXOFFICE \\u00b7 qxanshul", created_at: "2026-01-01T00:00:00Z", last_seen: new Date().toISOString(), revoked: false,
    info: {computer: "QXOFFICE", user: "QXOFFICE\\\\qxanshul", beat: {at: new Date().toISOString(), computer: "QXOFFICE", windowsUser: "QXOFFICE\\\\qxanshul", error: err}, bridges: {}}}];
  window.__reads = 0;
  Cloud.on = () => true; Cloud.st.firm = "f-qx"; Cloud.sess = () => ({user_id: "u-qx", access_token: "t"});
  Cloud.api = async (path) => { if (/^tally_devices/.test(path)){ window.__reads++; return devs(); } return []; };
  TCloud.on = () => true; TCloud.restAll = async (u) => Cloud.api(u);
  Bridge.st = Object.assign(Bridge.st || {}, {user: who});
  TCloud.pane.devices = null; TCloud.pane.at = 0; TLight.st.at = 0; TLight.st.busy = false;
  return TLight.refresh().then(() => { TCloud.pane.devices = TLight.st.all; return {beat: TLight.st.all[0].info.beat.error, at: TLight.st.at > 0}; });
}"""
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    # the first person: their own bridge known here, so their own folder is kept as written in what was read
    a = E(SETUP, [ERR, "QXOFFICE\\qxanshul"])
    ok(a["beat"] == ERR and a["at"], "1. the first person, own login known: the beat's file error as written (%s)" % a["beat"])
    # they sign out; the tab keeps its copy (no reload)
    s = E("() => { Cloud.setSess = () => {}; Cloud.signOut(); return ({at: TLight.st.at, all: (TLight.st.all || []).length, devs: (TLight.st.devs || []).length, pane: (TCloud.pane.devices || []).length, body: document.body.innerText}); }")
    ok(s["at"] == 0 and s["all"] == 0 and s["devs"] == 0 and s["pane"] == 0, "2. signing out drops the computers read and asks for a fresh read (at %s, all %s, devs %s, pane %s)" % (s["at"], s["all"], s["devs"], s["pane"]))
    ok("qxanshul" not in s["body"].lower() and "qxoffice" not in s["body"].lower(), "2. nothing of the earlier person on the page")
    # the next person signs in, in the same tab: no bridge of their own; their first read words the beats for them
    b = E(SETUP, [ERR, ""])
    ok("qxanshul" not in b["beat"].lower() and b["beat"] == "open a file in a Windows login\u2019s folder: Access is denied.", "3. the next person's read: the folder not named (%s)" % b["beat"])
    ok(E("window.__reads") == 1, "3. read afresh for them (%s)" % E("window.__reads"))
    br.close()
ok(not errors, "no page errors %s" % errors[:3])
print("\nFAILED: %d" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
