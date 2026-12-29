// node tests/run_payroll_checking_stuck.mjs - next-fix-pay-checking (staging 15-Dec-2026 ~11:40 IST): the Payroll page's
// "Post all N employees to Tally" stayed greyed with "Checking which computer will post…" and never moved on. The cloud
// itself named the right bridge (the live one on a computer key the poster made, with the company open); the page never
// got there: TPost.bridgeState (app/src/lib/payrollPost.js) took the cloud's route only when this page had read the
// client's books in the cloud (TCloud.has), asked the computers once only (and never after a failed read), and with no
// FinCom Bridge on the owner's own computer stayed "unknown" for good. Made-up firm, keys, logins and company only.
//   1. the books not read yet on this page, the computers read: the cloud's route, through the poster's live bridge
//      (2.5.27, the company open), never the poster's silent link elsewhere, never another member's key
//   2. never "Checking…" for good: once settled (the computers asked, or a few seconds), the reason in plain words and a
//      retry; a failed read of the computers says so at once
//   3. ensureBridgeKnown: asks the client's books and the computers when not known, again when forced, and gives up
//      waiting after its limit (a read that never answers)
//   4. the owner's rule kept: another member's key with the company open is never the target
//   5. (the same page, 15-Dec-2026, "Post the other 20 now, these 6 later") part 1 refused naming employee X, then X left
//      out: a fresh voucher is built and sent at once without X (never the refused part's id again), its own answer shown;
//      Tally naming X again, who is not in that voucher, is said so (leaving X out does not help). 5a: part 1 SET ASIDE in
//      Tally's Import Exceptions instead: nothing sent in another shape (accepting that copy would pay the salary twice)
//   6. review of 04202ce2c: F1 a journal's Post never held back by a bridge not known yet; F2 the page's timed ask: not
//      while hidden, a background read ({soon: true}), backing off on a persistent error (20 s, 40 s ... 5 min); F3 Approve
//      asks the books first; F4 one ask a client at a time; F5 an error's words scrubbed; F6 "Press Check again" only on
//      the page; a name ending in a line break parsed from Tally's refusal
// AUDIT_SRC: another src/js folder; AUDIT_POST: another payrollPost.js (the code before the fix: parts 1-3 fail there).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
process.env.TDSDESK_NO_FIXCACHE = process.env.TDSDESK_NO_FIXCACHE || "1";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { load } = require("./harness");
const TPost = await import(pathToFileURL(process.env.AUDIT_POST || path.join(HERE, "..", "app", "src", "lib", "payrollPost.js")).href);
const SRC = process.env.AUDIT_SRC || path.join(HERE, "..", "src", "js");
const html = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pay-checking-")), "index.html");
fs.writeFileSync(html, '<script id="app-main">\n' + ["00-core.js", "49-tally-cloud.js"].map((f) => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n") + "\n</script>");

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const { ctx, x } = load(html, ["TCloud"]);
const T = x.TCloud, ME = "u-0000-madeup-owner", OTHER = "u-0000-madeup-staff", CO = "MADEUP NEXTECH PVT LTD", CID = "cmadeup0001", now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
ctx.S = { postTarget: {}, companies: { [CID]: { id: CID, name: CO, postTo: CO } } };
ctx.Cloud = { sess: () => ({ user_id: ME }), on: () => true, st: { firm: "f-madeup" } };
ctx.fmtDateTime = (s) => String(s);
const key = (id, by, bid, login, min, open, version, revoked) => ({ id, created_by: by, revoked: !!revoked, main_bridge: bid, name: "PC-MADEUP · " + login,
  info: { computer: "PC-MADEUP", user: login, beat: { at: ago(min), open: open, bridgeId: null },
    bridges: { [bid]: { at: ago(min), user: login, computer: "PC-MADEUP", mode: "main", version, open, tallyState: open.length ? "open" : "closed", changesOnly: null } } } });
// the staging shape: the poster's link on a key of login A (silent since yesterday, the company not open there); the live
// bridge of login B on a key the poster made (the company open); three removed keys of login B; another member's key
const LINKED = key("d-linked", ME, "go-aaaa00000001", "PC-MADEUP\\logina", 1035, [], "2.5.22");
const LIVE = key("d-live", ME, "go-bbbb00000002", "PC-MADEUP\\loginb", 0.2, [CO], "2.5.30");
const GONE = [1, 2, 3].map((i) => key("d-gone" + i, ME, "go-cccc0000000" + i, "PC-MADEUP\\loginb", 1300 + i * 30, [CO], "2.5.27", true));
const ELSE = key("d-else", OTHER, "go-dddd00000004", "PC-MADEUP\\loginc", 0.1, [CO], "2.5.27");
const paneWith = (devices, more) => Object.assign({ devices, companies: [{ client_id: CID, company: CO, device_id: "d-live" }], links: [{ user_id: ME, device_id: "d-linked", bridge_id: "go-aaaa00000001" }],
  prefs: [], noTarget: false, busy: "", err: "", at: now }, more || {});
T.on = () => true;
const co = { id: CID, name: CO, postTo: CO };
// no FinCom Bridge on the owner's own computer
const g = (more) => Object.assign({ TCloud: T, Bridge: { st: { version: "", state: "off" }, cfg: () => ({}) } }, more || {});

console.log("== 1. the books not read on this page yet, the computers read");
T.st = {}; T.pane = paneWith([LINKED, LIVE, ...GONE, ELSE]);
ok(T.postTargetFor(CID) === "go-bbbb00000002", "1. the page's own rule names the live bridge of the poster's key (" + T.postTargetFor(CID) + ")");
let b = TPost.bridgeState(co, g());
ok(b.state === "ok" && b.id === "bridge:go-bbbb00000002" && b.cloud, "1. not left on Checking: through the cloud, the live bridge, 2.5.30 (" + b.state + " " + b.id + " " + b.words + ")");
T.st = { [CID]: { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: now } };
b = TPost.bridgeState(co, g());
ok(b.state === "ok" && b.id === "bridge:go-bbbb00000002", "1. the books read: the same (" + b.state + " " + b.id + ")");
T.st = { [CID]: { books: [], at: now } };
b = TPost.bridgeState(co, g());
ok(b.state !== "ok", "1. the cloud has no books of this client (read, none): not the cloud's route (" + b.state + ")");

console.log("== 2. never Checking for good");
T.st = { [CID]: { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: now } };
T.pane = paneWith(null);
b = TPost.bridgeState(co, g());
ok(b.state === "unknown" && b.words === TPost.CHECKING, "2. the computers being read: Checking… for now (" + b.state + ")");
b = TPost.bridgeState(co, g(), { settled: true });
ok(b.state === "none" && b.retry && /computers/.test(b.words) && /Check again/.test(TPost.bridgeState(co, g(), { settled: true, page: true }).words) && b.words !== TPost.CHECKING && !/PC-MADEUP|login/i.test(b.words), "2. settled: why, in plain words, with a retry (" + b.words + ")");
T.pane = paneWith(null, { err: "Failed to fetch" });
b = TPost.bridgeState(co, g());
ok(b.state === "none" && b.retry && /Failed to fetch/.test(b.words), "2. a failed read of the computers: said at once, with a retry (" + b.words + ")");
T.st = { [CID]: { books: [], at: now } }; T.pane = paneWith([LINKED, LIVE]);
b = TPost.bridgeState(co, g(), { settled: true });
ok(b.state === "none" && b.retry && b.words.includes(CO) && !/PC-MADEUP|login/i.test(b.words), "2. no books in the cloud and no bridge here, settled: said, with a retry (" + b.words + ")");
const boom = { TCloud: Object.assign(Object.create(T), { postThrough: () => { throw new Error("made-up failure"); } }) };
boom.TCloud.st = { [CID]: { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: now } }; boom.TCloud.pane = paneWith([LINKED, LIVE]);
b = TPost.bridgeState(co, g(boom), { settled: true });
ok(b.state === "none" && b.retry, "2. the page's own check failing: settled, said with a retry, never Checking (" + b.state + " " + b.words + ")");

console.log("== 3. ensureBridgeKnown");
const asks = [];
const fake = (o) => ({ on: () => true, st: o.st, pane: o.pane, has: (cid) => !!(o.st[cid] && (o.st[cid].books || []).length),
  status: async (cid, force) => { asks.push("status" + (force ? "!" : "")); o.st[cid] = { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: Date.now() }; return o.st[cid].books; },
  refreshPane: o.hang ? () => new Promise(() => {}) : async () => { asks.push("computers"); o.pane.devices = [LIVE]; o.pane.err = ""; } });
if (typeof TPost.ensureBridgeKnown !== "function") ok(false, "3. ensureBridgeKnown is there");
else {
  let F = fake({ st: {}, pane: { devices: null, err: "" } });
  let r = await TPost.ensureBridgeKnown(co, {}, { TCloud: F });
  ok(r === true && asks.join() === "status,computers", "3. books and computers not known: both asked (" + asks.join() + ")");
  TPost.asks.back.clear();
  asks.length = 0; r = await TPost.ensureBridgeKnown(co, {}, { TCloud: F });
  ok(r === true && !asks.length, "3. both known: nothing asked (" + asks.join() + ")");
  asks.length = 0; r = await TPost.ensureBridgeKnown(co, { force: true }, { TCloud: F });
  ok(asks.join() === "status!,computers", "3. Check again: both asked again (" + asks.join() + ")");
  F = fake({ st: {}, pane: { devices: null, err: "" }, hang: true }); asks.length = 0;
  const t0 = Date.now(); r = await TPost.ensureBridgeKnown(co, { limit: 300 }, { TCloud: F });
  ok(r === false && Date.now() - t0 < 2000, "3. a read that never answers: given up after the limit (" + (Date.now() - t0) + " ms)");
  TPost.asks.by.clear(); TPost.asks.back.clear();
  r = await TPost.ensureBridgeKnown(co, {}, { TCloud: Object.assign(fake({ st: {}, pane: { devices: null } }), { on: () => false }) });
  ok(r === false, "3. the cloud not on: nothing asked");
}

console.log("== 4. the owner's rule");
T.st = { [CID]: { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: now } };
T.pane = paneWith([LINKED, ...GONE, ELSE]);
b = TPost.bridgeState(co, g(), { settled: true });
ok(b.id !== "bridge:go-dddd00000004" && T.postTargetFor(CID) !== "go-dddd00000004", "4. another member's key with the company open: never the target (" + b.state + " " + b.id + ")");
T.pane = paneWith([LINKED, LIVE, ELSE], { links: [] });
ok(T.postTargetFor(CID) === "go-bbbb00000002", "4. no link at all: the live bridge of the poster's own key (" + T.postTargetFor(CID) + ")");

console.log("== 5. part 1 refused naming X, then the others posted without X");
{
  const TPw = await import(pathToFileURL(path.join(HERE, "..", "app", "src", "lib", "tallyPayroll.js")).href);
  const row = (name, basic, pt) => ({ name, month: "202610", date: "2026-10-31", earn: { Basic: basic }, ded: {}, gross: basic, tds: 0, profTax: pt, pf: 0, esi: 0, net: basic - pt });
  const ROWS = [row("Rohan Madeup", 30000, 200), row("Asha Verma", 20000, 200), row("Neha Madeup", 25000, 200)], X = "Asha Verma";
  const HEADS = { "Basic Pay": { type: "Earnings for Employees" }, "Professional Tax": { type: "Deductions from Employees", stat: "Professional Tax" } };
  const gross = ROWS.reduce((s, r) => s + r.gross, 0), net = ROWS.reduce((s, r) => s + r.net, 0);
  const E = { id: "n1", client_id: "c1", source: "payroll", dedupe: "payroll:202610", state: "ready", voucher: { type: "Payroll", kind: "tallyPayroll", period: "202610", date: "20261031", party: "Salary Payable", gross, net, n: 3 } };
  // one run of the page's presses: its own drafts, sends and Tally answer
  const stand = (ver, first) => {
    const drafts = {}, posts = [], log = [], st = { answer: first };
    const A = { postGate: () => ({ ok: true }), postCompany: () => "ZZ Made Up Traders", me: () => "Made-up Person", plainWhy: (m) => String(m || ""), tallyIdOf: (x) => String(x.vchId || ""),
      clientLedgers: async () => [{ name: "Salary Payable" }], Drafts: { get: (cid, id) => drafts[id] || null, load: async () => Object.values(drafts), save: async (cid, d) => { drafts[d.id] = JSON.parse(JSON.stringify(d)); return true; } } };
    const gw = { Bridge: { st: { version: ver, state: "ok" }, cfg: () => ({}), post: async (pl) => { posts.push(pl); return { ok: true, results: [st.answer(pl.vouchers[0])] }; } },
      TCloud: { on: () => true, has: () => false }, Cloud: { api: async (p) => (/^night_entries/.test(String(p)) ? [JSON.parse(JSON.stringify(E))] : []) } };
    const env = (o) => Object.assign({ g: gw, A, rpc: async (fn) => { log.push(fn); return { ok: true }; }, co: { id: "c1", payrollMethod: { value: "tally" }, payHeadPlan: { "earn:Basic": "Basic Pay", pt: "Professional Tax" } },
      recheck: async () => "", books: { salary: ROWS }, pay: { employees: ROWS.map((r) => ({ name: r.name })), heads: HEADS }, readMonth: async () => ({ parts: {}, dayAt: {} }), prior: [], again: { stillAsChecked: async () => "" } }, o || {});
    return { drafts, posts, st, env };
  };
  const P1 = "dc-tp-202610-c1-p1", ids = (posts) => posts.map((p) => p.vouchers[0].id);
  // stale since 4aaba78a6 / 62e410ddf / 745b24a48 (owner 16-Dec-2026, "it should go at any cost"): a reply in which Tally
  // made nothing releases the id at once (no day read first), and a part Tally SET ASIDE in its Import Exceptions is never
  // sent again in another shape: accepting that copy in Tally would book the salary twice. So: (a) set aside naming X,
  // the others are not sent at all, said plainly; (b) refused outright (errors, nothing set aside), the others go at once
  // under a fresh id without X, part 1's id never again.
  const parkX = (v) => ({ id: v.id, ok: false, created: 0, exceptions: 1, needsReview: true, accepted: true, message: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre '" + X + "' does not exist!" });
  const refuseX = (v) => ({ id: v.id, ok: false, created: 0, errors: 1, message: "Tally's reply: created 0 of 1, errors 1: Cost Centre '" + X + "' does not exist!" });
  for (const ver of ["2.5.30", "2.5.34"]) {
    const s = stand(ver, parkX);
    let r = await TPost.approveTallyPayroll(E, s.env());
    ok(!r.ok && s.posts.length === 1 && s.posts[0].vouchers[0].xml.includes(X), "5a. bridge " + ver + ": the whole month set aside naming X: one send, not ok (" + String(r.why).slice(0, 80) + ")");
    r = await TPost.approveTallyPayroll(E, s.env({ exclude: [X] }));
    ok(!r.ok && s.posts.length === 1 && /Import Exceptions/.test(r.why) && /does not send it again/.test(r.why) && !Object.values(s.drafts).some((d) => d.retiredBy), "5a. bridge " + ver + ": X left out after a set-aside: nothing sent again (no salary booked twice), said, part 1 not retired (" + String(r.why).slice(0, 120) + ")");
  }
  const { drafts, posts, st, env } = stand("2.5.30", refuseX);
  let r = await TPost.approveTallyPayroll(E, env());
  ok(!r.ok && posts.length === 1 && posts[0].vouchers[0].xml.includes(X) && /FinCom’s copy of Tally has/.test(r.why), "5. the whole month: refused naming X, who was in it (" + String(r.why).slice(0, 90) + ")");
  r = await TPost.approveTallyPayroll(E, env({ exclude: [X] }));
  const sent = posts[1] && posts[1].vouchers[0];
  ok(posts.length === 2 && !!sent && sent.id !== P1 && !sent.xml.includes(X) && TPw.validatePayrollXml(sent.xml).length === 0, "5. the others: one fresh voucher sent at once under a fresh id, without X (" + (sent ? (sent.xml.match(/<EMPLOYEENAME>/g) || []).length + " employees, " + sent.id : "none") + ")");
  ok(sent && (sent.xml.match(/<EMPLOYEENAME>/g) || []).length === 2 && drafts[sent.id] && drafts[sent.id].sent.xml === sent.xml && drafts[P1].retiredBy, "5. the draft keeps the voucher sent now, not the refused one (part 1's retired)");
  ok(Object.values(drafts).some((d) => d.heldBack && (d.heldBack.names || []).includes(X) && d.id !== sent.id && d.id !== P1), "5. X kept waiting for Tally under its own part id");
  const p1 = (r.proof || []).find((x) => x.id === sent.id) || {};
  ok(!r.ok && p1.state === "failed" && (p1.notInVoucher || []).includes(X) && /not in the voucher FinCom sent/.test(r.why) && !/FinCom’s copy of Tally has “Asha Verma”/.test(r.why), "5. Tally naming X again, not in that voucher: said so, its own answer (" + String(r.why).slice(0, 140) + ")");
  st.answer = (v) => ({ id: v.id, ok: true, created: 1, vchId: "201", word: "In Tally" });
  r = await TPost.approveTallyPayroll(E, env({ exclude: [X] }));
  ok(r.ok && r.partial && (r.waiting || []).includes(X) && /Tally created 1/.test(r.words), "5. Tally taking it (as a new entry again): posted, X waiting for Tally (" + (r.words || r.why) + ")");
  const later = posts.slice(1).map((p) => p.vouchers[0]);
  ok(posts.length === 3 && new Set(ids(posts)).size === 3 && !later.some((v) => v.id === P1 || v.xml.includes(X)), "5. every send under its own id: part 1's never again, X never sent after being left out (" + ids(posts).join(", ") + ")");
}

console.log("== 6. review of 04202ce2c");
{
  T.st = { [CID]: { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: now } }; T.pane = paneWith(null);
  const settledB = TPost.bridgeState(co, g(), { settled: true });
  ok(TPost.journalBridgeWait(settledB) === "" && TPost.journalBridgeWait({ state: "none", words: "no bridge of yours" }) === "no bridge of yours" && TPost.journalBridgeWait({ state: "unknown", words: TPost.CHECKING }) === "",
    "F1. a journal's Post: held back only by a bridge known to be missing, never by one not known yet");
  ok(!/Check again/.test(settledB.words) && /Check again/.test(TPost.bridgeState(co, g(), { settled: true, page: true }).words), "F6. Press Check again only on the page (" + settledB.words + ")");
  T.pane = paneWith(null, { err: "PC-MADEUP\\loginb could not be reached" });
  const sg = g({ PcName: { scrub: (t) => String(t).replace(/PC-MADEUP\\\w+/g, "a computer") } });
  const eb = TPost.bridgeState(co, sg, { page: true });
  ok(!/PC-MADEUP|loginb/.test(eb.words) && /a computer could not be reached/.test(eb.words), "F5. an error's words scrubbed (" + eb.words + ")");
  ok(JSON.stringify(TPost.refusedCentres("Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Neha Madeup\r\n' does not exist!")) === JSON.stringify(["Neha Madeup"]), "low. a name ending in a line break parsed");

  // F2 / F4: a fake cloud whose computers' read fails every time
  let clock = 1000000, n = { status: 0, pane: 0 }, how = [], vis = "visible", release = null;
  const st = {}, pane = { devices: null, err: "" };
  const F = { on: () => true, st, pane, has: () => !!(st[CID] && (st[CID].books || []).length),
    status: async () => { n.status++; st[CID] = { books: [{ book: "bk1", from: "2026-04-01" }], at: clock }; },
    refreshPane: async (o) => { n.pane++; how.push(o && o.soon ? "soon" : "full"); if (release) await release; pane.err = "Failed to fetch"; } };
  const gg = { TCloud: F, document: { get visibilityState() { return vis; } }, now: () => clock };
  TPost.asks.by.clear(); TPost.asks.back.clear();
  let r = await TPost.ensureBridgeKnown(co, { timed: true }, gg);
  ok(r === false && n.pane === 1 && how[0] === "soon", "F2. a timed ask: a background read of the computers ({soon: true}) (" + how.join() + ")");
  const counts = [];
  for (let t = 0; t < 10 * 60; t += 20) { clock += 20000; await TPost.ensureBridgeKnown(co, { timed: true }, gg); counts.push(n.pane); }
  ok(n.pane <= 6, "F2. a persistent error over 10 minutes of 20-second asks: backed off to " + n.pane + " reads, not 30 (" + counts.filter((c, i) => i === 0 || c !== counts[i - 1]).join(",") + ")");
  const b = TPost.asks.back.get(CID);
  ok(b && b.wait === TPost.ASK_MAX_MS, "F2. the wait doubles up to 5 minutes (" + (b && b.wait) + " ms)");
  const before = n.pane; clock += TPost.ASK_MAX_MS + 1; vis = "hidden";
  r = await TPost.ensureBridgeKnown(co, { timed: true }, gg);
  ok(r === false && n.pane === before, "F2. the tab hidden: nothing asked");
  vis = "visible"; r = await TPost.ensureBridgeKnown(co, { force: true }, gg);
  ok(n.pane === before + 1 && how[how.length - 1] === "full", "F2. Check again: asked at once, a full read, whatever the back-off (" + how[how.length - 1] + ")");
  let open; release = new Promise((x) => { open = x; }); const k = n.pane;
  const p1 = TPost.ensureBridgeKnown(co, { force: true }, gg), p2 = TPost.ensureBridgeKnown(co, { force: true }, gg), p3 = TPost.ensureBridgeKnown(co, {}, gg);
  ok(p1 === p2 && p2 === p3, "F4. one ask a client at a time: the one going on is returned");
  open(); await p1; release = null;
  ok(n.pane === k + 1, "F4. two presses while it runs: one read (" + (n.pane - k) + ")");
  pane.err = ""; pane.devices = [LIVE]; F.refreshPane = async () => { n.pane++; pane.err = ""; };
  clock += TPost.ASK_MAX_MS + 1; r = await TPost.ensureBridgeKnown(co, { force: true }, gg);
  ok(r === true && !TPost.asks.back.has(CID), "F2. known again: the back-off forgotten");

  // F3: Approve asks the client's books first when this page has not read them
  const st3 = {}, calls3 = [];
  const T3 = Object.create(T); T3.st = st3; T3.pane = paneWith([LINKED, LIVE]);
  T3.status = async (cid) => { calls3.push("status"); st3[cid] = { books: [{ book: "bk1", company: CO, from: "2026-04-01" }], at: Date.now() }; return st3[cid].books; };
  T3.refreshPane = async () => { calls3.push("computers"); };
  TPost.asks.by.clear(); TPost.asks.back.clear();
  const r3 = await TPost.approveTallyPayroll({ id: "n9", client_id: CID, dedupe: "payroll:202610", voucher: { kind: "tallyPayroll", period: "202610" } },
    { g: { TCloud: T3, Bridge: { st: { version: "", state: "off" }, cfg: () => ({}) } }, co, A: { postGate: () => ({ ok: false, why: "gate" }) } });
  ok(r3.why === "gate" && !calls3.length, "F3. (the gate first, as before: nothing asked when it says no)");
  const r4 = await TPost.approveTallyPayroll({ id: "n9", client_id: CID, dedupe: "payroll:202610", voucher: { kind: "tallyPayroll", period: "202610" } },
    { g: { TCloud: T3, Bridge: { st: { version: "", state: "off" }, cfg: () => ({}) } }, co, A: { postGate: () => ({ ok: true }), postCompany: () => CO, Drafts: { load: async () => [] }, clientLedgers: async () => [] }, prior: [], recheck: async () => "stop here" });
  ok(calls3[0] === "status" && r4.why === "stop here", "F3. Approve: the client's books asked first, then the bridge known (" + calls3.join() + "; " + r4.why + ")");
}

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
