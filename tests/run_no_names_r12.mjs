// node tests/run_no_names_r12.mjs - next-fix-no-names, fix round 2 of the run after check round 1 (06-Dec):
//   M7 (corruption 1, leaks 2, labels-actions 3): a login's code is made from the firm and the login alone. A new login
//      paired on the shared server (by hand, or by FinCom's own key step) never moves the code of a login already shown,
//      a prune hands none over, and every login reads the same whatever other logins and keys the firm has
//   L1 (corruption low 1): TAKEN OUT in the next round (it kept an earlier person's login on the page, run_no_names_r13 H1):
//      a Go file error naming the person's OWN profile folder stays as written only while their login is known
//   L2 (leaks low 2): a computer's name with a hyphen counts in a folder's name even with a letter before it ("OldLAP-7");
//      one of letters and digits only still needs no letter before it ("Data1" kept)
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r12" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => null, on: () => true };
G.Cloud = { st: { firm: "firm-r12" } };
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
let NOW = Date.UTC(2026, 11, 6, 9); const realNow = Date.now; Date.now = () => NOW; const later = () => (NOW += 3000);
let T0 = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + (T0++) * 3600e3).toISOString();
const put = (l) => { const c = JSON.parse(JSON.stringify(l)); TCloud.pane.devices = c; TLight.st.all = c; TLight.st.devs = c.filter((d) => !d.revoked); later(); return c; };
const fresh = () => { PcName.memo = { k: null }; };
const key = (id, host, user, others, at) => { const bs = { ["g-" + id]: { computer: host, user: host + "\\" + user } };
  (others || []).forEach((u) => (bs["g-" + id + "-" + u] = { computer: host, user: host + "\\" + u }));
  return { id, name: host + " \u00b7 " + user, created_at: at || ts(), info: { computer: host, user: host + "\\" + user, beat: { computer: host, windowsUser: host + "\\" + user }, bridges: bs } }; };
// the old 3-character code, to make clashing logins (the cases that moved before)
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
const code3 = (s) => { let o = ""; for (let i = 0; i < 3; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(s + "\u0001" + i) % A.length]; } return o; };
const clash = (ident, pre) => { const w = code3("lg|firm-r12|" + ident); for (let i = 0; i < 2e6; i++) { const u = pre + i; if (u !== ident && code3("lg|firm-r12|" + u) === w) return u; } return ""; };
// every login shown, by its short form
const shown = (ks) => { fresh(); put(ks); const o = {}; ks.forEach((d) => Object.values(d.info.bridges).forEach((b) => { const u = b.user.split("\\").pop().toLowerCase(); if (o[u] === undefined) o[u] = PcName.login(d.id, b.user); })); return o; };
const moved = (a, b) => Object.keys(a).filter((u) => b[u] !== undefined && a[u] !== b[u]).map((u) => u + " " + a[u] + " -> " + b[u]);

console.log("== M7: a login joining never moves a code already shown");
{ // labels-actions newcomer: anita on her own computer, a clashing newcomer pairs a new key on the old server
  T0 = 0; const a = "qxanita", nw = clash(a, "qxnew"); const k0 = key("k0", "QXSRV", "qxowner"), k1 = key("k1", "QXPC2", a);
  const s1 = shown([k0, k1]), s2 = shown([k0, k1, key("k2", "QXSRV", nw)]), s3 = shown([k0, k1, key("k2b", "QXPC7", nw)]);
  ok(!!nw && moved(s1, s2).length === 0, "a newcomer pairs on the server: moved " + J(moved(s1, s2)));
  ok(moved(s1, s3).length === 0, "a newcomer on a new computer: moved " + J(moved(s1, s3))); }
{ // FinCom's own key step (TCloud.autoOwn): the newcomer's bridge reports through meena's key, then its own key is made
  T0 = 0; const a = "qxanita", u = clash(a, "qxtemp"); const k0 = key("k0", "QXSRV", "qxowner"), k1 = key("k1", "QXPC2", a), k2 = key("k2", "QXSRV", "qxmeena", [u]);
  const s1 = shown([k0, k1, k2]), s2 = shown([k0, k1, k2, key("k3", "QXSRV", u)]);
  ok(!!u && moved(s1, s2).length === 0, "FinCom's own key step: moved " + J(moved(s1, s2)));
  // the cloud's 60-day prune of the old entry (the bridge on meena's key gone): nothing moves and nothing is handed over
  const k2p = key("k2", "QXSRV", "qxmeena"); k2p.created_at = k2.created_at; const k3 = key("k3", "QXSRV", u); k3.created_at = new Date(Date.UTC(2026, 0, 1) + 3 * 3600e3).toISOString();
  const s3 = shown([k0, k1, k2p, k3]);
  const handed = Object.keys(s3).filter((x) => Object.keys(s2).some((y) => y !== x && s2[y] === s3[x] && s3[y] !== s2[y]));
  ok(moved(s2, s3).length === 0 && handed.length === 0, "the old entry pruned: moved " + J(moved(s2, s3)) + ", handed " + J(handed)); }
{ // corruption newmember: qxamit on QXPC3 (proven first), a clashing new member pairs on the server; and on the same server
  T0 = 0; const a = "qxamit", n = clash(a, "qxnew"); const k0 = key("k0", "QXSRV", "qxowner"), k1 = key("k1", "QXPC3", a);
  const s1 = shown([k0, k1]), s2 = shown([k0, k1, key("k2", "QXSRV", n)]);
  ok(!!n && moved(s1, s2).length === 0, "a new member on the old server: moved " + J(moved(s1, s2)));
  T0 = 0; const j0 = key("j0", "QXPC1", "qxboss"), j1 = key("j1", "QXSRV", "qxmeena"), m = clash("qxmeena", "qxjoin");
  const t1 = shown([j0, j1]), t2 = shown([j0, j1, key("j2", "QXSRV", m)]);
  ok(!!m && moved(t1, t2).length === 0, "a newer member on the same server: moved " + J(moved(t1, t2))); }
{ // a bridge of a new Windows user on an OLDER key (before: moved the code of a login paired on a newer key)
  T0 = 0; const b = "qxbob", z = clash(b, "qxz"); const k0 = key("k0", "QXSRV", "qxowner"), k1 = key("k1", "QXPC4", b);
  const s1 = shown([k0, k1]), s2 = shown([key("k0", "QXSRV", "qxowner", [z], k0.created_at), k1]);
  ok(!!z && moved(s1, s2).length === 0 && s2[z] !== s2[b], "a new user's bridge on an older key: moved " + J(moved(s1, s2)) + ", " + z + " " + J(s2[z])); }
{ // the property itself: a login reads the same alone and among 40 others in any order, clashing ones included
  const users = Array.from({ length: 40 }, (_, i) => "qxu" + i).concat([clash("qxu3", "qxc"), clash("qxu7", "qxd")]);
  const alone = {}; users.forEach((u, i) => { T0 = 0; Object.assign(alone, shown([key("s" + i, "QXPC" + i, u)])); });
  let bad = [];
  for (let r = 0; r < 4; r++) { T0 = 0; const ord = users.slice().sort((x, y) => code3(r + x).localeCompare(code3(r + y)) || x.localeCompare(y));
    const ks = ord.map((u, i) => key("r" + r + "k" + i, i % 3 ? "QXSRV" : "QXPC" + (i % 7), u)); const s = shown(ks); bad = bad.concat(moved(alone, s)); }
  ok(bad.length === 0, "42 logins in 4 orders read as each does alone: differ " + J(bad.slice(0, 4)));
  // logins whose old 3 characters clashed are as unlikely to read alike as any two (not the old code with 2 added)
  let same = 0; for (let i = 0; i < 150; i++) { const a = "qxp" + i, b = clash(a, "qxq" + i + "_"); T0 = 0; const s = shown([key("p" + i, "QXSRV", a, [b])]); if (s[a] === s[b]) same++; }
  ok(same === 0, "150 logins and a login of the same old 3 characters each: " + same + " pairs read alike");
  const all = Object.values(alone); ok(new Set(all).size === all.length && all.every((l) => /^Windows login [A-Z0-9]{5}$/.test(l)), "and each its own 5 characters " + J(all.slice(0, 3))); }
{ // a keyless login (a place's, in the two-places box) reads the same before and after a clashing key is paired
  T0 = 0; const k0 = key("k0", "QXSRV", "qxowner"); fresh(); put([k0]); const free = clash("qxowner", "qxfree");
  const p = { data_folder: "D:\\TallyData", computer: "QXSRV", windows_user: "QXSRV\\" + free }, b1 = PcName.folder(p, []);
  const nk = clash(free, "qxlate"); fresh(); put([k0, key("k1", "QXPC5", nk)]); const b2 = PcName.folder(p, []);
  ok(b1 === b2, "a login no key holds: " + J(b1) + " then " + J(b2)); }

console.log("== L1: the person's own folder in a file error, their login known or not");
{ T0 = 0; fresh(); put([key("k1", "QXSRV", "qxowner"), key("k2", "QXSRV", "qxpriya")]);
  const e = "open C:\\Users\\qxowner\\AppData\\Local\\FinCom\\x.json: Access is denied.", o = "open C:\\Users\\qxpriya\\AppData\\x.json: Access is denied.";
  Bridge.st.user = "QXSRV\\qxowner"; const a = PcName.scrub(e, "", true);
  Bridge.st.user = ""; later(); const b = PcName.scrub(e, "", true), c = PcName.scrub(o, "", true);
  // (the login not known: no earlier login is kept, so the folder is said in the generic words; run_no_names_r13 H1)
  ok(a === e && !/qxowner/.test(b), "own folder kept as written while the login is known " + J(a === e) + "; not known: " + J(b));
  ok(!/qxpriya/.test(c), "another login's folder still not named: " + J(c)); Bridge.st.user = ""; }

console.log("== L2: a computer's name with a hyphen after a letter in a folder's name");
{ T0 = 0; fresh(); put([key("d1", "LAP-7", "qxa"), key("d2", "QX-PC1", "qxb"), key("d3", "A1", "qxc"), key("d4", "PC10", "qxd")]);
  const box = (f) => PcName.folder({ data_folder: "D:\\" + f, computer: "LAP-7", windows_user: "LAP-7\\qxa" }, []);
  const hide = ["OldLAP-7", "TallyQX-PC1", "OldLAP-7 books"].filter((f) => /, folder /.test(box(f)));
  ok(hide.length === 0, "folders holding 'LAP-7' or 'QX-PC1' after a letter not named: shown " + J(hide));
  const keep = ["Data1", "PC100", "LAP-77", "FY-2526"].filter((f) => !/, folder /.test(box(f)));
  ok(keep.length === 0, "ordinary folders kept: lost " + J(keep)); }

Date.now = realNow;
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
