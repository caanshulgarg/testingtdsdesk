// node tools/tally_stuck_postings_dryrun.mjs [--fixture file.json] [--backup-dir DIR] [--write]
// next-fix-tally-audit (TALLY-04): what the postings sweep (server/assistant-night/postsweep.js) does to the postings stuck
// "waiting" today, printed before -> after. Once assistant-night is redeployed with the fix, its own runs settle these rows;
// no other repair is needed.
//   1. a read-only pass first: the sweep run with every PATCH or POST held back (printed, answered as the database would);
//      every posting it would change saved to DIR/tally-stuck-backup-<time>.json (DIR outside the repository; required
//      with --write);
//   2. only with --write, and only after the backup is on disk: the sweep again, its writes sent (its own compare-and-set
//      updates: anything that changed since the read is left). Never run --write without the owner's yes.
//   live: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. --fixture: a JSON {jobs, ids, register, links, devices, checks, now}
//   read from the cloud beforehand (no network; dry only).
import { writeFileSync, readFileSync, mkdirSync, realpathSync, existsSync } from "node:fs";
import { resolve, join, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sweep } from "../server/assistant-night/postsweep.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

// o: {rest, now, write, backupDir, log}. Returns {plan, backup, dry, done}
export async function run({ rest, now = Date.now(), write = false, backupDir = "", log = console.log }) {
  if (write && !backupDir) throw new Error("--write needs --backup-dir (a folder outside the repository for the backup)");
  if (backupDir) { const d = real(backupDir); if (d === real(REPO) || d.startsWith(real(REPO) + sep)) throw new Error("the backup goes outside the repository, not " + backupDir); }
  // 1. the read-only pass
  const plan = [], seen = new Map();
  const dryRest = async (path, init = {}) => {
    const m = init.method || "GET", p = path.split("?")[0];
    if (m === "GET" || p.startsWith("/rest/v1/rpc/tally_post_link_")) { const out = await rest(path, init); if (p === "/rest/v1/tally_post_jobs" && Array.isArray(out)) out.forEach((j) => seen.set(j.id, j)); return out; }
    const body = JSON.parse(init.body || "{}"), q = new URLSearchParams(path.split("?")[1] || "");
    const ids = (q.get("id") || "").replace(/^(eq\.|in\.\()/, "").replace(/\)$/, "").split(",").filter(Boolean).map(decodeURIComponent);
    if (p === "/rest/v1/tally_post_jobs") ids.forEach((id) => plan.push({ id, before: seen.get(id) || {}, after: body }));
    else plan.push({ path: p, body });
    return p === "/rest/v1/tally_post_jobs" ? ids.map((id) => ({ id })) : p.startsWith("/rest/v1/rpc/") ? { ok: true } : null;
  };
  const dry = await sweep({ rest: dryRest, now });
  let backup = "";
  if (backupDir) {
    mkdirSync(backupDir, { recursive: true });
    backup = join(backupDir, "tally-stuck-backup-" + new Date(now).toISOString().replace(/[:.]/g, "-") + ".json");
    writeFileSync(backup, JSON.stringify(plan.filter((x) => x.id).map((x) => x.before), null, 1));
    log("backup of the postings it would change: " + backup);
  }
  log("DRY RUN (nothing written) at " + new Date(now).toISOString() + ": " + JSON.stringify(dry));
  for (const x of plan) {
    if (!x.id) { log("\n  held: " + x.path + " " + JSON.stringify(x.body).slice(0, 300)); continue; }
    const j = x.before;
    log("\n  " + x.id + "  " + (j.company || "") + "  (" + (j.n ?? "?") + " entries, made " + String(j.created_at || "").slice(0, 10) + ")");
    log("    before: " + j.status + " · " + String(j.message || "").slice(0, 160));
    log("    after:  " + x.after.status + " · " + x.after.message);
  }
  if (!write) return { plan, backup, dry, done: null };
  // 2. the write pass: only once the backup is on disk
  if (!backup || !existsSync(backup)) throw new Error("no backup on disk: nothing written");
  const done = await sweep({ rest, now });
  log("\nWRITTEN: " + JSON.stringify(done));
  return { plan, backup, dry, done };
}

function fixtureRest(file) {
  const fx = JSON.parse(readFileSync(file, "utf8"));
  const rest = async (path, init = {}) => {
    const [p, qs] = path.split("?"), q = new URLSearchParams(qs || ""), job = (q.get("job_id") || "").replace(/^eq\./, "");
    const page = (all) => { const off = Number(q.get("offset") || 0); return all.slice(off, off + Math.min(1000, Number(q.get("limit") || 1000))); };
    if ((init.method || "GET") !== "GET" && !p.startsWith("/rest/v1/rpc/tally_post_link_")) throw new Error("a fixture is read only");
    if (p === "/rest/v1/tally_post_jobs") {
      const taken = q.get("first_taken_at") === "not.is.null";
      return fx.jobs.filter((j) => j.status === "waiting" && (taken ? !!j.first_taken_at : !j.first_taken_at && !j.taken_by));
    }
    if (p === "/rest/v1/tally_post_ids") return page(fx.ids[job] || []);
    if (p === "/rest/v1/tally_post_register") return page(fx.register[job] || []);
    if (p === "/rest/v1/tally_post_checks") return (fx.checks || {})[job] || [];
    if (p === "/rest/v1/tally_devices") return fx.devices || [];
    if (p === "/rest/v1/clients") return [];
    const a = JSON.parse(init.body || "{}"), l = (fx.links || {})[a.p_firm + "|" + a.p_client];
    if (p === "/rest/v1/rpc/tally_post_link_guid") return l ? l.guid : null;
    if (p === "/rest/v1/rpc/tally_post_link_paused") return !!(l && l.paused);
    throw new Error("the fixture has no " + p);
  };
  return { rest, now: Date.parse(fx.now) || Date.now() };
}
function liveRest() {
  const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL_ || !KEY) throw new Error("set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or pass --fixture");
  return async (path, init = {}) => {
    const r = await fetch(URL_ + path, { ...init, headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", ...(init.headers || {}) } });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw Object.assign(new Error((j && j.message) || "HTTP " + r.status), { status: r.status });
    return j;
  };
}
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ""; };
  const write = process.argv.includes("--write"), fx = arg("--fixture");
  if (fx && write) throw new Error("--write needs the live cloud, not a fixture");
  const src = fx ? fixtureRest(fx) : { rest: liveRest(), now: Date.now() };
  await run({ rest: src.rest, now: src.now, write, backupDir: arg("--backup-dir") });
}
