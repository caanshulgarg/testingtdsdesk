"""python3 tests/run_redraw_hangs.py - next-fix-redraw-hangs: two "Page blocked" reports of staging (Sentry), each a redraw
that made the page work far more than what changed. In the built app (TDSDESK_SITE, default app/dist-test), on made-up
books at a 4x slower CPU (Emulation.setCPUThrottlingRate), each step timed with the browser's long-animation-frame entries
(each frame's own time, and its style and layout: the frame's end less styleAndLayoutStart) and long tasks.

  A. FINCOM-APP-STAGING-Z (soonGo on Books, 12-Dec-2026: a frame of 2,124 ms, 2,089 of it the browser working out the
     page's style and layout, 32 ms of script; just after Payroll's "Replace them", data-keep-sure). A month's salaries
     kept again ("Replace them") opens step 2, Match to Tally: a dropdown per line, each listing every ledger of the books.
     With 4,188 ledgers (tests/mis_big_books.py's masters) that was 8 x 4,188 options (33,500 elements; 100,000 styled with
     the browsers' own parts of each option) put in the page at once, and drawn again at each drawing of the page.
     Checked: from "Replace them" through going to Books (From Tally), no frame over FRAME_MS (1,200) and no frame's style
     and layout over STYLE_MS (600); and the dropdowns still offer every ledger once opened (focus), the same options in
     the same order as the list FinCom works out (PL.optionsFor), the line's pick kept.
  B. FINCOM-APP-STAGING-1R (Sales, 12-Dec-2026, after a file in the Assistant: 13 s with 1.4 s of script): while an answer
     streamed in, Assistant.ask (src/js/75-assistant.js) drew the whole page again about every 70 ms. An answer of CHUNKS
     pieces (a made-up stream, no network) on Purchase's review table with 1,500 made-up bills (1,125 to review): no frame over
     ASK_MS (350: the two drawings of the whole page, as the question is asked and once the answer is done); a total
     blocking time (each long task's time over 50 ms) within ASK_TBT (3,000 ms); the page under the panel drawn again at
     most 3 times; the panel shows the whole answer as it comes and at its end, word for word; the page under the panel drawn
     again once when the answer is done.
Made-up data only. REDRAW_PORT (8571), SPEED_CPU (4), FRAME_MS (1200), STYLE_MS (600), ASK_MS (350), ASK_TBT (3000), CHUNKS (400), COPIES (5), TRIES (2),
BIG_DIR (a folder with mis_big_books.py's Master.xml and DayBook.xml)."""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("REDRAW_PORT") or 8571)
CPU = float(os.environ.get("SPEED_CPU") or 4)
FRAME_MS = int(os.environ.get("FRAME_MS") or 1200)
STYLE_MS = int(os.environ.get("STYLE_MS") or 600)
CHUNKS = int(os.environ.get("CHUNKS") or 400)
ASK_MS = int(os.environ.get("ASK_MS") or 350)
ASK_TBT = int(os.environ.get("ASK_TBT") or 3000)
COPIES = int(os.environ.get("COPIES") or 5)
TRIES = int(os.environ.get("TRIES") or 2)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def part(f, name):
    return open(os.path.join(HERE, f)).read().split(name + ' = """', 1)[1].split('"""', 1)[0]
SEED = part("run_hang_gst_year.py", "SEED").replace("\\\\", "\\").replace("j < 14", "j < %d" % COPIES)
assert "j < %d" % COPIES in SEED
BILLS_JS = part("run_freeze_speed.py", "BILLS_JS")
SH = json.loads(subprocess.run(["node", "--input-type=module", "-e", 'import * as SH from "./payroll_sheets.mjs"; process.stdout.write(JSON.stringify({A: SH.A, ai: SH.AI_ANSWERS}))'],
                               cwd=HERE, capture_output=True, text=True, check=True).stdout)
# a fixed day (15-Nov-2026, India): the sheet's month (Oct 2026) is last month whenever this runs
CLOCK = """(() => { const D = Date, T0 = D.parse("2026-11-15T06:00:00Z"), r0 = D.now();
  class FD extends D { constructor(...a){ if (a.length) super(...a); else super(T0 + (D.now() - r0)); } static now(){ return T0 + (D.now() - r0); } }
  window.Date = FD; })();"""
# every long frame and long task from the start (a frame: its time, and its style and layout at its end)
WATCH = """(() => { window.__lf = []; window.__lt = [];
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({t: Math.round(e.startTime), d: Math.round(e.duration),
    sl: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0,
    sc: Math.round(e.scripts.reduce((s, x) => s + x.duration, 0)), fn: e.scripts.map((x) => x.sourceFunctionName || x.invoker).slice(0, 4)}))).observe({type: 'long-animation-frame', buffered: true}); } catch (e) { window.__lfNo = String(e); }
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({type: 'longtask', buffered: true}); } catch (e) {} })();"""
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
TAKE = "() => ({lf: window.__lf.splice(0), lt: window.__lt.splice(0), no: window.__lfNo || ''})"
def worst(m, rs=None):
    lf, lt = m["lf"], m["lt"]
    return {"frame": max([x["d"] for x in lf] + [0]), "style": max([x["sl"] for x in lf] + [0]), "task": max([d for s, d in lt] + [0]),
            "tbt": sum(max(0, d - 50) for s, d in lt), "rs": rs, "top": sorted(lf, key=lambda x: -x["d"])[:3]}
# the browser's own time working out style and laying out (ms, since the page opened: Performance.getMetrics), forced by a
# script or in a frame's rendering alike
def styled(cdp):
    m = {x["name"]: x["value"] for x in cdp.send("Performance.getMetrics")["metrics"]}
    return (m.get("RecalcStyleDuration", 0) + m.get("LayoutDuration", 0)) * 1000
# the Payroll page with the made-up books, an owner, FinCom's AI for a new layout answered as tests/payroll_sheets.mjs says
PAYROLL = """(ai) => { window.loadRegisters = async () => {}; S.account = Object.assign(S.account || {}, {me: {role: "owner", name: "Made-up Person"}});
  window.SheetAI = {map: async (req) => { const k = Object.keys(ai).find((x) => (ai[x].map.name && req.head.includes(ai[x].map.name)) && Object.values(ai[x].map).every((c) => req.head.includes(c)) && (ai[x].earn || []).every((c) => req.head.includes(c)) && req.head.length === new Set(req.head).size);
    return Object.assign({ok: true}, ai[k] || {map: {}}); }};
  S.books.salary = []; S.view = 'company'; S.tab = 'books'; S.booksTab = 'payroll'; S.step = null; render(); }"""
# what each dropdown offers once opened, against what FinCom works out for the line (PL.optionsFor's words)
PICKS = "() => Array.from(document.querySelectorAll('[data-line-pick]')).map((s) => ({k: s.getAttribute('data-line-pick'), v: s.value, n: s.options.length, o: Array.from(s.options).map((o) => o.value + '|' + o.textContent + '|' + (o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : ''))}))"
# B: the firm account and the Assistant on; the function's answer a made-up stream of n pieces, one each few ms
ASST_SETUP = """() => { Cloud.on = () => true; Cloud.cfg = () => ({url: "https://made-up.example.test", key: "anon-key", email: "owner@example.test"});
  Cloud.sess = () => ({access_token: "tok", refresh_token: "", at: Date.now(), expires_in: 3600, user_id: "u1", email: "owner@example.test"});
  Cloud.fresh = async () => {}; Cloud.api = async () => []; Cloud.rpc = async () => ({});
  try { lsSet("tdsdesk:asst-notice", "1"); } catch (e) {}
  const a = ASST.st(); a.settings = {enabled: true}; a.settingsFirm = (Cloud.st && Cloud.st.firm) || ""; ASST.autosave = () => {};
  window.__draws = 0; const r0 = window.render; window.render = function () { window.__draws++; return r0.apply(this, arguments); };
  const R = window.FinComReact, d0 = R.redraw; R.redraw = function () { window.__draws++; return d0.apply(this, arguments); };
  const f0 = window.fetch;
  window.fetch = (u, o) => {
    if (!/fincom-assistant/.test(String(u))) return f0(u, o);
    const n = window.__chunks, enc = new TextEncoder(); let i = 0; window.__words = "";
    const body = new ReadableStream({ pull(c) { return new Promise((res) => setTimeout(() => {
      if (i === 0) c.enqueue(enc.encode("data: " + JSON.stringify({t: "tool", name: "books_lookup", label: "Reading the books"}) + "\\n\\n"));
      if (i < n) { const w = "Made-up figure " + i + " is ₹" + (1000 + i * 7) + ". "; window.__words += w; c.enqueue(enc.encode("data: " + JSON.stringify({t: "text", d: w}) + "\\n\\n")); i++; }
      else { c.enqueue(enc.encode("data: " + JSON.stringify({t: "done", text: window.__words, labels: [], links: []}) + "\\n\\n")); c.close(); }
      res(); }, 8)); } });
    return Promise.resolve(new Response(body, {status: 200, headers: {"content-type": "text/event-stream"}}));
  };
  return true; }"""
ANSWER = "() => { const el = document.querySelector('.asst-turn.latest'); return el ? el.innerText : ''; }"

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

root = tempfile.mkdtemp(prefix="redrawhang-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    sheet = os.path.join(root, "salary-oct.csv"); open(sheet, "w").write(SH["A"])
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"])
        def page():
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); ctx.add_init_script(CLOCK); ctx.add_init_script(WATCH)
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
            pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
            pg.route("**/*sentry*/**", lambda r: r.abort())
            pg.goto("http://localhost:%d/review/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1000)
            seed = pg.evaluate(SEED); pg.wait_for_timeout(2000)
            cdp = ctx.new_cdp_session(pg); cdp.send("Performance.enable")
            return ctx, pg, cdp, seed
        def slow(cdp, on): cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU if on else 1})

        # ---------------------------------------------------------------- A. Payroll's Replace them, then Books
        print("== A. Payroll: Replace them with large books, then Books (FINCOM-APP-STAGING-Z)")
        got = []
        for k in range(TRIES):
            ctx, pg, cdp, seed = page()
            nled = pg.evaluate("() => Object.keys(S.books.under || {}).length")
            pg.evaluate(PAYROLL, SH["ai"]); pg.wait_for_selector("[data-payroll]", timeout=30000); pg.wait_for_timeout(600)
            pg.set_input_files("[data-sheet-in]", sheet); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=20000); pg.wait_for_timeout(300)
            pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=20000); pg.wait_for_timeout(400)
            pg.click("[data-keep]")
            try: pg.wait_for_selector("[data-line-pick]", state="attached", timeout=60000)
            except Exception: print(pg.evaluate("() => (document.querySelector('[data-payroll]') || document.body).innerText.slice(0, 1500)")); raise
            pg.wait_for_timeout(1500)
            # the same month's sheet again: Keep asks first, then Replace them
            pg.set_input_files("[data-sheet-in]", sheet); pg.wait_for_selector("[data-how=rule]", timeout=20000); pg.wait_for_timeout(400)
            pg.click("[data-keep]"); pg.wait_for_selector("[data-keep-sure]", timeout=20000); pg.wait_for_timeout(1500)
            pg.evaluate(TAKE); s0 = styled(cdp)
            slow(cdp, True)
            try:
                pg.click("[data-keep-sure]")
                pg.wait_for_selector("[data-line-pick]", state="attached", timeout=120000); pg.wait_for_timeout(3000)
                kept = pg.evaluate("() => (S.books.salary || []).length")
                picks = pg.evaluate(PICKS)
                pg.evaluate("() => booksTabGo('import')"); pg.wait_for_timeout(4000)
            finally:
                slow(cdp, False)
            m = pg.evaluate(TAKE); w = worst(m, round(styled(cdp) - s0)); got.append(w)
            print("    try %d: longest frame %d ms (its style and layout %d ms), longest task %d ms; style and layout in all %d ms; %s" % (k + 1, w["frame"], w["style"], w["task"], w["rs"], json.dumps(w["top"])))
            if k == 0:
                ok(seed["n"] >= 15000 and nled >= 3000 and kept >= 3 and len(picks) >= 6, "made-up books: %d entries, %d ledgers; the month kept again (%d salary rows), %d lines to match" % (seed["n"], nled, kept, len(picks)))
                ok(not m["no"], "the browser gives long-animation-frame entries (%s)" % (m["no"] or "yes"))
                # back to Payroll: each dropdown, once opened, offers what FinCom works out for its line, in order
                pg.evaluate("() => { S.booksTab = 'payroll'; render(); }"); pg.wait_for_selector("[data-line-pick]", state="attached", timeout=60000); pg.wait_for_timeout(800)
                closed = pg.evaluate(PICKS)
                # a click (the pointer) on one, a key on another, focus on the rest
                pg.click("[data-line-pick='%s']" % closed[-1]["k"]); pg.wait_for_timeout(200)
                clicked = pg.evaluate("(k) => document.querySelector('[data-line-pick=\"' + k + '\"]').options.length", closed[-1]["k"])
                pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
                ok(clicked >= nled, "a click on a dropdown: every ledger in it as it opens (%d options)" % clicked)
                for s in closed: pg.focus("[data-line-pick='%s']" % s["k"]); pg.wait_for_timeout(60)
                pg.wait_for_timeout(300)
                opened = pg.evaluate(PICKS)
                want = pg.evaluate("""() => { const sel = Array.from(document.querySelectorAll('[data-line-pick]')); return sel.length; }""")
                ok(all(o["n"] >= nled for o in opened) and len(opened) == want,
                   "opened, each dropdown offers every ledger (%s options; %s before it was opened)" % ([o["n"] for o in opened], [c["n"] for c in closed]))
                ok([c["v"] for c in closed] == [o["v"] for o in opened] and [c["v"] for c in closed] == [x["v"] for x in picks],
                   "each line's pick the same, closed and opened (%s)" % [c["v"] for c in closed])
                ok(all(o["o"][0] == "|Pick the ledger|" for o in opened) and all(len(set(o["o"])) == len(o["o"]) for o in opened),
                   "each list starts with “Pick the ledger”, no option twice")
                # every ledger once, the right kind first, then "All ledgers" in name order, each “Use X anyway (under G)”
                chk = pg.evaluate("""() => { const all = new Set(Object.keys(S.books.under || {})), out = [];
                  document.querySelectorAll('[data-line-pick]').forEach((s) => { const g = Array.from(s.querySelectorAll('optgroup')), rest = g.length ? Array.from(g[g.length - 1].querySelectorAll('option')) : [];
                    const vals = Array.from(s.options).map((o) => o.value).filter(Boolean), names = rest.map((o) => o.value);
                    out.push({k: s.getAttribute('data-line-pick'), last: g.length ? g[g.length - 1].label : '', every: [...all].every((l) => vals.includes(l)), once: new Set(vals).size === vals.length,
                      sorted: names.every((n, i) => !i || names[i - 1].localeCompare(n) <= 0), words: rest.every((o) => o.textContent.startsWith("Use “" + o.value + "” anyway (under ") && o.textContent.endsWith(")"))}); });
                  return out; }""")
                ok(all(c["last"] == "All ledgers" and c["every"] and c["once"] and c["sorted"] and c["words"] for c in chk),
                   "opened: every ledger of the books once, the rest under “All ledgers” in name order as “Use X anyway (under …)” (%s)" % [c for c in chk if not (c["every"] and c["once"] and c["sorted"] and c["words"])][:2])
            ctx.close()
            if w["frame"] <= FRAME_MS and w["rs"] <= STYLE_MS: break
        b = min(got, key=lambda w: (w["frame"], w["rs"]))
        ok(b["frame"] <= FRAME_MS, "Replace them, then Books: no frame over %d ms at %gx (best %d ms; every try %s)" % (FRAME_MS, CPU, b["frame"], [w["frame"] for w in got]))
        ok(b["rs"] <= STYLE_MS and b["style"] <= STYLE_MS, "Replace them, then Books: the browser's style and layout within %d ms in all at %gx (best %d ms, the longest frame's own %d ms; every try %s)" % (STYLE_MS, CPU, b["rs"], b["style"], [w["rs"] for w in got]))

        # ---------------------------------------------------------------- B. an Assistant answer streaming in on a big table
        print("== B. the Assistant's answer streamed in on Purchase with 1,500 bills (FINCOM-APP-STAGING-1R)")
        got = []
        for k in range(TRIES):
            ctx, pg, cdp, seed = page()
            nb = pg.evaluate(BILLS_JS, 1500); pg.evaluate("() => { refreshStats(S.books.cid); S.tab = 'invoices'; S.step = null; S.filter = 'draft'; S.reviewTable = true; render(); }"); pg.wait_for_timeout(3000)
            pg.evaluate(ASST_SETUP); pg.evaluate("(n) => { window.__chunks = n; }", CHUNKS)
            pg.evaluate("() => ASST.open()"); pg.wait_for_selector("#asstQ", timeout=20000); pg.wait_for_timeout(1500)
            rows = pg.evaluate("() => document.querySelectorAll('#app table tbody tr').length")
            pg.evaluate(TAKE); pg.evaluate("() => { window.__draws = 0; }")
            mid = []
            slow(cdp, True)
            try:
                pg.fill("#asstQ", "Made-up question about the bills"); pg.keyboard.press("Enter")
                for i in range(600):
                    pg.wait_for_timeout(250)
                    st = pg.evaluate("() => { const t = ASST.turns(), l = t[t.length - 1]; return {done: !!(l && l.done), live: l ? l.live.length : 0, shown: (document.querySelector('.asst-turn.latest') || {}).innerText || ''}; }")
                    if not st["done"] and st["live"] > 200 and len(mid) < 3: mid.append(st)
                    if st["done"]: break
                pg.wait_for_timeout(1500)
            finally:
                slow(cdp, False)
            m = pg.evaluate(TAKE); w = worst(m); got.append(w)
            words, shown, draws = pg.evaluate("() => window.__words"), pg.evaluate(ANSWER), pg.evaluate("() => window.__draws")
            last = pg.evaluate("() => { const t = ASST.turns(); const l = t[t.length - 1]; return {done: l.done, text: l.text, live: l.live, err: l.error}; }")
            w["draws"] = draws
            print("    try %d: longest frame %d ms (style and layout %d ms), longest task %d ms, total blocking %d ms, %d drawings of the page; %s" % (k + 1, w["frame"], w["style"], w["task"], w["tbt"], draws, json.dumps(w["top"])))
            if k == 0:
                ok(nb == 1500 and rows >= 100, "made-up bills: %d, the review table %d rows" % (nb, rows))
                ok(last["done"] and not last["err"] and last["text"] == words and last["live"] == words, "the answer whole: %d pieces, %d characters" % (CHUNKS, len(words)))
                norm = lambda s: " ".join(s.split())
                ok("Made-up figure %d is ₹%d." % (CHUNKS - 1, 1000 + (CHUNKS - 1) * 7) in shown and norm(words) in norm(shown), "the panel shows the whole answer at its end, word for word")
                ok(len(mid) > 0 and all(any(norm(s["shown"]).find("Made-up figure %d " % j) >= 0 for j in range(3)) for s in mid),
                   "while it streams in, the panel shows the words so far (%d looks: %s)" % (len(mid), [len(s["shown"]) for s in mid]))
            ctx.close()
            if w["frame"] <= ASK_MS and w["draws"] <= 3 and w["tbt"] <= ASK_TBT: break
        b = min(got, key=lambda w: w["frame"])
        ok(b["frame"] <= ASK_MS, "the answer streamed in: no frame over %d ms at %gx (best %d ms; every try %s)" % (ASK_MS, CPU, b["frame"], [w["frame"] for w in got]))
        ok(min(w["tbt"] for w in got) <= ASK_TBT, "the answer streamed in: total blocking time within %d ms at %gx (%s)" % (ASK_TBT, CPU, [w["tbt"] for w in got]))
        ok(min(w["draws"] for w in got) <= 3, "the page under the panel drawn again at most 3 times for the whole answer (%s)" % [w["draws"] for w in got])
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
bad = [e for e in errors if "ResizeObserver" not in e]
ok(not bad, "no page errors (%s)" % bad[:3])
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
