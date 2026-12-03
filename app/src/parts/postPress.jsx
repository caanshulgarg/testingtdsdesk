// next-fix-basics-2 (the owner, 03-Dec-2026: "posting must flow, no holds"): what a press of Post to Tally (or Create
// Tally file) needs before anything is sent, done by FinCom itself on the press, never a disabled button or a
// "Posting waits" line:
//   - the Tally company the client posts to (postTo), and the bank account's own Tally ledger (bank:<account id>);
//   - when FinCom's suggestion is an EXACT match (below) it is confirmed by FinCom on the press, recorded as a person's
//     confirmation is (choiceConfirm: by, at, why, prev), with who pressed and how it matched (rec.auto), so it shows
//     "confirmed by FinCom" and is changed or undone where a person's is (Change beside the ledger; the Tally page);
//   - when it is not exact, the press asks the one question inline (the suggestion preselected) and then goes on posting.
// Exact, strictly (anything less is asked):
//   company: no person's choice yet, and EITHER exactly one Tally company is linked to the client in FinCom's cloud OR,
//     none linked, exactly one company known for it (FinCom's cloud, the Tally open here) has the client's GSTIN; a
//     different suggestion already there, a link record that does not allow posting, or a person's "stop posting": asked
//     / left as the person set it;
//   bank ledger: no person's choice yet, and, among the ledgers under Bank Accounts / Bank OD in the client's ledger list
//     (FinCom's cloud copy), EITHER exactly one whose bank account number equals the statement's full, unmasked number
//     (6 digits or more) OR exactly one whose name, normalised, is the statement's bank name (with "bank", "ltd" and
//     punctuation left out) and no other bank ledger even mentions that bank; and any suggestion already there is that
//     same ledger, and no ledger's account number contradicts the statement's.
// Nothing here reads Tally: the ledger list comes from what the page holds, else FinCom's cloud copy (cloudOnly).
import "../../../src/js/98-link-record.js";
import "../../../src/js/97-postto-link.js";
import { useState } from "react";

const BANK_ONLY = /bank accounts|bank od/i;
const digits = (s) => String(s || "").replace(/\D/g, "");
const masked = (s) => /[x*•]/i.test(String(s || ""));
const words = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/\b(bank|ltd|limited|the|a\/?c|account|of)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const nmc = (s) => (typeof ledNm === "function" ? ledNm(s) : String(s || "").trim()).toLowerCase();
const me = () => { const w = typeof whoAmI === "function" ? whoAmI() : ""; return w && w !== "this computer" ? w : "a person"; };
const redraw = () => { if (typeof FinComReact === "object" && FinComReact.redraw) FinComReact.redraw(); if (typeof render === "function") render(); };

// FinCom's confirmation of an exact match: the same record as a person's, by "FinCom", with who pressed and how it matched
export function autoConfirm(co, key, value, how) {
  const who = me(), rec = choiceConfirm(co, key, value, { by: "FinCom", why: "exact match, confirmed when " + who + " pressed Post: " + how, nosave: true });
  if (rec) rec.auto = { pressedBy: who, at: rec.at, how };
  Store.saveCompany(co);
  return rec;
}

// ---------------------------------------------------------------- the Tally company
function cloudRows(co) {
  const st = (typeof TLight === "object" && TLight.st) || {}, pane = (typeof TCloud === "object" && TCloud.pane) || {};
  const rows = st.cos && st.cos.length ? st.cos : Array.isArray(pane.companies) ? pane.companies : [];
  return rows.filter((r) => r && r.company && String(r.client_id || "") === String(co.id));
}
// every company FinCom knows for this client, with the GSTINs seen for it: [{name, gstins:Set, linked}]
export function companiesFor(co) {
  const out = new Map();
  const add = (name, gstin, linked) => { const n = typeof ledNm === "function" ? ledNm(name) : String(name || "").trim(); if (!n) return; const k = n.toLowerCase(), x = out.get(k) || { name: n, gstins: new Set(), linked: false };
    const g = typeof gstinKeyOf === "function" ? gstinKeyOf(gstin) : ""; if (g) x.gstins.add(g); if (linked) x.linked = true; out.set(k, x); };
  const linked = (typeof postToLinked === "function" && postToLinked(co)) || [];
  linked.forEach((n) => add(n, "", true));
  cloudRows(co).forEach((r) => add(r.company, r.gstin, true));
  try { if (typeof Bridge === "object" && Bridge.up && Bridge.up()) { const o = Bridge.openFor(co); if (o) add(o.name, o.gstin, false); (Bridge.st.open || []).forEach((x) => add(x.name, x.gstin, false)); } } catch (e) { /* none open */ }
  return Array.from(out.values());
}
// {name, how} when the company is an exact match (see the top); null otherwise
export function exactCompany(co) {
  if (!co) return null;
  const c = choiceGet(co, "postTo");
  if (c && c.state === "confirmed") return null;
  const lp = typeof linkPostOf === "function" ? linkPostOf(co) : null;
  if (lp) return null;   // the link record decides (postToFromLink); a company it does not allow is a person's to allow
  const all = companiesFor(co), linked = all.filter((x) => x.linked);
  let pick = null, how = "";
  if (linked.length === 1) { pick = linked[0].name; how = "the one Tally company linked to " + co.name; }
  else if (!linked.length) {
    const g = typeof gstinKeyOf === "function" ? gstinKeyOf(co.gstin) : "";
    const same = g ? all.filter((x) => x.gstins.has(g) && x.gstins.size === 1) : [];
    if (g && same.length === 1 && !all.some((x) => x !== same[0] && x.gstins.has(g))) { pick = same[0].name; how = "the one Tally company with GSTIN " + g; }
  }
  if (!pick) return null;
  if (c && c.value && nmc(c.value) !== nmc(pick)) return null;   // a different suggestion: asked, never replaced quietly
  return { name: pick, how };
}
// what the press must do about the company: {ok} | {stopped} | {ask: {options, pre}}
export async function companyStep(co) {
  try { if (typeof postToFromLink === "function") await postToFromLink(co); } catch (e) { /* the cloud did not answer: decided below */ }
  const c = choiceGet(co, "postTo");
  if (c && c.state === "confirmed") return c.value ? { ok: true, name: c.value } : { stopped: true };
  // the posting's own gate (the link record's, when read) already allows it: nothing to ask
  if (typeof postToProblem === "function" && !postToProblem(co, "")) return { ok: true };
  const x = exactCompany(co);
  if (x) { autoConfirm(co, "postTo", x.name, x.how); if (typeof postToCleared === "function") postToCleared(co); return { ok: true, name: x.name, auto: true }; }
  const lp = typeof linkPostOf === "function" ? linkPostOf(co) : null;
  const names = lp ? lp.linked.slice() : companiesFor(co).map((y) => y.name);
  if (c && c.value && !names.some((n) => nmc(n) === nmc(c.value))) names.unshift(c.value);
  const pre = (c && c.value) || names[0] || "";
  return { ask: { kind: "company", options: names, pre } };
}

// ---------------------------------------------------------------- the bank account's Tally ledger
function bankLeds(co) { try { return (Ledgers.list(co.id) || []).filter((l) => l && l.name && BANK_ONLY.test(l.group || "")); } catch (e) { return []; } }
// {name, how} when the bank account's ledger is an exact match (see the top); null otherwise
export function exactBankLedger(co, acc) {
  if (!co || !acc || !acc.id) return null;
  const c = bankLedgerChoice(co, acc);
  if (c.value && c.state === "confirmed" && !c.gone) return null;
  const leds = bankLeds(co);
  if (!leds.length) return null;
  const ac = masked(acc.acct) ? "" : digits(acc.acct);
  let pick = null, how = "";
  if (ac.length >= 6) {
    const byAc = leds.filter((l) => digits(l.acNo) === ac);
    if (byAc.length === 1) { pick = byAc[0]; how = "the only bank ledger with account number " + ac; }
    else if (byAc.length > 1) return null;
  }
  if (!pick) {
    const bank = words(acc.bank);
    if (!bank) return null;
    const mention = leds.filter((l) => (" " + words(l.name) + " ").includes(" " + bank + " "));
    const same = mention.filter((l) => words(l.name) === bank);
    if (same.length !== 1 || mention.length !== 1) return null;
    // a ledger whose own account number is not the statement's (when both are known) is not this account
    const la = digits(same[0].acNo), last4 = digits(acc.last4 || acc.acct).slice(-4);
    if (la && ((ac.length >= 6 && la !== ac) || (last4.length === 4 && !la.endsWith(last4)))) return null;
    pick = same[0]; how = "the only bank ledger named " + same[0].name;
  }
  if (c.value && !c.gone && nmc(c.value) !== nmc(pick.name)) return null;   // a different suggestion: asked
  return { name: pick.name, how };
}
// what the press must do about the bank ledger: {ok} | {ask: {options, pre}}; busy(text) shows what FinCom is doing
export async function bankLedgerStep(co, acc, busy) {
  if (!acc || !acc.id) return { ask: { kind: "ledger", options: bankLeds(co).map((l) => l.name), pre: "" } };
  if (bankLedgerReady(co, acc)) return { ok: true };
  // no ledger list held yet: FinCom's cloud copy of the books has it (never a read of Tally)
  if (!(Ledgers.list(co.id) || []).length && typeof TCloud === "object" && TCloud.on && TCloud.on()) {
    busy && busy("Loading " + co.name + "’s ledger list from FinCom’s copy of Tally…");
    try { await Ledgers.load(co.id, { fresh: true, cloudOnly: true }); } catch (e) { /* asked below */ }
    busy && busy("");
  }
  if (bankLedgerReady(co, acc)) return { ok: true };
  const x = exactBankLedger(co, acc);
  if (x) {
    autoConfirm(co, "bank:" + acc.id, x.name, x.how);
    const b = typeof B === "function" ? B() : null;
    if (b && b.cid === co.id && b.rows && typeof suggestAll === "function") { suggestAll(b.rows, true); saveBank({ rows: true }); }
    return { ok: true, name: x.name, auto: true };
  }
  const c = bankLedgerChoice(co, acc), opts = bankLeds(co).map((l) => l.name);
  const pre = c.value && !c.gone ? (typeof exactLedger === "function" && exactLedger(c.value)) || c.value : "";
  if (pre && !opts.some((n) => nmc(n) === nmc(pre))) opts.unshift(pre);
  return { ask: { kind: "ledger", options: opts, pre, acc } };
}

// ---------------------------------------------------------------- the press
// one question at a time, shown where it was asked (where: "bank", "post", "sales", "entry")
export const Ask = { now: null };
function ask(where, q, go) { Ask.now = Object.assign({ where, go }, q); redraw(); return { asked: true }; }
export function askClose() { Ask.now = null; redraw(); }
// steps: {co, where, company: bool, acc: bank account or null, busy(text), run()}; run() is the posting itself
export async function pressPost(p) {
  Ask.now = null;
  const again = () => pressPost(p);
  if (p.company) {
    const r = await companyStep(p.co);
    if (r.stopped) { toast("Posting to Tally is stopped for " + p.co.name + ". Allow it on the Tally page to post."); return { stopped: true }; }
    if (r.ask) return ask(p.where, r.ask, again);
  }
  if (p.acc !== undefined && p.acc !== null) {
    const r = await bankLedgerStep(p.co, p.acc, p.busy);
    if (r.ask) return ask(p.where, r.ask, again);
  }
  return p.run();
}
// the answer to the question: a person's own confirmation, then the press goes on
function answer(q, co, v) {
  if (q.kind === "company") {
    const rec = typeof LinkRec === "object" && LinkRec.ready && LinkRec.ready() && typeof postToAllow === "function";
    if (rec) postToAllow(co, v); else { choiceConfirm(co, "postTo", v); if (typeof postToCleared === "function") postToCleared(co); }
  } else if (q.acc) {
    const b = typeof B === "function" ? B() : null;
    if (b && b.cid === co.id && typeof bankConfirmAccLedger === "function") { if (!bankConfirmAccLedger(q.acc.id, v)) return false; }
    else choiceConfirm(co, "bank:" + q.acc.id, v);
  }
  return true;
}

// the question, inline where the button is: the suggestion preselected, then Post
export function PostAsk({ where, co, okText }) {
  const q = Ask.now;
  const [v, setV] = useState(null);
  if (!q || q.where !== where || !co) return null;
  const val = v !== null && q.options.includes(v) ? v : q.pre || q.options[0] || "";
  const label = q.kind === "company" ? "Which Tally company does " + co.name + " post to?" : "Which Tally ledger is this bank account" + (q.acc && q.acc.bank ? " (" + q.acc.bank + (q.acc.last4 ? " ··" + q.acc.last4 : "") + ")" : "") + "?";
  const go = () => { if (!val) return; const g = q.go; setV(null); Ask.now = null; if (answer(q, co, val) === false) { redraw(); return; } g && g(); };
  return <div className="bk-found post-ask" data-post-ask={q.kind} role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "6px 0" }}>
    <b>{label}</b>{" "}
    {q.options.length ? <select data-post-ask-pick="" style={{ width: "auto", maxWidth: 360 }} aria-label={label} value={val} onChange={(e) => setV(e.target.value)}>{q.options.map((n) => <option key={n} value={n}>{n}</option>)}</select>
      : <span className="note" data-post-ask-none="">{q.kind === "company" ? "No Tally company is known for this client yet: link it on the Tally page." : "No bank ledger is in the ledger list yet: bring in the ledger list on Books › From Tally."}</span>}{" "}
    {q.options.length > 0 && <button type="button" className="btn small primary" data-post-ask-go="" onClick={go}>{okText || "Post"}</button>}{" "}
    <button type="button" className="linkbtn" data-post-ask-cancel="" onClick={() => { setV(null); askClose(); }}>Cancel</button>
  </div>;
}

// ---------------------------------------------------------------- the bank lines a press sends
// the lines Post to Tally (and Create Tally file) send now: Ready, and not held by a safety check that a person must answer
// (a possible repeat not yet answered, an entry to choose, a batch waiting for a check with Tally, a ledger that is not in
// the client's Tally ledger list). The press is handed every Ready line, so the ones that cannot go are said after it
export function bankSendable(rows) {
  const listed = typeof hasLedgerList === "function" && hasLedgerList();
  return (rows || []).filter((r) => r && r.state === "ready" && !(typeof bankRepOpen === "function" && bankRepOpen(r)) && !(r.notTally && !r.userSet) && !(r.postReview && !r.release)
    && !(listed && (!r.ledger || !exactLedger(r.ledger))));
}
