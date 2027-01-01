// first of all: a screen's file replaced by a publish while this tab was open reloads FinCom once (src/staleChunk.js)
import { staleReload } from "./staleChunk.js";
// the computers' labels and the scrub of the bridge's and the cloud's words, there before anything is drawn (next-fix-no-names)
import "./lib/pcName.js";
// FinCom's cloud slow, down or busy: plain words, tried again by itself, one quiet banner (lib/cloudNet.js). Every request to
// the cloud goes through it from the first one: it waits for that file (fetched at once, its own small file: the first file
// is at its size budget); any other request goes straight on
{ const f0 = window.fetch.bind(window), cn = import("./lib/cloudNet.js").then((m) => m.start(f0), () => null);
  window.fetch = function (u, o) { return typeof u === "string" && /\/(rest|auth|functions|storage)\/v1\//.test(u) ? cn.then((cf) => (cf || f0)(u, o)) : f0(u, o); }; }
import { createRoot } from "react-dom/client";
// Arc's typefaces, bundled with the app (no font is fetched from elsewhere): Inter for text, Geist for headings
import "@fontsource-variable/inter";
import "@fontsource-variable/geist";
import "./styles/index.css";
import "./lib/localVars.css";
import "./parts/dismiss.js";
import App from "./App.jsx";
import { adopt } from "./store.js";
import { createElement, useSyncExternalStore } from "react";
import * as ReactAll from "react";
// next-fix-books-crash (the owner, 25-Oct-2026: TDS, GST, MIS "crashing", then "took too long"): whether React is drawing
// a component at this moment (its hooks are live only then). A render React schedules itself (a screen's file arriving, a
// component's own state) does not go through drawReact's memoScope; perRender and Books.lines (src/js/01, 04) ask this to
// keep the figures for that drawing too (reactScope), not work out the TDS rows from every entry for each part asking
const reactInternals = ReactAll.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
window.__fincomReactRendering = () => { const h = reactInternals && reactInternals.H; return !!h && h.useState !== h.useEffect; };
import Guard from "./Guard.jsx";
import { subscribe, snapshot } from "./store.js";
import { flushSync } from "react-dom";
import { watchFresh } from "./fresh.js";
import { preloadScreens, lineSlow } from "./screens/lazy.js";
import "./nav.js";
// the phone app's native part (Capacitor), fetched only inside the app (native.jsx)
import { isNative } from "./native.jsx";
// every tab row keeps its tab over a Refresh (…?t= in the address; parts/tabKeep.js)
import "./parts/tabKeep.js";
// calls (stage 1, 23-Oct-2026): the way in only; the call screen is its own file, fetched when a call is opened
import { guestLink, startGuest, joinHash, memberHere, takeJoin } from "./calls/launch.js";
// t70: FinCom's corrections of a TDS return (the corrected Excel brought back), read by TDS.allRowsNow (src/js/09)
import "./lib/tdsEdit.js";
// the decision on each line of 2B reconciliation, one store (ITCDec; the old remarks and follow-up decisions read into it)
import "./lib/itcSync.js";
import { guardGst, gstPaused } from "./lib/gstWait.js";
// next-gstr1-excel: FinCom's GSTR-1 corrections (an Excel brought back) laid over GSTR.toJson and 3B's 3.1 (wraps them).
// Its own file (the first file is at its size budget), fetched at once; the GST screen imports it too
// (next-zero-exceptions, size: next-itc-simple's credit of GSTR-3B table 4, lib/itcFinal.js, wrapping GSTR.threeBm first,
// comes in the same file, imported by gstr1Fix.js; the page is drawn again once it is in, as the 3B shown elsewhere, MIS
// say, is worked out on every draw: perRender)
// (next-speed-worker: the GST engine as the page has it with both wraps on, so a function of it replaced later keeps the
// engine's work on the page: src/js/06-audit.js Engine.pure)
// (next-zero-exceptions, third review M1) until it is in, no 3B is worked out at all (lib/gstWait.js); the file failing even
// after FinCom's one refresh: reported, a banner, GST figures paused
guardGst(typeof GSTR === "object" ? GSTR : null);
import("./lib/gstr1Fix.js").then(() => { try { if (typeof Engine === "object" && typeof GSTR === "object") Engine.keep(GSTR, "GSTR"); } catch (e) { /* the worker is not used */ }
  try { if (typeof S === "object" && S.books) render(); } catch (e) { /* drawn later */ } }).catch((e) => { if (!staleReload(e, true)) gstPaused(e); });
// next-tax-use: the live tax rules for the checks' warnings (TaxRates; built-in values until they are in)
import("./lib/taxRates.js").catch(() => { /* the checks keep the built-in values */ });
// next-24q-ready: the payroll read for the 24Q pages and TCloud.load (PayLoad, src/lib/payLoad.js)
import "./lib/payLoad.js";
// ux wave 2: the posting bridge off for 3 minutes, said before a posting is queued (Bridge.post asks FCOffAsk)
import "./lib/bridgeOff.js";
// next-fix-bankswitch: a receipt's sales invoice (matchSalesInvoice, src/js/21) found without trying every two invoices
import "./lib/salesMatch.js";
import { learntPos } from "./lib/gstFixLearn.js";
// next-fix-audit-bank: the bank lines' checks (balances, links to bills and invoices, accounts): src/js/22-bank-guards.js
import "./lib/bankGuards.js";
// Post automatically: who approved and how, the run, the bell (lib/autopostBoot.js; the rules load when needed)
import { installAutopost } from "./lib/autopostBoot.js";
// the registers' and reconciliations' engine, loaded the first time it is needed (registersLoad, src/js/82-registers.js)
// fast-firstopen: a client's books new to this browser, brought in newest year first (lib/firstOpen.js; TCloud.load)
window.loadFirstOpen = () => import("./lib/firstOpen.js");
// next-fix-client-open-freeze: how each ledger of a client's books is used (LedMaster.usage), worked out 8,000 entries a
// task while the books open (openBooksNow, src/js/18): the same figures as at once, or 0 when the books, their entries or
// ledger map changed meanwhile (worked out at once there)
window.usageSoon = async (b) => {
  const V = b.vouchers, m = b.map, u = {};
  // (a tab in the background: its timers wait a second or more each; worked out at once there)
  if (!V || !V.length || !m || document.hidden) return 0;
  try { for (let i = 0; i < V.length; i += 8000) { await new Promise((ok) => setTimeout(ok, 0)); if (S.books !== b) return 0; LedMaster.usage(b, u, i, i + 8000); } } catch (e) { return 0; }
  return b.vouchers === V && b.map === m && u;
};
// ux wave 3, speed: a client's books read from this browser's store in parts by a small worker (lib/booksRead.js)
import { installBooksRead } from "./lib/booksRead.js";
try { installBooksRead(); } catch (e) { /* read here as before */ }
// next-size-room: the parts of the program seldom used, each fetched the first time it is needed (lib/rareParts.js)
import "./lib/rareParts.js";
// next-split-years: a client's earlier-years company joined into its books (TCloud.load, src/js/49), only for such a client
window.loadSplit = () => import("./lib/splitBooks.js");
// next-bank-overlap: an upload's overlap with the statements already here (src/js/96, with the Bank screen too)
window.loadBankOverlap = () => import("./lib/bankOverlap.js").catch((e) => { staleReload(e, true); throw e; });
// 28-Oct-2026 (the owner: "anyone can upload XML or JSON"): a Tally JSON export, a zip of Tally files, an Excel file chosen on
// Books > From Tally, opened by its own module (lib/tallyJson.js; tallyFiles, src/js/23) only when such a file is chosen
window.loadTallyJson = () => import("./lib/tallyJson.js").catch((e) => { staleReload(e, true); throw e; });
// the bridge follows the FinCom login using it (migration 115; TCloud.autoOwn)
window.loadBridgeFollow = () => import("./lib/bridgeFollow.js");
// next-fix-no-names: the computers' labels ("This computer", "Computer 2"): every page, toast and box says a computer by
// its label, never its name (src/js/49 tallyPcLabel, pcScrub); its own small file, fetched once the first page is drawn
window.loadPcs = () => import("./lib/pcLabels.js");
// next-size-room: a screen's own part of the program, for an action asked for before that screen's file is in (withPart,
// src/js/82): GSTR-9 and 9C (with the 9C screen, for its PDF), the MIS pack, Post to Tally's settling (postPart, src/js/59),
// the printed sales invoice
// (q: quietly, for a job behind the page, MIS.runSoon: a failed fetch is said to it, the page not reloaded)
// (next-fix-asst-hang3) this page's build, for a part of the program that cannot come (partGone, src/js/41: build.json's)
window.__fincomBuild = __BUILD_ID__;
window.loadPart = (k, q) => (k === "gst9" ? import("./screens/gst/Annual.jsx") : k === "mis" ? import("../../src/js/18-mis-pack.js") : k === "post" ? import("../../src/js/59-post-owner.js") : k === "notintally" ? import("../../src/js/96-not-in-tally.js") : k === "bankdecide" ? import("../../src/js/96-bank-decide.js") : k === "blob" ? import("../../src/js/96-books-blob.js") : k === "slices" ? import("./lib/jsonSlices.js") : import("../../src/js/26-sales-invoice.js")).catch((e) => { if (!q) staleReload(e, true); throw e; });
// (review 5) FinCom's posting decisions (src/js/96-bank-decide.js), out of legacy.js: fetched quietly once the page is up
// (every caller still waits for it: loadPart("bankdecide"))
// (next-fix-asst-hang2: with BookSync.lazy and lib/autoMasters.js below, in the one timer)
setTimeout(() => { try { loadPart("bankdecide", true).catch(() => {}); BookSync.lazy(); } catch (e) { /* asked for again when needed */ } import("./lib/autoMasters.js").catch(() => {}); }, 0);
// next-fix-asst-hang: the older way of sending a client's books (one blob, src/js/96-books-blob.js), out of legacy.js the
// same way (BookSync.push / pull wait for it: BookSync.blob), and the books read as text a slice at a time for the pass that
// sends a client's changes (lib/jsonSlices.js: its BookSync.openWorkParts in place of src/js/41's). next-fix-asst-hang2: both
// through BookSync.lazy (src/js/41): each tried again once, and a file gone for good (FinCom updated since this tab opened)
// said with a reload and told to Sentry, not left to a silent fallback (the whole books read in one task)
// next-fix-auto-masters: the client's ledger list asked of the bridge again by itself (lib/autoMasters.js), once the page is up
// (fetched in the timer above)
window.loadRegisters = () => import("./lib/registers.js").catch((e) => { staleReload(e, true); throw e; });
// "Show FinCom the columns" (lib/bankLayout.js): loaded when a PDF statement is uploaded (readStatement, src/js/21)
// the IFSC check's list of real branches (app/src/lib/ifsc.js), fetched once the Bank page opens
window.loadIfsc = () => import("./lib/ifsc.js").then((m) => m.Ifsc.ready()).catch((e) => { staleReload(e, true); throw e; });
window.loadBankLayout = () => import("./lib/bankLayout.js").then((m) => m.BankLayout).catch((e) => { staleReload(e, true); throw e; });
// next-legacy-room: the bill reader (src/js/01-reading-bills.js), loaded the first time a bill is read (readerLoad, src/js/82).
// Not refreshed by itself when it cannot come: bills waiting in the reading queue would be lost; the bill says why instead
window.loadReader = () => import("../../src/js/01-reading-bills.js");
// a read bill's fields a person changed or confirmed, as labelled examples (billMemLearn, src/js/01): sent by the bank's
// sender (lib/learnLoop.js: one write, waits and retries), in lib/bankCard.js's chunk, fetched only then
window.mlRecord = (list) => import("./lib/bankCard.js").then((m) => m.record(list)).catch(() => {});
// next-bulkfix-1229 (prevention at the source): the place of supply people set for a party with no GSTIN on GST › What to
// fix, for FinCom's own new sales of that party (src/js/25 isInterState: IGST or CGST + SGST), only when FinCom is 98%
// sure and the owner's switch is on (lib/gstFixLearn.js learntPos); worked out once per change of the corrections
let LPOS = { f: null, by: null };
window.gstLearntPos = (party, co) => {
  const b = typeof S === "object" && S ? S.books : null; // eslint-disable-line no-undef
  if (!b || !b.gstPosFix || !party || !co || (b.cid && co.id && b.cid !== co.id)) return "";
  if (LPOS.f !== b.gstPosFix) LPOS = { f: b.gstPosFix, by: new Map((b.vouchers || []).filter((v) => b.gstPosFix[v.id]).map((v) => [v.id, v])) };
  return learntPos(b.gstPosFix, LPOS.by, party, co);
};
// ROUND 99: the financial statements' Excel and PDF (src/lib/finExport.js, FinSt with it), loaded the first time they
// are asked for. Until then FinXlsx / FinPdf load it and pass the call on; the PDF's window is opened at once (a pop-up
// opened after a wait is blocked) and filled when the module is in. A module that cannot be loaded rejects with
// e.finLoad (the page then says so; the PDF's empty window is closed)
window.loadFinExport = () => import("./lib/finExport.js").catch((e) => { staleReload(e, true); const x = e instanceof Error ? e : new Error(String(e)); x.finLoad = true; throw x; });
if (!window.FinXlsx) window.FinXlsx = { download: (fy, o) => window.loadFinExport().then((m) => m.FinXlsx.download(fy, o)), make: (fy, o) => window.loadFinExport().then((m) => m.FinXlsx.make(fy, o)) };
if (!window.FinPdf) window.FinPdf = { open: (fy, o) => { const w = window.open("", "_blank"); return window.loadFinExport().then((m) => m.FinPdf.open(fy, o, w), (e) => { try { if (w) w.close(); } catch (x) { /* */ } throw e; }); } };
// calm motion (src/arc/lib/calm-motion.js): every animation in the app takes Motion's reduced path
import { MotionConfig } from "motion/react";

// a screen as plain HTML, for printing (the GSTR-9C PDF is printed from its screen: gst9PackHtml in src/js/08). The screen
// puts itself in FinComReact.printable when its file comes (gst/Annual.jsx), so it is not in this first file
window.FinComReact.markup = (name, props) => {
  const el = document.createElement("div"), root = createRoot(el);
  flushSync(() => root.render(createElement(window.FinComReact.printable[name], props || {})));
  const html = el.innerHTML; root.unmount(); return html;
};

// the one guard around the whole app (each part has its own inside): an error none of them caught shows a note, is
// reported (staging only, src/sentry.js), and the next redraw tries again
function Root() {
  const v = useSyncExternalStore(subscribe, snapshot);
  return <MotionConfig reducedMotion="always"><Guard name="the app" v={v}><App /></Guard></MotionConfig>;
}

function registerWorker() {
  try {
    // the phone app carries its own files (native.jsx): no worker there
    if (!("serviceWorker" in navigator) || location.protocol === "file:" || isNative()) return;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    let asked = null; try { asked = localStorage.getItem("fincom.sw"); } catch (e) { /* storage blocked */ }
    if (asked === "off" || (local && asked !== "on")) return;
    // 27-Oct-2026 (the blank page on Safari): a new build's worker waits (sw/sw.js, install) until a page of its build
    // has drawn FinCom; this page has (registerWorker runs after the first page), so a waiting worker of this build is
    // asked to take over now, and one still installing once it is ready. A worker of another build is never asked here
    const takeOver = (w) => { try { if (w && typeof __BUILD_ID__ !== "undefined") w.postMessage({ type: "fincom:take-over", build: __BUILD_ID__ }); } catch (e) { /* it takes over when no page is open */ } };
    const watchNew = (r) => {
      if (!r) return;
      takeOver(r.waiting);
      const follow = (w) => { if (w) w.addEventListener("statechange", () => { if (w.state === "installed") takeOver(w); }); };
      follow(r.installing);
      r.addEventListener("updatefound", () => follow(r.installing));
    };
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).then(watchNew, () => {});
    // round 73 B: the worker keeps only what the first page needs when it is installed; the rest of this build's files
    // once it is ready and the computer is idle again (sw/sw.js, "fincom:keep-rest")
    // speed round: not on a slow line (lineSlow, screens/lazy.js): there each file is kept when it is first used
    navigator.serviceWorker.ready.then((r) => idle(() => { try { if (r.active && !lineSlow()) r.active.postMessage("fincom:keep-rest"); } catch (e) { /* kept when first used */ } }, 10000)).catch(() => {});
  } catch (e) { /* never in the way of the page */ }
}
const idle = (f, t) => (typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: t }) : setTimeout(f, Math.min(t, 1500)));
// round 73 B: the first page on screen (the frame drawn before the program gone: boot.js), or 10 s at most. What is not
// needed for it (error reports, the other screens' files, the service worker) waits for it, then for an idle moment: an
// idle moment came before React had drawn the page, and those files were fetched and run while it was being drawn
const firstPage = new Promise((ok) => {
  const t0 = Date.now(), look = () => (!document.querySelector("[data-boot-part]") || Date.now() - t0 > 10000 ? ok() : setTimeout(look, 100));
  look();
});
const afterFirstPage = (f, t) => firstPage.then(() => idle(f, t));

function start() {
  // next-timings: the time each kind of request to the cloud takes from here, and each opening of a client's books
  // (lib/timings.js, its own file: it watches the books at once and starts the rest a few seconds after the first page)
  import("./lib/timings.js").then((m) => m.boot(), () => {});
  // error reports to Sentry: in a test build only (never in a live build: the import is dropped), and src/sentry.js
  // starts only on staging.fincom.live (docs/sentry.md)
  // stability batch 2: loaded once the page is drawn and the computer is idle (it was 35 KB on the way of the first open);
  // an error before then is kept (window.__fincomEarly, below) and reported when it starts
  if (import.meta.env.MODE === "test" && __FINCOM_SENTRY__) {
    const early = window.__fincomEarly = [];
    // 18-Oct-2026: the steps of Books › From Tally as breadcrumbs (tallyCrumb, src/js/23), kept until Sentry starts
    const crumbs = window.__fincomCrumbsEarly = [];
    window.__fincomCrumb = (category, step, data) => { if (crumbs.length < 30) crumbs.push({ category, step, data, timestamp: Date.now() / 1000 }); };
    // 19-Oct-2026 (round 90): the tag of a screen's file that did not come (src/staleChunk.js), kept the same way
    const tags = window.__fincomTagsEarly = [];
    window.__fincomTag = (k, v) => { if (tags.length < 10) tags.push([k, v]); };
    const keep = (e) => { if (early.length < 10) early.push(e && (e.reason || e.error) ? (e.reason || e.error) : e); };
    window.addEventListener("error", keep); window.addEventListener("unhandledrejection", keep);
    afterFirstPage(() => import("./sentry.js").then((m) => { window.removeEventListener("error", keep); window.removeEventListener("unhandledrejection", keep); m.start(); }).catch(() => {}), 3000);
  }
  adopt();
  try { installAutopost(); } catch (e) { /* never in the way of the page */ }
  // next-fix-firmmerge: the firm record and a client's setup saved as a patch, merged on the server (lib/firmMerge.js; until
  // it is in, and where the server lacks record_merge, the old save)
  import("./lib/firmMerge.js").then((m) => m.install()).catch(() => {});
  createRoot(document.getElementById("react-root")).render(<Root />);
  watchFresh();
  // the other screens' files (screens/lazy.js), fetched once the first page is up. next-speed-2 (the speed plan, #10): and
  // someone is signed in (signInNeeded, src/js/27: looked at every 2 s), so they never share the sign-in page's line
  const signedIn = (f) => { let wait = true; try { wait = typeof signInNeeded === "function" && signInNeeded(); } catch (e) { wait = false; } if (wait) setTimeout(() => signedIn(f), 2000); else f(); };
  afterFirstPage(() => signedIn(() => idle(preloadScreens, 1200)), 1200);
  // stability batch 4: the service worker (sw/sw.js) keeps the app's own files on this computer: instant second opens,
  // FinCom without a line. On the site only (staging.fincom.live, the live site); on a test's local server only when
  // asked for (localStorage "fincom.sw" = "on"), so the tests see the network as before
  afterFirstPage(registerWorker, 4000);
  // the line going and coming back: said in the sidebar's quiet line at once ("No internet · work kept on this computer")
  const redrawNow = () => { try { if (window.S && S.firm && typeof window.render === "function") window.render(); } catch (e) { /* the next drawing shows it */ } };
  window.addEventListener("online", redrawNow); window.addEventListener("offline", redrawNow);
  // t70: a <details> menu (.bk-menu-list, right-aligned to its button) whose button sits near the left edge opened past
  // the window's left side (the Post page's More with the narrower sidebar): when opened, it is kept inside the window
  document.addEventListener("toggle", (ev) => {
    const d = ev.target;
    if (!d || d.tagName !== "DETAILS" || !d.open) return;
    const m = d.querySelector(":scope > .bk-menu-list");
    if (!m) return;
    m.style.left = ""; m.style.right = "";
    const r = m.getBoundingClientRect();
    if (r.left < 8) { m.style.left = "0"; m.style.right = "auto"; }
    else if (r.right > window.innerWidth - 8) { m.style.right = "0"; m.style.left = "auto"; }
  }, true);
}

// an old browser was told it is not supported (public/oldcheck.js): nothing more is started. 17-Oct-2026: nor on a page
// that index.html's build check is swapping for a newer build; and on the service worker's kept copy of the page
// (data-boot-kept, sw/sw.js: the line was too slow to bring the page), not before that check has answered (6 s at most),
// so an older build is never drawn and then replaced
// a guest's call link (#join=…): the guest's page alone, FinCom itself is not started (no sign-in)
// next-calls-meet (23-Oct-2026): a meeting's link (#/join/<code>) or the join page (#/join): the guest's page for someone
// not signed in here; a signed-in member gets FinCom with the meeting's lobby over Meetings
const guestPage = !window.__fincomOld && !window.__fincomSwapping && (guestLink() || (joinHash() && !memberHere()));
// tally-connect W3: the bridge's one-time download link (#/get-bridge?t=…): the download alone, no sign-in
const getBridge = !window.__fincomOld && /^#\/get-bridge\b/.test(String(location.hash || ""));
if (getBridge) import("./screens/GetBridge.jsx").then((m) => m.mountGetBridge());
else if (guestPage) startGuest().catch((e) => { try { document.body.textContent = "The call could not be opened: " + e.message; } catch (x) { /* */ } });
else if (!window.__fincomOld && !window.__fincomSwapping) {
  takeJoin();
  const check = document.documentElement.hasAttribute("data-boot-kept") && window.__fincomBootCheck;
  // 24-Oct-2026: legacy.js did not load (public/oldcheck.js): the app does not start (the page is being refreshed, or
  // says so)
  const go = () => (window.__fincomLegacy ? window.__fincomLegacy.then((ok) => { if (ok) start(); }) : start());
  if (!check) go();
  else Promise.race([check, new Promise((ok) => setTimeout(() => ok(false), 6000))]).then((swapping) => { if (!swapping && !window.__fincomSwapping) go(); }, go);
}
