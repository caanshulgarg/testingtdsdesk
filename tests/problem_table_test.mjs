// node tests/problem_table_test.mjs - next-problem-table: the problem table's rules (app/src/lib/problemTable.js). Made-up
// entries only:
//   the four Problems and their short words; a sub_code in a few plain words; the first sentence of a fix;
//   the counts by Problem equal the rows (and the filter's count the rows it shows); the search and the sort;
//   the page each row of Post to Tally belongs to (Purchase lists only bills and journals: a statement uploaded twice, its
//   lines under two postings, adds nothing to Purchase);
//   without migration 247: a record alike in Tally is a possible duplicate only when the date, amount, type and kind agree;
//   PostDup (migration 247): one call a client; closures read the register again; a cloud without it turns it off; a
//   'deleted' verdict never sends anything (the only call is the resolve).
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const L = await import(path.join(SRC, "app/src/lib/problemTable.js"));
let fails = 0, n = 0; const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("1. words");
ok(L.MAIN_ORDER.join(",") === "duplicate,refused,exception,stuck" && L.MAIN.duplicate.words === "Duplicate of an entry already in Tally" && L.MAIN.exception.words === "Held in Tally's Import Exceptions", "the four Problems");
ok(L.subWords("other_ledger") === "Possible duplicate (other bank ledger)" && L.subWords("duplicate_guard") === "Sent before from this computer" && L.subWords("missing_ledger") === "Ledger missing in Tally" && L.subWords("deleted") === "Deleted in Tally after posting", "sub_code in plain words");
ok(L.subWords("some_new_code") === "some new code" && L.subWords("", "Tally's words") === "Tally's words", "an unknown code: its own words, never empty");
ok(L.shortFix("Create the ledger in Tally. Then send again.") === "Create the ledger in Tally." && L.shortFix("x ".repeat(200), 40).length <= 40 && L.shortFix("") === "", "What to do: the first sentence, short");
const all = Object.keys(L.SUB).map(L.subWords);
ok(all.every((w) => w.length <= 40 && !/job|[0-9a-f]{8}-[0-9a-f]{4}/i.test(w)), "every sub phrase is short, no job ids");

console.log("2. counts, filter, search, sort");
const it = (key, main, date, amount, party, more) => Object.assign({ key, main, date, amount, party, vtype: "Receipt", no: "", subWords: "", todo: "" }, more || {});
const rows = [it("a", "duplicate", "2026-12-05", 5546.13, "Demo Buyer 1"), it("b", "duplicate", "2026-12-05", 5548.96, "Demo Buyer 2"), it("c", "refused", "2026-12-07", 700, "Demo Landlord", { vtype: "Payment" }),
  it("d", "exception", "2026-12-01", 1180, "Demo Customer", { subWords: "Ledger missing in Tally" }), it("e", "stuck", "2026-12-03", 950, "Demo Stationers", { no: "DS/9" })];
const c = L.countsOf(rows);
ok(c.all === 5 && c.duplicate === 2 && c.refused === 1 && c.exception === 1 && c.stuck === 1, "counts by Problem (" + JSON.stringify(c) + ")");
ok(L.summaryWords(c) === "Duplicate 2 · Refused 1 · Held 1 · Stuck 1", "the summary line: " + L.summaryWords(c));
ok(L.MAIN_ORDER.every((k) => L.viewOf(rows, { main: k }).length === c[k]) && L.viewOf(rows, {}).length === c.all, "each filter shows exactly its count's rows");
ok(L.viewOf(rows, { q: "ledger missing" }).map((x) => x.key).join() === "d" && L.viewOf(rows, { q: "ds/9" }).map((x) => x.key).join() === "e" && L.viewOf(rows, { q: "5548" }).map((x) => x.key).join() === "b", "the search: sub problem, number, amount");
ok(L.viewOf(rows, {}).map((x) => x.key).join("") === "cabed", "newest first by default (ties keep their order)");
ok(L.viewOf(rows, { sort: "amount", dir: "asc" }).map((x) => x.key).join("") === "cedab" && L.viewOf(rows, { sort: "amount", dir: "desc" })[0].key === "b", "sort by amount, both ways");
ok(L.viewOf(rows, { sort: "main" }).map((x) => x.main).join() === "duplicate,duplicate,refused,exception,stuck", "sort by Problem: in the summary's order");

console.log("3. each page lists its own (Purchase › Problem)");
const sales = new Set(["sv1"]);
const M = (x) => L.moduleOf(x, sales);
ok(M({ kind: "bill", id: "pb1" }) === "bills" && M({ kind: "bank", id: "s1-0" }) === "bank" && M({ kind: "other", id: "sv1" }) === "sales" && M({ kind: "other", id: "dc-tp-202611-cdemo-p1" }) === "payroll", "bill, bank line, sales invoice, payroll");
ok(M({ kind: "other", id: "x1", reg: { kind: "bank" } }) === "bank" && M({ kind: "other", id: "x2", reg: { kind: "sales" } }) === "sales" && M({ kind: "other", id: "jv-1", reg: { kind: "journal" } }) === "bills", "by the register's kind");
ok(M({ kind: "other", id: "x3", d: { vchType: "Receipt" } }) === "bank" && M({ kind: "other", id: "x4", r: { vchType: "Sales" } }) === "sales" && M({ kind: "other", id: "x5", d: { vchType: "Journal" } }) === "bills", "by the voucher type sent");
// a statement uploaded twice: each line under its first posting (no record by that id any more) and under the second's
const twice = [];
for (let i = 0; i < 19; i++) { twice.push({ kind: "other", id: "stdemofirst1-" + i, d: { vchType: "" } }); twice.push({ kind: "other", id: "stdemosecond-" + i, reg: { kind: "bank", state: "needs_review" } }); }
twice.push({ kind: "bill", id: "pb1" }, { kind: "other", id: "jv-demo-1", reg: { kind: "journal" } });
ok(twice.filter((x) => M(x) === "bills").map((x) => x.id).join() === "pb1,jv-demo-1", "19 bank lines under two postings (38 rows) add nothing to Purchase; its bill and journal stay");

console.log("4. without migration 247: alike in the register, strict");
const g = { fincom_id: "o1", kind: "bank", vch_type: "Receipt", vch_date: "2026-12-05", amount: 5546.13, state: "needs_review" };
const R = (more) => Object.assign({ fincom_id: "n" + Math.random(), kind: "bank", vch_type: "Receipt", vch_date: "2026-12-05", amount: 5546.13, state: "in_tally" }, more || {});
ok(L.regTwins([g, R()], g).length === 1, "same kind, type, date and amount, in Tally: one");
ok(L.regTwins([g, R({ amount: 5546.63 }), R({ vch_date: "2026-12-06" }), R({ vch_type: "Payment" }), R({ state: "refused" }), R({ closed_at: "x" })], g).length === 0, "the amount, the date, the type off, not in Tally, closed: none");
ok(L.regTwins([g, R(), R()], g).length === 2, "two alike: both (the page says possible, never closes)");
const sv = { fincom_id: "s1", kind: "sales", vch_type: "Sales", vch_no: "INV-1", vch_date: "2026-12-05", amount: 1180, state: "refused" };
ok(L.regTwins([sv, R({ kind: "sales", vch_type: "Sales", vch_no: "INV-2", amount: 1180 })], sv).length === 0 && L.regTwins([sv, R({ kind: "sales", vch_type: "Sales", vch_no: "INV-1", amount: 1180 })], sv).length === 1, "a sales invoice: its number must agree");

// (review M3) memoised: 2,000 entries asked against 7,400 records in one register read, at most once indexed
const big = [];
for (let i = 0; i < 7400; i++) big.push({ fincom_id: "f" + i, state: i < 2000 ? "refused" : "in_tally", kind: "bank", vch_type: "Receipt", vch_date: "2026-12-" + String(1 + (i % 28)).padStart(2, "0"), amount: 1000 + (i % 500), vch_no: null });
let t0 = Date.now(), nn = 0;
for (let i = 0; i < 2000; i++) nn += L.regTwins(big, big[i]).length;
const t1 = Date.now() - t0;
t0 = Date.now(); for (let i = 0; i < 2000; i++) L.regTwins(big, big[i]); const t2 = Date.now() - t0;
ok(t1 < 300 && t2 < 100 && nn > 0, "(M3) 2,000 entries against 7,400 records: " + t1 + " ms, again " + t2 + " ms (" + nn + " twins)");
ok(L.regTwins(big, big[0]).every((c) => c.state === "in_tally" && c.vch_date === big[0].vch_date && c.amount === big[0].amount), "the index gives the same answer as the rule");

console.log("5. PostDup (migration 247)");
const calls = [];
globalThis.render = () => {};
globalThis.TCloud = { rpc: async (f, a) => { calls.push([f, a]); return { ok: true, closed: 2, settled: 1, items: [{ fincom_id: "p1", verdict: "possible", n: 2, vch_type: "Receipt", vch_no: "3501", vch_date: "2026-12-05" }, { fincom_id: "d1", verdict: "deleted", deleted_vno: "4201", deleted_at: "2026-12-12T05:54:00Z" }] }; } };
let reread = 0;
const r = await L.PostDup.load("cdemo", false, async () => { reread++; });
ok(calls.length === 1 && calls[0][0] === "tally_post_register_resolve" && calls[0][1].p_client === "cdemo", "one call, the client's");
ok(reread === 1 && r.closed === 2 && r.settled === 1, "closures and settlements: the register is read again");
ok(L.PostDup.of("cdemo", "p1").verdict === "possible" && L.PostDup.of("cdemo", "d1").verdict === "deleted" && L.PostDup.of("cdemo", "zz") === null, "the verdicts by FinCom id");
await L.PostDup.load("cdemo");
ok(calls.length === 1, "asked again within a minute: not asked");
ok(calls.every((x) => x[0] === "tally_post_register_resolve"), "a 'deleted' verdict sends nothing: no posting, no release, no queue (only the resolve was called)");
// (review L3) any other error: said in plain words and reported; never "off"
const said = [], rep = [];
globalThis.toast = (m) => said.push(String(m)); globalThis.window = { __fincomReport: (e, g) => rep.push([String(e && e.message), g]) };
globalThis.TCloud = { rpc: async () => { throw new Error("canceling statement due to lock timeout (55P03)"); } };
await L.PostDup.load("cerr", true);
ok(L.PostDup.off === false && said.length === 1 && /could not check these entries against Tally's books just now \(the cloud was busy\)/.test(said[0]) && rep.length === 1 && rep[0][1] === "tally_post_register_resolve",
  "(L3) a resolve error that is not 'missing': said in plain words, reported to Sentry, still on (" + said[0] + ")");
delete globalThis.window;
globalThis.TCloud = { rpc: async () => { throw new Error("PGRST202: Could not find the function public.tally_post_register_resolve"); } };
await L.PostDup.load("cother", true);
ok(L.PostDup.off === true && (await L.PostDup.load("cother2", true)) === null, "a cloud without migration 247: off, never asked again");

console.log("\n" + (fails ? "FAILED " + fails + " of " + n : "all " + n + " passed"));
process.exit(fails ? 1 : 0);
