// The thin bar under the top bar while a page change or a run takes longer than 300 ms (stability batch 3; the owner,
// as Claude, GitHub and Turbo do). Never a full-screen spinner; nothing at all under 300 ms (styles/steady.css starts the
// bar 300 ms after it is asked for, on the compositor, so it shows even while the page is being drawn); still (no
// moving fill) under reduced motion; while it is on, the page's main part says aria-busy.
//   FinComNav.start() / done()     around any wait (counted: two waits keep it until both are done)
//   FinComNav.track(promise)       for a wait that is a promise
//   FinComNav.go(fn)               a page change asked for by a click: the bar is put up first, the page drawn on the
//                                  next frame (so the click is seen to be taken), then the bar finishes
let busy = 0, el = null, offTimer = 0, onAt = -1, onK = 0;
function bar() {
  const top = document.querySelector("header.top");
  if (el && el.isConnected && el.parentElement === top) return el;
  el = document.createElement("div");
  el.className = "nav-progress"; el.setAttribute("data-nav-progress", ""); el.setAttribute("aria-hidden", "true");
  el.innerHTML = "<i></i>";
  (top || document.body).appendChild(el);
  return el;
}
function app() { return document.getElementById("app"); }
const frameNow = () => { try { const c = document.timeline && document.timeline.currentTime; return c == null ? -1e9 : +c; } catch (e) { return -1e9; } };
export const FinComNav = {
  start() {
    busy++;
    if (busy > 1) return;
    clearTimeout(offTimer);
    const b = bar();
    // the 300 ms count starts again. next-fix-freezes-7 (FINCOM-APP-STAGING-K, -1C): the bar's own style worked out, not
    // the page's layout (offsetWidth laid out the whole page just drawn, inside the drawing's task: a Loading part's start)
    b.removeAttribute("data-on"); try { void getComputedStyle(b).opacity; } catch (e) { /* the bar simply starts */ }
    b.setAttribute("data-on", "1"); onAt = -1;
    // (the bar's animation starts with the first frame drawn after this: its time, as the page's animations count it)
    const k = ++onK; try { requestAnimationFrame((ts) => { if (k === onK && onAt < 0) onAt = ts; }); } catch (e) { /* no frame: never shown */ }
    const a = app(); if (a) a.setAttribute("aria-busy", "true");
  },
  done() {
    if (!busy) return;
    busy--;
    if (busy) return;
    const b = bar();
    // shown: finished to the end, then faded; never shown (under 300 ms): simply gone, nothing flashes
    // speed part 2: told by the page's animation time since the bar's animation started (styles/steady.css shows it 300 ms
    // in), what its style said, not by reading its style here: done() comes right after a page is drawn, and asking for one
    // element's style had the browser work out the whole new page's style there and then, in the drawing's own task (Bank,
    // Transactions, GST opened at a 4x slower CPU). (The animation time moves only from frame to frame, as the style did)
    const shown = onAt >= 0 && frameNow() - onAt >= 300;
    if (!shown) { b.removeAttribute("data-on"); }
    else { b.setAttribute("data-on", "0"); offTimer = setTimeout(() => { if (!busy) b.removeAttribute("data-on"); }, 450); }
    const a = app(); if (a) a.removeAttribute("aria-busy");
  },
  track(p) {
    this.start();
    Promise.resolve(p).then(() => this.done(), () => this.done());
    return p;
  },
  // (next-fix-block2s) the callback's own time, its last 4 runs [start, end] (performance.now()): the hang reporter's own_ms
  runs: [],
  go(fn) {
    this.start();
    requestAnimationFrame(() => setTimeout(() => { const t0 = performance.now(); try { fn(); } finally { this.done(); this.runs.push([t0, performance.now()]); if (this.runs.length > 4) this.runs.shift(); } }, 0));
  },
  busy() { return busy > 0; },
};
window.FinComNav = FinComNav;
// next-fix-freezes-7 (FINCOM-APP-STAGING-K, -1C: 2.09 s "Page blocked", nearly all of it layout forced by a script just
// after a client's page was drawn): fn once the page just drawn has been laid out and painted by the browser itself (a
// frame, then a task), where measuring it costs nothing more; not inside the drawing's own task, where the first look at a
// size or a focus laid out the whole new page there and then. Returns a cancel
export function afterPaint(fn) {
  let t = 0, f = requestAnimationFrame(() => { f = 0; t = setTimeout(() => { t = 0; fn(); }, 0); });
  return () => { if (f) cancelAnimationFrame(f); if (t) clearTimeout(t); f = t = 0; };
}
