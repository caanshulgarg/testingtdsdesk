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
import { useState } from "react";
import "../../../src/js/98-post-register.js";
import { problem, isGone, waitLine, sendNow, PROBLEM, ACT_WORDS, installHolds, postRowsAll, billGone, postKind } from "../lib/notThrough.js";
import { goTallyPage } from "./HomeLink.jsx";
/* global D, Store, whoAmI, curStmt, bankUntag, unapply, softDeleteEntry, billRestore, saveBank, saveSales, refreshStats, S, B, SL, CO, render, fmtDate, money, num, toast, askConfirm, esc, TCloud, PostReg, postRegShow, postRegSales, postRegOf, postRegOn, bankRangeRows, bankTabOf, bankAside,
   salesSt, salesOld, postBankToTally, salesPostOneByOne, postAllToTally, txnGo, openCreateLedger, postOwner, postCanSettle, goState, goStep, bankTabGo, salesTabGo */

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

// the page's entries under Didn't go through and closed: {rows: [item], closed: [item]}; item {key, id, date, party, amount, p, kind, x}
export function ntList(page, cid) {
  cid = cid || (hasS() ? S.coId : "");
  const out = { rows: [], closed: [] };
  if (!cid) return out;
  installHolds();
  const put = (it) => { if (!it.p) return; if (it.p.closed) out.closed.push(it); else if (isGone(it.p)) out.rows.push(it); };
  if (page === "bank") {
    const b = fn("B") ? B() : null;
    if (!b || b.cid !== cid || b.loading || !fn("bankRangeRows")) return out;
    bankRangeRows().forEach((r) => {
      const t = fn("bankTabOf") ? bankTabOf(r) : ""; if (t !== "gone" && t !== "closed") return;
      const g = regOfBank(cid, r); if (!g) return;
      const name = (r.dec && r.dec.name) || "";
      put({ key: "bank:" + r.id, id: String(r.id), kind: "bank", date: r.date, party: [r.ledger || name, String(r.narr || "").slice(0, 80)].filter(Boolean).join(" · "), amount: num(r.debit) || num(r.credit), dr: !!num(r.debit), p: problem(g, cid, Date.now(), [r.ledger].concat((r.splits || []).map((x) => x && x.ledger)).filter(Boolean)), x: r });
    });
  } else if (page === "sales") {
    const s = fn("SL") ? SL() : null;
    if (!s || s.cid !== cid || s.loading || !fn("salesSt")) return out;
    s.list.forEach((v) => {
      const t = salesSt(v); if (t !== "gone" && t !== "closed") return;
      const g = regOfSale(cid, v); if (!g) return;
      put({ key: "sale:" + v.id, id: String(v.id), kind: "sale", date: v.x && v.x.date, party: [(v.x && v.x.customerName) || v.customerLedger || "", v.x && v.x.number ? "Invoice " + v.x.number : ""].filter(Boolean).join(" · "), amount: num(v.x && v.x.total), p: problem(g, cid, Date.now(), [v.customerLedger].filter(Boolean)), x: v });
    });
  } else if (page === "bills") {
    const seen = new Set();
    ["errors", "topost"].forEach((tab) => {
      const o = postRowsAll(cid, tab); if (!o) return;
      o.shown.concat(o.hidden).forEach((x) => {
        if (seen.has(x.id) || !billGone(x, cid)) return; seen.add(x.id);
        const g = x.reg, d = x.d || {}, journal = postKind(x) === "journal";
        const what = journal ? [g.vch_type || "Journal", g.vch_no].filter(Boolean).join(" ") : d.no ? "Bill " + d.no : "";
        put({ key: "post:" + x.key, id: String(x.id), kind: journal ? "journal" : "bill", date: d.date || g.vch_date, party: [d.party, what].filter(Boolean).join(" · ") || "Entry " + x.id,
          amount: num(d.amount) || num(g.amount), p: problem(g, cid, Date.now(), x.e && x.e.snapshot ? (x.e.snapshot.lines || []).map((l) => l.ledger).filter(Boolean) : undefined), x });
      });
    });
    // a bill deleted from the list (Delete: deleted in FinCom too, so it can be uploaded again): under Closed
    const d = fn("D") ? D(cid) : null;
    if (d && d.entries && fn("postRegOf")) Object.values(d.entries).forEach((e) => {
      if (!e || !e.ntDel || seen.has(String(e.id))) return; const g = postRegOf(cid, e.id); if (!g || !g.closed_at) return;
      seen.add(String(e.id));
      put({ key: "bill:" + e.id, id: String(e.id), kind: "bill", date: e.x && e.x.invoiceDate, party: [e.x && e.x.vendorName, e.x && e.x.invoiceNo ? "Bill " + e.x.invoiceNo : ""].filter(Boolean).join(" · "), amount: num(e.x && e.x.total), p: problem(g, cid), x: { id: e.id, e, reg: g } });
    });
  } else if (page === "payroll") {
    if (!fn("postRegOn") || !postRegOn(cid)) return out;
    const seen = new Set();
    (PostReg.by[cid].rows || []).forEach((g) => {
      const id = String(g.entry_id || g.fincom_id || "");
      if (!/^dc-tp-/.test(id) || seen.has(id)) return; seen.add(id);
      put({ key: "pay:" + id, id, kind: "payroll", date: g.vch_date, party: [g.vch_type || "Payroll", g.vch_no].filter(Boolean).join(" ") + (g.company ? " · " + g.company : ""), amount: num(g.amount), p: problem(g, cid), x: { id, reg: g } });
    });
  }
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
export function ntAction(it, page) {
  const p = it.p, a = p.action, st = p.reg.state, cid = S.coId, b = fn("B") ? B() : null, review = st === "needs_review";
  const release = () => PostReg.release(cid, stub(it), p.main === "exception");
  const again = () => {
    if (review) return settle() ? { label: ACT_WORDS.retake, run: release } : null;
    if (st !== "refused") return null;   // queued or sent: FinCom puts it back by itself (said in the fix)
    if (it.kind === "bank" && fn("postBankToTally")) return { label: ACT_WORDS.resend, run: () => { sendNow([it.id]); return postBankToTally([it.id]); } };
    if (it.kind === "sale" && fn("salesPostOneByOne")) return { label: ACT_WORDS.resend, run: () => { sendNow([it.id]); return salesPostOneByOne([it.id]); } };
    if (it.kind === "bill" && fn("postAllToTally")) return { label: ACT_WORDS.resend, run: () => postAllToTally({ kind: "bill", id: it.id }, cid) };
    return null;
  };
  switch (a) {
    case "create_ledger": return p.name && fn("openCreateLedger") && b && b.cid === cid ? { label: "Create ledger “" + p.name + "”", run: () => openCreateLedger(p.name, it.kind === "bank" ? it.id : null) } : null;
    case "open_company": return { label: ACT_WORDS.open_company, run: () => { ntClose(); goTallyPage("computers"); } };
    case "install_bridge": return { label: ACT_WORDS.install_bridge, run: () => { ntClose(); goTallyPage("computers", { bridgeDetails: true }); } };
    case "resend": case "retake": return again();
    case "accept_in_tally": return settle() && G.PostReg && typeof PostReg.markPosted === "function" ? { label: ACT_WORDS.accept_in_tally, run: () => PostReg.markPosted(cid, stub(it)) } : null;
    case "edit_entry": return ["bank", "sale", "bill"].includes(it.kind) ? { label: ACT_WORDS.edit_entry, run: () => goEntry(it) } : null;
    case "move_posting": return fn("goState") ? { label: ACT_WORDS.move_posting, run: () => { ntClose(); goState("ready", "bills"); } } : null;
    default: return null;   // create_employee, send_anyway: no function of FinCom does it from here (the words say how)
  }
}
const closable = (it) => !!it && !!it.p && !it.p.closed && ["refused", "needs_review"].includes(it.p.reg.state) && !!it.p.reg.fincom_id;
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
// bill uploaded again comes in again and is posted afresh (src/js/96-bank-overlap.js, src/js/26 and lib/notThrough.js
// bankNewRows / postReleased read ntDel; a bill is deleted in FinCom, restorable)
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
export const DEL_WARN = "This takes the entry off FinCom's list. If a copy is sitting in Tally's Import Exceptions, delete it there too, or it may be accepted later and booked twice.";
// Delete (one or many): the entries leave FinCom's list (the register closes them as superseded, with who and when); nothing
// in Tally is touched; Closed (n) lists them with Reopen; the same file uploaded again comes in afresh
export async function deleteItems(items) {
  const list = items.filter(closable);
  if (!list.length) { toast("Nothing to delete: only an entry Tally refused or holds for review can be deleted from the list."); return; }
  const one = list.length === 1;
  const a = await askConfirm({ title: one ? "Delete " + (list[0].party || list[0].id) + " from FinCom's list?" : "Delete " + list.length + " entries from FinCom's list?", ok: one ? "Delete" : "Delete " + list.length, danger: true,
    body: "<p>" + (fn("esc") ? esc(DEL_WARN) : DEL_WARN) + "</p><p class=\"note\">Nothing is deleted in Tally. The entry moves to Closed, where Reopen brings it back. To post it afresh, upload the statement, sheet or invoice again.</p>" +
      '<div class="bk-form one"><label><span>Why (optional)</span><input id="ntDelWhy" maxlength="200" placeholder="Uploaded twice"></label></div>',
    read: () => ({ why: ((document.getElementById("ntDelWhy") || {}).value || "").trim() }) });
  if (!a || !a.ok) return;
  const note = "Deleted from FinCom's list by " + meName() + " on " + nowWords() + ((a.data && a.data.why) ? ": " + a.data.why : "");
  const o = await closeIds(list.map((it) => String(it.p.reg.fincom_id)), "superseded", note, false);
  const skip = new Set(o.skipped.map((x) => String(x.id)));
  if (o.closed) markLocal(list.filter((it) => !skip.has(String(it.p.reg.fincom_id))), true, note);
  toast(said(o, one ? "Deleted from FinCom's list; it is under Closed." : o.closed + " deleted from FinCom's list; they are under Closed."));
  if (S.notThrough) S.notThrough.sel = [];
  await afterClose();
}
// Close as duplicate (one entry): note (prefilled when FinCom saw the voucher in Tally)
async function closeAs(it, seen) {
  const a = await askConfirm({ title: "Close " + (it.party || it.id) + "?", ok: "Close it",
    body: "<p>Only an entry that must not go to Tally at all: a second copy of one already there, or one replaced by another entry. It leaves this list; nothing is sent to Tally and nothing is deleted. Your name, the time and the note are kept, and it can be reopened.</p>" +
      '<div class="bk-form one"><label><span>Closed as</span><select id="ntAs"><option value="duplicate">Duplicate (Tally already has it)</option><option value="superseded">Superseded (another entry replaced it)</option></select></label>' +
      '<label><span>Note: of what, and why</span><input id="ntNote" maxlength="400" placeholder="Same as Receipt 3397 posted on 12-Dec" value="' + (fn("esc") ? esc(seen || "") : "") + '"></label></div>',
    read: () => ({ as: (document.getElementById("ntAs") || {}).value || "duplicate", note: ((document.getElementById("ntNote") || {}).value || "").trim() }),
    validate: (d) => (d && d.note ? "" : "Write of what it is a duplicate, and why (kept with your name).") });
  if (!a || !a.ok) return;
  const o = await closeIds([String(it.p.reg.fincom_id)], a.data.as, a.data.note + " (" + meName() + ", " + nowWords() + ")", false);
  toast(said(o, "Closed: it is no longer listed under Didn't go through."));
  await afterClose();
}
async function reopen(it) {
  const a = await askConfirm({ title: "Reopen " + (it.party || it.id) + "?", ok: "Reopen",
    body: '<p>It comes back under Didn\'t go through, as Tally left it.</p><div class="bk-form one"><label><span>Why</span><input id="ntWhy" maxlength="400" placeholder="Not a duplicate after all"></label></div>',
    read: () => ({ note: ((document.getElementById("ntWhy") || {}).value || "").trim() }), validate: (d) => (d && d.note ? "" : "Say why (kept with your name).") });
  if (!a || !a.ok) return;
  const o = await closeIds([String(it.p.reg.fincom_id)], null, a.data.note + " (" + meName() + ", " + nowWords() + ")", true);
  if (o.reopened) markLocal([it], false, "");
  toast(said(o, "Reopened: it is back under Didn't go through."));
  await afterClose();
}

// ---- what FinCom already knows (a suggestion, one press; never done by itself)
const fold = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const nameLike = (a, b2) => { const x = fold(a), y = fold(b2); if (!x || !y) return false; if (x.includes(y) || y.includes(x)) return true; const w = x.split(" ").filter((z) => z.length > 2); return w.length > 0 && w.filter((z) => y.includes(z)).length >= Math.min(2, w.length); };
// the voucher in FinCom's copy of the client's Tally that is this entry (the same date, amount and party), not one FinCom posted
export function seenInTally(it) {
  try {
    if (it.kind === "bank") {
      const b = B(), st = fn("curStmt") ? curStmt() : null, book = (b && st && b.books && b.books[st.acctId] && b.books[st.acctId].entries) || [];
      const r = it.x, out = !!num(r.debit), amount = num(r.debit) || num(r.credit), party = r.ledger || (r.dec && r.dec.name) || "";
      const t = book.find((v) => v && v.date === r.date && Math.abs(num(out ? v.credit : v.debit) - amount) <= 0.01 && !/TDSDESK:/i.test(String(v.narr || "")) && (nameLike(v.party, party) || nameLike(v.party, r.dec && r.dec.name)));
      return t ? { type: t.vt || "Voucher", no: t.vn || "", date: t.date, party: t.party || "" } : null;
    }
    if (it.kind === "sale") {
      const s = SL(), v = it.x, seen = (s && s.copySeen) || [];
      const t = seen.find((x) => x && fold(x.number) === fold(v.x.number) && String(x.date || "").replace(/-/g, "") === String(v.x.date || "").replace(/-/g, "") && (!x.party || nameLike(x.party, v.x.customerName || v.customerLedger)));
      return t ? { type: t.type || "Sales", no: t.number || "", date: String(t.date || "").replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3"), party: t.party || "" } : null;
    }
  } catch (e) { /* no suggestion */ }
  return null;
}
const vchWords = (t) => [t.type, t.no].filter(Boolean).join(" ") + (t.date ? " of " + day(t.date) : "") + (t.party ? " (" + t.party + ")" : "");
function Suggest({ it }) {
  if (!owner() || !closable(it)) return null;
  const t = seenInTally(it);
  if (t) return <span className="nt-sug" data-nt-suggest="duplicate"><span className="tag ok">Already in Tally as {vchWords(t)}</span>{" "}
    <button type="button" className="btn small" data-nt-sug-close={it.id} onClick={() => closeAs(it, "Already in Tally as " + vchWords(t) + ", entered by hand")}>Close as duplicate</button></span>;
  // a batch Tally made only part of, and this entry is not the one it named: most likely made
  if (it.p.sub === "partial_batch" && /most likely made/.test(it.p.words) && G.PostReg) return <span className="nt-sug" data-nt-suggest="made">
    <button type="button" className="btn small" data-nt-sug-mark={it.id} onClick={() => PostReg.markPosted(S.coId, stub(it))}>Mark posted (Tally made it)</button></span>;
  return null;
}

function Act({ it, page }) {
  const [busy, setBusy] = useState(false);
  const x = ntAction(it, page);
  if (!x) return null;
  return <button type="button" className="btn small" data-nt-act={it.p.action} disabled={busy} onClick={() => { setBusy(true); Promise.resolve().then(x.run).catch((e) => toast(String((e && e.message) || e))).finally(() => setBusy(false)); }}>{busy ? "Working…" : x.label}</button>;
}

const TONE = { refused: "bad", exception: "warn", stuck: "warn" };
const HELP = "Entries that did not go into Tally, one row each: what happened, why, and what to do. An entry that only waits for Tally (FinCom Bridge off, Tally or the company not open) is not here: it stays under Ready to post and goes by itself.";
// the tab's list
export function NotThroughPanel({ page }) {
  const cid = hasS() ? S.coId : "";
  const l = ntList(page, cid), showClosed = !!(S.notThrough && S.notThrough.closed);
  const list = showClosed ? l.closed : l.rows, own = owner();
  const toggle = () => { S.notThrough = Object.assign({}, S.notThrough, { closed: !showClosed, sel: [] }); render(); };
  const can = own && !showClosed ? list.filter(closable) : [];
  const sel = new Set(((S.notThrough && S.notThrough.sel) || []).filter((k) => can.some((it) => it.key === k)));
  const pick = (keys, on) => { const n = new Set(sel); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); S.notThrough = Object.assign({}, S.notThrough, { sel: [...n] }); render(); };
  const all = can.length > 0 && can.every((it) => sel.has(it.key));
  return <section className="nt" data-nt-panel={page} data-nt-n={l.rows.length} data-nt-closed-n={l.closed.length} role="tabpanel">
    <p className="note nt-help">{showClosed ? "Entries deleted from FinCom's list, or closed by an owner as a duplicate or superseded: nothing of them goes to Tally. Reopen brings one back." : HELP}</p>
    {can.length > 0 && <div className="nt-bar" data-nt-bar=""><button type="button" className="btn small danger" data-nt-del-sel={sel.size} disabled={!sel.size} onClick={() => deleteItems(can.filter((it) => sel.has(it.key)))}>{"Delete selected (" + sel.size + ")"}</button>
      <span className="note">{sel.size ? "" : "Tick entries to delete them from FinCom's list (nothing in Tally is touched)."}</span></div>}
    {list.length ? <div className="tblwrap"><table className="data nt-table" data-nt-table="">
      <thead><tr>{can.length > 0 && <th className="nt-tick"><input type="checkbox" aria-label="Select all" data-nt-all="" checked={all} onChange={(ev) => pick(can.map((it) => it.key), ev.target.checked)} /></th>}
        <th>Date</th><th>Party / narration</th><th className="n">Amount</th>
        {showClosed ? <><th>Closed as</th><th>Note</th><th></th></> : <><th>Problem</th><th>Sub-problem</th><th>Solution</th></>}</tr></thead>
      <tbody>{list.map((it) => <tr key={it.key} data-nt-row={it.id} data-nt-kind={it.kind} data-nt-main={it.p.main} data-nt-sub={it.p.sub}>
        {can.length > 0 && <td className="nt-tick">{closable(it) && <input type="checkbox" aria-label={"Select " + (it.party || it.id)} data-nt-tick={it.id} checked={sel.has(it.key)} onChange={(ev) => pick([it.key], ev.target.checked)} />}</td>}
        <td className="nt-date">{day(it.date)}</td>
        <td className="nt-party">{it.kind === "journal" && <span className="tag">journal</span>}{it.kind === "journal" ? " " : ""}{it.party}</td>
        <td className="n">{amt(it.amount)}{it.kind === "bank" && <span className="muted">{it.dr ? " Dr" : " Cr"}</span>}</td>
        {showClosed ? <>
          <td data-nt-closed-as="">{/^Deleted from FinCom/.test(it.p.closedNote) ? "Deleted" : it.p.closedAs === "superseded" ? "Superseded" : "Duplicate"}{it.p.closedAt ? " · " + day(it.p.closedAt) : ""}</td>
          <td className="nt-sub">{it.p.closedNote}</td>
          <td>{own && <button type="button" className="btn small" data-nt-reopen={it.id} onClick={() => reopen(it)}>Reopen</button>}</td>
        </> : <>
          <td><span className={"tag " + (TONE[it.p.main] || "")} data-nt-problem={it.p.main}>{PROBLEM[it.p.main]}</span></td>
          <td className="nt-sub" data-nt-subwords="">{it.p.words}</td>
          <td className="nt-fix"><span data-nt-fix="">{it.p.fix}</span>
            <span className="nt-acts"><Suggest it={it} /><Act it={it} page={page} />
              {own && closable(it) && <button type="button" className="linkbtn" data-nt-close={it.id} onClick={() => closeAs(it)}>Close as duplicate…</button>}
              {own && closable(it) && <button type="button" className="linkbtn" data-nt-del={it.id} onClick={() => deleteItems([it])}>Delete</button>}</span></td>
        </>}
      </tr>)}</tbody>
    </table></div> : <p className="note" data-nt-empty="">{showClosed ? "No entry is closed." : "Nothing here: every entry went into Tally, or is waiting under Ready to post."}</p>}
    {!own && !showClosed && list.some(closable) && <p className="note" data-nt-owner-only="">Deleting an entry from the list, and closing it as a duplicate, is for the firm's owner.</p>}
    {(l.closed.length > 0 || showClosed) && <p className="note nt-foot"><button type="button" className="linkbtn" data-nt-closed-link="" onClick={toggle}>{showClosed ? "← Didn't go through (" + l.rows.length + ")" : "Closed (" + l.closed.length + ")"}</button></p>}
    <style>{CSS}</style>
  </section>;
}
const CSS = ".nt{margin:4px 0 12px;min-width:0;max-width:100%}.nt .tblwrap{overflow-x:auto;max-width:100%}.nt-table{width:100%}.nt-help{overflow-wrap:anywhere}.nt-help{margin:0 0 8px}.nt-table td{vertical-align:top}.nt-table .nt-sub,.nt-table .nt-fix{white-space:normal;min-width:160px;max-width:320px}" +
  ".nt-acts{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}.nt-acts:empty{display:none}.nt-date{white-space:nowrap}.nt-foot{margin-top:8px}" +
  ".nt-bar{display:flex;gap:10px;align-items:center;margin:0 0 8px}.nt-tick{width:28px}.nt-sug{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:100%}.nt-sug .tag{white-space:normal;max-width:100%}";

// the trigger beside the row of states (parts/StateBar.jsx loads this file when a posting page shows)
export function NotThroughTab({ page, className, nClass }) {
  const n = ntCount(page), on = ntOn(page);
  // (as Errors: shown only while it has entries or is open; the row of states stays one row on the usual day)
  if (!n && !on) return null;
  return <button type="button" role="tab" aria-selected={on} className={className + (on ? " nt-on" : "")} data-state="notthrough" data-nt-tab={page}
    data-state-active={on ? "" : undefined} onClick={() => (on ? null : ntOpen(page))}>
    Didn’t go through <span className={nClass + (n ? " attn" : "")} data-nt-count="">{n}</span>
  </button>;
}

const WAIT_STYLE = { display: "block", color: "var(--muted, #6b7280)", fontSize: 12, lineHeight: 1.35, marginTop: 2, whiteSpace: "normal", fontWeight: 400 };
// a page with no row of states (Payroll): the two tabs of its own, shown only when something did not go through (or is open)
export function NotThroughBlock({ page }) {
  const l = ntList(page), on = ntOn(page);
  if (!on && !l.rows.length && !l.closed.length) return null;
  return <div className="nt-block" data-nt-block={page} style={{ minWidth: 0, maxWidth: "100%" }}>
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
G.FCNotThrough = { ntList, ntCount, closeIds, deleteItems, seenInTally };
