"""python3 tests/run_payroll_same.py - next-fix-payroll-clear (06-Dec-2026): the Payroll page's step path and its one
line are WORDS ONLY. For made-up flows, what is given to saveBooks (each call's salary rows), what the books hold after,
every toast, the page's own words and buttons (the step path left out) and whether a leave question is asked are the same
as staging-next before the path was added: compared with tests/fixtures/payroll-same/expected.json, recorded from a
build of the base. PAYROLL_BASE_SITE=<a base build's dist-test>: the base is run too and compared directly.
PAYROLL_SAME_WRITE=1 (run on a BASE build only): records the fixture. Flows:
  A typed salaries, Use these, then leaving (three times: were a question asked, each answer would be pressed), back
  B Keep refused by the server; saveBooks throwing; then Keep allowed
  C Keep still being written while another month's sheet is read and kept
  D sheet upload and Keep; the same month again: the Replace question, Cancel, then Replace them
  E a month kept: Change by hand, a figure changed, Cancel; Open
  F no control removes a month (the buttons of the page are part of what is compared)
Also checked on this build: the path (4 steps, the one now marked, one line) and one primary button at most a state.
next-fix-payroll-flow (09-Dec-2026): the steps are 1 Upload sheet, 2 Check (Keep with the books), 3 Settings (Save
settings), 4 Post; the record was made again on that build: only the page's words and buttons differ (the numbered cards
and the Settings card with its Save settings), never what is saved, kept or said. next-fix-remember (09-Dec-2026): recorded
again on that build: only the buttons and words differ (the saved layouts' button on the start card, Map again and the day
the layout was saved on the read), never what is saved, kept or said.
next-fix-payroll-tds (10-Dec-2026): recorded again on that build: only the page's words and buttons differ (the journal's
ledgers used, said under Settings with their dropdowns, in place of "the ledgers Daily Check picks"), never what is saved, kept or said.
next-fix-payroll-redesign (10-Dec-2026): three steps (1 Salary sheet, 2 Match to Tally, 3 Post); recorded again on that build
after a run against the base build showed only the page's words and buttons differ (the folded steps, the matching table
in place of Settings, Done in place of Use these), never what is saved, kept or said.
SAME_PORT (8493)."""
import os, sys, re, json, subprocess, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
BASE = os.environ.get("PAYROLL_BASE_SITE", "")
WRITE = os.environ.get("PAYROLL_SAME_WRITE", "") == "1"
PORT = int(os.environ.get("SAME_PORT") or 8493)
FX = os.path.join(HERE, "fixtures", "payroll-same", "expected.json")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
def serve(site, port):
    s = http.server.ThreadingHTTPServer(("localhost", port), functools.partial(Q, directory=site)); s.handle_error = lambda *a: None
    threading.Thread(target=s.serve_forever, daemon=True).start(); return "http://localhost:%d/" % port
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
import * as SH from "./payroll_sheets.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
const b = booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }));
process.stdout.write(JSON.stringify({ books: b, sheets: { A: SH.A, A_NOV: SH.A_NOV }, ai: SH.AI_ANSWERS }));
"""
DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
tmp = tempfile.mkdtemp(prefix="payroll-same-")
FILES = {}
for k, n in (("A", "salary-oct.csv"), ("A_NOV", "salary-nov.csv")):
    FILES[k] = os.path.join(tmp, n); open(FILES[k], "w").write(DATA["sheets"][k])
# a fixed day (15-Nov-2026, India), so last month is Oct 2026 whenever this runs
CLOCK = """(() => { const D = Date, T0 = D.parse("2026-11-15T06:00:00Z"), r0 = D.now();
  class FD extends D { constructor(...a){ if (a.length) super(...a); else super(T0 + (D.now() - r0)); } static now(){ return T0 + (D.now() - r0); } }
  window.Date = FD; })();"""
NL_ON = "try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}"
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# saveBooks stands in for the store: it records exactly the salary rows it is given, and answers as the flow says
SEED = """(data) => { S.firm.firmName = "Sample & Co";
  const co = newCompany({name: "Sample Traders Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  window.__ps = {saves: [], toasts: [], mode: "ok", wait: 0};
  const b = data.books; b.cid = "c1"; b.salary = []; S.books = b;
  Cloud.on = () => false;
  window.saveBooks = async (x, bk) => { const m = window.__ps.mode, w = window.__ps.wait; window.__ps.saves.push({mode: m, salary: JSON.parse(JSON.stringify((bk || S.books).salary || []))});
    if (w) await new Promise((r) => setTimeout(r, w));
    if (m === "refuse") return {ok: false, why: "Made-up refusal"}; if (m === "throw") throw new Error("Made-up failure"); return {ok: true}; };
  Store.saveCompany = () => {}; window.loadRegisters = async () => {};
  const ans = data.ai;
  window.SheetAI = {map: async (req) => { const k = Object.keys(ans).find((x) => (ans[x].map.name && req.head.includes(ans[x].map.name)) && Object.values(ans[x].map).every((c) => req.head.includes(c)) && (ans[x].earn || []).every((c) => req.head.includes(c)) && req.head.length === new Set(req.head).size);
    return Object.assign({ok: true}, ans[k] || {map: {}}); }};
  const t0 = window.toast; window.toast = (m) => { window.__ps.toasts.push(String(m)); try { t0 && t0(m); } catch (e) {} };
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
# what is compared: the page without the step path (the only thing added), its buttons, the saves, the books, the toasts
REC = """() => { const el = document.querySelector("[data-payroll]"), c = el ? el.cloneNode(true) : null; if (c) c.querySelectorAll("[data-pr-steps]").forEach((x) => x.remove());
  const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
  return {page: c ? clean(c.textContent) : null, buttons: c ? Array.from(c.querySelectorAll("button, label.btn")).map((x) => clean(x.textContent) + (x.disabled ? " (off)" : "")) : [],
    month: (document.querySelector("[data-payroll] input[type=month]") || {}).value || "", ask: !!document.querySelector("[data-leave-ask]"), dirty: (() => { try { return !!Drafts.anyDirty(); } catch (e) { return null; } })(),
    saves: window.__ps.saves, salary: JSON.parse(JSON.stringify(S.books.salary || [])), toasts: window.__ps.toasts.slice()}; }"""
BACK = "() => { S.view = 'company'; S.tab = 'books'; S.booksTab = 'payroll'; S.step = null; render(); }"
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z")
def norm(x): return json.loads(STAMP.sub("<time>", json.dumps(x, ensure_ascii=False, sort_keys=True)))
def settle(pg, ms=350):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(120)
def flows(br, url, path):
    """every flow on one build: {step name: record}; path: also check the step path (this build only)"""
    out = {}
    def page(nl=True):
        ctx = br.new_context(viewport={"width": 1366, "height": 900}); ctx.add_init_script(CLOCK)
        if nl: ctx.add_init_script(NL_ON)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/*sentry*/**", lambda r: r.abort())
        pg.goto(url); pg.wait_for_timeout(900); pg.evaluate(READY); pg.wait_for_timeout(250)
        pg.evaluate(SEED, DATA); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        if pg.locator("[data-pick=journal]").count(): pg.click("[data-pick=journal]"); settle(pg, 200)   # (builds before the redesign)
        return ctx, pg
    def rec(pg, name, step=None, has=None):
        out[name] = norm(pg.evaluate(REC))
        if not path: return
        n = pg.locator("[data-pr-steps]").get_attribute("data-pr-now-step") if pg.locator("[data-pr-steps]").count() == 1 else None
        line = pg.inner_text("[data-pr-now]") if pg.locator("[data-pr-now]").count() == 1 else ""
        prim = pg.evaluate("() => Array.from(document.querySelectorAll('[data-payroll] .btn.primary')).filter((b) => b.offsetParent && !b.disabled).map((b) => b.textContent.trim())")
        if step is not None:
            # (next-fix-payroll-redesign) three steps: 1 Salary sheet (upload, check, keep), 2 Match to Tally, 3 Post
            st3 = {1: 1, 2: 1, 3: 2, 4: 3}[step]
            ok(n == str(st3) and pg.locator("[data-pr-step]").count() == 3 and pg.locator("[data-pr-step][aria-current=step]").count() == 1, "%s: the path is at step %s of 3 (step %r)" % (name, st3, n))
            ok(len(prim) <= 1, "%s: one primary button at most (%r)" % (name, prim))
    def first(pg, k="A"):
        pg.set_input_files("[data-sheet-in]", FILES[k]); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 250)
        if "map" not in out: rec(pg, "map", 1, "column")
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg)
    def again(pg, k): pg.set_input_files("[data-sheet-in]", FILES[k]); pg.wait_for_selector("[data-how=rule]", timeout=10000); settle(pg)
    mode = lambda pg, m, w=0: pg.evaluate("([m, w]) => { window.__ps.mode = m; window.__ps.wait = w; }", [m, w])
    def typed(pg):
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 150)
        f = lambda i, k, v: pg.fill("[data-entry-row='%d'] input[aria-label='%s row %d']" % (i, k, i + 1), v)
        f(0, "Employee", "Rohan Madeup"); f(0, "Basic", "25,000"); f(0, "HRA", "10,000"); f(0, "TDS", "1,500"); settle(pg, 150)
    # A. typed, then leaving
    for ans in ("save", "drop", "stay"):
        ctx, pg = page()
        if ans == "save": rec(pg, "A start", 1, "Upload")
        typed(pg)
        if ans == "save": rec(pg, "A typing", 1, "Use these")
        pg.click("[data-manual-done]"); settle(pg, 250); rec(pg, "A %s used" % ans, 2, "Keep with the books")
        pg.evaluate("() => navHome('daily')"); settle(pg, 400)
        asked = pg.locator("[data-leave-ask]").count() > 0
        out["A %s asked" % ans] = asked
        if asked: pg.click("[data-leave=%s]" % ans); settle(pg, 500)
        pg.evaluate(BACK); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg, 400); rec(pg, "A %s back" % ans)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 150); rec(pg, "A %s back, by hand" % ans)
        ctx.close()
    # B. Keep refused, throwing, allowed
    ctx, pg = page(); first(pg)
    rec(pg, "B read", 2, "Oct 2026")
    mode(pg, "refuse"); pg.click("[data-keep]"); settle(pg, 400); rec(pg, "B refused")
    mode(pg, "ok"); pg.click("[data-keep]"); settle(pg, 400); rec(pg, "B kept", 3, "Oct 2026")
    ctx.close()
    ctx, pg = page(); first(pg); mode(pg, "throw"); pg.click("[data-keep]"); settle(pg, 400); rec(pg, "B threw"); ctx.close()
    # C. Keep being written while another month's sheet is read and kept
    ctx, pg = page(); first(pg); mode(pg, "ok", 1500); pg.click("[data-keep]"); settle(pg, 200)
    again(pg, "A_NOV"); rec(pg, "C nov read while oct is written")
    pg.wait_for_timeout(1700); rec(pg, "C oct written")
    mode(pg, "ok")
    if pg.locator("[data-keep]:not([disabled])").count(): pg.click("[data-keep]"); settle(pg, 400)
    rec(pg, "C after"); ctx.close()
    ctx, pg = page(); first(pg); mode(pg, "refuse", 1500); pg.click("[data-keep]"); settle(pg, 200)
    again(pg, "A_NOV"); pg.wait_for_timeout(1700); rec(pg, "C oct refused while nov is on the page")
    mode(pg, "ok")
    if pg.locator("[data-keep]:not([disabled])").count(): pg.click("[data-keep]"); settle(pg, 400)
    rec(pg, "C refused, after"); ctx.close()
    # D. upload and Keep; the same month again: Replace asked, Cancel, Replace them
    ctx, pg = page(); first(pg); pg.click("[data-keep]"); settle(pg, 400); rec(pg, "D kept", 3)
    again(pg, "A"); rec(pg, "D same month read", 2)
    pg.click("[data-keep]"); settle(pg, 300); rec(pg, "D replace asked", 2, "Replace them")
    pg.click("[data-replace-warn] .linkbtn"); settle(pg, 250); rec(pg, "D replace cancelled", 2)
    pg.click("[data-keep]"); settle(pg, 300); pg.click("[data-keep-sure]"); settle(pg, 400); rec(pg, "D replaced", 3)
    # the month box changed with a kept month on the page
    pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 250); rec(pg, "D month box changed")
    # E. a month kept: Change by hand, a figure changed, Cancel; Open
    pg.click("[data-kept-edit='202610']"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 200); rec(pg, "E change by hand", 1)
    pg.fill("[data-entry-row='0'] input[aria-label='TDS row 1']", "9,999"); settle(pg, 150)
    pg.click("[data-manual-cancel]"); settle(pg, 250); rec(pg, "E cancelled")
    pg.click("[data-kept-open='202610']"); settle(pg, 300); rec(pg, "E opened", 3)
    pg.click("[data-kept-edit='202610']"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 200); rec(pg, "E by hand again (the figure typed before Cancel)")
    ctx.close()
    # F. classic look: the same page
    ctx, pg = page(nl=False); first(pg); rec(pg, "F classic read", 2); pg.click("[data-keep]"); settle(pg, 400); rec(pg, "F classic kept", 3); ctx.close()
    return out
def same(a, b, wa, wb):
    keys = sorted(set(a) | set(b)); bad = 0
    for k in keys:
        if a.get(k) == b.get(k): continue
        bad += 1; x, y = a.get(k), b.get(k)
        parts = [f for f in (x if isinstance(x, dict) else {}) if not isinstance(y, dict) or x.get(f) != y.get(f)] or ["(whole)"]
        print("  differs at %r in %s" % (k, parts))
        for f in parts[:3]:
            if isinstance(x, dict) and isinstance(y, dict): print("    %s %s: %s\n    %s %s: %s" % (wa, f, json.dumps(x.get(f), ensure_ascii=False)[:600], wb, f, json.dumps(y.get(f), ensure_ascii=False)[:600]))
    ok(bad == 0, "%d steps: what is saved, kept, said and shown is the same in %s and %s (%d differ)" % (len(keys), wa, wb, bad))
    return bad == 0
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        if WRITE:
            got = flows(br, serve(SITE, PORT), False)
            os.makedirs(os.path.dirname(FX), exist_ok=True); json.dump(got, open(FX, "w"), ensure_ascii=False, indent=1, sort_keys=True)
            print("recorded %d steps from %s" % (len(got), SITE))
        else:
            print("== this build: the path, and every flow")
            got = flows(br, serve(SITE, PORT), True)
            n = sum(len(v["saves"]) for v in got.values() if isinstance(v, dict))
            ok(n > 20 and got["B kept"]["salary"] and not got["B refused"]["salary"] and got["D replaced"]["saves"][-1]["salary"], "the flows saved for real (%d saveBooks calls seen; refused: nothing kept; kept: rows in the books)" % n)
            ok(not any(v for v in got.values() if isinstance(v, bool)) and all(not v["ask"] for v in got.values() if isinstance(v, dict)), "no leave question on Payroll, as before")
            ok(not any(re.search(r"remove|delete|clear", b, re.I) for v in got.values() if isinstance(v, dict) for b in v["buttons"] if b != "Remove"), "no control removes a month, as before (the by-hand table's Remove takes out a row being typed)")
            print("== the same as the base (the fixture recorded from a base build)")
            ok(os.path.exists(FX), "the fixture is there")
            if os.path.exists(FX): same(got, json.load(open(FX)), "this build", "the base's record")
            if BASE:
                print("== the base build run now: " + BASE)
                same(got, flows(br, serve(BASE, PORT + 1), False), "this build", "the base build")
        br.close()
except Exception as e:
    import traceback; traceback.print_exc(); fails.append("crashed: %r" % (e,))
ok(not errors, "no page error (%r)" % errors[:3])
print("\nrun_payroll_same: %s (%d failed)" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
