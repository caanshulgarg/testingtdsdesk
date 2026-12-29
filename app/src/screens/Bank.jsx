// A client's bank statement: every line gets a Tally ledger (suggested by rules and past choices, or set by hand),
// then goes to Tally. Was viewBank (src/js/22), bankTable, bankRowHtml, viewBankGroups and bankBar (src/js/23).
//
// State: B() is the open client's bank data (S.bank): rows, statements (stmts, cur), what is ticked (sel), the
// search (q), the tab (filter), how many lines are drawn (limit), the last change that can be undone (undo).
// A line's state is attention (no ledger) → suggested → ready → sent (in Tally), or intally / ignored.
// The actions are in src/js/22-23: bankAct("bankPost"), bankRowAct("accept", id), bankSetLedger(id, name), …
//
// The checks over a statement are parts/BankChecks.jsx; the rules tab and the settings panel parts/BankSettings.jsx.
// The filter bar (search, quick chips UPI / IMPS / NEFT ... with counts, In / Out, unassigned, more filters, select all
// shown, a rule from the filter), the bulk voucher type and narration and the keys are parts/bank/ (24-Oct-2026).
import "../../../src/js/99-screen-parts.js";
import { setLocalVar } from "../lib/localVars.js";
// next-fix-reupload-posted: "Not in Tally? Check and post again" (bankNotInTally)
import "../../../src/js/96-not-in-tally.js";
import "../../../src/js/96-bank-neardup.js";
import More from "../parts/More.jsx";
import Msg from "../parts/Msg.jsx";
import { useRef, useEffect, useLayoutEffect, useState } from "react";
import SmartBar from "../parts/bank/SmartBar.jsx";
import { smartRows, smartOn, selectAll, setVtype, vtypeOf, VTYPES, bulkVtype, bulkNarr, kbKey, kbChange, splitSave, splitClear, ledgersFromBooks } from "../parts/bank/smart.js";
import HeadFilter from "../parts/bank/HeadFilter.jsx";
import { markGone, goneOpen, goneLine, goneCount, goneToast } from "../parts/bank/goneSent.js";
import "../parts/bank/bankSmart.css";
import Rail from "../parts/bank/Rail.jsx";
import { KeptActs, keptOn, Drawer, Density, ActiveChips, useSpacious, rowOpen, dismissing, drawerGone, rowTally, denseOn, bankParty, BST, fill, fillSoon, goneChecking } from "../parts/bank/Spacious.jsx";
import { BankSettings, RulesPanel } from "../parts/BankSettings.jsx";
import { PostReport, ReviewCheck, FixBanner, BankBalance, Recon, Gone, DupFind, BankFocus } from "../parts/BankChecks.jsx";
import { ColFunnel } from "../parts/ColHead.jsx";
import ListTable, { resetFitWidths } from "../parts/ListTable.jsx";
import OldPosted from "../parts/OldPosted.jsx";
import Loading from "../parts/Loading.jsx";
import LedgerBox from "../parts/LedgerBox.jsx";
import { BankLedger } from "../parts/Confirm.jsx";
import { BusyCard } from "../parts/Reading.jsx";
import { pressPost, PostAsk, bankSendable, bankNothingWords } from "../parts/postPress.jsx";
import NoticeLine from "../parts/NoticeLine.jsx";
import UploadSay from "../parts/bank/UploadSay.jsx";
import { BankOverlap } from "../lib/bankOverlap.js";
import { AutoChip, AutoWhy, AutoUndo, AutoFilter, apRows, apView, isAuto } from "../parts/AutoPost.jsx";
import { loadAP } from "../lib/autopostBoot.js";
// the lines a posting of this computer already put in Tally, marked posted (kept out of legacy.js: build.py react_parts)
import "../../../src/js/96-bank-sent-heal.js";
import "../../../src/js/98-link-record.js";
import "../../../src/js/97-postto-link.js";
import "../../../src/js/98-post-register.js";
// next-problem-tabs: Didn't go through (n), and the grey line of a line that waits for Tally
import { NotThroughPanel, WaitLine, bankWait, ntOn } from "../parts/NotThrough.jsx";
// an upload that overlapped the statements already here: what it left out, held or marked, and the join (next-bank-overlap)
import "../../../src/js/96-bank-overlap.js";
import { DupWords, OverlapPanel, RepMark } from "../parts/bank/Overlap.jsx";
// a sheet read by the columns FinCom's AI gave for its layout: "Columns read as …", Change (parts/bank/ColsRead.jsx)
import { ColsLine, ColsChoose } from "../parts/bank/ColsRead.jsx";
import LayoutAsk from "../parts/bank/LayoutAsk.jsx";
// a new Tally ledger suggested for a line with none, made from a review (next-bank-newled: src/js/96-bank-newled.js)
import "../../../src/js/96-bank-newled.js";
import { NewLedHint, NewLedTag, NewLedBulk, NewLedReview, newLedOpen } from "../parts/bank/NewLedgers.jsx";
// the new look (newlook/flag.js): the five status words on each line
import { newLook } from "../newlook/flag.js";
import { NL_BST } from "../newlook/words.js";
import AutoMastersWords from "../parts/AutoMastersWords.jsx";
// credit cards (Purchase › Credit cards, the owner 17-Dec-2026): the same page for the client's cards (S.cardTab), with
// the card's question, ledger and figures (parts/cards/Card.jsx; src/js/96-bank-card.js through lib/bankCard.js)
import { mlFor, mlWant, mlPct, mlSeen } from "../lib/bankCard.js";
import { CardAsk, CardLedger, CardFigures, CardSay, CardEmpty } from "../parts/cards/Card.jsx";
// the statements of the page shown: the cards' in Purchase › Credit cards, the others on the Bank page
const pageStmts = (b) => (typeof cardStmts === "function" ? cardStmts(b, !!S.cardTab) : b.stmts);
// a card's lines: Charge and Credit, and no running balance
const cardCols = (cols) => (!S.cardTab ? cols : cols.filter((c) => c.k !== "bal").map((c) => (c.k === "wd" ? { ...c, label: "Charge" } : c.k === "dep" ? { ...c, label: "Credit" } : c)));
// the statement's list in the header row. The new look draws the chosen statement's name itself, one line cut with …,
// with the list laid over it unseen (Safari cut a list's own words at the top and the foot, and puts no … on them:
// the owner's screenshot of 23-Nov-2026); off: the list as before
function StmtPick({ b, st }) {
  const sel = <select className="bk-stmtsel" aria-label="Statement" value={b.cur} onChange={(ev) => openStatement(ev.target.value)}>
    {pageStmts(b).slice().reverse().map((s) => <option key={s.id} value={s.id}>{stmtLabel(s)}</option>)}</select>;
  if (!newLook()) return sel;
  const words = stmtLabel(st);
  return <span className="nl-stmtpick" data-nl-stmtpick="" title={words}><span className="nl-stmtlbl" data-nl-stmtlbl="" aria-hidden="true">{words}</span>{sel}</span>;
}
// next-fix-posted-marks: a line still open here that FinCom's posting register already knows (waiting, with the Tally
// computer, in Tally, needs review, refused: src/js/98 postRegShow) says that, never plain "Ready to post"
export const regOf = (r) => (typeof postRegShow === "function" && B() ? postRegShow(B().cid, r) : null);
export const bstOf = (r) => { const g = regOf(r); return goneChecking(r) ? GoneSure.TAG : (g ? (newLook() ? g.nl : g.old) : bankFiled(r) ? bankFiledTag(r) : !newLook() ? BST[r.state] : r.state === "ready" && r.postError ? ["bad", "Problem"] : NL_BST[r.state]) || ["no", r.state]; };

// an empty tab says what to do next (spec K6, round 2)
const EMPTY = { review: "Nothing to do: every line has its ledger, and waits under Ready to post.", ready: "Nothing ready to post. Give each line under To do its ledger; it then waits here.",
  done: "Nothing posted to Tally yet. Post the lines under Ready to post.", old: "Nothing posted to Tally in the last 24 hours.", ignored: "No line ignored. A line you set aside with ✕ waits here, with Restore." };
const live = () => Bridge.on() && Bridge.up();
// next-fix-bank-salary: the salary match's own file comes with the Bank screen (app/src/lib/bankGuards.js)
if (typeof bankSalaryReady === "function") bankSalaryReady();


// the ML plan's phase 1 (lib/mlShow.js): on a line with no suggestion of FinCom's own, the nightly model's, where the
// client's model has earned it; one click takes it (or one of its other two), as the person's own choice
function MlHint({ r }) {
  const b = B();
  mlWant(b.cid);
  const m = r.state === "attention" && !b.sugRun ? mlFor(r, b).show : null;
  if (!m) return null;
  mlSeen(r);
  return <span className="ml-hint" data-ml-hint={r.id} data-ml-shared={m.shared ? "" : undefined}>{m.shared ? "Common pattern: " : "Suggested (learned from your books): "}<b>{m.ledger}</b> · {m.shared ? Math.floor(m.p * 100) + "%" : mlPct(m.p)}{" "}
    <button className="btn small primary" data-ml-accept={r.id} title={"Use " + m.ledger} onClick={() => bankSetLedger(r.id, m.ledger)}>Use it</button>
    {m.alts.length > 0 && " or "}{m.alts.map((a, i) => <button key={a.ledger} className="linkbtn" data-ml-alt={a.ledger} onClick={() => bankSetLedger(r.id, a.ledger)}>{(i ? ", " : "") + a.ledger + " · " + mlPct(a.p)}</button>)}</span>;
}

function RowLedger({ r }) {
  const b = B(), tip = r.why || undefined;
  if (!["attention", "suggested", "ready"].includes(r.state)) {
    const canUndo = r.state === "sent" && r.tally && r.tally.guid && live();
    // the words (round 15 B1, round 17a, migration 111: the posting register) are parts/bank/Spacious.jsx rowTally, shared
    // with the line's drawer
    const { status, words, rg, regLine, mark, matched } = rowTally(r);
    return <><span className="lgtext">{r.ledger || "—"}</span><span className="src muted" data-posted-line={words ? "" : undefined} data-reg={rg ? rg.register : regLine ? "line" : undefined} data-batch-n={mark && mark.batchN || undefined}>{status}
      {matched && <> <span className="tag ok" data-matched="">Matched with Tally</span></>}
      {canUndo && !isAuto(r) && <> <button className="linkbtn" onClick={() => bankRowAct("unpost", r.id)}>Take it back</button></>}</span>
      {isAuto(r) && <div><AutoChip x={r} /></div>}</>;
  }
  const held = b.postedTags && String(b.postedTags[fpHash(r.fp || r.id)] || "").startsWith("unconfirmed");
  const rule = r.ruleId && (allRules().find((x) => x.id === r.ruleId) || { name: "gone" });
  // (a line showing the model's suggestion, MlHint, says nothing of "No match found")
  const said = r.state === "attention" && !b.sugRun && mlFor(r, b).show ? "" : r.state === "suggested" ? "Suggested · " + (r.srcLabel || "Match") : r.state === "ready" ? (r.source === "you" || r.userSet ? "Set by you" : r.srcLabel || "Confirmed")
    : hasLedgerList() ? "No match found" : "Import the ledger list";
  // (next-fix-bank-open) no new ledger offered for a line while the statement's lines are being suggested (b.sugRun)
  // (FINCOM-APP-STAGING-G) nor in a drawing whose ledger list is new and long: worked out in parts first (NewLed.ready)
  const nl = r.state === "attention" && !b.sugRun && NewLed.ready() ? NewLed.guess(r) : null, rg = regOf(r);
  return <>
    {r.state === "ready" && r.postError && <span className="src bad" title={r.postError}>{/^Tally made none of /.test(r.postError) ? "Tally made none \u2014 not posted" : "Tally: " + r.postError}
      {held && <> <button className="linkbtn" onClick={() => bankRowAct("notintally", r.id)}>I checked — it is not in Tally</button></>}</span>}
    {/* next-fix-posted-marks: the posting register's words for the line (the new look shows the red ones with the ledger; the others are its status word's and the drawer's) */}
    {rg && <span className={"src " + (rg.bad ? "bad" : "muted")} data-reg="line" data-reg-state={rg.k} title={rg.line}>{rg.line}{rg.other && <> <button className="linkbtn" data-reg-other={r.id} onClick={() => postRegOtherOk("bank", r.id)}>Post it here</button></>}</span>}
    <div className="bs-led">
      <LedgerBox className={"lgbox" + (r.state === "suggested" ? " sugg" : r.state === "ready" ? " done" : "") + (nl ? " has-nl" : "")} value={r.ledger || ""}
        fk={"bled:" + r.id} data-bled={r.id} placeholder="Choose ledger" aria-label={"Ledger for " + (r.dec.name || r.narr.slice(0, 30))}
        title={said + (tip ? " · " + [].concat(tip).join(" ") : "")} onCommit={(v) => bankSetLedger(r.id, v)} />
      {/* a suggestion is accepted in one click, beside it (the old Confirm, moved from the buttons; ✓ since 25-Oct-2026, so the
          ledger's name has the room) */}
      {r.state === "suggested" && <button className="btn small primary bs-ok" data-accept={r.id} title={"Confirm " + (r.ledger || "") + " (" + said + ")"} aria-label={"Confirm " + (r.ledger || "")} onClick={() => bankRowAct("accept", r.id)}>✓</button>}
      {nl && <NewLedTag r={r} g={nl} />}
    </div>
    {said && <span className={"src" + (r.state === "ready" ? " ok" : r.state === "attention" ? " muted" : "")} title={tip}>{said}{r.state === "ready" && r.billRef ? " · Bill " + r.billRef : ""}</span>}
    {nl && <NewLedHint r={r} g={nl} />}
    <MlHint r={r} />
    {/* the rule's name opens it in the old rule editor */}
    {rule && <span className="src" data-legacy=""><button className="linkbtn" data-redit={r.ruleId}>rule: {ruleLabel(rule)}</button></span>}
    {r.tdsAtPay > 0 && <span className="src">TDS {money(r.tdsAtPay)} deducted at payment</span>}
    {isAuto(r) ? <AutoChip x={r} /> : <AutoWhy x={r} />}
    {(r.splits || []).length > 0 && <span className="src">split: {r.splits.map((sp) => sp.ledger + " " + money(sp.amt)).join(", ")}</span>}
  </>;
}

function RowActions({ r }) {
  const act = (a) => () => bankRowAct(a, r.id);
  if (isAuto(r)) return <AutoUndo x={r} />;
  // 24-Oct-2026: one line to several ledgers (opens under the line)
  const split = <button className="linkbtn" data-split={r.id} title="Split this line into several ledgers" onClick={() => { const b = B(); b.splitOpen = b.splitOpen === r.id ? null : r.id; render(); }}>Split</button>;
  const rule = <>{split}<button className="linkbtn" title="Make a rule from this line" onClick={act("rule")}>Rule</button></>;
  const ignore = <button className="icon" title="Ignore this entry" aria-label="Ignore" onClick={act("ignore")}>✕</button>;
  if (r.state === "suggested") return <>{rule}{ignore}</>;
  if (keptOn(r)) return <KeptActs r={r} cls="linkbtn" />;
  if (r.state === "ready") return <>{live() && !BankOverlap.isOpen(r) && <><button className="btn small" onClick={act("post")}>Post</button> </>}{rule} <button className="linkbtn" onClick={act("unready")}>Undo</button></>;
  if (r.state === "attention") return <>{rule}{ignore}</>;
  // a line in Tally is not brought back (it could be posted twice); one matched to the wrong Tally entry is told so
  // next-fix-reupload-posted: a line FinCom posted that is not in Tally any more (FinCom's copy of Tally decides): posted again
  // (a line FinCom sent as an Optional voucher, sentOptional, or with no such record a client posting bank entries as
  // Optional by its setting, bankOptional: its Optional voucher is the posting: no button; NotInTally.optional)
  const gone = typeof TCloud === "object" && TCloud.has(B().cid) && !NotInTally.optional(CO(B().cid), "bank", r) && <button className="linkbtn" data-not-in-tally={r.id} disabled={NotInTally.on(r.id)} onClick={() => bankNotInTally(r.id)}>{NotInTally.on(r.id) ? "Checking…" : NotInTally.LABEL}</button>;
  if (r.state === "intally") return bankOwnPost(r) ? gone || null : <button className="linkbtn" onClick={act("nottally")}>Not this Tally entry</button>;
  return r.state === "sent" ? gone || null : <button className="linkbtn" onClick={act("restore")}>Restore</button>;
}

// the statement's lines (spec K6: date, number, party, amount, status, then the rest, in ListTable.jsx's order)
function bankCols(b, rows, nSel) {
  const pickable = rows.filter((r) => r.state !== "sent"), total = pickable.length;
  const flag = (r) => r.balOk === false ? <> <span className="flag bad" title={r.needBal && (r.balance === null || r.balance === undefined) ? "Claude read this line without its balance, so it could not be checked" : "This entry does not agree with the running balance"}>!</span></>
    : r.repaired ? <> <span className="flag warn" title="Amount read from the balance change: check it">≈</span></>
    // (next-bank-amount-checked) a line a person let through: marked, never as agreeing
    : r.amtOk && typeof bankAmtOkValid === "function" && bankAmtOkValid(r) ? <> <span className="flag" data-amt-ok="" title={"Amount checked by " + r.amtOk.by + ", " + fmtDateTime(r.amtOk.at) + ". It does not follow the running balance."}>✓</span></>
    : r.gap ? <> <span className="flag" data-bank-gap="" title="The file leaves out the bank’s lines before this one, so its balance could not be checked">…</span></> : null;
  return [
    // the head's tick: every line the filters show (not only the ones drawn)
    { k: "pick", role: "pick", cls: "ck", head: <input type="checkbox" aria-label="Select all" disabled={!total} title={total ? "Select all" : "No entry to select: every one shown is sent"} checked={!!nSel && nSel === total} onChange={(ev) => selectAll(pickable, ev.target.checked)} />,
      cell: (r) => <input type="checkbox" aria-label="Select" checked={b.sel.has(r.id)} disabled={r.state === "sent"} onChange={() => {}} onClick={(ev) => bankToggleRow(r.id, ev.target.checked, ev.shiftKey)} /> },
    { k: "date", role: "date", label: "Date", cls: "dt", filter: <ColFunnel t="bank" k="date" label="Date" />, v: (r) => r.date || "", td: (r) => ({ title: fmtDate(r.date) }),
      // spacious layout: the date opens the line's details (the drawer), by keyboard too
      cell: (r) => <button type="button" className="bs-dt" data-row-open={r.id} aria-label={"Details of the line of " + fmtDate(r.date)} onClick={(ev) => { if (dismissing(ev)) return; const b = B(); b.drawer = b.drawer === r.id ? null : r.id; render(); }}><span className="dt-f">{shortDate(r.date)}</span>{newLook() && <span className="dt-s" aria-hidden="true">{shortDate(r.date).replace(/-(\d\d)(\d\d)$/, "-$2")}</span>}</button> },
    // the whole narration, two lines at most (all of it on hover), the party read from it first and the mode and reference
    // in small letters (24-Oct-2026: one line of 60 letters and a second of the narration cut short, 69 px a row)
    // 25-Oct-2026 (the owner: "size has become too short"; party, mode, reference and narration ran together): the party in
    // bold on its own line; under it, small and grey, the mode and reference, then the narration, with separators
    // 29-Oct-2026 (the owner: "if particulars are long I cannot see it"): wrapped between words, never cut with "…": the
    // party on up to two lines (the narration alone on three), the mode, reference and narration on up to two; a line cut
    // short has "More" under it, which opens all of it in the line (all of it is on hover too)
    { k: "narr", role: "party", label: "Particulars", cls: "pt", filter: <ColFunnel t="bank" k="narr" label="Particulars" />, v: (r) => bankParty(r) || r.narr || "", cell: (r) => {
      const party = bankParty(r), sub = [r.dec.mode !== "OTHER" ? r.dec.mode : "", r.dec.chq ? "Chq " + r.dec.chq : r.dec.utr || ""].filter(Boolean).join(" · ");
      const open = !!(b.narrOpen && b.narrOpen[r.id]);
      return <div className={"bs-narr" + (open ? " open" : "")} title={r.narr}>
        <div className={"pn" + (party ? "" : " solo")}>{party || r.narr}</div>
        <div className="l2">{sub && <span className="md">{sub}</span>}{sub && party && <span className="sep" aria-hidden="true"> · </span>}{party && <span className="nr">{r.narr}</span>}</div>
        {goneOpen(r) && <div className="bs-gone" data-gone={r.id}>⚠ {goneLine(r)}</div>}
        {BankNear.open(r) && <div className="bs-gone" data-neardup={r.id}>⚠ {BankNear.line(r)}</div>}
        <RepMark r={r} />
        {/* next-problem-tabs: a line that waits for Tally, in one grey line (it stays under Ready to post) */}
        {r.state === "ready" && <WaitLine g={bankWait(r)} />}
        <button type="button" className="linkbtn bs-narr-more" data-narr-more="" aria-expanded={open ? "true" : "false"} title={open ? "Show less" : "Show all of the narration"}
          onClick={(ev) => { ev.stopPropagation(); b.narrOpen = { ...(b.narrOpen || {}), [r.id]: !open }; render(); }}>{open ? "Less" : "More"}</button></div>; } },
    { k: "wd", role: "amount", label: "Withdrawal", cls: "n", filter: <ColFunnel t="bank" k="wd" label="Withdrawal" />, v: (r) => num(r.debit) || null, sum: (r) => num(r.debit), cell: (r) => <>{bkAmt(r.debit)}{r.debit ? flag(r) : null}</> },
    { k: "dep", role: "amount", label: "Deposit", cls: "n", filter: <ColFunnel t="bank" k="dep" label="Deposit" />, v: (r) => num(r.credit) || null, sum: (r) => num(r.credit), cell: (r) => <>{bkAmt(r.credit)}{r.credit ? flag(r) : null}</> },
    { k: "bal", role: "amount", label: "Balance", cls: "n bal", sum: false, filter: <HeadFilter k="bal" label="Balance" />, v: (r) => (r.balance === null || r.balance === undefined || r.balance === "" ? null : num(r.balance)),
      cell: (r) => (r.balance === null || r.balance === undefined || r.balance === "" ? "" : INR.format(r2(num(r.balance)))) },
    { k: "st", role: "status", label: "Status", cls: "bs-st", filter: <HeadFilter k="st" label="Status" />, v: (r) => bstOf(r)[1], cell: (r) => { const w = bstOf(r); return newLook() ? <span className={"tag " + w[0]} title={w[1]} data-words={w[1].split(" · ")[0]} role="img" aria-label={w[1]}>{w[1].split(" · ")[0]}</span> : <span className={"tag " + w[0]}>{w[1]}</span>; } },
    { k: "led", label: "Ledger", cls: "lg", filter: <ColFunnel t="bank" k="led" label="Ledger" />, v: (r) => r.ledger || "", cell: (r) => <RowLedger r={r} /> },
    // the voucher type the line goes to Tally as (set by the ledger: Contra for a bank or cash ledger); changeable while open
    { k: "vt", label: "Type", cls: "vt", filter: <HeadFilter k="vt" label="Type" />, v: (r) => vtypeOf(r), cell: (r) => ["attention", "suggested", "ready"].includes(r.state)
      ? <>{newLook() && <span className="vt-code" aria-hidden="true" title={vtypeOf(r)}>{VT_CODE[vtypeOf(r)] || vtypeOf(r)}</span>}<select className="bs-vt" data-vt={r.id} aria-label="Voucher type" title={newLook() ? vtypeOf(r) : undefined} value={vtypeOf(r)} onChange={(ev) => setVtype(r.id, ev.target.value)}>{VTYPES.map((t) => <option key={t}>{t}</option>)}</select></>
      : <span className="muted">{vtypeOf(r)}</span> },
    { k: "ac", role: "act", cls: "ac", cell: (r) => <RowActions r={r} /> },
  ];
}

// next-fix-bank-speed4: a line's words for Find in page while it is not drawn (ListTable's win: only the lines in sight are)
const bankFindText = (r) => [shortDate(r.date), bankParty(r), r.dec.mode !== "OTHER" ? r.dec.mode : "", r.dec.chq ? "Chq " + r.dec.chq : r.dec.utr || "", r.narr, bkAmt(r.debit), bkAmt(r.credit),
  r.balance === null || r.balance === undefined || r.balance === "" ? "" : INR.format(r2(num(r.balance))), bstOf(r)[1], r.ledger || "", vtypeOf(r)].filter(Boolean).join(" ");

// a line split into several ledgers: each part's ledger and amount; the rest stays with the line's own ledger
function SplitEditor({ r }) {
  const amt = r2(num(r.debit || r.credit)), own = r.ledger || "";
  const start = (r.splits || []).filter((p, i, a) => !(i === a.length - 1 && p.ledger === own)).map((p) => ({ ledger: p.ledger, amt: String(p.amt) }));
  const [parts, setParts] = useState(start.length ? start : [{ ledger: "", amt: "" }]);
  const box = useRef(null);
  const read = () => parts.map((p, i) => { const el = box.current && box.current.querySelector('[data-fk="split:' + r.id + ':' + i + '"]'); return { ledger: el ? el.value.trim() : p.ledger, amt: p.amt }; });
  const used = r2(parts.reduce((a, p) => a + num(p.amt), 0)), left = r2(amt - used);
  return <div className="bs-split" ref={box} data-split-editor={r.id}>
    <b>Split {money(amt)}</b>
    {parts.map((p, i) => <span key={i} className="bs-split-part">
      <LedgerBox className="lgbox bs-in" fk={"split:" + r.id + ":" + i} value={p.ledger} placeholder="Tally ledger" aria-label={"Ledger of part " + (i + 1)} />
      <input type="number" min="0" step="0.01" className="bs-in bs-amt" aria-label={"Amount of part " + (i + 1)} value={p.amt} onChange={(ev) => setParts(read().map((x, j) => (j === i ? { ledger: x.ledger, amt: ev.target.value } : x)))} />
    </span>)}
    <button className="linkbtn" onClick={() => setParts(read().concat([{ ledger: "", amt: "" }]))}>+ Another ledger</button>
    <span className={"bs-note" + (left < 0 ? " bad" : "")}>{own ? (left > 0.009 ? "The rest, " + money(left) + ", stays with " + own + "." : left < 0 ? "The parts come to more than the line." : "") : "Choose the line's own ledger first: the rest goes to it."}{num(r.tdsAtPay) > 0 ? " This line has TDS at payment: split it in Tally." : ""}</span>
    <button className="btn small primary" data-split-save="" onClick={() => splitSave(r.id, read())}>Save split</button>
    {(r.splits || []).length > 0 && <button className="btn small" data-split-clear="" onClick={() => splitClear(r.id)}>Remove the split</button>}
    <button className="linkbtn" onClick={() => { B().splitOpen = null; render(); }}>Cancel</button>
  </div>;
}

// the latest automatic run of this statement, with Undo of the whole run (Post to Tally lists every run)
function RunLine() {
  const b = B(), auto = b.rows.filter((r) => r.auto && r.auto.run);
  if (!auto.length) return null;
  const run = auto.reduce((a, r) => (String(r.auto.at) > String(a.auto.at) ? r : a)).auto.run, n = auto.filter((r) => r.auto.run === run).length;
  const day = istDay(Date.now()), today = auto.filter((r) => istDay(r.auto.at) === day).length;
  return <p className="ap-runline" data-ap-runline="">{today} posted automatically today · <button className="linkbtn" data-ap-undo-run={run} onClick={() => askConfirm({ title: "Undo this automatic run?", ok: "Undo the run",
    body: "<p class='note'>" + n + " entries: queued ones are taken off the queue; ones in Tally are deleted from Tally through the bridge on this computer. They come back as “Waiting for me”, and each party's rule is paused until you approve one again.</p>" })
    .then((a) => a && loadAP().then((ap) => ap.undoRun(b.cid, run)).then((r) => { toast(r.words || r.why); render(); }))}>Undo this run ({n})</button></p>;
}

// the particulars that do not fit their lines (the party, or the mode, reference and narration under it)
// next-fix-page-blocked: every line measured first, then marked. Marking a line between two measures had the browser lay
// out the whole table again for the next one: 55 s for 1,400 lines coming back after a search was cleared
function markClipped(g) {
  if (!g) return;
  const flip = [];
  g.querySelectorAll(".bs-narr").forEach((n) => {
    if (n.classList.contains("open")) return;
    const cut = [...n.children].some((x) => x.tagName === "DIV" && x.scrollHeight > x.clientHeight + 1);
    if (cut !== n.hasAttribute("data-clip")) flip.push([n, cut]);
  });
  flip.forEach(([n, cut]) => n.toggleAttribute("data-clip", cut));
}

function wheelToTop(ev, g) {
  // the spacious layout (parts/bank/spacious.css): the page fits the window and the box is already in place
  if (document.documentElement.classList.contains("bk-spacious") && window.innerWidth > 600) return;
  if (ev.ctrlKey || ev.deltaY <= 0 || Math.abs(ev.deltaY) < Math.abs(ev.deltaX)) return;
  const box = ev.target && ev.target.closest && ev.target.closest(".bk-tablewrap");
  if (!box || !g.contains(box) || !/(auto|scroll)/.test(getComputedStyle(box).overflowY) || box.scrollHeight <= box.clientHeight + 1) return;
  const head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--head-h")) || 0;
  const gap = box.getBoundingClientRect().top - head;
  if (gap <= 1) return;
  const se = document.scrollingElement || document.documentElement, y = se.scrollTop;
  window.scrollBy(0, Math.min(gap, ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? window.innerHeight : 1)));
  if (se.scrollTop !== y) ev.preventDefault();
}

// the statement's lines this page lists: all but those Tally confirmed more than 24 hours ago (in Transactions only)
const listed = (b) => b.rows.filter((r) => !bankOld(r)).length;
// the table's totals row (spacious layout: kept at the foot of the table's box, spacious.css): how many lines, the
// statement's opening and closing, and "Select all" of the lines shown (was in the filter bar); the withdrawals and
// deposits of the lines shown are added up under their columns
function FootNote({ b, all }) {
  const st = curStmt() || {}, n = all.length, pickable = all.filter((r) => r.state !== "sent"), allPicked = pickable.length > 0 && pickable.every((r) => b.sel.has(r.id));
  return <span className="bsp-foot" data-bank-totals="">
    <b>{n + " " + (n === 1 ? "entry" : "entries")}</b>{listed(b) !== n ? " of " + listed(b) : ""}
    <span className="bsp-oc-f"> · Opening <b>{st.opening !== undefined ? money(st.opening) : "—"}</b> · Closing <b>{st.closing !== undefined ? money(st.closing) : "—"}</b></span>
    {pickable.length > 0 && <> · <button className="linkbtn" data-f-selall="" onClick={() => selectAll(pickable, !allPicked)}>{allPicked ? "Untick all" : "Select all " + pickable.length}</button></>}
    {!newLook() && <OldPosted kind="bank" foot />}
  </span>;
}

// the new look (next-fix-nl-suggest): the table as wide as its box (ListTable fit). Particulars takes what is left, never
// under 200 px in a box of 1,180 px or more, 160 from 1,050, else 120; each column [width, floor, tight] (tight: in a box
// too narrow for the floors the date is short, the status a dot with its words on hover, the voucher type its first
// letters, .lt-tight in newlook.css); the money columns as wide as the widest amount of the statement needs (104 to 136
// px), even over a kept width; the new look's own drags kept apart from the classic look's
export const BANK_FIT_KEY = "bank:nl";
const VT_CODE = { Payment: "Pmt", Receipt: "Rct", Contra: "Ctr", Journal: "Jnl" };
let pen = null;
const textW = (t, bold) => { try { pen = pen || document.createElement("canvas").getContext("2d"); pen.font = (bold ? "700 " : "400 ") + "13.5px " + getComputedStyle(document.body).fontFamily; return pen.measureText(t.replace(/\d/g, "0")).width; } catch (e) { return t.length * 8; } };
// the widest of these amounts (the longest few by letters measured) and its padding, between 104 (the heading) and 136 px
function moneyW(texts, bold, extra, cap) {
  const n = Math.max(0, ...texts.map((t) => t.length)), long = [...new Set(texts.filter((t) => t.length >= n - 1))].slice(0, 6);
  return Math.max(104, Math.min(cap || 136, Math.ceil(Math.max(0, ...long.map((t) => textW(t, bold))) + 16 + extra)));
}
// worked out again only when the statement's lines change (a long statement: thousands of amounts)
let fitMemo = null, fontsSeen = false;
function bankFit(rows) {
  // measured again once the page's fonts are in (Safari can draw the first page with the fallback font)
  // (drawn again in a task of its own, not in the drawing's, whose promises it followed: FINCOM-APP-STAGING-1J)
  if (!fontsSeen) { fontsSeen = true; try { document.fonts.ready.then(() => setTimeout(() => { fitMemo = null; render(); }, 0)); } catch (e) { /* no font loading API */ } }
  if (fitMemo && fitMemo.rows === rows && fitMemo.n === rows.length) return fitMemo.fit;
  fitMemo = { rows, n: rows.length, fit: bankFit0(rows) };
  return fitMemo.fit;
}
function bankFit0(rows) {
  const amt = (k) => rows.map((r) => (num(r[k]) ? INR.format(r2(num(r[k]))) : "")).filter(Boolean);
  const tot = (k) => money(r2(rows.reduce((a, r) => a + num(r[k]), 0)));
  // the total under the column read whole too, however large (third review: 136 px cut a total in the crores)
  const m = (k, extra) => Math.max(moneyW(amt(k), false, extra), moneyW([tot(k)], true, 0, 220));
  const wd = m("debit", 18), dep = m("credit", 18), bal = moneyW(rows.map((r) => (r.balance === null || r.balance === undefined || r.balance === "" ? "" : INR.format(r2(num(r.balance))))).filter(Boolean), false, 0);
  // Particulars: 200 / 160 / 120 px by the box's width, falling to 120 px (fit.min) before anything is drawn short (with
  // amounts in the crores at 1,200 to 1,440 px it is 120 to 150 px: nothing cut). The tight widths (the third number):
  // Type its letters (its heading kept whole by newlook.css, fourth review M2); Status a dot, its heading's word unseen
  return { flex: "narr", key: BANK_FIT_KEY, floor: (bw) => (bw >= 1180 ? 200 : bw >= 1050 ? 160 : 120), min: 120, wide: ["led", "vt"], right: ["led", "vt", "ac"],
    cols: { pick: [30, 30], date: [110, 106, 92], wd: [wd, wd], dep: [dep, dep], bal: [bal, bal], st: [102, 78, 30], led: [200, 182], vt: [92, 92, 58], ac: [104, 104] } };
}

function Table({ tab, all }) {
  const b = B(), total = all.length, grid = useRef(null);
  const nSel = all.filter((r) => b.sel.has(r.id) && r.state !== "sent").length;
  // the keys (parts/bank/smart.js): up, down, Enter, Space, A; a ledger set from the keys moves on to the next line
  useEffect(() => { const g = grid.current; if (!g) return; const ch = (ev) => kbChange(ev, g); g.addEventListener("change", ch); return () => g.removeEventListener("change", ch); }, []);
  // a narration cut short shows its "More" (bankSmart.css): marked after every drawing and when the grid's width changes
  // speed part 2: at the frame's start, before it is painted, not in the drawing's own task (the first size asked for there
  // had the browser work out the style and layout of the whole page just drawn)
  useLayoutEffect(() => { const g = grid.current; let f = requestAnimationFrame(() => { f = 0; if (g && g.isConnected) markClipped(g); }); return () => { if (f) cancelAnimationFrame(f); }; });
  // the lines scroll in their own box (bankSmart.css): a scroll down over the box first brings the box up under the app's
  // header, then scrolls the lines, so it reads as one scroll; going up, the lines first, then the page
  // next-scroll-rdp: a wheel listener that may stop the scroll makes Chrome wait for the page before every scroll over it (on
  // a busy shared server, the wheel did nothing for a while); it is only there while the pointer is over the grid and the
  // spacious layout (where it has nothing to do) is off
  useEffect(() => { const g = grid.current; if (!g) return; const w = (ev) => wheelToTop(ev, g); let on = false;
    const off = () => { if (on) { on = false; g.removeEventListener("wheel", w); } };
    const enter = () => { if (on || (document.documentElement.classList.contains("bk-spacious") && window.innerWidth > 600)) return; on = true; g.addEventListener("wheel", w, { passive: false }); };
    g.addEventListener("pointerenter", enter); g.addEventListener("pointerleave", off);
    return () => { off(); g.removeEventListener("pointerenter", enter); g.removeEventListener("pointerleave", off); }; }, []);
  useEffect(() => { const g = grid.current; if (!g || typeof ResizeObserver !== "function") return; const o = new ResizeObserver(() => requestAnimationFrame(() => markClipped(g))); o.observe(g); return () => o.disconnect(); }, []);
  // a long statement: more lines load as the end comes into view (the scroll listener in src/js/23 finds this button)
  const more = <div className="bk-more"><button className="btn small" data-act="bankMore" onClick={() => bankAct("bankMore")}>Show {Math.min(100, total - Math.min(total, b.limit))} more ({total - Math.min(total, b.limit)} left)</button></div>;
  return <div className="bs-grid" ref={grid} tabIndex={0} data-bank-grid="" aria-label="Bank statement lines: arrow keys move, Enter sets the ledger" onKeyDown={(ev) => kbKey(ev, grid.current)}>
    <ListTable name="bank" className="bk-table gf-off" keepHead resize freeze={2} fit={newLook() ? bankFit(b.rows) : undefined} footEnd={newLook() ? <OldPosted kind="bank" foot /> : undefined} cols={cardCols(bankCols(b, all, nSel))} rows={all} rowKey={(r) => r.id} selected={b.sel} unit={["entry", "entries"]} of={listed(b)} limit={b.limit} more={more} footNote={<FootNote b={b} all={all} />} win findText={bankFindText} onWin={() => markClipped(grid.current)}
      after={(r) => (b.splitOpen === r.id && ["attention", "suggested", "ready"].includes(r.state) ? <SplitEditor r={r} /> : null)}
      rowProps={(r) => ({ className: "st-" + r.state + (b.sel.has(r.id) ? " picked" : "") + (b.kbRow === r.id ? " kb-on" : "") + (b.drawer === r.id ? " dr-on" : ""), "data-rid": r.id,
        onClick: (ev) => rowOpen(ev, r.id) })}
      empty={bankRangeOn() || (b.chips || []).length || b.sugOnly ? <>Nothing matches these filters. <button className="linkbtn" onClick={() => { b.chips = []; b.sugOnly = false; colChipAll("bank"); }}>Clear all filters</button> to see every entry.</> : EMPTY[tab === "done" && tabCounts(b.rows).old ? "old" : tab] || "Nothing here. Use Upload statement at the top right to add one."} />
  </div>;
}

// one line per party among the entries to review, to give all its entries one ledger
function groupCols() {
  return [
    { k: "name", role: "party", label: "Party", cls: "pt", v: (g) => g.name, cell: (g) => <><div className="pn">{g.name}</div><div className="nr" title={g.sample}>{g.sample}</div></> },
    { k: "out", role: "amount", label: "Withdrawals", cls: "n", v: (g) => num(g.out) || null, sum: (g) => num(g.out), cell: (g) => bkAmt(g.out) },
    { k: "inn", role: "amount", label: "Deposits", cls: "n", v: (g) => num(g.inn) || null, sum: (g) => num(g.inn), cell: (g) => bkAmt(g.inn) },
    { k: "n", label: "Entries", cls: "n gn", v: (g) => g.n, sum: (g) => g.n, fmt: (t) => String(t), cell: (g) => g.n },
    { k: "led", label: "Ledger for all its entries", cls: "lg", cell: (g) => { const sug = Object.entries(g.ledgers).sort((a, b) => b[1] - a[1])[0];
      return <><LedgerBox className={"lgbox" + (sug ? " sugg" : "")} value={sug ? sug[0] : ""} fk={"gkey:" + g.key} data-gkey={g.key} placeholder="Select ledger"
          aria-label={"Ledger for " + g.name} id={"g-" + g.key} />
        {sug && <span className="src">Suggested for {sug[1]} of {g.n}</span>}</>; } },
    { k: "ac", role: "act", cls: "ac", cell: (g) => <button className="btn small primary" onClick={() => { const inp = document.getElementById("g-" + g.key); applyGroup(g.key, inp ? inp.value : ""); acClose(); }}>Apply</button> },
  ];
}

function Groups() {
  const b = B(), q = b.q.trim().toLowerCase();
  const all = bankGroups().filter((g) => !q || (g.name + " " + g.sample).toLowerCase().includes(q));
  const more = <div className="bk-more"><button className="btn small" data-act="bankMore" onClick={() => bankAct("bankMore")}>Show more parties ({all.length - Math.min(all.length, b.limit)} left)</button></div>;
  return <ListTable name="bankParties" className="bk-table gf-off bk-groups" cols={groupCols()} rows={all} rowKey={(g) => g.key} unit={["party", "parties"]} limit={b.limit} more={more}
    empty="Nothing to review: every entry has a ledger. Use the Post to Tally tab to send them." />;
}

// after a search: give every line found the same ledger
// 24-Oct-2026: the lines found are the ones the table shows, with the quick chips too; with a chip on, "Set all" ticks
// exactly those and gives them the ledger (bulkAction, src/js/22), so it never reaches a line the table does not show
function Found({ shown }) {
  const b = B(), box = useRef(null), chips = (b.chips || []).length > 0 || !!b.sugOnly;
  const hits = shown.filter((r) => r.state !== "sent" && r.state !== "intally");
  // (review: the lines are filtered 250 ms after the last key (bankSearch). A press before that would act on the lines of
  // the new words, not the ones on screen: the page is drawn for the new words first, and nothing is set by that press)
  b.qShown = b.q;
  const setAll = (v) => {
    if (b.qShown !== b.q) return render();
    if (!chips) return applyToVisible(v);
    const l = exactLedger(v);
    if (!l) { toast("“" + v + "” is not a ledger in Tally. Choose one from the list, or create it."); return; }
    b.sel.clear(); hits.forEach((r) => b.sel.add(r.id)); bulkAction("ledger", l);
  };
  return (
    <div className="bk-found"><b>{hits.length}</b> entr{hits.length === 1 ? "y" : "ies"} match “{b.q.trim()}”
      {hits.length > 0 && <> · <span className="muted">set them all to</span>{" "}
        <input ref={box} type="text" className="bk-allled" data-ac="1" data-fk="allled" autoComplete="off" placeholder="a ledger from Tally" defaultValue={b.allLed || ""} aria-label="Ledger for all found" />
        <button className="btn small primary" onClick={() => setAll(box.current.value.trim())}>Set all {hits.length}</button></>}
      {" "}<button className="linkbtn" onClick={() => bankAct("bankClearSearch")}>Clear</button>
    </div>
  );
}

function LastFail({ f }) {
  return (
    <div className="bk-alert bad"><b>{f.file} was not read.</b> <Msg text={f.msg} />
      <div className="row" style={{ gap: 8, marginTop: 8 }}><span className="note">Read it again:</span>
        <button className="btn small" onClick={() => bankAct("bankRetryFree")}>Try again</button>
        <button className="btn small" disabled={!googleReady()} title={googleReady() ? undefined : "Google OCR is not set up"} onClick={() => bankAct("bankRetryGoogle")}>With Google OCR</button>
        <button className="btn small primary" disabled={!claudeReady()} title={claudeReady() ? undefined : "Claude is not available here"} onClick={() => bankAct("bankRetryClaude")}>With Claude</button>
        <button className="linkbtn" onClick={() => bankAct("bankCopyReport")}>Copy details for support</button>
        <button className="linkbtn" onClick={() => bankAct("bankDismissFail")}>Dismiss</button>
      </div>
      <ColsChoose f={f} />
      {/* read by "Copy details for support" */}
      <textarea id="bankReport" readOnly hidden value={f.report || ""} />
    </div>
  );
}

// before the ledgers are known, suggestions cannot be made: how to get them
function LedgerSetup({ co }) {
  // one row each (round 3, 05-Oct-2026), the how-to on hover and behind How
  if (hasLedgerList()) return null;
  // the ledger masters uploaded on Books are the client's list too (parts/bank/smart.js, 25-Oct-2026)
  if (ledgersFromBooks(co.id) === "loading") return <NoticeLine sev="info" text={"Loading ledgers from the books of " + co.name + "…"} />;
  if (B().ledgersLoading || (typeof TCloud === "object" && TCloud.on() && TCloud.has(co.id))) return <NoticeLine sev="info" text={"Loading ledgers from FinCom’s cloud copy of the books of " + ((TCloud.book(co.id) || {}).company || co.name) + "…"} />;
  if (bridgeLive(co)) return <NoticeLine sev="info" text={"Loading ledgers from Tally (" + Bridge.openFor(co).name + " is open)…"} />;
  if (live()) return <NoticeLine text={"Open " + Bridge.tallyName(co) + " in TallyPrime: its ledgers load by themselves."} how="Or import the ledger list from a file."><button className="btn small" data-led-excel="" onClick={() => bankAct("ledPick")}>Import from file</button></NoticeLine>;
  return <NoticeLine text={"Bring in the Tally ledger list for " + co.name + ": suggestions use only ledgers Tally has."} how="With FinCom Bridge this happens by itself. Or in Tally: Display More Reports → List of Accounts → Export (XML), and drop it on From Tally."><button className="btn small" data-go-from-tally="" onClick={() => goClient("books:import")}>Bring in from Tally</button>{" "}
    <button className="linkbtn" data-led-excel="" onClick={() => bankAct("ledPick")}>Import ledger list from Excel</button></NoticeLine>;
}

// the deleted statements (soft deletes, kept on the server and in this browser), read once for the Restore item
function trashOf(b) {
  if (b && (b.stmtsTrash === undefined || b.stmtsTrash === null)) {
    b.stmtsTrash = [];
    Promise.all([Trash.list(b.cid, "statement"), BankDB.get("stmtsTrash:" + b.cid)]).then(([l, old]) => {
      b.stmtsTrash = l.concat((old || []).map((x) => ({ label: x.st.bank + " " + fmtDate(x.st.from) + " to " + fmtDate(x.st.to), at: x.at, by: x.by, reason: "" })));
      if (b.stmtsTrash.length) render();
    }, () => {});
  }
  return b.stmtsTrash || [];
}

// a deleted statement to put back (the new look's Statements shows EmptyMore then too: an upload removed from its card says
// "More › Restore a deleted statement", fix round 2)
export const hasTrash = (b) => trashOf(b).length > 0;

// no statement yet: More with the bank's settings and, when one was deleted, Restore (also the new look's Statements, newlook/Bank.jsx)
export function EmptyMore() {
  return <div className="row" style={{ justifyContent: "flex-end", marginTop: 10, gap: 8 }}><More label="More" data-bank-empty-more="" items={[["Bank settings", () => bankAct("bankSettings")],
    trashOf(B()).length ? [<>Restore a deleted statement<small>{Trash.say(trashOf(B())[0])}</small></>, () => bankAct("bankRestoreStmt")] : null]} /></div>;
}

// with no statement open, a deleted one can still be put back
function RestoreMenu() {
  const t = trashOf(B());
  if (!t.length) return null;
  return <details className="bk-menu" data-more="bank-restore"><summary className="btn small">More</summary><div className="bk-menu-list">
    <button onClick={() => bankAct("bankRestoreStmt")}>Restore a deleted statement<small>{Trash.say(t[0])}</small></button>
  </div></details>;
}

function MoreMenu({ tc }) {
  const b = B();
  trashOf(b);
  const shut = (ev) => { const d = ev.currentTarget.closest("details"); if (d) d.open = false; };
  const M = ({ act, title, children, danger }) => <button className={danger ? "danger" : undefined} onClick={() => bankAct(act)}>{title}{children && <small>{children}</small>}</button>;
  return (
    <details className="bk-menu"><summary className="btn small">More</summary><div className="bk-menu-list">
      {newLook() && <><button data-bank-save="" onClick={(ev) => { shut(ev); saveNow(); }}>Save now<small>The statement's changes are also kept by themselves</small></button>
        <button data-bank-settings="" onClick={(ev) => { shut(ev); bankAct("bankSettings"); }}>Bank settings</button>
        <button data-bank-colreset="" onClick={(ev) => { shut(ev); resetFitWidths(BANK_FIT_KEY); }}>Reset column widths<small>The table's columns as they first were</small></button></>}
      {live() ? <>
        <M act="reconRun" title="Reconcile with Tally">Every statement line against the bank ledger in Tally: what to post, what to delete</M>
        <M act="bankBalCheck" title="Check the balance with Tally">Tally’s bank balance against the statement’s closing</M>
        <M act="bankCheckTally" title="Mark lines already in Tally">Reads the bank ledger; lines found there are not posted again</M>
        <M act="dupFind" title="Find double or wrong-date entries">Entries from this statement that are in Tally twice or under another date</M>
        <M act="bankSync" title="Reload ledgers from Tally">After you create or rename a ledger in Tally</M>
        <button onClick={() => { if (typeof closeMenus === "function") closeMenus(); const sh = window.bankShownReady ? new Set(window.bankShownReady) : null; bankPress("xml", bankRangeRows().filter((r) => r.state === "ready" && (!sh || sh.has(r.id)))); }}>Create a Tally file instead<small>Download an XML to import in Tally yourself</small></button>
      </> : <M act="bookPick" title="Match with Tally bank book" />}
      <M act="bankCsv" title="Download as CSV (opens in Excel)" />
      {S.engine && tc.attention > 0 && <M act="bankClaude" title="Ask Claude for the remaining entries" />}
      {/* (credit cards) an account read as a bank's that is in fact a credit card: said once, moved to Purchase › Credit cards */}
      {!S.cardTab && curStmt() && typeof cardKind === "function" && cardKind(accountFor(curStmt())) !== "card" && <button data-card-mark="" onClick={(ev) => { shut(ev); const a = accountFor(curStmt());
        askConfirm({ title: "Is " + (a.bank || "this account") + (a.last4 ? " ··" + a.last4 : "") + " a credit card?", body: "Its statements move to Purchase › Credit cards and are posted with the card’s own Tally ledger (a liability). Lines already posted stay as they are in Tally.", ok: "Yes, a credit card" }).then((x) => { if (x) cardAnswer(a.id, true); }); }}>This account is a credit card<small>Its statements move to Purchase › Credit cards</small></button>}
      <M act="bankClearStmt" title="Clear all decisions" />
      <M act="bankDelStmt" title="Delete this statement" danger>Asks for the client’s name; it can be restored</M>
      {(b.stmtsTrash || []).length > 0 && <M act="bankRestoreStmt" title="Restore a deleted statement">{Trash.say(b.stmtsTrash[0])}</M>}
    </div></details>
  );
}

// FINCOM-APP-STAGING-D (31-Oct-2026): lines kept without their reading (no id, dec or state: the lines a repair of the
// statement added before 01-Nov-2026, src/js/21 spliceMissing) are read here as they load, never an error on the page;
// they wait under To do with their suggestions and are kept so (here and in the cloud copy)
export function healRows(b) {
  let n = 0;
  (b.rows || []).forEach((r, i) => {
    if (!r || (r.id && r.dec && r.state)) return;
    if (!r.id) r.id = (b.cur || "st") + "-h" + i + "-" + String(r.fp || "").replace(/[^A-Za-z0-9]/g, "").slice(-8);
    if (!r.dec) r.dec = decodeNarr(String(r.narr || ""), (CO(b.cid) || {}).name || "");
    if (!r.state) Object.assign(r, { state: "attention", ledger: r.ledger || "", userSet: false });
    n++;
  });
  if (n) setTimeout(() => { if (B() !== b) return; try { suggestAll(b.rows, true); } catch (e) {} saveBank({ rows: true }); render(); }, 0);
  return n;
}

// spacious layout (01-Nov-2026): the slim rail (parts/bank/Rail.jsx) on the Bank page, whatever the page shows
export default function Bank() {
  if (B() && B().rows) bankSelected();   // a ticked line now older than 24 hours is unticked (src/js/22)
  return <><Rail /><BankPage /></>;
}
// the statement open: the spacious layout on (html.bk-spacious, parts/bank/Spacious.jsx)
function SpaceOn() { useSpacious(); return null; }

// Save: the statement's lines kept now (they are kept by themselves a moment after each change; this does it at once and
// says so), and sent to the firm account when signed in
function saveNow() {
  saveBank({ rows: true, hist: true, stmts: true });
  if (typeof cloudSoon === "function") setTimeout(cloudSoon, 950);
  toast(typeof Cloud === "object" && Cloud.on() ? "Saved on this computer; sending to the firm account." : "Saved on this computer.");
}

// the new look's Confirm button in the statement's row, beside Post (next-fix-nl-suggest review M1; beside the filters it
// made their row run off the page): the lines shown when a filter,
// search or dates limit them (the column filters too), else every suggestion of the statement its view shows; it counts exactly what it
// confirms (src/js/23 bankConfirmable)
function confirmOf(b, shown, fOn) {
  // a focus view ("Show these N lines", bankFocus) shows only its lines: only those are confirmed (third review M5)
  const focus = !!(b.focus && b.focus.ids);
  const limited = focus || !!fOn || !!String(b.q || "").trim() || (typeof bankRangeOn === "function" && !!bankRangeOn());
  const bsh = fOn ? listShownSet("bank") : null;
  // (seventh review A3) with nothing limiting the view, the statement's suggestions the view lets through (bankInView: a
  // held automatic line the 'Waiting for me' table leaves out is not counted), so the label counts what a press confirms
  const rows = limited ? bankConfirmable(shown.filter((r) => !bsh || bsh.has(r.id))) : bankConfirmable(null).filter(window.bankInView());
  // (sixth review M1) each line with the ledger it shows now: a press confirms only those still showing it (seventh review
  // A1 / A2 / R1: with no filter on as well; a line suggested after the drawing is left for the next press)
  return { limited, focus, rows, seen: rows.map((r) => ({ id: r.id, ledger: r.ledger })) };
}
// (sixth review M1) the lines the page's view lets through at a press (the tab, search, dates, chips, column filters), from
// the lines as they are then; bankAcceptRows (src/js/23) keeps only those. The column filters' set is the last drawing's,
// so each line is also tried against them as it is now (listPass)
window.bankInView = () => {
  const b = B(), view = apView("bank") === "auto" ? b.rows.filter((r) => isAuto(r) && !bankOld(r)) : apRows("bank", bankVisibleRows());
  const ids = new Set(smartRows(b, view).map((r) => r.id)), lf = listFOn("bank"), sh = lf ? listShownSet("bank") : null;
  return (r) => ids.has(r.id) && (!lf || ((!sh || sh.has(r.id)) && listPass("bank", r)));
};

// (fourth review M8) worked out again at the press, from the lines as they are then (a colleague's change may have come in
// with the redraw held): only the lines still suggested are confirmed, and the snack says how many. (L9) a ledger typed in a
// line's box is set as the press takes the focus from it: that change and the Confirm are undone together; (fifth review
// L3, L4) only a click of that same press (a pointer's, within 1.5 s): a press that never became a click chains nothing
// the owner (11-Dec-2026, "I cannot see the add a master in a bank statement page … one master and the multiple master by
// clicking only"): every line shown with a new ledger suggested, one press opens their review
function NewLedAll({ rows }) {
  const ids = B().sugRun || !NewLed.ready() ? [] : rows.filter((r) => r.state === "attention" && NewLed.guess(r)).map((r) => r.id);
  if (!ids.length) return null;
  return <button type="button" className="btn small" data-nl-all="" data-n={ids.length} title="Make a new Tally ledger for each party with no ledger: you check names and groups first" onClick={() => newLedOpen(ids)}>Create new ledgers ({ids.length})</button>;
}
let downUndo;
function ConfirmAll({ c }) {
  const n = c.rows.length, m = B().rows.filter((r) => r.source === "model" && r.state === "suggested" && !r.userSet).length;
  // (lib/mlShow.js) the lines FinCom's learning filled in are never confirmed in bulk: said, each confirmed by its own ✓
  const need = m > 0 && <span className="note" data-ml-need={m} title="Check each and press its ✓">{m + " filled by FinCom need a look"}</span>;
  if (!n) return need || null;
  const words = c.focus ? "Confirm " + n + " shown" : c.limited ? "Confirm " + n + " matching" : n === 1 ? "Confirm 1 suggestion" : "Confirm all " + n + " suggestions";
  return <><button type="button" className="btn small" data-nl-confirm-all="" data-n={n} title={c.focus ? "Confirm the suggested ledger of the lines shown" : c.limited ? "Confirm the suggested ledger of every line that matches the filter, including those not yet shown" : "Confirm the suggested ledger of every line that has one"}
    onPointerDown={() => { downUndo = { u: B().undo || null, t: Date.now() }; }} onPointerCancel={() => { downUndo = undefined; }} onBlur={() => { downUndo = undefined; }}
    onClick={(ev) => { const d = downUndo, u = B().undo, prev = d && ev.detail > 0 && Date.now() - d.t < 1500 && u && u !== d.u ? u : null; downUndo = undefined; bankAcceptRows(c.seen, prev); }}>{words}</button>{need && " "}{need}</>;
}

export function BankPage() {
  const b = B(), co = CO();
  if (!b || b.cid !== co.id) { loadBank(co.id); return <Loading what="bank statements" page="table" />; }
  if (b.loading) return <Loading what="bank statements" page="table" />;
  // (the statement open is one of this page's: a card's in Purchase › Credit cards, another's on the Bank page)
  if (typeof cardScope === "function") cardScope(b);
  healRows(b);
  // lines posted to Tally from a statement since deleted (parts/bank/goneSent.js): marked as they come in, said once
  const gm = markGone(b);
  if (gm.n) setTimeout(() => { saveBank({ rows: true }); toast(goneToast(gm)); }, 0);
  setTimeout(() => TallyProof.checkBank(co.id).catch(() => {}), 0);
  // next-fix-gone-repost: lines FinCom posted that its copy of Tally shows deleted go back to ready by themselves (src/js/96-not-in-tally.js)
  setTimeout(() => { if (typeof bankCopyGone === "function") bankCopyGone(co.id).catch(() => {}); }, 0);
  // next-fix-bank-neardup: lines FinCom's copy of Tally has on a day beside the statement's date, warned (src/js/96-bank-neardup.js)
  setTimeout(() => { if (typeof bankNearDup === "function") bankNearDup(co.id).catch(() => {}); }, 0);
  ensureFileInputs();
  const st0 = curStmt(), st = st0 && (typeof cardStmtIs !== "function" || cardStmtIs(co, st0) === !!S.cardTab) ? st0 : null;
  const top = <>
    {(BankDB.mode === "memory only" || BankDB.lost) && <div className="bk-alert bad">This browser is not keeping bank statements{BankDB.lost ? " (storage is full)" : ""}. Create the Tally file before closing, or use Chrome.</div>}
    {/* what FinCom is doing floats in view wherever you are on the page */}
    {/* Upload statement's progress and its answers, one per file, kept until dismissed (parts/bank/UploadSay.jsx) */}
    <UploadSay b={b} />
    {/* no reading tied: the person shows FinCom the columns once (parts/bank/LayoutAsk.jsx) */}
    <LayoutAsk b={b} />
    {/* (an upload's reading is said in UploadSay's one panel, never also here) */}
    {b.busy && !b.upNow && !(typeof uploadStatements === "function" && uploadStatements.on && uploadStatements.on.has(b.cid)) && <div className="busy-float"><BusyCard title={/Tally/.test(b.busy) ? "Working with Tally…" : "Working on the statement…"} detail={b.busy} /></div>}
    {b.moved && <div className="bk-alert"><b>{b.moved.file}</b> is a statement of {b.moved.name} (account ··{b.moved.last4}), so it was filed there.{" "}
      <button className="linkbtn" onClick={() => bankAct("bankOpenMoved")}>Open {b.moved.name}</button> <button className="linkbtn" onClick={() => bankAct("bankDismissMoved")}>Dismiss</button></div>}
    <PostReport rep={b.postReport} />
    <ReviewCheck rc={b.reviewCheck} />
    <FixBanner />
    {b.lastFail && !(b.say || []).some((c) => c.file === b.lastFail.file) && <LastFail f={b.lastFail} />}
    <LedgerSetup co={co} />
  </>;
  if (!st) return <>
    <div className="bk">
      {top}
      {S.cardTab ? <CardEmpty /> : <div className="bk-empty" id="bankDrop" tabIndex={0} role="button" onClick={() => bankAct("bankPick")} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); bankAct("bankPick"); } }}>
        <div className="bk-empty-ic">⤒</div><h2>No bank statement yet</h2>
        <p className="note">Drop a statement here, or click to choose one: Excel or CSV from net banking works best, and PDFs and photos are read too.</p>
      </div>}
      {S.cardTab && <CardSay b={b} st={null} />}
      {/* clean-up batch 3: one next step (the drop zone); the bank's settings and a restore are under More */}
      <EmptyMore />
    </div>
    {b.showSettings && <BankSettings />}
  </>;

  // the account's Tally ledger as chosen (review 19): shown from what was confirmed, whether or not the ledger list has
  // loaded yet; asked for only for a new account, a guess to confirm, or a ledger gone from a complete list
  const acc = accountFor(st), accChoice = bankLedgerChoice(CO(), acc), accLedger = accChoice.value, tc = tabCounts(bankRangeRows()), tab = bankTab();
  // the account's Tally ledger, once confirmed, is a few words in the header line (24-Oct-2026: a line of its own)
  const accFull = acc.id ? acc : Object.assign({ id: st.acctId, bank: st.bank }, acc), accSure = !!accLedger && !accChoice.gone && accChoice.state === "confirmed";
  const card = typeof cardKind === "function" ? cardKind(acc) : "", isCard = card === "card";
  const repaired = b.rows.filter((r) => r.repaired).length, book = b.books[st.acctId];
  const sum = (k) => money(st[k === "debit" ? "totDr" : "totCr"] || b.rows.reduce((a, r) => a + (bankAside(r) ? 0 : num(r[k])), 0));
  // the lines the table lists: the tab, search, column filters and dates (bankVisibleRows, src/js/22), then the quick
  // chips and "suggestions only" (parts/bank/smart.js); the filter bar counts and adds them up (it replaces the ChipBar)
  const view = apView("bank") === "auto" ? b.rows.filter((r) => isAuto(r) && !bankOld(r)) : apRows("bank", bankVisibleRows()), shown = smartRows(b, view);
  // the ready lines shown now, when a filter is on (re-review of fdeb79bd8); [] otherwise
  const fOn = smartOn(b) || ["date", "narr", "wd", "dep", "led"].some((k) => colActive("bank", k)) || listFOn("bank"), bsh = fOn ? listShownSet("bank") : null;
  const pv = fOn ? shown.filter((r) => r.state === "ready" && (!bsh || bsh.has(r.id))) : [];
  // the same lines for More › Create a Tally file instead (bankFile, src/js/23); null: no filter, every ready line
  window.bankShownReady = fOn ? pv.map((r) => r.id) : null;
  if (b.dense === undefined) b.dense = denseOn();
  // posting (moved from the bar at the foot to the header, spacious layout). next-fix-basics-2: never waits on the account's
  // ledger or the Tally company: the press settles them (parts/postPress.jsx), and the number is the lines it sends
  const scope = (fOn ? pv : bankRangeRows()).filter((r) => r.state === "ready"), ns = bankSendable(scope).length, nothing = ns ? "" : bankNothingWords(scope);
  // the statement's lines are shown (not the rules, not one line per party): a line's details can sit beside them
  const lines = tab !== "rules" && !(tab === "review" && b.grouped && apView("bank") !== "auto");
  // the lines on screen (the column filters too): the open line's details only while it is one of them;
  // a tab, filter, search or statement changed, or posting moved it off this tab: the panel shuts (18-Nov-2026 review)
  const lsh = lines && b.drawer ? listShownSet("bank") : null, onScreen = lsh ? shown.filter((r) => lsh.has(r.id)) : shown;
  if (b.drawer && (tab === "rules" || (b.drIn && b.drIn !== b.cur) || !onScreen.some((x) => x.id === b.drawer))) drawerGone(b);
  b.drIn = b.drawer ? b.cur : null;
  return <>
    <SpaceOn />
    <div className={"bk bk-smart bk-space" + (b.dense ? " bk-dense" : "") + (lines && b.drawer ? " bk-dr-open" : "")} data-density={b.dense ? "compact" : "comfortable"}>
      {/* upload-pages (14-Oct-2026): the states are the page's one row of states (parts/StateBar.jsx); the rules are not a
          state, so they open from their own button. 24-Oct-2026: the search and Group by party are in the filter bar */}
      {tab === "rules" && <div className="bk-bar"><button className="btn small" data-bank-rules-back="" onClick={() => bankTabGo("review")}>← Back to the statement</button></div>}
      {/* one line (24-Oct-2026: a card of about 100 px and a line of checks under it): the account and its period, the check
          of the running balance, the four figures, the buttons */}
      <div className="bk-head bs-head" data-bank-head="">
        <div className="bk-id">
          <span className="bsp-client" data-bank-client="" title={co.name}>{co.name}</span>
          {pageStmts(b).length > 1
            ? <StmtPick b={b} st={st} />
            : <h2 className="bk-title">{accLedger || st.bank}</h2>}
          {accSure && <BankLedger co={CO()} acc={accFull} compact />}
          <span className="bsp-period" data-bank-period="">{fmtDate(st.from)} – {fmtDate(st.to)}</span>
          <div className="bk-sub">{st.bank}{st.card && st.card.number ? " · Card " + st.card.number : st.acct ? " · A/c " + st.acct : ""} · {fmtDate(st.from)} to {fmtDate(st.to)} · {b.rows.length} entries{goneCount(b) > 0 && <span className="bs-gone-n" data-gone-n=""> · ⚠ {goneCount(b)} posted before</span>}</div>
        </div>
        {/* the running-balance words are in FixBanner (parts/BankChecks.jsx), seen at every width: this row was 0 px wide */}
        <div className="bk-check">
          {repaired > 0 && <> <span className="warn">· {repaired} amounts were read from the balance change (marked ≈)</span></>}
          <DupWords st={st} />
          {st.cut && <> <span className="bad" data-bank-cut="">· ✖ {BankOverlap.cutWords(st.cut)}</span></>}
          {book && <> <span className="muted">· {book.live ? "Checked against Tally " + fmtDateTime(book.importedAt) : "Matched with the Tally bank book"}</span></>}
          <AutoMastersWords cid={co.id} lead=" · " />
        </div>
        {isCard || st.card ? <CardFigures st={st} sum={sum} /> : <dl className="bk-figs">
          <div className="bsp-oc"><dt>Opening</dt><dd>{st.opening !== undefined ? money(st.opening) : "—"}</dd></div>
          <div data-bank-dr=""><dt>Withdrawals (Dr)</dt><dd>{sum("debit")}</dd></div><div data-bank-cr=""><dt>Deposits (Cr)</dt><dd>{sum("credit")}</dd></div>
          <div className="bsp-oc"><dt>Closing</dt><dd>{st.closing !== undefined ? money(st.closing) : "—"}</dd></div>
        </dl>}
        <div className="bk-actions">
          {/* the new look (next-fix-nl-suggest, the owner: "too bulky"): Save and Settings under More, no Rules button (the
              Rules tab is above), Post the one button */}
          {newLook() && tab === "review" && !b.sel.size && <ConfirmAll c={confirmOf(b, shown, fOn)} />}
          {/* the owner, 11-Dec-2026: the new ledgers FinCom suggests for the lines shown, one press, nothing ticked first */}
          {!b.sel.size && <NewLedAll rows={shown} />}
          {/* (next-fix-bank-open) the statement's lines still being suggested, in parts (src/js/22 bankSuggestSoft) */}
          {b.sugRun && <span className="note" data-sug-run="" role="status">Suggesting ledgers…</span>}
          {!newLook() && <button className="btn small" data-bank-save="" title="Keep the statement's changes now (they are also kept by themselves)" onClick={saveNow}>Save</button>}
          {/* final review of the column filters: a filter on (smartOn, the column funnels), Post and Create Tally file take
              only the ready lines shown now; none shown: the button is off and says so; no filter: as before */}
          {/* (F5 of the review of 03-Dec-2026) the number is what is sent (bankSendWhy, one answer for both); nothing can go:
              off, and the words why beside it, seen (never a hover title), and a press does nothing at all */}
          {canPostTally(CO()) ? <button className="btn small primary" data-bank-post="" data-post-n={ns} data-post-shown={fOn ? ns : undefined} disabled={!ns}
            onClick={() => bankPress("post", scope)}>{!fOn ? "Post to Tally (" + ns + ")" : scope.length ? "Post " + ns + " shown to Tally" : "No Ready line shown: clear filters to post all " + tc.post}</button>
            : <button className="btn small primary" data-bank-post="" data-post-n={ns} data-post-shown={fOn ? ns : undefined} disabled={!ns}
              onClick={() => bankPress("xml", scope)}>{!fOn ? "Create Tally file (" + ns + ")" : scope.length ? "Create Tally file of " + ns + " shown" : "No Ready line shown: clear filters to export all " + tc.post}</button>}
          {!ns && (scope.length > 0 || !fOn) && <span className="note" data-post-none="">{nothing || "Nothing ready to post."}</span>}
          {!newLook() && <><button className="btn small" data-bank-rules="" aria-pressed={tab === "rules"} onClick={() => bankTabGo("rules")}>Rules</button><button className="btn small" onClick={() => bankAct("bankSettings")}>Settings</button></>}<MoreMenu tc={tc} /></div>
      </div>
      {/* what needs saying about the statement, between its header and the row of tabs and filters (spacious.css orders the
          page: header, these, the tabs and filters in one row, then the lines) */}
      <div className="bsp-pre">
        <PostAsk where="bank" co={CO()} okText={canPostTally(CO()) ? "Post" : "Create Tally file"} />
        {accLedger && !isCard && (Bridge.on() || st.tallyBal) && <BankBalance st={st} />}
        <Recon />
        {card === "card?" ? <CardAsk acc={acc} st={st} /> : !accSure && (isCard ? <CardLedger key={acc.id} co={CO()} acc={accFull} /> : <BankLedger co={CO()} acc={accFull} />)}
        {isCard && <CardSay b={b} st={st} />}
        {top}
        <OverlapPanel st={st} />
        <ColsLine key={st.id} st={st} />
        <Gone /><DupFind /><BankFocus />
        {tab === "done" && !b.focus && live() && tc.done + tc.old > 0 && <div className="bk-found"><span className="muted">Deleted some of these in Tally?</span> <button className="btn small" onClick={() => bankAct("goneCheck")}>Check they are still in Tally</button></div>}
        {b.offerRule && <div className="bk-found" style={{ borderColor: "var(--ledger)" }}><b>Keep this as a rule?</b> Every future line containing “{b.offerRule.text}” would go to <b>{b.offerRule.ledger}</b> by itself.{" "}
          <button className="btn small primary" onClick={() => bankAct("ruleFromBulk")}>Yes, make the rule</button><button className="linkbtn" onClick={() => bankAct("ruleNoThanks")}>No thanks</button></div>}
      </div>
      {/* next-problem-tabs: the lines that did not go into Tally, with the problem, why and what to do */}
      {ntOn("bank") && tab !== "rules" ? <NotThroughPanel page="bank" /> : <>
      {tab !== "rules" && <SmartBar rows={shown} base={view} grouped={b.grouped} />}
      {b.q.trim() && tab !== "rules" && <Found key={b.q} shown={shown} />}
      {tab !== "rules" && <AutoFilter kind="bank" all={b.rows} />}
      {tab === "rules" ? <RulesPanel /> : lines ? <Table tab={tab} all={shown} /> : <Groups />}
      {/* a line's details: beside the table on a wide screen (spacious.css, .bk-dr-open), so drawn right after it */}
      {tab !== "rules" && <Drawer rows={onScreen} />}
      {tab !== "rules" && apView("bank") === "auto" && <RunLine />}</>}
    </div>
    {b.showSettings && <BankSettings />}
    {b.nlOpen && <NewLedReview key={b.nlOpen.seq} />}
  </>;
}

// the bar at the bottom: what is ticked and what can be done with it, or the counts and posting; and the last
// change, with Undo
export function BankBar() {
  const b = B();
  // the table's box ends where this bar starts (spacious layout): measured again whenever the bar is drawn or changes size
  const barRef = useRef(null);
  useLayoutEffect(() => { fillSoon(); });   // (next-fix-freezes-4: at the frame's start, before the paint: useSpacious)
  // the message at the bottom (the toast) stays above this bar: its height as --toast-lift (styles/arc-look.css)
  // next-fix-page-blocked (FINCOM-APP-STAGING-17): taken away when the bar goes, not at each drawing. A value on <html> is
  // inherited by every element: each change has the browser work out the whole page's style again (0.8 s with 1,750 lines
  // shown), and it was removed and set again at every drawing, so at every key typed (the same value set again changes nothing)
  // (speed, 6,000-line statements) watched from when the bar shows until it goes, not set up again at each drawing: reading
  // its height at each drawing had the browser lay out every line drawn again (0.16 s with 3,100 lines); the watcher's
  // own first answer, and each change of size, come after the browser's layout, with nothing more to lay out
  const barOn = !!(b && !b.loading && curStmt());
  useEffect(() => {
    const el = barRef.current, h = document.documentElement;
    // (next-fix-freezes-4: set only when it changed)
    const put = (v) => setLocalVar("--toast-lift", v ? v + "px" : "");   // (lib/localVars.js: never restyles the whole page)
    const lift = () => put(el && el.isConnected ? el.offsetHeight : 0);
    if (!el || typeof ResizeObserver !== "function") { const raf = requestAnimationFrame(lift); return () => cancelAnimationFrame(raf); }
    const o = new ResizeObserver(() => { fillSoon(); lift(); }); o.observe(el);   // the next frame (fillSoon: FINCOM-APP-STAGING-E)
    return () => o.disconnect();
  }, [barOn]);
  useEffect(() => () => setLocalVar("--toast-lift", ""), []);
  // next-fix-bank-narration: a page's footer or head that an older reading joined to a narration, cut off once the statement
  // is open, on its lines not yet posted (src/js/96-bank-foot.js bankFootHeal; a line posted or in Tally is never changed)
  const opened = b && !b.loading && b.cur && b.rowsOf === b.cur ? b.cid + ":" + b.cur : "";
  // (and its posted lines tagged by date, amounts and balance too, src/js/96-bank-decide.js bankTagBal)
  useEffect(() => {
    const x = B(); if (!opened || !x || x.rowsOf !== x.cur) return;
    if (typeof bankTagBal === "function" && bankTagBal(x, x.rows)) saveBank({ posted: true });
    if (typeof bankFootHeal === "function" && bankFootHeal(x.rows)) { saveBank(); render(); }
  }, [opened]);
  if (!b || b.loading || !curStmt()) return null;
  bankSelected();
  const tc = tabCounts(bankRangeRows()), nsel = b.sel.size;
  // the lines Confirm all suggestions confirms, counted alike (src/js/23 bankConfirmable)
  const nConf = bankConfirmable().length;
  // review of 02-Oct-2026: with no Tally ledger chosen for this bank account nothing can be said about which lines are in
  // Tally ("184 no longer in Tally · post them again" was shown for lines of an account with no ledger). next-fix-basics-2:
  // no "Posting waits" line: Post settles the ledger itself on the press (parts/postPress.jsx)
  const accNow = accountFor(curStmt()), noLed = !bankLedgerReady(CO(), accNow);
  let left, right;
  if (nsel) {
    const rows = bankSelected(), readySel = rows.filter((r) => r.state === "ready"), ready = bankSendable(readySel).length;
    left = <><b>{nsel} selected</b> <span className="muted">· {money(r2(rows.reduce((a, r) => a + (r.debit || r.credit), 0)))}</span> <button className="linkbtn" onClick={() => bankAct("bankSelNone")}>Clear</button></>;
    right = <>
      {/* Enter in this box, or a ledger picked from its list, applies it (src/js/23) */}
      <input type="text" className="lgbox" data-bulkled="" data-fk="bulkled" data-ac="1" autoComplete="off" placeholder={"Ledger for the " + nsel + " selected"} aria-label="Ledger for the selected" />
      <button className="btn" onClick={() => bankAct("bankBulkLedger")}>Apply ledger</button>
      {/* 24-Oct-2026: the voucher type and a narration for all of them at once (parts/bank/smart.js), with Undo */}
      <select className="bs-in" data-bulk-vt="" aria-label="Voucher type for the selected" value="" onChange={(ev) => bulkVtype(ev.target.value)}>
        <option value="">Voucher type…</option>{VTYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      <input type="text" className="bs-in bs-narrin" data-bulk-narr="" autoComplete="off" placeholder="Narration ({month}, {party})" aria-label="Narration for the selected"
        onKeyDown={(ev) => { if (ev.key === "Enter") bulkNarr(ev.target.value); }} />
      <button className="btn" data-bulk-narr-apply="" title="Set this narration on the selected lines" onClick={(ev) => bulkNarr(ev.currentTarget.previousSibling.value)}>Set</button>
      <NewLedBulk rows={rows} />
      {rows.some((r) => r.state === "suggested") && <button className="btn primary" onClick={() => bankAct("bankBulkAccept")}>Confirm</button>}
      {rows.some((r) => ["attention", "suggested", "ready"].includes(r.state)) && <button className="btn" onClick={() => bankAct("bankBulkIgnore")}>Ignore</button>}
      {rows.some((r) => r.state === "ignored") && <button className="btn" onClick={() => bankAct("bankBulkRestore")}>Restore</button>}
      {live() && ready > 0 && <button className="btn primary" data-bank-bulk-post="" onClick={() => { b.sel.clear(); bankPress("post", readySel, "bankbar"); }}>Post {ready} to Tally</button>}
      {live() && readySel.length > 0 && !ready && <span className="note" data-post-none="">{bankNothingWords(readySel)}</span>}
    </>;
  } else {
    // upload-pages: the counts of the states are the state bar's; here only what is not a state
    left = <>{tc.filed > 0 && <span className="bk-stat"><b>{tc.filed}</b> in a Tally file, not found in Tally</span>}
      {tc.gone > 0 && !noLed && <span className="bk-stat" data-bank-gone=""><b>{tc.gone}</b> no longer in Tally <button className="linkbtn" onClick={() => bankRepostGone()}>post them again</button></span>}
      <PostAsk where="bankbar" co={CO()} /></>;
    right = <>
      {nConf > 0 && !newLook() && <button className="btn" onClick={() => bankAct("bankAcceptAll")}>{bankColFilterOn() ? "Confirm " + nConf + " matching" : b.from || b.to ? "Confirm " + nConf + " in these dates" : "Confirm all suggestions (" + nConf + ")"}</button>}
      {canPostTally(CO()) && postThroughWords(CO()) && <span className="note" data-post-through="">{postThroughWords(CO())}</span>}
      {/* Post to Tally / Create Tally file: in the page's header line (spacious layout, 01-Nov-2026) */}
    </>;
  }
  const u = !nsel && b.undo;
  // the new look: Confirm all suggestions is beside the tabs (SmartBar.jsx); a bar with nothing to say is not drawn
  // third review (merged with the bar's Post question, PostAsk where="bankbar"): such a bar is drawn but not seen
  // (.nl-bankbar-quiet, newlook.css; not .bs-bankbar, which pages and tests read as the bar in view), so a question drawn in it (a [data-post-ask]) shows; never a press that ends in silence
  // (next-fix-basics-2: no "Posting waits" line for a bank account with no ledger, so that alone does not draw the bar; Post asks it in the bar, [data-post-ask])
  const quiet = newLook() && !nsel && !u && !(tc.filed > 0 || (tc.gone > 0 && !noLed) || (canPostTally(CO()) && postThroughWords(CO())));
  const said = u && (u.what === "set" || u.what === "bulk"
    ? <>{u.label} → <b>{u.ledger}</b>{u.others ? " · also " + entries(u.others) + " of this party" : ""}{u.ruleKeys && u.ruleKeys.length ? " · remembered" : ""}</>
    : u.what === "clear" && u.n > 1 ? "All decisions cleared" : entries(u.n) + " " + ({ accept: "confirmed", ignore: "ignored", restore: "restored", clear: "cleared", unready: "moved back to review", vtype: "given a voucher type", narr: "given a narration", split: "split changed" }[u.what] || "changed"));
  return (
    <div ref={barRef} className={"actionbar bk-actionbar " + (quiet ? "nl-bankbar-quiet" : "bs-bankbar")}>
      {u && <div className="bk-snack"><span>{said}</span><button className="linkbtn" onClick={() => bankAct("bankUndo")}>Undo</button>
        {u.ruleKeys && u.ruleKeys.length > 0 && <button className="linkbtn" onClick={() => bankAct("bankForget")}>Don’t remember</button>}
        <button className="icon" aria-label="Close" onClick={() => bankAct("bankUndoOk")}>✕</button></div>}
      <div className="ab-left">{left}</div><div className="ab-right">{right}</div>
    </div>
  );
}

// next-fix-basics-2: one press of Post to Tally / Create Tally file: the Tally company (posting only) and the account's
// ledger settled by FinCom when they are exact, else asked inline (where), then the lines counted on the button are sent
// (the review of 03-Dec-2026) the press belongs to this client, statement and account (at): the question and the run are
// refused once another is open; the lines are those pressed, as they are when it runs (count: what can go now, by the
// same answer as the number on the button)
// (the second review) a statement without an account id is tied to the client's account with the same full number;
// otherwise the press asks which account it is, and a new account is made only on that answer (never on the press,
// Create Tally file and a member's press included). A statement whose number is not its account's is asked the same way
// (postPress.jsx whichAsk); "this account" is kept on the statement (acctOk) so it is not asked again
function bankPress(kind, rows, where) {
  const ids = rows.map((r) => r.id), co = CO(), st = curStmt();
  if (!co || !st) return;
  if (!st.acctId) {
    const n = bankFullNo(st.acct), same = n ? (co.bankAccounts || []).filter((a) => a && a.id && bankFullNo(a.acct) && bankNo0(bankFullNo(a.acct)) === bankNo0(n)) : [];
    if (same.length === 1) { st.acctId = same[0].id; saveBank({ stmts: true }); }
  }
  const acc = st.acctId ? accountFor(st) : null, stNo = st.acctOk && st.acctOk === bankDigits(st.acct) ? "" : st.acct;
  const at = () => { const b = B(), s = curStmt(); return b && s ? b.cid + "|" + s.id + "|" + (s.acctId || "") : ""; };
  const busy = (t) => { const b = B(); if (b) { b.busy = t; render(); } };
  const count = () => { const b = B(); return b ? bankSendable(b.rows.filter((r) => ids.includes(r.id))).length : 0; };
  const repress = () => { const b = B(); return bankPress(kind, b ? b.rows.filter((r) => ids.includes(r.id)) : [], where); };
  return pressPost({ co, where: where || "bank", company: kind === "post", file: kind === "xml", bankSt: st, acc: acc && acc.id ? acc : null, stNo, busy, at, count, repress,
    run: () => (kind === "post" ? postBankToTally(ids) : exportBankXml(ids)) });
}
