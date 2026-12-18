// node tests/run_mis_no_client_open.js - next-fix-mis-noco (07-Dec-2026). The MIS and the audit worked out for a
// client's books while no client is open (Home / Today: S.coId null), and while ANOTHER client is open, for books whose
// meta holds no company name. Staging said "Cannot read properties of undefined (reading 'name')" from MIS.madeCalc in
// the MIS's run on its own (Audit.autoSlice): CO() is the client open, and there was none. Made-up books only
// (tests/audit_fixture.js); CO() and PostRun are the app's own here, not a test's stand-in.
//   1. MIS.run with no client open: no throw, the pack names the client the books belong to (b.cid);
//   2. with another client open: still the books' client, never the one open;
//   3. the MIS's run on its own (MIS.autoStart, in its steps) with no client open: a pack is kept, nothing is said as failed;
//   4. books of a client this browser does not know (removed): the name is blank, no throw;
//   5. books whose meta holds the Tally company's name: that name, as before;
//   6. the figures are the same whoever is open (the result code and the pack but for its name and time);
//   7. Audit.jeXml (the journal entries as a Tally file) with no client open: no throw, the books' client's name.
"use strict";
process.env.TDSDESK_CACHE = process.env.TDSDESK_CACHE || "/dev/null";
const vm = require("vm"), {load, HTML} = require("./harness"), {makeBooks, finish} = require("./audit_fixture");
const NAMES = ["RENDER_GEN", "BOOKS_REV", "drawStamp", "REACT_SCOPE", "reactScopeEnd", "reactScope", "perRender", "memoScope", "num", "r2", "xesc", "esc", "MONTHS", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "Books", "LedMaster", "Audit", "MIS", "TDS", "Certs", "GSTR", "GSTAdv", "GSTRev", "GSTAmend",
  "GST2B", "INR", "NORM_CACHE", "normName", "normNameRaw", "nameSim", "gramsOf", "gfN", "Parties", "FS", "GSTSet", "GSTF", "GSTQ", "PostRun", "D", "CO", "AS26", "GSTCMP", "GSTAPI", "TDSRate", "TDSInt", "GSTIN_RE", "TDSFiled", "ClosedP",
  "BOOKS_KEYS", "AuditWP", "TDSWatch", "TDSSep", "TDSTally", "noPanRate", "NO_PAN_RATE", "AIH", "istParts", "p2ist", "istDay", "istToday"];
const {ctx, x} = load(HTML, NAMES); require("./harness").withItc(ctx);   // (the page's 3B carries its table-4 credit: MIS.gstOk)
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
// the page's timers: a queue, run task by task
let Q = [];
ctx.setTimeout = (f) => { Q.push(f); return Q.length; };
const drain = () => { let k = 0; while (Q.length && k++ < 200000) Q.shift()(); };
// no Web Worker in node: the run is worked out here in its steps (Audit.autoLocal), the path the staging error took
ctx.Engine = {WAIT: {}, can: () => false, say(){}, sleep(f){ f(); }};
vm.runInContext("globalThis.saveBooks = function(){ BOOKS_REV++; };", ctx); ctx.whoAmI = () => "t"; ctx.S.data = {}; ctx.render = () => {};
const toasts = []; ctx.toast = (m) => { toasts.push(String(m)); };
const reported = []; ctx.window = {__fincomReport: (e, g) => reported.push([String(e && e.message), g])};
const cerr = console.error; console.error = (...a) => { reported.push(["console", a.map(String).join(" ")]); };
const S = ctx.S, M = x.MIS, f = makeBooks(), b = f.books, MINE = f.company.name, OTHER = "Made-up Other Client LLP";
S.books = b; S.companies = {cfix: f.company, cother: {id: "cother", name: OTHER}};
S.coId = "cfix"; finish(f, x);                       // the fixture's filed returns, worked out with its client open
const say = e => String((e && e.message) || e);
const run = () => { try { return M.run(f.from, f.to, "test"); } catch (e){ return {err: say(e)}; } };
ok(!(b.meta || {}).company && b.cid === "cfix" && vm.runInContext("PostRun.cur", ctx) === null, "the books: of client cfix, no company name in their meta; no post run");

// 1. no client open
S.coId = null;
const r1 = run();
ok(!r1.err && r1.company === MINE, "1. no client open: the MIS is worked out and names the books' client (" + (r1.err || r1.company) + ")");
// 2. another client open
S.coId = "cother";
const r2 = run();
ok(!r2.err && r2.company === MINE, "2. another client open: the pack names the books' client, not the one open (" + (r2.err || r2.company) + ")");
// 3. the run on its own, in its steps, with no client open
S.coId = null; delete b.mis; reported.length = 0; Q = [];
M.AUTO.SLICE_MS = 0;
M.autoStart(b, {from: f.from, to: f.to, how: "on its own (test)"}, 1);
const j3 = M.auto; drain();
const l3 = (b.mis || {}).last;
ok(!!j3 && !j3.err && M.auto === null && !!l3 && l3.company === MINE && l3.how === "on its own (test)" && !reported.length,
  "3. the run on its own with no client open: a pack kept, named for the books' client, nothing said as failed (" + (j3 && j3.err ? say(j3.err) : l3 ? l3.company : "no pack") + "; said: " + JSON.stringify(reported).slice(0, 160) + ")");
// 4. books of a client this browser does not know
b.cid = "cgone";
const r4 = run();
ok(!r4.err && r4.company === "", "4. books of a client not in this browser, another open or none: a blank name, no other client's (" + (r4.err || JSON.stringify(r4.company)) + ")");
S.coId = "cother"; const r4b = run();
ok(!r4b.err && r4b.company === "", "   and with another client open: blank too (" + (r4b.err || JSON.stringify(r4b.company)) + ")");
b.cid = "cfix";
// 5. the Tally company's name in the books' meta
b.meta.company = "Made-up Tally Company Name"; S.coId = null;
const r5 = run();
ok(!r5.err && r5.company === "Made-up Tally Company Name", "5. the Tally company's name in the books: that name, as before (" + (r5.err || r5.company) + ")");
delete b.meta.company;
// 6. the same figures whoever is open
S.coId = "cfix";
const r6 = run(), flat = r => JSON.stringify(Object.assign({}, r, {at: "", company: ""}));
ok(!r6.err && !r1.err && r6.company === MINE && r6.code === r1.code && flat(r6) === flat(r1), "6. the client's own page open: the same pack as with none open (code " + r6.code + " / " + r1.code + ")");
// 7. the audit's journal entries as a Tally file
S.coId = null;
let x7 = ""; try { x7 = x.Audit.jeXml([]); } catch (e){ x7 = "threw: " + say(e); }
ok(x7.includes("<SVCURRENTCOMPANY>" + x.xesc(MINE) + "</SVCURRENTCOMPANY>"), "7. Audit.jeXml with no client open: the books' client's name (" + x7.slice(0, 60) + ")");
S.coId = "cother";
try { x7 = x.Audit.jeXml([]); } catch (e){ x7 = "threw: " + say(e); }
ok(x7.includes("<SVCURRENTCOMPANY>" + x.xesc(MINE) + "</SVCURRENTCOMPANY>") && !x7.includes(x.xesc(OTHER)), "   and with another client open: never the open client's name");
console.error = cerr;
console.log("\n" + (fails ? fails + " FAILED" : "all passed")); process.exit(fails ? 1 : 0);
