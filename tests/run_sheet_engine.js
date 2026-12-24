// node run_sheet_engine.js - the sheet-format engine (app/src/lib/registers.js) on the made-up registers in
// tests/fixtures/sheets (make_sheets.py), with no browser: the header found, the fingerprint, a saved format found again
// (exact, and with a column added), a real change not, the AI shown only the header and 10 masked rows, every figure
// worked out by FinCom's rules to the paisa (Rs., commas, brackets negative, an invoice on two rows, a total row left
// out, a single tax column split by the place of supply), a PDF table's rows, another portal's JSON flattened to paths,
// GSTR-1 and GSTR-2B JSON by rules (credit notes negative, B2CS by rate and place of supply, ITC not available said).
const fs = require("fs"), path = require("path");
const {load, HTML} = require("./harness");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const FX = path.join(__dirname, "fixtures", "sheets");
const NAMES = ["num", "r2", "fpHash", "GST_STATES", "SALES_RATES", "salesRatesOn", "salesSnapOn", "stateOfGstin", "GSTIN_RE", "NORM_CACHE", "normNameRaw", "normName", "normInv", "money", "INR", "MONTHS", "toIsoDate", "Market", "GST2B", "GSTAmend", "VR", "isSheetFile"];
const h = load(HTML, NAMES);
// the engine is a file of its own, loaded by the app when first used: run here on the program's helpers
// (its import of the vendor reconciliation, src/js/42 since 25-Oct-2026, is left out: VR comes from the page above)
const vm = require("vm"); h.ctx.window = h.ctx; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app", "src", "lib", "layoutKeys.js"), "utf8").replace(/^export default .*$/gm, "").replace(/^export /gm, ""), h.ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app", "src", "lib", "registers.js"), "utf8").replace(/^import .*$/gm, ""), h.ctx);
const F = h.ctx.SheetFmt;
h.ctx.CO = () => ({name: "ZZ Up Client", gstin: "09AANFG3202D1ZR"});
const csv = (n) => F.csv(fs.readFileSync(path.join(FX, n), "utf8"));
const co = h.ctx.CO();

// ---- a CA's own register
const g = csv("purchase_register.csv"), hi = F.head(g), head = g[hi];
ok(hi === 0 && head[0] === "Inv Dt" && head.length === 11, "the header row found (" + head.slice(0, 4) + ")");
const map = {date: "invdt", no: "billno", party: "supplier", gstin: "gstin", doctype: "doctype", taxable: "taxableamt", igst: "igst", cgst: "cgst", sgst: "sgst", total: "total"};
const fmt = {id: "sf1", name: "CA register", side: "purchase", fp: F.fingerprint(head, ""), cols: head.length, map, transforms: {date: "dmy", groupByNo: true}};
const docs = F.apply(fmt, g, hi, co, "purchase");
const by = (no) => docs.find((d) => d.no === no) || {};
ok(docs.length === 4 && docs.skipped.length === 1 && docs.skipped[0].why === "a total row", "4 documents; the total row left out (" + docs.map((d) => d.no) + ")");
ok(by("KIT/101").date === "2026-07-05" && by("KIT/101").taxable === 10000 && by("KIT/101").cgst === 900 && by("KIT/101").total === 11800 && by("KIT/101").check.ok, "Rs. and commas read; 05/07/2026 is 5 July");
const dl = by("DL/77");
ok(dl.lines === 2 && dl.taxable === 30000 && dl.igst === 5400 && dl.total === 35400 && dl.check.ok, "an invoice on two rows is one document: 30,000 + 5,400 = 35,400 (" + JSON.stringify([dl.taxable, dl.igst, dl.total]) + ")");
const cn = by("KIT/CN/4");
ok(cn.note === "credit" && cn.taxable === -1000 && cn.cgst === -90 && cn.total === -1180 && cn.check.ok, "the credit note in brackets is negative: −1,000 − 180 = −1,180");
ok(by("NEW/9").taxable === 2500.5 && by("NEW/9").cgst === 225.05 && by("NEW/9").total === 2950.6 && by("NEW/9").check.ok, "to the paisa: 2,500.50 + 450.10 = 2,950.60");
const sum = (k) => Math.round(docs.reduce((a, d) => a + d[k], 0) * 100) / 100;
ok(sum("taxable") === 41500.5 && sum("total") === 48970.6, "the documents add up to the sheet's own total row: taxable 41,500.50, total 48,970.60 (" + sum("taxable") + ", " + sum("total") + ")");
const bad = F.finish({no: "X", taxable: 100, igst: 18, cgst: 0, sgst: 0, cess: 0, total: 119.5, rates: []});
ok(!bad.check.ok && bad.check.diff === 1.5 && /not the total 119.50/.test(bad.check.text), "a document that does not add up is said, with its figures");
ok(F.finish({no: "Y", taxable: 100, igst: 18, cgst: 0, sgst: 0, cess: 0, total: 118.4, rates: []}).check.roundOff === 0.4, "a round-off up to ₹1 is said as a round-off");

// ---- the format remembered: exact, drift, a real change
h.ctx.S.firm = {sheetFormats: []};
h.ctx.CO = () => ({name: "ZZ Up Client", gstin: "09AANFG3202D1ZR", sheetFormats: [fmt]});
let f1 = F.find(head, "", "c1", "purchase");
ok(f1 && f1.how === "known" && f1.fmt.id === "sf1", "the same sheet again: its saved format, exactly (no AI)");
const gd = csv("purchase_register_drift.csv"), hd = gd[F.head(gd)];
f1 = F.find(hd, "", "c1", "purchase");
ok(f1 && f1.how === "drift", "a column added and one unused renamed: the saved format still reads it, by the columns' names");
const dd = f1 && F.apply(f1.fmt, gd, F.head(gd), co, "purchase");
ok(dd && JSON.stringify(dd.map((d) => [d.no, d.total])) === JSON.stringify(docs.map((d) => [d.no, d.total])), "… with the same documents and figures");
const gc = csv("purchase_register_changed.csv");
ok(F.find(gc[F.head(gc)], "", "c1", "purchase") === null, "the columns renamed (a real change): no format found, so it is asked again");
ok(F.fingerprint(head, "") !== F.fingerprint(hd, "") && F.fingerprint(head, "B2B") !== F.fingerprint(head, "Sheet1"), "the fingerprint: the header names, their count and the sheet's name");

// ---- what the AI would see: the header and 10 rows, masked
const m = F.masked(head, g.slice(1, 40));
const seen = JSON.stringify(m);
ok(m.rows.length === Math.min(10, g.length - 1) && !/AAACK1234A|Kashi|Delhi Legal|Nirmal/.test(seen) && /GSTIN_1/.test(seen) && /TEXT_\d/.test(seen) && /05\/07\/2026/.test(seen) && /11,800.00/.test(seen),
  "the AI is shown the header and at most 10 rows: GSTINs and names masked, dates and amounts as they are");

// ---- one tax column, split by the place of supply
const g2 = [["Date", "No", "Customer", "Customer GSTIN", "Taxable", "GST", "Value"], ["01-07-2026", "S1", "A", "09AAAFR1111R1Z1", "1000", "180", "1180"], ["02-07-2026", "S2", "B", "07AABFD5678B1Z2", "1000", "180", "1180"]];
const one = F.apply({map: {date: "date", no: "no", party: "customer", gstin: "customergstin", taxable: "taxable", tax: "gst", total: "value"}, transforms: {}}, g2, 0, co, "sales");
ok(one[0].cgst === 90 && one[0].sgst === 90 && one[0].igst === 0 && one[1].igst === 180 && one[1].cgst === 0 && one.every((d) => d.check.ok), "one tax column: the same state is CGST + SGST, another IGST");

// ---- the 2B Excel (built-in: no AI) and the Amazon report (built-in)
const b = F.builtin(["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", "Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)", "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"], "purchase");
ok(b && b.builtin === "2b-excel" && b.map.no === "invoicenumber" && b.map.igst === "integratedtax", "GSTR-2B Excel is a format FinCom knows (" + (b && b.name) + ")");
const g2b = [[], ["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", "Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)", "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"],
  ["07AABFD5678B1Z2", "DELHI LEGAL LLP", "DL/77", "Regular", "06/07/2026", 35400, "Uttar Pradesh", "No", 25000, 4500, 0, 0, 0], ["07AABFD5678B1Z2", "DELHI LEGAL LLP", "DL/77", "Regular", "06/07/2026", 35400, "Uttar Pradesh", "No", 5000, 900, 0, 0, 0]];
const d2b = F.apply(b, g2b, 1, co, "purchase");
ok(d2b.length === 1 && d2b[0].taxable === 30000 && d2b[0].igst === 5400 && d2b[0].total === 35400 && d2b[0].pos === "09" && d2b[0].check.ok, "2B Excel: the invoice value on each of its rows is counted once (35,400), place of supply 09");
const ga = csv("amazon_tax_report.csv"), ba = F.builtin(ga[0], "sales");
const da = ba && F.apply(ba, ga, 0, co, "sales");
ok(ba && ba.builtin === "amazon" && da.length === 3 && da.find((d) => d.no === "AMZ-UP-1").taxable === 1500 && da.find((d) => d.note === "credit").total === -2360, "the Amazon report (built-in): an order on two lines, a refund as a credit note (" + (da || []).map((d) => d.no + " " + d.total) + ")");

// ---- another portal's JSON: its list of records, each flattened to paths (mapped like columns)
const oj = F.fromJson(JSON.parse(fs.readFileSync(path.join(FX, "other_portal.json"), "utf8")));
ok(oj.kind === "grid" && oj.sheet === "json:data.invoices" && oj.grid[0].includes("invoice.no") && oj.grid[0].includes("amounts.gross") && oj.grid.length === 3, "another portal's JSON: its records as rows, its paths as columns (" + oj.grid[0] + ")");
const od = F.apply({map: {no: "invoiceno", date: "invoicedate", party: "buyername", gstin: "buyergstin", taxable: "amountsnet", cgst: "amountscgst", sgst: "amountssgst", total: "amountsgross"}, transforms: {}}, oj.grid, 0, co, "sales");
ok(od.length === 2 && od[1].total === 1416.29 && od[1].check.ok && od[0].date === "2026-07-11", "… read by its mapping, to the paisa (1,200.25 + 216.04 = 1,416.29)");

// ---- GSTR-1 JSON, by rules
const j1 = JSON.parse(fs.readFileSync(path.join(FX, "gstr1.json"), "utf8"));
ok(F.fromJson(j1).kind === "gstr1", "GSTR-1 JSON is known by its keys");
const r1 = F.from1(j1), d1 = (no) => r1.docs.find((d) => d.no === no) || {};
ok(d1("S/101").taxable === 15000 && d1("S/101").cgst === 1200 && d1("S/101").total === 17400 && d1("S/101").check.ok && d1("S/101").gstin === "09AAACK1234A1Z5", "b2b: an invoice of two rates, 15,000 + 2,400 = 17,400");
ok(d1("CN/7").note === "credit" && d1("CN/7").total === -1180 && d1("CN/7").taxable === -1000, "cdnr: the credit note is negative");
ok(d1("CNU/2").note === "credit" && d1("CNU/2").igst === -50 && d1("CNU/2").total === -1050, "cdnur: read here, negative");
ok(d1("EXP/1").total === 50000 && d1("EXP/1").igst === 0, "exp: the export invoice");
ok(!r1.docs.some((d) => /hsn|doc/i.test(d.sec || "")), "hsn and doc are summaries: no entry");
const b2 = r1.b2cs.map((x) => [x.pos, x.rates[0], x.taxable, x.cgst, x.igst, x.total]);
ok(r1.b2cs.length === 2 && JSON.stringify(b2.find((x) => x[0] === "09")) === JSON.stringify(["09", 18, 21000.5, 1890.05, 0, 24780.6]) && b2.find((x) => x[0] === "07")[5] === 4200,
  "b2cs: one summary per rate and place of supply (two 18% rows in 09 added up to the paisa: " + JSON.stringify(b2) + ")");

// ---- GSTR-2B JSON, by rules
const j2 = JSON.parse(fs.readFileSync(path.join(FX, "gstr2b.json"), "utf8"));
ok(F.fromJson(j2).kind === "gstr2b", "GSTR-2B JSON is known by its keys");
const r2b = F.from2b(j2), e2 = (no) => r2b.find((d) => d.no === no) || {};
ok(e2("KIT/101").total === 11800 && e2("KIT/101").date === "2026-07-05" && e2("KIT/101").party === "KASHI IT SOLUTIONS" && e2("KIT/101").itc.available, "b2b: the invoice, ITC available");
ok(e2("KIT/CN/4").note === "credit" && e2("KIT/CN/4").total === -1180 && e2("KIT/CN/4").cgst === -90, "cdnr: the supplier's credit note is negative");
ok(e2("MM/55").itc && e2("MM/55").itc.available === false && /place of supply/.test(e2("MM/55").itc.why), "ITC not available (rsn P) is said on the document");
ok(e2("7654321").igst === 18000 && e2("7654321").taxable === 100000, "impg: the import of goods (bill of entry 7654321)");

// ---- next-fix-sheet-import (13-Nov-2026): a client's own Tally-style register (made up): a blank first row, " -   " for
// a nil tax, a Total row, a Sales Ledger column and the client's voucher type. A mapping that read the ledger column as
// the party's ledger and Voucher Type as the document type (the AI's answer, and layouts saved so) is put right by rules
if (typeof h.ctx.exactLedger !== "function") h.ctx.exactLedger = () => null;
const gs = [[], ["Date", "Customer Name", "Voucher Type", "Vch No.", "Sales Ledger", "HSN", "Taxable Amount", "IGST", "CGST", "SGST", "Invoice Amount"],
  ["2026-10-06", "A Co", "Sales UP", "U/1", "Consulting Income (A)", 998311, 1000, 180, " -   ", " -   ", 1180], ["Total", "", "", "", "", "", 1000, 180, 0, 0, 1180]];
const hs = F.head(gs);
const old = {date: "date", no: "vchno", party: "customername", ledger: "salesledger", doctype: "vouchertype", taxable: "taxableamount", igst: "igst", cgst: "cgst", sgst: "sgst", total: "invoiceamount"};
const fx = F.fix(old, gs[hs], gs.slice(hs + 1));
ok(hs === 1 && fx && fx.sledger === "salesledger" && fx.doctype === "vouchertype" && !fx.vchtype && !fx.ledger && old.ledger === "salesledger", "the header on row 2; the Sales Ledger column is the sales ledger, Voucher Type Tally's voucher type (" + JSON.stringify(fx) + ")");
const ds = F.apply({map: fx || old, transforms: {date: "ymd", groupByNo: false}}, gs, hs, co, "sales");
ok(ds.length === 1 && ds[0].sledger === "Consulting Income (A)" && ds[0].ledger === "" && ds[0].note === "" && ds[0].igst === 180 && ds[0].cgst === 0 && ds[0].total === 1180 && ds[0].check.ok && ds.skipped.length === 1,
  "the document: its sales ledger and voucher type, no party's ledger; the dash cells nil; the Total row left out (" + JSON.stringify(ds.map((d) => [d.sledger, d.vch, d.ledger, d.cgst, d.total])) + ")");
ok(F.fix({no: "no", ledger: "partyledger", doctype: "doctype"}, ["No", "Party Ledger", "Doc Type"], [["1", "X Traders", "Invoice"]]) === null && F.fix(fx || {}, gs[hs], gs.slice(hs + 1)) === null, "a party's ledger column and a document type are left as they are; a corrected mapping is not corrected again");
const cnv = F.apply({map: {no: "no", vchtype: "vchtype", taxable: "amt", total: "amt"}, transforms: {}}, [["No", "Vch Type", "Amt"], ["C1", "Credit Note", 100]], 0, co, "sales");
ok(cnv[0].note === "" && cnv[0].total === 100, "a column mapped as a voucher type tells nothing: its “Credit Note” is not taken for a credit note");
// the kind of a row (the owner, 13-Nov-2026; re-review of d8281e4ea): by the document-type column's whole words
const dt = (v, side, amt) => F.apply({map: {no: "no", doctype: "type", taxable: "amt", total: "amt"}, transforms: {}}, [["No", "Type", "Amt"], ["X1", v, amt || 100]], 0, co, side || "sales")[0];
const isC = (v, side) => dt(v, side).note === "credit" && dt(v, side).total === -100 && !dt(v, side).hold, isD = (v) => dt(v).note === "debit" && dt(v).total === 100, isI = (v, side) => dt(v, side).note === "" && dt(v, side).total === 100 && !dt(v, side).hold;
ok(["Credit Note", "CN", "crn", "Sales Return", "credit  note", "Cr Note", "Cr. Note", "C.N.", "Refund", "Return", "RETURNS"].every((v) => isC(v)), "a credit note: credit note, cr note, C.N., CN, CRN, return, sales return, refund (any case)");
ok(["Debit Note", "DN", "dbn", "Dr Note", "D.N.", "Dr. Note"].every((v) => isD(v)), "a debit note: debit note, dr note, D.N., DN, DBN");
ok(["Sales UP", "Tax Invoice", "Credit", "Credit sale", "Non-returnable", "Non returnable goods", "Scn", "Refundable deposit", "Indirect", ""].every((v) => isI(v)),
  "whole words only: “Non-returnable” is no return, “Credit” alone no credit note, a voucher type's name nothing (" + ["Credit", "Non-returnable", "Refundable deposit"].map((v) => v + ":" + dt(v).note).join(", ") + ")");
ok(dt("Purchase Return").note === "" && /Purchase Return/.test(dt("Purchase Return").hold) && /credit note or a debit note/.test(dt("Purchase Return").hold) && dt("Purchase Return").total === 100, "“Purchase Return” on a sales sheet is held for a person, with the reason (" + dt("Purchase Return").hold + ")");
ok(["Purchase Return", "Debit Note", "DBN", "Credit Note", "D.N.", "Return"].every((v) => isC(v, "purchase")) && isI("Purchase UP", "purchase") && isI("Non-returnable", "purchase"), "on Purchase every note is the one kind (a Debit Note in Tally)");
// 1. the sign is the whole invoice's: a discount line does not split it, nor make a note of it
const disc = (map, rows) => F.apply({map: Object.assign({no: "no", taxable: "amt", total: "amt"}, map), transforms: {groupByNo: true}}, [["No", "Type", "Amt"]].concat(rows), 0, co, "sales");
let dd1 = disc({}, [["A1", "", 1000], ["A1", "", -100], ["A2", "", -300], ["A2", "", 50]]);
ok(dd1.length === 2 && dd1[0].no === "A1" && dd1[0].note === "" && dd1[0].total === 900 && dd1[0].lines === 2, "an invoice with a discount line is one invoice of its net (900), not an invoice and a credit note (" + JSON.stringify(dd1.map((d) => [d.no, d.note, d.total, d.lines])) + ")");
ok(dd1[1] && dd1[1].note === "credit" && dd1[1].total === -250 && dd1[1].taxable === -250 && !dd1[1].hold, "no document-type column: an invoice whose net is negative is a credit note of its net (250)");
// 5. mixed signs in a note: the net, kept as a credit (the entry made takes it positive)
dd1 = disc({doctype: "type"}, [["C1", "Credit Note", 500], ["C1", "Credit Note", -50], ["C2", "Credit Note", -500], ["C2", "Credit Note", 50]]);
ok(dd1.length === 2 && dd1.every((d) => d.note === "credit" && d.total === -450 && d.taxable === -450 && d.check.ok), "a credit note with lines of both signs is its net, whichever way the sheet writes it (" + JSON.stringify(dd1.map((d) => [d.no, d.total])) + ")");
// 2. a document-type column that does not call a negative invoice a return: held, never turned positive
dd1 = disc({doctype: "type"}, [["H1", "", -472], ["H2", "Sales", -100], ["H3", "Sales", 100]]);
ok(dd1[0].note === "" && dd1[0].total === -472 && /^Negative amount: is this a return\? Set it in the Type column$/.test(dd1[0].hold) && dd1[1].note === "" && dd1[1].total === -100 && !!dd1[1].hold && !dd1[2].hold,
  "a Type column that is blank or says “Sales” on a negative invoice: held with a plain reason, its figures as the sheet has them (" + JSON.stringify(dd1.map((d) => [d.no, d.note, d.total, d.hold])) + ")");

// ---- next-fix-sales-upload (item 5, made-up rows): one invoice whose rows carry two GST rates is one invoice of two
// rate-wise item lines (taxable, rate and tax a line, as the sheet has them), never one line at a rate that is neither
const mr = (rows, map, side) => F.apply({map: Object.assign({no: "no", date: "date", party: "party", taxable: "taxable", igst: "igst", cgst: "cgst", sgst: "sgst", total: "total"}, map || {}), transforms: {date: "dmy", groupByNo: true}},
  [["No", "Date", "Party", "Rate", "Taxable", "IGST", "CGST", "SGST", "Total"]].concat(rows), 0, co, side || "sales");
let m5 = mr([["MR/1", "01-10-2026", "ZZ Made Up Traders", 5, 1000, 0, 25, 25, 1050], ["MR/1", "01-10-2026", "ZZ Made Up Traders", 18, 2000, 0, 180, 180, 2360]], {rate: "rate"});
ok(m5.length === 1 && m5[0].taxable === 3000 && m5[0].total === 3410 && m5[0].check.ok && (m5[0].items || []).length === 2, "rows at 5% and 18%: one invoice of 3,000 + 410 = 3,410 (" + JSON.stringify(m5.map((d) => [d.taxable, d.total, (d.items || []).length])) + ")");
ok(JSON.stringify((m5[0].items || []).map((it) => [it.rate, it.taxable, it.cgst, it.sgst, it.tax])) === JSON.stringify([[5, 1000, 25, 25, 50], [18, 2000, 180, 180, 360]]), "its item lines: 5% on 1,000 (tax 50) and 18% on 2,000 (tax 360) (" + JSON.stringify(m5[0].items) + ")");
m5 = mr([["MR/2", "02-10-2026", "ZZ Made Up Traders", "", 1000, 120, 0, 0, 1120], ["MR/2", "02-10-2026", "ZZ Made Up Traders", "", 500, 25, 0, 0, 525], ["MR/2", "02-10-2026", "ZZ Made Up Traders", "", 300, 36, 0, 0, 336]]);
ok(m5.length === 1 && JSON.stringify((m5[0].items || []).map((it) => [it.rate, it.taxable, it.igst])) === JSON.stringify([[5, 500, 25], [12, 1300, 156]]), "no rate column: each row's rate from its tax (12%, 5%, 12%), the rows of one rate added up (" + JSON.stringify(m5[0].items) + ")");
m5 = mr([["MR/3", "03-10-2026", "ZZ Made Up Traders", 18, 1000, 180, 0, 0, 1180], ["MR/3", "03-10-2026", "ZZ Made Up Traders", 18, 500, 90, 0, 0, 590]], {rate: "rate"});
ok(m5.length === 1 && !m5[0].items && m5[0].taxable === 1500, "rows all at one rate: no item lines (the invoice of one rate, as before)");
m5 = mr([["CN/9", "04-10-2026", "ZZ Made Up Traders", 5, -200, -10, 0, 0, -210], ["CN/9", "04-10-2026", "ZZ Made Up Traders", 18, -100, -18, 0, 0, -118]], {rate: "rate"});
ok(m5[0].note === "credit" && m5[0].total === -328 && JSON.stringify(m5[0].items.map((it) => [it.rate, it.taxable, it.tax])) === JSON.stringify([[5, -200, -10], [18, -100, -18]]), "a credit note of two rates: its item lines negative with it (" + JSON.stringify(m5[0].items) + ")");
m5 = F.apply({map: {no: "no", doctype: "type", rate: "rate", taxable: "taxable", igst: "igst", total: "total"}, transforms: {groupByNo: true}}, [["No", "Type", "Rate", "Taxable", "IGST", "Total"], ["CN/10", "Credit Note", 5, 200, 10, 210], ["CN/10", "Credit Note", 18, 100, 18, 118]], 0, co, "sales");
ok(m5[0].note === "credit" && m5[0].total === -328 && JSON.stringify(m5[0].items.map((it) => [it.rate, it.taxable, it.tax])) === JSON.stringify([[5, -200, -10], [18, -100, -18]]), "a credit note the Type column names, written positive: taken negative, its item lines with it");
ok(F.rateOf(1000, 180) === 18 && F.rateOf(1000, 179.96) === 18 && F.rateOf(1000, 150) === 15 && F.rateOf(0, 5) === 0, "a row's rate from its figures: the standard rate within 0.05%, else its own");

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
