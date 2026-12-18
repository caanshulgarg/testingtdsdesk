// Purchase's GST pages (the owner, 18-Dec-2026: "I can not see our purchase register and 2B upfront, and then redo of it
// and final credit to be taken .. we have created an excel for GST reco also .. purchase should have proper tab in which all
// these details should be there"). The books' pages purch-register · purch-2b · purch-reco · purch-itc (the row of
// Purchase's tabs is parts/cards/PurchaseTabs.jsx), each the GST page's own part, nothing worked out anew:
//   Purchase register   the input register (InputRegister.jsx: inregRows, src/js/18) with the ledger and where the entry
//                       came from (FinCom or Tally); Download Excel (the register as shown; the input register's own
//                       workbook; the 2B and ITC workbook) and Upload Excel (the 2B and ITC workbook: ExcelBar)
//   GSTR-2B             each month of the year: fetched through the GST API (GstApiCard, GSTAPI.twoB: the firm's GSP), or
//                       brought in from the portal's JSON, with the documents and tax; the month's 2B as the portal shows
//                       it (TwoBPortal); Download Excel (the 2B as fetched)
//   Reconciliation      2B against the books (GST2B.run, src/js/11; the decisions ITCF, app/src/lib/itcFinal.js): by
//                       supplier, or bill by bill (ItcReco.jsx); Redo reconciliation (the matching again: rules now, the
//                       automatic run M2B, src/js/85, after); Download Excel: the team's GST reco (GST2B.toExcel: B2B,
//                       CDNR, ITC taken but not shown in 2B, in 2B not in books, suppliers), the 2B reconciliation bill by
//                       bill with formulas (reco.js recoExcel, restored from 9b81987ed), the 2B and ITC workbook; Upload
//                       Excel (that workbook)
//   Final ITC           what GSTR-3B table 4 claims (ITCF.table4, the very figures 3B reads): eligible, reversed, net,
//                       ineligible, deferred / carried forward, reclaimed, with the reasons; the Final ITC Excel at the top
//                       (FinalXl.jsx, finalExcel.js); table 4, how 4(A)(5) is made and the adjustments (ItcFinal.jsx)
// The month and GSTIN are the GST page's (S.gstYm, S.gstReg). Lists of thousands of rows are drawn as they are scrolled
// (ListTable's rows grow) or 200 / 500 at a time; nothing here asks the server row by row.
import "../../../../src/js/99-screen-parts.js";
import "../../../../src/js/56-gst-recon-filed.js";
import "../../../../src/js/47-gst-lock-checks.js";
import { useEffect, useState } from "react";
import InputRegister, { srcOf, purchLedgerOf } from "./InputRegister.jsx";
import ItcReco from "./ItcReco.jsx";
import ItcFinal from "./ItcFinal.jsx";
import TwoBPortal from "./TwoBPortal.jsx";
import GstApiCard from "../GstApiCard.jsx";
import ListTable from "../../parts/ListTable.jsx";
import ExcelTools from "../../parts/ExcelTools.jsx";
import { ExcelBar } from "./ItcParts.jsx";
import FinalXl from "./FinalXl.jsx";
import { recoRows, recoExcel } from "./reco.js";
import { purchGo } from "../../parts/cards/PurchaseTabs.jsx";
import "./itc.css";

const money = (v) => "₹" + INR.format(r2(v || 0));
const H = ["igst", "cgst", "sgst", "cess"];
const tot = (o) => r2(H.reduce((a, k) => a + num((o || {})[k]), 0));
const lab = (ym) => GSTR.label(ym);
const fyMonths = (fy) => { const y = +String(fy).slice(0, 4), out = []; for (let m = 4; m <= 15; m++) out.push((m <= 12 ? y : y + 1) + String(m <= 12 ? m : m - 12).padStart(2, "0")); return out; };
const fyOf = (ym) => GSTF.fyOf(ym);
const file = (s) => String(s || "").replace(/[^A-Za-z0-9]+/g, "-");

// the GST parts' own links (Final credit for 3B →, Open in 2B reconciliation, …) stay on Purchase's pages while one is open
const PART_TAB = { inreg: "register", r2b: "reco", itcfinal: "itc" };
if (typeof window !== "undefined" && typeof window.gstPartGo === "function" && !window.gstPartGo.purch) {
  const orig = window.gstPartGo;
  const f = function (id) {
    if (S.tab === "books" && /^purch-/.test(booksTab())) { const t = PART_TAB[id]; if (t) return purchGo(t, id === "r2b" ? "bill" : undefined); S.booksTab = "gst"; }
    return orig.apply(this, arguments);
  };
  f.purch = 1; window.gstPartGo = f;
}

// ---------------------------------------------------------------- the Excels kept here
// the purchase register as shown (period and filter): every column of the page, with the ledger and the source
export async function registerExcel(b) {
  await ensureXlsx();
  const R = inregRows(b), sg = (r) => (r.dir < 0 ? -1 : 1), gstin = (GSTR.gstins(b) || []).find((g) => g.slice(0, 2) === R.reg) || R.reg;
  const rows = [["Booked", "Voucher type", "Voucher no.", "Supplier", "GSTIN", "Bill no.", "Bill date", "Taxable value", "IGST", "CGST", "SGST", "Cess", "Total tax", "Ledger", "ITC ledger", "Source", "Kind", "2B", "2B note"]];
  R.rows.forEach((r) => rows.push([tallyDate(r.date), r.type || "", r.voucher || "", r.party || "", r.gstin || "", r.no || "", r.refDate ? tallyDate(r.refDate) : "", sg(r) * r.taxable, sg(r) * r.igst, sg(r) * r.cgst, sg(r) * r.sgst, sg(r) * r.cess, sg(r) * r.tax,
    purchLedgerOf(b, r.id), r.led || "", srcOf(r), r.kindL || "", r.twoB || "", r.twoBWhy || ""]));
  const n = R.rows.length + 1, sums = [7, 8, 9, 10, 11, 12].map((i) => r2(rows.slice(1).reduce((a, x) => a + num(x[i]), 0)));
  rows.push(["Total", "", "", R.rows.length + " entries", "", "", ""].concat(["H", "I", "J", "K", "L", "M"].map((c, i) => ({ t: "n", v: sums[i], f: "SUM(" + c + "2:" + c + Math.max(2, n) + ")" }))));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Purchase register");
  saveFile(file(CO().name) + "-Purchase-register-" + gstin + "-" + (R.months.length > 1 ? R.months[0] + "-" + R.months[R.months.length - 1] : R.months[0]) + ".xlsx",
    new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}
// the month's 2B as fetched or brought in: a row a document
export async function twoBExcel(reg, M) {
  await ensureXlsx();
  const list = GST2B.all2b(reg).filter((t) => t.ym === M), rows = [["GSTIN", "Supplier", "Document", "Date", "Section", "Invoice value", "Taxable value", "IGST", "CGST", "SGST", "Cess", "ITC available", "IMS", "Supplier filed", "Got by"]];
  list.forEach((t) => (t.rows || []).forEach((p) => { const d = p.dir || 1; rows.push([p.gstin, p.party, p.no, GSTAmend.dmy(p.date), p.sec || "", d * num(p.val), d * num(p.taxable), d * num(p.igst), d * num(p.cgst), d * num(p.sgst), d * num(p.cess), p.itcavl === "N" ? "No" : "Yes", (GST2B.IMS || {})[p.ims] || p.ims || "", p.filedOn || "", t.source === "api" ? "GST API" : "JSON"]); }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "GSTR-2B " + lab(M).replace(/[^A-Za-z0-9 -]/g, ""));
  saveFile(file(CO().name) + "-GSTR-2B-" + reg + "-" + M + ".xlsx", new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}
// the team's GST reco (GST2B.toExcel, src/js/11: AS PER GST-2B · AS PER TALLY · DIFFERENCE) for the month
export const gstRecoExcel = (reg, M) => GST2B.toExcel(GST2B.scope(reg, [M]), lab(M));
// the 2B reconciliation bill by bill with formulas (reco.js, as before 24-Oct-2026)
export const billRecoExcel = (reg, M) => recoExcel(recoRows(GST2B.scope(reg, [M]), [M], GST2B.state(), GST2B.settings().tol), CO().name + " 2B reconciliation " + lab(M));
const done = (p) => Promise.resolve(p).then(() => toast("Downloaded."), (e) => toast("Could not make the Excel: " + ((e && e.message) || e)));

// ---------------------------------------------------------------- the bar: year, month, GSTIN
function Bar({ regs, tools }) {
  const ym = S.gstYm || "", fy = fyOf(ym), have = new Set(GSTR.months()), b2 = new Set(GST2B.all2b(S.gstReg || "").map((t) => t.ym));
  const fys = Array.from(new Set(GSTR.months().concat(Array.from(b2)).map(fyOf).concat([fy]))).filter(Boolean).sort().reverse();
  return <div className="pg-bar" data-purch-bar="">
    <select aria-label="Financial year" data-purch-fy="" value={fy} onChange={(ev) => { const ms = fyMonths(ev.target.value), inB = ms.filter((m) => have.has(m)); gstSetYm(inB.length ? inB[inB.length - 1] : ms[0]); }}>
      {fys.map((f) => <option key={f} value={f}>{f}</option>)}</select>
    <select aria-label="Month" data-purch-month="" value={ym} onChange={(ev) => gstSetYm(ev.target.value)}>
      {fyMonths(fy).map((m) => <option key={m} value={m}>{lab(m) + (have.has(m) ? "" : " (not in the books)")}</option>)}</select>
    {regs.length > 1 && <select aria-label="GSTIN" value={S.gstReg} onChange={(ev) => gstSetReg(ev.target.value)}>{regs.map((g) => <option key={g} value={g.slice(0, 2)}>{g}</option>)}</select>}
    {regs.length === 1 && <span className="note">{regs[0]}</span>}
    <span className="pg-grow" />
    {tools}
  </div>;
}
const NoBooks = () => <p className="note" data-purch-nobooks="">No Tally day book for this client yet: the purchase register, the reconciliation and the final credit are made from it. Bring it in from Tally; GSTR-2B works without it.</p>;

// ---------------------------------------------------------------- GSTR-2B
function TwoBTab({ reg, M }) {
  const gstin = (GSTR.gstins(S.books) || []).find((g) => g.slice(0, 2) === reg) || "", api = typeof GSTAPI === "object" && GSTAPI.on(), live = api && gstin && GSTAPI.live(gstin);
  const by = new Map(GST2B.all2b(reg).map((t) => [t.ym, t])), [busy, setBusy] = useState("");
  const fetch1 = (m) => { setBusy(m); GSTAPI.twoB(reg, m).then((t) => { saveBooks(); toast("2B for " + lab(m) + " fetched: " + t.rows.length + " documents."); }, (e) => toast("2B for " + lab(m) + " not fetched: " + ((e && e.message) || e))).finally(() => { setBusy(""); render(); }); };
  const t = by.get(M);
  return <>
    {api && <GstApiCard />}
    {!api && <p className="note" data-purch-noapi="">Fetching 2B from the portal goes through the firm's GST Suvidha Provider once you are signed in to the firm account and the taxpayer's GST portal username is in <button type="button" className="linkbtn" onClick={() => goGstSettings()}>GST settings</button>. Meanwhile, bring in the portal's 2B JSON.</p>}
    <section className="dash-card" data-purch-2b-months="">
      <div className="pg-head"><h3>GSTR-2B, {fyOf(M)}</h3>
        <button type="button" className="btn small" data-purch-2b-json="" onClick={() => doAct("twoBPick")}>Bring in 2B JSON</button></div>
      <div className="bk-tablewrap"><table className="bk-table gf-off" data-purch-2b-table="">
        <thead><tr><th>Month</th><th>Status</th><th className="n">Documents</th><th className="n">Tax in 2B</th><th></th></tr></thead>
        <tbody>{fyMonths(fyOf(M)).map((m) => { const x = by.get(m), rows = x ? (x.rows || []) : [], tax = rows.reduce((a, p) => a + (p.dir || 1) * (num(p.igst) + num(p.cgst) + num(p.sgst) + num(p.cess)), 0);
          return <tr key={m} data-purch-2b-month={m} data-purch-2b-st={x ? "fetched" : "none"} aria-current={m === M ? "true" : undefined}>
            <td><button type="button" className="linkbtn" onClick={() => gstSetYm(m)}>{m === M ? <b>{lab(m)}</b> : lab(m)}</button></td>
            <td>{x ? <span className="tag ok">{x.source === "api" ? "Fetched from the portal" + (x.fetchedAt ? " · " + fmtDateTime(x.fetchedAt) : "") : "Brought in (JSON)"}</span> : <span className="tag no">Not fetched</span>}</td>
            <td className="n">{x ? rows.length : "—"}</td><td className="n">{x ? money(tax) : "—"}</td>
            <td>{live ? <button type="button" className="linkbtn" data-purch-2b-fetch={m} disabled={!!busy} onClick={() => fetch1(m)}>{busy === m ? "Fetching…" : x ? "Fetch again" : "Fetch 2B"}</button> : null}</td></tr>; })}</tbody></table></div>
    </section>
    {t ? <TwoBPortal reg={reg} months={[M]} label={lab(M)} /> : <p className="note" data-purch-2b-none="">{"No 2B for " + lab(M) + " here yet."}</p>}
  </>;
}

// ---------------------------------------------------------------- Reconciliation
// redo: the matching again (GST2B.run's memo let go: the rules at once; the automatic run, M2B, after: awaited, the flags
// worked out once it has landed). Each person's decision stays with its line (books.itcDec, by the line's key). The status
// and amounts of each decided line are noted when the tab is drawn and after each run, kept with the client's books
// (reco2b.fp: what was noted survives a reload); a decided line whose status or amount moved since, or that is no longer
// there, is listed to check, and so is a line whose decision no longer applies (Take now on a pair whose 2B match is gone:
// FinCom's proposal again; a later month it is not in 2B and the books by: pending)
const fpOf = (r) => r.chip + "|" + tot(r.bTax) + "|" + tot(r.pTax);
const fpStore = () => { const st = GST2B.state(); st.fp = st.fp || {}; return st.fp; };
const mineOf = (rows) => rows.filter((r) => r.s && r.s.src === "you" && (r.s.d || r.s.el));
// the decided lines not noted yet: noted now (kept with the books when any is new)
function noteLines(reg, M) {
  const k = reg + "|" + M, all = fpStore(), o = all[k] = all[k] || {};
  let n = 0; mineOf(ITCF.month(reg, M).rows).forEach((r) => { if (!o[r.key]) { o[r.key] = { f: fpOf(r), p: r.party || "", n: r.no || r.bookNo || "" }; n++; } });
  if (n) saveBooks();
}
// a line whose decision does not apply as made: its 2B match gone (drop), a later month it is not in 2B and the books by
// (hold), or a filed month's decision changed after filing (kept as filed: snapKept, kept)
const toCheck = (r) => !!(r.e && (r.e.drop || r.e.hold || r.e.kept) || r.amb || r.nota);
const checkWhy = (r) => (r.amb ? r.amb.why : r.nota ? r.nota : r.e.kept ? "kept as its filed month had it: a change goes in the next return"
  : r.e.drop ? "its 2B match is gone, so Take now no longer applies: FinCom's proposal is used" : r.e.hold);
const money0 = (o) => money(tot(o));
// a decision kept that no bill reads now
const orphanWhy = (o) => { const p = o.key.split("|"); return "a decision (" + (ITCF.DEC_LABEL[o.d] || ITCF.ELIG_LABEL[o.el] || o.d) + ") kept for bill " + (p[2] || "") + " of " + (p[1] || "") + " matches no bill now (deleted in Tally, or its number or supplier changed): decide that bill again"; };
// a filed month whose figures worked out now differ from the filed ones: the month, the difference by table 4 line, and
// the lines that made it (ITCF.filedChecks); a portal 3B not used, and why; two computers' figures to choose from
const lineW = (k) => k.replace(/^4([A-D])(\d?)$/, (q, a, n) => "4(" + a + ")" + (n ? "(" + n + ")" : ""));
const diffW = (d) => Object.keys(d).map((k) => lineW(k) + " " + money0(d[k])).join(", ");
const filedWhy = (f) => { const L = f.label || lab(f.ym), d = Object.keys(f.diff || {}).length;
  return (f.choose ? (f.earlier ? "figures held when " + L + " was earlier marked filed (" + f.choose.map((c) => { const [d, a] = String(c.mk || "").split("|"), w = [d && d.split("-").reverse().join("-"), a && "ARN " + a].filter(Boolean).join(", "); return w || "held " + String(c.at).slice(0, 10); }).join("; ") + ") — use them, or hold today's figures; neither is used as filed until you choose"
      : "different figures are held for " + L + " as filed (two computers, or held before): neither is used until you choose one")
    : d ? "changed after " + L + " was filed — goes in the next return: " + diffW(f.diff) + " (" + L + " shows " + f.src + ")"
      + (f.lines.length ? "; from " + f.lines.slice(0, 6).map((r) => (r.no || r.bookNo || "") + (r.party ? " of " + r.party : "")).join(", ") + (f.lines.length > 6 ? " and " + (f.lines.length - 6) + " more" : "") : "; from the books (a bill added, removed or changed in Tally)")
    : "") + (f.note ? (d || f.choose ? ". " : "") + f.note : "") + (f.chose ? " (chosen by " + (f.chose.by || "someone") + " on " + String(f.chose.at).slice(0, 10) + ")" : ""); };
// the choices beside it, each asked first and kept in the audit trail (an owner or staff): one set of figures; today's
// figures held as filed; undo the last choice; the 3B fetched from the portal
function FiledActs({ reg, f }) {
  const gstin = (GSTR.gstins(S.books) || []).find((g) => g.slice(0, 2) === reg) || "", live = typeof GSTAPI === "object" && GSTAPI.on() && gstin && GSTAPI.live(gstin), can = ITCF.canChoose(), L = f.label || lab(f.ym);
  const fetch3b = () => GSTAPI.fetch(gstin, "3B", f.ym).then((x) => toast(x && x.none ? "The GSTR-3B for " + L + " is not on the portal yet." : "The filed GSTR-3B for " + L + " fetched."), (e) => toast("Not fetched: " + ((e && e.message) || e))).finally(() => render());
  const ask = (title, ok, body, go) => askConfirm({ title, ok, body: esc(body) }).then((x) => { if (x && x.ok) { const r = go(); if (r && !r.ok) toast(r.why); render(); } });
  return <span className="pg-acts">
    {(f.choose || []).map((c) => <span key={c.key} data-purch-freeze={c.pc}><br />{(c.off ? "Held before (set aside)" : "Computer " + c.pc) + (c.by ? " (" + c.by + ")" : "") + ", " + String(c.at).slice(0, 16).replace("T", " ") + ": " + (Object.keys(c.diff).length ? "differs from today's by " + diffW(c.diff) : "the same as today's")}{" "}
      {can && <button type="button" className="linkbtn" data-purch-freeze-use={c.pc} onClick={() => ask("Use these figures as filed?", "Use them", "Table 4 of " + L + " as held by " + (c.by || "computer " + c.pc) + " on " + String(c.at).slice(0, 10) + " is used as what was filed. The others are set aside, and this can be undone. It is kept in the audit trail.", () => ITCF.Freeze.use(reg, f.ym, c.key))}>Use these as filed</button>}</span>)}
    {can && (f.first || f.choose || f.chose) && <>{" "}<button type="button" className="linkbtn" data-purch-freeze-again="" onClick={() => ask("Hold today's figures as filed?", "Hold today's figures", "Table 4 of " + L + " as worked out today is held as what was filed, in place of the figures FinCom holds now (they are set aside, and this can be undone). Do this only if today's figures are the return as filed. It is kept in the audit trail.", () => ITCF.Freeze.again(reg, f.ym))}>Hold today's figures as filed</button></>}
    {can && f.chose && <>{" "}<button type="button" className="linkbtn" data-purch-freeze-undo="" onClick={() => ask("Undo the last choice?", "Undo", "The figures held for " + L + " before the last choice are used again. It is kept in the audit trail.", () => ITCF.Freeze.undo(reg, f.ym))}>Undo</button></>}
    {/* the fetch: where FinCom says to fetch again, or to confirm figures held (never on the filing day itself) */}
    {(f.fetch || ((f.first || f.choose) && !f.note)) && live && <>{" "}<button type="button" className="linkbtn" data-purch-fetch3b="" onClick={fetch3b}>Fetch the filed 3B from the portal</button></>}
    {can && f.needDate && <>{" "}<label className="linkbtn" data-purch-filedon="">Filed on <input type="date" aria-label="The date the return was filed" max={new Date(Date.now() + 19800000).toISOString().slice(0, 10)}
      onChange={(ev) => { const x = ITCF.setFiledOn(reg, f.ym, ev.target.value); if (!x.ok) toast(x.why); render(); }} /></label></>}
  </span>;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function redo(reg, M) {
  if (S.purchRedoBusy) return;
  const k = reg + "|" + M, all = fpStore(), old = all[k] || {}, dec = (S.books && S.books.itcDec) || {};
  S.purchRedoBusy = true; render();
  try {
    GST2B._memo = null; if (S.books) S.books.reco = null;
    try {
      if (typeof M2B === "object" && M2B.sync) {
        const st = () => M2B.st[M2B.key(reg, M2B.fyNow())] || {};
        for (let i = 0; i < 600 && st().busy; i++) await sleep(100);   // a run already going: its result first
        await M2B.sync(reg, "match again", true);
        for (let i = 0; i < 600 && st().busy; i++) await sleep(100);
      } else if (typeof m2bAgain === "function") await m2bAgain(reg);
    } catch (e) { /* the rules' matching stands */ }
    GST2B._memo = null; if (S.books) S.books.reco = null;
    const rows = ITCF.month(reg, M).rows, have = new Set(rows.flatMap((r) => [r.key].concat(r.alt || []))), mine = mineOf(rows), seen = new Set();
    const flag = (r, why) => { if (seen.has(r.key)) return null; seen.add(r.key); return { key: r.key, party: r.party, no: r.no || r.bookNo, dec: r.s && r.s.d, why }; };
    const flags = ITCF.filedChecks(reg, M).map((f) => ({ key: "filed|" + f.ym, party: "", no: lab(f.ym), dec: "", why: filedWhy(f) }))
      .concat(rows.filter(toCheck).map((r) => flag(r, checkWhy(r) + ", check it")))
      .concat(mine.filter((r) => old[r.key] && old[r.key].f !== fpOf(r)).map((r) => flag(r, "its status or amount changed: check the decision")))
      .concat(Object.keys(old).filter((x) => !have.has(x) && dec[reg + "|" + x]).map((x) => ({ key: x, party: old[x].p, no: old[x].n, dec: dec[reg + "|" + x].d, why: "no longer a line of " + lab(M) + ": its decision is kept, with nothing to apply to" })))
      .filter(Boolean);
    all[k] = {}; mine.forEach((r) => { all[k][r.key] = { f: fpOf(r), p: r.party || "", n: r.no || r.bookNo || "" }; });
    saveBooks();
    const kept = mine.length - flags.filter((f) => have.has(f.key) && mine.some((r) => r.key === f.key)).length;
    S.purchRedo = { reg, M, at: new Date().toISOString(), kept, flags };
    toast("Reconciliation run again" + (mine.length || flags.length ? ": " + kept + " decision" + (kept === 1 ? "" : "s") + " kept" + (flags.length ? ", " + flags.length + " to check" : "") : "") + ".");
  } finally { S.purchRedoBusy = false; render(); }
}
function RedoNote({ reg, M }) {
  const x = S.purchRedo;
  if (!x || x.reg !== reg || x.M !== M) {
    // before any run: the decisions that no longer apply as made, to check
    const c = ITCF.month(reg, M).rows.filter(toCheck), fl = ITCF.filedChecks(reg, M), orph = ITCF.orphans(reg), n = c.length + fl.length + orph.length;
    return n ? <div className="note pg-warn" data-purch-check={n} role="status">{n + " decision" + (n === 1 ? "" : "s") + " to check:"}
      <ul>{fl.map((f) => <li key={"f" + f.ym} data-purch-filed={f.ym}>{filedWhy(f)}<FiledActs reg={reg} f={f} /></li>)}
        {c.slice(0, 20).map((r) => <li key={r.key}>{(r.party || "") + " " + (r.no || r.bookNo || "") + ": " + checkWhy(r)}</li>)}
        {orph.slice(0, 10).map((o) => <li key={o.id} data-purch-orphan="">{orphanWhy(o)}</li>)}</ul></div> : null;
  }
  return <div className={"note" + (x.flags.length ? " pg-warn" : "")} data-purch-redo-note={x.flags.length} role="status">
    {"Run again " + fmtDateTime(x.at) + ": " + x.kept + " decision" + (x.kept === 1 ? "" : "s") + " kept"}{x.flags.length ? ", " + x.flags.length + " to check:" : "."}
    {x.flags.length > 0 && <ul>{x.flags.slice(0, 10).map((f) => <li key={f.key} data-purch-redo-flag={f.key}>{(f.party || "") + " " + (f.no || "") + " (" + (ITCF.DEC_LABEL[f.dec] || "decided") + "): " + f.why}</li>)}</ul>}
  </div>;
}
function suppliersOf(rows) {
  const m = new Map();
  rows.forEach((r) => {
    const k = r.gstin || r.party || "?", s = m.get(k) || m.set(k, { key: k, gstin: r.gstin || "", party: r.party || "", n: 0, matched: 0, diff: 0, "2b": 0, books: 0, ims: 0, cf: 0, bk: 0, tb: 0 }).get(k);
    s.n++; s[r.chip] = (s[r.chip] || 0) + 1; if (!s.party && r.party) s.party = r.party;
    if (r.kind !== "2b") s.bk = r2(s.bk + tot(r.bTax)); if (r.kind !== "books") s.tb = r2(s.tb + tot(r.pTax));
  });
  return Array.from(m.values()).map((s) => Object.assign(s, { gap: r2(s.tb - s.bk) }));
}
function BySupplier({ reg, M }) {
  const mo = ITCF.month(reg, M), list = suppliersOf(mo.rows).sort((a, c) => Math.abs(c.gap) - Math.abs(a.gap));
  const open = (s) => { S.icF = Object.assign({}, S.icF || {}, { party: s.key, chip: "" }); S.purchView = "bill"; render(); };
  const cnt = (s, k) => (s[k] ? <span className={k === "matched" ? "" : "bad"}>{s[k]}</span> : <span className="nr">—</span>);
  const sum = (k) => mo.rows.filter((r) => r.chip === k).length;
  return <section className="dash-card" data-purch-suppliers={list.length}>
    <p className="note" style={{ margin: "0 0 8px" }} data-purch-reco-counts="">{"Matched " + sum("matched") + " · Amount differs " + sum("diff") + " · Only in 2B " + sum("2b") + " · Only in books " + sum("books") + " · Rejected/pending in IMS " + sum("ims") + " · Carried forward " + sum("cf")}</p>
    <ListTable name="purchSup" className="bk-table compact" rows={list} rowKey={(s) => s.key} unit={["supplier", "suppliers"]} empty={"Nothing to reconcile for " + lab(M) + "."}
      cols={[
        { k: "party", role: "party", label: "Supplier · GSTIN", v: (s) => s.party, cell: (s) => <button type="button" className="linkbtn" data-purch-sup={s.key} onClick={() => open(s)}>{s.party || s.gstin}<div className="nr">{s.gstin || "no GSTIN"}</div></button> },
        { k: "bk", role: "amount", label: "Tax in books", cls: "n", v: (s) => s.bk, fmt: money, cell: (s) => money(s.bk) },
        { k: "tb", label: "Tax in 2B", cls: "n", v: (s) => s.tb, sum: true, fmt: money, cell: (s) => money(s.tb) },
        { k: "gap", label: "2B less books", cls: "n", v: (s) => s.gap, sum: true, fmt: money, cell: (s) => <span className={Math.abs(s.gap) >= 1 ? "bad" : ""}>{money(s.gap)}</span> },
        { k: "matched", label: "Matched", cls: "n", v: (s) => s.matched, sum: true, fmt: String, cell: (s) => cnt(s, "matched") },
        { k: "diff", label: "Amount differs", cls: "n", v: (s) => s.diff, sum: true, fmt: String, cell: (s) => cnt(s, "diff") },
        { k: "2b", label: "Only in 2B", cls: "n", v: (s) => s["2b"], sum: true, fmt: String, cell: (s) => cnt(s, "2b") },
        { k: "books", label: "Only in books", cls: "n", v: (s) => s.books, sum: true, fmt: String, cell: (s) => cnt(s, "books") },
        { k: "other", label: "IMS · carried", cls: "n", v: (s) => s.ims + s.cf, sum: true, fmt: String, cell: (s) => (s.ims + s.cf ? s.ims + s.cf : <span className="nr">—</span>) },
      ]} />
  </section>;
}
function RecoTab({ reg, M }) {
  useEffect(() => noteLines(reg, M));
  const view = S.purchView === "bill" ? "bill" : "supplier", has2b = GST2B.all2b(reg).some((t) => t.ym === M);
  const more = [["GST reco: B2B, CDNR, ITC taken but not in 2B, in 2B not in books, suppliers", () => done(gstRecoExcel(reg, M)), { "data-xl-item": "gstReco" }],
    ["2B reconciliation, bill by bill, with formulas", () => done(billRecoExcel(reg, M)), { "data-xl-item": "billReco" }]];
  const party = (S.icF || {}).party;
  return <>
    <div className="pg-tools" data-purch-reco-tools="">
      <nav className="sbar subnav" aria-label="Reconciliation view">
        <button aria-selected={view === "supplier"} data-purch-view="supplier" onClick={() => { S.purchView = "supplier"; render(); }}>By supplier</button>
        <button aria-selected={view === "bill"} data-purch-view="bill" onClick={() => { S.purchView = "bill"; render(); }}>Bill by bill</button></nav>
      {view === "bill" && party && <button type="button" className="linkbtn" data-purch-sup-clear="" onClick={() => { S.icF = Object.assign({}, S.icF, { party: "" }); render(); }}>{"Every supplier (now: " + party + ")"}</button>}
      <span className="pg-grow" />
      <button type="button" className="btn small primary" data-purch-redo="" disabled={!!S.purchRedoBusy} title="Match 2B against the books again (after a change in Tally or a fresh 2B): each decision stays with its line" onClick={() => redo(reg, M)}>{S.purchRedoBusy ? "Running…" : "Redo reconciliation"}</button>
      <ExcelBar reg={reg} M={M} more={more} />
    </div>
    <RedoNote reg={reg} M={M} />
    {!has2b && <p className="note" data-purch-reco-no2b="">{"No 2B for " + lab(M) + " yet: "}<button type="button" className="linkbtn" onClick={() => purchGo("2b")}>fetch it on GSTR-2B</button>{". Until then the bills are taken as booked."}</p>}
    {view === "bill" ? <ItcReco reg={reg} noExcel /> : <BySupplier reg={reg} M={M} />}
  </>;
}

// ---------------------------------------------------------------- Final ITC
// what to claim in GSTR-3B table 4, the figures ITCF.table4 gives (the 3B's own), in plain words with the reasons
export function claimOf(reg, M) {
  const T = ITCF.table4(reg, M), L = Object.fromEntries(T.lines), c = T.t.itcCats || {}, z = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  const plus = (a, b) => { const o = {}; H.forEach((k) => { o[k] = r2(num((a || z)[k]) + num((b || z)[k])); }); return o; };
  const held = plus(c.held, c.excess), rev = plus(L["4B1"], L["4B2"]);
  return { L, rows: [
    ["eligible", "Eligible ITC available (4(A))", L["4A"], "imports 4(A)(1)-(2), reverse charge 4(A)(3), ISD 4(A)(4) and all other ITC 4(A)(5), after 2B and the decisions"],
    ["reversed", "Less: reversed (4(B)(1) + 4(B)(2))", rev, "section 17(5) blocked credit and rules 38, 42, 43 in 4(B)(1); others in 4(B)(2)"],
    ["net", "Net ITC to claim (4(C))", L["4C"], "what GSTR-3B sets off against tax: (A) less (B)"],
    ["ineligible", "Ineligible, not claimed (4(D)(2))", L["4D2"], "section 16(4) time limit and place of supply: 2B says not available"],
    ["deferred", "Deferred / carried forward", held, ((c.held && c.held.n) || 0) + ((c.excess && c.excess.n) || 0) + " lines: not in 2B yet, taken in a later month, following up, or the excess over 2B (section 16(2)(aa))"],
    ["reclaimed", "Reclaimed (4(D)(1))", L["4D1"], "credit reversed earlier under 4(B)(2), taken back"]] };
}
function ItcTab({ b, reg, M }) {
  useEffect(() => noteLines(reg, M));
  const C = claimOf(reg, M);
  return <>
    <div className="pg-tools" data-purch-itc-tools="">
      <h3 style={{ margin: 0 }}>{"Final ITC for GSTR-3B · " + lab(M)}</h3>
      <span className="pg-grow" />
      <FinalXl reg={reg} M={M} />
    </div>
    <RedoNote reg={reg} M={M} />
    {(() => { const q = ITCF.qFiled(reg, M); if (!q) return null; const t = GSTQ.threeBQ(q, reg), ql = ITCF.qW(q);
      // a QRMP quarter filed: the months are FinCom's working; the quarter as filed is its 3B
      return <p className="note" data-purch-qfiled={q}>{ql + " was filed — month figures are FinCom's working; the quarter as filed is: ITC " + money(tot(t.itc)) + ", reversed " + money(r2(tot(t.rev1) + tot(t.rev2))) + ", net ITC " + money(tot(t.netItc)) + " (its GSTR-3B)."}</p>; })()}
    <section className="dash-card" data-purch-claim="" style={{ marginBottom: 12 }}>
      <div className="bk-tablewrap"><table className="bk-table gf-off if-table" data-purch-claim-table="">
        <thead><tr><th>What to claim in GSTR-3B table 4</th><th className="n">IGST</th><th className="n">CGST</th><th className="n">SGST</th><th className="n">Cess</th><th className="n">Total</th><th>Why</th></tr></thead>
        <tbody>{C.rows.map(([k, l, o, why]) => <tr key={k} data-purch-claim-row={k} data-total={tot(o)} className={k === "net" ? "tg-tot" : ""}><td>{k === "net" ? <b>{l}</b> : l}</td>
          {H.map((h) => <td key={h} className="n">{money(num((o || {})[h]))}</td>)}<td className="n"><b>{money(tot(o))}</b></td><td className="nr">{why}</td></tr>)}</tbody></table></div>
      <p className="note" style={{ margin: "6px 0 0" }}>GSTR-3B reads exactly these figures. <button type="button" className="linkbtn" data-purch-open-3b="" onClick={() => { S.booksTab = "gst"; gstOpen(M, "r3b", reg, "summary"); }}>Open GSTR-3B</button></p>
    </section>
    <ItcFinal b={b} noExcel />
  </>;
}

// ---------------------------------------------------------------- the page
export default function PurchaseGst({ b }) {
  // the month and GSTIN chosen while drawing: in the address at once (in place of the address without them)
  useEffect(() => { if (typeof Route === "object" && S.gstYm && S.gstReg && !/\/\d{2}\/\d{6}(\?|$)/.test(location.hash)) { Route.replaceNext = true; Route.sync(); } });
  const tab = booksTab().slice(6), regs = GSTR.gstins(b) || [], months = GSTR.months(), n = (b.vouchers || []).length;
  if (!regs.length) return <div className="tg-empty" data-list-empty="">Add the client’s GSTIN to see its purchase register, 2B and the credit for GSTR-3B.
    <div><button className="btn small primary" onClick={() => goGstSettings()}>GST settings</button></div></div>;
  if (!regs.some((g) => g.slice(0, 2) === S.gstReg)) { const own = String((CO() || {}).gstin || "").slice(0, 2); S.gstReg = (regs.find((g) => g.slice(0, 2) === own) || regs[0]).slice(0, 2); }
  // the month: the GST page's, else the one last worked on, else the return due now; past the books' last month: that month
  if (!S.gstYm) { const k = Smart.recall("gst"), last = months[months.length - 1] || ""; let m = k && /^\d{6}$/.test(k.ym || "") ? k.ym : Smart.gstDue(S.gstReg) || last; if (last && m > last && !GST2B.all2b(S.gstReg).some((t) => t.ym === m)) m = last; S.gstYm = m; }
  const reg = S.gstReg || "", M = S.gstYm || "";
  const reTools = tab === "register" ? <ExcelBar reg={reg} M={M} more={[["Purchase register as shown, with the ledger and source", () => done(registerExcel(b)), { "data-xl-item": "purchReg" }],
    ["Input register with the rate and HSN sheets", () => doAct("inregExcel"), { "data-xl-item": "inregExcel" }]]} />
    : tab === "2b" ? <ExcelTools down={() => done(twoBExcel(reg, M))} downTitle={"GSTR-2B of " + lab(M) + " as fetched, a row a document"} downProps={{ "data-xl-item": "twoB" }} /> : null;
  return <div data-purch-page={tab} data-gst-page="">
    <Bar regs={regs} tools={reTools} />
    {tab === "2b" ? <TwoBTab reg={reg} M={M} /> : !n ? <NoBooks />
      : tab === "register" ? <InputRegister b={b} purch />
      : tab === "reco" ? <RecoTab reg={reg} M={M} />
      : tab === "itc" ? <ItcTab b={b} reg={reg} M={M} /> : <InputRegister b={b} purch />}
  </div>;
}
