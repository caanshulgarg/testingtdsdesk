// node tests/not_through_test.mjs - next-problem-tabs: which register records put their entry under "Didn't go through"
// (app/src/lib/notThrough.js). Made-up records only:
//   refused / needs_review with Tally's words -> refused, exception (Import Exceptions), stuck; with an action where the
//   reason has one; the bridge off, Tally closed, the company not open -> waiting (Ready to post), never the tab;
//   queued -> waiting; sent and silent for 2 hours -> stuck, under 2 hours -> waiting; in_tally, released -> nothing;
//   closed (migration 243) -> "closed", in no tab; the waiting line names the computer by its FinCom label and the day, and
//   never a Windows name; the delete note's batches are 2,000 ids at most (closeIds is the page's, checked in the UI run).
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const L = await import(path.join(SRC, "app/src/lib/notThrough.js"));
let fails = 0, n = 0; const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-18T06:00:00Z"), iso = (t) => new Date(t).toISOString(), H = 3600000;
const reg = (state, words, more) => Object.assign({ fincom_id: "f-" + Math.random().toString(36).slice(2), entry_id: "", state, tally_words: words, company: "Contour Demo Pvt Ltd",
  queued_at: iso(NOW - 50 * H), sent_at: iso(NOW - 49 * H), changed_at: iso(NOW - 48 * H) }, more || {});
const P = (g) => L.problem(g, "c1", NOW);

console.log("1. the three problems, with their sub-reason and fix");
let p = P(reg("refused", "Not sent: Tally has more than one ledger matching 'Demo Rent'. Choose one."));
ok(p.main === "refused" && p.sub === "ambiguous_ledger" && p.action === "edit_entry" && p.fix.length > 10, "refused: ambiguous ledger, edit_entry (" + p.sub + ")");
p = P(reg("needs_review", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Travel' does not exist!"));
ok(p.main === "exception" && p.sub === "missing_ledger" && p.action === "create_ledger" && p.name === "Demo Travel", "held in Import Exceptions: missing ledger named, create_ledger");
p = P(reg("refused", "Voucher No. is missing"));
ok(p.main === "exception" && p.sub === "voucher_no_missing" && p.action === "install_bridge", "no voucher number: exception, install_bridge");
p = P(reg("sent", "No word from the FinCom Bridge on this posting for 2 hours"));
ok(p.main === "stuck" && p.sub === "no_answer" && L.isGone(p), "sent, no word: stuck");
p = P(reg("sent", "", { sent_at: iso(NOW - 3 * H), changed_at: iso(NOW - 3 * H) }));
ok(p.main === "stuck", "sent with no words, silent 3 hours: stuck");
p = P(reg("sent", "", { sent_at: iso(NOW - 20 * 60000), changed_at: iso(NOW - 20 * 60000) }));
ok(p.main === "waiting" && !L.isGone(p), "sent 20 minutes ago: waiting, not the tab");
p = P(reg("queued", "Waiting: another computer of the firm has the company open, but FinCom cannot prove it is the same books; the firm's owner decides"));
ok(p.main === "stuck" && p.sub === "handover_owner", "queued, the owner's word needed: stuck (handover_owner)");

console.log("2. waits stay under Ready to post");
for (const w of ["Not posted yet: Tally is closed on the computer", "FinCom Bridge could not be reached for over 6 hours", "Could not set 'SVCurrentCompany' to Contour Demo Pvt Ltd", "Still waiting after 7 hours: no computer"]) {
  const g = reg("refused", w); p = P(g);
  ok(p.main === "waiting" && L.tabOf(g, "c1") === "", "waiting, no tab: " + w.slice(0, 40) + " (" + p.sub + ")");
}
ok(P(reg("queued", "", { queued_at: iso(NOW - 3 * H), changed_at: iso(NOW - 3 * H) })).main === "waiting", "queued 3 hours ago, not sent yet: waiting");
// (bank audit BANK-03) queued with no word from any computer for more than a day: not a wait any more but stuck, said plainly,
// with Send again (which looks at the register and takes the old posting back first: sendAgainQueued below)
{ const g = reg("queued", "", { sub_code: "not_sent_yet", queued_at: iso(NOW - 30 * H), changed_at: iso(NOW - 30 * H) }), q = P(g);
  ok(q.main === "stuck" && L.isGone(q) && L.tabOf(g, "c1") === "gone" && q.sub === "not_sent_long" && q.action === "resend" && /more than a day/.test(q.words) && /never sent twice/i.test(q.fix), "queued 30 hours, no word: stuck under Didn't go through (" + q.sub + ": " + q.words + ")");
  ok(P(reg("queued", "", { sub_code: "not_sent_yet", queued_at: iso(NOW - 23 * H), changed_at: iso(NOW - 23 * H) })).main === "waiting", "queued 23 hours: still waiting");
  ok(P(reg("queued", "Not posted yet: Tally is closed on the computer", { queued_at: iso(NOW - 30 * H) })).main === "waiting", "queued 30 hours for a reason it names (Tally closed): still a wait");
}
ok(P(reg("in_tally", "")) === null && P(reg("released", "x")) === null, "in Tally or released: nothing");

console.log("3. closed (migration 243): in no tab");
const gc = reg("refused", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo' does not exist!", { closed_at: iso(NOW - H), closed_as: "superseded", closed_note: "Deleted from FinCom's list by Demo Owner" });
ok(L.tabOf(gc, "c1") === "closed" && !L.isGone(P(gc)) && P(gc).closedAs === "superseded", "closed: tab 'closed', not gone");

console.log("4. the waiting line");
const devs = [{ id: "dev-a", name: "PC-SECRET · SECRET\\asha", info: { beat: { every: 30 }, bridges: { "go-a": { computer: "PC-SECRET", user: "SECRET\\asha", at: iso(NOW - 40 * H), tallyState: "closed", open: [] } } } }];
const jobs = [{ id: "j1", company: "Contour Demo Pvt Ltd", status: "waiting", n: 3, done: 0, taken_by: "go-a", device_id: "dev-a", created_at: "2026-12-16T05:00:00Z", updated_at: iso(NOW - 3 * H), items: [{ id: "x", state: "waiting" }], results: [] }];
globalThis.PcName = { label: (id) => (id === "dev-a" ? "Computer K7R" : "") };
let t = L.waitLine(reg("queued", "", { job_id: "j1", queued_at: iso(NOW - 3 * H) }), "c1", null, NOW, jobs, devs);
// (next-fix-stale-bridge-1229) since the bridge's last beat (16-Dec 14:00 UTC = 7:30 PM IST), not the queue time; no computer label
ok(/^Waiting: FinCom Bridge on the Tally computer is off since 7:30 PM on 16-Dec — it is sent once FinCom Bridge is back there with Tally and Contour Demo Pvt Ltd open\.$/.test(t) && !/K7R|by itself/.test(t), "off: " + t);
t = L.waitLine(reg("queued", "", { job_id: "jx", queued_at: "2026-12-17T08:00:00Z" }), "c1", null, NOW, jobs, devs);
ok(/^Waiting for Tally since \d+:\d\d [AP]M on 17-Dec — posts by itself when Tally and Contour Demo Pvt Ltd are open on a computer of the firm with FinCom Bridge\.$/.test(t), "no posting known: " + t);
t = L.waitLine(reg("refused", "Not posted yet: Tally is closed on the computer", { job_id: "j1", queued_at: "2026-12-16T05:00:00Z" }), "c1", null, NOW, jobs, devs);
ok(/^Not posted on 16-Dec: Tally was closed\. It stays here; Post sends it when Tally and Contour Demo Pvt Ltd are open\.$/.test(t), "refused for a wait: " + t);
ok(!/SECRET|asha|PC-/.test(t) && L.waitLine(reg("refused", "Voucher No. is missing"), "c1", null, NOW, jobs, devs) === "", "never a Windows name; no line for a problem");

console.log("4a. never taken, 15 minutes on, no bridge can take it (staging's job 904939ad): stuck, plainly, Send again");
{
  const T = Date.parse("2026-12-29T10:47:00Z"), M = 60000;
  const jl = [{ id: "jh", company: "Contour Demo Pvt Ltd", status: "waiting", n: 1, done: 0, attempts: 0, device_id: "dev-a", target_bridge: "go-a", created_at: "2026-12-29T09:55:49Z", updated_at: "2026-12-29T09:55:49Z", items: [{ id: "x", state: "waiting" }] }];
  const dl = [{ id: "dev-a", info: { beat: { every: 30 }, bridges: { "go-a": { at: "2026-12-17T18:16:00Z", open: [] } } } }, { id: "dev-b", info: { beat: { every: 30 }, bridges: { "go-bbbbbb": { at: iso(T - 20000), open: ["Contour Demo Pvt Ltd"] } } } }];
  globalThis.CloudJobs = { list: jl }; globalThis.TLight = { st: { devs: dl } };
  const g = reg("queued", "", { sub_code: "not_sent_yet", job_id: "jh", queued_at: "2026-12-29T09:55:49Z", changed_at: "2026-12-29T09:55:49Z" }), q = L.problem(g, "c1", T);
  ok(q.main === "stuck" && q.sub === "not_taken" && q.action === "resend" && L.tabOf(g, "c1") === "gone" && /cannot confirm the company open there/.test(q.words) && !/by itself|K7R/.test(q.words), "under Didn't go through with Send again: " + q.words);
  ok(L.waitLine(g, "c1", null, T, jl, dl) === "", "no grey 'posts by itself' line for it");
  const g2 = reg("queued", "", { sub_code: "not_sent_yet", job_id: "jh", queued_at: "2026-12-29T09:55:49Z" });
  ok(L.problem(g2, "c1", Date.parse("2026-12-29T10:05:00Z")).main === "waiting", "9 minutes after it was queued: still a wait");
  delete globalThis.CloudJobs; delete globalThis.TLight;
}

console.log("4b. Send again of a posting queued for over a day (BANK-03): the register first, never blind");
{
  const calls = [], sent = [];
  let regState = "queued", cancelOk = true;
  globalThis.PostReg = { by: {}, async load(cid) { this.by[cid] = { rows: [{ fincom_id: "f9", entry_id: "r9", state: regState, job_id: "j9" }] }; } };
  globalThis.TCloud = { async rpc(name, args) { calls.push([name, args]); if (cancelOk) regState = "released"; return cancelOk ? { ok: true } : { ok: false, error: "taken" }; } };
  globalThis.toast = () => {};
  const g = { fincom_id: "f9", entry_id: "r9", state: "queued", job_id: "j9" }, send = () => { sent.push("r9"); return true; };
  let o = await L.sendAgainQueued(g, "c1", send);
  ok(o.sent && calls.length === 1 && calls[0][0] === "tally_post_cancel" && calls[0][1].p_id === "j9" && sent.length === 1, "still queued: its posting taken back (tally_post_cancel), then sent once (" + JSON.stringify(o) + ")");
  calls.length = 0; sent.length = 0; regState = "in_tally";
  o = await L.sendAgainQueued(g, "c1", send);
  ok(!o.sent && !calls.length && !sent.length && /in Tally/.test(o.why), "the register now has it in Tally: nothing cancelled, nothing sent (" + o.why + ")");
  calls.length = 0; sent.length = 0; regState = "queued"; cancelOk = false;
  o = await L.sendAgainQueued(g, "c1", send);
  ok(!o.sent && calls.length === 1 && !sent.length && /taken/.test(o.why), "the Tally computer took it meanwhile (cancel refused): never sent a second time (" + o.why + ")");
  // (review of ed5bbc156) a posting holding other entries: asked first, naming them; no -> nothing cancelled
  const big = (st) => ({ async load(cid) { this.by[cid] = { rows: [{ fincom_id: "f9", entry_id: "r9", state: regState, job_id: "j9" }].concat([...Array(442)].map((_, i) => ({ fincom_id: "o" + i, entry_id: "o" + i, state: i < 40 ? "in_tally" : "queued", job_id: "j9" }))) }; }, by: {} });
  let asked = null, toasts = []; globalThis.toast = (m) => toasts.push(m);
  globalThis.askConfirm = async (o) => { asked = o; return null; };
  calls.length = 0; sent.length = 0; regState = "queued"; cancelOk = true; globalThis.PostReg = big();
  o = await L.sendAgainQueued(g, "c1", send);
  ok(!o.sent && !calls.length && !sent.length && asked && /holds 443 entries \(40 may already be in Tally\)\. Cancel it and check them\?/.test(asked.body) && /the others go back to Ready to post, except the 40 that may already be in Tally: those go to Needs review/.test(asked.body), "a posting of 443 entries: asked first, naming them (" + (asked && asked.body.slice(0, 80)) + "); declined: nothing cancelled");
  globalThis.askConfirm = async () => ({ ok: true }); calls.length = 0; regState = "queued";
  o = await L.sendAgainQueued(g, "c1", send);
  ok(o.sent && calls.length === 1 && sent.length === 1, "yes: cancelled, then this entry sent once");
  // the cancel says its bridge had started part of it (migration 174's warn): said as it is, never sent again
  calls.length = 0; sent.length = 0; toasts = []; regState = "queued";
  globalThis.TCloud = { async rpc(name, args) { calls.push([name, args]); return { ok: true, warn: "started", entries: ["a", "b", "c"] }; } };
  o = await L.sendAgainQueued(g, "c1", send);
  ok(!o.sent && !sent.length && /^Posting cancelled; 3 entries may be in Tally — check them before sending again\.$/.test(o.why) && !/finishes there/.test(toasts.join(" ")), "warn: 'Posting cancelled; 3 entries may be in Tally — check them before sending again', nothing resent (" + o.why + ")");
  delete globalThis.PostReg; delete globalThis.TCloud; delete globalThis.toast; delete globalThis.askConfirm;
}

console.log("5. the 1,000-row speed of the rule");
const many = [...Array(1000)].map((_, i) => reg(i % 3 ? "refused" : "queued", i % 2 ? "Voucher No. is missing" : "Not posted yet: Tally is closed"));
let t0 = performance.now(); many.forEach((g) => L.tabOf(g, "c1")); const first = performance.now() - t0;
t0 = performance.now(); many.forEach((g) => L.tabOf(g, "c1")); const again = performance.now() - t0;
ok(first < 200 && again < 20, "1,000 records: " + first.toFixed(1) + " ms the first time, " + again.toFixed(1) + " ms again (kept)");

console.log("6. when a held entry posts once fixed (next-held-eta): the next check in India time");
{
  const M = 60000, hj = [{ id: "j2", company: "Contour Demo Pvt Ltd", status: "done", taken_by: "go-a", device_id: "dev-a" }], on = [{ id: "dev-a", info: { beat: { every: 30 }, bridges: { "go-a": { at: iso(NOW - M) } } } }];
  const E = (g, rk, ck, d) => L.heldEta(g, P(g), rk, ck, NOW, hj, d || on);
  const rv = reg("needs_review", "No word from the FinCom Bridge on this posting for 2 hours", { job_id: "j2" }), rx = reg("needs_review", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Travel' does not exist!", { job_id: "j2" });
  const open = (t) => ({ state: "open", next_at: iso(t) });
  t = E(rv, open(NOW + 90 * M));
  ok(t === "Next check in Tally: about 3:00 PM today — if it’s fixed in Tally by then, it posts then. Or press Check Tally and send again to do it now.", "open: next recheck + 2 h for the cloud's read: " + t);
  ok(/about 3:10 PM today/.test(E(rv, open(NOW + 91 * M))), "rounded up to 10 minutes");
  ok(/about 2:30 AM tomorrow/.test(E(rv, open(NOW + 90 * M), { checked_at: iso(NOW - 10 * 3600000) })), "Tally looked 10 hours ago: not before 23 hours after that look (+2 h): tomorrow");
  ok(/about 1:30 PM today/.test(E(rv, open(NOW - 5 * 3600000))), "a recheck due already: 2 hours from now");
  ok(/about 3:00 PM on 21-Dec/.test(E(rv, open(NOW + 3 * 24 * 3600000 + 90 * M))), "a later day: by its date");
  t = E(rv, open(NOW + 90 * M), null, devs);
  ok(t === "Next check: when FinCom Bridge on the Tally computer is back online." && !/SECRET|asha|PC-|K7R/.test(t), "the bridge off: no computer name or label: " + t);
  t = E(rv, { state: "person", words: "Found 2 vouchers like it in Contour Demo Pvt Ltd (12, 14): a person picks the one it is (Mark posted). It is never sent again by itself" });
  ok(t === "Found 2 vouchers like it in Contour Demo Pvt Ltd (12, 14): a person picks the one it is (Mark posted). It is never sent again by itself.", "left to a person, words say Mark posted: no time, nothing appended: " + t);
  t = E(rv, { state: "person", words: "Its date or amount could not be read from the posting, so FinCom cannot prove it is not in Contour Demo Pvt Ltd: a person must look in Tally" });
  ok(/Tally\. Once that is done, it posts within a few minutes of Check Tally and send again\.$/.test(t) && !/\d:\d\d/.test(t), "left to a person: the person's words, then the sentence: " + t);
  const NEXT = "Next check in Tally: about 3:00 PM today — if it’s fixed in Tally by then, it posts then. Or press Check Tally and send again to do it now.";
  t = E(rx, open(NOW + 90 * M));
  ok(t === NEXT, "missing ledger (exceptions 1 in the reply, not kept): the next check, not Import Exceptions: " + t);
  const rb = reg("needs_review", "Tally's reply: created 3 of 4, exceptions 1: Ledger 'Somebody Else' does not exist!", { job_id: "j2" });
  ok(P(rb).sub === "partial_batch" && E(rb, open(NOW + 90 * M)) === NEXT, "part of a batch not made: the next check");
  const kept = "Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it there. FinCom will not send it again";
  t = E(rx, { state: "open", next_at: iso(NOW + 90 * M), words: kept });
  ok(t === "Posts when it is accepted in Tally’s Import Exceptions; FinCom sees it at the next check, about 3:00 PM today.", "kept in Import Exceptions (258's words): " + t);
  t = E(rb, { state: "person", words: kept });
  ok(t === "Posts when it is accepted in Tally’s Import Exceptions; FinCom sees it at its next read of Tally.", "kept, left to a person: no time: " + t);
  ok(E(rx, null) === "", "no recheck: no line");
  ok(E(rv, null) === "" && L.heldEta(reg("refused", "Voucher No. is missing"), P(reg("refused", "Voucher No. is missing")), open(NOW), NOW) === "", "no recheck, or not held: no line");
}

console.log(fails ? "FAILED " + fails + " of " + n : "all " + n + " passed");
process.exit(fails ? 1 : 0);
