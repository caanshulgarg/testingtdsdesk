// node tools/tally_stuck_postings_dryrun.mjs [--fixture file.json] [--write]
// next-fix-tally-audit (TALLY-04): what the postings sweep (server/assistant-night/postsweep.js) does to the postings stuck
// "waiting" today, printed before -> after, WITHOUT writing: every PATCH or POST is held back and printed. Once
// assistant-night is redeployed with the fix, its own runs settle these rows; no other repair is needed.
//   live (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY): reads the cloud (GET only); first saves every posting it would change
//     to tally-stuck-backup-<time>.json in this folder, then prints the plan. --write sends the writes (the sweep's own
//     compare-and-set updates); never run it without the owner's yes.
//   --fixture: a JSON of {jobs, ids, register, links, devices, checks, now} read from the cloud beforehand (no network).
import { writeFileSync, readFileSync } from "node:fs";
import { sweep } from "../server/assistant-night/postsweep.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const WRITE = process.argv.includes("--write"), FX = arg("--fixture");
const plan = [], seen = new Map();
let rest, now = Date.now();
if (FX) {
  const fx = JSON.parse(readFileSync(FX, "utf8"));
  if (WRITE) throw new Error("--write needs the live cloud, not a fixture");
  now = Date.parse(fx.now) || now;
  rest = async (path, init = {}) => {
    const [p, qs] = path.split("?"), q = new URLSearchParams(qs || ""), m = init.method || "GET", job = (q.get("job_id") || "").replace(/^eq\./, "");
    if (m !== "GET" && p !== "/rest/v1/rpc/tally_post_link_guid" && p !== "/rest/v1/rpc/tally_post_link_paused") return held(path, init);
    if (p === "/rest/v1/tally_post_jobs") {
      const taken = q.get("first_taken_at") === "not.is.null";
      return fx.jobs.filter((j) => j.status === "waiting" && (taken ? !!j.first_taken_at : !j.first_taken_at && !j.taken_by)).map((j) => (seen.set(j.id, j), j));
    }
    if (p === "/rest/v1/tally_post_ids") return fx.ids[job] || [];
    if (p === "/rest/v1/tally_post_register") return fx.register[job] || [];
    if (p === "/rest/v1/tally_post_checks") return (fx.checks || {})[job] || [];
    if (p === "/rest/v1/tally_devices") return fx.devices || [];
    if (p === "/rest/v1/clients") return [];
    const a = JSON.parse(init.body || "{}"), l = (fx.links || {})[a.p_firm + "|" + a.p_client];
    if (p === "/rest/v1/rpc/tally_post_link_guid") return l ? l.guid : null;
    if (p === "/rest/v1/rpc/tally_post_link_paused") return !!(l && l.paused);
    throw new Error("the fixture has no " + p);
  };
} else {
  const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL_ || !KEY) throw new Error("set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or pass --fixture");
  const live = async (path, init = {}) => {
    const r = await fetch(URL_ + path, { ...init, headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", ...(init.headers || {}) } });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw Object.assign(new Error((j && j.message) || "HTTP " + r.status), { status: r.status });
    return j;
  };
  rest = async (path, init = {}) => {
    const m = init.method || "GET", p = path.split("?")[0];
    if (m === "GET" || p.startsWith("/rest/v1/rpc/tally_post_link_")) { const out = await live(path, init); if (p === "/rest/v1/tally_post_jobs" && Array.isArray(out)) out.forEach((j) => seen.set(j.id, j)); return out; }
    if (!WRITE) return held(path, init);
    plan.push({ path, body: JSON.parse(init.body || "{}"), sent: true });
    return live(path, init);
  };
}
// a write held back: printed, answered as the database would (each posting the update names, as written)
function held(path, init) {
  const body = JSON.parse(init.body || "{}"), q = new URLSearchParams(path.split("?")[1] || "");
  const ids = (q.get("id") || "").replace(/^(eq\.|in\.\()/, "").replace(/\)$/, "").split(",").filter(Boolean).map(decodeURIComponent);
  plan.push({ path: path.split("?")[0], ids, body });
  return ids.map((id) => ({ id }));
}
// a backup of every posting the sweep looks at, before anything (live only)
const r = await sweep({ rest, now });
if (!FX) { const f = "tally-stuck-backup-" + new Date(now).toISOString().replace(/[:.]/g, "-") + ".json"; writeFileSync(new URL(f, import.meta.url), JSON.stringify([...seen.values()], null, 1)); console.log("backup of the postings looked at: tools/" + f); }
console.log((WRITE ? "WRITTEN" : "DRY RUN (nothing written)") + " at " + new Date(now).toISOString() + ": " + JSON.stringify(r));
for (const w of plan) {
  if (w.path !== "/rest/v1/tally_post_jobs") { console.log("\n  " + (w.sent ? "sent" : "held") + ": " + w.path + " " + JSON.stringify(w.body).slice(0, 300)); continue; }
  for (const id of w.ids || []) {
    const j = seen.get(id) || {};
    console.log("\n  " + id + "  " + (j.company || "") + "  (" + (j.n ?? "?") + " entries, made " + String(j.created_at || "").slice(0, 10) + ")");
    console.log("    before: " + j.status + " · " + String(j.message || "").slice(0, 160));
    console.log("    after:  " + w.body.status + " · " + w.body.message);
  }
}
