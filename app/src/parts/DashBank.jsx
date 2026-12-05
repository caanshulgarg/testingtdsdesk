// The Overview's Bank card (screens/Dash.jsx, under "More about this client"), in its own file as the TDS card is (the
// app's first file is at its size budget). next-dash-words-tests: the card never says a statement is fine when it is not.
// It said "Every line fits the running balance" from the held lines alone, beside a line a person let through ("Amount
// checked", okRows), a filtered sheet (gapRows), totals that do not agree (summaryOk false) or pages not read (cut). Now
// each is said in a few plain words, as the statement's own banner says them (parts/BankChecks.jsx FixBanner), the held
// lines (the ones that need a person) first; "Every line fits" only when none of them is so.
/* global fmtDate, goClient, bankAmtOkValid */

const lines = (n, one, many) => n + (n === 1 ? " line " + one : " lines " + many);

export function bankWords(st, rows) {
  const live = (rows || []).filter((r) => r.state !== "ignored");
  // (review 6) a line held only to ask its side (sideAsk): said as the Bank banner says it, apart from lines that do not fit
  const ask = live.filter((r) => r.balOk === false && r.sideAsk && r.unsure).length, off = live.filter((r) => r.balOk === false).length - ask;
  const okN = live.filter((r) => r.amtOk && r.balOk !== false && (typeof bankAmtOkValid !== "function" || bankAmtOkValid(r))).length;
  // (review) lines with no balance are never checked (22-bank-guards): "Every line fits" only when some line was checked
  const fit = live.filter((r) => r.balOk === true).length, noBal = live.filter((r) => r.balOk == null && !r.amtOk && !r.gap).length;
  const c = st.cut, hid = typeof bankHidden === "function" && bankHidden(st);
  // (04-Dec-2026) the opening and closing only with lines held; the notes a person closed on the Bank page are not said again
  const w = [
    off ? lines(off, "does", "do") + " not fit the running balance." : "",
    ask ? (ask === 1 ? "1 line" : ask + " lines") + ": the statement does not show whether money was paid out or received." : "",
    c ? (c[0] + 1 === c[1] ? "Page " + c[1] + " was not read." : "Pages " + (c[0] + 1) + " to " + c[1] + " were not read.") : "",
    off && st.summaryOk === false ? "Its opening and closing do not agree with its lines." : "",
    !hid && typeof stmtMissing === "function" && stmtMissing(st) ? "Its " + (stmtMissing(st).kind === "last" ? "last" : "first") + " page may be missing: its printed " + (stmtMissing(st).kind === "last" ? "closing" : "opening") + " balance is not reached by its lines." : "",
    okN && !hid ? okN + (okN === 1 ? " entry was" : " entries were") + " checked by a person." : "",
    st.gapRows && !hid ? "This file holds only some of the bank’s lines." : "",
    fit && noBal ? lines(noBal, "has", "have") + " no balance to check." : "",
  ].filter(Boolean);
  if (!fit && live.length && !off && !ask) w.push("This statement has no running balance, so its lines were not checked.");
  // lines in Tally whose amount the statement gives otherwise (noted or not): said quietly until Tally agrees, never "Every line fits"
  const td = (rows || []).filter((r) => r.tallyDiff).length;
  if (td) w.push(td + (td === 1 ? " line differs" : " lines differ") + " from Tally — correct " + (td === 1 ? "it" : "them") + " in Tally.");
  return w.length ? w.join(" ") : live.length ? "Every line fits the running balance." : "No lines read yet.";
}

export default function DashBank({ bank, stmt, money }) {
  return <section className="dash-card" data-tone="sky"><h3>Bank</h3>
    {stmt ? <><p><b>{typeof stmtBank === "function" && B() && B().cid === S.coId ? stmtBank(stmt) + (stmtLast4(stmt) ? " ··" + stmtLast4(stmt) : "") : stmt.bank || ""}</b> · {fmtDate(stmt.from)} to {fmtDate(stmt.to)}</p>
      <div className="dash-row"><span>Opening</span><b>{money(stmt.opening)}</b></div><div className="dash-row"><span>Closing</span><b>{money(stmt.closing)}</b></div>
      <p className="note">{bankWords(stmt, bank.rows)}</p></>
      : <p className="note">No statement uploaded yet.</p>}
    <button className="btn small" onClick={() => goClient("bank")}>Open bank</button></section>;
}
