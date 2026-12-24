// node --test server/tax-watch/seed_test.mjs (run by tests/run_tax_watch.py, which also runs the SQL twice on pg_stand).
// The seed loader with small made-up CSVs: each file's rows become tax_rates rows (created_by 'seed'), a secondary or
// non-government source is not verified, quoted commas survive, a row without a start date is left out, a missing
// file is skipped, and the same input gives the same SQL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSql, hsnCodes, parseCsv, rowsFrom, SOURCES } from "./seed.js";
import { madeUp } from "./fixtures/seed_csvs.mjs";

test("CSV with quotes, commas and blank lines", () => {
  assert.deepEqual(parseCsv('a,b\n1,"x, ""y"""\n\n2,\n'), [{ a: "1", b: 'x, "y"' }, { a: "2", b: "" }]);
});

test("HSN and SAC cells as the notifications print them", () => {
  assert.deepEqual(hsnCodes("2106"), ["2106"]);
  assert.deepEqual(hsnCodes("0101 21 00, 0101 29"), ["01012100", "010129"]);
  assert.deepEqual(hsnCodes("8703 21 or 8703 22"), ["870321", "870322"]);
  assert.deepEqual(hsnCodes("1701 or1702"), ["1701", "1702"]);
  assert.deepEqual(hsnCodes("0910 [other than 0910 11 10,"), ["0910"], "an exclusion is not a code");
  assert.deepEqual(hsnCodes("2106 (other than 21069020)"), ["2106"]);
  assert.deepEqual(hsnCodes("0507 (Except 050790)"), ["0507"]);
  assert.deepEqual(hsnCodes("0203, 0204, All goods, fresh or chilled 0207"), ["0203", "0204", "0207"], "description text mixed in");
  assert.deepEqual(hsnCodes("Any chapter"), [], "no code");
  assert.deepEqual(hsnCodes("90 or any other Chapter"), [], "any chapter is not chapter 90");
});

test("rows from each file", () => {
  const dir = madeUp();
  const { rows, skipped } = rowsFrom(dir, ["tds_tcs.csv", "gst_rates.csv", "gst_rcm.csv", "income_tax.csv", "payroll_dues.csv"]);
  assert.equal(skipped.length, 1, "a past rule with no start date: " + skipped.join(" | "));
  assert.match(skipped[0], /194IA/);
  const q = rows.find((r) => r.code === "194Q");
  assert.deepEqual([q.effective_from, q.value.verified, q.value.start_date_unknown], ["2026-12-20", false, true], "no start date: loaded from the day checked, not verified");
  const j = rows.find((r) => r.code === "194J");
  assert.equal(j.area, "tds_tcs");
  assert.equal(j.value.rate_pct, 2);
  assert.equal(j.value.threshold_single_inr, 50000);
  assert.equal(j.value.conditions, "made up, with a comma");
  assert.equal(j.value.verified, true);
  assert.equal(rows.find((r) => r.code === "194H").value.verified, false, "secondary");
  assert.equal(rows.find((r) => r.code === "194C").value.verified, false, "not a government site");
  assert.equal(rows.find((r) => r.code === "393(1)").value.verified, false, "primary_bill: the Finance Bill as introduced");
  assert.equal(rows.find((r) => r.code === "392(1)").value.rate_pct, "average rate (slab)", "a rate in words is kept as words");
  assert.equal(rows.find((r) => r.code === "392(1)").value.verified, true, "primary on a government site");
  const g = rows.filter((r) => r.area === "gst" && r.code === "2106");
  assert.deepEqual(g.map((r) => [r.code, r.value.rate_pct, r.effective_to]), [["2106", 12, "2025-09-21"], ["2106", 5, null]]);
  const cars = rows.filter((r) => r.code === "8703");
  assert.deepEqual(cars.map((r) => r.value.rate_pct), [18, 40], "one HSN, two rows by description");
  assert.deepEqual(rows.filter((r) => r.item === "Live horses").map((r) => r.code), ["01012100", "010129"], "one row a code");
  assert.equal(rows.find((r) => r.code === "0910").value.hsn_text, "0910 [other than 0910 11 10,", "the printed cell kept");
  assert.deepEqual(rows.filter((r) => r.item === "Exempt (sec 11).").map((r) => r.code), ["0203", "0204", "0207"], "no description: the conditions name it");
  const any = rows.find((r) => r.item === "Goods in a made-up any-chapter entry");
  assert.equal(any.code, "any:goods-in-a-made-up-any-chapter-entry");
  const rcm = rows.filter((r) => r.code.startsWith("rcm:"));
  assert.deepEqual(rcm.map((r) => r.code), ["rcm:0801", "rcm:9967"]);
  assert.equal(rcm[1].value.rcm, true);
  assert.equal(rcm[1].value.supplier, "A goods transport agency");
  assert.equal(rcm[1].value.notes, "made-up note");
  assert.equal(rcm[1].value.verified, true, "official");
  assert.equal(rows.find((r) => r.area === "income_tax").value.amount_inr, 75000);
  assert.equal(rows.find((r) => r.area === "payroll").code, "pt:MH", "professional tax: the state in the code");
  assert.deepEqual(rows.filter((r) => r.area === "payroll").map((r) => r.code), ["pt:MH", "pt:TN", "EPF employer contribution"]);
  assert.equal(rows.find((r) => r.code === "EPF employer contribution").value.value_text, "12% of wages", "words kept as words");
});

test("every research file is loaded by default", () => {
  const { rows } = rowsFrom(madeUp());
  assert.deepEqual([...new Set(rows.map((r) => r.area))].sort(), ["gst", "income_tax", "payroll", "tds_tcs"]);
});

test("the SQL: seed rows, sources, safe twice by its form, the same each time", () => {
  const dir = madeUp();
  const a = buildSql(dir), b = buildSql(dir);
  assert.equal(a, b);
  assert.match(a, /^begin;/m);
  assert.match(a, /commit;\s*$/);
  assert.match(a, /where not exists/);
  assert.match(a, /set local lock_timeout/);
  assert.match(a, /\(x\.value - 'checked_on'\) = \(v\.value::jsonb - 'checked_on'\)/, "two rows differing only in value are both kept");
  assert.match(a, /on conflict \(name\) do nothing/);
  assert.match(a, /'seed'/);
  assert.match(a, /"conditions":"made up, with a comma"/);
  assert.ok(SOURCES.filter((s) => s.list_url.startsWith("https://taxinformation.cbic.gov.in/api/") && s.active !== false).length === 5, "the 5 CBIC sources, active");
  assert.ok(SOURCES.some((s) => s.list_url.endsWith("/fetchNotificationByCategory/1000001/Central%20Tax%20(Rate)")), "the category as CBIC wants it");
  assert.ok(SOURCES.length >= 9 && SOURCES.every((s) => /^https:\/\/[^/]*\.(gov|nic)\.in\//.test(s.list_url)), "government listing pages only");
});

test("exemptions (gst_nil.csv) are nil: rules, never a GST rate code", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nil-"));
  fs.writeFileSync(path.join(dir, "gst_nil.csv"), "kind,hsn_sac,description,rate_pct,cess_pct,conditions,rcm,effective_from,effective_to,notification,source_url,source_quality,checked_on\n" +
    "service,Heading 9961 or Heading 9962,12/2017 S.11A: Fair Price Shops,0,0,,N,2017-11-15,,12/2017-CT(R) S.11A,https://taxinformation.cbic.gov.in/view-pdf/1000960/ENG/Notifications,official,2026-12-24\n");
  const { rows } = rowsFrom(dir, ["gst_nil.csv"]);
  assert.deepEqual(rows.map((r) => r.code), ["nil:9961", "nil:9962"]);
  assert.ok(rows.every((r) => r.area === "gst" && r.value.rate_pct === 0 && r.value.verified));
});
