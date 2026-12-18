"""python3 run_gst_hsn_fix.py - GST › What to fix › Missing HSN, fixed on the page (next-gst-fixhere; the owner,
18-Dec-2026: "there should be option to put hsn here only for single as well as multiple invoices... so that error can
be resolved").
  1. the code's check: digits only; HSN of 4, 6 or 8 digits, chapter 01-98 not 77; SAC of 6 digits starting 99; at
     least 6 digits when last year's turnover (GSTF.aato, typed in GST settings) was above Rs 5 crore;
  2. grouped by sales ledger: "N invoices use 3 sales ledgers: fill 3 codes"; the code Tally gives on the same ledger's
     other sales is suggested and one click fills it; one code for a ledger clears every invoice of it;
  3. one invoice ticked, and many ticked (Select all of a filter), take a code of their own;
  4. the GSTR-1 JSON's table 12 (hsn_b2b / hsn_b2c) carries the codes, no row without one;
  5. the fixes survive the books read again from Tally (the entries replaced by fresh copies, Books.mapLedgers on the
     map held) and a reload; they are among the synced parts; Tally's own HSN, once read, wins; Clear brings it back;
  6. 1,800 invoices: the group opens, pages by 100, and a ledger's code is applied, quickly.
Made-up data: the fixture books (tests/fixtures/books, registration 07), sales of Mar-2026 copied with their HSN removed
and their sales ledger renamed. Runs on the React build: app/dist-test, or TDSDESK_SITE."""
import os, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("GSTHSN_PORT") or 8343)
SHOTS = os.environ.get("SHOTS", "")
YM, REG = "202603", "07"
MISS = "Outward invoices with no HSN"
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"

# copies of a taxable sale of the month, HSN taken off, the value line's ledger renamed: plan = [[ledger, count], ...];
# a donor sale of "ZZ Sales Widgets" keeps the HSN 851712 (the suggestion). Ids hsn-<tag>-<i>, numbers H<tag>/<i>
PLANT = """(a) => {
  const [ym, plan, tag] = a, b = S.books;
  const src = b.vouchers.find(v => String(v.date).slice(0, 6) === ym && Books.isSale(v) && !/NOTE/i.test(v.type) && GSTR.outward(ym, '%s').some(r => r.id === v.id && r.cls === 'taxable' && r.kind === 'B2B'));
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && (!Books.ledgerOf(e.l).kind || Books.ledgerOf(e.l).kind === 'ineligible')); };
  const mk = (id, no, l, h) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.irn = ''; v.hsn = h ? [h] : []; v.ent.forEach(e => { delete e.h; }); val(v).forEach(e => { e.l = l; if (h) e.h = h; }); return v; };
  const add = [];
  if (tag === 'A') add.push(mk('hsn-donor', 'HDONOR/1', 'ZZ Sales Widgets', '851712'));
  let k = 0; plan.forEach(([l, n]) => { for (let i = 0; i < n; i++, k++) add.push(mk('hsn-' + tag + '-' + k, 'H' + tag + '/' + k, l, '')); });
  b.vouchers = b.vouchers.concat(add); b.map = Books.mapLedgers(b.vouchers, b.map); render();
  return {src: src.no, n: add.length};
}""" % REG
CHK = "(a) => { const c = GSTR.checks(a[0], a[1]).find(c => c.what === a[2]); return c ? {n: c.n, ids: c.all.map(r => r.id)} : {n: 0, ids: []}; }"
TBL12 = "(a) => { const j = GSTR.toJson(a[0], a[1]).hsn || {}; return [].concat(j.hsn_b2b || [], j.hsn_b2c || [], j.data || []).map(x => [x.hsn_sc, x.rt, x.uqc, x.txval]); }"
# the books read again from Tally: each entry a fresh copy without FinCom's fields, the map worked out over the one held
REREAD = "() => { const b = S.books; b.vouchers = b.vouchers.map(v => JSON.parse(JSON.stringify(v))); b.map = Books.mapLedgers(b.vouchers, b.map); try { LedMaster.refresh(b); } catch (e) {} saveBooks(); render(); }"

def wait_idle(pg, ms=300):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('#app .pg-skel, #app [data-page-skeleton], #app [data-loading], #app [data-rx-preparing]')", timeout=60000, polling=100)
    except Exception: pass

def fix_list(pg):
    pg.evaluate("(a) => { S.tab = 'books'; S.booksTab = 'gst'; S.gstView = 'year'; S.gstReg = a[1]; S.gstYm = a[0]; render(); }", [YM, REG]); wait_idle(pg, 600)
    pg.click('#app [data-cell="GSTR-1|%s"]' % YM); wait_idle(pg, 600)

def open_hsn(pg):
    pg.evaluate("(w) => { const g = Array.from(document.querySelectorAll('#app [data-fix-group]')).find(x => x.dataset.fixGroup === w); if (g && !g.querySelector('[data-hsn-fix]')) g.querySelector('[data-fix-toggle]').click(); }", MISS); wait_idle(pg, 300)

def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count():
        pg.locator(sel).first.screenshot(path=os.path.join(SHOTS, name))
    else:
        pg.screenshot(path=os.path.join(SHOTS, name), full_page=False)

try:
    with sync_playwright() as p:
        br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1400, "height": 1000}, device_scale_factor=2 if SHOTS else 1); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        base = pg.evaluate(CHK, [YM, REG, MISS])
        print("  before:", base["n"], "missing HSN in the fixture month")

        # ---- 1. the code's check
        pl = pg.evaluate(PLANT, [YM, [["ZZ Sales Widgets", 12], ["ZZ Sales Services", 8], ["ZZ Sales Spares", 5]], "A"])
        ok(pl["n"] == 26, "planted 25 sales with no HSN over 3 ledgers and one donor with 851712 (copies of %s)" % pl["src"])
        c1 = pg.evaluate(CHK, [YM, REG, MISS])
        mine = [i for i in c1["ids"] if i.startswith("hsn-A-")]
        ok(len(mine) == 25 and "hsn-donor" not in c1["ids"], "the 25 are listed under Missing HSN, the donor is not (%d, total %d)" % (len(mine), c1["n"]))
        fix_list(pg); open_hsn(pg)
        ok(pg.locator("#app [data-hsn-fix]").count() == 1, "the Missing HSN group opens with Fix here")
        summ = pg.inner_text("#app [data-hsn-summary]")
        nled = pg.locator("#app [data-hsn-ledgers] [data-hsn-ledger]").count()
        ok("use %d sales ledgers" % nled in summ and "fill %d codes" % nled in summ and nled >= 3, "the summary says how many ledgers and codes: %r" % summ[:90])
        leds = pg.evaluate("() => Object.fromEntries(Array.from(document.querySelectorAll('#app [data-hsn-ledger]')).map(r => [r.dataset.hsnLedger, +r.dataset.n]))")
        ok(leds.get("ZZ Sales Widgets") == 12 and leds.get("ZZ Sales Services") == 8 and leds.get("ZZ Sales Spares") == 5, "grouped by sales ledger: 12, 8, 5 (%s)" % leds)
        W = '#app [data-hsn-box="led:ZZ Sales Widgets"]'
        def typed(sel, t):
            pg.fill(sel + " [data-hsn-q]", t); pg.wait_for_timeout(60)
            return {"why": pg.inner_text(sel + " [data-hsn-why]") if pg.locator(sel + " [data-hsn-why]").count() else "", "on": pg.is_enabled(sel + " [data-hsn-apply]")}
        for t, good, word in [("85a7", False, "digits"), ("851", False, "4, 6 or 8"), ("85171", False, "4, 6 or 8"), ("7712", False, "chapter"), ("0012", False, "chapter"),
                              ("99831", False, "SAC"), ("9983", False, "SAC"), ("998314", True, ""), ("8517", True, ""), ("851712", True, ""), ("85171290", True, "")]:
            r = typed(W, t)
            ok(r["on"] == good and (good or word.lower() in r["why"].lower()), "check %r: %s %s" % (t, "accepted" if good else "refused", r["why"]))
        pg.evaluate("() => { S.books.gstAato = Object.assign({}, S.books.gstAato, {'2025-26': 60000000}); render(); }"); wait_idle(pg, 200)
        r = typed(W, "8517"); ok(not r["on"] and "6" in r["why"], "turnover last year above Rs 5 crore: 4 digits refused (%s)" % r["why"])
        r = typed(W, "851712"); ok(r["on"], "... 6 digits accepted")
        ok(pg.get_attribute("#app [data-hsn-fix]", "data-hsn-min") == "6", "the panel knows 6 digits are needed")
        pg.evaluate("() => { S.books.gstAato = {}; render(); }"); wait_idle(pg, 200)
        pg.fill(W + " [data-hsn-q]", "")

        # ---- 2. the suggestion, and one code for a ledger
        sug = pg.evaluate("(s) => Array.from(document.querySelectorAll(s + ' [data-hsn-use]')).map(b => b.dataset.hsnUse)", W)
        ok(sug[:1] == ["851712"], "the ledger's code in Tally on its other sales is suggested (%s)" % sug)
        shot(pg, "1-missing-hsn-fix-here.png", "#app [data-fix-group='%s']" % MISS)
        t0 = time.time(); pg.click(W + ' [data-hsn-use="851712"]'); pg.wait_for_timeout(60)
        ok(pg.input_value(W + " [data-hsn-q]") == "851712", "one click on the suggestion fills the box")
        pg.click(W + " [data-hsn-apply]"); wait_idle(pg, 500)
        m = pg.evaluate("() => (S.books.map['ZZ Sales Widgets'] || {}).hsnFix")
        ok(m and m["code"] == "851712" and m.get("at"), "kept on the ledger in the books' map, with who and when (%s)" % m)
        c2 = pg.evaluate(CHK, [YM, REG, MISS])
        ok(c2["n"] == c1["n"] - 12, "the 12 invoices of the ledger leave Missing HSN: %d -> %d" % (c1["n"], c2["n"]))
        ok(pg.locator("#app [data-hsn-fixed-ledger='ZZ Sales Widgets']").count() == 1 and "Fixed for GSTR-1 in FinCom" in pg.inner_text("#app [data-hsn-fixed]") and "Not changed in Tally" in pg.inner_text("#app [data-hsn-fixed]"),
           "HSN/SAC set in FinCom lists the ledger, says Fixed for GSTR-1 in FinCom and Not changed in Tally")
        T = pg.evaluate(TBL12, [YM, REG])
        ok(any(x[0] == "851712" for x in T), "table 12 has a row of 851712 (%s)" % [x[0] for x in T])

        # ---- 3. one invoice, then many (filter + Select all)
        open_hsn(pg)
        one = "hsn-A-12"   # the first of ZZ Sales Services
        pg.fill("#app [data-hsn-find]", "HA/12"); wait_idle(pg, 150)
        ok(pg.locator("#app [data-hsn-rows] [data-fix-row]").count() == 1, "the filter by number finds the one invoice")
        pg.check('#app [data-hsn-tick="%s"]' % one); pg.wait_for_timeout(100)
        ok(pg.locator('#app [data-hsn-box="tick"]').count() == 1 and "1 ticked invoice" in pg.inner_text('#app [data-hsn-box="tick"]'), "one ticked: the box for 1 ticked invoice appears")
        r = typed('#app [data-hsn-box="tick"]', "998314"); pg.press('#app [data-hsn-box="tick"] [data-hsn-q]', "Enter"); wait_idle(pg, 500)
        ok((pg.evaluate("(id) => (S.books.gstPosFix || {})[id]", one) or {}).get("hsn", {}).get("code") == "998314", "Enter: the invoice gets its own SAC 998314 (gstPosFix[id].hsn)")
        c3 = pg.evaluate(CHK, [YM, REG, MISS]); ok(c3["n"] == c2["n"] - 1 and one not in c3["ids"], "one invoice leaves the list: %d -> %d" % (c2["n"], c3["n"]))
        open_hsn(pg)
        if pg.locator("#app [data-hsn-led-pick]").count():
            pg.fill("#app [data-hsn-find]", ""); pg.select_option("#app [data-hsn-led-pick]", "ZZ Sales Spares"); wait_idle(pg, 150)
        else:
            pg.fill("#app [data-hsn-find]", "ZZ Sales Spares"); wait_idle(pg, 150)
        n_sh = pg.locator("#app [data-hsn-rows] [data-fix-row]").count()
        ok(n_sh == 5, "the ledger filter shows its 5 invoices (%d)" % n_sh)
        pg.check("#app [data-hsn-all]"); pg.wait_for_timeout(100)
        ok("5 ticked invoices" in pg.inner_text('#app [data-hsn-box="tick"]'), "Select all ticks the 5 found")
        shot(pg, "2-missing-hsn-bulk.png", "#app [data-fix-group='%s']" % MISS)
        typed('#app [data-hsn-box="tick"]', "8708"); pg.click('#app [data-hsn-box="tick"] [data-hsn-apply]'); wait_idle(pg, 500)
        c4 = pg.evaluate(CHK, [YM, REG, MISS])
        ok(c4["n"] == c3["n"] - 5, "the 5 leave the list: %d -> %d" % (c3["n"], c4["n"]))
        fx = pg.evaluate("() => Object.entries(S.books.gstPosFix || {}).filter(([k, x]) => x.hsn).map(([k, x]) => [k, x.hsn.code])")
        ok(sorted(k for k, c in fx if c == "8708") == sorted("hsn-A-%d" % i for i in range(20, 25)), "each of the 5 keeps 8708 (%s)" % fx)

        # ---- 4. table 12
        T = pg.evaluate(TBL12, [YM, REG]); codes = set(x[0] for x in T)
        ok({"851712", "998314", "8708"} <= codes, "table 12 carries 851712, 998314 and 8708 (%s)" % sorted(codes))
        sac = [x for x in T if x[0] == "998314"]
        ok(sac and all(x[2] == "NA" for x in sac), "the SAC row's unit is NA (%s)" % sac)
        left = pg.evaluate(CHK, [YM, REG, MISS])["n"]
        ok(("" in codes) == (left > 0), "a row with no HSN only while invoices are left without one (left %d)" % left)
        Jtxt = pg.evaluate("(a) => JSON.stringify(GSTR.toJson(a[0], a[1]).hsn)", [YM, REG])

        # ---- 5. read again from Tally, reload, synced; place of supply kept beside; Tally's wins; Clear
        pg.evaluate("(id) => { const fx = S.books.gstPosFix = Object.assign({}, S.books.gstPosFix); fx[id] = Object.assign({}, fx[id], {pos: '27', by: 't', at: 'x'}); render(); }", "hsn-A-21"); wait_idle(pg, 100)
        pg.evaluate(REREAD); wait_idle(pg, 400)
        ok(pg.evaluate("() => (S.books.map['ZZ Sales Widgets'] || {}).hsnFix && S.books.map['ZZ Sales Widgets'].hsnFix.code") == "851712", "read again from Tally: the ledger's code is kept by mapLedgers")
        ok(pg.evaluate(CHK, [YM, REG, MISS])["n"] == left, "read again: the same count left (%d)" % left)
        ok(pg.evaluate("(a) => JSON.stringify(GSTR.toJson(a[0], a[1]).hsn)", [YM, REG]) == Jtxt, "read again: table 12 unchanged")
        ok(pg.evaluate("() => Books.mapLedgers(S.books.vouchers.filter(v => !/^hsn-A-/.test(v.id) && v.id !== 'hsn-donor'), S.books.map)['ZZ Sales Widgets']") is not None, "a ledger no entry uses (yet) keeps its code")
        # the place of supply set and cleared beside the HSN keeps the HSN (PosPick)
        pg.evaluate("(id) => { S.books.gstPosFix[id] = Object.assign({}, S.books.gstPosFix[id]); }", "hsn-A-21")
        cid = pg.evaluate("() => { Store.saveCompany(CO()); saveBooks(); return S.books.cid; }"); pg.wait_for_timeout(1500)
        pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(1200)
        kept = pg.evaluate("async (cid) => { Books.forget(cid); const d = await Books.load(cid); if (!d) return null; S.coId = cid; S.view = 'company'; S.books = Object.assign({loading: false}, d); S.books.map = Books.mapLedgers(S.books.vouchers, S.books.map); render(); return {l: (S.books.map['ZZ Sales Widgets'] || {}).hsnFix, e: (S.books.gstPosFix || {})['hsn-A-12']}; }", cid)
        pg.wait_for_timeout(600)
        ok(kept and kept["l"] and kept["l"]["code"] == "851712" and kept["e"]["hsn"]["code"] == "998314", "after a reload both kinds of fix are there (%s)" % kept)
        ok(pg.evaluate(CHK, [YM, REG, MISS])["n"] == left, "after a reload: the same count left")
        keys = pg.evaluate("() => BookSync.keys()")
        ok("map" in keys and "gstPosFix" in keys, "the ledger map and the entries' corrections are among the synced parts")
        ok(pg.evaluate("() => S.books.gstPosFix['hsn-A-21'].pos") == "27" and pg.evaluate("() => S.books.gstPosFix['hsn-A-21'].hsn.code") == "8708", "a place of supply beside an HSN: both kept")
        # Tally's own HSN wins
        pg.evaluate("() => { const v = S.books.vouchers.find(v => v.id === 'hsn-A-0'); v.ent.forEach(e => { if (e.l === 'ZZ Sales Widgets') e.h = '940360'; }); S.books.vouchers = S.books.vouchers.slice(); render(); }"); wait_idle(pg, 200)
        h0 = pg.evaluate("(a) => (GSTR.outward(a[0], a[1]).find(r => r.id === 'hsn-A-0') || {}).hsn", [YM, REG])
        ok(h0 == "940360", "Tally's HSN, read later, wins over FinCom's (%s)" % h0)
        # Clear: the ledger's invoices are missing again
        fix_list(pg)
        n_before = pg.evaluate(CHK, [YM, REG, MISS])["n"]
        shot(pg, "3-hsn-set-in-fincom.png", "#app [data-hsn-fixed]")
        pg.click("#app [data-hsn-clear-ledger='ZZ Sales Widgets']"); wait_idle(pg, 500)
        n_after = pg.evaluate(CHK, [YM, REG, MISS])["n"]
        ok(n_after == n_before + 11 and not pg.evaluate("() => (S.books.map['ZZ Sales Widgets'] || {}).hsnFix"), "Clear on the ledger: its 11 invoices without Tally's HSN are missing again (%d -> %d)" % (n_before, n_after))
        pg.click("#app [data-hsn-clear='hsn-A-12']"); wait_idle(pg, 500)
        ok(pg.evaluate(CHK, [YM, REG, MISS])["n"] == n_after + 1 and not (pg.evaluate("() => S.books.gstPosFix['hsn-A-12']") or {}).get("hsn"), "Clear on an invoice: missing again")

        # ---- 6. 1,800 invoices
        pg.evaluate(PLANT, [YM, [["ZZ Bulk Ledger One", 900], ["ZZ Bulk Ledger Two", 600], ["ZZ Bulk Ledger Three", 300]], "B"]); wait_idle(pg, 300)
        fix_list(pg)
        t0 = time.time(); open_hsn(pg); t_open = time.time() - t0
        nrows = pg.locator("#app [data-hsn-rows] [data-fix-row]").count(); pages = pg.get_attribute("#app [data-hsn-pages]", "data-hsn-pages")
        ok(nrows == 100 and pages and int(pages) >= 18, "1,800+ invoices: 100 rows a page, %s pages" % pages)
        ok(t_open < 4, "the group opens in %.2f s" % t_open)
        shot(pg, "4-missing-hsn-1800.png", "#app [data-fix-group='%s']" % MISS)
        pg.click("#app [data-hsn-next]"); wait_idle(pg, 100)
        ok("101–200" in pg.inner_text("#app [data-hsn-pages]"), "Next shows 101-200")
        B = '#app [data-hsn-box="led:ZZ Bulk Ledger One"]'
        typed(B, "392690"); t0 = time.time(); pg.click(B + " [data-hsn-apply]"); wait_idle(pg, 200)
        pg.wait_for_function("() => !document.querySelector('#app [data-hsn-ledger=\"ZZ Bulk Ledger One\"]')", timeout=20000)
        t_apply = time.time() - t0
        ok(t_apply < 5, "a ledger's code applied to 900 invoices and the list redrawn in %.2f s" % t_apply)
        ok(pg.evaluate("() => document.querySelectorAll('#app [data-guard]').length") == 0, "no error box")
        if SHOTS:
            pg.set_viewport_size({"width": 390, "height": 900}); wait_idle(pg, 300)
            shot(pg, "5-phone.png", "#app [data-hsn-fix]")
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
