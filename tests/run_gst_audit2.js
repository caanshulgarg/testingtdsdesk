// node tests/run_gst_audit2.js - the GST audit of 26-Dec-2026 (next-fix-gst-audit), on the made-up books in
// tests/fixtures/books (EXPECTED.md), worked out by hand:
//   GST-02 rule 37(2) as amended by 19/2022-CT: credit on a bill unpaid 180 days is reversed in the 3B of the tax period
//          FOLLOWING the one day 180 falls in. NSL/112 of 08-May-2025: day 180 is 04-Nov-2025, so December 2025 (a QRMP
//          filer: the quarter after October-December, so March 2026's 3B). A month whose 3B was filed before the change
//          (Books.R37_NEXT) keeps the reversal it was filed with, and the month after does not reverse it again.
//   GST-03 Download Excel's GSTR-3B sheet: every cell the JSON's (GSTR.threeBJson), every month of both GSTINs, monthly
//          and QRMP; the 17(5) reversal in 4(B)(1), the typed 4(B)(2) and rule 37 in 4(B)(2), 4(D)(1), 4(D)(2); tax
//          payable from the cash (a quarter's after its PMT-06).
//   GST-04 "Purchases with no supplier GSTIN" leaves out reverse charge from the unregistered and imports.
//   GST-07 with no live rules, no 40% before 22-09-2025 (Books.snapOn / snapRate, taxRules().gstSlabsOn).
const fs = require("fs"), path = require("path"), vm = require("vm"), {load, HTML} = require("./harness");
const CACHE = require("./harness").FIXTURE_CACHE;
const NAMES = ["num", "r2", "xesc", "esc", "MONTHS", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "Books", "LedMaster", "Audit", "MIS", "Parties", "FS", "TDS", "Certs", "GSTR", "GSTAdv", "GSTRev", "GSTAmend", "GST2B", "INR", "NORM_CACHE", "normName", "normNameRaw", "nameSim", "GSTSet", "GSTF", "GSTQ", "choiceSplit", "choiceAcc", "choiceLegacy", "choiceDerive", "choiceRec", "choiceGet", "choiceUsable", "GSTIN_RE", "GST_CHARS", "gstinCheckChar", "gstinValid"];
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = JSON.stringify;
(async () => {
  const {ctx, x} = load(HTML, NAMES); require("./harness").withItc(ctx);
  const b = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  const ms = await x.Books.importMasters(await fs.openAsBlob(path.join(require("./harness").FIXTURE_DIR, "Master.xml")));
  Object.assign(b, {ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, gstins: ms.gstins, pans: ms.pans, states: ms.states, challans: [], alloc: {}});
  b.map = x.Books.mapLedgers(b.vouchers, {}); ctx.S.books = b; ctx.S.coId = "t";
  ctx.S.companies = {t: {id: "t", name: "Larkspur Fixture Events Private Limited", gstin: "07AAGCL4827M1Z3", choices: {advGst: {value: "on", state: "confirmed", by: "test", at: "2026-10-22T00:00:00Z"}}}};
  ctx.CO = () => ctx.S.companies.t;
  x.LedMaster.refresh(b);
  const fresh = () => { x.GSTR._carry = null; x.GSTF._bills = null; x.GSTF._owe = null; };
  const r37 = (ym) => { fresh(); const t = x.GSTR.threeB(ym, "07"); return t.r37 ? [t.r37.rev.cgst, t.r37.rev.sgst] : null; };

  console.log("GST-02 rule 37: reversed in the period after day 180");
  b.rule37On = {"07": true};
  ok(J(r37("202511")) === J([0, 0]), "Nov-2025 (day 180, 04-Nov-2025, falls in it): nothing reversed yet: " + J(r37("202511")));
  ok(J(r37("202512")) === J([9000, 9000]), "Dec-2025, the month after: half of NSL/112's credit, CGST 9,000 and SGST 9,000: " + J(r37("202512")));
  ok(J(r37("202601")) === J([0, 0]), "Jan-2026: not reversed again");
  // November filed before the change, with the reversal: it keeps it, and December does not reverse it again
  b.gstFiled = {"07": {"202511": {r3b: "2025-12-18"}}};
  ok(J(r37("202511")) === J([9000, 9000]) && J(r37("202512")) === J([0, 0]), "Nov-2025's 3B filed on 18-Dec-2025 (before the change): reversed in November as filed, not again in December: " + J([r37("202511"), r37("202512")]));
  b.gstFiled = {"07": {"202511": {r3bArn: "AA0711250000001"}}};
  ok(J(r37("202511")) === J([9000, 9000]) && J(r37("202512")) === J([0, 0]), "filed with an ARN and no date: taken as filed before the change");
  b.gstFiled = {"07": {"202511": {r3b: "2027-01-05"}}};
  ok(J(r37("202511")) === J([0, 0]) && J(r37("202512")) === J([9000, 9000]), "filed after the change (05-Jan-2027): November has none, December reverses");
  b.gstFiled = {};
  // QRMP from October 2025: day 180 in October-December, so the quarter after (January-March 2026)
  b.gstSet = {"07": {filing: [{type: "qrmp", from: "202510"}]}};
  fresh(); const q4 = x.GSTR.threeB("202512", "07"), q1 = x.GSTR.threeB("202603", "07");
  ok(q4.quarter && q4.r37.rev.cgst === 0 && q1.quarter && q1.r37.rev.cgst === 9000 && q1.r37.rev.sgst === 9000, "QRMP: not in the October-December 3B (" + q4.r37.rev.cgst + "), in January-March's (" + q1.r37.rev.cgst + ")");
  b.gstSet = {};

  console.log("GST-03 the GSTR-3B sheet of Download Excel = the JSON");
  const xl = {console}; vm.createContext(xl); vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "xlsx.js"), "utf8") + ";globalThis.__X = XLSX;", xl);
  ctx.XLSX = xl.__X; ctx.window = {XLSX: xl.__X}; ctx.ensureXlsx = async () => {}; let saved = null; ctx.saveFile = (n, blob) => { saved = blob; };
  ctx.Blob = class { constructor(parts){ this.parts = parts; } };
  const sheetOf = async (ym, reg) => { saved = null; fresh(); await x.GSTR.toExcel(ym, reg); const wb = xl.__X.read(saved.parts[0], {type: "array"}); return xl.__X.utils.sheet_to_json(wb.Sheets["GSTR-3B"], {header: 1, defval: ""}); };
  // what each row of the sheet must say, from the JSON (and the cash to pay)
  const want = (j, t) => {
    const s = j.sup_details, ty = (l, k) => (l || []).find(z => z.ty === k) || {}, e = j.itc_elg, cash = t.quarter ? t.cashAfter : t.pay.cash;
    const f = (o, tx) => [tx === undefined ? o.txval : tx, o.iamt, o.camt, o.samt, o.csamt];
    const u = (j.inter_sup || {}).unreg_details || [];
    return {"3.1(a)": f(s.osup_det), "3.1(b)": f(s.osup_zero), "3.1(c)": [s.osup_nil_exmp.txval, "", "", "", ""], "3.1(d)": f(s.isup_rev), "3.1(e)": [s.osup_nongst.txval, "", "", "", ""],
      "3.2": [u.reduce((a, z) => a + z.txval, 0), u.reduce((a, z) => a + z.iamt, 0), "", "", ""],
      "4(A)(1)": f(ty(e.itc_avl, "IMPG"), ""), "4(A)(2)": f(ty(e.itc_avl, "IMPS"), ""), "4(A)(3)": f(ty(e.itc_avl, "ISRC"), ""), "4(A)(4)": f(ty(e.itc_avl, "ISD"), ""), "4(A)(5)": f(ty(e.itc_avl, "OTH"), ""),
      "4(B)(1)": f(ty(e.itc_rev, "RUL"), ""), "4(B)(2)": f(ty(e.itc_rev, "OTH"), ""), "4(C)": f(e.itc_net, ""), "4(D)(1)": f(ty(e.itc_inelg, "RUL"), ""), "4(D)(2)": f(ty(e.itc_inelg, "OTH"), ""),
      "5 GST": [j.inward_sup.isup_details[0].inter, j.inward_sup.isup_details[0].intra, "", "", ""], "5 non-GST": [j.inward_sup.isup_details[1].inter, j.inward_sup.isup_details[1].intra, "", "", ""],
      "Tax payable": ["", cash.igst, cash.cgst, cash.sgst, cash.cess]};
  };
  const near = (a, c) => a === c || (typeof a === "number" && typeof c === "number" && Math.abs(a - c) < 0.005);
  const compare = async (ym, reg, tag) => {
    const sh = await sheetOf(ym, reg); fresh(); const t = x.GSTR.threeB(ym, reg), j = x.GSTR.threeBJson(ym, reg, t), w = want(j, t), bad = [];
    Object.entries(w).forEach(([k, cells]) => {
      const rows = sh.filter(r => String(r[0]).startsWith(k + " "));
      if (rows.length !== 1) { bad.push(k + ": " + rows.length + " rows"); return; }
      cells.forEach((c, i) => { if (!near(rows[0][i + 1], c)) bad.push(k + "[" + i + "] " + J(rows[0][i + 1]) + " not " + J(c)); });
    });
    // and nothing else in the sheet but these rows, blank lines and the head
    const extra = sh.slice(1).filter(r => String(r[0]) && !Object.keys(w).some(k => String(r[0]).startsWith(k + " ")));
    if (extra.length) bad.push("rows not in the JSON: " + extra.map(r => r[0]).join("; "));
    return bad.length ? [tag + " " + ym + " " + reg + ": " + bad.slice(0, 4).join(" | ")] : [];
  };
  // the cases the audit named, put on the fixture: a bill blocked under 17(5), a figure typed in 4(B)(2), one in 4(D)(1),
  // rule 37 on
  const bill = b.vouchers.find(v => v.ref === "NSL/112"), keepFlag = bill.ineligibleFlag;
  bill.ineligibleFlag = true; b.gst3b = {"07|202512": {rev2: {cgst: 500, sgst: 500}, reclaim: {cgst: 100, sgst: 100}}}; b.rule37On = {"07": true};
  const months = x.GSTR.months();
  let bad = [];
  for (const reg of ["07", "09"]) for (const ym of months) bad = bad.concat(await compare(ym, reg, "monthly"));
  ok(!bad.length, "every month of 07 and 09 (" + months.length + " months each), monthly: every cell the JSON's" + (bad.length ? "; " + bad.slice(0, 3).join(" || ") : ""));
  { fresh(); const t = x.GSTR.threeB("202512", "07"), sh = await sheetOf("202512", "07"), row = k => sh.find(r => String(r[0]).startsWith(k + " ")) || [];
    ok(row("4(B)(2)")[3] === r2(500 + 9000) && row("4(D)(1)")[3] === 100, "Dec-2025, 07: typed 500 + rule 37 9,000 in 4(B)(2) (" + row("4(B)(2)")[3] + "), 4(D)(1) 100 (" + row("4(D)(1)")[3] + ")");
    fresh(); const tm = x.GSTR.threeB("202505", "07"), sm = await sheetOf("202505", "07"), rm = k => sm.find(r => String(r[0]).startsWith(k + " ")) || [];
    ok(tm.blocked.cgst > 0 && rm("4(B)(1)")[3] === tm.rev1.cgst && rm("4(B)(1)")[3] >= tm.blocked.cgst && !rm("4(B)(2)")[3], "May-2025, 07: NSL/112 blocked under 17(5): its credit reversed in 4(B)(1) (" + rm("4(B)(1)")[3] + "), not 4(B)(2)");
    const a = row("4(A)(1)"), sum = h => ["4(A)(1)", "4(A)(2)", "4(A)(3)", "4(A)(4)", "4(A)(5)"].reduce((s, k) => s + row(k)[h], 0) - row("4(B)(1)")[h] - row("4(B)(2)")[h];
    ok(a.length && [2, 3, 4, 5].every(h => Math.abs(sum(h) - row("4(C)")[h]) < 0.005), "and its own rows add up: 4(A) less 4(B) is 4(C)"); }
  b.gstSet = {"07": {filing: [{type: "qrmp", from: "202510"}]}, "09": {filing: [{type: "qrmp", from: "202504"}]}};
  b.gstFiled = {"07": {"202601": {pmt06: {igst: 0, cgst: 1000, sgst: 1000, cess: 0}}}};
  bad = [];
  for (const reg of ["07", "09"]) for (const ym of months.filter(m => x.GSTSet.isQEnd(m) && x.GSTSet.typeOf(m, reg) === "qrmp")) bad = bad.concat(await compare(ym, reg, "QRMP"));
  ok(!bad.length, "every QRMP quarter of 07 and 09: every cell the JSON's, tax payable after PMT-06" + (bad.length ? "; " + bad.slice(0, 3).join(" || ") : ""));
  { fresh(); const t = x.GSTR.threeB("202603", "07"), sh = await sheetOf("202603", "07"), p = sh.find(r => String(r[0]).startsWith("Tax payable ")) || [];
    ok(t.quarter && [p[2], p[3], p[4], p[5]].every(v => typeof v === "number") && p[3] === t.cashAfter.cgst, "QRMP: tax payable is filled in (CGST " + p[3] + ", after PMT-06 " + t.pmt.cgst + ")"); }
  b.gstSet = {}; b.gstFiled = {}; b.gst3b = {}; b.rule37On = {}; bill.ineligibleFlag = keepFlag;

  console.log("GST-04 supplier GSTIN missing");
  fresh();
  const chk = x.GSTR.checks("202603", "07"), miss = chk.find(c => c.what === "Purchases with no supplier GSTIN");
  ok(!miss, "Mar-2026, 07: the advocate and the rent, reverse charge from the unregistered: not \"to fix\"" + (miss ? " (" + miss.n + ": " + miss.all.map(r => r.party).join(", ") + ")" : ""));
  const imp = b.vouchers.find(v => v.ref === "NSL/112"), keep = {gstin: imp.gstin, gstins: b.gstins};
  b.gstins = Object.assign({}, b.gstins, {[imp.party]: ""}); imp.gstin = "";
  fresh(); const one = x.GSTR.checks("202505", "07").find(c => c.what === "Purchases with no supplier GSTIN");
  ok(one && one.all.some(r => r.party === imp.party), "a bill (not reverse charge) with tax and no GSTIN still is");
  const isImp = x.Books.isImport; x.Books.isImport = v => v === imp || isImp.call(x.Books, v);
  fresh(); const two = x.GSTR.checks("202505", "07").find(c => c.what === "Purchases with no supplier GSTIN");
  ok(!two || !two.all.some(r => r.party === imp.party), "an import with no GSTIN is not");
  x.Books.isImport = isImp; imp.gstin = keep.gstin; b.gstins = keep.gstins;

  console.log("GST-07 the built-in rates, with no live rules");
  ok(!x.Books.snapOn("20250801").includes(40) && x.Books.snapOn("20250922").includes(40) && x.Books.snapOn("20270101").includes(40), "Books.snapOn: no 40% on 01-08-2025; 40% from 22-09-2025");
  ok(x.Books.snapRate(39.98, "20250801") === 39.98 && x.Books.snapRate(39.98, "20251001") === 40 && x.Books.snapRate(17.98, "20250801") === 18, "snapRate: 39.98% on 01-08-2025 stays; on 01-10-2025 it is 40%");
  ok(!x.Books.slabsOn("20250801").includes(40) && x.Books.slabsOn("20251001").includes(40), "Books.slabsOn the same");
  const {taxRules} = await import(path.join(__dirname, "..", "server", "_shared", "taxrules.js"));
  const T = taxRules(() => null);
  ok(!T.gstSlabsOn("2025-08-01").includes(40) && T.gstSlabsOn("2025-08-01").includes(28) && T.gstSlabsOn("2025-10-01").includes(40), "taxRules().gstSlabsOn with no rules: no 40% before 22-09-2025, 40% after");
  function r2(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }

  console.log("\n" + (fails ? fails + " FAILED" : "all passed")); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("  FAIL " + (e.stack || e)); process.exit(1); });
