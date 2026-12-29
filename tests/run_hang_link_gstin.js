// node tests/run_hang_link_gstin.js - next-fix-hang: "Page blocked" on the Clients page (FINCOM-APP-STAGING-M and its
// stall FINCOM-APP-STAGING-G, staging 23-Dec-2026 11:03 UTC, build mxzo6n4y-7178ec / 38f5e0cdd: 3,981 ms of script in one
// turn, route home/clients, no click; legacy.js character 952233). That character is Cloud.readText (src/js/27): the turn
// was what ran after an answer of FinCom's cloud. Sentry's "context line" (namesDecode, the HTML-entity decode) is only
// line 1 of the file (app/src/hangWatch.js reports a script's character as a column of line 1).
// On the Clients page that answer is TLight's read of the firm's Tally companies (every 30 s), whose .then runs
// linkByGstin (src/js/49) over every company. Each company not linked whose GSTIN is one client's (a client's earlier years
// in Tally: the same GSTIN, never linked by itself as a sibling looks alike, so asked again at every read) built the rows,
// the taken ids, the other companies and the clients by GSTIN again: companies x (companies + clients), 181 ms here at
// full speed for 400 clients and 1,294 companies (859 ms at a 4x slower CPU), seconds for a larger firm.
// Now linkByGstin works those out once a call (tallyLinkCtx; the clients by GSTIN once). Checks, on made-up data only:
//   1. 1,000 clients, 3,000 Tally companies (each client's company and two earlier years, plus companies that do link by
//      GSTIN, two clients sharing a GSTIN, a removed client, a company linked only in the Tally page's list): the same
//      links asked of the cloud (tally_company_link), in the same order, as the code before (word for word below);
//   2. linkByGstin within LINK_MS (default 100) at a read after the first (the reads every 30 s the hang was: about 25 ms
//      here; the code before about 1 s), and the first read of a page within FIRST_MS (default 500: it also fills the name
//      keys, TN_KEPT, and the JIT: about 120 ms here, 207-224 on a shared CI runner; without TN_KEPT about 650 ms);
//   3. tallyAutoClient alone (no ctx, as Add client and TCloud.auto call it) gives what the code before gave, company by company.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm");
process.env.TDSDESK_NO_FIXCACHE = process.env.TDSDESK_NO_FIXCACHE || "1";
const {load} = require("./harness");
const ROOT = path.join(__dirname, "..");
const LINK_MS = Number(process.env.LINK_MS || 100), FIRST_MS = Number(process.env.FIRST_MS || 500);
const shared = fs.readFileSync(path.join(ROOT, "server", "_shared", "tallyname.js"), "utf8").replace(/^export \{[^}]*\};?\s*$/m, "");
const SHARED_NAMES = [...("\n" + shared).matchAll(/\n(?:function|const) ([A-Za-z_$][\w$]*)/g)].map(m => m[1]);
const html = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "link-gstin-")), "index.html");
fs.writeFileSync(html, '<script id="app-main">\nconst GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/;\n' + shared + "\n" + fs.readFileSync(path.join(ROOT, "src", "js", "49-tally-cloud.js"), "utf8") + "\n</script>");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// the code before (38f5e0cdd, src/js/49-tally-cloud.js), word for word but for its names
const BEFORE = `
function oldGstinMatch(company){
  const g = gstinKey(company && company.gstin);
  if (!GSTIN_RE.test(g)) return null;
  const hits = Object.values(S.companies || {}).filter(c => !c.deleted && gstinKey(c.gstin) === g);
  return hits.length === 1 ? hits[0] : null;
}
const oldLinkTried = new Set();
function oldTallyAutoClient(company){
  const rows = [].concat((typeof TLight === "object" && TLight.st.cos) || [], (typeof TCloud === "object" && TCloud.pane.companies) || []);
  const taken = new Set(rows.filter(r => r && r.client_id && r.company !== company.name).map(r => String(r.client_id)));
  return autoLinkFor(company, Object.values(S.companies || {}), taken, rows.map(r => ({company: r && r.company, gstin: r && r.gstin, client: r && r.client_id})));
}
function oldLinkByGstin(cos){
  if (!TCloud.on()) return;
  (cos || []).forEach(c => {
    if (c.client_id || c.linked_at || oldLinkTried.has(c.company)) return;
    const k = oldGstinMatch(c), m = k && oldTallyAutoClient({name: c.company, gstin: c.gstin});
    if (!k || !m || m.client.id !== k.id) return;
    oldLinkTried.add(c.company);
    TCloud.rpc("tally_company_link", {p_company: c.company, p_client: k.id});
  });
}
globalThis.__old = {oldLinkByGstin, oldTallyAutoClient};`;

// made-up firm: client i, its company in Tally and its earlier years (same GSTIN, not linked)
const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", W = ["Alder", "Birch", "Cedar", "Dogwood", "Elm", "Fir", "Gum", "Hazel", "Ivy", "Juniper"];
const K = ["Trading", "Marketing", "Consulting", "Infra", "Foods", "Textiles"], F = ["Private Limited", "Pvt Ltd", "LLP", "& Co.", "Limited"];
function firm(n, years){
  const companies = {}, cos = [], pane = [];
  for (let i = 0; i < n; i++){
    const pan = [0, 1, 2, 3, 4].map(k => L[Math.floor(i / 26 ** k) % 26]).join("") + String(i % 10000).padStart(4, "0") + "P";
    let gstin = (i % 7 === 3 ? "07" + pan.toLowerCase() + "1z5" : "07" + pan + "1Z5"), name = W[i % 10] + " " + W[Math.floor(i / 10) % 10] + " " + K[i % 6] + " " + F[i % 5] + " " + i;
    const id = "c" + String(i).padStart(6, "0");
    if (i % 23 === 2) gstin = gstin.slice(0, 13) + "A" + gstin.slice(14);   // a GSTIN of the app's shape, not of autoLinkFor's (14th not Z)
    companies[id] = {id, name, gstin, deleted: i % 97 === 5};
    if (i % 11 === 4){ cos.push({company: name + " (Tally)", gstin, client_id: null, linked_at: null}); continue; }   // links by GSTIN alone
    if (i % 13 === 6){ const j = (i + 1) % n; companies[id].gstin = "07" + [0, 1, 2, 3, 4].map(k => L[Math.floor(j / 26 ** k) % 26]).join("") + String(j % 10000).padStart(4, "0") + "P1Z5"; }   // two clients, one GSTIN
    cos.push({company: name, gstin, client_id: id, linked_at: "2026-12-01T00:00:00Z"});
    for (let y = 0; y < years; y++) cos.push({company: name + " (FY " + (2018 + y) + "-" + (19 + y) + ")", gstin, client_id: null, linked_at: null});
    // a company linked in the Tally page's list only (the taken ids of its own name are left out)
    if (i % 17 === 8) pane.push({company: name + " (FY 2018-19)", gstin, client_id: id});
    if (i % 19 === 9) pane.push({company: name + " Branch", gstin, client_id: id});
  }
  return {companies, cos, pane};
}

const run = (fn, f) => {
  const calls = [];
  const c = load(html, ["GSTIN_RE"].concat(SHARED_NAMES, ["gstinKey", "gstinMatch", "linkTried", "tallyAutoClient", "tallyLinkCtx", "linkByGstin"])).ctx;
  c.S = {companies: f.companies};
  c.TLight = {st: {cos: f.cos}};
  c.TCloud = {on: () => true, pane: {companies: f.pane}, rpc: (n, a) => { calls.push([n, a.p_company, a.p_client]); return new Promise(() => {}); }};
  vm.runInContext(BEFORE, c);
  const t0 = performance.now(); fn(c); const ms = performance.now() - t0;
  return {calls, ms, c};
};

const f = firm(1000, 2);
console.log("made-up firm: %d clients, %d companies (%d not linked), %d in the Tally page's list", Object.keys(f.companies).length, f.cos.length, f.cos.filter(c => !c.client_id).length, f.pane.length);
// each timed read: the best of 3 after a first read in the same page (each run() is a fresh page, cold: 207-224 ms on CI)
const reads = (code) => { const r = run(c => vm.runInContext(code, c), f), first = r.calls.slice(), ms = [0, 1, 2].map(() => { const t0 = performance.now(); vm.runInContext(code, r.c); return performance.now() - t0; });
  return {calls: first, again: r.calls.length - first.length, first: r.ms, ms: Math.min(...ms)}; };
const was = reads("__old.oldLinkByGstin(TLight.st.cos)"), now = reads("linkByGstin(TLight.st.cos)");
const same = JSON.stringify(was.calls) === JSON.stringify(now.calls);
ok(same && now.calls.length > 50 && !now.again, "1. the same links asked of the cloud as the code before: " + same + " (" + now.calls.length + " links, before " + was.calls.length + "; asked again at later reads: " + now.again + ")");
ok(now.ms < LINK_MS && now.first < FIRST_MS, "2. linkByGstin over " + f.cos.length + " companies, a later read: " + Math.round(now.ms) + " ms (at most " + LINK_MS + "); the first read " + Math.round(now.first) + " ms (at most " + FIRST_MS + "; the code before " + Math.round(was.ms) + " ms a later read, " + Math.round(was.first) + " the first)");

// 3. tallyAutoClient alone, as its other callers ask it, company by company
const one = run(() => {}, f).c;
let n = 0, diff = [];
f.cos.concat(f.pane).forEach(r => {
  const q = {name: r.company, gstin: r.gstin}, a = vm.runInContext("__old.oldTallyAutoClient", one)(q), b = vm.runInContext("tallyAutoClient", one)(q);
  const k = (m) => (m ? m.client.id + ":" + m.why : "-");
  n++; if (k(a) !== k(b) && diff.length < 3) diff.push([r.company, k(a), k(b)]);
});
ok(!diff.length, "3. tallyAutoClient without a call's ctx as before, for " + n + " companies" + (diff.length ? ": differ " + JSON.stringify(diff) : ""));

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
