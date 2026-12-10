// Payroll (next-payroll, docs/PAYROLL.md): a client's salary for a month, from any salary sheet or typed in, posted the way
// the company books salary. A lazy chunk of its own (Books.jsx, books:payroll).
//   1. How does this company book salary? Journal or Tally Payroll (the owner's choice; unset: FinCom's reading of the
//      books, to confirm)
//   2. The sheet: a layout seen before is read by its saved rule (no AI; a column added is named, Map again changes it);
//      a new or changed one is studied once by FinCom's AI (the header and at most 3 masked rows), the owner confirms the
//      mapping, it is saved for the client and the firm (every client reads that layout by it; the pay heads stay each
//      client's). A workbook of several sheets: which one is asked (SheetImport.pickSheet)
//   3. Or typed in, employee by employee, with running totals and each row checked
//   4. The preview: the payroll journal (Daily Check's own builder; approved on Daily Check › Entries), or the Tally
//      Payroll voucher (bridge 2.5.18, FinComPayrollImport): Approve here posts it (lib/payrollPost.js: the second check,
//      the claim on the night's entry, one voucher a posting, Tally's answer as the proof); the owner may still choose "Post
//      as a journal this month"
//   5. Make the journal now (the owner, 23-Nov-2026): a month kept is made at once by the night's own builder, in the cloud
//      (assistant-night payroll_now: the books as the night reads them); made once (one made already, by the night or here,
//      is said and opened); the running month too, with a plain note; it goes to Tally only when approved. (review 3) The
//      running month's salary kept or replaced while its entry is still ready or held: the entry is made again by itself
//      (no button to press), and said
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Check, AlertTriangle, Sparkles, ScrollText, Upload, PencilLine } from "lucide-react";
import * as PS from "../../lib/payrollSheet.js";
import * as TP from "../../lib/tallyPayroll.js";
import * as TPost from "../../lib/payrollPost.js";
import PostedSay from "./PostedSay.jsx";
import Steps from "./Steps.jsx";
import { payrollOne, payrollLedgers, payrollSettings, ROLES } from "../../../../server/_shared/dailyjournals.js";
import { groupsOf } from "../../../../server/_shared/nightchecks.js";
import { twinFix } from "../../lib/payrollTwins.js";
import { voucherId } from "../../../../server/_shared/dailytrust.js";
import { inputOf, payrollNowCall, UPDATED } from "../daily/again.js";
import "./payroll.css";
/* global S, CO, Store, saveBooks, openBooks, toast, Payroll, whoAmI, Cloud, navHome, BookSync, SheetImport, SheetFmt, registersLoad, askConfirm, esc */

const rs = PS.inr;
const say = (m) => { try { toast(m); } catch (e) { /* no toast here */ } };
const owner = () => { try { const r = S.account && S.account.me && S.account.me.role; return r === "owner" || !r; } catch (e) { return false; } };
const canWrite = () => { try { const r = S.account && S.account.me && S.account.me.role; return r === "owner" || r === "staff" || !r; } catch (e) { return false; } };
const cloudOn = () => { try { return typeof Cloud === "object" && Cloud.on(); } catch (e) { return false; } };
const who = () => { try { return typeof whoAmI === "function" ? whoAmI() : ""; } catch (e) { return ""; } };
const saveCo = (co) => { try { Store.saveCompany(co); } catch (e) { /* kept on this page */ } };
// India's month now (the running month); curYm is the month before it, the sheet's month at first
const nowYm = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7).replace("-", "");
const curYm = () => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCMonth(d.getUTCMonth() - 1); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const books = () => (typeof S === "object" && S.books) || {};
// (the owner, 09-Dec-2026) what a column of a salary sheet means is learnt once for the firm: a layout saved here is kept for
// the client and for the firm (S.firm.payrollFormats, the firm's record in FinCom's cloud); the client's own first. The pay
// heads in Tally and the ledgers stay the client's (co.payHeadPlan, co.payrollPayable…): never in a layout
const firmRules = () => (typeof S === "object" && S.firm && S.firm.payrollFormats) || [];
const saveFirm = () => { try { Store.saveFirm(); } catch (e) { /* kept on this page */ } };
const liveRules = (co) => (co.payrollFormats || []).filter((r) => !r.deleted).concat(firmRules().filter((r) => !r.deleted && !(co.payrollFormats || []).some((c) => !c.deleted && c.fp === r.fp)));
// a layout put aside (Map again, Delete): the client's and the firm's copies of it (the same key)
// (review) exact: only the copies of that very layout (its fp), never one that merely shares an id
function putAside(co, rule, why, exact) {
  const at = new Date().toISOString(), mark = (r) => { if (r && !r.deleted && (exact ? r.fp === rule.fp : r.id === rule.id || r.fp === rule.fp)) r.deleted = { at, by: who(), why }; };
  (co.payrollFormats || []).forEach(mark); firmRules().forEach(mark); saveCo(co); saveFirm();
}
const savedDay = (at) => (at ? String(at).slice(8, 10) + "-" + String(at).slice(5, 7) + "-" + String(at).slice(0, 4) : "");
const payData = () => { try { return typeof Payroll === "object" ? Payroll.data() : {}; } catch (e) { return {}; } };
// FinCom's AI for a new layout: the firm's assistant (registers.js SheetAI.map, "sheet_map"), loaded when first needed
const ai = async (req) => {
  if (typeof window.loadRegisters === "function") await window.loadRegisters();
  if (!(window.SheetAI && window.SheetAI.map)) throw new Error("FinCom's AI help is not available here: map the columns yourself.");
  return window.SheetAI.map(req);
};
function More({ label, children, open: o0 = false, id }) {
  const [o, setO] = useState(o0);
  return <div className={"pr-more" + (o ? " open" : "")} data-more={id || ""}>
    <button type="button" className="pr-more-btn" aria-expanded={o} onClick={() => setO(!o)}><ChevronRight width={14} height={14} aria-hidden="true" />{label}</button>
    {o && <div className="pr-more-in">{children}</div>}
  </div>;
}
const Ok = ({ ok, children }) => <span className={"pr-chip " + (ok ? "ok" : "bad")}>{ok ? <Check width={13} height={13} aria-hidden="true" /> : <AlertTriangle width={13} height={13} aria-hidden="true" />}{children}</span>;

// ---------------------------------------------------------------- 1. the method
function Method({ co, onChange }) {
  const set = PS.methodOf(co), det = useMemo(() => PS.detectMethod(books()), [co.id]), [, kick] = useState(0);
  const pick = (value, from) => { if (!owner()) return; co.payrollMethod = { value, by: who(), at: new Date().toISOString(), from }; saveCo(co); kick((x) => x + 1); onChange && onChange(); };
  return <div className="pr-method" data-method={set || "unset"}>
    <div className="pr-q">How does this company book salary?</div>
    <div className="pr-seg" role="radiogroup" aria-label="How this company books salary">
      {["journal", "tally"].map((v) => <button key={v} type="button" role="radio" aria-checked={set === v} disabled={!owner()} className={"pr-segb" + (set === v ? " on" : "")} onClick={() => pick(v, "set")} data-pick={v}>{PS.METHOD_WORDS[v]}</button>)}
    </div>
    {!set && det.value && <p className="pr-line" data-detected={det.value}>FinCom reads <b>{PS.METHOD_WORDS[det.value]}</b> from the books: {det.why}.
      {owner() && <> <button type="button" className="linkbtn" onClick={() => pick(det.value, "detected")} data-confirm="">That’s right</button></>}</p>}
    {!set && !det.value && <p className="pr-line note">Not set. {det.why}.</p>}
    {set && <More label={set === "journal" ? "Dr Salary; Cr TDS, PT, PF, ESI and Salary payable" : "Payroll vouchers with employees and pay heads"} id="method">
      <p className="note">{set === "journal" ? "One journal a month, made from the sheet by Daily Check and posted when you Approve it on Daily Check › Entries."
        : "One Tally payroll voucher a month (100 employees a voucher at most), each employee with their pay heads, the net to salary payable."}
        {co.payrollMethod.by ? " Set by " + co.payrollMethod.by + (co.payrollMethod.from === "detected" ? " (as FinCom read the books)" : "") + "." : ""}</p>
      {!owner() && <p className="note">Only the owner changes this.</p>}
    </More>}
  </div>;
}
// the step's number beside a card's title (next-fix-payroll-flow: one path, 1 Upload sheet, 2 Check, 3 Settings, 4 Post)
const Num = ({ n }) => <span className="pr-num" aria-hidden="true">{n}</span>;
// ---------------------------------------------------------------- 3. the settings for posting, with their own Save
// (the owner, 09-Dec-2026: "no save button.. every step should have clear submit button") every pick is kept on the
// client as it is made (as before); Save settings confirms them for posting: the settings as saved are remembered
// (co.payrollSettings: who, when, and what they were), and a change after it asks for Save again
export function settingsSig(co) {
  const s = [PS.methodOf(co) || "", co.payrollPayable || "", co.payrollVchType || "", co.payHeadPlan || {}, co.payrollDedLedgers || {}];
  // (next-fix-payroll-tds) the journal's ledgers picked here: only when there are any (settings saved before stay saved)
  if (co.payrollLedgers && Object.keys(co.payrollLedgers).length) s.push(co.payrollLedgers);
  return JSON.stringify(s);
}
// once: the month is posted as a journal this month ("Post as a journal this month"): the journal's needs, not Tally Payroll's
export function settingsNeed(co, rows, ledgers, once) {
  const m = PS.methodOf(co), need = [];
  if (!m) return ["Choose Journal or Tally Payroll"];
  if (!rows || !rows.length) return need;
  if (m === "journal" || once) {
    const dl = co.payrollDedLedgers || {}, ded = Array.from(new Set(rows.flatMap((r) => Object.keys(r.ded || {}).filter((h) => Number((r.ded || {})[h])))));
    ded.filter((h) => !dl[h]).forEach((h) => need.push("Pick the ledger for " + h));
    // (next-fix-payroll-tds) the journal's own ledgers (TDS on salary, PF payable...) FinCom cannot be sure of: picked here
    const jn = journalNeeds(co, rows, ledgers);
    if (jn.error) need.push("FinCom couldn’t check the ledgers: " + jn.error);
    jn.needs.filter((n) => !n.ledger).forEach((n) => need.push("Pick the " + n.what + " ledger"));
    if (jn.clash) need.push(jn.clash);
  } else {
    const pd = payData(), { missing } = TP.payHeadPlan(rows, pd.heads || {}, co.payHeadPlan || {});
    if (Object.keys(pd.heads || {}).length) missing.forEach((k) => need.push("Pick the Tally pay head for " + TP.keyWords(k)));
    if (!TPost.payableOf(co, ledgers || []) && (ledgers || []).length) need.push("Pick the salary payable ledger");
  }
  return need;
}
export const settingsSaved = (co) => !!(co.payrollSettings && co.payrollSettings.sig === settingsSig(co));
function Settings({ co, rows, ledgers, now, once, onChange, children }) {
  const [said, setSaid] = useState(""), need0 = settingsNeed(co, rows, ledgers, once), saved = settingsSaved(co);
  // (review 6) a member who may not change the settings is told so, not shown a dead button
  const need = canWrite() ? need0 : ["Only the owner or staff can save these settings"].concat(need0);
  const save = () => {
    if (need.length || !canWrite()) return;
    co.payrollSettings = { sig: settingsSig(co), by: who(), at: new Date().toISOString() }; saveCo(co);
    setSaid("Saved"); say("Settings saved for posting."); onChange && onChange();
  };
  return <section className="pr-card" data-step="settings" data-settings-state={saved ? "saved" : need.length ? "need" : "unsaved"}>
    <div className="pr-title"><Num n={3} />Settings for posting</div>
    <Method co={co} onChange={() => { setSaid(""); onChange && onChange(); }} />
    {children}
    <div className="pr-acts"><button type="button" className={"btn small" + (now === 3 ? " primary" : "")} disabled={need.length > 0 || !canWrite()} onClick={save} data-save-settings="">Save settings</button>
      {need.length > 0 ? <span className="note" data-settings-need="">{need[0]}{need.length > 1 ? " (and " + (need.length - 1) + " more)" : ""}.</span>
        : saved ? <span className="pr-chip ok" data-settings-saved=""><Check width={13} height={13} aria-hidden="true" />{said || "Saved"}{!said && co.payrollSettings.at ? " on " + String(co.payrollSettings.at).slice(8, 10) + "-" + String(co.payrollSettings.at).slice(5, 7) + "-" + String(co.payrollSettings.at).slice(0, 4) : ""}</span>
        : <span className="note" data-settings-unsaved="">Not saved yet: press Save settings.</span>}</div>
  </section>;
}

// ---------------------------------------------------------------- 2. the mapping to confirm (a new layout)
// (the owner, 09-Dec-2026: "i can not see to choose basic, da or other allowance") an earning is named as its pay head:
// Basic, DA, HRA..., or kept under its own heading
const EARN_AS = ["Basic", "DA", "HRA", "Conveyance", "Special allowance", "Other allowance", "Bonus", "Overtime"];
const OPTS = [["", "Not used"]].concat(PS.FIELDS, EARN_AS.map((h) => ["earn:" + h, "Earning: " + h]), [["earn", "Earning (its own heading)"], ["ded", "Other deduction"]]);
function fieldOf(m, n) {
  if (m.earn.includes(n)) { const a = (m.earnAs || {})[n]; return a && EARN_AS.includes(a) ? "earn:" + a : "earn"; }
  if (m.ded.includes(n)) return "ded"; return Object.keys(m.map).find((f) => m.map[f] === n) || "";
}
function setField(m, n, f) {
  const x = { map: Object.assign({}, m.map), earn: m.earn.filter((c) => c !== n), ded: m.ded.filter((c) => c !== n), earnAs: Object.assign({}, m.earnAs || {}), why: m.why || {}, ai: m.ai };
  delete x.earnAs[n];
  Object.keys(x.map).forEach((k) => { if (x.map[k] === n || k === f) delete x.map[k]; });
  if (f === "earn" || /^earn:/.test(f)) { x.earn.push(n); if (/^earn:/.test(f)) x.earnAs[n] = f.slice(5); } else if (f === "ded") x.ded.push(n); else if (f) x.map[f] = n;
  return x;
}
function MapStep({ st, setSt, co, onAi }) {
  const head = st.head, names = head.map(PS.norm), first = st.grid.slice(st.hi + 1).find((r) => (r || []).some((c) => String(c).trim())) || [];
  const m = st.mapping, probs = PS.mappingProblems(m, { month: st.month });
  const save = () => {
    if (probs.length) { say(probs[0]); return; }
    if (st.remapOf) putAside(co, st.remapOf, "mapped again");
    const rule = PS.makeRule(head, st.sheet, m, { by: who(), name: st.remapOf ? st.remapOf.name : st.file });
    co.payrollFormats = (co.payrollFormats || []).concat([rule]); saveCo(co);
    // the firm's copy: a copy of its own (nothing shared with the client's), named by its headings, never by the file or the tab (either
    // name may carry the client's)
    if (typeof S === "object" && S.firm) { S.firm.payrollFormats = firmRules().concat([Object.assign(JSON.parse(JSON.stringify(rule)), { name: PS.layoutName(head) })]); saveFirm(); }
    setSt(Object.assign({}, st, PS.apply(rule, st.grid, st.hi, { month: st.month }), { step: "read", rule, how: "saved" }));
  };
  return <section className="pr-card" data-step="map">
    {st.sheetNote && <SheetNote n={st.sheetNote} onRepick={st.onRepick} />}
    {st.near && !st.remapOf && <p className="pr-line note" data-rule-near="">{"Like the saved layout “" + st.near.name + "” (" + st.near.same + " of its " + st.near.of + " headings the same), but not the same: its columns are filled in below (no AI). Check them and save. "}
      {onAi && <button type="button" className="linkbtn" data-rule-near-ai="" onClick={onAi}>Ask FinCom’s AI instead</button>}</p>}
    <div className="pr-title"><Num n={1} /><Sparkles width={15} height={15} aria-hidden="true" />{st.remapOf ? "Map again · the saved layout “" + st.remapOf.name + "”, on this sheet. Change any column and save." : <>New layout · {st.aiErr ? "map the columns" : "FinCom’s AI read the columns"}. Check them once.</>}</div>
    {st.aiErr && <p className="pr-line bad">{st.aiErr}</p>}
    <div className="pr-maptab" role="table" aria-label="The sheet's columns">
      {head.map((h, i) => names[i] ? <div className="pr-mrow" role="row" key={i} data-col={names[i]}>
        <span className="pr-mcol" role="cell">{String(h)}</span>
        <span className="pr-mval" role="cell">{String(first[i] == null ? "" : first[i])}</span>
        <select role="cell" aria-label={"What “" + h + "” is"} value={fieldOf(m, names[i])} onChange={(ev) => setSt(Object.assign({}, st, { mapping: setField(m, names[i], ev.target.value) }))}>
          {OPTS.map(([v, w]) => <option key={v} value={v}>{w}</option>)}
        </select>
      </div> : null)}
    </div>
    {!m.map.month && !m.map.date && <label className="pr-month">Month of this sheet <input type="month" value={st.month ? st.month.slice(0, 4) + "-" + st.month.slice(4) : ""} onChange={(ev) => setSt(Object.assign({}, st, { month: ev.target.value.replace("-", "") }))} /></label>}
    {probs.length > 0 && <p className="pr-line note">{probs.join(" ")}</p>}
    {/* (09-Dec-2026) always in view at the foot of the window while the columns are chosen, with what is still missing */}
    <div className="pr-acts pr-acts-stick" data-map-acts=""><button type="button" className="btn small primary" disabled={probs.length > 0} onClick={save} data-save-rule="">Save this layout</button>
      <button type="button" className="linkbtn" onClick={() => setSt(null)}>Cancel</button>{probs.length > 0 && <span className="pr-line note" data-map-missing="">{probs[0]}</span>}</div>
    <More label="What the AI saw" id="ai-saw"><p className="note">The header and {st.sent ? st.sent.rows.length : 0} rows, names, PANs and codes masked. Saved as a rule, this layout is read without AI next time.</p>
      {st.sent && <pre className="pr-pre">{JSON.stringify(st.sent.head) + "\n" + st.sent.rows.map((r) => JSON.stringify(r)).join("\n")}</pre>}</More>
  </section>;
}

// ---------------------------------------------------------------- the employees and their checks
function Employees({ rows, chk }) {
  const heads = Array.from(new Set(rows.flatMap((r) => Object.keys(r.earn || {})))), ded = Array.from(new Set(rows.flatMap((r) => Object.keys(r.ded || {}))));
  return <div className="pr-scroll"><table className="pr-tab" data-employees={rows.length}>
    <thead><tr><th>Employee</th><th>Days</th>{heads.map((h) => <th key={h} className="n">{h}</th>)}<th className="n">Gross</th><th className="n">TDS</th><th className="n">PT</th><th className="n">PF</th><th className="n">ESI</th>{ded.map((h) => <th key={h} className="n">{h}</th>)}<th className="n">Net</th><th></th></tr></thead>
    <tbody>{rows.map((r, i) => { const p = chk.per[i] || { ok: true, why: [] }; return <tr key={i} className={p.ok ? "" : "bad"} title={p.why.join("; ")}>
      <td>{r.name}</td><td>{r.days == null ? "" : r.days}</td>{heads.map((h) => <td key={h} className="n">{rs((r.earn || {})[h] || 0)}</td>)}
      <td className="n">{rs(r.gross)}</td><td className="n">{rs(r.tds)}</td><td className="n">{rs(r.profTax)}</td><td className="n">{rs(r.pf)}</td><td className="n">{rs(r.esi)}</td>{ded.map((h) => <td key={h} className="n">{rs((r.ded || {})[h] || 0)}</td>)}
      <td className="n">{rs(r.net)}</td><td>{p.ok ? <Check width={14} height={14} aria-label="Adds up" className="pr-ok" /> : <AlertTriangle width={14} height={14} aria-label={p.why.join("; ")} className="pr-bad" />}</td></tr>; })}</tbody>
    <tfoot><tr><td>Total</td><td></td>{heads.map((h) => <td key={h} className="n">{rs(rows.reduce((s, r) => s + ((r.earn || {})[h] || 0), 0))}</td>)}<td className="n">{rs(chk.tot.gross)}</td><td className="n">{rs(chk.tot.tds)}</td><td className="n">{rs(chk.tot.pt)}</td><td className="n">{rs(chk.tot.pf)}</td><td className="n">{rs(chk.tot.esi)}</td>
      {ded.map((h) => <td key={h} className="n">{rs(rows.reduce((s, r) => s + ((r.ded || {})[h] || 0), 0))}</td>)}<td className="n">{rs(chk.tot.net)}</td><td></td></tr></tfoot>
  </table></div>;
}
// (the owner, 23-Nov-2026) what happens to a month once kept: Daily Check makes its entry at night, after the month ends
const nextWords = (ym, method) => ym > curYm() ? "Kept. Daily Check makes its " + (method === "tally" ? "Tally Payroll entry" : "journal") + " after " + PS.monLabel(ym) + " ends."
  : method === "tally" ? "Kept. Tonight’s Daily Check checks it; then Approve it here." : "Kept. Tonight’s Daily Check makes this journal; approve it tomorrow on Daily Check › Entries.";
// the saved layouts (the client's, then the firm's), each with Map again and Delete (asked first)
function Rules({ co, remapId, onRemap, onDone }) {
  const list = liveRules(co);
  const del = async (r) => {
    const a = await askConfirm({ title: "Delete the saved layout “" + r.name + "”?", danger: true, ok: "Delete",
      body: "<p>Salary sheets of this layout are not read by it any more, for this client or the firm's other clients: the next one asks for its columns again. The pay heads chosen for each client stay as they are.</p>" });
    if (!a || !a.ok) return;
    putAside(co, r, "deleted"); say("The saved layout “" + r.name + "” is deleted."); onDone && onDone();
  };
  if (!list.length) return <p className="pr-line note" data-rules="">No saved layouts yet: the first salary sheet uploaded is read once by FinCom’s AI and saved.</p>;
  return <ul className="pr-rules" data-rules="">{list.map((r) => <li key={r.id} data-rule={r.id} className="pr-line">
    <b>{r.name}</b>{" · " + ((co.payrollFormats || []).includes(r) ? (firmRules().some((f) => !f.deleted && f.fp === r.fp) ? "every client" : "this client") : "learnt for the firm") + (r.at ? ", saved " + savedDay(r.at) : "") + " · " + PS.ruleCols(r).length + " columns read "}
    {canWrite() && <><button type="button" className="linkbtn" data-rule-remap={r.id} onClick={() => onRemap(r)}>{remapId === r.id ? "Map again: upload a sheet" : "Map again"}</button>{" · "}
      <button type="button" className="linkbtn danger" data-rule-delete={r.id} onClick={() => del(r)}>Delete</button></>}</li>)}</ul>;
}
// the worksheet read from a workbook of several, with Choose another sheet
function SheetNote({ n, onRepick }) {
  return <p className="pr-line note" data-sheet-which={n.remembered ? "remembered" : "asked"}>{"Worksheet “" + n.n + "” of " + n.of + (n.remembered ? ", as chosen before. " : ". ")}
    {onRepick && <button type="button" className="linkbtn" data-sheet-repick="" onClick={onRepick}>Choose another sheet</button>}</p>;
}
function Summary({ rows, chk, how, rule, onKeep, kept, method, made, skipped, opening, from, added, onRemap, sheetNote, onRepick, twin, onTwin }) {
  const ym = chk.months[0] || "", left = PS.skippedWords(skipped);
  return <section className="pr-card" data-step="read" data-how={how}>
    {sheetNote && <SheetNote n={sheetNote} onRepick={onRepick} />}
    <div className="pr-title"><Num n={2} />{how === "rule" ? <ScrollText width={15} height={15} aria-hidden="true" /> : <Check width={15} height={15} aria-hidden="true" />}
      {how === "rule" ? "Read by your saved layout" : how === "manual" ? "Typed in" : how === "kept" ? "Kept with the books" : "Layout saved"}{rule ? " “" + rule.name + "”" : ""}{how === "rule" ? (from === "firm" ? " (learnt for the firm)" : "") + (rule && rule.at ? ", saved " + savedDay(rule.at) : "") + " · no AI" : ""}
      {rule && onRemap && (how === "rule" || how === "saved") && <button type="button" className="linkbtn" data-remap-rule={rule.id} onClick={onRemap}>Map again</button>}</div>
    {added && added.length > 0 && <p className="pr-line note" data-rule-added="">{"Not read (not in the saved layout): " + added.map((x) => "“" + x + "”").join(", ") + ". To read " + (added.length === 1 ? "it" : "them") + ", press Map again."}</p>}
    <p className="pr-line"><b>{PS.monLabel(ym) || "No month"}</b> · {rows.length} employee{rows.length === 1 ? "" : "s"} · gross <b>{rs(chk.tot.gross)}</b> · net <b>{rs(chk.tot.net)}</b> <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length ? chk.bad.length + " to check" : chk.months.length > 1 ? "More than one month" : "Does not add up"}</Ok></p>
    {chk.bad.slice(0, 3).map((b, i) => <p key={i} className="pr-line bad">{b.name}: {b.why.join("; ")}</p>)}
    {chk.bad.length > 3 && <p className="pr-line bad">and {chk.bad.length - 3} more to check (Employees, below).</p>}
    {twin && <div className="pr-warn" data-twin=""><p className="pr-line">{"The sheet has " + twin.from.join(", ") + " twice. The saved layout reads the first " + (twin.from.length === 1 ? "column" : "group") + " (the monthly rate), so " + chk.bad.slice(0, 3).map((b) => b.name).join(", ") + (chk.bad.length > 3 ? " and " + (chk.bad.length - 3) + " more" : "") + (chk.bad.length === 1 ? " does" : " do") + " not add up. With " + twin.to.join(", ") + " (what was earned for the days paid) every employee adds up."}</p>
      {canWrite() ? <div className="pr-acts"><button type="button" className="btn small" onClick={onTwin} data-twin-use="">{"Read " + twin.to.join(", ") + " instead"}</button><span className="note">The layout is saved again this way for every client that uses it.</span></div>
        : <p className="pr-line note" data-twin-off="">Only the owner or staff can change the saved layout: ask them to press “Read {twin.to.join(", ")} instead” here.</p>}</div>}
    {left && <p className="pr-line note" data-left-out="">{left}</p>}
    <More label="Employees" id="employees"><Employees rows={rows} chk={chk} />
      {chk.tot.pfEr || chk.tot.esiEr ? <p className="note">Employer’s PF {rs(chk.tot.pfEr)} and ESI {rs(chk.tot.esiEr)}: not in the employee’s pay.</p> : null}</More>
    {onKeep && <div className="pr-acts"><button type="button" className={"btn small" + (kept ? "" : " primary")} disabled={!chk.ok || kept || !!opening} onClick={onKeep} data-keep="">{kept ? "Kept with the books" : "Keep with the books"}</button>
      {!kept && (opening ? <span className="note" data-opening="" role="status">{opening}</span> : <span className="note" data-not-kept="">Not kept yet: press Keep with the books to save it.</span>)}</div>}
    {kept && chk.ok && !made && <p className="pr-line note" data-next="">{nextWords(ym, method)}</p>}
  </section>;
}

// ---------------------------------------------------------------- 3. manual entry
// the typed rows live on the page (draft), so Cancel, a sheet uploaded meanwhile or the month kept opened again keep them
function draftOf(rows) {
  const earn = Array.from(new Set(rows.flatMap((r) => Object.keys(r.earn || {})))), ded = Array.from(new Set(rows.flatMap((r) => Object.keys(r.ded || {}))));
  const s = (v) => (v == null || v === 0 || v === "" ? "" : String(v)), heads = { earn: earn.length ? earn : ["Gross"], ded };
  return { heads, t: rows.length ? rows.map((r) => ({ name: r.name || "", code: r.code || "", days: s(r.days), earn: earn.length ? Object.fromEntries(earn.map((h) => [h, s((r.earn || {})[h])])) : { Gross: s(r.gross) },
    ded: Object.fromEntries(ded.map((h) => [h, s((r.ded || {})[h])])), tds: s(r.tds), pt: s(r.profTax), pf: s(r.pf), esi: s(r.esi), net: s(r.net), pfEr: s(r.pfEr), esiEr: s(r.esiEr) })) : [{}] };
}
const BLANK = { heads: { earn: ["Basic", "HRA"], ded: [] }, t: [{}] };
function Manual({ ym, setYm, onDone, draft, setDraft, onCancel }) {
  const { heads, t } = draft || BLANK, [nh, setNh] = useState("");
  const setT = (x) => setDraft({ heads, t: x }), setHeads = (h) => setDraft({ heads: h, t });
  // (30-Nov-2026) a typed row with pay and no name stays in, and is checked: nothing typed is dropped without a word
  const live = PS.typedLive(t, ym, heads), chk = PS.check(live);
  const upd = (i, k, v, sub) => setT(t.map((x, j) => j !== i ? x : sub ? Object.assign({}, x, { [sub]: Object.assign({}, x[sub], { [k]: v }) }) : Object.assign({}, x, { [k]: v })));
  const cell = (i, k, sub, w) => <input inputMode={k === "name" ? "text" : "decimal"} aria-label={(w || k) + " row " + (i + 1)} value={(sub ? (t[i][sub] || {})[k] : t[i][k]) || ""} onChange={(ev) => upd(i, k, ev.target.value, sub)} />;
  return <section className="pr-card" data-step="manual">
    <div className="pr-title"><Num n={1} /><PencilLine width={15} height={15} aria-hidden="true" />Enter by hand · <label className="pr-inline">Month <input type="month" value={ym.slice(0, 4) + "-" + ym.slice(4)} onChange={(ev) => setYm(ev.target.value.replace("-", ""))} /></label></div>
    <div className="pr-scroll"><table className="pr-tab pr-entry">
      <thead><tr><th>Employee</th><th>Days</th>{heads.earn.map((h) => <th key={h} className="n">{h}</th>)}<th className="n">TDS</th><th className="n">PT</th><th className="n">PF</th><th className="n">ESI</th>{heads.ded.map((h) => <th key={h} className="n">{h}</th>)}<th className="n">Net</th><th></th></tr></thead>
      <tbody>{t.map((x, i) => { const r = PS.typedRow(x, ym, heads), p = r.name || r.gross || r.net ? PS.check([r]).per[0] : null; return <tr key={i} data-entry-row={i}>
        <td>{cell(i, "name", null, "Employee")}</td><td className="d">{cell(i, "days", null, "Days")}</td>{heads.earn.map((h) => <td key={h}>{cell(i, h, "earn", h)}</td>)}
        <td>{cell(i, "tds", null, "TDS")}</td><td>{cell(i, "pt", null, "PT")}</td><td>{cell(i, "pf", null, "PF")}</td><td>{cell(i, "esi", null, "ESI")}</td>{heads.ded.map((h) => <td key={h}>{cell(i, h, "ded", h)}</td>)}
        <td><input inputMode="decimal" aria-label={"Net row " + (i + 1)} placeholder={r.name ? String(r.net) : ""} value={x.net || ""} onChange={(ev) => upd(i, "net", ev.target.value)} /></td>
        <td>{p && (p.ok ? <Check width={14} height={14} className="pr-ok" aria-label="Gross = net + deductions" /> : <AlertTriangle width={14} height={14} className="pr-bad" aria-label={p.why.join("; ")} />)}</td></tr>; })}</tbody>
      <tfoot><tr data-totals=""><td>Total · {live.length}</td><td></td>{heads.earn.map((h) => <td key={h} className="n">{rs(live.reduce((s, r) => s + ((r.earn || {})[h] || 0), 0))}</td>)}<td className="n">{rs(chk.tot.tds)}</td><td className="n">{rs(chk.tot.pt)}</td><td className="n">{rs(chk.tot.pf)}</td><td className="n">{rs(chk.tot.esi)}</td>
        {heads.ded.map((h) => <td key={h} className="n">{rs(live.reduce((s, r) => s + ((r.ded || {})[h] || 0), 0))}</td>)}<td className="n">{rs(chk.tot.net)}</td><td></td></tr></tfoot>
    </table></div>
    <p className="pr-line">Gross <b>{rs(chk.tot.gross)}</b> = net {rs(chk.tot.net)} + deductions {rs(chk.tot.gross - chk.tot.net)} {live.length > 0 && <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length + " to check"}</Ok>}</p>
    <div className="pr-acts"><button type="button" className="btn small" onClick={() => setT(t.concat([{}]))} data-add-row="">Add employee</button>
      <span className="pr-inline"><input aria-label="New head" placeholder="Add a head (Bonus)" value={nh} onChange={(ev) => setNh(ev.target.value)} />
        <button type="button" className="linkbtn" disabled={!nh.trim()} onClick={() => { setHeads({ earn: heads.earn.concat([nh.trim()]), ded: heads.ded }); setNh(""); }}>Earning</button>
        <button type="button" className="linkbtn" disabled={!nh.trim()} onClick={() => { setHeads({ earn: heads.earn, ded: heads.ded.concat([nh.trim()]) }); setNh(""); }}>Deduction</button></span>
      <button type="button" className="btn small primary" disabled={!chk.ok} onClick={() => onDone(live)} data-manual-done="">Use these</button>
      <button type="button" className="linkbtn" onClick={onCancel} data-manual-cancel="">Cancel</button></div>
  </section>;
}

// ---------------------------------------------------------------- 4. the preview
function Lines({ lines }) {
  const dr = lines.reduce((s, l) => s + (l.dr || 0), 0), cr = lines.reduce((s, l) => s + (l.cr || 0), 0);
  return <table className="pr-tab pr-drcr nocards"><thead><tr><th>Ledger</th><th className="n">Dr</th><th className="n">Cr</th></tr></thead>
    <tbody>{lines.map((l, i) => <tr key={i}><td>{l.ledger}</td><td className="n">{l.dr ? rs(l.dr) : ""}</td><td className="n">{l.cr ? rs(l.cr) : ""}</td></tr>)}</tbody>
    <tfoot><tr><td>Total</td><td className="n">{rs(dr)}</td><td className="n">{rs(cr)}</td></tr></tfoot></table>;
}
function inputFor(co, ledgers) {
  let i; try { i = inputOf(co.id, { ledgers }); } catch (e) { i = { books: books(), ledgers, picks: {}, picksOut: {}, drafts: [], closed: [] }; }
  // (review) the settings of THIS co (a pick being tried is checked before it is kept), not the stored client's
  const s = payrollSettings(co, []);
  i.payroll = Object.assign({}, i.payroll || {}, { method: s.method, journal: s.journal, payable: s.payable, vchType: s.vchType, dedLedgers: s.dedLedgers, ledgers: s.ledgers });
  return i;
}
// (the owner, 09-Dec-2026: "yes for adding a ledger of deduction") the ledger each other deduction (GMC, an advance...)
// is credited to in the journal, kept on the client as its other payroll settings are (now in step 3, Settings)
// (next-fix-payroll-tds, the owner 10-Dec-2026: "asks to choose TDS ledger with no way to go ahead") the journal's own
// ledgers (salary expense, TDS on salary, PT, PF, ESI, salary payable) for this month's totals: the one FinCom is sure of,
// or the one picked here (co.payrollLedgers, read by Daily Check's builder the same way), or the choices to pick from
// -> {needs, dropped (picks whose ledger is no longer in Tally), clash (plain words, or ""), error (why the check failed, or "")}
export function journalNeeds(co, rows, ledgers) {
  try {
    const br = PS.builderRows(rows || []); if (!br.rows || !br.rows.length) return { needs: [], dropped: [], clash: "", error: "" };
    const sum = (k) => br.rows.reduce((s, r) => s + Math.round((Number(r[k]) || 0) * 100), 0) / 100;
    const r = payrollLedgers({ tds: sum("tds"), pt: sum("profTax"), pf: sum("pf"), esi: sum("esi"), net: sum("net") }, inputFor(co, ledgers));
    return { needs: r.needs, dropped: r.dropped, clash: r.clash, error: "" };
  } catch (e) { return { needs: [], dropped: [], clash: "", error: String((e && e.message) || e) }; }
}
// a ledger outside the role's usual groups is offered as Daily Check offers it: "Use X anyway (under Y)"
function LedgerPick({ n, co, ledgers, onPick }) {
  const v = (co.payrollLedgers || {})[n.role] || "", cands = (n.cands || []).map((c) => c.ledger).filter((l) => ledgers.includes(l));
  const A = groupsOf(books()), R0 = ROLES[n.role] || { groups: [] }, inGroup = (l) => R0.groups.some((g) => A.under(l, g));
  const word = (l) => (inGroup(l) ? l : "Use “" + l + "” anyway (under " + ((A.path(l) || [])[0] || "another group") + ")");
  return <label className="pr-hp" data-journal-ledger={n.role}>{n.what.replace(/^./, (c) => c.toUpperCase())} ledger <select value={ledgers.includes(v) ? v : ""} disabled={!canWrite()} onChange={(ev) => onPick(n.role, ev.target.value)} aria-label={"Ledger for " + n.what} data-pick-ledger={n.role}>
    <option value="">{n.ledger && !v ? "As FinCom finds it (" + n.ledger + ")" : "Pick the ledger"}</option>
    {cands.length > 0 && <optgroup label="Likely">{cands.map((l) => <option key={"c" + l} value={l} data-outside={inGroup(l) ? undefined : ""}>{word(l)}</option>)}</optgroup>}
    <optgroup label="All ledgers">{ledgers.filter((l) => !cands.includes(l)).map((l) => <option key={l} value={l} data-outside={inGroup(l) ? undefined : ""}>{word(l)}</option>)}</optgroup></select></label>;
}
function JournalSettings({ co, rows, ledgers, onChange }) {
  const dedHeads = Array.from(new Set(rows.flatMap((r) => Object.keys(r.ded || {}).filter((h) => Number((r.ded || {})[h])))));
  const [said, setSaid] = useState("");
  // (review) a pick that would put one ledger on two roles, or a deduction on the salary payable or expense ledger, is refused
  const tryPut = (k, x) => { const c = journalNeeds(Object.assign({}, co, { [k]: x }), rows, ledgers).clash; if (c) { setSaid(c + "."); say(c + "."); return; } setSaid(""); co[k] = x; saveCo(co); onChange && onChange(); };
  const dl = co.payrollDedLedgers || {}, setDed = (h, v) => { const x = Object.assign({}, co.payrollDedLedgers || {}); if (v) x[h] = v; else delete x[h]; tryPut("payrollDedLedgers", x); };
  const jn = journalNeeds(co, rows, ledgers), needs = jn.needs, open = needs.filter((n) => !n.ledger), sure = needs.filter((n) => n.ledger);
  const setLed = (r, v) => { const x = Object.assign({}, co.payrollLedgers || {}); if (v) x[r] = v; else delete x[r]; tryPut("payrollLedgers", x); };
  return <>
    {jn.error && <p className="pr-line bad" data-journal-error="">{"FinCom couldn’t check the ledgers: " + jn.error + ". Read the books again, then try once more."}</p>}
    {jn.dropped.length > 0 && <p className="pr-line bad" data-journal-dropped="">{jn.dropped.map((d) => "Your pick “" + d.ledger + "” for the " + d.what + " ledger is no longer in Tally").join(". ") + ". Pick it again below."}</p>}
    {(said || jn.clash) && <p className="pr-line bad" data-journal-clash="" role="status">{said || jn.clash + "."}</p>}
    {open.length > 0 && <div className="pr-heads" data-journal-ledgers="">{open.map((n) => <LedgerPick key={n.role} n={n} co={co} ledgers={ledgers} onPick={setLed} />)}
      <p className="pr-line note" data-journal-ledgers-why="">{open.map((n) => (n.why || "") + (n.cands && n.cands.length ? "" : ": pick it from the list, or create it in Tally and read the books again")).filter(Boolean).join(". ") + "."}</p></div>}
    {sure.length > 0 && <More label={"Ledgers used (" + sure.length + "): " + sure.map((n) => n.ledger).join(", ")} id="journal-ledgers"><div className="pr-heads">{sure.map((n) => <LedgerPick key={n.role} n={n} co={co} ledgers={ledgers} onPick={setLed} />)}</div></More>}
    {dedHeads.length > 0 && <div className="pr-heads" data-ded-ledgers="">{dedHeads.map((h) => <label className="pr-hp" key={h}>{h} (deduction) to <select value={dl[h] || ""} disabled={!canWrite()} onChange={(ev) => setDed(h, ev.target.value)} aria-label={"Ledger for " + h} data-ded-ledger={h}>
      <option value="">Pick the ledger</option>{dl[h] && !ledgers.includes(dl[h]) && <option value={dl[h]}>{dl[h]} (not in Tally's list)</option>}{ledgers.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>)}</div>}
  </>;
}
function JournalPreview({ co, rows, ledgers, asOnce }) {
  const br = PS.builderRows(rows), ym = (rows[0] || {}).month || "", dlKey = JSON.stringify([co.payrollDedLedgers || {}, co.payrollLedgers || {}]);
  const res = useMemo(() => br.rows ? payrollOne(ym, br.rows, inputFor(co, ledgers)) : null, [rows, ledgers, dlKey]);
  const picks = (res && !res.entry && res.picks) || [];
  const e = res && res.entry, why = br.why || (picks.length ? "Pick the " + picks.map((p) => p.facts.party).join(", ") + " ledger" + (picks.length > 1 ? "s" : "") + " in step 3, Settings, above."
    : res ? (res.finding.facts.title || "").replace(/^Payroll [A-Za-z]+ \d{4}: /, "").replace(/ \(on the Payroll page, step 3, or on Daily Check\)/, "") : "Already in the books or approved.");
  // (30-Nov-2026) the month's journal in Tally (FinCom's id in it), then the salary kept changed: the difference said
  const inT = !res && ym ? ((books().vouchers || []).find((v) => v && !v.cancel && !v.opt && String(v.narr || "").includes("TDSDesk:" + voucherId("payroll:" + ym))) || null) : null;
  const after = inT ? TPost.journalAfterWords(inT, rows.reduce((s, r) => s + (Number(r.gross) || 0), 0), rows.length, PS.monLabel(ym)) : "";
  return <section className="pr-card" data-post="journal">
    <div className="pr-title"><Num n={4} />Payroll journal · {e ? e.voucher.date.slice(6) + "-" + PS.monLabel(ym).slice(0, 3) : PS.monLabel(ym)} {e && <b className="pr-amt">{rs(e.voucher.lines.reduce((s, l) => s + (l.dr || 0), 0))}</b>} {asOnce && <span className="pr-chip warn">As a journal this month</span>}</div>
    {e ? <><Lines lines={e.voucher.lines} /><p className="pr-line note">Keep the sheet with the books: Daily Check prepares this journal; Approve it on Daily Check › Entries.</p>
      <More label={"✓ " + e.checks.filter((c) => c.ok).length + " checks"} id="checks"><p className="note">{e.checks.map((c) => c.k).join(" · ")}</p><p className="note">{e.voucher.narration}</p></More></>
      : <p className="pr-line bad" data-why="">{inT ? "Posted to Tally (" + PS.monLabel(ym) + ", " + rows.length + " employee" + (rows.length === 1 ? "" : "s") + " on the sheet)." : why}</p>}
    {after && <p className="pr-line bad" data-after-post="">{after}</p>}
  </section>;
}
function Proof({ res }) {
  const parts = res.proof || [];
  return <div className={"pr-proof " + (res.ok ? "ok" : "bad")} data-proof={res.ok ? "ok" : "bad"} role="status">
    <p className="pr-line">{res.ok ? <Check width={14} height={14} aria-hidden="true" /> : <AlertTriangle width={14} height={14} aria-hidden="true" />} <b>{res.ok ? "Posted to Tally" : "Not posted"}</b></p>
    {parts.map((r) => <p key={r.id} className="pr-line" data-part={r.id}>{r.words}</p>)}
    {!parts.length && <p className="pr-line">{res.why}</p>}
    {(res.problems || []).length > 1 && <ul className="pr-list">{res.problems.map((w, i) => <li key={i}>{w}.</li>)}</ul>}
  </div>;
}
// the Tally Payroll settings (step 3): the salary payable ledger, the voucher type and each sheet head's Tally pay head,
// kept on the client as they are picked (review 3), confirmed by Save settings
function TallySettings({ co, rows, ledgers, onChange }) {
  const pd = payData(), heads = pd.heads || {}, ym = (rows[0] || {}).month || "";
  const { plan, missing } = TP.payHeadPlan(rows, heads, co.payHeadPlan || {}), found = TPost.payableOf(co, ledgers);
  const pick = (k, v) => { co.payHeadPlan = Object.assign({}, co.payHeadPlan, { [k]: v }); saveCo(co); onChange && onChange(); };
  const setCo = (k, v) => { if (v) co[k] = v; else delete co[k]; saveCo(co); onChange && onChange(); };
  // (review) "create it in Tally" only when Tally has no pay head at all to offer
  const hopt = { payable: co.payrollPayable || found }, noHead = (k) => { const h = TP.headsFor(k, heads, hopt); return !h.fit.length && !h.rest.length; };
  const types = TPost.vchTypesOf(pd, books()), payables = ledgers.filter((l) => /payable|salar|outstanding|due/i.test(l));
  return <>
    <div className="pr-heads" data-tp-settings="">
      <label className="pr-hp">Salary payable ledger <select value={co.payrollPayable && ledgers.includes(co.payrollPayable) ? co.payrollPayable : ""} disabled={!canWrite()} onChange={(ev2) => setCo("payrollPayable", ev2.target.value)} aria-label="Salary payable ledger" data-pick-payable="">
        <option value="">{found ? "As FinCom finds it (" + found + ")" : "Pick the ledger"}</option>{(payables.length ? payables : ledgers).map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
      <label className="pr-hp">Voucher type <select value={co.payrollVchType || ""} disabled={!canWrite()} onChange={(ev2) => setCo("payrollVchType", ev2.target.value === "Payroll" ? "" : ev2.target.value)} aria-label="Payroll voucher type" data-pick-vchtype="">
        {types.map((t) => <option key={t} value={t === "Payroll" ? "" : t}>{t}</option>)}</select></label>
    </div>
    {missing.length > 0 && Object.keys(heads).length > 0 && <div className="pr-heads" data-pick-heads="">{missing.map((k) => <label key={k} className="pr-hp">{TP.keyWords(k)} → <select value={plan[k] || ""} disabled={!canWrite()} onChange={(ev) => pick(k, ev.target.value)} aria-label={"Tally pay head for " + TP.keyWords(k)} data-pick-head={k}>
      <option value="">Pick the pay head</option><HeadOpts k={k} heads={heads} o={hopt} /></select></label>)}
      {missing.some(noHead) && <p className="pr-line note" data-no-fit="">{missing.filter(noHead).map((k) => "Tally has no " + (k.startsWith("earn:") || k === "gross" ? "earning" : "deduction") + " pay head for " + TP.keyWords(k) + ": create it in Tally (Gateway of Tally › Create › Payroll Masters: Pay Head), then read the books again").join(". ") + "."}</p>}</div>}
    {ym && Object.keys(plan).length > 0 && !missing.length && <More label={"Pay heads used (" + Object.keys(plan).length + "): " + Object.keys(plan).map((k) => TP.keyWords(k) + " → " + plan[k]).join(", ")} id="heads-picked"><div className="pr-heads">{Object.keys(plan).map((k) => <label key={k} className="pr-hp">{TP.keyWords(k)} → <select value={plan[k] || ""} disabled={!canWrite()} onChange={(ev) => pick(k, ev.target.value)} aria-label={"Tally pay head picked for " + TP.keyWords(k)} data-pick-head={k}>
      <HeadOpts k={k} heads={heads} o={hopt} cur={plan[k]} /></select></label>)}</div></More>}
  </>;
}
// (next-fix-payroll-tds) a sheet head's choices: Tally's pay heads of its kind first (a deduction: its deduction pay heads),
// then the other pay heads; never a ledger with no pay type
function HeadOpts({ k, heads, cur, o }) {
  const { fit, rest } = TP.headsFor(k, heads, o);
  return <>{cur && !fit.includes(cur) && !rest.includes(cur) && <option value={cur}>{cur}</option>}{fit.length > 0 && <optgroup label={k.startsWith("earn:") || k === "gross" ? "Earnings" : "Deductions"}>{fit.map((h) => <option key={h} value={h}>{h}</option>)}</optgroup>}
    {rest.length > 0 && <optgroup label="Other pay heads">{rest.map((h) => <option key={h} value={h}>{h}</option>)}</optgroup>}</>;
}
const isEmpLine = (w) => /^Create the employee “/.test(w);
// the employees on the sheet that Tally's payroll does not have (before posting, and from Tally's refusal), with one
// button to create them in Tally (the owner's OK of 09-Dec-2026; only a bridge that takes it), and the pay heads never
// set up for an employee Tally has (a warning: posting is not held back for it)
function EmpCheck({ co, rows, emp, refusedMissing, onCreated, approving, setCreating }) {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState(null), [reading, setReading] = useState(false);
  // (review 6) Tally's employees read again (one created in Tally by hand meanwhile)
  const reread = async () => { setReading(true); const r = await TPost.rereadEmployees(); setReading(false);
    const w = r.ok ? "Read Tally’s employees again: " + r.employees.length + " in Tally’s payroll." : "Could not read Tally’s employees again just now: FinCom’s copy of the books is as it was. Try again in a minute.";
    setSaid({ ok: r.ok, words: w }); say(w); onCreated && onCreated(); };
  const missing = Array.from(new Set((emp.missing || []).concat(refusedMissing || []))), able = TPost.canCreateEmployees(co);
  const create = async () => {
    setBusy(true); setSaid(null); setCreating && setCreating(true);
    let r; try { r = await TPost.createEmployees(co, missing, { rows, pay: payData() }); } catch (x) { r = { ok: false, created: [], refused: [], words: String((x && x.message) || x) }; }
    // a created employee the read above does not show yet: on this page's copy until the books are read again
    try { const pd = books().payroll; if (pd && Array.isArray(pd.employees) && r.created.length) { const home = TPost.employeeHome(rows, pd);
      r.created.forEach((n) => { if (!pd.employees.some((e) => e && !e.group && String(e.name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))) pd.employees.push({ guid: "new:" + n, name: n, parent: home.parent, category: home.category, group: false, pan: "", joined: "", left: "", designation: "", gone: false, fresh: true }); }); } } catch (x) { /* read again with the books */ }
    setBusy(false); setCreating && setCreating(false); setSaid(r); say(r.words); onCreated && onCreated();
  };
  if (!emp.known) return <p className="pr-line note" data-emp-unknown="">Employees not checked yet: FinCom has not read this company’s employees from Tally. You can still post; Tally says if it lacks anyone.</p>;
  return <>
    {missing.length > 0 && <div className="pr-need" data-emp-missing={missing.length}>
      <p className="pr-line bad"><b>{missing.length === 1 ? "1 employee is" : missing.length + " employees are"} not in Tally’s payroll</b></p>
      <ul className="pr-list">{missing.map((n) => <li key={n} data-emp-missing-name={n}>{TPost.empMissingWords(n).replace(/, then press Post again\.$/, ", or correct the name on the sheet.")}</li>)}</ul>
      <div className="pr-acts"><button type="button" className="btn small" disabled={busy || !able || !canWrite() || !!approving} onClick={create} data-create-emps="">{busy ? "Creating…" : "Create " + (missing.length === 1 ? "this employee" : "these " + missing.length + " employees") + " in Tally"}</button>
        <button type="button" className="linkbtn" disabled={reading || busy} onClick={reread} data-reread-emps="">{reading ? "Reading…" : "Read Tally’s employees again"}</button>
        {!able ? <span className="note" data-create-off="">{TPost.EMP_NO_BRIDGE}</span>
          : approving ? <span className="note" data-create-off="">{TPost.FLIGHT_WORDS.approve}</span>
          : !canWrite() ? <span className="note" data-create-off="">Only the owner or staff can create employees in Tally.</span> : null}</div>
    </div>}
    {said && <p className={"pr-line " + (said.ok ? "" : "bad")} data-emp-created={said.ok ? "ok" : "bad"} role="status">{said.words}</p>}
    {!missing.length && <p className="pr-line note" data-emp-ok="">Every employee on the sheet is in Tally’s payroll.</p>}
    {(emp.gaps || []).length > 0 && <div className="pr-warn" data-emp-gaps={emp.gaps.length}><p className="pr-line"><b>Check in Tally before posting</b> (you can still post):</p>
      <ul className="pr-list">{emp.gaps.map((g) => <li key={g.name} data-emp-gap={g.name}>{TPost.gapWords(g, payData())}</li>)}</ul></div>}
  </>;
}
function TallyPreview({ co, rows, ledgers, onJournal, kept, tick, onUpdated, now, onChange }) {
  const pd = payData(), [, kick] = useState(0);
  const ym = (rows[0] || {}).month || "";
  const [ent, setEnt] = useState(undefined), [busy, setBusy] = useState(""), [res, setRes] = useState(null), [setup, setSetup] = useState(undefined), [past, setPast] = useState([]), [creating, setCreating] = useState(false);
  useEffect(() => { let on = true; setEnt(undefined); TPost.loadEntry(co.id, ym).then((x) => on && setEnt(x)); return () => { on = false; }; }, [co.id, ym, res, tick]);
  useEffect(() => { let on = true; TPost.setupLink().then((x) => on && setSetup(x)); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; if (ent && ent.state === "approved") import("../../lib/asstEntries.js").then((A) => TPost.proofOf(co.id, ym, A)).then((x) => on && setPast(x || [])).catch(() => {}); return () => { on = false; }; }, [ent && ent.state]);
  const ev = (ent && ent.voucher) || {};
  const p = TPost.prepare({ co, ym, rows, date: TPost.lastDay(ym), pay: pd, ledgers, books: books(), payable: ev.kind === "tallyPayroll" ? ev.party : "" });
  // (next-fix-payroll-flow) the bridge that will post, as known: an update is asked only of one known to be older
  const br = TPost.bridgeState(co), cloud = cloudOn();
  // not heard yet: the computers read again (once), and this looked at again until it is known
  useEffect(() => {
    if (br.state !== "unknown") return undefined;
    try { if (typeof TCloud === "object" && TCloud.pane && TCloud.pane.devices == null && TCloud.on && TCloud.on() && TCloud.refreshPane) Promise.resolve(TCloud.refreshPane()).then(() => kick((x) => x + 1), () => {}); } catch (e) { /* asked again below */ }
    const t = setInterval(() => kick((x) => x + 1), 4000); return () => clearInterval(t);
  }, [br.state]);
  const going = ent && ent.state === "approving" && Date.now() - Date.parse(ent.updated_at || 0) < 30 * 60000;
  // (re-review 3) the night's findings are read by Approve itself (the owner's ledger picks), as Daily Check passes them;
  // (re-review 4) accept: the parts in Tally taken as they are, the rest posted
  const approve = async (accept) => {
    setBusy("Checking again…"); setRes(null);
    let r;
    try { r = await TPost.approveTallyPayroll(ent, { co, accept: accept === true, seen: accept === true ? undefined : p.vouchers.map(TP.payrollVoucherXml), progress: (v, pj) => setBusy((v.parts > 1 ? "Part " + v.part + " of " + v.parts + ": " : "") + ((pj && pj.message) || "Posting…")) }); }
    catch (x) { r = { ok: false, why: String((x && x.message) || x) }; }
    setBusy(""); setRes(r); say(r.ok ? r.words : r.why);
    // (review 3) the running month's entry made again from the salary kept now: the sheet shown is the one kept
    if (!r.ok && r.why === UPDATED && onUpdated) onUpdated(ym);
  };
  const net = p.vouchers.reduce((s, v) => s + v.net, 0), done = (ent && ent.state === "approved") || (res && res.ok);
  // the employees Tally named in its refusal that its payroll truly lacks (one it has is a pay head not set up: EmpCheck)
  const have = new Set(((pd.employees || []).filter((e) => e && !e.group && !e.gone)).map((e) => String(e.name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
  const refusedMissing = have.size ? [].concat(...((res && res.proof) || []).map((r) => r.refused || [])).filter((n) => !have.has(String(n).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))) : [];
  const emp = p.employees || { known: false, missing: [] }, showEmp = !done && (emp.missing.length > 0 || refusedMissing.length > 0 || !emp.known || (emp.gaps || []).length > 0 || p.vouchers.length > 0);
  const problems = p.problems.filter((w) => !(emp.known && isEmpLine(w)));
  // why Approve waits (said on the button's line), when it cannot be pressed
  const wait = p.missing.length ? "Pick the Tally pay head for " + p.missing.map(TP.keyWords).join(", ") + " in step 3, Settings."
    : emp.known && emp.missing.length ? (emp.missing.length === 1 ? "1 employee is not in Tally’s payroll (above). Create this employee in Tally, then post." : emp.missing.length + " employees are not in Tally’s payroll (above). Create these employees in Tally, then post.")
    : problems.length ? "Not ready: " + problems[0] + "." : "";
  const prim = now === 4 ? " primary" : "";
  return <section className="pr-card" data-post="tally">
    <div className="pr-title"><Num n={4} />Tally Payroll voucher · {PS.monLabel(ym)} {p.vouchers.length > 0 && <b className="pr-amt">{rs(net)}</b>} <span className={"pr-chip " + (done ? "ok" : p.problems.length || p.missing.length ? "bad" : "warn")} data-state="">{done ? "Approved" : p.problems.length || p.missing.length ? "Check first" : "To approve"}</span></div>
    {showEmp && <EmpCheck co={co} rows={rows} emp={emp} refusedMissing={refusedMissing} approving={!!busy} setCreating={setCreating} onCreated={() => { kick((x) => x + 1); onChange && onChange(); }} />}
    {problems.length > 0 && <div className="pr-need" data-need=""><p className="pr-line bad"><b>Before posting</b>, Tally needs:</p><ul className="pr-list">{problems.map((w, i) => <li key={i}>{w}.</li>)}</ul></div>}
    {p.vouchers.map((v) => <div key={v.id} className="pr-vch" data-voucher={v.id}>
      <p className="pr-line">{v.parts > 1 ? "Part " + v.part + " of " + v.parts + " · " : ""}{v.employees.length} employee{v.employees.length === 1 ? "" : "s"} · net {rs(v.net)} to <b>{v.payable}</b></p>
      <More label="Employees and pay heads" id={"emp-" + v.id}>{v.employees.map((e) => <div key={e.name} className="pr-emp"><b>{e.name}</b> <span className="note">{e.heads.map((h) => h.head + " " + rs(Math.abs(h.amount)) + (h.earn ? "" : " (ded.)")).join(" · ")}</span> <span className="pr-amt">{rs(-e.amount)}</span></div>)}</More>
      <More label="Tally XML" id={"xml-" + v.id}><pre className="pr-pre" data-xml="">{TP.payrollVoucherXml(v)}</pre>
        <p className="note">One payroll voucher, Create only, in a posting of its own. FinCom creates no pay head; a missing employee only when you press Create.</p></More>
    </div>)}
    <p className="pr-line note" data-employer-note="">The employer’s PF and ESI are not in this voucher: book them in Tally separately, as now.</p>
    {res && (!res.ok && res.why === UPDATED ? <p className="pr-line" data-updated=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> {res.why}</p> : <Proof res={res} />)}
    {res && res.why !== UPDATED && <p className="pr-line" data-account="">{TPost.accountWords(rows.length, res)}</p>}
    {res && res.stuck && res.canAccept && canWrite() && <div className="pr-acts"><button type="button" className="btn small" disabled={!!busy} onClick={() => approve(true)} data-accept-part="">Accept what is in Tally and post the rest</button></div>}
    {!res && past.length > 0 && <Proof res={{ ok: true, proof: past }} />}
    {!res && past.length > 0 && <PostedSay total={rows.length} past={past} now={p.vouchers} label={PS.monLabel(ym)} />}
    {!done && (br.state === "old" ? <p className="pr-line pr-install" data-install=""><AlertTriangle width={14} height={14} aria-hidden="true" /> {br.words}.{" "}
        {setup ? <a className={"btn small" + prim} href={setup.href} download={setup.file} data-bridge-download="">Download FinCom Bridge {setup.version}</a> : <span className="note">Download it on the Tally page.</span>}</p>
      : !cloud ? <p className="pr-line note" data-no-cloud="">Sign in to the firm account to approve.</p>
      : br.state !== "ok" ? <p className="pr-line note" data-bridge-checking={br.state}>{br.words}</p>
      : ent === undefined ? <p className="pr-line note">Reading…</p>
      : !ent ? <p className="pr-line note" data-no-entry="">{kept ? "Kept with the books. Tonight’s Daily Check checks it; then Approve it here." : "Keep this sheet with the books first. Tonight’s Daily Check checks it; then Approve it here."}</p>
      : going && !busy ? <p className="pr-line note" data-going="">Someone is approving it now.</p>
      : p.vouchers.length > 0 ? <div className="pr-acts"><button type="button" className={"btn small" + prim} disabled={!!busy || !canWrite() || creating} onClick={() => approve(false)} data-approve="">{busy ? "Posting…" : "Approve and post to Tally"}</button>
        {busy ? <span className="note" data-busy="">{busy}</span> : creating ? <span className="note" data-approve-wait="">{TPost.FLIGHT_WORDS.create}</span>
          : !canWrite() ? <span className="note" data-approve-wait="">Only the owner or staff can approve.</span> : <span className="note">FinCom checks it again first.</span>}</div>
      : <div className="pr-acts"><button type="button" className="btn small" disabled data-approve-off="">Approve and post to Tally</button><span className="note" data-approve-why="">{wait || "Nothing to post."}</span></div>)}
    {owner() && !done && <div className="pr-acts"><button type="button" className="linkbtn" onClick={onJournal} data-journal-once="">Post as a journal this month</button></div>}
  </section>;
}

// ---------------------------------------------------------------- 5. make the journal now
const LIVE = "ready,held,approving,approved,rejected";
async function madeOf(cid, ym) {
  try { const r = await Cloud.api("night_entries?select=id,state&client_id=eq." + encodeURIComponent(cid) + "&source=eq.payroll&dedupe=eq." + encodeURIComponent(TPost.dedupeOf(ym)) + "&state=in.(" + LIVE + ")&limit=1"); return (r || [])[0] || null; }
  catch (e) { return undefined; }
}
const openDaily = (tab, id) => { try { S.dcTab = tab; S.dcOpen = id || ""; if (typeof navHome === "function") navHome("daily"); } catch (e) { /* stays here */ } };
function MakeNow({ co, ym, tally, onState, saved, now }) {
  const [ex, setEx] = useState(undefined), [busy, setBusy] = useState(false), [said, setSaid] = useState(null), [auto, setAuto] = useState(false);
  const what = tally ? "Tally Payroll entry" : "journal", label = PS.monLabel(ym), running = ym === nowYm();
  const make = async (by) => {
    setBusy(true); setAuto(by === true);
    // (review 4) a person's press is their new decision (press: a month set aside on Daily Check is made again); the update
    // after a save is not, and keeps their choice: then nothing is said, the button stays
    const r = Object.assign({}, await payrollNowCall(co.id, ym, by === true ? null : { press: true }), by === true ? { auto: true } : {});
    setBusy(false); setAuto(false); setSaid(r.auto && r.kind === "kept" ? null : r);
    if (r.kind === "made" || r.kind === "updated" || r.kind === "already") { setEx({ id: r.id, state: r.state }); onState(true, r.kind !== "already"); }
    // (re-review 1, review 3) the running month's entry taken back (its new figures need a person, the month was set aside
    // on Daily Check, or there is nothing to make now); (review 4) Needs you (or set aside): the "Kept. Daily Check makes
    // its journal ..." line is not true, so not shown
    else if (r.kind === "you" || r.kind === "kept") { setEx(null); onState("you", !!r.withdrawn); }
    else if (r.withdrawn) { setEx(null); onState(false, true); }
  };
  // (review 3) the running month's salary just kept (or replaced) and its entry still ready or held: made again by itself
  useEffect(() => { let on = true; setEx(undefined); setSaid(null); onState(false);
    madeOf(co.id, ym).then((x) => { if (!on) return; setEx(x); onState(!!x);
      if (saved && running && x && (x.state === "ready" || x.state === "held") && canWrite()) make(true); });
    return () => { on = false; }; }, [co.id, ym, tally, saved]);
  if (ym > nowYm() || ex === undefined) return null;
  const where = tally ? "Approve it on this page." : "Approve it on Daily Check › Entries.";
  const open = (id) => !tally && <button type="button" className="linkbtn" onClick={() => openDaily("entries", id)} data-now-open="">Open it</button>;
  const k = said ? said.kind : ex ? "already" : "";
  const state = (said && said.state) || (ex && ex.state) || "";
  const done = { approved: " and approved", approving: " and is being approved", rejected: ", and rejected on Daily Check" }[state] || "";
  // (review 6) Daily Check › Entries lists an entry ready or being approved only: an approved or rejected one has no "Open it"
  // (re-review 1) the running month, still ready or held: made again from the salary kept now (the same entry, new figures)
  const again = running && (state === "ready" || state === "held") && canWrite() && <> <button type="button" className="linkbtn" disabled={busy} onClick={make} data-make-again="">{busy ? "Making…" : "Make the " + what + " now again"}</button></>;
  const youLink = <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Needs you</button>;
  return <section className="pr-card" data-make-now-card="">
    {auto ? <p className="pr-line note" data-now-busy="">Updating the {what} for {label} with the new figures…</p>
      : (k === "updated" || k === "made") && said.auto ? <p className="pr-line" data-now-said=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> <b>The {what} for {label} is updated with the new figures.</b> {where} {open(said.id)}</p>
      : k === "made" || k === "updated" ? <p className="pr-line" data-now-said=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> <b>{k === "updated" ? "Made again from the salary kept now." : "Made."}</b> {where} It goes to Tally only when you approve it.{said.running ? " " + said.words : ""} {open(said.id)}{again}</p>
      : k === "already" ? <p className="pr-line" data-now-said="">The {what} for {label} is already made{done}. {done ? "" : where} {state !== "approved" && state !== "rejected" && open((said && said.id) || ex.id)}{again}</p>
      : k === "you" ? <p className="pr-line" data-now-said="">{said.words} It is on Daily Check › Needs you. <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Daily Check</button></p>
      : k === "kept" && said.client ? <p className="pr-line" data-now-said="">{said.words || "Waiting for the client’s answer for " + label + " on Daily Check › From clients."} <button type="button" className="linkbtn" onClick={() => openDaily("clients")} data-now-clients="">Open From clients</button></p>
      : k === "kept" ? <p className="pr-line" data-now-said="">{said.words || "Daily Check needs you for " + label + "."} {youLink}</p>
      : <>
        <div className="pr-acts"><button type="button" className={"btn small" + (now === 4 || now == null ? " primary" : "")} disabled={busy || !canWrite()} onClick={make} data-make-now="">{busy ? "Making…" : "Make the " + what + " now"}</button>
          <span className="note">{running ? label + " isn’t over yet. The " + what + " is made from the salary kept now." : "Daily Check would make it tonight. Make it now to approve it today."}</span></div>
        {said && <p className="pr-line note" data-now-said="">{said.words}</p>}
      </>}
  </section>;
}

// (re-review 1) the "Replace them" confirm, when the month's entry is made: what replacing the salary does to it
function madeWords(x, what, ym) {
  const m = PS.monLabel(ym);
  if (x.state === "approved" || x.state === "approving") return " The " + what + " for " + m + " is already approved; replacing the salary does not change the entry already sent to Tally.";
  return " A " + what + " is already made for " + m + "; " + (ym === nowYm() ? "replacing updates it with the new figures." : "it is updated with the new figures tonight.");
}

// ---------------------------------------------------------------- the months kept with the books (b.salary)
const monthOfRow = (r) => r.month || String(r.date || "").slice(0, 7).replace("-", "");
function keptMonths(salary) {
  const by = new Map();
  (salary || []).forEach((r) => { const m = monthOfRow(r); if (!/^\d{6}$/.test(m)) return; if (!by.has(m)) by.set(m, []); by.get(m).push(r); });
  return Array.from(by.keys()).sort().reverse().map((m) => ({ ym: m, rows: by.get(m) }));
}
function KeptMonths({ list, onOpen, onEdit }) {
  const [all, setAll] = useState(false), shown = all ? list : list.slice(0, 6);
  return <section className="pr-card" data-kept-months="">
    <div className="pr-title"><Check width={15} height={15} aria-hidden="true" />Kept with the books</div>
    {shown.map(({ ym, rows }) => { const g = rows.reduce((s, r) => s + (Number(r.gross) || 0), 0), hand = rows.every((r) => r.src === "manual");
      return <p className="pr-line pr-kept" key={ym} data-kept={ym}><b>{PS.monLabel(ym)}</b> · {rows.length} employee{rows.length === 1 ? "" : "s"} · gross {rs(g)} · {hand ? "typed in" : "from a sheet"}{" "}
        <button type="button" className="linkbtn" onClick={() => onOpen(ym, rows)} data-kept-open={ym}>Open</button>{" "}
        <button type="button" className="linkbtn" onClick={() => onEdit(ym, rows)} data-kept-edit={ym}>Change by hand</button></p>; })}
    {list.length > 6 && !all && <button type="button" className="linkbtn" onClick={() => setAll(true)}>All {list.length} months</button>}
  </section>;
}

// the books a save may go into: this client's, fully open (never the placeholder put up while they open)
const openFor = (cid) => { const b = books(); return !!(b && b.cid === cid && !b.loading); };
// ---------------------------------------------------------------- the page
// twinFix once a sheet read and month (it reads every row twice)
const twins = new WeakMap();
function twinOf(st, m) { const c = twins.get(st); if (c && c.m === m) return c.v; const v = twinFix(st.rule, st.grid, st.hi, { month: m }); twins.set(st, { m, v }); return v; }
export default function PayrollPage() {
  const co = CO(), [st, setSt] = useState(null), [manual, setManual] = useState(false), [ym, setYm] = useState(curYm()), [ledgers, setLedgers] = useState([]), [kept, setKept] = useState(false), [sure, setSure] = useState(false), [drafts, setDrafts] = useState({}), [sureMade, setSureMade] = useState(null), [, kick] = useState(0), [made, setMade] = useState(false), [tick, setTick] = useState(0), [saved, setSaved] = useState(0), [remapId, setRemapId] = useState(""), [showRules, setShowRules] = useState(false);
  useEffect(() => { let on = true; import("../../lib/asstEntries.js").then((A) => A.clientLedgers(co)).then((l) => { if (on && l) setLedgers(l.map((x) => x.name)); }).catch(() => {}); return () => { on = false; }; }, [co && co.id]);
  useEffect(() => { if (co && !(S.books && S.books.cid === co.id) && typeof openBooks === "function") Promise.resolve(openBooks(co.id)).then(() => kick((x) => x + 1), () => {}); }, [co && co.id]);
  if (!co) return null;
  const method = PS.methodOf(co);
  // the ledgers: the cloud copy's list (as Approve checks them), else the books open here (ledger -> group)
  const led = ledgers.length ? ledgers : Object.keys(books().under || {});
  const take = async (f, o) => {
    if (!f) return;
    setManual(false); setKept(false); setSaved(0);
    try {
      // (the owner, 09-Dec-2026) a workbook of several sheets: which one, as on Purchase and Sales (SheetImport.pickSheet:
      // the likeliest chosen to start with, never a "Read Me"; the one chosen before used without asking when its layout is saved)
      const book = await PS.readBook(f);
      let pick = book.sheets[0], sheetNote = null;
      if (book.sheets.length > 1) {
        if (typeof SheetImport !== "object" && typeof registersLoad === "function") await registersLoad();
        const best = book.sheets.slice().sort((a, b) => SheetFmt.sheetScore(b) - SheetFmt.sheetScore(a))[0];
        const known = (x) => { const h = PS.uniqHead(x.grid[PS.headRow(x.grid)] || []).map((c) => String(c == null ? "" : c)); return !!PS.matchRule(h, x.n, co.payrollFormats, firmRules()); };
        pick = await SheetImport.pickSheet({ sheets: book.sheets, sheet: best.n }, f.name || "The workbook", "payroll", { known, force: !!(o && o.force) });
        if (!pick) { say("No worksheet chosen: nothing was read."); return; }
        sheetNote = { n: pick.n, of: book.sheets.length, remembered: !!pick.remembered };
      }
      const grid = pick.grid, sheet = pick.n || "", hi = PS.headRow(grid), head = PS.uniqHead(grid[hi] || []).map((h) => String(h == null ? "" : h));
      // the month, when no column says it: from the file's name ("Nov-2026") or a date above the headings
      // (review) a month word as a word of its own, then its year; or 2026-11, 11-2026 (never "Mar" out of "Marketing")
      const MW = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
      const nm = String(f.name || "").replace(/\.[a-z0-9]+$/i, ""), m0 = (nm.match(new RegExp("(?:^|[^a-z])(?:" + MW + ")[-_ ']*(?:\\d{4}|\\d{2}(?![\\s\\-_.]*\\d))|(?:^|\\D)\\d{4}[-_.]\\d{1,2}(?!\\d)|(?:^|\\D)\\d{1,2}[-_.]\\d{4}(?!\\d)", "gi")) || [])
        .map((t) => PS.monthOf(t.replace(/^[^a-z0-9]+/i, "").replace(/[_ ']+/g, "-").replace(/--+/g, "-"))).find(Boolean)
        || grid.slice(0, hi).flat().map((c) => (c instanceof Date ? PS.monthOf(c) : "")).find(Boolean) || "";
      const base = { file: String(f.name || "Salary sheet").replace(/\.[a-z]+$/i, ""), grid, sheet, hi, head, month: m0, sheetNote, onRepick: sheetNote ? () => take(f, { force: true }) : null };
      // the client's saved layout, then the firm's: the very layout, or one whose every mapped column is still here (the
      // columns it does not read named); Map again (from the list) shows the saved layout's columns on this sheet instead
      const found = PS.matchRule(head, sheet, co.payrollFormats, firmRules());
      if (found && remapId && found.rule.id === remapId) { setRemapId(""); setSt(Object.assign({}, base, { step: "map", mapping: PS.ruleMapping(found.rule, head), remapOf: found.rule })); return; }
      if (found) { const rule = found.rule; setSt(Object.assign(base, PS.apply(rule, grid, hi, { month: ym }), { step: "read", rule, how: "rule", from: found.from, added: found.added })); return; }
      // (review of d2663d70e) not read by a saved layout, but like one (85% of its headings): its columns filled in, to
      // check and save, FinCom's AI asked only if chosen
      const close = PS.closestRule(head, co.payrollFormats, firmRules());
      if (close) { setSt(Object.assign({}, base, { step: "map", mapping: PS.ruleMapping(close.rule, head), near: { name: close.rule.name, same: close.same, of: close.of } })); return; }
      await askAi(base);
    } catch (e) { say("Could not read that sheet: " + ((e && e.message) || e)); }
  };
  // a new layout: FinCom's AI reads its columns once (the header and at most 3 masked rows), the owner confirms them
  const askAi = async (base) => {
    const { grid, hi, head } = base;
    setSt(Object.assign({}, base, { step: "map", busy: true, mapping: PS.guess(head), near: null }));
    const sent = PS.samples(head, grid.slice(hi + 1));
    try { const m = await PS.propose(head, grid.slice(hi + 1), ai), g = PS.guess(head);
      m.earnAs = Object.fromEntries(Object.entries(g.earnAs || {}).filter(([k]) => (m.earn || []).includes(k)));   // Basic, HRA... as their headings say
      setSt(Object.assign({}, base, { step: "map", mapping: m, sent, near: null })); }
    catch (e) { setSt(Object.assign({}, base, { step: "map", mapping: PS.guess(head), aiErr: String((e && e.message) || e), sent: null, near: null })); }
  };
  const rows = st && st.step === "read" ? st.rows : null, chk = rows ? PS.check(rows) : null, month = chk ? chk.months[0] || "" : "";
  // (next-fix-payroll-tds) a layout reading the monthly rate where the sheet also has what was earned: offered the twins
  const twin = rows && !chk.ok && st.rule && st.grid && !kept ? twinOf(st, st.month || ym) : null;
  const useTwin = () => {
    if (!twin || !canWrite()) return;
    putAside(co, st.rule, "mapped again", true);
    const rule = PS.makeRule(st.head, st.sheet, twin.mapping, { by: who(), name: st.rule.name });
    co.payrollFormats = (co.payrollFormats || []).concat([rule]); saveCo(co);
    if (typeof S === "object" && S.firm) { S.firm.payrollFormats = firmRules().concat([Object.assign(JSON.parse(JSON.stringify(rule)), { name: PS.layoutName(st.head) })]); saveFirm(); }
    setSt(Object.assign({}, st, PS.apply(rule, st.grid, st.hi, { month: st.month || ym }), { rule, how: "saved" }));
    say("The layout now reads " + twin.to.join(", ") + ".");
  };
  // (review 7) a month kept before (for 24Q too) is replaced only once the person has seen it said
  const was = rows && !kept ? PS.replacing(books().salary, rows) : { n: 0 };
  // (review) the month's entry already made or approved: the confirm says so (looked up as it is asked; Replace waits for it)
  const keep = async () => {
    // (next-fix-books-opening) only into this client's books once fully open (the placeholder while they open would be written over them)
    if (!openFor(co.id)) { say("The books are still opening. Try again in a moment."); return; }
    if (was.n && !sure) {
      setSure(true); setSureMade(cloudOn() ? undefined : null);
      if (cloudOn()) madeOf(co.id, month).then((x) => setSureMade(x && x.state !== "rejected" ? x : null), () => setSureMade(null));
      return;
    }
    const b = books(), before = b.salary; b.salary = PS.mergeSalary(b.salary, rows); BookSync.dropMonths(b, before);
    let r = null; try { r = await saveBooks(null, b); } catch (e) { /* kept here */ }
    if (r && r.ok === false) { b.salary = before; return; }   // (saveBooks said why)
    setKept(true); setSure(false); setSaved(Date.now()); if (st && st.how === "manual") putDraft(month, null); say(rows.length + " employee" + (rows.length === 1 ? "" : "s") + " kept for " + PS.monLabel(month) + ".");
  };
  // by hand: a draft per month (review B1), so nothing typed is lost and nothing is asked: the month's own draft typed so
  // far, else the rows given (Change by hand on a month kept, from a sheet too), else the month's rows typed in and kept
  // with the books, else a blank row
  const draft = drafts[ym] || null;
  const putDraft = (m, d) => setDrafts((o) => { const n = Object.assign({}, o); if (d) n[m] = d; else delete n[m]; return n; });
  const typed = (d) => !!(d && d.t.some((x) => String(x.name || "").trim()));
  const keptDraft = (m, rows0) => { const r = rows0 || (keptMonths(books().salary).find((x) => x.ym === m) || {}).rows; return r && (rows0 || r.every((x) => x.src === "manual")) ? draftOf(r) : null; };
  const openManual = (m, rows0) => {
    const k = m || ym;
    if (!typed(drafts[k])) putDraft(k, keptDraft(k, rows0));
    setYm(k); setSt(null); setKept(false); setSaved(0); setSure(false); setManual(true);
  };
  // the month changed while typing: the rows typed go with it, unless that month has rows of its own (then they are shown,
  // and these stay with their month)
  const manualMonth = (m) => {
    if (!/^\d{6}$/.test(m) || m === ym) return;
    const cur = drafts[ym];
    if (!typed(drafts[m]) && typed(cur)) setDrafts((o) => { const n = Object.assign({}, o); n[m] = cur; delete n[ym]; return n; });
    else if (!typed(drafts[m])) putDraft(m, keptDraft(m) || (cur ? { heads: cur.heads, t: [{}] } : null));
    setYm(m);
  };
  const openKept = (m, r) => { setManual(false); setYm(m); setSure(false); setSaved(0); setSt({ step: "read", rows: r, skipped: [], how: "kept", rule: null }); setKept(true); };
  const kept0 = keptMonths(books().salary);
  // (review 9) the month of a sheet with no month column: picked on the start card (last month at first); a sheet read by
  // its saved rule is read again for the month picked
  const pickMonth = (v) => {
    const m = String(v || "").replace("-", ""); if (!/^\d{6}$/.test(m)) return;
    setYm(m); setKept(false); setSure(false);
    if (st && st.step === "read" && st.rule && st.grid && !(st.rule.map || {}).month && !(st.rule.map || {}).date) setSt(Object.assign({}, st, PS.apply(st.rule, st.grid, st.hi, { month: m })));
  };
  const once = month && (co.payrollJournal || {})[month];
  const opening = openFor(co.id) ? "" : books().cid === co.id && books().openFailed ? "These books could not be opened on this page: " + books().openFailed + ". Reload FinCom to try again." : "Opening " + (co.name || "the client") + "’s books…";
  const toggleOnce = () => { co.payrollJournal = Object.assign({}, co.payrollJournal); if (once) delete co.payrollJournal[month]; else co.payrollJournal[month] = { by: who(), at: new Date().toISOString() }; saveCo(co); kick((x) => x + 1); };
  // (next-fix-payroll-clear) where this month stands and what to do now, in words only: read from the page's state above,
  // it changes nothing (what is saved, and when, is exactly as before)
  const mon = PS.monLabel(month) || "the month";
  // (next-fix-payroll-flow) 1 Upload sheet, 2 Check (Keep with the books), 3 Settings (Save settings), 4 Post
  const setOk = settingsSaved(co) && !settingsNeed(co, rows, led, !!once).length;
  const [stepNow, lineNow] = st && st.step === "map" ? [1, st.busy ? "Reading the sheet’s columns…" : "Say which column is which, below, then press Save this layout."]
    : manual ? [1, "Type each employee’s salary, then press Use these."]
    : !rows ? [1, "Upload the month’s salary sheet, or press Enter by hand to type the salaries." + (kept0.length || opening ? "" : " No salaries are kept for this client yet.")]
    : !chk.ok ? [2, (st.how === "kept" ? "The salaries kept for " + mon : "These salaries") + ((chk.bad || []).length || !chk.adds ? " do not add up (see below)." : " cannot be kept as they are (see below).") + " Upload a corrected sheet, or " + (st.how === "kept" ? "change them by hand." : "press Enter by hand to type them.")]
    : !kept ? [2, sure && was.n > 0 ? mon + " already has salaries kept with the books. Press Replace them to keep these instead, or Cancel." : opening ? "Check the totals below." : "Check the totals below. Then press Keep with the books to save " + mon + "’s salaries."]
    : !setOk ? [3, mon + "’s salaries are kept with the books. " + (method ? "Check the settings for posting below, then press Save settings." : "Choose how this company books salary below, then press Save settings.")]
    : [4, mon + "’s salaries are kept and the settings saved. " + (method === "tally" && !once ? "Press Approve and post to Tally below." : "Make the journal below; it goes to Tally when approved.")];
  return <div className="pr" data-payroll="">
    <Steps now={stepNow} line={lineNow} />
    {(!st || st.step === "read") && <section className="pr-card pr-start" data-step-upload="">
      <span className="pr-title pr-title-in"><Num n={1} />Upload sheet</span>
      <label className={"btn small pr-file" + (manual || (rows && chk.ok) ? "" : " primary")}><Upload width={14} height={14} aria-hidden="true" />Salary sheet<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" data-sheet-in="" onChange={(ev) => { const f = (ev.target.files || [])[0]; ev.target.value = ""; take(f); }} /></label>
      {!manual && <label className="pr-inline pr-month" data-sheet-month="">Month <input type="month" value={ym.slice(0, 4) + "-" + ym.slice(4)} onChange={(ev) => pickMonth(ev.target.value)} aria-label="Month of the salary sheet" /></label>}
      {!manual && <button type="button" className="btn small" onClick={() => openManual()} data-manual="">Enter by hand</button>}
      <button type="button" className="linkbtn" data-rules-open="" aria-expanded={showRules} onClick={() => setShowRules(!showRules)}>{liveRules(co).length} saved layout{liveRules(co).length === 1 ? "" : "s"}</button>
      {showRules && <Rules co={co} remapId={remapId} onRemap={(r) => { setRemapId(r.id); say("Upload a salary sheet of the layout “" + r.name + "”: its saved columns are shown on it to change and save."); }} onDone={() => kick((x) => x + 1)} />}
    </section>}
    {st && st.step === "map" && (st.busy ? <section className="pr-card"><p className="pr-line note">Reading the columns…</p></section> : <MapStep st={st} setSt={setSt} co={co} onAi={() => askAi(st)} />)}
    {manual && <Manual ym={ym} setYm={manualMonth} draft={draft} setDraft={(d) => putDraft(ym, d)} onCancel={() => setManual(false)}
      onDone={(r) => { setManual(false); setSt({ step: "read", rows: r, skipped: [], how: "manual", rule: null }); }} />}
    {rows && <Summary from={st.from} added={st.added} sheetNote={st.sheetNote} onRepick={st.onRepick} onRemap={st.rule && st.grid && (st.how === "rule" || st.how === "saved") ? () => setSt(Object.assign({}, st, { step: "map", mapping: PS.ruleMapping(st.rule, st.head), remapOf: st.rule })) : null} rows={rows} chk={chk} how={st.how} rule={st.rule} twin={twin} onTwin={useTwin} onKeep={keep} kept={kept} method={method} made={made} skipped={st.skipped} opening={opening} />}
    {rows && sure && was.n > 0 && <p className="pr-line pr-warn" data-replace-warn="">{PS.monLabel(was.months[0] || month)} already has {was.n} employee{was.n === 1 ? "" : "s"} kept with the books{was.tax ? ", " + was.tax + " of them with 24Q’s figures" : ""}. Keeping this sheet replaces them.{sureMade ? madeWords(sureMade, method === "tally" && !once ? "Tally Payroll entry" : "journal", month) : ""}{was.tax ? " " + was.carried.length + " employee" + (was.carried.length === 1 ? "" : "s") + " carry over their exemptions, deductions, regime and PAN (matched by code, PAN or name)" + (was.missed.length ? "; not carried over, as this sheet has no one of the same code, PAN or name: " + was.missed.slice(0, 8).join(", ") + (was.missed.length > 8 ? " and " + (was.missed.length - 8) + " more" : "") : "") + "." : ""} <button type="button" className="btn small" disabled={sureMade === undefined || !!opening} onClick={keep} data-keep-sure="">Replace them</button>{opening && <span className="note" data-opening="" role="status"> {opening}</span>} <button type="button" className="linkbtn" onClick={() => setSure(false)}>Cancel</button></p>}
    {/* steps 3 and 4: the settings for posting (always: the method is chosen here) and the entry for Tally */}
    <div className="pr-flow" data-preview={rows && chk.ok && method ? (method === "tally" && !once ? "tally" : "journal") : undefined}>
      <Settings co={co} rows={rows && chk.ok ? rows : null} ledgers={led} now={stepNow} once={!!once} onChange={() => kick((x) => x + 1)}>
        {rows && chk.ok && method === "tally" && !once && <TallySettings co={co} rows={rows} ledgers={led} onChange={() => kick((x) => x + 1)} />}
        {rows && chk.ok && method && (method === "journal" || once) && <JournalSettings co={co} rows={rows} ledgers={led} onChange={() => kick((x) => x + 1)} />}
      </Settings>
      {rows && kept && chk.ok && method && month && cloudOn() && canWrite() && <MakeNow co={co} ym={month} tally={method === "tally" && !once} saved={saved} now={stepNow} onState={(m, fresh) => { setMade(m); if (fresh) setTick((x) => x + 1); }} />}
      {rows && chk.ok && method && (method === "tally" && !once ? <TallyPreview co={co} rows={rows} ledgers={led} onJournal={toggleOnce} kept={kept} tick={tick} now={stepNow} onChange={() => kick((x) => x + 1)} onUpdated={(m) => { const x = keptMonths(books().salary).find((k) => k.ym === m); if (x) openKept(m, x.rows); }} />
        : <JournalPreview co={co} rows={rows} ledgers={led} asOnce={method === "tally" && !!once} />)}
      {rows && chk.ok && method === "tally" && once && owner() && <p className="pr-line"><button type="button" className="linkbtn" onClick={toggleOnce}>Post as Tally Payroll instead</button></p>}
      {rows && chk.ok && !method && <p className="pr-line note">Choose how this company books salary (step 3) to see the entry.</p>}
    </div>
    {kept0.length > 0 && !manual && !(st && st.step === "map") && <KeptMonths list={kept0} onOpen={openKept} onEdit={(m, r) => openManual(m, r)} />}
  </div>;
}
