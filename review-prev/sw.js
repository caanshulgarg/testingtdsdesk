// FinCom's service worker (stability batch 4): the app's own files kept on this computer, so a second open is instant
// and FinCom opens without a line. Built by vite.config.js (fincom-sw) with this build's id and file list.
// Rules (the owner's, 11-Oct-2026):
//  - never an outdated app after a release: the page itself (index.html) always comes from the network first (past
//    every cache, with a short wait), and only from here when there is no line; every other file has its build's hash
//    in its name or address, so a new build's files are new files. A new build's worker takes over once a page of its
//    build has drawn FinCom (27-Oct-2026: never while a page is loading; install below) and drops the old build's files; the open page says "A newer FinCom is out. Reload" (fresh.js);
//  - only FinCom's own code, styles and fonts are kept: nothing from Supabase (the firm's data), the bridge, Sentry or
//    any other address goes through here at all; build.json is always the network's;
//  - on sign-out the page clears the files kept after the first open (fincom-files:…) as well (src/js/27).
const VERSION = "mx4an8yz-ee68c3";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=8e7d70e2d5a1","./guard.js","./oldcheck.js","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/index-zN9skWos.css","./assets/index-DEanS0Xc.js"];
const REST = ["./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/Books-B1phg4vK.css","./assets/Gst-BmwLksAm.css","./assets/PreFile-9aro94VK.css","./assets/CommitBox-CTR7p3G0.css","./assets/DateBox-CsWtcb4G.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/newlook-DLg3nk8r.css","./assets/returns-CtH_iqK_.css","./assets/NoticeLine-CtNx_YJY.css","./assets/TallyCompanies-CgPljf3Y.css","./assets/Settings-D06NQ7oZ.css","./assets/Tally-BoZaVUOf.css","./assets/ColsPick-BWt3VUIa.css","./assets/daily-Brfl8Cid.css","./assets/LinkStatus-IvmP9XTX.css","./assets/Bank-DsK3uoeJ.css","./assets/Integrations-C1RPLvE9.css","./assets/calendar-BYhs-OP_.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/MyMis-CEycmWma.css","./assets/Corporate-B-2qbAGV.css","./assets/Payroll-BO4BpaIP.css","./assets/ITR-BOgw_-aQ.css","./assets/FinComBooks-CnqgcSM1.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/AiMap-B8Xrao83.css","./assets/firstOpen-B-pyfd2U.js","./assets/splitBooks-B5uyniwB.js","./assets/tallyJson-B5JyoQQQ.js","./assets/bridgeFollow-D3h2H9AY.js","./assets/registers-C4Fx8Llp.js","./assets/01-reading-bills-CqbM0gV-.js","./assets/timings-BR_dDCAp.js","./assets/sentry-D_Ha_ACV.js","./assets/Assistant-C2OTgd7L.js","./assets/Announce-RmVVc_jP.js","./assets/FirmSetup-BhT6LNIf.js","./assets/Shell-u3SvtFSB.js","./assets/prefetchBuild-DK9tQBkk.js","./assets/MeetCard-DMiWPMb8.js","./assets/knock-BDPChYFo.js","./assets/realtime-DUYArwig.js","./assets/api-Bg8s4KSN.js","./assets/autopost-g-FWo5sz.js","./assets/yourData-lGRWSH4F.js","./assets/Purchase-DD0IZ1vM.js","./assets/Books-BOCiKw_s.js","./assets/18-mis-pack-DROquQRN.js","./assets/chevron-down-DCAjsD6-.js","./assets/Gst-BLYTBRRp.js","./assets/gstr1Fix-DCEw9oeM.js","./assets/Annual-DRHd0fDU.js","./assets/download-BRVhNYUJ.js","./assets/PreFile-CWsZim8K.js","./assets/bankOverlap-Dvydy2w7.js","./assets/tallyConnect-B8nzHvxo.js","./assets/99-screen-parts-DEtnjOQj.js","./assets/ownBridge-V-BnFUlF.js","./assets/tallyPort-CwxMEAN9.js","./assets/CommitBox-Bslo1rng.js","./assets/DateBox-EFRMbLUQ.js","./assets/59-post-owner-Bsx0zbsN.js","./assets/96-not-in-tally-hqkraRAO.js","./assets/26-sales-invoice-DL0RJbJs.js","./assets/42-vendor-recon-aF6FaMEC.js","./assets/aiColumns-BjmWfWBP.js","./assets/finExport-aPHd2Ky8.js","./assets/88-fin-recon-DUvmussy.js","./assets/AssistantVoice-DGEy7kuh.js","./assets/plus-CYfNdPwf.js","./assets/info-BCMj8tyT.js","./assets/NoDeviceNote-CDZleQvV.js","./assets/undo-2-jjYglicC.js","./assets/DetailDrawer-zGm-h2fu.js","./assets/LogoPick-BwipRBGG.js","./assets/97-postto-link-BH5iHbh4.js","./assets/98-link-record-BqlSLBKe.js","./assets/98-post-register-BjewzNvU.js","./assets/Answer-D8ttzZ2_.js","./assets/ColHead-C4gXPyR6.js","./assets/ChipBar-LcmPYmVU.js","./assets/AdvOptIn-C3_HVa68.js","./assets/FiledCompare-DQYzXQK3.js","./assets/FileApi-Bp_haWdc.js","./assets/behind-CWJvzF2M.js","./assets/Confirm-BZl29Q8a.js","./assets/PyBs-kl7GP-0w.js","./assets/NoticeLine-BndkutJX.js","./assets/TallyCompanies-C4Z2IVpY.js","./assets/Settings-CBpxQni-.js","./assets/GstApiCard-BJqKFn3O.js","./assets/VendorRecon-Bg4Pqxfn.js","./assets/SheetPanel-CKZ5Tho7.js","./assets/AutoPostSettings-Sdjr-WAv.js","./assets/Tally-C1U3GV-G.js","./assets/BankSettings-CdK0UlaJ.js","./assets/Parties-yvb5lgaD.js","./assets/GstApiAll-CPdj9-ZX.js","./assets/firmNeeds-DdGhG6pH.js","./assets/ColsPick-Cg-Cvxeg.js","./assets/NeedAction-BChpyobC.js","./assets/use-today-D03AFwYU.js","./assets/chevron-right-G4dX9BpK.js","./assets/check-C0quJJ5j.js","./assets/LedgerBox-DDlpjeNl.js","./assets/Done-ChYW_oH0.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/daily-BdK1T38F.js","./assets/trash-DHwRPDuA.js","./assets/LinkStatus-B7aUOA06.js","./assets/tallyTell-BX0zvFRp.js","./assets/Bank-CSKwN_L-.js","./assets/BankChecks-CaFtdlkS.js","./assets/OldPosted-CYVQlJie.js","./assets/words-yUKYZEMD.js","./assets/Sales-Bb1nkHBz.js","./assets/Post-C6jkO5jI.js","./assets/Help-CXYjBTze.js","./assets/Txn-erA-tXHC.js","./assets/Compliance-BTlX4d8Y.js","./assets/AddClient--toU036B.js","./assets/Integrations-DLepfqDI.js","./assets/arrow-left-s-xjR1_V.js","./assets/Meetings-YPyqfz1R.js","./assets/GateBanner-Csa1wxI5.js","./assets/DailyCheck-DrWqZfeL.js","./assets/scroll-text-RZv5ROkR.js","./assets/MailForm-PSBGo-dv.js","./assets/Bank-DnLdvvXG.js","./assets/parts-Bjt3VNwp.js","./assets/Tally-CGnDLxVD.js","./assets/Due-CFeofkbv.js","./assets/LedgerDrop-BKwC_h1i.js","./assets/TallyPop-CCMkzF_W.js","./assets/HomeNeeds-BFHhQ90_.js","./assets/DashTds-IRrJhCSI.js","./assets/DashBank-D7JUZ0BH.js","./assets/CouponBox-DhLiy2zP.js","./assets/TwoStep-DV-FKCRG.js","./assets/authLink-CZhqtkki.js","./assets/ColFilterPop-CdIDOAFL.js","./assets/gzUpload-CNjVdeir.js","./assets/calendar-DYDUWfeU.js","./assets/payrollSheet-BiEpg5j3.js","./assets/AssistantUploads-CNVVjPrm.js","./assets/AssistantEntries-D7Gx2Ynx.js","./assets/asstEntries-n8llZ1FX.js","./assets/AssistantMis-PzuuNYtk.js","./assets/misdef-Bt2U1WUv.js","./assets/AssistantFs-DQpBL2tz.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-DkptTbZR.js","./assets/Entry-DG5n56r6.js","./assets/BillPdf-1IMhYx94.js","./assets/MyMis-DFZ2dwY-.js","./assets/Corporate-DxflM9uw.js","./assets/Payroll-CsZB7Zmj.js","./assets/payrollPost-Bg3HKXyq.js","./assets/again-EQoNK_sB.js","./assets/tpparts-Dc2xoSm7.js","./assets/ITR-Bv3wql6u.js","./assets/FinComBooks-CRcDGLxd.js","./assets/Reports-VR-SeQxt.js","./assets/reportsExport-D8uqAapi.js","./assets/Depr-BPEurcP3.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-_PJxndEu.js","./assets/itcExcel-DrT0qiWS.js","./assets/AiMap-DyGptmiS.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-KKbQ6y3J.js","./assets/misExport-DDnnpVxb.js","./assets/Aoc4-CJFqdHKT.js","./assets/engine-1672717ec4.js"];
const SCOPE = new URL(self.registration.scope).pathname;
const SHELL = "fincom-shell:" + SCOPE + ":" + VERSION, RUNTIME = "fincom-files:" + SCOPE;
const CODE = /\.(js|mjs|css|woff2?|wasm)$/;

// a file whose name or address carries its build's hash may come from the browser's cache (the page has just fetched it:
// not again over the line); the page and the two little scripts without a hash past it
const HASHED = (f) => /^\.\/assets\//.test(f) || /^\.\/legacy\.js\?v=/.test(f);
const ask = (f) => new Request(f, { cache: HASHED(f) ? "default" : "reload" });
// 24-Oct-2026 (Safari, right after a publish): each file kept on its own, and only a real answer (keepable); one file
// that does not come (a publish half way across GitHub's servers) no longer fails the whole install and leaves the older
// worker in charge. A file not kept now is fetched and kept when it is first used
// speed round (27-Oct-2026): the browser looks for a new worker at every open, so right after a publish the new worker was
// installed WHILE the page was still downloading the same files, and fetched them all a second time beside it (legacy.js,
// 600 KB, twice at once on the first open after each release; the owner: "it's too slow" on office Wi-Fi). Now the
// install takes only what the browser already holds (only-if-cached: never the line), and the page itself (5 KB); the rest
// of the first page's files is kept by keepRest below once the page is up and idle, or when first used
// 27-Oct-2026 (the owner's BLANK page on Safari after the speed build): that install took nothing from the line, so it
// was over in a few milliseconds, and skipWaiting() + clients.claim() put the new worker in charge WHILE the new build's
// first page was still loading through the previous worker. Safari stops a worker that is replaced, and the requests it
// was answering for the page (guard.js, the styles: they hold up the page's drawing and its scripts) never finished: a
// white page, no script ran, so no watch and no report. Now a new build's worker never takes over by itself while a page
// is open: it waits until a page of ITS build has drawn FinCom and asks ("fincom:take-over" with its build id,
// src/main.jsx), or, as browsers do anyway, until no FinCom page is open. A worker installed with no page in its charge
// (the first open here) still starts at once.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => Promise.all(FILES.map((f) => {
    const q = f === "./" ? ask(f) : new Request(f, { cache: "only-if-cached", mode: "same-origin" });
    return fetch(q).then((r) => (f === "./" ? r.ok && !r.redirected : keepable(r)) ? c.put(new Request(f), r) : null).catch(() => null);
  }))).then(() => { if (!self.registration.active) return self.skipWaiting(); }));
});
// the rest, one file after another (never in the way of the page's own requests); a file already kept is not fetched again
let keeping = null;
function keepRest() {
  return keeping || (keeping = caches.open(SHELL).then(async (c) => {
    for (const f of FILES.filter((x) => x !== "./").concat(REST)) {
      // round 90: a real script / style / font answer only (keepable, below); a broken kept copy is replaced
      try { const h = await caches.match(f, { ignoreVary: true }); if (!h || !good(h)) { const q = ask(f), r = await fetch(q); if (keepable(r)) await c.put(q, r); } } catch (e) { /* kept when it is first used */ }
    }
  }).finally(() => { keeping = null; }));
}
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith("fincom-shell:" + SCOPE + ":") && k !== SHELL) || k === RUNTIME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  if (e.data === "fincom:signed-out") e.waitUntil(caches.delete(RUNTIME));
  if (e.data === "fincom:keep-rest") e.waitUntil(keepRest());
  // a page of this build has drawn FinCom (its own requests are done): this worker may take over now (install, above)
  if (e.data && e.data.type === "fincom:take-over" && e.data.build === VERSION) e.waitUntil(self.skipWaiting());
});

// the page: the network first, past the browser's cache; this computer's copy only when there is no answer (or none in 4 s).
// 24-Oct-2026 (Sentry FINCOM-APP-STAGING-3 / -5, Mac Safari, right after a publish: "did not open in 20 s", the page the
// worker's kept copy, "error loading script legacy.js"): a page asked for by its build (?v=…, index.html's check found a
// newer build than the kept page) waited for the network with no end. When that one request hung, the kept page
// stayed on screen with its program held back (it was being swapped; in Safari its scripts' loads were cancelled by the
// swap), until Safari was quit. Now no wait is without an end, and a request that hangs is given up and asked again:
//  - the plain page: the network for 4 s; then, before the kept copy is handed back, build.json (2.5 s) says which build
//    is out: a kept copy of another build is never handed back while the line answers, the page is asked again instead;
//  - the page by its build: 6 s, then asked once more past every cache (10 s); the kept copy only when that fails too.
const wait = (ms) => new Promise((ok) => setTimeout(() => ok(null), ms));
function net(req, ms, cacheMode) {
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const p = fetch(req, ctl ? { cache: cacheMode, signal: ctl.signal } : { cache: cacheMode });
  return { p, stop: () => { try { if (ctl) ctl.abort(); } catch (e) { /* */ } }, within: () => Promise.race([p.catch(() => null), wait(ms)]) };
}
const keptBuild = (t) => { const m = /"fincom:opened"\)===\"([^"]+)\"/.exec(t || ""); return m ? m[1] : ""; };
async function serverBuild() {
  try {
    const r = await Promise.race([fetch("./build.json?t=" + Date.now(), { cache: "no-store" }), wait(2500)]);
    if (!r || !r.ok) return "";
    const j = await r.json();
    return (j && j.build) || "";
  } catch (e) { return ""; }
}
async function page(req) {
  const cache = await caches.open(SHELL);
  const keep = (r) => { if (r && r.ok && !r.redirected) cache.put("./", r.clone()).catch(() => {}); return r; };
  const want = new URL(req.url).searchParams.get("v");
  const first = net(req, want ? 6000 : 4000, "no-cache");
  let r = await first.within();
  if (r) return keep(r);
  const c = await cache.match("./").catch(() => null);
  const ct = c ? await c.clone().text().catch(() => "") : "", cb = keptBuild(ct);
  if (!want) {
    const sb = await serverBuild();
    if (c && (!sb || sb === cb)) { first.p.then(keep, () => {}); return kept(c, ct); }   // no line, or the kept one is current
  } else if (c && cb === want) { first.p.then(keep, () => {}); return kept(c, ct); }
  // the line answers but the page did not come: asked again past every cache
  first.stop();
  const again = net(req, 10000, "reload");
  r = await again.within();
  if (r) return keep(r);
  if (c) return kept(c, ct);
  return again.p;
}
// the kept copy is marked (data-boot-kept on <html>): its program waits for index.html's build check before it starts,
// so an older build is swapped before it is drawn (src/main.jsx)
async function kept(c, text) {
  try {
    const t = text || await c.clone().text();
    return new Response(t.replace("<html ", '<html data-boot-kept="" '), { status: c.status, statusText: c.statusText, headers: c.headers });
  } catch (e) { return c; }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(SCOPE)) return;   // Supabase, the bridge, Sentry: never here
  if (req.mode === "navigate") { e.respondWith(page(req)); return; }
  // 24-Oct-2026: a file the page asks for straight from the network (?fincom-net=…: legacy.js's second try, oldcheck.js)
  // is not answered here at all
  if (u.searchParams.has("fincom-net")) return;
  const rest = u.pathname.slice(SCOPE.length);
  // the two little scripts without a hash in their name: the network first, this computer's copy without a line
  // 27-Oct-2026: they hold up the page: this computer's copy first (little, below)
  if (rest === "guard.js" || rest === "oldcheck.js") { e.respondWith(little(req, e)); return; }
  // kept here: only files whose name or address carries their build's hash (assets/…, legacy.js?v=…)
  if (!((rest.startsWith("assets/") && CODE.test(rest)) || (rest === "legacy.js" && u.search))) return;
  e.respondWith(asset(req));
});

// 19-Oct-2026 (round 90: Safari's "Importing a module script failed" on the TDS page, the files all there, again after
// every reload): a kept copy is only ever a real answer of this site with a script, style or font in it.
//  - kept: an answer that is ok, "basic" (this site's own), not redirected, and a script / style / font by its type;
//  - a kept copy that is not ok, redirected or opaque (kept by an older worker, or broken) is passed over: the network's;
//  - the line dropped (a network error): asked once more past the browser's cache (cache: "reload") before giving up.
const KEEP = /(javascript|ecmascript|text\/css|font\/|application\/(x-)?font|woff|wasm)/i;
const good = (r) => !!r && r.ok && r.type === "basic" && !r.redirected;
const keepable = (r) => good(r) && KEEP.test(r.headers.get("Content-Type") || "");
// guard.js and oldcheck.js, the two little scripts without a hash: they hold up the reading of the page (guard.js in its
// head, oldcheck.js in its body), and asking the line for them first cost the owner's opens 3 s and 28 s on office Wi-Fi
// (client_timings 27-Oct-2026: open/dom 9.8 s and 34.8 s, every other file from here, one script waiting on the line).
// They change seldom and any build runs with either copy: this computer's copy at once, the line's asked meanwhile and
// kept for the next open; without a copy, the line, and never more than 4 s of waiting when a copy turns up
async function little(req, e) {
  const c = await caches.open(SHELL);
  const n = fetch(req, { cache: "no-cache" }).then((r) => { if (r.ok) c.put(req, r.clone()).catch(() => {}); return r; });
  try { e.waitUntil(n.catch(() => {})); } catch (x) { /* kept when it comes, if the worker is still up */ }
  const h = await caches.match(req, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
  if (h && h.ok) { n.catch(() => {}); return h; }
  const r = await Promise.race([n.catch(() => null), wait(4000)]);
  if (r) return r;
  const h2 = await caches.match(req, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
  return h2 || n.catch(() => Response.error());
}
async function asset(req) {
  let hit = null;
  try { hit = await caches.match(req, { ignoreVary: true }); } catch (e) { hit = null; }
  if (hit && hit.ok && !hit.redirected && hit.type !== "opaque" && hit.type !== "opaqueredirect") return hit;
  // 24-Oct-2026: a request that hangs (no answer in 15 s) is given up and asked once more, as a dropped line is
  let r;
  const once = (q, ms) => Promise.race([fetch(q), new Promise((ok, no) => setTimeout(() => no(new Error("timeout")), ms))]);
  try { r = await once(req, 15000); } catch (e) {
    try { r = await once(new Request(req.url, { cache: "reload", credentials: "same-origin" }), 30000); } catch (e2) { return Response.error(); }
  }
  if (keepable(r)) { const c = r.clone(); caches.open(RUNTIME).then((s) => s.put(req, c)).catch(() => {}); }
  return r;
}
