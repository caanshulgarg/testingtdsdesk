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
const VERSION = "mxgb80tn-792346";
// round 73 B: FILES, kept at install, are what the first page needs; REST, the other files of this build, are kept once
// the first page is up and the computer is idle (the page sends "fincom:keep-rest", main.jsx)
const FILES = ["./","./legacy.js?v=f1f49a1e223f","./guard.js","./oldcheck.js","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/geist-latin-wght-normal-BgDaEnEv.woff2","./assets/index-DAx1t7ol.css","./assets/index-BTUr42hg.js"];
const REST = ["./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","./assets/CommitBox-CTR7p3G0.css","./assets/DateBox-CsWtcb4G.css","./assets/PreFile-9aro94VK.css","./assets/DetailDrawer-BbJA1sRZ.css","./assets/newlook-80qAY4IX.css","./assets/Books-B1phg4vK.css","./assets/Gst-BmwLksAm.css","./assets/returns-CtH_iqK_.css","./assets/NoticeLine-CtNx_YJY.css","./assets/TallyCompanies-DI4XH775.css","./assets/Settings-D06NQ7oZ.css","./assets/Tally-C6Ht8jlU.css","./assets/ColsPick-BWt3VUIa.css","./assets/LedgerBox-CMZj9U0X.css","./assets/daily-Brfl8Cid.css","./assets/LinkStatus-IvmP9XTX.css","./assets/Bank-zSLvQ_NE.css","./assets/Integrations-C1RPLvE9.css","./assets/calendar-BYhs-OP_.css","./assets/AssistantEntries-BiMrQpZd.css","./assets/MyMis-CEycmWma.css","./assets/Corporate-B-2qbAGV.css","./assets/Payroll-i-xw4qsu.css","./assets/ITR-DAzxTv_t.css","./assets/FinComBooks-CnqgcSM1.css","./assets/Reports-Dci7HM2A.css","./assets/Depr-CRK3iz9Y.css","./assets/AiMap-B8Xrao83.css","./assets/firstOpen-DmHPCVl2.js","./assets/splitBooks-B5uyniwB.js","./assets/tallyJson-B5JyoQQQ.js","./assets/bridgeFollow-ZNHD53im.js","./assets/autoMasters-CSR-N6gh.js","./assets/registers-CWMvuLou.js","./assets/01-reading-bills-CqbM0gV-.js","./assets/timings-D8H8Z12o.js","./assets/sentry-DabwIw7T.js","./assets/Assistant-DpN74sNw.js","./assets/Announce-TtKnVYEL.js","./assets/FirmSetup-BWzuoS8E.js","./assets/Shell-Dm5OmRSf.js","./assets/prefetchBuild-D_bPflNB.js","./assets/MeetCard-Bww2lSLI.js","./assets/knock-C3217xk-.js","./assets/realtime-DUYArwig.js","./assets/api-Bg8s4KSN.js","./assets/autopost-b_4U3HNf.js","./assets/yourData-lGRWSH4F.js","./assets/gstr1Fix-_cbnOvsW.js","./assets/bankOverlap-BjWcA6ci.js","./assets/tallyConnect-DLMXqr_2.js","./assets/99-screen-parts-b88zcAHT.js","./assets/ownBridge-CqO6aTAr.js","./assets/tallyPort-sQ5jZCPz.js","./assets/pcLabels-C3XlGmjB.js","./assets/Annual-CvJX9N9C.js","./assets/CommitBox-DvLDlxyu.js","./assets/download-BB7UZu5N.js","./assets/DateBox-qXrA6WA_.js","./assets/18-mis-pack-DROquQRN.js","./assets/59-post-owner-Bsx0zbsN.js","./assets/96-not-in-tally-Dt7EbxUZ.js","./assets/96-bank-decide-BHqNMOTk.js","./assets/26-sales-invoice-D9HKVCrx.js","./assets/42-vendor-recon-aF6FaMEC.js","./assets/upProgress-CZWi4DGx.js","./assets/aiColumns-CgGYQ6lQ.js","./assets/finExport-aPHd2Ky8.js","./assets/88-fin-recon-DUvmussy.js","./assets/PreFile-BbpSOAXM.js","./assets/AssistantVoice-CY7NLJCa.js","./assets/plus-sPwOyB6F.js","./assets/info-Jz-THEaL.js","./assets/chevron-down-BVuVxxZh.js","./assets/NoDeviceNote-Cz0QwSNA.js","./assets/undo-2-Cs9KbRlB.js","./assets/DetailDrawer-bYL1lSG9.js","./assets/LogoPick-BE89OEVy.js","./assets/97-postto-link-CjVAosi_.js","./assets/98-link-record-B3sMg0iF.js","./assets/98-post-register-Cw4yCOGJ.js","./assets/Purchase-DMlpiXKz.js","./assets/Answer-CMp3I1A7.js","./assets/AutoMastersWords-DbnO2nlF.js","./assets/ColHead-mvKmwUmb.js","./assets/ChipBar-BxE8U2NO.js","./assets/Books-LCzD3Cpl.js","./assets/Gst-B0HhMgxR.js","./assets/AdvOptIn-CpNOtEkT.js","./assets/FiledCompare-Censd96V.js","./assets/FileApi-BlYL0mEP.js","./assets/behind-CO-rM4hJ.js","./assets/Confirm-iHevDrz9.js","./assets/PyBs-B0Fu7KPD.js","./assets/NoticeLine-Cs2FNgrd.js","./assets/TallyCompanies-B6lo-woB.js","./assets/Settings-Dgd8OQ1K.js","./assets/GstApiCard-CXiCKDcL.js","./assets/VendorRecon-DIu3o-Y3.js","./assets/SheetPanel-DOEmqUzJ.js","./assets/AutoPostSettings-SR2wrFsi.js","./assets/Tally-BY3ILr-i.js","./assets/BankSettings-_o1BwUAb.js","./assets/Parties-CINCh_sK.js","./assets/GstApiAll-DfzkkFPh.js","./assets/firmNeeds-BaMlRng9.js","./assets/ColsPick-DshMExpD.js","./assets/NeedAction-BfEdULB3.js","./assets/use-today-C3XoSwTD.js","./assets/chevron-right-DGL1me2s.js","./assets/check-CxigG8j_.js","./assets/LedgerBox-DBuFzEQe.js","./assets/Done-DOSV3WEa.js","./assets/LocalAllow-DcEYFhNS.js","./assets/PcMap-3vjMQe0b.js","./assets/55-einvoice-DDqAt1Rp.js","./assets/daily-DVKMbi_S.js","./assets/trash-BqDOgzH2.js","./assets/LinkStatus-DHqFi3Qa.js","./assets/tallyTell-BK7mo2iz.js","./assets/Bank-Dh8MMgI4.js","./assets/BankChecks-D3MRwA1q.js","./assets/OldPosted-C1DMPGJo.js","./assets/postPress-D6io1DmS.js","./assets/words-yUKYZEMD.js","./assets/Sales-CFtIdcFj.js","./assets/Post-uGBEYySw.js","./assets/Help-1ZWzXGhh.js","./assets/Txn-DXzKqug3.js","./assets/Compliance-B3rF8VJq.js","./assets/AddClient-Det4iYEc.js","./assets/Integrations-Udu0B_no.js","./assets/arrow-left-CcPnpuhy.js","./assets/Meetings-C_ATKdtV.js","./assets/GateBanner-CtyoWSHR.js","./assets/DailyCheck-PSotc70C.js","./assets/scroll-text-V78FJIRQ.js","./assets/MailForm-BXJjFkOv.js","./assets/Bank-C88mtx0-.js","./assets/parts-B0n1atWZ.js","./assets/Tally-Gg0mOCbG.js","./assets/Due-dq-sPsOb.js","./assets/LedgerDrop-DuQQIw2e.js","./assets/TallyPop-BHHqphE7.js","./assets/HomeNeeds-DIkVKI2D.js","./assets/DashTds-8qi-N625.js","./assets/DashBank-Cc-YCSQ4.js","./assets/CouponBox-CYRkHJea.js","./assets/TwoStep-CcmWDE91.js","./assets/authLink-CDlUT3pd.js","./assets/ColFilterPop-CPBEMLt_.js","./assets/gzUpload-CNjVdeir.js","./assets/calendar-fvkITvtJ.js","./assets/payrollSheet-DUc08YSu.js","./assets/AssistantUploads-Fzh6wXMc.js","./assets/AssistantEntries-BsunVLJI.js","./assets/asstEntries-BIb-urHM.js","./assets/AssistantMis-Bqaq-VO2.js","./assets/misdef-Bt2U1WUv.js","./assets/AssistantFs-C_aw42Ts.js","./assets/asst-compare-DFm296CF.js","./assets/VoiceRecorder-C0epl9WZ.js","./assets/Entry-CgTRNJsw.js","./assets/BillPdf-CmbNK3Gk.js","./assets/MyMis-DPloLHco.js","./assets/Corporate-DgvqP_Zw.js","./assets/Payroll-Nooyl9v8.js","./assets/payrollPost-3ebO-m4g.js","./assets/again-y7ryP2XX.js","./assets/tpparts-bBfW5vRB.js","./assets/ITR-BzkpuyrF.js","./assets/FinComBooks-CpQ2eDAn.js","./assets/Reports-Cnu5Xtb6.js","./assets/reportsExport-D8uqAapi.js","./assets/Depr-BVenOgW0.js","./assets/tdsExcel-xUoHWi1r.js","./assets/r1Excel-JT_1J0vX.js","./assets/80-assets-j0JE5bMz.js","./assets/78-reports-DRzswCN4.js","./assets/Mail-BGe_vip2.js","./assets/itcExcel-DrT0qiWS.js","./assets/AiMap-l58-piQF.js","./assets/dayBookDrop-DEH1NkTn.js","./assets/MisSchedule-DBKGs64D.js","./assets/misExport-DVq-s_m5.js","./assets/Aoc4-BtGFErh3.js","./assets/engine-1672717ec4.js"];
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
