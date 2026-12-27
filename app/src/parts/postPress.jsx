// next-fix-basics-2 (the owner, 03-Dec-2026: "posting must flow, no holds"): what a press of Post to Tally (or Create
// Tally file) needs before anything is sent, done by FinCom itself on the press, never a disabled button or a
// "Posting waits" line:
//   - the Tally company the client posts to (postTo), and the bank account's own Tally ledger (bank:<account id>);
//   - when FinCom's suggestion is an EXACT match (below) it is confirmed by FinCom on the press, recorded as a person's
//     confirmation is (choiceConfirm: by, at, why, prev), with who pressed and how it matched (rec.auto), so it shows
//     "confirmed by FinCom" and is changed or undone where a person's is (Change beside the ledger; the Tally page);
//   - when it is not exact, the press asks the one question inline and then goes on posting. Nothing is preselected in it
//     (the second review of 03-Dec-2026: an old guess preselected was one click from a wrong ledger): a suggestion is a
//     labelled choice at the top ("Suggested: Zeta Bank — pick to use"), and Post in the question stays off, with
//     "Choose one first." beside it, until the person picks.
// Exact, strictly (anything less is asked; the independent review of 03-Dec-2026 proved two wrong postings with less):
//   company: no person's choice yet, the person pressing may change the company (postToMayWrite), FinCom's cloud link
//     data for the client IS loaded (not loaded: loaded now from FinCom's cloud; could not be: asked), the link record
//     (when the firm has one) is readable, and that data names exactly ONE Tally company linked to the client. Nothing
//     else ever confirms a company: never a GSTIN, never a company merely open in a Tally. With a link record the record
//     decides and nothing is asked: allowed → posts; stopped → a stop; not linked → link it on the Tally page;
//   bank ledger: FinCom's one decision, bankLedgerDecide (src/js/60-choices.js): the statement's full number must be the
//     account's own (else "which account is it?", nothing confirmed or posted), and exactly ONE bank ledger (Bank
//     Accounts, Bank OD A/c, Bank OCC A/c, any group under them) carries the number, not confirmed for another account.
//     A name alike, a last-4 match or FinCom's kept guess is at most the labelled suggestion. A ledger confirmed for
//     another account is offered only as "used for <that account>".
// The question belongs to the client (and statement, or form) it was asked for: it is hidden, and its answer refused,
// once anything else is open, and the run it resumes is bound to the same; the run acts on what is on the screen at the
// moment it runs (never values kept from the first click), checks again what can go, and a second press while a press
// is going on, or its question is open, starts nothing.
// Nothing here reads Tally: the ledger list is what the page holds (FinCom's cloud copy).
import "../../../src/js/96-bank-decide.js";
import "../../../src/js/98-link-record.js";
import "../../../src/js/97-postto-link.js";
import "../../../src/js/96-bank-sent-heal.js";
// (a credit card's lines are posted with the card's vouchers: src/js/96-bank-card.js)
import "../lib/bankCard.js";
import { useState } from "react";
// next-shrink-legacy: the methods this file calls that only screens use come with src/js/99-screen-parts.js, out of legacy.js
import "../../../src/js/99-screen-parts.js";

const digits = (s) => String(s || "").replace(/\D/g, "");
const SUG = (n) => "Suggested: " + n + " — pick to use";
const nmc = (s) => (typeof ledNm === "function" ? ledNm(s) : String(s || "").trim()).toLowerCase();
const me = () => { const w = typeof whoAmI === "function" ? whoAmI() : ""; return w && w !== "this computer" ? w : "a person"; };
const redraw = () => { if (typeof FinComReact === "object" && FinComReact.redraw) FinComReact.redraw(); if (typeof render === "function") render(); };
const mayWrite = () => typeof postToMayWrite !== "function" || postToMayWrite();
// (review 13, lows 1, 2, 9) the label the question's words use (bankAccSay, src/js/96-bank-decide.js), one for both
const accWords = (a, among, co) => (!a ? "another account" : typeof bankAccSay === "function" ? bankAccSay(a, among, co) : (a.bank || "Bank") + (a.last4 ? " ··" + a.last4 : ""));

// FinCom's confirmation of an exact match: the same record as a person's, by "FinCom", with who pressed and how it matched
export function autoConfirm(co, key, value, how) {
  const who = me(), rec = choiceConfirm(co, key, value, { by: "FinCom", why: "exact match, confirmed when " + who + " pressed Post: " + how, nosave: true });
  if (rec) rec.auto = { pressedBy: who, at: rec.at, how };
  Store.saveCompany(co);
  return rec;
}

// ---------------------------------------------------------------- the Tally company
// the link record exists for the firm but could not be read now (its answer is not known: nothing is confirmed)
function recUnread() { return typeof LinkRec === "object" && LinkRec.on && LinkRec.on() && (!!LinkRec.st.err || !Array.isArray(LinkRec.st.rows)); }
// FinCom's cloud link data for the client: {loaded, names}
function linkData(co) { const n = typeof postToLinked === "function" ? postToLinked(co) : null; return Array.isArray(n) ? { loaded: true, names: n } : { loaded: false, names: [] }; }
// {name, how} when the company is an exact match (see the top); null otherwise
export function exactCompany(co, data) {
  if (!co || !mayWrite()) return null;
  const c = choiceGet(co, "postTo");
  if (c && c.state === "confirmed") return null;
  if (typeof linkPostOf === "function" && linkPostOf(co)) return null;   // the link record decides, nothing confirmed here
  if (recUnread()) return null;
  const d = data || linkData(co);
  if (!d.loaded || d.names.length !== 1) return null;
  const pick = d.names[0];
  if (c && c.value && nmc(c.value) !== nmc(pick)) return null;   // a different suggestion: asked, never replaced quietly
  return { name: pick, how: "the one Tally company linked to " + co.name + " in FinCom’s cloud" };
}
// what the press must do about the company: {ok} | {stopped} | {stop: words} | {ask: {...}}
// the link data, read now from FinCom's cloud when it is not loaded (never Tally), with what FinCom is doing said
async function readLink(co, busy) {
  let d = linkData(co);
  if (!d.loaded && !recUnread() && typeof TCloud === "object" && TCloud.on && TCloud.on() && typeof Cloud === "object" && Cloud.api) {
    busy && busy("Reading " + co.name + "’s Tally link from FinCom’s cloud…");
    try { const rows = (await Cloud.api("tally_companies?select=company,client_id&client_id=eq." + encodeURIComponent(co.id))) || [];
      d = { loaded: true, names: Array.from(new Set(rows.filter((r) => r && r.company && String(r.client_id || "") === String(co.id)).map((r) => (typeof ledNm === "function" ? ledNm(r.company) : r.company)))) }; }
    catch (e) { /* not known: decided by the caller */ }
    busy && busy("");
  }
  return d;
}
export async function companyStep(co, busy) {
  try { if (typeof postToFromLink === "function") await postToFromLink(co); } catch (e) { /* the cloud did not answer: decided below */ }
  const c = choiceGet(co, "postTo");
  // (the second review) a company picked from those open in Tally here while the link data could not load: looked at
  // again once the link data is there; one it contradicts is asked once (the link record's GUID check in Bridge.post
  // stays the real gate)
  if (c && c.state === "confirmed" && c.value && c.unlinked) {
    const d = await readLink(co, busy);
    if (d.loaded && d.names.length && !d.names.some((n) => nmc(n) === nmc(c.value))) {
      if (!mayWrite()) return { ask: { kind: "cannot", options: [], pre: "" } };
      const opts = d.names.map((n) => ({ value: n, label: n })).concat([{ value: c.value, label: c.value + " (your earlier choice)" }]);
      return { ask: { kind: "company", options: opts, pre: "", words: "FinCom’s link now says " + d.names.join(" or ") + "; you chose " + c.value + ". Which Tally company does " + co.name + " post to?" } };
    }
    if (d.loaded && d.names.length) { delete c.unlinked; Store.saveCompany(co); }
  }
  if (c && c.state === "confirmed") return c.value ? { ok: true, name: c.value } : { stopped: true };
  // the link record, when the firm has one, decides: never a question whose answer could allow what it stops
  const lp = typeof linkPostOf === "function" ? linkPostOf(co) : null;
  if (lp) {
    if (typeof postToProblem === "function" && !postToProblem(co, "")) return { ok: true };
    if (!lp.linked.length) return { stop: "Link " + co.name + " to its company in Tally (the Tally page) to post. Nothing was posted." };
    return { stopped: true };
  }
  if (typeof postToProblem === "function" && !postToProblem(co, "")) return { ok: true };
  // not loaded: loaded now from FinCom's cloud (never Tally)
  const d = await readLink(co, busy);
  if (!mayWrite()) return { ask: { kind: "cannot", options: [], pre: "" } };
  const x = exactCompany(co, d);
  if (x) { autoConfirm(co, "postTo", x.name, x.how); if (typeof postToCleared === "function") postToCleared(co); return { ok: true, name: x.name, auto: true }; }
  // asked: the companies linked to the client (the one linked, when it is not exact: a labelled suggestion, not
  // preselected); the link data not there at all: the companies open in this login's Tally (a company merely open is
  // never chosen by FinCom; one picked from them is looked at again when the link data comes: c.unlinked)
  let opts = d.names.map((n) => ({ value: n, label: d.names.length === 1 ? SUG(n) : n, suggest: d.names.length === 1 }));
  if (!d.loaded) { try { opts = ((typeof Bridge === "object" && Bridge.up && Bridge.up() && Bridge.st.open) || []).filter((o) => o && o.name).map((o) => ({ value: o.name, label: o.name + " (open in Tally here)", open: true })); } catch (e) { opts = []; } }
  // a value already there: offered, never preselected
  if (c && c.value && !opts.some((o) => nmc(o.value) === nmc(c.value))) opts.push({ value: c.value, label: c.value + " (found by FinCom, not linked)" });
  return { ask: { kind: "company", options: opts, pre: "", linkedNone: d.loaded && !d.names.length } };
}

// ---------------------------------------------------------------- the bank account's Tally ledger
// the other bank account of the client this ledger is confirmed for, or null
const usedFor = (co, acc, name) => bankLedOwner(co, acc, name, false);
// (fix round 4) only digits known to be the account's end (bankEnd4): never a mask's first digits said as its last 4
const last4 = (a) => (a ? (typeof bankEnd4 === "function" ? bankEnd4(a) : a.last4 || digits(a.acct).slice(-4)) : "") || "";
// "which account is it?": the statement's number is not this account's (acc), or the statement has no account (acc null)
// (review 3, M1) why: number (another number), none (no number printed), bank (another bank's name), ledger (the number
// of the account's confirmed Tally ledger is not the statement's)
// (review 8) the statement's number said as bankStmtWhy says it: its last digits ("··4455"), or as printed when a mask shows
// other digits ("XXXX XXXX 99XX"); a new account is never labelled with middle digits
// (review 11) why number: the accounts THE RULE finds the statement fits (d.fits), every one of them offered by name and
// last 4, and the words from what the rule found (src/js/96-bank-decide.js bankWhichSay); a new account's label shows
// the last 4 only when they are printed
function whichAsk(co, acc, st, d) {
  const why = d && d.why, fits = (d && d.fits) || [], bank = st.bank || (acc && acc.bank) || "Bank", all = (co.bankAccounts || []).filter((a) => a && a.id && (!acc || a.id !== acc.id));
  const fitIds = fits.map((a) => a.id), list = !acc || why === "none" || why === "bank" ? all : all.filter((a) => fitIds.includes(a.id));
  const shown = list.concat(acc ? [acc] : []).concat(why === "number" ? fits : []);
  const opts = list.map((a) => ({ value: "acc:" + a.id, label: accWords(a, shown, co) + (why === "number" ? " (fits this number)" : "") }));
  if (acc) opts.push({ value: "this", label: "This account (" + accWords(acc, shown, co) + ")" + (why === "number" && fitIds.includes(acc.id) ? " (fits this number)" : "") });
  const n4 = typeof bankNoLabel === "function" ? bankNoLabel(st.acct) : "";
  opts.push({ value: "new", label: "A new bank account (" + bank + (n4 ? " " + n4 : "") + ")" });
  const words = !acc ? "This statement is not tied to one of " + co.name + "’s bank accounts. Which account is it?"
    : why === "none" ? "This statement shows no account number. Which account is it?"
    : why === "bank" ? "This statement is of " + bank + ", not of " + (acc.bank || "this account’s bank") + " (" + accWords(acc, shown, co) + "). Which account is it?"
    : bankWhichSay(co, acc, st.acct, d) + " Which account is it?";
  return { kind: "which", options: opts, pre: "", words, st, acc: acc ? { id: acc.id } : null };
}
// (review 3, M2; review 4) the statement's full number kept on an account that has none, once FinCom confirms from it:
// only when it fits what the account shows (its last 4 digits, its masked digits) or the account shows no digits at all;
// the account's last 4 digits are never changed (Bank settings shows the number kept, with Clear)
function keepNo(co, acc, st) {
  const a = acc && (co.bankAccounts || []).find((x) => x && x.id === acc.id), n = st && typeof bankStNo === "function" ? bankStNo(st.acct) : null;
  if (!a || !n || !n.full || bankFullNo(a.acct)) return;
  const fits = bankNoFits(a, n), shows = digits(a.acct) || digits(a.last4);
  if (!(fits === true || (fits === null && !shows))) return;
  a.acct = n.full; Store.saveCompany(co);
}
// what the press must do about the bank ledger: {ok} | {ask: {...}}
export async function bankLedgerStep(co, acc, stNo, st) {
  if (!acc || !acc.id) return st ? { ask: whichAsk(co, null, st) } : { stop: "This statement is not tied to one of " + co.name + "’s bank accounts. Open it again from the bank page. Nothing was posted." };
  const d = st ? bankLedgerDecide(co, acc, null, undefined, st) : bankLedgerDecide(co, acc, stNo);
  if (d.kind === "which" && st) return { ask: whichAsk(co, acc, st, d) };
  if (d.kind === "which") return { stop: "This statement’s account number is not this bank account’s. Open it again from the bank page. Nothing was posted." };
  if (bankLedgerReady(co, acc) && !d.mismatch) return { ok: true };
  if (d.kind === "auto") {
    autoConfirm(co, "bank:" + acc.id, d.pre, d.how);
    keepNo(co, acc, st);
    const b = typeof B === "function" ? B() : null;
    if (b && b.cid === co.id && b.rows && typeof suggestAll === "function") { suggestAll(b.rows, true); saveBank({ rows: true }); }
    return { ok: true, name: d.pre, auto: true };
  }
  // asked: every bank ledger; the one suggestion (if any) first, labelled, never preselected
  // (fix round 3) a ledger whose number in Tally the statement's printed number is not (d.not) is said so beside it: a
  // person who picks it knows, and their pick is their say for this statement (answer: st.ledOk), never asked again;
  // not beside the ledger the question itself names for that (said once)
  const not = (d.not || []).map(nmc);
  const opts = bankLedsOf(co.id).filter((l) => !(d.suggest && nmc(l.name) === nmc(d.suggest))).map((l) => { const u = usedFor(co, acc, l.name); return { value: l.name, label: l.name + (u ? " (used for " + accWords(u) + ")" : "") + (st && not.includes(nmc(l.name)) && !(d.stNot && nmc(l.name) === nmc(d.mismatch)) ? " (its number in Tally is not this statement’s)" : ""), used: !!u }; });
  if (d.suggest) opts.unshift({ value: d.suggest, label: SUG(d.suggest), suggest: true });
  return { ask: { kind: "ledger", options: opts, pre: "", acc: { id: acc.id, bank: acc.bank, last4: last4(acc) }, st, mismatch: d.mismatch || "",
    words: d.mismatch ? bankLedWhy(acc, st ? st.acct : stNo, d, true) + " Which Tally ledger is it?" : "" } };
}

// ---------------------------------------------------------------- the press
// one question at a time, shown where it was asked (where: "bank", "bankbar", "post", "sales", "entry"), for the client
// and the place (key) it was asked for; busy: a press going on (its key)
export const Ask = { now: null, busy: "" };
function ask(where, key, p, q, go) { Ask.now = Object.assign({ where, key, cid: p.co.id, at: p.at, go, repress: p.repress }, q); redraw(); return { asked: true }; }
export function askClose() { Ask.now = null; redraw(); }
const keyOf = (p) => (p.at ? p.at() : p.co ? p.co.id : "");
// (review 11, finding 6 and low 8) + New's own words: the form closed (discarded) before its press could go on, or changed
function moved(p) {
  toast(p.where === "entry" && p.gone && p.gone() ? "The new entry for " + p.co.name + " was closed before it could be posted, so nothing of it was posted."
    : p.where === "entry" ? "The entry was changed after Post was pressed, so nothing was posted. Press Post again."
    : "Post was pressed for " + p.co.name + ", but something else is open now, so nothing was posted. Press Post again.");
  return { moved: true };
}
// p: {co, where, company: bool, bankSt: the statement (bank), acc: its bank account or null, stNo: the statement's number,
//     busy(text), at(): the place now, count(): what can go now, run(): the posting itself (it reads the screen as it is
//     when it runs, and is bound to its client to the end: src/js/00-core.js PostRun), repress(): the press again from
//     the start (after "which account is it?" is answered)}
// One posting at a time, whatever starts it (PostRun: a press, a row's Post, More › Post, Post again, a repost)
// again: a press refused while another posting ran, going on after it ended (Cancel that posting): only for the place it was
// pressed for (review 8, M6: never on what is open by then), and never in silence
// file: a press that only makes a Tally file (Create Tally file): nothing goes to Tally, so it is never held by a posting
// going on and holds nothing itself (as on staging, where it was never locked; review 14, F8 through the real button)
let presses = 0;
export async function pressPost(p, again) {
  if (!p || !p.co) return { none: true };
  const key = keyOf(p);
  // (a press let go by PostRun.release, Post anyway: its Ask.busy no longer counts; PostRun is the one record)
  if (!p.file && (typeof PostRun === "object" ? PostRun.busy() : Ask.busy)) { if (typeof PostRun === "object") { const again = () => (keyOf(p) === key ? pressPost(p, true) : moved(p)); again.cid = p.co.id; PostRun.refuse(again); } else toast("A posting is going on: wait for it to finish, then press Post again."); return { busy: true }; }
  if (Ask.now && Ask.now.where === p.where && Ask.now.key === key) return { asked: true };   // its question is open
  if (p.count && !p.count()) { if (again) toast("Nothing ready to post now for " + p.co.name + ", so nothing was posted."); return { none: true }; }   // nothing can go
  if (p.file) { if (Ask.now && Ask.now.where === p.where) Ask.now = null; return await steps(p, key, again); }
  Ask.now = null;
  const mine = Ask.busy = (key || "press") + "#" + ++presses;
  if (typeof PostRun === "object") { PostRun.press = mine; PostRun.pressCo = p.co.id; PostRun.seen = Date.now(); }
  // (a press let go meanwhile, Post anyway, clears nothing of the press that came after it)
  try { return await steps(p, key, again); } finally { if (Ask.busy === mine) Ask.busy = ""; if (typeof PostRun === "object" && PostRun.press === mine) { PostRun.press = ""; PostRun.pressCo = ""; PostRun.handed = false; } }
}
// the run handed over: its own start (PostRun.run) is let through, nothing else. The handover lasts until PostRun.run
// takes it or the press ends (pressPost's finally), not only while run() runs synchronously: a wrapper that waits first
// (the credit cards' cardPairHeal, src/js/96-bank-card.js) reached PostRun.run a microtask later and was refused as
// "a posting is going on" at every press, nothing sent (19-Dec-2026; tests/run_bank_press_handover.py)
function hand(p) {
  if (typeof PostRun !== "object" || p.file) return p.run();
  PostRun.handed = true;
  return p.run();
}
// a step that settles the press (FinCom's cloud read for the company, the ledger) not back in a minute: said, nothing
// posted, the press ends (never a press left busy, refusing every later one)
const STEP_MS = 60000;
function inTime(pr, p, what) {
  let t; const late = new Promise((res) => { t = setTimeout(() => { if (p.busy) p.busy(""); toast("FinCom could not settle " + what + " in time (FinCom’s cloud did not answer). Nothing was posted: press Post again."); res({ late: true, stopped: true }); }, STEP_MS); });
  return Promise.race([pr, late]).finally(() => clearTimeout(t));
}
// again: a refused press going on after Cancel that posting (pressPost): nothing is said ahead of its run, as on staging
// (basics-2 fix round 1, M5: the run's own checks, the Post page's Preview or test question, may still ask, so "now
// posting" would be words ahead of what happens); its run's own progress and result speak, or a step's answer ("posting
// is stopped", a question, "nothing ready"); the cancel itself says only what became of that posting
async function steps(p, key, again0) {
  const here = () => keyOf(p) === key;
  const again = () => (here() ? pressPost(p) : moved(p));
  if (p.company) {
    const r = await inTime(companyStep(p.co, p.busy), p, "the Tally company " + p.co.name + " posts to");
    if (r.late) return r;
    if (!here()) return moved(p);
    if (r.stopped) { toast("Posting to Tally is stopped for " + p.co.name + ". Allow it on the Tally page to post."); return { stopped: true }; }
    if (r.stop) { toast(r.stop); return { stopped: true }; }
    if (r.ask) return ask(p.where, key, p, r.ask, again);
  }
  if (p.bankSt || (p.acc !== undefined && p.acc !== null)) {
    const r = await inTime(bankLedgerStep(p.co, p.acc, p.stNo, p.bankSt), p, "this bank account’s Tally ledger");
    if (r.late) return r;
    if (!here()) return moved(p);
    if (r.stop) { toast(r.stop); return { stopped: true }; }
    if (r.ask) return ask(p.where, key, p, r.ask, again);
  }
  if (!here()) return moved(p);
  if (p.count && !p.count()) { toast(again0 ? "Nothing ready to post now for " + p.co.name + ", so nothing was posted." : "Nothing ready to post now."); return { none: true }; }
  return await hand(p);
}
// the answer to the question: a person's own confirmation, then the press goes on
function answer(q, co, v) {
  if (q.kind === "company") {
    // picked from the companies open in Tally here (no link data): kept with that mark, looked at again when it comes
    const o = q.options.find((x) => x.value === v), rec = choiceConfirm(co, "postTo", v, o && o.open ? { nosave: true, why: "picked from the companies open in Tally here; FinCom’s link data could not load" } : undefined);
    if (o && o.open && rec) { rec.unlinked = true; Store.saveCompany(co); }
    if (typeof postToCleared === "function") postToCleared(co); return true;
  }
  if (q.kind === "ledger" && q.acc && q.acc.id) {
    const b = typeof B === "function" ? B() : null;
    // (the ledger whose number is not the statement's, picked again by the person: their say, for this statement)
    // (review 5) with that ledger's number as it is now: asked again if it changes in Tally
    // (fix round 3) any ledger a person picks in the question asked for this statement is their say for it: the pick
    // posts, the same press never asks about that ledger again
    // (fix round 4) its number kept as the decision reads it (bankStNo: words, an IFSC or a branch code beside it left out)
    const say = () => { if (!q.st) return true; const l = (typeof Ledgers === "object" ? Ledgers.list(co.id) : []).find((x) => nmc(x.name) === nmc(v)); q.st.ledOk = { name: v, no: (l && (typeof bankStNo === "function" ? bankStNo(l.acNo).full : bankFullNo(l.acNo))) || "" }; saveBank({ stmts: true }); return true; };
    if (q.mismatch && q.st && nmc(v) === nmc(q.mismatch)) return say();
    if (b && b.cid === co.id && typeof bankConfirmAccLedger === "function") return bankConfirmAccLedger(q.acc.id, v) !== false && say();
    // (checked again as it is given: a ledger confirmed meanwhile for another account, in another tab, is refused)
    const used = bankLedUsedWhy(co, q.acc.id, v);
    if (used) { toast(used); return false; }
    choiceConfirm(co, "bank:" + q.acc.id, v); return say();
  }
  if (q.kind === "which" && q.st) {
    // which account the statement is: one of the client's, this one in spite of its number, or a new one (made only now)
    const st = q.st, b = typeof B === "function" ? B() : null;
    if (!b || b.cid !== co.id || !b.stmts.includes(st)) { toast("The statement changed meanwhile: press Post again. Nothing was posted."); return false; }
    // (review 3) the person's answer ties the statement: asked no more (acctOk); "this account in spite of its number" is
    // kept on the statement only, never on the account (review 4)
    if (v.startsWith("acc:")) { const a = (co.bankAccounts || []).find((x) => x.id === v.slice(4)); if (!a) return false; st.acctId = a.id; }
    else if (v === "this") { /* the statement's own mark below */ }
    else if (v === "new") {
      const sn = typeof bankStNo === "function" ? bankStNo(st.acct) : { full: "", tail: digits(st.acct) };
      const a = { id: "acc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), bank: st.bank || "Bank", acct: st.acct || "", last4: (sn.full || sn.tail || "").slice(-4), ifsc: st.ifsc || "", ledger: "" };
      co.bankAccounts = (co.bankAccounts || []).concat([a]); Store.saveCompany(co); st.acctId = a.id;
    } else return false;
    st.acctOk = digits(st.acct) || "none";
    saveBank({ stmts: true });
    return true;
  }
  return false;
}

// the question, inline where the button is: nothing preselected (a suggestion is labelled, to pick), then Post
export function PostAsk({ where, co, okText }) {
  const q = Ask.now;
  const [v, setV] = useState(null);
  if (!q || q.where !== where || !co) return null;
  // asked for another client or place than the one open now: not shown, and cleared
  if (q.cid !== co.id || (q.at && q.at() !== q.key)) { setTimeout(() => { if (Ask.now === q) askClose(); }, 0); return null; }
  const owner = S.companies[q.cid] || co;
  const vals = q.options.map((o) => o.value);
  const val = v !== null && vals.includes(v) ? v : q.pre && vals.includes(q.pre) ? q.pre : "";
  const label = q.words || (q.kind === "ledger" ? "Which Tally ledger is this bank account" + (q.acc && q.acc.bank ? " (" + q.acc.bank + (q.acc.last4 ? " ··" + q.acc.last4 : "") + ")" : "") + "?" : "Which Tally company does " + owner.name + " post to?");
  const go = () => {
    if (!val) return;
    if (Ask.now !== q || (q.at && q.at() !== q.key) || S.companies[q.cid] !== owner) { askClose(); return; }
    const g = (q.kind === "which" && q.repress) || q.go; setV(null); Ask.now = null;
    if (!answer(q, owner, val)) { redraw(); return; }
    g && g();
  };
  const none = q.kind === "cannot" ? "Only the firm’s owner or staff can choose which Tally company " + owner.name + " posts to. Ask one of them to press Post once, or to choose it on the Tally page."
    : q.kind === "company" ? (q.linkedNone ? owner.name + " is not linked to a Tally company in FinCom yet: link it on the Tally page, then post." : "No Tally company is known for " + owner.name + " yet: link it on the Tally page.")
    : "No bank ledger is in " + owner.name + "’s ledger list yet: bring in the ledger list on Books › From Tally.";
  return <div className="bk-found post-ask" data-post-ask={q.kind} role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "6px 0" }}>
    {q.kind !== "cannot" && <b>{label}</b>}{" "}
    {q.options.length ? <select data-post-ask-pick="" style={{ width: "auto", maxWidth: 420 }} aria-label={label} value={val} onChange={(e) => setV(e.target.value)}>
        {!val && <option value="">Choose…</option>}
        {q.options.map((o) => <option key={o.value} value={o.value} data-post-ask-suggest={o.suggest ? "" : undefined}>{o.label}</option>)}</select>
      : <span className="note" data-post-ask-none="">{none}</span>}{" "}
    {q.options.length > 0 && <button type="button" className="btn small primary" data-post-ask-go="" disabled={!val} onClick={go}>{okText || "Post"}</button>}
    {q.options.length > 0 && !val && <span className="note" data-post-ask-choose="">{(q.options.find((o) => o.suggest) ? "Suggested: " + q.options.find((o) => o.suggest).value + " — pick it in the list to use it. " : "") + "Choose one first."}</span>}{" "}
    <button type="button" className="linkbtn" data-post-ask-cancel="" onClick={() => { setV(null); askClose(); }}>{q.options.length ? "Cancel" : "OK"}</button>
  </div>;
}

// ---------------------------------------------------------------- the bank lines a press sends
// the lines Post to Tally (and Create Tally file) send: one answer for the number on the button and for the sending
// (bankSendWhy, src/js/96-bank-sent-heal.js, which postBankToTally and exportBankXml use too)
// (next-fix-bank-open) each line's answer once a drawing (perRender), however many parts of the page ask it
const SEND_PR = {};
function sendWhy(r) {
  // (the statement's page given: its answer is the press's, a card's payment paired already left out: src/js/96-bank-card.js)
  if (typeof perRender !== "function") return bankSendWhy(r, B());
  const m = perRender(SEND_PR, "w", () => new WeakMap());
  let v = m.get(r); if (v === undefined) m.set(r, v = bankSendWhy(r, B())); return v;
}
export function bankSendable(rows) {
  return (rows || []).filter((r) => r && typeof bankSendWhy === "function" && !sendWhy(r));
}
// why nothing can go, in plain words ("" when something can)
export function bankNothingWords(rows) {
  const ready = (rows || []).filter((r) => r && r.state === "ready");
  // (next-fix-bank-open) one line that can go is enough: not each line asked at every drawing
  if (!ready.length || ready.some((r) => typeof bankSendWhy === "function" && !sendWhy(r))) return "";
  const n = {}; ready.forEach((r) => { const k = sendWhy(r); n[k] = (n[k] || 0) + 1; });
  const say = { ledger: ["needs a ledger", "need a ledger"], misread: ["may have been misread (check its amount)", "may have been misread (check their amounts)"], own: ["is the bank account itself", "are the bank account itself"],
    review: ["needs a check with Tally", "need a check with Tally"], posted: ["is already posted", "are already posted"], sending: ["is already on its way to Tally", "are already on their way to Tally"], vch: ["does not add up", "do not add up"], repeat: ["is marked Possible repeat", "are marked Possible repeat"], notTally: ["is not the Tally entry it was matched to", "are not the Tally entries they were matched to"],
    date: ["has no proper date", "have no proper date"], nolist: ["waits for the client’s ledger list (More › Reload ledgers from Tally)", "wait for the client’s ledger list (More › Reload ledgers from Tally)"] };
  return "Nothing ready to post: " + Object.entries(n).map(([k, c]) => c + " " + ((say[k] || ["cannot go", "cannot go"])[c === 1 ? 0 : 1])).join(", ") + ".";
}
