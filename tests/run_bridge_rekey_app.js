// node tests/run_bridge_rekey_app.js - next-fix-bridge-rekey (staging 14-Dec-2026, a shared Windows server): one Windows
// login's bridge was on four computer keys at once, three of them silent for hours, every one still listing the same
// company open (its last heartbeat said so). The bridge a posting goes through (TCloud.postTargetFor, src/js/49; the
// Payroll page's bridgeState reads it through TCloud.postThrough) must be the live one: the most recent heartbeat with the
// company open, never one silent for more than 3 minutes while a live one has it open. Made-up firm, logins and keys only.
//   1. four keys made by the poster, three silent: the live one, whichever order the computers were read in
//   2. the poster's link (tally_member_bridges) on a silent bridge with the company open: the live one
//   3. an owner's pick on the Post screen that has gone silent: the live one; a live pick: kept
//   4. no live bridge has the company open: as before (the most recent heard), so the page says it is offline
//   4b. (R4) this browser's own bridge, live with the company open, before a link to another login's bridge
// AUDIT_SRC: another src/js folder (the code before the fix: parts 2 and 3 fail there).
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
process.env.TDSDESK_NO_FIXCACHE = process.env.TDSDESK_NO_FIXCACHE || "1";
const {load} = require("./harness");
const SRC = process.env.AUDIT_SRC || path.join(__dirname, "..", "src", "js");
const html = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rekey-app-")), "index.html");
fs.writeFileSync(html, '<script id="app-main">\n' + ["00-core.js", "49-tally-cloud.js"].map(f => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n") + "\n</script>");
const html2 = () => { const h = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rekey-app-b-")), "index.html");
  fs.writeFileSync(h, '<script id="app-main">\n' + ["00-core.js", "24-tally-bridge.js"].map(f => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n") + "\n</script>"); return h; };
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const {ctx, x} = load(html, ["TCloud"]);
const T = x.TCloud, ME = "u-0000-madeup-owner", CO = "MADE UP TRADERS PVT LTD", now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
ctx.S = {postTarget: {}, companies: {c1: {id: "c1", name: CO, postTo: CO}}};
ctx.Cloud = {sess: () => ({user_id: ME})};
ctx.fmtDateTime = (s) => String(s);
const dev = (id, bid, min, open) => ({id, created_by: ME, revoked: false, main_bridge: bid, name: "PC-MADEUP · PC-MADEUP\\madeup",
  info: {bridges: {[bid]: {at: ago(min), user: "PC-MADEUP\\madeup", computer: "PC-MADEUP", mode: "main", version: "2.5.27", open: open || [CO]}}}});
const LIVE = dev("d-live", "go-aaaa00000001", 0.2), S1 = dev("d-old1", "go-bbbb00000002", 400), S2 = dev("d-old2", "go-cccc00000003", 370), S3 = dev("d-old3", "go-dddd00000004", 340);
const setDevs = (l) => { T.pane = Object.assign({}, T.pane || {}, {devices: l, companies: [{client_id: "c1", company: CO}], links: T.pane && T.pane.links || [], prefs: [], noTarget: false}); };

console.log("== 1. four keys of one login, three silent");
for (const order of [[LIVE, S1, S2, S3], [S3, S2, S1, LIVE], [S1, LIVE, S3, S2]]) {
  setDevs(order); T.pane.links = [];
  ok(T.postTargetFor("c1") === "go-aaaa00000001", "1. the live bridge (" + order.map(d => d.id).join(",") + "): " + T.postTargetFor("c1"));
}
console.log("== 2. the poster's link on a silent bridge");
setDevs([S1, S2, S3, LIVE]); T.pane.links = [{user_id: ME, device_id: "d-old3", bridge_id: "go-dddd00000004"}];
ok(T.postTargetFor("c1") === "go-aaaa00000001", "2. the live one, not the silent link: " + T.postTargetFor("c1"));
T.pane.links = [{user_id: ME, device_id: "d-live", bridge_id: "go-aaaa00000001"}];
ok(T.postTargetFor("c1") === "go-aaaa00000001", "2. a live link: kept");
console.log("== 3. an owner's pick that has gone silent");
T.pane.links = []; ctx.S.postTarget = {c1: "go-bbbb00000002"};
ok(T.postTargetFor("c1") === "go-aaaa00000001", "3. the live one, not the silent pick: " + T.postTargetFor("c1"));
const OTHER = dev("d-other", "go-eeee00000005", 0.5); OTHER.info.bridges["go-eeee00000005"].user = "PC-MADEUP\\someone";
setDevs([LIVE, S1, OTHER]); ctx.S.postTarget = {c1: "go-eeee00000005"};
ok(T.postTargetFor("c1") === "go-eeee00000005", "3. a live pick: kept (" + T.postTargetFor("c1") + ")");
console.log("== 3b. another login's live bridge is never chosen for a silent one");
setDevs([S1, OTHER]); ctx.S.postTarget = {c1: "go-bbbb00000002"}; T.pane.links = [];
ok(T.postTargetFor("c1") === "go-bbbb00000002", "3b. a silent pick, the only live one another login's: the pick as before (" + T.postTargetFor("c1") + ")");
ctx.S.postTarget = {}; T.pane.links = [{user_id: ME, device_id: "d-old1", bridge_id: "go-bbbb00000002"}];
ok(T.postTargetFor("c1") !== "go-eeee00000005", "3b. a silent link: never another login's live bridge (" + T.postTargetFor("c1") + ")");
const ELSE = dev("d-else", "go-ffff00000006", 0.3); ELSE.info.bridges["go-ffff00000006"].computer = "PC-ELSEWHERE";
setDevs([S1, ELSE]); ctx.S.postTarget = {c1: "go-bbbb00000002"}; T.pane.links = [];
ok(T.postTargetFor("c1") === "go-bbbb00000002", "3b. the same login on another computer is not the same bridge (" + T.postTargetFor("c1") + ")");
T.pane.links = [];
console.log("== 4. no live bridge has it open");
ctx.S.postTarget = {}; setDevs([S1, S2, S3, dev("d-live", "go-aaaa00000001", 0.2, ["SOME OTHER CO"])]);
ok(T.postTargetFor("c1") === "go-dddd00000004", "4. the most recent heard with it open, as before: " + T.postTargetFor("c1"));
console.log("== 4b. (R4) the person's own live Tally before a link to another login's on a shared server");
{
  const SRV = dev("d-srv", "go-9999000000a1", 0.2); SRV.created_by = "u-0000-madeup-other"; SRV.info.bridges["go-9999000000a1"].user = "SRV\\someone";
  const OWN = dev("d-own", "go-9999000000a2", 0.3); OWN.info.bridges["go-9999000000a2"].user = "SRV\\me";
  setDevs([SRV, OWN]); ctx.S.postTarget = {}; T.pane.links = [{user_id: ME, device_id: "d-srv", bridge_id: "go-9999000000a1"}];
  ok(T.postTargetFor("c1") === "go-9999000000a1", "4b. no bridge on this browser: the link, as before (" + T.postTargetFor("c1") + ")");
  ctx.Bridge = {cfg: () => ({url: "http://127.0.0.1:9101", key: "k", bridgeId: "go-9999000000a2"}), proven: {"http://127.0.0.1:9101": Date.now()}};
  ok(T.postTargetFor("c1") === "go-9999000000a2", "4b. this browser's own bridge, live with the company open: it (" + T.postTargetFor("c1") + ")");
  OWN.info.bridges["go-9999000000a2"].open = ["SOME OTHER CO"]; setDevs([SRV, OWN]);
  ok(T.postTargetFor("c1") === "go-9999000000a1", "4b. its Tally without the company: the link (" + T.postTargetFor("c1") + ")");
  OWN.info.bridges["go-9999000000a2"].open = [CO]; OWN.info.bridges["go-9999000000a2"].at = ago(30); setDevs([SRV, OWN]);
  ok(T.postTargetFor("c1") === "go-9999000000a1", "4b. its bridge silent 30 minutes: the live link (" + T.postTargetFor("c1") + ")");
  ctx.S.postTarget = {c1: "go-9999000000a1"}; OWN.info.bridges["go-9999000000a2"].at = ago(0.1); setDevs([SRV, OWN]);
  ok(T.postTargetFor("c1") === "go-9999000000a1", "4b. an owner's pick: kept (" + T.postTargetFor("c1") + ")");
  delete ctx.Bridge; ctx.S.postTarget = {}; T.pane.links = [];
}
(async () => {
  console.log("== 5. a key is removed only when the bridge said it did not take it, and nothing is bound to it");
  // FinCom Bridge 2.5.28 answers a key it did not take (its settings cannot be saved; FinCom's cloud refused its hello)
  // with notTaken: true; Bridge.call carries it. The page's automatic hand-over (TCloud.auto) then reads the key back and
  // removes it only when no bridge is on it (no line in info.bridges, no tally_bridge_ids row). Anything else keeps it
  const calls = [];
  const db = {info: {}, ids: []};
  ctx.Cloud = {sess: () => ({user_id: ME}), api: async (p) => { calls.push(["api", p]);
    if (/^tally_devices\?/.test(p)) return [{id: "d-new-1", info: db.info}];
    if (/^tally_bridge_ids\?/.test(p)) return db.ids;
    return []; }};
  let thrown = null;
  ctx.Bridge = {on: () => true, up: () => true, ensureProven: async () => true, st: {computer: "PC-MADEUP", user: "PC-MADEUP\\madeup"}, cfg: () => ({bridgeId: "go-aaaa00000001"}),
    call: async (p, body) => { calls.push(["bridge", p, body ? "post" : "get"]); if (!body) return {connected: false, url: ""}; throw thrown; }};
  T.on = () => true; T.ingestUrl = () => "https://example.invalid/functions/v1/tally-ingest";
  T.rpc = async (fn, a) => { calls.push([fn, a]); return fn === "tally_device_create" ? {id: "d-new-1", key: "fcd_" + "1".repeat(48)} : {ok: true}; };
  const run = async (e, info, ids) => { calls.length = 0; thrown = e; db.info = info; db.ids = ids; T.autoAt = 0; T.autoBusy = false; await T.auto(); return calls.filter(c => c[0] === "tally_device_revoke"); };
  const NOT = {code: "bridge", notTaken: true, message: "FinCom Bridge cannot save its settings, so it would lose this computer key when it next starts."};
  let rv = await run(NOT, {}, []);
  ok(rv.length === 1 && rv[0][1].p_id === "d-new-1", "5. not taken, nothing bound: removed (" + JSON.stringify(calls.map(c => c[0] === "bridge" ? c[1] + ":" + c[2] : c[0] === "api" ? c[1].split("?")[0] : c[0])) + ")");
  ok(/cannot save its settings/.test(String(T.autoErr || "")), "5. the bridge's words kept for the page (" + T.autoErr + ")");
  rv = await run({code: "bridge", message: "The bridge answered with error 502."}, {}, []);
  ok(!rv.length, "5. an error without notTaken (5xx, not JSON, a failed hello after a move): the key kept");
  rv = await run(NOT, {bridges: {"go-aaaa00000001": {user: "PC-MADEUP\\madeup"}}}, []);
  ok(!rv.length, "5. not taken, but a bridge is on the key (info.bridges): kept");
  rv = await run(NOT, {}, [{bridge_id: "go-aaaa00000001"}]);
  ok(!rv.length, "5. not taken, but bound in tally_bridge_ids: kept");
  ctx.Cloud.api = async () => { throw new Error("offline"); };
  rv = await run(NOT, {}, []);
  ok(!rv.length, "5. not taken, the key could not be read back: kept");
  rv = await run({code: "bridge_down", message: "FinCom Bridge did not answer in time."}, {}, []);
  ok(!rv.length, "5. no answer in time: the key kept");

  console.log("== 6. Bridge.call carries the bridge's notTaken");
  const B = load(html2(), ["Bridge"]);
  const BR = B.x.Bridge;
  B.ctx.PcName = {scrub: (s) => s, deep: () => {}};
  BR.ensureProven = async () => true; BR.cfg = () => ({url: "http://127.0.0.1:9100", key: "k"});
  B.ctx.setTimeout = setTimeout; B.ctx.clearTimeout = clearTimeout; B.ctx.AbortController = AbortController;
  const answer = (status, j) => { B.ctx.fetch = async () => ({status, ok: status >= 200 && status < 300, json: async () => { if (j === null) throw new Error("not JSON"); return j; }}); };
  const err = async () => { try { await BR.call("/cloudlink", {url: "u", key: "k"}, 1000); return null; } catch (e) { return e; } };
  answer(409, {ok: false, notTaken: true, error: "not taken"});
  let e = await err();
  ok(e && e.code === "bridge" && e.notTaken === true, "6. 409 notTaken: carried (" + JSON.stringify(e) + ")");
  answer(502, {ok: false, error: "FinCom's cloud did not accept this computer"});
  e = await err();
  ok(e && e.code === "bridge" && e.notTaken !== true, "6. 502 without it: not carried");
  answer(500, null);
  e = await err();
  ok(e && e.notTaken !== true, "6. not JSON: not carried");
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
