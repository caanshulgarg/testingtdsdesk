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
const VERSION = "mxzgwdgr-6b1dba";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=112a5bfbffbc","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-EOjZvFp5.css","./assets/index-A6buEqxt.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/newlook-CZd39zwz.css","./assets/returns-3ve-qVJb.css","./assets/CommitBox-CTR7p3G0.css","./assets/BankSettings-CrV6fmZq.css","./assets/ColsPick-BWt3VUIa.css","./assets/calendar-BYhs-OP_.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/DateBox-CsWtcb4G.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/LedgerBox-CMZj9U0X.css","./assets/AutoLink-DiDCfOAb.css","./assets/LinkStatus-IvmP9XTX.css","./assets/health-yoFW-3CD.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/FinComBooks-CnqgcSM1.css","./assets/PreFile-9aro94VK.css","./assets/NoticeLine-CtNx_YJY.css","./assets/daily-Brfl8Cid.css","./assets/Integrations-C1RPLvE9.css","./assets/AiMap-B8Xrao83.css","./assets/Tally-QwqQOrhK.css","./assets/TallyFetch-DI4XH775.css","./assets/Payroll-BDSxKDAC.css","./assets/Settings-D06NQ7oZ.css","./assets/MyMis-CEycmWma.css","./assets/Tally-C6Ht8jlU.css","./assets/ITR-DAzxTv_t.css","./assets/Bank-DZKmMJTr.css","./assets/Corporate-B-2qbAGV.css","./assets/Gst-BZnejghU.css","./assets/Books-B1phg4vK.css","./assets/cloudNet-C_dGmmsl.js","./assets/splitBooks-B5uyniwB.js","./assets/bridgeFollow-AY_lHmMp.js","./assets/96-books-blob-B3lyhS0c.js","./assets/jsonSlices-DZueRL-r.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-Cj75vogk.js","./assets/01-reading-bills-C75Zm23m.js","./assets/GetBridge-CULZzf85.js","./assets/FirmSetup-B5-ZLY1L.js","./assets/Shell-BSOMxfg1.js","./assets/gstr1Fix-BhhBjf4W.js","./assets/96-bank-sent-heal-COL9hT5u.js","./assets/tallyConnect-BbfTXxkb.js","./assets/99-screen-parts-CBmK-2A6.js","./assets/ownBridge-CZvVOWof.js","./assets/tallyPort-BLRJRXhV.js","./assets/soonDraw-DeTRoeaT.js","./assets/pcLabels-DFxslycS.js","./assets/download-DQ3rHvFD.js","./assets/18-mis-pack-DeOzzihA.js","./assets/59-post-owner-vO6qLxYw.js","./assets/96-not-in-tally-FYwJUoGB.js","./assets/96-bank-decide-BjJdRTjJ.js","./assets/26-sales-invoice-DFL01HvH.js","./assets/42-vendor-recon-BjaDjLVU.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-a8PFg5R_.js","./assets/layoutKeys-CPsl_sTr.js","./assets/upTemplates-AOQK1u0j.js","./assets/bankLayout-DleucCod.js","./assets/connectStatus-VBBwODih.js","./assets/plus-BWRmuC_l.js","./assets/info-B8scowJn.js","./assets/chevron-down-3SksFn72.js","./assets/copy-cPqhlWvc.js","./assets/undo-2-Ba6uduA-.js","./assets/prefetchBuild-CPdzSJu2.js","./assets/api-Bg8s4KSN.js","./assets/realtime-DUYArwig.js","./assets/knock-DzYrdZar.js","./assets/preSendGlue-BMNpDk30.js","./assets/preSend-D3ecQqIy.js","./assets/postreasons-BxE4fP1G.js","./assets/zeroExcGlue-BjSxdT0B.js","./assets/zeroExc-C0DBY8sa.js","./assets/22-bank-salary-DGGcCaeR.js","./assets/98-link-record-B3hum-XA.js","./assets/97-postto-link-5rofgYkO.js","./assets/98-post-register-DF0U3qWB.js","./assets/problemTable-B5BiQ8eH.js","./assets/34-help-texts-B_NbGQ2Z.js","./assets/22-rare-parts-DC1CFyLg.js","./assets/as-number-ZckzjPzZ.js","./assets/yourData-lGRWSH4F.js","./assets/FormatLink-DwLmmou6.js","./assets/Answer-Dkazy-Un.js","./assets/AutoMastersWords-f-tXiC0R.js","./assets/ColHead-D786XBZG.js","./assets/ChipBar-BZzN6qat.js","./assets/FiledCompare-BDDql4fG.js","./assets/behind-Bg6UJaM1.js","./assets/GstApiCard-C6sOqIgT.js","./assets/VendorRecon-pDTDEUi5.js","./assets/SheetPanel-D6aH8gk-.js","./assets/AutoPostSettings-S_Lv45cL.js","./assets/GstApiAll-29VZNxU0.js","./assets/firmNeeds-DOan0Fhr.js","./assets/NeedAction-D3-y72aH.js","./assets/chevron-right-C0QRIhEz.js","./assets/check-DwFLIQU3.js","./assets/Done-Cy5g4joB.js","./assets/LocalAllow-DgAXsqji.js","./assets/PcMap-BDcc329M.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/trash-DikXaPJe.js","./assets/tallyTell-BK7mo2iz.js","./assets/OldPosted-D-TJnR4y.js","./assets/postPress-BDT7usNh.js","./assets/words-yUKYZEMD.js","./assets/Sales-BSwtm-Kf.js","./assets/Help-Dq3SN-ec.js","./assets/Txn-Cleve5ff.js","./assets/AddClient-B6Dn2BeF.js","./assets/arrow-left-KnpBnG5h.js","./assets/GateBanner-DmDO5HvZ.js","./assets/scroll-text-D3mx4B6t.js","./assets/MailForm-BcOTbBsJ.js","./assets/Bank-BQ5Zd1_I.js","./assets/parts-B1lkR0Ur.js","./assets/Health-CamwTA73.js","./assets/health-z5wO3avN.js","./assets/Due-BsF1Q_Sc.js","./assets/LedgerDrop-CrHhUy4T.js","./assets/notInTally-DnR3uSL_.js","./assets/TallyPop-mM3hdYqS.js","./assets/HomeNeeds-Dh_c3nnn.js","./assets/GettingStarted-BIC9Hv1l.js","./assets/DashTds-4VY3TOyt.js","./assets/DashBank-CmmM9vmF.js","./assets/CouponBox-2vYyk7UW.js","./assets/TwoStep-Cgx5P3mo.js","./assets/authLink-3fffVqc4.js","./assets/ColFilterPop-B_j2T6PF.js","./assets/gzUpload-CNjVdeir.js","./assets/payrollSheet-CLVQcGef.js","./assets/nightchecks-CLBmw7F-.js","./assets/AssistantUploads-BcgisJo_.js","./assets/asstEntries-DM0SfHgv.js","./assets/AssistantMis-DgHZlnFM.js","./assets/misdef-X1ArkmZW.js","./assets/AssistantFs-DXMaLnyn.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-Ky8QQYTS.js","./assets/Entry-zQtFo_f4.js","./assets/web-C4ANbKV-.js","./assets/web-qgfjEb3H.js","./assets/web-DH07uBw-.js","./assets/web-DCzSng5W.js","./assets/web-DjQk52Ni.js","./assets/web-PP5zl3cw.js","./assets/BillPdf-CiOXWR8f.js","./assets/tallyPayroll-BYvuNedU.js","./assets/again-zTou5mwr.js","./assets/tpparts-CBxc_Q6V.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-DJpALJ7o.js","./assets/itcExcel-DrT0qiWS.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-GE2HYoO6.js","./assets/finalExcel-f8pFIE9I.js","./assets/tallyJson-B5JyoQQQ.js","./assets/timings-D8H8Z12o.js","./assets/firmMerge-DOScHBVS.js","./assets/Announce-DR_MH2v7.js","./assets/itcFinal-J_qh-fyP.js","./assets/CommitBox-CUaqD7fa.js","./assets/finExport-aPHd2Ky8.js","./assets/LogoPick-CtBTc-SW.js","./assets/MeetCard-CM_vT91A.js","./assets/accCheckGlue-CKDnoyvh.js","./assets/autopost-DIkzDSCg.js","./assets/FileApi-WcYzMT3e.js","./assets/Confirm-BzEIWu3p.js","./assets/BankSettings-D1SCblS4.js","./assets/Parties-35908_9c.js","./assets/ColsPick-CTBCrsRM.js","./assets/BankChecks-CsETjGUK.js","./assets/Compliance-BQ_bgVau.js","./assets/calendar-DCAkRvKY.js","./assets/payrollPost-BMgtWbwO.js","./assets/dailyjournals-DiSoGMj5.js","./assets/Reports-BDyci0WB.js","./assets/Depr-DRuIH5Uu.js","./assets/misExport-Df7Aly6S.js","./assets/Aoc4-D4COhhQT.js","./assets/bankOverlap-DPBmbC2M.js","./assets/DateBox-B5uV_XoN.js","./assets/DetailDrawer-Bd2bLHfF.js","./assets/notThrough-CVpBXCfI.js","./assets/PyBs-Df1eA_Ho.js","./assets/LedgerBox-D8HdVqqX.js","./assets/AutoLink-DTl1nN-c.js","./assets/LinkStatus-DkUyx0JZ.js","./assets/health-Bs178AV2.js","./assets/AssistantEntries-D_5gclnq.js","./assets/FinComBooks-CdAmHlPj.js","./assets/PurchaseGst-C8QJ7UMg.js","./assets/firstOpen-D_B6OvTB.js","./assets/88-fin-recon-DUvmussy.js","./assets/PreFile-Kft1KnQq.js","./assets/NoDeviceNote-Arfi1KMh.js","./assets/NoticeLine-C94Y7aRg.js","./assets/daily-E3hjU41c.js","./assets/NotThrough-Dp5u4hIM.js","./assets/Integrations-cyrzhTDo.js","./assets/Meetings-MA1okv-l.js","./assets/AiMap-BETsbs6H.js","./assets/Annual-D6ya7X6G.js","./assets/AssistantVoice-CRHGIoxS.js","./assets/Purchase-61EtmWqs.js","./assets/AdvOptIn-CQeO_QRS.js","./assets/DailyCheck-gwpr6YNw.js","./assets/Tally-BCiInWAD.js","./assets/Post-ibOKpMBe.js","./assets/use-today-BjJiac-F.js","./assets/TallyFetch-D9ttmKYl.js","./assets/Payroll-C8NHS3ct.js","./assets/TallyCompanies-C5xhcnCH.js","./assets/Assistant-BjcN8yht.js","./assets/Settings-C1VtJnp9.js","./assets/MyMis-Dasf8zyH.js","./assets/Tally-BQhGAzwp.js","./assets/reportsExport-D8uqAapi.js","./assets/app-plEjjdPt.js","./assets/ITR-DQOk-Pmg.js","./assets/Bank-CUrizNTe.js","./assets/Corporate-BFFFgjgr.js","./assets/calm-motion-max-B0-I3025.js","./assets/Gst-DCY-nwTb.js","./assets/Books-DaSHy1qp.js","./assets/sentry-Bg17RM7R.js","./assets/bankCard-BJ6fRAgp.js","./assets/engine-2c2b6bd49f.js"];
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
