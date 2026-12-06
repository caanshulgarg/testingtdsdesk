// node tests/run_no_names_r11.mjs - next-fix-no-names, fix round 1 of the run after check round 2 (06-Dec):
//   H6/M4 (labels-actions r2 high 6, leaks r2 medium 4). The list of the firm's computer names (PcName.allHosts, used by
//      the two-places box's folder rule and the bracketed-holder rule) is made again whenever the computer keys change or a
//      beat brings new words for a key, never kept from the first time it was asked: a key paired later, a list read after
//      a first job line, a computer renamed in a beat, a bridge added on a key
//   M7 (labels-actions r2 medium 7, corruption r2 low 1). Written down, not changed: a new login paired on a computer that
//      already had a key may move the code of a clashing login whose key is newer than that computer's first key; such a
//      move never hands a code to another person (the cases are checked here so the limit stays exactly that)
//   L2 (corruption r2 low 2). A computer's name with a digit or a hyphen counts inside a folder's name only where no letter
//      or digit comes before it and no digit after it: "Data1", "PC100", "DELL-10 old" named; "QX-PC1data" not
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r11" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => null, on: () => true };
G.Cloud = { st: { firm: "firm-r11" } };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => null };
G.document = { visibilityState: "visible" };
const { PcName } = await import(path.join(LIB, "pcName.js"));
await import(path.join(LIB, "pcLabels.js"));
G.FCPcs = Object.assign({}, G.FCPcs, { hereDev: () => "", ownDev: () => "" });

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
// the page's clock, moved on by hand (the label memo looks again at most every 2 s)
let NOW = Date.UTC(2026, 11, 6, 9); const realNow = Date.now; Date.now = () => NOW; const later = () => (NOW += 3000);
let T0 = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + (T0++) * 3600e3).toISOString();
// the cloud's list read again (TLight.refresh: new arrays), WITHOUT the memo reset a reload would give
const put = (l) => { const c = JSON.parse(JSON.stringify(l)); TCloud.pane.devices = c; TLight.st.all = c; TLight.st.devs = c.filter((d) => !d.revoked); later(); return c; };
const fresh = () => { PcName.memo = { k: null }; };
const key = (id, host, user, others, at) => { const bs = { ["g-" + id]: { computer: host, user: host + "\\" + user } };
  (others || []).forEach((u) => (bs["g-" + id + "-" + u] = { computer: host, user: host + "\\" + u }));
  return { id, name: host + " \u00b7 " + user, created_at: at || ts(), info: { computer: host, user: host + "\\" + user, beat: { computer: host, windowsUser: host + "\\" + user }, bridges: bs } }; };
const box = (f, c, u) => PcName.folder({ data_folder: f, computer: c || "QXSRV", windows_user: u || "QXSRV\\qxowner" }, []);
const named = (s) => /, folder /.test(s);

console.log("== H6/M4: the firm's computer names made again when the keys change");
{ fresh(); T0 = 0; const k1 = key("k1", "QXSRV", "qxowner");
  put([k1]);
  const a = box("D:\\TallyData\\QX-PC9 books"), j0 = PcName.scrub("Sent to the computer it was for (QX-PC9 (main)).", "/jobs");
  ok(named(a), "before QX-PC9 is known its folder is an ordinary one: " + J(a));
  put([k1, key("k2", "QX-PC9", "qxpriya")]);
  const b = box("D:\\TallyData\\QX-PC9 books"), j1 = PcName.scrub("Sent to the computer it was for (QX-PC9 (main)).", "/jobs");
  ok(!/qx-pc9/i.test(b.replace(/^a data folder on [^,(]*/, "")), "a key paired later, no reload: its computer's folder is not named " + J(b));
  ok(!/QX-PC9/.test(j1), "and the bracketed holder naming it is removed " + J(j1) + " (was " + J(j0) + ")"); }
{ // a job line drawn before the keys are read (the list empty then)
  fresh(); T0 = 0; put([]); PcName.scrub("Waits for a computer that may post (see (1) and (2)).", "/jobs");
  put([key("k1", "QXSRV", "qxowner", ["qxrohit"]), key("k2", "QX-PC1", "qxpriya")]);
  const o = [box("D:\\TallyData\\QXSRV-qxrohit"), box("D:\\QX-PC1data")], t = PcName.scrub("Waits for a computer that may post (QX-PC1 (main)).", "/jobs");
  ok(o.every((s) => !named(s)), "keys read after a first job line: 'QXSRV-qxrohit' and 'QX-PC1data' not named " + J(o));
  ok(!/QX-PC1/.test(t), "and '(QX-PC1 (main))' removed " + J(t)); }
{ // a bridge added on a key (the list read again)
  fresh(); T0 = 0; const k1 = key("k1", "NWS144", "qxowner"); put([k1]);
  const a = box("D:\\TallyData\\LAPTOP-ravi", "NWS144", "NWS144\\qxowner");
  const k1b = JSON.parse(JSON.stringify(k1)); k1b.info.bridges["g-lap"] = { computer: "LAPTOP", user: "LAPTOP\\ravi" }; put([k1b]);
  const b = box("D:\\TallyData\\LAPTOP-ravi", "NWS144", "NWS144\\qxowner");
  ok(!named(b) && PcName.allHosts().has("laptop"), "a bridge on LAPTOP added to a key: its folder not named " + J([a, b]) + " " + J([...PcName.allHosts()])); }
{ // the computer renamed, its key's info replaced inside the same list (as TLight.beatIn does: a new info, the list kept)
  fresh(); T0 = 0; const ks = put([key("k1", "QXSRV", "qxowner"), key("k2", "QX-OLD2", "qxpriya")]);
  const a = box("D:\\QX-REN7 data", "QX-OLD2", "QX-OLD2\\qxpriya");
  [TLight.st.devs, TCloud.pane.devices].forEach((l) => l.forEach((d) => { if (d.id !== "k2") return; d.info = Object.assign({}, d.info, { computer: "QX-REN7" }); d.info.beat = Object.assign({}, d.info.beat, { computer: "QX-REN7" }); }));
  later();
  const b = box("D:\\QX-REN7 data", "QX-OLD2", "QX-OLD2\\qxpriya");
  ok(named(a) && !named(b), "a beat names the computer QX-REN7: its folder is no longer named " + J([a, b]));
  void ks; }

console.log("== M7: a new login on a computer that had a key (written down: may move, never hands over)");
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
const code3 = (s) => { let o = ""; for (let i = 0; i < 3; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(s + "\u0001" + i) % A.length]; } return o; };
const clash = (ident, pre) => { const w = code3("lg|firm-r11|" + ident); for (let i = 0; i < 2e6; i++) { const u = pre + i; if (u !== ident && code3("lg|firm-r11|" + u) === w) return u; } return ""; };
const shown = (ks) => { fresh(); put(ks); const o = {}; ks.forEach((d) => Object.values(d.info.bridges).forEach((b) => { const l = PcName.login(d.id, b.user); if (o[b.user.toLowerCase()] === undefined) o[b.user.toLowerCase()] = l; })); return o; };
const handed = (a, b) => { const out = []; for (const [u, l] of Object.entries(b)) for (const [v, k] of Object.entries(a)) if (u !== v && l === k) out.push(v + " " + k + " -> " + u); return out; };
{ T0 = 0; const nw = clash("qxanita", "qxnew"); const k0 = key("k0", "QXSRV", "qxowner"), k1 = key("k1", "QXPC2", "qxanita");
  const a = shown([k0, k1]), b = shown([k0, k1, key("k2", "QXSRV", nw)]);
  ok(!!nw && handed(a, b).length === 0, "a clashing newcomer pairs on the old server: qxanita " + J(a["qxpc2\\qxanita"]) + " -> " + J(b["qxpc2\\qxanita"]) + ", handed " + J(handed(a, b)));
  T0 = 0; const k2 = key("k2", "QXSRV", "qxmeena", [nw]); const c = shown([k0, k1, k2]), d = shown([k0, k1, k2, key("k3", "QXSRV", nw)]);
  ok(handed(c, d).length === 0 && handed(a, d).length === 0, "FinCom's own key step for that newcomer: handed " + J(handed(c, d).concat(handed(a, d)))); }

console.log("== L2: a computer's name with a digit or a hyphen inside a longer folder name");
{ fresh(); T0 = 0; put([key("d1", "PC10", "qxa"), key("d2", "A1", "qxb"), key("d3", "S2", "qxc"), key("d4", "DELL-1", "qxd"), key("d5", "FY-25", "qxe"), key("d6", "QX-PC1", "qxf")]);
  const keep = ["Data1", "TallyData1", "Sales2", "Clients2", "PC100", "MyPC10data", "FY-2526", "DELL-10 old"].filter((f) => !named(box("D:\\" + f, "PC10", "PC10\\qxa")));
  ok(keep.length === 0, "ordinary folders kept: lost " + J(keep));
  const hide = ["QX-PC1data", "PC10", "PC10 old", "old_PC10", "DELL-1 books", "A1-qxb"].filter((f) => named(box("D:\\" + f, "PC10", "PC10\\qxa")));
  ok(hide.length === 0, "a folder holding such a computer's name is not named: shown " + J(hide)); }

Date.now = realNow;
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
