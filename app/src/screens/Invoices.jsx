// The purchase bills of the open client: the filters (to review, approved, no entry, duplicates), the list, and the
// chosen bill beside it. Was viewInvoices() in src/js/19; the bill itself is Bill.jsx.
import { useEffect } from "react";
import DocqPanel from "../parts/Docq.jsx";
import DropZone from "../parts/DropZone.jsx";
import ReadBadge from "../parts/ReadBadge.jsx";
import BillDetail from "./Bill.jsx";
import { EmptyNext, notReadEmpty } from "../parts/StateBar.jsx";
import QueueDone from "../parts/QueueDone.jsx";
import { AutoChip, AutoWhy, AutoFilter, apRows, apView } from "../parts/AutoPost.jsx";
import { useGrow } from "../parts/ListTable.jsx";
import FormatLink from "../parts/FormatLink.jsx";

function Tag({ e }) {
  if (S.reading[e.id]) return <span className="tag no">Reading…</span>;
  // next-fix-posted-marks: what FinCom's posting register says of an approved bill not marked posted (src/js/98)
  const rg = typeof postRegBill === "function" ? postRegBill(S.coId, e) : null;
  if (rg) return <><span className={"tag " + rg.old[0]} data-reg-state={rg.k} title={rg.line}>{rg.old[1]}</span>
    {rg.other && <> <button className="linkbtn" data-reg-other={e.id} onClick={(ev) => { ev.stopPropagation(); postRegOtherOk("bill", e.id); }}>Post it here</button></>}</>;
  if (e.status === "approved") return e.exportedAt ? <span className="tag stamp">Sent</span> : <span className="tag ok">TDS {money0(e.snapshot ? e.snapshot.tds : 0)}</span>;
  if (e.status === "rejected") return <span className="tag no">No entry</span>;
  if (e.status === "duplicate") return <span className="tag warn">Duplicate</span>;
  if (notReadYet(e)) return <span className="tag bad" title={"Not read yet: " + e.notRead.reason} data-notread="">Not read yet</span>;
  const c = compute(e);
  if (c.flags.some((x) => x.lvl !== "info") || c.missing.length) return <span className="tag warn">Check</span>;
  return c.tds ? <span className="tag ok">TDS {money0(c.tds)}</span> : <span className="tag no">No TDS</span>;
}

// an empty list says what to do next (spec K6, round 2)
const EMPTY = { draft: () => "No bills to review.",
  approved: () => "Nothing approved yet. Approve bills under To review; they wait here until they are posted to Tally.",
  duplicate: () => "No duplicates held. A bill uploaded twice waits here, so you can keep both or delete one.",
  deleted: () => "No deleted bills. A bill you delete waits here; open it to restore it.",
  rejected: () => "Nothing marked as no entry. Use No entry needed on a bill that should not go to Tally." };

export default function Invoices() {
  // next-fix-posted-marks: the posting register, fetched after the page is drawn (it marks the bills already in Tally)
  useEffect(() => { import("../../../src/js/98-post-register.js").then(() => postRegOn(S.coId), () => 0); }, [S.coId]);
  const d = D(), co = CO(), all = Object.values(d.entries);
  // Post automatically: "Posted automatically" shows the bills that went by themselves, whatever their state; "Waiting for
  // me" (the default) the tab as before, less those on their way by themselves (parts/AutoPost.jsx)
  const shown = (apView("bills") === "auto" ? apRows("bills", all.filter((e) => !billOld(e))) : apRows("bills", all.filter((e) => e.status === S.filter && !billOld(e)))).sort((a, b) => (S.filter === "draft" ? byDate(a, b) : byDate(b, a)));
  // the first bill in the list is chosen when none is (as before)
  if (!S.selected || !d.entries[S.selected]) S.selected = shown[0] ? shown[0].id : null;
  const cnt = (st) => all.filter((e) => e.status === st && !billOld(e)).length, drafts = cnt("draft");
  // next-fix-purchase-click (FINCOM-APP-STAGING-K): a list of more than 500 bills draws 300, and 300 more as the row under
  // them comes near (as the long tables do, parts/ListTable.jsx): each click on a bill drew every bill of the list again,
  // each with its TDS worked out (Tag: compute), 0.5-0.6 s at 4x with 1,500 bills to review
  const [grown, gref] = useGrow(shown.length, "bills:" + S.filter + ":" + apView("bills"), 300);
  // the chosen bill is always drawn (Next bill, a bill opened from the table): the list is drawn down to it
  const many = shown.length > 500 && typeof IntersectionObserver === "function", at = many ? shown.findIndex((e) => e.id === S.selected) : -1;
  const drawn = many ? shown.slice(0, Math.max(grown, at + 1)) : shown;
  const pick = (id) => {
    S.selected = id; render();
    if (window.innerWidth < 860) { const el = document.querySelector(".detail"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  return <>
    <DocqPanel cid={S.coId} />
    {S.filter === "draft" && <QueueDone />}
    <div className="desk">
      <div>
        {/* upload-pages: the count is the state bar's */}
        {drafts > 1 && S.filter === "draft" && <div className="row" style={{ margin: "8px 0 0" }}><button className="btn small" onClick={() => doAct("revTable")}>Review them in a table</button></div>}
        <div className="row" style={{ margin: "8px 0 0", justifyContent: "flex-end", gap: 8 }}>
          <FormatLink kind="purchase" className="btn small" />
          <button className="btn small" onClick={() => vrOpen()} title="Reconciliations → Vendors: a vendor’s statement against its ledger">Reconcile a vendor ledger</button>
        </div>
        <AutoFilter kind="bills" all={all} />
        {/* which bills: the one row of tabs at the top (To review · Post to Tally · In Tally · Duplicates · Deleted) */}
        {shown.length ? (
          <ul className="queue">
            {drawn.map((e) => (
              <li key={e.id}>
                <button aria-current={S.selected === e.id} onClick={() => pick(e.id)}>
                  <span className="v">{e.x.vendorName || e.fileName}</span>
                  <span className="a">{num(e.x.total) ? money0(e.x.total) : ""}</span>
                  <span className="m"><ReadBadge mode={e.readMode} /> {[e.x.invoiceNo, e.x.invoiceDate ? fmtDate(e.x.invoiceDate) : ""].filter(Boolean).join(", ") || e.fileName}</span>
                  <span className="t"><Tag e={e} /></span>
                  {(e.auto || e.autoHold || e.autoWhy) && <span className="m"><AutoChip x={e} inert /><AutoWhy x={e} co={co} /></span>}
                </button>
              </li>
            ))}
            {many && drawn.length < shown.length && <li ref={gref} data-lt-grow={shown.length - drawn.length} data-lt-n={drawn.length} aria-hidden="true" style={{ padding: 0, border: 0 }}><div /></li>}
          </ul>
        ) : S.filter === "draft" && !all.length ? (<>
          <DropZone mode="company" className="drop-empty" label={"Upload invoices for " + co.name}>
            <strong>No bills yet for {co.name}</strong><div className="note">Drop PDFs or photos here, or click to choose. Several at once is fine.</div>
          </DropZone>
          <p className="note" data-fincom-format="purchase" style={{ textAlign: "center" }}>A purchase register in Excel: <FormatLink kind="purchase" />, {"filled in and uploaded here, it is read directly, with no columns to match."}</p>
        </>) : S.filter === "draft" ? <EmptyNext {...(notReadEmpty() || { what: "No bills to review" })} act={() => doAct("uploadHere")} label="Upload bills" primary />
          : <p className="empty lt-empty" data-list-empty="">{(EMPTY[S.filter] || EMPTY.rejected)(co)}</p>}
      </div>
      <div>
        {S.selected ? <BillDetail id={S.selected} /> : <div className="detail"><section><p className="empty">Select an invoice to see its TDS draft.</p></section></div>}
      </div>
    </div>
  </>;
}
