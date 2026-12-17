// "Columns read as …" on a bank statement read through the columns FinCom's AI gave for its layout, or a person's (the
// owner, 24-Nov-2026: the one-time AI reading of the columns by default, remembered per client and layout; plain words).
//   ColsLine   the statement's small line, with Change: the columns put right are kept for this layout (co.aiColumns,
//              how "person") and the statement is read again with them (readAgain below)
//   ColsChoose a file not read (the AI not available, or it could not tell): the same choice, then the file is read
//   (the choice itself: parts/ColsPick.jsx)
// The mapping lives in app/src/lib/aiColumns.js (one module with registers.js's SheetAI).
import { useState } from "react";
import { keepBoth, saidCols, carry, touched, extraLines } from "../../lib/aiColumns.js";
import ColsPick from "../ColsPick.jsx";
/* global S, B, CO, Store, whoAmI, toast, render, uploadStatements, readStatement, checkBalances, bankTake, bankAside, bankErr, charge, uid, suggestAll, matchTallyBook,
   countStates, bankLinks, CloudDocs, BankDB, postJobOf, postReconcile, Trash, Cloud, saveBank, FileStore, fmtDate, bankSaveTimer */

const who = () => { try { return whoAmI(); } catch (e) { return ""; } };

// the statement read again with the columns just kept (re-reviews of aead82472 and 9c49e2da2). Only a statement none of
// whose lines is in Tally or has anything to do with posting is read again (aiColumns.js touched, after FinCom has
// matched its postings, postReconcile); otherwise it stays as read and the columns are used for the next statement. The
// file is read FIRST; the lines are checked again just before the swap; only then is the old statement put aside (as
// "Delete this statement" does: kept to restore) and the new one put in its place, with the person's ledger choices
// carried over (aiColumns.js carry); billed just before the swap, only for lines beyond those paid for. Busy, a read
// that fails or a charge refused: the old statement stays where it was, said plainly. -> true when the statement was replaced
const say = (m) => { try { toast(m); } catch (e) { /* no toast here */ } };
export const IN_TALLY_WORDS = "Some lines of this statement are already in Tally, so it stays as read. The new columns will be used for the next statement.";
const jobOf = (cid) => (r) => { try { return typeof postJobOf === "function" ? postJobOf(cid, r.id) : null; } catch (e) { return null; } };
const rowsOf = async (b, st) => (b.cur === st.id ? b.rows : ((await BankDB.get("stmt:" + b.cid + ":" + st.id)) || []));
export async function readAgain(b, st) {
  const cid = b.cid, stays = " The statement stays as it was; the columns are kept for this layout.";
  if (b.busy || (uploadStatements.on && uploadStatements.on.has(cid))) { say("FinCom is reading another statement now." + stays + " Press Change again in a moment to read this one with them."); return false; }
  try { await Promise.resolve(typeof postReconcile === "function" ? postReconcile(cid, true) : 0); } catch (e) { /* the lines as they are */ }
  if ((await rowsOf(b, st)).some((r) => touched(r, jobOf(cid)))) { say(IN_TALLY_WORDS); return false; }
  let file = S.files["st:" + st.id];
  if (!file) try { file = await FileStore.get(cid, "st:" + st.id, st.docPath, st.fileName); } catch (e) { file = null; }
  if (!file) { say("The statement's file is not on this computer." + stays + " Upload it again to read it with them."); return false; }
  const on = uploadStatements.on || (uploadStatements.on = new Set());
  on.add(cid); b.busy = "Reading " + st.fileName + " again with these columns…"; render();
  try {
    let parsed;
    try { parsed = await readStatement(file, (m) => { b.busy = st.fileName + ": " + m; render(); }); } catch (e) { say(st.fileName + " could not be read with these columns: " + bankErr(e) + stays); return false; }
    if (!parsed.rows.length) { say(st.fileName + ": no lines were read with these columns." + stays); return false; }
    const chk = checkBalances(parsed.rows, parsed.meta), co = CO(cid), acc = (co.bankAccounts || []).find((a) => a.id === st.acctId) || { id: st.acctId, bank: st.bank };
    // the old statement out of the way for the repeat check only (nothing written until the new reading is in hand)
    const oldKeys = Object.keys(b.keys).filter((k) => b.keys[k] === st.id), keys = Object.assign({}, b.keys);
    oldKeys.forEach((k) => { delete keys[k]; });
    const sid = uid("st"), x = await bankTake(parsed, acc, { cid, keys, stmts: b.stmts.filter((s) => s.id !== st.id) }, sid, co.name, chk, file, st.hash);
    // (next-fix-bank-narration) every line already in another statement here, by date, amount and balance (BankOverlap.take)
    if (!x.rows.length && x.reread && x.top) { const o = b.stmts.find((s) => s.id === x.top); say(st.fileName + ": these lines are already in " + (o ? "the statement " + (o.fileName || "") + " (" + fmtDate(o.from) + " to " + fmtDate(o.to) + ")" : "another statement here") + "." + stays); return false; }
    if (!x.rows.length) { say(st.fileName + ": no lines were read with these columns." + stays); return false; }
    // checked again just before the swap: a posting may have started meanwhile
    const old = await rowsOf(b, st);
    if (B() !== b || !b.stmts.some((s) => s.id === st.id) || old.some((r) => touched(r, jobOf(cid)))) { say(IN_TALLY_WORDS); return false; }
    const c = carry(old, x.rows), paid = old.filter((r) => !bankAside(r)).length, extra = extraLines(paid, x.rows.length - x.held);
    // billed before anything moves: only the lines beyond those paid for the first time; refused (low credit, the module
    // or the firm off, read-only): the statement stays exactly as it was
    let billed = extra <= 0;
    if (!billed) try { billed = !!(await charge("bank", extra, file.name, extra + " more statement lines read again")); } catch (e) { billed = false; }
    if (!billed) { say("The " + extra + " more line" + (extra === 1 ? "" : "s") + " could not be charged to the firm, so the statement stays as it was. The columns are kept for this layout."); return false; }
    // the swap: the old statement to the deleted ones (More → Restore), the new one in its place
    await Trash.put(cid, "statement", (st.bank || "Statement") + " " + fmtDate(st.from) + " to " + fmtDate(st.to) + " (" + st.n + " rows)", { st, keys: oldKeys, rows: old }, "columns read again");
    oldKeys.forEach((k) => { delete b.keys[k]; });
    Object.assign(b.keys, x.nk);
    if (typeof Cloud === "object") Cloud.delete("bank_stmt", cid, cid + ":" + st.id, "columns read again");
    try { clearTimeout(bankSaveTimer); } catch (e) { /* none waiting */ }
    b.stmts = b.stmts.filter((s) => s.id !== st.id).concat([x.st]); b.stmtsTrash = null;
    b.cur = b.rowsOf = sid; b.rows = c.rows; b.sel.clear(); b.sticky.clear(); b.undo = null;
    suggestAll(c.rows.filter((r) => !r.userSet), true); matchTallyBook(acc, c.rows);   // (a ledger the person chose is theirs)
    x.st.counts = countStates(c.rows); x.st.links = bankLinks(c.rows);
    S.files["st:" + sid] = file; FileStore.put(cid, "st:" + sid, file); CloudDocs.add(cid, "st:" + sid, file, "stmt");
    await BankDB.set("stmt:" + cid + ":" + sid, c.rows);
    saveBank({ stmts: true, keys: true, rows: true });
    say(st.fileName + " read again with these columns: " + c.rows.length + " lines" + (c.carried ? ", " + c.carried + " with the ledger chosen before" : "") + (c.lost ? ". " + c.lost + " earlier lines not met are in More → Restore" : "") + ".");
    return true;
  } finally { on.delete(cid); b.busy = ""; render(); }
}

export function ColsLine({ st }) {
  const [open, setOpen] = useState(false);
  const c = st && st.cols;
  if (!c || !c.map) return null;
  const save = async (m) => {
    const b = B(), co = CO(b.cid);
    keepBoth(co, S.firm, "bank", c.head, m, "person", who()); Store.saveCompany(co); if (S.firm) Store.saveFirm();
    setOpen(false);
    await readAgain(b, st);
  };
  // (the owner, 09-Dec-2026) a mapping kept before, for this client or the firm, is said so with the day it was saved
  // (never who or which computer); a column it does not read is named
  const k = c.kept, day = k && k.at ? (typeof fmtDate === "function" ? fmtDate(String(k.at).slice(0, 10)) : String(k.at).slice(0, 10)) : "";
  const lead = k ? (c.how === "person" ? "Columns as you set them for this layout" : "Columns as kept for this layout") + (day ? " (saved " + day + ")" : "") + ": " : c.how === "person" ? "Columns read as you set them: " : "Columns read as: ";
  return <div className="bk-found bk-colsread" data-cols-read={c.how} data-cols-kept={k ? (k.near ? "near" : k.from) : undefined}>
    <span>{lead}<b>{saidCols(c)}</b>.{k && (k.added || []).length > 0 && <span data-cols-added="">{" Not read (new in this statement): " + k.added.map((x) => "“" + x + "”").join(", ") + "."}</span>}</span>
    {!open && <button type="button" className="linkbtn" data-cols-change="" onClick={() => setOpen(true)}>Change</button>}
    {open && <ColsPick head={c.head} map={c.map} onSave={save} onCancel={() => setOpen(false)} saveWords="Save and read again" />}
  </div>;
}

// read: how the file is read once the columns are kept (an upload's answer card reads its own file: UploadSay.jsx)
export function ColsChoose({ f, read }) {
  const [open, setOpen] = useState(false);
  if (!f || !Array.isArray(f.head) || !f.head.length) return null;
  const save = (m) => {
    const b = B(), co = CO(b.cid), file = b.lastFile;
    keepBoth(co, S.firm, "bank", f.head, m, "person", who()); Store.saveCompany(co); if (S.firm) Store.saveFirm();
    b.lastFail = null; render();
    if (read) read(); else if (file) uploadStatements([file]); else toast("Kept for this layout. Upload the statement again.");
  };
  return <div className="bk-colschoose" data-cols-choose="">
    {!open ? <span>FinCom could not tell which column is which. <button type="button" className="btn small" data-cols-open="" onClick={() => setOpen(true)}>Choose the columns</button></span>
      : <ColsPick head={f.head} map={{}} onSave={save} onCancel={() => setOpen(false)} saveWords="Save and read" />}
  </div>;
}
