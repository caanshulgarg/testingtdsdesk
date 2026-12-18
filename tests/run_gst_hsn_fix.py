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
  const mk = (id, no, l, h) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.irn = ''; v.hsn = h ? [h] : []; v.supply = ''; v.ent.forEach(e => { delete e.h; delete e.sp; }); val(v).forEach(e => { e.l = l; if (h) e.h = h; }); return v; };
  const add = [];
  if (tag === 'A') add.push(mk('hsn-donor', 'HDONOR/1', 'ZZ Sales Widgets', '851712'));
  let k = 0; plan.forEach(([l, n]) => { for (let i = 0; i < n; i++, k++) add.push(mk('hsn-' + tag + '-' + k, 'H' + tag + '/' + k, l, '')); });
  b.vouchers = b.vouchers.concat(add); b.map = Books.mapLedgers(b.vouchers, b.map); render();
  return {src: src.no, n: add.length};
}""" % REG
# special entries: a mixed invoice and credit note (one value line with 8517 from Tally, one of "ZZ Sales Mixed" with
# none), a credit note of "ZZ Sales Widgets" with no HSN, an invoice of "ZZ Sales Typed" whose line is Services
SPECIAL = """(a) => {
  const [ym] = a, b = S.books, src = b.vouchers.find(v => v.id === 'hsn-A-0');
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };
  const mk = (id, no, type) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.type = type || v.type; v.hsn = []; return v; };
  const split = (v) => { const e = val(v)[0], i = v.ent.indexOf(e), x = Object.assign({}, e, {a: r2(e.a / 2), l: 'ZZ Sales Mixed'}); delete x.h; e.a = r2(e.a - x.a); e.h = '8517'; v.ent.splice(i + 1, 0, x); v.hsn = ['8517']; return v; };
  const flip = (v) => { v.ent.forEach(e => { e.a = -e.a; }); return v; };
  const cn = mk('hsn-X-cn', 'HX/CN', 'Credit Note'); flip(cn);
  const sv = mk('hsn-X-serv', 'HX/SERV'); val(sv).forEach(e => { e.l = 'ZZ Sales Typed'; e.sp = 'Services'; });
  b.vouchers = b.vouchers.concat([split(mk('hsn-X-mix', 'HX/MIX')), flip(split(mk('hsn-X-cnmix', 'HX/CNMIX', 'Credit Note'))), cn, sv]);
  b.map = Books.mapLedgers(b.vouchers, b.map); render();
}"""
# the filed-month gate: one invoice of "ZZ Sales Gate" in 07 and one in 27 (its tax ledgers "27 IGST OUTPUT"); 27's
# GSTR-1 of the month filed on the portal
GATE = """(a) => {
  const [ym] = a, b = S.books, src = b.vouchers.find(v => v.id === 'hsn-A-1');
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };
  const mk = (id, no) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.hsn = []; val(v).forEach(e => { e.l = 'ZZ Sales Gate'; }); return v; };
  const v27 = mk('hsn-G-27', 'HG/27'); v27.ent.forEach(e => { const m = Books.ledgerOf(e.l); if (m.kind === 'gst') e.l = '27 ' + m.tax + ' OUTPUT'; }); v27.cmp = '27AAGCL4827M1Z' + 'X';
  b.vouchers = b.vouchers.concat([mk('hsn-G-07', 'HG/07'), v27]); b.map = Books.mapLedgers(b.vouchers, b.map);
  b.portalFiled = Object.assign({}, b.portalFiled, {['27|r1|' + ym]: {arn: 'AA270426000001X', dof: '2026-04-11'}}); render();
}"""
# every line of table 12: an invoice of no Tally HSN over two ledgers (Rs 35,000 "ZZ Split Big" + Rs 15,000 "ZZ Split
# Small"); one with a Goods line (Rs 37,500 "ZZ Split Goods") and a Services line (Rs 12,500 "ZZ Split Services"); an
# exempt sale with no HSN
SPLIT = """(a) => {
  const [ym] = a, b = S.books, src = b.vouchers.find(v => v.id === 'hsn-A-2');
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };
  const mk = (id, no, l1, l2, f1, s1, s2) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.hsn = []; const e = val(v)[0], i = v.ent.indexOf(e), x = Object.assign({}, e, {a: r2(e.a * (1 - f1)), l: l2}); e.a = r2(e.a - x.a); e.l = l1; if (s1) { e.sp = s1; x.sp = s2; } v.ent.splice(i + 1, 0, x); return v; };
  const ex = JSON.parse(JSON.stringify(src)); ex.id = 'hsn-S-ex'; ex.no = 'HS/EX'; ex.taxability = 'Exempt'; ex.hsn = [];
  b.vouchers = b.vouchers.concat([mk('hsn-S-two', 'HS/TWO', 'ZZ Split Big', 'ZZ Split Small', 0.7), mk('hsn-S-gs', 'HS/GS', 'ZZ Split Goods', 'ZZ Split Services', 0.75, 'Goods', 'Services'), ex]);
  b.map = Books.mapLedgers(b.vouchers, b.map); render();
}"""
# a marketplace sale made in FinCom's Sales (GSTR.fromSales), no HSN
MARKET = """(a) => { const [ym] = a, f = window.__fromSales = GSTR.fromSales;
  GSTR.fromSales = function (m) { const o = f.call(this, m); return m === ym ? o.concat([{id: 'mk-hsn-1', date: ym + '20', no: 'MKH/1', party: 'Marketplace buyer', gstin: '', pos: 'Maharashtra', posCode: '27', posFrom: 'tally', cls: 'taxable', rcm: false, hsn: '', supply: 'Goods', eco: 'amazon', tcs: 0,
    parts: [{rate: 18, hsn: '', supply: 'Goods', taxable: 1000, igst: 180, cgst: 0, sgst: 0, cess: 0}], mixed: false, kind: 'B2C', taxable: 1000, cgst: 0, sgst: 0, igst: 180, cess: 0, rate: 18, total: 1180, note: '', type: 'Sales', src: 'sales'}]) : o; };
  S.sales = Object.assign({}, S.sales); render(); }"""
# third review (probe1): one ledger, a Goods line in Mar-2026 and a Services line in Feb-2026, no HSN from Tally
PROBE1 = """() => {
  const b = S.books, src = b.vouchers.find(v => v.id === 'hsn-A-3');
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };
  const mk = (id, no, date, sp) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.date = date; v.hsn = []; v.supply = ''; v.ent.forEach(e => { delete e.h; delete e.sp; }); val(v).forEach(e => { e.l = 'ZZ Probe Ledger'; e.sp = sp; }); return v; };
  b.vouchers = b.vouchers.concat([mk('pr-goods', 'PR/G1', '20260310', 'Goods'), mk('pr-serv', 'PR/S1', '20260210', 'Services')]);
  b.map = Books.mapLedgers(b.vouchers, b.map); render();
}"""
# third review (probe2): sales of every kind on "P Led" (B2B, credit note, B2C, exempt, export, debit note) and one split
# 60:40 between "P Led" and "P Other"; lines of no kind (as the bridge reads them)
PROBE2 = """() => {
  const b = S.books, ym = '202603', src = b.vouchers.find(v => v.id === 'hsn-A-3');
  const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };
  const mk = (id, no, l, f) => { const v = JSON.parse(JSON.stringify(src)); v.id = id; v.no = no; v.irn = ''; v.hsn = []; v.supply = ''; v.ent.forEach(e => { delete e.h; delete e.sp; }); val(v).forEach(e => { e.l = l; }); if (f) f(v); return v; };
  const flip = (v) => { v.type = 'Credit Note'; v.ent.forEach(e => { e.a = -e.a; }); };
  const two = (v) => { const e = val(v)[0], i = v.ent.indexOf(e), x = Object.assign({}, e, {a: r2(e.a * 0.4), l: 'P Other'}); e.a = r2(e.a - x.a); v.ent.splice(i + 1, 0, x); };
  const out = [mk('p-b2b', 'P/1', 'P Led'), mk('p-cn', 'P/2', 'P Led', flip), mk('p-b2c', 'P/3', 'P Led', v => { v.gstin = ''; v.party = 'P Walkin'; }),
    mk('p-ex', 'P/4', 'P Led', v => { v.taxability = 'Exempt'; }), mk('p-exp', 'P/5', 'P Led', v => { v.type = 'Export Sales'; v.country = 'USA'; }),
    mk('p-two', 'P/6', 'P Led', two), mk('p-dn', 'P/7', 'P Led', v => { v.type = 'Debit Note'; })];
  b.vouchers = b.vouchers.concat(out); b.map = Books.mapLedgers(b.vouchers, b.map); render();
}"""
# the table 12 guard for a month: lines with no code, and entries with a part of no code that Missing HSN does not list
INV = """(ym) => { const res = [];
  ['07', ''].forEach(reg => { const j = GSTR.toJson(ym, reg).hsn || {}; const lines = [].concat(j.hsn_b2b || [], j.hsn_b2c || [], j.data || []);
    const c = GSTR.checks(ym, reg).find(c => c.what === 'Outward invoices with no HSN'); const listed = c ? c.all.map(r => r.id) : [];
    const rows = GSTR.outward(ym, reg).filter(r => ['taxable','export','sez','exempt','nil'].includes(r.cls));
    res.push({reg, empty: lines.filter(x => !x.hsn_sc).length, listed: listed.length, unlisted: rows.filter(r => !listed.includes(r.id) && GSTR.partsOf([r]).some(q => !q.hsn)).map(r => r.id)}); });
  return res; }"""
PARTS = "(a) => { const r = GSTR.outward(a[0], a[1]).find(r => r.id === a[2]); return r ? r.parts.map(q => [q.hsn, q.taxable]) : null; }"
LISTED = "(a) => { const c = GSTR.checks(a[0], a[1]).find(c => c.what === 'Outward invoices with no HSN'); return c ? c.all.map(r => r.id).filter(i => i.startsWith(a[2])) : []; }"
SETLED = "(a) => { const b = S.books; b.map = Object.assign({}, b.map); const m = b.map[a[0]] = Object.assign({n: 0}, b.map[a[0]]); if (a[1]) m.hsnFix = Object.assign({by: 't', at: 'x'}, a[1]); else delete m.hsnFix; render(); }"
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
        pg.evaluate("() => { S.books.gstAato = {'2025-26': 30000000}; render(); }")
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
        r = typed(W, "8517"); ok(not r["on"] and "turnover" in r["why"] and "allow 4" in r["why"], "turnover last year not known: 4 digits refused, 6 asked, with how to allow 4 (%s)" % r["why"])
        ok(pg.get_attribute("#app [data-hsn-fix]", "data-hsn-min") == "6" and "allow 4" in pg.inner_text("#app [data-hsn-turn]"), "... the panel says so")
        pg.evaluate("() => { S.books.gstAato = {'2025-26': 30000000}; render(); }"); wait_idle(pg, 200)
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

        # ---- 2b. only entries with no HSN from Tally at all: a mixed invoice and credit note keep Tally's; a credit note
        #      with none takes the ledger's code; a code of the other kind than the line's type is not used
        pg.evaluate(SPECIAL, [YM]); wait_idle(pg, 200)
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); b.map['ZZ Sales Mixed'] = Object.assign({n: 0}, b.map['ZZ Sales Mixed'], {hsnFix: {code: '998314', by: 't', at: 'x'}}); b.map = Object.assign({}, b.map); render(); }"); wait_idle(pg, 200)
        R = pg.evaluate("(a) => Object.fromEntries(GSTR.outward(a[0], a[1]).filter(r => /^hsn-X-/.test(r.id)).map(r => [r.id, {hsn: r.hsn, parts: r.parts.map(q => [q.hsn, q.taxable]), kind: r.kind}]))", [YM, REG])
        print("  special rows", json.dumps(R))
        ok(R["hsn-X-mix"]["hsn"] == "8517" and not any(q[0] == "998314" for q in R["hsn-X-mix"]["parts"]), "a mixed invoice (item A 8517 from Tally, item B none): the ledger's 998314 is not put on B (%s)" % R["hsn-X-mix"]["parts"])
        ok(R["hsn-X-cnmix"]["hsn"] == "8517" and not any(q[0] == "998314" for q in R["hsn-X-cnmix"]["parts"]), "a mixed credit note: the same (%s)" % R["hsn-X-cnmix"]["parts"])
        ok(R["hsn-X-cn"]["hsn"] == "851712" and R["hsn-X-cn"]["kind"] == "CDNR", "a credit note with no HSN from Tally takes its ledger's code 851712 (%s)" % R["hsn-X-cn"])
        T = pg.evaluate(TBL12, [YM, REG])
        ok(not any(x[0] == "998314" for x in T), "table 12: no 998314 row from the mixed entries (%s)" % sorted(set(x[0] for x in T)))
        c2b = pg.evaluate(CHK, [YM, REG, MISS])
        ok("hsn-X-mix" not in c2b["ids"] and "hsn-X-cnmix" not in c2b["ids"] and "hsn-X-cn" not in c2b["ids"] and "hsn-X-serv" in c2b["ids"], "Missing HSN: the mixed ones were never listed, the credit note is fixed, the Services one is listed")
        # the ledger page's Undo leaves the code as it is
        pg.evaluate("() => LedPage.restore(S.books, [['ZZ Sales Mixed', {n: 0, what: ''}]])"); wait_idle(pg, 200)
        ok((pg.evaluate("() => S.books.map['ZZ Sales Mixed'].hsnFix") or {}).get("code") == "998314", "Undo on the ledger page (a snapshot without the code) keeps the code")
        pg.evaluate("() => LedPage.restore(S.books, [['ZZ Sales Widgets', {n: 0, what: '', hsnFix: {code: '1111'}}]])"); wait_idle(pg, 200)
        ok((pg.evaluate("() => S.books.map['ZZ Sales Widgets'].hsnFix") or {}).get("code") == "851712", "Undo with a snapshot holding an older code: the code now is kept")
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); b.map['ZZ Sales Typed'] = Object.assign({}, b.map['ZZ Sales Typed'], {kind: 'ineligible'}); render(); }")
        fix_list(pg); open_hsn(pg)
        ok(pg.locator("#app [data-hsn-ledger='ZZ Sales Typed']").count() == 0, "a ledger whose lines never carry an HSN (ineligible) gets no code box")
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); const m = b.map['ZZ Sales Typed'] = Object.assign({}, b.map['ZZ Sales Typed']); delete m.kind; render(); }"); wait_idle(pg, 200)
        fix_list(pg); open_hsn(pg)
        pg.fill("#app [data-hsn-find]", "HX/SERV"); pg.wait_for_timeout(450)
        pg.check('#app [data-hsn-tick="hsn-X-serv"]'); pg.wait_for_timeout(100)
        r = typed('#app [data-hsn-box="tick"]', "8517")
        kind = pg.locator('#app [data-hsn-box="tick"] [data-hsn-kind]')
        ok(kind.count() == 1 and "Services" in kind.inner_text() and not r["on"], "a goods HSN for an invoice whose line is Services: refused, said why (%s)" % (kind.inner_text() if kind.count() else ""))
        ok("hsn-X-serv" in pg.evaluate(CHK, [YM, REG, MISS])["ids"] and not (pg.evaluate("() => (S.books.gstPosFix || {})['hsn-X-serv']") or {}).get("hsn"), "... nothing saved, still listed")
        typed('#app [data-hsn-box="tick"]', "998314"); pg.click('#app [data-hsn-box="tick"] [data-hsn-apply]'); wait_idle(pg, 400)
        ok("hsn-X-serv" not in pg.evaluate(CHK, [YM, REG, MISS])["ids"], "a SAC for it: fixed")
        pg.evaluate("() => { S.books.vouchers = S.books.vouchers.filter(v => !/^hsn-X-/.test(v.id)); const fx = S.books.gstPosFix = Object.assign({}, S.books.gstPosFix); delete fx['hsn-X-serv']; render(); }"); wait_idle(pg, 200)
        fix_list(pg)

        # ---- 3. one invoice, then many (filter + Select all)
        open_hsn(pg)
        one = "hsn-A-12"   # the first of ZZ Sales Services
        pg.fill("#app [data-hsn-find]", "HA/12"); wait_idle(pg, 450)
        ok(pg.locator("#app [data-hsn-rows] [data-fix-row]").count() == 1, "the filter by number finds the one invoice")
        pg.check('#app [data-hsn-tick="%s"]' % one); pg.wait_for_timeout(100)
        ok(pg.locator('#app [data-hsn-box="tick"]').count() == 1 and "1 ticked invoice" in pg.inner_text('#app [data-hsn-box="tick"]'), "one ticked: the box for 1 ticked invoice appears")
        r = typed('#app [data-hsn-box="tick"]', "998314"); pg.press('#app [data-hsn-box="tick"] [data-hsn-q]', "Enter"); wait_idle(pg, 500)
        ok((pg.evaluate("(id) => (S.books.gstPosFix || {})[id]", one) or {}).get("hsn", {}).get("code") == "998314", "Enter: the invoice gets its own SAC 998314 (gstPosFix[id].hsn)")
        c3 = pg.evaluate(CHK, [YM, REG, MISS]); ok(c3["n"] == c2["n"] - 1 and one not in c3["ids"], "one invoice leaves the list: %d -> %d" % (c2["n"], c3["n"]))
        open_hsn(pg)
        if pg.locator("#app [data-hsn-led-pick]").count():
            pg.fill("#app [data-hsn-find]", ""); pg.select_option("#app [data-hsn-led-pick]", "ZZ Sales Spares"); wait_idle(pg, 450)
        else:
            pg.fill("#app [data-hsn-find]", "ZZ Sales Spares"); wait_idle(pg, 450)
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

        # ---- 5b. a code shorter than the year needs: listed again under Missing HSN; the ledger's longer code replaces the
        #      codes typed on those invoices
        pg.evaluate("() => { S.books.gstAato = {'2025-26': 60000000}; render(); }"); wait_idle(pg, 200)
        sh = pg.evaluate(CHK, [YM, REG, MISS])
        short5 = sorted("hsn-A-%d" % i for i in range(20, 25))
        ok(set(short5) <= set(sh["ids"]), "turnover typed above Rs 5 crore: the 5 invoices with 8708 are listed again under Missing HSN (%s)" % sh["ids"])
        fix_list(pg); open_hsn(pg)
        ok(pg.get_attribute("#app [data-hsn-fix]", "data-hsn-short") == "5" and pg.locator("#app [data-hsn-short-say]").count() == 1, "the group says 5 carry a code too short for this year")
        SP = '#app [data-hsn-box="led:ZZ Sales Spares"]'
        ok(pg.locator(SP).count() == 1, "their ledger is offered again")
        r = typed(SP, "8708"); ok(not r["on"], "4 digits refused there")
        typed(SP, "870899"); pg.click(SP + " [data-hsn-apply]"); wait_idle(pg, 400)
        sh2 = pg.evaluate(CHK, [YM, REG, MISS])
        ok(not set(short5) & set(sh2["ids"]), "the ledger's 870899 replaces the 5 invoices' own 8708: none listed now")
        ok(not any((pg.evaluate("(id) => S.books.gstPosFix[id]", i) or {}).get("hsn") for i in short5) and pg.evaluate("() => S.books.gstPosFix['hsn-A-21'].pos") == "27", "their own codes are taken off (the place of supply beside stays)")
        T = pg.evaluate(TBL12, [YM, REG]); ok(any(x[0] == "870899" for x in T) and not any(x[0] == "8708" for x in T), "table 12: 870899, no 8708")
        pg.evaluate("() => { S.books.gstAato = {'2025-26': 30000000}; render(); }"); wait_idle(pg, 200)

        # ---- 5b2. every line of table 12: an invoice split over two ledgers, one coded; goods + services lines, one coded;
        #      an exempt sale with no HSN; a marketplace sale (FinCom's Sales) is listed but offers no box
        pg.evaluate(SPLIT, [YM]); wait_idle(pg, 200)
        c5 = pg.evaluate(CHK, [YM, REG, MISS])
        ok({"hsn-S-two", "hsn-S-gs", "hsn-S-ex"} <= set(c5["ids"]), "the split invoice, the goods+services one and the exempt sale are listed (%s)" % [i for i in c5["ids"] if i.startswith("hsn-S")])
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); ['ZZ Split Big', 'ZZ Split Goods'].forEach((l, i) => { b.map[l] = Object.assign({n: 0}, b.map[l], {hsnFix: {code: i ? '851712' : '940360', by: 't', at: 'x'}}); }); render(); }"); wait_idle(pg, 200)
        c6 = pg.evaluate(CHK, [YM, REG, MISS])
        R = pg.evaluate("(a) => Object.fromEntries(GSTR.outward(a[0], a[1]).filter(r => /^hsn-S-/.test(r.id)).map(r => [r.id, r.parts.map(q => [q.hsn, q.taxable])]))", [YM, REG])
        print("  split rows", json.dumps(R))
        ok("hsn-S-two" in c6["ids"] and "hsn-S-gs" in c6["ids"], "only the big ledger (Rs 35,000) / the goods line (Rs 37,500) coded: still listed, the other line has none")
        T = pg.evaluate(TBL12, [YM, REG])
        ok(any(x[0] == "" for x in T) and pg.evaluate(CHK, [YM, REG, MISS])["n"] > 0, "table 12 has a line with no code only while Missing HSN lists its invoices")
        fix_list(pg); open_hsn(pg)
        ok(pg.locator('#app [data-hsn-ledger="ZZ Split Small"]').count() == 1 and pg.locator('#app [data-hsn-ledger="ZZ Split Services"]').count() == 1 and pg.locator('#app [data-hsn-ledger="ZZ Split Big"]').count() == 0, "the ledgers left are offered: Split Small, Split Services")
        SS = '#app [data-hsn-box="led:ZZ Split Services"]'
        r = typed(SS, "8517"); ok(not r["on"] and pg.locator(SS + " [data-hsn-kind]").count() == 1, "a goods HSN for the Services ledger: refused")
        typed(SS, "998314"); pg.click(SS + " [data-hsn-apply]"); wait_idle(pg, 300)
        SM = '#app [data-hsn-box="led:ZZ Split Small"]'; typed(SM, "940370"); pg.click(SM + " [data-hsn-apply]"); wait_idle(pg, 300)
        c7 = pg.evaluate(CHK, [YM, REG, MISS])
        ok("hsn-S-two" not in c7["ids"] and "hsn-S-gs" not in c7["ids"], "both lines coded: off the list")
        T = pg.evaluate(TBL12, [YM, REG]); ok(any(x[0] == "998314" for x in T) and any(x[0] == "940370" for x in T), "table 12 carries both codes")
        # a marketplace sale: listed, its row says why there is no box
        pg.evaluate(MARKET, [YM]); wait_idle(pg, 200)
        ok("mk-hsn-1" in pg.evaluate(CHK, [YM, REG, MISS])["ids"], "a marketplace sale with no HSN is listed")
        fix_list(pg); open_hsn(pg)
        pg.fill("#app [data-hsn-find]", "MKH/1"); pg.wait_for_timeout(450)
        row = '#app [data-hsn-rows] [data-id="mk-hsn-1"]'
        ok(pg.locator(row).count() == 1 and pg.locator(row + " [data-hsn-tick]").count() == 0 and pg.locator(row + " [data-hsn-market]").count() == 1, "... with no tick box, and the row says to give the HSN in Sales")
        ok(pg.locator("#app [data-hsn-markets]").count() == 1, "the panel says marketplace sales take their HSN from Sales")
        pg.evaluate("() => { GSTR.fromSales = window.__fromSales; S.sales = Object.assign({}, S.sales); S.books.vouchers = S.books.vouchers.filter(v => !/^hsn-S-/.test(v.id)); render(); }"); wait_idle(pg, 200)

        # ---- 5c. a filed GSTR-1 of another registration the ledger reaches: asked first, kept as an amendment
        pg.evaluate(GATE, [YM]); wait_idle(pg, 200)
        ok(pg.evaluate("() => GSTR.regOf(S.books.vouchers.find(v => v.id === 'hsn-G-27'))") == "27", "an invoice of registration 27 uses the ledger too")
        fix_list(pg); open_hsn(pg)
        G = '#app [data-hsn-box="led:ZZ Sales Gate"]'
        ok(pg.evaluate("() => S.gstReg") == REG and pg.locator(G).count() == 1, "on screen: registration 07, the ledger's box")
        typed(G, "940360"); pg.click(G + " [data-hsn-apply]"); pg.wait_for_timeout(500)
        dlg = pg.locator("[data-cbx='yes']")
        ok(dlg.count() == 1, "asked first: a GSTR-1 the change reaches is filed (registration 27)")
        if dlg.count():
            body = pg.evaluate("() => document.body.innerText")
            body = body[body.find("Change a filed month"):][:600]
            ok("amendment" in body and "27" in body, "the question says the next return's amendment and the month (%r)" % body[:160])
            pg.fill("#cbxWhy", "test: wrong HSN"); dlg.click(); wait_idle(pg, 500)
        am = pg.evaluate("() => (S.books.map['ZZ Sales Gate'].hsnFix || {}).amend")
        ok(am == [{"reg": "27", "ym": YM}], "the fix keeps the filed month for the amendment (%s)" % am)

        ok(pg.locator("#app [data-hsn-fixed-ledger='ZZ Sales Gate'] [data-hsn-amend]").count() == 1, "HSN/SAC set in FinCom says it belongs in the next return's amendment")
        # both registrations filed: Cancel keeps the ticks and changes nothing; Change anyway: one audit line each
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); const m = b.map['ZZ Sales Gate'] = Object.assign({}, b.map['ZZ Sales Gate']); delete m.hsnFix; render(); }")
        pg.evaluate("(ym) => { S.books.portalFiled = Object.assign({}, S.books.portalFiled, {['07|r1|' + ym]: {arn: 'AA070426000001X', dof: '2026-04-11'}}); window.__aud = []; window.__audWas = window.auditEvent; window.auditEvent = (w, d) => { window.__aud.push([w, d.reg, d.months]); }; render(); }", YM); wait_idle(pg, 200)
        fix_list(pg); open_hsn(pg)
        pg.fill("#app [data-hsn-find]", "HG/"); pg.wait_for_timeout(450)
        pg.check('#app [data-hsn-tick="hsn-G-07"]'); pg.wait_for_timeout(100)
        TB = '#app [data-hsn-box="tick"]'
        typed(TB, "940361"); pg.click(TB + " [data-hsn-apply]"); pg.wait_for_timeout(400)
        pg.click("[data-cbx='no']"); pg.wait_for_timeout(300)
        ok(pg.locator(TB).count() == 1 and "1 ticked" in pg.inner_text(TB) and not (pg.evaluate("() => (S.books.gstPosFix || {})['hsn-G-07']") or {}).get("hsn"), "Cancel: nothing saved, the tick stays")
        typed(G, "940361"); pg.click(G + " [data-hsn-apply]"); pg.wait_for_timeout(400)
        pg.fill("#cbxWhy", "test: both"); pg.click("[data-cbx='yes']"); wait_idle(pg, 400)
        aud = pg.evaluate("() => window.__aud")
        ok(sorted(x[1] for x in aud) == ["07", "27"] and all(x[0] == "gst_filed_changed" and x[2] == [YM] for x in aud), "the ledger's code, Change anyway: the audit trail has a line for each registration and its month (%s)" % aud)
        ok((pg.evaluate("() => S.books.map['ZZ Sales Gate'].hsnFix") or {}).get("amend") == [{"reg": "07", "ym": YM}, {"reg": "27", "ym": YM}], "the fix keeps both filed months")
        pg.evaluate("() => { window.auditEvent = window.__audWas; }")
        pg.evaluate("() => { const b = S.books; b.vouchers = b.vouchers.filter(v => !/^hsn-G-/.test(v.id)); b.portalFiled = {}; const fx = b.gstPosFix = Object.assign({}, b.gstPosFix); delete fx['hsn-G-07']; delete fx['hsn-G-27']; render(); }"); wait_idle(pg, 200)

        # ---- 7. third review: a ledger's code reaches every month (kinds of all its lines); an invoice's own code only on
        #      lines whose ledger has none, or over it when said; the turnover worked out from the books
        pg.evaluate(PROBE1); wait_idle(pg, 200)
        ok(pg.evaluate(LISTED, ["202603", REG, "pr-"]) == ["pr-goods"] and pg.evaluate(LISTED, ["202602", REG, "pr-"]) == ["pr-serv"], "probe 1: the Goods line listed in Mar, the Services line in Feb")
        pg.evaluate(SETLED, ["ZZ Probe Ledger", {"code": "851712"}]); wait_idle(pg, 200)
        ok(pg.evaluate(LISTED, ["202602", REG, "pr-"]) == ["pr-serv"] and pg.evaluate(PARTS, ["202602", REG, "pr-serv"])[0][0] == "", "Books.hsnFix: a goods HSN given to the ledger is not put on Feb's Services line; it stays on Missing HSN")
        ok(pg.evaluate(LISTED, ["202603", REG, "pr-"]) == [] and pg.evaluate(PARTS, ["202603", REG, "pr-goods"])[0][0] == "851712", "... and goes on Mar's Goods line")
        pg.evaluate(SETLED, ["ZZ Probe Ledger", None]); wait_idle(pg, 200)
        fix_list(pg); open_hsn(pg)
        PB = '#app [data-hsn-box="led:ZZ Probe Ledger"]'
        ok(pg.get_attribute(PB, "data-hsn-mixed") == "1" and pg.locator(PB + " [data-hsn-mixed-say]").count() == 1, "the ledger's box in Mar knows its Feb Services line: asks an HSN for the Goods lines and a SAC for the Services lines")
        r = typed(PB, "851712"); ok(not r["on"], "the HSN alone: Apply waits for the SAC")
        pg.fill(PB + " [data-hsn-q2]", "851713"); pg.wait_for_timeout(60)
        ok(not pg.is_enabled(PB + " [data-hsn-apply]") and pg.locator(PB + " [data-hsn-kind2]").count() == 1, "a goods HSN in the SAC box: refused")
        pg.fill(PB + " [data-hsn-q2]", "998314"); pg.wait_for_timeout(60)
        ok(pg.is_enabled(PB + " [data-hsn-apply]"), "an HSN and a SAC: Apply")
        pg.click(PB + " [data-hsn-apply]"); wait_idle(pg, 400)
        hf = pg.evaluate("() => S.books.map['ZZ Probe Ledger'].hsnFix")
        ok(hf["code"] == "851712" and hf["sac"] == "998314", "kept as the ledger's HSN and SAC (%s)" % hf)
        ok(pg.evaluate(PARTS, ["202603", REG, "pr-goods"])[0][0] == "851712" and pg.evaluate(PARTS, ["202602", REG, "pr-serv"])[0][0] == "998314", "Mar's Goods line takes 851712, Feb's Services line 998314")
        ok(pg.evaluate(LISTED, ["202603", REG, "pr-"]) == [] and pg.evaluate(LISTED, ["202602", REG, "pr-"]) == [], "neither month lists them")
        ok(any(x[0] == "998314" for x in pg.evaluate(TBL12, ["202602", REG])), "Feb's table 12 has the SAC")
        # a ledger of Services lines only (in any month): a goods HSN refused, said "(in any month)"
        pg.evaluate("() => { S.books.vouchers = S.books.vouchers.filter(v => v.id !== 'pr-goods'); const b = S.books; b.map = Object.assign({}, b.map); const m = b.map['ZZ Probe Ledger'] = Object.assign({}, b.map['ZZ Probe Ledger']); delete m.hsnFix; render(); }"); wait_idle(pg, 200)
        pg.evaluate("(a) => { S.tab = 'books'; S.booksTab = 'gst'; S.gstView = 'year'; S.gstReg = a[1]; S.gstYm = a[0]; render(); }", ["202602", REG]); wait_idle(pg, 600)
        pg.click('#app [data-cell="GSTR-1|202602"]'); wait_idle(pg, 600); open_hsn(pg)
        r = typed(PB, "851712"); ok(not r["on"] and "any month" in pg.inner_text(PB + " [data-hsn-kind]"), "a Services-only ledger: a goods HSN refused (%s)" % (pg.inner_text(PB + " [data-hsn-kind]") if pg.locator(PB + " [data-hsn-kind]").count() else ""))
        ok("check that it exists in the GST HSN list" in pg.inner_text(PB), "the box says FinCom checks length and kind, not that the code exists")
        pg.evaluate("() => { S.books.vouchers = S.books.vouchers.filter(v => !/^pr-/.test(v.id)); render(); }"); wait_idle(pg, 200)

        # probe 2: every kind of sale on P Led; the guard; an invoice's own code and the ledger's
        pg.evaluate(PROBE2); wait_idle(pg, 200)
        inv = pg.evaluate(INV, YM)
        ok(all(x["unlisted"] == [] and (x["empty"] == 0 or x["listed"] > 0) for x in inv) and set(pg.evaluate(LISTED, [YM, REG, "p-"])) == {"p-b2b", "p-cn", "p-b2c", "p-ex", "p-exp", "p-two"} and not pg.evaluate("(a) => GSTR.outward(a[0], a[1]).some(r => r.id === 'p-dn')", [YM, REG]), "probe 2: the 6 kinds of table 12 listed (the debit note on 'P Led', no sales ledger, is not a sale); no table 12 line without a code goes unlisted (%s %s)" % (inv, pg.evaluate(LISTED, [YM, REG, "p-"])))
        pg.evaluate(SETLED, ["P Led", {"code": "851712"}]); wait_idle(pg, 200)
        L = pg.evaluate(LISTED, [YM, REG, "p-"]); inv = pg.evaluate(INV, YM)
        ok(L == ["p-two"] and all(x["unlisted"] == [] for x in inv), "P Led coded: only the split invoice (its P Other line) stays listed; the guard holds (%s, %s)" % (L, inv))
        fix_list(pg); open_hsn(pg)
        pg.fill("#app [data-hsn-find]", "P/6"); pg.wait_for_timeout(450)
        pg.check('#app [data-hsn-tick="p-two"]'); pg.wait_for_timeout(100)
        TB = '#app [data-hsn-box="tick"]'
        ov = pg.locator(TB + " [data-hsn-over]")
        ok(ov.count() == 1 and "851712" in ov.inner_text() and "P Led" in ov.inner_text(), "the box says the invoice's ledger P Led has 851712, with Replace (%s)" % (ov.inner_text() if ov.count() else ""))
        typed(TB, "998314"); pg.click(TB + " [data-hsn-apply]"); wait_idle(pg, 400)
        pt = pg.evaluate(PARTS, [YM, REG, "p-two"])
        ok(sorted(q[0] for q in pt) == ["851712", "998314"] and "p-two" not in pg.evaluate(LISTED, [YM, REG, "p-"]), "not replacing: 998314 goes only on the P Other line, the P Led line keeps 851712 (%s)" % pt)
        pg.evaluate("() => { const fx = S.books.gstPosFix = Object.assign({}, S.books.gstPosFix); delete fx['p-two']; render(); }"); wait_idle(pg, 200)
        fix_list(pg); open_hsn(pg); pg.fill("#app [data-hsn-find]", "P/6"); pg.wait_for_timeout(450)
        pg.check('#app [data-hsn-tick="p-two"]'); pg.wait_for_timeout(100)
        pg.check(TB + " [data-hsn-over] input"); pg.wait_for_timeout(60)
        ok("Replaces the ledger code 851712" in pg.inner_text(TB + " [data-hsn-over]"), "ticked: the box says it replaces the ledger code 851712 on these invoices")
        typed(TB, "998314"); pg.click(TB + " [data-hsn-apply]"); wait_idle(pg, 400)
        pt = pg.evaluate(PARTS, [YM, REG, "p-two"])
        ok([q[0] for q in pt] == ["998314"] and (pg.evaluate("() => S.books.gstPosFix['p-two'].hsn") or {}).get("over") is True, "replacing: both lines take 998314, kept with over (%s)" % pt)
        pg.evaluate("() => { const b = S.books; b.vouchers = b.vouchers.filter(v => !/^p-/.test(v.id)); const fx = b.gstPosFix = Object.assign({}, b.gstPosFix); delete fx['p-two']; render(); }"); wait_idle(pg, 200)

        # probe 3: last year's turnover worked out from the books when none is typed
        pg.evaluate("() => { const b = S.books, src = b.vouchers.find(v => v.id === 'hsn-A-3'); const val = (v) => { const pe = new Set(Books.partyEnts(v)); return v.ent.filter(e => !pe.has(e) && !Books.ledgerOf(e.l).kind); };"
                    " const big = JSON.parse(JSON.stringify(src)); big.id = 'hsn-T-big'; big.no = 'HT/BIG'; big.date = '20250415'; const e = val(big)[0], f = 60000000 / Math.abs(e.a); big.ent.forEach(x => { x.a = r2(x.a * f); });"
                    " const t = JSON.parse(JSON.stringify(src)); t.id = 'hsn-T-1'; t.no = 'HT/1'; t.date = '20260415'; val(t).forEach(x => { x.l = 'ZZ T Ledger'; });"
                    " b.vouchers = b.vouchers.concat([big, t]); b.map = Books.mapLedgers(b.vouchers, b.map); b.map['ZZ T Ledger'] = Object.assign({n: 0}, b.map['ZZ T Ledger'], {hsnFix: {code: '8517', by: 't', at: 'x'}}); b.gstAato = {}; render(); }"); wait_idle(pg, 300)
        aa = pg.evaluate("() => GSTF.aato('2026-27')")
        ok(aa["from"] == "books" and aa["v"] > 5e7, "the turnover of 2025-26 worked out from the books is above Rs 5 crore (%s)" % aa)
        ok(pg.evaluate(LISTED, ["202604", REG, "hsn-T-"]) == ["hsn-T-1"], "none typed: the 4-digit ledger code is listed for Apr-2026 by the books' figure")
        pg.evaluate("(a) => { S.tab = 'books'; S.booksTab = 'gst'; S.gstView = 'year'; S.gstReg = a[1]; S.gstYm = a[0]; render(); }", ["202604", REG]); wait_idle(pg, 600)
        pg.click('#app [data-cell="GSTR-1|202604"]'); wait_idle(pg, 600); open_hsn(pg)
        tt = pg.inner_text("#app [data-hsn-turn]")
        ok("worked out from the books" in tt and "confirm" in tt, "the panel says it is based on the turnover worked out from the books, to be confirmed in GST settings (%r)" % tt)
        pg.evaluate("() => { S.books.gstAato = {'2026-27': 30000000}; render(); }"); wait_idle(pg, 200)
        ok(pg.evaluate(LISTED, ["202604", REG, "hsn-T-"]) == [], "the figure typed (Rs 3 crore) wins: not listed")
        pg.evaluate("() => { S.books.gstAato = {}; S.books.vouchers = S.books.vouchers.filter(v => v.id !== 'hsn-T-big'); render(); }"); wait_idle(pg, 200)
        ok(pg.evaluate(LISTED, ["202604", REG, "hsn-T-"]) == [], "the books' figure under Rs 5 crore: not listed")
        pg.evaluate("() => { const b = S.books; b.map = Object.assign({}, b.map); b.map['ZZ Probe 3'] = {n: 0}; b.vouchers = b.vouchers.map(v => v.id === 'hsn-T-1' ? Object.assign({}, v, {date: '20260315'}) : v); b.gstAato = {}; render(); }"); wait_idle(pg, 200)
        ok(pg.evaluate("() => GSTF.aato('2025-26').v") == 0 and pg.evaluate(LISTED, [YM, REG, "hsn-T-"]) == [], "neither figure known (2024-25 not in the books): a 4-digit code is not listed")
        pg.evaluate("() => { const b = S.books; b.vouchers = b.vouchers.filter(v => !/^hsn-T-/.test(v.id)); b.gstAato = {'2025-26': 30000000}; render(); }"); wait_idle(pg, 200)
        fix_list(pg)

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
