// node tests/run_no_names_r13.mjs - next-fix-no-names, fix round 1 of the run after check round 2 (06-Dec):
//   H1 (corruption r2, high 1): no login but the viewer's own, known right now, ever keeps a profile folder as written.
//      A login this page knew earlier (the person who signed out, the firm left behind) is never kept: the next person in
//      the same tab, or the same person in another firm, never reads the earlier person's folder
//   L2 (corruption r2, low 2): a login's code is worked out once and kept (the per-list store is used)
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r13" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => null, on: () => true };
G.Cloud = { st: { firm: "firm-r13" } };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => null };
G.document = { visibilityState: "visible", addEventListener() {} };   // ownBridge.js listens for Download FinCom Bridge (4180664ba)
const { PcName } = await import(path.join(LIB, "pcName.js"));
await import(path.join(LIB, "pcLabels.js"));
G.FCPcs = Object.assign({}, G.FCPcs, { hereDev: () => "", ownDev: () => "" });

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
let NOW = Date.UTC(2026, 11, 6, 9); const realNow = Date.now; Date.now = () => (NOW += 5000);
const ERR = "open C:\\Users\\qxanshul\\Documents\\gst.xlsx: Access is denied.";
const mk = () => [
  { id: "a1", name: "QXOFFICE \u00b7 qxanshul", created_at: "2026-01-01T00:00:00Z", info: { computer: "QXOFFICE", user: "QXOFFICE\\qxanshul",
    beat: { computer: "QXOFFICE", windowsUser: "QXOFFICE\\qxanshul", error: ERR }, bridges: { ga1: { computer: "QXOFFICE", user: "QXOFFICE\\qxanshul" } } } },
  { id: "a2", name: "QXLAP \u00b7 qxravi", created_at: "2026-01-02T00:00:00Z", info: { computer: "QXLAP", user: "QXLAP\\qxravi", bridges: {} } }];
const put = (l) => { TCloud.pane.devices = l; TLight.st.all = l; TLight.st.devs = l; return l; };
const seen = () => { const l = put(mk()); l.forEach((d) => PcName.deep(d.info)); return l[0].info.beat.error; };

console.log("== H1: the next person in the same tab never reads the earlier person's folder");
{ FCOwn.bridge = () => ({ how: "paired", user: "QXOFFICE\\qxanshul", dev: { id: "a1" } }); Bridge.st.user = "QXOFFICE\\qxanshul";
  const a = seen(), a2 = PcName.scrub(ERR, "", true);
  ok(a === ERR && a2 === ERR, "the person's own folder, their login known: kept as written " + J(a));
  // signed out, the page kept; qxravi signs in, no bridge of their own
  FCOwn.bridge = () => null; Bridge.st.user = ""; S.account.me.role = "staff";
  const b = seen(), b2 = PcName.scrub(ERR, "", true), b3 = PcName.scrub(ERR, "", false);
  ok(!/qxanshul/i.test(b), "a beat's file error, next person signed in: " + J(b));
  ok(!/qxanshul/i.test(b2) && !/qxanshul/i.test(b3), "the same through scrub, own bridge or not: " + J(b2));
  ok(!("_lastMe" in PcName), "no earlier login kept on the page");
  // qxravi's own bridge now known: their own folder kept, qxanshul's still not
  Bridge.st.user = "QXLAP\\qxravi"; const mine = "open C:\\Users\\qxravi\\x.json: Access is denied.";
  ok(PcName.scrub(mine, "", true) === mine && !/qxanshul/i.test(PcName.scrub(ERR, "", true)), "the next person's own folder kept, the earlier person's not named"); }

console.log("== H1: the same person in another firm");
{ S.account.me.role = "owner"; Bridge.st.user = "QXOFFICE\\qxanshul"; S.firm.id = Cloud.st.firm = "firm-r13"; seen();
  S.firm.id = Cloud.st.firm = "firm-r13-b"; Bridge.st.user = ""; put([]);
  const c = PcName.scrub(ERR, "", true);
  ok(!/qxanshul/i.test(c), "after the firm changed, login not known: " + J(c)); S.firm.id = Cloud.st.firm = "firm-r13"; }

console.log("== L2: a login's code worked out once");
{ Bridge.st.user = ""; put(mk()); const x = PcName.loginCode("QXOFFICE\\qxanshul", "a1"), m = PcName.get(), s1 = m.lcc;
  const y = PcName.loginCode("QXOFFICE\\qxanshul", "a1");
  ok(/^Windows login [A-Z0-9]{5}$/.test(x) && x === y, "the same code each time: " + J(x));
  ok(!!s1 && s1 === PcName.get().lcc && s1.size >= 1, "kept, not worked out again"); }

Date.now = realNow;
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
