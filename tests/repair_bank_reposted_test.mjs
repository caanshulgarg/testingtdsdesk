// node tests/repair_bank_reposted_test.mjs - tools/repair-bank-reposted.mjs (bank audit BANK-01 repair), made-up lines only:
// which lines it repairs, that it keeps Tally's receipt, that a second run changes nothing, that --apply backs up every
// record before it writes and guards each UPDATE with the updated_at it read, and that dry run writes nothing.
import path from "path"; import { fileURLToPath } from "url"; import fs from "fs"; import os from "os"; import { execFileSync } from "child_process";
const HERE = path.dirname(fileURLToPath(import.meta.url)), TOOL = path.join(HERE, "..", "tools", "repair-bank-reposted.mjs");
const T = await import(TOOL);
let fails = 0, n = 0; const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const rcpt = { guid: "", masterId: "", vch: "2101", vchDate: "20260401", job: "job-1", by: "X", at: "2026-11-23T08:00:00Z" };
const line = (id, o) => Object.assign({ id, date: "2026-04-01", credit: 100, ledger: "Debtors", state: "ready", sentAt: "2026-11-23T08:00:00Z", tally: rcpt, postedVia: "bridge", postByReply: true }, o || {});
const rec = { firm_id: "f1", kind: "bank_rows", id: "c1:s1:0", client_id: "c1", updated_at: "2026-12-11 17:30:56.1+00", books: ["7R April-26"], data: { rows: [
  line("a"), line("b", { state: "suggested" }), line("c"), line("d", { tally: null }), line("e", { sentAt: "" }), line("f", { state: "sent" }), line("g"), line("h", { tally: { guid: "", masterId: "" } }), line("i")] },
  reg: { a: { state: "in_tally", job_id: "job-1", company: "7R APRIL-26 " }, b: { state: "in_tally", job_id: "job-1", company: "7r april 26" }, c: { state: "queued" }, d: { state: "in_tally" }, e: { state: "in_tally" }, f: { state: "in_tally" }, h: { state: "in_tally" },
    i: { state: "in_tally", company: "7R March-26" } } };
const p = T.plan(rec, "2026-12-26T00:00:00Z");
ok(p.changes.map((c) => c.id).join(",") === "a,b", "only ready/suggested lines with a sentAt, Tally's receipt and the register in_tally (" + p.changes.map((c) => c.id) + ")");
const a = p.data.rows.find((x) => x.id === "a");
ok(a.state === "sent" && a.tally === rcpt && a.sentAt === rec.data.rows[0].sentAt && a.postByReply === true && a.postError === "" && a.stateRepair.from === "ready", "sent again, its receipt, sentAt and postByReply kept, the repair noted");
ok(p.skipped.length === 1 && p.skipped[0].id === "i" && p.data.rows.find((x) => x.id === "i").state === "ready", "a record in a Tally company the client is not linked to: left as it is, said (" + JSON.stringify(p.skipped) + ")");
ok(p.data.rows.find((x) => x.id === "c").state === "ready" && p.data.rows.find((x) => x.id === "g").state === "ready", "no register record, or a record not in Tally: left as it is");
ok(T.plan(Object.assign({}, rec, { data: p.data }), "x").changes.length === 0, "idempotent: a second run changes nothing");
const u = T.updateSql(rec, p.data);
ok(/where firm_id = 'f1' and kind = 'bank_rows' and id = 'c1:s1:0' and client_id = 'c1' and updated_at = '2026-12-11 17:30:56.1\+00'::timestamptz/.test(u) && /returning id, updated_at$/.test(u), "the UPDATE is guarded by the updated_at read (an etag)");
let threw = false; try { T.updateSql(rec, { rows: [{ id: "$fincom_repair$" }] }); } catch (e) { threw = true; }
ok(threw, "data that would break the quoting is never written");
ok(/^select .*\sfrom public\.records r where r\.kind = 'bank_rows'/s.test(T.selectSql()) && !/\b(update|insert|delete)\b/i.test(T.selectSql()), "the read is one SELECT");
// --apply with a stand-in runner: SELECT -> the record, UPDATE -> one row; the backup is there before the UPDATE
const d = fs.mkdtempSync(path.join(os.tmpdir(), "repair-")), log = path.join(d, "log.txt"), bk = path.join(d, "bk");
const runner = path.join(d, "runner.mjs");
fs.writeFileSync(path.join(d, "rec.json"), JSON.stringify([rec]));
fs.writeFileSync(runner, `import fs from "fs"; const sql = fs.readFileSync(process.argv[2], "utf8"), d = ${JSON.stringify(d)};
fs.appendFileSync(d + "/log.txt", (sql.startsWith("update") ? "UPDATE backups=" + (fs.existsSync(d + "/bk") ? fs.readdirSync(d + "/bk").filter(f => f.endsWith(".json")).length : 0) : "SELECT") + "\\n");
process.stdout.write(sql.startsWith("update") ? JSON.stringify(process.env.STALE ? [] : [{id: "c1:s1:0", updated_at: "now"}]) : fs.readFileSync(d + "/rec.json", "utf8"));`);
const go = (args, env) => { try { return { out: execFileSync("node", [TOOL].concat(args), { encoding: "utf8", env: Object.assign({}, process.env, env || {}) }), rc: 0 }; } catch (e) { return { out: String(e.stdout), rc: e.status }; } };
let r = go(["--run", "node " + runner]);
ok(r.rc === 2, "--run without --backup-dir refuses (its .sql files go there, never /tmp)");
const tmpBefore = fs.readdirSync(os.tmpdir()).filter((f) => /^repair-bank-.*\.sql$/.test(f)).length;
r = go(["--run", "node " + runner, "--backup-dir", bk]);
ok(r.rc === 0 && /DRY RUN/.test(r.out) && /2 lines in 1 records would change/.test(r.out) && fs.readFileSync(log, "utf8").trim() === "SELECT", "dry run by default: one SELECT, nothing written");
ok(fs.readdirSync(bk).filter((f) => f.endsWith(".sql")).length === 0 && fs.readdirSync(os.tmpdir()).filter((f) => /^repair-bank-.*\.sql$/.test(f)).length === tmpBefore, "its .sql file was in the backup directory and is gone; none in /tmp");
ok(/a  2026-04-01  100  Debtors  ready -> sent/.test(r.out), "each line before -> after");
r = go(["--run", "node " + runner, "--apply"]);
ok(r.rc === 2, "--apply without --backup-dir refuses");
fs.writeFileSync(log, "");
r = go(["--run", "node " + runner, "--apply", "--backup-dir", bk]);
const bkf = fs.existsSync(bk) ? fs.readdirSync(bk).filter((f) => f.endsWith(".json")) : [];
ok(r.rc === 0 && fs.readFileSync(log, "utf8").trim() === "SELECT\nUPDATE backups=1" && bkf.length === 1 && JSON.parse(fs.readFileSync(path.join(bk, bkf[0]), "utf8")).data.rows[0].state === "ready", "--apply: the backup of the record as read is written before its UPDATE");
await new Promise((res) => setTimeout(res, 5));
r = go(["--run", "node " + runner, "--apply", "--backup-dir", bk], { STALE: "1" });
ok(fs.readdirSync(bk).filter((f) => f.endsWith(".json")).length === 2, "a second run in the same directory keeps the first backup (its own file, by time)");
ok(r.rc === 1 && /NOT written c1:s1:0: saved by someone since/.test(r.out), "a record saved since the read is not written, and said so");
fs.rmSync(d, { recursive: true, force: true });
console.log(fails ? "FAILED " + fails + " of " + n : "all " + n + " passed");
process.exit(fails ? 1 : 0);
