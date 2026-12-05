// The checks over a bank statement: the balance from FinCom's copy, the reconciliation with Tally (what to post, delete or
// replace), lines marked posted that Tally no longer has, entries in Tally twice or under the wrong date, the lines being
// shown, a statement whose running balance breaks, and the report of the last posting. Was bankBalanceHtml,
// bankBalanceInner, reconHtml, goneHtml, dupFindHtml, bankFocusHtml, focusBtn (src/js/24), fixBanner (src/js/21) and
// postReportHtml (src/js/26). The work is in src/js; buttons go through bankAct, bankFocusGo, reconPick, reconExcelGo.

import "../../../src/js/99-screen-parts.js";
import { useEffect } from "react";
import "../lib/vendorRecon.js";
import Button from "./Button.jsx";

const Btn = ({ act, className = "btn small", children, disabled, title, ...rest }) => <button className={className} disabled={disabled} title={title} onClick={() => bankAct(act)} {...rest}>{children}</button>;
const inr = (v) => money(v || 0), abs = (v) => money(Math.abs(v || 0));
const plural2 = (n, one, many) => n + (n === 1 ? one : many);

// show only some lines of the statement, with what they are
// the cloud's refusal starts "Choose the Tally company …", which the banner's heading already says: said once
// 19-Nov-2026 (owner): lines of the last posting with the same words are one item, "39 lines (02-Sep-2026 to
// 15-Oct-2026) — Tally made none of them. …"; lines with words of their own stay one item each, as before
export function failedItems(failed){
  const groups = new Map(), rows = new Map(((typeof B === "function" && B()) || { rows: [] }).rows.map((r) => [r.id, r]));
  failed.forEach((f) => { const k = f.msg || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); });
  return [...groups.values()].flatMap((g) => {
    if (g.length < 2) return g.map((f) => f.what + " — " + f.msg);
    const ds = g.map((f) => (rows.get(f.id) || {}).date).filter(Boolean).sort(), span = ds.length ? " (" + fmtDate(ds[0]) + (ds[ds.length - 1] !== ds[0] ? " to " + fmtDate(ds[ds.length - 1]) : "") + ")" : "";
    return [g.length + " lines" + span + " — " + String(g[0].msg || "").replace(/^Tally made none of the \d+ lines\./, "Tally made none of them.")];
  });
}
export function notAllowedRest(msg){ return String(msg || "").replace(/^\s*choose the tally company.*?may post to[^.]*\.\s*/i, ""); }
export function FocusBtn({ title, ids, label, note }) {
  if (!ids || !ids.length) return null;
  return <button className="linkbtn" onClick={() => bankFocusGo(title, ids, note)}>{label || "Show " + (ids.length === 1 ? "this line" : "these " + ids.length + " lines")}</button>;
}

// the bank ledger's balance from FinCom's copy (Tally is never asked for a balance: FinCom Bridge 2.1.4), with "Balance
// from FinCom's copy · books as of 15:34". After a posting, only once the entries posted are read back (in Tally and in
// the copy): until then "Posted · balance not yet checked", and checked by itself once they are. Never an error
function BalanceInner({ st }) {
  const b = B(), t = st.tallyBal, live = Bridge.on() && Bridge.up();
  const copy = typeof TCloud === "object" && TCloud.on();
  const waiting = typeof bankNotReadBack === "function" ? bankNotReadBack(b.rows, b.cid).length : 0;
  // posted and waiting for the read-back: the copy's state looked at every half a minute; checked once read back
  useEffect(() => {
    if (!t || !t.pending || b.balBusy) return undefined;
    if (!waiting) { const id = setTimeout(() => checkBankBalance({ quiet: true }), Math.max(0, 10000 - (Date.now() - (t.at || 0)))); return () => clearTimeout(id); }
    const id = setInterval(() => { if (copy) TCloud.status(b.cid, true).then(() => render(), () => {}); }, 30000);
    return () => clearInterval(id);
  }, [t && t.at, t && t.pending, waiting, b.balBusy]);
  const btn = copy || live ? <Btn act="bankBalCheck" disabled={!!b.balBusy}>{b.balBusy ? "Checking…" : t ? "Check again" : "Check with FinCom's copy"}</Btn> : null;
  const line = t && (t.line || (typeof copyLine === "function" ? copyLine(b.cid) : ""));
  const when = <>{line && <span className="muted" data-copy-line="" style={{ display: "block" }}>{line}</span>}{t && t.at && <span className="muted">{"checked " + fmtDateTime(t.at)}</span>}</>;
  const Box = ({ cls, children }) => <div className={"bk-balbox bk-bal" + (cls ? " " + cls : "")}>{children}{btn}<button className="icon bk-x" title="Close" aria-label="Close" onClick={() => bankAct("balHide")}>×</button></div>;
  if (!t) return <Box><div><b>Balance in FinCom's copy:</b> <span className="muted">{"not checked yet." + (copy ? " FinCom checks it after every posting, once the entries posted are read back." : "")}</span></div></Box>;
  if (t.pending) return <Box><div data-bal-pending=""><b>Posted · balance not yet checked</b> <span className="muted">{"(" + plural2(t.pending, " entry", " entries") + " posted, not read back yet: the balance is checked once " + (t.pending === 1 ? "it is" : "they are") + " confirmed in Tally and in FinCom's copy)"}</span></div></Box>;
  // not answered yet (or a check from before, with Tally's error): said, never as an error
  if (t.notYet || t.error) return <Box><div data-bal-notyet=""><b>Balance not yet checked</b> <span className="muted">{"· " + (t.notYet || "FinCom's copy has not answered yet") + "."}</span>{when}</div></Box>;
  const on = fmtDate(t.to), where = t.how === "copy" ? "" : " in Tally";
  if (t.diff === null) return <Box><div><b>{t.ledger + where + " on " + on + ":"}</b> {inr(t.tClose)} <span className="muted">(the statement has no closing balance to compare with)</span>{when}</div></Box>;
  if (Math.abs(t.diff) < 0.01) return <Box cls="ok"><div>✔ <b>The books agree with the bank.</b> {t.ledger + where + " on " + on + " is " + inr(t.tClose) + ", the statement's closing balance."}{when}</div></Box>;
  const li = [];
  if (t.diffOpen && Math.abs(t.diffOpen) >= 0.01) li.push(<li key="o"><b>Opening balance:</b>{" the books on " + fmtDate(t.openAsOn) + " are " + inr(t.tOpen) + ", the statement opens at " + inr(t.sOpen) + " (" + abs(t.diffOpen) + " apart). Entries before " + fmtDate(t.from) + " are missing or different in Tally: post the earlier statement first."}</li>);
  if (t.notIn.length) li.push(<li key="n"><b>{plural2(t.notIn.length, " line is", " lines are") + " not in Tally yet"}</b>{" (" + abs(t.notInEffect) + " " + (t.notInEffect >= 0 ? "net in" : "net out") + ") "}<FocusBtn title="not in Tally yet" ids={t.notIn} /></li>);
  if (t.left.length) li.push(<li key="l"><b>{plural2(t.left.length, " line was", " lines were") + " left out"}</b>{" (" + abs(t.leftEffect) + ") "}<FocusBtn title="left out, not posted" ids={t.left} /></li>);
  if (t.missing && t.missing.length) li.push(<li key="m"><b>{plural2(t.missing.length, " line is", " lines are") + " marked as in Tally, but Tally does not show " + (t.missing.length === 1 ? "it" : "them") + " for these dates"}</b>{" (" + abs(t.missingEffect) + "): deleted in Tally, or under another date. "}<FocusBtn title="marked in Tally, not found there" ids={t.missing} /></li>);
  if (t.extra && t.extra.length) li.push(<li key="x"><b>{plural2(t.extra.length, " entry is", " entries are") + " in Tally for these dates but not on the statement"}</b>{" (" + abs(t.extraEffect) + "):"}
    <div className="tblwrap" style={{ marginTop: 6, maxHeight: 240, overflow: "auto" }}><table className="data" data-statement=""><thead><tr><th>Date</th><th>Voucher</th><th>Party / ledger</th><th className="n">In</th><th className="n">Out</th><th></th></tr></thead><tbody>
      {t.extra.slice(0, 300).map((x, i) => <tr key={i}><td>{fmtDate(x.date)}</td><td>{[x.type, x.number].filter(Boolean).join(" ")}</td><td>{x.party}</td><td className="n">{x.eff > 0 ? inr(x.eff) : ""}</td><td className="n">{x.eff < 0 ? inr(-x.eff) : ""}</td><td>{x.note || ""}</td></tr>)}</tbody></table></div></li>);
  if (!t.extra) li.push(<li key="r">{live && <><Btn act="reconRun" className="btn small primary">Reconcile with Tally</Btn>{" "}</>}<span className="muted">{"pairs every statement line with the entries of " + t.ledger + " in Tally, and lists what to post and what to delete to make them agree"}</span></li>);
  if (t.unexplained !== undefined && Math.abs(t.unexplained) >= 0.01) li.push(<li key="u"><b>{abs(t.unexplained) + " is not explained"}</b> by the lines above: check the amounts of the entries in Tally against the statement.</li>);
  else if (t.extra) li.push(<li key="t" className="muted">These together make up the whole difference.</li>);
  return <Box cls="bad"><div style={{ flex: 1 }}><div>✖ <b>The books do not agree with the bank.</b> {t.ledger + where + " on " + on + " is "}<b>{inr(t.tClose)}</b>; the statement closes at <b>{inr(t.sClose)}</b>. Difference <b>{abs(t.diff)}</b>{" (" + (t.diff > 0 ? "the books are lower" : "the books are higher") + ")."}{when}</div>
    {li.length > 0 && <ul className="bk-bal-why">{li}</ul>}</div></Box>;
}

// the statement's closing balance against Tally's (every form of the box can be closed; a new check shows it again)
export function BankBalance({ st }) {
  const t = st.tallyBal;
  if (st.tallyBalHidden && st.tallyBalHidden === (t ? t.at : "none")) return null;
  return <BalanceInner st={st} />;
}

// the reconciliation with Tally: the statement worked from Tally's balance, then what is on one side only, or differs
export function Recon() {
  const b = B(), st = curStmt(), R = S.recon;
  if (!R || !st || R.sid !== st.id) return null;
  const rowById = new Map(b.rows.map((r) => [r.id, r])), live = Bridge.on() && Bridge.up();
  const balanced = R.unexplained !== null && Math.abs(R.sClose - R.tClose) < 0.01;
  const head = <div className="recon-head"><div><h3>{"Bank reconciliation · " + R.ledger}</h3><div className="note">{R.company + " · " + fmtDate(R.from) + " to " + fmtDate(R.to) + " · " + R.pairs + " lines matched · read " + fmtTime(R.at)}</div></div>
    <div className="row" style={{ gap: 8 }}><Button className="btn small" onClick={() => reconExcelGo()}>Download Excel</Button>{live && <Btn act="reconRun">Reconcile again</Btn>}<Btn act="reconClose">Close</Btn></div></div>;
  // lines in Tally whose amount the statement, read again, gives otherwise (r.tallyDiff, fixBreaks): never "Reconciled"
  // beside them; each with its difference (review 3)
  const tdl = b.rows.filter((r) => r.tallyDiff), eff = (d, c) => r2(num(c) - num(d));
  const tdiff = tdl.length > 0 && <div className="recon-sec" data-recon-tallydiff=""><h4>In Tally with another amount than the statement’s <span className="cnt">{tdl.length}</span></h4>
    <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th>Date</th><th>Particulars</th><th className="n">Statement</th><th className="n">In Tally</th><th className="n">Difference</th></tr></thead><tbody>
      {tdl.map((r) => { const d = r2(eff(r.tallyDiff.debit, r.tallyDiff.credit) - eff(r.debit, r.credit)); return <tr key={r.id}><td>{fmtDate(r.date)}</td><td>{(r.dec && r.dec.name) || String(r.narr || "").slice(0, 50)}</td>
        <td className="n">{(r.tallyDiff.debit ? "withdrawal " : "deposit ") + abs(r.tallyDiff.debit || r.tallyDiff.credit)}</td><td className="n">{(r.debit ? "withdrawal " : "deposit ") + abs(r.debit || r.credit)}</td>
        <td className="n">{(d < 0 ? "−" : "+") + abs(d)}</td></tr>; })}</tbody></table></div>
    <p className="note">Correct {tdl.length === 1 ? "it" : "them"} in Tally to the statement’s amount.</p></div>;
  if (balanced && !R.missing.length && !R.extra.length && !R.differ.length && !tdl.length)
    return <section className="recon">{head}<div className="bk-bal ok"><div>✔ <b>Reconciled.</b> {"Every line of the statement is in Tally once, and nothing else is. " + R.ledger + " in Tally on " + fmtDate(R.to) + " is " + abs(R.tClose) + ", the same as the statement."}</div></div></section>;
  const Line = ({ label, v, sign, note }) => <tr><td>{label}{note && <> <span className="muted">{note}</span></>}</td><td className="n">{v ? (sign || "") + abs(v) : "—"}</td></tr>;
  const miss = R.missing.map((id) => rowById.get(id)).filter(Boolean);
  const mIn = r2(miss.reduce((a, r) => a + num(r.credit), 0)), mOut = r2(miss.reduce((a, r) => a + num(r.debit), 0));
  const xIn = r2(R.extra.reduce((a, i) => a + Math.max(0, R.T[i].eff), 0)), xOut = r2(R.extra.reduce((a, i) => a + Math.max(0, -R.T[i].eff), 0));
  const canPost = miss.filter((r) => ["ready", "sent", "intally"].includes(r.state) && r.ledger && exactLedger(r.ledger));
  const needLedger = miss.filter((r) => !canPost.includes(r) && r.state !== "ignored"), left = miss.filter((r) => r.state === "ignored");
  const dup = new Map(R.dupOf);
  return <section className="recon">{head}
    <table className="data recon-stmt" data-statement=""><tbody>
      <tr><td><b>{"Balance in Tally on " + fmtDate(R.to)}</b></td><td className="n"><b>{(R.tClose < 0 ? "−" : "") + abs(R.tClose)}</b></td></tr>
      <Line label="Add: deposits on the statement, not in Tally" v={mIn} sign="+ " /><Line label="Less: withdrawals on the statement, not in Tally" v={mOut} sign="− " />
      <Line label="Less: receipts in Tally, not on the statement" v={xIn} sign="− " /><Line label="Add: payments in Tally, not on the statement" v={xOut} sign="+ " />
      {R.differ.length > 0 && <Line label="Amounts that differ (statement less Tally)" v={R.dEff} sign={R.dEff >= 0 ? "+ " : "− "} />}
      {Math.abs(R.openDiff) >= 0.01 && <Line label="Opening balance difference" v={R.openDiff} sign={R.openDiff >= 0 ? "+ " : "− "} note={"Tally on " + fmtDate(addDays(R.from, -1)) + " is " + abs(R.tOpen) + "; the statement opens at " + abs(R.sOpen) + ": entries before " + fmtDate(R.from) + " differ — reconcile the earlier statement"} />}
      {R.unexplained !== null && Math.abs(R.unexplained) >= 0.01 && <Line label="Not explained by the lines below" v={R.unexplained} sign={R.unexplained >= 0 ? "+ " : "− "} />}
      <tr className="tot"><td><b>{"Balance as per the bank statement on " + fmtDate(R.to)}</b></td><td className="n"><b>{R.sClose === null ? "—" : (R.sClose < 0 ? "−" : "") + abs(R.sClose)}</b></td></tr></tbody></table>
    {(R.deleteProblems || []).length > 0 && <div className="bk-alert bad" style={{ marginTop: 10 }}><b>{"Tally did not delete " + R.deleteProblems.length + " entr" + (R.deleteProblems.length === 1 ? "y" : "ies") + "."}</b> What Tally said:<ul style={{ margin: "6px 0 0" }}>{R.deleteProblems.slice(0, 20).map((x, i) => <li key={i}>{x}</li>)}</ul>
      <div className="note">If Tally says the voucher cannot be found, it may already be gone: press Reconcile again. If a Tally security setting blocks deleting, delete these in Tally (Alt+D on the voucher).</div></div>}
    {miss.length > 0 && <div className="recon-sec"><h4>On the statement, not in Tally <span className="cnt">{miss.length}</span></h4>
      <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th>Date</th><th>Particulars</th><th className="n">Withdrawal</th><th className="n">Deposit</th><th>Ledger</th><th>Why</th></tr></thead><tbody>
        {miss.slice(0, 400).map((r) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>{r.dec.name || r.narr.slice(0, 50)}</td><td className="n">{r.debit ? abs(r.debit) : ""}</td><td className="n">{r.credit ? abs(r.credit) : ""}</td><td>{r.ledger || "—"}</td>
          <td>{r.state === "ignored" ? "left out" : ["sent", "intally"].includes(r.state) ? "marked as posted, but Tally does not have it" : r.state === "ready" ? "not posted yet" : "needs a ledger"}</td></tr>)}</tbody></table></div>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>{live && canPost.length > 0 && <Btn act="reconPost" className="btn small primary">{"Post " + (canPost.length === 1 ? "it" : "these " + canPost.length) + " to Tally"}</Btn>}
        {needLedger.length > 0 && <span className="note">{needLedger.length + " need a ledger first "}<FocusBtn title="need a ledger before they can be posted" ids={needLedger.map((r) => r.id)} label="Show them" /></span>}
        {left.length > 0 && <span className="note">{left.length + " were left out on purpose "}<FocusBtn title="left out, not posted" ids={left.map((r) => r.id)} label="Show them" /></span>}</div></div>}
    {R.extra.length > 0 && <div className="recon-sec"><h4>In Tally, not on the statement <span className="cnt">{R.extra.length}</span></h4>
      <p className="note" style={{ margin: "0 0 6px" }}>Tick the entries to delete from Tally. Copies and entries FinCom posted are ticked already; check entries typed in Tally before deleting them.</p>
      <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th></th><th>Date</th><th>Voucher</th><th>Party / ledger</th><th className="n">In</th><th className="n">Out</th><th>What it is</th></tr></thead><tbody>
        {R.extra.map((i) => { const t = R.T[i]; return <tr key={i}><td><input type="checkbox" aria-label={"Delete " + [t.type, t.number].filter(Boolean).join(" ")} checked={R.pick.has(i)} disabled={!live} onChange={(ev) => reconPick(i, ev.target.checked)} /></td><td>{fmtDate(t.date)}</td><td>{[t.type, t.number].filter(Boolean).join(" ")}</td><td>{t.party}</td>
          <td className="n">{t.eff > 0 ? abs(t.eff) : ""}</td><td className="n">{t.eff < 0 ? abs(t.eff) : ""}</td>
          <td>{dup.has(i) ? "a second copy of " + fmtDate((rowById.get(dup.get(i)) || {}).date) + "'s line" : t.tag ? "posted by FinCom, from another statement or an old copy" : "typed in Tally"}{t.narr && !t.tag && <div className="muted" style={{ fontSize: 12 }}>{t.narr.slice(0, 80)}</div>}</td></tr>; })}</tbody></table></div>
      {live && <div className="row" style={{ gap: 8, marginTop: 8 }}><Btn act="reconDelete" className="btn small danger" disabled={!R.pick.size}>{"Delete the " + R.pick.size + " ticked from Tally"}</Btn></div>}</div>}
    {R.differ.length > 0 && <div className="recon-sec"><h4>Amount differs <span className="cnt">{R.differ.length}</span></h4>
      <div className="tblwrap"><table className="data" data-statement=""><thead><tr><th>Date</th><th>Particulars</th><th className="n">Statement</th><th className="n">Tally</th><th>Tally voucher</th></tr></thead><tbody>
        {R.differ.map((d, i) => { const r = rowById.get(d.rowId), t = R.T[d.ti]; return <tr key={i}><td>{fmtDate(r.date)}</td><td>{r.dec.name || r.narr.slice(0, 50)}</td><td className="n">{abs(bankEffect(r))}</td><td className="n">{abs(t.eff)}</td><td>{[t.type, t.number].filter(Boolean).join(" ")}</td></tr>; })}</tbody></table></div>
      {live && <div className="row" style={{ gap: 8, marginTop: 8 }}><Btn act="reconReplace" className="btn small primary">{"Replace " + (R.differ.length === 1 ? "it" : "them") + " in Tally with the statement’s amount"}</Btn></div>}</div>}
    {tdiff}
  </section>;
}

// lines marked as posted that Tally no longer has
export function Gone() {
  const b = B(), g = b.gone, st = curStmt();
  if (!g || !st || g.sid !== st.id || !g.ids.length) return null;
  const n = g.ids.length, all = n === g.marked;
  return <div className="bk-bal bad"><div style={{ flex: 1 }}><b>{plural2(n, " line is", " lines are") + " marked as posted, but " + (n === 1 ? "is" : "are") + " no longer in Tally."}</b>{" " + (all ? "None of this statement’s posted lines are in " + g.ledger + " in " + g.company + " any more" + (g.bankLines ? "" : " (Tally shows no entries in this ledger for these dates)") + "." : "They were probably deleted in Tally, or moved to another company.")}
    <div className="row" style={{ marginTop: 8, gap: 8 }}><Btn act="goneBack" className="btn small primary">{"Put " + (n === 1 ? "it" : "them") + " back in Post to Tally"}</Btn><FocusBtn title="no longer in Tally" ids={g.ids} label={"Show " + (n === 1 ? "it" : "them")} /><Btn act="goneKeep" className="linkbtn">Leave them as posted</Btn></div></div></div>;
}

// FinCom's entries found in Tally twice, or under the wrong date
export function DupFind() {
  const d = S.dupFind;
  if (!d) return null;
  const amt = (v) => money(d.amountOf(v));
  const Tbl = ({ list, withWant }) => <div className="tblwrap" style={{ marginTop: 6, maxHeight: 260, overflow: "auto" }}><table className="data" data-statement=""><thead><tr><th>{withWant ? "In Tally on" : "Date"}</th>{withWant && <th>Should be</th>}<th>Type</th><th>Voucher</th><th>Party</th><th className="n">Amount</th></tr></thead><tbody>
    {list.slice(0, 400).map((v, i) => <tr key={i}><td>{fmtDate(tallyToIso(v.date))}</td>{withWant && <td>{fmtDate(v.wantDate)}</td>}<td>{v.type || ""}</td><td>{v.number || ""}</td><td>{v.party || ""}</td><td className="n">{amt(v)}</td></tr>)}</tbody></table></div>;
  // round 18: the bridge's copy did not hold these dates and Tally was not asked: not checked, never "All clear"
  if (d.notChecked) return <div className="bigwarn" style={{ borderColor: "var(--warn, #b7791f)" }}><b>Not checked.</b>{" " + d.notChecked + " "}<Btn act="dupClose" className="linkbtn">Close</Btn></div>;
  const bad = d.extra.length || d.wrongDate.length || d.strangers.length;
  if (!bad) return <div className="bigwarn" style={{ borderColor: "var(--ledger)" }}><b>All clear.</b>{" " + d.tagged + " entries posted by FinCom were checked in " + d.company + " (" + fmtDate(d.from) + " to " + fmtDate(d.to) + "): each is there once, on its statement date. "}<Btn act="dupClose" className="linkbtn">Close</Btn></div>;
  return <div className="bigwarn" style={{ borderColor: "var(--stop)" }}>
    {d.wrongDate.length > 0 && <><b>{plural2(d.wrongDate.length, " entry is", " entries are") + " in " + d.company + " under the wrong date."}</b>
      <div>Remove them; the lines then show as not posted, and Post puts them in again with the statement’s date. <FocusBtn title="in Tally under the wrong date" ids={Array.from(new Set(d.wrongDate.map((v) => v.rowId).filter(Boolean)))} label="Show their statement lines" /></div><Tbl list={d.wrongDate} withWant />
      <div className="row" style={{ marginTop: 8 }}><Btn act="dupRemoveWrong" className="btn small primary">{"Remove the " + d.wrongDate.length + " wrong-date entr" + (d.wrongDate.length === 1 ? "y" : "ies") + " from Tally"}</Btn></div></>}
    {d.extra.length > 0 && <><div style={{ marginTop: d.wrongDate.length ? 12 : 0 }}><b>{plural2(d.extra.length, " entry is", " entries are") + " in " + d.company + " twice."}</b></div>
      <div>For each one, the first copy is kept and the later copy is removed.</div><Tbl list={d.extra} />
      <div className="row" style={{ marginTop: 8 }}><Btn act="dupRemove" className="btn small primary">{"Remove the " + d.extra.length + " extra cop" + (d.extra.length === 1 ? "y" : "ies") + " from Tally"}</Btn></div></>}
    {d.strangers.length > 0 && <div style={{ marginTop: 10 }}><b>{plural2(d.strangers.length, " entry", " entries") + " posted by FinCom " + (d.strangers.length === 1 ? "has an amount that is" : "have amounts that are") + " not on this statement:"}</b>{" " + d.strangers.slice(0, 40).map((v) => fmtDate(tallyToIso(v.date)) + " " + (v.party || "") + " " + amt(v)).join("; ") + ". They were probably read from an earlier or different copy of the statement. Check them against the bank, and delete them in Tally if they are wrong."}</div>}
    <div className="row" style={{ marginTop: 8 }}><Btn act="dupClose" className="linkbtn">Close</Btn></div></div>;
}

// the lines being shown, when only some are
export function BankFocus() {
  const f = B().focus;
  if (!f) return null;
  return <div className="bk-focus"><div><b>{"Showing " + f.ids.length + " line" + (f.ids.length === 1 ? "" : "s") + ": " + f.title}</b>{f.note && <div className="note">{f.note}</div>}</div><Btn act="bankFocusOff">Show all lines</Btn></div>;
}

// the statement against its running balance, said where it is seen at every width (next-bank-amount-checked: the header's
// own words were 0 px wide): the lines held until checked (read those pages again), the lines a person checked, a file
// holding only some of the bank's lines, and totals that do not agree; nothing when every line agrees
export function FixBanner() {
  const b = B(), st = curStmt();
  if (!b || !st) return null;
  const bad = breakRows().filter((r) => r.state !== "ignored");
  const okN = b.rows.filter((r) => r.amtOk && r.state !== "ignored" && typeof bankAmtOkValid === "function" && bankAmtOkValid(r)).length;
  // (04-Dec-2026) the opening and closing are said only with lines held, or when a page is missing from the file (the lines
  // all follow their balance but do not reach the printed opening or closing: stmtMissing). Each banner can be closed for the
  // statement as it is (bankHidden); the lines in Tally with another amount are listed apart, each until it is noted.
  // Markup kept simple (one sentence, one row of buttons): the new look styles the banner from outside
  const miss = stmtMissing(st, b.rows), missW = stmtMissingWords(miss);
  const sum = bad.length && st.summaryOk === false && !miss ? "The statement’s opening and closing do not agree with its lines." : "";
  const okWords = okN ? okN + (okN === 1 ? " entry was" : " entries were") + " checked by a person against the bank’s statement and " + (okN === 1 ? "does" : "do") + " not follow the running balance." : "";
  const tdiff = <TallyDiffs b={b} />;
  if (bankHidden(st)) return tdiff;
  const hide = <button className="linkbtn" data-bank-hide="" onClick={() => bankAct("bankHideBanner")}>OK, hide</button>;
  // (review 5) lines held only because the statement does not show their side (sideAsk): said once, in those words; reading
  // a page again cannot answer them (breakRows leaves them out). A statement whose every line reads two ways (a balance
  // printed without a sign that crosses zero: ambAsk) is answered once for all; else each line answers Paid out or Received
  // (review 6: once answered and the balances alone cannot tell the rest, the first line is asked: st.ambStart)
  // (review 7: asked only when either answer alone sets every line, bankAmbWorth; else the first line is asked at once)
  const ask = b.rows.filter((r) => r.balOk === false && r.sideAsk && r.unsure && r.state !== "ignored"), amb = !st.ambStart && ask.filter((r) => r.ambAsk).length > 1 && typeof bankAmbWorth === "function" && bankAmbWorth(b, st);
  const askW = ask.length ? (ask.length === 1 ? "1 line" : ask.length + " lines") + ": the statement does not show whether money was paid out or received." : "";
  const answer = (over) => (typeof bankOv === "function" ? bankOv() : Promise.resolve()).then(() => bankAmbAnswer(over)).catch((e) => toast(bankErr(e)));
  const askRow = amb ? <><span className="note" data-bank-amb-q="">Was the account overdrawn at the start of this statement?</span>
      <button className="btn small primary" data-bank-amb="yes" disabled={!!b.busy} onClick={() => answer(true)}>Yes, overdrawn</button>
      <button className="btn small" data-bank-amb="no" disabled={!!b.busy} onClick={() => answer(false)}>No, in credit</button></>
    : <button className="btn small primary" data-bank-ask-open="" onClick={() => { b.drawer = ask[0].id; render(); }}>{ask.length === 1 ? "Show the line" : "Show the first line"}</button>;
  if (!bad.length && ask.length) return <>{tdiff}<div className="bk-alert bad" data-bank-held="" data-bank-ask=""><span data-bank-words="">{[askW, missW, okWords].filter(Boolean).join(" ")}</span>
    <div className="row">{askRow}{hide}</div></div></>;
  if (bad.length){
    const pages = pagesToFix(bad), pw = pages.length ? (pages.length === 1 ? "page " : "pages ") + pages.join(", ") : "the pages";
    const words = bad.length + (bad.length === 1 ? " line doesn’t" : " lines don’t") + " match the bank’s running balance, so FinCom won’t post " + (bad.length === 1 ? "it" : "them") + " yet. Press the button; if any still don’t match, open the line and press Amount checked after comparing it with the bank statement. " + [askW, missW, okWords, sum].filter(Boolean).join(" ");
    return <>{tdiff}<div className="bk-alert bad" data-bank-held=""><span data-bank-words="">{words}</span>
      <div className="row">
        <Btn act="fixBest" className="btn small primary" data-fix-best="" disabled={!!b.busy}>{b.busy && /again|page/i.test(b.busy) ? b.busy : "Read " + pw + " again"}</Btn>
        <details className="bk-more" data-fix-more=""><summary className="note">More</summary><Btn act="fixFree">Free</Btn><Btn act="fixGoogle" disabled={!googleReady()}>Google OCR</Btn><Btn act="fixClaude" disabled={!claudeReady()}>Claude</Btn></details>
        {hide}
      </div></div></>;
  }
  if (miss) return <>{tdiff}<div className="bk-alert bad" data-bank-missing=""><span data-bank-words="">{missW}</span>
    <div className="row"><Btn act="fixAll" className="btn small primary" disabled={!!b.busy}>{b.busy && /again|page/i.test(b.busy) ? b.busy : "Read the statement again"}</Btn>{hide}</div></div></>;
  if (okN) return <>{tdiff}<div className="note" data-bank-checked-banner="">{okWords} {hide}</div></>;
  if (st.gapRows) return <>{tdiff}<div className="note" data-bank-gaps="">This file holds only some of the bank’s lines; each is read from its own columns. {hide}</div></>;
  return tdiff;
}
// lines already in Tally whose amount the statement, read again, gives otherwise (r.tallyDiff, src/js/21 fixBreaks): each
// said with both amounts until a person notes it; noted, it no longer holds the statement
function TallyDiffs({ b }) {
  const l = b.rows.filter((r) => r.tallyDiff && !r.tallyDiff.ack);
  if (!l.length) return null;
  const amt = (d, c) => (d ? "withdrawal " + money(d) : "deposit " + money(c));
  return <div className="bk-alert bad" data-bank-tallydiff=""><span data-bank-words="">{l.length + (l.length === 1 ? " line is" : " lines are") + " in Tally with a different amount — correct " + (l.length === 1 ? "it" : "them") + " in Tally:"}</span>
    <ul>{l.map((r) => <li key={r.id} data-tally-diff-row={r.id}>{fmtDate(r.date) + ": in FinCom and Tally " + amt(r.debit, r.credit) + "; on the statement " + amt(r.tallyDiff.debit, r.tallyDiff.credit) + " "}<button className="linkbtn" onClick={() => bankTallyDiffAck(r.id)}>OK, noted</button></li>)}</ul></div>;
}

// 30-Oct-2026 (src/js/96 bankCheckReview): what Check with Tally found for the lines of a partly made batch
export function ReviewCheck({ rc }) {
  if (!rc) return null;
  const ok = <Btn act="bankReviewCheckOk" className="linkbtn">Dismiss</Btn>;
  if (rc.error) return <div className="bk-alert bad" data-review-check="error">{rc.error}{" "}{ok}</div>;
  if (rc.notCovered) return <div className="bk-alert" data-review-check="not-covered"><b>{"Not checked: " + rc.ledger + " cannot be read for these days."}</b>{" FinCom's copy of Tally does not hold them and reading entries from Tally is off on this computer, so FinCom cannot say which of the " + rc.n + " lines are in Tally. "}
    {"Post them again: the FinCom Bridge looks in Tally for each line just before it posts it, so a line already there is marked posted, not posted twice."}
    <div style={{ marginTop: 6 }}><Btn act="bankReviewPostAgain" className="btn small primary" data-review-post-again="">{"Post the " + rc.n + " again"}</Btn>{" "}{ok}</div></div>;
  const f = (rc.found || []).length, m = (rc.missing || []).length;
  return <div className={"bk-alert" + (m ? " bad" : "")} data-review-check="done"><b>{"Checked with Tally (" + rc.ledger + ", " + fmtDate(rc.from) + " to " + fmtDate(rc.to) + "):"}</b>{" " + f + " in Tally, marked posted · " + m + " not in Tally"}
    {m > 0 && <div style={{ marginTop: 6 }}><Btn act="bankReviewPostMissing" className="btn small primary" data-review-post-missing="">{"Post the " + m + " not in Tally"}</Btn>{" "}<FocusBtn title="not in Tally at the check" ids={rc.missing} label="Show them" /></div>}
    {" "}{ok}</div>;
}
// what the last posting to Tally did
export function PostReport({ rep }) {
  if (!rep) return null;
  // one clear word for each (review of 02-Oct-2026): In Tally (verified) / Not confirmed by Tally yet / Failed
  // 26-Oct-2026: the client linked and no company confirmed: the linked company asked about here, one click each
  const co = rep.notAllowed && typeof CO === "function" ? CO() : null, offer = co && typeof postToOffer === "function" && !(choiceState(co, "postTo") === "confirmed" && co.postTo) ? postToOffer(co) : null;
  if (offer && offer.companies.length) return <div className="bk-alert bad" data-not-allowed=""><b>{"Not sent to Tally. " + offer.ask}</b>{" "}
    {offer.companies.map((c) => <Button key={c} className="btn small" data-post-allow={c} onClick={() => postToAllow(co, c)}>{offer.companies.length === 1 ? "Allow posting" : c}</Button>)}{" "}<Btn act={rep.dismiss} className="linkbtn">Dismiss</Btn></div>;
  if (rep.notAllowed) return <div className="bk-alert bad" data-not-allowed=""><b>Not sent to Tally: choose the Tally company.</b>{" " + notAllowedRest(rep.notAllowed) + " "}
    <Button className="btn small" onClick={() => goChooseTallyCompany()}>Choose the Tally company</Button>{" "}<Btn act={rep.dismiss} className="linkbtn">Dismiss</Btn></div>;
  // 26-Oct-2026: lines the resend guard held back that a posting of this computer already put in Tally (bankSentHeal):
  // one quiet line, nothing red, nothing to post again
  if (rep.alreadyLine && !(rep.posted || 0) && !(rep.failed || []).length && !rep.earlier) return <div className="bk-alert" data-already-posted="">{rep.alreadyLine}{" "}<Btn act={rep.dismiss} className="linkbtn">Dismiss</Btn></div>;
  const verified = rep.checking ? 0 : (rep.posted || 0) - (rep.unread || 0);
  // (F2) only lines an earlier posting holds: no "0 in Tally (verified)" before them
  const bits = rep.checking ? [(rep.posted || 0) + " in Tally" + (rep.company ? " (" + rep.company + ")" : "") + ", not yet read back: FinCom reads them back by itself…"]
    : verified || !rep.earlier ? [verified + " in Tally (verified)" + (rep.company ? " · " + rep.company : "")] : [];
  if (rep.alreadyLine) bits.push(rep.alreadyLine.replace(/\.$/, ""));
  else if (rep.already) bits.push(rep.already + " already in Tally (marked as posted)");
  // (polish 2) lines an earlier posting of FinCom holds, decided by FinCom's copy of Tally (src/js/96 postEarlier)
  if (rep.earlier) bits.push(rep.earlier);
  if (rep.checkNote) bits.push(rep.checkNote);
  if (rep.unread) bits.push(rep.unread + " in Tally, not yet read back (Tally did not answer the check; use ‘Mark lines already in Tally’ later)");
  if (rep.optional) bits.push(rep.optional + " as Optional vouchers (Tally: Display More Reports → Exception Reports → Optional Vouchers)");
  if (rep.skipped) bits.push(rep.skipped + " already in Tally (not posted again)");
  if (rep.failed && rep.failed.length) bits.push(rep.failed.length + " not posted");
  if (rep.movedBack) bits.push(rep.movedBack + " moved back to review (ledger not in Tally)");
  // (next-bank-none-left) every line of the press is counted with its reason: none left unsaid
  if (rep.queued) bits.push(rep.queued + " already in an earlier posting (not sent twice; " + (rep.queued === 1 ? "its note says" : "each one\u2019s note says") + " where it stands)");
  if (rep.repeat) bits.push(rep.repeat + " marked Possible repeat \u2014 check (choose Keep it or It\u2019s a repeat)");
  if (rep.misread) bits.push(rep.misread + (rep.misread === 1 ? " does" : " do") + " not fit the running balance (check " + (rep.misread === 1 ? "its amount" : "their amounts") + ")");
  if (rep.notTally) bits.push(rep.notTally + " waiting for you to choose " + (rep.notTally === 1 ? "its" : "their") + " entry");
  // 30-Oct-2026: lines of a batch Tally made only partly, and a posting FinCom's cloud did not record: said. 19-Nov-2026:
  // or no answer came; a batch Tally made none of is never here (src/js/96 bankNoneMade: those lines say why, ready)
  if (rep.review) bits.push(rep.review + " wait for a check with Tally (Tally made only some of the lines sent together, or did not answer, and does not say which)");
  const failed = rep.failed || [], items = failedItems(failed);
  return <div className={"bk-alert" + (failed.length ? " bad" : "")} data-bank-report=""><b>{"Tally, " + fmtTime(rep.at) + ":"}</b>{" " + bits.join(" · ")}
    {rep.unrecorded && <div className="note" data-post-unrecorded="">{rep.unrecorded}</div>}
    {rep.review > 0 && <div style={{ marginTop: 6 }}><Btn act="bankCheckReview" className="btn small primary" data-check-review="">Check with Tally</Btn></div>}
    {failed.length > 0 && <><ul style={{ margin: "6px 0 0" }} data-failed-list="">{items.slice(0, 20).map((t, i) => <li key={i}>{t}</li>)}</ul>
      {items.length > 20 && <div className="note">{"and " + (items.length - 20) + " more"}</div>}
      {S.tab === "bank" && <FocusBtn title="not posted in the last posting" ids={failed.map((f) => f.id).filter(Boolean)} label="Show the lines not posted" />}</>}
    {" "}<Btn act={rep.dismiss} className="linkbtn">Dismiss</Btn></div>;
}
