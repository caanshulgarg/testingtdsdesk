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
  const off = live.filter((r) => r.balOk === false).length;
  const okN = live.filter((r) => r.amtOk && r.balOk !== false && (typeof bankAmtOkValid !== "function" || bankAmtOkValid(r))).length;
  const c = st.cut;
  const w = [
    off ? lines(off, "does", "do") + " not fit the running balance." : "",
    c ? "Pages " + (c[0] + 1) + " to " + c[1] + " were not read." : "",
    st.summaryOk === false ? "Its opening and closing do not agree with its lines." : "",
    okN ? lines(okN, "was", "were") + " checked by a person." : "",
    st.gapRows ? "This file holds only some of the bank’s lines." : "",
  ].filter(Boolean);
  return w.length ? w.join(" ") : "Every line fits the running balance.";
}

export default function DashBank({ bank, stmt, money }) {
  return <section className="dash-card" data-tone="sky"><h3>Bank</h3>
    {stmt ? <><p><b>{stmt.bank || ""}</b> · {fmtDate(stmt.from)} to {fmtDate(stmt.to)}</p>
      <div className="dash-row"><span>Opening</span><b>{money(stmt.opening)}</b></div><div className="dash-row"><span>Closing</span><b>{money(stmt.closing)}</b></div>
      <p className="note">{bankWords(stmt, bank.rows)}</p></>
      : <p className="note">No statement uploaded yet.</p>}
    <button className="btn small" onClick={() => goClient("bank")}>Open bank</button></section>;
}
