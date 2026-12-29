"""python3 run_gst_bulkfix.py - GST › What to fix › "Tax type does not match the place of supply", fixed in bulk and in
FinCom (next-bulkfix-1229; the owner, 29-Dec-2026: "why can't I put multi select here ... it should work even without
sending to tally and our ml system should study this and don't show this type of mistake again").
Fixture books (tests/fixtures/books, registration 07), sales of Mar-2026 copied with made-up parties and fields changed:
  B1 CGST + SGST to a 09 GSTIN (the tax is wrong: IGST), B2 IGST to a 07 GSTIN (CGST + SGST), B3 CGST + SGST to a 07 GSTIN
  with Tally's place of supply Uttar Pradesh (the place of supply is wrong: 07), C1 CGST + SGST, no GSTIN, Maharashtra and
  C2 IGST, no GSTIN, Delhi (FinCom cannot tell: a choice), M1 as B1 with an e-invoice (IRN: stays manual).
  - every row has a tick box (the IRN one disabled, with its reason), chips count each kind, Select all ticks the 5 that can
    be fixed, the bar counts them; Fix selected asks the one choice for C1 and C2 (one for all, C2 changed on its row, a
    state picked), then the preview (before -> after, totals unchanged) needs "I have checked"; Fix: every row has a status,
    the check runs again 6 -> 1 (M1), GSTR-1's rows carry the return's tax, "Tally still shows the old tax" is said, 5
    labelled examples (task gst_fix) go to the learning sender; Undo one, Undo all;
  - a fixed entry changed in Tally since: the fix is not used, the entry is listed again, said so;
  - learning: a party fixed before gets "Same fix as last time", ticked, on its next invoice; at 98% and with the owner's
    GST switch on (co.gstAutofix; the bank's co.mlAutofill does not count) FinCom applies it by itself, says so, and the
    example is not a person's; with it off, never; that fix undone: the entry is marked noAuto, the undo is an example;
  - each fix keeps the entry's alter id, place of supply and GSTIN; a filed month: Fix and Undo ask first (GSTLock.gate);
    a bulk place of supply over an earlier "Set place of supply": Undo puts the earlier one back;
  - a phone (iPhone 13): cards in place of the table, nothing wider than the screen.
SHOTS=<dir>: screenshots of each step (computer 1440x900 and iPhone 13 at 2x).
Runs on the React build: app/dist-test (cd app && npm run legacy && npm run build:test), or TDSDESK_SITE."""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BULKFIX_PORT") or 8337)
SHOTS = os.environ.get("SHOTS", "")
YM, REG = "202603", "07"
BAD = "Tax type that does not match the place of supply"
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# [no, tax (a copy of LFE/25-26/015: 50,000 at 18%, IGST; cs: its IGST booked as CGST + SGST), fields]; gstin "OWN" takes
# LFE/25-26/016's (a 07 GSTIN)
CASES = [
    ["B1-TAX", "cs", {"gstin": "09AAJFQ3158R1Z1", "pos": "", "party": "Marigold Caterers"}],
    ["B2-TAX", "igst", {"gstin": "OWN", "pos": "", "party": "Banyan Tent House"}],
    ["B3-POS", "cs", {"gstin": "OWN", "pos": "Uttar Pradesh", "party": "Lotus Light and Sound"}],
    ["C1-ASK", "cs", {"gstin": "", "pos": "Maharashtra", "party": "Walk-in Pune"}],
    ["C2-ASK", "igst", {"gstin": "", "pos": "Delhi", "party": "Walk-in Delhi"}],
    ["M1-IRN", "cs", {"gstin": "09AAJFQ3158R1Z1", "pos": "", "party": "Jasmine Events", "irn": "a1b2c3"}],
]
PLANT = """(cases) => {
  const b = S.books, src = n => b.vouchers.find(v => v.no === 'LFE/25-26/' + n && String(v.date).slice(0, 6) === '%s');
  const own = src('016').gstin, cl = src('016').ent.find(e => /CGST/i.test(e.l)).l, sl = src('016').ent.find(e => /SGST/i.test(e.l)).l;
  cases.forEach(([no, tax, f], i) => { const v = JSON.parse(JSON.stringify(src('015'))); Object.assign(v, {id: 'bf-case-' + no, no, alt: 100 + i, src: 'bridge'});
    if (tax === 'cs') v.ent = v.ent.filter(e => !/IGST/i.test(e.l)).concat([{l: cl, a: 4500, r: null}, {l: sl, a: 4500, r: null}]);
    Object.keys(f).forEach(k => { v[k] = f[k] === 'OWN' ? own : f[k]; }); b.vouchers.push(v); });
  b.vouchers = b.vouchers.slice(); window.__ml = []; window.mlRecord = (l) => { window.__ml.push(...l); }; render();
}""" % YM
ROWS = "(a) => Object.fromEntries(GSTR.outward(a[0], a[1]).filter(r => /^[BCM]\\d/.test(r.no)).map(r => [r.no, {i: r.igst, c: r.cgst, s: r.sgst, pos: r.posCode, from: r.posFrom, bad: r.posBad, fixed: r.taxFixed || '', stale: r.taxStale || ''}]))"
BADN = "(a) => { const c = GSTR.checks(a[0], a[1]).find(x => x.what === '%s'); return c ? c.n : 0; }" % BAD
OPEN = """(w) => { S.tab = 'books'; S.booksTab = 'gst'; render(); const g = Array.from(document.querySelectorAll('#app [data-fix-group]')).find(x => x.dataset.fixGroup === w);
  if (g && !g.querySelector('[data-bf]')) g.querySelector('[data-fix-toggle]').click(); return !!g; }"""

def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); pg.screenshot(path=os.path.join(SHOTS, name + ".png")); print("  shot " + name)

def to_list(pg):
    pg.evaluate("(a) => { S.tab = 'books'; S.booksTab = 'gst'; S.gstView = 'year'; S.gstReg = a[1]; S.gstYm = a[0]; render(); }", [YM, REG]); pg.wait_for_timeout(700)
    pg.click('#app [data-cell="GSTR-1|%s"]' % YM); pg.wait_for_timeout(700)
    pg.evaluate(OPEN, BAD); pg.wait_for_timeout(500)

def boot(pg):
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(1200)
    pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
    pg.evaluate(PLANT, CASES); pg.wait_for_timeout(300)

try:
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
        boot(pg)
        R = pg.evaluate(ROWS, [YM, REG]); n0 = pg.evaluate(BADN, [YM, REG])
        ok(n0 == 6 and all(R[k]["bad"] for k in R), "the 6 planted sales are flagged (%s) %s" % (n0, json.dumps(R)))
        to_list(pg)
        cls = pg.evaluate("() => Object.fromEntries(Array.from(document.querySelectorAll('#app [data-bf-row]')).map(r => [r.querySelector('.no').innerText, r.dataset.bfCls]))")
        ok(cls == {"B1-TAX": "tax", "B2-TAX": "tax", "B3-POS": "pos", "C1-ASK": "choice", "C2-ASK": "choice", "M1-IRN": "manual"}, "each row's kind: tax, tax, place of supply, choice, choice, manual (%s)" % cls)
        chips = pg.evaluate("() => Object.fromEntries(Array.from(document.querySelectorAll('#app [data-bf-chip]')).map(c => [c.dataset.bfChip, +c.querySelector('b').innerText]))")
        ok(chips == {"all": 6, "tax": 2, "pos": 1, "choice": 2, "manual": 1}, "chips count each kind (%s)" % chips)
        man = pg.evaluate("() => { const r = Array.from(document.querySelectorAll('#app [data-bf-row]')).find(r => r.dataset.bfCls === 'manual'); return {dis: r.querySelector('input').disabled, why: r.innerText}; }")
        ok(man["dis"] and "IRN" in man["why"], "the e-invoice row cannot be ticked and says why (%s)" % man["why"][:120])
        pg.click("#app [data-bf-chip=choice]"); pg.wait_for_timeout(200)
        ok(pg.locator("#app [data-bf-row]").count() == 2, "the chip 'Needs your choice' shows the 2")
        pg.click("#app [data-bf-chip=all]"); pg.wait_for_timeout(200)
        pg.fill("#app [data-bf-q]", "walk-in"); pg.wait_for_timeout(200)
        ok(pg.locator("#app [data-bf-row]").count() == 2, "search 'walk-in' finds the 2 walk-in sales")
        pg.fill("#app [data-bf-q]", ""); pg.wait_for_timeout(200)
        pg.check('#app [data-bf-tick="bf-case-B1-TAX"]'); pg.check('#app [data-bf-tick="bf-case-C1-ASK"]'); pg.wait_for_timeout(200)
        shot(pg, "desktop-1-list-selection")
        pg.check("#app [data-bf-all]"); pg.wait_for_timeout(200)
        bar = pg.evaluate("() => { const b = document.querySelector('#app [data-bf-bar]'); return {n: +b.dataset.bfN, t: b.querySelector('[data-bf-count]').innerText, pos: getComputedStyle(b).position}; }")
        ok(bar["n"] == 5 and "3 can be fixed automatically" in bar["t"] and "2 need your choice" in bar["t"] and bar["pos"] == "sticky", "Select all: 5 ticked (not the IRN one), the sticky bar counts them (%s)" % bar)
        pg.click("#app [data-bf-fix]"); pg.wait_for_timeout(600)
        ok(pg.locator("[data-bf-sheet=choice]").count() == 1, "Fix selected: the choice for the 2 first")
        pg.select_option('[data-bf-per="bf-case-C2-ASK"]', "pos"); pg.wait_for_timeout(200)
        ok(pg.locator("[data-bf-state]").count() == 1, "C2 (IGST) set to 'the place of supply is wrong': a state to pick")
        pg.select_option("[data-bf-state]", "29"); pg.wait_for_timeout(150)
        shot(pg, "desktop-3-human-choice")
        pg.click("[data-bf-apply]"); pg.wait_for_timeout(600)
        plan = pg.evaluate("() => ({rows: document.querySelectorAll('[data-bf-plan-row]').length, will: +document.querySelector('[data-bf-will]').innerText, go: document.querySelector('[data-bf-go]').disabled, text: document.querySelector('[data-bf-plan]').innerText})")
        ok(plan["rows"] == 5 and plan["will"] == 5 and plan["go"], "the preview: 5 before -> after, Fix stays off until 'I have checked' (%s)" % {k: plan[k] for k in ("rows", "will", "go")})
        ok("unchanged" in plan["text"] and "IGST" in plan["text"] and "Karnataka" in plan["text"], "before -> after shows the new head, the picked state, totals unchanged")
        ok(pg.locator("[data-bf-also]").count() == 1, "Also in Tally is offered (off) for the place-of-supply ones read from Tally")
        shot(pg, "desktop-2-preview-sheet")
        pg.check("[data-bf-seen]"); pg.click("[data-bf-go]"); pg.wait_for_timeout(900)
        res = pg.evaluate("() => { const r = document.querySelector('#app [data-bf-results]'); return r && {fixed: +r.dataset.bfFixed, st: Array.from(r.querySelectorAll('[data-bf-res]')).map(x => x.dataset.bfSt), none: +r.querySelector('[data-bf-noreason]').innerText, text: r.innerText}; }")
        ok(res and res["fixed"] == 5 and res["st"].count("fixed") == 5 and res["none"] == 0, "results: 5 Fixed, none without a status (%s)" % (res and {k: res[k] for k in ("fixed", "st", "none")}))
        ok(res and "6 → 1" in res["text"], "the check ran again: 6 -> 1")
        fx = pg.evaluate("() => S.books.gstPosFix")
        ok(fx["bf-case-B1-TAX"]["tax"]["to"] == "igst" and fx["bf-case-B2-TAX"]["tax"]["to"] == "cs" and fx["bf-case-C1-ASK"]["tax"]["to"] == "igst"
           and fx["bf-case-B3-POS"]["pos"] == "07" and fx["bf-case-B3-POS"]["over"] == "09" and fx["bf-case-C2-ASK"]["pos"] == "29" and fx["bf-case-C2-ASK"]["over"] == "07",
           "kept as FinCom's corrections (b.gstPosFix): tax igst / cs / igst, place of supply 07 over 09, 29 over 07")
        R = pg.evaluate(ROWS, [YM, REG])
        ok(R["B1-TAX"]["c"] == 0 and R["B1-TAX"]["i"] > 0 and R["B1-TAX"]["fixed"] == "igst" and not R["B1-TAX"]["bad"], "GSTR-1's row of B1: IGST, not flagged (%s)" % R["B1-TAX"])
        ok(R["C2-ASK"]["pos"] == "29" and not R["C2-ASK"]["bad"] and R["M1-IRN"]["bad"], "C2's place of supply 29; M1 (IRN) still flagged")
        ok(pg.evaluate(BADN, [YM, REG]) == 1, "the grid's count for the check: 1")
        tf = pg.evaluate("() => { const t = document.querySelector('#app [data-tax-fixed]'); return t ? {n: +t.dataset.taxFixed, text: t.innerText} : null; }")
        ok(tf and tf["n"] == 3 and "Tally still shows the old tax" in tf["text"], "Tax type fixed in FinCom (3): 'Tally still shows the old tax — fixed in FinCom's return'")
        ok(pg.locator('#app [data-pos-over="09"]').count() == 1, "the place of supply set over Tally's says Tally still says Uttar Pradesh")
        ml = pg.evaluate("() => window.__ml")
        ok(len(ml) == 5 and all(x["task"] == "gst_fix" and x["is_human"] and x["item_ref"].startswith("entry:bf-case-") for x in ml), "5 labelled examples, task gst_fix, people's (%s)" % [x["label"] for x in ml])
        ok(sorted(x["label"] for x in ml) == ["pos:07", "pos:29", "tax:cs", "tax:igst", "tax:igst"], "labels: what was done")
        shot(pg, "desktop-4-results")
        t1 = fx["bf-case-B1-TAX"]["tax"]
        ok(t1.get("alt") == 100 or t1.get("alt") == "100", "the fix keeps the entry's alter id (%s)" % t1.get("alt"))
        ok(t1.get("pos") == "" and t1.get("gstin") == "09AAJFQ3158R1Z1", "and its place of supply and party GSTIN at fix time (%s)" % {k: t1.get(k) for k in ("pos", "gstin")})
        # a filed month: Undo asks first (GSTLock.gate, as Set place of supply does); No leaves the fix
        GATE = """(yes) => { window.__asked = []; GSTLock.__why = GSTLock.__why || GSTLock.why; GSTLock.__ask = GSTLock.__ask || GSTLock.ask;
          GSTLock.why = () => 'GSTR-1 of Mar-2026 is filed'; GSTLock.ask = (reg, m, f, what) => { window.__asked.push(what); return Promise.resolve(yes); }; }"""
        UNGATE = "() => { GSTLock.why = GSTLock.__why; GSTLock.ask = GSTLock.__ask; }"
        pg.evaluate(GATE, False)
        pg.click('#app [data-bf-undo="bf-case-B1-TAX"]'); pg.wait_for_timeout(500)
        asked = pg.evaluate("() => window.__asked")
        ok(len(asked) == 1 and "undone" in asked[0] and "tax" in (pg.evaluate("() => S.books.gstPosFix['bf-case-B1-TAX'] || {}")) and pg.locator('#app [data-bf-res="bf-case-B1-TAX"][data-bf-st="fixed"]').count() == 1,
           "a filed month: Undo asks (%s); No: the fix stays, the row still Fixed" % asked)
        pg.evaluate(UNGATE)
        # undo one, then all
        pg.click('#app [data-bf-undo="bf-case-B1-TAX"]'); pg.wait_for_timeout(500)
        ok("tax" not in (pg.evaluate("() => S.books.gstPosFix['bf-case-B1-TAX'] || {}")) and pg.evaluate(BADN, [YM, REG]) == 2, "Undo B1: its fix gone, the check counts 2")
        u = pg.evaluate("() => window.__ml.filter(x => x.event === 'undo')")
        ok(len(u) == 1 and u[0]["undoes"] == next(x["eid"] for x in ml if x["item_ref"] == "entry:bf-case-B1-TAX"), "the undo is an example naming the one it takes back")
        pg.click("#app [data-bf-undo-all]"); pg.wait_for_timeout(500)
        ok(pg.evaluate(BADN, [YM, REG]) == 6 and not pg.evaluate("() => Object.keys(S.books.gstPosFix || {}).filter(k => k.startsWith('bf-case-')).length"), "Undo all: every fix gone, 6 again")
        # a filed month: Fix asks first; No writes nothing
        pg.evaluate("() => { S.gstBulk = null; render(); }"); pg.wait_for_timeout(300)
        pg.evaluate(GATE, False)
        pg.check('#app [data-bf-tick="bf-case-B1-TAX"]'); pg.click("#app [data-bf-fix]"); pg.wait_for_timeout(500)
        pg.check("[data-bf-seen]"); pg.click("[data-bf-go]"); pg.wait_for_timeout(500)
        asked = pg.evaluate("() => window.__asked")
        ok(len(asked) == 1 and "tax type" in asked[0] and not pg.evaluate("() => (S.books.gstPosFix || {})['bf-case-B1-TAX']"), "a filed month: Fix asks (%s); No: nothing written" % asked)
        pg.evaluate(UNGATE); pg.evaluate("() => { S.gstBulk = null; render(); }"); pg.wait_for_timeout(300)
        # a bulk fix of the place of supply over an earlier "Set place of supply": its Undo puts the earlier one back
        pg.evaluate("() => { S.books.gstPosFix = Object.assign({}, S.books.gstPosFix, {'bf-case-B3-POS': {pos: '27', by: 'x@y.z', at: 't0'}}); render(); }"); pg.wait_for_timeout(300)
        pg.evaluate("() => { const g = document.querySelector('#app [data-fix-group=\"%s\"] [data-fix-toggle]'); g.click(); g.click(); }" % BAD); pg.wait_for_timeout(500)
        pg.check('#app [data-bf-tick="bf-case-B3-POS"]'); pg.click("#app [data-bf-fix]"); pg.wait_for_timeout(500)
        pg.check("[data-bf-seen]"); pg.click("[data-bf-go]"); pg.wait_for_timeout(600)
        f3 = pg.evaluate("() => S.books.gstPosFix['bf-case-B3-POS']")
        ok(f3 and f3.get("pos") == "07" and f3.get("over") == "09" and (f3.get("prev") or {}).get("pos") == "27", "bulk place of supply 07 over the earlier 27 (kept as prev) (%s)" % f3)
        pg.click('#app [data-bf-undo="bf-case-B3-POS"]'); pg.wait_for_timeout(500)
        f3 = pg.evaluate("() => S.books.gstPosFix['bf-case-B3-POS']")
        ok(f3 == {"pos": "27", "by": "x@y.z", "at": "t0"}, "Undo: the earlier place of supply 27 back as it was, not deleted (%s)" % f3)
        pg.evaluate("() => { delete S.books.gstPosFix['bf-case-B3-POS']; S.books.gstPosFix = Object.assign({}, S.books.gstPosFix); S.gstBulk = null; render(); }"); pg.wait_for_timeout(300)
        # changed in Tally since: the fix is not used
        pg.evaluate("() => { S.gstBulk = null; S.books.gstPosFix = Object.assign({}, S.books.gstPosFix, {'bf-case-B1-TAX': {tax: {to: 'igst', was: [0, 1, 1]}}}); render(); }"); pg.wait_for_timeout(400)
        R = pg.evaluate(ROWS, [YM, REG])
        ok(R["B1-TAX"]["stale"] == "igst" and R["B1-TAX"]["bad"] and pg.locator("#app [data-tax-stale]").count() == 1, "a fix whose entry changed in Tally since is not used, the entry is listed again and it is said (%s)" % R["B1-TAX"])
        # learning: Walk-in Pune fixed before (tax) -> its next invoice comes ticked, "Same fix as last time"
        pg.evaluate("""() => { const b = S.books; b.gstPosFix = {'bf-case-C1-ASK': {tax: {to: 'igst', was: [0, 1, 1]}}};
          const v = JSON.parse(JSON.stringify(b.vouchers.find(x => x.id === 'bf-case-C1-ASK'))); Object.assign(v, {id: 'bf-case-C1b', no: 'C1b-NEXT', alt: 200}); b.vouchers = b.vouchers.concat([v]); render(); }""")
        pg.wait_for_timeout(300); pg.evaluate("() => { const g = document.querySelector('#app [data-fix-group=\"%s\"] [data-fix-toggle]'); g.click(); g.click(); }" % BAD); pg.wait_for_timeout(500)
        same = pg.evaluate("() => { const r = document.querySelector('#app [data-bf-row=\"bf-case-C1b\"]'); return r && {same: !!r.querySelector('[data-bf-same]'), on: r.querySelector('input').checked}; }")
        ok(same and same["same"] and same["on"], "the party's next invoice: 'Same fix as last time', ticked (%s)" % same)
        # 98% and the owner's switch: FinCom by itself
        AUTO = """(on) => { const b = S.books, fx = {}, vs = [];
          for (let i = 0; i < 48; i++) { vs.push({id: 'bf-old-' + i, date: '20250410', type: 'Journal', party: 'Walk-in Pune', ent: []}); fx['bf-old-' + i] = {tax: {to: 'igst', was: [0, 1, 1]}}; }
          const v = JSON.parse(JSON.stringify(b.vouchers.find(x => x.id === 'bf-case-C1-ASK'))); Object.assign(v, {id: 'bf-case-C1-' + (on ? 'on' : 'off'), no: 'C1-' + (on ? 'ON' : 'OFF'), alt: 300});
          b.vouchers = b.vouchers.filter(x => !/^bf-old-|^bf-case-C1b/.test(x.id)).concat(vs, [v]); b.gstPosFix = fx; CO().gstAutofix = on; CO().mlAutofill = true; window.__ml = []; S.gstBulk = null; render(); return v.id; }"""
        vid = pg.evaluate(AUTO, False); pg.wait_for_timeout(300); pg.evaluate("() => { const g = document.querySelector('#app [data-fix-group=\"%s\"] [data-fix-toggle]'); g.click(); g.click(); }" % BAD); pg.wait_for_timeout(600)
        ok(not (pg.evaluate("(id) => (S.books.gstPosFix[id] || {}).tax", vid)), "98% sure, the bank's switch on but the GST switch off: offered, never applied by itself")
        vid = pg.evaluate(AUTO, True); pg.wait_for_timeout(300); pg.evaluate("() => { const g = document.querySelector('#app [data-fix-group=\"%s\"] [data-fix-toggle]'); g.click(); g.click(); }" % BAD); pg.wait_for_timeout(800)
        t = pg.evaluate("(id) => (S.books.gstPosFix[id] || {}).tax || null", vid)
        ml = pg.evaluate("() => window.__ml")
        ok(t and t["to"] == "igst" and t.get("auto") and any(x["item_ref"] == "entry:" + vid and x["is_human"] is False for x in ml), "98%% and the switch on: FinCom applies it by itself, marked, its example not a person's (%s)" % (t,))
        ok("fixed by FinCom from what you did before" in pg.evaluate("() => (document.querySelector('#app [data-bf-results]') || {}).innerText || ''"), "and says so, with Undo")
        aeid = t["eid"]
        pg.click('#app [data-bf-undo="%s"]' % vid); pg.wait_for_timeout(500)
        fv = pg.evaluate("(id) => S.books.gstPosFix[id] || null", vid)
        u = pg.evaluate("() => window.__ml.filter(x => x.event === 'undo')")
        ok(fv == {"noAuto": True}, "an automatic fix undone: the fix gone, the entry marked never to be fixed by itself again (%s)" % fv)
        ok(len(u) == 1 and u[0]["undoes"] == aeid and u[0]["is_human"], "and the undo is recorded as an example naming FinCom's fix (%s)" % u)
        pg.evaluate("() => { S.gstBulk = null; render(); }"); pg.wait_for_timeout(200)
        pg.evaluate("() => { const g = document.querySelector('#app [data-fix-group=\"%s\"] [data-fix-toggle]'); g.click(); g.click(); }" % BAD); pg.wait_for_timeout(600)
        ok(not pg.evaluate("(id) => (S.books.gstPosFix[id] || {}).tax", vid), "the list opened again: not fixed by itself again")
        pg.evaluate("() => { CO().gstAutofix = false; CO().mlAutofill = false; }")
        # prevention: FinCom's own new sale for the party uses the learnt place of supply (98%, the switch)
        pv = pg.evaluate("""() => { const b = S.books, fx = {}; for (let i = 0; i < 48; i++) fx['bf-old-' + i] = {pos: '27', over: '07'}; b.gstPosFix = fx;
          const co = CO(); co.gstAutofix = true; const on = window.gstLearntPos('Walk-in Pune', co); co.gstAutofix = false; co.mlAutofill = true; const ml = window.gstLearntPos('Walk-in Pune', co); co.mlAutofill = false; return [on, ml]; }""")
        ok(pv == ["27", ""], "FinCom's new sales for the party: the learnt place of supply 27, only with the GST switch on (not the bank's) (%s)" % pv)
        br.close()

        # ---- a phone
        br = p.chromium.launch(); dev = dict(p.devices["iPhone 13"]); dev["device_scale_factor"] = 2
        ctx = br.new_context(**dev); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        boot(pg); to_list(pg)
        ph = pg.evaluate("() => ({cards: document.querySelectorAll('#app [data-bf-card]').length, table: getComputedStyle(document.querySelector('#app .bf-t')).display, sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth})")
        ok(ph["cards"] == 6 and ph["table"] == "none" and ph["sw"] <= ph["vw"] + 1, "a phone: 6 cards, no table, nothing wider than the screen (%s)" % ph)
        pg.click('#app [data-bf-card="bf-case-B1-TAX"] input'); pg.click('#app [data-bf-card="bf-case-B2-TAX"] input'); pg.wait_for_timeout(200)
        pg.evaluate("() => document.querySelector('#app [data-bf-bar]').scrollIntoView({block: 'start'})"); pg.wait_for_timeout(300)
        shot(pg, "phone-1-list")
        pg.click("#app [data-bf-fix]"); pg.wait_for_timeout(700)
        ok(pg.locator("[data-bf-sheet=preview]").count() == 1, "a phone: Fix selected opens the preview")
        pg.check("[data-bf-seen]"); pg.wait_for_timeout(150)
        shot(pg, "phone-2-preview")
        pg.click("[data-bf-go]"); pg.wait_for_timeout(700)
        pg.evaluate("() => document.querySelector('#app [data-bf-results]').scrollIntoView({block: 'start'})"); pg.wait_for_timeout(300)
        shot(pg, "phone-3-results")
        ok(pg.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"), "a phone: the results fit the screen")
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
