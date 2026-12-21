// Time to first value (the owner's plan "A new CA firm sees value in 10 minutes", step 1; design board 4), OWNER ONLY:
// how long a new firm takes from sign-up to its first client health check, step by step, and the firms stuck right now.
// The rows come from migration 264's ttfv_firms (each firm that signed up in the period with its milestones; null:
// unknown, never zero); the figures are worked out here (summarise: pure, tested in ttfv_test.ts).
import { ConsoleError, type Module } from "../core/types.ts";

// the milestones in order; the table's steps are 1..5 (step k ends at MILESTONES[k])
export const MILESTONES = ["signed_up", "firm_set_up", "tally_answering", "company_linked", "days_read", "health_opened"] as const;
export const STEPS = ["Sign up and firm set up", "Bridge installed and Tally answering", "Company linked", "Last 7 days read", "Health check opened"];
export const STUCK_AFTER_MIN = 30;          // no step reached for this long: stuck
export const STUCK_WITHIN_DAYS = 7;         // ... but moved within this many days (an older one has gone quiet, not stuck)
// the first-link panel's last step (migration 104's codes), in plain words; never its detail text
export const LAST_WORDS: Record<string, string> = {
  waiting: "Waiting for FinCom Bridge to start", found: "FinCom Bridge found", other_user: "FinCom Bridge is open under another login on that computer",
  old_bridge: "An old FinCom Bridge, an update is needed", wrong_code: "The pairing code was wrong", code_ran_out: "The pairing code ran out",
  paired: "FinCom Bridge paired", link_failed: "Linking the company did not work", linked: "Company linked",
};

export type FirmRow = { id: string; name: string; bridges?: number; last_step?: string | null; last_step_at?: string | null } & Partial<Record<typeof MILESTONES[number], string | null>>;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const t = (v: unknown) => { const x = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(x) ? x : null; };

// where the firm stands: each milestone's time (null: unknown), how far it got (a later milestone known means the
// earlier ones were passed, even when their time is unknown), and each step's own time in seconds (from the nearest
// earlier milestone whose time is known; never below 0)
export function standing(f: FirmRow) {
  const at = MILESTONES.map((m) => t(f[m]));
  let furthest = 0;
  at.forEach((x, i) => { if (x !== null) furthest = i; });
  const secs = at.map((x, k) => {
    if (k === 0 || x === null) return null;
    for (let j = k - 1; j >= 0; j--) if (at[j] !== null) return Math.max(0, Math.round((x - at[j]!) / 1000));
    return null;
  });
  return { at, furthest, secs };
}

export function summarise(rows: FirmRow[], now: number, days = 30) {
  const all = (rows || []).filter((f) => f && t(f.signed_up) !== null).map((f) => ({ f, s: standing(f) }));
  const steps = STEPS.map((label, i) => {
    const k = i + 1;
    return {
      step: k, label,
      median_s: median(all.map((x) => x.s.secs[k]).filter((v): v is number => v !== null)),
      reached: all.filter((x) => x.s.furthest >= k).length,
      stopped: k < STEPS.length ? all.filter((x) => x.s.furthest === k).length : null,
    };
  });
  const ttfv = all.filter((x) => x.s.at[5] !== null).map((x) => Math.round((x.s.at[5]! - x.s.at[0]!) / 1000));
  const timed = steps.filter((s) => s.median_s !== null);
  const slowest = timed.length ? timed.reduce((a, b) => (b.median_s! > a.median_s! ? b : a)) : null;
  const stuck = all.filter((x) => x.s.furthest < 5).map(({ f, s }) => {
    const since = Math.max(...s.at.filter((v): v is number => v !== null));
    const k = s.furthest + 1;
    const where = k === 1 ? "Firm set up, details not filled yet"
      : k === 2 ? (Number(f.bridges) > 0 ? "Bridge installed, Tally not answering" : "Bridge not installed yet")
      : k === 3 ? "Tally answering, no company linked yet"
      : k === 4 ? "Company linked, last 7 days not read yet"
      : "Last 7 days read, health check not opened";
    const lastAt = t(f.last_step_at);
    const last = f.last_step && LAST_WORDS[f.last_step] && lastAt !== null ? { words: LAST_WORDS[f.last_step], min_ago: Math.max(0, Math.round((now - lastAt) / 60000)) } : null;
    return { id: f.id, name: String(f.name || ""), step: k, where, min: Math.round((now - since) / 60000), last };
  }).filter((x) => x.min >= STUCK_AFTER_MIN && x.min <= STUCK_WITHIN_DAYS * 1440).sort((a, b) => a.min - b.min);
  return {
    days, firms: all.length, reached_health: steps[4].reached,
    ttfv_median_s: median(ttfv), target_s: 600,
    slowest: slowest ? { step: slowest.step, label: slowest.label, median_s: slowest.median_s } : null,
    steps, stuck,
  };
}

export const module: Module = {
  name: "ttfv",
  actions: {
    "ttfv.report": {
      roles: ["owner"], kind: "read",
      run: async (ctx, p) => {
        const days = Number(p?.days ?? 30);
        if (days !== 30 && days !== 90) throw new ConsoleError(400, "Choose 30 or 90 days.", "bad_value");
        const r = (await ctx.deps.rpc("ttfv_firms", { p_days: days })) || {};
        return { as_of: r.as_of || new Date().toISOString(), ...summarise(Array.isArray(r.firms) ? r.firms : [], Date.now(), days) };
      },
    },
  },
};
