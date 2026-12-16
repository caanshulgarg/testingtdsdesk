// node server/tally-cloud/updatenow_test.mjs - FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now for the
// company pressed (updatenow.js). Made-up companies only.
import { pendingOldPress, nowForAdd, updateNowAnswer, NOW_ALL } from "./updatenow.js";

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const T = Date.parse("2026-12-16T09:00:00.000Z"), iso = (ms) => new Date(ms).toISOString();
const pg = (ms) => iso(ms).replace("Z", "+00:00");   // as PostgREST gives a timestamptz back

ok(updateNowAnswer(null, null, {}) === false, "nothing pressed: false");
ok(updateNowAnswer(pg(T), pg(T), { "A CO": iso(T) }) === false, "told already: false");
ok(JSON.stringify(updateNowAnswer(pg(T), null, { "A CO": iso(T) })) === '{"companies":["A CO"],"press":[]}', "a press with its company: that company");
ok(JSON.stringify(updateNowAnswer(pg(T + 5), pg(T - 10), { "B CO": iso(T), "A CO": iso(T + 5), "OLD CO": iso(T - 20) })) === '{"companies":["A CO","B CO"],"press":[]}', "presses since the last told only, sorted");
ok(JSON.stringify(updateNowAnswer(pg(T + 5), pg(T - 10), { "B CO": iso(T), "A CO": iso(T + 5) }, { "A CO": iso(T + 5), "OLD CO": iso(T - 20), "C CO": iso(T) })) === '{"companies":["A CO","B CO"],"press":["A CO"]}', "a person's press: its company in press (only those pressed since, of the companies)");
ok(updateNowAnswer(pg(T + 5), null, { "A CO": iso(T) }) === true, "the last press named no company (an older FinCom): true");
ok(updateNowAnswer(pg(T), null, { "A CO": iso(T), [NOW_ALL]: iso(T) }) === true, "an older press kept as every company: true");
ok(updateNowAnswer(pg(T), null, null) === true && updateNowAnswer(pg(T), null, []) === true, "no record kept: true");
const many = {}; for (let i = 0; i < 21; i++) many["CO " + i] = iso(T);
ok(updateNowAnswer(pg(T), null, many) === true, "more than 20 companies: true");

ok(pendingOldPress(pg(T), null, {}) === true, "an older press not told: pending");
ok(pendingOldPress(pg(T), pg(T), {}) === false, "told: not pending");
ok(pendingOldPress(pg(T), null, { "A CO": iso(T) }) === false, "a press with a company: not an older one");
ok(pendingOldPress(null, null, {}) === false, "none: not pending");

const n = nowForAdd({ "OLD CO": iso(T - 3700000), "B CO": iso(T - 60000) }, ["A CO", " ", "A CO"], iso(T), false, T);
ok(JSON.stringify(n) === JSON.stringify({ "B CO": iso(T - 60000), "A CO": iso(T) }), "kept an hour, the press's companies added (" + JSON.stringify(n) + ")");
ok(nowForAdd({}, ["A CO"], iso(T), true, T)[NOW_ALL] === iso(T), "an older press pending: every company kept");
ok(Object.keys(nowForAdd("bad", [], iso(T), false, T)).length === 0, "a record not an object: none");

console.log(fails ? "\nFAILED: " + fails : "\nPASSED");
process.exit(fails ? 1 : 0);
