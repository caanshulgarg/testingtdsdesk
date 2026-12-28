// node tests/run_no_names_r9.mjs - next-fix-no-names, fix round 2 of check round 2:
//   A (findings 2, 6, 10). "your login" only when this person's own login is known and is this one: a member linked to
//      another person's bridge (no bridge of their own here, so their login is unknown) never reads that person's login
//      as "your login", and never sees a path in that person's profile folder
//   B (findings 3, 7, 12). a login's code never moves when another login whose code clashes joins: the earlier login (its
//      key's paired login, by when its key was made) keeps its 3 characters, the later one takes a longer code
//   C (findings 4, 8, 11). a login with no key reads the same whoever is shown beside it (the two-places box, Help &
//      support's other Tallys)
//   lows: a held reason's error part said in fixed words keeps its closing bracket (1); a login with brackets in the
//   cloud's posting sentences and in the bridge's log (5); the two-places box never names a folder after a login or a
//   share (6); ports.go:639 cut short by the beat (7); fvu_windows.go:97 with a short owner (8); a key's domain login
//   keeps its domain when a computer of the firm is named like the domain (12)
// Made-up names only. LIB=<another app/src/lib> runs it on another build's files (the red run). Exits 1 on a failure.
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r9" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => (G.__local ? { device: { id: G.__local } } : null), on: () => true };
G.Cloud = { st: { firm: "firm-r9" } };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => G.__own || null };
G.document = { visibilityState: "visible", addEventListener() {} };   // ownBridge.js listens for Download FinCom Bridge (4180664ba)
const { PcName } = await import(path.join(LIB, "pcName.js"));
G.pcScrub = (t, p) => PcName.scrub(t, p);
const L = await import(path.join(LIB, "pcLabels.js"));
// the key this person's own bridge is on, as ownBridge gives it (here: linked), stubbed so the test is about pcName.js
const realPcs = G.FCPcs;
G.FCPcs = Object.assign({}, realPcs, { hereDev: () => G.__local || "", ownDev: () => G.__ownDev || "" });

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
let T0 = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + (T0++) * 3600e3).toISOString();
const key = (id, name, info, o) => Object.assign({ id, name, created_at: ts(), info: info || {} }, o || {});
const beat = (computer, user, bids) => ({ computer, user, beat: { computer, windowsUser: user }, bridges: Object.fromEntries([].concat(bids || []).map((b) => [b, { computer, user }])) });
function set(list, o) {
  o = o || {};
  TCloud.pane.devices = list.slice(); TLight.st.all = list.slice(); TLight.st.devs = list.filter((d) => !d.revoked);
  G.__local = o.local || ""; G.__ownDev = o.ownDev || ""; G.__own = o.own || null; Bridge.st = { user: o.me || "", computer: o.computer || "" };
  FCOwn.LOCALB = { list: (o.loc || []).map((b) => ({ bridgeId: b })) }; PcName.memo = { k: null };
}
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
const code3 = (seed) => { let o = ""; for (let i = 0; i < 3; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(seed + "\u0001" + i) % A.length]; } return o; };
const seed = (login) => "lg|" + PcName.firm() + "|" + login;
const clashWith = (login, pre, from) => { const want = code3(seed(login)); for (let i = from || 0; i < 800000; i++) { const u = pre + i; if (u !== login && code3(seed(u)) === want) return u; } return ""; };

console.log("== A (findings 2, 6, 10): a member linked to another person's bridge, no bridge of their own here");
T0 = 0;
{ const k1 = key("k-off", "OFFICE \u00b7 qxanshul", beat("OFFICE", "OFFICE\\qxanshul", ["go-1"])), k2 = key("k-pc7", "PC7 \u00b7 qxmeena", beat("PC7", "PC7\\qxmeena", ["go-2"]));
  // (1) only the key known: the linked one (ownBridge 'linked'); Bridge.st.user empty
  set([k1, k2], { ownDev: "k-off" });
  const l1 = PcName.login("k-off", "OFFICE\\qxanshul");
  ok(l1 !== "your login" && /^Windows login [A-Z0-9]{3,}$/.test(l1), "qxanshul's login for a member linked to his bridge: " + J(l1));
  // (2) the same with FCOwn.bridge() giving the linked bridge (its user is qxanshul's)
  set([k1, k2], { ownDev: "k-off", own: { dev: { id: "k-off" }, user: "OFFICE\\qxanshul", how: "linked" } });
  const l2 = PcName.login("k-off", "OFFICE\\qxanshul"), f = PcName.scrub("open C:\\Users\\qxanshul\\TallyPrime\\tally.ini: Access is denied.");
  ok(l2 !== "your login", "the same, FCOwn.bridge() giving the linked bridge: " + J(l2));
  ok(!/qxanshul/i.test(f), "a path in qxanshul's profile folder, for the linked member: " + J(f));
  ok(L.keyLogin ? L.keyLogin(k1) !== "your login" : true, "the computer's key line: " + J(L.keyLogin && L.keyLogin(k1)));
  // (3) still "your login" for the person's own login on their own key, and with their bridge found here
  set([k1, k2], { local: "k-pc7", me: "PC7\\qxmeena", loc: ["go-2"] });
  ok(PcName.login("k-pc7", "PC7\\qxmeena") === "your login" && PcName.login("k-off", "OFFICE\\qxanshul") !== "your login", "the person's own login on their own key: 'your login'; another's: its code");
  set([k1, k2], { own: { dev: { id: "k-pc7" }, user: "PC7\\qxmeena", how: "remembered" }, ownDev: "k-pc7" });
  ok(PcName.login("k-pc7", "PC7\\qxmeena") === "your login", "the person's own bridge remembered here: 'your login'"); }

console.log("== B (findings 3, 7, 12): a login's code never moves when a login with a clashing code joins");
T0 = 0;
{ const nu = clashWith("qxmeena", "qxstaff");
  const k1 = key("k1", "QXSRV \u00b7 QXSRV\\qxmeena", beat("QXSRV", "QXSRV\\qxmeena", ["go-1"])), k2 = key("k2", "QXPC4 \u00b7 QXPC4\\qxanil", beat("QXPC4", "QXPC4\\qxanil", ["go-2"]));
  set([k1, k2], {}); const before = PcName.login("k1", "QXSRV\\qxmeena");
  const k3 = key("k3", "QXPC7 \u00b7 QXPC7\\" + nu, beat("QXPC7", "QXPC7\\" + nu, ["go-3"]));
  set([k1, k2, k3], {}); const after = PcName.login("k1", "QXSRV\\qxmeena"), newc = PcName.login("k3", "QXPC7\\" + nu);
  ok(!!nu && before === after && /^Windows login [A-Z0-9]{5}$/.test(after), "qxmeena before " + J(before) + " and after " + nu + " is paired " + J(after));
  // (fix round 2 of the run after check round 1: every login its own 5 characters from the firm and the login alone)
  ok(newc !== after && /^Windows login [A-Z0-9]{5}$/.test(newc), "the later login its own code: " + J(newc));
  // a login that only a bridge brought, on an OLDER key, never takes the code of a key's paired login
  const kA = key("kA", "QXPC1 \u00b7 qxasha", beat("QXPC1", "QXPC1\\qxasha", ["go-a"])), kB = key("kB", "QXPC2 \u00b7 qxbob", beat("QXPC2", "QXPC2\\qxbob", ["go-b"]));
  set([kA, kB], {}); const b0 = PcName.login("kB", "qxbob"), z = clashWith("qxbob", "qxguest");
  const kA2 = JSON.parse(JSON.stringify(kA)); kA2.info.bridges["go-c"] = { computer: "QXPC1", user: "QXPC1\\" + z };
  set([kA2, kB], {}); const b1 = PcName.login("kB", "qxbob"), zz = PcName.login("kA", "QXPC1\\" + z);
  // (fix round 1 of check round 3, mediums 1 and 2: FinCom cannot prove that qxbob, paired on the newer key, was there before
  // a bridge of the older key brought z, nor the other way round, so neither keeps the 3 characters; what must never happen
  // is that z reads as qxbob did, a shown code naming another person. run_no_names_r10 has the opposite case)
  ok(!!z && zz !== b0 && zz !== b1 && b0 === b1 && /^Windows login [A-Z0-9]{5}$/.test(b0), "a bridge of " + z + " joins an older key: qxbob " + J(b0) + " -> " + J(b1) + ", " + z + " " + J(zz) + " (never qxbob's)");
  // the same in every browser: the keys found in another order
  set([kB, kA2], {}); ok(PcName.login("kB", "qxbob") === b1 && PcName.login("kA", "QXPC1\\" + z) === zz, "the same codes whatever the order the keys are found in");
  // how often a newcomer moves a shown label: never
  let moved = 0; for (let t = 0; t < 60; t++) { T0 = 0; const ks = []; for (let i = 0; i < 40; i++) ks.push(key("m" + i, "PC" + i + " \u00b7 u" + t + "x" + i, beat("PC" + i, "PC" + i + "\\u" + t + "x" + i, ["g" + i])));
    set(ks, {}); const was = ks.map((d) => PcName.login(d.id, PcName.users(d)[0]));
    set(ks.concat([key("mn", "PCN \u00b7 new" + t, beat("PCN", "PCN\\new" + t, ["gn"]))]), {}); if (ks.some((d, i) => PcName.login(d.id, PcName.users(d)[0]) !== was[i])) moved++; }
  ok(moved === 0, "60 firms of 40 logins, one login joins each: " + moved + " moved a shown label"); }

console.log("== C (findings 4, 8, 11): a login with no key reads the same whoever is shown beside it");
T0 = 0;
{ const k1 = key("k-a", "QXPC1 \u00b7 qxanil", beat("QXPC1", "QXPC1\\qxanil", ["go-a"]));
  set([k1], { me: "QXPC1\\qxanil", local: "k-a", loc: ["go-a"] });
  const other = clashWith("qxmeena", "qx");
  const alone = PcName.loginCode("qxmeena", ""), withPeer = PcName.loginCode("qxmeena", "", ["qxmeena", other]);
  const ps = [{ data_folder: "D:\\TallyData\\Books", computer: "QXPC1", windows_user: "qxmeena" }, { data_folder: "E:\\Other\\Books", computer: "QXPC1", windows_user: other }];
  const box = PcName.folder(ps[0], ps), inBox = (/\((Windows login [A-Z0-9]+)\)/.exec(box) || [])[1];
  ok(!!other && alone === withPeer && inBox === alone, "keyless qxmeena alone " + J(alone) + ", beside keyless " + other + " " + J(withPeer) + ", in the two-places box " + J(box));
  if (L.supportUser) { G.S.account.me.role = "staff"; const su = L.supportUser("QXPC1\\qxmeena", false, ["QXPC1\\qxmeena", "QXPC1\\" + other]); G.S.account.me.role = "owner";
    ok(su === PcName.loginCode("QXPC1\\qxmeena"), "Help & support's other Tallys: the same label " + J(su)); }
  // never a keyed login's code
  const kk = clashWith("qxanil", "qxfree"); ok(PcName.loginCode(kk) !== PcName.login("k-a", "QXPC1\\qxanil").replace("your login", PcName.loginCode("QXPC1\\qxanil")), "a keyless login never reads like a keyed one"); }

console.log("== lows");
T0 = 0;
{ const ks = [key("o1", "OFFICE \u00b7 qxanshul", beat("OFFICE", "OFFICE\\qxanshul", ["go-1"])), key("o2", "PC \u00b7 Rent", beat("PC", "PC\\Rent", ["go-2"])),
    key("o3", "QXSRV \u00b7 rohit.sharma", beat("QXSRV", "QXSRV\\rohit.sharma", ["go-3"]))];
  set(ks, { local: "o1", me: "OFFICE\\qxanshul", loc: ["go-1"] });
  // low 1
  const why = "the entry is not in FinCom's copy yet (a try to apply it by itself met an error: FinCom could not store this line (PC\\Rent 2026 is linked to another client); FinCom Bridge sends it again by itself)";
  const o1 = PcName.scrub(why, "held");
  ok(/\)$/.test(o1) && !/PC\\Rent/.test(o1), "low 1: the held reason's error part in fixed words keeps its closing bracket " + J(o1));
  // low 5
  const p5 = ["Sent to the computer it was for (QX-PC1.corp.local \u00b7 Priya (Accts)).", "Waits for the only computer that has it open (QX-PC1.corp.local \u00b7 QXDOM\\Priya (Accts))."].map((s) => PcName.scrub(s, "/jobs"));
  const l5 = PcName.logLine("Recorder: TEST TRADERS: lines of another Windows user (Priya (Accts)) are not read by this bridge");
  ok(p5.concat(l5).every((s) => !/Priya|QX-PC1/.test(s)), "low 5: a login with brackets in the cloud's posting sentences and the bridge's log " + J(p5.concat(l5)));
  // low 6
  const f6 = [["C:\\Users\\rohit.sharma.QXSRV", "rohit.sharma"], ["C:\\Users\\meena.iyer", "qxanshul"], ["\\\\QXNAS", "qxanshul"], ["\\\\QXNAS\\Tally", "qxanshul"], ["D:\\rohit.sharma.QXDOM", "qxanshul"]]
    .map(([d, u]) => PcName.folder({ data_folder: d, computer: "OFFICE", windows_user: u }, []));
  ok(f6.every((s) => !/rohit|meena|QXNAS|, folder Tally$/i.test(s)), "low 6: the two-places box never names a folder after a login or a share " + J(f6));
  // low 7
  const cut = ("owner unknown; the FinCom Bridge of Rohit Kumar Sharma of the Accounts and Audit Team at the Head Office on this computer uses this Tally").slice(0, 120);
  const o7 = PcName.scrub(cut);
  ok(!/Rohit|QX-PC1/.test(o7), "low 7: ports.go:639 cut at 120 bytes " + J(o7));
  // low 8
  const o8 = PcName.scrub("The FVU could not be started for zeeshan: Access is denied.");
  ok(!/zeeshan/.test(o8), "low 8: fvu_windows.go:97 with a short owner " + J(o8));
  // low 12
  T0 = 0; const a = key("k1", "PC4 \u00b7 ravi", beat("PC4", "CORP\\ravi", ["g1"])), b = key("k9", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", ["g9"]));
  set([a, b], {}); const r1 = PcName.login("k1", "CORP\\ravi"), s1 = PcName.login("k9", "SRV\\ravi"), pl1 = PcName.loginCode("CORP\\ravi");
  const c = key("k2", "CORP \u00b7 meena", beat("CORP", "CORP\\meena", ["g2"]));
  set([a, b, c], {}); const r2 = PcName.login("k1", "CORP\\ravi"), s2 = PcName.login("k9", "SRV\\ravi"), pl2 = PcName.loginCode("CORP\\ravi");
  ok(r1 === r2 && s1 === s2 && r2 !== s2 && pl1 === r1 && pl2 === r2, "low 12: CORP\\ravi " + J([r1, r2]) + " (a place: " + J([pl1, pl2]) + "), SRV\\ravi " + J([s1, s2]) + ", before and after a computer CORP is paired"); }

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
