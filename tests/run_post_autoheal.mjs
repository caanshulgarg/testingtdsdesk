// node tests/run_post_autoheal.mjs - next-post-autoheal (the owner: "I dont want this type of error at all"; 05-Dec-2026 a
// reply "created 9 of 10, exceptions 1: Ledger 'X' does not exist!" sat on all ten rows for two weeks). Made-up data only.
//   1. a batch of 10, one excepted, the bridge's read back ran: 9 In Tally with their ids as the bridge said, the 1 carries
//      the true reason in its own words (missing_ledger), in tally-ingest's code (postSub) and in the register's SQL CASE;
//   2. the same reply from an older bridge (no read back): no row carries Tally's master words; each is partial_batch, the
//      line kept aside (batchLineError), FinCom looks for it by its tag; never "another copy";
//   3. tally-ingest runs it on every posting's results before the codes are written.
import { readFileSync } from "node:fs";
import { attributeBatch } from "../server/_shared/batchattr.js";
import { postReason, postSub, sqlCase } from "../server/_shared/postreasons.js";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const sqlRules = Array.from(sqlCase().matchAll(/when p_words ~\* '((?:[^']|'')*)' then '([a-z_]+)'/g)).map((m) => [new RegExp(m[1].replace(/''/g, "'").replace(/\\y/g, "\\b"), "i"), m[2]]);
const sqlSub = (w) => (!String(w).trim() ? "no_answer" : (sqlRules.find(([re]) => re.test(w)) || [null, "tally_said"])[1]);
const LE = "Ledger 'Made Up Person' does not exist!";
const base = { kind: "voucher", sentAt: "2026-12-05T17:36:27+05:30", batchN: 10, batchEnd: "45575", lastVchId: "45575", created: 9, altered: 0, exceptions: 1, errors: 0, ignored: 0 };
const reply = "Tally's reply: created 9 of 10, exceptions 1: " + LE;

console.log("== 1. the bridge read the part back: 9 In Tally with their ids, 1 with the true reason");
let rs = Array.from({ length: 10 }, (_, i) => Object.assign({ id: "mu-" + i }, base, i === 4
  ? { ok: false, parked: true, needsReview: true, accepted: true, readBack: true, readBackNotFound: true, lineError: [LE], message: reply + " Tally holds it in its Import Exceptions list (Referenced master is missing), so it is not in the books; it stays on this computer's record and is not sent again by itself." }
  : { ok: true, verified: true, accepted: true, readBack: true, guid: "made-up-guid-" + i, masterId: String(45566 + i), vchNumber: String(900 + i), message: "" }));
attributeBatch(rs);
const made = rs.filter((r) => r.ok === true), bad = rs.filter((r) => r.ok !== true);
ok(made.length === 9 && made.every((r) => r.masterId && r.guid && !r.message), "9 In Tally, each with Tally's id (" + made.map((r) => r.masterId).join(",") + ")");
ok(bad.length === 1 && bad[0].id === "mu-4" && /^Tally's reply for this entry: Ledger 'Made Up Person' does not exist!/.test(bad[0].message) && !/created 9 of 10/.test(bad[0].message), "the 1 not made: its own words (" + bad[0].message.slice(0, 90) + ")");
ok(postSub(bad[0]) === "missing_ledger" && sqlSub(bad[0].message) === "missing_ledger" && postReason(bad[0], { entry: true }).sub === "missing_ledger", "its reason: missing_ledger in JS, in the register's SQL and on the page");

console.log("== 2. an older bridge copied the reply onto all 10 (no read back)");
rs = Array.from({ length: 10 }, (_, i) => Object.assign({ id: "mo-" + i }, base, { ok: false, needsReview: true, accepted: true, outcomeUnknown: true, lineError: [LE], message: reply, reason: reply }));
ok(attributeBatch(rs) === 10, "all 10 rewritten");
ok(rs.every((r) => !/does not exist/i.test(r.message) && !r.lineError && Array.isArray(r.batchLineError) && r.batchUnsure), "no row carries Tally's master words as its own (kept aside as batchLineError)");
ok(rs.every((r) => postSub(r) === "partial_batch" && sqlSub(r.message) === "partial_batch"), "each is partial_batch, in JS and in the register's SQL");
ok(rs.every((r) => { const p = postReason(r, { entry: true, inCopy: () => true }); return p.sub === "partial_batch" && p.action === "retake" && !/another copy/i.test(p.words + p.fix); }), "never 'another copy' (FinCom's list having the ledger is no proof of a second data folder)");
ok(rs.every((r) => /looks for this entry in Tally's books by its FinCom tag/.test(r.message)), "the words say what FinCom does by itself");
// the reason field (the bridge's own copy of the words) must not carry the batch's master words either
ok(rs.every((r) => postSub({ message: r.message, reason: r.reason }) === "partial_batch"), "the message is read first: the old reason field never wins");

console.log("== 3. one entry alone in its request, or a batch Tally made whole: left exactly as the bridge said");
rs = [Object.assign({ id: "solo" }, base, { batchN: 1, created: 0, ok: false, lineError: [LE], message: "Tally's reply: created 0 of 1, exceptions 1: " + LE })];
ok(attributeBatch(rs) === 0 && rs[0].lineError && postSub(rs[0]) === "missing_ledger", "alone: its own reply, missing_ledger");
rs = [Object.assign({ id: "e1" }, base, { batchN: 2, created: 0, exceptions: 2, ok: false, lineError: [LE], message: "Tally's reply: created 0 of 2, exceptions 2: " + LE }),
  Object.assign({ id: "e2" }, base, { batchN: 2, created: 0, exceptions: 2, ok: false, lineError: [LE], message: "Tally's reply: created 0 of 2, exceptions 2: " + LE })];
ok(attributeBatch(rs) === 0 && rs.every((r) => postSub(r) === "missing_ledger"), "Tally made none and excepted both: each its own reason");

console.log("== 3b. Tally KEPT it in Import Exceptions (bridge 2.5.38's words): never 'create' or 'send again'");
rs = Array.from({ length: 3 }, (_, i) => Object.assign({ id: "mk-" + i }, base, { batchN: 3, created: 2 }, i === 1
  ? { ok: false, parked: true, readBack: true, readBackNotFound: true, lineError: [LE], message: "Tally's reply: created 2 of 3, exceptions 1: " + LE + " Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it there. FinCom will not send it again." }
  : { ok: true, readBack: true, masterId: "9" + i }));
attributeBatch(rs);
const kp = postReason(rs[1], { entry: true });
ok(kp.sub === "missing_ledger" && kp.action === "" && /accept it there/.test(kp.fix) && /will not send it again/.test(kp.fix) && sqlSub(rs[1].message) === "missing_ledger", "kept: accept it in Tally, no button that sends or creates (" + kp.action + ": " + kp.fix + ")");
console.log("== 4. tally-ingest");
const ing = readFileSync(new URL("../server/tally-cloud/index.ts", import.meta.url), "utf8");
ok(/attributeBatch\(results\)[\s\S]{0,400}x\.sub = postSub\(x\)/.test(ing), "attributeBatch runs on every posting's results before the codes are written");
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
