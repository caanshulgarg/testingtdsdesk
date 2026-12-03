// node server/tally-cloud/postedmark_test.mjs (no Deno needed): migration 227's "posted" mark as tally-ingest passes it on
// (tellday.js postedOf), and the hand-out rule index.ts applies to tally_gap_front's items (tellday.js gapItemTake and
// postedReadFor, the very functions index.ts calls). The independent review (F3, F4): a marked item passes 197's hold only
// to a bridge that reads the mark (2.5.23 or later); an older bridge gets no mark and 197's hold applies as before 227
// (left out, noted to be unstamped), so it is never charged a try for it; a day already in the answer without the mark
// gets the mark (tally_gap_front stamped its one-off already).
import assert from "node:assert/strict";
import { postedOf, gapItemTake, postedReadFor } from "./tellday.js";

const M = "2026-12-03T09:41:07.123456Z";
assert.equal(postedOf({ day: "20261203", posted: M }), M);
assert.equal(postedOf({ day: "20261203", posted: "2026-12-03T09:41:07Z" }), "2026-12-03T09:41:07Z");
for (const bad of [true, 1, null, undefined, "", " " + M, M + "x", "2026-12-03 09:41:07Z", "2026-13-45T99:99:99Z", "<x/>", "2026-12-03T09:41:07.1234567890Z", {}, []]) {
  assert.equal(postedOf({ day: "20261203", posted: bad }), "", JSON.stringify(bad));
}
for (const bad of [null, undefined, "x", 5, []]) assert.equal(postedOf(bad), "");

// postedReadFor: a bridge of 2.5.23 or later
for (const [v, want] of [["2.5.23", true], ["2.5.24", true], ["2.6.0", true], ["3.0.0", true], ["2.5.22", false], ["2.5.9", false], ["2.4.99", false], ["", false], [null, false], [undefined, false], ["2.5.23-beta", false], [" 2.5.23 ", true], [2.523, false]]) {
  assert.equal(postedReadFor(v), want, JSON.stringify(v));
}

// index.ts periodDaysFor, tally_gap_front's items, through gapItemTake as index.ts calls it
const CO = "MADE UP TRADERS 227";
const handOut = (items, held, postedBridge, out = []) => {
  const skipped = new Set();
  const isHeld = (d) => { if (!held.has(d)) return false; skipped.add(d); return true; };
  for (const d of items) {
    const day = String(d?.day || "");
    if (!/^\d{8}$/.test(day)) continue;
    const take = gapItemTake(out, CO, day, postedOf(d), postedBridge, isHeld);
    if (!take) continue;
    out.push({ company: CO, day, fetch: true, kind: "check", ...(take.posted ? { posted: take.posted } : {}) });
  }
  return { out, skipped: [...skipped] };
};
const D = "20261203", H = new Set([D]);
// a 2.5.23 bridge: the marked item passes 197's hold, marked; not noted for unstamping
assert.deepEqual(handOut([{ day: D, posted: M }], H, true), { out: [{ company: CO, day: D, fetch: true, kind: "check", posted: M }], skipped: [] });
// an older bridge (F3): no mark, and 197's hold applies as before 227: left out and noted for unstamping (asked_at put back)
assert.deepEqual(handOut([{ day: D, posted: M }], H, false), { out: [], skipped: [D] });
// an older bridge, the day not held: handed as before, without the mark (it would ignore it)
assert.deepEqual(handOut([{ day: D, posted: M }], new Set(), false), { out: [{ company: CO, day: D, fetch: true, kind: "check" }], skipped: [] });
// unmarked: as before for both
assert.deepEqual(handOut([{ day: D }], H, true), { out: [], skipped: [D] });
assert.deepEqual(handOut([{ day: D }], new Set(), true).out, [{ company: CO, day: D, fetch: true, kind: "check" }]);
assert.deepEqual(handOut([{ day: D, posted: true }], new Set(), true).out, [{ company: CO, day: D, fetch: true, kind: "check" }]);
// F4: the day already in the answer from an earlier source (tally_held_front) without the mark: the mark is put on it,
// never a second item
{
  const out = [{ company: CO, day: D, fetch: true, kind: "check" }];
  handOut([{ day: D, posted: M }], new Set(), true, out);
  assert.deepEqual(out, [{ company: CO, day: D, fetch: true, kind: "check", posted: M }]);
  // an older bridge: nothing added
  const out2 = [{ company: CO, day: D, fetch: true, kind: "check" }];
  handOut([{ day: D, posted: M }], new Set(), false, out2);
  assert.deepEqual(out2, [{ company: CO, day: D, fetch: true, kind: "check" }]);
  // another company's item of the same day is not touched
  const out3 = [{ company: "MADE UP OTHER", day: D, fetch: true, kind: "check" }];
  handOut([{ day: D, posted: M }], new Set(), true, out3);
  assert.deepEqual(out3, [{ company: "MADE UP OTHER", day: D, fetch: true, kind: "check" }, { company: CO, day: D, fetch: true, kind: "check", posted: M }]);
  // an item already marked keeps its own mark
  const out4 = [{ company: CO, day: D, fetch: true, kind: "check", posted: "2026-12-03T08:00:00Z" }];
  handOut([{ day: D, posted: M }], new Set(), true, out4);
  assert.equal(out4[0].posted, "2026-12-03T08:00:00Z");
  assert.equal(out4.length, 1);
}
console.log("postedmark_test: all passed");
