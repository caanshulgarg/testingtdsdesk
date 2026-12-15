// node tests/run_cloudpost_earlier.mjs - next-fix-exact-rewrite (15-Dec-2026): CloudPost.run (src/js/51-tally-queue.js)
// marks an entry an EARLIER posting holds (the cloud's dupes, migration 184: not queued with this press's contents) with
// fromJob, so a caller whose entry may carry other contents under the same id (Tally Payroll's parts) never takes that
// posting's answer as the new one's. The press's own entries carry no mark. Made-up ids only.
import fs from "fs"; import vm from "vm"; import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const ctx = { console, Promise, JSON, Map, Set, Date, Math, String, Array, Object, Number, Uint8Array, crypto: { randomUUID: () => "own-0000-1111" },
  setTimeout: (f) => { Promise.resolve().then(f); return 0; }, clearTimeout() {}, lsGet: () => null, lsSet() {}, lsDel() {}, postMarkNew() {}, render() {}, toast() {}, postCloudSay: (m) => String(m) };
const rows = { "own-0000-1111": { id: "own-0000-1111", status: "done", results: [{ id: "v-new", ok: true }] }, "j-earlier": { id: "j-earlier", status: "failed", results: [{ id: "dc-tp-202611-c1-p1", ok: false, message: "Cost Centre 'Made Up E6' does not exist!" }] } };
ctx.Cloud = { api: async (q) => { const id = /id=eq\.([^&]+)/.exec(q)[1]; return rows[id] ? [rows[id]] : []; } };
ctx.TCloud = { postTargetFor: () => "", rpc: async () => ({ ok: true, dupes: [{ id: "dc-tp-202611-c1-p1", job: "j-earlier", status: "running" }] }) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(HERE, "..", "src/js/51-tally-queue.js"), "utf8") + "\n;globalThis.CloudPost = CloudPost;", ctx, { filename: "51-tally-queue.js" });
const out = await ctx.CloudPost.run("c1", { vouchers: [{ id: "dc-tp-202611-c1-p1", xml: "<VOUCHER/>" }, { id: "v-new", xml: "<VOUCHER/>" }] });
const held = out.results.find((r) => r.id === "dc-tp-202611-c1-p1"), mine = out.results.find((r) => r.id === "v-new");
ok(held && held.fromJob === "j-earlier" && /Made Up E6/.test(held.message), "an entry an earlier posting holds: its answer marked fromJob (the earlier posting's), not this press's");
ok(mine && mine.ok === true && !("fromJob" in mine), "the press's own entry: no mark");
console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
