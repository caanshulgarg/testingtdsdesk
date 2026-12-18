// Purchase › Final ITC: Download Excel and Upload Excel at the top of the tab (the owner, 18-Dec-2026: "I need that Excel
// with download and upload button for GST credit to be taken in 3B"). The workbook and the reading are finalExcel.js;
// here the buttons and the preview of what an Excel brought back changes (rows, refusals, amounts changed in the file
// and not used, table 4 now and after), then Apply.
import { useRef, useState } from "react";
import ExcelTools from "../../parts/ExcelTools.jsx";
import { Pop } from "./ItcParts.jsx";

const money = (v) => "₹" + INR.format(r2(v || 0));
const H = ["igst", "cgst", "sgst", "cess"];
const tot = (o) => r2(H.reduce((a, k) => a + num((o || {})[k]), 0));
const mod = () => import("./finalExcel.js");

export default function FinalXl({ reg, M, more }) {
  const file = useRef(null), [p, setP] = useState(null), [busy, setBusy] = useState(""), [lib, setLib] = useState(null);
  const down = () => { setBusy("down"); mod().then((m) => m.download(reg, M)).then(() => toast("Downloaded."), (e) => toast("Could not make the Excel: " + ((e && e.message) || e))).finally(() => setBusy("")); };
  const up = (f) => {
    if (!f) return; setBusy("up");
    mod().then((m) => m.read(f).then((x) => {
      if ((x.meta.reg && x.meta.reg !== reg) || (x.meta.month && x.meta.month !== M)) { toast("This Excel is for " + (x.meta.gstin || x.meta.reg) + ", " + GSTR.label(x.meta.month || "") + ": open that month and GSTIN first."); return; }
      if (x.meta.cid && S.coId && x.meta.cid !== S.coId) { toast("This Excel is another client's: open that client first."); return; }
      setLib(m); setP(m.plan(reg, M, x));
    })).catch((e) => toast("Could not read the Excel: " + ((e && e.message) || e))).finally(() => setBusy(""));
  };
  const apply = () => { const n = lib.apply(reg, M, p); setP(null); toast(n ? "Applied from the Excel: GSTR-3B table 4 now reads these decisions." : "Nothing to change."); render(); };
  const L = lib ? lib.T4_LABEL : {};
  return <>
    <ExcelTools busy={busy} down={more ? [["Final ITC: decide each line, bring it back", down, { "data-fx-item": "final" }]].concat(more) : down} up={() => file.current && file.current.click()}
      downTitle={"Final ITC of " + GSTR.label(M) + ": one row a bill or 2B line, a Decision to fill, and table 4"} downProps={{ "data-fx": "down" }} upProps={{ "data-fx": "up" }} />
    <input ref={file} type="file" hidden accept=".xlsx" aria-label="Upload the Final ITC Excel" data-fx-upload="" onChange={(ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ""; up(f); }} />
    <Pop open={!!p} onClose={() => setP(null)} id="fx-import" title={"Final ITC Excel brought back · " + GSTR.label(M)} description={p ? p.rows + " row" + (p.rows === 1 ? "" : "s") + " read · " + p.n + " change" + (p.n === 1 ? "" : "s") + " to apply" : ""}>
      {p && <div data-fx-preview="" data-fx-rows={p.rows} data-fx-n={p.n}>
        {p.refused.length > 0 && <div className="bad" data-fx-refused={p.refused.length}>{p.refused.length} refused:<ul>{p.refused.slice(0, 10).map((x, i) => <li key={i}>{x.why}</li>)}</ul>{p.refused.length > 10 && <p>and {p.refused.length - 10} more.</p>}</div>}
        {p.unknown.length > 0 && <p className="bad" data-fx-unknown={p.unknown.length}>{p.unknown.length} row{p.unknown.length === 1 ? "" : "s"} not found in {GSTR.label(M)}: {p.unknown.slice(0, 5).map((y) => (y.gstin || "") + " " + (y.no || "") + " (row " + y.row + ")").join(", ")}{p.unknown.length > 5 ? "…" : ""}.</p>}
        {p.amtFlags.length > 0 && <div className="note" data-fx-amt={p.amtFlags.length}><b>{p.amtFlags.length} row{p.amtFlags.length === 1 ? " has" : "s have"} amounts changed in the file: not used</b> (the amounts are the books' and 2B's):
          <ul>{p.amtFlags.slice(0, 8).map((x, i) => <li key={i}>{(x.r.party || "") + " " + (x.r.no || x.r.bookNo || "")}: {x.fields.join(", ")}</li>)}</ul></div>}
        <h4 data-fx-changes={p.pv.changes.length} data-fx-eligs={p.pv.eligs.length} data-fx-notes={p.pv.notes.length}>{p.pv.changes.length} decision{p.pv.changes.length === 1 ? "" : "s"}, {p.pv.eligs.length} eligibilit{p.pv.eligs.length === 1 ? "y" : "ies"} and {p.pv.notes.length} remark{p.pv.notes.length === 1 ? "" : "s"} changed</h4>
        {p.missing.length > 0 && <p className="note" data-fx-missing={p.missing.length}>{p.missing.length} line{p.missing.length === 1 ? " is" : "s are"} here but not in the Excel: left as they are.</p>}
        <div className="itc-pop-table"><table className="bk-table gf-off" data-fx-t4="">
          <thead><tr><th>Table 4</th><th className="n">Now</th><th className="n">After</th><th className="n">Change</th></tr></thead>
          <tbody>{Object.keys(p.before).map((k) => { const a = tot(p.before[k]), b = tot(p.after[k]), d = r2(b - a);
            return <tr key={k} data-fx-line={k} data-fx-before={a} data-fx-after={b}><td>{L[k] || k}</td><td className="n">{money(a)}</td><td className="n"><b>{money(b)}</b></td><td className={"n" + (Math.abs(d) >= 0.01 ? " bad" : "")}>{Math.abs(d) >= 0.01 ? money(d) : "—"}</td></tr>; })}</tbody></table></div>
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn small primary" data-fx-apply="" disabled={!p.n} onClick={apply}>Apply</button>
          <button type="button" className="btn small" onClick={() => setP(null)}>Cancel</button></div>
      </div>}
    </Pop>
  </>;
}
