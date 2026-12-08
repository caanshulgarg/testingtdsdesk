"""python3 run_upload_progress.py - an upload's one calm progress panel, on Bank and Sales (the owner, 08-Dec-2026:
"Loader while uploading bank statement or sales works very terribly..it should be calm and smooth..it should show
progress also"; then "when we upload a bank statement a loader moves round and round very fast — needs to be changed").
Made-up files only (tests/upload_progress_files.py), a made-up client. With the computer slowed 4 times (as a slow office
computer), for a 12-page text PDF statement, the same kind of statement as Excel and as CSV, and a GST sales register:
 - the progress is a short checklist of steps in one card (the owner's look B): "File opened", "Reading lines · page 3
   of 12 · 120 lines so far", "Matching ledgers" (on Sales "Reading invoices · 600 lines", "Checking against Tally"); a
   step once done never goes back; the card ends with every step ticked and the result, or stopped where it was with
   the reason in plain words;
 - only one loader on the page at any moment, never a spinning ring while a file is read, the page never blank;
 - no task longer than 200 ms while the PDF's pages are read (Excel: the sheet is opened in one go by the Excel
   reader, so 450 ms there); the drawing of the lines once read is one task, reported (not part of the reading);
 - the lines read are exactly those the readers give without the panel (the same rows), and add up to the file's;
 - a file that cannot be read is said plainly, no warning colours;
 - a slow reading shows the time taken after 2 s ("2 s");
 - the spinner left elsewhere turns calmly (1.6 s, ease-in-out); with reduced motion it does not turn.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_progress.py"""
import os, re, sys, json, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_progress_files as UF
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UPPROG_PORT") or 8471)
SLOW = float(os.environ.get("UPPROG_SLOW") or 4)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

TMP = tempfile.mkdtemp(prefix="upprog-")
F = UF.make(TMP)
open(os.path.join(TMP, "broken.pdf"), "wb").write(b"%PDF-1.4\n" + bytes(range(256)) * 16)
open(os.path.join(TMP, "no-heading.csv"), "w").write("1\n2\n3\n")
F["broken.pdf"] = os.path.join(TMP, "broken.pdf"); F["no-heading.csv"] = os.path.join(TMP, "no-heading.csv")
# what the files hold (made up here): lines, withdrawals and deposits; invoices and their total
def sums(rr): return [len(rr), round(sum(r["dr"] for r in rr), 2), round(sum(r["cr"] for r in rr), 2)]
import datetime
WANT = {"statement-12-pages.pdf": sums(UF.rows(700)), "statement-600-lines.xlsx": sums(UF.rows(600, seed=12, start=datetime.date(2026, 6, 1))),
        "statement-600-lines.csv": sums(UF.rows(600, seed=13, start=datetime.date(2026, 8, 1)))}
SALES = UF.sales_rows(600); SALES_WANT = [len(SALES), round(sum(float(r[-1]) for r in SALES), 2)]

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED_BANK = r"""async () => {
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain"; c.bankAccounts = [{id: "a1", bank: "ICICI Bank", acct: "000401004321", last4: "4321", ifsc: "ICIC0004321", ledger: "ICICI Bank"}];
  choiceConfirm(c, "bank:a1", "ICICI Bank");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.bank = null; await loadBank(c.id); render(); return true; }"""
SEED_SALES = r"""async () => { const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain"; S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); await loadBank(c.id); S.tab = "sales"; S.step = null; await loadSales(c.id); render(); return true; }"""
# what the page shows, looked at every 30 ms and after each step of the reading; the long tasks; the files chosen
WATCH = r"""(slowPages) => {
  const w = window.__w = {pcts: [], words: [], multi: [], spin: [], blank: 0, time: "", long: [], t0: performance.now(), matchAt: 0, endAt: 0, looks: 0};
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push([Math.round(e.startTime - w.t0), Math.round(e.duration)]))).observe({type: "longtask"}); } catch (e) {}
  const LOAD = '[data-up-prog], .busy-float, .busycard, .spinner, .up-spin, .open-loader, .nav-progress[data-on="1"], .pg-skel';
  const look = () => { w.looks++;
    const vis = [...document.querySelectorAll(LOAD)].filter((e) => e.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}) && e.getClientRects().length);
    const top = vis.filter((e) => !vis.some((o) => o !== e && o.contains(e)));
    if (top.length > 1) w.multi.push(top.map((e) => e.className || e.tagName).join(" + "));
    vis.filter((e) => e.matches(".spinner, .up-spin")).forEach((e) => w.spin.push(e.className));
    const app = document.querySelector("#app"); if (!app || app.innerText.trim().length < 40) w.blank++;
    const p = document.querySelector("[data-up-prog]");
    if (p) { const v = p.getAttribute("data-up-pct"); if (v) w.pcts.push(+v);
      const t = (p.querySelector('[data-up-step="now"] [data-up-words]') || {}).textContent || ""; if (t && w.words[w.words.length - 1] !== t) w.words.push(t);
      const tm = p.querySelector("[data-up-time]"); if (tm) w.time = tm.textContent; }
  };
  w.timer = setInterval(look, 30);
  if (typeof window.upStep === "function") { const real = window.upStep;
    window.upStep = (k, ...a) => { if (k === "match") w.matchAt = performance.now() - w.t0; if (k === "end") w.endAt = performance.now() - w.t0;
      const r = real(k, ...a); look(); setTimeout(look, 0);
      return slowPages && (k === "page" || k === "check") ? r.then(() => new Promise((ok) => setTimeout(ok, slowPages))) : r; }; }
  window.__files = null;
  document.addEventListener("change", (e) => { if (e.target && e.target.files && e.target.files.length) window.__files = [...e.target.files]; }, true);
}"""
STOP = "() => { const w = window.__w; clearInterval(w.timer); return {pcts: w.pcts, words: w.words, multi: w.multi.slice(0, 5), spin: w.spin.slice(0, 5), blank: w.blank, time: w.time, long: w.long, matchAt: w.matchAt, endAt: w.endAt, looks: w.looks}; }"
ROWS = "() => (B().rows || []).map((r) => [r.date, +r.debit || 0, +r.credit || 0, r.balance, r.narr])"
# the same file read again by the readers, without the panel's steps (as before the panel)
AGAIN = r"""async () => { const f = window.__files[0], keep = window.upStep; window.upStep = undefined;
  try { const p = await readStatement(f, () => {}); return p.rows.map((r) => [r.date, +r.debit || 0, +r.credit || 0, r.balance, r.narr]); } finally { window.upStep = keep; } }"""

def page(br, reduce=False):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce" if reduce else "no-preference")
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(400)
    return ctx, pg

def slow(ctx, pg, rate):
    cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate}); return cdp

def bank_case(br, name, budget, slow_pages=0, label=""):
    tag = label or name
    ctx, pg = page(br); pg.evaluate(SEED_BANK); pg.wait_for_timeout(800)
    # the parts the first upload loads, loaded first (a page open a while has them)
    pg.evaluate("() => Promise.all([typeof bankOv === 'function' ? bankOv() : 0, typeof ensurePdfJs === 'function' ? ensurePdfJs() : 0, typeof ensureXlsx === 'function' ? ensureXlsx() : 0]).catch(() => 0)")
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }")
    cdp = slow(ctx, pg, SLOW)
    pg.evaluate(WATCH, slow_pages)
    pg.set_input_files("#bankIn", F[name])
    try: pg.wait_for_function("() => !!(B() && !B().busy && document.querySelector('[data-upsay-card]'))", timeout=180000, polling=250)
    except Exception as e: ok(False, tag + ": the upload did not end: " + str(e).splitlines()[0][:100])
    pg.wait_for_timeout(600)
    w = pg.evaluate(STOP); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    rows = pg.evaluate(ROWS)
    print("    words seen: %s" % " / ".join(w["words"]))
    return ctx, pg, w, rows

def common(tag, w, words, least=3):
    ok(all(any(re.search(x, s) for s in w["words"]) for x in words), tag + ": the progress is said in plain words %s (%s)" % (words, " / ".join(w["words"])[:300]))
    back = [(a, b) for a, b in zip(w["pcts"], w["pcts"][1:]) if b < a]
    ok(len(w["pcts"]) >= least and not back, tag + ": the steps only move forward (%d looks, %s ... %s%s)" % (len(w["pcts"]), w["pcts"][:1], w["pcts"][-1:], "; back: %s" % back[:3] if back else ""))
    ok(not w["multi"], tag + ": one loader at a time (%s)" % (w["multi"][:2] or "one"))
    ok(not w["spin"], tag + ": no spinning ring while the file is read (%s)" % (w["spin"][:2] or "none"))
    ok(w["blank"] == 0, tag + ": the page never blank (%d looks)" % w["looks"])

def reading_tasks(w):
    end = w["matchAt"] or 1e9
    return [t for t in w["long"] if t[0] < end]

with sync_playwright() as p:
    br = p.chromium.launch()
    report = {}

    print("1. a 12-page PDF statement, at %gx slower" % SLOW)
    ctx, pg, w, rows = bank_case(br, "statement-12-pages.pdf", 200)
    common("PDF", w, [r"^File opened$", r"^Reading lines · page \d+ of 12", r"lines so far", r"^Matching ledgers$"])
    rt = reading_tasks(w); longest = max([t[1] for t in rt] or [0]); draw = max([t[1] for t in w["long"] if t[0] >= (w["matchAt"] or 1e9)] or [0])
    report["pdf"] = {"reading_longest_ms": longest, "after_reading_longest_ms": draw}
    ok(w["matchAt"] > 0 and longest <= 200, "PDF: no task over 200 ms while its pages are read (longest %d ms; the lines' drawing after: %d ms)" % (longest, draw))
    again = pg.evaluate(AGAIN)
    ok(rows == again and [len(rows), round(sum(r[1] for r in rows), 2), round(sum(r[2] for r in rows), 2)] == WANT["statement-12-pages.pdf"],
       "PDF: the 700 lines read are those the readers give without the panel, and add up (%d lines, %s)" % (len(rows), WANT["statement-12-pages.pdf"]))
    card = pg.locator("[data-upsay-card]")
    ct = card.first.inner_text() if card.count() else ""
    ok(card.count() == 1 and pg.locator('[data-upsay-card] [data-up-step="done"]').count() == 3 and pg.locator('[data-up-step="now"]').count() == 0 and "700 lines read" in ct and "Reading lines · 700 lines" in ct,
       "PDF: the same card ends with every step ticked, then the result and its next step (%s)" % ct.replace("\n", " / ")[:200])
    ctx.close()

    for name in ["statement-600-lines.xlsx", "statement-600-lines.csv"]:
        kind = name.rsplit(".", 1)[1].upper()
        print("2. the statement as %s, 600 lines" % kind)
        ctx, pg, w, rows = bank_case(br, name, 450)
        common(kind, w, [r"^File opened$", r"^Reading lines · 600 lines$", r"^Matching ledgers$"])
        rt = reading_tasks(w); longest = max([t[1] for t in rt] or [0])
        report[kind.lower()] = {"reading_longest_ms": longest, "after_reading_longest_ms": max([t[1] for t in w["long"] if t[0] >= (w["matchAt"] or 1e9)] or [0])}
        ok(longest <= 450, "%s: no task over 450 ms while it is read (the sheet opened in one go by the Excel reader; longest %d ms)" % (kind, longest))
        again = pg.evaluate(AGAIN)
        ok(rows == again and [len(rows), round(sum(r[1] for r in rows), 2), round(sum(r[2] for r in rows), 2)] == WANT[name], "%s: the lines are those the readers give, and add up (%d lines)" % (kind, len(rows)))
        ctx.close()

    print("3. a slow reading: the time taken shows after 2 s")
    ctx, pg, w, rows = bank_case(br, "statement-12-pages.pdf", 200, slow_pages=150, label="slow PDF")
    ok(re.match(r"^\d+ s$", w["time"] or "") is not None and int((w["time"] or "0 s").split()[0]) >= 2, "slow PDF: the time taken is shown (%r)" % w["time"])
    ok(len(rows) == 700, "slow PDF: all 700 lines")
    ctx.close()

    print("4. a file that cannot be read: said plainly, in the panel's place")
    ctx, pg, w, rows = bank_case(br, "broken.pdf", 200, label="broken PDF")
    card = pg.locator("[data-upsay-card]")
    stop = pg.locator('[data-upsay-card] [data-up-step="stop"]')
    ok(card.count() == 1 and stop.count() == 1 and "could not be opened" in stop.inner_text().lower() and pg.locator('[data-up-step="now"]').count() == 0,
       "broken PDF: the card stops at the step it reached, the reason in plain words under it (%s)" % (stop.inner_text().replace("\n", " / ")[:160] if stop.count() else card.first.inner_text()[:120] if card.count() else "none"))
    ok(pg.locator(".up-card.up-bad, .up-card.up-warn").count() == 0, "broken PDF: no warning colours on it")
    ok(not w["multi"] and not w["spin"], "broken PDF: one loader at a time, no spinning ring")
    ctx.close()

    print("5. a GST sales register (600 invoices) on Sales")
    ctx, pg = page(br); pg.evaluate(SEED_SALES); pg.wait_for_timeout(800)
    pg.evaluate("() => (typeof loadRegisters === 'function' ? loadRegisters() : 0)")
    cdp = slow(ctx, pg, SLOW)
    pg.evaluate(WATCH, 0)
    pg.set_input_files("#salesIn", F["sales-register-600.csv"])
    try: pg.wait_for_function("() => !!(S.sheetImp && !S.sheetImp.busy && document.querySelector('#app [data-sheet-step]'))", timeout=120000, polling=250)
    except Exception as e: ok(False, "Sales: the reading did not end: " + str(e).splitlines()[0][:100])
    pg.wait_for_timeout(500)
    w = pg.evaluate(STOP); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    print("    words seen: %s" % " / ".join(w["words"]))
    common("Sales", w, [r"^Reading invoices · 600 lines", r"^Checking against Tally$"], least=2)
    longest = max([t[1] for t in w["long"]] or [0]); report["sales"] = {"longest_ms": longest}
    docs = pg.evaluate("() => SheetImport.st().docs.map((d) => [d.no, d.date, +d.total || 0])")
    direct = pg.evaluate("() => { const st = SheetImport.st(); return SheetFmt.apply(st.fmt, st.read.grid, st.hi, CO(), 'sales').map((d) => [d.no, d.date, +d.total || 0]); }")
    ok(docs == direct and [len(docs), round(sum(d[2] for d in docs), 2)] == SALES_WANT, "Sales: the 600 invoices are those the register's format gives, and add up (%d, %s)" % (len(docs), SALES_WANT))
    res = pg.locator("#app [data-up-result]")
    ok(pg.locator('#app [data-up-step="now"]').count() == 0 and pg.locator('#app [data-up-step="done"]').count() == 3 and res.count() == 1 and "600 invoices read" in res.inner_text() and pg.locator('#app [data-sheet-step="check"]').count() == 1,
       "Sales: every step ticked, the result line, then the questions (%s)" % (res.inner_text() if res.count() else "no result line"))
    pg.evaluate("() => SheetImport.close()"); pg.wait_for_timeout(300)
    pg.set_input_files("#salesIn", F["no-heading.csv"]); pg.wait_for_timeout(1500)
    err = pg.locator('#app [data-up-step="stop"]')
    ok(err.count() == 1 and "No header row" in err.inner_text() and pg.locator("#app [data-sheet-panel] .bk-alert").count() == 0,
       "Sales: a sheet that cannot be read is said plainly in the panel, no warning colours (%s)" % (err.inner_text()[:120] if err.count() else "nothing"))
    ctx.close()

    print("6. the spinner left on other pages: calm; with reduced motion, still")
    for reduce in (False, True):
        ctx, pg = page(br, reduce)
        a = pg.evaluate("() => { const e = document.createElement('span'); e.className = 'spinner'; document.querySelector('#app').appendChild(e); const s = getComputedStyle(e); const r = [s.animationName, s.animationDuration, s.animationTimingFunction]; e.remove();"
                        "const u = document.createElement('div'); u.innerHTML = '<div class=upp><ol><li class=\"upp-step upp-now\"><span class=upp-dot></span></li></ol></div>'; document.querySelector('#app').appendChild(u); const t = getComputedStyle(u.querySelector('.upp-dot')); r.push(t.animationName, t.animationDuration); u.remove(); return r; }")
        if not reduce: ok(a[0] == "spin" and a[1] == "1.6s" and "ease-in-out" in a[2] and a[3] == "upp-breathe" and a[4] == "2.4s", "the spinner turns once in 1.6 s, easing in and out; the step going on breathes every 2.4 s (%s)" % a)
        else: ok(a[0] == "spin-pulse" and a[3] == "none", "reduced motion: the spinner does not turn (a soft pulse), the step going on is still (%s)" % a)
        ctx.close()
    br.close()
    print("    longest tasks at %gx: %s" % (SLOW, json.dumps(report)))
ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
