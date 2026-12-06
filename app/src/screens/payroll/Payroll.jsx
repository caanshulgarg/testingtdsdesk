// Payroll (next-payroll, docs/PAYROLL.md): a client's salary for a month, from any salary sheet or typed in, posted the way
// the company books salary. A lazy chunk of its own (Books.jsx, books:payroll).
//   1. How does this company book salary? Journal or Tally Payroll (the owner's choice; unset: FinCom's reading of the
//      books, to confirm)
//   2. The sheet: a layout seen before is read by its saved rule (no AI); a new or changed one is studied once by FinCom's
//      AI (the header and at most 3 masked rows), the owner confirms the mapping, it is saved as the client's rule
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
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Check, AlertTriangle, Sparkles, ScrollText, Upload, PencilLine } from "lucide-react";
import * as PS from "../../lib/payrollSheet.js";
import * as TP from "../../lib/tallyPayroll.js";
import * as TPost from "../../lib/payrollPost.js";
import PostedSay from "./PostedSay.jsx";
import { partsIn, tpPartNo } from "../../../../server/_shared/tpparts.js";
import Steps from "./Steps.jsx";
import { payrollOne } from "../../../../server/_shared/dailyjournals.js";
import { voucherId } from "../../../../server/_shared/dailytrust.js";
import { inputOf, payrollNowCall, UPDATED } from "../daily/again.js";
import { beingApproved } from "../daily/data.js";
import "./payroll.css";
/* global S, CO, Store, saveBooks, openBooks, toast, Payroll, whoAmI, Cloud, navHome, goSettings, goClient, Drafts, LocalOwner, booksPlaceholder, booksAsOf, BookSync */

const rs = PS.inr;
const say = (m) => { try { toast(m); } catch (e) { /* no toast here */ } };
const owner = () => { try { const r = S.account && S.account.me && S.account.me.role; return r === "owner" || !r; } catch (e) { return false; } };
const canWrite = () => { try { const r = S.account && S.account.me && S.account.me.role; return r === "owner" || r === "staff" || !r; } catch (e) { return false; } };
const cloudOn = () => { try { return typeof Cloud === "object" && Cloud.on(); } catch (e) { return false; } };
const who = () => { try { return typeof whoAmI === "function" ? whoAmI() : ""; } catch (e) { return ""; } };
const saveCo = (co) => { try { Store.saveCompany(co); } catch (e) { /* kept on this page */ } };
// India's month now (the running month); curYm is the month before it, the sheet's month at first
const nowYm = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7).replace("-", "");
// (review) the 1st first: on the 29th-31st, the month before would otherwise roll over (31-Dec gave Dec, 30-Mar gave Mar)
const curYm = () => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const books = () => (typeof S === "object" && S.books) || {};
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

// ---------------------------------------------------------------- 1. the method (step 4: how salary goes into Tally)
// (next-fix-payroll-clear) asked in plain words, where it is needed (after the month's salaries); the bookkeeping behind
// "What this means"; the person who set it, never a computer
const WAY = { journal: "One journal", tally: "Tally Payroll" };
function Method({ co, onChange, primary }) {
  const set = PS.methodOf(co), det = useMemo(() => PS.detectMethod(books()), [co.id]), [, kick] = useState(0);
  const pick = (value, from) => { if (!owner()) return; co.payrollMethod = { value, by: who(), at: new Date().toISOString(), from }; saveCo(co); kick((x) => x + 1); onChange && onChange(); };
  const by = set && co.payrollMethod.by && !/computer/i.test(co.payrollMethod.by) ? co.payrollMethod.by : "";
  return <section className="pr-card" data-method={set || "unset"}>
    <div className="pr-q">How should salary go into Tally?</div>
    <div className="pr-seg" role="radiogroup" aria-label="How salary goes into Tally">
      {["journal", "tally"].map((v) => <button key={v} type="button" role="radio" aria-checked={set === v} disabled={!owner()} className={"pr-segb" + (set === v ? " on" : "")} onClick={() => pick(v, "set")} data-pick={v}>{WAY[v]}</button>)}
    </div>
    {!owner() && <p className="pr-line note" data-owner-only="">Only the owner changes this.</p>}
    {!set && det.value && <p className="pr-line" data-detected={det.value}>FinCom sees <b>{WAY[det.value]}</b> in the books: {det.why}.
      {owner() && <> <button type="button" className={primary ? "btn small primary" : "linkbtn"} onClick={() => pick(det.value, "detected")} data-confirm="">Use {WAY[det.value]}</button></>}</p>}
    {!set && !det.value && owner() && <p className="pr-line note">Pick one. FinCom posts every month this way.</p>}
    <More label="What this means" id="method">
      <p className="note"><b>One journal</b>: one journal entry a month. Salary is debited; TDS, PT, PF, ESI and Salary payable are credited. FinCom makes it; it goes to Tally when you approve it.</p>
      <p className="note"><b>Tally Payroll</b>: one Tally payroll voucher a month (100 employees a voucher at most), each employee with their pay heads, the net to salary payable. You approve it on this page.</p>
      {by && <p className="note">Set by {by}{co.payrollMethod.from === "detected" ? ", as FinCom read the books" : ""}.</p>}
    </More>
  </section>;
}

// ---------------------------------------------------------------- 2. the mapping to confirm (a new layout)
const OPTS = [["", "Not used"]].concat(PS.FIELDS, [["earn", "Earning head"], ["ded", "Other deduction"]]);
function fieldOf(m, n) { if (m.earn.includes(n)) return "earn"; if (m.ded.includes(n)) return "ded"; return Object.keys(m.map).find((f) => m.map[f] === n) || ""; }
function setField(m, n, f) {
  const x = { map: Object.assign({}, m.map), earn: m.earn.filter((c) => c !== n), ded: m.ded.filter((c) => c !== n), why: m.why || {}, ai: m.ai };
  Object.keys(x.map).forEach((k) => { if (x.map[k] === n || k === f) delete x.map[k]; });
  if (f === "earn") x.earn.push(n); else if (f === "ded") x.ded.push(n); else if (f) x.map[f] = n;
  return x;
}
function MapStep({ st, setSt, co }) {
  const head = st.head, names = head.map(PS.norm), first = st.grid.slice(st.hi + 1).find((r) => (r || []).some((c) => String(c).trim())) || [];
  const m = st.mapping, probs = PS.mappingProblems(m, { month: st.month });
  const save = () => {
    if (probs.length) { say(probs[0]); return; }
    const rule = PS.makeRule(head, st.sheet, m, { by: who(), name: st.file });
    co.payrollFormats = (co.payrollFormats || []).concat([rule]); saveCo(co);
    setSt(Object.assign({}, st, PS.apply(rule, st.grid, st.hi, { month: st.month }), { step: "read", rule, how: "saved" }));
  };
  return <section className="pr-card" data-step="map">
    <div className="pr-title"><Sparkles width={15} height={15} aria-hidden="true" />FinCom has not seen this sheet before. Check what each column is.</div>
    <p className="pr-line note" data-map-how="">{st.aiErr ? "Matched by the column names." : "Matched by FinCom’s AI."} FinCom remembers this for the next sheet like it.</p>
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
    <div className="pr-acts"><button type="button" className="btn small primary" disabled={probs.length > 0} onClick={save} data-save-rule="">Save and read the sheet</button>
      <button type="button" className="linkbtn" onClick={() => setSt(null)}>Cancel</button></div>
    {st.sent && <More label="What the AI saw" id="ai-saw"><p className="note">The header and {st.sent ? st.sent.rows.length : 0} rows, names, PANs and codes masked. Saved as a rule, this layout is read without AI next time.</p>
      <pre className="pr-pre">{JSON.stringify(st.sent.head) + "\n" + st.sent.rows.map((r) => JSON.stringify(r)).join("\n")}</pre></More>}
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
const nextWords = (ym, method) => ym > curYm() ? "Saved. Daily Check makes its " + (method === "tally" ? "Tally Payroll entry" : "journal") + " after " + PS.monLabel(ym) + " ends."
  : method === "tally" ? "Saved. Tonight’s Daily Check checks it; then approve it here." : "Saved. Tonight’s Daily Check makes this journal; approve it tomorrow on Daily Check › Entries.";
// (next-fix-payroll-clear) the month's salaries: one title, where they came from, the one button (Save <month> salaries);
// what comes next is said once, on the path at the top of the page
const fromWords = (how, rule, rows) => how === "manual" || (how === "kept" && rows.every((r) => r.src === "manual")) ? "typed in" : how === "kept" ? "from a sheet" : how === "rule" ? "read the way FinCom remembers this sheet" + (rule ? " (“" + rule.name + "”)" : "") : rule ? "from “" + rule.name + "”" : "from the sheet";
function Summary({ rows, chk, how, rule, onKeep, kept, skipped, wait }) {
  const ym = chk.months[0] || "", left = PS.skippedWords(skipped), mon = PS.monLabel(ym);
  return <section className="pr-card" data-step="read" data-how={how}>
    <div className="pr-title">{how === "rule" ? <ScrollText width={15} height={15} aria-hidden="true" /> : <Check width={15} height={15} aria-hidden="true" />}
      {mon ? mon + " salaries" : "Salaries"} <span className="pr-from">· {fromWords(how, rule, rows)}</span>{kept && <span className="pr-chip ok" data-saved="">Saved</span>}</div>
    <p className="pr-line">{rows.length} employee{rows.length === 1 ? "" : "s"} · gross <b>{rs(chk.tot.gross)}</b> · net <b>{rs(chk.tot.net)}</b> <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length ? chk.bad.length + " do" + (chk.bad.length === 1 ? "es" : "") + " not add up" : chk.months.length > 1 ? "More than one month" : "Does not add up"}</Ok></p>
    {chk.bad.slice(0, 3).map((b, i) => <p key={i} className="pr-line bad">{b.name}: {b.why.join("; ")}</p>)}
    {chk.bad.length > 3 && <p className="pr-line bad">and {chk.bad.length - 3} more (Employees, below).</p>}
    {left && <p className="pr-line note" data-left-out="">{left}</p>}
    <More label="Employees" id="employees"><Employees rows={rows} chk={chk} />
      {chk.tot.pfEr || chk.tot.esiEr ? <p className="note">Employer’s PF {rs(chk.tot.pfEr)} and ESI {rs(chk.tot.esiEr)}: not in the employee’s pay.</p> : null}</More>
    {/* (review 5) the books still opening: the step line says so; the button waits, greyed (could not be opened: the line's Try again) */}
    {onKeep && !kept && wait === "opening" && <div className="pr-acts"><button type="button" className="btn small" disabled data-opening=""><span className="pr-spin" aria-hidden="true" />{"Save " + (mon || "the") + " salaries"}</button></div>}
    {!kept && wait === "saving" && <div className="pr-acts"><button type="button" className="btn small" disabled data-saving=""><span className="pr-spin" aria-hidden="true" />{"Saving " + (mon || "the") + " salaries…"}</button></div>}
    {onKeep && !kept && !wait && <div className="pr-acts"><button type="button" className={"btn small" + (chk.ok ? " primary" : "")} disabled={!chk.ok} onClick={onKeep} data-keep="">{"Save " + (mon || "the") + " salaries"}</button>
      {!chk.ok && <span className="note" data-why-off="">Saved once every employee adds up.</span>}</div>}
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
    <div className="pr-title"><PencilLine width={15} height={15} aria-hidden="true" />Type in salaries · <label className="pr-inline">Month <input type="month" value={ym.slice(0, 4) + "-" + ym.slice(4)} onChange={(ev) => setYm(ev.target.value.replace("-", ""))} /></label></div>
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
    <p className="pr-line">Gross <b>{rs(chk.tot.gross)}</b> = net {rs(chk.tot.net)} + deductions {rs(chk.tot.gross - chk.tot.net)} {live.length > 0 && <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length ? chk.bad.length + " do" + (chk.bad.length === 1 ? "es" : "") + " not add up" : "Does not add up"}</Ok>}</p>
    {chk.bad.slice(0, 5).map((b, i) => <p key={i} className="pr-line bad" data-row-why="">{b.name || "A row with no name"}: {b.why.join("; ")}</p>)}
    <div className="pr-acts"><button type="button" className="btn small" onClick={() => setT(t.concat([{}]))} data-add-row="">Add employee</button>
      <span className="pr-inline"><input aria-label="New column" placeholder="Add a column (Bonus)" value={nh} onChange={(ev) => setNh(ev.target.value)} />
        {nh.trim() && <><button type="button" className="linkbtn" onClick={() => { setHeads({ earn: heads.earn.concat([nh.trim()]), ded: heads.ded }); setNh(""); }} data-add-earn="">As earning</button>
        <button type="button" className="linkbtn" onClick={() => { setHeads({ earn: heads.earn, ded: heads.ded.concat([nh.trim()]) }); setNh(""); }} data-add-ded="">As deduction</button></>}</span>
      <button type="button" className="btn small primary" disabled={!chk.ok} onClick={() => onDone(live)} data-manual-done="">Use these salaries</button>
      {!chk.ok && <span className="note" data-why-off="">{live.length ? "Fix the rows above first." : "Type at least one employee first."}</span>}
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
  try { return inputOf(co.id, { ledgers }); } catch (e) { return { books: books(), ledgers, picks: {}, picksOut: {}, drafts: [], closed: [] }; }
}
// (review 5) the month's salary already booked in Tally by another entry (by hand, no FinCom id): Daily Check makes nothing
// for it (payrollOne: the same gross booked). That entry, or null. Worked out again only when the books or rows change
const HB = { k: null, v: null };
function handBooked(co, rows, ledgers) {
  const b = books(), k = [b.vouchers, rows, ledgers, co.id];
  if (HB.k && HB.k.every((x, i) => x === k[i])) return HB.v;
  let v = null;
  try {
    const br = PS.builderRows(rows), ym = (rows[0] || {}).month || "";
    if (br.rows && /^\d{6}$/.test(ym)) {
      const inp = inputFor(co, ledgers);
      // nothing to make with the books as they are, and an entry made with no entries in the books: the books' own salary
      if (!payrollOne(ym, br.rows, inp)) {
        const e = payrollOne(ym, br.rows, Object.assign({}, inp, { books: Object.assign({}, inp.books, { vouchers: [] }) }));
        const sal = e && e.entry ? (e.entry.voucher.lines.find((l) => l.dr) || {}).ledger : "";
        const n = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(4), 1)), to = n.getUTCFullYear() + String(n.getUTCMonth() + 1).padStart(2, "0") + "10";
        if (sal) v = (b.vouchers || []).filter((x) => x && !x.cancel && !x.opt && String(x.date) >= ym + "01" && String(x.date) <= to && (x.ent || []).some((l) => l.l === sal && Number(l.a) < 0)).sort((x, y) => String(x.date).localeCompare(String(y.date)))[0] || null;
      }
    }
  } catch (e) { v = null; }
  HB.k = k; HB.v = v; return v;
}
function JournalPreview({ co, rows, ledgers, asOnce }) {
  const br = PS.builderRows(rows), ym = (rows[0] || {}).month || "", bk = books(), mine = bk.cid === co.id && !bk.loading;
  const res = useMemo(() => br.rows && mine ? payrollOne(ym, br.rows, inputFor(co, ledgers)) : null, [rows, ledgers, mine]);
  // (review 5) only from this client's books, fully open (FinCom's journal id has no client in it): until then the line at
  // the top says where the month stands, and nothing here
  if (!mine) return null;
  const e = res && res.entry, why = br.why || (res ? (res.finding.facts.title || "").replace(/^Payroll [A-Za-z]+ \d{4}: /, "") : "Already in the books or approved.");
  // (30-Nov-2026) the month's journal in Tally (FinCom's id in it), then the salary kept changed: the difference said
  const inT = !res && ym ? ((books().vouchers || []).find((v) => v && !v.cancel && !v.opt && String(v.narr || "").includes("TDSDesk:" + voucherId("payroll:" + ym))) || null) : null;
  const after = inT ? TPost.journalAfterWords(inT, rows.reduce((s, r) => s + (Number(r.gross) || 0), 0), rows.length, PS.monLabel(ym)) : "";
  return <section className="pr-card" data-preview="journal">
    <div className="pr-title">Payroll journal · {e ? e.voucher.date.slice(6) + "-" + PS.monLabel(ym).slice(0, 3) : PS.monLabel(ym)} {e && <b className="pr-amt">{rs(e.voucher.lines.reduce((s, l) => s + (l.dr || 0), 0))}</b>} {asOnce && <span className="pr-chip warn">As a journal this month</span>}</div>
    {e ? <><Lines lines={e.voucher.lines} />
      <More label={e.checks.filter((c) => c.ok).length + " checks passed"} id="checks"><p className="note">{e.checks.map((c) => c.k).join(" · ")}</p><p className="note">{e.voucher.narration}</p></More></>
      : <p className="pr-line bad" data-why="">{inT ? "Posted to Tally (" + PS.monLabel(ym) + ", " + rows.length + " employee" + (rows.length === 1 ? "" : "s") + " on the sheet)." : why}</p>}
    {after && <p className="pr-line bad" data-after-post="">{after}</p>}
  </section>;
}
function Proof({ res, title }) {
  const parts = res.proof || [];
  return <div className={"pr-proof " + (res.ok ? "ok" : "bad")} data-proof={res.ok ? "ok" : "bad"} role="status">
    <p className="pr-line">{res.ok ? <Check width={14} height={14} aria-hidden="true" /> : <AlertTriangle width={14} height={14} aria-hidden="true" />} <b>{title || (res.ok ? "Posted to Tally" : "Not posted")}</b></p>
    {parts.map((r) => <p key={r.id} className="pr-line" data-part={r.id}>{r.words}</p>)}
    {!parts.length && <p className="pr-line">{res.why}</p>}
    {(res.problems || []).length > 1 && <ul className="pr-list">{res.problems.map((w, i) => <li key={i}>{w}.</li>)}</ul>}
  </div>;
}
// saved (review 6 #8): the rows on screen are the month's saved salaries (Approve posts the entry made from those, never a
// sheet not saved); booksSay (review 6 #4/#5): Tally's books, read since, say otherwise than Approve's proof, or the salaries
// now differ from what was posted (the line at the top says what, once): the proof is not shown as "Posted to Tally"
function TallyPreview({ co, rows, ledgers, onJournal, tick, onUpdated, onPosted, onChange, onProof, saved, booksSay }) {
  const pd = payData(), heads = pd.heads || {}, [, kick] = useState(0);
  const ym = (rows[0] || {}).month || "";
  const [ent, setEnt] = useState(undefined), [busy, setBusy] = useState(""), [res, setRes] = useState(null), [setup, setSetup] = useState(undefined), [past, setPast] = useState([]);
  useEffect(() => { let on = true; setEnt(undefined); TPost.loadEntry(co.id, ym).then((x) => on && setEnt(x)); return () => { on = false; }; }, [co.id, ym, res, tick]);
  useEffect(() => { let on = true; TPost.setupLink().then((x) => on && setSetup(x)); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; if (ent && ent.state === "approved") import("../../lib/asstEntries.js").then((A) => TPost.proofOf(co.id, ym, A)).then((x) => on && setPast(x || [])).catch(() => {}); return () => { on = false; }; }, [ent && ent.state]);
  // (review M-B) the page says "Posted to Tally" only when Tally has every part: the proof, or Approve's own
  useEffect(() => { if (onProof) onProof(res && res.ok ? res.proof || [] : past); }, [past, res]);
  const ev = (ent && ent.voucher) || {};
  const p = TPost.prepare({ co, ym, rows, date: TPost.lastDay(ym), pay: pd, ledgers, books: books(), payable: ev.kind === "tallyPayroll" ? ev.party : "" });
  const pick = (k, v) => { co.payHeadPlan = Object.assign({}, co.payHeadPlan, { [k]: v }); saveCo(co); kick((x) => x + 1); onChange && onChange(); };
  // (review 3) the salary payable ledger and the payroll voucher type, kept on the client as its other settings are
  const setCo = (k, v) => { if (v) co[k] = v; else delete co[k]; saveCo(co); kick((x) => x + 1); onChange && onChange(); };
  const types = TPost.vchTypesOf(pd, books()), payables = ledgers.filter((l) => /payable|salar|outstanding|due/i.test(l));
  const br = TPost.postingBridge(co), brOk = TPost.bridgeOk(br.version), cloud = cloudOn();
  const going = ent && ent.state === "approving" && Date.now() - Date.parse(ent.updated_at || 0) < 30 * 60000;
  // (re-review 3) the night's findings are read by Approve itself (the owner's ledger picks), as Daily Check passes them;
  // (re-review 4) accept: the parts in Tally taken as they are, the rest posted
  const approve = async (accept) => {
    setBusy("Checking again…"); setRes(null);
    let r;
    try { r = await TPost.approveTallyPayroll(ent, { co, accept: accept === true, seen: accept === true ? undefined : p.vouchers.map(TP.payrollVoucherXml), progress: (v, pj) => setBusy((v.parts > 1 ? "Part " + v.part + " of " + v.parts + ": " : "") + ((pj && pj.message) || "Posting…")) }); }
    catch (x) { r = { ok: false, why: String((x && x.message) || x) }; }
    setBusy(""); setRes(r); say(r.ok ? r.words : r.why); if (r.ok && onPosted) onPosted();
    // (review 3) the running month's entry made again from the salary kept now: the sheet shown is the one kept
    if (!r.ok && r.why === UPDATED && onUpdated) onUpdated(ym);
  };
  const net = p.vouchers.reduce((s, v) => s + v.net, 0), done = (ent && ent.state === "approved") || (res && res.ok);
  const needP = (past[0] && Number(past[0].parts)) || p.vouchers.length, pastIn = needP > 0 && past.length >= needP && past.every((r) => r && r.ok && !r.unconfirmed);
  return <section className="pr-card" data-preview="tally">
    <div className="pr-title">Tally Payroll voucher · {PS.monLabel(ym)} {p.vouchers.length > 0 && <b className="pr-amt">{rs(net)}</b>} <span className={"pr-chip " + (done ? "ok" : p.problems.length || p.missing.length ? "bad" : "warn")} data-state="">{done ? "Approved" : p.problems.length || p.missing.length ? "Check first" : "To approve"}</span></div>
    {(() => { const pickers = <div className="pr-heads" data-tp-settings="">
      <label className="pr-hp">Salary payable ledger <select value={co.payrollPayable && ledgers.includes(co.payrollPayable) ? co.payrollPayable : ""} disabled={!canWrite()} onChange={(ev2) => setCo("payrollPayable", ev2.target.value)} aria-label="Salary payable ledger" data-pick-payable="">
        <option value="">{p.payable ? "As FinCom finds it (" + p.payable + ")" : "Pick the ledger"}</option>{(payables.length ? payables : ledgers).map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
      <label className="pr-hp">Voucher type <select value={co.payrollVchType || ""} disabled={!canWrite()} onChange={(ev2) => setCo("payrollVchType", ev2.target.value === "Payroll" ? "" : ev2.target.value)} aria-label="Payroll voucher type" data-pick-vchtype="">
        {types.map((t) => <option key={t} value={t === "Payroll" ? "" : t}>{t}</option>)}</select></label>
    </div>;
      // (next-fix-payroll-clear) FinCom found the salary payable ledger itself: the two pickers wait behind "Ledger and voucher type"
      return p.payable ? <More label={"Ledger and voucher type: " + p.payable + " · " + (co.payrollVchType || "Payroll")} id="tp-settings">{pickers}</More> : pickers; })()}
    {p.missing.length > 0 && <div className="pr-heads">{p.missing.map((k) => <label key={k} className="pr-hp">{TP.keyWords(k)} → <select value={p.plan[k] || ""} onChange={(ev) => pick(k, ev.target.value)} aria-label={"Tally pay head for " + TP.keyWords(k)}>
      <option value="">Pick the pay head</option>{Object.keys(heads).map((h) => <option key={h} value={h}>{h}</option>)}</select></label>)}</div>}
    {/* (next-fix-payroll-clear) a pay head still to pick makes every employee's figures differ: the one thing to do is said, the rest waits behind a "More" */}
    {p.missing.length > 0 && <p className="pr-line" data-pick-first="">Pick the Tally pay head for {p.missing.map((k) => TP.keyWords(k)).join(", ")}, above. FinCom then checks every employee again.</p>}
    {p.problems.length > 0 && (p.missing.length > 0 ? <More label={"What Tally would say now (" + p.problems.length + ")"} id="tp-need"><ul className="pr-list" data-need="">{p.problems.map((w, i) => <li key={i}>{w}.</li>)}</ul></More>
      : <div className="pr-need" data-need=""><p className="pr-line bad"><b>Before posting</b>, Tally needs:</p><ul className="pr-list">{p.problems.map((w, i) => <li key={i}>{w}.</li>)}</ul></div>)}
    {p.vouchers.map((v) => <div key={v.id} className="pr-vch" data-voucher={v.id}>
      <p className="pr-line">{v.parts > 1 ? "Part " + v.part + " of " + v.parts + " · " : ""}{v.employees.length} employee{v.employees.length === 1 ? "" : "s"} · net {rs(v.net)} to <b>{v.payable}</b></p>
      <More label="Employees and pay heads" id={"emp-" + v.id}>{v.employees.map((e) => <div key={e.name} className="pr-emp"><b>{e.name}</b> <span className="note">{e.heads.map((h) => h.head + " " + rs(Math.abs(h.amount)) + (h.earn ? "" : " (ded.)")).join(" · ")}</span> <span className="pr-amt">{rs(-e.amount)}</span></div>)}</More>
      <More label="Tally XML" id={"xml-" + v.id}><pre className="pr-pre" data-xml="">{TP.payrollVoucherXml(v)}</pre>
        <p className="note">One payroll voucher, Create only, in a posting of its own. FinCom creates no employee or pay head.</p></More>
    </div>)}
    <p className="pr-line note" data-employer-note="">The employer’s PF and ESI are not in this voucher: book them in Tally separately, as now.</p>
    {res && (!res.ok && res.why === UPDATED ? <p className="pr-line" data-updated=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> {res.why}</p> : <Proof res={res} />)}
    {res && res.why !== UPDATED && <p className="pr-line" data-account="">{TPost.accountWords(rows.length, res)}</p>}
    {res && res.stuck && res.canAccept && canWrite() && saved && <div className="pr-acts"><button type="button" className="btn small" disabled={!!busy} onClick={() => approve(true)} data-accept-part="">Accept what is in Tally and post the rest</button></div>}
    {/* (review 5) "Posted to Tally" only when Tally has every part, each one posted and confirmed; else the parts as they stand */}
    {!res && past.length > 0 && !booksSay && <Proof res={{ ok: pastIn, proof: past }} title={pastIn ? "" : past.length >= needP && past.every((r) => r && r.ok) ? "Not confirmed in Tally yet" : needP <= 1 || !past.some((r) => r && r.ok && !r.unconfirmed) ? "Not in Tally" : "Not all in Tally yet"} />}
    {!res && past.length > 0 && !booksSay && (pastIn ? <PostedSay total={rows.length} past={past} now={p.vouchers} label={PS.monLabel(ym)} /> : <p className="pr-line" data-account="">{TPost.accountWords(rows.length, { ok: false, proof: past }, { open: true })}</p>)}
    {/* (next-fix-payroll-clear) one version said, no warning sign, and never the computer's name or its Windows login (br.where) */}
    {!done && p.vouchers.length > 0 && (!brOk ? <p className="pr-line pr-install" data-install="">Tally Payroll is posted by FinCom Bridge {TPost.NEED} or newer{br.version ? "; the posting computer has " + br.version : ""}.{" "}
        {/* (review 7 #4) the one primary only once the salaries are saved (step 4): before that, Save is */}
        {setup ? <a className={"btn small" + (cloud && saved ? " primary" : "")} href={setup.href} download={setup.file} data-bridge-download="">Download FinCom Bridge {setup.version}</a> : <span className="note">Download it on the Tally page.</span>}</p>
      : !cloud ? null
      : ent === undefined ? <p className="pr-line note">Reading…</p>
      : !ent ? null
      // (review 6 #7) held by Daily Check: its question is answered first (the line at the top says where); (#6) being
      // approved now: said there, once
      : ent.state === "held" || (going && !busy) ? null
      // (review 6 #8) salaries on screen not saved: nothing to approve until they are
      : !saved ? <p className="pr-line note" data-approve-wait="">Save these salaries first. The entry is then made again from them.</p>
      : <div className="pr-acts"><button type="button" className="btn small primary" disabled={!!busy || !canWrite()} onClick={() => approve(false)} data-approve="">{busy ? "Posting…" : "Approve and post to Tally"}</button>
        {busy ? <span className="note" data-busy="">{busy}</span> : <span className="note">{canWrite() ? "FinCom checks it again first." : "Only the owner or staff can approve."}</span>}</div>)}
    {owner() && !done && <div className="pr-acts"><button type="button" className="linkbtn" onClick={onJournal} data-journal-once="">Post as a journal this month</button></div>}
  </section>;
}

// ---------------------------------------------------------------- 5. make the journal now
const LIVE = "ready,held,approving,approved,rejected";
async function madeOf(cid, ym) {
  try { const r = await Cloud.api("night_entries?select=id,state,updated_at,decided_at&client_id=eq." + encodeURIComponent(cid) + "&source=eq.payroll&dedupe=eq." + encodeURIComponent(TPost.dedupeOf(ym)) + "&state=in.(" + LIVE + ")&limit=1"); return (r || [])[0] || null; }
  catch (e) { return undefined; }
}
const openDaily = (tab, id) => { try { S.dcTab = tab; S.dcOpen = id || ""; if (typeof navHome === "function") navHome("daily"); } catch (e) { /* stays here */ } };
function MakeNow({ co, ym, tally, onState, saved, held, ex0 }) {
  const [ex, setEx] = useState(ex0 || null), [busy, setBusy] = useState(false), [said, setSaid] = useState(null), [auto, setAuto] = useState(false);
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
  // (review low 4) the entry as the page read it (one read on open): the page mounts this card again for another month, method or save
  useEffect(() => { const x = ex0 || null; onState(!!x);
    if (saved && running && x && (x.state === "ready" || x.state === "held") && canWrite()) make(true); }, []);
  if (ym > nowYm()) return null;
  const k = said ? said.kind : ex ? "already" : "";
  const state = (said && said.state) || (ex && ex.state) || "";
  // (re-review 1) the running month, still ready or held: made again from the salary kept now (the same entry, new figures)
  const again = running && (state === "ready" || state === "held") && canWrite() && <> <button type="button" className="linkbtn" disabled={busy} onClick={make} data-make-again="">{busy ? "Making…" : "Make the " + what + " now again"}</button></>;
  const youLink = <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Needs you</button>;
  // (review 6 #6/#7, low 10a) where the entry stands, and where to approve it, is said once: on the line at the top of the
  // page (one state, one button there). This card says only what it did itself (made, updated), and offers making it again
  if (k === "already" && !again && !auto) return null;
  return <section className="pr-card" data-make-now-card="">
    {auto ? <p className="pr-line note" data-now-busy="">Updating the {what} for {label} with the new figures…</p>
      : (k === "updated" || k === "made") && said.auto ? <p className="pr-line" data-now-said=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> <b>The {what} for {label} is updated with the new figures.</b></p>
      : k === "made" || k === "updated" ? <p className="pr-line" data-now-said=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> <b>{k === "updated" ? "Made again from the salary kept now." : "Made."}</b> It goes to Tally only when you approve it.{said.running ? " " + said.words : ""}{again}</p>
      : k === "already" ? <p className="pr-line" data-now-said="">{again}</p>
      : k === "you" ? <p className="pr-line" data-now-said="">{said.words} It is on Daily Check › Needs you. <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Daily Check</button></p>
      : k === "kept" && said.client ? <p className="pr-line" data-now-said="">{said.words || "Waiting for the client’s answer for " + label + " on Daily Check › From clients."} <button type="button" className="linkbtn" onClick={() => openDaily("clients")} data-now-clients="">Open From clients</button></p>
      : k === "kept" ? <p className="pr-line" data-now-said="">{said.words || "Daily Check needs you for " + label + "."} {youLink}</p>
      : <>
        {/* (next-fix-payroll-clear, review M1) the bridge too old or a pay head to pick: offered, not primary, with what to do first */}
        <div className="pr-acts"><button type="button" className={"btn small" + (held ? "" : " primary")} disabled={busy || !canWrite()} onClick={make} data-make-now="" data-held={held ? "" : undefined}>{busy ? "Making…" : "Make the " + what + " now"}</button>
          <span className="note">{held ? held : running ? label + " isn’t over yet. The " + what + " is made from the salary kept now." : "Daily Check would make it tonight. Make it now to approve it today."}</span></div>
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
    <div className="pr-title"><Check width={15} height={15} aria-hidden="true" />Months saved</div>
    {shown.map(({ ym, rows }) => { const g = rows.reduce((s, r) => s + (Number(r.gross) || 0), 0), hand = rows.every((r) => r.src === "manual");
      return <p className="pr-line pr-kept" key={ym} data-kept={ym}><b>{PS.monLabel(ym)}</b> · {rows.length} employee{rows.length === 1 ? "" : "s"} · gross {rs(g)} · {hand ? "typed in" : "from a sheet"}{" "}
        <button type="button" className="linkbtn" onClick={() => onOpen(ym, rows)} data-kept-open={ym}>Open</button>{" "}
        <button type="button" className="linkbtn" onClick={() => onEdit(ym, rows)} data-kept-edit={ym}>Edit</button></p>; })}
    {list.length > 6 && !all && <button type="button" className="linkbtn" onClick={() => setAll(true)}>All {list.length} months</button>}
  </section>;
}

// ---------------------------------------------------------------- what is not saved yet, per client
// (next-fix-payroll-clear, review 3 H1) kept while the app is open, across this page's mounts (one page per client:
// Books.jsx keys it by the client): the month open and not saved, the copies left unsaved per month, the typed drafts.
// Never another client's: every copy is under its own client, and rows carry the client they were read for (st.cid)
const MEM = {};
const memOf = (cid) => MEM[cid] || (MEM[cid] = { open: null, stash: {}, drafts: {}, saving: null, pages: new Set() });
// (check 3 #1/#2) a month being saved by the page's Save (mem.saving) is not saved until the store says so: never listed or
// opened as saved meanwhile, and held (the browser asks); the pages open for the client drawn again when it ends
const savingOf = (cid) => (MEM[cid] && MEM[cid].saving) || null;
const savedOnly = (list, cid) => { const s = savingOf(cid); return s ? list.filter((x) => x.ym !== s.ym) : list; };
const wakePages = (cid, done) => { try { (memOf(cid).pages || []).forEach((f) => f(done)); } catch (e) { /* none open */ } };
// (review 5) forgotten (signed out, another person signed in): a page drawn before it holds nothing again (GEN), and none while
// this page is another person's now (LocalOwner.stale: it is opened again)
let GEN = 0;
const holding = (gen) => gen === GEN && !(typeof LocalOwner === "object" && LocalOwner.stale);
// (review 4) signed out, or another person signed in here (src/js/43-two-step.js forgetUnsaved): nothing of it stays
if (typeof window === "object") window.FinComPayrollForget = () => { GEN++; Object.keys(MEM).forEach((k) => { delete MEM[k]; }); };
// which clients hold salaries not saved (tests/run_payroll_clear.py)
// (review 7 #1) the browser asks before a reload or close (src/js/60-choices.js beforeunload) while anything here is not stored
// (review 8 #3) and salaries typed by hand and not saved (a draft the person typed in: typedHere), as the page says of them
// (review 8 #7) never for a person who cannot save (a viewer): nothing of theirs is kept, so nothing to ask about
const typedHere = (d) => !!(d && d.here && (d.t || []).some((x) => String(x.name || "").trim()));
if (typeof window === "object") window.FinComPayrollHeld = () => (canWrite() ? Object.keys(MEM).filter((k) => MEM[k].open || MEM[k].saving || Object.keys(MEM[k].stash).length || Object.values(MEM[k].drafts || {}).some(typedHere)) : []);
// (review 8 #1/#11) a save that failed takes back only what it put in: its rows of its month out and the rows of that month
// it replaced back in, and only while its rows are still there (a later save, of that month or another, stays as it is).
// The same in this browser's copy held in memory (Books.mem), which Books.save took before writing: never "saved" after
// another client is opened and this one again
const undoMerge = (list, before, merged) => {
  const cur = list || [], old = before || [], added = (merged || []).filter((r) => !old.includes(r));
  if (!added.length || !added.every((r) => cur.includes(r))) return cur;
  return cur.filter((r) => !added.includes(r)).concat(old.filter((r) => !merged.includes(r)));
};
const takeBack = (b, cid, before, merged) => {
  b.salary = undoMerge(b.salary, before, merged);
  try { const m = typeof Books === "object" && Books.mem.get(cid); if (m && m !== b && Array.isArray(m.salary)) m.salary = undoMerge(m.salary, before, merged); } catch (e) { /* none held */ }
};
// the books a save may go into: this client's, fully open (never the placeholder put up while they open)
const openFor = (cid) => { const b = books(); return !!(b && b.cid === cid && !b.loading); };
const coName = (cid) => { try { return (S.companies[cid] || {}).name || ""; } catch (e) { return ""; } };
// the app's own leave question (Drafts, src/js/60-choices.js) offers no Save for these salaries (check 2: a save written
// after the page had gone raced the page opened again): leaving keeps them for their client and month ("Leave, keep for
// later"), and they are saved on the page, where Save waits for the store
// (review 7 #2) saveBooks writes nothing while a settings section of these books is not saved (Drafts.hold)
const booksHeld = (cid) => { try { return typeof Drafts === "object" && Object.values(Drafts.secs || {}).some((s) => s && !s.custom && (s.stores || []).some((x) => x && x.hold === "books:" + cid) && Drafts.dirty(s)); } catch (e) { return false; } };
const keptLeftWords = (cid, ym) => { const n = coName(cid) || "this client"; return "Kept for " + n + ", " + PS.monLabel(ym) + ". Open Payroll for " + n + " to save them."; };

// ---------------------------------------------------------------- the page
export default function PayrollPage() {
  const co = CO(), mem0 = co ? memOf(co.id) : null, [st, setSt] = useState(() => (mem0 && mem0.open ? mem0.open.st : null)), [manual, setManual] = useState(false), [ym, setYm] = useState(() => (mem0 && mem0.open ? mem0.open.ym : mem0 && mem0.saving ? mem0.saving.ym : curYm())), [ledgers, setLedgers] = useState([]), [kept, setKept] = useState(false), [sure, setSure] = useState(false), [drafts, setDrafts] = useState(() => (mem0 ? mem0.drafts : {})), [sureMade, setSureMade] = useState(null), [, kick] = useState(0), [made, setMade] = useState(false), [tick, setTick] = useState(0), [saved, setSaved] = useState(0);
  useEffect(() => { let on = true; import("../../lib/asstEntries.js").then((A) => A.clientLedgers(co)).then((l) => { if (on && l) setLedgers(l.map((x) => x.name)); }).catch(() => {}); return () => { on = false; }; }, [co && co.id]);
  useEffect(() => { if (co && !(S.books && S.books.cid === co.id) && typeof openBooks === "function") Promise.resolve(openBooks(co.id)).then(() => kick((x) => x + 1), () => {}); }, [co && co.id]);
  // (next-fix-payroll-clear, review M3/M6) the month's entry, read on the page for everyone signed in (a viewer too): made,
  // waiting for approval, or posted, so the line at the top says where the month stands
  // (review low 4) one read on open and on a month change (again only after an action: tick); undefined while it is read
  const monthTop = st && st.step === "read" && st.rows ? (PS.check(st.rows).months[0] || "") : "";
  // read again, as Make now did, when the month is opened or saved again (saved) or posted another way (tally)
  const tallyTop = co && monthTop ? PS.methodOf(co) === "tally" && !(co.payrollJournal || {})[monthTop] : false;
  const entKey = co && monthTop && kept && cloudOn() ? co.id + "|" + monthTop + "|" + saved + "|" + tallyTop : "", [entR, setEntR] = useState({ k: "", v: null });
  useEffect(() => { let on = true; if (entKey) madeOf(co.id, monthTop).then((x) => { if (on) setEntR({ k: entKey, v: x || null }); }); return () => { on = false; }; }, [entKey, tick]);
  const ent0 = !entKey ? null : entR.k === entKey ? entR.v : undefined;
  const [tpProof, setTpProof] = useState([]), [stash, setStash] = useState(() => (mem0 ? mem0.stash : {})), [leave, setLeave] = useState(null), after = useRef(null), [gen] = useState(GEN);
  useEffect(() => { if (mem0 && holding(gen)) mem0.drafts = drafts; }, [drafts]);
  useEffect(() => { if (mem0 && holding(gen)) mem0.stash = stash; }, [stash]);
  // (check 3 #1) mounted: a Save that ends after this page was left knows it is gone; a page opened again meanwhile is told
  const alive = useRef(false), cur = useRef(null);
  useEffect(() => { alive.current = true; if (!mem0) return undefined; const f = (done) => { setStash(Object.assign({}, mem0.stash)); if (done && done.d) setDrafts((o) => { if (o[done.ym] !== done.d) return o; const n = Object.assign({}, o); delete n[done.ym]; return n; }); kick((x) => x + 1); }; mem0.pages.add(f); return () => { alive.current = false; mem0.pages.delete(f); }; }, [co && co.id]);
  if (!co) return null;
  const method = PS.methodOf(co);
  // the ledgers: the cloud copy's list (as Approve checks them), else the books open here (ledger -> group)
  const led = ledgers.length ? ledgers : Object.keys(books().under || {});
  const take = async (f) => {
    if (!f) return;
    // (review 5) salaries read or typed and not saved: kept for their month before another sheet is read (shown again there)
    if (unsaved && canWrite()) setStash((o) => Object.assign({}, o, { [month]: st }));
    setManual(false); setKept(false); setSaved(0);
    try {
      const { grid, sheet } = await PS.readGrid(f), hi = PS.headRow(grid), head = (grid[hi] || []).map((h) => String(h == null ? "" : h));
      const base = { cid: co.id, file: String(f.name || "Salary sheet").replace(/\.[a-z]+$/i, ""), grid, sheet, hi, head };
      const rule = PS.findRule(head, sheet, co.payrollFormats);
      if (rule) { setSt(Object.assign(base, PS.apply(rule, grid, hi, { month: ym }), { step: "read", rule, how: "rule" })); return; }
      setSt(Object.assign({}, base, { step: "map", busy: true, mapping: PS.guess(head) }));
      const sent = PS.samples(head, grid.slice(hi + 1));
      try { const m = await PS.propose(head, grid.slice(hi + 1), ai); setSt(Object.assign({}, base, { step: "map", mapping: m, sent })); }
      catch (e) { setSt(Object.assign({}, base, { step: "map", mapping: PS.guess(head), aiErr: String((e && e.message) || e), sent: null })); }
    } catch (e) { say("Could not read that sheet: " + ((e && e.message) || e)); }
  };
  const rows = st && st.step === "read" ? st.rows : null, chk = rows ? PS.check(rows) : null, month = chk ? chk.months[0] || "" : "";
  // (review 7) a month kept before (for 24Q too) is replaced only once the person has seen it said
  const was = rows && !kept ? PS.replacing(books().salary, rows) : { n: 0 };
  // (review) the month's entry already made or approved: the confirm says so (looked up as it is asked; Replace waits for it)
  const keep = async () => {
    // (review 3 H1) rows read or typed for another client are never saved into this one
    if (!st || st.cid !== co.id) { say("These salaries were not read for " + (co.name || "this client") + ": nothing saved."); return; }
    // (review 4) only into this client's books once fully open (the placeholder while they open would be written over them)
    // (check 5 #1) a Save refused here saves nothing, so the step that waited for it (the month picked on the leave card) is
    // forgotten: it never runs later, after some other save, over rows still not saved
    if (!openFor(co.id)) { after.current = null; say("The books are still opening. Try again in a moment."); return false; }
    // (review 7 #2) saveBooks writes nothing while a settings section of these books is not saved (Drafts.hold): never "saved" then
    if (booksHeld(co.id)) { after.current = null; say("Other changes to " + (co.name || "this client") + "’s books are not saved yet. Save them first; your salaries stay on this page."); return false; }
    // (check 4) one save of this client's salaries at a time: a month still being written is not saved yet, so nothing is
    // saved over it or beside it meanwhile (said; the rows stay on the page)
    if (mem0.saving) { after.current = null; say("FinCom is still saving " + PS.monLabel(mem0.saving.ym) + "’s salaries. Try again in a moment."); return false; }
    if (was.n && !sure) {
      setSure(true); setSureMade(cloudOn() ? undefined : null);
      if (cloudOn()) madeOf(co.id, month).then((x) => setSureMade(x && x.state !== "rejected" ? x : null), () => setSureMade(null));
      return false;
    }
    // (check 5 #2/#3) d0: the month's typed draft as it is when Save is pressed; only that one goes when the save ends
    // (salaries typed for the month while it is written stay). k0: the month's copy set aside before this Save, which the
    // person saved over (it goes, as before); one set aside while this is written stays
    const b = books(), st0 = st, d0 = drafts[month] || null, k0 = (mem0.stash || {})[month] || null, sv = { ym: month, st: st0 }; mem0.saving = sv; mem0.open = null; kick((x) => x + 1);
    const before = b.salary, merged = PS.mergeSalary(b.salary, rows); b.salary = merged; BookSync.dropMonths(b, before);
    // (review 7 #2) a save that throws (the store refused the write) is not saved: the rows stay, the reason said
    let r = null; try { r = await saveBooks(null, b); } catch (e) { r = { ok: false, err: "Could not save " + PS.monLabel(month) + "’s salaries: " + String((e && e.message) || e || "").replace(/[.\s]+$/, "") + "." }; }
    if (mem0.saving === sv) mem0.saving = null;
    if (r && r.ok === false) {
      takeBack(b, co.id, before, merged); after.current = null;
      // (check 3 #1/#2) back where the person can save them: on this page if it is still open and shows no other rows not saved
      // (its view put back to them), else kept for the client and month (shown on Payroll with Continue)
      const c = cur.current || {};
      if (alive.current && (c.st === st0 || (!c.manual && !c.unsaved && !(c.st && c.st.step === "map")))) {
        mem0.open = { st: st0, ym: month };
        if (c.st !== st0) { setManual(false); setYm(month); setSaved(0); setSure(false); setKept(false); setSt(st0); }
        say(r.err ? r.err + " They stay on this page; try Save again." : r.why);
      } else {
        const newer = mem0.stash[month] && mem0.stash[month] !== st0;
        if (!newer) mem0.stash = Object.assign({}, mem0.stash, { [month]: st0 });
        if (alive.current) setStash(Object.assign({}, mem0.stash));
        const n = co.name || "this client";
        say((r.err || r.why || "Could not save " + PS.monLabel(month) + "’s salaries.") + (newer ? " The " + PS.monLabel(month) + " salaries " + (mem0.stash[month].how === "manual" ? "typed" : "uploaded") + " after them are kept." : " Kept for " + n + ", " + PS.monLabel(month) + "; " + (alive.current && c.manual ? "finish typing, then open them here to save them." : alive.current || mem0.pages.size ? "open them here to save them." : "open Payroll for " + n + " to save them.")));
      }
      wakePages(co.id); return false;
    }
    // (check 4) saved after this page was left: its typed draft and its copy set aside go too (a month stored is not said
    // typed or not saved), on a page opened again meanwhile as well
    // (check 5) only what this save stored goes: the typed draft it was pressed with (d0), the copy set aside or left open
    // that is these very rows (st0). A sheet or typed salaries newer than them, of this month or another, stay kept
    const mine = (x) => !!x && (x === st0 || x === k0);
    const dNow = (mem0.drafts || {})[month] || null, dGone = !!d0 && dNow === d0;
    if (!alive.current) { if (dGone) { const d = Object.assign({}, mem0.drafts); delete d[month]; mem0.drafts = d; } if (mine(mem0.stash[month])) { const k = Object.assign({}, mem0.stash); delete k[month]; mem0.stash = k; } }
    wakePages(co.id, alive.current ? null : { ym: month, d: d0 });
    // (check 3 #2) "Saved" only on the page still showing these rows (another month picked meanwhile stays as it is)
    const here = (cur.current || {}).st === st0;
    if (here) { setKept(true); setSaved(Date.now()); } setSure(false); setStash((o) => { if (!mine(o[month])) return o; const n = Object.assign({}, o); delete n[month]; return n; });
    if (mem0.open && mem0.open.st === st0) mem0.open = null;
    if (d0) setDrafts((o) => { if (o[month] !== d0) return o; const n = Object.assign({}, o); delete n[month]; return n; });
    const goneT = st0.how !== "manual" && dGone && typedHere(d0);
    // the step that waited for this save (the leave card's month): only for these rows, and only while the page still shows them
    { const a = after.current; after.current = null; if (a && a.st === st0 && here) setTimeout(a.go, 0); }
    say(rows.length + " employee" + (rows.length === 1 ? "" : "s") + " saved for " + PS.monLabel(month) + "." + (goneT ? " The salaries you typed for " + PS.monLabel(month) + " are replaced by these." : ""));
    return true;
  };
  // by hand: a draft per month (review B1), so nothing typed is lost and nothing is asked: the month's own draft typed so
  // far, else the rows given (Change by hand on a month kept, from a sheet too), else the month's rows typed in and kept
  // with the books, else a blank row
  const draft = drafts[ym] || null;
  const putDraft = (m, d) => setDrafts((o) => { const n = Object.assign({}, o); if (d) n[m] = d; else delete n[m]; return n; });
  const typed = (d) => !!(d && d.t.some((x) => String(x.name || "").trim()));
  const keptDraft = (m, rows0) => { const r = rows0 || (savedOnly(keptMonths(books().salary), co.id).find((x) => x.ym === m) || {}).rows; return r && (rows0 || r.every((x) => x.src === "manual")) ? draftOf(r) : null; };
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
  const openKept = (m, r) => { setManual(false); setYm(m); setSure(false); setSaved(0); setSt({ cid: co.id, step: "read", rows: r, skipped: [], how: "kept", rule: null }); setKept(true); };
  const kept0 = savedOnly(keptMonths(books().salary), co.id), savingYm = (savingOf(co.id) || {}).ym || "";
  // (review 9) the month of a sheet with no month column: picked on the start card (last month at first); a sheet read by
  // its saved rule is read again for the month picked
  // (next-fix-payroll-clear, review M5) the picker is the month shown: another month picked while a month's salaries are open
  // opens that month's saved salaries, else the page starts that month afresh (never "Save Oct" under a Sep picker)
  // (review M-A) salaries read or typed and not saved are never thrown away: leaving their month asks first (Save them / Leave
  // without saving / Stay), and what is left unsaved is kept for its month (stash), shown again on coming back
  // (review 4) a sheet read again that is the month as saved is not unsaved
  // (review 5) every field saved (the pay heads, deductions, days, the employer's PF and ESI, code, month, totals): rows as
  // saved, but for the 24Q figures carried over from the month saved (PS.CARRY)
  const sig = (rs) => JSON.stringify((rs || []).map((r) => JSON.stringify(Object.keys(r || {}).filter((k) => !PS.CARRY.includes(k) && r[k] !== undefined).sort().map((k) => [k, r[k]]))).sort());
  // (check 3 #1/#2) the rows this page is saving now are neither saved nor left unsaved: held by mem.saving until the store answers
  const inFlight = !!(rows && savingOf(co.id) && savingOf(co.id).st === st);
  const sameAsSaved = !!(rows && !kept && month && sig(rows) === sig((savedOnly(keptMonths(books().cid === co.id ? books().salary : []), co.id).find((x) => x.ym === month) || {}).rows));
  const unsaved = !!(rows && !kept && month && !sameAsSaved && !inFlight);
  // (review 8 #7) a viewer's rows are not kept (they cannot be saved by them, and only this tab would have them)
  const stashNow = () => { if (unsaved && canWrite()) setStash((o) => Object.assign({}, o, { [month]: st })); };
  // (review 8 #7) the owner or staff may drop salaries kept and not saved: that month's set-aside rows and typed draft
  // (check 1 low 4) and says what it did
  const dropMonth = (m) => { setStash((o) => { const n = Object.assign({}, o); delete n[m]; return n; }); putDraft(m, null); say(PS.monLabel(m) + "’s unsaved salaries removed."); };
  const guard = (to, go) => { if (unsaved && to !== month) { if (canWrite()) setLeave({ to, go }); else { stashNow(); go(); } } else { setLeave(null); go(); } };
  // (review 3 low e) leaving the page with salaries not saved: the app's own question (Stay / Leave, keep for later, and the
  // browser's on reload or close); this client's month kept for coming back either way
  const hold = holding(gen);
  if (hold) mem0.open = unsaved && canWrite() ? { st, ym: month } : null;
  cur.current = { st, manual, unsaved };
  if (unsaved && hold && canWrite()) { try { Drafts.reg("payroll:" + co.id, { cid: co.id, label: PS.monLabel(month) + " salaries for " + (co.name || "this client"), page: Drafts.pageNow(), custom: { dirty: () => !!memOf(co.id).open, save: () => { say(keptLeftWords(co.id, (memOf(co.id).open || {}).ym || month)); return false; }, discard: () => {}, canSave: () => false, keptWords: () => keptLeftWords(co.id, (memOf(co.id).open || {}).ym || month), keeps: true } }); } catch (e) { /* no leave question here */ } }
  const goMonth = (m) => {
    if (stash[m]) { setManual(false); setYm(m); setSaved(0); setKept(false); setSt(stash[m]); return; }
    const x = !manual && (!st || (st.step === "read" && m !== month)) ? savedOnly(keptMonths(books().salary), co.id).find((k) => k.ym === m) : null;
    if (x) { openKept(m, x.rows); return; }
    if (st && st.step === "read" && m !== month) { setSt(null); setSaved(0); }
    setYm(m); setKept(false);
  };
  const pickMonth = (v) => {
    const m = String(v || "").replace("-", ""); if (!/^\d{6}$/.test(m)) return;
    setSure(false);
    if (st && st.step === "read" && st.rule && st.grid && !kept && !(st.rule.map || {}).month && !(st.rule.map || {}).date) { setYm(m); setKept(false); setSt(Object.assign({}, st, PS.apply(st.rule, st.grid, st.hi, { month: m }))); return; }
    guard(m, () => goMonth(m));
  };
  const once = month && (co.payrollJournal || {})[month];
  const toggleOnce = () => { co.payrollJournal = Object.assign({}, co.payrollJournal); if (once) delete co.payrollJournal[month]; else co.payrollJournal[month] = { by: who(), at: new Date().toISOString() }; saveCo(co); kick((x) => x + 1); };
  // (next-fix-payroll-clear) the step of the month the page is at, the one line saying what to do now, and its button
  const layouts = (co.payrollFormats || []).filter((r) => !r.deleted).length, mon = PS.monLabel(month);
  const asJournal = method === "journal" || (method === "tally" && !!once), what = asJournal ? "journal" : "Tally Payroll voucher";
  const dmy = (d) => { const t = String(d || "").replace(/-/g, "").slice(0, 8); return /^\d{8}$/.test(t) ? t.slice(6, 8) + "-" + PS.monLabel(t.slice(0, 6)).slice(0, 3) + "-" + t.slice(0, 4) : ""; };
  // (review M-B) "Posted to Tally" only when Tally has it: the journal's FinCom id in Tally's books, or every Tally Payroll part
  // in the proof; approved alone may only be queued for the Tally computer. Salaries changed since: what differs is said
  // (review 3) the books open must be this client's (FinCom's journal id has no client in it)
  const bk = books(), booksMine = bk.cid === co.id && !bk.loading, opening = !openFor(co.id);
  // (review 5) this client's books could not be opened: said, with Try again (opened again here; the salaries stay on the page)
  const failed = bk.cid === co.id && bk.loading && bk.openFailed ? String(bk.openFailed).replace(/[.\s]+$/, "") : "";
  const retry = () => { try { if (S.books && S.books.cid === co.id && S.books.openFailed) S.books = null; kick((x) => x + 1); Promise.resolve(openBooks(co.id)).then(() => kick((x) => x + 1), () => kick((x) => x + 1)); } catch (e) { /* said on the page */ } };
  const coNm = co.name || "the client";
  const inTally = rows && kept && month && booksMine ? (bk.vouchers || []).find((v) => v && !v.cancel && !v.opt && String(v.narr || "").includes("TDSDesk:" + voucherId("payroll:" + month))) : null;
  const entSt = (ent0 && ent0.state) || (made === true ? "ready" : "");
  const tp = rows && kept && chk.ok && method === "tally" && !once ? TPost.prepare({ co, ym: month, rows, date: TPost.lastDay(month), pay: payData(), ledgers: led, books: books(), payable: "" }) : null;
  // (review 3 M1) Tally Payroll in Tally: every part in the proof (all the parts, not only the drafts there are), or every
  // part found in Tally's books (FinCom's part ids, as the books are read)
  const need = (tpProof[0] && Number(tpProof[0].parts)) || (tp ? tp.vouchers.length : 0);
  const proofIn = need > 0 && tpProof.length >= need && tpProof.every((r) => r && r.ok && !r.unconfirmed);
  // (review 4) from the books: as many parts as the build or any part's own "of N" says, each with the employees' figures
  // FinCom built (a part carrying none, or other figures, is not taken as posted)
  // (review 6 #4) a part the books hold cancelled (or optional) is said too: Tally's books, once read, win over Approve's proof
  const lall = booksMine && tp ? Object.entries(TPost.localMonth(month, payData(), bk, co.id, { gone: true }).parts || {}) : [];
  const lparts = lall.filter(([, x]) => x && x.found), lgone = lall.filter(([, x]) => x && !x.found && x.deleted);
  const needB = Math.max(tp ? tp.vouchers.length : 0, ...lparts.map(([, x]) => partsIn(x.narr)), ...lgone.map(([, x]) => partsIn(x.narr)));
  const figOk = ([id, x]) => { const v = (tp ? tp.vouchers : []).find((y) => tpPartNo(y.id) === tpPartNo(id)); return !!v && (x.employees || []).length > 0 && TPost.figs(TPost.readVoucherXml(TP.payrollVoucherXml(v)).employees) === TPost.figs(x.employees); };
  const booksIn = !!(needB > 0 && lparts.length >= needB && Array.from({ length: needB }, (_, i) => lparts.find(([id]) => tpPartNo(id) === i + 1)).every((x) => x && figOk(x)));
  // (review 5) a part in Tally's books with other figures than the salaries saved: what differs is said
  const badPart = !booksIn ? lparts.find((x) => (x[1].employees || []).length > 0 && !figOk(x)) : null;
  const booksDiffer = badPart ? TPost.booksDifferWords(TPost.readVoucherXml(TP.payrollVoucherXml((tp.vouchers.find((y) => tpPartNo(y.id) === tpPartNo(badPart[0])) || tp.vouchers[0]))).employees, badPart[1].employees, mon) : "";
  // (review 6 #4/#9, review 7 #3/#5) when the entries of the month's last day (the day its salary is dated) held in THESE books
  // were read from Tally: the day's own read time, kept with the day as it was brought in from FinCom's cloud (meta.cloud.days,
  // src/js/49). Never the bridge's latest read of the company, nor when the books came into this browser: those say nothing
  // of whether the books here hold that read. Only a day read after the approval or Approve's answer says what is in Tally
  const readAt = (() => { try { const d = (((bk.meta || {}).cloud || {}).days) || {}, l = TPost.lastDay(month || "000001"); return String(d[l.replace(/-/g, "")] || d[l] || ""); } catch (e) { return ""; } })();
  const proofAt = tpProof.map((r) => String((r && r.at) || "")).concat([String((ent0 && ent0.decided_at) || "")]).filter((x) => Date.parse(x)).sort().pop() || "";
  const readSince = (at) => !!(booksMine && readAt && at && Date.parse(readAt) >= Date.parse(at) + TPost.FRESH_MS);
  // (review 7 low 1) a part held cancelled: said only when no Approve came after the day was read (a newer Approve's proof wins)
  // (check 1 #5) the books holding it cancelled with no read time of that day: it was read after it was posted all the same
  const tpGone = !asJournal && !badPart && lgone.length > 0 && !booksIn && (!proofAt || !readAt || readSince(proofAt));
  const booksNo = !!badPart || tpGone || (readSince(proofAt) && !booksIn);
  const tpIn = !asJournal && (booksIn || (proofIn && !booksNo));
  const differ = !rows || !kept ? "" : asJournal ? (inTally ? TPost.journalAfterWords(inTally, chk.tot.gross, rows.length, mon) : "")
    : badPart ? booksDiffer : proofIn && !booksNo ? [TPost.notInTallyWords(tpProof, tp ? tp.vouchers : [], mon), TPost.goneWords(tpProof, tp ? tp.vouchers : [], mon)].filter(Boolean).join(" ") : "";
  const inT = asJournal ? !!inTally : tpIn;
  // (review 5) salary already booked by hand in Tally (no FinCom id), no entry made: FinCom makes nothing more
  const hand = asJournal && rows && kept && chk.ok && method && booksMine && !inTally && ent0 === null && made !== true ? handBooked(co, rows, led) : null;
  const posted = !!(rows && kept && chk.ok && method && ((inT && !differ) || hand));
  const step = manual ? 1 : st && st.step === "map" ? 2 : !rows ? 1 : !chk.ok ? 2 : !kept ? 3 : posted ? 5 : 4;
  // (review M2) Tally Payroll: a pay head still to pick comes first; the bridge only once the vouchers are ready to post
  const ready = !!(step === 4 && tp && tp.vouchers.length && !tp.missing.length && !tp.problems.length);
  const brOld = !!(ready && entSt !== "approved" && !TPost.bridgeOk(TPost.postingBridge(co).version));
  const held = step === 4 && tp && tp.missing.length ? "First pick the Tally pay head (below)." : brOld ? "First update FinCom Bridge (below) to post it." : "";
  const afterMade = step === 4 && tp && tp.missing.length ? "Pick the Tally pay head below, then approve it here." : brOld ? "Update FinCom Bridge (below), then approve it here." : "";
  const viewer = !canWrite(), whatE = asJournal ? "journal" : "Tally Payroll entry";
  let line = "", next = false, action = null, upPrimary = false;
  // another month's salaries kept and not saved: said on step 1, with a way to them and to drop them
  const aside = viewer ? "" : Object.keys(stash).filter((k) => stash[k] && k !== ym).concat(Object.keys(drafts).filter((k) => k !== ym && typedHere(drafts[k]))).sort().pop() || "";
  const removeBtn = (m, f) => (viewer ? null : <button type="button" className="linkbtn" onClick={f} data-pr-remove={m}>Remove these salaries</button>);
  const dropOpen = () => { const m = month; dropMonth(m); after.current = null; setSure(false); const x = savedOnly(keptMonths(books().cid === co.id ? books().salary : []), co.id).find((k) => k.ym === m); if (x) openKept(m, x.rows); else { setSt(null); setKept(false); setSaved(0); setYm(m); } };
  const goSignIn = () => { try { goSettings("account"); } catch (e) { /* stays here */ } };
  const openEntries = <button type="button" className="btn small primary" onClick={() => openDaily("entries", (ent0 && ent0.id) || "")} data-pr-open-entries="">Open Daily Check › Entries</button>;
  if (failed && !manual && !(st && st.step === "map")) { line = "FinCom could not open " + coNm + "’s books: " + failed + "." + (rows && !kept ? " Your salaries stay on this page." : ""); action = <button type="button" className="btn small primary" onClick={retry} data-pr-retry="">Try again</button>; }
  // (review 8 #7) salaries kept and not saved, this month's or another's (else the browser would ask on a reload for rows the
  // page does not show): Continue, and for the owner or staff a way to drop them
  else if (step === 1 && !manual && !st && savingYm && savingYm === ym) line = "Saving " + PS.monLabel(ym) + "’s salaries…";
  else if (step === 1 && !manual && !st && stash[ym]) { line = "You " + (stash[ym].how === "manual" ? "typed" : "uploaded") + " salaries for " + PS.monLabel(ym) + " and did not save them."; action = <><button type="button" className="btn small primary" onClick={() => goMonth(ym)} data-pr-continue="">Continue</button> {removeBtn(ym, () => dropMonth(ym))}</>; }
  else if (step === 1 && !manual && typedHere(drafts[ym])) { line = "You typed salaries for " + PS.monLabel(ym) + " and did not save them."; action = <><button type="button" className="btn small primary" onClick={() => openManual()} data-pr-continue="">Continue</button> {removeBtn(ym, () => dropMonth(ym))}</>; }
  // (check 1 #4) Upload stays the one primary beside this line only (its links are not buttons)
  else if (step === 1 && !manual && aside) { upPrimary = true; line = "Upload the month’s salary sheet, or type the salaries in. " + PS.monLabel(aside) + "’s salaries are not saved yet."; action = <><button type="button" className="linkbtn" onClick={() => asideOpen()} data-pr-aside={aside}>Open them</button> {removeBtn(aside, () => dropMonth(aside))}</>; }
  else if (step === 1) line = manual ? "Type each employee’s pay. FinCom adds it up as you type." : "Upload the month’s salary sheet, or type the salaries in.";
  else if (step === 2) line = st.step === "map" ? "Check what each column of the sheet is. FinCom remembers it for next time."
    : chk.bad.length ? chk.bad.length + " employee" + (chk.bad.length === 1 ? " does" : "s do") + " not add up. Correct the sheet and upload it again, or correct them here."
    : chk.months.length > 1 ? "The sheet has more than one month. Upload one month at a time." : rows.length ? "The totals do not add up. Correct the sheet and upload it again." : "No employees were found in the sheet.";
  else if (step === 3 && opening && !viewer) line = "Opening " + coNm + "’s books…";
  // (review 8 #7) a viewer's rows are shown only (not kept): said so; the owner or staff may drop rows they will not save
  else if (step === 3) { line = inFlight ? "Saving " + mon + "’s salaries…" : sure ? "These salaries replace the ones already saved for " + mon + "." : viewer ? "Only the owner or staff can save salaries, so " + mon + "’s are shown here only and not kept." : "Check the totals, then save " + mon + "’s salaries."; if (!sure && !viewer && unsaved && !leave) action = removeBtn(month, dropOpen); }
  else if (step === 5 && hand) line = "Tally already has salary for " + mon + " (" + String(hand.type || "entry").toLowerCase() + (hand.no ? " no. " + hand.no : "") + (dmy(hand.date) ? ", " + dmy(hand.date) : "") + "). FinCom makes nothing more for this month.";
  // (review 6 low 10c) the journal's own date is not the day it was posted: said as its date
  else if (step === 5) { const d = dmy(ent0 && (ent0.decided_at || ent0.updated_at)), jd = inTally ? dmy(inTally.date) : ""; line = "Posted to Tally" + (inTally ? (jd ? " (journal dated " + jd + ")" : "") : d ? " on " + d : "") + ". " + mon + "’s payroll is done."; }
  else if (method && !booksMine) line = "Checking where " + mon + " stands…";
  else if (differ) line = differ + " Correct it in Tally, or save again the salaries that were posted.";
  else if (tpGone && rows && kept) line = needB > 1 ? (lgone.length === 1 ? "Part " + tpPartNo(lgone[0][0]) + " of " + needB + " is" : "Parts " + lgone.map(([id]) => tpPartNo(id)).sort((x, y) => x - y).join(" and ") + " of " + needB + " are") + " cancelled in Tally, so " + (lgone.length === 1 ? "that part" : "those parts") + " of " + mon + "’s salary " + (lgone.length === 1 ? "is" : "are") + " not in Tally. Undo the cancel in Tally, or book " + (lgone.length === 1 ? "that part" : "them") + " there again."
    : "Tally’s books show " + mon + "’s payroll voucher cancelled, so this salary is not in Tally. Undo the cancel in Tally, or book the salary there again.";
  else if (!method) line = owner() ? "Choose how salary goes into Tally." : "Ask the owner to choose how salary goes into Tally.";
  // (review 6 #6-#8) made already: what to do first, then approve, said here once (the Make-now card no longer says it)
  else if (tp && tp.missing.length) line = entSt === "ready" && afterMade ? "The Tally Payroll entry for " + mon + " is made. " + afterMade : "Pick the Tally pay head for " + tp.missing.map((k) => TP.keyWords(k)).join(", ") + " below.";
  else if (!cloudOn()) { line = "Sign in to the firm account: FinCom then makes the " + what + ", and posts it to Tally when you approve it."; action = <button type="button" className="btn small primary" onClick={goSignIn} data-pr-signin="">Sign in</button>; }
  else if (ent0 === undefined) line = "Checking where " + mon + " stands…";
  else if (tp && tp.problems.length) line = "Tally needs a few things before posting: see below.";
  else if (brOld) line = entSt === "ready" && afterMade ? "The Tally Payroll entry for " + mon + " is made. " + afterMade : "To post Tally Payroll, the posting computer needs the newer FinCom Bridge. Download it below.";
  else if (made === "you") line = "Daily Check is holding " + mon + " before the " + whatE + " is made: see below.";
  else if (entSt === "rejected") line = "The " + whatE + " for " + mon + " was rejected on Daily Check, so nothing went to Tally. If the salary is still to be booked, book it in Tally yourself.";
  else if (entSt === "approved") {
    // (review 5) never "is in Tally" and "goes to Tally when ..." of the same part: the parts there said, then what follows
    const d = dmy(ent0 && (ent0.decided_at || ent0.updated_at)), left = needB - lparts.length, r = dmy(readAt);
    // (review 8 #6) each part not in Tally's books said as what is known of it: Tally refused it (Tally's reason), Approve's
    // proof says posted but Tally's books read since do not have it, or still to go (only then "follows when the Tally
    // computer is on")
    const partOf = (n) => tpProof.find((x) => x && (Number(x.part) === n || tpPartNo(x.id) === n));
    const missN = asJournal || booksIn || left <= 0 && lparts.length ? [] : Array.from({ length: needB }, (_, i) => i + 1).filter((n) => !lparts.some(([id]) => tpPartNo(id) === n));
    const refN = missN.filter((n) => { const x = partOf(n); return !!x && !x.ok && x.state === "failed"; });
    const lostN = missN.filter((n) => { const x = partOf(n); return !!x && x.ok && readSince(proofAt); });
    const goN = missN.filter((n) => !refN.includes(n) && !lostN.includes(n));
    const pn = (ns) => (needB > 1 ? (ns.length === 1 ? "part " + ns[0] : "parts " + ns.join(" and ")) + " of " + needB : "it"), itW = (ns) => (needB > 1 ? (ns.length === 1 ? "that part" : "them") : "it");
    const why = Array.from(new Set(refN.map((n) => String(partOf(n).msg || "").trim().replace(/[.\s]+$/, "").replace(/,?\s*then Approve again$/i, "")).filter(Boolean))).join(". ");
    const refW = refN.length ? " Tally did not take " + pn(refN) + "." + (why ? " " + why + "." : "") + " Once that is put right, book " + itW(refN) + " in Tally yourself." : "";
    const lostW = lostN.length ? " Tally answered that " + pn(lostN) + (lostN.length > 1 ? " were" : " was") + " posted, but Tally’s books, read on " + r + ", do not have " + (lostN.length > 1 ? "them" : "it") + ". " + (lostN.length > 1 ? "They" : "It") + " may have been deleted in Tally: book " + itW(lostN) + " there again." : "";
    const inW = lparts.length && (refW || lostW || goN.length) ? " " + (lparts.length === 1 ? "Part " + tpPartNo(lparts[0][0]) : lparts.length + " parts") + " of " + needB + " " + (lparts.length === 1 ? "is" : "are") + " in Tally." : "";
    const goW = goN.length && (inW || refW || lostW) ? " " + (inW && !refW && !lostW ? "The other part" + (goN.length > 1 ? "s follow" : " follows") : (goN.length > 1 ? "Parts " + goN.join(" and ") : "Part " + goN[0]) + " of " + needB + (goN.length > 1 ? " follow" : " follows")) + " when the Tally computer is on." : "";
    const some = asJournal || booksIn ? "" : lparts.length && left <= 0 ? " Tally has the " + mon + " payroll voucher; FinCom shows it as posted once it has read the employees’ figures in Tally’s books." : inW + refW + lostW + goW;
    // (review 6 #4/#9) Tally's books read since and the entry not in them: said, never "it goes to Tally" for ever
    const none = !some && !lparts.length && readSince(asJournal ? String((ent0 && ent0.decided_at) || "") : proofAt);
    const noneW = !none ? "" : asJournal || !proofIn ? " Tally’s books, read on " + r + ", do not have it yet. If it is not there once the Tally computer has been on, book it in Tally."
      : " Tally answered that it was posted, but Tally’s books, read on " + r + ", do not have it. It may have been deleted in Tally: book it there again.";
    line = "Approved" + (d ? " on " + d : "") + "." + (some || noneW || " It goes to Tally when the Tally computer is on; FinCom shows it as posted once Tally’s books are read again."); }
  // (review 6 #6/#7) the entry's state said once, here (the card under it no longer words it), with its one button
  else if (entSt === "held") { line = "Daily Check has a question about " + mon + "’s " + whatE + ". " + (viewer ? "The owner or staff answer it." : "Answer it on Daily Check › Needs you."); if (!viewer) action = <button type="button" className="btn small primary" onClick={() => openDaily("you")} data-pr-open-you="">Open Needs you</button>; }
  else if (entSt === "approving" && beingApproved(ent0 || {})) line = "The " + whatE + " for " + mon + " is being approved now.";
  else if (entSt === "approving") { line = "Approving the " + whatE + " for " + mon + " stopped part-way. " + (viewer ? "The owner or staff approve it again." : asJournal ? "Approve it again on Daily Check › Entries." : "Approve it again below."); if (!viewer && asJournal) action = openEntries; }
  else if (entSt) { line = viewer ? "The " + whatE + " is made and waits for the owner or staff to approve it." : afterMade ? "The " + whatE + " for " + mon + " is made. " + afterMade : asJournal ? "The journal for " + mon + " is made. Approve it on Daily Check › Entries." : "The Tally Payroll entry for " + mon + " is made. Approve it below."; if (!viewer && asJournal && !afterMade) action = openEntries; }
  else { line = viewer ? (month > curYm() ? "Saved. Daily Check makes the " + whatE + " after " + mon + " ends; the owner or staff approve it." : "Saved. Daily Check makes the " + whatE + " tonight; the owner or staff approve it.") : nextWords(month, asJournal ? "journal" : "tally"); next = true; }
  // (check 1 low 4) another month's salaries kept and not saved, said on a saved month too (the browser asks before a reload)
  const asideOpen = () => (stash[aside] ? guard(aside, () => goMonth(aside)) : openManual(aside));
  if ((step === 4 || step === 5) && aside && line && !leave && !sure) { line = line + " " + PS.monLabel(aside) + "’s salaries are not saved yet."; action = <>{action}{action ? " " : ""}<button type="button" className="linkbtn" onClick={asideOpen} data-pr-aside={aside}>Open them</button> {removeBtn(aside, () => dropMonth(aside))}</>; }
  const methodCard = <Method co={co} onChange={() => kick((x) => x + 1)} primary={step === 4 && !method} />;
  const open24 = () => { try { S.tdsView = "salary"; S.paySub = "employees"; goClient("books:tds"); } catch (e) { /* stays here */ } };
  return <div className="pr" data-payroll="" data-pr-step={step}>
    <Steps now={step} line={line} next={next} action={action} />
    {(!st || st.step === "read") && <section className="pr-card pr-start" data-pr-start="">
      {!rows && !manual && !kept0.length && <><p className="pr-line pr-empty" data-pr-empty="">No salaries saved for this client yet.</p>
        <p className="pr-line pr-empty pr-what" data-pr-what="">FinCom takes the month’s salary from your sheet, checks it adds up and posts it to Tally. It does not work out PF, ESI, PT or TDS, make payslips or pay salaries.</p></>}
      <label className={"btn small pr-file" + (step === 1 && !manual && (!action || upPrimary) ? " primary" : "")}><Upload width={14} height={14} aria-hidden="true" />Upload salary sheet<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" data-sheet-in="" onChange={(ev) => { const f = (ev.target.files || [])[0]; ev.target.value = ""; take(f); }} /></label>
      {/* (review 5 low) a sheet that does not add up: corrected here, starting from its rows; a sheet not saved is kept for its
          month either way (shown again there) */}
      {!manual && <button type="button" className="btn small" onClick={() => guard(month || ym, () => { stashNow(); if (rows && !kept && !chk.ok) openManual(month, rows); else openManual(month || ym); })} data-manual="">{rows && !kept && !chk.ok ? "Correct them here" : "Type in salaries"}</button>}
      {!manual && <label className="pr-inline pr-month" data-sheet-month="">Month <input type="month" value={((leave && leave.to) || month || ym).slice(0, 4) + "-" + ((leave && leave.to) || month || ym).slice(4)} onChange={(ev) => pickMonth(ev.target.value)} aria-label="Month of the salary sheet" /></label>}
      {layouts > 0 && <span className="note">FinCom remembers {layouts} sheet layout{layouts === 1 ? "" : "s"}</span>}
    </section>}
    {st && st.step === "map" && (st.busy ? <section className="pr-card"><p className="pr-line note">Reading the columns…</p></section> : <MapStep st={st} setSt={setSt} co={co} />)}
    {manual && <Manual ym={ym} setYm={manualMonth} draft={draft} setDraft={(d) => putDraft(ym, d && Object.assign({}, d, { here: 1 }))} onCancel={() => setManual(false)}
      onDone={(r) => { setManual(false); setSt({ cid: co.id, step: "read", rows: r, skipped: [], how: "manual", rule: null }); }} />}
    {leave && unsaved && <section className="pr-card pr-warn" data-pr-leave=""><p className="pr-line"><b>{mon}’s salaries are not saved yet.</b></p>
      <div className="pr-acts">{!failed && <button type="button" className="btn small primary" disabled={opening} onClick={async () => { const go = leave.go; setLeave(null); if (was.n) { after.current = { go, st }; keep(); return; } const st1 = st; if ((await keep()) && (cur.current || {}).st === st1) go(); }} data-leave-save="">{opening ? "Opening the books…" : "Save them"}</button>}
        <button type="button" className="btn small" onClick={() => { const go = leave.go; setLeave(null); stashNow(); go(); }} data-leave-go="">Leave without saving</button>
        <button type="button" className="linkbtn" onClick={() => setLeave(null)} data-leave-stay="">Stay</button></div></section>}
    {rows && <Summary rows={rows} chk={chk} how={st.how} rule={st.rule} onKeep={sure || leave || !canWrite() ? null : keep} kept={kept} skipped={st.skipped} wait={failed ? "failed" : opening ? "opening" : inFlight ? "saving" : ""} />}
    {rows && sure && !inFlight && was.n > 0 && canWrite() && <section className="pr-card pr-warn" data-replace-warn=""><p className="pr-line">{PS.monLabel(was.months[0] || month)} salaries are already saved ({was.n} employee{was.n === 1 ? "" : "s"}{was.tax ? ", " + was.tax + " of them with 24Q’s figures" : ""}). Saving these replaces them.{sureMade ? madeWords(sureMade, method === "tally" && !once ? "Tally Payroll entry" : "journal", month) : ""}{was.tax ? " " + was.carried.length + " employee" + (was.carried.length === 1 ? "" : "s") + " carry over their exemptions, deductions, regime and PAN (matched by code, PAN or name)" + (was.missed.length ? "; not carried over, as this sheet has no one of the same code, PAN or name: " + was.missed.slice(0, 8).join(", ") + (was.missed.length > 8 ? " and " + (was.missed.length - 8) + " more" : "") : "") + "." : ""}</p>
      <div className="pr-acts">{!failed && <button type="button" className="btn small primary" disabled={sureMade === undefined || opening} onClick={keep} data-keep-sure="">{opening ? "Opening the books…" : sureMade === undefined ? "Checking…" : "Replace them"}</button>} <button type="button" className="linkbtn" onClick={() => { after.current = null; setSure(false); }}>Cancel</button></div></section>}
    {rows && chk.ok && methodCard}
    {/* (review 5) not beside "Checking where ... stands" (the books open not this client's yet), nor under "Approved on ..." */}
    {rows && kept && chk.ok && method && month && cloudOn() && canWrite() && ent0 !== undefined && !posted && booksMine && !(ent0 && ent0.state === "approved") && <MakeNow key={month + "|" + (method === "tally" && !once) + "|" + saved} ex0={ent0} co={co} ym={month} tally={method === "tally" && !once} saved={saved} held={held} onState={(m, fresh) => { setMade(m); if (fresh) setTick((x) => x + 1); }} />}
    {rows && chk.ok && method && (method === "tally" && !once ? <TallyPreview key={month} co={co} rows={rows} ledgers={led} saved={!!kept} booksSay={!!(kept && ((!tpIn && booksNo) || differ))} onJournal={toggleOnce} tick={tick} onProof={setTpProof} onPosted={() => setTick((x) => x + 1)} onChange={() => kick((x) => x + 1)} onUpdated={(m) => { const x = savedOnly(keptMonths(books().salary), co.id).find((k) => k.ym === m); if (x) openKept(m, x.rows); }} />
      : !hand && <JournalPreview co={co} rows={rows} ledgers={led} asOnce={method === "tally" && !!once} />)}
    {rows && chk.ok && method === "tally" && once && owner() && <p className="pr-line"><button type="button" className="linkbtn" onClick={toggleOnce}>Post as Tally Payroll instead</button></p>}
    {kept0.length > 0 && !manual && !(st && st.step === "map") && <KeptMonths list={kept0} onOpen={(m, r) => guard(m, () => openKept(m, r))} onEdit={(m, r) => guard(m, () => openManual(m, r))} />}
    {!(rows && chk.ok) && methodCard}
    <More label="Employees, Form 16 and 24Q" id="salary-tds"><p className="note">Employees’ PAN, tax regime and declarations, the pay register, Form 16 and the 24Q return are on the TDS page, from Tally’s payroll. <button type="button" className="linkbtn" onClick={open24} data-open-24q="">Open them</button></p></More>
  </div>;
}
