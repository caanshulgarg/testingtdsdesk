// node tests/run_update_now_app.mjs - FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now through FinCom's
// cloud carries the client pressed (src/js/49-tally-cloud.js TCloud.wantUpdate): tally-ingest's wake "now" first; a cloud
// without it (400), or not reached, asks tally_want_update as before. Every caller of TCloud.rpc("tally_want_update") goes
// this way. Made-up client only.
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const posts = [], apis = [];
let ingest = async () => ({ ok: true, asked: 1, devices: 1, companies: ["MADE UP CO"] });
const noop = () => 0;
const ctx = vm.createContext({ console, Promise, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop,
  domLoading: () => true, document: { addEventListener() {} },
  Cloud: { api: async (p, o) => { apis.push([p, o.body]); return { ok: true, devices: 2 }; } } });
vm.runInContext(fs.readFileSync(path.join(HERE, "..", "src/js/49-tally-cloud.js"), "utf8") + "\n;globalThis.__T = {TCloud, TCloudUp};", ctx);
const { TCloud, TCloudUp } = ctx.__T;
TCloudUp.post = async (body, who) => { posts.push([body, who]); return ingest(); };

let j = await TCloud.rpc("tally_want_update", { p_client: "c-made-up" });
ok(posts.length === 1 && JSON.stringify(posts[0][0]) === '{"kind":"wake","what":"now","client":"c-made-up"}' && JSON.stringify(posts[0][1]) === "{}", "the press goes as wake now with the client (" + JSON.stringify(posts) + ")");
ok(apis.length === 0 && j.ok === true && j.devices === 1 && j.companies[0] === "MADE UP CO", "answered as the RPC's {ok, devices} (" + JSON.stringify(j) + ")");
ingest = async () => ({ ok: true, asked: 0, notLinked: true });
j = await TCloud.rpc("tally_want_update", { p_client: "c-made-up" });
ok(j.ok === false && apis.length === 0, "no computer asked: ok false, the RPC not asked again");
ingest = async () => { const e = new Error("Say what: open, active or ledgers."); e.status = 400; throw e; };
j = await TCloud.rpc("tally_want_update", { p_client: "c-made-up" });
ok(apis.length === 1 && apis[0][0] === "rpc/tally_want_update" && apis[0][1].p_client === "c-made-up" && j.ok === true && j.devices === 2, "an older cloud: tally_want_update as before (" + JSON.stringify(apis) + ")");
j = await TCloud.rpc("tally_want_update", { p_client: "c-made-up", press: true });
ok(JSON.stringify(posts[posts.length - 1][0]) === '{"kind":"wake","what":"now","client":"c-made-up","press":true}' && JSON.stringify(apis[apis.length - 1][1]) === '{"p_client":"c-made-up"}',
  "a person's press: press in the wake; the RPC (an older cloud) gets the client only (" + JSON.stringify(apis) + ")");
await TCloud.rpc("tally_status", { p_client: "c-made-up" });
ok(apis.length === 3 && apis[2][0] === "rpc/tally_status" && posts.length === 4, "any other function: the RPC as before");
console.log(fails ? "\nFAILED: " + fails : "\nPASSED");
process.exit(fails ? 1 : 0);
