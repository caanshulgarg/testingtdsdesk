// node server/tally-cloud/lookupbudget_test.mjs (no Deno needed): the computer-key lookup's time allowed (next-fix-lookup-timeout,
// Sentry FINCOM-CLOUD-STAGING-E). Staging, 30-Nov-2026: the two lookups that timed out were both the first requests of a
// freshly started copy of tally-ingest (09:37:20.9 started, 09:37:22.7 timed out; 14:19:15.0 started, 14:19:16.8 timed out),
// while the database answered every other copy's lookup in 40-130 ms. A fresh copy's first call to the database can take
// over 1.8 s; the lookup was cut at 1.8 s although every bridge call but post_ok waits 5 s or more for its answer.
import assert from "node:assert/strict";
import { readRetry, lookupBudget, lookupTags, LOOKUP_POST_OK, LOOKUP_OTHER, lookupPlan, lookupKey, warmUp, lookupRetryAfter } from "./dbgateway.js";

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
assert.deepEqual(lookupTags({ tries: 2, served: 0, ageMs: 1850, warmDone: false }), { tries: "2", isolate: "fresh", isolate_age: "<10s", warm_up: "pending" });
assert.deepEqual(lookupTags({ tries: 1, served: 3, ageMs: 45000, warmDone: true }), { tries: "1", isolate: "warm", isolate_age: "<60s", warm_up: "done" });
assert.deepEqual(lookupTags({ tries: 2, served: 40, ageMs: 600000, warmDone: true }), { tries: "2", isolate: "warm", isolate_age: ">=60s", warm_up: "done" });
assert.deepEqual(lookupTags({}), { tries: "0", isolate: "fresh", isolate_age: "<10s", warm_up: "pending" });
for (const v of Object.values(lookupTags({ tries: 2, served: 1, ageMs: 5 }))) assert.equal(typeof v, "string");

// ---- round 2 (the review): a fresh copy's OUTGOING connection takes seconds to set up (09:37: requests 1 and 2 of a new
// copy failed, request 3 at ~6 s after its start answered). A warm-up at the copy's start; a fresh copy's lookup waits
// for it (bounded) and then makes ONE long try instead of abort-and-restart; budgets by the bridge's own client waits

// 7. the plans: post_ok unchanged fresh or warm; a warm copy as round 1; a fresh copy 4.5 s only for kinds whose client
//    waits 10 s or more, 3 s for ledger progress and for any kind FinCom does not know (the kind comes from an
//    unauthenticated body: it only picks a budget among these, never more than 4.5 s)
const P = (k, f) => lookupPlan(k, f);
assert.deepEqual(P("post_ok", true), P("post_ok", false));
assert.equal(P("post_ok", true).budgetMs, 900); assert.equal(P("post_ok", true).awaitWarm, false);
for (const k of ["beat", "hello", "ledger_progress", "nonsense", "", undefined, null, 7, {}, "__proto__", "constructor", "toString"]) {
  assert.deepEqual({ budgetMs: P(k, false).budgetMs, tryMs: P(k, false).tryMs, awaitWarm: P(k, false).awaitWarm }, { budgetMs: 3000, tryMs: 2200, awaitWarm: false }, "warm " + String(k));
}
for (const k of ["beat", "hello", "period_heads", "period_day_stop", "lease_take", "fast_measure", "stock", "days", "posts_take", "posts_update", "state"]) {
  assert.equal(P(k, true).budgetMs, 4500, k); assert.equal(P(k, true).awaitWarm, true, k);
}
for (const k of ["ledger_progress", "key_check", "nonsense", "", undefined, null, 7, {}, "__proto__", "constructor", "BEAT", "beat "]) {
  assert.equal(P(k, true).budgetMs, 3000, String(k)); assert.equal(P(k, true).awaitWarm, true, String(k));
}
for (const k of ["post_ok", "beat", "x"]) for (const f of [true, false]) assert.ok(Object.isFrozen(P(k, f)));

// 8. warmUp: never rejects, never throws, never logs; says when it has finished
const logged = []; const ce = console.error, cl = console.log, cw = console.warn;
console.error = console.log = console.warn = (...a) => logged.push(a.join(" "));
let unhandled = 0; const onU = () => { unhandled++; }; process.on("unhandledRejection", onU);
try {
  const w1 = warmUp(() => Promise.reject(new Error("refused")));
  const w2 = warmUp(() => { throw new Error("sync throw"); });
  const w3 = warmUp(() => Promise.resolve({ data: [], error: { message: "denied" } }));
  const w4 = warmUp(() => new Promise((r) => setTimeout(() => r({ data: [], error: null }), 50)));
  const w5 = warmUp(null);
  assert.equal(w4.done, false, "not done at once");
  await Promise.all([w1.promise, w2.promise, w3.promise, w4.promise, w5.promise]);
  for (const w of [w1, w2, w3, w4, w5]) assert.equal(w.done, true);
  assert.equal(w4.ok, true); assert.equal(w1.ok, false); assert.equal(w3.ok, false);
  await new Promise((r) => setTimeout(r, 20));
} finally { console.error = ce; console.log = cl; console.warn = cw; process.off("unhandledRejection", onU); }
assert.equal(logged.length, 0, "the warm-up logs nothing: " + logged.join("|"));
assert.equal(unhandled, 0, "no unhandled rejection");

// a connection that takes `stall` ms to set up, shared by every request of the copy (as the copy's one HTTP pool): a
// request started before it is up waits for it; one aborted is thrown away; once up, each answer takes `ms`
function conn(stall, ms = 20) {
  const upAt = Date.now() + stall; let reads = 0;
  const ready = () => new Promise((r) => setTimeout(r, Math.max(0, upAt - Date.now())));
  return {
    get reads() { return reads; },
    warm: () => ready().then(() => ({ data: [], error: null })),
    read: (row) => (signal) => { reads++; return as(Math.max(0, upAt - Date.now()) + ms, signal, row); },
  };
}

// 9. a fresh copy, a 4 s connection stall, then quick answers: a beat is answered (200), within its 4.5 s
let c = conn(4000), w = warmUp(c.warm); t0 = Date.now();
r = await lookupKey(c.read({ id: "d9" }), P("beat", true), w);
took = Date.now() - t0;
assert.ok(r.data?.id === "d9" && !r.error && took < 4500 && took >= 3900, "fresh beat after a 4 s stall: the row (" + took + " ms, " + JSON.stringify(r.error) + ")");
assert.equal(c.reads, 1, "one lookup, not abort-and-restart");
// the same stall with round 1's rule (no wait, 3 s, cut at 2.2 s and tried again): busy, the staging failure
c = conn(4000); r = await readRetry(c.read({ id: "d9" }), lookupBudget("beat"));
assert.ok(!!r.error, "round 1 alone: still a timeout after a 4 s stall");

// 10. post_ok on a fresh copy with the stall: busy within 0.9 s (its answer is due within 1.8 s of the request)
c = conn(4000); w = warmUp(c.warm); t0 = Date.now();
r = await lookupKey(c.read({ id: "d10" }), P("post_ok", true), w);
took = Date.now() - t0;
assert.ok(!!r.error && took < 950, "fresh post_ok: busy within 0.9 s (" + took + " ms)");

// 11. ledger progress (client waits 5 s) on a fresh copy: within 3 s whatever happens; with a 2.5 s stall it is answered
c = conn(4000); w = warmUp(c.warm); t0 = Date.now();
r = await lookupKey(c.read({ id: "d11" }), P("ledger_progress", true), w);
took = Date.now() - t0;
assert.ok(!!r.error && took < 3100, "fresh ledger_progress, 4 s stall: busy within 3 s (" + took + " ms)");
c = conn(2500); w = warmUp(c.warm); t0 = Date.now();
r = await lookupKey(c.read({ id: "d11" }), P("ledger_progress", true), w);
took = Date.now() - t0;
assert.ok(r.data?.id === "d11" && took < 3000, "fresh ledger_progress, 2.5 s stall: answered (" + took + " ms)");

// 12. a hung database on a fresh copy (the warm-up never finishes, nor the read): bounded, busy within 4.5 s
w = warmUp(() => new Promise(() => {})); t0 = Date.now();
r = await lookupKey((s) => as(60000, s, { id: "x" }), P("beat", true), w);
took = Date.now() - t0;
assert.ok(!!r.error && took < 4600 && took > 4200, "hung, fresh: busy within 4.5 s (" + took + " ms)");

// 13. a warm copy is unchanged: no waiting on the warm-up, 2.2 s first try, one more try (as round 1)
let n2 = 0; t0 = Date.now();
r = await lookupKey((s) => { n2++; return as(n2 === 1 ? 10000 : 20, s, { id: "d13" }); }, P("beat", false), warmUp(() => new Promise(() => {})));
took = Date.now() - t0;
assert.ok(r.data?.id === "d13" && r.tries === 2 && took < 3000 && took > 2200, "warm: cut at 2.2 s, the second try answers (" + took + " ms)");
// a gateway page on a fresh copy is still asked once more at once (a quick answer, not a stall)
let n3 = 0; c = conn(0);
r = await lookupKey((s) => { n3++; return n3 === 1 ? Promise.resolve({ data: null, error: { message: "fetch failed" }, status: 0 }) : as(10, s, { id: "d14" }); }, P("beat", true), warmUp(c.warm));
assert.ok(r.data?.id === "d14" && n3 === 2, "fresh: a lost connection is asked once more");

// 14. Retry-After of the lookup's busy answer: 5 s on a fresh copy (a one-off start-up stall), 30 s on a warm one
assert.equal(lookupRetryAfter(true), "5"); assert.equal(lookupRetryAfter(false), "30");

console.log("lookupbudget_test.mjs: all passed");
