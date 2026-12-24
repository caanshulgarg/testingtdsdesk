// node tests/run_itr_next_ay.mjs - next-tax-use2: the ITR module's AY 2027-28 (tax year 2026-27) figures. law.js (NEXT)
// and check.js (NEXT_CHECK, typed apart) agree on every figure; each is the verified rule of tax_rates (area income_tax:
// the seed of server/tax-watch, the government's pages); what no verified rule gives is missing in both and said as
// "rates not confirmed yet"; the non-audit business due date is 31 August from AY 2026-27 (31 July before); AY 2026-27's
// own figures (what returns were filed with) are unchanged.
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..");
const L = await import(path.join(ROOT, "app/src/lib/itr/law.js"));
const C = await import(path.join(ROOT, "app/src/lib/itr/check.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a, (k, v) => (v === Infinity ? "inf" : v)) === JSON.stringify(b, (k, v) => (v === Infinity ? "inf" : v));

console.log("the two copies");
ok(Object.keys(L.NEXT).filter((k) => k !== "src").every((k) => eq(L.NEXT[k], C.NEXT_CHECK[k])) && Object.keys(C.NEXT_CHECK).every((k) => k in L.NEXT), "law.js NEXT and check.js NEXT_CHECK: every figure the same");
ok(!/^import |from "\.\/law\.js"/m.test(fs.readFileSync(path.join(ROOT, "app/src/lib/itr/check.js"), "utf8")), "check.js imports nothing (not law.js)");
ok(eq(L.NEXT_MISSING.map((m) => m[0]), C.MISSING_2027), "the same parts missing in both (" + C.MISSING_2027 + ")");

console.log("from the verified rules (the seed of tax_rates)");
const seed = fs.readFileSync(path.join(ROOT, "server/tax-watch/seed-272-tax-rates.sql"), "utf8");
const rows = [...seed.matchAll(/\('income_tax', '((?:[^']|'')*)', '((?:[^']|'')*)', '((?:[^']|'')*)', '([0-9-]+)', (null|'[0-9-]+')/g)]
  .map((m) => ({ code: m[1].replace(/''/g, "'"), value: JSON.parse(m[3].replace(/''/g, "'")), from: m[4], to: m[5] === "null" ? null : m[5].slice(1, -1) }));
const rule = (re) => rows.filter((r) => re.test(r.code) && r.value.verified === true && r.from <= "2026-04-01" && (!r.to || r.to >= "2027-03-31"));
const text = (re) => (rule(re)[0] || { value: {} }).value.value_text || "";
ok(/0-4,00,000 nil; 4,00,001-8,00,000 5%; 8,00,001-12,00,000 10%; 12,00,001-16,00,000 15%; 16,00,001-20,00,000 20%; 20,00,001-24,00,000 25%; above 24,00,000 30%/.test(text(/new regime slabs .*s\.202/)), "new regime slabs: s.202's");
ok(/0-2,50,000 nil; 2,50,001-5,00,000 5%; 5,00,001-10,00,000 20%; above 10,00,000 30%/.test(text(/^Old regime slabs - individual below 60/)), "old regime slabs");
ok(/60,000 if income <= 12,00,000/.test(text(/Rebate s\.156 .*new regime/)) && /12,500 if total income <= 5,00,000/.test(text(/Rebate s\.156 .*old regime/)), "rebate s.156: 60,000 to 12 lakh (new), 12,500 to 5 lakh (old)");
ok(/^14% of book profit/.test(text(/^MAT on book profit/)) && L.NEXT.company.mat === 0.14, "MAT 14%, final (FA 2026)");
ok(/tax year 2024-25 <= Rs 400 crore/.test(text(/^Domestic company - normal rate/)) && L.NEXT.company.basisFy === "2024-25", "company 25%: turnover of 2024-25 up to 400 crore");
ok(/^31 August/.test(text(/non-audit business\/profession/)) && /^31 July/.test(text(/ITR-1\/ITR-2 and other non-business/)) && /^31 October/.test(text(/company \/ audited assessee/)), "due dates: 31 Aug (non-audit business), 31 Jul (no business), 31 Oct (audit)");
ok(/Rs 1,000 if total income <= 5,00,000; else Rs 5,000/.test(text(/^Late filing fee/)), "234F (s.428(a)): 1,000 / 5,000");
ok(/Turnover > 1 Cr; 10 Cr/.test(text(/Tax audit threshold .*business/)) && /50 L/.test(text(/Tax audit threshold .*profession/)), "44AB (s.63): 1 crore, 10 crore, 50 lakh");
ok(!rule(/111A|112A|capital gain/i).length, "no verified rule for the capital gains rates: so they are missing, not guessed");

console.log("missing: rates not confirmed yet");
const sp = L.nextLaw("special");
ok(sp.value === null && /^rates not confirmed yet: capital gains/.test(sp.note), "special rates: null, \"" + sp.note + "\"");
ok(L.nextLaw("via").value === null && L.nextLaw("forms").value === null && L.nextLaw("nosuch").note === "rates not confirmed yet: nosuch", "Chapter VI-A, the forms, anything else not held: not confirmed");
ok(L.nextLaw("cess").value === 0.04 && L.nextLaw("cess").note === "", "a verified figure: its value");
ok(!("special" in L.NEXT) && !("via" in L.NEXT) && !("special" in C.NEXT_CHECK), "never in the sets");
ok(/^AY 2027-28 \(tax year 2026-27\): rates not confirmed yet for capital gains/.test(L.nextNote()), "the page's line: " + L.nextNote());

console.log("the due date by year; AY 2026-27 unchanged");
ok(L.dueNonAuditBusiness("2025-26") === "20250731" && L.dueNonAuditBusiness("2026-27") === "20260831" && L.dueNonAuditBusiness("2027-28") === "20270831", "non-audit business: 31 Jul to AY 2025-26, 31 Aug from AY 2026-27");
ok(L.DUE.nonAudit === L.dueNonAuditBusiness(L.AY) && eq(L.DUE, { nonAudit: "20260831", audit: "20261121", tp: "20261130" }), "AY 2026-27's DUE as filed (audit: 21-11-2026, CBDT Circular 7/2026)");
ok(L.CO_RATE.mat === 0.15 && L.CO_RATE.basisFy === "2023-24" && eq(L.SLABS.new, L.NEXT.slabs.new), "AY 2026-27's own figures untouched (MAT 15%, basis 2023-24)");

console.log(fails ? "\n" + fails + " FAILED" : "\nall ok");
process.exit(fails ? 1 : 0);
