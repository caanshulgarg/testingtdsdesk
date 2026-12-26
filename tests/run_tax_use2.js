// node tests/run_tax_use2.js - next-tax-use2: the posted and filed GST rates on the live government rules (phase 2).
// For every switched path, on the app's own code (site-test/index.html, app/src/lib/registers.js, the app's
// taxRates.js on a mocked read of tax_rates):
//   - no rules (not read, a failed read, no GST rows): the same answer as the built-in code gives today;
//   - a dated change (28% ends 31-01-2026; a made-up new 2% from 01-07-2026): only documents dated on or after it move;
//     a bill before 22-09-2025 keeps 12% and 28%; a scheme's rate (0.1%, 1%) never goes;
//   - a month with a GST return filed: no change.
// Paths: Books.snapRate (server/_shared/gst3b.js: the GSTR-1 / 3B parts, outRow, the inward rows) and Books.slabsOn,
// the GSTR-1 check "Tax that does not fit" (src/js/12), salesTotals / salesRateSnap / salesRateClash and the item-rate
// list (src/js/25, Sales.jsx), SheetFmt.rateOf (app/src/lib/registers.js), the template's list (upTemplates.js);
// server/_shared/taxrates.js (the cloud's read), nightchecks.js / dailyjournals.js / match2b.js (warnings only).
const fs = require("fs"), path = require("path"), vm = require("vm");
const { load, HTML } = require("./harness");
const ROOT = path.join(__dirname, "..");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const T = (await import(path.join(ROOT, "app/src/lib/taxRates.js")));
  const g = (code, rate, from, to, o = {}) => ({ code, item: "item " + code, value: Object.assign({ rate_pct: rate, verified: true, notification: "9/2025-CT(R)" }, o), effective_from: from, effective_to: to || null, status: "active" });
  const ROWS = [g("2402", 28, "2025-09-22", "2026-01-31"), g("2402", 40, "2026-02-01"), g("0402", 5, "2025-09-22"), g("8471", 18, "2025-09-22"), g("69041000", 12, "2025-09-22"),
    g("7108", 3, "2025-09-22"), g("7102", 0.25, "2025-09-22"), g("8517", 12, "2017-07-01", "2025-09-21"), g("8517", 18, "2025-09-22"), g("2106", 12, "2017-07-01", "2025-09-21"),
    g("0101", 0, "2025-09-22"), g("9999", 7, "2025-09-22", null, { verified: false })];
  const NEW2 = g("1234", 2, "2026-07-01");                    // a made-up new rate, for the "added from its date" check
  const live = async (rows) => { T.reset(); await T.load(async (a) => (a === "gst" ? rows : [])); };

  const NAMES = ["num", "r2", "INR", "money", "SALES_RATES", "salesRatesOn", "salesSnapOn", "GST_ALL_RATES", "salesItemHeads", "salesRateFit", "salesRateSnap", "salesRateClash", "salesTotals", "Books", "GSTSet", "GSTR", "GSTF", "GSTAmend", "GSTV"];
  const h = load(HTML, NAMES), X = h.ctx, AP = h.x;
  const B = AP.Books;
  X.window = X; vm.runInContext(fs.readFileSync(path.join(ROOT, "app/src/lib/layoutKeys.js"), "utf8").replace(/^export default .*$/gm, "").replace(/^export /gm, ""), X);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "app/src/lib/registers.js"), "utf8").replace(/^import .*$/gm, ""), X);
  const F = X.SheetFmt;
  X.S.books = { vouchers: [], gstFiled: {}, filed: {} };
  // (a new books object each time: Books.gstFiledOn keeps its answer a second for the same books)
  const filedMarch = () => { X.S.books = { vouchers: [], gstFiled: { "07": { "202603": { r1: "2026-04-11", r3b: "2026-04-20" } } }, filed: {} }; };
  const open = () => { X.S.books = { vouchers: [], gstFiled: {}, filed: {} }; };

  // every switched path, one answer each, on a set of cases
  const D = ["20250901", "20251015", "20260215", "20260315", "20260801"];   // before 22-09-2025, before 31-01-2026, after, after (March), after the new 2%
  const items = (r) => [{ gstRate: r, taxable: 1000 }, { gstRate: r, taxable: 1000, igst: r2(1000 * r / 100) }];
  function r2(n) { return Math.round(n * 100) / 100; }
  const paths = () => {
    const out = {};
    D.forEach((d) => {
      const iso = d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8);
      out[d] = {
        snap: [27.97, 28, 11.98, 40.03, 2.01, 0.1, 1.02, 6.01].map((r) => B.snapRate(r, d)),
        slabs: B.slabsOn(d),
        check12: [28, 12, 2].map((r) => B.slabsOn(d).includes(r)),
        sales: [{ taxable: 1000, cgst: 139.9, sgst: 140 }, { taxable: 1000, igst: 20 }, { taxable: 1000, igst: 120 }].map((x) => AP.salesTotals(Object.assign({ date: iso }, x))),
        snapItem: [28, 27.98, 2, 12].map((r) => items(r).map((it) => AP.salesRateSnap(it, iso))),
        clash: [28, 2].map((r) => AP.salesRateClash({ gstRate: r, taxable: 1000, igst: 280 }, iso)),
        list: AP.salesRatesOn(iso),
        reg: [[1000, 279.8], [1000, 20.02], [1000, 120.3], [1000, 400.2]].map(([t, x]) => F.rateOf(t, x, iso)),
      };
    });
    return out;
  };
  // what the built-in code gives today: the same calls with no date (the code before next-tax-use2 had none); but no 40%
  // before 22-09-2025 in the lists (next-fix-gst-audit, GST-07: Books.ratesOn); a snap as before
  const builtIn = () => {
    const out = {};
    D.forEach((d) => {
      const old = d < "20250922", rates = B.GST_RATES.filter((r) => !old || r !== 40);
      out[d] = {
        snap: [27.97, 28, 11.98, 40.03, 2.01, 0.1, 1.02, 6.01].map((r) => B.snapRate(r)),
        slabs: rates,
        check12: [28, 12, 2].map((r) => rates.includes(r)),
        sales: [{ taxable: 1000, cgst: 139.9, sgst: 140 }, { taxable: 1000, igst: 20 }, { taxable: 1000, igst: 120 }].map((x) => AP.salesTotals(x)),
        snapItem: [28, 27.98, 2, 12].map((r) => items(r).map((it) => AP.salesRateSnap(it))),
        clash: [28, 2].map((r) => AP.salesRateClash({ gstRate: r, taxable: 1000, igst: 280 })),
        list: AP.SALES_RATES.slice(),
        reg: [[1000, 279.8], [1000, 20.02], [1000, 120.3], [1000, 400.2]].map(([t, x]) => F.rateOf(t, x)),
      };
    });
    return out;
  };

  console.log("no rules: every path as the built-in code gives it");
  delete X.TaxRates; open();
  const base = builtIn();
  ok(eq(paths(), base), "no TaxRates at all (the cloud's functions before a read; a test page)");
  X.TaxRates = T.default; T.reset();
  ok(T.source() === "built-in" && eq(paths(), base), "TaxRates not read yet");
  T.reset(); await T.load(async () => { throw new Error("offline"); });
  ok(T.source() === "built-in" && eq(paths(), base), "a read that failed");
  await live([]);
  ok(T.source() === "live" && eq(paths(), base), "read, but no GST rule");
  await live(ROWS);
  const p = paths();
  ok(eq(p["20250901"], base["20250901"]) && eq(p["20251015"], base["20251015"]), "rules read: documents before 01-02-2026 exactly as before (12% and 28% before 22-09-2025; 28% on tobacco to 31-01-2026)");

  console.log("a dated change: 28% ends 31-01-2026 (the lists and warnings lose it; a snap never does)");
  const a = p["20260215"], b0 = base["20260215"];
  ok(!a.slabs.includes(28) && a.slabs.includes(12) && a.slabs.includes(6) && a.slabs.includes(0.1) && a.slabs.includes(1), "15-02-2026 slabsOn: 28% gone; 12% (bricks), 6% (no rule at it), 0.1% and 1% (schemes) kept (" + a.slabs + ")");
  ok(eq(a.snap, b0.snap) && a.snap[0] === 28, "Books.snapRate: as before (27.97 to 28: a note on a January 28% invoice lawfully carries 28%)");
  ok(eq(a.sales, b0.sales) && eq(a.snapItem, b0.snapItem) && eq(a.reg, b0.reg), "salesTotals, salesRateSnap, SheetFmt.rateOf (RCM too): as before");
  ok(B.snapRate(27.97, "20260210") === 28 && F.rateOf(1000, 279.7, "2026-02-10") === 28 && AP.salesRateSnap({ gstRate: 27.97, taxable: 1000 }, "2026-02-10") === 28, "a credit note of 10-02-2026 at 27.97%: 28 (Books.snapRate, rateOf, salesRateSnap)");
  ok(eq(a.check12, [false, true, false]), "the GSTR-1 check \"Tax that does not fit\": 28% does not fit on 15-02-2026; 12% does");
  ok(AP.salesRateClash({ gstRate: 28, taxable: 1000, igst: 279 }, "2026-02-15") === "" && b0.clash[0] === "", "salesRateClash: on the rates in force (28% not one on 15-02-2026: no clash said; the rate warning says it)");
  ok(!a.list.includes(28) && b0.list.includes(28), "the item-rate list (Sales.jsx): no 28% to choose on an invoice of 15-02-2026");

  console.log("a rate added: only from its effective_from");
  await live(ROWS.concat([NEW2]));
  const q = paths();
  ok(!q["20260315"].slabs.includes(2) && q["20260801"].slabs.includes(2), "2% from 01-07-2026: not on 15-03-2026, on 01-08-2026");
  ok(q["20260801"].snap[4] === 2 && q["20260315"].snap[4] === 2.01, "Books.snapRate 2.01: 2 from its date only");
  ok(q["20260801"].sales[1][0].rate === 2 && q["20260801"].sales[1][0].mixed === false && q["20260315"].sales[1][0].mixed === true, "salesTotals: 2% a rate from its date only");
  ok(eq(q["20250901"], base["20250901"]) && eq(q["20251015"], base["20251015"]), "documents before it: unchanged");
  ok(AP.SALES_RATES.indexOf(2) < 0 && AP.salesRatesOn("2026-08-01").includes(2) && AP.salesRatesOn("2026-08-01").indexOf(0.1) < 0, "a site's own list: the new rate added, the rates it never had (0.1%) not added");

  console.log("a month with a GST return filed: never moves (every source GSTLock.filed reads)");
  filedMarch();
  const f = paths();
  ok(eq(f["20260315"], base["20260315"]), "March 2026 filed (r1 / r3b dates): every path as the built-in code (" + f["20260315"].slabs + ")");
  ok(eq(f["20260215"], q["20260215"]), "February (not filed): the live rules");
  const feb = (books, why) => { open(); X.S.books = Object.assign({ vouchers: [], gstFiled: {}, filed: {} }, books); ok(eq(B.slabsOn("20260215"), B.GST_RATES) && B.gstFiledOn("20260215") === true, why); };
  feb({ gstFiled: { "07": { "202602": { r1Arn: "AA0702260000001" } } } }, "GSTR-1's ARN only (r1Arn)");
  feb({ gstFiled: { "07": { "202602": { r3bArn: "AB0702260000001" } } } }, "GSTR-3B's ARN only (r3bArn)");
  feb({ gstFiled: { "07": { "202602": { snap: { r42: {} }, snapAt: "2026-03-20T10:00:00Z" } } } }, "a 3B kept as filed (snap)");
  open(); X.S.books = { vouchers: [], gstFiled: { "07": { "202601": { iff: "2026-02-13" } } }, gstSet: { "07": { filing: [{ from: "202601", type: "qrmp" }] } } };
  ok(B.gstFiledOn("20260110") === true && B.gstFiledOn("20260215") === false, "QRMP: January's IFF (the month's own record; the quarter's is empty) holds January, not February");
  feb({ gstSet: { "07": { filing: [{ from: "202601", type: "qrmp" }] } }, gstFiled: { "07": { "202602": { iffArn: "AA0702260000002" } } } }, "QRMP: February's IFF ARN (iffArn)");
  feb({ gstSet: { "07": { filing: [{ from: "202601", type: "qrmp" }] } }, gstFiled: { "07": { "202603": { r3b: "2026-04-22" } } } }, "QRMP: the quarter's 3B (at March) holds February");
  feb({ portalFiled: { "07|r1|202602": { arn: "AA0702260000003", dof: "2026-03-11" } } }, "the portal's return status list only (portalFiled)");
  feb({ meta: { gstins: ["07AAGCL4827M1Z3"] }, filed3b: { "07AAGCL4827M1Z3|202602": { fetchedAt: "2026-03-25T09:00:00Z" } } }, "a 3B brought back from the portal (filed3b)");
  feb({ gstVault: [{ reg: "07", form: "r1", per: "202602", arn: "AA0702260000004", arnDate: "2026-03-11", at: "2026-03-12" }] }, "the portal's PDF in Returns filed (GSTV.copies)");
  feb({ filed: { "07AAGCL4827M1Z3|022026": { source: "portal", ym: "202602", gstin: "07AAGCL4827M1Z3", notFiled: false } } }, "a GSTR-1 brought in from the portal (GSTAmend.filed)");
  feb({ gstFiled: { "07": { "202602": { iff: "2026-03-13" } } } }, "GSTAmend.proof: the month's IFF date (a monthly filer's record)");
  open(); X.S.books = { vouchers: [], gstFiled: {}, filed: {}, portalFiled: { "07|r1|202602": { arn: "AA0702260000003", dof: "2026-03-11" } } };
  ok(B.snapRate(28.04, "20260210") === 28 && F.rateOf(1000, 280.4, "2026-02-10") === 28, "Feb-2026 GSTR-1 filed only on the portal's list: a 28.04% credit note snaps to 28");
  open(); X.S.books = { vouchers: [], gstFiled: { "07": { "202602": { r1Via: "api" } } }, filed: { "x": { source: "downloaded", ym: "202602", gstin: "07A", notFiled: false } } };
  ok(B.gstFiledOn("20260215") === false, "a downloaded GSTR-1 copy alone, or a record with no date or ARN: not filed");
  X.GSTLock = { filed: (reg, ym, form) => (reg === "07" && ym === "202602" && form === "r1" ? { filed: true } : null) };
  X.S.books = { vouchers: [], gstFiled: { "07": {} } };
  ok(B.gstFiledOn("20260215") === true && B.gstFiledOn("20260315") === false, "in the app: GSTLock.filed answers");
  delete X.GSTLock;
  open();
  ok(B.dayOf("15-02-2026") === "20260215" && B.dayOf("2026-02-15") === "20260215" && B.dayOf("") === "" && B.dayOf("15/02/26") === "", "dates read: Tally, ISO, dd-mm-yyyy; nothing else (no date: the list as it is)");
  ok(eq(B.slabsOn("not a date"), B.GST_RATES) && eq(AP.salesRatesOn(""), AP.SALES_RATES), "no date: the built-in list");

  console.log("the template (upTemplates.js): today's rates added, none taken off");
  const up = fs.readFileSync(path.join(ROOT, "app/src/lib/upTemplates.js"), "utf8");
  const src = up.slice(up.indexOf("const RATES ="), up.indexOf("};", up.indexOf("export const ratesForTemplate")) + 2).replace("export const", "const");
  const tpl = vm.runInContext("(function(){" + src + "; return ratesForTemplate; })()", X);
  ok(eq(tpl("2026-08-01"), [0, 0.25, 2, 3, 5, 12, 18, 28, 40]) && eq(tpl("2026-03-01"), [0, 0.25, 3, 5, 12, 18, 28, 40]), "28% stays (an earlier row may be at it); the new 2% from its date");
  delete X.TaxRates;
  ok(eq(tpl("2026-08-01"), [0, 0.25, 3, 5, 12, 18, 28, 40]), "no rules: the list as before");

  console.log("the cloud's read (server/_shared/taxrates.js)");
  const S = await import(path.join(ROOT, "server/_shared/taxrates.js"));
  let asks = [];
  const big = Array.from({ length: 1000 }, (_, i) => ({ code: String(1000 + i), item: "x", effective_from: "2025-09-22", effective_to: null, status: "active", rate_pct: 18, verified: true }));
  const rest = async (p) => { asks.push(p); if (/area=eq\.gst/.test(p)) return /offset=0\b/.test(p) ? big : [{ code: "2402", item: "Tobacco", effective_from: "2025-09-22", effective_to: "2026-01-31", status: "active", rate_pct: 28, verified: true }]; return []; };
  const R = await S.loadTaxRates(rest);
  ok(R.source() === "live" && asks.length === 3 && asks.every((x) => /^\/rest\/v1\/tax_rates\?select=code,item,effective_from,effective_to,status,rate_pct:value->rate_pct/.test(x) && /status=neq\.undone/.test(x)), "read page by page through the service role's REST (3 reads: gst 1000 + 1, tds_tcs)");
  ok(eq(R.slabsOn("2026-02-15", AP.SALES_RATES, false), [0, 0.25, 3, 5, 12, 18, 40]) && eq(R.slabsOn("2026-02-15", AP.SALES_RATES, true), AP.SALES_RATES), "the same answers as the app's (28% gone after 31-01-2026; filed: as it is)");
  const R0 = await S.loadTaxRates(async () => { throw new Error("no 271"); });
  ok(R0.source() === "built-in" && eq(R0.slabsOn("2026-02-15", AP.SALES_RATES), AP.SALES_RATES) && R0.rateNotInForce(28, "2026-02-15") === "" && R0.hsnRateWarning("2402", 28, "2026-02-15") === "", "a read that fails: built-in, nothing said");
  await S.useTaxRates(rest); ok(globalThis.TaxRates && globalThis.TaxRates.source() === "live", "useTaxRates puts the run's rules on globalThis.TaxRates");

  console.log("warnings and checks only (nightchecks, dailyjournals, match2b)");
  const N = await import(path.join(ROOT, "server/_shared/nightchecks.js"));
  const M = await import(path.join(ROOT, "server/_shared/match2b.js"));
  const entry = (date, tax) => ({ source: "twob_inbox_bill", work_ref: "b1", voucher: { type: "Purchase", date, no: "9", party: "P", lines: [{ ledger: "Exp", dr: 1000 }, { ledger: "IGST", dr: tax }, { ledger: "P", cr: 1000 + tax }], gst: { taxable: 1000, igst: tax } } });
  const inp = { ledgers: ["Exp", "IGST", "P"], bills: [{ id: "b1", x: { items: [{ hsn: "8471", gstRate: 12 }] } }] };
  const chk = (e) => N.checkEntry(e, inp).map((c) => c.k + (c.ok ? "" : ":" + c.why));
  delete globalThis.TaxRates;
  const n0 = [chk(entry("20260215", 280)), chk(entry("20260215", 120))];
  ok(n0.every((c) => !c.some((x) => /gstlive/.test(x))), "no rules: the checks as before (" + n0[0] + ")");
  globalThis.TaxRates = R;
  ok(chk(entry("20260215", 280)).some((x) => /^gstlive:GST at 28% is not a rate in force on 15-02-2026/.test(x)) && !chk(entry("20251015", 280)).some((x) => /gstlive/.test(x)), "28% on 15-02-2026: held (not in force); 15-10-2025: nothing said");
  ok(!chk(entry("20260215", 180)).some((x) => /gstlive/.test(x)), "18% in force: nothing said");
  globalThis.TaxRates = { rateNotInForce: () => "", hsnRateWarning: (h, r, d) => (h === "8471" && r === 12 ? "GST on 8471 is 18% from 22-09-2025; this bill has 12%." : "") };
  ok(chk(entry("20260215", 120)).some((x) => /gstlive:GST on 8471 is 18%/.test(x)), "a bill item's HSN with another live rate: said, the entry held for a person");
  ok(N.CHECK_WORDS.gstlive === "GST rate in force", "the check's name");
  globalThis.TaxRates = R;
  const p2b = { taxable: 1000, igst: 280, cgst: 0, sgst: 0, cess: 0, date: "20260215" }, bk = [{ taxable: 1000, igst: 280, cgst: 0, sgst: 0, cess: 0, date: "20260215", ru: true }];
  ok(M.m2bNotes(p2b, bk).some((x) => /GST at 28% is not a rate in force on 15-02-2026/.test(x)) && M.m2bRate(p2b) === 28, "2B match: said in the notes, the rate itself (m2bRate) as before");
  delete globalThis.TaxRates;
  ok(!M.m2bNotes(p2b, bk).some((x) => /not a rate in force/.test(x)), "no rules: the notes as before");

  console.log(fails ? "\n" + fails + " FAILED" : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
