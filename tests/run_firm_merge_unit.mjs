// node tests/run_firm_merge_unit.mjs - firm merge (next-fix-firmmerge, migration 233): the rule a save of the firm record
// or of a client's setup is merged by (app/src/lib/recordMerge.js; public.record_merge_val has the same rule and is run on
// the same cases by tests/run_migration233.py):
//   1. every case of tests/firm_merge_cases.json: the merged data and the paths of the true conflicts
//   2. patchOf: only the keys changed since the base, with their base values; removed keys; nothing changed: empty
//   3. applyLocal: the merged copy laid over the record here; a key typed meanwhile keeps its value
//   4. two saves one after the other from the same base (A, then B) never lose A's other settings; B's own wins the same one
//   5. the words said to a person
// Made-up data only.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { mergeRecord, patchOf, applyLocal, same, settingWords, valueWords } from "../app/src/lib/recordMerge.js";
const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const { cases } = JSON.parse(fs.readFileSync(path.join(HERE, "firm_merge_cases.json"), "utf8"));

console.log("== 1. the cases (" + cases.length + ")");
for (const c of cases) {
  const r = mergeRecord(c.cur, c.set, c.del, c.base);
  const got = r.conflicts.map((x) => x.path).sort(), want = c.conflicts.slice().sort();
  ok(same(r.data, c.want) && same(got, want), c.name + (same(r.data, c.want) ? "" : "\n         data " + JSON.stringify(r.data)) + (same(got, want) ? "" : "\n         conflicts " + JSON.stringify(got)));
}
ok(cases.every((c) => { const before = JSON.stringify(c.cur); mergeRecord(c.cur, c.set, c.del, c.base); return JSON.stringify(c.cur) === before; }), "the server's copy passed in is never changed in place");
const cf = mergeRecord({ name: "ZZ A" }, { name: "ZZ B" }, [], { name: "ZZ" }).conflicts[0];
ok(cf.key === "name" && cf.theirs === "ZZ A" && cf.mine === "ZZ B" && cf.base === "ZZ", "a conflict carries both values and the base: " + JSON.stringify(cf));

console.log("== 2. patchOf");
const base = { firmName: "ZZ Associates", rules: { a: 1 }, ledTpl: { rent: "ZZ Rent" }, postLog: [{ at: "1" }], gone: "x" };
const mine = { firmName: "ZZ Associates", rules: { a: 1, b: 2 }, ledTpl: { rent: "ZZ Rent" }, postLog: [{ at: "1" }], added: true };
const p = patchOf(base, mine);
ok(same(Object.keys(p.set).sort(), ["added", "rules"]) && same(p.set.rules, { a: 1, b: 2 }), "only the changed keys are sent: " + Object.keys(p.set).join(", "));
ok(same(p.del, ["gone"]) && same(p.base, { rules: { a: 1 }, gone: "x" }), "a removed key goes in del; base values for the changed keys only (none for a key new here)");
ok(!("postLog" in p.set), "a large unchanged list (the firm's postLog) is not sent");
ok(patchOf(base, JSON.parse(JSON.stringify(base))).empty, "nothing changed: an empty patch");
ok(patchOf({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } }).empty, "the same object with its keys in another order: not a change");

console.log("== 3. applyLocal");
let a = applyLocal({ a: 1, b: 2, c: 3 }, { a: 1, b: 2, c: 3 }, { a: 1, b: 9, c: 3, d: 4 });
ok(a.clean && same(a.next, { a: 1, b: 9, c: 3, d: 4 }), "nothing typed meanwhile: the merged copy");
a = applyLocal({ a: 5, b: 2 }, { a: 1, b: 2 }, { a: 1, b: 9 });
ok(!a.clean && same(a.next, { a: 5, b: 9 }), "a key typed while the save was on its way keeps its value (sent next time); the others take the server's");
a = applyLocal({ a: 1, b: 2 }, { a: 1, b: 2 }, { a: 1 });
ok(a.clean && same(a.next, { a: 1 }), "a key the server removed is removed here");

console.log("== 4. two saves from the same base, one after the other");
let server = { firmName: "ZZ Associates", ledTpl: { rent: "ZZ Rent" }, sheetPicks: { x: 1 }, rules: {} };
const b0 = JSON.parse(JSON.stringify(server));
const A = Object.assign(JSON.parse(JSON.stringify(b0)), { ledTpl: { rent: "ZZ Rent (A)" }, rules: { r1: true } });
const B = Object.assign(JSON.parse(JSON.stringify(b0)), { sheetPicks: { x: 2 }, rules: { r2: true } });
const pa = patchOf(b0, A); server = mergeRecord(server, pa.set, pa.del, pa.base).data;
const pb = patchOf(b0, B), rb = mergeRecord(server, pb.set, pb.del, pb.base); server = rb.data;
ok(server.ledTpl.rent === "ZZ Rent (A)" && server.sheetPicks.x === 2 && same(server.rules, { r1: true, r2: true }) && !rb.conflicts.length,
  "A's and B's different settings both kept, no conflict (the whole-record save kept only B's): " + JSON.stringify(server));
const pa2 = patchOf(server, Object.assign({}, server, { firmName: "ZZ Assoc (A)" })), pb2 = patchOf(server, Object.assign({}, server, { firmName: "ZZ Assoc (B)" }));
server = mergeRecord(server, pa2.set, pa2.del, pa2.base).data; const rb2 = mergeRecord(server, pb2.set, pb2.del, pb2.base);
ok(rb2.data.firmName === "ZZ Assoc (B)" && rb2.conflicts.length === 1 && rb2.conflicts[0].theirs === "ZZ Assoc (A)", "the same setting: the later (B) kept, A's value in the conflict");

console.log("== 5. words");
ok(settingWords({ key: "firmName", path: "firmName" }) === "the firm's name", "a known setting in words: " + settingWords({ key: "firmName", path: "firmName" }));
ok(settingWords({ key: "choices", path: "choices.bank:1.value" }) === "the confirmed ledgers (value)", "inside one: " + settingWords({ key: "choices", path: "choices.bank:1.value" }));
ok(settingWords({ key: "zzOdd", path: "zzOdd" }) === "“zzOdd”", "an unknown key: quoted as it is");
ok(valueWords("ZZ Traders") === "“ZZ Traders”" && valueWords(null) === "(empty)" && valueWords({ truncated: true }) === "(a large value)" && valueWords("x".repeat(100)).length === 60, "values in words, long ones cut");

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
