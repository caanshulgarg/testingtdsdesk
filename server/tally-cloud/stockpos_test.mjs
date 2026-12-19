// node server/tally-cloud/stockpos_test.mjs (no Deno needed): a part of a day's stock positions is taken only whole and
// within bounds (bridge 2.5.36, migration 254). Made-up items only.
import assert from "node:assert/strict";
import { stockPosPart, STOCK_POS_MAX } from "./stockpos.js";

const item = (i) => ["si-" + i, 10 + i, "ZZ Item " + i, "Nos", "12.00", "-1200.50"];
const p = stockPosPart({ at: "20261219", part: 0, parts: 3, items: [item(1), item(2)] });
assert.deepEqual(p, { asOf: "2026-12-19", part: 0, parts: 3, rows: [["si-1", 11, "ZZ Item 1", "Nos", "12.00", "-1200.50"], ["si-2", 12, "ZZ Item 2", "Nos", "12.00", "-1200.50"]] });
// a row that is not one is left for the database to count; names and units cut to the column sizes
assert.equal(stockPosPart({ at: "20261219", part: 1, parts: 2, items: [["x"], item(3)] }).rows.length, 1);
assert.equal(stockPosPart({ at: "20261219", part: 0, parts: 1, items: [["g", 1, "N".repeat(500), "U".repeat(90), "1", "1"]] }).rows[0][2].length, 200);
// refused: no day, a day that is not one, a part out of its parts, too many rows, no list
for (const b of [{ part: 0, parts: 1, items: [] }, { at: "20261332", part: 0, parts: 1, items: [] }, { at: "20261219", part: 2, parts: 2, items: [] },
  { at: "20261219", part: -1, parts: 1, items: [] }, { at: "20261219", part: 0, parts: 1, items: Array.from({ length: STOCK_POS_MAX + 1 }, (_, i) => item(i)) },
  { at: "20261219", part: 0, parts: 1 }, null]) {
  assert.equal(stockPosPart(b), null, JSON.stringify(b)?.slice(0, 80));
}
assert.ok(stockPosPart({ at: "20261219", part: 0, parts: 1, items: Array.from({ length: STOCK_POS_MAX }, (_, i) => item(i)) }));
console.log("stockpos: all passed");
