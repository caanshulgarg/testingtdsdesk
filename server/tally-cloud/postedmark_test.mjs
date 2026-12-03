// node server/tally-cloud/postedmark_test.mjs (no Deno needed): migration 227's "posted" mark as tally-ingest passes it on
// (tellday.js postedOf), and the hand-out rule index.ts applies to tally_gap_front's items (mirrored here: a posted item
// is never dropped for 197's hold read a moment before; an item without the mark is, as before)
import assert from "node:assert/strict";
import { postedOf } from "./tellday.js";

const M = "2026-12-03T09:41:07.123456Z";
assert.equal(postedOf({ day: "20261203", posted: M }), M);
assert.equal(postedOf({ day: "20261203", posted: "2026-12-03T09:41:07Z" }), "2026-12-03T09:41:07Z");
for (const bad of [true, 1, null, undefined, "", " " + M, M + "x", "2026-12-03 09:41:07Z", "2026-13-45T99:99:99Z", "<x/>", "2026-12-03T09:41:07.1234567890Z", {}, []]) {
  assert.equal(postedOf({ day: "20261203", posted: bad }), "", JSON.stringify(bad));
}
for (const bad of [null, undefined, "x", 5, []]) assert.equal(postedOf(bad), "");

// index.ts periodDaysFor, tally_gap_front's items: (!posted && isHeld(day)) -> left out; the item carries posted only when marked
const handOut = (items, held) => {
  const out = [];
  for (const d of items) {
    const day = String(d?.day || ""), posted = postedOf(d);
    if (!/^\d{8}$/.test(day) || (!posted && held.has(day)) || out.some((x) => x.day === day)) continue;
    out.push({ day, fetch: true, kind: "check", ...(posted ? { posted } : {}) });
  }
  return out;
};
assert.deepEqual(handOut([{ day: "20261203", posted: M }], new Set(["20261203"])), [{ day: "20261203", fetch: true, kind: "check", posted: M }]);
assert.deepEqual(handOut([{ day: "20261203" }], new Set(["20261203"])), []);
assert.deepEqual(handOut([{ day: "20261203" }], new Set()), [{ day: "20261203", fetch: true, kind: "check" }]);
assert.deepEqual(handOut([{ day: "20261203", posted: true }], new Set()), [{ day: "20261203", fetch: true, kind: "check" }]);
console.log("postedmark_test: all passed");
