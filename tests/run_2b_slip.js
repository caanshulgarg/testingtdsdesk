// node tests/run_2b_slip.js - next-oss-fuzzy2b: an invoice number typed with one slip, under the same GSTIN
// (server/_shared/match2b.js m2bSlip, m2bRules step d, m2bAiApply step c). Made-up suppliers and figures only.
//   A. m2bSlip: one character changed, added, left out or two swapped is a slip; the next number of a series
//      ("RENT-4", "RENT-5"), a number split differently ("A/1/23", "A/12/3") and short numbers are not
//   B. a realistic made-up year (3 suppliers, 30 bills): the counts before (no step d) and after; every slip pair is
//      "probable" (never matched by itself), only under the same GSTIN, never with other amounts, never when another
//      left-over bill of that GSTIN has the same amounts; the same answer whatever order
//   C. a person's accept makes it matched ("accepted by a person"), a reject leaves both over; an AI pair of the same
//      documents comes first
//   D. the app (site-test/index.html): the same rules, and M2B.aiLinks carries the rule so GST2B.run puts no "AI" tag on it
const path = require("path"), fs = require("fs");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = JSON.stringify;

(async () => {
  const M = await import(path.join(__dirname, "..", "server", "_shared", "match2b.js"));
  const slip = (a, b) => M.m2bSlip(M.m2bNormNo(a), M.m2bNormNo(b));
  // ---------------------------------------------------------------- A
  [["INV/1234", "INV/1243"], ["SI-1090", "SI-109"], ["TX-4417", "TX-4411"], ["KT/7781/26-27", "KT-7787"], ["AB12CD", "AB12CE"]]
    .forEach(([a, b]) => ok(slip(a, b), "A. one slip: " + a + " / " + b));
  [["INV-45", "INV-46"], ["RENT-4", "RENT-5"], ["A/1/23", "A/12/3"], ["12", "21"], ["INV/0045", "inv-45"], ["INV-1234", "INV-4321"], ["X-9", "Y-9"]]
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
  // 5 slips, the amounts the same: should become probable
  twob.push(g("s1", S1, "INV/7812", "20260610", 48200, 8676));       books.push(b("s1", S1, "INV/7821", "20260611", 48200, 8676));   // two digits swapped
  twob.push(g("s2", S2, "RP-10904", "20260615", 9900, 1782));        books.push(b("s2", S2, "RP-1094", "20260615", 9900, 1782));     // a digit left out
  twob.push(g("s3", S3, "MT/26-27/5530", "20260702", 15000, 2700));  books.push(b("s3", S3, "MT-5536", "20260702", 15000, 2700));    // a digit changed (year written too)
  twob.push(g("s4", S1, "INV/8001", "20260501", 7300, 1314));        books.push(b("s4", S1, "INV/8010", "20260820", 7300, 1314));    // swapped, booked 3 months later (same year)
  twob.push(g("s5", S2, "RP-2250", "20260901", 61000, 10980));       books.push(b("s5", S2, "RP-22560", "20260903", 61000, 10980));  // a digit added
  // traps: each should stay over
  twob.push(g("t1", S1, "INV/9100", "20260910", 5000, 900));         books.push(b("t1", S1B, "INV/9101", "20260910", 5000, 900));    // another GSTIN (same PAN)
  twob.push(g("t2", S2, "RP-3300", "20261001", 8000, 1440));         books.push(b("t2", "", "RP-3030", "20261001", 8000, 1440));     // no GSTIN in the books
  twob.push(g("t3", S3, "MT-6610", "20261005", 12000, 2160));        books.push(b("t3", S3, "MT-6601", "20261005", 12000, 2250));    // a slip, the tax differs
  twob.push(g("t4", S1, "RENT-04", "20260401", 50000, 9000));        books.push(b("t4", S1, "RENT-05", "20260501", 50000, 9000));    // the next bill of a series
  twob.push(g("t5a", S2, "SRV-1170", "20261101", 2000, 360));        books.push(b("t5", S2, "SRV-1107", "20261101", 2000, 360));     // two 2B bills could be it
  twob.push(g("t5b", S2, "SRV-1701", "20261102", 2000, 360));
  twob.push(g("t6", S3, "MT-7700", "20260315", 3000, 540));          books.push(b("t6", S3, "MT-7070", "20260402", 3000, 540));      // another financial year
  const before = M.m2bAiApply(twob, books, Object.assign(M.m2bRules(twob, books), {slip: []}), [], {});
  const after = M.m2bRulesOnly(twob, books, {});
  console.log("  before: " + M.m2bLine(before.counts) + "\n  after:  " + M.m2bLine(after.counts));
  const row = k => after.rows.find(r => r.g.includes(k));
  ["s1", "s2", "s3", "s4", "s5"].forEach(k => ok(row(k) && row(k).st === "probable" && row(k).rule === "slip" && J(row(k).b) === J([k]) && /one character differs/.test(row(k).why[0]),
    "B. slip " + k + ": probable, with \"" + ((row(k) || {}).why || [""])[0] + "\""));
  ["t1", "t2", "t3", "t4", "t5a", "t5b", "t6"].forEach(k => ok(!row(k) && after.left2b.includes(k), "B. trap " + k + ": left over"));
  ok(after.rows.filter(r => r.rule === "slip").every(r => r.st === "probable"), "B. no slip is ever matched by itself");
  ok(before.counts.matched === 20 && after.counts.matched === 20 && before.counts.probable === 0 && after.counts.probable === 5 && after.counts.twobOnly === before.counts.twobOnly - 5,
    "B. 20 matched either way; 5 of the 12 left-over 2B bills become probable (" + before.counts.twobOnly + " -> " + after.counts.twobOnly + " in 2B only)");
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
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
