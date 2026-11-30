// node server/tally-cloud/recorderfail_test.mjs (no Deno needed): migration 225. A recorder line tally_recorder_apply could not
// store is answered 'failed' with its SQLSTATE and constraint while the rest of the request goes in; tally-ingest reports such
// lines to Sentry once a request, codes and constraint names only (never the line's words, ids or entry data). Made-up data only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { storeFailReport } from "./recorderfail.js";

const why = "FinCom could not store this line (a row was refused by a rule of the copy); FinCom Bridge sends it again by itself";
const dup = { line_id: "made-up-1:resolved", state: "failed", why, code: "23505", constraint: "tally_recorder_lines_applied_once" };
const r = storeFailReport([{ line_id: "a", state: "applied", why: null }, dup, { line_id: "b", state: "duplicate", why: "x" }]);
assert.ok(r, "a line answered 'failed' with a SQLSTATE is reported");
assert.equal(r.n, 1);
assert.equal(r.err.message, "recorder line not stored (SQLSTATE 23505; constraint tally_recorder_lines_applied_once)");
assert.equal(r.err.name, "RecorderLineNotStored");
for (const s of ["made-up-1", "FinCom could not", "Made-up", "rule of the copy"]) assert.ok(!r.err.message.includes(s), "no line words or ids in the report: " + s);

// several lines, several codes: ONE report (a request), codes and names sorted and deduplicated, at most 5 each
const many = storeFailReport([dup, { ...dup, line_id: "c" }, { state: "failed", code: "P0001", why: "an entry without its date (0c5fd9b3-made-up)" },
  { state: "failed", code: "23503", constraint: "bad name; drop" }]);
assert.equal(many.n, 4);
assert.equal(many.err.message, "recorder line not stored (SQLSTATE 23503, 23505, P0001; constraint tally_recorder_lines_applied_once)");
assert.ok(!many.err.message.includes("0c5fd9b3"), "a P0001's own words (which may name an entry) are never reported");

// not reported: no failure, or 'failed' without a code (tally-ingest's own checks, a cloud before 225), or not a list
for (const x of [[], null, undefined, "x", {}, [{ state: "applied", code: "23505" }], [{ state: "failed", why: "unknown event: x" }], [{ state: "failed", code: "bad" }]])
  assert.equal(storeFailReport(x), null, "nothing to report: " + JSON.stringify(x));

// tally-ingest: the direct path's results reported once, after they are mapped, through fail() (Sentry), never on the queued answer
const src = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
assert.ok(src.includes('import { storeFailReport } from "./recorderfail.js";'), "index.ts imports it");
const body = src.slice(src.indexOf("async function recorderLines("), src.indexOf("async function keepMasters("));
assert.equal((body.match(/storeFailReport\(/g) || []).length, 1, "called once in recorderLines");
const call = body.indexOf("storeFailReport("), queued = body.indexOf('state: "queued"'), mapped = body.indexOf("((data as any)?.results || []).forEach(");
assert.ok(queued > 0 && mapped > queued && call > mapped, "after the queued answer returned, after the results are mapped");
assert.ok(/if \(nf\) \{ fail\("recorder_lines " \+ via \+ " line", nf\.err, "recorder_lines", firm\);/.test(body), "reported through fail() with the request's kind and firm");
console.log("recorderfail_test: all passed");
