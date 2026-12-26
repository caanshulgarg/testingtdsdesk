// node tests/run_gst_audit2.js - the GST audit of 26-Dec-2026 (next-fix-gst-audit), on the made-up books in
// tests/fixtures/books (EXPECTED.md), worked out by hand:
//   GST-02 rule 37(2) as amended by 19/2022-CT: credit on a bill unpaid 180 days is reversed in the 3B of the tax period
//          FOLLOWING the one day 180 falls in. NSL/112 of 08-May-2025: day 180 is 04-Nov-2025, so December 2025 (a QRMP
//          filer: the quarter after October-December, so March 2026's 3B). A period already filed decides by what is known
//          of how it was filed (GSTF.revOf: the real date, the bill keys kept as filed, an old kept copy, this version's
//          stamp, an old mark, else the old rule flagged unclear): never reversed twice, never dropped.
//   GST-03 Download Excel's GSTR-3B sheet: every cell the JSON's (GSTR.threeBJson), every month of both GSTINs, monthly
//          and QRMP; the 17(5) reversal in 4(B)(1), the typed 4(B)(2) and rule 37 in 4(B)(2), 4(D)(1), 4(D)(2); tax
//          payable from the cash (a quarter's after its PMT-06).
//   GST-04 "Purchases with no supplier GSTIN" leaves out reverse charge from the unregistered and imports.
//   GST-07 with no live rules, no 40% before 22-09-2025 (Books.slabsOn, taxRules().gstSlabsOn; snapOn and snapRate as before).
const fs = require("fs"), path = require("path"), vm = require("vm"), {load, HTML} = require("./harness");
const CACHE = require("./harness").FIXTURE_CACHE;
const NAMES = ["num", "r2", "xesc", "esc", "MONTHS", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "Books", "LedMaster", "Audit", "MIS", "Parties", "FS", "TDS", "Certs", "GSTR", "GSTAdv", "GSTRev", "GSTAmend", "GST2B", "INR", "NORM_CACHE", "normName", "normNameRaw", "nameSim", "GSTSet", "GSTF", "GSTQ", "choiceSplit", "choiceAcc", "choiceLegacy", "choiceDerive", "choiceRec", "choiceGet", "choiceUsable", "GSTMark", "gstfSet", "GSTLock", "GSTV", "GSTIN_RE", "GST_CHARS", "gstinCheckChar", "gstinValid"];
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
  // a period already filed decides by what is known of how it was filed (GSTF.revOf); the cloud reads the same records
  const R = (o) => { b.gstFiled = {"07": o}; }, NOV = () => J([r37("202511"), r37("202512"), r37("202601")]), IN_NOV = J([[9000, 9000], [0, 0], [0, 0]]), IN_DEC = J([[0, 0], [9000, 9000], [0, 0]]);
  R({"202511": {r3b: "2025-12-18"}});
  // a copy kept by the old version: November's 3B with the reversal, and no bill keys (snapOf did not keep them)
  fresh(); const OLD_SNAP = x.GSTF.snapOf(x.GSTR.threeB("202511", "07")); delete OLD_SNAP.r37.rev.keys;
  ok(NOV() === IN_NOV, "Nov-2025 marked filed by hand by the old version (a date, no stamp): reversed in November as filed, never again in December: " + NOV());
  R({"202511": {r3bArn: "AA0711250000001"}});
  ok(NOV() === IN_NOV, "an ARN with no date, marked by the old version: in November, not dropped: " + NOV());
  R({"202511": {r3b: "2025-12-18", snap: OLD_SNAP, snapAt: "2025-12-18T10:00:00Z", r37: "next"}});
  ok(NOV() === IN_NOV, "kept as filed by the old version (no bill keys), marked again since: the kept copy stands, November: " + NOV());
  R({"202511": {r3b: "2026-12-30", r37: "next"}});
  ok(NOV() === IN_DEC, "marked filed by this version (stamped): December: " + NOV());
  // the browser helper's ARN, no date, through GSTMark.set: stamped and kept with the bill keys (none in November)
  R({}); x.GSTMark.set("202511", "07", "r3b", "", "AA0711250000002", "helper");
  const nr = b.gstFiled["07"]["202511"];
  ok(nr.r37 === "next" && J(nr.snap.r37.rev.keys) === "[]" && !nr.snap.r37.rev.list && NOV() === IN_DEC, "an ARN with no date marked by this version (GSTMark.set): stamped, its kept copy has the bill keys ([]), reversed in December, not dropped: " + NOV());
  fresh(); x.GSTMark.set("202512", "07", "r3b", "", "AA0711250000003", "helper");
  ok(J(b.gstFiled["07"]["202512"].snap.r37.rev.keys) === J(["Nightjar Sound & Light Co|NSL/112"]), "December marked filed: its kept copy keeps NSL/112's key");
  b.gstFiled["07"]["202511"] = {r3b: "2025-12-18"};
  ok(NOV() === IN_DEC, "and with November then looking filed by the old version, the bill kept as reversed in December's filed 3B is not reversed again in November: " + NOV());
  x.GSTMark.clear("202511", "07", "r3b"); x.GSTMark.set("202511", "07", "r3b", "2026-12-30");
  ok(b.gstFiled["07"]["202511"].r37 === "next", "GSTMark.set stamps a date marked by this version");
  x.GSTMark.clear("202511", "07", "r3b");
  ok(!("r37" in b.gstFiled["07"]["202511"]), "GSTMark.clear takes the stamp off with the mark");
  // the real filing date decides first: filed on the portal before the release, marked here after it
  R({"202511": {r3b: "2027-01-10", r37: "next"}}); b.portalFiled = {"07|r3b|202511": {arn: "AA0711250000004", dof: "20-12-2025"}};
  ok(NOV() === IN_NOV, "filed on the portal on 20-12-2025 (the old version's figures), marked filed here after the release: November, not twice: " + NOV());
  R({}); b.portalFiled = {"07|r3b|202511": {arn: "AA0711250000005", dof: "05-01-2027"}};
  ok(NOV() === IN_DEC, "filed on the portal on 05-01-2027, after the release, with no FinCom record: December: " + NOV());
  // filed, and nothing says how (a 3B brought back from the portal only): the old rule, flagged
  b.portalFiled = {}; b.filed3b = {"07AAGCL4827M1Z3|202511": {fetchedAt: "2027-02-01T10:00:00Z"}};
  fresh(); const un = x.GSTR.threeB("202511", "07").r37;
  ok(NOV() === IN_NOV && J(un.unclear) === J(["202511"]), "filed with no FinCom record and no real date: November, as the old rule, and flagged unclear (" + J(un.unclear) + ")");
  fresh(); const un2 = x.GSTR.threeB("202512", "07").r37;
  ok(J(un2.unclear) === J(["202511"]) && un2.rev.cgst === 0, "and the note is on December's card too (" + J(un2.unclear) + "), with nothing reversed there");
  b.filed3b = {}; fresh();
  // the review of 557fe345e: each case the reviewer listed
  ctx.S.gstYm = "202511"; ctx.S.gstReg = "07"; ctx.saveBooks = () => {}; ctx.render = () => {};
  R({}); x.gstfSet("r3b", "2026-12-20");
  ok(b.gstFiled["07"]["202511"].r37 === "old-date" && NOV() === IN_NOV, "the true filing date typed by hand, 20-12-2026 (before the release, the old build's figures): stamped old, November, not reversed again in December: " + NOV());
  R({}); x.gstfSet("r3b", "2026-12-29");
  ok(b.gstFiled["07"]["202511"].r37 === "next" && NOV() === IN_DEC, "a filing date typed on or after the release: stamped next, December: " + NOV());
  R({"202511": {r37: "next"}}); fresh(); const apiSnap = x.GSTF.snapOf(x.GSTR.threeB("202511", "07"));
  R({"202511": {r3b: "2026-12-20", r3bArn: "AA0711250000006", r3bVia: "api", r37: "next", snap: apiSnap, snapAt: "2026-12-20T10:00:00Z"}});
  ok(J(apiSnap.r37.rev.keys) === "[]" && NOV() === IN_DEC, "filed through the GST API on 20-12-2026 (before the release) with this version's kept copy (no reversal in it): December, not dropped: " + NOV());
  R({"202511": {r3b: "2025-12-18", snap: OLD_SNAP, snapAt: "2025-12-18T10:00:00Z"}}); x.GSTMark.clear("202511", "07", "r3b");
  ok(b.gstFiled["07"]["202511"].r37 === "old-copy", "an old kept copy's mark taken off: the month stays old");
  fresh(); x.GSTMark.set("202511", "07", "r3b", "", "AA0711250000007", "helper");
  ok(b.gstFiled["07"]["202511"].r37 === "old-copy" && NOV() === IN_NOV, "and marked again (a copy kept afresh): still November, not moved to December: " + NOV());
  x.gstfSet("r3b", "2026-12-30");
  ok(b.gstFiled["07"]["202511"].r37 === "old-copy" && NOV() === IN_NOV, "a date typed afterwards never overwrites the old copy's stamp: November: " + NOV());
  R({"202511": {r3b: "2027-01-03", snap: OLD_SNAP, snapAt: "2025-12-18T10:00:00Z"}}); b.portalFiled = {"07|r3b|202511": {arn: "AA0711250000008", dof: "03-01-2027"}};
  ok(NOV() === IN_NOV, "the ship date slipped: an old build's filing with the portal's date after R37_RELEASE and an old kept copy: November: " + NOV());
  // the review of a840cc712: the portal's date of filing wins over this version's copy made by a later mark with no date
  R({}); b.portalFiled = {}; fresh(); x.GSTMark.set("202511", "07", "r3b", "", "AA0711250000011", "helper");
  ok(b.gstFiled["07"]["202511"].r37 === "next" && J(b.gstFiled["07"]["202511"].snap.r37.rev.keys) === "[]" && NOV() === IN_DEC, "filed on the portal with the old build's figures, marked here later with no date: this version's copy, without the bill (December, until the portal's date is known): " + NOV());
  b.portalFiled = {"07|r3b|202511": {arn: "AA0711250000011", dof: "20-12-2026"}};
  ok(NOV() === IN_NOV, "the portal's date of filing, 20-12-2026, then loads: it wins, the reversal stays in November: " + NOV());
  b.portalFiled = {};
  // a pre-release date typed by mistake, then corrected to a date after the release: the stamp follows the date
  R({}); x.gstfSet("r3b", "2026-12-02");
  const mis = b.gstFiled["07"]["202511"].r37; x.gstfSet("r3b", "2026-12-30");
  ok(mis === "old-date" && b.gstFiled["07"]["202511"].r37 === "next" && NOV() === IN_DEC, "a date mistyped before the release (old-date), corrected to 30-12-2026: next, December: " + NOV());
  R({}); b.portalFiled = {}; b.gstVault = [{reg: "07", form: "r3b", per: "202511", at: "2027-01-05T10:00:00Z", arn: "AA0711250000009"}];
  ok(NOV() === IN_DEC, "known only from a PDF with no date, uploaded after the release: December: " + NOV());
  b.gstVault = [{reg: "07", form: "r3b", per: "202511", at: "2026-12-01T10:00:00Z", arn: "AA0711250000010"}]; fresh();
  ok(NOV() === IN_NOV && J(x.GSTR.threeB("202511", "07").r37.unclear) === "[]", "uploaded before the release: November, and not unclear: " + NOV());
  b.gstVault = []; fresh();
  ok(J(x.GSTR.threeB("202512", "07").r37.unclear) === "[]", "nothing unclear otherwise");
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
    const u = k => (j.inter_sup || {})[k] || [], s32 = k => [u(k).reduce((a, z) => a + z.txval, 0), u(k).reduce((a, z) => a + z.iamt, 0), "", "", ""];
    return {"3.1(a)": f(s.osup_det), "3.1(b)": f(s.osup_zero), "3.1(c)": [s.osup_nil_exmp.txval, "", "", "", ""], "3.1(d)": f(s.isup_rev), "3.1(e)": [s.osup_nongst.txval, "", "", "", ""],
      "3.2 Inter-state to unregistered": s32("unreg_details"), "3.2 Inter-state to composition": s32("comp_details"), "3.2 Inter-state to UIN": s32("uin_details"),
      "4(A)(1)": f(ty(e.itc_avl, "IMPG"), ""), "4(A)(2)": f(ty(e.itc_avl, "IMPS"), ""), "4(A)(3)": f(ty(e.itc_avl, "ISRC"), ""), "4(A)(4)": f(ty(e.itc_avl, "ISD"), ""), "4(A)(5)": f(ty(e.itc_avl, "OTH"), ""),
      "4(B)(1)": f(ty(e.itc_rev, "RUL"), ""), "4(B)(2)": f(ty(e.itc_rev, "OTH"), ""), "4(C)": f(e.itc_net, ""), "4(D)(1)": f(ty(e.itc_inelg, "RUL"), ""), "4(D)(2)": f(ty(e.itc_inelg, "OTH"), ""),
      "5 From a supplier under composition scheme, exempt and nil rated": [j.inward_sup.isup_details[0].inter, j.inward_sup.isup_details[0].intra, "", "", ""], "5 Non GST supply": [j.inward_sup.isup_details[1].inter, j.inward_sup.isup_details[1].intra, "", "", ""],
      "5 Values of exempt, nil-rated and non-GST inward supplies": ["Inter-State supplies", "Intra-State supplies", "", "", ""],
      "Tax payable": ["", cash.igst, cash.cgst, cash.sgst, cash.cess]};
  };
  const near = (a, c) => a === c || (typeof a === "number" && typeof c === "number" && Math.abs(a - c) < 0.005);
  const compare = async (ym, reg, tag) => {
    const sh = await sheetOf(ym, reg); fresh(); const t = x.GSTR.threeB(ym, reg), j = x.GSTR.threeBJson(ym, reg, t), w = want(j, t), bad = [];
    Object.entries(w).forEach(([k, cells]) => {
      const rows = sh.filter(r => (String(r[0]) === k || String(r[0]).startsWith(k + " ")));
      if (rows.length !== 1) { bad.push(k + ": " + rows.length + " rows"); return; }
      cells.forEach((c, i) => { if (!near(rows[0][i + 1], c)) bad.push(k + "[" + i + "] " + J(rows[0][i + 1]) + " not " + J(c)); });
    });
    // and nothing else in the sheet but these rows, blank lines and the head
    const extra = sh.slice(1).filter(r => String(r[0]) && !Object.keys(w).some(k => (String(r[0]) === k || String(r[0]).startsWith(k + " "))));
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
  ok(x.Books.snapOn("20250801").includes(40) && x.Books.snapOn("20270101").includes(40), "Books.snapOn keeps GST_RATES on every date (a snap only ever adds rates)");
  ok(x.Books.snapRate(39.98, "20250801") === 40 && x.Books.snapRate(40.03, "20250801") === 40 && x.Books.snapRate(39.98, "20251001") === 40 && x.Books.snapRate(17.98, "20250801") === 18, "snapRate: a document of 01-08-2025 at about 40% still snaps to 40% as before");
  ok(!x.Books.slabsOn("20250801").includes(40) && x.Books.slabsOn("20251001").includes(40), "Books.slabsOn the same");
  const {taxRules} = await import(path.join(__dirname, "..", "server", "_shared", "taxrules.js"));
  const T = taxRules(() => null);
  ok(!T.gstSlabsOn("2025-08-01").includes(40) && T.gstSlabsOn("2025-08-01").includes(28) && T.gstSlabsOn("2025-10-01").includes(40), "taxRules().gstSlabsOn with no rules: no 40% before 22-09-2025, 40% after");
  function r2(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }

  console.log("\n" + (fails ? fails + " FAILED" : "all passed")); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("  FAIL " + (e.stack || e)); process.exit(1); });
