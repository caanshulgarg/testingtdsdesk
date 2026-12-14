// node tests/run_bridge_rekey_app.js - next-fix-bridge-rekey (staging 14-Dec-2026, a shared Windows server): one Windows
// login's bridge was on four computer keys at once, three of them silent for hours, every one still listing the same
// company open (its last heartbeat said so). The bridge a posting goes through (TCloud.postTargetFor, src/js/49; the
// Payroll page's bridgeState reads it through TCloud.postThrough) must be the live one: the most recent heartbeat with the
// company open, never one silent for more than 3 minutes while a live one has it open. Made-up firm, logins and keys only.
//   1. four keys made by the poster, three silent: the live one, whichever order the computers were read in
//   2. the poster's link (tally_member_bridges) on a silent bridge with the company open: the live one
//   3. an owner's pick on the Post screen that has gone silent: the live one; a live pick: kept
//   4. no live bridge has the company open: as before (the most recent heard), so the page says it is offline
// AUDIT_SRC: another src/js folder (the code before the fix: parts 2 and 3 fail there).
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
process.env.TDSDESK_NO_FIXCACHE = process.env.TDSDESK_NO_FIXCACHE || "1";
const {load} = require("./harness");
const SRC = process.env.AUDIT_SRC || path.join(__dirname, "..", "src", "js");
const html = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rekey-app-")), "index.html");
fs.writeFileSync(html, '<script id="app-main">\n' + ["00-core.js", "49-tally-cloud.js"].map(f => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n") + "\n</script>");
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
console.log("== 4. no live bridge has it open");
ctx.S.postTarget = {}; setDevs([S1, S2, S3, dev("d-live", "go-aaaa00000001", 0.2, ["SOME OTHER CO"])]);
ok(T.postTargetFor("c1") === "go-dddd00000004", "4. the most recent heard with it open, as before: " + T.postTargetFor("c1"));
(async () => {
  console.log("== 5. a key the bridge refused is removed (no pile of keys)");
  // FinCom Bridge 2.5.28 refuses a key it cannot keep (its settings cannot be saved; FinCom's cloud refused its hello): the
  // page's automatic hand-over (TCloud.auto) removes the key it just made, as the one-click connect (rekey) does
  const calls = [];
  ctx.Bridge = {on: () => true, up: () => true, ensureProven: async () => true, st: {computer: "PC-MADEUP", user: "PC-MADEUP\\madeup"}, cfg: () => ({bridgeId: "go-aaaa00000001"}),
    call: async (p, body) => { calls.push(["bridge", p, body ? "post" : "get"]); if (!body) return {connected: false, url: ""};
      throw {code: "bridge", message: "FinCom Bridge cannot save its settings, so it would lose this key at its next start."}; }};
  T.on = () => true; T.ingestUrl = () => "https://example.invalid/functions/v1/tally-ingest"; T.autoAt = 0; T.autoBusy = false;
  T.rpc = async (fn, a) => { calls.push([fn, a]); return fn === "tally_device_create" ? {id: "d-new-1", key: "fcd_" + "1".repeat(48)} : {ok: true}; };
  await T.auto();
  const rv = calls.filter(c => c[0] === "tally_device_revoke");
  ok(rv.length === 1 && rv[0][1].p_id === "d-new-1", "5. refused by the bridge: the key just made removed (" + JSON.stringify(calls.map(c => c[0] === "bridge" ? c[1] + ":" + c[2] : c[0])) + ")");
  ok(/cannot save its settings/.test(String(T.autoErr || "")), "5. the bridge's words kept for the page (" + T.autoErr + ")");
  // no answer in time is not a refusal: the key is kept (the bridge may still be saying hello with it)
  calls.length = 0; T.autoAt = 0;
  ctx.Bridge.call = async (p, body) => { calls.push(["bridge", p]); if (!body) return {connected: false, url: ""}; throw {code: "bridge_down", message: "FinCom Bridge did not answer in time."}; };
  await T.auto();
  ok(!calls.some(c => c[0] === "tally_device_revoke"), "5. no answer in time: the key kept");
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
