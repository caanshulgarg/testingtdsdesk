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
const VERSION = "my4oi5lu-5214dd";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=e138ff8497f0","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-2M-5oSQb.css","./assets/index-BOYe20Gi.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/newlook-CZd39zwz.css","./assets/returns-3ve-qVJb.css","./assets/CommitBox-CTR7p3G0.css","./assets/BankSettings-CrV6fmZq.css","./assets/ColsPick-BWt3VUIa.css","./assets/TaxLaw-BBqjef8T.css","./assets/calendar-BYhs-OP_.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/DateBox-CsWtcb4G.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/LedgerBox-CMZj9U0X.css","./assets/AutoLink-DiDCfOAb.css","./assets/LinkStatus-IvmP9XTX.css","./assets/health-yoFW-3CD.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/FinComBooks-CnqgcSM1.css","./assets/PreFile-9aro94VK.css","./assets/NoticeLine-CtNx_YJY.css","./assets/daily-Brfl8Cid.css","./assets/Integrations-C1RPLvE9.css","./assets/AiMap-B8Xrao83.css","./assets/Tally-QwqQOrhK.css","./assets/TallyFetch-DI4XH775.css","./assets/Payroll-BDSxKDAC.css","./assets/Settings-D06NQ7oZ.css","./assets/MyMis-CEycmWma.css","./assets/Tally-7l-1DgTF.css","./assets/ITR-DAzxTv_t.css","./assets/Bank-DZKmMJTr.css","./assets/Corporate-B-2qbAGV.css","./assets/Gst-BZnejghU.css","./assets/Books-B1phg4vK.css","./assets/cloudNet-C_dGmmsl.js","./assets/splitBooks-B5uyniwB.js","./assets/bridgeFollow-CK77wXHF.js","./assets/96-books-blob-B3lyhS0c.js","./assets/jsonSlices-DZueRL-r.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-IzJLxLEQ.js","./assets/01-reading-bills-DmZ3Tq__.js","./assets/GetBridge-BZcD9ki6.js","./assets/FirmSetup-B2MtaePR.js","./assets/gstr1Fix-6A874lMK.js","./assets/96-bank-sent-heal-Bk2mk0xJ.js","./assets/tallyConnect-Cj7ZSWTq.js","./assets/99-screen-parts-b66fPN6d.js","./assets/ownBridge-DNjGFQZe.js","./assets/tallyPort-BLRJRXhV.js","./assets/soonDraw-DeTRoeaT.js","./assets/pcLabels-DH6Ez1AW.js","./assets/download-DzPEJeaH.js","./assets/18-mis-pack-DeOzzihA.js","./assets/59-post-owner-vO6qLxYw.js","./assets/96-not-in-tally-FYwJUoGB.js","./assets/96-bank-decide-BjJdRTjJ.js","./assets/26-sales-invoice-DFL01HvH.js","./assets/42-vendor-recon-BjaDjLVU.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-BqIVIBlM.js","./assets/layoutKeys-CPsl_sTr.js","./assets/upTemplates-Br0X55J5.js","./assets/bankLayout-DleucCod.js","./assets/connectStatus-VBBwODih.js","./assets/plus-R8baXeGM.js","./assets/info-omLvWRWO.js","./assets/chevron-down-DX-_cPzh.js","./assets/copy-C6Zd0yrd.js","./assets/undo-2-kKFS4M3L.js","./assets/Shell-Bmq1A0_4.js","./assets/prefetchBuild-JblYOhEX.js","./assets/api-Bg8s4KSN.js","./assets/realtime-DUYArwig.js","./assets/knock-Bny0HsWf.js","./assets/preSendGlue-oDb-s5SF.js","./assets/preSend-D3ecQqIy.js","./assets/postreasons-BxE4fP1G.js","./assets/zeroExcGlue-BjSxdT0B.js","./assets/zeroExc-C0DBY8sa.js","./assets/22-bank-salary-DGGcCaeR.js","./assets/98-link-record-D7KgPc59.js","./assets/97-postto-link-5rofgYkO.js","./assets/98-post-register-BkAcO-kI.js","./assets/problemTable-DljUNvpv.js","./assets/34-help-texts-B_NbGQ2Z.js","./assets/22-rare-parts-DC1CFyLg.js","./assets/as-number-ZckzjPzZ.js","./assets/yourData-lGRWSH4F.js","./assets/FormatLink-BNZfoCGD.js","./assets/Answer-C-vXu5Ug.js","./assets/AutoMastersWords-DQ8xVKHP.js","./assets/ColHead-T_JHWj43.js","./assets/ChipBar-DpdB6P_h.js","./assets/FiledCompare-xcBrgBYs.js","./assets/behind-DNRdfGBY.js","./assets/GstApiCard-b1ONTfOq.js","./assets/VendorRecon-ZZnsNuEa.js","./assets/SheetPanel-BlgeL3HV.js","./assets/AutoPostSettings-B2pVqU1e.js","./assets/GstApiAll-DwSZmtib.js","./assets/firmNeeds-BiV1JRGA.js","./assets/NeedAction-D8T9xUMc.js","./assets/chevron-right-CfIuxawZ.js","./assets/check-C46UL0fg.js","./assets/Done-DXjQHq4e.js","./assets/LocalAllow-Ct3VXGWK.js","./assets/PcMap-566a2yIB.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/trash-L5cEOdLW.js","./assets/tallyTell-BK7mo2iz.js","./assets/OldPosted-C3jc6_u3.js","./assets/postPress-B1fB2Zig.js","./assets/words-yUKYZEMD.js","./assets/Sales-CHG5Vct0.js","./assets/Help-cfJ3f9tp.js","./assets/Txn-oDy6CbdG.js","./assets/AddClient-Df3VC09Z.js","./assets/arrow-left-B62Th1iF.js","./assets/GateBanner-DzYL-4fR.js","./assets/scroll-text-BqMQxxK3.js","./assets/MailForm-9gAkmZF-.js","./assets/Bank-BffLP0pK.js","./assets/parts-DvkhriiB.js","./assets/Health-Dqt1qOYz.js","./assets/health-z5wO3avN.js","./assets/Due-DTF7ZfSr.js","./assets/LedgerDrop-Dy3Dc_MU.js","./assets/notInTally-BRfN9Cfo.js","./assets/TallyPop-SeSR2I40.js","./assets/HomeNeeds-CL3jlhF0.js","./assets/GettingStarted-DruksnIK.js","./assets/DashTds-BAqRFw-4.js","./assets/DashBank-DGYQ9OQu.js","./assets/CouponBox-DqRle1qc.js","./assets/TwoStep-DRCf48Q6.js","./assets/authLink-BMeDAwiF.js","./assets/ColFilterPop-deKHK0E8.js","./assets/gzUpload-CNjVdeir.js","./assets/payrollSheet-BkYlxVpG.js","./assets/nightchecks-2RUwet9r.js","./assets/AssistantUploads-BFOkMkeo.js","./assets/asstEntries-C26vZIpG.js","./assets/AssistantMis-KaPytndq.js","./assets/misdef-X1ArkmZW.js","./assets/AssistantFs-Dh2ucigY.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-CDiSFgcM.js","./assets/Entry-CpzXFxt0.js","./assets/web-BLLjxzg2.js","./assets/web-CdH_D0GC.js","./assets/web-DBiCqZyU.js","./assets/web-CnpFI5ep.js","./assets/web-CpnfVgw0.js","./assets/web-D_2KDJmg.js","./assets/BillPdf-mpl2c8BZ.js","./assets/tallyPayroll-BYvuNedU.js","./assets/again-Dz0gkdQN.js","./assets/tpparts-CBxc_Q6V.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-ROk72NV0.js","./assets/itcExcel-DrT0qiWS.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-6bvX5P8e.js","./assets/finalExcel-f8pFIE9I.js","./assets/tallyJson-B5JyoQQQ.js","./assets/timings-D8H8Z12o.js","./assets/firmMerge-DOScHBVS.js","./assets/Announce-CTaBAyC_.js","./assets/itcFinal-BeGVmkJD.js","./assets/taxRates-COrGrhXu.js","./assets/CommitBox-DuZYKYCz.js","./assets/finExport-aPHd2Ky8.js","./assets/LogoPick-BhJUXenx.js","./assets/MeetCard-DpqipdxP.js","./assets/accCheckGlue-BtZbTiQN.js","./assets/autopost-C45Lr1vc.js","./assets/FileApi-B3Lg70ca.js","./assets/Confirm-D2Eud9hU.js","./assets/BankSettings-CAeA5elc.js","./assets/Parties-BPim9HnD.js","./assets/ColsPick-DEQtGdMM.js","./assets/BankChecks-D5n8h5Sa.js","./assets/Compliance-CdPDHo23.js","./assets/TaxLaw-DCIieRPu.js","./assets/calendar-D0u2QS30.js","./assets/payrollPost-CVIaUtUu.js","./assets/dailyjournals-B24wnT7C.js","./assets/Reports-B9y5N_UR.js","./assets/Depr-BqzLm5BJ.js","./assets/misExport-DF1xVHFy.js","./assets/Aoc4-DB2DMDyI.js","./assets/bankOverlap-ClEQmPwm.js","./assets/DateBox-Dla1DPCp.js","./assets/DetailDrawer-DnOHyf_V.js","./assets/notThrough-DNtb1wk3.js","./assets/PyBs-Chvevl0a.js","./assets/LedgerBox-vIJ_f0Hz.js","./assets/AutoLink-D5-IxEGt.js","./assets/LinkStatus-jXq3YpDm.js","./assets/health-Bs178AV2.js","./assets/AssistantEntries-DjPpGVHX.js","./assets/FinComBooks-BXq_GNRS.js","./assets/PurchaseGst-DrdmOYop.js","./assets/firstOpen-D_B6OvTB.js","./assets/88-fin-recon-DUvmussy.js","./assets/PreFile-KkAIO6Y5.js","./assets/NoDeviceNote-BjGTiHKY.js","./assets/NoticeLine-CY4gBzKf.js","./assets/daily-Bl_mSEc3.js","./assets/NotThrough-Ew2Ky-gl.js","./assets/Integrations-BvTlsS-I.js","./assets/Meetings-DGvbxWhj.js","./assets/AiMap-BYdpI0Ro.js","./assets/Annual-O6P-fomH.js","./assets/AssistantVoice-nu8J8ZfV.js","./assets/Purchase-BNU0zb22.js","./assets/AdvOptIn-BiFFPq4d.js","./assets/DailyCheck-DBsOg5VT.js","./assets/Tally-BlgIZz4L.js","./assets/Post-B3dDO6qr.js","./assets/use-today-C3hEwZgK.js","./assets/TallyFetch-CEHrvOTa.js","./assets/Payroll-Bkv4WtNf.js","./assets/TallyCompanies-CM3soZ58.js","./assets/Assistant-BUcyx0yd.js","./assets/Settings-CSZOAbve.js","./assets/MyMis-Cz-xNQ18.js","./assets/Tally-CvUsiI89.js","./assets/reportsExport-D8uqAapi.js","./assets/app-DR6OrF1T.js","./assets/ITR-CU3hpEin.js","./assets/Bank-o5oGPpd8.js","./assets/Corporate-B3mmjqM_.js","./assets/calm-motion-max-CbY5i21Z.js","./assets/Gst-DL2YlV4I.js","./assets/Books-D1DblIkG.js","./assets/sentry-0EQVgIfS.js","./assets/bankCard-BFq5K4Ws.js","./assets/engine-89b97236af.js"];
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
