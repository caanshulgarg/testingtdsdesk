// Tally: FinCom Bridge (02-Oct-2026, the owner's decision: the only bridge; FinCom 2.3.5: three steps until the first
// company is linked, then one card a computer with one status line, the rest under More: connect, the Tallys found,
// which client each company is, the check of this server's Tally, the reading test, the install help) and the books in FinCom's cloud. Was viewTallyHome (src/js/18),
// viewBridgeSettings, bridgeSetupSteps, bridgeDownHelp, viewBridgeDiagnosis and viewReadTest (src/js/24), and TCloud.view
// (src/js/49). The work is Bridge and TCloud; boxes and choices go through bridgeSet, bridgeLink, bridgePin, tcLink
// (src/js/24, 49), buttons through doAct (bridgeTest, bridgeConnect, bridgeOff, bridgeSetupFile, bridgeDiag, bridgeReadTest).
import "../../../src/js/99-screen-parts.js";
import Msg from "../parts/Msg.jsx";
import "../lib/tallyActs.js";
import ListTable from "../parts/ListTable.jsx";
import TallyPill from "../parts/TallyPill.jsx";
import SyncActivity from "./TallySync.jsx";
import { TallyStates, TallyHistory } from "../parts/TallyStates.jsx";
import { PostLog } from "./Done.jsx";
import CommitBox from "../parts/CommitBox.jsx";
import { TALLY_CONN } from "../lib/tallyPort.js";
import { lastEntry } from "../lib/tallyState.js";
import CompaniesInTally, { companyRows, LinkedClients } from "../parts/TallyCompanies.jsx";
import ConnectThisComputer, { CodeBox } from "../parts/TallyFirstLink.jsx";
import { OC, doConnect, doFind, doRefresh, useRefusedCheck, useHereProbe, useLocalRead, Line, Found } from "../parts/TallyOneClick.jsx";
import { coKey } from "../lib/tallyState.js";
import { beatFresh, lnaDenied } from "../lib/tallyConnect.js";
// 30-Oct-2026 (the owner): what FinCom received from Tally today, per company, and the books being brought from Tally
import { TodayStatus } from "../parts/TallyFetch.jsx";
// 02-Nov-2026 (next-tally-simple): the owner's approved design, the simple page above For support
import SimpleTally, { SupportTools } from "../parts/TallySimple.jsx";
import { AllowSteps } from "../parts/LocalAllow.jsx";   // next-fix-local-allow: the browser's leave, its numbered steps
import { ownBridge, ownOpen, NO_TALLY } from "../lib/tallySimple.js";
import { connectNow, stepLine } from "../lib/connectSteps.js";
import { useState, useEffect, Children, Suspense } from "react";
import { press, busyOf, Said, useSaid } from "../parts/TallyBtn.jsx";   // next-buttons: every click says what came of it
import FastMeasure from "../parts/FastMeasure.jsx";   // next-fast-measure: the fast read measured on the company open in Tally (read only)
import { pcCtx, pcLabel, removePc, keyLogin, supportUser, supportLog } from "../lib/pcLabels.js";
import PcMap from "../parts/PcMap.jsx";
import PcLabel from "../parts/PcLabel.jsx";   // next-fix-no-names: which label is which computer (Help & support only)   // next-fix-basics-1: computers named "Computer 2", one numbering
import AutoLink from "../parts/AutoLink.jsx";
import { OwnOld, HaveLatest, Office } from "../parts/BridgeUp.jsx";   // bridgeup: the Download upfront, old bridges said
import { subUser, subAdmin, HeldPosts } from "../subusers/gate.js";   // sub-users (D6): the bridge's download, set-up and computers are an Admin's   // next-autolink: board 2, a new firm's first company (no client linked yet)

const Act = ({ act, className = "btn small", children, disabled }) => <button className={className} disabled={disabled} onClick={() => doAct(act)}>{children}</button>;

// round 19, guard (a): a trial tool, the owner's only (postOwner, src/js/59); staff do not see it
function ReadTest() {
  if (!Bridge.up() || !(typeof postOwner === "function" && postOwner())) return null;
  const r = S.readTest || {};
  return <div data-read-test="" style={{ marginTop: 10, borderTop: "1px solid var(--rule-soft)", paddingTop: 10 }}>
    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><b>Test reading entries</b><Act act="bridgeReadTest" disabled={!!r.busy}>{r.busy ? "Testing…" : "Run test"}</Act></div>
    <p className="note" style={{ margin: "4px 0" }}>Checks how FinCom can read entries from the company open in Tally (nothing is written). If posts are “not confirmed”, run this and send the result.</p>
    {r.error && <p className="bk-warn"><Msg text={r.error} /></p>}
    {r.tests && <><table className="data" data-statement=""><tbody>{r.tests.map((t, i) => <tr key={i}><td>{t.name}</td><td>{t.ok ? <><span className="tag ok">works</span>{" " + num(t.count) + " found" + (t.optional ? " (" + num(t.optional) + " Optional)" : "")}</> : <><span className="tag bad">failed</span>{" " + (t.error || "")}</>}</td><td className="n">{num(t.ms) + " ms"}</td></tr>)}</tbody></table>
      <p className="note" style={{ margin: "4px 0 0" }}>{(r.company || "") + " · port " + r.port + " · " + fmtDate(tallyDate(r.from)) + " to " + fmtDate(tallyDate(r.to))}</p></>}
  </div>;
}

// the TallyPrime 7.2 proof (26-Oct-2026): bridge 2.4.7's diagnosis skips Tallys on ports outside 9000-9999 and says "not
// accepting connections on port N" of a Tally the bridge itself connects to (4125). While the bridge here reaches its
// Tally, that finding is left out and the table says the port it connects on
const FALSE_NOT_ACCEPTING = /is running but is not accepting connections on port \d+ yet/i;
function bridgeReach() {
  const b = (typeof Bridge === "object" && Bridge.st) || {};
  const s = [].concat(b.sessions || []).find((x) => x && x.mine === true && x.ok);
  return s ? Number(s.port) || true : b.tallyUp || b.tallyState === "open" || b.tallyState === "busy" ? true : false;
}
function Diagnosis() {
  const d0 = Bridge.diag, reach = d0 && !d0.error ? bridgeReach() : false;
  const d = reach && d0 ? Object.assign({}, d0, { findings: (d0.findings || []).filter((f) => !(f && f.level !== "ok" && FALSE_NOT_ACCEPTING.test(String(f.text || "")))),
    tallies: (d0.tallies || []).map((t) => (t && t.mine && !(t.ports || []).length && typeof reach === "number" ? Object.assign({}, t, { ports: [reach] }) : t)) }) : d0;
  const head = <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><h3 style={{ margin: 0 }}>Check my Tally</h3><Act act="bridgeDiag">{d ? "Check again" : "Check now"}</Act></div>;
  if (!d) return <div className="bdiag">{head}<p className="note" style={{ margin: "6px 0 0" }}>Finds your TallyPrime on this server and explains anything that stops the connection.</p><ReadTest /></div>;
  if (d.error) return <div className="bdiag">{head}<p className="bk-warn"><Msg text={d.error} /></p></div>;
  return <div className="bdiag">{head}
    <p className="note" style={{ margin: "6px 0" }}>Bridge running as <b>{d.user || ""}</b>{" (Windows session " + d.mySession + ")."}</p>
    {(d.findings || []).map((f, i) => <div key={i} className={"bd-f " + f.level}><b>{(f.level === "ok" ? "✔ " : "⚠ ") + f.text}</b>{f.fix && <div className="bd-fix">{"What to do: " + f.fix}</div>}</div>)}
    {(d.tallies || []).length > 0 && <table className="data" style={{ marginTop: 8 }} data-statement=""><thead><tr><th>TallyPrime of</th><th>Accepting connections on</th><th>Its setting</th></tr></thead><tbody>
      {d.tallies.map((t, i) => <tr key={i}><td>{t.user ? supportUser(t.user, t.mine) : "session " + t.session}{t.mine && <> <span className="tag ok">you</span></>}</td><td>{t.ports.length ? "port " + t.ports.join(", ") : <span className="tag bad">not accepting</span>}</td>
        <td>{t.ini && t.ini.found ? (t.ini.mode || "?") + ", port " + (t.ini.port || "9000") : <span className="note">{"—"}</span>}</td></tr>)}</tbody></table>}
    {(d.tallies || []).some((t) => !t.mine) && <p className="note" data-session0="" style={{ margin: "6px 0 0" }}>{"Rows not marked “you”: " + SESSION0}</p>}
    {d.freePort && <p className="note" style={{ margin: "6px 0 0" }}>A free port on this server: <b>{d.freePort}</b>. Each user’s TallyPrime needs its own port.</p>}
    <ReadTest />
  </div>;
}

// FinCom Bridge's setup, from the test site's latest.json (assets/bridge-go): the one download, its fingerprint, its direct
// address and a PowerShell command for a server without a modern browser (review of 02-Oct-2026)
export function useSetup() {
  const [m, setM] = useState(undefined);
  useEffect(() => { fetch("assets/bridge-go/latest.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then(setM).catch(() => setM(null)); }, []);
  return m;
}
function BridgeDownload({ m, again }) {
  const set = setupOf(m);
  if (!set) return <div className="pane cn-card" data-bridge-card=""><h2>FinCom Bridge</h2>
    <p className="note" style={{ margin: 0 }}>{m === undefined ? "Reading…" : "The FinCom Bridge setup is not on this site yet."}</p></div>;
  const file = set.file, dl = set.dl;
  const ps = "[Net.ServicePointManager]::SecurityProtocol = 'Tls12'; Invoke-WebRequest -Uri \"" + dl + "\" -OutFile \"$env:USERPROFILE\\Downloads\\" + file + "\"";
  return <div className="pane cn-card" data-bridge-card="">
    <h2>{again ? "Install FinCom Bridge again or on another computer" : "FinCom Bridge"}</h2>
    <p className="note" style={{ margin: "0 0 10px" }}>Install it on the computer where TallyPrime runs. It installs <b>just for you, without an administrator</b>, takes off any older bridge on that computer (keeping its pairing, settings and copy of the books), becomes the main bridge and runs in the background: only its icon shows, near the clock.</p>
    <a className="btn" data-bridge-download="" href={set.href} download={file}>Download FinCom Bridge {set.version}</a>
    <p className="note" style={{ fontSize: 12, margin: "10px 0 0" }}>Fingerprint (SHA-256): <code data-bridge-sha="" style={{ userSelect: "all", wordBreak: "break-all" }}>{set.sha}</code></p>
    <p className="note" style={{ margin: "6px 0 0" }}>Direct link: <a href={dl} data-bridge-link="">{dl}</a></p>
    <p className="note" style={{ margin: "6px 0 4px" }}>Or paste this into Windows PowerShell; the setup lands in your Downloads folder:</p>
    <pre className="cmd" data-bridge-ps="" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", userSelect: "all", fontSize: 12, background: "var(--sheet-2, #F4F6F5)", padding: 10, borderRadius: 6, margin: 0 }}>{ps}</pre>
    <p className="note" style={{ margin: "8px 0 0" }}>Not signed yet: if Windows says “Windows protected your PC”, press <b>More info</b>, then <b>Run anyway</b>.</p>
    <details style={{ marginTop: 8 }}><summary className="note" style={{ cursor: "pointer" }}>Windows blocked it, or the setup failed?</summary><BlockedHelp /></details>
  </div>;
}

// the bridges heard from are read again after a minute (another computer may have started)
// speed round (27-Oct-2026): the computers' beats every 30 s (TLight, laid over this page's list: TCloud.paneDevs); the
// page's own lines every 5 minutes while it is seen (TCloud.paneTick); a person's Refresh reads all of it at once
function paneFresh() { if (TCloud.on() && !TCloud.pane.err) TCloud.paneTick(); }
// one line a computer (02-Oct-2026): the computer, the Windows user, the version, and the state with what to do
const vnum = (v) => String(v || "0").split(".").map((x) => Number(x) || 0).reduce((a, x) => a * 1000 + x, 0);
function lineState(r, latest, owner) {
  if (!r.go || r.old) return { text: "Needs FinCom Bridge", cls: "bad", act: "Install FinCom Bridge below on the Tally computer: it replaces this one by itself." };
  if (!r.online) return { text: "Offline" + (r.at ? " since " + fmtDateTime(r.at) : ""), cls: "bad", act: "On the Tally computer, sign in to Windows: FinCom Bridge starts by itself. Its icon near the clock: right-click → Test connection." };
  if (!r.main) return { text: "Online · reads only", cls: "warn", act: owner ? "Another bridge posts on this computer." : "Another bridge posts on this computer; an owner of the firm can make this the main bridge.", makeMain: owner };
  // the owner's rule of 05-Oct-2026 (migration 54): a new version goes to every computer by itself, unless an owner held it
  // (or withdrew it) or rolled the bridges back
  if (latest && vnum(latest) > vnum(r.version)) {
    const p = TCloud.pane, rel = (p.releases || []).find((x) => x.version === latest), stopped = !!(p.rollback || (rel && (rel.held_at || rel.withdrawn_at)));
    return { text: "Online · update ready", cls: "warn", act: p.releases && !p.noControl
      ? (stopped ? "Version " + latest + " is held back on the owner's word (under More)." : "It updates itself to version " + latest + " (each bridge checks every few hours).")
      : "Download FinCom Bridge " + latest + " under More and run it on the Tally computer." };
  }
  if (r.tally === "busy") return { text: "Online · Tally busy", cls: "warn", act: "It carries on when Tally is free." };
  if (r.tally !== "open") return { text: "Online · Tally not open", cls: "warn", act: "Open TallyPrime and the company on the Tally computer." };
  return { text: "Online · Tally open", cls: "ok", act: r.open.length ? r.open.join(", ") : "" };
}
// plan item 14 (All clients → Tally): with each computer, its reading state (Reading / Paused / 2.3.1: "Tally did not
// answer in time at 12:14; trying again by itself at 12:15" / Stopped from FinCom: why / Offline since …), its last request to Tally and its longest today (the heartbeat's reqs),
// and for an owner: Stop reading on this computer / on all computers, Resume reading, and the release (the owner's rule of
// 05-Oct-2026: Hold version X, Let it go, Roll back, Withdraw; X: this site's setup). The cloud checks every one again
// (migrations 35, 37, 54); its refusal is shown as it says it.
const RS_CLS = { reading: "ok", paused: "warn", retrying: "warn", fincomstop: "bad", offline: "bad" };
function Reqs({ r }) {
  // (audit 22-Nov-2026, tally-pages 8: the bridge's day is India's, not UTC's: istDay)
  const q = r.reqs || {}, today = !q.day || q.day === (typeof istDay === "function" ? istDay(Date.now()) : new Date(Date.now() + 19800000).toISOString().slice(0, 10));
  const last = TCloud.reqSay(q.last), long = today ? TCloud.reqSay(q.longest) : "";
  if (!last && !long) return null;
  return <span className="note" data-reqs="">{[last && "Last request: " + last, long && "Longest today: " + long, today && q.over20 ? q.over20 + " over 20 s" : ""].filter(Boolean).join(" · ")}</span>;
}
// who did it (round 4, item 24): the firm member's name, else e-mail (memberName, src/js/51)
const who = (uid) => typeof memberName === "function" ? memberName(uid) : "a member of the firm";
const NOT_READY = "FinCom’s cloud is not ready for this yet";
function Release({ rows, latest, owner }) {
  if (!latest || !TCloud.on()) return null;
  const p = TCloud.pane, rel = (p.releases || []).find((x) => x.version === latest), rb = p.rollback || null;
  const wd = !!(rel && rel.withdrawn_at), held = !!(rel && rel.held_at), ctl = p.ctl || {}, busy = !!ctl.busy, mine = Date.now() - REL.at < 180000;
  if (!p.releases && !rb) return null;
  // the owner's rule of 05-Oct-2026 (migration 54): no pilot, no approval; an owner holds a version, lets it go, rolls
  // the bridges back, clears that; withdraws a version (migration 37). Who, when and why are said
  const lines = [held && "Held by " + who(rel.held_by) + " at " + tallyHm(rel.held_at) + ": " + (rel.held_why || "no reason given"),
    wd && "Withdrawn by " + who(rel.withdrawn_by) + " at " + tallyHm(rel.withdrawn_at) + ": " + (rel.withdrawn_why || "no reason given")].filter(Boolean);
  return <div className="row" data-release="" style={{ alignItems: "center", gap: 8, flexWrap: "wrap", margin: "6px 0 2px" }}>
    {rb ? <span className="note" data-release-rolled-back="">{"Rolled back to version " + rb.version + " by " + who(rb.set_by) + " at " + tallyHm(rb.set_at) + ": " + (rb.why || "no reason given") + ". No bridge takes a newer version until the rollback is cleared."}</span>
      : wd ? <span className="note" data-release-withdrawn="">{"Version " + latest + " is withdrawn: no computer gets it from FinCom’s cloud."}</span>
      : held ? <span className="note" data-release-held="">{"Version " + latest + " is held: no bridge takes it until an owner lets it go."}</span>
      : <span className="note">{"Version " + latest + " goes to every computer by itself (each bridge checks every few hours)."}</span>}
    {lines.length > 0 && <span className="note" data-release-who="">{lines.join(" ")}</span>}
    {owner && !p.noHold && !wd && !held && !rb && <button className="btn small" data-release-hold="" disabled={busy} title={busy ? BUSY_WHY : undefined} onClick={relAct(() => TCloud.releaseHold(latest))}>{"Hold version " + latest}</button>}
    {owner && !p.noHold && held && <button className="btn small" data-release-unhold="" disabled={busy} title={busy ? BUSY_WHY : undefined} onClick={relAct(() => TCloud.releaseUnhold(latest))}>{"Let version " + latest + " go"}</button>}
    {owner && !p.noRollback && (rb ? <button className="btn small" data-release-rollback-clear="" disabled={busy} title={busy ? BUSY_WHY : undefined} onClick={relAct(() => TCloud.releaseRollbackClear())}>Clear the rollback</button>
      : <button className="btn small" data-release-rollback="" disabled={busy} title={busy ? BUSY_WHY : undefined} onClick={relAct(() => TCloud.releaseRollback())}>Roll back to an earlier version</button>)}
    {owner && rel && !wd && (p.noWithdraw
      ? <span className="note" data-not-ready="">{NOT_READY + " (withdrawing a version needs migration 37)."}</span>
      : <button className="btn small" data-release-withdraw="" disabled={busy} title={busy ? BUSY_WHY : undefined} onClick={relAct(() => TCloud.releaseWithdraw(latest))}>{"Withdraw version " + latest}</button>)}
    {!owner && <span className="note" data-release-owner="">An owner of the firm holds, lets go or rolls back a version.</span>}
    {/* next-buttons: what came of the owner's press, here where it was pressed (also at the top of the page) */}
    {mine && (REL.going ? <span className="note" data-release-said="busy" role="status">Working…</span> : REL.ctl && REL.ctl.err ? <span className="note bad" data-release-said="bad" role="status">{REL.ctl.err}</span>
      : REL.ctl && REL.ctl.ok ? <span className="note" data-release-said="ok" role="status">{REL.ctl.ok}</span> : null)}
  </div>;
}
const BUSY_WHY = "FinCom is doing the last change; one moment.";
// (the release line says only what came of a release action pressed here, for 3 minutes; a question answered No says nothing)
const REL = { at: 0, going: false, ctl: null };
const relAct = (f) => () => { const c0 = TCloud.pane.ctl; Object.assign(REL, { at: Date.now(), going: true, ctl: null }); render();
  Promise.resolve().then(f).catch(() => {}).then(() => { REL.going = false; REL.ctl = TCloud.pane.ctl !== c0 ? TCloud.pane.ctl : null; render(); }); };
// item 24: on a computer's line, who stopped reading from FinCom (or resumed it) and when
function ReadWho({ r }) {
  const st = TCloud.stopFor ? TCloud.stopFor(r.device.id) : null;
  if (st && (st.stopped_by || st.stopped_at)) return <span className="note" data-read-who="">{"Stopped by " + who(st.stopped_by) + (st.stopped_at ? " at " + tallyHm(st.stopped_at) : "") + ": " + (st.reason || "no reason given") + (st.device_id ? "" : " (all computers)")}</span>;
  if (st) return null;
  const rs = TCloud.resumeFor ? TCloud.resumeFor(r.device.id) : null;
  return rs && rs.at ? <span className="note" data-read-who="">{"Resumed by " + who(rs.by) + " at " + tallyHm(rs.at)}</span> : null;
}
// next-fix-tally-audit (TALLY-11): the cloud's "AlterID went back" said plainly (its own words kept on hover, for support).
// It stays so until an owner clears it (migration 32's safety rule: FinCom never decides by itself that a restore is fine)
const RESTORED = (at, owner) => "Tally’s data was restored or changed" + (at ? " (" + tallyHm(at) + ")" : "") + "; FinCom will read it again from the start once "
  + (owner ? "you press Clear it" : "an owner of the firm clears it") + ".";
// item 10: under a computer, its companies whose reading needs a fresh baseline (why, since when) with the owner's
// Clear (note), and the ones cleared this week (by whom, when, the note)
function Baselines({ r, owner }) {
  const list = TCloud.baselines ? TCloud.baselines(r.device.id) : [];
  if (!list.length) return null;
  return <div style={{ marginLeft: 16 }}>{list.map(({ book, company, cur }) => <div key={book} className="row" data-baseline={book} style={{ alignItems: "center", gap: 8, flexWrap: "wrap" }}>
    {cur.state === "needs_baseline" ? <><span className="tag bad">{company}</span><span className="note" title={cur.state_why || undefined}>{RESTORED(cur.state_at, owner)}</span>
        {owner && (TCloud.pane.noBaselineClear ? <span className="note" data-not-ready="">{NOT_READY + " (clearing a baseline needs migration 37)."}</span>
          : <button className="btn small" data-baseline-clear={book} onClick={() => TCloud.baselineClear(book, company)}>Clear it</button>)}</>
      : <><span className="tag ok">{company}</span><span className="note" data-baseline-cleared="">{"Cleared by " + who(cur.cleared_by) + " at " + tallyHm(cur.cleared_at) + ": " + (cur.cleared_note || "no note")}</span></>}
  </div>)}</div>;
}
// next release (item e, migration 65): under a computer, each company's last nightly self-check in the cloud's own plain
// words (green: every change in FinCom, or the missing ones fetched; red: entries still missing, not checked, or FinCom's
// copy not adding up; amber: no check for more than two nights). Nothing to press
function SelfChecks({ r }) {
  const list = TCloud.selfChecks ? TCloud.selfChecks(r.device.id, r.id) : [];
  if (!list.length) return null;
  return <div data-selfchecks="">{list.map(({ book, company, row, old }) => {
    const bad = row.result === "missing" || row.result === "not_checked" || row.copy_ok === false;
    const words = old ? "Not checked since the night of " + fmtDate(row.night || row.ran_at) + ". The last check: " + (row.words || "") : (row.words || "");
    return <div key={book || company} className="row" data-selfcheck={book || company} data-selfcheck-result={row.result || ""} style={{ alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span className={"tag " + (old ? "warn" : bad ? "bad" : "ok")}>{company}</span><span className="note" data-selfcheck-words="">{words}</span>
    </div>;
  })}</div>;
}
// FinCom Bridge 2.1.6 posts only to the companies in its PostOnly setting (the owner's own setting per computer); its
// heartbeat carries postOnly ([] when unrestricted) and tally-ingest keeps it on the bridge entry (info.bridges[id].postOnly)
// and on the device record (info.beat.postOnly). The bridge entry first, then the beat; empty or absent: nothing to say.
function postOnlyOf(r) {
  const info = (r.device && r.device.info) || {}, b = (info.bridges || {})[r.id] || {};
  const list = Array.isArray(b.postOnly) ? b.postOnly : Array.isArray((info.beat || {}).postOnly) ? info.beat.postOnly : [];
  return list.map((x) => String(x || "").trim()).filter(Boolean);
}
// round 15 (F3): the posting settings of a computer. The line shows the values the bridge APPLIED (its heartbeat:
// postOnly, postBatchBills, postBatchBank, settingsAt on info.bridges[id], else info.beat); an owner edits them (Posts
// only to: names, empty = any company; bills per request, default 10; bank lines per request, default 50) -> TCloud
// .postSettings -> tally_device_post_settings; while the saved values (tally_devices.post_*) differ from the applied
// ones the line says "waiting for the bridge to apply (within a minute)". A member sees the values. Without migration
// 43 (the columns or the RPC missing) the line says so
const PS_NAMES = (v) => Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean) : null;
function postApplied(r) {
  const info = (r.device && r.device.info) || {}, b = (info.bridges || {})[r.id] || {}, bt = info.beat || {};
  const pick = (k) => b[k] !== undefined ? b[k] : bt[k];
  return { only: PS_NAMES(pick("postOnly")), bills: pick("postBatchBills"), bank: pick("postBatchBank"), at: pick("settingsAt") || "" };
}
function PostSettings({ r, owner }) {
  const [edit, setEdit] = useState(false), [v, setV] = useState({ only: "", bills: "", bank: "" }), [why, setWhy] = useState("");
  const d = r.device || {}, p = TCloud.pane;
  if (p.noPostSettings) return <span className="note" data-post-settings="" data-not-ready="">Posting settings: not available until migration 43 runs</span>;
  const ap = postApplied(r), saved = { only: PS_NAMES(d.post_only), bills: d.post_batch_bills, bank: d.post_batch_bank };
  const shown = { only: ap.only || saved.only || [], bills: num(ap.bills) || num(saved.bills) || 10, bank: num(ap.bank) || num(saved.bank) || 50 };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const waiting = !!d.post_settings_at && !(same(saved.only || [], ap.only || []) && (num(saved.bills) || 10) === (num(ap.bills) || 10) && (num(saved.bank) || 50) === (num(ap.bank) || 50));
  // only0: the names as the box opened, so Save knows whether the owner touched them (p_post_only null when not)
  const open = () => { const only = (saved.only || ap.only || []).join(", "); setV({ only, only0: only, bills: String(num(saved.bills) || shown.bills), bank: String(num(saved.bank) || shown.bank) }); setWhy(""); setEdit(true); };
  const save = async () => { const w = await TCloud.postSettings(d, v); setWhy(w); if (!w) setEdit(false); };
  return <span className="note" data-post-settings="" data-ps-waiting={waiting ? "" : undefined}>
    {"Posting settings: posts only to " + (shown.only.length ? shown.only.join(", ") : "any company") + " · " + shown.bills + " bills per request · " + shown.bank + " bank lines per request"}
    {waiting && <> <span className="bk-warn" data-ps-waiting="">{"— waiting for the bridge to apply (within a minute): saved " + (saved.only ? (saved.only.length ? saved.only.join(", ") : "any company") : "") + (saved.bills != null ? " · " + saved.bills + " bills" : "") + (saved.bank != null ? " · " + saved.bank + " bank lines" : "")}</span></>}
    {owner && !edit && <> <button className="linkbtn" data-ps-edit="" onClick={open}>Edit</button></>}
    {owner && edit && <span className="row" style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginLeft: 6 }}>
      <input type="text" data-ps-only="" aria-label="Posts only to (company names, comma-separated; empty = any company)" placeholder="Posts only to (names, comma-separated; empty = any)" value={v.only} style={{ width: 260 }} onChange={(ev) => setV({ ...v, only: ev.target.value })} />
      <input type="number" data-ps-bills="" aria-label="Bills per request" min="1" max="500" value={v.bills} style={{ width: 64 }} onChange={(ev) => setV({ ...v, bills: ev.target.value })} /><span>bills</span>
      <input type="number" data-ps-bank="" aria-label="Bank lines per request" min="1" max="500" value={v.bank} style={{ width: 64 }} onChange={(ev) => setV({ ...v, bank: ev.target.value })} /><span>bank lines per request</span>
      <button className="btn small primary" data-ps-save="" onClick={save}>Save</button>
      <button className="btn small" data-ps-cancel="" onClick={() => setEdit(false)}>Cancel</button>
      {why && <span className="bk-warn" data-ps-why="">{why}</span>}
    </span>}
  </span>;
}
// round 19 (the owner's decision, 04-Oct): "Trial tools on this computer", per computer, default off. The state is
// tally_devices.trial_tools (migration 46; TCloud.refreshPane reads it apart, p.noTrialTools when the column is missing);
// an owner's switch -> TCloud.trialTools -> tally_device_trial_tools(p_device, p_on); the bridge shows its tray's trial
// items only while it is on. Staff see the state only
function TrialTools({ r, owner }) {
  const d = r.device || {}, p = TCloud.pane;
  if (p.noTrialTools) return <span className="note" data-trial-tools="" data-not-ready="">Trial tools on this computer: not available until migration 46 runs</span>;
  const on = d.trial_tools === true;
  return <span className="note" data-trial-tools="" data-trial-on={on ? "" : undefined}>
    {"Trial tools on this computer: " + (on ? "on" : "off")}
    {owner && <> <button className="btn small" data-trial-tools-switch="" disabled={!!(p.ctl && p.ctl.busy)} onClick={() => TCloud.trialTools(d, !on)}>{on ? "Switch off" : "Switch on"}</button></>}
  </span>;
}
// round 20 (d.3): where this computer's changes come from (tally_devices.recorder_source, migration 47; addon |
// alterid | both, the add-on when not set). An owner picks it -> TCloud.recorderSource -> tally_device_recorder_source;
// staff see the value only; without the column (p.noRecorderSource) nothing is shown
function RecorderSource({ r, owner }) {
  const d = r.device || {}, p = TCloud.pane;
  if (p.noRecorderSource || !p.devices) return null;
  const v = TCloud.RECORDER_SOURCES.some(([k]) => k === d.recorder_source) ? d.recorder_source : "addon";
  const words = (TCloud.RECORDER_SOURCES.find(([k]) => k === v) || [])[1];
  if (!owner) return <span className="note" data-recorder-source="">{"Changes come from: " + words}</span>;
  return <span className="note" data-recorder-source="">{"Changes come from: "}
    <select data-recorder-source-pick="" aria-label={"Where the changes on the Tally computer come from"} value={v} disabled={!!(p.ctl && p.ctl.busy)}
      onChange={(ev) => TCloud.recorderSource(d, ev.target.value)}>
      {TCloud.RECORDER_SOURCES.map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select></span>;
}
// phase 2 (F36, N102): Tally's change recorder on this computer (the bridge's heartbeat: info.bridges[id].recorder,
// FinCom Bridge 2.1.9 on). 17-Oct-2026: one neutral fact for support (no "not recording", nothing to load or turn on;
// FinCom Bridge 2.4.5 puts the add-on into Tally itself): when its lines last reached FinCom, else none in 7 days
const REC_WEEK = 7 * 864e5;
function RecorderLine({ r }) {
  const rc = Rec.recOf(r.device);
  if (!rc) return null;
  const at = Object.values(rc).map((x) => String((x && x.lastAt) || "")).filter((x) => Date.parse(x)).sort().pop() || "";
  const fresh = at && Date.now() - Date.parse(at) <= REC_WEEK;
  return <div className="row" data-recorder="" style={ROW}>
    <span className="note" data-recorder-last={fresh ? at : ""}>{"Add-on lines last received: " + (fresh ? fmtDateTime(at) : "none in 7 days")}</span>
  </div>;
}
// FinCom Bridge 2.3.2 (issue 232): the companies whose entries this bridge no longer asks Tally for, because finding one
// entry took Tally longer than 2 seconds (the beat's recorderBodyFetch, kept by tally-ingest as recorderOff.bodies on the
// bridge's own entry: {company: {off, seconds, at, why}}), one line per company. A 2.2.x bridge's recorderOff (its 2-second
// switch-off, which 2.3.1 lifted) is never shown: only a bridge of version 2.3.2 or later says it this way
const verAtLeast = (v, w) => { const a = String(v || "").split(".").map((x) => parseInt(x, 10) || 0), b = w.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  return true; };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "07-Oct 10:05": the time as the bridge wrote it (its computer's own clock), never moved to another zone
const sinceWords = (at) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(at || "")); return m && MONTHS[+m[2] - 1] ? m[3] + "-" + MONTHS[+m[2] - 1] + " " + m[4] + ":" + m[5] : ""; };
function SlowCompanies({ r }) {
  const bodies = r.recorderOff && typeof r.recorderOff.bodies === "object" ? r.recorderOff.bodies : null;
  if (!bodies || !verAtLeast(r.version, "2.3.2")) return null;
  const names = Object.keys(bodies).filter((co) => co && bodies[co] && bodies[co].off === true).sort();
  if (!names.length) return null;
  return <div data-slow-companies="" style={{ marginLeft: 16 }}>{names.map((co) => { const s = sinceWords(bodies[co].at);
    return <div key={co} className="note" data-slow-company={co}>{co + ": FinCom has stopped asking Tally for this company's entries, because finding one entry took Tally longer than 2 seconds" +
      (s ? " (since " + s + ")" : "") + ". New entries wait as held lines; FinCom tries again by itself, a day at a time. This lifts when a faster FinCom Bridge is installed."}</div>; })}</div>;
}
// FinCom Bridge 2.3.0 (one bridge for each Windows user on a shared server): where this bridge reads and posts: its
// Tally's port, the companies open there and the data folder, as its heartbeat says them (nothing when it says none)
function BridgeWhere({ r }) {
  const parts = [r.tallyPort ? "Tally port " + r.tallyPort : "", (r.open || []).join(", "), r.dataFolder ? "data folder " + r.dataFolder : ""].filter(Boolean);
  if (!parts.length) return null;
  return <span className="note" data-bridge-where="">{parts.join(" · ")}</span>;
}
// migration 54: "Changes only", an owner's switch per bridge: it reads Tally's changes and never takes a posting; the Post
// screen never offers it. Staff see the state only; an older cloud (no table) shows nothing
function ChangesOnly({ r, owner }) {
  const p = TCloud.pane;
  if (p.noTarget || !r.id) return null;
  const on = !!r.changesOnly;
  return <span className="note" data-changes-only="" data-changes-on={on ? "" : undefined}>
    {on ? <span className="tag warn">Changes only: never posts</span> : "Reads and posts"}
    {owner && <> <button className="btn small" data-changes-only-switch="" disabled={!!(p.ctl && p.ctl.busy)} onClick={() => TCloud.changesOnly(r, !on)}>{on ? "Allow posting" : "Changes only"}</button></>}
  </span>;
}
// migration 54: the members who post through this bridge (an owner links anyone; a member's postings go through their own
// bridge by default). The owner's rule of 05-Oct-2026: a member who may write links THEMSELVES to their own bridge (on a
// computer key they made, or this browser's own), when it posts for nobody else
function MemberLink({ r, owner }) {
  const p = TCloud.pane;
  if (p.noTarget || !r.id) return null;
  const members = (Cloud.st && Cloud.st.members) || [], name = (uid) => { const m = members.find((x) => x.user_id === uid); return m ? (m.name || m.email || uid) : uid; };
  const linked = TCloud.linkedTo(r), others = members.filter((m) => m.active !== false && !linked.includes(m.user_id));
  const me = TCloud.me(), role = S.account && S.account.me ? S.account.me.role : "";
  // final review M3: a member links himself only to a bridge on a computer key he made (his own bridge's key)
  const self = !owner && !!me && ["owner", "staff"].includes(role) && !linked.length && !r.changesOnly && r.device.created_by === me;
  if (!owner && !linked.length && !self) return null;
  return <span className="note" data-member-link="">
    {"Posts for: " + (linked.length ? linked.map(name).join(", ") : "nobody linked yet")}
    {self && <> <button className="btn small" data-member-link-self="" disabled={!!(p.ctl && p.ctl.busy)} onClick={() => TCloud.linkMember(me, r)}>Post through this bridge (mine)</button></>}
    {owner && linked.map((uid) => <button key={uid} className="linkbtn" data-member-unlink={uid} onClick={() => TCloud.linkMember(uid, null)}>{" (unlink " + name(uid) + ")"}</button>)}
    {owner && <> <button className="linkbtn" data-release-identity={r.id} onClick={() => TCloud.releaseIdentity(r)}>Release this bridge's identity</button></>}
    {owner && !r.changesOnly && others.length > 0 && <> <select data-member-link-pick="" aria-label={"Link a member to " + TCloud.bridgeWords(r)} value="" disabled={!!(p.ctl && p.ctl.busy)}
      onChange={(ev) => ev.target.value && TCloud.linkMember(ev.target.value, r)}>
      <option value="">Link a member…</option>{others.map((m) => <option key={m.user_id} value={m.user_id}>{m.name || m.email || m.user_id}</option>)}</select></>}
  </span>;
}
// FinCom 2.3.5, the simpler Tally page (the owner: "tally option is so confusing that i am also not able to connect
// properly"): one card a computer and Windows user with ONE plain status line, "Connected · Tally open: GARG SHEKHAR
// (port 9005) · last entry 2 min ago"; when something is wrong the line names the problem and the ONE thing that fixes
// it (an owner's button when there is one). Everything else is under the card's More (and the page's More, below),
// nothing removed: the same parts, the same owner-only rules. The More toggles are remembered in S.tallyMore while
// FinCom is open, so a refresh of the page does not fold them away.
const moreOpen = (k) => !!(S.tallyMore && S.tallyMore[k]);
const moreFlip = (k) => { S.tallyMore = Object.assign({}, S.tallyMore || {}, { [k]: !moreOpen(k) }); render(); };
function MoreToggle({ k, label = "More", less = "Less", ...rest }) {
  const on = moreOpen(k);
  return <button className="linkbtn" data-more-toggle={k} aria-expanded={on ? "true" : "false"} onClick={() => moreFlip(k)} {...rest}>{on ? less : label}</button>;
}
// "2 min ago" / "3 h ago" / "on 07-Oct-2026 10:05 IST": how long ago something happened, in plain words
function agoWords(at) {
  const t = Date.parse(String(at || "")); if (!t) return "";
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  return min < 1 ? "just now" : min < 60 ? min + " min ago" : min < 24 * 60 ? Math.floor(min / 60) + " h ago" : "on " + fmtDateTime(t);
}
// the last entry Tally's change recorder saw on this computer (its companies open), else the last read in its heartbeat
function lastEntryAt(r) {
  const rc = typeof Rec === "object" && Rec.recOf ? Rec.recOf(r.device) : null, open = r.open || [];
  let best = "";
  if (rc) Object.keys(rc).forEach((co) => { const x = rc[co] || {}; if ((!open.length || open.includes(co)) && x.lastAt && String(x.lastAt) > best) best = String(x.lastAt); });
  if (!best && r.main) [].concat(((r.device.info || {}).beat || {}).companies || []).forEach((c) => { const a = c && (c.lastRead || c.at); if (a && String(a) > best) best = String(a); });
  return best;
}
// FinCom Bridge's setup on this site: {file, href (with its fingerprint), dl (the plain address), version, sha}
export function setupOf(m) {
  const set = m && m.setup;
  if (!set) return null;
  const file = set.url.split("/").pop();
  return { file, version: set.version, sha: set.sha256, href: "assets/bridge-go/" + file + "?v=" + set.sha256.slice(0, 12), dl: new URL("assets/bridge-go/" + file, location.href).href.replace(/[?#].*$/, "") };
}
export const DownloadBtn = ({ m, primary }) => { const s = setupOf(m);
  return s ? <a className={"btn small" + (primary ? " primary" : "")} data-bridge-download="" href={s.href} download={s.file}>{"Download FinCom Bridge " + s.version}</a>
    : <span className="note">{m === undefined ? "Reading…" : "The FinCom Bridge setup is not on this site yet."}</span>; };
const ROW = { alignItems: "center", gap: 8, flexWrap: "wrap", margin: "4px 0" };
// next-buttons: the computers read again from FinCom's cloud, and what came of it beside the button (a cloud not reached
// said so; a second click while it reads does nothing)
function PaneCheck({ k, label, hook = {} }) {
  useSaid();
  const busy = busyOf(k);
  return <><button className="btn small" {...hook} disabled={busy} onClick={() => press(k, async () => { await TCloud.refreshPane();
    const e = TCloud.pane && TCloud.pane.err; return e ? { bad: true, text: "Not read: " + String(e).replace(/[.\s]+$/, "") + "." } : "Read again at " + tallyHm(new Date().toISOString()) + "."; })}>{busy ? "Reading…" : label}</button>
    <Said k={k} hook="pane" className="note" /></>;
}
// ---------------------------------------------------------------------------------------------------------------------
// The Tally redesign (the owner, 09-Oct-2026: "Tally link page is also very confusing.. multiple ports.. what should i do
// with that.. whatever actionable is or what relevant information is.. this should be there"): "Your Tally connection".
//   1. Needs you: only what a person must do, one plain line each with ONE button ("Tally is not open on NWS144
//      (anshul)", "Reading stopped by Anshul: Resume", "Install FinCom Bridge 2.4.0 on LAPTOP (ravi): Download",
//      "3 entries of ABC need that day's Day Book: Upload");
//   2. one card a computer and Windows user ("NWS144 · anshul"): its state in words (Connected / Not connected / Needs
//      you), the companies it reads, the last entry received (IST), at most one main action;
//   3. Details (folded, per card): the bridge's version, ports and data folder, requests to Tally, the slow companies,
//      the recorder, the starting points, the nightly checks; and the owner's Settings: Stop/Resume reading, Changes
//      only, the members it posts for, Posting settings, Trial tools, where the changes come from, Make main. Staff see
//      the words without the owner's buttons, as before. Nothing was removed: the same parts, the same RPCs.
// ---------------------------------------------------------------------------------------------------------------------
const isOwner = () => !!(S.account && S.account.me && S.account.me.role === "owner");
// "NWS144 · anshul" (the card's name) and "NWS144 (anshul)" (in a sentence)
// next-fix-tally-links2: never a computer's name or Windows login on the page
const pcName = (r) => "FinCom Bridge" + (r && r.version ? " " + r.version : "");
const pcWords = (r) => "the Tally computer";
// "2 min ago (14:03 IST)"; older than a day: the date and time
const whenWords = (at) => { const a = agoWords(at); if (!a) return ""; return /^on /.test(a) ? a.slice(3) : a + " (" + tallyHm(at) + ")"; };
// the rows (TCloud.bridgesHeard) that are this person's own bridge: the one this browser is proven paired with, else
// their own (lib/ownBridge.js)
function ownRows(rows) {
  const loc = TCloud.localRow ? TCloud.localRow() : null; let ob = null; try { ob = ownBridge(); } catch (e) { ob = null; }
  return rows.filter((r) => (loc && r.id === loc.id && r.device.id === loc.device.id) || (ob && ob.id && r.id === ob.id && (!ob.dev || r.device.id === ob.dev.id)));
}
// one card a computer and Windows user: the main bridge of that user, else the newest (as before)
function cardsOf(rows) {
  const byDev = new Map();
  rows.forEach((r) => { const k = r.device.id + "|" + String(r.user || "").toLowerCase(), h = byDev.get(k); if (!h || (r.main && r.go && !(h.main && h.go)) || (r.go && !h.go)) byDev.set(k, r); });
  return [...byDev.values()];
}
const cardKey = (r) => "pc:" + r.device.id + "|" + String(r.user || "").toLowerCase();
// what this computer needs from a person, in one line, and its one action (null: nothing):
//   {kind, text, act: download | resume | makeMain | baseline | check | details | "", say (staff: who can), book, company}
// The order is statusOf's (an older bridge, offline, stopped from FinCom, paused, Tally not open, reads only, a company
// needing a fresh starting point, a slow company, a version to install by hand)
function needOf(r, latest, owner, allStopped) {
  // next-fix-tally-links2 (the owner, 29-Oct-2026: "no NWS144 type of thing"): never a computer's name or Windows login
  const pc = "the Tally computer", rd = r.read || { state: r.online ? "reading" : "offline", text: "" }, p = TCloud.pane;
  if (!r.go || r.old) return { kind: "install", text: "Install FinCom Bridge" + (latest ? " " + latest : "") + " on " + pc + ": it replaces the older bridge by itself", act: "download" };
  if (!r.online) return { kind: "offline", text: "The Tally computer is not connected" + (r.at ? " since " + tallyHm(r.at) : "") + ". Turn it on and sign in to Windows there: FinCom Bridge starts by itself", act: "check" };
  if (rd.state === "fincomstop") {
    if (allStopped) return null;
    const st = (TCloud.stopFor && TCloud.stopFor(r.device.id)) || {};
    return { kind: "stopped", text: "Reading stopped" + (st.stopped_by ? " by " + who(st.stopped_by) : "") + " on " + pc + ": " + (rd.reason || st.reason || "no reason given"), act: owner ? "resume" : "", say: owner ? "" : "An owner of the firm can resume it." };
  }
  if (rd.state === "paused") return { kind: "paused", text: "Reading is paused on " + pc + ". To resume: " + RESUME_TRAY, act: "check" };
  if (r.tally !== "open" && r.tally !== "busy") return { kind: "tally", text: "Tally is not open on " + pc + ". Open TallyPrime and the company there", act: "check" };
  // (audit 22-Nov-2026, tally-pages 6: Tally open with no company is not "Connected": the same words as the other places)
  if (r.tally === "open" && !(r.open || []).length) return { kind: "nocompany", text: "Tally is open on " + pc + ", but no company is open in it. Open the company in TallyPrime there", act: "check" };
  if (!r.main) return { kind: "main", text: "FinCom Bridge here only reads: another bridge on this computer posts", act: owner ? "makeMain" : "", say: owner ? "" : "An owner of the firm can make it the main bridge." };
  const base = (TCloud.baselines ? TCloud.baselines(r.device.id) : []).filter((x) => x.cur && x.cur.state === "needs_baseline");
  if (base.length) return { kind: "baseline", text: base[0].company + ": " + RESTORED(base[0].cur.state_at, owner), act: owner && !p.noBaselineClear ? "baseline" : "", say: owner ? "" : "An owner of the firm clears it.", book: base[0].book, company: base[0].company };
  const bodies = r.recorderOff && typeof r.recorderOff.bodies === "object" && verAtLeast(r.version, "2.3.2") ? r.recorderOff.bodies : {};
  const slow = Object.keys(bodies).filter((co) => co && bodies[co] && bodies[co].off === true).sort();
  if (slow.length) return { kind: "slow", text: "Tally on " + pc + " is too slow to send " + slow.join(", ") + "'s entries one by one: FinCom tries again by itself, a day at a time", act: "details" };
  if (latest && vnum(latest) > vnum(r.version) && !(p.releases && !p.noControl)) return { kind: "version", text: "Install FinCom Bridge " + latest + " on " + pc, act: "download" };
  return null;
}
// the one button of a Needs you line or a card. In Needs you (top) the buttons carry data-need-act (the card keeps the
// controls' own hooks: data-read-resume, data-make-main, data-baseline-clear, data-bridge-download), so each control
// is found once; both call the same function
function NeedAct({ r, n, m, top }) {
  if (!n) return null;
  const h = (k, v) => top ? { "data-need-act": n.act } : { [k]: v };
  if (n.act === "download") { const s = setupOf(m);
    return s ? <a className="btn small primary" {...h("data-bridge-download", "")} href={s.href} download={s.file}>{"Download FinCom Bridge " + s.version}</a> : <DownloadBtn m={m} primary />; }
  if (n.act === "resume") return <button className="btn small primary" {...h("data-read-resume", r.device.id)} onClick={() => TCloud.readResume(r)}>{top ? "Resume" : "Resume reading"}</button>;
  if (n.act === "makeMain") return <button className="btn small primary" {...h("data-make-main", r.id)} onClick={() => TCloud.makeMain(r)}>Make this the main bridge</button>;
  if (n.act === "baseline") return <button className="btn small primary" data-need-act="baseline" onClick={() => TCloud.baselineClear(n.book, n.company)}>Clear it</button>;
  if (n.act === "check") return <PaneCheck k={"pane:need:" + (r.id || (r.device && r.device.id) || "")} hook={h("data-check-again", "")} label="Check again" />;
  if (n.act === "details") return <button className="btn small" {...h("data-open-details", "")} onClick={() => { S.tallyMore = Object.assign({}, S.tallyMore || {}, { [cardKey(r)]: true }); render(); }}>Details</button>;
  return n.say ? <span className="note">{n.say}</span> : null;
}
// ---------------------------------------------------------------------------------------------------------------------
// ONE page (24-Oct-2026, next-tally-one-page; the owner: "please clear all the excess things which are not required.. make
// it completely like Suvit.. I need a clear page only"): the three steps until the first company is linked, then one line
// of the computers ("Connected computers: NWS144 ● online"); Companies in Tally (parts/TallyCompanies.jsx), the only place
// a company is added, linked, moved, unlinked or synced; Needs you only when something stands; Help & support, closed.
// The clients' table, the computers' status block, "Seen, not linked" and the focus line are gone (a client's "Open in
// Tally page" marks its row instead).
// ---------------------------------------------------------------------------------------------------------------------
// The calm Tally page (15-Oct-2026; the owner: "all these fields are coming in tally linking.. many of them are not
// useful.. clean it and make this user friendly"; "why we need gb texcoat info.. check how Biz Analyst and other
// providers are providing these things"; "I have opened Tally but it is not connected. I don't know how to connect even").
// Like the other Tally connectors, the page answers a few questions and keeps the rest in ONE closed fold:
//   0. How do I connect? Connect Tally (ConnectGuide), the ONE place to connect and link Tally: four steps that tick
//      themselves from the beats; all done, one green line ("Connected · <company> open in Tally · last entry <time>").
//   1. Is Tally working? One line a computer heard in the last 7 days (PcLine): online and last heard, Tally open or not,
//      reading on or paused, the bridge's version ("Update to 2.4.4" only when older).
//   2. Needs you (NeedsYou): only what the guide and the lines do not say (reading stopped on all computers, a computer
//      key refused). The Day Book needs stay on each client's own pages.
//   3. One table (ClientsTable): Client · Tally company · Linked · Last entry received, with Link (the guide's step 4)
//      or nothing.
//   The rest is under "Advanced (for support)" (PageMore): the same parts, the same functions, the same owner-only rules.
// ---------------------------------------------------------------------------------------------------------------------
const WEEK = 7 * 86400e3;
const heardThisWeek = (r) => !!r.at && Date.now() - Date.parse(r.at) < WEEK;
// a bridge's own beat value, else the computer's beat when it is the main bridge (as bridgesHeard reads the others)
function beatOf(r, k) {
  const info = (r.device && r.device.info) || {}, b = (info.bridges || {})[r.id] || {}, bt = info.beat || {};
  return b[k] !== undefined ? b[k] : (r.main || !r.go) ? bt[k] : undefined;
}
// "10-Oct 10:28" (IST)
const shortWhen = (at) => { const s = at ? fmtDateTime(Date.parse(String(at))) : ""; const m = /^(\d\d-[A-Za-z]{3})-\d{4}(?: (\d\d:\d\d))?/.exec(s); return m ? m[1] + (m[2] ? " " + m[2] : "") : ""; };
// the state of one computer, from its beat only (beat.tally, tallyState, ports, open, paused, readStopped, companies)
function pcState(r, latest) {
  const live = r.go && !r.old, rd = r.read || { state: r.online ? "reading" : "offline" }, p = TCloud.pane;
  const ports = [].concat(beatOf(r, "ports") || []);
  const tallyOk = live && r.online && (r.tally === "open" || r.tally === "busy" || ports.some((x) => x && x.ok && !x.skipped));
  const open = live && r.online ? (r.open || []) : [];
  const cos = p.companies || [], linkOf = (co) => cos.find((c) => c.company === co && c.client_id && (!c.device_id || c.device_id === r.device.id));
  const linked = open.filter((co) => linkOf(co));
  const paused = rd.state === "paused", stopped = rd.state === "fincomstop";
  const rel = (p.releases || []).find((x) => x.version === latest), held = !!(p.rollback || (rel && (rel.held_at || rel.withdrawn_at)));
  const update = live && !!latest && vnum(latest) > vnum(r.version) && !held;
  const fine = live && r.online && tallyOk && open.length > 0 && linked.length > 0 && !paused && !stopped;
  // next-tally-suvit: a computer is Connected as its companies are (lib/tallyState.js): heard from, with a company open in
  // Tally; linked or not is the company's row's business, not the computer's
  const word = !live ? ["bad", "Older bridge"] : !r.online ? ["bad", "Offline"] : stopped ? ["bad", "Stopped"] : paused ? ["warn", "Paused"]
    : tallyOk && open.length ? ["ok", "Connected"] : tallyOk ? ["warn", "No company open"] : ["warn", "Tally not open"];
  return { live, rd, tallyOk, open, linked, paused, stopped, update, fine, word, linkOf };
}
// the one download, said "Update to 2.4.4" on a computer's line
function UpdateBtn({ m, label }) {
  const s = setupOf(m);
  return s ? <a className="btn small primary" data-pc-update="" data-bridge-download="" href={s.href} download={s.file}>{label || "Update to " + s.version}</a> : null;
}
// Check again: the bridge is woken through FinCom's cloud (the wake the client pages already send, TWake) and the
// computers are read again (TCloud.refreshPane); nothing new is asked of Tally
// a bridge refused for using another login's link (migration 54/140): plain words, no codes (the bell's alert keeps the
// details for the owner)
const REFUSED_WORDS = "A FinCom Bridge was refused: it tried to use a connection that belongs to another person’s login. Install FinCom Bridge again in that person’s own Windows login (Download FinCom Bridge, at the top), or ask the firm’s owner.";
export function checkAgain() {
  try { if (typeof TWake === "object" && TWake.send) TWake.send({ kind: "wake", what: "active" }); } catch (e) { /* the cloud may not know the wake yet */ }
  return TCloud.refreshPane();
}
// ---------------------------------------------------------------------------------------------------------------------
// Reading (15-Oct-2026; the owner: "I need a proper view of reading works.. like what is done in reading.. and still
// reading"): one row a company each computer heard this week reports in its beat (beat.companies: name, open, phase,
// waiting, lastRead; the bridge's recorder lastAt), its state in plain words, the last entry received, and (only when this
// page already holds Sync activity's lines, Rec.act.rows from tally_recorder_lines) the entries received today. Nothing
// new is asked of the bridge, the cloud or Tally.
// ---------------------------------------------------------------------------------------------------------------------
// FinCom Bridge 2.4.4 (bridge-go/mode.go paused() and its callers: wakeOpen, the ledger events, the nightly catch-up and
// the bank-date night work): a pause stops the background reads only; the live recorder (the add-on's lines) still sends
// what is saved in Tally, and postings and Update from Tally still work
const PAUSE_SAYS = "While paused, FinCom does not read Tally in the background; entries saved in Tally still come in, and postings still work.";
const RESUME_TRAY = "right-click the FinCom icon near the clock → Resume background reading";
// a company open now in another bridge of the firm than this card's (src/js/98-link-record.js tallyServe)
// (its GUID as this card's beat names it, the link record's data folder: tallyServe's checks)
const elsewhere = (r, c) => { const sv = typeof globalThis.tallyServe === "function" ? globalThis.tallyServe(c.name, { own: "", guid: c.guid }) : null; return !!sv && !(sv.dev.id === r.device.id && (!r.id || sv.id === r.id || !sv.id)); };
function readingRows(cards) {
  const p = TCloud.pane, out = [];
  cards.filter((r) => r.go && !r.old).forEach((r) => {
    const cos = [].concat(beatOf(r, "companies") || []).filter((c) => c && c.name), rd = r.read || {}, rs = r.readStopped || {};
    const rc = typeof Rec === "object" && Rec.recOf ? (Rec.recOf(r.device) || {}) : {};
    cos.forEach((c) => {
      const stopWhy = rd.state === "fincomstop" ? (rd.reason || "no reason given") : rs.by === "self" ? (rs.reason || "Tally did not answer in time") : "";
      const waiting = Number(c.waiting) || 0;
      const [lv, state, kind] = !r.online ? ["bad", "Waiting: the Tally computer is offline", "waiting"]
        : stopWhy ? ["bad", "Stopped: " + stopWhy, "stopped"]
        : r.paused || rd.state === "paused" ? ["warn", "Paused", "paused"]
        // next-tally-link-any-bridge: not open in this login's Tally, but in another login's bridge of the firm: read there
        : !c.open && elsewhere(r, c) ? ["ok", "Read by another Windows login’s FinCom Bridge (open there)", "elsewhere"]
        : !c.open ? ["warn", "Waiting: Tally company not open", "waiting"]
        : waiting > 0 ? ["warn", "Catching up: " + waiting + " to fetch", "catching"]
        : c.phase === "live" ? ["ok", "Reading live", "live"]
        : ["warn", "Catching up: first copy", "catching"];
      const rec = (rc[c.name] || {}).lastAt || "", last = [rec, c.lastRead || ""].filter(Boolean).sort().pop() || "";
      out.push({ key: r.device.id + "|" + (r.user || "") + "|" + c.name, r, c, lv, state, kind, last });
    });
  });
  // entries received today: only from the lines this page already holds (Sync activity's, Rec.act.rows)
  const rows = typeof Rec === "object" && Rec.act && Array.isArray(Rec.act.rows) ? Rec.act.rows : null, today = typeof istDay === "function" ? istDay(Date.now()) : "";
  if (rows) out.forEach((x) => { x.today = rows.filter((l) => l.company === x.c.name && (!l.device_id || l.device_id === x.r.device.id) && l.received_at && istDay(Date.parse(l.received_at)) === today).length; });
  return { list: out, today: !!rows };
}
// round 63 (the owner: "don't show every company"): a long list folds to its one summary line; the rows that need the
// person (a client not linked; reading stopped, waiting or paused) show above the fold, at most 5 ("and N more"), and
// "Show all" opens the whole table. The fold is remembered while the page is open (S.tallyFold)
const FOLD_NEEDS = 5;
const foldOpen = (k) => !!(S.tallyFold && S.tallyFold[k]);
function setFold(k, v) { S.tallyFold = Object.assign({}, S.tallyFold, { [k]: v }); render(); }
function FoldToggle({ k, total, shown }) {
  const open = foldOpen(k);
  if (!open && shown >= total) return null;   // every row already shown: nothing to open
  return <button type="button" className="linkbtn" data-show-all={k} aria-expanded={open ? "true" : "false"} onClick={() => setFold(k, !open)}>{open ? "Show less" : "Show all " + total}</button>;
}
function foldRows(k, rows, needs) {
  if (foldOpen(k)) return { shown: rows, more: 0 };
  const need = rows.filter(needs);
  return { shown: need.slice(0, FOLD_NEEDS), more: Math.max(0, need.length - FOLD_NEEDS) };
}
function FoldMore({ k, more }) {
  return more ? <p className="note" data-fold-more={k} style={{ margin: "6px 0 0" }}>{"and " + more + " more · "}
    <button type="button" className="linkbtn" onClick={() => setFold(k, true)}>Show all</button></p> : null;
}
function ReadingView({ cards }) {
  const { list, today } = readingRows(cards);
  if (!list.length) return null;
  const n = (k) => list.filter((x) => x.kind === k).length, word = (k) => (k === 1 ? " company" : " companies");
  const head = "Reading: " + n("live") + word(n("live")) + " live, " + n("waiting") + " waiting for Tally, " + n("stopped") + " stopped"
    + (n("paused") ? ", " + n("paused") + " paused" : "") + (n("catching") ? ", " + n("catching") + " catching up" : "");
  const { shown, more } = foldRows("reading", list, (x) => x.kind === "stopped" || x.kind === "waiting" || x.kind === "paused");
  return <section className="pane treading" data-reading="" data-folded={foldOpen("reading") ? undefined : ""}>
    <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <h3 style={{ margin: 0 }} data-reading-head="">{head}</h3>
      <span className="row" style={{ gap: 14, flexWrap: "wrap" }}><FoldToggle k="reading" total={list.length} shown={shown.length} />
        <button className="linkbtn" data-reading-activity="" onClick={() => goTab("activity")}>See every entry received</button></span></div>
    {n("paused") > 0 && <p className="note" data-reading-paused="" style={{ margin: "4px 0 0" }}>{PAUSE_SAYS}</p>}
    {shown.length > 0 && <ListTable name="tallyReading" className="data" rows={shown} rowKey={(x) => x.key} unit={["company", "companies"]} rowProps={(x) => ({ "data-reading-row": x.c.name, "data-reading-kind": x.kind })}
      cols={[
        { k: "co", role: "party", label: "Company", v: (x) => x.c.name, cell: (x) => x.c.name },
        { k: "st", role: "status", label: "State", v: (x) => x.state, cell: (x) => <span className={"tag " + x.lv} data-reading-state="">{x.state}</span> },
        { k: "last", label: "Last entry received", v: (x) => x.last, cell: (x) => x.last ? shortWhen(x.last) : <span className="note">{"—"}</span> },
        today && { k: "today", label: "Received today", v: (x) => x.today || 0, cell: (x) => String(x.today || 0) },
      ].filter(Boolean)} />}
    <FoldMore k="reading" more={more} />
  </section>;
}
// ---------------------------------------------------------------------------------------------------------------------
// Connect Tally in Suvit's three steps (23-Oct-2026, next-tally-suvit; the owner: "make sure it should connect like
// Suvit.. every step.. don't need extra steps in connection"). Suvit: open the company in Tally; the connector lists it;
// Subscribe; the first sync runs by itself. FinCom, each step ticked by itself from what the computers' beats and the
// links already say (nothing new is asked of the bridge or Tally):
//   1. Install FinCom Bridge on the Tally computer   the one Download             done: a bridge heard this week
//   2. Set Tally's port (26-Oct-2026)                 one free port, the menu      done: his Tally answers on a port no other user's has
//   3. Open your company in TallyPrime               what stops it, if anything   done: a company open on a computer heard now
//   4. Add as client (or Link) in the list           Companies in Tally           done: a company linked to a client
// The older six steps are gone: linking a client (step 4) is the row's Add as client / Link; the ledgers and this year's
// entries (steps 5, 6) are the row's first sync with its progress and confirmation; the Day Book is the row's ⋯ "Upload
// older entries (Day Book)" while days are missing. All three done: one green line under the list.
// openConnectTally(step, cid) (src/js/52) still lands here: steps 1 to 3 the guide's step, 4 and over the list (with the
// client the pointer named: its rows say "Link to <client>").
// ---------------------------------------------------------------------------------------------------------------------
// 26-Oct-2026 (next-tally-port; the owner: "we still need to set the port.. FinCom needs a step: this port is free, and do
// this step in Tally. Everything should be clearly spoken"): step 2, Set Tally's port, between Install and Open. GUIDE_KEYS
// are the steps in order; openConnectTally(1..3) still names Install, Open and the list (STEP_OF)
// next-tally-connect-steps (06-Nov-2026): those steps are now the six live steps at the top of the page (Connect Tally,
// parts/TallySimple.jsx, lib/connectSteps.js); the second list of steps that was here, under For support, is gone
const GUIDE_REFRESH_MS = 30000;
const nOf = (n, one, many) => Number(n).toLocaleString("en-IN") + " " + (n === 1 ? one : many);
const lc = (x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase();
function guideState(rows, latest) {
  const p = TCloud.pane, live = cardsOf(rows).filter(heardThisWeek).filter((r) => r.go && !r.old);
  const st = live.map((r) => [r, pcState(r, latest)]);
  const on = st.filter(([r]) => r.online), tally = on.filter(([, s]) => s.tallyOk), open = tally.filter(([, s]) => s.open.length);
  // step 2 is done when a company is open AND FinCom reads it (reading paused or stopped from FinCom: not yet, and it says how)
  const reading = open.filter(([, s]) => !s.paused && !s.stopped);
  const openNow = [];
  tally.forEach(([rr, ss]) => ss.open.forEach((name) => { if (!openNow.some((o) => lc(o.company) === lc(name))) openNow.push({ company: name, computer: pcName(rr) }); }));
  const pcs = Array.from(new Set(openNow.map((o) => o.computer)));
  const linkedN = new Set([].concat(p.companies || [], (typeof TLight === "object" && TLight.st.cos) || []).filter((c) => c && c.client_id && !(S.companies && S.companies[c.client_id] && S.companies[c.client_id].deleted)).map((c) => lc(c.company))).size;
  const [r, s] = open[0] || tally[0] || on[0] || st[0] || [null, null];
  // step 2 is this Windows user's: this browser's own bridge, else the member's bridge, else the guide's computer
  const loc = TCloud.localRow ? TCloud.localRow() : null, mb = TCloud.myBridge ? TCloud.myBridge() : "";
  const me = (loc && live.find((x) => x.id === loc.id)) || (mb && live.find((x) => x.id === mb)) || r;
  const done = { install: live.length > 0, open: reading.length > 0, add: linkedN > 0 };
  return { done, r, s, live, on, tally, openNow, pcs, linkedN, me, fine: (st.find(([, x]) => x.fine) || open[0] || null) };
}
// the client a pointer named (openConnectTally(4, cid) from a client, Settings, the Clients list), while it is not linked
function guideFor(g) {
  const co = g && g.cid && S.companies ? S.companies[g.cid] : null;
  return co && !co.deleted && typeof tallyLinkOf === "function" && tallyLinkOf(co).state === "unlinked" ? co : null;
}
export function useGuideRefresh() {
  // while the page is open, the computers and companies are read again every 20 seconds, so a step ticks and a company
  // opened in Tally shows in the list without a click (24-Oct-2026: always, not only while a step is not done: "if there
  // is a company open in Tally, it should show always")
  // speed round (27-Oct-2026): the computers' beats (what a step and the open companies come from) every 30 s, and nothing
  // while the tab is hidden; the rest of the page every 5 minutes, and once each time the page is opened (paneOpen)
  useEffect(() => { TCloud.paneOpen(); const t = setInterval(() => {
    if (!document.querySelector("#app [data-tally-simple], #app [data-tco-list], #app [data-cb-page]") || !TCloud.on() || TCloud.pane.busy) return;
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (typing) return;
    TCloud.paneTick();
  }, GUIDE_REFRESH_MS); return () => clearInterval(t); }, []);
}
function GuideRefresh() { useGuideRefresh(); return null; }
// ---------------------------------------------------------------------------------------------------------------------
// ONE status card for this computer (next-tally-smart, 28-Oct-2026; the owner: "show only currently opened Tally; make the
// complete page smart; simple click to connect and get the company; no false alarms at all"):
//   "NWS144 · FinCom Bridge 2.4.7 · Connected" / "Tally open: 2 companies" / a problem in ONE plain line with ONE action.
//   Connect this computer only while it is needed (never connected here, a key FinCom refuses, not linked to the firm);
//   Find Tally only while Tally is not found; a port box only when asked; Refresh always (quiet).
// This computer: this browser's own FinCom Bridge (Bridge.st) with the cloud's row of it (TCloud.localRow); a browser
// elsewhere (a phone): the firm's one computer. More than one computer: a small switch, This computer / All computers
// (S.tallyScope), and nothing about the others until it is turned. Never a step wizard once a computer is connected.
// ---------------------------------------------------------------------------------------------------------------------
const shortUser = (u) => String(u || "").split("\\").pop();
// what this browser knows of this computer: {local (Bridge.st when this browser's bridge answers), me (its cloud row, else
// the firm's one computer), week (the computers heard this week), many}
function thisComputer(rows) {
  // localOn: this browser holds a key for a bridge on this computer (its state may not be read yet): this computer is
  // that bridge's, never the firm's one computer elsewhere
  const localOn = typeof Bridge === "object" && Bridge.on(), local = localOn && Bridge.st && Bridge.st.state === "ok" ? Bridge.st : null;
  const week = cardsOf(rows).filter(heardThisWeek).filter((r) => r.go && !r.old);
  const loc = TCloud.localRow ? TCloud.localRow() : null;
  // next-tally-own-status (the owner, 13-Nov-2026): this browser's bridge, else this person's own bridge; a browser with
  // no bridge of its own (a laptop) shows no computer here, never the best one of the firm
  // next-tally-other-login (05-Nov-2026): on a Tally computer this login's own bridge only (lib/tallySimple.js ownBridge),
  // never the best one of the firm (on a shared server: another Windows login's Tally and its companies)
  const ob = !loc && !localOn ? ownBridge() : null;
  const me = (loc && week.find((r) => r.id === loc.id)) || (ob ? week.find((r) => r.id === ob.id) || null : null);
  return { local, localOn, me, week, many: false };
}
// the scope of the page: "this" (this computer's Tally) or "all" (every computer): the switch only when the firm has more
// than one computer and this browser is on one of them
function scopeOf(tc) {
  // next-fix-tally-links2: no This computer / All computers switch (it named the computers): the firm's one state
  if (!tc.many) return { scope: "this", can: false };
  const can = tc.many && !!(tc.local || tc.me);
  if (!can) return { scope: tc.many ? "all" : "this", can };
  // this browser's bridge not among the firm's computers yet: every computer, until it is turned
  return { scope: S.tallyScope ? (S.tallyScope === "all" ? "all" : "this") : tc.me ? "this" : "all", can };
}
// this computer's watch (a refused key, a bridge here, its state, the code typed connecting the firm's key at once): run
// by the page always (next-tally-simple: the card itself is under For support), and by the card; each read is throttled
function useThisWatch(rows) {
  useRefusedCheck();
  const tc = thisComputer(rows);
  useHereProbe(!tc.local && !tc.localOn && tc.week.length > 0);
  useLocalRead(tc.localOn && !tc.local);
  const c = OC.c, b = OC.busy, localOn = typeof Bridge === "object" && Bridge.on();
  // the code typed (here or below) connected this browser to the bridge: the firm's key at once
  useEffect(() => { if (c && c.st === "code" && localOn && !b) doConnect(false); }, [c && c.st, localOn]);
  return tc;
}
function ThisWatch({ rows }) { useThisWatch(rows); return null; }
const ownFar = () => { try { const o = globalThis.FCOwn ? FCOwn.state() : null; return !!(o && o.state === "ok" && o.far && !o.cloud); } catch (e) { return false; } };
const coarse = () => { try { return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (e) { return false; } };
function ThisComputer({ rows, latest, m, codeBelow, allStopped }) {
  const tc = useThisWatch(rows), { local, me, week } = tc, { scope } = scopeOf(tc);
  const c = OC.c, f = OC.f, b = OC.busy, owner = isOwner();
  const firm = (S.firm && S.firm.firmName) || "your firm", connectedNow = !!(c && c.st === "ok");
  const name = local ? "this computer" : "the Tally computer", ver = (local && local.version) || (me && me.version) || "";
  const s = me ? pcState(me, latest) : null;
  const openHere = local ? [].concat(local.open || []).map((o) => (o && o.name) || "").filter(Boolean) : (s ? s.open : []);
  const tallyUp = local ? !!local.tallyUp : !!(s && s.tallyOk);
  // the one word, the one problem line and its one action (in this order: nothing known here, a refused key, not linked
  // to the firm, offline, stopped, paused, Tally not open, no company open, a slow company or a version by hand: needOf)
  let word = "Connected", lv = "ok", need = "", act = null, kind = "";
  const connectBtn = (label) => <button className="btn small primary" data-oc-connect="" disabled={!!b} onClick={() => doConnect(false)}>{b === "c" ? "Connecting…" : label || "Connect this computer"}</button>;
  const findBtn = <button className="btn small primary" data-oc-find="" disabled={!!b} onClick={doFind}>{b === "f" ? "Looking for Tally…" : "Find Tally"}</button>;
  const n0 = me ? needOf(me, latest, owner, allStopped) : null;
  const reading = tc.localOn && !local && (!Bridge.st || Bridge.st.state !== "down") && Date.now() - (OC.localAt || 0) < 30000 && !(Bridge.st && Bridge.st.error);
  if (!local && !me && reading) { word = "Checking…"; lv = "warn"; kind = "checking"; need = ""; }
  // (review of round 4, 8: the browser's leave is said once on this page, with Show me how, by This computer below
  // (BridgeSettings' LeaveLine): here the word alone, no second wording and no Connect)
  // (review of round 5, causes 1: from Bridge.leaveOff alone, whatever FinCom's cloud lists for a remembered or linked
  // bridge: never "Offline", "Turn it on" or "Connected" above the leave)
  else if (!local && (Bridge.leaveOff() || (!me && tc.localOn && lnaDenied()))) { word = "Blocked by Chrome"; lv = "bad"; kind = "lna"; need = Bridge.leaveOff() ? "" : Bridge.BLOCKED; }
  // (a computer with no bridge of this person's own, the firm's bridges heard elsewhere: grey, never another's state)
  // (next-fix-tally-audit, TALLY-02) this person's own bridge beats to FinCom's cloud and this browser is not paired with
  // it (always so on a phone): connected, from the cloud; pairing this browser is optional, and offered on a computer only
  else if (!local && !me && ownFar()) { word = "Connected"; lv = "ok"; kind = "far"; const phone = coarse();
    need = "Shown from FinCom’s cloud: your FinCom Bridge is connected." + (phone ? "" : " This browser is not paired with it (optional).");
    act = phone ? null : connectBtn("Pair this browser (optional)"); }
  else if (!local && !me) { const far = !tc.localOn && week.length > 0; word = far ? NO_TALLY : "Not connected"; lv = far ? "no" : "bad"; kind = "none";
    need = Bridge.say(null, tc.localOn ? "This browser is not connected to FinCom Bridge on this computer: " + ((Bridge.st && Bridge.st.error) || "it did not answer") + "." : week.length ? "FinCom is not open on a Tally computer here." : "FinCom Bridge is not connected on this computer yet: the steps below take a minute.");
    act = tc.localOn || !week.length ? connectBtn() : null; }
  else if (local && OC.refused && !connectedNow) { word = "Not accepted"; lv = "bad"; kind = "refused";
    need = "FinCom Bridge here has a key FinCom does not accept any more (it was connected to a firm that is gone, or its key was removed), so Tally is not reaching FinCom. Connect this computer gets a new key for " + firm + " at once."; act = connectBtn(); }
  else if (local && !me && !connectedNow && !beatFresh(local.beat)) { word = "Not linked to " + firm; lv = "warn"; kind = "unlinked"; need = "FinCom Bridge on this computer is not sending Tally to " + firm + " yet."; act = connectBtn(); }
  else if (n0 && (n0.kind === "offline" || n0.kind === "install") && !local) { word = n0.kind === "offline" ? "Offline" : "Older bridge"; lv = "bad"; kind = n0.kind; need = n0.text; act = <NeedAct r={me} n={n0} m={m} />; }
  else if (s && s.stopped) { word = "Stopped"; lv = "bad"; kind = "stopped"; const st = (TCloud.stopFor && TCloud.stopFor(me.device.id)) || {};
    need = "Reading stopped" + (st.stopped_by ? " by " + who(st.stopped_by) : "") + ": " + (s.rd.reason || st.reason || "no reason given");
    act = owner && !allStopped ? <button className="btn small primary" data-read-resume={me.device.id} onClick={() => TCloud.readResume(me)}>Resume reading</button> : !owner ? <span className="note">An owner of the firm can resume it.</span> : null; }
  else if (s && s.paused) { word = "Paused"; lv = "warn"; kind = "paused"; need = "Reading is paused here. To resume: " + RESUME_TRAY + "."; }
  else if (!tallyUp) { word = "Tally not open"; lv = "warn"; kind = "tally"; need = "Tally is not open on " + name + ". Open TallyPrime and your company" + (local ? ", then Find Tally." : "."); act = local ? findBtn : me ? <button className="btn small" data-check-again="" onClick={checkAgain}>Check again</button> : null; }
  else if (!openHere.length) { word = "No company open"; lv = "warn"; kind = "noco"; need = "Tally is open, but no company is. Open your company in TallyPrime: it shows here within a minute."; }
  else if (n0 && n0.kind !== "tally" && n0.kind !== "main") { word = n0.kind === "version" ? "Update ready" : "Needs you"; lv = "warn"; kind = n0.kind; need = n0.text; act = <NeedAct r={me} n={n0} m={m} />; }
  else if (s && s.update) { word = "Connected"; lv = "ok"; kind = "update"; need = ""; }
  // his Tally's port (the owner's step of 26-Oct-2026): not answering on one yet (set), or the same port as another Windows
  // user's Tally on this computer (clash: FinCom may be reading the wrong Tally), said here once a computer is connected
  // next-tally-connect-steps: Tally not open, its connection or no company: this login's step and its words (one source)
  let st = null; try { st = ["tally", "noco", ""].includes(kind) && (local || me) ? connectNow(latest) : null; } catch (e) { st = null; }
  if (st && st.n >= 2 && st.n <= 4) { if (st.n === 3) { word = "Connection off"; lv = "warn"; kind = "port"; } need = stepLine(st); }
  const tallyLine = kind === "none" || kind === "refused" || kind === "lna" || kind === "far" ? "" : tallyUp ? "Tally open: " + (openHere.length ? nOf(openHere.length, "company", "companies") : "no company open") : "Tally not open";
  const refresh = () => doRefresh(checkAgain);
  const calm = !kind && scope !== "all" && !needsItems().length;
  const g0 = S.tallyGuide || {}, gOpen = !!(g0.at && (g0.step || 0) > 0 && (g0.step || 0) < 3), setupOk = !!(local || me || week.length) && !["none", "refused", "unlinked", "checking", "lna"].includes(kind);
  return <section className="pane tsc" data-status-card={kind || "ok"} data-scope={scope} data-all-good={calm ? "" : undefined} aria-label="This computer">
    <div className="tsc-top">
      <div className="tsc-name" data-tsc-name="" data-pc-lines={scope !== "all" && me ? "" : undefined} data-pc-line={scope !== "all" && me ? me.device.id : undefined} data-pc-state={scope !== "all" && me ? word.toLowerCase() : undefined}><b>{"FinCom Bridge" + (ver ? " " + ver : "")}</b>
        {scope !== "all" && <span className={"tag " + lv} data-tsc-word="" data-connected-line="">{word}</span>}</div>
      <span className="tsc-right">
        {/* this browser not connected to a FinCom Bridge: the one click, quiet (the owner: "a simple click to connect") */}
        {!local && kind !== "none" && kind !== "lna" && OC.here === "mine" && <button className="linkbtn" data-oc-connect="" data-oc-here={OC.here} disabled={!!b} onClick={() => doConnect(false)}>{b === "c" ? "Connecting…" : "Connect this computer"}</button>}
        {/* next-fix-tally-links (the owner: "the steps was hidden after connecting"): connected, the steps stay folded
            behind this small link (Connect another computer: step 1 asked again; Hide the steps folds them back) */}
        {setupOk && <button className="linkbtn" data-tsc-setup="" aria-expanded={gOpen} onClick={() => { if (gOpen) { S.tallyGuide = {}; render(); } else openConnectTally(1, ""); }}>Set up again / another computer</button>}
        <button className="linkbtn" data-oc-get="" data-tsc-refresh="" disabled={!!b} onClick={refresh}>{b === "g" ? "Refreshing…" : "Refresh"}</button></span>
    </div>
    {<>
      {tallyLine && <p className="tsc-line" data-tsc-tally={openHere.length}>{tallyLine}</p>}
      {need && <p className={"tsc-need " + lv} data-tsc-need={kind} data-oc-refused={kind === "refused" ? "" : undefined}><span>{need}</span>{act && <span className="tsc-act">{act}</span>}</p>}
      {/* the owner's port step (26-Oct-2026), here once a computer is connected: only while his Tally is not answering on a
          port of its own (not found, or the same port as another Windows user's) */}
      {TCloud.on() && setupOk && <TodayStatus />}
      {s && s.update && !s.stopped && kind !== "version" && kind !== "lna" && <p className="tsc-line note" data-tsc-update="">{"A newer FinCom Bridge is ready for this computer. "}<UpdateBtn m={m} /></p>}
    </>}
    {/* the clicks' answers, in plain words (each once; a line goes when the next click answers) */}
    {/* (fix round 2 of the check round, causes 2: while the browser's leave is the cause, no earlier press's answer beside it) */}
    {kind !== "lna" && <>
    <Line r={c} hook="connect" />
    {c && c.st === "code" && (codeBelow ? <p className="note" data-oc-code-below="">Or type the 6 digits in Connect this computer below.</p> : <div className="oc-code"><CodeBox /></div>)}
    {c && (c.st === "none" || c.st === "old") && <div className="oc-dl"><DownloadBtn m={m} primary /></div>}
    {(kind === "tally" || (f && f.st !== "found")) && <Found f={f} />}
    </>}
  </section>;
}
// the page's list: the companies OPEN in Tally right now (live: the beats every 30 s, this browser's bridge, and Refresh),
// on this computer (the scope) or on every computer. A company seen earlier and not open now is not here: linked, it is
// under Clients linked to Tally below the list; not linked, under Help & support › Every company seen. From a client not linked ("Choose on
// Tally page"): the open companies ranked for it, each with "Link to <client>"
function OpenCompanies({ rows }) {
  const g = S.tallyGuide || {}, forCo = guideFor(g);
  // next-tally-other-login: open now is THIS login's own Tally only (ownOpen); one open in another login's Tally right now
  // is that login's: not here, nor offered to link
  const own = ownOpen(), all = companyRows().filter((r) => !own.theirs(r)).map((r) => Object.assign(r, { open: own.open(r) }));
  const openHere = (r) => r.open;
  // next-fix-tally-links: the linked clients (open or not) are their own quiet section under this list, Clients linked to
  // Tally (parts/TallyCompanies.jsx LinkedClients), always there; this list is the companies open now only
  let list = forCo ? all.slice() : all.filter(openHere);
  const note = forCo ? <p className="note tco-for" data-tco-for={forCo.id}>{"Linking " + forCo.name + ": press “Link to " + forCo.name + "” on its company. "}
    <button className="linkbtn" data-tco-for-clear="" onClick={() => { S.tallyGuide = {}; render(); }}>Show the list for every client</button></p> : null;
  if (forCo) {
    const sc = new Map((typeof suggestFor === "function" ? suggestFor(forCo, list.map((r) => Object.assign({}, r, { client: "" }))) : []).map((x) => [x.company, x]));
    list = list.map((r) => { const x = sc.get(r.company); return Object.assign(r, x && !r.client ? { why: x.why || undefined, score: x.score } : { score: -1 }); })
      .sort((a, b) => (b.open - a.open) || (b.score - a.score) || String(b.seen).localeCompare(String(a.seen)));
  }
  const focus = !forCo && S.tallyFocus && S.companies && S.companies[S.tallyFocus] ? S.tallyFocus : "";
  const none = <p className="note" data-tco-empty="" data-tco-none-open="">{"No company is open in Tally right now. Open your company in TallyPrime: it shows here within a minute."}</p>;
  const nOpen = list.filter((r) => r.open).length, inList = new Set(list.map((r) => coKey(r.company)));
  return <section className="pane tcompanies" data-tally-focus={focus || undefined}>
    <CompaniesInTally rows={list} forCo={forCo} note={note} focus={focus} title="Open in Tally now" empty={forCo ? null : none}
      count={(l) => nOf(nOpen, "company", "companies") + " open"} after={<LinkedClients inList={inList} here={own.laptop ? null : own.keys} />} /></section>;
}
// 2. Needs you: only what neither the guide nor a computer's line says (reading stopped on all computers, a computer key
// refused). sources: the slot for 2.4.1's card of a book open in two data locations (SourceCards on next-241), drawn
// first in this list when given
function needsItems() {
  const owner = isOwner(), p = TCloud.pane, allStopped = TCloud.stoppedAll && TCloud.stoppedAll();
  const stopAll = (p.stops || []).find((x) => !x.device_id && !x.cleared_at);
  const items = [];
  if (allStopped) items.push(<li key="all" data-need="stopped-all" data-stopped-all="">
    <span>{"Reading stopped on all computers" + (stopAll && stopAll.stopped_by ? " by " + who(stopAll.stopped_by) : "") + ": " + ((stopAll && stopAll.reason) || "no reason given")}</span>
    {owner ? <button className="btn small primary" data-read-resume-all="" onClick={() => TCloud.readResume(null)}>Resume</button> : <span className="note">An owner of the firm can resume it.</span>}</li>);
  (p.devices || []).filter((d) => !d.revoked && d.info && d.info.idRefused && globalThis.FCOwn && FCOwn.sees(d.id)).forEach((d) => items.push(<li key={"refused-" + d.id} data-need="refused" data-id-refused={d.id}><span>{REFUSED_WORDS}</span></li>));
  return items;
}
function NeedsYou({ sources = null }) {
  const items = needsItems();
  if (!items.length && !sources) return null;
  return <section className="pane tneeds" data-needs-you="">
    <h3 style={{ margin: "0 0 6px" }}>Needs you</h3>
    {/* SLOT (FinCom 2.4.1): the card of a book open in two data locations goes here (SourceCards, next-241) */}
    {sources && <div data-needs-slot="sources">{sources}</div>}
    <ul className="tneeds-list">{items}</ul>
  </section>;
}
// the card's state in words
function cardState(r, n) {
  // (TALLY-10: a computer switched off is grey; red only while a posting waits for Tally)
  if (r.go && !r.old && !r.online) return [(typeof CloudJobs === "object" && [].concat(CloudJobs.list || []).some((j) => j && j.status === "waiting" && !j.dismissed_at)) ? "bad" : "no", "Not connected"];
  if (n) return ["warn", "Needs you"];
  return ["ok", "Connected"];
}
// 2. one card a computer and Windows user
// FinCom Bridge 2.4.5: what the installer did with FinCom's add-on line in each tally.ini (the beat's tallyIni). A tally.ini
// that says "User TDL = No" is left untouched (the owner's default, decision pending) and said here for support; a line
// added or already there says nothing.
const INI_WORDS = { notadded: "does not have FinCom's add-on line yet; FinCom adds it when Tally is closed.", "usertdl-no": "says User TDL = No, so FinCom left it untouched: Tally does not load FinCom's add-on when it starts.",
  failed: "could not be changed; FinCom's add-on is not loaded when Tally starts.", refused: "is not an ordinary file; FinCom left it untouched.",
  unreadable: "could not be read; FinCom left it untouched.", shared: "is shared by every user of this computer, so FinCom left it untouched: load the add-on in your own Tally (F1 Help > TDLs & Add-ons)." };
function TallyIniLines({ r }) {
  const l = [].concat((((r.device || {}).info || {}).beat || {}).tallyIni || []).filter((x) => x && INI_WORDS[x.state]);
  return l.map((x, i) => <div key={i} className="row" style={ROW}><span className="note" data-tally-ini={x.state}>{"tally.ini " + (x.path || "") + " " + INI_WORDS[x.state]}</span></div>);
}
// 26-Oct-2026 (the owner: older entries come ONLY by uploading Tally's Day Book file, never fetched automatically): the
// per-computer "Reading older entries" switch, its office hours and the old-days test line are gone from the page (no
// call to tally_device_period_fetch / tally_device_period_night is left in the app)
function ComputerCard({ r, latest, m, focus }) {
  const owner = isOwner(), p = TCloud.pane, allStopped = TCloud.stoppedAll && TCloud.stoppedAll();
  const rd = r.read || { state: r.online ? "reading" : "offline", text: "" }, live = r.go && !r.old, k = cardKey(r), open = moreOpen(k);
  const n = needOf(r, latest, owner, allStopped), [lv, word] = cardState(r, n);
  // the companies it reads (open in its Tally), and the last entry it sent (Tally's change recorder, else its last read)
  const cos = live ? (r.open || []) : [], last = live ? lastEntryAt(r) : "";
  // a plain note when all is well but something is going on by itself (Tally busy, asked again, a new version on its way)
  const st = lineState(r, latest, owner);
  const quiet = n ? "" : rd.state === "retrying" ? "Tally did not answer in time; FinCom asks again by itself."
    : r.tally === "busy" ? "Tally is busy; FinCom carries on when it is free."
    : allStopped ? "Reading stopped on all computers (see Needs you)."
    : /update ready/.test(st.text) ? st.act : "";
  const stopped = !!(TCloud.stopFor && TCloud.stopFor(r.device.id)) || !!(r.readStopped && r.readStopped.by === "fincom");
  return <div className={"tcard" + (focus ? " tcard-focus" : "")} data-computer={r.device.id} data-bridge-user={r.user || ""} data-read-state={live ? rd.state : "old"} data-card-state={word} data-focus={focus ? "" : undefined}>
    <div className="row" style={{ alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <b data-card-name="">{pcName(r)}</b><span className={"tag " + lv} data-bridge-state="">{word}</span>
      {live && <span style={{ marginLeft: "auto" }}><MoreToggle k={k} label="Details (for support)" less="Hide details" aria-label={"Details of " + pcName(r)} /></span>}
    </div>
    <div className="tcard-facts">
      <div data-card-companies="">{cos.length ? <>{r.online ? "Reads " : "Read when last connected: "}{cos.map((c, i) => <span key={c}>{i > 0 && ", "}<b>{c}</b></span>)}</> : <span className="note">{live && r.online ? "No company open in Tally" : "No company being read"}</span>}</div>
      <div data-card-last="">{last ? "Last entry received " + whenWords(last) : <span className="note">No entry received yet</span>}</div>
    </div>
    <div data-status-line="" data-bridge-line={r.id || "old"} data-level={n ? (lv === "ok" ? "warn" : lv) : lv} className="tcard-line">
      {n ? <><span data-bridge-act="">{n.text}</span>{" "}<NeedAct r={r} n={n} m={m} /></> : quiet ? <span className="note">{quiet}</span> : null}
    </div>
    {open && <div data-card-more="" className="tcard-more">
      <div className="tcard-sub">Details (for support)</div>
      <div className="row" style={ROW}><span className="note" data-card-version="">{"FinCom Bridge " + (r.version || "") + (r.runMode ? " · " + (RUN[r.runMode] || r.runMode) : "") + (r.main ? " · main bridge: reads and posts" : " · reads only")}</span></div>
      {rd.state !== "reading" && <div className="row" style={ROW}><span className="note" data-read-text="">{rd.state === "paused" ? "Reading paused" : rd.text}</span></div>}
      <div className="row" style={ROW}><BridgeWhere r={r} /></div>
      <div className="row" style={ROW}><ReadWho r={r} /><Reqs r={r} /></div>
      {postOnlyOf(r).length > 0 && <div className="row" style={ROW}><span className="note" data-post-only="" title="FinCom Bridge posts only to these Tally companies (its PostOnly setting); it reads every company open">{"Posts only to: " + postOnlyOf(r).join(", ")}</span></div>}
      <RecorderLine r={r} />
      <SlowCompanies r={r} />
      <Baselines r={r} owner={owner} />
      <SelfChecks r={r} />
      <TallyIniLines r={r} />
      <div className="tcard-sub" data-card-settings="">{owner ? "Settings" : "Settings (an owner of the firm changes these)"}</div>
      {owner && !allStopped && <div className="row" style={ROW}>{stopped ? n && n.act === "resume" ? null : <button className="btn small" data-read-resume={r.device.id} onClick={() => TCloud.readResume(r)}>Resume reading</button>
        : <button className="btn small" data-read-stop={r.device.id} onClick={() => TCloud.readStop(r)}>Stop reading on this computer</button>}</div>}
      <div className="row" data-bridge-per-user="" style={ROW}><ChangesOnly r={r} owner={owner} /><MemberLink r={r} owner={owner} /></div>
      <div className="row" style={ROW}><PostSettings r={r} owner={owner} /></div>
      <div className="row" style={ROW}><TrialTools r={r} owner={owner} /></div>
      <div className="row" style={ROW}><RecorderSource r={r} owner={owner} /></div>
      {!r.main && !(n && n.act === "makeMain") && (owner ? <div className="row" style={ROW}><button className="btn small" data-make-main={r.id} onClick={() => TCloud.makeMain(r)}>Make this the main bridge</button></div>
        : <div className="row" style={ROW}><span className="note">An owner of the firm can make it the main bridge.</span></div>)}
    </div>}
  </div>;
}
function BridgeLines({ cards, latest, m, focusDev }) {
  const p = TCloud.pane, ctl = p.ctl || {};
  return <div data-bridge-lines="" data-computers="">
    {cards.map((r) => <ComputerCard key={r.device.id + "|" + (r.user || "")} r={r} latest={latest} m={m} focus={!!focusDev && r.device.id === focusDev} />)}
    {ctl.err && <p className="bk-alert bad" data-control-err="" style={{ margin: "6px 0" }}><Msg text={ctl.err} /></p>}
    {ctl.ok && <p className="note" data-control-ok="" style={{ margin: "6px 0" }}>{ctl.ok}</p>}
  </div>;
}
// the page's one fold, "Advanced (for support)" (the calm page, 15-Oct-2026), closed by default: Sync activity and
// Everything sent, each computer's details and the owner's settings (as before, with their own Details), the versions
// (hold, let go, roll back, withdraw), Stop reading on all computers, every bridge heard from (the old ones too), the
// clients' lines, connect another computer, this browser's own connection (its Connect steps, the Tallys found with their
// ports and Windows sessions, Check my Tally, the reading test, the bridge's log), the connection history, and FinCom
// Bridge's install again (fingerprint, direct link, PowerShell, Windows blocked it?)
// round 66 (the owner, 16-Oct-2026: "3 or 4 pages of Tally things.. need a very simple Tally page"): the fold is "Help &
// support", closed by default, its parts under small headings: the reading table and the clients' table (folded as
// before), activity, each computer heard this week (a bridge not heard for 7 days is only counted here, and listed in
// Every bridge), versions, this browser's own bridge, install on another computer. The outdated "Clients' Tally" lines
// ("reads only when needed… nightly catch-up", wrong since 2.2) are gone: Update from Tally is on each client's pages.
// next-tally-simple (02-Nov-2026): the page before the simple one lives under ONE closed "For support" (ForSupport, below):
// this computer's card with its connect, Find Tally and port, the steps with the port, the companies open in Tally with their
// ⋯, every client's Tally company with Change and Unlink, and this fold ("Every support tool") as before; the computers'
// names live only there
function PageMore({ rows, latest, m, cards, older = [], connectStep }) {
  const owner = isOwner(), open = moreOpen("page");
  const allStopped = TCloud.stoppedAll && TCloud.stoppedAll();
  const H = ({ children, id }) => <h4 className="tadv-h" data-help-part={id} style={{ margin: "16px 0 6px" }}>{children}</h4>;
  return <div className="pane tadvanced" data-page-more="" data-advanced="" style={{ padding: "8px 16px" }}>
    <MoreToggle k="page" data-bridge-details="" label="Every support tool" less="Hide the support tools" />
    {open && <div data-bridge-more="" style={{ marginTop: 6 }}><Staged>
      {cards.length > 0 && <ReadingView cards={cards} />}
      {/* round 89: deductions on challans the server does not have, after fetching the challans again (54-live-sync.js heal) */}
      {typeof BookItems === "object" && Object.entries(BookItems.st || {}).filter(([, x]) => x && x.chMiss > 0).map(([cid, x]) => <p key={cid} className="note bad" data-sync-chmiss={cid}>
        {((S.companies[cid] || {}).name || cid) + ": deductions point at " + x.chMiss + " challan" + (x.chMiss === 1 ? "" : "s") + " not on the server; they are listed under Not on any challan (TDS › Deductions) to choose again."}</p>)}
      {TCloud.on() && <><H id="activity">Activity</H>
      <nav className="row tadv-links" aria-label="Tally, for support" style={{ gap: 8, flexWrap: "wrap", margin: "0 0 4px" }}>
        {TALLY_TABS.filter(([id]) => id !== "computers").map(([id, label]) => <button key={id} className="btn small" data-tally-tab={id} onClick={() => goTab(id)}>{label}</button>)}</nav></>}
      {(cards.length > 0 || older.length > 0) && <H id="computers">{owner ? "Each bridge’s settings" : "Your FinCom Bridge"}</H>}
      {cards.length > 0 && <BridgeLines cards={cards} latest={latest} m={m} />}
      {/* the owner's management: a bridge not heard from for 7 days or more keeps its card, folded (Make main stays possible) */}
      {older.length > 0 && <details data-old-computers={older.length} style={{ margin: "6px 0" }}><summary>{"Older computers (" + older.length + ")"}</summary>
        <BridgeLines cards={older} latest={latest} m={m} /></details>}
      <H id="versions">Versions</H>
      <Release rows={rows} latest={latest} owner={owner} />
      {owner && TCloud.on() && !allStopped && <div className="row" style={{ gap: 8, margin: "6px 0 10px" }}>
        <button className="btn small" data-read-stop-all="" onClick={() => TCloud.readStop(null)}>Stop reading on all computers</button></div>}
      <H id="this-computer">This computer</H>
      <BridgeSettings inDetails />
      <H id="companies">Every company seen in Tally</H>
      <p className="note" style={{ margin: "0 0 6px" }}>Companies the firm’s computers have seen earlier, not open in Tally now and linked to no client: to link one, or take one off the list.</p>
      <CompaniesInTally hook="all" title="" only={(r) => !r.open && !(r.client && S.companies && S.companies[r.client] && !S.companies[r.client].deleted)}
        empty={<p className="note" data-tco-empty="">None: every company seen is open in Tally now or linked to a client.</p>} />
    </Staged></div>}
  </div>;
}
// next-tally-page-redesign (the owner: "I can't see the bridge download button"): Install again or on another computer, at
// the top of Advanced (it was under Advanced › Every support tool, two folds down), with the Download
function InstallAgain({ m, rows }) {
  return <div className="tinstall" data-install-again=""><h4 className="tadv-h" data-help-part="install" style={{ margin: "0 0 6px" }}>Install again or on another computer</h4>
    <p className="note" style={{ margin: "0 0 6px" }}><button className="linkbtn" data-guide-again="" onClick={() => openConnectTally(1, "")}>Connect another computer</button>{" (the steps, on that computer)"}</p>
    <BridgeDownload m={m} again={rows.length > 0} /></div>;
}
// next-tally-page-redesign (Sentry FINCOM-APP-STAGING-K: opening For support ran 2.2 s of script in one task, all its
// lists at once: this computer, the companies open with the linked clients, every support tool). Advanced draws its parts
// one task each, one after the other (a part a tick), so the click answers at once and no task holds the page long
function Staged({ children }) {
  const list = Children.toArray(children).filter(Boolean), [k, setK] = useState(1);
  useEffect(() => { if (k >= list.length) return; const t = setTimeout(() => setK((x) => x + 1), 0); return () => clearTimeout(t); }, [k, list.length]);
  return <>{list.slice(0, k)}{k < list.length && <p className="note" data-staged-wait="">Loading the rest…</p>}</>;
}
// For support (next-tally-simple): closed by default (S.tallyMore.support, kept while FinCom is open)
// next-tally-page-redesign: "Advanced (for support)", closed by default, everything that is not the top line and the table
// (ux wave 2: flat, inside the new look's one "Advanced (for support)" fold, newlook/Tally.jsx: its parts at once, no
// second toggle)
function ForSupport({ children, flat = false }) {
  if (flat) return <div className="tsupport-body" data-support-body="" style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 12 }}><Staged><PcMap />{children}</Staged></div>;
  const open = moreOpen("support");
  return <section className="pane tsupport" data-for-support="" data-support-open={open ? "" : undefined} style={{ padding: "8px 16px" }}>
    <button type="button" className="tsupport-toggle" data-more-toggle="support" data-support-toggle="" aria-expanded={open ? "true" : "false"} onClick={() => moreFlip("support")}>
      <span className="tsupport-title">Advanced (for support)</span><span className="note tsupport-sub">{open ? "Hide ▾" : "Your bridge · history · install · versions · log ▸"}</span></button>
    {open && <div className="tsupport-body" data-support-body="" style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 12 }}><Staged><PcMap />{children}</Staged></div>}
  </section>;
}
// next-tally-own-status (the owner, 13-Nov-2026): "Every bridge FinCom has heard from" (BridgesHeard: each Windows user's
// bridge, its Tally and its companies open) is gone for everyone, the owner too, with "Computers with Tally: N connected"
// and the older bridges' count: under Advanced a member of staff finds only their own bridge's card (ownRows)
const RUN = { user: "just for this user", service: "Windows service", window: "started by hand" };

// review of 02-Oct-2026: when Windows blocks the download or the install, the exact steps, with pictures of what Windows
// shows (drawn here, simplified), and a place to drop the install log when the bridge could not send it itself
const Shot = ({ title, children, label }) => <figure style={{ margin: 0 }} aria-label={label}>
  <svg viewBox="0 0 320 170" width="320" height="170" role="img" aria-label={label} style={{ maxWidth: "100%", height: "auto", border: "1px solid var(--rule-soft)", borderRadius: 6 }}>
    <rect x="0" y="0" width="320" height="170" fill="#1C5FA8" />
    <text x="16" y="34" fill="#fff" fontSize="17" fontFamily="Segoe UI, sans-serif">{title}</text>
    {children}
  </svg></figure>;
function BlockedHelp() {
  const p = TCloud.pane, ls = p.logSent;
  return <div className="bdiag" data-install-help="" style={{ marginTop: 12 }}>
    <h3 style={{ margin: "0 0 6px" }}>If Windows blocks the download or the setup</h3>
    <ol style={{ margin: "0 0 0 18px", padding: 0, lineHeight: 1.55 }}>
      <li><b>“Windows protected your PC”</b> (SmartScreen; the test build is not signed yet): press <b>More info</b>, then <b>Run anyway</b>.
        <div className="row" style={{ gap: 12, margin: "8px 0", flexWrap: "wrap" }}>
          <Shot label="Step 1: Windows protected your PC, press More info" title="Windows protected your PC">
            <text x="16" y="62" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">Microsoft Defender SmartScreen prevented an</text>
            <text x="16" y="77" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">unrecognised app from starting…</text>
            <rect x="12" y="88" width="72" height="22" fill="none" stroke="#FFD24A" strokeWidth="3" rx="3" />
            <text x="18" y="104" fill="#fff" fontSize="12" textDecoration="underline" fontFamily="Segoe UI, sans-serif">More info</text>
            <rect x="222" y="130" width="84" height="26" fill="#fff" opacity=".85" /><text x="246" y="148" fill="#1C5FA8" fontSize="12" fontFamily="Segoe UI, sans-serif">Don’t run</text>
            <text x="100" y="104" fill="#FFD24A" fontSize="12" fontFamily="Segoe UI, sans-serif">1. press this</text>
          </Shot>
          <Shot label="Step 2: press Run anyway" title="Windows protected your PC">
            <text x="16" y="62" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">App: FinComBridge-Setup-2.x.exe</text>
            <text x="16" y="77" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">Publisher: Unknown publisher</text>
            <rect x="122" y="130" width="90" height="26" fill="#fff" opacity=".85" /><text x="138" y="148" fill="#1C5FA8" fontSize="12" fontFamily="Segoe UI, sans-serif">Run anyway</text>
            <rect x="119" y="127" width="96" height="32" fill="none" stroke="#FFD24A" strokeWidth="3" rx="3" />
            <rect x="222" y="130" width="84" height="26" fill="#fff" opacity=".85" /><text x="246" y="148" fill="#1C5FA8" fontSize="12" fontFamily="Segoe UI, sans-serif">Don’t run</text>
            <text x="16" y="148" fill="#FFD24A" fontSize="12" fontFamily="Segoe UI, sans-serif">2. then this</text>
          </Shot>
        </div></li>
      <li><b>The browser stops the download</b> (“isn’t commonly downloaded”, or Edge’s <b>Keep</b>): open the downloads list, press <b>…</b> next to the file, then <b>Keep</b> and <b>Keep anyway</b>. Or download it with the PowerShell command above instead: a file saved that way is not stopped by SmartScreen.</li>
      <li><b>Windows asks for an administrator’s password</b> (User Account Control) and you have none: press <b>No</b>. Run the setup again and keep <b>Just for me</b> (the default): it needs no administrator. Only <b>For all users</b> (a Windows service) needs one, and the setup says so before Windows asks.
        <div style={{ margin: "8px 0" }}><Shot label="User Account Control: press No when you have no administrator" title="User Account Control">
          <text x="16" y="62" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">Do you want to allow this app to make changes</text>
          <text x="16" y="77" fill="#fff" fontSize="11" fontFamily="Segoe UI, sans-serif">to your device? (an administrator’s password)</text>
          <rect x="40" y="130" width="110" height="26" fill="#fff" opacity=".6" /><text x="84" y="148" fill="#1C5FA8" fontSize="12" fontFamily="Segoe UI, sans-serif">Yes</text>
          <rect x="170" y="130" width="110" height="26" fill="#fff" opacity=".85" /><text x="218" y="148" fill="#1C5FA8" fontSize="12" fontFamily="Segoe UI, sans-serif">No</text>
          <rect x="167" y="127" width="116" height="32" fill="none" stroke="#FFD24A" strokeWidth="3" rx="3" />
          <text x="16" y="112" fill="#FFD24A" fontSize="12" fontFamily="Segoe UI, sans-serif">No administrator? Press No, then choose Just for me</text>
        </Shot></div></li>
      <li><b>“This app has been blocked by your system administrator”</b> (a company policy): the setup cannot run on this computer as you. Ask the person who looks after the server to install it <b>For all users</b>, or to allow FinCom Bridge.</li>
    </ol>
    <h3 style={{ margin: "14px 0 6px" }}>The setup failed?</h3>
    <p className="note" style={{ margin: "0 0 6px" }}>The setup keeps a log of every step at <code>%LOCALAPPDATA%\FinCom Bridge\install.log</code> (paste that into the Explorer address bar). Its last page has <b>Send install log to FinCom</b>; if this computer is not connected to FinCom yet, drop the file here instead and FinCom support sees exactly what went wrong.</p>
    {TCloud.on() ? <label className="btn small" data-install-log="" style={{ cursor: "pointer" }}>Send an install log…
      <input type="file" accept=".log,.txt,text/plain" style={{ display: "none" }} onChange={(ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ""; TCloud.sendInstallLog(f); }} /></label>
      : null}
    {ls && (ls.busy ? <p className="note">Sending…</p> : ls.err ? <p className="bk-warn"><Msg text={ls.err} /></p> : <p className="note ok" data-install-log-sent="">{"Sent " + ls.name + " to FinCom support (reference " + ls.ref + ")."}</p>)}
  </div>;
}

function DownHelp({ c }) {
  const url = c.url.replace(/\/+$/, "");
  return <div className="bdiag"><b>FinCom cannot reach FinCom Bridge on this computer. Check, in this order:</b><ol style={{ margin: "8px 0 0 18px", padding: 0, lineHeight: 1.55 }}>
    <li>Is the FinCom icon near the clock (or under the <b>^</b> arrow)? If not, open <b>FinCom Bridge</b> from the Start menu.</li>
    <li>Right-click the icon → <b>Test connection</b>: it says what is wrong and what to do. <b>Show log</b> has the details for support.</li>
    <li>In this same browser, open <a href={url + "/ping"} target="_blank" rel="noopener">{url + "/ping"}</a>. If it shows <code>"ok":true</code>, press <b>Retry</b> below (and choose <b>Allow</b> if the browser asks about apps on this device).</li>
    <li>If that page cannot be reached, FinCom and the bridge are on different computers: open FinCom inside the server session where TallyPrime runs.</li>
  </ol><div className="row" style={{ marginTop: 8 }}><Act act="bridgeTest" className="btn small primary">Retry</Act></div></div>;
}

// next-fix-local-allow (review of round 3, 1): a browser holding the bridge's key that may not reach it: the one cause, with
// Show me how (the same numbered steps as the Tally page), never the checklist to start the bridge or the 6-digit code
function LeaveLine() {
  const [open, setOpen] = useState(false);
  return <div className="bk-warn" data-bridge-leave="">{Bridge.say(null, "") + " "}
    <button type="button" className="linkbtn" data-bridge-allow-how="" aria-expanded={open ? "true" : "false"} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show me how"}</button>
    {open && <AllowSteps />}</div>;
}

function SetupSteps() {
  const st = Bridge.st, connected = Bridge.on() && Bridge.up();
  const Step = ({ n, done, title, children }) => <li className={done ? "done" : ""}><b>{(done ? "✔ " : "") + title}</b>{children && <div>{children}</div>}</li>;
  return <div className="setupcard" data-connect-steps=""><h3 style={{ margin: "0 0 6px" }}>Connect this browser to FinCom Bridge</h3><ol className="setup">
    {/* next-tally-connect-steps: the bridge, Tally and its connection are Connect Tally's steps at the top of this page */}
    <Step n={1} done={connected && st.tallyUp} title="Steps 1 to 4 of Connect Tally (at the top of this page)">FinCom Bridge and TallyPrime running in this Windows login, Tally’s connection on, a company open.</Step>
    <Step n={2} done={connected} title="Press Connect here">Press <Act act="bridgeConnect" className="btn small">Connect</Act> and type the 6-digit code: right-click the FinCom icon near the clock → <b>Connect FinCom on this computer…</b>. No other web page can connect.</Step>
  </ol></div>;
}

// the hidden way back to bridge 1.15.0 (#/tally/bridge-1.15, linked from nowhere; 02-Oct-2026, should FinCom Bridge fail
// on a computer): its setup file and the steps it needs, as before
function OldBridge() {
  return <div className="pane" data-old-bridge=""><h2>Bridge 1.15.0 (fallback)</h2>
    <p className="note">Only if FinCom Bridge does not work on a computer. Uninstall FinCom Bridge there first (Settings → Apps → FinCom Bridge), then:</p>
    <ol style={{ margin: "8px 0 0 18px", padding: 0, lineHeight: 1.6 }}>
      <li>Press <Act act="bridgeSetupFile">Download the bridge 1.15.0 setup</Act> and run <b>Setup-FinCom-Bridge.bat</b> on the computer with TallyPrime (double-click, press <b>I</b>).</li>
      {S.bridgeSha && <li style={{ listStyle: "none", fontSize: 12 }}>Fingerprint (SHA-256) of the file just saved: <code style={{ userSelect: "all", wordBreak: "break-all" }}>{S.bridgeSha}</code></li>}
      <li>Open FinCom on that computer, Tally page → Details → Connect, and type the 6-digit code shown in the bridge window.</li>
    </ol>
    <p className="note" style={{ marginTop: 10 }}><a href="#/tally">Back to the Tally page</a></p></div>;
}

// session 0 and other Windows logins, said once in plain words (the Tally redesign, 09-Oct-2026)
const SESSION0 = "Other Tally windows on this computer that belong to other Windows logins; the bridge ignores them.";
// the Tallys the bridge found: whose, the companies open, the client each is, and which one to use
function Sessions({ c, st }) {
  if (!st.sessions.length) return <p className="note">No TallyPrime found. Start TallyPrime in this Windows session.</p>;
  const skipped = st.sessions.some((se) => se.skipped);
  return <>{skipped && <p className="note" data-session0="" style={{ margin: "0 0 6px" }}><b>Another user — not used:</b>{" " + SESSION0}</p>}<table className="data" data-statement=""><thead><tr><th>Tally</th><th>Owner</th><th>Companies open</th><th>FinCom client</th><th></th></tr></thead><tbody>
    {st.sessions.filter((se) => se.ok || se.skipped || num(c.port) === se.port || st.mode !== "fallback").map((se) => {
      const pinned = num(c.port) === se.port;
      return <tr key={se.port}><td>{"Port " + se.port}</td>
        <td>{se.skipped ? <span className="tag no">Another user — not used</span> : se.mine === true ? <span className="tag ok">Your session</span> : <span className="tag warn">Not checked</span>}</td>
        <td>{se.skipped ? <span className="note">hidden</span> : !se.ok ? <span className="note">{se.error ? "not answering" : "—"}</span> : se.companies.length ? se.companies.map((o, i) => <span key={i}>{i > 0 && <br />}<b>{o.name}</b></span>) : <span className="note">no company open</span>}</td>
        {/* round 39: no linking here (it only set a Tally name): a client is linked on its Link to Tally card */}
        <td>{se.skipped || !se.ok ? null : se.companies.map((o, i) => { const cl = Bridge.clientFor(o.name);
          return <span key={i}>{i > 0 && <br />}{cl ? cl.name : <span className="note">not linked</span>}</span>; })}</td>
        <td>{se.skipped ? null : pinned ? <><span className="tag ok">In use</span> <button className="linkbtn" onClick={() => bridgePin(0)}>Automatic</button></> : se.ok ? <button className="btn small" onClick={() => bridgePin(se.port)}>Use this Tally</button> : null}</td></tr>;
    })}</tbody></table></>;
}

// review of 01-Oct-2026: the last lines of the bridge's own log (tds-bridge.log), to read here or copy for support,
// without looking for the file on the Tally computer (its /logtail)
function BridgeLog() {
  const [lg, setLg] = useState(null);
  const load = () => { setLg({ busy: true }); Bridge.call("/logtail?n=200", null, 20000).then((j) => setLg({ file: j.file || "", lines: j.lines || [] }),
    (e) => setLg({ error: /unknown|not found|404/i.test(String((e && e.message) || "")) ? "This bridge cannot show its log here: install FinCom Bridge from the Tally page (or right-click its icon → Show log)." : ((e && e.message) || String(e)) })); };
  // (a member of staff: the lines without another person's login or another computer's name: next-fix-no-names)
  const text = lg && lg.lines ? lg.lines.map(supportLog).join("\n") : "";
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Log copied."), () => toast("Could not copy; select the text and copy it.", {sticky: false}));
  return <div className="bridge-log" style={{ marginTop: 10 }}>
    <div className="row" style={{ gap: 8, alignItems: "center" }}><button className="linkbtn" data-act="bridgeLog" onClick={load} disabled={!!(lg && lg.busy)}>{lg && lg.lines ? "Show bridge log again" : "Show bridge log"}</button>
      {lg && lg.lines && <><button className="btn small" onClick={copy}>Copy</button><button className="linkbtn" onClick={() => setLg(null)}>Hide</button></>}</div>
    {lg && lg.busy && <p className="note">Reading the log…</p>}
    {lg && lg.error && <p className="bk-warn"><Msg text={lg.error} /></p>}
    {lg && lg.lines && <><p className="note" style={{ margin: "6px 0 4px" }}>{"The last " + lg.lines.length + " lines of " + (lg.file || "tds-bridge.log") + ", newest at the bottom."}</p>
      <pre className="bridge-log-text" style={{ maxHeight: 320, overflow: "auto", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word", background: "var(--bg-soft, rgba(127,127,127,.08))", padding: 8, borderRadius: 6, margin: 0 }}>{text || "(the log is empty)"}</pre></>}
  </div>;
}

// inDetails: drawn inside the page's Details (for support); elsewhere the Tallys found, with their ports and Windows
// sessions, the checks and the log fold under their own "Details (for support)" (round 39: no port in the main steps)
export function BridgeSettings({ inDetails = false }) {
  const c = Bridge.cfg(), st = Bridge.st;
  if (Bridge.blocked()) return <div className="pane"><h2>FinCom Bridge on this computer</h2><p className="note" style={{ margin: 0 }}>Pages opened on claude.ai cannot reach programs on your computer. To connect to Tally, use the downloaded app (<b>Download standalone app</b>) on the computer where TallyPrime runs.</p></div>;
  // (review of round 4, 3 and 7: a bridge found here before, kept, or none known, the browser refused: the same one decision,
  // Bridge.leaveOff; the leave with Show me how in place of Connect and the 6-digit code, which cannot work yet)
  const leave = st.state !== "ok" && (Bridge.leaveOff() || (!!c.key && (st.code === "bridge_blocked" || st.error === Bridge.BLOCKED)));
  const MODE = { auto: "The bridge finds the TallyPrime running in your Windows session" + (st.user ? " (" + st.user + ")" : "") + " and ignores other users’ Tally.", config: "The bridge uses the Tally ports listed in its settings file.", fallback: "Windows did not tell the bridge which Tally is yours: choose it below." };
  return <>
    <div className="pane" data-connect-section=""><h3 style={{ marginTop: 0 }}>FinCom Bridge on this computer</h3><p className="note" style={{ margin: "0 0 12px" }}>This browser and FinCom Bridge on the same computer: the company open in Tally is followed, ledgers load straight from Tally, and entries are posted without files. Other computers post through FinCom’s cloud.</p>
      <div className="grid"><label className="f"><span>Bridge address</span><CommitBox data-bridge="url" aria-label="Bridge address" value={c.url} onCommit={(v) => bridgeSet("url", v)} /></label>
        {/* audit 22-Nov-2026 (tally-pages 9): the key is a secret: shown masked, never typed over (Connect and Disconnect change it) */}
        <label className="f"><span>Bridge key (filled in by Connect)</span><input type="text" readOnly data-bridge="key" data-fk="bridgekey" aria-label="Bridge key" value={c.key ? "•••• " + String(c.key).slice(-4) : ""} autoComplete="off" placeholder="press Connect below" /></label></div>
      <label className="chk" style={{ marginTop: 8 }}><input type="checkbox" checked={!!c.follow} onChange={(ev) => bridgeSet("follow", ev.target.checked)} /> Follow the company open in Tally (switch FinCom to it automatically)</label>
      {!(leave && !c.key) && <div className="row" style={{ marginTop: 10 }}><Act act={c.key ? "bridgeTest" : "bridgeConnect"} className="btn small primary">{c.key ? "Check connection" : "Connect"}</Act>{c.key && <Act act="bridgeOff">Disconnect</Act>}</div>}
      <div style={{ margin: "12px 0 0" }}><TallyStates co={S.coId ? CO() : null} /></div>
      {!(Bridge.on() && Bridge.up()) && (!leave ? <SetupSteps /> : !c.key && <LeaveLine />)}
      {c.key && <div style={{ marginTop: 12 }}>{st.state === "ok" ? <>
        <p className="note" style={{ margin: "0 0 6px" }}>{"FinCom Bridge " + (st.version || "") + " connected" + (st.allowImport === false ? " (posting switched off in the bridge)" : "") + ". Checked " + fmtTime(st.at) + "."}</p>
        <p className="note" style={{ margin: "0 0 6px" }}>{MODE[st.mode] || ""}</p>
        {(st.clash || []).length > 0 && <p className="bk-warn">{st.clash.join(", ") + " is open in more than one Tally. Choose yours under Details (for support) with "}<b>Use this Tally</b>; until then nothing is read or posted for it.</p>}
        {st.tallyUp || (Bridge.diag && (Bridge.diag.findings || []).length) ? null : <p className="bk-warn">{"TallyPrime is not answering. In TallyPrime: " + TALLY_CONN + " → Acts as Both, then restart Tally."}</p>}
        {!inDetails && <MoreToggle k="bridgeSupport" data-bridge-support="" label="Details (for support)" less="Hide details" />}
        {(inDetails || moreOpen("bridgeSupport")) && <div data-bridge-support-more="">
          <Sessions c={c} st={st} />
          {num(c.port) && !st.sessions.some((se) => se.port === num(c.port)) ? <p className="bk-warn">{"The chosen Tally (port " + num(c.port) + ") is not running. "}<button className="linkbtn" onClick={() => bridgePin(0)}>Go back to automatic</button></p> : null}
          {!st.tallyUp && <p className="note">Each Windows user’s TallyPrime needs its own port (9000, 9001, …).</p>}
          <Diagnosis />
          <BridgeLog />
        </div>}
      </> : leave ? <LeaveLine /> : <><p className="bk-warn">{st.error || "Not checked yet."}</p>{st.state === "down" && <DownHelp c={c} />}</>}</div>}
    </div>
    <TallyHistory />
  </>;
}

const when = (s) => s ? fmtDateTime(s) : "never";

// the books in FinCom's cloud: the computers that send, and which client each Tally company is
export function CloudBooks() {
  const p = TCloud.pane;
  if (!TCloud.on()) return null;
  // read again when opened after a minute, so a link made elsewhere (another computer, the auto-link) shows
  if (!p.err) TCloud.paneTick();
  const cos = Object.values(S.companies || {}).filter((c) => !c.deleted).sort((a, c) => a.name.localeCompare(c.name));
  const dv = (p.devices || []).filter((d) => !d.revoked), cl = p.companies || [];
  // the owner's standing rule (next-fix-basics-1): no computer's name or Windows login here (only Help & support shows
  // them): "This computer" (found on this machine), "Your Tally computer", "Computer 2" (lib/pcLabels.js: one numbering
  // for every table, by when the computer key was made)
  const pc = pcCtx(), pcWord = (d) => pcLabel(d.id, pc).word;
  return <>
    <div className="pane"><h2>Books in FinCom’s cloud <TallyPill /></h2><p className="note" style={{ margin: "0 0 12px" }}>The bridge on each connected computer sends the books of the Tally companies it keeps in step. Then Look up, Reports and the books open on any computer or phone, even with Tally closed, and a trial balance or ledger for any date comes back in a moment. Kept in India, for your firm only.</p>
      {p.err && <p className="note bad"><Msg text={p.err} /></p>}{p.busy && <p className="note">{p.busy}</p>}
      <p className="note">The computer with Tally and the bridge sends by itself once someone signs in to FinCom there. Nothing to press.</p>
      {TCloud.autoErr && <p className="note bad">{"Last try: " + TCloud.autoErr}</p>}<div className="row"><PaneCheck k="pane:cloud" label="Refresh" /></div></div>
    <div className="pane"><h3 style={{ marginTop: 0 }}>Computers that send</h3><ListTable name="cloudDevices" className="data" rows={dv} loading={p.devices == null && !p.err ? "the computers" : false} rowKey={(d) => d.id} rowProps={(d) => ({ "data-cloud-pc": d.id })} unit={["computer", "computers"]}
        empty="None yet. Open FinCom on the computer with Tally, signed in to the firm, and it connects by itself within a minute."
        cols={[
          { k: "at", role: "date", label: "Last heard from", v: (d) => d.last_seen || "", cell: (d) => when(d.last_seen) },
          { k: "pc", role: "party", label: "Computer", v: pcWord, cell: (d) => { const l = keyLogin(d); return <><PcLabel id={d.id}>{pcWord(d)}</PcLabel>{l ? <span data-cloud-pc-login="">{" · " + l}</span> : null}</>; } },
          { k: "ver", label: "Bridge", v: (d) => d.version || "", cell: (d) => d.version || "—" },
          { k: "ac", role: "act", cls: "n", cell: (d) => <button className="btn small" data-pc-remove={d.id} onClick={() => removePc(d, pc)}>Remove</button> },
        ]} /></div>
    <div className="pane"><p className="note" data-cloud-companies-go="" style={{ margin: 0 }}>Which client each Tally company is, and adding or linking one: the Tally page’s Companies in Tally (the one place). <button className="linkbtn" data-open-connect="4" onClick={() => openConnectTally(4, "")}>Open Companies in Tally</button></p></div>
  </>;
}

// next-tally-progress (the owner: "a single page doing all the things"): "Download FinCom Bridge" always at the top right,
// with the latest version (setupOf: the same link and fingerprint as everywhere). next-tally-simple2: the dark "Download
// FinCom Bridge <version>", right-aligned, in every state (signed out too); the page's title is the top bar's "Tally"
// bridgeup (30-Dec-2026, the owner's approved design): always shown, with "✓ You have the latest" when this login's bridge
// is current, and the amber line under it when it is old (parts/BridgeUp.jsx; an old bridge never stops posting)
export function DownloadHead({ set, m }) {
  return <><div className="tpg-dl-head" data-tpg-dl-head="">
    <span className="tpg-dl-note">For Windows · installs just for you, no administrator needed</span>
    <span className="tpg-dl-right"><HaveLatest set={set} />
      {set ? <a className="btn tpg-dl-btn" data-tpg-download="" data-tpg-latest={set.version} title="For Windows, no admin needed" href={set.href} download={set.file}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>{"Download FinCom Bridge " + set.version}</a> : <DownloadBtn m={m} primary />}</span>
  </div><OwnOld set={set} /></>;
}
// the Tally page in the sidebar (02-Oct-2026; the calm page of 15-Oct-2026): the three steps only until a bridge is
// installed and talking, the computers heard this week, Needs you (or All good), the clients' table, then the one fold,
// "Advanced (for support)". Sync activity and Everything sent open from that fold (and from the bell and the client
// pages, as before), with the way back. #/tally/bridge-1.15: the hidden fallback.
// connectStep: the mount point for the new connect flow, drawn in the guide's step 1 (ConnectGuide)
const TALLY_TABS = [["computers", "Tally"], ["activity", "Sync activity"], ["sent", "Everything sent"]];
const goTab = (id) => { S.tallyTab = id; if (id === "activity") Rec.act.at = 0; render(); window.scrollTo(0, 0); };
// sourcesSlot: the mount point for 2.4.1's two-data-locations card (SourceCards on next-241), drawn inside Needs you
// afterSimple: the new look's "This computer" (its ports) and computers, drawn under the steps and the companies
// noTable: Clients' books (new look) lists the clients above; its For support keeps the steps, not a second clients' table
export default function TallyHome({ connectStep = null, sourcesSlot = null, afterSimple = null, advanced = null, inFold = false, noTable = false }) {
  const m = useSetup();
  // the page is named in the top bar (one heading, spec I)
  if (S.tallyOld) return <OldBridge />;
  paneFresh();
  const rows = TCloud.on() ? TCloud.bridgesHeard() : [], latest = m && m.setup ? m.setup.version : "";
  const tab = TALLY_TABS.some(([id]) => id === S.tallyTab) ? S.tallyTab : "computers";
  if (tab !== "computers" && TCloud.on()) return <>
    <nav className="sbar" aria-label="Tally">{TALLY_TABS.map(([id, label]) =>
      <button key={id} data-tally-tab={id} aria-selected={tab === id} onClick={() => goTab(id)}>{id === "computers" ? "← Tally" : label}</button>)}</nav>
    {tab === "activity" ? <SyncActivity /> : <PostLog />}</>;
  // signed out: Connect Tally needs the firm account (the link is kept in FinCom’s cloud), so it is not shown and nothing
  // asks to sign in (stay signed in, the owner, 13-Nov-2026); this browser's own bridge connect is under Advanced
  if (!TCloud.on()) return <>{!inFold && <DownloadHead set={setupOf(m)} m={m} />}{afterSimple}
    <ForSupport flat={inFold}>{advanced}<InstallAgain m={m} rows={rows} /><PageMore rows={rows} latest={latest} m={m} cards={[]} connectStep={connectStep} /></ForSupport></>;
  // next-tally-own-status: a member of staff finds only their own bridge's card under Advanced (heard in the last 7
  // days), never another's. The owner still has each bridge's card there: its settings are the owner's alone (resume
  // reading, posting settings, the main bridge, the member's link) and have no other place yet
  const all = cardsOf(isOwner() ? rows : ownRows(rows)), week = all.filter(heardThisWeek), ctl = TCloud.pane.ctl || {};
  const older = isOwner() ? all.filter((r) => !heardThisWeek(r)) : [];
  const gx = guideState(rows, latest), allStopped = TCloud.stoppedAll && TCloud.stoppedAll();
  // next-tally-simple (02-Nov-2026, the owner's approved design): the simple page (the header, Connect a company to Tally,
  // the strip, the one table, the computers in one line; parts/TallySimple.jsx), Needs you only when something stands (reading
  // stopped on all computers, a computer key refused), then For support (closed) with everything of the page before it
  const set = setupOf(m);
  const dl = set ? <a className="btn" data-tsm-download="" href={set.href} download={set.file}>Download FinCom Bridge</a> : <DownloadBtn m={m} />;
  // next-tally-progress (the owner's single page): the bridge's Download, top right in every state
  const head = <DownloadHead set={set} m={m} />;
  // (ux wave 2: in the new look the one "Connect Tally in 3 steps" card above has the look and the code box: not twice)
  const sub = subUser(), panel = inFold || sub ? null : <ConnectThisComputer download={<span className="note">Press Download FinCom Bridge, in the step marked “Do this now”.</span>} linked={gx.done.install && Bridge.on()} />;
  return <>
    {!inFold && subAdmin() && <Suspense fallback={null}><HeldPosts /></Suspense>}
    {sub ? <p className="note" data-su-admin-only="tally">Tally computers and FinCom Bridge are set up by an Admin.</p> : inFold ? null : head}
    {(S.autoLink || !companyRows().some((r) => r.client)) && <AutoLink />}
    <GuideRefresh />
    {!Bridge.blocked() && <ThisWatch rows={rows} />}
    <SimpleTally noTable={noTable} office={inFold ? null : <Office latest={latest} />} latest={latest} installed={gx.done.install} ready={TCloud.pane.devices != null || !!TCloud.pane.err} download={sub ? null : dl} sha={set ? set.sha : ""} checkAgain={checkAgain} connectPanel={panel} />
    {afterSimple}
    {ctl.err && <p className="bk-alert bad" data-control-err="" style={{ margin: "6px 0 0" }}><Msg text={ctl.err} /></p>}
    {ctl.ok && <p className="note" data-control-ok="" style={{ margin: "6px 0 0" }}>{ctl.ok}</p>}
    <NeedsYou sources={sourcesSlot} />
    {!sub && <ForSupport flat={inFold}>
      {advanced}
      <SupportTools checkAgain={checkAgain} />
      <InstallAgain m={m} rows={rows} />
      {!Bridge.blocked() && <ThisComputer rows={rows} latest={latest} m={m} allStopped={allStopped} codeBelow={false} />}
      <OpenCompanies rows={rows} />
      <PageMore rows={rows} latest={latest} m={m} cards={week} older={older} connectStep={connectStep} />
      <FastMeasure />
    </ForSupport>}
  </>;
}
