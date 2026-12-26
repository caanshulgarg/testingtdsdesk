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
const VERSION = "my4nxg07-bb161f";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=16ca8567aeec","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-2M-5oSQb.css","./assets/index-DpFHxuo7.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/newlook-CZd39zwz.css","./assets/returns-3ve-qVJb.css","./assets/CommitBox-CTR7p3G0.css","./assets/BankSettings-CrV6fmZq.css","./assets/ColsPick-BWt3VUIa.css","./assets/TaxLaw-BBqjef8T.css","./assets/calendar-BYhs-OP_.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/DateBox-CsWtcb4G.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/LedgerBox-CMZj9U0X.css","./assets/AutoLink-DiDCfOAb.css","./assets/LinkStatus-IvmP9XTX.css","./assets/health-yoFW-3CD.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/FinComBooks-CnqgcSM1.css","./assets/PreFile-9aro94VK.css","./assets/NoticeLine-CtNx_YJY.css","./assets/daily-Brfl8Cid.css","./assets/Integrations-C1RPLvE9.css","./assets/AiMap-B8Xrao83.css","./assets/Tally-QwqQOrhK.css","./assets/TallyFetch-DI4XH775.css","./assets/Payroll-BDSxKDAC.css","./assets/Settings-D06NQ7oZ.css","./assets/MyMis-CEycmWma.css","./assets/Tally-7l-1DgTF.css","./assets/ITR-DAzxTv_t.css","./assets/Bank-DZKmMJTr.css","./assets/Corporate-B-2qbAGV.css","./assets/Gst-BZnejghU.css","./assets/Books-B1phg4vK.css","./assets/cloudNet-C_dGmmsl.js","./assets/splitBooks-B5uyniwB.js","./assets/bridgeFollow-CfgbDx2k.js","./assets/96-books-blob-B3lyhS0c.js","./assets/jsonSlices-DZueRL-r.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-CjmtMldK.js","./assets/01-reading-bills-DmZ3Tq__.js","./assets/GetBridge-DS7cqwzB.js","./assets/FirmSetup-DeY3inLZ.js","./assets/gstr1Fix-CbeGSY38.js","./assets/96-bank-sent-heal-COL9hT5u.js","./assets/tallyConnect-B_SKTeCm.js","./assets/99-screen-parts-b66fPN6d.js","./assets/ownBridge-DIEI9rw4.js","./assets/tallyPort-BLRJRXhV.js","./assets/soonDraw-DeTRoeaT.js","./assets/pcLabels-BDivW2Hr.js","./assets/download-as9qUvuC.js","./assets/18-mis-pack-DeOzzihA.js","./assets/59-post-owner-vO6qLxYw.js","./assets/96-not-in-tally-FYwJUoGB.js","./assets/96-bank-decide-BjJdRTjJ.js","./assets/26-sales-invoice-DFL01HvH.js","./assets/42-vendor-recon-BjaDjLVU.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-CzcNkA_Y.js","./assets/layoutKeys-CPsl_sTr.js","./assets/upTemplates-Br0X55J5.js","./assets/bankLayout-DleucCod.js","./assets/connectStatus-VBBwODih.js","./assets/plus-pULV_x1r.js","./assets/info-DPxbbh0S.js","./assets/chevron-down-DDRkw7Og.js","./assets/copy-pWroK-3f.js","./assets/undo-2-CWIESx0p.js","./assets/Shell-ytEIQ3KO.js","./assets/prefetchBuild-CN_iCGgW.js","./assets/api-Bg8s4KSN.js","./assets/realtime-DUYArwig.js","./assets/knock-XOhd1cVC.js","./assets/preSendGlue-B5rMxMZP.js","./assets/preSend-D3ecQqIy.js","./assets/postreasons-BxE4fP1G.js","./assets/zeroExcGlue-BjSxdT0B.js","./assets/zeroExc-C0DBY8sa.js","./assets/22-bank-salary-DGGcCaeR.js","./assets/98-link-record-D7KgPc59.js","./assets/97-postto-link-5rofgYkO.js","./assets/98-post-register-DF0U3qWB.js","./assets/problemTable-B5BiQ8eH.js","./assets/34-help-texts-B_NbGQ2Z.js","./assets/22-rare-parts-DC1CFyLg.js","./assets/as-number-ZckzjPzZ.js","./assets/yourData-lGRWSH4F.js","./assets/FormatLink-B7T4Py0P.js","./assets/Answer-DjD6B2LT.js","./assets/AutoMastersWords-Dh1oTFkr.js","./assets/ColHead-cwm_pGXY.js","./assets/ChipBar-C2qoExWX.js","./assets/FiledCompare-C6Qzf6EQ.js","./assets/behind-9Y-igozh.js","./assets/GstApiCard-BdBNqIiA.js","./assets/VendorRecon-CsgW8O3D.js","./assets/SheetPanel-Bz3NIXwR.js","./assets/AutoPostSettings-BwsjAcv8.js","./assets/GstApiAll-Duc9abVM.js","./assets/firmNeeds-CyRo0Spd.js","./assets/NeedAction-COx-6uWL.js","./assets/chevron-right-DTm0A-9q.js","./assets/check-D407GY0p.js","./assets/Done-CeFkaI6_.js","./assets/LocalAllow-cFfsuk9k.js","./assets/PcMap-CdEGx8A4.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/trash-O1Az46Ym.js","./assets/tallyTell-BK7mo2iz.js","./assets/OldPosted-5X-2W0fp.js","./assets/postPress-B6WQYI1F.js","./assets/words-yUKYZEMD.js","./assets/Sales-DXCmPIh3.js","./assets/Help-CgrmVMhj.js","./assets/Txn-6GCwgD44.js","./assets/AddClient-Bi7TY9wa.js","./assets/arrow-left-CwzQOW2p.js","./assets/GateBanner-CHia2qQd.js","./assets/scroll-text-DsmXKR5S.js","./assets/MailForm-t0N8zi0u.js","./assets/Bank-D2yTBk_j.js","./assets/parts-CZL9_SEM.js","./assets/Health-BsKsOqHv.js","./assets/health-z5wO3avN.js","./assets/Due-COkqaN2H.js","./assets/LedgerDrop-DIpUnOcW.js","./assets/notInTally-DnR3uSL_.js","./assets/TallyPop-Cpq7jzbC.js","./assets/HomeNeeds-DT5VonsQ.js","./assets/GettingStarted-ByV1h97e.js","./assets/DashTds-BkK5YiZs.js","./assets/DashBank-D8xw7cNA.js","./assets/CouponBox-D_riJoPd.js","./assets/TwoStep-DcZ-6zjP.js","./assets/authLink-BNGBG6B4.js","./assets/ColFilterPop-BOWRCN7H.js","./assets/gzUpload-CNjVdeir.js","./assets/payrollSheet-BkYlxVpG.js","./assets/nightchecks-2RUwet9r.js","./assets/AssistantUploads-CRUvEvOe.js","./assets/asstEntries-BIni-mD_.js","./assets/AssistantMis-ftT1J-_L.js","./assets/misdef-X1ArkmZW.js","./assets/AssistantFs-BmOEdsl6.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-C6twNIBv.js","./assets/Entry-BbEz630C.js","./assets/web-iUy5BXrV.js","./assets/web-iwZepvy0.js","./assets/web-Cs02SSOx.js","./assets/web-BZKj3gzP.js","./assets/web-CIcOI7wF.js","./assets/web-DO3jWy3t.js","./assets/BillPdf-CjKYpEcE.js","./assets/tallyPayroll-BYvuNedU.js","./assets/again-CAWwAEzd.js","./assets/tpparts-CBxc_Q6V.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-CxNL__yp.js","./assets/itcExcel-DrT0qiWS.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-DbFS60Tf.js","./assets/finalExcel-f8pFIE9I.js","./assets/tallyJson-B5JyoQQQ.js","./assets/timings-D8H8Z12o.js","./assets/firmMerge-DOScHBVS.js","./assets/Announce-BE8I0Beb.js","./assets/itcFinal-WOzICH7J.js","./assets/taxRates-COrGrhXu.js","./assets/CommitBox-73Sj60ZE.js","./assets/finExport-aPHd2Ky8.js","./assets/LogoPick-CN-f4sQ3.js","./assets/MeetCard-CcjLeqrE.js","./assets/accCheckGlue-BtZbTiQN.js","./assets/autopost-DoyjDD2x.js","./assets/FileApi-CbAFQjRp.js","./assets/Confirm-BD2zkDc8.js","./assets/BankSettings-BZdNcj5j.js","./assets/Parties-B8vIXFxb.js","./assets/ColsPick-DDrnp7MG.js","./assets/BankChecks-DMUqpSTC.js","./assets/Compliance-BFccLm1I.js","./assets/TaxLaw-Cd24lG8r.js","./assets/calendar-BFBPuJBY.js","./assets/payrollPost-DPzccHHX.js","./assets/dailyjournals-iAoq2820.js","./assets/Reports-CHsgoyuN.js","./assets/Depr-AxqcOmnx.js","./assets/misExport-DHA5X8Hj.js","./assets/Aoc4-Cl2k7snC.js","./assets/bankOverlap-DPBmbC2M.js","./assets/DateBox-BPQ59ewr.js","./assets/DetailDrawer-C4_5dPH6.js","./assets/notThrough-C1rLmmZL.js","./assets/PyBs-BaKvTOw5.js","./assets/LedgerBox-IwF--_i5.js","./assets/AutoLink-BXoR8pBb.js","./assets/LinkStatus-BXBX96mS.js","./assets/health-Bs178AV2.js","./assets/AssistantEntries-C4owICOK.js","./assets/FinComBooks-BnwDvaOF.js","./assets/PurchaseGst-D6kzCUgA.js","./assets/firstOpen-D_B6OvTB.js","./assets/88-fin-recon-DUvmussy.js","./assets/PreFile-DVPbm71h.js","./assets/NoDeviceNote-DkC3fHT7.js","./assets/NoticeLine-Dx0mDkl8.js","./assets/daily-CVCxz_Sg.js","./assets/NotThrough-BnAeTVzc.js","./assets/Integrations-D59XPZX_.js","./assets/Meetings-DWb39ftq.js","./assets/AiMap-UyDO_33L.js","./assets/Annual-CXLC4Hb4.js","./assets/AssistantVoice-Dp7nHdrz.js","./assets/Purchase-CxQ_xEA2.js","./assets/AdvOptIn-BOs0w-kZ.js","./assets/DailyCheck-0_gk8q0i.js","./assets/Tally-DQ7GvzG4.js","./assets/Post-BnkATFIm.js","./assets/use-today-3fm_u6LL.js","./assets/TallyFetch-DecJ_JFP.js","./assets/Payroll-CtwVMMK-.js","./assets/TallyCompanies-BNr1QLgQ.js","./assets/Assistant-DuuIh0Xn.js","./assets/Settings-D6XNjhIY.js","./assets/MyMis-CbFBY4mu.js","./assets/Tally-BukPN2TG.js","./assets/reportsExport-D8uqAapi.js","./assets/app-DuCUPcKs.js","./assets/ITR-DgHqbMkn.js","./assets/Bank-CTrid6m8.js","./assets/Corporate-C-hfcLJy.js","./assets/calm-motion-max-M3jgLaLN.js","./assets/Gst-DGFi_l_Q.js","./assets/Books-DhkTN3LK.js","./assets/sentry-CftUXUmq.js","./assets/bankCard-BJ6fRAgp.js","./assets/engine-89b97236af.js"];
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
