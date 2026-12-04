// node tests/run_no_names_r7.mjs - next-fix-no-names, fix round 1 of the seventh review (findings r6): the simple design.
//   (A) labels without memory: a computer key's label is "Computer " + a code from its own id, a login's "Windows login "
//       + a code from the firm and the login; the same in every browser (fresh, after a rename, after a key is removed,
//       after a login joins), never "this computer" and a number for one key's twin; "your login" only by the own key
//   (B) no name replacement in free text: the bridge's and the cloud's sentences in fixed words by kind; Tally's words,
//       ordinary text in held reasons and the cloud's alert sentences as written; a data folder said without its path
// Made-up names only. PCNAME_FILE=<another pcName.js> runs it on another build's module (the red run). Exits 1 on a failure.
const G = globalThis;
const LS = new Map();
G.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };
G.S = { firm: { id: "firm-r7" } };
G.TCloud = { pane: { devices: [] }, localRow: () => (G.__local ? { device: { id: G.__local } } : null) };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => G.__own || null };
const mod = await import(process.env.PCNAME_FILE || "../app/src/lib/pcName.js");
const { PcName } = mod;
const pcParts = mod.pcParts || (G.FCPcText && G.FCPcText.parts) || ((t) => [t]);

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const tryOk = (f, w) => { let c = false, e = ""; try { c = f(); } catch (x) { e = " (" + String(x && x.message || x) + ")"; } ok(c, w + e); };
const J = (x) => JSON.stringify(x);
let T0 = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + (T0++) * 3600e3).toISOString();
const key = (id, name, info, o) => Object.assign({ id, name, created_at: ts(), info: info || {} }, o || {});
const beat = (computer, user, bid) => ({ computer, user, beat: { computer, windowsUser: user }, bridges: bid ? { [bid]: { computer, user } } : {} });
function set(list, opts) {
  opts = opts || {};
  TCloud.pane.devices = list.slice(); TLight.st.all = list.slice(); TLight.st.devs = list.filter((d) => !d.revoked);
  G.__local = opts.local || ""; G.__own = opts.own || null; Bridge.st = { user: opts.me || "" };
  FCOwn.LOCALB = { list: (opts.loc || []).map((b) => ({ bridgeId: b })) }; PcName.memo = { k: null };
}
// a fresh browser: nothing remembered
const fresh = () => { LS.clear(); PcName.memo = { k: null }; };
const lab = (ids) => ids.map((i) => PcName.label(i));
const has = (s, ws) => ws.filter((w) => String(s).toLowerCase().includes(w.toLowerCase()));

console.log("== finding 1: another login that starts with this person's login and a dot (ravi -> ravi.sharma, Ravi.Kumar)");
T0 = 0;
set([key("k1", "ACCOUNTS \u00b7 ravi", beat("ACCOUNTS", "ACCOUNTS\\ravi", "go-1")), key("k2", "ACCOUNTS \u00b7 zeeshan", beat("ACCOUNTS", "ACCOUNTS\\zeeshan", "go-2"))],
  { local: "k1", me: "ACCOUNTS\\ravi", loc: ["go-1"] });
for (const mode of [undefined, "held"]) {
  const pre = mode === "held" ? "Could not be brought in (error): " : "";
  for (const u of ["ravi.sharma", "Ravi.Kumar", "ravi.anything"]) {
    const o = PcName.scrub(pre + "open C:\\Users\\" + u + "\\TallyPrime\\data\\10000\\Company.900: Access is denied.", mode);
    ok(!has(o, [u]).length && /Access is denied\.$/.test(o), "[" + (mode || "bridge") + "] " + u + "'s folder not shown: " + J(o));
  }
  for (const u of ["ravi", "ravi.ACCOUNTS", "ravi.000", "ravi.ACCOUNTS.001"]) {
    const s = pre + "open C:\\Users\\" + u + "\\TallyPrime\\data\\10000\\Company.900: Access is denied.";
    ok(PcName.scrub(s, mode) === s, "[" + (mode || "bridge") + "] this person's own folder " + u + " kept as written");
  }
}

console.log("== findings 2, 11, 12: one key one label; a twin with the same Windows name never shares this computer's number");
T0 = 0;
set([key("k1", "ACCOUNTS \u00b7 ravi", beat("ACCOUNTS", "ACCOUNTS\\ravi", "go-1")), key("k2", "ACCOUNTS \u00b7 raj", beat("ACCOUNTS", "ACCOUNTS\\raj", "go-2")),
  key("k3", "TALLY \u00b7 Rent", beat("TALLY", "TALLY\\Rent", "go-3"))], { local: "k1", me: "ACCOUNTS\\ravi", loc: ["go-1"] });
{ const m = PcName.get(), l = lab(["k1", "k2", "k3"]);
  ok(l[0] === "this computer" && l[1] !== "this computer" && new Set(l).size === 3, "labels " + J(l));
  ok(m.pc.get("k1").n !== m.pc.get("k2").n, "the twin's hidden number is not this computer's (" + J([m.pc.get("k1").n, m.pc.get("k2").n]) + ")"); }
T0 = 0;
set([key("c1", "OFFICE \u00b7 admin", beat("OFFICE", "OFFICE\\admin", "go-5")), key("c2", "OFFICE \u00b7 admin", beat("OFFICE", "OFFICE\\admin", "go-6")),
  key("c3", "PC9 \u00b7 anil", beat("PC9", "PC9\\anil", "go-7"))], { local: "c3", me: "PC9\\anil", loc: ["go-7"] });
{ const w = ["c1", "c2"].map((i) => PcName.label(i) + " · " + PcName.login(i, "OFFICE\\admin"));
  ok(w[0] !== w[1], "two cloned machines (same name, same login, two keys) read differently: " + J(w)); }

console.log("== finding 3: ports.go:339 with a dot inside a login");
for (const s of ["TallyPrime is not running in your Windows login (ACCOUNTS\\ravi). TallyPrime is running for: ACCOUNTS\\Rohit K. Sharma (port 9000).",
  "TallyPrime is running for: session 2 (port 9001); QXDOM\\M. Iyer (port 9000)."]) {
  const o = PcName.scrub(s); ok(!has(o, ["Rohit", "Sharma", "Iyer"]).length && /port 9000\)\.$/.test(o), J(o));
}

console.log("== finding 4: Go file errors with any operation word");
for (const op of ["readdir", "FindFirstFile", "chmod", "open"]) {
  const o = PcName.scrub("Could not be brought in (error): " + op + " C:\\Users\\Meena Iyer\\TallyPrime\\data: Access is denied.", "held");
  ok(!has(o, ["meena", "iyer"]).length, op + ": " + J(o));
}

console.log("== findings 6, 7: a company open in two places: two data folders never read the same, and no login in either");
T0 = 0;
set([key("k1", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", "go-1")), key("k2", "OFFICE \u00b7 ravi", beat("OFFICE", "OFFICE\\ravi", "go-2")),
  key("k3", "PC10 \u00b7 rent", beat("PC10", "PC10\\Rent", "go-3"))], { local: "k1", me: "OFFICE\\anshul", loc: ["go-1"] });
const where = (x, l) => (PcName.folder ? PcName.folder(x, l) : PcName.scrub(x.data_folder));
for (const pair of [[{ data_folder: "C:\\Users\\ravi\\Documents\\TallyPrime\\Data", computer: "OFFICE", windows_user: "OFFICE\\ravi" }, { data_folder: "C:\\Users\\Rent\\Documents\\TallyPrime\\Data", computer: "OFFICE", windows_user: "OFFICE\\Rent" }],
  [{ data_folder: "\\\\PC10\\TallyData", computer: "PC10", windows_user: "PC10\\Rent" }, { data_folder: "\\\\SERVER\\TallyData", computer: "PC10", windows_user: "PC10\\Rent" }],
  [{ data_folder: "C:\\Users\\ravi.OFFICE\\Documents\\TallyPrime\\Data", computer: "OFFICE", windows_user: "OFFICE\\ravi" }, { data_folder: "D:\\Tally\\Data", computer: "OFFICE", windows_user: "OFFICE\\anshul" }]]) {
  const w = pair.map((x) => where(x, pair));
  ok(w[0] !== w[1] && !has(w.join(" | "), ["ravi", "Rent", "PC10", "SERVER", "OFFICE", "\\Users\\"]).length, J(w));
}

console.log("== finding 8: ordinary text of a template's shape in held reasons kept as written");
T0 = 0;
set([key("k1", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", "go-1")), key("k2", "Tally \u00b7 Accounts", beat("Tally", "Tally\\Accounts", "go-2")),
  key("k3", "Monday \u00b7 ravi", beat("Monday", "Monday\\ravi@firm.in", "go-3"))], { local: "k1", me: "OFFICE\\anshul", loc: ["go-1"] });
for (const s of ["Goods sent by Ravi Traders not applied", "Open Tally on Monday.", "Tally\\Accounts receivable not posted", "write to ravi@firm.in today",
  "Tally of Rent", "/Users/ravi/ said so", "Reading is paused on Monday."]) ok(PcName.scrub(s, "held") === s, "held: " + J(s));

console.log("== finding 9: a held raw error before the computer keys are read still ends in words, never a name");
set([], { me: "" });
{ const o = PcName.scrub("Could not be brought in (error): open C:\\Users\\meena\\TallyPrime\\data: Access is denied.", "held");
  ok(o !== "Could not be brought in (error)" && !/meena/i.test(o) && /Could not be brought in \(error\): \S/.test(o), J(o)); }

console.log("== finding 10: the same short login on another computer is never 'your login'");
T0 = 0;
set([key("a", "OFFICE \u00b7 admin", beat("OFFICE", "OFFICE\\admin", "b1")), key("b", "OFFICE \u00b7 meena", beat("OFFICE", "OFFICE\\meena", "b2")),
  key("c", "PC9 \u00b7 admin", beat("PC9", "PC9\\admin", "b3"))], { local: "c", me: "PC9\\admin", loc: ["b3"] });
ok(PcName.login("a", "OFFICE\\admin") !== "your login" && PcName.who("OFFICE\\admin") !== "your login", "OFFICE\\admin: " + J([PcName.login("a", "OFFICE\\admin"), PcName.who("OFFICE\\admin")]));
ok(PcName.login("c", "PC9\\admin") === "your login", "this person's own key's login is 'your login'");

console.log("== findings 13, 14: every browser the same labels (fresh, after a rename, a re-pair, a key removed, a login joining)");
T0 = 0;
const k1 = key("s1", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", "g1")), k2 = key("s2", "OTHER \u00b7 meena", beat("OTHER", "OTHER\\meena", "g2"));
const k3 = key("s3", "PC4 \u00b7 anil", beat("PC4", "PC4\\anil", "g3")), k4 = key("s4", "SRV2 \u00b7 priya", {});
const ids = ["s1", "s2", "s3", "s4"];
const all = (l) => l.map((d) => [PcName.label(d.id), ...PcName.users(d).map((u) => PcName.login(d.id, u))].join(" · "));
// the laptop that was open through it all: SRV renamed SRV2 while ravi's bridge is quiet, priya pairs on SRV2, PC4 is
// paired, then ravi's beat says SRV2 (lab3 of the review)
const k1r = Object.assign({}, k1, { info: beat("SRV2", "SRV2\\ravi", "g1") });  // renamed in Windows
const k4b = Object.assign({}, k4, { info: beat("SRV2", "SRV2\\priya", "g4") });  // its first beat
fresh(); set([k1, k2], {}); all([k1, k2]);
set([k1, k2, k4], {}); const laptop0 = lab(ids);
set([k1, k2, k4b], {}); all([k1, k2, k4b]);
set([k1, k2, k4b, k3], {}); all([k1, k2, k4b, k3]);
set([k1r, k2, k3, k4b], {}); const laptop = lab(ids);
// a fresh browser, and a phone that saw the keys in another order
fresh(); set([k1r, k2, k3, k4b], {}); const fresh1 = lab(ids);
fresh(); set([k4b, k3], {}); lab(["s4", "s3"]); set([k3, k4b, k1r, k2], {}); const phone = lab(ids);
ok(J(laptop) === J(fresh1) && J(laptop) === J(phone) && J(laptop0.slice(0, 2)) === J(laptop.slice(0, 2)) && laptop0[3] === laptop[3], "the same labels everywhere: laptop " + J(laptop) + " fresh " + J(fresh1) + " phone " + J(phone));
// a key removed, a re-pair with a new bridge id after the rename
const k2gone = Object.assign({}, k2, { revoked: true }), k5 = key("s5", "SRV2 \u00b7 ravi", beat("SRV2", "SRV2\\ravi", "g9"));
fresh(); set([k1r, k2gone, k3, k4b, k5], {}); const after = lab(ids);
ok(J(after) === J(laptop) && !after.slice(0, 4).includes(PcName.label("s5")), "a removed key and a re-pair move nobody: " + J(after) + " + " + PcName.label("s5"));
// a login joining an older key moves no login
fresh(); set([k1r, k3], {}); const l1 = PcName.login("s3", "PC4\\anil");
const k1j = Object.assign({}, k1r, { info: Object.assign({}, k1r.info, { bridges: { g1: { computer: "SRV2", user: "SRV2\\ravi" }, g7: { computer: "SRV2", user: "SRV2\\aaron" } } }) });
fresh(); set([k1j, k3], {}); ok(PcName.login("s3", "PC4\\anil") === l1, "a login joining an older key moves no other login (" + l1 + ")");

console.log("== finding 15: a local and a domain account with the same short name differ");
T0 = 0;
set([key("t1", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", "b4")), key("t2", "SRV \u00b7 ravi", beat("SRV", "CORP\\ravi", "b5"))], { me: "PC1\\zed" });
ok(PcName.login("t1", "SRV\\ravi") !== PcName.login("t2", "CORP\\ravi"), J([PcName.login("t1", "SRV\\ravi"), PcName.login("t2", "CORP\\ravi")]));

console.log("== finding 16: a company named like a label is never a link");
T0 = 0;
set([key("u1", "OFFICE \u00b7 a", beat("OFFICE", "OFFICE\\a", "x1")), key("u2", "PC2 \u00b7 b", beat("PC2", "PC2\\b", "x2"))], { local: "u1", me: "OFFICE\\a", loc: ["x1"] });
for (const t of ["Computer 1 Traders: books read", PcName.label("u2") + " Traders: books read", "this computer Traders: books read"]) {
  const ps = pcParts(t); ok(ps.length === 1 && ps[0] === t, "no link in " + J(t));
}

console.log("== finding 17: a direct post's record message without the computer's name");
T0 = 0;
set([key("v1", "QX-PC1 \u00b7 a", beat("QX-PC1", "QX-PC1\\a", "y1")), key("v2", "QX-PC2 \u00b7 b", beat("QX-PC2", "QX-PC2\\b", "y2"))], { local: "v1", me: "QX-PC1\\a", loc: ["y1"] });
for (const s of ["1 of 1 in Tally, sent straight to FinCom Bridge 2.5.23 on QX-PC2", "2 ledgers, sent straight to FinCom Bridge on QX-PC1"]) {
  const o = PcName.scrub(s, "/jobs"); ok(!/QX-PC/i.test(o), J(o));
}

console.log("== (B) the cloud's alert sentences and Tally's words are never looked at");
T0 = 0;
set([key("w1", "PC \u00b7 Rent", beat("PC", "PC\\Rent", "z1")), key("w2", "ACCOUNTS \u00b7 Rent", beat("ACCOUNTS", "ACCOUNTS\\Rent", "z2")), key("w3", "Tally \u00b7 Accounts", beat("Tally", "Tally\\Accounts", "z3")),
  key("w4", "TS-01 \u00b7 rohit.sharma", beat("TS-01", "TS-01\\rohit.sharma", "z4"))], { local: "w1", me: "PC\\Rent", loc: ["z1"] });
for (const s of ["Could not post: Ledger 'ACCOUNTS\\Rent deposit' does not exist", "Tally refused: Ledger 'Tally\\Accounts' does not exist",
  "Tally's reply: created 0 of 1, errors 1: Ledger 'TS-01\\rohit.sharma' does not exist!", "Narration: PC\\Rent 2026."]) {
  ok([undefined, "held", "/jobs"].every((p) => PcName.scrub(s, p) === s), "every path: " + J(s));
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
