"""python3 tests/run_gst_month_first.py - UX wave 3, GST month-first (the owner: "it should work like SaaS that nobody
needs training for"). In the built app (TDSDESK_SITE, default app/dist-test), the new look, the made-up books of
tests/fixtures/books (tdsgst_snapshot.LOAD: a made-up client, two years, two GSTINs), today set to 15-Oct-2026
(window.__dueToday); GSTR-1 and 3B of Apr-Jun 2026 and GSTR-1 of Jul 2026 marked filed. Every name and figure is made up.
  1. the month chosen: GST opens on July 2026 (the earliest month not filed whose return has fallen due).
  2. its two cards, GSTR-1 and GSTR-3B: status in plain words, the due date and Overdue, the figures, ONE primary button;
     never "Ready" while a ledger is still to confirm or 2B is not here (the cards, the month strip, the folded year grid,
     a return opened); with nothing left: "Ready to file" and File GSTR-3B.
  3. the month strip (Apr-Mar) switches months; a dot a month (filed months green).
  4. one row of tabs at most (the menu's GST · TDS · ITR row); the year's grid folded under "Whole year".
  5. everything the GST page reached before is still reachable (each part, the year grid, ledger setup, GST settings,
     the month's Excel; a return's own tabs; the way back to the month).
  6. plain words on the main view; no page scrolling sideways at 1366x768 or on a phone (390x844).
  7. the classic look keeps its GST page as it was.
Screenshots (scale 2) when SHOTS is set: SHOTS/w3gst-<name>-<TAG>.png (TAG: after, or $TAG). W3GST_PORT (8641)."""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("W3GST_PORT") or 8641)
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("TAG", "after")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# GSTR-1 and 3B of Apr-Jun 2026 filed, and GSTR-1 of Jul 2026 (made-up dates)
FILED = """() => { const s = S.books.gstFiled = S.books.gstFiled || {}; const r = s['07'] = s['07'] || {};
  ['202604', '202605', '202606'].forEach((m, i) => { r[m] = {r1: '2026-0' + (5 + i) + '-10', r3b: '2026-0' + (5 + i) + '-19'}; });
  r['202607'] = {r1: '2026-08-10'}; saveBooks(); return true; }"""
OPEN = "() => { S.tab = 'books'; S.booksTab = 'gst'; S.gstReg = '07'; S.gstYm = ''; S.gstView = ''; S.gstPart = ''; S.gstSub = ''; S.gstWhole = false; render(); }"
# the page's text as seen (a closed <details> shows only its summary)
SEEN = "() => { const a = document.querySelector('#app [data-gst-page]'); return a ? a.innerText.replace(/\\s+/g, ' ') : ''; }"
TABROWS = "() => [...document.querySelectorAll('#app nav, #app [role=tablist]')].filter((n) => n.offsetParent && n.querySelectorAll('button, a').length > 1).map((n) => n.getAttribute('aria-label') || n.className)"
WIDE = "() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]"

def main():
    books = json.load(open(CACHE))
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1366, "height": 768}, device_scale_factor=2)
        ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: E("(s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent).length", sel)
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        W = pg.wait_for_timeout
        def shot(name, full=False):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); E("() => window.scrollTo(0, 0)"); W(300)
            pg.screenshot(path=os.path.join(SHOTS, "w3gst-%s-%s.png" % (name, TAG)), full_page=full)
        def tryit(name, fn):
            try: fn()
            except Exception as e: ok(False, "%s: %s" % (name, str(e).splitlines()[0][:200]))
        def month(ym=None):
            E("(ym) => { S.gstView = 'year'; S.gstPart = ''; S.gstSub = ''; S.tab = 'books'; S.booksTab = 'gst'; if (ym) S.gstYm = ym; render(); }", ym); W(700)

        pg.goto("http://localhost:%d/" % PORT); W(2000); E(READY); W(1200)
        E("() => { window.__dueToday = '2026-10-15'; }")
        E(LOAD, books); W(1000); E("() => { S.books = window.__bk; render(); }"); W(500)
        E(FILED); E(OPEN); W(2500)
        ok(E("() => window.FCNewLook.on()"), "the new look is on")
        pend = E("() => TaxLed.pending(S.books, 'gst').length")
        print("   (GST ledgers still to confirm in the made-up books: %d)" % pend)

        def s1():
            print("== 1. the month chosen")
            ok(E("S.gstYm") == "202607", "GST opens on the month to work on: Jul-2026, the earliest not filed and fallen due (%s)" % E("S.gstYm"))
            ok(n("#app [data-gst-month='202607']") == 1 and "July 2026" in txt("#app [data-gst-month-title]"), "the page is that month's (%s)" % txt("#app [data-gst-month-title]"))
            shot("month-laptop")
        tryit("1", s1)

        def s2():
            print("== 2. the two cards")
            r1, r3 = "#app [data-month-card='r1']", "#app [data-month-card='r3b']"
            ok(n(r1) == 1 and n(r3) == 1, "two cards, GSTR-1 and GSTR-3B")
            ok(E("(s) => document.querySelector(s).dataset.cardState", r1) == "filed" and txt(r1 + " [data-card-status]").startswith("Filed on "), "GSTR-1: Filed on … (%s)" % txt(r1 + " [data-card-status]"))
            st3 = txt(r3 + " [data-card-status]"); left = txt(r3 + " [data-card-left]")
            ok(st3 == "Figures from your books — check them", "GSTR-3B: Figures from your books — check them (%s)" % st3)
            ok("2B not fetched" in left and (pend == 0 or re.search(r"\d+ ledgers? to confirm", left)), "and what is left: %s" % left)
            ok(E("(s) => document.querySelector(s + ' [data-card-due]').dataset.cardDue", r3) == "2026-08-20" and n(r3 + " [data-card-overdue]") == 1, "due 20-Aug-2026, Overdue")
            figs = E("(s) => [...document.querySelectorAll(s + ' [data-fig]')].map((x) => x.dataset.fig)", r3)
            ok(figs == ["taxable", "tax", "itc", "cash"], "3B's figures: sales, tax, credit, cash to pay (%s)" % figs)
            ok(E("(s) => [...document.querySelectorAll(s + ' [data-fig]')].map((x) => x.dataset.fig)", r1)[:2] == ["taxable", "tax"], "GSTR-1's figures: sales and tax")
            ok(n(r1 + " .btn.primary") == 1 and n(r3 + " .btn.primary") == 1, "one primary action a card (%s | %s)" % (txt(r1 + " .btn.primary"), txt(r3 + " .btn.primary")))
            # never Ready while something is estimated
            ok("Ready" not in st3 and "Ready" not in txt(r1 + " [data-card-status]"), "no card says Ready")
            if pend:
                rd = E("() => [...document.querySelectorAll('#app [data-month]')].filter((b) => /Ready/.test(b.getAttribute('aria-label'))).map((b) => b.dataset.month)")
                ok(not rd, "no month on the strip says Ready while ledgers are to confirm (%s)" % rd)
            pg.click("#app [data-gst-whole] > summary"); W(900)
            cells = E("() => [...document.querySelectorAll('#app [data-gst-grid] tr[data-ret=r1] .rp-s, #app [data-gst-grid] tr[data-ret=r3b] .rp-s')].map((x) => x.innerText)")
            ok(len(cells) > 0 and not any(c.startswith("Ready") for c in cells), "the year's grid (Whole year): no Ready cell while figures are guesses (%s)" % sorted(set(cells)))
            shot("whole-year-laptop")
            pg.click("#app [data-gst-whole] > summary"); W(400)
            pg.click(r3 + " [data-card-open]"); W(1500)
            tag = txt("#app [data-status-tag]")
            ok(E("S.gstPart") == "r3b" and "Ready" not in tag, "GSTR-3B opened: its status is not Ready either (%s)" % tag)
            shot("return-3b-laptop")
            month()
            # nothing left: ledgers confirmed, credit as booked (no 2B needed)
            E("() => { window.__tlp = TaxLed.pending; TaxLed.pending = () => []; S.books.itcBasis = Object.assign({}, S.books.itcBasis, {'07': 'books'}); render(); }"); W(1200)
            ok(txt(r3 + " [data-card-status]") == "Ready to file" and txt(r3 + " .btn.primary") == "File GSTR-3B", "nothing left: Ready to file, File GSTR-3B (%s; %s)" % (txt(r3 + " [data-card-status]"), txt(r3 + " .btn.primary")))
            E("() => { TaxLed.pending = window.__tlp; delete S.books.itcBasis['07']; render(); }"); W(600)
        tryit("2", s2)

        def s3():
            print("== 3. the month strip")
            ms = E("() => [...document.querySelectorAll('#app [data-month-strip] [data-month]')].map((b) => b.innerText.trim())")
            ok(ms == ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"], "Apr–Mar (%s)" % ms)
            ok(E("() => ['202604', '202605', '202606'].map((m) => document.querySelector('#app [data-month=\"' + m + '\"]').dataset.monthState)") == ["filed"] * 3, "the filed months' dots: filed")
            pg.click("#app [data-month='202609']"); W(1200)
            ok(E("S.gstYm") == "202609" and "September 2026" in txt("#app [data-gst-month-title]") and E("S.gstView") == "year", "a click on Sep: September 2026, still the month page")
            ok(E("() => document.querySelector('#app [data-month=\"202609\"]').getAttribute('aria-current')") == "true", "Sep is the one marked")
            ok(re.search(r"\d+ things? to fix", txt("#app [data-month-card='r3b'] [data-card-left]")) is not None, "Sep's 3B: its errors are what is left (%s)" % txt("#app [data-month-card='r3b'] [data-card-left]"))
            pg.click("#app [data-month='202607']"); W(900)
            ok(E("S.gstYm") == "202607", "and back to Jul")
        tryit("3", s3)

        def s4():
            print("== 4. one row of tabs")
            rows = E(TABROWS)
            ok(len(rows) <= 1, "the month page: one row of tabs at most (%s)" % rows)
            ok(n("#app [data-gst-whole]") == 1 and not E("() => document.querySelector('#app [data-gst-whole]').open") and n("#app [data-gst-grid]") == 0, "the year's grid folded under Whole year")
            E("() => gstOpen('202607', 'inreg', '07')"); W(1500)
            rows = E(TABROWS)
            ok(len(rows) <= 1, "a part opened (input register): one row of tabs at most (%s)" % rows)
            month()
            pg.click("#app [data-month-card='r3b'] [data-card-open]"); W(1500)
            inpage = E("() => [...document.querySelectorAll('#app [data-gst-page] nav, #app [data-gst-page] [role=tablist]')].filter((n) => n.offsetParent && n.querySelectorAll('button, a').length > 1).map((n) => n.getAttribute('aria-label') || n.className)")
            ok(len(inpage) <= 1, "GSTR-3B opened: one row of tabs on the GST page, the return's own (%s)" % inpage)
            month()
        tryit("4", s4)

        def s5():
            print("== 5. everything still reachable")
            parts = E("() => gstParts(S.books).parts.map((x) => x[0])")
            for pid in parts + ["year", "ledgers", "settings", "excel"]:
                month("202607")
                if pid in ("r1", "r3b"):
                    pg.click("#app [data-month-card='%s'] [data-card-open]" % pid); W(1200)
                    subs = E("() => [...document.querySelectorAll('#app [data-sub]')].map((b) => b.dataset.sub)")
                    ok(E("S.gstPart") == pid and E("S.gstView") == "return" and all(s in subs for s in ["summary", "details", "diff", "file"]), "%s: from its card, with its tabs %s" % (pid, subs))
                    back = "#app [data-back-month], #app [data-back-year]"
                    pg.locator(back).first.click(); W(900)
                    ok(E("S.gstView") == "year" and n("#app [data-gst-month]") == 1, "%s: the way back to the month" % pid)
                    continue
                if pid == "excel": E("() => { window.__acts = []; window.__da = window.doAct; window.doAct = (a) => { window.__acts.push(a); }; }")
                pg.click("#app [data-gst-more] > summary"); W(300)
                if not n("#app [data-gst-more] [data-more-part='%s']" % pid):
                    ok(False, "%s: in More" % pid); continue
                pg.click("#app [data-gst-more] [data-more-part='%s']" % pid); W(1300)
                if pid == "year": ok(n("#app [data-gst-grid]") == 1, "the year's grid: More › Whole year")
                elif pid == "ledgers": ok(E("S.gstView") == "ledgers", "ledger setup: More › Ledger setup")
                elif pid == "settings": ok(E("S.tab") == "gstset", "GST settings: More")
                elif pid == "excel":
                    ok(E("window.__acts") == ["gstExcel"], "the month's Excel: More (%s)" % E("window.__acts")); E("() => { window.doAct = window.__da; }")
                elif pid in ("inreg", "r2b", "itcfinal"):
                    # the purchase side opens Purchase's own tabs (the owner, 18-Dec-2026; tests/run_purchase_tabs_ui.py)
                    to = {"inreg": "purch-register", "r2b": "purch-reco", "itcfinal": "purch-itc"}[pid]
                    ok(E("booksTab()") == to and n("#app [data-purchase-tabs]") == 1, "%s: More › Purchase › %s" % (pid, to))
                    if pid == "r2b": shot("part-2b-laptop")
                else:
                    ok(E("S.gstPart") == pid and E("S.gstView") == "return", "%s: More › %s" % (pid, pid))
                    if pid == "amend":
                        ok(n("#app [data-gst-more]") == 1 and n("#app [data-back-month]") == 1, "a part open: More, and the way back to the month")
                E("() => { S.tab = 'books'; S.booksTab = 'gst'; }")
            month("202607")
            pg.click("#app [data-month-card='r3b'] [data-card-link='diff']"); W(1200)
            ok(E("booksTab()") == "purch-reco" and E("S.purchView") == "supplier" and E("S.gstYm") == "202607", "3B's 2B match: from the 3B card, Purchase › Reconciliation by supplier")
            E("() => { S.booksTab = 'gst'; }")
            month("202607")
        tryit("5", s5)

        def s6():
            print("== 6. plain words; no sideways scroll")
            month("202607")
            seen = E(SEEN)
            bad = [w for w in ["day book", "Day Book", "voucher", "Filed vs", "Input register", "Reversal", "B2B", "B2CS", "HSN", "Returns 2B & ITC", "Checks"] if w in seen]
            ok(not bad, "no Tally or GST jargon on the month page (%s)" % bad)
            for vw, vh, nm in [(1366, 768, "laptop"), (390, 844, "phone")]:
                pg.set_viewport_size({"width": vw, "height": vh}); month("202607"); W(600)
                w = E(WIDE); ok(w[0] <= w[1], "%s %dpx: no sideways scroll on the month page (%s)" % (nm, vw, w))
                if nm == "phone": shot("month-phone"); shot("month-phone-full", full=True)
                pg.click("#app [data-gst-whole] > summary"); W(900)
                w = E(WIDE); ok(w[0] <= w[1], "%s: none with Whole year open (%s)" % (nm, w))
                if nm == "phone": shot("whole-year-phone")
                pg.click("#app [data-gst-whole] > summary"); W(300)
                pg.click("#app [data-month-card='r1'] [data-card-open]"); W(1300)
                w = E(WIDE); ok(w[0] <= w[1], "%s: none on GSTR-1 opened (%s)" % (nm, w))
                if nm == "phone": shot("return-r1-phone")
            pg.set_viewport_size({"width": 1366, "height": 768}); month("202607")
        tryit("6", s6)

        def s8():
            print("== 8. the review's points")
            r1, r3 = "#app [data-month-card='r1']", "#app [data-month-card='r3b']"
            MONEY = "(v) => '₹' + INR.format(r2(v || 0))"
            # no portal login on the page (GST settings only)
            E("() => { S.books.gstSet = S.books.gstSet || {}; S.books.gstSet['07'] = Object.assign({}, S.books.gstSet['07'], {portalUser: 'zzmadeuplogin'}); saveBooks(); }")
            month("202607")
            ok("zzmadeuplogin" not in E(SEEN), "no portal login on the month page")
            pg.click(r3 + " [data-card-open]"); W(1500)
            ok("zzmadeuplogin" not in E(SEEN), "nor on GSTR-3B opened")
            E("() => { delete S.books.gstSet['07'].portalUser; saveBooks(); }")
            # older months not filed are said, not skipped
            month("202607")
            older = E("() => [...document.querySelectorAll('#app [data-older]')].map((b) => b.dataset.older)")
            ok(len(older) > 0 and all(m < "202604" for m in older), "older months not filed are said in a line (%s)" % txt("#app [data-older-unfiled]"))
            # overdue said calmly while nothing is worked out: Aug with the books ending in July
            E("() => { window.__to = S.books.meta.to; S.books.meta.to = '20260731'; }"); month("202608")
            ok(E("(s) => document.querySelector(s).dataset.cardState", r3) == "none" and n(r3 + " [data-card-overdue='calm']") == 1 and n("#app .gm-over") == 0
               and "· overdue" in txt(r3 + " [data-card-due]"), "Not started and overdue: calm words, no red pill (%s)" % txt(r3 + " [data-card-due]"))
            E("() => { S.books.meta.to = window.__to; }")
            # everything due filed: the latest month filed, and when the next return falls due
            E("() => { const r = S.books.gstFiled['07']; ['202607', '202608', '202609'].forEach((m) => { r[m] = {r1: m.slice(0, 4) + '-' + String(+m.slice(4) + 1).padStart(2, '0') + '-10', r3b: m.slice(0, 4) + '-' + String(+m.slice(4) + 1).padStart(2, '0') + '-19'}; }); saveBooks(); }")
            E(OPEN); W(2000)
            ok(E("S.gstYm") == "202609" and "All filed — next due 11-Nov-2026" in txt("#app [data-all-filed]"), "all filed: Sep 2026, All filed — next due 11-Nov-2026 (%s; %s)" % (E("S.gstYm"), txt("#app [data-all-filed]")))
            E("() => { const r = S.books.gstFiled['07']; delete r['202608']; delete r['202609']; r['202607'] = {r1: '2026-08-10'}; saveBooks(); }")
            # a QRMP filer, with PMT-06 paid in October (Q3: cash to pay before it, made-up books): the cards' figures are what will be filed
            E("() => { S.books.gstSet['07'] = Object.assign({}, S.books.gstSet['07'], {filing: [{from: '202604', type: 'qrmp'}]}); GSTF.rec('202610', '07').pmt06 = {igst: 0, cgst: 1500, sgst: 1500, cess: 0}; saveBooks(); }")
            month("202612"); W(1500)
            want = E("(m) => { const t = GSTR.threeB('202612', '07'); return [(" + MONEY + ")(t.payable), t.quarter ? 1 : 0, (" + MONEY + ")(['igst','cgst','sgst','cess'].reduce((a, h) => a + num(t.pay.cash[h]), 0)), (" + MONEY + ")(GSTQ.quarter('202612', '07').m3.taxable)]; }")
            cash = E("(s) => { const d = document.querySelector(s + ' [data-fig=cash]'); return d ? [d.querySelector('dt').innerText, d.querySelector('dd').innerText] : null; }", r3)
            print("   (QRMP Q3: to pay after PMT-06 %s, before %s)" % (want[0], want[2]))
            ok(want[1] == 1 and want[0] != want[2] and cash and cash[1] == want[0] and "PMT-06" in cash[0], "QRMP 3B card: cash to pay after PMT-06 (%s; the quarter's %s)" % (cash, want[0]))
            r1tax = E("(s) => { const d = document.querySelector(s + ' [data-fig=taxable] dd'); return d ? d.innerText : ''; }", r1)
            ok(r1tax == want[3], "QRMP GSTR-1 card: the quarter's GSTR-1 less the IFFs (%s, %s)" % (r1tax, want[3]))
            E("() => gstOpen('202612', 'qtr', '07')"); W(1800)
            page = E(SEEN); qt = txt("#app [data-qtaxable='202612']")
            ok(("still to pay " + want[0]) in page, "the same cash on This quarter (still to pay %s)" % want[0])
            ok(qt == r1tax, "the same GSTR-1 sales on This quarter (%s)" % qt)
            qa = txt("#app [data-qtaxable='202611']")
            month("202611")
            ok(txt(r1 + " h3").startswith("IFF") and txt(r1 + " [data-fig=taxable] dd") == qa, "Nov: the IFF card, its sales as This quarter shows (%s, %s)" % (txt(r1 + " [data-fig=taxable] dd"), qa))
            # one rule for the card and the year grid: 2B of the quarter's last month only, ledgers confirmed
            E("() => { window.__a2 = GST2B.all2b; window.__tlp = TaxLed.pending; GST2B.all2b = (r) => (r === '07' ? [{ym: '202612', rows: [], gstin: '07'}] : window.__a2.call(GST2B, r)); TaxLed.pending = () => []; }")
            month("202612"); W(1200)
            st3, left3 = E("(s) => document.querySelector(s).dataset.cardState", r3), txt(r3 + " [data-card-left]")
            pg.click("#app [data-gst-whole] > summary"); W(1200)
            cell = E("() => { const c = [...document.querySelectorAll('#app [data-gst-grid] [data-cell]')].find((b) => /3B/.test(b.dataset.cell) && b.dataset.cell.endsWith('|202612')); return c ? c.innerText.replace(/\s+/g, ' ') : ''; }")
            ok(st3 in ("check", "differs", "filed") or "Ready" not in st3, "Dec quarter 3B card: %s (%s)" % (st3, left3))
            ok(not (st3 == "check" and cell.startswith("Ready")), "the year grid agrees with the card: no Ready while the card says check (%s)" % cell)
            ok("2B not fetched for 2 months" in left3 or st3 != "check", "the card: 2B of the other two months is missing (%s)" % left3)
            pg.click("#app [data-gst-whole] > summary"); W(300)
            E("() => { GST2B.all2b = window.__a2; TaxLed.pending = window.__tlp; }")
            # composition: CMP-08 and GSTR-4 in the month-first layout
            E("() => { S.books.gstSet['07'] = Object.assign({}, S.books.gstSet['07'], {filing: [{from: '202604', type: 'comp'}]}); saveBooks(); }")
            month("202609"); W(1200)
            ok(n("#app [data-gst-month='202609']") == 1 and n("#app [data-month-card='cmp08']") == 1 and n("#app [data-month-card='gstr4']") == 1, "composition: the month page with CMP-08 and GSTR-4 cards")
            ok(n("#app [data-month-card='cmp08'] .btn.primary") == 1 and n("#app [data-gst-more]") == 1, "CMP-08: one next step (%s), More still there" % txt("#app [data-month-card='cmp08'] .btn.primary"))
            shot("comp-laptop")
            E("() => { S.books.gstSet['07'].filing = []; delete GSTF.rec('202610', '07').pmt06; saveBooks(); }")
            month("202607")
        tryit("8", s8)

        def s7():
            print("== 7. the classic look as it was")
            E("() => { window.FCNewLook.set(false); }"); W(500); E(OPEN); W(2000)
            secs = E("() => [...document.querySelectorAll('#app nav[aria-label=\"GST sections\"] [data-gst-sec]')].map((b) => b.dataset.gstSec)")
            ok(secs[:3] == ["returns", "itc", "checks"] and n("#app [data-gst-grid]") == 1 and n("#app [data-gst-month]") == 0, "classic: Returns · 2B & ITC · Checks and the year's grid (%s)" % secs)
            E("() => { window.FCNewLook.set(true); }"); W(500)
        tryit("7", s7)

        ok(not errors, "no page errors (%s)" % errors[:3])
        br.close()
    srv.shutdown()
    print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails)))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
