// The problem table's rules (next-problem-table, 18-Dec-2026; the owner of the old cards: "very pathetic.. pls see and have
// actual query with proper column"; earlier: "a column of every problem, sub problem and its solution"). One table for
// every posting page's problem tab (Bank, Credit cards, Sales, Purchase bills and journals, Payroll): parts/ProblemTable.jsx
// draws it; this file is its plain rules, tested alone (tests/problem_table_test.mjs).
//   MAIN        the four main reasons (Problem column), in the order of the summary line
//   SUB         a short phrase for each register sub_code (Sub problem column); Tally's own words go under Details
//   shortFix    the first sentence of a fix (What to do column)
//   tally       counts by Problem, the filter, the search and the sort; the count is always the rows the filter shows
//   PostDup     what FinCom's cloud proved of a client's records (migration 247, tally_post_register_resolve): proven
//               duplicates are closed there (they move to Closed, with Reopen), records Tally has are marked In Tally;
//               the rest come back as "possible" (a duplicate FinCom cannot prove) or "deleted" (posted, then deleted
//               in Tally). Nothing is ever sent to Tally from here; a deleted one waits for a person's Post again.
//   regTwins    without migration 247: the register's own records alike (same kind, type, date and amount, in Tally):
//               a possible duplicate only, never closed by itself
//   moduleOf    the page an entry of Post to Tally belongs to (Purchase lists only its own)
/* global TCloud, S, render, toast */

export const MAIN = {
  duplicate: { words: "Duplicate of an entry already in Tally", short: "Duplicate", tone: "warn" },
  refused: { words: "Refused by Tally", short: "Refused", tone: "bad" },
  exception: { words: "Held in Tally's Import Exceptions", short: "Held", tone: "warn" },
  stuck: { words: "Stuck", short: "Stuck", tone: "" },
  // (next-fix-popup) only in the pop-up after a posting: an entry of the run sent again from it (not a problem; not counted)
  sent: { words: "Sent to Tally from here", short: "Sent", tone: "ok" },
  closed: { words: "Closed or deleted from FinCom's list by an owner", short: "Closed", tone: "" },
  ready: { words: "Back in Ready to post", short: "Ready", tone: "" }
};
export const MAIN_ORDER = ["duplicate", "refused", "exception", "stuck"];

// the register's sub_code (migration 240) in a few plain words
export const SUB = {
  missing_ledger: "Ledger missing in Tally", missing_cost_centre: "Employee (cost centre) missing", missing_group: "Group missing in Tally",
  missing_stock_item: "Stock item missing", missing_unit: "Unit missing in Tally", missing_godown: "Godown missing in Tally", missing_voucher_type: "Voucher type missing",
  ledger_in_other_copy: "Ledger in another copy of the books", partial_batch: "Part of a batch not made", being_checked: "Being checked in Tally",
  no_answer: "No answer from the computer", handover_owner: "Waiting for the owner", handover_not_same: "Other computer has other books",
  stopped_part_way: "Stopped part-way", posting_blocked: "Posting not allowed now", suspense_unclear: "Suspense ledger unclear",
  ambiguous_ledger: "Two ledgers alike in Tally", ledger_not_created: "Ledger not created", number_taken: "Number already used in Tally",
  duplicate_guard: "Sent before from this computer", before_books: "Before the books begin", closed_period: "Period closed in FinCom",
  company_not_linked: "Tally company not set", unbalanced: "Debit and credit differ", voucher_no_missing: "Voucher number missing",
  duplicate_number: "Same number already in Tally", date_out_of_period: "Date outside Tally's period", voucher_type_inactive: "Voucher type switched off",
  gst_details: "GST details not accepted", ignored: "Tally ignored it", exception_no_reason: "Tally gave no reason", not_finished: "Not finished",
  tally_said: "Tally's own words", bridge_off: "FinCom Bridge was off", tally_closed: "Tally was closed", company_not_open: "Company not open in Tally",
  posting_off: "Posting switched off", still_waiting: "No computer had Tally open", not_sent_yet: "Not sent yet", not_sent_long: "Not sent for over a day", not_taken: "No FinCom Bridge can take it", file_not_seen: "In a Tally file, not seen in Tally", held_check: "Held: check in Tally", being_sent: "Being sent",
  // FinCom's own, from its read of Tally (migration 247) and its copy of the client's Tally
  possible: "Possible duplicate", twin_gone: "Twin deleted in Tally — not in Tally", readdressed: "Possible duplicate (bank changed)", other_ledger: "Possible duplicate (other bank ledger)", deleted: "Deleted in Tally after posting", stale: "A later part of this month is in Tally",
  by_hand: "Possible duplicate (entered by hand)", many: "Several alike in Tally", made: "Tally most likely made it",
  // (next-accuracy-checks) held by the check before posting (lib/accCheck.js)
  acc_check: "Check before posting"
};
export const subWords = (code, fallback) => SUB[code] || String(fallback || code || "").replace(/_/g, " ");

// the first sentence of a fix, short enough for its column
export function shortFix(t, max = 120) {
  const s = String(t || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  const one = m ? m[1] : s;
  return one.length > max ? one.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : one;
}

const fold = (t) => String(t == null ? "" : t).toLowerCase();
// counts by Problem over the rows (all of them, before the filter): {duplicate, refused, exception, stuck, all}
export function countsOf(items) {
  const c = { all: 0 };
  MAIN_ORDER.forEach((k) => { c[k] = 0; });
  (items || []).forEach((it) => { c.all++; if (it && c[it.main] != null) c[it.main]++; });
  return c;
}
// "Duplicate 19 · Refused 0 · Held 0 · Stuck 0"
export const summaryWords = (c) => MAIN_ORDER.map((k) => MAIN[k].short + " " + (c[k] || 0)).join(" · ");

// the search looks in every column a person reads (and the details: Tally's words)
const hay = (it) => fold([it.date, it.dateWords, it.vtype, it.party, it.narr, it.no, it.amount, it.amountWords, MAIN[it.main] && MAIN[it.main].words, it.subWords, it.todo, it.search].join(" "));
const SORTS = {
  date: (it) => String(it.date || ""), vtype: (it) => fold(it.vtype), party: (it) => fold(it.party), no: (it) => fold(it.no),
  amount: (it) => Number(it.amount) || 0, main: (it) => MAIN_ORDER.indexOf(it.main), sub: (it) => fold(it.subWords)
};
export const SORT_KEYS = Object.keys(SORTS);
// the rows shown: the filter by Problem, the search, the sort (stable; newest first by default)
export function viewOf(items, o) {
  const opt = o || {}, q = fold(opt.q).trim(), main = opt.main || "";
  let out = (items || []).filter((it) => (!main || it.main === main) && (!q || q.split(/\s+/).every((w) => hay(it).includes(w))));
  const key = SORTS[opt.sort] ? opt.sort : "date", dir = opt.dir === "asc" ? 1 : opt.dir === "desc" ? -1 : key === "date" ? -1 : 1, f = SORTS[key];
  out = out.map((it, i) => [it, i]).sort((a, b) => { const x = f(a[0]), y = f(b[0]); return x < y ? -dir : x > y ? dir : a[1] - b[1]; }).map((p) => p[0]);
  return out;
}

// ---- what FinCom's cloud proved (migration 247): one call a client, at most once a minute; a cloud without it: off
export const PostDup = {
  by: {}, busy: {}, off: false, MIN_MS: 60000,
  of(cid, fid) { const s = this.by[cid]; return s && fid != null ? s.m.get(String(fid)) || null : null; },
  // the words a person reads when FinCom's cloud could not check the entries against Tally's books
  words(m) { return "FinCom could not check these entries against Tally's books just now" + (/timeout|57014|lock/i.test(String(m)) ? " (the cloud was busy)" : /fetch|network|failed to/i.test(String(m)) ? " (no connection)" : "") + ". Nothing was changed; it tries again by itself."; },
  missing(m) { return /\b(42883|PGRST202)\b|tally_post_register_resolve|does not exist|schema cache/i.test(String(m || "")); },
  // -> the answer, or null (not asked: off, busy, asked under a minute ago). onClosed(n): the register to be read again
  async load(cid, force, onChanged) {
    if (!cid || this.off || this.busy[cid] || typeof TCloud !== "object" || !TCloud.rpc) return null;
    const s = this.by[cid];
    if (!force && s && Date.now() - s.at < this.MIN_MS) return null;
    this.busy[cid] = true;
    try {
      const r = await TCloud.rpc("tally_post_register_resolve", { p_client: String(cid) });
      const m = new Map();
      [].concat((r && r.items) || []).forEach((x) => { if (x && x.fincom_id != null) m.set(String(x.fincom_id), x); });
      this.by[cid] = { at: Date.now(), m, closed: Number((r && r.closed) || 0), settled: Number((r && r.settled) || 0) };
      if (typeof onChanged === "function" && (this.by[cid].closed || this.by[cid].settled)) await onChanged(this.by[cid]);
      else if (typeof render === "function") render();
      return this.by[cid];
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (this.missing(msg)) this.off = true;
      else {
        // (review L3) any other error: said to the person in plain words (once a client a while), and reported
        this.by[cid] = { at: Date.now(), m: (s && s.m) || new Map(), err: msg };
        try { if (typeof window === "object" && typeof window.__fincomReport === "function") window.__fincomReport(e instanceof Error ? e : new Error(msg), "tally_post_register_resolve"); } catch (e2) { /* never in the way */ }
        try { if (typeof toast === "function") toast(this.words(msg)); } catch (e3) { /* never in the way */ }
      }
      return null;
    } finally { delete this.busy[cid]; }
  }
};

// ---- without migration 247: the register's own records alike, in Tally (a possible duplicate, never closed by itself)
const same = (a, b) => String(a == null ? "" : a).trim().toLowerCase() === String(b == null ? "" : b).trim().toLowerCase();
const amt = (v) => Math.round((Number(v) || 0) * 100);
// (review M3) the records in Tally indexed once for each list of rows (by kind, type, date and amount): 2,000 rows asked
// against 7,400 took 1.38 s a drawing; now each is one look-up
const TWIN_IX = new WeakMap();
const twinKey = (r) => [String(r.kind == null ? "" : r.kind).trim().toLowerCase(), String(r.vch_type == null ? "" : r.vch_type).trim().toLowerCase(), String(r.vch_date), amt(r.amount)].join("|");
function twinIndex(rows) {
  let ix = TWIN_IX.get(rows);
  if (!ix) {
    ix = new Map();
    rows.forEach((c) => { if (c && c.state === "in_tally" && !c.closed_at && c.vch_date && c.amount != null) { const k = twinKey(c); (ix.get(k) || ix.set(k, []).get(k)).push(c); } });
    TWIN_IX.set(rows, ix);
  }
  return ix;
}
export function regTwins(rows, g) {
  if (!g || !g.vch_date || g.amount == null || !Array.isArray(rows)) return [];
  return (twinIndex(rows).get(twinKey(g)) || []).filter((c) => c !== g && String(c.fincom_id) !== String(g.fincom_id)
    && (g.kind === "bank" || !c.vch_no || !g.vch_no || same(c.vch_no, g.vch_no)));
}

// ---- the page a row of Post to Tally belongs to: "bills" (Purchase: bills, journals and other vouchers), "bank" (Bank and
// Credit cards), "sales", "payroll". x: a row of postEntryRows (src/js/62) {kind, id, reg, d, r}; salesIds: the sales
// invoices' ids here (a Set), when known
export function moduleOf(x, salesIds) {
  if (!x) return "";
  if (x.kind === "bill") return "bills";
  if (x.kind === "bank") return "bank";
  const id = String(x.id || ""), g = x.reg || null;
  if (/^dc-t[pe]-/.test(id)) return "payroll";
  if (g && g.kind === "bank") return "bank";
  if (g && g.kind === "sales") return "sales";
  if (g && g.kind === "bill") return "bills";
  if (salesIds && salesIds.has(id)) return "sales";
  const vt = String((x.d && x.d.vchType) || (x.r && x.r.vchType) || (g && g.vch_type) || "");
  if (/^(payment|receipt|contra)\b/i.test(vt)) return "bank";
  if (/^sales/i.test(vt)) return "sales";
  if (/payroll|salary/i.test(vt)) return "payroll";
  // a statement's line: "<statement id>-<n>" (a statement uploaded again has new ids; the first copy's postings keep theirs)
  if (/^st[a-z0-9]{6,}-\d+$/i.test(id)) return "bank";
  return "bills";
}
