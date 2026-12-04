// next-fix-no-names (the owner: no computer's name and no other person's Windows login on any page, toast or box but Help
// & support). Loaded with the app's first file (main.jsx imports it before anything draws), so every page has it from its
// first line; src/js/49 keeps only a stand-in for the one-file site. Kept out of legacy.js (its size budget).
//   the labels  one physical computer, one number: the firm's computer keys (removed ones too) by when each was made; a key
//               joins the computer of its first key by the name it was paired with (its key's name, which a rename in
//               Windows does not change) or by a bridge id it shares (a re-paired computer); its number never moves. A key
//               with no computer known yet (before its first beat) takes no number ("a new computer"), so no other moves.
//               "this computer" ONLY for the key this browser is paired with and the keys whose bridges answer on this
//               computer (FCOwn's look at 127.0.0.1); a key of the same name not proven here is "Computer N" (its number:
//               the same, since nothing tells two computers of one name apart); "your Tally computer": this person's own
//               bridge's computer when none of its keys is proven here. Logins: "Windows login M", by when first seen;
//               this person's own: "your login".
//   the scrub   ONLY text whose source is the bridge or the cloud's device and bridge sentences, where it enters the page
//               (Bridge.call's answers and errors, the computers' beats as read, the recorder's held lines, the post jobs'
//               messages, the bell's tally alerts, the tell rows): never a toast or a message in general, never Tally's own
//               words, a ledger, a narration or anything a person typed. Only full forms of the firm's own logins (HOST\user,
//               DOMAIN\user, user@domain; with a space or a dot too), a Windows profile path (X:\Users\<x>\ or a leading
//               \Users\; never Public / Default / All Users, never a web address), \\HOST\share, FinCom's state\<account>,
//               and the bridge's fixed sentences (bridge-go: owntally2511.go, owntally253.go, anyport.go, ports.go,
//               userfile.go, server.go), each replacing the WHOLE holder the sentence bounds. The punctuation is kept.
const lc = (x) => String(x || "").trim().toLowerCase();
const short = (u) => lc(String(u || "").split("\\").pop().split("@")[0]);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ANY = "(?:[\\p{L}\\p{N}_$.-]*[\\p{L}\\p{N}_$-])?";
const NOT_PROFILE = /^(public|default|default user|all users)$/i;
// a path's segment: up to the next slash or quote (a login with a space), else one word (keeping the sentence's stop)
const SEG = "(?:([^\\\\/\"'<>\\n:*?|]{1,64}?)(?=[\\\\/])|([^\\s\\\\/\"'<>:]*[^\\s\\\\/\"'<>:.,;!?)]))";
const RX_PATH = new RegExp("(^|[\\s\"'(=\\[]|[A-Za-z]:)([\\\\/])(Users\\2)" + SEG, "gi");
const RX_STATE = new RegExp("(\\\\ProgramData\\\\FinCom\\\\state\\\\)" + SEG, "gi");
const RX_SHARE = /(^|[\s"'(=[])\\\\([^\\\s"'<>]+)(?=\\)/g;
// the bridge's port sentences: the holder between "used by " / "taken by " and "'s Tally", with "port N" before it
const RX_BY = /(\bport \d+[^.;!?\n]*?\b(?:used|taken) by )(?!another program|the TallyPrime of )([^\n]{1,64}?)(['’]s? Tally)/gi;
const RX_ON = /(\bport \d+[^.;!?\n]*?(?:[(]|\s))([^()\n]{1,64}?)(['’]s? Tally is on it)/gi;

const PcName = {
  memo: { k: null },
  all() { const m = new Map(); [TCloud.pane && TCloud.pane.devices, TLight.st.all, TLight.st.devs].forEach((l) => (l || []).forEach((d) => { if (d && d.id && (!m.has(d.id) || (!m.get(d.id).created_at && d.created_at))) m.set(d.id, d); })); return [...m.values()]; },
  // the computer's name a key was paired with (its name "HOST · login", fixed at pairing), else its beat's
  host(d) { const i = d.info || {}, n = String(d.name || "").split(" \u00b7 ")[0].trim(), b = Object.values(i.bridges || {}).find((x) => x && x.computer);
    return String((n && !/\s/.test(n) ? n : "") || i.computer || (i.beat || {}).computer || (b && b.computer) || "").trim().split(".")[0].toLowerCase(); },
  users(d) { const i = d.info || {}, bt = i.beat || {}; return [i.user, bt.windowsUser].concat(Object.values(i.bridges || {}).map((b) => b && (b.user || b.windowsUser)), String(d.name || "").split(" \u00b7 ").slice(1)).map((u) => String(u || "").trim()).filter(Boolean); },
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
    const pc = new Map(), byHost = new Map(), byBid = new Map(), known = new Map(), H = new Set();
    let n = 0;
    // (the keys whose computer is known number the computers first; a key not heard from yet only joins one by a bridge id
    // it shares, else takes no number: a new key never moves another's)
    const hosted = all.filter((d) => this.host(d)), rest = all.filter((d) => !this.host(d));
    hosted.concat(rest).forEach((d) => {
      const h = this.host(d), bs = this.bids(d), us = this.users(d);
      let g = bs.map((b) => byBid.get(b)).find(Boolean) || (h && byHost.get(h));
      if (!g) g = { n: h ? ++n : 0, keys: [], logins: [], hosts: [] };
      if (h && !byHost.has(h)) byHost.set(h, g);
      if (h && !g.hosts.includes(h)) g.hosts.push(h);
      bs.forEach((b) => { if (!byBid.has(b)) byBid.set(b, g); });
      g.keys.push(d.id); pc.set(d.id, g);
      if (d.id === here || bs.some((b) => loc.has(b))) H.add(d.id);
      us.forEach((u) => { const s = short(u); if (s && !g.logins.includes(s)) g.logins.push(s); known.set(lc(u), s); if (s) known.set(s, s); if (h && s) known.set(h + "\\" + s, s); });
    });
    const pc0 = new Map(all.map((d) => [d.id, pc.get(d.id)]));
    pc.clear(); pc0.forEach((g, id) => pc.set(id, g));
    const meS = short(me), go = pc.get(own), goHere = !!go && go.keys.some((x) => H.has(x));
    const word = (id) => { const g = pc.get(id); return !g ? "a computer" : H.has(id) ? "this computer" : !g.n ? "a new computer" : g === go && !goHere ? "your Tally computer" : "Computer " + g.n; };
    // one label, one unit (the filters' "one option a computer"): the first key of each
    const unit = (id) => (H.has(id) ? "h" : pc.has(id) ? "g" + (pc.get(id).n || id) : id), rep = new Map();
    all.forEach((d) => { const u = unit(d.id); if (!rep.has(u)) rep.set(u, d.id); });
    // the firm's logins in full forms (and HOST\login for each key's computer), longest first, matched whole
    const full = [...known.keys()].filter((u) => /[\\@]/.test(u)).sort((a, b) => b.length - a.length);
    const rxFull = full.length ? new RegExp("(?<![\\p{L}\\p{N}_.@\\\\-])(" + full.map((u) => esc(u) + (u.includes("@") ? "" : ANY)).join("|") + ")(?![\\p{L}\\p{N}_$@\\\\-])(?!\\.[\\p{L}\\p{N}])", "giu") : null;
    const names = [...known.keys()].filter((u) => u.length > 1).sort((a, b) => b.length - a.length);
    return Object.assign(m, { k, sig, word, pc, H, meS, unit, rep, known, rxFull, names, cache: new Map() });
  },
  label(id) { return this.get().word(id); },
  // the key a label stands for (one per computer, "this computer" apart): the filters' one option a computer
  rep(id) { const m = this.get(); return m.rep.get(m.unit(id)) || id; },
  // a computer named only by its name (a line's, an old record's): its label, else "a computer"
  ofHost(h) { const m = this.get(), k = String(h || "").trim().split(/[.\s]/)[0].toLowerCase(), d = k && this.all().find((x) => this.host(x) === k || (m.pc.get(x.id) || { hosts: [] }).hosts.includes(k)); return d ? m.word(d.id) : "a computer"; },
  // a login of a computer key: "your login", else "Windows login M" of its computer
  login(id, user) { const m = this.get(), u = short(user), g = m.pc.get(id); if (!u) return ""; if (u === m.meS) return "your login"; const i = g ? g.logins.indexOf(u) : -1; return i < 0 ? "another login" : "Windows login " + (i + 1); },
  // a holder the bridge's sentence bounds: "your login" for this person's own, else "another login"
  who(x) { return short(x) === this.get().meS && !!this.get().meS ? "your login" : "another login"; },
  isKnown(x) { return this.get().known.has(lc(x)); },
  scrub(t) {
    if (t == null) return "";
    t = String(t); if (!t || !/[\\/@]|tally|windows user|fincom|working for/i.test(t)) return t;
    const m = this.get(), c = m.cache.get(t); if (c !== undefined) return c;
    const who = (x) => this.who(x);
    let o = t
      .replace(RX_PATH, (x, p, s, u, a, b) => (NOT_PROFILE.test(a || b) ? x : p + s + u + "\u2026"))
      .replace(RX_STATE, (x, p) => p + "\u2026")
      .replace(RX_SHARE, "$1\\\\\u2026")
      .replace(RX_BY, (x, a, u, s) => a + (who(u) === "your login" ? "your" : "another login" + (/['\u2019]/.test(s[0]) ? s[0] : "\u2019") + "s") + s.slice(s.indexOf(" ")))
      .replace(RX_ON, (x, a, u, s) => a + (who(u) === "your login" ? "your" : "another login" + (/['\u2019]/.test(s[0]) ? s[0] : "\u2019") + "s") + s.slice(s.indexOf(" ")))
      .replace(/\b(taken by the TallyPrime of )([^\n]{1,64}?)(?=\. |\.$)/g, (x, a, u) => a + who(u))
      .replace(/\b(the TallyPrime of )([^\n]{1,64}?)(, another Windows user)/g, "$1another Windows user")
      .replace(/(taken by another program \([^,()\n]*, )([^()\n]{1,64})(\))/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(TallyPrime is running for: )([^\n]*?)(\.(?:\s|$))/g, (x, a, l, z) => a + l.split("; ").map((i) => { const r = /^(.*?)( \(port [^)]*\))?$/.exec(i); return /^session \d/.test(i) ? i : who(r[1]) + (r[2] || ""); }).join("; ") + z)
      .replace(/\b(the FinCom Bridge of )([^\n]{1,64}?)( on this computer)/g, (x, a, u, z) => (this.isKnown(u) || !/\s/.test(u) ? a + who(u) + z : x))
      .replace(/(another Windows user \()(?!\/)([^()\n]{1,64})(\))/g, (x, a, u, z) => a + who(u) + z)
      .replace(/\bFinComRec-[^\\/\n]{1,64}?\.log\b/g, "FinComRec-\u2026.log")
      .replace(/(\bis named for )([^\n]{1,64}?)( but )/g, (x, a, u, z) => a + who(u) + z)
      .replace(/(program of another Windows user \([^)\n]*\): )([^\n]{1,64})$/g, (x, a, u) => a + who(u))
      .replace(/(\bworking for )([^,;\n]{1,64}?)(, Windows session)/g, (x, a, u, z) => a + who(u) + z)
      .replace(/\bTally of (?!Windows session|another |your)([^;()\n,]{1,64})/g, (x, u) => {
        const v = u.trim(), k = m.names.find((n) => lc(v).startsWith(n) && !/[\p{L}\p{N}_]/u.test(v.charAt(n.length)));
        if (k) return "Tally of " + (who(k) === "your login" ? "yours" : "another login") + v.slice(k.length) + u.slice(u.trimEnd().length);
        return t === x && !/\s/.test(v) ? "Tally of " + (who(v) === "your login" ? "yours" : "another login") : x; });
    if (m.rxFull) o = o.replace(m.rxFull, (x) => who(x));
    if (m.cache.size > 5000) m.cache.clear();
    m.cache.set(t, o); return o;
  },
  // the sentences in a bridge's answer or a computer's beat (never its names, companies, paths kept for support, or
  // codes): scrubbed in place where they enter the page
  deep(x, d) {
    if (!x || typeof x !== "object" || (d || 0) > 6) return x;
    for (const k of Object.keys(x)) { const v = x[k]; if (typeof v === "string") { if (SENT.test(k)) x[k] = this.scrub(v); } else if (v && typeof v === "object") this.deep(v, (d || 0) + 1); }
    return x;
  },
};
const SENT = /^(say|fix|text|words|error|message|why|tallyWhy|tallyConnectSay|recorderWaitWords|detail|hint|note)$/;
// a bridge id refused (migration 54/140: "This computer key cannot use bridge <id>: it belongs to <computer · login>. Ask
// the firm's owner."): made again from the owning key (owner_device_id; else the key whose bridges hold the id), with its
// login. tried: the key that tried it (else this computer's): the bridge that tried is on that key's computer, so an owning
// key of the same computer is said so ("Windows login 2 on this computer"), never "another computer"
function pcRefused(bridge, owner, tried) {
  const P = PcName, m = P.get(), d = owner ? P.all().find((x) => x.id === owner) || { id: owner } : P.all().find((x) => x && x.info && x.info.bridges && x.info.bridges[bridge]);
  const u = d && d.info ? ((d.info.bridges || {})[bridge] || {}).user || P.users(d)[0] : "", l = u ? P.login(d.id, u) : "", w = d ? P.label(d.id) : "";
  const t = tried || [...(m.H || [])][0], one = !!d && !!m.pc.get(d.id) && m.pc.get(d.id) === m.pc.get(t), at = one ? (m.H && m.H.has(t) ? "this computer" : "the same computer") : w;
  return "This computer key cannot use bridge " + bridge + ": it belongs to " + (!d || at === "a computer" ? "another computer" : (l && l !== "another login" ? l : "a Windows login") + " on " + at) + ". Ask the firm\u2019s owner.";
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
