// node --test server/tax-watch/seed_test.mjs (run by tests/run_tax_watch.py, which also runs the SQL twice on pg_stand).
// The seed loader with small made-up CSVs: each file's rows become tax_rates rows (created_by 'seed'), a secondary or
// non-government source is not verified, quoted commas survive, a row without a start date is left out, a missing
// file is skipped, and the same input gives the same SQL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSql, parseCsv, rowsFrom, SOURCES } from "./seed.js";
import { madeUp } from "./fixtures/seed_csvs.mjs";

test("CSV with quotes, commas and blank lines", () => {
  assert.deepEqual(parseCsv('a,b\n1,"x, ""y"""\n\n2,\n'), [{ a: "1", b: 'x, "y"' }, { a: "2", b: "" }]);
});

test("rows from each file", () => {
  const dir = madeUp();
  const { rows, skipped } = rowsFrom(dir);
  assert.equal(skipped.length, 1, "the row with no start date");
  assert.match(skipped[0], /194Q/);
  const j = rows.find((r) => r.code === "194J");
  assert.equal(j.area, "tds_tcs");
  assert.equal(j.value.rate_pct, 2);
  assert.equal(j.value.threshold_single_inr, 50000);
  assert.equal(j.value.conditions, "made up, with a comma");
  assert.equal(j.value.verified, true);
  assert.equal(rows.find((r) => r.code === "194H").value.verified, false, "secondary");
  assert.equal(rows.find((r) => r.code === "194C").value.verified, false, "not a government site");
  const g = rows.filter((r) => r.area === "gst");
  assert.deepEqual(g.map((r) => [r.code, r.value.rate_pct, r.effective_to]), [["2106", 12, "2025-09-21"], ["2106", 5, null]]);
  assert.equal(rows.find((r) => r.area === "income_tax").value.amount_inr, 75000);
  assert.equal(rows.find((r) => r.area === "payroll").code, "MH:Professional tax monthly");
  assert.equal(rows.length, 7);
});

test("the SQL: seed rows, sources, safe twice by its form, the same each time", () => {
  const dir = madeUp();
  const a = buildSql(dir), b = buildSql(dir);
  assert.equal(a, b);
  assert.match(a, /^begin;/m);
  assert.match(a, /commit;\s*$/);
  assert.match(a, /where not exists/);
  assert.match(a, /on conflict \(name\) do nothing/);
  assert.match(a, /'seed'/);
  assert.match(a, /"conditions":"made up, with a comma"/);
  assert.ok(SOURCES.length >= 9 && SOURCES.every((s) => /^https:\/\/[^/]*\.(gov|nic)\.in\//.test(s.list_url)), "government listing pages only");
});
