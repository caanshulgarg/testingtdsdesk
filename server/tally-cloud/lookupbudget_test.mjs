// node server/tally-cloud/lookupbudget_test.mjs (no Deno needed): the computer-key lookup's time allowed (next-fix-lookup-timeout,
// Sentry FINCOM-CLOUD-STAGING-E). Staging, 30-Nov-2026: the two lookups that timed out were both the first requests of a
// freshly started copy of tally-ingest (09:37:20.9 started, 09:37:22.7 timed out; 14:19:15.0 started, 14:19:16.8 timed out),
// while the database answered every other copy's lookup in 40-130 ms. A fresh copy's first call to the database can take
// over 1.8 s; the lookup was cut at 1.8 s although every bridge call but post_ok waits 5 s or more for its answer.
import assert from "node:assert/strict";
import { readRetry, lookupBudget, lookupTags, LOOKUP_POST_OK, LOOKUP_OTHER } from "./dbgateway.js";

const wait = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(signal.reason ?? new DOMException("Signal timed out.", "TimeoutError")); });
});
// as supabase-js answers an aborted fetch: no throw, the abort as the error's message
const as = async (ms, signal, row) => {
  try { await wait(ms, signal); return { data: row, error: null, status: 200 }; }
  catch (e) { return { data: null, error: { message: `${e.name}: ${e.message}`, details: "", hint: "", code: "" }, status: 0 }; }
};

// 1. the budgets: post_ok as before (its bridge waits 3 s and the whole answer is due within 1.8 s); every other kind
//    within the 5 s the bridge's shortest other call waits (ledger counts), leaving 2 s for the call's own work
assert.deepEqual(lookupBudget("post_ok"), { budgetMs: 900, tryMs: 800 });
assert.equal(lookupBudget("post_ok"), LOOKUP_POST_OK);
for (const k of ["beat", "hello", "upload_days", "key_check", "", undefined, null, 5]) assert.equal(lookupBudget(k), LOOKUP_OTHER, String(k));
assert.ok(LOOKUP_OTHER.budgetMs <= 3000 && LOOKUP_OTHER.budgetMs > 1800, "longer than before, well within 5 s");
assert.ok(LOOKUP_OTHER.tryMs >= 2000 && LOOKUP_OTHER.budgetMs - LOOKUP_OTHER.tryMs >= 250 + 400, "a first try of 2 s or more, room for one more try after the wait");
assert.ok(Object.isFrozen(LOOKUP_OTHER) && Object.isFrozen(LOOKUP_POST_OK));

// 2. a fresh copy's first lookup answered after 2.0 s: answered on the first try with the new budget. With the old one
//    (1.8 s, first try 1.45 s) the same read was cut off: this is the staging failure
let n = 0, t0 = Date.now();
let r = await readRetry((s) => { n++; return as(2000, s, { id: "d1" }); }, lookupBudget("beat"));
assert.ok(r.data?.id === "d1" && !r.error && n === 1, "2.0 s: the row on the first try (" + n + " " + JSON.stringify(r.error) + ")");
n = 0;
r = await readRetry((s) => { n++; return as(2000, s, { id: "d1" }); }, { budgetMs: 1800, tryMs: 1450 });
assert.ok(!!r.error && /TimeoutError/.test(r.error.message), "the old budget cut the same 2.0 s read off (the reported error)");

// 3. hangs: still cut off, tried twice, within the budget (busy, asked again; never past the bridge's 5 s)
n = 0; t0 = Date.now();
r = await readRetry((s) => { n++; return as(10000, s, { id: "d2" }); }, lookupBudget("beat"));
let took = Date.now() - t0;
assert.ok(!!r.error && r.tries === 2 && n === 2 && took < LOOKUP_OTHER.budgetMs + 150 && took > LOOKUP_OTHER.tryMs, "hangs: two tries within the budget (" + n + ", " + took + " ms)");

// 4. hangs the first time, quick the second: the row, within the budget
n = 0; t0 = Date.now();
r = await readRetry((s) => { n++; return as(n === 1 ? 10000 : 20, s, { id: "d3" }); }, lookupBudget("beat"));
took = Date.now() - t0;
assert.ok(r.data?.id === "d3" && r.tries === 2 && took < LOOKUP_OTHER.budgetMs, "hang then quick: the row on the second try (" + took + " ms)");

// 5. post_ok unchanged: a 1.0 s read is cut off within its 900 ms
n = 0; t0 = Date.now();
r = await readRetry((s) => { n++; return as(1000, s, { id: "d4" }); }, lookupBudget("post_ok"));
took = Date.now() - t0;
assert.ok(!!r.error && took < 1000, "post_ok: within 0.9 s as before (" + took + " ms)");

// 6. the report's tags: code words only, whether the copy had served a call before, how long it had been running
assert.deepEqual(lookupTags({ tries: 2, served: 0, ageMs: 1850 }), { tries: "2", isolate: "fresh", isolate_age: "<10s" });
assert.deepEqual(lookupTags({ tries: 1, served: 3, ageMs: 45000 }), { tries: "1", isolate: "warm", isolate_age: "<60s" });
assert.deepEqual(lookupTags({ tries: 2, served: 40, ageMs: 600000 }), { tries: "2", isolate: "warm", isolate_age: ">=60s" });
assert.deepEqual(lookupTags({}), { tries: "0", isolate: "fresh", isolate_age: "<10s" });
for (const v of Object.values(lookupTags({ tries: 2, served: 1, ageMs: 5 }))) assert.equal(typeof v, "string");

console.log("lookupbudget_test.mjs: all passed");
