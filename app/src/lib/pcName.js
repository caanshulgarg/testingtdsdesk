// next-fix-no-names (the owner: no computer's name and no other person's Windows login on any page, toast or box but Help
// & support). Loaded with the app's first file (main.jsx imports it before anything draws), so every page has it from its
// first line; src/js/49 keeps only a stand-in for the one-file site. Kept out of legacy.js (its size budget).
//
// Fix round 1 of this run: the design made simple, so that the faults of six rounds cannot come back.
//   (A) LABELS WITHOUT MEMORY. Nothing is remembered per browser and nothing is numbered. A computer key's label is
//       "Computer " + a short code made from the key's own id (3 letters and digits, "Computer K7R"; a key made later
//       whose code clashes with an older key's takes one more character), so every browser, phone and member of staff
//       sees the same label for ever: a rename in Windows, a re-pair, a removed key, a login joining, cannot move it, and
//       two keys (clones of one machine, two logins of one server) never share one. A Windows login is
//       "Windows login " + a 5-character code made from the firm's id and the login alone (its domain kept when it is not its
//       key's own computer: CORP\ravi and SRV\ravi differ), never from the other logins, so a login joining, a key paired by
//       FinCom itself or a prune never moves a login's code and never hands it to another (lcodeOf). Only two words depend on who is looking, each from proof, never
//       from a name: "this computer" for the key this browser is paired with or a key whose bridge answers here (and a
//       key sharing a bridge id with one of them); "your login" only for the signed-in person's own login, when it is known (never by a bridge they are only
//       linked to).
//   (B) NO NAME REPLACEMENT IN FREE TEXT. A sentence of the bridge or the cloud that can carry a computer's name or a
//       Windows login is said in FIXED words chosen by its kind (SAYS, one table, by template and by where the text came
//       from), filling only what the template itself names (a port, a company, a date, a label). Tally's words (its reply,
//       its refusal, a quoted ledger, a posting's words, the cloud's alert sentences) are never looked at. A bridge's own
//       words that match no template but still name a profile folder, a share, a DOMAIN\login or one of the firm's full
//       logins are said as ONE fixed sentence (GENERIC), never edited word by word.
//   ACCEPTED LIMITS (fix round 2 of this run, after check round 1):
//   (1) (none: a login's code is made from the firm and the login alone, so it is never forgotten, moved or handed over)
//   (2) (none: see 1)
//   (3) two logins may by chance read alike (5 characters: about 1 in 210,000 for a pair, about 1 in 500 for a firm of 30
//       logins); the two-places box and the Help map still tell them apart by their computers.
//   (4) a raw error tail in a held reason that holds a company or ledger named exactly like a firm HOST\login is said in the
//       generic words.
//   (5) a data folder's name that holds a computer's name of letters only beside other ordinary words ("data_qxsrv_2026")
//       is shown: it cannot be told from "Tally Data" on a computer named TALLY. One that holds a login's single word
//       beside other words ("Rohit Books") is shown too, and so is one where a computer's name of letters and digits
//       only comes straight after a letter ("MyPC10data" on a computer named PC10), as "Data1" on a computer named A1 must be.
//   (6) a bracketed holder in the migration-54 sentences that holds a bracket pair of its own and names no computer and no
//       login of the firm is kept as written ("(Mumbai (west))").
//   (7) while this person's own login is not known (no bridge of their own found yet, or none here) a file error that names
//       a profile folder, their own included, reads "a file in a Windows login's folder" (the path is not shown; with
//       the login known their own folder is kept as written and any other reads "another Windows login's folder").
//   (8) a login with no key (shown only in the two-places box and Help's other Tallys) is matched to a keyed login of the
//       same short form when there is just one, and loses a domain that is a computer of the firm: its code can change
//       once when a key is paired or the key list arrives (made-up shapes only: a real place's login has a key).
//   (9) the computers' beat sentences are worded when read, for whoever is signed in; signing out drops the lists read
//       (Cloud.signOut), so the next person's page reads and words them again.
import { soonDraw } from "./soonDraw.js";
const lc = (x) => String(x || "").trim().toLowerCase();
const short = (u) => lc(String(u || "").split("\\").pop().split("@")[0]);
const norm = (h) => String(h || "").trim().split(".")[0].toLowerCase();
const NOT_PROFILE = /^(public|default|default user|all users)$/i;

// ---- (A) the codes: letter, digit, letter, digit … (no 0/O, 1/I/L, 5/S, 8/B, Z/2 look-alikes left to confuse)
const LET = "ACDEFHJKMNPRTUVWXY", DIG = "234679";
const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const fnv = (s) => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return mix(h >>> 0); };
function codeOf(seed, n) { let o = ""; for (let i = 0; i < n; i++) { const A = i % 2 ? DIG : LET; o += A[fnv(seed + "\u0001" + i) % A.length]; } return o; }
// a code tried again, longer, from a fresh seed (never the first code with a character added: "P4P" and "P4P4" would look
// like one computer's)
const codeAt = (s, n) => (n === 3 ? codeOf(s, 3) : codeOf(s + "#" + n, n));
// each key (and each login) its code, in the given order (by when it was made): an earlier one keeps 3 characters, a later
// one that would read the same takes a longer one. (A key deleted outright, not removed, lets a later clashing key's code go back to 3
// characters: accepted, a deleted key is shown nowhere any more.)
function codes(seeds) {
  const out = new Map(), used = new Set();
  seeds.forEach((s) => { if (out.has(s)) return; let n = 3, c = codeAt(s, n); while (used.has(c) && n < 12) c = codeAt(s, ++n); used.add(c); out.set(s, c); });
  return out;
}
// each login its code (fix round 2 of this run's check round 1, mediums 1-3: the owner's rule "a joining login never
// moves a code already shown"): 5 characters made from the firm's id and the login ALONE, never from the other logins, the
// keys, their order or FinCom's own key step, so no login, key or prune can move it or hand it over. Two logins read alike
// only by chance (about 1 in 210,000 for a pair; limit 3)
const LCODE = 5;
// (from a fresh seed: never the old 3-character code with characters added, so two logins whose 3 characters clashed are
// as unlikely to read alike as any other two)
const lcodeOf = (s) => codeOf(s + "#login", LCODE);
// Safari before 16.4 has no regex look-behind: one made as this file is read (the build writes each look-behind literal as
// new RegExp for Safari 14) stopped the whole app there (28-Dec-2026). NotAfter(re, before, g) is re with a look-behind
// in front of the match, or of group g where that group starts the match: a match whose text before it ends with
// `before` (a regex ending in $) is refused there and the search goes on from the next character, as the look-behind
// did (exec, test and replace go through exec; split and matchAll copy it as a plain RegExp, without the look-behind)
class NotAfter extends RegExp {
  constructor(re, before, g = 0) { super(re); this.before = before; this.g = g; }
  static get [Symbol.species]() { return RegExp; }
  exec(s) {
    s = String(s); const gl = this.global, re = new RegExp(this.source, this.flags.replace(/[gy]/g, "") + "g");
    re.lastIndex = gl ? this.lastIndex : 0;
    for (let m; (m = RegExp.prototype.exec.call(re, s)); re.lastIndex = m.index + 1)
      if ((this.g && m[this.g] === undefined) || !this.before.test(s.slice(Math.max(0, m.index - 16), m.index))) { if (gl) this.lastIndex = m.index + m[0].length; return m; }
    if (gl) this.lastIndex = 0;
    return null;
  }
}
const WORD = /[\p{L}\p{N}_]$/u, LN = /[\p{L}\p{N}]$/u;
// ---- (B) Tally's own words, never looked at: its reply and refusal to the end, and a quoted ledger, party or company
// ('…', ‘…’, “…”, "…"; an apostrophe inside a word opens no quote). A quote that holds a profile path or a share is the
// bridge's, not Tally's: it is looked at
const RX_TALLY = /(?:Tally['\u2019]s reply: |Tally refused: |Tally said: )[^\n]*/g;
const RX_QUOTE = new NotAfter(/“[^“”\n]{1,200}”|"[^"\n]{1,200}"|(['‘][^'‘\u2019\n]{1,200}['\u2019])(?![\p{L}\p{N}_])/gu, WORD, 1);
const RX_PATHY = /\\Users\\|\\\\/i;
// the bridge's lease sentence (jobs.go 1194/1199/1201, keep.go 943/949, safety.go 692: "another FinCom Bridge (<computer>
// <bridge id>[, until <time>]) is …")
const RX_LEASE = /(another FinCom Bridge )\(([^\n]{1,160}?)\)(?= is | was | gives |[;,.:]|$)|(another FinCom Bridge )\(([^()\n]{1,160})\)/g;
// a bridge's words that match no template but name someone: said as one fixed sentence
const GENERIC = "FinCom Bridge reported a problem that names another computer or Windows login.";
const GENERIC_TAIL = "an error that names another computer or Windows login.";
// ONE TABLE: [kind (its source), where it applies, template, fixed words]. Where: b the bridge's words (Bridge.call's
// errors and answers, the computers' beats, the recorder's words), h the cloud's held reasons, j a posting's words
// (/jobs, /post, /unpost, /import, the cloud's job messages), t the cloud's tell words, g the cloud's gap alert words.
// keep = the template's words are the cloud's or Tally's own around a ledger's, a party's or a voucher's name: put
// aside as written, never looked at. In the fixed words P.who(x) is "your login" only for this person's own login (by
// its full form, or by its short form when the sentence is this browser's own bridge's), else "another login"; P.ofHost(h)
// a computer's label ("Computer K7R", "this computer", else "a computer").
const cutEnd = (u, tail) => { for (let k = tail.length; k > 0; k--) if (u.endsWith(tail.slice(0, k))) return u.slice(0, -k); return u; };
// (a holder's own inner bracket pair only in the "computer · login" shape or with a DOMAIN\login: "(see (1) and (2))" is
// kept as written; fix round 1 of check round 3, low)
// (and only when no word of it is a computer of the firm or one of its logins, "(Priya (Accts))" a bridge's login: fix
// round 2 of this run, lows 1 and 4)
const inner = (P, x, a) => (/\([^()\n]*\(/.test(x.slice(a.length)) && !/ \u00b7 |\\/.test(x) && !P.namesWord(x.slice(a.length)) ? x : a);
const SAYS = [
  ["migration-89:188 (a ledger's name)", "bhjtg", /[^\n]{1,200}?: that name is another ledger['’]s in FinCom; the name stays/g, null, true],
  ["migration-89:185 (a ledger's name)", "bhjtg", /\bno live ledger [^\n]{1,200}? with that Tally GUID/g, null, true],
  ["migration-89 rename (a ledger's name)", "bhjtg", /[^\n]{1,200}? is named [^\n]{1,200}? in Tally now; FinCom did not rename it/g, null, true],
  ["migration-196 deleted in Tally (a ledger's name)", "bhjtg", /\b(?:deleted in Tally: [^\n]{1,300}? removed from FinCom|the copy holds [^\n]{1,300}? already)/g, null, true],
  ["Tally's LINEERROR (a master that does not exist)", "bhjtg", /\b(?:Ledger|Party|Group|Stock Item|Voucher Type|Cost Centre|Godown|Unit) [^\n]{1,200}? does not exist/gi, null, true],
  ["a narration", "bhjtg", /\bNarration: [^\n]*/g, null, true],
  // the bridge's beat sentences that hold only a company (fix round 2 of check round 1, finding 2): put aside as written, a
  // company's name never decides anything (recorder_live.go:3341/3343, inflight.go:232, recorder_owntally.go:340,
  // retry.go:170, renumber.go:304, bankdate.go:906)
  ["the beat's waiting words (a company only)", "bj", /\b\d{1,9} changes? of [^\n]{1,200}? waiting to go to FinCom \(oldest since \d{1,2}:\d{2}\)(?:; \d{1,9} held entr(?:y|ies) being asked of Tally again)?|\bTally is still finishing an earlier request \(sent at [\d:]{4,8}\); nothing else is sent to it until it answers, and a posting waits for it \([^()\n]{1,20}\)|\bTally took longer than 2 s to list its open companies \(limit 2 s\); this computer's changes are waiting until it answers in time \(Update now asks it without the limit\)|\bTally did not answer in time at \d{1,2}:\d{2}; trying again by itself at \d{1,2}:\d{2}/g, null, true],
  ["renumber.go:304, bankdate.go:906 (a company only)", "bj", /\b(?:(?:more than )?\d{1,9} entr(?:y|ies) may have been renumbered in|\d{1,9} bank dates? set in Tally may not have reached FinCom for) [^\n]{1,200}?; FinCom brings the days from [^\n;]{1,40}? from Tally by itself(?: \(FinCom does not ask Tally for this company's entries: finding one took longer than 2 s\))?/g, null, true],
  ["migration-174 (still waiting)", "bj", /(Still waiting after 6 hours \(since [^)\n]{0,40}\) for )[^\n]{1,200}?(, which started it)/g, (P, x, a) => a + "the Tally computer that started it"],
  ["migration-174 (started on)", "bj", /(\bStarted on )[^\n]{1,200}?(, and that FinCom Bridge can no longer post)/g, (P, x, a, z) => a + "the computer that took it" + z],
  ["migration-174 (moved to)", "bj", /(\bMoved to )[^\n]{1,200}?( \(the same Windows user, the same computer\))/g, (P, x, a, z) => a + "another FinCom Bridge" + z],
  ["migration-174 (held)", "bj", /(\bHeld: )[^\n]{1,200}?( was posting this and can no longer post)/g, (P, x, a, z) => a + "the FinCom Bridge" + z],
  ["59-post-preview (a direct post's record)", "j", /(\bsent straight to FinCom Bridge(?: [0-9][\w.-]{0,20})? on )(?!this computer)([^\s,;()]{1,63}?)(?=[.,;]?(?:\s|$))/g, (P, x, a, h) => a + P.ofHost(h)],
  ["fvu_windows.go:97", "b", /(The FVU could not be started for )[^\n:]{1,80}?(: )/g, (P, x, a, z) => a + "the Windows user this bridge works for" + z],
  ["anyport.go:269", "b", /(Port \d+ is the TallyPrime of )[^\n]{1,80}?(, another Windows user on this computer\.)/g, (P, x, a) => a + "another Windows user on this computer."],
  ["anyport.go:269/297/301 (its end)", "b", /(FinCom Bridge uses only your own TallyPrime) \([^()\n]{0,80}\)(?=: open TallyPrime in your own login)/g, (P, x, a) => a],
  ["anyport.go:306", "b", /Windows did not say whose TallyPrime listens on port (\d+), and the FinCom Bridge of ([^\n]{1,80}?) on this computer already uses it; nothing was asked there\./g,
    (P, x, p, u) => "Windows did not say whose TallyPrime listens on port " + p + ", and the FinCom Bridge of " + P.who(u) + " on this computer already uses it; nothing was asked there."],
  ["owntally2511.go:54/62/507", "b", /(Your TallyPrime's port \d+ is used by |\bport \d+ is already taken by |Tally['’]s port \d+ is used by )(?!another |the TallyPrime of |Windows login [A-Z0-9]|your login|this computer|Computer [A-Z0-9])([^\n]{1,80}?)(['’])[sS]( Tally)(?=[:;.]|$)/gi,
    (P, x, a, u, q, t) => a + P.who(u) + q + "s" + t],
  ["tallyPort.js (the page's own port line)", "b", /(\bport \d+ \()(?!another |Windows login [A-Z0-9]|your login)([^()\n]{1,80}?)(['’])s( Tally is on it\))/g, (P, x, a, u, q, t) => a + P.who(u) + q + "s" + t],
  ["ports.go:330", "b", /TallyPrime is not running in your Windows login \([^\n]{0,80}?\)\./g, () => "TallyPrime is not running in your Windows login."],
  // (its list runs to the end of the field: a dot inside a login, "Rohit K. Sharma", never ends it)
  ["ports.go:339", "b", /TallyPrime is running for: ([^\n]*?)\.(?=\s*$|\s+Open TallyPrime)/g,
    (P, x, l) => "TallyPrime is running for: " + l.split("; ").map((i) => { const r = /^(.*?)( \(port [\d, ]*\))?$/.exec(i); return (/^session \d+$/.test(r[1]) ? r[1] : "another Windows login") + (r[2] || ""); }).join("; ") + "."],
  ["ports.go:341", "b", /(the bridge only uses the Tally of the Windows user it works for) \([^\n]{0,80}?\)\./g, (P, x, a) => a + "."],
  ["ports.go:381", "b", /(port \d+ is already taken by the TallyPrime of )[^\n]{1,80}?(\. Only one program can use a port)/g, (P, x, a, z) => a + "another Windows user" + z],
  ["ports.go:383", "b", /(Port \d+ is taken by another program \()([^,()\n]{0,80}), [^\n]{1,80}?(\), so your TallyPrime cannot use it\.)/g, (P, x, a, g, z) => a + g + z],
  ["ports.go:639", "b", /(owner unknown; the FinCom Bridge of )([^\n]{1,80}?)( on this computer uses this Tally)/g, (P, x, a, u, z) => a + P.who(u) + z],
  // (the same sentence cut short at 120 bytes by the beat, cloud.go:1107: its holder runs to the end; fix round 2, low 7)
  // (its holder, the cut end of " on this computer uses this Tally" taken off, is "your login" when it is the person's own
  // whole login: fix round 1 of check round 3, low)
  ["ports.go:639 (cut short)", "b", /owner unknown; the FinCom Bridge of ([^\n]*)$/g, (P, x, u) => "owner unknown; the FinCom Bridge of " + P.who(cutEnd(u, " on this computer uses this Tally")) + " on this computer uses this Tally"],
  ["userfile.go:108", "b", /(: lines of another Windows user) \([^\n]{0,80}?\)( are not read by this bridge)/g, (P, x, a, z) => a + z],
  ["userfile.go:129", "b", /Recorder: [^\n]{1,200}? is named for [^\n]{1,200}? but another Windows user owns it: not read/g,
    () => "Recorder: a file named for another login, but another Windows user owns it: not read"],
  ["server.go:224", "b", /(Refused a request from a program of another Windows user \([^()\n]{0,80}\)): [^\n]*/g, (P, x, a) => a],
  ["mode.go:423", "b", /(; working for )([^\n]{1,80}?)(, Windows session \d+)/g, (P, x, a, u, z) => a + P.who(u) + z],
  ["fvu.go:135", "b", /The FVU is read with the rights of [^\n]{1,80}?, who is not signed in to this computer now\. Sign in to Windows as [^\n]{1,80}?, then try again\./g,
    () => "The FVU is read with the rights of the Windows user this bridge works for, who is not signed in to this computer now. Sign in to Windows as that user, then try again."],
  ["fvu_windows.go:78", "b", /Check with FVU runs only while [^\n]{1,80}? is signed in to this computer \(it runs as that Windows user\)\. Sign in to Windows as [^\n]{1,80}?, then try again\./g,
    () => "Check with FVU runs only while the Windows user this bridge works for is signed in to this computer. Sign in to Windows as that user, then try again."],
  ["jobs.go:1194/1199/1201, keep.go:943/949, safety.go:692 (the lease)", "bj", RX_LEASE, (P, x, a, w, a2, w2) => P.leaseBy(a || a2, w || w2)],
  // (its computer is the words between the LAST " sent by " and " not applied (tried <n>": a company "Goods sent by Ravi" kept)
  ["migration-47 (gap alert)", "bg", /( sent by )((?:(?! sent by )[^\n]){1,80}?)( not applied \(tried \d| for a company FinCom does not hold any more not applied \(tried \d)/g, (P, x, a, h, z) => a + P.ofHost(h) + z],
  // (a holder may hold one pair of brackets of its own, "Priya (Accts)": fix round 2 of check round 2, low 5)
  ["migration-54:406", "bj", /(the computer it was for) \((?:[^()\n]|\([^()\n]{0,60}\)){0,120}\)/g, (P, x, a) => inner(P, x, a)],
  ["migration-54:409", "bj", /(the FinCom Bridge it was for) \((?:[^()\n]|\([^()\n]{0,60}\)){0,160}\)/g, (P, x, a) => inner(P, x, a)],
  ["migration-54:829", "bj", /(moved to its own computer key) \((?:[^()\n]|\([^()\n]{0,60}\)){0,120}\)/g, (P, x, a) => inner(P, x, a)],
  ["migration-54:247, migration-140:57", "bj", /(This computer key cannot use bridge [^\s:]{1,40}: it belongs to )[^\n]{0,160}?(\. Ask the firm['’]s owner\.)/g, (P, x, a, z) => a + "another computer key" + z],
  ["migration-54:379-382", "bj", /(the only computers? that ha(?:s|ve) it open|a computer that may post) \((?:[^()\n]|\([^()\n]{0,60}\)){0,400}\)/g, (P, x, a) => inner(P, x, a)],
  ["migration-110:615", "bj", /(waits for (?:your|the) FinCom Bridge on )([^\n]{1,160}?)(?= \(not heard from since)/g, (P, x, a, h) => a + P.ofHost(h)],
  ["migration-185:73", "bj", /(Queued: posts by itself when [^\n]{1,200}? is opened in Tally on )([^\n]{1,160}?)( with FinCom Bridge)/g, (P, x, a, h, z) => a + (/^the computer it is linked on/.test(h) ? "the computer it is linked on" : P.ofHost(h)) + z],
  ["migration-44/196/225 (a line, from its computer)", "h", /(\bline \d+ \([a-z_]+, from )([^()\n]{1,60})(\))/g, (P, x, a, h, z) => a + P.ofHost(h) + z],
  ["migration-221 (tell words, the whole line)", "bt", /^(Start FinCom Bridge on |Update FinCom Bridge on |Open Tally on |Reading is paused on )([^\s()]{1,63}?)(\.(?: Click Resume in the tray icon\.)?)$|^(Tally on )([^\s()]{1,63}) (runs as administrator\. Open it normally\.)$|^(Load the FinCom add-on in Tally on )([^\s()]{1,63}) (\(F1 › TDLs & Add-ons\)\.)$/g,
    (P, x, a, h, z, a2, h2, z2, a3, h3, z3) => (a || a2 || a3) + P.ofHost(h || h2 || h3, true) + (a ? z : " " + (z2 || z3))],
  // (Go's file errors, "<op> <path>: …", any op word: a path in another Windows login's profile, or on a share)
  // (while this person's own login is not known the folder may be their own: "a Windows login's folder", true either way)
  ["Go file errors", "b", /\b([A-Za-z]{2,24}) ((?:[A-Za-z]:)?\\Users\\([^\\\n:"]{1,64})\\[^:\n"]*|\\\\[^\\\s]+\\[^:\n"]*)(?=: )/g,
    (P, x, v, p, u) => (u && (NOT_PROFILE.test(u) || P.ownFolder(u)) ? x : v + " " + (u ? "a file in " + (P.get().meS ? "another" : "a") + " Windows login\u2019s folder" : "a file on a shared folder"))],
];
const WHERE = (path) => (path === "held" ? "h" : path === "tell" ? "t" : path === "gap" ? "g" : path && JOBS.test(path) ? "j" : "b");
const JOBS = /^\/(jobs|post|unpost|import)\b/;
// (the words a sentence of the table, or a name, needs; any other text has nothing to look at)
const FAST = /[\\/@]|tally|windows|fincom|fvu|started for|signed in|working for|sent by|computer|another program|\bline \d|queued|belongs to|paused on|started on|moved to|held: |still waiting|narration|does not exist|ledger/i;
// a held reason's raw error (migration-196:1463, migration-196:604): the bridge's or the database's own words
const RX_ERRTAIL = /(Could not be brought in \(error\): |a try to apply it by itself met an error: )([^\n]*)/g;
const USERS = ["user", "windowsUser", "heldUser", "owner", "who"];
// (the beat's recorderWaitWords are not among them: the bridge's fixed words with a company only, finding 2)
const SENT = /^(say|fix|text|words|error|message|why|tallyWhy|tallyConnectSay|detail|hint|note)$/;
// what names someone in a bridge's own words (never a bare word: "Tally", "OFFICE", "Rent" stay ordinary words)
const RX_PROFILE = /(?:^|[\s"'(=[]|[A-Za-z]:)\\Users\\([^\\\n:"]{1,64})(?=\\|$|[\s"':)])|^\/Users\/([^/\n]{1,64})\//giu;
const RX_UNC = new NotAfter(/\\\\[^\\\s]+\\/u, /[\p{L}\p{N}_\\]$/u);
// (a raw error before the computer keys are read: any DOMAIN\login shape, since none is known yet)
const RX_DOMUSER = new NotAfter(/[\p{L}\p{N}][\p{L}\p{N}_.-]{0,62}\\[\p{L}\p{N}_$][\p{L}\p{N}_.$-]{0,63}(?![\p{L}\p{N}_.$-]*\\)/u, /[\p{L}\p{N}_\\:.$/-]$/u);
const RX_STATE = /\\FinCom\\state\\([^\\\s:"]{1,64})/giu;
// the firm's full logins (HOST\login, DOMAIN\login, login@domain, and each key's computer with its logins), longest
// first, each a whole token: never the start of a longer word ("OFFICE\ravi" in "OFFICE\Ravindra Kumar")
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fullRx = (full) => new NotAfter(new RegExp("(?:" + full.map(esc).join("|") + ")(?![\\p{L}\\p{N}_$@\\\\-])(?![.][\\p{L}\\p{N}_-])", "giu"), /[\p{L}\p{N}_.@\\-]$/u);
const RX_LABEL = /\b(?:this computer|your Tally computer|Computer [A-Z0-9]{3,12})\b/gi;
// labels a sentence-maker put in a sentence, by the sentence: the only ones made links (pcParts)
const LINKS = new Map();
const linked = (text, parts) => { if (parts && parts.length) { if (LINKS.size > 4000) LINKS.clear(); LINKS.set(text, parts); } return text; };

const PcName = {
  memo: { k: null },
  all() { const m = new Map(); [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs].forEach((l) => (l || []).forEach((d) => { if (d && d.id && (!m.has(d.id) || (!m.get(d.id).created_at && d.created_at))) m.set(d.id, d); })); return [...m.values()]; },
  // the computer's name a key was paired with (its name "HOST · login"), and the one its beats say now (Help's map only)
  paired(d) { const n = String(d.name || "").split(" \u00b7 ")[0].trim(); return n && !/\s/.test(n) ? norm(n) : ""; },
  now(d) { const i = d.info || {}, b = Object.values(i.bridges || {}).find((x) => x && x.computer); return norm(i.computer || (i.beat || {}).computer || (b && b.computer)); },
  host(d) { return this.paired(d) || this.now(d); },
  // the logins of a key: its paired login, then its bridges' by their ids, then its hello's
  users(d) { const i = d.info || {}, bs = i.bridges || {};
    return String(d.name || "").split(" \u00b7 ").slice(1).concat(Object.keys(bs).sort().map((k) => bs[k] && (bs[k].user || bs[k].windowsUser)), [i.user, (i.beat || {}).windowsUser]).map((u) => String(u || "").trim()).filter(Boolean); },
  bids(d) { return Object.keys((d.info || {}).bridges || {}).concat(d.main_bridge ? [d.main_bridge] : []); },
  firm() { try { const S0 = globalThis.S, C = globalThis.Cloud, f = (S0 && S0.firm && S0.firm.id) || (C && C.st && C.st.firm); return String(f && typeof f === "object" ? f.id || "" : f || ""); } catch (e) { return ""; } },
  get() {
    if (this.namesFirm !== this.firm()) this.loadNames();
    const m = this.memo, B = (typeof Bridge === "object" && Bridge.st) || {}, t = Date.now(), q = m.k, O = globalThis.FCOwn, L = O && O.LOCALB ? O.LOCALB.list : null;
    if (q && t - m.at < 2000 && q[0] === (TCloud.pane && TCloud.pane.devices) && q[1] === TLight.st.all && q[2] === TLight.st.devs && q[3] === B.user && q[4] === L) return m;
    const k = [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs, B.user, L];
    const P = globalThis.FCPcs;
    let here = "", own = "", me = "";
    try { here = P ? P.hereDev() : ((TCloud.localRow() || {}).device || {}).id || ""; } catch (e) { here = ""; }
    // (fix round 2 of check round 2, findings 2, 6, 10: a bridge the person is only LINKED to is someone else's: its login is
    // never this person's own, and its key never makes "your login")
    let mine = "";
    try { const o = O ? O.bridge() : null, lk = !!o && o.how === "linked"; own = (P ? P.ownDev() : o && o.dev && o.dev.id) || ""; me = (!lk && o && o.user) || B.user || ""; mine = (!lk && o && o.dev && o.dev.id) || ""; } catch (e) { me = B.user || ""; }
    const loc = new Set([].concat(L || []).map((x) => x && String(x.bridgeId || "")).filter(Boolean)), firm = this.firm();
    // (a beat merged into the same list, TLight.beatIn, gives a key a new info: looked at again; fix round 1 after check
    // round 2 of this run, high 6 / medium 4)
    const infs = []; k.slice(0, 3).forEach((l) => (l || []).forEach((d) => infs.push(d && d.info)));
    const sameInf = !!m.infs && m.infs.length === infs.length && infs.every((x, i) => x === m.infs[i]);
    const sig = here + "|" + own + "|" + mine + "|" + me + "|" + [...loc].join(",") + "|" + firm + "|" + (B.computer || "");
    m.at = t;
    if (q && m.sig === sig && sameInf && k.every((x, i) => x === q[i])) return m;
    const all = this.all().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)));
    const said = sig + "\u0001" + all.map((d) => [d.id, d.name, d.created_at, d.revoked ? 1 : 0, this.now(d), this.bids(d).join(","), this.users(d).join(","), Object.values((d.info || {}).bridges || {}).map((b) => (b && norm(b.computer)) || "").join(",")].join("\u0002")).join("\u0001");
    if (m.said === said && m.pc) { m.k = k; m.sig = sig; m.infs = infs; return m; }
    const byId = new Map(all.map((d) => [d.id, d]));
    // "this computer": proof only (the key this browser is paired with, a key whose bridge answers here, a key sharing a
    // bridge id with one of them); never by a name
    const H = new Set(); all.forEach((d) => { if (d.id === here || this.bids(d).some((b) => loc.has(b))) H.add(d.id); });
    const hb = new Set(); H.forEach((id) => this.bids(byId.get(id)).forEach((b) => hb.add(b)));
    all.forEach((d) => { if (!H.has(d.id) && this.bids(d).some((b) => hb.has(b))) H.add(d.id); });
    // every computer of the firm's names (a login's domain that is one of them is a local account: no domain kept)
    const hosts = new Set(); all.forEach((d) => [this.paired(d), this.now(d)].forEach((h) => h && hosts.add(h)));
    // ... and its keys' bridges' computers too (allHosts), made again with everything else, never kept from a first call
    const ah = new Set(hosts); all.forEach((d) => Object.values((d.info || {}).bridges || {}).forEach((b) => b && norm(b.computer) && ah.add(norm(b.computer))));
    // each key its code (by when it was made: an older key keeps its 3 characters)
    const kc = codes(all.map((d) => "pc|" + d.id)), code = new Map(all.map((d) => [d.id, kc.get("pc|" + d.id)]));
    // each login its code: from the firm and the login alone (lcodeOf); byShort: the logins of each short form
    const ident = (d, u) => this.ident(d, u, hosts), byShort = new Map();
    all.forEach((d) => this.users(d).forEach((u) => { const i = ident(d, u); if (!i) return; const k = short(i); if (!byShort.has(k)) byShort.set(k, new Set()); byShort.get(k).add(i); }));
    const pc = new Map(), ownKeys = new Set([mine, here].filter(Boolean));
    all.forEach((d) => { const ls = []; this.users(d).forEach((u) => { const i = ident(d, u); if (i && !ls.includes(i)) ls.push(i); });
      pc.set(d.id, { n: code.get(d.id), code: code.get(d.id), keys: H.has(d.id) ? [...H] : [d.id], logins: ls, hosts: [this.paired(d), this.now(d)].filter(Boolean) }); });
    const meS = short(me), meDom = me.includes("\\") ? norm(me.split("\\")[0]) : me.includes("@") ? norm(me.split("@")[1]) : "";
    // this computer's own names (a profile folder "<login>.<COMPUTER>" is this person's own)
    const hereHosts = new Set([norm(B.computer)].filter(Boolean)); H.forEach((id) => (pc.get(id).hosts || []).forEach((h) => hereHosts.add(h)));
    const go = own && byId.has(own) ? own : "", goHere = !!go && H.has(go);
    const word = (id) => (!pc.has(id) ? "a computer" : H.has(id) ? "this computer" : id === go && !goHere ? "your Tally computer" : "Computer " + pc.get(id).code);
    const unit = (id) => (H.has(id) ? "h" : id), rep = new Map();
    all.forEach((d) => { const u = unit(d.id); if (!rep.has(u)) rep.set(u, d.id); });
    // the firm's full logins, and this person's own (it names the computer): a bridge's words that hold one name someone
    const fs = new Set(); all.forEach((d) => { const h = this.host(d); this.users(d).forEach((u) => { if (/[\\@]/.test(u)) fs.add(lc(u)); if (h && short(u)) fs.add(h + "\\" + short(u)); }); });
    if (/[\\@]/.test(me)) fs.add(lc(me));
    const full = [...fs].sort((a, b) => b.length - a.length), rxFull = full.length ? fullRx(full) : null;
    return Object.assign(m, { k, sig, infs, said, ah, word, pc, H, meS, meDom, me, ownKeys, hosts, hereHosts, firm, byShort, unit, rep, rxFull, byId, cache: new Map(), oh: new Map(), lab: new Map(), lcc: new Map() });
  },
  // a login as FinCom tells it apart: its short form, with its domain when that is not a computer of the firm
  ident(d, user, hosts) {
    const s = short(user); if (!s) return "";
    let full = String(user || "").trim();
    if (!/[\\@]/.test(full) && d) { const f = this.users(d).find((u) => /[\\@]/.test(u) && short(u) === s); if (f) full = f; }
    const dom = full.includes("\\") ? norm(full.split("\\")[0]) : full.includes("@") ? norm(full.split("@")[1]) : "";
    // (a key's login: its domain dropped only when it is that key's own computer, never because another computer of the firm
    // is named like it, fix round 2 of check round 2, low 12; a login with no key: when it is any computer of the firm)
    // (and a domain that is the computer of one of the key's own bridges: a copied bridge of SRV reporting SRV\zeeshan on
    // PC1's key, the same zeeshan as on his own key of SRV; fix round 1 of check round 3, leaks low)
    const local = d ? this.paired(d) === dom || this.now(d) === dom || Object.values((d.info || {}).bridges || {}).some((b) => b && norm(b.computer) === dom) : (hosts || this.get().hosts).has(dom);
    return (dom && dom !== "." && !local ? dom + "\\" : "") + s;
  },
  // a login FinCom names (by a key, or by a place's or Tally's words with no key): with no key and no domain, the one keyed
  // login of that short form when there is just one (a place's "ravi" is CORP\ravi's row)
  lident(user, id) { const m = this.get(), d = id ? m.byId.get(id) : null, i = this.ident(d, user); if (!i || d) return i;
    const k = m.byShort.get(short(i)); if (!k) return i;
    // (a full login with no key: the keyed login of that very domain when there is one, CORP\ravi's row even when a computer
    // of the firm is named CORP)
    if (/[\\@]/.test(String(user))) { const f = String(user).trim(), dm = f.includes("\\") ? norm(f.split("\\")[0]) : norm(f.split("@")[1]), w = dm + "\\" + short(f); return k.has(w) ? w : i; }
    return k.size === 1 ? [...k][0] : i; },
  label(id) { const m = this.get(), l = m.lab || (m.lab = new Map()); let w = l.get(id); if (w === undefined) { w = m.word(id); l.set(id, w); } return w; },
  // the key a label stands for: the filters' one option a label ("this computer" is one option for all its keys)
  rep(id) { const m = this.get(); return m.rep.get(m.unit(id)) || id; },
  // a computer named only by its name (a line's, an old record's, a sentence's): the label of the one key it can be;
  // "this computer" when every such key is proven here; "a computer" when none, or several (a shared server, clones)
  ofHostId(h) { const m = this.get(), k = norm(String(h || "").trim().split(/\s/)[0]); if (!k) return ""; const oh = m.oh || (m.oh = new Map()), c = oh.get(k); if (c !== undefined) return c;
    const ids = [...m.pc].filter(([, g]) => g.hosts.includes(k)).map(([i]) => i), id = ids.length === 1 || (ids.length && ids.every((i) => m.H.has(i))) ? ids[0] : ""; oh.set(k, id); return id; },
  ofHost(h, mark) { const id = this.ofHostId(h), w = id ? this.get().word(id) : "a computer"; if (mark && id && this._marks) this._marks.push({ id, w }); return w; },
  // a login: "your login" only for this person's own key's own login; else "Windows login <code>" (never a number)
  // (a key proven on this computer that holds this person's own login, an old key of theirs: "your login" too, finding 7)
  // (fix round 2 of check round 2, findings 2, 6, 10: only when this person's own login is known and is this one, on their
  // own key or a key proven here; a key they are only linked to is not theirs, and an unknown own login is never guessed)
  login(id, user) { const m = this.get(), u = short(user); if (!u) return "";
    if (m.meS && u === m.meS && (m.ownKeys.has(id) || m.H.has(id))) { const d = m.byId.get(id); if (this.ident(d, user, m.hosts) === this.ident(d, m.me, m.hosts)) return "your login"; }
    return this.loginCode(user, id); },
  // the same, never "your login" (a computer's logins told apart; a place's login with no key). A login no key holds gets
  // its code from the firm and the login alone, longer only where a keyed login has it: never from the other logins shown
  // beside it, so one login reads the same in every box (fix round 2 of check round 2, findings 4, 8, 11; two logins with
  // no key may very rarely read alike: accepted)
  // bridgeup (migration 303): the name an owner gave the login's code ("Monu") stands for "Windows login <code>"
  loginCode(user, id) { const k = this.lcode(user, id); return !k ? "" : this.loginNames.get(k) || "Windows login " + k; },
  lcode(user, id) { const m = this.get(), i = this.lident(user, id); if (!i) return ""; const s = "lg|" + m.firm + "|" + i, c = m.lcc || (m.lcc = new Map());
    let k = c.get(s); if (k === undefined) { k = lcodeOf(s); c.set(s, k); } return k; },
  // the firm's login names (migration 303's tally_login_names), read once a firm per tab and after an owner sets one
  // (none before 303, or signed out: the codes as before)
  loginNames: new Map(), namesFirm: "",
  loadNames(force) {
    const f = this.firm(), T = globalThis.TCloud;
    if (!f || (!force && (this.namesFirm === f || Date.now() < (this.namesRetry || 0))) || !T || !T.rpc || !(T.on && T.on())) return Promise.resolve(this.loginNames);
    this.namesFirm = f;
    let ask; try { ask = Promise.resolve(T.rpc("tally_login_names", {})); } catch (e) { ask = Promise.reject(e); }
    return ask.then((rows) => {
      if (this.firm() !== f) return this.loginNames;
      this.loginNames = new Map([].concat(rows || []).filter((r) => r && r.code && r.name).map((r) => [String(r.code), String(r.name)]));
      soonDraw();
      return this.loginNames;
    }, () => {
      // a failed read is asked again (a minute later: never a storm from each drawing), not marked loaded for the firm
      if (this.namesFirm === f) { this.namesFirm = ""; this.namesRetry = Date.now() + 60000; }
      return this.loginNames;
    });
  },
  // a holder a bridge's sentence bounds: "your login" for this person's own (its full form; its short form only in this
  // browser's own bridge's words), else "another login"
  who(x) { const m = this.get(), v = lc(x); if (!v || !m.meS) return "another login"; if (/[\\@]/.test(v)) return v === lc(m.me) ? "your login" : "another login"; return this._local && v === m.meS ? "your login" : "another login"; },
  // a profile folder of this person's own: their login, or their login and ".<their domain>", ".<this computer>" or a
  // Windows number (".000"): never any "<login>.<word>"
  ownFolder(f) { const m = this.get(), me = m.meS, x = lc(f); if (!me) return false; if (x === me) return true; if (!x.startsWith(me + ".")) return false;
    const r = x.slice(me.length + 1).split("."); return r.every((p, i) => /^\d{3}$/.test(p) || (i === 0 && (p === m.meDom || m.hereHosts.has(p)))); },
  // whether a bridge's own words (Tally's put aside) still name someone
  names(o, extra) {
    const m = this.get(); let hit = false;
    o.replace(RX_PROFILE, (x, u, u2) => { const v = u || u2; if (v && !NOT_PROFILE.test(v.trim()) && !this.ownFolder(v.trim())) hit = true; return x; });
    if (hit) return true;
    if (RX_UNC.test(o)) return true;
    o.replace(RX_STATE, (x, u) => { if (!this.ownFolder(u)) hit = true; return x; });
    // (a full login that goes on as a name, a capital word or "&" after it, is the start of a ledger's or a party's name,
    // "OFFICE\Ravi Traders", "PC10\Rohit Sharma & Sons": not a login)
    const full = (rx) => { let f = false; rx.lastIndex = 0; o.replace(rx, (x, at, all) => { if (!(all[at + x.length] === " " && /[\p{Lu}&]/u.test(all[at + x.length + 1] || ""))) f = true; return x; }); return f; };
    if (extra && extra.length && full(fullRx(extra.map(lc)))) return true;
    return hit || (!!m.rxFull && full(m.rxFull));
  },
  // where: "held" the cloud's held reasons; "/jobs" etc. a posting's words; "tell" the cloud's tell words; "gap" its gap
  // words; anything else a bridge's words. local: this browser's own bridge's words (Bridge.call)
  scrub(t, path, local, extra) {
    if (t == null) return "";
    t = String(t);
    if (!t) return t;
    const w = WHERE(path), ex = (extra || []).filter((u) => typeof u === "string" && /[\\@]/.test(u) && u.length < 120), ck = w + (local ? "L" : "") + ex.join("\u0003") + "\u0001" + t;
    const m = this.get(), c = m.cache.get(ck); if (c !== undefined) return c;
    if (!FAST.test(t)) { m.cache.set(ck, t); return t; }
    const was = this._local, marks = this._marks; this._local = !!local; this._marks = [];
    let o;
    try { o = this.say(t, w, m, ex); if (this._marks.length) linked(o, this._marks); } finally { this._local = was; this._marks = marks; }
    if (m.cache.size > 5000) m.cache.clear(); m.cache.set(ck, o);
    return o;
  },
  say(t, w, m, ex) {
    const hold = [], put = (x) => { hold.push(x); return "\uE000" + (hold.length - 1) + "\uE001"; };
    const back = (x) => { for (let i = 0; i < 4 && /\uE000\d+\uE001/.test(x); i++) x = x.replace(/\uE000(\d+)\uE001/g, (y, i) => hold[+i]); return x; };
    // "Tally of <login>" as the whole field (a port's own words, owntally253.go:50): a full login or one of the firm's
    const tof = w === "b" ? /^Tally of (?!Windows session|another |your)(.{1,64})$/.exec(t) : null;
    if (tof && (/[\\@]/.test(tof[1]) || [...m.pc.values()].some((g) => g.logins.some((i) => short(i) === lc(tof[1]))))) return "Tally of " + (this.who(tof[1]) === "your login" ? "yours" : "another login");
    let o = t.replace(RX_TALLY, put).replace(RX_QUOTE, (x) => (w === "b" && RX_PATHY.test(x) ? x : put(x)));
    for (const [, where, rx, fn, keep] of SAYS) { if (!where.includes(w) && !(w === "t" && where.includes("b"))) continue; rx.lastIndex = 0; o = o.replace(rx, (...a) => { if (keep) return put(a[0]); const r = fn(this, ...a.slice(0, -2)); return r === a[0] ? r : put(r); }); }
    // a held reason's raw error (wherever it is shown): the bridge's or the database's own words, as a bridge's
    RX_ERRTAIL.lastIndex = 0;
    if (w === "h" || (w === "b" && RX_ERRTAIL.test(o))) { RX_ERRTAIL.lastIndex = 0; return back(o.replace(RX_ERRTAIL, (x, a, b) => a + this.sayTail(back(b), m, ex))); }
    // a bridge's or the cloud's tell words that still name someone: one fixed sentence
    else if ((w === "b" || w === "t") && this.names(o, ex)) return GENERIC;
    return back(o);
  },
  // (the tail said in fixed words keeps the closing brackets of the sentence around it: fix round 2 of check round 2, low 1)
  sayTail(b, m, ex) { const o = this.say(b, "b", m, ex); if (!(o === GENERIC || (!m.pc.size && RX_DOMUSER.test(o)))) return o;
    const c = (b.match(/\)/g) || []).length - (b.match(/\(/g) || []).length, z = (/\)+\s*$/.exec(b) || [""])[0].replace(/\s/g, "");
    return GENERIC_TAIL + ")".repeat(Math.max(0, Math.min(c, z.length))); },
  leaseBy(a, w) { const h = w.split(/[\s,]/)[0], l = /^another$/i.test(h) ? "a computer" : this.ofHost(h); return l === "a computer" ? a.trimEnd() : a + "(on " + l + ")"; },
  // the sentences in a bridge's answer or a computer's beat, scrubbed in place where they enter the page (never its names,
  // companies, paths kept for support, or codes). A port's entry (owntally253.go): "Tally of <its login>", any login
  deep(x, d, path, local, up) {
    if (!x || typeof x !== "object" || (d || 0) > 6) return x;
    const pt = typeof x.error === "string" && "port" in x ? /^Tally of (?!Windows session|another Windows user$)(.{1,64})$/.exec(x.error) : null;
    if (pt) { const was = this._local; this._local = !!local; x.error = "Tally of " + (this.who(pt[1]) === "your login" ? "yours" : "another login"); this._local = was; }
    // (the message's own structured user fields: a sentence of it that holds one names someone)
    const ex = USERS.map((k) => x[k]).filter((v) => typeof v === "string" && v.trim()).concat(up || []);
    for (const k of Object.keys(x)) { const v = x[k]; if (typeof v === "string") { if (SENT.test(k) && !(pt && k === "error")) x[k] = this.scrub(v, path, local, ex); } else if (v && typeof v === "object") this.deep(v, (d || 0) + 1, path, local, ex); }
    return x;
  },
  // every computer's name of the firm, its keys' bridges' computers too
  allHosts() { return this.get().ah; },
  // a folder's name (lower case) that holds a computer's name: a name with a digit or a hyphen where no letter or digit
  // comes before it and no digit after it ("QX-PC1data"; never "Data1" on A1, "PC100" on PC10: corruption r2 low 2); a name
  // of letters only as a whole word, when what is left is nothing or only words of the logins ls
  hostIn(lw, ls) {
    const lt = new Set(); ls.forEach((u) => u.split(/[^\p{L}\p{N}]+/u).forEach((w) => w && lt.add(w)));
    return [...this.allHosts()].some((h) => { if (h.length < 2) return false;
      // (a name with a hyphen, "LAP-7", "QX-PC1", counts whatever comes before it, "OldLAP-7"; one of letters and digits only,
      // "A1", "PC10", only where no letter or digit comes before it: "Data1" kept; fix round 2 of this run, leaks low 2)
      if (/[\d_-]/.test(h)) { const r = new RegExp(esc(h) + "(?!\\p{N})", "u"); return (h.includes("-") ? r : new NotAfter(r, LN)).test(lw); }
      const rx = new NotAfter(new RegExp(esc(h) + "(?![\\p{L}\\p{N}])", "gu"), LN); if (!rx.test(lw)) return false;
      return lw.replace(rx, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((w) => lt.has(w)); });
  },
  // whether a holder's words name one of the firm's computers or logins (each a whole word)
  namesWord(x) { const m = this.get(), v = lc(x), ws = new Set(this.allHosts()); m.pc.forEach((g) => g.logins.forEach((i) => { ws.add(short(i)); ws.add(lc(i)); }));
    return [...ws].some((w) => w.length > 1 && new NotAfter(new RegExp(esc(w) + "(?![\\p{L}\\p{N}_-])", "u"), /[\p{L}\p{N}_.-]$/u).test(v)); },
  // a data folder (a company open in two places), never its path: "a data folder on Computer K7R (Windows login M3T),
  // folder Data"; two that would read the same get the folder's own short code ("folder #F4K")
  folder(x, list) {
    const one = (p) => { const f = String(p.data_folder || "").replace(/[\\/]+$/, ""), last = f.split(/[\\/]/).pop() || "", pcw = p.computer ? this.ofHost(p.computer) : "a computer", lg = p.windows_user ? this.loginCode(p.windows_user, "") : "";
      // (never a login or a computer: a profile folder itself, "C:\Users\<anyone>"; a share's computer or its share,
      // "\\QXNAS"; a login with ".<word>" after it, the "<login>.<COMPUTER>" profile form: fix round 2 of check round 2, low 6)
      const lw = lc(last), kn = (x) => !!x && (lw === x || lw.startsWith(x + ".")), ls = [short(p.windows_user)].concat(...[...this.get().pc.values()].map((g) => g.logins.map(short))).filter(Boolean);
      // (a computer of the firm's name as a whole word inside it, "QXSRV-rohit": fix round 1 of check round 3, leaks low)
      // (fix round 2 of this run, medium 1: only when what is left once the computer's name is taken out is nothing or a login,
      // "QXSRV-rohit"; "Tally Data" on a computer named TALLY is an ordinary folder. A computer's name with a digit or a
      // hyphen, "QX-PC1", is never an ordinary word: anywhere in it, "QX-PC1data". The computers of a key's bridges count, and
      // a folder that is one word of a login with a space, "Rohit" for "Rohit Sharma": low 5)
      const hw = this.hostIn(lw, ls);
      const bad = !last || /:$/.test(last) || ls.some(kn) || ls.some((u) => /\s/.test(u) && u.split(/\s+/).includes(lw)) || hw || this.get().hosts.has(norm(last)) || NOT_PROFILE.test(last) || /(?:^|[\\/])Users[\\/][^\\/]+$/i.test(f) || /^[\\/]{2}[^\\/]+(?:[\\/][^\\/]+)?$/.test(f);
      return "a data folder on " + pcw + (lg ? " (" + lg + ")" : "") + (bad ? "" : ", folder " + last); };
    const mine = one(x), same = (list || []).filter((p) => p !== x && one(p) === mine).length;
    return same ? mine + " #" + codeOf("dir|" + lc(x.data_folder), 3) : mine;
  },
  // the bridge's log for a member of staff, line by line as a bridge's words: the table's sentences in fixed words, a line
  // that still names someone said so
  logLine(l) { const s = String(l == null ? "" : l), o = s ? this.scrub(s) : s; return o === GENERIC ? "(a line that names another computer or Windows login; the firm\u2019s owner sees it)" : o; },
  SAYS, GENERIC,
  // the refused-bridge alert's headline (63-alerts), from the same owner its details (pcRefused) name
  refusedHead(x) {
    const P = PcName, r = refusedOwner(x.bridge_id, x.owner_device_id, x.device_id), m = P.get(), tw = x.tried_user ? P.who(x.tried_user) : "another login";
    // (the key that tried, by its own label: "this computer" with proof, else "Computer K7R"; one it does not know: another computer)
    const tl = r.one ? r.at : m.pc.has(x.device_id) ? P.label(x.device_id) : "";
    const t = "A FinCom Bridge " + (tl ? "of " + tw + " on " + tl : "on another computer") + " tried to use bridge " + x.bridge_id
      + ", which belongs to " + refusedWho(x.bridge_id, r) + "; FinCom refused it.";
    return linked(t, r.d && r.at && r.at !== "a computer" ? [{ id: r.d.id, w: r.at }] : []);
  },
};
// a bridge id refused: the owning key (owner_device_id; else the key whose bridges hold the id), and whether the key that
// tried it (else this computer's) is the same key, or both are proven here
function refusedOwner(bridge, owner, tried) {
  const P = PcName, m = P.get(), d = owner ? P.all().find((x) => x.id === owner) || { id: owner } : P.all().find((x) => x && x.info && x.info.bridges && x.info.bridges[bridge]);
  const t = tried || [...(m.H || [])][0], one = !!d && !!t && m.pc.has(d.id) && (d.id === t || (m.H.has(d.id) && m.H.has(t)));
  return { d, t, one, at: d && m.pc.has(d.id) ? P.label(d.id) : "" };
}
function refusedWho(bridge, r) {
  const P = PcName, { d, at } = r;
  const u = d && d.info ? ((d.info.bridges || {})[bridge] || {}).user || P.users(d)[0] : "", l = u ? P.login(d.id, u) : "";
  return !d || !at || at === "a computer" ? "another computer" : (l || "a Windows login") + " on " + at;
}
// a bridge id refused (migration 54/140: "This computer key cannot use bridge <id>: it belongs to <computer · login>. Ask
// the firm's owner."): made again from the owning key, with its login
function pcRefused(bridge, owner, tried) {
  const r = refusedOwner(bridge, owner, tried);
  return linked("This computer key cannot use bridge " + bridge + ": it belongs to " + refusedWho(bridge, r) + ". Ask the firm\u2019s owner.", r.d && r.at && r.at !== "a computer" ? [{ id: r.d.id, w: r.at }] : []);
}
// a key in a page's attribute (a group of held lines), never its raw words: a short hash
const HC = new Map();
const pcHash = (s) => { s = String(s || ""); let v = HC.get(s); if (v === undefined) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) | 0; v = (h >>> 0).toString(36); if (HC.size > 20000) HC.clear(); HC.set(s, v); } return v; };
// a label inside a sentence is a link only where the sentence-maker put it there (pcTell, the table's tell line, the
// refused bridge): never a company's or anyone's words that only look like a label ("Computer K7R Traders")
function pcParts(text) {
  const t = String(text == null ? "" : text), ps = LINKS.get(t);
  if (!ps || !ps.length) return [t];
  const out = []; let i = 0;
  ps.forEach((p) => { const at = t.indexOf(p.w, i); if (at < 0) return; if (at > i) out.push(t.slice(i, at)); out.push({ id: p.id, w: p.w }); i = at + p.w.length; });
  if (i < t.length) out.push(t.slice(i));
  return out;
}
const pcInto = (el, text) => { el.textContent = ""; pcParts(text).forEach((p) => { if (typeof p === "string") el.appendChild(document.createTextNode(p)); else { const b = document.createElement("button"); b.type = "button"; b.className = "linkbtn pc-label"; b.setAttribute("data-pc-label", p.id); b.textContent = p.w; el.appendChild(b); } }); return el; };
const FCPcText = { parts: pcParts, into: pcInto, linked };
Object.assign(globalThis, { PcName, pcRefused, pcHash, FCPcText });
export { PcName, pcRefused, pcHash, pcParts, linked, RX_LABEL, NotAfter };
