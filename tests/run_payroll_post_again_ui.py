"""python3 tests/run_payroll_post_again_ui.py - next-payroll-post-again on the Payroll page (the browser): a made-up month whose
three copies Tally set aside in its Import Exceptions (p1-p3, p1 naming a cost centre Tally lacked then), the two steps as
the Bank page has them, and the one fresh copy. Uses run_payroll_one_press.py's made-up company, faked cloud, bridge and
Tally (its setup is read from that file, never changed). Every name and figure is invented.
  1. step 3 shows "Set aside in Tally's Import Exceptions" with ‘Deleted in Tally – post again’ (a reason required)
  2. the word kept (who, when, the copies), the day asked of the Tally computer; "checking": nothing sent
  3. Tally's day read after the word, none of the copies there: the second step; confirmed: ONE fresh copy (p4) posted
Screenshots (1440x900, scale 2) to SHOTS (default the session's scratchpad payroll-again/). AGAIN_PORT (8499)."""
import os, sys, json, re
HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("ONEPRESS_PORT", os.environ.get("AGAIN_PORT", "8499"))
os.environ.setdefault("SHOTS", "/tmp/claude-0/-home-user-testingtdsdesk/fc6433d8-fb2a-5779-8c56-1198c4462f3b/scratchpad/payroll-again")
SRC = open(os.path.join(HERE, "run_payroll_one_press.py"), encoding="utf-8").read()
A, B = SRC.index('print("== 0. '), SRC.index("# ---------------------------------------------------------------- the browser")
C = SRC.index("\ntry:\n", B)
G = {"__file__": os.path.join(HERE, "run_payroll_one_press.py"), "__name__": "again"}
exec(compile(SRC[:A] + SRC[B:C], "run_payroll_one_press.py (setup)", "exec"), G)
ok, errors, fails, SHOTS = G["ok"], G["errors"], G["fails"], G["SHOTS"]
from playwright.sync_api import sync_playwright

SAID = "Tally's reply: created 0 of 1, exceptions 1"
def draft(k, sent, extra):
    i = "dc-tp-202611-c1-p%d" % k
    d = {"id": i, "from": "daily", "kind": "tallyPayroll", "dedupe": "payroll:202611", "night_entry": "n1", "part": 1, "parts": 1, "vouchers": [{"id": i, "date": "2026-11-30"}], "state": "failed", "job": "j-ui-000%d" % k, "sent": sent}
    d.update(extra); return d
ITEMS = {
  "dc-tp-202611-c1-p1": draft(1, {"at": "2026-12-15T11:28:42.000Z", "answered": "gone", "dayGone": "2026-11-30", "goneAt": "2026-12-16T06:09:28.000Z"},
    {"replacedBy": ["dc-tp-202611-c1-p2"], "retiredBy": {"at": "2026-12-16T06:09:29.000Z", "by": "Made-up Staff", "withdrawn": "j-ui-0001"}, "results": {"dc-tp-202611-c1-p1": {"ok": False, "state": "failed", "said": "not in Tally", "at": "2026-12-16T06:09:28.000Z"}}}),
  "dc-tp-202611-c1-p2": draft(2, {"at": "2026-12-16T06:09:30.000Z", "answered": "gone", "dayGone": "2026-11-30", "goneAt": "2026-12-16T09:32:29.000Z"},
    {"replacedBy": ["dc-tp-202611-c1-p3"], "retiredBy": {"at": "2026-12-16T11:59:38.000Z", "by": "Made-up Staff", "withdrawn": "j-ui-0002"}, "results": {"dc-tp-202611-c1-p2": {"ok": False, "state": "failed", "said": "not in Tally", "at": "2026-12-16T09:32:29.000Z"}}}),
  "dc-tp-202611-c1-p3": draft(3, {"at": "2026-12-16T11:59:39.000Z", "answered": "gone", "dayGone": "2026-11-30", "goneAt": "2026-12-16T12:10:00.000Z", "excepted": True, "asideFrom": "said"},
    {"results": {"dc-tp-202611-c1-p3": {"ok": False, "state": "failed", "said": SAID, "at": "2026-12-16T12:10:00.000Z"}}}),
}
JOBS = [{"id": "j-ui-0003", "status": "done", "company": "Sample Works Pvt Ltd", "created_at": "2026-12-16T11:59:39Z", "results": [
  {"id": "dc-tp-202611-c1-p1", "ok": False, "accepted": True, "exceptions": 1, "created": 0, "batchN": 1, "message": SAID + ": Cost Centre 'Bina Rao' does not exist!", "lineError": ["Cost Centre 'Bina Rao' does not exist!"]},
  {"id": "dc-tp-202611-c1-p2", "ok": False, "accepted": True, "exceptions": 1, "created": 0, "batchN": 1, "message": SAID},
  {"id": "dc-tp-202611-c1-p3", "ok": False, "accepted": True, "exceptions": 1, "created": 0, "batchN": 1, "message": SAID}]}]
# the cloud as the setup fakes it, plus the month's drafts, the postings' answers, the day reads and the books' list
MORE = """([items, jobs]) => { const F = window.__f; F.items = JSON.parse(JSON.stringify(items)); F.dayAt = "2026-12-16T12:05:00.000Z"; F.days = [];
  TCloud.st = TCloud.st || {}; TCloud.st.c1 = Object.assign({}, TCloud.st.c1, {books: [{book: "b1", from: "2026-04-01"}]});
  TCloud.rpc = async (fn, a) => { F.rpc.push(fn); if (fn === "tally_post_day_again") { F.days.push((a.p_days || []).join(",")); return {ok: true}; } if (fn === "tally_days_read_at") return []; return {ok: true}; };
  const api = Cloud.api, ids = {"dc-tp-202611-c1-p1": [{job_id: "j-ui-0001", created_at: "2026-12-15T11:28:42Z", accepted_at: "2026-12-15T11:28:50Z"}],
    "dc-tp-202611-c1-p2": [{job_id: "j-ui-0002", created_at: "2026-12-16T06:09:30Z", accepted_at: "2026-12-16T06:09:46Z"}], "dc-tp-202611-c1-p3": [{job_id: "j-ui-0003", created_at: "2026-12-16T11:59:39Z", accepted_at: "2026-12-16T11:59:47Z"}]};
  Cloud.api = async (path, o2) => { path = String(path); if (path.startsWith("tally_post_jobs") || path.startsWith("tally_post_ids")) return path.startsWith("tally_post_ids") ? (ids[decodeURIComponent((path.match(/fincom_id=eq\\.([^&]+)/) || [])[1] || "")] || []) : JSON.parse(JSON.stringify(jobs)); return api(path, o2); };
  if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; }
  S.booksTab = "sales"; render(); setTimeout(() => { S.booksTab = "payroll"; render(); }, 50); return true; }"""
REMOUNT = "() => { S.booksTab = 'sales'; render(); setTimeout(() => { S.booksTab = 'payroll'; render(); }, 50); return true; }"
def shot(pg, name):
    os.makedirs(SHOTS, exist_ok=True)
    pg.evaluate("() => { const x = document.querySelector('[data-post-again]') || document.querySelector('[data-step=post]'); x.scrollIntoView({block: 'start'}); window.scrollBy(0, -120); return true; }")
    pg.wait_for_timeout(300); p = os.path.join(SHOTS, "post-again-%s.png" % name); pg.screenshot(path=p); print("  shot " + p)
def state(pg):
    pg.wait_for_selector("[data-post-again]", timeout=15000); return pg.get_attribute("[data-post-again]", "data-post-again")
def wait_state(pg, want, t=15000):
    pg.wait_for_function("(w) => { const x = document.querySelector('[data-post-again]'); return x && x.getAttribute('data-post-again') === w; }", arg=want, timeout=t)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.32.exe", "version": "2.5.32", "sha256": "ab" * 32}})))
        pg.goto(G["URL"]); pg.wait_for_timeout(1000); pg.evaluate(G["READY"]); pg.wait_for_timeout(300)
        G["open_month"](pg, {})
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.32', caps: ['payrollEmployees']}; return true; }")
        pg.evaluate(MORE, [ITEMS, JOBS]); G["settle"](pg, 900)
        print("== 1. the set-aside month: the first step")
        wait_state(pg, "ask")
        w = G["txt"](pg, "[data-post-again]")
        ok("Set aside in Tally’s Import Exceptions" in w and "3 times" in w and pg.locator("[data-again-ask]").count() == 1 and pg.locator("[data-again-ask]").is_disabled(),
           "step 3 says the three copies are set aside, with ‘Deleted in Tally – post again’ (off until a reason is given): " + w[:220])
        ok(not re.search(r"MADEUP-PC|madeup\.login", pg.inner_text("[data-step=post]")), "no computer name or login on the page")
        ok("Leave the copy Tally set aside" not in pg.inner_text("[data-step=post]"), "while the card is shown, no “leave the copy as it is” beside it")
        shot(pg, "1-ask")
        print("== 2. the word: kept, the day asked; checking")
        pg.fill("[data-again-why]", "Deleted FinCom’s three copies from Import Exceptions on 17-Dec")
        pg.click("[data-again-ask]"); wait_state(pg, "checking")
        it = pg.evaluate("() => window.__f.items['dc-tp-202611-c1-p3'].postAgain")
        ok(it and it.get("by") == "Made-up Person" and it.get("copies") == ["dc-tp-202611-c1-p1", "dc-tp-202611-c1-p2", "dc-tp-202611-c1-p3"] and pg.evaluate("() => window.__f.days") == ["2026-11-30"] and not pg.evaluate("() => window.__f.posts.length"),
           "the word kept on p3's draft (who, the copies), Tally's 30-Nov asked of the Tally computer, nothing sent: %s" % json.dumps(it)[:200])
        ok("nothing is sent until" in G["txt"](pg, "[data-post-again]"), "checking, said plainly: " + G["txt"](pg, "[data-post-again]")[:200])
        shot(pg, "2-checking")
        print("== 3. Tally's day read after the word, none of the copies: the second step, then ONE fresh copy")
        pg.wait_for_timeout(1200)
        pg.evaluate("() => { window.__f.dayAt = new Date().toISOString(); return true; }"); pg.wait_for_timeout(1100)
        pg.evaluate(REMOUNT); wait_state(pg, "notseen")
        w = G["txt"](pg, "[data-post-again]")
        ok("Tally does not have any of the 3 copies" in w and "accept only ONE copy" in w and "accept it in Tally instead" not in w and pg.locator("[data-again-confirm]").count() == 1, "the second step offered: " + w[:400])
        pg.fill("[data-again-why]", "Deleted all three; none in Import Exceptions now")
        shot(pg, "3-notseen")
        pg.evaluate(G["GATE"]); pg.click("[data-again-confirm]")
        pg.wait_for_timeout(1500)
        try: G["wait_run"](pg, 60000)
        except Exception as x: print("  (run) " + json.dumps(pg.evaluate("() => Array.from(document.querySelectorAll('[data-run-step]')).map((x) => x.getAttribute('data-state') + ': ' + x.textContent.slice(0, 300))")))
        posts = pg.evaluate("() => window.__f.posts.map((p) => (p.vouchers || []).map((v) => v.id).join(','))")
        d4 = pg.evaluate("() => window.__f.items['dc-tp-202611-c1-p4'] || null")
        ok(posts == ["dc-tp-202611-c1-p4"] and d4 and (d4.get("releasedBy") or {}).get("replaces") == ["dc-tp-202611-c1-p1", "dc-tp-202611-c1-p2", "dc-tp-202611-c1-p3"],
           "confirmed: one fresh copy under a new id (p4), its draft naming who released it and the copies it replaces: %s %s" % (posts, G["txt"](pg, "[data-run-step=post]")[:200]))
        shot(pg, "4-posted")
        br.close()
finally:
    G["srv"].shutdown()
ok(not errors, "no errors in the page (%s)" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
