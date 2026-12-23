// node tests/run_tax_rates.mjs - app/src/lib/taxRates.js (next-tax-use, phase 1: warnings only) on a mocked loader of
// tax_rates (migration 271): GST slabs either side of 22-09-2025, one rate / several for an HSN, reverse charge, TDS rules
// by date and payee, and the built-in values while the live rules cannot load.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const T = await import(path.join(SRC, "app/src/lib/taxRates.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const g = (code, rate, from, to, o = {}) => ({ code, item: o.item || "item " + code, value: Object.assign({ rate_pct: rate, verified: true, notification: o.n || "9/2025-CT(R)" }, o.v || {}), effective_from: from, effective_to: to || null, status: "active" });
const ROWS = {
  gst: [
    g("0402", 5, "2025-09-22"), g("8471", 18, "2025-09-22"), g("2402", 28, "2025-09-22", "2026-01-31"), g("2402", 40, "2026-02-01", null, { n: "19/2025-CT(R)" }),
    g("69041000", 12, "2025-09-22", null, { n: "14/2025-CT(R)" }), g("7108", 3, "2025-09-22"), g("7102", 0.25, "2025-09-22"), g("7104", 1.5, "2025-09-22"), g("0101", 0, "2025-09-22"),
    g("8703", 18, "2025-09-22", null, { item: "Motor cars, small" }), g("8703", 40, "2025-09-22", null, { item: "Motor cars, other" }),
    g("8517", 12, "2017-07-01", "2025-09-21"), g("8517", 18, "2025-09-22"),
    g("9999", 7, "2025-09-22", null, { v: { verified: false } }),                         // not verified: never used
    g("0910", 5, "2025-09-22", null, { v: { hsn_text: "0910 [other than 0910 11 10]" } }),
    g("rcm:9967", undefined, "2017-07-01", null, { item: "GTA services", v: { rcm: true } }),
  ],
  tds_tcs: [
    { code: "194H", item: "Commission", value: { rate_pct: 5, section_old: "194H", payee_type: "resident (any)", threshold_aggregate_inr: 15000, verified: true }, effective_from: "2024-04-01", effective_to: "2024-09-30" },
    { code: "194H", item: "Commission", value: { rate_pct: 2, section_old: "194H", payee_type: "resident (any)", threshold_aggregate_inr: 20000, verified: true }, effective_from: "2025-04-01", effective_to: "2026-03-31" },
    { code: "393(1) Sl.1(ii)", item: "Commission", value: { rate_pct: 2, section_old: "194H", section_new: "393(1) Sl.1(ii)", payee_type: "resident (any)", threshold_aggregate_inr: 20000, verified: true }, effective_from: "2026-04-01" },
    { code: "393(1) Sl.6(i)", item: "Contractor — resident individual/HUF", value: { rate_pct: 1, section_old: "194C", payee_type: "resident individual/HUF", threshold_single_inr: 30000, verified: true }, effective_from: "2026-04-01" },
    { code: "393(1) Sl.6(i)", item: "Contractor — resident other", value: { rate_pct: 2, section_old: "194C", payee_type: "resident other", threshold_single_inr: 30000, verified: true }, effective_from: "2026-04-01" },
  ],
};
let asked = [];
const loader = async (area) => { asked.push(area); return ROWS[area] || []; };

console.log("built-in, before anything loads (never blocks)");
T.reset();
ok(T.source() === "built-in", "source is built-in");
ok(T.gstSlabsOn("2026-10-01").includes(12) && T.gstSlabsOn("2026-10-01").includes(28), "built-in keeps today's hardcoded list (" + T.gstSlabsOn("2026-10-01") + ")");
ok(T.gstRateFor("0402", "2026-10-01") === null && T.rcmOn("9967", "2026-10-01") === null && T.tdsRuleFor("194C", "2026-10-01") === null, "no live rule: null, not a guess");

console.log("a loader that fails: still built-in, and no error");
T.reset(); await T.load(async () => { throw Error("offline"); });
ok(T.source() === "built-in" && T.gstSlabsOn("2026-10-01").length > 5, "a failed load: built-in");

console.log("live");
T.reset(); asked = []; await T.load(loader);
ok(T.source() === "live", "source is live");
ok(eq(asked.sort(), ["gst", "tds_tcs"]), "one load an area (" + asked + ")");
await T.load(loader); ok(asked.length === 2, "the same day again: not asked again");
const after = T.gstSlabsOn("2026-10-01"), before = T.gstSlabsOn("2025-09-21");
ok(eq(after, [0, 0.1, 0.25, 1, 1.5, 3, 5, 12, 18, 40]), "after 22-09-2025: the rates in force (" + after + "; 12 for bricks, 28 gone after 31-01-2026, 0.1 merchant export and 1% housing always)");
ok(!after.includes(7), "an unverified rule is not used");
ok(T.gstSlabsOn("2025-10-15").includes(28), "28% in force for tobacco until 31-01-2026");
ok(before.includes(12) && before.includes(28) && !before.includes(40), "before 22-09-2025: 12 and 28 are rates, 40 is not (" + before + ")");
ok(eq(T.gstSlabsOn("20261001"), after) && eq(T.gstSlabsOn("01-10-2026"), after), "Tally (yyyymmdd) and dd-mm-yyyy dates read the same");

console.log("one HSN");
let x = T.gstRateFor("0402", "2026-10-01");
ok(x && x.rate === 5 && x.from === "2025-09-22" && x.notification === "9/2025-CT(R)", "0402: 5% (" + JSON.stringify(x) + ")");
ok(T.gstRateFor("24021010", "2026-03-01").rate === 40 && T.gstRateFor("2402 10 10", "2025-12-01").rate === 28, "the heading's rule for a longer HSN, by date");
ok(T.gstRateFor("8517", "2025-09-01").rate === 12 && T.gstRateFor("8517", "2025-09-22").rate === 18, "either side of 22-09-2025");
x = T.gstRateFor("8703", "2026-10-01");
ok(x && x.several && eq(x.rates, [18, 40]), "8703: several (" + JSON.stringify(x && x.rates) + ")");
x = T.gstRateFor("8703", "2026-10-01", "Motor cars, other than small");
ok(x && x.several, "a description that is not exactly one rule's: still several");
ok(T.gstRateFor("8703", "2026-10-01", "Motor cars, small").rate === 18, "a description that is one rule's item: that rule");
ok(T.gstRateFor("1234", "2026-10-01") === null && T.gstRateFor("", "2026-10-01") === null && T.gstRateFor("84", "2026-10-01") === null, "no rule, no HSN, or a chapter only: null");
ok(T.gstRateFor("0910", "2026-10-01").rate === 5 && T.gstRateFor("09101110", "2026-10-01").several, "a heading's rule that leaves some codes out: not said for a longer HSN");
ok(T.rcmOn("996791", "2026-10-01") && T.rcmOn("996791", "2026-10-01").item === "GTA services" && T.rcmOn("8471", "2026-10-01") === null, "reverse charge by SAC");

ok(T.hsnRateWarning("69041000", 18, "2026-10-01") === "GST on 69041000 is 12% from 22-09-2025 (Notification 14/2025-CT(R)); this bill has 18%.", "a bill's rate other than the HSN's one live rate: said (" + T.hsnRateWarning("69041000", 18, "2026-10-01") + ")");
ok(T.hsnRateWarning("69041000", 12, "2026-10-01") === "" && T.hsnRateWarning("8703", 28, "2026-10-01") === "" && T.hsnRateWarning("1234", 5, "2026-10-01") === "" && T.hsnRateWarning("0402", "", "2026-10-01") === "", "the same rate, several rules, no rule or no rate: nothing said");

console.log("TDS");
ok(T.tdsRuleFor("194H", "2024-06-01").rate === 5 && T.tdsRuleFor("194-H", "2025-06-01").rate === 2 && T.tdsRuleFor("194H", "2026-06-01").code === "393(1) Sl.1(ii)", "194H by date: 5%, 2%, then the 2025 Act's section");
ok(T.tdsRuleFor("393(1) Sl.1(ii)", "2026-06-01").rate === 2, "by the new section too");
ok(T.tdsRuleFor("194C", "2026-06-01").several, "194C without the payee: several");
ok(T.tdsRuleFor("194C", "2026-06-01", "resident individual/HUF").rate === 1 && T.tdsRuleFor("194C", "2026-06-01", "resident other").rate === 2, "194C by payee");
ok(T.tdsRuleFor("194C", "2025-06-01") === null, "no live rule that day: null");

console.log("a new day loads again");
T.reset(); asked = []; await T.load(loader, "2026-12-23"); await T.load(loader, "2026-12-24");
ok(asked.length === 4, "two days, two loads an area (" + asked.length + ")");

console.log(fails ? "\n" + fails + " FAILED" : "\nall ok");
process.exit(fails ? 1 : 0);
