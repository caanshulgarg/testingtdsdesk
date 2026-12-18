"""python3 shots_problem_table.py <dir> - screenshots of the problem table (next-problem-table) at deviceScaleFactor 2, laptop
(1366 x 768) and phone (390 x 844) widths, on the React build (TDSDESK_SITE=../app/dist-test). Made-up data only (the setup
of run_not_through_tabs.py), with FinCom's proof (migration 245) answered so that every Problem shows: Duplicate (a possible
duplicate, entered by hand, two alike), Refused, Held in Tally's Import Exceptions, Stuck, and Deleted in Tally after posting."""
import os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STAB_PORT") or 8398)
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "shots-problem-table")
os.makedirs(OUT, exist_ok=True)
src = open(os.path.join(HERE, "run_not_through_tabs.py")).read()
SETUP = re.search(r'SETUP = r"""(.*?)"""', src, re.S).group(1)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
PROOF = """async () => { const tag = (i) => String(fpHash(S.bank.rows.find(r => r.id === i).fp)), rpc0 = TCloud.rpc;
  TCloud.rpc = async (fn, a) => fn === 'tally_post_register_resolve' ? {ok: true, closed: 0, settled: 0, items: [
    {fincom_id: tag('s1-4'), verdict: 'possible', n: 1, vch_type: 'Receipt', vch_no: '3501', vch_date: '2026-12-05'},
    {fincom_id: tag('s1-0'), verdict: 'deleted', deleted_vno: '4201', deleted_at: '2026-12-12T05:54:00Z'}]} : rpc0(fn, a);
  const g = window.__reg.find(x => x.entry_id === 's1-1'); g.tally_words = "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Office Rent' does not exist!";
  FCNotThrough.proofAgain(); await PostReg.load(S.coId, true); render(); await new Promise(r => setTimeout(r, 900)); }"""
errors = []
with sync_playwright() as p:
    br = p.chromium.launch()
    for name, vp in (("laptop", {"width": 1366, "height": 768}), ("phone", {"width": 390, "height": 844})):
        ctx = br.new_context(viewport=vp, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.evaluate("() => { POSTED_KEEP_MS = 1e13; }")
        pg.evaluate(SETUP, {"role": "owner", "n": 12, "extra": 0}); pg.wait_for_timeout(1200)
        if pg.locator(".firmsetup-scrim button:has-text('Later')").count(): pg.click(".firmsetup-scrim button:has-text('Later')"); pg.wait_for_timeout(300)
        pg.evaluate("() => { S.tab = 'bank'; S.bank.filter = 'ready'; render(); }"); pg.wait_for_timeout(900)
        pg.click("#app [data-nt-tab]"); pg.wait_for_timeout(600)
        pg.evaluate(PROOF); pg.wait_for_timeout(600)
        sw = pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
        print(name, "page width", sw, "rows", pg.locator("#app [data-nt-row]").count(), "summary", pg.inner_text("#app [data-pt-sum]").replace("\n", " "))
        pg.evaluate("() => { const p = document.querySelector('#app [data-nt-panel]'); if (p) p.scrollIntoView({block: 'start'}); window.scrollBy(0, -70); }"); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(OUT, "bank-problem-table-%s.png" % name), full_page=False)
        pg.click('#app [data-nt-row="s1-1"] [data-pt-details]'); pg.wait_for_timeout(300)
        pg.evaluate("() => { const m = document.querySelector('#app [data-nt-row=\"s1-4\"] [data-pt-menu]'); if (m) m.open = true; }"); pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(OUT, "bank-problem-table-%s-details-menu.png" % name), full_page=(name == "phone"))
        pg.evaluate("() => { S.tab = 'bank'; S.notThrough = null; goStep('post', 'bills'); }"); pg.wait_for_timeout(1500)
        pg.click("#app [data-nt-tab]"); pg.wait_for_timeout(600)
        pg.screenshot(path=os.path.join(OUT, "purchase-problem-table-%s.png" % name), full_page=False)
        ctx.close()
    br.close()
srv.shutdown()
print("page errors:", errors[:3])
print("saved in", OUT)
