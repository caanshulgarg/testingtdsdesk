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
//      out: a fresh voucher is built and sent without X (never the refused part again), its own answer shown; Tally naming
//      X again, who is not in that voucher, is said so (leaving X out does not help), and X is not offered to leave out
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
const LIVE = key("d-live", ME, "go-bbbb00000002", "PC-MADEUP\\loginb", 0.2, [CO], "2.5.27");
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
ok(b.state === "ok" && b.id === "bridge:go-bbbb00000002" && b.cloud, "1. not left on Checking: through the cloud, the live bridge, 2.5.27 (" + b.state + " " + b.id + " " + b.words + ")");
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
ok(b.state === "none" && b.retry && /computers/.test(b.words) && b.words !== TPost.CHECKING && !/PC-MADEUP|login/i.test(b.words), "2. settled: why, in plain words, with a retry (" + b.words + ")");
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
  asks.length = 0; r = await TPost.ensureBridgeKnown(co, {}, { TCloud: F });
  ok(r === true && !asks.length, "3. both known: nothing asked (" + asks.join() + ")");
  asks.length = 0; r = await TPost.ensureBridgeKnown(co, { force: true }, { TCloud: F });
  ok(asks.join() === "status!,computers", "3. Check again: both asked again (" + asks.join() + ")");
  F = fake({ st: {}, pane: { devices: null, err: "" }, hang: true }); asks.length = 0;
  const t0 = Date.now(); r = await TPost.ensureBridgeKnown(co, { limit: 300 }, { TCloud: F });
  ok(r === false && Date.now() - t0 < 2000, "3. a read that never answers: given up after the limit (" + (Date.now() - t0) + " ms)");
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
  const drafts = {}, posts = [], log = [];
  const refuseX = (v) => ({ id: v.id, ok: false, created: 0, exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre '" + X + "' does not exist!" });
  let answer = refuseX;
  const A = { postGate: () => ({ ok: true }), postCompany: () => "ZZ Made Up Traders", me: () => "Made-up Person", plainWhy: (m) => String(m || ""), tallyIdOf: (x) => String(x.vchId || ""),
    clientLedgers: async () => [{ name: "Salary Payable" }], Drafts: { get: (cid, id) => drafts[id] || null, load: async () => Object.values(drafts), save: async (cid, d) => { drafts[d.id] = JSON.parse(JSON.stringify(d)); return true; } } };
  const gw = { Bridge: { st: { version: "2.5.27", state: "ok" }, cfg: () => ({}), post: async (pl) => { posts.push(pl); return { ok: true, results: [answer(pl.vouchers[0])] }; } },
    TCloud: { on: () => true, has: () => false }, Cloud: { api: async (p) => (/^night_entries/.test(String(p)) ? [JSON.parse(JSON.stringify(E))] : []) } };
  const env = (o) => Object.assign({ g: gw, A, rpc: async (fn) => { log.push(fn); return { ok: true }; }, co: { id: "c1", payrollMethod: { value: "tally" }, payHeadPlan: { "earn:Basic": "Basic Pay", pt: "Professional Tax" } },
    recheck: async () => "", books: { salary: ROWS }, pay: { employees: ROWS.map((r) => ({ name: r.name })), heads: HEADS }, readMonth: async () => ({ parts: {}, dayAt: {} }), prior: [], again: { stillAsChecked: async () => "" } }, o || {});
  let r = await TPost.approveTallyPayroll(E, env());
  ok(!r.ok && posts.length === 1 && posts[0].vouchers[0].xml.includes(X) && /FinCom’s copy of Tally has/.test(r.why), "5. the whole month: refused naming X, who was in it (" + String(r.why).slice(0, 90) + ")");
  r = await TPost.approveTallyPayroll(E, env({ exclude: [X] }));
  const sent = posts[1] && posts[1].vouchers[0];
  ok(posts.length === 2 && !!sent && !sent.xml.includes(X) && TPw.validatePayrollXml(sent.xml).length === 0, "5. the others: a fresh voucher sent, without X (" + (sent ? (sent.xml.match(/<EMPLOYEENAME>/g) || []).length + " employees, " + sent.id : "none") + ")");
  ok(sent && (sent.xml.match(/<EMPLOYEENAME>/g) || []).length === 2 && drafts[sent.id] && drafts[sent.id].sent.xml === sent.xml, "5. the draft keeps the voucher sent now, not the refused one");
  answer = refuseX;
  const p1 = (r.proof || [])[0] || {};
  ok(!r.ok && p1.state === "failed" && (p1.notInVoucher || []).includes(X) && /not in the voucher FinCom sent/.test(r.why) && !/FinCom’s copy of Tally has “Asha Verma”/.test(r.why), "5. Tally naming X again, not in that voucher: said so, its own answer (" + String(r.why).slice(0, 140) + ")");
  answer = (v) => ({ id: v.id, ok: true, created: 1, vchId: "201", word: "In Tally" });
  r = await TPost.approveTallyPayroll(E, env({ exclude: [X] }));
  ok(r.ok && r.partial && (r.waiting || []).includes(X) && /Tally created 1/.test(r.words), "5. Tally taking it: posted, X waiting for Tally (" + r.words + ")");
}

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
