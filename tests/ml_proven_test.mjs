// node tests/ml_proven_test.mjs - next-fix-sureok: a client's bank suggestions are "98% proven" (app/src/lib/mlShow.js
// proven) when its >= 98% bucket was >= 98% right on enough holdout lines, whatever threshold98 in (0, 1] the job chose
// (a bucket that scored exactly 1.0 has threshold98 1.00). Made-up metrics only.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
globalThis.window = globalThis;   // mlShow.js reads window at load (no page here)
const { proven } = await import(path.join(SRC, "app/src/lib/mlShow.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const m = (threshold98, accuracy, n) => ({ all_top1: 0.6, threshold98, at98: { n, accuracy, coverage: 0.3 } });

ok(proven(m(1.0, 1.0, 225)) === true, "threshold 1.00, 100% right on 225 lines: proven");
ok(proven(m(0.9956, 0.983, 120)) === true, "threshold 0.9956, 98.3% right: proven");
ok(proven(m(0.98, 0.98, 20)) === true, "threshold 0.98, 98% right on 20 lines (the minimum): proven");
ok(proven(m(0.99, 0.97, 300)) === false, "97% right: not proven");
ok(proven(m(1.0, 1.0, 19)) === false, "too few test lines (19): not proven");
ok(proven(m(null, 1.0, 225)) === false && proven(m(0, 1.0, 225)) === false && proven(m(1.01, 1.0, 225)) === false, "no threshold, 0 or above 1: not proven");
ok(proven({ all_top1: 0.6, threshold98: 1.0 }) === false && proven(null) === false, "no measured bucket: not proven");
ok(proven(m("1.0", "1.0", "225")) === true, "numbers as text (PostgREST json): proven");
if (fails) { console.log(fails + " failed"); process.exit(1); }
console.log("all ok");
