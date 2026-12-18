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
ok(P(reg("queued", "")).main === "waiting", "queued, not sent yet: waiting");
ok(P(reg("in_tally", "")) === null && P(reg("released", "x")) === null, "in Tally or released: nothing");

console.log("3. closed (migration 243): in no tab");
const gc = reg("refused", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo' does not exist!", { closed_at: iso(NOW - H), closed_as: "superseded", closed_note: "Deleted from FinCom's list by Demo Owner" });
ok(L.tabOf(gc, "c1") === "closed" && !L.isGone(P(gc)) && P(gc).closedAs === "superseded", "closed: tab 'closed', not gone");

console.log("4. the waiting line");
const devs = [{ id: "dev-a", name: "PC-SECRET · SECRET\\asha", info: { beat: { every: 30 }, bridges: { "go-a": { computer: "PC-SECRET", user: "SECRET\\asha", at: iso(NOW - 40 * H), tallyState: "closed", open: [] } } } }];
const jobs = [{ id: "j1", company: "Contour Demo Pvt Ltd", status: "waiting", n: 3, done: 0, taken_by: "go-a", device_id: "dev-a", created_at: "2026-12-16T05:00:00Z", updated_at: iso(NOW - 3 * H), items: [{ id: "x", state: "waiting" }], results: [] }];
globalThis.PcName = { label: (id) => (id === "dev-a" ? "Computer K7R" : "") };
let t = L.waitLine(reg("queued", "", { job_id: "j1" }), "c1", null, NOW, jobs, devs);
ok(/^Waiting: Computer K7R is off since 16-Dec — posts by itself when it is back with Tally and Contour Demo Pvt Ltd open\.$/.test(t), "off: " + t);
t = L.waitLine(reg("queued", "", { job_id: "jx" }), "c1", null, NOW, jobs, devs);
ok(/^Waiting for Tally since 16-Dec — posts by itself when Tally and Contour Demo Pvt Ltd are open on a computer of the firm with FinCom Bridge\.$/.test(t), "no posting known: " + t);
t = L.waitLine(reg("refused", "Not posted yet: Tally is closed on the computer", { job_id: "j1", queued_at: "2026-12-16T05:00:00Z" }), "c1", null, NOW, jobs, devs);
ok(/^Not posted on 16-Dec: Tally was closed on Computer K7R\. It stays here; Post sends it when Tally and Contour Demo Pvt Ltd are open\.$/.test(t), "refused for a wait: " + t);
ok(!/SECRET|asha|PC-/.test(t) && L.waitLine(reg("refused", "Voucher No. is missing"), "c1", null, NOW, jobs, devs) === "", "never a Windows name; no line for a problem");

console.log("5. the 1,000-row speed of the rule");
const many = [...Array(1000)].map((_, i) => reg(i % 3 ? "refused" : "queued", i % 2 ? "Voucher No. is missing" : "Not posted yet: Tally is closed"));
let t0 = performance.now(); many.forEach((g) => L.tabOf(g, "c1")); const first = performance.now() - t0;
t0 = performance.now(); many.forEach((g) => L.tabOf(g, "c1")); const again = performance.now() - t0;
ok(first < 200 && again < 20, "1,000 records: " + first.toFixed(1) + " ms the first time, " + again.toFixed(1) + " ms again (kept)");

console.log(fails ? "FAILED " + fails + " of " + n : "all " + n + " passed");
process.exit(fails ? 1 : 0);
