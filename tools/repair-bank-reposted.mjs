#!/usr/bin/env node
// Repair of the bank lines "Clear all decisions" put back to Ready while they were in Tally (bank audit 26-Dec-2026,
// BANK-01). On staging: records kind 'bank_rows' of client cmwx5lguaanbjf statement stmxfvnm77q74wh (parts 0 and 1) and of
// client cmwswxaz9ohxz5 statement stmwsyv11dcgne3 (part 0). A line is repaired only when ALL of these hold:
//   its state is ready or suggested; it has a sentAt; it carries Tally's receipt (tally.guid, masterId, vch or batchEnd);
//   and FinCom's posting register (tally_post_register, by the line's id) has it in_tally, for this client, in a Tally
//   company the client is linked to (tally_books.company, compared as the app does: case, spaces and dots aside).
// It goes back to state "sent", as bankPosted left it: its sentAt, tally, postedVia and postByReply are kept as they are,
// postError is cleared, and stateRepair {from, at, by} says what was done. Nothing else of the line or the record changes.
//
//   node tools/repair-bank-reposted.mjs --print-select              the one read-only SELECT (run it yourself)
//   node tools/repair-bank-reposted.mjs --rows answer.json          dry run on that SELECT's answer (JSON rows)
//   node tools/repair-bank-reposted.mjs --run "<runner>" --backup-dir DIR             dry run, the SELECT run by the runner
//   node tools/repair-bank-reposted.mjs --run "<runner>" --apply --backup-dir DIR    writes
// (the .sql files the runner is given are written in DIR and deleted after each call; never in /tmp)
// The runner is any command that takes the path of a .sql file, runs its text as ONE query and prints the answer as JSON
// rows (as tools/apply_concurrent_indexes.py). This script holds no secret and names no database.
//
// Dry run is the default: it prints, line by line, the state before -> after, and writes nothing. --apply first writes a
// backup of every record it will change (DIR/<kind>__<id>__<time>.json: the whole row as read; never over an earlier one),
// then one UPDATE per record,
// guarded by the record's updated_at as read (an etag): a record saved by a browser since the read is not written, said
// so, and left for a second run. Idempotent: a line already sent is not a candidate, so a second run changes nothing.
//
// How the app writes these records, and what an open browser does: a statement's lines go as parts of 300 (bank_rows),
// each sent whole by a REST upsert (records?on_conflict=firm_id,kind,id, merge-duplicates; src/js/27-firm-account.js
// cloudPush). records.version is stamped only for kind 'firm' (migration 233), so it is no etag here; updated_at is
// (trigger records_touch), and each browser pulls records by updated_at > its last pull (cloudPull, and Live sync). So the
// UPDATE below is what makes every open browser take the repaired part: its next pull (45 s, or at once with Live sync)
// brings it, and with no change of its own pending the copy is taken whole (the statement reloads); with a change of its
// own pending, bankRowsMerge merges line by line and a line posted on one side keeps that posting. The one case it cannot
// stop: a browser with a change of its own pending on that part PUSHES before it pulls (cloudSync), which writes its old
// lines back. Hence: run it at a quiet time, after the fixed app is out (the fixed app never posts or files a line that
// carries Tally's receipt, and postReconcile marks it sent again from the register), then run the dry run once more
// (--run, a few minutes later): it must say 0 lines; if not, run --apply again.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "fs";
import { execFileSync } from "child_process";
import path from "path";

export const PARTS = ["cmwx5lguaanbjf:stmxfvnm77q74wh:0", "cmwx5lguaanbjf:stmxfvnm77q74wh:1", "cmwswxaz9ohxz5:stmwsyv11dcgne3:0"];
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
// the read: each part with the register's newest record of each of its lines (by the line's id), for its client
// (lean: only the lines that may be candidates, with the fields the plan prints; for a dry run read by hand, never --apply)
const LEAN = "jsonb_build_object('lean', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x->'id', 'date', x->'date', 'debit', x->'debit', 'credit', x->'credit', 'ledger', x->'ledger', 'state', x->'state', 'sentAt', x->'sentAt', 'tally', x->'tally')) from jsonb_array_elements(r.data->'rows') x where x->>'state' in ('ready', 'suggested') and coalesce(x->>'sentAt', '') <> ''), '[]'::jsonb)) as data";
export function selectSql(parts = PARTS, lean = false) {
  return "select r.firm_id, r.kind, r.id, r.client_id, r.updated_at, " + (lean ? LEAN : "r.data") + ",\n" +
    "  (select coalesce(jsonb_agg(k.company), '[]'::jsonb) from public.tally_books k where k.client_id = r.client_id) as books,\n" +
    "  (select coalesce(jsonb_object_agg(g.entry_id, jsonb_build_object('state', g.state, 'job_id', g.job_id, 'master_id', g.master_id, 'vch_no', g.vch_no, 'company', g.company, 'changed_at', g.changed_at)), '{}'::jsonb)\n" +
    "     from (select distinct on (g.entry_id) g.* from public.tally_post_register g\n" +
    "            where g.client_id = r.client_id and g.entry_id in (select x->>'id' from jsonb_array_elements(r.data->'rows') x where x->>'state' in ('ready', 'suggested') and coalesce(x->>'sentAt', '') <> '')\n" +
    "            order by g.entry_id, g.changed_at desc) g) as reg\n" +
    "from public.records r where r.kind = 'bank_rows' and not coalesce(r.deleted, false) and r.id in (" + parts.map(q).join(", ") + ") order by r.id";
}
const receipt = (t) => !!t && typeof t === "object" && !!(t.guid || t.masterId || (t.vch != null && t.vch !== "") || (t.batchEnd != null && t.batchEnd !== ""));
// one record as read -> {data (new), changes: [{id, from, to, ...}]}; data null when nothing changes
export function plan(rec, at, by = "tools/repair-bank-reposted.mjs") {
  const data = typeof rec.data === "string" ? JSON.parse(rec.data) : rec.data, reg = (typeof rec.reg === "string" ? JSON.parse(rec.reg) : rec.reg) || {};
  const changes = [], skipped = [];
  const co = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), books = new Set([].concat((typeof rec.books === "string" ? JSON.parse(rec.books) : rec.books) || []).map(co).filter(Boolean));
  const rows = ((data && data.rows) || []).map((x) => {
    if (!x || !["ready", "suggested"].includes(x.state) || !x.sentAt || !receipt(x.tally)) return x;
    const g = reg[String(x.id)];
    if (!g || g.state !== "in_tally") return x;
    // (the register's record in a Tally company this client is not linked to says nothing of this client's books)
    if (!books.has(co(g.company))) { skipped.push({ id: String(x.id), company: String(g.company || "") }); return x; }
    changes.push({ id: String(x.id), date: x.date || "", amount: x.debit || x.credit || 0, ledger: x.ledger || "", from: x.state, to: "sent", sentAt: x.sentAt,
      tally: x.tally.masterId || x.tally.vch || x.tally.vchGuess || x.tally.batchEnd || "", reg: g.state, sameJob: !!x.tally.job && String(x.tally.job) === String(g.job_id) });
    return Object.assign({}, x, { state: "sent", postError: "", stateRepair: { from: x.state, at, by } });
  });
  return { data: changes.length ? Object.assign({}, data, { rows }) : null, changes, skipped };
}
function run(runner, sql, dir) {
  mkdirSync(dir, { recursive: true });
  const f = path.join(dir, "query-" + process.pid + "-" + Date.now() + ".sql");
  writeFileSync(f, sql);
  let out; try { out = execFileSync("/bin/sh", ["-c", runner + ' "$0"', f], { encoding: "utf8", maxBuffer: 256 << 20 }); } finally { rmSync(f, { force: true }); }
  const ans = JSON.parse(out.trim() || "null");
  if (ans && !Array.isArray(ans) && ans.message) throw new Error(ans.message);
  return ans || [];
}
const DOLLAR = "$fincom_repair$";
export function updateSql(rec, data) {
  const j = JSON.stringify(data);
  if (j.includes(DOLLAR)) throw new Error("the data holds " + DOLLAR + ": not written");
  return "update public.records set data = " + DOLLAR + j + DOLLAR + "::jsonb\nwhere firm_id = " + q(rec.firm_id) + " and kind = 'bank_rows' and id = " + q(rec.id) +
    " and client_id = " + q(rec.client_id) + " and updated_at = " + q(rec.updated_at) + "::timestamptz\nreturning id, updated_at";
}

function main(argv) {
  const a = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; }, has = (k) => argv.includes(k);
  if (has("--print-select")) { console.log(selectSql(PARTS, has("--lean")) + ";"); return 0; }
  const runner = a("--run"), apply = has("--apply"), dir = a("--backup-dir");
  if (apply && (!runner || !dir)) { console.error("--apply needs --run and --backup-dir"); return 2; }
  if (runner && !dir) { console.error("--run needs --backup-dir (its .sql files are written there)"); return 2; }
  const recs = a("--rows") ? JSON.parse(readFileSync(a("--rows"), "utf8")) : runner ? run(runner, selectSql(), dir) : null;
  if (!recs) { console.error("give --rows FILE or --run RUNNER (or --print-select)"); return 2; }
  if (apply && recs.some((r) => r.data && r.data.lean)) { console.error("a lean read is for a dry run only: --apply reads the records itself"); return 2; }
  const at = new Date().toISOString(), plans = recs.map((r) => ({ r, p: plan(r, at) }));
  let total = 0;
  console.log((apply ? "APPLY" : "DRY RUN (nothing written)") + " at " + at + ", " + recs.length + " records read");
  for (const { r, p } of plans) {
    const by = {}; p.changes.forEach((c) => { by[c.from] = (by[c.from] || 0) + 1; });
    console.log("\n" + r.kind + " " + r.id + " (client " + r.client_id + ", updated_at " + r.updated_at + "): " + p.changes.length + " lines" + (p.changes.length ? " (" + Object.entries(by).map(([k, n]) => n + " " + k).join(", ") + " -> sent)" : ""));
    p.changes.forEach((c) => console.log("  " + c.id + "  " + c.date + "  " + c.amount + "  " + c.ledger + "  " + c.from + " -> " + c.to + "  (sentAt " + c.sentAt + ", Tally " + c.tally + ", register " + c.reg + (c.sameJob ? ", same posting" : ", posting not named on the line") + ")"));
    p.skipped.forEach((c) => console.log("  " + c.id + "  left as it is: the register's record is in " + c.company + ", not a Tally company this client is linked to"));
    total += p.changes.length;
  }
  console.log("\n" + total + " lines in " + plans.filter((x) => x.p.data).length + " records " + (apply ? "to write" : "would change"));
  if (!apply || !total) return 0;
  mkdirSync(dir, { recursive: true });
  const stamp = at.replace(/[^0-9]/g, "").slice(0, 17);
  for (const { r, p } of plans) if (p.data) writeFileSync(path.join(dir, r.kind + "__" + r.id.replace(/[^A-Za-z0-9_.-]/g, "_") + "__" + stamp + ".json"), JSON.stringify(r), { flag: "wx" });
  console.log("backups written to " + dir);
  let bad = 0;
  for (const { r, p } of plans) {
    if (!p.data) continue;
    const ans = run(runner, updateSql(r, p.data), dir);
    if (ans.length === 1) console.log("written " + r.id + " (updated_at now " + ans[0].updated_at + ")");
    else { bad++; console.log("NOT written " + r.id + ": saved by someone since it was read; run again"); }
  }
  return bad ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) process.exit(main(process.argv.slice(2)));
