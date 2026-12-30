// next-fix-conn-guarantee-1229 (the owner, 29-Dec-2026: a posting of 100 stopped at 96 when LEADS was closed in Tally
// mid-way, and nobody saw why). One line for the person whose FinCom Bridge is posting (its bridge took the posting) and
// for the person who queued it:
//   going    "Posting to Tally: 12 of 100 in LEADS … are in. Keep Tally and LEADS … open until it finishes."
//   stopped  the posting ended with entries not in Tally because the company (or Tally) was closed: how many are left,
//            that they go by themselves when the company is open again, and that an entry sent without Tally's answer is
//            looked for in Tally first, never sent twice (migration 258's recheck; nothing new is asked of Tally)
// From the postings FinCom already reads (CloudJobs.list: status, n, items, taken_by, created_by); nothing else is asked.
const GOING = ["taken", "running"];
const DAY = 864e5;
const cnt = (items, st) => (Array.isArray(items) ? items : []).filter((i) => i && st.includes(i.state)).length;

// next-fix-stop-toast-1230 (the owner, 30-Dec-2026: "why this warning coming regularly.. and does not remove.. it should
// have cancel button also"): the stopped line showed on every client's page and came back; now only on the pages of the
// posting's own client (me.client), and once closed (key in me.hidden) it stays closed until that posting stops again
// with other entries still to go. key: what was closed, "<id>:<left>" (an unanswered entry found in Tally meanwhile
// changes nothing; the posting going on and stopping again with fewer left is new)
// jobs: CloudJobs.list; me: {user, bridge, client, hidden}; now: Date.now() -> [{id, key, kind: "going" | "stopped", text}]
export function postingNotices(jobs, me, now) {
  const out = [], hid = Array.isArray(me.hidden) ? me.hidden : [];
  for (const j of Array.isArray(jobs) ? jobs : []) {
    if (!j || !j.id || j.dismissed_at) continue;
    const mine = (me.bridge && j.taken_by && j.taken_by === me.bridge) || (me.user && j.created_by && j.created_by === me.user);
    if (!mine) continue;
    const co = String(j.company || "the company"), n = Number(j.n) || 0;
    const posted = cnt(j.items, ["posted", "in_tally", "sent"]), left = cnt(j.items, ["waiting", "sending"]), unk = cnt(j.items, ["unknown"]);
    if (j.status === "running" || (GOING.includes(j.status) && cnt(j.items, ["sending"]) > 0)) {
      out.push({ id: j.id, key: j.id + ":going", kind: "going", text: "Posting to Tally: " + (posted || Number(j.done) || 0) + " of " + n + " in " + co + " are in. Keep Tally and " + co + " open until it finishes." });
      continue;
    }
    // stopped part-way: held for checking (or ended) with entries still to go, in the last 3 days
    // (the review of f5c8fa98e, 1: a posting FinCom itself stopped or held, stop_reason or "Stopped:" / "Held:", is never
    // handed back by itself: no such line for it)
    const held = !!j.stop_reason || /^(Stopped|Held):/.test(String(j.message || ""));
    const key = j.id + ":" + left;
    if (!held && (j.checking === true || j.status === "taken") && left + unk > 0 && posted > 0 && now - (Date.parse(j.updated_at || "") || 0) < 3 * DAY &&
        me.client && String(j.client_id || "") === String(me.client) && !hid.includes(key)) {
      out.push({ id: j.id, key, co, kind: "stopped", text: co + ": " + posted + " of " + n + " posted. " +
        (left ? "The other " + left + " go" + (left === 1 ? "es" : "") + " to Tally by " + (left === 1 ? "itself" : "themselves") + " when the company is open in Tally. " : "") +
        (unk ? unk + " " + (unk === 1 ? "is" : "are") + " checked in Tally first; you are asked if not found. " : "") + "Nothing is sent twice." });
    }
  }
  return out;
}
