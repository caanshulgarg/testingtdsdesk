// node tests/post_stuck_test.mjs - next-stuck-queue: what a posting still waiting in FinCom's cloud says
// (app/src/lib/postStuck.js). Made-up companies, computers and entries; the shapes are staging's of 18-Dec-2026:
//   A. a posting taken, 3 of 7 sent, then its computer's Tally closed and later the computer off: "off", which computer
//      (its label), since its last beat, what to do; the entries left counted from its items; the card asks after 12 hours;
//   B. an owner's re-send list on a computer that is on, the company not open: "notopen", counted from the re-send list;
//   C. taken and silent for 20 minutes: "silent" (FinCom puts it back by itself; nothing twice), never a card;
//   D. never taken: no card here (never held for its age, migration 302);
//   E. "Send again when Tally is back" said after the wait began: no card, the calm line; said before it: asked again;
//   F. no Windows name or login in any line; settled, stopped or dismissed postings say nothing.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const L = await import(path.join(SRC, "app/src/lib/postStuck.js"));
let fails = 0, n = 0; const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-18T06:00:00Z"), iso = (t) => new Date(t).toISOString(), H = 3600000;
const label = (id) => ({ "dev-a": "Computer K7R", "dev-b": "Computer M2Q" })[id] || "";
const dev = (id, bridge, b) => ({ id, name: "PC-DEMO · DEMO\\asha", info: { beat: { every: 30 }, bridges: { [bridge]: Object.assign({ computer: "PC-DEMO", user: "DEMO\\asha", every: 30 }, b) } } });
const items = (sent, waiting) => [...Array(sent)].map((_, i) => ({ id: "stmdemo-" + i, state: "posted" })).concat([...Array(waiting)].map((_, i) => ({ id: "stmdemo-" + (sent + i), state: "waiting" })));

console.log("A. taken, part sent, its computer off");
const jobA = { id: "ja", company: "Demo Infra Pvt Ltd", status: "waiting", n: 7, done: 3, device_id: "dev-a", taken_by: "go-aaa111", target_bridge: "go-aaa111",
  created_at: "2026-11-23T07:56:00Z", taken_at: "2026-11-23T10:18:21Z", first_taken_at: "2026-11-23T07:56:17Z", attempts: 1, updated_at: "2026-12-16T07:33:40Z",
  items: items(3, 4), results: [0, 1, 2].map((i) => ({ id: "stmdemo-" + i, ok: true, state: "posted", sentAt: "2026-11-23T15:4" + i + ":00+05:30" })) };
const offDevs = [dev("dev-a", "go-aaa111", { at: "2026-12-16T08:03:04Z", tallyState: "closed", open: [] })];
let x = L.stuckOf(jobA, offDevs, NOW, label);
ok(x && x.why === "off", "off: " + (x && x.why));
ok(x.entries === 4, "4 entries left (items still waiting): " + x.entries);
ok(L.whenWords(x.since) === "23-Nov 15:42", "waiting since the last entry sent, not the row's later touch: " + L.whenWords(x.since));
ok(/^The Tally computer has been off since 16-Dec 13:33\. 4 entries are safe in FinCom's queue and go to Tally by themselves when it is back; nothing is sent twice\. To finish now: turn on the Tally computer, start FinCom Bridge there, open Tally and Demo Infra Pvt Ltd\.$/.test(x.line) && !/Computer K7R/.test(x.line), "no computer label (the owner: no computer names on pages), since when, what to do: " + x.line);
ok(x.ask === true, "the card asks (once taken, over 12 hours)");
ok(/^4 entries for Demo Infra Pvt Ltd waiting since 23-Nov 15:42 \(25 days\)\.$/.test(x.head), "head: " + x.head);
// off for less than 2 hours: no "has been off since" yet
x = L.stuckOf(jobA, [dev("dev-a", "go-aaa111", { at: iso(NOW - 30 * 60000), tallyState: "closed" })], NOW, label);
ok(x.why === "off" && /is not answering \(last heard/.test(x.line), "off for 30 minutes: not answering: " + x.line);

console.log("B. a re-send list, computer on, company not open");
const jobB = { id: "jb", company: "Demo Traders", status: "waiting", n: 5, done: 5, device_id: "dev-b", taken_by: "go-bbb222", target_bridge: "go-bbb222", taken_at: null,
  created_at: "2026-11-23T10:32:45Z", first_taken_at: "2026-11-23T10:32:46Z", attempts: 1, updated_at: "2026-11-30T11:02:55Z", resend_only: ["stmdemo-3", "stmdemo-4"],
  items: items(3, 0).concat([{ id: "stmdemo-3", state: "notfound", byOwnerAt: "2026-11-30T11:02:55Z" }, { id: "stmdemo-4", state: "notfound", byOwnerAt: "2026-11-30T11:02:50Z" }]), results: [] };
const onDevs = [dev("dev-b", "go-bbb222", { at: iso(NOW - 20000), tallyState: "open", open: ["Other Co"] })];
x = L.stuckOf(jobB, onDevs, NOW, label);
ok(x.why === "notopen" && x.entries === 2, "notopen, 2 entries (the re-send list): " + x.why + " " + x.entries);
ok(L.whenWords(x.since) === "30-Nov 16:32", "since the owner's release: " + L.whenWords(x.since));
ok(/^Demo Traders is not open in Tally on the Tally computer\. 2 entries are safe/.test(x.line), x.line);
x = L.stuckOf(jobB, [dev("dev-b", "go-bbb222", { at: iso(NOW - 20000), tallyState: "closed" })], NOW, label);
ok(x.why === "closed" && /^Tally is closed on the Tally computer/.test(x.line), "closed: " + x.line);
x = L.stuckOf(jobB, [dev("dev-b", "go-bbb222", { at: iso(NOW - 20000), tallyState: "open", open: [" demo  traders "] })], NOW, label);
ok(x.why === "queued" && x.ask, "company open (any case and spaces): no blame, still asked after 12 hours: " + x.why);

console.log("C. taken and silent");
const jobC = Object.assign({}, jobA, { status: "taken", updated_at: iso(NOW - 20 * 60000), taken_at: iso(NOW - 25 * 60000) });
x = L.stuckOf(jobC, offDevs, NOW, label);
ok(x.why === "silent" && !x.ask && /puts this posting back by itself/.test(x.line) && /nothing is sent twice/.test(x.line), "silent: " + x.line);
x = L.stuckOf(Object.assign({}, jobC, { updated_at: iso(NOW - 60000) }), offDevs, NOW, label);
ok(x.why === "sending" && !x.ask, "being sent: no alarm");

console.log("D. never taken");
const jobD = { id: "jd", company: "Demo Infra Pvt Ltd", status: "waiting", n: 2, done: 0, created_at: iso(NOW - 20 * H), updated_at: iso(NOW - 20 * H), items: items(0, 2) };
x = L.stuckOf(jobD, offDevs, NOW, label);
ok(x && !x.ask && x.entries === 2 && /^2 entries are safe in FinCom's queue and go to Tally by themselves once FinCom Bridge on the Tally computer has Demo Infra Pvt Ltd open in Tally\.$/.test(x.line), "never taken: said, not asked (228 asks): " + x.line);

console.log("E. Send again when Tally is back");
x = L.stuckOf(Object.assign({}, jobA, { confirmed_at: iso(NOW - H) }), offDevs, NOW, label);
ok(!x.ask && x.confirmed && /^You said to send these when Tally is back \(18-Dec 10:30\)\. The Tally computer has been off/.test(L.confirmedLine(x)), "confirmed: calm line: " + L.confirmedLine(x));
x = L.stuckOf(Object.assign({}, jobA, { confirmed_at: "2026-11-20T00:00:00Z" }), offDevs, NOW, label);
ok(x.ask, "confirmed before the wait began: asked again");
x = L.stuckOf(Object.assign({}, jobA, { confirmed_at: iso(NOW - 4 * 24 * H) }), offDevs, NOW, label);
ok(x.ask, "confirmed 4 days ago: asked again (nothing dropped meanwhile)");

console.log("F. names and settled postings");
const all = [jobA, jobB, jobC, jobD].map((j) => L.stuckOf(j, offDevs.concat(onDevs), NOW, label)).filter(Boolean);
ok(all.every((y) => !/asha|PC-DEMO|DEMO\\/.test(y.line + y.head)), "no Windows name or login in any line");
for (const s of [{ status: "done" }, { status: "failed" }, { status: "cancelled" }, { stop_reason: "x" }, { dismissed_at: iso(NOW) }]) ok(L.stuckOf(Object.assign({}, jobA, s), offDevs, NOW, label) === null, "says nothing: " + JSON.stringify(s));
ok(L.ageWords(90 * 60000) === "90 minutes" && L.ageWords(5 * H) === "5 hours" && L.ageWords(25 * 24 * H) === "25 days", "age words");

console.log("G. stable codes");
ok(L.stuckCode(L.stuckOf(jobA, offDevs, NOW, label)).code === "bridge_offline" && L.stuckCode(L.stuckOf(jobA, offDevs, NOW, label)).actions.join() === "open_bridge_help,resend_when_back,take_back", "A: bridge_offline + the card's two");
ok(L.stuckCode(L.stuckOf(jobB, onDevs, NOW, label)).code === "company_not_open", "B: company_not_open");
ok(L.stuckCode(L.stuckOf(jobC, offDevs, NOW, label)).code === "claimed_no_answer" && L.stuckCode(L.stuckOf(jobC, offDevs, NOW, label)).actions.join() === "retake", "C: claimed_no_answer, retake only");
ok(L.stuckCode(L.stuckOf(jobD, offDevs, NOW, label)).code === "never_claimed", "D: never_claimed");
ok(L.stuckCode(L.stuckOf(jobB, [dev("dev-b", "go-bbb222", { at: iso(NOW - 20000), tallyState: "open", open: ["Demo Traders"] })], NOW, label)).code === "never_claimed", "once taken, nothing known: never_claimed (any computer of the firm posts it; no waiting_for_own_computer)");
ok(L.stuckCode(L.stuckOf(jobA, offDevs, NOW, label)).main === "waiting" && L.stuckCode(L.stuckOf(jobC, offDevs, NOW, label)).main === "stuck", "bridge off: waiting (Ready to post); silent: stuck (the tab)");
console.log("H. never taken, 15 minutes on (next-fix-stale-bridge-1229: staging's job 904939ad)");
{
  // queued 15:25 for a bridge silent since 17-Dec; another login's bridge heard now with the company open cannot take it
  const T = Date.parse("2026-12-29T10:47:00Z"), jobH = { id: "jh", company: "Demo Insurance Pvt Ltd", status: "waiting", n: 100, done: 0, attempts: 0, device_id: "dev-a", target_bridge: "go-aaa111",
    created_at: "2026-12-29T09:55:49Z", updated_at: "2026-12-29T09:55:49Z", items: items(0, 100) };
  const dead = dev("dev-a", "go-aaa111", { at: "2026-12-17T18:16:00Z", tallyState: "open", open: [] }), liveB = dev("dev-b", "go-bbb222", { at: new Date(T - 20000).toISOString(), tallyState: "open", open: ["Demo Insurance Pvt Ltd"] });
  x = L.stuckOf(jobH, [dead, liveB], T, label);
  ok(x.why === "cannot_take" && x.heard === Date.parse("2026-12-17T18:16:00Z") && /^FinCom Bridge has Demo Insurance Pvt Ltd open on the Tally computer but has not taken these 100 entries in 51 minutes: FinCom cannot confirm/.test(x.line)
     && /press Send again\.$/.test(x.line) && !/by itself|Computer K7R|Computer M2Q|PC-DEMO|asha/.test(x.line), "a live bridge with the company open, not taken in 51 minutes: said plainly, Send again, never 'by itself': " + x.line);
  ok(L.stuckCode(x).main === "stuck" && L.stuckCode(x).actions.includes("resend"), "stuck (Didn't go through), with Send again");
  x = L.stuckOf(Object.assign({}, jobH, { created_at: new Date(T - 10 * 60000).toISOString() }), [dead, liveB], T, label);
  ok(x.why === "off", "10 minutes old: not yet (" + x.why + ")");
  x = L.stuckOf(jobH, [dead], T, label);
  ok(x.why === "gone" && /^FinCom Bridge on the Tally computer has been off since 17-Dec 23:46 and no other FinCom Bridge of the firm that can take it has Demo Insurance Pvt Ltd open, so nothing is sending these 100 entries\. It goes when a FinCom Bridge of the firm has Tally and Demo Insurance Pvt Ltd open; if it is still not taken then, press Send again\.$/.test(x.line) && !/by itself/.test(x.line), "its bridge silent 12 days, no other: gone, never 'posts by itself': " + x.line);
  // (review HOLD 1) its own bridge live with the company open: it waits its turn behind another posting, never "cannot take"
  const ownLive = dev("dev-a", "go-aaa111", { at: new Date(T - 30000).toISOString(), tallyState: "open", open: ["Demo Insurance Pvt Ltd"] });
  x = L.stuckOf(jobH, [ownLive], T, label);
  ok(x.why !== "cannot_take" && L.stuckCode(x).main === "waiting", "its own bridge live with the company open, queued 51 minutes: a wait (" + x.why + ")");
  const sending = { id: "js", company: "demo insurance pvt ltd", status: "running", updated_at: new Date(T - 60000).toISOString() };
  x = L.stuckOf(jobH, [dead, liveB], T, label, [jobH, sending]);
  ok(x.why !== "cannot_take", "another posting of the company being sent now: its turn comes (" + x.why + ")");
  const legacy = { id: "dev-c", info: { beat: { every: 30 }, bridges: { v1: { at: new Date(T - 20000).toISOString(), open: ["Demo Insurance Pvt Ltd"] } } } };
  x = L.stuckOf(jobH, [dead, legacy], T, label);
  ok(x.why === "gone", "only a 1.x bridge (no go- id, never takes another's posting) has it open: not 'cannot take' (" + x.why + ")");
  x = L.stuckOf(jobH, [dev("dev-a", "go-aaa111", { at: new Date(T - 3 * H).toISOString(), tallyState: "closed", open: [] })], T, label);
  ok(x.why === "off", "its bridge off 3 hours (an evening): still a wait (" + x.why + ")");
  x = L.stuckOf(Object.assign({}, jobH, { attempts: 1, first_taken_at: "2026-12-29T09:56:00Z" }), [dead, liveB], T, label);
  ok(x.why !== "cannot_take" && x.why !== "gone", "once taken: 174's rules, not this (" + x.why + ")");
}
console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
