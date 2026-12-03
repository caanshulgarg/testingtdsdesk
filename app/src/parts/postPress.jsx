// next-fix-basics-2 (the owner, 03-Dec-2026: "posting must flow, no holds"): what a press of Post to Tally (or Create
// Tally file) needs before anything is sent, done by FinCom itself on the press, never a disabled button or a
// "Posting waits" line:
//   - the Tally company the client posts to (postTo), and the bank account's own Tally ledger (bank:<account id>);
//   - when FinCom's suggestion is an EXACT match (below) it is confirmed by FinCom on the press, recorded as a person's
//     confirmation is (choiceConfirm: by, at, why, prev), with who pressed and how it matched (rec.auto), so it shows
//     "confirmed by FinCom" and is changed or undone where a person's is (Change beside the ledger; the Tally page);
//   - when it is not exact, the press asks the one question inline (a suggestion preselected only when there is one) and
//     then goes on posting.
// Exact, strictly (anything less is asked; the independent review of 03-Dec-2026 proved two wrong postings with less):
//   company: no person's choice yet, the person pressing may change the company (postToMayWrite), FinCom's cloud link
//     data for the client IS loaded (not loaded: loaded now from FinCom's cloud; could not be: asked), the link record
//     (when the firm has one) is readable, and that data names exactly ONE Tally company linked to the client. Nothing
//     else ever confirms a company: never a GSTIN, never a company merely open in a Tally. With a link record the record
//     decides and nothing is asked: allowed → posts; stopped → a stop; not linked → link it on the Tally page;
//   bank ledger: no person's choice yet, and among the client's bank ledgers (Bank Accounts, Bank OD A/c, Bank OCC A/c
//     and any group under them, by the whole group chain; FinCom's copy of the ledger list), exactly ONE whose account
//     number is the statement's full, unmasked number (6 digits or more, the same digits, leading zeros too), and that
//     ledger is not confirmed for another bank account of the client. A name alike is never enough: it is the suggestion
//     preselected in the question (one click to accept). A ledger confirmed for another account is offered only as
//     "used for <that account>", never preselected.
// The question belongs to the client (and statement, or form) it was asked for: it is hidden, and its answer refused,
// once anything else is open, and the run it resumes is bound to the same; the run acts on what is on the screen at the
// moment it runs (never values kept from the first click), checks again what can go, and a second press while a press
// is going on, or its question is open, starts nothing.
// Nothing here reads Tally: the ledger list is what the page holds (FinCom's cloud copy).
import "../../../src/js/98-link-record.js";
import "../../../src/js/97-postto-link.js";
import "../../../src/js/96-bank-sent-heal.js";
import { useState } from "react";

const BANK_GROUP = /^(bank\s*accounts?|bank\s*od\s*a\/?c|bank\s*occ\s*a\/?c)$/i;
const digits = (s) => String(s || "").replace(/\D/g, "");
const masked = (s) => /[x*•]/i.test(String(s || ""));
const words = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/\b(bank|ltd|limited|the|a\/?c|account|of)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const nmc = (s) => (typeof ledNm === "function" ? ledNm(s) : String(s || "").trim()).toLowerCase();
const me = () => { const w = typeof whoAmI === "function" ? whoAmI() : ""; return w && w !== "this computer" ? w : "a person"; };
const redraw = () => { if (typeof FinComReact === "object" && FinComReact.redraw) FinComReact.redraw(); if (typeof render === "function") render(); };
const mayWrite = () => typeof postToMayWrite !== "function" || postToMayWrite();
const accWords = (a) => (a ? (a.bank || "Bank") + " ··" + (a.last4 || digits(a.acct).slice(-4) || "?") : "another account");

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
export async function companyStep(co, busy) {
  try { if (typeof postToFromLink === "function") await postToFromLink(co); } catch (e) { /* the cloud did not answer: decided below */ }
  const c = choiceGet(co, "postTo");
  if (c && c.state === "confirmed") return c.value ? { ok: true, name: c.value } : { stopped: true };
  // the link record, when the firm has one, decides: never a question whose answer could allow what it stops
  const lp = typeof linkPostOf === "function" ? linkPostOf(co) : null;
  if (lp) {
    if (typeof postToProblem === "function" && !postToProblem(co, "")) return { ok: true };
    if (!lp.linked.length) return { stop: "Link " + co.name + " to its company in Tally (the Tally page) to post. Nothing was posted." };
    return { stopped: true };
  }
  if (typeof postToProblem === "function" && !postToProblem(co, "")) return { ok: true };
  let d = linkData(co);
  // not loaded: loaded now from FinCom's cloud (never Tally), with what FinCom is doing said
  if (!d.loaded && !recUnread() && typeof TCloud === "object" && TCloud.on && TCloud.on() && typeof Cloud === "object" && Cloud.api) {
    busy && busy("Reading " + co.name + "’s Tally link from FinCom’s cloud…");
    try { const rows = (await Cloud.api("tally_companies?select=company,client_id&client_id=eq." + encodeURIComponent(co.id))) || [];
      d = { loaded: true, names: Array.from(new Set(rows.filter((r) => r && r.company && String(r.client_id || "") === String(co.id)).map((r) => (typeof ledNm === "function" ? ledNm(r.company) : r.company)))) }; }
    catch (e) { /* asked below */ }
    busy && busy("");
  }
  if (!mayWrite()) return { ask: { kind: "cannot", options: [], pre: "" } };
  const x = exactCompany(co, d);
  if (x) { autoConfirm(co, "postTo", x.name, x.how); if (typeof postToCleared === "function") postToCleared(co); return { ok: true, name: x.name, auto: true }; }
  // asked: the companies linked to the client; the link data not there at all: the companies open in this login's Tally,
  // none preselected (a company merely open is never chosen by FinCom)
  let opts = d.names.map((n) => ({ value: n, label: n })), pre = d.names.length === 1 ? d.names[0] : "";
  if (!d.loaded) { try { opts = ((typeof Bridge === "object" && Bridge.up && Bridge.up() && Bridge.st.open) || []).filter((o) => o && o.name).map((o) => ({ value: o.name, label: o.name + " (open in Tally here)" })); } catch (e) { opts = []; } pre = ""; }
  // a suggestion already there: offered; preselected only when it is one of the linked companies
  if (c && c.value) { const linked = d.names.some((n) => nmc(n) === nmc(c.value)); if (!opts.some((o) => nmc(o.value) === nmc(c.value))) opts.unshift({ value: c.value, label: c.value + (linked ? "" : " (found by FinCom, not linked)") }); if (linked) pre = c.value; }
  return { ask: { kind: "company", options: opts, pre, linkedNone: d.loaded && !d.names.length } };
}

// ---------------------------------------------------------------- the bank account's Tally ledger
function isBankLed(co, l) {
  let ch = [];
  try { ch = typeof Ledgers === "object" && Ledgers.chain ? Ledgers.chain(co.id, l.name) || [] : []; } catch (e) { ch = []; }
  return ch.concat([l.group]).some((g) => BANK_GROUP.test(String(g || "").trim()));
}
export function bankLeds(co) { try { return (Ledgers.list(co.id) || []).filter((l) => l && l.name && isBankLed(co, l)); } catch (e) { return []; } }
// the other bank account of the client this ledger is confirmed for, or null
function usedFor(co, acc, name) {
  return (co.bankAccounts || []).find((a) => { if (!a || !a.id || a.id === acc.id) return false; const c = choiceGet(co, "bank:" + a.id); return !!(c && c.state === "confirmed" && c.value && nmc(c.value) === nmc(name)); }) || null;
}
// the statement's full account number (unmasked, 6 digits or more), else ""
function fullNo(acc, stNo) { const s = stNo && !masked(stNo) ? digits(stNo) : !masked(acc.acct) ? digits(acc.acct) : ""; return s.length >= 6 ? s : ""; }
// {name, how} when the bank account's ledger is an exact match (see the top); null otherwise
export function exactBankLedger(co, acc, stNo) {
  if (!co || !acc || !acc.id) return null;
  const c = bankLedgerChoice(co, acc);
  if (c.value && c.state === "confirmed" && !c.gone) return null;
  const ac = fullNo(acc, stNo);
  if (!ac) return null;
  const byAc = bankLeds(co).filter((l) => digits(l.acNo) === ac);
  if (byAc.length !== 1 || usedFor(co, acc, byAc[0].name)) return null;
  if (c.value && !c.gone && nmc(c.value) !== nmc(byAc[0].name)) return null;   // a different suggestion: asked
  return { name: byAc[0].name, how: "the only bank ledger with account number " + ac };
}
// the suggestion preselected in the question: the one bank ledger named as the statement's bank (and no other bank ledger
// even mentioning it), not one confirmed for another account, its own number (when known) not another account's
function nameSuggest(co, acc, leds) {
  const bank = words(acc.bank), last4 = digits(acc.last4 || acc.acct).slice(-4);
  if (!bank) return "";
  const free = leds.filter((l) => !usedFor(co, acc, l.name));
  const mention = free.filter((l) => (" " + words(l.name) + " ").includes(" " + bank + " ")), same = mention.filter((l) => words(l.name) === bank);
  if (same.length !== 1 || mention.length !== 1) return "";
  const la = digits(same[0].acNo);
  return la && last4.length === 4 && !la.endsWith(last4) ? "" : same[0].name;
}
// what the press must do about the bank ledger: {ok} | {ask: {...}}
export async function bankLedgerStep(co, acc, stNo) {
  if (!acc || !acc.id) return { stop: "This statement is not tied to one of " + co.name + "’s bank accounts. Open it again from the bank page. Nothing was posted." };
  if (bankLedgerReady(co, acc)) return { ok: true };
  const x = exactBankLedger(co, acc, stNo);
  if (x) {
    autoConfirm(co, "bank:" + acc.id, x.name, x.how);
    const b = typeof B === "function" ? B() : null;
    if (b && b.cid === co.id && b.rows && typeof suggestAll === "function") { suggestAll(b.rows, true); saveBank({ rows: true }); }
    return { ok: true, name: x.name, auto: true };
  }
  const leds = bankLeds(co), c = bankLedgerChoice(co, acc);
  const opts = leds.map((l) => { const u = usedFor(co, acc, l.name); return { value: l.name, label: l.name + (u ? " (used for " + accWords(u) + ")" : ""), used: !!u }; });
  let pre = c.value && !c.gone ? (typeof exactLedger === "function" && exactLedger(c.value)) || c.value : "";
  if (pre && usedFor(co, acc, pre)) pre = "";
  if (pre && !opts.some((o) => nmc(o.value) === nmc(pre))) opts.unshift({ value: pre, label: pre });
  if (!pre) pre = nameSuggest(co, acc, leds);
  return { ask: { kind: "ledger", options: opts, pre, acc: { id: acc.id, bank: acc.bank, last4: acc.last4 || digits(acc.acct).slice(-4) } } };
}

// ---------------------------------------------------------------- the press
// one question at a time, shown where it was asked (where: "bank", "bankbar", "post", "sales", "entry"), for the client
// and the place (key) it was asked for; busy: a press going on (its key)
export const Ask = { now: null, busy: "" };
function ask(where, key, p, q, go) { Ask.now = Object.assign({ where, key, cid: p.co.id, at: p.at, go }, q); redraw(); return { asked: true }; }
export function askClose() { Ask.now = null; redraw(); }
const keyOf = (p) => (p.at ? p.at() : p.co ? p.co.id : "");
function moved(p) { toast("Post was pressed for " + p.co.name + ", but something else is open now, so nothing was posted. Press Post again."); return { moved: true }; }
// p: {co, where, company: bool, acc: bank account or null, stNo: the statement's number, busy(text), at(): the place now,
//     count(): what can go now, run(): the posting itself (it reads the screen as it is when it runs)}
export async function pressPost(p) {
  if (!p || !p.co) return { none: true };
  const key = keyOf(p);
  if (Ask.busy) { toast("A posting is going on: wait for it to finish."); return { busy: true }; }   // a press is going on
  if (Ask.now && Ask.now.where === p.where && Ask.now.key === key) return { asked: true };   // its question is open
  if (p.count && !p.count()) return { none: true };                                          // nothing can go: nothing at all
  Ask.now = null;
  Ask.busy = key || "press";
  try { return await steps(p, key); } finally { Ask.busy = ""; }
}
async function steps(p, key) {
  const here = () => keyOf(p) === key;
  const again = () => (here() ? pressPost(p) : moved(p));
  if (p.company) {
    const r = await companyStep(p.co, p.busy);
    if (!here()) return moved(p);
    if (r.stopped) { toast("Posting to Tally is stopped for " + p.co.name + ". Allow it on the Tally page to post."); return { stopped: true }; }
    if (r.stop) { toast(r.stop); return { stopped: true }; }
    if (r.ask) return ask(p.where, key, p, r.ask, again);
  }
  if (p.acc !== undefined && p.acc !== null) {
    const r = await bankLedgerStep(p.co, p.acc, p.stNo);
    if (!here()) return moved(p);
    if (r.stop) { toast(r.stop); return { stopped: true }; }
    if (r.ask) return ask(p.where, key, p, r.ask, again);
  }
  if (!here()) return moved(p);
  if (p.count && !p.count()) { toast("Nothing ready to post now."); return { none: true }; }
  return await p.run();
}
// the answer to the question: a person's own confirmation, then the press goes on
function answer(q, co, v) {
  if (q.kind === "company") { choiceConfirm(co, "postTo", v); if (typeof postToCleared === "function") postToCleared(co); return true; }
  if (q.kind === "ledger" && q.acc && q.acc.id) {
    const b = typeof B === "function" ? B() : null;
    if (b && b.cid === co.id && typeof bankConfirmAccLedger === "function") return bankConfirmAccLedger(q.acc.id, v) !== false;
    choiceConfirm(co, "bank:" + q.acc.id, v); return true;
  }
  return false;
}

// the question, inline where the button is: the suggestion preselected (when there is one), then Post
export function PostAsk({ where, co, okText }) {
  const q = Ask.now;
  const [v, setV] = useState(null);
  if (!q || q.where !== where || !co) return null;
  // asked for another client or place than the one open now: not shown, and cleared
  if (q.cid !== co.id || (q.at && q.at() !== q.key)) { setTimeout(() => { if (Ask.now === q) askClose(); }, 0); return null; }
  const owner = S.companies[q.cid] || co;
  const vals = q.options.map((o) => o.value);
  const val = v !== null && vals.includes(v) ? v : q.pre && vals.includes(q.pre) ? q.pre : "";
  const label = q.kind === "ledger" ? "Which Tally ledger is this bank account" + (q.acc && q.acc.bank ? " (" + q.acc.bank + (q.acc.last4 ? " ··" + q.acc.last4 : "") + ")" : "") + "?" : "Which Tally company does " + owner.name + " post to?";
  const go = () => {
    if (!val) return;
    if (Ask.now !== q || (q.at && q.at() !== q.key) || S.companies[q.cid] !== owner) { askClose(); return; }
    const g = q.go; setV(null); Ask.now = null;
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
        {q.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      : <span className="note" data-post-ask-none="">{none}</span>}{" "}
    {q.options.length > 0 && <button type="button" className="btn small primary" data-post-ask-go="" disabled={!val} onClick={go}>{okText || "Post"}</button>}
    {q.options.length > 0 && !val && <span className="note" data-post-ask-choose="">Choose one first.</span>}{" "}
    <button type="button" className="linkbtn" data-post-ask-cancel="" onClick={() => { setV(null); askClose(); }}>{q.options.length ? "Cancel" : "OK"}</button>
  </div>;
}

// ---------------------------------------------------------------- the bank lines a press sends
// the lines Post to Tally (and Create Tally file) send: one answer for the number on the button and for the sending
// (bankSendWhy, src/js/96-bank-sent-heal.js, which postBankToTally and exportBankXml use too)
export function bankSendable(rows) {
  return (rows || []).filter((r) => r && typeof bankSendWhy === "function" && !bankSendWhy(r));
}
// why nothing can go, in plain words ("" when something can)
export function bankNothingWords(rows) {
  const ready = (rows || []).filter((r) => r && r.state === "ready");
  if (!ready.length || bankSendable(ready).length) return "";
  const n = {}; ready.forEach((r) => { const k = bankSendWhy(r); n[k] = (n[k] || 0) + 1; });
  const say = { ledger: ["needs a ledger", "need a ledger"], misread: ["may have been misread (check its amount)", "may have been misread (check their amounts)"], own: ["is the bank account itself", "are the bank account itself"],
    review: ["needs a check with Tally", "need a check with Tally"], posted: ["is already posted", "are already posted"], vch: ["does not add up", "do not add up"], repeat: ["is marked Possible repeat", "are marked Possible repeat"], notTally: ["is not the Tally entry it was matched to", "are not the Tally entries they were matched to"],
    date: ["has no proper date", "have no proper date"], nolist: ["waits for the client’s ledger list (More › Reload ledgers from Tally)", "wait for the client’s ledger list (More › Reload ledgers from Tally)"] };
  return "Nothing ready to post: " + Object.entries(n).map(([k, c]) => c + " " + ((say[k] || ["cannot go", "cannot go"])[c === 1 ? 0 : 1])).join(", ") + ".";
}
