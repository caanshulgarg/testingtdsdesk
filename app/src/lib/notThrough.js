// "Didn't go through" (next-problem-tabs, 18-Dec-2026; the owner: "If any of the 3 reasons happens then it should get a new
// tab in the main field like ready to post, post to tally and exception or refused.. so that user can take action over it..
// there should be a main reason like refused, held for exception or stuck.. and there should be sub reason behind that
// also.. and how to mitigate.. a column of every problem, sub problem and its solution"; "if bridge switched off or tally
// not opened then it should be in ready to post only").
// One rule for every page (Bank and Credit cards, Sales, Purchase and the journals on its Post page, Payroll), from the
// posting register's ONE read a client (src/js/98 PostReg.load: one select, by the client's index):
//   problem(g)  a register record -> null (in Tally, released, nothing to say) or {main, sub, words, fix, action, closed, ...}
//               main: refused | exception | stuck  -> the record's entry is under "Didn't go through", not Ready to post
//                     waiting                      -> it stays under Ready to post with one grey line (waitLine)
//               closed (migration 243: a duplicate or superseded entry an owner closed): in no tab; "Closed (n)" lists it
//   The reason (main, sub, words, fix, action) is server/_shared/postreasons.js's (lib/postReasons.js entryReason), the same
//   table as the register's sub_code (migration 240). Only the register's refused and needs_review records, and a queued or
//   sent one whose words say it is stuck (or, with no words, sent and silent for 2 hours), are a problem.
// Nothing here asks the cloud, Tally or the bridge; each record's answer is worked out once a read (WeakMap).
/* global S, TCloud, PostPayloads */
// Pure apart from the globals it reads when they are there (PcName, CloudJobs, TLight); tests: tests/not_through_test.mjs.
import { entryReason } from "./postReasons.js";
import { stuckOf, waitingSince, bridgeBeat } from "./postStuck.js";
import { tallyDevs } from "./tallyState.js";
import { moduleOf } from "./problemTable.js";

export const PROBLEM = { refused: "Refused", exception: "Held in Import Exceptions", stuck: "Stuck" };
export const SILENT_MS = 2 * 3600000;
// (bank audit BANK-03: 532 staging lines queued, untouched for weeks, shown only as a grey wait) a posting queued with no
// word from any computer is a wait for a working day at most: a firm opens Tally on some computer every working day, and
// FinCom Bridge takes a queued posting within minutes of that, so a day without it means no computer will (the one it was
// meant for is gone, or the posting was missed). Then it is stuck, under Didn't go through, with a Send again that looks
// at the register first (sendAgainQueued). A wait FinCom knows the reason of (Tally closed, the bridge off) keeps its words
export const QUEUED_MS = 24 * 3600000;
const OPEN = { refused: 1, needs_review: 1, queued: 1, sent: 1 };
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const ms = (v) => Date.parse(String(v || "")) || 0;
// "16-Dec" in India time
export function dayWords(t) { const x = typeof t === "number" ? t : ms(t); if (!x) return ""; const d = new Date(x + 19800000); return String(d.getUTCDate()).padStart(2, "0") + "-" + MON[d.getUTCMonth()]; }

const MEMO = new WeakMap(), HOLDS = { done: false, n: 0 };
// g: a register row {state, tally_words, sub_code, closed_at, closed_as, closed_note, sent_at, changed_at, ...}
// names: the entry's ledgers, when the caller has them (a batch's missing ledger that is not this entry's: most likely made)
export function problem(g, cid, now = Date.now(), names) {
  if (!g || typeof g !== "object" || !OPEN[g.state]) return null;
  const c = MEMO.get(g), nk = Array.isArray(names) && names.length ? names.join("|") : "";
  if (c && c.at > now - 60000 && c.cid === cid && (!nk || c.nk === nk)) return c.p;
  let r;
  try { r = entryReason(g, cid, nk ? names : undefined); } catch (e) { r = { main: "exception", sub: "tally_said", words: String(g.tally_words || ""), fix: "", action: "" }; }
  let main = r.main;
  if (g.state === "queued" || g.state === "sent") {
    // on its way: only words that say it is stuck make it a problem; no words at all, only after 2 hours with no word
    if (main !== "stuck") main = "waiting";
    else if (r.sub === "no_answer" && !String(g.tally_words || "").trim() && now - ms(g.sent_at || g.changed_at || g.queued_at) < SILENT_MS) main = "waiting";
    const at = ms(g.queued_at || g.changed_at);
    if (g.state === "queued" && r.sub === "not_sent_yet" && !String(g.tally_words || "").trim() && at && now - at > QUEUED_MS) {
      main = "stuck";
      r = { sub: "not_sent_long", words: "Not sent to Tally for more than a day: no computer of the firm has taken this posting since " + (dayWords(at) || "it was queued") + ".",
        fix: "Press Send again: FinCom first takes back the old posting (only if no Tally computer has taken it meanwhile), then sends this entry once, so it is never sent twice. Or open Tally with the company and FinCom Bridge on a computer of the firm.",
        action: "resend" };
    }
    // (next-fix-stale-bridge-1229) never taken for 15 minutes while no bridge can or will take it (postStuck: cannot_take,
    // gone): stuck now, said plainly, with Send again (sendAgainQueued: the old posting taken back first, never twice)
    // (only a posting FinCom has no other word on: not_sent_yet, no words, as BANK-03 above; one held for an Admin or
    // paused keeps its own reason)
    if (g.state === "queued" && main !== "stuck" && r.sub === "not_sent_yet" && !String(g.tally_words || "").trim()) {
      let w = null;
      try { w = waitingOn(g, now); } catch (e) { /* not known: as before */ }
      if (w && (w.why === "cannot_take" || w.why === "gone")) {
        main = "stuck";
        r = { sub: "not_taken", words: w.line, fix: "Press Send again: FinCom first takes back the old posting (only if no Tally computer has taken it meanwhile), then sends this entry once, so it is never sent twice.", action: "resend" };
      }
    }
  }
  const p = { main, sub: r.sub, words: r.words, fix: r.fix, action: r.action || "", name: r.name || "", raw: r.raw || "",
    closed: !!g.closed_at, closedAs: g.closed_as || "", closedNote: g.closed_note || "", closedAt: g.closed_at || "", reg: g,
    since: g.sent_at || g.queued_at || g.changed_at || "" };
  MEMO.set(g, { p, at: now, cid, nk });
  return p;
}
// in the tab: a problem, not waiting, not closed
export const isGone = (p) => !!p && !p.closed && p.main !== "waiting";
// the tab a record puts its entry under: "gone", "closed" or "" (as before)
export function tabOf(g, cid) { if (!HOLDS.done) { HOLDS.n++; if (HOLDS.n % 200 === 1) installHolds(); } const p = problem(g, cid); return !p ? "" : p.closed ? "closed" : p.main === "waiting" ? "" : "gone"; }

// the words of each waiting reason, short (the grey line under Ready to post)
const WAIT_SHORT = { bridge_off: "FinCom Bridge or Tally was not running", tally_closed: "Tally was closed", company_not_open: "the company was not open in Tally",
  posting_off: "posting was switched off in FinCom Bridge", still_waiting: "no computer of the firm had Tally open", not_sent_yet: "", being_sent: "" };
// why a waiting posting waits, since when, and when its bridge was last heard (heard: 0 when not known). pc: always ""
// (the owner: no computer names on pages; the words say "the Tally computer")
export function waitingOn(g, now = Date.now(), jobs, devs) {
  const list = jobs || (typeof CloudJobs === "object" && CloudJobs.list) || [];
  const job = g && g.job_id ? list.find((j) => j && j.id === g.job_id) : null;
  let why = "", since = 0, heard = 0, line = "";
  if (job) {
    try {
      const x = stuckOf(job, devs || tallyDevs(), now, null, list);
      if (x) { why = x.why; since = x.since; heard = x.heard || 0; line = x.line || ""; }
      else since = waitingSince(job);
    } catch (e) { /* the record's own times */ }
  }
  if (!since) since = ms(g && (g.queued_at || g.sent_at || g.changed_at));
  return { pc: "", why, since, heard, line };
}
// one grey line for an entry that waits (it stays under Ready to post): "" when it does not wait
export function waitLine(g, cid, co, now = Date.now(), jobs, devs) {
  const p = problem(g, cid, now);
  if (!p || p.closed || p.main !== "waiting") return "";
  const company = String((g && g.company) || (co && (co.postTo || co.tallyName)) || "the company").trim();
  const w = waitingOn(g, now, jobs, devs), day = dayWords(w.since);
  const both = "Tally and " + company + " are open";
  if (g.state === "queued" || g.state === "sent") {
    // (next-fix-popup, "No entry should remain silent") the time of day, and why it waits when FinCom knows it
    const at = w.since ? clockWords(w.since, now).replace(/ today$/, "") : day, since = at ? " since " + at : "";
    // its bridge off: since its last beat (not the queue time), and only that it goes once the bridge is back
    if (w.why === "off" && w.heard) return "Waiting: FinCom Bridge on the Tally computer is off since " + clockWords(w.heard, now).replace(/ today$/, "") + " — it is sent once FinCom Bridge is back there with " + both.replace(/ are open$/, " open") + ".";
    const why = WAIT_SHORT[p.sub] || (g.state === "sent" && w.since && now - w.since > 3600000 ? "Tally has not answered" : "");
    if (why) return "Waiting for Tally: " + why + since + " — posts by itself when " + both + " on a computer of the firm with FinCom Bridge.";
    return "Waiting for Tally" + since + " — posts by itself when " + both + " on a computer of the firm with FinCom Bridge.";
  }
  // refused or in review for a reason that is a wait (the bridge off, Tally or the company closed): sent again by Post
  const why = WAIT_SHORT[p.sub] || "Tally could not be reached";
  return "Not posted" + (day ? " on " + day : "") + ": " + why + ". It stays here; Post sends it when " + both + ".";
}

// (next-held-eta, 19-Dec-2026; the owner: "Can we give time also when the held entry will be posted after fixing") one line
// for a held entry (needs review): when FinCom next looks in Tally for it, in India time. rk: its recheck (tally_post_rechecks,
// migrations 251/258: open = looked for daily, person = left to a person), ck: its latest check (tally_post_checks). Tally is
// asked at most once in 23 hours and the cloud reads the answers every 2 hours, so "about" the later of the next recheck and
// the last look + 23 hours, plus 2 hours; the bridge off: when it is back. "" when there is nothing to say
const LOOK_MS = 23 * 3600000, READ_MS = 2 * 3600000, KEPT_RE = /Tally kept this entry in Import Exceptions/i;
export function clockWords(t, now = Date.now()) {
  const r = Math.ceil(t / 600000) * 600000, d = new Date(r + 19800000), n = new Date(now + 19800000), h = d.getUTCHours();
  const days = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 864e5);
  return (h % 12 || 12) + ":" + String(d.getUTCMinutes()).padStart(2, "0") + (h < 12 ? " AM" : " PM") + (days === 0 ? " today" : days === 1 ? " tomorrow" : " on " + dayWords(r));
}
export function heldEta(g, p, rk, ck, now = Date.now(), jobs, devs) {
  if (!g || g.state !== "needs_review" || !p || p.closed) return "";
  // Import Exceptions only when Tally kept it there (258's 'exc' words, in the recheck or the register), not by the reason's
  // main category: a missing ledger or a batch not made gets the next check
  const open = !!rk && rk.state === "open", person = !!rk && rk.state === "person", ex = KEPT_RE.test(String((rk && rk.words) || "") + " " + String(g.tally_words || ""));
  if (!open && !person && !ex) return "";
  let when = "", off = false;
  if (open) {
    const list = jobs || (typeof CloudJobs === "object" && CloudJobs.list) || [], job = g.job_id ? list.find((j) => j && j.id === g.job_id) : null;
    let b = null;
    try { b = job ? bridgeBeat(job, devs || tallyDevs(), now) : null; } catch (e) { /* not known: the time */ }
    if (b && !b.online) { off = true; when = "when FinCom Bridge on the Tally computer is back online"; }
    else {
      const last = ck ? ms(ck.given_up_at || ck.checked_at || ck.last_try_at || ck.asked_at) : 0;
      when = "about " + clockWords(Math.max(ms(rk.next_at), last ? last + LOOK_MS : 0, now) + READ_MS, now);
    }
  }
  if (ex) return "Posts when it is accepted in Tally’s Import Exceptions; FinCom sees it " + (open ? "at the next check, " + when : "at its next read of Tally") + ".";
  if (off) return "Next check: " + when + ".";
  if (open) return "Next check in Tally: " + when + " — if it’s fixed in Tally by then, it posts then. Or press Check Tally and send again to do it now.";
  const w = String(rk.words || "").trim();
  // (words that already say Mark posted: the entry is in Tally, nothing to send)
  return /Mark posted/i.test(w) ? w.replace(/\.?$/, ".") : (w ? w.replace(/\.?$/, ". ") : "") + "Once that is done, it posts within a few minutes of Check Tally and send again.";
}

// (BANK-03) Send again of an entry whose posting stayed queued (not_sent_long): never blind. The register is read again; only
// while it still says queued is the old posting taken back (tally_post_cancel refuses one a Tally computer took, and its
// record becomes released), and only then is send() pressed, once. -> {sent, why}
export async function sendAgainQueued(g, cid, send) {
  const find = () => { const s = G.PostReg && G.PostReg.by[cid]; return s ? s.rows.find((x) => String(x.fincom_id) === String(g.fincom_id)) : null; };
  const say = (why) => { if (typeof G.toast === "function") G.toast(why); return { sent: false, why }; };
  try { await G.PostReg.load(cid, true); } catch (e) { /* checked below */ }
  const now = find();
  if (!now) return say("Not sent: FinCom could not read its record of this entry. Try again in a moment.");
  if (now.state !== "queued") return say(now.state === "in_tally" ? "Not sent: this entry is in Tally now." : "Not sent: this entry has moved on since (" + now.state + "); see where it stands now.");
  // (review of ed5bbc156) the posting is cancelled whole: one holding other entries (a real one held 443, some already made)
  // is cancelled only on a yes that names them
  const all = ((G.PostReg.by[cid] || {}).rows || []).filter((x) => x && x.job_id && String(x.job_id) === String(now.job_id));
  const ids = new Set(all.map((x) => String(x.fincom_id))), n = Math.max(1, ids.size), made = new Set(all.filter((x) => x.state !== "queued").map((x) => String(x.fincom_id))).size;
  if (n > 1) {
    const a = typeof G.askConfirm === "function" ? await G.askConfirm({ title: "Cancel the whole posting?", ok: "Cancel it and check them", danger: true,
      body: "<p>This posting holds " + n + " entries (" + made + " may already be in Tally). Cancel it and check them?</p><p>Only this entry is sent again now; the others go back to Ready to post" + (made ? ", except the " + made + " that may already be in Tally: those go to Needs review, to be checked there" : "") + ".</p>" }) : null;
    if (!a || !a.ok) return { sent: false, why: "Nothing was cancelled or sent." };
  }
  let c = null;
  try { c = await G.TCloud.rpc("tally_post_cancel", { p_id: now.job_id }); } catch (e) { return say("Not sent: the old posting could not be taken back (" + String((e && e.message) || e).slice(0, 120) + "). Nothing was sent twice."); }
  // (a posting its bridge had started: cancelled, but part of it may be in Tally; never sent again from here)
  if (c && c.warn) { const k = Array.isArray(c.entries) && c.entries.length ? c.entries.length : made || n; try { await G.PostReg.load(cid, true); } catch (e) { /* the next read */ }
    return say("Posting cancelled; " + k + (k === 1 ? " entry" : " entries") + " may be in Tally \u2014 check them before sending again."); }
  if (!c || c.ok === false) return say("Not sent: a Tally computer has taken the old posting meanwhile, so nothing was cancelled and it is not sent again.");
  try { await G.PostReg.load(cid, true); } catch (e) { /* the send's own checks */ }
  return { sent: true, why: "", r: await send() };
}
// the entries one press of Send again lets through the page's own hold (bankSendWhy, postRegHeld): kept a minute
export const SEND_NOW = new Map();
export function sendNow(ids) { const t = Date.now(); [].concat(ids || []).forEach((i) => SEND_NOW.set(String(i), t)); }
export function sendingNow(id) { const t = SEND_NOW.get(String(id)); if (!t) return false; if (Date.now() - t > 60000) { SEND_NOW.delete(String(id)); return false; } return true; }

// claim each line's deleted entry in FinCom's cloud (tally_post_register_claim, migration 244): -> the ids NOT to send (another
// line holds it). A cloud without 244: the account's own index decided (src/js/98 postRegClaims), nothing more is asked
export async function claimAll(b, lines) {
  const lost = [];
  for (const r of lines) {
    const g = G.postRegAfreshFor(r);
    if (!g || String(g.claimed_by || "") === String(r.id)) continue;
    // (the line that held it is gone, by the account's index: the cloud takes it over only after its own check)
    const force = !!g.claimed_by && typeof G.postRegHolderGone === "function" && G.postRegHolderGone(b, g.claimed_by);
    try {
      const x = await TCloud.rpc("tally_post_register_claim", Object.assign({ p_fincom_id: String(g.fincom_id), p_entry_id: String(r.id) }, force ? { p_force_if_gone: true } : {}));
      // (any "not ok" is never sent: another copy holds it, or it was just sent from another copy and is no longer closed)
      if (!x || x.ok === false) lost.push(String(r.id));
      else g.claimed_by = String(r.id);
    } catch (e) { if (!/42883|PGRST202|tally_post_register_claim|does not exist|schema cache/i.test(String((e && e.message) || e))) lost.push(String(r.id)); }
  }
  if (lost.length && typeof G.toast === "function") G.toast((lost.length === 1 ? "This entry was" : lost.length + " entries were") + " just sent from another copy uploaded again, so " + (lost.length === 1 ? "this one was" : "these were") + " not sent (never twice).");
  if (G.PostReg && b) { try { await G.PostReg.load(b.cid, true); } catch (e) { /* the next read */ } }
  return lost;
}
// the lines a Post on the Bank page sends: without the ones under Didn't go through (but for their own Send again) and the
// closed ones; null when none is left out (the press as it was)
export function bankPostIds(b, ids) {
  if (!b || !b.rows || typeof G.postRegTab !== "function") return null;
  const held = (r) => { const t = G.postRegTab(r); return t === "closed" || (t === "gone" && !sendingNow(r.id)); };
  const by = new Map(b.rows.map((r) => [String(r.id), r]));
  const want = ids ? ids : b.rows.filter((r) => r.state === "ready").map((r) => r.id);
  const keep = want.filter((id) => { const r = by.get(String(id)); return !r || r.state !== "ready" || !held(r); });
  return keep.length !== want.length ? keep : null;
}
// the version of the FinCom Bridge that took a record's posting ("" when not known)
export function bridgeOf(g, jobs, devs) {
  try {
    const list = jobs || (typeof CloudJobs === "object" && CloudJobs.list) || [];
    const job = g && g.job_id ? list.find((j) => j && j.id === g.job_id) : null, id = job && (job.taken_by || job.target_bridge);
    if (!id) return "";
    for (const d of devs || tallyDevs()) { const b = (((d && d.info) || {}).bridges || {})[id]; if (b) return String(b.version || ""); }
  } catch (e) { /* not known */ }
  return "";
}
export const verLess = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };

// the plain words of an action's button (where FinCom has a function for it; the others are words only)
export const ACT_WORDS = { create_ledger: "Create the ledger", create_employee: "Create the employee", open_company: "Open the Tally page", resend: "Send again", retake: "Check Tally and send again",
  accept_in_tally: "It is in Tally: mark posted", edit_entry: "Open the entry", install_bridge: "Get FinCom Bridge", move_posting: "Decide on Post to Tally", send_anyway: "Send anyway" };

// the page's globals use these (src/js/98: postRegTab, postRegSt, postRegHeld, postRegBucket)
const G = typeof globalThis === "object" ? globalThis : {};

// The page's own counts and holds, kept out of legacy.js (its size budget): each wrapped once, as src/js/96-bank-card.js
// wraps bankSendWhy, when it is there
//   bankSendWhy (the Bank page's Post and its number): a line under Didn't go through goes only by its own Send again; a
//               closed one never;
//   salesCounts (Sales' row of states): an invoice under Didn't go through or closed is not counted In Tally;
//   postTabRows (Purchase's Post to Tally lists and their counts): a bill or a journal under Didn't go through, or closed,
//               is not under Errors or To post (bank lines and sales invoices keep their line there, as before).
export function installHolds() {
  const sw = G.bankSendWhy;
  if (typeof sw === "function" && !sw.ntHold) {
    const f = G.bankSendWhy = function (r) { const w = sw.apply(this, arguments); if (w) return w; const t = typeof G.postRegTab === "function" && r ? G.postRegTab(r) : ""; return t === "closed" || (t === "gone" && !sendingNow(r.id)) ? t : ""; };
    f.ntHold = true;
  }
  const sc = G.salesCounts;
  if (typeof sc === "function" && !sc.ntHold) {
    const f = G.salesCounts = function () {
      const c = sc.apply(this, arguments), s = typeof G.SL === "function" ? G.SL() : null;
      if (c && s && s.list && typeof G.salesSt === "function") s.list.forEach((v) => { const st = G.salesSt(v); if ((st === "gone" || st === "closed") && !(typeof G.salesOld === "function" && G.salesOld(v))) c.done--; });
      return c;
    };
    f.ntHold = true;
  }
  const tr = G.postTabRows;
  if (typeof tr === "function" && !tr.ntHold) {
    const f = G.postTabRows = function (cid, tab) {
      const o = tr.apply(this, arguments);
      if (!o || (tab !== "errors" && tab !== "topost")) return o;
      // (next-problem-table) Purchase's Problem lists only Purchase's own entries (bills, journals and other vouchers): a bank
      // line, a sales invoice or a payroll voucher is on its own page's tab (a client's Purchase page listed 38 bank Receipts:
      // each line twice, once under its first upload's posting and once under the upload again's)
      const sid = tab === "errors" ? salesIdSet() : null;
      // (review L4) ...but never one no page would show: an entry another page lists is one with a register record (by its
      // posting's entry id, or by the FinCom id the posting kept: tally_post_ids), a bank line of the statement open here,
      // or a sales invoice here; any other (a failed posting FinCom has no record of) stays here, never invisible
      const reg = G.PostReg && G.PostReg.by[cid];
      const has = (f) => !!(f && reg && reg.m && reg.m.has(String(f)));
      // (the FinCom tag of the voucher the posting sent, when its payload is read: "TDSDesk:<id>" in its narration)
      const tagOf = (x) => { try { const v = x.job && typeof PostPayloads === "object" ? PostPayloads.voucher(x.job.id, x.id) : null; const m = v && String(v.narration || "").match(/TDSDesk:([A-Za-z0-9_-]+)/); return m ? m[1] : ""; } catch (e) { return ""; } };
      const elsewhere = (x) => !!x.reg || has(x.ids && x.ids.fincom_id) || has(tagOf(x)) || x.kind === "bank" || !!(sid && sid.has(String(x.id)));
      const keep = (x) => !billGone(x, cid) && (tab !== "errors" || moduleOf(x, sid) === "bills" || !elsewhere(x));
      return Object.assign({}, o, { shown: o.shown.filter(keep), hidden: o.hidden.filter(keep), removed: o.removed.filter(keep) });
    };
    f.ntHold = true;
    f.orig = tr;
  }
  // the bridge's own record of an earlier send (bridge-go accepted.go, by the line's FinCom tag): a line whose entry an owner
  // deleted from FinCom's list (its record closed) and that was uploaded again goes with a release of that record, once
  const pr = G.postReleased;
  if (typeof pr === "function" && !pr.ntHold) {
    const f = G.postReleased = function (list) {
      const out = pr.apply(this, arguments) || [];
      try {
        const cid = typeof S === "object" && S ? S.coId : "", have = new Set(out.map((x) => String(x.id)));
        [].concat(list || []).forEach((x) => {
          if (!x || have.has(String(x.id)) || !x.fp || typeof G.postRegAfreshFor !== "function" || !G.PostReg || !G.PostReg.by[cid]) return;
          // only a record DELETED from the list (never one closed as a duplicate: Tally has it), for the ONE line that claims it
          const g = G.postRegAfreshFor(x);
          if (g) out.push({ id: x.id, at: String(g.closed_at), by: "", why: "Deleted from FinCom's list (" + String(g.closed_note || "closed").slice(0, 200) + "); uploaded again" });
        });
      } catch (e) { /* as before */ }
      return out;
    };
    f.ntHold = true;
  }
  // a statement uploaded again (bankNewRows, src/js/22): a line whose earlier copy was deleted from FinCom's list (ntDel) is
  // not "already here"; it comes in again as a new line
  const nr = G.bankNewRows;
  if (typeof nr === "function" && !nr.ntHold) {
    const f = G.bankNewRows = function (list, acc, keys) {
      // (the line deleted may be in any statement, open or not: by the register's records deleted from the list, by tag)
      const b = typeof G.B === "function" ? G.B() : null, s = b && G.PostReg && G.PostReg.by[b.cid], dt = new Map();
      // a fingerprint is "deleted" only while the account's index still names the deleted line's own statement (no copy
      // uploaded again holds it) and no line claimed it: the first upload again takes it, every later one finds it here
      const sid = (id) => (typeof G.postRegSidOf === "function" ? G.postRegSidOf(b, id) : "");
      if (s && typeof G.postRegAfresh === "function") s.rows.forEach((g) => { if (G.postRegAfresh(g) && !g.claimed_by) dt.set(String(g.fincom_id), sid(g.entry_id)); });
      const del = b && b.rows ? b.rows.filter((r) => r && r.ntDel && r.fp) : [];
      if ((!del.length && !dt.size) || !keys) return nr.apply(this, arguments);
      const k2 = Object.assign({}, keys);
      del.forEach((r) => { if (k2[r.fp] === sid(r.id)) delete k2[r.fp]; });
      if (dt.size && typeof G.fpHash === "function") Object.keys(k2).forEach((fp) => { const t = String(G.fpHash(fp)); if (dt.has(t) && k2[fp] === dt.get(t)) delete k2[fp]; });
      const a = Array.prototype.slice.call(arguments); a[2] = k2;
      const o = nr.apply(this, a);
      // (the keys kept for the statement: the new line's, the deleted one's only where no new line took it)
      return o;
    };
    f.ntHold = true;
  }
  // Post on the Bank page: a line under Didn't go through, or closed, is left out quietly (it is there on purpose), never a
  // "Not ready to post" of each press; its own Send again lets it through (sendNow)
  const pb = G.postBankToTally;
  if (typeof pb === "function" && !pb.ntHold) {
    const f = G.postBankToTally = function (ids) {
      const self = this, a = Array.prototype.slice.call(arguments);
      try {
        const b = typeof G.B === "function" ? G.B() : null, k = bankPostIds(b, ids);
        if (k) a[0] = k;
        // a line posting a deleted entry afresh claims it in FinCom's cloud first (migration 244): another copy (another
        // upload, another browser) that claimed it already holds it, and this one is not sent
        const fresh = b ? (a[0] || b.rows.filter((r) => r.state === "ready").map((r) => r.id)).map((id) => b.rows.find((r) => String(r.id) === String(id))).filter((r) => r && typeof G.postRegAfreshFor === "function" && G.postRegAfreshFor(r)) : [];
        if (fresh.length) return claimAll(b, fresh).then((lost) => { if (lost.length) { a[0] = (a[0] || b.rows.filter((r) => r.state === "ready").map((r) => r.id)).filter((id) => !lost.includes(String(id))); } return pb.apply(self, a); });
      } catch (e) { /* as before */ }
      return pb.apply(this, a);
    };
    f.ntHold = true;
  }
  HOLDS.done = !!(G.postBankToTally && G.postBankToTally.ntHold && G.bankSendWhy && G.bankSendWhy.ntHold && G.salesCounts && G.salesCounts.ntHold && G.postTabRows && G.postTabRows.ntHold);
}
// a row of Post to Tally (postEntryRows, src/js/62) that is under Purchase's Didn't go through: a bill, or an entry that is
// neither a bank line, a sales invoice nor a payroll voucher (the journals), whose record did not go through or is closed
export function postKind(x) {
  const g = x && x.reg;
  if (!x) return "";
  if (x.kind === "bill") return "bill";
  if (x.kind === "bank" || (g && (g.kind === "bank" || g.kind === "sales"))) return "";
  const id = String(x.id || "");
  if (/^dc-t[pe]-/.test(id)) return "payroll";
  if (typeof S === "object" && S && S.sales && (S.sales.list || []).some((v) => String(v.id) === id)) return "";
  return "journal";
}
const salesIdSet = () => (typeof S === "object" && S && S.sales && S.sales.list ? new Set(S.sales.list.map((v) => String(v.id))) : null);
export function billGone(x, cid) {
  if (!x || !x.reg || x.st && x.st.other) return "";
  const k = postKind(x); if (k !== "bill" && k !== "journal") return "";
  if (x.kind === "bill" && x.e && x.e.status !== "approved") return "";
  return tabOf(x.reg, cid);
}
// the rows of Post to Tally with their own lists, as they were (for Purchase's Didn't go through)
// every row of Post to Tally as worked out once a drawing (postEntryRows, src/js/62), for Purchase's Didn't go through
export function postRowsAll(cid) { return typeof G.postEntryRows === "function" ? G.postEntryRows(cid) : null; }

G.FCGone = { problem, isGone, tabOf, waitLine, sendingNow, sendNow, PROBLEM, installHolds, bankPostIds, bridgeOf, claimAll, sendAgainQueued };
installHolds();
