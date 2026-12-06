// FinCom Assistant's launcher, at the foot of every page. In the app's first file; the panel itself (Assistant.jsx) is
// loaded the first time it opens (round 3, 14-Oct-2026: the first file stays within its budget, run_stability.py)
import { useLayoutEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { afterPaint } from "../nav.js";

// The owner's report of 17-Oct-2026: "while in purchase field.. ask fincom is coming in approving.. I believe same thing is
// happening everywhere". The launcher is fixed at the bottom right; the bars along the foot of pages (the review table's
// Approve all, the open bill's Approve and Next bill, Bank's Create Tally file, a sticky Save) and rows scrolled under it
// sat beneath it. One rule for every page, here (tests/run_ask_fab_overlap.py): the launcher never sits over anything
// that can be pressed or typed in.
//   1. while a drawer, sheet, confirm box or other modal is open it is put away (it has its own buttons; Ctrl+J still opens
//      the panel);
//   2. over a bar fixed or stuck to the foot (an action bar, a sticky Save, a toast with buttons, "A new version … Reload")
//      it stands on top of that bar (--ask-fab-lift);
//   3. over something on the page itself (a row scrolled under it), it tucks into a small tab at the window's right edge;
//   4. if even the tab would cover something, it is put away until the page moves (Ctrl+J still opens the panel).
// The room it takes at the foot is on :root as --ask-fab-space, so the page can be scrolled clear of it.
const PRESS = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link], [contenteditable=true]';
const MODAL = '[aria-modal="true"], .drawer, .drawer-scrim, .bk-overlay, .firmsetup-scrim, .side-sheet-wrap, #confirmBox, .menu-scrim, [role="dialog"][data-state="open"]';
const GAP = 4;
// round 89: the TDS return's footer (the challan's figures) counts as taken though it holds no button
const FOOT = ".wd-foot";

function modalOpen(btn) {
  if (getComputedStyle(document.body).pointerEvents === "none") return true;   // a Radix modal (DrawerContent) is open
  for (const el of document.querySelectorAll(MODAL)) {
    if (btn.contains(el) || el.closest("[data-asst-panel]")) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    // a dialog that is a small pop-over is not a modal; one marked modal, or one fixed over much of the window, is
    if (el.getAttribute("aria-modal") === "true" || (cs.position === "fixed" && r.width * r.height > innerWidth * innerHeight * 0.25)) return true;
  }
  return false;
}

// what can be pressed under the box r, on top where it is (the launcher left out); each with the bar (fixed or sticky)
// it sits on, if any. all: what can be pressed, with its box, measured once a placement (next-fix-freezes-2: a placement
// looked up to five times, the launcher moved between, and each look measured every one of a long page's 15,000 buttons
// and boxes again. Only the launcher moves meanwhile, and it is left out: the same boxes)
function under(btn, r, all) {
  const out = [];
  const top = (x, y) => document.elementsFromPoint(x, y).find((el) => !btn.contains(el));
  for (const [el, b] of all) {
    if (b.width < 1 || b.height < 1 || b.left >= r.right + GAP || b.right <= r.left - GAP || b.top >= r.bottom + GAP || b.bottom <= r.top - GAP) continue;
    // on top where it is seen (its part inside the window), so not something hidden under a bar or a scrim
    const x0 = Math.max(b.left, 0), x1 = Math.min(b.right, innerWidth), y0 = Math.max(b.top, 0), y1 = Math.min(b.bottom, innerHeight);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    const t = top((x0 + x1) / 2, (y0 + y1) / 2);
    if (!t || !(el === t || el.contains(t))) continue;
    let bar = null;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") { bar = p; break; }
    }
    out.push({ el, bar });
  }
  return out;
}

function place(btn) {
  const root = document.documentElement;
  const set = (where, lift) => { btn.setAttribute("data-asst-place", where); btn.style.setProperty("--ask-fab-lift", Math.max(0, Math.round(lift)) + "px"); };
  if (modalOpen(btn)) { set("away", 0); root.style.setProperty("--ask-fab-space", "0px"); return; }
  let lift = 0, hits = [];
  set("full", 0);
  const all = [...document.querySelectorAll(PRESS + ", " + FOOT)].filter((el) => !btn.contains(el)).map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < 4; i++) {
    const r = btn.getBoundingClientRect();
    hits = under(btn, r, all);
    if (!hits.length) break;
    // only bars at the foot of the window lift it (what is on the page itself does not: the tab is for that)
    const bars = hits.map((h) => h.bar).filter(Boolean).map((b) => b.getBoundingClientRect()).filter((b) => b.bottom >= innerHeight * 0.6 && b.height < innerHeight * 0.4);
    if (!bars.length) break;
    const want = r.bottom - (Math.min(...bars.map((b) => b.top)) - GAP);
    if (want <= 0.5 || r.top - want < innerHeight * 0.35) break;
    lift += want; set("full", lift);
  }
  if (hits.length) {
    set("tab", lift);
    if (under(btn, btn.getBoundingClientRect(), all).length) { set("away", 0); root.style.setProperty("--ask-fab-space", "0px"); return; }
  }
  const r = btn.getBoundingClientRect();
  root.style.setProperty("--ask-fab-space", Math.max(0, Math.round(innerHeight - r.top + GAP)) + "px");
}

// placed again when the page changes, is scrolled or resized; at most every 120 ms, and never because of itself
// next-fix-page-blocked (FINCOM-APP-STAGING-17): --ask-fab-space goes back to 0px when the launcher goes, not at each drawing
// (0px and back is two changes to a value on <html>: the browser works out the whole page's style again for each, 0.8 s on a
// Bank page of 1,750 lines, at every key typed; the same value set again changes nothing)
function usePlacement(ref, on) {
  useLayoutEffect(() => () => document.documentElement.style.setProperty("--ask-fab-space", "0px"), []);
  useLayoutEffect(() => {
    const btn = ref.current;
    if (!on || !btn) { document.documentElement.style.setProperty("--ask-fab-space", "0px"); return undefined; }
    // next-fix-freezes-7 (FINCOM-APP-STAGING-K, -1C: 2.09 s "Page blocked" just after a client's page was drawn, nearly all
    // of it layout forced by a script): placed once the browser has laid the new page out and painted it itself (afterPaint),
    // never inside the drawing's task or the frame before its paint, where the first box measured laid out the whole page
    // just drawn, there and then (it was placed in the drawing itself, at every drawing). A drawing that changes the page is
    // seen by the MutationObserver, as before
    let timer = 0, frame = null, last = 0;
    const run = () => { frame = null; last = Date.now(); try { place(btn); } catch (e) { btn.setAttribute("data-asst-place", "full"); } };
    const soon = () => {
      if (frame || timer) return;
      const wait = Math.max(0, 120 - (Date.now() - last));
      if (!wait) frame = afterPaint(run);
      else timer = setTimeout(() => { timer = 0; frame = afterPaint(run); }, wait);
    };
    soon();
    // (not for the ledger list under a box being typed in, #acBox: fixed, and nothing in it is in PRESS; placing again went
    // over every one of a long page's 15,000 buttons and boxes at each key)
    const mo = new MutationObserver((recs) => { if (recs.some((m) => !btn.contains(m.target) && !m.target.closest?.("#acBox"))) soon(); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "open", "hidden", "aria-modal", "data-state", "disabled"] });
    addEventListener("scroll", soon, { capture: true, passive: true });
    addEventListener("resize", soon);
    return () => { mo.disconnect(); removeEventListener("scroll", soon, { capture: true }); removeEventListener("resize", soon); clearTimeout(timer); if (frame) frame(); };
  });
}

export function AssistantLauncher() {
  const ref = useRef(null);
  const a = ASST.st();
  const shown = !!(S.firm && !a.open && typeof Cloud === "object" && Cloud.on() && ASST.on());
  usePlacement(ref, shown);
  if (!S.firm || a.open || typeof Cloud !== "object" || !Cloud.on()) return null;
  // the firm's setting is read again until it is known (the owner's report of 14-Oct-2026, src/js/75-assistant.js loadSettings)
  if (a.settings === undefined && !a.settingsBusy) setTimeout(() => ASST.loadSettings(), 0);
  if (!ASST.on()) return null;
  const co = S.view === "company" && CO();
  // a long client name is cut with an ellipsis (assistant.css); the whole name is in the tooltip (the owner's report of 14-Oct-2026)
  const words = co ? "Ask about " + co.name : "Ask FinCom";
  return <button ref={ref} className="asst-launch" data-asst-launch="" data-asst-place="full" onClick={() => ASST.open()} title={words + " · FinCom Assistant (Ctrl+J)"} aria-label={words}><Sparkles size={16} /> <span className="asst-launch-txt">{words}</span></button>;
}
