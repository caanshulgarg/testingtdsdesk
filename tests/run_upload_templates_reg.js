// node run_upload_templates_reg.js - FinCom's own sales and purchase register formats on the register engine
// (app/src/lib/upTemplates.js, app/src/lib/registers.js; the owner, 17-Dec-2026: "give a format in which we can upload
// payroll, sales and purchase sheets, plus the system which is running to match will stay"). Made-up data only. Each
// format is made by ExcelJS (assets/exceljs.min.js, as the page makes it), filled in, and read back as an upload:
//   1. downloaded, filled, uploaded: the workbook's data sheet taken by its hidden marker (no "Which worksheet?"), a
//      format FinCom knows (no mapping step, no AI), every figure read; an invoice of two rows one invoice
//   2. the checks are every sheet's: taxable + GST = total to the paisa (a round-off up to ₹1 said), a wrong total said
//   3. the upload itself (SheetImport.start): straight to the checks, the panel's words; the example row left out and said
//   4. a column taken out or renamed: read by the matching as before (a saved format, or the mapping step), with a plain
//      note why; any other sheet: no note, as before; the other register's format on this page: said
const fs = require("fs"), path = require("path"), vm = require("vm");
const {load, HTML} = require("./harness");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NAMES = ["num", "r2", "fpHash", "GST_STATES", "SALES_RATES", "salesRatesOn", "salesSnapOn", "stateOfGstin", "GSTIN_RE", "NORM_CACHE", "normNameRaw", "normName", "normInv", "money", "INR", "MONTHS", "toIsoDate", "Market", "GST2B", "GSTAmend", "VR", "isSheetFile",
  "GST_CHARS", "gstinCheckChar", "gstinValid", "GST_ALL_RATES", "salesItemHeads", "salesRateFit", "salesRateSnap", "xlsxBook", "xlsxRows"];
const h = load(HTML, NAMES), C = h.ctx;
C.window = C;
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "xlsx.js"), "utf8"), C);
const lib = (f) => fs.readFileSync(path.join(__dirname, "..", "app", "src", "lib", f), "utf8");
vm.runInContext(lib("layoutKeys.js").replace(/^export default .*$/gm, "").replace(/^export /gm, ""), C);
// FinCom's formats: as the engine finds them in the page (its import), here on globalThis.UpTemplates
vm.runInContext("var UpTemplates = (function(){ " + lib("upTemplates.js").replace(/^export (const|function|async function) (\w+)/gm, (m, k, n) => k + " " + n).replace(/^export /gm, "") +
  "\n return {recognise, registerFmt, markerOf, dataSheet, isMarker, dropExample, makeBook, headsOf, COLS}; })();", C);
vm.runInContext(lib("registers.js").replace(/^import .*$/gm, ""), C);
const F = C.SheetFmt, T = C.UpTemplates, ExcelJS = require(path.join(__dirname, "..", "assets", "exceljs.min.js"));
const co = {id: "c1", name: "ZZ Made Up Client", gstin: "27AAFCZ9999K1Z5", sheetFormats: []};
C.CO = () => co; C.S = {coId: "c1", firm: {sheetFormats: []}}; C.ensureXlsx = async () => {};

// the format made, filled (rows: {heading: value}), saved and given to the engine as an uploaded file
// (made in this realm, as the page makes it: ExcelJS tells an array or a date by this realm's own)
let M = null;
async function upload(side, rows, o = {}){
  M = M || await import(path.join(__dirname, "..", "app", "src", "lib", "upTemplates.js"));
  const wb = M.makeBook(ExcelJS, side, {});
  const ws = wb.getWorksheet(1), H = T.headsOf(side);
  if (rows) rows.forEach((r, i) => H.forEach((k, j) => { ws.getRow(i + 2).getCell(j + 1).value = r[k] === undefined ? null : r[k]; }));
  if (o.edit) o.edit(ws, H);
  const buf = await wb.xlsx.writeBuffer();
  return {name: "made-up " + side + ".xlsx", type: "", arrayBuffer: async () => buf};
}
const D = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const sale = (no, party, gstin, pos, taxable, rate, x = {}) => Object.assign({"Invoice date": D(2026, 10, 7), "Invoice no.": no, "Document type": "Invoice", "Customer name": party, "Customer GSTIN": gstin, "Place of supply": pos,
  "HSN / SAC": "8471", "Quantity": 1, "Taxable value": taxable, "GST rate %": rate, "IGST": 0, "CGST": 0, "SGST / UTGST": 0, "Cess": 0}, x);
const SALES = [
  sale("ZS/101", "Made Up Traders", "27AAFCM1234K1ZI", "27-Maharashtra", 10000, 18, {"CGST": 900, "SGST / UTGST": 900, "Invoice total": 11800}),
  // one invoice on two rows at two rates
  sale("ZS/102", "Sample Retail LLP", "29AABCR5678L1ZN", "29-Karnataka", 5000, 18, {"IGST": 900, "Invoice total": 7244}),
  sale("ZS/102", "Sample Retail LLP", "29AABCR5678L1ZN", "29-Karnataka", 1200, 12, {"IGST": 144, "HSN / SAC": "8473", "Invoice total": 7244}),
  // a round-off of 40 paise
  sale("ZS/103", "Cash Customer", "", "27-Maharashtra", 999.66, 18, {"CGST": 89.97, "SGST / UTGST": 89.97, "Invoice total": 1180}),
  // a credit note against ZS/101
  sale("ZS/CN/1", "Made Up Traders", "27AAFCM1234K1ZI", "27-Maharashtra", 1000, 18, {"Document type": "Credit note", "Against invoice no.": "ZS/101", "CGST": 90, "SGST / UTGST": 90, "Invoice total": 1180}),
];
(async () => {
  console.log("1. sales: downloaded, filled, uploaded");
  const f1 = await upload("sales", SALES);
  const r1 = await F.read(f1);
  ok(r1.kind === "grid" && r1.sheet === "Sales" && !r1.sheets && r1.fincom && r1.fincom.kind === "sales", "the workbook's Sales sheet, by its hidden marker: no worksheet to choose (" + [r1.sheet, !!r1.sheets] + ")");
  const hi = F.head(r1.grid), head = r1.grid[hi].map(String);
  const found = F.find(head, r1.sheet, "c1", "sales");
  ok(found && found.how === "builtin" && found.fmt.builtin === "fincom" && found.fmt.name === "FinCom’s sales register format", "FinCom's own format: known by its columns, nothing to match, no AI");
  const docs = F.apply(found.fmt, r1.grid, hi, co, "sales"), by = (n) => docs.find((d) => d.no === n) || {};
  ok(docs.length === 4 && docs.skipped.length === 0, "4 documents from 5 rows (" + docs.map((d) => d.no + ":" + d.lines) + ")");
  const a = by("ZS/101");
  ok(a.date === "2026-10-07" && a.party === "Made Up Traders" && a.gstin === "27AAFCM1234K1ZI" && a.pos === "27" && a.taxable === 10000 && a.cgst === 900 && a.sgst === 900 && a.total === 11800 && a.hsn === "8471" && a.check.ok,
    "every field in its place: date, party, GSTIN, place of supply 27, taxable, CGST, SGST, total, HSN (" + JSON.stringify([a.date, a.pos, a.taxable, a.cgst, a.total, a.hsn]) + ")");
  const b = by("ZS/102");
  ok(b.lines === 2 && b.taxable === 6200 && b.igst === 1044 && b.total === 7244 && b.check.ok && (b.items || []).length === 2 && b.pos === "29", "an invoice on two rows at 18% and 12% is one invoice, a line a rate: 6,200 + 1,044 = 7,244, its total on each row taken once (" + JSON.stringify([b.lines, b.taxable, b.igst, b.total, b.check, b.items, b.pos]) + ")");
  ok(by("ZS/103").check.ok && by("ZS/103").check.roundOff === 0.4, "a round-off up to ₹1 is said as round-off (0.40)");
  const cn = by("ZS/CN/1");
  ok(cn.note === "credit" && cn.against === "ZS/101" && cn.total === -1180 && cn.check.ok, "the credit note, against ZS/101, negative as every sheet's");

  ok(T.COLS.sales.concat(T.COLS.purchase).filter((c) => c.f === "gstin").every((c) => C.gstinValid(c.ex)), "the example GSTINs are made up but well formed (their check character right)");
  console.log("2. the checks are every sheet's");
  const f2 = await upload("sales", [sale("ZS/104", "Made Up Traders", "27AAFCM1234K1ZI", "27-Maharashtra", 10000, 18, {"CGST": 900, "SGST / UTGST": 900, "Invoice total": 12000})]);
  const r2 = await F.read(f2), d2 = F.apply(F.find(r2.grid[0].map(String), "Sales", "c1", "sales").fmt, r2.grid, 0, co, "sales");
  ok(!d2[0].check.ok && /not the total 12000.00/.test(d2[0].check.text), "a total ₹200 off is said, never posted as it is: " + d2[0].check.text);
  const f2b = await upload("sales", [sale("ZS/105", "X", "", "27-Maharashtra", 100, 18, {"Invoice date": D(2016, 1, 1), "CGST": 9, "SGST / UTGST": 9, "Invoice total": 118})]);
  const r2b = await F.read(f2b), d2b = F.apply(F.find(r2b.grid[0].map(String), "Sales", "c1", "sales").fmt, r2b.grid, 0, co, "sales");
  ok(/before GST began/.test(d2b[0].hold || ""), "a date before GST is held, as on any sheet");

  console.log("3. the upload on Sales and Purchase: straight to the checks");
  const run = async (file, side) => {
    const seen = [];
    C.render = () => {}; C.openDetail = () => {}; C.paintTurn = async () => {};
    C.SheetImport.check = function(){ const st = this.st(); st.step = "check"; seen.push("check"); };
    C.SheetImport.askAi = async function(st){ seen.push("ai"); st.step = "map"; };
    await C.SheetImport.start([file], side);
    return {st: C.S.sheetImp, seen};
  };
  let u = await run(await upload("sales", SALES), "sales");
  ok(u.st.step === "check" && u.st.how === "fincom" && u.seen.join() === "check" && u.st.docs.length === 4 && !u.st.fincomNote, "Sales: read and on to the checks; no mapping step, no AI (" + [u.st.step, u.st.how, u.seen] + ")");
  // the example row left as it came
  u = await run(await upload("sales", null), "sales");
  ok(u.st.step === "check" && u.st.docs.length === 0 && /example row/.test(u.st.fincomNote || ""), "the example row left as it came is left out, and said: " + u.st.fincomNote);
  u = await run(await upload("sales", [SALES[0]], {edit: (ws) => { ws.getRow(3).values = ws.getRow(2).values; }}), "sales");
  ok(u.st.docs.length === 1, "an invoice like the example but filled in by the person is never left out (" + u.st.docs.length + ")");
  // purchase
  const bill = (no, x = {}) => Object.assign({"Bill date": D(2026, 10, 3), "Bill no.": no, "Document type": "Bill", "Supplier name": "Sample Stationers", "Supplier GSTIN": "29AABCR5678L1ZN", "Place of supply": "27-Maharashtra",
    "Purchase / expense ledger in Tally": "Printing & Stationery", "HSN / SAC": "4820", "Quantity": 10, "Taxable value": 4000, "GST rate %": 12, "IGST": 480, "CGST": 0, "SGST / UTGST": 0, "Cess": 0, "Bill total": 4480,
    "Reverse charge (Y/N)": "N", "ITC available (Y/N)": "Y"}, x);
  u = await run(await upload("purchase", [bill("SS/77"), bill("SS/78", {"Reverse charge (Y/N)": "Y", "ITC available (Y/N)": "N"})]), "purchase");
  const p1 = (u.st.docs || []).find((d) => d.no === "SS/77") || {}, p2 = (u.st.docs || []).find((d) => d.no === "SS/78") || {};
  ok(u.st.step === "check" && u.st.how === "fincom" && u.seen.join() === "check" && u.st.docs.length === 2, "Purchase: read and on to the checks; no mapping step, no AI");
  ok(p1.party === "Sample Stationers" && p1.sledger === "Printing & Stationery" && p1.igst === 480 && p1.total === 4480 && p1.check.ok && !p1.rcm && !p1.itc, "every field in its place, the expense ledger with it");
  ok(p2.rcm === true && p2.itc && p2.itc.available === false, "reverse charge Y and ITC N are read");
  // the other register's format on this page
  u = await run(await upload("purchase", [bill("SS/79")]), "sales");
  ok(u.st.step === "error" && /FinCom's purchase register format: upload it on Purchase/.test(u.st.err), "the purchase format uploaded on Sales: said, nothing read: " + u.st.err);

  console.log("4. a column taken out or renamed: the matching as before, with a note");
  const drop = (name) => ({edit: (ws, H) => { ws.spliceColumns(H.indexOf(name) + 1, 1); }});
  u = await run(await upload("sales", SALES, drop("Our GSTIN")), "sales");
  ok(u.st.how !== "fincom" && u.seen.includes("ai") && /no column “Our GSTIN”/.test(u.st.fincomNote) && /read by matching/.test(u.st.fincomNote), "a column taken out: the matching (the AI asked once, as for any new layout), the note says which: " + u.st.fincomNote);
  const rename = {edit: (ws, H) => { ws.getRow(1).getCell(H.indexOf("Invoice total") + 1).value = "Grand Total"; }};
  u = await run(await upload("sales", SALES, rename), "sales");
  ok(u.st.how !== "fincom" && /no column “Invoice total”/.test(u.st.fincomNote) && /“Grand Total”/.test(u.st.fincomNote), "a column renamed: both names said: " + u.st.fincomNote);
  // the client saved its own format for that renamed sheet: read by it, as before (and the note still says why)
  const hd = T.headsOf("sales").map((x) => (x === "Invoice total" ? "Grand Total" : x)), map = {};
  T.COLS.sales.forEach((c) => { map[c.f] = F.norm(c.h === "Invoice total" ? "Grand Total" : c.h); });
  co.sheetFormats = [{id: "sfR", name: "Renamed", side: "sales", fp: F.fingerprint(hd, "Sales"), cols: hd.length, headers: hd.map((x) => F.norm(x)), map, transforms: {date: "dmy", groupByNo: true}, at: "2026-12-01", v: 2}];
  u = await run(await upload("sales", SALES, rename), "sales");
  ok(u.st.how === "known" && u.st.fmt.id === "sfR" && u.st.docs.length === 4 && u.st.fincomNote, "… and once saved, read by the saved format as before (" + u.st.how + ")");
  co.sheetFormats = [];
  // any other sheet: as before, no note
  const plain = {name: "other.csv", type: "text/csv", text: async () => "Date,Bill No,Party,GSTIN,Taxable,IGST,Total\n07/10/2026,A1,Someone,,100,18,118\n"};
  u = await run(plain, "purchase");
  ok(u.seen.includes("ai") && !u.st.fincomNote, "any other sheet: the matching as before, no note");

  console.log("5. review of 43de28ddc");
  // the invoice number column renamed: never read by the generic GST sales register rule (it drops the ledgers and Our
  // GSTIN); the matching the note promises
  const renNo = {edit: (ws, H) => { ws.getRow(1).getCell(H.indexOf("Invoice no.") + 1).value = "Invoice number"; }};
  const rn = await F.read(await upload("sales", SALES, renNo)), rh = rn.grid[F.head(rn.grid)].map(String);
  ok(!F.builtin(rh, "sales") && !(F.find(rh, "Sales", "c1", "sales") || {fmt: {}}).fmt.builtin, "“Invoice number” for “Invoice no.”: no built-in rule takes it");
  u = await run(await upload("sales", SALES, renNo), "sales");
  ok(u.st.how !== "builtin" && u.seen.includes("ai") && /no column “Invoice no.”/.test(u.st.fincomNote || ""), "… it goes to the matching, and the note says so (" + u.st.how + ")");
  // another sheet of rows besides the format's: the usual "Which worksheet?"
  const fo = await upload("sales", SALES, {edit: (ws) => { const o2 = ws.workbook.addWorksheet("October"); o2.getCell("A1").value = "Date"; o2.getCell("B1").value = "Invoice"; o2.getCell("A2").value = "x"; o2.getCell("B2").value = "y"; }});
  const ro = await F.read(fo);
  ok(!ro.fincom && (ro.sheets || []).some((x) => x.n === "October") && !(ro.sheets || []).some((x) => x.n === "FinCom"), "another sheet with rows: no sheet picked by the marker; the person is asked (" + (ro.sheets || []).map((x) => x.n) + ")");

  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
