// The header's ONE Tally sign (next-tally-icon, 27-Oct-2026; the owner: "header is too noisy of tally remarks.. everywhere..
// just need only an icon showing tally status only.. not everywhere"). It replaces the client title's chip ("● Linked"), the
// status line beside the title ("reading · posting allowed · last entry 09:49", "Open X in TallyPrime on NWS144") and the
// top bar's chip ("This PC: no bridge (not needed)", "Tally not on this computer", "Tally ready"): a small Tally glyph with
// a status dot, its colour the open client's one word (lib/linkStatus.js through clientTallyState), or, on the firm's
// pages, this person's OWN Tally (next-tally-own-status, 13-Nov-2026; the owner: "Tally open" is only ever about the
// person's own Tally: lib/ownBridge.js, loaded here once; never green from another login's or another computer's):
//   green  Linked / Connected (their Tally connected; the company not open in it: said in the line, 30-Dec-2026)
//   amber  Waiting for Tally (their Tally open with no company in it)
//   red    Needs you · their own Tally not open or their bridge not heard (next-fix-tally-mine-1229)
//   grey   Not linked · No Tally on this computer · a client read in another's Tally
// Its words are in its tooltip and aria-label, and in the popover a click opens (parts/TallyPop.jsx, its own file, loaded
// on the first click), with the action that fits, done there. Plain words only (the owner: "I don't need NWS144... need
// only Tally... it should be simple to understand"): never a computer's name, a port, a Windows user or the bridge here;
// those are on the Tally page.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { clientTallyState, tallyDevs, lastEntry, farLine } from "../lib/tallyState.js";
import { useDismiss } from "./dismiss.js";

const TallyPop = lazy(() => import("./TallyPop.jsx"));
// this person's own bridge and Tally (window.FCOwn): a small file of its own, asked for once the app is drawn
// (a load that failed, a network blip, is asked again: after 4 s, 8 s, … a minute at most, never the failed answer kept)
const own = () => globalThis.FCOwn || (own.p = own.p || import("../lib/ownBridge.js").catch(() => { setTimeout(() => { own.p = 0; if (typeof soonRender === "function") soonRender(); }, own.w = Math.min((own.w || 2000) * 2, 60000)); }), null);
// Tally tell (migration 221, lib/tallyTell.js): the cloud's one sentence for the client's book, a small file of its own
// fetched once the app is drawn with FinCom's cloud on (none, or a cloud without it: the sign as before)
export const tell = () => globalThis.FCTell || (typeof TCloud === "object" && TCloud.on() && !tell.p && (tell.p = import("../lib/tallyTell.js").then((m) => m.load(), () => {})), null);
const TONE = { linked: "on", waiting: "warn", needs: "off", none: "idle" };
const noBridge = () => !tallyDevs().length && !(typeof Bridge === "object" && Bridge.on());
// "2:41 pm" (India time)
export function clock(t) {
  const d = new Date(t); if (isNaN(d)) return "";
  try { return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).toLowerCase().replace(/\s+/g, " "); }
  catch (e) { return d.toTimeString().slice(0, 5); }
}

// {icon: linked | waiting | needs | none, word, line (one plain sentence), cause (Needs you's: two | port | posting |
//  stopped | paused | notanswering | entries), company, p (the client's state from lib/tallyState.js, or null)}
// next-tally-connect-steps: this login's first Connect Tally step not done (lib/connectSteps.js, once a Tally file is loaded)
const step = () => { try { return typeof FCConnectNow === "function" ? FCConnectNow() : null; } catch (e) { return null; } };
const ownKnownHere = (F) => { try { const o = F && F.state(); return !!(o && o.own && (o.state === "ok" || o.state === "away")); } catch (e) { return false; } };
const stepSay = (c) => "Step " + c.n + " of 6: " + c.say;
export function tallyIconState(co, real) {
  const c = step(), F = own();
  if (co) {
    // (no company open in this login's Tally: the client's own words name the company to open)
    const cs = c && c.n < 4 ? c : null;
    const p = clientTallyState(co, real) || {}, k = typeof tallyLinkOf === "function" ? tallyLinkOf(co) || {} : {};
    const kind = p.kind || (p.state === "connected" ? "linked" : p.state === "unlinked" || !p.state ? "unlinked" : "waiting");
    const company = p.company || k.company || co.tallyName || co.name;
    const o = (icon, word, line, cause) => ({ icon, word, line, cause: cause || "", company, p, step: cs });
    if (kind === "unlinked") return o("none", "Not linked", "Not linked to a Tally company yet.");
    const tl = tell() && FCTell.icon(co);
    if (tl && tl.icon === "needs") return Object.assign(o(tl.icon, tl.word, tl.line, "tell"), { tell: tl.tell });
    // next-fix-tally-mine-1229: the connection is THIS person's own Tally (FCOwn.forCo), before the cloud's words of the
    // company, which come from whichever bridge last saw it (another login's Tally closed is never this person's red);
    // a company's own problem (two places, posting stopped, entries waiting) keeps its Needs you
    const m0 = kind !== "needs" && F && F.forCo ? F.forCo(company) : null, leaveNow = cs ? cs.hook === "blocked" || cs.hook === "ask" : typeof Bridge === "object" && Bridge.leaveOff && Bridge.leaveOff();
    // (the browser's leave not given: its own words and Allow, as before)
    const mine = m0 && !(m0.icon === "needs" && leaveNow) ? m0 : null;
    // (notOpen: their Tally connected, this company not open in it: the top bar's colour, the line says to open it)
    if (mine) { const last = mine.icon === "linked" && !mine.notOpen ? lastEntry(co, k) : "";
      return o(mine.icon, mine.word, mine.icon === "needs" && cs ? stepSay(cs) : mine.line + (last ? " · last entry " + clock(last) : ""), mine.notOpen ? "notopen" : mine.icon === "needs" ? "own" : ""); }
    if (tl) return Object.assign(o(tl.icon, tl.word, tl.line, "tell"), { tell: tl.tell });
    // (read in another's Tally, not open in this person's own: the data's line, grey; never "Connected")
    if (kind === "linked") { const last = lastEntry(co, k), m = p.far === undefined ? F && F.has(company) : !p.far; return Object.assign(o(m ? "linked" : "none", "Linked", m ? "Connected to Tally" + (last ? " · last entry " + clock(last) : "") : farLine(last)), { far: !m }); }
    if (kind === "waiting") return cs ? o("waiting", "Waiting for Tally", stepSay(cs)) : noBridge() ? o("none", "Not connected", "Not connected to Tally yet.") : o("waiting", "Waiting for Tally", "Open " + company + " in Tally");
    // Needs you: one short sentence about the problem (its button: parts/TallyPop.jsx)
    const b = (p.button || {}).label || "", l = typeof tallyLine === "function" ? tallyLine(co) : null, st = (l && l.state) || "";
    if (b === "Choose") return o("needs", "Needs you", company + " is open in two places with different data. Choose which one is the books.", "two");
    if (p.port || p.step) return o("needs", "Needs you", cs && cs.n === 3 ? stepSay(cs) : "Tally's connection setting needs a change before FinCom can read it.", "port");
    if (b === "Allow posting") return o("needs", "Needs you", "Posting to Tally is stopped for " + co.name + ".", "posting");
    if (st === "stopped") return o("needs", "Needs you", "Reading from Tally is stopped.", "stopped");
    if (st === "paused") return o("needs", "Needs you", "Reading from Tally is paused.", "paused");
    if (st === "notanswering") return o("needs", "Needs you", "Tally is not answering.", "notanswering");
    return o("needs", "Needs you", "Some entries from Tally need you on the Tally page.", "entries");
  }
  // the firm's pages: this person's own Tally only (FCOwn.icon), the bridge here stopped or refused (tallyHere)
  const s = F ? F.icon() : { icon: "none", word: "Not connected on this computer", line: "" }, h = typeof tallyHere === "function" ? tallyHere(null) : { level: "idle" };
  const o = (icon, word, line) => ({ icon, word, line, cause: "", company: "", p: null, step: c });
  // (this login's own steps 1-3 first, on its own Tally computer only; step 4 after its own Tally's sign)
  // (next-fix-tally-mine-1229: with their own bridge known here, a step 1-3 not done is their Tally not connected: red)
  // (the browser's leave not given, blocked / ask: its own words and Allow, as before)
  if (c && c.n < 4) return ownKnownHere(F) && c.hook !== "blocked" && c.hook !== "ask" ? o("needs", c.n === 2 ? "Tally not open" : "Not connected", stepSay(c)) : o(c.n < 2 ? "none" : "waiting", c.n < 2 ? "Not connected" : "Waiting for Tally", stepSay(c));
  // (fix round 2 of the check round, causes 5: no step known and the browser may not reach its bridge: that one cause)
  if (!c && s.icon !== "linked" && typeof Bridge === "object" && Bridge.leaveOff && Bridge.leaveOff()) return o("none", "Not connected", Bridge.BLOCKED);
  // next-fix-pop-match: no step said here (a browser with no bridge of its own) while the Tally page's step 1 is the
  // browser's leave refused: that step's words, as the page (lib/connectSteps.js leaveStep), never "No Tally on this computer"
  const lv = !c && s.icon !== "linked" && typeof FCLeaveStep === "function" ? FCLeaveStep() : null;
  if (lv) return Object.assign(o("none", "Not connected", stepSay(lv)), { step: lv, leave: true });
  if (c && s.icon !== "linked") return o("waiting", "Waiting for Tally", stepSay(c));
  // (next-fix-tally-mine-1229: this browser's own link to the bridge failing never turns red what FinCom's cloud hears
  // from this person's own bridge now: its heartbeat decides, s)
  if (h.level === "bad" && !(F && F.state().state === "ok")) return o("needs", "Needs you", "Tally is not answering.");
  return o(s.icon, s.word, s.line);
}

// the glyph: a rounded "T" (Tally), the dot at its corner
function Glyph() {
  return <svg className="tally-glyph" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
    <rect x="1.5" y="1.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.5 6h7M9 6v6.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

export default function TallyIcon() {
  const co = S.view === "company" && typeof CO === "function" ? CO() : null;
  const [open, setOpen] = useState(false), ref = useRef(null);
  const close = () => setOpen(false), back = () => { const b = ref.current && ref.current.querySelector("[data-tally-icon]"); if (b) b.focus(); };
  useDismiss(open, ref, close);
  // closed by Esc or a click on nothing: the focus back on the icon (the keyboard carries on from there)
  const was = useRef(false);
  useEffect(() => { const a = document.activeElement; if (was.current && !open && (!a || a === document.body)) back(); was.current = open; }, [open]);
  tell();
  const s = tallyIconState(co), t = typeof tallyStatus === "function" ? tallyStatus(co) : { state: "" };
  // Task D (the owner, 28-Oct-2026: "No suggestion to add clients"): no count or badge of companies not linked
  const nOpen = 0;
  const words = "Tally: " + s.word + (s.line ? " — " + s.line : "") + (nOpen ? " — " + nOpen + (nOpen === 1 ? " company open in Tally is" : " companies open in Tally are") + " not linked" : "");
  return <span className="tsign-wrap tally-icon-wrap" ref={ref}>
    <button type="button" className={"tsign tallyicon " + TONE[s.icon]} data-tally-icon={s.icon} data-tally-sign={s.icon === "linked" ? "on" : "off"}
      data-tally={t.state} data-tally-pill={s.p ? s.p.state : undefined} data-tally-cause={s.cause || undefined}
      aria-haspopup="dialog" aria-expanded={open} aria-label={words} title={words} onClick={() => setOpen(!open)}>
      <Glyph /><span className="tsign-dot" aria-hidden="true" />
    </button>
    {nOpen > 0 && <span className="bell-n tsign-n" data-tally-badge={nOpen} aria-hidden="true">{nOpen}</span>}
    {open && <Suspense fallback={<div className="tally-pop" data-tally-pop-wait=""><p className="note">Reading…</p></div>}><TallyPop co={co} nOpen={nOpen} close={close} back={back} /></Suspense>}
  </span>;
}
