// A purchase bill: what was read from it, GST, the TDS decision and the draft entry for Tally. Editable while it is a
// draft. Was viewDetail() and its helpers (field, docWarnHtml, itemsHtml, partyHistHtml, ytdSourceHtml,
// rereadButtons, viewGst) in src/js/19, 01 and 27. Every change goes through billSet…/billGst/… in src/js/27.
import Msg from "../parts/Msg.jsx";
import { useEffect } from "react";
import ReadBadge from "../parts/ReadBadge.jsx";
import BillDoc from "../parts/BillDoc.jsx";
import DateBox from "../parts/DateBox.jsx";
import More from "../parts/More.jsx";
import { AutoChip, AutoWhy, AutoUndo } from "../parts/AutoPost.jsx";
import { Info } from "../parts/Answer.jsx";
import AutoMastersWords from "../parts/AutoMastersWords.jsx";
// the bill desk's suppliers: waiting bills' new suppliers, the year read from Tally (src/js/99, kept out of legacy.js)
import "../../../src/js/99-bill-suppliers.js";
// next-shrink-legacy: the methods this file calls that only screens use come with src/js/99-screen-parts.js, out of legacy.js
import "../../../src/js/99-screen-parts.js";

// ui-tidy (13-Oct-2026): how the bill was read, in one short line ("Read free from the PDF text · all checks passed ✓")
const readWords = (m) => m === "free (PDF text)" ? "Read free from the PDF text" : m === "free OCR" ? "Read free by OCR" : m === "Google OCR" ? "Read by Google OCR" : m === "pasted" ? "Pasted in" : "Read by " + m;

const money_ = (n) => money(n);
const isFree = (m) => /^(free (OCR|\(PDF)|Google OCR$)/.test(m);
const costNote = (m) => /^free (OCR|\(PDF)/.test(m) ? ": no cost" : m === "Google OCR" ? ": Google OCR, no Claude cost" : /text only/.test(m) ? ": low Claude cost" : /^Claude/.test(m) ? ": normal Claude cost" : "";

// round 14c (C4): the reader found no date on the page (its trace or freeWhy says "date not found") and none is typed
const dateNotFound = (e) => !e.x.invoiceDate && e.status === "draft" && (/date not found/i.test(e.freeWhy || "") || (e.readTrace || []).some((t) => t && /date not found/i.test(t.note || "")));
function Field({ e, label, k, ro, type = "text", wide, value, miss }) {
  const unsure = !ro && e.uncertain && e.uncertain.indexOf(k) >= 0;
  const v = value !== undefined ? value : e.x[k];
  const noDate = k === "invoiceDate" && !ro && dateNotFound(e);
  return (
    <label className={"f" + (wide ? " wide" : "") + (unsure ? " unsure" : "")}>
      <span>{label}</span>
      {/* arc-ui (10-Oct-2026): a date is FinCom's date box, 01-Oct-2026 (the browser's own box showed the computer's
          format); it tells the bill a date once it is whole, as the browser's did */}
      {type === "date"
        ? <DateBox value={v == null ? "" : v} readOnly={ro} data-fk={"x:" + k} data-focus-field={k} aria-label={label} inputClassName={miss === k ? "bk-missing" : undefined}
            onChange={(ev) => billSetX(e, k, ev.target.value)} />
        : <input type={type} value={v == null ? "" : v} readOnly={ro} data-fk={"x:" + k} data-focus-field={k} className={miss === k ? "bk-missing" : undefined}
            {...(type === "number" ? { step: "0.01", inputMode: "decimal" } : {})}
            onChange={(ev) => billSetX(e, k, ev.target.value)} />}
      {noDate && <span className="bk-warn" data-date-not-found="">Date not found on this page; please type it.</span>}
    </label>
  );
}

function Items({ e }) {
  const s = itemSummary(e.x);
  if (!s) return null;
  if (s.unreliable) return <p className="note" style={{ margin: "6px 0" }}>The line items on this bill could not be read reliably, so only the totals are used.</p>;
  return (
    <details className="itembox" open={s.multi}>
      <summary>What was billed · {s.items.length} line{s.items.length === 1 ? "" : "s"}{s.multi && <> <span className="tag">two GST rates</span></>}</summary>
      <div className="tblwrap"><table className="data" data-statement="">
        <thead><tr><th>Description</th><th>HSN/SAC</th><th className="n">Quantity</th><th className="n">Rate</th><th className="n">Value</th><th className="n">GST</th></tr></thead>
        <tbody>{s.items.map((i, k) => (
          <tr key={k}><td>{i.desc}</td><td>{i.hsn || "—"}</td><td className="n">{i.qty ? i.qty + (i.unit ? " " + i.unit : "") : "—"}</td>
            <td className="n">{i.rate ? money(i.rate) : "—"}</td><td className="n">{money(num(i.taxable))}</td><td className="n">{i.gstRate == null ? "—" : i.gstRate + "%"}</td></tr>
        ))}</tbody>
      </table></div>
      {(s.rates.length > 1 || s.multi) && <>
        <h4 style={{ margin: "10px 0 4px", fontSize: 14 }}>By GST rate</h4>
        <div className="tblwrap"><table className="data" data-statement="">
          <thead><tr><th>Rate</th><th>HSN/SAC</th><th className="n">Taxable</th><th className="n">GST</th></tr></thead>
          <tbody>{s.rates.map((r, k) => (
            <tr key={k}><td>{r.rate == null ? "rate not shown" : r.rate + "%"}</td><td>{r.hsn.size ? Array.from(r.hsn).join(", ") : "—"}</td>
              <td className="n">{money(r.taxable)}</td><td className="n">{r.rate ? money(r2((r.taxable * r.rate) / 100)) : "—"}</td></tr>
          ))}</tbody>
        </table></div>
      </>}
    </details>
  );
}

// why this bill may not belong here: not a tax invoice, or billed to someone else
// (a bill to the client's other registration, its Other GSTINs, is the client's: ownGstins, src/js/01); a difference over
// ₹1 between the bill's lines and its total goes to round off only once a person says the total is right
function DocWarnings({ e, c }) {
  const co = CO(), x = e.x, bill = String(x.buyerGstin || "").toUpperCase(), ship = String(x.shipGstin || "").toUpperCase();
  // (billDocWarns, src/js/03: the same two keep a bill on Purchase past 24 hours, billNeedsAction)
  const { notBill, elsewhere } = billDocWarns(e, co), deliveredHere = ship && ship === co.gstin;
  const ro = e.status === "draft" && c && Math.abs(c.ro) > 1 && e.roOk !== c.ro;
  // a bill to the client's other registration: its credit is that GSTIN's (s.16, s.25(4) CGST Act), a person says the GST ledgers are its
  const reg = e.status === "draft" && c && c.itc && c.itc.reg && c.itc.reg !== String(co.gstin || "").toUpperCase() && e.regOk !== c.itc.reg && (c.missing || []).some((m) => /GST ledgers/.test(m)) ? c.itc.reg : "";
  return <>
    {notBill && <div className="bigwarn"><b>This is {DOC_KIND_TEXT[e.docKind] || "not a tax invoice"}, not a purchase bill.</b>
      <div>Nothing should be booked from it. Wait for the supplier's tax invoice and book that one instead.</div>
      <div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => doAct("docIsBill")}>It is a tax invoice — carry on</button></div></div>}
    {elsewhere && <div className="bigwarn"><b>This bill is not made out to {co.name}.</b>
      <div>It is billed to <b>{bill}</b>{deliveredHere ? <>, and only <b>delivered</b> to this client. The purchase belongs to the party it is billed to.</> : ", while this client’s GSTIN is " + co.gstin + "."} Check whether it was filed under the wrong client.</div>
      <div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => doAct("buyerOk")}>It does belong here — carry on</button></div></div>}
    {reg && <div className="bigwarn"><b>Billed to this client’s other registration {reg}.</b>
      <div>The input credit is that GSTIN’s, not {co.gstin}’s. Post it only to GST ledgers kept for {reg}; if this Tally company holds only {co.gstin}, the credit lands in the wrong GSTR-3B.</div>
      <div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => billSetChoice(e, "regOk", reg)}>The GST ledgers are {reg}’s — carry on</button></div></div>}
    {ro && <div className="bigwarn"><b>The lines do not add up to the total.</b>
      <div>Taxable value plus GST is {money(r2(c.base + c.gstTotal))}; the total is {money(c.total)}. {money(Math.abs(c.ro))} would go to round off. Correct the figures, or confirm the total is right.</div>
      <div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => doAct("roOk")}>The total is right — post {money(Math.abs(c.ro))} to round off</button></div></div>}
  </>;
}

function ReadBits({ e, ro }) {
  return <>
    <div className="row" style={{ marginTop: 8 }}>
      {!ro && S.files[e.id] && S.engine && <button className="btn small" onClick={() => doAct("reread")}>Read again carefully</button>}
      {e.readMode && <span className="note">Read by {e.readMode}</span>}
    </div>
    {e.hold && !ro && ["draft", "duplicate"].includes(e.status) && <p style={{ margin: "6px 0 0" }}><select aria-label="Edit type" data-edit-type={e.id} value="" onChange={(ev) => billSetKind(e.id, ev.target.value)}><option value="">Edit type…</option><option value="bill">Bill</option><option value="credit">Debit Note (a return)</option></select></p>}
    {/* next-fix-sheet-autono: a bill number FinCom made (its sheet has none), said while it is still FinCom's */}
    {e.sheet && e.sheet.madeNo && GSTR.madeNo(e.x.invoiceNo) && <p className="note" data-bill-made-no={e.id} style={{ margin: "6px 0 0" }}>{"Bill no. " + e.x.invoiceNo + " was made by FinCom: the sheet has no bill number. Put in the supplier's own bill number if you have it, so GSTR-2B matches it."}</p>}
    {e.readNote && <p className="note" style={{ margin: "6px 0 0" }}>{/^New supplier/.test(e.readNote) && supplierInTally(e.x) ? "In Tally as " + supplierInTally(e.x) + ", not yet in FinCom’s list: confirm the payment type before approving." : e.readNote}</p>}
    {e.readTrace && e.readTrace.length > 0 && <details className="trace" open={e.status === "draft"}>
      <summary>How this bill was read</summary>
      <ol>{e.readTrace.map((t, i) => <li key={i} className={t.ok ? "tok" : "tno"}><b>{(t.ok ? "✓ " : "✗ ") + t.step}</b>{t.note ? ": " + t.note : ""}</li>)}</ol>
    </details>}
    {e.freeWhy && !ro && !(e.readTrace && e.readTrace.length) && <p className="note" style={{ margin: "6px 0 0" }}>Free reading was not enough: {e.freeWhy}.</p>}
  </>;
}

function Gst({ e, c, ro, snap }) {
  if (ro) {
    const s = snap || {};
    if (!s.rcm && !s.blocked && !s.noItc) return null;
    return <section><h3>GST</h3><p className="note" style={{ margin: 0 }}>
      {s.rcm ? "Reverse charge: " + catLabel(RCM_CATS, s.rcm.cat) + " @ " + s.rcm.rate + "%, tax " + money_(s.rcm.tax) + ". " : ""}
      {s.blocked ? "GST credit blocked: " + catLabel(BLOCK_CATS, s.blocked) + "." : ""}
      {s.noItc ? (s.noItc === "unregistered" ? "No input credit: the client has no GSTIN." : "No input credit: billed to another GSTIN.") : ""}</p></section>;
  }
  const gd = c.gd, r = c.rcmTax, itc = c.itc || { ok: true, pos: {} }, pos = itc.pos || {};
  const blocked175 = !!gd.block;
  const bcat = blocked175 ? gd.block.cat : (e.itcBlock && e.itcBlock.cat) || (gd.blockSuggest && gd.blockSuggest.cat) || BLOCK_CATS[0].id;
  const stateName = (k) => k + (typeof GST_STATES === "object" && GST_STATES[k] ? " " + GST_STATES[k] : "");
  return (
    <section><h3>GST</h3>
      <p className={itc.ok ? "note" : "bk-warn"} style={{ margin: "0 0 8px" }}>
        {itc.ok ? "Input credit: allowed unless blocked below. " : itc.why === "unregistered" ? "No input credit: this client has no GSTIN, so the GST is added to the expense. " : "No input credit: the bill is billed to GSTIN " + e.x.buyerGstin + ", not this client's. The GST is added to the expense. "}
        {pos.sup && pos.home ? "Place of supply: supplier in " + stateName(pos.sup) + ", client in " + stateName(pos.home) + ", so " + (pos.expect === "igst" ? "IGST" : "CGST + SGST") + " is expected" + (pos.charged && pos.charged !== pos.expect ? "; the bill charges " + (pos.charged === "igst" ? "IGST" : "CGST + SGST") + ". Check it." : ".") : ""}</p>
      <div className="gstgrid">
      <div className="gstbox">
        <label className="chk"><input type="checkbox" checked={!!r} onChange={(ev) => billGst(e, "rcm", ev.target.checked)} /> <b>Reverse charge applies</b></label>
        {gd.rcmSuggest && <div className="suggest">Suggested: {catLabel(RCM_CATS, gd.rcmSuggest.cat)} <span className="note">({gd.rcmSuggest.why})</span>
          <div className="row" style={{ marginTop: 6 }}><button className="btn small" onClick={() => doAct("rcmApply")}>Apply reverse charge</button><button className="btn small" onClick={() => doAct("rcmDismiss")}>Not reverse charge</button></div></div>}
        {r && <>
          <div className="grid" style={{ marginTop: 6 }}>
            <label className="f wide"><span>Category</span><select value={e.rcm.cat} onChange={(ev) => billGst(e, "rcmCat", ev.target.value)}>
              {RCM_CATS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
            <label className="f"><span>Rate %</span><input type="number" step="0.01" defaultValue={e.rcm.rate} key={e.id + ":" + e.rcm.cat} onChange={(ev) => billGst(e, "rcmRate", ev.target.value)} /></label>
            <label className="chk" style={{ alignSelf: "end" }}><input type="checkbox" checked={!!r.inter} onChange={(ev) => billGst(e, "rcmInter", ev.target.checked)} /> Inter-state (IGST)</label>
          </div>
          <p className="note" style={{ margin: "6px 0 0" }}>Tax payable under reverse charge: <b>{money_(r.tax)}</b> ({r.inter ? "IGST " + money_(r.igst) : "CGST " + money_(r.cgst) + " + SGST " + money_(r.sgst)}){c.blocked ? ", with no input credit" : ", and the same amount taken as input credit"}. Check the rate against the current notification.</p>
        </>}
      </div>
      <div className="gstbox">
        <label className="chk"><input type="checkbox" checked={blocked175} onChange={(ev) => billGst(e, "block", ev.target.checked)} /> <b>GST credit is blocked (section 17(5))</b></label>
        {gd.blockSuggest && <div className="suggest">Possibly blocked: {catLabel(BLOCK_CATS, gd.blockSuggest.cat)} <span className="note">(because {gd.blockSuggest.why})</span>
          <div className="row" style={{ marginTop: 6 }}><button className="btn small" onClick={() => doAct("blockAccept")}>Accept: block credit</button><button className="btn small" onClick={() => doAct("blockReject")}>Reject: credit allowed</button></div></div>}
        {blocked175 && <>
          <label className="f" style={{ marginTop: 6 }}><span>Category</span><select value={bcat} onChange={(ev) => billGst(e, "blockCat", ev.target.value)}>
            {!BLOCK_CATS.some((x) => x.id === bcat) && <option value={bcat}>{bcat}</option>}
            {BLOCK_CATS.map((x) => <option key={x.id} value={x.id}>{x.label + " — " + x.sec}</option>)}</select></label>
          <p className="note" style={{ margin: "6px 0 0" }}>{gd.block.from === "client" ? "Blocked by this client's setting. Untick to claim credit on this bill. " : ""}GST of {money_(c.gstTotal + (r ? r.tax : 0))} is added to the expense instead of input credit.</p>
        </>}
      </div>
    </div></section>
  );
}

// how much of the year's limit is used, with this bill
function Meter({ m }) {
  const scale = Math.max(m.limit, m.used + m.add) || 1;
  const usedPct = Math.min(100, (m.used / scale) * 100), addPct = Math.min(100 - usedPct, (m.add / scale) * 100), limPct = Math.min(100, (m.limit / scale) * 100);
  return (
    <div className="meter">
      <div className="bar" role="img" aria-label={m.label + ": " + money0(m.used + m.add) + " of " + money0(m.limit)}>
        <div className="used" style={{ width: usedPct + "%" }} />
        <div className={"add" + (m.used + m.add > m.limit ? " over" : "")} style={{ left: usedPct + "%", width: addPct + "%" }} />
        <div style={{ position: "absolute", top: -2, bottom: -2, left: "calc(" + limPct + "% - 1px)", width: 2, background: "var(--ink)" }} />
      </div>
      <div className="cap"><span>{m.label}</span><span>{(m.used ? money0(m.used) + " earlier + " : "") + money0(m.add) + " this bill / limit " + money0(m.limit)}</span></div>
    </div>
  );
}

// the year so far for this supplier: from Tally when read, else only the bills entered here
function YtdSource({ e, c }) {
  const party = c.party, fy = fyOf(e.x.invoiceDate), t = tallyYtdFor(party, fy, e), led = partyLedgerName(party, e), busy = S.ytdBusy === e.id;
  const fetch = (label) => <button className="linkbtn" disabled={busy} onClick={() => doAct("ytdFetch")}>{label}</button>;
  if (t) {
    const ours = ourYtd(party, fy, c.rule.id, S.coId, true), n = t.vouchers;
    return <p className="note" style={{ margin: "4px 0 0" }}>Year so far: <b>{money0(t.credited)}</b> credited to {t.ledger} in Tally ({n} voucher{n === 1 ? "" : "s"}, GST left out)
      {ours.credited ? <> + <b>{money0(ours.credited)}</b> from {ours.bills} bill{ours.bills === 1 ? "" : "s"} here not yet in Tally</> : null}
      {" · read " + fmtDateTime(t.at) + " "}{fetch(busy ? "Reading…" : "Check again")}</p>;
  }
  if (!bridgeLive()) return <p className="note" style={{ margin: "4px 0 0" }}>{"This year’s total counts only the bills entered here. " + Bridge.say(null, "Connect FinCom Bridge to include what is already booked in Tally.")}</p>;
  if (!led) return <p className="note" style={{ margin: "4px 0 0" }}>Choose the supplier’s Tally ledger below to check what was already credited to it this year.</p>;
  return <p className="note" style={{ margin: "4px 0 0" }}>This year’s total counts only the bills entered here. {fetch(busy ? "Reading from Tally…" : "Check " + led + " in Tally")}</p>;
}

function Tds({ e, c, v, ro }) {
  const newType = e.confirmType && !ro && !(c.party && c.party.natureDefault) && !c.skip;
  return (
    <section><h3>TDS decision</h3><div className="decision"><div>
      <label className={"f" + (newType ? " unsure" : "")} style={{ marginBottom: 10 }}><span>Payment type</span>
        <select value={e.natureId} disabled={ro} onChange={(ev) => billSetChoice(e, "natureId", ev.target.value)}>
          {rules().map((r) => <option key={r.id} value={r.id}>{r.label + (r.old !== "—" ? " (old " + r.old + ")" : "")}</option>)}
        </select></label>
      {newType && <div className="row" style={{ margin: "-4px 0 10px" }}><button className="btn small" onClick={() => doAct("confirmType")}>Confirm payment type</button><span className="note">{supplierInTally(e.x) ? "In Tally as " + supplierInTally(e.x) + ", not yet in FinCom’s list" : "New supplier"}: the payment type decides the TDS section.</span></div>}
      {e.ai && e.ai.reason && <p className="note" style={{ margin: "-4px 0 10px" }}>{/Claude/.test(e.readMode || "") || !e.readMode ? "Claude: " + e.ai.reason : "Guessed from the bill: " + e.ai.reason.replace(/^Free reading:\s*/, "")}</p>}
      <p className={"verdict " + (v.applicable ? "yes" : "nope")}>{v.applicable ? (v.skip ? "TDS applies: " + money_(v.tdsWould) + ", not booked" : "TDS applies: " + money_(v.tds)) : "No TDS on this invoice"}</p>
      {(v.tdsWould > 0 || e.tdsSkip || !v.never) && !ro && !c.cn ? (
        <div className="skipbox">
          {(v.tdsWould > 0 && !v.anyway) || v.skip
            ? <label className="chk"><input type="checkbox" checked={v.tdsWould > 0 && !v.skip} onChange={(ev) => billBookTds(e, ev.target.checked)} /> <b>Deduct TDS on this bill</b></label>
            : <label className="chk"><input type="checkbox" checked={v.tdsWould > 0} onChange={(ev) => billDeductAnyway(e, ev.target.checked)} /> <b>Deduct anyway (expected to cross the limit)</b></label>}
          {v.tdsWould <= 0 && !v.skip && <p className="note" style={{ margin: "4px 0 0" }}>Below the limits, so no TDS is due and none is deducted. Tick “Deduct anyway” only if you expect this supplier to cross the yearly limit; your name and the reason are recorded.</p>}
          {v.skip && (v.skip.from === "bill"
            ? <label className="f" style={{ marginTop: 6 }}><span>Why not</span><select value={e.tdsSkip || ""} onChange={(ev) => billSetChoice(e, "tdsSkip", ev.target.value)}>
                {Object.entries(SKIP_REASONS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            : <p className="note" style={{ margin: "4px 0 0" }}>Not booked: {skipText(v.skip)}. Tick the box to book it on this bill anyway.</p>)}
        </div>
      ) : ro && v.skip ? <p className="note" style={{ margin: "0 0 8px" }}>Not booked: {skipText(v.skip)}</p> : null}
      <ul className="why">{v.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
      {v.meter && v.meter.limit ? <><Meter m={v.meter} /><YtdSource e={e} c={c} /></> : null}
      {v.catchUp > 0 && !ro && <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={!!c.catchUpIn} onChange={(ev) => { if (c.ytd.fromTally){ e.catchUpTally = ev.target.checked; if (ev.target.checked) e.catchUpNotDue = null; } billSetChoice(e, "includeCatchUp", ev.target.checked); }} /> Include TDS on earlier bills ({money0(v.catchUp)}) in this entry</label>}
      {v.catchUp > 0 && !ro && c.ytd.fromTally && !c.catchUpIn && <label className="chk" style={{ marginTop: 6 }}><input type="checkbox" checked={!!e.catchUpNotDue} onChange={(ev) => { if (ev.target.checked) e.includeCatchUp = false; billSetChoice(e, "catchUpNotDue", ev.target.checked ? { by: whoAmI(), at: new Date().toISOString() } : null); }} /> Checked in Tally: their TDS was deducted already, or is not due</label>}
    </div>
    <dl className="figs">
      <dt>Section</dt><dd>{v.ref}</dd><dt>Old section</dt><dd>{v.old}</dd>
      <dt>PAN</dt><dd>{v.pan ? v.pan + (v.indHuf ? " (Ind/HUF)" : "") : "Not found"}</dd><dt>Tax year</dt><dd>{v.fy}</dd>
      <dt>Value before GST</dt><dd>{money_(v.base)}</dd><dt>TDS base</dt><dd>{money_(v.applicable ? v.tdsBase : 0)}</dd>
      <dt>Rate</dt><dd title={v.rateNote}>{v.never ? "—" : v.rate + "%"}</dd>
      {v.skip && <><dt>TDS that applies</dt><dd>{money_(v.tdsWould)}</dd></>}
      <dt className="big">{v.skip ? "TDS booked" : "TDS"}</dt><dd className="big">{money_(v.tds)}</dd>
    </dl></div></section>
  );
}

// "1,110 ledgers from Tally · 02-Oct 10:56 · Refresh": the client's one ledger list (Ledgers), under each ledger box
function LedStatus() {
  const st = Ledgers.status(S.coId);
  return <div className="ledstat" data-led-status="">
    {st.busy ? "Reading the ledgers… " : ""}{st.n ? st.n.toLocaleString("en-IN") + " ledgers from Tally" + (st.at ? " · " + Ledgers.when(st.at) : "") : "No ledger list from Tally yet"}
    {" · "}<button className="linkbtn" disabled={st.busy} onClick={() => Ledgers.refresh(S.coId)}>Refresh</button>
    {st.err && !st.busy ? <span className="bad"> · <Msg text={st.err} /></span> : null}<AutoMastersWords cid={S.coId} lead=" · " /></div>;
}
const TAX_ROLES = ["gst", "rcm-in", "rcm-out", "tds"];
// a ledger on the draft entry: typed or searched (the client's Tally ledgers, data-ac), checked against Tally, with why
// it was picked; GST and TDS lines too (a ledger of another tax head or section is refused)
// review 20-21: a ledger this bill takes from Client setup where FinCom only guessed it: shown, with Confirm (for every
// bill); posting waits until it is confirmed (src/js/60 billGuessedWhy)
function GuessedFromSetup({ e, l }) {
  const co = CO();
  const ck = l.ck || (l.role === "expense" && /^Client setup/.test(e.expenseFrom || "") && !e.expenseUserSet && e.natureId ? "exp:" + e.natureId : "");
  if (!ck || !l.ledger || e.exportedAt || choiceState(co, ck) === "confirmed") return null;
  return <div className="cfm-guess" data-led-guess={ck}><span className="tag warn">guessed, confirm</span> <span className="note">Client setup’s ledger, found by FinCom: not posted until confirmed.</span>{" "}
    <button type="button" className="linkbtn" data-choice-confirm={ck} onClick={() => { choiceConfirm(co, ck, l.ledger); toast("Confirmed for every bill: " + l.ledger + "."); render(); }}>{"Confirm “" + l.ledger + "”"}</button></div>;
}
function LedgerCell({ e, l, ro, tallyCtx, miss }) {
  const tax = TAX_ROLES.includes(l.role);
  const edit = !ro && (l.role === "expense" || l.role === "party" || (tax && !!l.key));
  const key = l.role === "expense" ? "expenseLedger" : "partyLedger";
  const h = e.partyHist, ex = l.ledger && tallyCtx && !e.exportedAt ? exactLedger(l.ledger) : null;
  const val = tax ? (e.taxLed && e.taxLed[l.key] != null ? e.taxLed[l.key] : l.ledger || "") : e[key] || "";
  const label = l.role === "expense" ? "Expense ledger" : l.role === "party" ? "Party ledger" : l.role === "tds" ? "TDS ledger" : (l.head || "GST") + " ledger";
  // on a draft, a GST / TDS line's ledger is the bill's own choice; on an approved bill, the fix goes to every bill waiting
  const fix = (n) => tax && edit ? billSetTaxLed(e, l.key, n) : billFixLedger(l.role, l.ledger, n);
  return <>
    {edit ? (tax
      ? <input type="text" data-tl={l.key} data-fk={"tl:" + l.key} data-ac="1" data-acrole={l.role} autoComplete="off" value={val} data-focus-field={l.role === "tds" ? "tdsLedger" : undefined}
          className={miss && miss === (l.role === "tds" ? "tdsLedger" : "") ? "bk-missing" : undefined}
          aria-label={label} placeholder={l.ask || label} onChange={(ev) => billSetTaxLed(e, l.key, ev.target.value)} />
      : <input type="text" data-e={key} data-fk={"e:" + key} data-ac="1" data-acrole={l.role} autoComplete="off" value={val} data-focus-field={key} className={miss === key ? "bk-missing" : undefined}
          aria-label={label} placeholder={label} onChange={(ev) => billSetText(e, key, ev.target.value)} />)
      : l.ledger ? l.ledger : <span className="missing">{l.ask || "Ledger not set"}</span>}
    {edit && l.role === "party" && e.partyNote && e.partyFrom && <div className="note" data-led-note="party">{e.partyNote}</div>}
    {edit && l.role === "party" && (e.partyFrom ? <div className="note" data-led-why="party">{e.partyFrom}</div>
      : !e.partyLedger && tallyCtx ? <div className="bk-warn" data-led-why="party">No ledger found for this supplier: search or create</div> : null)}
    {edit && tax && (l.bad ? <div className="bk-warn" data-led-why={l.key}>{l.bad}</div>
      : !l.ledger ? <div className="bk-warn" data-led-why={l.key}>{l.ask}</div>
      : l.why ? <div className="note" data-led-why={l.key}>{l.why}</div> : null)}
    <GuessedFromSetup e={e} l={l} />
    {l.ledger && tallyCtx && !e.exportedAt && (ex
      ? <> <span className="lg-ok" title={"In Tally as “" + ex + "”"}>✔</span></>
      : <div className="lg-miss">Not in Tally
          {suggestLedgers(l.ledger, l.role, 2).map((n) => <span key={n}> <button className="linkbtn" onClick={() => fix(n)}>Use “{n}”</button></span>)}
          {!(tax && edit) && <>{" "}<button className="linkbtn" onClick={() => billFixLedger(l.role, l.ledger, null)}>Create in Tally</button></>}</div>)}
    {l.role === "expense" && <>
      {e.expenseFrom && !e.expenseUserSet && <div className="nr" style={{ color: "var(--ledger)" }} data-led-why="expense">{e.expenseFrom}</div>}
      {h && h.top && h.top.length > 0 && <div className="phist"><span className="muted">Booked before for this supplier:</span>{" "}
        {h.top.map((t) => ro ? <span key={t.ledger} className="chip">{t.ledger} <b>{t.n}×</b> </span>
          : <span key={t.ledger}><button className={"chip" + (norm(t.ledger) === norm(e.expenseLedger) ? " on" : "")} onClick={() => billUseExpense(e, t.ledger)}>{t.ledger} <b>{t.n}×</b></button> </span>)}
      </div>}
    </>}
    {edit && <LedStatus />}
  </>;
}

function Slip({ e, c, ro, snap, miss }) {
  const co = CO(), x = e.x, lines = snap ? snap.lines : c.lines;
  const tot = lines.reduce((a, l) => { a[l.side] += l.amt; return a; }, { Dr: 0, Cr: 0 });
  const tallyCtx = ledgerListFor(S.coId);
  return (
    <section><h3>Draft entry for Tally: {co.tallyName || co.name}</h3><div className="slip">
      <div className="sh"><b>{vchTypeOf(e, co)} voucher</b><span>{fmtDate(x.invoiceDate) + (x.invoiceNo ? ", ref " + x.invoiceNo : "")}</span></div>
      <table className="vtbl" data-statement="">
        <thead><tr><th></th><th>Ledger</th><th className="n">Debit ₹</th><th className="n">Credit ₹</th></tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={i}><td className="by">{l.side}</td><td><LedgerCell e={e} l={l} ro={ro} tallyCtx={tallyCtx} miss={miss} /></td>
            <td className="n">{l.side === "Dr" ? INR.format(l.amt) : ""}</td><td className="n">{l.side === "Cr" ? INR.format(l.amt) : ""}</td></tr>
        ))}</tbody>
        <tfoot><tr><td></td><td>Total</td><td className="n">{INR.format(r2(tot.Dr))}</td><td className="n">{INR.format(r2(tot.Cr))}</td></tr></tfoot>
      </table>
      {!ro && !tallyCtx && <p className="note" style={{ margin: "8px 0 0" }}>The ledgers are not checked against Tally yet: this client's ledger list has not been read.{" "}
        <button className="btn small" onClick={() => billReadLedgers()}>{bridgeLive(co) || (typeof TCloud === "object" && TCloud.has(co.id)) ? "Read the ledgers from Tally" : "Bring in the ledger list (from Tally)"}</button></p>}
      {!ro && c.missing.some((m) => /ledger/i.test(m)) && <p className="bk-warn" style={{ margin: "8px 0 0" }}>Approve waits until every line has a Tally ledger: {c.missing.filter((m) => /ledger/i.test(m)).join("; ")}.</p>}
      {ro ? <div className="narr">{e.narration}</div>
        : <label className="f" style={{ marginTop: 10 }}><span>Narration</span><input type="text" data-fk="e:narration" value={e.narration || ""} onChange={(ev) => billSetText(e, "narration", ev.target.value)} /></label>}
      {e.status === "approved" && <div className="stampmark">{e.exportedAt ? "Sent to Tally" : "Approved"}<small>{fmtDate((e.exportedAt || e.approvedAt || "").slice(0, 10))}</small></div>}
      {e.status === "approved" && <PostedLine e={e} />}
      {e.status === "rejected" && <div className="stampmark rej">No entry</div>}
    </div></section>
  );
}

// round 15 (B1, B5): what Tally confirmed, from the mark kept on the bill when the result arrived (e.tally.vch: Tally's
// exact voucher id; e.tally.batchEnd: the last id of a batch, never an id inferred for this bill) or from the cloud's
// posting naming it; "Matched with Tally" only when tally_post_ids carries matched_at. An older posting: nothing extra
function PostedLine({ e }) {
  // migration 111: the stamp reads FinCom's posting register (src/js/98, fetched here: Bill is in the app's first file)
  useEffect(() => { import("../../../src/js/98-post-register.js").then(() => PostReg.load(S.coId), () => 0); }, [e.id]);
  const m = typeof postMarkFor === "function" ? postMarkFor(S.coId, e.id, e) : null, words = m ? postMarkWords(m) : "";
  const mt = typeof postMatched === "function" ? postMatched(e.id, S.coId) : null;
  if (!words && !mt) return null;
  return <p className="note" data-posted-line="" data-batch-n={m && m.batchN || undefined} style={{ margin: "8px 0 0" }}>{words}
    {mt && <> <span className="tag ok" data-matched="" title={"Matched with Tally " + (mt.vch ? "voucher " + mt.vch + " " : "") + fmtIST(mt.at)}>Matched with Tally</span></>}</p>;
}

// a duplicate with its original beside it, and the two choices (review of 02-Oct-2026)
function DupBeside({ e }) {
  const o = e.dupOf && e.dupOf.entryId ? D().entries[e.dupOf.entryId] : null;
  const rows = [["Supplier", (x) => x.x.vendorName || "—"], ["GSTIN / PAN", (x) => x.x.vendorGstin || x.x.vendorPan || "—"], ["Bill no.", (x) => x.x.invoiceNo || "—"],
    ["Date", (x) => x.x.invoiceDate ? fmtDate(x.x.invoiceDate) : "—"], ["Value", (x) => money(num(x.x.total))], ["File", (x) => x.fileName || "—"],
    ["Uploaded", (x) => x.createdAt ? fmtDateTime(x.createdAt) : "—"], ["Where it is", (x) => x.status === "duplicate" ? "held as duplicate" : x.status === "approved" ? "approved" + (x.approvedAt ? " on " + fmtDate(x.approvedAt.slice(0, 10)) : "") + " · " + tallyStateOf(x)[1] : statusLabel(x.status)]];
  return <section data-dup-beside=""><h3>Duplicate</h3>
    <p className="note" style={{ margin: "0 0 8px" }}>{(e.dupOf && e.dupOf.msg) || "Held as a duplicate."} It does not count towards limits and cannot be approved.</p>
    {o ? <table className="data" data-statement=""><thead><tr><th></th><th>This copy</th><th>The original</th></tr></thead><tbody>
      {rows.map(([label, f]) => { const a = f(e), b = f(o); return <tr key={label}><td>{label}</td><td>{a}</td><td className={a !== b ? "bad" : undefined}>{b}</td></tr>; })}
    </tbody></table> : <p className="note">The original is not on this computer.</p>}
    <div className="row" style={{ gap: 8, marginTop: 8 }}>
      <button className="btn danger" onClick={() => doAct("delete")}>Delete this one</button>
      <button className="btn" onClick={() => doAct("notDup")}>Keep both</button>
      {o && <button className="btn" onClick={() => doAct("openOriginal")}>Open the original</button>}
    </div></section>;
}

function FocusMissing({ id, miss }) {
  useEffect(() => { if (miss && typeof focusBillField === "function") setTimeout(() => focusBillField(miss, { noScroll: true }), 0); }, [id]);
  return null;
}
export default function BillDetail({ id }) {
  const e = D().entries[id];
  if (!e) return null;
  if (S.reading[e.id]) return (
    <div className="detail">
      <section><div className="thinking"><span className="dot" />{S.reading[e.id]}: {e.fileName}. {/careful/i.test(S.reading[e.id]) ? "Handwritten and faint bills can take up to two minutes." : "This usually takes under a minute."}</div></section>
      {S.previews[e.id] && <section><img className="preview" src={S.previews[e.id]} alt="Invoice being read" /></section>}
    </div>
  );
  // party, expense: filled by themselves from Tally's ledgers and books, unless a person chose (src/js/01 billAutoLedgers)
  if (e.status === "draft") billAutoLedgers(e, S.coId);
  // the client's books (its day book, and each ledger's GSTIN and PAN read with the masters) for those picks
  if (e.status === "draft" && (!S.books || S.books.cid !== S.coId) && typeof openBooks === "function") setTimeout(() => { if (S.view === "company" && (!S.books || S.books.cid !== S.coId)) openBooks(S.coId); }, 0);
  const co = CO(), c = compute(e), ro = e.status !== "draft", x = e.x, snap = e.status === "approved" && e.snapshot;
  const v = snap ? { applicable: snap.applicable, tds: snap.tds, tdsWould: snap.tdsWould != null ? snap.tdsWould : snap.tds, skip: snap.skip || null, why: snap.why || [], meter: snap.meter || null,
      ref: snap.ref, old: snap.old, pan: snap.pan, indHuf: !!snap.indHuf, fy: snap.fy || fyOf(x.invoiceDate), base: snap.base, tdsBase: snap.tdsBase, rate: snap.rate, rateNote: snap.rateNote || "",
      never: !!snap.never, flags: [], catchUp: 0 }
    : { applicable: c.applicable, tds: c.tds, tdsWould: c.tdsWould, skip: c.skip, why: c.why, meter: c.meter, ref: c.rule.ref, old: c.rule.old, pan: c.pan, indHuf: c.indHuf, fy: c.fy,
      base: c.base, tdsBase: c.tdsBase, rate: c.rate, rateNote: c.rateNote, never: c.rule.basis === "never", flags: e.status === "draft" ? c.flags : [], catchUp: c.catchUp, anyway: c.anyway };
  const closed = typeof ClosedP === "object" && x.invoiceDate && e.status !== "rejected" && !e.exportedAt ? ClosedP.note(x.invoiceDate, !!(e.snapshot && e.snapshot.tds)) : [];
  // round 14c (C2): the first missing field is marked (bk-missing) and gets the cursor when the bill opens with missing items
  const miss = e.status === "draft" && typeof firstMissingField === "function" ? firstMissingField(c.missing) : "";
  const f = (label, k, o = {}) => <Field e={e} label={label} k={k} ro={ro} miss={miss} {...o} />;
  return (
    <div className="detail">
      <FocusMissing id={e.id} miss={miss} />
      {/* ui-tidy (13-Oct-2026): the bill's name once; how it was read in one line, its full checks under Details; Read again
          and Delete under More */}
      <section className="dhead" data-bill-head="">
        <div className="dhead-main">
          <h2>{x.vendorName || "New invoice"}</h2>
          {(e.auto || e.autoHold) && <div className="dhead-line" data-bill-auto=""><AutoChip x={e} />{(e.auto || e.autoHold).prec && (e.auto || e.autoHold).prec.id && D().entries[(e.auto || e.autoHold).prec.id] && <>{" "}
            <button className="linkbtn" onClick={() => { S.filter = "approved"; S.selected = (e.auto || e.autoHold).prec.id; render(); }}>Open the bill it copied</button></>} · <AutoUndo x={e} /></div>}
          <AutoWhy x={e} />
          {/* a supplier this client's approved bills taught FinCom (party.mem): its bill filled from them, no Claude call */}
          {e.supMem && e.supMem.n > 0 && <div className="dhead-line note" data-known-supplier="">Known supplier: filled from {e.supMem.n} earlier bill{e.supMem.n === 1 ? "" : "s"}{(e.supMem.why || []).map((w) => ". " + w[0].toUpperCase() + w.slice(1) + "; check it (amber)").join("")}</div>}
          <div className="dhead-line">
            {e.readMode && <span className={"readby " + (isFree(e.readMode) ? "isfree" : /Claude/.test(e.readMode) ? "isclaude" : "")} data-read-line="">{readWords(e.readMode)}
              {e.checks && e.checks.length > 0 && e.status === "draft" ? <span className="read-ok"> · all checks passed ✓</span> : null}</span>}
            <details className="read-more" data-read-details=""><summary>Details</summary><div className="note">
              {e.readMode && <div>Read by {e.readMode}{costNote(e.readMode)}</div>}
              {e.checks && e.checks.length > 0 && e.status === "draft" && <div>Checks passed: {e.checks.join(" · ")}</div>}
              <div>{e.fileName}{e.routedBy ? ", filed here by " + e.routedBy : ""}{c.party || !x.vendorName ? "" : ", new deductee"}</div></div></details>
          </div>
        </div>
        {e.status === "draft" && <More label="⋯ More" data-bill-more="" items={[
          ["Read again: Free", () => rereadEntry(e, null), { "data-reread": "free" }],
          ["Read again: Google OCR", () => rereadEntry(e, "google"), { "data-reread": "google", disabled: !googleReady(), title: googleReady() ? undefined : "Google OCR is not set up" }],
          ["Read again: Claude", () => rereadEntry(e, "claude"), { "data-reread": "claude", disabled: !claudeReady(), title: claudeReady() ? undefined : "Claude is not available here" }],
          canDeleteBills() && ["Delete…", () => billDelete(e.id), { "data-bill-delete": "", className: "more-item danger" }],
        ]} />}
      </section>
      {e.readError && <section><p className="banner" style={{ margin: 0 }}>{e.readError}</p></section>}
      {notReadYet(e) && e.status === "draft" && <section data-notread=""><p className="banner bad" style={{ margin: 0 }}>
        <b>Not read yet:</b> {e.notRead.reason} <button className="btn small" onClick={() => retryNotRead(e.id)}>Retry</button>
        <span className="note"> Or type in the supplier, date and amounts below. It cannot be approved until then.</span></p></section>}
      {/* one short line; each amber field is marked where it sits (Field: .unsure) */}
      {!ro && e.readMode !== "free (partly read)" && (e.handwritten || (e.uncertain && e.uncertain.length > 0)) && <section><p className="banner amber-line" data-amber-line="" style={{ margin: 0 }}>
        {e.uncertain && e.uncertain.length ? e.uncertain.length + (e.uncertain.length === 1 ? " field needs" : " fields need") + " a quick look (amber)" : "Check the figures against the image"}{e.handwritten ? " · handwritten bill" : ""}
        {" "}<Info label="What to do">{e.uncertain && e.uncertain.length ? "Compare the fields marked in amber with the image; to correct one, click in the box and type. When they are right, press “Fields look right” in the bar at the bottom." : "Check the figures against the image."}
          {e.legibility ? " Claude noted: " + e.legibility : ""}</Info></p></section>}
      <DocWarnings e={e} c={c} />
      {closed.length > 0 && <div className="banner cp-banner"><b>Closed period.</b> This bill is dated {fmtDate(x.invoiceDate)}: {closed.join("; ")}. It can still be posted; FinCom will ask first.</div>}
      <section className={e.fileName !== "Manual entry" ? "withprev" : ""}>
        {e.fileName !== "Manual entry" && <BillDoc e={e} />}
        <div>
          <h3>Invoice details</h3>
          <div className="grid">
            {f("Supplier name", "vendorName", { wide: true })}
            {f("GSTIN", "vendorGstin")}{f("PAN", "vendorPan", { value: x.vendorPan || v.pan })}
            {f("Invoice no.", "invoiceNo")}{f("Invoice date", "invoiceDate", { type: "date" })}
            {f("Taxable value", "taxable", { type: "number" })}{f("CGST", "cgst", { type: "number" })}
            {f("SGST", "sgst", { type: "number" })}{f("IGST", "igst", { type: "number" })}
            {f("Invoice total", "total", { type: "number" })}
            {e.natureId.indexOf("rent") === 0 && f("Months billed", "rentMonths", { type: "number" })}
            {f("Billed to GSTIN", "buyerGstin")}
            {x.shipGstin && x.shipGstin !== x.buyerGstin && f("Delivered to GSTIN", "shipGstin")}
            {f("What was supplied", "description", { wide: true })}
          </div>
          <Items e={e} />
          <ReadBits e={e} ro={ro} />
        </div>
      </section>
      <Gst e={e} c={c} ro={ro} snap={snap} />
      <Tds e={e} c={c} v={v} ro={ro} />
      {v.flags.length > 0 && <section><h3>Check before approving</h3><ul className="flags">{v.flags.map((fl, i) => <li key={i} className={fl.lvl}>{fl.t}</li>)}</ul></section>}
      <Slip e={e} c={c} ro={ro} snap={snap} miss={miss} />
      {e.status === "deleted" && <section><p className="banner" style={{ margin: 0 }}>Deleted {fmtDateTime(e.deleted && e.deleted.at)} by {(e.deleted && e.deleted.by) || "—"}: {(e.deleted && e.deleted.reason) || "no reason given"}.{" "}
        {/* round 14c (C3): a member sees Restore blocked with why beside it, not a toast on click */}
        <button className="btn small" disabled={!canDeleteBills()} onClick={() => billRestore(e.id)}>Restore</button>
        {!canDeleteBills() && <span className="bk-warn" data-restore-why="">Only the firm’s owner can restore a deleted bill.</span>}</p></section>}
      {e.status === "duplicate" && <DupBeside e={e} />}
    </div>
  );
}
