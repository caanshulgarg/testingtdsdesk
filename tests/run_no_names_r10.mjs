// node tests/run_no_names_r10.mjs - next-fix-no-names, fix round 1 of check round 3:
//   M1 (corruption r2). A login that only a bridge brought, on an older key, never has its shown code handed to the login
//      of a key paired later whose code clashes: when FinCom cannot prove which of two clashing logins came first, neither
//      keeps the short code (a code once shown never names another person)
//   M2 (labels-actions r2, S1/S2/S3). FinCom's own key step on a shared server (autoOwn: a member whose bridge reports
//      through another member's key gets a key of their own) moves no code and hands none over; random firm events never
//      hand a shown code to another login
//   lows: one person's login reported on two keys of different computers reads alike (leaks r2); the two-places box never
//      names a data folder that holds a computer's name inside a longer word; ports.go:639 cut short says "your login" for
//      the person's own; the migration-54 holders keep a bracket pair with another pair inside it when the holder is not
//      the "computer · login" shape
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r10" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => (G.__local ? { device: { id: G.__local } } : null), on: () => true };
G.Cloud = { st: { firm: "firm-r10" } };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => null };
G.document = { visibilityState: "visible", addEventListener() {} };   // ownBridge.js listens for Download FinCom Bridge (4180664ba)
const { PcName } = await import(path.join(LIB, "pcName.js"));
await import(path.join(LIB, "pcLabels.js"));
G.FCPcs = Object.assign({}, G.FCPcs, { hereDev: () => G.__local || "", ownDev: () => "" });

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
let T0 = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + (T0++) * 3600e3).toISOString();
function set(list, o) {
  o = o || {}; const c = JSON.parse(JSON.stringify(list));
  TCloud.pane.devices = c; TLight.st.all = c; TLight.st.devs = c.filter((d) => !d.revoked);
  G.__local = o.local || ""; Bridge.st = { user: o.me || "", computer: o.computer || "" };
  FCOwn.LOCALB = { list: (o.loc || []).map((b) => ({ bridgeId: b })) }; PcName.memo = { k: null };
}
// a key "HOST · user" with its own bridge and the bridges of other Windows users of the same computer
const key = (id, host, user, others, at) => { const bs = { ["g-" + id]: { computer: host, user: host + "\\" + user } };
  (others || []).forEach((u) => (bs["g-" + id + "-" + u] = { computer: host, user: host + "\\" + u }));
  return { id, name: host + " \u00b7 " + user, created_at: at || ts(), info: { computer: host, user: host + "\\" + user, beat: { computer: host, windowsUser: host + "\\" + user }, bridges: bs } }; };
// every login a key holds, by its full form: its label on that key
const shown = (ks) => { set(ks); const o = {}; ks.forEach((d) => Object.values(d.info.bridges).forEach((b) => { const l = PcName.login(d.id, b.user); if (o[lc(b.user)] === undefined) o[lc(b.user)] = l; })); return o; };
const lc = (x) => String(x).toLowerCase();
// a code shown for one login before, now shown for ANOTHER login (one label naming a different person)
const handed = (a, b) => { const out = []; for (const [u, l] of Object.entries(b)) for (const [v, k] of Object.entries(a)) if (u !== v && l === k) out.push(v + " " + k + " -> " + u); return out; };
const moved = (a, b) => Object.keys(a).filter((u) => u in b && a[u] !== b[u]).map((u) => u + ": " + a[u] + " -> " + b[u]);
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
const code3 = (s) => { let o = ""; for (let i = 0; i < 3; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(s + "\u0001" + i) % A.length]; } return o; };
const clash = (ident, pre, not) => { const w = code3("lg|firm-r10|" + ident); for (let i = 0; i < 2e6; i++) { const u = pre + i; if (u !== ident && u !== not && code3("lg|firm-r10|" + u) === w) return u; } return ""; };

console.log("== M1 (corruption r2): a login only a bridge brought keeps its code from a key paired later");
T0 = 0;
{ const nu = clash("qxmeena", "qxnew");
  const srv = key("k1", "QXSRV", "qxadmin", ["qxmeena"]); const a = shown([srv]);
  const pc9 = key("k2", "QXPC9", nu); const b = shown([srv, pc9]);
  const h = handed(a, b);
  ok(!!nu && h.length === 0, "qxmeena " + J(a["qxsrv\\qxmeena"]) + " before, " + J(b["qxsrv\\qxmeena"]) + " after " + nu + " is paired (" + J(b["qxpc9\\" + nu]) + "): handed over " + J(h));
  ok(b["qxsrv\\qxmeena"] !== b["qxpc9\\" + nu], "the two read apart");
  // the same with the keys found in the other order (another browser)
  const c = shown([pc9, srv]); ok(Object.keys(b).every((u) => c[u] === b[u]) && Object.keys(c).length === Object.keys(b).length, "the same labels whatever order the keys are found in"); }

console.log("== M2 (labels-actions r2): FinCom's own key step on a shared server, and random firm events");
T0 = 0;
{ const z = clash("qxravi", "qxtemp");
  // S3: qxravi and z (clashing) only bridges on the owner's key; z is given its own key (autoOwn). Its old entry stays on
  // the owner's key until it is silent 60 days (tally-ingest bridgesWith); then it goes
  const at1 = ts(); const k1 = key("k1", "QXSRV", "qxowner", ["qxravi", z], at1); const a = shown([k1]);
  const k2 = key("k2", "QXSRV", z); const b = shown([k1, k2]);
  const k1b = key("k1", "QXSRV", "qxowner", ["qxravi"], at1); const c = shown([k1b, k2]);
  ok(!!z && moved(a, b).length === 0 && handed(a, b).length === 0, "S3 " + z + " gets its own key (old entry kept): moved " + J(moved(a, b)) + ", handed " + J(handed(a, b)));
  ok(handed(a, c).length === 0 && moved(a, c).length === 0, "S3 the same once the old entry is gone: moved " + J(moved(a, c)) + ", handed " + J(handed(a, c)));
  // S1: a new key paired by a login that clashes with qxravi, a login only a bridge brought
  T0 = 0; const y = clash("qxravi", "qxnew"); const s1 = key("k1", "QXSRV", "qxowner", ["qxravi", "qxpriya"]), s2 = key("k2", "QXPC2", "qxanil");
  const a1 = shown([s1, s2]); const b1 = shown([s1, s2, key("k3", "QXPC3", y)]);
  ok(handed(a1, b1).length === 0, "S1 " + y + " pairs a key: handed " + J(handed(a1, b1)) + " (qxravi " + J(a1["qxsrv\\qxravi"]) + " -> " + J(b1["qxsrv\\qxravi"]) + ")");
  // a key's paired login, provably there first, keeps its 3 characters (the common case: a new key paired later)
  T0 = 0; const w = clash("qxmeena", "qxstaff"); const p1 = key("k1", "QXSRV", "qxmeena"); const pa = shown([p1]); const pb = shown([p1, key("k2", "QXPC7", w)]);
  ok(pa["qxsrv\\qxmeena"] === pb["qxsrv\\qxmeena"] && /^Windows login [A-Z0-9]{5}$/.test(pb["qxsrv\\qxmeena"]) && /^Windows login [A-Z0-9]{5}$/.test(pb["qxpc7\\" + w]) && pb["qxsrv\\qxmeena"] !== pb["qxpc7\\" + w],
    "a key paired later by " + w + ": qxmeena keeps " + J(pb["qxsrv\\qxmeena"]) + ", " + w + " " + J(pb["qxpc7\\" + w]));
  // random firms: 8 computers x 3 logins (1 paired, 2 bridges), with clashing logins planted, one event each
  let ev = 0, hand = 0, mv = 0; const ex = [];
  for (let f = 0; f < 240; f++) { T0 = 0; const ks = []; for (let i = 0; i < 8; i++) ks.push(key("f" + f + "k" + i, "PC" + i, "u" + f + "p" + i, ["u" + f + "a" + i, "u" + f + "b" + i]));
    const j = f % 8, tgt = ["u" + f + "p" + j, "u" + f + "a" + j, "u" + f + "b" + j][f % 3], nw = clash(tgt, "n" + f + "x");
    const a = shown(ks); let b; const r = (f >> 3) % 5;
    if (r === 0) b = shown(ks.concat([key("f" + f + "kn", "PCN", nw)]));
    else if (r === 1) { const k = JSON.parse(JSON.stringify(ks[(j + 1) % 8])); k.info.bridges["g-x"] = { computer: k.info.computer, user: k.info.computer + "\\" + nw }; b = shown(ks.map((d, i) => (i === (j + 1) % 8 ? k : d))); }
    else if (r === 2) { const u = "u" + f + "a" + j; b = shown(ks.concat([key("f" + f + "kr", "PC" + j, u)])); }
    else if (r === 3) { const u = "u" + f + "a" + j, k = JSON.parse(JSON.stringify(ks[j])); delete k.info.bridges["g-" + k.id + "-" + u]; b = shown(ks.map((d, i) => (i === j ? k : d)).concat([key("f" + f + "kr", "PC" + j, u)])); }
    else { const k = JSON.parse(JSON.stringify(ks[0])); k.info.bridges["g-y"] = { computer: "PC0", user: "PC0\\" + nw }; b = shown(ks.map((d, i) => (i === 0 ? k : d))); }
    ev++; const h = handed(a, b); if (h.length) { hand++; if (ex.length < 3) ex.push(r + ": " + J(h)); } if (moved(a, b).length) mv++; }
  ok(hand === 0, "240 firms with a clashing login planted, one event each: " + hand + " handed a shown code to another login " + J(ex) + " (" + mv + " moved one)"); }

console.log("== lows");
T0 = 0;
{ // leaks r2 low: SRV\zeeshan reported on PC1's key by a copied bridge of SRV, and on his own key of SRV
  const K1 = { id: "k1", name: "PC1 \u00b7 anshul", created_at: ts(), info: { computer: "PC1", user: "PC1\\anshul", bridges: { "go-1": { computer: "PC1", user: "PC1\\anshul" }, "go-9": { computer: "SRV", user: "SRV\\zeeshan" } } } };
  const K2 = { id: "k2", name: "SRV \u00b7 zeeshan", created_at: ts(), info: { computer: "SRV", user: "SRV\\zeeshan", bridges: { "go-2": { computer: "SRV", user: "SRV\\zeeshan" } } } };
  set([K1, K2]); const a = PcName.login("k1", "SRV\\zeeshan"), b = PcName.login("k2", "SRV\\zeeshan"), c = PcName.loginCode("SRV\\zeeshan", "");
  ok(a === b && b === c, "one login on two keys of different computers, and with no key: " + J([a, b, c]));
  // leaks r2 low: a data folder holding a computer's name inside a longer word
  const K3 = key("k3", "QXSRV", "qxowner"); set([K1, K2, K3]);
  // (fix round 2 of this run, medium 1: a computer's name of letters only counts when what is left is nothing or a login:
  // "data_qxsrv_2026" reads like "Tally Data 2025" on a computer named TALLY and is kept, an accepted limit)
  const f = ["D:\\TallyData\\QXSRV-qxowner", "D:\\TallyData\\qxsrv", "D:\\TallyData\\qxowner_QXSRV"].map((d) => PcName.folder({ data_folder: d, computer: "QXSRV", windows_user: "qxowner" }, []));
  ok(f.every((s) => !/qxsrv/i.test(s.replace(/^a data folder on [^,(]*/, ""))), "the two-places box never names a folder holding a computer's name " + J(f));
  ok(/folder Books$/.test(PcName.folder({ data_folder: "D:\\TallyData\\Books", computer: "QXSRV", windows_user: "qxowner" }, [])), "an ordinary folder is still named");
  // corruption r2 low: ports.go:639 cut short, the person's own login
  set([K3], { me: "QXSRV\\qxowner", local: "k3", loc: ["g-k3"] });
  const s = ("owner unknown; the FinCom Bridge of QXSRV\\qxowner on this computer uses this Tally").slice(0, 60);
  ok(/your login/.test(PcName.scrub(s)) && !/qxowner/i.test(PcName.scrub(s)), "ports.go:639 cut short, the person's own: " + J(PcName.scrub(s)));
  const s2 = ("owner unknown; the FinCom Bridge of QXSRV\\qxother on this computer uses this Tally").slice(0, 55);
  ok(/another login/.test(PcName.scrub(s2)) && !/qxother/i.test(PcName.scrub(s2)), "ports.go:639 cut short, another's: " + J(PcName.scrub(s2)));
  // corruption r2 low: a bracket pair with another inside, not the "computer · login" shape, kept as written
  const t1 = "Waits for a computer that may post (see (1) and (2)).", t2 = "Sent to the computer it was for (Mumbai (west)).";
  ok(PcName.scrub(t1, "/jobs") === t1 && PcName.scrub(t2, "/jobs") === t2, "brackets inside brackets kept: " + J([PcName.scrub(t1, "/jobs"), PcName.scrub(t2, "/jobs")]));
  const t3 = "Sent to the computer it was for (QX-PC1.corp.local \u00b7 Priya (Accts)).";
  ok(!/Priya|QX-PC1/.test(PcName.scrub(t3, "/jobs")), "the computer · login shape with brackets still said without it: " + J(PcName.scrub(t3, "/jobs"))); }

console.log("== fix round 2 of this run (check round 1)");
T0 = 0;
{ // M1 (corruption r1): ordinary data folder names on computers named like common words stay named in the two-places box
  const ks = [key("w1", "TALLY", "qxravi"), key("w2", "ACCOUNTS", "qxanshul"), key("w3", "PC", "qxmeena"), key("w4", "OFFICE", "qxzee")]; set(ks);
  const cases = [["TALLY", "qxravi", ["C:\\Users\\Public\\Tally Data", "D:\\Tally Data 2025", "D:\\Tally-Backup"]], ["ACCOUNTS", "qxanshul", ["D:\\Data\\Accounts 2026", "D:\\Data\\Accounts 2025"]],
    ["PC", "qxmeena", ["E:\\Old PC data", "E:\\New PC data"]], ["OFFICE", "qxzee", ["D:\\Office Books"]]];
  const lost = [];
  cases.forEach(([c, u, fs]) => { const ps = fs.map((f) => ({ computer: c, windows_user: c + "\\" + u, data_folder: f }));
    ps.forEach((p) => { const s = PcName.folder(p, ps), last = p.data_folder.split("\\").pop(); if (!s.endsWith(", folder " + last)) lost.push(last + " -> " + s); }); });
  ok(lost.length === 0, "ordinary folder names kept on computers TALLY, ACCOUNTS, PC, OFFICE: lost " + J(lost));
  // ... while a computer's name with a login, a computer with a digit inside a word, a bridge-only computer, or one word of
  // a login with a space, is never named (leaks r1 low 5). (A letters-only computer's name with another word: hidden only
  // when that word is a login of the firm, "QXROGUE-ravi" here because ravi is the rogue bridge's login; limit 5)
  const k5 = key("w5", "QXSRV", "qxowner", ["Rohit Sharma"]), k6 = key("w6", "QX-PC1", "qxpriya"); k6.info.bridges["g-rogue"] = { computer: "QXROGUE", user: "QXROGUE\\ravi" };
  set(ks.concat([k5, k6]));
  const bad = ["D:\\TallyData\\QXSRV-rohit", "D:\\QX-PC1data", "D:\\TallyData\\QXROGUE-ravi", "D:\\Rohit", "D:\\TallyData\\Tally qxowner"].map((d) => PcName.folder({ data_folder: d, computer: "QXSRV", windows_user: "QXSRV\\qxowner" }, []));
  ok(bad.every((s) => !/, folder /.test(s)), "a folder holding a computer with a login, or a login's word, is not named " + J(bad)); }
T0 = 0;
{ // M2 (labels-actions r1): FinCom's own key step, then the cloud's 60-day prune of the old entry, hands no code over
  const b = "qxbina", a = clash("qxbina", "qxamit");
  const k0 = key("k0", "QXSRV", "qxowner", [b]); const s0 = shown([k0]);
  const k3 = key("k3", "QXPC3", a); const s1 = shown([k0, k3]);
  const k5 = key("k5", "QXSRV", b); const s2 = shown([k0, k3, k5]);
  const k0p = JSON.parse(JSON.stringify(k0)); delete k0p.info.bridges["g-k0-" + b]; const s3 = shown([k0p, k3, k5]);
  const h = [s1, s2, s3].map((s, i) => handed(i ? [s0, s1, s2][i] : s0, s)).concat([handed(s0, s3), handed(s1, s3)]).flat();
  ok(!!a && h.length === 0, "t0 bridge on the owner's key, t1 a clashing key, t2 her own key, t3 the old entry pruned: handed " + J(h) + " " + J([s0, s3])); }
{ // lows 1 and 4 (corruption, leaks r1): a bracketed holder kept as written only when it names no computer and no login
  const K = key("k9", "QX-PC1", "qxpriya"); K.info.bridges["g-np"] = { user: "Priya (Accts)" }; set([K]);
  const t = ["Sent to the computer it was for (Priya (Accts)).", "Moved to the FinCom Bridge it was for (qxpriya (2)).", "Waits for a computer that may post (QX-PC1 (main))."];
  const o = t.map((x) => PcName.scrub(x, "/jobs"));
  ok(o.every((x) => !/Priya|qx-pc1/i.test(x)), "a bracketed holder naming a login or a computer is removed: " + J(o));
  const k = "Waits for a computer that may post (see (1) and (2)).";
  ok(PcName.scrub(k, "/jobs") === k, "an ordinary bracketed holder is kept: " + J(PcName.scrub(k, "/jobs"))); }

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
