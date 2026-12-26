"""python3 tests/run_bank_window_speed.py - next-fix-bank-speed4: what was left slow on a big client's Bank page after
de5169c37 (measured at a 4x slower CPU, 4,000 ledgers, 5,000 lines, 4,000 of them drawn):
  - a drawing of the page after a cloud answer (render) took about 2.25 s: every line drawn was drawn again;
  - while the lines are suggested (bankSuggestSoft, src/js/22) the page was drawn every second, about 1.4 s each time;
  - the first frame after all the lines were drawn took 2-3 s (the browser laid out 4,000 lines; padForBars looked at the
    whole page).
Now the Bank list draws only the lines in sight and a few screens around them (ListTable's `win`, app/src/parts/ListTable.jsx);
the box (or the page) is as tall as all of them, and the lines drawn follow the scroll.
Made-up data only: a client of LEDGERS (4,000) ledgers and a statement of LINES (5,000) lines (a fifth ready, a fifth
suggested, the rest to give a ledger), every line to review drawn (Show more to the end). Checks, at SPEED_CPU (4x) slower:
  A. the first frame: all the lines to review drawn at once (Show more to the end): no task over TASK_MS (500) and no frame over
     TASK_MS;
  B. a drawing of the page, as after a cloud answer: no task or frame over TASK_MS;
  C. the lines suggested again in parts (bankSuggestSoft, its drawing every second), its first SUGGEST_S (20)
     seconds: no task or frame over TASK_MS;
then, at the normal speed, that the page works as before:
  D. the same lines in the same order, each showing the same words, and the same foot (count and totals) as the whole list
     drawn at once (printed: the list is drawn whole for the browser's Print);
  E. scrolling the box to its end draws the last lines; the keys: End goes to the last line of the list (drawn, in sight),
     Up to the one before it, Home to the first, Enter opens the current line's ledger box;
  F. Select all ticks every line (the lines drawn later too);
  G. find in the page (Ctrl+F): a line far below is found (its words are in the page, hidden until found); found, it is
     drawn and in sight;
  I. (review of 846230a08) a line whose box has the keys, and a line's open split, stay drawn when scrolled away: what was
     typed in them is kept, and the keys;
  J. the drawer's next line, 200 times: the list follows it (its line drawn, in sight); closed, the keys go to that line;
  H. a phone (390 x 844): the page scrolls, the lines drawn follow it to the last one, in the same order.
Runs on the React build: TDSDESK_SITE=../app/dist-test (default) python3 tests/run_bank_window_speed.py"""
import os, sys, re, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import ast
# the same made-up client and statement as run_hang_bank_saving.py (its constants, read without running it)
_C = {n.targets[0].id: n.value.value for n in ast.parse(open(os.path.join(HERE, "run_hang_bank_saving.py")).read()).body
      if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and isinstance(n.value, ast.Constant)}
BANK, READY = _C["BANK"], _C["READY"]
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BANK_WIN_PORT") or 8653)
LEDGERS = int(os.environ.get("LEDGERS") or 4000)
LINES = int(os.environ.get("LINES") or 5000)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = float(os.environ.get("TASK_MS") or 500)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
WATCH = """() => { window.__lf = []; window.__lt = [];
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({d: Math.round(e.duration), sl: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0,
    fn: e.scripts.filter((x) => x.duration > 20).map((x) => [x.sourceFunctionName || x.invoker, Math.round(x.duration), Math.round(x.forcedStyleAndLayoutDuration), (x.sourceURL || '').split('/').pop() + ':' + x.sourceCharPosition]).slice(0, 4)}))).observe({type: 'long-animation-frame'}); } catch (e) {}
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask'}); }"""
TAKE = "() => { const r = {task: Math.max(0, ...window.__lt), frame: Math.max(0, ...window.__lf.map((x) => x.d)), top: window.__lf.sort((a, b) => b.d - a.d).slice(0, 2)}; window.__lt = []; window.__lf = []; return r; }"
ROWS = "() => [...document.querySelectorAll('#app table[data-list=\\'bank\\'] > tbody > tr[data-rid]')]"
# every line drawn, in order, with its words (each cell's, the tick box's and the boxes' values aside)
DRAWN = "() => (" + ROWS + ")().map((tr) => [tr.dataset.rid, tr.innerText.replace(/\\s+/g, ' ').trim()])"
FOOT = "() => (document.querySelector('#app table[data-list=\\'bank\\'] tfoot') || {}).innerText || ''"
BOX = "() => { const b = document.querySelector('#app .bk-smart .bk-tablewrap'); return b && b.scrollHeight > b.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(b).overflowY) ? b : null; }"
# scrolls the box (or the page) from the top to its end, a screen at a time, gathering the lines drawn on the way
WALK = """async () => { const box = (%s)(), seen = new Map(), order = [];
  const top = () => box ? box.scrollTop : scrollY, set = (y) => { if (box) box.scrollTop = y; else scrollTo(0, y); };
  const h = () => box ? box.clientHeight : innerHeight, end = () => box ? box.scrollHeight - box.clientHeight : document.documentElement.scrollHeight - innerHeight;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  set(0); await frame(); await frame();
  for (let i = 0; i < 20000; i++) {
    for (const [id, t] of (%s)()) if (!seen.has(id)) { seen.set(id, t); order.push(id); }
    if (top() >= end() - 1) break;
    set(Math.min(end(), top() + h() * 0.8)); await frame(); await frame();
  }
  return {order, texts: order.map((id) => seen.get(id))}; }""" % (BOX, DRAWN)
# the whole list drawn at once (as for the browser's Print: ListTable's drawAll)
WHOLE = """async () => { dispatchEvent(new Event('beforeprint')); await new Promise((r) => setTimeout(r, 300)); const d = (%s)(), f = (%s)();
  dispatchEvent(new Event('afterprint')); await new Promise((r) => setTimeout(r, 300)); return {order: d.map((x) => x[0]), texts: d.map((x) => x[1]), foot: f}; }""" % (DRAWN, FOOT)
INSIGHT = """(id) => { const tr = document.querySelector('#app table[data-list=\\'bank\\'] tr[data-rid="' + id + '"]'); if (!tr) return 'not drawn';
  const r = tr.getBoundingClientRect(), b = (%s)(), v = b ? b.getBoundingClientRect() : {top: 0, bottom: innerHeight};
  return r.bottom > v.top && r.top < v.bottom ? 'in sight' : 'drawn, out of sight'; }""" % BOX

srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None; threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.route(re.compile(r"^https://[^/]+/(rest|auth|functions|storage|realtime)/v1/.*"), lambda r: r.fulfill(status=200, body="[]", content_type="application/json"))
        pg.route("**/*sentry*/**", lambda r: r.abort())
        pg.goto(URL); pg.evaluate(READY)
        cid = pg.evaluate(BANK, [LEDGERS, LINES])
        pg.goto("about:blank"); pg.goto(URL + "#/today"); pg.evaluate(READY); pg.wait_for_timeout(800)
        pg.evaluate("(cid) => { openCompany(cid).then(() => goClient('bank')); }", cid)
        pg.wait_for_function("() => typeof B === 'function' && B() && B().rows.length > 0 && !B().sugRun && document.querySelector('#app table[data-list=\\'bank\\'] tbody tr')", timeout=600000, polling=500)
        pg.evaluate("() => { const b = B(); b.filter = 'review'; b.limit = 100; render(); }"); pg.wait_for_timeout(2000)
        review = pg.evaluate("() => B().rows.filter((r) => r.state === 'attention' || r.state === 'suggested').length")
        cdp = ctx.new_cdp_session(pg); pg.evaluate(WATCH)
        slow = lambda on: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU if on else 1})

        print("A. the first frame: all %d lines to review drawn at once (Show more to the end), %gx slower CPU" % (review, CPU))
        pg.evaluate(TAKE); slow(True)
        pg.evaluate("() => { B().limit = 100000; render(); }"); pg.wait_for_timeout(6000)
        m = pg.evaluate(TAKE); slow(False)
        ok(m["task"] <= TASK_MS and m["frame"] <= TASK_MS, "longest task %d ms, longest frame %d ms (within %d) %s" % (m["task"], m["frame"], TASK_MS, json.dumps(m["top"])))
        pg.wait_for_timeout(1500)

        print("B. a drawing of the page, as after a cloud answer")
        worst = {"task": 0, "frame": 0}
        for k in range(2):
            pg.evaluate(TAKE); slow(True)
            pg.evaluate("() => { setTimeout(() => render(), 0); }"); pg.wait_for_timeout(4000)
            m = pg.evaluate(TAKE); slow(False); pg.wait_for_timeout(800)
            worst = {"task": max(worst["task"], m["task"]), "frame": max(worst["frame"], m["frame"]), "top": m["top"]}
        ok(worst["task"] <= TASK_MS and worst["frame"] <= TASK_MS, "longest task %d ms, longest frame %d ms (within %d) %s" % (worst["task"], worst["frame"], TASK_MS, json.dumps(worst["top"])))

        print("C. the lines suggested again in parts (bankSuggestSoft), the page drawn as they come")
        pg.evaluate("() => { window.__draws = 0; const r0 = window.render; window.render = function () { window.__draws++; return r0.apply(this, arguments); }; window.__r0 = r0; }")
        pg.evaluate(TAKE); slow(True)
        pg.evaluate("() => { const b = B(); bankSuggestSoft(b, b.cur, 1); }")
        # SUGGEST_S (20) seconds of it at the slower CPU (the whole run took minutes there before), then to its end
        pg.wait_for_timeout(int(float(os.environ.get("SUGGEST_S") or 20) * 1000))
        m = pg.evaluate(TAKE); slow(False)
        draws = pg.evaluate("() => window.__draws")
        pg.wait_for_function("() => !B().sugRun", timeout=300000, polling=500); pg.wait_for_timeout(1000)
        pg.evaluate("() => { window.render = window.__r0; }")
        ok(m["task"] <= TASK_MS and m["frame"] <= TASK_MS, "longest task %d ms, longest frame %d ms (within %d), %d drawings %s" % (m["task"], m["frame"], TASK_MS, draws, json.dumps(m["top"])))
        pg.evaluate("() => { const b = B(); b.filter = 'review'; b.limit = 100000; render(); }"); pg.wait_for_timeout(2000)

        print("D. the same lines, order, words and foot as the whole list")
        whole = pg.evaluate(WHOLE)
        walk = pg.evaluate(WALK)
        foot = pg.evaluate(FOOT)
        ok(len(whole["order"]) == review, "the whole list: %d lines (%d to review)" % (len(whole["order"]), review))
        ok(walk["order"] == whole["order"], "scrolled through: %d lines drawn on the way, in the same order (first difference at %s)" % (len(walk["order"]),
           next((i for i, (a, b) in enumerate(zip(walk["order"], whole["order"])) if a != b), "none")))
        bad = [i for i, (a, b) in enumerate(zip(walk["texts"], whole["texts"])) if a != b]
        ok(not bad, "each line shows the same words (%d differ%s)" % (len(bad), (": %r / %r" % (walk["texts"][bad[0]][:120], whole["texts"][bad[0]][:120])) if bad else ""))
        ok(foot and foot == whole["foot"], "the same foot: %r" % foot[:160])

        print("E. the end of the list and the keys")
        last, first = whole["order"][-1], whole["order"][0]
        ok(pg.evaluate(INSIGHT, last) == "in sight", "scrolled to the end: the last line drawn and in sight (%s)" % pg.evaluate(INSIGHT, last))
        pg.evaluate("() => { const b = (%s)(); if (b) b.scrollTop = 0; else scrollTo(0, 0); }" % BOX); pg.wait_for_timeout(400)
        pg.focus("#app [data-bank-grid]")
        pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(150)
        ok(pg.evaluate("() => B().kbRow") == first, "Down: the first line (%s)" % pg.evaluate("() => B().kbRow"))
        pg.keyboard.press("End"); pg.wait_for_timeout(400)
        ok(pg.evaluate("() => B().kbRow") == last and pg.evaluate(INSIGHT, last) == "in sight", "End: the last line of the list (%s, %s)" % (pg.evaluate("() => B().kbRow"), pg.evaluate(INSIGHT, last)))
        pg.keyboard.press("ArrowUp"); pg.wait_for_timeout(200)
        ok(pg.evaluate("() => B().kbRow") == whole["order"][-2], "Up: the line before it")
        pg.keyboard.press("Home"); pg.wait_for_timeout(400)
        ok(pg.evaluate("() => B().kbRow") == first and pg.evaluate(INSIGHT, first) == "in sight", "Home: the first line, in sight (%s)" % pg.evaluate(INSIGHT, first))
        pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(200)
        cur = pg.evaluate("() => B().kbRow"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
        ok(cur == whole["order"][2] and pg.evaluate("() => (document.activeElement.dataset || {}).bled || ''") == cur, "Enter: the ledger box of the current line has the keys (%s)" % cur)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(200)

        print("F. Select all")
        pg.evaluate("() => { const b = (%s)(); if (b) b.scrollTop = 0; else scrollTo(0, 0); }" % BOX); pg.wait_for_timeout(300)
        pg.click("#app table[data-list='bank'] thead input[type=checkbox]"); pg.wait_for_timeout(500)
        n = pg.evaluate("() => B().sel.size")
        ok(n == review, "every line ticked (%d of %d)" % (n, review))
        pg.evaluate("() => { const b = (%s)(); if (b) b.scrollTop = b.scrollHeight; else scrollTo(0, 1e9); }" % BOX); pg.wait_for_timeout(600)
        t = pg.evaluate("() => (" + ROWS + ")().map((tr) => tr.querySelector('input[type=checkbox]').checked)")
        ok(t and all(t), "the lines drawn at the end are ticked (%d of %d)" % (sum(t), len(t)))
        pg.click("#app table[data-list='bank'] thead input[type=checkbox]"); pg.wait_for_timeout(300)

        print("G. find in the page")
        pg.evaluate("() => { const b = (%s)(); if (b) b.scrollTop = 0; else scrollTo(0, 0); }" % BOX); pg.wait_for_timeout(400)
        target = whole["order"][-40]
        narr = pg.evaluate("(id) => B().rows.find((r) => r.id === id).narr", target)
        where = pg.evaluate("""(t) => { const rows = [...document.querySelectorAll('#app table[data-list=\\'bank\\'] tr[data-rid]')].filter((tr) => tr.innerText.includes(t));
          if (rows.length) return 'drawn';
          const h = [...document.querySelectorAll('#app table[data-list=\\'bank\\'] [hidden=until-found]')].filter((e) => e.textContent.includes(t));
          if (!h.length) return 'not in the page';
          // as the browser does: at each element hidden until found around the words, the innermost first
          h.reverse().forEach((e) => e.isConnected && e.dispatchEvent(new Event('beforematch', {bubbles: true}))); return 'hidden until found'; }""", narr)
        pg.wait_for_timeout(500)
        ok(where in ("drawn", "hidden until found"), "a line far below (%r) is in the page's words: %s" % (narr, where))
        ok(pg.evaluate(INSIGHT, target) in ("in sight", "drawn, out of sight") and (where == "drawn" or pg.evaluate(INSIGHT, target) == "in sight"),
           "found, it is drawn (%s)" % pg.evaluate(INSIGHT, target))

        TOP = "() => { const b = (%s)(); if (b) b.scrollTop = 0; else scrollTo(0, 0); }" % BOX
        END = "() => { const b = (%s)(); if (b) b.scrollTop = b.scrollHeight; else scrollTo(0, 1e9); }" % BOX
        print("I. a line being worked on stays drawn when scrolled away (review of 846230a08)")
        # (the keys taken back to the list by script: two Escapes in a ledger box leave the Bank page, as on de5169c37)
        GRID = "() => document.querySelector('#app [data-bank-grid]').focus({preventScroll: true})"
        pg.evaluate(TOP); pg.wait_for_timeout(400)
        l20 = whole["order"][20]
        pg.click("#app input[data-bled='%s']" % l20); pg.keyboard.type("Rent ex"); pg.wait_for_timeout(300)
        pg.evaluate(END); pg.wait_for_timeout(800)
        away = pg.evaluate("(id) => [(document.activeElement.dataset || {}).bled || '', (document.querySelector('#app input[data-bled=\"' + id + '\"]') || {}).value]", l20)
        pg.evaluate(TOP); pg.wait_for_timeout(800)
        back = pg.evaluate("(id) => [(document.activeElement.dataset || {}).bled || '', (document.querySelector('#app input[data-bled=\"' + id + '\"]') || {}).value]", l20)
        ok(away == [l20, "Rent ex"] and back == [l20, "Rent ex"], "line 20's ledger box keeps the keys and \"Rent ex\" at the end of the list and back (%s, %s)" % (away, back))
        pg.evaluate(GRID); pg.evaluate("(id) => { const e = document.querySelector('#app input[data-bled=\"' + id + '\"]'); if (e) e.value = ''; }", l20)
        # the other way: a line near the end, the list scrolled to its top and back
        lz = whole["order"][-30]
        pg.evaluate(END); pg.wait_for_timeout(800)
        pg.click("#app input[data-bled='%s']" % lz); pg.keyboard.type("Rent ex"); pg.wait_for_timeout(300)
        pg.evaluate(TOP); pg.wait_for_timeout(800)
        away = pg.evaluate("(id) => [(document.activeElement.dataset || {}).bled || '', (document.querySelector('#app input[data-bled=\"' + id + '\"]') || {}).value]", lz)
        pg.evaluate(END); pg.wait_for_timeout(800)
        back = pg.evaluate("(id) => [(document.activeElement.dataset || {}).bled || '', (document.querySelector('#app input[data-bled=\"' + id + '\"]') || {}).value]", lz)
        ok(away == [lz, "Rent ex"] and back == [lz, "Rent ex"], "a line near the end: the same at the top of the list and back (%s, %s)" % (away, back))
        pg.evaluate(GRID); pg.evaluate("(id) => { const e = document.querySelector('#app input[data-bled=\"' + id + '\"]'); if (e) e.value = ''; }", lz)
        pg.evaluate(GRID); pg.evaluate(TOP); pg.wait_for_timeout(600)
        l25 = whole["order"][25]
        pg.click("#app button[data-split='%s']" % l25); pg.wait_for_timeout(400)
        pg.fill("#app [data-split-editor='%s'] [data-fk='split:%s:0']" % (l25, l25), "Made Up Ledger 7")
        pg.fill("#app [data-split-editor='%s'] input.bs-amt" % l25, "10"); pg.wait_for_timeout(200)
        pg.evaluate(GRID)
        SPLIT = "(id) => { const e = document.querySelector('#app [data-split-editor=\"' + id + '\"]'); return e ? [e.querySelector('[data-fk=\"split:' + id + ':0\"]').value, e.querySelector('input.bs-amt').value] : null; }"
        pg.evaluate(END); pg.wait_for_timeout(800); away = pg.evaluate(SPLIT, l25)
        pg.evaluate(TOP); pg.wait_for_timeout(800); back = pg.evaluate(SPLIT, l25)
        ok(away == ["Made Up Ledger 7", "10"] and back == away, "an open split keeps what was typed in it at the end of the list and back (%s, %s)" % (away, back))
        pg.evaluate("() => { B().splitOpen = null; render(); }"); pg.wait_for_timeout(300)

        print("J. the drawer's next line: the list follows, closing it puts the keys on that line")
        pg.evaluate(TOP); pg.wait_for_timeout(400)
        pg.click("#app [data-row-open='%s']" % whole["order"][2]); pg.wait_for_selector("[data-bank-drawer]")
        for _ in range(200): pg.click("[data-drawer-next]")
        pg.wait_for_timeout(500)
        on = pg.evaluate("() => B().drawer")
        ok(on == whole["order"][202] and pg.evaluate(INSIGHT, on) == "in sight", "200 lines on: the drawer on %s, its line %s" % (on, pg.evaluate(INSIGHT, on)))
        # the list scrolled away from the drawer's line, then the next line: drawn and in sight again
        pg.evaluate(TOP); pg.wait_for_timeout(800)
        pg.click("[data-drawer-next]"); pg.wait_for_timeout(500)
        on = pg.evaluate("() => B().drawer")
        ok(on == whole["order"][203] and pg.evaluate(INSIGHT, on) == "in sight", "the list scrolled to its top, then the next line: %s, %s" % (on, pg.evaluate(INSIGHT, on)))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
        f = pg.evaluate("() => (document.activeElement.dataset || {}).rowOpen || document.activeElement.tagName")
        ok(not pg.evaluate("() => B().drawer") and f == on, "closed: the keys on that line's date (%s)" % f)

        print("H. a phone, 390 x 844")
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(800)
        # (the keys off the line J left them on: a line with the keys stays drawn wherever the list is scrolled, part I)
        pg.evaluate(GRID); pg.evaluate("() => { B().drawer = null; render(); }"); pg.wait_for_timeout(1500)
        walk = pg.evaluate(WALK)
        ok(walk["order"] == whole["order"], "scrolled to the end: %d lines drawn on the way, in the same order" % len(walk["order"]))
        ok(pg.evaluate(INSIGHT, last) == "in sight", "the last line in sight (%s)" % pg.evaluate(INSIGHT, last))
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors (%s)" % "; ".join(errors[:3]))
print("\n" + ("%d FAILED" % len(fails) if fails else "all passed")); sys.exit(1 if fails else 0)
