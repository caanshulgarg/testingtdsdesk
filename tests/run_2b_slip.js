// node tests/run_2b_slip.js - next-oss-fuzzy2b: an invoice number typed with one slip, under the same GSTIN
// (server/_shared/match2b.js m2bSlip, m2bRules step d, m2bAiApply step c). Made-up suppliers and figures only.
//   A. m2bSlip: one letter changed, added, left out or two swapped, or an O typed for a 0, is a slip; numbers differing
//      in one run of digits only (RENT-04 / RENT-06, INV-101 / INV-109, INV/1234 / INV/1243: a series), a number split
//      differently ("A/1/23", "A/12/3") and short numbers are not (the review of cf492c725, H1)
//   B. a realistic made-up year (3 suppliers, 33 bills): the counts before (no step d) and after; every slip pair is
//      "probable" (never matched by itself), only under the same GSTIN, within 31 days, never with other amounts, never
//      when another left-over bill of that GSTIN has the same amounts; the same answer whatever order
//   C. a person's accept makes it matched ("accepted by a person"), a reject leaves both over; an AI pair of the same
//      documents comes first
//   D. the app (site-test/index.html): the same rules, and M2B.aiLinks carries the rule so GST2B.run puts no "AI" tag on it
//   E. a monthly rent of one figure (RENT-04 in April's 2B, RENT-06 booked in June and in no 2B) through GST2B.run and
//      itcFinal: never paired, June's 4(A)(5) stays 0 (H1)
//   F. speed: 5,000 left over on each side of one GSTIN (different amounts, and all one amount) in well under 2 s (H2:
//      step d was quadratic, 10-31 s)
const path = require("path"), fs = require("fs");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = JSON.stringify;

(async () => {
  const M = await import(path.join(__dirname, "..", "server", "_shared", "match2b.js"));
  const slip = (a, b) => M.m2bSlip(M.m2bNormNo(a), M.m2bNormNo(b));
  // ---------------------------------------------------------------- A
  [["INV-RA-1234", "INV-AR-1234"], ["RP-1O904", "RP-10904"], ["AB12CD", "AB12CE"], ["MT/26-27/5530", "MTT-5530"], ["SRV-A-2250", "SRV-2250"]]
    .forEach(([a, b]) => ok(slip(a, b), "A. one slip: " + a + " / " + b));
  [["INV-45", "INV-46"], ["RENT-4", "RENT-5"], ["A/1/23", "A/12/3"], ["12", "21"], ["INV/0045", "inv-45"], ["INV-1234", "INV-4321"], ["X-9", "Y-9"],
    ["RENT-04", "RENT-06"], ["INV-101", "INV-109"], ["INV-19", "INV-29"], ["INV-1104", "INV-1204"], ["AMC/2026/07", "AMC/2026/09"], ["GST/2026/00012", "00112"], ["1234", "1334"],
    ["INV/1234", "INV/1243"], ["SI-1090", "SI-109"], ["KT/7781/26-27", "KT-7787"]]
    .forEach(([a, b]) => ok(!slip(a, b), "A. not a slip: " + a + " / " + b));

  // ---------------------------------------------------------------- B
  const S1 = "09AAACK1234K1Z5", S2 = "27AAAPR5678R1ZQ", S3 = "07AABCM9012M1Z2", S1B = "06AAACK1234K1Z1" /* S1's PAN, another state */;
  const g = (key, gstin, no, date, taxable, igst) => ({key, gstin, party: "Supplier " + gstin.slice(2, 6), no, date, ym: date.slice(0, 6), dir: 1, taxable, igst, cgst: 0, sgst: 0, cess: 0});
  const b = (id, gstin, no, date, taxable, igst) => ({id, gstin, party: "Supplier " + gstin.slice(2, 6) + " Pvt Ltd", no, date, ym: date.slice(0, 6), voucher: "P-" + id, dir: 1, taxable, igst, cgst: 0, sgst: 0, cess: 0});
  const twob = [], books = [];
  // 20 bills booked as the supplier wrote them (or with the year, slashes and zeros written differently): the rules match them
  for (let i = 1; i <= 20; i++){
    const gs = [S1, S2, S3][i % 3], amt = 1000 * i + 250;
    twob.push(g("e" + i, gs, "KT/" + (3000 + i) + "/26-27", "202605" + String(i + 5).padStart(2, "0"), amt, amt * 0.18));
    books.push(b("e" + i, gs, i % 2 ? "KT/" + (3000 + i) + "/26-27" : "kt-0" + (3000 + i), "202605" + String(i + 6).padStart(2, "0"), amt, amt * 0.18));
  }
  // 5 slips, the amounts the same, within 31 days: should become probable
  twob.push(g("s1", S1, "INV-RA-7812", "20260610", 48200, 8676));   books.push(b("s1", S1, "INV-AR-7812", "20260611", 48200, 8676));  // two letters swapped
  twob.push(g("s2", S2, "RP-10904", "20260615", 9900, 1782));        books.push(b("s2", S2, "RP-1O904", "20260615", 9900, 1782));     // an O typed for a 0
  twob.push(g("s3", S3, "MT/26-27/5530", "20260702", 15000, 2700));  books.push(b("s3", S3, "MTT-5530", "20260702", 15000, 2700));    // a letter added (year written too)
  twob.push(g("s4", S1, "KTX/8001", "20260501", 7300, 1314));        books.push(b("s4", S1, "KTZ/8001", "20260521", 7300, 1314));    // a letter changed, booked 20 days later
  twob.push(g("s5", S2, "SRV-A-2250", "20260901", 61000, 10980));    books.push(b("s5", S2, "SRV-2250", "20260903", 61000, 10980));  // a letter left out
  // traps: each should stay over
  twob.push(g("t1", S1, "INV-AB-9100", "20260910", 5000, 900));      books.push(b("t1", S1B, "INV-BA-9100", "20260910", 5000, 900)); // another GSTIN (same PAN)
  twob.push(g("t2", S2, "RP-A-3300", "20261001", 8000, 1440));       books.push(b("t2", "", "RP-3300", "20261001", 8000, 1440));     // no GSTIN in the books
  twob.push(g("t3", S3, "MT-XY-6610", "20261005", 12000, 2160));     books.push(b("t3", S3, "MT-YX-6610", "20261005", 12000, 2250)); // a slip, the tax differs
  twob.push(g("t4", S1, "RENT-04", "20260401", 50000, 9000));        books.push(b("t4", S1, "RENT-06", "20260601", 50000, 9000));    // another bill of a series
  twob.push(g("t5a", S2, "SRV-BA-1170", "20261101", 2000, 360));     books.push(b("t5", S2, "SRV-AB-1170", "20261101", 2000, 360));  // two 2B bills could be it
  twob.push(g("t5b", S2, "SRV-AC-1170", "20261102", 2000, 360));
  twob.push(g("t6", S3, "MT-QA-7700", "20260315", 3000, 540));       books.push(b("t6", S3, "MT-AQ-7700", "20260402", 3000, 540));   // another financial year
  twob.push(g("t7", S1, "INV/1234", "20261201", 4400, 792));         books.push(b("t7", S1, "INV/1243", "20261202", 4400, 792));     // digits only: a series, never a slip
  twob.push(g("t8", S2, "DL-PQ-5151", "20260701", 6600, 1188));      books.push(b("t8", S2, "DL-QP-5151", "20260820", 6600, 1188));  // a slip 50 days apart
  const before = M.m2bAiApply(twob, books, Object.assign(M.m2bRules(twob, books), {slip: []}), [], {});
  const after = M.m2bRulesOnly(twob, books, {});
  console.log("  before: " + M.m2bLine(before.counts) + "\n  after:  " + M.m2bLine(after.counts));
  const row = k => after.rows.find(r => r.g.includes(k));
  ["s1", "s2", "s3", "s4", "s5"].forEach(k => ok(row(k) && row(k).st === "probable" && row(k).rule === "slip" && J(row(k).b) === J([k]) && /one character differs/.test(row(k).why[0]),
    "B. slip " + k + ": probable, with \"" + ((row(k) || {}).why || [""])[0] + "\""));
  ["t1", "t2", "t3", "t4", "t5a", "t5b", "t6", "t7", "t8"].forEach(k => ok(!row(k) && after.left2b.includes(k), "B. trap " + k + ": left over"));
  ok(after.rows.filter(r => r.rule === "slip").every(r => r.st === "probable"), "B. no slip is ever matched by itself");
  ok(before.counts.matched === 20 && after.counts.matched === 20 && before.counts.probable === 0 && after.counts.probable === 5 && after.counts.twobOnly === before.counts.twobOnly - 5,
    "B. 20 matched either way; 5 of the 14 left-over 2B bills become probable (" + before.counts.twobOnly + " -> " + after.counts.twobOnly + " in 2B only)");
  ok(J(M.m2bRules(twob.slice().reverse(), books.slice().reverse())) === J(M.m2bRules(twob, books)), "B. the same answer whatever order the rows come in");

  // ---------------------------------------------------------------- C
  const id1 = row("s1").id;
  const acc = M.m2bRulesOnly(twob, books, {[id1]: "accept"}), rej = M.m2bRulesOnly(twob, books, {[id1]: "reject"});
  const ra = acc.rows.find(r => r.id === id1);
  ok(ra && ra.st === "matched-ai" && ra.accepted && /accepted by a person/.test(ra.why.join()), "C. accepted: matched, \"accepted by a person\"");
  ok(!rej.rows.some(r => r.id === id1) && rej.left2b.includes("s1") && rej.leftBooks.includes("s1"), "C. rejected: both left over");
  const rules = M.m2bRules(twob, books), aiFirst = M.m2bAiApply(twob, books, rules, [{g: ["s1"], b: ["s1"], kind: "typo", confidence: "high", reason: "digits swapped"}], {});
  const rf = aiFirst.rows.find(r => r.g.includes("s1"));
  ok(rf && rf.st === "matched-ai" && !rf.rule && aiFirst.rows.filter(r => r.g.includes("s1")).length === 1, "C. the AI's pair of the same documents comes first (matched by AI, once)");
  ok(rules.left2b.includes("s1") && rules.leftBooks.includes("s1"), "C. slip documents stay left over for the AI to see");

  // ---------------------------------------------------------------- D
  const HTML = path.join(__dirname, "..", "site-test", "index.html");
  if (!fs.existsSync(HTML)) ok(false, "D. the app is not built (python3 build.py)");
  else {
    const {load} = require("./harness");
    const X = load(HTML, ["num", "r2", "GST2B", "M2B"]).x;
    ok(J(X.m2bRulesOnly(twob, books, {})) === J(after), "D. the app's rules give the server's answer");
    X.M2B.fyNow = () => "2026-27";
    X.M2B.st[X.M2B.key("09", "2026-27")] = {run: {result: after}};
    const links = X.M2B.aiLinks("09"), l1 = links.find(a => a.g === "s1");
    ok(l1 && l1.rule === "slip" && l1.st === "probable", "D. M2B.aiLinks carries the rule, so GST2B.run pairs it probable with no \"AI\" tag");
  }
  if (fs.existsSync(HTML)) rentSeries(HTML, M);
  // ---------------------------------------------------------------- F
  for (const [kind, same, far] of [["different amounts", false, false], ["all one amount", true, false], ["all one amount, 2B in April, books in October", true, true]]){
    const tw = [], bw = [], GS = "09AAACK1234K1Z5";
    for (let i = 0; i < 5000; i++){ const a = same ? 10000 : 1000 + i, d = "2026" + String(5 + (i % 6)).padStart(2, "0") + String(1 + (i % 28)).padStart(2, "0");
      tw.push(g("g" + i, GS, "A" + (100000 + i), far ? "20260405" : d, a, a * 0.18)); bw.push(b("b" + i, GS, "Z" + (900000 + i), far ? "20261005" : d, a, a * 0.18)); }
    const t0 = Date.now(), r0 = M.m2bRulesOnly(tw, bw, {}), ms = Date.now() - t0;
    ok(ms < 2000 && r0.counts.twobOnly === 5000, "F. 5,000 left over each side, " + kind + ": " + ms + " ms (under 2 s; about 0.2-0.3 s idle)");
  }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();

// E: the reviewer's rent series, through the app's GST2B.run and itcFinal (made-up company and suppliers)
function rentSeries(HTML, M){
  const vm = require("vm"), {load} = require("./harness");
  const NAMES = ["num", "r2", "xesc", "esc", "MONTHS", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "Books", "LedMaster", "GSTR", "GSTAdv", "GSTRev", "GSTAmend", "GST2B", "INR",
    "normName", "nameSim", "ITCT", "GSTSet", "CustIMS", "GSTF", "GSTQ", "ITCLock", "inregRows", "M2B"];
  const {ctx, x} = load(HTML, NAMES);
  const CMP = "09AAACZ1234A1Z5", reg = "09", G = x.GSTR, H = ["igst", "cgst", "sgst", "cess"];
  ctx.S.companies = {t: {id: "t", name: "Zeta", gstin: CMP, choices: {}}}; ctx.S.coId = "t"; ctx.CO = () => ctx.S.companies.t;
  ctx.saveBooks = () => {}; ctx.render = () => {}; ctx.Cloud = {st: {email: "t@zz.test"}};
  const APP = path.join(__dirname, "..", "app", "src", "lib");
  const strip = (f) => fs.readFileSync(path.join(APP, f), "utf8").replace(/^import .*$/mg, "").replace(/^export (const|function|async function) /mg, "$1 ");
  vm.runInContext("globalThis.__sync = (function(){" + strip("itcSync.js") + "\n; return {DECS, DEC_LABEL}; })();\n(function(){ const {DECS, DEC_LABEL} = globalThis.__sync;\n" + strip("itcFinal.js") + "\n})();", ctx);
  const V = (id, date, no, party, gstin, taxable, cgst) => ({id, type: "Purchase", date, no, party, gstin, pos: "", cmp: CMP, narr: "", hsn: [], cancel: false, opt: false,
    ent: [{l: "Office Expenses", a: -taxable}, {l: "Input CGST", a: -cgst}, {l: "Input SGST", a: -cgst}, {l: party, a: taxable + 2 * cgst}]});
  const row = (ym, gstin, party, no, date, taxable, cgst) => ({no, noN: no.replace(/[^A-Z0-9]/gi, "").toUpperCase(), ym, dir: 1, ims: "N", key: ym.slice(4) + ym.slice(0, 4) + "|b2b|" + gstin + "|" + no + "|" + date,
    pos: reg, rcm: false, sec: "b2b", typ: "R", val: taxable + 2 * cgst, cess: 0, cgst, sgst: cgst, igst: 0, date, gstin, party, itcavl: "Y", taxable, period: ym.slice(4) + ym.slice(0, 4)});
  const S1 = "09AABCA1111A1Z1", S3 = "09AABCM9012M1Z2", P = {[S1]: "Alpha", [S3]: "Mike"};
  const cases = [["r5", S3, "RENT-05", "20260501", S3, "RENT-05", "20260501", 50000], ["r4", S3, "RENT-04", "20260401", S3, "RENT-06", "20260601", 50000], ["e1", S1, "KT/3001", "20260505", S1, "KT/3001", "20260506", 1250]];
  const vs = [], twoBs = {};
  cases.forEach(([id, gs, no, d, bg, bno, bd, t]) => {
    vs.push(V(id, bd, bno, P[bg], bg, t, t * 0.09));
    const ym = d.slice(0, 6), per = ym.slice(4) + ym.slice(0, 4), k = CMP + "|" + per;
    (twoBs[k] = twoBs[k] || {ym, gstin: CMP, period: per, rows: []}).rows.push(row(ym, gs, P[gs].toUpperCase(), no, d, t, t * 0.09));
  });
  for (let m = 4; m <= 15; m++){ const ym = (m <= 12 ? "2026" : "2027") + String(m <= 12 ? m : m - 12).padStart(2, "0"), per = ym.slice(4) + ym.slice(0, 4); twoBs[CMP + "|" + per] = twoBs[CMP + "|" + per] || {ym, gstin: CMP, period: per, rows: []}; }
  const bb = {cid: "t", vouchers: vs, meta: {from: "20260401", to: "20270331", gstins: [CMP], bills: 1}, under: {}, groups: {"Sundry Creditors": "Current Liabilities"}, gstins: {}, states: {}, challans: [], alloc: {}, certs: [], twoBs,
    gstOpen: {[reg]: {igst: 0, cgst: 0, sgst: 0, cess: 0}}};
  Object.values(P).forEach(p => { bb.under[p] = "Sundry Creditors"; });
  bb.map = x.Books.mapLedgers(vs, {});
  const set = (n, o) => { bb.map[n] = Object.assign(bb.map[n] || {n: 0}, o, {ok: true, byHand: true}); };
  ["CGST", "SGST"].forEach((t) => { set(t, {what: "gst", kind: "gst", tax: t, side: "output", reg}); set("Input " + t, {what: "gst", kind: "gst", tax: t, side: "input", reg}); });
  ctx.S.books = bb; G._carry = null; x.GST2B._memo = null;
  x.M2B.fyNow = () => "2026-27";
  const inp = x.M2B.inputs(reg, "2026-27"), res = x.m2bRulesOnly(inp.twob, inp.books, {});
  x.M2B.st[x.M2B.key(reg, "2026-27")] = {run: {result: res}};
  x.GST2B._memo = null; G._carry = null;
  const r = x.GST2B.run(reg);
  ok(!res.rows.some(z => z.rule === "slip") && !r.pairs.some(z => z.p.no === "RENT-04"), "E. RENT-04 (2B, April) and RENT-06 (books, June) are never paired: " + x.m2bLine(res.counts));
  const tax = (o) => Math.round(H.reduce((a, k) => a + ((o || {})[k] || 0), 0) * 100) / 100;
  G._carry = null;
  const jun = tax(G.threeBm("202606", reg).other);
  ok(jun === 0, "E. June's 4(A)(5) stays " + jun + " (RENT-06 is in no 2B: held back)");
}
