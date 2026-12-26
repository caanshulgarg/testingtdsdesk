/* ================================================================== */
/* Firm account: the same data on every computer (Supabase)            */
/* ================================================================== */
const CLOUD_DEFAULT = {url: "https://nrtczucrlgalvtojwoes.supabase.co", key: "sb_publishable_HMkVf1jl9iOA8Xt4YaUezg_--4cIWVR", auto: true};
const CLOUD_CHUNK = 300;      // bank rows per record
// a login FinCom switched off from its console (banned in Supabase Auth; the sign-in function says reason user_off)
const SWITCHED_OFF = "This account is switched off. Contact FinCom support.";
function switchedOff(j){ return j && (j.reason === "user_off" || j.error_code === "user_banned" || /\bbanned\b/i.test(String(j.error || j.msg || j.error_description || ""))) ? SWITCHED_OFF : ""; }
const Cloud = {
  st: {state: "off", email: "", role: "", firm: "", lastSync: 0, pending: 0, error: "", busy: "", members: []},
  cfg(){ let c = {}; try { c = JSON.parse(lsGet("tdsdesk:cloud") || "{}"); } catch (e){}
    // a build tied to one database (the test site: staging) forgets an address kept from another, and its sign-in
    if (CLOUD_DEFAULT.lock && c.url && c.url !== CLOUD_DEFAULT.url){ c = {email: c.email || ""}; lsSet("tdsdesk:cloud", JSON.stringify(c)); lsDel("tdsdesk:cloudsess"); }
    return Object.assign({}, CLOUD_DEFAULT, c); },
  setCfg(p){ lsSet("tdsdesk:cloud", JSON.stringify(Object.assign(this.cfg(), p))); },
  sess(){ let s = null; try { s = JSON.parse(lsGet("tdsdesk:cloudsess") || "null"); } catch (e){} return s; },
  setSess(s){ if (s) lsSet("tdsdesk:cloudsess", JSON.stringify(s)); else lsDel("tdsdesk:cloudsess"); },
  on(){ return !!(this.sess() && this.sess().access_token); },
  marks(){ let m = {}; try { m = JSON.parse(lsGet("tdsdesk:cloudmarks") || "{}"); } catch (e){} return m; },
  // removals the user asked for (review of 02-Oct-2026: a client missing from this browser after a reload was sent as
  // deleted, and blanked all three clients of a firm). Only what is on this list is ever sent as deleted.
  dels(){ let m = {}; try { m = JSON.parse(lsGet("tdsdesk:clouddels") || "{}"); } catch (e){} return m; },
  setDels(m){ lsSet("tdsdesk:clouddels", JSON.stringify(m)); },
  // (quiet: set only while a copy from the server is being laid in, synchronously (takeClientHere and the like), so a
  // removal that comes from the server is not sent back; never while a row merely waits its turn (Live.applying), when a
  // person's own delete must still be recorded: the review of 8fc130d15, N4)
  quiet: false,
  delete(kind, cid, id, why){ if (this.quiet) return; const d = this.dels(); d[kind + "|" + (cid || "") + "|" + id] = {at: new Date().toISOString(), why: String(why || "").slice(0, 200)}; this.setDels(d); },
  setMarks(m){ lsSet("tdsdesk:cloudmarks", JSON.stringify(m)); },
  // reliability (11-Nov-2026; the cloud held requests for minutes and every poll's "busy" stayed set, the page silently
  // stale): no request to FinCom's cloud waits for ever. timed(ms, f, idle): f(signal, alive) is given up when its answer
  // has not started within ms, or when, once started, nothing more came for idle ms (alive() is called at the answer's
  // start and at each part of it: readText). A large answer that keeps coming (a backup, a whole client's books, a bank
  // statement on a slow line) is never cut for its size. The request itself is stopped where the browser can, and fails
  // with words a person can read; e.timedOut tells the callers that care. WAIT: 20 s for the answer to start (the
  // database itself gives up at 8 s) and between its parts; a save has one more second for each 8 KB it sends (a slow
  // office line), two minutes at most; a caller that knows better says so (opts.timeout, in ms: the answer's start)
  WAIT: 20000,
  waitFor(opts, body){ return num(opts && opts.timeout) > 0 ? num(opts.timeout) : Math.min(120000, this.WAIT + Math.round((body ? body.length : 0) / 8)); },
  timed(ms, f, idle){
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    let t = 0, no = null, started = false, done = false;
    const arm = (wait) => { clearTimeout(t); if (done) return; t = setTimeout(() => {
      const e = new Error("FinCom\u2019s cloud " + (started ? "stopped sending for " : "did not answer in ") + Math.round(wait / 1000) + " seconds (timed out). Check the internet and try again.");
      e.timedOut = true; done = true; no(e);
      try { if (ac) ac.abort(); } catch (x){}
    }, wait); };
    const late = new Promise((_, n) => { no = n; });
    const alive = () => { started = true; arm(idle || this.WAIT); };
    arm(ms);
    return Promise.race([Promise.resolve().then(() => f(ac ? ac.signal : undefined, alive)), late]).finally(() => { done = true; clearTimeout(t); });
  },
  // an answer's text, read part by part (each part keeps the wait alive); an answer without a stream, as text
  async readText(r, alive){
    if (!r || !r.body || typeof r.body.getReader !== "function" || typeof TextDecoder !== "function") return r.text();
    const rd = r.body.getReader(), dec = new TextDecoder(), out = [];
    for (;;){
      const {done, value} = await rd.read();
      if (done) break;
      if (alive) alive();
      out.push(dec.decode(value, {stream: true}));
    }
    out.push(dec.decode());
    return out.join("");
  },
  async authCall(path, body, wait){
    const c = this.cfg();
    const [r, j] = await this.timed(wait || this.WAIT, async (signal, alive) => {
      const r = await fetch(c.url.replace(/\/+$/, "") + "/auth/v1/" + path, {method: "POST", headers: {apikey: c.key, "Content-Type": "application/json"}, body: JSON.stringify(body), signal});
      alive();
      return [r, await r.json().catch(() => ({}))];
    }, wait);
    if (!r.ok){ const e = new Error(switchedOff(j) || j.error_description || j.msg || j.message || ("Sign-in failed (" + r.status + ")")); e.status = r.status; e.code = String(j.error_code || j.error || ""); throw e; }
    return j;
  },
  // through the sign-in function, which counts wrong passwords and locks the account after 5 (review item 21);
  // straight at Supabase Auth where that function is not deployed (the lock is then kept by the token hook alone)
  // the bot check's token (app/src/lib/bot.jsx), when the build has one: passed on to Supabase Auth
  async signInCall(email, password){
    const c = this.cfg(), captcha_token = window.fincomBot ? await window.fincomBot() : undefined, direct = () => this.authCall("token?grant_type=password", {email, password, gotrue_meta_security: captcha_token && {captcha_token}});
    let r;
    try { r = await fetch(c.url.replace(/\/+$/, "") + "/functions/v1/signin", {method: "POST", headers: {apikey: c.key, "Content-Type": "application/json"}, body: JSON.stringify({email, password, captcha_token})}); }
    catch (e){ r = null; }
    if (!r || r.status === 404) return direct();
    const j = await r.json().catch(() => null);
    // an answer that is not the sign-in function's own (the gateway's "function not found", a proxy page): sign in as before
    if (!j || (!r.ok && !("ok" in j)) || (r.ok && !j.access_token)) return direct();
    if (!r.ok) throw new Error(switchedOff(j) || j.error || ("Sign-in failed (" + r.status + ")"));
    return j;
  },
  async signIn(email, password){
    const j = await this.signInCall(String(email).trim(), password);
    this.setSess({access_token: j.access_token, refresh_token: j.refresh_token, at: Date.now(), expires_in: j.expires_in || 3600, email: (j.user && j.user.email) || email, user_id: j.user && j.user.id});
    this.setCfg({email: String(email).trim()});
    // another person than the owner of the copy open here (LocalOwner, src/js/00): their own copy is opened, in a
    // fresh page, before anything of this one is shown or sent with their sign-in
    const uid = j.user && j.user.id;
    if (LocalOwner.other(uid)){ LocalOwner.switchTo(uid, "", (j.user && j.user.email) || String(email).trim()); return new Promise(() => {}); }
    if (await this.checkMfa()) return true;      // the code is asked for before anything of the firm is shown
    await this.whoAmI();
    return true;
  },
  // refreshToken(used): src/js/43 (one at a time across tabs; a network error never signs out)
  // before a request: a token that has run out, or will within two minutes, is refreshed first (a page left idle for
  // an hour no longer sends an expired token and depends on the 401 to recover)
  async fresh(){
    const s = this.sess();
    if (!s || !s.refresh_token) return;
    const until = num(s.at) + (num(s.expires_in) || 3600) * 1000;
    if (Date.now() > until - 120000) await this.refreshToken();
  },
  // stability batch 4: and the files the service worker kept after the first open (only app code is ever kept there,
  // never the firm's data; cleared all the same, so nothing of this sign-in stays behind). Only this address's own
  // (fincom-files:/review/ or /next/, the worker's RUNTIME): the trial build never clears the live one's; the other tab
  // is signed out too (the shared sign-in) and clears its own
  signOut(){ try { Live.stop(); } catch (e){} try { if (typeof Engine === "object") Engine.clear("sign-out", true); } catch (e){} try { if (typeof TStale === "object") TStale.reset(); } catch (e){} try { TLight.st.at = 0; TLight.st.all = TLight.st.devs = TCloud.pane.devices = null; } catch (e){} try { if (window.caches) caches.delete("fincom-files:" + new URL("./", location.href).pathname).catch(() => {}); } catch (e){} try { localStorage.removeItem("fincom:applock"); } catch (e){}   // the phone app's lock (app/src/native.jsx) is the signed-in person's
    this.setSess(null); this.st = {state: "off", email: "", role: "", firm: "", lastSync: 0, pending: 0, error: "", busy: "", members: []}; },
  // speed round 2 (27-Oct-2026, client_timings: about 20 reads sent at the same moment as the page opened, each 150-280 ms
  // alone but up to 1.3 s together, and 5 s for alert_dismissals_list, tally_post_jobs and tally_post_row_flags): the
  // reads of things the first page does not show (alerts and their dismissals, posting flags and payloads, ledgers Tally
  // has not got, link places, the bridge's notes and releases, support, the assistant's settings, due tasks) wait until
  // the first page is drawn and the computer is idle (afterFirstPaint, 6 s at most); the page's own reads go first
  LATER: /^(rpc\/(alert_dismissals_list|tally_unknown_ledger_entries|tally_recorder_silent|support_list|asst_settings)\b|(tally_post_row_flags|tally_link_places|tally_alerts|tally_bridge_alerts|tally_bridge_releases|tally_bridge_rollbacks|tally_bridge_prefs|client_due_tasks)\?|tally_post_jobs\?select=id,payload)/,
  afterFirstPaint(){
    if (this._painted) return this._painted;
    return this._painted = new Promise(ok => {
      const t0 = Date.now(), idle = f => (typeof requestIdleCallback === "function" ? requestIdleCallback(f, {timeout: 1200}) : setTimeout(f, 300));
      const look = () => {
        if (typeof document === "undefined" || !document.querySelector || Date.now() - t0 > 6000) return ok();
        if (document.querySelector("[data-boot-part]") || !document.querySelector("#app .react-host, #react-root > *")) return setTimeout(look, 100);
        try { requestAnimationFrame(() => idle(ok)); } catch (e){ idle(ok); }
      };
      look();
    });
  },
  async api(path, opts, retry){
    if (!retry && this.LATER.test(path) && !(opts && opts.now)) await this.afterFirstPaint();
    if (!retry) await this.fresh().catch(() => {});
    const c = this.cfg(), s = this.sess();
    if (!s) throw new Error("Signed out");
    opts = opts || {};
    // nothing goes with another person's sign-in, and nothing is written to a firm other than the one of the copy here
    const held = LocalOwner.guard(opts.method || "GET", s);
    if (held) throw new Error(held);
    const headers = Object.assign({apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, opts.headers || {});
    const body = opts.body ? JSON.stringify(opts.body) : undefined;
    // a save over 32 KB goes gzipped (app/src/lib/gzUpload.js: the same request, through records-upload); else, and on
    // any failure there, as before
    // (the answer's text is read inside the same wait: a body that never ends is given up too)
    const [r, text] = await this.timed(this.waitFor(opts, body), async (signal, alive) => {
      const r = (body && body.length > 32768 && typeof loadGzUpload == "function" && await loadGzUpload().then(m => m.send(path, opts, body, headers, c.url, signal)).catch(() => null))
        || await fetch(c.url.replace(/\/+$/, "") + "/rest/v1/" + path, {method: opts.method || "GET", headers, body, signal});
      alive();
      return [r, r.status === 401 && !retry ? "" : await this.readText(r, alive)];
    });
    if (r.status === 401 && !retry){ await this.refreshToken(s.access_token); return this.api(path, opts, true); }
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch (e){ j = null; }
    if (!r.ok) throw new Error((j && (j.message || j.hint)) || ("Cloud error " + r.status));
    // round 64: {count: true} with Prefer count=exact: the number of rows that match (PostgREST's Content-Range "0-0/224")
    if (opts.count){ const m = /\/(\d+)\s*$/.exec(r.headers.get("content-range") || ""); if (m) return Number(m[1]); }
    return j;
  },
  async changePassword(pw){
    const c = this.cfg(), sess = this.sess();
    const r = await fetch(c.url.replace(/\/+$/, "") + "/auth/v1/user", {method: "PUT", headers: {apikey: c.key, Authorization: "Bearer " + sess.access_token, "Content-Type": "application/json"}, body: JSON.stringify({password: pw})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.msg || j.message || j.error_description || ("Could not change the password (" + r.status + ")"));
    return true;
  },
  async whoAmI(){
    const rows = await this.api("members?select=user_id,firm_id,name,email,role,active");
    const me = (rows || []).find(m => m.user_id === (this.sess() || {}).user_id) || (rows || [])[0];
    // the copy here is this person's in this firm, or theirs is opened (LocalOwner, src/js/00) before the firm is set
    if (me && !(await LocalOwner.ensure((this.sess() || {}).user_id || me.user_id, me.firm_id, (this.sess() || {}).email || me.email))) return new Promise(() => {});
    this.st.members = rows || [];
    if (me){ this.st.role = me.role; this.st.firm = me.firm_id; }
    this.st.email = (this.sess() || {}).email || "";
    // no firm yet: a confirmed new account (or Google / Microsoft) gets its own on its first sign-in (at most one try in 30 s)
    if (!me && !(Date.now() - num(this._provAt) < 30000)){
      this._provAt = Date.now();
      const p = await this.provision().catch(e => ({ok: false, error: e.message}));
      if (p && p.ok && p.firm_id){
        // the amount is the one the server gave (console Settings > Billing), never a fixed figure
        if (p.created) toast("Welcome. Your firm is ready" + (num(p.credit) > 0 ? ", with " + INR.format(num(p.credit)) + " of credit to start with." : "."));
        return this.whoAmI();
      }
      this._provErr = (p && p.error) || "";
    }
    // a coupon typed on the register form (SignIn.jsx), kept on this computer until the firm exists
    if (me && me.role === "owner" && lsGet("fincom:signup-coupon")) this.signupCoupon();
    this.st.state = me ? "ok" : "nofirm";
    if (!me) this.st.error = this._provErr || "This account is not linked to a firm yet.";
    return me;
  }
};
/* ---------- what is kept in the cloud ---------- */
// books-speed (24-Oct-2026): a client's counts that depend on what this computer has (refreshStats, src/js/01: bills
// being read, the bank lines, Tally's replies) stay on this computer; the firm account gets the client without them, so two
// computers no longer send their own counts back and forth (3,774 saves of one client's setup on staging in a day)
const STATS_HERE = ["check", "ready", "attention"];
function cloudClientView(c){
  const st = c && c.stats;
  if (!st || typeof st !== "object" || !STATS_HERE.some(k => k in st)) return c;
  const s2 = Object.assign({}, st); STATS_HERE.forEach(k => { delete s2[k]; });
  return Object.assign({}, c, {stats: s2});
}
function cloudSnapshot(){
  const out = [];
  // a settings page with unsaved changes (Drafts, src/js/60): the cloud gets the saved values, not the draft
  const view = (kind, id, client_id, data) => typeof Drafts === "object" ? Drafts.view(kind, id, data, client_id) : data;
  const add = (kind, id, client_id, data) => out.push({kind, id, client_id: client_id || "", data: view(kind, id, client_id, data)});
  // an empty firm record (a reload with nothing kept here) is never sent: it would replace the firm's name and rules
  const f = S.firm || {}, filled = Object.keys(f).some(k => { const v = f[k]; return v != null && v !== "" && !(typeof v === "object" && !Object.keys(v).length); });
  if (filled && String(f.firmName || "").trim()) add("firm", "firm", "", S.firm);
  Object.values(S.companies).forEach(c => add("client", c.id, c.id, cloudClientView(c)));
  Object.entries(S.data || {}).forEach(([cid, d]) => {
    Object.values((d && d.entries) || {}).forEach(e => add("entry", e.id, cid, e));
    Object.values((d && d.parties) || {}).forEach(p => add("party", p.id, cid, p));
  });
  Object.values(S.inbox || {}).forEach(i => add("unsorted", i.id, "", i));
  const b = S.bank;
  if (b && b.cid && !b.loading){
    // a browser holding nothing of this client's bank (its storage lost) never sends its empty copy over the server's
    if (b.stmts.length || b.rules.length || b.newLed.length || Object.keys(b.keys).length) add("bank_meta", b.cid, b.cid, {rules: b.rules, newLed: b.newLed, keys: b.keys, hist: b.hist});
    b.stmts.forEach(st => add("bank_stmt", b.cid + ":" + st.id, b.cid, st));
    if (bankWhole(b)){
      for (let i = 0; i * CLOUD_CHUNK < b.rows.length; i++) add("bank_rows", b.cid + ":" + b.cur + ":" + i, b.cid, {rows: b.rows.slice(i * CLOUD_CHUNK, (i + 1) * CLOUD_CHUNK)});
    }
  }
  const s = S.sales;
  if (s && s.cid && !s.loading){
    // (next-fix-sales-sync) with when each setting was changed here, so a copy with it empty never wipes it (src/js/25)
    add("sales_cfg", s.cid, s.cid, Object.assign({cfg: s.cfg, hist: s.hist}, s.cfgAt && Object.keys(s.cfgAt).length ? {cfgAt: s.cfgAt} : {}));
    // (an invoice only looked at again here is sent as it was: salesSynced, src/js/25)
    s.list.forEach(v => add("sales", s.cid + ":" + v.id, s.cid, typeof salesSynced === "function" ? salesSynced(v) : v));
  }
  return out;
}
// the open statement's lines, all of them here: a statement held only in part (its parts still coming) sends no rows
function bankWhole(b){ const st = b.cur && b.rows.length && b.stmts.find(s => s.id === b.cur); return !!st && !(st.n > b.rows.length); }
// The review of 5cbc3dfb1 (H1): the bank and the sales held in memory are the open client's only, and cloudChanges()
// sees no other. What changed here is noted with this firm's copy: "bank:<cid>" (its statements' list, rules, keys),
// "bank:<cid>:<sid>" (a statement's lines), "sales:<cid>"; a note goes only when a sync leaves nothing of it to send while
// it is the one open (a statement: the open one, held whole). Sign-out counts what is left.
function unsentList(){ try { const a = JSON.parse(lsGet("tdsdesk:unsentcli") || "[]"); return Array.isArray(a) ? a : []; } catch (e){ return []; } }
function unsentMark(kind, cid){
  if (!cid || typeof Cloud !== "object" || !Cloud.on()) return;
  const a = unsentList(), k = kind + ":" + cid;
  if (!a.includes(k)){ a.push(k); lsSet("tdsdesk:unsentcli", JSON.stringify(a)); }
}
function unsentSettle(changes){
  const a = unsentList(); if (!a.length) return;
  const b = S.bank, s = S.sales, left = (cid, re, sid) => changes.some(r => r.client_id === cid && re.test(r.kind) && (!sid || String(r.id).split(":")[1] === sid));
  const keep = a.filter(k => {
    const [kind, cid, ...rest] = k.split(":"), sid = rest.join(":");
    if (kind === "bank" && b && !b.loading && cid === b.cid) return sid ? !(b.cur === sid && bankWhole(b)) || left(cid, /^bank_rows$/, sid) : left(cid, /^bank_(meta|stmt)$/);
    if (kind === "sales" && s && !s.loading && cid === s.cid) return left(cid, /^sales/);
    return true;
  });
  if (keep.length !== a.length) lsSet("tdsdesk:unsentcli", JSON.stringify(keep));
}
function cloudKey(r){ return r.kind + "|" + (r.client_id || "") + "|" + r.id; }
// next-fix-clientremove (28-Oct-2026): a client removed here or on another computer: it is gone from S.companies, its sync
// mark is "gone" (or its removal waits to be sent), or the cloud said so (TCloud.removed, read with the Tally page). A
// Tally company linked to it is free (not "linked to a client not on this computer")
function clientRemoved(id){
  if (!id) return false;
  const c = S.companies && S.companies[id];
  if (c) return !!c.deleted;
  if (typeof TCloud === "object" && TCloud.removed && TCloud.removed.has(String(id))) return true;
  const k = "client|" + id + "|" + id;
  try { return Cloud.marks()[k] === "gone" || k in Cloud.dels(); } catch (e){ return false; }
}
// The last copy of each record this computer and the server agreed on (sent from here, or taken from the server), kept
// in memory as JSON: the base cloudApplyNow merges against when a copy comes in over a change made here and not yet
// sent (owner, 04-Oct-2026). Clients keep theirs in BankDB (ClientBase).
const CloudBase = new Map();
// (audit 22-Nov-2026: bank_rows too, so a statement part merges line by line against the copy both had: bankRowsMerge)
const CLOUD_BASE_SEED = new Set(["entry", "party", "unsorted", "sales", "firm", "bank_rows"]);
function cloudBaseSet(k, json){ if (!/^(client|inbox)\|/.test(k)) CloudBase.set(k, json); }
// changes since the last sync (and anything deleted here)
function cloudChanges(){
  const marks = Cloud.marks(), snap = cloudSnapshot(), now = [], seen = {};
  snap.forEach(r => {
    const k = cloudKey(r), json = JSON.stringify(r.data), h = fpHash(json);
    seen[k] = h;
    if (marks[k] !== h) now.push(Object.assign({}, r, {hash: h, json}));
    else if (r.kind === "client") ClientBase.seed(r.id, r.data);   // in step with the server: that copy is its base
    else if (CLOUD_BASE_SEED.has(r.kind) && !CloudBase.has(k)) CloudBase.set(k, json);
  });
  // Nothing is ever deleted because it is missing here: a reload with empty storage, a client not loaded yet or a bank
  // not open all look like absence. A record is sent as deleted only when the user removed it (Cloud.delete), and the
  // server keeps its last data even then (migration-19).
  const dels = Cloud.dels(), gone = [];
  Object.keys(dels).forEach(k => {
    if (k in seen){ delete dels[k]; return; }                      // it came back (restored): not deleted
    if (marks[k] === "gone") return;
    const bits = k.split("|");
    gone.push({kind: bits[0], client_id: bits[1] || "", id: bits.slice(2).join("|"), data: {}, deleted: true, hash: "gone", why: (dels[k] || {}).why || ""});
  });
  // (not saved: the list is shared by this browser's tabs, and another tab still showing an invoice deleted here would
  // drop its removal, never sent. Undo takes its own off: salesUndo. The re-review of b7e05251c, M1)
  // the open statement now has fewer rows than before: its chunks past the end are sent empty, not deleted
  const b = S.bank && !S.bank.loading ? S.bank : null;
  if (b && bankWhole(b)) Object.keys(marks).forEach(k => {
    const [kind, cid, ...rest] = k.split("|"), id = rest.join("|");
    if (kind !== "bank_rows" || cid !== b.cid || k in seen || marks[k] === "gone" || id.split(":")[1] !== b.cur) return;
    const h = fpHash(JSON.stringify({rows: []}));
    if (marks[k] !== h) now.push({kind, client_id: cid, id, data: {rows: []}, hash: h});
  });
  return {changes: now.concat(gone), seen};
}
// the deleted flag, with the reason where the server has the column (migration-19); nothing else of the row is sent
async function cloudMarkDeleted(path, why){
  const body = {deleted: true, delete_reason: String(why || "removed in the app").slice(0, 300)};
  try { await Cloud.api(path, {method: "PATCH", headers: {Prefer: "return=minimal"}, body}); }
  catch (e){ if (!/delete_reason|PGRST204|column/i.test(String(e && e.message || e))) throw e; await Cloud.api(path, {method: "PATCH", headers: {Prefer: "return=minimal"}, body: {deleted: true}}); }
}
function cloudDelsSent(rows){ const d = Cloud.dels(); let n = 0; rows.forEach(r => { if (r.deleted && d[cloudKey(r)]){ delete d[cloudKey(r)]; n++; } }); if (n) Cloud.setDels(d); }
// pre: the changes cloudSync has just worked out (next-speed-2, the speed plan #13: every record of the firm is written out
// and fingerprinted once a sync to find them, not twice in a row)
async function cloudPush(pre){
  // never a record of one firm's copy while signed in to another (owner, 21-Oct-2026): held, said once in the console
  if (!LocalOwner.mayPush(Cloud.st.firm)) return 0;
  const {changes} = pre || cloudChanges();
  if (!changes.length) return 0;
  const marks = Cloud.marks();
  const clients = changes.filter(r => r.kind === "client");
  // a switched-off company's records wait here (the server refuses them, migration 125) and go when it is on again
  const rest = changes.filter(r => r.kind !== "client" && !(r.client_id && typeof FirmGate === "object" && FirmGate.off(r.client_id)));
  const sendBatch = async (table, rows) => {
    await Cloud.api(table + "?on_conflict=" + (table === "clients" ? "firm_id,id" : "firm_id,kind,id"), {
      method: "POST", headers: {Prefer: "resolution=merge-duplicates,return=minimal"}, body: rows});
  };
  const cdel = clients.filter(r => r.deleted); clients.splice(0, clients.length, ...clients.filter(r => !r.deleted));
  for (const r of cdel){
    await cloudMarkDeleted("clients?firm_id=eq." + Cloud.st.firm + "&id=eq." + encodeURIComponent(r.id), r.why);
    marks[cloudKey(r)] = r.hash; Cloud.setMarks(marks); cloudDelsSent([r]);
  }
  // Client setup is merged into the server's copy, one client at a time, never sent whole (cloudPushClient)
  for (const r of clients){
    marks[cloudKey(r)] = await cloudPushClient(r, sendBatch);
    Cloud.setMarks(marks); cloudDelsSent([r]);
  }
  for (let i = 0; i < rest.length; i += 20){
    const part = rest.slice(i, i + 20);
    // deletions go on their own, as the flag only (a merge upsert of a partial row would need every column)
    const del = part.filter(r => r.deleted), up = part.filter(r => !r.deleted);
    if (up.length) await sendBatch("records", up.map(r => ({firm_id: Cloud.st.firm, kind: r.kind, id: r.id, client_id: r.client_id || "", data: r.data, deleted: false})));
    for (const r of del) await cloudMarkDeleted("records?firm_id=eq." + Cloud.st.firm + "&kind=eq." + encodeURIComponent(r.kind) + "&id=eq." + encodeURIComponent(r.id), r.why);
    part.forEach(r => { marks[cloudKey(r)] = r.hash; if (!r.deleted && r.json) cloudBaseSet(cloudKey(r), r.json); });
    Cloud.setMarks(marks); cloudDelsSent(part);
  }
  return changes.length;
}
// Client setup merged, never replaced (review of 02-Oct-2026: Testing AAD's "posting allowed to company", set at about
// 05:30 UTC, was wiped at 06:02 when a browser holding an older copy of the client sent its whole settings, which the
// server took as they were). Each computer keeps the last copy of a client it saw on the server (its base, in BankDB
// "cbase:<id>"). A save reads the server's copy, lays over it only what this computer changed since its base, and writes
// it on condition that the server's copy has not changed in between (else it reads and merges again). A value changed
// here and on the server since the base: this save's value. No base yet (the first save after this change): the
// server's values stand and this computer only adds what the server lacks.
const NOBASE = {};
function plainObj(v){ return !!v && typeof v === "object" && !Array.isArray(v); }
function sameVal(a, b){ return a === b || (a !== undefined && b !== undefined && stableStr(a) === stableStr(b)); }
function merge3(base, mine, theirs){
  if (base === NOBASE){
    if (plainObj(mine) && plainObj(theirs)){
      const out = Object.assign({}, theirs);
      Object.keys(mine).forEach(k => { if (mine[k] !== undefined) out[k] = merge3.is(k, mine[k], theirs[k]) ? merge3.list(mine[k], theirs[k]) : k in theirs ? merge3(NOBASE, mine[k], theirs[k]) : mine[k]; });
      return out;
    }
    return theirs === undefined ? mine : theirs;
  }
  if (sameVal(mine, base)) return theirs;                        // not changed here: the server's value
  if (sameVal(theirs, base) || sameVal(mine, theirs)) return mine;  // changed here only
  if (plainObj(mine) && plainObj(theirs)){                       // changed in both places: setting by setting
    const b = plainObj(base) ? base : {}, out = {};
    new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach(k => { const v = merge3.is(k, mine[k], theirs[k]) ? merge3.list(mine[k], theirs[k]) : merge3(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; });
    return out;
  }
  return mine;
}
// (next-fix-remember) the learnt layouts (sheetFormats, payrollFormats: on the firm and on a client) are lists of their own
// items: two users each saving one keep both. Merged by id, the later save (at, or deleted.at) winning an item; keep: what
// is here (no copy both had to merge against), its layout lists joined with theirs
merge3.LISTS = ["sheetFormats", "payrollFormats", "bankLayouts"];
merge3.is = (k, m, t) => merge3.LISTS.includes(k) && Array.isArray(m) && Array.isArray(t);
merge3.list = (mine, theirs) => {
  const t = x => String((x.deleted && x.deleted.at) || "") > String(x.at || "") ? x.deleted.at : String(x.at || ""), by = new Map(), out = [];
  [].concat(theirs || [], mine || []).forEach(x => { if (!x || !x.id) { if (x && (mine || []).includes(x)) out.push(x); return; } const o = by.get(x.id); if (!o || t(x) > t(o)) by.set(x.id, x); });
  return Array.from(by.values()).concat(out);
};
merge3.keep = (here, theirs) => {
  const out = Object.assign({}, here); merge3.LISTS.forEach(k => { if (merge3.is(k, here[k], theirs[k])) out[k] = merge3.list(here[k], theirs[k]); else if (!(k in here) && Array.isArray(theirs[k])) out[k] = theirs[k]; });
  return out;
};
// Audit 22-Nov-2026 (tally-sync 1): a statement's lines go as parts of 300 (bank_rows, {rows: [...]}); merge3 kept the
// whole list of this computer, so a line another computer posted (its state, its Tally voucher) or classified came back
// as ready here and was sent back. Now line by line on the id: each line merged as the client setup is (merge3 against
// that line of the copy both had; with no such copy, this computer's line), and a line posted on one side only (sent or
// in Tally, not as the copy both had) keeps that side's posting, so a voucher already in Tally is never offered again.
// The list of lines stays this computer's (a part is a slice by position: no line is added to it from the other copy).
const BANK_POST_KEYS = ["state", "sentAt", "postedVia", "postError", "postJob", "postJobNew", "postedOptional", "sentOptional", "postVerified", "postByReply", "checking", "tally", "matchedAt"];
function bankRowsMerge(base, mine, theirs){
  const by = d => new Map(((d && d.rows) || []).filter(x => x && x.id != null).map(x => [String(x.id), x]));
  const bb = base === NOBASE ? null : by(base), tt = by(theirs), posted = x => !!x && (x.state === "sent" || x.state === "intally");
  return ((mine && mine.rows) || []).map(m => {
    const id = m && m.id != null ? String(m.id) : null, t = id ? tt.get(id) : undefined;
    if (!t) return m;
    const bl = bb ? bb.get(id) : undefined;
    let v = bb ? merge3(bl, m, t) : m;
    if (posted(v)) return v;
    const p = [m, t].find(x => posted(x) && !(posted(bl) && bl.state === x.state && sameVal(bl.tally, x.tally)));
    if (!p) return v;
    v = Object.assign({}, v);
    BANK_POST_KEYS.forEach(k => { if (k in p) v[k] = p[k]; else delete v[k]; });
    return v;
  });
}
// A choice the server holds that this copy never had stays, with the bank account it names and that account's ledger
// (26-Oct-2026: a copy here older than the base, from another tab or an old object saved, removed the account's
// confirmed ledger). Only a choice removed here after it was made (choicesGone, src/js/60) is removed.
function clientKeepChoices(data, mine, theirs){
  const tc = (theirs && theirs.choices) || {}, mc = (mine && mine.choices) || {}, gone = (mine && mine.choicesGone) || {};
  if (!plainObj(data)) return data;
  data = clone(data);
  Object.keys(tc).forEach(k => { if (!mc[k] && !(String(gone[k] || "") >= String(tc[k] && tc[k].at || "~")) && !(data.choices || {})[k]) data.choices = Object.assign({}, data.choices, {[k]: tc[k]}); });
  ((theirs && theirs.bankAccounts) || []).forEach(a => {
    const c = a && data.choices && data.choices["bank:" + a.id];
    if (!c) return;
    let x = (data.bankAccounts || []).find(y => y && y.id === a.id);
    if (!x) data.bankAccounts = (data.bankAccounts || []).concat([x = clone(a)]);
    if (!x.ledger && c.value) x.ledger = c.value;
  });
  return data;
}
// Optional vouchers (bills and sales: createOptional; bank entries: bankOptional), off in every client (owner,
// 23-Nov-2026; migration 213 turned the server's copies off, stamped <key>At). A tick stamps when it was chosen. Against
// the copy both sides last had (base; shared by the tabs of a browser): changed on one side only, that side's value
// stands (here only when ticked here: a stamp newer than the base's; an old copy in another tab, stamped or not, is not
// a change); changed on both, the newer stamp decides and a side with no stamp never beats a stamped one. No base,
// neither stamped: an "on" here never turns the server's "not on" on (the old default). A tick is stamped optStamp: never
// older than the copy it was made on, so a tick on a slow clock still beats that copy
function clientOptKeep(data, mine, theirs, base){
  if (!plainObj(data) || !plainObj(theirs)) return data;
  mine = plainObj(mine) ? mine : {};
  const b = plainObj(base) ? base : null;
  ["createOptional", "bankOptional"].forEach(k => {
    const at = k + "At", m = String(mine[at] || ""), t = String(theirs[at] || "");
    const same = (x, y) => !!x[k] === !!y[k] && String(x[at] || "") === String(y[at] || "");
    const take = b && same(theirs, b) ? (same(mine, b) ? null : m > String(b[at] || "") ? mine : theirs)
      : b && same(mine, b) ? theirs
      : m > t ? mine : t > m ? theirs : !t && data[k] === true && theirs[k] !== true ? {} : null;
    if (!take || (data[k] === !!take[k] && (data[at] || "") === (take[at] || ""))) return;
    data = Object.assign({}, data, {[k]: !!take[k]});
    // (re-upload polish 4) a setting turned off with neither side stamped is stamped now: when it changed is known from
    // here on (sentOptionalAt); one left on unstamped stays as it was
    if (take[at]) data[at] = take[at]; else if (!take[k]) data[at] = optStamp(data[at]); else delete data[at];
  });
  return data;
}
// (re-upload polish 3, F1) whether FinCom sent an entry as an Optional voucher, for a posting marked when its answer
// comes (perhaps long after it was queued): cautiously yes when the client's setting is on now, or was changed after
// the posting was queued (since: the posting's queued time, else its send time), as it may have been on then.
// kind "bank": bankOptional (bank lines); else createOptional (bills and invoices). With no stamp the setting now
// decides, never Tally's answer: a voucher type Optional by default in Tally is not FinCom's choice (the owner's
// decision of 24-Nov-2026); a merge that turns the setting off stamps it (clientOptKeep)
function sentOptionalAt(co, kind, since){
  if (!co) return false;
  const k = kind === "bank" ? "bankOptional" : "createOptional";
  if (co[k]) return true;
  const at = Date.parse(co[k + "At"] || ""), t = Date.parse(since || "");
  return !!(at && t && at > t);
}
// when an Optional tick was made: now, or 1 ms after the stamp of the copy it was made on when this clock is behind it
function optStamp(prev){ const n = Date.now(), p = Date.parse(prev || ""); return new Date(p >= n ? p + 1 : n).toISOString(); }
const ClientBase = {
  async get(id){ try { const v = await BankDB.get("cbase:" + id); return v === undefined || v === null ? NOBASE : v; } catch (e){ return NOBASE; } },
  async set(id, data){ this.seeded.add(id); try { await BankDB.set("cbase:" + id, clone(data)); } catch (e){} },
  // a client in step with the server and with no base kept yet (the first sync after this change): its copy here is it
  seeded: new Set(),
  seed(id, data){
    if (this.seeded.has(id)) return;
    this.seeded.add(id);
    const copy = clone(data);
    this.get(id).then(b => { if (b === NOBASE) return BankDB.set("cbase:" + id, copy); }).catch(() => {});
  }
};
// the merged copy, kept on this computer too; returns the mark (fingerprint) of what is now here
function takeClientHere(id, data){
  const was = Live.applying, q = Cloud.quiet; Live.applying = true; Cloud.quiet = true;
  try { S.companies[id] = fixCompany(clone(data)); Store.saveCompany(S.companies[id]); } finally { Live.applying = was; Cloud.quiet = q; }
  return fpHash(JSON.stringify(S.companies[id]));
}
async function cloudPushClient(r, sendBatch){
  const q = "clients?firm_id=eq." + Cloud.st.firm + "&id=eq." + encodeURIComponent(r.id);
  for (let tries = 0; tries < 5; tries++){
    // speed round 2 (05-Nov-2026): a save that met another computer's save waits a little before reading again (about
    // 0.2, 0.4, 0.8, 1.6 s, a random part so two computers do not meet again), not five reads and saves in a row
    if (tries) await new Promise(ok => setTimeout(ok, 100 * Math.pow(2, tries) * (0.75 + Math.random() / 2)));
    const cur = ((await Cloud.api(q + "&select=data,updated_at,deleted")) || [])[0];
    const row = d => ({name: d.name || "", gstin: d.gstin || "", pan: d.pan || "", tally_name: d.tallyName || "", data: d, deleted: false});
    if (!cur){                                                    // a new client: sent as it is
      await sendBatch("clients", [Object.assign({firm_id: Cloud.st.firm, id: r.id}, row(r.data))]);
      await ClientBase.set(r.id, r.data);
      return r.hash;
    }
    if (cur.deleted){                                             // removed on another computer: not brought back by a save here
      const was = Live.applying, q = Cloud.quiet; Live.applying = true; Cloud.quiet = true;
      try { delete S.companies[r.id]; Store.put("companies/" + r.id, null); } finally { Live.applying = was; Cloud.quiet = q; }
      return "gone";
    }
    const theirs = plainObj(cur.data) ? cur.data : {};
    const base = Object.keys(theirs).length ? await ClientBase.get(r.id) : NOBASE;
    const data = Object.keys(theirs).length ? clientOptKeep(clientKeepChoices(merge3(base, r.data, theirs), r.data, theirs), r.data, theirs, base) : r.data;
    if (sameVal(data, theirs)){ await ClientBase.set(r.id, theirs); return sameVal(data, r.data) ? r.hash : takeClientHere(r.id, theirs); }
    const out = await Cloud.api(q + "&updated_at=eq." + encodeURIComponent(cur.updated_at), {method: "PATCH", headers: {Prefer: "return=representation"}, body: row(data)});
    if (!out || !out.length) continue;                            // changed on the server in between: read and merge again
    const saved = plainObj(out[0].data) ? out[0].data : data;
    await ClientBase.set(r.id, saved);
    return sameVal(saved, r.data) ? r.hash : takeClientHere(r.id, saved);
  }
  throw new Error("The setup of " + ((r.data && r.data.name) || "a client") + " kept changing on another computer while it was being saved; it is saved at the next try.");
}
// next-noclients (05-Nov-2026, "showing no client"): the pull's cursor (lastPull) is in localStorage, what it brought in
// IndexedDB (clients, bills, parties: tdsdesk-work; bank and sales: tdsdesk-bank). A browser that lost a database and kept
// localStorage asked only for what changed since, and that copy stayed empty (or short: "1 client of 9") for good. Each
// database keeps a mark of the pull; once a page, with a cursor, everything is pulled again when a database lost its mark
// or a live client of the firm (ids only, one small read) is not here (tests/run_stale_cursor.py). A copy from before the
// marks counts as whole when every client is here, and is marked. Not counted as missing: a client changed after the
// cursor (added on another computer: the pull from the cursor brings it), one removed here and not sent yet (a paused
// firm keeps the removal here: a pull from the start would bring it back), and the bank's database not open in time.
const PULL_MARK = "cloud:pulled";
async function cloudCopyGone(since){
  const idb = S.storeKind === "idb", at = Date.parse(since), dels = Cloud.dels(), marks = Cloud.marks();
  const [w, b, ids] = await Promise.all([idb ? IDBStore.get(PULL_MARK).catch(() => 1) : 1, BankDB.get(PULL_MARK, "late"), Cloud.api("clients?select=id,updated_at&deleted=is.false").catch(() => null)]);
  const missing = r => { const id = String(r && r.id), k = "client|" + id + "|" + id;
    return SAFE_ID.test(id) && !S.companies[id] && !(Date.parse(r.updated_at) > at) && !(k in dels) && marks[k] !== "gone"; };
  if ((ids || []).some(missing)) return true;
  return w ? !b : !Object.keys(S.companies).length;
}
async function cloudPull(){
  const cfg = Cloud.cfg(), first = !cloudPull.marked;
  let since = cfg.lastPull || "1970-01-01T00:00:00Z";
  if (first && cfg.lastPull && await cloudCopyGone(cfg.lastPull)) since = "1970-01-01T00:00:00Z";
  let got = 0, applied = [];
  for (const table of ["clients", "records"]){
    let cursor = since;
    for (let page = 0; page < 40; page++){
      const sel = table === "clients" ? "id,data,deleted,updated_at" : "kind,id,client_id,data,deleted,updated_at";
      const rows = await Cloud.api(table + "?select=" + sel + "&updated_at=gt." + encodeURIComponent(cursor) + "&order=updated_at.asc&limit=200");
      if (!rows || !rows.length) break;
      rows.forEach(r => applied.push(table === "clients" ? {kind: "client", id: r.id, client_id: r.id, data: r.data, deleted: r.deleted, updated_at: r.updated_at} : r));
      got += rows.length;
      cursor = rows[rows.length - 1].updated_at;
      if (rows.length < 200) break;
    }
  }
  cloudPull.took = 0;
  if (applied.length){
    const newest = applied.map(r => r.updated_at).sort().pop();
    cloudPull.took = num(await cloudApply(applied));
    Cloud.setCfg({lastPull: newest});
  }
  if (first){ cloudPull.marked = 1; if (S.storeKind === "idb") IDBStore.write([[PULL_MARK, 1]]).catch(() => {}); if (!BankDB.late) BankDB.set(PULL_MARK, 1); }
  return got;
}
// write what came from the cloud into this computer
function stableStr(v){
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stableStr).join(",") + "]";
  return "{" + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + stableStr(v[k])).join(",") + "}";
}
// Records from the cloud are written by other people (firm members, the inbox automation), so the
// identifiers the screens put into HTML attributes are cleaned on the way in: only letters, digits and _ - . : @
const SAFE_ID = /^[\w\-.:@]{1,160}$/;
const ID_KEYS = new Set(["id", "stId", "state", "cls", "kind", "vid", "cid", "client_id", "status", "level", "reg", "pos", "hsn"]);
function cleanIds(v, depth){
  if (depth > 12 || !v || typeof v !== "object") return v;
  if (Array.isArray(v)){ v.forEach(x => cleanIds(x, depth + 1)); return v; }
  for (const k of Object.keys(v)){
    const x = v[k];
    if (ID_KEYS.has(k) && typeof x === "string" && x && !SAFE_ID.test(x)) v[k] = x.replace(/[^\w\-.:@ ,]/g, "").slice(0, 160);
    else if (x && typeof x === "object") cleanIds(x, depth + 1);
  }
  return v;
}
function cloudRowOk(r){ return r && SAFE_ID.test(String(r.id || "")) && (!r.client_id || SAFE_ID.test(String(r.client_id))); }
// One at a time (26-Oct-2026): Realtime hands each row over as it comes, and two applies at once each read the sync marks
// and a statement's rows, then wrote back their own copy over the other's (a part of the lines lost, sent back short)
function cloudApply(rows){
  const run = (cloudApply.q || Promise.resolve()).then(async () => {
    const was = Live.applying; Live.applying = true;          // what comes from the server is not sent back
    try { return await cloudApplyNow(rows); } finally { Live.applying = was; }
  });
  cloudApply.q = run.catch(() => {});
  return run;
}
async function cloudApplyNow(rows){
  const marks = Cloud.marks();
  rows = [].concat(rows || []).filter(cloudRowOk);
  rows.forEach(r => { if (r.data) cleanIds(r.data, 0); });
  const touchedBank = new Set(), touchedSales = new Set(), salesIds = new Map();
  const mine = new Map(), mineData = new Map();
  // next-fix-freezes-4: only the records coming in are asked about here, so only theirs are written out (stableStr of every
  // record of the firm, at each row Realtime brought: 0.3-0.5 s of a 4x slower CPU with 2,900 records)
  const want = new Set(rows.map(cloudKey));
  try { cloudSnapshot().forEach(r => { const k = cloudKey(r); if (!want.has(k)) return; mine.set(k, stableStr(r.data)); mineData.set(k, r.data); }); } catch (e){}
  // a sales list or bank statement with a save waiting here: written first, so the reload below does not lose it
  // (each helper looked up by name: the node tests load cloudApplyNow with only the functions they name)
  if (typeof cloudFlushListsBefore === "function") await cloudFlushListsBefore(rows);
  const baseSet = (k, json) => { if (typeof cloudBaseSet === "function") cloudBaseSet(k, json); };
  const baseGet = k => typeof CloudBase === "object" ? CloudBase.get(k) : undefined;
  const waiting = key => typeof pendingEdit === "function" && pendingEdit(key);
  const keepMark = new Map(), inPlace = new Set();
  let sendAfter = false, took = 0;
  for (let r of rows){
    const k = cloudKey(r);
    if (!r.deleted && mine.has(k) && mine.get(k) === stableStr(r.data)){   // this computer's own save coming back
      // next-db-load: the mark of the copy HERE (the server's comes in its own key order: marked by it, the record was
      // sent again at every sync)
      marks[k] = fpHash(JSON.stringify(mineData.get(k)));
      if (r.kind === "client") await ClientBase.set(r.id, r.data); else baseSet(k, JSON.stringify(r.data));
      continue;
    }
    // A copy from the server is not laid over a change made here and not yet sent (owner, 04-Oct-2026: on a bill, the
    // copy of the save before the last keystroke came back, replaced the invoice number here and became the sync mark,
    // so the full number was never sent). A change is not yet sent here when its save is still waiting (pendingEdit) or
    // the record here is no longer what was last sent or taken (its mark). Then the copy is merged as the client setup
    // is (merge3, against the last copy both had): what was changed here stays, what was changed only there comes in,
    // and the mark is kept, so the result is sent at the next push. The same item changed on both computers: the
    // later push wins, as everywhere else. Nothing changed here: the copy is taken as before. Removals still come in.
    if (!r.deleted && r.kind !== "client" && r.kind !== "inbox" && mineData.has(k)){
      const here = mineData.get(k), was = marks[k];
      const unsent = (r.kind === "entry" && waiting("e" + r.id)) || (!!was && was !== "gone" && was !== fpHash(JSON.stringify(here)));
      if (unsent){
        const base = baseGet(k);
        // no base kept (a change made before this page was opened): what is here is kept whole
        let data = base !== undefined && plainObj(here) && plainObj(r.data) ? merge3(JSON.parse(base), here, r.data) : plainObj(here) && plainObj(r.data) ? merge3.keep(here, r.data) : here;
        if (r.kind === "bank_rows" && plainObj(here) && plainObj(r.data)) data = Object.assign({}, here, {rows: bankRowsMerge(base !== undefined ? JSON.parse(base) : NOBASE, here, r.data)});
        // (next-fix-sales-sync) Sales settings: their copy as it came, merged setting by setting with the times
        // (cloudApplySales), not by which push was later
        if (r.kind === "sales_cfg" && plainObj(data) && plainObj(r.data)) data = Object.assign({}, data, {cfg: r.data.cfg, cfgAt: r.data.cfgAt});
        baseSet(k, JSON.stringify(r.data));
        sendAfter = true;
        if (stableStr(data) === mine.get(k)) continue;              // nothing of theirs to take: the row is left, the mark kept
        keepMark.set(k, was); inPlace.add(k);
        r = Object.assign({}, r, {data: clone(data)});
      }
    }
    // quiet refresh: a removal of something not here changes nothing on screen
    if (!(r.deleted && !mine.has(k))) took++;
    const markWas = marks[k];
    if (!r.deleted && r.kind !== "client") baseSet(k, JSON.stringify(r.data));
    if (r.kind !== "inbox") marks[k] = r.deleted ? "gone" : fpHash(JSON.stringify(r.data));   // inbox records are office automation's, never tracked for deletion
    const cid = r.client_id;
    if (r.kind === "firm"){ if (!r.deleted){ S.firm = firmMerge(S.firm, r.data); Store.saveFirm(); } }
    else if (r.kind === "client"){
      if (r.deleted){ delete S.companies[r.id]; Store.put("companies/" + r.id, null); }
      else {
        // a change made here and not yet sent is kept, laid over the server's copy (merge3); it is sent at the next save
        const here0 = S.companies[r.id], here = here0 && typeof cloudClientView === "function" ? cloudClientView(here0) : here0;
        const pending = here && markWas && markWas !== "gone" && markWas !== fpHash(JSON.stringify(here));
        const base = pending && plainObj(r.data) ? await ClientBase.get(r.id) : NOBASE;
        const data = pending && plainObj(r.data) ? clientOptKeep(clientKeepChoices(merge3(base, here, r.data), here, r.data), here, r.data, base) : r.data;
        S.companies[r.id] = fixCompany(clone(data));
        // this computer's own counts (STATS_HERE) stay as they were here
        const st0 = here0 && here0.stats, st1 = S.companies[r.id].stats;
        if (st0 && st1 && typeof STATS_HERE === "object") STATS_HERE.forEach(x => { if (x in st0) st1[x] = st0[x]; });
        Store.saveCompany(S.companies[r.id]);
        await ClientBase.set(r.id, r.data);
        if (pending) marks[k] = markWas;
      }
    }
    else if (r.kind === "entry" || r.kind === "party"){
      if (!S.data[cid] || !S.data[cid].loaded){ try { await Store.loadCompany(cid); } catch (e){} }
      if (!S.data[cid]) S.data[cid] = {parties: {}, entries: {}, loaded: true};
      const bag = r.kind === "entry" ? S.data[cid].entries : S.data[cid].parties;
      if (r.deleted){ if (r.kind === "entry" && bag[r.id] && bag[r.id].fileHash) unregisterHash(cid, bag[r.id].fileHash); delete bag[r.id]; Store.put("companies/" + cid + "/" + (r.kind === "entry" ? "entries/" : "parties/") + r.id, null); }
      // a supplier's ledger confirmed here and newer is kept over an older or guessed one coming in (src/js/60)
      // a bill merged over a change typed here: the same object is updated, so the save still waiting for it saves the merge
      else if (r.kind === "entry" && inPlace.has(k) && bag[r.id]){ const t = bag[r.id]; Object.keys(t).forEach(x => delete t[x]); Object.assign(t, clone(r.data)); Store.saveEntry(cid, t); }
      else { bag[r.id] = r.kind === "party" && typeof partyKeepChoice === "function" ? partyKeepChoice(bag[r.id], clone(r.data)) : clone(r.data); if (r.kind === "entry") Store.saveEntry(cid, bag[r.id]); else Store.saveParty(cid, bag[r.id]); }
    }
    else if (r.kind === "unsorted"){ if (r.deleted) delete S.inbox[r.id]; else { S.inbox[r.id] = clone(r.data); Store.saveInbox(S.inbox[r.id]); } }
    else if (r.kind === "inbox"){ if (r.deleted) delete S.docq[r.id]; else S.docq[r.id] = Object.assign({}, r.data, {id: r.id, client_id: r.client_id || ""}); }
    else if (r.kind === "bank_meta"){ await cloudApplyBankMeta(cid, r); touchedBank.add(cid); }
    else if (r.kind === "bank_stmt" || r.kind === "bank_rows"){ await cloudApplyBankPart(r); touchedBank.add(cid); }
    else if (r.kind === "sales" || r.kind === "sales_cfg"){
      // a colleague's change to an invoice this computer's Undo covers: that Undo is taken away (it would bring back
      // their removed invoice, or write over their change: the review of a85572b8b)
      const u = S.sales && S.sales.cid === cid && S.sales.undo, vid = String(r.id).split(":").slice(1).join(":");
      if (u && r.kind === "sales" && (u.before || []).some(o => o.id === vid)){ S.sales.undo = null; if (typeof salesLightRefresh === "function") salesLightRefresh(); }
      // (an invoice put back by Undo after its delete was sent, taken off again by that delete coming back: said)
      if (r.deleted && r.kind === "sales" && S.sales && S.sales.cid === cid && S.sales.undoneSent && S.sales.undoneSent.delete(vid) && S.sales.list.some(v => v.id === vid))
        toast("Could not undo: the delete had already been sent.");
      await cloudApplySales(r); touchedSales.add(cid); if (r.kind === "sales") salesIds.set(vid, r.deleted ? null : r.data);
    }
  }
  keepMark.forEach((was, k) => { marks[k] = was; });
  Cloud.setMarks(marks);
  // what was kept here goes to the server once this copy is in (cloudSoon does nothing while it is being applied)
  if (sendAfter) setTimeout(() => { try { if (typeof cloudSoon === "function") cloudSoon(); } catch (e){} }, 50);
  // reload what is open on screen
  // next-fix-freezes-4 (staging 02-Dec-2026, 2.1-2.2 s in IDBRequest.onsuccess on the Bank page after ✓ or a button: a
  // statement's part coming back live): read again quietly. The page was drawn three times in the task that read the
  // statement: the "loading" page (the table taken away), the statement (the whole table and the page's style worked out
  // again, 1-1.5 s of a 4x slower CPU) and once more; now it is drawn once, after (the caller's quietRender, soonRender)
  if (S.bank && touchedBank.has(S.bank.cid)){
    const o = S.bank, keep = {filter: o.filter, grouped: o.grouped, q: o.q, f: o.f, from: o.from, to: o.to, limit: o.limit, sel: o.sel, sticky: o.sticky, cur: o.cur};
    await loadBank(o.cid, true);
    if (S.bank && S.bank.cid === o.cid){
      const sameStmt = keep.cur && S.bank.stmts.some(x => x.id === keep.cur);
      Object.assign(S.bank, {filter: keep.filter, grouped: keep.grouped, q: keep.q, f: keep.f, from: keep.from, to: keep.to, limit: keep.limit});
      if (sameStmt){ if (S.bank.cur !== keep.cur && typeof openStatement === "function") await openStatement(keep.cur, true); S.bank.sel = new Set([...keep.sel].filter(id => S.bank.rows.some(r => r.id === id))); }
    }
    // the lines on screen are the old ones until drawn, and a button acts on the new: drawn once, without the usual wait
    try { soonRender({quiet: true, now: true}); } catch (e){}
  }
  // the Sales list open on screen: what the cloud changed is laid over the invoices it names, in place, now (in this
  // turn of the sync, so a save after it keeps it); the page is drawn once the rows stop coming (src/js/25 loadSales,
  // next-fix-sales-delete-shake: each of 22 removals coming back drew the loading page and back, the page shaking).
  // A list still being read is read afresh (the newest read is the one drawn)
  if (S.sales && touchedSales.has(S.sales.cid)) await (S.sales.loading ? loadSales(S.sales.cid) : loadSales(S.sales.cid, S.sales, salesIds));

  // the counts of the clients whose bills, suppliers or setup came in, now; the others' (each client's bills gone through
  // again: 0.2 s and more with 400 clients) a few a task after (refreshStatsRest), the clients of a bank statement or a
  // sales invoice among them (the counts are of the bills: postBills, draftNeedsCheck). A firm record or one of no
  // client: every client's now, as before
  if (took){
    const cids = new Set(rows.filter(r => !/^(bank_|sales)/.test(r.kind)).map(r => r.kind === "firm" || !r.client_id ? "*" : r.client_id));
    if (cids.has("*")) Object.keys(S.companies).forEach(id => { try { refreshStats(id); } catch (e){} });
    else { cids.forEach(id => { try { refreshStats(id); } catch (e){} }); refreshStatsRest(cids); }
  }
  // how many rows changed something here (this computer's own saves coming back are not counted): the page is drawn again
  // only when one did (quiet refresh, 14-Oct-2026)
  return took;
}
// every other client's counts, in the order of S.companies, about 30 ms of them a task; a client with many drafts by
// refreshStatsSoon (its drafts a few a task); a later call while one runs starts it again (its own clients done now)
function refreshStatsRest(done){
  const r = refreshStatsRest, ids = Object.keys(S.companies).filter(id => !done.has(id));
  r.ids = ids;
  if (r.t) return;
  const step = () => { r.t = 0; const t0 = Date.now();
    while (r.ids.length && Date.now() - t0 < 30){ const id = r.ids.shift(), d = S.data[id];
      try { if (!S.companies[id]) continue; if (d && d.loaded && Object.values(d.entries || {}).filter(e => e.status === "draft").length > STATS_STEP) refreshStatsSoon(id).then(k => { if (k) quietRender(); }); else refreshStats(id); } catch (e){} }
    if (r.ids.length) r.t = setTimeout(step, 0); else { try { quietRender(); } catch (e){} } };
  r.t = setTimeout(step, 0);
}
async function cloudFlushListsBefore(rows){
  try {
    const s = S.sales, b = S.bank;
    if (s && typeof salesSaveTimer !== "undefined" && (salesSaveTimer || (typeof salesSavePending !== "undefined" && salesSavePending)) && rows.some(r => /^sales/.test(r.kind) && r.client_id === s.cid)){
      clearTimeout(salesSaveTimer); salesSaveTimer = null; await (typeof salesSaveNow === "function" ? salesSaveNow() : BankDB.set("sales:" + s.cid, s.list.map(salesSynced)));
    }
    if (b && b.cur && typeof bankSaveTimer !== "undefined" && bankSaveTimer && rows.some(r => /^bank_/.test(r.kind) && r.client_id === b.cid)){
      clearTimeout(bankSaveTimer); bankSaveTimer = null; await BankDB.set("stmt:" + b.cid + ":" + b.cur, b.rows);
      const st = b.stmts.find(x => x.id === b.cur);
      if (st && typeof countStates === "function"){ st.counts = countStates(b.rows); await BankDB.set("stmts:" + b.cid, b.stmts); }
    }
  } catch (e){}
}
async function cloudApplyBankMeta(cid, r){
  if (r.deleted) return;
  const d = r.data || {};
  await Promise.all([BankDB.set("rules:" + cid, d.rules || []), BankDB.set("newled:" + cid, d.newLed || []), BankDB.set("keys:" + cid, d.keys || {}), BankDB.set("hist:" + cid, d.hist || {rows: {}})]);
}
async function cloudApplyBankPart(r){
  const bits = String(r.id).split(":");
  const cid = bits[0], sid = bits[1];
  if (r.kind === "bank_stmt"){
    const list = (await BankDB.get("stmts:" + cid)) || [];
    const i = list.findIndex(x => x.id === sid);
    if (r.deleted){ if (i >= 0){ list.splice(i, 1); await BankDB.set("stmts:" + cid, list); await BankDB.del("stmt:" + cid + ":" + sid); } return; }
    if (i >= 0) list[i] = r.data; else list.push(r.data);
    await BankDB.set("stmts:" + cid, list);
    return;
  }
  if (r.deleted) return;
  // each part laid at its own place, and only once the lines before it are here: a part kept aside until then, never
  // packed into the places of a part not here yet (26-Oct-2026: ':1' before ':0' moved 141 lines to the front)
  const key = "stmt:" + cid + ":" + sid, pk = "parts:" + cid + ":" + sid;
  const rows = ((await BankDB.get(key)) || []).slice(), parts = (await BankDB.get(pk)) || {};
  parts[Number(bits[2] || 0)] = (r.data && r.data.rows) || [];
  Object.keys(parts).map(Number).sort((a, b) => a - b).forEach(p => {
    if (p * CLOUD_CHUNK > rows.length) return;
    parts[p].forEach((x, i) => { rows[p * CLOUD_CHUNK + i] = x; }); delete parts[p];
  });
  await BankDB.set(key, rows);
  await (Object.keys(parts).length ? BankDB.set(pk, parts) : BankDB.del(pk));
}
async function cloudApplySales(r){
  const bits = String(r.id).split(":");
  const cid = bits[0], id = bits.slice(1).join(":");
  if (r.kind === "sales_cfg"){
    if (r.deleted) return;
    // next-fix-sales-sync: merged with the settings kept here, setting by setting (salesCfgMerge, src/js/25), never
    // laid over them whole
    const d = r.data || {};
    await BankDB.set("salescfg:" + cid, typeof salesCfgMerge === "function" ? salesCfgMerge(await BankDB.get("salescfg:" + cid), d.cfg, d.cfgAt) : d.cfg || {});
    await BankDB.set("saleshist:" + cid, (r.data || {}).hist || {});
    return;
  }
  if (typeof salesLayPending === "function") salesLayPending(cid, id, r.deleted ? null : r.data);
  const list = (await BankDB.get("sales:" + cid)) || [];
  const i = list.findIndex(v => v.id === id);
  if (r.deleted){ if (i >= 0){ list.splice(i, 1); await BankDB.set("sales:" + cid, list); } return; }
  if (i >= 0) list[i] = r.data; else list.push(r.data);
  await BankDB.set("sales:" + cid, list);
}
/* ---------- the sync itself ---------- */
let cloudTimer = null, cloudBusy = false;
async function cloudSync(manual){
  if (!Cloud.on() || cloudBusy || Cloud.st.mfa) return;
  if (!Cloud.st.firm){ try { await Cloud.whoAmI(); } catch (e){ Cloud.st.error = e.message; renderTop(); return; } }
  if (!Cloud.st.firm) return;
  cloudBusy = true;
  // quiet refresh (14-Oct-2026): the look every 45 s with nothing to send said "Saving…" in the top bar each time; it says
  // so only when asked for, or when there is something of this computer's to send
  const before = JSON.stringify([Cloud.st.state, Cloud.st.error, Cloud.st.pending]), wasSynced = !!Cloud.st.lastSync;
  let toSend = 0, pre = null; try { pre = cloudChanges(); toSend = pre.changes.length; } catch (e){ pre = null; }
  Cloud.st.busy = manual || toSend ? "Syncing\u2026" : ""; Cloud.st.error = "";
  // this person's copy opened again (LocalOwner): what they changed here and had not sent goes now, and is said so
  if (LocalOwner.restored){ const r = LocalOwner.restored; LocalOwner.restored = null;
    if (toSend) toast("Welcome back. " + toSend + " change(s) made here earlier" + (r.firmName ? " for " + r.firmName : "") + " are being sent now."); }
  if (manual) render();
  let changed = !!Cloud.st.busy;
  try {
    // a paused firm (FinCom's console) is read-only: what is changed here waits on this computer (src/js/99)
    // (the changes worked out above, when nothing could have changed since: no drawing of the page in between)
    const sent = FirmGate.paused() ? 0 : await cloudPush(manual ? null : pre);
    const got = await cloudPull();
    FirmGate.load();
    if (sent || cloudPull.took) changed = true;
    try { await BookSync.tick(); } catch (e){}
    Cloud.st.lastSync = Date.now();
    const after = cloudChanges().changes;
    Cloud.st.pending = after.length; unsentSettle(after);
    Cloud.st.state = "ok";
    if (manual) toast(sent || got ? "Synced: " + sent + " sent, " + got + " received." : "Everything is already up to date.");
  } catch (e){
    Cloud.st.error = e.message;
    Cloud.st.state = /Signed out|JWT|401/i.test(e.message) ? "signedout" : "error";
    if (manual) toast("Sync failed: " + e.message);
  }
  Cloud.st.busy = ""; cloudBusy = false;
  // next-speed-redraw: the sync FinCom makes by itself is drawn with the background's drawing (soonRender, src/js/01); the
  // first of the page (the firm's data come) at the next frame, without the wait; Sync now at once
  if (manual) render();
  else if (changed || JSON.stringify([Cloud.st.state, Cloud.st.error, Cloud.st.pending]) !== before) soonRender({now: !wasSynced});
}
function startCloudSync(){
  clearInterval(cloudTimer);
  if (!Cloud.on()) return;
  Cloud.keepFresh();
  Cloud.checkMfa().then(m => { if (m) render(); else startCloudSync2(); }, () => startCloudSync2());
}
function startCloudSync2(){
  loadAccount(true);
  // prefetch-books (src/js/98): the client list known, the clients' books brought into this browser behind the page
  cloudSync(false).then(() => { try { Live.start(); } catch (e){} if (window.loadFirstOpen) loadFirstOpen().then(m => m.Prefetch.start(), () => {}); });
  cloudTimer = setInterval(() => { if (document.visibilityState === "visible" && Cloud.cfg().auto !== false) cloudSync(false); }, 45000);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Cloud.on() && Cloud.cfg().auto !== false) cloudSync(false); });

Cloud.rpc = async function(name, args){ return this.api("rpc/" + name, {method: "POST", body: args || {}}); };
Cloud.fn = async function(name, body, retry){
  if (!retry) await this.fresh().catch(() => {});
  const c = this.cfg(), s = this.sess();
  if (!s) throw new Error("Sign in to the firm account first.");
  const held = LocalOwner.guard("POST", s);
  if (held) throw new Error(held);
  let r;
  // a request the browser stopped before the server answered (no connection, or this site not allowed by the
  // function): said in words, not the browser's "Load failed" / "Failed to fetch"
  try { r = await fetch(c.url.replace(/\/+$/, "") + "/functions/v1/" + name, {
    method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, body: JSON.stringify(body || {})}); }
  // kind "blocked" (review of 02-Oct-2026: the gateway did not allow staging.fincom.live, the browser stopped the call
  // and the bill only said "The Claude API refused the request")
  catch (e){
    const why = (e && e.message) || "no answer";
    throw Object.assign(new Error(name === "gateway" ? "Your browser could not reach FinCom\u2019s reading service (blocked or offline)."
      : "FinCom\u2019s server could not be reached from this page (" + why + "). Check the connection and try again; if it keeps happening, tell support which page you were on."),
      {kind: "blocked", status: 0, browserError: why});
  }
  if (r.status === 401 && !retry){ await this.refreshToken(s.access_token); return this.fn(name, body, true); }
  const j = await r.json().catch(() => ({}));
  // the gateway's kind, status, wait and its own words travel with the error (src/js/01 errCopy says them plainly)
  if (!r.ok || j.ok === false){
    const ra = j.retry_after != null ? j.retry_after : r.headers.get("Retry-After");
    throw Object.assign(new Error(j.error || ("Request failed (" + r.status + ")")), {reason: j.reason, balance: j.balance, kind: j.kind || "other",
      status: j.status != null ? j.status : r.status, retryAfter: ra != null && isFinite(Number(ra)) ? Number(ra) : null, serverError: j.error || "",
      detail: j.detail || "", model: j.model || "", category: j.category || ""});
  }
  return j;
};
let accountAsk = null;
async function loadAccount(quiet){
  if (Cloud.st.mfa) return null;                 // nothing of the firm before the two-step code
  if (LocalOwner.stale) return null;             // this page is being opened again for another sign-in
  setTimeout(() => loadDocq(true), 0);
  if (!Cloud.on()) return null;
  // next-speed-2 (the speed plan, #15): a call while another is out (the sign-in's and its sync's, side by side) shares
  // its answer: my_account asked once
  const first = !accountAsk;
  if (first) accountAsk = Cloud.rpc("my_account").finally(() => { accountAsk = null; });
  try {
    const a = await accountAsk;
    if (first){
    S.account = a || null;
    // the firm's name is the firm account's (firms.name): shown in the firm record, never asked for again when it is there
    const fn = String(((a || {}).firm || {}).name || "").trim();
    if (fn && S.firm && S.firm.firmName !== fn){ S.firm.firmName = fn; Store.saveFirm(); }
    try { pickEngine(); } catch (e){}      // the plan may provide Claude
    FirmGate.load();                                      // the console's switches (src/js/99)
    if (typeof SUP === "object") SUP.load(true);          // the Help count: tickets awaiting an answer
    }
    if (!quiet) render();
    return a;
  } catch (e){ if (!quiet) toast("Could not read the account: " + e.message); return null; }
}
function accountBalance(){ return S.account && S.account.firm ? num(S.account.firm.balance) : null; }
// charge for work done here; returns true when the work may go ahead
async function charge(code, qty, ref, note){
  charge.why = "";                                       // why the last charge was refused (low_balance, module_off, firm_off, read_only)
  if (!Cloud.on() || !S.account) return true;           // not signed in: nothing is charged
  try {
    const r = await Cloud.rpc("charge_usage", {p_code: code, p_qty: qty, p_ref: ref || "", p_note: note || ""});
    if (r && r.ok){ if (S.account.firm) S.account.firm.balance = r.balance; renderTop(); return true; }
    charge.why = (r && r.reason) || "refused";
    if (r && r.reason === "low_balance"){
      S.creditStop = {at: Date.now(), needed: r.needed, balance: r.balance, code};
      toast("Credit finished: " + INR.format(num(r.needed)) + " needed, " + INR.format(num(r.balance)) + " left. Ask the administrator to add credit.");
    } else if (r && r.reason === "module_off") toast("This part is switched off for your firm.");
    else if (r && r.reason === "firm_off") toast("This firm's account is switched off. Contact the administrator.");
    else if (r && r.reason === "read_only") toast("Your FinCom account is read-only until the monthly fee is paid. Everything can still be seen and exported. Ask the administrator to add credit.");
    render();
    return false;
  } catch (e){ return true; }                            // never block work because the internet is down
}
/* ---------- the firm's own account screen ---------- */
/* ---------- platform administration: moved to FinCom's console (console.fincom.live, console phase 1b) ---------- */

// where a link in an email should bring the person back: this page, without its #…
function appUrl(){ return location.origin + location.pathname; }
// FinCom opened from a sign-in link: the way back from Google / Microsoft or the email's confirmation link (?code=, the
// PKCE flow: signed in only in the browser that started it), an invite or reset link (#access_token=…&type=invite|
// recovery: the password first), or an error. lib/authLink.jsx (the React app's own file) takes it, before start()
// decides whose copy to open (security review of 26-Oct-2026, M1: a link with someone's tokens no longer signs in)
function takeAuthLink(){
  if (!/[?&#](code|access_token|error_description)=/.test(location.search + location.hash)) return;
  let n = 0;
  return new Promise(done => { const go = () => window.loadAuthLink ? window.loadAuthLink().then(m => m.takeReturn()).catch(e => { Cloud.st.error = "Sign-in did not finish: " + e.message; }).then(done) : ++n > 500 ? done() : setTimeout(go, 20); go(); });
}

/* ---------- nothing is shown until someone signs in: the page is React (app/src/screens/SignIn.jsx) ---------- */
function signInNeeded(){
  if (window.claude) return false;                 // inside claude.ai, for trying things out
  if (S.setPassword) return true;                  // arrived from an invite or reset link: the password comes first
  if (Cloud.on()) return !!Cloud.st.mfa;           // signed in (works offline once signed in), unless the code is still due
  return Cloud.cfg().gate !== false;
}
// signup v12: the form's answer is always "check your email" (the account is made once the email's link is clicked);
// the form goes with this browser's PKCE challenge (lib/authLink.jsx)
Cloud.signUp = d => window.loadAuthLink().then(m => m.signUp(d));
// the first sign-in of a confirmed person with no firm: their own firm, with its starting credit (the signup function's
// provision; it makes nothing for an unconfirmed email, an invited member, or anyone who has a firm already)
Cloud.provision = async function(){
  await this.fresh().catch(() => {});
  const c = this.cfg(), s = this.sess();
  if (!s) throw new Error("Signed out");
  const r = await fetch(c.url.replace(/\/+$/, "") + "/functions/v1/signup", {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, body: JSON.stringify({action: "provision"})});
  return await r.json().catch(() => ({ok: false}));
};
// "Continue with Google / Microsoft" (Supabase Auth's providers 'google' and 'azure'): shown only for the providers switched
// on in the project, as its public /auth/v1/settings says (external.google, external.azure)
function loadAuthProviders(){
  const c = Cloud.cfg();
  if (S.authProviders || S.authProvidersAsked || !c.url || navigator.onLine === false) return;
  S.authProvidersAsked = true;
  fetch(c.url.replace(/\/+$/, "") + "/auth/v1/settings", {headers: {apikey: c.key}})
    .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
    .then(j => { const e = (j && j.external) || {}; S.authProviders = {google: e.google === true, azure: e.azure === true}; render(); }, () => { S.authProvidersAsked = false; });
}
// the register form's coupon (migration 120's coupon_redeem, source 'signup'): tried once, at the first sign-in with the
// firm; what it says (applied, or why not) is told in a toast; not applied, it can be entered in Settings, Plan and credit
Cloud.signupCoupon = function(){
  const code = lsGet("fincom:signup-coupon"); lsDel("fincom:signup-coupon");
  if (!code) return;
  const again = " You can enter it in Settings, Plan and credit.";
  this.rpc("coupon_redeem", {p_code: code, p_source: "signup"}).then(
    r => { toast(r && r.ok ? "Coupon " + code + ": " + r.message : "Coupon " + code + ": " + ((r && r.error) || "not applied.") + again); if (r && r.ok) loadAccount(true); },
    () => toast("The coupon " + code + " could not be applied just now." + again));
};
Cloud.oauth = function(provider){
  keepChoice();
  window.loadAuthLink().then(m => m.startOAuth(provider)).catch(e => { Cloud.st.error = e.message; render(); });
};


/* ---------- Client setup: React (app/src/screens/Settings.jsx) ---------- */

/* ---------- Client: send to Tally: React (app/src/screens/Post.jsx) ---------- */

/* ---------- Company switcher (F3) ---------- */
function switcherList(){
  const q = (S.switcher.q || "").trim().toLowerCase();
  const rec = recentIds();
  let list = sortedCompanies();
  // ui-tidy (13-Oct-2026): a client is found by its name, GSTIN, PAN (its own, or the one inside its GSTIN) or Tally name
  if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || (c.gstin || "").toLowerCase().includes(q) || (c.pan || "").toLowerCase().includes(q) || (c.tallyName || "").toLowerCase().includes(q));
  else list.sort((a, b) => { const ia = rec.indexOf(a.id), ib = rec.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name); });
  return list;
}
// the client switcher is drawn by React (app/src/Switcher.jsx), with its own keys
function renderSwitcher(){ if (window.FinComReact) FinComReact.sw(); }
function openSwitcher(){ if (!Object.keys(S.companies).length){ goHome(); S.addingCo = true; render(); return; } S.switcher = {q:"", idx:0}; renderSwitcher(); }
// next-fix-hang-home (FINCOM-APP-STAGING-H, staging 12-Nov-2026 06:18 UTC: 2,124 ms in a timer, a click on the sidebar's
// Clients from a large client's books): every page change (navHome, goHome, goSettings, goTallyPage, openCompany) closed
// the switcher first, and that drew the whole page again, the client's screen being left with all its figures (the TDS
// page: three quarters of the click), though no switcher was open and the page change draws the page itself at once.
// Now the switcher is drawn closed only when one was open; a page change that draws right after (drawn: true) only
// takes it away, its own drawing shows the page without it (nothing is painted in between). tests/run_hang_leave_client.py
function closeSwitcher(drawn){ const was = !!S.switcher; S.switcher = null; if (was && !drawn) renderSwitcher(); }

// tab: the client's page to open on (saveNewCompany: its Tally card), drawn at once on it; quiet: not drawn here, the
// caller draws it at once (Route.apply, on the page its address names: the page was drawn twice, once on the tab before)
async function openCompany(cid, tab, quiet){
  loadDocq().catch(() => {});
  if (!S.companies[cid]) return;
  closeSwitcher(true);
  const changed = S.coId !== cid;
  // (next-speed-worker, review of part 1: the engine's worker keeps nothing of the client before)
  if (changed && typeof Engine === "object") Engine.clear("another client");
  S.coId = cid; S.view = "company"; S.arm = null;
  if (changed && typeof TStale === "object") TStale.reset("prog:");   // (the rows' marks: reliability round)
  if (changed){ S.tab = "dash"; S.filter = "draft"; S.selected = null; S.partySel = null; S.step = null;
    // the periods of the books pages are the client's own (smart moves round 1): chosen again for this client when shown
    S.tdsFy = ""; S.tdsQ = ""; S.tdsView = ""; S.tdsPickForm = ""; S.gstYm = ""; S.gstView = ""; S.gstPart = ""; S.gstSub = ""; S.misRange = null; S.rptFy = ""; }
  if (tab) S.tab = tab;
  lsSet("tdsdesk:last", cid);
  const rec = recentIds().filter(x => x !== cid); rec.unshift(cid); lsSet("tdsdesk:recent", JSON.stringify(rec.slice(0, 10)));
  if (!D(cid).loaded){
    S.loadingCo = true; render();
    try { await Store.loadCompany(cid); }
    catch (e){ S.loadingCo = false; toast("This client could not be opened. Check your connection and try again."); goHome(); return; }
    S.loadingCo = false;
  }
  pruneStaleHashes(cid);
  // next-fix-back-to-client (FINCOM-APP-STAGING-K): the bills' counts (refreshStats: every draft's checks worked out,
  // about 0.6 ms a draft here) after the opening's drawing, which they shared, a few drafts a task (refreshStatsSoon);
  // drawn again only when the drafts' count the sidebar shows changed (the others are on Clients and Today, drawn there)
  const was = (CO(cid) && CO(cid).stats || {}).drafts;
  refreshStatsSoon(cid).then(n => { if (n && S.view === "company" && S.coId === cid && (CO(cid).stats || {}).drafts !== was) render(); });
  if (!quiet) render();
  window.scrollTo(0, 0);
  // FinCom Bridge 2.1.3: the client's Tally computer brings in what changed in Tally since its last read (one light update)
  try { if (typeof TWake === "object") TWake.open(cid); } catch (e){}
  // round 17 (04-Oct-2026): a posting FinCom's cloud finished by Tally's reply while this client was not open is marked
  // on its bills and bank lines now (postReconcile, src/js/59: reads the finished postings, sends nothing to Tally)
  setTimeout(() => { try {
    if (typeof postReconcile !== "function" || typeof CloudJobs !== "object") return;
    if (CloudJobs.list) { if (postReconcile(cid) && S.coId === cid) render(); }
    else if (typeof CloudJobs.load === "function") Promise.resolve(CloudJobs.load()).then(() => render(), () => {});
  } catch (e){} }, 0);
  // 02-Oct-2026: the Tally company this client may post to, set by itself when it is clear (one linked, same GSTIN)
  // 26-Oct-2026: a client linked to one Tally company and with none confirmed: that company, confirmed from the link
  setTimeout(() => { try { if (typeof postToFromLink === "function") postToFromLink(S.companies[cid]).then(v => { if (!v && typeof autoPostTo === "function") return autoPostTo(S.companies[cid]); }).catch(() => {}); } catch (e){} }, 0);
  // the client's ledger list, read on opening the client (from the cloud copy when linked, else the bridge); then the
  // Client setup ledgers of the wrong tax head or section, or not in Tally, are set to the ones that fit (and saved)
  // (next-speed-worker: in a task of its own after the opening's drawing, which it shared: 114 ms in one task on a
  // client of 4,100 ledgers and 100,000 made-up entries; the same matching, a moment later)
  if (typeof Ledgers === "object") Ledgers.load(cid).then(() => setTimeout(() => { if (S.coId === cid && Ledgers.cid() === cid && autoMapCompanyLedgers(CO(cid)).length) render(); }, 0), () => {});
}
function goHome(){ closeSwitcher(true); S.view = "home"; S.arm = null; render(); }

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */
const timers = {}, laterFns = {};
function later(key, fn, ms){
  clearTimeout(timers[key]); laterFns[key] = fn;
  timers[key] = setTimeout(() => { delete timers[key]; delete laterFns[key]; fn(); }, ms);
}
// a bill's typed change waits a moment before it is saved (billSaveLater): pendingEdit("e" + id) says one is waiting
// (cloudApplyNow then keeps it over a copy coming in), flushBillSaves() makes every waiting save now (leaving the page,
// the tab hidden, signing out), so a change typed in the last moment is never lost or left unsent
const billSaveKeys = new Set();
function pendingEdit(key){ return !!laterFns[key]; }
function billSaveLater(e, cid){ const key = "e" + e.id; billSaveKeys.add(key); later(key, () => { billSaveKeys.delete(key); Store.saveEntry(cid, e); }, 600); }
function flushBillSaves(){
  let n = 0;
  [...billSaveKeys].forEach(key => {
    billSaveKeys.delete(key);
    const fn = laterFns[key]; if (!fn) return;
    clearTimeout(timers[key]); delete timers[key]; delete laterFns[key];
    try { fn(); n++; } catch (e){}
  });
  return n;
}
// leaving the page or hiding the tab: the waiting bill saves are made, and sent to the firm account straight away
function flushBillSavesAndSend(){
  if (!flushBillSaves()) return;
  try { if (typeof Cloud === "object" && Cloud.on() && Cloud.st.firm && !Cloud.st.mfa && Cloud.cfg().auto !== false && typeof cloudPushNow === "function") cloudPushNow(); } catch (e){}
}
if (typeof window === "object" && typeof document === "object" && window.addEventListener){
  window.addEventListener("pagehide", flushBillSavesAndSend);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushBillSavesAndSend(); });
}
function curEntry(){ return S.view === "company" && S.selected ? D().entries[S.selected] : null; }

/* ---------- editing a draft bill: called by the bill screen (React: app/src/screens/Bill.jsx) ---------- */
// a field read from the bill (e.x): saved a moment after typing stops; the date at once
function billSetX(e, key, value){
  if (!e || e.status !== "draft") return;
  const cid = S.coId;
  // with the client's ledger list here, the party ledger is matched again by itself (billAutoLedgers); without it, the name
  if (key === "vendorName" && !hasLedgerList() && (!e.partyLedger || e.partyLedger === e.x.vendorName)) e.partyLedger = value;
  e.x[key] = /vendorGstin|vendorPan|buyerGstin/.test(key) ? String(value).toUpperCase() : value;
  if (e.uncertain) e.uncertain = e.uncertain.filter(k => k !== key);
  if (key === "invoiceDate"){ Store.saveEntry(cid, e); render(); return; }
  billSaveLater(e, cid);
  later("r", render, 350);
  if (window.FinComReact) FinComReact.redraw();
}
// a ledger or the narration, as typed
function billSetText(e, key, value){
  if (!e || e.status !== "draft") return;
  const cid = S.coId;
  e[key] = value;
  // a ledger a person typed or picked is theirs: not changed by itself afterwards (empty: picked by itself again)
  if (key === "partyLedger"){ e.partyUserSet = !!String(value).trim(); e.partyAuto = !e.partyUserSet; e.partyFrom = ""; }
  if (key === "expenseLedger"){ e.expenseUserSet = !!String(value).trim(); e.expenseAuto = !e.expenseUserSet; e.expenseFrom = ""; }
  billSaveLater(e, cid); later("r", render, 350);
  if (window.FinComReact) FinComReact.redraw();
}
// a GST or TDS ledger chosen on the bill (key "gst:cgst", "rcm-in:sgst", "tds"): checked by compute against the line's
// tax head or section (a ledger of another head is refused there); empty: picked by itself again
function billSetTaxLed(e, key, value){
  if (!e || e.status !== "draft") return;
  const cid = S.coId;
  e.taxLed = Object.assign({}, e.taxLed || {});
  if (String(value || "").trim()) e.taxLed[key] = value; else delete e.taxLed[key];
  // (re-review of bac94a801) more than one GSTIN: a reverse charge ledger picked on a bill to another GSTIN is kept for it
  const co = CO(cid), rg = co && co.multiGstin && /^rcm-/.test(key) && String(value || "").trim() ? billReg(e, co) : "";
  if (rg){ co.gstByReg = co.gstByReg || {}; co.gstByReg[rg.slice(0, 2)] = Object.assign({}, co.gstByReg[rg.slice(0, 2)], {[key]: value}); Store.saveCompany(co); }
  billSaveLater(e, cid); later("r", render, 350);
  if (window.FinComReact) FinComReact.redraw();
}
// a choice on the bill: the payment type, why TDS is not booked, earlier bills' TDS, a ledger picked from a list
function billSetChoice(e, key, value){
  if (!e || e.status !== "draft") return;
  const cid = S.coId, prev = e.natureId;
  e[key] = value;
  if (key === "natureId"){
    e.confirmType = false;
    if (!hasLedgerList() && (!e.expenseLedger || e.expenseLedger === CO().expenseLedgers[prev])) e.expenseLedger = CO().expenseLedgers[value] || e.expenseLedger;
  }
  if (key === "expenseLedger"){ e.expenseUserSet = true; e.expenseFrom = ""; }
  Store.saveEntry(cid, e); refreshStats(cid); render();
}
// who is signed in, for the audit trail
function whoAmI(){ return (typeof Cloud === "object" && Cloud.st && Cloud.st.email) || "this computer"; }
// "Deduct anyway (expected to cross the limit)": a bill below the limits, TDS deducted on a person's say-so.
// Who ticked it and why is kept on the bill and in the audit trail (review item 3).
function billDeductAnyway(e, on, why){
  if (!e || e.status !== "draft") return;
  const cid = S.coId;
  if (on){
    e.tdsAlways = true; e.tdsSkip = null; e.tdsForce = true;
    e.tdsAlwaysBy = whoAmI(); e.tdsAlwaysAt = new Date().toISOString(); e.tdsAlwaysWhy = why || "expected to cross the yearly limit";
  } else { e.tdsAlways = false; e.tdsForce = false; e.tdsAlwaysBy = ""; e.tdsAlwaysAt = ""; e.tdsAlwaysWhy = ""; }
  auditEvent(on ? "tds_deduct_anyway" : "tds_deduct_anyway_off", (e.x.vendorName || "") + " bill " + (e.x.invoiceNo || e.id) + (on ? ": " + e.tdsAlwaysWhy : ""), cid);
  Store.saveEntry(cid, e); refreshStats(cid); render();
}
// "Deduct TDS on this bill"
function billBookTds(e, on){
  if (!e || e.status !== "draft") return;
  const cid = S.coId, c0 = compute(e, cid);
  if (on && c0.tdsWould <= 0) return billDeductAnyway(e, true);
  if (!on && c0.anyway) return billDeductAnyway(e, false);
  if (on){
    // book it: clear a bill-level choice, or override a supplier/client setting for this bill
    if (e.tdsSkip) e.tdsSkip = null;
    if (c0.skip && c0.skip.from !== "bill") e.tdsForce = true;
    if (!compute(e, cid).skip) e.tdsForce = e.tdsForce || false;
  } else {
    e.tdsForce = false;
    if (!tdsSkipOf(e, CO(cid), c0.party)) e.tdsSkip = "pay";
  }
  Store.saveEntry(cid, e); refreshStats(cid); render();
}
// the GST section: reverse charge (on, category, rate, inter-state) and blocked credit (on, category)
function billGst(e, k, v){
  if (!e || e.status !== "draft") return;
  const cid = S.coId, co0 = CO(cid);
  if (k === "rcm"){
    if (v){ const sg = suggestRcm(e, co0); const cat = (e.rcm && e.rcm.cat) || (sg && sg.cat) || "other"; e.rcm = {on:true, cat, rate:catRate(cat), inter:null}; }
    else { e.rcm = Object.assign({}, e.rcm || {}, {on:false}); e.rcmDismissed = true; }
  }
  if (k === "rcmCat"){ e.rcm.cat = v; e.rcm.rate = catRate(v); }
  if (k === "rcmRate") e.rcm.rate = num(v);
  if (k === "rcmInter") e.rcm.inter = v;
  if (k === "block"){ const sg = suggestBlock(e, co0); e.itcBlock = {on: v, cat: (e.itcBlock && e.itcBlock.cat) || (sg && sg.cat) || BLOCK_CATS[0].id}; if (!v) e.blockDismissed = true; }
  if (k === "blockCat") e.itcBlock = {on:true, cat:v};
  Store.saveEntry(cid, e); refreshStats(cid); render();
}
// (billReadLedgers, focusBillField: src/js/99-bill-suppliers.js, with the bill screens)
// "Booked before for this supplier": use that expense ledger
function billUseExpense(e, name){ if (e && e.status === "draft"){ e.expenseLedger = name; e.expenseUserSet = true; e.expenseFrom = ""; Store.saveEntry(S.coId, e); render(); } }
// a ledger not in Tally: use a suggested one (to) or create it; the same fix goes to every bill waiting with it
function billFixLedger(role, old, to){
  const cid = S.coId;
  const apply = name => {
    const e0 = curEntry();
    if (e0 && !e0.snapshot){
      if (role === "party"){ e0.partyLedger = name; e0.partyUserSet = true; e0.partyAuto = false; e0.partyFrom = ""; }
      else if (role === "expense"){ e0.expenseLedger = name; e0.expenseUserSet = true; e0.expenseAuto = false; e0.expenseFrom = ""; }
      Store.saveEntry(cid, e0);
    }
    const n = replaceLedgerInWaiting(cid, old, name, role);
    toast("\u201c" + name + "\u201d used" + (n > 1 ? " in " + n + " bills" : "") + (["gst", "tds", "roundoff", "rcm-in", "rcm-out"].includes(role) ? ", and saved in Client setup" : "") + ".");
    refreshStats(cid); render();
  };
  if (to) apply(to);
  else openCreateLedger(old, null, null, {group: role === "party" ? "Sundry Creditors" : role === "expense" ? "Indirect Expenses" : role === "roundoff" ? "Indirect Expenses" : "Duties & Taxes", onCreated: name => apply(name)});
}
/* ---------- navigation actions: called by the React screens and by the click handler below ---------- */
function goClient(to){
  const cid = S.coId;
  if (!cid) return;
  const go = () => {
    S.colPop = null; S.drawerOpen = false;
    if (to === "dash"){ S.tab = "dash"; S.step = null; render(); window.scrollTo(0, 0); return; }
    if (to === "inbox"){ S.tab = "clientInbox"; S.step = null; render(); window.scrollTo(0, 0); return; }
    if (to === "txn"){ S.tab = "txn"; S.step = null; render(); window.scrollTo(0, 0); return; }
    if (to === "books"){ S.tab = "books"; S.step = null; if (BOOKS_OWN_PAGES.includes(S.booksTab)) S.booksTab = S.booksLast || "import"; render(); window.scrollTo(0, 0); return; }
    if (to.indexOf("books:") === 0){ if (!BOOKS_OWN_PAGES.includes(S.booksTab)) S.booksLast = S.booksTab; S.tab = "books"; S.booksTab = to.slice(6); S.step = null; render(); window.scrollTo(0, 0); if (S.booksTab === "lookup") setTimeout(() => { const a = document.getElementById("lkAsk"); if (a && !(S.lk && S.lk.res)) a.focus(); }, 60); return; }
    if (to === "post"){ goStep("post", "bills"); return; }
    if (to === "bank" && (!S.bank || S.bank.cid !== cid)) loadBank(cid).then(() => render());
    goStep("review", to === "bills" ? "bills" : to);
  };
  if (S.view !== "company" || S.coId !== cid) openCompany(cid).then(go); else go();
}
// a section of the firm's Settings (the firm menu in the sidebar, and page links)
function goSettings(sec){ closeSwitcher(true); S.firmMenu = false; S.tallyPanel = false; S.view = "home"; S.homeTab = "rules"; S.settingsTab = sec || null; S.step = null; S.arm = null; render(); window.scrollTo(0, 0); }
function navHome(tab){ if (tab === "help" && typeof SUP === "object" && !(S.view === "home" && S.homeTab === "help")) S.helpCtx = SUP.context(); closeSwitcher(true); S.firmMenu = false; S.tallyPanel = false; S.view = "home"; S.homeTab = tab; S.step = null; S.addingCo = false; S.arm = null; if (tab === "rules") S.settingsTab = null; render(); window.scrollTo(0, 0); }
function goTab(tab){ S.tab = tab; S.step = null; S.arm = null; render(); }
function toggleSetup(){ S.step = null; S.tab = isSetupTab(S.tab) ? "invoices" : "settings"; render(); }
// a control drawn by React answers its own events; these handlers take the old screens, and the old pieces a React
// screen still shows inside it (marked data-legacy)
// delete a bill (asks first); not one already in Tally
// Delete is a soft delete (review item 24): only the firm's owner, with a reason; the bill is kept under "Deleted"
// with its document and can be restored. Working offline (no firm account) there is no owner to ask for.
function canDeleteBills(){
  if (!Cloud.on() || !S.account) return true;
  return S.account.superadmin === true || ((S.account.me || {}).role === "owner");
}
// round 14c (C5b): a bill with a live posting (in Tally, posted and not yet confirmed, or its FinCom id still held by the
// cloud's tally_post_ids / a finished posting of the cloud): the voucher Tally gave it, or "being checked"
function billLivePosting(e, cid){
  if (!e) return null;
  cid = cid || S.coId;
  const vch = (e.tallyVchNo || (e.tally && (e.tally.vchNo || e.tally.number)) || "").toString().trim();
  if (e.exportedAt || e.postUnconfirmed) return {vch};
  if (typeof postIdReleased === "function" && postIdReleased(e.id, cid) === false) return {vch};
  if (typeof CloudJobs === "object" && CloudJobs.list && CloudJobs.forClient(cid).some(j => CloudJobs.okIn(j).has(String(e.id)))){
    const r = [].concat(...CloudJobs.forClient(cid).map(j => j.results || [])).find(x => x && String(x.id) === String(e.id) && x.ok);
    return {vch: vch || (r && (r.vchNumber || r.vchNo)) || ""};
  }
  return null;
}
function billDelete(id){
  const e = D().entries[id];
  if (!e) return;
  if (!canDeleteBills()){ toast("Only the firm\u2019s owner can delete a bill. Mark it \u201cNo entry\u201d instead, or ask the owner."); return; }
  // a bill with a posting is not deleted here (owner, item 5)
  if (billPostLive(e, S.coId)){ toast("Posted to Tally. Delete it in Tally first, then press \u201cDeleted in Tally\u201d under this bill."); return; }
  billDeleteAsk(e);
}
function billDeleteAsk(e){
  askConfirm({title: "Delete this bill?", ok: "Delete", danger: true,
    body: '<p class="note">' + esc(e.x.vendorName || e.fileName || "") + (e.x.invoiceNo ? " \u00b7 " + esc(e.x.invoiceNo) : "") + ". It moves to \u201cDeleted\u201d with its document, and can be restored from there.</p>" +
      '<label class="f" style="margin-top:8px"><span>Why is it deleted?</span><input type="text" id="delWhy" maxlength="200" placeholder="For example: uploaded twice, not this client\u2019s bill"></label>',
    read: () => ((document.getElementById("delWhy") || {}).value || "").trim(),
    validate: why => why.length < 3 ? "Write why the bill is deleted." : ""}).then(r => {
    if (!r) return;
    if (e.status === "approved") unapply(e, S.coId, {force: true});
    if (S.revSel) S.revSel.delete(e.id);
    if (S.drawerOpen && S.selected === e.id) S.drawerOpen = false;
    softDeleteEntry(e, r.data); refreshStats(S.coId); toast("Deleted. It is under \u201cDeleted\u201d, where it can be restored."); render();
  });
}
function softDeleteEntry(e, why){
  e.deleted = {at: new Date().toISOString(), by: whoAmI(), reason: String(why || "").slice(0, 200), status: e.status};
  e.status = "deleted";
  unregisterHash(S.coId, e.fileHash);            // the same file can be uploaded again
  if (S.selected === e.id) S.selected = null;
  Store.saveEntry(S.coId, e);
  auditEvent("bill_delete", (e.x.vendorName || e.fileName || "") + " " + (e.x.invoiceNo || e.id) + ": " + e.deleted.reason, S.coId);
}
// back to To review (an approved bill was taken off its supplier's totals when deleted, so it is approved again)
function billRestore(id){
  const e = D().entries[id];
  if (!e || e.status !== "deleted") return;
  if (!canDeleteBills()){ toast("Only the firm\u2019s owner can restore a deleted bill."); return; }
  e.restored = {at: new Date().toISOString(), by: whoAmI(), was: e.deleted};
  // a bill already in Tally (cleared after 90 days) goes back to where it was, not to be posted again
  e.status = e.exportedAt && e.deleted && e.deleted.status ? e.deleted.status : "draft"; e.deleted = null;
  if (e.fileHash) registerHash(S.coId, e.fileHash, e.id);
  Store.saveEntry(S.coId, e);
  auditEvent("bill_restore", (e.x.vendorName || e.fileName || "") + " " + (e.x.invoiceNo || e.id), S.coId);
  // where it is now, said and shown: a bill in Tally over 24 hours is listed in Transactions only (billOld, src/js/03),
  // so no bill stays open that the list does not show
  const old = billOld(e), where = {draft: "To review", approved: billInTally(e) ? "In Tally" : "Post to Tally", duplicate: "Duplicates", rejected: "No entry"}[e.status] || "";
  if (old) S.selected = null; else { S.filter = e.status; S.selected = e.id; }
  refreshStats(S.coId); toast(old ? "Restored; it is in Transactions." : "Restored to " + where + "."); render();
}
// round 14c (C1, C2): the items of compute().missing that are a box on the bill (data-focus-field on its input), and the
// click that puts the cursor there; the first missing one is marked bk-missing when the bill opens
const MISSING_FIELD = {"invoice date": "invoiceDate", "supplier name": "vendorName", "taxable value": "taxable", "party ledger": "partyLedger", "expense ledger": "expenseLedger", "TDS ledger": "tdsLedger"};
function missingField(item){ return MISSING_FIELD[String(item || "").trim()] || ""; }
function firstMissingField(missing){ for (const m of (missing || [])){ const k = missingField(m); if (k) return k; } return ""; }
// C1 (the bulk buttons): why no bill is ready, counted from the drafts' missing lists: "No bill is ready: 2 need an invoice
// date, 1 a party ledger"
function noneReadyWords(rows){
  const counts = new Map();
  (rows || []).forEach(r => { const c = r.c || compute(r.e), seen = new Set(); (c.missing || []).forEach(m => { if (seen.has(m)) return; seen.add(m); counts.set(m, (counts.get(m) || 0) + 1); }); });
  if (!counts.size) return "";
  const art = m => /^(your |a |an |confirmation)/.test(m) ? m : /^[aeiou]/i.test(m) ? "an " + m : "a " + m;
  const parts = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([m, n], i) => n + " " + (i === 0 ? (n === 1 ? "needs " : "need ") : "") + art(m));
  return "No bill is ready: " + parts.join(", ") + ".";
}
// the bills in the list as shown (Invoices.jsx orders them the same way), and a step to the next or previous one
function billList(){
  const all = Object.values(D().entries || {}), f = S.filter || "draft";
  return all.filter(e => e.status === f).sort((a, b) => (f === "draft" ? byDate(a, b) : byDate(b, a)));
}
function billStep(dir){
  const list = billList(); if (!list.length) return;
  const i = list.findIndex(e => e.id === S.selected);
  const next = list[Math.min(list.length - 1, Math.max(0, i < 0 ? 0 : i + dir))];
  if (next && next.id !== S.selected){ S.selected = next.id; render(); }
}
// the bank's buttons (data-act="bank…" in the old bank screen), for a React screen
function bankAct(act){ return bankClick({dataset: {act}}); }
// Transactions (app/src/screens/Txn.jsx): a kind of register, an entry opened where it is worked on, its document
function txnTabGo(k){ S.txnTab = k; render(); }
function txnOpenDoc(key, path, name){
  toast("Opening the document…");
  FileStore.get(S.coId, key, path || "", name || "").then(f => {
    if (f) window.open(blobUrl(f), "_blank");
    else toast("That document could not be found on this computer or in the firm account.");
  });
}
// a filter kept in S[id] (S.r1F, S.b2F, …): a box typed in (typed: the page follows a moment later) or a choice
function setFilter(id, key, val, typed){ S[id] = Object.assign({}, S[id], {[key]: val}); if (typed){ FinComReact.redraw(); later(id + "q", render, 250); } else render(); }
function clearFilter(id){ S[id] = {}; render(); }
// (a new tolerance re-matches every month: one that moves the credit of a filed 3B is asked first, with a reason)
function r2SetTol(v){
  const tol = Math.max(0, num(v)), reg = (typeof r2Reg === "function" ? r2Reg(S.books) : "") || S.gstReg || "";
  if (typeof GSTLock === "object" && !GSTLock.now(reg)){ render(); return; }
  const go = () => { const st = GST2B.state(); st.opt = Object.assign({}, st.opt, {tol}); saveBooks(); render(); };
  const w = typeof GSTLock === "object" && GSTLock.pair ? GSTLock.pair(reg, null, null, st => { st.opt = Object.assign({}, st.opt, {tol}); }) : "";
  if (!w) return go();
  GSTLock.ask(reg, GSTLock.moved || [], ["r3b"], "2B tolerance " + tol, w).then(y => { if (y) go(); else render(); });
}
// "Same": a likely pair confirmed; "Not the same" or "Unlink": the 2B document and those Tally entries are kept apart
// (a change that would move the credit of a GSTR-3B already filed is refused: GSTLock.pair, src/js/47, works it out)
function r2Locked(keys, ids, change){ const reg = (typeof r2Reg === "function" ? r2Reg(S.books) : "") || S.gstReg || ""; if (typeof GSTLock !== "object") return false; if (!GSTLock.now(reg)) return true; const w = GSTLock.pair ? GSTLock.pair(reg, keys, ids, change) : ""; if (w) toast(w); return !!w; }
const r2Do = {confirm: (key) => (st) => { st.confirm[key] = "yes"; }, unlink: (key, ids) => (st) => { ids.forEach(id => { st.confirm[key + ">" + id] = "no"; }); delete st.link[key]; delete st.confirm[key]; },
  link: (key, ids) => (st) => { st.link[key] = ids.slice(); delete st.confirm[key]; }};
// (true when done, false when refused: the 2B screen tells the automatic run only what was done)
function r2Confirm(key){ if (r2Locked([key], [], r2Do.confirm(key))) return false; r2Do.confirm(key)(GST2B.state()); saveBooks(); render(); return true; }
function r2Unlink(key, ids){ if (r2Locked([key], ids, r2Do.unlink(key, ids))) return false; r2Do.unlink(key, ids)(GST2B.state()); saveBooks(); render(); return true; }
// a 2B document not found in Tally, linked by hand to the entry it was booked as
function r2Link(key, id){ if (id && r2Locked([key], [id], r2Do.link(key, [id]))) return; if (id) r2Do.link(key, [id])(GST2B.state()); saveBooks(); render(); }
// a remark on a document (r2Tag): app/src/lib/itcSync.js, the decision on that bill (ITCDec)
// one setting of a page kept in S (S.inregF, S.inregScope, …); typed: the page follows a moment later
function setAndShow(key, val, typed){ S[key] = val; if (typed){ FinComReact.redraw(); later(key, render, 250); } else render(); }
// a TDS return's pages (app/src/screens/TdsReturn.jsx): its tabs, filters, sorting, the rows opened, challans
function tdsTabGo(id){ S.tdsTab = id; S.tdsFix = ""; render(); }
function tdsFilterClear(tab){ S.tdsFl = Object.assign({}, S.tdsFl, {[tab]: {}}); render(); }
function tdsSortBy(tab, k){ const cur = (S.tdsSort || {})[tab] || {}; S.tdsSort = Object.assign({}, S.tdsSort, {[tab]: {k, d: cur.k === k ? -(cur.d || 1) : 1}}); render(); }
// tds-challans (10-Oct-2026): a challan is never used beyond its amount; the tagging goes through TDSCH.tag (src/js/65).
// (tdsAlloc, one row to a challan, called by nothing since the React screens: taken out with next-fix-mis-freeze for
// legacy.js's budget)
// many deductions at once (Entries: the ticked ones): to a challan (off their challans: tdsTakeOff, src/js/86; the old
// tdsUntagMany here, called by nothing since the React screens, taken out with next-fix-tds-party for legacy.js's budget)
function tdsTagMany(ids, chId){ const r = TDSCH.tag(ids, chId); if (!r.ok){ toast(r.why); return r; } toast(r.n + " deduction" + (r.n === 1 ? "" : "s") + " tagged to challan " + TDSCH.label(TDS.challans().find(c => c.id === chId)) + "."); S.tdsSel = {}; render(); return r; }
// a TDS payment voucher in Tally becomes a challan, once its BSR code and serial are given, or its CIN (tds-challans:
// the CIN's own date of deposit then; the voucher's section when it pays one section only)
function challanFromBooks(vid, bsr, ser){
  const p = TDS.paymentsFromBooks().find(x => x.vid === vid); if (!p) return false;
  const k = TDSCH.cin(bsr);
  if (!k && (!String(bsr || "").trim() || !String(ser || "").trim())){ toast("Fill the BSR code and the challan serial number, or the 20-digit CIN, first."); return false; }
  const secs = (p.sections || []).filter(Boolean);
  // the TDS check of 22-Oct-2026, H3: a payment of several sections, a challan a section (whole rupees, adding up to what the
  // bank paid); the serial given goes on the largest, the others are drafts that ask for their own (Challans)
  S.books.challans = (S.books.challans || []).concat((p.parts || [{section: secs.length === 1 ? secs[0] : "", tax: p.tax}]).map((x, i) => {
    const c = {id: uid("ch"), bsr: k ? k.bsr : bsr.trim(), serial: i ? "" : k ? k.serial : ser.trim(), date: k ? k.date : p.date, tax: x.tax, interest: i ? 0 : num(p.interest), fromVoucher: p.vid,
      section: TDS.sec(x.section), minorHead: "200", from: "books", autoPlace: "pending"};
    if (i) c.draft = "serial";
    if (k && !i) c.cin = k.cin;
    if (num(p.fee) && !i) c.fee = num(p.fee);              // bridge 2.4.3 (review 243 R2): the interest and fee Tally marks on the payment
    if (num(p.others) && !i) c.others = num(p.others);
    return c; }));
  const pl = typeof TDSReg === "object" ? TDSReg.placeNew().filter(x => x.suggested) : [];
  saveBooks(); toast("Challan added from the books." + (pl.length ? " What it pays is suggested on " + pl[0].form + " " + pl[0].q + " " + pl[0].fy + ": confirm it on Challans." : "")); render(); return true;
}
// a table printed, or saved as PDF, with the client's name above it
function printTable(id, title){
  const co = CO(), el = document.getElementById(id);
  printView(title || co.name, "<h1>" + esc(co.name) + '</h1><p class="note">' + esc(title || "") + " · printed " + fmtDate(new Date().toISOString().slice(0, 10)) + "</p>" + (el ? el.outerHTML : ""));
}
// TDS & GST from the books (app/src/screens/Books.jsx): a tab of the books; in TDS, a year, a quarter's return
// parts of the books with a sidebar entry of their own, outside "TDS & GST" (MIS, Accounts and Audit moved out: review item 7)
const BOOKS_OWN_PAGES = ["reports", "lookup", "letters", "mis", "fs", "audit", "recon"];
function booksTabGo(tab, gstPart){ S.booksTab = tab; if (gstPart){ S.gstPart = gstPart; S.gstView = "return"; S.gstSub = ""; } render(); }
function tdsNav(view){ S.tdsView = view; render(); window.scrollTo(0, 0); }
function tdsGo(fy, q, form){
  S.tdsFy = fy; Smart.keep("tds", {fy, q: q || ""});
  if (q){ S.tdsQ = q; S.tdsForm = form || "26Q"; S.tdsView = "return"; S.tdsTab = ""; S.tdsOpen = ""; S.chOpen = ""; S.tdsFix = ""; }
  else { S.tdsView = "year"; S.tdsQ = ""; S.tdsPickForm = ""; }
  render(); window.scrollTo(0, 0);
}
// tds-layout (14-Oct-2026): a return opened on one of its tabs (the old TDS tabs' addresses lead here: Salary, TRACES files,
// Checks), with the To fix list or the salary part chosen (S.tdsFix, S.paySub)
function tdsGoTab(fy, q, form, tab, extra){
  S.tdsFy = fy; S.tdsQ = q; S.tdsForm = form || "26Q"; S.tdsPickForm = S.tdsForm; S.tdsView = "return"; S.tdsTab = tab || ""; S.tdsOpen = ""; S.chOpen = ""; S.tdsFix = "";
  Object.assign(S, extra || {}); render(); window.scrollTo(0, 0);
}
// the bar of year, quarter and form above the TDS pages (redesign of 09-Oct-2026): a quarter and a form chosen open that
// return; either left at "every" shows the year's grid of forms and quarters
function tdsPick(fy, q, form){
  const was = S.tdsView === "return" ? S.tdsQ + "|" + S.tdsForm : "";
  S.tdsFy = fy; S.tdsQ = q || ""; S.tdsPickForm = form || ""; S.tdsAutoFy = ""; Smart.keep("tds", {fy, q: q || ""});
  if (q && form){ S.tdsForm = form; S.tdsView = "return"; if (was !== q + "|" + form){ S.tdsTab = ""; S.tdsOpen = ""; S.chOpen = ""; S.tdsFix = ""; } }
  else S.tdsView = "year";
  render();
}
// the GST pages (redesign of 09-Oct-2026): the year's grid of returns and months, or one return and period with its tabs
// sub: the tab to open on (the year's red cell opens "fix", What to fix)
function gstOpen(ym, part, reg, sub){ if (reg) S.gstReg = reg; if (ym && ym !== S.gstYm){ S.gstYm = ym; Smart.keep("gst", {ym}); if (S.books) S.books.reco = null; }
  S.gstSeen = (S.gstReg || "") + "|" + (typeof GSTSet === "object" ? GSTSet.typeOf(S.gstYm || "", S.gstReg || "") : "monthly");
  S.gstPart = part; S.gstView = "return"; S.gstSub = sub || ""; render(); window.scrollTo(0, 0); }
function gstSubGo(sub){ S.gstSub = sub; render(); }
// the review table (app/src/screens/Review.jsx)
function revPick(id, on){ S.revSel = S.revSel || new Set(); if (on) S.revSel.add(id); else S.revSel.delete(id); render(); }
// only the rows the filters show (the column filters too), looked up in one Set
function revPickAll(on){ const sh = typeof listShownSet === "function" ? listShownSet("rev") : null; S.revSel = new Set(on ? revFiltered().filter(r => !sh || sh.has(r.e.id)).map(r => r.e.id) : []); render(); }
function revOpen(id){ S.selected = id; S.drawerOpen = true; render(); }
// one row of the review table: the table stays (smart moves 5: with Undo)
function revApproveOne(id){ const e = D().entries[id]; if (e){ approve(e, {hold: true}); refreshStats(S.coId); if (e.status !== "approved" && (e.uncertain || []).length) toast("This bill needs a look first: open it and check the fields in amber."); else if (e.status === "approved") toast("Approved.", {actions: [{label: "Undo", run: () => { if (e.status === "approved" && !e.exportedAt){ undoApproval(e); S.reviewTable = true; S.selected = null; render(); } }}]}); render(); } }
function revNature(id, v){ const e = D().entries[id]; if (e){ e.natureId = v; e.confirmType = false; Store.saveEntry(S.coId, e); render(); } }
function revTds(id, on){
  const e = D().entries[id]; if (!e) return;
  // one bill ticked below the limits: "Deduct anyway", recorded with who and why
  if (on && compute(e).tdsWould <= 0) return billDeductAnyway(e, true);
  if (!on && compute(e).anyway) return billDeductAnyway(e, false);
  revSet(e, on); render();
}
// the firm account in Settings (app/src/screens/Account.jsx): a person's password, two-step or switching on and off; a
// backup downloaded; a drop key switched off; the platform page's buttons (they read its boxes by id) and a firm's plan
// the firm account's admin service not yet updated (Phase 2 waits for the database): it does not know the new actions
function adminNotYet(e){ return /unknown action/i.test(String((e && e.message) || "")); }
function cloudForm(k, v){ S.cloudForm = Object.assign({}, S.cloudForm, {[k]: v}); if (k === "email") Cloud.setCfg({email: v.trim()}); }
function reactOwned(el){ return !!(el && el.closest && el.closest(".react-host") && !el.closest("[data-legacy]")); }
document.addEventListener("click", ev => {
  if (reactOwned(ev.target)) return;
  const t = ev.target.closest("button,[data-select],[data-open],#drop,#modal,#bankDrop,#salesDrop");
  if (!t) return;
  if (t.closest && t.closest("[data-colf]")){ const bt = t.closest("[data-colf]"), k = bt.dataset.colf, tb = bt.dataset.colt; S.colPop = S.colPop && S.colPop.k === k && S.colPop.t === tb ? null : {t: tb, k, justOpened: true}; render(); return; }
  if (t.closest && t.closest("[data-cpclose]")){ S.colPop = null; render(); return; }
  if (t.closest && t.closest("[data-cpapply]")){ colPopApply(false); return; }
  if (t.closest && t.closest("[data-cpclear]")){ colPopApply(true, S.colAuto); return; }
  if (t.dataset.cpquick){ const [a2, b2] = quickRange(t.dataset.cpquick), pop = document.getElementById("colpop"); if (pop){ pop.querySelector('[data-pf="from"]').value = a2; pop.querySelector('[data-pf="to"]').value = b2; } colPopApply(false, false); return; }   // a quick pick is a whole choice: close
  if (t.dataset.reread){ const e0 = D().entries[t.dataset.rid]; if (e0) rereadEntry(e0, t.dataset.reread === "free" ? null : t.dataset.reread); return; }
  if (S.view === "company" && (S.tab === "bank" || (S.tab === "export" && S.bank && S.bank.cid === S.coId)) && bankClick(t)) return;   // bank buttons also work on the Post step
  if (S.view === "company" && S.tab === "sales" && salesClick(t)) return;
  if (t.dataset.open){ openCompany(t.dataset.open); return; }
  if (t.dataset.tdstab){ tdsTabGo(t.dataset.tdstab); return; }
  if (t.dataset.tdsfclear){ tdsFilterClear(t.dataset.tdsfclear); return; }
  if (t.dataset.tdssort){ tdsSortBy(...t.dataset.tdssort.split("|")); return; }
  if (t.dataset.clearf){ clearFilter(t.dataset.clearf); return; }
  if (t.dataset.printid){ printTable(t.dataset.printid, t.dataset.printtitle); return; }
  if (t.dataset.nav){ navHome(t.dataset.nav); return; }
  if (t.dataset.step){ goStep(t.dataset.step); return; }
  if (t.dataset.tab){ goTab(t.dataset.tab); return; }
  if (t.dataset.filter){ S.filter = t.dataset.filter; S.selected = null; render(); return; }
  if (t.dataset.select){ S.selected = t.dataset.select; render(); if (window.innerWidth < 860){ const d = document.querySelector(".detail"); if (d) d.scrollIntoView({behavior:"smooth", block:"start"}); } return; }
  if (t.id === "drop"){ pickFiles("company"); return; }
  if (t.dataset.act) doAct(t.dataset.act, t); else S.arm = null;   // any other button disarms a pending delete
});
// the audit run of Run now / Recheck all (doAct "auditRun") and of a finding's Recheck (Audit, round 69): the books in
// FinCom's cloud first (review of 02-Oct-2026: the audit ran on whatever this browser held), then Audit.run for the period
async function auditRunFresh(from, to, how){
  if (typeof TCloud === "object" && TCloud.on()){ try { await TCloud.status(S.coId); if (TCloud.has(S.coId) && await TCloud.load() === "new") TCloud.rework(S.books); } catch (e){} }
  const run = Audit.run(from, to, how); saveBooks();
  return run;
}
/* ---------- the actions behind the buttons: doAct("name") from React, or a data-act button of an old screen ----------
   t is the button (only a few actions read more of it than its data-act); from React it may be left out */
function doAct(act, t){
  t = t || {dataset: {act}};
  const e = curEntry();
  if (act !== "delCo" && act !== "clearSent") S.arm = null;
  switch (act){
    case "switch": openSwitcher(); break;
    case "home": goHome(); break;
    case "swHome": S.homeTab = "clients"; goHome(); break;
    case "swAdd": S.homeTab = "clients"; S.addingCo = true; goHome(); break;
    case "addCo": S.view = "home"; S.homeTab = "clients"; S.addingCo = true; render(); { const n = document.getElementById("ncName"); if (n) n.focus(); } break;
    case "cancelCo": S.addingCo = false; render(); break;
    case "reread": if (e) rereadCarefully(e); break;
    case "confirmType": if (e){ e.confirmType = false; Store.saveEntry(S.coId, e); refreshStats(S.coId); toast("Payment type confirmed: " + ruleOf(e.natureId).label + ". It will be remembered for this supplier when you approve."); render(); } break;
    case "skipTds": if (e && e.status === "draft"){ e.tdsForce = false; e.tdsSkip = "pay"; Store.saveEntry(S.coId, e); refreshStats(S.coId); toast("TDS will not be booked on this bill. Choose the reason in the TDS decision section."); render(); } break;
    case "revTable": S.reviewTable = true; S.revSel = new Set(); render(); window.scrollTo(0, 0); break;
    case "revList": S.reviewTable = false; render(); break;
    case "revNone": S.revSel = new Set(); render(); break;
    case "revTdsOn": case "revTdsOff": {
      const want = act === "revTdsOn";
      draftRows().filter(r => S.revSel.has(r.e.id)).forEach(r => revSet(r.e, want));
      toast((want ? "TDS will be booked on " : "TDS will not be booked on ") + S.revSel.size + " bills.");
      render(); break;
    }
    case "revApprove": case "revApproveAll": {
      const rows = draftRows().filter(r => act === "revApprove" ? S.revSel.has(r.e.id) : (!(r.c.missing || []).length && !r.c.flags.some(f => f.lvl === "hi") && !r.e.confirmType));
      let ok = 0, held = 0, look = 0;
      const heldIds = [];
      // a bill with a field in amber waits for a person (approve's own bulk rule): said, with the rest held
      statsHeld(() => rows.forEach(r => { const c = compute(r.e), amber = (r.e.uncertain || []).length > 0; if (amber || (c.missing || []).length || notReadYet(r.e)){ held++; if (amber) look++; heldIds.push(r.e.id); return; } approve(r.e, {bulk: true}); ok++; }));
      S.revSel = new Set();
      // smart moves round 1 (8): "5 approved · Post 5 to Tally → · Show the 2 that need details" (buttons; nothing is posted by itself)
      const waiting = Object.values(D().entries).filter(x => x.status === "approved" && !x.exportedAt).length;
      toast(ok + " approved" + (held - look ? ", " + (held - look) + " still need details" : "") + (look ? ", " + look + (look === 1 ? " bill needs" : " bills need") + " a look first" : "") + ".", {actions: [
        ok && waiting ? {label: "Post " + waiting + " to Tally →", run: () => goStep("post", "bills")} : null,
        held ? {label: "Show the " + held + (held === 1 ? " that needs" : " that need") + " details", run: () => { S.reviewTable = true; S.revSel = new Set(heldIds); render();
          setTimeout(() => { const el = document.querySelector('#app input[type="checkbox"]:checked:not([aria-label="Select all shown"])'); if (el && el.scrollIntoView) el.scrollIntoView({block: "center", behavior: Smart.reduced() ? "auto" : "smooth"}); }, 60); }} : null]});
      refreshStats(S.coId); render(); break;
    }
    case "revCheckTally": reviewCheckTally(draftRows().filter(r => S.revSel.has(r.e.id))); break;
    case "revCheckTallyAll": reviewCheckTally(draftRows()); break;
    case "ytdFetch": {
      const e0 = curEntry(); if (!e0) break;
      const c0 = compute(e0), led = partyLedgerName(c0.party, e0);
      if (!led){ toast("Set the supplier's Tally ledger on this bill first."); break; }
      S.ytdBusy = e0.id; render();
      fetchPartyYtd(c0.party, fyOf(e0.x.invoiceDate), led).then(info => {
        S.ytdBusy = null;
        if (info) toast(money0(info.credited) + " credited to " + led + " in Tally this year (" + info.vouchers + " vouchers).");
        else toast("Could not read that ledger from Tally.");
        render();
      }, err => { S.ytdBusy = null; toast("Could not read from Tally: " + err.message); render(); });
      break;
    }
    case "bookTds": if (e && e.status === "draft"){ const c0 = compute(e); e.tdsSkip = null; if (c0.skip && c0.skip.from !== "bill") e.tdsForce = true; Store.saveEntry(S.coId, e); refreshStats(S.coId); render(); } break;
    case "rcmApply": if (e){ const sg = suggestRcm(e, CO()); const cat = sg ? sg.cat : "other"; e.rcm = {on:true, cat, rate:catRate(cat), inter:null}; Store.saveEntry(S.coId, e); render(); } break;
    case "rcmDismiss": if (e){ e.rcmDismissed = true; Store.saveEntry(S.coId, e); render(); } break;
    case "blockAccept": if (e){ const sg = suggestBlock(e, CO()); e.itcBlock = {on:true, cat: sg ? sg.cat : BLOCK_CATS[0].id}; Store.saveEntry(S.coId, e); render(); } break;
    case "blockReject": if (e){ e.itcBlock = {on:false, cat: (suggestBlock(e, CO()) || {}).cat}; e.blockDismissed = true; Store.saveEntry(S.coId, e); render(); } break;
    case "fieldsOk": if (e){ e.uncertain = []; Store.saveEntry(S.coId, e); refreshStats(S.coId); render(); } break;
    case "nextBill": { const next = Object.values(D().entries).filter(o => o.status === "draft" && (!e || o.id !== e.id)).sort(byDate)[0]; if (next){ S.filter = "draft"; S.selected = next.id; render(); window.scrollTo(0, 0); } break; }
    case "goExport": S.tab = "export"; render(); window.scrollTo(0, 0); break;
    case "runSelfTest": runSelfTest(); break;
    case "goSelfTest": closeSwitcher(true); S.view = "home"; S.homeTab = "rules"; render(); { const el = document.getElementById("selfTestPane"); if (el && el.scrollIntoView) el.scrollIntoView(); } break;
    case "copyDiag": {
      const box = document.getElementById("diagBox"); const txt = box ? box.value : diagnosticReport();
      const done = () => toast("Report copied. Paste it into the chat.");
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => { if (box){ box.focus(); box.select(); } toast("Select the report and copy it (Ctrl+C)."); });
      else { if (box){ box.focus(); box.select(); } toast("Select the report and copy it (Ctrl+C)."); }
      break;
    }
    case "cloudSignIn": {
      const em = document.querySelector('[data-cloud="email"]'), pw = document.querySelector('[data-cloud="password"]');
      const email = em ? em.value.trim() : "", pass = pw ? pw.value : "";
      if (!email || !pass){ toast("Enter your email and password."); break; }
      Cloud.st.busy = "Signing in\u2026"; Cloud.st.error = ""; render();
      // stability batch 1: until the firm's first sync after signing in, the page shows FinCom opening (Main.jsx, OpenLoader)
      // rather than an empty list filling in; at most 15 s
      Cloud.signIn(email, pass).then(() => { Cloud.st.busy = ""; S.cloudForm = null; S.signedOutWhy = ""; S.signInOpening = Date.now(); setTimeout(render, 15000); toast("Signed in as " + email + "."); setTimeout(() => { auditEvent("signin", navigator.userAgent.slice(0, 160)); setTimeout(loadLastSignIn, 1500); }, 3000); startCloudSync();
        // back where you left off (smart moves 7), once the firm's clients are known, if the page is still the one signed in on
        render(); const at = Smart.here();
        loadAccount(true).then(() => { render(); setTimeout(() => Smart.afterSignIn(at), 0); }); },
        err => { Cloud.st.busy = ""; Cloud.st.error = err.message; render(); });
      break;
    }
    // the coordinator's screenshot review (14-Oct-2026): no floating box; the sidebar's foot says it (Side.jsx FootLine)
    case "useOffline": Cloud.setCfg({gate: false}); render(); break;
    case "dropKeysList": Cloud.rpc("my_drop_keys").then(r => { S.dropKeys = [].concat(r || []); render(); }, e => toast(e.message)); break;
    case "dropKeyNew": {
      askConfirm({title: "Make a drop key", ok: "Make it", body: '<div class="bk-form one"><label><span>What is it for?</span><input type="text" id="dkLabel" value="Cowork agent"></label></div>',
        read: () => ({label: (document.getElementById("dkLabel") || {}).value || "Agent"})}).then(a => {
        if (!a) return;
        Cloud.rpc("create_drop_key", {p_label: a.data.label}).then(r => {
          if (!r || r.ok === false){ toast((r && r.reason) || "Could not make a key."); return; }
          S.newDropKey = r.key; return Cloud.rpc("my_drop_keys").then(k => { S.dropKeys = [].concat(k || []); render(); });
        }, e => toast(e.message));
      });
      break;
    }
    case "dropKeyHide": S.newDropKey = null; render(); break;
    case "drawerClose": S.drawerOpen = false; render(); break;
    case "setup": toggleSetup(); break;
    case "toBillsApproved": S.tab = "invoices"; S.filter = "approved"; S.selected = null; render(); break;
    case "uploadHere": {
      if (docType() === "bank"){
        if (S.tab !== "bank" || curStep() !== "review") goStep("review", "bank");
        setTimeout(() => { const el = document.getElementById("bankIn"); if (el){ S.advanceAfterBank = true; el.click(); } }, 60);
      } else { pickMode = "company"; document.getElementById("fileIn").click(); }   // Review opens at the end if this page is still open (afterBatch)
      break;
    }
    case "signOutNow": signOutAsk(); break;
    // the register page has its own address (#/register), the sign-in page #/signin (applyEntryHash)
    case "showSignUp": S.signUpOpen = true; S.signUpSent = false; Cloud.st.error = ""; if (location.hash !== "#/register") location.hash = "#/register"; render(); break;
    case "showSignIn": S.signUpOpen = false; S.signUpSent = false; Cloud.st.error = ""; if (/^#\/register$/i.test(location.hash)) location.hash = "#/signin"; render(); break;
    case "oauthGoogle": Cloud.oauth("google"); break;
    case "oauthAzure": Cloud.oauth("azure"); break;
    // signup v12: nothing is made until the email's link is clicked; the firm comes on the first sign-in (Cloud.whoAmI)
    case "cloudSignUp": {
      const f = S.cloudForm || {}, pw = String(f.password || "");
      if (!(f.name || "").trim() || !(f.firm || "").trim() || !(f.email || "").trim() || !pw){ toast("Fill in your name, the firm name, email and password."); break; }
      if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)){ Cloud.st.error = "Use a password of 10 characters or more, with letters and digits."; render(); break; }
      Cloud.st.busy = "Sending\u2026"; Cloud.st.error = ""; render();
      Cloud.signUp({name: f.name.trim(), firm: f.firm.trim(), email: f.email.trim(), password: pw})
        .then(() => { const cp = String(f.coupon || "").replace(/\s/g, "").toUpperCase().slice(0, 24); if (cp) lsSet("fincom:signup-coupon", cp); else lsDel("fincom:signup-coupon");
                      Cloud.st.busy = ""; S.cloudForm = null; S.signUpSent = true; S.signupCouponOpen = false; render(); },
              err => { Cloud.st.busy = ""; Cloud.st.error = err.message; render(); });
      break;
    }
    case "docIsBill": { const e0 = curEntry(); if (e0){ e0.docOverride = true; Store.saveEntry(S.coId, e0); toast("Taken as a tax invoice."); render(); } break; }
    case "roOk": { const e0 = curEntry(); if (e0){ e0.roOk = compute(e0).ro; Store.saveEntry(S.coId, e0); refreshStats(S.coId); render(); } break; }
    case "buyerOk": { const e0 = curEntry(); if (e0){ e0.buyerOverride = true; Store.saveEntry(S.coId, e0); toast("Kept under " + CO().name + "."); render(); } break; }
    case "cloudSync": cloudSync(true); break;
    case "logAll": S.logAll = !S.logAll; render(); break;
    case "logCsv": postLogCsv(); break;
    case "backupList": Cloud.rpc("my_backups").then(r => { S.backups = [].concat(r || []); render(); }, e => toast(e.message)); break;
    case "backupNow": {
      toast("Taking a backup\u2026");
      Cloud.rpc("take_backup", {p_firm: (S.account && S.account.firm) ? S.account.firm.id : null})
        .then(() => Cloud.rpc("my_backups")).then(r => { S.backups = [].concat(r || []); toast("Backup taken."); render(); }, e => toast(e.message));
      break;
    }
    case "acctRefresh": loadAccount(); break;
    case "acctHistory": {
      S.walletOpen = !S.walletOpen;
      if (S.walletOpen) Cloud.api("wallet_entries?select=at,kind,code,qty,amount,balance_after,note&order=at.desc&limit=50").then(r => { S.wallet = r || []; render(); }, e => toast(e.message));
      render(); break;
    }
    case "invitePerson": {
      // an email with a link to set their own password (review item 21)
      const g = id => (document.getElementById(id) || {}).value || "";
      const email = g("npEmail").trim();
      if (!email){ toast("An email address is needed."); break; }
      const who = {email, name: g("npName"), role: g("npRole")};
      Cloud.fn("admin", Object.assign({action: "invite_person", redirect: appUrl()}, who)).then(r => {
        S.newPerson = null; toast(r.note || ("Invited " + r.email + ".")); loadAccount();
      }, e => {
        if (!adminNotYet(e)){ toast(e.message); return; }
        // until the update is done: added as before, with a password made for them and shown once
        Cloud.fn("admin", Object.assign({action: "add_person"}, who)).then(r => {
          S.newPerson = r.password ? {email: r.email, password: r.password} : null;
          toast("Email invites start once the firm account\u2019s update is done, so a password was made instead." + (r.password ? "" : " " + (r.note || "")));
          render(); loadAccount();
        }, e2 => toast(e2.message));
      });
      break;
    }
    case "addPerson": {
      const g = id => (document.getElementById(id) || {}).value || "";
      const email = g("npEmail").trim();
      if (!email){ toast("An email address is needed."); break; }
      Cloud.fn("admin", {action: "add_person", email, name: g("npName"), role: g("npRole")}).then(r => {
        S.newPerson = r.password ? {email: r.email, password: r.password} : null;
        toast("Added " + r.email + "." + (r.password ? "" : " " + (r.note || "")));
        loadAccount();
      }, e => toast(e.message));
      break;
    }
    case "cloudPassword": {
      const a = document.querySelector('[data-cloud="newpw"]'), b2 = document.querySelector('[data-cloud="newpw2"]');
      const pw = a ? a.value : "", pw2 = b2 ? b2.value : "";
      if (pw.length < 8){ toast("Use at least 8 characters."); break; }
      if (pw !== pw2){ toast("The two passwords are not the same."); break; }
      Cloud.changePassword(pw).then(() => { if (a) a.value = ""; if (b2) b2.value = ""; toast("Password changed. Use it next time you sign in."); },
        err => toast(err.message));
      break;
    }
    case "cloudSignOut": {
      flushBillSaves();
      // no question first (spec K9, round 2): this computer keeps everything; signing in again undoes it
      signOutHere("Signed out. Changes made here now are shared when you sign in again.");
      break;
    }
    case "bridgeTest": { const k = document.querySelector('[data-bridge="key"]'), u = document.querySelector('[data-bridge="url"]');
      Bridge.setCfg({key: k ? k.value.trim() : Bridge.cfg().key, url: u ? u.value.trim() || "http://127.0.0.1:9100" : Bridge.cfg().url});
      Bridge.lastOpenKey = null; Bridge.refresh().then(() => { toast(Bridge.up() ? "Connected to FinCom Bridge." : Bridge.st.error); startBridgePolling(); render(); }); break; }
    case "bridgeSetupFile": saveBridgeSetup(); break;
    case "bridgeConnect": {
      askConfirm({title: "Connect to FinCom Bridge", ok: "Connect",
        body: '<p class="note">Type the 6-digit code FinCom Bridge shows on this computer: right-click the FinCom icon near the clock \u2192 \u201cConnect FinCom on this computer\u2026\u201d. The code works once, for 15 minutes.</p><input type="text" id="bridgeCode" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="6-digit code" style="width:160px;font-size:18px;letter-spacing:3px">',
        read: () => String((document.getElementById("bridgeCode") || {}).value || "").replace(/\D/g, ""),
        validate: v => /^\d{6}$/.test(v) ? "" : "Type the 6 digits FinCom Bridge shows."}).then(a => {
      if (!a) return;
      toast("Connecting to the bridge on this computer\u2026");
      Bridge.pair(a.data).then(j => {
        Bridge.lastOpenKey = null;
        return Bridge.refresh().then(() => { toast("Connected to the bridge on " + (j.computer || "this computer") + "."); startBridgePolling(); if (typeof TallySteady === "object") TallySteady.now();
          // came from the top bar's "Connect this computer": back to that page, where the sign is now green by itself
          if (S.tallyConnectBack && S.returnTo && Bridge.up()){ S.tallyConnectBack = false; Smart.goBack(); } render(); });
      }, err => { Bridge.st.error = err.message; toast(err.message); render(); });
      });
      break;
    }
    case "bridgeOff": Bridge.setCfg({key: ""}); lsDel(LocalOwner.P + "keptbridge"); clearInterval(bridgeTimer); Bridge.st = {state: "off", sessions: [], open: [], at: Date.now(), error: ""}; render(); break;
    case "billPost": postBillsToTally(); break;
    case "postAll": postAllToTally(); break;
    case "marketPick": { const i = document.getElementById("marketIn"); if (i){ i.value = ""; i.click(); } break; }
    case "tallyPick": { const i = document.getElementById("tallyIn"); if (i){ i.value = ""; i.click(); } break; }
    case "setupKeepOn": LK.keepOn(true).then(() => { (S.setupKeep || {})[S.coId] = null; render(); }); break;
    case "keepNow": {
      // 03-Oct-2026 (item 25): reading stopped from FinCom for this client's computer: nothing is asked, the toast says who and why
      const stopped = typeof tallyStopFor === "function" && tallyStopFor(S.coId);
      if (stopped){ toast("Reading is stopped by " + (stopped.who || "FinCom") + " (" + (stopped.reason || "no reason given") + "); resume it on the Tally page"); break; }
      if (Bridge.on() && (Bridge.up() || !TCloud.has(S.coId))) LK.keepSet({now: true, press: true}, "Updating from Tally now. The books here follow in a few minutes.");
      else TCloud.rpc("tally_want_update", {p_client: S.coId, press: true}).then(j => toast(j && j.ok ? "The Tally computer is asked to update; it starts within a minute, and the books here follow in a few minutes." : "No Tally computer is linked to this client yet."), e => toast("Could not ask the Tally computer: " + ((e && e.message) || e)));
      break; }
    case "setupModeBridge": case "setupModeFiles":
      Bridge.call("/keepmode" + (Bridge.pinQ() ? "?" + Bridge.pinQ().slice(1) : ""), {company: BridgeSeed.company(), mode: act === "setupModeBridge" ? "bridge" : "files"}, 20000)
        .then(j => { (S.setupKeep = S.setupKeep || {})[S.coId] = {at: Date.now(), st: j}; toast(act === "setupModeBridge" ? "The bridge will copy the year from Tally in the evening, or when nobody is at the computer." : "The bridge waits for the day book files."); render(); }, e => toast(Bridge.say(e, "The bridge could not do it: " + ((e && e.message) || e) + (/Unknown|No such/i.test(String(e && e.message)) ? " (it needs FinCom Bridge 2.1: install it from the Tally page)" : ""))));
      break;
    case "multiPick": { const i = document.getElementById("multiBooksIn"); if (i){ i.value = ""; i.click(); } break; }
    case "multiClose": S.multiUp = null; render(); break;
    case "filedPick": { const i = document.getElementById("filedIn"); if (i){ i.value = ""; i.click(); } break; }
    case "twoBPick": { const i = document.getElementById("twoBIn"); if (i){ i.value = ""; i.click(); } break; }
    case "tallyRead": {
      const b = S.books, t = Audit.today(), r = S.tallyRange || {from: Audit.iso(Audit.fyStart(t)), to: Audit.iso(t)};
      const from = Audit.ymd(r.from), to = Audit.ymd(r.to);
      if (!from || !to || from > to){ toast("Choose a period: from a date to a later one."); break; }
      if (!bridgeLive(CO())){ toast(Bridge.say(null, "Open this company in Tally with the bridge running.")); break; }
      LK.keepSet({now: true}, "Updating from Tally now. The books here follow in a few minutes.");
      break;
    }
    case "tallyCopyCheck": {
      const co = CO(); if (!bridgeLive(co)) break;
      const q = "?company=" + encodeURIComponent(Bridge.openFor(co).name) + Bridge.pinQ();
      Promise.all([Bridge.call("/synced" + q, null, 30000), Bridge.call("/schedule", null, 30000).catch(() => null)]).then(([c, sc]) => {
        S.tallyCopy = Object.assign({}, c, {schedule: sc, time: (S.tallyCopy || {}).time}); render();
      }, e => { S.tallyCopy = {error: /Unknown address/.test(String(e && e.message)) ? "This needs FinCom Bridge 2.1. Install FinCom Bridge from the Tally page." : String(e && e.message || e)}; render(); });
      break;
    }
    case "tallyCopyUse": {
      const cp = S.tallyCopy; if (!cp || !cp.from) break;
      TallyRead.read(cp.from, cp.to, "copy").then(n2 => { toast(n2 + " vouchers read from last night's copy."); render(); }, e => { S.books.busy = ""; toast("Could not read the copy: " + (e && e.message || e)); render(); });
      break;
    }
    case "misRun": {
      const b = S.books, rg = S.misRange || (x => ({from: Audit.iso(x.from), to: Audit.iso(x.to)}))(misRangeQuick("ytd", b));
      if (!rg.from || !rg.to || rg.from > rg.to){ toast("Choose a period: from a date to a later one."); break; }
      MIS.runSoon(b, {from: rg.from, to: rg.to, how: "run now"}); render(); break;
    }
    case "misBudFill": {
      const b = S.books, r = (b.mis || {}).last; if (!r) break;
      const fy = Audit.fyStart(r.to).slice(0, 4), k = 1 + num(S.misBudPct || 10) / 100, n2 = r.pl.months.length || 1;
      b.budget = b.budget || {}; const B = b.budget[fy] = {};
      MIS.HEADS.forEach(([h2]) => { const H = r.pl.heads[h2]; if (!H) return; const avg = r2(H.t / n2 * k); B[h2] = {}; GSTRev.fyMonths(fy + "04").forEach(mm => { B[h2][mm] = Math.round(avg); }); });
      saveBooks(); toast("Budget filled: this year's monthly average so far, plus " + (S.misBudPct || 10) + "%. Change any month."); render(); break;
    }
    case "misPack": { const r = (S.books.mis || {}).last; if (r) withPart("mis", "misPackHtml", () => printView(CO().name + " MIS " + r.from + "-" + r.to, "<style>@page{size:A4 portrait;margin:14mm}h2{font-size:15px;margin:14px 0 6px;border-bottom:1px solid #D7DEDA;padding-bottom:3px}</style>" + heldPrintHtml(S.coId) + misPackHtml(r))); break; }
    case "misExcel": { const r = (S.books.mis || {}).last; if (r) withPart("mis", "misExcel", () => misExcel(r).then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message)))); break; }
    case "relAddTyped": {
      const b = S.books, i = document.getElementById("relq"), v = i ? i.value.trim() : "";
      if (!v || !(Object.assign({}, b.ledInfo || {}, b.map || {})[v])){ toast("Choose a ledger from the list."); break; }
      if (!(b.auditRel || []).some(x => x.name === v)) b.auditRel = (b.auditRel || []).concat([{name: v, relation: ""}]);
      saveBooks(); render(); break;
    }
    case "audit3cdPdf": { const run = (S.books.audit || {}).last; if (run) printView(CO().name + " 3CD working " + run.from + "-" + run.to, "<style>@page{size:A4 portrait;margin:14mm}p{margin:0 0 6px}</style>" + Audit.form3cdHtml(Audit.form3cd(run))); break; }
    case "audit3cdExcel": { const run = (S.books.audit || {}).last; if (run) Audit.form3cdExcel(run).then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break; }
    case "auditReadLy": {
      const b = S.books, dr = Audit.defaultRange(b), r0 = S.auditRange || {from: Audit.iso(dr.from), to: Audit.iso(dr.to)};
      const f0 = Audit.ymd(r0.from), t0 = Audit.ymd(r0.to), lf = MIS.shift(f0, -1), lt = MIS.shift(t0, -1);
      const keepTb = b.tb;
      TallyRead.read(lf, lt, "live").then(() => { if (keepTb && keepTb.from === f0) b.tb = keepTb; const run = Audit.run(f0, t0, "run now, with last year read from Tally"); saveBooks(); toast("Last year read. " + run.findings.length + " findings."); render(); },
        e => { b.busy = ""; toast("Could not read last year: " + (e && e.message || e)); render(); });
      break;
    }
    case "auditRun": {
      const b = S.books, dr = Audit.defaultRange(b), r = S.auditRange || {from: Audit.iso(dr.from), to: Audit.iso(dr.to)};
      if (!r.from || !r.to || r.from > r.to){ toast("Choose a period: from a date to a later one."); break; }
      auditRunFresh(r.from, r.to, "run now").then(run => {
        toast(run.vouchers + " entries from " + fmtDate(Audit.iso(run.from)) + " to " + fmtDate(Audit.iso(run.to)) + ": " + run.findings.length + " findings, " + run.findings.filter(f => f.sev === "high").length + " serious."); render();
      });
      break;
    }
    case "auditReport": {
      const run = (S.books.audit || {}).last; if (!run) break;
      printView(CO().name + " audit " + run.from + "-" + run.to, "<style>@page{size:A4 portrait;margin:14mm}h2{font-size:15px;margin:16px 0 8px;border-bottom:1px solid #D7DEDA;padding-bottom:3px}p{margin:0 0 6px}</style>" + Audit.reportHtml(run));
      break;
    }
    case "auditExcel": { const run = (S.books.audit || {}).last; if (run) Audit.toExcel(run).then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break; }
    case "auditJe": {
      const run = (S.books.audit || {}).last; if (!run) break;
      const jes = Audit.jesToPass(run);
      if (!jes.length){ toast("Mark a finding \u201cEntry to pass\u201d first; its entries go into the file."); break; }
      const miss = Audit.missingLedgers(jes);
      saveFile(CO().name.replace(/[^A-Za-z0-9]+/g, "-") + "-audit-entries.xml", new Blob([Audit.jeXml(jes)], {type: "application/xml"}));
      toast(jes.length + " entries in the file. In Tally: Import \u2192 Transactions." + (miss.length ? " Create these ledgers first: " + miss.join(", ") + "." : ""));
      break;
    }
    case "auditFinal": { const fz = Audit.finalise(); if (fz){ saveBooks(); toast("Final report locked for this period (result code " + fz.run.code + ")."); render(); } break; }
    case "auditFinalPdf": {
      const run = (S.books.audit || {}).last, fz = run && Audit.finalFor(run.from, run.to); if (!fz) break;
      printView(CO().name + " audit final " + fz.run.from + "-" + fz.run.to, "<style>@page{size:A4 portrait;margin:14mm}h2{font-size:15px;margin:16px 0 8px;border-bottom:1px solid #D7DEDA;padding-bottom:3px}p{margin:0 0 6px}</style>" + '<p class="note">FINAL &middot; locked on ' + fmtDate(fz.at.slice(0, 10)) + "</p>" + Audit.reportHtml(fz.run, fz.st));
      break;
    }
    case "auditUnlock": { const run = (S.books.audit || {}).last; if (run && S.books.audit.final){ delete S.books.audit.final[run.from + "-" + run.to]; saveBooks(); toast("Unlocked."); render(); } break; }
    case "gst9Pdf": case "gst9cPdf": { const w = act === "gst9Pdf" ? "9" : "9C"; withPart("gst9", "gst9PackHtml", () => printView(CO().name + " GSTR-" + w, "<style>@page{size:A4 portrait;margin:12mm}</style>" + gst9PackHtml(w))); break; }
    case "inregExcel": inregExcel().then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break;
    case "gst9Excel": case "gst9cExcel": withPart("gst9", "gst9Excel", () => gst9Excel(act === "gst9Excel" ? "9" : "9C").then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message)))); break;
    // ledgers with entries but no master: the masters read again (through the bridge here, else the firm's Tally
    // computer is asked to update the cloud copy, masters included)
    case "tbMasters": {
      if (typeof bridgeLive === "function" && bridgeLive(CO())){ doAct("ledRead"); break; }
      if (typeof TCloud === "object" && TCloud.on()) TCloud.rpc("tally_want_update", {p_client: S.coId}).then(j => {
        toast(j && j.ok ? "The Tally computer will read the ledger masters with its next update (within a minute or two), then this is worked out again." : "No Tally computer is linked to this client yet: read the masters on the Tally computer (Tally ledgers → Read ledgers from Tally).");
        LK.cache = {}; }, e => toast("Could not ask the Tally computer: " + ((e && e.message) || e)));
      else toast("Read the ledger masters on the computer where Tally runs (Tally ledgers → Read ledgers from Tally).");
      break;
    }
    case "ledRead": {
      const co = CO(), b = S.books;
      if (!bridgeLive(co)){ toast(Bridge.leaveOff() ? Bridge.say() + " Or bring in the ledger masters XML under \u201cFrom Tally\u201d." : "Connect FinCom Bridge and open this company in Tally, or bring in the ledger masters XML under \u201cFrom Tally\u201d."); break; }
      b.busy = "Reading the ledgers from Tally\u2026"; render();
      Bridge.call("/ledgers?company=" + encodeURIComponent(Bridge.openFor(co).name) + Bridge.pinQ(), null, 180000).then(async j => {
        const info = {}, groups = {};
        [].concat(j.ledgers || []).forEach(l => { if (!l || !l.name) return;
          info[l.name] = {group: l.group || "", taxType: String(l.taxType || "").replace(/[^A-Za-z ]/g, "").trim(), dutyHead: l.dutyHead || "", tdsNature: l.tdsNature || "", rate: num(l.rate) || undefined, gstin: l.gstin || "", pan: l.pan || ""};
          // contact details, from bridge 1.12.9: for letters to the party
          if (l.email) info[l.name].email = String(l.email).trim(); if (l.phone) info[l.name].phone = String(l.phone).trim(); if (l.mobile) info[l.name].mobile = String(l.mobile).trim();
          if (l.address) info[l.name].addr = [].concat(l.address).filter(Boolean).join("\n");
          if (l.gstin) (b.gstins = b.gstins || {})[l.name] = String(l.gstin).toUpperCase();
          if (l.pan) (b.pans = b.pans || {})[l.name] = String(l.pan).toUpperCase();
          if (l.group) (b.under = b.under || {})[l.name] = l.group; });
        [].concat(j.groups || []).forEach(g => { if (g && g.name) groups[g.name] = g.parent || ""; });
        b.ledInfo = info; b.ledInfoAt = new Date().toISOString(); if (Object.keys(groups).length){ b.groups = groups; TallyRead.yearOpen(b); }
        LedMaster.refresh(b); b.busy = ""; b.reco = null; await saveBooks();
        toast(Object.keys(info).length + " ledgers read from Tally. " + LedMaster.pending(b).length + " GST or TDS ledgers to confirm."); render();
      }, e => { b.busy = ""; toast("Could not read Tally: " + (e && e.message || e)); render(); });
      break;
    }
    case "assetAdd": { const b = S.books; b.assets = (b.assets || []).concat([{id: uid("as"), name: "", date: "", igst: 0, cgst: 0, sgst: 0, cess: 0, use: "common", reg: S.gstReg || "", sold: ""}]); saveBooks(); render(); break; }
    case "booksClear": confirmTyped({title: "Remove the books read from Tally?", ok: "Remove", body: '<p class="note">Challans and what you corrected stay. Nothing in Tally or in FinCom\u2019s cloud copy is touched, and a copy is kept: <b>More \u2192 Restore</b> puts the books back.</p>'}).then(async ok => {
      if (!ok) return; const b = S.books, cid = S.coId;
      const kept = await Trash.put(cid, "books", "The books read from Tally (" + (b.vouchers || []).length + " entries)", {vouchers: b.vouchers, meta: b.meta, reco: b.reco}, ok.reason);
      b.trashLog = (b.trashLog || []).concat([{kind: "books", id: kept.id, server: kept.server, reason: ok.reason, at: new Date().toISOString(), by: whoAmI()}]);
      BookItems.allowMass = Object.assign({}, BookItems.allowMass, {[cid + "|vouchers"]: 1, [cid + "|meta"]: 1, [cid + "|reco"]: 1});
      b.vouchers = []; b.meta = null; b.reco = null; saveBooks(); toast("Removed. More \u2192 Restore puts them back."); render(); }); break;
    // the GST and TDS ledger check (src/js/57, request of 02-Oct-2026)
    case "lcRun": { const b = S.books; if (!b) break; const c = LedCheck.run(b); const high = c.names.filter(n => c.items[n].s.conf === "high").length; toast(c.names.length + " tax-like ledgers checked: " + high + " settled by Tally’s masters or the day book, " + (c.names.length - high) + " to look at."); saveBooks(); render(); break; }
    case "lcConfirm": { const b = S.books, c = b && b.ledCheck; if (!c) break;
      const names = (c.names || []).filter(n => !((b.map || {})[n] || {}).ok && LedCheck.ticked(c.items[n]));
      const n = Drafts.direct(() => { const k = LedCheck.confirm(b, names); saveBooks(); return k; }, {bypass: true}); GSTR._carry = null; GST2B._memo = null; toast(n + " ledger" + (n === 1 ? "" : "s") + " confirmed: each counts in the returns as the check reads it."); render(); break; }
    case "lcAi": { const b = S.books; if (!b || !b.ledCheck) break; b.busy = "Asking AI about the unclear ledgers…"; render();
      LedCheck.askAi(b).then(n => { b.busy = ""; if (n){ toast("AI answered for " + n + " ledger" + (n === 1 ? "" : "s") + ". Its answers are not ticked: check each."); saveBooks(); } render(); }, e => { b.busy = ""; toast("AI could not be asked: " + ((e && e.message) || e)); render(); }); break; }
    case "trashRestore": {
      // the newest removal of the books or of Tally data and GST work, or the one picked (data-i) in More; from the
      // server, so it can be put back on any computer
      const cid = S.coId, i = num(t && t.dataset && t.dataset.i);
      Trash.list(cid).then(async all => {
        const list = all.filter(x => x.kind === "books" || x.kind === "wipe"), x = list[i] || list[0];
        if (!x){ toast("Nothing removed here to restore."); return; }
        let data; try { data = await Trash.take(x); } catch (e){ toast("Could not restore it: " + ((e && e.message) || e)); return; }
        if (!data){ toast("Nothing kept to restore for that removal."); return; }
        Object.assign(S.books, data);
        S.books.trashLog = (S.books.trashLog || []).concat([{kind: "restore:" + x.kind, id: x.id, at: new Date().toISOString(), by: whoAmI()}]);
        GST2B._memo = null; GSTR._carry = null; await saveBooks(); toast("Restored: " + x.label + "."); render();
      }); break;
    }
    case "booksWipe": {
      const b = S.books; if (!b) break;
      confirmTyped({title: "Remove Tally data and all GST work?", ok: "Remove", wide: true,
        body: '<p class="note"><b>Removed for ' + esc(CO().name) + ":</b> the day book and ledger masters read from Tally, Tally\u2019s balances, the audit, MIS and trial balance worked from them; every 2B, filed GSTR-1 and GSTR-1A copy; GST settings and contacts; 3B and GSTR-9 figures typed; filing dates and portal figures; ITC follow-up and IMS decisions; advances, reversal and amendment choices; and the returns-filed PDFs.</p>" +
          '<p class="note"><b>Kept:</b> TDS challans, certificates and the salary sheet; bills, bank and sales; the client\u2019s own settings; the returns-filed PDF files themselves. A copy of what is removed is kept: <b>More \u2192 Restore</b> puts it back.</p>'}).then(async ok => {
        if (!ok) return;
        const co = CO(), snap = {};
        // a soft delete: everything removed is kept as it was (the PDFs stay where they are), and can be put back
        BOOKS_WIPE.forEach(k => { if (b[k] !== undefined) snap[k] = b[k]; });
        const kept = await Trash.put(co.id, "wipe", "Tally data and all GST work", snap, ok.reason);
        b.trashLog = (b.trashLog || []).concat([{kind: "wipe", id: kept.id, server: kept.server, reason: ok.reason, at: new Date().toISOString(), by: whoAmI()}]);
        BookItems.allowMass = Object.assign({}, BookItems.allowMass, Object.fromEntries(BOOKS_WIPE.map(k => [co.id + "|" + k, 1])));
        booksWipe(b); GST2B._memo = null; GSTR._carry = null; if (typeof GSTAPI === "object") GSTAPI.sess = {};
        await saveBooks(); toast("Tally data and all GST work removed for " + co.name + "."); render();
      }); break;
    }
    case "fvuClose": S.fvuResult = null; render(); break;
    case "yearExcel26": TDSYear.toExcel(S.tdsFy || "", "26Q").then(() => toast("Downloaded."), e => toast("Could not build it: " + (e && e.message))); break;
    case "yearExcel24": TDSYear.toExcel(S.tdsFy || "", "24Q").then(() => toast("Downloaded."), e => toast("Could not build it: " + (e && e.message))); break;
    case "yearExcelAll": TDSYear.toExcel(S.tdsFy || "", "").then(() => toast("Downloaded."), e => toast("Could not build it: " + (e && e.message))); break;
    case "salaryPick": { const i = document.getElementById("salaryIn"); if (i){ i.value = ""; i.click(); } break; }
    case "salaryClear": askConfirm({title: "Remove the salary sheet?", ok: "Remove", danger: true, body: '<p class="note">The salary sheet of ' + ((S.books && S.books.salary) || []).length + ' employee' + (((S.books && S.books.salary) || []).length === 1 ? "" : "s") + ' is removed; this cannot be undone (upload it again to bring it back). The challans and everything else stay.</p>'}).then(ok => {
      if (!ok) return; const was = S.books.salary; S.books.salary = []; BookSync.dropMonths(S.books, was); saveBooks(); toast("Removed."); render(); }); break;
    case "tdsTxt": { if (!ledgersReady("tds")) break; LedMaster.snap(S.books, (S.tdsForm || "26Q") + " " + (S.tdsQ || "") + " " + (S.tdsFy || "")); saveBooks();
      const q = S.tdsQ || "", fy = S.tdsFy || "";
      if (!q || !fy){ toast("Choose the year and the quarter first."); break; }
      const r = TDS26Q.build(fy, q, TDS26Q.firmDetails(), S.tdsForm);
      if (r.error){ toast(r.error); break; }
      saveFile(r.name, new Blob([r.text], {type: "text/plain"}));
      toast((r.draft ? "Form " + r.formNo + ", draft – not yet validated: " : "") + r.rows + (r.form === "27EQ" ? " collections" : " deductions") + " under " + r.challans + " challan" + (r.challans === 1 ? "" : "s") + (r.leftOut && r.leftOut.length ? " (" + r.leftOut.length + " left out: Validate & file lists them)" : "") + (r.remarks ? ", " + r.remarks + " with a remark (certificate or higher rate)" : "") +
        (r.missingCodes && r.missingCodes.length ? ". No payment code yet for " + r.missingCodes.join(", ") : "") +
        (r.firmMissing && r.firmMissing.length ? ". The deductor's details the FVU asks are missing: " + r.firmMissing.join(", ") : "") +
        (r.problems && r.problems.length ? ". " + r.problems.length + " thing" + (r.problems.length === 1 ? "" : "s") + " to fix first: " + r.problems.slice(0, 3).join(" ") + (r.problems.length > 3 ? " \u2026" : "") : "") +
        (r.draft ? ". Do not file it." : ". Check it with the FVU before filing."));
      break;
    }
    // tdsFvuDraft (next-fvu12): "Validate with FVU only" for a draft of a form not yet marked validated (TDS.validated):
    // the file stays a draft (_DRAFT, "do not file" in FinCom); the bridge's FVU 1.2 only checks it and says what it found
    case "tdsFvu": case "tdsFvuDraft": { if (!ledgersReady("tds")) break;
      const q = S.tdsQ || "", fy = S.tdsFy || "";
      if (!q || !fy){ toast("Choose the year and the quarter first."); break; }
      const r = TDS26Q.build(fy, q, TDS26Q.firmDetails(), S.tdsForm);
      if (r.error){ toast(r.error); break; }
      if (r.draft && act !== "tdsFvuDraft"){ toast("Form " + r.formNo + " is a draft: use Validate with FVU only."); break; }
      const co = CO();
      toast("Running the FVU on the Tally computer\u2026");
      Bridge.call("/fvu", {text: r.text, name: r.name, csi: (co.csiFile || "")}, 200000).then(res => {
        // a form of the Act of 2025 needs FVU 1.2, which FinCom Bridge 2.5.42 runs (an older bridge runs the older FVU)
        if (r.isNew && res.ok && !res.fvuVersion) res = {ok: false, errors: "Form " + r.formNo + " is checked by Protean's FVU 1.2, which needs FinCom Bridge 2.5.42 or later on the Tally computer. Update FinCom Bridge, then try again."};
        res = Object.assign({}, res, {ok: res.accepted != null ? !!res.accepted : !!res.ok, draft: !!r.draft, formNo: r.formNo, isNew: !!r.isNew}, r.draft ? {fvu: ""} : {});
        S.fvuResult = Object.assign({at: new Date().toISOString(), q, fy, form: r.form}, res);
        // a draft's run leaves no upload file (the bridge removes it: fvu12Unupload) and has its own words
        toast(res.ok ? (r.draft ? "No errors found \u2014 still a draft, do not upload" : "The FVU accepted it. The .fvu file is on the Tally computer.") : "The FVU found problems. They are listed below.");
        render();
      }, e => { const msg = (e && e.message) || "the bridge did not answer"; S.fvuResult = {at: new Date().toISOString(), ok: false, errors: /Unknown address/.test(msg) ? "This needs FinCom Bridge 2.1. Install FinCom Bridge from the Tally page and run it on the Tally computer." : msg}; toast("Could not run the FVU: " + msg); render(); });
      break;
    }
    case "tdsExcel": TDS.toExcel(S.tdsFy || "", S.tdsQ || "", S.tdsForm).then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break;
    case "gstJson": if (!ledgersReady("gst")) break;
      // a month already filed: its return is not made again from the books as they are now
      { const ym = S.gstYm || "", reg = S.gstReg || "", pr = reg && ym ? GSTAmend.proof(ym, reg) : null;
        if (pr){ askConfirm({title: "GSTR-1 for " + GSTR.label(ym) + " is already filed", ok: "Close", body: '<p class="note">It was filed' + (pr.arn ? " with ARN " + esc(pr.arn) : "") + (pr.on ? " on " + esc(fmtDate(pr.on)) : "") +
          ". A return made again from the books now would be wrong: the filed return stays as it is, and whatever was added, changed or deleted in Tally since goes as amendments in " + esc(GSTR.label(GSTAmend.nextOpen(ym, reg))) + "’s GSTR-1 (GST → Amendments).</p>"}); break; } }
      LedMaster.snap(S.books, "GSTR-1 " + GSTR.label(S.gstYm || "") + (S.gstReg ? " " + S.gstReg : "")); saveBooks(); GSTR.toJsonFile(S.gstYm || "", S.gstReg || "").then(j => toast("GSTR-1 JSON for " + j.fp + " downloaded. Check it on the portal's offline tool before filing."), e => toast("Could not build the file: " + (e && e.message))); break;
    case "gst3bJson": { if (!ledgersReady("gst")) break; LedMaster.snap(S.books, "GSTR-3B " + GSTR.label(S.gstYm || "") + (S.gstReg ? " " + S.gstReg : "")); saveBooks();
      const j = GSTR.threeBJson(S.gstYm || "", S.gstReg || "");
      saveFile("GSTR3B_" + (j.gstin || "") + "_" + j.ret_period + ".json", new Blob([JSON.stringify(j)], {type: "application/json"}));
      toast("GSTR-3B JSON for " + j.ret_period + " downloaded. Check it in the portal's offline tool before filing.");
      break;
    }
    case "gstExcel": GSTR.toExcel(S.gstYm || "", S.gstReg || "").then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break;
    case "twoBExcel": { const sc0 = r2Scope(); GST2B.toExcel(GST2B.scope(r2Reg(S.books), sc0.months), sc0.label).then(() => toast("Downloaded."), e => toast("Could not build the file: " + (e && e.message))); break; }
    case "txnCsv": txnCsv(); break;
    case "tallyPanel": S.tallyPanel = !S.tallyPanel; S.firmMenu = false; render(); break;
    case "tallyPanelClose": S.tallyPanel = false; render(); break;
    // the top bar's sign, not ready (the steady sign, 11-Oct-2026): the next step for its state. Connect this computer:
    // the Tally page's install and connect steps, back to this page once connected; Check again: ask now, answer at once
    // (15-Oct-2026: the one place to connect, the Tally page's Connect Tally guide, at its first step not done)
    case "tallyConnect": Smart.setReturn(); S.tallyConnectBack = !!S.returnTo; openConnectTally(0, ""); break;
    // a client's "Link to Tally" (Getting ready, the top bar's sign): the guide's step 4 with that client
    case "connectTally": Smart.setReturn(); openConnectTally(4, S.coId || ""); break;
    case "tallyCheck": tallyCheckNow(); break;
    case "tallyGuide": Smart.setReturn(); S.tallyPanel = false; S.view = "home"; S.homeTab = "tally"; render(); window.scrollTo(0, 0); break;
    case "firmMenu": S.firmMenu = !S.firmMenu; S.tallyPanel = false; render(); break;
    case "firmMenuClose": S.firmMenu = false; render(); break;
    case "docSendPending": if (S.coId) CloudDocs.sendPending(S.coId); break;
    case "docUsage": Cloud.rpc("doc_usage").then(u => { S.docUsage = u || null; render(); }, e => toast(e.message)); break;
    case "docTidy": {
      const years = num(S.firm.docYears || 3);
      CloudDocs.oldOnes(years).then(list => {
        if (!list.length){ toast("No documents are older than " + years + " year" + (years === 1 ? "" : "s") + " among the clients open on this computer."); return; }
        askConfirm({title: "Clear out " + list.length + " document" + (list.length === 1 ? "" : "s") + "?", ok: "Clear them out", danger: true,
          body: '<p class="note">Documents older than ' + years + " year" + (years === 1 ? "" : "s") + " are removed from the firm account. The bills themselves, and everything posted to Tally, stay. Download them first if you need to keep them.</p>" +
            '<p class="note">Oldest: ' + esc(fmtDate(list[0].when)) + " \u00b7 " + esc(list[0].what) + "</p>"}).then(async ok => {
          if (!ok) return;
          let n = 0;
          for (const it of list){
            await CloudDocs.remove(it.path);
            const e = (S.data[it.cid] || {entries: {}}).entries[it.id];
            if (e){ delete e.docPath; delete e.docSize; Store.saveEntry(it.cid, e); }
            n++;
          }
          S.docUsage = null; toast(n + " document" + (n === 1 ? "" : "s") + " cleared out."); render();
        });
      });
      break;
    }
    case "vchAuto": setAutoNumbering(); break;
    case "vchTallyDone": { const co = CO(); co.vchNumbering = "tally"; co.vchAutoAt = new Date().toISOString(); Store.saveCompany(co); toast("FinCom will leave voucher numbers to Tally."); render(); break; }
    case "vchUseBillNo": { const co = CO(); co.vchNumbering = ""; Store.saveCompany(co); toast("FinCom will send the supplier\u2019s bill number as the voucher number."); render(); break; }
    case "billBackAll": {
      const list = Object.values(D().entries).filter(e => e.status === "approved" && !billPostLive(e, S.coId));
      list.forEach(e => unapply(e, S.coId)); list.forEach(e => Store.saveEntry(S.coId, e));
      refreshStats(S.coId); toast(list.length + " bill" + (list.length === 1 ? "" : "s") + " back in To review."); render(); break;
    }
    case "revDelete": {
      const ids = Array.from(S.revSel || []).filter(id => D().entries[id] && !billPostLive(D().entries[id], S.coId));
      if (!ids.length) break;
      // removed for good (not to Deleted): asked first, naming the bills (spec K9)
      const names = ids.slice(0, 6).map(id => { const x = D().entries[id].x || {}; return esc((x.vendorName || D().entries[id].fileName || "") + (x.invoiceNo ? " \u00b7 " + x.invoiceNo : "")); });
      askConfirm({title: "Delete " + ids.length + " bill" + (ids.length === 1 ? "" : "s") + " for good?", ok: "Delete", danger: true, body: '<p class="note">' + names.join("<br>") + (ids.length > 6 ? "<br>and " + (ids.length - 6) + " more" : "") +
        '</p><p class="note">They and their documents are removed from FinCom; this cannot be undone. The files can be uploaded again.</p>'}).then(ok => {
        if (!ok) return;
        ids.forEach(id => { const e = D().entries[id]; if (!e || billPostLive(e, S.coId)) return; if (e.status === "approved") unapply(e, S.coId, {force: true}); removeEntry(e); });
        S.revSel = new Set(); S.drawerOpen = false; refreshStats(S.coId); toast(ids.length + " deleted."); render();
      });
      break;
    }
    case "billUnpost": {
      const list = Object.values(D().entries).filter(e => e.exportedAt && e.tally && e.tally.guid).sort(byDate);
      if (!list.length){ toast("Nothing here can be taken back automatically."); break; }
      askConfirm({title: "Take an entry back out of Tally", ok: "Choose this one", wide: true,
        body: '<p class="note">The voucher is deleted from Tally and the bill comes back here as waiting.</p><div class="bk-form one"><label><span>Entry</span><select id="unpostPick">' +
          list.map(e => '<option value="' + e.id + '">' + esc(e.x.invoiceNo || "(no number)") + " \u00b7 " + esc(e.x.vendorName || "") + " \u00b7 " + INR.format(num(e.x.total)) + " \u00b7 " + esc((e.tally || {}).vchType || "") + " " + esc(e.tallyVchNo || "") + "</option>").join("") + "</select></label></div>",
        read: () => ({id: (document.getElementById("unpostPick") || {}).value})}).then(a => {
        if (!a || !a.data.id) return;
        const e0 = D().entries[a.data.id];
        if (!e0) return;
        postClearReady().then(r => r && unpostFromTally("bill", e0, S.coId)).then(ok => {
          if (!ok) return;
          billClearPosting(e0);
          Store.saveEntry(S.coId, e0); refreshStats(S.coId); render();
        });
      });
      break;
    }
    case "billCheck": checkBillsInTally(); break;
    case "bridgeReadTest": {
      // round 19, guard (a): the trial tools are an owner's only (staff never see them)
      if (typeof postOwner === "function" && !postOwner()){ toast("Only an owner of the firm runs the reading test."); break; }
      // (review of round 0, H3: the browser not let in to 127.0.0.1 is said as such, before "Open a company")
      // (review of round 1, L3: not while the bridge answers: Bridge.leaveSay)
      if (Bridge.leaveSay()){ S.readTest = {error: Bridge.BLOCKED, blocked: true}; render(); break; }
      const co = CO(), o = co && Bridge.openFor(co);
      const name = o ? o.name : (Bridge.st.open[0] && Bridge.st.open[0].name);
      if (!name){ toast("Open a company in Tally first."); break; }
      S.readTest = {busy: true}; render();
      Bridge.call("/readtest?company=" + encodeURIComponent(name) + Bridge.pinQ(), null, 180000).then(j => { S.readTest = Object.assign({at: Date.now()}, j, {tests: [].concat(j.tests || [])}); render(); }, err => { S.readTest = {error: err.message, blocked: err.code === "bridge_blocked"}; render(); });
      break;
    }
    case "bridgeDiag": Bridge.diagnose().then(() => Bridge.refresh()).then(() => render()); break;
    // round 39: the open client's Link to Tally card (Client setup → Tally)
    case "goTcloud": Smart.setReturn(); S.settingsTab = "tcloud"; S.firmMenu = false; S.tallyPanel = false; closeSwitcher(true); S.view = "home"; S.homeTab = "rules"; S.arm = null; render(); window.scrollTo(0, 0); break;
    case "openSettings": S.settingsTab = S.settingsTab || null; S.firmMenu = false; S.tallyPanel = false; closeSwitcher(true); S.view = "home"; S.homeTab = "rules"; S.arm = null; render(); window.scrollTo(0, 0); break;
    case "dlStandalone": downloadStandalone(); break;
    case "goReading": closeSwitcher(true); S.view = "home"; S.homeTab = "rules"; S.settingsTab = "reading"; render(); { const r = document.getElementById("readingPane"); if (r && r.scrollIntoView) r.scrollIntoView(); } break;
    case "testReader": testReader(); break;
    case "testOcr": testFreeOcr(); break;
    case "testGoogle": testGoogle(); break;
    case "askPerm": askPermission(); break;
    case "pasteOpen": S.pasteOpen = true; render(); break;
    case "pasteClose": S.pasteOpen = false; render(); break;
    case "notDup": if (e){ const was = e.status; e.notDuplicate = true; if (e.status === "duplicate") e.status = "draft"; delete e.dupOf; Store.saveEntry(S.coId, e); S.filter = "draft"; refreshStats(S.coId);
      // the next duplicate held, if any (smart moves 5); else this bill, now in To review
      if (was === "duplicate") billMoveOn(e, "Kept as a separate bill.", "duplicate"); else { toast("Kept as a separate bill."); render(); } } break;
    case "openOriginal": if (e && e.dupOf && D().entries[e.dupOf.entryId]){ const o = D().entries[e.dupOf.entryId]; S.filter = o.status; S.selected = o.id; render(); } break;
    case "clearJobs": { const keep = S.view === "company" ? (j => !(j.target === S.coId || j.cid === S.coId)) : (j => j.target !== "auto"); S.jobs = S.jobs.filter(j => keep(j) || ["waiting","checking","reading"].includes(j.status)); render(); } break;
    case "camera": pickMode = "company"; document.getElementById("camIn").click(); break;
    case "manual": { const n = newEntry("Manual entry"); D().entries[n.id] = n; S.selected = n.id; S.filter = "draft"; Store.saveEntry(S.coId, n); refreshStats(S.coId); render(); break; }
    case "approve": if (e) approve(e); break;
    case "reject": if (e){ if (billPostLive(e, S.coId)){ toast("Posted to Tally. Delete it in Tally first, then press \u201cDeleted in Tally\u201d under this bill."); break; }
      const was = e.status, cid = S.coId, id = e.id, path = e.docPath;
      billMemForget(e, cid); if (e.read) delete e.read.t;   // what its approval taught is taken back; its text is not kept
      setStatus(e, "rejected");
      // its cloud document goes once the message with Undo has gone unused (the bill read again then)
      const gone = () => { const x = (D(cid) || {}).entries && D(cid).entries[id]; if (x && x.status === "rejected" && path && x.docPath === path){ CloudDocs.remove(path); delete x.docPath; Store.saveEntry(cid, x); } };
      billMoveOn(e, "Marked as no entry needed.", was === "draft" ? "draft" : was, {label: "Undo", gone: e.status === "rejected" ? gone : null, run: () => { if (e.status === "rejected"){ setStatus(e, "draft"); S.selected = e.id; render(); } }}); } break;
    case "restore": if (e){ if (billPostLive(e, S.coId)){ toast("This bill is posted to Tally, so it stays as it is."); break; } const was = e.status; setStatus(e, "draft");
      // the next bill set aside, if any (smart moves 5); this one waits in To review
      if (was === "rejected") billMoveOn(e, "Moved back to review.", "rejected"); } break;
    case "undo": if (e) undoApproval(e); break;
    case "billDeletedInTally": if (e) postPart(P => P.deletedInTally(e)); break;
    case "delete": if (e) billDelete(e.id); break;
    case "addParty": { const id = "p-new-" + Date.now().toString(36); D().parties[id] = {id, name:"New supplier", pan:"", gstin:"", ledgerName:"", natureDefault:"", expenseLedger:"", ldcRate:"", ldcValidTo:"", ytd:{}}; S.partySel = id; Store.saveParty(S.coId, D().parties[id]); render(); break; }
    case "closeParty": S.partySel = null; render(); break;
    case "resetRules": S.firm.rules = {}; Store.saveFirm(); toast("Default rates and limits restored."); render(); break;
    case "delCo": {
      closeMenus && closeMenus();
      const name = CO().name, cid = S.coId;
      confirmTyped({title: "Remove " + name + "?", ok: "Remove client", body: '<p class="note">It leaves the client list on every computer of the firm. The firm account keeps its details, bills, bank and books, marked removed, and they can be brought back. Nothing in Tally is touched.</p>'}).then(ok => {
        if (!ok) return;
        S.coId = null; S.view = "home";
        // next-fix-clientremove: its Tally companies are released (the cloud does it too on the removal, migration 128,
        // with who / when / why); this browser shows them free at once
        if (typeof tallyReleaseClient === "function") tallyReleaseClient(cid).catch(() => {});
        Store.deleteCompany(cid, ok.reason).then(() => { toast(name + " removed. The firm account keeps its data."); render(); }); render();
      });
      break;
    }
    case "clearSent":
      confirmTyped({title: "Clear sent invoices older than 90 days?", ok: "Clear them", body: '<p class="note">Invoices sent to Tally more than 90 days ago move to \u201cDeleted\u201d, where each can be restored. Nothing in Tally changes, and deductee year totals are kept. Download the register first if you need it.</p>'})
        .then(ok => { if (ok) clearSent(ok.reason); }); break;
    case "xml": { const m = document.getElementById("markSent"); exportXml(m ? m.checked : true); break; }
    case "csv": exportCsv(); break;
  }
}
// v: {name, gstin, copyFrom, turnover10cr, tallyCompany, postOnly, dupOk} from the add-client form; false when something is
// missing. 23-Oct-2026 (next-fix-tally-link): the client's Tally name is the Tally company chosen, else its own name (the
// form's free "Company name in Tally" box is gone: a company picked and then cleared stayed in it, and tally-ingest linked
// that company to the new client by itself); a client of the same name is not added again unless the person said so (dupOk)
function saveNewCompany(v){
  const name = String(v.name || "").trim(), gstin = String(v.gstin || "").trim().toUpperCase();
  if (!name){ toast("Enter the client name."); return false; }
  if (gstin && !gstinValid(gstin)){ toast("That GSTIN fails its check digit. Check each character or leave it blank."); return false; }
  if (gstin && Object.values(S.companies).some(c => !c.deleted && c.gstin === gstin)){ toast("A client with this GSTIN already exists."); return false; }
  const twin = similarClients(name, "", Object.values(S.companies)).find(x => x.why === "same");
  if (twin && !v.dupOk){ toast(twin.client.name + " already exists. Open it from Clients, or add again to keep both."); return false; }
  const src = v.copyFrom ? S.companies[v.copyFrom] : null;
  const co = newCompany(Object.assign(src ? {voucherType:src.voucherType, billwise:src.billwise, gst:src.gst, roundOff:src.roundOff, tdsLedgers:src.tdsLedgers, expenseLedgers:src.expenseLedgers} : {},
    {name, gstin, tallyName:String(v.tallyCompany || "").trim() || name, turnover10cr:!!v.turnover10cr}));
  S.companies[co.id] = co; S.data[co.id] = {parties:{}, entries:{}, loaded:true};
  co.stats = {drafts:0, check:0, waiting:0, tdsFy:0, invoicesFy:0, records:1, fy:fyOf(null)};
  // 02-Oct-2026: the Tally company chosen here, and (ticked) the one company its entries may be posted to
  const tco = String(v.tallyCompany || "").trim();
  // chosen by the person adding the client: confirmed (src/js/60)
  if (tco && v.postOnly){ co.choices = Object.assign({}, co.choices, {postTo: {value: tco, state: "confirmed", by: whoAmI(), at: new Date().toISOString()}}); co.postTo = tco; co.postToAt = co.choices.postTo.at; co.postToBy = (Cloud.st && Cloud.st.email) || ""; }
  Store.saveCompany(co);
  S.addingCo = false;
  toast(name + " added." + (co.postTo ? " Entries go only into " + co.postTo + "." : ""));
  // ux wave 1 (first-time audit): the new client opens on its Home, where its getting-ready checklist says what is next
  // (it opened on Client settings › Tally). 23-Oct-2026: a Tally company the person picked here (Pick from Tally) is
  // linked at once: it is the person's own choice (tally_company_link, linked_by them). One drawing (tests/run_hang_add_client.py)
  openCompany(co.id, "dash");
  if (tco && typeof tallyLinkClient === "function") tallyLinkClient(tco, co.id).then(ok => { if (!ok) toast(name + " was added; link it to " + tco + " on its Tally card."); });
  return true;
}
let pickMode = "company";
function pickFiles(mode){ pickMode = mode; document.getElementById("fileIn").click(); }
async function handleFiles(files, mode){
  if (!files.length) return;
  { const why = FirmGate.why(mode === "company" ? undefined : ""); if (why){ toast(why); return; } }   // paused, or the client switched off
  if (mode === "company" && S.view === "company" && S.coId){
    // a register (a sheet or JSON: GSTR-2B, a portal's or an ERP's) on Purchase: the sheet panel (app/src/lib/registers.js); bills as before
    const sheets = files.filter(f => isSheetFile(f));
    if (sheets.length) sheetStart(sheets, "purchase");
    const bills = files.filter(f => !sheets.includes(f));
    if (bills.length) enqueueFiles(bills, S.coId);
  } else {
    if (!Object.keys(S.companies).length){ toast("Add a client first, so uploads have somewhere to go."); S.addingCo = true; render(); return; }
    enqueueFiles(files, "auto");
  }
}

document.addEventListener("keydown", ev => {
  const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
  if (S.switcher) return;   // the switcher (React) has the keys while it is open
  if (k === "F3" || (ctrl && k.toLowerCase() === "k")){ ev.preventDefault(); openSwitcher(); return; }
  const tag = (document.activeElement && document.activeElement.tagName) || "";
  const inField = /INPUT|SELECT|TEXTAREA/.test(tag);
  // Ctrl+Enter approves the bill on screen (review item 33: Ctrl+A is the browser's Select All, left alone now);
  // from inside a box too: the box is left first, so what was typed counts
  if (ctrl && k === "Enter" && S.view === "company" && S.tab === "invoices"){
    const e = curEntry();
    if (e && e.status === "draft" && !S.reading[e.id]){
      ev.preventDefault();
      if (inField && document.activeElement.blur) document.activeElement.blur();
      setTimeout(() => { const e2 = curEntry(); if (e2 && e2.status === "draft") { approve(e2); render(); } }, 60);
    }
    return;
  }
  // J / K: the next or previous bill in the list shown
  if (!ctrl && !ev.altKey && !inField && (k === "j" || k === "k") && S.view === "company" && S.tab === "invoices" && !S.reviewTable){
    ev.preventDefault(); billStep(k === "j" ? 1 : -1); return;
  }
  // Esc closes the Tally panel or the firm's menu first (they are small windows); only then it leaves the client
  if (k === "Escape" && (S.tallyPanel || S.firmMenu)){ S.tallyPanel = false; S.firmMenu = false; render(); return; }
  if (k === "Escape" && !inField && S.view === "company"){ goHome(); return; }
  if ((k === "Enter" || k === " ") && ev.target.id === "drop"){ ev.preventDefault(); pickFiles("company"); }
});

document.addEventListener("input", ev => {
  if (reactOwned(ev.target)) return;
  const t = ev.target;
  if (t && t.id && /^(q24F|r1F|b2F)q$/.test(t.id)){ const k = t.id.slice(0, -1); S[k] = Object.assign({}, S[k], {q: t.value}); later(t.id, render, 250); return; }
  if (t && t.dataset){
    // the browser lowercases attribute names, so match without case
    const key = Object.keys(t.dataset).find(k => /^(q24f|r1f|b2f)./i.test(k));
    if (key){
      const which = key.toLowerCase().startsWith("q24f") ? ["q24F", 4] : key.toLowerCase().startsWith("r1f") ? ["r1F", 3] : ["b2F", 3];
      const field = key.slice(which[1]);
      S[which[0]] = Object.assign({}, S[which[0]], {[field]: t.value});
      render(); return;
    }
  }
  if (t && t.id === "tdsq"){ S.tdsF = Object.assign({}, S.tdsF, {q: t.value}); later("tdsq", render, 250); return; }
  if (t && t.dataset && ["email", "password", "firm", "name"].includes(t.dataset.cloud)){ S.cloudForm = Object.assign({}, S.cloudForm, {[t.dataset.cloud]: t.value}); }
  if (S.view === "company" && S.tab === "bank" && bankInput(t)) return;
  if (S.view === "company" && S.tab === "sales" && salesInput(t)) return;
    const e = curEntry(), cid = S.coId;
  if (t.dataset.x && e && e.status === "draft" && t.type !== "date"){ billSetX(e, t.dataset.x, t.value); return; }
  if (t.dataset.e && e && e.status === "draft" && t.type === "text"){ billSetText(e, t.dataset.e, t.value); return; }
  const co = CO();
  if (t.dataset.c && co && t.type === "text"){ coSetText(t.dataset.c, t.value); return; }
});
// a client's setting typed (saved a moment later); path is "name", "gst.cgst", ...
// a GST or TDS ledger in Client setup, as it was before typing began: put back when what was typed is refused
const SETUP_PREV = {};
function coSetText(path, v){
  const co = CO(); if (!co) return;
  if (/^gst\./.test(path) && !((co.id + path) in SETUP_PREV)) SETUP_PREV[co.id + path] = (co.gst || {})[path.slice(4)] || "";
  setPath(co, path, /^(gstin|pan|tan|tds26q\.(personPan|gstin))$/.test(path) ? String(v).toUpperCase().trim() : v);
  later("c" + co.id, () => Store.saveCompany(co), 600);
  if (path === "name") later("top", renderTop, 200);
}
// a client's setting chosen or finished (ticked, picked, or a box left): checked, saved, and the page drawn again
function coCommit(path, v){
  const co = CO(); if (!co) return;
  // the voucher type chosen in Client setup is the client's: a "Post as" chosen on a purchase sheet over the old one goes
  if (path === "voucherType") delete co.postAs;
  // Optional vouchers ticked or unticked on purpose: when, so an old copy still on is told apart (clientOptKeep)
  if (path === "createOptional") co.createOptionalAt = optStamp(co.createOptionalAt);
  if (v !== undefined) setPath(co, path, /^(gstin|pan|tan|tds26q\.(personPan|gstin))$/.test(path) ? String(v).toUpperCase().trim() : v);
  if (path === "gstin"){
    const g = String(co.gstin || "").toUpperCase().trim();
    if (g && !gstinValid(g)) toast("That GSTIN fails its check digit. Check each character.");
    else if (g && Object.values(S.companies).some(c => c.id !== co.id && c.gstin === g)) toast("Another client already has this GSTIN.");
    if (GSTIN_RE.test(g) && !co.pan) co.pan = g.slice(2, 12);
    else if (GSTIN_RE.test(g) && co.pan && String(co.pan).toUpperCase() !== g.slice(2, 12)) toast("This GSTIN’s PAN is " + g.slice(2, 12) + ", but the client’s PAN is " + co.pan + ". Correct one of them.");
  } else if (path === "otherGstins"){
    // the client's registrations in other states (Sales picks its output GST ledgers by them, src/js/25-sales.js): only
    // real GSTINs (the check digit) of the client's own PAN are kept; the rest are dropped, and said
    const t = String(co.otherGstins || "").toUpperCase(), gs = Array.from(new Set(t.match(/\b\d{2}[A-Z0-9]{13}\b/g) || [])), pan = String(co.pan || String(co.gstin || "").slice(2, 12)).toUpperCase();
    const keep = gs.filter(g => gstinValid(g) && pan.length === 10 && g.slice(2, 12) === pan), bad = gs.filter(g => !keep.includes(g));
    co.otherGstins = keep.join(", ");
    if (bad.length) toast("Not kept: " + bad.join(", ") + (pan.length === 10 ? " (a GSTIN here must pass its check digit and be of the client\u2019s PAN " + pan + ")" : " (give the client\u2019s GSTIN or PAN first)") + ".");
    else if (t.replace(/[^A-Z0-9]/g, "").length > gs.join("").length) toast("Only full 15-character GSTINs are kept here.");
  } else if (path === "pan"){
    const p0 = String(co.pan || "").toUpperCase().trim(), g0 = String(co.gstin || "").toUpperCase();
    if (p0 && GSTIN_RE.test(g0) && g0.slice(2, 12) !== p0) toast("The client’s GSTIN " + g0 + " carries PAN " + g0.slice(2, 12) + ", not " + p0 + ". Correct one of them.");
  } else if (/^gstByReg\.\d\d\.(cgst|sgst|igst|cess)$/.test(path)){
    // (review of ad4be74c3) another GSTIN's input ledger (more than one GSTIN): checked against the ledger list as above
    const k = path.split(".")[2], o = ((co.gstByReg = co.gstByReg || {})[path.split(".")[1]] = co.gstByReg[path.split(".")[1]] || {}), val = String(o[k] || "").trim(), c = val && Ledgers.cid() === co.id && hasLedgerList() ? gstLedgerCheck(co.id, val, k.toUpperCase(), "gst") : {ok: true, name: val};
    if (!c.ok){ o[k] = ""; toast(c.msg + ". Not taken."); } else o[k] = c.name;
  } else if (/^gst\.(cgst|sgst|igst|rcm(Cgst|Sgst|Igst)(In|Out))$/.test(path)){
    // review of 02-Oct-2026: an optional override, checked against the ledger list: a ledger of another tax head, or
    // one Tally does not have, is refused (and what was there before is put back)
    const k = path.slice(4), val = String((co.gst || {})[k] || "").trim(), prev = (co.id + path) in SETUP_PREV ? SETUP_PREV[co.id + path] : val;
    delete SETUP_PREV[co.id + path];
    const head = /cgst/i.test(k) ? "CGST" : /sgst/i.test(k) ? "SGST" : "IGST", kind = /In$/.test(k) ? "rcm-in" : /Out$/.test(k) ? "rcm-out" : "gst";
    co.gstPin = co.gstPin || {};
    if (!val){ delete co.gstPin[k]; co.gst[k] = ""; }
    else {
      const listed = Ledgers.cid() === co.id && hasLedgerList();
      const c = listed || (S.books && S.books.cid === co.id) ? gstLedgerCheck(co.id, val, head, kind) : (() => { const nh = Ledgers.headOfName(val); return nh && nh !== head && kind !== "rcm-out" ? {ok: false, msg: "\u201c" + val + "\u201d is a" + (/^I/.test(nh) ? "n " : " ") + nh + " ledger, not " + head} : {ok: true, name: val}; })();
      if (!c.ok){ co.gst[k] = prev; toast(c.msg + ". Not taken: " + (prev ? "\u201c" + prev + "\u201d kept." : "left empty.")); }
      else { if (c.name !== prev) co.gstPin[k] = true; co.gst[k] = c.name; }
    }
  }
  Store.saveCompany(co); refreshStats(co.id); render();
}
// the firm's own name, shown in the top bar and on reports
// First sign-in of an owner with no firm name yet (review item 32): the name (from sign-up where given), address and
// logo are asked for once; "Later" puts it off until the next sign-in
// a firm record from elsewhere never empties a field filled here (name, address, logo, rules): the filled one is kept
// (review of 02-Oct-2026: a sync replaced the firm's name, address and logo with an empty copy)
function firmMerge(mine, theirs){
  const out = Object.assign(clone(DEFAULT_FIRM), mine || {}), filled = v => v != null && v !== "" && !(typeof v === "object" && !Object.keys(v).length);
  Object.entries(theirs || {}).forEach(([k, v]) => { if (k === "bankLayouts" && merge3.is(k, out[k], v)) out[k] = merge3.list(out[k], v); else if (filled(v) || !filled(out[k])) out[k] = v; });
  const fn = String((((S.account || {}).firm) || {}).name || "").trim(); if (fn) out.firmName = fn;
  return out;
}
function firmSetupDue(){
  // "Later" holds for the rest of the day on this computer (review recheck: it came back on every refresh)
  const later = S.firmSetupLater || lsGet("tdsdesk:firmSetupLater") === fmtDate(new Date());
  const fn = String((((S.account || {}).firm) || {}).name || "").trim();
  return !!(S.firm && !S.firm.firmName && !fn && !later && typeof Cloud === "object" && Cloud.on() && S.account && ((S.account.me || {}).role === "owner"));
}
function firmSetupLater(){ S.firmSetupLater = true; lsSet("tdsdesk:firmSetupLater", fmtDate(new Date())); render(); }
// the firm's name goes to the firm account (firms.name, owners only: migration-21) as well as the firm record
function firmNameToAccount(v){
  const n = String(v || "").trim(); if (!n || typeof Cloud !== "object" || !Cloud.on() || !S.account || ((S.account.me || {}).role !== "owner")) return;
  Cloud.rpc("firm_name_set", {p_name: n}).then(() => { if (S.account.firm) S.account.firm.name = n; }, e => { if (!/firm_name_set|PGRST202|schema cache/i.test(String(e && e.message || e))) toast("The firm's name could not be saved to the firm account: " + ((e && e.message) || e)); });
}
function setPath(o, path, v){ const k = path.split("."), last = k.pop(); k.forEach(p => { if (!o[p] || typeof o[p] !== "object") o[p] = {}; o = o[p]; }); o[last] = v; }

document.addEventListener("change", ev => {
  if (reactOwned(ev.target)) return;
  if (ev.target && ev.target.id && ["tallyIn", "booksIn", "mastersIn", "tbIn", "tbCheckIn", "twoBIn", "filedIn"].includes(ev.target.id)){ booksChange(ev.target); return; }
  if (ev.target && ev.target.id === "multiBooksIn"){ MultiUp.pick(ev.target); return; }
  if (ev.target && ev.target.dataset && S.books && gstFixChange(ev.target)) return;
  if (ev.target && ev.target.id === "marketIn"){ const f = (ev.target.files || [])[0]; ev.target.value = ""; if (f) sheetStart([f], "sales"); return; }
  if (ev.target && ev.target.id === "salaryIn"){
    const f = (ev.target.files || [])[0]; ev.target.value = "";
    if (!f) return;
    const b = S.books; b.busy = "Reading " + f.name + "\u2026"; render();
    TDS24Q.fromFile(f).then(async r => {
      b.busy = "";
      if (r.error){ toast(r.error); render(); return; }
      // (cols: the columns FinCom's AI read for this layout, said and changed on the 24Q page: screens/tds/SalaryCols.jsx)
      const was = b.salary; b.salary = r.rows; b.salaryCols = r.cols || null; S.files["salary:" + b.cid] = f; BookSync.dropMonths(b, was); await saveBooks();
      const noPan = r.rows.filter(x => !/^[A-Z]{5}\d{4}[A-Z]$/.test(x.pan)).length;
      toast(r.rows.length + " salary rows read" + (noPan ? ", " + noPan + " without a valid PAN" : "") + (r.undated ? ", " + r.undated + " without a date (in no quarter): give a Month or Date column" : "") + ".");
      render();
    }, e => { b.busy = ""; toast("Could not read that sheet: " + ((e && e.message) || e)); render(); });
    return;
  }
  const t = ev.target, e = curEntry(), cid = S.coId;
  if (t.dataset && t.dataset.cloud){
    const k = t.dataset.cloud;
    if (["email", "password", "firm", "name"].includes(k)){ S.cloudForm = Object.assign({}, S.cloudForm, {[k]: t.value}); } if (k === "auto"){ Cloud.setCfg({auto: t.checked}); startCloudSync(); } else if (k === "email") Cloud.setCfg({email: t.value.trim()}); return; }
  if (S.view === "company" && S.tab === "bank" && bankChange(t)) return;
  if (S.view === "company" && S.tab === "sales" && salesChange(t)) return;
  if (t.id === "fileIn" || t.id === "camIn"){ const files = Array.from(t.files || []); t.value = ""; handleFiles(files, pickMode); return; }
  if (t.dataset.x === "invoiceDate" && e && e.status === "draft"){ billSetX(e, "invoiceDate", t.value); return; }
  if (t.hasAttribute("data-bookTds") && e && e.status === "draft"){ billBookTds(e, t.checked); return; }
  if (t.dataset.e && e && e.status === "draft"){
    if (t.type === "checkbox" || t.tagName === "SELECT") billSetChoice(e, t.dataset.e, t.type === "checkbox" ? t.checked : t.value);
    else { Store.saveEntry(cid, e); refreshStats(cid); render(); }
    return;
  }
  const co = CO();
  if (t.dataset.c && co){ coCommit(t.dataset.c, t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? t.value : undefined); return; }
});
document.addEventListener("dragover", ev => { const d = ev.target.closest && ev.target.closest("#drop,#bankDrop,.bk"); if (d){ ev.preventDefault(); d.classList.add("over"); } });
document.addEventListener("dragleave", ev => { const d = ev.target.closest && ev.target.closest("#drop,#bankDrop"); if (d) d.classList.remove("over"); });
document.addEventListener("drop", ev => {
  const sd = ev.target.closest && ev.target.closest("#salesDrop, .sl");
  if (sd && S.tab === "sales"){ ev.preventDefault(); sd.classList.remove("over"); uploadSales(Array.from(ev.dataTransfer.files || []).filter(f => isPdf(f) || isImage(f))); return; }
  const bd = ev.target.closest && ev.target.closest("#bankDrop, .bk");
  if (bd){ ev.preventDefault(); bd.classList.remove("over"); const was = S.step; uploadStatements.left = Array.from(ev.dataTransfer.files || []).filter(f => !isBankFile(f)); Promise.resolve(uploadStatements(Array.from(ev.dataTransfer.files || []).filter(isBankFile), null, {byHand: true})).then(() => { if (was === "collect" && S.step === "collect") goStep("review", "bank"); }); return; }
  const d = ev.target.closest && ev.target.closest("#drop");
  if (!d) return;
  ev.preventDefault(); d.classList.remove("over");
  handleFiles(Array.from(ev.dataTransfer.files || []), "company");
});

document.addEventListener("mousedown", ev => {
  if (!S.colPop) return;
  const t = ev.target;
  if (t.closest && (t.closest("#colpop") || t.closest("[data-colf]"))) return;
  S.colPop = null; render();
}, true);
document.addEventListener("keydown", ev => {
  if (!S.colPop) return;
  if (ev.key === "Escape"){ ev.preventDefault(); ev.stopImmediatePropagation(); S.colPop = null; render(); }
  else if (ev.key === "Enter" && ev.target.closest && ev.target.closest("#colpop")){ ev.preventDefault(); ev.stopImmediatePropagation(); colPopApply(false); }
}, true);
document.addEventListener("input", ev => {
  if (reactOwned(ev.target)) return;
  const t = ev.target;
  if (!t || !t.closest || !t.closest("#colpop")) return;
  ev.stopImmediatePropagation();
  if (t.hasAttribute("data-cpauto")){ S.colAuto = t.checked; lsSet("tdsdesk:colauto", t.checked ? "1" : "0"); if (t.checked) colPopApply(false, true); else render(); return; }
  if (t.hasAttribute("data-cpsearch")){
    const q = t.value.trim().toLowerCase();
    if (S.colPop) S.colPop.search = t.value;
    t.parentNode.querySelectorAll(".cp-item").forEach(it => { it.style.display = !q || it.textContent.toLowerCase().includes(q) ? "" : "none"; });
    return;
  }
  if (!S.colAuto) return;
  if (t.type === "checkbox" || t.type === "radio" || t.tagName === "SELECT" || t.type === "date") colPopApply(false, true);
  else later("colauto", () => colPopApply(false, true), 350);      // as you type
}, true);
window.addEventListener("resize", () => placeColPop());
window.addEventListener("scroll", () => placeColPop(), true);
// Esc closes an open bill panel first, before any other shortcut sees the key
document.addEventListener("keydown", ev => {
  if (ev.key === "Escape" && S.drawerOpen && !document.querySelector("#confirmBox[style*='flex']")){ ev.preventDefault(); ev.stopImmediatePropagation(); S.drawerOpen = false; render(); }
}, true);
/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
// the landing page links here with #register or #signin: show that screen (unless already signed in)
// signup v12: #/register and #/signin are the two pages' own addresses (kept in the address bar, so Back works);
// the landing page's older #register and #signin still lead to them
function applyEntryHash(){
  const h = String(location.hash || "").toLowerCase(), page = h === "#/register" || h === "#/signin";
  if (h !== "#register" && h !== "#signin" && !page) return;
  if (!page){ try { history.replaceState(null, "", location.pathname + location.search); } catch (e){} }
  if (Cloud.on() || window.claude) return;
  Cloud.setCfg({gate: true});                  // someone who chose "without an account" earlier still sees the screen asked for
  S.signUpOpen = h === "#register" || h === "#/register"; Cloud.st.error = "";
  if (!S.signUpOpen) S.signUpSent = false;
}
window.addEventListener("hashchange", () => { applyEntryHash(); render(); });
(async function start(){
  // (next-speed-worker, review of part 1: not in the engine's worker, which reads legacy.js for its engines only)
  if (typeof self === "object" && self.__fincomEngineWorker) return;
  await takeAuthLink();
  applyEntryHash();
  S.splitPdf = lsGet("tdsdesk:splitPdf") === "1";
  S.freeFirst = lsGet("tdsdesk:freeFirst") !== "0";
  S.askClaudeNewSupplier = lsGet("tdsdesk:askClaudeNew") === "1";
  const samplePromise = (async () => { try { return window.claude && window.claude.use ? await window.claude.use("sample") : null; } catch(e){ return null; } })();
  if (!window.claude) S.sampleReady = false;
  // stability batch 2: the opening work in short steps, the browser free to draw and to take a click between them (one
  // long block of up to 200 ms on an office computer before); the same work, in the same order
  const pause = () => new Promise(r => (typeof scheduler === "object" && scheduler && typeof scheduler.yield === "function") ? scheduler.yield().then(r, r) : setTimeout(r, 0));
  // whose copy is opened (owner, 21-Oct-2026): the signed-in person's, before any of this browser's databases is opened
  // 24-Oct-2026 (Sentry FINCOM-APP-STAGING-3/-4, "did not open in 20 s" with no error): the step the opening is at, for
  // the "FinCom did not open" report (public/oldcheck.js)
  const stage = s => { window.__fincomStage = s; };
  stage("owner");
  LocalOwner.boot();
  if (LocalOwner.displaced) S.signedOutWhy = "Your sign-in ended: someone else signed in in another tab. Sign in again; your work is kept.";
  stage("store-init");
  await Store.init();
  await pause();
  stage("load-firm:" + S.storeKind);
  try { await Store.loadFirm(); }
  catch (e){ S.firm = S.firm || Object.assign({}, DEFAULT_FIRM); toast("Saved data could not be loaded. Reload the page to try again."); }
  stage("firm-loaded");
  await pause();
  Object.keys(S.data).forEach(refreshStats);
  render();
  stage("drawn");
  await pause();
  // a page link (#/…) opens that page; otherwise the client open last time
  if (/^#\//.test(location.hash) && !/^#\/(register|signin)$/i.test(location.hash) && typeof Route === "object" && signInNeeded()) Route.pending = location.hash;
  const linked = /^#\//.test(location.hash) && typeof Route === "object" && !signInNeeded() ? await Route.apply(location.hash) : false;
  const last = lsGet("tdsdesk:last") || recentIds()[0];
  // smart moves round 1 (7): the client's page last shown, not only its dashboard (Settings → Move on by itself)
  if (!linked && last && S.companies[last]) Smart.resume(last);
  // the Tally redesign (09-Oct-2026): a firm page opened by its address (#/tally after a refresh) keeps the client open
  // last time, so the Tally page can say "← Back to <client>" and the sidebar names it
  else if (linked && S.view === "home" && !S.coId && last && S.companies[last]) S.coId = last;
  if (typeof Route === "object"){ Route.ready = true; Route.replaceNext = true; }
  S.sample = await samplePromise;
  if (S.sample){
    try { const lim = await S.sample.limits(); S.imgMax = lim && lim.images ? Math.min(6, lim.images.maxCount) : 0; } catch(e){ S.imgMax = 0; }
    try { const perms = await window.claude.use("permissions"); if (perms) S.samplePerm = await perms.state("sample"); } catch(e){}
    document.getElementById("fileIn").accept = "application/pdf,image/*,.jpg,.jpeg,.jfif,.png,.webp,.heic,.xlsx,.xls,.csv,.json";
  }
  pickEngine();
  S.sampleReady = true;
  probeOcr();
  try { const last = JSON.parse(lsGet("tdsdesk:selftest") || "null"); if (last && last.results) S.selfTest = {busy: false, results: last.results, finished: last.finished, remembered: true}; } catch (e){}
  if (wipeStoredKeys()){ pickEngine(); setTimeout(() => toast("For safety, API keys saved in this browser were removed. Sign in to the firm account to use Claude and Google OCR."), 1500); }
  startBridgePolling();
  // back from an email's confirmation link or from Google / Microsoft (takeAuthLink, PKCE): signed in now; the code first if
  // the account has two-step sign-in, then the firm (set up here on the first sign-in, Cloud.whoAmI)
  if (S.authReturn && Cloud.on()){
    S.authReturn = "";
    try { if (!(await Cloud.checkMfa())){ S.signInOpening = Date.now(); setTimeout(render, 15000); await Cloud.whoAmI(); loadAccount(true).then(() => render(), () => render()); } }
    catch (e){ Cloud.st.error = e.message; }
    setTimeout(() => auditEvent("signin", navigator.userAgent.slice(0, 160)), 3000);
  }
  startCloudSync();
  // opened again after signing in as another person (LocalOwner.switchTo): what the sign-in does next, done here
  if (LocalOwner.after && Cloud.on()){
    S.signInOpening = Date.now(); setTimeout(render, 15000); toast("Signed in as " + LocalOwner.after.email + ". This browser opened your own copy.");
    setTimeout(() => { auditEvent("signin", navigator.userAgent.slice(0, 160)); setTimeout(loadLastSignIn, 1500); }, 3000);
  }
  // stability batch 2: asked only for the sign-in page, where its "Create an account" line is (SignIn.jsx asks too, when
  // the page is shown later), not on every open of FinCom used without an account
  if (!Cloud.on() && signInNeeded()) loadSignupInfo();
  render();
// review of e67e50f9e: an opening that throws says so as its stage ("failed: …"), so the page's healer (app/index.html,
// fincom-heal) does not take it for an opening still under way and opens the last good build as before; still thrown
// (the "did not open" note and Sentry see it)
})().catch(e => { window.__fincomStage = "failed: " + String((e && e.message) || e).slice(0, 60); throw e; });
// whether new firms may sign up, and their starting credit (the sign-in page's "New here? Create an account" line)
function loadSignupInfo(){
  if (Cloud.on() || S.signupInfo || S.signupAsked || navigator.onLine === false) return;   // no line: asked when it is back
  S.signupAsked = true;
  fetch(Cloud.cfg().url.replace(/\/+$/, "") + "/rest/v1/rpc/signup_info", {method: "POST", headers: {apikey: Cloud.cfg().key, "Content-Type": "application/json"}, body: "{}"})
    .then(r => r.json()).then(j => { S.signupInfo = j || {open: false}; render(); }, () => { S.signupAsked = false; });
}
window.addEventListener("beforeunload", () => { if (S.coId) lsSet("tdsdesk:last", S.coId); });
