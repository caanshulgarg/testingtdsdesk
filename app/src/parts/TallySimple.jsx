// The Tally page, made simpler (next-tally-simple2, 07-Nov-2026; the owner's approved "Tally simple page v4"), drawn by
// screens/Tally.jsx under its "Tally" title and Download FinCom Bridge, above Advanced (for support):
//   1. ONE connection card (Top): a dot, "Connected to Tally" or the real state, one muted line, How to connect (the six
//      steps under the card), Check again with its result; the bridge's wait and a stuck posting as one line in it
//   2. "Clients · N", the filters (next-tally-filters2: search, Filters, Sort, the state chips, Views) and ONE table:
//      Client · Tally company | State | In Tally | Masters | Entries | Last entry | Action. One main button a row, chosen by
//      its state; More ▾ opens one light row under it with the rest (see MoreRow)
//   3. the foot: "One main button per client. More ▾ opens the rest." and Advanced (for support)
// Before (next-tally-simple, 02-Nov-2026, "Tally — Yes or No"):
//   1. the header: "Tally", "N clients are fine. M need you.", Check Tally now (the day check of every client:
//      tally_check_request, the same as each client's "Check for changes in Tally"; a cloud without it: Update from Tally)
//   2. Connect a company to Tally (now the six steps of lib/connectSteps.js; audit 22-Nov-2026): steps that move on by themselves from real state (no bridge heard → 1, Download;
//      a bridge, nothing open that no client has → 2; a company open that no client has → 3, "Connect it to client X?";
//      just linked → 4). Small once every company is connected
//   3. the strip, once a company is connected: a company open in Tally that no client has, one click to connect it
//   4. the ONE table, its search and filters
//   5. the computers in one line (no names), Download FinCom Bridge when one is older
// The same links, reads and RPCs as before (linkTo, addNew in Pick, ChangePick, firstSync, tally_fill_request, the Day
// Book upload); nothing new is asked of the bridge or of Tally. No computer's name anywhere here.
import { Component, useEffect, useState } from "react";
import { linkTo, Pick, ChangePick, booksLoad, firstSync, syncPoll, openFromTally } from "./TallyCompanies.jsx";
import { checkAll, connSig, bridgesOf, NO_TALLY, rowsLast, placeOf, LEDN, ASKED_N, rowsFor, quickRows, openingsAll, openingsDecide, rupees, matches, headWords, ownState, localBridges, rescanLocal, lookOnce, aimLocal, LOCALB, YES, NO, NOTYET } from "../lib/tallySimple.js";
import { coKey, tallyDevs, pcRawOf, farLine } from "../lib/tallyState.js";
import { pcSay, pcCtx } from "../lib/pcLabels.js";
import { bridgeStopped as stopped0, bridgeBack as back0, stoppedWhere } from "../lib/bridgeStop.js";   // bridge 2.5.10: a bridge stopped, or back by itself
import { ledgersHeld, LED_N, ledBook, cloudLedgerCount, baseKey, stallWhy, companyRows, unlink, runPress, runWords, runSettle, runBusy, keepWaitWords, readOf } from "./TallyCompanies.jsx";
import { soonDraw } from "../lib/soonDraw.js";
import { MastersCell, EntriesCell, BringMasters, BringBooks, PullButtons, History, DayBookDrop, rangeWords, mastersOf, entriesOf, nowWatch } from "./TallyProgress.jsx";
import OlderEntries, { TurnOn, owner, TURN_FROM } from "./TallyFetch.jsx";
import { TellLine, TellPcs, tellRow } from "./TallyTell.jsx";   // Tally tell (migration 221): the one sentence a company, the computers' lines
import { PostingWait } from "./StuckJobs.jsx";
import { press, say, busyOf, saidOf, Said, useSaid, errWords, VIEW_ONLY } from "./TallyBtn.jsx";   // next-buttons: every click says what came of it
import { ackSnap } from "../lib/pickAck.js";
import { AllowSteps, AllowOpt } from "./LocalAllow.jsx";   // next-fix-local-allow: the browser's leave to reach this computer
import { askAllow, blocked, vk, BRIDGE } from "../lib/ownBridge.js";   // bridge 2.5.10: what the bridge said of it
// each connected client's ledger count from FinCom's cloud (tally_ledgers, counted; kept a minute), asked once a minute at most
export function countLedgers(rows) {
  rows.forEach((r) => {
    const bk = ledBook(r.cid);
    if (r.kind !== "client" || r.c.w !== YES || ASKED_N.has(r.cid) || !bk || (LEDN[r.cid] && LEDN[r.cid].book === bk.book && Date.now() - LEDN[r.cid].at < 300000)) return;
    ASKED_N.add(r.cid);
    Promise.resolve(cloudLedgerCount(r.cid, true)).then((n) => { if (n != null) { LEDN[r.cid] = { n, book: bk.book, at: Date.now() }; soonDraw(); } }, () => {}).finally(() => setTimeout(() => ASKED_N.delete(r.cid), 60000));
  });
}
import { rpc, missing, bookSum, askStatus, summary, bookFetch } from "./TallyFetch.jsx";
import { periodOf, daysOf } from "./TallyCheck.jsx";
import "./tallySimple.css";
// "Open in Tally right now?" with no FinCom Bridge reachable from this browser: Connect is the page's own local connect
// (Connect this computer: doConnect, its answer in OC.c), nothing new
import { OC, doConnect, Line } from "./TallyOneClick.jsx";
import { HERE } from "../lib/tallyConnect.js";
import { noAnswer, readWhere, followOn } from "../lib/readFollow.js";
import { connectSteps, LAPTOP, LAPTOP_HERE } from "../lib/connectSteps.js";
import { portHowWords } from "../lib/tallyPort.js";
// next-shrink-legacy: the methods this file calls that only screens use come with src/js/99-screen-parts.js, out of legacy.js
import "../../../src/js/99-screen-parts.js";

const shown = (n) => String(n || "").replace(/\s+/g, " ").trim();
// next-tally-words: a client named as its Tally company (case and spaces aside): the button says only "Link"
const sameName = (a, b) => !!shown(a) && shown(a).toLowerCase() === shown(b).toLowerCase();
export const canWrite = () => (S.account && S.account.me ? ["owner", "staff"].includes(S.account.me.role) : true);
// (the new look keeps its own, S.nlTsm, with the steps open unless hidden: the owner, 22-Nov-2026, "show the 6 steps")
const UI = () => { const nl = typeof window === "object" && window.FCNewLook && window.FCNewLook.on(), k = nl ? "nlTsm" : "tsm"; return (S[k] = S[k] || { filter: "all", q: "", open: !!nl, again: 0, check: 0 }); };
// a Check again's words, on the top line too: for 3 minutes, and only while the connection is as they saw it
const keepSaid = (w) => { UI().said = { w, at: Date.now(), sig: connSig() }; };
const saidNow = () => { const x = UI().said; return x && x.w && Date.now() - x.at < 180000 && x.sig === connSig() ? x.w : ""; };
const set = (p) => { Object.assign(UI(), p); render(); };
const GUIDE_MS = 15 * 60000;

// ---------- Check Tally now: each connected client's day check (this financial year so far, never before its books
// start), as its own "Check for changes in Tally" asks it; the computers are woken and read again first
const CHK = { busy: false };
export async function checkTallyNow(rows, checkAgain) {
  if (CHK.busy) return;
  CHK.busy = true; set({ check: Date.now() });
  try {
    try { await checkAgain(); } catch (e) { /* the reads say why */ }
    const cs = rows.filter((r) => r.kind === "client" && r.c.w === YES), books = summary(true) || [];
    let n = 0, fallback = false, bad = 0, err = null;
    for (const r of cs) {
      const b = bookSum(r.cid) || books.find((x) => x.client === r.cid);
      if (!b && !fallback) continue;
      try {
        if (fallback) throw new Error("PGRST202");
        const [a, z] = periodOf("fy", "", "", b.from);
        const x = await rpc("tally_check_request", { p_client: r.cid, p_from: a, p_to: z });
        if (!(x && x.ok === false)) n++; else bad++;
      } catch (e) {
        // the day check is not in this cloud: Update from Tally (tally_want_update), as each client's own button
        if (missing(e)) { fallback = true; try { await TCloud.rpc("tally_want_update", { p_client: r.cid }); n++; } catch (e2) { bad++; err = e2; } }
        else { bad++; err = e; }
      }
    }
    askStatus(true);
    // next-buttons: the result beside the button too (a toast goes), and the clients FinCom could not ask
    const w = (n ? (fallback ? "The Tally computer is asked to update " : "Checking ") + n + (n === 1 ? " client" : " clients") + (fallback ? " now." : " against Tally.") : bad ? "" : "Tally checked: nothing to compare yet: no linked client has books in FinCom yet.")
      + (bad ? (n ? " " : "") + nOfW(bad, "client was", "clients were") + " not asked: " + (err ? errWords(err) : "FinCom did not take it. Try again in a minute.") : "");
    say("checkall", w, !!bad && !n); toast(w);
  } catch (e) { say("checkall", errWords(e), true); }
  finally { CHK.busy = false; render(); }
}
function checking() {
  if (CHK.busy) return true;
  const at = UI().check;
  return !!at && (askStatus() || []).some((k) => k.state !== "done" && Date.parse(k.at) >= at - 60000);
}

// ---------- Connect Tally: the six live steps for THIS browser's own Windows login (next-tally-connect-steps; the
// owner: "all 6 steps are not visible anywhere"; lib/connectSteps.js holds the steps and their words). Each step ticks by
// itself from what the page already reads (the beats every 30 s, the look on 127.0.0.1, the rows); only the first step
// not done says what to do, with its one button; Check again asks now. All done: one small line. A laptop (no bridge
// here): where to do the steps, with the firm's state
const TICK = <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
// one click: the company to the client (the same link as everywhere: linkTo, its first sync started)
// next-buttons: the link's result beside the button (linked, or why not); a second click while it links does nothing
export const linkWords = (ok, co, company) => ok ? "Linked " + co.name + " to “" + shown(company) + "”. Its masters come from Tally now."
  : ok === false ? { text: "Not linked: " + String((typeof TCloud === "object" && TCloud.linkErr) || "FinCom did not take it. Try again in a minute.").replace(/[.\s]+$/, "") + ".", bad: true } : "";
export function ConnectBtn({ r, co, label, hook, primary = true }) {
  useSaid();
  const k = "link:" + co.id + ":" + coKey(r.company), busy = busyOf(k);
  if (!canWrite()) return <span className="note">A member of the firm who may make changes links it.</span>;
  return <><button type="button" className={"btn" + (primary ? " primary" : "")} {...hook} disabled={busy}
    onClick={() => press(k, async () => { if (typeof TCloud === "object") TCloud.linkErr = ""; return linkWords(await linkTo(r, co), co, r.company); }, 60000)}>{busy ? "Linking…" : label}</button>
    <Said k={k} hook="link" /></>;
}
const STATE_WORD = { done: "Done", now: "Do this now", later: "Later" };
function Guide({ cs, collapsed, forced, asked, connectPanel, download, checkAgain, here = null }) {
  const ui = UI(), [ck, setCk] = useState(false), [pick, setPick] = useState(false), [said, setSaid] = useState("");
  // (the words also on the top line: connected, the steps fold away)
  const again = () => { setCk(true); setSaid(""); checkAll(checkAgain).then((w) => { setSaid(w); keepSaid(w); }).finally(() => { setCk(false); render(); }); };
  // the card's own look (TallyOneClick useHereProbe, every 2 minutes) found this login's bridge: the page's look follows
  // (once for each bridge it finds, and only a 2.5.3 one saying it is this session's: never a look that starts another look)
  useEffect(() => { const A = HERE.lastAny, m = A && A.h && A.h.mine, k = m ? String(m.bridgeId || m.port || "") : "";
    if (cs.now && cs.now.n === 1 && m && m.sameSession === true && k && k !== Guide.seen && !(localBridges() || []).some((x) => x && x.sameSession === true)) { Guide.seen = k; rescanLocal(); } });
  // ux-wins (13-Nov-2026, the review: Check again twice in a row of the page): the top card's Check again is the page's
  // one; this card keeps its own link only where it stands alone (a laptop, the steps not worked out), and says what a
  // check found either way
  const saidNote = said && !ck ? <span className="tsm-note" data-checked="" role="status">{said}</span> : null;
  const recheck = cs.mode === "login" ? saidNote : <><button type="button" className="linkbtn" data-tsm-recheck="" disabled={ck} onClick={again}>{ck ? "Checking…" : "Check again"}</button>{saidNote}</>;
  const another = <div className="tsm-now" data-tsm-another=""><div className="tsm-now-text">On another computer: download FinCom Bridge there and run it where TallyPrime runs. Its own six steps show there.</div>
    <span className="tsm-now-act">{download}</span></div>;
  if (cs.mode === "laptop") return <section className="tsm-card tsm-guide tsm-guide-small" aria-label="Connect Tally" data-tsm-guide="laptop" data-tsm-forced={forced ? "" : undefined}>
    <div className="tsm-guide-top"><b className="tsm-guide-title">Connect Tally</b><span className="tsm-guide-links">{recheck}
      <button type="button" className="linkbtn" data-tsm-show="" aria-expanded={!!ui.open} onClick={() => set({ open: !ui.open })}>{ui.open ? "Hide the steps" : "Show the steps"}</button></span></div>
    <div className="tsm-now-text" data-tsm-laptop="">{LAPTOP}</div>
    <div className="tsm-note" data-tsm-laptop-here="">{LAPTOP_HERE}</div>
    {/* next-tally-page-redesign (the owner: "I can't see the bridge download button"): the Download right here, not only once the steps are opened */}
    {!forced && <div className="tsm-now-act" data-tsm-laptop-dl="">{download}</div>}
    {forced && another}
    {/* (asked to set up here: this may be the Tally computer, its bridge not installed in this login yet) */}
    {(forced || asked) && connectPanel && <div className="tsm-guide-panel" data-tsm-panel="">{connectPanel}</div>}
    {(ui.open || forced) && <ol className="tsm-steps" data-tsm-titles="">{cs.steps.map((s) => <li key={s.n} className="tsm-step" data-tsm-step={s.n}>
      <div className="tsm-step-top"><span className="tsm-mark" aria-hidden="true">{s.n}</span><span className="tsm-step-title">{s.title}</span></div></li>)}</ol>}
  </section>;
  // (the steps could not be worked out this time: a neutral line, never "all done"; the next drawing tries again)
  if (cs.mode === "error") return <section className="tsm-card tsm-guide tsm-guide-small" aria-label="Connect Tally" data-tsm-guide="error">
    <div className="tsm-guide-top"><b>Connect Tally</b><span className="tsm-note">The steps could not be worked out just now.</span><span className="tsm-guide-links">{recheck}</span></div></section>;
  const now = cs.now, who = "This computer";   // (ux wave 1: never a Windows login on the page)
  // bridge 2.5.16: "Tally port not saved": the port, the way to keep it in Tally, Copy port and Check it works
  const ns = cs.notSaved, notSaved = ns ? <div className="tsm-note warn" data-tsm-notsaved={ns.port} role="status">
    {"Tally port not saved: port " + ns.port + " works until Tally restarts. To keep it: " + portHowWords(ns.port)}
    <span className="tsm-now-act"><button type="button" className="linkbtn" data-tsm-port-copy={ns.port} onClick={() => (navigator.clipboard ? navigator.clipboard.writeText(String(ns.port)) : Promise.reject()).then(() => toast("Port " + ns.port + " copied."), () => toast("Could not copy; type " + ns.port + ".", {sticky: false}))}>Copy port</button>
      <button type="button" className="btn" data-tsm-go="verify" disabled={ck} onClick={again}>{ck ? "Checking…" : "Check it works"}</button></span></div> : null;
  if (collapsed) return <section className="tsm-card tsm-guide tsm-guide-small" aria-label="Connect Tally" data-tsm-guide="done" data-tsm-collapsed="" data-tsm-login={cs.login || undefined}>
    <div className="tsm-guide-top"><b>{"Connect Tally · " + who + " · all 6 steps done ✓"}</b>
      <span className="tsm-guide-links">{recheck}<button type="button" className="linkbtn" data-tsm-show="" onClick={() => set({ open: true })}>Show the steps</button></span></div>{notSaved}{here}</section>;
  const a = now && now.act;
  // review of round 5 (causes low 1, states low 4): the browser's leave (step 1 blocked or ask) has one action, Allow or
  // Check again; a Download only on its own line below, while this browser does not know its bridge is installed
  const leave = !!now && now.n === 1 && (now.hook === "blocked" || now.hook === "ask");
  let btn = null;
  if (a && a.kind === "download") btn = download;
  else if (a && a.kind === "link" && canWrite()) btn = a.co ? <ConnectBtn r={a.r} co={a.co} label="Link" hook={{ "data-tsm-go": "connect", "data-tsm-go-client": a.co.id }} />
    : <button type="button" className="btn primary" data-tsm-go="choose" onClick={() => setPick(!pick)} aria-expanded={pick}>Choose the client</button>;
  // (still looking for this login's bridge: the Download stays in reach meanwhile)
  else if (now && now.n === 1 && now.hook === "checking") btn = download;
  else if (a && a.kind === "rekey") btn = <button type="button" className="btn primary" data-tsm-go="rekey" disabled={OC.busy === "c"} onClick={() => { doConnect(true).finally(again); }}>{OC.busy === "c" ? "Connecting…" : "Connect this computer"}</button>;
  // next-fix-local-allow: the browser asks the person itself (one press); no Download while FinCom's cloud hears the firm's bridges
  // (review of round 0, M1: one look at a time; the steps by hand when the browser showed no box)
  else if (a && a.kind === "allow") btn = <><button type="button" className="btn primary" data-tsm-go="allow" disabled={!!LOCALB.busy} onClick={() => { askAllow(); render(); setTimeout(render, 1600); }}>{LOCALB.busy ? "Asking…" : "Allow"}</button></>;
  else if (a && a.kind === "check") btn = <>{now.n === 1 && !leave && !now.noDl && download}<button type="button" className={"btn" + (now.n === 1 ? "" : " primary")} data-tsm-go="check" disabled={ck} onClick={again}>{ck ? "Checking…" : "Check again"}</button></>;
  const copy = a && a.free ? <button type="button" className="linkbtn" data-tsm-port-copy={a.free} onClick={() => (navigator.clipboard ? navigator.clipboard.writeText(String(a.free)) : Promise.reject()).then(() => toast("Port " + a.free + " copied."), () => toast("Could not copy; type " + a.free + ".", {sticky: false}))}>{"Copy " + a.free}</button> : null;
  // (the step to do now says what to do inside its own row, as the approved design)
  const nowBlock = now && <div className="tsm-now">
      <div className="tsm-now-text" data-tsm-now={now.n} data-tsm-now-hook={now.hook || undefined}>{"Step " + now.n + ": " + now.say}{(now.hook === "blocked" || (now.hook === "ask" && LOCALB.noBox)) && <AllowSteps card />}</div>
      {(btn || copy) && <span className="tsm-now-act">{btn}{copy}</span>}
      {leave && !now.noDl && <div className="tsm-note" data-tsm-dl-alt="">If FinCom Bridge is not installed on this computer: {download}</div>}
      {a && a.kind === "link" && a.co && canWrite() && !pick && <button type="button" className="linkbtn" data-tsm-go-choose="" onClick={() => setPick(true)}>Choose another client</button>}
      {/* next-fix-steps-exact: this browser reaches no bridge of its own; what each Windows login's bridge told FinCom's cloud */}
      {/* next-fix-local-allow: folded, for support */}
      {/* (review of round 3, L6: folded only on the browser's-leave step 1; other steps as before) */}
      {now.heard && now.heard.length > 0 && (() => { const list = <div className="tsm-note" data-tsm-cloud-heard=""><div>What FinCom Bridge in each Windows login told FinCom in the last 3 minutes:</div>
        <ul className="tsm-heard" data-tsm-cloud-knows="">{now.heard.map((g) => g.lines.map((x) => <li key={g.pc + "|" + x.user}>{x.who + ": " + x.say}</li>))}</ul></div>;
        return ["blocked", "ask"].includes(now.hook) ? <details className="tsm-more" data-tsm-more=""><summary className="linkbtn">More (for support)</summary>{list}</details> : list; })()}
    </div>;
  return <section className="tsm-card tsm-guide" aria-label="Connect Tally" data-tsm-guide={now ? now.n : "done"} data-tsm-hook={now ? now.hook || undefined : undefined} data-tsm-login={cs.login || undefined} data-tsm-forced={forced ? "" : undefined}>
    <div className="tsm-guide-top"><b className="tsm-guide-title">Connect Tally</b><span className="tsm-note" data-tsm-who="">{who}</span>
      <span className="tsm-guide-links">{recheck}
        {forced ? <button type="button" className="linkbtn" data-tsm-back="" onClick={() => { S.tallyGuide = {}; set({ again: 0 }); }}>Back</button> : null}
        {ui.open && !now && <button type="button" className="linkbtn" data-tsm-hide="" onClick={() => set({ open: false })}>Hide the steps</button>}</span></div>
    <ol className="tsm-steps">{cs.steps.map((s) => <li key={s.n} className={"tsm-step " + s.state} data-tsm-step={s.n} data-tsm-step-key={s.key} data-tsm-state={s.state}
      data-now={s.state === "now" ? "" : undefined} data-done={s.state === "done" ? "" : undefined} aria-current={s.state === "now" ? "step" : undefined}>
      <div className="tsm-step-top"><span className="tsm-mark" aria-hidden="true">{s.state === "done" ? TICK : s.n}</span><span className="tsm-step-title">{s.title}</span></div>
      <div className="tsm-step-text">{s.state === "done" ? (s.doneSay || STATE_WORD.done) + " ✓" : STATE_WORD[s.state]}</div>
      {/* ux-wins: no Download under a step 1 that is done (it is under Advanced, and "Connect another computer" brings
          its own), unless a newer bridge is ready ("Download it to update": the button is right there); the step to do
          now has it below */}
      {s.n === 1 && s.state === "done" && s.hook === "older" && <div className="tsm-step-dl" data-tsm-step-dl="">{download}</div>}
      {s.state === "now" && nowBlock}</li>)}</ol>
    {a && a.kind === "link" && canWrite() && pick && <div className="tsm-pick" data-tsm-guide-pick=""><Pick r={a.r} co={null} pre="" onClose={() => setPick(false)} /></div>}
    {/* Set up again / another computer (openConnectTally(1)): the one Download for that other login */}
    {forced && !(now && now.n === 1) && another}
    {now && now.n === 1 && connectPanel && !["blocked", "ask", "refused", "nobeat"].includes(now.hook) && <div className="tsm-guide-panel" data-tsm-panel="">{connectPanel}</div>}
    {notSaved}
    {here}
  </section>;
}

// ---------- the strip: a company open in Tally that no client has, one click (once a company is connected)
function Strip({ r, best, more }) {
  const [pick, setPick] = useState(false);
  return <section className="tsm-strip" aria-label="New company found in Tally" data-tsm-strip={r.company}>
    <div className="tsm-strip-words"><b>Open in your Tally now:</b>{" “" + shown(r.company) + "”, not linked yet"}
      {more > 0 && <span className="note">{" (and " + more + " more in the list below)"}</span>}</div>
    {canWrite() && <div className="tsm-strip-acts">
      {best && <ConnectBtn r={r} co={best} label={sameName(best.name, r.company) ? "Link" : "Link to client “" + best.name + "”"} hook={{ "data-tsm-strip-connect": best.id }} />}
      {!pick && <button type="button" className={best ? "linkbtn" : "btn primary"} data-tsm-strip-choose="" onClick={() => setPick(true)}>{best ? "Link to another client" : "Link to a client"}</button>}</div>}
    {pick && <div className="tsm-pick" data-tsm-strip-pick=""><Pick r={r} co={null} pre="" onClose={() => setPick(false)} /></div>}
  </section>;
}

// ---------- next-tally-basics (06-Nov-2026; the owner: "I can't even tell how many Tallys are open, which ones, and where
// and how to connect or link each one. If a company is already a client and Tally hasn't connected, there should be a
// button to tell it to connect again"). ONE panel under the steps, from THIS login's own Tally only (ownState: its own
// bridge's sessions, else its own beat; never another login's): each Tally running here with its port and state, the
// companies open in it (linked: the client, Reading / Up to date, Update from Tally; a client matches: Connect; none: Link), and
// the clients linked but not connected now, each with Connect again (the shared look and the steps' Check again, then
// what is missing in plain words and the step that is stuck; the company open under a close name: link to it). The
// strip it replaces said only the first company not linked. Nothing new is polled or asked of the bridge or Tally.
// {tallys: [{port, ok, state, names}], unknown: [names]}: this login's own sessions (another login's, skipped, never), the
// ones that answer and the ones running that do not (connection off, not answering, …; a port nothing listens on is no
// Tally); each company under the Tally whose port its bridge names, else under the one Tally that answers, else under
// "port not known" (an older bridge that names no port: never said "connected")
const lc = (v) => String(v || "").trim().toLowerCase();
const SESS_STATE = { "connection off": "connection off", "not answering": "not answering", "owner unknown": "run as administrator", busy: "busy" };
export function ownTallys(own) {
  const here = own && own.from === "here" && typeof Bridge === "object" ? Bridge.st || {} : null, b = (own && own.own && own.own.beat) || {};
  // (another program on a port, another login's or bridge's, or a Tally whose owner is unknown: not this login's Tally;
  // the list of lib/tallySimple.js ownConnOff)
  const all = [].concat((here && here.sessions && here.sessions.length ? here.sessions : b.ports) || [])
    .filter((p) => p && !p.skipped && p.mine !== false && Number(p.port) > 0 && !["not tally", "another user", "another bridge", "owner unknown"].includes(lc(p.reason)));
  // the bridge says a Tally whose connection is off by the beat's tallyWhy, its own port's reason "closed": that port is
  // this login's Tally with its connection off
  const why = lc((here && here.tallyWhy) || b.tallyWhy), tp = Number((here && here.tallyPort) || b.tallyPort) || 0;
  // bridge 2.5.11: its details name the port this login's Tally should take (tallyOff.want): that one, however many are
  // closed. Review 10: the local status when it is there (an answer of this login's bridge now), else only a beat heard
  // in the last 3 minutes: never a row from a stale beat
  const live = !!here && here.tallyWhy != null, beatNow = !!b.at && Date.now() - Date.parse(b.at) < 3 * 60000;
  const tf = live ? here.tallyOff : beatNow ? b.tallyOff : null, fp = tf && typeof tf === "object" ? Number(tf.want) || 0 : 0;
  const offAt = (p) => !p.ok && (fp ? Number(p.port) === fp : why === "connection off" && (tp ? Number(p.port) === tp : all.filter((x) => !x.ok).length === 1));
  const ses = all.filter((p) => p.ok || offAt(p) || !(/^closed$|^$/.test(lc(p.reason || p.state || "")) || /nothing listens/i.test(String(p.error || ""))));
  const items = here ? [].concat(here.open || []).filter((o) => o && o.mine !== false) : [], oks = ses.filter((s) => s.ok);
  const by = new Map(), out = [], unknown = [];
  [...((own && own.names) || new Map()).values()].forEach((n) => { const it = items.find((o) => coKey(o.name) === coKey(n));
    const p0 = it && Number(it.port), p = p0 && ses.some((x) => Number(x.port) === p0) ? p0 : oks.length === 1 ? Number(oks[0].port) : 0;
    if (p) by.set(p, (by.get(p) || []).concat(n)); else unknown.push(n); });
  ses.forEach((x) => { const p = Number(x.port); if (out.some((t) => t.port === p)) return;
    out.push({ port: p, ok: !!x.ok, state: x.ok ? "connected" : offAt(x) ? "connection off" : SESS_STATE[lc(x.reason || x.state)] || "not answering", names: by.get(p) || [] }); });
  // (its port not among this login's own, e.g. another login's Tally holds it: this login's Tally is shown all the same)
  if (fp && !out.some((t) => t.port === fp)) out.push({ port: fp, ok: false, state: "connection off", names: [] });
  return { tallys: out, unknown };
}
if (typeof window === "object") window.FCOwnTallys = ownTallys;   // (the tests)
const STATE_OF = { clash: "port taken", reopen: "connection set, not on yet", notanswering: "not answering", admin: "run as administrator" };
const nOfW = (n, one, many) => n + " " + (n === 1 ? one : many);

// ---------- next-tally-table (04-Nov-2026): the table is never lost to another part. Each part of the page is drawn on its
// own: one that fails shows nothing (the header, the strip, the guided box, the computers) or, for the table, the clients
// with their Tally company from what is already here; the error goes to the console and Sentry, and the next drawing
// tries again
let DRAWN = 0;
const TOLD = new Set();
class Part extends Component {
  constructor(p) { super(p); this.state = { e: null }; }
  static getDerivedStateFromError(e) { return { e }; }
  componentDidCatch(e) {
    // (told once a part for the page: it is tried again at every drawing)
    try { console.error("[FinCom] the Tally page's " + this.props.name + " could not be drawn:", e); if (!TOLD.has(this.props.name) && typeof window.__fincomReport === "function") { TOLD.add(this.props.name); window.__fincomReport(e, "the Tally page's " + this.props.name); } } catch (x) { /* */ }
  }
  componentDidUpdate(p) { if (this.state.e && p.v !== this.props.v) this.setState({ e: null }); }
  render() { return this.state.e ? (this.props.fallback ? this.props.fallback() : null) : this.props.children; }
}
// the table when its own drawing failed: every client and its Tally company, nothing else
function PlainTable() {
  let rows = []; try { rows = quickRows({}); } catch (e) { rows = []; }
  return <section className="tsm-card tsm-table" aria-label="Clients" data-tsm-table="" data-tsm-plain="" data-tsm-n={rows.length}>
    <div className="tsm-scroll"><table className="tsm-grid nocards"><thead><tr><th>Client</th><th>Linked to Tally?</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key} className="tsm-tr" data-tsm-row={r.client} data-tsm-kind="client"><td className="tsm-td tsm-client" data-label="Client">{r.client}</td><Cell k="c" label="Linked to Tally?" x={r.c} /></tr>)}</tbody></table></div>
  </section>;
}
// the firm's clients not read from FinCom's cloud yet in this tab (its first sync, Cloud.st.lastSync): never "No client yet"
// while they are on their way
const reading = () => typeof Cloud === "object" && Cloud.on && Cloud.on() && !(Cloud.st && Cloud.st.lastSync);
const readingWords = () => (Cloud.st && Cloud.st.error ? "FinCom’s cloud did not answer (" + String(Cloud.st.error).slice(0, 120) + "). Your clients show here as soon as it does. "
  : "Reading your clients from FinCom’s cloud… ");

// ---------- the table
const CLS = { [YES]: "yes", [NO]: "no", [NOTYET]: "notyet" };
function Word({ w }) { return <span className={"tsm-word " + (CLS[w] || "dash")} data-tsm-word={w}>{w}</span>; }
function Cell({ k, label, x, children }) {
  return <td className="tsm-td" data-tsm-col={k} data-label={label}><Word w={x.w} />{x.note && <div className="tsm-note" data-tsm-note="">{x.note}</div>}{children}</td>;
}
// Bring missing days (tally_fill_request): asked, with what happens and when; at once when no Tally can answer (never a
// silent queue: next-link-follow); a day already brought in the last 6 hours is not asked again (queued 0: said so); no
// Tally computer starts on it in 2 minutes: "Not started: <why>" (Said's watch: the fill's days done, or none waiting)
const fillNow = (cid, r) => { const b = bookSum(cid); return (b ? (bookFetch(cid, b.book) || {}).fill : null) || (r && r.fill) || null; };
async function bringDays(row, a) {
  const f0 = fillNow(row.cid), acks = ackSnap((bookSum(row.cid) || {}).book, ["fill", "check"]);
  const r = await rpc("tally_fill_request", { p_client: row.cid, p_days: daysOf(a.need) });
  askStatus(true);
  if (r && r.ok === false) return { text: "Not asked: " + String(r.error || "FinCom did not take it").replace(/[.\s]+$/, "") + ".", bad: true };
  const q = r && r.queued != null ? Number(r.queued) : -1, na = noAnswer(row.company);
  if (q === 0) return "Nothing new to ask: these days were brought from Tally in the last 6 hours.";
  if (na) return { text: "Queued. " + na, bad: true };
  // (started: more of the fill's days done than when asked; the fill counts the last day's fills, earlier ones too, so the
  // count the cloud gave with this answer, else the one before the press, is the base)
  // (a day Tally could not send is marked for a Day Book upload: handled, said as such, never "Not started")
  const b0 = (r && r.fill) || f0 || {}, base = Number(b0.done) || 0, up0 = Number(b0.upload) || 0;
  const fill = () => { const f = fillNow(row.cid); return !!f && (Number(f.done) > base || Number(f.upload) > up0); };
  const words = () => { const f = fillNow(row.cid) || {}, up = (Number(f.upload) || 0) - up0;
    return up > 0 ? "Tally did not send " + nOfW(up, "day", "days") + " yet: FinCom asks again by itself." + (Number(f.done) > base ? " The rest are coming in from Tally now." : "")
      : "Bringing the missing days from Tally now."; };
  return { text: "Asked: FinCom brings " + (q > 0 ? nOfW(q, "missing day", "missing days") : "the missing days") + " from Tally within a few minutes.",
    watch: { started: fill, cid: row.cid, company: row.company, startedText: words, acks } };
}
function Act({ row, main = false }) {
  useSaid();
  const [pick, setPick] = useState(false), a = row.act, fk = "fill:" + row.cid;
  if (!a) return null;
  if (!canWrite()) return null;
  let btn;
  if (a.kind === "connect") btn = <ConnectBtn r={row.r} co={row.co} label="Link" hook={{ "data-tsm-act": "connect" }} />;
  else if (a.kind === "choose" && row.best && !row.ask) btn = <ConnectBtn r={row.r} co={row.best} label="Link" hook={{ "data-tsm-act": "connect", "data-tsm-act-client": row.best.id }} />;
  else if (a.kind === "choose" || a.kind === "pickco") btn = <button type="button" className="btn primary" data-tsm-act={a.kind} onClick={() => setPick(!pick)} aria-expanded={pick}>{a.label}</button>;
  else if (a.kind === "upload") btn = <button type="button" className={"btn primary" + (main ? " tpt-btn" : "")} data-tsm-act="upload" data-tpt-main={main ? "upload" : undefined} onClick={() => { try { if (a.run) a.run(); else if (a.day && typeof Rec === "object" && Rec.uploadFrom) Rec.uploadFrom(row.cid, a.day); else openFromTally(row.cid); } catch (e) { say("up:" + row.cid, errWords(e), true); } }}>{a.label}</button>;
  else if (a.kind === "bring") btn = <button type="button" className={"btn primary" + (main ? " tpt-btn" : "")} data-tsm-act="bring" data-tpt-main={main ? "bring" : undefined} disabled={busyOf(fk)}
    onClick={() => press(fk, () => bringDays(row, a))}>{busyOf(fk) ? "Asking Tally…" : a.label}</button>;
  return <>{btn}{a.kind === "upload" && <Said k={"up:" + row.cid} hook="upload" />}
    {a.kind === "choose" && row.best && !row.ask && !pick && <div><button type="button" className="linkbtn tsm-small" data-tsm-act-choose="" onClick={() => setPick(true)}>Choose another client</button></div>}
    {pick && a.kind === "choose" && <div className="tsm-pick" data-tsm-row-pick=""><Pick r={row.r} co={null} pre={row.best && !row.ask ? row.best.id : ""} onClose={() => setPick(false)} /></div>}
    {pick && a.kind === "pickco" && <div className="tsm-pick" data-tsm-row-pick=""><ChangePick co={row.co} cur="" onClose={() => setPick(false)} /></div>}</>;
}
// ---------- opening balances (migration 138): one line under "Ledgers received?"; when Tally's differ, the owner's two
// choices (Use Tally's: only when dated the books' first day and they balance; Keep FinCom's) and See differences
function OpenLine({ row, list, onList }) {
  const o = row.open, [busy, setBusy] = useState(""), [err, setErr] = useState("");
  if (!o) return null;
  const go = (action) => async () => {
    const use = action === "use";
    const ok = await askConfirm({ title: use ? "Use Tally’s opening balances?" : "Keep FinCom’s opening balances?", ok: use ? "Use Tally’s" : "Keep FinCom’s",
      body: use ? "<p>" + o.s.n + " ledger" + (o.s.n === 1 ? "’s" : "s’") + " opening balances in FinCom change to Tally’s. Each change is kept in history. Nothing in Tally changes.</p>"
        : "<p>FinCom keeps its own opening balances, and Tally’s are set aside (kept, not deleted). Nothing in Tally changes.</p>" });
    if (!ok) return;
    setBusy(action); setErr("");
    try {
      const r = await openingsDecide(o.book, action);
      if (r && r.ok === false) setErr(String(r.error || "FinCom did not take it"));
      else { toast(use ? "Tally’s opening balances are used." : "FinCom’s opening balances are kept."); if (use) { LED_N.set(row.cid, null); try { await TCloud.status(row.cid, true); } catch (e) { /* the next read */ } } }
    } catch (e) { setErr("FinCom’s cloud did not answer; try again in a minute."); }
    finally { setBusy(""); openingsAll(true); }
  };
  return <div className={"tsm-open " + (o.state === "same" ? "same" : "warn")} data-tsm-open={o.state}>
    <div data-tsm-open-words="">{o.words}</div>
    {o.state === "differ" && <>
      {canWrite() && <div className="tsm-open-acts">
        <button type="button" className="btn small primary" data-tsm-open-use="" disabled={!!busy || !o.canUse} title={o.canUse ? undefined : o.why} onClick={go("use")}>{busy === "use" ? "Using…" : "Use Tally’s"}</button>
        <button type="button" className="btn small" data-tsm-open-keep="" disabled={!!busy} onClick={go("keep")}>{busy === "keep" ? "Keeping…" : "Keep FinCom’s"}</button></div>}
      {!o.canUse && o.why && <div className="tsm-note" data-tsm-open-why="">{o.why}</div>}
      <button type="button" className="linkbtn tsm-small" data-tsm-open-see="" aria-expanded={list} onClick={onList}>{list ? "Hide differences" : "See differences"}</button></>}
    {err && <div className="tsm-note bad" data-tsm-open-err="">{err}</div>}
  </div>;
}
const amt = (n) => n == null ? "—" : Math.abs(Number(n)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (Number(n) < 0 ? " Dr" : Number(n) > 0 ? " Cr" : "");
function Differences({ row }) {
  const [r, setR] = useState(null);
  useEffect(() => { let live = true; openingsDecide(row.open.book, "list").then((x) => { if (live) setR(x && x.ok ? x.book : { err: true }); }, () => { if (live) setR({ err: true }); });
    return () => { live = false; }; }, [row.open.book, row.open.s.held]);
  return <div className="tsm-diffs" data-tsm-diffs={row.cid} role="region" aria-label={"Opening balance differences of " + row.client}>
    {!r ? <p className="note">Reading the differences…</p> : r.err ? <p className="note bad">FinCom’s cloud did not answer; try again in a minute.</p> : <>
      <table className="data nocards tsm-diff-grid"><thead><tr><th>Ledger</th><th className="n">FinCom amount</th><th className="n">Tally amount</th><th className="n">Difference</th></tr></thead>
        <tbody>{(r.rows || []).map((x) => <tr key={x.ledger} data-tsm-diff={x.ledger}><td>{x.ledger}</td><td className="n">{amt(x.fincom)}</td><td className="n">{amt(x.tally)}</td><td className="n">{amt(x.diff)}</td></tr>)}</tbody></table>
      {Number(r.n) > (r.rows || []).length && <p className="note">{"Showing the largest " + (r.rows || []).length + " of " + r.n + "."}</p>}</>}
  </div>;
}
// the column's Connect (this user's own FinCom Bridge not heard from now): the local connect flow, its answer under the one
// pressed; Set it up (this user has no FinCom Bridge of their own): the pairing steps (step 1 of the guided box)
function LocalConnect() {
  const [mine, setMine] = useState(false), busy = OC.busy === "c";
  return <div><button type="button" className="linkbtn tsm-small" data-tsm-local-connect="" disabled={!!OC.busy} title={OC.busy ? "A connection check is running; the answer shows here in a moment." : undefined} onClick={() => { setMine(true); const o = ownState(); aimLocal(o.own); rescanLocal(); doConnect(false); }}>{busy && mine ? "Connecting…" : "Connect"}</button>
    {mine && !busy && OC.c && <Line r={OC.c} hook="tsm-local" />}</div>;
}
function SetUp() {
  return <div><button type="button" className="linkbtn tsm-small" data-tsm-setup="" onClick={() => { if (typeof openConnectTally === "function") openConnectTally(1, ""); window.scrollTo(0, 0); }}>Set it up</button></div>;
}
// next-tally-ledgers-button (04-Nov-2026): "Update from Tally" under "Ledgers received?" (not yet, or stuck): the
// first sync again on a person's click (firstSync, now: the ledgers wake, and Update from Tally through the cloud); it cannot
// run while no computer has the company open in Tally: the button is off and one plain line says so
function Bring({ row }) {
  const [busy, setBusy] = useState(false), l = row.l;
  if (!canWrite()) return null;
  const go = async () => { if (busy) return; setBusy(true); try { await firstSync(row.cid, row.company, { now: true }); } catch (e) { say("led:" + row.cid, errWords(e), true); } finally { setBusy(false); } };
  return <div className="tsm-bring" data-tsm-bring={row.cid}>
    <button type="button" className="btn small primary" data-tsm-bring-btn="" disabled={busy || !l.can} title={!l.can ? l.why || "Needs the company open in Tally" : undefined} onClick={go}>{busy ? "Asking Tally…" : "Update from Tally"}</button>
    {!l.can && l.why && <div className="tsm-note" data-tsm-bring-why="">{l.why}</div>}<Said k={"led:" + row.cid} hook="ledgers" /></div>;
}
// ---------- next-tally-page-redesign (07-Nov-2026; the owner: "please make sure the reconnect button is in that table...
// currently it's very cluttered... can you redesign"; the approved design, tallydesign/Main, NotConnected, Phone): ONE
// table, "Clients and Tally". A row a client (linked, or open in Tally and not linked) and a row a company open in this
// login's own Tally that no client has. Client | Tally company | State (a dot and plain words; the reason on a second
// line) | Last entry | ONE button and ⋯ (Details, Unlink). The button:
//   linked, its company open (here or on any computer FinCom hears now): Update from Tally (runPress: "Asking Tally…", the
//     ledgers' count, the result or why; never silent), Reading… while one runs;
//   linked, not connected now (its company open nowhere), or its ledgers stuck: Connect again (the shared look and Check
//     again, then a new read where the company is open), what is missing in plain words, a close name to link to;
//   a client whose company is open in this login's Tally: Connect; a company open here with a client of its name: Connect;
//   otherwise: Link (the client picker, + New client).
// Details holds what the table had before (linked, open now, ledgers, entries, what to do, the opening balances, the
// Day Book upload, Bring missing days) with the same marks. Rows that need the person are shaded. On a phone the rows are
// cards. Nothing new is asked of the bridge or of Tally.
const ISTD = (ms) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
const MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function lastWords(at) {
  const ms = Date.parse(at || ""); if (!ms) return "";
  const t = new Date(ms + 5.5 * 3600e3), hhmm = String(t.getUTCHours()).padStart(2, "0") + ":" + String(t.getUTCMinutes()).padStart(2, "0");
  return ISTD(ms) === ISTD(Date.now()) ? hhmm + " IST" : String(t.getUTCDate()).padStart(2, "0") + "-" + MONS[t.getUTCMonth()] + " " + hhmm;
}
// review of 1d3bce162 (M3): a bridge stopped, or back, is said to the owner and to the person whose own bridge it is; nobody else
const seen1 = (x) => (x && x.dev && globalThis.FCOwn && FCOwn.sees(x.dev.id) ? x : null);
export const bridgeStopped = (dv) => seen1(stopped0(dv)), bridgeBack = (dv) => seen1(back0(dv));
// a bridge of the firm heard in the last 3 minutes (the cloud's beats)
export function bridgesUp() { try { return bridgesOf().some((b) => b.at && Date.now() - Date.parse(b.at) < 3 * 60000); } catch (e) { return false; } }
// the companies open now in any Tally FinCom hears (this login's, another login's, another computer's)
// next-fix-freezes-6 (staging, the Tally page: 3.6 s after a live beat, soonGo's drawing): asked for each row (mastersPage,
// Again.why), each time every company's row copied (companyRows) and keyed again: rows x companies a drawing. Worked out
// once a drawing (perRender: the companyRows it is made from are the same rows for the whole drawing), each caller its
// own copy; outside a drawing afresh, as before
const OPEN_PR = {};
const openAnywhereNow = () => new Set(companyRows().filter((r) => r.open).map((r) => coKey(r.company)));
export function openAnywhere() { try { return new Set(typeof perRender === "function" ? perRender(OPEN_PR, "open", openAnywhereNow) : openAnywhereNow()); } catch (e) { return new Set(); } }
// what a row is: {kind, dot (ok | read | warn | idle | ring), say, why, btn (update | again | connect | link | act), need}
// next-fix-mastersread: m, the row's Masters state (TallyProgress mastersOf), when known: masters not in FinCom and
// being read or waiting are said as the Masters cell says them (never "Needs you"); only a read that failed needs you
export function pageOf(row, seen, m) {
  // migration 283: two companies of the client's company name and no choice yet: nothing is read or posted until an owner picks
  // (TALLY-05: no Update from Tally and no "Up to date" while it waits: nothing is read until an owner chooses)
  if (row.kind === "client" && pickOf(row)) return { kind: "need", dot: "warn", say: "Choose the company", why: "", btn: "none", need: true };
  const pm = row.kind === "client" && row.c && row.c.w === YES && m ? mastersPage(m, row) : null;
  if (pm) return pm;
  if (row.kind === "company") return { kind: "company", dot: "idle", say: "Open in Tally · not linked", why: row.best ? "Client “" + row.best.name + "” matches" + (row.ask ? ": choose to link" : "") : "No client of its name yet", btn: row.best && !row.ask ? "connect" : "link" };
  if (row.c.w !== YES) {
    if (row.c.connect) return { kind: "open", dot: "idle", say: "Open in Tally · not linked", why: "", btn: "connect" };
    return { kind: "free", dot: "ring", say: "Not linked", why: row.found ? "Found in Tally: “" + shown(row.found) + "”" : "", btn: "link" };
  }
  const open = row.o.w === YES || seen.has(coKey(row.company));
  const stuck = row.l.w === NO;
  // next-tally-simple2: a bridge of the firm heard now, the company open nowhere: "Not open in Tally", Check again (open it
  // first); no bridge heard: "Not connected", Connect again
  // (M4: a person with no bridge of their own: the data's line, grey; "Not open in Tally" is of one's own Tally)
  if (!open && row.o.setup) return { kind: "ok", dot: "idle", say: farLine(row.last), why: "", btn: "update" };
  if (!open) { const up = bridgesUp();
    return { kind: "away", dot: "warn", say: up ? "Not open in Tally" + (placeOf() === "laptop" ? " on the server" : "") : "Not connected", why: row.o.note && row.o.note !== "Checking…" ? row.o.note : "Company not open in Tally",
      btn: "again", label: up ? "Check again" : "Connect again", note: up ? "Open it in Tally first" : "", need: true }; }
  if (stuck) return { kind: "stuck", dot: "warn", say: "Not reading", why: row.l.note || "Nothing came from Tally", btn: "again", label: "Connect again", need: true };
  const reading = row.l.w === NOTYET || row.e.w === NOTYET;
  if (row.need || row.e.w === NO || (row.open && row.open.state === "differ")) return { kind: "need", dot: "warn", say: row.e.w === NO ? "Entries missing" : row.open && row.open.state === "differ" ? "Opening balances differ" : "Needs you", why: row.todo && /Update from Tally/.test(row.todo) ? "Ledgers not in FinCom yet: press Update from Tally." : row.todo && !/^Nothing/.test(row.todo) ? row.todo : row.e.note || "", btn: "update", need: true };
  // next-tally-own-status (the owner, 13-Nov-2026): "Connected" only when the company is open in this person's own Tally;
  // read in another's Tally of the firm: the data's word, never "Connected" or "Tally open"
  const mine = row.o.w === YES;
  if (reading) return { kind: "reading", dot: mine ? "ok" : "read", say: mine ? "Connected" : farLine(row.last), why: row.l.w === NOTYET ? row.l.note || "" : row.e.note || "", btn: "update" };
  return { kind: "ok", dot: mine ? "ok" : "read", say: mine ? "Connected" : farLine(row.last), why: "", btn: "update" };
}
function mastersPage(m, row) {
  // (a row with its own thing to do (a Day Book to upload, days to bring, entries missing) keeps it)
  if (row.act || (row.e && row.e.w === NO)) return null;
  // (review N5: a wake's read over masters FinCom holds keeps the row's Update from Tally)
  if (m.st === "reading") return { kind: "reading", dot: "read", say: "Reading from Tally", why: "", btn: m.held ? "update" : "none" };
  // (waiting for the company to be opened: Check again, "Open it in Tally first"; for Tally to be free or a quiet moment,
  // or open in another Tally of the firm: the row's button stays, the read waits its turn. A person with no bridge of
  // their own keeps the data's line)
  const why = String(m.words || "").replace(/^Waiting:\s*/, "");
  if (m.st === "waiting" && row.o && row.o.setup) return null;
  if (m.st === "waiting" && !m.held && m.idle && /^open /.test(m.wait || "") && !openAnywhere().has(coKey(row.company))) return { kind: "waiting", dot: "warn", say: "Waiting", why, btn: "again", label: "Check again", note: "Open it in Tally first" };
  if (m.st === "waiting" && !m.held) return { kind: "waiting", dot: "warn", say: "Waiting", why, btn: "update" };
  // (a read pressed here that got stuck keeps its own words and Connect again)
  if (m.st === "why" && !m.held && !(row.l && row.l.w === NO)) return { kind: "need", dot: "warn", say: "Needs you", why: row.todo || m.words, btn: "update", need: true };
  return null;
}
// a row's one button: {main, label} (update | upload | bring | again | connect | link; none: no button, More only)
export function mainOf(row, pg) {
  if (pg.btn === "none") return { main: "", label: "" };
  if (pg.btn === "update" && row.act && (row.act.kind === "upload" || row.act.kind === "bring")) return { main: row.act.kind, label: row.act.label };
  if (pg.btn === "update") return { main: "update", label: "Update from Tally" };
  if (pg.btn === "again") return { main: "again", label: pg.label || "Connect again" };
  if (pg.kind === "open" || (pg.kind === "company" && row.best && !row.ask)) return { main: "connect", label: "Connect" };
  return { main: "link", label: "Link" };
}
if (typeof globalThis === "object") globalThis.FCTallyMain = (row) => mainOf(row, pageOf(row, new Set()));
if (typeof globalThis === "object") globalThis.FCOldReader = (row, m, latest) => oldReader(row, m, latest);
const DOT = { ok: "#17803D", read: "#1D5FD1", warn: "#B45309", idle: "#8A9099" };
function Dot({ k }) { return <span aria-hidden="true" className={"tpt-dot " + k} data-tpt-dot={k} />; }
// Connect again (the "Open in your Tally now" panel's, moved here): the shared look and Check again, a new read where the
// company is open; then what is missing in plain words and the step that is stuck; the company open under a close name
export function Again({ row, x, cs, checkAgain, primary = true, label = "Connect again" }) {
  const [st, setSt] = useState(0), [said, setSaid] = useState("");
  // (next-buttons: never left on "Checking…"; what came of it always said)
  const go = async () => { if (st === 1) return; setSt(1); setSaid("");
    try { const w = await checkAll(checkAgain); setSaid(w); keepSaid(w);
      if (openAnywhere().has(coKey(row.company)) && !runBusy(row.cid)) runPress(row.cid, row.company, { entries: true }).catch(() => {}); }
    catch (e) { setSaid(errWords(e)); }
    finally { setSt(2); render(); } };
  return <><button type="button" className={"btn tpt-btn" + (primary ? " primary" : "")} data-tpt-main="again" data-tsm-away-again={row.cid} disabled={st === 1} onClick={go}>{st === 1 ? "Checking…" : label}</button>{said && st !== 1 && <div className="tsm-note" data-checked="" role="status">{said}</div>}</>;
}
Again.why = (row, cs) => {
  const step = cs && cs.now && cs.now.n <= 4 ? cs.now : null;
  const sw = stallWhy(row.cid, row.company), shut = /^Open .+ in Tally|is not open in Tally|^No computer with FinCom Bridge holds /.test(sw);
  const open = typeof openAnywhere === "function" && openAnywhere().has(coKey(row.company));
  const where = placeOf() === "pc" ? "on this computer" : "on the Tally computer";
  const notOpen = "“" + shown(row.company) + "” is not open in Tally. Open it in TallyPrime " + where + ": it connects by itself within a minute.";
  // (a stuck read of a company that IS open: the read's own reason, never "not open")
  return { step, text: step ? "Step " + step.n + " of 6 is not done: " + step.title + "." : sw && !shut ? sw : open ? (row.l && row.l.note) || sw || "Nothing came from Tally: press Connect again." : notOpen };
};
// the old table's cells, in Details (the same marks: data-tsm-col, data-tsm-word, the buttons of each)
function DCell({ k, label, x, children }) {
  return <div className="tsm-dcell" data-tsm-col={k} data-label={label}><Word w={x.w} />{x.note && <div className="tsm-note" data-tsm-note="">{x.note}</div>}{children}</div>;
}
function Details({ row, download, oneDl, main }) {
  const [list, setList] = useState(false), a = row.act;
  return <div className="tsm-details" data-tsm-details={row.cid || row.company}>
    <DCell k="c" label="Linked to Tally?" x={row.c} />
    <DCell k="o" label="Open in Tally right now?" x={row.o}>{row.o.say && row.o.say !== "blocked" && (row.o.say === "old" || !oneDl) && <div className="tsm-say-dl" data-tsm-o-say={row.o.say}>{download}</div>}{row.o.connect && row.o.say !== "old" && <LocalConnect />}{row.o.setup && <SetUp />}</DCell>
    <DCell k="l" label="Ledgers received?" x={row.l}>
      {row.l.change && <div className="tsm-change" data-tsm-lchange="">{row.l.change}</div>}
      <OpenLine row={row} list={list} onList={() => setList(!list)} />
      {row.l.bring && <Bring row={row} />}
      {row.l.link && <div><button type="button" className="linkbtn tsm-small" data-tsm-ledgers={row.cid} onClick={() => set({ client: row.cid })}>See ledgers</button></div>}
    </DCell>
    <DCell k="e" label="All entries received?" x={row.e}>
      {row.e.pct > 0 && <div className="tsm-bar" role="progressbar" aria-label={"Entries of " + row.client + " received"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.e.pct} data-tsm-pct={row.e.pct}><i style={{ width: row.e.pct + "%" }} /></div>}
    </DCell>
    <div className="tsm-dcell" data-tsm-col="do" data-label="What to do">
      {a && (a.kind === "upload" || a.kind === "bring") && main !== a.kind && <Act row={row} />}
      {row.todo && <div className="tsm-todo" data-tsm-todo="">{row.todo}</div>}
      {row.upload && <div><button type="button" className="linkbtn tsm-small" data-tsm-upload={row.cid} onClick={() => openFromTally(row.cid)}>or upload the file yourself</button></div>}</div>
    {list && row.open && row.open.state === "differ" && <Differences row={row} />}
  </div>;
}
// next-tally-simple2 (the owner's approved "Tally simple page v4"): More ▾ opens ONE light row under the client's row (one
// open at a time): Entries in FinCom: <range> · Bring another year · Upload a Day Book file (the Day Book drop box,
// unchanged) · Update history · Pause / Resume / Stop while Bring books runs · Answers (the old table's answers) · Unlink.
// Each part opens inline in that row; nothing is read for it until it is opened
const SHOW_UPDATE = ["books", "upload", "bring", "masters", "turnon"];
const OFF_NOTE = "Reading older entries is off for the computer that has this company: an owner can turn it on";
// cb: Clients' books' words (Read again now · Read history · Change company · For support ▸), the same actions
export function MoreRow({ row, linked, e, main, det, running, download, oneDl, onAnswers, cb = false }) {
  useSaid();
  const [show, setShow] = useState(""), flip = (k) => setShow(show === k ? "" : k), p = e && e.p && !e.p.done ? e.p : null, range = linked ? rangeWords(row.cid) : "";
  const ex = (k) => (show === k ? "true" : "false");
  return <div className="tpt-light" data-tpt-light-in="">
    <div className="tpt-light-links">
      {linked && <span className="tpt-range" data-tpt-range="">{"Entries in FinCom: " + (range || "none yet")}</span>}
      {linked && main !== "masters" && <BringMasters row={row} link />}
      {linked && canWrite() && (cb || SHOW_UPDATE.includes(main)) && !running && <button type="button" className="linkbtn" data-tpt-update-more={row.cid} onClick={() => runPress(row.cid, row.company, { entries: true }).catch(() => {}).then(() => render())}>{cb ? "Read again now" : "Update from Tally"}</button>}
      {linked && canWrite() && <button type="button" className="linkbtn" data-tpg-another-year={row.cid} aria-expanded={ex("year")} onClick={() => flip("year")}>Bring another year</button>}
      {linked && <button type="button" className="linkbtn" data-tpt-daybook={row.cid} aria-expanded={ex("daybook")} onClick={() => flip("daybook")}>Upload a Day Book file</button>}
      {linked && <button type="button" className="linkbtn" data-tpt-history={row.cid} aria-expanded={ex("history")} onClick={() => flip("history")}>{cb ? "Read history" : "Update history"}</button>}
      {cb && linked && canWrite() && <button type="button" className="linkbtn" data-cb-change={row.cid} aria-expanded={ex("change")} onClick={() => flip("change")}>Change company</button>}
      {linked && p && <PullButtons e={e} only={["pause", "resume", "stop"].filter((k) => k !== main)} link company={row.company} />}
      <button type="button" className="linkbtn" data-tpt-details="" aria-expanded={det ? "true" : "false"} onClick={onAnswers}>{cb ? (det ? "For support ▾" : "For support ▸") : det ? "Hide answers" : "Answers"}</button>
      {linked && canWrite() && <button type="button" className="linkbtn tpt-unlink" data-tpt-unlink="" title="The client stays; only its link to Tally goes" disabled={busyOf("unlink:" + row.cid)}
        onClick={() => press("unlink:" + row.cid, async () => { if (typeof TCloud === "object") TCloud.linkErr = ""; const ok = await unlink({ company: row.company, client: row.cid });
          return ok ? "Unlinked. The client stays in FinCom." : ok === false ? { text: "Not unlinked: " + String((typeof TCloud === "object" && TCloud.linkErr) || "FinCom did not take it. Try again in a minute").replace(/[.\s]+$/, "") + ".", bad: true } : ""; }, 60000)}>Unlink</button>}
    </div>
    {row.cid && <Said k={"unlink:" + row.cid} hook="unlink" />}
    {show === "year" && <div className="tpt-light-part" data-tpt-part="year"><OlderEntries cid={row.cid} say /></div>}
    {show === "daybook" && <div className="tpt-light-part" data-tpt-part="daybook"><DayBookDrop cid={row.cid} /></div>}
    {show === "history" && <div className="tpt-light-part" data-tpt-part="history"><History row={row} /></div>}
    {show === "change" && <div className="tpt-light-part" data-tpt-part="change"><ChangePick co={row.co} cur={row.company} onClose={() => setShow("")} /></div>}
    {det && <Details row={row} download={download} oneDl={oneDl} main={main} />}
  </div>;
}
const READING_WHY = "FinCom is reading this company from Tally now; the button comes back when it is done.";
// next-bell-tally: "More settings" of a row opened for an advanced-only control (S.tallyAdv, openTallyFor's more):
// {to: "activity"} Sync activity for the client; else Advanced (for support) opened and brought into view at a.at
function moreGo(a) {
  if (a.to === "activity") return Rec.openActivity(a.cid, a.filter);
  S.tallyMore = Object.assign({}, S.tallyMore, { support: true }); render();
  let n = 0; const t = setInterval(() => { const e = document.querySelector("#app " + (a.at || "[data-for-support]"));
    if (e || ++n > 50) { clearInterval(t); if (e && e.scrollIntoView) e.scrollIntoView({ block: "center" }); } }, 100);
}
// next-fix-tally-audit (TALLY-03, staging: a company linked, its GUID kept and open in the beat for 6 weeks on bridge 2.5.20,
// nothing ever read): the company is open only on FinCom Bridges older than the newest and nothing of it was ever read:
// said, with the Download (the old bridge does not update itself while the update list is not signed)
export function oldReader(row, m, latest = BRIDGE.latest) {
  if (!row || row.kind !== "client" || !row.c || row.c.w !== YES || row.last || (m && m.st === "reading") || ledgersHeld(row.cid)) return "";
  let ds = []; try { ds = tallyDevs(); } catch (e) { ds = []; }
  const k = coKey(row.company), beat = (d) => (d && d.info && d.info.beat) || {};
  const on = ds.filter((d) => { const b = beat(d); return Date.now() - (Date.parse(b.at || "") || 0) < 10 * 60000
    && ([].concat(b.open || []).some((n) => coKey(n) === k) || [].concat(b.companies || []).some((c) => c && c.open !== false && coKey(c.name) === k)); });
  const ver = (d) => String(beat(d).version || "");
  if (!on.length || !on.every((d) => /^\d+\.\d+\.\d+$/.test(ver(d)) && vk(ver(d)) < vk(latest))) return "";
  const w = shown(pcSay(on[0].id, pcCtx())) || "The computer that has it open";
  return w[0].toUpperCase() + w.slice(1) + " runs an old FinCom Bridge (" + ver(on[0]) + "): install the latest to read this company";
}
// a row's state, its one button and its lines, worked out once for the Tally page's table and for Clients' books
// (parts/ClientBooks.jsx): the same reads, hooks and buttons in both
export function useRowBits({ row, seen, cs, x, checkAgain }) {
  const [, tick] = useState(0);
  // a first sync going: read every 10 seconds (its count, done, or stuck after 3 minutes with the button)
  useEffect(() => { if (!row.l || !row.l.syncing) return; const t = setInterval(() => syncPoll(row.cid), 10000); return () => clearInterval(t); }, [row.cid, row.l && row.l.syncing]);
  const linked = row.kind === "client" && row.c.w === YES, m = linked ? mastersOf(row.cid, row.company) : null, pg = pageOf(row, seen, m);
  // this client's Update from Tally: its words each second while it is on its way (Asking Tally… → the count → the result)
  const rw = linked ? runWords(row.cid, row.company) : null, live = !!(rw && rw.phase !== "done" && rw.phase !== "why");
  useEffect(() => { if (!live) return; const t = setInterval(() => tick((k) => k + 1), 1000); return () => clearInterval(t); }, [live]);
  useEffect(() => { if (linked) runSettle(row.cid, row.company, () => tick((k) => k + 1)); });
  // next-tally-progress-always (review A2): FinCom's cloud's progress of this row's book changed: this row is drawn again,
  // not the whole page
  const nowBook = linked ? (ledBook(row.cid) || {}).book || "" : "";
  useEffect(() => (nowBook ? nowWatch(nowBook, () => tick((k) => k + 1)) : undefined), [nowBook]);
  const sx = linked ? readOf(row.cid, row.company) : null, runningRead = !!(sx && !sx.end && !sx.err && !sx.late) || runBusy(row.cid);
  const label = row.client || shown(row.company), name = row.kind === "client" ? row.client : row.company;
  const e = linked ? entriesOf(row.cid, m, row.last) : null, p = e && e.p && !e.p.done && e.b && e.b.book ? e.p : null;
  // the row's ONE main button, chosen by its state; a short note under it when needed
  const mm = mainOf(row, pg).main;
  // (the owner's Fingate row, 08-Nov-2026: "Not brought yet" with Upload Day Book as its button) the upload stays the
  // button wherever it is the only way: held lines, a held day, days missing with no computer set to read older entries.
  // One exception: a computer has the company with that reading turned off; an owner can turn it on (Turn on for this
  // computer is the button); anyone else keeps the upload and is told an owner can
  // (Tally tell, the owner, 24-Nov-2026: the Day Book is never asked for; days FinCom waits for carry no button, the
  // turned-off reading keeps the owner's Turn on)
  const off = !!(row.act && row.act.off && (mm === "upload" || row.act.kind === "wait"));
  let btn = null, main = "", note = "";
  if (!canWrite()) { btn = null; if (row.kind === "client" || row.kind === "company") note = VIEW_ONLY; }
  else if (off && owner() && bookSum(row.cid)) { btn = <TurnOn b={bookSum(row.cid)} main />; main = "turnon"; }
  // next-fix-mastersread: masters being read or waiting: no button (More keeps the rest)
  else if (pg.btn === "none") { btn = null; main = ""; }
  // (a row whose own action is the Day Book upload or the missing days' fetch: that action, in its words)
  else if (mm === "upload" || mm === "bring") { btn = <Act row={row} main />; main = mm; if (off) note = OFF_NOTE; }
  else if (pg.btn === "again") { btn = <Again row={row} x={x} cs={cs} checkAgain={checkAgain} label={pg.label} />; main = "again"; note = pg.note || ""; }
  // masters read first, entries only waiting after them: Reading… (Pause and Stop under More)
  else if (pg.btn === "update" && p && e.st === "after" && !e.mastersFirst) { btn = <button type="button" className="btn tpt-btn" data-tpt-main="reading" disabled title={READING_WHY}>Reading…</button>; main = "reading"; }
  // next-fix-mastersread: Bring books asked, but no masters in FinCom and none being read: Bring masters first (the
  // entries wait for them; Pause stays under More)
  else if (pg.btn === "update" && linked && !runningRead && p && e.mastersFirst && ledBook(row.cid) && !ledgersHeld(row.cid)) { btn = <BringMasters row={row} />; main = "masters"; if (!(row.o && row.o.w === YES) && !(readWhere(row.company) || {}).reader) note = "Needs the company open in Tally"; }
  // Bring books going or paused: Pause / Resume (Stop under More)
  else if (pg.btn === "update" && p && (p.state === "going" || p.state === "paused")) { btn = <PullButtons e={e} only={[p.state === "going" ? "pause" : "resume"]} main company={row.company} />; main = p.state === "going" ? "pause" : "resume"; }
  // masters not in FinCom yet: Bring masters (the masters' read; entries follow by themselves). Only for a book FinCom
  // knows with no ledgers: a client whose book is not known yet keeps Update from Tally, which brings them too
  else if (pg.btn === "update" && linked && !runningRead && ledBook(row.cid) && !ledgersHeld(row.cid)) { btn = <BringMasters row={row} />; main = "masters"; if (!(row.o && row.o.w === YES) && !(readWhere(row.company) || {}).reader) note = "Needs the company open in Tally"; }
  else if (pg.btn === "update" && runningRead) { btn = <button type="button" className="btn tpt-btn" data-tpt-main="reading" disabled title={READING_WHY}>Reading…</button>; main = "reading"; }
  // this year's days missing in FinCom, or Bring books stopped: Bring books (again)
  else if (pg.btn === "update" && linked && e.b && e.b.book && (e.st === "behind" || e.st === "stopped" || (e.st === "none" && m.st === "done"))) { btn = <BringBooks row={row} e={e} />; main = "books"; }
  else if (pg.btn === "update") { btn = <button type="button" className="btn tpt-btn" data-tpt-main="update" data-tsm-update={row.cid} onClick={() => runPress(row.cid, row.company, { entries: true }).catch(() => {}).then(() => tick((k) => k + 1))}>Update from Tally</button>; main = "update"; }
  else if (pg.kind === "open") { btn = <ConnectBtn r={row.r} co={row.co} label="Connect" hook={{ "data-tsm-connect": row.cid, "data-tpt-main": "connect" }} />; main = "connect"; }
  else if (pg.kind === "company" && row.best && !row.ask) { btn = <ConnectBtn r={row.r} co={row.best} label="Connect" hook={{ "data-tsm-act": "connect", "data-tsm-act-client": row.best.id, "data-tpt-main": "connect" }} />; main = "connect"; }
  else { btn = <ActLink row={row} />; main = "link"; }
  if (off && main !== "turnon" && !note) note = OFF_NOTE;
  const aw = pg.btn === "again" && pg.kind !== "waiting" ? Again.why(row, cs) : null; // (waiting: the Masters cell's short reason)
  // (a linked client never read whose company is not open: "Waiting", Check again; a close name open here is offered too)
  const near = (pg.kind === "away" || (pg.kind === "waiting" && pg.btn === "again")) && x ? (x.unlinked || []).find((u) => coKey(u.company) !== coKey(row.company) && (baseKey(u.company) === baseKey(row.company) || !!(globalThis.LinkRec && LinkRec.same && LinkRec.same(u.company, row.company)))) : null;
  // (a client being read: its Masters and Entries cells say how far, the read's own words too; not a second time here.
  // The read's result, or why it was not done, stays here)
  const why = rw && (rw.phase === "done" || rw.phase === "why") ? rw.text : rw ? "" : aw ? aw.text : pg.kind === "reading" ? "" : pg.why;
  // (held lines or a held day: what to do about them stays in view while a read runs, and after it)
  const held = row.act && row.act.held && row.todo && row.todo !== why ? row.todo : "";
  // Tally tell (the review of 25-Nov-2026): when FinCom's cloud says a sentence for this company, the State column is the
  // dot and word, that one line and its button, the earlier year on its own line; the row's own lines are left out, and a
  // fault's word (Waiting for Tally / Needs you) replaces Connected; In Tally never says Open over "Tally is closed"
  const pk = row.kind === "client" ? pickOf(row) : null;
  const ob = pk ? "" : oldReader(row, m);
  const tr = row.cid && !pk ? tellRow(row.cid, row.company) : null;   // (a pick waiting: "Choose the company", not the tell)
  const co = shown(row.company), io = inTally(row, pg, seen);
  return { tick, linked, m, pg, rw, live, sx, runningRead, label, name, e, p, mm, off, btn, main, note, aw, near, why, held, pk, ob, tr, co, io };
}
function Row({ row, download, oneDl, seen, cs, x, checkAgain }) {
  const ui = UI(), key = row.cid || row.company;
  const det = ui.details === "all" || !!(ui.details || {})[key], more = ui.more === key || det;
  const { tick, linked, m, pg, rw, e, main, note, aw, near, why, held, pk, ob, tr, co, io, runningRead, label, name, btn } = useRowBits({ row, seen, cs, x, checkAgain });
  const toggle = () => set(more ? { more: "", details: ui.details === "all" ? "all" : Object.assign({}, ui.details || {}, { [key]: false }) } : { more: key, details: ui.details === "all" ? "all" : {} });
  return <><tr className={"tsm-tr tpt-tr" + (pg.need ? " tpt-need" : "") + (more ? " tpt-open" : "") + (row.focus ? " tsm-focus" : "")} data-tsm-row={name} data-tsm-kind={row.kind} data-tsm-cid={row.cid || undefined}
    data-tpt-kind={pg.kind} data-tsm-need={row.need ? "" : undefined} data-tsm-fine={row.fine ? "" : undefined} data-focus={row.focus ? "" : undefined}>
    <td className="tpt-td tpt-client" data-tsm-col="client" data-label="Client">
      {row.kind === "client" ? <b className="tsm-client-name" data-tsm-client={row.cid}>{row.client}</b> : <span className="tsm-client-none">Not chosen yet</span>}
      <span className="tpt-co-line">{co ? <span className="tpt-co" data-tpt-co="">{co}</span> : <span className="tpt-co" data-tpt-co="" data-tpt-nolink="">Not linked</span>}</span>
    </td>
    {/* next-tally-filters2: the state, its why, held and where lines (were under the client's name) */}
    <td className="tpt-td tpt-st" data-tsm-col="state" data-label="State">
      <span className="tpt-state">
        {/* (not linked: the client line says so; the state line only when it adds to it) */}
        {pg.kind !== "free" && (tr && tr.word ? <span className="tpt-say warn" data-tpt-state={pg.kind} data-tpt-tell-word={tr.icon}><Dot k="warn" />{tr.word}</span>
          : <span className={"tpt-say " + pg.dot} data-tpt-state={pg.kind}><Dot k={pg.dot} />{rw && rw.phase !== "done" && rw.phase !== "why" ? (rw.phase === "waiting" ? "Waiting for Tally" : "Updating") : pg.say}</span>)}
        {/* (the re-review: a run's own words and See step N stay beside the cloud's sentence; only the row's own why goes) */}
        {why && !(tr && !rw && !aw) && <span title={typeof why === "string" ? why : undefined} onClick={full} className={"tpt-why" + (rw && (rw.phase === "why" || rw.phase === "waiting") ? " bad" : "")} data-tpt-why={rw ? "run-" + rw.phase : aw ? (aw.step ? "step" + aw.step.n : "why") : ""} role={rw ? "status" : undefined}>{why}
          {aw && aw.step && <>{" "}<button type="button" className="linkbtn" data-tsm-away-steps={aw.step.n} onClick={() => { set({ open: true }); window.scrollTo(0, 0); }}>See step {aw.step.n}</button></>}</span>}
        {ob && <span className="tpt-why bad" data-tpt-oldbridge="" role="status">{ob + ". "}{canWrite() && download}</span>}
        {!tr && held && <span className="tpt-why" title={held} onClick={full} data-tpt-held="">{held}</span>}
        {/* Tally tell (migration 221): the cloud's one sentence for this company, and its one button */}
        {/* (TALLY-14: the choice itself on a full-width line under the row, never cramped in this column) */}
        {row.cid && !pk && <TellLine cid={row.cid} company={row.company} />}
        {/* next-bell-tally: opened for a control only Advanced has (the bell's lines waiting, a company in two places): "More settings" to it */}
        {row.focus && S.tallyAdv && S.tallyAdv.cid === row.cid && <span className="tpt-why"><button type="button" className="linkbtn" data-tally-more-go={S.tallyAdv.to}
          onClick={() => moreGo(S.tallyAdv)}>More settings</button></span>}
        {/* next-link-follow (migration 146): where the book is read from, or the linked computer offline with the company open nowhere */}
        {!tr && row.where && row.where.text !== why && <span title={row.where.text} onClick={full} className={"tpt-why" + (row.where.kind === "offline" ? " bad" : "")} data-tpt-where={row.where.kind}>{row.where.text}</span>}
        {near && canWrite() && <span className="tpt-why" data-tsm-away-near={near.company}>{"“" + shown(near.company) + "” is open in your Tally, a close name. "}
          <NearPick row={row} /></span>}
      </span>
    </td>
    <td className="tpt-td tpt-io-td" data-label="In Tally">{io ? <span className={"tpt-io " + io} data-tpt-intally={io}>{io === "open" ? "Open" : "Not open"}<span className="tpt-io-x">{" in Tally"}</span></span> : null}</td>
    <td className="tpt-td tpt-masters" data-label="Ledgers">{linked ? (pk ? <span className="tpg-sub" data-tpt-pick-wait="">{PICK_WAIT}</span> : <MastersCell row={row} />) : <span className="tpg-sub">—</span>}</td>
    <td className="tpt-td tpt-entries" data-label="Entries">{linked ? (pk ? <span className="tpg-sub" data-tpt-pick-wait="">{PICK_WAIT}</span> : <EntriesCell row={row} />) : <span className="tpg-sub">—</span>}</td>
    <td className="tpt-td tpt-last" data-label="Last entry" data-tpt-last={row.last || ""}>{linked ? (row.last ? lastWords(row.last) : e && e.st !== "none" ? <span title="Entries are in FinCom; when the last one came is not known">—</span> : "Never") : "—"}</td>
    <td className="tpt-td tpt-act" data-label="">
      <div className="tpt-act-in">{btn}{note && <span className="tpt-note" data-tpt-note="">{note}</span>}
        {/* next-buttons: what came of Bring books / Bring missing days, kept with the row whatever its button turns into */}
        {/* (drawn only once pressed: a long list keeps its drawing light; a press redraws the page) */}
        {linked && !pk && (saidOf("books:" + row.cid) || busyOf("books:" + row.cid)) && <Said k={"books:" + row.cid} hook="books" />}
        {linked && !pk && (saidOf("fill:" + row.cid) || busyOf("fill:" + row.cid)) && <Said k={"fill:" + row.cid} hook="bring" />}
        {linked && !pk && TURN_FROM["turnon:" + row.cid] === "row" && (saidOf("turnon:" + row.cid) || busyOf("turnon:" + row.cid)) && <Said k={"turnon:" + row.cid} hook="turnon" />}
        <button type="button" className="linkbtn tpt-more-btn" data-tpt-open={key} aria-expanded={more ? "true" : "false"} aria-label={(more ? "Less for " : "More for ") + label} onClick={toggle}>{more ? "Less ▴" : "More ▾"}</button></div>
    </td>
  </tr>
    {pk && <tr className="tpt-light-tr tpt-need tpt-pick-tr" data-tpt-pick-row={pk.book}><td colSpan={7} className="tpt-light-td"><GuidPick row={row} /></td></tr>}
    {more && <tr className={"tpt-light-tr" + (pg.need ? " tpt-need" : "")} data-tpt-light={key} data-tpt-light-of={name}><td colSpan={7}className="tpt-light-td">
      <MoreRow row={row} linked={linked} e={e} main={main} det={det} running={runningRead} download={download} oneDl={oneDl}
        onAnswers={() => set({ details: ui.details === "all" ? "all" : Object.assign({}, ui.details || {}, { [key]: !det }) })} /></td></tr>}</>;
}
// migration 203/283 (the owner's report of 24-Dec-2026): a person linked the client, but the firm's computers name that
// company with two (or more) Tally GUIDs (two companies, e.g. two years, of the same name). FinCom never guesses which:
// nothing is read for it or posted to it until an owner picks the exact company here (tally_link_guid_pick)
// (TALLY-17) a State line cut to one line on a desktop: a tap shows it whole (the title says it on hover)
const full = (ev) => { if (!ev.target.closest("button, a, select")) ev.currentTarget.toggleAttribute("data-full"); };
const PICK_WAIT = "Nothing is read until an owner chooses";
const pickOf = (row) => { if (!row || !row.cid || typeof LinkRec !== "object" || !LinkRec.st || !LinkRec.st.pick) return null;
  const r = LinkRec.forClient(row.cid).find((x) => !x.company_guid && LinkRec.isName(x, row.company) && LinkRec.st.pick[x.book_id]);
  return r ? { book: r.book_id, guids: [].concat(LinkRec.st.pick[r.book_id].guids || []).map(String) } : null; };
// the computers whose beat names this GUID ("Computer 2", "this computer")
const pcsOfGuid = (g) => { const out = []; let ds = []; try { ds = tallyDevs(); } catch (e) { ds = []; }
  ds.forEach((d) => { const i = (d && d.info) || {}, b = i.beat || {};
    const has = [].concat(b.companies || []).some((c) => c && String(c.guid || "").toLowerCase() === g)
      || Object.values(i.bridges || {}).some((x) => [].concat((x && x.cos) || []).some((c) => Array.isArray(c) && String(c[1] || "").toLowerCase() === g));
    if (has && !out.includes(d.id)) out.push(d.id); });
  return out; };
// the facts that tell the marked companies apart (migration 283's tally_link_guid_pick_facts), read once per book and again
// every 5 minutes; and the client's waiting bank lines' first and last month, from this browser's bank store
const PICK_FX = {}, PICK_BANK = {};
const monY = (d) => /^\d{4}-\d\d/.test(String(d || "")) ? MONS[Number(String(d).slice(5, 7)) - 1] + " " + String(d).slice(0, 4) : "";
const dayW = (d) => /^\d{4}-\d\d-\d\d/.test(String(d || "")) ? String(d).slice(8, 10) + "-" + MONS[Number(String(d).slice(5, 7)) - 1] + "-" + String(d).slice(0, 4) : "";
const pickFacts = (book) => { const k = PICK_FX[book] || (PICK_FX[book] = { at: 0, v: null, busy: false });
  if (!k.busy && Date.now() - k.at > 300000) { k.busy = true;
    rpc("tally_link_guid_pick_facts", { p_book: book }).then((v) => { k.v = v || null; }, () => {}).finally(() => { k.at = Date.now(); k.busy = false; soonDraw(); }); }
  const m = {}; [].concat((k.v && k.v.picks) || []).forEach((x) => { if (x && x.guid) m[String(x.guid).toLowerCase()] = x; }); return m; };
const bankRange = (cid) => { const k = PICK_BANK[cid] || (PICK_BANK[cid] = { at: 0, v: null, busy: false });
  if (!k.busy && Date.now() - k.at > 300000 && typeof BankDB === "object" && BankDB.get) { k.busy = true;
    (async () => { const sts = [].concat((await BankDB.get("stmts:" + cid)) || []); let a = "", b = "";
      for (const st of sts) { for (const r of [].concat((st && st.id && await BankDB.get("stmt:" + cid + ":" + st.id)) || [])) {
        const wait = typeof bankTabOf === "function" ? ["review", "ready"].includes(bankTabOf(r)) : ["attention", "suggested", "ready"].includes(r && r.state);
        const d = String((r && r.date) || "").slice(0, 10); if (!wait || !/^\d{4}-\d\d-\d\d$/.test(d)) continue;
        if (!a || d < a) a = d; if (!b || d > b) b = d; } }
      k.v = a ? { from: a, to: b } : null; })().catch(() => {}).finally(() => { k.at = Date.now(); k.busy = false; soonDraw(); }); }
  return k.v; };
// the one company whose books' years hold every waiting bank line (it starts on or before the first line, and no other
// starts after it and on or before the last line); "" when none or more than one, or a company's first day is not known
const holdsBank = (guids, fx, br) => { if (!br || guids.some((g) => !(fx[g] && fx[g].from))) return "";
  const h = guids.filter((g) => fx[g].from <= br.from && !guids.some((o) => o !== g && fx[o].from > fx[g].from && fx[o].from <= br.to));
  return h.length === 1 ? h[0] : ""; };
export function GuidPick({ row }) {
  useSaid();
  const [ask, setAsk] = useState("");
  const pk = pickOf(row); if (!pk) return null;
  const k = "gpick:" + pk.book, ctx = pcCtx(), name = shown(row.company), who = row.client || "this client";
  const fx = pickFacts(pk.book), br = bankRange(row.cid), where = pk.guids.map((g) => pcsOfGuid(g));
  const apart = where.every((w) => w.length === 1) && new Set(where.map((w) => w[0])).size === where.length;
  const pcW = (ids) => { const ws = ids.map((d) => pcSay(d, ctx)).filter((w) => w && w.toLowerCase() !== "a computer");
    return ws.length ? "on " + ws.join(", ") : "on a computer FinCom can’t see now"; };
  const factW = (g) => { const x = fx[g]; if (!x || (!x.from && !Number(x.entries) && !Number(x.ledgers))) return "Nothing read yet";
    const n = Number(x.entries) || 0, l = Number(x.ledgers) || 0;
    return [x.from ? "From " + monY(x.from) : "", n + (n === 1 ? " entry" : " entries"), l + (l === 1 ? " ledger" : " ledgers"), x.last ? "last entry " + dayW(x.last) : ""].filter(Boolean).join(" · "); };
  const go = (g) => { setAsk(""); press(k, () => rpc("tally_link_guid_pick", { p_book: pk.book, p_guid: g }).then(() => { if (typeof LinkRec === "object") LinkRec.load(true).then(() => soonDraw()); const w = "Chosen. FinCom reads and posts only into that company now."; if (typeof toast === "function") toast(w); return w; })); };
  // (TALLY-07: an answer from before is not left under a new question: only a press still going, or a refusal, shows here)
  const sd = saidOf(k), showSaid = busyOf(k) || (sd && sd.bad && !ask);
  const held = holdsBank(pk.guids, fx, br);
  return <span className="tpt-why warn" data-tpt-pick={pk.book} role="status">
    {(pk.guids.length === 2 ? "Two companies" : pk.guids.length + " companies") + " named " + name + (apart ? " were seen on different computers" : " are in Tally") + " — choose which one belongs to " + who + "."}
    {held && <span className="tpt-pick-bank" data-tpt-pick-bank="">{who + "’s bank lines are from " + monY(br.from) + " – " + monY(br.to) + "."}</span>}
    {!owner() ? " An owner of the firm chooses; until then nothing is read or posted for it."
      : ask ? <span className="tpt-pick-ask" data-tpt-pick-ask={ask}>{"Post " + who + "’s entries only into " + name + (fx[ask] && fx[ask].from ? " (from " + monY(fx[ask].from) + ")" : "") + "?"}
          <span className="tpt-pick-btns"><button type="button" className="btn tpt-btn primary" data-tpt-pick-yes="" onClick={() => go(ask)}>Yes</button>
            <button type="button" className="btn tpt-btn" data-tpt-pick-cancel="" onClick={() => setAsk("")}>Cancel</button></span></span>
      : <span className="tpt-pick-btns">{pk.guids.map((g, i) => <button key={g} type="button" className="btn tpt-btn tpt-pick-btn" data-tpt-pick-guid={g} disabled={!!busyOf(k)} onClick={() => { say(k, ""); setAsk(g); }}>
          {factW(g) + " — " + pcW(where[i])}</button>)}</span>}
    {showSaid && <Said k={k} hook="gpick" />}
  </span>;
}
// Link (the old row's action: the client picker or the company picker), one button
function ActLink({ row }) {
  const [pick, setPick] = useState(false), a = row.act || {};
  if (!canWrite()) return null;
  if (a.kind === "connect") return <ConnectBtn r={row.r} co={row.co} label="Link" primary={false} hook={{ "data-tsm-act": "connect", "data-tpt-main": "link" }} />;
  const kind = a.kind === "pickco" ? "pickco" : "choose";
  return <span className="tpt-link"><button type="button" className="btn tpt-btn primary" data-tsm-act={kind} data-tpt-main="link" onClick={() => setPick(!pick)} aria-expanded={pick}>Link</button>
    {pick && <div className="tsm-pick" data-tsm-row-pick="">{kind === "pickco" ? <ChangePick co={row.co} cur="" onClose={() => setPick(false)} /> : <Pick r={row.r} co={null} pre={row.best && !row.ask ? row.best.id : ""} onClose={() => setPick(false)} />}</div>}</span>;
}
// next-link-choose (review): a linked client away, a close name open here: the list of companies (nothing chosen), never
// one click (it may be an empty copy, or the company a person just unlinked)
export function NearPick({ row }) {
  const [pick, setPick] = useState(false);
  return <>{!pick && <button type="button" className="linkbtn" data-tsm-away-choose={row.cid} onClick={() => setPick(true)}>Choose the Tally company…</button>}
    {pick && <ChangePick co={row.co} cur={row.company} onClose={() => setPick(false)} />}</>;
}
// next-tally-filters2 (the owner's approved filter design, 09-Nov-2026: design-filters Main and Phone; replaces the
// per-column filters of next-tally-filters): above ONE table (Client · Tally company | State | In Tally | Masters |
// Entries | Last entry | Action) a search (client, Tally company, the client's GSTIN or PAN), Filters (how many are on)
// and Sort; the state chips, each with its count; the Filters panel (Masters, Entries, Last entry received, In Tally,
// Tally computer: each choice with its count, a choice with none off unless chosen); the filters on as tags, Clear all and
// "Showing X of N clients"; Views (built in, and the firm's own saved in this browser). A phone: the chips scroll
// sideways, the rows are cards and the panel opens as a bottom sheet. The filters are kept for the tab (S.tsm); only the
// saved views are stored (localStorage, per firm; the tab's own copy when the browser keeps nothing). Each count is of
// the rows the search and the other filters keep. The financial year is the page's own (this year): no year choice
const isLinked = (r) => r.kind === "client" && r.c.w === YES;
const CHIPS = [["all", "All"], ["need", "Needs attention"], ["reading", "Reading now"], ["ok", "Up to date"], ["open", "Open in Tally now"], ["away", "Not open in Tally"], ["free", "Not linked"]];
const CHIP_DOT = { need: "warn", reading: "read", ok: "ok", away: "idle", free: "ring" };
const G_MA = [["done", "Up to date"], ["reading", "Reading or waiting"], ["none", "Not brought yet"], ["why", "Not done"]];
const G_EN = [["up", "Up to date"], ["going", "Bringing"], ["behind", "Days to bring"], ["upload", "Tally did not send"], ["held", "Paused or stopped"], ["none", "Not brought yet"]];
const G_LAST = [["any", "Any time"], ["today", "Today"], ["week", "In the last 7 days"], ["older", "Older than 7 days"], ["never", "Never"]];
const G_OPEN = [["any", "Open or not"], ["open", "Open in Tally now"], ["away", "Not open in Tally"]];
const SORTS = [["need", "Needs attention first"], ["open", "Open in Tally first"], ["name", "Client name A–Z"], ["last", "Last entry, newest"], ["days", "Most days to bring"]];
const NO_F = { chip: "all", fma: [], fen: [], flast: "any", fopen: "any", fpc: [] };
const VIEWS = [["all", "All clients", {}], ["need", "Needs attention", { chip: "need" }], ["books", "Bringing books", { fen: ["going"] }], ["upload", "Tally did not send", { fen: ["upload"] }]];
const arr = (v) => (Array.isArray(v) ? v : []);
const fOf = (ui) => ({ chip: ui.chip || "all", fma: arr(ui.fma), fen: arr(ui.fen), flast: ui.flast || "any", fopen: ui.fopen || "any", fpc: [...new Set(arr(ui.fpc).flatMap(fpcIds).map(pcRep))], sort: ui.sort || "need", dir: ui.dir === -1 ? -1 : 1 });
const viewSig = (f) => JSON.stringify([f.chip || "all", [...arr(f.fma)].sort(), [...arr(f.fen)].sort(), f.flast || "any", f.fopen || "any", [...arr(f.fpc)].sort(), f.sort || "need", f.dir === -1 ? -1 : 1]);
// "open" | "away" | "" (not linked): the In Tally column, its chips "Open in Tally now" / "Not open in Tally", the filter,
// their counts and the sort
// next-open-own-login (the owner, 03-Dec-2026, again: "show only tally opened on the computer on which it is opened"; a
// client said Open for him because two OTHER Windows logins had it open in their Tally, his own did not): "open" only when
// the company is open in the Tally of the login this browser is on (row.o: this login's own bridge, localOpen "yes").
// Open only in another login's Tally: "Not open" here (the State column's line may still say it is read from another
// login's Tally: row.where, farLine). No bridge of this login reachable (a laptop, or a login without FinCom Bridge):
// nothing is open in this person's Tally, so nothing is "Open"; the State line says where it is read from. Which
// companies are read, the row's state and button, Check again's read and its words still go by any Tally of the firm
// (openAnywhere: pageOf, mastersPage, Again, Again.why): behaviour, not this column. seen: kept for the callers
function inTally(r, p, seen) {   // eslint-disable-line no-unused-vars
  // (Tally tell: the cloud says the company is not open where FinCom can read it: never "Open", in the cell or its chip)
  if (isLinked(r)) { const t = r.cid ? tellRow(r.cid, r.company) : null; return !(t && t.away) && r.o.w === YES ? "open" : "away"; }
  return p.kind === "open" || p.kind === "company" ? "open" : "";
}
// a view kept before next-fix-no-names holds the computer's name: the keys of that name (their ids), as the filter keeps
// it now: EVERY key of that name (each login's key on a shared server), worked out again at each drawing, so a view
// opened before the computers were read matches once they are
const fpcIds = (y) => { let ds = []; try { ds = tallyDevs(); } catch (e) { ds = []; } if (ds.some((d) => d.id === y)) return [y];
  const k = String(y).trim().toLowerCase(), m = ds.filter((x) => { const i = x.info || {}; return [i.computer, (i.beat || {}).computer, String(x.name || "").split(" · ")[0]].some((n) => { const v = String(n || "").trim().toLowerCase(); return !!v && (v === k || v.split(".")[0] === k); }); });
  return m.length ? m.map((d) => d.id) : [y]; };
if (typeof window === "object") window.FCTsmViews = { fpcIds };   // (the tests ask it: tests/run_no_names.py)
// the Tally computer filter (next-fix-no-names): a computer key by its id, shown by its label ("Computer 2", "This computer"),
// never its name or a Windows login
// one option a computer (next-fix-no-names, the review's M3): each key stands for its label's first key, so two logins'
// keys of one computer are one option, and a view keeping either matches both (src: app/src/lib/pcName.js PcName.rep)
const pcRep = (id) => (id && typeof PcName === "object" && PcName.rep ? PcName.rep(id) : id);
const pcWordOf = (id, devs) => { const d = devs.get(id); if (!d) return ""; const w = typeof tallyPcLabel === "function" ? tallyPcLabel(d) : "the Tally computer"; return w.charAt(0).toUpperCase() + w.slice(1); };
// the companies FinCom keeps (tally_companies, as coRows reads them) by name, worked out once while they stay the same
let CO_BY = { a: null, b: null, n: -1, m: new Map() };
function coBy() {
  const a = (typeof TLight === "object" && TLight.st && TLight.st.cos) || null, b = (typeof TCloud === "object" && TCloud.pane && TCloud.pane.companies) || null, n = arr(a).length + arr(b).length;
  if (CO_BY.a !== a || CO_BY.b !== b || CO_BY.n !== n) { const m = new Map();
    [].concat(arr(a), arr(b)).forEach((x) => { if (!x || !x.device_id) return; const k = coKey(x.company); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
    CO_BY = { a, b, n, m }; }
  return CO_BY.m;
}
function pcOfRow(r, devs, by) {
  if (!isLinked(r)) return "";
  const rs = by.get(coKey(r.company)) || [], l = rs.find((x) => String(x.client_id || "") === String(r.cid) && x.device_id) || rs.find((x) => x.device_id);
  const d = l && devs.get(l.device_id);
  return d ? d.id : "";
}
// a row's place in each filter: {s: chips, m, e: [entries], l: [last entry], io, pc, days, lm, nm, i}
function tagsOf(r, i, seen, devs, now, by) {
  const L = isLinked(r), m = L ? mastersOf(r.cid, r.company) : null, p = pageOf(r, seen, m), io = inTally(r, p, seen), s = [];
  const e = L ? entriesOf(r.cid, m, r.last) : null, es = e ? e.st : "";
  // (review S6: masters waiting for the company to be opened or a quiet moment (idle) are not "Reading now")
  // (the owner, 30-Dec-2026: "why showing 26 reading now when tally is not opened at all": only a company open in a live
  // Tally of the firm now (this login's, or seen: openAnywhere), its reading not paused or stopped)
  const reading = L && (r.o.w === YES || seen.has(coKey(r.company))) && es !== "paused" && es !== "stopped" && m.st !== "why" && !(m.st === "waiting" && m.idle) && (p.kind === "reading" || (p.kind === "waiting" && !m.idle) || runBusy(r.cid) || m.st === "reading" || m.st === "waiting" || es === "going" || es === "after");
  if (p.need) s.push("need");
  if (reading) s.push("reading");
  if (L && p.kind === "ok" && !reading && m.st === "done" && (es === "uptodate" || es === "done")) s.push("ok");
  if (io) s.push(io);
  if (p.kind === "free" || p.kind === "open" || p.kind === "company") s.push("free");
  const en = !L ? [] : [es === "uptodate" || es === "done" ? "up" : es === "after" || es === "going" ? "going" : es === "paused" || es === "stopped" ? "held" : es];
  // Upload needed: the row's button is the Day Book upload, or days of its book Tally did not send wait for one (what is
  // already read: nothing is asked for the filters)
  if (L && ((r.act && (r.act.kind === "upload" || r.act.kind === "wait")) || (e.b && e.b.pull && arr(e.b.pull.upload).length))) en.push("upload");
  const lm = Date.parse(r.last || "") || 0;
  const l = !lm ? ["never"] : now - lm < 7 * 86400e3 ? (ISTD(lm) === ISTD(now) ? ["today", "week"] : ["week"]) : ["older"];
  let days = e && es === "behind" ? (typeof e.days === "number" ? e.days : parseInt(e.sub, 10) || 0) : 0;
  if (!days && r.act && r.act.kind === "bring") { try { days = daysOf(r.act.need).length; } catch (x) { days = 0; } }
  return { r, i, s, m: m ? (m.st === "waiting" ? (m.idle ? "none" : "reading") : m.st) : "", e: en, l, io, pc: pcRep(pcOfRow(r, devs, by)), days, lm, nm: String(r.client || shown(r.company)).toLowerCase() };
}
// a row kept by the filters; skip: the one group its own counts leave out
function keeps(t, f, skip) {
  return (skip === "chip" || f.chip === "all" || t.s.includes(f.chip)) && (skip === "fma" || !f.fma.length || f.fma.includes(t.m))
    && (skip === "fen" || !f.fen.length || f.fen.some((k) => t.e.includes(k))) && (skip === "flast" || f.flast === "any" || t.l.includes(f.flast))
    && (skip === "fopen" || f.fopen === "any" || t.io === f.fopen) && (skip === "fpc" || !f.fpc.length || f.fpc.includes(t.pc));
}
const SORT_BY = { need: (a, b) => a.i - b.i, open: (a, b) => (b.io === "open") - (a.io === "open"), name: (a, b) => a.nm.localeCompare(b.nm, "en"), last: (a, b) => b.lm - a.lm, days: (a, b) => b.days - a.days };
// the saved views: [{name, f}], this browser's, per firm
// (no firm known yet: no saved views, never a key shared between firms)
const firmId = () => String((typeof Cloud === "object" && Cloud.st && Cloud.st.firm) || (S.account && S.account.firm && S.account.firm.id) || "");
const VKEY = () => (firmId() ? "fincom:tally-views:" + firmId() : "");
// a stored view as the page can use it: a chip, a sort and choices it knows, else left out
const cleanView = (x) => { if (!x || typeof x.name !== "string" || !x.name.trim() || !x.f || typeof x.f !== "object") return null;
  const f = x.f, ks = (o) => o.map((y) => y[0]), only = (v, o) => arr(v).filter((y) => ks(o).includes(y));
  return { name: x.name.trim().slice(0, 40), f: { chip: ks(CHIPS).includes(f.chip) ? f.chip : "all", fma: only(f.fma, G_MA), fen: only(f.fen, G_EN), flast: ks(G_LAST).includes(f.flast) ? f.flast : "any",
    fopen: ks(G_OPEN).includes(f.fopen) ? f.fopen : "any", fpc: arr(f.fpc).filter((y) => typeof y === "string" && y), sort: ks(SORTS).includes(f.sort) ? f.sort : "need", dir: f.dir === -1 ? -1 : 1 } }; };
function savedViews() {
  const ui = UI(), k = VKEY();
  if (ui.vk !== k) { ui.vk = k; ui.views = [];
    if (k) try { const v = JSON.parse(localStorage.getItem(k) || "[]"); if (Array.isArray(v)) ui.views = v.map(cleanView).filter(Boolean).slice(0, 50); } catch (e) { /* storage blocked: the tab's own */ } }
  return ui.views;
}
function keepViews(list) { const ui = UI(), k = VKEY(); ui.views = list; if (k) try { localStorage.setItem(k, JSON.stringify(list)); } catch (e) { /* storage blocked: kept for the tab */ } render(); }
const viewApply = (f) => set(Object.assign({}, NO_F, { sort: "need", dir: 1 }, f, { fma: arr(f.fma), fen: arr(f.fen), fpc: arr(f.fpc) }));
const X = <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>;
function Views({ f }) {
  const ui = UI(), list = savedViews(), sig = viewSig(f), [name, setName] = useState("");
  // (a saved view the same as a built-in one: shown by its own name, so it can be removed)
  const s = list.find((v) => viewSig(v.f) === sig), b = !s && VIEWS.find((v) => viewSig(Object.assign({}, NO_F, { sort: "need", dir: 1 }, v[2])) === sig);
  const cur = b ? b[0] : s ? "saved:" + s.name : "";
  const save = () => { const n = name.trim().slice(0, 40); if (!n) return;
    const { sort, dir, chip, fma, fen, flast, fopen, fpc } = f;
    keepViews(list.filter((v) => v.name.toLowerCase() !== n.toLowerCase()).concat({ name: n, f: { chip, fma, fen, flast, fopen, fpc, sort, dir } }));
    setName(""); set({ saving: false }); };
  return <div className="tpf-views" data-tpf-views="">
    <label className="tpf-lab" htmlFor="tpf-view">View</label>
    <select id="tpf-view" className="tpf-sel" data-tpf-view="" value={cur} onChange={(ev) => { const v = ev.target.value, x = VIEWS.find((y) => y[0] === v), y = list.find((z) => "saved:" + z.name === v);
      if (x) viewApply(x[2]); else if (y) viewApply(y.f); }}>
      {!cur && <option value="">Custom</option>}
      {VIEWS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}
      {list.length > 0 && <optgroup label="Saved views">{list.map((v) => <option key={v.name} value={"saved:" + v.name}>{v.name}</option>)}</optgroup>}
    </select>
    {s && <button type="button" className="btn tpf-btn" data-tpf-remove={s.name} aria-label={"Remove view " + s.name} onClick={() => keepViews(list.filter((v) => v !== s))}>Remove view</button>}
    {!firmId() ? null : !ui.saving ? <button type="button" className="btn tpf-btn" data-tpf-save="" onClick={() => set({ saving: true })}>Save view</button>
      : <form className="tpf-save" data-tpf-save-form="" onSubmit={(ev) => { ev.preventDefault(); save(); }}>
        <input type="text" className="tpf-sel" data-tpf-save-name="" aria-label="Name of the view" placeholder="Name of the view" maxLength={40} value={name} autoFocus onChange={(ev) => setName(ev.target.value)} />
        <button type="submit" className="btn primary tpf-btn" data-tpf-save-ok="" disabled={!name.trim()}>Save</button>
        <button type="button" className="btn tpf-btn" data-tpf-save-cancel="" onClick={() => { setName(""); set({ saving: false }); }}>Cancel</button></form>}
  </div>;
}
function Group({ k, legend, opts, n, f, multi }) {
  const v = f[k];
  return <fieldset className="tpf-group" data-tpf-group={k}><legend className="tpf-legend">{legend}</legend>
    {opts.map(([o, w]) => { const on = multi ? v.includes(o) : v === o, c = n[o] || 0, off = !on && !c && o !== "any";
      return <label key={o} className={"tpf-opt" + (off ? " off" : "")} data-tpf-opt={k + ":" + o}>
        <input type={multi ? "checkbox" : "radio"} name={"tpf-" + k} checked={on} disabled={off}
          onChange={() => set({ [k]: multi ? (on ? v.filter((x) => x !== o) : v.concat(o)) : o })} />
        <span className="tpf-w">{w}</span><span className="tpf-n" data-tpf-n={c}>{c}</span></label>; })}
  </fieldset>;
}
function SortSel({ f, where, id }) {
  return <select id={id} className="tpf-sel" data-tpf-sort={where} aria-label="Sort clients" value={f.sort} onChange={(ev) => set({ sort: ev.target.value, dir: 1 })}>
    {SORTS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select>;
}
// a column head that sorts: a press sorts by it, a second press the other way
function SortTh({ k, f, children, className }) {
  const on = f.sort === k, up = on && (k === "last" ? f.dir === -1 : f.dir === 1);
  return <th className={className} aria-sort={on ? (up ? "ascending" : "descending") : "none"} data-tpf-th={k}>
    <button type="button" className={"tpf-th" + (on ? " on" : "")} data-tpf-head={k} onClick={() => set(on ? { dir: -f.dir } : { sort: k, dir: 1 })}>{children}
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d={on ? (f.dir === 1 ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6") : "M6 15l6 6 6-6M6 9l6-6 6 6"} /></svg></button></th>;
}
// the Filters panel: in the card on a wide screen; on a phone (≤ 640 px) a bottom sheet: a modal dialog, its heading
// focused, Escape closes it (focus back to Filters), the page behind does not scroll
const PHONE = "(max-width: 640px)";
function Sheet({ close, children }) {
  const phone = typeof matchMedia === "function" && matchMedia(PHONE).matches;
  useEffect(() => {
    const key = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); close(); } };
    document.addEventListener("keydown", key);
    let html = null, was = "";
    if (phone) { html = document.documentElement; was = html.style.overflow; html.style.overflow = "hidden";
      const t = document.querySelector("#app [data-tpf-sheet-title]"); if (t) t.focus({ preventScroll: true }); }
    return () => { document.removeEventListener("keydown", key); if (html) html.style.overflow = was; };
  }, [phone]);
  return <div className="tpf-panel" id="tpf-panel" data-tpf-panel="" role={phone ? "dialog" : "region"} aria-modal={phone ? "true" : undefined} aria-label="Filters">{children}</div>;
}
function Table({ rows, download, oneDl, cs, x, checkAgain }) {
  const ui = UI(), seen = openAnywhere(), f = fOf(ui), now = Date.now();
  let devs = new Map(); try { devs = new Map(tallyDevs().map((d) => [d.id, d])); } catch (e) { devs = new Map(); }
  const q = String(ui.q || "").trim().toLowerCase(), by = coBy();
  const hit = (r) => matches(r, ui.q) || (!!q && [r.co && r.co.gstin, r.co && r.co.pan, r.r && r.r.gstin].some((v) => String(v || "").toLowerCase().includes(q)));
  const tg = rows.map((r, i) => (hit(r) ? tagsOf(r, i, seen, devs, now, by) : null)).filter(Boolean);
  const cnt = (skip, key) => tg.reduce((n, t) => { if (keeps(t, f, skip)) { n.any = (n.any || 0) + 1; [].concat(t[key]).forEach((v) => { if (v) n[v] = (n[v] || 0) + 1; }); } return n; }, {});
  const nC = cnt("chip", "s"); nC.all = nC.any || 0;
  const nM = cnt("fma", "m"), nE = cnt("fen", "e"), nL = cnt("flast", "l"), nO = cnt("fopen", "io"), nP = cnt("fpc", "pc");
  const pcs = [...new Set(tg.map((t) => t.pc).concat(f.fpc).filter((p) => p && devs.has(p)))].map((p) => [p, pcWordOf(p, devs)]).sort((a, b) => a[1].localeCompare(b[1], "en", { numeric: true }));
  const dir = f.dir, cmp = SORT_BY[f.sort] || SORT_BY.need;
  const kept = tg.filter((t) => keeps(t, f, "")).sort((a, b) => (f.sort === "need" ? dir * (a.i - b.i) : dir * cmp(a, b) || a.i - b.i));
  const list = kept.map((t) => t.r);
  const lab = (opts, ks) => ks.map((k) => (opts.find((o) => o[0] === k) || [k, k])[1]).join(", ");
  const tags = [f.chip !== "all" && ["chip", (CHIPS.find((c) => c[0] === f.chip) || [, f.chip])[1], { chip: "all" }],
    f.fma.length && ["fma", "Ledgers: " + lab(G_MA, f.fma), { fma: [] }], f.fen.length && ["fen", "Entries: " + lab(G_EN, f.fen), { fen: [] }],
    f.flast !== "any" && ["flast", "Last entry: " + lab(G_LAST, [f.flast]), { flast: "any" }], f.fopen !== "any" && ["fopen", lab(G_OPEN, [f.fopen]), { fopen: "any" }],
    f.fpc.length && ["fpc", "Tally computer: " + f.fpc.map((p) => pcWordOf(p, devs) || "a removed computer").join(", "), { fpc: [] }]].filter(Boolean);
  const nOn = tags.length, any = nOn > 0 || !!q;
  const clear = () => set(Object.assign({ q: "" }, NO_F));
  const w = headWords(rows), nc = rows.filter((r) => r.kind === "client").length, panel = !!ui.fpanel;
  const close = () => { set({ fpanel: false }); setTimeout(() => { const b = document.querySelector("#app [data-tpf-toggle]"); if (b) b.focus(); }, 0); };
  return <section className="tpt-sec" aria-label="Clients" data-tsm-table="" data-tsm-n={rows.length}>
    <div className="tpt-head"><div className="tpt-head-l"><h3 className="tpt-title" data-tpt-title="">{"Clients · " + nc}</h3>
      {any && <span className="tpf-showing" data-tpf-showing={list.length} data-tpt-filtered={list.length}>{"Showing " + list.length + " of " + rows.length + (rows.length === 1 ? " client" : " clients")}</span>}</div>
      <span className="sr-only" data-tsm-say=""><b className="tsm-fine">{w.fine}</b>{" "}<b className="tsm-need" data-tsm-need-n={rows.filter((r) => r.need).length}>{w.need}</b></span></div>
    {rows.length > 0 && <div className="tsm-card tpf" data-tpf="">
      <div className="tpf-bar">
        <label className="tpf-search"><span className="sr-only">Search clients</span>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" data-tsm-q="" placeholder="Search client, Tally company or GSTIN" aria-label="Search clients" value={ui.q || ""} onChange={(ev) => set({ q: ev.target.value })} /></label>
        <button type="button" className={"tpf-toggle" + (panel || nOn ? " on" : "")} data-tpf-toggle="" aria-expanded={panel ? "true" : "false"} aria-controls="tpf-panel"
          aria-label={nOn ? "Filters, " + nOn + " on" : "Filters"} onClick={() => set({ fpanel: !panel })}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          <span className="tpf-toggle-w">Filters</span>{nOn > 0 && <span className="tpf-count" data-tpf-count={nOn}>{nOn}</span>}</button>
        <span className="tpf-sortbar"><label className="tpf-lab" htmlFor="tpf-sort">Sort</label><SortSel f={f} where="bar" id="tpf-sort" /></span>
        {/* 2. the views in the bar (were above it, under the sticky Download bar) */}
        <Views f={f} />
      </div>
      <div className="tpf-chips" role="group" aria-label="State" data-tpf-chips="">
        {CHIPS.map(([k, cw]) => { const on = f.chip === k, c = nC[k] || 0;
          return <button key={k} type="button" className={"tpf-chip" + (on ? " on" + (k === "need" ? " warn" : "") : "")} data-tpf-chip={k} aria-pressed={on ? "true" : "false"}
            disabled={!on && !c && k !== "all"} onClick={() => set({ chip: k })}>
            {CHIP_DOT[k] && <Dot k={CHIP_DOT[k]} />}{k === "open" && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#17803D" strokeWidth="2.2" strokeLinecap="round"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>}
            {cw}<span className="tpf-n" data-tpf-n={c}>{c}</span></button>; })}
      </div>
      {panel && <div className="tpf-back" data-tpf-back="" onClick={close} />}
      {panel && <Sheet close={close}>
        <div className="tpf-sheet-head"><b className="tpf-sheet-title" tabIndex={-1} data-tpf-sheet-title="">Filters</b><button type="button" className="linkbtn" data-tpf-clear="sheet" onClick={clear}>Clear all</button></div>
        <div className="tpf-sheet-sort"><span className="tpf-legend">Sort</span><SortSel f={f} where="sheet" /></div>
        <div className="tpf-groups">
          <Group k="fma" legend="Ledgers" opts={G_MA} n={nM} f={f} multi />
          <Group k="fen" legend="Entries" opts={G_EN} n={nE} f={f} multi />
          <Group k="flast" legend="Last entry received" opts={G_LAST} n={Object.assign({}, nL, { any: nL.any || 0 })} f={f} />
          <Group k="fopen" legend="In Tally" opts={G_OPEN} n={Object.assign({}, nO, { any: nO.any || 0 })} f={f} />
          {pcs.length > 0 && <Group k="fpc" legend="Tally computer" opts={pcs} n={nP} f={f} multi />}
        </div>
        <button type="button" className="btn primary tpf-show" data-tpf-show={list.length} onClick={close}>{"Show " + list.length + (list.length === 1 ? " client" : " clients")}</button>
      </Sheet>}
      {any && <div className="tpf-tags" data-tpf-tags="">
        <span className="tpf-lab">Active:</span>
        {q && <button type="button" className="tpf-tag" data-tpf-tag="q" aria-label={"Remove search " + ui.q.trim()} onClick={() => set({ q: "" })}>{"Search: “" + ui.q.trim() + "”"}{X}</button>}
        {tags.map(([k, tw, off]) => <button key={k} type="button" className="tpf-tag" data-tpf-tag={k} aria-label={"Remove filter: " + tw} onClick={() => set(off)}>{tw}{X}</button>)}
        <button type="button" className="linkbtn tpf-clear" data-tpf-clear="" data-tpt-fclear="" onClick={clear}>Clear all</button></div>}
    </div>}
    <div className="tsm-card tpt">
      {!list.length && <div className="tsm-none" data-tsm-none={rows.length ? "match" : reading() ? "reading" : "none"}>{rows.length ? "No client matches. " : reading() ? readingWords() : "No client yet. "}
        {rows.length > 0 && <button type="button" className="linkbtn" data-tsm-showall="" onClick={clear}>Show all</button>}</div>}
      {list.length > 0 && <div className="tsm-scroll"><table className="tpt-grid nocards">
        <thead><tr><SortTh k="name" f={f}>Client · Tally company</SortTh><SortTh k="need" f={f}>State</SortTh><SortTh k="open" f={f}>In Tally</SortTh>
          <th>Ledgers</th><th>Entries</th><SortTh k="last" f={f}>Last entry</SortTh><th className="tpt-th-act">Action</th></tr></thead>
        <tbody>{list.map((r) => <Row key={r.key} row={r} download={download} oneDl={oneDl} seen={seen} cs={cs} x={x} checkAgain={checkAgain} />)}</tbody></table></div>}
    </div>
  </section>;
}
// (ux-wins: no longer drawn: a second "Advanced (for support)" right above the fold of that name, Tally.jsx ForSupport)
// eslint-disable-next-line no-unused-vars
function Foot() {
  // (next-buttons: the run_tally_clicks dead button: pressed while already open it did nothing visible; now it closes it)
  const open = !!(S.tallyMore || {}).support;
  return <div className="tpt-foot" data-tpt-foot="">
    <button type="button" className="linkbtn" data-tpt-advanced="" aria-expanded={open ? "true" : "false"} onClick={() => { S.tallyMore = Object.assign({}, S.tallyMore || {}, { support: !open }); render();
      if (!open) setTimeout(() => { const el = document.querySelector("#app [data-for-support]"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); }}>{open ? "Hide advanced (for support)" : "Advanced (for support)"}</button></div>;
}
// ---------- the top: this login's Tally in one line, with Check again (and See the 6 steps while a step is not done)
function Top({ cs, own, rows, checkAgain, ready, shown, beat }) {
  // the steps' toggle follows what is shown (also steps asked for elsewhere, Connect another computer): hiding them ends that ask
  const steps = () => shown ? (S.tallyGuide = {}, set({ open: false, again: 0 })) : set({ open: true });
  const [ck, setCk] = useState(false), said = saidNow();
  // Check again does what a refresh does for the connection (checkAll), then says what it found (the steps' too: UI().said)
  const again = () => { setCk(true); checkAll(checkAgain).then(keepSaid).finally(() => { setCk(false); render(); }); };
  const T = ownTallys(own), ok = T.tallys.filter((t) => t.ok), off = T.tallys.filter((t) => !t.ok), names = (own && own.names) || new Map();
  const login = cs.mode === "login", down = login && !!cs.now && cs.now.n <= 4;
  const last = rows.filter((r) => r.kind === "client" && r.c.w === YES && r.o.w === YES && r.last).map((r) => r.last).sort().pop() || "";
  const lastAny = rows.filter((r) => r.kind === "client" && r.c.w === YES && r.last).map((r) => r.last).sort().pop() || "";
  const o = own || {}, far = o.state === "ok" && o.far, kw = login ? keepWaitWords((((o.own || {}).beat) || {}).keepWait) : "";
  let dot, title, sub;
  // bridge 2.5.10: every bridge of the firm silent over 10 minutes (lib/bridgeStop.js): said first; one back by itself
  let stop = null, back = null;
  try { const dv = tallyDevs(); stop = bridgeStopped(dv); back = stop ? null : bridgeBack(dv); } catch (e) { stop = back = null; }
  // (review of round 0, L2: a bridge kept from before sign-out, the browser not let in: step 1 says it all, one action)
  // (review of round 2, 2: the browser may not look, so it cannot tell "stopped" from "not allowed": step 1's leave only)
  const kept = !!(cs.now && cs.now.kept), leave = down && ["blocked", "ask"].includes(cs.now.hook);
  // (check round 1, states 2: only the browser's real leave (blocked: this browser's own fact of a bridge here); a laptop on
  // "denied" keeps base's "stopped answering" title above step 1, as its signs say)
  if (kept || (leave && blocked())) stop = back = null;
  // (review of round 1, L2: step 1's Allow is the one action: no Check again beside it; round 2, L6: nor beside its own)
  const ask = down && cs.now.hook === "ask";
  if (!ready) { dot = "idle"; title = "Looking for your Tally…"; sub = ""; }
  else if (stop) { dot = "warn"; title = stop.title; sub = stop.todo; }
  // a computer with no bridge of its own (a laptop, a Mac): next-tally-own-status (the owner, 13-Nov-2026): grey, "No
  // Tally on this computer", and the data's line (clients linked, the last entry): nothing of another's Tally, open or
  // closed, and no count of the firm's bridges or of the companies open in them
  else if (cs.mode === "laptop") { dot = "idle"; title = NO_TALLY;
    sub = [nOfW(rows.filter((r) => r.kind === "client" && r.c.w === YES).length, "client linked", "clients linked"), lastAny ? "last entry " + lastWords(lastAny) : ""].filter(Boolean).join(" · "); }
  else if (cs.mode === "error" || !login) { dot = "idle"; title = "Tally"; sub = "The state could not be worked out just now."; }
  else if (down) { dot = "warn"; title = (kept ? "Not confirmed yet: step " : "Not connected yet: step ") + cs.now.n + " of 6"; sub = ask ? "Do the step below: press Allow. Nothing else is needed." : "Do the step below, then press Check again." + (leave && !cs.now.noDl ? "" : " Nothing else is needed."); }
  else { dot = "ok"; title = "Connected to Tally";
    const busy = (((o.own || {}).beat) || {}).tallyState === "busy" && !names.size;   // (TALLY-02: a busy Tally names no company yet)
    sub = [busy ? "Tally is busy" : ok.length > 1 ? ok.length + " Tallys open" : "Tally is open",
      busy ? "" : nOfW(names.size, "company open", "companies open"), last ? "last entry " + lastWords(last) : ""].filter(Boolean).join(" · "); }
  // (review of round 3, L4: the Allow line shows and the step to do has its own Check again: that one only)
  const dupCk = ready && far === "blocked" && down && !!cs.now.act && cs.now.act.kind === "check";
  // (review of round 4, 11: the Allow line's own Allow is the one action: no Check again beside it)
  const allowGo = ready && far === "blocked" && LOCALB.perm === "prompt";
  const many = !down && login && (T.tallys.length > 1 || T.unknown.length > 0 && ok.length > 1);
  return <section className="tsm-card tpt-top" aria-label="Your Tally" data-tsm-top={down ? "down" : login ? "up" : cs.mode} data-tsm-head="" data-tsm-stopped={stop ? "" : undefined}>
    <div className="tpt-top-main"><Dot k={dot} /><div className="tpt-top-words"><div className="tpt-top-title" data-tsm-top-title="">{title}</div>
      {sub && <div className="tsm-note" data-tsm-top-sub="">{sub}</div>}
      {many && T.tallys.map((t) => <div key={t.port} className="tsm-note" data-tsm-top-tally={t.port}>{"port " + t.port + " · " + t.state + (t.ok ? " · " + nOfW(t.names.length, "company", "companies") : cs.steps[2] && cs.steps[2].state !== "done" ? " · what to do: step 3" : "")}</div>)}
      {!many && off.length > 0 && !down && off.map((t) => <div key={t.port} className="tsm-note" data-tsm-top-tally={t.port}>{"port " + t.port + " · " + t.state}</div>)}
      {/* next-fix-local-allow: the browser may not reach this login's bridge, FinCom's cloud hears it: one optional line */}
      {ready && far === "blocked" && <AllowOpt key={(o.own || {}).how || ""} onAllow={LOCALB.perm === "prompt" ? () => { askAllow(); render(); setTimeout(render, 1600); } : null} busy={!!LOCALB.busy} noBox={!!LOCALB.noBox} />}
      {ready && far && far !== "blocked" && <div className="tsm-note" data-tsm-bridge-say="far">This browser does not reach FinCom Bridge on this computer now. Shown: what that bridge last sent to FinCom’s cloud.</div>}
      {ready && o.unsure && <div className="tsm-note" data-tsm-unsure="">Showing your bridge (not confirmed).</div>}
      {/* next-tally-progress (the owner's Mac): this computer's own check, never holding the page; the rest is the cloud's */}
      {cs.mode === "laptop" && <div className="tsm-note" data-tsm-nobridge="">{LOCALB.busy ? "Looking for a bridge on this computer…" : "No bridge on this computer"}</div>}
      {/* FinCom Bridge 2.5.5: why this login's bridge waits to read (its own words); an older bridge sends none */}
      {kw && <div className="tsm-note tpt-wait" data-tsm-top-wait="" role="status">{kw}</div>}
      {ready && stop && title !== stop.title && <div className="tsm-note bad" data-tsm-top-stopped="" role="status">{stop.title + ". " + stop.todo}</div>}
      {ready && back && <div className="tsm-note" data-tsm-top-back={back.why} role="status">{back.text}</div>}
      {said && !ck && <div className="tsm-note" data-tsm-top-checked="" data-checked="" role="status">{said}</div>}
      {/* next-tally-simple2: a posting this computer's bridge holds (StuckJobs: Stop posting), one line in this card */}
      <PostingWait beat={beat} hook="panel" /></div></div>
    <span className="tpt-top-acts">
      {/* next-tally-simple2: How to connect opens the six steps under this card */}
      {cs.mode === "laptop" && <button type="button" className="linkbtn" data-tsm-steps-link="laptop" aria-expanded={shown ? "true" : "false"} onClick={steps}>{shown ? "Hide how to connect" : "How to connect"}</button>}
      {login && !down && <button type="button" className="linkbtn" data-tsm-steps-link="" aria-expanded={shown ? "true" : "false"} onClick={steps}>{shown ? "Hide how to connect" : "How to connect"}</button>}
      {!leave && !dupCk && !allowGo && <button type="button" className="btn tpt-btn" data-tsm-top-check="" disabled={ck} onClick={again}>{ck ? "Checking…" : "Check again"}</button>}</span>
  </section>;
}
// not connected and no client in the table: the short card (the design's "Clients and Tally" under the steps)
function ShortCard({ rows, cs }) {
  const linked = rows.filter((r) => r.kind === "client" && r.c.w === YES).length;
  return <section className="tsm-card tpt-short" data-tsm-short=""><b>Clients</b>
    <div className="tsm-note">{"Your clients and their Tally companies show here once step " + (cs.now ? cs.now.n : 4) + " is done." + (linked ? " " + nOfW(linked, "client is", "clients are") + " already linked; they reconnect by themselves." : "")}</div></section>;
}
// for Advanced (for support): the day check of every client (next-tally-own-status: the line "Computers with Tally: N
// connected" is gone, a person is told of their own Tally only)
export function SupportTools({ checkAgain }) {
  // (the rows as the page last worked them out: rowsFor would replace the page's own options, its focused client)
  const rows = rowsLast(), on = checking();
  let st = null; try { st = bridgeStopped(tallyDevs()); } catch (e) { st = null; }
  return <div className="tsm-support" data-tsm-support="">
    {st && <div className="tsm-note bad" data-tsm-support-stopped="">{stoppedWhere(st, pcRawOf(st.dev))}</div>}
    <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}><button type="button" className="btn small" data-tsm-check="" disabled={on} onClick={() => checkTallyNow(rows, checkAgain)}>{on ? "Checking Tally…" : "Check every client for changes in Tally"}</button></div>
    <Said k="checkall" hook="check-all" />
  </div>;
}

// the page above For support. installed: a bridge of the firm heard this week (the guided box counts it only when this user
// has a bridge of their own: ownState);
// download: the one Download FinCom Bridge (this site's latest.json); connectPanel: step 1's Download, Open it, Type its code
// reliability (11-Nov-2026): a read of FinCom's cloud that failed (the computers, the summary, the checks, the masters'
// progress: TStale, src/js/49) is said once above the table, with the time of what is shown; never told as Tally's state
export function StaleNote() {
  const st = typeof TStale === "object" ? TStale.now() : null;
  return st ? <p className="note warn" data-tally-stale={st.at || 0} role="status" style={{ margin: "6px 0" }}>{st.words + " \u00b7 " + (st.at ? "showing what FinCom last knew, " + st.as : st.as)}</p> : null;
}
export default function SimpleTally({ installed, ready = true, download, sha, checkAgain, connectPanel, latest = "", office = null, noTable = false }) {
  const ui = UI(), g = S.tallyGuide || {}, now = Date.now();
  const focus = g.cid && g.at && now - g.at < GUIDE_MS ? g.cid : (S.tallyFocus || "");
  // next-tally-own-login: everything above For support is this user's own FinCom Bridge and Tally (ownState), never another
  // Windows login's on the same server
  let own; try { own = ownState(); } catch (e) { own = { state: "none" }; }
  // next-tally-table: the rows as last worked out (lib/tallySimple.js rowsFor: off the drawing, a few clients at a time),
  // at the very first drawing each client with its Tally company at once; the rest fills in as it is worked out
  const R = rowsFor({ focus }), rows = R.rows, x = R.extra || { unlinked: [], open: null, best: null, just: "", linkedN: rows.filter((r) => r.c.w === YES).length };
  const unlinked = x.unlinked, v = ++DRAWN;
  useEffect(() => { booksLoad(rows.filter((r) => r.kind === "client" && r.c.w === YES).map((r) => r.cid)); countLedgers(rows); });
  // bridge 2.5.3: this Windows login's own bridge, looked for once for the tab, once the firm's computers are read (their
  // ports are asked too); never from a drawing (next-fix-probe-loop)
  useEffect(() => { if (ready) lookOnce(); }, [ready]);
  // from a client's "Open Tally page", the bell, the Tally icon (openTallyFor: S.tallyFocus): its row is marked here and
  // brought into view; Advanced (for support) stays closed (next-bell-tally, the owner: "it should go to the basic Tally
  // page"); the row's More ▾ has the client's Change and Unlink
  // "Open Companies in Tally" (openConnectTally(4) with no client, e.g. Settings › Books in the cloud): that list is under For support
  useEffect(() => { if (g.at && (g.step || 0) >= 4 && !g.cid && !(S.tallyMore || {}).support) { S.tallyMore = Object.assign({}, S.tallyMore, { support: true }); render(); } }, [g.at]);
  useEffect(() => { if (!focus) return; const t = setTimeout(() => { const e = document.querySelector("#app [data-tsm-row][data-focus]"); if (e && e.scrollIntoView) e.scrollIntoView({ block: "center" }); }, 120); return () => clearTimeout(t); }, [focus]);
  // openConnectTally(1..3): the steps shown (and forced open) for a while
  const forced = (!!ui.again && now - ui.again < GUIDE_MS) || (g.step === 1 && !!g.at && now - g.at < GUIDE_MS);
  const asked = !!g.at && g.step >= 1 && g.step <= 3 && now - g.at < GUIDE_MS;
  // next-tally-connect-steps: the six steps of this login (lib/connectSteps.js), from the same rows and the same own state
  let cs; try { cs = connectSteps({ latest, rows: R.extra ? rows : null, rowsWait: !R.extra, extra: R.extra }); } catch (e) { cs = { mode: "error", login: "", steps: [], now: null }; }
  const expanded = cs.mode === "laptop" || cs.mode === "error" || !!cs.now || forced || ui.open || asked;
  const open = x.open, best = x.best;
  const strip = unlinked.length > 0 && !(expanded && cs.now && cs.now.key === "link");
  // one Download on the page while step 1 asks for it (the rows and the header say the words only)
  const oneDl = !!ready && !!cs.now && cs.now.n === 1;
  useEffect(() => { if (ready && cs.now && cs.now.hook === "checking") lookOnce(); });
  // next-tally-page-redesign: the top line, Connect Tally's six steps (while steps 1-4 are not done, or asked for), the one
  // table (the short card instead while not connected and no client is in it); Advanced (for support) is the page's (Tally.jsx)
  const down = cs.mode === "login" && !!cs.now && cs.now.n <= 4;
  // (a laptop with a bridge of the firm heard now: the steps only when asked for, "How to connect"; nothing is said of
  // that bridge or its Tally: next-tally-own-status)
  const officeUp = cs.mode === "laptop" && bridgesUp();
  const showGuide = cs.mode === "laptop" ? !officeUp || forced || ui.open || asked : cs.mode !== "login" || down || forced || ui.open || asked;
  const beat = ((own.own || {}).beat) || null;
  // ux-wins: the big Download FinCom Bridge above the page shows only while it is needed (tallySimple.css): not while
  // step 1 has the one Download ("step"), nor once this login's bridge runs ("have": it is under Advanced then)
  const dl = !ready ? undefined : oneDl ? "step" : cs.mode === "login" && cs.steps[0] && cs.steps[0].state === "done" && cs.steps[0].hook !== "older" ? "have" : undefined;
  return <div className="tsm" data-tally-simple="" data-tsm-dl={dl} data-tsm-own={own.state} data-tsm-own-from={own.from || undefined} data-tsm-own-how={(own.own && own.own.how) || undefined} data-tsm-rows={R.extra ? "done" : "quick"}>
    <Part name="top" v={v}><Top cs={cs} own={own} rows={rows} checkAgain={checkAgain} ready={ready} shown={!!ready && showGuide} beat={beat} /></Part>
    <StaleNote />
    {office}
    {!noTable && strip && !(ready && R.extra && cs.mode === "login") && <Part name="strip" v={v}><Strip key={coKey(open.company)} r={open} best={best} more={unlinked.length - 1} /></Part>}
    {ready && showGuide && <Part name="guided box" v={v}><Guide cs={cs} collapsed={!expanded} forced={forced} asked={!!g.at && (g.step || 0) <= 3 && now - g.at < GUIDE_MS} connectPanel={connectPanel} download={download} checkAgain={checkAgain} /></Part>}
    {noTable ? null : down && ready && R.extra && !rows.length ? <Part name="short" v={v}><ShortCard rows={rows} cs={cs} /></Part>
      : <Part name="table" v={v} fallback={() => <PlainTable />}><Table rows={rows} download={download} oneDl={oneDl} cs={cs} x={R.extra} checkAgain={checkAgain} /></Part>}
    {!(typeof window === "object" && window.FCNewLook && window.FCNewLook.on()) && <Part name="computers" v={v}><TellPcs /></Part>}
  </div>;
}
