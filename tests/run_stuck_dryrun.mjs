// node tests/run_stuck_dryrun.mjs - tools/tally_stuck_postings_dryrun.mjs (next-fix-tally-audit, review of 5ae77d64f, 2):
// a read-only pass first that writes the backup, then (only with --write) the write pass; the backup goes to --backup-dir
// (required with --write), never into tools/. A stand-in cloud, made-up data only.
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../tools/tally_stuck_postings_dryrun.mjs";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-26T15:30:00Z"), D = 24 * 3600000, iso = (ms) => new Date(ms).toISOString();
const F = "11111111-1111-4111-8111-111111111111", J = "00000000-0000-4000-8000-000000000001";
const TOOLS = join(dirname(fileURLToPath(import.meta.url)), "..", "tools");
const job = () => ({ id: J, firm_id: F, client_id: "c-sample", company: "Sample Traders Pvt Ltd", device_id: null, status: "waiting", n: 4, created_at: iso(NOW - 30 * D), updated_at: iso(NOW - 60000),
  taken_by: "go-abc123", taken_at: null, first_taken_at: iso(NOW - 30 * D), seq: 3, stop_reason: null, checking: false, message: "", confirmed_at: null, row_version: 2, resend_only: null });
// the cloud: GETs answered; each write noted with whether a backup file existed at that moment
function cloud(dir) {
  const jobs = [job()], writes = [];
  const ids = Array.from({ length: 4 }, (_, i) => ({ fincom_id: "f" + i, accepted_at: iso(NOW - 30 * D), released_at: null }));
  const rest = async (path, init = {}) => {
    const p = path.split("?")[0], m = init.method || "GET";
    if (m !== "GET" && !p.startsWith("/rest/v1/rpc/tally_post_link_")) {
      writes.push({ p, backup: !!dir && existsSync(dir) && readdirSync(dir).some((f) => f.startsWith("tally-stuck-backup-")) });
      if (p === "/rest/v1/tally_post_jobs") { const b = JSON.parse(init.body); Object.assign(jobs[0], b); return [{ id: J }]; }
      return p.includes("rpc/") ? { ok: true } : null;
    }
    if (p === "/rest/v1/tally_post_jobs") return path.includes("first_taken_at=not.is.null") ? jobs.filter((j) => j.status === "waiting").map((j) => ({ ...j })) : [];
    if (p === "/rest/v1/tally_post_ids") return path.includes("offset=0") || !path.includes("offset=") ? ids : [];
    if (p === "/rest/v1/tally_post_register") return path.includes("offset=0") || !path.includes("offset=") ? ids.map((r, i) => ({ fincom_id: r.fincom_id, state: i < 1 ? "in_tally" : "queued" })) : [];
    if (p === "/rest/v1/tally_post_checks" || p === "/rest/v1/clients") return [];
    if (p === "/rest/v1/tally_devices") return [{ id: "d1", at: iso(NOW - 60000), open: [] }];
    if (p === "/rest/v1/rpc/tally_post_link_guid") return "g";
    if (p === "/rest/v1/rpc/tally_post_link_paused") return false;
    throw new Error("no " + m + " " + p);
  };
  return { rest, writes, jobs };
}
const before = readdirSync(TOOLS).filter((f) => f.startsWith("tally-stuck-backup-")).length;
const quiet = () => {};

// 1. a dry run: nothing written; the backup in the folder given
const d1 = mkdtempSync(join(tmpdir(), "stuck-dry-")), c1 = cloud(d1);
const r1 = await run({ rest: c1.rest, now: NOW, write: false, backupDir: d1, log: quiet });
ok(c1.writes.length === 0 && c1.jobs[0].status === "waiting", "dry: nothing written (" + JSON.stringify(c1.writes) + ")");
ok(r1.backup && r1.backup.startsWith(d1) && existsSync(r1.backup) && JSON.parse(readFileSync(r1.backup, "utf8")).some((j) => j.id === J), "dry: the backup of the posting it would change, in --backup-dir");
ok(r1.plan.filter((x) => x.id).length === 1 && r1.plan.find((x) => x.id).after.status === "failed", "dry: the plan, before -> after");

// 2. --write: the backup exists before the first write; then the writes
const d2 = mkdtempSync(join(tmpdir(), "stuck-write-")), c2 = cloud(d2);
const r2 = await run({ rest: c2.rest, now: NOW, write: true, backupDir: d2, log: quiet });
ok(c2.writes.length > 0 && c2.writes.every((w) => w.backup), "write: the backup was on disk before every write (" + JSON.stringify(c2.writes) + ")");
ok(c2.jobs[0].status === "failed" && existsSync(r2.backup), "write: the posting failed as planned, the backup kept");

// 3. --write without --backup-dir: refused before anything is read or written
const c3 = cloud("");
let err = ""; try { await run({ rest: c3.rest, now: NOW, write: true, backupDir: "", log: quiet }); } catch (e) { err = String(e.message || e); }
ok(/--backup-dir/.test(err) && c3.writes.length === 0, "write without --backup-dir: refused, nothing written (" + err + ")");

// 4. never into tools/
let err4 = ""; try { await run({ rest: cloud("").rest, now: NOW, write: false, backupDir: TOOLS, log: quiet }); } catch (e) { err4 = String(e.message || e); }
ok(/outside the repository/.test(err4) && readdirSync(TOOLS).filter((f) => f.startsWith("tally-stuck-backup-")).length === before, "a backup into the repository is refused (" + err4 + ")");

console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
