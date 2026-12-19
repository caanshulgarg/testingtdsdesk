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
const VERSION = "mxt960z8-09d488";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=4d6e4ea551c0","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-Do1yzNB0.css","./assets/index-lv0l4asc.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/CommitBox-CTR7p3G0.css","./assets/DateBox-CsWtcb4G.css","./assets/PreFile-9aro94VK.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/newlook-CZd39zwz.css","./assets/Books-B1phg4vK.css","./assets/Gst-BZnejghU.css","./assets/returns-3ve-qVJb.css","./assets/NoticeLine-CtNx_YJY.css","./assets/TallyCompanies-DI4XH775.css","./assets/Settings-D06NQ7oZ.css","./assets/Tally-C6Ht8jlU.css","./assets/BankSettings-CrV6fmZq.css","./assets/ColsPick-BWt3VUIa.css","./assets/LedgerBox-CMZj9U0X.css","./assets/daily-Brfl8Cid.css","./assets/LinkStatus-IvmP9XTX.css","./assets/Bank-p3y8N0Iv.css","./assets/Integrations-C1RPLvE9.css","./assets/Tally-DZD-OoVg.css","./assets/calendar-BYhs-OP_.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/MyMis-CEycmWma.css","./assets/Corporate-B-2qbAGV.css","./assets/Payroll-BDSxKDAC.css","./assets/ITR-DAzxTv_t.css","./assets/FinComBooks-CnqgcSM1.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/AiMap-B8Xrao83.css","./assets/cloudNet-C_dGmmsl.js","./assets/firstOpen-DmHPCVl2.js","./assets/splitBooks-B5uyniwB.js","./assets/tallyJson-B5JyoQQQ.js","./assets/bridgeFollow-C545BkAZ.js","./assets/96-books-blob-B3lyhS0c.js","./assets/jsonSlices-DZueRL-r.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-CV4wN6nP.js","./assets/01-reading-bills-DJCF8RFz.js","./assets/timings-D8H8Z12o.js","./assets/sentry-Cx_Z1awR.js","./assets/firmMerge-DOScHBVS.js","./assets/Assistant-Ca_SQRWQ.js","./assets/Announce-BBVVJDo2.js","./assets/FirmSetup-_T8NOQX0.js","./assets/Shell-Dygn1MD0.js","./assets/prefetchBuild-COZ8PxmQ.js","./assets/gstr1Fix-BsOl3x-w.js","./assets/bankOverlap-BIHPg6u0.js","./assets/learnLoop-snfFdgBM.js","./assets/96-bank-sent-heal-COL9hT5u.js","./assets/tallyConnect-C2wAWGf9.js","./assets/99-screen-parts-qI_J0D2x.js","./assets/ownBridge-B735d4xY.js","./assets/tallyPort-sQ5jZCPz.js","./assets/pcLabels-DTKkFFq-.js","./assets/Annual-CpLWElov.js","./assets/CommitBox-BbPsPSjX.js","./assets/download-CuRMKVla.js","./assets/DateBox-l_zT51Hw.js","./assets/18-mis-pack-DeOzzihA.js","./assets/59-post-owner-BB9FT9Oj.js","./assets/96-not-in-tally-DM2C-yxQ.js","./assets/96-bank-decide-BjJdRTjJ.js","./assets/26-sales-invoice-Cz-K3iJX.js","./assets/42-vendor-recon-BjaDjLVU.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-IgUWWInU.js","./assets/layoutKeys-CPsl_sTr.js","./assets/upTemplates-AOQK1u0j.js","./assets/bankLayout-DleucCod.js","./assets/finExport-aPHd2Ky8.js","./assets/88-fin-recon-DUvmussy.js","./assets/PreFile-B1Dlbd9K.js","./assets/AssistantVoice-BA_v11xb.js","./assets/plus-8z7zJwln.js","./assets/info-BMW4MhCI.js","./assets/chevron-down-Z2fZP2tx.js","./assets/copy-DcPbtrw1.js","./assets/NoDeviceNote-Bb07VAPY.js","./assets/undo-2-CR1d1uDm.js","./assets/DetailDrawer-Bgm1jvYK.js","./assets/LogoPick-DTF4KN4l.js","./assets/api-Bg8s4KSN.js","./assets/realtime-DUYArwig.js","./assets/MeetCard-5MtmFlfP.js","./assets/knock-Db34cLrJ.js","./assets/preSendGlue-UjvRLFVR.js","./assets/postreasons-DG2kUL4F.js","./assets/zeroExcGlue-Czh5uSA4.js","./assets/22-bank-salary-DGGcCaeR.js","./assets/autopost-CMqjs_CZ.js","./assets/98-link-record-B3hum-XA.js","./assets/97-postto-link-5rofgYkO.js","./assets/98-post-register-B-glMZ0N.js","./assets/notThrough-CbYJ5jK-.js","./assets/34-help-texts-B_NbGQ2Z.js","./assets/22-rare-parts-DC1CFyLg.js","./assets/calm-motion-max-BlYep1Qr.js","./assets/as-number-ZckzjPzZ.js","./assets/yourData-lGRWSH4F.js","./assets/Purchase-BC6aOQk4.js","./assets/FormatLink-BAk8ictZ.js","./assets/Answer-CM16fm4f.js","./assets/AutoMastersWords-DbvdyfHv.js","./assets/ColHead-BvOntcoZ.js","./assets/ChipBar-NQUKcB_A.js","./assets/Books-BD5eJuYX.js","./assets/Gst-CnbAh9cN.js","./assets/AdvOptIn-DxOkqKpM.js","./assets/FiledCompare-DuOsaC5Z.js","./assets/FileApi-j-AiK55q.js","./assets/behind-B3-9PI8e.js","./assets/Confirm-B6Bye38Z.js","./assets/PyBs-CUkkstyY.js","./assets/NoticeLine-85tKjC4W.js","./assets/TallyCompanies-COG65_bv.js","./assets/Settings-DnGKPG8E.js","./assets/GstApiCard-DXplAegV.js","./assets/VendorRecon-BivK4Hdo.js","./assets/SheetPanel-DJhEzUcG.js","./assets/AutoPostSettings-CnbF2UlU.js","./assets/Tally-CT7JA8jF.js","./assets/BankSettings-Dcg6nMvT.js","./assets/Parties-C7hvEnWC.js","./assets/GstApiAll-CEI3PuKb.js","./assets/firmNeeds-v0BxWc5z.js","./assets/ColsPick-COtsGJ90.js","./assets/NeedAction-vSAsFn6D.js","./assets/use-today-BMiVU7J4.js","./assets/chevron-right-BG3va3FV.js","./assets/check-DfCkA12q.js","./assets/LedgerBox-neN3LYr3.js","./assets/Done-B9BzhoYp.js","./assets/LocalAllow-J_Xm1VUu.js","./assets/PcMap-B_vGs6gK.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/daily-DR8YGzKS.js","./assets/trash-p-HwDV5x.js","./assets/LinkStatus-Bw1YasFK.js","./assets/tallyTell-BK7mo2iz.js","./assets/Bank-BCch_HMF.js","./assets/BankChecks-BbNH8olj.js","./assets/OldPosted-CswXkBAB.js","./assets/postPress-BqDrkhor.js","./assets/NotThrough-DiaHlxDb.js","./assets/words-yUKYZEMD.js","./assets/Sales-9hWrw7FW.js","./assets/Post-efMSggfG.js","./assets/Help-Jzc1zP9_.js","./assets/Txn-BmgzJzWZ.js","./assets/Compliance-aWjIRiTD.js","./assets/AddClient-CiXE2HV5.js","./assets/Integrations-JglXqxrr.js","./assets/arrow-left-Dy5GQoZI.js","./assets/Meetings-B7jBIDMi.js","./assets/GateBanner-CQyZvoDe.js","./assets/DailyCheck-BOSjGTdQ.js","./assets/scroll-text-8HgUm99b.js","./assets/MailForm-B9kEpANR.js","./assets/Bank-DPG4IAh_.js","./assets/parts-BeL_CHLZ.js","./assets/Tally-DewoKlXu.js","./assets/Due-C9pNW47f.js","./assets/LedgerDrop-Bb8P8ZZ3.js","./assets/TallyPop-Bxa0XY7v.js","./assets/HomeNeeds-B1nfbGgX.js","./assets/DashTds-CivbBpgc.js","./assets/DashBank-zwe9mOc5.js","./assets/CouponBox-DWtc0VRf.js","./assets/TwoStep-eAn3egR-.js","./assets/authLink-Dqz3NvBn.js","./assets/ColFilterPop-D4i5Epbk.js","./assets/gzUpload-CNjVdeir.js","./assets/calendar-BhHVzcKL.js","./assets/payrollSheet-CLVQcGef.js","./assets/nightchecks-CLBmw7F-.js","./assets/AssistantUploads-DLJD3hj9.js","./assets/AssistantEntries-DQIUoVjf.js","./assets/asstEntries-CX9uGinf.js","./assets/AssistantMis-Tt7ODOUp.js","./assets/misdef-Bt2U1WUv.js","./assets/AssistantFs-BaylyJAi.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-D7HOnsps.js","./assets/Entry-DmjMXGNQ.js","./assets/BillPdf-BqK9aQEO.js","./assets/MyMis-BhT_5tV8.js","./assets/Corporate-Bmtb_zDW.js","./assets/Payroll-DOLiDHMR.js","./assets/tallyPayroll-BYvuNedU.js","./assets/payrollPost-B_e-wSFc.js","./assets/dailyjournals-B1VM78Iq.js","./assets/again-DjeGZGI7.js","./assets/tpparts-CBxc_Q6V.js","./assets/ITR-CNHZVUem.js","./assets/FinComBooks-rxnovXMp.js","./assets/PurchaseGst-9xzGq_k9.js","./assets/Reports-DcbEs-c7.js","./assets/reportsExport-D8uqAapi.js","./assets/Depr-ykPUqtVE.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-C8wsLCPW.js","./assets/itcExcel-DrT0qiWS.js","./assets/AiMap-bY2mNPNU.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-BbcNqLP-.js","./assets/misExport-DsGDks52.js","./assets/Aoc4-DqNx7i19.js","./assets/finalExcel-f8pFIE9I.js","./assets/engine-2c2b6bd49f.js"];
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
