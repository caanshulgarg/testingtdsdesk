// The Tally page, final (the owner's approved design of 22-Dec-2026, onb6 H1-H6 with onb4 F1/F3/F7): one summary strip
// (the computer, FinCom Bridge, Tally, and how much is read: clients · masters · entries), Download FinCom Bridge /
// Reconnect all / + Connect a client manually, and ONE clients table: Client · Tally company · Connection · Read · Action.
// A row opens in place: the masters by type, each financial year's entries, the totals check (only where FinCom already
// has both sides), and the connection with Disconnect. On a phone (More › Tally) the same as cards, a card opening the
// client. Only the Tally page: nothing of this on Home or a client's pages, and no messages elsewhere.
// Everything comes from tally_connect_status (lib/connectStatus.js, the one place W1's names live), read again every 15 s
// while something is being read (60 s otherwise); the speed line ("about 1,200 entries/min · about 20 min left") is worked
// out from those reads. Disconnect pauses the link (nothing in Tally changes, waiting postings stay); Reconnect resumes it.
// A company in Tally that is not a FinCom client shows only in the manual-connect picker.
import { useEffect, useState } from "react";
import "./tallyConnect.css";
import { ST, readStatus, entriesOf, mastersCount, fully, readingNow, stoppedOf, leftOf, rateOf, rateWords, MASTER_TYPES, mintInstall, pauseBook, resumeBook, resumeAll, tokenFile, SUPPORT_WA } from "../lib/connectStatus.js";
import { companyRows, linkTo, twinOf, alikeOf, askFirst } from "./TallyCompanies.jsx";
import { setupOf, useSetup } from "../screens/Tally.jsx";

const nf = (n) => Math.round(Number(n) || 0).toLocaleString("en-IN");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const hm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
function when(at) {
  const t = Date.parse(at || ""); if (!t) return "";
  const d = new Date(t), now = new Date();
  return d.toDateString() === now.toDateString() ? "today " + hm(d) : d.getDate() + "-" + MON[d.getMonth()] + " " + hm(d);
}
function ago(at) {
  const t = Date.parse(at || ""); if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : when(at);
}
const may = () => !!(S.account && S.account.me && ["owner", "staff"].includes(S.account.me.role));
// a row is a linked company (a client may have two: two years); a client never matched has none
const rk = (r) => r.book || "c:" + r.client;
const nameOf = (r) => r.name || ((S.companies || {})[r.client] || {}).name || "Client";
const TICK = <svg className="tcx-tick" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const DOT = (tone) => <i className={"tcx-dot " + tone} aria-hidden="true" />;
const waHelp = (text) => "https://wa.me/" + SUPPORT_WA + "?text=" + encodeURIComponent(text);

function useNarrow() {
  const q = typeof window === "object" && window.matchMedia ? window.matchMedia("(max-width: 700px)") : null;
  const [n, setN] = useState(!!(q && q.matches));
  useEffect(() => { if (!q) return; const f = () => setN(q.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  return n;
}
// the read again: 15 s while a year is being read, 60 s otherwise; never while the tab is hidden
export function useConnectStatus() {
  const [, setTick] = useState(0), [late, setLate] = useState(false);
  const on = typeof TCloud === "object" && !!TCloud.on && TCloud.on();
  useEffect(() => {
    if (!on || ST.off) return undefined;   // (signed out, or known missing for this session: never asked)
    let live = true, timer = 0;
    const again = () => { if (!live || ST.off) return; const busy = (ST.rows || []).some(readingNow); timer = setTimeout(go, busy ? 15000 : 60000); };
    const go = () => { if (typeof document === "object" && document.hidden) return again(); readStatus().then(() => live && setTick((x) => x + 1)).finally(again); };
    go();
    // (a cloud that does not answer in 4 s: the page as before, until it does)
    const slow = setTimeout(() => live && setLate(true), 4000);
    return () => { live = false; clearTimeout(timer); clearTimeout(slow); };
  }, [on]);
  return { ready: on && !!ST.rows && !ST.off, waiting: on && !ST.rows && !ST.off && !ST.err && !late };
}

// ---- Download FinCom Bridge (F1): the file carries a one-time install token, so the bridge links itself to the firm
function saveAs(href, name) { const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
const DL = { link: "", until: 0, err: "" };
function Countdown({ until }) {
  const [, setT] = useState(0);
  useEffect(() => { const i = setInterval(() => setT((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.round((until - Date.now()) / 1000));
  return <span data-tcx-left={s}>{s ? "works once, for " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " more" : "expired: get a new link"}</span>;
}
function LinkBox() {
  const [busy, setBusy] = useState(false), [, setT] = useState(0), [copied, setCopied] = useState(false);
  const live = DL.link && DL.until > Date.now();
  // (expired: the box empties; whether the link was used is not known here, FinCom's cloud refuses it a second time)
  useEffect(() => { if (!live) return undefined; const i = setTimeout(() => { DL.link = ""; setT((x) => x + 1); }, DL.until - Date.now() + 50); return () => clearTimeout(i); }, [live, DL.until]);
  const get = async () => {
    if (live) return DL.link;
    setBusy(true); DL.err = "";
    try { const j = await mintInstall(); DL.link = location.origin + location.pathname + "#/get-bridge?t=" + j.token; DL.until = Date.parse(j.expires_at) || Date.now() + 600000; }
    catch (e) { DL.link = ""; DL.err = "Could not make a link: " + String((e && e.message) || e); }
    setBusy(false); setT((x) => x + 1);
    return DL.link;
  };
  const copy = async () => { const l = await get(); if (!l) return; try { await navigator.clipboard.writeText(l); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { /* the link is shown to copy by hand */ } };
  const wa = async () => { const w = window.open("", "_blank"); const l = await get(); if (!l) { if (w) w.close(); return; }
    const u = "https://wa.me/?text=" + encodeURIComponent("FinCom Bridge for the Tally computer (works once, for 10 minutes): " + l); if (w) w.location = u; else location.href = u; };
  return <section className="tcx-link" data-tcx-linkbox="">
    <b>Tally on another computer? Get the download link</b>
    <div className="tcx-link-row">
      <input readOnly className="tcx-link-in" value={live ? DL.link : ""} placeholder="The link appears here" aria-label="Download link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn" disabled={busy || !may()} onClick={copy} data-tcx-copy="">{copied ? "Copied" : "Copy link"}</button>
      <button type="button" className="btn tcx-wa" disabled={busy || !may()} onClick={wa} data-tcx-wa="">Send on WhatsApp</button>
    </div>
    <p className="tcx-note">{live ? <>The link downloads the same file and <Countdown until={DL.until} />.</> : "The link downloads the same file and works once, for 10 minutes."}</p>
    {DL.err && <p className="tcx-err" role="alert">{DL.err}</p>}
  </section>;
}
export async function downloadBridge(set) {
  if (!set) return;
  try { const j = await mintInstall(); saveAs(set.href, tokenFile(set.file, j.token)); return true; }
  catch (e) { saveAs(set.href, set.file); return false; }   // (a cloud without mint_install: the plain file, paired by its code)
}
function DownloadCard({ set, first }) {
  return <section className="tcx-card tcx-dl" data-tcx-download="">
    {first && <><h2 className="tcx-h2">Connect Tally to FinCom</h2><p className="tcx-sub">One download. Your clients' Tally companies connect by themselves.</p>
      <button type="button" className="btn primary tcx-big" disabled={!set || !may()} onClick={() => downloadBridge(set)} data-tcx-dl-first="">{DLICON} Download FinCom Bridge</button></>}
    <p className="tcx-lead">Open it on the computer that has Tally. It connects your clients by itself.</p>
    <p className="tcx-note">{"Already linked to " + (((S.account || {}).firm || {}).name || "your firm") + ". Nothing to type. Windows 10 or 11."}</p>
    <LinkBox />
  </section>;
}
const DLICON = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 3v9m0 0l-3.5-3.5M10 12l3.5-3.5M4 14v2h12v-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

// ---- the Tally setting picture (F3): only when the bridge said Tally's connectivity is the problem
function SettingNeeded() {
  return <section className="tcx-card tcx-setting" data-tcx-setting="" role="alert">
    <b className="tcx-warn-h">One Tally setting needed</b>
    <p>In TallyPrime, go to: <kbd>F1 Help</kbd> → <kbd>Settings</kbd> → <kbd>Connectivity</kbd></p>
    <div className="tcx-tp"><div className="tcx-tp-h">Connectivity</div><div className="tcx-tp-r"><b>TallyPrime acts as</b><b>Both</b></div><div className="tcx-tp-r"><b>Port</b><b>9000</b></div></div>
    <p className="tcx-note">Turns green by itself. FinCom never changes your Tally settings.</p>
  </section>;
}

// ---- one row's words
const matched = (r) => !!r.company;
function connOf(r) {
  if (!matched(r)) return { tone: "warn", word: "Not connected", sub: "couldn't match" };
  if (r.paused) return { tone: "off", word: "Disconnected", sub: r.pausedAt ? "since " + when(r.pausedAt) : "" };
  if (r.online === false) return { tone: "off", word: "Connected", sub: "computer offline" + (r.lastSeen ? " since " + when(r.lastSeen) : "") };
  return { tone: "ok", word: "Connected", sub: "" };
}
function readHead(r) {
  if (fully(r)) return <>{<span className="tcx-ok">Fully read {TICK}</span>}{" · " + r.years.length + (r.years.length === 1 ? " year" : " years")}</>;
  const cur = r.years[0], older = r.years.slice(1), od = older.filter((y) => y.state === "done").length;
  return <>{r.masters.length > 0 && <>Masters {TICK}</>}
    {cur && <>{(r.masters.length ? " · " : "") + cur.fy + " "}{cur.state === "done" ? TICK : <b>{cur.pct != null ? cur.pct + "%" : nf(cur.count)}</b>}</>}
    {older.length > 0 && <>{" · older "}<b>{od + " of " + older.length}</b></>}</>;
}
function pctAll(r) {
  if (!r.years.length) return r.masters.length ? 5 : 0;
  return Math.round(r.years.reduce((a, y) => a + (y.state === "done" ? 100 : y.pct || 0), 0) / r.years.length);
}
function readFoot(r) {
  const n = nf(entriesOf(r)) + " entries";
  if (r.paused) return <><span>reading paused</span>{" · " + n}</>;
  if (fully(r)) return <>{n + " · kept up to date"}</>;
  if (readingNow(r)) return <><span className="tcx-now">reading now</span>{" · " + n}</>;
  if (stoppedOf(r)) return <><span className="tcx-bad">stopped</span>{" · " + n}</>;
  return <>{"waiting · " + n}</>;
}
function Speed({ r }) {
  if (!readingNow(r)) return null;
  const w = rateWords(rateOf(r.book || r.client, leftOf(r)));
  return w ? <div className="tcx-speed" data-tcx-speed="">{w}</div> : null;
}
function Bar({ pct, tone = "", dashed }) {
  return <div className={"tcx-bar " + tone + (dashed ? " dashed" : "")} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct || 0}><i style={{ width: (dashed ? 0 : pct || 0) + "%" }} /></div>;
}
function ReadCell({ r }) {
  if (!matched(r)) return <span className="tcx-muted" data-tcx-read="none">—</span>;
  const all = fully(r);
  return <div className="tcx-read" data-tcx-read={all ? "full" : r.paused ? "paused" : readingNow(r) ? "reading" : "waiting"}>
    <div>{readHead(r)}</div>
    <Bar pct={all ? 100 : pctAll(r)} tone={all ? "ok" : r.paused ? "off" : ""} />
    <div className="tcx-foot">{readFoot(r)}</div>
    <Speed r={r} />
  </div>;
}

// ---- the actions
async function act(fn, then) { try { await fn(); } catch (e) { alertErr(e); } await readStatus(); then(); }
const alertErr = (e) => { const m = String((e && e.message) || e); try { askConfirm({ title: "That did not go through", body: "<p>" + esc(m) + "</p>", ok: "OK" }); } catch (x) { /* */ } };
async function disconnect(r, then) {
  const n = nameOf(r), pc = r.computer || "the Tally computer", cur = r.years.find((y) => y.state !== "done");
  const ok = await askConfirm({ title: "Disconnect " + n + " from " + pc + "?", ok: "Disconnect", danger: true,
    body: "<p>FinCom stops reading and posting for this client from this computer.</p><p>Nothing in Tally is changed or deleted.</p><p>Entries waiting to post stay safe and post after you reconnect.</p>" +
      "<p class='note'>What is already read stays (" + nf(mastersCount(r)) + " masters · " + nf(entriesOf(r)) + " entries)." + (cur ? " Reading carries on from " + (cur.pct || 0) + "% of " + esc(cur.fy) + " when you reconnect." : "") + "</p>" });
  if (ok) await act(() => pauseBook(r.book), then);
}
function ActionCell({ r, then, manual }) {
  if (!may()) return null;
  if (!matched(r)) return <button type="button" className="btn primary small" data-tcx-manual={r.client} onClick={() => manual(r.client)}>Connect manually</button>;
  if (r.paused) return <button type="button" className="btn small tcx-re" data-tcx-resume={r.client} onClick={() => act(() => resumeBook(r.book), then)}>Reconnect</button>;
  return <button type="button" className="btn small" data-tcx-pause={r.client} onClick={() => disconnect(r, then)}>Disconnect</button>;
}
function ConnCell({ r }) {
  const c = connOf(r);
  return <div className="tcx-conn"><span className={"tcx-pill " + c.tone} data-tcx-conn={c.tone}>{DOT(c.tone)}{c.word}</span>
    {c.sub && <div className={"tcx-csub " + c.tone}>{c.sub}</div>}
    {r.fail && (!matched(r) || stoppedOf(r)) && <div className="tcx-why" data-tcx-why="">{r.fail} <a href={waHelp(nameOf(r) + ": " + r.fail)} target="_blank" rel="noopener noreferrer" className="tcx-wa-link" data-tcx-help="">Get help on WhatsApp</a></div>}
  </div>;
}

// ---- a client opened: masters, the years, the totals check, the connection
function Masters({ r }) {
  return <section className="tcx-box" data-tcx-masters="">
    <header><b>Masters</b><span className="tcx-muted">{nf(mastersCount(r)) + " read"} {TICK}</span></header>
    {r.masters.length ? <table className="tcx-mt"><tbody>{r.masters.map((m) => <tr key={m.type}>
      <td>{(MASTER_TYPES.find(([k]) => k === m.type) || [0, m.type])[1]}</td><td className="n"><b>{nf(m.count)}</b></td><td className="tcx-ok">{TICK}</td>
      <td className="tcx-muted">{m.read_at ? "read " + when(m.read_at) : ""}</td></tr>)}</tbody></table>
      : <p className="tcx-muted">Not read yet.</p>}
  </section>;
}
function Years({ r }) {
  return <section className="tcx-box" data-tcx-years="">
    <header><b>Books (entries)</b><span className="tcx-muted">{nf(entriesOf(r)) + " read"}</span></header>
    {r.years.map((y) => <div key={y.fy} className={"tcx-yr " + y.state} data-tcx-year={y.fy} data-tcx-ystate={y.state}>
      <b className="tcx-fy">{y.fy}</b>
      <Bar pct={y.state === "done" ? 100 : y.pct} tone={y.state === "done" ? "ok" : ""} dashed={y.state === "queued"} />
      <div className="tcx-ywords">{y.state === "done" ? <span className="tcx-ok">{nf(y.count) + " entries"} {TICK}</span>
        : y.state === "queued" ? <span className="tcx-muted">waiting</span>
        : y.state === "stopped" ? <><b>{nf(y.count)}</b>{" entries read · "}<span className="tcx-bad">{"stopped" + (r.fail ? ": " + r.fail : "")}</span></>
        : <>{y.tally != null ? <><b>{nf(y.count)}</b>{" of " + nf(y.tally) + " entries" + (y.pct != null ? " · " + y.pct + "%" : "")}</> : <><b>{nf(y.count)}</b>{" entries read"}</>}
          {r.paused || y.state === "paused" ? " · paused" : <>{" · "}<span className="tcx-now">reading now</span></>}</>}</div>
    </div>)}
    {!r.years.length && <p className="tcx-muted">Entries come after the masters.</p>}
    <Speed r={r} />
    <p className="tcx-note">Older years are read slowly in the background so Tally never slows down. Reading pauses while someone types in Tally.</p>
  </section>;
}
function Totals({ r }) {
  if (!r.totals) return null;   // only where FinCom already has both sides
  return <section className="tcx-box" data-tcx-totals="">
    <header><b>Totals check</b><span className="tcx-muted">{r.totalsFy}</span></header>
    <table className="tcx-tt"><thead><tr><th /><th className="n">FinCom</th><th className="n">Tally</th><th /></tr></thead><tbody>
      {r.totals.map((t, i) => { const same = Math.round(Number(t.fincom) * 100) === Math.round(Number(t.tally) * 100);
        return <tr key={i}><td>{t.name || t.label}</td><td className="n"><b>{"₹" + nf(t.fincom)}</b></td><td className="n">{"₹" + nf(t.tally)}</td><td>{same ? <span className="tcx-okc">{TICK}</span> : <span className="tcx-bad">differs</span>}</td></tr>; })}
    </tbody></table>
  </section>;
}
function Conn({ r, then }) {
  const how = <>{r.how === "person" ? "Connected by hand" : "Connected automatically"}{r.linkedAt ? ", " + when(r.linkedAt) : ""}</>;
  return <section className="tcx-box" data-tcx-connection="">
    <header><b>Connection</b><span className="tcx-muted">{r.computer}</span></header>
    <div className="tcx-cx"><div><span className="tcx-okc">{TICK}</span> {how}
      <div className="tcx-note">Disconnecting never changes Tally.</div></div>
      {may() && (r.paused ? <button type="button" className="btn tcx-re" onClick={() => act(() => resumeBook(r.book), then)}>Reconnect</button>
        : <button type="button" className="btn tcx-danger" data-tcx-pause2={r.client} onClick={() => disconnect(r, then)}>Disconnect</button>)}</div>
  </section>;
}
function Opened({ r, then, narrow }) {
  return <div className={"tcx-open" + (narrow ? " narrow" : "")} data-tcx-opened={r.client}>
    <div className="tcx-col"><Masters r={r} /><Totals r={r} /></div>
    <div className="tcx-col"><Years r={r} />{!narrow && <Conn r={r} then={then} />}</div>
  </div>;
}

// ---- + Connect a client manually (H4): the FinCom client, then its company open in Tally that no client has
function Manual({ cid, close, then }) {
  const clients = Object.values(S.companies || {}).filter((c) => c && c.id && !c.deleted).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const [pick, setPick] = useState(cid || (clients[0] || {}).id || ""), [co, setCo] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const free = companyRows().filter((x) => x.open && !x.client);
  // (the company that looks like the client chosen is offered first, still chosen by the person)
  useEffect(() => { const c = (S.companies || {})[pick], hit = c && free.find((x) => [twinOf(x)].concat(alikeOf(x)).some((y) => y && String(y.id) === String(c.id)));
    setCo(hit ? hit.company : ""); }, [pick]);
  const pc = ((ST.rows || []).find((x) => x.computer) || {}).computer || "the Tally computer";
  const go = async () => {
    const r = free.find((x) => x.company === co), c = (S.companies || {})[pick];
    if (!r || !c) return;
    setBusy(true); setErr("");
    let ok = false; try { ok = await linkTo(r, c); } catch (e) { setErr(String((e && e.message) || e)); }
    setBusy(false);
    if (ok) { close(); await readStatus(); then(); } else if (ok !== null) setErr((x) => x || "Could not connect. Try again.");
  };
  return <div className="tcx-overlay" onClick={(e) => e.target === e.currentTarget && close()}>
    <div className="tcx-dialog" role="dialog" aria-modal="true" aria-labelledby="tcx-mh" data-tcx-manual-dialog="">
      <h2 id="tcx-mh">Connect a client manually</h2>
      <label className="tcx-step">Step 1 · FinCom client
        <select value={pick} onChange={(e) => setPick(e.target.value)} data-tcx-client="">{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <div className="tcx-step">Step 2 · Its company in Tally <span className="tcx-muted">{"(open on " + pc + ", not yet connected)"}</span></div>
      <div className="tcx-cos" role="radiogroup">{free.length ? free.map((x) => <label key={x.company} className={"tcx-co" + (co === x.company ? " on" : "")} data-tcx-co={x.company}>
        <input type="radio" name="tcx-co" checked={co === x.company} onChange={() => setCo(x.company)} /> {x.company}</label>)
        : <p className="tcx-muted" data-tcx-none="">No company open in Tally that is not connected. Open the client's company in TallyPrime; it shows here.</p>}</div>
      {err && <p className="tcx-err" role="alert">{err}</p>}
      <div className="tcx-dfoot"><span className="tcx-muted">Only you choose here; FinCom won't guess.</span>
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button type="button" className="btn primary" disabled={!co || !pick || busy} onClick={go} data-tcx-connect="">{busy ? "Connecting…" : "Connect"}</button></div>
    </div>
  </div>;
}

// ---- clients that could not be connected by themselves: a company open in Tally, no client, that looks like one of the
// firm's clients (the existing autolink rule: twinOf / alikeOf / askFirst). A company that is no client: never here
function why(r, twin) {
  if (r.unlinked) return "Disconnected by hand before: FinCom does not connect it again by itself.";
  if (twin) return "Another company in Tally looks like this client.";
  return r.gstin ? "The name in Tally is different (" + r.company + ")." : "GSTIN in Tally is blank and the name is different.";
}
export function unmatchedRows(linked) {
  const have = new Set(linked.map((x) => x.client)), out = new Map();
  let cos = []; try { cos = companyRows().filter((x) => x.open && !x.client && !x.hidden); } catch (e) { cos = []; }
  cos.forEach((x) => {
    const twin = twinOf(x), c = twin && askFirst(x, null, twin.name) ? twin : twin ? null : alikeOf(x)[0] || null;
    if (!c || have.has(String(c.id)) || out.has(String(c.id))) return;
    out.set(String(c.id), { client: String(c.id), name: c.name, company: "", book: "", paused: false, masters: [], years: [], fail: why(x, twin), how: "", unmatched: true });
  });
  return [...out.values()];
}

// ---- the page
function Summary({ rows, narrow }) {
  const pcs = [...new Set(rows.map((r) => r.computer).filter(Boolean))];
  let online = rows.some((r) => r.online), tally = rows.some((r) => r.tallyOpen);
  try { const hb = typeof TCloud === "object" && TCloud.bridgesHeard ? TCloud.bridgesHeard() : []; if (!online) online = hb.some((b) => b.online); if (!rows.some((r) => r.tallyOpen != null)) tally = hb.some((b) => b.online && b.tally === "open"); } catch (e) { /* the rows said it */ }
  const last = rows.map((r) => r.lastChange).filter(Boolean).sort().pop();
  const clients = rows.filter(matched).length, masters = rows.reduce((a, r) => a + mastersCount(r), 0), entries = rows.reduce((a, r) => a + entriesOf(r), 0);
  const state = <><b>{pcs.length > 1 ? pcs.length + " computers" : pcs[0] || "Tally computer"}</b>{" · "}
    {online ? <span className="tcx-ok">Bridge running {TICK}</span> : <span className="tcx-bad">Bridge not running</span>}
    {" · "}{DOT(tally ? "ok" : "off")}{tally ? "Tally open" : "Tally closed"}</>;
  if (narrow) return <section className="tcx-card tcx-sum narrow" data-tcx-summary="">
    <div className="tcx-sum-st">{state}</div>
    <div className="tcx-nums"><div><b>{nf(clients)}</b><span>clients</span></div><div><b>{nf(masters)}</b><span>masters</span></div><div><b>{nf(entries)}</b><span>entries read</span></div></div>
    {last && <div className="tcx-muted">{"Last read " + ago(last)}</div>}
  </section>;
  return <section className="tcx-card tcx-sum" data-tcx-summary="">
    <div className="tcx-sum-st">{state}</div>
    <div className="tcx-sum-n"><b>{nf(clients)}</b>{" clients · "}<b>{nf(masters)}</b>{" masters · "}<b>{nf(entries)}</b>{" entries read"}{last && <span className="tcx-muted">{" · last read " + ago(last)}</span>}</div>
  </section>;
}
function Ring({ r }) {
  if (fully(r)) return <div className="tcx-ring full" aria-label="Fully read">{TICK}</div>;
  if (!matched(r)) return <div className="tcx-ring" aria-label="Nothing read"><span>—</span></div>;   // (never matched: nothing read)
  const p = pctAll(r);
  return <div className="tcx-ring" style={{ "--p": p }} aria-label={p + "% read"}><span>{p + "%"}</span></div>;
}
function PhoneCard({ r, open, then, manual }) {
  const c = connOf(r);
  return <section className="tcx-pcard" data-tcx-row={rk(r)}>
    <button type="button" className="tcx-pcard-main" disabled={!matched(r)} onClick={open}>
      <Ring r={r} />
      <span className="tcx-pcard-t"><b>{nameOf(r)}</b><span className="tcx-muted">{matched(r) ? readHead(r) : r.fail || "couldn't match"}</span>
        {matched(r) && <span className="tcx-muted">{nf(entriesOf(r)) + " entries"}</span>}<Speed r={r} /></span>
    </button>
    <div className="tcx-pcard-side"><span className={"tcx-pill " + c.tone}>{DOT(c.tone)}{c.word}</span><ActionCell r={r} then={then} manual={manual} /></div>
  </section>;
}
export default function TallyConnect() {
  const m = useSetup(), set = setupOf(m), narrow = useNarrow();
  const [, setT] = useState(0), then = () => setT((x) => x + 1);
  const [openId, setOpen] = useState(""), [manual, setManual] = useState(null), [dl, setDl] = useState(false);
  const rows = (ST.rows || []).concat(unmatchedRows(ST.rows || [])), paused = rows.filter((r) => r.paused);
  const dlPress = () => { setDl(true); downloadBridge(set); };
  const dialog = manual != null && <Manual cid={manual} close={() => setManual(null)} then={then} />;
  if (!rows.length) return <div className="tcx" data-tcx="first"><DownloadCard set={set} first />{dialog}</div>;
  const setting = rows.some((r) => r.needsSetting) && <SettingNeeded />;
  const opened = rows.find((r) => rk(r) === openId && matched(r));
  // the phone: a card opens the client on its own (More › Tally › client)
  if (narrow && opened) return <div className="tcx narrow" data-tcx="client">
    <button type="button" className="tcx-back" onClick={() => setOpen("")}>‹ Tally</button>
    <h2 className="tcx-h2">{nameOf(opened)}</h2>
    <div className="tcx-ph-conn"><span className={"tcx-pill " + connOf(opened).tone}>{DOT(connOf(opened).tone)}{connOf(opened).word}</span>
      <span className="tcx-muted">{(opened.how === "person" ? "connected by hand" : "connected automatically") + (opened.lastChange ? " · last read " + ago(opened.lastChange) : "")}</span></div>
    <Opened r={opened} then={then} narrow />
    {may() && (opened.paused ? <button type="button" className="btn tcx-wide tcx-re" onClick={() => act(() => resumeBook(opened.book), then)}>Reconnect</button>
      : <button type="button" className="btn tcx-wide tcx-danger" onClick={() => disconnect(opened, then)}>Disconnect</button>)}
  </div>;
  const buttons = <div className="tcx-acts">
    <button type="button" className="btn primary" disabled={!set || !may()} onClick={dlPress} data-tcx-dl="">{DLICON} Download FinCom Bridge</button>
    <button type="button" className="btn" disabled={!paused.length || !may()} onClick={() => act(resumeAll, then)} data-tcx-resume-all="">↻ Reconnect all</button>
    {!narrow && <button type="button" className="btn" disabled={!may()} onClick={() => setManual("")} data-tcx-manual-open="">+ Connect a client manually</button>}
  </div>;
  return <div className={"tcx" + (narrow ? " narrow" : "")} data-tcx="page">
    <Summary rows={rows} narrow={narrow} />
    {setting}
    {!narrow && buttons}
    {dl && <DownloadCard set={set} />}
    {narrow ? <>{rows.map((r) => <PhoneCard key={rk(r)} r={r} open={() => setOpen(rk(r))} then={then} manual={setManual} />)}
      {may() && paused.length > 0 && <button type="button" className="btn tcx-wide" onClick={() => act(resumeAll, then)} data-tcx-resume-all="">↻ Reconnect all</button>}</>
      : <section className="tcx-card tcx-tablewrap"><table className="tcx-table" data-tcx-table="">
        <thead><tr><th>Client</th><th>Tally company</th><th>Connection</th><th>Read</th><th className="n">Action</th></tr></thead>
        <tbody>{rows.map((r) => { const on = openId === rk(r) && matched(r);
          return [<tr key={rk(r)} className={on ? "on" : ""} data-tcx-row={rk(r)}>
            <td>{matched(r) ? <button type="button" className="tcx-name" aria-expanded={on} onClick={() => setOpen(on ? "" : rk(r))}>{on ? "▾ " : "▸ "}{nameOf(r)}</button> : <b className="tcx-name0">{nameOf(r)}</b>}</td>
            <td>{r.company || <span className="tcx-muted">—</span>}</td>
            <td><ConnCell r={r} /></td>
            <td><ReadCell r={r} /></td>
            <td className="n"><ActionCell r={r} then={then} manual={setManual} /></td></tr>,
          on && <tr key={rk(r) + ":o"} className="tcx-orow"><td colSpan={5}><Opened r={r} then={then} /></td></tr>]; })}</tbody>
      </table></section>}
    <p className="tcx-note tcx-foot-note">Only your FinCom clients connect, by themselves, when their company is open in Tally. Disconnecting never changes Tally.</p>
    {ST.err && <p className="tcx-err" role="alert">{"Could not read the latest: " + ST.err}</p>}
    {dialog}
  </div>;
}
