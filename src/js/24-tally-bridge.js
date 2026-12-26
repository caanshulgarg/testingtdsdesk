/* ================================================================== */
/* FinCom Bridge: live connection to TallyPrime on this computer       */
/* ================================================================== */
// bridge 2.5.31: FinCom leaves voucher numbers to Tally for the company: the bridge never numbers its vouchers
const vchNoMark = (co, vs) => co && co.vchNumbering === "tally" ? (vs || []).map(v => Object.assign({}, v, {noNumber: true})) : (vs || []);
const Bridge = {
  st: {state: "off", sessions: [], open: [], at: 0, error: ""},
  lastOpenKey: null,
  cfg(){ let c = {}; try { c = JSON.parse(lsGet("tdsdesk:bridge") || "{}"); } catch (e){} return Object.assign({url: "http://127.0.0.1:9100", key: "", follow: true}, c); },
  setCfg(p){ lsSet("tdsdesk:bridge", JSON.stringify(Object.assign(this.cfg(), p))); },
  blocked(){ return !!window.claude; },
  on(){ return !this.blocked() && !!this.cfg().key; },
  up(){ return this.st.state === "ok"; },
  pinQ(){ const pp = this.cfg().port; return pp ? "&port=" + pp : ""; },
  // FinCom Bridge 2.3.0: on a shared Windows server each Windows user's bridge takes its own port of 9100..9199 and
  // answers only programs of its own Windows user. Another user's program may listen on one of those ports and claim
  // anything, so a bridge is never taken on its word (the owner's condition of 05-Oct-2026): before the bridge key, a
  // pairing code or a computer key goes to a listener, it proves itself. FinCom sends a fresh random nonce to /ping?n=;
  // the bridge answers HMAC-SHA256(bridge key, nonce || bridge id || port), which FinCom checks with the key it holds;
  // not paired yet: HMAC-SHA256(pairing code, nonce || bridge id || port), given only while the bridge's pairing window is open. Review M2
  // of 2.3.0: a proof is never kept: the bridge proves itself again immediately before EVERY request that carries a secret
  // (each call carries the key; posting, /cloudlink; /pair goes only after its own pairProof), so a program that takes the
  // port after the bridge restarts gets nothing; an old proof (another nonce) never passes. A bridge that cannot prove itself (older than 2.3.0, or not a FinCom Bridge) is never sent a secret.
  PORTS: Array.from({length: 100}, (_, i) => 9100 + i),   // 9100..9199 (the owner's rule of 05-Oct-2026: no limit by number of bridges; was 9100..9119)
  proven: {},              // address -> when it proved itself with the key held
  localUrl(u){ const m = String(u || "").match(/^http:\/\/(127\.0\.0\.1|localhost):(\d+)\/*$/); return !!m && this.PORTS.includes(+m[2]); },
  urlPort(u){ const m = String(u || "").match(/^https?:\/\/[^/:]+:(\d+)/); return m ? +m[1] : 0; },
  nonce(){ const a = new Uint8Array(24); crypto.getRandomValues(a); return Array.from(a, x => x.toString(16).padStart(2, "0")).join(""); },
  async sha256(t){ return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(t)))), x => x.toString(16).padStart(2, "0")).join(""); },
  // 2.5.16: on sign-out this browser's key is forgotten by the bridge and here
  // next-fix-local-allow: which bridge it was is kept for this FinCom user only (a firm key: put aside with the copy for
  // another sign-in; Settings › bridgeOff clears it); words only, never this login's own bridge (app/src/lib/ownBridge.js keptOwn)
  forget(){ const c = this.cfg(); if (!c.key) return;
    if (c.bridgeId) lsSet(LocalOwner.P + "keptbridge", JSON.stringify({id: c.bridgeId, url: c.url, at: new Date(this.okAt || Date.now()).toISOString(), uid: LocalOwner.sessUid() || LocalOwner.cur().uid || ""}));
    this.call("/forget", {}, 3000).catch(() => {}).then(() => this.setCfg({key: ""})); },
  // next-fix-local-allow (review of round 0, H3): the browser may not reach 127.0.0.1 (Chrome 142+: "denied", or "prompt"
  // on a site not itself on this computer): that, never "not running", in plain words; "Show me how" (lib/toastNext.js)
  BLOCKED: "This browser may not reach FinCom Bridge yet. Allow this site to reach apps on this computer, then try again.",
  // (fix round 1 of the check run, low: own: a press to this computer's bridge (Bridge.call) gives the leave only where
  // FCOwn.blocked would, with this browser's own fact of a bridge here; a laptop with none: base's words)
  async cut(own){
    try {
      if (own && typeof FCOwn === "object" && FCOwn.ownKnown && !FCOwn.ownKnown()) return false;
      const q = n => navigator.permissions.query({name: n}).then(r => r.state, () => ""), v = (await q("loopback-network")) || (await q("local-network-access"));
      return v === "denied" || (v === "prompt" && (typeof FCOwn === "object" && FCOwn.pub ? FCOwn.pub() : !/^(localhost|127\.)/.test(location.hostname)));
    } catch (e){ return false; }
  },
  // review of round 1 (F4, F5): one test where a press gives up for want of this computer's bridge. Review of round 4: it
  // is FCOwn.blocked alone (app/src/lib/ownBridge.js: also this browser's own facts, whether or not the cloud lists it)
  leaveOff(){ try { const F = window.FCOwn; return !!F && !!F.blocked && F.blocked(); } catch (e){ return false; } },
  leaveSay(){ const v = this.leaveOff(); if (v) toast(this.BLOCKED); return v; },
  // review of round 2 (1): the ONE wording of a press that could not reach this computer's bridge: the browser's leave when
  // that is the cause (Bridge.call's bridge_blocked, or leaveOff), else the caller's words (or the error's); no caller words
  // it itself (tests/run_bridge_sweep.js)
  // review of round 5 (states 2): a press that found no proven bridge: "did not prove itself" only for a key held here
  noProof(){ return this.say(null, this.cfg().key ? "FinCom Bridge on this computer did not prove itself, so nothing was sent to it. Connect it again from the Tally page." : "Connect FinCom Bridge first: see the Tally page."); },
  say(e, words){ return (e && e.code === "bridge_blocked") || this.leaveOff() ? this.BLOCKED : words != null ? words : String((e && e.message) || e || ""); },
  async hmac(secret, msg){
    const enc = new TextEncoder(), k = await crypto.subtle.importKey("raw", enc.encode(String(secret)), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
    return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg))), x => x.toString(16).padStart(2, "0")).join("");
  },
  // /ping?n= at an address (nothing secret is sent), with whether it proved itself: key -> proven (the key's proof, bound
  // to its id and this port); code -> pairProven (the pairing code's proof, bound to its id and this port as well)
  // slow(): called when the address did not answer within ms (Bridge.scan asks it again with longer)
  async probeUrl(base, ms, key, code, slow){
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 1500), n = this.nonce(), port = this.urlPort(base);
    try {
      const r = await fetch(base.replace(/\/+$/, "") + "/ping?n=" + n, {cache: "no-store", signal: ctl.signal});
      const j = await r.json().catch(() => null);
      if (!j || j.ok === false) return null;
      if (!this.everSeen()) lsSet("tdsdesk:bridgeseen", "1");
      const o = Object.assign({port, url: base.replace(/\/+$/, "")}, j, {proven: false, pairProven: false});
      if (key && typeof j.proof === "string" && typeof j.bridgeId === "string" && Number(j.port) === port) o.proven = j.proof === await this.hmac(key, n + j.bridgeId + port);
      // FinCom Bridge 2.5.16: one key per browser; the bridge proves itself over this key's SHA-256
      if (key && !o.proven && Array.isArray(j.proofs) && j.proofs.length && typeof j.bridgeId === "string" && Number(j.port) === port) { const h = await this.sha256(key), want = await this.hmac(h, n + j.bridgeId + port); o.proven = j.proofs.includes(want); }
      // review M1 of 2.3.0: the pairing code's proof is bound to the bridge's id and this port too
      // FinCom Bridge 2.4.7: code may be "<6 digits>-<the window's 32-hex secret>" (FinCom opened by the bridge): the
      // bridge proves the secret (pairProofS); a 2.4.7 bridge gives no proof over the 6 digits (an offline test for
      // them), so a typed code is checked by SPAKE2 in pair() (o.spake: a 2.4.7 bridge with its window open)
      const pc = /^(\d{6})(?:-([0-9a-f]{32}))?$/.exec(String(code || "").trim()), digits = pc ? pc[1] : String(code || "").trim();
      if (code && pc && pc[2] && typeof j.pairProofS === "string" && typeof j.bridgeId === "string" && Number(j.port) === port && j.pairProofS === await this.hmac(pc[2], n + j.bridgeId + port)) { o.pairProven = true; o.pairBy = "secret"; }
      else if (code && typeof j.pairProof === "string" && typeof j.bridgeId === "string" && Number(j.port) === port) o.pairProven = j.pairProof === await this.hmac(digits, n + j.bridgeId + port);
      if (code && pc && !o.pairProven && j.pairV === 2 && j.pairWindow === true && typeof j.bridgeId === "string" && Number(j.port) === port && /^[0-9a-f]{32}$/.test(String(j.pairSalt || ""))) o.spake = true;
      return o;
    } catch (e){ if (slow && ctl.signal.aborted) slow(); return null; } finally { clearTimeout(t); }
  },
  // ux wave 1: has a FinCom Bridge ever answered in this browser (or been paired here)? Until one has, the Tally page's
  // watch looks rarely (app/src/lib/ownBridge.js quietLook)
  everSeen(){ return !!this.cfg().key || lsGet("tdsdesk:bridgeseen") === "1"; },
  async probe(port, ms, key, code, slow){ return this.probeUrl("http://127.0.0.1:" + port, ms, key, code, slow); },
  // this user's bridge among 9100..9199: only one that proves itself (with the key held, or with the pairing code given);
  // among those the one paired with (its id), else the bridge linked to the signed-in member, else the first
  async find(code){
    const c = this.cfg();
    if (!this.localUrl(c.url)) return null;
    // speed (11-Nov-2026): the last good port first; this login's bridge proven there (no pairing code): the other 99 not
    // asked. Else the range, at most RANGE_AT_ONCE at a time (100 pings at once on every look before)
    const at = this.urlPort(c.url);
    let one = !code && c.key && at ? await this.probe(at, 1500, c.key) : null;
    // bridge 2.5.16: then the port FinCom's cloud heard from this member's own bridge (its beat), before the range
    const cp = !code && c.key && !(one && one.proven && one.sameSession === true) && typeof TCloud === "object" && TCloud.myBridgePort ? TCloud.myBridgePort() : 0;
    if (cp && cp !== at) one = await this.probe(cp, 1500, c.key);
    // next-speed-2 (the speed plan, #6): pairing within a minute of a look asks only the ports that answered it; nothing
    // usable among them: the whole range, as before
    const usable = b => (code ? (b.pairProven || b.spake) : b.proven) && b.sameSession !== false;
    const ans = this.answered, reuse = code && ans && Date.now() - ans.at < 60000 && ans.ports.length ? ans.ports : null;
    let found = one && one.proven && one.sameSession === true ? [one] : reuse ? await this.scan(reuse, c.key, code) : null;
    if (!found || !found.some(usable)) found = await this.scan(this.PORTS, c.key, code);
    // bridge 2.5.3: one answering sameSession false runs for another Windows session (never this browser's); true: this one's
    const ok = found.filter(usable);
    const linked = typeof TCloud === "object" && TCloud.myBridge ? TCloud.myBridge() : "";
    const pick = ok.find(b => b.sameSession === true) || (c.bridgeId && ok.find(b => b.bridgeId === c.bridgeId)) || (linked && ok.find(b => b.bridgeId === linked)) || ok[0] || null;
    this.foundAt = Date.now();
    this.lastFound = found;
    // FinCom Bridge 2.4.7: every bridge of this user with its window open, the likeliest first (pair() tries each)
    const brief = (b) => ({url: b.url, bridgeId: b.bridgeId || "", port: b.port, pairProven: !!b.pairProven, pairBy: b.pairBy || "", spake: !!b.spake, pairSalt: b.pairSalt || ""});
    this.lastOk = pick ? [pick].concat(ok.filter(b => b !== pick)).map(brief) : [];
    if (pick && !code) this.proven[pick.url] = Date.now();
    return pick ? brief(pick) : null;
  },
  RANGE_AT_ONCE: 16,
  // next-speed-2 (the speed plan, #6): the ports in rounds of RANGE_AT_ONCE, 700 ms a port; this login's own bridge (proved
  // with the key, sameSession true) ends the look: no further port is asked, the ones already asked are waited for (250 ms
  // at most: a port holding the line does not hold the look), and the lowest port among them wins (two own bridges of one login: the same pick as when every port was asked in order). A port that did not answer in
  // time is asked once more, all of them together, with 2.5 s (a busy bridge; was one round of 1.5 s a port). What
  // answered, by port; the ports that answered are kept a minute for pairing (find)
  FAST_MS: 700, SLOW_MS: 2500,
  async scan(ports, key, code){
    const found = [], slow = [], own = b => !code && b && b.proven && b.sameSession === true;
    const pass = (ps, ms, at) => new Promise(done => {
      let i = 0, live = 0, over = false, stop = false;
      const end = () => { if (!over){ over = true; done(); } };
      const next = () => {
        if (over) return;
        if (stop || i >= ps.length){ if (!live) end(); return; }
        const p = ps[i++]; live++;
        Promise.resolve().then(() => this.probe(p, ms, key, code, () => slow.push(p))).catch(() => null)
          .then(b => { live--; if (b && !over){ found.push(b); if (own(b) && !stop){ stop = true; setTimeout(end, 250); } } next(); });
      };
      for (let k = 0; k < Math.min(at, ps.length); k++) next();
      if (!ps.length) end();
    });
    await pass(ports, this.FAST_MS, this.RANGE_AT_ONCE);
    if (slow.length && !found.some(own)){ const again = slow.splice(0); await pass(again, this.SLOW_MS, again.length); }
    if (ports === this.PORTS) this.answered = {at: Date.now(), ports: found.map(b => b.port)};
    return found.sort((a, b) => a.port - b.port);
  },
  async capped(xs, n, f){
    const out = new Array(xs.length); let i = 0;
    await Promise.all(Array.from({length: Math.min(n, xs.length)}, async () => { while (i < xs.length){ const k = i++; out[k] = await Promise.resolve().then(() => f(xs[k])).catch(() => null); } }));
    return out;
  },
  // the bridge did not answer, did not prove itself, or is another Windows user's: looked for once (at most every 15 s;
  // speed, 11-Nov-2026: while no bridge is found, the wait doubles up to 5 minutes, back to 15 s once one is)
  missed: 0,
  async refind(){
    if (this.foundAt && Date.now() - this.foundAt < Math.min(300000, 15000 * Math.pow(2, this.missed || 0))) return false;
    const f = await this.find();
    this.missed = f ? 0 : Math.min(5, (this.missed || 0) + 1);
    if (!f || f.url === this.cfg().url.replace(/\/+$/, "")) return false;
    this.setCfg({url: f.url, bridgeId: f.bridgeId || this.cfg().bridgeId || ""});
    return true;
  },
  // before anything secret goes to the bridge's address: proved there now, with a fresh nonce (review M2 of 2.3.0: no
  // proof is kept for later; this.proven only says when it last proved itself)
  async ensureProven(){
    const c = this.cfg(), u = c.url.replace(/\/+$/, "");
    const o = c.key ? await this.probeUrl(u, 4000, c.key) : null;
    if (o && o.proven){ this.proven[u] = Date.now(); if (o.bridgeId && o.bridgeId !== c.bridgeId) this.setCfg({bridgeId: o.bridgeId}); return true; }
    delete this.proven[u];
    this.lastProbe = o;
    return false;
  },
  async call(path, body, ms, again){
    // the owner's condition: no key, no posting, no computer key before the bridge at this address proved itself
    if (!(await this.ensureProven())){
      const other = this.lastProbe && this.lastProbe.yours === false;
      if (!this.lastProbe && (this.leaveOff() || await this.cut(true))) throw {code: "bridge_blocked", message: this.BLOCKED};
      if (!again && await this.refind()) return this.call(path, body, ms, true);
      if (other) throw {code: "bridge_other_user", message: "The FinCom Bridge at " + this.cfg().url + " is another Windows user's on this computer, and FinCom did not find yours on ports 9100\u20139199. Install FinCom Bridge for your own Windows user (the setup, \u201cJust for me\u201d)."};
      throw {code: this.lastProbe ? "bridge_unproven" : "bridge_down", message: this.lastProbe
        ? "The program answering at " + this.cfg().url + " did not prove it is your FinCom Bridge, so nothing was sent to it. Install FinCom Bridge 2.3.0 or later for your Windows user, then connect again (right-click the FinCom Bridge icon \u2192 Connect FinCom on this computer\u2026)."
        : "FinCom Bridge is not running on this computer (" + this.cfg().url + "). Check the FinCom Bridge icon near the clock (right-click \u2192 Test connection)."};
    }
    const c = this.cfg();
    if (c.port){ if (body && typeof body === "object" && !Array.isArray(body)) body = Object.assign({port: c.port}, body); }
    // writes to Tally go into the firm's audit trail (who, which company, how many)
    if (body && /^\/(unpost|import|jobs)$/.test(path.split("?")[0]) && typeof auditEvent === "function"){
      const n = Array.isArray(body.items) ? body.items.length : Array.isArray(body.vouchers) ? body.vouchers.length : 1;
      auditEvent("tally." + path.split("?")[0].slice(1), (body.company || "") + " \u00b7 " + n + (body.guid ? " \u00b7 " + body.guid : "") + (body.vchNumber ? " \u00b7 no. " + body.vchNumber : ""), S.coId || "");
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 120000);
    let r;
    try {
      r = await fetch(c.url.replace(/\/+$/, "") + path, {method: body ? "POST" : "GET", headers: Object.assign({"X-Bridge-Key": c.key}, body ? {"Content-Type": "application/json"} : {}), body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: "no-store"});
    } catch (e){
      delete this.proven[c.url.replace(/\/+$/, "")];
      if (e && e.name !== "AbortError" && (this.leaveOff() || await this.cut(true))) throw {code: "bridge_blocked", message: this.BLOCKED};
      if (!again && e && e.name !== "AbortError" && await this.refind()) return this.call(path, body, ms, true);
      throw {code: "bridge_down", message: e && e.name === "AbortError" ? "FinCom Bridge did not answer in time. Check the FinCom Bridge icon near the clock (right-click \u2192 Test connection)." : "FinCom Bridge is not running on this computer (" + c.url + "). Check the FinCom Bridge icon near the clock (right-click \u2192 Test connection)."};
    } finally { clearTimeout(timer); }
    let j = null;
    try { j = await r.json(); } catch (e){ j = null; }
    if (r.status === 403 && j && j.notYours){
      delete this.proven[c.url.replace(/\/+$/, "")];
      if (!again && await this.refind()) return this.call(path, body, ms, true);
      throw {code: "bridge_other_user", message: "The FinCom Bridge at " + c.url + " is another Windows user's on this computer, and FinCom did not find yours on ports 9100\u20139199. Install FinCom Bridge for your own Windows user (the setup, \u201cJust for me\u201d)."};
    }
    // next-fix-no-names: the bridge's own sentences lose another person's login and the computer's name where they enter
    // the page (app/src/lib/pcName.js PcName.scrub / deep); the data it reads from Tally and Tally's words are left as they are
    // next-fix-bridge-rekey (review): the bridge's own word that it did not take what it was given (FinCom Bridge 2.5.28's
    // /cloudlink: notTaken) is carried, so the page tells it from any other failure (5xx, not JSON, no answer)
    if (!r.ok || !j || j.ok === false) throw Object.assign({code: r.status === 401 ? "bridge_key" : "bridge", message: PcName.scrub((j && (j.error || j.message)) || ("The bridge answered with error " + r.status + "."), path, true)}, j && j.notTaken === true ? {notTaken: true} : {});
    if (!/^\/(ledger|vouchers|logtail|fvu)/.test(path)) PcName.deep(j, 0, path, true);
    return j;
  },
  // fresh: a person's action (opening FinCom, posting, connecting) may ask Tally which companies are open. The minute
  // checks do not: the bridge answers them without asking Tally (1.14.0)
  async refresh(fresh = true){
    if (!this.on()){ this.st = {state: "off", sessions: [], open: [], at: Date.now(), error: ""}; return this.st; }
    try {
      const j = await this.call("/status" + (fresh ? "?fresh=1" : ""), null, 15000);
      j.sessions = [].concat(j.sessions || []).map(se => Object.assign({}, se, {companies: [].concat(se.companies || [])}));
      const pin = num(this.cfg().port);
      const usable = (j.sessions || []).filter(s => !s.skipped && s.ok && (!pin || s.port === pin));
      const open = [];
      usable.forEach(s => (s.companies || []).forEach(c => open.push({name: c.name, port: s.port, mine: s.mine, from: c.from, to: c.to, gstin: String(c.gstin || "").toUpperCase(), pan: String(c.pan || "").toUpperCase()})));
      // the same company in two Tally sessions that cannot be told apart: do not use either until one is chosen
      const names = {};
      open.forEach(o => { names[o.name] = (names[o.name] || 0) + 1; });
      const clash = !pin && Object.keys(names).filter(n => names[n] > 1 && !(open.filter(o => o.name === n && o.mine === true).length === 1));
      this.st = {state: "ok", sessions: j.sessions || [], open: open.filter(o => !(clash && clash.includes(o.name)) || o.mine === true), clash: clash || [], caps: [].concat(j.caps || []), at: Date.now(), error: "",
        version: j.version, allowImport: j.allowImport !== false, mode: j.mode || "", user: j.user || "", mySession: j.mySession, jobs: [].concat(j.jobs || []),
        stuck: j.tallyStuck || null, tallyUp: usable.length > 0, pinMissing: !!pin && !(j.sessions || []).some(s => s.port === pin && s.ok && !s.skipped),
        // go-bridge: Tally open / busy / closed (a busy Tally is open, only slow); bridge 1.15.0: busy when it says Tally is stuck
        tallyState: (j.tally && j.tally.state) || (usable.length ? (j.tallyStuck ? "busy" : "open") : "closed"), busySince: (j.tally && j.tally.since) || (j.tallyStuck && j.tallyStuck.since) || "",
        beat: j.beat || null, computer: j.computer || "", paused: !!j.paused,
        // bridge 2.5.3: why none of this user's Tallys answers, Tally's connection switched on, this browser's session
        tallyWhy: j.tallyWhy || "", tallyConnectSay: j.tallyConnectSay || "", sameSession: j.sameSession};
      if (!this.st.tallyUp || this.st.pinMissing){ if (!this.diag || Date.now() - this.diag.at > 30000) await this.diagnose(); }
      else this.diag = null;
      this.misses = 0; this.okAt = Date.now();
    } catch (e){
      // a bridge busy with Tally (1.15.0 answers one request at a time) is not a lost bridge: it stays connected,
      // "reconnecting", and is asked again every 15 s; offline only when it has not answered for two minutes (about
      // three missed heartbeats), or never while this tab is posting through it
      this.misses = (this.misses || 0) + 1;
      const was = this.st && this.st.state === "ok" && Date.now() - (this.okAt || this.st.at || 0) < 120000;
      if (e.code !== "bridge_key" && this.st && this.st.state === "ok" && (was || this.posting)){
        this.st = Object.assign({}, this.st, {shaky: true, error: e.message});
        clearTimeout(this.again); this.again = setTimeout(() => { if (typeof bridgeTick === "function") bridgeTick(false); }, this.misses === 1 ? 8000 : 15000);
      } else this.st = {state: e.code === "bridge_key" ? "key" : "down", sessions: [], open: [], at: Date.now(), error: e.message};
    }
    if (this.st.state === "ok" && !this.misses) this.st.shaky = false;
    return this.st;
  },
  diag: null,
  async diagnose(){
    try {
      const d = await this.call("/diagnose", null, 20000);
      d.findings = [].concat(d.findings || []); d.tallies = [].concat(d.tallies || []).map(t => Object.assign({}, t, {ports: [].concat(t.ports == null ? [] : t.ports)}));
      this.diag = Object.assign({at: Date.now()}, d);
    }
    catch (e){ this.diag = {at: Date.now(), error: e.message, findings: []}; }
    return this.diag;
  },
  // Post masters and vouchers to Tally. Bridge 1.12 and later: handed over as a job, which the bridge posts on its own
  // (in batches, one writer per Tally, checked in Tally before anything is sent again); FinCom follows its progress and
  // rides out a bridge or network that stops answering for a while. An older bridge: the one long request as before.
  // Returns {results: [{id, ok, message, ...}]} for every item sent, whatever happened.
  async post(payload, onProgress, onChecked, opt){
    // (a posting's progress keeps it from being let go as stopped: PostRun.refuse)
    if (onProgress){ const f = onProgress; onProgress = function (){ if (typeof PostRun === "object") PostRun.seen = Date.now(); return f.apply(this, arguments); }; }
    // (review 8, L3) called from a posting run's step (PostRun.cur at the call, or opt.inRun: + New's run): the run's
    const inRun = !!(opt && opt.inRun) || (typeof PostRun === "object" && !!PostRun.cur);
    // console phase 1b: a paused firm or a company FinCom switched off posts nothing (src/js/99; the database refuses it too)
    // (23-Nov-2026) the cloud not read: an entry already in a posting still going keeps that posting's words (postLiveSay)
    const hold = (why, r) => ({ok: true, company: payload.company, results: [].concat(payload.masters || [], payload.vouchers || []).map(x => ({id: x.id, ok: false, held: true, message: why === LINK_UNREAD && postLiveSay(payload.client || (CO() || {}).id, x.id) || why})).concat(r || [])});
    { const why = typeof FirmGate === "object" ? FirmGate.why(payload.client || (S.view === "company" ? S.coId : "")) : "";
      if (why) return hold(why); }
    const coP = (payload.client && S.companies[payload.client]) || (typeof CO === "function" ? CO() : null);
    // zoho-books (13-Oct-2026): a client whose books come from Zoho Books posts there (src/js/74), not to a Tally company
    if (typeof ZohoB === "object" && coP && ZohoB.on() && !ZohoB.st.data) { try { await ZohoB.load(); } catch (e){} }
    const viaZoho = typeof ZohoB === "object" && ZohoB.isZoho(coP);
    // 02-Oct-2026: only into the Tally company chosen for this client (Client setup → Tally); the cloud refuses the same
    if (!viaZoho && coP && typeof postToFromLink === "function") await postToFromLink(coP);
    const notAllowed = viaZoho ? "" : postToProblem(coP, payload.company);
    if (notAllowed) return {ok: true, company: payload.company, notAllowed: true, results: [].concat(payload.masters || [], payload.vouchers || []).map(x => ({id: x.id, ok: false, notAllowed: true, message: notAllowed}))};
    // B11: every posting goes through the queue in FinCom's cloud when the client is linked there, also with the bridge
    // on this computer (the main bridge takes it from the queue; the live connection wakes it), so every posting is in one
    // list. Straight to the bridge only when the cloud is not there for this client; then recorded in the cloud afterwards
    const cloudOn = !viaZoho && !!coP && typeof TCloud === "object" && TCloud.on();
    if (cloudOn && !(TCloud.st[coP.id] && TCloud.st[coP.id].books)){ try { await TCloud.status(coP.id); } catch (e){} }
    const viaCloud = cloudOn && TCloud.has(coP.id);
    // 19-Nov-2026 (the owner's rule): straight to the bridge only with the linked company's GUID and a bridge that
    // checks it, else nothing is sent (asked before the closed-period question and any new ledger's confirm; asked again
    // right before the write)
    // (the final review: every entry without a proper date, or dated before the books begin: answered here first, nothing
    // sent and nothing asked; a posting with any other entry keeps the order below)
    const dateWhy = it => { const open = (this.st.open || []).find(o => o.name === payload.company), booksFrom = open && /^\d{8}$/.test(String(open.from || "")) ? String(open.from) : "";
      const why = voucherDateProblem(it.xml), d = (String(it.xml || "").match(/^\s*<VOUCHER\b[\s\S]*?<DATE>(\d{8})<\/DATE>/) || [])[1];
      return why || (d && booksFrom && d < booksFrom ? "Dated " + fmtDate(tallyDate(d)) + ", before " + payload.company + "'s books begin (" + fmtDate(tallyDate(booksFrom)) + "), so it was not sent. Open the company that holds this period in Tally." : ""); };
    { const all = [].concat(payload.masters || [], payload.vouchers || []);
      if (all.length && all.every(dateWhy)) return {ok: true, company: payload.company, results: all.map(it => ({id: it.id, ok: false, message: dateWhy(it)}))}; }
    const lg = viaZoho || viaCloud ? {} : await linkGuid(coP, payload.company);
    if (!viaZoho && !viaCloud && !lg.guid) return hold(lg.why);
    // nothing without a proper date, or dated before the company's books begin, ever goes to Tally: it is answered here
    const refused = [];
    // entries dated in a closed period: the user is asked, and those held back are answered here
    if (typeof ClosedP === "object" && (payload.vouchers || []).length){
      const held = await ClosedP.gate(payload, coP);
      if (held.length){
        const ids = new Set(held.map(h => h.id));
        held.forEach(h => refused.push({id: h.id, ok: false, message: h.message, held: true}));
        payload = Object.assign({}, payload, {vouchers: payload.vouchers.filter(v => !ids.has(v.id))});
      }
    }
    const keep = list => [].concat(list || []).filter(it => {
      const why = dateWhy(it);
      if (why) refused.push({id: it.id, ok: false, message: why});
      return !why;
    });
    payload = Object.assign({}, payload, {masters: keep(payload.masters), vouchers: keep(payload.vouchers)});
    // (next-no-exceptions) each master an entry names, in FinCom's copy: Tally's exact name, a missing ledger created first
    if (!viaZoho && typeof FCPreSend == "function") payload = await FCPreSend(payload, coP, refused);
    if (!viaZoho && typeof FCZeroExc == "function") payload = await FCZeroExc(payload, coP, refused, viaCloud);
    // (next-accuracy-checks) GST rate and heads, TDS, a supplier's bill again: held ones asked once (app/src/lib/accCheck.js)
    if (!viaZoho && typeof FCAccCheck == "function") payload = await FCAccCheck(payload, coP, refused);
    if (!payload.masters.length && !payload.vouchers.length) return {ok: true, company: payload.company, results: refused};
    // review of 02-Oct-2026 (B9): a ledger Tally already has is never sent as a master; a new one is asked about first,
    // and nothing is sent until it is confirmed
    if (typeof PostGate === "object" && (payload.masters || []).length){
      const g = await PostGate.masters(payload, coP);
      if (g.cancelled) throw {code: "cancelled", message: "Nothing was sent to Tally: the new ledger" + ((payload.masters || []).length === 1 ? " was" : "s were") + " not confirmed."};
      refused.push(...g.results);
      payload = Object.assign({}, payload, {masters: g.masters});
      if (!payload.masters.length && !payload.vouchers.length) return {ok: true, company: payload.company, results: refused};
    }
    const words = o => { [].concat(o.results || []).forEach(x => { if (x && x.ok && postAltered(x)) x.altered = Math.max(1, num(x.altered)); if (x) x.word = postWord(x); }); return o; };
    if (viaZoho){ const outZ = await ZohoB.post(coP, payload, onProgress); outZ.results = [].concat(outZ.results || []).concat(refused); return words(outZ); }
    if (viaCloud){
      // ux wave 2: the posting bridge not heard for 3 minutes: said, Post anyway or not (app/src/lib/bridgeOff.js)
      if (typeof FCOffAsk === "function" && !(await FCOffAsk(coP))) throw {code: "cancelled", message: "Not posted: FinCom Bridge is off. Nothing was queued."};
      const outC = await CloudPost.run(coP.id, payload, onProgress, onChecked ? chk => { words(chk); onChecked(chk); } : onChecked, {inRun, target: payload.target});
      outC.results = [].concat(outC.results || []).concat(refused);
      return words(outC);
    }
    { const again = await linkGuid(coP, payload.company); if (again.guid !== lg.guid) return hold(again.why || LINK_CHANGED, refused); }
    payload = Object.assign({}, payload, {guid: lg.guid, vouchers: vchNoMark(coP, payload.vouchers)});
    let out = null;
    const after = onChecked || cloudOn ? chk => { words(chk); if (out && cloudOn && typeof PostRecord === "object") PostRecord.save(coP, payload, {recId: out.recId, company: out.company, results: [].concat(chk.results || []).concat(refused)}); if (onChecked) onChecked(chk); } : onChecked;
    out = await this.postChecked(payload, onProgress, after);
    out.results = [].concat(out.results || []).concat(refused);
    words(out);
    // 30-Oct-2026 (Fingate): the record of a posting made straight to the bridge, said when it could not be kept
    if (cloudOn && typeof PostRecord === "object"){ out.recorded = await PostRecord.save(coP, payload, out); if (out.recorded === false) out.recordWhy = PostRecord.why || ""; }
    return out;
  },
  async postChecked(payload, onProgress, onChecked){
    const jobs = bridgeVer(this.st.version) >= bridgeVer("1.12.0");
    if (!jobs) return this.call("/import", payload, 600000);
    const jobId = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
    const ids = [].concat(payload.masters || [], payload.vouchers || []).map(x => x.id);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    let told = "";
    const tell = (j, extra) => { const pj = Object.assign({done: 0, total: ids.length}, j || {}, extra || {}); const k = pj.done + "|" + pj.message; if (k === told) return; told = k; try { onProgress && onProgress(pj); } catch (e){} };
    this.posting = {id: jobId, at: Date.now()};
    try { lsSet("tdsdesk:bridgejob", JSON.stringify({id: jobId, at: Date.now(), company: payload.company, n: ids.length})); } catch (e){}
    let j = null;
    // hand it over; a request lost on the way is sent again with the same job number, so it can never start twice
    for (let a = 0; !j; a++){
      try { j = await this.call("/jobs", Object.assign({jobId}, payload), 20000); }
      catch (e){ if (a >= 5 || e.code === "bridge_key" || e.code === "bridge_blocked" || (e.code === "bridge" && !/in time|not running/.test(e.message))) { this.posting = null; throw e; } tell(null, {message: "Handing the entries to the bridge\u2026 (try " + (a + 2) + ")"}); await sleep(1500 * (a + 1)); }
    }
    let quietSince = 0, resumed = 0, lost = 0;
    while (!["done", "failed", "cancelled"].includes(j.status)){
      if (j.status === "interrupted"){
        if (resumed++ >= 3) break;
        tell(j, {message: "The posting stopped part-way; resuming it (nothing already in Tally is sent again)\u2026"});
        try { j = await this.call("/jobs/resume", {id: jobId}, 20000); } catch (e){ await sleep(3000); }
        continue;
      }
      tell(j);
      await sleep(quietSince ? 3000 : 700);
      try { j = await this.call("/jobs?id=" + encodeURIComponent(jobId), null, 15000); quietSince = 0; lost = 0; }
      catch (e){
        // 26-Oct-2026 (ITSEasy, job 3cca4219): "No such job" can be one read of progress.json while the bridge rewrites it
        // between two requests; taken as lost only when it says so for ~20 s, so the last batch's answer is not dropped
        if (e.code === "bridge" && /No such job/.test(e.message)){
          if (++lost < 8){ await sleep(2500); continue; }
          j = {status: "failed", message: "The bridge lost this posting. Press Post again: entries already in Tally are recognised and not sent twice.", results: j.results || []}; break;
        }
        quietSince = quietSince || Date.now();
        const s = Math.round((Date.now() - quietSince) / 1000);
        tell(j, {message: this.say(e, "The bridge is not answering (" + s + "s); the posting carries on there. Waiting\u2026")});
        if (Date.now() - quietSince > 15 * 60000){ j = Object.assign({}, j, {status: "failed", message: "The bridge did not answer for 15 minutes. The posting may have finished: press Post again. Entries already in Tally are recognised and not sent twice."}); break; }
      }
    }
    this.posting = null;
    // every item gets a result: the ones the job did not reach are refused with the job's reason
    const why = j.status === "done" ? "Not posted." : (j.message || "The posting stopped.");
    // an entry the job's answer does not name carries the job, so its record on the bridge can settle it later (bankSentHeal)
    const resultsOf = jj => { const got = new Map([].concat(jj.results || []).map(r => [r.id, r])); return ids.map(id => got.get(id) || {id, ok: false, message: why, jobId, notAnswered: true}); };
    const results = resultsOf(j);
    if (j.checking){
      // the entries are in Tally; the bridge now reads them back once. FinCom carries on and is told when that is done.
      results.forEach(r => { if (r.ok && r.verified == null) r.pendingCheck = true; });
      this.followCheck(jobId, resultsOf, onChecked);
    } else { try { lsDel("tdsdesk:bridgejob"); } catch (e){} }
    return {ok: true, company: j.company || payload.company, port: j.port, results, checking: !!j.checking, job: {id: jobId, status: j.status, message: j.message}};
  },
  async followCheck(jobId, resultsOf, onChecked){
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const t0 = Date.now();
    for (let n = 0; Date.now() - t0 < 30 * 60000; n++){
      await sleep(n < 10 ? 1500 : 4000);
      let j;
      try { j = await this.call("/jobs?id=" + encodeURIComponent(jobId), null, 15000); } catch (e){ continue; }
      if (j.checking) continue;
      try { lsDel("tdsdesk:bridgejob"); } catch (e){}
      try { onChecked && onChecked({results: resultsOf(j), checkFailed: !!j.checkFailed}); } catch (e){}
      return;
    }
  },
  // ask the bridge on this computer for its key, with the 6-digit code FinCom Bridge shows (tray icon → Connect FinCom on this computer…)
  // (bridge 1.11: only for a few minutes after it starts, once, and never for another web page)
  // pairing: only with a bridge that proves it shows this code now (its pairing window open), on this address or found
  // on 9100..9199; the code goes to it only then, and the key it hands over must prove itself before it is kept
  // opts.auto: FinCom opened by the bridge (#pair=): only a bridge that proved it holds the address's secret (or, before
  // 2.4.7, shows the code) is used; never a SPAKE2 run, which would use up one of a bridge's tries with nobody typing
  async pair(code, opts){
    code = String(code || "").trim();
    const auto = !!(opts && opts.auto);
    const pc = /^(\d{6})(?:-([0-9a-f]{32}))?$/.exec(code), digits = pc ? pc[1] : code, secret = pc && pc[2] ? pc[2] : "";
    const c = this.cfg(), usable = (b) => b && (b.pairProven || (!auto && b.spake));
    let base = c.url.replace(/\/+$/, ""), hit = await this.probeUrl(base, 2500, "", code), cands = usable(hit) ? [hit] : [];
    if (!(hit && hit.pairProven) && this.localUrl(base)){
      this.foundAt = 0; const f = await this.find(code);
      // the configured bridge keeps its place first for the one SPAKE2 run unless another proves the code
      if (f) cands = (usable(hit) ? [hit] : []).concat((this.lastOk || [f]).filter(b => usable(b) && !(hit && b.url === hit.url)));
    }
    const proven = cands.find(b => b.pairProven);
    // one SPAKE2 run per code typed, with the likeliest bridge (each run is one guess for whoever answers it)
    cands = proven ? [proven] : cands.slice(0, 1);
    if (!cands.length){
      const any = (this.lastFound || []).length || hit;
      // (review of round 1, F3: nothing answered because the browser may not reach this computer: that, never "not running")
      if (!any && await this.cut()) throw {code: "bridge_blocked", message: this.BLOCKED};
      // a 2.4.7 bridge in its window that does not prove the address's secret: the link ran out (older bridges: as before)
      if (auto && [hit].concat(this.lastFound || []).some(b => b && b.pairV === 2)) throw {code: "pair", closed: true, message: "This link from FinCom Bridge has run out (a newer one was opened, or the bridge started again). Right-click the FinCom icon near the clock \u203a Connect FinCom on this computer\u2026 again."};
      throw {code: any ? "pair" : "bridge_down", message: any
        ? "No FinCom Bridge on this computer proved it shows that code, so it was not sent. Check the code in the FinCom Bridge window (it works for 15 minutes); a bridge older than 2.3.0 must be updated first."
        : "FinCom Bridge is not running on this computer yet. Install FinCom Bridge from the Tally page."};
    }
    let q = "", spake = false, last = null;
    for (const b of cands){
      base = b.url;
      if (b.pairProven){ q = "code=" + encodeURIComponent(b.pairBy === "secret" ? secret : digits); break; }
      // FinCom Bridge 2.4.7: SPAKE2 (src/js/24-pair-spake.js): the six digits never leave this page; one run is one of the
      // bridge's five tries, and its answer proves it shows this code before anything else is sent
      spake = true;
      const st = await PairSpake.start(digits, b.bridgeId + b.port + "|" + b.pairSalt);
      const r1 = await fetch(base + "/pair2?X=" + st.X, {cache: "no-store"}).catch(() => null);
      if (!r1){ last = await this.cut() ? {code: "bridge_blocked", message: this.BLOCKED} : {code: "bridge_down", message: "FinCom Bridge stopped answering while connecting. Try again."}; continue; }
      const j1 = await r1.json().catch(() => null);
      if (r1.status === 403 && j1 && j1.notYours){ last = {code: "pair", message: "That FinCom Bridge is another Windows user's on this computer. Install FinCom Bridge for your own Windows user (the setup, \u201cJust for me\u201d), then connect again."}; continue; }
      if (!j1 || !j1.ok){ last = {code: "pair", spake: true, closed: !!(j1 && j1.closed), message: (j1 && j1.error) || "The bridge would not check the code."}; continue; }
      const confirm = await PairSpake.finish(st, j1.Y, j1.confirm);
      if (!confirm){ last = {code: "pair", spake: true, message: "That is not the code shown by FinCom Bridge on this computer."}; continue; }
      q = "X=" + st.X + "&confirm=" + confirm;
      break;
    }
    if (!q) throw last || {code: "pair", spake: true, message: "That is not the code shown by FinCom Bridge on this computer."};
    const r = await fetch(base + "/pair?" + q, {cache: "no-store"}).catch(() => null);
    if (!r) throw await this.cut() ? {code: "bridge_blocked", message: this.BLOCKED} : {code: "bridge_down", message: "FinCom Bridge stopped answering while connecting. Try again."};
    const j = await r.json().catch(() => null);
    if (r.status === 403 && j && j.notYours) throw {code: "pair", message: "That FinCom Bridge is another Windows user's on this computer. Install FinCom Bridge for your own Windows user (the setup, \u201cJust for me\u201d), then connect again."};
    if (!j || !j.ok) throw {code: "pair", spake, closed: !!(j && j.closed), message: (j && j.error) || "The bridge would not hand over its key."};
    const chk = await this.probeUrl(base, 2500, j.key);
    if (!chk || !chk.proven) throw {code: "pair", message: "The bridge's key did not prove itself, so it was not kept. Connect again."};
    this.proven[base] = Date.now();
    this.setCfg({key: j.key, url: base, bridgeId: chk.bridgeId || j.bridgeId || ""});
    return j;
  },
  tallyName(co){ const o = this.openFor(co); return o ? o.name : (co.tallyName || co.name); },
  openFor(co){
    if (!co || !this.up()) return null;
    // (review 3, M4) the company a person (or FinCom, exactly) confirmed this client posts to, when it is open here
    const pt = typeof choiceGet === "function" ? choiceGet(co, "postTo") : null, ptn = pt && pt.state === "confirmed" && pt.value ? norm(pt.value) : "";
    const byPt = ptn && this.st.open.find(c => norm(c.name) === ptn);
    if (byPt) return byPt;
    const names = [co.tallyName, co.name].filter(Boolean).map(norm);
    const byName = this.st.open.find(c => names.includes(norm(c.name)));
    if (byName) return byName;
    // the same company under a different name in Tally: its GSTIN or PAN
    const pan = co.pan || String(co.gstin || "").slice(2, 12);
    const byId = this.st.open.filter(c => (co.gstin && c.gstin === co.gstin) || (pan && (c.pan === pan || String(c.gstin).slice(2, 12) === pan)));
    return byId.length === 1 ? byId[0] : null;
  },
  clientFor(tallyName){
    const n = norm(tallyName);
    const hit = Object.values(S.companies).find(c => norm(c.tallyName || "") === n) || Object.values(S.companies).find(c => norm(c.name) === n);
    if (hit) return hit;
    const o = this.st.open.find(x => x.name === tallyName);
    if (!o || !(o.gstin || o.pan)) return null;
    const byId = Object.values(S.companies).filter(c => (o.gstin && c.gstin === o.gstin) || (o.pan && (c.pan || String(c.gstin || "").slice(2, 12)) === o.pan));
    return byId.length === 1 ? byId[0] : null;
  },
  openClients(){
    const out = [];
    this.st.open.forEach(o => { const c = this.clientFor(o.name); if (c && !out.includes(c)) out.push(c); });
    return out;
  }
};
function bridgeLive(co){ return Bridge.on() && Bridge.up() && !!Bridge.openFor(co || CO()); }
function tallyToIso(d){ const s = String(d || ""); return /^\d{8}$/.test(s) ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : ""; }
function isoToTally(d){ return String(d || "").replace(/-/g, ""); }
// a date n days on, in UTC: a local midnight read back with toISOString is the day before east of London (India)
function addDays(iso, n){ const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// Poll the bridge; follow the company open in Tally
let bridgeTimer = null, bridgeBusy = false;
// only the small Tally chip changes on a routine check; the page is left alone
// (24-Oct-2026: the old sidebar's Tally chip, #sideBridge, is gone with the old page; the top bar's sign says it)
function refreshBridgeChip(){}
// One ledger's vouchers for a period. Bridge 1.12.3 asks Tally for that ledger only; older bridges read the Day Book month by month.
function ledgerLinesUrl(company, ledger, from, to){
  const light = bridgeVer(Bridge.st.version) >= bridgeVer("1.12.3");
  return (light ? "/ledgerlines" : "/vouchers") + "?company=" + encodeURIComponent(company) + "&from=" + isoToTally(from) + "&to=" + isoToTally(to) + "&ledger=" + encodeURIComponent(ledger) + Bridge.pinQ();
}
// round 18 (owner, 04-Oct-2026: reading is prospective only): bridge 2.1.9 answers /ledgerlines from its copy, and for dates
// the copy does not hold it says so (readDays false, a note) without asking Tally. That answer is "not checked", never
// "not in Tally": nothing is marked gone, read as the bank book, or taken as a finished check from it
function copyNotCovered(j){ return !!(j && j.readDays === false); }
const COPY_NOT_COVERED = "Tally could not be checked for these dates (reading entries from Tally is off on this computer and its copy does not hold them; history comes from the Day Book upload). FinCom's own records were checked.";
function bridgeVer(v){ return String(v || "").split(".").map(x => String(num(x)).padStart(3, "0")).join("."); }
// a posting handed to the bridge before this page was reloaded or closed: say how it ended (the bridge finishes it on its own)
async function bridgeLeftover(){
  let m = null; try { m = JSON.parse(lsGet("tdsdesk:bridgejob") || "null"); } catch (e){}
  if (!m || !m.id) return;
  try {
    let j = await Bridge.call("/jobs?id=" + encodeURIComponent(m.id), null, 15000);
    if (j.status === "interrupted") j = await Bridge.call("/jobs/resume", {id: m.id}, 20000);
    if (["queued", "waiting", "running"].includes(j.status)) { toast("The earlier posting to " + (j.company || "Tally") + " is still going on the Tally computer: " + (j.done || 0) + " of " + (j.total || 0) + " done."); return; }
    lsDel("tdsdesk:bridgejob");
    const ok = [].concat(j.results || []).filter(r => r.ok).length;
    toast("The earlier posting to " + (j.company || "Tally") + " finished: " + ok + " of " + (j.total || 0) + " in Tally. Press Post again for any left; entries already in Tally are not sent twice.");
    // its bank lines are marked from the job's answers (bankSentHeal): the lines carry the job (r.postJob) once sent
    const b = B();
    if (b && !b.loading && b.rows.length && typeof bankSentHeal === "function"){
      const ids = new Set([].concat(j.results || []).map(r => r && r.id).filter(Boolean));
      const rows = b.rows.filter(r => r.state === "ready" && ids.has(r.id));
      rows.forEach(r => { if (!bankJobOf(r)) r.postJob = m.id; });
      if (rows.length){ const h = await bankSentHeal(b.cid, rows); if (h.n){ b.postReport = {at: Date.now(), posted: 0, skipped: 0, movedBack: 0, failed: [], already: h.n, alreadyLine: bankAlreadyLine(h), dismiss: "bankReportOk"}; render(); } }
    }
  } catch (e){ if (Date.now() - (m.at || 0) > 7 * 86400000) lsDel("tdsdesk:bridgejob"); }
}
async function bridgeTick(first){
  Bridge.st.lastAsk = Date.now();
  if (bridgeBusy || !Bridge.on()) return;
  bridgeBusy = true;
  try {
    const before = Bridge.st.state;
    await Bridge.refresh(false);          // build 194: opening FinCom does not ask Tally either; posting and Connect do
    if (first && Bridge.up() && !Bridge.posting) bridgeLeftover();
    if (first && Bridge.up() && Bridge.st.version && bridgeVer(Bridge.st.version) < bridgeVer("1.12.6") && !lsGet("tdsdesk:bridgenudge1126")){
      lsSet("tdsdesk:bridgenudge1126", "1");
      toast("A newer FinCom Bridge is ready: it reads bill references for the vendor reconciliation, deletes entries on more Tally setups, and posts fast, and it keeps posting even if this page or the connection drops. Install FinCom Bridge from the Tally page and run it on the Tally computer.", {background: true});
    }
    const key = Bridge.st.open.map(o => o.name).sort().join("|");
    const changed = key !== Bridge.lastOpenKey;
    Bridge.lastOpenKey = key;
    if (Bridge.up() && Bridge.cfg().follow && changed){
      const clients = Bridge.openClients();
      const busyTyping = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox";
      // next-tally-firstlink: not away from the Tally page while it is connecting or linking (its steps or the list)
      const working = (S.view === "home" && S.homeTab === "tally") || S.view === "company" && ((S.tab === "bank" && B() && (B().q || B().sel.size || bankRangeOn())) || S.selected || S.revQuery || S.drawerOpen || (S.revSel && S.revSel.size));
      if (clients.length === 1 && S.coId !== clients[0].id && !busyTyping && !working && !document.querySelector("#confirmBox[style*='flex']")){
        await openCompany(clients[0].id);
        // (a toast although it happened by itself: the page itself changed, and this says why)
        toast((first ? "" : "Tally switched company. ") + "Showing " + clients[0].name + ", the company open in Tally.");
      }
    }
    // 26-Oct-2026: the open statement's lines a posting of this computer already put in Tally show as posted (bankHealOpen)
    if (typeof bankHealOpen === "function" && Bridge.up() && S.view === "company" && S.tab === "bank" && B() && !B().loading) bankHealOpen().catch(() => {});
    if (before !== Bridge.st.state || changed){
      if (S.view === "company" && S.tab === "bank" && B() && bridgeLive()) bankAutoSync(false);
      if (S.view === "company" && S.tab === "sales" && SL() && !SL().loading && bridgeLive()) salesAutoSync(false);
      // redraw only when nobody is in the middle of something
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      const midWork = S.drawerOpen || (S.revSel && S.revSel.size) || S.revQuery || (S.view === "company" && S.tab === "bank" && B() && (B().q || (B().sel && B().sel.size) || bankRangeOn())) || (S.billPost && S.billPost.busy);
      if (typing || midWork) refreshBridgeChip(); else render();
    } else refreshBridgeChip();
  } finally { bridgeBusy = false; }
}
// the inbox is looked at every two minutes while the window is in front: a small database call, nothing asked of Tally
setInterval(() => { if (document.visibilityState === "visible" && Cloud.on()) loadDocq(true); }, 120000);
function startBridgePolling(){
  // ask Tally rarely: it serves other people on the same server

  clearInterval(bridgeTimer);
  if (!Bridge.on()) return;
  bridgeTick(true);
  const every = Math.max(60000, num(Bridge.cfg().pollSec || 60) * 1000);   // never more often than once a minute
  const jitter = Math.floor(Math.random() * 8000);
  bridgeTimer = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - (Bridge.st.lastAsk || 0) < every - 2000) return;
    bridgeTick(false);
  }, every + jitter);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Bridge.on() && Date.now() - (Bridge.st.lastAsk || 0) > 30000) bridgeTick(false); });


/* ---------- ledgers and bank entries straight from Tally ---------- */
// The client's ledgers are one list for the whole app (Ledgers, src/js/58-ledgers.js): read from FinCom's cloud copy
// whenever the client is linked to it, else from the bridge (review of 02-Oct-2026: an older, shorter list kept in this
// browser was never replaced while the bridge was live, as the ledgers were read again only when that list was empty,
// and the cloud copy only when the bridge was not live). This one keeps its name for its callers.
// cloudOnly: before a posting, FinCom's cloud copy only (the owner: never a read of Tally before posting)
async function syncLedgersFromTally(silent, cloudOnly){
  const b = B(), co = CO(b && b.cid);
  if (!co) return false;
  const r = await Ledgers.load(co.id, cloudOnly ? {fresh: true, cloudOnly: true} : {force: true});
  if (!r.ok){ if (!silent) toast("Could not load ledgers from Tally: " + r.err); return false; }
  if (!silent) toast(r.n + " ledgers loaded from Tally" + (r.kept ? " (a shorter list of " + r.kept + " was not taken)" : "") + ((r.mapped || []).length ? "; " + r.mapped.length + " default ledger names matched to Tally" : "") + ".");
  return true;
}
// after the list held for a client changed: what depended on the old one is looked at again
// next-fix-books-freeze: what the matching asks of the ledgers again and again, worked out once for the whole (Ledgers.run)
// soon (next-fix-freezes-5): the drafts matched a part a task (billAutoAllSoon, the same answers), not all in this task:
// the books' masters worked out for books just opened (Ledgers.books) matched every draft at once, 1.2-2.1 s at a 4x
// slower CPU on a client of 2,500 bills opened from the switcher after another client's Books page
function ledgersChanged(cid, soon){ return Ledgers.run(() => {
  const co = CO(cid), b = S.bank;
  if (b && b.cid === cid){
    b.rows.forEach(r => { if (["ready", "suggested"].includes(r.state) && r.ledger && !exactLedger(r.ledger)){ r.userSet = false; r.state = "attention"; } });
    // bank accounts with no ledger yet: a guess when it is clear, shown to confirm (src/js/60); a ledger chosen is never
    // replaced here (it was replaced by a guess whenever it was not in the list read, a short or older one included)
    (co.bankAccounts || []).forEach(a => { if (!bankLedgerChoice(co, a).value){ const g = guessBankLedger(a); if (g && choiceGuess(co, "bank:" + a.id, g, "the one bank ledger in Tally that fits")) Store.saveCompany(co); } });
    // (FINCOM-APP-STAGING-G: the books come after the statement was opened) in parts, src/js/22 bankSuggestAgain
    if (b.rows.length) bankSuggestAgain(b);
  }
  const mapped = Ledgers.cid() === cid ? autoMapCompanyLedgers(co) : [];
  if (typeof billAutoAll === "function" && Ledgers.cid() === cid){ if (soon && typeof billAutoAllSoon === "function") billAutoAllSoon(cid); else billAutoAll(cid); }
  // (next-fix-sales-sync) the sales invoices waiting, mapped again with the list now here (src/js/25)
  if (typeof salesRemapWaiting === "function" && S.sales && S.sales.cid === cid && salesRemapWaiting()) setTimeout(() => render(), 0);
  return mapped;
}); }
// (the second review) the guess FinCom keeps: only what FinCom's one decision would suggest (src/js/60 bankLedgerDecide):
// never another bank's ledger, one used or guessed for another account, one whose own number is another, or one of two
function guessBankLedger(a){
  const b = B(), co = b && CO(b.cid);
  if (!co || !a) return "";
  if (typeof bankLedgerDecide !== "function") return "";     // (a hint only: the decisions file not here yet)
  const d = bankLedgerDecide(co, a, null, Ledgers.list(b.cid));
  return d.kind === "auto" ? d.pre : d.suggest || "";
}
// Tally's own entries in this bank ledger: rows already booked are marked, and their ledgers are learnt
async function syncBankBookFromTally(silent, win){
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st || !tallyVia(co)) return 0;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId);
  const ledger = acc && exactLedger(acc.ledger);
  if (!ledger) return 0;
  try {
    const from = win ? win.from : addDays(st.from || b.rows[0].date, -20), to = win ? win.to : addDays(st.to || b.rows[b.rows.length - 1].date, 20);
    const j = win && win.pre ? win.pre : await tallyCall(co, ledgerLinesUrl(tallyCoName(co), ledger, from, to), null, 300000);
    if (copyNotCovered(j)){ if (!silent) toast(COPY_NOT_COVERED); return 0; }
    const entries = [];
    [].concat(j.vouchers || []).forEach(v => {
      if (/^yes$/i.test(v.cancelled || "")) return;
      v.entries = [].concat(v.entries || []);
      const be = v.entries.find(e => e.ledger === ledger);
      if (!be){
        if (/^yes$/i.test(v.optional || "") && /TDSDesk:/i.test(v.narration || "")) entries.push({date: tallyToIso(v.date), debit: 0, credit: 0, party: v.party || "", vt: (v.type || "") + " (Optional)", vn: v.number || "", guid: v.guid || "", inst: "", narr: String(v.narration || "")});
        return;
      }
      const a = parseFloat(String(be.amount).replace(/,/g, "")) || 0;
      const other = (v.entries || []).find(e => e.ledger !== ledger);
      entries.push({date: tallyToIso(v.date), debit: a < 0 ? -a : 0, credit: a > 0 ? a : 0, party: (other && other.ledger) || v.party || "", vt: v.type || "", vn: v.number || "", guid: v.guid || "", inst: String(be.instrument || ""), narr: String(v.narration || "")});
    });
    if (win){
      // a short look before posting: match only the lines about to go, and never reopen anything
      b.books[st.acctId] = {entries, file: "Tally (live, " + from + " to " + to + ")", importedAt: new Date().toISOString(), live: true, partial: true};
      const n0 = matchTallyBook(acc, win.rows, false);
      saveBank({rows: true});
      if (win.throwOnError === false) return n0;
      return n0;
    }
    b.books[st.acctId] = {entries, file: "Tally (live)", importedAt: new Date().toISOString(), live: true};
    saveBank({books: true});
    const n = matchTallyBook(acc, b.rows, true);
    saveBank({rows: true});
    b.syncedAt = b.syncedAt || {}; b.syncedAt[st.id] = Date.now();
    if (!silent) toast("Checked against Tally: " + entries.length + " entries in " + ledger + ", " + n + " already booked.");
    return n;
  } catch (e){ if (win) throw e; if (!silent) toast("Could not read the bank ledger from Tally: " + e.message); return 0; }
}
let bankSyncing = false;
async function bankAutoSync(force){
  const b = B(), co = CO();
  if (!b || bankSyncing || !bridgeLive(co)) return;
  bankSyncing = true;
  try {
    const before = (b.ledgers.list || []).length;
    // the one ledger list (Ledgers): read again when someone asks, and by itself when the cloud's ledgers changed or
    // nothing is held yet (not only when the list here is empty: review of 02-Oct-2026)
    await Ledgers.load(b.cid, {force: !!force});
    const st = curStmt();
    if (st && force) await syncBankBookFromTally(true);   // only when asked: this reads the Day Book
    if (force || (b.ledgers.list || []).length !== before) render();
  } finally { bankSyncing = false; }
  // lines marked as posted that were deleted in Tally since: looked for quietly, at most every 3 minutes per statement
  const st = curStmt();
  // build 190: only when someone asks (Update from Tally); not every 3 minutes by itself (it read the day book each time)
  if (force && st && bridgeVer(Bridge.st.version) >= bridgeVer("1.12.3") && b.rows.some(r => ["sent", "intally"].includes(r.state))){
    const k = st.id, last = (b.goneAt || {})[k] || 0;
    if (Date.now() - last > 3 * 60000){ b.goneAt = Object.assign({}, b.goneAt, {[k]: Date.now()}); try { await checkMarkedInTally({quiet: true}); } catch (e){} }
  }
}
/* ---------- bank reconciliation: the statement against the bank ledger in Tally, line by line ---------- */
// One read of the bank ledger for the statement's dates and one of its balance. Each statement line is paired with a
// Tally entry: first by FinCom's tag, then by amount and a nearby date. What is left on either side, and any pair
// whose amounts differ, makes up the difference; each comes with the action that removes it (post, delete, replace).
async function reconcileBank(opts){
  opts = opts || {};
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st) return null;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId), ledger = acc && exactLedger(acc.ledger);
  if (!ledger){ toast("Choose the Tally ledger for this bank account first."); return null; }
  const tname = await ensureTallyCompany(co);
  if (!tname) return null;
  b.busy = "Reconciling " + ledger + " with the statement…"; render();
  let rec;
  try {
    const tb = await tallyBankBalance(tname, ledger, st.to);
    const jl = await Bridge.call(ledgerLinesUrl(tname, ledger, st.from, st.to), null, 600000);
    if (!Array.isArray(jl.vouchers)) throw {message: "Tally did not return the entries of " + ledger + "."};
    // Tally's side
    const T = [];
    jl.vouchers.filter(v => !/^yes$/i.test(v.cancelled || "")).forEach(v => {
      const be = [].concat(v.entries || []).find(e => norm(e.ledger) === norm(ledger));
      if (!be) return;
      const other = [].concat(v.entries || []).find(e => norm(e.ledger) !== norm(ledger));
      const date = tallyToIso(v.date);
      if (date < st.from || date > st.to) return;
      T.push({i: T.length, guid: v.guid || "", masterId: v.masterId || "", type: v.type || "", number: v.number || "", date, vdate: v.date,
        party: (other && other.ledger) || v.party || "", eff: r2(-(parseFloat(String(be.amount).replace(/,/g, "")) || 0)),
        narr: String(v.narration || ""), tag: ((String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/i) || [])[1] || "").toLowerCase(), optional: /^yes$/i.test(v.optional || "")});
    });
    // pair them
    // a line held or kept aside as a repeat (bankAside) is not one of the statement's entries here
    const rows = b.rows.filter(r => r.date >= st.from && r.date <= st.to && !bankAside(r));
    const byTag = new Map(); rows.forEach(r => byTag.set(fpHash(r.fp || r.id), r));
    const pairOf = new Map(), used = new Set(), differ = [], dupOf = new Map();
    T.forEach(t => {                                   // 1. by FinCom's tag
      const r = t.tag && byTag.get(t.tag);
      if (!r) return;
      if (pairOf.has(r.id)){ dupOf.set(t.i, r.id); used.add(t.i); return; }
      pairOf.set(r.id, t.i); used.add(t.i);
      if (Math.abs(t.eff - bankEffect(r)) >= 0.01) differ.push({rowId: r.id, ti: t.i});
    });
    const days = (a1, b1) => Math.abs((new Date(a1) - new Date(b1)) / 864e5);
    [0, 1].forEach(pass => rows.forEach(r => {          // 2. same amount, same day first, then a nearby day
      if (pairOf.has(r.id)) return;
      const win = pass === 0 ? 0 : (r.dec && r.dec.mode === "CHQ" ? 15 : 4);
      let best = null;
      // (never an entry a person said is not this line's: Not this Tally entry)
      const no = t => bankNotHit(r, {guid: t.guid, date: t.date, vt: t.type, vn: t.number, debit: t.eff > 0 ? t.eff : 0, credit: t.eff < 0 ? -t.eff : 0});
      T.forEach(t => { if (used.has(t.i) || t.tag && byTag.has(t.tag) || no(t) || Math.abs(t.eff - bankEffect(r)) >= 0.01) return; const d = days(t.date, r.date); if (d <= win && (!best || d < best.d)) best = {t, d}; });
      if (best){ pairOf.set(r.id, best.t.i); used.add(best.t.i); }
    }));
    const missing = rows.filter(r => !pairOf.has(r.id)).map(r => r.id);
    const extra = T.filter(t => !used.has(t.i) || dupOf.has(t.i)).map(t => t.i);
    // what FinCom shows follows what Tally has: paired lines count as in Tally, lines Tally does not have are not
    const now = new Date().toISOString();
    b.postedTags = b.postedTags || {};
    rows.forEach(r => {
      if (pairOf.has(r.id)){
        if (["ready", "attention", "suggested"].includes(r.state)){ r.prevState = r.state; r.state = "intally"; r.matchedAt = new Date().toISOString(); const t = T[pairOf.get(r.id)]; r.tallyHow = t.tag && t.tag === fpHash(r.fp || r.id) ? "posted by FinCom earlier" : "found in Tally when reconciling"; if (t.guid) r.tallyKey = t.guid; r.tallyRef = [t.type, t.number, t.party].filter(Boolean).join(" · "); }
        if (r.state === "intally" || r.state === "sent") b.postedTags[fpHash(r.fp || r.id)] = b.postedTags[fpHash(r.fp || r.id)] || "tally:" + now;
      }
    });
    saveBank({rows: true, posted: true});
    const sum = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
    const rowById = new Map(b.rows.map(r => [r.id, r]));
    const all = b.rows.reduce((a, r) => a + (bankAside(r) ? 0 : bankEffect(r)), 0);
    const sOpen = st.opening !== undefined && st.opening !== null && st.opening !== "" ? r2(num(st.opening)) : (st.closing !== undefined ? r2(num(st.closing) - all) : null);
    const sClose = st.closing !== undefined && st.closing !== null && st.closing !== "" ? r2(num(st.closing)) : (sOpen !== null ? r2(sOpen + all) : null);
    const tClose = tb.close, tOpen = r2(tClose - T.reduce((a, t) => a + t.eff, 0));
    const mEff = sum(missing, id => bankEffect(rowById.get(id)));
    const xEff = sum(extra, i => T[i].eff);
    const dEff = sum(differ, d => bankEffect(rowById.get(d.rowId)) - T[d.ti].eff);
    const openDiff = sOpen === null ? 0 : r2(sOpen - tOpen);
    rec = {sid: st.id, at: Date.now(), company: tname, ledger, from: st.from, to: st.to, T, pairs: pairOf.size, how: tb.how, laterN: tb.laterN, missing, extra, differ, dupOf: Array.from(dupOf.entries()),
      tOpen, tClose, sOpen, sClose, mEff, xEff, dEff, openDiff,
      unexplained: sClose === null ? null : r2(sClose - (tClose + mEff - xEff + dEff + openDiff)), pick: new Set(extra.filter(i => T[i].tag || dupOf.has(i)))};
    st.tallyBal = {at: Date.now(), ledger, company: tname, from: st.from, to: st.to, openAsOn: addDays(st.from, -1), tOpen, tClose, sOpen, sClose, diffOpen: sOpen === null ? null : openDiff, diff: sClose === null ? null : r2(sClose - tClose),
      notIn: [], notInEffect: 0, left: [], leftEffect: 0, extra: null, reconciled: true};
    saveBank({stmts: true});
  } catch (e){ b.busy = ""; toast("Could not reconcile: " + (e.message || e)); render(); return null; }
  S.recon = rec; b.focus = null; b.busy = "";
  render();
  if (!opts.stay) window.scrollTo({top: 0, behavior: "smooth"});
  return rec;
}

/* ---------- lines marked as posted that are no longer in Tally (deleted there) ---------- */
// Every line FinCom posted carries its tag in Tally's narration; a line matched to an entry typed in Tally is found by
// amount and date. A line marked as posted that Tally no longer has is offered back for posting, never posted by itself.
function markedGone(pre, from, to){
  const b = B(), co = CO(b.cid), st = curStmt();
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId), ledger = acc && exactLedger(acc.ledger);
  const vs = [].concat(pre.vouchers || []).filter(v => !/^yes$/i.test(v.cancelled || ""));
  const tags = new Set();
  vs.forEach(v => { const m = String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/ig) || []; m.forEach(x => tags.add(x.slice(8).toLowerCase())); });
  const lines = vs.map(v => { const be = [].concat(v.entries || []).find(e => norm(e.ledger) === norm(ledger)); return be ? {date: tallyToIso(v.date), eff: r2(-(parseFloat(String(be.amount).replace(/,/g, "")) || 0))} : null; }).filter(Boolean);
  const used = new Set();
  const days = (a1, b1) => Math.abs((new Date(a1) - new Date(b1)) / 864e5);
  const marked = b.rows.filter(r => ["sent", "intally"].includes(r.state) && r.date >= from && r.date <= to && !r.postedOptional);
  const gone = [];
  marked.forEach(r => {
    if (tags.has(fpHash(r.fp || r.id))) return;
    const win = r.dec && r.dec.mode === "CHQ" ? 15 : 4;
    const i = lines.findIndex((l, k) => !used.has(k) && Math.abs(l.eff - bankEffect(r)) < 0.01 && days(l.date, r.date) <= win);
    if (i >= 0){ used.add(i); return; }
    gone.push(r.id);
  });
  return {ids: gone, marked: marked.length, bankLines: lines.length, at: Date.now()};
}
async function checkMarkedInTally(opts){
  opts = opts || {};
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st) return null;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId), ledger = acc && exactLedger(acc.ledger);
  if (!ledger) return null;
  const tname = opts.tname || (bridgeLive(co) ? Bridge.openFor(co).name : await ensureTallyCompany(co));
  if (!tname) return null;
  const dsAll = b.rows.map(r => r.date).filter(Boolean).sort(), today = new Date().toISOString().slice(0, 10);
  const from = addDays(dsAll[0], -15), to = addDays(dsAll[dsAll.length - 1] > today ? dsAll[dsAll.length - 1] : today, 7);
  if (!opts.quiet){ b.busy = "Checking in Tally that the posted lines are still there\u2026"; render(); }
  let pre = opts.pre;
  try { if (!pre) pre = await Bridge.call(ledgerLinesUrl(tname, ledger, from, to), null, 600000); }
  catch (e){ if (!opts.quiet){ b.busy = ""; toast("Tally could not be read: " + e.message); render(); } return null; }
  if (!Array.isArray(pre.vouchers)){ if (!opts.quiet){ b.busy = ""; render(); } return null; }
  b.tallyLook = {sid: st.id, at: Date.now(), data: pre};
  const g = markedGone(pre, from, to);
  g.sid = st.id; g.ledger = ledger; g.company = tname;
  b.gone = g.ids.length ? g : null;
  if (!opts.quiet){ b.busy = ""; toast(g.ids.length ? g.ids.length + " line" + (g.ids.length === 1 ? " is" : "s are") + " no longer in Tally." : "All " + g.marked + " posted lines are still in Tally."); }
  render();
  return g;
}
/* ---------- finding double entries, and entries Tally holds under the wrong date ---------- */
// Reads this bank ledger from Tally over a wide window (not only the statement's dates), so an entry FinCom sent that
// Tally filed under another date is found too. Every FinCom entry carries its line's tag in the narration.
//   extra     : a second (third...) copy of a line that is already in Tally at the right date
//   wrongDate : a line that is in Tally only under another date, or an extra copy under another date
//   strangers : FinCom entries whose amount is not on this statement at all
async function scanStatementInTally(opts){
  opts = opts || {};
  const b = B(), co = CO(b.cid), st = curStmt();
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId);
  const tname = opts.tname || await ensureTallyCompany(co);
  if (!tname) return null;
  const ledger = exactLedger(acc.ledger);
  const ds = b.rows.map(r => r.date).filter(Boolean).sort();
  const today = new Date().toISOString().slice(0, 10);
  const open = Bridge.openFor(co) || {};
  const booksFrom = /^\d{8}$/.test(String(open.from || "")) ? tallyDate(open.from) : "";
  let from = addDays(ds[0], -60);
  if (booksFrom && from < booksFrom) from = booksFrom;
  const last = ds[ds.length - 1] > today ? ds[ds.length - 1] : today;
  let to = addDays(last, 31);
  // bridge 1.12.1: one light read of FinCom's own entries (heads only); older: this bank ledger month by month
  // 1.12.3: this bank ledger's own vouchers (light, with amounts); 1.12.1-2: FinCom's tagged entries; older: the Day Book
  const byLedger = tallyVia(co) === "cloud" || bridgeVer(Bridge.st.version) >= bridgeVer("1.12.3");
  const light = !byLedger && bridgeVer(Bridge.st.version) >= bridgeVer("1.12.1");
  if (opts.pre){ from = opts.from; to = opts.to; }
  const j = opts.pre || await tallyCall(co, light ? "/tags?company=" + encodeURIComponent(tname) + "&from=" + isoToTally(from) + "&to=" + isoToTally(to) + Bridge.pinQ() : ledgerLinesUrl(tname, ledger, from, to), null, 600000);
  if (copyNotCovered(j)) return {at: Date.now(), total: 0, tagged: 0, extra: [], wrongDate: [], strangers: [], badOnly: [], company: tname, amountOf: () => 0, from, to, notChecked: COPY_NOT_COVERED};
  const vs = [].concat(j.vouchers || []).filter(v => !/^yes$/i.test(v.cancelled || ""));
  const rowByTag = new Map(b.rows.map(r => [fpHash(r.fp || r.id), r]));
  const groups = new Map();
  vs.forEach(v => {
    const m = String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/i);
    if (!m) return;
    const k = m[1].toLowerCase();
    (groups.get(k) || groups.set(k, []).get(k)).push(v);
  });
  const tagOf = v => (String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/i) || [])[1];
  const amountOf = v => {
    const en = [].concat(v.entries || []).find(x => norm(x.ledger) === norm(ledger));
    if (en) return Math.abs(parseFloat(String(en.amount).replace(/,/g, "")) || 0);
    const r = rowByTag.get(String(tagOf(v) || "").toLowerCase());
    return r ? num(r.debit || r.credit) : 0;
  };
  const onStmt = new Set(b.rows.map(r => tallyToIso(isoToTally(r.date)) + "|" + r2(r.debit || r.credit)));
  const extra = [], wrongDate = [], strangers = [], goodTags = [], badOnly = [];
  groups.forEach((list, k) => {
    list.sort((a, c) => num(a.masterId) - num(c.masterId) || String(a.number).localeCompare(String(c.number)));
    const row = rowByTag.get(k);
    if (!row){
      // the light read sees every FinCom entry of the company (other statements, bills): only this statement's lines matter
      if (light){ goodTags.push(k); return; }
      // not a line of this statement: a line of another statement of this account, or an old copy
      const v = list[0];
      if (amountOf(v) && !onStmt.has(tallyToIso(v.date) + "|" + r2(amountOf(v)))) list.forEach(x => strangers.push(x));
      else if (list.length > 1) list.slice(1).forEach(x => extra.push(x));
      goodTags.push(k);
      return;
    }
    const want = isoToTally(row.date);
    const good = list.filter(v => String(v.date) === want), bad = list.filter(v => String(v.date) !== want);
    bad.forEach(v => { v.rowId = row.id; v.wantDate = row.date; wrongDate.push(v); });
    if (good.length){ good.slice(1).forEach(v => extra.push(v)); goodTags.push(k); }
    else badOnly.push(row.id);
  });
  // what is in Tally at the right date counts as posted, so it is never posted again from here;
  // a line that is in Tally only under a wrong date is not: once that copy is removed it is posted afresh
  b.postedTags = b.postedTags || {};
  goodTags.forEach(k => { b.postedTags[k] = b.postedTags[k] || "tally:" + new Date().toISOString(); });
  saveBank({posted: true});
  return {at: Date.now(), total: vs.length, tagged: Array.from(groups.values()).reduce((a, l) => a + l.length, 0), extra, wrongDate, strangers, badOnly, company: tname, amountOf, from, to};
}
function wideCheckKey(){ const st = curStmt(); return "tdsdesk:tallywide:" + (st ? st.id : ""); }
async function findTallyDuplicates(){
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st){ toast("Open a statement first."); return; }
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId);
  if (!acc || !exactLedger(acc.ledger)){ toast("Set the Tally ledger for this bank account first."); return; }
  b.busy = "Reading " + exactLedger(acc.ledger) + " from Tally, month by month…"; render();
  try { S.dupFind = await scanStatementInTally(); }
  catch (e){ b.busy = ""; toast("Could not read Tally: " + e.message); render(); return; }
  b.busy = "";
  if (S.dupFind && !S.dupFind.notChecked && !S.dupFind.extra.length && !S.dupFind.wrongDate.length) lsSet(wideCheckKey(), String(Date.now()));
  render();
}

// a bank line Tally has (or is reading back: pendingCheck): sent, with Tally's voucher. Round 17a: Tally's reply (bridge
// 2.1.8, byReply) is posted, said so (r.postByReply); o: {by, quiet} for a line marked afterwards from FinCom's cloud
// (postReconcile, src/js/59): who pressed Post there, and no second record in this browser's posting log
function bankPosted(cid, r, x, tname, now, o){
  o = o || {};
  const b = o.b || B(), who = o.by || (Cloud.st && Cloud.st.email) || "";
  r.state = "sent"; r.sentAt = now; r.postedVia = "bridge"; r.postError = ""; delete r.postJob; delete r.postJobNew; r.postedOptional = !!x.optional; r.postVerified = x.verified === true; r.checking = !!x.pendingCheck;
  // (re-upload polish 3) what FinCom sent (the bank's Optional setting), never Tally's answer; unknown for a line marked
  // from an earlier posting (src/js/96 postEarlier): the setting decides then
  if (o.earlier) delete r.sentOptional; else r.sentOptional = sentOptionalAt(CO(cid), "bank", o.queuedAt || x.sentAt || now);   // (F1) o.queuedAt: marked late
  r.postByReply = x.verified !== true && x.byReply === true;
  // (an Optional voucher is not in the books: its tag "optional:", never a reason to call the line In Tally again)
  if (b && b.cid === cid){ b.postedTags = b.postedTags || {}; b.postedTags[fpHash(r.fp || r.id)] = (x.optional ? "optional:" : "") + now; }
  if (!o.quiet) logPosting({what: "bank", id: r.id, action: "posted", co: cid, ref: String(r.narr || "").slice(0, 40), party: r.ledger, amount: num(r.debit || r.credit), tally: {guid: x.guid || "", masterId: x.masterId || "", vchType: x.vchType || "", vchDate: x.vchDate || "", company: tname}, by: who});
  r.tally = {guid: x.guid || "", masterId: x.masterId || "", vchType: x.vchType || "", vchDate: x.vchDate || "", at: now, by: who, company: tname};
  // round 15 (B1): Tally's voucher id, or the batch's last id, from bridge 2.1.8
  const mk = typeof postTallyMark === "function" ? postTallyMark(x, {company: tname, at: now, by: o.by || postMyName()}) : null;
  if (mk) Object.assign(r.tally, mk);
  if (mk && x.vchGuess) Object.assign(r.tally, {vchGuess: String(x.vchGuess), inferred: true});
  if (mk && x.jobId) r.tally.job = String(x.jobId);
  if (r.billId && D(cid).entries[r.billId]){ const e = D(cid).entries[r.billId]; e.paidBy = r.id; Store.saveEntry(cid, e); }
  markSalesReceived(r);
}
/* ---------- after a posting: the bridge's read-back arrives in the background ---------- */
// (a line Tally said it made but its read-back did not find: never marked posted again from a record, only by a look in Tally)
const BANK_READBACK_MISS = "Failed: not found in Tally when read back after posting, so it is not counted as posted. Look in Tally before posting it again.";
// (review 3: called when the read-back ends, outside the run: b0 is the run's bank data, used when it is not open)
async function bankAfterCheck(cid, sid, chk, tname, b0){
  const at = x => x && x.cid === cid && x.cur === sid ? x : null, b = at(S.bank) || at(b0), here = !!b;
  const rows = here ? b.rows : ((await BankDB.get("stmt:" + cid + ":" + sid)) || []);
  const byId = new Map([].concat(chk.results || []).map(x => [x.id, x]));
  const now = new Date().toISOString();
  let confirmed = 0, notFound = [], unread = 0;
  rows.forEach(r => {
    if (!r.checking) return;
    const x = byId.get(r.id);
    r.checking = false;
    if (x && postTaken(x)){
      confirmed++; r.postVerified = x.verified === true; r.postByReply = x.verified !== true && x.byReply === true; r.postError = "";
      r.tally = Object.assign({}, r.tally || {}, {guid: x.guid || "", masterId: x.masterId || "", vchType: x.vchType || "", vchDate: x.vchDate || "", number: x.vchNumber || ""});
    } else if (x && !x.ok){
      // Tally said it made it, but it is not there: not counted as posted, and not sent again without a look
      r.state = "ready"; r.postVerified = false;
      r.postError = BANK_READBACK_MISS;
      if (here){ b.postedTags = b.postedTags || {}; b.postedTags[fpHash(r.fp || r.id)] = "unconfirmed:" + now; }
      notFound.push({id: r.id, what: fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit), msg: "not found in Tally after posting \u2014 check Tally before posting again"});
    } else { unread++; r.postVerified = false; }
  });
  if (here){
    saveBank({rows: true, posted: true}, b);
    const rep = b.postReport;
    if (rep && rep.checking){
      rep.checking = false; rep.confirmed = confirmed; rep.unread = unread + (chk.checkFailed ? 0 : 0);
      if (notFound.length){ rep.posted -= notFound.length; rep.failed = (rep.failed || []).concat(notFound); }
    }
    render();
    // and then the balance, once, for the whole batch
    if (!notFound.length && S.bank === b && !PostRun.cur) { try { await checkBankBalance({quiet: true, tname, closeOnly: true}); } catch (e){} }
  } else { unsentMark("bank", cid + ":" + sid); BankDB.set("stmt:" + cid + ":" + sid, rows); }   // a statement not open: noted until sent (src/js/27)
}

/* ---------- the bank ledger's balance on a date, from FinCom's copy ---------- */
// FinCom Bridge 2.1.4 asks Tally for no balance (owner's decision of 02-Oct-2026): the balance on the statement's last
// day is the copy's opening of the ledger plus its entries up to that day (TCloud.ledgerAt: tally_balances, else
// tally_ledger), shown with "Balance from FinCom's copy · books as of 15:34". Neither the bridge nor Tally is asked.
// tname is kept for the callers; cid is the client (the open one when not given)
async function tallyBankBalance(tname, ledger, to, cid){
  cid = cid || S.coId;
  const close = await TCloud.ledgerAt(cid, ledger, to);
  return {close, how: "copy", later: 0, laterN: 0, line: copyLine(cid), asOf: (booksAsOf(cid) || {}).at || ""};
}

/* ---------- does the bank ledger agree with the bank? ---------- */
// The bank ledger's balance in FinCom's copy at the end of the statement, against the statement's own closing. Only once
// every entry FinCom posted to the statement is read back (in Tally, and in FinCom's copy): until then "Posted · balance
// not yet checked". Never an error: when the copy cannot answer yet, "balance not yet checked" with the reason.
// When they differ, the difference is taken apart: the statement lines not posted yet, the lines left out, and (with the
// bridge here) the entries for these dates that are not on the statement. Whatever is left is shown as unexplained.
function bankEffect(r){ return r2(num(r.credit) - num(r.debit)); }
async function checkBankBalance(opts){
  opts = opts || {};
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st) return null;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId);
  const ledger = acc && exactLedger(acc.ledger);
  if (!ledger){ if (!opts.quiet) toast("Choose the Tally ledger for this bank account first."); return null; }
  const cid = b.cid, tname = opts.tname || co.tallyName || (TCloud.book(cid) || {}).company || co.name;
  const sid = st.id;
  b.balBusy = true; if (!opts.quiet){ b.busy = "Working out " + ledger + "'s balance from FinCom's copy…"; } render();
  let res;
  const base = () => ({at: Date.now(), ledger, company: tname, from: st.from, to: st.to, line: copyLine(cid)});
  try {
    // the copy's state (when it last read Tally) before deciding whether the entries posted are read back
    try { if (TCloud.on()) await TCloud.status(cid, true); } catch (e){}
    const wait = bankNotReadBack(b.rows, cid);
    if (wait.length) throw {pending: wait.length};
    const tb = await tallyBankBalance(tname, ledger, st.to, cid);
    const all = b.rows.reduce((a, r) => a + (bankAside(r) ? 0 : bankEffect(r)), 0);
    const sOpen = st.opening !== undefined && st.opening !== null && st.opening !== "" ? r2(num(st.opening)) : (st.closing !== undefined ? r2(num(st.closing) - all) : null);
    const sClose = st.closing !== undefined && st.closing !== null && st.closing !== "" ? r2(num(st.closing)) : (sOpen !== null ? r2(sOpen + all) : null);
    res = Object.assign(base(), {openAsOn: addDays(st.from, -1), tOpen: null, tClose: tb.close, how: tb.how, later: tb.laterN, sOpen, sClose, line: tb.line, asOf: tb.asOf});
    res.diffOpen = sOpen === null || res.tOpen === null ? null : r2(sOpen - res.tOpen);
    res.diff = sClose === null ? null : r2(sClose - res.tClose);
    const notIn = b.rows.filter(r => !["sent", "intally", "ignored"].includes(r.state));
    const left = b.rows.filter(r => r.state === "ignored" && !bankAside(r));
    res.notIn = notIn.map(r => r.id); res.notInEffect = r2(notIn.reduce((a, r) => a + bankEffect(r), 0));
    res.left = left.map(r => r.id); res.leftEffect = r2(left.reduce((a, r) => a + bankEffect(r), 0));
    res.extra = null;
    if (res.diff !== null && Math.abs(res.diff) >= 0.01 && opts.explain && typeof bridgeLive === "function" && bridgeLive(co)) try {
      // which entries does Tally have for these dates that the statement does not?
      if (!opts.quiet) { b.busy = "The balance differs: reading " + ledger + " for " + fmtDate(st.from) + " to " + fmtDate(st.to) + " to find out why…"; render(); }
      const jv = await Bridge.call(ledgerLinesUrl(tname, ledger, st.from, st.to), null, 600000);
      const posted = b.rows.filter(r => ["sent", "intally"].includes(r.state));
      const byTag = new Map(posted.map(r => [fpHash(r.fp || r.id), r]));
      const used = new Set();
      const extra = [];
      const days = (a1, b1) => Math.abs((new Date(a1) - new Date(b1)) / 864e5);
      [].concat(jv.vouchers || []).filter(v => !/^yes$/i.test(v.cancelled || "")).forEach(v => {
        const be = [].concat(v.entries || []).find(e => norm(e.ledger) === norm(ledger));
        if (!be) return;
        const eff = r2(-(parseFloat(String(be.amount).replace(/,/g, "")) || 0));
        const date = tallyToIso(v.date);
        const tag = (String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/i) || [])[1];
        let hit = tag && byTag.get(tag.toLowerCase());
        if (hit && used.has(hit.id)) hit = null;
        if (!hit) hit = posted.find(r => !used.has(r.id) && Math.abs(bankEffect(r) - eff) < 0.01 && days(r.date, date) <= (r.dec && r.dec.mode === "CHQ" ? 15 : 3));
        if (hit){ used.add(hit.id); if (Math.abs(bankEffect(hit) - eff) >= 0.01) extra.push({date, type: v.type || "", number: v.number || "", party: (([].concat(v.entries || []).find(e => norm(e.ledger) !== norm(ledger)) || {}).ledger) || v.party || "", eff: r2(eff - bankEffect(hit)), note: "amount differs from the statement line of " + fmtDate(hit.date), rowId: hit.id}); return; }
        extra.push({date, type: v.type || "", number: v.number || "", party: (([].concat(v.entries || []).find(e => norm(e.ledger) !== norm(ledger)) || {}).ledger) || v.party || "", eff, narr: String(v.narration || "").slice(0, 120)});
      });
      // lines marked as in Tally that Tally does not show for these dates
      res.missing = posted.filter(r => !used.has(r.id)).map(r => r.id);
      res.missingEffect = r2(b.rows.filter(r => res.missing.includes(r.id)).reduce((a, r) => a + bankEffect(r), 0));
      res.extra = extra; res.extraEffect = r2(extra.reduce((a, x) => a + x.eff, 0));
      res.unexplained = r2(res.diff - (res.diffOpen || 0) - res.notInEffect - res.leftEffect - res.missingEffect + res.extraEffect);
    } catch (e){ res.extra = null; }
  } catch (e){
    // not an error on the screen: posted and not read back yet, or the copy cannot answer yet (it says why)
    res = Object.assign(base(), e && e.pending ? {pending: e.pending} : {notYet: (e && e.message) || String(e)});
  }
  const st2 = b.stmts.find(x => x.id === sid);
  if (st2){ st2.tallyBal = res; saveBank({stmts: true}, b); }
  b.balBusy = false; if (!opts.quiet) b.busy = "";
  render();
  return res;
}
function bankFocus(title, ids, note){ const b = B(); b.focus = {title, ids: [].concat(ids || []), note: note || ""}; b.sel.clear(); b.limit = 500; }

/* ---------- taking an entry back out of Tally ---------- */
const LINK_UNREAD = "Not sent: FinCom's cloud did not answer. Nothing went to Tally; try again in a minute.";
// the words of an entry in a posting of FinCom's cloud still going (as last read), else ""
const LINK_CHANGED = "Nothing was sent to Tally: this client's Tally link changed just now. Check it on the Tally page, then try again.";
// (one held for checking: never "posts by itself")
function postLiveSay(cid, id){ const j = cid && typeof postJobOf === "function" ? postJobOf(cid, id) : null; return !j || !CloudJobs.live(j) ? "" : j.checking && !["waiting", "taken", "running"].includes(j.status) ? "Held for checking in FinCom: not sent again until it is settled." : (j.status === "waiting" ? "Waiting for Tally" : "Being posted on the Tally computer") + ": it stays queued and posts by itself."; }
// the linked company's GUID a posting or deletion straight to the bridge names, asked right before it: {guid} or {why}
// (98's LinkRec.sendTo: the link record read afresh, the bridge's /status says linkGuid)
async function linkGuid(co, name){ return typeof LinkRec === "object" ? LinkRec.sendTo(co, name) : {guid: "", why: LINK_UNREAD}; }
async function unpostFromTally(what, obj, cid, out){
  const co = CO(cid || S.coId);
  const t = obj.tally || {};
  if (!t.guid){
    toast("This entry was posted before FinCom kept the Tally identity, so it has to be deleted in Tally by hand.");
    return false;
  }
  const tname = await ensureTallyCompany(co);
  if (!tname) return false;
  let lg = await linkGuid(co, t.company || tname);
  if (!lg.guid){ toast(lg.why); if (out) out.why = lg.why; return false; }
  const ans = await askConfirm({title: "Remove this entry from Tally?", ok: "Remove it",
    body: '<p class="note">Voucher ' + esc(t.vchType || "") + " " + esc(obj.tallyVchNo || t.masterId || "") + " dated " + esc(t.vchDate ? fmtDate(tallyToIso(t.vchDate)) : "") +
      " will be deleted from <b>" + esc(t.company || tname) + "</b>. It then comes back here as waiting to be posted.</p>"});
  if (!ans) return false;
  { const again = await linkGuid(co, t.company || tname); if (again.guid !== lg.guid){ lg = again.why || LINK_CHANGED; toast(lg); if (out) out.why = lg; return false; } }
  try {
    const j = await Bridge.call("/unpost", {company: t.company || tname, companyGuid: lg.guid, guid: t.guid, vchType: t.vchType, vchDate: t.vchDate}, 120000);
    if (!j || j.ok === false){ toast("Tally would not remove it: " + plainMsg((j && (j.message || j.error)) || "")); return false; }
    logPosting({what, id: obj.id, action: "removed", co: co.id, tally: t, by: (Cloud.st && Cloud.st.email) || ""});
    toast("Removed from Tally.");
    return true;
  } catch (e){ toast("Could not remove it: " + e.message); return false; }
}
// a plain record of everything sent to Tally, and anything taken back
// next-fix-freezes-2 (FINCOM-APP-STAGING-V, -W: Post on the Bank page blocked it 3-7 s): each line posted saved the whole
// firm record (Store.saveFirm: a copy of it and its log of up to 4,000 postings), once a line: 4 s here for 2,188 lines.
// The firm is saved once for the lines of the moment (a microtask: before anything else runs), with every one of them
let postLogSave = false;
function logPosting(rec){
  S.firm.postLog = (S.firm.postLog || []).concat([Object.assign({at: new Date().toISOString()}, rec)]).slice(-4000);
  if (postLogSave) return;
  postLogSave = true;
  queueMicrotask(() => { postLogSave = false; Store.saveFirm(); });
}
/* ---------- posting ---------- */
// "Posting 30 of 120 to <company>…", or the bridge's own words while it waits for Tally
function postingLine(pj, tname){
  const n = pj.total || 0, d = Math.min(pj.done || 0, n);
  const head = n ? "Posting to " + tname + ": " + d + " of " + n + " done" : "Posting to " + tname;
  return head + (pj.message && !/^(Posting|Starting|Resuming|Finding)/.test(pj.message) ? " \u2014 " + pj.message : "\u2026");
}
function refreshBusy(){ softRender(); }
// the answers of a posting onto the same lines of the statement reloaded meanwhile (matchedAt: when one was found in Tally)
function bankPostCarry(rows, into){
  const was = new Map(rows.map(r => [r.id, r]));
  into.forEach(q => { const r = was.get(q.id); if (r && q.state === "ready") ["state", "sentAt", "matchedAt", "postedVia", "postError", "postedOptional", "sentOptional", "postVerified", "postByReply", "checking", "tally", "postJob", "postReview"].forEach(f => { if (r[f] !== undefined) q[f] = r[f]; }); });
}
// (next-fix-basics-2, the second review) the run is bound to the client, statement and bank data of the press
// (PostRun, src/js/00-core.js): its checks, its sending and the marking and saving of each line are that client's to the
// end, whatever is opened meanwhile
// (bank audit BANK-02) the Bank page's Post and Tally file wait for the posting register's first read (src/js/98
// postRegReady): false, and said, when it could not be read
function* bankRegHold(b, tail){
  if (typeof postRegReady !== "function") return true;
  b.busy = "Reading FinCom\u2019s record of what is already in Tally\u2026"; render();
  let ok = false; try { ok = yield postRegReady(b.cid, b, true); } catch (e){ console.error(e); }
  b.busy = ""; render();
  if (!ok) toast(POST_REG_UNREAD + ", " + tail);
  return ok;
}
function postBankToTally(ids){ const b = B(); return b ? PostRun.run({cid: b.cid, b, sid: b.cur, what: "bank lines"}, postBankRun(ids)) : Promise.resolve(); }
function* postBankRun(ids){
  const b = B(), co = CO(b.cid), st = curStmt();
  if (!st) return;
  // (next-fix-bank-open) the statement's lines still being suggested (src/js/22 bankSuggestSoft): posted once they are,
  // and nothing if another statement is opened meanwhile (its lines are not this statement's account's)
  const moved = () => { if (b.cur === st.id) return false; b.busy = ""; toast("Another statement was opened before its lines were ready to post, so nothing was posted. Press Post again."); render(); return true; };
  if (b.sugRun && b.cur === st.id){ b.busy = "Waiting for the lines\u2019 suggestions\u2026"; render(); while (b.sugRun && b.cur === st.id) yield b.sugRun.p; b.busy = ""; }
  if (moved()) return;
  if (!(yield* needPart("bankdecide", () => typeof bankAnswer === "function", t => { b.busy = t; render(); }))) return;
  // (bank audit BANK-02) FinCom's posting register read first: not read, nothing is posted (never sent twice unread)
  if (!(yield* bankRegHold(b, "nothing was posted. Press Post again in a moment."))) return;
  if (moved()) return;
  // a line marked Possible repeat — check is never sent until confirmed (bankRepOpen, src/js/22)
  const want = r => r.state === "ready" && (!ids || ids.includes(r.id)), heldRep = b.rows.filter(r => want(r) && bankRepOpen(r)), repN = heldRep.length;
  if (heldRep.length){
    ids = b.rows.filter(r => want(r) && !bankRepOpen(r)).map(r => r.id);
    toast((heldRep.length === 1 ? "1 entry is" : heldRep.length + " entries are") + " marked Possible repeat — check, and " + (heldRep.length === 1 ? "was" : "were") + " not posted: Keep it or It’s a repeat first.");
    if (!ids.length) return;
  }
  if (typeof bankGoneAsk == "function" && (ids = yield bankGoneAsk(b, ids)) === false) return;
  // a line FinCom's copy has on a day beside it (src/js/96-bank-neardup.js): asked once, never held
  if (typeof bankNearAsk == "function" && (ids = yield bankNearAsk(b, ids)) === false) return;
  // (next-bank-none-left) the lines of this press, each counted once at the end with what became of it (bankPostSay,
  // src/js/96-bank-sent-heal.js): every count adds up to the lines pressed, on every way out
  const pressed = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id))), healed = new Set();
  const say = rep => (typeof bankPostSay === "function" && bankPostSay(rep)) || "";
  const tname = yield ensureTallyCompany(co);
  if (!tname || moved()) return;
  // round 17a: a line a finished posting of FinCom's cloud already put in Tally is marked first, so it is not sent again
  if (typeof postReconcile === "function") postReconcile(b.cid);
  // 26-Oct-2026: and a line a posting from this computer already put in Tally (its job's record on the bridge)
  if (typeof bankSentHeal === "function") try { const h = yield bankSentHeal(b.cid, b.rows, tname, ids ? new Set(ids) : null); if (h.n){
    (h.rows || []).forEach(r => healed.add(r.id));
    b.postReport = {at: Date.now(), posted: 0, skipped: 0, movedBack: 0, failed: [], already: h.n, alreadyLine: bankAlreadyLine(h), dismiss: "bankReportOk", repeat: repN};
    if (!b.rows.some(r => r.state === "ready" && (!ids || ids.includes(r.id)))){ toast(repN ? say(b.postReport) : bankAlreadyLine(h)); render(); return; }
    render();
  } } catch (e){}
  if (moved()) return;
  if (Bridge.st.allowImport === false){ toast("Posting is switched off in the bridge settings (AllowImport)."); return; }
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId);
  b.busy = "Checking the ledgers\u2026"; render();
  const readyBefore = new Set(b.rows.filter(r => r.state === "ready").map(r => r.id));
  // (next-fix-basics-2, F5) the ledger list is the one the page holds (FinCom's copy), the same the number on the button
  // was counted with: nothing is read before posting, and a ledger FinCom has not read yet is said ("Update from Tally")
  // posting uses the confirmed ledger only (src/js/60): not chosen, guessed, or gone from Tally → nothing is posted
  if (!acc || !bankLedgerReady(co, acc)){ b.busy = ""; toast(bankLedgerWhy(co, acc) || "Choose the Tally ledger for this bank account first (the set-up line at the top)."); render(); return; }
  // (the second review) a statement whose number is not its account's is never posted into that account's ledger
  if (bankStmtWhy(co, acc, st)){ b.busy = ""; toast(bankStmtWhy(co, acc, st)); render(); return; }
  acc.ledger = bankLedgerReady(co, acc);
  // guard 1: this computer's own record of lines already posted (bankGuard1, src/js/96-bank-decide.js: loaded above, needPart)
  if ((ids = bankGuard1(b, ids)) === false){ b.busy = ""; render(); return; }
  // guard 2 (next-dup-cloud-only, the owner, 23-Nov-2026, "it should flow"): never a read of Tally before posting. This
  // bank ledger is looked at in FinCom's cloud copy only (dupCopy), around the dates being posted: a line the copy already
  // has (FinCom's tag, the reference or the amount near its date: matchTallyBook) is In Tally quietly, with Tally's
  // voucher, not posted; the others go. No data, the copy not there or not answering: all go, nothing said
  const toCheck = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id)));
  if (toCheck.length){
    const dsAll = toCheck.map(r => r.date).filter(Boolean).sort(), today = new Date().toISOString().slice(0, 10);
    const from = addDays(dsAll[0], -15), to = addDays(dsAll[dsAll.length - 1] > today ? dsAll[dsAll.length - 1] : today, 7);
    let pre = null;
    b.busy = "Looking at " + acc.ledger + " in FinCom\u2019s copy of Tally before posting\u2026"; render();
    try { pre = yield dupCopy(co, ledgerLinesUrl(tname, acc.ledger, from, to)); } catch (e){ pre = null; }
    // (never a cancelled or an Optional voucher: not in the books, the owner's case of 24-Nov-2026)
    if (pre && Array.isArray(pre.vouchers)) pre = Object.assign({}, pre, {vouchers: pre.vouchers.filter(v => !/^yes$/i.test((v && v.cancelled) || "") && !/^yes$/i.test((v && v.optional) || ""))});
    // (only what the copy has is matched: a copy with nothing for these days leaves the bank book as it was, and a look
    // before posting never marks a posted line as gone from Tally: the copy may simply not hold that day)
    if (pre && !copyNotCovered(pre) && [].concat(pre.vouchers || []).length) try {
      yield syncBankBookFromTally(true, {from, to, rows: toCheck, pre});
      toCheck.forEach(r => { const k = fpHash(r.fp || r.id); if (r.state === "intally" && (!b.postedTags[k] || /^optional:/.test(b.postedTags[k]))) b.postedTags[k] = "tally:" + new Date().toISOString(); });
      saveBank({posted: true});
    } catch (e){ /* posted all the same */ }
  }
  // guard 3: a line that does not agree with the statement's running balance was probably misread, so it is not posted
  // (a line a person checked goes, while its amount is the one checked; changed since: held again, next-bank-amount-checked)
  b.rows.forEach(r => { if (r.amtOk && !bankAmtOkValid(r)){ delete r.amtOk; r.balOk = false; } });
  const misread = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id)) && r.balOk === false);
  misread.forEach(r => { r.state = "attention"; r.why = [r.needBal && (r.balance === null || r.balance === undefined) ? "Claude read this line without its balance, so it could not be checked against the running balance." : "This line does not agree with the statement\u2019s running balance, so it may have been misread. Check the amount against the bank statement before posting."]; });
  // (the lines of this press already in Tally: FinCom's record, its copy, or a finished posting of its cloud: postReconcile)
  const skipped = pressed.filter(r => ["intally", "sent"].includes(r.state) && !healed.has(r.id)).length, healN = pressed.filter(r => healed.has(r.id)).length;
  // (next-bank-none-left) every line of the press is counted with its own reason: the misread ones apart from the others
  // moved back (whose ledger Tally no longer has), and a line a person said is not the Tally entry it was matched to
  const misreadN = misread.length, movedBack = b.rows.filter(r => readyBefore.has(r.id) && ["attention", "suggested"].includes(r.state)).length - misreadN;
  const notTallyN = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id)) && !bankRepOpen(r) && r.notTally && !r.userSet).length;
  const leftN = {repeat: repN, misread: misreadN, notTally: notTallyN, already: healN};
  // checked again: a line marked Possible repeat that became ready during the awaits above is not sent
  let rows = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id)) && !bankRepOpen(r) && !(r.notTally && !r.userSet));
  const failed = [], xmlOf = new Map();
  let answered = null;          // Tally's answers, once the request came back (an error after that is not "Not sent")
  // (next-fix-basics-2, F5) each line by the ONE answer the number on the button was counted with (bankSendWhy, src/js/96)
  const sendWhy = r => (typeof bankSendWhy === "function" ? bankSendWhy(r, b) : "");
  const regSay = r => (typeof postRegLine === "function" && postRegLine(b.cid, r)) || "";   // (the posting register's words: src/js/98)
  rows = rows.filter(r => {
    const why0 = sendWhy(r), what = fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit);
    // 26-Oct-2026: a line whose ledger is this bank account's own is never posted (a Contra to and from itself)
    if (why0 === "own"){ dropOwnBank(r); failed.push({id: r.id, what, msg: OWN_BANK}); return false; }
    // 30-Oct-2026: a line of a batch Tally made only partly waits for Check with Tally (src/js/96); it is listed with
    // Tally's words, and goes again only once released (not found in Tally, or "post again" with the bridge looking first)
    // 19-Nov-2026: a line stored in review from a request Tally made none of (src/js/96 bankNoneHeal) goes again
    // (16-Dec-2026, F5) a line Tally holds in its Import Exceptions is counted apart (held), never "a check with Tally";
    // one stored before then gets its held words (src/js/96 bankHeldUp)
    if (why0 === "review"){ const hd = typeof bankHeldUp === "function" && bankHeldUp(r) && bankHeldFirm(r); failed.push({id: r.id, what, msg: r.postError || regSay(r) || "Needs a check with Tally", review: true, held: !!hd}); return false; }
    if (r.postReview && !r.release && typeof bankNoneHeal === "function") bankNoneHeal([r]);
    if (why0 === "ledger"){
      const miss = [r.ledger].concat(r.tdsAtPay ? [r.tdsLedger || bankLedgers(co).tds] : []).find(n => !exactLedger(n));
      const sug = suggestLedgers(miss || "", "party", 1);
      r.postError = "Ledger \u201c" + (miss || "(none)") + "\u201d is not in Tally" + (sug.length ? " (Tally has \u201c" + sug[0] + "\u201d)" : "") + (miss ? " as FinCom last read it (if it is there now: More \u203a Reload ledgers from Tally)" : "");
      failed.push({id: r.id, what, msg: r.postError, needLedger: true});
      return false;
    }
    if (why0 && why0 !== "vch"){ failed.push({id: r.id, what, msg: why0 === "nolist" ? "FinCom has no ledger list for this client yet (More \u203a Reload ledgers from Tally)" : r.postError || regSay(r) || (why0 === "posted" ? "Already sent to Tally (FinCom has Tally\u2019s voucher for it): not sent again" : "Not ready to post"), needLedger: why0 === "nolist"}); return false; }
    r.ledger = exactLedger(r.ledger);
    if (r.tdsAtPay) r.tdsLedger = exactLedger(r.tdsLedger || bankLedgers(co).tds);
    // re-review of the bank audit: a voucher that does not add up (a split with TDS at payment, a split other than the
    // amount) is held back on its own line, to Needs you; it never stops the others going (bankVoucherXml throws on it)
    let why = typeof bankLineProblem === "function" ? bankLineProblem(r) : "";
    if (!why) try { xmlOf.set(r.id, bankVoucherXml(r, acc, co)); } catch (e){ why = e.message; }
    if (why){
      r.postError = why; r.state = "attention"; r.why = [why.replace(/^[^:]*: /, "") + "."];
      failed.push({id: r.id, what: fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit), msg: why});
      return false;
    }
    return true;
  });
  if (!rows.length){
    b.busy = "";
    b.postReport = Object.assign({at: Date.now(), posted: 0, skipped, movedBack, failed, review: failed.filter(f => f.review && !f.held).length, held: failed.filter(f => f.held).length, dismiss: "bankReportOk"}, leftN);
    saveBank({rows: true});
    toast(say(b.postReport) || (skipped ? "Those entries are already in Tally; nothing new to post." : "Nothing to post."));
    render(); return;
  }
  const used = new Set(rows.map(r => r.ledger.toLowerCase()));
  const masters = b.newLed.filter(l => !l.sent && used.has(l.name.toLowerCase()));
  b.busy = "Posting " + entries(rows.length) + " to " + tname + "\u2026"; render();
  try {
    // (F1) the press: a posting that waits in FinCom's cloud is marked later, against the setting as it was now
    const pressAt = new Date().toISOString(), run0 = PostRun.cur;
    const j = yield Bridge.post({company: tname, client: co.id, ledger: acc.ledger,
      masters: masters.map(l => ({id: "led:" + l.name, xml: ledgerMasterXml(l)})),
      // round 15: bank: true tells bridge 2.1.8 to batch these by its bank-lines-per-request setting (bills carry nothing)
      vouchers: rows.map(r => ({id: r.id, xml: xmlOf.get(r.id), bank: true})),
      // 30-Oct-2026: lines a check with Tally released (src/js/96): the bridge on this computer lets each go once more
      // (it looks in Tally for it first); the cloud's queue judges releases itself
      released: postReleased(rows)}, pj => { b.busy = postingLine(pj, tname); refreshBusy(); },
      chk => bankAfterCheck(b.cid, st.id, chk, tname, run0.b || b));
    // B14: stopped by the check of the company this client may post to: nothing sent, the lines stay ready
    if (j.notAllowed){
      const why = ([].concat(j.results || []).find(x => x.notAllowed) || {}).message || postToProblem(co, tname);
      postStopped(why, co.id); b.busy = ""; b.postReport = Object.assign({at: Date.now(), posted: 0, skipped, movedBack, failed, notAllowed: plainMsg(why), dismiss: "bankReportOk", notSent: rows.length}, leftN);
      toast("Not sent to Tally: choose the Tally company " + co.name + " may post to."); render(); return;
    }
    const byId = answered = new Map([].concat(j.results || []).map(x => [x.id, x]));
    const now = new Date().toISOString();
    masters.forEach(l => { const x = byId.get("led:" + l.name); if (x && x.ok){ l.sent = true; l.sentAt = now; if (!x.existed) logPosting({what: "ledger", id: "led:" + l.name, action: postAltered(x) ? "altered" : "created", co: b.cid, ref: l.name, party: l.group || "", amount: 0, tally: {company: tname}, by: (Cloud.st && Cloud.st.email) || ""}); } else if (x) failed.push({what: "New ledger " + l.name, msg: x.message}); });
    let ok = 0, optionalN = 0;
    const posted = [], held = [], early = [], queued = [];
    // 26-Oct-2026: each line of a batch Tally took whole gets its id inferred (kept apart, marked so), and the job
    const guesses = typeof bankBatchGuesses === "function" ? bankBatchGuesses(j.results) : new Map(), jobId = (j.job && j.job.id) || "";
    // a request Tally took all but the lines its errors name: those say why, the others are posted (src/js/96)
    const split = typeof bankPartialSplit === "function" ? bankPartialSplit(j.results, new Map(rows.map(r => [String(r.id), r]))) : new Map();
    // (review 5) each line by the ONE answer a later result gets too (bankAnswer, src/js/96-bank-decide.js)
    const actx = {b, cid: b.cid, tname, now, pressAt, jobId, guesses, split};
    rows.forEach(r => {
      // (24-Nov-2026) an earlier posting's answer: FinCom's copy of Tally decides, never a new post (src/js/96-not-in-tally.js)
      const x1 = byId.get(r.id);
      if (x1 && x1.earlier){ early.push([r, x1]); return; }
      const a = bankAnswer(r, x1, actx), what = fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit);
      if (a.kind === "posted"){ ok++; posted.push(r); if (a.x && a.x.optional && !split.get(String(r.id))) optionalN++; }
      else if (a.kind === "held") queued.push(r);
      else if (a.kind === "guard") held.push(r);
      else failed.push(Object.assign({id: r.id, what, msg: a.kind === "unconfirmed" ? "Not confirmed by Tally yet \u2014 look in Tally before posting again" : r.postError}, a.kind === "review" ? {review: true, held: typeof bankHeldFirm === "function" && bankHeldFirm(r)} : {}));
    });
    learnRows(posted, "sent");
    // the page reloaded the statement while Tally worked (a sync from FinCom's cloud): the answers go onto the lines shown
    const nb = S.bank;
    if (nb && nb !== b && nb.cid === b.cid && nb.cur === st.id && Array.isArray(nb.rows)){
      bankPostCarry(rows, nb.rows);
      nb.postedTags = Object.assign({}, b.postedTags || {}, nb.postedTags || {});
      PostRun.cur.b = nb;          // (its saving from here is of the page reloaded, the same client and statement)
    }
    saveBank({rows: true, newLed: true, posted: true});
    // held back by the resend guard, or not answered here: that job's record on the bridge says whether Tally took them
    let already = null;
    if (held.length){
      const live = S.bank && S.bank.cid === b.cid && S.bank.cur === st.id ? S.bank : b, heldIds = new Set(held.map(r => r.id));
      already = typeof bankSentHeal === "function" ? yield bankSentHeal(b.cid, live.rows, tname, heldIds) : {n: 0, rows: []};
      const done = new Set(already.rows.map(r => r.id));
      live.rows.filter(r => heldIds.has(r.id) && !done.has(r.id)).forEach(r => failed.push({id: r.id, what: fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit), msg: r.postError, review: !!r.postReview, held: !!r.postReview && typeof bankHeldFirm === "function" && bankHeldFirm(r)}));
      if (live !== b) held.forEach(r => { if (!done.has(r.id) && r.postError) { const q = live.rows.find(z => z.id === r.id); if (q && q.state === "ready" && !q.postError) q.postError = r.postError; } });
      saveBank({rows: true, posted: true});
    }
    // (polish 2) its line goes into this toast and the report, the sales way (src/js/26 postSalesRun)
    // (review 3, H1) inside the run, on its bank data: marked and saved there, whatever is open meanwhile
    let ew = "";
    if (early.length && window.loadPart){
      try { yield window.loadPart("notintally"); ew = yield postEarlier("bank", co, early, tname, b); } catch (e){ ew = ""; }
      const lb = PostRun.cur.b || b;
      if (lb !== b && lb.cid === b.cid){ bankPostCarry(early.map(x => x[0]), lb.rows); lb.postedTags = Object.assign({}, b.postedTags || {}, lb.postedTags || {}); }
      saveBank({rows: true, posted: true}, lb);
    }
    const aN = already ? already.n : 0;
    b.postReport = {at: Date.now(), posted: ok, skipped, movedBack, failed, dismiss: "bankReportOk", company: tname, optional: optionalN, checking: !!j.checking,
      already: aN + healN, alreadyLine: aN ? bankAlreadyLine(already) : "", earlierN: early.length, review: failed.filter(f => f.review && !f.held).length, held: failed.filter(f => f.held).length, earlier: ew || "",
      // the posting went straight to the bridge and FinCom's cloud did not keep its record: said, never quiet
      unrecorded: j.recorded === false ? (j.recordWhy || "FinCom's cloud did not keep a record of this posting.") : "", queued: queued.length};
    Object.assign(b.postReport, leftN, {already: aN + healN});
    if (S.bank && S.bank !== b && S.bank.cid === b.cid) S.bank.postReport = b.postReport;
    toast(aN && !ok && !failed.length && !ew && !queued.length && !repN && !misreadN && !movedBack && !notTallyN && !skipped && !healN ? bankAlreadyLine(already) : say(b.postReport) || ok + " posted to Tally.");
    if (!failed.length && !b.rows.some(r => r.state === "ready")) b.filter = "done";
    b.afterPost = !j.checking && !j.viaCloud;
    b.tallyLook = null;          // Tally has changed: the next posting looks again
  } catch (e){
    if (e && e.code === "cancelled") toast(e.message);
    else {
      // (next-bank-none-left) the bridge or the cloud did not answer: each line of the request is listed with why, ready
      // (after Tally answered: from the answers in hand, a line Tally took counted posted, never "Not sent")
      const why = "Not sent: " + plainMsg(e.message || ""), listed = new Set(failed.map(f => f.id)), live = S.bank && S.bank.cid === b.cid ? S.bank : b;
      // a line Tally made (the answer in hand) whose marking did not finish is marked posted now, so a second press
      // cannot send it again (never left to the resend guard)
      if (answered){
        const at = new Date().toISOString();
        rows.forEach(r => { const q = live.rows.find(z => z.id === r.id) || r, x = answered.get(r.id);
          if (q.state !== "ready" || !x || x.earlier || x.held || !(postAlready(x) || (x.ok && postTaken(x)))) return;
          try { bankPosted(b.cid, q, Object.assign({}, x, {ok: true}), tname, at, {quiet: true}); }
          catch (e2){ q.state = "sent"; q.sentAt = at; q.postError = ""; (live.postedTags = live.postedTags || {})[fpHash(q.fp || q.id)] = at; } });
        try { saveBank({rows: true, posted: true}); } catch (e2){}
      }
      let took = 0;
      rows.forEach(r => {
        const q = live.rows.find(z => z.id === r.id) || r, x = answered && answered.get(r.id);
        if (answered && ["sent", "intally"].includes(q.state)){ took++; return; }
        if (listed.has(r.id)) return;
        failed.push({id: r.id, what: fmtDate(r.date) + " " + (r.dec.name || "") + " " + INR.format(r.debit || r.credit), msg: !answered ? why : plainMsg(q.postError || (x && !x.ok && x.message) || "") || "Tally answered, but FinCom could not finish marking this line (" + plainMsg(e.message || "") + "): check it in Tally before posting again."});
      });
      b.postReport = Object.assign({at: Date.now(), posted: took, skipped, movedBack, failed, dismiss: "bankReportOk"}, leftN);
      toast("Posting failed: " + String(e.message || "").replace(/\.?$/, ".") + (say(b.postReport) ? " " + say(b.postReport) : ""));
    }
  }
  b.busy = "";
  render();
  // (the balance looked at after posting: only while this client's statement is the one open)
  if (b.afterPost){ b.afterPost = false; if (S.bank === b) try { yield checkBankBalance({quiet: true, tname, closeOnly: true}); } catch (e){} }
}
async function checkBillsInTally(onlyUnconfirmed){
  const co = CO();
  const tname = await ensureTallyCompany(co);
  if (!tname) return;
  const sent = Object.values(D().entries).filter(e => e.status === "approved" && e.x.invoiceDate && (onlyUnconfirmed ? (!e.exportedAt && e.postUnconfirmed) : (e.exportedAt || e.postUnconfirmed)));
  if (!sent.length){ toast("No bills are marked as sent."); return; }
  S.billCheck = {busy: true}; render();
  try {
    const dates = sent.map(e => e.x.invoiceDate).sort();
    const vt = co.voucherType || "Journal";
    const j = await tallyCall(co, "/vouchers?company=" + encodeURIComponent(tname) + "&from=" + isoToTally(addDays(dates[0], -5)) + "&to=" + isoToTally(addDays(dates[dates.length - 1] > new Date().toISOString().slice(0, 10) ? dates[dates.length - 1] : new Date().toISOString().slice(0, 10), 31)) + "&types=" + encodeURIComponent([...new Set([vt, "Purchase", "Journal", co.debitNoteType || "Debit Note"])].join(",")) + Bridge.pinQ(), null, 300000);
    const vs = [].concat(j.vouchers || []).filter(v => !/^yes$/i.test(v.cancelled || ""));
    const now = new Date().toISOString();
    const missing = [], wrongDate = [];
    let optional = 0;
    sent.forEach(e => {
      const hit = vs.find(v => String(v.narration || "").includes("TDSDesk:" + e.id)) ||
        vs.find(v => norm(v.reference) === norm(e.x.invoiceNo) && (norm(v.party) === norm(e.partyLedger) || [].concat(v.entries || []).some(en => norm(en.ledger) === norm(e.partyLedger))));
      e.tallyCheck = {at: now, found: !!hit, optional: !!(hit && /^yes$/i.test(hit.optional || "")), company: tname};
      if (hit && !e.exportedAt){ e.exportedAt = now; e.postUnconfirmed = null; e.postError = ""; e.postVerified = true; e.postedOptional = e.tallyCheck.optional; e.postedInto = tname; }
      if (hit && e.tallyCheck.optional) optional++;
      if (hit && String(hit.date || "") !== isoToTally(e.x.invoiceDate)){ e.tallyCheck.wrongDate = String(hit.date || ""); wrongDate.push({no: e.x.invoiceNo, party: e.x.vendorName, want: e.x.invoiceDate, got: tallyToIso(hit.date)}); }
      if (!hit) missing.push(e);
      Store.saveEntry(co.id, e);
    });
    S.billCheck = {at: now, checked: sent.length, found: sent.length - missing.length, optional, missing: missing.map(e => e.id), wrongDate, company: tname};
  } catch (err){ S.billCheck = {error: err.message}; }
  render();
}
// (next-fix-basics-2, F5) ONE answer to "does this approved bill go when Post is pressed?", for the number on the Post page
// (app/src/screens/Post.jsx) and for what postBillsToTally sends: "" when it goes, else "guessed" (a Client setup ledger
// only guessed: billGuessedWhy) or "ledger" (a ledger not in the ledger list FinCom holds: it may be in Tally already and
// not read yet, said with Update from Tally, and the bill stays Approved)
// (no ledger list held at all: "nolist", nothing goes, said with Update from Tally, the bank lines' rule)
function billLedgerMiss(e){ const held = hasLedgerList(); return ((e && e.snapshot && e.snapshot.lines) || []).find(l => !l.ledger || (held && !exactLedger(l.ledger))) || null; }
function billSendWhy(e, co){
  if (!e || e.status !== "approved" || e.exportedAt) return "state";
  if (co && billGuessedWhy(e, co)) return "guessed";
  // (the second review) no ledger list held: nothing to check the bill's ledgers against, so it does not go ("nolist")
  if (!hasLedgerList()) return "nolist";
  if (billLedgerMiss(e)) return "ledger";
  return "";
}
// Update from Tally for a ledger FinCom has not read yet (pressed by a person; never part of a posting)
async function billLedgersUpdate(cid){
  cid = cid || S.coId;
  toast("Reading the ledger list from Tally\u2026");
  const r = await Ledgers.load(cid, {force: true});
  toast(r.ok ? r.n + " ledgers read from Tally." : "Could not read the ledgers: " + r.err);
  if (S.billPost && S.billPost.needLedger) S.billPost.needLedger = S.billPost.needLedger.filter(x => { const e = (S.data[cid] || {entries: {}}).entries[x.id]; return e && billLedgerMiss(e); });
  refreshStats(cid); render();
}
// the client the press was for (cid): refused when another client is open now (nothing posted)
function postForOther(cid, what){
  if (!cid || S.coId === cid || (PostRun.cur && PostRun.cur.cid === cid)) return false;   // (a part of that client's own run)
  toast((what || "Post") + " was pressed for " + ((S.companies[cid] || {}).name || "another client") + ", but " + ((CO() || {}).name || "another client") + " is open now, so nothing was posted. Press Post again.");
  return true;
}
// (next-fix-basics-2, the second review) the run is bound to the client of the press, the open one when none is named
// (the classic Post: doAct("billPost")): its bills, ledger list, bank data and saving are that client's to the end,
// whatever is opened meanwhile (PostRun, src/js/00-core.js)
function postBillsToTally(opts){
  opts = opts || {};
  if (postForOther(opts.cid)) return Promise.resolve();
  const cid = opts.cid || S.coId;
  if (!cid || !CO(cid)) return Promise.resolve();
  return PostRun.run({cid, b: S.bank && S.bank.cid === cid ? S.bank : null, what: "bills"}, postBillsRun(opts));
}
function* postBillsRun(opts){
  const co = CO();
  if (!(yield* needPart("bankdecide", () => typeof billAnswer === "function", t => { S.billPost = t ? {busy: t} : null; render(); }))) return;
  // (its bank data, for the new ledgers waiting: loaded while it is still the client open, never over another's page)
  if (!B() && S.coId === co.id){ yield loadBank(co.id); PostRun.cur.b = S.bank && S.bank.cid === co.id ? S.bank : null; }
  const tname = yield ensureTallyCompany(co);
  if (!tname) return;
  // (review 3, M7) no ledger list held: FinCom's cloud copy loaded once first (never Tally), only then refused
  if (!hasLedgerList() && typeof TCloud === "object" && TCloud.on()){
    S.billPost = {busy: "Loading " + co.name + "\u2019s ledger list from FinCom\u2019s cloud\u2026"}; render();
    try { yield Ledgers.load(co.id, {fresh: true, cloudOnly: true}); } catch (e){}
    S.billPost = null;
  }
  // round 17a: a bill a finished posting of FinCom's cloud already put in Tally is marked first, so it is not sent again
  if (typeof postRegReady === "function") yield postRegReady(co.id);   // (the bills in step with the posting register first: src/js/98)
  if (typeof postReconcile === "function") postReconcile(co.id);
  // (next-fix-basics-2, F5) the ledger list FinCom holds, the one the Post page counted with: nothing read before posting
  autoMapCompanyLedgers(co);
  // round 17a: never a bill the newest posting of FinCom's cloud put in Tally, holds for review, is still sending, or is
  // looking for (each is settled there, not sent again from here)
  const jobSt = typeof postJobStates === "function" ? postJobStates(co.id) : new Map();
  // (review 7, M1) nor one sent whose answer never came or needs a look (postUnconfirmed): settled on the Post page first
  let list = Object.values(D().entries).filter(e => e.status === "approved" && !e.exportedAt && !e.postUnconfirmed && (!opts.ids || opts.ids.includes(e.id))
    && !((v => v.st === "posted" ? !postOld(e, v.job) : ["review", "unknown", "sending"].includes(v.st))(jobSt.get(String(e.id)) || {}))).sort(byDate);
  if (!list.length){ S.billPost = null; toast(opts.ids && opts.ids.some(id => (D().entries[id] || {}).postUnconfirmed) ? "Sent before, not confirmed by Tally yet: look in Tally\u2019s Day Book and settle it on the Post page; it is not sent twice." : "No approved entries are waiting."); render(); return; }
  canonicalizeBills(list, co.id);
  // review 21c: a bill whose GST, TDS or expense ledger comes from a Client setup choice that is only guessed waits,
  // with the one-line reason; nothing of it is sent (src/js/60 billGuessedWhy)
  const guessed = list.map(e => [e, billGuessedWhy(e, co)]).filter(x => x[1]);
  if (guessed.length){
    const why = guessed[0][1] + (guessed.length > 1 ? " (" + guessed.length + " bills)" : "") + " Confirm it in Client setup.";
    list = list.filter(e => !guessed.some(x => x[0] === e));
    postStopped(why, co.id);
    if (!list.length){ S.billPost = {notAllowed: plainMsg(why), company: ""}; toast(why); refreshStats(co.id); render(); return; }
  }
  // round 19: the second-send test (a typed REMOTEID) adds test entries: asked once, naming the company, unless Post
  // asked already (postAllToTally: opts.trialOk); No: nothing sent, the bills stay waiting
  if (!opts.trialOk && typeof remoteIdTrial === "function" && remoteIdTrial(co) && typeof postTrialConfirm === "function"){
    S.billPost = null; render();
    if (!(yield postTrialConfirm(co, list.length))){ toast("Nothing sent: the test posting was cancelled."); render(); return; }
  }
  const failed = [];
  // (F7e of the review of 03-Dec-2026) a bill with a ledger the list FinCom holds does not have stays Approved (it may be in
  // Tally and not read yet): said as needing a ledger FinCom has not read yet, with Update from Tally; never sent back out
  // (the second review) no ledger list held for the client: nothing goes (as bank lines, "nolist"), said with Update from
  // Tally, the bills stay Approved; never sent unchecked for Tally to refuse
  if (list.some(e => billSendWhy(e, co) === "nolist")){
    S.billPost = {done: true, ok: 0, bad: 0, failed: [], needLedger: [], nolist: list.length, company: tname, cid: co.id};
    toast("Nothing posted: FinCom has no ledger list for " + co.name + " yet, so it cannot check the bills' ledgers. Press Update from Tally, then post.");
    refreshStats(co.id); render(); return;
  }
  const blocked = list.filter(e => billSendWhy(e, co) === "ledger"), needLedger = blocked.map(e => ({id: e.id, no: e.x.invoiceNo, party: e.x.vendorName, ledger: (billLedgerMiss(e) || {}).ledger || ""}));
  blocked.forEach(e => { e.postError = "Needs a ledger FinCom has not read yet: “" + ((billLedgerMiss(e) || {}).ledger || "(none)") + "” (Update from Tally, then post)"; Store.saveEntry(co.id, e); });
  const needWords = blocked.length ? blocked.length + (blocked.length === 1 ? " needs a ledger FinCom has not read yet" : " need a ledger FinCom has not read yet") : "";
  let todo = list.filter(e => !blocked.includes(e));
  if (!todo.length){ S.billPost = {done: true, ok: 0, bad: 0, failed: [], needLedger, company: tname}; toast("Nothing posted: " + needWords + ". Press Update from Tally, then post."); refreshStats(co.id); render(); return; }
  S.billPost = {busy: "Checking FinCom’s copy of Tally for bills already booked…"}; render();
  try {
    const now = new Date().toISOString();
    let dup = [], checkNote = "";
    // next-dup-cloud-only (the owner, 23-Nov-2026, "it should flow"): never a read of Tally before posting. Bills already
    // in Tally are looked for in FinCom's cloud copy only (dupCopy): one found there is marked In Tally quietly, not posted;
    // the others go. No data, the copy not there or not answering: all go, nothing said
    const ds = todo.map(e => e.x.invoiceDate).filter(Boolean).sort();
    if (ds.length){
      const vt = co.voucherType || "Journal";
      let j0 = null;
      try { j0 = yield dupCopy(co, "/vouchers?company=" + encodeURIComponent(tname) + "&from=" + isoToTally(addDays(ds[0], -5)) + "&to=" + isoToTally(addDays(ds[ds.length - 1], 5)) + "&types=" + encodeURIComponent([...new Set([vt, "Purchase", "Journal", co.debitNoteType || "Debit Note"])].join(","))); } catch (e){ j0 = null; }
      // (never a cancelled or an Optional voucher: not in the books, the owner's case of 24-Nov-2026)
      const vs0 = [].concat((j0 && j0.vouchers) || []).filter(v => !/^yes$/i.test(v.cancelled || "") && !/^yes$/i.test(v.optional || ""));
      const has = (v, e) => String(v.narration || "").includes("TDSDesk:" + e.id) || [].concat(v.entries || []).some(en => norm(en.ledger) === norm(e.partyLedger) && [].concat(en.bills || []).some(bl => norm(bl.name) === norm(e.x.invoiceNo)))
        || (norm(v.reference) === norm(e.x.invoiceNo) && norm(v.party) === norm(e.partyLedger));
      todo.forEach(e => {
        const v = vs0.find(x => has(x, e)); if (!v) return;
        e.postNote = "Already in Tally"; e.postedInto = tname; PostCheck.markIn(co, e, v); dup.push(e);
      });
      todo = todo.filter(e => !dup.includes(e));
    }
    let ok = 0, optionalN = 0, unverified = 0, altered = 0, checkFailed = 0, byReplyN = 0, replyWords = "", ew = "";
    const masterWords = [];
    if (todo.length){
      const used = new Set(todo.flatMap(e => e.snapshot.lines.map(l => String(l.ledger).toLowerCase())));
      const masters = B() ? B().newLed.filter(l => !l.sent && used.has(l.name.toLowerCase())) : [];
      S.billPost = {busy: "Posting " + entries(todo.length) + " to " + tname + "…"}; render();
      const pressAt = new Date().toISOString();   // (F1) the press (a posting that waits in FinCom's cloud is marked later)
      const j = yield Bridge.post({company: tname, client: co.id, masters: masters.map(l => ({id: "led:" + l.name, xml: ledgerMasterXml(l)})), vouchers: todo.map(e => ({id: e.id, xml: voucherXml(e, co)})), released: postReleased(todo)},
        pj => { S.billPost = {busy: postingLine(pj, tname)}; refreshBusy(); }, chk => billsAfterCheck(co.id, chk, tname));
      // B14: stopped by the check of the company this client may post to: nothing was sent, not Tally's reason; the
      // bills stay waiting under Post to Tally, as they were
      if (j.notAllowed){
        const why = ([].concat(j.results || []).find(x => x.notAllowed) || {}).message || postToProblem(co, tname);
        postStopped(why, co.id); S.billPost = {notAllowed: plainMsg(why), company: tname};
        toast("Not sent to Tally: choose the Tally company " + co.name + " may post to.");
        refreshStats(co.id); render(); return;
      }
      const byId = new Map([].concat(j.results || []).map(x => [x.id, x]));
      replyWords = typeof postReply === "function" ? postReply(Array.from(byId.values())).text : "";   // round 14c (C7): Tally's reply words
      masters.forEach(l => { const x = byId.get("led:" + l.name); if (x && x.ok){ l.sent = true; l.sentAt = now; } if (x) masterWords.push({name: l.name, word: x.ok ? postWord(x) : "Failed: " + plainMsg(x.message)});
        if (x && x.ok && !x.existed) logPosting({what: "ledger", id: "led:" + l.name, action: postAltered(x) ? "altered" : "created", co: co.id, ref: l.name, party: l.group || "", amount: 0, tally: {company: x.company || tname}, by: (Cloud.st && Cloud.st.email) || ""}); });
      saveBank({newLed: true});
      // a voucher number another supplier already used: try once more with this supplier's initials added
      const clash = todo.filter(e => { const x = byId.get(e.id); return x && !x.ok && !postAlready(x) && !postCheckFail(x) && /already\s+exists/i.test(x.message || "") && co.vchNumbering !== "tally"; });
      if (clash.length){
        clash.forEach(e => { e.vchNo = (e.x.invoiceNo || "B") + "/" + initialsOf(e.x.vendorName || e.partyLedger); });
        S.billPost = {busy: "Voucher numbers already used in Tally: trying " + clash.length + " again with the supplier’s initials…"}; render();
        try {
          const j2 = yield Bridge.post({company: tname, client: co.id, masters: [], vouchers: clash.map(e => ({id: e.id, xml: voucherXml(e, co)}))}, null, chk => billsAfterCheck(co.id, chk, tname));
          [].concat(j2.results || []).forEach(x => byId.set(x.id, x));
        } catch (err){ /* reported below as refused */ }
      }
      const early = [];
      // (review 5) each bill by the ONE answer a later result gets too (billAnswer, src/js/96-bank-decide.js)
      const bctx = {cid: co.id, tname, now, pressAt};
      todo.forEach(e => {
        const x = byId.get(e.id);
        if (x && x.earlier){ early.push([e, x]); return; }   // (24-Nov-2026) an earlier posting's answer: src/js/96-not-in-tally.js
        const k = billAnswer(e, x, bctx);
        if (k === "already") dup.push(e);
        else if (k === "checkFailed") checkFailed++;
        else if (k === "posted"){ ok++; if (postAltered(x)) altered++; else if (x.verified !== true && x.byReply === true) byReplyN++; if (x.optional) optionalN++; }
        else if (k === "unverified"){ unverified++; failed.push({id: e.id, no: e.x.invoiceNo, party: e.x.vendorName, msg: "Not confirmed by Tally yet", unread: true}); }
        else if (k !== "held") failed.push({id: e.id, no: e.x.invoiceNo, party: e.x.vendorName, msg: e.postError});
        Store.saveEntry(co.id, e);
      });
      // (polish 2) its line goes into this toast and S.billPost, the sales way (src/js/26 postSalesRun)
      if (early.length && window.loadPart) try { yield window.loadPart("notintally"); ew = yield postEarlier("bill", co, early, tname); } catch (e){ ew = ""; }
    }
    // (review 8, L4) an answer not confirmed by Tally is counted once (unverified), never as not posted too
    S.billPost = {done: true, ok, bad: failed.filter(f => !f.unread).length, dup: dup.length, failed, optional: optionalN, unverified, altered, byReply: byReplyN, checkFailed, masters: masterWords, company: tname, checkNote,
      reply: replyWords, earlier: ew || "", needLedger};
    const rest = (needWords ? ", " + needWords + " (Update from Tally, then post)" : "") + (dup.length ? ", " + dup.length + " already there" : "") + (checkFailed ? ", " + checkFailed + " not posted: Tally could not be checked first" : "") + (S.billPost.bad ? ", " + S.billPost.bad + " not posted" : "") + (unverified ? ", " + unverified + " not confirmed by Tally yet (look in Tally\u2019s Day Book)" : "");
    toast((ok || !ew ? ok + " posted to " + tname + (altered ? " (" + altered + " altered in Tally)" : "") + (optionalN ? " (" + optionalN + " as Optional vouchers)" : "") + rest + (ew ? "; " + ew : "") : ew + rest) + ".");
  } catch (e){
    if (e && e.code === "cancelled"){ S.billPost = {cancelled: e.message}; toast(e.message); }
    else { S.billPost = {error: e.message, failed}; toast("Posting failed: " + e.message); }
  }
  refreshStats(co.id); render();
}
// a bill Tally has: marked as posted, with Tally's voucher. o (round 17a): {by, quiet} for a posting marked afterwards from
// FinCom's cloud (postReconcile): who pressed Post there, and no second record in this browser's posting log
function billPosted(cid, e, x, tname, now, o){
  o = o || {};
  const who = o.by || (Cloud.st && Cloud.st.email) || "";
  if (!o.quiet) logPosting({what: "bill", id: e.id, action: postAltered(x) ? "altered" : "posted", co: cid, ref: e.x.invoiceNo, party: e.x.vendorName, amount: num(e.x.total), tally: {guid: x.guid || "", masterId: x.masterId || "", vchType: x.vchType || "", vchDate: x.vchDate || "", company: x.company || tname}, by: who});
  delete e.release; delete e.postJobNew; if (e.deletedInTally) delete e.deletedInTally.verified; e.exportedAt = now; e.postError = ""; e.postUnconfirmed = null; e.postCheckFailed = null; e.postedVia = "bridge"; e.postedInto = x.company || tname; e.postedOptional = !!x.optional; if (o.earlier) delete e.sentOptional; else e.sentOptional = sentOptionalAt(CO(cid), "", o.queuedAt || x.sentAt || now); e.postVerified = x.verified === true; e.postAltered = postAltered(x); e.tallyVchNo = x.vchNumber || "";
  // round 17a: posted by Tally's reply (bridge 2.1.8 does not read back): in Tally (billInTally), said so
  e.postByReply = x.verified !== true && x.byReply === true;
  e.tally = {guid: x.guid || "", masterId: x.masterId || "", vchType: x.vchType || "", vchDate: x.vchDate || "", at: now, by: who, company: x.company || tname};
  // round 15 (B1): bridge 2.1.8 says Tally's exact voucher id (one voucher a request) or the batch's last id: kept here
  const mk = typeof postTallyMark === "function" ? postTallyMark(x, {company: x.company || tname, at: now, by: o.by || postMyName()}) : null;
  if (mk) Object.assign(e.tally, mk);
  // the owner's spec of 04-Oct (B): Tally's reply kept on the bill, so the Post page says it in one sentence wherever the
  // posting came from (postReplySentence, src/js/62); a result without counts keeps nothing
  const rep = {};
  ["created", "altered", "ignored", "exceptions", "errors", "lastVchId"].forEach(k => { if (x[k] != null && x[k] !== "") rep[k] = x[k]; });
  if (Object.keys(rep).length){ rep.ok = true; if (x.message) rep.message = String(x.message).slice(0, 300); e.tally.reply = rep; }
}
// already in Tally (bridge 2.1.4 checks Tally for the same party, bill no., date and amount at every posting): marked as
// in Tally with Tally's voucher, as a verified posting is, and said "Already in Tally"
function billAlready(cid, e, x, tname, now){
  billPosted(cid, e, Object.assign({}, x, {ok: true, verified: true, vchNumber: x.vchNumber || x.vchNo || "", vchDate: x.vchDate || x.date || ""}), tname, now);
  e.postNote = "Already in Tally"; e.postAlreadyMsg = plainMsg(x.message) || "";
}
// a bill or bank line Tally took but has not confirmed (an old bridge's real not-found answer is one): never said to be in Tally
function billUnconf(){ return "Not confirmed by Tally yet, so it is not marked as posted. Look in Tally (Day Book, and Display More Reports \u2192 Exception Reports \u2192 Optional Vouchers). If it is not there, post it again."; }
// the bridge has read back the bills it put in Tally: the ones found count as posted now
function billsAfterCheck(cid, chk, tname){
  const d = S.data[cid];
  if (!d) return;
  const now = new Date().toISOString();
  let n = 0;
  [].concat((chk && chk.results) || []).forEach(x => {
    const e = d.entries[x.id];
    if (!e || e.exportedAt || !e.postUnconfirmed) return;
    if (postAlready(x)){ billAlready(cid, e, x, tname, now); n++; }
    else if (postTaken(x)){ billPosted(cid, e, x, tname, now); n++; }
    else { e.postUnconfirmed = Object.assign({}, e.postUnconfirmed, {pending: false}); e.postError = x.ok ? billUnconf() : "Failed: " + (plainMsg(x.message) || "not found in Tally"); }
    Store.saveEntry(cid, e);
  });
  if (S.billPost && S.billPost.done && n){ S.billPost.ok = (S.billPost.ok || 0) + n; S.billPost.unverified = Math.max(0, (S.billPost.unverified || 0) - n); S.billPost.failed = (S.billPost.failed || []).filter(f => !(f.unread && d.entries[f.id] && d.entries[f.id].exportedAt)); }
  refreshStats(cid); render();
}
// Set the company's voucher types in Tally to number vouchers automatically, so a repeated number can never stop a posting
const AUTO_TYPES = ["Purchase", "Journal", "Payment", "Receipt", "Contra", "Sales", "Debit Note", "Credit Note"];
async function setAutoNumbering(){
  const co = CO();
  const tname = await ensureTallyCompany(co);
  if (!tname) return;
  const ok = await askConfirm({title: "Set automatic voucher numbering in Tally?", ok: "Set it in Tally",
    body: '<p>In <b>' + esc(tname) + '</b>, these voucher types will number their vouchers automatically: ' + AUTO_TYPES.join(", ") + ".</p>" +
      '<p class="note">This changes the company in Tally for everyone who uses it. Vouchers already in Tally keep their numbers. Take a Tally backup first if you are unsure.</p>'});
  if (!ok) return;
  toast("Setting automatic numbering in " + tname + "\u2026");
  const xml = t => '<VOUCHERTYPE NAME="' + xesc(t) + '" ACTION="Alter">\n<NAME>' + xesc(t) + "</NAME>\n<NUMBERINGMETHOD>Automatic</NUMBERINGMETHOD>\n<PREVENTDUPLICATES>No</PREVENTDUPLICATES>\n</VOUCHERTYPE>\n";
  try {
    const j = await Bridge.post({company: tname, masters: AUTO_TYPES.map(t => ({id: "vt:" + t, xml: xml(t)})), vouchers: []});
    const res = [].concat(j.results || []);
    const done = res.filter(x => x.ok).map(x => x.id.slice(3)), bad = res.filter(x => !x.ok);
    if (done.length){
      co.vchNumbering = "tally"; co.vchAutoAt = new Date().toISOString(); Store.saveCompany(co);
      logPosting && logPosting({what: "setting", id: "vchauto", action: "automatic numbering", co: co.id, ref: done.join(", "), party: tname, amount: 0, tally: {company: tname}});
    }
    if (!done.length && bad.some(x => /Only VOUCHER, LEDGER or GROUP/.test(x.message || ""))){
      await askConfirm({title: "FinCom Bridge on the Tally computer needs updating", ok: "Got it", body:
        '<p>This needs FinCom Bridge 2.1. Install FinCom Bridge from the Tally page and run it on the computer where Tally runs.</p>' +
        '<p><b>Or set it in Tally yourself</b>, for each voucher type (Purchase, Journal, Payment, Receipt, Contra, Sales, Debit Note, Credit Note):</p>' +
        '<ol><li>Gateway of Tally \u2192 <b>Alter</b> \u2192 <b>Voucher Type</b>, and choose the type.</li><li>Set <b>Method of voucher numbering</b> to <b>Automatic</b>.</li><li>Press Ctrl + A to save.</li></ol>' +
        '<p class="note">Then come back here and press \u201cUse Tally\u2019s automatic numbers\u201d.</p>'});
      render(); return;
    }
    toast(done.length ? "Automatic numbering set in " + tname + " for " + done.join(", ") + "." + (bad.length ? " Not changed: " + bad.map(x => x.id.slice(3) + " (" + plainMsg(x.message) + ")").join(", ") + "." : "")
      : "Tally did not change the voucher types: " + (bad.map(x => plainMsg(x.message)).join("; ") || "no reply") + ".");
  } catch (e){ toast("Could not reach Tally: " + e.message); }
  render();
}
async function saveBridgeSetup(){
  let t = null;
  try { t = await blockText(BRIDGE_SETUP_ID); } catch (e){ t = null; }
  if (!t || !t.trim()){ toast("This copy of the app does not carry the setup file. Install FinCom Bridge from the Tally page."); return; }
  const raw = atob(t.trim());
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  saveFile("Setup-FinCom-Bridge.bat", new Blob([bytes], {type: "application/octet-stream"}));
  // its fingerprint, to compare with the one published in the FinCom repository (assets/bridge-setup.sha256)
  try { const h = await crypto.subtle.digest("SHA-256", bytes); S.bridgeSha = Array.from(new Uint8Array(h)).map(x => x.toString(16).padStart(2, "0")).join(""); } catch (e){ S.bridgeSha = ""; }
  toast("Saved. Run it on the computer where Tally runs; FinCom Bridge then shows its icon near the clock.");
  render();
}
// A day book exported from Tally and chosen in FinCom also becomes the bridge's copy of the company (1.13.7): sent in
// pieces of a few megabytes, month by month within the dates chosen (empty days are sent as empty, so the copy knows
// them). Parts can come one period at a time, in any order. Nothing here asks Tally anything
const BridgeSeed = {
  ymd(t){ return t.getFullYear() + String(t.getMonth() + 1).padStart(2, "0") + String(t.getDate()).padStart(2, "0"); },
  add(d, n){ return this.ymd(new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + n)); },
  company(){ const co = CO(); return (Bridge.openFor(co) || {}).name || co.tallyName || co.name; },
  async post(path, body, type){
    if (!(await Bridge.ensureProven())) throw new Error(Bridge.noProof());
    const c = Bridge.cfg();
    const r = await fetch(c.url.replace(/\/+$/, "") + path + Bridge.pinQ(), {method: "POST", headers: {"X-Bridge-Key": c.key, "Content-Type": type}, body, cache: "no-store"}).catch(e => { throw new Error(Bridge.say(null, (e && e.message) || String(e))); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(j.error || ("The bridge answered with error " + r.status));
    return j;
  },
  // the pieces: month by month from the first date to the last, whole days, about 8 MB at most
  pieces(text, range){
    const re = /<VOUCHER\b[\s\S]*?<\/VOUCHER>/g, days = new Map();
    let m;
    while ((m = re.exec(text))){ const d = (m[0].match(/<DATE>(\d{8})<\/DATE>/) || [])[1]; if (!d || (range.from && d < range.from) || (range.to && d > range.to)) continue; if (!days.has(d)) days.set(d, []); days.get(d).push(m[0]); }
    const all = Array.from(days.keys()).sort();
    const from = range.from || all[0], to = range.to || all[all.length - 1];
    if (!from || !to) return [];
    const out = [], LIMIT = 8e6;
    let ym = from.slice(0, 6);
    while (ym <= to.slice(0, 6)){
      const mEnd = this.ymd(new Date(+ym.slice(0, 4), +ym.slice(4, 6), 0)), a = from > ym + "01" ? from : ym + "01", z = to < mEnd ? to : mEnd;
      let start = a, buf = [], size = 0;
      for (let d = a; d <= z; d = this.add(d, 1)){
        const part = (days.get(d) || []).map(v => "<TALLYMESSAGE>" + v + "</TALLYMESSAGE>").join("");
        buf.push(part); size += part.length;
        if (d === z || size >= LIMIT){ out.push({from: start, to: d, body: "<ENVELOPE><BODY><DATA>" + buf.join("") + "</DATA></BODY></ENVELOPE>", n: (buf.join("").match(/<VOUCHER\b/g) || []).length}); start = this.add(d, 1); buf = []; size = 0; }
      }
      ym = this.add(mEnd, 1).slice(0, 6);
    }
    return out;
  },
  async send(file, onStep, range, name0){
    if (!Bridge.on()) return {skipped: Bridge.say(null, "FinCom Bridge is not connected")};
    const name = name0 || this.company();
    if (!name) return {skipped: "no Tally company name"};
    const pieces = this.pieces(await Books.text(file), range || {});   // UTF-16 too (file.text() is UTF-8 only)
    if (!pieces.length) return {skipped: "no entries in the file for those dates"};
    let n = 0;
    for (let i = 0; i < pieces.length; i++){
      const x = pieces[i];
      if (onStep) onStep("Giving the day book to the bridge’s copy (" + (i + 1) + " of " + pieces.length + "); Tally is not asked anything…");
      const j = await this.post("/seed?company=" + encodeURIComponent(name) + "&from=" + x.from + "&to=" + x.to, x.body, "text/plain; charset=utf-8");
      if (j.skipped) return {skipped: j.skipped};
      n += num(j.entries);
    }
    return {entries: n, from: pieces[0].from, to: pieces[pieces.length - 1].to};
  },
  // opening balances from a trial balance file, for the bridge's copy
  async opening(asOn, led){
    if (!Bridge.on()) return {skipped: Bridge.say(null, "FinCom Bridge is not connected")};
    return this.post("/seedbal?company=" + encodeURIComponent(this.company()), JSON.stringify({openAsOn: asOn, ledgers: Object.entries(led).map(([name, x]) => ({name, parent: x.parent || "", open: String(x.open)}))}), "application/json");
  }
};
// A trial balance exported from Tally (Display > Trial Balance, ledgers shown, Ctrl+E > XML): each ledger's closing
// balance on that day, which is the opening balance of the next. Debit is kept as Tally keeps it (negative)
const TBFile = {
  GROUPS: /^(capital account|reserves & surplus|loans \(liability\)|secured loans|unsecured loans|bank od a\/c|bank occ a\/c|current liabilities|duties & taxes|provisions|sundry creditors|fixed assets|investments|current assets|bank accounts|cash-in-hand|deposits \(asset\)|loans & advances \(asset\)|stock-in-hand|sundry debtors|branch \/ divisions|misc\. expenses \(asset\)|suspense a\/c|sales accounts|purchase accounts|direct incomes|direct expenses|indirect incomes|indirect expenses|grand total|total|opening stock|closing stock|difference in opening balances)$/i,
  read(text, b){
    // a ledger's name as every reader takes it (server/_shared/names.js): "MCS Project Pvt Ltd&amp;#13;&amp;#10;" in a
    // trial balance is the master "MCS Project Pvt Ltd", not a twin of it (migration-9)
    const unesc = t => namesClean(t);
    const groups = new Set(Object.keys((b && b.groups) || {}).map(g => g.toLowerCase()));
    const known = new Set(Object.keys(Object.assign({}, (b && b.map) || {}, (b && b.under) || {}, (b && b.ledInfo) || {})));
    const names = [], re = /<DSPACCNAME>[\s\S]*?<DSPDISPNAME>([\s\S]*?)<\/DSPDISPNAME>[\s\S]*?<\/DSPACCNAME>\s*<DSPACCINFO>([\s\S]*?)<\/DSPACCINFO>/g;
    const amt = (s, tag) => { const m = s.match(new RegExp("<" + tag + ">\\s*([-0-9.,]*)\\s*</" + tag + ">")); return m && m[1] ? Math.abs(num(m[1].replace(/,/g, ""))) : 0; };
    let m, groupsSeen = 0;
    while ((m = re.exec(text))){
      const name = unesc(m[1]);
      if (!name) continue;
      if (!known.has(name) && (this.GROUPS.test(name) || groups.has(name.toLowerCase()))){ groupsSeen++; continue; }
      const dr = amt(m[2], "DSPCLDRAMTA"), cr = amt(m[2], "DSPCLCRAMTA");
      names.push({name, open: r2(cr - dr)});
    }
    return {rows: names, groupsSeen};
  },
  // build 195: a trial balance whose ledgers are mostly unknown here is another company's: refused (with why). Only
  // when this client's ledgers are known (from the day book or the masters)
  foreign(r, b){
    const known = new Set(Object.keys(Object.assign({}, (b && b.map) || {}, (b && b.under) || {}, (b && b.ledInfo) || {})));
    if (known.size < 10 || r.rows.length < 10) return "";
    const hit = r.rows.filter(x => known.has(x.name)).length;
    return hit / r.rows.length < 0.5 ? "Only " + hit + " of its " + r.rows.length + " ledgers are in this client\u2019s books. Export the trial balance of this client\u2019s company in Tally." : "";
  }
};
// build 195: the books against Tally's own trial balance on a date: each ledger's opening plus the entries brought in
// must equal Tally's closing balance. Every ledger agrees: Ready. Otherwise the ledgers that differ, largest first
const TBCheck = {
  run(b, rows, on, file){
    const tb = b.tb || {}, led = tb.led || {}, m = b.meta || {};
    const base = { at: new Date().toISOString(), on, file };
    if (!tb.from || !Object.keys(led).length) return Object.assign(base, {ok: false, n: 0, list: [], why: "Bring in the opening balances (step 2) first; the check needs them."});
    if (on < tb.from || on > String(m.to || "")) return Object.assign(base, {ok: false, n: 0, list: [], why: "The trial balance is as on " + fmtDate(tallyDate(on)) + ", outside the books here (" + fmtDate(tallyDate(tb.from)) + " to " + fmtDate(tallyDate(m.to)) + ")."});
    const mv = MIS.moves(tb.from, on), inFile = {}, all = new Set();
    rows.forEach(x => { inFile[x.name] = r2(num(x.open)); all.add(x.name); });
    Object.keys(led).forEach(l => all.add(l)); Object.keys(mv).forEach(l => all.add(l));
    const list = [];
    all.forEach(l => {
      const books = r2(num((led[l] || {}).open) + ((mv[l] || {}).t || 0)), tally = inFile[l] || 0;
      if (Math.abs(books - tally) >= 1) list.push([l, tally, books, r2(books - tally)]);
    });
    list.sort((a, c) => Math.abs(c[3]) - Math.abs(a[3]));
    return Object.assign(base, {ok: !list.length, n: list.length, list: list.slice(0, 200), ledgers: all.size});
  }
};
// the one Tally company a client may post to (co.postTo, Client setup → Tally; review of 02-Oct-2026: Testing AAD's bill
// FA/ELEC/013 went into GARG SHEKHAR & COMPANY): "" when this company is allowed, else what to do
function postToProblem(co, company){
  if (!co) return "";
  // posting uses the confirmed choice only (src/js/60): a company found by FinCom (postToBy "auto") is confirmed first
  const ch = typeof choiceGet === "function" ? choiceGet(co, "postTo") : {value: co.postTo, state: "confirmed"};
  const to = String((ch && ch.value) || "").trim(), nm = x => ledNm(x).toLowerCase();
  if (!to) return "Choose the Tally company " + co.name + " may post to (Client setup \u2192 Tally). Nothing was posted.";
  if (ch.state !== "confirmed") return "Confirm the Tally company " + co.name + " posts to: " + to + " was found by FinCom and is not confirmed yet (Client setup \u2192 Tally). Nothing was posted.";
  if (company && nm(to) !== nm(company)) return co.name + " may post only to " + to + ", but " + company + " was about to receive it. Nothing was posted.";
  return "";
}
