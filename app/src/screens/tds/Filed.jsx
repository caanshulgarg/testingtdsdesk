// A TDS return's filing (the owner's list of 10-Oct-2026): "Mark filed" with the date and token number on the File tab
// (T-E1), worked out by TDSFiled (src/js/66). Used by TdsReturn.jsx and tds/Payroll.jsx. The interest and late fee are
// tds/Interest.jsx (the copy that was here, unused, went in the TDS audit of 26-Dec-2026, TDS-11).
import "../../../../src/js/99-screen-parts.js";
import { useState } from "react";
import DateBox from "../../parts/DateBox.jsx";

// a date kept as 2025-07-25 or 20250725, as 25-Jul-2025
const day = (d) => fmtDate(tallyDate(TDS.ymd(d)));

// T-E1: the return marked filed, or the boxes to mark it
export function MarkFiled({ fy, q, form }) {
  const f = TDSFiled.get(fy, q, form), [on, setOn] = useState(""), [token, setToken] = useState("");
  const name = TDS.formShort(form, fy);
  if (f) return <section className="dash-card" style={{ marginTop: 12 }} data-filed={form + "|" + q}>
    <h3>Filed</h3>
    <div className="dash-row"><span>{name}, {q} {fy}: filed on</span><b>{day(f.on)}</b></div>
    {f.token && <div className="dash-row"><span>Token (RRR) number</span><b>{f.token}</b></div>}
    <p className="note">{f.from === "closed" ? "The date typed under Settings › Closed periods for " + q + " " + fy + "." : f.from === "old" ? "The date kept with the books." : "Marked filed" + (f.by ? " by " + f.by : "") + (f.at ? " on " + fmtDateTime(f.at) : "") + "."}
      {" "}The late fee is worked out to this date.</p>
    {f.from === "return" && <button className="linkbtn" onClick={() => TDSFiled.unmark(fy, q, form)}>Take off the filed mark</button>}
    {f.from === "closed" && <p className="note">Mark it here with the token number to keep both.</p>}
    {f.from === "closed" && <Boxes {...{ fy, q, form, on, setOn, token, setToken }} />}
  </section>;
  return <section className="dash-card" style={{ marginTop: 12 }} data-filed={form + "|" + q}>
    <h3>Once it is filed</h3>
    <p className="note">Give the date and the token number from the acknowledgement. The year's grid then shows it filed, and the late fee is worked out to that date, not to today.</p>
    <Boxes {...{ fy, q, form, on, setOn, token, setToken }} />
  </section>;
}

function Boxes({ fy, q, form, on, setOn, token, setToken }) {
  return <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
    <label className="f"><span>Filed on</span><DateBox aria-label="Filed on" value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
    <label className="f"><span>Token (RRR) number</span><input type="text" inputMode="numeric" value={token} placeholder="15 digits" aria-label="Token number" style={{ width: 180 }} onChange={(ev) => setToken(ev.target.value)} /></label>
    <button className="btn small" data-mark-filed="" onClick={async () => { if (await TDSFiled.mark(fy, q, form, on, token)) { setOn(""); setToken(""); } }}>Mark filed</button>
  </div>;
}
