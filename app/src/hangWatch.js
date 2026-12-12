// next-hang-watch (04-Nov-2026; the owner: "still it is not working.. showing page irresponsive", Chrome's "Page unresponsive"):
// a hang throws nothing, so Sentry heard nothing. This reports one, with where it was. Part of the Sentry chunk (src/sentry.js,
// staging only, loaded after the first page), so neither legacy.js nor the first file grows.
//   - after: a frame that blocked the page over 2 s (Long Animation Frames: the scripts that ran, their file, function and
//     place; Chrome 123+), else a 1 s heartbeat that came over 3 s late: one warning "Page blocked", level warning;
//   - meanwhile: the whole page drawn 10 times a second or more for 5 s with no one touching it, or 2 a second or more
//     taking half the time or more, where loop (only render(), app/src/store.js: a loop of FinComReact.redraw or of a
//     React component's own state is not counted);
//   - during: a small worker the page tells "alive" every second; 6 s without a word (the page is stuck, perhaps for good,
//     and the person may close it) and the worker itself sends the same warning, "stall", with how long so far.
// One incident per tab per 10 minutes (sessionStorage; the worker's own report and the page's after it are one incident).
// Tagged: kind hang, where (frame / heartbeat / stall), the page's NAME (route), the build (__BUILD_ID__), ms. The last UI
// actions are breadcrumbs "ui" of code names only (the data-* attribute of what was clicked, never its text), and the event
// goes through the one scrubber (server/_shared/sentry-scrub.js) as every event does; the worker's copy is that same
// scrubbed event made beforehand, only its time and ms filled in.
//
// next-tally-table (04-Nov-2026; FINCOM-APP-STAGING-G, its first 16 events): none of them was a page that blocked. The
// shared server's tab had gone to the background (its requests fell from about 25 a minute to 2 at 09:37): a hidden tab's
// timers are held back by the browser (seconds at first, then once a minute), so the heartbeat came 6-8 s late and the
// worker, whose own clock keeps going, heard nothing for 55 s, every 10 minutes; the Macs' 233-1,033 s "stalls" were the
// computer asleep. Now:
//   - only a page that is SEEN counts: the worker is told at once when the tab is hidden or shown and counts nothing while
//     hidden; a heartbeat or a frame is reported only when the page was seen from its start to its end;
//   - a computer that slept is not a hang: the worker's own one-second clock came late (over 3 s), or the gap is over a
//     minute (a page truly stuck that long is told by the worker while it is stuck);
//   - each report says what ran: the long frames of the gap (their scripts as the stack, the longest as tag "script"),
//     and the last UI step (tag "last_ui", its code name, and "ui_s", the seconds since).
// hang-tally-sync (FINCOM-APP-STAGING-G, staging 6-Nov-2026 06:59 UTC: the Tally page blocked 4,283 ms about 10 s after
// Try again, where frame, and no stack): the long frame named no script with a file, so nothing said whether the time was
// the page's code, a script without a file, or the browser laying out and painting the page. Each report now says how the
// frame's time was spent (the frame's own figures, Long Animation Frames): script_ms (its scripts, with a file or not),
// style_ms (style and layout), render_ms (the whole rendering step, style and layout among it), other_ms (the rest: neither
// a script nor the rendering step, as a large table shown by a one-line script: tests/run_hang_render.py, 35 of 38 s), and
// invoker, what started the longest script (a code name: TimerHandler:setTimeout, IDBRequest.onsuccess, DIV.onclick)
// Review: the invoker can carry the page's addresses (IFRAME[src=/review/...], a script's URL): only an entry point's code
// name is sent (not for a script file's own run: classic-script, module-script), cut at "[", "#" or "://", and only in
// the shape Name.member or Name:member (the scrubber keeps that shape alone: INVOKER, server/_shared/sentry-scrub.js).
// The scripts run in the rendering step (requestAnimationFrame, from renderStart on) count as scripts, not rendering
// Review of 07f485ee4 (low 1): and only when its first part is a browser's name (INVOKER_HEADS: an element's tag in
// capitals, TimerHandler, IDBRequest, Window…), never a page's own element name kept in its case
import { FOREIGN_MARKS, invokerOk, hangFuncOk } from "../../server/_shared/sentry-scrub.js";
export const invokerOf = (s) => { if (!s || /script$/.test(String(s.invokerType || ""))) return "";
  const v = String(s.invoker || "").split(/\[|#|:\/\//)[0]; return invokerOk(v) ? v : ""; };
// next-fix-block2s (FINCOM-APP-STAGING-K, 42 reports since 05-Nov: every one 2,036 ms or more, most 2,036-2,110 ms, none
// between the 2,000 ms threshold and 2,036, whatever was clicked, on every build): a constant 2 s wait plus the click's
// own work, not the app's computation. The app has no synchronous wait; software in the browser (an extension's content
// script, which shares the page's DOM and thread) making a synchronous request answered in 2 s gives exactly both shapes
// seen (tests/run_hang_outside.py): its wait inside the microtasks of the app's own task (the frame names the app's script,
// all of it "script") or in its own listener (no script named, all of it "other"). Each report now says, from the frame's
// own figures: pause_ms (the scripts' pauseDuration: a synchronous request or a dialog inside a script), layout_ms (the
// forced style and layout inside scripts), top_ms and pos (the longest script's own time and its character in its file),
// scripts (how many the browser listed), and cause: "pause" (most of the frame a synchronous wait inside a script),
// "unlisted" (most of it in no script the browser names: an extension's script, or the browser's own work), else
// "script" or "render". Numbers and fixed words only
// review of 2c14ce5cf (low 5) and of 9cdb9ce10 (low 7): `dlg`, the page's own dialogs ([start, end] each). A dialog is
// not in a script's pauseDuration (Chromium), but its time is in the script's and the frame's: each script's time and the
// frame's are taken without the part a dialog covers; pause is the browser's own figure, as it is
const over = (dlg, a, b) => [].concat(dlg || []).reduce((n, d) => n + (d ? Math.max(0, Math.min(b, Number(d[1]) || 0) - Math.max(a, Number(d[0]) || 0)) : 0), 0);
export function frameTags(list, dlg = []) {
  let render = 0, style = 0, script = 0, all = 0, top = null, topOwn = 0, pause = 0, layout = 0, n = 0;
  [].concat(list || []).forEach((e) => {
    if (!e) return;
    const st = Number(e.startTime) || 0, end = st + (Number(e.duration) || 0); all += Math.max(0, (Number(e.duration) || 0) - over(dlg, st, end));
    let inRender = 0;
    [].concat(e.scripts || []).forEach((x) => { if (!x) return; n++; const d = Number(x.duration) || 0, xs = Number(x.startTime) || 0, own = Math.max(0, d - over(dlg, xs, xs + d));
      script += own; pause += Number(x.pauseDuration) || 0; layout += Number(x.forcedStyleAndLayoutDuration) || 0;
      if (e.renderStart > 0 && x.startTime >= e.renderStart) inRender += own; if (!top || own > topOwn) { top = x; topOwn = own; } });
    if (e.renderStart > 0) render += Math.max(0, end - e.renderStart - inRender - over(dlg, e.renderStart, end));
    if (e.styleAndLayoutStart > 0) style += Math.max(0, end - e.styleAndLayoutStart);
  });
  const other = Math.max(0, all - script - render), most = (v) => all > 0 && v * 2 >= all;
  const t = { render_ms: String(Math.round(render)), style_ms: String(Math.round(style)), script_ms: String(Math.round(script)), other_ms: String(Math.round(other)),
    pause_ms: String(Math.round(pause)), layout_ms: String(Math.round(layout)), scripts: String(Math.min(n, 999)),
    cause: most(pause) ? "pause" : most(other) ? "unlisted" : script >= render ? "script" : "render" };
  if (top) { t.top_ms = String(Math.round(Math.max(0, topOwn))); const p = Math.round(Number(top.sourceCharPosition)); if (p >= 0) t.pos = String(Math.min(p, 99999999));
    // review low 4: a FinCom handler added after Sentry loaded runs inside Sentry's wrapper, so the browser names the
    // Sentry chunk: said so (top_in "sentry"), so the report is not read as Sentry's own time
    if (/\/sentry-[\w-]+\.js$/.test(String(top.sourceURL || "").split(/[?#]/)[0])) t.top_in = "sentry"; }
  const inv = invokerOf(top); if (inv) t.invoker = inv;
  return t;
}
// what is on the page's <html> and <body> that the app did not put there: extensions often mark the page so (an attribute
// such as data-<name>-installed, an element of their own such as <name-integration>). Code names only (an attribute's or
// a custom element's name, never a value or a word). Review M1 (the owner's rule: no computer name or Windows login in
// anything FinCom sends; an extension may write either into an attribute's name): only the entries of a fixed list of
// well-known extensions' marks (FOREIGN_MARKS, server/_shared/sentry-scrub.js), the entry itself and never the name
// found, as tag "foreign" (at most 6); everything else only counted, tag "foreign_other" (digits; no name, no hash)
const OWN_ATTR = /^(lang|dir|class|style|id|data-boot(?:-[a-z]+)?|data-theme|data-guest|data-trial|data-asst-place|aria-[a-z]+)$/;
export function foreignOf(doc) {
  const marks = [], t = {}; let other = 0;
  try {
    const one = (n) => { const m = FOREIGN_MARKS.find((x) => n.startsWith(x)); if (!m) other++; else if (!marks.includes(m)) marks.push(m); };
    [doc.documentElement, doc.body].forEach((el) => { if (el) [...el.attributes].forEach((a) => { const n = String(a.name || "").toLowerCase(); if (!OWN_ATTR.test(n)) one(n); }); });
    [doc.documentElement, doc.body].forEach((el) => { if (el) [...el.children].forEach((c) => { const n = String(c.tagName || "").toLowerCase(); if (n.includes("-")) one(n); }); });
  } catch { /* what was counted */ }
  if (marks.length) t.foreign = marks.slice(0, 6).join(",");
  if (other) t.foreign_other = String(Math.min(other, 999));
  return t;
}
// the app's own time in the frame: FinComNav.go's callback (app/src/nav.js keeps its last runs, performance.now()), the
// part of a sidebar click that is the app's; the rest of that script's time ran after it (its microtasks: promise
// callbacks and MutationObservers, an extension's among them). Tag "own_ms", only when such a run lies in the frame
export function ownIn(e, runs) {
  const a = Number(e && e.startTime) || 0, b = a + (Number(e && e.duration) || 0);
  let own = -1; [].concat(runs || []).forEach((r) => { if (r && r[0] >= a - 1 && r[1] <= b + 1) own = Math.max(0, own) + (r[1] - r[0]); });
  return own < 0 ? "" : String(Math.round(own));
}
const LONG_MS = 2000, LATE_MS = 3000, STALL_MS = 6000, EVERY_MS = 10 * 60000, SLEPT_MS = 60000, KEY = "fincom.hang.at", LOOP_PER_S = 10, LOOP_S = 5;
const build = () => (typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev");
const recent = () => { try { return Date.now() - (Number(sessionStorage.getItem(KEY)) || 0) < EVERY_MS; } catch { return false; } };
const mark = (t) => { try { sessionStorage.setItem(KEY, String(t || Date.now())); } catch { /* storage blocked: the page's own clock */ } };
const seen = () => typeof document !== "object" || document.visibilityState !== "hidden";
const file = (u) => String(u || "").split("?")[0].split("#")[0];
// next-fix-sentry-noise (14-Nov-2026): a late heartbeat with no long frame in it, in a window hidden or not in front during
// the gap (any browser), is the browser holding back the timers, not a page that blocked: not reported. A gap with long
// frames is reported as before; so is a gap in a window seen and in front, in every browser (Safari has no Long Animation
// Frames, so its real freezes come as a heartbeat with no frame: never dropped for being Safari). Focus in a frame of the
// page (an iframe) is the window in front
export const timersHeld = ({ frames, seen: s, focused }) => !frames && (!s || !focused);
const inFrame = () => typeof document === "object" && !!document.activeElement && document.activeElement.tagName === "IFRAME";
const focusedNow = () => typeof document !== "object" || typeof document.hasFocus !== "function" || document.hasFocus() || inFrame();
// review of 2c14ce5cf (low 1): with no function name, the invoker as the invoker tag sends it (invokerOf), never the raw one
// review of 942e79edb (low 4): the function name too only as the scrubber keeps it (hangFuncOk: never a free CamelCase name)
const fnOf = (s, n) => (hangFuncOk(s.sourceFunctionName) ? s.sourceFunctionName : invokerOf(s).slice(0, n)) || "?";
// the scripts of the long frames, as stack frames (Sentry maps them back with the build's source maps)
export const framesOf = (scripts) => [].concat(scripts || []).filter((s) => s && s.sourceURL).sort((a, b) => b.duration - a.duration).slice(0, 5).reverse()
  .map((s) => ({ filename: file(s.sourceURL), function: fnOf(s, 60), lineno: 1, colno: Math.max(0, Number(s.sourceCharPosition) || 0), in_app: true }));
// "Tally-Ab12.js:clientRow" for the longest script of the frames
export const scriptTag = (scripts) => { const s = [].concat(scripts || []).filter((x) => x && x.sourceURL).sort((a, b) => b.duration - a.duration)[0];
  return s ? (file(s.sourceURL).split("/").pop() + ":" + fnOf(s, 40)).slice(0, 120) : ""; };
export function actName(el) {
  const a = el && el.closest && el.closest("button,a,select,input,label,[role=button],[data-tab],[data-act]");
  if (!a) return "";
  const d = [...a.attributes].map((x) => x.name).find((n) => /^data-[a-z][a-z0-9-]{0,40}$/.test(n));
  return d ? d.slice(5) : a.tagName.toLowerCase();
}
// next-fix-freezes-4: the control pressed, a little more precisely than its code name (last_ui "arc" is any of Arc's
// buttons, "li" any row of a list): its tag, an input's type, its id when the id is a code name (letters and hyphens:
// never a client's or a line's id) and the name of its own data-* attribute (not a shared one such as data-arc), never a
// value or a word of the page: "button[data-bank-post]", "input:checkbox#selAll", "li". Tag "ui_el"
const SHARED_DATA = /^data-(arc|tone|kind|state|numeric|sorted|frz|opening|on|open|size|variant|why-for)$/;
export function ctlName(el) {
  const a = el && el.closest && (el.closest("button,a,select,input,textarea,label,[role=button],[role=option],[role=menuitem],[role=tab],li,[data-tab],[data-act]") || el);
  if (!a || !a.tagName) return "";
  const tag = String(a.tagName).toLowerCase();
  if (!/^[a-z][a-z0-9]{0,15}$/.test(tag)) return "";
  const type = tag === "input" ? String(a.getAttribute("type") || "text").toLowerCase() : "";
  const id = String(a.id || ""), names = [...a.attributes].map((x) => x.name).filter((n) => /^data-[a-z][a-z0-9-]{0,40}$/.test(n));
  const key = names.find((n) => !SHARED_DATA.test(n)) || names[0] || "";
  return tag + (/^[a-z-]{1,20}$/.test(type) ? ":" + type : "") + (/^[A-Za-z]{1,24}$/.test(id) ? "#" + id : "") + (key ? "[" + key + "]" : "");
}
// the worker: told "alive" every second with the event to send, and at once when the tab is hidden or shown; it sends
// that once when the SEEN page has been silent 6 s. Its own clock late by over 3 s: the computer slept, start again
export const WORKER = "let t=0,ev=null,url='',sent=0,vis=true,tick=Date.now();onmessage=(m)=>{const d=m.data||{};if('vis' in d)vis=!!d.vis;t=Date.now();if(d.ev){ev=d.ev;url=d.url;}if(d.sent)sent=d.sent;};" +
  "setInterval(()=>{const now=Date.now(),self=now-tick;tick=now;if(self>3000){t=now;postMessage({slept:now});return;}if(!vis||!ev||!t||now-t<" + STALL_MS + "||now-sent<" + EVERY_MS + ")return;sent=now;const e=JSON.parse(ev),id=Array.from(crypto.getRandomValues(new Uint8Array(16)),(b)=>b.toString(16).padStart(2,'0')).join('');" +
  "e.event_id=id;e.timestamp=now/1000;e.tags.ms=String(now-t);fetch(url,{method:'POST',body:JSON.stringify({event_id:id,sent_at:new Date(now).toISOString()})+'\\n'+JSON.stringify({type:'event'})+'\\n'+JSON.stringify(e),keepalive:true}).catch(()=>{});postMessage({sentAt:now});},1000);";
export function watchHangs({ captureEvent, addBreadcrumb, scrubEvent, routeName, dsn, release, user }) {
  if (window.__fincomHangWatch) return;
  window.__fincomHangWatch = true;
  // the last UI actions: code names only; the last one kept for the report
  const ui = { n: "", at: 0, el: "" };
  document.addEventListener("click", (ev) => { const n = actName(ev.target); let el = ""; try { el = ctlName(ev.target); } catch { /* the code name alone */ }
    if (n) { ui.n = n; ui.at = Date.now(); ui.el = el; addBreadcrumb({ category: "ui", message: n, data: { route: routeName() } }); } else if (el) ui.el = el; }, true);
  const uiTags = () => Object.assign(ui.n ? { last_ui: ui.n, ui_s: String(Math.round((Date.now() - ui.at) / 1000)) } : {}, ui.el ? { ui_el: ui.el } : {});
  // when the page was last hidden and last shown (performance.now()): a gap that has either in it was not seen throughout
  let hidAt = seen() ? -1 : performance.now(), shownAt = -1, tellNow = null;
  const seenSince = (t0) => seen() && hidAt < t0 && shownAt < t0;
  // when the window was last left and last come back to (performance.now()): a gap with either in it was not in front throughout
  // (focus moving into one of the page's iframes blurs the window and coming back focuses it: neither counts. Some
  // browsers make the iframe the active element only after the blur: a blur is taken back when it is, a moment later)
  let blurAt = focusedNow() ? -1 : performance.now(), focusAt = -1, away = !focusedNow();
  window.addEventListener("blur", () => {
    if (inFrame()) return;
    const was = blurAt, wasAway = away; blurAt = performance.now(); away = true;
    setTimeout(() => { if (inFrame()) { blurAt = was; away = wasAway; } }, 0);
  });
  window.addEventListener("focus", () => { if (away) { away = false; focusAt = performance.now(); } });
  const focusedSince = (t0) => focusedNow() && blurAt < t0 && focusAt < t0;
  // review low 5: a dialog of the page's own (window.confirm / alert / prompt: FinCom's fallbacks where askConfirm is not
  // there) holds the page while the person reads it: that is no block. Their times kept; a frame or a gap with one in it
  // is not reported
  // Review of 2c14ce5cf: (low 4) the worker is told before the dialog opens (as a page not seen: it counts nothing while
  // one is up) and again once it is closed; (low 5) a frame or a gap is judged on its time without the dialog's
  const dialogs = []; let inDialog = 0, tellVis = null;
  ["alert", "confirm", "prompt"].forEach((n) => { try { const f = window[n]; if (typeof f !== "function") return;
    window[n] = function (...a) { const s0 = performance.now(); inDialog++; try { if (tellVis) tellVis(false); } catch { /* */ }
      try { return f.apply(window, a); } finally { inDialog = Math.max(0, inDialog - 1); dialogs.push([s0, performance.now()]); while (dialogs.length > 10) dialogs.shift();
        try { if (tellVis) tellVis(seen() && !inDialog); } catch { /* */ } } }; } catch { /* left as it is */ } });
  const dialogMs = (a, b) => dialogs.reduce((n, d) => n + Math.max(0, Math.min(b, d[1]) - Math.max(a, d[0])), 0);
  // the long frames (over 150 ms) of the last minute, with their scripts: what ran during a late heartbeat
  const lf = [];
  let lastFrame = 0, follow = 0;
  const send = (where, ms, scripts, more, fp) => {
    // one incident per 10 minutes; the page's own report right after the worker's (the same block, with where) is part of it
    const after = follow && Date.now() - follow < 120000;
    if (recent() && !after) return;
    follow = 0; mark();
    const frames = framesOf(scripts), tags = Object.assign({ kind: "hang", where, route: routeName(), build: build(), ms: String(Math.round(ms)), vis: seen() ? "seen" : "hidden" }, uiTags(), more || {});
    const st = scriptTag(scripts); if (st) tags.script = st;
    captureEvent({ level: "warning", message: "Page blocked", tags, ...(fp ? { fingerprint: fp } : {}),
      exception: { values: [{ type: "Error", value: "Page blocked", mechanism: { type: "hang", handled: true }, stacktrace: frames.length ? { frames } : undefined }] } });
  };
  // (after) a long frame, with its scripts, when the page was seen from its start
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      if (e.duration > 150) { lf.push({ t: e.startTime, end: e.startTime + e.duration, scripts: [].concat(e.scripts || []), e }); while (lf.length > 30) lf.shift(); }
      const dl = e.duration > LONG_MS ? dialogMs(e.startTime, e.startTime + e.duration) : 0;
      if (e.duration - dl > LONG_MS && seenSince(e.startTime)) {
        lastFrame = Date.now(); const t = Object.assign(frameTags([e], dialogs.slice()), foreignOf(document)), own = ownIn(e, window.FinComNav && window.FinComNav.runs);
        if (own) t.own_ms = own;
        send("frame", e.duration - dl, e.scripts, t);
      } else if (e.duration > LONG_MS && dl) lastFrame = Date.now();
    })).observe({ type: "long-animation-frame", buffered: false });
  } catch { /* a browser without it: the heartbeat */ }
  // the computer slept: the worker says so (its own clock came late), or the wall clock moved on more than this page's
  // own clock (a Mac's stops while asleep)
  let beat = performance.now(), wall = Date.now(), sleptAt = 0;
  document.addEventListener("visibilitychange", () => {
    const now = performance.now();
    if (seen()) { shownAt = now; beat = now; wall = Date.now(); } else hidAt = now;
    if (tellNow) tellNow();
  });
  setInterval(() => {
    const now = performance.now(), gap = now - beat, from = beat, w = Date.now(), late = w - wall - gap > 1000; beat = now; wall = w;
    // (a moment later than the frame's own report, so a frame reported is not reported again); a gap over a minute is a
    // computer that slept (the worker tells a page truly stuck that long, while it is stuck)
    if (gap > LATE_MS && gap < SLEPT_MS && !late && seenSince(from)) setTimeout(() => {
      if (Date.now() - lastFrame <= 3000 || Date.now() - sleptAt < gap + 2500) return;
      const scripts = [], es = []; let n = 0;
      lf.forEach((f) => { if (f.end > from && f.t < now) { n++; scripts.push(...f.scripts); es.push(f.e); } });
      const dl = dialogMs(from, now);
      if (timersHeld({ frames: n, seen: seenSince(from), focused: focusedSince(from) }) || gap - dl <= LATE_MS) return;
      // review low 7: what is on the page that the app did not put there, as in a frame's report
      send("heartbeat", gap - dl, scripts, Object.assign({ frames: String(n) }, n ? frameTags(es, dialogs.slice()) : {}, foreignOf(document)));
    }, 300);
  }, 1000);
  // next-fix-reports-freeze (the owner, 12-Dec-2026: "Page got freeze" on Reports, no Sentry event): a page drawn again
  // and again by itself (LK.autoFresh and Reports asking each other, about 37 whole drawings a second) holds the computer
  // with no long frame and the heartbeat on time. The drawings (render, app/src/store.js window.__fcDraws): LOOP_PER_S or
  // more a second (or 2 or more a second taking half the time or more: a slow drawing on a slow computer), LOOP_S seconds
  // running, the page seen, no one pressing, typing, scrolling, dropping or pasting: one warning, where loop, grouped in
  // Sentry by its page (fingerprint hang, loop, route: server/_shared/sentry-scrub.js)
  let dN = -1, dMs = 0, dAt = performance.now(), inputAt = -1e9, loopS = 0, loopN = 0, loopMs = 0;
  ["pointerdown", "keydown", "wheel", "touchstart", "drop", "change", "input", "paste"].forEach((t) => document.addEventListener(t, () => { inputAt = performance.now(); }, { capture: true, passive: true }));
  setInterval(() => {
    const d = window.__fcDraws, now = performance.now(), s = (now - dAt) / 1000; if (!d) return;
    const n = dN < 0 ? 0 : d.n - dN, ms = d.ms - dMs; dN = d.n; dMs = d.ms; dAt = now;
    const busy = s > 0 ? ms / (s * 1000) : 0;
    if (s > 0 && (n / s >= LOOP_PER_S || (n / s >= 2 && busy >= 0.5)) && seen() && !inDialog && now - inputAt > 2000) { loopS += s; loopN += n; loopMs += ms; } else { loopS = 0; loopN = 0; loopMs = 0; }
    if (loopS >= LOOP_S) { const r = routeName(); send("loop", loopS * 1000, [], { draws_s: String(Math.min(9999, Math.round(loopN / loopS))), draw_ms: String(Math.round(loopMs)) }, ["hang", "loop", r]); loopS = 0; loopN = 0; loopMs = 0; }
  }, 1000);
  // (during) the worker
  try {
    const m = /^https:\/\/([^@]+)@([^/]+)\/(\d+)$/.exec(dsn);
    if (!m || typeof Worker !== "function" || typeof Blob !== "function") return;
    const url = "https://" + m[2] + "/api/" + m[3] + "/envelope/?sentry_version=7&sentry_key=" + m[1];
    const w = new Worker(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })));
    let tmpl = "", key = "";
    const tell = () => {
      const r = routeName(), u = uiTags(), k = r + "|" + (u.last_ui || "") + "|" + Math.floor((Number(u.ui_s) || 0) / 60);
      if (k !== key || !tmpl) {
        key = k;
        const e = scrubEvent({ type: "event", platform: "javascript", level: "warning", release, user, message: "Page blocked",
          tags: Object.assign({ kind: "hang", where: "stall", route: r, build: build(), ms: "0", vis: "seen" }, u),
          exception: { values: [{ type: "Error", value: "Page blocked", mechanism: { type: "hang", handled: true } }] },
          request: { url: location.href, headers: { "User-Agent": navigator.userAgent } } });
        tmpl = e && e.tags ? JSON.stringify(e) : "";
      }
      let sent = 0; try { sent = Number(sessionStorage.getItem(KEY)) || 0; } catch { /* */ }
      w.postMessage({ ev: tmpl, url, sent, vis: seen() && !inDialog });
    };
    tellNow = tell; tellVis = (v) => w.postMessage({ vis: v });
    // the worker says when it sent: this tab's incident (the page's report after it is the same one)
    w.onmessage = (m2) => { const d = m2.data || {}, t = Number(d.sentAt) || 0; if (d.slept) sleptAt = Number(d.slept) || Date.now(); if (t) { mark(t); follow = Date.now(); } };
    tell(); setInterval(tell, 1000);
    window.addEventListener("pagehide", () => { try { w.terminate(); } catch { /* */ } });
  } catch { /* no worker: the reports after the block only */ }
}
