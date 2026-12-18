// Why an entry did not go into Tally, in one shape for every area (Bank, Sales, Purchase, Journal, Payroll, Credit card)
// (next-no-exceptions, 18-Dec-2026; the owner: "there should be a main reason like refused, held for exception or stuck..
// and there should be sub reason behind that also.. and how to mitigate"). Used by the app (app/src/lib/postReasons.js),
// by tally-ingest when it stores a posting's results (server/tally-cloud/index.ts: each result's `sub`) and by the
// register's sub_code (migration-240, the same codes in SQL). Plain JavaScript, no imports.
//
// postReason(x, ctx) -> {main, sub, words, fix, action, raw}
//   main:   "refused"   Tally (or FinCom before sending) did not take it, nothing is in Tally
//           "exception" Tally set it aside in its Import Exceptions (or made part of a batch and FinCom cannot yet tell)
//           "stuck"     waiting: the posting computer has not finished it
//   sub:    a stable code (SUB_CODES below); "tally_said" is the fallback that keeps Tally's own words
//   words:  the sub-reason in plain words; fix: what FinCom does or did by itself, then what the person does
//   action: one click for the person, when there is one: create_ledger | create_employee | open_company | resend |
//           retake | accept_in_tally | edit_entry | install_bridge | read_masters
// x: a result of the bridge or the cloud ({message, reason, lineError, state, exceptions, created, ...}), a register row
// ({tally_words, state}) or the text alone. ctx (optional): {inCopy(name) -> bool: FinCom's copy of Tally has this master,
// numberMethod, dupNumber: the voucher number Tally already has on another entry}.
//
// To add a reason (the stuck-waiting work adds its own): addPostReasons([{sub, main, re, words, fix, action}]) puts the
// rules ahead of the fallbacks; a rule's words/fix may be functions of (match, x, ctx).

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

const MASTER_KINDS = { "ledger": ["missing_ledger", "Ledger"], "cost centre": ["missing_cost_centre", "Cost Centre"], "cost center": ["missing_cost_centre", "Cost Centre"],
  "cost category": ["missing_cost_category", "Cost Category"], "stock item": ["missing_stock_item", "Stock Item"], "godown": ["missing_godown", "Godown"],
  "unit": ["missing_unit", "Unit"], "group": ["missing_group", "Group"], "voucher type": ["missing_voucher_type", "Voucher Type"],
  "employee": ["missing_employee", "Employee"], "pay head": ["missing_pay_head", "Pay Head"] };
const RE_MISSING = /\b(ledger|cost cent(?:re|er)|cost category|stock item|godown|unit|group|voucher type|employee|pay head)\s*['"‘“]([^\r\n]+?)['"’”]\s*does\s*not\s*exist/i;

// the rules, first match wins. re: tested on the reason text; when(t, x, ctx): an extra test
const RULES = [
  // ---- refused: nothing went into Tally
  // FinCom's own check before sending held it back (next-no-exceptions: app/src/lib/preSend.js, src/js/26-sales-invoice.js)
  { sub: "ambiguous_ledger", main: "refused", re: /^Not sent: Tally has more than one ledger matching/i,
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Choose[\s\S]*$/, "") + ", so FinCom did not guess and did not send it.",
    fix: "Choose the right ledger for the entry in FinCom (or merge the two in Tally), then send again.", action: "edit_entry" },
  { sub: "number_taken", main: "refused", re: /^Not sent: Tally already has .{0,120}? no\. /i,
    words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Give this[\s\S]*$/, "") + ", so FinCom did not send it (Tally would set it aside as a duplicate number).",
    fix: "Give this entry its own number, or mark it In Tally if it is that same entry.", action: "edit_entry" },
  { sub: "bridge_off", main: "refused", re: /could not be reached for over|FinCom Bridge (?:is )?off|bridge (?:is )?not running|Not posted: FinCom Bridge is off/i,
    words: "Tally could not be reached for hours (FinCom Bridge off, or Tally closed on the posting computer), so it was not posted.",
    fix: "Start FinCom Bridge and Tally with the company open on that computer, then press Send again. Nothing was put in Tally, so nothing is doubled.", action: "resend" },
  { sub: "company_not_open", main: "refused", re: /Could not set\s*'?SVCurrentCompany'?|company .{0,60}not open in Tally|is not open in Tally/i,
    words: (m, x) => "Tally could not open the company" + (x && x.company ? " " + q(x.company) : "") + " on the posting computer, so nothing was posted.",
    fix: "FinCom sends it again by itself once the company is open. In Tally on that computer open the company (Alt+F3, or Select Company); if Tally asks for a password or the data folder moved, open it there once.", action: "open_company" },
  { sub: "duplicate_guard", main: "refused", re: /^already sent from this computer/i,
    words: (m, x, c) => "This computer already sent this entry once" + (c && c.deletedInTally ? ", and it was deleted in Tally since" : "") + ", so it was not sent again (FinCom never doubles an entry).",
    fix: (m, x, c) => c && c.deletedInTally ? "Tally no longer has the copy sent before (it was deleted there). Press Send again to post it once more." : "FinCom checks Tally's books for it. If it is there, it is marked In Tally; if it was deleted in Tally on purpose, press Send again.", action: "resend" },
  { sub: "before_books", main: "refused", re: /before .{0,80}books begin|Dated .{0,40} before/i,
    words: "The entry is dated before the books of this Tally company begin, so it was not sent.", fix: "Open (or link) the Tally company that holds that year, or correct the date.", action: "edit_entry" },
  { sub: "closed_period", main: "refused", re: /closed period|month is locked|locked month/i,
    words: "The entry is in a period closed in FinCom, so it was not sent.", fix: "Open the period in FinCom if this entry belongs there, then send it.", action: "edit_entry" },
  { sub: "company_not_linked", main: "refused", re: /choose the Tally company|may post to|not the company linked|company's GUID|another company/i,
    words: "The Tally company this client posts to is not set (or the open company is a different one), so nothing was sent.", fix: "Client setup › Tally: choose the company this client posts to, then send again.", action: "open_company" },
  { sub: "unbalanced", main: "refused", re: /does not add up|do not agree|Dr .{0,30} Cr |not balanced|difference in (?:amount|debit)/i,
    words: "Debits and credits of the entry do not agree, so it was not sent (Tally would refuse it).", fix: "Correct the amounts (or the TDS/GST split) of the entry, then send it.", action: "edit_entry" },
  { sub: "posting_off", main: "refused", re: /AllowImport|Posting to Tally is switched off/i,
    words: "Posting is switched off in FinCom Bridge's settings on that computer.", fix: "Turn posting on in FinCom Bridge (Settings › Allow posting), then send again.", action: "install_bridge" },

  // ---- held in Tally's Import Exceptions
  { sub: "voucher_no_missing", main: "exception", re: /Voucher\s*No\.?\s*is\s*missing|voucher number is missing/i,
    words: "The voucher type is numbered by hand in Tally (Manual numbering) and the entry went without a number, so Tally set it aside.",
    fix: "FinCom Bridge 2.5.34 gives such entries the next number by itself. Update the bridge on the posting computer, then Send again; or accept the copy in Tally (Import Exceptions) after typing a number.", action: "install_bridge" },
  { sub: "duplicate_number", main: "exception", re: /Duplicate\s*(?:Voucher\s*)?(?:No|Number)|Voucher\s*(?:No\.?|Number)\s*.{0,60}already\s*exists|already exists/i,
    words: "Tally already has an entry with this voucher number, so it set this one aside.",
    fix: "If Tally's entry is this same invoice, it is already in Tally: mark it In Tally. Otherwise give it a new number and send again.", action: "accept_in_tally" },
  { sub: "date_out_of_period", main: "exception", re: /date.{0,40}(?:out of|outside|beyond|not within)|out of (?:the )?(?:financial )?(?:period|year)|before the books/i,
    words: "Tally refused the date: it is outside the company's books.", fix: "Open the company of that year in Tally, or correct the date.", action: "edit_entry" },
  { sub: "voucher_type_inactive", main: "exception", re: /voucher type.{0,60}(?:inactive|not active|disabled|deactivated)/i,
    words: "The voucher type is switched off (inactive) in Tally.", fix: "In Tally activate the voucher type (Alter › Voucher Type › Activate), or choose another type in FinCom.", action: "edit_entry" },
  { sub: "gst_details", main: "exception", re: /GSTIN|place of supply|GST registration|state name/i,
    words: "Tally did not accept the GST details (GSTIN, state or place of supply) of the party.", fix: "Check the party's GSTIN and state in Tally and in FinCom, then send again.", action: "edit_entry" },
  // a master Tally named: missing for real, or (FinCom's copy has it) the posting landed in a copy of the company that lacks it
  { sub: "missing_master", main: "exception", re: RE_MISSING,
    pick: (m, x, c) => {
      const kind = MASTER_KINDS[m[1].toLowerCase()] || ["missing_master", m[1]], name = m[2].trim();
      // the reply is the request's: an entry that does not name that master was sent with the one that does
      const part = t2(x).match(/created\s+(\d+)\s+of\s+(\d+)/i);
      if (c && Array.isArray(c.names) && c.names.length && !c.names.some((n) => fold(n) === fold(name)) && part) return { sub: "partial_batch", main: "exception",
        words: "Tally made " + part[1] + " of the " + part[2] + " entries sent together; it set aside the ones naming " + kind[1].toLowerCase() + " " + q(name) + ", which this entry does not use. This entry was most likely made.",
        fix: "FinCom looks for it in Tally's books (by its FinCom tag) and marks it In Tally when found; if it is not there, Send again.", action: "retake" };
      if (kind[0] === "missing_ledger" && c && typeof c.inCopy === "function" && c.inCopy(name)) return { sub: "ledger_in_other_copy", main: "exception",
        words: "Tally said ledger " + q(name) + " does not exist, but FinCom's copy of this company has it (with entries). The Tally window that took the posting holds another copy of the company (opened from a different data folder) that lacks it.",
        fix: "Close the other copy and open the company from its usual data folder on the posting computer, then Send again (FinCom checks Tally's books first, so nothing is doubled).", action: "open_company" };
      const centre = kind[0] === "missing_cost_centre";
      return { sub: kind[0], main: "exception",
        words: "Tally does not have " + kind[1].toLowerCase() + " " + q(name) + ", so it set the entry aside.",
        fix: kind[0] === "missing_ledger" ? "FinCom now creates a missing ledger in Tally before the entry (in the same posting). Send again to post it; or create it in Tally and accept the copy in Import Exceptions."
          : centre ? "On a payroll entry this is the employee: FinCom creates it under the payroll's cost category (Payroll › Create employees), then Send again."
          : "Create the " + kind[1].toLowerCase() + " in Tally (or choose an existing one in FinCom), then Send again.",
        action: kind[0] === "missing_ledger" ? "create_ledger" : centre ? "create_employee" : "edit_entry", name };
    } },
  { sub: "ignored", main: "exception", re: /Tally ignored it/i,
    words: "Tally ignored the entry (it said it may already exist).", fix: "FinCom checks Tally's books: if it is there it is marked In Tally; if not, Send again.", action: "retake" },
  // a request of several entries Tally made only partly, its reason not tied to this entry
  { sub: "partial_batch", main: "exception", re: /created\s+([1-9]\d*)\s+of\s+(\d+)/i,
    words: (m) => "Tally made " + m[1] + " of the " + m[2] + " entries sent together and set the rest aside; its reply did not say which ones.",
    fix: "FinCom looks for each entry in Tally's books (by its FinCom tag): those found are marked In Tally by themselves. The ones not found can be sent again.", action: "retake" },
  { sub: "exception_no_reason", main: "exception", re: /exceptions?\s+\d+\s*$|Tally reported an exception|exceptions?\s+\d+\s*\.?$|Import Exceptions list \(its reply does not say why\)/i,
    words: (m, x, c) => "Tally set the entry aside in its Import Exceptions without saying why" + (c && c.numberMethod && /manual/i.test(c.numberMethod) ? " (the voucher type is numbered by hand)" : "") + ".",
    fix: "Usually a voucher type numbered by hand (fixed by FinCom Bridge 2.5.34), or the voucher number already used. Update the bridge on the posting computer and Send again; Tally › Import Exceptions shows its own reason.", action: "install_bridge" },

  // ---- stuck: waiting for the posting computer (the stuck-waiting work adds more)
  { sub: "not_finished", main: "stuck", re: /did not finish this posting after \d+ tries/i,
    words: "The posting computer started this posting several times but never finished it (Tally did not answer in time).",
    fix: "FinCom checks Tally's books for what went in. On that computer: open Tally with the company, keep it free of open screens, then Send again.", action: "resend" },
  { sub: "waiting_computer", main: "stuck", re: /Still waiting after|waiting for the posting computer|waiting for .{0,60} which started it/i,
    words: "Waiting for the computer that started this posting: it has not taken it (Tally or the company not open there).",
    fix: "Open the company in Tally on that computer with FinCom Bridge running; the posting then goes by itself.", action: "open_company" },
];
const FALLBACK = { sub: "tally_said", main: "exception", fix: "FinCom keeps Tally's own words. Check them in Tally (Import Exceptions), correct the entry, then Send again.", action: "edit_entry" };

export function addPostReasons(list) { RULES.splice(RULES.length - 3, 0, ...[].concat(list || [])); }
export const SUB_CODES = () => Array.from(new Set(RULES.map((r) => r.sub).concat(Object.values(MASTER_KINDS).map((k) => k[0]), ["ledger_in_other_copy", "tally_said"]))).filter((s) => s !== "missing_master");

const call = (v, m, x, c) => (typeof v === "function" ? v(m, x, c) : v);
export function postReason(x, ctx) {
  const c = ctx || {}, t = reasonText(x);
  if (c.dupNumber) return out(x, t, { sub: "duplicate_number", main: "exception", words: "Tally already has voucher no. " + c.dupNumber + " on another entry, so it set this one aside.", fix: RULES.find((r) => r.sub === "duplicate_number").fix, action: "accept_in_tally" });
  for (const r of RULES) {
    const m = t.match(r.re);
    if (!m || (r.when && !r.when(t, x, c))) continue;
    if (r.pick) return out(x, t, r.pick(m, x, c));
    return out(x, t, { sub: r.sub, main: r.main, words: call(r.words, m, x, c), fix: call(r.fix, m, x, c), action: r.action || "" });
  }
  if (!t) return out(x, t, { sub: "no_answer", main: "stuck", words: "Tally has not answered for this entry yet.", fix: "FinCom waits for the posting computer; if it stays like this, open Tally with the company there.", action: "retake" });
  const said = t.replace(/^Failed:\s*/i, "").replace(/^Tally's reply:[^:]*:\s*/i, "");
  return out(x, t, Object.assign({}, FALLBACK, { main: x && /refused/i.test(S(x.state)) ? "refused" : FALLBACK.main, words: "Tally said: " + said }));
}
function out(x, raw, r) { return { main: r.main, sub: r.sub, words: r.words, fix: r.fix, action: r.action || "", raw, name: r.name || "" }; }
// the sub code only (for storing beside a result: tally-ingest, the register)
export function postSub(x, ctx) { return postReason(x, ctx).sub; }
