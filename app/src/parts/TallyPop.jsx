// The header's Tally icon's popover (next-tally-icon, 27-Oct-2026; the owner: "that tally icon should have some option to
// take action there only... currently it pops then side panel opens and nothing happens there also"). Anchored to the
// icon (parts/TallyIcon.jsx), never the side panel: the status word, one line, and right here the action that fits,
// done in place, its result said in the popover. Nothing goes elsewhere unless "Open Tally page" is picked.
//   Linked              Update from Tally (the wake), with the last entry
//   Waiting for Tally   "Open <company> in TallyPrime on <PC>", Check again (reads the status now)
//   Needs you           its cause's one button: Allow posting (tally_link_posting) / Use ① · Use ② (the same company in
//                       two places; owners) / Resume reading (owners) / the port's steps and Check again / Update from Tally
//   Not linked          Link to Tally company: the companies seen, the same GSTIN first (the link function, as the Tally
//                       page's Link) / Download FinCom Bridge when no computer of the firm has it
// Owners' actions are hidden from staff, with one line saying who can do them. Plain words (the owner: "I don't need
// NWS144... need only Tally"): the sentence is TallyIcon's (tallyIconState); never a computer's name, a port, a Windows
// user or the bridge here (they are on the Tally page), but for one labelled line "Tally company: <company> on <computer>"
// (next-fix-clientremove: the owner asked which company a client is linked to). Its own file, loaded on the first click (the app's first file is
// at its size budget).
import { useEffect, useRef, useState } from "react";
import "../../../src/js/98-link-record.js";
import "./LinkStatus.jsx";
import { tallyDevs, mayLink, tallyCoState } from "../lib/tallyState.js";
import { companyRows, linkTo, baseKey, askFirst, holdsWords, NowBar, cloudMasters, cloudWait, ledBook } from "./TallyCompanies.jsx";   // next-fix-masters-bar: NowBar
import { nowWatch } from "../lib/tallyNow.js";
import { goTallyRow } from "./TallyChip.jsx";
import { goTallyPage } from "./HomeLink.jsx";
import { staleWords } from "./TallyLine.jsx";
import { tallyIconState, clock } from "./TallyIcon.jsx";
import { ownOpen, NO_CO, lookOnce, checkAll, checkedSay, askAllow, LOCALB, known } from "../lib/tallySimple.js";
import "../lib/connectSteps.js";
import { errWords, slowClock, SLOW_MS } from "./TallyBtn.jsx";   // next-buttons: a failure in plain words; a slow cloud said so
import { noAnswer, readWhere } from "../lib/readFollow.js";
import { TellFix } from "./TallyTell.jsx";   // Tally tell (migration 221): the sentence's one button
import { book as tellBook } from "../lib/tallyTell.js";
import { AllowSteps } from "./LocalAllow.jsx";   // fix round 1 of the check run: the steps by hand, as the Tally page's
import { OwnOld } from "./BridgeUp.jsx";   // bridgeup: this login's bridge old, said here too
// next-bell-tally: "Open Tally page" for a control only Advanced has: the row's "More settings" to it (as lib/linkStatus.js)
const TWO = { to: "support", at: "[data-tco-two-places]" }, ACTIVITY = { to: "activity" };

const TONE = { linked: "on", waiting: "warn", needs: "off", none: "idle" };
const isOwner = () => !!(S.account && S.account.me && S.account.me.role === "owner");
const now = () => clock(Date.now());
// the computer a company is read on (its first word: "NWS144 · anshul" -> NWS144)
const OWNER_ONLY = <p className="note" data-tally-pop-owner="">An owner of the firm can do this.</p>;

// FinCom Bridge's setup (assets/bridge-go/latest.json, as the Tally page reads it)
// fix round 2 of the check round (causes 5, states 6): the browser may not reach this computer's bridge (Bridge.leaveOff):
// the Tally page's one action here too: Allow while the browser can still ask ("prompt"), else Check again; a Download
// only when this browser knows of no bridge here, on its own line (as step 1's "If FinCom Bridge is not installed")
const leave = () => typeof Bridge === "object" && !!Bridge.leaveOff && Bridge.leaveOff();
// fix round 1 of the check run (states 1-2, causes 2, low): the pop's line is the leave itself only at step 1 or with no
// step (a step 2/3 line is a Tally cause: base's Check again and See the 6 steps); a line that does not say the leave gets
// Bridge.BLOCKED above the action; Allow is never silent: the browser showing no box gives the words and the steps by hand,
// and "denied" has Show me how beside Check again
const leaveLine = (s) => !s.step || s.step.n < 2;
const SAYS = /may not reach FinCom Bridge|reach apps on this computer|press Allow/i;
// check round 1 (causes 1, states 3-4, regression 5): "prompt" 1.5 s after the press is also what Chrome reports while its
// box waits for an answer, so the message holds either way ("If the browser showed no box…"), never claims there was none,
// and goes once the permission changes (TallyPop: msg.leave); Allow stays beside the steps while the browser can still ask
// (the line says "press Allow"), and the steps shown after no box can be hidden (as the Tally page's AllowOpt)
// fix round 1 of this run (causes 2, states 6, regression 10, low): its words hold whether the steps are shown or hidden
const NOBOX = "If the browser showed no box, allow this site by hand in the browser's settings.";
function LeaveAct({ co, run, busy, line, dl = true }) {
  const [how, setHow] = useState(false), [hid, setHid] = useState(false);
  const noBox = LOCALB.perm === "prompt" && !!LOCALB.noBox, ask = LOCALB.perm === "prompt", steps = how || (noBox && !hid);
  useEffect(() => { if (noBox) setHid(false); }, [noBox]);
  const allow = () => run(async () => {
    askAllow(); await new Promise((r) => setTimeout(r, 1800));
    // (fix round 1 of this run, causes 1 / states 5: "granted" is said by the pop's own word and line, never by a
    // message that could stay beside a later state)
    return LOCALB.perm === "prompt" && LOCALB.noBox ? { text: NOBOX, leave: true } : "";
  }, "Checking…");
  return <>
    {!SAYS.test(line || "") && <p className="note" data-tally-pop-leave="">{Bridge.BLOCKED}</p>}
    <p className="tally-pop-acts">{ask
      ? <button type="button" className="btn small primary" data-tally-pop-act="leave-allow" disabled={!!busy || LOCALB.busy} onClick={allow}>{busy || LOCALB.busy ? "Checking…" : "Allow"}</button>
      : <button type="button" className="btn small primary" data-tally-pop-act="check" disabled={!!busy} onClick={() => run(async () => { await checkAll(); return { text: checkedSay(tallyIconState(co).word), leave: true }; }, "Checking…")}>{busy === "Checking…" ? "Checking…" : "Check again"}</button>}
      {(!ask || noBox) && <button type="button" className="linkbtn" data-tally-pop-how-allow="" aria-expanded={steps ? "true" : "false"} onClick={() => { setHow(!steps); setHid(steps); }}>{steps ? "Hide" : "Show me how"}</button>}</p>
    {steps && <AllowSteps />}
    {dl && !known() && <div data-tally-pop-dl-alt=""><p className="note" style={{ margin: "6px 0 2px" }}>If FinCom Bridge is not installed on this computer:</p><Download alt /></div>}
  </>;
}
// the setup on this site: {version, href, file} (null while read or when absent; undefined while reading)
function useSet() {
  const [m, setM] = useState(undefined);
  useEffect(() => { let on = true; fetch("assets/bridge-go/latest.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => on && setM(j)).catch(() => on && setM(null)); return () => { on = false; }; }, []);
  const set = m && m.setup, file = set && set.url ? set.url.split("/").pop() : "";
  return m === undefined ? undefined : file ? { version: String(set.version || ""), file, href: "assets/bridge-go/" + file + "?v=" + String(set.sha256 || "").slice(0, 12) } : null;
}
// bridgeup (the owner's approved design, 30-Dec-2026): no bridge on this computer: the Download first, how to start one
// already installed, and Check again
function Download({ alt, co, run, busy }) {
  const set = useSet();
  if (!set) return <p className="note">{set === undefined ? "Reading…" : "The FinCom Bridge setup is not on this site yet."}</p>;
  if (alt) return <p><a className="linkbtn" data-tally-pop-download="" href={set.href} download={set.file}>Download FinCom Bridge</a></p>;
  return <div data-tally-pop-dl="">
    <p style={{ margin: "6px 0 4px" }}><a className="btn small primary" data-tally-pop-download="" href={set.href} download={set.file}>{"Download FinCom Bridge " + set.version}</a></p>
    <p className="note" style={{ margin: "0 0 6px" }}>Installs just for you, no administrator needed. Already installed? Open <b>FinCom Bridge</b> from the Start menu.</p>
    {run && <p className="tally-pop-acts"><button type="button" className="btn small" data-tally-pop-act="check" disabled={!!busy}
      onClick={() => run(async () => { await checkAll(); return checkedSay(tallyIconState(co).word); }, "Checking…")}>{busy === "Checking…" ? "Checking…" : "Check again"}</button></p>}
  </div>;
}
// this login's bridge old (amber) or too old to work (red), short: never instead of the state's own action
function PopOld() { const set = useSet(); return set ? <OwnOld set={set} compact /> : null; }

// Link to Tally company: the companies seen that are no client's, the same GSTIN (then the same name) first
function LinkPick({ co, run, busy }) {
  // 31-Oct-2026: a split's date or the period off ("… 01 Apr 2018"): the client's splits and years first, each in full
  const g = String(co.gstin || "").trim().toUpperCase(), k = baseKey(co.tallyName || co.name), kn = baseKey(co.name);
  // next-fix-clientremove: a client restored is offered the companies it held before it was removed (tally_link_history,
  // migration 128) first, then the same GSTIN, then the same name
  const [hist, setHist] = useState(null);
  useEffect(() => { let on = true; if (typeof Cloud === "object" && Cloud.on && Cloud.on() && co.id)
    Promise.resolve(Cloud.api("tally_link_history?select=company_name&client_id=eq." + encodeURIComponent(co.id) + "&order=at.desc&limit=5")).then((r) => on && setHist([].concat(r || []).map((x) => x.company_name)), () => {});
    return () => { on = false; }; }, [co.id]);
  // next-tally-other-login (05-Nov-2026; staging: a new client's list started with a company open in ANOTHER Windows
  // login's Tally): first a company open in THIS login's own Tally, or one of the client's own (linked before, its GSTIN,
  // its name); nothing else is chosen for it
  useEffect(() => { lookOnce(); }, []);   // (this computer's bridges looked for, if not yet: until then nothing is chosen)
  const own = ownOpen(), mine = own.has;
  const score = (r) => (mine(r) ? 8 : 0) + ((hist || []).includes(r.company) ? 4 : 0) + (String(r.gstin || "").toUpperCase() === g && g ? 2 : [k, kn].includes(baseKey(r.company)) ? 1 : 0);
  // next-link-choose (review): the same companies as the Tally page's list (ChangePick): another login's, one not sent yet
  const rows = companyRows().filter((r) => !r.client).sort((a, b) => score(b) - score(a) || (mine(b) - mine(a)) || String(b.seen).localeCompare(String(a.seen)));
  const [pick, setPick] = useState("");
  // (a company open now on another computer only: linkable, never chosen for it)
  // next-link-choose: one a person unlinked (the same company again after an unlink) or one of several alike: never chosen
  // for them; the person picks, each company saying what it holds
  const sel = pick || (rows[0] && score(rows[0]) > 0 && !own.elsewhere(rows[0]) && !askFirst(rows[0], null, co.name) ? rows[0].company : "");
  if (!mayLink()) return <p className="note" data-tally-pop-owner="">An owner or staff member of the firm links it.</p>;
  if (!rows.length && leave()) return <LeaveAct co={co} run={run} busy={busy} line="" />;
  if (!rows.length) return tallyDevs().length ? <p className="note" data-tally-pop-none="">{own.noCo ? NO_CO : "No Tally company to link yet: open the company in Tally; it shows here within a minute."}</p> : <Download co={co} run={run} busy={busy} />;
  return <div className="tally-pop-link" data-tally-pop-link="">
    <label className="note" htmlFor="tallyPopPick">Link to Tally company</label>
    <select id="tallyPopPick" data-tally-pop-pick="" value={sel} title={sel} onChange={(e) => setPick(e.target.value)}>
      {!sel && <option value="">Choose a Tally company…</option>}
      {rows.map((r) => <option key={r.company} value={r.company}>{r.company + (r.gstin && String(r.gstin).toUpperCase() === g ? " (same GSTIN)" : (hist || []).includes(r.company) ? " (linked before)" : "") + (holdsWords(r.company) ? " · " + holdsWords(r.company) : "")}</option>)}
    </select>
    <button type="button" className="btn small primary" data-tally-pop-act="link" disabled={!!busy} title={!sel ? "Choose a Tally company first" : undefined} onClick={() => run(async () => {
      const r = rows.find((x) => x.company === sel); if (!r) return "Choose a Tally company first.";
      if (typeof TCloud === "object") TCloud.linkErr = "";
      const ok = await linkTo(r, co);
      if (ok == null) return "Not linked: nothing was changed.";
      return ok ? co.name + (String(co.name).replace(/\s+/g, " ").trim().toLowerCase() === String(sel).replace(/\s+/g, " ").trim().toLowerCase() ? " is linked." : " is linked to " + sel + ".") : "Not linked: " + String((typeof TCloud === "object" && TCloud.linkErr) || "FinCom did not take it. Try again in a minute").replace(/[.\s]+$/, "") + ".";
    })}>Link</button>
    {own.noCo && <p className="note" data-tally-pop-noco="">{NO_CO}</p>}
  </div>;
}

// the same company in two places: Use ① (the place FinCom reads) or Use ② (owners)
function Places({ co, run, busy }) {
  const lp = typeof linkPostOf === "function" ? linkPostOf(co) : null, rec = lp ? lp.pick || lp.recs[0] : null;
  const places = rec && typeof LinkRec === "object" ? (LinkRec.realPlaces ? LinkRec.realPlaces(rec) : LinkRec.placesOf(rec)) : [];
  return <div data-tally-pop-places="">
    <ol className="note tally-pop-places">{places.map((p) => <li key={p.data_loc}>{(p.state === "chosen" ? "The data FinCom reads now" : "The other copy") + (p.last_seen ? ", last seen " + clock(p.last_seen) : "")}</li>)}</ol>
    {isOwner() ? <p className="tally-pop-acts">{places.map((p, i) => <button key={p.data_loc} type="button" className={"btn small" + (i ? "" : " primary")} data-tally-pop-act={"place" + (i + 1)} disabled={!!busy}
      onClick={() => run(async () => ((await LinkRec.choosePlace(rec, p.data_loc)) ? "FinCom reads " + LinkRec.nameOf(rec) + " from the data you chose." : "Not chosen: please try again."))}>{"Use " + "①②③④"[i]}</button>)}</p>
      : OWNER_ONLY}
  </div>;
}

function Actions({ co, s, run, busy }) {
  const btn = (act, label, fn, primary) => <button type="button" className={"btn small" + (primary ? " primary" : "")} data-tally-pop-act={act} disabled={!!busy} onClick={() => run(fn, act === "check" && "Checking…")}>{label}</button>;
  const row = (...b) => <p className="tally-pop-acts">{b}</p>;
  // (their Tally connected, this company not open in it: the check's words end with what to do, "Open X in your Tally")
  const check = (primary) => btn("check", busy === "Checking…" ? "Checking…" : "Check again", async () => { await checkAll(); const t = tallyIconState(co);
    return checkedSay(t.word) + (t.cause === "notopen" && co ? " Open " + (t.company || s.company || co.name) + " in your Tally." : ""); }, primary);
  // next-buttons: what Update from Tally really did (reading stopped: nothing asked; no Tally can answer: said at once)
  const update = () => btn("update", "Update from Tally", async () => {
    const st = co && typeof tallyStopFor === "function" ? tallyStopFor(co.id) : null;
    if (st) return { bad: true, text: "Not asked: reading is stopped (" + (st.reason || "no reason given") + "). An owner resumes it on the Tally page." };
    await tallyUpdateNow(co ? co.id : null);
    // (only when the link's serving list says nobody reads it now: migration 146's view)
    const rw = co && s.company ? readWhere(s.company) : null, na = rw && !rw.reader ? noAnswer(s.company) : "";
    return na ? { bad: true, text: "Asked at " + now() + ", but " + na.charAt(0).toLowerCase() + na.slice(1) } : "Asked Tally for its new entries at " + now() + ". They come within a few minutes."; }, true);
  const unl = s.p && (s.p.kind === "unlinked" || s.p.state === "unlinked");
  // next-fix-pop-match: s.leave: the Tally page's step 1 (the browser's leave refused) in a browser with no bridge of its
  // own: its one next step (Check again, the steps by hand under Show me how); the Download is on the Tally page
  if ((leave() || s.leave) && leaveLine(s) && (s.icon === "none" || s.icon === "waiting") && !s.far && !(co && unl)) return <LeaveAct co={co} run={run} busy={busy} line={s.line} dl={!s.leave} />;
  if (!co) return s.icon === "none" ? <Download co={co} run={run} busy={busy} /> : s.icon === "linked" ? null : row(check(true));
  // Tally tell: the cloud's sentence (the line above) and its one button; Check again when it waits for Tally
  if (s.cause === "tell") { const f = s.tell && s.tell.cause && s.tell.cause.fix;
    return f ? <p className="tally-pop-acts" data-tally-pop-tell-fix={f}><TellFix fix={f} cid={co.id} b={s.tell} /></p> : s.icon === "waiting" ? row(check(true)) : null; }
  // (notopen: their Tally connected, this company not open in it: Check again once it is opened)
  if ((s.icon === "linked" && s.cause !== "notopen") || s.far) return row(update());   // (far: linked, read in another's Tally: Update now all the same)
  if (s.icon === "waiting" || s.cause === "notopen") return row(check(true));
  if (s.icon === "none") return s.p && (s.p.kind === "unlinked" || s.p.state === "unlinked") ? <LinkPick co={co} run={run} busy={busy} /> : <Download co={co} run={run} busy={busy} />;
  const w = s.p || {}, b = w.button || {}, l = typeof tallyLine === "function" ? tallyLine(co) : null;
  if (s.cause === "posting") return row(btn("allow", "Allow posting", async () => ((await b.act()) ? "Posting to Tally is allowed again." : "Not changed: please try again."), true));
  if (s.cause === "two") return <Places co={co} run={run} busy={busy} />;
  if (s.cause === "stopped") return isOwner() && l && l.stop && typeof TCloud === "object"
    ? row(btn("resume", "Resume reading", async () => { await TCloud.readResume(l.stop.all ? null : { device: { id: l.stop.deviceId }, computer: l.stop.computer || l.computer }); return "Reading from Tally starts again within a minute."; }, true)) : OWNER_ONLY;
  if (s.cause === "paused") return row(update());
  if (s.cause === "port" || s.cause === "notanswering" || s.cause === "own") return <>{s.cause === "port" && !s.step && <p className="note" data-tally-pop-how="">The steps are on the Tally page.</p>}{row(check(true))}</>;
  return null;   // entries waiting for a person: on the Tally page (the link below)
}

export default function TallyPop({ co, nOpen, close, back }) {
  const ref = useRef(null), on = useRef(false), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false), [, tick] = useState(0);
  // next-fix-masters-bar (the review): FinCom's cloud says the client's masters are being read: the head agrees ("Reading
  // from Tally"), never "Waiting for Tally · Open <company> in Tally" above a reading bar (this login's step stays said)
  const book = co ? (ledBook(co.id) || {}).book || "" : "";
  useEffect(() => (book ? nowWatch(book, () => tick((k) => k + 1)) : undefined), [book]);
  const s0 = tallyIconState(co), cm0 = co && s0.icon === "waiting" ? cloudMasters(co.id) : null, cm = cm0 && !cloudWait(co.id, cm0, s0.company) ? cm0 : null;
  const s = cm ? Object.assign({}, s0, { word: "Reading from Tally", line: s0.step ? s0.line : "" }) : s0, line = s.line;
  // how fresh the books are (never the reading-stopped words: the line says that, plainly)
  const stale = co && s.cause !== "stopped" ? staleWords(co.id) : "";
  // the first thing to do has the focus (the keyboard); Esc and a click outside close it (TallyIcon, parts/dismiss.js)
  useEffect(() => { const el = ref.current && ref.current.querySelector("button, select, a[href]"); if (el) el.focus(); }, []);
  // next-tally-connect-steps: this login's bridge looked for (once a tab, the shared look), so the step is known
  useEffect(() => { lookOnce(); }, []);
  // (Check again: "Checking…" below, even when the button it was pressed on goes as the state changes)
  // (next-buttons: one press at a time, held until the real answer (no second request); an answer {bad, text} or words;
  // a failure in plain words; a cloud slow to answer: "Still waiting for FinCom…", the time on a question aside)
  const run = async (fn, word) => {
    if (on.current) return; on.current = true;
    setBusy(word || true); setMsg(null); pressKey.current = leaveKey;
    const stop = slowClock(SLOW_MS, () => setBusy("Still waiting for FinCom…"));
    try { const r = await fn(); setMsg(r && typeof r === "object" ? { ok: !r.bad, text: r.text, leave: !!r.leave, key: pressKey.current } : r ? { ok: true, text: String(r) } : null); }
    catch (e) { setMsg({ ok: false, text: errWords(e) }); }
    finally { stop(); on.current = false; setBusy(false); }
  };
  // check round 1 (causes 1, states 3, regression 5): the leave's answer (Allow) goes when the permission or the pop's
  // state changes, as onPerm drops the support card's answers: never left beside the new state's words
  // (fix round 1 of this run, causes 1 / states 5: also when the state changed while the press waited: a leave answer is
  // shown only while the permission, word and line are still those of the press)
  const leaveKey = String(LOCALB.perm) + "|" + s.word + "|" + (line || ""), pressKey = useRef("");
  useEffect(() => { setMsg((m) => (m && m.leave ? null : m)); }, [leaveKey]);
  const shown = msg && !(msg.leave && msg.key !== leaveKey) ? msg : null;
  // (next-fix-masters-bar: data-tally-now: FinCom's cloud's progress of the client's book read while this is open; its bar under the answer)
  return <div className="tally-pop" role="dialog" aria-label={"Tally: " + s.word} data-tally-pop={s.icon} ref={ref} data-tally-now={book || undefined} data-tally-pop-reading={cm ? "" : undefined}
    onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); if (back) back(); } }}>
    <p className="tally-pop-head"><span className={"tsign-dot " + TONE[s.icon]} aria-hidden="true" /><b data-tally-pop-word="">{s.word}</b></p>
    {line && <p className="tally-pop-line" data-tally-pop-line="">{line}</p>}
    {/* Tally tell (A.3.2): days FinCom is bringing, or a slow day tried again: the count line under Linked */}
    {co && s.cause !== "tell" && (() => { const b = tellBook(co.id, s.company), c = b && b.cause; return c && c.words && (c.code === "days_waiting" || c.code === "slow_day") ? <p className="note" data-tally-pop-tell={c.code}>{c.words}</p> : null; })()}
    {/* next-fix-clientremove (the owner: "no visibility of which client it's linked to"): the company linked, and where */}
    {co && (s.icon !== "none" || s.far) && s.company && <p className="tally-pop-co" data-tally-pop-company="">{"Tally company: "}<b>{s.company}</b></p>}
    <PopOld />
    <Actions co={co} s={s} run={run} busy={busy} />
    {/* next-tally-connect-steps: this login's step not done: its words above, and the way to the six steps */}
    {/* next-tally-basics: the steps' Check again here too, where the actions above have none (the manual "Tally is open, check now") */}
    {s.step && !((leave() || s.leave) && leaveLine(s)) && <p className="tally-pop-acts"><button type="button" className="btn small" data-tally-pop-steps={s.step.n} onClick={() => { close(); goTallyPage(); }}>{globalThis.FCStepsLabel ? globalThis.FCStepsLabel() : "See the 6 steps"}</button>
      {!(s.icon === "waiting" || s.icon === "none" || s.cause === "notopen" || s.cause === "port" || s.cause === "notanswering" || s.cause === "own" || (!co && s.icon !== "none" && s.icon !== "linked")) && <button type="button" className="btn small" data-tally-pop-recheck="" disabled={busy}
        onClick={() => run(async () => { await checkAll(); return checkedSay(tallyIconState(co).word); }, "Checking…")}>{busy === "Checking…" ? "Checking…" : "Check again"}</button>}</p>}
    {busy && <p className="note" data-tally-pop-busy="">{busy === true ? "Working…" : busy}</p>}
    {shown && <p className={"note tally-pop-msg" + (shown.ok ? "" : " bad")} data-tally-pop-msg="" role="status">{shown.text}</p>}
    {/* next-fix-masters-bar: the client's masters being read (asked here, elsewhere, or by the bridge itself): the bar and what is read now */}
    {co && <NowBar cid={co.id} where="pop" name={co.name} />}
    {stale && <p className="note books-stale" data-books-stale="">{stale}</p>}
    {/* Task D (the owner, 28-Oct-2026: "No suggestion to add clients"): no count of companies not linked */}
    <p className="tally-pop-foot"><button type="button" className="linkbtn" data-tally-pop-page="" onClick={() => { close(); if (co) goTallyRow(co.id, s.cause === "two" ? TWO : ["entries", "stopped", "paused"].includes(s.cause) ? ACTIVITY : undefined); else goTallyPage(); }}>Open Tally page</button></p>
  </div>;
}
