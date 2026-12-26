// The one state object S lives in the business logic (legacy.js), and every change there ends in render().
// render() does, in the same moment: the business logic's part (what the screen needs loaded: renderNow, src/js/01),
// then React draws the page, then the finishing touches (afterRender, the tables' funnels). Nothing waits: code that
// looks at the page right after render() finds it drawn.
//
// A React screen inside an old screen is marked there as <div data-react="Name">. The React screen lives in a host
// element of its own, put back in that place after every redraw, so it keeps what was typed and where the cursor was.
// The placeholder's other data-* attributes are passed to the screen as props: <div data-react="DocqPanel" data-cid="x">.
import { flushSync } from "react-dom";
import { whyPass } from "./parts/WhyNotes.jsx";
import { clampNotes } from "./parts/density.js";

const legacyRender = window.render;
let version = 0, hosts = new Map(), placed = [];
const subs = new Set();
export const subscribe = (f) => (subs.add(f), () => subs.delete(f));
export const snapshot = () => version;
export const islands = () => placed;   // [{key, name, host, props}] in page order

// put each React screen's host where its placeholder is
export function adopt() {
  const seen = {};
  document.querySelectorAll("[data-react]:not(.react-host)").forEach((el) => {
    // the same screen for another client (another data-cid) gets a host, and state, of its own
    const name = el.dataset.react, props = Object.fromEntries(Object.entries(el.dataset).filter(([k]) => k !== "react"));
    const base = name + JSON.stringify(props), key = base + "#" + (seen[base] = (seen[base] || 0) + 1);
    let host = hosts.get(key);
    if (!host) {
      host = document.createElement("div"); host.className = "react-host"; host.style.display = "contents";
      host.dataset.react = name; host.dataset.key = key; hosts.set(key, host);
    }
    host.props = props;
    el.replaceWith(host);
  });
  // every host in the page now, whether just put back or left where it was (a redraw of React alone)
  placed = [...document.querySelectorAll(".react-host")].map((host) => ({ key: host.dataset.key, name: host.dataset.react, host, props: host.props || {} }));
}

// The box being typed in, inside a React screen, can leave the page in a redraw: taken out while the old screens are
// redrawn, or replaced when an old piece shown in a React screen (<Legacy>) is drawn again. Note it before, and give
// it back after: the same box, or the one with the same data-fk (with what was typed, for data-keeptyped boxes),
// with the cursor where it was; and what was typed in data-draft boxes. The old render() did this for its own screens.
function noteFocus() {
  const a = document.activeElement;
  if (!a || !a.closest || !a.closest(".react-host")) return null;
  let sel = null; try { sel = [a.selectionStart, a.selectionEnd]; } catch { /* not a text field */ }
  const drafts = {};
  document.querySelectorAll(".react-host [data-draft]").forEach((x) => { if (x.id) drafts[x.id] = x.value; });
  const fk = a.dataset && (a.dataset.fk || (a.hasAttribute("data-draft") && a.id ? "id:" + a.id : null));
  return { a, fk, sel, value: a.value, keep: a.hasAttribute("data-keeptyped"), drafts };
}
function giveFocus(f) {
  if (!f) return;
  Object.entries(f.drafts).forEach(([id, v]) => { const x = document.getElementById(id); if (x && x.value !== v) x.value = v; });
  const el = f.a.isConnected ? f.a : !f.fk ? null : f.fk.startsWith("id:") ? document.getElementById(f.fk.slice(3))
    : document.querySelector('.react-host [data-fk="' + CSS.escape(f.fk) + '"]');
  // only when the focus was lost in the redraw: a screen that moved it on purpose (a box opened) keeps its choice
  const now = document.activeElement;
  if (!el || now === el || (now && now !== document.body && now.isConnected)) return;
  if (el !== f.a && f.keep && el.value !== f.value) el.value = f.value;
  el.focus();
  try { if (f.sel && f.sel[0] != null) el.setSelectionRange(f.sel[0], f.sel[1]); } catch { /* not a text field */ }
}

// React only (no old screens redrawn); also for tests, which put a placeholder in the page themselves
// React draws, then any React screen placed inside an old piece it has just drawn (<Legacy>) is put in and drawn too
// (an old piece puts such a screen in place itself, so a new one shows up as a new entry in `placed`)
// A drawing of React is one calculation for the business logic: figures worked out from the whole books (the TDS rows,
// a month's 3B) are worked out once for it, not each time a screen asks (memoScope, src/js/01)
function drawReact() { return typeof window.memoScope === "function" ? window.memoScope(drawReactNow) : drawReactNow(); }
function drawReactNow() {
  const keys = () => placed.map((p) => p.key).join("|");
  adopt();
  for (let i = 0; i < 4; i++) {
    const before = keys();
    version++; flushSync(() => subs.forEach((fn) => fn()));
    if (document.querySelector("[data-react]:not(.react-host)")) adopt();
    if (keys() === before) break;
  }
}
// stability batch 1: the grey "why" words beside each disabled button (WhyNotes.jsx) are put in with the drawing, before
// the page is painted, not a frame later (a note arriving a frame late pushed the buttons after it sideways)
function why() { try { whyPass(); } catch (e) { /* never in the way of the page */ } }
// o.keep (renderTop: the top bar's own news): the figures of the last drawing are used again when the books did not change
// since (memoKeep, src/js/01)
export function redraw(o) {
  // (a posting run's step: drawn once it ends, for what is open: src/js/00-core.js PostRun)
  if (typeof PostRun === "object" && PostRun.cur) { setTimeout(() => redraw(o), 0); return; }
  const f = noteFocus(); if (o && o.keep && typeof window.memoKeep === "function") window.memoKeep(drawReactNow); else drawReact(); why(); giveFocus(f); }
// next-fix-sales-hang-2 (FINCOM-APP-STAGING-K, staging 24-Nov-2026: 2,059 ms in the client card's click on Sales): the
// switcher (renderSwitcher: opened, a letter typed, an arrow, Esc) is drawn by itself; the page under it was drawn again
// whole, all its figures with it, for a box that only lists the clients. tests/run_hang_sales_switch.py
const swSubs = new Set(); let swV = 0;
export const subscribeSw = (f) => (swSubs.add(f), () => swSubs.delete(f));
export const swSnapshot = () => swV;
function sw() { swV++; flushSync(() => swSubs.forEach((fn) => fn())); }
// next-fix-redraw-hangs (FINCOM-APP-STAGING-1R, staging 12-Dec-2026: Sales blocked 13 s, 1.4 s of it script, as the
// Assistant answered after a file): each piece of an answer as it streams in (Assistant.ask, src/js/75: every 70 ms) drew
// the whole page again under the panel, its tables and figures with it. Now the panel alone (parts/Assistant.jsx); the
// whole page once the answer is done, as before. asst(): false when the panel is not on the page (then nothing is drawn)
const asSubs = new Set(); let asV = 0;
export const subscribeAs = (f) => (asSubs.add(f), () => asSubs.delete(f));
export const asSnapshot = () => asV;
function asst() { if (!asSubs.size) return false; asV++; flushSync(() => asSubs.forEach((fn) => fn())); return true; }
// next-fix-bank-hang3 (FINCOM-APP-STAGING-M, staging 26-Dec-2026: Bank blocked 4.7 s after a cloud answer): "Saving…" and
// "Saved 09:17" (Live.saving / saved, src/js/54) drew the whole page, every bank line drawn with it, for the top bar's chip.
// Now the chip alone (TopBar.jsx SaveState); false when it is not on the page (then the page is drawn, as before)
const chSubs = new Set(); let chV = 0;
export const subscribeChip = (f) => (chSubs.add(f), () => chSubs.delete(f));
export const chipSnapshot = () => chV;
function chip() { if (!chSubs.size) return false; chV++; flushSync(() => chSubs.forEach((fn) => fn())); return true; }
window.FinComReact = { redraw, sw, asst, chip };

// next-fix-reports-freeze: the whole page's drawings counted, and their time, for the hang watch's loop check (hangWatch.js)
const draws = window.__fcDraws = { n: 0, ms: 0 };
window.render = function render() {
  // (review 3) a posting run's step: React draws once it ends, for what is open, never with CO()/B()/SL() of the run
  if (typeof PostRun === "object" && PostRun.cur) { setTimeout(() => window.render(), 0); return; }
  const f = noteFocus(), t0 = performance.now();
  // the ledger list open under a box: opened again if the drawing closed it
  const acFk = typeof AC === "object" ? AC.fk : null;
  try { legacyRender(); }
  finally {
    drawReact();
    why();
    giveFocus(f);
    // what the page needs once drawn: the ledger list's box, keeping in step with Tally (afterRender, src/js/01)
    if (typeof afterRender === "function") afterRender();
    // a client's ledger list older than 24 h, or a posting refused for a ledger: asked of the bridge quietly (lib/autoMasters.js)
    if (window.FCAutoMasters) window.FCAutoMasters.tick();
    // the column filter pop-up sits under its funnel button, which may be in a React table
    if (typeof placeColPop === "function") placeColPop();
    // the funnels on the tables that are still old pieces
    if (typeof GridF === "object") GridF.after();
    // next-ui-table-filters: the density chosen, and long help lines folded to one line (parts/density.js)
    clampNotes();
    // the guide beside a tab ("How this tab works") follows the page, which React may have just changed
    if (typeof Help === "object") Help.after();
    if (acFk && !AC.fk) { const el = document.querySelector('[data-fk="' + CSS.escape(acFk) + '"]'); if (el && document.activeElement === el) acOpen(el); }
    draws.n++; draws.ms += performance.now() - t0;
  }
};
