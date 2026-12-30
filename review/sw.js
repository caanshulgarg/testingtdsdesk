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
const VERSION = "my9i20kk-170e45";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=ced899f5fd44","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-D_8liMdV.css","./assets/index-Cj-WAuih.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/newlook-CZd39zwz.css","./assets/returns-DlkrRr1U.css","./assets/CommitBox-CTR7p3G0.css","./assets/BankSettings-CrV6fmZq.css","./assets/ColsPick-BWt3VUIa.css","./assets/TaxLaw-BBqjef8T.css","./assets/calendar-BYhs-OP_.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/DateBox-CsWtcb4G.css","./assets/PreFile-9aro94VK.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/LedgerBox-CMZj9U0X.css","./assets/AutoLink-DiDCfOAb.css","./assets/LinkStatus-IvmP9XTX.css","./assets/health-yoFW-3CD.css","./assets/Sub-DaPCiuOq.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/FinComBooks-CnqgcSM1.css","./assets/NoticeLine-CtNx_YJY.css","./assets/daily-BH-0VPDc.css","./assets/Integrations-C1RPLvE9.css","./assets/AiMap-B8Xrao83.css","./assets/Tally-QwqQOrhK.css","./assets/TallyFetch-DI4XH775.css","./assets/Payroll-BDSxKDAC.css","./assets/Settings-Dt9-maT5.css","./assets/MyMis-CEycmWma.css","./assets/Tally-BG__WXaT.css","./assets/ITR-DAzxTv_t.css","./assets/Bank-DZKmMJTr.css","./assets/Corporate-B-2qbAGV.css","./assets/Gst-BbrUS19R.css","./assets/Books-CEnxQoSi.css","./assets/cloudNet-C_dGmmsl.js","./assets/splitBooks-B5uyniwB.js","./assets/bridgeFollow-CYMJ_DiK.js","./assets/96-books-blob-B3lyhS0c.js","./assets/jsonSlices-DZueRL-r.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-BFgGDPKU.js","./assets/01-reading-bills-DmZ3Tq__.js","./assets/GetBridge-BDbJ7oRJ.js","./assets/Announce-CCXMdoD8.js","./assets/FirmSetup-DhBsAPEm.js","./assets/gstr1Fix-63mw5aks.js","./assets/96-bank-sent-heal-Db0telMs.js","./assets/tallyConnect-DUDno_AX.js","./assets/99-screen-parts-nrE9J6Aj.js","./assets/ownBridge-CdBZjk8c.js","./assets/tallyPort-BLRJRXhV.js","./assets/soonDraw-DeTRoeaT.js","./assets/pcLabels-RSPQ7Hwo.js","./assets/download-BL0Ui1DA.js","./assets/18-mis-pack-DeOzzihA.js","./assets/59-post-owner-vO6qLxYw.js","./assets/96-not-in-tally-FYwJUoGB.js","./assets/96-bank-decide-BjJdRTjJ.js","./assets/26-sales-invoice-DFL01HvH.js","./assets/42-vendor-recon-CyePHJp3.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-DDjzK0l6.js","./assets/layoutKeys-CPsl_sTr.js","./assets/upTemplates-Br0X55J5.js","./assets/bankLayout-DleucCod.js","./assets/connectStatus-VBBwODih.js","./assets/plus-Dalf4z8p.js","./assets/info-c8PCo1m2.js","./assets/chevron-down-JI1w23QC.js","./assets/copy-DhEWAPpR.js","./assets/undo-2-BoGAVgHp.js","./assets/Shell-Dofe3aKS.js","./assets/prefetchBuild-DWpJmfM6.js","./assets/api-Bg8s4KSN.js","./assets/realtime-DUYArwig.js","./assets/knock-BvnhCnNh.js","./assets/preSendGlue-D85KMGGC.js","./assets/preSend-D3ecQqIy.js","./assets/postreasons-BxE4fP1G.js","./assets/zeroExcGlue-BjSxdT0B.js","./assets/zeroExc-C0DBY8sa.js","./assets/22-bank-salary-DGGcCaeR.js","./assets/98-link-record-D7KgPc59.js","./assets/97-postto-link-5rofgYkO.js","./assets/98-post-register-BkAcO-kI.js","./assets/problemTable-MKVhpPsc.js","./assets/34-help-texts-DUmkiiGx.js","./assets/22-rare-parts-DC1CFyLg.js","./assets/as-number-ZckzjPzZ.js","./assets/yourData-lGRWSH4F.js","./assets/FormatLink-DssyR_Xx.js","./assets/Answer-DsCJ4NFw.js","./assets/AutoMastersWords-n2A5WQiW.js","./assets/ColHead-CruiDSRj.js","./assets/ChipBar-BVuSuKWz.js","./assets/FiledCompare-CAdeOmgy.js","./assets/behind-D-8oawdQ.js","./assets/GstApiCard-BctqLvJE.js","./assets/VendorRecon-as0vlahK.js","./assets/SheetPanel-DhE5gNZO.js","./assets/AutoPostSettings-Dk2devS_.js","./assets/GstApiAll-CLRVj8Dp.js","./assets/firmNeeds--f-s84CC.js","./assets/NeedAction-DhiDEjN6.js","./assets/chevron-right-BRLdIjJd.js","./assets/check-D88LYF4r.js","./assets/Done-CCWcReKd.js","./assets/LocalAllow-MxI89MFn.js","./assets/PcMap-BT8yjbgo.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/trash-SSEOoTH-.js","./assets/tallyTell-BK7mo2iz.js","./assets/OldPosted-095lhoRY.js","./assets/postPress-OcvqnbqR.js","./assets/words-yUKYZEMD.js","./assets/Sales-C09-Rksz.js","./assets/Help-CNvbR1qn.js","./assets/Txn-BrHcqO-y.js","./assets/AddClient-CTUoTVKL.js","./assets/arrow-left-DCKDp7wk.js","./assets/GateBanner-Du-K8Sla.js","./assets/scroll-text-b-Ypa2SJ.js","./assets/MailForm-qCo3u12t.js","./assets/Bank-DGa4NMtp.js","./assets/parts-D0iV8F78.js","./assets/Health-lRqfMLK9.js","./assets/health-z5wO3avN.js","./assets/Due-Bpvf49Wo.js","./assets/LedgerDrop-DmWkClXz.js","./assets/notInTally-BSc1YpFw.js","./assets/TallyPop-CDj9iiqi.js","./assets/HomeNeeds-DXgr89UG.js","./assets/GettingStarted-CluEmvVA.js","./assets/DashTds-BXonNLli.js","./assets/DashBank-O9u6WDW0.js","./assets/CouponBox-CZwzieML.js","./assets/TwoStep-BUU7rpzt.js","./assets/authLink-Car9skHR.js","./assets/ColFilterPop-DIzEP1fE.js","./assets/gzUpload-CNjVdeir.js","./assets/payrollSheet-BkYlxVpG.js","./assets/nightchecks-2RUwet9r.js","./assets/AssistantUploads-Csxd2E84.js","./assets/asstEntries-Cklfs3XS.js","./assets/AssistantMis-C9wrZpme.js","./assets/misdef-X1ArkmZW.js","./assets/AssistantFs-CTqnZySt.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-CdbHEFjj.js","./assets/Entry-DOS4gLuh.js","./assets/web-BOwYLrc0.js","./assets/web-DVqE_nSR.js","./assets/web-cJaFl1tS.js","./assets/web-BTygEETI.js","./assets/web-CK0YvJcm.js","./assets/web-W1GqHq3k.js","./assets/BillPdf-sAY5a5x6.js","./assets/tallyPayroll-BYvuNedU.js","./assets/again-er-iqEyq.js","./assets/tpparts-CBxc_Q6V.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-DQ37eg1C.js","./assets/itcExcel-DrT0qiWS.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-Q_52qjzg.js","./assets/finalExcel-f8pFIE9I.js","./assets/tallyJson-B5JyoQQQ.js","./assets/timings-D8H8Z12o.js","./assets/firmMerge-DOScHBVS.js","./assets/itcFinal-DbO4ttAb.js","./assets/taxRates-COrGrhXu.js","./assets/CommitBox--E-uTfLj.js","./assets/finExport-aPHd2Ky8.js","./assets/LogoPick-X2rebft0.js","./assets/MeetCard-DPLoUFvH.js","./assets/accCheckGlue-BtZbTiQN.js","./assets/autopost-CYdMaRNp.js","./assets/FileApi-CR8hCgZ7.js","./assets/Confirm-CJLf7k-u.js","./assets/BankSettings-DlyzXeEN.js","./assets/Parties-Bwa3NKgP.js","./assets/ColsPick-DFRFD1iU.js","./assets/BankChecks-iVD0e4H5.js","./assets/Compliance-B4EVb7of.js","./assets/TaxLaw-3TFeAhSg.js","./assets/calendar-hTz0NhUa.js","./assets/payrollPost-CFa-i9lb.js","./assets/dailyjournals-BFz27enw.js","./assets/Reports-DlbZ_Gq5.js","./assets/Depr-BZK8Upgs.js","./assets/misExport-C0WTXhMn.js","./assets/Aoc4-Cz1Dx2_H.js","./assets/bankOverlap-BCar2fcA.js","./assets/DateBox-CHDYvx0Q.js","./assets/PreFile-CrdYTtBK.js","./assets/DetailDrawer-DaUvXcmt.js","./assets/notThrough-Bn4jfqh0.js","./assets/PyBs-Bo8uskoY.js","./assets/LedgerBox-BoBfPgzC.js","./assets/AutoLink-Ch6ikAHq.js","./assets/LinkStatus-D-bJMvPC.js","./assets/health-Bs178AV2.js","./assets/Sub-iWmq_748.js","./assets/AssistantEntries-DK1T5XOW.js","./assets/FinComBooks-CcZEQ6tv.js","./assets/PurchaseGst-Cy8jJHhz.js","./assets/firstOpen-D_B6OvTB.js","./assets/88-fin-recon-DUvmussy.js","./assets/NoDeviceNote-DxRtCAfY.js","./assets/NoticeLine-DlonjO68.js","./assets/daily-DRXfuiE6.js","./assets/NotThrough-C16RQnXU.js","./assets/Integrations-7-z7XR0d.js","./assets/Meetings-Frisx1U7.js","./assets/AiMap-3OgzrQbq.js","./assets/Annual--HbItEHp.js","./assets/AssistantVoice-C0fX989z.js","./assets/Purchase-D8A8N5EX.js","./assets/AdvOptIn-C0pdKVp9.js","./assets/Post-DOt3VUk1.js","./assets/DailyCheck-B0PSDsbp.js","./assets/Tally-oIeLkyHt.js","./assets/use-today-BkO5F1uB.js","./assets/TallyFetch-BF5hT_XK.js","./assets/Payroll-DlEzeBlU.js","./assets/TallyCompanies-CwndORTb.js","./assets/Assistant-Brdbfa-H.js","./assets/Settings-DHL1ZveE.js","./assets/MyMis-Bec8NoXj.js","./assets/Tally-FCv5ipUF.js","./assets/reportsExport-D8uqAapi.js","./assets/app-B530jH_D.js","./assets/ITR-N5Lskib7.js","./assets/Bank-CJMT0J9T.js","./assets/Corporate-CLyEZVtj.js","./assets/calm-motion-max-CYoS6q6T.js","./assets/Gst-BZGrh3TA.js","./assets/Books-CoXrGaPV.js","./assets/sentry-Dfq86mhe.js","./assets/bankCard-CYuqd2Cn.js","./assets/engine-89b97236af.js"];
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
