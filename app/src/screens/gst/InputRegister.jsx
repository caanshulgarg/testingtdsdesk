import ListTable from "../../parts/ListTable.jsx";
import ExcelTools from "../../parts/ExcelTools.jsx";
import SrcTag from "../../parts/SrcTag.jsx";
// The input register: every document in Tally that takes input tax for the GSTIN, for the month or the whole year,
// with what 2B says about each, the input-tax ledger it is booked to, eligible or not (section 17(5)), and how it ties
// to GSTR-3B table 4 (the first tab of 2B & ITC, next-itc-simple). Was viewInputRegister (src/js/18). The rows are
// inregRows() (src/js/18); the Excel is inregExcel().
//
// State: S.inregScope ("month" or "year"), S.inregF (a kind or a 2B status), S.inregQ (the find box).
const money = (v) => "₹" + INR.format(r2(v || 0));
const day = (d) => fmtDate(tallyDate(d));
const KINDS = ["Eligible", "Credit reduced", "Reverse charge", "Import of goods", "Import of services", "Not to be taken"];
const STATUSES = ["In 2B", "In 2B, differs", "In 2B? confirm", "Not in 2B", "Rejected in IMS", "Booked and reversed", "2B not brought in", "not expected in 2B"];
const TWICE = "Booked more than once";
const sgn = (r) => r.dir < 0 ? -1 : 1;
const tot = (list) => list.reduce((a, r) => ({ n: a.n + 1, taxable: r2(a.taxable + sgn(r) * r.taxable), igst: r2(a.igst + sgn(r) * r.igst), cgst: r2(a.cgst + sgn(r) * r.cgst), sgst: r2(a.sgst + sgn(r) * r.sgst), cess: r2(a.cess + sgn(r) * r.cess) }),
  { n: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 });
const tax4 = (x) => x.igst + x.cgst + x.sgst + x.cess;
const dirTax = (list) => money(list.reduce((a, p) => a + p.dir * tax4(p), 0));

// what the books say about a bill that is in 2B but not among the bills taking credit (was only2bNote)
export function Only2bNote({ p }) {
  const nb = p.bookedNoCredit, na = p.itcavl === "N";
  if (!nb) return na ? <span className="nr">not in Tally; 2B says not available</span> : <span className="bad">not in Tally</span>;
  return <>
    <span className={na ? "nr" : "bad"}>booked without credit: {nb.type + " " + (nb.no || "") + " of " + GSTAmend.dmy(nb.date) + ", " + (nb.party || "")}</span>
    <div className="nr">{na ? "2B says not available" + (p.rsn === "P" ? " (place of supply in another state)" : p.rsn === "C" ? " (after the section 16(4) time limit)" : "") + "; charging the tax to cost is right"
      : "2B says available: take the credit (time limit 30 November after the year)"}</div>
  </>;
}

// one line of chips instead of a row of tiles, so the bills are on the first screen; a chip filters, again clears
function Chip({ label, x, amt, warn, filt }) {
  if (!x) return null;
  const f = S.inregF || "";
  return <button className={"gf-chip" + (warn ? " warn" : "") + (f === filt ? " on" : "")} onClick={() => setAndShow("inregF", f === filt ? "" : filt)}>{label + " "}<b>{x}</b>{" · " + amt}</button>;
}

// the register against 3B table 4: the same, or the gap explained (held back for 2B, reversals under rules 42 and 43)
function TieOut({ R }) {
  const hr = { held: 0, rel: 0 }, sum4 = (o) => tax4({ igst: num((o || {}).igst), cgst: num((o || {}).cgst), sgst: num((o || {}).sgst), cess: num((o || {}).cess) });
  // a month shown as filed (its figures as filed, not FinCom's working): how far the working is from them (fd), and the
  // QRMP quarters filed whose months are FinCom's working (the quarter as filed differs by qd)
  let fd = 0, qd = 0; const filedM = [], qs = new Set();
  const t3 = R.months.reduce((a, m) => {
    const t = GSTR.threeBm(m, R.reg), p = t.itcNowParts || t, nw = t.itcNow;
    ["igst", "cgst", "sgst", "cess"].forEach((k) => { a[k] = r2(a[k] + num(t.itc[k]) - num(t.reversal[k]) - num((t.reclaim || {})[k])); });
    if (nw && t.itcFiled) { filedM.push(m); const A = (o) => ["impGoods", "impServ", "rcmIn", "isd", "other"].reduce((x, k) => x + sum4(o[k]), 0);
      fd = r2(fd + (A(nw) - A(t)) - (sum4(p.reversal) - sum4(t.reversal)) - (sum4(nw.reclaim) - sum4(t.reclaim))); }
    if (t.itcQ) qs.add(t.itcQ);
    hr.held = r2(hr.held + tax4(p.held)); hr.rel = r2(hr.rel + tax4(p.released)); return a;
  }, { igst: 0, cgst: 0, sgst: 0, cess: 0 });
  qs.forEach((q) => { const f = (GSTQ.threeBQ(q, R.reg) || {}).itcFiled; if (f && f.diff) qd = r2(qd + Object.entries(f.diff).reduce((x, [k, v]) => x + (/^4A/.test(k) ? 1 : /^4B|^4D1/.test(k) ? -1 : 0) * sum4(v), 0)); });
  const reg = tot(R.rows.filter((r) => r.kindL !== "Not to be taken")), gap0 = r2(tax4(reg) - tax4(t3)), gap = r2(gap0 - fd);
  const filedW = (filedM.length && Math.abs(fd) >= 1 ? " " + filedM.map((m) => GSTR.label(m)).join(", ") + (filedM.length === 1 ? " is" : " are") + " shown as filed; FinCom's working differs by " + money(fd) + "." : "")
    + Array.from(qs).map((q) => (Math.abs(qd) >= 1 ? " " + ITCF.qW(q) + " was filed: the quarter as filed differs from FinCom's working by " + money(qd) + "." : "")).join("");
  let tail;
  // a month shown as filed that differs: said so (never put down to reversals); the rest, if any, with what was held for 2B
  if (filedW) tail = " —" + filedW + (Math.abs(gap) >= 1 ? " Besides, " + money(gap) + (hr.held || hr.rel ? ": held back for 2B " + money(hr.held - hr.rel) + "." : ".") : "");
  else if (Math.abs(gap) < 1) tail = " — they agree.";
  else if (Math.abs(gap - r2(hr.held - hr.rel)) < 1) tail = " — held for 2B " + money(hr.held) + (hr.rel ? ", taken from earlier " + money(hr.rel) : "") + "." + filedW;
  else tail = <>{filedW}{" "}<span className="bad">{"Difference " + money(gap) + (hr.held || hr.rel ? ": held back for 2B " + money(hr.held - hr.rel) + ", the rest from reversals under rules 42 and 43." : ", from reversals under rules 42 and 43 taken in 3B.")}</span></>;
  return (
    <p className="note" style={{ margin: "4px 0 8px" }}>
      {"Register " + money(tax4(reg)) + "; 3B table 4 " + money(tax4(t3))}{tail}
      {!R.loaded.size && <>{" "}<span className="bad">No 2B for this registration yet; bring it in under 2B reconciliation.</span></>}
      {" "}<details style={{ display: "inline" }}><summary className="linkbtn" style={{ display: "inline" }}>What is in it</summary>Every document in Tally that takes input tax for this registration: purchase bills, and journals or payments that carry input tax (reverse charge on rent, bank charges, an expense booked in a journal). GSTR-3B table 4 is made from it, and it is what is matched against 2B. Use the funnel on any column heading to filter.</details>
    </p>
  );
}

// the register's columns (spec K6): booked (date), bill no., supplier, value (amount), 2B (status), then the rest
// Purchase › Purchase register (18-Dec-2026): where the entry came from (FinCom posted it: its narration carries FinCom's
// TDSDesk tag; else made in Tally) and the purchase or expense ledger it is booked to
export const srcOf = (r) => (/TDSDesk:/i.test(String(r.narr || "")) ? "FinCom" : "Tally");
const NOT_PURCH = new Set(["gst", "gst_common", "ineligible", "bank", "tax_other", "tds_clearing", "tds_receivable", "tds_payable", "tcs_receivable", "tcs_payable", "roundoff"]);
export function purchLedgerOf(b, id) {
  if (ledMemo.v !== b.vouchers) ledMemo = { v: b.vouchers, m: new Map((b.vouchers || []).map((v) => [v.id, v])) };
  const v = ledMemo.m.get(id); if (!v) return "";
  let best = null; (v.ent || []).forEach((e) => { if (e.l === v.party || NOT_PURCH.has(Books.ledgerOf(e.l).kind)) return; if (!best || Math.abs(num(e.a)) > Math.abs(num(best.a))) best = e; });
  return best ? best.l : "";
}
function inregCols(cess, purch) {
  const sg = (r) => sgn(r);
  return [
    { k: "date", role: "date", label: "Booked · voucher", w: 10, v: (r) => String(r.date || ""), cell: (r) => <>{day(r.date)}<div className="nr" title={r.type + " " + (r.voucher || "")}>{r.voucher || ""}</div><SrcTag r={r} /></> },
    { k: "no", role: "number", label: "Bill no. · date", w: 11, v: (r) => r.no || "", cell: (r) => <>{r.no || ""}{r.refDate && <div className="nr">{day(r.refDate)}</div>}</> },
    { k: "party", role: "party", label: "Supplier · GSTIN", w: 16, v: (r) => r.party || "", cell: (r) => <>{r.party || ""}<div className="nr">{r.gstin || "no GSTIN"}</div></> },
    { k: "val", role: "amount", label: "Value", cls: "n", w: 9, v: (r) => sg(r) * num(r.taxable), fmt: money, cell: (r) => <>{money(sg(r) * r.taxable)}{r.valueGuessed && <div className="nr">from the tax</div>}</> },
    { k: "twoB", role: "status", label: "2B", w: 11, v: (r) => (r.dupe ? "Booked " + r.dupe.n + " times" : r.twoB || ""), cell: (r) => {
      const fine = (r.twoB === "In 2B" || r.twoB === "not expected in 2B" || r.twoB === "Booked and reversed") && !r.dupe;
      const cls = fine ? "" : r.twoB === "2B not brought in" && !r.dupe ? "nr" : "bad";
      return <><span className={cls}>{r.dupe ? "Booked " + r.dupe.n + " times" : r.twoB}</span>{r.twoBWhy && <div className="nr" title={r.twoBWhy}>{r.twoBWhy}</div>}</>; } },
    { k: "hsn", label: "HSN · rate", w: 10, td: () => ({ className: "hr" }), cell: (r) => { const rates = Array.from(new Set((r.parts || []).map((x) => x.rate))).join(", "); return [r.hsn, rates ? rates + "%" : ""].filter(Boolean).join(" · "); } },
    { k: "igst", label: "IGST", cls: "n", w: 8, v: (r) => sg(r) * num(r.igst), sum: true, fmt: money, cell: (r) => money(sg(r) * r.igst) },
    { k: "cgst", label: "CGST", cls: "n", w: 7, v: (r) => sg(r) * num(r.cgst), sum: true, fmt: money, cell: (r) => money(sg(r) * r.cgst) },
    { k: "sgst", label: "SGST", cls: "n", w: 7, v: (r) => sg(r) * num(r.sgst), sum: true, fmt: money, cell: (r) => money(sg(r) * r.sgst) },
    cess && { k: "cess", label: "Cess", cls: "n", w: 5, v: (r) => sg(r) * num(r.cess), sum: true, fmt: money, cell: (r) => money(sg(r) * r.cess) },
    purch && { k: "pled", label: "Ledger", w: 12, v: (r) => r.pled || "", cell: (r) => <span title={r.pled}>{r.pled}</span> },
    purch && { k: "src", label: "Source", w: 7, v: (r) => srcOf(r), cell: (r) => <span className={"tag " + (srcOf(r) === "FinCom" ? "info" : "no")} data-ir-src={srcOf(r)}>{srcOf(r)}</span> },
    { k: "led", label: "ITC ledger", w: 10, v: (r) => r.led || "", cell: (r) => <span className="nr" title={r.led}>{r.led}</span> },
    { k: "kind", label: "Eligible", w: 10, v: (r) => r.kindL || "", cell: (r) => { const x = r.reg != null ? ITCF.lineOfDoc(r.reg, r.id) : null;
      // next-itc-excel-edit: the same Eligible? as on the 2B reconciliation's line (and the Excel), on the bill the line is decided on
      if (x && x.docs[0].id === r.id) { const el = (x.e && x.e.el) || x.defE || "eligible";
        return <><select aria-label="Eligible?" data-ir-elig={r.id} value={el} onChange={(ev) => { ITCF.setElig(r.reg, x, ev.target.value); render(); }}>
          {ITCF.ELIG.map(([k, l]) => <option key={k} value={k}>{l + (k === x.defE ? " (books)" : "")}</option>)}</select><div className="nr" data-ir-kind={r.id} title={r.kindL + (r.elSet ? ", set in FinCom" : "") + (r.blocked ? " · marked 17(5) in Tally" : "")}>{r.kindL + (r.elSet ? ", set in FinCom" : "")}{r.blocked ? " · 17(5) in Tally" : ""}</div></>; }
      return <>{r.kindL + (r.elSet ? ", set in FinCom" : "")}{r.blocked && <div className="nr">section 17(5) in Tally</div>}</>; } },
  ];
}

// next-itc-simple: the input-tax ledgers each entry takes its credit in, from the voucher's lines
let ledMemo = { v: null, m: null };
function ledgersOf(b, id) {
  if (ledMemo.v !== b.vouchers) ledMemo = { v: b.vouchers, m: new Map((b.vouchers || []).map((v) => [v.id, v])) };
  const v = ledMemo.m.get(id);
  if (!v) return "";
  return Array.from(new Set((v.ent || []).filter((e) => { const m = Books.ledgerOf(e.l); return ((m.kind === "gst" || m.kind === "gst_common") && m.side === "input") || m.kind === "ineligible"; }).map((e) => e.l))).join(", ");
}

export default function InputRegister({ b, purch }) {
  const R = inregRows(b), f = S.inregF || "", q = String(S.inregQ || "").toLowerCase();
  R.rows.forEach((r) => { if (r.led == null) r.led = ledgersOf(b, r.id); if (purch && r.pled == null) r.pled = purchLedgerOf(b, r.id); r.reg = R.reg; });
  let list = R.rows.filter((r) => !f || r.kindL === f || r.twoB === f || (f === TWICE && r.dupe));
  if (q) list = list.filter((r) => [r.party, r.gstin, r.no, r.voucher, r.hsn, r.type].join(" ").toLowerCase().includes(q));
  const all = tot(R.rows), shown = tot(list);
  const dupes = R.rows.filter((r) => r.dupe), notTaken = R.only2b.filter((p) => p.itcavl !== "N" && p.bookedNoCredit);
  // narrow enough for the amounts to be on screen: voucher number only (type on hover), HSN and rate together, cess only when there is any
  const cess = list.some((r) => Math.abs(r.cess) >= 0.01);
  const kindOf = (k) => tot(R.rows.filter((r) => r.kindL === k)), statusOf = (k) => tot(R.rows.filter((r) => r.twoB === k));
  return (
    <section className="dash-card">
      <div className="gf-ctl">
        <h3>{purch ? "Purchase register" : "Input register"}, {R.months.length > 1 ? "the year " + GSTR.label(R.months[0]) + " to " + GSTR.label(R.months[R.months.length - 1]) : GSTR.label(R.months[0] || "")}</h3>
        <select aria-label="Period" value={S.inregScope || "month"} onChange={(ev) => setAndShow("inregScope", ev.target.value)}><option value="month">This month</option><option value="year">The whole year</option></select>
        <select aria-label="Show" value={f} onChange={(ev) => setAndShow("inregF", ev.target.value)}>
          <option value="">Every document</option>
          <optgroup label="Kind">{KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</optgroup>
          <optgroup label="2B">{STATUSES.map((k) => <option key={k} value={k}>{k}</option>)}</optgroup>
          <option value={TWICE}>{TWICE}</option>
        </select>
        <input type="search" aria-label="Find in the register" data-fk="inregq" placeholder="Supplier, GSTIN, bill no." value={S.inregQ || ""} style={{ minWidth: 200 }} onChange={(ev) => setAndShow("inregQ", ev.target.value, true)} />
        {/* next-excel-buttons: Download Excel at the right end of the register's filter row (it was a primary "Excel") */}
        {!purch && <ExcelTools down={() => doAct("inregExcel")} downTitle="The input register as shown (period and filter), as an Excel" downProps={{ "data-xl-item": "inregExcel" }} />}
      </div>
      <div className="gf-chips">
        {KINDS.map((k) => { const x = kindOf(k); return <Chip key={k} label={k} x={x.n} amt={money(tax4(x))} filt={k} />; })}
        {R.loaded.size > 0 && <>
          {STATUSES.slice(0, 5).map((k) => { const x = statusOf(k); return <Chip key={k} label={k} x={x.n} amt={money(tax4(x))} warn={k !== "In 2B" && k !== "Booked and reversed"} filt={k} />; })}
          {R.only2b.length > 0 && <a className="gf-chip warn" href="#inreg2b">{"In 2B, not in the books "}<b>{R.only2b.length}</b>{" · " + dirTax(R.only2b)}</a>}
        </>}
        <Chip label={TWICE} x={dupes.length} amt={money(dupes.reduce((a, r) => a + r.tax, 0) / 2)} warn filt={TWICE} />
        {notTaken.length > 0 && <a className="gf-chip warn" href="#inreg2b">{"Credit in 2B not taken "}<b>{notTaken.length}</b>{" · " + dirTax(notTaken)}</a>}
      </div>
      <TieOut R={R} />
      {/* the one list table (spec K6): drawn as it is scrolled (ListTable's rows grow; 5,000 rows drawn at once took 1 s) */}
      <ListTable name="inreg" className="bk-table compact fixed" rows={list} rowKey={(r, i) => r.ym + ":" + r.id + ":" + i} unit={["document", "documents"]} of={all.n}
        cols={inregCols(cess, purch)}
        empty="No document here. Choose Every document above, or another month." />
      {R.only2b.length > 0 && (!f || f === "Not in 2B") && <>
        <h3 id="inreg2b" style={{ marginTop: 14 }}>In 2B, not in the books</h3>
        <ListTable name="inreg2b" rows={R.only2b.slice().sort((a, c) => (c.igst + c.cgst + c.sgst) - (a.igst + a.cgst + a.sgst))} rowKey={(p, i) => i} unit={["document", "documents"]} limit={gfN(300)}
          cols={[
            { k: "date", role: "date", label: "Date", v: (p) => String(p.date || ""), cell: (p) => (p.date ? day(p.date) : "") },
            { k: "no", role: "number", label: "Bill no.", v: (p) => p.no || "", cell: (p) => p.no },
            { k: "party", role: "party", label: "Supplier", v: (p) => p.party || "", cell: (p) => p.party },
            { k: "tax", role: "amount", label: "Tax", cls: "n", v: (p) => p.dir * tax4(p), fmt: money, cell: (p) => money(p.dir * tax4(p)) },
            { k: "st", role: "status", label: "In Tally", v: (p) => (p.bookedNoCredit ? "booked without credit" : "not found"), cell: (p) => <Only2bNote p={p} /> },
            { k: "ym", label: "2B month", v: (p) => p.ym || "", cell: (p) => GSTR.label(p.ym) },
            { k: "gstin", label: "GSTIN", v: (p) => p.gstin || "", cell: (p) => p.gstin },
            { k: "val", label: "Value", cls: "n", v: (p) => p.dir * num(p.taxable), sum: true, fmt: money, cell: (p) => money(p.dir * p.taxable) },
          ]} />
      </>}
    </section>
  );
}
