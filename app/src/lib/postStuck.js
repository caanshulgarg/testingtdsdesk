// next-stuck-queue (18-Dec-2026; the owner: "Nothing waits silently", "Nothing ends in silence; show progress", "posting
// must never be blocked"). Staging had 532 bank entries "waiting" since 23-Nov in 4 postings, each pinned to the computer
// that first took it (migration 203: a posting once taken goes only to that FinCom Bridge): one computer off since 16-Dec
// (its Tally closed since 23-Nov), the other on but with the company never opened in Tally again. 228's "Post now / Cancel"
// asks only for a posting NEVER taken, so these four got no question at all, only the cloud's "Still waiting after 6 hours".
//
// What a waiting posting says here, from what FinCom already reads (the posting's row, its bridge's last beat):
//   silent   taken or being sent, no word from its bridge for SILENT_MS: FinCom's own requeue puts it back by itself
//            (174's tally_post_requeue, every minute: 10 minutes, or 2 hours while the bridge beats) and the bridge looks
//            in Tally first before it sends any of it again (post_ok "retake", its own posted record): nothing twice;
//   off      its bridge not heard from for more than OFF_SAY_MS: WHICH computer (its label only, PcName: "Computer K7R",
//            never a Windows name or login), SINCE when, and what to do; the entries stay safely in the queue and go
//            by themselves when it is back;
//   closed / notopen   its bridge is on, Tally is closed there or the company is not open: the same, in those words;
//   queued   none of these known (an old bridge, nothing in its beat): the posting's own words.
// After AGE_MS in the queue (228's 12 hours) a posting once taken gets a card with two answers, both the cloud's existing
// tally_post_confirm_old (228): "Send again when Tally is back" (confirmed: it stays queued and goes by itself, nothing
// changes in how it is sent) or "Take these back" (174's tally_post_cancel: entries that may be in Tally stay with FinCom
// as "Needs review", settled by Mark posted or Not in Tally after the bridge looks; the rest are ready to post again).
// Nothing new is asked of the bridge, of Tally or of the database. Pure functions (node tests/post_stuck_test.mjs); its
// own file, with the Post page's (nothing of it in legacy.js).
export const SILENT_MS = 10 * 60000;
export const OFF_SAY_MS = 2 * 3600000;
export const AGE_MS = 12 * 3600000;
// a "Send again when Tally is back" holds this long; then the card asks again (nothing is ever dropped meanwhile)
export const CONFIRM_HOLDS_MS = 3 * 24 * 3600000;
// (next-fix-stale-bridge-1229; staging 29-Dec: 100 lines queued for a bridge silent since 17-Dec, while the one live bridge
// with the company open could not take it) a posting never taken is stuck, with Send again, after TAKE_MS when a bridge
// heard now has the company open (it would have taken it within a minute: it cannot), or when its own bridge has been
// silent for GONE_MS and no other has the company open (nothing is expected to post it)
export const TAKE_MS = 15 * 60000;
export const GONE_MS = 12 * 3600000;

const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const norm = (x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase();
const an = (v) => String(v ?? "").replace(/[^A-Za-z0-9]/g, "");
const arr = (v) => (Array.isArray(v) ? v : []);
const ms = (v) => Date.parse(String(v || "")) || 0;
// "23-Nov 15:48" in India time
export function whenWords(t) {
  const x = typeof t === "number" ? t : ms(t);
  if (!x) return "";
  const d = new Date(x + 19800000), p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + "-" + MON[d.getUTCMonth()] + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
}
// "3 days", "5 hours", "40 minutes"
export function ageWords(d) {
  const m = Math.max(0, Math.round(d / 60000));
  if (m < 120) return m + " minute" + (m === 1 ? "" : "s");
  const h = Math.round(m / 60);
  if (h < 48) return h + " hours";
  return Math.round(h / 24) + " days";
}
// the entries of a posting still to go: its re-send list when it has one (an owner released them to post again), else
// its items still waiting (never sent, or sent with no word: the bridge looks first)
export function entriesLeft(job) {
  const resend = new Set(arr(job && job.resend_only).map(an).filter(Boolean));
  const items = arr(job && job.items);
  if (resend.size) return items.length ? items.filter((i) => i && resend.has(an(i.id)) && !["posted", "in_tally"].includes(String(i.state || ""))).length || resend.size : resend.size;
  if (items.length) return items.filter((i) => i && ["", "waiting", "sending"].includes(String(i.state || ""))).length;
  return Math.max(0, (Number(job && job.n) || 0) - (Number(job && job.done) || 0));
}
// when the entries began to wait: the last thing that moved them (the posting made, the last entry its bridge sent, an
// owner's release to post again), never a later touch of the row's words
export function waitingSince(job) {
  let t = ms(job && job.created_at);
  for (const r of arr(job && job.results)) if (r && typeof r === "object") t = Math.max(t, ms(r.sentAt), ms(r.byOwnerAt));
  for (const i of arr(job && job.items)) if (i && typeof i === "object") t = Math.max(t, ms(i.byOwnerAt));
  return t || ms(job && job.updated_at);
}
const once = (job) => !!(job && (job.taken_by || job.taken_at || job.first_taken_at || Number(job.attempts) > 0));
// the posting's bridge as its computer last told the cloud: {at, every, online, tally, open} | null
export function bridgeBeat(job, devs, now) {
  const id = (job && (job.taken_by || job.target_bridge)) || "";
  if (!id) return null;
  for (const d of arr(devs)) {
    const b = (((d && d.info) || {}).bridges || {})[id];
    if (!b) continue;
    const at = ms(b.at), every = Math.max(10, Math.min(600, Number(b.every || ((d.info || {}).beat || {}).every) || 60));
    return { dev: d.id, at, online: !!at && now - at <= (3 * every + 30) * 1000, tally: b.tallyState || (b.tally ? "open" : "closed"), open: [].concat(b.open || []) };
  }
  return null;
}
// a FinCom Bridge 2.x ("go-" id: the only kind that takes another's posting) of the firm heard now (as bridgeBeat) with the company open
function liveWith(devs, co, now) {
  return arr(devs).some((d) => Object.entries(((d && d.info) || {}).bridges || {}).some(([id, b]) => {
    if (!/^go-[0-9a-f]{6,32}$/.test(id)) return false;
    const at = ms(b && b.at), every = Math.max(10, Math.min(600, Number((b && b.every) || ((d.info || {}).beat || {}).every) || 60));
    return !!at && now - at <= (3 * every + 30) * 1000 && arr(b.open).some((o) => norm(o) === norm(co));
  }));
}
// what a waiting posting says, or null when it is not waiting / being taken. Never a computer's name or label (the owner:
// no computer names on pages): "the Tally computer". label: no longer used (the callers' argument is ignored). jobs: the
// firm's postings when known (a posting of the company being sent now: the next waits its turn, never "cannot take")
export function stuckOf(job, devs, now = Date.now(), label = null, jobs = null) {
  if (!job || !["waiting", "taken", "running"].includes(job.status) || job.dismissed_at || job.stop_reason) return null;
  const co = String(job.company || "the company").trim(), n = entriesLeft(job), since = waitingSince(job);
  const b = bridgeBeat(job, devs, now), pc = "the Tally computer", Pc = "The Tally computer";
  const safe = n + (n === 1 ? " entry is" : " entries are") + " safe in FinCom's queue and go to Tally by themselves";
  const base = { id: job.id, company: co, entries: n, since, age: since ? now - since : 0, computer: pc, once: once(job), heard: (b && b.at) || 0 };
  if (["taken", "running"].includes(job.status)) {
    const quiet = now - ms(job.updated_at || job.taken_at);
    if (quiet < SILENT_MS) return { ...base, why: "sending", line: "Being sent to Tally by " + pc + "." };
    return { ...base, why: "silent", line: "No word from FinCom Bridge on " + pc + " since " + whenWords(now - quiet) + ". FinCom puts this posting back by itself and the bridge looks in Tally before sending any of it again: nothing is sent twice." };
  }
  let why = "queued", line = safe + " once FinCom Bridge on " + pc + " has " + co + " open in Tally.";
  const fresh = job.status === "waiting" && !base.once && base.age > TAKE_MS && !job.access_held_at && !job.checking;
  // (review HOLD 1) its own bridge serving it, or a posting of the company being sent now: its turn comes, not "cannot take"
  const own = !!b && b.online && b.open.some((o) => norm(o) === norm(job.company));
  const busy = arr(jobs).some((o) => o && o.id !== job.id && ["taken", "running"].includes(o.status) && norm(o.company) === norm(job.company) && now - ms(o.updated_at || o.taken_at) < SILENT_MS);
  const live = fresh && job.company && !own && !busy ? liveWith(devs, job.company, now) : false;
  if (live) {
    // a bridge heard now has it open and did not take it in 15 minutes: it cannot (142's checks: the linked company's GUID
    // and data location); said plainly, never "by itself"
    why = "cannot_take";
    line = "FinCom Bridge has " + co + " open on " + pc + " but has not taken " + (n === 1 ? "this entry" : "these " + n + " entries") + " in " + ageWords(base.age)
      + ": FinCom cannot confirm the company open there is the one linked to this client (most often a copy in another data folder, or its Tally does not show the data folder; or that FinCom Bridge only reads Tally), so nothing is sent there."
      + " Open " + co + " from its linked data folder in that Tally, or link the company again on the Tally page, then press Send again.";
  } else if (fresh && b && !b.online && now - b.at > GONE_MS) {
    why = "gone";
    line = "FinCom Bridge on " + pc + " has been off since " + whenWords(b.at) + " and no other FinCom Bridge of the firm that can take it has " + co + " open, so nothing is sending "
      + (n === 1 ? "this entry" : "these " + n + " entries") + ". It goes when a FinCom Bridge of the firm has Tally and " + co + " open; if it is still not taken then, press Send again.";
  } else if (b && !b.online && now - b.at > OFF_SAY_MS) {
    why = "off";
    line = Pc + " has been off since " + whenWords(b.at) + ". " + safe + " when it is back; nothing is sent twice. To finish now: turn on " + pc + ", start FinCom Bridge there, open Tally and " + co + ".";
  } else if (b && b.online && b.tally === "closed") {
    why = "closed";
    line = "Tally is closed on " + pc + ". " + safe + " once it is open. Open Tally and " + co + " on " + pc + ".";
  } else if (b && b.online && job.company && !b.open.some((o) => norm(o) === norm(job.company))) {
    why = "notopen";
    line = co + " is not open in Tally on " + pc + ". " + safe + " once it is open. Open " + co + " in Tally on " + pc + ".";
  } else if (b && !b.online) {
    why = "off";
    line = Pc + " is not answering (last heard " + whenWords(b.at) + "). " + safe + " when it is back.";
  }
  const conf = ms(job.confirmed_at);
  const confirmed = conf && conf >= since && now - conf < CONFIRM_HOLDS_MS ? conf : 0;
  // the card: only a posting once taken (a posting never taken is never held for its age, migration 302), waiting longer than AGE_MS
  const ask = job.status === "waiting" && base.once && base.age > AGE_MS && !confirmed;
  const head = n + (n === 1 ? " entry" : " entries") + " for " + co + " waiting since " + whenWords(since) + " (" + ageWords(base.age) + ").";
  return { ...base, why, line, head, ask, confirmed };
}
// stable codes for the "Stuck waiting" problem of the per-area "Not gone through" tab (next-no-exceptions' reason module):
// why -> {code, action}. The words are x.line; the actions: retake (nothing to press: FinCom puts it back by itself),
// resend_when_back / take_back (tally_post_confirm_old true / false), open_bridge_help (how to start FinCom Bridge, open Tally)
export const STUCK_CODES = {
  sending: { code: "being_sent", action: "" },
  silent: { code: "claimed_no_answer", action: "retake" },
  off: { code: "bridge_offline", action: "open_bridge_help" },
  closed: { code: "tally_closed", action: "open_bridge_help" },
  notopen: { code: "company_not_open", action: "open_bridge_help" },
  cannot_take: { code: "not_taken", action: "resend" },
  gone: { code: "not_taken", action: "resend" },
  queued: { code: "never_claimed", action: "open_bridge_help" },
};
// main (next-problem-tabs; the owner: "If bridge switched off or tally not opened then it should be in ready to post only";
// any computer of the firm with the company open posts it, so no posting waits for "its own" computer): only a posting
// taken and silent is stuck (the Didn't go through tab); the bridge off, Tally closed, the company not open or nothing
// known are a wait (the entry stays under Ready to post, with the line of lib/notThrough.js waitLine)
export function stuckCode(x) {
  if (!x) return null;
  const c = STUCK_CODES[x.why] || STUCK_CODES.queued;
  const actions = [c.action].concat(x.ask ? ["resend_when_back", "take_back"] : []).filter(Boolean);
  return { code: c.code, main: ["silent", "cannot_take", "gone"].includes(x.why) ? "stuck" : "waiting", actions, confirmed: !!x.confirmed };
}
// the card's two answers (both tally_post_confirm_old, migration 228)
export const SEND_LATER = "Send again when Tally is back";
export const TAKE_BACK = "Take these back";
export const TAKE_BACK_BODY = "The posting is cancelled. Entries FinCom never sent are ready to post again. Any entry its computer may already have sent stays under Needs your attention: Mark posted if it is in Tally, or Not in Tally (FinCom Bridge looks first). Nothing is posted twice.";
export const confirmedLine = (x) => "You said to send these when Tally is back (" + whenWords(x.confirmed) + "). " + x.line;
