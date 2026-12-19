// Fix and post (next-fix-and-post, 19-Dec-2026; the owner: "there should be minimum held entry..if any problem persist while
// posting it should open a posting page and offer to solve it right there like no ledger, no voucher number or anything which
// has held entry and solve it there and offer to post it right there").
// Pure: which fix an entry under "Didn't go through" gets in the panel (parts/NotThrough.jsx FixPost), how the entries are
// grouped (one fix for every entry naming the same missing ledger), and whether "Post now" may send it. Posting stays the
// page's own (the same bridge queue and guards): an entry Tally made, kept (Import Exceptions) or never answered is never
// sent again until Check Tally has not found it. No Tally request of its own. Test: tests/fix_post_test.mjs.

// the fix by the reason's sub code (server/_shared/postreasons.js)
const KIND = {
  missing_ledger: "ledger",
  exception_no_reason: "bridge", voucher_no_missing: "bridge",
  company_not_open: "open", tally_closed: "open", bridge_off: "open", posting_off: "open", still_waiting: "open", company_not_linked: "open",
  duplicate_guard: "check", not_finished: "check", no_answer: "check", partial_batch: "check", ignored: "check", being_checked: "check", stopped_part_way: "check",
};
export const fixKind = (sub) => KIND[sub] || "entry";
export const fold = (t) => String(t || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

// items: NotThrough's rows ({p: {sub, name, reg}, ...}) -> [{key, kind, sub, name, items}], biggest first
export function fixGroups(items) {
  const m = new Map();
  for (const it of items || []) {
    if (!it || !it.p || it.p.closed) continue;
    const kind = fixKind(it.p.sub), name = kind === "ledger" ? String(it.p.name || "") : "";
    const key = kind + "|" + (kind === "ledger" ? fold(name) : kind === "entry" ? it.p.sub : "");
    const g = m.get(key) || m.set(key, { key, kind, sub: it.p.sub, name, items: [] }).get(key);
    g.items.push(it);
  }
  return Array.from(m.values()).sort((a, b) => b.items.length - a.items.length);
}

// what "Post now" may do for one entry: ck its latest Check Tally (tally_post_checks), fixed: the group's fix is done here
// (for a missing ledger: Tally now has the very ledger the entry was sent with, as FinCom's copy of Tally's ledgers says)
//   "post"     Tally made nothing of it (refused): sent afresh from FinCom, now
//   "confirm"  Tally kept or may have it, and Check Tally (asked after it was held) did not find it: sent again, once
//   "check"    Check Tally first (the FinCom Bridge looks in Tally's books by FinCom's tag; nothing is sent)
//   "checking" asked; waiting for the bridge's answer
//   "fix"      the fix first (a missing ledger not in Tally yet)
//   ""         nothing to post: found in Tally (it settles by itself), still being sent, or a reason the panel cannot fix
export function postStep(it, ck, fixed) {
  const g = it && it.p && it.p.reg, kind = fixKind(it && it.p && it.p.sub);
  if (!g || kind === "entry") return "";
  // the company the client posts to is not set: nothing to post until it is linked (Client setup › Tally)
  if (it.p.sub === "company_not_linked") return "";
  // refused with words that say nothing of the outcome (the resend guard, a batch made in part, no answer): Tally may have
  // it, so it goes the way of a held entry (Check Tally, then send again once); only a plain refusal is posted at once
  if (g.state === "refused" && kind !== "check") return kind === "ledger" && !fixed ? "fix" : "post";
  if (!["needs_review", "refused"].includes(g.state) || !g.job_id) return "";
  const at = Date.parse(String(g.changed_at || "")) || 0, asked = ck ? Date.parse(String(ck.asked_at || "")) || 0 : 0;
  if (!ck || !(asked >= at) || ck.state === "given_up") return "check";
  if (ck.state === "waiting") return "checking";
  if (ck.state !== "notseen") return "";
  return kind === "ledger" && !fixed ? "fix" : "confirm";
}

// whether the panel may change a bank line's ledger (this only reads the line): "" yes; "sending" never (on its way to
// Tally, in Tally or posted: a live posting would go out with words that no longer match); "linked" not here (a bill,
// invoice, TDS at payment or split goes with the ledger it was set for: the person opens the line)
const GONE = new Set(["sent", "intally", "posted"]);
// live(jobId): that posting is still with the bridge (waiting, taken, running)
export function lineEdit(r, live) {
  const on = (j) => !!j && (typeof live !== "function" || live(String(j)));
  if (!r || GONE.has(r.state) || r.checking || on(r.postJob) || on(r.postJobNew)) return "sending";
  if (r.billId || r.billRef || num(r.tdsAtPay) || r.tdsLedger || (Array.isArray(r.salesIds) && r.salesIds.length) || r.sal || (Array.isArray(r.splits) && r.splits.length)) return "linked";
  return "";
}
const num = (v) => Number(v) || 0;

// the steps in Tally for entries Tally keeps in its Import Exceptions (only Tally can accept them)
// Tally's held entries: TallyPrime 3.0 and later, Alt+O (Import) › Exceptions
export const EXC_PATH = "In Tally press Alt+O (Import) › Exceptions";
export function tallySteps(group, chosen) {
  const k = group && group.kind, name = group && group.name;
  if (k === "ledger") return chosen && fold(chosen) !== fold(name)
    ? EXC_PATH + ", open each entry, change ledger “" + name + "” to “" + chosen + "” and accept it. Then press I've done it — check Tally."
    : "In Tally create ledger “" + name + "” (or press Create here: it goes into Tally with the next posting). Creating the ledger in Tally lets Tally book its waiting entries itself (" + EXC_PATH + " shows any still waiting); then press I've done it — check Tally.";
  if (k === "bridge") return EXC_PATH + ", type a voucher number in each entry and accept it; or delete them there and press Check Tally, then Post now (FinCom Bridge 2.5.34 or later numbers them).";
  return "";
}
