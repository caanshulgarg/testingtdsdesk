// Payroll (next-payroll, docs/PAYROLL.md): a client's salary for a month, from any salary sheet, typed in, or copied from last
// month, posted the way the company books salary. A lazy chunk of its own (Books.jsx, books:payroll).
// (next-fix-payroll-redesign, the owner's approved design of 10-Dec-2026) one page, three steps; a finished step folds to one
// line with Change:
//   1. Salary sheet: upload a sheet (a layout seen before is read by its saved rule, no AI; a new one is studied once by
//      FinCom's AI, the owner confirms the mapping, saved for the client and the firm; a workbook of several sheets: which one
//      is asked), or enter by hand, or "Same as last month" (the last month kept, else the last payroll voucher in FinCom's
//      copy of Tally, into the by-hand table to change). Each the same month record, checked, then Keep with the books
//   2. Match to Tally: ONE table, a line per head of the sheet, each earning Dr to its own ledger, each deduction and the net
//      Cr, Dr = Cr; "Post as" Payroll voucher or Journal (the same table: in Tally a pay head is a ledger); Save matching keeps
//      it for the client (lib/payrollLines.js; the night reads the same lines: server/_shared/dailyjournals.js)
//   3. Post to Tally: ONE button. No entry for the month yet: Daily Check's own builder makes it first (assistant-night
//      payroll_now, "Make the entry now"), then FinCom checks it again and posts it (lib/payrollPost.js for a payroll voucher;
//      Daily Check's approveJournal for a journal); Tally's voucher number said.
//      (next-payroll-easy, the owner 15-Dec-2026: "make more arrangement that payroll entries be posted easily") a payroll
//      voucher's press runs a step list by itself (lib/payrollRun.js): the Tally computer on with the company open (waited
//      for), Tally's latest read first, the checks, not booked twice (an employee Tally already has a payroll entry for in
//      the month is left out, Include anyway), then posted; Tally refusing named employees: the others posted in the same
//      press, the refused ones listed with Tally's words, the fix and their own Post now. "Post as a journal instead" a link
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Check, AlertTriangle, Sparkles, ScrollText, Upload, PencilLine, Copy } from "lucide-react";
import * as PS from "../../lib/payrollSheet.js";
// FinCom's own salary format (the owner, 17-Dec-2026): downloaded here, read directly when uploaded
import * as UT from "../../lib/upTemplates.js";
import * as TP from "../../lib/tallyPayroll.js";
import * as TPost from "../../lib/payrollPost.js";
import * as PL from "../../lib/payrollLines.js";
import PostedSay from "./PostedSay.jsx";
import Steps from "./Steps.jsx";
import { payrollOne, payrollSettings } from "../../../../server/_shared/dailyjournals.js";
import { twinFix } from "../../lib/payrollTwins.js";
import { voucherId } from "../../../../server/_shared/dailytrust.js";
import { sheetMonth } from "../../../../server/_shared/nightchecks.js";
import { leftOutSig, keyOf as loKey } from "../../../../server/_shared/payrollleftout.js";
import * as PR from "../../lib/payrollRun.js";
import { inputOf, payrollNowCall, UPDATED } from "../daily/again.js";
import "./payroll.css";
import { NotThroughBlock, ntOn } from "../../parts/NotThrough.jsx";
/* global S, CO, Store, saveBooks, openBooks, toast, Payroll, whoAmI, Cloud, navHome, BookSync, BookItems, SheetImport, SheetFmt, registersLoad, askConfirm, esc, TCloud */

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
// (next-payroll-declutter, the owner 17-Dec-2026: "several unnecessary lines") what is said for the record, not for the
// person to act on, sits behind one "Details" (a native disclosure: in the page, out of sight until opened)
function Details({ label, children, id }) {
  return <details className="pr-details" data-details={id || ""}><summary>{label || null}</summary><div className="pr-details-in">{children}</div></details>;
}
const Ok = ({ ok, children }) => <span className={"pr-chip " + (ok ? "ok" : "bad")}>{ok ? <Check width={13} height={13} aria-hidden="true" /> : <AlertTriangle width={13} height={13} aria-hidden="true" />}{children}</span>;

// (review of 1eca3c7b2) the client's payroll settings as kept here, in FinCom's cloud before the cloud makes the month's entry
// from them (the night and Make now read the client's record there): the record sent now (the firm account's own push, not
// its debounced round) and read back until the cloud's copy has them; else nothing is made or posted, said plainly
// (11-Dec-2026, the owner: "payroll is not posted", "could not save … to its cloud" every time) the cloud's database keeps
// an object's keys in its own order (jsonb: shorter keys first), so the lines are compared key by key, never as text
const sortedLines = (x) => { const l = PL.linesOf(x); return JSON.stringify(Object.keys(l).sort().map((k) => [k, l[k]])); };
const sameSettings = (d, co, ym) => sortedLines(d) === sortedLines(co) && ((d.payrollMethod || {}).value || "") === ((co.payrollMethod || {}).value || "")
  && !!(d.payrollJournal || {})[ym] === !!(co.payrollJournal || {})[ym]
  // (next-payroll-easy) the employees left out of the month (Tally has their salary already), as the cloud's builder reads them
  && leftOutSig(d, ym) === leftOutSig(co, ym);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// (cloud-slow, 11-Dec-2026: the cloud not answering, "Saving the matching to FinCom's cloud…" stayed for ever) the whole wait
// ends within about 30 s (within), each step cut short when the time is up; the cloud's trouble said in its words
export async function coToCloud(co, ym, within = 28000) {
  const firm = (typeof Cloud === "object" && Cloud.st && Cloud.st.firm) || "";
  const end = Date.now() + within, left = () => end - Date.now();
  const cap = (p) => Promise.race([Promise.resolve(p), pause(Math.max(0, left())).then(() => { throw Object.assign(new Error("FinCom’s cloud isn’t answering right now."), { timedOut: true }); })]);
  let last = null;
  try { await cap((Store.chains || {})["companies/" + co.id]); } catch (e) { /* the local copy as it is */ }
  for (let i = 0; i < 4 && left() > 0; i++) {
    for (let w = 0; w < 60 && left() > 0 && typeof cloudBusy !== "undefined" && cloudBusy; w++) await pause(100);
    // (review: "isn't answering" only for a push or read that failed on the network; a read that came back with other
    // settings keeps its own words)
    let lastNow = null;
    try { if (typeof cloudPushNow === "function") await cap(cloudPushNow()); } catch (e) { lastNow = e; /* read back below */ }
    if (left() <= 0) { last = lastNow; break; }
    try { const r = await cap(Cloud.api("clients?select=data" + (firm ? "&firm_id=eq." + encodeURIComponent(firm) : "") + "&id=eq." + encodeURIComponent(co.id), { timeout: Math.max(1000, Math.min(20000, left())) })); const d = (r || [])[0] && r[0].data; lastNow = null;
      if (d && sameSettings(d, co, ym)) return { ok: true }; } catch (e) { lastNow = e; /* tried again */ }
    last = lastNow;
    await pause(Math.max(0, Math.min(250 * (i + 1), left())));
  }
  const down = !!last && (last.timedOut || last.name === "TypeError" || /FinCom’s cloud (isn’t answering|is busy|could not renew)|Failed to fetch|NetworkError|Load failed/.test(String(last.message || "")));
  return { ok: false, why: down ? "FinCom’s cloud isn’t answering right now, so this client’s payroll settings could not be saved there and nothing was made or posted. They are kept on this computer: press Post again when the cloud is back."
    : "FinCom could not save this client’s payroll settings to its cloud just now, so nothing was made or posted. Check the connection, then press Post again." };
}
// for the tests (run_cloud_slow.py)
window.FinComPayroll = Object.assign(window.FinComPayroll || {}, { coToCloud, retire: PR.RETIRE });
// the step's number beside a card's title
const Num = ({ n }) => <span className="pr-num" aria-hidden="true">{n}</span>;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monName = (ym) => (/^\d{6}$/.test(String(ym || "")) ? MONTHS[+ym.slice(4, 6) - 1] : "");
const monFull = (ym) => (monName(ym) ? monName(ym) + " " + ym.slice(0, 4) : "");
const rs2 = (v) => "₹" + PL.inr2(v);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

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
  const m = st.mapping, probs = PS.mappingProblems(m, { month: st.month, labels: head });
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
    {st.near && !st.remapOf && <p className="pr-line note" data-rule-near="">{(st.near.missing && st.near.missing.length
        ? "Like the saved layout “" + st.near.name + "” (" + st.near.same + " of its " + st.near.of + " headings the same), but this sheet has no " + st.near.missing.map((x) => "“" + x + "”").join(", ") + " column" + (st.near.missing.length === 1 ? "" : "s") + ", which it reads. Its other columns are filled in below from the saved layout (no AI): if the sheet has " + (st.near.missing.length === 1 ? "it" : "them") + " under another name, choose " + (st.near.missing.length === 1 ? "it" : "them") + " below, else leave " + (st.near.missing.length === 1 ? "it" : "them") + " out, and save. "
        : "Like the saved layout “" + st.near.name + "” (" + st.near.same + " of its " + st.near.of + " headings the same), but not the same: its columns are filled in below (no AI). Check them and save. ")}
      {onAi && <button type="button" className="linkbtn" data-rule-near-ai="" onClick={onAi}>Ask FinCom’s AI instead</button>}</p>}
    <div className="pr-title"><Num n={1} /><Sparkles width={15} height={15} aria-hidden="true" />{st.remapOf ? "Map again · the saved layout “" + st.remapOf.name + "”, on this sheet. Change any column and save." : st.near && st.near.missing && st.near.missing.length ? "Your saved layout, on this sheet · check the columns once." : <>New layout · {st.aiErr ? "map the columns" : "FinCom’s AI read the columns"}. Check them once.</>}</div>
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
// (next-fix-payroll-redesign) then step 2 matches it to Tally, and step 3 posts it (the month's entry made first when none is)
const nextWords = (ym, method) => ym > curYm() ? "Kept. Daily Check makes its " + (method === "tally" ? "Tally Payroll entry" : "journal") + " after " + PS.monLabel(ym) + " ends."
  : "Kept with the books. Match it to Tally in step 2, then post it in step 3.";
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
    {PS.ruleTotals(r).length > 0 && <span className="bad" data-rule-total-cols={r.id}>{"(reads " + PS.ruleTotals(r).map((t) => "“" + t.label + "”").join(", ") + " as a pay head beside the others, though its heading looks like a total: if it is their total, Map again and choose Not used for it) "}</span>}
    {canWrite() && <><button type="button" className="linkbtn" data-rule-remap={r.id} onClick={() => onRemap(r)}>{remapId === r.id ? "Map again: upload a sheet" : "Map again"}</button>{" · "}
      <button type="button" className="linkbtn danger" data-rule-delete={r.id} onClick={() => del(r)}>Delete</button></>}</li>)}</ul>;
}
// the worksheet read from a workbook of several, with Choose another sheet
function SheetNote({ n, onRepick }) {
  return <p className="pr-line note" data-sheet-which={n.remembered ? "remembered" : "asked"}>{"Worksheet “" + n.n + "” of " + n.of + (n.remembered ? ", as chosen before. " : ". ")}
    {onRepick && <button type="button" className="linkbtn" data-sheet-repick="" onClick={onRepick}>Choose another sheet</button>}</p>;
}
function Summary({ rows, chk, how, rule, onKeep, kept, method, made, skipped, opening, from, added, onRemap, sheetNote, onRepick, twin, onTwin, copied, totalCols, readOnce, dropCols, onDropTotals, fincomNote }) {
  const ym = chk.months[0] || "", left = PS.skippedWords(skipped);
  // (next-payroll-declutter) only the sheet's own total rows left out: said in Details; a row with a name left out stays in view
  const leftQuiet = !!left && (skipped || []).every((x) => x && x.why === "a total row");
  const how2 = how === "rule" ? "Layout " + (from === "firm" ? "learnt for the firm" : "saved") + (rule && rule.at ? " on " + savedDay(rule.at) : "") + ". Read by its saved columns, no AI."
    : how === "fincom" ? "FinCom’s own format: nothing to match, no AI." : "";
  const quiet = [how2, leftQuiet ? left : "", fincomNote || ""].filter(Boolean);
  return <section className="pr-card" data-step="read" data-how={how}>
    {sheetNote && <SheetNote n={sheetNote} onRepick={onRepick} />}
    <div className="pr-title"><Num n={1} />{how === "rule" ? <ScrollText width={15} height={15} aria-hidden="true" /> : <Check width={15} height={15} aria-hidden="true" />}
      {how === "rule" ? "Read by your saved layout" : how === "fincom" ? "Read directly as" : how === "manual" ? "Typed in" : how === "copied" ? (copied || "Copied from last month") : how === "kept" ? "Kept with the books" : "Layout saved"}{rule ? " “" + rule.name + "”" : ""}
      {rule && onRemap && (how === "rule" || how === "saved") && <button type="button" className="linkbtn" data-remap-rule={rule.id} onClick={onRemap}>Map again</button>}</div>
    {added && added.length > 0 && <p className="pr-line note" data-rule-added="">{"Not read (not in the saved layout): " + added.map((x) => "“" + x + "”").join(", ") + ". To read " + (added.length === 1 ? "it" : "them") + ", press Map again."}</p>}
    <p className="pr-line"><b>{PS.monLabel(ym) || "No month"}</b> · {rows.length} employee{rows.length === 1 ? "" : "s"} · gross <b>{rs(chk.tot.gross)}</b> · net <b>{rs(chk.tot.net)}</b> <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length ? chk.bad.length + " to check" : chk.months.length > 1 ? "More than one month" : "Does not add up"}</Ok></p>
    {chk.bad.slice(0, 3).map((b, i) => <p key={i} className="pr-line bad">{b.name}: {b.why.join("; ")}</p>)}
    {chk.bad.length > 3 && <p className="pr-line bad">and {chk.bad.length - 3} more to check (Employees, below).</p>}
    {twin && <div className="pr-warn" data-twin=""><p className="pr-line">{"The sheet has " + twin.from.join(", ") + " twice. The saved layout reads the first " + (twin.from.length === 1 ? "column" : "group") + " (the monthly rate), so " + chk.bad.slice(0, 3).map((b) => b.name).join(", ") + (chk.bad.length > 3 ? " and " + (chk.bad.length - 3) + " more" : "") + (chk.bad.length === 1 ? " does" : " do") + " not add up. With " + twin.to.join(", ") + " (what was earned for the days paid) every employee adds up."}</p>
      {canWrite() ? <div className="pr-acts"><button type="button" className="btn small" onClick={onTwin} data-twin-use="">{"Read " + twin.to.join(", ") + " instead"}</button><span className="note">The layout is saved again this way for every client that uses it.</span></div>
        : <p className="pr-line note" data-twin-off="">Only the owner or staff can change the saved layout: ask them to press “Read {twin.to.join(", ")} instead” here.</p>}</div>}
    {((totalCols || []).length > 0 || (readOnce || []).length > 0) && <div className="pr-warn" data-total-cols={!(totalCols || []).length ? "once" : totalCols.every((t) => t.proven) ? "left-out" : "read"}><p className="pr-line">{PS.totalColWords(totalCols, readOnce)}</p>
      {onDropTotals && dropCols && (canWrite() ? <div className="pr-acts"><button type="button" className="btn small" onClick={onDropTotals} data-total-cols-drop="">{"Save the layout without " + dropCols.map((t) => "“" + t.label + "”").join(", ")}</button><span className="note">The layout is saved again this way for every client that uses it.</span></div>
        : <p className="pr-line note" data-total-cols-off="">Only the owner or staff can change the saved layout: ask them to press “Save the layout without {dropCols.map((t) => t.label).join(", ")}” here.</p>)}</div>}
    {left && !leftQuiet && <p className="pr-line note" data-left-out="">{left}</p>}
    <More label="Employees" id="employees"><Employees rows={rows} chk={chk} />
      {chk.tot.pfEr || chk.tot.esiEr ? <p className="note">Employer’s PF {rs(chk.tot.pfEr)} and ESI {rs(chk.tot.esiEr)}: not in the employee’s pay.</p> : null}</More>
    {quiet.length > 0 && <Details id="read">{quiet.map((w, i) => <p key={i} className="pr-line note" data-left-out={leftQuiet && w === left ? "" : undefined} data-read-how={i === 0 && how2 ? how : undefined} data-fincom-note={fincomNote && w === fincomNote ? "" : undefined}>{w}</p>)}</Details>}
    {onKeep && <div className="pr-acts"><button type="button" className={"btn small" + (kept ? "" : " primary")} disabled={!chk.ok || kept || !!opening} onClick={onKeep} data-keep="">{kept ? "Kept with the books" : "Keep with the books"}</button>
      {!kept && (opening ? <span className="note" data-opening="" role="status">{opening}</span> : <span className="note" data-not-kept="">Not kept yet.</span>)}</div>}
    {kept && chk.ok && !made && <p className="pr-line note" data-next="">{nextWords(ym, method)}</p>}
  </section>;
}

// ---------------------------------------------------------------- 3. manual entry
// the typed rows live on the page (draft), so Cancel, a sheet uploaded meanwhile or the month kept opened again keep them
const draftOf = (rows) => PL.draftOfRows(rows);
// (next-fix-payroll-redesign, the owner 10-Dec-2026: "clients with very few employees have no salary sheet") the by-hand table
// is a first-class way in: a row per employee (Tally's payroll employees offered, or typed), a column per pay head this client
// uses (the step 2 table's, else Tally's earning pay heads: lib/payrollLines.js handHeads), the net and the totals worked out
// as the person types; Done makes the same month record a sheet would (then Keep with the books, steps 2 and 3 unchanged)
const blankOf = (co) => ({ heads: PL.handHeads(co, payData()), t: [{}] });
function Manual({ co, ym, setYm, onDone, draft, setDraft, onCancel, copied }) {
  const { heads, t } = draft || blankOf(co), [nh, setNh] = useState("");
  const setT = (x) => setDraft({ heads, t: x }), setHeads = (h) => setDraft({ heads: h, t });
  const emps = useMemo(() => ((payData().employees || []).filter((e) => e && e.name && !e.group && !e.gone).map((e) => String(e.name))).sort((a, b) => a.localeCompare(b)), [co && co.id]);
  // (30-Nov-2026) a typed row with pay and no name stays in, and is checked: nothing typed is dropped without a word
  const live = PS.typedLive(t, ym, heads), chk = PS.check(live);
  const upd = (i, k, v, sub) => setT(t.map((x, j) => j !== i ? x : sub ? Object.assign({}, x, { [sub]: Object.assign({}, x[sub], { [k]: v }) }) : Object.assign({}, x, { [k]: v })));
  const cell = (i, k, sub, w) => <input inputMode={k === "name" ? "text" : "decimal"} list={k === "name" && emps.length ? "pr-emps" : undefined} aria-label={(w || k) + " row " + (i + 1)} value={(sub ? (t[i][sub] || {})[k] : t[i][k]) || ""} onChange={(ev) => upd(i, k, ev.target.value, sub)} />;
  const drop = (i) => setT(t.length > 1 ? t.filter((x, j) => j !== i) : [{}]);
  return <section className="pr-card" data-step="manual">
    <div className="pr-title"><Num n={1} /><PencilLine width={15} height={15} aria-hidden="true" />{copied ? "Same as last month" : "Enter by hand"} · <label className="pr-inline">Month <input type="month" value={ym.slice(0, 4) + "-" + ym.slice(4)} onChange={(ev) => setYm(ev.target.value.replace("-", ""))} /></label></div>
    {copied && <p className="pr-line" data-copied="">{copied}</p>}
    {emps.length > 0 && <datalist id="pr-emps">{emps.map((n) => <option key={n} value={n} />)}</datalist>}
    <div className="pr-scroll"><table className="pr-tab pr-entry">
      <thead><tr><th>Employee</th><th>Days</th>{heads.earn.map((h) => <th key={h} className="n">{h}</th>)}{!heads.earn.length && <th className="n">Gross</th>}<th className="n">TDS</th><th className="n">PT</th><th className="n">PF</th><th className="n">ESI</th>{heads.ded.map((h) => <th key={h} className="n">{h}</th>)}<th className="n">Net</th><th></th><th></th></tr></thead>
      <tbody>{t.map((x, i) => { const r = PS.typedRow(x, ym, heads), p = r.name || r.gross || r.net ? PS.check([r]).per[0] : null; return <tr key={i} data-entry-row={i}>
        <td>{cell(i, "name", null, "Employee")}</td><td className="d">{cell(i, "days", null, "Days")}</td>{heads.earn.map((h) => <td key={h}>{cell(i, h, "earn", h)}</td>)}{!heads.earn.length && <td>{cell(i, "gross", null, "Gross")}</td>}
        <td>{cell(i, "tds", null, "TDS")}</td><td>{cell(i, "pt", null, "PT")}</td><td>{cell(i, "pf", null, "PF")}</td><td>{cell(i, "esi", null, "ESI")}</td>{heads.ded.map((h) => <td key={h}>{cell(i, h, "ded", h)}</td>)}
        <td className="pr-net"><input inputMode="decimal" aria-label={"Net row " + (i + 1)} placeholder={r.name || r.gross ? PL.inr2(r.net) : ""} value={x.net || ""} onChange={(ev) => upd(i, "net", ev.target.value)} data-net-live={PL.inr2(r.net)} /></td>
        <td>{p && (p.ok ? <Check width={14} height={14} className="pr-ok" aria-label="Gross = net + deductions" /> : <AlertTriangle width={14} height={14} className="pr-bad" aria-label={p.why.join("; ")} />)}</td>
        <td><button type="button" className="linkbtn" onClick={() => drop(i)} aria-label={"Remove row " + (i + 1)} data-remove-row={i}>Remove</button></td></tr>; })}</tbody>
      <tfoot><tr data-totals=""><td>Total · {live.length}</td><td></td>{heads.earn.map((h) => <td key={h} className="n">{rs(live.reduce((s, r) => s + ((r.earn || {})[h] || 0), 0))}</td>)}{!heads.earn.length && <td className="n">{rs(chk.tot.gross)}</td>}<td className="n">{rs(chk.tot.tds)}</td><td className="n">{rs(chk.tot.pt)}</td><td className="n">{rs(chk.tot.pf)}</td><td className="n">{rs(chk.tot.esi)}</td>
        {heads.ded.map((h) => <td key={h} className="n">{rs(live.reduce((s, r) => s + ((r.ded || {})[h] || 0), 0))}</td>)}<td className="n" data-net-total="">{rs(chk.tot.net)}</td><td></td><td></td></tr></tfoot>
    </table></div>
    <p className="pr-line">Gross <b>{rs(chk.tot.gross)}</b> = net {rs(chk.tot.net)} + deductions {rs(chk.tot.gross - chk.tot.net)} {live.length > 0 && <Ok ok={chk.ok}>{chk.ok ? "Adds up" : chk.bad.length + " to check"}</Ok>}</p>
    <div className="pr-acts"><button type="button" className="btn small" onClick={() => setT(t.concat([{}]))} data-add-row="">Add employee</button>
      <span className="pr-inline"><input aria-label="New head" placeholder="Add a head (Bonus)" value={nh} onChange={(ev) => setNh(ev.target.value)} />
        <button type="button" className="linkbtn" disabled={!nh.trim()} onClick={() => { setHeads({ earn: heads.earn.concat([nh.trim()]), ded: heads.ded }); setNh(""); }}>Earning</button>
        <button type="button" className="linkbtn" disabled={!nh.trim()} onClick={() => { setHeads({ earn: heads.earn, ded: heads.ded.concat([nh.trim()]) }); setNh(""); }}>Deduction</button></span>
      <button type="button" className="btn small primary" disabled={!chk.ok} onClick={() => onDone(live)} data-manual-done="">Done</button>
      {!chk.ok && <span className="note" data-manual-why="">{live.length ? (chk.bad[0] ? chk.bad[0].name + ": " + chk.bad[0].why.join("; ") : "The rows do not add up") + "." : "Type at least one employee’s pay."}</span>}
      <button type="button" className="linkbtn" onClick={onCancel} data-manual-cancel="">Cancel</button></div>
  </section>;
}

// ---------------------------------------------------------------- the month's entry: Daily Check's input for this client
function inputFor(co, ledgers) {
  let i; try { i = inputOf(co.id, { ledgers }); } catch (e) { i = { books: books(), ledgers, picks: {}, picksOut: {}, drafts: [], closed: [] }; }
  // (review) the settings of THIS co (a pick being tried is checked before it is kept), not the stored client's
  const s = payrollSettings(co, []);
  i.payroll = Object.assign({}, i.payroll || {}, { method: s.method, journal: s.journal, payable: s.payable, vchType: s.vchType, dedLedgers: s.dedLedgers, ledgers: s.ledgers, lines: s.lines, linesOut: s.linesOut, employer: s.employer, leftOut: s.leftOut });
  return i;
}
// a finished step folded to one line, with Change
function Folded({ n, title, children, onChange, id, extra }) {
  return <section className="pr-card pr-folded" data-step-done={id}>
    <div className="pr-folded-main"><span className="pr-folded-mark" aria-hidden="true"><Check width={16} height={16} strokeWidth={2.5} /></span>
      <div className="pr-folded-w"><h2 className="pr-h2">{n} · {title}</h2>{children}</div></div>
    <div className="pr-folded-acts">{extra}{onChange && <button type="button" className="linkbtn" onClick={onChange} data-change={id}>Change</button>}</div>
  </section>;
}
// step 1, done: where the month came from, its figures, See employees, Upload another sheet
function SheetFolded({ co, st, rows, chk, onChange, onFile }) {
  const [see, setSee] = useState(false), earn = Array.from(new Set(rows.flatMap((r) => Object.keys(r.earn || {}))));
  const rule = st.rule || (rows[0] && /^sheet:/.test(String(rows[0].src || "")) ? liveRules(co).find((r) => "sheet:" + r.id === rows[0].src) : null);
  const from = st.how === "manual" || (st.how === "kept" && rows.every((r) => r.src === "manual")) ? "Typed in by hand" : st.how === "copied" ? String(st.copied || "Copied from last month").replace(/\s*Change any figure\.?$/, "")
    : [st.fileName || st.file || (st.how === "kept" ? "Kept with the books" : "Salary sheet"), st.sheet ? "worksheet “" + st.sheet + "”" : "", rule ? "read with your saved layout" + (earn.length ? " (" + earn.slice(0, 4).join(", ") + (earn.length > 4 ? "…" : "") + ")" : "") : ""].filter(Boolean).join(" · ");
  return <Folded n={1} title="Salary sheet" id="1" onChange={onChange}
    extra={<><button type="button" className="linkbtn" aria-expanded={see} onClick={() => setSee(!see)} data-see-employees="">See employees</button>
      <label className="linkbtn pr-file" data-upload-another="">Upload another sheet<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" aria-label="Upload another salary sheet" data-sheet-in="" onChange={(ev) => { const f = (ev.target.files || [])[0]; ev.target.value = ""; onFile(f); }} /></label></>}>
    <p className="pr-line note" data-sheet-from="">{from}</p>
    <div className="pr-figs" data-figs=""><span><small>Employees</small><b>{rows.length}</b></span><span><small>Gross</small><b>{rs2(chk.tot.gross)}</b></span><span><small>Net pay</small><b>{rs2(chk.tot.net)}</b></span></div>
    {see && <div className="pr-more-in"><Employees rows={rows} chk={chk} /></div>}
  </Folded>;
}

// ---------------------------------------------------------------- 2. how the month goes to Tally (one table)
const POST_AS = [["tally", "Payroll voucher"], ["journal", "Journal"]];
const linesCtx = (co, rows, led, method, inp) => ({ heads: payData().heads || {}, ledgers: led, books: books(), rows, method, inp });
// next-fix-redraw-hangs (FINCOM-APP-STAGING-Z, staging 12-Dec-2026: a frame of 2,124 ms on Payroll just after "Replace
// them", 2,089 of it the browser working out the page's style and layout): "All ledgers" listed every ledger of the books in
// each line's dropdown, 8 lines x 4,188 ledgers = 33,500 options (100,000 elements styled with the browser's own parts)
// put in the page when step 2 opened, and gone over again at each drawing of the page. A long list (over LIST_AT) is put in
// a dropdown when it is first opened (pointer, focus, a key), before its list shows, and kept: the same options in the
// same order; until then the dropdown holds the line's own pick, in its group. tests/run_redraw_hangs.py
const LIST_AT = 400;
function LinePick({ h, v, ctx, onPick }) {
  const o = PL.optionsFor(h, ctx), known = !v || o.fit.includes(v) || o.rest.some((r) => r.ledger === v);
  const [full, setFull] = useState(false), lazy = o.fit.length + o.rest.length > LIST_AT && !full;
  const fit = lazy ? o.fit.filter((l) => l === v) : o.fit, rest = lazy ? o.rest.filter((r) => r.ledger === v) : o.rest, open = lazy ? () => setFull(true) : undefined;
  return <select value={v || ""} disabled={!canWrite()} onChange={(ev) => onPick(h.key, ev.target.value)} aria-label={"Tally ledger for " + h.label} data-line-pick={h.key}
    onPointerDown={open} onMouseDown={open} onTouchStart={open} onFocus={open} onKeyDown={open}>
    <option value="">Pick the ledger</option>
    {!known && <option value={v}>{v} (not in Tally’s list)</option>}
    {o.fit.length > 0 && <optgroup label={PL.kindWords(h)}>{fit.map((l) => <option key={l} value={l}>{l}</option>)}</optgroup>}
    {o.rest.length > 0 && <optgroup label="All ledgers">{rest.map((r) => <option key={r.ledger} value={r.ledger} data-outside="">{"Use “" + r.ledger + "” anyway (under " + r.under + ")"}</option>)}</optgroup>}
  </select>;
}
function MatchStep({ co, rows, ym, led, once, onSaved, onOnce, erAmt }) {
  const method0 = PS.methodOf(co), det = useMemo(() => PS.detectMethod(books()), [co.id]);
  const [postAs, setPostAs] = useState(method0 || det.value || "tally"), [employer, setEmployer] = useState(PL.employerOn(co)), [said, setSaid] = useState("");
  const eff = once ? "journal" : postAs, heads = PL.headsOf(rows, { employer, method: eff });
  const inp = useMemo(() => inputFor(co, led), [co.id, led.length]);
  const ctx = linesCtx(co, rows, led, eff, inp);
  const [lines, setLines] = useState(() => PL.prefill(co, heads, ctx));
  // a head the table did not have (the employer's lines added): filled in as the others were
  const keys = heads.map((h) => h.key).join("|");
  useEffect(() => { const miss = heads.filter((h) => !(h.key in lines)); if (miss.length) setLines((l) => Object.assign(PL.prefill(co, miss, Object.assign({}, ctx, { cur: l })), l)); }, [keys]);
  const pick = (k, v) => { setSaid(""); setLines(Object.assign({}, lines, { [k]: v })); };
  const t = PL.totalsOf(heads), need = PL.needsOf(heads, lines, ctx);
  const erOn = employer && eff === "journal", saved = method0 === postAs && PL.savedAs(co, heads, lines, postAs, erOn);
  const why = !canWrite() ? "Only the owner or staff can save the matching" : postAs !== method0 && !owner() ? "Only the owner chooses how this company posts salary" : need[0] || "";
  const save = () => {
    if (why) return;
    PL.saveLines(co, heads, lines, { method: postAs, employer: erOn, journalNow: eff === "journal", outside: (h, l) => PL.outsideOf(h, l, ctx), by: who() });
    if (postAs !== method0) co.payrollMethod = { value: postAs, by: who(), at: new Date().toISOString(), from: method0 ? "set" : det.value === postAs ? "detected" : "set" };
    saveCo(co); setSaid("Saved for every month"); say("Matching saved for every month."); onSaved && onSaved();
  };
  const mon = monName(ym) || "the month";
  return <section className={"pr-card pr-step" + (saved ? "" : " pr-step-now")} data-step="match" data-match-state={saved ? "saved" : need.length ? "need" : "unsaved"} data-post-as-now={postAs}>
    <div className="pr-step-head">
      <div className="pr-step-intro"><h2 className="pr-h2">2 · How {mon} goes to Tally</h2>
        <p className="pr-lead">FinCom filled these from your Tally. Change a line only if it is wrong.</p></div>
      <div className="pr-postas"><span className="note" id="pr-postas-l">Post as</span>
        <div className="pr-seg" role="group" aria-labelledby="pr-postas-l">{POST_AS.map(([v, w]) => <button key={v} type="button" className={"pr-segb" + (postAs === v ? " on" : "")} aria-pressed={postAs === v} disabled={!owner()} onClick={() => { setSaid(""); setPostAs(v); }} data-post-as={v}>{w}</button>)}</div>
        {!owner() && <span className="note" data-post-as-why="">Only the owner changes this.</span>}</div>
    </div>
    {!method0 && det.value && <p className="pr-line note" data-detected={det.value}>FinCom reads <b>{det.value === "tally" ? "payroll vouchers" : "journals"}</b> from the books: {det.why}. Save matching confirms it.</p>}
    {once && <p className="pr-line pr-warn" data-once="">{monFull(ym)} goes to Tally as a journal this month only, with these same lines. {owner() && <button type="button" className="linkbtn" onClick={onOnce} data-once-off="">Post it as a payroll voucher instead</button>}</p>}
    <div className="pr-scroll pr-match-wrap"><table className="pr-tab pr-match nocards" data-match={heads.length}>
      <thead><tr><th>From the sheet</th><th className="pr-c-drcr">Dr / Cr</th><th className="pr-c-led">Tally pay head / ledger</th><th className="n pr-c-amt">Amount</th></tr></thead>
      <tbody>{heads.map((h) => <tr key={h.key} data-line={h.key} data-side={h.side}>
        <td>{h.kind === "net" ? <b>{h.label}</b> : h.label}</td>
        <td><span className={"pr-tag " + h.side}>{h.side === "dr" ? "Dr" : "Cr"}</span></td>
        <td><LinePick h={h} v={lines[h.key]} ctx={ctx} onPick={pick} /></td>
        <td className="n">{h.kind === "net" ? <b>{PL.inr2(h.amount)}</b> : PL.inr2(h.amount)}</td></tr>)}
        <tr className="pr-match-tot" data-match-totals={t.ok ? "ok" : "bad"}><td colSpan={2}><b>Totals</b></td>
          <td className={t.ok ? "pr-ok" : "pr-bad"}>{t.ok ? "Debit equals credit" : "Debit and credit differ by " + rs2(Math.abs(t.dr - t.cr)) + ": check the sheet"}</td>
          <td className="n"><b>Dr {PL.inr2(t.dr)} · Cr {PL.inr2(t.cr)}</b></td></tr></tbody>
    </table></div>
    {eff === "tally" && <TypePick co={co} />}
    <div className="pr-step-foot">
      {erAmt ? <p className="pr-line note" data-employer-note="">{eff !== "journal" ? "Not in this entry: Employer PF and ESIC (booked separately, as you do now). A payroll voucher carries the employees’ pay only."
        : employer ? <>In this entry: Employer PF and ESIC (Dr their expense, Cr their payable). <button type="button" className="linkbtn" onClick={() => { setSaid(""); setEmployer(false); }} data-employer-off="">Leave them out</button></>
        : <>Not in this entry: Employer Cont PF and Employer Cont ESIC (booked separately, as you do now). <button type="button" className="linkbtn" onClick={() => { setSaid(""); setEmployer(true); }} data-employer-add="">Add them to this entry</button></>}</p> : <span />}
      <div className="pr-acts">{saved ? <span className="pr-chip ok" data-match-saved=""><Check width={13} height={13} aria-hidden="true" />{said || "Saved for every month"}</span>
        : why ? <span className="note" data-match-why="">{why}.</span> : <span className="note" data-match-unsaved="">Not saved yet.</span>}
        <button type="button" className={"btn" + (!saved && !why ? " primary" : "")} disabled={!!why || saved} onClick={save} data-save-match="">Save matching</button></div>
    </div>
  </section>;
}
// the payroll voucher's type (Tally's own "Payroll", or the one this company's payroll entries carry)
function TypePick({ co }) {
  const [, kick] = useState(0), types = TPost.vchTypesOf(payData(), books());
  if (types.length < 2 && !co.payrollVchType) return null;
  return <label className="pr-inline pr-line" data-tp-settings="">Voucher type <select value={co.payrollVchType || ""} disabled={!canWrite()} onChange={(ev) => { const v = ev.target.value; if (v && v !== "Payroll") co.payrollVchType = v; else delete co.payrollVchType; saveCo(co); kick((x) => x + 1); }} aria-label="Payroll voucher type" data-pick-vchtype="">
    {types.map((t) => <option key={t} value={t === "Payroll" ? "" : t}>{t}</option>)}</select></label>;
}

// ---------------------------------------------------------------- 3. post to Tally
function Proof({ res }) {
  const parts = res.proof || [];
  return <div className={"pr-proof " + (res.ok ? "ok" : "bad")} data-proof={res.ok ? "ok" : "bad"} role="status">
    <p className="pr-line">{res.ok ? <Check width={14} height={14} aria-hidden="true" /> : <AlertTriangle width={14} height={14} aria-hidden="true" />} <b>{res.ok ? "Posted to Tally" : "Not posted"}</b></p>
    {parts.map((r) => <p key={r.id} className="pr-line" data-part={r.id}>{r.words}</p>)}
    {!parts.length && <p className="pr-line">{res.ok ? res.words : res.why}</p>}
    {(res.problems || []).length > 1 && <ul className="pr-list">{res.problems.map((w, i) => <li key={i}>{w}.</li>)}</ul>}
  </div>;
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
    {(emp.gaps || []).length > 0 && <div className="pr-warn" data-emp-gaps={emp.gaps.length}><p className="pr-line"><b>Check in Tally before posting</b> (you can still post):</p>
      <ul className="pr-list">{emp.gaps.map((g) => <li key={g.name} data-emp-gap={g.name}>{TPost.gapWords(g, payData())}</li>)}</ul></div>}
  </>;
}
// the month's entry as Daily Check has it (any state but withdrawn), to say what a press of Post found
const LIVE = "ready,held,approving,approved,rejected";
async function madeOf(cid, ym) {
  try { const r = await Cloud.api("night_entries?select=id,state&client_id=eq." + encodeURIComponent(cid) + "&source=eq.payroll&dedupe=eq." + encodeURIComponent(TPost.dedupeOf(ym)) + "&state=in.(" + LIVE + ")&limit=1"); return (r || [])[0] || null; }
  catch (e) { return undefined; }
}
const openDaily = (tab, id) => { try { S.dcTab = tab; S.dcOpen = id || ""; if (typeof navHome === "function") navHome("daily"); } catch (e) { /* stays here */ } };
// what Daily Check said when the month's entry was made from here (Make the entry now: assistant-night payroll_now)
// next-payroll-post-again: the month's parts Tally set aside in its Import Exceptions (Approve stopped: parkedStop), and the
// way out, as the Bank page's two steps: "Deleted in Tally – post again" (a reason), FinCom reads Tally's day again after
// that word, then "I deleted it from Tally's Import Exceptions and Tally does not have it – post again" (a reason): one
// fresh copy, once (payrollPost.againOf). Only a member who may post (the Post button's rule); who and when kept on the draft
const AGAIN_TITLE = { ask: "Set aside in Tally’s Import Exceptions", checking: "Checking Tally before anything is sent again", seen: "In Tally after all: nothing sent", notseen: "Tally does not have it", released: "Ready to post again, once" };
function PostAgain({ co, ym, stop, busy, onPost, onShown }) {
  const [st, setSt] = useState(null), [why, setWhy] = useState(""), [work, setWork] = useState(""), [said, setSaid] = useState(""), [tick, setTick] = useState(0);
  const load = () => import("../../lib/asstEntries.js").then((A) => TPost.againLoad(co, ym, A)).then(setSt).catch(() => {});
  useEffect(() => { let on = true; import("../../lib/asstEntries.js").then((A) => TPost.againLoad(co, ym, A)).then((x) => on && setSt(x)).catch(() => {}); return () => { on = false; }; }, [co.id, ym, stop, busy, tick]);
  // still checking: looked at again every 15 seconds (FinCom asks the day again by itself), so it never waits in silence
  useEffect(() => { if (!st || st.step !== "checking") return undefined; const t = setInterval(() => setTick((x) => x + 1), 15000); return () => clearInterval(t); }, [st && st.step]);
  const shown = !(!st || st.step === "none" || (st.step === "ask" && !stop && !st.aside && !st.used));
  // review of cd839fdce (3): the page's other words soften "leave the copy as it is" while this card is shown
  useEffect(() => { if (onShown) onShown(shown); }, [shown]);
  useEffect(() => () => { if (onShown) onShown(false); }, []);
  if (!shown) return null;
  const may = canWrite(), act = async (fn, then) => {
    setWork(fn === "ask" ? "Keeping your word and asking the Tally computer to read Tally’s day…" : "Releasing…"); setSaid("");
    const A = await import("../../lib/asstEntries.js");
    const r = await (fn === "ask" ? TPost.againAsk : TPost.againConfirm)(co, ym, A, why).catch((x) => ({ ok: false, why: String((x && x.message) || x) }));
    setWork(""); setSaid(r.ok ? r.words : r.why); if (r.ok) setWhy("");
    await load();
    if (r.ok && then) then();
  };
  const reason = (ph) => <label className="pr-again-why"><span>Reason (what you did in Tally; kept with your name)</span><input type="text" value={why} maxLength={400} onChange={(e) => setWhy(e.target.value)} placeholder={ph} data-again-why="" disabled={!!work || !!busy} /></label>;
  return <div className={"pr-warn pr-again" + (st.step === "seen" ? " bad" : "")} data-post-again={st.step} role="status">
    <p className="pr-line"><b>{AGAIN_TITLE[st.step] || ""}</b></p>
    <p className="pr-line" data-again-words="">{st.words}</p>
    {st.step === "ask" && (may ? <>{reason("Deleted FinCom’s copies from Import Exceptions on …")}<div className="pr-acts"><button type="button" className="btn small" disabled={!why.trim() || !!work || !!busy} onClick={() => act("ask")} data-again-ask="">Deleted in Tally – post again</button></div></>
      : <p className="pr-line note">Only the owner or staff can say so.</p>)}
    {st.step === "notseen" && (may ? <>{reason("Deleted them from Import Exceptions on …")}<div className="pr-acts"><button type="button" className="btn small primary" disabled={!why.trim() || !!work || !!busy} onClick={() => act("confirm", onPost)} data-again-confirm="">I deleted it from Tally’s Import Exceptions and Tally does not have it – post again</button></div></>
      : <p className="pr-line note">Only the owner or staff can confirm it.</p>)}
    {st.step === "released" && may && <div className="pr-acts"><button type="button" className="btn small primary" disabled={!!busy || !!work} onClick={onPost} data-again-post="">Post the one fresh copy now</button></div>}
    {(work || said) && <p className="pr-line note" data-again-said="">{work || said}</p>}
  </div>;
}
function NowSaid({ said, label }) {
  if (!said) return null;
  const k = said.kind;
  if (k === "you") return <p className="pr-line" data-now-said="">{said.words} It is on Daily Check › Needs you. <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Daily Check</button></p>;
  if (k === "kept" && said.client) return <p className="pr-line" data-now-said="">{said.words || "Waiting for the client’s answer for " + label + " on Daily Check › From clients."} <button type="button" className="linkbtn" onClick={() => openDaily("clients")} data-now-clients="">Open From clients</button></p>;
  if (k === "kept") return <p className="pr-line" data-now-said="">{said.words || "Daily Check needs you for " + label + "."} <button type="button" className="linkbtn" onClick={() => openDaily("you")} data-now-you="">Open Needs you</button></p>;
  if (said.auto && (k === "made" || k === "updated")) return <p className="pr-line" data-now-said=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> <b>The entry for {label} is updated with the new figures.</b></p>;
  if (k === "made" || k === "updated" || k === "already") return <p className="pr-line note" data-now-said="">{k === "updated" ? "The entry for " + label + " is made again from the salary kept now." : k === "made" ? "The entry for " + label + " is made." : "The entry for " + label + " was made already."}{said.running ? " " + said.words : ""}</p>;
  return <p className="pr-line note" data-now-said="">{said.words}</p>;
}
function PostStep({ co, rows, ym, led, tally, once, kept, saved, onOnce, onUndoOnce, onUpdated, onState, onNext }) {
  const pd = payData(), [, kick] = useState(0), label = PS.monLabel(ym), mon = monName(ym), running = ym === nowYm();
  const [ent, setEnt] = useState(undefined), [busy, setBusy] = useState(""), [res, setRes] = useState(null), [setup, setSetup] = useState(undefined), [past, setPast] = useState([]), [creating, setCreating] = useState(false);
  const [said, setSaid] = useState(null), [tick, setTick] = useState(0), [keepAsk, setKeepAsk] = useState(null);
  const [againOn, setAgainOn] = useState(false), sw = (x) => (againOn ? TPost.softParked(x) : x);
  // (re-review S2) one posting at a time from this page, whatever button started it (a second press while one goes: nothing)
  const postingRef = useRef(false), stopRun = useRef(false), alive = useRef(true);
  useEffect(() => { let on = true; setEnt(undefined); TPost.loadEntry(co.id, ym).then((x) => on && setEnt(x)); return () => { on = false; }; }, [co.id, ym, res, tick]);
  useEffect(() => { let on = true; TPost.setupLink().then((x) => on && setSetup(x)); return () => { on = false; }; }, []);
  // the month's parts as their drafts say (Tally's answer for each; a part held back "waiting for Tally")
  // (a journal: its draft, Tally's voucher id)
  useEffect(() => { let on = true;
    if (tally && ent) import("../../lib/asstEntries.js").then((A) => TPost.proofOf(co.id, ym, A)).then((x) => on && setPast(x || [])).catch(() => {});
    else if (ent && ent.state === "approved") import("../../lib/asstEntries.js").then((A) => A.Drafts.load(co.id)).then((ds) => { if (!on) return;
      setPast((ds || []).filter((d) => d && !d.removed && d.dedupe === TPost.dedupeOf(ym) && !/^dc-tp-/.test(String(d.id || ""))).flatMap((d) => (d.vouchers || []).map((v) => { const r = (d.results || {})[v.id] || {};
        return { id: v.id, ok: !!r.ok, tallyId: String(r.tallyId || ""), words: r.ok ? "Tally created the journal" + (r.tallyId ? " (voucher id " + r.tallyId + ")" : "") + "." : String(r.msg || "") }; }))); }).catch(() => {});
    else setPast([]);
    return () => { on = false; }; }, [tally, ent && ent.id, ent && ent.state, res]);
  // (review 3) the running month's salary just kept (or replaced) and its entry still ready or held: made again by itself
  useEffect(() => { let on = true;
    if (saved && running && canWrite() && cloudOn()) madeOf(co.id, ym).then((x) => { if (!on || !x || (x.state !== "ready" && x.state !== "held")) return;
      setBusy("Updating the entry for " + label + " with the new figures…");
      payrollNowCall(co.id, ym, null).then((r) => { if (!on) return; setBusy(""); setSaid(r.kind === "kept" ? null : Object.assign({}, r, { auto: true })); setTick((t) => t + 1); }); });
    return () => { on = false; }; }, [co.id, ym, saved]);
  const ev = (ent && ent.voucher) || {};
  // (next-payroll-easy) not booked twice: Tally's entries for the month that FinCom did not post naming an employee on the
  // sheet (dupGuard). A payroll voucher's people are left out (co.payrollLeftOut, as the cloud's builder and Approve read
  // it: payrollleftout.js), each unless the person said Include anyway for them; a salary journal is a question to the
  // person (is this month's salary already in it?), the month posted only once they say it is not. Shown before the press
  // as it would be; kept on the client by the press
  const payableG = PL.linesOf(co).net || co.payrollPayable || (ev.kind === "tallyPayroll" ? ev.party : "");
  const dupsNow = tally ? TPost.dupGuard({ ym, rows, pay: pd, books: books(), payable: payableG }) : [];
  const pk = (d) => String(d.vid) + "|" + loKey(d.name);
  const incOf = () => { const m = (co.payrollLeftOut || {})[ym] || {}; return (Array.isArray(m.include) ? m.include : []).filter((x) => x && typeof x === "object"); };
  // (re-review S1) a choice holds only for the voucher as it was when made (its fingerprint): one altered in Tally since is
  // asked again (its people left out until the person says otherwise)
  const fk = (x) => pk(x) + "|" + String(x.fp || ""), jk = (x) => String(x.vid) + "|" + String(x.fp || "");
  const guardOf = (ds, inc) => { const incP = new Set(inc.filter((x) => !x.journal).map(fk)), incJ = new Set(inc.filter((x) => x.journal).map(jk));
    const pays = ds.filter((d) => d.kind === "payroll"), js = ds.filter((d) => d.kind === "journal");
    return { out: pays.filter((d) => !incP.has(fk(d))).map((d) => ({ name: d.name, vid: d.vid, no: d.no, day: d.day, amount: d.amount, emps: d.emps, fp: d.fp, kind: d.kind })),
      include: pays.filter((d) => incP.has(fk(d))).map((d) => ({ vid: d.vid, name: d.name, emps: d.emps, fp: d.fp, no: d.no, amount: d.amount })).concat(js.filter((d) => incJ.has(jk(d))).map((d) => ({ vid: d.vid, journal: true, fp: d.fp, no: d.no, amount: d.amount, names: d.names }))) }; };
  const guardNow = guardOf(dupsNow, incOf()), incKeys = new Set(guardNow.include.filter((x) => !x.journal).map(pk));
  const jAsk = dupsNow.filter((d) => d.kind === "journal" && !guardNow.include.some((x) => x.journal && String(x.vid) === String(d.vid)));
  const [jIn, setJIn] = useState({});
  const coG = tally && leftOutSig({ payrollLeftOut: { [ym]: guardNow } }, ym) !== leftOutSig(co, ym) ? Object.assign({}, co, { payrollLeftOut: Object.assign({}, co.payrollLeftOut, { [ym]: guardNow }) }) : co;
  const base = { co: coG, ym, rows, date: TPost.lastDay(ym), pay: pd, ledgers: led, books: books(), payable: ev.kind === "tallyPayroll" ? ev.party : "" };
  const p = tally ? TPost.prepare(base) : null;
  // the journal as Daily Check's builder makes it now (the step 2 lines): what stops it, or nothing (already in the books)
  const jr = useMemo(() => { if (tally) return null; const br = PS.builderRows(rows); return br.rows ? { r: payrollOne(ym, br.rows, inputFor(co, led)) } : { why: br.why }; }, [tally, rows, led.length, JSON.stringify(PL.linesOf(co)), JSON.stringify(co.payrollJournal || {})]);
  // next-fix-pay-checking (staging 15-Dec-2026: "Checking which computer will post…" for good): settled once the client's
  // books and the firm's computers were asked (TPost.ensureBridgeKnown) or SETTLE_MS went by; then the reason in plain
  // words and Check again (again: asks both afresh), never "Checking…" for good
  // (review F4) againDone: the Check again press already asked (a re-run of the effect for another reason never forces);
  // asking: Check again's ask going on (the button waits for it)
  const [settled, setSettled] = useState(false), [again, setAgain] = useState(0), [asking, setAsking] = useState(false), againDone = useRef(0);
  const br = TPost.bridgeState(co, undefined, { settled, page: true }), cloud = cloudOn(), hidden = TPost.hiddenNamesOf(co);
  const brPending = br.state === "unknown" || !!br.retry;
  // not known yet: the books and the computers asked (when not known), this looked at again every 4 s, and asked again
  // by itself every 20 s (not while the tab is hidden; longer after each ask that did not make it known: ensureBridgeKnown)
  useEffect(() => {
    if (!brPending) return undefined;
    let on = true;
    const done = () => { if (on) { setSettled(true); kick((x) => x + 1); } };
    const force = again > againDone.current; againDone.current = again;
    if (force) setAsking(true);
    TPost.ensureBridgeKnown(co, { force }).then(done, done).finally(() => { if (force) setAsking(false); });
    const s = setTimeout(() => { if (on) setSettled(true); }, TPost.SETTLE_MS);
    const t = setInterval(() => kick((x) => x + 1), 4000), r = setInterval(() => TPost.ensureBridgeKnown(co, { timed: true }).then(done, done), TPost.ASK_MS);
    return () => { on = false; clearTimeout(s); clearInterval(t); clearInterval(r); };
  }, [brPending, co.id, again]);
  const checkAgain = () => { if (asking) return; setSettled(false); setAgain((x) => x + 1); };
  const againBtn = <button type="button" className="linkbtn" onClick={checkAgain} disabled={asking} data-bridge-again="">{TPost.CHECK_AGAIN}</button>;
  const going = ent && ent.state === "approving" && Date.now() - Date.parse(ent.updated_at || 0) < 30 * 60000;
  // (review of 1eca3c7b2) held back for Tally only while part of the month is in Tally; with them, a part-1 voucher Tally refused
  const okParts = past.filter((r) => r.ok && !r.heldBack), names = (rs) => rs.flatMap((r) => (r.employeesIn || []).map((e) => e.name));
  const waitParts = okParts.length ? past.filter((r) => r.heldBack && !r.ok) : [], held = names(waitParts);
  // (a part retired as not in Tally is replaced by a new one: never counted as refused)
  const refusedPart = waitParts.length ? names(past.filter((r) => !r.ok && !r.heldBack && !r.retired && r.state === "failed")) : [];
  const waiting = held.concat(refusedPart.filter((n) => !held.includes(n)));
  const done = (ent && ent.state === "approved") || (res && res.ok && !res.partial);
  const nkey = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const have = new Set(((pd.employees || []).filter((e) => e && !e.group && !e.gone)).map((e) => nkey(e.name)));
  // (next-fix-pay-checking) a name Tally refused that was not in the voucher sent is not offered to be left out (again)
  const refused = [].concat(...((res && res.proof) || []).map((r) => (r.refused || []).filter((n) => !(r.notInVoucher || []).includes(n))));
  const refusedMissing = have.size ? refused.filter((n) => !have.has(nkey(n))) : [];
  const emp = (p && p.employees) || { known: false, missing: [], gaps: [] };
  const fixNames = [];
  // the checklist of a journal (no computer names: the bridge as "the posting bridge")
  // (30-Nov-2026) the month's journal in Tally (FinCom's id in it); the builder finding nothing to make: booked, approved or on its way
  const inT = !tally ? ((books().vouchers || []).find((v) => v && !v.cancel && !v.opt && String(v.narr || "").includes("TDSDesk:" + voucherId("payroll:" + ym))) || null) : null;
  const jBooked = !tally && !!jr && jr.r === null;
  const heads = PL.headsOf(rows, { employer: PL.employerOn(co), method: tally ? "tally" : "journal" }), t = PL.totalsOf(heads);
  const checks = tally ? [] : [
    { k: "ledgers", ok: !(jr && jr.r && !jr.r.entry), w: jr && jr.r && !jr.r.entry ? "Daily Check needs something (below)" : "Every line has its ledger in Tally" },
    { k: "drcr", ok: t.ok, w: t.ok ? "Debit equals credit" : "Debit and credit differ" },
    { k: "posted", ok: !inT && !jBooked, w: inT ? label + "’s journal is in Tally already" : jBooked ? label + "’s salary is in the books, approved, or on its way to Tally" : mon + " not posted before" },
    { k: "bridge", ok: br.state === "ok" || br.state === "old" ? true : null, w: br.state === "ok" || br.state === "old" ? "The posting bridge is ready" : br.state === "none" ? (br.retry ? "The posting computer is not known yet (below)" : "No posting bridge for this company yet") : "Checking the posting bridge…" },
  ];
  const problems = tally ? p.problems.filter((w) => !(emp.known && isEmpLine(w))) : [];
  const jWhy = !tally && jr ? (jr.why || (jr.r && !jr.r.entry ? String(((jr.r.finding || {}).facts || {}).title || "").replace(/^Payroll [A-Za-z]+ \d{4}: /, "").replace(/ \(on the Payroll page, step \d[^)]*\)/, "") : "")) : "";
  // ux wave 2: the employees Tally's payroll lacks, by FinCom's copy of Tally's masters (never when that copy is empty or
  // unknown: Tally decides then); (next-payroll-easy) the press creates them in Tally first when the bridge can
  const lacks = tally && emp.known ? Array.from(new Set((emp.missing || []).concat(refusedMissing || []))) : [];
  const kind = waiting.length ? "rest" : "all";
  // why the one button waits (said beside it), when it cannot be pressed. (next-payroll-easy) a payroll voucher's press is
  // never held back for the Tally computer being off or Tally closed: the press waits for it and carries on by itself
  const wait = !cloud ? "Sign in to the firm account to post."
    : !canWrite() ? "Only the owner or staff can post."
    : creating ? TPost.FLIGHT_WORDS.create
    : going && !busy ? "Someone is posting it now."
    : !kept ? "Keep the salary with the books first (step 1)."
    : !tally ? (inT ? "Already in Tally." : jBooked && !(ent && ent.state === "ready") ? "Already in the books, approved, or on its way to Tally." : jWhy ? jWhy.replace(/\.?$/, ".") : TPost.journalBridgeWait(br))
    : br.state === "old" ? br.words + "."
    : br.state === "none" && !br.retry ? br.words
    : p.missing.length ? "Pick the Tally pay head for " + p.missing.map(TP.keyWords).join(", ") + " in step 2."
    : problems.length ? "Not ready: " + problems[0] + "."
    // a salary journal in Tally for the month naming someone on the sheet: answered first (step 4), the safe way
    : jAsk.length ? (jAsk.some((d) => jIn[d.vid]) ? "Not posted: you said " + label + "’s salary is already in Tally’s journal." : "Answer the question in step 4 first: is " + label + "’s salary already in Tally’s journal?")
    // employees Tally's payroll lacks: the press creates them first when the bridge can; else made in Tally by hand first
    : lacks.length ? (TPost.canCreateEmployees(co) ? "" : (lacks.length === 1 ? "1 employee is not in Tally’s payroll (below). Create this employee in Tally, then post." : lacks.length + " employees are not in Tally’s payroll (below). Create these employees in Tally, then post."))
    : !p.vouchers.length && !guardNow.out.length ? "Nothing to post." : "";
  const total = rows.length;
  const btn = tally ? (kind === "rest" ? "Post these " + plural(waiting.length, "employee") : "Post " + mon + " to Tally") : "Post " + mon + " salary to Tally";
  // again: "Make it again as a journal" pressed (the entry made before was still a payroll voucher)
  // opt (next-fix-pay-stale): {remove: rows of the month FinCom's cloud holds and this copy lacks, the person chose to remove
  // from FinCom's copy (each by its id and the version shown)} or {keep: those rows, kept in the month here instead}
  const post = async (k, accept, again, opt) => {
    if (postingRef.current) return null;
    postingRef.current = true;
    try { return await post0(k, accept, again, opt); } finally { postingRef.current = false; }
  };
  const post0 = async (k, accept, again, opt) => {
    opt = opt || {};
    setBusy("Checking again…"); setRes(null); setSaid(null); setKeepAsk(null);
    // (next-payroll-easy) the books and Tally's payroll as they are now (read again by the press itself), and the names the
    // press gives (the employees Tally refused, the ones created, the ones posted now)
    const baseF = () => Object.assign({}, base, { co, pay: payData(), books: books() });
    const names0 = opt.names || fixNames, lacks0 = opt.lacks || lacks, rest0 = opt.restNames || waiting;
    let r = null, e = ent, rowsNow = rows, baseNow = tally ? baseF() : base, P = tally ? TPost.prepare(baseNow) : p, gone = null;
    // the month's entry as it is now (a press may follow another within the same run: never the one shown before it)
    if (tally && opt.fresh) { try { e = await TPost.loadEntry(co.id, ym); } catch (x) { /* as shown */ } }
    try {
      if (k === "create") {
        setBusy("Creating " + plural(lacks0.length, "employee") + " in Tally…"); setCreating(true);
        let c; try { c = await TPost.createEmployees(co, lacks0, { rows, pay: payData() }); } catch (x) { c = { ok: false, created: [], refused: [], words: String((x && x.message) || x) }; }
        finally { setCreating(false); }
        // a created employee the read does not show yet: on this page's copy until the books are read again (as EmpCheck)
        try { const pdx = books().payroll; if (pdx && Array.isArray(pdx.employees) && c.created.length) { const home = TPost.employeeHome(rows, pdx);
          c.created.forEach((n) => { if (!pdx.employees.some((x) => x && !x.group && nkey(x.name) === nkey(n))) pdx.employees.push({ guid: "new:" + n, name: n, parent: home.parent, category: home.category, group: false, pan: "", joined: "", left: "", designation: "", gone: false, fresh: true }); }); } } catch (x) { /* read again with the books */ }
        if (!c.ok) { setBusy(""); const rr = { ok: false, why: c.words || "Not created in Tally, so nothing was posted." }; setRes(rr); say(rr.why); return; }
        say(c.words); baseNow = baseF(); P = TPost.prepare(baseNow); k = "all";
        // (re-review S2) the press stopped (or the page closed) while they were created: nothing posted, said
        if (opt.fresh && (stopRun.current || !alive.current)) { setBusy(""); const rr = { ok: false, why: c.words + " Stopped before posting: nothing was sent to Tally for the salary." }; setRes(rr); return rr; }
        if (!P.vouchers.length) { setBusy(""); const rr = { ok: false, why: c.words + " Not posted yet: " + (P.problems[0] || "nothing to post") + "." }; setRes(rr); say(rr.why); return; }
      }
      const jm = k === "journal" || !tally;
      if (k === "journal") {
        // (the Fix screen) this month only, as a journal from the same lines: kept on the client first, so Daily Check makes it so
        co.payrollJournal = Object.assign({}, co.payrollJournal, { [ym]: { by: who(), at: new Date().toISOString(), why: names0.length ? "Tally would refuse " + names0.length + " employees" : "chosen on the Payroll page" } }); saveCo(co);
        if (onOnce) onOnce();
      }
      // no entry for the month yet (or a payroll-voucher entry to post as a journal): FinCom makes it first, from the client's
      // settings as the cloud has them, so those are sent there and read back first
      // (next-fix-pay-journal, 14-Dec-2026: November stayed a payroll voucher after "Post November as a journal") the entry
      // of the other kind is made again by this press, both ways (a journal chosen; the payroll voucher chosen again), never
      // while any part of the month is in Tally, on its way or held back for Tally: said plainly, nothing sent
      const tpKind = (x) => ((x && x.voucher) || {}).kind === "tallyPayroll", other = (x) => !!x && (jm ? tpKind(x) : !tpKind(x));
      let made = false;
      if (e && other(e)) {
        const A = await import("../../lib/asstEntries.js");
        if (k === "rest" || await TPost.monthOut(co.id, ym, A)) r = { ok: false, why: "Not posted: part of " + label + " is already in Tally, on its way, or waiting for Tally as a payroll voucher, so FinCom does not change the month’s entry to " + (jm ? "a journal" : "a payroll voucher") + " now. Nothing was sent to Tally."
          + (jm ? (owner() ? " Post the rest as a payroll voucher (Post it as a payroll voucher instead, below), or book it in Tally itself." : " Ask the owner to post the rest as a payroll voucher, or book it in Tally itself.") : "") };
      }
      if (!r && (!e || other(e))) {
        made = true;
        setBusy("Saving the matching to FinCom’s cloud…");
        const fl = await coToCloud(co, ym);
        if (!fl.ok) r = { ok: false, why: fl.why, flush: true };
        else {
          setBusy("Making the entry for " + label + "…");
          const m = await payrollNowCall(co.id, ym, { press: true });
          setSaid(m);
          if (!["made", "updated", "already"].includes(m.kind)) r = { ok: false, why: m.words || "FinCom could not make the entry for " + label + ".", made: true };
          else { e = await TPost.loadEntry(co.id, ym); if (!e || e.state !== "ready") r = { ok: false, why: "The entry for " + label + " is made, but not ready to post (" + (e ? (e.state === "approved" ? "it is posted already" : "it is being posted") : "it is held or set aside on Daily Check") + ")." }; }
        }
      }
      // a journal chosen, but the entry made is still the payroll voucher: never sent as a voucher, said, made again on a press
      // (11-Dec-2026) made again on the press and still the payroll voucher (the cloud gave back "already"): a plain next
      // step, never the same words again in a loop
      if (!r && !jm && e && !tpKind(e)) r = { ok: false, why: "The entry FinCom made for " + label + " is still a journal, not a payroll voucher, so nothing was sent. Press Post again; if it stays, tell support." };
      if (!r && jm && e && (e.voucher || {}).kind === "tallyPayroll") r = { ok: false, remake: true, why: again
        ? "FinCom’s cloud still has the payroll voucher for " + label + ". Press Make it again once more; if it stays, tell support."
        : "The entry FinCom made for " + label + " is still a payroll voucher, not a journal, so nothing was sent." };
      // (next-fix-pay-stale, 14-Dec-2026: November's sheet uploaded again after the night made its entry; Post all said
      // "Changed since last night. Run again." and stopped) the month's entry made from an earlier sheet is made again from
      // the salary kept now by the same press: the matching saved to the cloud, payroll_now (press), the entry read again,
      // checked to be the sheet shown, then posted with the same choice. Once: still different, what differs is said
      // plainly and nothing is sent. Never while part of the month is in Tally, on its way or held back for Tally
      const stale = (x) => !!x && (x.why === TPost.CHANGED || x.changed === true);
      const remake = async (why0) => {
        const A = await import("../../lib/asstEntries.js");
        // next-fix-paystale2: the month's earlier parts settled from Tally first (a part Tally did not take, not in the day read
        // after it, is marked not in Tally): only parts in Tally, on their way or held back keep the month's entry as it is
        if (k !== "rest") { setBusy("Checking " + label + "’s earlier postings in Tally…"); const stl = await TPost.settleMonth(co, ym, A, undefined, { entry: e });
          if (stl.waits.length) return { r: { ok: false, why: stl.waits[0], settleWait: true } }; }
        if (k === "rest" || await TPost.monthOut(co.id, ym, A)) return { r: { ok: false, why: "Not posted: part of " + label + " is already in Tally, on its way, or waiting for Tally, and it was posted from FinCom’s copy as it was. "
          + (why0 ? why0.replace(/^Not posted: /, "").replace(/\.? Nothing was sent to Tally\.$/, "") + ". " : "") + "FinCom does not change the month’s entry now, so nothing more was sent. Correct the salary in Tally itself if it has changed." } };
        setBusy("Updating FinCom’s copy of " + label + " to the sheet kept now…");
        const fl = await coToCloud(co, ym);
        if (!fl.ok) return { r: { ok: false, why: fl.why, flush: true } };
        const m = await payrollNowCall(co.id, ym, { press: true });
        if (!["made", "updated", "already"].includes(m.kind)) { setSaid(m); return { r: { ok: false, why: m.words || "FinCom could not update its copy of " + label + " to the sheet kept now, so nothing was sent to Tally.", made: true } }; }
        const e2 = await TPost.loadEntry(co.id, ym);
        if (!e2 || e2.state !== "ready") return { r: { ok: false, why: "FinCom updated its copy of " + label + ", but it is not ready to post (" + (e2 ? (e2.state === "approved" ? "it is posted already" : "it is being posted") : "it is held or set aside on Daily Check") + "), so nothing was sent to Tally." } };
        return { e: e2 };
      };
      // the figures the cloud's copy has, against the sheet shown: still different after it was made again, said plainly, with
      // (staging 14-Dec-2026: two rows typed by hand for November in FinCom's cloud that this copy never had) the employees
      // that differ, read from the cloud's own salary for the month and named; the rows only the cloud has can then be removed
      // from FinCom's copy, or kept in the month here, by the person (never by FinCom on its own)
      const still = async (x) => { const d = tally ? TPost.entryDiff(x && x.voucher, P.vouchers, P.vouchers.reduce((t, v) => t + v.employees.length, 0)) : "", c = await cloudRowsDiff(co.id, ym, rowsNow);
        const only = c && c.extra.length && !c.missing.length, likeAll = only && c.extra.every((x) => x.like);
        // the month kept as one list in the cloud (nothing removable by id) and every row only it has an employee already
        // on the sheet: said plainly, nothing offered that would post them
        if (only && !c.canRemove && likeAll) return { ok: false, k, accept, why: "Not posted: FinCom’s copy of " + label + " also has " + c.extra.map((x) => x.words).join("; ")
          + ". Each looks like an employee already on the sheet kept here, so FinCom does not post them twice. FinCom’s cloud keeps " + label + " as one list, so they cannot be removed from here: remove them where they were typed (Change by hand on that computer), then post. Nothing was sent to Tally." };
        return { ok: false, k, accept, cloud: only ? c : null, why: "Not posted: FinCom updated its copy of " + label + " from the salary in its cloud, but that still is not the sheet kept here" + (d ? " (" + d + ")" : " (its deductions, date or voucher type differ)")
          + "." + (c && c.words ? " " + c.words : "") + " Nothing was sent to Tally." + (only ? (c.canRemove ? " Remove " + (c.extra.length === 1 ? "it" : "them") + " from FinCom’s copy, or keep " + (c.extra.length === 1 ? "it" : "them") + " in " + label + ", below." : " Keep " + (c.extra.length === 1 ? "it" : "them") + " in " + label + " below, or remove " + (c.extra.length === 1 ? "it" : "them") + " where " + (c.extra.length === 1 ? "it was" : "they were") + " typed.")
            : c && c.missing.length ? " FinCom’s cloud does not have the sheet kept here yet: it is sent with the books; keep this sheet with the books again (step 1) if it stays so." : "") }; };
      // the person's choice on the rows only FinCom's cloud has: removed from FinCom's copy (those still as shown), or kept here.
      // (re-review N2) nothing written unless the month may still be changed: not the rest of a split month, no part of it in
      // Tally, on its way or held back, and its entry still ready
      if (!r && ((opt.remove && opt.remove.length) || (opt.keep && opt.keep.length))) {
        const A = await import("../../lib/asstEntries.js");
        if (k === "rest" || await TPost.monthOut(co.id, ym, A)) r = { ok: false, why: "Nothing changed: part of " + label + " is already in Tally, on its way, or waiting for Tally, so FinCom does not change the month’s salary now. Nothing was sent to Tally." };
        else { const en = await TPost.loadEntry(co.id, ym);
          if (!en || en.state !== "ready") r = { ok: false, why: "Nothing changed: " + label + "’s entry is " + (en ? (en.state === "approved" ? "posted already" : "being posted now") : "not there to post (held or set aside on Daily Check)") + ", so FinCom does not change the month’s salary now. Nothing was sent to Tally." };
          else e = en; }
      }
      if (!r && opt.remove && opt.remove.length) {
        setBusy("Removing " + plural(opt.remove.length, "row") + " from FinCom’s copy of " + label + "…");
        gone = await removeCloudRows(co.id, opt.remove);
        if (gone.why) r = { ok: false, why: gone.why };
      }
      if (!r && opt.keep && opt.keep.length) {
        setBusy("Keeping " + plural(opt.keep.length, "row") + " in " + label + " here…");
        const b = books(), have = new Set((b.salary || []).map((x) => x && x.id).filter(Boolean)), add = opt.keep.map((x) => x.row).filter((x) => x && !(x.id && have.has(x.id)));
        const before = b.salary; b.salary = (b.salary || []).concat(add);
        let sv = null; try { sv = await saveBooks(null, b); } catch (x) { /* kept here */ }
        if (sv && sv.ok === false) { b.salary = before; r = { ok: false, why: "Not kept here, so nothing was sent to Tally." }; }
        else { rowsNow = rows.concat(add); baseNow = Object.assign({}, base, { rows: rowsNow }); P = TPost.prepare(baseNow); if (onUpdated) onUpdated(ym); }
      }
      if (!r && !jm) {
        const sp = k === "part" ? TPost.splitMonth(baseNow, P, names0, { each: !!opt.each }) : null;
        const seen = (sp && !sp.why ? sp.part : P.vouchers).map(TP.payrollVoucherXml);
        const go = (en) => { setBusy("Checking again…"); return TPost.approveTallyPayroll(en, { co, accept: accept === true, seen: accept === true ? undefined : seen, exclude: k === "part" ? names0 : undefined, each: k === "part" && !!opt.each, heldWhy: k === "part" ? opt.heldWhy : undefined, rest: k === "rest" ? rest0 : undefined, booksRead: !!opt.booksRead,
          progress: (v, pj) => setBusy((v.parts > 1 ? "Part " + v.part + " of " + v.parts + ": " : "") + ((pj && pj.message) || "Posting…")) }); };
        // made from an earlier sheet (its gross, net or payable not the sheet shown): made again before anything else
        let again2 = made;
        if (e && again2 && TPost.entryDiff(e.voucher, P.vouchers)) r = await still(e);
        else if (e && TPost.entryDiff(e.voucher, P.vouchers)) { const x = await remake(TPost.staleWords(ym, TPost.entryDiff(e.voucher, P.vouchers, P.vouchers.reduce((t, v) => t + v.employees.length, 0)))); again2 = true; if (x.r) r = x.r; else { e = x.e; if (TPost.entryDiff(e.voucher, P.vouchers)) r = await still(e); } }
        if (!r) r = await go(e);
        // the second check found it made from other salary (deductions, the count): made again once, then posted
        if (stale(r) && !again2) { const why0 = r.why; const x = await remake(why0 === TPost.CHANGED ? "" : why0); again2 = true; if (x.r) r = x.r; else { e = x.e; r = TPost.entryDiff(e.voucher, P.vouchers) ? await still(e) : await go(e); } }
        if (stale(r)) r = await still(e);
      } else if (!r) {
        const out = {}, D = await import("../daily/data.js"), prior = await TPost.priorOf(co.id);
        const go = async (en) => { setBusy("Checking again…"); const okv = await D.approveJournal(en, { prior, out }); const id = String((out.res || {}).tallyId || "");
          return okv ? { ok: true, journal: true, queued: okv === "queued", tallyId: id, words: okv === "queued" ? "Queued for the Tally computer: it posts by itself." : "Tally created the journal" + (id ? " (voucher id " + id + ")" : "") + "." } : { ok: false, why: out.why || "Not posted." }; };
        r = await go(e);
        // the journal made from an earlier sheet: made again from the salary kept now, once, then posted
        if (stale(r) && !made) { const x = await remake(""); if (x.r) r = x.r;
          else if ((x.e.voucher || {}).kind === "tallyPayroll") r = { ok: false, remake: true, why: "The entry FinCom made for " + label + " is still a payroll voucher, not a journal, so nothing was sent." };
          else { e = x.e; out.why = ""; r = await go(e); } }
        if (stale(r)) r = Object.assign({}, r, { why: "Not posted: FinCom updated its copy of " + label + "’s journal, but it still is not what the step 2 lines make from the sheet kept here. Nothing was sent to Tally. Keep this sheet with the books again (step 1) so FinCom’s cloud has it, then post." });
      }
    } catch (x) { r = { ok: false, why: String((x && x.message) || x) }; }
    // what was removed from FinCom's copy, and any row left because it changed since it was shown
    if (gone && !gone.why && r) { const w = gone.words; r = Object.assign({}, r, r.ok ? { words: w + " " + (r.words || "") } : { why: w + " " + (r.why || "") }); }
    setBusy(""); setRes(r); say(r.ok ? r.words : r.why);
    // (review 3) the running month's entry made again from the salary kept now: the sheet shown is the one kept
    if (r && !r.ok && r.why === UPDATED && onUpdated) onUpdated(ym);
    return r;
  };
  const vNo = (res && res.ok ? (res.journal ? [res.tallyId] : (res.proof || []).map((x) => x.tallyId)) : past.filter((x) => x.ok).map((x) => x.tallyId)).filter(Boolean).join(", ");
  const net = p ? p.vouchers.reduce((s, v) => s + v.net, 0) : t.cr;
  // ---------------------------------------------------------------- next-payroll-easy: one press, FinCom runs the steps itself
  // (the owner, 15-Dec-2026) Post <Month> to Tally runs, each step ticking green or saying in one plain line what it is doing
  // or what the person must do: a the Tally computer on with the company open (waited for, carried on by itself); b Tally's
  // latest employees and the month's day book read first (Update now's own read); c the checks (employees, pay heads, the
  // payable; FinCom's entry made or made again in the same press as before); d not booked twice (dupGuard); e posted. Tally
  // refusing named employees: the others posted in the same press, each refused one listed with Tally's words, the fix and
  // its own Post now
  const [run, setRun] = useState(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopRun.current = true; }; }, []);
  const step = (k, st, w) => { if (alive.current) setRun((x) => (x ? Object.assign({}, x, { [k]: { state: st, words: w } }) : x)); };
  const writeGuard = (g) => {
    const all = Object.assign({}, co.payrollLeftOut);
    // (16-Dec-2026, staging: a deleted key never reached the cloud, which kept the old left-out list, so every press said
    // "could not save this client's payroll settings") an empty month is written as an empty list, never deleted
    all[ym] = Object.assign({}, g, { out: g.out || [], include: g.include || [], by: who(), at: new Date().toISOString() });
    co.payrollLeftOut = all;
    saveCo(co);
  };
  // Include anyway: that one person (voucher and name), never the whole voucher
  const includeAnyway = (d, on) => { const inc = incOf().filter((x) => x.journal || pk(x) !== pk(d)).concat(on ? [{ vid: d.vid, name: d.name, emps: d.emps, fp: d.fp }] : []); writeGuard(guardOf(dupsNow, inc)); kick((x) => x + 1); };
  // a salary journal: "it is in there" (nothing posted for the month, said) or "it is not" (posted beside it, kept)
  const answerJ = (d, notIt) => { setJIn((o) => Object.assign({}, o, { [d.vid]: !notIt })); const inc = incOf().filter((x) => !(x.journal && String(x.vid) === String(d.vid))).concat(notIt ? [{ vid: d.vid, journal: true, fp: d.fp }] : []); writeGuard(guardOf(dupsNow, inc)); kick((x) => x + 1); };
  const outNames = new Set(guardNow.out.map((x) => loKey(x.name))), rowsIn = rows.filter((r) => !outNames.has(loKey(r.name)));
  const nIn = (r) => ((r && r.proof) || []).filter((x) => x && x.state === "failed").flatMap((x) => (x.refused || []).filter((n) => !(x.notInVoucher || []).includes(n)));
  const tallySaid = (r, n) => { const f = ((r && r.proof) || []).find((x) => x && x.state === "failed" && (x.refused || []).includes(n)) || {};
    const raw = String(f.said || "").replace(/^Failed:\s*/i, "").replace(/^Tally's reply:[^:]*:\s*/i, ""), segs = raw.split(/\s*\|\s*/).filter(Boolean);
    return (segs.find((x) => x.includes("'" + n + "'") || x.includes("“" + n + "”")) || raw || String(f.msg || "")).trim(); };
  const runningRef = useRef(false);
  const runAll = async () => {
    if (runningRef.current || busy) return;
    runningRef.current = true; stopRun.current = false;
    // the steps still to come keep what they will do, as before the press
    const S0 = (k) => ({ state: "later", words: preview && preview[k] && preview[k].state === "later" ? preview[k].words : "" });
    setRun({ going: true, computer: { state: "now", words: "Looking for the Tally computer…" }, read: S0("read"), checks: S0("checks"), twice: S0("twice"), post: S0("post") });
    const fin = (k, st, w, r) => { step(k, st, w); if (alive.current) setRun((x) => (x ? Object.assign({}, x, { going: false, r: r || null }) : x)); return r || null; };
    const stopped = (k) => fin(k, "bad", "Stopped: nothing more was sent to Tally. Press Post " + mon + " to Tally to carry on.");
    const halt = () => stopRun.current || !alive.current;
    try {
      // a. the Tally computer on, Tally open with the company
      for (;;) {
        const c = PR.computerNow(co, TPost.bridgeState(co, undefined, { settled: true, page: true }));
        if (c.ok) { step("computer", "done", c.words); break; }
        if (c.bad) return fin("computer", "bad", c.words);
        step("computer", "wait", c.words);
        TPost.ensureBridgeKnown(co, { timed: true }).catch(() => {});
        await pause(PR.POLL_MS);
        if (halt()) return stopped("computer");
      }
      // b. Tally's latest, read first
      step("read", "now", "Reading Tally’s latest employees and " + mon + "’s day book…");
      // next-auto-finish (the owner, 16-Dec-2026: "payroll entry should not wait for tally update.. both are separate
      // process"): Update now asked, waited for a few seconds at most; the checks run on the books as last read (said when)
      const rd = await PR.readLatest(co, { label, say: (w) => step("read", "now", w), stop: halt, maxMs: PR.QUICK_MS, quick: true, lastSend: (past || []).reduce((m, x) => Math.max(m, Date.parse((x && x.at) || "") || 0), 0) });
      if (rd.stopped || halt()) return stopped("read");
      // (next-payroll-declutter) one short line; in view (a note) only when those books may miss something entered since
      // (review of 25a2ea9b5) and why they are old: read before this month's last posting, over an hour ago, or at a time not known
      { const rw = String(rd.words || ""), when = (rw.match(/\(((?:today|on )[^)]*IST)\)/) || [])[1] || "", why = (rw.match(/Those books were read (before this month’s last posting|over an hour ago|at a time FinCom does not know)/) || [])[1] || "";
        step("read", rd.late && rd.old ? "note" : "done", rd.late ? "Checked on Tally’s books as last read" + (when ? " (" + when + ")" : "") + (rd.old ? (why ? ", " + why : "") + ": anything entered in Tally after that is not in this check." : ".") : rd.words); }
      kick((x) => x + 1);
      // c. the checks, on what was just read; d. not booked twice
      step("checks", "now", "Checking " + label + " against Tally…");
      const pd2 = payData(), b2 = books();
      const dups = TPost.dupGuard({ ym, rows, pay: pd2, books: b2, payable: payableG }), g2 = guardOf(dups, incOf());
      writeGuard(g2);
      const P2 = TPost.prepare(Object.assign({}, base, { co, pay: pd2, books: b2 }));
      if (P2.missing.length) return fin("checks", "bad", "Pick the Tally pay head for " + P2.missing.map(TP.keyWords).join(", ") + " in step 2 (Change), then press Post " + mon + " to Tally again.");
      const prob2 = P2.problems.filter((w) => !isEmpLine(w));
      if (prob2.length) return fin("checks", "bad", prob2[0] + ".");
      const miss = P2.employees.known ? P2.employees.missing : [], make = miss.length > 0 && TPost.canCreateEmployees(co);
      if (miss.length && !make) return fin("checks", "bad", plural(miss.length, "employee") + " not in Tally’s payroll: " + miss.join(", ") + ". Create " + (miss.length === 1 ? "this employee" : "them") + " in Tally (Gateway of Tally › Create › Payroll Masters: Employee), then press Post " + mon + " to Tally again.");
      step("checks", "done", (miss.length ? plural(miss.length, "employee") + " not in Tally’s payroll (" + miss.join(", ") + "): " + "FinCom creates " + (miss.length === 1 ? "this employee" : "them") + " in Tally first." : (P2.employees.known ? "Every employee is in Tally’s payroll. " : ""))
        + " Pay heads matched; the salary goes to " + P2.payable + ".");
      // a salary journal the person has not answered for: nothing posted (the safe way), the question asked plainly
      const ask = dups.filter((d) => d.kind === "journal" && !g2.include.some((x) => x.journal && String(x.vid) === String(d.vid)));
      if (ask.length) return fin("twice", "bad", ask.map((d) => TPost.dupWords(d, ym)).join(" ") + " Answer it here, then press Post " + mon + " to Tally again: FinCom posts nothing for " + label + " until then.");
      const nOut = g2.out.length;
      step("twice", nOut ? "note" : "done", nOut ? g2.out.map((d) => TPost.dupWords(d, ym) + ": left out so their salary is not booked twice.").join(" ") : "Nobody on the sheet has a payroll entry in Tally for " + label + " yet.");
      if (!P2.vouchers.length && !make) return fin("post", nOut ? "done" : "bad", nOut ? "Nothing to post: everyone on the sheet already has their " + label + " salary in Tally." : "Nothing to post.");
      // e. posted; Tally refusing named employees: the others posted in the same press, each refused one its own part
      const nSend = make ? rows.length - nOut : P2.vouchers.reduce((s, v) => s + v.employees.length, 0);
      if (halt()) return stopped("post");
      step("post", "now", "Posting " + plural(nSend, "employee") + " to Tally…");
      // next-fix-paystale2: the month's earlier parts settled from Tally before anything is posted or made again. next-auto-
      // finish: one sent with no clear answer is checked in Tally's day by FinCom itself (that one day asked of the Tally
      // computer 5 minutes after the send), looked at again every few seconds, then posted as a new entry: nothing to press
      { const A = await import("../../lib/asstEntries.js");
        step("post", "now", "Checking " + label + "’s earlier postings in Tally…");
        let stl = await TPost.settleMonth(co, ym, A);
        const until = Date.now() + PR.FINISH_MS;
        while (stl.waits.length && stl.checking && Date.now() < until) {
          const next = Math.min(Date.now() + 30000, Math.max(Date.now() + 5000, stl.retryAt || 0));
          while (Date.now() < next) {
            if (halt()) return stopped("post");
            step("post", "wait", stl.waits.join(" ") + " Nothing needs pressing.");
            await pause(Math.min(1000, Math.max(50, next - Date.now())));
          }
          stl = await TPost.settleMonth(co, ym, A);
        }
        // next-fix-payroll-stuck: never ends in silence. Still waiting for Tally's day when the page stops checking: said so,
        // with what to press (the press is safe: nothing is sent again until that day is read)
        if (stl.waits.length) return fin("post", "bad", stl.checking ? PR.stopWaitWords(stl.waits[0], mon) : stl.waits[0]);
        if (halt()) return stopped("post");
        step("post", "now", "Posting " + plural(nSend, "employee") + " to Tally…"); }
      let r = await post(make ? "create" : "all", false, false, make ? { lacks: miss, fresh: true } : { fresh: true });
      const ref = nIn(r), sent = nSend;
      if (r && !r.ok && ref.length && ref.length < sent) {
        const heldWhy = Object.fromEntries(ref.map((n) => [n, tallySaid(r, n)])), others = plural(sent - ref.length, "employee");
        // (review of d43c2619a) Tally's refusal still holds FinCom's id for that voucher (a bridge that does not say Tally
        // refused it cleanly): the retire route, as Approve takes it: Tally's copy of the day read again after the refusal
        // (FRESH_MS), then the others posted under a new entry. Said as it goes, with the time left
        const idHeld = ((r && r.proof) || []).some((x) => x && x.state === "failed" && x.idHeld);
        if (idHeld) {
          const until = Date.now() + PR.RETIRE.ms;
          while (Date.now() < until) {
            if (halt()) return stopped("post");
            step("post", "wait", "Tally refused " + ref.join(", ") + ". Its answer still holds FinCom’s id for that voucher, so FinCom reads Tally’s day again after the refusal before posting the other " + others + " as a new entry: " + PR.mmss(until - Date.now()) + " left. Keep this page open.");
            await pause(Math.min(1000, Math.max(50, until - Date.now())));
          }
          step("post", "now", "Reading Tally’s day again after the refusal…");
          await PR.readLatest(co, { label, say: (w) => step("post", "now", w), stop: halt });
          if (halt()) return stopped("post");
        }
        if (halt()) return stopped("post");
        step("post", "now", "Tally refused " + plural(ref.length, "employee") + " (" + ref.join(", ") + "): posting the other " + others + " now…");
        r = await post("part", false, false, { names: ref, each: true, heldWhy, fresh: true });
      }
      // next-auto-finish (review of 4aaba78a6): Tally set a part aside and FinCom Bridge could not number it from the books as
      // last read (needRead): Tally's books read (Update now, by FinCom, waited for this once), then that part sent again ONCE
      // under a fresh id (booksRead lets Approve's one fresh send go); anything else Approve stopped: said, nothing more sent
      if (r && !r.ok && r.needRead) {
        step("post", "wait", r.why);
        await PR.readLatest(co, { label, say: (w) => step("post", "wait", String(r.why).replace(/\s*$/, "") + " " + w), stop: halt });
        if (halt()) return stopped("post");
        step("post", "now", "Sending it again, numbered…");
        r = await post("all", false, false, { fresh: true, booksRead: true });
      }
      if (r && r.ok) return fin("post", r.partial ? "note" : "done", r.partial ? "Posted to Tally, but not everyone: " + plural((r.waiting || []).length, "employee") + " waiting (below)." : "Posted to Tally.", r);
      return fin("post", "bad", (r && r.why) || "Not posted.", r);
    } catch (x) {
      return fin("post", "bad", "Stopped: " + String((x && x.message) || x) + ". Press Post " + mon + " to Tally to try again.");
    } finally {
      runningRef.current = false;
      if (alive.current) setRun((x) => (x && x.going ? Object.assign({}, x, { going: false }) : x));
    }
  };
  // the steps as they stand before a press (the Tally computer live; the rest said, checked by the press)
  const comp = tally ? PR.computerNow(co, br) : null;
  const preview = tally ? {
    computer: comp.ok ? { state: "done", words: comp.words } : comp.bad ? { state: "bad", words: comp.words } : { state: "wait", words: comp.words.replace(/ FinCom looks again[^]*$/, " Press Post: FinCom waits for it and carries on by itself.") },
    read: { state: "later", words: "FinCom asks Tally for its latest employees and " + mon + "’s day book, and does not wait for it: the checks use the books as last read." },
    checks: p.missing.length || problems.length ? { state: "bad", words: wait || problems[0] } : { state: "later", words: "Employees, pay heads, the salary payable and FinCom’s entry, checked on what was read." + (lacks.length ? " Not in Tally’s payroll yet: " + lacks.join(", ") + "." : "") },
    twice: guardNow.out.length || dupsNow.length ? { state: jAsk.length ? "bad" : "note", words: "" } : { state: "later", words: "Tally’s day book checked for a payroll entry for " + label + " already made for anyone on the sheet." },
    post: { state: "later", words: underWords0() },
  } : null;
  function underWords0() { return !p || !p.vouchers.length ? "" : (p.vouchers.length === 1 ? "One payroll voucher" : p.vouchers.length + " payroll vouchers") + ", " + plural(p.vouchers.reduce((s, v) => s + v.employees.length, 0), "employee") + ", " + rs2(net) + " to " + p.payable + ". You will see Tally’s voucher number here."; }
  const steps = run || preview;
  const going2 = !!(run && run.going);
  const state = done ? "posted" : waiting.length ? "waiting" : going2 ? "running" : wait ? "wait" : "ready";
  useEffect(() => { onState && onState({ state, no: vNo, n: waiting.length }); }, [state, vNo, waiting.length]);
  const underWords = kind === "rest" ? "Their own voucher (" + plural(waiting.length, "employee") + "), the last part of " + label + ". The " + plural(total - waiting.length, "employee") + " in Tally already are never posted again."
    : (!ent ? "FinCom makes " + mon + "’s entry, checks it again, then posts. " : "FinCom checks it again first. ")
      + (tally ? underWords0() : "One journal, " + plural(heads.length, "line") + ", Dr = Cr " + rs2(t.dr) + ". You will see Tally’s voucher number here.");
  const press = () => (tally && kind !== "rest" ? runAll() : post(kind));
  const prim = <>{lacks.length > 0 && !done && <p className="pr-line bad" data-tally-lacks={lacks.length}><b>{"Tally doesn’t have: " + lacks.slice(0, 8).join(", ") + (lacks.length > 8 ? " and " + (lacks.length - 8) + " more" : "")}</b>{tally && TPost.canCreateEmployees(co) ? " (employees). The press creates them in Tally first, then posts." : ""}</p>}<div className="pr-acts pr-post-acts">
    <button type="button" className={"btn pr-big" + (wait || busy || going2 ? "" : " primary")} disabled={!!wait || !!busy || going2} onClick={press} data-approve="" data-post-kind={tally && kind !== "rest" ? "run" : kind}>{busy || going2 ? "Posting…" : btn}</button>
    {/* Stop: while FinCom waits for the Tally computer, reads Tally, or waits for the retire route (never mid-posting) */}
    {going2 && ((steps.computer || {}).state === "wait" || (steps.read || {}).state === "now" || (steps.post || {}).state === "wait") ? <button type="button" className="linkbtn" onClick={() => { stopRun.current = true; }} data-run-stop="">Stop waiting</button> : null}
    {busy ? <span className="note" data-busy="" role="status">{busy}</span> : wait ? <span className="note" data-approve-why="">{wait}{br.retry && wait === br.words ? <> {againBtn}</> : null}</span> : !tally || kind === "rest" ? <span className="note" data-post-under="">{underWords}</span> : !run && underWords0() ? <span className="note" data-post-under="">{underWords0().replace(/ You will see Tally’s voucher number here\.$/, "")}</span> : null}
    {/* (review F1) a journal is not held back by the bridge not being known: said under the button, with Check again */}
    {!tally && !busy && !wait && br.retry && <span className="note" data-bridge-note="">{br.words} {againBtn}</span>}
    {tally && !done && !waiting.length && !going2 && owner() && <button type="button" className="linkbtn pr-journal-link" disabled={!!busy || !kept || !cloud} onClick={() => post("journal")} data-post-journal="">Post as a journal instead</button>}
  </div></>;
  const RUN = [["computer", "The Tally computer"], ["read", "Tally’s latest"], ["checks", "Checks"], ["twice", "Not booked twice"], ["post", "Post to Tally"]];
  // (next-payroll-declutter) while it runs every step shows; otherwise only a step that needs the person or changes what
  // they would decide (bad, waiting, a note) stays in view, and the others go behind one Details: "All checks passed" after
  // a press where every step ticked green
  const loud = (k) => { const x = (steps && steps[k]) || { state: "later" }; return going2 || ["bad", "wait", "note", "now"].includes(x.state) || (k === "twice" && dupsNow.length > 0 && !done); };
  const runItem = ([k, w], i) => { const x = steps[k] || { state: "later" };
    return <li key={k} className={"pr-run-i " + x.state} data-run-step={k} data-state={x.state}><span className="pr-run-mark" aria-hidden="true">{x.state === "done" ? <Check width={14} height={14} strokeWidth={2.5} /> : x.state === "bad" ? "!" : x.state === "note" ? "i" : x.state === "now" || x.state === "wait" ? <span className="pr-spin" /> : i + 1}</span>
      <span className="pr-run-w"><b>{w}</b>{k === "twice" && dupsNow.length > 0 && !done ? null : x.words ? <span data-run-words="">{sw(x.words)}</span> : null}
        {k === "twice" && dupsNow.length > 0 && !done && <ul className="pr-list pr-dups" data-dups={dupsNow.length}>{dupsNow.map((d) => {
          if (d.kind === "journal") { const notIt = guardNow.include.some((x) => x.journal && String(x.vid) === String(d.vid)), isIn = !notIt && jIn[d.vid] === true;
            return <li key={"j" + d.vid} data-dup-journal={d.vid} data-dup-state={notIt ? "not-it" : isIn ? "in-it" : "ask"}><b>{TPost.dupWords(d, ym)}</b>{" "}
              {notIt ? <>You said it is not: {label} is posted beside it. {canWrite() && !going2 && !busy && <button type="button" className="linkbtn" onClick={() => answerJ(d, false)} data-journal-undo={d.vid}>Change</button>}</>
                : isIn ? <>You said it is: nothing is posted for {label}, so nobody is paid twice. {canWrite() && !going2 && !busy && <button type="button" className="linkbtn" onClick={() => answerJ(d, true)} data-journal-not={d.vid}>No, it is not: post {label}</button>}</>
                : canWrite() && <span className="pr-acts"><button type="button" className="btn small" disabled={going2 || !!busy} onClick={() => answerJ(d, false)} data-journal-in={d.vid}>Yes, it is in there: don’t post</button>
                  <button type="button" className="linkbtn" disabled={going2 || !!busy} onClick={() => answerJ(d, true)} data-journal-not={d.vid}>No, it is something else: post {label}</button></span>}</li>; }
          const inc = incKeys.has(pk(d));
          return <li key={d.vid + d.name} data-dup={d.name} data-dup-state={inc ? "included" : "out"}>{inc ? TPost.dupWords(d, ym) + ": included anyway, as you chose." : TPost.dupWords(d, ym) + ": left out so their salary is not booked twice."}{" "}
            {canWrite() && !going2 && !busy && <button type="button" className="linkbtn" onClick={() => includeAnyway(d, !inc)} data-include={inc ? undefined : d.name} data-leave-out={inc ? d.name : undefined}>{inc ? "Leave out" : "Include anyway"}</button>}</li>; })}</ul>}
      </span></li>; };
  const runLoud = steps ? RUN.map((r, i) => [r, i]).filter(([r]) => loud(r[0])) : [], runQuiet = steps ? RUN.map((r, i) => [r, i]).filter(([r]) => !loud(r[0])) : [];
  // (review of 25a2ea9b5) "passed" only for steps that ran: a press that stopped early leaves the later ones not run
  const quietDone = runQuiet.every(([r]) => ((steps[r[0]] || {}).state) === "done"), quietLater = runQuiet.every(([r]) => ((steps[r[0]] || {}).state || "later") === "later");
  const allOk = !!run && !going2 && !runLoud.length && quietDone;
  const runList = steps && <div className="pr-run-box" data-run={going2 ? "going" : run ? "ran" : "ready"} aria-live="polite">
    {runLoud.length > 0 && <ol className="pr-run">{runLoud.map(([r, i]) => runItem(r, i))}</ol>}
    {runQuiet.length > 0 && <Details id="run" label={allOk ? <span className="pr-allok" data-all-ok=""><Check width={14} height={14} strokeWidth={2.5} aria-hidden="true" />All checks passed</span> : run ? (quietDone ? "Other checks passed" : quietLater ? "Steps not run yet" : "The other steps") : "What FinCom checks when you press Post"}>
      <ol className="pr-run">{runQuiet.map(([r, i]) => runItem(r, i))}</ol></Details>}
  </div>;
  // the employees held back for Tally, each with Tally's words, the one-line fix and its own Post now
  const fixFor = (n) => { const k = nkey(n), inT = have.size ? have.has(k) : null;
    if (inT === false) return "Create “" + n + "” in Tally (Gateway of Tally › Create › Payroll Masters: Employee), then press Post now.";
    const g = (emp.gaps || []).find((x) => nkey(x.name) === k), hs = g ? Array.from(new Set(g.heads.map((h) => TPost.shortHead(h.head, pd)))) : [];
    // (next-fix-payroll-xml) what FinCom knows said as that: their past payroll entries, never a claim on Tally's salary details
    return "In Tally open Alter › Payroll Masters › Employee › " + n + " › Salary Details: give them each pay head on the sheet" + (hs.length ? " (none of their past payroll entries has " + hs.join(" or ") + (hs.includes("PF") ? "; PF also needs their PF number under Statutory Details" : "") + ")" : "") + ", and check the name has no extra space; then press Post now."; };
  const whyFor = (n) => { const part = waitParts.find((r) => (r.employeesIn || []).some((e) => nkey(e.name) === nkey(n))) || {}, w = part.heldWhy || {}; return w[n] || Object.entries(w).find(([k]) => nkey(k) === nkey(n))?.[1] || ""; };
  // (review of d43c2619a) a person's own Post now only where Approve takes it alone: a part held back for that one employee,
  // part of the month in Tally, and no other refused part (that one goes with the rest: "Post these N")
  const oneOk = (n) => okParts.length > 0 && !refusedPart.length && waitParts.some((r) => (r.employeesIn || []).length === 1 && nkey(r.employeesIn[0].name) === nkey(n));
  const waitList = waiting.length > 0 && <div className="pr-warn" data-waiting={waiting.length}><p className="pr-line"><b>{plural(total - waiting.length - guardNow.out.length, "employee")} posted to Tally{vNo ? " (voucher " + vNo + ")" : ""}. {plural(waiting.length, "employee")} not posted yet:</b></p>
    <ul className="pr-list pr-wait-list">{waiting.map((n) => { const w = whyFor(n); return <li key={n} data-wait-emp={n}><b>{n}</b>{w ? <> · Tally said: <q data-wait-said="">{w}</q></> : refusedPart.includes(n) ? " · Tally refused their voucher" : ""}
      <span className="pr-wait-fix" data-wait-fix="">{fixFor(n)}</span>
      {canWrite() && oneOk(n) && <button type="button" className="btn small" disabled={!!busy || going2 || !cloud} onClick={() => post("rest", false, false, { restNames: [n] })} data-post-one={n}>Post now</button>}</li>; })}</ul></div>;
  // done: Tally's voucher numbers, the totals, Done for <Month>, and next month's sheet
  const okp = past.filter((x) => x.ok), okE = okp.reduce((s, x) => s + (Number(x.employees) || 0), 0), okNet = okp.reduce((s, x) => s + Math.abs(Number(x.net) || 0), 0), okGross = okp.reduce((s, x) => s + (Number(x.gross) || 0), 0);
  const nextYm = (() => { const y = +ym.slice(0, 4), m = +ym.slice(4, 6); return m === 12 ? (y + 1) + "01" : y + String(m + 1).padStart(2, "0"); })();
  return <section className={"pr-card pr-step pr-post" + (done ? "" : " pr-step-now")} data-step="post" data-post={tally ? "tally" : "journal"} data-post-state={state}>
    <h2 className="pr-h2">3 · Post to Tally</h2>
    {done ? <>
      <div className="pr-proof ok" data-proof="ok" data-posted="" role="status"><p className="pr-line"><Check width={16} height={16} aria-hidden="true" /> <b data-done-for="">{tally ? "Done for " + label : label + " salary is in Tally"}{vNo ? (tally ? " · Tally voucher " : ": voucher ") + vNo : ""}</b></p>
        {tally && okE > 0 && <p className="pr-line" data-done-totals="">{plural(okE, "employee") + (okGross ? " · gross " + rs2(okGross) : "") + " · net " + rs2(okNet) + (p && p.payable ? " to " + p.payable : "")}</p>}
        {((res && res.proof) || past.filter((x) => x.ok)).map((r) => <p key={r.id} className="pr-line" data-part={r.id}>{r.words}</p>)}
        {res && res.journal && <p className="pr-line">{res.words}</p>}
        {!res && !past.length && !tally && <p className="pr-line">Approved on Daily Check.</p>}</div>
      {tally && !res && past.length > 0 && <PostedSay total={rowsIn.length} past={past} now={p ? p.vouchers : []} label={label} />}
      {tally && guardNow.out.length > 0 && <ul className="pr-list" data-done-left-out={guardNow.out.length}>{guardNow.out.map((d) => <li key={d.vid + d.name}>{TPost.dupWords(d, ym) + ": left out so their salary is not booked twice."}</li>)}</ul>}
      {tally && run && runList}
      {onNext && <p className="pr-line" data-next-month=""><button type="button" className="btn small" onClick={() => onNext(nextYm)} data-next-month-go="">{"Next: " + monFull(nextYm) + "’s salary sheet"}</button></p>}
    </> : waiting.length ? <>
      {tally && runList}
      {waitList}
      {refusedPart.length > 0 && <p className="pr-line" data-refused-part="">Not posted yet (Tally refused their voucher): {refusedPart.join(", ")}.</p>}
      {prim}
    </> : tally ? <>
      {runList}
      {prim}
    </> : <>
      {(() => { const ck = (c) => <li key={c.k} data-check={c.k} data-ok={c.ok === true ? "yes" : c.ok === false ? "no" : "wait"}><span className={"pr-ck " + (c.ok === true ? "ok" : c.ok === false ? "bad" : "wait")} aria-hidden="true">{c.ok === true ? "✓" : c.ok === false ? "✗" : "…"}</span>{c.w}</li>;
        const off = checks.filter((c) => c.ok !== true), on = checks.filter((c) => c.ok === true);
        return <div data-checks="">{off.length > 0 && <ul className="pr-checks">{off.map(ck)}</ul>}
          {on.length > 0 && <Details id="checks" label={off.length ? "Other checks passed" : <span className="pr-allok" data-all-ok=""><Check width={14} height={14} strokeWidth={2.5} aria-hidden="true" />All checks passed</span>}><ul className="pr-checks">{on.map(ck)}</ul></Details>}</div>; })()}
      {prim}
    </>}
    {!done && tally && br.state === "old" && <p className="pr-line pr-install" data-install=""><AlertTriangle width={14} height={14} aria-hidden="true" /> {br.words.replace(/\(.*? has /, "(the posting computer has ")}.{" "}
      {setup ? <a className="btn small" href={setup.href} download={setup.file} data-bridge-download="">Download FinCom Bridge {setup.version}</a> : <span className="note">Download it on the Tally page.</span>}</p>}
    {!done && tally && !run && br.state !== "ok" && br.state !== "old" && <p className="pr-line note" data-bridge-checking={br.state}>{br.words}</p>}
    {!done && !cloud && <p className="pr-line note" data-no-cloud="">Sign in to the firm account to post.</p>}
    {!done && tally && <EmpCheck co={co} rows={rows} emp={Object.assign({}, emp, { gaps: (emp.gaps || []).filter((g) => !g.history) })} refusedMissing={refusedMissing} approving={!!busy} setCreating={setCreating} onCreated={() => kick((x) => x + 1)} />}
    {/* (next-payroll-declutter) names in Tally with characters nobody sees: FinCom posts them as Tally has them, nothing to do;
        one line, each name behind Details */}
    {!done && hidden.length > 0 && <div className="pr-line note pr-hidden" data-hidden-names={hidden.length}><Details id="hidden-names" label={plural(hidden.length, "name") + " in Tally " + (hidden.length === 1 ? "has" : "have") + " stray spaces or line breaks; FinCom handles " + (hidden.length === 1 ? "it" : "them") + "."}>
      <ul className="pr-list">{hidden.map((h) => <li key={h.kind + "|" + h.exact} data-hidden-name={h.name}>{h.words}</li>)}</ul></Details></div>}
    {!done && problems.length > 0 && <div className="pr-need" data-need=""><p className="pr-line bad"><b>Before posting</b>, Tally needs:</p><ul className="pr-list">{problems.map((w, i) => <li key={i}>{w}.</li>)}</ul></div>}
    {once && !done && <p className="pr-line pr-warn" data-once-undo="">{mon} goes to Tally as a journal this month only.{owner() ? <> <button type="button" className="linkbtn" disabled={!!busy} onClick={onUndoOnce} data-once-off="">Post it as a payroll voucher instead</button></> : " Only the owner can change it back."}</p>}
    {res && res.remake && <div className="pr-acts" data-remake-row=""><button type="button" className="btn small" disabled={!!busy || !canWrite()} onClick={() => post("all", false, true)} data-remake="">Make it again as a journal</button><span className="note">Nothing is sent until the entry is a journal.</span></div>}
    {!(done && said && !said.auto && ["made", "updated", "already"].includes(said.kind)) && <NowSaid said={said} label={label} />}
    {tally && !done && cloud && <PostAgain co={co} ym={ym} stop={!!((res && res.parkedStop) || (run && run.r && run.r.parkedStop))} busy={!!busy || going2} onPost={() => { if (!going2 && !busy) runAll(); }} onShown={setAgainOn} />}
    {res && !res.ok && res.why === UPDATED && <p className="pr-line" data-updated=""><Check width={14} height={14} aria-hidden="true" className="pr-ok" /> {res.why}</p>}
    {res && !res.ok && res.why !== UPDATED && !(waiting.length && nIn(res).length) && <Proof res={sw(res)} />}
    {res && !res.ok && tally && res.why !== UPDATED && <p className="pr-line" data-account="">{TPost.accountWords(rows.length, sw(res))}</p>}
    {res && !res.ok && res.cloud && res.cloud.extra.length > 0 && canWrite() && (() => { const c = res.cloud, likes = c.extra.filter((x) => x.like), keeps = c.extra.filter((x) => !x.like);
      // (re-review N1) a row that looks like an employee already on the sheet (same code, PAN or a close name) is never kept:
      // it would pay them twice. Remove is then the suggested button; Keep keeps only the others (and, when the cloud holds
      // the rows by id, removes the look-alikes with it, said in the confirm)
      const canKeep = keeps.length > 0 && (!likes.length || c.canRemove), sum = (rs, f) => rs.reduce((x, r) => x + (Number(r[f]) || 0), 0), kr = keeps.map((x) => x.row);
      return <div className="pr-warn" data-cloud-only={c.extra.length}>
      <p className="pr-line"><b>{"FinCom’s copy of " + label + " has " + plural(c.extra.length, "row") + " not on the sheet kept here:"}</b></p>
      <ul className="pr-list">{c.extra.map((x) => <li key={x.item || x.row.name} data-cloud-row={x.row.name} data-cloud-like={x.like ? x.like.name : undefined}>{x.words}{x.like && <b>{" Looks like " + x.like.name + " on the sheet (" + x.like.why + ")."}</b>}</li>)}</ul>
      {keepAsk ? <div className="pr-acts" data-keep-ask="">
        <span className="note" data-keep-sum="">{"Keep " + kr.map((r) => r.name).join(", ") + " in " + mon + (likes.length ? " and remove " + likes.map((x) => x.row.name).join(", ") + " from FinCom’s copy" : "") + ": " + plural(rows.length + kr.length, "employee") + ", gross " + PS.inr(sum(rows, "gross") + sum(kr, "gross")) + ", net " + PS.inr(sum(rows, "net") + sum(kr, "net")) + " (the sheet: " + plural(rows.length, "employee") + ", gross " + PS.inr(sum(rows, "gross")) + ", net " + PS.inr(sum(rows, "net")) + "), then posted."}</span>
        <button type="button" className="btn small primary" disabled={!!busy} onClick={() => { setKeepAsk(null); post(res.k || kind, res.accept, false, { keep: keeps, remove: likes }); }} data-keep-yes="">Keep and post</button>
        <button type="button" className="btn small" disabled={!!busy} onClick={() => setKeepAsk(null)} data-keep-no="">Cancel</button></div>
      : <div className="pr-acts">{c.canRemove && <button type="button" className={"btn small" + (likes.length ? " primary" : "")} disabled={!!busy} onClick={() => post(res.k || kind, res.accept, false, { remove: c.extra })} data-cloud-remove="">{"Remove " + (c.extra.length === 1 ? "it" : "these " + c.extra.length) + " from FinCom’s copy of " + label}</button>}
        {canKeep && <button type="button" className="btn small" disabled={!!busy} onClick={() => setKeepAsk(true)} data-cloud-keep="">{likes.length ? "Keep " + (keeps.length === 1 ? keeps[0].row.name : "the other " + keeps.length) + " in " + mon : "Keep " + (keeps.length === 1 ? "it" : "them") + " in " + mon}</button>}
        <span className="note">{canKeep || c.canRemove ? "FinCom then makes " + label + "’s entry again and posts it." : "Remove " + (c.extra.length === 1 ? "it" : "them") + " where " + (c.extra.length === 1 ? "it was" : "they were") + " typed, then post."}</span></div>}</div>; })()}
    {res && res.stuck && res.canAccept && canWrite() && <div className="pr-acts"><button type="button" className="btn small" disabled={!!busy} onClick={() => post("all", true)} data-accept-part="">Accept what is in Tally and post the rest</button></div>}
    {!done && !ent && ent !== undefined && wait && cloud && canWrite() && kept && <p className="pr-line note" data-make-only="">Daily Check makes {label}’s entry tonight. <button type="button" className="linkbtn" disabled={!!busy} onClick={async () => { setBusy("Making the entry for " + label + "…"); const m = await payrollNowCall(co.id, ym, { press: true }); setBusy(""); setSaid(m); setTick((x) => x + 1); }} data-make-now="">Make the entry now</button></p>}
  </section>;
}

// (next-fix-pay-stale) the rows of a month that FinCom's cloud keeps and the sheet shown does not, and the other way round:
// the cloud's salary as the night reads it (client_book_items, joined as BookItems joins them), the month by the night's own
// rule (monthOfRow: sheetMonth, the date first). -> {extra: [{item, seq, at, row, words}], missing: [rows], canRemove, words},
// or null (not read). canRemove: every row only the cloud has is an item of its own (removable by its id)
const nkey2 = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const srcWords = (r) => r.src === "manual" ? "typed in by hand" : /^sheet:/.test(String(r.src || "")) ? "from a salary sheet" : r.src ? String(r.src) : "";
const rowWords = (r) => String(r.name || "(no name)") + " (gross " + PS.inr(Number(r.gross) || 0) + ", net " + PS.inr(Number(r.net) || 0) + (srcWords(r) ? ", " + srcWords(r) : "") + ")";
// (re-review N1) a row only the cloud has that looks like an employee already on the sheet (renamed, typed again): by the
// employee code, then the PAN, then a close name (one name the start of the other, or the same net and the same first name)
// -> {name: the sheet's, why} or null
const up2 = (x) => String(x || "").trim().toUpperCase();
const first = (n) => String(n || "").trim().toLowerCase().split(/[\s,.]+/)[0] || "";
export function likeOf(r, sheet) {
  const code = up2(r.code), pan = up2(r.pan), nk = nkey2(r.name), net = Math.round((Number(r.net) || 0) * 100);
  let m = code && sheet.find((x) => up2(x.code) === code); if (m) return { name: m.name, why: "same code " + String(r.code).trim() };
  m = pan && sheet.find((x) => up2(x.pan) === pan); if (m) return { name: m.name, why: "same PAN" };
  m = nk.length >= 4 && sheet.find((x) => { const k = nkey2(x.name); return k.length >= 4 && k !== nk && (k.startsWith(nk) || nk.startsWith(k)); }); if (m) return { name: m.name, why: "a close name" };
  m = sheet.find((x) => Math.round((Number(x.net) || 0) * 100) === net && first(x.name) && first(x.name) === first(r.name)); if (m) return { name: m.name, why: "the same net and first name" };
  return null;
}
export async function cloudRowsDiff(cid, ym, rows) {
  try {
    if (typeof Cloud !== "object" || typeof BookItems !== "object" || !BookItems.join) return null;
    const rs = ((await Cloud.api("client_book_items?select=item,ord,data,deleted,seq,updated_at&client_id=eq." + encodeURIComponent(cid) + "&key=eq.salary&deleted=eq.false&limit=5000")) || []).filter((r) => r && !r.deleted);
    const all = BookItems.join(rs.map((r) => ({ k: "salary", i: r.item || "", o: r.ord, d: r.data })));
    if (!Array.isArray(all)) return null;
    const byRow = new Map(rs.filter((r) => String(r.item || "")[0] === "#").map((r) => [r.data, r]));
    const cloud = all.filter((r) => r && monthOfRow(r) === ym), here = (rows || []).slice();
    const k = (r) => nkey2(r.name) + "|" + Math.round((Number(r.net) || 0) * 100), left = here.map(k), extra = [];
    cloud.forEach((r) => { const i = left.indexOf(k(r)); if (i >= 0) left[i] = null; else extra.push(r); });
    const cl = cloud.map(k), missing = here.filter((r) => { const i = cl.indexOf(k(r)); if (i >= 0) { cl[i] = null; return false; } return true; });
    const ex = extra.map((r) => { const it = byRow.get(r); return { item: it ? it.item : "", seq: it ? it.seq : null, at: it ? String(it.updated_at || "") : "", row: r, words: rowWords(r), like: likeOf(r, here) }; });
    const say = (xs) => xs.slice(0, 6).map(rowWords).join(", ") + (xs.length > 6 ? " and " + (xs.length - 6) + " more" : "");
    return { extra: ex, missing, canRemove: ex.length > 0 && ex.every((x) => x.item),
      words: [extra.length ? "FinCom’s cloud also has " + say(extra) + " for " + PS.monLabel(ym) + ", not on the sheet kept here." : "",
        missing.length ? "The sheet kept here has " + say(missing) + ", not in FinCom’s cloud." : ""].filter(Boolean).join(" ") };
  } catch (e) { return null; }
}
// (re-review N3) the version is checked here and the removal sent after: a change made in between (a narrow window) is
// removed too, with the server's history keeping it. Follow-up: a conditional-delete RPC (remove only at this seq).
// the rows the person chose to remove from FinCom's copy: each read again and removed only while it is the very version
// shown (its seq and time unchanged, not removed meanwhile), through the books' own save (save_book_items: a removal the
// server keeps in its history). -> {removed: [names], skipped: [names], words} or {why}
export async function removeCloudRows(cid, list) {
  const items = (list || []).filter((x) => x && x.item);
  try {
    const q = items.map((x) => '"' + String(x.item).replace(/"/g, '\\"') + '"').join(",");
    const now = ((await Cloud.api("client_book_items?select=item,seq,updated_at,deleted&client_id=eq." + encodeURIComponent(cid) + "&key=eq.salary&item=in.(" + encodeURIComponent(q) + ")")) || []);
    const cur = new Map(now.map((r) => [r.item, r]));
    const same = (x) => { const c = cur.get(x.item); return !!c && !c.deleted && String(c.seq) === String(x.seq) && String(c.updated_at || "") === x.at; };
    const go = items.filter(same), left = items.filter((x) => !same(x));
    if (go.length) { const r = await Cloud.api("rpc/save_book_items", { method: "POST", body: { p_client: cid, p_items: go.map((x) => ({ k: "salary", i: x.item, del: true })) } });
      if (!r || !r.ok) return { why: "FinCom’s cloud did not take the removal, so nothing was removed or sent to Tally." }; }
    const names = (xs) => xs.map((x) => x.row.name).join(", ");
    return { removed: go.map((x) => x.row.name), skipped: left.map((x) => x.row.name),
      words: (go.length ? "Removed from FinCom’s copy: " + names(go) + "." : "") + (left.length ? (go.length ? " " : "") + "Not removed (changed in FinCom’s copy since it was shown): " + names(left) + "." : "") };
  } catch (e) { return { why: "FinCom could not reach its cloud to remove them (" + String((e && e.message) || e) + "), so nothing was removed or sent to Tally." }; }
}
// (re-review 1) the "Replace them" confirm, when the month's entry is made: what replacing the salary does to it
function madeWords(x, what, ym) {
  const m = PS.monLabel(ym);
  if (x.state === "approved" || x.state === "approving") return " The " + what + " for " + m + " is already approved; replacing the salary does not change the entry already sent to Tally.";
  return " A " + what + " is already made for " + m + "; " + (ym === nowYm() ? "replacing updates it with the new figures." : "it is updated with the new figures tonight.");
}

// ---------------------------------------------------------------- the months kept with the books (b.salary)
// the month of a salary row: the night's own rule (nightchecks sheetMonth: the date first, then the month), else as kept
const monthOfRow = (r) => sheetMonth(r) || String(r.month || String(r.date || "").slice(0, 7).replace("-", ""));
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
const drops = new WeakMap();
function dropOf(st, m) { const c = drops.get(st); if (c && c.m === m) return c.v; const v = PS.dropTotalsPlan(st.rule, st.head, st.grid, st.hi, { month: m }); drops.set(st, { m, v }); return v; }
function twinOf(st, m) { const c = twins.get(st); if (c && c.m === m) return c.v; const v = twinFix(st.rule, st.grid, st.hi, { month: m }); twins.set(st, { m, v }); return v; }
export default function PayrollPage() {
  const co = CO();
  return co ? <PayrollFor co={co} key={co.id} /> : null;
}
// what FinCom's salary format is made with for this client: its pay heads in Tally (else the months kept here), the month
// on the page, the client's name in the file's name
function fincomFor(co, ym) {
  const src = { heads: (payData() || {}).heads, rows: books().cid === co.id ? books().salary : [] }, heads = UT.payHeadsFor(src);
  return { heads, from: heads.from, src, month: ym ? PS.monLabel(ym).replace(" ", "-") : "", client: co.name };
}
function PayrollFor({ co }) {
  const [st, setSt] = useState(null), [manual, setManual] = useState(false), [ym, setYm] = useState(curYm()), [ledgers, setLedgers] = useState([]), [kept, setKept] = useState(false), [sure, setSure] = useState(false), [drafts, setDrafts] = useState({}), [sureMade, setSureMade] = useState(null), [, kick] = useState(0), [made, setMade] = useState(false), [saved, setSaved] = useState(0), [remapId, setRemapId] = useState(""), [showRules, setShowRules] = useState(false);
  // (review) the reading a layout was saved again from: a second press on it (a double click) saves nothing more
  const resaved = useRef(null);
  const autoOpened = useRef("");
  const [open1, setOpen1] = useState(false), [open2, setOpen2] = useState(false), [copied, setCopied] = useState(null), [post, setPost] = useState({ state: "" }), [mtick, setMtick] = useState(0);
  useEffect(() => { let on = true; import("../../lib/asstEntries.js").then((A) => A.clientLedgers(co)).then((l) => { if (on && l) setLedgers(l.map((x) => x.name)); }).catch(() => {}); return () => { on = false; }; }, [co.id]);
  useEffect(() => { if (co && !(S.books && S.books.cid === co.id) && typeof openBooks === "function") Promise.resolve(openBooks(co.id)).then(() => kick((x) => x + 1), () => {}); }, [co && co.id]);
  const method = PS.methodOf(co);
  // the ledgers: the cloud copy's list (as Approve checks them), else the books open here (ledger -> group)
  const led = ledgers.length ? ledgers : Object.keys(books().under || {});
  const take = async (f, o) => {
    if (!f) return;
    setManual(false); setKept(false); setSaved(0); setCopied(null); setOpen1(false); setOpen2(false);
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
      const base = { file: String(f.name || "Salary sheet").replace(/\.[a-z]+$/i, ""), fileName: String(f.name || "Salary sheet"), grid, sheet: book.sheets.length > 1 ? sheet : "", hi, head, month: m0, sheetNote, onRepick: sheetNote ? () => take(f, { force: true }) : null };
      // FinCom's own salary format: read by its columns directly (no layout to match, no AI), the example row left out; the
      // checks and the steps after are every sheet's. One like it with a column taken out, renamed or added: the matching
      // below, as any sheet, and the page says why
      const fc = UT.recognise("payroll", head, book.fincom ? { kind: "payroll" } : null);
      if (fc.ok) {
        const ex = UT.dropExample("payroll", grid, hi), rule = UT.payrollRule(head, sheet, PS);
        setSt(Object.assign(base, { grid: ex.grid }, PS.apply(rule, ex.grid, hi, { month: ym }), { step: "read", rule, how: "fincom", fincomNote: ex.note }));
        return;
      }
      if (fc.near) base.fincomNote = fc.note;
      // the client's saved layout, then the firm's: the very layout, or one whose every mapped column is still here (the
      // columns it does not read named); Map again (from the list) shows the saved layout's columns on this sheet instead
      const found = PS.matchRule(head, sheet, co.payrollFormats, firmRules());
      if (found && remapId && found.rule.id === remapId) { setRemapId(""); setSt(Object.assign({}, base, { step: "map", mapping: PS.ruleMapping(found.rule, head), remapOf: found.rule })); return; }
      if (found) { const rule = found.rule; setSt(Object.assign({}, base, PS.apply(rule, grid, hi, { month: ym }), { step: "read", rule, how: "rule", from: found.from, added: found.added })); return; }
      // (review of d2663d70e) not read by a saved layout, but like one (85% of its headings): its columns filled in, to
      // check and save, FinCom's AI asked only if chosen
      const close = PS.closestRule(head, co.payrollFormats, firmRules());
      if (close) { setSt(Object.assign({}, base, { step: "map", mapping: PS.ruleMapping(close.rule, head), near: { name: close.rule.name, same: close.same, of: close.of, missing: close.missing || [] } })); return; }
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
  const twin = rows && !chk.ok && st.rule && st.grid && !kept && st.how !== "fincom" ? twinOf(st, st.month || ym) : null;
  const useTwin = () => {
    if (!twin || !canWrite() || resaved.current === st) return;
    resaved.current = st;
    putAside(co, st.rule, "mapped again", true);
    const rule = PS.makeRule(st.head, st.sheet, twin.mapping, { by: who(), name: st.rule.name });
    co.payrollFormats = (co.payrollFormats || []).concat([rule]); saveCo(co);
    if (typeof S === "object" && S.firm) { S.firm.payrollFormats = firmRules().concat([Object.assign(JSON.parse(JSON.stringify(rule)), { name: PS.layoutName(st.head) })]); saveFirm(); }
    setSt(Object.assign({}, st, PS.apply(rule, st.grid, st.hi, { month: st.month || ym }), { rule, how: "saved" }));
    say("The layout now reads " + twin.to.join(", ") + ".");
  };
  // (17-Dec-2026) a total the saved layout reads as a pay head: the layout saved again without it, on one press
  // (review) only a column proven the total of the others, and only when the layout without it reads the sheet and every
  // employee adds up (PS.dropTotalsPlan); else nothing is changed and the page says why
  const dropPlan = rows && st.rule && st.grid && !kept && (st.totalCols || []).some((t) => t.proven) ? dropOf(st, st.month || ym) : null;
  const dropTotals = () => {
    if (!dropPlan || !canWrite() || resaved.current === st) return;
    if (!dropPlan.ok) { say(dropPlan.why); return; }
    resaved.current = st;
    const words = dropPlan.cols.map((t) => "“" + t.label + "”").join(", ");
    putAside(co, st.rule, "mapped again", true);
    const rule = PS.makeRule(st.head, st.sheet, dropPlan.mapping, { by: who(), name: st.rule.name });
    co.payrollFormats = (co.payrollFormats || []).concat([rule]); saveCo(co);
    if (typeof S === "object" && S.firm) { S.firm.payrollFormats = firmRules().concat([Object.assign(JSON.parse(JSON.stringify(rule)), { name: PS.layoutName(st.head) })]); saveFirm(); }
    setSt(Object.assign({}, st, { totalCols: null }, PS.apply(rule, st.grid, st.hi, { month: st.month || ym }), { rule, how: "saved" }));
    say("The layout no longer reads " + words + ".");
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
    setKept(true); setSure(false); setSaved(Date.now()); setOpen1(false); if (st && (st.how === "manual" || st.how === "copied")) putDraft(month, null); say(rows.length + " employee" + (rows.length === 1 ? "" : "s") + " kept for " + PS.monLabel(month) + ".");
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
    setYm(k); setSt(null); setKept(false); setSaved(0); setSure(false); setCopied(null); setManual(true);
  };
  // (the owner, 10-Dec-2026) "Same as last month": the last month kept (else the client's last payroll voucher in FinCom's
  // copy of Tally) copied into the by-hand table for this month, ready to change; it goes through Keep with the books and
  // the same checks, and nothing is posted until the person presses Post
  const ymTo = (st && st.step === "read" && st.rows && PS.check(st.rows).months[0]) || ym;
  const last = PL.lastMonthOf(books().salary, ymTo, payData(), monthOfRow);
  const copyLast = async () => {
    if (!last) return;
    const ym = ymTo;
    // (review of 1eca3c7b2) what was typed for the month is replaced only once the person says so
    if (typed(drafts[ym])) {
      const n = drafts[ym].t.filter((x) => String(x.name || "").trim()).length;
      const a = await askConfirm({ title: "Replace what you typed for " + monFull(ym) + "?", ok: "Replace",
        body: "<p>Same as last month puts " + esc(monFull(last.ym)) + "’s figures in the table instead of the " + n + " employee" + (n === 1 ? "" : "s") + " typed for " + esc(monFull(ym)) + ".</p>" });
      if (!a || !a.ok) return;
    }
    setYm(ym);
    const words = "Copied from " + monFull(last.ym) + (last.from === "tally" ? " (Tally payroll voucher" + (last.no ? " " + last.no : "") + ")" : " (kept with the books)") + ". Change any figure.";
    // the net worked out as figures are changed (never last month's net typed in)
    const d = draftOf(last.rows); d.t = d.t.map((x) => Object.assign({}, x, { net: "" }));
    putDraft(ym, d); setCopied({ ym, words }); setSt(null); setKept(false); setSaved(0); setSure(false); setManual(true);
  };
  // the month changed while typing: the rows typed go with it, unless that month has rows of its own (then they are shown,
  // and these stay with their month)
  const manualMonth = (m) => {
    if (!/^\d{6}$/.test(m) || m === ym) return;
    const cur = drafts[ym];
    if (!typed(drafts[m]) && typed(cur)) setDrafts((o) => { const n = Object.assign({}, o); n[m] = cur; delete n[ym]; return n; });
    else if (!typed(drafts[m])) putDraft(m, keptDraft(m) || (cur ? { heads: cur.heads, t: [{}] } : null));
    if (copied) setCopied(Object.assign({}, copied, { ym: m }));
    setYm(m);
  };
  const openKept = (m, r) => { setManual(false); setCopied(null); setYm(m); setSure(false); setSaved(0); setOpen1(false); setOpen2(false); setSt({ step: "read", rows: r, skipped: [], how: "kept", rule: null }); setKept(true); };
  const kept0 = keptMonths(books().salary);
  // (next-fix-payroll-redesign) the page opened on a month kept with the books, nothing else begun: that month opened, where it
  // stands (once for the client and month, so Cancel or Change never reopens it by itself)
  const k0 = kept0.find((x) => x.ym === ym);
  useEffect(() => { const key = co.id + ":" + ym; if (k0 && !st && !manual && autoOpened.current !== key) { autoOpened.current = key; openKept(ym, k0.rows); } }, [co.id, ym, !!k0, !!st, manual]);
  // (review 9) the month of a sheet with no month column: picked at the top (last month at first); a sheet read by its saved
  // rule is read again for the month picked; (next-fix-payroll-redesign) a month kept with the books, nothing being read: opened
  const pickMonth = (v) => {
    const m = String(v || "").replace("-", ""); if (!/^\d{6}$/.test(m)) return;
    const k = kept0.find((x) => x.ym === m);
    setYm(m); setSure(false);
    // the month on the page kept already: the month picked opened as it is kept, or a fresh start
    if (st && (st.how === "kept" || kept)) { if (k) openKept(m, k.rows); else { setSt(null); setKept(false); setOpen1(false); setOpen2(false); } return; }
    setKept(false);
    // (FinCom's format with its Month column blank: the month picked reads it again too)
    if (st && st.step === "read" && st.rule && st.grid && ((!(st.rule.map || {}).month && !(st.rule.map || {}).date) || (st.how === "fincom" && UT.monthBlank(st.grid, st.hi)))) { setSt(Object.assign({}, st, PS.apply(st.rule, st.grid, st.hi, { month: m }))); return; }
    if (k && !st) openKept(m, k.rows);
  };
  const once = month && (co.payrollJournal || {})[month];
  const opening = openFor(co.id) ? "" : books().cid === co.id && books().openFailed ? "These books could not be opened on this page: " + books().openFailed + ". Reload FinCom to try again." : "Opening " + (co.name || "the client") + "’s books…";
  const toggleOnce = () => { co.payrollJournal = Object.assign({}, co.payrollJournal); if (once) delete co.payrollJournal[month]; else co.payrollJournal[month] = { by: who(), at: new Date().toISOString() }; saveCo(co); kick((x) => x + 1); };
  // where the month stands: 1 the salary kept, 2 the table saved for every head, 3 posted (read from the page, changes nothing)
  const s1 = !!(rows && chk.ok && kept);
  const tally = method === "tally" && !once;
  const heads = s1 ? PL.headsOf(rows, { employer: PL.employerOn(co), method: tally ? "tally" : "journal" }) : [];
  const ctx2 = s1 ? linesCtx(co, rows, led, tally ? "tally" : "journal", null) : null;
  const inpP = useMemo(() => (s1 && method && !PL.linesSaved(co) ? inputFor(co, led) : null), [co.id, led.length, s1, method, PL.linesSaved(co)]);
  const need2 = s1 ? PL.needsOf(heads, PL.linesOf(co), ctx2) : [];
  // (review of 1eca3c7b2) a client set up before the table (its method and earlier picks, no lines saved): the table filled in
  // from those settings is taken as saved, and kept so (one who may save it), said on step 2; nobody presses anything again
  const pre = s1 && method && !PL.linesSaved(co) ? PL.prefill(co, heads, Object.assign({}, ctx2, { inp: inpP })) : null;
  const preFull = !!pre && heads.length > 0 && !PL.needsOf(heads, pre, ctx2).length;
  useEffect(() => { if (preFull && canWrite()) { PL.saveLines(co, heads, pre, { method, employer: false, outside: (h, l) => PL.outsideOf(h, l, ctx2), by: who() }); co.payrollLinesInfo.from = "earlier"; saveCo(co); kick((x) => x + 1); } }, [preFull ? co.id + ":" + month : ""]);
  const s2 = s1 && !!method && ((PL.linesSaved(co) && (co.payrollLinesInfo || {}).method === method && !need2.length) || preFull);
  const now = !s1 ? 1 : !s2 ? 2 : 3;
  const mon = PS.monLabel(month || ym);
  const items = [
    { state: rows && !chk.ok ? "attention" : s1 ? "done" : "now", sub: s1 ? plural(rows.length, "employee") + ", all add up" : rows && !chk.ok ? (chk.bad.length ? chk.bad.length + " to check" : "Does not add up") : rows ? "Check, then Keep with the books" : manual ? "Typing in" : st && st.step === "map" ? "Reading the columns" : "Upload, type in, or copy last month" },
    { state: s2 ? "done" : s1 ? (PL.linesSaved(co) && need2.length ? "attention" : "now") : "later", sub: s2 ? plural(heads.length, "line") + ", each to its own ledger" : s1 ? (PL.linesSaved(co) && need2.length ? need2[0] : "Match each head to Tally") : "After step 1" },
    { state: !s2 ? "later" : post.state === "posted" ? "done" : post.state === "waiting" ? "attention" : "now", sub: !s2 ? "After step 2" : post.state === "posted" ? "Posted" + (post.no ? " · voucher " + post.no : "") : post.state === "running" ? "Posting…" : post.state === "waiting" ? plural(post.n, "employee") + " waiting for Tally" : post.state === "wait" ? "Not ready yet" : "Ready" },
  ];
  const erAmt = rows ? rows.some((r) => Number(r.pfEr) || Number(r.esiEr)) : false;
  return <div className="pr" data-payroll="" data-preview={s1 && method ? (tally ? "tally" : "journal") : undefined}>
    {/* next-problem-tabs: the payroll vouchers that did not go into Tally, with the problem, why and what to do */}
    <NotThroughBlock page="payroll" />
    {!ntOn("payroll") && <>
    {!manual && <div className="pr-top"><label className="pr-inline pr-month" data-sheet-month="">Month <input type="month" value={(month || ym).slice(0, 4) + "-" + (month || ym).slice(4)} onChange={(ev) => pickMonth(ev.target.value)} aria-label="Month of the salary sheet" /></label></div>}
    <Steps now={now} items={items} />
    {st && st.fincomNote && st.step !== "read" && <p className="pr-line note" data-fincom-note="">{st.fincomNote}</p>}
    {/* 1. the salary sheet (or typed in, or copied): folded once kept */}
    {s1 && !open1 ? <SheetFolded co={co} st={Object.assign({}, st, { copied: st.copied })} rows={rows} chk={chk} onChange={() => setOpen1(true)} onFile={take} />
      : <>
        {(!st || st.step === "read") && !manual && <section className="pr-card pr-start" data-step-upload="">
          <div className="pr-start-head"><h2 className="pr-h2">1 · Salary sheet</h2>
            {rows && <span className="note">Or start again:</span>}</div>
          <div className="pr-ways" role="group" aria-label="How to give the month’s salaries">
            <label className="btn pr-file pr-way"><Upload width={16} height={16} aria-hidden="true" />Upload salary sheet<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" data-sheet-in="" onChange={(ev) => { const f = (ev.target.files || [])[0]; ev.target.value = ""; take(f); }} /></label>
            <button type="button" className="btn pr-way" onClick={() => openManual()} data-manual=""><PencilLine width={16} height={16} aria-hidden="true" />Enter by hand</button>
            <button type="button" className="btn pr-way" disabled={!last} onClick={copyLast} data-same-last=""><Copy width={16} height={16} aria-hidden="true" />Same as last month
              {/* (next-payroll-declutter) what it copies, in the button itself: a table to change, nothing posted until Post */}
              <small className="pr-way-sub" data-same-from="">{last ? monFull(last.ym) + (last.from === "tally" ? ", from Tally voucher" + (last.no ? " " + last.no : "") : ", kept with the books")
                : "Nothing earlier to copy yet"}</small></button>
          </div>
          <p className="pr-line note pr-start-foot" data-fincom-format="payroll"><button type="button" className="linkbtn" data-fincom-dl="payroll" title="Filled in and uploaded here, it is read directly, with no columns to match." onClick={() => UT.download("payroll", fincomFor(co, ym))}>Download FinCom’s format</button>{" (" + (UT.payHeadsFor(fincomFor(co, ym).src).from === "tally" ? "this client’s pay heads in Tally" : "a column for each pay head") + ")"}
            {liveRules(co).length > 0 && <>{" · "}<button type="button" className="linkbtn" data-rules-open="" aria-expanded={showRules} onClick={() => setShowRules(!showRules)}>{liveRules(co).length} saved layout{liveRules(co).length === 1 ? "" : "s"}</button></>}</p>
          {showRules && <Rules co={co} remapId={remapId} onRemap={(r) => { setRemapId(r.id); say("Upload a salary sheet of the layout “" + r.name + "”: its saved columns are shown on it to change and save."); }} onDone={() => kick((x) => x + 1)} />}
        </section>}
        {st && st.step === "map" && (st.busy ? <section className="pr-card"><p className="pr-line note">Reading the columns…</p></section> : <MapStep st={st} setSt={setSt} co={co} onAi={() => askAi(st)} />)}
        {manual && <Manual co={co} ym={ym} setYm={manualMonth} draft={draft} setDraft={(d) => putDraft(ym, d)} copied={copied && copied.words} onCancel={() => { setManual(false); setCopied(null); }}
          onDone={(r) => { setManual(false); setSt({ step: "read", rows: r, skipped: [], how: copied ? "copied" : "manual", copied: copied && copied.words, rule: null }); }} />}
        {rows && <Summary from={st.from} added={st.added} sheetNote={st.sheetNote} onRepick={st.onRepick} onRemap={st.rule && st.grid && (st.how === "rule" || st.how === "saved") ? () => setSt(Object.assign({}, st, { step: "map", mapping: PS.ruleMapping(st.rule, st.head), remapOf: st.rule })) : null} rows={rows} chk={chk} how={st.how} copied={st.copied} rule={st.rule} twin={twin} onTwin={useTwin} totalCols={st.totalCols} readOnce={st.readOnce} dropCols={dropPlan && dropPlan.ok ? dropPlan.cols : null} onDropTotals={dropPlan && dropPlan.ok ? dropTotals : null} onKeep={keep} kept={kept} method={method} made={made} skipped={st.skipped} opening={opening} fincomNote={st.fincomNote} />}
        {rows && sure && was.n > 0 && <p className="pr-line pr-warn" data-replace-warn="">{PS.monLabel(was.months[0] || month)} already has {was.n} employee{was.n === 1 ? "" : "s"} kept with the books{was.tax ? ", " + was.tax + " of them with 24Q’s figures" : ""}. Keeping this sheet replaces them.{sureMade ? madeWords(sureMade, method === "tally" && !once ? "Tally Payroll entry" : "journal", month) : ""}{was.tax ? " " + was.carried.length + " employee" + (was.carried.length === 1 ? "" : "s") + " carry over their exemptions, deductions, regime and PAN (matched by code, PAN or name)" + (was.missed.length ? "; not carried over, as this sheet has no one of the same code, PAN or name: " + was.missed.slice(0, 8).join(", ") + (was.missed.length > 8 ? " and " + (was.missed.length - 8) + " more" : "") : "") + "." : ""} <button type="button" className="btn small" disabled={sureMade === undefined || !!opening} onClick={keep} data-keep-sure="">Replace them</button>{opening && <span className="note" data-opening="" role="status"> {opening}</span>} <button type="button" className="linkbtn" onClick={() => setSure(false)}>Cancel</button></p>}
        {s1 && open1 && <p className="pr-line"><button type="button" className="linkbtn" onClick={() => setOpen1(false)} data-fold="1">Done: fold step 1</button></p>}
      </>}
    {/* 2. how the month goes to Tally: folded once saved for every head */}
    {s1 && (s2 && !open2 ? <Folded n={2} title="Match to Tally" id="2" onChange={() => setOpen2(true)}><p className="pr-line note" data-match-sum="">{plural(heads.length, "line")}, Dr = Cr · {tally ? "Payroll voucher" : once ? "Journal, " + mon + " only" : "Journal"} · each head to its own ledger{(co.payrollLinesInfo || {}).from === "earlier" || preFull ? " · Matching taken from your earlier settings" : ""}</p></Folded>
      : <MatchStep key={month + ":" + mtick + ":" + (led.length ? "l" : "") + ":" + heads.map((h) => h.key).join("|")} co={co} rows={rows} ym={month} led={led} once={!!once} erAmt={erAmt} onOnce={toggleOnce} onSaved={() => { setOpen2(false); setMtick((x) => x + 1); kick((x) => x + 1); }} />)}
    {/* 3. post to Tally: one button */}
    {s2 && <PostStep key={month} co={co} rows={rows} ym={month} led={led} tally={tally} once={!!once} kept={kept} saved={saved} onState={setPost} onOnce={() => kick((x) => x + 1)} onUndoOnce={toggleOnce}
      onUpdated={(m) => { const x = keptMonths(books().salary).find((k) => k.ym === m); if (x) openKept(m, x.rows); }}
      onNext={(m) => { setSt(null); setKept(false); setManual(false); setCopied(null); setOpen1(false); setOpen2(false); setSaved(0); setSure(false); setYm(m); try { window.scrollTo(0, 0); } catch (e) { /* stays */ } }} />}
    {kept0.length > 0 && !manual && !(st && st.step === "map") && <KeptMonths list={kept0} onOpen={openKept} onEdit={(m, r) => openManual(m, r)} />}
    </>}
  </div>;
}
