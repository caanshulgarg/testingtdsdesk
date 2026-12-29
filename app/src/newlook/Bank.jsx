// Bank in the new look (the owner, 22-Nov-2026: "all the learnings of the old bank page must go with the new design,
// proper filters, columns like the old one"; "a bank statements tab"; "page is eating lot of spaces therefore little
// bank entries is being seen"). Four tabs: Statements · Lines to review · Rules · Reconciliation.
//   - Lines to review IS today's bank page (screens/Bank.jsx BankPage): every column, its filter in the column's heading
//     (ColFunnel / HeadFilter, the old design's), the suggestions and their source, splits, the bulk bar, the drawer, the
//     checks, More's tools, Post. Only its spacing changes (newlook.css: one slim head line, one-line rows), and the bank
//     rail gives way to the new menu (folded to icons under 1400 px);
//   - Statements: every statement of the client, by account, in the one list table (ListTable: a filter in every
//     heading, sort, totals of what is shown): period, file, uploaded, lines, opening and closing (✓ when the opening is
//     the closing before it), how many are done, one status word; a month missing between two statements is a dashed
//     row with Upload. A click opens that statement's lines;
//   - Rules: today's rules (b.filter "rules"); Reconciliation: the reconciliation with Tally (BankChecks Recon).
import { BankPage, EmptyMore, hasTrash } from "../screens/Bank.jsx";
import UploadSay from "../parts/bank/UploadSay.jsx";
import { BankSettings, RulesPanel, rulesCount } from "../parts/BankSettings.jsx";
import { Recon } from "../parts/BankChecks.jsx";
import ListTable from "../parts/ListTable.jsx";
import { NLSkel, Pill } from "./parts.jsx";
import "./newlook.css";

const TABS = [["stmts", "Statements"], ["lines", "Lines to review"], ["rules", "Rules"], ["recon", "Reconciliation"]];
const d10 = (s) => String(s || "").slice(0, 10);
const addDay = (d, n) => { const t = Date.parse(d10(d) + "T00:00:00Z"); return isNaN(t) ? "" : new Date(t + n * 864e5).toISOString().slice(0, 10); };
const last4Of = (co, st) => { const a = ((co && co.bankAccounts) || []).find((x) => x.id === st.acctId) || {}; return a.last4 || String(st.acct || "").slice(-4); };
const acctName = (co, st) => { const a = ((co && co.bankAccounts) || []).find((x) => x.id === st.acctId) || {}, l4 = last4Of(co, st); return (st.bank || a.bank || "Bank") + (l4 ? " ··" + l4 : ""); };

// a statement's counts: its lines as they are now when it is the one open, else as last kept with it
function countsOf(b, st) {
  if (b.cur === st.id && b.rows && b.rows.length) { const c = {}; b.rows.forEach((r) => { if (!(typeof bankAside === "function" && bankAside(r))) c[r.state] = (c[r.state] || 0) + 1; }); return c; }
  return st.counts || null;
}
// every statement, by account and date, with a dashed row for a month missing between two of them. The missing months
// and the opening chain are the old page's own (BankOverlap.join, src/js/96-bank-overlap.js: the printed periods; when it
// cannot be told whether a period was printed, "Possibly no statement for …"; an opening or closing not known is never
// read as 0; a statement that overlaps the one before is not a gap), never a rule of this page's (the review, 23-Nov-2026)
const known = (x) => x !== undefined && x !== null && x !== "";
const prevOf = (all, st) => all.filter((x) => x !== st && x.id !== st.id && x.acctId === st.acctId && x.to && st.from && x.to <= st.from && x.from < st.from)
  .sort((a, b) => (a.to !== b.to ? (a.to < b.to ? 1 : -1) : String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || ""))))[0] || null;
export function stmtRows(b, co) {
  // (a credit card's statements are in Purchase › Credit cards: src/js/96-bank-card.js cardStmtIs)
  const by = new Map(), all = (b.stmts || []).filter((s) => typeof cardStmtIs !== "function" || !cardStmtIs(co, s)), J = typeof BankOverlap === "object" && BankOverlap.join ? BankOverlap.join : () => null;
  all.forEach((st) => { const k = st.acctId || st.bank || ""; (by.get(k) || by.set(k, []).get(k)).push(st); });
  const out = [];
  by.forEach((list) => {
    list.sort((x, y) => String(x.from || "").localeCompare(String(y.from || "")));
    list.forEach((st) => {
      const c = countsOf(b, st), n = st.n || (c ? Object.values(c).reduce((a, x) => a + x, 0) : 0);
      const done = c ? (c.sent || 0) + (c.intally || 0) + (c.ignored || 0) : null, review = c ? (c.attention || 0) + (c.suggested || 0) : null, ready = c ? c.ready || 0 : null;
      let j = null; try { j = J(all, st); } catch (e) { j = null; }
      const g = j && (j.gap || j.maybeGap);
      if (g) out.push({ id: "gap:" + st.id, gap: true, sure: !!j.gap, words: g.words, acct: acctName(co, st), from: g.from, to: g.to });
      // the chain: this statement opens where the one before it closed (both known; the one before by BankOverlap's rule)
      // (join says nothing when the two meet with no difference: the one before is then picked as join picks it)
      const prev = j ? j.prev : prevOf(all, st);
      const chain = j && j.diff ? false : prev && known(prev.closing) && known(st.opening) && Math.abs(Number(prev.closing) - Number(st.opening)) < 0.01 ? true : null;
      const why = st.badRows ? st.badRows + (st.badRows === 1 ? " line does" : " lines do") + " not agree with the running balance" : chain === false ? "Opens at " + money(st.opening) + "; the statement before closed at " + money(prev.closing) : st.cut ? "Some pages were not read" : "";
      const word = why ? "Problem" : !c ? "New" : review ? "To review" : ready ? "Ready" : done >= n && n ? "Done" : "To review";
      // (next-bank-amount-checked) lines a person let through, and totals that do not agree: said under the word.
      // (next-dash-words-tests) pages not read when why says something else, and a filtered sheet holding only some of the
      // bank's lines (FixBanner's words), too
      const also = [st.cut && !/pages were not read/.test(why) ? "some pages were not read" : "", st.okRows ? st.okRows + (st.okRows === 1 ? " entry was" : " entries were") + " checked by a person" : "",
        st.summaryOk === false ? "its opening and closing do not agree with its lines" : "", st.gapRows ? "the file holds only some of the bank’s lines" : ""].filter(Boolean).join("; ");
      // (next-fix-nobal-1229) no running balance printed and no opening and closing to check its lines by: a mark of its own
      // (a warning tag: on a phone's card it is on the card's face, never behind the tap)
      const nb = !!st.noBal && !(known(st.opening) && known(st.closing));
      out.push({ id: st.id, st, acct: acctName(co, st), from: d10(st.from), to: d10(st.to), file: st.fileName || "", up: d10(st.uploadedAt), n, done, word, why: [why, also].filter(Boolean).join("; "), nb, chain, open: b.cur === st.id });
    });
  });
  return out;
}

function Statements({ b, co }) {
  const rows = stmtRows(b, co), open = (r) => () => { if (r.gap) return doAct("uploadHere"); S.nlBankTab = "lines"; Promise.resolve(b.cur === r.id ? null : openStatement(r.id)).then(() => { if (bankTab() === "rules") bankTabGo("review"); render(); }); };
  const cols = [
    { k: "acct", role: "party", label: "Account", v: (r) => r.acct, cell: (r) => <b>{r.acct}</b> },
    { k: "from", role: "date", label: "From", v: (r) => r.from, cell: (r) => (r.from ? fmtDate(r.from) : "") },
    { k: "to", role: "date", label: "To", v: (r) => r.to, cell: (r) => (r.to ? fmtDate(r.to) : "") },
    { k: "file", label: "File", v: (r) => (r.gap ? "" : r.file), cell: (r) => (r.gap ? <span className="nl-gap-w" data-nl-gap={r.sure ? "sure" : "maybe"}>{r.words}</span> : <span className="nl-cut" title={r.file}>{r.file || "—"}</span>) },
    { k: "up", role: "date", label: "Uploaded", v: (r) => r.up || "", cell: (r) => (r.up ? fmtDate(r.up) : "") },
    { k: "n", label: "Lines", cls: "n", v: (r) => (r.gap ? null : r.n), sum: (r) => (r.gap ? 0 : r.n), fmt: (t) => String(t), cell: (r) => (r.gap ? "" : r.n) },
    { k: "open", role: "amount", label: "Opening", sum: false, v: (r) => (r.gap || !known(r.st.opening) ? null : Number(r.st.opening)),
      cell: (r) => (r.gap || !known(r.st.opening) ? "" : <>{money(r.st.opening)}{r.chain === true && <span className="nl-ok" title="The statement before closed at this balance"> ✓</span>}</>) },
    { k: "close", role: "amount", label: "Closing", sum: false, v: (r) => (r.gap || !known(r.st.closing) ? null : Number(r.st.closing)), cell: (r) => (r.gap || !known(r.st.closing) ? "" : money(r.st.closing)) },
    { k: "done", label: "Done", v: (r) => (r.gap || r.done === null ? null : r.n ? Math.round((100 * r.done) / r.n) : 0),
      cell: (r) => (r.gap || r.done === null ? "" : <span className="nl-prog" title={r.done + " of " + r.n + " lines done"}><i style={{ "--w": (r.n ? Math.min(100, (100 * r.done) / r.n) : 0) + "%" }} /><small>{r.done + " of " + r.n}</small></span>) },
    { k: "st", role: "status", label: "Status", v: (r) => (r.gap ? (r.sure ? "Problem" : "To review") : r.word), cell: (r) => <><Pill w={r.gap ? (r.sure ? "Problem · missing" : "To review · possibly missing") : r.word} />{r.nb && <div><span className="tag warn" data-nl-nobal="" title="No running balance is printed on this statement: open it and enter its opening and closing balance to check that no line is missing">Not balance-checked</span></div>}{r.why && <div className="nl-why">{r.why}</div>}</> },
    { k: "ac", role: "act", cls: "n", cell: (r) => <button type="button" className={"btn small" + (r.gap ? "" : r.open ? " primary" : "")} data-nl-stmt-open={r.id} onClick={open(r)}>{r.gap ? "Upload" : "Open"}</button> },
  ];
  return <div className="nl-stmts" data-nl-stmts="">
    <ListTable name="nlStmts" className="bk-table nl-table" cols={cols} rows={rows} rowKey={(r) => r.id} unit={["statement", "statements"]} counted={(r) => !r.gap}
      rowProps={(r) => ({ className: (r.gap ? "nl-gap" : "") + (r.open ? " nl-open" : ""), "data-nl-stmt": r.id, onDoubleClick: open(r) })}
      empty={<>No bank statement yet: Excel or CSV from net banking works best; PDFs are read too. <button type="button" className="btn small primary" data-nl-bank-upload="" onClick={() => doAct("uploadHere")}>Upload statement</button></>} />
    {/* none yet, or one deleted: the classic empty page's More (Bank settings; Restore a deleted statement when there is one) */}
    {(!(b.stmts || []).length || hasTrash(b)) && <EmptyMore />}
  </div>;
}

function ReconTab({ b }) {
  const live = typeof Bridge === "object" && Bridge.on() && Bridge.up(), R = S.recon, st = curStmt();
  if (R && st && R.sid === st.id) return <Recon />;
  return <div className="nl-card" data-nl-recon="">
    <p><b>{st ? "Reconcile " + stmtLabel(st) + " with Tally" : "Open a statement first"}</b></p>
    <p className="note">Every line of the statement against the bank ledger in Tally: what to post, what to delete.</p>
    {st && (live ? <button type="button" className="btn small primary" data-nl-recon-run="" onClick={() => bankAct("reconRun")}>Reconcile with Tally</button>
      : <><p className="note">This needs FinCom Bridge with Tally open on this computer. Or match with a Tally bank book file.</p>
        <button type="button" className="btn small" onClick={() => bankAct("bookPick")}>Match with Tally bank book</button></>)}
    {b.busy && <p className="note">{b.busy}</p>}
  </div>;
}

// Lines to review with no statement open, while there are some (the review: it said "No bank statement yet")
function ChooseStmt({ b }) {
  return <div className="nl-card" data-nl-choose-stmt="">
    <p><b>Choose a statement</b> to see its lines.</p>
    <select className="bk-stmtsel" aria-label="Statement" value="" onChange={(ev) => ev.target.value && openStatement(ev.target.value)}>
      <option value="">Choose…</option>{b.stmts.slice().reverse().map((s) => <option key={s.id} value={s.id}>{stmtLabel(s)}</option>)}</select>
  </div>;
}

export default function NLBank() {
  const b = B(), co = CO();
  if (!b || b.cid !== co.id) { loadBank(co.id); return <NLSkel rows={14} cols={7} what="bank statements" />; }
  if (b.loading) return <NLSkel rows={14} cols={7} what="bank statements" />;
  // the file boxes Upload statement clicks (#bankIn): on the Statements tab too, where the lines' page (which makes them) is
  // not drawn; without them the top bar's Upload statement did nothing (next-fix-upload-say)
  ensureFileInputs();
  // Lines to review first when there is a statement open, Statements otherwise (decision D10)
  // next-fix-nl-suggest (04-Dec-2026, the owner: "why it is showing in rules.. I can not understand"): the tab follows the
  // page's own state. The tab picked was kept for the session (S.nlBankTab) while the lines' tab (b.filter) went back to
  // To review elsewhere (another client or statement loaded, "← Back to the statement", a reload of the statement):
  // "Rules" stayed underlined over the lines. Now a change of b.filter moves the tab with it: to Rules when the rules
  // open, off Rules when they close
  if (b._nlF !== b.filter) {
    b._nlF = b.filter;
    if (b.filter === "rules") { if (curStmt()) S.nlBankTab = "rules"; }
    else if (S.nlBankTab === "rules") S.nlBankTab = curStmt() ? "lines" : "stmts";
  }
  const rulesOn = typeof bankTab === "function" && curStmt() && bankTab() === "rules";
  let tab = S.nlBankTab || (curStmt() ? "lines" : "stmts");
  if (tab === "lines" && rulesOn) tab = "rules";
  // never "Rules" over anything but the rules: with a statement open, the bank page's rules (b.filter "rules"); with none,
  // the rules list by itself (the review: Rules clicked with no statement open showed Statements)
  if (tab === "rules" && curStmt() && !rulesOn) tab = "lines";
  // no statement at all: Statements (its upload) is the one tab with anything to show (third review L11)
  if (tab === "lines" && !curStmt() && !(b.stmts || []).length) tab = "stmts";
  const pick = (k) => () => {
    S.nlBankTab = k;
    if (k === "rules" && curStmt()) return bankTabGo("rules");
    if (k === "lines" && rulesOn) return bankTabGo("review");
    render();
  };
  const tc = curStmt() && typeof tabCounts === "function" ? tabCounts(b.rows) : null;
  const n = { stmts: (b.stmts || []).length, lines: tc ? tc.review : null, rules: rulesCount(b) };
  // (no box of its own: the bank page's layout, parts/bank/spacious.css, lays out the page's own boxes in #app's row)
  return <>
    <nav className="nl-tabs nl-banktabs" aria-label="Bank" data-nl-bank={tab}>
      {TABS.map(([k, w]) => <button key={k} type="button" className="nl-tab" data-nl-banktab={k} aria-current={k === tab ? "page" : undefined} disabled={k === "lines" ? !curStmt() && (b.stmts || []).length === 0 : k === "rules" ? !curStmt() && (b.stmts || []).length === 0 && !n.rules : false} onClick={pick(k)}>
        {w}{n[k] != null && n[k] > 0 && <span className="nl-tab-n">{n[k]}</span>}</button>)}
    </nav>
    {/* Upload statement's progress and answers wherever BankPage (which shows them in its own top) is not drawn */}
    {(tab === "stmts" || tab === "recon" || (!curStmt() && (tab === "rules" || (tab === "lines" && (b.stmts || []).length)))) && <UploadSay b={b} />}
    {tab === "stmts" ? <Statements b={b} co={co} /> : tab === "recon" ? <ReconTab b={b} /> : tab === "rules" && !curStmt() ? <div className="nl-rules-only" data-nl-rules-only=""><RulesPanel /></div>
      : tab === "lines" && !curStmt() && (b.stmts || []).length ? <ChooseStmt b={b} /> : <BankPage />}
    {/* the bank's settings (BankPage draws them on its own tabs) */}
    {tab !== "lines" && tab !== "rules" && b.showSettings && <BankSettings />}
  </>;
}
