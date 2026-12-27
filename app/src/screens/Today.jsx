// Today: what needs doing, across every client. Was viewToday() in src/js/18.
// One set of count words everywhere (clean-up batch 1, 11-Oct-2026): To read · To review · Ready to post · Needs you, the
// same on Today, Clients, a client's Overview and the review table's status.
import ListTable from "../parts/ListTable.jsx";
import { canWrite } from "../parts/LookOnly.jsx";
import { DueLine } from "../parts/DueList.jsx";
import { AutoToday } from "../parts/AutoPost.jsx";
import { MeetToday } from "../calls/MeetLine.jsx";

// 24-Oct-2026 (next-tally-one-page): the clients not linked to Tally, as one small chip that opens the Tally page's list
// (where a company is added or linked: the one place); no names or links here
function NotLinkedLine() {
  const n = sortedCompanies().filter((c) => typeof tallyLinkOf === "function" && tallyLinkOf(c).state === "unlinked").length;
  if (!n) return null;
  return <div className="due-line due-quiet" data-not-linked-line={n}>
    <button type="button" className="tag tchip warn" data-not-linked-go="" onClick={() => { S.tallyFocus = ""; S.tallyGuide = {}; navHome("tally"); }}>{"◐ " + n + (n === 1 ? " client not linked to Tally" : " clients not linked to Tally")}</button>
  </div>;
}
import { Inbox, ReceiptText, Send, TriangleAlert } from "lucide-react";
import { lazy, Suspense } from "react";
import { newLook } from "../newlook/flag.js";
import { subUser, SubLine } from "../subusers/gate.js";
import { waitingLine, offFailedNow } from "../lib/bridgeOff.js";
// ux wave 2: postings waiting for Tally more than an hour, one line on Home (they waited for days with nothing said)
function WaitingTally() {
  const w = waitingLine();
  if (!w) return null;
  const since = typeof fmtDateTime === "function" ? fmtDateTime(w.since) : new Date(w.since).toLocaleString("en-IN");
  return <p className="bk-alert warn" data-home-waiting={w.n} role="status" style={{ margin: "0 0 12px" }}>
    {(w.n === 1 ? "1 entry" : w.n + " entries") + " waiting for Tally since " + since + ". They post by themselves once FinCom Bridge and Tally are on. "}
    <button type="button" className="linkbtn" data-home-waiting-go="" onClick={() => { S.tallyTab = "sent"; navHome("tally"); }}>See them</button></p>;
}
// next-fix-stuck-postings: postings FinCom's cloud failed after waiting over 6 hours for a FinCom Bridge that was off: one
// line a client (at most three), opening its Post to Tally › Errors, where each has Send again
function OffFailed() {
  const ls = offFailedNow().filter((g) => typeof CO === "function" && CO(g.cid));
  if (!ls.length) return null;
  return <>{ls.slice(0, 3).map((g) => <p key={g.cid} className="bk-alert bad" data-home-off-failed={g.cid} role="status" style={{ margin: "0 0 12px" }}>
    {(g.n === 1 ? "1 entry for " : g.n + " entries for ") + CO(g.cid).name + (g.n === 1 ? " was" : " were") + " not posted: " + (g.why || "Tally could not be reached for over 6 hours") + ". "}
    <button type="button" className="linkbtn" data-home-off-failed-go="" onClick={() => openCompany(g.cid).then(() => { S.postTabs = Object.assign({}, S.postTabs, { [g.cid]: "errors" }); goStep("post", "bills"); })}>See them and send again</button></p>)}
    {ls.length > 3 && <p className="note" data-home-off-failed-more="" style={{ margin: "0 0 12px" }}>{"And " + (ls.length - 3) + " more " + (ls.length - 3 === 1 ? "client" : "clients") + " with entries not posted: see each client’s Post to Tally."}</p>}</>;
}
// the new look: Needs you (the GST API warnings that were in Settings' Needs you)
const HomeNeeds = lazy(() => import("../newlook/HomeNeeds.jsx"));
// next-health: Getting started, a new firm's four steps (board 1), signed in to FinCom's cloud only; in a file of its own
const GettingStarted = lazy(() => import("../parts/GettingStarted.jsx"));
const cloudOn = () => typeof Cloud === "object" && Cloud.on();
const openAt = (cid, step) => openCompany(cid).then(() => goStep(step, "bills"));
const initials = (name) => String(name || "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// a figure in Arc's metric-card look, with its own accent and icon (arc-ui step 3; styles/arc-shell.css)
function Metric({ label, n, warn, onClick, tone, Icon }) {
  return <button className={"metric" + (warn && n ? " warn" : "")} data-tone={tone} onClick={onClick}><span>{label}</span><b>{n}</b>
    {Icon && <i className="dtile-chip" aria-hidden="true"><Icon width={16} height={16} strokeWidth={2} /></i>}</button>;
}

// (next-fix-popup, "No entry should remain silent") every client's entries not in Tally yet, with Fix now (lib/notInTally.js,
// fetched by the bell)
function NotInTally() {
  const gs = typeof window.fcNotInTallyGroups === "function" ? window.fcNotInTallyGroups() : [];
  if (!gs.length) return null;
  const n = gs.reduce((a, x) => a + x.n, 0), name = (cid) => ((S.companies || {})[cid] || {}).name || "A client";
  return <div className="note" data-home-notin={n} role="status" style={{ margin: "0 0 12px", padding: "10px 12px", border: "1px solid var(--border)", borderRadius: "var(--radius-panel, 10px)", background: "var(--surface, #fff)" }}>
    <b>{n === 1 ? "1 entry" : n + " entries"} not in Tally yet</b>
    <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{gs.map((x) => <li key={x.cid} data-home-notin-client={x.cid} style={{ margin: "2px 0" }}>
      {name(x.cid)}: {x.n} — {x.reasons.map(([k, m]) => (window.fcSubWords ? window.fcSubWords(k) : k) + " " + m).join(", ")}{" "}
      <button type="button" className="linkbtn" data-home-notin-fix={x.cid} onClick={() => window.fcNotInTallyGo(x.cid, x.page)}>Fix now</button></li>)}</ul>
  </div>;
}
export default function Today() {
  const cos = sortedCompanies();
  const rows = cos.map((c) => {
    const s = c.stats || {};
    return { c, read: docqCount(c.id), review: s.drafts || 0, post: s.waiting || 0, look: (s.dups || 0) + (s.check || 0) };
  }).sort((a, b) => (b.read + b.review + b.post + b.look) - (a.read + a.review + a.post + a.look));
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  // ux-wins (the review: three of the four figures looked like buttons and did nothing): a figure opens its list: the one
  // client that has such bills, at that step; else the Clients list, the most of them first (an order the person chose there is kept)
  const go = (k, ck, step) => () => { const w = rows.filter((r) => r[k]); if (w.length === 1) return openAt(w[0].c.id, step); if (!(S.listSort || {}).clients) S.listSort = { ...S.listSort, clients: { k: ck, dir: "desc" } }; navHome("clients"); };
  const cell = (r, key, step) => r[key]
    ? <button className="linkbtn tcell" onClick={() => openAt(r.c.id, step)}>{r[key]}</button>
    : <span className="muted">—</span>;
  // ux wave 1 (first-time audit): a firm with no client sees one start, not four 0s: the one primary button and the three
  // steps from a new client to its books (the words under it name the same button)
  const welcome = <section className="today" data-first-home="">
    <h2 style={{ margin: "0 0 6px" }}>Welcome to FinCom</h2>
    <p className="note" style={{ margin: "0 0 16px" }}>Three steps, and a client’s books come in from Tally by themselves.</p>
    <ol className="first-steps" data-first-steps="" style={{ display: "flex", flexWrap: "wrap", gap: 12, listStyle: "none", padding: 0, margin: "0 0 20px" }}>
      {[["Add client", "Its name and GSTIN."], ["Connect Tally", "Once, on the computer where TallyPrime runs."], ["Books come in", "FinCom reads them from Tally by itself."]].map(([t, d], i) =>
        <li key={t} data-first-step={i + 1} style={{ flex: "1 1 200px", padding: "12px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius-panel, 10px)", background: "var(--surface, #fff)" }}>
          <b>{i + 1 + ". " + t}</b><div className="note">{d}</div></li>)}
    </ol>
    {canWrite() && <button className="btn primary" data-first-add="" onClick={() => doAct("addCo")}>Add your first client</button>}
    <p className="note" data-list-empty="" style={{ margin: "10px 0 0" }}>No clients yet. Press Add your first client to start.</p>
  </section>;
  if (!rows.length) return cloudOn() && !subUser() ? <Suspense fallback={null}><GettingStarted alt={welcome} /></Suspense> : welcome;
  return (
    <section className="today">
      {/* sub-users: the firm's first steps (firm details, the bridge) are an Admin's */}
      {cloudOn() && !subUser() && <Suspense fallback={null}><GettingStarted /></Suspense>}
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: "0 0 12px" }}>What needs doing</h2>
        {canWrite() && <button className="btn small" onClick={() => doAct("addCo")}>Add client</button>}
      </div>
      {subUser() && <Suspense fallback={null}><SubLine where="today" /></Suspense>}
      {newLook() && <Suspense fallback={null}><HomeNeeds /></Suspense>}
      <NotInTally />
      <div className="metrics">
        <Metric label="To read" n={inboxTotal()} onClick={() => navHome("inbox")} tone="violet" Icon={Inbox} />
        <Metric label="To review" n={sum("review")} onClick={go("review", "drafts", "review")} tone="amber" Icon={ReceiptText} />
        <Metric label="Ready to post" n={sum("post")} onClick={go("post", "waiting", "post")} tone="indigo" Icon={Send} />
        <Metric label="Needs you" n={sum("look") + (newLook() && window.__nlFirmNeeds ? window.__nlFirmNeeds() : 0)} onClick={go("look", "check", "review")} warn tone="rose" Icon={TriangleAlert} />
      </div>
      <WaitingTally />
      <OffFailed />
      <AutoToday />
      <MeetToday />
      {<>
        {/* the one list table (spec K6) */}
        <ListTable name="today" className="data" rows={rows} rowKey={(r) => r.c.id} unit={["client", "clients"]}
          cols={[
            { k: "name", role: "party", label: "Client", v: (r) => r.c.name, cell: (r) => <><span className="today-co" data-initials={initials(r.c.name)}><button className="linkbtn" onClick={() => openAt(r.c.id, "review")}><b>{r.c.name}</b></button></span>{r.c.gstin && <> <span className="note today-gstin">{r.c.gstin}</span></>}</> },
            { k: "read", label: "To read", cls: "n", v: (r) => r.read, sum: true, fmt: String, cell: (r) => cell(r, "read", "collect") },
            { k: "review", label: "To review", cls: "n", v: (r) => r.review, sum: true, fmt: String, cell: (r) => cell(r, "review", "review") },
            { k: "post", label: "Ready to post", cls: "n", v: (r) => r.post, sum: true, fmt: String, cell: (r) => cell(r, "post", "post") },
            { k: "look", label: "Needs you", cls: "n", v: (r) => r.look, sum: true, fmt: String, cell: (r) => cell(r, "look", "review") },
          ]} />
        <p className="note" style={{ marginTop: 8 }}>Counts are as of each client’s last open here.</p>
        {/* round 46: the returns due are on the Compliance page; Today keeps one line */}
        <DueLine />
        <NotLinkedLine />
      </>}
    </section>
  );
}
