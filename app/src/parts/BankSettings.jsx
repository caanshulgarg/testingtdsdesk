// A client's bank settings (the Tally ledger list, each bank account's ledger, the ledgers for standard entries,
// automation, clean up) and its written rules (with the rules FinCom can make from past choices). Shown over the bank
// screen, and in Client setup (Bank accounts, Rules). Was bankSettingsHtml (src/js/23), viewRulesPanel and
// viewSuggestions (src/js/22); the ledger lists are parts/LedgerSelect.jsx. Buttons go through bankAct; choices through
// bankSetAccLedger, bankStdLedger, bankOptSet, ruleAct, bankSettingsShow (src/js/23). The ticks on suggested rules are
// read from their boxes (data-sug) by ruleMakeSug, as before.

import "../../../src/js/99-screen-parts.js";
import LedgerSelect from "./LedgerSelect.jsx";
import Confirm, { BankLedger, KeptLine } from "./Confirm.jsx";
import Loading from "./Loading.jsx";
import Button from "./Button.jsx";
import { useRef, useState, useEffect } from "react";
import { useDismiss } from "./dismiss.js";
import { newLook } from "../newlook/flag.js";
import { listLayouts, removeLayout, storedWhere, canWrite as mayKeep } from "../lib/bankLayout.js";
import { isSuspense, crossSuspense, crossClean, mlStats, mlClient, mlWant, mlFillAll, mlUnfillAll, mlPct } from "../lib/bankCard.js";
import "./bank/layoutAsk.css";

const Btn = ({ act, className = "btn small", children, disabled }) => <button className={className} disabled={disabled} onClick={() => bankAct(act)}>{children}</button>;

// over the bank page, the panel is a section of its own (its Save at the foot); in Client setup the page's section holds it
const BANK_SET_ID = "bank:settings";
// closing never asks (the owner, 22-Oct-2026): what is not saved stays as a draft, said when it is opened again (KeptLine)
const closeSettings = () => bankSettingsShow(false);
function Panel({ inline }) {
  const b = B(), co = CO(), std = Object.keys(BANK_LEDGER_DEFAULTS), pendingNew = b.newLed.filter((l) => !l.sent).length, nh = Object.keys(b.hist.rows).length;
  const body = <PanelBody b={b} co={co} std={std} pendingNew={pendingNew} nh={nh} />;
  return <div className="bk-panel" role="dialog" aria-modal="true" aria-labelledby="bkSetT"><div className="bk-panel-head"><h2 id="bkSetT">{"Bank settings — " + co.name}</h2><button className="icon" aria-label="Close" onClick={closeSettings}>✕</button></div>
    {inline ? body : <Confirm id={BANK_SET_ID} label="Bank settings" stores={["client"]}><KeptLine id={BANK_SET_ID} />{body}</Confirm>}
  </div>;
}
function PanelBody({ b, co, std, pendingNew, nh }) {
  return <>
    <section><h3>Tally ledger list</h3>{bridgeLive(co) ? <><p className="note">{"Live from Tally (" + Bridge.openFor(co).name + "): " + b.ledgers.list.length + " ledgers, updated " + (b.ledgers.importedAt ? fmtDateTime(b.ledgers.importedAt) : "—") + "."}</p><Btn act="bankSync">Update from Tally</Btn></>
      : <>{hasLedgerList() ? <p className="note">{b.ledgers.list.length + " ledgers, imported " + fmtDate(b.ledgers.importedAt.slice(0, 10)) + " from " + (b.ledgers.file || "Tally") + "." + (Date.now() - new Date(b.ledgers.importedAt) > 30 * 864e5 ? " Over 30 days old: update it." : "")}</p>
        : <p className="note">Not imported yet. In Tally: Display More Reports → List of Accounts → Export (Excel or XML).</p>}
        {hasLedgerList() ? <Btn act="ledPick">Update ledger list</Btn> : <><button className="btn small" data-go-from-tally="" onClick={() => goClient("books:import")}>Bring in from Tally</button>{" "}<Btn act="ledPick" className="linkbtn">Import ledger list from Excel</Btn></>}
        {pendingNew > 0 && <p className="note">{plural(pendingNew, "new ledger") + " will be created in Tally with the next Tally file."}</p>}</>}</section>
    <section><h3>Bank accounts</h3>{(co.bankAccounts || []).length ? <div className="bk-accs">{co.bankAccounts.map((a) =>
      <div key={a.id} className="bk-acc"><span className="note">{a.bank + (a.last4 ? " ··" + a.last4 : "") + (a.ifsc ? " · " + a.ifsc : "")}</span> <AccNo co={co} a={a} /><BankLedger co={co} acc={a} compact /></div>)}</div>
      : <p className="note">Bank accounts are added when you upload their statements.</p>}
      <p className="note">Each account’s ledger is confirmed on its own (Confirm beside it), and kept for every computer.</p></section>
    <section><h3>Ledgers for standard entries</h3><p className="note">Found automatically in the ledger list; change them if this client uses different ledgers.</p><div className="bk-form">{std.map((k) =>
      <label key={k}><span>{BANK_LEDGER_LABELS[k]}</span><LedgerSelect aria-label={BANK_LEDGER_LABELS[k]} selected={stdLedger(co, k)} onPick={(v) => bankStdLedger(k, v)} /></label>)}</div></section>
    <section><h3>Automation</h3>
      <label className="chk"><input type="checkbox" checked={co.bankAuto !== false} onChange={(ev) => bankOptSet("bankAuto", ev.target.checked)} /> Mark sure matches as Ready (saved rules, exact bill matches, standard entries)</label>
      <label className="chk"><input type="checkbox" checked={!!co.bankOptional} onChange={(ev) => bankOptSet("bankOptional", ev.target.checked)} /> Post bank entries into Tally as Optional vouchers (they then have to be made regular in Tally)</label>
      <label className="chk"><input type="checkbox" checked={co.bankAutoApply !== false} onChange={(ev) => bankOptSet("bankAutoApply", ev.target.checked)} /> When I choose a ledger for an entry, use it for every entry of the same party and remember it</label>
      <Learned b={b} co={co} /></section>
    <LayoutsLearned />
    <section><h3>Clean up</h3><p className="note">{b.rules.length + " saved rules · " + nh + " remembered decisions · " + b.stmts.length + " statements"}</p><div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      <Btn act="bankClearRules" disabled={!b.rules.length}>Forget saved rules</Btn><Btn act="bankClearHist" disabled={!nh}>Forget remembered decisions</Btn><Btn act="bankDelAll" className="btn small danger" disabled={!b.stmts.length}>Delete all statements</Btn></div></section>
  </>;
}

// the ML plan's phase 1 (lib/mlShow.js): how the client's learned suggestions stand, and the owner's switch to fill in the
// lines FinCom is 98% sure of (off unless the owner turns it on; each still checked by a person, never posted by itself);
// beside it the owner's own switch for GST fixes FinCom is 98% sure of (co.gstAutofix, off unless turned on; Undo there)
function Learned({ b, co }) {
  mlWant(b.cid);
  const c = mlClient(b.cid), m = c && c.m, st = mlStats(b), owner = !!(S.account && S.account.me && S.account.me.role === "owner");
  const set = (on) => { bankOptSet("mlAutofill", on); if (on) mlFillAll(B()); else mlUnfillAll(B()); render(); };
  return <div data-ml-settings="">
    <label className="chk"><input type="checkbox" data-ml-autofill="" disabled={!owner} checked={!!co.mlAutofill} onChange={(ev) => set(ev.target.checked)} /> Fill in lines FinCom has learned it is 98% sure of (shown amber, “Filled by FinCom, check”; never posted by itself){!owner && " — only the firm’s owner can change this"}</label>
    {/* the GST bulk fix's own switch (co.gstAutofix, off by default): GST › What to fix › Tax type, BulkFix.jsx */}
    <label className="chk"><input type="checkbox" data-gst-autofix="" disabled={!owner} checked={!!co.gstAutofix} onChange={(ev) => bankOptSet("gstAutofix", ev.target.checked)} /> Let FinCom fix GST mistakes it is 98% sure of — you can undo{!owner && " — only the firm’s owner can change this"}</label>
    <p className="note" data-ml-stats={JSON.stringify(st)}>{(!m ? "Learned suggestions: none for this client yet (they come from the nightly learning once it has enough of your choices)."
      : "Learned suggestions: right first time " + mlPct(m.all_top1) + " on past lines" + (m.threshold98 != null ? ", " + mlPct(m.coverage98) + " of lines 98% sure" : "") + ". On these lines: " + st.shown + " shown, " + st.filled + " filled in, "
        + st.bar + " held back (below the bar), " + st.rule + " had a rule or history first, " + st.none + " with no suggestion yet.")
      + (st.shared ? " " + st.shared + " line" + (st.shared === 1 ? "" : "s") + " show a common pattern (learned across many businesses, never filled in)." : "")}</p></div>;
}

// the bank statement layouts the firm showed FinCom ("Show FinCom the columns", parts/bank/LayoutAsk.jsx): kept for every
// client of the firm; one removed is asked again the next time a statement of that layout does not add up
function LayoutsLearned() {
  const [, redraw] = useState(0), list = listLayouts();
  const label = (L) => (L.bank || "A bank") + (L.head && L.head.length ? " · “" + L.head.map((h) => h.s).slice(0, 6).join(" · ") + "”" : "");
  const day = (s) => (s ? (typeof fmtDate === "function" ? fmtDate(String(s).slice(0, 10)) : String(s).slice(0, 10)) : "");
  return <section data-bl-layouts=""><h3>Statement layouts FinCom learned</h3>
    {list.length ? <ul className="bl-layouts">{list.map((L) => <li key={L.id} data-bl-layout={L.id}><span>{label(L)}</span>
      <span className="note">{"learned " + day(L.at)}</span>
      {mayKeep() && <button type="button" className="linkbtn" data-bl-remove={L.id} onClick={() => { removeLayout(L.id); toast("Layout removed. FinCom will ask for the columns again the next time it meets it."); redraw((n) => n + 1); render(); }}>Remove</button>}</li>)}</ul>
      : <p className="note">None yet. When FinCom cannot make a PDF statement’s balances add up, it asks you once to show it the columns, and remembers the layout here.</p>}
    <p className="note">{storedWhere() === "firm" ? "Kept for every client of the firm, on every computer." : "Kept in this browser only."}</p></section>;
}

// (review 4) the account number FinCom keeps for the account (its statements are checked against it), with a plain way to
// correct or clear it; its last 4 digits stay as they are
function AccNo({ co, a }) {
  const [ed, setEd] = useState(null), full = typeof bankFullNo === "function" ? bankFullNo(a.acct) : "";
  const save = (v) => { const d = String(v || "").replace(/\D/g, ""); if (d && (d.length < 6 || (a.last4 && !d.endsWith(a.last4)))) { toast("That number does not end in ··" + (a.last4 || "") + " or is too short. Nothing changed."); return; }
    a.acct = d; Store.saveCompany(co); setEd(null); toast(d ? "Account number kept (ending " + d.slice(-4) + ")." : "Account number cleared."); render(); };
  if (ed !== null) return <span className="row" data-accno-edit={a.id} style={{ gap: 6, display: "inline-flex" }}><input aria-label="Account number" value={ed} onChange={(e) => setEd(e.target.value)} style={{ width: 160 }} />
    <button className="btn small" data-accno-save="" onClick={() => save(ed)}>Save</button><button className="linkbtn" onClick={() => setEd(null)}>Cancel</button></span>;
  return <span className="note" data-accno={a.id}>{full ? "A/c " + full + " " : "No account number kept "}
    <button className="linkbtn" data-accno-change="" onClick={() => setEd(full)}>{full ? "Correct" : "Add"}</button>
    {full && <>{" · "}<button className="linkbtn" data-accno-clear="" onClick={() => save("")}>Clear</button></>}</span>;
}
// over the bank screen (a click outside closes it), or inline in Client setup
export function BankSettings({ inline }) {
  if (inline) return <div className="setup-inline"><div className="bk-overlay"><Panel inline /></div></div>;
  return <OverPanel />;
}

// over the bank screen: ✕, a click outside, Esc and Back close it at once (app/src/parts/dismiss.js); what is not saved
// stays as a draft
function OverPanel() {
  const ref = useRef(null);
  useDismiss(true, ref, () => closeSettings(), { back: "always" });
  // the new look, by keyboard (third review): the focus goes into the panel when it opens (its heading, else its first field), and back
  // to where it was (the More menu) when it closes
  useEffect(() => {
    if (!newLook()) return undefined;
    const was = document.activeElement, el = ref.current;
    const to = el && (el.querySelector("h2, h3") || el.querySelector("input, select, textarea, button"));
    if (to) { if (/^H\d$/.test(to.tagName) && !to.hasAttribute("tabindex")) to.setAttribute("tabindex", "-1"); try { to.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    // (an item of a menu that has closed since: the menu's own button)
    return () => { const menu = was && was.closest && was.closest(".bk-menu"), back = menu ? menu.querySelector(":scope > summary") : was && was.isConnected && was !== document.body ? was : document.querySelector("#app .bk-head .bk-menu > summary");
      if (back) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } };
  }, []);
  return <div className="bk-overlay"><div ref={ref} style={{ display: "contents" }}><Panel /></div></div>;
}

function Suggestions() {
  const list = S.ruleSuggest;
  if (!list) return <div className="row" style={{ marginTop: 10 }}><Btn act="ruleFind">Look for rules in what we have done before</Btn></div>;
  if (!list.length) return <p className="note" style={{ marginTop: 10 }}>Nothing worth a rule yet — the same wording has to be booked to the same ledger at least three times. <Btn act="ruleFindClose" className="linkbtn">Hide</Btn></p>;
  // Tick all: the rows a column filter shows only (ruleMakeSug in src/js/23 also leaves out the hidden ones)
  const all = (ev) => document.querySelectorAll("[data-sug]").forEach((x) => { const tr = x.closest("tr"); if (!(tr && tr.style.display === "none")) x.checked = ev.target.checked; });
  return <div className="bdiag" style={{ marginTop: 12 }}><b>{list.length + " rule" + (list.length === 1 ? "" : "s") + " we can make from what you have already done"}</b>
    <div className="tblwrap" style={{ marginTop: 6 }}><table className="data" data-statement=""><thead><tr><th className="ck"><input type="checkbox" aria-label="Tick all" defaultChecked onClick={all} /></th><th>When the line says</th><th>Money</th><th>Use this ledger</th><th className="n">Done before</th></tr></thead><tbody>
      {list.map((s, i) => <tr key={i}><td className="ck"><input type="checkbox" data-sug={i} aria-label={"Make: " + s.text} defaultChecked={!s.off} /></td><td><b>{s.text}</b><div className="nr">{String(s.sample).slice(0, 60)}</div></td>
        <td>{s.dir === "out" ? "going out" : s.dir === "in" ? "coming in" : "either"}</td><td>{s.ledger}</td><td className="n">{s.n + " times"}{s.agree < 100 && <div className="nr">{s.agree + "% the same"}</div>}</td></tr>)}</tbody></table></div>
    <div className="row" style={{ marginTop: 8 }}><Btn act="ruleMakeSug" className="btn small primary">Make the ticked rules</Btn><Btn act="ruleFindClose">Not now</Btn></div></div>;
}

function RuleRow({ r, scope, co }) {
  const p = rulePreview(r), led = ruleLedger(r, co), bad = r.then.action !== "ignore" && led && !exactLedger(led), n = (r.then.splits || []).length;
  return <tr className={r.off ? "off" : undefined} data-key={r.id}><td className="ord">{scope === "client" && <><button className="icon" title="Move up" onClick={() => ruleAct("up", r.id)}>↑</button><button className="icon" title="Move down" onClick={() => ruleAct("down", r.id)}>↓</button></>}</td>
    <td><b>{ruleLabel(r)}</b>{r.off && <> <span className="tag no">off</span></>}<div className="nr">{ruleWhenText(r)}</div></td>
    <td>{r.then.action === "ignore" ? <span className="tag">set aside</span> : <>{bad ? <span className="tag bad">{led + " not in Tally"}</span> : (led || "—")}{n > 0 && <div className="nr">{"split into " + (n + 1) + " lines"}</div>}{!r.then.ready && <div className="nr">shown for checking, not auto-ready</div>}</>}</td>
    <td className="n">{p.n ? <b>{p.n}</b> : "0"}<div className="nr">now showing</div></td>
    <td className="n">{(r.stats && r.stats.used) || 0}{r.stats && r.stats.over ? <div className="nr bad">{r.stats.over + " changed by hand"}</div> : null}</td>
    <td style={{ whiteSpace: "nowrap" }}><Button className="btn small" onClick={() => ruleAct("edit", r.id)}>Change</Button>{" "}<button className="linkbtn" onClick={() => ruleAct("toggle", r.id)}>{r.off ? "Use" : "Pause"}</button>{" "}
      {scope === "client" && <><button className="linkbtn" onClick={() => ruleAct("copy", r.id)}>Copy to…</button>{" "}</>}<button className="linkbtn" onClick={() => ruleAct("del", r.id)}>Delete</button></td></tr>;
}

// next-fix-cloudcopy (the owner, 18-Dec-2026: "why we are showing 270 in rules"): the Rules tab counted the rules FinCom
// learned from the choices made on lines (b.rules: a party's words -> a ledger, saved with each choice, used after the
// written rules to fill new statements) with the written ones, while this panel listed only the written ones ("No rules
// for … yet" under "Rules 270"). The learned rules are listed here too, each with Forget, and the tab counts exactly
// what this panel lists (rulesCount)
export const learnedRules = (b) => ((b && b.rules) || []).filter(Boolean);
export function rulesCount(b) { return ((b && b.wrules) || []).length + (typeof firmRules === "function" ? firmRules().length : 0) + learnedRules(b).length; }
function forgetLearned(r) {
  const b = B(); if (!b) return;
  b.rules = (b.rules || []).filter((x) => x !== r);
  saveBank({ rules: true }); toast("Forgotten: " + (r.label || r.key) + " → " + (r.ledger || "") + ". New lines from it are no longer filled by this."); render();
}
// the ML plan's phase 0 (backtest of 18-Dec-2026: 240 of one client's 270 learned rules, 1,189 of 1,552 across eight, sent
// lines to Suspense): FinCom no longer learns Suspense (lib/learnLoop.js); the ones learned before are marked, never make a
// line ready by themselves, and go all at once here (asked first)
async function forgetSuspense() {
  const b = B(); if (!b) return;
  const list = (b.rules || []).filter((x) => x && isSuspense(x.ledger));
  if (!list.length) { toast("There are no Suspense rules."); return; }
  const ans = await askConfirm({ title: "Delete all " + list.length + " Suspense rules?", danger: true, ok: "Delete Suspense rules",
    body: "These rules send a party's lines to Suspense. Lines already filled keep their ledgers; new lines of these parties will be suggested afresh. Your other learned rules stay." });
  if (!ans) return;
  const gone = new Set(list);
  b.rules = (b.rules || []).filter((x) => !gone.has(x));
  saveBank({ rules: true }); toast(list.length + " Suspense rule" + (list.length === 1 ? "" : "s") + " deleted."); render();
}
// the firm's shared book (what the firm's clients book a payee to, used only for this client's own ledgers): the Suspense
// it learned before the ML plan's phase 0 taken out, once, by the owner, asked first
async function cleanCross() {
  const n = crossSuspense(); if (!n) return;
  const ans = await askConfirm({ title: "Take Suspense out of the firm's shared patterns?", danger: true, ok: "Take it out",
    body: n + " payee pattern" + (n === 1 ? "" : "s") + " shared across your clients point" + (n === 1 ? "s" : "") + " to a Suspense ledger. Suspense is parking, not an answer: this removes it from them, for every client. It is done once for the firm." });
  if (!ans) return;
  const done = crossClean(); toast("Suspense taken out of " + done + " shared pattern" + (done === 1 ? "" : "s") + "."); render();
}
function CrossClean() {
  const owner = !!(S.account && S.account.me && S.account.me.role === "owner"), n = owner && !(S.firm && S.firm.crossBookCleanAt) ? crossSuspense() : 0;
  if (!n) return null;
  return <p className="note" data-cross-clean={n} style={{ marginTop: 8 }}>{"The firm's shared payee patterns hold " + n + " that point to Suspense. "}<button type="button" className="linkbtn" onClick={cleanCross}>Take Suspense out</button></p>;
}
const dirWords = (d) => (d === "out" ? "going out" : d === "in" ? "coming in" : "either way");
function LearnedRules({ b }) {
  const list = learnedRules(b), [q, setQ] = useState("");
  if (!list.length) return null;
  const nSusp = list.filter((r) => isSuspense(r.ledger)).length;
  const t = q.trim().toLowerCase(), shown = t ? list.filter((r) => (String(r.label || "") + " " + String(r.key || "") + " " + String(r.ledger || "")).toLowerCase().includes(t)) : list;
  return <details className="bk-learned" data-bank-learned={list.length} style={{ marginTop: 12 }}>
    <summary><b>{"Learned from your choices (" + list.length + ")"}</b>{" — each time a line is booked to a ledger, FinCom remembers the party for the next statement (never for a Suspense ledger: that is parking, not an answer). A rule above wins over these; these come before FinCom’s other guesses."}</summary>
    <div className="row" style={{ gap: 8, margin: "8px 0", flexWrap: "wrap", alignItems: "center" }}>
      <input type="search" className="input" placeholder="Find a party or ledger" aria-label="Find a learned rule" value={q} onChange={(ev) => setQ(ev.target.value)} style={{ maxWidth: 280 }} />
      <Btn act="bankClearRules">Forget all learned</Btn>
      {nSusp > 0 && <button type="button" className="btn small danger" data-learned-del-susp={nSusp} onClick={forgetSuspense}>{"Delete all Suspense rules (" + nSusp + ")"}</button>}</div>
    <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th>When the party is</th><th>Money</th><th>Use this ledger</th><th>Learned</th><th></th></tr></thead><tbody>
      {shown.slice(0, 500).map((r, i) => <tr key={(r.key || "") + "|" + (r.dir || "") + "|" + i} data-learned={r.key}><td><b>{r.label || r.key}</b>{r.label && r.key && r.label !== r.key && <div className="nr">{r.key}</div>}</td>
        <td>{dirWords(r.dir)}</td><td>{r.ledger || "—"}{r.emp && <div className="nr">{"employee: " + r.emp}</div>}{isSuspense(r.ledger) && <div className="nr" data-learned-susp="">Suspense: offered only, never fills a line by itself</div>}</td><td className="nr">{r.at ? fmtDate(String(r.at).slice(0, 10)) : ""}</td>
        <td><button type="button" className="linkbtn" data-learned-forget={r.key} onClick={() => forgetLearned(r)}>Forget</button></td></tr>)}
      {shown.length > 500 && <tr><td colSpan={5} className="nr">{"and " + (shown.length - 500) + " more: find one above"}</td></tr>}
    </tbody></table></div></details>;
}
// the client's rules, then the firm-wide ones, read from the top down; then the ones learned from choices
export function RulesPanel() {
  const b = B(), co = CO(b.cid), mine = clientRules(), firm = firmRules(), learned = learnedRules(b).length;
  return <section className="pane" data-rules-count={rulesCount(b)}><div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><h2 style={{ margin: 0 }}>Rules</h2>
    <div><Btn act="ruleNew" className="btn small primary">New rule</Btn><Btn act="ruleRunNow">Apply to this statement</Btn>{mine.length > 0 && <Btn act="ruleCopyAll">Copy to other clients</Btn>}</div></div>
    <p className="note" style={{ margin: "6px 0 10px" }}>Rules are read from the top down; the first one that fits wins. Your own choices are never overwritten by a rule.</p>
    <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th></th><th>Rule</th><th>Does</th><th className="n">Matches</th><th className="n">Used</th><th></th></tr></thead><tbody>
      {mine.length ? mine.map((r) => <RuleRow key={r.id} r={r} scope="client" co={co} />) : <tr><td colSpan={6} className="nr">{"No written rules for " + co.name + " yet. Make one from any line, or press New rule." + (learned ? " FinCom has also learned " + learned + " from your choices: below." : "")}</td></tr>}
      {firm.length > 0 && <><tr><td colSpan={6} style={{ background: "var(--paper)" }}><b>Firm-wide rules</b> — used for every client, after this client’s own rules</td></tr>{firm.map((r) => <RuleRow key={r.id} r={r} scope="firm" co={co} />)}</>}
    </tbody></table></div>
    {!firm.length && <p className="note" style={{ marginTop: 8 }}>Tip: bank charges, interest, salaries and the like are the same for every client. Make those firm-wide once.</p>}
    <LearnedRules b={b} />
    <CrossClean />
    <Suggestions />
  </section>;
}

// Client setup, Bank accounts or Rules: the client's bank details are opened first
export function BankSetup({ which }) {
  const co = CO();
  if (!S.bank || S.bank.cid !== co.id || S.bank.loading) {
    if (!S.bank || S.bank.cid !== co.id) loadBank(co.id).then(() => render());
    return <Loading what="this client’s bank details" lines={3} />;
  }
  return which === "rules" ? <RulesPanel /> : <BankSettings inline />;
}
