// Why an entry did not go into Tally, in one shape for every area (Bank, Sales, Purchase, Journal, Payroll, Credit card)
// (next-no-exceptions, 18-Dec-2026; the owner: "there should be a main reason like refused, held for exception or stuck..
// and there should be sub reason behind that also.. and how to mitigate"; "if bridge switched off or tally not opened
// then it should be in ready to post only"). Used by the app (app/src/lib/postReasons.js), by tally-ingest when it
// stores a posting's results (server/tally-cloud/index.ts: each result's `sub`) and by the register's sub_code
// (migration-240: its CASE is this file's table, written by sqlCase() and checked equal by tests/run_post_reasons.mjs and
// tests/run_post_sub_sql.py). Plain JavaScript, no imports.
//
// postReason(x, ctx) -> {main, sub, words, fix, action, raw}
//   main:   "refused"   FinCom held it before sending, or Tally made nothing of it: nothing is in Tally (a tab)
//           "exception" Tally set it aside in its Import Exceptions (or made part of a batch and FinCom cannot yet tell) (a tab)
//           "stuck"     sent, and the posting computer has not finished it (a tab)
//           "waiting"   the bridge off, Tally or the company not open: NOT a tab; the entry stays in Ready to post with a note
//   sub:    a stable code (SUB_CODES()); "tally_said" is the fallback that keeps Tally's own words
//   words:  the sub-reason in plain words; fix: what FinCom does or did by itself, then what the person does
//   action: one click for the person, when there is one: create_ledger | create_employee | open_company | resend |
//           retake | accept_in_tally | edit_entry | install_bridge | send_anyway
// ctx.entry (next-post-autoheal): read for one entry (the app's entryReason), so a batch's words are not pinned on it.
// x: a result of the bridge or the cloud ({message, reason, lineError, state, exceptions, created, ...}), a register row
// ({tally_words, state}) or the text alone. ctx (optional): {inCopy(name), names: the entry's ledgers, deletedInTally,
// numberMethod, dupNumber}: they refine the words (and ledger_in_other_copy / partial_batch / duplicate_number), never
// the table the SQL shares.
//
// To add a reason (the stuck-waiting work adds its own): addPostReasons([{sub, main, src, words, fix, action}]) puts the
// rules ahead of the last fallbacks; src is the pattern (case-insensitive), written so it reads the same in JavaScript
// and in PostgreSQL (\b only for a word edge; it is written \y in SQL). Then write migration CASE again (sqlCase()).

const S = (v) => (v == null ? "" : String(v));
const unent = (s) => S(s).replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const q = (n) => "“" + n + "”";
const fold = (n) => S(n).normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const t2 = (x) => reasonText(x);

// the text of x that says why (Tally's line errors first: the reply's summary carries only the first few)
export function reasonText(x) {
  if (x == null) return "";
  if (typeof x !== "object") return unent(x).trim();
  const le = Array.isArray(x.lineError) ? x.lineError.filter(Boolean).join(" | ") : S(x.lineError);
  const parts = [x.tally_words, x.reason, x.message, x.words, x.stop_reason].map(S).filter(Boolean);
  let t = parts.find((p) => !/^\s*$/.test(p)) || "";
  if (le && !t.includes(le.split(" | ")[0])) t = (t ? t + ": " : "") + le;
  return unent(t).trim();
}

const MASTER_KINDS = [["missing_ledger", "Ledger", "ledger"], ["missing_cost_centre", "Cost Centre", "cost\\s*cent(?:re|er)"], ["missing_cost_category", "Cost Category", "cost category"],
  ["missing_stock_item", "Stock Item", "stock item"], ["missing_godown", "Godown", "godown"], ["missing_voucher_type", "Voucher Type", "voucher type"], ["missing_unit", "Unit", "\\bunit"],
  ["missing_employee", "Employee", "employee"], ["missing_pay_head", "Pay Head", "pay head"], ["missing_group", "Group", "\\bgroup"]];
const NAME_RE = "\\s*['\"‘“]([^\\r\\n]+?)['\"’”]\\s*does\\s*not\\s*exist";
// a master Tally named (next-post-autoheal: every word proven by Tally's reply or by FinCom's own data, never guessed):
//   the entry does not name it (its ledgers known) and Tally made part of the batch: a batch-mate of the one that does;
//   read for one entry (ctx.entry, the app) whose ledgers are not known, Tally having made part of the batch: which entry
//   named it is not known (partial_batch; the register's code from the words alone stays the master's);
//   another copy of the company ONLY when FinCom saw a second data folder (ctx.place === "copy", migration 248's
//   tally_post_place); FinCom's own list has it: said as that, and the bridge (2.5.38) re-reads Tally's exact name
function masterPick(kind) {
  return (m, x, c) => {
    const name = m[m.length - 1].trim(), sub = kind[0], label = kind[1];
    const part = reasonText(x).match(/created\s+(\d+)\s+of\s+(\d+)/i), many = part && Number(part[2]) > 1, made = part && Number(part[1]) > 0;
    const known = c && Array.isArray(c.names) && c.names.length;
    // (the review, B2) the FinCom Bridge 2.5.38 said Tally KEPT this entry in its Import Exceptions: never sent again by FinCom
    if (/Tally kept this entry in Import Exceptions/.test(reasonText(x))) return { sub, main: "exception", name,
      words: "Tally does not have " + label.toLowerCase() + " " + q(name) + " by that name, so it kept this entry in its Import Exceptions.",
      fix: "Open Import Exceptions in Tally, check the " + label.toLowerCase() + ", then accept it there. FinCom will not send it again (it is marked In Tally once FinCom finds it there).", action: "" };
    if (known && !c.names.some((n) => fold(n) === fold(name)) && made) return { sub: "partial_batch", main: "exception",
      words: "Tally made " + part[1] + " of the " + part[2] + " entries sent together; it set aside the ones naming " + label.toLowerCase() + " " + q(name) + ", which this entry does not use.",
      fix: "FinCom looks for it in Tally's books (by its FinCom tag) and marks it In Tally when found; if it is not there, it is sent again once by itself.", action: "retake" };
    if (!known && many && made && c && c.entry) return { sub: "partial_batch", main: "exception",
      words: "Tally made " + part[1] + " of the " + part[2] + " entries sent together and set aside the one naming " + label.toLowerCase() + " " + q(name) + "; its reply does not say which entry that was.",
      fix: "FinCom looks for each entry in Tally's books by its FinCom tag (once a day, never more): found ones are marked In Tally, the one not found is sent again once by itself.", action: "retake" };
    const have = c && typeof c.inCopy === "function" && c.inCopy(name);
    if (sub === "missing_ledger" && have && c.place === "copy") return { sub: "ledger_in_other_copy", main: "exception",
      words: "Tally said ledger " + q(name) + " does not exist, and the posting computer opened the company from another data folder (a separate copy) that lacks it; FinCom's copy of this company has it.",
      fix: "Close the other copy and open the company from its usual data folder on the posting computer, then Send again (FinCom checks Tally's books first, so nothing is doubled).", action: "open_company" };
    if (sub === "missing_ledger" && have) return { sub, main: "exception", name,
      words: "Tally said ledger " + q(name) + " does not exist, though FinCom's list of this company's ledgers has it.",
      fix: "FinCom Bridge 2.5.38 reads Tally's exact name for it again and sends the entry once more by itself (a ledger Tally no longer has is created first when the client allows it). With an older bridge: update it, then Check Tally and send again.", action: "retake" };
    const centre = sub === "missing_cost_centre";
    return { sub, main: "exception", name,
      words: "Tally does not have " + label.toLowerCase() + " " + q(name) + ", so it set the entry aside.",
      fix: sub === "missing_ledger" ? "FinCom now creates a missing ledger in Tally before the entry (in the same posting), or asks its group once. Send again to post it."
        : centre ? "On a payroll entry this is the employee: FinCom creates it under the payroll's cost category (Payroll › Create employees), then Send again."
        : "Create the " + label.toLowerCase() + " in Tally (or choose an existing one in FinCom), then Send again.",
      action: sub === "missing_ledger" ? "create_ledger" : centre ? "create_employee" : "edit_entry" };
  };
}

// the rules, first match wins. src: the pattern, read the same by JavaScript and PostgreSQL (sqlCase)
const RULES = [
  // ---- the posting's own progress words (tally-ingest, migrations 202, 203, 239; handover.js: next-any-computer)
  { sub: "being_checked", main: "stuck", src: "^Held: .{0,250}(being checked|held for checking), not sent again",
    words: "Tally took this posting (or part of it) but nobody has confirmed it yet; FinCom is checking it and never sends it again meanwhile.",
    fix: "FinCom settles it by itself when Tally's books show it. If it stays, an owner marks it posted or releases it (Post page).", action: "retake" },
  { sub: "being_sent", main: "waiting", src: "^(Taken by (the FinCom Bridge that has|the Tally computer|another computer of the firm)|Sent to the Tally computer again|Moved to another computer of the firm|This posting moved to another computer of the firm|Waiting: the computer it moved to carries on)",
    words: "Being sent: a computer of the firm with the company open in Tally has taken it.", fix: "Nothing to do; it posts by itself.", action: "" },
  { sub: "no_answer", main: "stuck", src: "^No word from the FinCom Bridge on this posting for",
    words: "The FinCom Bridge that took this posting has not said anything about it for 2 hours, so FinCom put it back in the queue.",
    fix: "Any computer of the firm with the company open in Tally takes it again; it looks in Tally first, so nothing is doubled.", action: "resend" },
  { sub: "still_waiting", main: "waiting", src: "^Still waiting after [0-9]+ hours",
    words: "Not sent yet: no computer of the firm has had the company open in Tally with FinCom Bridge running for hours. It stays in Ready to post.",
    fix: "Open Tally with the company and FinCom Bridge on any computer of the firm; it posts by itself.", action: "open_company" },
  { sub: "handover_owner", main: "stuck", src: "^Waiting: (another computer of the firm has .{0,250}(firm's owner|separate copy)|the computer that started this posting is off)",
    words: "Another computer of the firm has the company open, but FinCom cannot prove by itself that it holds the same books (or the first computer is off), so it waits for the firm's owner.",
    fix: "The firm's owner lets the other computer finish it (Post page), or open the company on a computer that uses the same books.", action: "move_posting" },
  { sub: "handover_not_same", main: "stuck", src: "^Not posted yet: (another computer of the firm has .{0,250}(not the same set of books|is not the books)|the computer it moved to could not start it)",
    words: "The other computer that has the company open holds a different copy of the books (or could not start it), so nothing was posted there.",
    fix: "Open the company in Tally on a computer that uses the same books (Tally page: choose which place is the books).", action: "open_company" },
  { sub: "stopped_part_way", main: "stuck", src: "^Waiting( for you)?: (FinCom's cloud (was slow|kept timing out)|this posting moved to this computer, but)",
    words: "FinCom Bridge stopped this posting part-way (FinCom's cloud was slow, or it moved computers) and does not carry on by itself.",
    fix: "Check it on the Post page: FinCom looks in Tally first; what is already in Tally is never sent again.", action: "retake" },
  { sub: "posting_blocked", main: "refused", src: "^Posting into Tally is not allowed for this posting now",
    words: "Posting into Tally is not allowed for this posting now (the client's Tally link or the firm's settings stop it).", fix: "Fix the client's Tally link (Client setup › Tally) or the setting named, then send again.", action: "open_company" },
  { sub: "tally_closed", main: "waiting", src: "^Not posted yet: Tally is closed",
    words: "Tally is closed on the computer that has this client, so nothing was posted. It stays in Ready to post.", fix: "Open Tally with the company; it posts by itself.", action: "open_company" },
  // ---- FinCom's own check before sending held it back (refused: nothing went into Tally)
  { sub: "suspense_unclear", main: "refused", src: "^Not sent: .{0,250}(ledgers under Suspense A/c|is a suspense ledger)",
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. (Choose|Create)[\s\S]*$/, "") + ".", fix: "Choose the suspense ledger for the entry in FinCom (or keep one ledger under Suspense A/c in Tally), then send again.", action: "edit_entry" },
  { sub: "ambiguous_ledger", main: "refused", src: "^Not sent: Tally has more than one ledger matching",
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Choose[\s\S]*$/, "") + ", so FinCom did not guess and did not send it.",
    fix: "Choose the right ledger for the entry in FinCom (or merge the two in Tally), then send again.", action: "edit_entry" },
  { sub: "ledger_not_created", main: "refused", src: "^Not sent: Tally doesn.t have ledger .{0,250}not created",
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Choose[\s\S]*$/, "") + ".", fix: "Send again and choose the ledger's group when FinCom asks (or pick an existing ledger in FinCom).", action: "create_ledger" },
  { sub: "number_taken", main: "refused", src: "^Not sent: Tally already has an entry numbered ",
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/; FinCom held[\s\S]*$/, "") + "; FinCom held this one so Tally does not set it aside.",
    fix: "Give this entry its own number, or press Send anyway if Tally allows the same number twice for this voucher type; if it is that same entry, mark it In Tally.", action: "send_anyway" },
  // ---- waiting: the bridge off, Tally or the company not open (not a tab: the entry stays in Ready to post)
  { sub: "bridge_off", main: "waiting", src: "could not be reached for over|FinCom Bridge (is )?off|bridge (is )?not running",
    words: "FinCom Bridge or Tally was not running on the posting computer, so nothing was posted. It stays in Ready to post.",
    fix: "Start FinCom Bridge and Tally with the company open on any computer of the firm; the entry posts from there. Nothing went into Tally, so nothing is doubled.", action: "resend" },
  { sub: "company_not_open", main: "waiting", src: "Could not set\\s*'?SVCurrentCompany|company .{0,60}not open in Tally|is not open in Tally",
    words: (m, x) => "Tally could not open the company" + (x && x.company ? " " + q(x.company) : "") + " on the posting computer, so nothing was posted. It stays in Ready to post.",
    fix: "Open the company in Tally (Alt+F3, Select Company) with FinCom Bridge running; FinCom posts it then. If Tally asks for a password or the data folder moved, open it there once.", action: "open_company" },
  { sub: "posting_off", main: "waiting", src: "AllowImport|Posting to Tally is switched off",
    words: "Posting is switched off in FinCom Bridge's settings on that computer. The entry stays in Ready to post.", fix: "Turn posting on in FinCom Bridge (Settings › Allow posting); the entry then posts.", action: "install_bridge" },
  // ---- refused
  { sub: "duplicate_guard", main: "refused", src: "^already sent from this computer",
    words: (m, x, c) => "This computer already sent this entry once" + (c && c.deletedInTally ? ", and it was deleted in Tally since" : "") + ", so it was not sent again (FinCom never doubles an entry).",
    fix: (m, x, c) => c && c.deletedInTally ? "Tally no longer has the copy sent before (it was deleted there). Press Send again to post it once more." : "FinCom checks Tally's books for it. If it is there, it is marked In Tally; if it was deleted in Tally on purpose, press Send again.", action: "resend" },
  { sub: "before_books", main: "refused", src: "before .{0,80}books begin|Dated .{0,40} before",
    words: "The entry is dated before the books of this Tally company begin, so it was not sent.", fix: "Open (or link) the Tally company that holds that year, or correct the date.", action: "edit_entry" },
  { sub: "closed_period", main: "refused", src: "closed period|month is locked|locked month",
    words: "The entry is in a period closed in FinCom, so it was not sent.", fix: "Open the period in FinCom if this entry belongs there, then send it.", action: "edit_entry" },
  { sub: "company_not_linked", main: "refused", src: "choose the Tally company|may post to|not the company linked|company's GUID|another company",
    words: "The Tally company this client posts to is not set (or the open company is a different one), so nothing was sent.", fix: "Client setup › Tally: choose the company this client posts to, then send again.", action: "open_company" },
  { sub: "unbalanced", main: "refused", src: "does not add up|do not agree|\\bDr\\b.{0,30}\\bCr\\b|not balanced|difference in (amount|debit)",
    words: "Debits and credits of the entry do not agree, so it was not sent (Tally would refuse it).", fix: "Correct the amounts (or the TDS/GST split) of the entry, then send it.", action: "edit_entry" },
  // ---- held in Tally's Import Exceptions
  { sub: "voucher_no_missing", main: "exception", src: "Voucher\\s*No\\.?\\s*is\\s*missing|voucher number is missing",
    words: "The voucher type is numbered by hand in Tally (Manual numbering) and the entry went without a number, so Tally set it aside.",
    fix: "FinCom Bridge 2.5.34 gives such entries the next number by itself. Update the bridge on the posting computer, then Send again; or accept the copy in Tally (Import Exceptions) after typing a number.", action: "install_bridge" },
  { sub: "duplicate_number", main: "exception", src: "Duplicate\\s*(Voucher\\s*)?(No|Number)|already\\s*exists",
    words: "Tally already has an entry with this voucher number, so it set this one aside.",
    fix: "If Tally's entry is this same invoice, it is already in Tally: mark it In Tally. Otherwise give it a new number and send again.", action: "accept_in_tally" },
  { sub: "date_out_of_period", main: "exception", src: "date.{0,40}(out of|outside|beyond|not within)|out of (the )?(financial )?(period|year)",
    words: "Tally refused the date: it is outside the company's books.", fix: "Open the company of that year in Tally, or correct the date.", action: "edit_entry" },
  { sub: "voucher_type_inactive", main: "exception", src: "voucher type.{0,60}(inactive|not active|disabled|deactivated)",
    words: "The voucher type is switched off (inactive) in Tally.", fix: "In Tally activate the voucher type (Alter › Voucher Type › Activate), or choose another type in FinCom.", action: "edit_entry" },
  { sub: "gst_details", main: "exception", src: "GSTIN|place of supply|GST registration|state name",
    words: "Tally did not accept the GST details (GSTIN, state or place of supply) of the party.", fix: "Check the party's GSTIN and state in Tally and in FinCom, then send again.", action: "edit_entry" },
  ...MASTER_KINDS.map((k) => ({ sub: k[0], main: "exception", src: k[2] + NAME_RE, pick: masterPick(k) })),
  { sub: "ignored", main: "exception", src: "Tally ignored it",
    words: "Tally ignored the entry (it said it may already exist).", fix: "FinCom checks Tally's books: if it is there it is marked In Tally; if not, Send again.", action: "retake" },
  { sub: "partial_batch", main: "exception", src: "created\\s+[1-9][0-9]*\\s+of\\s+[0-9]+",
    words: (m, x) => { const p = reasonText(x).match(/created\s+(\d+)\s+of\s+(\d+)/i) || []; return "Tally made " + p[1] + " of the " + p[2] + " entries sent together and set the rest aside; its reply did not say which ones."; },
    fix: "FinCom looks for each entry in Tally's books (by its FinCom tag): those found are marked In Tally by themselves. The ones not found can be sent again.", action: "retake" },
  { sub: "exception_no_reason", main: "exception", src: "exceptions?\\s+[0-9]+\\s*\\.?$|Tally reported an exception|Import Exceptions list \\(its reply does not say why\\)",
    words: (m, x, c) => "Tally set the entry aside in its Import Exceptions without saying why" + (c && c.numberMethod && /manual/i.test(c.numberMethod) ? " (the voucher type is numbered by hand)" : "") + ".",
    fix: "Usually a voucher type numbered by hand (fixed by FinCom Bridge 2.5.34), or the voucher number already used. Update the bridge on the posting computer and Send again; Tally › Import Exceptions shows its own reason.", action: "install_bridge" },
  // ---- stuck: sent, not finished (the stuck-waiting work adds more ahead of these)
  { sub: "not_finished", main: "stuck", src: "did not finish this posting after [0-9]+ tries",
    words: "The posting computer started this posting several times but never finished it (Tally did not answer in time).",
    fix: "FinCom checks Tally's books for what went in. Open Tally with the company on any computer of the firm, keep it free of open screens, then Send again.", action: "resend" },
];
for (const r of RULES) r.re = new RegExp(r.src, "i");
const FALLBACK = { sub: "tally_said", main: "exception", fix: "FinCom keeps Tally's own words. Check them in Tally (Import Exceptions), correct the entry, then Send again.", action: "edit_entry" };

export function addPostReasons(list) { const add = [].concat(list || []).map((r) => Object.assign({}, r, { re: r.re || new RegExp(r.src, "i") })); RULES.splice(RULES.length - 1, 0, ...add); }
// (next-zero-exceptions) the page's own words for what its check held back before sending: read first (they never reach
// the register: nothing was sent, so the SQL CASE never sees them)
export function addPostReasonsFirst(list) { const add = [].concat(list || []).map((r) => Object.assign({}, r, { re: r.re || new RegExp(r.src, "i") })); RULES.unshift(...add); }
export const SUB_CODES = () => Array.from(new Set(RULES.map((r) => r.sub).concat(["ledger_in_other_copy", "not_sent_yet", "no_answer", "tally_said"])));
export const MAINS = ["refused", "exception", "stuck", "waiting"];
// the register's CASE (migration-240), from this table: an entry in Tally has none; no words: not_sent_yet when queued
// (waiting), else no_answer (stuck)
export function sqlCase(words = "p_words", state = "p_state") {
  const lit = (t) => "'" + t.replace(/'/g, "''") + "'";
  return ["case", "    when " + state + " in ('posted', 'in_tally', 'confirmed') then null", "    when coalesce(btrim(" + words + "), '') = '' then case when " + state + " = 'queued' then 'not_sent_yet' else 'no_answer' end"]
    .concat(RULES.map((r) => "    when " + words + " ~* " + lit(r.src.replace(/\\b/g, "\\y")) + " then " + lit(r.sub)), ["    else 'tally_said'", "  end"]).join("\n");
}

const call = (v, m, x, c) => (typeof v === "function" ? v(m, x, c) : v);
export function postReason(x, ctx) {
  const c = ctx || {}, t = reasonText(x);
  if (c.dupNumber) return out(x, t, { sub: "duplicate_number", main: "exception", words: "Tally already has voucher no. " + c.dupNumber + " on another entry, so it set this one aside.", fix: RULES.find((r) => r.sub === "duplicate_number").fix, action: "accept_in_tally" });
  // (the re-review) queued and not sent yet: waiting, it stays in Ready to post
  if (!t && x && typeof x === "object" && /^queued$/i.test(S(x.state))) return out(x, t, { sub: "not_sent_yet", main: "waiting", words: "Not sent to Tally yet: it goes when a computer of the firm has Tally and the company open with FinCom Bridge running. It stays in Ready to post.", fix: "Open Tally with the company and FinCom Bridge on any computer of the firm.", action: "open_company" });
  if (!t) return out(x, t, { sub: "no_answer", main: "stuck", words: "Tally has not answered for this entry yet.", fix: "FinCom waits for a computer of the firm with Tally and the company open; if it stays like this, open Tally there.", action: "retake" });
  for (const r of RULES) {
    const m = t.match(r.re);
    if (!m) continue;
    if (r.pick) return out(x, t, r.pick(m, x, c));
    return out(x, t, { sub: r.sub, main: r.main, words: call(r.words, m, x, c), fix: call(r.fix, m, x, c), action: r.action || "" });
  }
  const said = t.replace(/^Failed:\s*/i, "").replace(/^Tally's reply:[^:]*:\s*/i, "");
  return out(x, t, Object.assign({}, FALLBACK, { main: x && /refused/i.test(S(x.state)) ? "refused" : FALLBACK.main, words: "Tally said: " + said }));
}
function out(x, raw, r) { return { main: r.main, sub: r.sub, words: r.words, fix: r.fix, action: r.action || "", raw, name: r.name || "" }; }
// the sub code only (for storing beside a result: tally-ingest, the register)
export function postSub(x, ctx) { return postReason(x, ctx).sub; }
