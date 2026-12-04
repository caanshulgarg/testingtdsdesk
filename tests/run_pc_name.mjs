// node tests/run_pc_name.mjs - next-fix-no-names: app/src/lib/pcName.js under node, with made-up computer keys named to
// collide with ordinary words (ACCOUNTS + raj, Tally + Rent, TS-01 + rohit.sharma).
//   the scrub   Tally's own words (its reply, its refusal, a quoted ledger or party, a narration) are never looked at; a held
//               reason and a posting's words meet only their own templates; the bridge's and the cloud's sentences that can
//               carry a name are said in fixed words by kind (PcName.SAYS); a bridge's own words that still name another
//               login's folder, a share or one of the firm's full logins are said as one fixed sentence (never edited)
//   the labels  (the seventh review) each key its own code from its id, each login a code from the firm and the login: no
//               label moves on a rename, a re-pair, a login joining or a key removed; the refused-bridge headline says what
//               its details say
// Exits 1 on a failure.
const G = globalThis;
const LS = new Map();
G.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };
G.S = { firm: { id: "firm-test" } };
G.TCloud = { pane: { devices: [] }, localRow: () => (G.__local ? { device: { id: G.__local } } : null) };
G.TLight = { st: { all: [], devs: [] } };
G.Bridge = { st: { user: "" } };
G.FCOwn = { LOCALB: { list: [] }, bridge: () => G.__own || null };
const { PcName, pcRefused } = await import(process.env.PCNAME_FILE || "../app/src/lib/pcName.js");

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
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
const lab = (ids) => Object.fromEntries(ids.map((i) => [i, PcName.label(i)]));

// ---------------- the scrub
console.log("== the scrub: Tally's words and ordinary text kept, the bridge's sentences without names");
T0 = 0;
set([key("k1", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", "go-1")), key("k2", "ACCOUNTS \u00b7 raj", beat("ACCOUNTS", "ACCOUNTS\\raj", "go-2")),
  key("k3", "Tally \u00b7 Rent", beat("Tally", "Tally\\Rent", "go-3")), key("k4", "TS-01 \u00b7 rohit.sharma", beat("TS-01", "TS-01\\rohit.sharma", "go-4")),
  key("k5", "OFFICE \u00b7 ravi", beat("OFFICE", "OFFICE\\ravi", "go-5")), key("k6", "qxpc2 \u00b7 QxGamma", beat("qxpc2", "QXDOM\\QxGamma", "go-6")),
  key("k7", "QX-PC1 \u00b7 qxalpha", beat("QX-PC1", "QX-PC1\\qxalpha", "go-7"))], { local: "k1", me: "OFFICE\\anshul", loc: ["go-1"] });
const KEEP = [
  // (1) a full login only as the start of a longer word, and Tally's own words
  "Could not post: Ledger 'ACCOUNTS\\Rajkumar Traders' does not exist", "Tally refused: Ledger 'Tally\\Rental Income' does not exist",
  "Could not post: party 'Accounts\\Rajesh & Sons' does not exist", "OFFICE\\Ravindra Kumar", "Tally\\Rental income", "TS-01\\Rohit.Sharma.HUF",
  "TS-01\\rohit.sharma-HUF ledger", "ACCOUNTS\\raj2026 bills", "Tally's reply: created 0 of 1, errors 1: Ledger 'ACCOUNTS\\raj' does not exist!",
  "Tally refused: Ledger ACCOUNTS\\raj does not exist", "Tally\u2019s reply: created 0 of 2, errors 2: Ledger \u2018Tally\\Rent\u2019 does not exist! | and 1 more",
  "Could not post: Ledger \u201cOFFICE\\ravi\u201d does not exist", "OFFICE\\Ravi Traders", "OFFICE\\ravi & Co", "Narration: ACCOUNTS\\Raj Kumar HUF.",
  // (2) 'Tally of <name>' in free text
  "Tally of Raj Enterprises did not answer", "Tally of Ravi Traders", "Tally of Rent payments", "Tally of Rohit Sharma HUF", "Tally of India", "Tally of the client was checked",
  "Tally of Windows session 0",
  // (3) 'is named for X but' outside the recorder's sentence
  "Tally refused: the voucher is named for Raj but dated April", "Tally refused: the ledger is named for Ravi but the party differs", "FinComRec-2026-12-04.log",
  "Backup FinComRec-raj.log kept",
  // (4) web paths and plain text with /users/
  "see /users/guide for help (Tally)", "path /Users/123/profile", "(/users/list)", "open /Users/ravi/Documents/bank.xlsx", "https://example.com/Users/raj/x", "see http://intranet/Users/ravi/ for it",
  "Visit example.com/Users/ravi/ today",
  // (6) the bridge's bounded holder only in its own sentences
  "the FinCom Bridge of version 2.5 on this computer", "The FinCom Bridge of the firm on this computer is new",
];
// (fix round 1 of the seventh review, design B: in a held reason, a posting's words and Tally's words nothing is looked at;
// a BRIDGE's own words that hold a DOMAIN\\login are said as one fixed sentence, never edited word by word)
const TALLYW = /Tally['\u2019]s reply|Tally refused|['\u2018\u201c"]|does not exist|Narration/;
const bad = [];
for (const path of ["held", "/jobs"]) KEEP.forEach((s) => { const o = PcName.scrub(s, path); if (o !== s) bad.push([path, s, o]); });
KEEP.forEach((s) => { const o = PcName.scrub(s); if (o !== s && !(o === PcName.GENERIC && !TALLYW.test(s) && /\\/.test(s))) bad.push(["bridge", s, o]); });
ok(!bad.length, KEEP.length + " ordinary or Tally's own strings: held and posting paths byte for byte; a bridge's own words as written or the one fixed sentence (never edited)" + (bad.length ? ": " + J(bad) : ""));
const deepKeep = KEEP.map((s) => PcName.deep({ message: s, error: s, note: s }).note);
const bad2 = KEEP.filter((s, i) => s !== deepKeep[i] && !(deepKeep[i] === PcName.GENERIC && !TALLYW.test(s)));
ok(!bad2.length, "the same through PcName.deep (a bridge's answer)" + (bad2.length ? ": " + J(bad2.slice(0, 5)) : ""));
const SAY = [
  // [input, must not contain (regex), must contain]
  ["Could not be brought in (error): ACCOUNTS\\raj has no rights.", /raj|ACCOUNTS/, "Could not be brought in (error): an error that names another computer or Windows login.", "held"],
  ["Could not be brought in (error): TS-01\\rohit.sharma.", /rohit|TS-01/, "Could not be brought in (error): an error that names another computer or Windows login.", "held"],
  ["Paid OFFICE\\anshul for it", /anshul|OFFICE/, "FinCom Bridge reported a problem that names another computer or Windows login."],
  ["Could not be brought in (error): OFFICE\\ravi has no rights on C:\\ProgramData\\FinCom\\state\\ravi\\keys", /ravi|OFFICE/, "an error that names another computer or Windows login.", "held"],
  ["Tally of ACCOUNTS\\raj", /raj|ACCOUNTS/, "Tally of another login"],
  ["Tally of raj", /raj/, "Tally of another login"],
  ["Recorder: FinComRec-raj.log is named for raj but another Windows user owns it: not read", /raj/, "but another Windows user owns it"],
  ["Recorder: TEST TRADERS: lines of another Windows user (Rohit Kumar) are not read by this bridge", /rohit/i, "Recorder: TEST TRADERS: lines of another Windows user are not read by this bridge"],
  ["Could not be brought in (error): open C:\\Users\\raj\\TallyPrime\\data: access denied", /raj/, "open a file in another Windows login\u2019s folder: access denied", "held"],
  ["Could not be brought in (error): open \\Users\\raj\\TallyPrime\\data", /raj/, "Could not be brought in (error): an error that names", "held"],
  ["/Users/ravi/Library/x could not be read.", /ravi/, "FinCom Bridge reported a problem that names another computer or Windows login."],
  // (5) the bridge's lease sentence (jobs.go 1194/1199/1201; the holder: safety.go's computer + bridge id)
  ["Waiting: another FinCom Bridge (QX-PC1 go-7f3a2b, until 2026-12-04T10:00:00Z) is posting to TEST TRADERS now \u2014 this one follows after it, by itself", /QX-PC1|go-7f/i, "is posting to TEST TRADERS now"],
  ["Waiting: another FinCom Bridge (ACCOUNTS go-4) is reading TEST TRADERS; it gives way to this posting at its next request \u2014 this one follows by itself", /ACCOUNTS|go-4/, "is reading TEST TRADERS"],
  ["Waiting: another FinCom Bridge (qxpc2 go-3, until 2026-12-04T10:00:00Z) is posting to or reading TEST TRADERS now \u2014 this one follows by itself", /qxpc2|go-3/i, "is posting to or reading TEST TRADERS"],
  ["Waiting: another FinCom Bridge (QXNEWHOST go-9a) is posting to ZQ CO now", /QXNEWHOST|go-9a/i, "another FinCom Bridge is posting to ZQ CO now"],
  ["Keeping ZQ BETA PAPER: another FinCom Bridge (QX-PC1 go-2) is reading or posting this company now; this one gives way", /QX-PC1|go-2/, "Keeping ZQ BETA PAPER: another FinCom Bridge"],
  // (6) a login with a space and no key here, in the bridge's bounded sentences (ports.go:639, anyport.go:306)
  ["owner unknown; the FinCom Bridge of QX-PC1\\Rohit Kumar on this computer uses this Tally", /rohit|QX-PC1/i, "the FinCom Bridge of another login on this computer"],
  ["Windows did not say whose TallyPrime listens on port 9000, and the FinCom Bridge of Rohit Kumar on this computer already uses it; nothing was asked there.", /rohit/i, "the FinCom Bridge of another login on this computer already uses it"],
  ["owner unknown; the FinCom Bridge of \u0930\u094b\u0939\u093f\u0924 \u0915\u0941\u092e\u093e\u0930 on this computer uses this Tally", /\u0930\u094b\u0939\u093f\u0924/, "the FinCom Bridge of another login on this computer"],
  // (low 3) fvu.go's 'the rights of X, who' and 'Sign in to Windows as X', the gap alert's 'sent by HOST · login'
  ["The FVU is read with the rights of ACCOUNTS\\Administrator, who is not signed in to this computer now. Sign in to Windows as ACCOUNTS\\Administrator, then try again.", /Administrator|ACCOUNTS/, "The FVU is read with the rights of the Windows user this bridge works for, who is not signed in to this computer now. Sign in to Windows as that user, then try again."],
  ["TEST TRADERS: 3 changes sent by qxpc2 \u00b7 QXDOM\\QxGamma not applied (tried 5 times: timeout); read the Day Book of 01-Dec-2026 again", /qxpc2|QxGamma/i, "TEST TRADERS: 3 changes sent by ", "gap"],
  ["TEST TRADERS: 3 changes sent by QXNEW-PC \u00b7 QXNEW-PC\\guest not applied (tried 5 times: timeout)", /QXNEW|guest/i, "sent by a computer not applied", "gap"],
];
for (const [s, rx, want, path] of SAY) { const o = PcName.scrub(s, path); ok(!rx.test(o) && o.includes(want), J(s).slice(0, 90) + " -> " + J(o)); }
// the lease holder said by its label when the computer is one of the firm's
const ls = PcName.scrub("Waiting: another FinCom Bridge (qxpc2 go-3) is posting to TEST TRADERS now");
ok(ls === "Waiting: another FinCom Bridge (on " + PcName.label("k6") + ") is posting to TEST TRADERS now", "the lease holder by its computer's label: " + ls);
// (2) 'Tally of X' as a port's own field: any holder (it is the Windows login of that Tally), as written; free text: no
const pe = PcName.deep({ sessions: [{ port: 9000, error: "Tally of QX-PC1\\Rohit Kumar" }, { port: 9001, error: "Tally of Windows session 0" }], ports: [{ port: 9002, error: "Tally of Rohit Kumar" }] });
ok(pe.sessions[0].error === "Tally of another login" && pe.sessions[1].error === "Tally of Windows session 0" && pe.ports[0].error === "Tally of another login", "a port entry's 'Tally of <login>' (owntally253.go:50): " + J(pe));
const pe2 = PcName.deep({ message: "Tally of Rohit Kumar" });
ok(pe2.message === "Tally of Rohit Kumar", "the same words in another field (not a port's): kept (" + pe2.message + ")");

// (1) a posting's words (the bridge's /jobs, /post, /unpost answers): Tally's reply kept whole, only the lease's holder out
const JM = ["Tally's reply: created 0 of 1, errors 1: Ledger ACCOUNTS\\raj does not exist!", "Could not post: Ledger ACCOUNTS\\raj Traders does not exist", "Altered in Tally: it existed already"];
const jm = JM.map((s) => PcName.scrub(s, "/jobs?id=job-1"));
ok(J(jm) === J(JM), "a posting's words (/jobs) byte for byte, a login inside Tally's words too: " + J(jm));
const jd = PcName.deep({ ok: true, jobs: [{ id: "j1", message: JM[1], items: [{ message: JM[0], error: JM[1] }] }, { id: "j2", message: "Waiting: another FinCom Bridge (ACCOUNTS go-4) is reading ZQ CO" }] }, 0, "/jobs");
ok(jd.jobs[0].message === JM[1] && jd.jobs[0].items[0].message === JM[0] && jd.jobs[0].items[0].error === JM[1] && !/ACCOUNTS|go-4/.test(jd.jobs[1].message), "the same through PcName.deep of a /jobs answer; the lease's holder out: " + J(jd.jobs[1].message));
const pd = PcName.deep({ ok: false, results: [{ ok: false, message: "Tally's reply: created 0 of 1, errors 1: Ledger 'TS-01\\rohit.sharma' does not exist!" }] }, 0, "/post");
ok(/TS-01\\rohit\.sharma/.test(pd.results[0].message), "a /post answer's words kept: " + pd.results[0].message);

// ---------------- fix round 3: the design (no rewriting by shape; the firm's exact names; one table of the bridge's and the
// cloud's sentences in fixed words; one label for one machine; logins numbered by first seen)
console.log("== fix round 3: nothing rewritten by its shape, the firm's names exactly, the table's sentences in fixed words");
T0 = 0;
set([key("k1", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", "go-1")), key("k2", "ACCOUNTS \u00b7 raj", beat("ACCOUNTS", "ACCOUNTS\\raj", "go-2")),
  key("k3", "Tally \u00b7 Rent", beat("Tally", "Tally\\Rent", "go-3")), key("k4", "TS-01 \u00b7 rohit.sharma", beat("TS-01", "TS-01\\rohit.sharma", "go-4")),
  key("k5", "OFFICE \u00b7 ravi", beat("OFFICE", "OFFICE\\ravi", "go-5")), key("k6", "qxpc2 \u00b7 QxGamma", beat("qxpc2", "QXDOM\\QxGamma", "go-6"))], { local: "k1", me: "OFFICE\\anshul", loc: ["go-1"] });
// (a) a name FinCom does not know, outside the table's sentences: never guessed from the text's shape
// (fix round 1 of the seventh review: a bridge's own words that name another login's profile folder, a share, a FinCom
// state folder or one of the firm's full logins are said as one fixed sentence; a path anyone may see, ordinary words and a
// DOMAIN\\word the firm has no key for, as written)
const SHAPE = ["Bill of HOLD\\zed paid", "Tally of Zed Traders", "D:\\Clients\\ACCOUNTS\\2026", "C:\\Users\\Public\\TallyPrime\\tally.ini", "C:\\ProgramData\\FinCom\\addon\\FinComRecorder.tdl"];
const sh = SHAPE.map((x) => [x, PcName.scrub(x)]).filter(([a, b]) => a !== b);
ok(!sh.length, "a path anyone may see, and ordinary words: kept as written" + (sh.length ? ": " + J(sh) : ""));
const SHAPE2 = ["C:\\Users\\Zed\\notes.txt is attached", "Copy it to \\\\FILESRV\\share\\2026 first", "C:\\ProgramData\\FinCom\\state\\zed\\keys was read"];
const sh2 = SHAPE2.map((x) => [x, PcName.scrub(x)]).filter(([a, b]) => b !== PcName.GENERIC);
ok(!sh2.length, "a bridge's words naming a folder, share or login the firm has no key for: the one fixed sentence" + (sh2.length ? ": " + J(sh2) : ""));
// (b) the firm's own names, exactly and whole, whatever follows them
const GN = "FinCom Bridge reported a problem that names another computer or Windows login.";
const EX = [["Paid by OFFICE\\ravi then it stopped", GN], ["Copy it to \\\\TS-01\\data first", GN],
  ["read C:\\Users\\rohit.sharma\\TallyPrime\\x.ini", GN], ["kept in C:\\ProgramData\\FinCom\\state\\raj\\keys", GN],
  ["Mail ACCOUNTS\\RAJ now.", GN], ["my folder C:\\Users\\anshul\\Desktop", "my folder C:\\Users\\anshul\\Desktop"]];
for (const [a, b] of EX) { const o = PcName.scrub(a); ok(o === b, "a bridge's words: " + J(a) + " -> " + J(o)); }
// (c) the table: every sentence of the bridge's and the cloud's that can carry a name, in fixed words (an unknown name too)
ok(Array.isArray(PcName.SAYS) && PcName.SAYS.length >= 20 && PcName.SAYS.every((x) => typeof x[0] === "string" && /^[bhjtg]+$/.test(x[1]) && x[2] instanceof RegExp && (typeof x[3] === "function" || x[4] === true)),
  "one table of the bridge's and the cloud's sentences (PcName.SAYS: where, template, fixed words): " + (PcName.SAYS ? PcName.SAYS.length : "none"));
const FIX = [
  ["Port 9001 is the TallyPrime of QX-PC9\\Zed Q, another Windows user on this computer. FinCom Bridge uses only your own TallyPrime (OFFICE\\anshul): open TallyPrime in your own login and use its port.",
    "Port 9001 is the TallyPrime of another Windows user on this computer. FinCom Bridge uses only your own TallyPrime: open TallyPrime in your own login and use its port."],
  ["Your TallyPrime's port 9000 is used by Zed Q's Tally: set your own port 9001 in F1 \u2192 Settings \u2192 Connectivity, press Ctrl+A to save, then reopen TallyPrime.",
    "Your TallyPrime's port 9000 is used by another login's Tally: set your own port 9001 in F1 \u2192 Settings \u2192 Connectivity, press Ctrl+A to save, then reopen TallyPrime."],
  ["Your TallyPrime is running but cannot accept connections: port 9000 is already taken by Zed Q's Tally.", "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by another login's Tally."],
  ["TallyPrime is not running in your Windows login (OFFICE\\anshul). TallyPrime is running for: QX-PC9\\Zed Q (port 9001); session 3 (port 9002).",
    "TallyPrime is not running in your Windows login. TallyPrime is running for: another Windows login (port 9001); session 3 (port 9002)."],
  ["Port 9000 is taken by another program (tally.exe, Zed Q), so your TallyPrime cannot use it.", "Port 9000 is taken by another program (tally.exe), so your TallyPrime cannot use it."],
  ["Your TallyPrime is running but cannot accept connections: port 9000 is already taken by the TallyPrime of QX-PC9\\Zed Q. Only one program can use a port, so each user needs a different one.",
    "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by the TallyPrime of another Windows user. Only one program can use a port, so each user needs a different one."],
  ["FinCom Bridge 2.5.23 (Go) started on 127.0.0.1:9100: main; working for ZED\\Zed Q, Windows session 2; runs for this user", "FinCom Bridge 2.5.23 (Go) started on 127.0.0.1:9100: main; working for another login, Windows session 2; runs for this user"],
  ["Refused a request from a program of another Windows user (/post): ZED\\Zed Q", "Refused a request from a program of another Windows user (/post)"],
  ["Recorder: C:\\Users\\Zed Q\\FinComRec-zedq.log is named for zedq but another Windows user owns it: not read", "Recorder: a file named for another login, but another Windows user owns it: not read"],
  ["Not posted into ZZ CO: the computer it was for (ZEDPC \u00b7 zed) has no FinCom Bridge that may post just now.", "Not posted into ZZ CO: the computer it was for has no FinCom Bridge that may post just now."],
  ["moved to its own computer key (ZEDPC \u00b7 zed) by the bridge itself", "moved to its own computer key by the bridge itself"],
  ["Start FinCom Bridge on ZEDPC.", "Start FinCom Bridge on a computer."], ["Open Tally on qxpc2.", "Open Tally on " + PcName.label("k6") + "."],
  ["Tally on ZEDPC runs as administrator. Open it normally.", "Tally on a computer runs as administrator. Open it normally."],
  ["Could not be brought in (error): open C:\\Users\\Zed Q\\TallyPrime\\x.ini: Access is denied.", "Could not be brought in (error): open a file in another Windows login\u2019s folder: Access is denied."],
  ["Recorder: TEST TRADERS: lines of another Windows user (ZED\\Zed Q) are not read by this bridge", "Recorder: TEST TRADERS: lines of another Windows user are not read by this bridge"],
  ["This computer key cannot use bridge go-1a2b3c: it belongs to ZEDPC \u00b7 ZED\\Zed Q. Ask the firm's owner.", "This computer key cannot use bridge go-1a2b3c: it belongs to another computer key. Ask the firm's owner."],
  ["Nobody can post into ZZ CO just now: the only computer that has it open (ZEDPC \u00b7 zed) is set to Changes only. Open the company in Tally on a computer that may post (QX9 \u00b7 q9), or ask the owner to switch Changes only off for that bridge.",
    "Nobody can post into ZZ CO just now: the only computer that has it open is set to Changes only. Open the company in Tally on a computer that may post, or ask the owner to switch Changes only off for that bridge."],
  ["Queued: waits for the FinCom Bridge on ZEDPC \u00b7 zed (not heard from since 04-Dec-2026 10:00 IST)", "Queued: waits for the FinCom Bridge on a computer (not heard from since 04-Dec-2026 10:00 IST)"],
  ["Queued: posts by itself when ZZ CO is opened in Tally on ZEDPC (D:\\Tally\\Data) with FinCom Bridge", "Queued: posts by itself when ZZ CO is opened in Tally on a computer with FinCom Bridge"],
  ["the same change came as line 42 (held, from ZEDPC)", "the same change came as line 42 (held, from a computer)"],
  ["the FinCom Bridge it was for (ZEDPC \u00b7 zed) is set to Changes only", "the FinCom Bridge it was for is set to Changes only"],
];
// (each where it comes from: the cloud's tell words, a posting's words, a held reason; the rest a bridge's words)
const pathOf = (a) => (/^(Start FinCom Bridge on|Open Tally on|Tally on )/.test(a) ? "tell" : /^Queued: /.test(a) ? "/jobs" : /\bline \d+ \(/.test(a) ? "held" : undefined);
for (const [a, b] of FIX) { const o = PcName.scrub(a, pathOf(a)); ok(o === b, "fixed words: " + J(a).slice(0, 70) + " -> " + J(o)); }
// (b) the message's own structured names (a bridge's answer: its user fields), exactly
const sd = PcName.deep({ heldUser: "QX-PC9\\Zed Q", words: "Port 9003 is held by QX-PC9\\Zed Q now", rows: [{ say: "QX-PC9\\Zed Q has it" }] });
ok(!/Zed/.test(sd.words + sd.rows[0].say), "a bridge's answer's own user field said nowhere in its sentences: " + J([sd.words, sd.rows[0].say]));
// (d) one machine one label: another login's key on this computer is "this computer" too, once its bridge answers here
// (check round 1, finding 5: a key of the same Windows name with no such proof may be another machine, a clone)
FCOwn.LOCALB = { list: [{ bridgeId: "go-1" }, { bridgeId: "go-5" }] }; PcName.memo = { k: null };
ok(PcName.label("k5") === "this computer" && PcName.label("k1") === "this computer" && PcName.rep("k5") === PcName.rep("k1"),
  "another login's key on this computer (its bridge answers here): 'this computer' too, one option (" + J(lab(["k1", "k5"])) + ")");
// (d) logins by first seen: a new key on a shared server (paired later) moves no login of an older key's bridges
T0 = 0;
const s1 = key("s1", "SRVX", { computer: "SRVX", user: "SRVX\\anshul", bridges: { "go-a1": { computer: "SRVX", user: "SRVX\\anshul" }, "go-f2": { computer: "SRVX", user: "SRVX\\ravi" } } });
const s2 = key("s2", "SRVX \u00b7 priya", { computer: "SRVX", user: "SRVX\\priya", bridges: { "go-c3": { computer: "SRVX", user: "SRVX\\priya" } } });
const sl = () => ({ anshul: PcName.login("s1", "anshul"), ravi: PcName.login("s1", "ravi"), priya: PcName.login("s2", "priya"), meena: PcName.login("s1", "meena"), kiran: PcName.login("s3", "kiran") });
set([s1, s2], { me: "zz" }); const S0 = sl();
s1.info = JSON.parse(J(s1.info)); s1.info.bridges["go-b9"] = { computer: "SRVX", user: "SRVX\\meena" }; set([s1, s2], { me: "zz" }); const S1 = sl();
const s3 = key("s3", "SRVX \u00b7 kiran", { computer: "SRVX", user: "SRVX\\kiran", bridges: { "go-e5": { computer: "SRVX", user: "SRVX\\kiran" } } });
set([s1, s2, s3], { me: "zz" }); const S2 = sl();
ok(S1.anshul === S0.anshul && S1.ravi === S0.ravi && S1.priya === S0.priya && S2.anshul === S1.anshul && S2.ravi === S1.ravi && S2.priya === S1.priya && S2.meena === S1.meena && /^Windows login [A-Z0-9]{3,}$/.test(S2.kiran)
  && new Set(Object.values(S2)).size === 5, "a login joins, then a new key is paired on the same server: no login's code moves, none doubles (" + J(S0) + " -> " + J(S1) + " -> " + J(S2) + ")");

// ---------------- the logins' numbers
console.log("== the logins: numbered once per computer, never moving");
T0 = 0;
const k1 = key("k1", "SRV", { computer: "SRV", user: "SRV\\anshul", bridges: { "go-a1": { computer: "SRV", user: "SRV\\anshul" }, "go-f2": { computer: "SRV", user: "SRV\\ravi" } } });
const k2 = key("k2", "SRV \u00b7 priya", { computer: "SRV", user: "SRV\\priya", bridges: { "go-c3": { computer: "SRV", user: "SRV\\priya" } } });
const k3 = key("k3", "SRV \u00b7 meera", { computer: "SRV", user: "SRV\\meera", bridges: { "go-d4": { computer: "SRV", user: "SRV\\meera" } } });
const lg = () => ({ anshul: PcName.login("k1", "anshul"), ravi: PcName.login("k1", "ravi"), priya: PcName.login("k2", "priya"), meera: PcName.login("k3", "meera") });
set([k1, k2, k3], { me: "zz" }); const L0 = lg();
k1.info = JSON.parse(J(k1.info)); k1.info.bridges["go-b9"] = { computer: "SRV", user: "SRV\\meena" }; set([k1, k2, k3], { me: "zz" }); const L1 = lg();
ok(L1.priya === L0.priya && L1.meera === L0.meera, "a login's bridge joins an older shared key: a later key's logins keep their numbers (" + J(L0) + " -> " + J(L1) + ")");
k1.info = JSON.parse(J(k1.info)); k1.info.user = "SRV\\ravi"; set([k1, k2, k3], { me: "zz" }); const L2 = lg();
ok(J(L2) === J(L1), "the key's info.user now says another login (its last hello): no number moves (" + J(L1) + " -> " + J(L2) + ")");
const nums = Object.values(L2).map((x) => x.replace("Windows login ", ""));
ok(new Set(nums).size === nums.length && nums.every((x) => /^[A-Z0-9]{3,}$/.test(x)), "every login its own code (" + J(L2) + ")");

// ---------------- the computers' numbers
console.log("== the computers: a rename in Windows, a re-pair: every key its own code, never moving");
T0 = 0;
const a1 = key("a1", "OLDPC \u00b7 ravi", beat("OLDPC", "OLDPC\\ravi", "go-ravi")), x1 = key("x1", "OTHER \u00b7 meena", beat("OTHER", "OTHER\\meena", "go-meena")), a2 = key("a2", "NEWPC \u00b7 priya", beat("NEWPC", "NEWPC\\priya", "go-priya"));
set([a1, x1, a2], { me: "zz" }); const A0 = lab(["a1", "x1", "a2"]);
a1.info = beat("NEWPC", "NEWPC\\ravi", "go-ravi"); set([a1, x1, a2], { me: "zz" }); const A = lab(["a1", "x1", "a2"]);
ok(J(A0) === J(A) && new Set(Object.values(A)).size === 3 && Object.values(A).every((w) => /^Computer [A-Z0-9]{3}$/.test(w)), "renamed OLDPC -> NEWPC: no label moves, one per key (" + J(A0) + " -> " + J(A) + ")");
T0 = 0;
const b1 = key("b1", "OLDPC \u00b7 ravi", beat("NEWPC", "NEWPC\\ravi", "go-ravi")), bx = key("bx", "OTHER \u00b7 meena", beat("OTHER", "OTHER\\meena", "go-meena"));
const b2 = key("b2", "NEWPC \u00b7 ravi", {}), by = key("by", "THIRD \u00b7 anil", beat("THIRD", "THIRD\\anil", "go-anil"));
set([b1, bx, b2, by], { me: "zz" }); const B0 = lab(["b1", "bx", "b2", "by"]);
b2.info = beat("NEWPC", "NEWPC\\ravi", "go-ravi2"); set([b1, bx, b2, by], { me: "zz" }); const B1 = lab(["b1", "bx", "b2", "by"]);
ok(J(B0) === J(B1) && !Object.values(B0).includes("a new computer"), "ravi re-pairs after the rename: before and after its first beat nobody moves (" + J(B0) + " -> " + J(B1) + ")");

// ---------------- the refused bridge: headline and details agree
console.log("== the refused bridge: the bell's headline says what its details say");
T0 = 0;
const o1 = key("o1", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", "go-o1")), o2 = key("o2", "SRV \u00b7 priya", beat("SRV", "SRV\\priya", "go-o2"));
const o3 = key("o3", "PC7 \u00b7 anil", beat("PC7", "PC7\\anil", "go-o3")), o4 = key("o4", "SRV \u00b7 gone", beat("SRV", "SRV\\gone", "go-o4"), { revoked: true });
set([o1, o2, o3, o4], { local: "o1", loc: ["go-o1", "go-o2"], me: "zz" });
const head = PcName.refusedHead;
ok(typeof head === "function", "PcName.refusedHead: the headline from the same owner as the details");
const CASES = {
  "owner on the same computer (tried by o2)": { bridge_id: "go-o1", owner_device_id: "o1", device_id: "o2", tried_user: "SRV\\priya" },
  "owner on another computer": { bridge_id: "go-o3", owner_device_id: "o3", device_id: "o2", tried_user: "SRV\\priya" },
  "owner unknown id": { bridge_id: "go-zz", owner_device_id: "zz", device_id: "o2", tried_user: "SRV\\priya" },
  "owner a removed key, same computer": { bridge_id: "go-o4", owner_device_id: "o4", device_id: "o2", tried_user: "SRV\\priya" },
  "older db (no owner_device_id), owner on the same computer": { bridge_id: "go-o1", device_id: "o2", tried_user: "SRV\\priya" },
  "older db, owner on another computer": { bridge_id: "go-o3", device_id: "o2", tried_user: "SRV\\priya" },
  "tried by a key on another computer (o3), owner o1": { bridge_id: "go-o1", owner_device_id: "o1", device_id: "o3", tried_user: "PC7\\anil" },
};
for (const [n, x] of Object.entries(CASES)) {
  if (typeof head !== "function") break;
  // (check round 1, finding 7: the headline names the owner in the very words of its details)
  const h = head(x), d = pcRefused(x.bridge_id, x.owner_device_id, x.device_id), ow = (/: it belongs to (.*?)\. Ask/.exec(d) || [, "?"])[1];
  const fit = h.includes(", which belongs to " + ow + "; FinCom refused it.");
  const tried = /^A FinCom Bridge (of (another|your) login on (this computer|Computer [A-Z0-9]{3,})|on (another|this) computer) tried/.test(h);
  ok(fit && tried && !/SRV|PC7|ravi|priya|anil/.test(h), n + ":\n         HEAD " + h + "\n         DETAILS " + d);
}

// ---------------- fix round 2 of check round 1 (this run): ledgers in held reasons and postings, the person's own profile
// folder, numbers that never move, clones, whose key, the refused headline
console.log("== check round 1: held reasons and postings keep ledgers; own profile folder kept; numbers kept; clones apart");
let FRESH = 0;
const fresh = async () => { LS.clear(); const M = await import((process.env.PCNAME_FILE || "../app/src/lib/pcName.js") + "?fresh=" + (++FRESH)); return M; };
{
  const { PcName: P } = await fresh();
  T0 = 0;
  const L = [key("f1", "OFFICE \u00b7 anshul", beat("OFFICE", "OFFICE\\anshul", "go-f1")), key("f2", "OFFICE \u00b7 ravi", beat("OFFICE", "OFFICE\\ravi", "go-f2")),
    key("f3", "Tally \u00b7 Accounts", beat("Tally", "Tally\\Accounts", "go-f3")), key("f4", "PC \u00b7 Rent", beat("PC", "PC\\Rent", "go-f4")), key("f5", "Accounts \u00b7 Rent", beat("Accounts", "Accounts\\Rent", "go-f5"))];
  TCloud.pane.devices = L.slice(); TLight.st.all = L.slice(); TLight.st.devs = L.slice(); G.__local = "f1"; G.__own = null; Bridge.st = { user: "OFFICE\\anshul" }; FCOwn.LOCALB = { list: [{ bridgeId: "go-f1" }] }; P.memo = { k: null };
  // finding 1: the cloud's ledger templates (migration-89:185/188) and ordinary ledger words, in a held reason
  const HELD = ["Tally\\Accounts receivable: that name is another ledger's in FinCom; the name stays", "no live ledger Tally\\Accounts with that Tally GUID",
    "TDS\\TCS Payable: that name is another ledger's in FinCom; the name stays", "OFFICE\\ravi expenses", "Expenses: PC\\Rent paid monthly", "Narration: Accounts\\Rent.", "Office\\Ravi.",
    "Ledger Tally\\Accounts dept does not exist", "Tally\\Accounts is named Tally\\Accounts dept in Tally now; FinCom did not rename it (x); nothing was changed, the name stays until this is looked at"];
  const hb = HELD.map((x) => [x, P.scrub(x, "held")]).filter(([a, b]) => a !== b);
  ok(!hb.length, "finding 1: " + HELD.length + " held reasons with ledger names that equal a firm login: byte for byte" + (hb.length ? ": " + J(hb) : ""));
  const JB = ["Could not post: Ledger Tally\\Accounts dept does not exist", "OFFICE\\ravi expenses", "Narration: Accounts\\Rent.", "Office\\Ravi."];
  const jb = [];
  for (const path of ["/jobs", "/import?company=x"]) JB.forEach((x) => { const o = P.scrub(x, path); if (o !== x) jb.push([path, x, o]); });
  ok(!jb.length, "finding 1: a posting's message (/jobs) and a pre-1.12 bridge's /import words: byte for byte" + (jb.length ? ": " + J(jb) : ""));
  const jo = ["Goods sent by Ravi Traders not applied to bill 45", "Open Tally on Monday.", "Bank charges; working for Ravi Traders, Windows session 2"].map((x) => [x, P.scrub(x, "/jobs")]).filter(([a, b]) => a !== b);
  ok(!jo.length, "finding 1: a posting's words only meet the posting's own templates (the lease, the cloud's posting sentences)" + (jo.length ? ": " + J(jo) : ""));
  const imp = P.deep({ ok: true, results: [{ ok: false, message: "Could not post: Ledger OFFICE\\ravi expenses does not exist" }, { ok: false, message: "OFFICE\\ravi expenses" }] }, 0, "/import");
  ok(imp.results[0].message === "Could not post: Ledger OFFICE\\ravi expenses does not exist" && imp.results[1].message === "OFFICE\\ravi expenses", "finding 1: a /import answer's results[].message kept: " + J(imp.results.map((r) => r.message)));
  const DEF = ["Tally\\Accounts receivable: that name is another ledger's in FinCom; the name stays", "no live ledger Tally\\Accounts with that Tally GUID", "Ledger Tally\\Accounts dept does not exist", "Narration: Accounts\\Rent."];
  const db = DEF.map((x) => [x, P.scrub(x)]).filter(([a, b]) => a !== b);
  ok(!db.length, "finding 1: the same templates through any scrub (a bridge's words): the ledger's name put aside" + (db.length ? ": " + J(db) : ""));
  // (a held reason's raw error still loses the firm's names; the cloud's posting sentences that name a computer: fixed words)
  const he = P.scrub("Could not be brought in (error): OFFICE\\ravi has no rights", "held");
  ok(he === "Could not be brought in (error): an error that names another computer or Windows login.", "finding 1: a held reason's raw error is said without the login: " + he);
  const PS = [["Started on OFFICE \u00b7 OFFICE\\ravi, and that FinCom Bridge can no longer post (not the main bridge any more)", /OFFICE|ravi/],
    ["Held: OFFICE \u00b7 OFFICE\\ravi was posting this and can no longer post (not the main bridge any more, or Changes only)", /OFFICE|ravi/],
    ["Moved to QXNEW \u00b7 QXNEW\\zed (the same Windows user, the same computer): the bridge it was for can no longer post", /QXNEW|zed/],
    ["Still waiting after 6 hours (since 04-Dec-2026 10:00 IST) for QXNEW \u00b7 QXNEW\\zed, which started it. Open ZZ CO in Tally there.", /QXNEW|zed/],
    ["The FVU could not be started for QXNEW\\zed: access denied", /QXNEW|zed/], ["Reading is paused on QXNEW.", /QXNEW/]];
  for (const path of ["/jobs", undefined, "tell"]) for (const [x, rx] of (path === "/jobs" ? PS.slice(0, 4) : path ? PS.slice(5) : PS.slice(4, 5))) { const o = P.scrub(x, path); ok(!rx.test(o) && o.length > 20, "low 5/6/9: the cloud's or the bridge's sentence naming a computer (" + (path || "any") + "): " + J(o)); }
  // finding 2: this person's own profile folder named user.DOMAIN / user.COMPUTER is theirs: kept; another login's is not
  const own = "open C:\\Users\\anshul.OFFICE\\Downloads\\bank.xlsx: The process cannot access the file";
  ok(P.scrub(own) === own && P.scrub(own, "held") === own, "finding 2: the person's own profile folder (anshul.OFFICE) kept: " + P.scrub(own));
  const own2 = "open C:\\Users\\Anshul.OFFICE\\x.xlsx: denied", oth = P.scrub("open C:\\Users\\ravi.OFFICE\\x.xlsx: denied");
  ok(P.scrub(own2) === own2 && !/ravi/i.test(oth), "finding 2: own folder in any case kept; another login's 'ravi.OFFICE' not (" + oth + ")");
}
{
  // low 10: before the computer keys are read, a held reason's raw error is not shown (never a login left in it)
  const { PcName: P } = await fresh();
  TCloud.pane.devices = []; TLight.st.all = []; TLight.st.devs = []; G.__local = ""; Bridge.st = { user: "" }; FCOwn.LOCALB = { list: [] }; P.memo = { k: null };
  const e0 = P.scrub("Could not be brought in (error): OFFICE\\ravi has no rights", "held");
  ok(e0 === "Could not be brought in (error): an error that names another computer or Windows login.", "low 10 / finding 9: no keys read yet: the raw error said in plain words, no login (" + e0 + ")");
}
{
  // finding 4: computer numbers by first seen, never moving (an older key heard later; a renamed server's quiet login)
  let { PcName: P } = await fresh();
  const setP = (l, o) => { o = o || {}; TCloud.pane.devices = l.slice(); TLight.st.all = l.slice(); TLight.st.devs = l.filter((d) => !d.revoked); G.__local = o.local || ""; G.__own = null; Bridge.st = { user: o.me || "zz" }; FCOwn.LOCALB = { list: (o.loc || []).map((b) => ({ bridgeId: b })) }; P.memo = { k: null }; };
  const labP = (l) => Object.fromEntries(l.map((d) => [d.id, P.label(d.id)]));
  T0 = 0;
  const p1 = key("p1", "PCA \u00b7 ravi"), p2 = key("p2", "PCB \u00b7 meena", beat("PCB", "PCB\\meena", "bm"));
  setP([p1, p2]); const l1 = labP([p1, p2]); p1.info = beat("PCA", "PCA\\ravi", "br"); setP([p1, p2]); const l2 = labP([p1, p2]);
  ok(J(l1) === J(l2) && l2.p1 !== l2.p2 && /^Computer [A-Z0-9]{3}$/.test(l2.p1), "finding 4: an older key heard for the first time moves nobody (" + J(l1) + " -> " + J(l2) + ")");
  ({ PcName: P } = await fresh()); T0 = 0;
  const r1 = key("r1", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", "b-r")), r2 = key("r2", "OTHER \u00b7 meena", beat("OTHER", "OTHER\\meena", "b-m"));
  const r3 = key("r3", "SRV2 \u00b7 priya", beat("SRV2", "SRV2\\priya", "b-p")), r4 = key("r4", "PC4 \u00b7 anil", beat("PC4", "PC4\\anil", "b-a"));
  setP([r1, r2, r3, r4]); const A0 = labP([r1, r2, r3, r4]);
  r1.info = beat("SRV2", "SRV2\\ravi", "b-r"); setP([r1, r2, r3, r4]); const A1 = labP([r1, r2, r3, r4]);
  ok(J(A0) === J(A1), "finding 4: a renamed server's quiet login: nobody moves (" + J(A0) + " -> " + J(A1) + ")");
  const r5 = key("r5", "PC5 \u00b7 gita", beat("PC5", "PC5\\gita", "b-g")); setP([r1, r2, r3, r4, r5]); const A2 = labP([r1, r2, r3, r4, r5]);
  ok(!Object.values(A1).includes(A2.r5) && J(Object.fromEntries(Object.entries(A2).filter(([k]) => k !== "r5"))) === J(A1), "finding 4: a new computer takes its own code, nobody moves (" + A2.r5 + ")");
  // (a key gone from the list altogether: the logins after its login keep their numbers)
  ({ PcName: P } = await fresh()); T0 = 0;
  const g1 = key("g1", "PC2 \u00b7 u1", beat("PC2", "PC2\\u1", "b-g1")), g2 = key("g2", "PC2 \u00b7 u2", beat("PC2", "PC2\\u2", "b-g2")), g3 = key("g3", "PC2 \u00b7 u3", beat("PC2", "PC2\\u3", "b-g3"));
  setP([g1, g2, g3]); const G0 = [P.login("g2", "u2"), P.login("g3", "u3")]; setP([g2, g3]); const G1 = [P.login("g2", "u2"), P.login("g3", "u3")];
  ok(J(G0) === J(G1) && /^Windows login [A-Z0-9]{3}$/.test(G0[0]), "finding 4: a key gone from the list: the other logins keep their numbers (" + J(G0) + " -> " + J(G1) + ")");
  const st = [...LS.values()].join(" ");
  ok(st.length === 0, "low 11 / design A: the browser remembers nothing about the computers (" + st.slice(0, 120) + ")");
  // finding 5: a different machine with the same Windows name (a clone) is not "this computer"; two options in a filter
  ({ PcName: P } = await fresh()); T0 = 0;
  const c1 = key("c1", "OFFICE \u00b7 ravi", beat("OFFICE", "OFFICE\\ravi", "bc1")), c2 = key("c2", "OFFICE \u00b7 meena", beat("OFFICE", "OFFICE\\meena", "bc2")), c3 = key("c3", "PC9 \u00b7 anil", beat("PC9", "PC9\\anil", "bc3"));
  setP([c1, c2, c3], { local: "c1", me: "OFFICE\\ravi", loc: ["bc1"] }); const C = labP([c1, c2, c3]);
  ok(C.c1 === "this computer" && C.c2 !== "this computer" && /^Computer [A-Z0-9]{3}$/.test(C.c2) && P.rep("c2") !== P.rep("c1"), "finding 5: a same-named key with no proof it is here: its own label and option (" + J(C) + ", rep " + P.rep("c2") + ")");
  setP([c1, c2, c3], { local: "c1", me: "OFFICE\\ravi", loc: ["bc1", "bc2"] }); const C2 = labP([c1, c2, c3]);
  ok(C2.c2 === "this computer" && P.rep("c2") === P.rep("c1"), "finding 5: its bridge answers here: 'this computer', one option (" + J(C2) + ")");
  // finding 7: the refused headline says the owner as its details do (your login on this computer; Computer N, not 'the same')
  ({ PcName: P } = await fresh()); T0 = 0;
  const ks = [key("o1", "SRV \u00b7 ravi", beat("SRV", "SRV\\ravi", "b-ravi")), key("o2", "SRV \u00b7 priya", beat("SRV", "SRV\\priya", "b-priya")), key("o3", "PC7 \u00b7 anil", beat("PC7", "PC7\\anil", "b-anil"))];
  setP(ks, { local: "o1", loc: ["b-ravi", "b-priya"], me: "SRV\\ravi" });
  const M7 = await import((process.env.PCNAME_FILE || "../app/src/lib/pcName.js") + "?fresh=" + FRESH);
  const x7 = { bridge_id: "b-ravi", owner_device_id: "o1", device_id: "o2", tried_user: "SRV\\priya" }, h7 = P.refusedHead(x7), d7 = M7.pcRefused("b-ravi", "o1", "o2");
  const ow = (/it belongs to (.*?)\. Ask/.exec(d7) || [, "?"])[1];
  ok(ow === "your login on this computer" && h7.includes("which belongs to " + ow + ";"), "finding 7: the bell's headline names the owner as the details do:\n         HEAD " + h7 + "\n         DETAILS " + d7);
  setP(ks, { me: "zed" });
  const h8 = P.refusedHead(x7), d8 = M7.pcRefused("b-ravi", "o1", "o2"), ow8 = (/it belongs to (.*?)\. Ask/.exec(d8) || [, "?"])[1];
  ok(!/the same computer/.test(h8 + d8) && h8.includes("which belongs to " + ow8 + ";") && /Computer [A-Z0-9]{3}/.test(h8), "finding 7: the browser elsewhere: 'Computer K7R', never 'the same computer':\n         HEAD " + h8 + "\n         DETAILS " + d8);
}

console.log("\n" + (fails ? "FAILED: " + fails : "PASSED: 0 failures"));
process.exit(fails ? 1 : 0);
