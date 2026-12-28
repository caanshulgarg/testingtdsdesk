// node tests/run_no_names_r14.mjs - next-fix-no-names, fix round 2 of the run after check round 1 (06-Dec):
//   L5 (leaks low 5, corruption low 2, labels low 10): a file error that names a profile folder while this person's own
//      login is not known says "a Windows login's folder" (true whether the folder is theirs or not); "another Windows
//      login's folder" only when their own login is known and the folder is not theirs
//   L4 (corruption low 4): the kept login codes are emptied with every new list of computers
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r14" }, account: { me: { role: "staff" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => null, on: () => true };
G.Cloud = { st: { firm: "firm-r14" } };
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
const ERR = "open C:\\Users\\qxmeena\\Documents\\gst.xlsx: Access is denied.";
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: "k" + i, name: "QXSRV \u00b7 qxuser" + i, created_at: "2026-01-0" + (i + 1) + "T00:00:00Z",
  info: { computer: "QXSRV", user: "QXSRV\\qxuser" + i, bridges: {} } }));
const put = (l) => { TCloud.pane.devices = l; TLight.st.all = l; TLight.st.devs = l; return l; };

console.log("== L5: a profile folder while the person's own login is not known");
{ put(mk(2)); Bridge.st.user = "";
  const a = PcName.scrub(ERR, "", true), b = PcName.scrub(ERR, "", false), h = PcName.scrub("Could not be brought in (error): " + ERR, "held");
  ok(a === "open a file in a Windows login\u2019s folder: Access is denied.", "this browser's own bridge's answer: true either way " + J(a));
  ok(b === a, "another bridge's words: the same " + J(b));
  ok(h === "Could not be brought in (error): open a file in a Windows login\u2019s folder: Access is denied.", "a held reason: the same " + J(h));
  ok(![a, b, h].some((x) => /qxmeena|another/i.test(x)), "no login named, nothing called another's");
  // their own login known: their folder as written, another's said so
  Bridge.st.user = "QXSRV\\qxmeena";
  const c = PcName.scrub(ERR, "", true), d = PcName.scrub("open C:\\Users\\qxuser1\\x.json: Access is denied.", "", true);
  ok(c === ERR, "own login known, own folder: kept as written " + J(c));
  ok(d === "open a file in another Windows login\u2019s folder: Access is denied.", "own login known, another's folder: said so " + J(d));
  Bridge.st.user = ""; }

console.log("== L4: the kept login codes go with the list they were made for");
{ put(mk(3)); for (let i = 0; i < 3; i++) PcName.loginCode("QXSRV\\qxuser" + i, "k" + i);
  const m1 = PcName.get(), s1 = m1.lcc, c0 = PcName.loginCode("QXSRV\\qxuser0", "k0");
  ok(!!s1 && s1.size === 3, "three codes kept for this list (" + (s1 && s1.size) + ")");
  put(mk(1)); const m2 = PcName.get();
  ok(!m2.lcc || (m2.lcc !== s1 && m2.lcc.size === 0), "a new list: the store starts empty (" + (m2.lcc ? m2.lcc.size : "none") + ")");
  ok(PcName.loginCode("QXSRV\\qxuser0", "k0") === c0, "and the same login reads the same: " + J(c0)); }

Date.now = realNow;
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
