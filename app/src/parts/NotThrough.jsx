// "Didn't go through (n)": the extra tab of each posting page (next-problem-tabs, 18-Dec-2026; the owner: "a new tab in
// the main field like ready to post, post to tally and exception or refused.. so that user can take action over it..
// a column of every problem, sub problem and its solution"). The entries the posting register says did not go into
// Tally (refused, held in Tally's Import Exceptions, stuck), one row each:
//   Date | Party / narration | Amount | Problem | Sub-problem | Solution (the fix in plain words, and one button where FinCom
//   already has the function for it)
// An entry that only waits (the bridge off, Tally or the company not open) is not here: it stays under Ready to post with
// one grey line (WaitLine). An entry an owner closed as a duplicate or superseded (migration 243) is in no tab: "Closed (n)"
// lists them, with Reopen. The rules are lib/notThrough.js; the register is src/js/98's one read a client.
// Pages: Bank (and Purchase › Credit cards, the same page), Sales, Purchase (bills, and the journals and other entries of
// its Post to Tally), Payroll. Kept out of the app's first file and of legacy.js (their size budgets).
import "../../../src/js/98-post-register.js";
import { problem, isGone, waitLine, waitingOn, sendNow, sendAgainQueued, ACT_WORDS, installHolds, postRowsAll, billGone, postKind, bridgeOf, verLess, heldEta } from "../lib/notThrough.js";
import { parkedLine, parkedSummary, entryMovedAt } from "../../../server/_shared/parkedlist.js";   // 2.5.39: Tally's parked entries (migration 259)
import { PostDup, regTwins, shortFix, subWords } from "../lib/problemTable.js";
import { ProblemTable } from "./ProblemTable.jsx";
import { goTallyPage } from "./HomeLink.jsx";
import { postStep, tallySteps, lineEdit, fold as fpFold, fixKind, runRows, runSettled, runFailed, popDue, bulkLedger, readEvery, EXC_PATH } from "../lib/fixPost.js";
import { useRef, useState } from "react";
import { useDismiss } from "./dismiss.js";
import { createPortal } from "react-dom";
/* global bankKeptRole, bankKeptMark, bankKeptRelease, PcName, postRegSidOf, cardStmtIs, revOf, BANK_REV, SALES_REV, ENTRY_REV, CloudJobs, PostChecks, PostFlags, postRegTag, D, Store, whoAmI, curStmt, bankUntag, unapply, softDeleteEntry, billRestore, saveBank, saveSales, refreshStats, S, B, SL, CO, render, fmtDate, money, num, toast, askConfirm, esc, TCloud, PostReg, postRegShow, postRegSales, postRegOf, postRegOn, bankRangeRows, bankTabOf, bankAside,
   salesSt, salesOld, PostRun, ledgerOptions, openCompany, acMatches, exactLedger, ledgerInfo, isOwnBank, vtypeFor, postBankToTally, salesPostOneByOne, postAllToTally, txnGo, openCreateLedger, postOwner, postCanSettle, goState, goStep, bankTabGo, salesTabGo */

const G = globalThis;
// S, Store and the like are the program's own top-level consts (not on globalThis): read by name
const hasS = () => typeof S === "object" && !!S;
const fn = (n) => typeof G[n] === "function";
export const ntOn = (page) => !!(hasS() && S.notThrough && S.notThrough.page === page && S.notThrough.cid === S.coId);
export function ntOpen(page) {
  // Purchase: Post to Tally's page (its lists are the row of states' Ready to post, Errors and In Tally)
  if (page === "bills" && fn("goState") && S.tab !== "export") goState("ready", "bills");
  S.notThrough = { page, cid: S.coId, closed: false };
  render(); try { window.scrollTo(0, 0); } catch (e) { /* */ }
}
export function ntClose() { if (hasS()) S.notThrough = null; }

const amt = (n) => (fn("money") ? money(Math.abs(num(n))) : String(n));
const day = (d) => (d && fn("fmtDate") ? fmtDate(String(d).slice(0, 10)) : String(d || ""));
// the register's record of an entry of the page, by the page's own rule (src/js/98)
function regOfBank(cid, r) { const w = fn("postRegShow") ? postRegShow(cid, r) : null; return w && !w.other ? w.reg : null; }
function regOfSale(cid, v) { const w = fn("postRegSales") ? postRegSales(cid, v) : null; if (w) return w.other ? null : w.reg; return fn("postRegOf") ? postRegOf(cid, v.id) || null : null; }

// ---- what FinCom already knows: the voucher in its copy of the client's Tally that is this entry (a suggestion, one press,
// never done by itself). One voucher speaks for one entry at most (two entries after it, or two vouchers alike: "check")
const fold = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["pvt", "ltd", "private", "limited", "the", "and", "company", "llp", "inc", "sundry", "receipts", "payments", "neft", "imps", "rtgs", "upi", "transfer", "account"]);
const toks = (t) => fold(t).split(" ").filter((w) => (w.length > 2 || /\d/.test(w)) && !STOP.has(w));
// every word of the shorter name is in the longer one (numbers too): "Demo Customer 4" is not "Demo Customer 5"
export const nameLike = (a, b2) => { const A = toks(a), B2 = toks(b2); if (!A.length || !B2.length) return false; const [x, y] = A.length <= B2.length ? [A, B2] : [B2, A]; return x.every((w) => y.includes(w)); };
function suggest(rows, b, s) {
  const claims = new Map(), cand = new Map();
  let idx = null;
  rows.forEach((it) => {
    let c = [];
    if (it.kind === "bank" && b) {
      if (!idx) { idx = new Map(); const st = fn("curStmt") ? curStmt() : null, book = (st && b.books && b.books[st.acctId] && b.books[st.acctId].entries) || [];
        book.forEach((v) => { if (!v || /TDSDESK:/i.test(String(v.narr || ""))) return; [["o", v.credit], ["i", v.debit]].forEach(([k, a]) => { if (num(a)) { const key = v.date + "|" + k + "|" + num(a).toFixed(2); (idx.get(key) || idx.set(key, []).get(key)).push(v); } }); }); }
      const r = it.x, out = !!num(r.debit), key = r.date + "|" + (out ? "o" : "i") + "|" + (num(r.debit) || num(r.credit)).toFixed(2);
      c = (idx.get(key) || []).filter((v) => nameLike(v.party, r.dec && r.dec.name) || nameLike(v.party, r.ledger));
      c = c.map((v) => ({ v, type: v.vt || "Voucher", no: v.vn || "", date: v.date, party: v.party || "" }));
    } else if (it.kind === "sale" && s) {
      const v = it.x, who = v.x.customerName || v.customerLedger || "";
      if (who) c = ((s.copySeen) || []).filter((x) => x && x.party && fold(x.number) === fold(v.x.number) && String(x.date || "").replace(/-/g, "") === String(v.x.date || "").replace(/-/g, "") && nameLike(x.party, who))
        .map((x) => ({ v: x, type: x.type || "Sales", no: x.number || "", date: String(x.date || "").replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3"), party: x.party || "" }));
    }
    if (c.length) { cand.set(it, c); c.forEach((x) => claims.set(x.v, (claims.get(x.v) || 0) + 1)); }
  });
  cand.forEach((c, it) => { it.sug = c.length === 1 && claims.get(c[0].v) === 1 ? { kind: "one", t: c[0] } : { kind: "many", n: Math.max(c.length, ...c.map((x) => claims.get(x.v))) }; });
  rows.forEach((it) => { if (!it.sug && it.p.sub === "partial_batch" && /most likely made/.test(it.p.words)) it.sug = { kind: "made" }; });
}

// the page's entries under Didn't go through and closed: {rows: [item], closed: [item]}; item {key, id, date, party, amount, p,
// kind, x, sug, stale}. Worked out once for each version of what it is made of (the register's read, the lines, invoices
// and bills saved, the postings, the checks), not at each drawing
const LISTS = new Map();
const rv = (o) => (o && typeof o === "object" && fn("revOf") ? revOf(o) : 0);
function verOf(page, cid) {
  const b = fn("B") ? B() : null, s = fn("SL") ? SL() : null;
  return [page, cid, rv(G.PostReg && PostReg.by[cid]), G.PostReg && PostReg.readable, typeof BANK_REV === "number" ? BANK_REV : 0, typeof SALES_REV === "number" ? SALES_REV : 0,
    typeof ENTRY_REV === "number" ? ENTRY_REV : 0, b ? [rv(b), rv(b.rows), b.rows.length, b.cur, !!b.loading, rv(b.books)].join(":") : "", s ? [rv(s), rv(s.list), s.list.length, rv(s.copySeen), !!s.loading].join(":") : "",
    typeof CloudJobs === "object" ? rv(CloudJobs.list) : 0, typeof PostChecks === "object" ? rv(PostChecks.by[cid]) : 0, owner() ? 1 : 0, Math.floor(Date.now() / 60000), hasS() && S.cardTab ? 1 : 0,
    typeof PostFlags === "object" ? rv(PostFlags.removed) + ":" + (PostFlags.removed ? PostFlags.removed.size : 0) : "", PostDup.by[cid] ? PostDup.by[cid].at : 0, PostDup.off ? 1 : 0].join("|");
}
// a line in a Tally file not seen in Tally for 7 days (src/js/22 bankFiledStale): stuck, Send again through bankFileResend
export function filedItem(r, name) {
  const days = Math.max(7, Math.floor((Date.now() - Date.parse(r.sentAt)) / 864e5));
  const p = { main: "stuck", sub: "file_not_seen", words: "In a Tally file " + days + " days ago, not seen in Tally — import it or send again.",
    fix: "If the file was imported into Tally, update FinCom’s copy of Tally and it is marked In Tally. If not, Send again: FinCom’s record is read first, and a line it has in Tally is never sent.",
    action: "resend_file", name: "", raw: "", closed: false, closedAs: "", closedNote: "", closedAt: "", since: r.sentAt, reg: { state: "file", fincom_id: "", entry_id: String(r.id), kind: "bank" } };
  return { key: "bank:" + r.id, id: String(r.id), kind: "bank", date: r.date, party: [r.ledger || name, String(r.narr || "").slice(0, 80)].filter(Boolean).join(" · "), amount: num(r.debit) || num(r.credit), dr: !!num(r.debit), p, x: r,
    who: name || r.ledger || "", narr: String(r.narr || "").slice(0, 120), vt: num(r.debit) ? "Payment" : "Receipt", no: (r.dec && (r.dec.chq || r.dec.utr)) || "" };
}
// (next-bank-held-release) a Ready line held for a check in Tally (src/js/96 bankKeptIs): its own reason, and the two ways out
export function keptItem(r, name) {
  const p = { main: "stuck", sub: "held_check", words: r.postError || "FinCom has this line as sent to Tally once, and no read of Tally proved it gone: check in Tally.",
    fix: "Look in Tally for this line. If it is there: It’s in Tally – mark posted. If it is not: an owner presses Not in Tally – release (it then goes back to Ready to post).",
    action: "kept", name: "", raw: "", closed: false, closedAs: "", closedNote: "", closedAt: "", since: r.sentAt || r.checkKeep || "", reg: { state: "kept", fincom_id: "", entry_id: String(r.id), kind: "bank" } };
  return Object.assign(filedItem(r, name), { p });
}
export function ntList(page, cid) {
  cid = cid || (hasS() ? S.coId : "");
  if (!cid) return { rows: [], closed: [] };
  const k = verOf(page, cid), m = LISTS.get(page);
  if (m && m.k === k) return m.v;
  const v = ntListNow(page, cid);
  LISTS.set(page, { k, v });
  return v;
}
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const tpMonth = (id) => (String(id).match(/^dc-tp-(\d{6})-/) || [])[1] || "", tpPart = (id) => Number((String(id).match(/-p?(\d+)$/) || [])[1]) || 0;
function ntListNow(page, cid) {
  const out = { rows: [], closed: [] };
  installHolds();
  const put = (it) => { if (!it.p) return; if (it.p.closed) out.closed.push(it); else if (isGone(it.p)) out.rows.push(it); };
  const b = fn("B") ? B() : null, s = fn("SL") ? SL() : null;
  if (page === "bank") {
    if (!b || b.cid !== cid || b.loading || !fn("bankRangeRows")) return out;
    const tags = new Set();
    b.rows.forEach((r) => {
      if (fn("postRegTag")) tags.add(String(postRegTag(r)));
      const t = fn("bankTabOf") ? bankTabOf(r) : ""; if (t !== "gone" && t !== "closed") return;
      const name = (r.dec && r.dec.name) || "";
      // (review of ed5bbc156) a line in a Tally file not seen in Tally for 7 days: no register record, its own reason
      if (fn("bankFiledStale") && bankFiledStale(r)) { put(filedItem(r, name)); return; }
      if (fn("bankKeptIs") && bankKeptIs(r)) { put(keptItem(r, name)); return; }
      const g = regOfBank(cid, r); if (!g) return;
      put({ key: "bank:" + r.id, id: String(r.id), kind: "bank", date: r.date, party: [r.ledger || name, String(r.narr || "").slice(0, 80)].filter(Boolean).join(" · "), amount: num(r.debit) || num(r.credit), dr: !!num(r.debit), p: problem(g, cid, Date.now(), [r.ledger].concat((r.splits || []).map((x) => x && x.ledger)).filter(Boolean)), x: r,
        who: name || r.ledger || "", narr: String(r.narr || "").slice(0, 120), vt: g.vch_type || (num(r.debit) ? "Payment" : "Receipt"), no: g.vch_no || (r.dec && (r.dec.chq || r.dec.utr)) || "" });
    });
    // (the client's other statements too, from the register alone: a line's id is its statement's id and its place, so a
    // card's statements count on Purchase › Credit cards and a bank account's on Bank; a statement no longer here: Bank)
    if (fn("postRegOn") && postRegOn(cid)) {
      const ids = new Set(b.rows.map((r) => String(r.id))), co = fn("CO") ? CO(cid) : null;
      const isCard = (g) => { const st = (b.stmts || []).find((x) => String(g.entry_id || "").startsWith(x.id + "-")); return !!st && fn("cardStmtIs") && !!cardStmtIs(co, st); };
      PostReg.by[cid].rows.forEach((g) => {
        if (g.kind !== "bank" || ids.has(String(g.entry_id)) || tags.has(String(g.fincom_id)) || isCard(g) !== !!S.cardTab) return;
        put({ key: "bankx:" + g.fincom_id, id: String(g.entry_id || g.fincom_id), kind: "bankOther", date: g.vch_date, party: [g.vch_type, g.vch_no].filter(Boolean).join(" ") + " · another statement", amount: num(g.amount), p: problem(g, cid), x: { reg: g },
          who: "A line of another statement", vt: g.vch_type || "", no: g.vch_no || "" });
      });
    }
  } else if (page === "sales") {
    if (!s || s.cid !== cid || s.loading || !fn("salesSt")) return out;
    s.list.forEach((v) => {
      const t = salesSt(v); if (t !== "gone" && t !== "closed") return;
      const g = regOfSale(cid, v); if (!g) return;
      put({ key: "sale:" + v.id, id: String(v.id), kind: "sale", date: v.x && v.x.date, party: [(v.x && v.x.customerName) || v.customerLedger || "", v.x && v.x.number ? "Invoice " + v.x.number : ""].filter(Boolean).join(" · "), amount: num(v.x && v.x.total), p: problem(g, cid, Date.now(), [v.customerLedger].filter(Boolean)), x: v,
        who: (v.x && v.x.customerName) || v.customerLedger || "", vt: g.vch_type || "Sales", no: (v.x && v.x.number) || g.vch_no || "" });
    });
  } else if (page === "bills") {
    const seen = new Set(), all = postRowsAll(cid) || [], removed = (x) => typeof PostFlags === "object" && PostFlags.removedNow && PostFlags.removedNow(x);
    all.forEach((x) => {
      if (!x.st || (x.st.tab !== "errors" && x.st.tab !== "topost") || removed(x) || seen.has(x.id) || !billGone(x, cid)) return; seen.add(x.id);
      const g = x.reg, d = x.d || {}, journal = postKind(x) === "journal";
      const what = journal ? [g.vch_type || "Journal", g.vch_no].filter(Boolean).join(" ") : d.no ? "Bill " + d.no : "";
      put({ key: "post:" + x.key, id: String(x.id), kind: journal ? "journal" : "bill", date: d.date || g.vch_date, party: [d.party, what].filter(Boolean).join(" · ") || "Entry " + x.id,
        amount: num(d.amount) || num(g.amount), p: problem(g, cid, Date.now(), x.e && x.e.snapshot ? (x.e.snapshot.lines || []).map((l) => l.ledger).filter(Boolean) : undefined), x,
        who: d.party || (journal ? "" : "Entry " + x.id), vt: d.vchType || g.vch_type || (journal ? "Journal" : "Purchase"), no: journal ? g.vch_no || d.no || "" : d.no || "" });
    });
    // a bill deleted from the list (Delete: deleted in FinCom too, so it can be uploaded again): under Closed
    const d = fn("D") ? D(cid) : null;
    if (d && d.entries && fn("postRegOf")) Object.values(d.entries).forEach((e) => {
      if (!e || !e.ntDel || seen.has(String(e.id))) return; const g = postRegOf(cid, e.id); if (!g || !g.closed_at) return;
      seen.add(String(e.id));
      put({ key: "bill:" + e.id, id: String(e.id), kind: "bill", date: e.x && e.x.invoiceDate, party: [e.x && e.x.vendorName, e.x && e.x.invoiceNo ? "Bill " + e.x.invoiceNo : ""].filter(Boolean).join(" · "), amount: num(e.x && e.x.total), p: problem(g, cid), x: { id: e.id, e, reg: g },
        who: (e.x && e.x.vendorName) || "", vt: g.vch_type || "Purchase", no: (e.x && e.x.invoiceNo) || "" });
    });
  } else if (page === "payroll") {
    if (!fn("postRegOn") || !postRegOn(cid)) return out;
    const seen = new Set(), inT = new Map();
    // a month in Tally (a later part of it): the parts before it Tally set aside are stale copies
    PostReg.by[cid].rows.forEach((g) => { const id = String(g.entry_id || g.fincom_id || ""), m = tpMonth(id); if (m && g.state === "in_tally") { const was = inT.get(m); if (!was || tpPart(id) > was.part) inT.set(m, { part: tpPart(id), g }); } });
    PostReg.by[cid].rows.forEach((g) => {
      const id = String(g.entry_id || g.fincom_id || "");
      if (!/^dc-tp-/.test(id) || seen.has(id)) return; seen.add(id);
      const later = inT.get(tpMonth(id)), it = { key: "pay:" + id, id, kind: "payroll", date: g.vch_date, party: [g.vch_type || "Payroll", g.vch_no].filter(Boolean).join(" ") + (g.company ? " · " + g.company : ""), amount: num(g.amount), p: problem(g, cid), x: { id, reg: g },
        who: "Salaries of " + (tpMonth(id) ? MONTHS[Number(tpMonth(id).slice(4)) - 1] + " " + tpMonth(id).slice(0, 4) : "the month") + (tpPart(id) ? ", part " + tpPart(id) : ""), vt: g.vch_type || "Payroll", no: g.vch_no || "" };
      if (later && later.part > tpPart(id)) it.stale = { vch: [later.g.vch_type || "Payroll", later.g.vch_no].filter(Boolean).join(" ") || "a later part" };
      put(it);
    });
  }
  if (out.rows.length) suggest(out.rows, page === "bank" ? b : null, page === "sales" ? s : null);
  const by = (a, b2) => String(b2.date || "").localeCompare(String(a.date || ""));
  out.rows.sort(by); out.closed.sort(by);
  return out;
}
export const ntCount = (page, cid) => ntList(page, cid).rows.length;

// ---- the actions: each one an existing function of FinCom; none here: the words only (ntButton returns null)
const owner = () => fn("postOwner") && postOwner();
const settle = () => (fn("postCanSettle") ? postCanSettle() : owner());
const stub = (it) => ({ id: it.id, reg: it.p.reg, d: { no: it.party.split(" · ")[0] || it.id } });
function goEntry(it) {
  ntClose();
  if (it.kind === "bank" && fn("txnGo")) return txnGo("bank", it.id);
  if (it.kind === "sale" && fn("txnGo")) return txnGo("sale", it.id);
  if (it.kind === "bill" && fn("txnGo")) return txnGo("bill", it.id);
  render();
}
// the one-press action an item's reason names, or null (words only): {label, run}
// Send again (or, in review, Check Tally and send again: the FinCom Bridge looks in Tally first): only ever on a person's press
export function ntAgain(it) {
  const p = it.p, st = p.reg.state, cid = S.coId;
  if (st === "needs_review") return settle() ? { label: ACT_WORDS.retake, run: () => PostReg.release(cid, stub(it), p.main === "exception") } : null;
  // (bank audit BANK-03) queued for over a day with no word: the old posting taken back first, then sent once (never blind)
  if (st === "queued" && (p.sub === "not_sent_long" || p.sub === "not_taken")) { const r0 = ntAgain(Object.assign({}, it, { p: Object.assign({}, p, { reg: Object.assign({}, p.reg, { state: "refused" }) }) }));
    return r0 ? { label: r0.label, run: () => sendAgainQueued(p.reg, cid, async () => { if (typeof CloudJobs === "object") { try { await CloudJobs.load(true); } catch (e) { /* the send's own checks */ } } return r0.run(); }) } : null; }
  if (st !== "refused") return null;   // queued or sent: FinCom puts it back by itself (said in the fix)
  if (it.kind === "bank" && fn("postBankToTally")) return { label: ACT_WORDS.resend, run: () => { sendNow([it.id]); return postBankToTally([it.id]); } };
  if (it.kind === "sale" && fn("salesPostOneByOne")) return { label: ACT_WORDS.resend, run: () => { sendNow([it.id]); return salesPostOneByOne([it.id]); } };
  if (it.kind === "bill" && fn("postAllToTally")) return { label: ACT_WORDS.resend, run: () => postAllToTally({ kind: "bill", id: it.id }, cid) };
  return null;
}
export function ntAction(it, page) {
  const p = it.p, a = p.action, cid = S.coId, b = fn("B") ? B() : null;
  const again = () => ntAgain(it);
  switch (a) {
    case "create_ledger": return p.name && fn("openCreateLedger") && b && b.cid === cid ? { label: "Create ledger “" + p.name + "”", run: () => openCreateLedger(p.name, it.kind === "bank" ? it.id : null) } : null;
    case "open_company": return { label: ACT_WORDS.open_company, run: () => { ntClose(); goTallyPage("computers"); } };
    // (only where the posting's bridge is known to be older than 2.5.34, which numbers such vouchers itself; never payroll)
    case "install_bridge": { const v = it.kind === "payroll" ? "" : bridgeOf(p.reg); return v && verLess(v, "2.5.34") ? { label: ACT_WORDS.install_bridge + " (this computer has " + v + ")", run: () => { ntClose(); goTallyPage("computers", { bridgeDetails: true }); } } : null; }
    case "resend": case "retake": return again();
    case "kept": return it.kind === "bank" && fn("bankKeptRole") && bankKeptRole() !== "look" ? { label: "It’s in Tally – mark posted", run: () => bankKeptMark(it.id) } : null;
    case "resend_file": return it.kind === "bank" && fn("bankFileResend") ? { label: ACT_WORDS.resend, run: () => bankFileResend(it.id) } : null;
    case "accept_in_tally": return settle() && G.PostReg && typeof PostReg.markPosted === "function" ? { label: ACT_WORDS.accept_in_tally, run: () => PostReg.markPosted(cid, stub(it)) } : null;
    case "edit_entry": return ["bank", "sale", "bill"].includes(it.kind) ? { label: ACT_WORDS.edit_entry, run: () => goEntry(it) } : null;
    case "move_posting": return fn("goState") ? { label: ACT_WORDS.move_posting, run: () => { ntClose(); goState("ready", "bills"); } } : null;
    // (next-zero-exceptions) Send anyway: the invoice sent again as it is, its number kept (salesSendAnyway, src/js/26-sales-invoice.js)
    case "send_anyway": return it.kind === "sale" && fn("salesSendAnyway") ? { label: ACT_WORDS.send_anyway, run: () => { sendNow([it.id]); return salesSendAnyway(it.id); } } : null;
    default: return null;   // create_employee: no function of FinCom does it from here (the words say how)
  }
}
const closable = (it) => !!it && !!it.p && !it.p.closed && ["refused", "needs_review"].includes(it.p.reg.state) && !!it.p.reg.fincom_id;
// how safe a Delete is: "safe" (refused: Tally made nothing of it), "held" (in review: Tally may hold a copy in its Import
// Exceptions; a person says they checked Tally and deleted it there), "check" (the outcome is not known, it may already be in
// Tally: Check Tally first, the bridge looks; once it did not find it, "held"), "" (not deletable)
const MAYBE = new Set(["no_answer", "partial_batch", "ignored", "being_checked", "stopped_part_way", "not_finished", "duplicate_guard"]);
// (next-held-eta) the firm's held entries' daily rechecks (tally_post_rechecks; migration 202's read policy: the firm's own
// rows), read at most once in 5 minutes while a held entry is drawn; not readable: no time line
const RK = { m: null, at: 0, busy: false };
function recheckOf(g) {
  if (!RK.busy && Date.now() - RK.at > 300000 && typeof TCloud === "object" && TCloud.on()) {
    RK.busy = true;
    TCloud.restAll("tally_post_rechecks?select=job_id,fincom_id,state,next_at,words&state=in.(open,person)")
      .then((rows) => { RK.m = new Map([].concat(rows || []).map((x) => [x.job_id + "|" + x.fincom_id, x])); if (typeof render === "function") render(); })
      .catch(() => { /* the next look, in 5 minutes */ })
      .finally(() => { RK.busy = false; RK.at = Date.now(); });
  }
  return (RK.m && RK.m.get(g.job_id + "|" + g.fincom_id)) || null;
}
// (2.5.39, next-parked-read) a held entry's book's latest list of Tally's parked entries (tally_parked_lists, migration 259:
// the firm's own rows), read at most once in 5 minutes a book while a held entry is drawn; not readable (no 259 yet): no line. Shown only:
// nothing is sent or settled by it
const PK = new Map();   // book -> {row, at, busy}
function parkedOf(g) {
  const k = g && g.book_id ? String(g.book_id) : "";
  if (!k) return null;
  const c = PK.get(k) || { row: null, at: 0, busy: false };
  PK.set(k, c);
  if (!c.busy && Date.now() - c.at > 300000 && typeof TCloud === "object" && TCloud.on()) {
    c.busy = true;
    // the last 9 days only (a "can't list" stands 7 days; restAll pages by its own limit)
    TCloud.restAll("tally_parked_lists?select=read_at,ok,items,more&book_id=eq." + encodeURIComponent(k) + "&read_on=gte." + new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10) + "&order=read_on.desc")
      .then((rows) => { c.row = [].concat(rows || [])[0] || null; if (typeof render === "function") render(); })
      .catch(() => { /* the next look, in 5 minutes */ })
      .finally(() => { c.busy = false; c.at = Date.now(); });
  }
  return c.row;
}
// (the independent review) nothing said of an entry sent, queued or changed after the bridge read Tally
const parkedOfReg = (g) => (g && g.state === "needs_review" ? parkedLine(g.fincom_id, parkedOf(g), entryMovedAt(g)) : "");
const checkOf = (it) => { const g = it.p.reg; return typeof PostChecks === "object" && g.job_id ? PostChecks.of(S.coId, g.job_id, String(g.entry_id || g.fincom_id)) : null; };
export function delKind(it) {
  if (!closable(it)) return "";
  if (MAYBE.has(it.p.sub)) { const ck = checkOf(it); return ck && ck.state === "notseen" ? "held" : it.p.reg.job_id ? "check" : "held"; }
  return it.p.reg.state === "needs_review" ? "held" : "safe";
}
async function checkFirst(it) {
  const g = it.p.reg;
  try {
    const r = await TCloud.rpc("tally_post_settle_ask", { p_job: String(g.job_id), p_id: String(g.entry_id || g.fincom_id), p_why: "Before it is deleted from FinCom's list: is it in Tally?" });
    toast(r && r.ok === false ? "Not asked: " + String(r.error || "FinCom's cloud did not take it") + "." : "Asked: the FinCom Bridge looks in Tally for it; nothing is sent. Delete is offered once it has not found it.");
  } catch (e) { toast("Not asked: " + String((e && e.message) || e).replace(/^ERROR:\s*/i, "")); }
  if (typeof PostChecks === "object") await PostChecks.load(S.coId, true);
  render();
}
const nowWords = () => { const d = new Date(Date.now() + 19800000), p2 = (n) => String(n).padStart(2, "0"); return day(d.toISOString().slice(0, 10)) + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + " IST"; };
const meName = () => { try { return (S.account && S.account.me && (S.account.me.name || S.account.me.email)) || (fn("whoAmI") ? whoAmI() : "") || "a member"; } catch (e) { return "a member"; } };
// close entries of the register, 2,000 ids a call at most (the function's own limit): {closed, reopened, skipped: [...]}
export async function closeIds(ids, as, note, reopen) {
  const out = { closed: 0, reopened: 0, skipped: [], error: "" };
  for (let i = 0; i < ids.length; i += 2000) {
    try {
      const r = await TCloud.rpc("tally_post_register_close", { p_fincom_ids: ids.slice(i, i + 2000), p_as: reopen ? null : as, p_note: note, p_reopen: !!reopen });
      if (r && r.ok === false) { out.error = String(r.error || "Nothing was changed."); break; }
      out.closed += Number((r && r.closed) || 0); out.reopened += Number((r && r.reopened) || 0); out.skipped = out.skipped.concat((r && r.skipped) || []);
    } catch (e) { out.error = /42883|PGRST202|does not exist/i.test(String((e && e.message) || e)) ? "FinCom's cloud cannot close entries yet (migration 243)" : String((e && e.message) || e).replace(/^ERROR:\s*/i, ""); break; }
  }
  return out;
}
const said = (o, done) => o.error ? (o.closed || o.reopened ? done + " Then it stopped: " + o.error + "." : "Nothing was changed: " + o.error + ".")
  : !(o.closed || o.reopened) && o.skipped.length ? "Nothing was changed: " + o.skipped[0].why + "." : done + (o.skipped.length ? " " + o.skipped.length + " left as they were (" + o.skipped[0].why + ")." : "");
async function afterClose() { await PostReg.load(S.coId, true); render(); }

// the entry here, as FinCom keeps it, marked deleted from the list (or not, on Reopen): so the same statement, invoice or
// bill uploaded again comes in again and is posted afresh (src/js/96-bank-overlap.js, src/js/26, src/js/98 postRegAfresh and
// lib/notThrough.js bankNewRows / postReleased read ntDel; a bill is deleted in FinCom, restorable)
function markLocal(items, on, note) {
  const cid = S.coId, b = fn("B") ? B() : null, s = fn("SL") ? SL() : null, d = fn("D") ? D(cid) : null, at = new Date().toISOString();
  let bank = 0, sales = 0;
  items.forEach((it) => {
    const x = it.x;
    if (it.kind === "bank" && x && b && b.cid === cid) {
      if (on) { x.ntDel = at; if (fn("bankUntag")) bankUntag(b, x); } else delete x.ntDel;
      bank++;
    } else if (it.kind === "sale" && x && s && s.cid === cid) {
      if (on) { x.ntDel = at; if (x.hash) { x.ntHash = x.hash; x.hash = ""; } } else { delete x.ntDel; if (x.ntHash && !x.hash) x.hash = x.ntHash; delete x.ntHash; }
      sales++;
    } else if (it.kind === "bill" && d && d.entries) {
      const e = d.entries[it.id]; if (!e) return;
      if (on && e.status !== "deleted") { if (e.status === "approved" && fn("unapply")) unapply(e, cid, { force: true }); e.ntDel = at; if (fn("softDeleteEntry")) softDeleteEntry(e, note); else e.status = "deleted"; }
      else if (!on && e.ntDel) { delete e.ntDel; if (e.status === "deleted" && fn("billRestore")) billRestore(e.id); }
      if (typeof Store === "object" && Store.saveEntry) Store.saveEntry(cid, e);
    }
  });
  try { if (bank && fn("saveBank")) saveBank({ rows: true }, b); if (sales && fn("saveSales")) saveSales(); if (fn("refreshStats")) refreshStats(cid); } catch (e) { /* kept with the next save */ }
}
export const DEL_WARN = "This takes the entry off FinCom's list; nothing in Tally is changed. The entry may already be in Tally, or a copy may be sitting in Tally's Import Exceptions: look in Tally, and delete that copy there too, or it may be accepted later and booked twice.";
export const SURE = "I checked Tally: this entry is not in the books, and I deleted its copy from Import Exceptions";
const e1 = (t) => (fn("esc") ? esc(t) : String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]));
// Delete (one or many): the entries leave FinCom's list (the register closes them as superseded, with who and when); nothing
// in Tally is touched; Closed (n) lists them with Reopen. One Tally may hold (in review) asks the person's own word, once,
// naming them; one whose outcome is not known is not offered until Tally was checked. Payroll: "close this copy" (a month
// is made again from its sheet, never by uploading a file again)
export async function deleteItems(items, notShown) {
  const list = items.filter((it) => ["safe", "held"].includes(delKind(it)));
  if (!list.length) { toast("Nothing to delete: only an entry Tally refused, or one Tally was checked for, can be taken off the list."); return; }
  const held = list.filter((it) => delKind(it) === "held"), one = list.length === 1, pay = list.every((it) => it.kind === "payroll");
  const what = (it) => [day(it.date), it.party, amt(it.amount)].filter(Boolean).join(" · ");
  const a = await askConfirm({ title: (pay ? "Close " : "Delete ") + (one ? (list[0].party || list[0].id) : list.length + " entries") + (pay ? " (this copy)?" : " from FinCom's list?"), ok: pay ? "Close this copy" : one ? "Delete" : "Delete " + list.length, danger: true,
    body: "<p>" + e1(DEL_WARN) + "</p>" + (pay ? '<p class="note">The month is not posted again by this: make it again from its salary sheet on the Payroll page if it is needed.</p>'
      : '<p class="note">The entry moves to Closed, where Reopen brings it back. To post it afresh, upload the statement, sheet or invoice again.</p>') +
      (held.length ? '<p><b>Tally may hold ' + (held.length === 1 ? "this entry" : "these " + held.length + " entries") + ' in its Import Exceptions:</b></p><ul data-nt-held-list="">' + held.map((it) => "<li>" + e1(what(it)) + "</li>").join("") + "</ul>" +
        '<label class="chk"><input type="checkbox" id="ntSure"> ' + e1(SURE) + "</label>" : "") +
      (notShown > 0 ? '<p data-nt-hidden-n="' + notShown + '"><b>Including ' + notShown + " not shown on the page.</b> See the list:</p>" : "") +
      (list.length > 1 ? '<details data-nt-all-list=""' + (notShown > 0 ? " open" : "") + "><summary>All " + list.length + " entries</summary><ul>" + list.map((it) => "<li>" + e1(what(it)) + "</li>").join("") + "</ul></details>" : "") +
      '<div class="bk-form one"><label><span>Why (optional)</span><input id="ntDelWhy" maxlength="200" placeholder="Uploaded twice"></label></div>',
    read: () => ({ why: ((document.getElementById("ntDelWhy") || {}).value || "").trim(), sure: !!(document.getElementById("ntSure") || {}).checked }),
    validate: (d) => (held.length && !(d && d.sure) ? "Tick that you checked Tally and deleted its copy from Import Exceptions." : "") });
  if (!a || !a.ok) return;
  const note = (pay ? "Closed this copy from FinCom's list by " : "Deleted from FinCom's list by ") + meName() + " on " + nowWords() + (held.length ? " (checked Tally; its Import Exceptions copy deleted)" : "") + ((a.data && a.data.why) ? ": " + a.data.why : "");
  const o = await closeIds(list.map((it) => String(it.p.reg.fincom_id)), "superseded", note, false);
  const skip = new Set(o.skipped.map((x) => String(x.id)));
  if (o.closed) markLocal(list.filter((it) => !skip.has(String(it.p.reg.fincom_id))), true, note);
  toast(said(o, pay ? "Closed; it is under Closed." : one ? "Deleted from FinCom's list; it is under Closed." : o.closed + " deleted from FinCom's list; they are under Closed."));
  if (S.notThrough) S.notThrough.sel = [];
  await afterClose();
}
// Close (one entry): as a duplicate (Tally already has it), or superseded; note prefilled when FinCom knows it
async function closeAs(it, seen, as) {
  const a = await askConfirm({ title: "Close " + (it.party || it.id) + "?", ok: "Close it",
    body: "<p>Only an entry that must not go to Tally at all: a second copy of one already there, or one replaced by another entry. It leaves this list; nothing is sent to Tally and nothing is deleted. Your name, the time and the note are kept, and it can be reopened.</p>" +
      '<div class="bk-form one"><label><span>Closed as</span><select id="ntAs"><option value="duplicate"' + (as === "superseded" ? "" : " selected") + '>Duplicate (Tally already has it)</option><option value="superseded"' + (as === "superseded" ? " selected" : "") + '>Superseded (another entry replaced it)</option></select></label>' +
      '<label><span>Note: of what, and why</span><input id="ntNote" maxlength="400" placeholder="Same as Receipt 3397 posted on 12-Dec" value="' + e1(seen || "") + '"></label></div>',
    read: () => ({ as: (document.getElementById("ntAs") || {}).value || "duplicate", note: ((document.getElementById("ntNote") || {}).value || "").trim() }),
    validate: (d) => (d && d.note ? "" : "Write of what it is a duplicate, and why (kept with your name).") });
  if (!a || !a.ok) return;
  const o = await closeIds([String(it.p.reg.fincom_id)], a.data.as, a.data.note + " (" + meName() + ", " + nowWords() + ")", false);
  toast(said(o, "Closed: it is no longer listed under Didn't go through."));
  await afterClose();
}
// the live copy of a deleted entry that was uploaded again (Reopen would make two of it)
export function liveCopy(it) {
  const x = it.x || {}, cid = S.coId;
  if (it.kind === "bank") {
    // by its fingerprint across the account's statements (the index b.keys names the statement holding it now), or the
    // line that claimed it in FinCom's cloud; the open statement's own copy first
    const b = fn("B") ? B() : null; if (!b || !x.fp) return "";
    const r = b.rows.find((q) => q !== x && q.fp === x.fp && !q.ntDel); if (r) return "the line of " + day(r.date) + " for " + amt(num(r.debit) || num(r.credit)) + " uploaded again";
    const k = b.keys ? b.keys[x.fp] : "", own = fn("postRegSidOf") ? postRegSidOf(b, x.id) : "", st = k && k !== own ? (b.stmts || []).find((q) => q.id === k) : null;
    if (st) return "the same line uploaded again in the statement of " + [st.bank, day(st.from) + " – " + day(st.to)].filter(Boolean).join(" ");
    const g = it.p && it.p.reg; if (g && g.claimed_by && String(g.claimed_by) !== String(x.id)) return "the line uploaded again that took this entry";
    return "";
  }
  if (it.kind === "sale") { const s = fn("SL") ? SL() : null, no = fold(x.x && x.x.number), v = s && no ? s.list.find((q) => q !== x && !q.ntDel && fold(q.x && q.x.number) === no) : null; return v ? "invoice " + v.x.number + " uploaded again" : ""; }
  if (it.kind === "bill") { const d = fn("D") ? D(cid) : null, e = x.e || (d && d.entries[it.id]), no = fold(e && e.x && e.x.invoiceNo), who = fold(e && e.x && e.x.vendorName);
    const c = d && e && no ? Object.values(d.entries).find((q) => q && q.id !== e.id && q.status !== "deleted" && fold(q.x && q.x.invoiceNo) === no && fold(q.x && q.x.vendorName) === who) : null;
    return c ? "bill " + c.x.invoiceNo + " of " + c.x.vendorName + " uploaded again" : ""; }
  return "";
}
async function reopen(it) {
  // (review L5) the live-copy guard is for an entry deleted from FinCom's list and uploaded again; a close as a duplicate
  // (by a person, or by FinCom from Tally's books) rests on its twin being live: Reopen is the person's word that it is not
  const live = /^Deleted from FinCom/.test(String(it.p.closedNote || "")) ? liveCopy(it) : "";
  if (live) { toast("Not reopened: " + live + " is the live copy now. Reopening this one could post the entry twice."); return; }
  const a = await askConfirm({ title: "Reopen " + (it.party || it.id) + "?", ok: "Reopen",
    body: '<p>It comes back under Didn\'t go through, as Tally left it.</p><div class="bk-form one"><label><span>Why</span><input id="ntWhy" maxlength="400" placeholder="Not a duplicate after all"></label></div>',
    read: () => ({ note: ((document.getElementById("ntWhy") || {}).value || "").trim() }), validate: (d) => (d && d.note ? "" : "Say why (kept with your name).") });
  if (!a || !a.ok) return;
  const o = await closeIds([String(it.p.reg.fincom_id)], null, a.data.note + " (" + meName() + ", " + nowWords() + ")", true);
  if (o.reopened) markLocal([it], false, "");
  toast(said(o, "Reopened: it is back under Didn't go through."));
  await afterClose();
}

const vchWords = (t) => [t.type, t.no].filter(Boolean).join(" ") + (t.date ? " of " + day(t.date) : "") + (t.party ? " (" + t.party + ")" : "");
export function seenInTally(it) { return it && it.sug && it.sug.kind === "one" ? it.sug.t : null; }

// ---- what FinCom proved of the client's records (migration 247): asked once a register read (and at most every 10 minutes);
// proven duplicates are closed by the cloud and records Tally has marked In Tally, then the register is read again
const ASKED = {};
function askProof(cid) {
  if (!cid || !G.PostReg || !PostReg.by[cid] || PostDup.off || PostDup.busy[cid]) return;
  const key = PostReg.by[cid].got || PostReg.by[cid].at, a = ASKED[cid], age = a ? Date.now() - a.at : Infinity;
  if (a && age < 600000 && (a.key === key || age < 60000)) return;
  ASKED[cid] = { key, at: Date.now() };
  setTimeout(() => PostDup.load(cid, true, async () => { await PostReg.load(cid, true); if (G.render) render(); }), 0);
}
// a record alike in Tally, when FinCom's cloud cannot say (migration 247 not run): never closed by itself
function twinOf(it) {
  const g = it.p.reg, s = G.PostReg && PostReg.by[S.coId];
  const t = s ? regTwins(s.rows, g) : [];
  return t.length ? { n: t.length, type: t[0].vch_type, no: t[0].vch_no, date: t[0].vch_date } : null;
}
const sentWords = (g) => { const t = g && (g.sent_at || g.queued_at); return t ? day(String(t).slice(0, 10)) : ""; };
const quickClose = async (it, note) => {
  const o = await closeIds([String(it.p.reg.fincom_id)], "duplicate", note + " (" + meName() + ", " + nowWords() + ")", false);
  toast(said(o, "Closed as a duplicate: it is under Closed, where Reopen brings it back."));
  await afterClose();
};

// (review M2) Post again on an entry that may have been closed in the background (FinCom's cloud, another browser): the
// register read afresh first; closed: said, and nothing is sent
function guarded(it, run) {
  return async () => {
    const cid = S.coId, fid = String(it.p.reg.fincom_id);
    try { await PostReg.load(cid, true); } catch (e) { /* the read as it was */ }
    const s = G.PostReg && PostReg.by[cid], g = s ? s.rows.find((r) => String(r.fincom_id) === fid) : null;
    if (g && g.closed_at) { toast("Not sent: this entry was just closed as a duplicate (" + String(g.closed_note || "").slice(0, 140) + "). It is under Closed; Reopen it first if it is not in Tally."); render(); return; }
    return run();
  };
}
// (review M1) Close selected as duplicates: entries in Tally under another bank ledger named in a confirm first; then one
// call each, the real count said, and each one not closed with its reason
async function closeDups(sel) {
  const list = sel.filter((x) => x.dupNote);
  if (!list.length) { toast("None of the ticked entries has a match in Tally."); return; }
  const other = list.filter((x) => x.dupLedgers);
  if (other.length) {
    const a = await askConfirm({ title: "Close " + list.length + (list.length === 1 ? " entry" : " entries") + " as duplicates?", ok: "Close " + list.length, danger: true,
      body: "<p>" + e1(other.length === 1 ? "This entry's match in Tally is under another bank ledger:" : "These entries' matches in Tally are under another bank ledger:") + "</p><ul data-nt-ledgers=\"\">" +
        other.map((x) => "<li>" + e1([day(x.date), x.party, amt(x.amount)].filter(Boolean).join(" · ") + ": in Tally under " + x.dupLedgers[1] + ", not " + x.dupLedgers[0]) + "</li>").join("") + "</ul>" +
        "<p class=\"note\">" + e1("Close them only if the entry was moved to that ledger on purpose. A different ledger may be a different payment, and closing it would hide an entry missing from Tally.") + "</p>" });
    if (!a || !a.ok) return;
  }
  let n = 0; const bad = [];
  for (const x of list) {
    const o = await closeIds([String(x.it.p.reg.fincom_id)], "duplicate", x.dupNote + " (" + meName() + ", " + nowWords() + ")", false);
    if (o.closed) n += o.closed;
    else bad.push((x.party || x.no || x.it.id) + ": " + (o.error || (o.skipped[0] && o.skipped[0].why) || "not closed"));
  }
  toast((n === 1 ? "1 entry closed as a duplicate." : n + " entries closed as duplicates.") + (bad.length ? " Not closed (" + bad.length + "): " + bad.join("; ") + "." : ""));
  await afterClose();
}

// one row of the table: the columns, the main reason (FinCom's proof first), what to do, the one button and the menu
function rowOf(it, page, own) {
  const p = it.p, g = p.reg, cid = S.coId, v = PostDup.of(cid, g.fincom_id), k = delKind(it), can = own && closable(it);
  let main = p.main, sub = p.sub, todo = shortFix(p.fix), primary = null, dupNote = "", dupLedgers = null;
  const act = it.stale ? null : ntAction(it, page);
  const actBtn = act ? { label: act.label, run: p.action === "resend" || p.action === "retake" ? guarded(it, act.run) : act.run, attr: { "data-nt-act": p.action } } : null;
  const tw = !v && PostDup.off ? twinOf(it) : null;
  if (it.stale) {
    main = "duplicate"; sub = "stale"; todo = "This month is already in Tally as " + it.stale.vch + ": delete this copy from Tally's Import Exceptions, don't accept it.";
    if (can) primary = { label: "Close this copy", run: () => closeAs(it, "This month is already in Tally as " + it.stale.vch + "; this copy is stale", "superseded"), attr: { "data-nt-sug-stale": it.id } };
  } else if (v && v.verdict === "twin_gone") {
    // (migration 247, H2) FinCom closed it as a duplicate, then the twin left Tally: this entry is not in Tally
    sub = "twin_gone";
    todo = "The entry FinCom matched it with was deleted in Tally, so this entry is not in Tally. Post again if it belongs in the books.";
    const again = ntAgain(it);
    if (again) primary = { label: "Post again", run: guarded(it, again.run), attr: { "data-nt-post-again": it.id } };
  } else if (v && v.verdict === "deleted") {
    // posted, then deleted in Tally: nothing of it is in Tally now; FinCom never posts it again by itself
    sub = "deleted";
    todo = "Posted" + (v.deleted_vno ? " as " + (g.vch_type || "voucher") + " " + v.deleted_vno : "") + ", then deleted in Tally" + (v.deleted_at ? " on " + day(String(v.deleted_at).slice(0, 10)) : "") + ". Post again only if it belongs in the books.";
    const again = ntAgain(it);
    if (again) primary = { label: "Post again", run: guarded(it, again.run), attr: { "data-nt-post-again": it.id } };
  } else if ((v && v.verdict === "possible") || tw || (it.sug && it.sug.kind === "one")) {
    main = "duplicate";
    const t = v ? { type: v.vch_type, no: v.vch_no, date: v.vch_date, n: v.n || 1 } : tw || { type: it.sug.t.type, no: it.sug.t.no, date: it.sug.t.date, n: 1, party: it.sug.t.party };
    sub = it.sug && !v && !tw ? "by_hand" : "possible";
    const w = vchWords(t);
    // (migration 247) the same entry in Tally under ANOTHER bank / card ledger: never closed by FinCom; the person decides
    const other = v && v.own_ledger && v.twin_ledger && String(v.own_ledger).trim().toLowerCase() !== String(v.twin_ledger).trim().toLowerCase();
    dupNote = "Already in Tally as " + w + (other ? " under " + v.twin_ledger + ", not " + v.own_ledger : "") + (it.sug && !v && !tw ? ", entered by hand" : "");
    todo = other ? "Possible duplicate — the same entry is in Tally under " + v.twin_ledger + ", not " + v.own_ledger + " (" + w + "). Close it if that was a correction."
      : t.n > 1 ? t.n + " entries in Tally look like it (" + w + " …): check which one, then close it." : "Looks like " + w + " in Tally: close it if it is the same.";
    if (other) sub = "other_ledger";
    else if (v && v.why === "stale") todo = "Looks like " + w + " in Tally, but Tally's books for that day were read before this entry was last sent; FinCom checks again after the next read. Close it if it is the same.";
    // (migration 247, second review) the bank re-addressed: an earlier send went to another bank ledger than the latest
    if (v && v.why === "readdressed" && v.first_ledger) {
      sub = "readdressed";
      todo = "Possible duplicate — first sent to " + v.first_ledger + ", later to " + (v.own_ledger || "another bank") + "; the copy in Tally is in " + (v.twin_ledger || v.own_ledger || "that bank") + " (" + w + "). Close it if that was a correction.";
      dupNote = "Already in Tally as " + w + " in " + (v.twin_ledger || v.own_ledger) + " (first sent to " + v.first_ledger + ")";
    }
    dupLedgers = other ? [v.own_ledger, v.twin_ledger] : v && v.why === "readdressed" && v.first_ledger ? [v.first_ledger, v.twin_ledger || v.own_ledger] : null;
    if (can) primary = { label: "Close as duplicate", run: () => quickClose(it, dupNote), attr: { "data-nt-sug-close": it.id } };
  } else if (it.sug && it.sug.kind === "many") {
    main = "duplicate"; sub = "many"; todo = it.sug.n + " possible matches in Tally; check which one it is before you close or post it.";
  } else if (it.sug && it.sug.kind === "made" && G.PostReg && can) {
    sub = sub || "made";
    primary = { label: "Mark posted (Tally made it)", run: () => PostReg.markPosted(cid, stub(it)), attr: { "data-nt-sug-mark": it.id } };
  } else if (p.sub === "duplicate_guard") {
    main = "duplicate";
  }
  if (!primary && actBtn && !(v && (v.verdict === "deleted" || v.verdict === "twin_gone"))) primary = actBtn;
  // (next-bank-held-release) a held line: its release beside, an owner's only; staff are told to ask one
  let second = null;
  if (p.action === "kept") {
    const role = fn("bankKeptRole") ? bankKeptRole() : "look";
    if (actBtn) actBtn.attr = Object.assign({}, actBtn.attr, { "data-kept-mark": it.id });
    if (role === "owner") second = { label: "Not in Tally – release", run: () => bankKeptRelease(it.id), attr: { "data-kept-release": it.id } };
    else if (role === "post") todo = todo + " " + G.BANK_KEPT_ASK;
  }
  // the rest, in the menu
  const menu = [];
  if (actBtn && primary !== actBtn && !(v && v.verdict === "deleted" && (p.action === "resend" || p.action === "retake"))) menu.push(actBtn);
  if (k === "check" && own) {
    const ck = checkOf(it);
    if (ck && ck.state === "waiting") todo = "Checking Tally for it: Delete is offered once the FinCom Bridge has not found it.";
    else menu.push({ label: "Check Tally first", run: () => checkFirst(it), attr: { "data-nt-check": it.id } });
  }
  if (can && (k === "safe" || k === "held") && !(primary && primary.attr && primary.attr["data-nt-sug-close"])) menu.push({ label: "Close as duplicate…", run: () => closeAs(it, dupNote), attr: { "data-nt-close": it.id } });
  if (own && (k === "safe" || k === "held")) menu.push({ label: it.kind === "payroll" ? "Close this copy" : "Delete (remove from FinCom's list)", danger: true, run: () => deleteItems([it]), attr: { "data-nt-del": it.id, "data-nt-del-kind": k } });
  if (["bank", "sale", "bill"].includes(it.kind) && !(primary && p.action === "edit_entry" && primary === actBtn)) menu.push({ label: it.kind === "bank" ? "Open the bank line" : it.kind === "sale" ? "Open the invoice" : "Open the bill", run: () => goEntry(it), attr: { "data-nt-open": it.id } });
  if (it.kind === "bank" && it.x && it.x.ntDel) menu.push({ label: "Upload the statement again", run: () => { ntClose(); render(); }, attr: { "data-nt-upload": it.id } });
  if (main === "duplicate" && settle() && G.PostReg && typeof PostReg.markPosted === "function" && !(v && v.verdict === "deleted") && p.action !== "accept_in_tally") menu.push({ label: "It is in Tally: mark posted", run: () => PostReg.markPosted(cid, stub(it)), attr: { "data-nt-mark": it.id } });
  const vt = it.vt || g.vch_type || "";
  // (next-held-eta) when it posts once fixed: only beside the reason's own fix (not a duplicate or a stale copy)
  const eta = [!it.stale && main === p.main && sub === p.sub ? heldEta(g, p, recheckOf(g), checkOf(it)) : "", parkedOfReg(g)].filter(Boolean).join(" ");   // 2.5.39: and what Tally's parked list says
  return {
    key: it.key, it, date: it.date, vtype: vt, party: it.who || (it.kind === "journal" ? "Journal entry" : it.party), narr: it.narr || "", no: it.no || "", amount: it.amount, dr: it.kind === "bank" ? !!it.dr : null,
    tag: it.kind === "journal" ? "journal" : "", main, subWords: subWords(sub, p.words), todo, eta, primary, second, menu, dupNote, dupLedgers,
    tick: own && closable(it) && (k === "safe" || k === "held"),
    search: [p.words, g.tally_words, it.party].join(" "),
    details: [["Tally's words", String(g.tally_words || "").trim() || p.raw || ""], ["What happened", p.words], ["Sent", sentWords(g)],
      ["Posting", g.job_id ? String(g.job_id) : ""], ["FinCom id", String(g.fincom_id || "")], v && v.verdict === "possible" ? ["Alike in Tally", (v.n || 1) + ": " + vchWords({ type: v.vch_type, no: v.vch_no, date: v.vch_date })] : null],
    rowAttrs: { "data-nt-row": it.id, "data-nt-kind": it.kind, "data-nt-main": main, "data-nt-sub": p.sub, "data-nt-orig": p.main },
    tickAttrs: { "data-nt-tick": it.id }, todoAttrs: { "data-nt-fix": "" }
  };
}
function closedRowOf(it, own) {
  const p = it.p, g = p.reg, byF = /^Duplicate — already in Tally/.test(p.closedNote);
  return {
    key: it.key, it, date: it.date, vtype: it.vt || g.vch_type || "", party: it.who || it.party, narr: it.narr || "", no: it.no || "", amount: it.amount, dr: it.kind === "bank" ? !!it.dr : null,
    tag: it.kind === "journal" ? "journal" : "", main: "closed",
    mainWords: /^Deleted from FinCom/.test(p.closedNote) ? "Deleted" : p.closedAs === "superseded" ? "Superseded" : byF ? "Duplicate (by FinCom)" : "Duplicate",
    subWords: p.closedAt ? day(String(p.closedAt).slice(0, 10)) : "", todo: p.closedNote,
    primary: own ? { label: "Reopen", run: () => reopen(it), attr: { "data-nt-reopen": it.id } } : null, menu: [],
    details: [["Tally's words", String(g.tally_words || "")], ["FinCom id", String(g.fincom_id || "")]],
    rowAttrs: { "data-nt-row": it.id, "data-nt-kind": it.kind, "data-nt-closed-as": p.closedAs || "" }, todoAttrs: { "data-nt-note": "" }
  };
}

// ---- Fix and post: the pop-up after a posting (next-fix-popup, 20-Dec-2026; the owner: "open a pop up window after posting
// bank, journal, sales or purchase page.. only 4 could not post then there would be a pop up window opens with the reason of
// failure and offer to solve it there and post then and there..filters and multi select"; "Dint go through should be the last
// resort"; "If person left that page or decide not to do anything then..it should always reach to dint go through").
// The pop-up is only a view over the posting register's rows (ntList, the same as Didn't go through): it keeps no copy of
// an entry and closing it changes nothing; every entry it shows is under Didn't go through all the same. Its rules:
// lib/fixPost.js (runFailed, popDue, postStep, bulkLedger, lineEdit, tallySteps); posting is the page's own
// (postBankToTally, salesPostOneByOne, postAllToTally) or the cloud's send-again-once after Check Tally
// (tally_post_check_confirm), behind the same guards as before.
// what the pop-up changed here: item key -> the ledger its bank line now names (S.notThrough.redone; a fact about the line)
const redoneOf = (it) => (hasS() && S.notThrough && S.notThrough.redone && S.notThrough.redone[it.key]) || (POP.redone[it.key] || "");
// the ledger's fix is done: for a fresh post (refused), this entry's line now names another ledger or the ledger is in (or
// going into) Tally; for a send again of the posting as it was (held), Tally itself has that very ledger
function ledgerFixed(it) {
  // two ledgers alike, suspense unclear, ledger not created: fixed only by a ledger chosen for it here (a name alike in
  // FinCom's copy says nothing of which ledger the entry means)
  if (it.p.sub !== "missing_ledger") return !!redoneOf(it);
  const name = it.p.name || "", have = name && fn("exactLedger") ? exactLedger(name) : "", info = have && fn("ledgerInfo") ? ledgerInfo(name) : null;
  return it.p.reg.state === "refused" ? !!(redoneOf(it) || have) : !!have && !(info && info.pending);
}
const stepOf = (it) => postStep(it, checkOf(it), fixKind(it.p.sub) === "ledger" ? ledgerFixed(it) : true);
// may already be in Tally (alike there, a stale copy, deleted there after posting): never Post now from here
const maybeIn = (it) => !!(it.stale || it.sug || PostDup.of(S.coId, it.p.reg.fincom_id) || (PostDup.off && twinOf(it)));
function ledgerIdeas(name) {
  if (!fn("acMatches")) return [];
  try { return acMatches(name).map((x) => x.l).filter((l) => l && !l.pending && fpFold(l.name) !== fpFold(name)).slice(0, 3).map((l) => l.name); } catch (e) { return []; }
}
// a posting still with the bridge; one FinCom does not know: as if it were (never a line on its way)
const liveJob = (id) => { const j = ((typeof CloudJobs === "object" && CloudJobs.list) || []).find((x) => x && x.id === id); return !j || ["waiting", "taken", "running"].includes(j.status); };
// one press at a time (Post now, Check Tally)
const FP = { busy: false };
const once = (f) => async (...a) => { if (FP.busy) return; FP.busy = true; render(); try { await f(...a); } finally { FP.busy = false; render(); } };
async function checkMany(list, done) {
  let n = 0; const bad = [];
  for (const it of list) {
    const g = it.p.reg;
    try {
      const r = await TCloud.rpc("tally_post_settle_ask", { p_job: String(g.job_id), p_id: String(g.entry_id || g.fincom_id), p_why: (done ? "Fixed in Tally (Fix and post): " : "Fix and post: is it in Tally? ") + meName() });
      if (r && r.ok === false) bad.push(String(r.error || "not asked")); else n++;
    } catch (e) { bad.push(String((e && e.message) || e).replace(/^ERROR:\s*/i, "")); }
  }
  toast(n ? "Asked: FinCom Bridge looks in Tally for " + (n === 1 ? "it" : "these " + n) + "; nothing is sent. Found ones are marked In Tally; the rest can then be posted here." + (bad.length ? " Not asked (" + bad.length + "): " + bad[0] + "." : "") : "Not asked: " + (bad[0] || "nothing to check") + ".");
  if (typeof PostChecks === "object") await PostChecks.load(S.coId, true);
  render();
}
async function postMany(post, confirm) {
  const all = post.concat(confirm), what = (it) => [day(it.date), it.party, amt(it.amount)].filter(Boolean).join(" · ");
  const a = await askConfirm({ title: "Post " + (all.length === 1 ? "this entry" : all.length + " entries") + " to Tally now?", ok: "Post now",
    body: (post.length ? "<p>Tally made nothing of " + (post.length === 1 ? "this one" : "these " + post.length) + ": sent now, once.</p>" : "") +
      (confirm.length ? "<p>FinCom Bridge looked in Tally and did not find " + (confirm.length === 1 ? "this entry" : "these " + confirm.length) + ". If Tally holds a copy in its Import Exceptions, delete it there first (never accept it later): it would be booked twice. Each is sent again once.</p>" +
      '<label class="chk"><input type="checkbox" id="fpSure"> Tally does not have them: any copy in Tally’s Import Exceptions is deleted</label>' : "") +
      (all.length > 1 ? '<details><summary>All ' + all.length + "</summary><ul>" + all.map((it) => "<li>" + e1(what(it)) + "</li>").join("") + "</ul></details>" : ""),
    read: () => ({ sure: !!(document.getElementById("fpSure") || {}).checked }), validate: (d) => (confirm.length && !(d && d.sure) ? "Tick that Tally does not have them." : "") });
  if (!a || !a.ok) return;
  const cid = S.coId, ids = (k) => post.filter((it) => it.kind === k).map((it) => it.id), bank = ids("bank"), sale = ids("sale");
  let bad = 0;
  for (const it of confirm) {
    const g = it.p.reg;
    try { const r = await TCloud.rpc("tally_post_check_confirm", { p_job: String(g.job_id), p_id: String(g.entry_id || g.fincom_id), p_why: "Not in Tally; any Import Exceptions copy deleted (Fix and post, " + meName() + ")" }); if (r && r.ok === false) bad++; } catch (e) { bad++; }
  }
  if (bad) toast(bad + " not sent again: Check Tally again first.");
  if (bank.length && fn("postBankToTally")) { sendNow(bank); await postBankToTally(bank); }
  if (sale.length && fn("salesPostOneByOne")) { sendNow(sale); await salesPostOneByOne(sale); }
  for (const id of ids("bill")) if (fn("postAllToTally")) await postAllToTally({ kind: "bill", id }, cid);
  if (typeof PostChecks === "object") await PostChecks.load(cid, true);
  await PostReg.load(cid, true); render();
}

// one bank line takes the ledger (only the ledger, as a person typed it: no unlinking, no rule, nothing learnt)
function relLedger(it, l, b) {
  const r = it.x;
  if (fn("isOwnBank") && isOwnBank(r, l)) return false;
  r.ledger = l; r.userSet = true; r.source = "you"; r.why = "set by you (Fix and post)";
  if (fn("vtypeFor")) r.vtype = vtypeFor(r, l);
  POP.redone[it.key] = l;
  return true;
}
// Choose ledger for the selected: the bank lines that may change, change; the rest are opened one by one (their rows say so)
async function bulkLedgerPick(list) {
  const b = fn("B") ? B() : null, onB = (it) => (b && b.cid === S.coId && it.x && b.rows.includes(it.x) ? it.x : null);
  const mine = list.filter((it) => bulkLedger(it, onB(it), liveJob));
  if (!mine.length) { toast("None of the selected has a ledger problem."); return; }
  const names = Array.from(new Set(mine.map((it) => it.p.name).filter(Boolean))), ideas = names.length === 1 ? ledgerIdeas(names[0]) : [];
  const a = await askConfirm({ title: "Choose a Tally ledger for " + (mine.length === 1 ? "this entry" : mine.length + " entries"), ok: "Use this ledger",
    body: (ideas.length ? "<p>Closest in Tally to “" + e1(names[0]) + "”: <b>" + ideas.map(e1).join("</b>, <b>") + "</b>.</p>" : "") +
      '<div class="bk-form one"><label><span>Tally ledger</span><select id="fpLed">' + (fn("ledgerOptions") ? ledgerOptions(ideas[0] || "", null) : "") + "</select></label></div>" +
      '<p class="note">Only bank lines with no bill, invoice, TDS or split change here, and only the ledger: nothing is learnt as a rule. The others are opened one by one.</p>',
    read: () => ({ l: ((document.getElementById("fpLed") || {}).value || "").trim() }), validate: (d) => (d && d.l ? "" : "Choose a ledger.") });
  if (!a || !a.ok) return;
  const l = fn("exactLedger") ? exactLedger(a.data.l) : "";
  if (!l) { toast("“" + a.data.l + "” is not a Tally ledger."); return; }
  let n = 0;
  mine.forEach((it) => {
    const k = bulkLedger(it, onB(it), liveJob);
    if (k === "change" && relLedger(it, l, b)) { n++; POP.needOpen.delete(it.key); } else POP.needOpen.add(it.key);
  });
  if (n && fn("saveBank")) saveBank({ rows: true });
  const left = mine.length - n;
  toast((n ? n + (n === 1 ? " line now uses “" : " lines now use “") + l + "”." : "No line changed here.") + (left ? " " + left + " to open one by one (Open on their rows)." : ""));
  render();
}
async function bulkCreate(list) {
  const names = Array.from(new Set(list.filter((it) => it.p.sub === "missing_ledger").map((it) => it.p.name).filter(Boolean)));
  if (names.length !== 1) { toast(names.length ? "Select entries missing the same ledger (one ledger is created at a time)." : "None of the selected misses a ledger."); return; }
  if (fn("openCreateLedger")) await openCreateLedger(names[0], null, null, { onCreated: () => render() });
}
// Check Tally / Post now for the selected: each by its own step (lib/fixPost.js postStep); the rest said
function splitSel(list) {
  const post = [], confirm = [], check = [], fix = [], not = [];
  list.forEach((it) => {
    const st = maybeIn(it) ? "" : stepOf(it);
    if (st === "post" && ["bank", "sale", "bill"].includes(it.kind)) post.push(it);
    else if (st === "confirm") confirm.push(it);
    else if (st === "check") check.push(it);
    // the ledger still missing: fixed first (one held may also be fixed in Tally, then checked there)
    else if (st === "fix") { fix.push(it); if (it.p.reg.state === "needs_review") check.push(it); }
    else not.push(it);
  });
  return { post, confirm, check, fix, not };
}
const its = (sel) => (sel || []).map((x) => x.it || x);
export const postN = (sel) => { const x = splitSel(its(sel)); return x.post.length + x.confirm.length; };
export const checkN = (sel) => splitSel(its(sel)).check.length;
async function bulkPost(list) {
  const x = splitSel(list);
  const wait = [x.check.filter((it) => !x.fix.includes(it)).length && x.check.filter((it) => !x.fix.includes(it)).length + " to check in Tally first", x.fix.length && x.fix.length + " to fix the ledger first", x.not.length && x.not.length + " to fix on their own rows (or already sent)"].filter(Boolean);
  if (!x.post.length && !x.confirm.length) { toast("None of the selected can be posted yet: " + (wait.join(", ") || "nothing to post") + "."); return; }
  if (wait.length) toast("Posting " + (x.post.length + x.confirm.length) + "; the rest wait: " + wait.join(", ") + ".");
  await postMany(x.post, x.confirm);
}
async function bulkCheck(list) {
  const x = splitSel(list);
  if (!x.check.length) { toast("None of the selected needs a check in Tally" + (x.post.length ? ": Post now sends " + x.post.length + "." : x.fix.length ? ": fix the ledger first." : ".")); return; }
  await checkMany(x.check, x.check.some((it) => it.p.reg.state === "needs_review"));
}

// the pop-up's state: open (a run's or everything open), the run being watched, what it changed. Nothing here lists an
// entry by itself: the rows are always the register's (ntList)
const POP = { run: null, open: null, redone: {}, needOpen: new Set(), last: null };
const msOf = (v) => Date.parse(String(v || "")) || 0;
const onPage = (o) => hasS() && S.coId === o.cid && S.view === o.view && S.tab === o.tab;
export function fixPopOpen(page, run) {
  POP.open = { page, cid: S.coId, view: S.view, tab: S.tab, run: run || null, seen: new Map(), closed: false };
  render();
}
function fixPopBack(o) {
  if (S.coId !== o.cid && fn("openCompany")) openCompany(o.cid);
  S.view = o.view; S.tab = o.tab; o.closed = false; o.at = Date.now();
  if (S.notThrough) S.notThrough = null;
  render();
}
// a posting run: started while a posting page showed; when its answers are in (or 5 minutes after it ended), the pop-up opens
// once over that page, or (the person is elsewhere) a line says how many are left, with Fix now
function popWatch() {
  if (!hasS()) return;
  const busy = typeof PostRun === "object" && !!PostRun && PostRun.busy(), r = POP.run, now = Date.now();
  if (busy) {
    if (r) r.end = 0;
    else if (POP.last && now - POP.last.at < 15000 && POP.last.cid === S.coId) POP.run = { cid: S.coId, page: POP.last.page, view: S.view, tab: S.tab, at: now, end: 0, jobs: new Set(), shown: false };
    return;
  }
  if (!r) return;
  if (!r.end) r.end = now;
  if (now - r.end > 3 * 3600000) { POP.run = null; return; }
  ((typeof CloudJobs === "object" && CloudJobs.list) || []).forEach((j) => { if (j && j.client_id === r.cid && msOf(j.created_at) >= r.at - 60000) r.jobs.add(String(j.id)); });
  // (the register read again every 30 s while the answers come; every 60 s once the run ended 10 minutes ago)
  if (now - (r.read || 0) > readEvery(now - r.end) && typeof PostReg === "object") { r.read = now; PostReg.load(r.cid, true).then(() => render(), () => {}); }
  const st = typeof PostReg === "object" && PostReg.by ? PostReg.by[r.cid] : null;
  if (!st || !st.rows) return;
  const rows = runRows(st.rows, r), done = rows.length > 0 && runSettled(rows), failed = runFailed(ntList(r.page, r.cid).rows, r);
  if (!popDue(r, failed.length, done, now)) { if (done && !failed.length) POP.run = null; return; }
  r.shown = true; r.total = rows.length; POP.run = null;
  POP.open = { page: r.page, cid: r.cid, view: r.view, tab: r.tab, run: r, seen: new Map(), closed: !onPage(r) };
  render();
}
if (typeof window === "object" && !G.__fcPopWatch) G.__fcPopWatch = setInterval(() => { try { popWatch(); } catch (e) { /* the next tick */ } }, 2000);

// an entry of the run no longer among the problems: sent (or in Tally) from here, or closed / deleted by an owner, or
// back in Ready to post (released): each said as it is
const sentRow = (it) => {
  const st = typeof PostReg === "object" && PostReg.by ? PostReg.by[S.coId] : null, g = (st && st.rows && st.rows.find((x) => x.fincom_id === it.p.reg.fincom_id)) || it.p.reg;
  const del = !!g.closed_at && /^Deleted from FinCom/.test(String(g.closed_note || "")), how = g.closed_at ? (del ? ["closed", "Deleted from FinCom's list", "Nothing goes to Tally; Reopen is under Didn't go through › Closed."] : ["closed", "Closed as " + (g.closed_as || "a duplicate"), String(g.closed_note || "Closed by an owner.")])
    : g.state === "in_tally" ? ["sent", "In Tally", "Tally has it now."] : g.state === "queued" || g.state === "sent" ? ["sent", "Sent to Tally", "Sent; Tally's answer shows here and on the page."]
    : ["ready", "Back in Ready to post", "It goes with the page's next Post to Tally."];
  return { key: it.key, it, date: it.date, vtype: it.vt || (g && g.vch_type) || "", party: it.who || it.party, narr: it.narr || "", no: it.no || "", amount: it.amount, dr: it.kind === "bank" ? !!it.dr : null,
    main: how[0], subWords: how[1], todo: how[2], tick: false, rowAttrs: { [how[0] === "sent" ? "data-fp-sent" : "data-fp-gone"]: it.id }, primary: null, menu: [] };
};
function FixPopup({ page }) {
  const [sub, setSub] = useState("");
  const o = POP.open, show = !!o && !o.closed && o.page === page && hasS() && o.cid === S.coId;
  const close = () => {
    if (!POP.open) return;
    POP.open.closed = true; POP.open.at = Date.now(); render();
  };
  const box = useRef(null);
  useDismiss(show, box, close);   // Esc, a click outside, Back on a phone (the app's one way)
  if (!o || o.page !== page || !hasS() || o.cid !== S.coId) return null;
  const l = ntList(page, o.cid), cur = o.run ? runFailed(l.rows, o.run) : l.rows;
  if (o.closed) {
    // closed with entries left: one line, Fix now opens it again (the entries are under Didn't go through all the same)
    if (!cur.length || o.hide) return null;
    return createPortal(<div className="fp-left" role="status" data-fp-left={cur.length} style={{ position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 75, margin: "0 auto", maxWidth: 560, background: "var(--card,#fff)", border: "1px solid var(--line,#d9dde3)", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.16)", padding: "10px 12px", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <span style={{ flex: "1 1 200px" }}>{cur.length} left in Didn’t go through</span>
      <button type="button" className="btn small primary" data-fp-fixnow="" onClick={() => fixPopBack(o)}>Fix now</button>
      <button type="button" className="linkbtn" aria-label="Hide this line" data-fp-left-hide="" onClick={() => { o.hide = true; render(); }}>×</button>
    </div>, document.getElementById("app") || document.body);
  }
  const own = owner();
  cur.forEach((it) => o.seen.set(it.key, it));
  const curKeys = new Set(cur.map((it) => it.key)), sent = Array.from(o.seen.values()).filter((it) => !curKeys.has(it.key));
  const subs = new Map(); cur.forEach((it) => subs.set(it.p.sub, (subs.get(it.p.sub) || 0) + 1));
  const shown = sub && subs.has(sub) ? cur.filter((it) => it.p.sub === sub) : cur;
  const items = shown.map((it) => {
    const x = rowOf(it, page, own);
    x.tick = true;
    if (POP.needOpen.has(it.key) && ["bank", "sale", "bill"].includes(it.kind)) {
      x.todo = "Open the entry to change its ledger: it has a bill, invoice, TDS or split, or is not a bank line here.";
      x.primary = { label: "Open the entry", run: () => { o.closed = true; goEntry(it); }, attr: { "data-fp-open-entry": it.id } };
    }
    if (redoneOf(it)) x.subWords = (x.subWords || "") + " · now “" + redoneOf(it) + "”";
    return x;
  }).concat(sent.filter((it) => !sub || it.p.sub === sub).map(sentRow));
  const held = shown.filter((it) => it.p.reg.state === "needs_review"), k0 = shown[0] ? fixKind(shown[0].p.sub) : "";
  const how = sub && held.length ? tallySteps({ kind: k0, name: shown[0].p.name || "" }, shown.map(redoneOf).find(Boolean) || "") : held.length ? EXC_PATH + ": entries Tally held wait there. Fix them here or there, then press Check Tally." : "";
  const parked = parkedSummary(held.map((it) => parkedOfReg(it.p.reg)));
  const anyLedger = shown.some((it) => fixKind(it.p.sub) === "ledger");
  const bulk = [
    anyLedger && { label: (n) => "Choose ledger (" + n + ")", attr: (n) => ({ "data-fp-bulk-ledger": n }), run: (sel) => bulkLedgerPick(sel.map((x) => x.it)) },
    shown.some((it) => it.p.sub === "missing_ledger") && { label: () => "Create the ledger", attr: () => ({ "data-fp-bulk-create": "" }), run: (sel) => bulkCreate(sel.map((x) => x.it)) },
    // (counts: only the selected rows each would act on; none: off)
    { label: (n, m, on) => "Check Tally (" + checkN(on) + ")", off: (on) => !checkN(on), attr: (n, on) => ({ "data-fp-bulk-check": checkN(on || []) }), run: once((sel) => bulkCheck(sel.map((x) => x.it))) },
    { label: (n, m, on) => "Post now (" + postN(on) + ")", off: (on) => !postN(on), attr: (n, on) => ({ "data-fp-bulk-post": postN(on || []) }), run: once((sel) => bulkPost(sel.map((x) => x.it))) }];
  const title = cur.length ? (o.run ? cur.length + " of " + (o.run.total || cur.length) : cur.length) + (cur.length === 1 ? " entry" : "") + " didn’t go into Tally" : "Nothing left to fix";
  const top = <>
    <div className="pt-sum" role="group" aria-label="Filter by sub problem" data-fp-subs="">
      <button type="button" className={"pt-chip" + (sub ? "" : " on")} aria-pressed={!sub} data-fp-sub="" onClick={() => setSub("")}>Every problem <b>{cur.length}</b></button>
      {Array.from(subs.entries()).sort((a, b) => b[1] - a[1]).map(([k, n]) => <button type="button" key={k} className={"pt-chip" + (sub === k ? " on" : "")} aria-pressed={sub === k} data-fp-sub={k} data-fp-sub-n={n} onClick={() => setSub(sub === k ? "" : k)}>{subWords(k)} <b>{n}</b></button>)}
    </div>
    {how && <p className="note" data-fp-steps="" style={{ margin: "0 0 6px" }}>{how}</p>}
    {parked && <p className="note" data-fp-parked="" style={{ margin: "0 0 6px" }}>{parked}</p>}
  </>;
  // put on #app itself (not inside the page, whose scrolled or transformed boxes would hold a fixed box): above the top bar
  // and the side menu, still under #app's own rules (the problem table's phone layout)
  const host = document.getElementById("app") || document.body;
  return createPortal(<div className="fp-scrim" data-fp-pop={page} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "24px 12px", overflowY: "auto" }}
>
    <div ref={box} role="dialog" aria-modal="true" aria-labelledby="fpTitle" className="fp-dlg" style={{ background: "var(--card,#fff)", color: "var(--text,#1f2937)", borderRadius: 12, width: "100%", maxWidth: 1180, padding: "14px 16px", boxShadow: "0 18px 48px rgba(0,0,0,.25)", minWidth: 0, boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <h2 id="fpTitle" data-fp-title="" style={{ margin: 0, fontSize: 18, flex: "1 1 auto" }}>{title}</h2>
        <button type="button" className="btn small" data-fp-close="" onClick={close}>Close</button>
      </div>
      <p className="note" style={{ margin: "4px 0 10px" }}>Fix them here and post them now. Pick a problem to see only those, tick the rows (or all of them), then act on them together. Whatever is left stays under Didn’t go through.</p>
      <ProblemTable id={"fp-" + page} items={items} tick={items.some((x) => x.tick)} bulk={bulk.filter(Boolean)} top={top} allAttrs={{ "data-fp-all": "" }} label="Didn't go through in this posting"
        empty="Nothing left: every entry of this posting went into Tally or is on its way." />
    </div>
  </div>, host);
}

const HELP = "Entries that did not go into Tally: one row each, with the problem, the sub problem and what to do. An entry that only waits for Tally (FinCom Bridge off, Tally or the company not open) is not here: it stays under Ready to post and goes by itself. Duplicates FinCom can prove from Tally's books are closed by themselves (under Closed).";
// the tab's list
export function NotThroughPanel({ page }) {
  const cid = hasS() ? S.coId : "";
  const l = ntList(page, cid), showClosed = !!(S.notThrough && S.notThrough.closed), own = owner();
  askProof(cid);
  const toggle = () => { S.notThrough = Object.assign({}, S.notThrough, { closed: !showClosed }); render(); };
  const items = showClosed ? l.closed.map((it) => closedRowOf(it, own)) : l.rows.map((it) => rowOf(it, page, own));
  const anyDup = items.some((x) => x.dupNote && x.tick);
  const bulk = own && !showClosed ? [
    { label: (n) => "Delete selected (" + n + ")", danger: true, attr: (n) => ({ "data-nt-del-sel": n }), run: (sel, notShown) => deleteItems(sel.map((x) => x.it), notShown) },
    anyDup && { label: (n) => "Close selected as duplicates (" + n + ")", attr: (n) => ({ "data-nt-close-sel": n }), run: (sel) => closeDups(sel) }] : null;
  const foot = <>
    {!own && !showClosed && l.rows.some(closable) && <p className="note" data-nt-owner-only="">Deleting an entry from the list, and closing it as a duplicate, is for the firm's owner.</p>}
    {(l.closed.length > 0 || showClosed) && <p className="note nt-foot"><button type="button" className="linkbtn" data-nt-closed-link="" onClick={toggle}>{showClosed ? "← Didn't go through (" + l.rows.length + ")" : "Closed (" + l.closed.length + ")"}</button></p>}
  </>;
  return <section className="nt" data-nt-panel={page} data-nt-n={l.rows.length} data-nt-closed-n={l.closed.length} role="tabpanel">
    {!showClosed && l.rows.length > 0 && <p className="note fp-bar" data-fp-bar="" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "0 0 8px" }}>
      <span>{l.rows.length === 1 ? "1 entry" : l.rows.length + " entries"} did not go into Tally. Fix them together, with filters and multi-select:</span>
      <button type="button" className="btn small primary" data-fp-open="" onClick={() => fixPopOpen(page)}>Fix and post</button></p>}
    <ProblemTable id={"nt-" + page + (showClosed ? "-closed" : "")} key={showClosed ? "c" : "o"} items={items} closed={showClosed} tick={own && !showClosed && items.some((x) => x.tick)} bulk={bulk}
      allAttrs={{ "data-nt-all": "" }} label="Didn't go through"
      help={showClosed ? "Entries deleted from FinCom's list, or closed as a duplicate or superseded (by an owner, or by FinCom when Tally's books prove it): nothing of them goes to Tally. Reopen brings one back." : HELP}
      empty={showClosed ? "No entry is closed." : "Nothing here: every entry went into Tally, or is waiting under Ready to post."} foot={foot} />
  </section>;
}

// the trigger beside the row of states (parts/StateBar.jsx loads this file when a posting page shows)
export function NotThroughTab({ page, className, nClass }) {
  const n = ntCount(page), on = ntOn(page);
  // (next-fix-popup) the posting page that shows: a posting started here opens its pop-up here (no switch of tab: the pop-up
  // is the first place, Didn't go through the last)
  if (hasS()) POP.last = { page, cid: S.coId, at: Date.now() };
  // (as Errors: shown only while it has entries or is open; the row of states stays one row on the usual day)
  if (!n && !on) return <FixPopup page={page} />;
  return <><FixPopup page={page} /><button type="button" role="tab" aria-selected={on} className={className + (on ? " nt-on" : "")} data-state="notthrough" data-nt-tab={page}
    data-state-active={on ? "" : undefined} onClick={() => (on ? null : ntOpen(page))}>
    Didn’t go through <span className={nClass + (n ? " attn" : "")} data-nt-count="">{n}</span>
  </button></>;
}

// (the owner, 30-Dec-2026: "don't show these as errors.. when someone wants to post it only then") entries of earlier
// postings not in Tally: not on Home or in the bell, one calm line on the client's posting page; Send them now opens the
// Fix and post pop-up with each entry's reason (a posting that fails now still opens it by itself: popWatch)
export function NotThroughNote({ page }) {
  const n = ntCount(page);
  // (the pop-up, or its "N left — Fix now" line while it has rows, says it already)
  const o = POP.open, mine = o && o.page === page && hasS() && o.cid === S.coId;
  const left = mine && o.closed && !o.hide ? (o.run ? runFailed(ntList(page, o.cid).rows, o.run) : ntList(page, o.cid).rows).length : 0;
  if (!n || ntOn(page) || (mine && (!o.closed || left))) return null;
  return <p className="note" role="status" data-nt-note={n} style={{ margin: "6px 0" }}>
    {(n === 1 ? "1 entry" : n + " entries") + " from earlier " + (n === 1 ? "was" : "were") + " not sent to Tally — "}
    <button type="button" className="linkbtn" data-nt-note-go="" onClick={() => fixPopOpen(page)}>Send them now</button></p>;
}

const WAIT_STYLE = { display: "block", color: "var(--muted, #6b7280)", fontSize: 12, lineHeight: 1.35, marginTop: 2, whiteSpace: "normal", fontWeight: 400 };
// a page with no row of states (Payroll): the two tabs of its own, shown only when something did not go through (or is open)
export function NotThroughBlock({ page }) {
  const l = ntList(page), on = ntOn(page);
  if (!on && !l.rows.length && !l.closed.length) return <FixPopup page={page} />;
  return <div className="nt-block" data-nt-block={page} style={{ minWidth: 0, maxWidth: "100%" }}>
    <FixPopup page={page} />
    <NotThroughNote page={page} />
    <div className="nt-tabs" role="tablist" style={{ display: "flex", gap: 6, margin: "0 0 8px" }}>
      <button type="button" role="tab" aria-selected={!on} className={"btn small" + (on ? "" : " primary")} data-nt-back="" onClick={() => { ntClose(); render(); }}>{page === "payroll" ? "This month" : "Ready to post"}</button>
      <button type="button" role="tab" aria-selected={on} className={"btn small" + (on ? " primary" : "")} data-nt-tab={page} onClick={() => ntOpen(page)}>Didn’t go through <span className={"sbar-n" + (l.rows.length ? " attn" : "")} data-nt-count="">{l.rows.length}</span></button>
    </div>
    {on && <NotThroughPanel page={page} />}
  </div>;
}
// the grey line of an entry that waits, under Ready to post: g its register record
export function WaitLine({ g, co }) {
  const t = g ? waitLine(g, hasS() ? S.coId : "", co || (fn("CO") ? CO() : null)) : "";
  return t ? <span className="nt-wait" data-nt-wait="" style={WAIT_STYLE}>{t}</span> : null;
}
export const bankWait = (r) => { const b = fn("B") ? B() : null; return b ? regOfBank(b.cid, r) : null; };
export const saleWait = (v) => { const s = fn("SL") ? SL() : null; return s ? regOfSale(s.cid, v) : null; };
// for the page's own checks (tests/run_not_through_tabs.py)
G.FCNotThrough = { ntList, ntCount, closeIds, deleteItems, seenInTally, delKind, liveCopy, nameLike,
  // (tests) ask FinCom's cloud again now; or not at all
  proofAgain: () => { delete ASKED[S.coId]; delete PostDup.by[S.coId]; PostDup.off = false; },
  proofOff: () => { PostDup.by[S.coId] = { at: Date.now(), m: new Map() }; ASKED[S.coId] = { key: "-", at: Date.now() }; render(); } };
