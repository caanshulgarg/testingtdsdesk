// node tests/run_no_names_r8.mjs - next-fix-no-names, fix round 2 of check round 1 (the seventh review's re-check):
//   1. the tell book's sentences and the bell's 'tell' rows (migration 221, a company only) are shown as written, even when
//      the company's name starts with one of the firm's full logins ("PC\Rent 2026")
//   2. the bridge's beat sentences with a company only (recorderWaitWords, renumbering, bank dates) are kept as written
//   3, 6. a login no key holds never reads like a keyed login, and reads the same whoever is shown beside it
//   4. "your login" in the bridge's words (the picker, Make main) only for this person's own login, never by "posts through"
//   5. the logins' codes do not depend on the order the keys and their bridges were found in; a shown code is never given
//      to another login
//   7. two keys proven on this computer that hold one login read differently (their own key's code)
//   low: the gap alert keeps a company with " sent by " in its name; a key code that clashes is a fresh code, not the older
//   one with a character added; a place's short login reads as its keyed login
// Made-up names only. LIB=<another app/src/lib> and ROOT=<another checkout> run it on another build's files (the red run).
// Exits 1 on a failure.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.join(HERE, "..");
const LIB = process.env.LIB || path.join(ROOT, "app", "src", "lib");
const G = globalThis;
G.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
G.S = { firm: { id: "firm-r8" }, account: { me: { role: "owner" } } };
G.TCloud = { pane: { devices: [], links: [] }, localRow: () => (G.__local ? { device: { id: G.__local } } : null), on: () => true, rpc: async () => G.__tellView };
G.Cloud = { st: { firm: "firm-r8" }, api: async () => G.__tellRows || [] };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => G.__own || null };
G.document = { visibilityState: "visible", addEventListener() {} };   // ownBridge.js listens for Download FinCom Bridge (4180664ba)
const { PcName } = await import(path.join(LIB, "pcName.js"));
G.pcScrub = (t, p) => PcName.scrub(t, p);
const L = await import(path.join(LIB, "pcLabels.js"));
const Tell = await import(path.join(LIB, "tallyTell.js"));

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
  G.__local = o.local || ""; G.__own = o.own || null; Bridge.st = { user: o.me || "" };
  FCOwn.LOCALB = { list: (o.loc || []).map((b) => ({ bridgeId: b })) }; PcName.memo = { k: null };
}
// the code of a seed as pcName.js makes it (to find made-up logins whose 3 characters clash)
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
const code3 = (seed) => { let o = ""; for (let i = 0; i < 3; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(seed + "\u0001" + i) % A.length]; } return o; };
const seed = (login) => "lg|" + PcName.firm() + "|" + login;
const clashWith = (login, pre, from) => { const want = code3(seed(login)); for (let i = from || 0; i < 500000; i++) { const u = pre + i; if (u !== login && code3(seed(u)) === want) return u; } return ""; };

// the firm's keys for 1 and 2: a computer PC with the login Rent (its full login PC\Rent), and others like it
const FIRM = () => [key("k-off", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", ["go-1"])), key("k-pc", "PC \u00b7 Rent", beat("PC", "PC\\Rent", ["go-2"])),
  key("k-acc", "ACCOUNTS \u00b7 Rent", beat("ACCOUNTS", "ACCOUNTS\\Rent", ["go-3"])), key("k-tal", "Tally \u00b7 Accounts", beat("Tally", "Tally\\Accounts", ["go-4"])),
  key("k-ts", "TS-01 \u00b7 rohit.sharma", beat("TS-01", "TS-01\\rohit.sharma", ["go-5"]))];

console.log("== finding 1: the tell book's sentences and the bell's 'tell' rows as written (a company named like a firm login)");
T0 = 0; set(FIRM(), { local: "k-off", me: "OFFICE\\anshul", loc: ["go-1"] });
const A1 = (co) => [["not_linked", "Link %s to its client to bring its books."], ["tally_closed", "Tally is closed. Open %s in Tally."], ["not_open", "Open %s in Tally."],
  ["run_as_admin", "Open %s in your own Tally, not with 'Run as administrator'."], ["two_tallys", "%s is open in two Tallys. Close it in one."],
  ["other_login", "%s is open in another person's Windows login. Open it in yours."], ["other_copy", "The %s open in Tally is another copy. Open the linked one."],
  ["no_start", "Open %s in your own Tally once, so FinCom can start reading it."]].map(([c, w]) => [c, w.replace("%s", co)]);
const NIL = { code: null, words: null, fix: null };
for (const co of ["PC\\Rent 2026", "Tally\\Accounts", "ACCOUNTS\\Rent", "TS-01\\rohit.sharma", "Sharma\\Accounts (old)", "PC\\Rent", "PC\\Rent, Delhi"]) {
  const bad = [];
  for (const [code, words] of A1(co)) {
    G.__tellView = { ok: true, at: "2026-12-04T05:00:00Z", computers: [], books: [{ book: "b1", client: "c1", company: co, cause: { code, words, fix: null }, read: { code, words, fix: null },
      post: { code, words: "Entries go to Tally when " + co + " is open in Tally.", fix: null }, changes: NIL, days: { n: 1, oldest: "2026-12-01" }, since: null, affected: true,
      earlier: { fy: "2024-25", n: 2, words: co + " has changes in Tally for 2024-25. Add 2024-25 to bring them.", fix: "add_year" } }] };
    Tell.forget(); Tell.load(true); await new Promise((r) => setTimeout(r, 5));
    const b = Tell.book("c1", co) || {};
    const got = [b.cause && b.cause.words, b.read && b.read.words, b.post && b.post.words, b.earlier && b.earlier.words, Tell.chip({ id: "c1", tallyName: co }), (Tell.icon({ id: "c1", tallyName: co }) || {}).line];
    const want = [words, words, "Entries go to Tally when " + co + " is open in Tally.", co + " has changes in Tally for 2024-25. Add 2024-25 to bring them.", words, words];
    if (J(got) !== J(want)) bad.push(code + ": " + J(got.filter((x, i) => x !== want[i])));
  }
  ok(!bad.length, J(co) + ": every sentence of the book, the chip and the Tally sign as written" + (bad.length ? " -- " + bad.slice(0, 3).join(" | ") : ""));
}
{ G.__tellRows = [{ id: 5, client_id: "c1", book_id: "b1", kind: "tell", words: "Tally is closed. Open PC\\Rent 2026 in Tally.", data: { code: "tally_closed" }, at: "2026-12-04T05:00:00Z", read_at: null, cleared_at: null }];
  Tell.forget(); Tell.load(true); await new Promise((r) => setTimeout(r, 5));
  const it = Tell.bell([]);
  ok(it.length === 1 && it[0].text === "Tally is closed. Open PC\\Rent 2026 in Tally.", "the bell's 'tell' row as written (" + J(it.map((x) => x.text)) + ")"); }
// (the computers' lines still never name a computer)
ok(Tell.pcTell({ device: "k-pc", computer: "PC", code: "tally_closed", words: "Open Tally on PC." }) === "Open Tally on " + PcName.label("k-pc") + ".", "a computer's line still by its label");

console.log("== finding 2: the bridge's beat sentences with a company only, as written");
for (const co of ["PC\\Rent 2026", "Tally\\Accounts receivable", "ACCOUNTS\\Rent, old", "Sales\\Export"]) {
  const W = ["3 changes of " + co + " waiting to go to FinCom (oldest since 10:00)", "1 change of " + co + " waiting to go to FinCom (oldest since 09:05); 2 held entries being asked of Tally again",
    "Tally is still finishing an earlier request (sent at 10:00:05); nothing else is sent to it until it answers, and a posting waits for it (2 minutes at most); 3 changes of " + co + " waiting to go to FinCom (oldest since 10:00)"];
  const R = ["4 entries may have been renumbered in " + co + "; FinCom brings the days from 01-Dec-2026 from Tally by itself", "more than 40 entries may have been renumbered in " + co + "; FinCom brings the days from 01-Dec-2026 from Tally by itself",
    "1 bank date set in Tally may not have reached FinCom for " + co + "; FinCom brings the days from the day it was set from Tally by itself",
    "2 bank dates set in Tally may not have reached FinCom for " + co + "; FinCom brings the days from 02-Dec-2026 from Tally by itself (FinCom does not ask Tally for this company's entries: finding one took longer than 2 s)"];
  const info = { beat: { recorderWaitWords: W[2], tallyRetry: { words: "Tally did not answer in time at 10:00; trying again by itself at 10:05" }, renumberAlerts: R.slice(0, 2).map((w) => ({ company: co, words: w })) }, bankAlerts: R.slice(2).map((w) => ({ company: co, words: w })) };
  const copy = JSON.parse(JSON.stringify(info)); PcName.deep(copy);
  const bad = W.concat(R).filter((w) => PcName.scrub(w) !== w);
  ok(!bad.length && J(copy) === J(info), J(co) + ": the beat's words kept by the scrub and by the beat's reader" + (bad.length ? " -- " + J(bad.map((w) => PcName.scrub(w))).slice(0, 300) : J(copy) === J(info) ? "" : " -- " + J(copy).slice(0, 300)));
}
{ const src = fs.readFileSync(path.join(ROOT, "src", "js", "63-alerts.js"), "utf8");
  ok(!/pcScrub\(beat\.recorderWaitWords\)/.test(src) && !/pcScrub\(retry\.words\)/.test(src), "the bell's 'changes waiting' and 'tries again' notices show the bridge's words as given (63-alerts)"); }
// (a bridge's words that name another login's folder are still one fixed sentence)
ok(PcName.scrub("The queue of PC\\Rent could not be read") === PcName.GENERIC, "a firm login in a bridge's own words: still the fixed sentence");

console.log("== findings 3, 6: a login no key holds never reads like a keyed login, nor like the logins beside it");
T0 = 0;
{ const keys = [key("q1", "QXSRV \u00b7 qxravi", beat("QXSRV", "QXSRV\\qxravi", ["go-1"])), key("q2", "QXSRV \u00b7 qxpriya", beat("QXSRV", "QXSRV\\qxpriya", ["go-2"])),
    key("q3", "QXPC4 \u00b7 qxanil", beat("QXPC4", "QXPC4\\qxanil", ["go-3"]))];
  set(keys, { local: "q3", me: "QXPC4\\qxanil", loc: ["go-3"] });
  const rav = PcName.login("q1", "QXSRV\\qxravi"), x = clashWith("qxravi", "qxstaff");
  const free = PcName.loginCode("QXSRV\\" + x);
  ok(!!x && free !== rav && /^Windows login [A-Z0-9]{3,}$/.test(free), "QXSRV\\" + x + " (no key, the same 3 characters as qxravi): " + free + ", qxravi " + rav);
  const ps = [{ data_folder: "C:\\TallyData\\A", computer: "QXSRV", windows_user: "QXSRV\\qxravi", data_loc: "f1" }, { data_folder: "D:\\Books", computer: "QXSRV", windows_user: "QXSRV\\" + x, data_loc: "f2" }];
  const f = ps.map((p) => PcName.folder(p, ps)), lg = f.map((s) => (/\((Windows login [A-Z0-9]+)\)/.exec(s) || [])[1]);
  ok(lg[0] && lg[1] && lg[0] !== lg[1], "the 'open in two places' box: two logins, two labels " + J(f));
  // two keyless logins that clash with each other, shown together (two places; the other Tallys of a server)
  const y = "qxzed" + 1, z = clashWith(y, "qxzed", 2);
  const ps2 = [{ data_folder: "C:\\A", computer: "QXSRV", windows_user: "QXSRV\\" + y, data_loc: "a" }, { data_folder: "C:\\B", computer: "QXSRV", windows_user: "QXSRV\\" + z, data_loc: "b" }];
  // (fix round 2 of check round 2, findings 4, 8, 11: a keyless login reads the same whoever is beside it, so two keyless
  // logins whose codes clash may read alike, very rarely: the box's two lines still differ by their folders)
  const b2 = ps2.map((p) => PcName.folder(p, ps2)), f2 = b2.map((s) => (/\((Windows login [A-Z0-9]+)\)/.exec(s) || [])[1]);
  ok(!!z && f2[0] === PcName.loginCode("QXSRV\\" + y) && f2[1] === PcName.loginCode("QXSRV\\" + z) && b2[0] !== b2[1], "two keyless logins that clash, in one box: each as it reads alone, the lines apart " + J(b2));
  if (L.supportUser) { G.S.account.me.role = "staff"; const peers = ["QXPC4\\" + y, "QXPC4\\" + z, "QXPC4\\qxanil"];
    const su = peers.slice(0, 2).map((u) => L.supportUser(u, false)); G.S.account.me.role = "owner";
    ok(su.every((s, i) => s === PcName.loginCode(peers[i])), "Help & support's other Tallys of a server: each login as it reads alone " + J(su)); }
  // low 4: a place's login without its domain reads as its keyed login
  const keys2 = [key("d1", "QXSRV \u00b7 qxravi", beat("QXSRV", "QXCORP\\qxravi", ["go-1"])), key("d2", "QXPC4 \u00b7 qxanil", beat("QXPC4", "QXPC4\\qxanil", ["go-3"]))];
  set(keys2, { local: "d2", me: "QXPC4\\qxanil", loc: ["go-3"] });
  const r = [PcName.login("d1", "QXCORP\\qxravi"), PcName.loginCode("QXCORP\\qxravi"), PcName.loginCode("qxravi")];
  ok(r[0] === r[1] && r[1] === r[2], "low 4: one domain login reads the same in the row and in a place box with or without its domain " + J(r)); }

console.log("== finding 5: the logins' codes by the set of logins, never by the order found; a shown code never given to another");
T0 = 0;
{ const B = "user27", A = clashWith(B, "user"); // A and B: the same 3 characters
  const kA = key("kA", "PC1 \u00b7 asha", beat("PC1", "PC1\\asha", ["go-a"])), kB = key("kB", "PC2 \u00b7 " + B, beat("PC2", "PC2\\" + B, ["go-b"]));
  set([kA, kB], { me: "PC9\\owner" }); const before = PcName.login("kB", B);
  const kA2 = JSON.parse(JSON.stringify(kA)); kA2.info.bridges["go-c"] = { computer: "PC1", user: "PC1\\" + A };
  set([kA2, kB], { me: "PC9\\owner" }); const after = PcName.login("kB", B), newc = PcName.login("kA", A);
  // the same keys found the other way round (A on the newer key, B on the older): the same codes
  T0 = 0; const kB3 = key("kB", "PC2 \u00b7 " + B, beat("PC2", "PC2\\" + B, ["go-b"])), kA3 = key("kA", "PC1 \u00b7 asha", beat("PC1", "PC1\\asha", ["go-a"]));
  kA3.info.bridges["go-c"] = { computer: "PC1", user: "PC1\\" + A };
  set([kB3, kA3], { me: "PC9\\owner" }); const after2 = [PcName.login("kB", B), PcName.login("kA", A)];
  ok(!!A && newc !== before && newc !== after, "the newcomer " + A + " never takes " + B + "'s shown code (" + before + "): " + A + " " + newc + ", " + B + " " + after);
  // (fix round 1 of check round 3, mediums 1 and 2: which key is older is part of the firm's own history, the same in every
  // browser; a key's paired login on the OLDER key is proven there first and keeps its 3 characters. What every browser
  // shares: the same codes whatever order the keys and bridges are found in, and never another's shown code)
  set([kA3, kB3], { me: "PC9\\owner" }); const after3 = [PcName.login("kB", B), PcName.login("kA", A)];
  ok(J(after3) === J(after2) && after2[1] !== after2[0], "the same codes whatever the order the keys are found in " + J(after2) + " " + J(after3)); }

console.log("== finding 4: 'your login' in the bridge's words only for this person's own login");
{ const src = fs.readFileSync(path.join(ROOT, "src", "js", "49-tally-cloud.js"), "utf8");
  const grab = (s, name) => { const i = s.indexOf("  " + name + "("); let d = 0; const j = s.indexOf("{", i); for (let k = j; k < s.length; k++) { if (s[k] === "{") d++; else if (s[k] === "}") { d--; if (!d) return s.slice(i, k + 1); } } return ""; };
  const obj = new Function("PcName", "tallyPcLabel", "pcCap", "tallyHm", "return {" + grab(src, "isOwn") + "," + grab(src, "bridgeWords") + ", me(){return 'u-owner'}, pane: {links: []}};")(PcName, (d) => PcName.label(d.id), (w) => w[0].toUpperCase() + w.slice(1), () => "14:05");
  T0 = 0;
  const kp = key("kp", "SRV2 \u00b7 priya", beat("SRV2", "SRV2\\priya", ["go-p"]), { created_by: "u-owner" }), kr = key("kr", "SRV2 \u00b7 rohan", beat("SRV2", "SRV2\\rohan", ["go-r"]), { created_by: "u-staff" });
  const kme = key("kme", "LAPTOP \u00b7 owner", beat("LAPTOP", "LAPTOP\\owner", ["go-m"]), { created_by: "u-owner" });
  set([kp, kr, kme], { me: "LAPTOP\\owner", local: "kme", loc: ["go-m"] });
  const rp = { id: "go-p", user: "SRV2\\priya", device: kp, open: ["ZZ TEST"], at: ts(), version: "2.6.0" };
  const a = obj.bridgeWords(rp, "", true);
  obj.pane.links = [{ user_id: "u-owner", bridge_id: "go-r", device_id: "kr" }];
  const rr = { id: "go-r", user: "SRV2\\rohan", device: kr, open: [], at: ts(), version: "2.6.0" }, b = obj.bridgeWords(rr, "ZZ TEST", true);
  const rm = { id: "go-m", user: "LAPTOP\\owner", device: kme, open: [], at: ts(), version: "2.6.0" }, c = obj.bridgeWords(rm, "ZZ TEST", true);
  ok(!/your login/.test(a) && a.includes(PcName.login("kp", "SRV2\\priya")), "a key of priya's made from the owner's browser: priya's login by its code " + J(a));
  ok(!/your login/.test(b) && b.includes(PcName.login("kr", "SRV2\\rohan")), "the owner linked to rohan's bridge: rohan's login by its code " + J(b));
  ok(/your login/.test(c), "the owner's own bridge: 'your login' " + J(c));
  // Make main (tallyActs.js): the same words
  let body = "";
  G.askConfirm = async (o) => { body = o.body; return false; }; G.esc = (x) => String(x); G.PC_MAP_LINK = '<button data-pc-label="">Which computer is this?</button>'; G.tallyPcLabel = (d) => PcName.label(d.id);
  const acts = (await import(path.join(LIB, "tallyActs.js"))).default;
  const ctx = Object.assign({}, acts, obj, { bridgesHeard: () => [rr, Object.assign({}, rp, { device: kr, id: "go-p2" })], control: async () => {} });
  await acts.makeMain.call(ctx, rr);
  ok(body && !/your login/.test(body), "Make main for rohan's bridge the owner is linked to: no 'your login' " + J(body.slice(0, 200))); }

console.log("== finding 7: two keys proven on this computer that hold one login read differently");
T0 = 0;
{ const ks = [key("k1", "SRV1 \u00b7 ravi", beat("SRV1", "SRV1\\ravi", ["go-1"])), key("k2", "SRV1 \u00b7 priya", beat("SRV1", "SRV1\\priya", ["go-2"])), key("k3", "SRV1 \u00b7 priya", beat("SRV1", "SRV1\\priya", ["go-2"]))];
  set(ks, { local: "k1", me: "SRV1\\ravi", loc: ["go-1", "go-2"] });
  const t = ["k2", "k3"].map((id) => { const d = ks.find((x) => x.id === id), l = L.keyLogin(d); return PcName.label(id) + (l ? " (" + l + ")" : ""); });
  ok(t[0] !== t[1] && t.every((x) => /^this computer \(Windows login [A-Z0-9]+, key [A-Z0-9]+\)$/.test(x)), "priya's old and new keys: " + J(t));
  const own = ["k1"].map((id) => L.keyLogin(ks.find((x) => x.id === id)));
  ok(own[0] === "your login", "ravi's own key, alone with his login: 'your login' " + J(own)); }
T0 = 0;
{ const ks = [key("k0", "SRV1 \u00b7 ravi", beat("SRV1", "SRV1\\ravi", ["go-1"])), key("k1", "SRV1 \u00b7 ravi", beat("SRV1", "SRV1\\ravi", ["go-1"])), key("k2", "SRV1 \u00b7 priya", beat("SRV1", "SRV1\\priya", ["go-2"]))];
  set(ks, { local: "k1", me: "SRV1\\ravi", loc: ["go-1"] });
  const t = ["k0", "k1"].map((id) => { const d = ks.find((x) => x.id === id), l = L.keyLogin(d); return PcName.label(id) + (l ? " (" + l + ")" : ""); });
  ok(t[0] !== t[1] && t.every((x) => /^this computer \(your login, key [A-Z0-9]+\)$/.test(x)), "ravi's own old key and his key: one login one label, the keys by their codes " + J(t)); }

console.log("== low items: the gap alert keeps its company; a clashing key's code is a fresh one");
T0 = 0;
{ set([key("g1", "PC10 \u00b7 ravi", beat("PC10", "PC10\\ravi", ["go-1"])), key("g2", "PC11 \u00b7 asha", beat("PC11", "PC11\\asha", ["go-2"]))], { me: "X\\owner" });
  const w = "Goods sent by Ravi: 3 changes sent by PC10 \u00b7 ravi not applied (tried 3 times: timeout); read the Day Book of 01-Dec-2026 again from Tally or send them again";
  const o = PcName.scrub(w, "gap");
  ok(o === "Goods sent by Ravi: 3 changes sent by " + PcName.label("g1") + " not applied (tried 3 times: timeout); read the Day Book of 01-Dec-2026 again from Tally or send them again", "the gap words: " + J(o));
  const s2 = "Parcel sent by courier not applied on time"; ok(PcName.scrub(s2, "gap") === s2, "ordinary words with 'sent by' and 'not applied' as written"); }
{ const list = []; T0 = 0; for (let i = 0; i < 400; i++) list.push(key("dev-" + i, "PC" + i + " \u00b7 u" + i, beat("PC" + i, "PC" + i + "\\u" + i, [])));
  set(list, { me: "X\\owner" }); const m = PcName.get(); const long = [...m.pc].filter(([, g]) => g.code.length > 3).map(([id, g]) => [g.code, code3("pc|" + id)]);
  ok(long.length > 0 && long.every(([c, c3]) => !c.startsWith(c3)), "400 keys: a clashing key's longer code is not the clashed code with more characters " + J(long.slice(0, 5))); }

console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
