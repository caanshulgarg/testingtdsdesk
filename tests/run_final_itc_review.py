"""python3 run_final_itc_review.py - the review of 2ba5ac184 (Purchase › Final ITC Excel and the 2B reconciliation), each
finding on the made-up books of itc_books.py (registration 09, April and May 2026; worked out by hand: April 4(A)(5) 8,280,
4(B)(1) 360 (Kappa K/1, 17(5) in Tally), 4(C) 7,920). The owner's rules: Ineligible keeps the credit in 4(A) and reverses
it in 4(B)(1); a blank Decision is FinCom's proposal; filed or locked months are never changed; plain words; every row
refused says why in the preview.
  1. a credit note (Sigma CN/1, -180): Ineligible and Reverse refused with the reason, in the file and on the screen;
     table 4 unmoved; Defer with a month moves its reduction to that month
  2. 2B says "not available" (B/7 itcavl N): Claim now refused (file and screen), 4(D)(2) and 4(A)(5) unmoved
  3. a stale file (B/7 left April's 2B; D/9's 2B amended to match): refused "2B has changed since this file was downloaded
     — download again", never "amounts changed in the file"; Take now on a pair whose match is gone: FinCom's proposal,
     listed to check before and after Redo; the Redo baseline is kept with the client's books (a reload keeps it)
  4. one supplier, one invoice number, two bills (E/1 on 18 and 25 April): each its own line and decision; an old file's
     key read only where its date says which bill
  5. Defer with no month: refused "pick the month to defer to"
  6. Defer to June of a bill only in the books (E/1) or a line only in 2B (O/5): pending, not claimed in June, and said so
  7. the About sheet's month, registration and client needed; another GSTIN refused (plan itself, not only the screen)
  8. Ineligible from Reverse: 4(A) 8,280 and 4(B)(1) +3,600; Claim now on K/1 (17(5) in Tally): allowed with the warning
  9. a refused row's remark not applied; the same line twice: exact copies fine, different ones all refused; a month with
     another Decision refused; Apply checks the filed months again; the bill-by-bill sheet: K/1's credit blocked, a
     document rejected in IMS listed; Reverse on a filed month's old decision on a note: the filed month as it was
 10. the Purchase register with 5,000 more bills draws in under 500 ms (rows drawn as scrolled)
The second review of 07b49152e:
 11. a decision kept with a 10-May E/1 (May filed) is still read once its 18-Apr twin is deleted (the key changes)
 12. a 10-May E/1 booked after the 18-Apr one was decided (April filed) does not inherit that decision
 13. the backstop: a filed month's line reading another decision since its filing reads the one it was filed with (listed
     to check: a change goes in the next return); a decision that leaves the filed month as it was stands
 14. K/1 (17(5) in Tally): Reverse and Defer refused, in the file and on the screen
 15. FinCom changed after the download: said, kept; a stale untouched row: "not changed", not refused; the first format
     is not read
 16. Ineligible on a line 2B says is not available: the reason shown"""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import itc_books as IB
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STAB_PORT") or os.environ.get("FIR_PORT") or 8398)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()

# helpers in the page: the Final ITC Excel made, edited with ExcelJS as a person would, read and planned
LIB = """() => {
  const reg = '09', M = '202604', b = () => S.books;
  const tt = (o) => Math.round(['igst','cgst','sgst','cess'].reduce((a,k)=>a+(+((o||{})[k])||0),0)*100)/100;
  const T4 = (m) => Object.fromEntries(ITCF.table4(reg, m || M).lines.map(([k,v]) => [k, tt(v)]));
  const dirty = () => { const x = b(); x.mapV = (x.mapV||0)+1; x.reco = null; GSTR._carry = null; GST2B._memo = null; };
  const line = (no, m) => ITCF.month(reg, m || M).rows.find(r => (r.no || r.bookNo) === no);
  async function edit(buf, edits, mut) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const ws = wb.getWorksheet('Final ITC');
    ws.eachRow((r, i) => { if (i < 2) return; const no = r.getCell(4).value, d = r.getCell(5).value, e = edits[no + '@' + d] || edits[no];
      if (e) { if (e.dec != null) r.getCell(16).value = e.dec; if (e.defer != null) r.getCell(17).value = e.defer; if (e.rem != null) r.getCell(18).value = e.rem; } });
    if (mut) mut(wb); return wb.xlsx.writeBuffer();
  }
  const sum = (p) => ({ stop: p.stop || '', n: p.n, refused: p.refused.map(r => r.why), warns: p.warns || [], amt: p.amtFlags.map(f => f.fields), notes: p.pv.notes.map(c => [c.r.no || c.r.bookNo, c.note]),
    changes: p.pv.changes.map(c => [c.r.no||c.r.bookNo, c.r.date, c.to.code, c.to.ym]), eligs: p.pv.eligs.map(c=>[c.r.no||c.r.bookNo,c.to]),
    delta: Object.fromEntries(Object.keys(p.before).filter(k => tt(p.before[k]) !== tt(p.after[k])).map(k => [k, [tt(p.before[k]), tt(p.after[k])]])) });
  async function rt(edits, mut, buf) { const X = window.FinalItcXl; buf = buf || (await X.make(reg, M)).buffer; const p = X.plan(reg, M, await X.read(await edit(buf, edits, mut))); return { p, s: sum(p) }; }
  window.__R = { reg, M, T4, dirty, line, edit, sum, rt, tt };
}"""
def E(pg, js, arg=None): return pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1440, "height": 950})
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    IB.setup(pg, PORT)
    IB.open_part(pg, "r3b", "202604")
    pg.evaluate("() => { S.tab = 'books'; S.booksTab = 'purch-itc'; render(); }"); pg.wait_for_timeout(2500)
    pg.evaluate("() => loadScriptOnce('exceljs.min.js')")
    fx = [f for f in os.listdir(os.path.join(SITE, "assets")) if f.startswith("finalExcel-")][0]
    pg.evaluate("(f) => import('./assets/' + f)", fx)
    pg.evaluate(LIB)
    base = E(pg, "() => __R.T4()")
    ok(base["4A5"] == 8280 and base["4B1"] == 360 and base["4C"] == 7920, "April as worked out by hand: 4(A)(5) 8,280, 4(B)(1) 360, 4(C) 7,920 (%s)" % base)

    print("1. a credit note")
    s = E(pg, "async () => (await __R.rt({'CN/1': {dec: 'Ineligible'}})).s")
    ok(s["n"] == 0 and len(s["refused"]) == 1 and "credit note always reduces" in s["refused"][0] and not s["delta"], "Ineligible on CN/1 refused, with the reason (%s)" % s["refused"])
    s = E(pg, "async () => (await __R.rt({'CN/1': {dec: 'Reverse'}})).s")
    ok(s["n"] == 0 and len(s["refused"]) == 1 and "credit note" in s["refused"][0] and not s["delta"], "Reverse on CN/1 refused; 4(A)(5) unmoved (%s)" % s["delta"])
    x = E(pg, "() => { const r = __R.line('CN/1'), a = ITCF.decide('09', [r], 'reverse', '', '202604'), e = ITCF.setElig('09', __R.line('CN/1'), 'ineligible'); return {why: a.why, refused: a.refused.length, el: e, t4: __R.T4()}; }")
    ok(x["refused"] == 1 and "credit note" in (x["why"] or "") and x["el"] is False and x["t4"] == base, "on the screen too: Reverse and Ineligible on the note refused, with the reason (%s)" % x["why"])
    s = E(pg, "async () => (await __R.rt({'CN/1': {dec: 'Defer', defer: GSTR.label('202605')}})).s")
    ok(s["n"] == 1 and s["delta"].get("4A5") == [8280, 8460], "Defer the note to May: April + 180 (its reduction in May) (%s)" % s["delta"])

    print("2. 2B says not available")
    E(pg, "() => { S.books.twoBs['%s|042026'].rows.find(r => r.no === 'B/7').itcavl = 'N'; __R.dirty(); }" % IB.CMP)
    b2 = E(pg, "() => __R.T4()")
    s = E(pg, "async () => (await __R.rt({'B/7': {dec: 'Claim now'}})).s")
    ok(s["n"] == 0 and len(s["refused"]) == 1 and "not available" in s["refused"][0] and not s["delta"], "Claim now on B/7 (itcavl N) refused; 4(A)(5) %s and 4(D)(2) %s unmoved (%s)" % (b2["4A5"], b2["4D2"], s["refused"]))
    x = E(pg, "() => { const a = ITCF.decide('09', [__R.line('B/7')], 'now', '', '202604'); return {why: a.why, n: a.refused.length, allow: __R.line('B/7').allow, t4: __R.T4()}; }")
    ok(x["n"] == 1 and "not available" in (x["why"] or "") and "now" not in x["allow"] and x["t4"] == b2, "on the screen: Take now not offered, refused with the reason (%s)" % x["allow"])
    E(pg, "() => { S.books.twoBs['%s|042026'].rows.find(r => r.no === 'B/7').itcavl = 'Y'; S.books.itcDec = {}; __R.dirty(); }" % IB.CMP)

    print("3. a stale file; a pair whose match is gone")
    s = E(pg, """async () => { const X = FinalItcXl, m = await X.make(__R.reg, __R.M), t = S.books.twoBs['%s|042026'], keep = JSON.stringify(t.rows);
      t.rows = t.rows.filter(r => r.no !== 'B/7'); __R.dirty();
      const a = (await __R.rt({'B/7': {dec: 'Claim now'}}, null, m.buffer)).s;
      t.rows = JSON.parse(keep); t.rows.find(r => r.no === 'D/9').cgst = 2700; t.rows.find(r => r.no === 'D/9').sgst = 2700; __R.dirty();
      const c = (await __R.rt({'D/9': {dec: 'Claim now'}}, null, m.buffer)).s;
      t.rows = JSON.parse(keep); __R.dirty(); return {a, c}; }""" % IB.CMP)
    ok(s["a"]["n"] == 0 and s["a"]["refused"] == ["row 3 (Beta Traders B/7): 2B has changed since this file was downloaded — download again"], "B/7 left 2B after the download: refused, download again (%s)" % s["a"]["refused"])
    ok(s["c"]["n"] == 0 and any("2B has changed since this file was downloaded — download again" in w for w in s["c"]["refused"]) and not s["c"]["amt"], "D/9's 2B amended after the download: refused the same way, not as amounts changed in the file (%s)" % s["c"])
    x = E(pg, """async () => { const reg = '09', M = '202604', t = S.books.twoBs['%s|042026'], keep = JSON.stringify(t.rows);
      ITCF.decide(reg, [__R.line('B/7')], 'now', '', M); const t0 = __R.T4()['4C'];
      S.purchRedo = null; S.tab = 'books'; S.booksTab = 'purch-reco'; render(); await new Promise(r => setTimeout(r, 1200));
      const noted = Object.keys((S.books.reco2b.fp || {})['09|202604'] || {});
      t.rows = t.rows.filter(r => r.no !== 'B/7'); __R.dirty(); render(); await new Promise(r => setTimeout(r, 600));
      const r = __R.line('B/7'), live = (document.querySelector('[data-purch-check]') || {}).textContent || '';
      document.querySelector('[data-purch-redo]').click();
      for (let i = 0; i < 50 && (!S.purchRedo || S.purchRedoBusy); i++) await new Promise(q => setTimeout(q, 100));
      const out = {t0, t1: __R.T4()['4C'], kind: r.kind, code: r.show.code, C: r.e.C, noted, live, redo: S.purchRedo && S.purchRedo.flags.map(f => f.no + ': ' + f.why)};
      t.rows = JSON.parse(keep); S.books.itcDec = {}; __R.dirty(); await saveBooks(); return out; }""" % IB.CMP)
    ok(x["t0"] == 7920 and x["t1"] == 4320 and x["kind"] == "books" and not x["C"], "Take now kept on B/7, its match gone: not claimed any more (4(C) %s → %s), FinCom's proposal (%s)" % (x["t0"], x["t1"], x["code"]))
    ok("B|09AABCB2222B1Z2|B7|1" in x["noted"], "the decided line noted with the client's books when the tab is drawn (reco2b.fp: %s)" % x["noted"])
    ok("B/7" in x["live"] and "match is gone" in x["live"], "listed to check before any Redo (%s)" % x["live"][:120])
    ok(x["redo"] and any(f.startswith("B/7: its 2B match is gone") for f in x["redo"]), "and under Redo, to check (%s)" % x["redo"])
    # the baseline survives a reload: kept with the books (saved), read back
    pg.wait_for_timeout(800)
    pg.reload(); pg.wait_for_timeout(2500)
    IB.open_part(pg, "r3b", "202604")
    kept = E(pg, "() => Object.keys(((S.books.reco2b || {}).fp || {})['09|202604'] || {})")
    ok("B|09AABCB2222B1Z2|B7|1" in kept, "after a reload the Redo baseline is still there (%s)" % kept)
    pg.evaluate("() => loadScriptOnce('exceljs.min.js')"); pg.evaluate("(f) => import('./assets/' + f)", fx); pg.evaluate(LIB)
    E(pg, "() => { S.books.itcDec = {}; S.books.reco2b.fp = {}; __R.dirty(); }")

    print("4. one supplier, one number, two bills")
    x = E(pg, """async () => { const b = S.books, keepV = b.vouchers, e2 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'e1'))); e2.id = 'e2'; e2.date = '20260425'; e2.voucher = 'PUR-99';
      b.vouchers = b.vouchers.concat([e2]); __R.dirty();
      const lines = ITCF.month('09', '202604').rows.filter(r => r.bookNo === 'E/1').map(r => [r.key, r.oldKey, r.date]);
      const m = await FinalItcXl.make('09', '202604');
      const a = await __R.rt({'E/1@25-04-2026': {dec: 'Claim now'}}, null, m.buffer);
      FinalItcXl.apply('09', '202604', a.p);
      const after = ITCF.month('09', '202604').rows.filter(r => r.bookNo === 'E/1').map(r => [r.date, r.show.code]);
      // an old file: its Key the one they shared, the date says which
      const old = async (d) => (await __R.rt({}, (wb) => { const ws = wb.getWorksheet('Final ITC'); ws.eachRow((r, i) => { if (i > 1 && r.getCell(4).value === 'E/1') { r.getCell(1).value = 'B|09AABCE6666F1Z7|E1|1'; if (r.getCell(5).value === '18-04-2026') { r.getCell(16).value = 'Reverse'; if (d) r.getCell(5).value = '19-04-2026'; } } }); }, m.buffer)).s;
      const o1 = await old(false), o2 = await old(true);
      b.vouchers = keepV; b.itcDec = {}; __R.dirty(); return {lines, s: a.s, after, o1, o2}; }""")
    ok(len(x["lines"]) == 2 and x["lines"][0][0] != x["lines"][1][0] and all(l[1] == "B|09AABCE6666F1Z7|E1|1" for l in x["lines"]), "two lines, each its key with its date (%s)" % x["lines"])
    ok(x["s"]["n"] == 1 and not x["s"]["refused"] and x["s"]["changes"] == [["E/1", "20260425", "booksnow", ""]], "Claim now on the 25 April bill alone; the other row untouched, not refused (%s)" % x["s"])
    ok(sorted(x["after"]) == [["20260418", "follow"], ["20260425", "booksnow"]], "applied to that bill only (%s)" % x["after"])
    ok(x["o1"]["n"] == 1 and x["o1"]["changes"] == [["E/1", "20260418", "reverse", ""]], "an old file's shared key: read where the date says which bill; the row untouched in the file changes nothing (%s)" % x["o1"]["changes"])
    ok(x["o2"]["n"] == 0 and any("shared by two bills" in w and "date does not say which" in w for w in x["o2"]["refused"]), "and refused, with the reason, where it does not (%s)" % x["o2"]["refused"])

    print("5. Defer with no month")
    s = E(pg, "async () => (await __R.rt({'B/7': {dec: 'Defer'}})).s")
    ok(s["n"] == 0 and s["refused"] == ["row 3 (BETA TRADERS B/7): pick the month to defer to"], "refused: pick the month to defer to (%s)" % s["refused"])

    print("6. Defer to a month: the 2B check there")
    x = E(pg, """async () => { const a = await __R.rt({'E/1': {dec: 'Defer', defer: GSTR.label('202606')}, 'O/5': {dec: 'Defer', defer: GSTR.label('202606')}});
      FinalItcXl.apply('09', '202604', a.p); const j = __R.T4('202606'), e = __R.line('E/1', '202606'), o = __R.line('O/5', '202606');
      const out = {s: a.s, jun: j['4A5'], e: e && [e.e.C, e.e.hold, e.open], o: o && [o.e.C, o.e.hold, o.open]}; S.books.itcDec = {}; __R.dirty(); return out; }""")
    ok(x["jun"] == 0 and x["e"] and not x["e"][0] and "not in 2B" in (x["e"][1] or "") and x["o"] and not x["o"][0] and "not in the books" in (x["o"][1] or ""), "E/1 (books only) and O/5 (2B only) deferred to June: not claimed in June, pending (%s, %s)" % (x["e"], x["o"]))
    ok(len(x["s"]["warns"]) == 2 and all("pending until it is in 2B and the books" in w for w in x["s"]["warns"]), "the preview says so (%s)" % x["s"]["warns"])

    print("7. the About sheet")
    x = E(pg, """async () => { const out = {};
      const blank = (k) => (wb) => { wb.getWorksheet('About').eachRow((r) => { if (r.getCell(1).value === k) r.getCell(2).value = ''; }); };
      const setv = (k, v) => (wb) => { wb.getWorksheet('About').eachRow((r) => { if (r.getCell(1).value === k) r.getCell(2).value = v; }); };
      for (const k of ['Month code', 'Registration', 'Client id']) out[k] = (await __R.rt({'E/1': {dec: 'Claim now'}}, blank(k))).s;
      out.gstin = (await __R.rt({'E/1': {dec: 'Claim now'}}, setv('GSTIN', '09AAACZ9999A1Z5'))).s;
      out.month = (await __R.rt({'E/1': {dec: 'Claim now'}}, setv('Month code', '202605'))).s;
      out.client = (await __R.rt({'E/1': {dec: 'Claim now'}}, setv('Client id', 'someoneelse'))).s;
      return out; }""")
    ok(all(x[k]["n"] == 0 and "has no" in x[k]["stop"] for k in ("Month code", "Registration", "Client id")), "a blank month, registration or client: refused by plan() (%s)" % x["Month code"]["stop"])
    ok(x["gstin"]["n"] == 0 and "GSTIN 09AAACZ9999A1Z5" in x["gstin"]["stop"], "another GSTIN refused (%s)" % x["gstin"]["stop"])
    ok(x["month"]["n"] == 0 and x["month"]["stop"] and x["client"]["n"] == 0 and "another client" in x["client"]["stop"], "another month, another client refused")

    print("8. Ineligible; Claim now on 17(5)")
    x = E(pg, """async () => { ITCF.decide('09', [__R.line('B/7')], 'reverse', '', '202604'); const a = await __R.rt({'B/7': {dec: 'Ineligible'}}); S.books.itcDec = {}; __R.dirty();
      const c = await __R.rt({'B/7': {dec: 'Ineligible'}}); const k = await __R.rt({'K/1': {dec: 'Claim now'}}); return {a: a.s, c: c.s, k: k.s}; }""")
    ok(x["a"]["delta"] == {"4A5": [4680, 8280], "4A": [4680, 8280], "4B1": [360, 3960]}, "Ineligible on B/7 set to Reverse: 4(A) back to 8,280, 4(B)(1) + 3,600 (%s)" % x["a"]["delta"])
    ok(x["c"]["delta"] == {"4B1": [360, 3960], "4C": [7920, 4320]}, "and from FinCom's proposal: the same table 4 after (%s)" % x["c"]["delta"])
    ok(x["k"]["n"] == 1 and len(x["k"]["warns"]) == 1 and x["k"]["warns"][0].endswith("(KAPPA CATERERS K/1): Tally marks this as blocked credit (17(5)) — claiming it anyway"), "Claim now on K/1: allowed, with the warning (%s)" % x["k"]["warns"])

    print("9. the rest")
    x = E(pg, """async () => { const out = {};
      out.rem = (await __R.rt({'E/1': {dec: 'Maybe', rem: 'not to keep'}, 'B/7': {rem: 'keep this'}})).s;
      const copy = (dec) => (wb) => { const ws = wb.getWorksheet('Final ITC'); let src; ws.eachRow((r) => { if (r.getCell(4).value === 'E/1') src = r; }); const v = src.values.slice(1); v[15] = dec; ws.addRow(v); };
      out.same = (await __R.rt({'E/1': {dec: 'Claim now'}}, copy('Claim now'))).s;
      out.diff = (await __R.rt({'E/1': {dec: 'Claim now'}}, copy('Reverse'))).s;
      out.mon = (await __R.rt({'E/1': {dec: 'Claim now', defer: GSTR.label('202606')}})).s;
      // Apply: April filed since the preview: nothing kept
      const p = (await __R.rt({'E/1': {dec: 'Claim now'}})).p;
      S.books.portalFiled = Object.assign({}, S.books.portalFiled || {}, {'09|r3b|202604': {arn: 'AA0904260000001', dof: '20-05-2026'}}); __R.dirty();
      out.apply = FinalItcXl.apply('09', '202604', p); out.applyT4 = __R.T4(); out.code = __R.line('E/1').show.code;
      // a filed month keeps an old decision as it was: Reverse on CN/1 kept from before April was filed (+180)
      delete S.books.portalFiled['09|r3b|202604']; __R.dirty(); __R.T4(); Object.keys(S.books.reco2b || {}).filter(z => z.startsWith('t4|')).forEach(z => delete S.books.reco2b[z]);   // the mark off; a month first marked filed after the decision
      S.books.itcDec = {'09|P|09AABCS7777G1Z8|CN1|-1': {d: 'reverse', ym: '', at: '2026-05-01T00:00:00Z', by: 'x'}}; __R.dirty();
      S.books.portalFiled['09|r3b|202604'] = {arn: 'AA0904260000001', dof: '20-05-2026'}; __R.dirty();
      out.filedCn = __R.T4()['4A5'];
      delete S.books.portalFiled['09|r3b|202604']; S.books.reco2b.itcSnap = {}; __R.dirty(); out.openCn = __R.T4()['4A5'];
      S.books.itcDec = {}; Object.keys(S.books.reco2b || {}).filter(z => z.startsWith('t4|')).forEach(z => delete S.books.reco2b[z]); __R.dirty(); return out; }""")
    ok(x["rem"]["notes"] == [["B/7", "keep this"]] and len(x["rem"]["refused"]) == 1, "a refused row's remark is not applied; a kept row's is (%s)" % x["rem"]["notes"])
    ok(x["same"]["n"] == 1 and not x["same"]["refused"], "the same line twice, the same decision: fine (%s)" % x["same"]["refused"])
    ok(x["diff"]["n"] == 0 and len(x["diff"]["refused"]) == 2 and all("with different decisions" in w for w in x["diff"]["refused"]), "different decisions: every copy refused (%s)" % x["diff"]["refused"])
    ok(x["mon"]["n"] == 0 and "the Decision is not Defer" in " ".join(x["mon"]["refused"]), "a month with Claim now: refused (%s)" % x["mon"]["refused"])
    ok(x["apply"]["n"] == 0 and "filed" in (x["apply"].get("stop") or "") and x["applyT4"] == base and x["code"] == "follow", "Apply after April was filed: nothing kept, the words why (%s)" % x["apply"])
    ok(x["filedCn"] == 8460 and x["openCn"] == 8280, "an old Reverse on the note: kept as it was in filed April (%s), FinCom's rule once April is open again (%s)" % (x["filedCn"], x["openCn"]))
    x = E(pg, """async () => { await ensureXlsx(); const R = window.GSTReco, sc = GST2B.scope('09', ['202604']);
      const rows = R.recoRows(sc, ['202604'], GST2B.state(), 1), k = rows.find(r => r.books && r.books.no === 'K/1');
      return {k: k && [k.itcBooks, k.books.blk], st: Object.keys(R.STATUS)}; }""")
    ok(x["k"] == [0, 360] and "rejected" in x["st"] and "noyear" in x["st"], "bill by bill: K/1's 360 blocked (17(5)), not ITC; rejected in IMS and 2B not brought in labelled (%s)" % x)


    # ---------------- the second review of 07b49152e
    FILED = """const filed = (m, on) => { S.books.portalFiled = Object.assign({}, S.books.portalFiled || {}); if (on) S.books.portalFiled['09|r3b|' + m] = {arn: 'AA09' + m + '01', dof: '20-05-2026'}; else delete S.books.portalFiled['09|r3b|' + m]; __R.dirty(); };"""
    print("11. a decision kept when a line's key changes (a twin of the same number deleted)")
    x = E(pg, """async () => { %s const b = S.books, keepV = b.vouchers;
      const e2 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'e1'))); e2.id = 'e2'; e2.date = '20260510'; b.vouchers = b.vouchers.concat([e2]); __R.dirty();
      const l2 = ITCF.rows('09').find(r => r.bookNo === 'E/1' && r.date === '20260510'); ITCF.decide('09', [l2], 'booksnow', '', '202605');
      const may0 = __R.T4('202605')['4A5']; filed('202605', true); __R.T4('202605');
      b.vouchers = b.vouchers.filter(v => v.id !== 'e1'); __R.dirty();
      const l3 = ITCF.rows('09').find(r => r.bookNo === 'E/1'), out = {may0, may1: __R.T4('202605')['4A5'], key: l3.key, d: l3.s && l3.s.d, C: l3.e.C};
      filed('202605', false); b.vouchers = keepV; b.itcDec = {}; Object.keys(S.books.reco2b || {}).filter(z => z.startsWith('t4|')).forEach(z => delete S.books.reco2b[z]); __R.dirty(); return out; }""" % FILED)
    ok(x["may0"] == 4140 and x["may1"] == 4140 and x["key"] == "B|09AABCE6666F1Z7|E1|1" and x["d"] == "booksnow" and x["C"] == "202605", "Take now on the 10-May E/1 (May filed) is read after its 18-Apr twin is deleted: filed May 4(A)(5) stays 4,140 (%s)" % x)

    print("12. a later twin does not inherit the earlier bill's decision")
    x = E(pg, """async () => { %s const b = S.books, keepV = b.vouchers;
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); const apr0 = __R.T4()['4A5']; filed('202604', true); __R.T4();
      const e2 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'e1'))); e2.id = 'e2'; e2.date = '20260510'; b.vouchers = b.vouchers.concat([e2]); __R.dirty();
      const rows = ITCF.rows('09').filter(r => r.bookNo === 'E/1').map(r => [r.date, r.s && r.s.d, r.e.C]), out = {apr0, apr1: __R.T4()['4A5'], rows};
      filed('202604', false); b.vouchers = keepV; b.itcDec = {}; Object.keys(S.books.reco2b || {}).filter(z => z.startsWith('t4|')).forEach(z => delete S.books.reco2b[z]); __R.dirty(); return out; }""" % FILED)
    ok(x["apr0"] == 9180 and x["apr1"] == 9180 and sorted(x["rows"]) == [["20260418", "booksnow", "202604"], ["20260510", None, ""]], "the 10-May E/1 booked after: no decision of its own, filed April stays 9,180 (%s)" % x)

    print("13. a filed month shows its figures as filed; the difference is said, with the lines that made it")
    x = E(pg, """async () => { %s const b = S.books;
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); filed('202604', true); const apr0 = __R.T4()['4A5'];
      // a key changed by some later change of the program: the decision kept under a key no line reads any more
      const k = Object.keys(b.itcDec)[0]; b.itcDec = {['09|B|09AABCE6666F1Z7|MOVED|1']: b.itcDec[k]}; __R.dirty();
      const r = __R.line('E/1'), t = GSTR.threeB('202604', '09'), apr1 = __R.T4()['4A5'];
      S.tab = 'books'; S.booksTab = 'purch-reco'; render(); await new Promise(q => setTimeout(q, 1200));
      const live = (document.querySelector('[data-purch-check]') || {}).textContent || '';
      const out = {apr0, apr1, d: r.s && r.s.d, now: __R.tt(t.itcNow && t.itcNow.other), diff: t.itcFiled && Object.keys(t.itcFiled.diff), src: t.itcFiled && t.itcFiled.src, live, items: Object.keys(b.reco2b).filter(z => z.startsWith('t4|09|202604|'))};
      // the mark taken off (GSTMark.clear, as the date box emptied): the freeze goes with it
      filed('202604', false); GSTMark.clear('202604', '09', 'r3b'); out.cleared = ITCF.Freeze.all('09', '202604').map(z => !!z.off); out.active = ITCF.Freeze.items('09', '202604').length;
      filed('202604', false); b.itcDec = {}; Object.keys(S.books.reco2b || {}).filter(z => z.startsWith('t4|')).forEach(z => delete S.books.reco2b[z]); __R.dirty(); return out; }""" % FILED)
    ok(x["apr0"] == 9180 and x["apr1"] == 9180 and x["d"] is None and x["now"] == 8280 and x["diff"] == ["4A5"], "a decision no longer read: April shows 9,180 as filed; worked out now 8,280, the difference on 4(A)(5) (%s)" % x)
    ok("changed after Apr-2026 was filed — goes in the next return: 4(A)(5) ₹-900.00" in x["live"] and "table 4 as FinCom first saw Apr-2026 filed — not the return itself" in x["live"] and "matches no bill now" in x["live"], "listed to check, with the decision that no bill reads (%s)" % x["live"][:400])
    ok(len(x["items"]) == 1 and x["cleared"] == [True] and x["active"] == 0, "one freeze item for the month and computer; set aside (kept, off) with the filed mark (%s, %s)" % (x["items"], x["cleared"]))

    print("14. a bill Tally marks as blocked (K/1): only FinCom's proposal or Claim now")
    x = E(pg, """async () => { const out = {}; for (const d of ['Reverse', 'Defer']) out[d] = (await __R.rt({'K/1': {dec: d, defer: d === 'Defer' ? GSTR.label('202605') : null}})).s;
      const a = ITCF.decide('09', [__R.line('K/1')], 'reverse', '', '202604'), c = ITCF.decide('09', [__R.line('K/1')], 'later', '202605', '202604');
      out.scr = [a.refused.length, a.why, c.refused.length, __R.line('K/1').allow]; out.t4 = [__R.T4(), __R.T4('202605')]; S.books.itcDec = {}; __R.dirty(); return out; }""")
    ok(all(x[d]["n"] == 0 and len(x[d]["refused"]) == 1 and "blocked credit (17(5))" in x[d]["refused"][0] for d in ("Reverse", "Defer")), "Reverse and Defer on K/1 refused in the file, with the reason (%s)" % x["Reverse"]["refused"])
    ok(x["scr"][0] == 1 and "blocked credit (17(5))" in (x["scr"][1] or "") and x["scr"][2] == 1 and set(x["scr"][3]) <= {"now", "booksnow"}, "and on the screen: only Take now offered (%s)" % x["scr"])
    ok(x["t4"][0] == base and x["t4"][1]["4B1"] == 0 and x["t4"][1]["4A5"] == 3240, "4(A)(5) and 4(B)(1) of April and May as before")

    print("15. the preview says what FinCom changed after the download, and a stale untouched row is not refused")
    x = E(pg, """async () => { const buf = (await FinalItcXl.make('09', '202604')).buffer; ITCF.decide('09', [__R.line('B/7')], 'reverse', '', '202604');
      const a = (await __R.rt({'D/9': {rem: 'checked'}}, null, buf)).s; S.books.itcDec = {}; __R.dirty();
      const buf2 = (await FinalItcXl.make('09', '202604')).buffer, v = S.books.vouchers.find(z => z.id === 'e1'); v.ent[1].a = -460; v.ent[2].a = -460; v.ent[3].a = 5920; __R.dirty();
      const c = (await __R.rt({'B/7': {dec: 'Reverse'}}, null, buf2)).s; v.ent[1].a = -450; v.ent[2].a = -450; v.ent[3].a = 5900; __R.dirty();
      let v1 = ''; try { await __R.rt({}, (wb) => { wb.getWorksheet('About').eachRow((r) => { if (r.getCell(1).value === 'Format') r.getCell(2).value = 'fincom-final-itc-1'; }); }); } catch (e) { v1 = e.message; }
      return {a, c, v1}; }""")
    ok(any("B/7): FinCom now says Reverse (changed after this file was downloaded) — kept" in w for w in x["a"]["warns"]) and x["a"]["changes"] == [], "B/7 set to Reverse in FinCom after the download, untouched in the file: kept, and said (%s)" % x["a"]["warns"])
    ok(not x["c"]["refused"] and any("E/1): not changed (the books or 2B changed since this file was downloaded)" in w for w in x["c"]["warns"]) and x["c"]["n"] == 1, "E/1 changed in Tally, untouched in the file: not refused, said not changed; B/7's Reverse applied (%s)" % x["c"]["warns"])
    ok("another version (fincom-final-itc-1)" in x["v1"], "a file of the first format is not read (%s)" % x["v1"])

    print("16. Ineligible on a line 2B says is not available: said")
    x = E(pg, """async () => { S.books.twoBs['%s|042026'].rows.find(r => r.no === 'B/7').itcavl = 'N'; __R.dirty();
      const a = (await __R.rt({'B/7': {dec: 'Ineligible'}})).s; S.books.twoBs['%s|042026'].rows.find(r => r.no === 'B/7').itcavl = 'Y'; __R.dirty(); return a; }""" % (IB.CMP, IB.CMP))
    ok(any("Ineligible: 2B says this credit is not available" in w and "FinCom's proposal" in w for w in x["warns"]) and not x["delta"], "the reason shown as a note; table 4 as it was (%s)" % x["warns"])

    # ---------------- the third review of ed4a707cc (its probes p1, p2, p3, p5)
    print("17. filed months: the figures as filed, whatever moves (GUID, date, GSTIN filled, mark off and on, two computers)")
    x = E(pg, """async () => { %s const b = S.books, out = {}, e = b.vouchers.find(v => v.id === 'e1'), g0 = e.gstin;
      const reset = () => { b.itcDec = {}; ['202604', '202605'].forEach(m => filed(m, false)); __R.T4(); __R.T4('202605'); Object.keys(b.reco2b).filter(z => z.startsWith('t4|')).forEach(z => delete b.reco2b[z]); __R.dirty(); };
      // S1: E/1 taken in April, April filed, the bill re-entered in Tally (a new GUID)
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); filed('202604', true); __R.T4(); e.id = 'e1new'; __R.dirty(); out.s1 = __R.T4()['4A5']; e.id = 'e1'; __R.dirty(); reset();
      // S2: April filed with B/7 at the proposal; the mark taken off; B/7 Reverse; April filed again: the return as refiled
      filed('202604', true); __R.T4(); filed('202604', false); __R.T4(); ITCF.decide('09', [__R.line('B/7')], 'reverse', '', '202604'); filed('202604', true);
      out.s2 = [__R.T4()['4A5'], ITCF.filedChecks('09', '202604').map(f => Object.keys(f.diff).join() + ':' + __R.tt(f.diff['4A5']))]; ITCF.Freeze.again('09', '202604'); out.s2b = __R.T4()['4A5']; reset();
      // S3: E/1 decided before its party's GSTIN was in the books; April filed; the GSTIN filled: the decision still read
      e.gstin = ''; __R.dirty(); ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); filed('202604', true); __R.T4(); e.gstin = g0; __R.dirty();
      out.s3 = [__R.T4()['4A5'], __R.line('E/1').s && __R.line('E/1').s.d]; reset();
      e.gstin = ''; __R.dirty(); ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); e.gstin = g0; __R.dirty(); out.s3open = [__R.T4()['4A5'], __R.line('E/1').s && __R.line('E/1').s.d]; reset();
      // H: E/1 taken in May; April and May filed; the date put right in Tally (18 -> 19 April), then a new GUID
      ITCF.decide('09', [__R.line('E/1')], 'later', '202605', '202604'); filed('202604', true); filed('202605', true); const h0 = [__R.T4()['4A5'], __R.T4('202605')['4A5']];
      e.date = '20260419'; __R.dirty(); out.h = [h0, [__R.T4()['4A5'], __R.T4('202605')['4A5']]]; e.id = 'e1b'; __R.dirty(); out.h2 = [__R.T4()['4A5'], __R.T4('202605')['4A5']]; e.id = 'e1'; e.date = '20260418'; __R.dirty(); reset();
      // T: two computers: this one froze April (E/1 taken now), another's freeze of April (B/7 Reverse) saved later; and one saved earlier
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); filed('202604', true); const tA = __R.T4()['4A5'], mine = Object.keys(b.reco2b).find(z => z.startsWith('t4|09|202604|'));
      const other = JSON.parse(JSON.stringify(b.reco2b[mine])); other.t4.other.cgst -= 1800; other.t4.other.sgst -= 1800;
      b.reco2b['t4|09|202604|otherpc'] = Object.assign({}, other, {at: new Date(Date.now() + 60000).toISOString()}); __R.dirty();
      const t1 = GSTR.threeB('202604', '09'); out.t = [tA, __R.T4()['4A5'], ((t1.itcFiled || {}).choose || []).map(c => c.pc)];
      ITCF.Freeze.use('09', '202604', 't4|09|202604|otherpc'); out.t2 = [__R.T4()['4A5'], ITCF.Freeze.items('09', '202604').map(c => c.pc)];
      reset();
      // the filed 3B FinCom keeps, and the 3B fetched from the portal, stand before a freeze
      filed('202604', true); const rec = GSTF.rec('202604', '09'); rec.snap = JSON.parse(JSON.stringify(GSTR.threeB('202604', '09'))); rec.snap.other = {igst: 0, cgst: 4000, sgst: 4000, cess: 0}; rec.snapAt = '2026-05-20T10:00:00Z'; __R.dirty();
      const ts = GSTR.threeB('202604', '09'); out.snap = [__R.tt(ts.other), ts.itcFiled && ts.itcFiled.src]; delete rec.snap; delete rec.snapAt; __R.dirty();
      b.filed3b = {['%s|202604']: {gstin: '%s', ym: '202604', fetchedAt: '2026-05-21T10:00:00Z', json: {itc_elg: {itc_avl: [{ty: 'OTH', iamt: 0, camt: 4100, samt: 4100, csamt: 0}], itc_rev: [{ty: 'RUL', iamt: 0, camt: 180, samt: 180, csamt: 0}], itc_inelg: []}}}}; __R.dirty();
      const tp = GSTR.threeB('202604', '09'); out.portal = [__R.tt(tp.other), __R.tt(tp.rev1), tp.itcFiled && tp.itcFiled.src]; b.filed3b = {}; reset();
      return out; }""" % (FILED, IB.CMP, IB.CMP))
    ok(x["s1"] == 9180, "S1: a new GUID for E/1: filed April stays 9,180 (%s)" % x["s1"])
    ok(x["s2"] == [8280, ["4A5:-3600"]] and x["s2b"] == 4680, "S2: the mark taken off and put back after B/7's Reverse: April as held before (8,280), the 3,600 listed as changed after filing; held from today's figures only when asked (4,680) (%s, %s)" % (x["s2"], x["s2b"]))
    ok(x["s3"] == [9180, "booksnow"] and x["s3open"] == [9180, "booksnow"], "S3: the party's GSTIN filled after the decision: the decision still read, filed or open (%s, %s)" % (x["s3"], x["s3open"]))
    ok(x["h"] == [[8280, 4140], [8280, 4140]] and x["h2"] == [8280, 4140], "H: taken in May, both filed; a date put right, then a new GUID: April 8,280 and May 4,140 stay (%s, %s)" % (x["h"], x["h2"]))
    ok(x["t"][0] == 9180 and x["t"][1] == 9180 and "otherpc" in x["t"][2] and len(x["t"][2]) == 2 and x["t2"][0] == 5580 and x["t2"][1] == ["otherpc"], "two computers with different figures: neither used as filed, both offered; the one chosen stands (%s, %s)" % (x["t"], x["t2"]))
    ok(x["snap"] == [8000, "the GSTR-3B kept as filed"] and x["portal"] == [8200, 360, "the GSTR-3B fetched from the portal"], "sources: the 3B kept as filed, then the 3B fetched from the portal (%s, %s)" % (x["snap"], x["portal"]))

    print("18. a decision is the bill's whatever its date; of twins, the bill its fingerprint points to, else none and said")
    x = E(pg, """async () => { const b = S.books, out = {}, at = '2026-05-01T00:00:00Z', keepV = b.vouchers, e = b.vouchers.find(v => v.id === 'e1');
      const rows = () => ITCF.rows('09').filter(r => r.bookNo === 'E/1').map(r => [r.date, r.s && r.s.d, r.e.C, r.amb ? r.amb.why : '']);
      // L1: an undated decision kept before (no fingerprint); a second E/1 of Echo booked 10 May
      b.itcDec = {'09|B|09AABCE6666F1Z7|E1|1': {d: 'booksnow', ym: '', at, by: 'x'}}; __R.dirty();
      const e2 = JSON.parse(JSON.stringify(e)); e2.id = 'e2'; e2.date = '20260510'; b.vouchers = keepV.concat([e2]); __R.dirty(); out.l1 = rows();
      // L1b: the same with an amount that tells them apart
      e2.ent[1].a = -500; e2.ent[2].a = -500; e2.ent[3].a = 6000; b.itcDec['09|B|09AABCE6666F1Z7|E1|1'].amt = 900; __R.dirty(); out.l1b = rows();
      b.vouchers = keepV; b.itcDec = {}; __R.dirty();
      // L2: a new decision on E/1; a second E/1 booked the same day: its documents tell them apart
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); const e3 = JSON.parse(JSON.stringify(e)); e3.id = 'e3'; b.vouchers = keepV.concat([e3]); __R.dirty(); out.l2 = rows(); b.vouchers = keepV; b.itcDec = {}; __R.dirty();
      // L3: the date put right in Tally (18 -> 19 April)
      ITCF.decide('09', [__R.line('E/1')], 'booksnow', '', '202604'); e.date = '20260419'; __R.dirty(); out.l3 = [rows(), __R.T4()['4A5']]; e.date = '20260418'; b.itcDec = {}; __R.dirty();
      // L4: E/1 (books only) Reverse; May's 2B then shows Echo's E/1 dated 17 April: paired, the decision stays
      ITCF.decide('09', [__R.line('E/1')], 'reverse', '', '202604'); const t5 = b.twoBs['%s|052026'];
      t5.rows.push({no: 'E/1', noN: 'E1', ym: '202605', dir: 1, ims: 'N', key: '052026|b2b|09AABCE6666F1Z7|E/1|20260417', pos: '09', rcm: false, sec: 'b2b', typ: 'R', val: 5900, cess: 0, cgst: 450, sgst: 450, igst: 0, date: '20260417', gstin: '09AABCE6666F1Z7', party: 'ECHO STORES', itcavl: 'Y', taxable: 5000}); __R.dirty();
      out.l4 = [rows(), __R.T4('202605')['4A5']]; t5.rows.pop(); b.itcDec = {}; __R.dirty();
      return out; }""" % IB.CMP)
    ok(x["l1"] == [["20260418", None, "", "this decision (Take now though not in 2B) could belong to E/1 (E/1, ₹900.00, 18-04-2026) or E/1 (E/1, ₹900.00, 10-05-2026) — choose"], ["20260510", None, "", "this decision (Take now though not in 2B) could belong to E/1 (E/1, ₹900.00, 18-04-2026) or E/1 (E/1, ₹900.00, 10-05-2026) — choose"]], "L1: an undated decision two bills share: neither has it, each says choose (%s)" % x["l1"])
    ok([r[1] for r in x["l1b"]] == ["booksnow", None] and not x["l1b"][0][3], "L1: its amount points to one bill: that one (%s)" % x["l1b"])
    ok(sorted(r[1] or "" for r in x["l2"]) == ["", "booksnow"] and [r for r in x["l2"] if r[1]][0][0] == "20260418", "L2: twins of one day: the bill of the decision's documents (%s)" % x["l2"])
    ok(x["l3"][0] == [["20260419", "booksnow", "202604", ""]] and x["l3"][1] == 9180, "L3: the date put right: the decision stays (%s)" % x["l3"])
    ok(x["l4"][0][0][1] == "reverse" and x["l4"][1] == 3240, "L4: paired with 2B's date: Reverse stays, May not taken (%s)" % x["l4"])

    print("19. a kept decision that does not apply (17(5), a note): FinCom's proposal, and said")
    x = E(pg, """async () => { const b = S.books, at = '2026-05-01T00:00:00Z';
      b.itcDec = {'09|B|09AABCK9999J1Z2|K1|1': {d: 'reverse', ym: '', at, by: 'x'}}; __R.dirty();
      S.tab = 'books'; S.booksTab = 'purch-reco'; S.purchRedo = null; render(); await new Promise(q => setTimeout(q, 1200));
      const out = {t4: __R.T4(), nota: __R.line('K/1').nota, live: (document.querySelector('[data-purch-check]') || {}).textContent || ''};
      b.itcDec = {}; b.reco2b.tag = {k1: {tag: 'Blocked, section 17(5)', at}}; __R.dirty(); out.tag = [__R.T4()['4B1'], __R.line('K/1').nota];
      b.reco2b.tag = {}; __R.dirty(); return out; }""")
    ok(x["t4"] == base and x["nota"] == "your Reverse / do not take doesn't apply: blocked credit (17(5)); FinCom keeps it blocked" and "K/1: your Reverse / do not take doesn't apply" in x["live"], "K/1's old Reverse: blocked as FinCom has it, listed to check (%s)" % x["nota"])
    ok(x["tag"][0] == 360 and "doesn't apply" in (x["tag"][1] or ""), "and the old remark Blocked, section 17(5): the same (%s)" % x["tag"])

    print("20. the filed marks' signature: a mark's ARN or date changed works the lines out again")
    x = E(pg, """async () => { %s filed('202604', true); const a = ITCF.rows('09'); S.books.portalFiled['09|r3b|202604'] = {arn: 'AA0920260402', dof: '21-05-2026'}; const c = ITCF.rows('09'); filed('202604', false); return a !== c; }""" % FILED)
    ok(x, "the lines worked out again")

    # ---------------- the fourth review of b83ed1bc7 (its probes p7-p13)
    R4 = """const b = S.books, reg = '09', M = '202604', tt = __R.tt, T4 = (m) => __R.T4(m), dirty = __R.dirty, line = __R.line;
      const FI = (m) => ITCF.Freeze.items(reg, m || M).map(x => [x.pc, tt(x.t4.other)]);
      const fc = (m) => ITCF.filedChecks(reg, m || M).map(f => f.ym + ':' + Object.entries(f.diff).map(([k, v]) => k + '=' + tt(v)).join(',') + (f.choose ? ':choose' + f.choose.length : '') + (f.note ? ':note ' + f.note : ''));
      const raw = (m) => ITCF.raw(() => T4(m)), rec = (m) => GSTF.rec(m || M, reg);
      const rmV = (id) => { b.vouchers = b.vouchers.filter(v => v.id !== id); dirty(); };
      const resetAll = () => { b.itcDec = {}; b.portalFiled = {}; b.gstFiled = {}; b.filed3b = {}; Object.keys(b.reco2b || {}).filter(k => k.startsWith('t4|')).forEach(k => delete b.reco2b[k]); delete b.gstSet; dirty(); };
      const b7 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'b1'))), back = () => { b.vouchers = b.vouchers.filter(v => v.id !== 'b1').concat([b7]); dirty(); };"""
    print("21. a filed month's figures stay while it is filed by any mark; a mark off and on puts them back, and says the change")
    x = E(pg, """async () => { %s const out = {};
      rec().r3b = '2026-05-20'; dirty(); T4(); rmV('b1'); out.tally = [T4()['4A5'], raw()['4A5'], fc()];
      b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000001', dof: '20-05-2026'}}; dirty(); out.arn = [T4()['4A5'], FI()];
      rec().r3b = '2026-05-21'; dirty(); out.date = T4()['4A5'];
      GSTMark.clear(M, reg, 'r3b'); dirty(); out.typedOff = [T4()['4A5'], !!GSTLock.filed(reg, M, 'r3b'), FI().length];
      out.carry = JSON.stringify(GSTR.creditIn('202605', reg)) === JSON.stringify(GSTR.threeB('202604', reg).pay.carry);
      resetAll(); back();
      // F5: filed; the mark off (asked first: what FinCom holds as filed is set aside); B/7 Reverse; marked again the same day
      rec().r3b = '2026-05-20'; dirty(); T4();
      const asked = []; const ac = window.askConfirm; window.askConfirm = (o) => { asked.push(o.body); return Promise.resolve({ok: true}); };
      let went = 0; GSTMark.ask(M, reg, 'r3b', () => { went++; }); await new Promise(q => setTimeout(q, 50)); window.askConfirm = ac;
      out.ask = [asked[0] || '', went, !!GSTLock.filed(reg, M, 'r3b'), ITCF.Freeze.all(reg, M).map(z => !!z.off)];
      T4(); ITCF.decide(reg, [line('B/7')], 'reverse', '', M);
      rec().r3b = '2026-05-20'; dirty(); out.refiled = [T4()['4A5'], fc(), FI()];
      resetAll(); return out; }""" % R4)
    ok(x["tally"][0] == 8280 and x["tally"][1] == 4680 and x["tally"][2] == ["202604:4A5=-3600"], "B/7 deleted after April was marked filed: April stays 8,280, the 3,600 listed (%s)" % x["tally"])
    ok(x["arn"][0] == 8280 and len(x["arn"][1]) == 1 and x["date"] == 8280, "the portal's ARN arriving, the typed date put right: April stays 8,280, one freeze (%s, %s)" % (x["arn"], x["date"]))
    ok(x["typedOff"] == [8280, True, 1] and x["carry"], "the typed date taken off, the portal's mark there: still filed, still 8,280; May's credit in is April's carried (%s)" % x["typedOff"])
    ok("are set aside" in x["ask"][0] and x["ask"][1] == 1 and x["ask"][2] is False and x["ask"][3] == [True], "taking the mark off says the figures held as filed are set aside; then set aside, not deleted (%s)" % x["ask"])
    ok(x["refiled"][0] == 8280 and x["refiled"][1] == ["202604:4A5=-3600"] and len(x["refiled"][2]) == 1, "marked filed again after B/7's Reverse: the figures held put back (8,280), the change listed (%s)" % x["refiled"])

    print("22. a GSTR-3B fetched from the portal: used only when it is the filed return with table 4(A), else said why")
    x = E(pg, """async () => { %s const out = {}, g = '09AAACZ1234A1Z5', put = (json, at) => { b.filed3b = {[g + '|202604']: {gstin: g, ym: '202604', fetchedAt: at, json}}; dirty(); };
      const full = {itc_elg: {itc_avl: [{ty: 'OTH', iamt: 0, camt: 4000, samt: 4000, csamt: 0}], itc_rev: [{ty: 'RUL', iamt: 0, camt: 180, samt: 180, csamt: 0}, {ty: 'OTH', iamt: 0, camt: 10, samt: 10, csamt: 0}], itc_inelg: [{ty: 'RUL', iamt: 0, camt: 5, samt: 5, csamt: 0}, {ty: 'OTH', iamt: 0, camt: 7, samt: 7, csamt: 0}]}};
      b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '20-05-2026'}}; dirty(); T4();
      put({itc_elg: {itc_net: {iamt: 0, camt: 3960, samt: 3960, csamt: 0}}}, '2026-05-21T10:00:00Z'); out.net = [T4()['4A5'], fc()];
      put(full, '2026-05-19T10:00:00Z'); out.early = [T4()['4A5'], fc()];
      put(Object.assign({ret_period: '052026'}, full), '2026-05-22T10:00:00Z'); out.other = [T4()['4A5'], fc()];
      put(full, '2026-05-22T10:00:00Z'); out.ok = T4();
      resetAll();
      // two computers' freezes differ: neither used, both offered
      rec().r3b = '2026-05-20'; dirty(); T4(); const k0 = Object.keys(b.reco2b).find(k => k.startsWith('t4|09|202604|')), it = JSON.parse(JSON.stringify(b.reco2b[k0]));
      it.at = '2026-05-20T09:00:00.000Z'; it.t4.other = {igst: 0, cgst: 1000, sgst: 1000, cess: 0}; b.reco2b['t4|09|202604|stalepc'] = it; dirty();
      out.conflict = [T4()['4A5'], fc()]; resetAll();
      for (let i = 0; i < 5; i++) { rec().r3b = '2026-05-2' + i; dirty(); T4(); } out.items = Object.keys(b.reco2b).filter(k => k.startsWith('t4|')).length; resetAll();
      return out; }""" % R4)
    ok(x["net"][0] == 8280 and "has no table 4(A) rows" in " ".join(x["net"][1]), "only 4(C) in it: not used, said (%s)" % x["net"])
    ok(x["early"][0] == 8280 and "was fetched before the return was filed (20-05-2026) — fetch it again" in " ".join(x["early"][1]), "fetched before the filing date: not used, said (%s)" % x["early"])
    ok(x["other"][0] == 8280 and "another registration or period" in " ".join(x["other"][1]), "of another period: not used, said (%s)" % x["other"])
    ok(x["ok"]["4A5"] == 8000 and x["ok"]["4B1"] == 360 and x["ok"]["4B2"] == 20 and x["ok"]["4D1"] == 10 and x["ok"]["4D2"] == 14, "the filed return with its table 4(A): April as filed, 4(B)(1) RUL, 4(D)(1) RUL, 4(D)(2) (%s)" % x["ok"])
    ok(x["conflict"][0] == 8280 and x["conflict"][1] == ["202604::choose2"], "two computers' different figures: neither used as filed, both to choose (%s)" % x["conflict"])
    ok(x["items"] == 1, "the typed date changed five times: one freeze (%s)" % x["items"])

    print("23. a quarterly return (QRMP): the quarter's filed figures counted once, on the quarter")
    x = E(pg, """async () => { %s const out = {}, q = () => { const t = GSTR.threeB('202606', reg); return [tt(t.other), tt(t.netItc), tt(t.pay.cash)]; }, mo = () => ['202604', '202605', '202606'].map(m => tt(GSTR.threeBm(m, reg).other));
      b.meta.to = '20260630'; b.vouchers = b.vouchers.concat([Object.assign(JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 's2'))), {id: 's3', date: '20260615', no: 'S/3'})]); b.gstSet = {'09': {filing: [{from: '202604', type: 'qrmp'}]}}; dirty();
      out.open = q(); GSTF.rec('202606', reg).r3b = '2026-07-20'; dirty(); out.marked = q(); out.items = Object.keys(b.reco2b).filter(k => k.startsWith('t4|'));
      rmV('b1'); out.deleted = [q(), mo()]; back();
      const r = GSTF.rec('202606', reg); r.snap = GSTF.snapOf(GSTR.threeB('202606', reg)); r.snapAt = new Date().toISOString(); dirty(); out.snap = [tt(r.snap.other), q()]; delete r.snap; delete r.snapAt; dirty();
      b.portalFiled = {'09|r3b|202606': {arn: 'AA0906260000009', dof: '20-07-2026'}}; b.filed3b = {'09AAACZ1234A1Z5|202606': {gstin: '09AAACZ1234A1Z5', ym: '202606', fetchedAt: '2026-07-21T10:00:00Z', json: {itc_elg: {itc_avl: [{ty: 'OTH', iamt: 0, camt: 5940, samt: 5940, csamt: 0}], itc_rev: [{ty: 'RUL', iamt: 0, camt: 180, samt: 180, csamt: 0}], itc_inelg: []}}}}; dirty();
      out.portal = [q(), mo(), fc('202606')];
      resetAll(); b.meta.to = '20260531'; b.vouchers = b.vouchers.filter(v => v.id !== 's3'); dirty(); return out; }""" % R4)
    ok(x["marked"] == x["open"] and x["items"] == ["t4|09|202606|" + x["items"][0].split("|")[3]] if x["items"] else False, "the quarter marked filed: one freeze, of the quarter (%s)" % x["items"])
    ok(x["deleted"][0][0] == 11520, "B/7 deleted after: the quarter's 4(A)(5) stays 11,520 (%s)" % x["deleted"])
    ok(x["snap"][0] == 11520 and x["snap"][1][0] == 11520, "the quarter's 3B kept as filed: the quarter 11,520, not 23,040 (%s)" % x["snap"])
    ok(x["portal"][0][0] == 11880 and x["portal"][1] == [8280, 3240, 0] and "202606:4A5=-360" in x["portal"][2], "the quarter's 3B from the portal: the quarter 11,880; its months as worked out (%s)" % x["portal"])

    print("24. a decision and its bill: another bill of the number is not it; a twin's date put right keeps it; three twins named")
    x = E(pg, """async () => { %s const out = {}, e1 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'e1')));
      const restore = () => { b.vouchers = b.vouchers.filter(v => !/^e/.test(v.id)).concat([JSON.parse(JSON.stringify(e1))]); b.itcDec = {}; dirty(); };
      const rows = () => Array.from(new Map(['202604', '202605'].flatMap(m => ITCF.month(reg, m).rows.filter(r => r.bookNo === 'E/1').map(r => [r.key, [r.date, r.s && r.s.d, r.amb ? r.amb.why : '']]))).values());
      ITCF.decide(reg, [line('E/1')], 'reverse', '', M); rmV('e1');
      const n = JSON.parse(JSON.stringify(e1)); n.id = 'e9'; n.date = '20260512'; n.ent[0].a = -12000; n.ent[1].a = -1080; n.ent[2].a = -1080; n.ent[3].a = 14160; b.vouchers = b.vouchers.concat([n]); dirty();
      out.d1 = rows(); restore();
      const t = JSON.parse(JSON.stringify(e1)); t.id = 'e2'; t.ent[0].a = -7000; t.ent[1].a = -630; t.ent[2].a = -630; t.ent[3].a = 8260; b.vouchers = b.vouchers.concat([t]); dirty();
      ITCF.decide(reg, [ITCF.month(reg, M).rows.find(r => r.bookNo === 'E/1' && r.docs[0].id === 'e1')], 'reverse', '', M);
      b.vouchers.find(v => v.id === 'e1').date = '20260419'; dirty(); out.d2 = [rows(), ITCF.orphans(reg).length]; restore();
      ITCF.decide(reg, [line('E/1')], 'reverse', '', M); ['e2', 'e3'].forEach(id => { const x = JSON.parse(JSON.stringify(e1)); x.id = id; b.vouchers = b.vouchers.concat([x]); }); dirty();
      b.vouchers.find(v => v.id === 'e1').id = 'e1x'; dirty(); out.d4 = rows(); restore();
      return out; }""" % R4)
    ok(x["d1"] == [["20260512", None, "this decision (Reverse / do not take) was made for E/1 (₹900.00, 18-04-2026), not for this bill E/1 (E/1, ₹2,160.00, 12-05-2026) — choose"]], "E/1 decided, deleted, a new E/1 of 12 May booked: not inherited, choose (%s)" % x["d1"])
    ok(sorted(x["d2"][0]) == [["20260418", None, ""], ["20260419", "reverse", ""]] and x["d2"][1] == 0, "twins of one day, one's date put right: its decision stays with it (%s)" % x["d2"])
    ok(len(x["d4"]) == 3 and all(r[1] is None and r[2].count("E/1 (") == 3 and " or E/1 (" in r[2] for r in x["d4"]), "three twins, the decided one re-entered: none has it, all three named (%s)" % x["d4"][0][2])

    print("25. a filed month's every view the figures as filed; the 2B waits for the credit's file; 4(D)(1) checked")
    x = E(pg, """async () => { %s const out = {};
      rec().r3b = '2026-05-20'; dirty(); T4(); rmV('b1');
      const j = GSTR.threeBJson('202604', reg), t = GSTR.threeB('202604', reg);
      out.json = [j.itc_elg.itc_avl.find(z => z.ty === 'OTH').camt, j.itc_elg.itc_net.camt]; out.t = [tt(t.other), tt(t.itc), tt(t.netItc), tt(t.blocked || {}), (t.itcRev || {}).n, tt(t.itcNow.other)];
      out.t4 = JSON.parse(Object.values(GSTLock.t4(reg, ['202604']))[0] || '[]').length;
      const keepI = window.ITCF; delete window.ITCF; const tb = JSON.parse(JSON.stringify(b.twoBs['09AAACZ1234A1Z5|042026'])); let w = null; try { w = GSTLock.twoB(tb); } finally { window.ITCF = keepI; }
      out.wait = w && w.w;
      let n = 0; const sb = window.saveBooks; window.saveBooks = () => { n++; return Promise.resolve(); }; ITCF.Freeze.set(reg, '202605', {}); await Promise.resolve(); await Promise.resolve(); window.saveBooks = sb; out.saved = n;
      resetAll(); back(); return out; }""" % R4)
    ok(x["json"] == [4140, 3960] and x["t"][:3] == [8280, 8280, 7920] and x["t"][3] == 360 and x["t"][4] == 0 and x["t"][5] == 4680, "B/7 deleted after filing: the JSON, 4(A), 4(C), 17(5) part as filed; the worked-out parts set beside (%s, %s)" % (x["json"], x["t"]))
    ok(x["t4"] == 9, "the check of what a change moves reads 4(D)(1) too (%s lines)" % x["t4"])
    ok(x["wait"] and x["wait"].startswith("Working out GST"), "the 2B before the credit's file is in: not put in, said (%s)" % x["wait"])
    ok(x["saved"] >= 1, "a freeze is kept at once, with its own client (%s)" % x["saved"])

    print("26. the page says it: a decision to choose; a filed month changed since, with what can be done")
    x = E(pg, """async () => { %s const out = {}, note = () => { const n = document.querySelector('[data-purch-check]'); return n ? n.innerText.replace(/\\s+/g, ' ') : ''; };
      S.tab = 'books'; S.booksTab = 'purch-itc'; S.purchRedo = null; render(); await new Promise(q => setTimeout(q, 1200));
      b.itcDec = {'09|B|09AABCE6666F1Z7|E1|1': {d: 'booksnow', ym: '', at: '2026-05-01T00:00:00Z', by: 'x'}}; const e2 = JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 'e1'))); e2.id = 'e2'; e2.date = '20260510'; b.vouchers = b.vouchers.concat([e2]); dirty();
      render(); await new Promise(q => setTimeout(q, 1000)); out.n1 = note();
      b.vouchers = b.vouchers.filter(v => v.id !== 'e2'); b.itcDec = {}; dirty();
      rec().r3b = '2026-05-20'; dirty(); T4(); rmV('b1'); render(); await new Promise(q => setTimeout(q, 1000)); out.n3 = note(); out.again = !!document.querySelector('[data-purch-freeze-again]');
      resetAll(); back(); render(); return out; }""" % R4)
    ok("could belong to E/1" in x["n1"] and "— choose" in x["n1"], "a decision two bills could have: on the page to choose (%s)" % x["n1"][:200])
    ok("changed after Apr-2026 was filed — goes in the next return: 4(A)(5) ₹-3,600.00" in x["n3"] and "not the return itself" in x["n3"] and x["again"], "a filed month changed since: on the page, with Hold today's figures as filed (%s)" % x["n3"][:300])

    # ---------------- the fifth review of c8ef71e4c (its probes f3, f5, q, q2)
    print("27. a portal 3B counts as filed only when another mark files the period and it was fetched after the filing day")
    x = E(pg, """async () => { %s const out = {}, g = '09AAACZ1234A1Z5', full = (c) => ({itc_elg: {itc_avl: [{ty: 'OTH', iamt: 0, camt: c, samt: c, csamt: 0}], itc_rev: [{ty: 'RUL', iamt: 0, camt: 180, samt: 180, csamt: 0}], itc_inelg: []}});
      const put = (json, at) => { b.filed3b = {[g + '|202604']: {gstin: g, ym: '202604', fetchedAt: at, json}}; dirty(); }, fm = () => { const z = ITCF.markOf(reg, M); return z ? z.how : null; };
      resetAll(); put(full(2000), '2026-05-15T05:00:00Z'); out.A = [fm(), T4()['4A5'], fc()];
      b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '20-05-2026'}}; dirty(); out.B = [fm(), T4()['4A5'], fc()];
      resetAll(); b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '20-05-2026'}}; dirty(); put(full(2000), '2026-05-20T03:30:00Z'); out.C = [T4()['4A5'], fc()];
      resetAll(); rec().r3b = '2026-05-20'; rec().r3bArn = 'AA0904260000009'; dirty(); put(full(2000), '2026-05-10T10:00:00Z'); out.E = [T4()['4A5'], fc()];
      resetAll(); b.portalFiled = {'09|r3b|202604': {dof: '20-05-2026'}}; dirty(); put(full(2000), '2026-05-19T20:00:00Z'); out.F = [T4()['4A5'], fc()];
      put(full(2000), '2026-05-21T04:00:00Z'); out.G = T4()['4A5'];
      resetAll(); return out; }""" % R4)
    ok(x["A"][0] is None and x["A"][1] == 8280 and x["A"][2] == [], "a saved 3B fetched, nothing marked: not filed, not used (%s)" % x["A"])
    ok(x["B"][1] == 8280 and "the 3B FinCom fetched on 15-05-2026 was fetched before the return was filed (20-05-2026) — fetch it again" in " ".join(x["B"][2]), "then marked filed by the portal's list on 20 May: the 15 May 3B not used, said (%s)" % x["B"])
    ok(x["C"][0] == 8280 and "fetch it again" in " ".join(x["C"][1]) and x["E"][0] == 8280 and "the filing date is only typed (20-05-2026)" in " ".join(x["E"][1]) and x["F"][0] == 8280, "fetched earlier on the filing day, or with only a date and ARN typed, or late on the 19th (the 20th in India): not used (%s, %s, %s)" % (x["C"], x["E"], x["F"]))
    ok(x["G"] == 4000, "fetched on the 21st: the 3B as filed (%s)" % x["G"])

    print("28. a mark put back with another date or ARN, two computers, and a person's choice: asked, recorded, undone")
    x = E(pg, """async () => { %s const out = {}, ev = [], ae = window.auditEvent; window.auditEvent = (k, d) => { ev.push([k, d]); };
      resetAll(); rec().r3b = '2026-05-20'; dirty(); T4(); GSTMark.clear(M, reg, 'r3b'); dirty(); T4(); rmV('b1');
      rec().r3b = '2026-06-02'; rec().r3bArn = 'AA0904260000777'; dirty(); out.M1 = [T4()['4A5'], fc()]; back(); resetAll();
      // L2: this computer's set aside, another's on with other figures
      rec().r3b = '2026-05-20'; dirty(); T4(); GSTMark.clear(M, reg, 'r3b'); dirty(); T4();
      const k0 = Object.keys(b.reco2b).find(k => k.startsWith('t4|09|202604|')), oth = JSON.parse(JSON.stringify(b.reco2b[k0])); delete oth.off; delete oth.offWhy; oth.t4.other = {igst: 0, cgst: 2000, sgst: 2000, cess: 0}; oth.at = new Date(Date.now() + 1000).toISOString(); b.reco2b['t4|09|202604|otherpc'] = oth;
      rec().r3b = '2026-05-20'; dirty(); out.L2 = [T4()['4A5'], fc()]; resetAll();
      // M2: use, again, undo: each recorded; what is replaced kept set aside
      rec().r3b = '2026-05-20'; dirty(); T4(); const k1 = Object.keys(b.reco2b).find(k => k.startsWith('t4|09|202604|')), o2 = JSON.parse(JSON.stringify(b.reco2b[k1])); o2.t4.other = {igst: 0, cgst: 1000, sgst: 1000, cess: 0}; o2.at = '2026-05-20T09:00:00Z'; o2.by = 'other@x'; b.reco2b['t4|09|202604|pc2'] = o2; dirty();
      ITCF.Freeze.use(reg, M, 't4|09|202604|pc2'); dirty(); out.use = [T4()['4A5'], ITCF.Freeze.all(reg, M).length];
      ITCF.Freeze.again(reg, M); dirty(); out.again = [T4()['4A5'], ITCF.Freeze.all(reg, M).length];
      ITCF.Freeze.undo(reg, M); dirty(); out.undo = T4()['4A5'];
      const acct = S.account; S.account = {me: {role: 'viewer'}}; out.viewer = [ITCF.canChoose(), ITCF.Freeze.again(reg, M)]; S.account = acct;
      out.ev = ev; window.auditEvent = ae; resetAll(); return out; }""" % R4)
    ok(x["M1"][0] == 4680 and x["M1"][1] and "choose1" in x["M1"][1][0], "marked again on 2 June with an ARN after a mistaken mark: the old figures not put back, offered to choose (%s)" % x["M1"])
    ok(x["L2"][0] == 8280 and "choose2" in " ".join(x["L2"][1]), "one computer's set aside, another's on, different: neither used, both to choose (%s)" % x["L2"])
    ok(x["use"] == [2000, 2] and x["again"] == [8280, 3] and x["undo"] == 2000, "use, hold today's, undo: each as asked, nothing deleted (%s, %s, %s)" % (x["use"], x["again"], x["undo"]))
    ok(x["viewer"][0] is False and x["viewer"][1]["ok"] is False and [e[1].split(" · ")[2] for e in x["ev"] if e[0] == "gst_filed_figures_chosen"][2:] == ["undo"] and all(isinstance(e[1], str) and len(e[1]) < 500 for e in x["ev"] if e[0] == "gst_filed_figures_chosen") and len([e for e in x["ev"] if e[0] == "gst_filed_figures_chosen"]) == 3, "a viewer may not; each choice in the audit trail (%s)" % x["ev"])

    print("29. QRMP: the quarter as filed on the quarter, its months as worked out and labelled; the setting changed since: said")
    x = E(pg, """async () => { %s const out = {}, g = '09AAACZ1234A1Z5';
      const Q = () => { const t = GSTR.threeB('202606', reg), j = GSTR.threeBJson('202606', reg), av = (j.itc_elg.itc_avl.find(z => z.ty === 'OTH') || {}); return [tt(t.other), tt(t.netItc), tt(t.pay.cash), t.payable, av.camt]; };
      const mo = () => ['202604', '202605', '202606'].map(m => { const t = GSTR.threeBm(m, reg); return [tt(t.other), tt(t.rev1), tt(t.blocked || {})]; });
      b.meta.to = '20260630'; b.vouchers = b.vouchers.concat([Object.assign(JSON.parse(JSON.stringify(b.vouchers.find(v => v.id === 's2'))), {id: 's3', date: '20260615', no: 'S/3'})]); b.gstSet = {'09': {filing: [{from: '202604', type: 'qrmp'}]}}; dirty();
      GSTF.rec('202606', reg).r3b = '2026-07-20'; dirty(); out.marked = Q();
      const big = JSON.parse(JSON.stringify(b7)); big.id = 'z1'; big.no = 'Z/1'; big.date = '20260425'; big.ent[0].a = -100000; big.ent[1].a = -10000; big.ent[2].a = -10000; big.ent[3].a = 120000; b.vouchers = b.vouchers.concat([big]);
      const t2 = b.twoBs[g + '|042026'], r0 = t2.rows.find(r => r.no === 'B/7'); t2.rows = t2.rows.concat([Object.assign({}, r0, {no: 'Z/1', noN: 'Z1', date: '20260425', taxable: 100000, cgst: 10000, sgst: 10000, val: 120000, key: '042026|b2b|' + r0.gstin + '|Z/1|20260425'})]); dirty();
      out.Q1 = [Q(), mo(), fc('202604'), ITCF.qFiled(reg, '202604'), JSON.stringify(GSTR.creditIn('202607', reg)) === JSON.stringify(GSTR.threeB('202606', reg).pay.carry)];
      { const tq = GSTR.threeB('202606', reg), sm = (o) => ['igst','cgst','sgst','cess'].reduce((a, k) => a + (+((o || {})[k]) || 0), 0); out.mis = [(MIS.byReg('20260401', '20260630')[0] || {}).gstPay, Math.round(Math.max(0, sm(tq.net) + (+((tq.zero || {}).igst) || 0) + (+((tq.zero || {}).cess) || 0) - sm(tq.netItc)) * 100) / 100]; }
      S.tab = 'books'; S.booksTab = 'purch-itc'; S.gstYm = '202604'; S.purchRedo = null; render(); await new Promise(q => setTimeout(q, 1500));
      out.page = [(document.querySelector('[data-purch-qfiled]') || {}).textContent || '', (document.querySelector('[data-purch-check]') || {}).textContent || ''];
      S.booksTab = 'purch-register'; S.inregScope = 'year'; render(); await new Promise(q => setTimeout(q, 1500)); out.tie = (document.querySelector('[data-purch-page=register] p.note') || {}).textContent || ''; S.inregScope = 'month';
      t2.rows = t2.rows.filter(r => r.no !== 'Z/1'); b.vouchers = b.vouchers.filter(v => v.id !== 'z1'); dirty();
      b.gstSet = {'09': {filing: [{from: '202604', type: 'monthly'}]}}; dirty(); out.L1a = fc('202606');
      resetAll(); rec().r3b = '2026-05-20'; dirty(); T4(); b.gstSet = {'09': {filing: [{from: '202604', type: 'qrmp'}]}}; dirty(); out.L1b = fc('202604');
      resetAll(); b.meta.to = '20260531'; b.vouchers = b.vouchers.filter(v => v.id !== 's3'); S.gstYm = '202604'; dirty(); return out; }""" % R4)
    ok(x["Q1"][0][0] == 11520 and x["Q1"][0][4] == 5760 and x["Q1"][1][0][0] == 28280 and all(v >= 0 for m in x["Q1"][1] for v in m), "a bill in April's 2B after the quarter was filed: the quarter and its JSON as filed (11,520); April as worked out (28,280), no month below nothing (%s)" % x["Q1"][:2])
    ok("202606:4A5=20000" in " ".join(x["Q1"][2]) and x["Q1"][3] == "202606" and x["Q1"][4], "listed for the quarter; July's credit in is the quarter's carried (%s)" % x["Q1"][2])
    ok(x["mis"][0] == x["mis"][1], "MIS's GST payable by registration takes the filed quarter whole (%s)" % x["mis"])
    ok("Apr–Jun 2026 was filed — month figures are FinCom's working; the quarter as filed is" in x["page"][0] and "changed after Apr–Jun 2026 was filed" in x["page"][1], "the month labelled, the quarter named (%s | %s)" % (x["page"][0][:120], x["page"][1][:160]))
    ok("Apr–Jun 2026 was filed: the quarter as filed differs from FinCom's working by" in x["tie"], "the register's tie-out says so (%s)" % x["tie"][:300])
    ok(any("This quarter was filed as QRMP; the client is now set to monthly — check the setting" in f for f in x["L1a"]) and any("This month was filed as a monthly return; the client is now set to QRMP — check the setting" in f for f in x["L1b"]), "the period's kind changed after filing: said both ways (%s, %s)" % (x["L1a"], x["L1b"]))

    print("30. the Input register's tie-out on a filed month that differs: shown as filed, by how much")
    x = E(pg, """async () => { %s resetAll(); rec().r3b = '2026-05-20'; dirty(); T4(); rmV('b1');
      S.tab = 'books'; S.booksTab = 'purch-register'; S.inregScope = 'month'; S.gstYm = '202604'; render(); await new Promise(q => setTimeout(q, 1500));
      const t = (document.querySelector('[data-purch-page=register] p.note') || {}).textContent || ''; back(); resetAll(); return t; }""" % R4)
    ok("Apr-2026 is shown as filed; FinCom's working differs by ₹-3,600.00" in x and "rules 42 and 43" not in x, "the month shown as filed; FinCom's working differs by 3,600 (%s)" % x[:300])

    print("31. open months exactly as staging-next 378086e58 (decisions, a date put right; fixtures/final_itc_open_months.*)")
    E(pg, "() => { S.tab = 'books'; S.booksTab = 'purch-reco'; render(); }"); pg.wait_for_timeout(800)
    got = E(pg, open(os.path.join(HERE, "fixtures", "final_itc_open_months.js")).read())
    want = json.load(open(os.path.join(HERE, "fixtures", "final_itc_open_months.json")))
    diffk = [k for k in want if json.dumps(want[k], sort_keys=True) != json.dumps(got.get(k), sort_keys=True)]
    ok(not diffk, "table 4, cash, JSON and each decision's effect of April and May as on staging-next (%s)" % diffk)
    # ---------------- the sixth review of d617ca841 (its probes h1, u, m2)
    print("32. a portal 3B against the latest date of the mark; the filing day; no date; a date in the future; undo; the audit line; MIS; the lock's words")
    x = E(pg, """async () => { %s const out = {}, g = '09AAACZ1234A1Z5', full = (c) => ({itc_elg: {itc_avl: [{ty: 'OTH', iamt: 0, camt: c, samt: c, csamt: 0}], itc_rev: [{ty: 'RUL', iamt: 0, camt: 180, samt: 180, csamt: 0}], itc_inelg: []}});
      const put = (json, at) => { b.filed3b = {[g + '|202604']: {gstin: g, ym: '202604', fetchedAt: at, json}}; dirty(); };
      const inf = () => { const x = GSTR.threeBm(M, reg).itcFiled; return x ? {note: x.note || '', fetch: !!x.fetch, needDate: !!x.needDate} : null; }, nT4 = () => Object.keys(b.reco2b).filter(k => k.startsWith('t4|09|202604|')).length;
      const ist = (d) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10), today = ist(new Date()), dmy = (d) => d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4);
      resetAll(); b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '20-05-2026'}}; dirty(); put(full(2000), '2026-05-21T05:00:00Z'); out.h1 = [T4()['4A5'], inf()];
      resetAll(); b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '20-05-2026'}}; dirty(); put(full(2000), '2026-05-20T12:30:00Z'); out.h2 = [T4()['4A5'], inf()];
      resetAll(); b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: dmy(today)}}; dirty(); put(full(2000), new Date().toISOString()); out.h2t = [T4()['4A5'], inf()];
      resetAll(); rec().r3b = '2099-01-05'; dirty(); put(full(2000), new Date().toISOString()); out.h3 = [T4()['4A5'], inf(), nT4(), fc()];
      resetAll(); rec().r3b = '2026-05-10'; b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: '25-05-2026'}}; dirty(); put(full(2000), '2026-05-15T05:00:00Z'); out.h4 = [T4()['4A5'], inf()];
      resetAll(); rec().r3b = '2026-05-10'; dirty(); put(full(2000), '2026-05-15T05:00:00Z'); out.h4b = [T4()['4A5'], inf()];
      resetAll(); rec().r3bArn = 'AA0904260000009'; dirty(); put(full(2000), '2026-06-15T05:00:00Z'); out.h5 = [T4()['4A5'], inf(), fc()];
      out.h5set = [ITCF.setFiledOn(reg, M, '2099-01-01'), ITCF.setFiledOn(reg, M, '2026-05-20'), (dirty(), T4()['4A5']), (inf() || {}).note, rec().r3b];
      // the seventh review (its probe x.js): an ARN beside a date typed by hand, or typed in the box, is still only typed
      resetAll(); rec().r3bArn = 'AA0904260000009'; dirty(); put(full(2000), '2026-05-15T05:00:00Z'); ITCF.setFiledOn(reg, M, '2026-05-10'); dirty(); out.xA = [T4()['4A5'], (inf() || {}).note];
      resetAll(); rec().r3bArn = 'AA0904260000009'; rec().r3bVia = ''; rec().r3b = '2026-05-10'; dirty(); put(full(2000), '2026-05-15T05:00:00Z'); out.xB = [T4()['4A5'], (inf() || {}).note];
      resetAll(); rec().r3bArn = 'AA0904260000009'; dirty(); { const acc = S.account; S.account = {me: {role: 'viewer'}}; try { out.xC = [ITCF.canChoose(), ITCF.setFiledOn(reg, M, '2026-05-20'), rec().r3b || '']; } finally { S.account = acc; } }
      resetAll(); b.portalFiled = {'09|r3b|202604': {arn: 'AA0904260000009', dof: ''}}; dirty(); put(full(2000), '2026-06-15T05:00:00Z'); out.h5b = [T4()['4A5'], inf(), fc()];
      resetAll(); put(full(2000), '2026-05-22T05:00:00Z'); out.h7 = GSTLock.why(reg, [M]);
      resetAll(); const yg = S.gstYm, rg = S.gstReg, tst = window.toast, said = []; window.toast = (m) => said.push(m); S.gstYm = M; S.gstReg = reg;
      try { gstfSet('r3b', '2099-02-01'); out.typed = [rec().r3b || '', said]; } finally { window.toast = tst; S.gstYm = yg; S.gstReg = rg; }
      // undo puts each figure back as it was: a mark off, marked again, today's held, undone - back to choose
      const F2 = () => ITCF.Freeze.all(reg, M).map(x => [tt(x.t4.other), x.off ? 'off:' + x.offWhy : 'on']);
      resetAll(); rec().r3b = '2026-05-20'; rec().r3bArn = 'AA1'; dirty(); T4(); GSTMark.clear(M, reg, 'r3b'); dirty(); T4(); rmV('b1');
      rec().r3b = '2026-06-02'; rec().r3bArn = 'AA2'; dirty(); T4(); out.u0 = [F2(), (inf() || {}).note, fc()];
      const sent = [], C = Cloud, o = {on: C.on, api: C.api, firm: C.st.firm, mfa: C.st.mfa}; C.on = () => true; C.st.firm = 'firm-x'; C.st.mfa = null; C.api = (path, opt) => { sent.push(opt && opt.body); return Promise.resolve({}); };
      try { ITCF.Freeze.again(reg, M); dirty(); T4(); ITCF.Freeze.undo(reg, M); dirty(); out.u1 = [F2(), fc()]; GSTMark.clear(M, reg, 'r3b'); }
      finally { C.on = o.on; C.api = o.api; C.st.firm = o.firm; C.st.mfa = o.mfa; }
      out.sent = sent.map(z => [z && z.what, z && z.detail]); back(); resetAll();
      // MIS: QRMP, the quarter filed; the report for Apr-May only: the months as worked out, labelled
      b.meta.to = '20260630'; b.gstSet = {'09': {filing: [{from: '202604', type: 'qrmp'}]}}; dirty(); const w0 = MIS.byReg('20260401', '20260531')[0] || {};
      GSTF.rec('202606', reg).r3b = '2026-07-20'; dirty(); T4('202606'); MIS.cache = {}; const w1 = MIS.byReg('20260401', '20260531')[0] || {}, w2 = MIS.byReg('20260401', '20260630')[0] || {};
      out.mis = [w0.gstPay, w1.gstPay, w1.qNotes || [], w2.qNotes || null];
      resetAll(); b.meta.to = '20260531'; dirty(); return out; }""" % R4)
    ok(x["h1"][0] == 4000, "the status list's date 20 May, fetched on the 21st: the 3B as filed (%s)" % x["h1"])
    ok(x["h2"][0] == 8280 and "was fetched on the filing day, so it may be the saved return — fetch it again" in x["h2"][1]["note"] and x["h2"][1]["fetch"], "fetched on the filing day, the day gone: not used, fetch it again (%s)" % x["h2"])
    ok(x["h2t"][0] == 8280 and "was fetched on the filing day — FinCom fetches it again tomorrow" in x["h2t"][1]["note"] and not x["h2t"][1]["fetch"], "filed and fetched today: not used, FinCom fetches it again tomorrow, no fetch button (%s)" % x["h2t"])
    ok(x["h3"][0] == 8280 and "the filing date 05-01-2099 is in the future — correct it" in x["h3"][1]["note"] and x["h3"][2] == 0 and any("in the future" in f for f in x["h3"][3]), "a filing date in the future: no figures held, listed to check (%s)" % x["h3"])
    ok(x["h4"][0] == 8280 and "was fetched before the return was filed (25-05-2026)" in x["h4"][1]["note"], "typed 10 May, the status list 25 May, fetched 15 May: the latest date (the list's) - the saved 3B refused (%s)" % x["h4"])
    ok(x["h4b"][0] == 8280 and "the filing date is only typed (10-05-2026)" in x["h4b"][1]["note"], "a typed date alone, fetched after it: not taken as the one filed, said (%s)" % x["h4b"])
    ok(x["h5"][0] == 8280 and x["h5"][1]["needDate"] and "the filing date isn't known — type the date the return was filed" in x["h5"][1]["note"] and not any("()" in f for f in x["h5"][2]), "an ARN with no date: the date asked for, never () (%s)" % x["h5"])
    ok(x["h5set"][0]["ok"] is False and "future" in x["h5set"][0]["why"] and x["h5set"][1]["ok"] and x["h5set"][4] == "2026-05-20" and x["h5set"][2] == 8280 and "the filing date is only typed (20-05-2026) — bring in the portal's list of returns filed, or the return's PDF" in x["h5set"][3], "the date typed there: one in the future refused; 20 May kept, but only typed: the 3B not taken as filed, said (%s)" % x["h5set"])
    ok(x["xA"][0] == 8280 and "the filing date is only typed (10-05-2026)" in (x["xA"][1] or ""), "x.js A: the helper's ARN, 10 May typed in the box, a 3B fetched 15 May: not taken as filed (%s)" % x["xA"])
    ok(x["xB"][0] == 8280 and "the filing date is only typed (10-05-2026)" in (x["xB"][1] or ""), "x.js B: an ARN and a date typed by hand, a 3B fetched 15 May: not taken as filed (%s)" % x["xB"])
    ok(x["xC"][0] is False and x["xC"][1]["ok"] is False and "owner or staff" in x["xC"][1]["why"] and x["xC"][2] == "", "a viewer may not type the filing date there (%s)" % x["xC"])
    ok(x["h5b"][0] == 8280 and x["h5b"][1]["needDate"] and not any("()" in f for f in x["h5b"][2]), "the status list with an ARN and no date: the date asked for (%s)" % x["h5b"])
    ok(any("A GSTR-3B for Apr-2026 was fetched from the portal — mark the month filed if it was" in w for w in (x["h7"] if isinstance(x["h7"], list) else [str(x["h7"])])), "a fetched 3B alone: the month held, said as fetched, not filed (%s)" % x["h7"])
    ok(x["typed"] == ["", ["A filing date can't be in the future."]], "a filing date typed in the future: refused, said (%s)" % x["typed"])
    ok(x["u0"][0] == [[8280, "off:unmarked"]] and any("choose1" in f for f in x["u0"][2]), "marked again after a mistaken mark: offered to choose (%s)" % x["u0"])
    ok(x["u1"][0] == [[8280, "off:unmarked"], [4680, "off:undone"]] and any("choose1" in f for f in x["u1"][1]), "hold today's then undo: the old figures back as they were (set aside), today's set aside - back to choose (%s)" % x["u1"])
    ch = [d for w, d in x["sent"] if w == "gst_filed_figures_chosen"]; mo = [d for w, d in x["sent"] if w == "gst_filed_mark_off"]
    ok(len(ch) == 2 and all(isinstance(d, str) and len(d) < 500 and d.startswith("reg 09 · Apr-2026 · ") and "4A5 " in d and "→" in d and "[object" not in d for d in ch) and "hold today's figures · 4A5 8,280.00→4,680.00" in ch[0] and " · undo · 4A5 4,680.00→8,280.00" in ch[1], "the audit trail: each choice one line of words, the figures before and after, under 500 characters (%s)" % ch)
    ok(mo and all(isinstance(d, str) and "[object" not in d and len(d) < 500 for d in mo), "the mark taken off: a line of words too (%s)" % mo)
    ok(x["mis"][1] == x["mis"][0] and x["mis"][2] == ["Apr–Jun 2026 was filed — month figures are FinCom's working"] and x["mis"][3] is None, "MIS for April–May of a filed quarter: the months as worked out, labelled; the whole quarter: no label (%s)" % x["mis"])

    print("10. the Purchase register, 5,000 bills more")
    x = E(pg, """async () => { const b = S.books, base = b.vouchers.find(v => v.id === 'b1'), t2 = b.twoBs['%s|042026'], vs = [], rows = [];
      for (let i = 0; i < 5000; i++) { const g = '09AAB' + String.fromCharCode(65 + (i %% 26)) + String(1000 + (i %% 900)).padStart(4, '0') + 'Q1Z' + (i %% 10);
        const v = JSON.parse(JSON.stringify(base)); v.id = 'x' + i; v.no = 'INV/' + i; v.gstin = g; v.party = 'Sup ' + (i %% 900); v.date = '202604' + String(1 + (i %% 28)).padStart(2, '0'); vs.push(v);
        if (i %% 5) rows.push(Object.assign({}, t2.rows[0], { no: v.no, noN: 'INV' + i, gstin: g, party: v.party.toUpperCase(), date: v.date, key: '042026|b2b|' + g + '|' + v.no + '|' + v.date })); }
      for (let k = 0; k < 900; k++) b.under['Sup ' + k] = 'Sundry Creditors';
      b.vouchers = b.vouchers.concat(vs); t2.rows = t2.rows.concat(rows); __R.dirty();
      S.inregScope = 'month'; S.tab = 'books'; S.booksTab = 'purch-register'; render(); await new Promise(r => setTimeout(r, 2500));
      const ts = []; for (let i = 0; i < 5; i++) { const t = performance.now(); render(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); ts.push(Math.round(performance.now() - t)); }
      return {ts, rows: document.querySelectorAll('[data-purch-page=register] table.bk-table tbody tr').length}; }""" % IB.CMP)
    ok(sorted(x["ts"])[2] < 500 and x["rows"] < 1000, "drawn again in %s ms (the middle one under 500; %d rows drawn, the rest as scrolled)" % (x["ts"], x["rows"]))
    br.close()

ok(not errors, "no error on the page (%s)" % errors[:3])
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
