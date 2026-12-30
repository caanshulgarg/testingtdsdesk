// Clients' books (the owner's approved v4 design, 30-Dec-2026: "client list should always be there"; "tally symbol or Zoho
// or quickbooks in column"): the new look's Tally page, top to bottom:
//   1. one compact line about THIS person's Tally (green connected / red not connected, the same rule as the Tally sign:
//      lib/ownBridge.js icon()), Check again and Download FinCom Bridge <latest> always; an amber line when this login's
//      bridge is old; a red line when the bridges stopped
//   2. "Clients · N", the search and 4 chips (All · Needs you · Up to date · Not linked), and EVERY client, always: Client ·
//      Books in (our own T / Z / QB marks, never a company's logo) · Status (one of 5 words, lib/cbStatus.js) · Last read ·
//      one button. A row opens in place (what to do, the figures, the More links); Link ▾ opens "Where are X's books?"
//      under the row (Tally; Zoho Books and QuickBooks "Coming soon")
//   3. "FinCom Bridge in the office", folded (parts/BridgeUp.jsx Office)
// A re-layout of the Tally page's rows (parts/TallySimple.jsx: the same rows, states, reads and buttons: useRowBits,
// MoreRow, Again, GuidPick); nothing new is asked of the bridge, of Tally or of FinCom's cloud. No computer's name and no
// Windows login on this page.
import { useEffect, useState } from "react";
import "./clientBooks.css";
import { useRowBits, MoreRow, Again, ConnectBtn, GuidPick, NearPick, StaleNote, openAnywhere, countLedgers, pageOf, lastWords, canWrite, bridgeStopped, bridgeBack } from "./TallySimple.jsx";
import { ChangePick, booksLoad, runPress, runWords, companyRows } from "./TallyCompanies.jsx";
import { rowsFor, matches, lookOnce, checkAll, YES } from "../lib/tallySimple.js";
import { tallyDevs } from "../lib/tallyState.js";
import { mastersOf, entriesOf, MastersCell, EntriesCell } from "./TallyProgress.jsx";
import { TellLine } from "./TallyTell.jsx";
import { Said, saidOf, busyOf, VIEW_ONLY } from "./TallyBtn.jsx";
import { TURN_FROM } from "./TallyFetch.jsx";
import { connectSteps } from "../lib/connectSteps.js";
import { icon as ownIcon, askAllow, LOCALB, blocked as ownBlocked } from "../lib/ownBridge.js";
import { verState } from "../lib/bridgeVer.js";
import { ownVer, Office } from "./BridgeUp.jsx";
import { FL, useWatch, CodeBox } from "./TallyFirstLink.jsx";
import { oneState, CompaniesCard } from "./TallyOnePage.jsx";
import { setupOf, useSetup, checkAgain, useGuideRefresh } from "../screens/Tally.jsx";
import { statusOf, WORDS, CLS, ACT, CHIPS, inChip, chipCounts, byNeed } from "../lib/cbStatus.js";

const shown = (s) => String(s || "").replace(/\s+/g, " ").trim();
const UI = () => (S.cbUi = S.cbUi || { chip: "all", q: "", open: "", pick: "", det: {} });
const set = (p) => { Object.assign(UI(), p); render(); };
const DL_ICON = <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>;
const MARK = { tally: ["t", "T", "Tally"], zoho: ["z", "Z", "Zoho Books"], qb: ["qb", "QB", "QuickBooks"] };
// our own small mark and the software's name (not the companies' logos)
export function Mark({ sw }) { const k = MARK[sw]; return <span className="cb-sw" data-cb-sw={sw}><i className={"cb-mk " + k[0]} aria-hidden="true">{k[1]}</i>{k[2]}</span>; }
const zohoOf = (co) => { try { const z = typeof booksSourceOf === "function" ? booksSourceOf(co) : null; return z && z.kind === "zoho" ? z : null; } catch (e) { return null; } };
const agoMin = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? "just now" : m < 60 ? m + " min ago" : lastWords(new Date(t).toISOString()); };

// ---------- 1. this person's Tally, in one line
function You({ set: dl, m, sub, cs }) {
  const x = oneState(dl ? dl.version : ""), [ck, setCk] = useState(false), [said, setSaid] = useState(""), [at, setAt] = useState(0);
  // the look on this computer for the bridge and its pairing, as the Connect card had it (only /ping on 127.0.0.1)
  // (only while this login's bridge is step 1 of the six or a pairing is going, as the Connect card had it: never once a bridge
  // of the firm was heard this week and this browser answers)
  const n1 = !!x.cs.now && x.cs.now.n === 1 && !["blocked", "ask", "refused", "nobeat"].includes(x.cs.now.hook || "");
  let installed = false; try { installed = typeof TCloud === "object" && TCloud.on && TCloud.on() && TCloud.bridgesHeard().some((r) => r.go && !r.old && r.at && Date.now() - Date.parse(r.at) < 7 * 864e5); } catch (e) { installed = false; }
  // (a sub-user sets nothing up: no look on this computer, as the old page)
  useWatch(!!sub || x.connected || (installed && typeof Bridge === "object" && Bridge.on && Bridge.on()) || !(n1 || ["code", "pairing", "linking", "error"].includes(FL.st)));
  useEffect(() => { if (!sub) lookOnce(); }, []);
  let s; try { s = ownIcon(); } catch (e) { s = { icon: "none", word: "", line: "" }; }
  // (the same three tones as the top bar's Tally sign, TallyIcon TONE: linked green, waiting amber, else red)
  const on = s.icon === "linked", half = s.icon === "waiting";
  let stop = null, back = null; try { const dv = tallyDevs(); stop = bridgeStopped(dv); back = stop ? null : bridgeBack(dv); } catch (e) { stop = back = null; }
  // as the Tally page's top (TallySimple): a kept bridge, or this browser not let look, cannot tell "stopped": one cause only
  const now = (cs && cs.mode === "login" && cs.now && cs.now.n <= 4) ? cs.now : null;
  if ((cs && cs.now && cs.now.kept) || (now && ["blocked", "ask"].includes(now.hook) && ownBlocked())) stop = back = null;
  const again = () => { if (ck) return; setCk(true); setSaid(""); checkAll(checkAgain).then((w) => { setSaid(String(w || "")); setAt(Date.now()); }, () => setSaid("Could not check just now. Try again in a minute.")).finally(() => { setCk(false); render(); }); };
  const line = on || half ? (half ? "open a company in it" : "Tally open") + (at ? " · checked " + agoMin(at) : "")
    : s.line && s.icon !== "none" ? s.line.replace(/\.$/, "") : "download FinCom Bridge on the Tally computer, then open Tally";
  const v = ownVer(), old = dl ? verState(v, dl.version) : "";
  const allow = x.act && x.act.kind === "allow";
  return <section className="tsm-card cb-you" aria-label="Your Tally" data-cb-you={on ? "ok" : half ? "warn" : "bad"} data-cb-you-icon={s.icon}>
    <i className={"tpt-dot " + (on ? "ok" : half ? "warn" : "cb-red")} aria-hidden="true" />
    <span className="cb-you-t"><b data-cb-you-word="">{on ? "Your Tally: connected" : half ? "Your Tally is open" : "Your Tally: not connected"}</b><span className="tsm-note cb-you-s" data-cb-you-line="">{" · " + line}</span></span>
    <span className="cb-you-acts">
      {allow && <button type="button" className="btn small cb-btn" data-t1-allow="" disabled={!!LOCALB.busy} onClick={() => { askAllow(); render(); }}>{LOCALB.busy ? "Asking…" : "Allow"}</button>}
      {!sub && <button type="button" className="btn small cb-btn" data-cb-check="" disabled={ck} onClick={again}>{ck ? "Checking…" : "Check again"}</button>}
      {sub ? null : dl ? <a className="btn tpg-dl-btn cb-dl" data-tpg-download="" data-tpg-latest={dl.version} title="For Windows, no administrator needed" href={dl.href} download={dl.file}>{DL_ICON}<span>{"Download "}<span className="cb-wide">FinCom </span>{"Bridge " + dl.version}</span></a>
        : <span className="note" data-t1-dl-wait="">{m === undefined ? "Getting the download ready…" : "The FinCom Bridge download is not on this site yet."}</span>}
    </span>
    {(old === "old" || old === "tooold") && <div className={"cb-old" + (old === "tooold" ? " bad" : "")} data-bup-old={old} role="status">{"Your FinCom Bridge is " + v + (old === "old" ? " (old)" : " (too old to work)") + ". Download " + dl.version + " and run it — it replaces the old one."}</div>}
    {stop && <div className="cb-old bad" data-tsm-top-stopped="" role="status">{stop.title + ". " + stop.todo}</div>}
    {back && <div className="tsm-note cb-full" data-tsm-top-back={back.why} role="status">{back.text}</div>}
    {!on && !half && (FL.st === "code" || FL.st === "pairing") && <div className="cb-full" data-t1-code=""><p className="note">Found FinCom Bridge. Right-click the FinCom icon near the clock › Connect FinCom on this computer…, and type the 6 digits it shows:</p><CodeBox /></div>}
    {!on && !half && FL.st === "linking" && <div className="tsm-note cb-full" data-t1-linking="" role="status">Found FinCom Bridge. Connecting it to your firm…</div>}
    {said && !ck && <div className="tsm-note cb-full" data-cb-checked="" role="status">{said}</div>}
  </section>;
}

// ---------- the Link picker under a row: where are this client's books
function Picker({ row, on }) {
  const [tally, setTally] = useState(false);
  const name = row.client;
  const link = row.c && row.c.connect || (row.act && row.act.kind === "connect" && row.r)
    ? <ConnectBtn r={row.r} co={row.co} label={"Link to “" + shown(row.r.company) + "”"} hook={{ "data-cb-link-go": row.cid }} />
    : <ChangePick co={row.co} cur="" onClose={() => setTally(false)} />;
  return <div className="cb-pick" role="group" aria-label={"Link " + name} data-cb-pick={row.cid}>
    <div className="cb-pick-h"><b>{"Where are " + name + "’s books?"}</b><span className="tsm-note">Choose one. You can change it later.</span></div>
    <div className="cb-pick-opts">
      <button type="button" className={"cb-pick-o" + (tally ? " on" : "")} data-cb-pick-sw="tally" aria-expanded={tally ? "true" : "false"} onClick={() => setTally(!tally)}>
        <Mark sw="tally" /><span className="tsm-note">{on ? "Pick the company from your Tally" : "Needs FinCom Bridge (top of the page)"}</span></button>
      <button type="button" className="cb-pick-o" data-cb-pick-sw="zoho" disabled><Mark sw="zoho" /><span className="cb-soon">Coming soon</span><span className="tsm-note">Sign in with Zoho — nothing to install</span></button>
      <button type="button" className="cb-pick-o" data-cb-pick-sw="qb" disabled><Mark sw="qb" /><span className="cb-soon">Coming soon</span><span className="tsm-note">Sign in with Intuit — nothing to install</span></button>
    </div>
    {tally && <div className="cb-pick-go" data-cb-pick-tally="">{link}</div>}
  </div>;
}

// ---------- 2. one client's row (Tally, or not linked)
function Status({ s }) { return <><span className={"tsm-word " + CLS[s.st]} data-cb-word={s.st}>{WORDS[s.st]}</span>{s.det && <div className="tsm-note" data-cb-det="">{s.det}</div>}</>; }
const SPECIFIC = ["upload", "bring", "books", "masters", "turnon", "pause", "resume"];
function TallyRow({ row, s, seen, cs, x, on, oneDl }) {
  const ui = UI(), key = row.cid, open = ui.open === key, pick = ui.pick === key, det = !!ui.det[key];
  const b = useRowBits({ row, seen, cs, x, checkAgain });
  const flip = () => set(open || pick ? { open: "", pick: "" } : s.st === "none" ? { pick: key, open: "" } : { open: key, pick: "" });
  const openFor = (p) => set(Object.assign({ open: key, pick: "" }, p || {}));
  const w = canWrite(), linked = b.linked;
  let act = null;
  if (!w) act = null;
  else if (s.st === "none") act = <button type="button" className={"btn primary" + (pick ? " cb-on" : "")} data-cb-act="link" aria-expanded={pick ? "true" : "false"} onClick={(ev) => { ev.stopPropagation(); set({ pick: pick ? "" : key, open: "" }); }}>Link ▾</button>;
  else if (s.act === "pick") act = <button type="button" className="btn primary" data-cb-act="pick" onClick={(ev) => { ev.stopPropagation(); openFor(); }}>{ACT.pick}</button>;
  else if (s.act === "fix") act = <button type="button" className="btn primary" data-cb-act="fix" onClick={(ev) => { ev.stopPropagation(); openFor({ det: Object.assign({}, ui.det, { [key]: true }) }); }}>{ACT.fix}</button>;
  else if (SPECIFIC.includes(b.main)) act = b.btn;   // (its own action in its own words: Bring books, Upload Day Book, Resume…)
  else if (s.st === "reading") act = <span className="tsm-note" data-cb-act="reading">Reading…</span>;
  else if (s.st === "wait") act = null;   // (waiting its turn / not read yet: nothing to press)
  else if (b.main === "reading") act = <span className="tsm-note" data-cb-act="reading">Reading…</span>;
  else if (b.main === "update") act = <button type="button" className={"btn" + (s.st === "need" ? " primary" : "")} data-cb-act={s.act} data-tsm-update={row.cid} onClick={(ev) => { ev.stopPropagation(); runPress(row.cid, row.company, { entries: true }).catch(() => {}).then(() => b.tick((k) => k + 1)); }}>{ACT[s.act] || ACT.check}</button>;
  else act = <Again row={row} x={x} cs={cs} checkAgain={checkAgain} primary={s.st === "need"} label={ACT[s.act] || ACT.check} />;
  const last = linked ? (row.last ? lastWords(row.last) : s.st === "reading" ? "Reading now" : "Never read") : "—";
  // what to do, in words: the row's own reason (the read's result, the step not done, the cloud's sentence), else the status'
  const todo = s.st === "ok" ? "Nothing to do. FinCom reads new entries from Tally by itself."
    : (typeof b.why === "string" && b.why) || row.todo && !/^Nothing/.test(row.todo) && row.todo || (s.st === "open" ? "Open " + shown(row.company) + " in Tally and leave it open. FinCom reads it by itself." : s.st === "reading" ? "FinCom is reading this company from Tally. It carries on by itself." : s.det);
  const todoW = String(todo || "").charAt(0).toUpperCase() + String(todo || "").slice(1);
  return <><tr className={"cb-tr" + (open ? " cb-sel" : "")} data-cb-row={row.cid} data-cb-status={s.st} data-cb-books={linked ? "tally" : "none"} data-focus={row.focus ? "" : undefined} onClick={(ev) => { if (!ev.target.closest("button, a, input, select, label")) flip(); }}>
    <td className="cb-td"><div className="cb-name" data-cb-name="">{row.client}</div></td>
    <td className="cb-td cb-books">{linked ? <><Mark sw="tally" /><span className="cb-co-line" data-cb-co="">{b.pk ? "Two companies match" : shown(row.company)}</span></> : <span className="cb-sw cb-none-sw">— Not linked</span>}</td>
    <td className="cb-td"><Status s={s} /></td>
    <td className="cb-td cb-when" data-cb-last={row.last || ""}>{last}</td>
    <td className="cb-td cb-act"><span className="cb-act-in">{act}</span>
      <button type="button" className="cb-chev" aria-expanded={open || pick ? "true" : "false"} aria-label={(open || pick ? "Close " : "Open ") + row.client} data-cb-open={row.cid} onClick={(ev) => { ev.stopPropagation(); flip(); }}>{open || pick ? "⌃" : "⌄"}</button></td></tr>
    {pick && <tr className="cb-xtr"><td colSpan={5} className="cb-xtd cb-pick-td">{w ? <Picker row={row} on={on} /> : <p className="note">{VIEW_ONLY}</p>}</td></tr>}
    {open && <tr className="cb-xtr" data-cb-details-of={row.cid}><td colSpan={5} className="cb-xtd"><div className="cb-det" data-cb-det-box="">
      <div className={"cb-todo " + s.st} data-cb-todo=""><b>What to do</b><p>{todoW}</p>
        {b.aw && b.aw.step && <p className="tsm-note" data-tsm-away-steps={b.aw.step.n}>{b.aw.text}</p>}
        {b.ob && <p className="tsm-note bad" data-tpt-oldbridge="" role="status">{b.ob + ". Download the latest from the top of the page."}</p>}
        {b.held && <p className="tsm-note" data-tpt-held="">{b.held}</p>}
        {row.where && row.where.text !== b.why && <p className="tsm-note" data-tpt-where={row.where.kind}>{row.where.text}</p>}
        {row.cid && !b.pk && <TellLine cid={row.cid} company={row.company} />}
        {b.pk && <GuidPick row={row} />}
        {b.near && w && <p className="tsm-note" data-tsm-away-near={b.near.company}>{"“" + shown(b.near.company) + "” is open in your Tally, a close name. "}<NearPick row={row} /></p>}
        {!w ? <p className="tsm-note">{VIEW_ONLY}</p> : s.act !== "pick" && s.act !== "fix" && act && <div className="cb-todo-act">{act}</div>}
        {b.note && <p className="tsm-note" data-tpt-note="">{b.note}</p>}
        {linked && !b.pk && (saidOf("books:" + row.cid) || busyOf("books:" + row.cid)) && <Said k={"books:" + row.cid} hook="books" />}
        {linked && !b.pk && (saidOf("fill:" + row.cid) || busyOf("fill:" + row.cid)) && <Said k={"fill:" + row.cid} hook="bring" />}
        {linked && !b.pk && TURN_FROM["turnon:" + row.cid] === "row" && (saidOf("turnon:" + row.cid) || busyOf("turnon:" + row.cid)) && <Said k={"turnon:" + row.cid} hook="turnon" />}
      </div>
      {linked && <dl className="cb-facts" data-cb-facts="">
        <dt>Tally company</dt><dd>{shown(row.company)}</dd>
        <dt>Ledgers</dt><dd>{b.pk ? "Nothing is read until an owner chooses" : <MastersCell row={row} />}</dd>
        <dt>Entries</dt><dd>{b.pk ? "—" : <EntriesCell row={row} />}</dd>
        <dt>Last entry</dt><dd>{row.last ? lastWords(row.last) : "None yet"}</dd>
      </dl>}
      <MoreRow cb row={row} linked={linked} e={b.e} main={b.main} det={det} running={b.runningRead} download={null} oneDl={oneDl}
        onAnswers={() => set({ det: Object.assign({}, ui.det, { [key]: !det }) })} />
    </div></td></tr>}</>;
}

// a client whose books are in Zoho Books (booksSourceOf: its organisation linked, or its cloud book a Zoho one)
function ZohoRow({ row, z, s }) {
  const ui = UI(), key = row.cid, open = ui.open === key, c = z.conn;
  const flip = () => set({ open: open ? "" : key, pick: "" });
  const go = () => { if (typeof goIntegrations === "function") goIntegrations("zoho"); };
  const w = canWrite();
  const act = !w ? null : s.act === "check" && c && typeof ZohoB === "object" ? <button type="button" className="btn" data-cb-act="check" onClick={(ev) => { ev.stopPropagation(); ZohoB.syncNow(c); }}>{ACT.check}</button>
    : s.act === "check" ? null : <button type="button" className="btn primary" data-cb-act={s.act} onClick={(ev) => { ev.stopPropagation(); go(); }}>{ACT[s.act]}</button>;
  const last = c && c.lastSync ? lastWords(c.lastSync) || "—" : "—";
  return <><tr className={"cb-tr" + (open ? " cb-sel" : "")} data-cb-row={row.cid} data-cb-status={s.st} data-cb-books="zoho" onClick={(ev) => { if (!ev.target.closest("button, a")) flip(); }}>
    <td className="cb-td"><div className="cb-name" data-cb-name="">{row.client}</div></td>
    <td className="cb-td cb-books"><Mark sw="zoho" /><span className="cb-co-line" data-cb-co="">{shown(z.name)}</span></td>
    <td className="cb-td"><Status s={s} /></td>
    <td className="cb-td cb-when">{last}</td>
    <td className="cb-td cb-act"><span className="cb-act-in">{act}</span><button type="button" className="cb-chev" aria-expanded={open ? "true" : "false"} aria-label={(open ? "Close " : "Open ") + row.client} data-cb-open={row.cid} onClick={(ev) => { ev.stopPropagation(); flip(); }}>{open ? "⌃" : "⌄"}</button></td></tr>
    {open && <tr className="cb-xtr" data-cb-details-of={row.cid}><td colSpan={5} className="cb-xtd"><div className="cb-det">
      <div className={"cb-todo " + s.st} data-cb-todo=""><b>What to do</b><p>{s.st === "ok" ? "Nothing to do. FinCom reads Zoho Books by itself every few minutes." : s.det}</p></div>
      <dl className="cb-facts"><dt>Organisation</dt><dd>{shown(z.name)}</dd><dt>Last read</dt><dd>{last}</dd>{c && c.error && <><dt>Zoho said</dt><dd>{c.error}</dd></>}</dl>
      <div className="tpt-light"><div className="tpt-light-links"><button type="button" className="linkbtn" data-cb-zoho-page="" onClick={go}>Zoho Books page</button></div></div>
    </div></td></tr>}</>;
}

// ---------- the page
// companies open in Tally that are no client yet: the old "Add N as clients" card stays (the list shows only clients)
function notClients(skip) {
  try { return companyRows().filter((r) => { const c = r.client && S.companies && S.companies[r.client]; return (!c || c.deleted) && !skip.has(r.company); }).length; } catch (e) { return 0; }
}

export default function ClientBooks({ sub = false }) {
  const m = useSetup(), dl = setupOf(m), ui = UI(), g = S.tallyGuide || {}, now = Date.now();
  useGuideRefresh();
  useEffect(() => { if (typeof ZohoB === "object" && ZohoB.load) ZohoB.load().then(() => render(), () => {}); }, []);
  const focus = g.cid && g.at && now - g.at < 15 * 60000 ? g.cid : (S.tallyFocus || "");
  const R = rowsFor({ focus }), all = R.rows || [], x = R.extra || { unlinked: [], open: null, best: null, just: "", linkedN: 0 };
  const rows = all.filter((r) => r.kind === "client");
  useEffect(() => { booksLoad(rows.filter((r) => r.c && r.c.w === YES).map((r) => r.cid)); countLedgers(all); });
  // (a client asked for from elsewhere: its client page's "Open Tally page", the bell, the Tally sign: opened, in view)
  useEffect(() => { if (!focus) return; if (UI().open !== focus || UI().chip !== "all" || UI().q) { Object.assign(UI(), { open: focus, pick: "", chip: "all", q: "" }); render(); }   // (a chip or search hiding it: cleared)
    const t = setTimeout(() => { const e = document.querySelector('#app [data-cb-row="' + focus + '"]'); if (e && e.scrollIntoView) e.scrollIntoView({ block: "center" }); }, 150); return () => clearTimeout(t); }, [focus]);
  let cs; try { cs = connectSteps({ latest: dl ? dl.version : "", rows: R.extra ? all : null, rowsWait: !R.extra, extra: R.extra }); } catch (e) { cs = { mode: "error", steps: [], now: null }; }
  let ic; try { ic = ownIcon(); } catch (e) { ic = { icon: "none" }; }
  const on = ic.icon === "linked" || ic.icon === "waiting";
  const seen = openAnywhere();
  const q = String(ui.q || "").trim().toLowerCase();
  const list = rows.map((r) => {
    const z = zohoOf(r.co);
    if (z) return { r, z, name: r.client, st: statusOf(null, { zoho: z.conn || {} }) };
    const linked = r.c && r.c.w === YES, mm = linked ? mastersOf(r.cid, r.company) : null, pg = pageOf(r, seen, mm), rw = linked ? runWords(r.cid, r.company) : null;
    let p = null; try { const e = linked ? entriesOf(r.cid, mm, r.last) : null; p = e && e.p && !e.p.done ? e.p : null; } catch (e) { p = null; }
    return { r, z: null, name: r.client, st: statusOf(pg, { run: !!(rw && rw.phase !== "done" && rw.phase !== "why"), found: r.found, paused: !!p && p.state === "paused", going: !!p && p.state === "going",
      syncing: !!(r.l && r.l.syncing), lw: r.l && r.l.w, ew: r.e && r.e.w, need: !!r.need, todo: r.todo || "", last: r.last || "" }) };
  }).map((t) => Object.assign(t, { s: t.st, st: t.st.st }));
  const hit = list.filter((t) => !q || matches(t.r, ui.q) || [t.r.co && t.r.co.gstin, t.r.co && t.r.co.pan, t.z && t.z.name].some((v) => String(v || "").toLowerCase().includes(q)));
  const n = chipCounts(hit.map((t) => t.st)), chip = CHIPS.some(([k]) => k === ui.chip) ? ui.chip : "all";
  const shownRows = hit.filter((t) => inChip(t.st, chip)).sort(byNeed);
  const oneDl = !!cs.now && cs.now.n === 1;
  const foundCos = new Set(rows.map((r) => r.found).filter((f) => typeof f === "string" && f));
  return <div className="cb-page" data-cb-page="" data-cb-rows={R.extra ? "done" : "quick"}>
    <You set={dl} m={m} sub={sub} cs={cs} />
    <StaleNote />
    <section className="tsm-card cb-list" aria-label="Clients" data-cb-list="" data-cb-n={rows.length}>
      <div className="tpf-bar cb-bar">
        <h3 className="tpt-title cb-count" data-cb-count={rows.length}>{"Clients · " + rows.length}</h3>
        <label className="tpf-search"><span className="sr-only">Search clients</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" data-cb-q="" placeholder="Search client or company" aria-label="Search clients" value={ui.q || ""} onChange={(ev) => set({ q: ev.target.value })} /></label>
        <div className="tpf-chips" role="group" aria-label="Status" data-cb-chips="">
          {CHIPS.map(([k, w]) => <button key={k} type="button" className={"tpf-chip" + (chip === k ? " on" : "")} data-cb-chip={k} aria-pressed={chip === k ? "true" : "false"} disabled={chip !== k && !n[k] && k !== "all"} onClick={() => set({ chip: k })}>{w}<span className="tpf-n" data-cb-n={n[k]}>{n[k]}</span></button>)}
        </div>
      </div>
      {!rows.length ? <p className="tsm-note cb-none" data-cb-none="">{typeof Cloud === "object" && Cloud.on && Cloud.on() && !(Cloud.st && Cloud.st.lastSync) ? "Reading your clients from FinCom’s cloud…" : "No client yet. Add your clients from Clients: each shows here to link its books."}</p>
        : !shownRows.length ? <p className="tsm-note cb-none" data-cb-none="match">No client matches. <button type="button" className="linkbtn" data-cb-showall="" onClick={() => set({ q: "", chip: "all" })}>Show all</button></p>
        : <table className="cb-grid nocards"><thead><tr><th>Client</th><th>Books in</th><th>Status</th><th>Last read</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{shownRows.map((t) => t.z ? <ZohoRow key={t.r.key} row={t.r} z={t.z} s={t.s} /> : <TallyRow key={t.r.key} row={t.r} s={t.s} seen={seen} cs={cs} x={R.extra} on={on} oneDl={oneDl} />)}</tbody></table>}
    </section>
    {notClients(foundCos) > 0 && <CompaniesCard skip={foundCos} />}
    {dl && <Office latest={dl.version} />}
  </div>;
}
