// node run_post_reasons.mjs - every reason FinCom's posting register held on staging (18-Dec-2026), with made-up names,
// maps to its own code (never the fallback "tally_said"), with a main reason, plain words, a fix and (where one exists)
// an action; the batch-mate rule and the copy rule; the fallback keeps Tally's own words. (server/_shared/postreasons.js)
import { postReason, SUB_CODES, addPostReasons, sqlCase, MAINS } from "../server/_shared/postreasons.js";
import { readFileSync } from "node:fs";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// [the register's words (state), the code expected, the main reason expected]
const LIVE = [
  ["Tally's reply: created 0 of 1, exceptions 1", "exception_no_reason", "exception"],
  ["Tally's reply: created 0 of 9, exceptions 9", "exception_no_reason", "exception"],
  ["Tally's reply: created 0 of 10, exceptions 10", "exception_no_reason", "exception", "refused"],
  ["Tally's reply: created 1 of 2, exceptions 1", "partial_batch", "exception"],
  ["Tally's reply: created 44 of 50, exceptions 6: Ledger 'ALPHA SAMPLE SERVICES PRIVATE LIMITED' does not exist!", "missing_ledger", "exception"],
  ["Tally's reply: created 0 of 2, exceptions 2: Ledger 'SUSPENS' does not exist!", "missing_ledger", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Ledger 'PLY & DÉCOR' does not exist!", "missing_ledger", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Demo Person' does not exist!", "missing_cost_centre", "exception"],
  ["Tally's reply: created 0 of 39: Could not set 'SVCurrentCompany' to 'SAMPLE GAMES PRIVATE LIMITED'", "company_not_open", "waiting", "refused"],
  ["Tally could not be reached for over 6 hours (FinCom Bridge off, or the company not open in Tally), so this was not posted. Send it again once both are on.", "bridge_off", "waiting", "refused"],
  ["already sent from this computer on 11-12-2026 (Tally ids up to 32368, sent in a batch of 7), job 00000000-0000-0000-0000-000000000000", "duplicate_guard", "refused"],
  ["already sent from this computer on 11-12-2026 (Tally id 32352), job 00000000-0000-0000-0000-000000000000", "duplicate_guard", "refused"],
  ["The Tally computer did not finish this posting after 5 tries. Check Tally on that computer, then post again.", "not_finished", "stuck"],
  // the bridge's own words (2.5.31+), and what Tally says in its Import Exceptions
  ["Tally reported an exception. Check the ledger names and the voucher type. Tally keeps it in its Import Exceptions list (its reply does not say why): usually a voucher number missing where the voucher type is numbered by hand, or a ledger or other master not in Tally.", "exception_no_reason", "exception"],
  ["Voucher No. is missing", "voucher_no_missing", "exception"],
  ["Tally's reply: created 0 of 1, errors 1: Voucher Number 'INV/26-27/0001' already exists!", "duplicate_number", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Stock Item 'Widget 10mm' does not exist!", "missing_stock_item", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Voucher Type 'Sales North' does not exist!", "missing_voucher_type", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Godown 'Store 2' does not exist!", "missing_godown", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Unit 'Bag' does not exist!", "missing_unit", "exception"],
  ["Dated 31-Mar-2025, before SAMPLE CO's books begin (01-Apr-2026), so it was not sent. Open the company that holds this period in Tally.", "before_books", "refused"],
  ["01-11-2026: the entry does not add up (Dr 100.00, Cr 90.00) — set its split or TDS again", "unbalanced", "refused"],
  ["Tally ignored it (it may already exist).", "ignored", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Pay Head 'Basic Made Up' does not exist!", "missing_pay_head", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Employee 'Demo Person' does not exist!", "missing_employee", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Cost Category 'Made Up Cat' does not exist!", "missing_cost_category", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Group 'Made Up Group' does not exist!", "missing_group", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Voucher date is out of the financial period", "date_out_of_period", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Voucher Type 'Sales X' is inactive", "voucher_type_inactive", "exception"],
  ["Tally's reply: created 0 of 1, exceptions 1: Party GSTIN is not valid", "gst_details", "exception"],
  ["Posting to Tally is switched off in tds-bridge.config.json (AllowImport).", "posting_off", "waiting"],
  ["The entry's month is locked in FinCom (closed period)", "closed_period", "refused"],
  ["Not sent into SAMPLE CO: choose the Tally company this client may post to", "company_not_linked", "refused"],
  // FinCom's own check before sending (next-no-exceptions)
  ["Not sent: Tally has more than one ledger matching “KAPPA PRIVATE LIMITED” (Kappa Pvt Ltd, K.A.P.P.A. Private Limited). Choose the right one in FinCom, then send again.", "ambiguous_ledger", "refused"],
  ["Not sent: Tally already has an entry numbered INV/2026-27/0439 (Sales UP, Sample Directorate, 01-11-2026); FinCom held this one so it isn't set aside \u2014 renumber, or press Send anyway.", "number_taken", "refused"],
  ["Not sent: “SUSPENS” is a suspense ledger, and Tally has no ledger under Suspense A/c. Create one in Tally (or choose the ledger in FinCom), then send again.", "suspense_unclear", "refused"],
  ["Not sent: Tally has 2 ledgers under Suspense A/c (Suspense, Odd Head), so FinCom did not choose for “Suspence”. Choose one in FinCom, then send again.", "suspense_unclear", "refused"],
  ["Not sent: Tally doesn't have ledger “Zeta Made Up”, and it was not created (the question was cancelled). Choose the ledger in FinCom, or create it, then send again.", "ledger_not_created", "refused"],
  ["01-11-2026: Dr 100.00 and Cr 90.00 differ", "unbalanced", "refused"],
  ["Tally's reply: created 0 of 1, errors 1: Difference in amount 10.00", "unbalanced", "refused"],
  ["Tally reported an exception. Tally keeps it in its Import Exceptions list (its reply does not say why).", "exception_no_reason", "exception"],
];
for (const [w, code, main, state] of LIVE) {
  const r = postReason(state ? { tally_words: w, state } : w);
  ok(r.sub === code && r.main === main && r.words && r.fix && r.sub !== "tally_said", code + " (" + main + "): " + w.slice(0, 70) + (r.sub !== code ? "  -> got " + r.sub : ""));
}
// the register's sub_code (migration-240): its CASE is exactly this file's table (sqlCase), and every live reason gives
// the same code through the SQL's patterns as through postReason (the patterns read here as PostgreSQL reads them)
const SQL = readFileSync(new URL("../server/tally-cloud/migration-240-post-sub-code.sql", import.meta.url), "utf8");
ok(SQL.includes("  select " + sqlCase() + "\n$$;"), "migration-240's CASE is sqlCase() exactly");
const sqlRules = Array.from(sqlCase().matchAll(/when p_words ~\* '((?:[^']|'')*)' then '([a-z_]+)'/g)).map((m) => [new RegExp(m[1].replace(/''/g, "'").replace(/\\y/g, "\\b"), "i"), m[2]]);
const sqlSub = (w) => (!String(w).trim() ? "no_answer" : (sqlRules.find(([re]) => re.test(w)) || [null, "tally_said"])[1]);
for (const [w, code] of LIVE) ok(sqlSub(w) === code, "SQL gives " + code + " too: " + w.slice(0, 60) + (sqlSub(w) !== code ? "  -> got " + sqlSub(w) : ""));
ok(LIVE.every(([, , main]) => MAINS.includes(main)) && !SUB_CODES().includes("waiting_computer") && SUB_CODES().includes("no_answer"), "mains are refused / exception / stuck / waiting (waiting is no tab); no waiting_computer; no_answer listed");
// a result of the bridge (message + lineError) is read the same
const res = postReason({ ok: false, message: "Tally's reply: created 0 of 1, exceptions 1", lineError: ["Ledger 'Made Up Traders' does not exist!"] });
ok(res.sub === "missing_ledger" && res.action === "create_ledger" && res.name === "Made Up Traders", "a bridge result's lineError names the missing ledger: " + res.sub);
// the copy rule: Tally said missing, FinCom's copy has it (with entries) -> another copy of the company took the posting
const cp = postReason("Tally's reply: created 0 of 1, exceptions 1: Ledger 'Sample Poly Works' does not exist!", { inCopy: (n) => n === "Sample Poly Works" });
ok(cp.sub === "ledger_in_other_copy" && cp.action === "open_company", "a ledger FinCom's copy has: another copy of the company: " + cp.sub);
// the batch-mate rule: the entry does not use the ledger Tally named
const bm = postReason("Tally's reply: created 9 of 10, exceptions 1: Ledger 'Sample Person' does not exist!", { names: ["Bank OD 1", "Suspense"] });
ok(bm.sub === "partial_batch" && bm.action === "retake", "an entry sent beside the one naming the ledger: partial_batch (" + bm.sub + ")");
const bm2 = postReason("Tally's reply: created 9 of 10, exceptions 1: Ledger 'Sample Person' does not exist!", { names: ["Bank OD 1", "sample  person"] });
ok(bm2.sub === "missing_ledger", "the entry that names it: missing_ledger (" + bm2.sub + ")");
// voucher number already used, told by FinCom's copy
ok(postReason("Tally's reply: created 0 of 1, exceptions 1", { dupNumber: "INV/26-27/0439" }).sub === "duplicate_number", "a number Tally has on another entry: duplicate_number");
// the fallback keeps Tally's words and still gives a fix
const fb = postReason("Tally's reply: created 0 of 1, errors 1: Something new from Tally");
ok(fb.sub === "tally_said" && /Something new from Tally/.test(fb.words) && fb.fix && fb.action, "fallback keeps Tally's words: " + fb.words);
ok(postReason("").main === "stuck" && postReason("").sub === "no_answer" && sqlSub("") === "no_answer", "no words at all: no_answer (stuck), the same in SQL");
const qd = postReason({ tally_words: "", state: "queued" });
ok(qd.sub === "not_sent_yet" && qd.main === "waiting" && sqlCase().includes("case when p_state = 'queued' then 'not_sent_yet' else 'no_answer' end"), "queued with no words: not_sent_yet, waiting (stays in Ready to post), the same in SQL");
// extendable: a rule added later goes ahead of the fallbacks
addPostReasons([{ sub: "test_added", main: "stuck", re: /made-up stuck reason/i, words: "w", fix: "f", action: "retake" }]);
ok(postReason("A made-up stuck reason").sub === "test_added", "addPostReasons extends the table");
const codes = SUB_CODES();
ok(codes.length >= 25 && codes.includes("tally_said") && codes.includes("ledger_in_other_copy"), "the code list (" + codes.length + "): " + codes.join(", "));
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
