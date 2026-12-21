// deno test server/console/ttfv_test.ts - Time to first value (modules/ttfv.ts): the medians and the step logic on made-up
// firms, and the one action through the REAL router: the console's Owner only (every other role refused and audited).
import { makeHandler } from "./core/router.ts";
import { type Deps, type Role } from "./core/types.ts";
import { MODULES } from "./registry.ts";
import { median, standing, summarise, type FirmRow } from "./modules/ttfv.ts";

function eq(a: unknown, b: unknown, msg = "") { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${msg} ${x} !== ${y}`); }
const NOW = Date.parse("2026-12-21T10:00:00Z");
const at = (min: number) => new Date(NOW - min * 60000).toISOString();   // minutes before NOW

Deno.test("median: odd, even, empty, unsorted", () => {
  eq(median([5, 1, 3]), 3); eq(median([4, 1, 3, 2]), 2.5); eq(median([]), null); eq(median([7]), 7);
});

Deno.test("standing: a later milestone known means the earlier ones were passed; a step's time from the nearest known one before it", () => {
  // firm set up unknown (no mark yet): Tally answering timed from sign-up; linked 3 min after; a step out of order is 0, never negative
  const s = standing({ id: "a", name: "A", signed_up: at(60), firm_set_up: null, tally_answering: at(55), company_linked: at(52), days_read: at(53), health_opened: null });
  eq(s.furthest, 4); eq(s.secs, [null, null, 300, 180, 0, null]);
  eq(standing({ id: "d", name: "D", signed_up: at(5) }).furthest, 0);
});

const ROWS: FirmRow[] = [
  // all the way: 1 + 3 + 2 + 2 + 1 = 9 minutes
  { id: "1", name: "Alpha & Co", signed_up: at(600), firm_set_up: at(599), tally_answering: at(596), company_linked: at(594), days_read: at(592), health_opened: at(591), bridges: 1 },
  // all the way, 13 minutes; firm set up unknown (counted as passed, not timed)
  { id: "2", name: "Beta Associates", signed_up: at(500), firm_set_up: null, tally_answering: at(495), company_linked: at(493), days_read: at(489), health_opened: at(487), bridges: 1 },
  // stuck at Tally answering for 45 minutes, with a bridge; last message: the pairing code was wrong
  { id: "3", name: "Gamma LLP", signed_up: at(50), firm_set_up: at(45), bridges: 1, last_step: "wrong_code", last_step_at: at(40) },
  // stuck: linked 2 hours ago, not read
  { id: "4", name: "Delta & Co", signed_up: at(140), tally_answering: at(130), company_linked: at(120), bridges: 1, last_step: "linked", last_step_at: at(120) },
  // moving now (10 minutes): not stuck
  { id: "5", name: "Epsilon", signed_up: at(10) },
  // quiet for 9 days: gone quiet, not stuck
  { id: "6", name: "Zeta", signed_up: at(9 * 1440), bridges: 0 },
  // signed up 40 minutes ago, nothing since: stuck at firm set up
  { id: "7", name: "Eta", signed_up: at(40), last_step: "secret_unknown_code", last_step_at: at(39) },
];

Deno.test("summarise: headline, each step, slowest, stuck right now", () => {
  const s = summarise(ROWS, NOW, 30);
  eq([s.firms, s.reached_health, s.ttfv_median_s, s.target_s], [7, 2, (540 + 780) / 2, 600], "headline");
  // step 1: Alpha 1 min, Gamma 5 min; step 2: Alpha 3, Beta 5 (from sign-up: set up unknown), Delta 10; step 3: 2, 2, 10;
  // step 4: 2, 4; step 5: 1, 2. Reached: a later step reached counts; stopped: got this far and no further
  eq(s.steps.map((x) => [x.step, x.median_s, x.reached, x.stopped]), [[1, 180, 4, 1], [2, 300, 3, 0], [3, 120, 3, 1], [4, 180, 2, 0], [5, 90, 2, null]], "steps");
  eq(s.slowest, { step: 2, label: "Bridge installed and Tally answering", median_s: 300 }, "slowest");
  eq(s.stuck.map((x) => [x.name, x.step, x.where, x.min, x.last]), [
    ["Eta", 1, "Firm set up, details not filled yet", 40, null],
    ["Gamma LLP", 2, "Bridge installed, Tally not answering", 45, { words: "The pairing code was wrong", min_ago: 40 }],
    ["Delta & Co", 4, "Company linked, last 7 days not read yet", 120, { words: "Company linked", min_ago: 120 }]], "stuck");
});

Deno.test("summarise: no firms, unknown times: nothing made up", () => {
  const s = summarise([], NOW, 90);
  eq([s.firms, s.reached_health, s.ttfv_median_s, s.slowest, s.stuck.length], [0, 0, null, null, 0]);
  eq(s.steps.map((x) => x.median_s), [null, null, null, null, null]);
  eq(summarise([{ id: "x", name: "No bridge", signed_up: at(100), firm_set_up: at(99) }], NOW).stuck[0].where, "Bridge not installed yet");
});

const ORIGIN = "https://console-staging.fincom.live";
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID: Record<Role, string> = { owner: U(1), billing: U(2), support: U(3), viewer: U(4) };
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const tok = (uid: string) => `${b64({ alg: "HS256" })}.${b64({ sub: uid, aal: "aal2", exp: 9999999999 })}.sig`;
function stand() {
  const roleOf: Record<string, Role> = Object.fromEntries(Object.entries(ID).map(([r, id]) => [id, r as Role]));
  const audit: any[] = [], calls: any[] = [];
  const rpc = async (fn: string, a: any) => {
    calls.push([fn, a]);
    if (fn === "console_audit_add") { audit.push({ who: a.p_who, action: a.p_action, after: a.p_after }); return null; }
    if (fn === "ttfv_firms") return { as_of: "2026-12-21T10:00:00Z", days: a.p_days, firms: ROWS };
    throw new Error("unexpected rpc " + fn);
  };
  const deps: Deps = {
    getUser: async (jwt) => { const id = Object.values(ID).find((v) => tok(v) === jwt); return id ? { id, email: roleOf[id] + "@fincom.live" } : null; },
    adminRow: async (uid) => (roleOf[uid] ? { role: roleOf[uid], active: true } : null),
    rpc, mfaFactors: async () => [], mfaDelete: async () => {}, authBan: async () => {}, rateHit: async () => true, origins: [ORIGIN], log: () => {},
  };
  const h = makeHandler(deps, MODULES);
  const call = async (role: Role, p: Record<string, unknown>) => {
    const r = await h(new Request("https://x.supabase.co/functions/v1/console-admin", { method: "POST", body: JSON.stringify({ action: "ttfv.report", ...p }),
      headers: { Origin: ORIGIN, Authorization: "Bearer " + tok(ID[role]), "Content-Type": "application/json" } }));
    return { status: r.status, body: await r.json() };
  };
  return { call, audit, calls };
}

Deno.test("ttfv.report: the Owner only; 30 or 90 days; the others refused and audited, nothing read", async () => {
  eq(Object.keys(MODULES.find((m) => m.name === "ttfv")!.actions), ["ttfv.report"]);
  for (const role of ["owner", "billing", "support", "viewer"] as Role[]) {
    const s = stand();
    const r = await s.call(role, { days: 90 });
    if (role === "owner") {
      eq([r.status, r.body.ok, r.body.data.days, r.body.data.firms], [200, true, 90, 7], role);
      eq(s.calls.filter((c) => c[0] === "ttfv_firms"), [["ttfv_firms", { p_days: 90 }]]);
    } else {
      eq([r.status, r.body.reason], [403, "role"], role);
      eq(s.audit.map((x) => [x.action, x.after?.action]), [["access.denied", "ttfv.report"]], role);
      eq(s.calls.some((c) => c[0] === "ttfv_firms"), false, role + " read nothing");
    }
  }
  const s = stand();
  eq([(await s.call("owner", { days: 7 })).status], [400], "only 30 or 90");
});
