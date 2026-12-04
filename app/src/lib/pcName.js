// next-fix-no-names (the owner: no computer's name and no other person's Windows login on any page, toast or box but Help
// & support). Loaded with the app's first file (main.jsx imports it before anything draws), so every page has it from its
// first line; src/js/49 keeps only a stand-in for the one-file site. Kept out of legacy.js (its size budget).
//   the labels  one physical computer, one number: the firm's computer keys (removed ones too) by when each was made; keys
//               heard from are joined by every name their computer was paired with (the key's name) or now says (its
//               beat: a rename in Windows) and by a bridge id they share (a re-paired computer); a key not heard from yet
//               only joins a computer by its paired name or a bridge id, else takes no number ("a new computer"), so no
//               number moves. "this computer" ONLY for the key this browser is paired with and the keys whose bridges
//               answer on this computer (FCOwn's look at 127.0.0.1); another key of that computer keeps its number (Help's
//               map notes it may be this computer); "your Tally computer": this person's own bridge's computer when none
//               of its keys is proven here. Logins: "Windows login M", numbered once per computer: each key's paired login
//               by when the key was made, then the logins its bridges said (by key, then bridge id), never by which bridge
//               spoke last; this person's own: "your login".
//   the scrub   ONLY text whose source is the bridge or the cloud's device and bridge sentences, where it enters the page
//               (Bridge.call's answers and errors, the computers' beats as read, the recorder's held lines, the bell's
//               tally alerts, the tell rows): never a toast or a message in general, never Tally's own words (its reply,
//               its refusal, a quoted ledger or party, a posting's words: /jobs, /post, /unpost keep all but the lease's
//               holder), a narration or anything a person typed. Only full forms of the firm's own logins, matched exactly
//               (HOST\user, DOMAIN\user, user@domain; never the start of a longer word or of a name that goes on in
//               capitals), a Windows profile path (X:\Users\<x> or a leading \Users\; /Users/<x>/ only at the start of
//               the field; never Public / Default / All Users, never a web address), \\HOST\share, FinCom's
//               state\<account>, and the bridge's fixed sentences (bridge-go: owntally2511.go, owntally253.go, anyport.go,
//               ports.go, userfile.go, server.go, fvu.go, jobs.go's lease) and migration 47's gap alert, each replacing the
//               WHOLE holder the sentence bounds. The punctuation is kept.
const lc = (x) => String(x || "").trim().toLowerCase();
const short = (u) => lc(String(u || "").split("\\").pop().split("@")[0]);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (h) => String(h || "").trim().split(".")[0].toLowerCase();
const NOT_PROFILE = /^(public|default|default user|all users)$/i;
// a path's segment: up to the next slash or quote (a login with a space), else one word (keeping the sentence's stop)
const SEG = "(?:([^\\\\/\"'<>\\n:*?|]{1,64}?)(?=[\\\\/])|([^\\s\\\\/\"'<>:]*[^\\s\\\\/\"'<>:.,;!?)]))";
// a Windows profile: X:\Users\<x> or a leading \Users\<x> (backslashes only); a forward slash only at the start of the field
const RX_PATH = new RegExp("(^|[\\s\"'(=\\[]|[A-Za-z]:)(\\\\)(Users\\\\)" + SEG, "gi");
const RX_PATH_FWD = new RegExp("^()(/)(Users/)" + SEG);
const RX_STATE = new RegExp("(\\\\ProgramData\\\\FinCom\\\\state\\\\)" + SEG, "gi");
const RX_SHARE = /(^|[\s"'(=[])\\\\([^\\\s"'<>]+)(?=\\)/g;
// the bridge's port sentences: the holder between "used by " / "taken by " and "'s Tally", with "port N" before it
const RX_BY = /(\bport \d+[^.;!?\n]*?\b(?:used|taken) by )(?!another program|the TallyPrime of )([^\n]{1,64}?)(['’]s? Tally)/gi;
const RX_ON = /(\bport \d+[^.;!?\n]*?(?:[(]|\s))([^()\n]{1,64}?)(['’]s? Tally is on it)/gi;
// Tally's own words, never changed: its reply and refusal (bridge-go post.go replyLine, "Tally refused: …") to the end, and
// a quoted ledger, party or company ('…', ‘…’, “…”, "…"; an apostrophe inside a word opens no quote)
const RX_TALLY = /(?:Tally['’]s reply: |Tally refused: |Tally said: )[^\n]*/g;
const RX_QUOTE = /\u201c[^\u201c\u201d\n]{1,200}\u201d|"[^"\n]{1,200}"|(?<![\p{L}\p{N}_])['\u2018][^'\u2018\u2019\n]{1,200}['\u2019](?![\p{L}\p{N}_])/gu;
// the bridge's lease sentence (jobs.go: "another FinCom Bridge (<computer> <bridge id>[, until <time>]) is …", safety.go)
const RX_LEASE = /(another FinCom Bridge )\(([^()\n]{1,160})\)/g;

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
    const k = [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs, B.user, L];
    if (q && t - m.at < 2000 && k.every((x, i) => x === q[i])) return m;
    const P = globalThis.FCPcs;
    let here = "", own = "", me = "";
    try { here = P ? P.hereDev() : ((TCloud.localRow() || {}).device || {}).id || ""; } catch (e) { here = ""; }
    try { const o = O ? O.bridge() : null; own = (P ? P.ownDev() : o && o.dev && o.dev.id) || ""; me = (o && o.user) || B.user || ""; } catch (e) { me = B.user || ""; }
    const loc = new Set([].concat(L || []).map((x) => x && String(x.bridgeId || "")).filter(Boolean)), sig = here + "|" + own + "|" + me + "|" + [...loc].join(",");
    m.at = t;
    if (q && m.sig === sig && k.every((x, i) => x === q[i])) return m;
    const all = this.all().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)));
    // one physical computer: the keys heard from joined by every name their computer was paired with or now says, and by
    // a bridge id they share (a rename in Windows, a re-pair); numbered by when the first of them was made, so a key that
    // joins a computer moves nobody. A key not heard from yet only joins a computer by its paired name or a bridge id, else
    // takes no number ("a new computer") until its first beat
    const up = new Map(), find = (x) => { let r = x; while (up.has(r) && up.get(r) !== r) r = up.get(r); return r; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(b, a); };
    const idsOf = (d) => [this.paired(d), this.now(d)].filter(Boolean).map((h) => "h:" + h).concat(this.bids(d).map((b) => "b:" + b));
    const heard = (d) => !!this.now(d);
    all.forEach((d) => { if (!up.has(d.id)) up.set(d.id, d.id); if (heard(d)) idsOf(d).forEach((x) => { if (!up.has(x)) up.set(x, x); join(d.id, x); }); });
    all.forEach((d) => { if (heard(d)) return; const x = idsOf(d).find((y) => up.has(y)); if (x) join(x, d.id); else { const h = this.paired(d); if (h) { const y = "n:" + h; if (!up.has(y)) up.set(y, y); join(y, d.id); } } });
    const pc = new Map(), groups = new Map(), known = new Map(), H = new Set();
    let n = 0;
    all.forEach((d) => { const r = find(d.id); let g = groups.get(r); if (!g) { g = { n: 0, keys: [], logins: [], hosts: [], root: r }; groups.set(r, g); }
      if (!g.n && heard(d)) g.n = ++n; g.keys.push(d.id); pc.set(d.id, g);
      [this.paired(d), this.now(d)].forEach((h) => { if (h && !g.hosts.includes(h)) g.hosts.push(h); });
      if (d.id === here || this.bids(d).some((b) => loc.has(b))) H.add(d.id); });
    // the logins of a computer, numbered once: each key's paired login (by when the key was made) first, then the others
    // its bridges said (by key, then bridge id): a login a bridge brings to an older key never moves a later key's number
    const addU = (g, h, u) => { const s = short(u); if (!s) return; if (!g.logins.includes(s)) g.logins.push(s); known.set(lc(u), s); known.set(s, s); if (h) known.set(h + "\\" + s, s); };
    all.forEach((d) => { const g = pc.get(d.id); String(d.name || "").split(" \u00b7 ").slice(1, 2).forEach((u) => addU(g, this.host(d), u)); });
    all.forEach((d) => { const g = pc.get(d.id); this.users(d).forEach((u) => addU(g, this.host(d), u)); });
    // (this person's own login, with or without a key: "your login")
    if (me) { const s = short(me); known.set(lc(me), s); known.set(s, s); }
    const meS = short(me), go = pc.get(own), goHere = !!go && go.keys.some((x) => H.has(x));
    const word = (id) => { const g = pc.get(id); return !g ? "a computer" : H.has(id) ? "this computer" : !g.n ? "a new computer" : g === go && !goHere ? "your Tally computer" : "Computer " + g.n; };
    // one label, one unit (the filters' "one option a computer"): the first key of each
    const unit = (id) => (H.has(id) ? "h" : pc.has(id) ? "g" + (pc.get(id).n || pc.get(id).root) : id), rep = new Map();
    all.forEach((d) => { const u = unit(d.id); if (!rep.has(u)) rep.set(u, d.id); });
    // the firm's logins in full forms (and HOST\login for each key's computer), longest first, each matched exactly: never
    // the start of a longer word ("OFFICE\ravi" in "OFFICE\Ravindra", "TS-01\rohit.sharma" in "TS-01\Rohit.Sharma.HUF"), nor
    // the start of a name that goes on in capitals ("OFFICE\Ravi Traders", "PC10\Rohit Sharma & Sons": a ledger or a party)
    const full = [...known.keys()].filter((u) => /[\\@]/.test(u)).sort((a, b) => b.length - a.length);
    const rxFull = full.length ? new RegExp("(?<![\\p{L}\\p{N}_.@\\\\-])(" + full.map(esc).join("|") + ")(?![\\p{L}\\p{N}_$@\\\\-])(?![.][\\p{L}\\p{N}_-])", "giu") : null;
    return Object.assign(m, { k, sig, word, pc, H, meS, unit, rep, known, rxFull, cache: new Map() });
  },
  label(id) { return this.get().word(id); },
  // the key a label stands for (one per computer, "this computer" apart): the filters' one option a computer
  rep(id) { const m = this.get(); return m.rep.get(m.unit(id)) || id; },
  // a computer named only by its name (a line's, an old record's): its label, else "a computer"
  ofHost(h) { const m = this.get(), k = norm(String(h || "").trim().split(/\s/)[0]); if (!k) return "a computer"; let id = ""; for (const [i, g] of m.pc) if (g.hosts.includes(k)) { id = i; if (m.H.has(i)) break; } return id ? m.word(id) : "a computer"; },
  // a login of a computer key: "your login", else "Windows login M" of its computer
  login(id, user) { const m = this.get(), u = short(user), g = m.pc.get(id); if (!u) return ""; if (u === m.meS) return "your login"; const i = g ? g.logins.indexOf(u) : -1; return i < 0 ? "another login" : "Windows login " + (i + 1); },
  // a holder the bridge's sentence bounds: "your login" for this person's own, else "another login"
  who(x) { return short(x) === this.get().meS && !!this.get().meS ? "your login" : "another login"; },
  isKnown(x) { return this.get().known.has(lc(x)); },
  // path: a bridge's answer to a posting (/jobs, /post, /unpost): its words are Tally's reply and the bridge's progress, so
  // only the lease's holder is taken out (finding 1 of check round 1: Tally's LINEERROR words never changed)
  scrub(t, path) {
    if (t == null) return "";
    t = String(t); if (path && JOBS.test(path)) return t.replace(RX_LEASE, (x, a, w) => this.leaseBy(a, w));
    if (!t) return t;
    const m = this.get(), c = m.cache.get(t); if (c !== undefined) return c;
    if (!/[\\/@]|tally|windows|fincom|working for|rights of|sent by/i.test(t)) { m.cache.set(t, t); return t; }
    const who = (x) => this.who(x), hold = [], put = (x) => { hold.push(x); return "\uE000" + (hold.length - 1) + "\uE001"; };
    const poss = (u, s) => (who(u) === "your login" ? "your" : "another login" + (/['\u2019]/.test(s[0]) ? s[0] : "\u2019") + "s") + s.slice(s.indexOf(" "));
    // "Tally of <login>": only as the whole field (a port's own words, owntally253.go) and only a login the firm knows
    const tof = /^Tally of (?!Windows session|another |your)(.{1,64})$/.exec(t);
    if (tof && this.isKnown(tof[1])) { const o = "Tally of " + (who(tof[1]) === "your login" ? "yours" : "another login"); m.cache.set(t, o); return o; }
    let o = t.replace(RX_TALLY, put).replace(RX_QUOTE, put)
      .replace(RX_PATH, (x, p, s, u, a, b) => (NOT_PROFILE.test(a || b) ? x : p + s + u + "\u2026"))
      .replace(RX_PATH_FWD, (x, p, s, u, a, b) => (NOT_PROFILE.test(a || b) ? x : p + s + u + "\u2026"))
      .replace(RX_STATE, (x, p) => p + "\u2026")
      .replace(RX_SHARE, "$1\\\\\u2026")
      .replace(RX_BY, (x, a, u, s) => a + poss(u, s))
      .replace(RX_ON, (x, a, u, s) => a + poss(u, s))
      .replace(/\b(taken by the TallyPrime of )([^\n]{1,64}?)(?=\. |\.$)/g, (x, a, u) => a + who(u))
      .replace(/\b(the TallyPrime of )([^\n]{1,64}?)(, another Windows user)/g, "$1another Windows user")
      .replace(/(taken by another program \([^,()\n]*, )([^()\n]{1,64})(\))/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(TallyPrime is running for: )([^\n]*?)(\.(?:\s|$))/g, (x, a, l, z) => a + l.split("; ").map((i) => { const r = /^(.*?)( \(port [^)]*\))?$/.exec(i); return /^session \d/.test(i) ? i : who(r[1]) + (r[2] || ""); }).join("; ") + z)
      // (anyport.go:306, ports.go:639: the sentence bounds the holder, whoever it is, a key here or not)
      .replace(/\b(the FinCom Bridge of )([^\n]{1,64}?)( on this computer (?:already uses it|uses this Tally))/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(another Windows user \()(?!\/)([^()\n]{1,64})(\))/g, (x, a, u, z) => a + who(u) + z)
      // (the recorder's own sentences, userfile.go: its log's name and the holder, only there)
      .replace(/\bFinComRec-[^\\/\n]{1,64}?\.log(?= is named for |: lines of another Windows user)/g, "FinComRec-\u2026.log")
      .replace(/(\.log is named for )([^\n]{1,64}?)( but another Windows user owns it)/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(program of another Windows user \([^)\n]*\): )([^\n]{1,64})$/g, (x, a, u) => a + who(u))
      .replace(/(\bworking for )([^,;\n]{1,64}?)(, Windows session)/g, (x, a, u, z) => a + who(u) + z)
      // (fvu.go: the rights it reads the FVU with)
      .replace(/(\bwith the rights of )([^\n]{1,64}?)(, who )/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(\bSign in to Windows as )([^\n]{1,64}?)(, then )/g, (x, a, u, z) => a + who(u) + z)
      // (the lease's holder, jobs.go: its computer's label, else left out; its bridge id and time are for support)
      .replace(RX_LEASE, (x, a, w) => this.leaseBy(a, w))
      // (migration 47's gap alert: "<n> changes sent by <computer · login> not applied")
      .replace(/( sent by )([^\n\u00b7]{1,64}?) \u00b7 ([^\n]{1,80}?)( not applied)/g, (x, a, h, u, z) => a + this.ofHost(h) + z);
    if (m.rxFull) o = o.replace(m.rxFull, (x, u, at, all) => (all[at + x.length] === " " && /[\p{Lu}&]/u.test(all[at + x.length + 1] || "") ? x : who(x)));
    if (hold.length) for (let i = 0; i < 3 && /\uE000\d+\uE001/.test(o); i++) o = o.replace(/\uE000(\d+)\uE001/g, (x, i) => hold[+i]);
    if (m.cache.size > 5000) m.cache.clear();
    m.cache.set(t, o); return o;
  },
  leaseBy(a, w) { const h = w.split(/[\s,]/)[0], l = /^another$/i.test(h) ? "a computer" : this.ofHost(h); return l === "a computer" ? a.trimEnd() : a + "(on " + l + ")"; },
  // the sentences in a bridge's answer or a computer's beat (never its names, companies, paths kept for support, or
  // codes): scrubbed in place where they enter the page. A port's entry (owntally253.go): "Tally of <its login>", any login
  deep(x, d, path) {
    if (!x || typeof x !== "object" || (d || 0) > 6) return x;
    const pt = typeof x.error === "string" && "port" in x ? /^Tally of (?!Windows session|another Windows user$)(.{1,64})$/.exec(x.error) : null;
    if (pt) x.error = "Tally of " + (this.who(pt[1]) === "your login" ? "yours" : "another login");
    for (const k of Object.keys(x)) { const v = x[k]; if (typeof v === "string") { if (SENT.test(k) && !(pt && k === "error")) x[k] = this.scrub(v, path); } else if (v && typeof v === "object") this.deep(v, (d || 0) + 1, path); }
    return x;
  },
  // the refused-bridge alert's headline (63-alerts), from the same owner its details (pcRefused) name
  refusedHead(x) {
    const P = PcName, r = refusedOwner(x.bridge_id, x.owner_device_id, x.device_id), m = P.get(), tw = x.tried_user ? P.who(x.tried_user) : "another login";
    const tg = m.pc.get(x.device_id), hg = !!tg && tg.keys.some((i) => m.H.has(i));
    return "A FinCom Bridge " + (r.one || hg ? "of " + tw + " on " + (r.one ? r.at : "this computer") : "on another computer") + " tried to use bridge " + x.bridge_id
      + ", which belongs to " + (r.one ? "another login on " + r.at : r.at === "this computer" ? "this computer" : r.d && r.at && r.at !== "a computer" ? "a different computer" : "another computer") + "; FinCom refused it.";
  },
};
const JOBS = /^\/(jobs|post|unpost)\b/;
const SENT = /^(say|fix|text|words|error|message|why|tallyWhy|tallyConnectSay|recorderWaitWords|detail|hint|note)$/;
// a bridge id refused: the owning key (owner_device_id; else the key whose bridges hold the id), and whether the key that
// tried it (else this computer's) is of the same computer
function refusedOwner(bridge, owner, tried) {
  const P = PcName, m = P.get(), d = owner ? P.all().find((x) => x.id === owner) || { id: owner } : P.all().find((x) => x && x.info && x.info.bridges && x.info.bridges[bridge]);
  const t = tried || [...(m.H || [])][0], one = !!d && !!m.pc.get(d.id) && m.pc.get(d.id) === m.pc.get(t);
  return { d, t, one, at: one ? (m.H && m.H.has(t) ? "this computer" : "the same computer") : d ? P.label(d.id) : "" };
}
// a bridge id refused (migration 54/140: "This computer key cannot use bridge <id>: it belongs to <computer · login>. Ask
// the firm's owner."): made again from the owning key, with its login. An owning key of the computer that tried is said
// so ("Windows login 2 on this computer"), never "another computer"
function pcRefused(bridge, owner, tried) {
  const P = PcName, { d, at } = refusedOwner(bridge, owner, tried);
  const u = d && d.info ? ((d.info.bridges || {})[bridge] || {}).user || P.users(d)[0] : "", l = u ? P.login(d.id, u) : "";
  return "This computer key cannot use bridge " + bridge + ": it belongs to " + (!d || !at || at === "a computer" ? "another computer" : (l && l !== "another login" ? l : "a Windows login") + " on " + at) + ". Ask the firm\u2019s owner.";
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
