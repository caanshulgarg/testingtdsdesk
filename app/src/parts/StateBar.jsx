// The upload pages' shared pattern (upload-pages, 14-Oct-2026; the owner: "UI to upload bills, bank, sales is very wrong..
// it should be proper"). Purchase, Bank and Sales each show, under the page's title (whose one primary button is the
// page's Upload, top right):
//   1. StateBar: one row of states in the same words on every page (STATE_WORDS, src/js/02: To review · Ready to post ·
//      In Tally · Duplicates · Deleted; Errors, No entry and Ignored only while they have rows), one count each, from
//      the one function of the page (billStates / bankStates / salesStates), which counts the rows its table lists. The
//      guide to the page is a small "?" at the end of the row (it was "? How this tab works" at the top);
//   2. UploadLine (Purchase): the upload going on, inline ("Reading 3 of 5…"), each file the reader could not read as a
//      row with its reason and Retry, and when it is over one line ("Last upload 10:42 · 3 bills read") with the details
//      behind it;
//   3. the table of the state chosen, with the one filter bar; an empty state with one next step (EmptyNext).
import { Tabs } from "@/registry/components/tabs/tabs";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import tabs from "@/registry/components/tabs/tabs.module.css";
import HelpButton from "./HelpButton.jsx";
import Button from "./Button.jsx";
import { FinComNav } from "../nav.js";
import { newLook, NL_STATE } from "../newlook/flag.js";
// the reading queue's buttons (jobAction: src/js/99, kept out of legacy.js)
import "../../../src/js/99-bill-suppliers.js";

// the old step of each state, kept on the tab (data-step) for the pages that look for a step
const STEP = { review: "review", ready: "post", intally: "done" };
// Purchase: Ready to post, Errors and In Tally are Post to Tally's three lists (data-post-tab, as its tabs were)
const POST = { ready: "topost", errors: "errors", intally: "posted" };

// next-problem-tabs: "Didn't go through (n)" is its own file (parts/NotThrough.jsx), fetched when a posting page shows
let NT = null, ntAsk = 0;
const ntGet = () => { if (!NT && !ntAsk) { ntAsk = 1; import("./NotThrough.jsx").then((m) => { NT = m; render(); }, () => { ntAsk = 0; }); } return NT; };
const sendingOf = (id, page) => (id === "ready" && page !== "bills" && typeof postRegSending === "function" ? Math.min(postRegSending(page), 1e9) : 0);
export function StateBar() {
  const page = typeof uploadPage === "function" ? uploadPage() : "";
  if (!page) return null;
  const states = pageStates(page), nt = ntGet(), ntOn = !!nt && nt.ntOn(page);
  // Bank and Sales with nothing yet: the page is its empty state ("No bank statement yet"), with its one next step, and no
  // row of noughts; Purchase keeps its row (To review's empty state is under it)
  const help = <span className="statebar-help"><HelpButton page small /></span>;
  if (!states.length || (page !== "bills" && states.every(([, , n]) => !n) && !(nt && (ntOn || nt.ntCount(page))))) return <div className="sbar-band statebar-none" data-states={page} data-states-none="">{help}</div>;
  const now = pageState(page), bills = page === "bills", nl = newLook();
  return <div className="sbar-band"><nav className="sbar statebar" aria-label="Status" data-states={page} data-post-tabs={bills ? "" : undefined} data-bill-filters={bills ? "" : undefined}>
    <Tabs value={(!ntOn && now) || ""} onValueChange={() => {}} activationMode="manual"><TabsPrimitive.List aria-label="Status" className={tabs.list}>
      {states.map(([id, words, n]) => { const sn = sendingOf(id, page); return <TabsPrimitive.Trigger key={id} value={id} className={tabs.trigger + (id === "errors" ? " st-errors" : "")} data-state={id}
        data-step={STEP[id]} data-post-tab={bills ? POST[id] : undefined} onClick={() => FinComNav.go(() => { S.notThrough = null; goState(id, page); })}>
        {(nl && NL_STATE[id]) || words} <span className={"sbar-n" + (id === "errors" ? " attn" : "")} data-state-n="" data-step-n={STEP[id] ? "" : undefined} data-tab-n={bills && POST[id] ? "" : undefined}>{n - sn}</span>
        {/* next-fix-posted-marks: the Ready lines already on their way to Tally (src/js/98 postRegSending): listed here, not counted to post */}
        {sn > 0 && <span className="sbar-n" data-state-sending=""> · {sn} sending</span>}
      </TabsPrimitive.Trigger>; })}
      {nt && <nt.NotThroughTab page={page} className={tabs.trigger} nClass="sbar-n" />}
    </TabsPrimitive.List></Tabs>
    {help}
  </nav>{nt && <nt.NotThroughNote page={page} />}</div>;
}

// an empty list's one next step: "No bills to review · Upload bills"
// (ux wave 1: primary, the page's one next step: Purchase's Upload bills, as Sales' and Payroll's uploads)
export function EmptyNext({ what, act, label, note, primary }) {
  return <div className="empty-next" data-list-empty="" data-empty-next="">
    <b>{what}</b>{note && <span className="note">{note}</span>}
    {act && <Button className={"btn small" + (primary ? " primary" : "")} data-empty-act="" onClick={act}>{label}</Button>}
  </div>;
}

// BOOKS-15: Purchase's empty list under bills that could not be read (UploadLine's red rows) never says "No bills to
// review"; null when no bill failed
export function notReadEmpty() {
  const n = typeof uploadProgress === "function" ? uploadProgress().failed.length : 0;
  return n ? { what: "No other bills to review", note: n === 1 ? "The bill above was not read: Retry it, or Type it in." : "The " + n + " bills above were not read: Retry them, or Type them in." } : null;
}

const UP_WORD = { ok: "read", dup: "duplicate", bad: "not read", info: "sales" };
const UP_CLS = { ok: "ok", dup: "warn", bad: "bad", info: "" };
function openUploaded(l) {
  if (!l.open) return;
  const e = D().entries[l.open];
  if (!e) { toast("That bill is not on this computer yet."); return; }
  S.tab = "invoices"; S.filter = e.status; S.selected = l.open; S.reviewTable = false; render(); window.scrollTo(0, 0);
}

// Purchase: the upload going on, the files not read, and the last upload in one line
export function UploadLine() {
  if (typeof uploadPage !== "function" || uploadPage() !== "bills") return null;
  const p = uploadProgress(), last = S.lastUpload && S.lastUpload[S.coId];
  const failed = p.failed;
  if (!p.busy && !failed.length && !(last && last.lines.length)) return null;
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return <section className="upline" data-upload-line="" aria-live="polite">
    {p.busy > 0 && <div className="upline-row" data-upload-busy="">
      <span className="spinner" aria-hidden="true" />
      <b data-upload-progress="">{"Reading " + Math.min(p.total, p.done + 1) + " of " + p.total + "…"}</b>
      {p.now && <span className="note" data-upload-now="">{p.now.name + (p.now.msg ? " · " + p.now.msg : "")}</span>}
      <span className="upline-bar" aria-hidden="true"><i style={{ width: pct + "%" }} /></span>
    </div>}
    {failed.length > 0 && <ul className="upline-fails" data-upload-failed="">
      {failed.map((j) => <li key={j.id} data-failed-file={j.name}>
        <span className="tag bad">not read</span> <b>{j.name}</b> <span className="note" data-failed-why="">{j.msg || "no reason given"}</span>
        <span className="upline-acts">
          <Button className="btn small" data-retry-read="" onClick={() => jobAction("retry", j.id)}>Retry</Button>
          <button type="button" className="linkbtn" onClick={() => jobAction("type", j.id)}>Type it in</button>
        </span>
      </li>)}
    </ul>}
    {/* open when something did not go in as read (a duplicate, a file not read): the answer first */}
    {!p.busy && last && last.lines.length > 0 && <details className="upline-last" data-upload-result="" open={last.lines.some((l) => l.kind !== "ok")}>
      <summary><span data-upload-last="">{"Last upload " + fmtTime(last.at) + " · " + last.text}</span></summary>
      <ul>{last.lines.map((l, i) => <li key={i}><span className={"tag " + UP_CLS[l.kind]}>{UP_WORD[l.kind]}</span>{" " + l.name + ": " + l.text}
        {l.kind === "dup" && l.orig && <>{" · "}<button type="button" className="linkbtn" onClick={() => openUploaded({ open: l.orig })}>open the original</button></>}
        {l.open && <>{" · "}<button type="button" className="linkbtn" onClick={() => openUploaded(l)}>{l.kind === "dup" && l.orig ? "open the copy" : "open it"}</button></>}</li>)}</ul>
      <button type="button" className="linkbtn" onClick={() => { delete S.lastUpload[S.coId]; S.jobs = (S.jobs || []).filter((j) => !(j.cid === S.coId || j.target === S.coId) || ["waiting", "checking", "reading"].includes(j.status)); render(); }}>Clear</button>
    </details>}
  </section>;
}
