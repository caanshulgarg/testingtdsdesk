// A register uploaded on Purchase or Sales (a sheet, a PDF table or JSON): the panel beside the page (DetailDrawer)
// that says which format it is, shows a new format's mapping once to confirm or change, asks what needs an answer,
// and adds the documents to To review. The logic is SheetImport / SheetFmt (app/src/lib/registers.js).
import DetailDrawer from "./DetailDrawer.jsx";
import ListTable from "./ListTable.jsx";
import Button from "./Button.jsx";
import UpProgress from "./UpProgress.jsx";
import LedgerBox from "./LedgerBox.jsx";
import Loading from "./Loading.jsx";
import FormatLink from "./FormatLink.jsx";
import { useEffect, useState } from "react";

const HOW = {
  builtin: "A format FinCom knows: read by its own rules, no AI.",
  fincom: "FinCom's own format: read directly by its columns, nothing to match, no AI.",
  official: "The GST portal's own JSON: read by FinCom's rules, no AI.",
  known: "A format saved earlier: read by its saved columns, no AI.",
  drift: "A format saved earlier; its columns have moved or one was added: read by their names, no AI.",
  saved: "Saved now: the next sheet of this format is read without AI.",
};
const hsnsOf = (d) => ((d.hsns && d.hsns.length ? d.hsns : [d.hsn]).filter(Boolean)).join(", ");
const money2 = (n) => (num(n) < 0 ? "−" : "") + money(Math.abs(num(n)));

// the worksheet read from a workbook of several, with Choose another sheet (never silent: the owner, 09-Dec-2026)
function SheetNote({ st }) {
  const n = st.sheetNote; if (!n) return null;
  return <p className="note" data-sheet-which={n.remembered ? "remembered" : "asked"}>{"Worksheet “" + n.n + "” of " + n.of + (n.remembered ? ", as chosen before. " : ". ")}
    <button type="button" className="linkbtn" data-sheet-repick="" onClick={() => SheetImport.repick()}>Choose another sheet</button></p>;
}
const scopeWords = (f) => (f && !f.builtin && f.scope ? (f.scope === "firm" ? " (every client)" : " (this client)") : "");

function MapStep({ st }) {
  const g = st.read.grid || [], first = g[st.hi + 1] || [], names = st.head.map((h) => SheetFmt.norm(h));
  const fieldOf = (col) => Object.keys(st.map || {}).find((f) => st.map[f] === col) || "";
  const missing = SheetImport.mapProblems(), noNo = SheetImport.noNumber(), numCols = noNo ? SheetImport.numberCols() : [];
  return <section data-sheet-step="map">
    <SheetNote st={st} />
    {st.remap && st.remap.change && <p className="note" data-sheet-remap="" data-sheet-change="">{"The columns of the saved format “" + (st.fmt && st.fmt.name || "") + "”, on this sheet. Change any and save: sheets of this layout are read by them from then on."}</p>}
    {st.remap && !st.remap.change && <p className="bk-alert" data-sheet-remap="">{"This layout was saved with a column read wrongly. " + st.remap.why + " FinCom has put it right below (no AI): check it and save."}</p>}
    {!st.remap && st.near && st.nearPick !== "ai" && <div className="note" data-sheet-near="">{"This sheet is like a saved format, but not the same: " + (() => { const n = st.near.find((x) => x.id === st.nearPick) || st.near[0]; return n.same + " of its " + n.of + " headings are in “" + n.name + "”"; })() + ". Its columns are filled in below (no AI): check them, choose any missing, and save. "}
      <label className="chk"><span>Start from</span> <select aria-label="Start from" data-sheet-near-pick="" value={st.nearPick || ""} onChange={(ev) => SheetImport.startFrom(ev.target.value)}>
        {st.near.map((n) => <option key={n.id} value={n.id}>{n.name + (n.scope === "firm" ? " (every client)" : " (this client)") + " · " + n.same + " of " + n.of + " headings"}</option>)}
        <option value="ai">FinCom's AI reads the columns</option></select></label></div>}
    {!st.remap && !(st.near && st.nearPick !== "ai") && st.pendingAgain && <p className="note" data-sheet-ai="" data-sheet-pending="">{"This layout was uploaded before and its columns are not saved yet: the mapping proposed then is shown, with any changes you made (FinCom's AI is not asked again). Check it and save, or Cancel to let it go."}</p>}
    {!st.remap && !(st.near && st.nearPick !== "ai") && !st.pendingAgain && <p className="note" data-sheet-ai="">{st.aiErr ? "FinCom's AI could not read this format (" + st.aiErr + "). The columns FinCom knows by name are filled in: check them and choose the rest yourself."
      : "A format FinCom has not seen. FinCom's AI read its header and 10 rows once (names and numbers masked) and proposes these columns. Check them, change any, and save the format: the next sheet like it is read with no AI."}</p>}
    <label className="f"><span>Name of the format</span><input type="text" value={st.fmtName || ""} data-sheet-name="" onChange={(ev) => { st.fmtName = ev.target.value; render(); }} /></label>
    <div className="tblwrap"><table className="data sheet-map" data-sheet-map="">
      <thead><tr><th>Column</th><th>First row</th><th>Field in FinCom</th></tr></thead>
      <tbody>{st.head.map((h, i) => { const col = names[i], f = fieldOf(col); if (!col) return null;
        return <tr key={i} data-sheet-col={col}><td><b>{h}</b>{f && st.why && st.why[f] && <div className="nr">{st.why[f]}</div>}</td><td className="nr">{String(first[i] == null ? "" : first[i]).slice(0, 40)}</td>
          <td><select aria-label={"Field for " + h} value={f} data-sheet-field={col} onChange={(ev) => { const v = ev.target.value; if (v) SheetImport.setMap(v, col); else if (f) SheetImport.setMap(f, ""); }}>
            <option value="">— not used —</option>{SheetFmt.fieldsFor(st.side).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td></tr>; })}</tbody>
    </table></div>
    <div className="row" style={{ gap: 14, flexWrap: "wrap", margin: "10px 0" }}>
      <label className="chk"><span>Dates are</span> <select aria-label="Date order" value={(st.transforms || {}).date || "dmy"} onChange={(ev) => SheetImport.setTransform("date", ev.target.value)}>
        <option value="dmy">day-month-year</option><option value="mdy">month-day-year</option><option value="ymd">year-month-day</option></select></label>
      {!SheetImport.recon(st.side) && !noNo && <label className="chk"><input type="checkbox" checked={(st.transforms || {}).groupByNo !== false} onChange={(ev) => SheetImport.setTransform("groupByNo", ev.target.checked)} /> Rows with the same invoice no. are one invoice</label>}
    </div>
    {/* next-fix-sheet-autono: no invoice-number column chosen: FinCom numbers the rows itself, each row its own document */}
    {noNo && numCols.length > 0 && <div className="bk-alert" data-sheet-number-ask="">{"Is " + (numCols.length === 1 ? "this" : "one of these") + " the invoice number? "}
      {numCols.map((c) => <button key={c.col} type="button" className="btn small" data-sheet-number-use={c.col} onClick={() => SheetImport.setMap("no", c.col)}>{"Use “" + c.label + "”"}</button>)}
      <label className="chk" style={{ display: "block", marginTop: 6 }}><input type="checkbox" data-sheet-number-none="" checked={!!(st.transforms || {}).noNumber} onChange={(ev) => SheetImport.setTransform("noNumber", ev.target.checked)} /> This sheet has no invoice number: FinCom numbers each row</label></div>}
    {noNo && !(numCols.length > 0 && !(st.transforms || {}).noNumber) && <p className="note" data-sheet-no-number="" title={"Each row is one " + (st.side === "purchase" ? "bill" : "invoice") + ", numbered FC/yymmdd/001 by its date. The same sheet uploaded again gets the same numbers, so nothing is added twice."}>{"This sheet has no " + (st.side === "purchase" ? "bill" : "invoice") + " number: FinCom numbers each row itself (date-wise)."}</p>}
    {missing.length > 0 && <p className="note bad" data-sheet-missing="">Choose the column for: {missing.join(", ")}.</p>}
    <div className="row" style={{ gap: 8 }}>
      <Button className="btn primary" data-sheet-save="" disabled={missing.length > 0} onClick={() => SheetImport.saveFormat("firm")} title="What each column is, kept for every client of the firm (the ledgers stay each client's)">Save the format and read the sheet</Button>
      <Button className="btn" data-sheet-save-client="" disabled={missing.length > 0} onClick={() => SheetImport.saveFormat("client")}>Save for this client only</Button>
      <Button className="btn" data-sheet-map-cancel="" onClick={() => SheetImport.cancelMap()}>Cancel</Button>
    </div>
  </section>;
}

function Question({ st, q }) {
  const a = (st.answers || {})[q.id];
  return <li data-sheet-q={q.id} data-sheet-q-kind={q.kind}>
    <div>{q.text}</div>
    <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
      {q.options.map(([v, l]) => <button key={v} type="button" className={"btn small" + (a && a.v === v ? " primary" : "")} data-sheet-a={v} aria-pressed={!!(a && a.v === v)} onClick={() => SheetImport.answer(q.id, v)}>{l}</button>)}
      {a && a.v === "map" && <LedgerBox className="lgbox" value={a.ledger || ""} fk={"sheetq:" + q.id} data-sheet-ledger={q.id} placeholder="A ledger from Tally" aria-label={"Ledger for " + q.party}
        onCommit={(v) => { if (!exactLedger(v)) { toast("“" + v + "” is not a Tally ledger."); return false; } SheetImport.answer(q.id, "map", v); return true; }} />}
      {a && a.v === "create" && <span className="note" data-sheet-create="">{"“" + q.party + "” is created in Tally under " + (q.group || (st.side === "sales" ? "Sales Accounts" : "Purchase Accounts")) + ", with the first posting that uses it."}</span>}
    </div>
  </li>;
}

// BOOKS-02: every party not in Tally answered at once, the same answers each row gives ("Create it", "Map to a ledger…")
function BulkParties({ st, n }) {
  const [map, setMap] = useState(false), grp = st.side === "sales" ? "Sundry Debtors" : "Sundry Creditors";
  const createAll = async () => {
    const r = await askConfirm({ title: "Create all " + n + " new parties?", ok: "Create all " + n,
      body: "<p>Each of the " + n + " parties not in Tally is created in Tally under <b>" + grp + "</b> when the entries that use it are posted.</p><p>Nothing is sent to Tally now: the " + (st.side === "sales" ? "invoices" : "bills") + " go to To review when you press Add.</p>" });
    if (r && r.ok) SheetImport.answerAll("create");
  };
  // a ledger with a GSTIN is refused for customers without their own (SheetImport.mapAllWhy); else asked once, and kept
  const mapAll = async (l) => {
    const why = SheetImport.mapAllWhy(l);
    if (why) { toast(why); return; }
    const r = await askConfirm({ title: "Map all " + n + " parties to " + l + "?", ok: "Map all " + n,
      body: "<p>The " + n + " parties not in Tally are posted to <b>" + esc(l) + "</b>. A party with its own GSTIN keeps it.</p><p>This is remembered for this client: the same parties in later sheets go to " + esc(l) + " too. Nothing is sent to Tally now.</p>" });
    if (r && r.ok) { SheetImport.answerAll("map", l); setMap(false); }
  };
  return <div className="row" data-sheet-bulk="" style={{ gap: 8, flexWrap: "wrap", margin: "0 0 8px", alignItems: "center" }}>
    <Button className="btn small primary" data-sheet-bulk-create="" onClick={createAll}>{"Create all " + n + " new parties"}</Button>
    <Button className="btn small" data-sheet-bulk-map="" aria-expanded={map} onClick={() => setMap(!map)}>Map all to one ledger…</Button>
    {map && <LedgerBox className="lgbox" value="" fk="sheetq:*all" data-sheet-bulk-ledger="" placeholder="A ledger from Tally" aria-label="One ledger for every new party" autoFocus
      onCommit={(v) => { if (!exactLedger(v)) { toast("“" + v + "” is not a Tally ledger."); return false; } mapAll(exactLedger(v)); return true; }} />}
  </div>;
}

function CheckStep({ st }) {
  const docs = st.docs || [], dateBad = SheetImport.dateBad(), bad = docs.filter((d) => d.check && !d.check.ok), open = SheetImport.open(), nParty = open.filter((q) => q.kind === "party").length, add = SheetImport.docsToAdd(), lo = SheetFmt.leftOut(docs.skipped);
  const tax = (d) => r2(num(d.igst) + num(d.cgst) + num(d.sgst) + num(d.cess));
  return <section data-sheet-step="check">
    <SheetNote st={st} />
    <p className="note" data-sheet-how={st.how}>{(st.fmtName ? "Format: " + st.fmtName + scopeWords(st.fmt) + ". " : "") + (HOW[st.how] || "")}
      {st.fmt && !st.fmt.builtin && st.fmt.id && <>{" "}<button type="button" className="linkbtn" data-sheet-change="" onClick={() => SheetImport.changeCols()}>Change columns</button></>}</p>
    {st.grown && <p className="note" data-sheet-grown="">{[st.grown.added.length ? "New in this sheet, now read: " + st.grown.added.map((a) => "“" + a.col + "” as " + a.label).join(", ") + "." : "",
      st.grown.other.length ? "Not read (not in the saved format): " + st.grown.other.map((c) => "“" + c + "”").join(", ") + ". To read " + (st.grown.other.length === 1 ? "it" : "them") + ", use Change columns." : ""].filter(Boolean).join(" ")}</p>}
    {docs.some((d) => d.madeNo) && <p className="note" data-sheet-made-no="">{"This sheet has no " + (st.side === "purchase" ? "bill" : "invoice") + " number: FinCom numbered each row itself (date-wise), as shown under No."}</p>}
    {dateBad && <p className="bk-alert bad" data-sheet-date-bad="">{dateBad + ". Nothing is added until then."}</p>}
    {lo.status && <p className="note" data-sheet-status-skipped="">{lo.status}</p>}
    {lo.rows.length > 0 && <p className="note" data-sheet-skipped="">{lo.rows.length + " row" + (lo.rows.length === 1 ? "" : "s") + " left out: " + Array.from(new Set(lo.rows.map((x) => x.why))).join(", ") + "."}</p>}
    {bad.length > 0 && <div className="bk-alert bad" data-sheet-bad="">{bad.length + " document" + (bad.length === 1 ? " does" : "s do") + " not add up to the paisa; they go to To review marked so:"}
      <ul>{bad.map((d) => <li key={d.no}>{d.no + ": " + d.check.text}</li>)}</ul></div>}
    {(st.questions || []).length > 0 && <section className="sheet-qs"><h3>{open.length ? "To answer (" + open.length + ")" : "Answered"}</h3>{nParty > 1 && <BulkParties st={st} n={nParty} />}<ul className="post-attn">{st.questions.map((q) => <Question key={q.id} st={st} q={q} />)}</ul></section>}
    <ListTable name="sheetDocs" className="data" rows={docs} rowKey={(d, i) => d.no + "|" + i} unit={["document", "documents"]} limit={300}
      cols={[
        { k: "date", role: "date", label: "Date", v: (d) => d.date, cell: (d) => (d.date ? fmtDate(d.date) : "—") },
        { k: "no", role: "number", label: "No.", v: (d) => d.no, cell: (d) => <>{d.no}{d.madeNo && <> <span className="tag" data-sheet-made={d.no} title="The sheet has no number: FinCom made this one">by FinCom</span></>}{d.madeHold && <> <span className="tag warn" data-sheet-made-hold={d.no}>{"To review: " + d.madeHold.text}</span></>}{d.note && <> <span className="tag">{d.note === "credit" ? "credit note" : "debit note"}</span></>}{d.itc && d.itc.available === false && <> <span className="tag warn" title={d.itc.why}>no ITC</span></>}</> },
        { k: "vt", label: "Posts as", v: (d) => SheetPost.vchName(d, st.side), cell: (d) => d.hold ? <><span className="tag warn" data-sheet-vt={d.no} data-sheet-hold="">{"To review: " + d.hold}</span>{" "}
            <select aria-label={"Edit type of " + d.no} data-edit-type={d.no} value="" onChange={(ev) => SheetPost.setKind(d, ev.target.value)}><option value="">Edit type…</option>
              <option value="invoice">{st.side === "sales" ? "Invoice" : "Bill"}</option><option value="credit">{st.side === "sales" ? "Credit Note" : "Debit Note (a return)"}</option>{st.side === "sales" && <option value="debit">Debit Note</option>}</select></> : <span data-sheet-vt={d.no}>{SheetPost.vchName(d, st.side)}</span> },
        { k: "party", role: "party", label: "Party", v: (d) => d.party || d.gstin, cell: (d) => <>{d.party || "—"}<div className="nr">{d.gstin || ""}</div></> },
        // (next-fix-sales-map-hsn) every HSN / SAC of the document, all its rows', when the sheet gives them
        ...(docs.some((d) => d.hsn) ? [{ k: "hsn", label: "HSN / SAC", v: (d) => hsnsOf(d), cell: (d) => <span data-sheet-hsn={d.no}>{hsnsOf(d) || "—"}</span> }] : []),
        { k: "taxable", role: "amount", label: "Taxable", cls: "n", v: (d) => num(d.taxable), cell: (d) => money2(d.taxable) },
        { k: "tax", label: "Tax", cls: "n", v: tax, sum: tax, cell: (d) => money2(tax(d)) },
        { k: "total", role: "amount", label: "Total", cls: "n", v: (d) => num(d.total), cell: (d) => money2(d.total) },
        { k: "chk", role: "status", label: "Check", v: (d) => (d.check && d.check.ok ? "adds up" : "does not add up"), cell: (d) => d.check && d.check.ok ? <span className="tag ok">adds up{d.check.roundOff ? " (round-off " + d.check.roundOff + ")" : ""}</span> : <span className="tag bad" title={d.check && d.check.text}>does not add up</span> },
      ]} />
    {st.side === "purchase" && <p style={{ marginTop: 10 }}><label className="chk"><span>Post as</span> <select aria-label="Post as" data-sheet-postas="" value={SheetPost.postAs()} onChange={(ev) => SheetPost.setPostAs(ev.target.value)}>
      <option value="Purchase">Purchase</option><option value="Journal">Journal</option></select></label>
      {st.postAsChanged && <span className="note" data-sheet-postas-note=""> This also changes it for bills of this client.</span>}</p>}
    <div className="row" style={{ gap: 8, marginTop: 12 }}>
      {add.length > 0 && <Button className="btn primary" data-sheet-add="" disabled={open.length > 0 || !add.length || !!dateBad} title={open.length ? "Answer the questions first" : dateBad || undefined} onClick={() => SheetImport.add()}>{"Add " + add.length + " to To review"}</Button>}
      <Button className="btn" onClick={() => SheetImport.close()}>Cancel</Button>
    </div>
  </section>;
}

// a party's statement: who the party is (FinCom's guess, by GSTIN, PAN or name; asked when unsure) and the period
function PartyStep({ st }) {
  const p = st.party || {}, rows = (st.stmt && st.stmt.rows) || [];
  return <section data-sheet-step="party">
    <p className="note" data-sheet-how={st.how}>{(st.fmtName ? "Format: " + st.fmtName + ". " : "") + (HOW[st.how] || "")}</p>
    <p className="note">{rows.length + " entries read; opening " + money(Math.abs(st.stmt.open)) + (st.stmt.open < 0 ? " Cr" : " Dr") + ", closing " + money(Math.abs(st.stmt.close)) + (st.stmt.close < 0 ? " Cr" : " Dr") + " (as the party writes it)."}</p>
    {p.sure ? <p data-recon-party-sure="">{"The party: " + st.ledger + " (by " + p.how + ")."}</p>
      : <p className="bk-alert" data-recon-party-ask="">{p.ledger ? "Is this " + p.ledger + "? FinCom matched it by name only: confirm it, or choose the ledger." : "Which ledger in the books is " + (p.name || "this party") + "?"}</p>}
    {st.prev && <p className="note" data-recon-prev="">{"Last reconciled up to " + fmtDate(st.prev.to) + ": its notes come along."}</p>}
    <div className="bk-form">
      <label><span>The party's ledger in the books</span><LedgerBox className="lgbox" value={st.ledger || ""} fk="reconLedger" data-recon-ledger="" placeholder="A ledger from the books" aria-label="The party's ledger"
        onCommit={(v) => { if (!exactLedger(v)) { toast("“" + v + "” is not a ledger in the books."); return false; } SheetImport.setParty("ledger", exactLedger(v)); return true; }} /></label>
      <label><span>From</span><input type="date" aria-label="From" value={st.from || ""} onChange={(ev) => SheetImport.setParty("from", ev.target.value)} /></label>
      <label><span>Up to</span><input type="date" aria-label="Up to" value={st.to || ""} onChange={(ev) => SheetImport.setParty("to", ev.target.value)} /></label>
    </div>
    <div className="row" style={{ gap: 8, marginTop: 12 }}>
      <Button className="btn primary" data-recon-go="" disabled={!st.ledger} onClick={() => SheetImport.reconcile()}>Reconcile</Button>
      <Button className="btn" onClick={() => SheetImport.close()}>Cancel</Button>
    </div>
  </section>;
}

// the reading's steps (UpProgress, the owner's look B) from where SheetImport.start is (st.upStep: open, read, lines,
// make, match); over: all ticked (end.ok) or stopped where it was with the reason (end.why)
const DOC = { sales: "invoices", purchase: "bills", vendor: "lines", customer: "lines" };
function sheetSteps(st, end) {
  const labels = ["File opened", "Reading " + (DOC[st.side] || "lines")].concat(st.side === "sales" || st.side === "purchase" ? ["Checking against Tally"] : []);
  const at = Math.min(labels.length - 1, { open: 0, match: 2 }[st.upStep] ?? 1), lines = st.upLines ? st.upLines + " line" + (st.upLines === 1 ? "" : "s") : "";
  const count = st.upStep === "make" ? lines + " · making the " + (DOC[st.side] || "lines") : lines;
  return labels.map((label, i) => {
    if ((end && end.ok) || i < at) return { label, state: "done", count: i === 1 ? lines : "" };
    if (i > at) return { label, state: "wait" };
    return end ? { label, state: "stop", why: end.why } : { label, state: "now", count: i === 1 ? count : "" };
  });
}
export default function SheetPanel() {
  const st = typeof SheetImport === "object" ? SheetImport.st() : null;
  if (!st) return null;
  const side = { sales: "Sales register", purchase: "Purchase register", vendor: "A vendor's statement", customer: "A customer's statement" }[st.side] || "Register";
  return <DetailDrawer kind="sheet" wide title={st.name} description={side}>
    <div className="sheet-panel" data-sheet-panel={st.side}>
      {/* the reading, in the one progress panel (UpProgress); a failure said in it, in plain words, with Close */}
      {st.busy && <UpProgress p={{ file: st.name, steps: sheetSteps(st), t0: st.t0 }} />}
      {st.step === "error" && <UpProgress p={{ file: st.name, steps: sheetSteps(st, { why: <span data-sheet-err="">{st.err}</span> }) }}>
        <div><Button className="btn" onClick={() => SheetImport.close()}>Close</Button></div></UpProgress>}
      {st.step === "check" && st.t0 && <UpProgress p={{ file: st.name, steps: sheetSteps(st, { ok: true }),
        result: [(st.docs || []).length + " " + DOC[st.side] + " read", (st.questions || []).length ? (st.questions || []).length + " to answer below" : "nothing to answer"].join(" · ") }} />}
      {/* FinCom's own format: its example row left out; or one like it read by matching, and why (never silent) */}
      {st.fincomNote && !st.busy && st.step !== "error" && <p className="note" data-fincom-note="">{st.fincomNote}</p>}
      {st.step === "map" && <MapStep st={st} />}
      {st.step === "check" && <CheckStep st={st} />}
      {st.step === "party" && <PartyStep st={st} />}
      {st.step === "done" && st.result && <section data-sheet-step="done">
        <p data-sheet-result="">{[st.result.added + " added to To review", st.result.held ? st.result.held + " held as duplicates" : "", st.result.again ? st.result.again + " already here, not added again" : "", st.result.fixed ? st.result.fixed + " held before, now put right" : ""].filter(Boolean).join(" · ")}</p>
        <Button className="btn primary" onClick={() => { SheetImport.close(); if (st.side === "sales") goState("review", "sales"); else goStep("review", "bills"); }}>Open To review</Button>
      </section>}
    </div>
  </DetailDrawer>;
}

// Client setup → Register formats: the formats FinCom has learnt for this client (and for the firm): rename, delete with a
// reason (kept), map again; and a register uploaded from here, also as a PDF table
function pickRegister(side) {
  let el = document.getElementById("sheetIn");
  if (!el) { el = document.createElement("input"); el.type = "file"; el.id = "sheetIn"; el.hidden = true; el.multiple = true; el.accept = ".xlsx,.xls,.csv,.json,.pdf"; document.body.appendChild(el); }
  el.onchange = () => { const files = Array.from(el.files || []); el.value = ""; if (files.length) { goStep("review", side === "sales" ? "sales" : "bills"); setTimeout(() => sheetStart(files, side, { asTable: true }), 50); } };
  el.click();
}
export function SheetFormats() {
  const [ready, setReady] = useState(typeof SheetImport === "object");
  useEffect(() => { if (!ready) registersLoad().then(() => setReady(true), () => {}); }, [ready]);
  if (!ready) return <Loading what="the register formats" />;
  const co = CO(), all = (co.sheetFormats || []).concat((S.firm && S.firm.sheetFormats) || []);
  const live = all.filter((f) => !f.deleted), gone = all.filter((f) => f.deleted);
  return <section data-sheet-formats="">
    <p className="note">A register uploaded on Purchase or Sales (Excel, CSV, a PDF table or JSON) in a format FinCom has not seen is read by FinCom's AI once; the columns you confirm are kept here, and every later sheet of that format is read by them, with no AI. The GST portal's GSTR-1 and GSTR-2B, and the marketplaces' reports, FinCom reads by its own rules.</p>
    <div className="row" style={{ gap: 8, margin: "8px 0 12px" }}>
      <Button className="btn small" data-sheet-pick="purchase" onClick={() => pickRegister("purchase")}>Read a purchase register</Button>
      <Button className="btn small" data-sheet-pick="sales" onClick={() => pickRegister("sales")}>Read a sales register</Button>
    </div>
    <p className="note" data-fincom-format="settings">{"FinCom’s own formats, read directly with no columns to match: "}<FormatLink kind="purchase">Purchase register</FormatLink>{" · "}<FormatLink kind="sales">Sales register</FormatLink>{" (Excel)."}</p>
    <ListTable name="sheetFormats" className="data" rows={live} rowKey={(f) => f.id} unit={["format", "formats"]} empty="No format learnt yet. Upload a register on Purchase or Sales."
      cols={[
        { k: "name", role: "party", label: "Format", v: (f) => f.name, cell: (f) => <input type="text" defaultValue={f.name} aria-label={"Name of " + f.name} data-sheet-rename={f.id} onBlur={(ev) => { if (ev.target.value.trim() && ev.target.value !== f.name) SheetImport.rename(f.id, ev.target.value.trim()); }} /> },
        { k: "side", label: "For", v: (f) => f.side, cell: (f) => (f.side === "sales" ? "Sales" : "Purchase") + (f.scope === "firm" ? " · every client" : "") },
        { k: "cols", label: "Columns read", v: (f) => Object.keys(f.map || {}).length, cell: (f) => Object.keys(f.map || {}).map((k) => (SheetFmt.fieldsFor(f.side).find((x) => x[0] === k) || [k, k])[1]).join(", ") },
        { k: "at", role: "date", label: "Saved", v: (f) => f.at, cell: (f) => fmtDateTime(f.at) + " · " + (f.by || "") },
        { k: "ac", role: "act", cell: (f) => <><button className="linkbtn" data-sheet-remap={f.id} onClick={() => SheetImport.remap(f.id)}>Map again</button>{" · "}<button className="linkbtn danger" data-sheet-delete={f.id} onClick={() => SheetImport.remove(f.id)}>Delete</button></> },
      ]} />
    {gone.length > 0 && <details style={{ marginTop: 10 }} data-sheet-deleted=""><summary className="note">{"Deleted (" + gone.length + ")"}</summary>
      <ul>{gone.map((f) => <li key={f.id} className="note">{f.name + ": " + (f.deleted.why || "") + " · " + (f.deleted.by || "") + ", " + fmtDateTime(f.deleted.at)}</li>)}</ul></details>}
  </section>;
}
