// node server/tally-cloud/beatwrite_test.mjs - next-fix-load: a beat's row written only when it says something new, or
// before the stored line would be over a minute old at the bridge's next beat (beatwrite.js). Made-up companies only.
import { beatWrite } from "./beatwrite.js";

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const T = Date.parse("2026-12-23T09:00:00.000Z"), iso = (ms) => new Date(ms).toISOString();
const beat = (ms, x = {}) => ({ at: iso(ms), every: 30, tallyState: "open", open: ["A CO"], reqs: { n: ms }, ports: [{ port: 9000, ok: true, askedAt: iso(ms) }],
  companies: [{ name: "A CO", lastRead: "10:00", waiting: 0 }], ...x });
const info = (ms, x = {}, e = {}) => ({ beat: beat(ms, x), bridges: { "go-aaaaaa": { at: iso(ms), version: "2.5.41", open: ["A CO"], reqs: { n: ms }, watch: { since: iso(ms) }, ...e } } });

const prev = info(T);
ok(beatWrite(prev, info(T + 30000), "go-aaaaaa", T + 30000, 30) === false, "a 30 s beat saying nothing new, 30 s after the last write: skipped");
ok(beatWrite(prev, info(T + 31000), "go-aaaaaa", T + 31000, 30) === false, "a beat a second late: still skipped (10 s slack)");
ok(beatWrite(prev, info(T + 41000), "go-aaaaaa", T + 41000, 30) === true, "the next beat would find the stored line over 70 s old: written");
ok(beatWrite(prev, info(T + 61000), "go-aaaaaa", T + 61000, 30) === true, "the second beat after a write: written (once a minute)");
ok(beatWrite(prev, info(T + 30000), "go-aaaaaa", T + 30000, 60) === true, "a 60 s bridge: written at every beat, as before");
ok(beatWrite({}, info(T), "go-aaaaaa", T, 30) === true, "no stored line: written");
ok(beatWrite(prev, info(T + 10000, { tallyState: "closed" }), "go-aaaaaa", T + 10000, 30) === true, "Tally closed: written at once");
ok(beatWrite(prev, info(T + 10000, { companies: [{ name: "A CO", lastRead: "10:01", waiting: 0 }] }), "go-aaaaaa", T + 10000, 30) === true, "a new last read: written at once");
ok(beatWrite(prev, info(T + 10000, {}, { version: "2.5.42" }), "go-aaaaaa", T + 10000, 30) === true, "the bridge's line changed: written");
ok(beatWrite({ ...prev, readStop: null }, { ...info(T + 10000), readStop: { by: "fincom" } }, "go-aaaaaa", T + 10000, 30, { readStop: { by: "fincom" } }) === true, "Stop reading from FinCom: written");
ok(beatWrite({ ...prev, updGate: { starts: [iso(T)] } }, { ...info(T + 10000), updGate: { starts: [iso(T), iso(T + 10000)] } }, "go-aaaaaa", T + 10000, 30) === true, "the gate's starts changed: written");
ok(beatWrite(prev, info(T + 10000), "go-bbbbbb", T + 10000, 30) === true, "another bridge of the computer, with no line yet: written");
if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("all passed");
