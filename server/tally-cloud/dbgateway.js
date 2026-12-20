// next-fix-devlookup (18-Nov-2026; Sentry FINCOM-CLOUD-STAGING-8, -B, -C, -9): the database's gateway error pages.
// While staging's Postgres restarted (16 Nov 12:46, 17 Nov 12:48, 13:34 and 14:04, 18 Nov 06:01 UTC: "database system was
// not properly shut down"), the gateway in front of Supabase answered every REST call with a whole HTML page (Cloudflare's
// 520 unknown error, 521 web server is down, 522 connection timed out, 525 SSL handshake failed), and supabase-js handed
// the page over as the error's message. Each page carries its own Ray ID and time, so the same outage became many Sentry
// events in several issues, each a scrubbed page ("… Connection timed out … Browser …"), and the log line was a page's
// first 200 characters. Here: the page as one short line (its status and title), whether an error is worth one more try
// (a lost connection only, never a statement timeout: that would add to the load that caused it), one more try for a READ,
// and the fixed words a Sentry report of it carries (its status and code as tags). Pure; tested by dbgateway_test.ts.

// what the Sentry report of any gateway page says: words the scrubber (server/_shared/sentry-scrub.js) keeps whole, so the
// report is one issue whatever the page; the status goes as a tag
export const UNREACHABLE = "the database server is unreachable";
// the gateway's own statuses: Bad Gateway, Unavailable, Gateway Timeout, and Cloudflare's 520-527 and 530
const GATEWAY = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);
// PostgREST's "could not connect" (PGRST000-002) and Postgres's "shutting down / starting up / connection lost"
const LOST_CODES = new Set(["PGRST000", "PGRST001", "PGRST002", "57P01", "57P02", "57P03", "08000", "08001", "08003", "08004", "08006"]);
const LOST_WORDS = /fetch failed|error sending request|connection (?:reset|refused|closed|terminated|timed out)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|network ?error|socket hang up|tls handshake/i;

const looksHtml = (s) => typeof s === "string" && /^\s*(?:<!doctype html|<html|<head|<body)|<\/html>\s*$|<title>/i.test(s.slice(0, 400)) ;
const msgOf = (e) => (e && typeof e === "object" && typeof e.message === "string" ? e.message : typeof e === "string" ? e : "");

// the error as one short line when it is a gateway's HTML page ({code: "GW522", message: "the database gateway answered
// 522: Connection timed out", status, gateway: true, transient: true}); any other error is handed back as it is
export function dbErrorShort(err, status) {
  const m = msgOf(err);
  if (!looksHtml(m)) return err;
  const title = (m.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i) || [])[1] || "";
  const t = title.match(/(?:^|\|)\s*([1-5]\d{2})\s*:\s*([^<|]{1,120})/);
  let st = Number(status) || 0;
  if (t && (!st || st < 500)) st = Number(t[1]);
  if (!st) { const c = m.match(/cf-error-code[^>]*>\s*(\d{3})\s*</i); if (c) st = Number(c[1]); }
  // the title's words only: letters, digits, spaces and plain marks, nothing of the page beyond them
  const words = t ? t[2].replace(/[^A-Za-z0-9 .,'()-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const message = ("the database gateway answered " + (st || "an error page") + (words ? ": " + words : "")).slice(0, 200);
  return { code: st ? "GW" + st : "GW000", message, status: st || undefined, gateway: true, transient: true };
}

// worth one more try: the gateway's page or status, or the connection to the database lost; never an answer of the
// database itself (a statement timeout, a constraint, no such row, a permission)
export function isTransientDb(err, status) {
  if (!err) return false;
  const st = Number(status) || 0;
  const m = msgOf(err);
  const code = err && typeof err === "object" && typeof err.code === "string" ? err.code : "";
  if (code === "57014") return false;
  if (looksHtml(m)) return true;
  if (LOST_CODES.has(code)) return true;
  if (GATEWAY.has(st) && !code) return true;
  if (/^GW\d{3}$/.test(code)) return true;
  return LOST_WORDS.test(m);
}

// a Sentry report of a gateway page: the fixed short words and its status and code as tags ({err, tags}); null for any
// other error (reported as before)
export function dbReport(err, status) {
  const s = dbErrorShort(err, status);
  if (!s || s === err || !s.gateway) return null;
  const tags = { db_code: s.code };
  if (s.status) tags.status = String(s.status);
  return { err: { message: UNREACHABLE }, tags, short: s.message };
}

// a try cut off by its own time limit (an AbortSignal: supabase-js answers "TimeoutError: Signal timed out." or
// "AbortError: ..."): not a lost connection by itself (isTransientDb says no), but worth one more try while time is left
const ABORTED = /\b(?:TimeoutError|AbortError)\b|signal (?:has been )?(?:timed out|aborted)|operation was aborted|the request was aborted/i;
export const isAborted = (err) => !!err && ABORTED.test(msgOf(err) || String((err && err.name) || ""));

// a READ, tried once more after a short wait when its error is worth it (isTransientDb, or the try cut off by its time
// limit) and time is left. The bridge waits about 2 s per request, so the whole lookup, its one more try included, has
// budgetMs (1800): the first try up to tryMs (1450: a slow but healthy database answering in 1-1.3 s is answered), then
// a wait of 200-400 ms (less when time is short) and one more try with what is left, only when at least minTryMs (250)
// is. A dead gateway answers its page at once (two quick tries); one that hangs is cut off at the budget.
// read(signal) answers as supabase-js does ({data, error, status}) or throws (fetch itself failed); a read that never
// settles is answered by its time limit all the same. The answer: the last one, its error shortened (dbErrorShort), and
// tries. Never for a write: a write the gateway timed out may have been done
export async function readRetry(read, o = {}) {
  const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = o.now || (() => Date.now());
  const budget = o.budgetMs ?? 1800;
  const tryMs = o.tryMs ?? 1450;
  const minTry = o.minTryMs ?? 250;
  let wait = o.waitMs ?? 200 + Math.floor(Math.random() * 200);
  const t0 = now(), started = Date.now();
  // the real time left (the clock a test gives decides the retry; the timers always run on the real one)
  const left = () => Math.min(budget - (now() - t0), budget - (Date.now() - started));
  const once = async (ms) => {
    const ac = new AbortController();
    let timer;
    const cut = new Promise((res) => { timer = setTimeout(() => { const why = new DOMException("Signal timed out.", "TimeoutError"); ac.abort(why); res({ data: null, error: { message: "TimeoutError: Signal timed out.", code: "" }, status: 0 }); }, Math.max(1, ms)); });
    try {
      return await Promise.race([(async () => { try { return await read(ac.signal); } catch (e) { return { data: null, error: { message: (e && e.name && e.name !== "Error" && e.name !== "TypeError" ? e.name + ": " : "") + String((e && e.message) || e) }, status: 0 }; } })(), cut]);
    } finally { clearTimeout(timer); }
  };
  let r = await once(Math.min(tryMs, left())), tries = 1;
  if (r && r.error && (isTransientDb(r.error, r.status) || isAborted(r.error))) {
    const l = left();
    wait = Math.min(wait, Math.max(0, l - minTry));
    if (l - wait >= minTry) {
      await sleep(wait);
      r = await once(left()); tries = 2;
    }
  }
  const error = r && r.error ? dbErrorShort(r.error, r.status) : null;
  return { ...r, error, tries };
}

// next-fix-lookup-timeout (Sentry FINCOM-CLOUD-STAGING-E, 30-Nov-2026): the computer-key lookup's time allowed, by the
// call's kind. On staging the lookups that timed out were the first requests of a freshly started copy of the function
// (started 09:37:20.9, timed out 09:37:22.7; started 14:19:15.0, timed out 14:19:16.8) while the database answered every
// other copy's lookup in 40-130 ms (the query itself: 0.4 ms on average, a unique index): a fresh copy's first call to the
// database can take longer than 1.8 s. 1.8 s was set for "the bridge waits 2 s", which is true only of post_ok (3 s;
// its own budget below, unchanged). Every other bridge call waits 5 s or more (ledger counts 5 s, the beat 10 s, the rest
// 15-180 s), so the lookup now has 3 s: a first try of 2.2 s, then one more try with what is left, leaving 2 s of a 5 s
// call for its own work. A database that hangs is still cut off and answered busy, never past the bridge's wait.
export const LOOKUP_POST_OK = Object.freeze({ budgetMs: 900, tryMs: 800 });
export const LOOKUP_OTHER = Object.freeze({ budgetMs: 3000, tryMs: 2200 });
export const lookupBudget = (kind) => (kind === "post_ok" ? LOOKUP_POST_OK : LOOKUP_OTHER);

// the Sentry tags of a lookup that failed: how many tries, whether this copy of the function had answered a lookup
// before (fresh: not yet) and how long it had been running, and whether its warm-up had finished, so a fresh copy's slow
// start is told from a database that does not answer. Code words only
export function lookupTags(o = {}) {
  const age = Number(o.ageMs) || 0;
  return {
    tries: String(Number(o.tries) || 0),
    isolate: (Number(o.served) || 0) > 0 ? "warm" : "fresh",
    isolate_age: age < 10000 ? "<10s" : age < 60000 ? "<60s" : ">=60s",
    warm_up: o.warmDone === true ? "done" : "pending",
  };
}

// next-fix-lookup-timeout, round 2 (the review; staging 30-Nov-2026 09:37): a fresh copy's OUTGOING connection to the
// database's REST endpoint took seconds to set up: its requests 1 and 2 failed (none of their lookups reached the
// database), request 3, about 6 s after the copy started, was answered. So: (a) the copy opens that connection as it
// starts (warmUp, index.ts: a tiny read through the same client the lookup uses); (b) until a lookup has been answered
// on this copy, the lookup first waits for the warm-up (bounded) and then makes ONE long try rather than cutting it off
// and starting a new request (which would throw the connection's set-up away); (c) the budget follows how long the
// bridge waits for the call (bridge-go: post_ok 3 s, ledger progress 5 s, the beat, period heads and day stop 10 s, the
// lease, fast measure and stock 15 s, hello 20 s, the rest 30-180 s).
// The kind comes from a body nobody has authenticated yet: it only chooses between these budgets (a known name in a Set,
// exactly), never more than 4.5 s, and decides nothing else about the call.
const FRESH_LONG_KINDS = new Set([
  "beat", "hello", "period_heads", "period_day_stop", "period_entries", "lease_take", "lease_release", "fast_measure", "stock",
  "companies", "groups", "ledgers", "ledger_list", "ledger_changes", "days", "state", "own_key", "make_main", "posts_take",
  "posts_update", "post_check", "recorder_lines", "renumber_list", "tieout_groups", "read_guard", "selfcheck", "employees", "stock_positions", "parked_list",
  "support",
]);
const PLAN_POST_OK = Object.freeze({ budgetMs: 900, tryMs: 800, awaitWarm: false });
const PLAN_WARM = Object.freeze({ budgetMs: 3000, tryMs: 2200, awaitWarm: false });
// a fresh copy: wait for the warm-up up to the budget less 1 s (so the lookup always has a real try of its own), then one try with all that is left (one more only
// after a quick error: minTryMs)
const PLAN_FRESH = Object.freeze({ budgetMs: 3000, tryMs: 3000, awaitWarm: true, minTryMs: 1000 });
const PLAN_FRESH_LONG = Object.freeze({ budgetMs: 4500, tryMs: 4500, awaitWarm: true, minTryMs: 1000 });
export function lookupPlan(kind, fresh) {
  if (kind === "post_ok") return PLAN_POST_OK;
  if (!fresh) return PLAN_WARM;
  return typeof kind === "string" && FRESH_LONG_KINDS.has(kind) ? PLAN_FRESH_LONG : PLAN_FRESH;
}

// the copy's warm-up: start() begins a tiny read; never throws, never rejects, never logs. {done, ok, promise}
export function warmUp(start) {
  const state = { done: false, ok: false, promise: null };
  let p;
  try { p = Promise.resolve(typeof start === "function" ? start() : undefined); } catch { p = Promise.resolve(); }
  state.promise = p.then((r) => { state.ok = !!r && !r.error; }, () => {}).then(() => { state.done = true; });
  return state;
}

// the lookup by its plan: on a fresh copy, the warm-up awaited first (at most the budget less 1 s), then one try
// with what is left; on a warm copy readRetry as round 1. The whole within plan.budgetMs; the answer as readRetry's
export async function lookupKey(read, plan, warm, o = {}) {
  const t0 = Date.now();
  if (plan.awaitWarm && warm && warm.promise && !warm.done) {
    let timer;
    await Promise.race([warm.promise, new Promise((r) => { timer = setTimeout(r, Math.max(0, plan.budgetMs - 1000)); })]);
    clearTimeout(timer);
  }
  const left = Math.max(1, plan.budgetMs - (Date.now() - t0));
  return await readRetry(read, { ...o, budgetMs: left, tryMs: Math.min(plan.tryMs, left), ...(plan.minTryMs ? { minTryMs: plan.minTryMs } : {}) });
}

// the Retry-After of the lookup's busy answer: a fresh copy's start-up stall is a one-off (5 s: the bridge's own first
// wait); a warm copy that cannot read the key is a database in trouble (30 s, as before)
export const lookupRetryAfter = (fresh) => (fresh ? "5" : "30");
