// next-fix-no-names (the owner: no computer's name and no other person's Windows login on any page, toast or box but Help
// & support). Loaded with the app's first file (main.jsx imports it before anything draws), so every page has it from its
// first line; src/js/49 keeps only a stand-in for the one-file site. Kept out of legacy.js (its size budget).
//   the labels  one physical computer, one label, one number: the firm's computer keys (removed ones too) by when each
//               was made; keys heard from are joined by every name their computer was paired with (the key's name) or now
//               says (its beat: a rename in Windows) and by a bridge id they share (a re-paired computer); a key not heard
//               from yet only joins a computer by its paired name or a bridge id, else takes no number ("a new computer"),
//               so no number moves. "this computer": the whole computer of the key this browser is paired with or of a key
//               whose bridges answer here (FCOwn's look at 127.0.0.1), never "this computer" and "Computer N" for one
//               machine; "your Tally computer": this person's own bridge's computer when none of its keys is proven here.
//               Logins: "Windows login M", numbered once per computer by when each was first seen (SEEN), never by which
//               bridge spoke last; this person's own: "your login".
//   the scrub   ONLY text whose source is the bridge or the cloud's device and bridge sentences, where it enters the page
//               (Bridge.call's answers and errors, the computers' beats as read, the recorder's held lines, the bell's
//               tally alerts, the tell rows): never a toast or a message in general, never Tally's own words (its reply,
//               its refusal, a quoted ledger or party, a posting's words: /jobs, /post, /unpost keep all but the lease's
//               holder), a narration or anything a person typed. Nothing is rewritten by its shape: (1) the bridge's and
//               the cloud's sentences that can carry a name are said in fixed words (SAYS, one table by template), so a
//               name the firm has no key for cannot pass; (2) elsewhere only the firm's own names (and the message's own
//               structured user fields) are replaced, each EXACTLY as a whole token, longest first: a full login
//               (HOST\user, DOMAIN\user, user@domain), a login of the firm's in a profile or FinCom state folder
//               (\Users\<login>, \state\<login>; never this person's own), a share of a computer of the firm's
//               (\\HOST\...). The punctuation is kept.
const lc = (x) => String(x || "").trim().toLowerCase();
const short = (u) => lc(String(u || "").split("\\").pop().split("@")[0]);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (h) => String(h || "").trim().split(".")[0].toLowerCase();
const NOT_PROFILE = /^(public|default|default user|all users)$/i;
// Tally's own words, never changed: its reply and refusal (bridge-go post.go replyLine, "Tally refused: …") to the end, and
// a quoted ledger, party or company ('…', ‘…\u2019, “…”, "…"; an apostrophe inside a word opens no quote)
const RX_TALLY = /(?:Tally['\u2019]s reply: |Tally refused: |Tally said: )[^\n]*/g;
const RX_QUOTE = /“[^“”\n]{1,200}”|"[^"\n]{1,200}"|(?<![\p{L}\p{N}_])['‘][^'‘\u2019\n]{1,200}['\u2019](?![\p{L}\p{N}_])/gu;
// the bridge's lease sentence (jobs.go 1194/1199/1201, keep.go 943/949, safety.go 692: "another FinCom Bridge (<computer>
// <bridge id>[, until <time>]) is …")
const RX_LEASE = /(another FinCom Bridge )\(([^()\n]{1,160})\)/g;
// ONE TABLE (next-fix-no-names, fix round 3): every sentence of the bridge (bridge-go/*.go) and of the cloud
// (server/tally-cloud migrations) that can carry a computer's name or a Windows login, by its template. A sentence that
// matches is said in FIXED words: the holder is never repeated (only what the template itself names is kept: a port, a
// company, a program, a date), so a name the firm has no key for cannot pass. [where, template, fixed words]; in the
// fixed words, w(x) is "your login" for this person's own login and "another login" for anyone else's, pc(x) a computer's
// label ("Computer 2", else "a computer"). Nothing outside these templates is rewritten by its shape: the rest of a
// sentence only loses the firm's own names, matched exactly (PcName.get: rxFull, rxPath).
const SAYS = [
  // (fix round 2 of check round 1, finding 1: the cloud's and Tally's sentences that carry a ledger's, a party's or a voucher's
  // own name: the name is put aside as written, never looked at; keep = true)
  ["migration-89:188", /[^\n]{1,200}?: that name is another ledger['’]s in FinCom; the name stays/g, null, true],
  ["migration-89:185", /\bno live ledger [^\n]{1,200}? with that Tally GUID/g, null, true],
  ["migration-89 (rename)", /[^\n]{1,200}? is named [^\n]{1,200}? in Tally now; FinCom did not rename it/g, null, true],
  ["migration-196 (deleted in Tally, the copy holds)", /\b(?:deleted in Tally: [^\n]{1,300}? removed from FinCom|the copy holds [^\n]{1,300}? already)/g, null, true],
  ["Tally's LINEERROR (a master that does not exist)", /\b(?:Ledger|Party|Group|Stock Item|Voucher Type|Cost Centre|Godown|Unit) [^\n]{1,200}? does not exist/gi, null, true],
  ["a narration", /\bNarration: [^\n]*/g, null, true],
  // (the cloud's posting sentences that name a computer: migration 174's 4a and the like, in the Post page's own words,
  // app/src/lib/postWait.js)
  ["migration-174 (still waiting)", /(Still waiting after 6 hours \(since [^)\n]{0,40}\) for )[^\n]{1,200}?(, which started it)/g, (P, x, a) => a + "the Tally computer that started it"],
  ["migration-174 (started on)", /(\bStarted on )[^\n]{1,200}?(, and that FinCom Bridge can no longer post)/g, (P, x, a, z) => a + "the computer that took it" + z],
  ["migration-174 (moved to)", /(\bMoved to )[^\n]{1,200}?( \(the same Windows user, the same computer\))/g, (P, x, a, z) => a + "another FinCom Bridge" + z],
  ["migration-174 (held)", /(\bHeld: )[^\n]{1,200}?( was posting this and can no longer post)/g, (P, x, a, z) => a + "the FinCom Bridge" + z],
  ["fvu_windows.go:97", /(The FVU could not be started for )[^\n:]{1,80}?(: )/g, (P, x, a, z) => a + "the Windows user this bridge works for" + z],
  // (the cloud keeps 300 letters of a bridge's words: the head and the tail of a sentence are each a template of their own)
  ["anyport.go:269", /(Port \d+ is the TallyPrime of )[^\n]{1,80}?(, another Windows user on this computer\.)/g, (P, x, a) => a + "another Windows user on this computer."],
  ["anyport.go:269/297/301 (its end)", /(FinCom Bridge uses only your own TallyPrime) \([^()\n]{0,80}\)(?=: open TallyPrime in your own login)/g, (P, x, a) => a],
  ["anyport.go:306", /Windows did not say whose TallyPrime listens on port (\d+), and the FinCom Bridge of ([^\n]{1,80}?) on this computer already uses it; nothing was asked there\./g,
    (P, x, p, u) => "Windows did not say whose TallyPrime listens on port " + p + ", and the FinCom Bridge of " + P.who(u) + " on this computer already uses it; nothing was asked there."],
  // (owntally2511.go: "<login>'s Tally"; and the page's own words of before this branch, connectSteps.js / tallyPort.js, as
  // kept: "Tally's port N is used by <login>'s Tally", "(<login>'s Tally is on it)"; a label the page puts there is kept)
  ["owntally2511.go:54/62/507", /(Your TallyPrime's port \d+ is used by |\bport \d+ is already taken by |Tally['’]s port \d+ is used by )(?!another |the TallyPrime of |Windows login \d|your login|this computer|Computer \d)([^\n]{1,80}?)(['’])[sS]( Tally)(?=[:;.]|$)/gi,
    (P, x, a, u, q, t) => a + P.who(u) + q + "s" + t],
  ["tallyPort.js (before this branch)", /(\bport \d+ \()(?!another |Windows login \d|your login)([^()\n]{1,80}?)(['’])s( Tally is on it\))/g, (P, x, a, u, q, t) => a + P.who(u) + q + "s" + t],
  ["ports.go:330", /TallyPrime is not running in your Windows login \([^\n]{0,80}?\)\./g, () => "TallyPrime is not running in your Windows login."],
  ["ports.go:339", /TallyPrime is running for: ([^\n]*?)\.(?=\s|$)/g,
    (P, x, l) => "TallyPrime is running for: " + l.split("; ").map((i) => { const r = /^(.*?)( \(port [^)]*\))?$/.exec(i); return (/^session \d+$/.test(r[1]) ? r[1] : "another Windows login") + (r[2] || ""); }).join("; ") + "."],
  ["ports.go:341", /(the bridge only uses the Tally of the Windows user it works for) \([^\n]{0,80}?\)\./g, (P, x, a) => a + "."],
  ["ports.go:381", /(port \d+ is already taken by the TallyPrime of )[^\n]{1,80}?(\. Only one program can use a port)/g, (P, x, a, z) => a + "another Windows user" + z],
  ["ports.go:383", /(Port \d+ is taken by another program \()([^,()\n]{0,80}), [^()\n]{1,80}(\), so your TallyPrime cannot use it\.)/g, (P, x, a, g, z) => a + g + z],
  ["ports.go:639", /(owner unknown; the FinCom Bridge of )([^\n]{1,80}?)( on this computer uses this Tally)/g, (P, x, a, u, z) => a + P.who(u) + z],
  ["userfile.go:108", /(: lines of another Windows user) \([^()\n]{0,80}\)( are not read by this bridge)/g, (P, x, a, z) => a + z],
  ["userfile.go:129", /Recorder: [^\n]{1,200}? is named for [^\n]{1,200}? but another Windows user owns it: not read/g,
    () => "Recorder: a file named for another login, but another Windows user owns it: not read"],
  ["server.go:224", /(Refused a request from a program of another Windows user \([^()\n]{0,80}\)): [^\n]*/g, (P, x, a) => a],
  ["mode.go:423", /(; working for )([^\n]{1,80}?)(, Windows session \d+)/g, (P, x, a, u, z) => a + P.who(u) + z],
  ["fvu.go:135", /The FVU is read with the rights of [^\n]{1,80}?, who is not signed in to this computer now\. Sign in to Windows as [^\n]{1,80}?, then try again\./g,
    () => "The FVU is read with the rights of the Windows user this bridge works for, who is not signed in to this computer now. Sign in to Windows as that user, then try again."],
  ["fvu_windows.go:78", /Check with FVU runs only while [^\n]{1,80}? is signed in to this computer \(it runs as that Windows user\)\. Sign in to Windows as [^\n]{1,80}?, then try again\./g,
    () => "Check with FVU runs only while the Windows user this bridge works for is signed in to this computer. Sign in to Windows as that user, then try again."],
  ["jobs.go:1194/1199/1201, keep.go:943/949, safety.go:692", RX_LEASE, (P, x, a, w) => P.leaseBy(a, w)],
  ["migration-47 (gap alert)", /( sent by )([^\n]{1,80}?)( not applied| for a company FinCom does not hold)/g, (P, x, a, h, z) => a + P.ofHost(h) + z],
  ["migration-54:406", /(the computer it was for) \([^()\n]{0,120}\)/g, (P, x, a) => a],
  ["migration-54:409", /(the FinCom Bridge it was for) \([^()\n]{0,160}\)/g, (P, x, a) => a],
  ["migration-54:829", /(moved to its own computer key) \([^()\n]{0,120}\)/g, (P, x, a) => a],
  ["migration-54:247, migration-140:57", /(This computer key cannot use bridge [^\s:]{1,40}: it belongs to )[^\n]{0,160}?(\. Ask the firm['’]s owner\.)/g, (P, x, a, z) => a + "another computer key" + z],
  ["migration-54:379-382", /(the only computers? that ha(?:s|ve) it open|a computer that may post) \([^()\n]{0,400}\)/g, (P, x, a) => a],
  ["migration-110:615", /(waits for (?:your|the) FinCom Bridge on )([^\n]{1,160}?)(?= \(not heard from since)/g, (P, x, a, h) => a + P.ofHost(h)],
  ["migration-185:73", /(Queued: posts by itself when [^\n]{1,200}? is opened in Tally on )([^\n]{1,160}?)( with FinCom Bridge)/g, (P, x, a, h, z) => a + (/^the computer it is linked on/.test(h) ? "the computer it is linked on" : P.ofHost(h)) + z],
  ["migration-44/196/225 (a line, from its computer)", /(\bline \d+ \([a-z_]+, from )([^()\n]{1,60})(\))/g, (P, x, a, h, z) => a + P.ofHost(h) + z],
  ["migration-221 (tell words, the whole line)", /^(Start FinCom Bridge on |Update FinCom Bridge on |Open Tally on |Reading is paused on )([^\s()]{1,63}?)(\.(?: Click Resume in the tray icon\.)?)$|^(Tally on )([^\s()]{1,63}) (runs as administrator\. Open it normally\.)$|^(Load the FinCom add-on in Tally on )([^\s()]{1,63}) (\(F1 › TDLs & Add-ons\)\.)$/g,
    (P, x, a, h, z, a2, h2, z2, a3, h3, z3) => (a || a2 || a3) + P.ofHost(h || h2 || h3) + (a ? z : " " + (z2 || z3))],
  // (Go's file errors, "open <path>: …": a path in another Windows login's profile, or on another computer's share)
  ["Go file errors", /\b(open|stat|lstat|read|write|remove|rename|mkdir|CreateFile|GetFileAttributesEx) ((?:[A-Za-z]:)?\\Users\\([^\\\n:"]{1,64})\\[^:\n"]*|\\\\[^\\\s]+\\[^:\n"]*)(?=: )/g,
    (P, x, v, p, u) => ((u ? NOT_PROFILE.test(u) || P.isKnown(u) || P.ownFolder(u) : P.isHost(p.slice(2).split("\\")[0])) ? x : v + " " + (u ? "a file in another Windows login\u2019s folder" : "a file on a shared folder"))],
];
// the firm's full logins, longest first, each a whole token: never the start of a longer word ("OFFICE\ravi" in
// "OFFICE\Ravindra", "TS-01\rohit.sharma" in "TS-01\Rohit.Sharma.HUF")
const fullRx = (full) => new RegExp("(?<![\\p{L}\\p{N}_.@\\\\-])(?:" + full.map(esc).join("|") + ")(?![\\p{L}\\p{N}_$@\\\\-])(?![.][\\p{L}\\p{N}_-])", "giu");

// what this browser has seen of the firm's computers (localStorage, else this page), by each computer key (its id and a
// hash of its name: never a computer's name or a login in the record, fix round 2 of check round 1, low 11):
//   n  the number its computer was given when first seen: a number once given is kept, and never given to another
//      computer (two computers found to be one take the smaller; the other number is retired, never reused or shifted)
//   l  its computer's logins in the order first seen, as hashes: a login once seen keeps its place (and its number)
const SEEN = { m: null };
function seenRec(d) {
  if (!SEEN.m) { SEEN.m = {}; try { SEEN.m = JSON.parse(localStorage.getItem("fc-pc-seen") || "{}") || {}; localStorage.removeItem("fc-pc-logins"); } catch (e) { SEEN.m = SEEN.m || {}; } }
  const k = ((globalThis.S && S.firm && S.firm.id) || "") + "|" + d.id + "|" + pcHash(lc(d.name));
  return SEEN.m[k] || (SEEN.m[k] = {});
}
// (written once a working-out, not once a computer)
function seenSave() {
  if (!SEEN.dirty) return; SEEN.dirty = false; const ks = Object.keys(SEEN.m); for (let i = 0; i < ks.length - 600; i++) delete SEEN.m[ks[i]];
  try { localStorage.setItem("fc-pc-seen", JSON.stringify(SEEN.m)); } catch (e) { /* kept for this page only */ }
}

const PcName = {
  memo: { k: null },
  all() { const m = new Map(); [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs].forEach((l) => (l || []).forEach((d) => { if (d && d.id && (!m.has(d.id) || (!m.get(d.id).created_at && d.created_at))) m.set(d.id, d); })); return [...m.values()]; },
  // the computer's name a key was paired with (its name "HOST · login", fixed at pairing)
  paired(d) { const n = String(d.name || "").split(" \u00b7 ")[0].trim(); return n && !/\s/.test(n) ? norm(n) : ""; },
  // the computer its beats say now ("" before its first beat)
  now(d) { const i = d.info || {}, b = Object.values(i.bridges || {}).find((x) => x && x.computer); return norm(i.computer || (i.beat || {}).computer || (b && b.computer)); },
  host(d) { return this.paired(d) || this.now(d); },
  // the login a key was paired with (its name), then its bridges' by their ids, then its hello's: never by which spoke last
  users(d) { const i = d.info || {}, bs = i.bridges || {};
    return String(d.name || "").split(" \u00b7 ").slice(1).concat(Object.keys(bs).sort().map((k) => bs[k] && (bs[k].user || bs[k].windowsUser)), [i.user, (i.beat || {}).windowsUser]).map((u) => String(u || "").trim()).filter(Boolean); },
  bids(d) { return Object.keys((d.info || {}).bridges || {}).concat(d.main_bridge ? [d.main_bridge] : []); },
  get() {
    const m = this.memo, B = (typeof Bridge === "object" && Bridge.st) || {}, t = Date.now(), q = m.k, O = globalThis.FCOwn, L = O && O.LOCALB ? O.LOCALB.list : null;
    // (asked for every line drawn: the same lists a moment ago, nothing made)
    if (q && t - m.at < 2000 && q[0] === (TCloud.pane && TCloud.pane.devices) && q[1] === TLight.st.all && q[2] === TLight.st.devs && q[3] === B.user && q[4] === L) return m;
    const k = [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs, B.user, L];
    const P = globalThis.FCPcs;
    let here = "", own = "", me = "";
    try { here = P ? P.hereDev() : ((TCloud.localRow() || {}).device || {}).id || ""; } catch (e) { here = ""; }
    try { const o = O ? O.bridge() : null; own = (P ? P.ownDev() : o && o.dev && o.dev.id) || ""; me = (o && o.user) || B.user || ""; } catch (e) { me = B.user || ""; }
    const loc = new Set([].concat(L || []).map((x) => x && String(x.bridgeId || "")).filter(Boolean)), sig = here + "|" + own + "|" + me + "|" + [...loc].join(",");
    m.at = t;
    if (q && m.sig === sig && k.every((x, i) => x === q[i])) return m;
    const all = this.all().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)));
    // (the same keys saying the same as a moment ago, only new lists: the labels, the regexes and the scrub's cache kept;
    // fix round 2 of check round 1, findings 3 and 8: every refresh of a list rebuilt everything and dropped the cache)
    const said = sig + "\u0001" + all.map((d) => [d.id, d.name, d.created_at, d.revoked ? 1 : 0, this.now(d), this.bids(d).join(","), this.users(d).join(",")].join("\u0002")).join("\u0001");
    if (m.said === said && m.pc) { m.k = k; m.sig = sig; return m; }
    // one physical computer: the keys heard from joined by every name their computer was paired with or now says, and by
    // a bridge id they share (a rename in Windows, a re-pair); numbered by when the first of them was made, so a key that
    // joins a computer moves nobody. A key not heard from yet only joins a computer by its paired name or a bridge id, else
    // takes no number ("a new computer") until its first beat
    const up = new Map(), find = (x) => { let r = x; while (up.has(r) && up.get(r) !== r) r = up.get(r); return r; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(b, a); };
    const idsOf = (d) => [this.paired(d), this.now(d)].filter(Boolean).map((h) => "h:" + h).concat(this.bids(d).map((b) => "b:" + b));
    const heard = (d) => !!this.now(d);
    all.forEach((d) => { if (!up.has(d.id)) up.set(d.id, d.id); if (heard(d)) idsOf(d).forEach((x) => { if (!up.has(x)) up.set(x, x); join(d.id, x); }); });
    all.forEach((d) => { if (heard(d)) return; const x = idsOf(d).find((y) => up.has(y)); if (x) join(x, d.id); else { const h = this.paired(d); if (h) { const y = "n:" + h; if (!up.has(y)) up.set(y, y); join(y, d.id); } } });
    const pc = new Map(), groups = new Map(), known = new Map(), H = new Set(), order = [];
    all.forEach((d) => { const r = find(d.id); let g = groups.get(r); if (!g) { g = { n: 0, keys: [], logins: [], hosts: [], root: r, heard: false }; groups.set(r, g); }
      if (!g.heard && heard(d)) { g.heard = true; order.push(g); } g.keys.push(d.id); pc.set(d.id, g);
      [this.paired(d), this.now(d)].forEach((h) => { if (h && !g.hosts.includes(h)) g.hosts.push(h); });
      if (d.id === here || this.bids(d).some((b) => loc.has(b))) H.add(d.id); });
    // the computers' numbers, by when each was first seen (SEEN: fix round 2 of check round 1, finding 4): a computer heard
    // from takes the smallest number one of its keys was given (two computers found to be one: the smaller; the other is
    // retired), else the next number never given; numbered first by when its first heard key was made, so a fresh browser
    // counts 1, 2, 3 … as before. An older key heard for the first time, or a quiet login joining its computer, moves nobody
    const byId = new Map(all.map((d) => [d.id, d])), rec = new Map(all.map((d) => [d.id, seenRec(d)]));
    let top = 0; rec.forEach((r) => { if (r.n > top) top = r.n; });
    const used = new Set();
    order.forEach((g) => { const had = g.keys.map((id) => rec.get(id).n).filter((x) => x > 0 && !used.has(x)); g.n = had.length ? Math.min(...had) : ++top; used.add(g.n);
      g.keys.forEach((id) => { const r = rec.get(id); if (!(r.n > 0) || (r.n !== g.n && !had.includes(r.n))) { r.n = g.n; SEEN.dirty = true; } }); });
    // one physical computer, one label, but "this computer" only with proof (finding 5): the key this browser is paired
    // with, a key whose bridges answer here, or a key that shares a bridge id with one of them. A key of another machine
    // with the same Windows name (a clone) is its computer's "Computer N", never "this computer"
    const hb = new Set(); H.forEach((id) => this.bids(byId.get(id)).forEach((b) => hb.add(b)));
    all.forEach((d) => { if (!H.has(d.id) && this.bids(d).some((b) => hb.has(b))) H.add(d.id); });
    // the logins of a computer, numbered once, by when each was first seen (lineage): each key's paired login (by when the
    // key was made) first, then the others its bridges said (by key, then bridge id); a login seen before keeps its number
    // (SEEN, by each key: the record of the key that keeps the computer's number first), so a login added later, a new key,
    // a re-pair or a login gone quiet moves nobody
    const addU = (g, h, u) => { const s = short(u); if (!s) return; if (!g.logins.includes(s)) g.logins.push(s); known.set(lc(u), s); known.set(s, s); if (h) known.set(h + "\\" + s, s); };
    all.forEach((d) => { const g = pc.get(d.id); String(d.name || "").split(" \u00b7 ").slice(1, 2).forEach((u) => addU(g, this.host(d), u)); });
    all.forEach((d) => { const g = pc.get(d.id); this.users(d).forEach((u) => addU(g, this.host(d), u)); });
    groups.forEach((g) => {
      const ks = g.keys.slice().sort((a, b) => (rec.get(a).n === g.n ? 0 : 1) - (rec.get(b).n === g.n ? 0 : 1)), seq = [];
      ks.forEach((id) => (rec.get(id).l || []).forEach((h) => { if (!seq.includes(h)) seq.push(h); }));
      g.logins.forEach((u) => { const h = pcHash(u); if (!seq.includes(h)) seq.push(h); });
      // (by its place in the record: a login whose key is gone from the list keeps its place, so nobody after it moves)
      const by = new Map(g.logins.map((u) => [pcHash(u), u])); g.logins = seq.map((h) => by.get(h) || "\u0000" + h);
      const sj = seq.slice(0, 200).join(","); g.keys.forEach((id) => { const r = rec.get(id); if ((r.l || []).join(",") !== sj) { r.l = seq.slice(0, 200); SEEN.dirty = true; } });
    });
    seenSave();
    // (this person's own login, with or without a key: "your login")
    if (me) { const s = short(me); known.set(lc(me), s); known.set(s, s); }
    const meS = short(me), go = pc.get(own), goHere = !!go && go.keys.some((x) => H.has(x));
    const word = (id) => { const g = pc.get(id); return !g ? "a computer" : H.has(id) ? "this computer" : !g.n ? "a new computer" : g === go && !goHere ? "your Tally computer" : "Computer " + g.n; };
    // one label, one unit (the filters' "one option a computer"): the first key of each
    const unit = (id) => (H.has(id) ? "h" : pc.has(id) ? "g" + (pc.get(id).n || pc.get(id).root) : id), rep = new Map();
    all.forEach((d) => { const u = unit(d.id); if (!rep.has(u)) rep.set(u, d.id); });
    // the firm's logins in full forms (and HOST\login for each key's computer), longest first, each matched exactly
    const full = [...known.keys()].filter((u) => /[\\@]/.test(u)).sort((a, b) => b.length - a.length), rxFull = full.length ? fullRx(full) : null;
    // (the folders: the firm's logins but this person's own; the shares: every computer of the firm's)
    const segs = [...new Set([...known.values()])].filter((x) => x && x !== meS).sort((a, b) => b.length - a.length), hosts = [...new Set([...groups.values()].flatMap((g) => g.hosts))].sort((a, b) => b.length - a.length);
    const alt = (l) => "(?:" + l.map(esc).join("|") + ")";
    const rxPath = segs.length || hosts.length ? new RegExp((segs.length ? "(\\\\Users\\\\|^/Users/|\\\\FinCom\\\\state\\\\)" + alt(segs) + "(?=[\\\\/\"'\\s:)]|$|[.,;!?](?![\\p{L}\\p{N}]))" : "(?!)")
      + (hosts.length ? "|(?<![\\p{L}\\p{N}_\\\\])\\\\\\\\" + alt(hosts) + "(?:\\.[\\p{L}\\p{N}.-]+)?(?=\\\\)" : ""), "giu") : null;
    return Object.assign(m, { k, sig, said, word, pc, H, meS, unit, rep, known, full, rxFull, rxPath, cache: new Map(), oh: new Map(), lab: new Map() });
  },
  label(id) { const m = this.get(), l = m.lab || (m.lab = new Map()); let w = l.get(id); if (w === undefined) { w = m.word(id); l.set(id, w); } return w; },
  // the key a label stands for (one per computer, "this computer" apart): the filters' one option a computer
  rep(id) { const m = this.get(); return m.rep.get(m.unit(id)) || id; },
  // a computer named only by its name (a line's, an old record's): its label, else "a computer"
  ofHost(h) { const m = this.get(), k = norm(String(h || "").trim().split(/\s/)[0]); if (!k) return "a computer"; const oh = m.oh || (m.oh = new Map()), c = oh.get(k); if (c !== undefined) return c;
    let id = ""; for (const [i, g] of m.pc) if (g.hosts.includes(k)) { id = i; if (m.H.has(i)) break; } const w = id ? m.word(id) : "a computer"; oh.set(k, w); return w; },
  // a login of a computer key: "your login", else "Windows login M" of its computer
  login(id, user) { const m = this.get(), u = short(user), g = m.pc.get(id); if (!u) return ""; if (u === m.meS) return "your login"; const i = g ? g.logins.indexOf(u) : -1; return i < 0 ? "another login" : "Windows login " + (i + 1); },
  // a holder the bridge's sentence bounds: "your login" for this person's own, else "another login"
  who(x) { return short(x) === this.get().meS && !!this.get().meS ? "your login" : "another login"; },
  isKnown(x) { return this.get().known.has(lc(x)); },
  // a profile folder of this person's own: their login, or their login and ".DOMAIN" / ".COMPUTER" (Windows names a
  // profile so when a name clashes; fix round 2 of check round 1, finding 2)
  ownFolder(f) { const me = this.get().meS, x = lc(f); return !!me && (x === me || x.startsWith(me + ".")); },
  isHost(h) { const k = norm(h); return !!k && [...this.get().pc.values()].some((g) => g.hosts.includes(k)); },
  // path: a bridge's answer to a posting (/jobs, /post, /unpost): its words are Tally's reply and the bridge's progress, so
  // only the lease's holder is taken out (finding 1 of check round 1: Tally's LINEERROR words never changed)
  scrub(t, path, extra) {
    if (t == null) return "";
    t = String(t);
    if (!t) return t;
    // (path: "held" for the cloud's held reasons; a bridge's answer to a posting, /jobs, /post, /unpost, /import, or a
    // posting's message: the table's sentences only, see below)
    const held = path === "held", lite = held || (!!path && JOBS.test(path)), ck = lite ? (held ? "\u0001" : "\u0002") + t : t;
    const m = this.get(), c = extra ? undefined : m.cache.get(ck); if (c !== undefined) return c;
    // (no backslash, slash, @ and none of the templates' words: nothing to look at)
    if (!FAST.test(t) && !(extra && extra.length)) { m.cache.set(ck, t); return t; }
    const hold = [], put = (x) => { hold.push(x); return "\uE000" + (hold.length - 1) + "\uE001"; };
    // "Tally of <login>" as the whole field (a port's own words, owntally253.go:50): only a login the firm knows, exactly
    const tof = /^Tally of (?!Windows session|another |your)(.{1,64})$/.exec(t);
    if (tof && !lite && this.isKnown(tof[1])) { const o = "Tally of " + (this.who(tof[1]) === "your login" ? "yours" : "another login"); m.cache.set(ck, o); return o; }
    // Tally's own words first put aside (never changed), then the table's sentences in fixed words, then the firm's own
    // names, each matched exactly as a whole token, longest first
    let o = t.replace(RX_TALLY, put).replace(RX_QUOTE, put);
    // (a posting's words, /jobs: only the posting's own sentences, the lease and the cloud's posting templates)
    const job = lite && !held;
    for (const [where, rx, say, keep] of SAYS) { if (job && !keep && !RX_JOBSAYS.test(where)) continue; rx.lastIndex = 0; o = o.replace(rx, (...a) => { if (keep) return put(a[0]); const r = say(this, ...a.slice(0, -2)); return r === a[0] ? r : put(r); }); }
    // (fix round 2 of check round 1, finding 1: the cloud's held reasons and a posting's words are the cloud's own templates
    // around ledgers', parties' and vouchers' names: only the table's sentences, never the exact names over the whole text;
    // a held reason's raw error, "Could not be brought in (error): …", is the one place a bridge's or the database's own
    // words arrive there, and only it loses the firm's names)
    o = !lite ? this.exact(o, m, extra) : held ? o.replace(RX_ERRTAIL, (x, a, b) => (m.pc.size ? a + this.exact(b, m, extra) : a.replace(/: $/, ""))) : o;
    // (before the computer keys are read, low 10: the raw error is not shown at all, never a login unscrubbed)
    if (hold.length) for (let i = 0; i < 4 && /\uE000\d+\uE001/.test(o); i++) o = o.replace(/\uE000(\d+)\uE001/g, (x, i) => hold[+i]);
    if (!extra) { if (m.cache.size > 5000) m.cache.clear(); m.cache.set(ck, o); }
    return o;
  },
  // the firm's own names (and the message's own, extra: its structured user fields), exactly: a full login (HOST\user,
  // DOMAIN\user, user@domain) as a whole token; a profile or FinCom state folder of a login of the firm's (\Users\<login>,
  // /Users/<login>, \state\<login>; never this person's own); a share of a computer of the firm's (\\HOST)
  exact(o, m, extra) {
    const who = (x) => this.who(x);
    let rx = m.rxFull;
    if (extra && extra.length) { const add = extra.map((u) => lc(u)).filter((u) => /[\\@]/.test(u) && u.length < 120); if (add.length) rx = fullRx([...new Set(add.concat(m.full))]); }
    // (a full login that goes on as a name, a capital word or "&" after it, is the start of a ledger's or a party's name,
    // "OFFICE\Ravi Traders", "PC10\Rohit Sharma & Sons", as the cloud's held lines write them: kept)
    if (rx) o = o.replace(rx, (x, at, all) => (all[at + x.length] === " " && /[\p{Lu}&]/u.test(all[at + x.length + 1] || "") ? x : who(x)));
    if (m.rxPath) o = o.replace(m.rxPath, (x, pre) => (pre ? pre + "\u2026" : "\\\\\u2026"));
    return o;
  },
  leaseBy(a, w) { const h = w.split(/[\s,]/)[0], l = /^another$/i.test(h) ? "a computer" : this.ofHost(h); return l === "a computer" ? a.trimEnd() : a + "(on " + l + ")"; },
  // the sentences in a bridge's answer or a computer's beat (never its names, companies, paths kept for support, or
  // codes): scrubbed in place where they enter the page. A port's entry (owntally253.go): "Tally of <its login>", any login
  deep(x, d, path, up) {
    if (!x || typeof x !== "object" || (d || 0) > 6) return x;
    const pt = typeof x.error === "string" && "port" in x ? /^Tally of (?!Windows session|another Windows user$)(.{1,64})$/.exec(x.error) : null;
    if (pt) x.error = "Tally of " + (this.who(pt[1]) === "your login" ? "yours" : "another login");
    // (the message's own structured names, exactly: its user fields, said nowhere else in its sentences)
    const ex = USERS.map((k) => x[k]).filter((v) => typeof v === "string" && v.trim()).concat(up || []);
    for (const k of Object.keys(x)) { const v = x[k]; if (typeof v === "string") { if (SENT.test(k) && !(pt && k === "error")) x[k] = this.scrub(v, path, ex.length ? ex : null); } else if (v && typeof v === "object") this.deep(v, (d || 0) + 1, path, ex); }
    return x;
  },
  // the refused-bridge alert's headline (63-alerts), from the same owner its details (pcRefused) name
  SAYS,
  refusedHead(x) {
    const P = PcName, r = refusedOwner(x.bridge_id, x.owner_device_id, x.device_id), m = P.get(), tw = x.tried_user ? P.who(x.tried_user) : "another login";
    const tg = m.pc.get(x.device_id), hg = !!tg && tg.keys.some((i) => m.H.has(i));
    // (the owner said in the same words as the details, pcRefused: "your login on this computer", "Windows login 2 on
    // Computer 3"; fix round 2 of check round 1, finding 7)
    return "A FinCom Bridge " + (r.one || hg ? "of " + tw + " on " + (r.one ? r.at : "this computer") : "on another computer") + " tried to use bridge " + x.bridge_id
      + ", which belongs to " + refusedWho(x.bridge_id, r) + "; FinCom refused it.";
  },
};
const JOBS = /^\/(jobs|post|unpost|import)\b/;
// (the words a sentence of the table carries; any other text has nothing to look at)
const FAST = /[\\/@]|tally|windows|fincom|working for|sent by|computer|another program|\bline \d|queued|belongs to|paused on|started on|moved to|held: |still waiting/i;
// a held reason's raw error (migration-196:1463, migration-196:604): the bridge's or the database's own words
const RX_JOBSAYS = /^(jobs\.go|migration-(174|54|110|185))/;
const RX_ERRTAIL = /(Could not be brought in \(error\): |a try to apply it by itself met an error: )([^\n]*)/g;
const USERS = ["user", "windowsUser", "heldUser", "owner", "who"];
const SENT = /^(say|fix|text|words|error|message|why|tallyWhy|tallyConnectSay|recorderWaitWords|detail|hint|note)$/;
// a bridge id refused: the owning key (owner_device_id; else the key whose bridges hold the id), and whether the key that
// tried it (else this computer's) is of the same computer
function refusedOwner(bridge, owner, tried) {
  const P = PcName, m = P.get(), d = owner ? P.all().find((x) => x.id === owner) || { id: owner } : P.all().find((x) => x && x.info && x.info.bridges && x.info.bridges[bridge]);
  const t = tried || [...(m.H || [])][0], one = !!d && !!m.pc.get(d.id) && m.pc.get(d.id) === m.pc.get(t);
  // (the browser elsewhere: that computer by its label, "Computer 3", never "the same computer" with nothing before it)
  const lab = (id) => (m.H && m.H.has(id) ? "this computer" : P.label(id));
  return { d, t, one, at: d ? lab(d.id) : "" };
}
// the owning key's login on its computer, as the details and the headline both say it
function refusedWho(bridge, r) {
  const P = PcName, { d, at } = r;
  const u = d && d.info ? ((d.info.bridges || {})[bridge] || {}).user || P.users(d)[0] : "", l = u ? P.login(d.id, u) : "";
  return !d || !at || at === "a computer" ? "another computer" : (l && l !== "another login" ? l : "a Windows login") + " on " + at;
}
// a bridge id refused (migration 54/140: "This computer key cannot use bridge <id>: it belongs to <computer · login>. Ask
// the firm's owner."): made again from the owning key, with its login. An owning key of the computer that tried is said
// so ("Windows login 2 on this computer"), never "another computer"
function pcRefused(bridge, owner, tried) {
  return "This computer key cannot use bridge " + bridge + ": it belongs to " + refusedWho(bridge, refusedOwner(bridge, owner, tried)) + ". Ask the firm\u2019s owner.";
}
// a key in a page's attribute (a group of held lines), never its raw words: a short hash
// (worked out once for each text: 5,000 held lines with a few reasons cost nothing)
const HC = new Map();
const pcHash = (s) => { s = String(s || ""); let v = HC.get(s); if (v === undefined) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) | 0; v = (h >>> 0).toString(36); if (HC.size > 20000) HC.clear(); HC.set(s, v); } return v; };
// a label inside a sentence ("Open Tally on Computer 2.") is a link too, as in the tables (the one click handler for every
// [data-pc-label], src/js/49): the sentence cut into its words and its labels, each label with the key it stands for
const RX_LAB = /\b(this computer|This computer|your Tally computer|Your Tally computer|Computer \d+)\b/g;
function pcParts(text) {
  const t = String(text == null ? "" : text), out = []; let i = 0;
  if (!/omputer/.test(t)) return [t];
  const m = PcName.get(), first = (f) => { for (const [id, g] of m.pc || []) if (f(id, g)) return id; return ""; };
  t.replace(RX_LAB, (x, w, at) => {
    const l = w.toLowerCase(), id = l === "this computer" ? first((id) => m.H && m.H.has(id)) : l === "your tally computer" ? first((id) => m.word(id) === "your Tally computer") : first((id, g) => g.n === Number(w.slice(9)) && !(m.H && m.H.has(id)));
    if (!id) return x;
    if (at > i) out.push(t.slice(i, at)); out.push({ id, w }); i = at + w.length; return x; });
  if (i < t.length) out.push(t.slice(i));
  return out;
}
const pcInto = (el, text) => { el.textContent = ""; pcParts(text).forEach((p) => { if (typeof p === "string") el.appendChild(document.createTextNode(p)); else { const b = document.createElement("button"); b.type = "button"; b.className = "linkbtn pc-label"; b.setAttribute("data-pc-label", p.id); b.textContent = p.w; el.appendChild(b); } }); return el; };
const FCPcText = { parts: pcParts, into: pcInto };
Object.assign(globalThis, { PcName, pcRefused, pcHash, FCPcText });
export { PcName, pcRefused, pcHash, pcParts };
