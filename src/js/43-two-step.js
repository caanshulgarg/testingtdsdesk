/* ================================================================== */
/* Two-step sign-in (an authenticator-app code), where the session is */
/* kept, one token refresh at a time across tabs, and signing out     */
/* ================================================================== */
// Optional for firm work: once someone turns it on, the server shows nothing of the firm without the code
// (my_firm() is empty). Platform administration is FinCom's console now (console.fincom.live, its own sign-in and code).
Cloud.aal = function(){
  const s = this.sess();
  try { return JSON.parse(atob(String(s.access_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal || "aal1"; } catch (e){ return "aal1"; }
};

/* ---------- the session: where it is kept, and one refresh at a time across tabs (section D, 03-Oct-2026) ---------- */
// Cloud.sess/setSess/signIn are first written in src/js/27 and completed here. Stay signed in (the owner, 13-Nov-2026):
// the session is kept in localStorage, shared by every tab of this browser and still there tomorrow; "This is a shared
// computer" (the sign-in form's tick, off by default) keeps it in sessionStorage: this tab only, gone when the browser
// closes. A refresh keeps the session where it is. Nothing signs anyone out by itself (no idle timer); only the firm
// account refusing the refresh token ends a sign-in (sessionEnded).
const SESS_KEY = "tdsdesk:cloudsess";
Cloud.keep = function(){ return lsGet("tdsdesk:keep") !== "0"; };
function sessText(){
  let raw = null;
  try { raw = sessionStorage.getItem(SESS_KEY); } catch (e){}
  if (raw == null) raw = lsGet(SESS_KEY);
  return raw;
}
Cloud.sess = function(){
  const raw = sessText();
  try { return JSON.parse(raw || "null"); } catch (e){ return null; }
};
// next-fix-freezes-3 (staging 01-Dec-2026: the Tally page blocked 2.2 s in the drawing after the sidebar's Tally): Cloud.on
// is asked tens of thousands of times a drawing (TCloud.on: each client's row, its Tally icon and words, tallyLinkOf), and
// each asking parsed the session kept twice (30,000-60,000 parses in one click with 400 clients). The same answer from the
// same text kept, read each time (another tab may sign in or out), parsed again only when that text changed. A Cloud.sess
// put in its place (a test's stand-in): as before. tests/run_freeze_speed3.py
const cloudSessOwn = Cloud.sess, cloudOnBase = Cloud.on;
let cloudOnText, cloudOnAnswer;
Cloud.on = function(){
  if (this.sess !== cloudSessOwn) return cloudOnBase.call(this);
  const raw = sessText();
  if (raw !== cloudOnText || cloudOnAnswer === undefined){ let s = null; try { s = JSON.parse(raw || "null"); } catch (e){} cloudOnText = raw; cloudOnAnswer = !!(s && s.access_token); }
  return cloudOnAnswer;
};
// next-fix-block2s (run_freeze_speed3 B2: 1,300-3,600 parses of the session a click on the sidebar's Tally): the new look's
// switch (app/src/newlook/flag.js) asks whose it is, the sign-in's email, at every part drawn; the same answer from the
// same text kept, parsed again only when it changed (another tab may sign in or out), as Cloud.on
let cloudEmailText, cloudEmailAnswer;
Cloud.email = function(){
  if (this.sess !== cloudSessOwn){ const s = this.sess(); return String((s && s.email) || ""); }
  const raw = sessText();
  if (raw !== cloudEmailText || cloudEmailAnswer === undefined){ let s = null; try { s = JSON.parse(raw || "null"); } catch (e){} cloudEmailText = raw; cloudEmailAnswer = String((s && s.email) || ""); }
  return cloudEmailAnswer;
};
Cloud.setSess = function(s){
  if (!s){ lsDel(SESS_KEY); try { sessionStorage.removeItem(SESS_KEY); } catch (e){} return; }
  const txt = JSON.stringify(s);
  if (this.keep()){ lsSet(SESS_KEY, txt); try { sessionStorage.removeItem(SESS_KEY); } catch (e){} }
  else { try { sessionStorage.setItem(SESS_KEY, txt); lsDel(SESS_KEY); } catch (e){ lsSet(SESS_KEY, txt); } }
};
function keepChoice(){ const box = document.querySelector('[data-cloud="shared"]'); lsSet("tdsdesk:keep", box && box.checked ? "0" : "1"); }
const cloudSignInBase = Cloud.signIn;
Cloud.signIn = async function(email, password){
  keepChoice();
  const r = await cloudSignInBase.call(this, email, password);
  S.signedOutWhy = "";
  setTimeout(flushAuditLater, 2500);       // a sign-out the server could not be told of at the time (its token was dead)
  return r;
};
// The lock: tdsdesk:refreshing in localStorage names the tab refreshing now. A second tab waits (a storage event, or
// 300 ms) and then finds the session the first tab wrote. Why: Supabase rotates refresh tokens, and a refresh token
// offered a second time (two tabs refreshing in the same moment) is refused and ends the whole session, in every tab.
// The tab holding it renews it every 5 s (own) while its refresh runs (up to a minute), so it never looks stale meanwhile.
const sessLock = {
  id: Math.random().toString(36).slice(2),
  held(){ try { const l = JSON.parse(lsGet("tdsdesk:refreshing") || "null"); return l && Date.now() - num(l.at) < 15000 ? l : null; } catch (e){ return null; } },
  async take(){
    const t0 = Date.now();
    while (Date.now() - t0 < 7e4){
      const l = this.held();
      if (!l){ this.mark(); await new Promise(r => setTimeout(r, 25)); const m = this.held(); if (m && m.by === this.id) return this.own(); continue; }
      if (l.by === this.id) return this.own();
      await new Promise(r => { let t; const done = () => { window.removeEventListener("storage", h); clearTimeout(t); r(); };
        const h = ev => { if (ev.key === "tdsdesk:refreshing" || ev.key === SESS_KEY) done(); }; window.addEventListener("storage", h); t = setTimeout(done, 300); });
    }
    return false;    // waited 70 s: the other tab must have stopped; go ahead
  },
  mark(){ lsSet("tdsdesk:refreshing", JSON.stringify({at: Date.now(), by: this.id})); },
  own(){ clearInterval(this.b); this.b = setInterval(() => this.mark(), 5e3); return true; },
  free(){ clearInterval(this.b); const l = this.held(); if (l && l.by === this.id) lsDel("tdsdesk:refreshing"); }
};
// the firm account's own refusal: a 4xx with Supabase Auth's code (refresh_token_not_found, refresh_token_already_used,
// session_not_found, session_expired, user_banned; older servers: invalid_grant). A network error, a timeout, a 429 or a
// 5xx (even one whose words name the session: "Database error finding session") is not one: the session stays and is
// tried again (keepFresh). The code and status come with the error (Cloud.authCall, src/js/27)
const SESS_REFUSED = /refresh_token|session|invalid_grant|banned/;
Cloud.refreshToken = function(used){
  const s0 = this.sess();
  if (used && s0 && s0.access_token && s0.access_token !== used) return Promise.resolve();   // already newer (another request or tab did it)
  if (this._refreshing) return this._refreshing;
  this._refreshing = (async () => {
    const s = this.sess();
    if (!s || !s.refresh_token) throw new Error("Signed out");
    const shared = !!lsGet(SESS_KEY);
    if (shared) await sessLock.take();
    try {
      const now = this.sess();
      if (!now || !now.refresh_token) throw new Error("Signed out");
      if (now.access_token !== s.access_token || now.refresh_token !== s.refresh_token) return;   // another tab refreshed while we waited: use its session
      let j;
      try { j = await this.authCall("token?grant_type=refresh_token", {refresh_token: s.refresh_token}, 6e4); if (!j.access_token) throw new Error("No new token came"); }
      catch (e){
        const again = this.sess();
        if (again && again.refresh_token !== s.refresh_token) return;   // refused, but another tab holds a newer session: that one is used
        if (!(e.status > 399 && e.status < 500 && SESS_REFUSED.test(e.code))) throw e;   // not the firm account's refusal: the session stays, tried again
        sessionEnded("the firm account no longer accepts this sign-in (" + e.message + ")", e.code);
        throw new Error("Signed out");
      }
      const cur = this.sess();
      if (!cur || cur.refresh_token !== s.refresh_token) return;        // signed out meanwhile, or another tab got there first
      this.setSess(Object.assign({}, s, {access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token, at: Date.now(), expires_in: j.expires_in || 3600}));
    } finally { if (shared) sessLock.free(); }
  })().finally(() => { this._refreshing = null; });
  return this._refreshing;
};
// a session that cannot continue (the firm account refused the refresh token: a deliberate sign-out elsewhere, "Sign out
// of all devices" for a lost laptop): the page is locked again behind the sign-in page, which says why; the page is kept
// for after signing in, nothing lost. Only this ends a sign-in: a network error, a timeout or a 5xx never does
function sessionEnded(reason, code){
  if (!Cloud.sess()) return;
  if (/banned/.test(code)){ signOutHere("Switched off by FinCom.", false, SWITCHED_OFF); return; }   // FinCom's console switched the login off
  if (typeof Route === "object" && !signInNeeded()) Route.pending = Route.of();
  signOutHere("Your sign-in ended: " + reason, false, "Your sign-in ended: " + reason + ". Sign in again; your work is kept.");
}
// kept fresh: on opening, back to the window (a laptop that slept: no timer ran), back online, and every 10 minutes; a
// try that failed (no internet, a server error) again after 30 s, 1, 2, 4 … 10 minutes. Never signs anyone out itself
Cloud.keepFresh = function(n){
  clearTimeout(this._kf);
  if (this.sess()) this.fresh().then(() => 0, () => (n || 0) + 1).then(k => { if (this.sess()) this._kf = setTimeout(() => this.keepFresh(k), k ? Math.min(6e5, 15e3 * 2 ** Math.min(k, 6)) : 6e5); });
};
["focus", "online"].forEach(e => addEventListener(e, () => Cloud.keepFresh()));
document.addEventListener("visibilitychange", () => { if (!document.hidden) Cloud.keepFresh(); });
// the other tabs of this browser: signed out there means signed out here, said so; signed in there brings this tab in
window.addEventListener("storage", ev => {
  if (!ev || ev.key !== SESS_KEY) return;
  // signed in there as another person: this page holds the last person's copy, so it is opened again (LocalOwner)
  if (ev.newValue){ let u = ""; try { u = (JSON.parse(ev.newValue) || {}).user_id || ""; } catch (e){} if (LocalOwner.other(u)){ LocalOwner.leave(); return; } }
  if (!ev.newValue){
    if (Cloud.st.state === "off" && !Cloud.st.firm && !Cloud.st.email) return;   // this tab was not signed in
    if (typeof Route === "object" && !signInNeeded()) Route.pending = Route.of();
    signOutHere("Signed out in another tab.", false, "Your sign-in ended: you signed out in another tab or window. Sign in again; your work is kept.", true);
  } else if (!ev.oldValue && Cloud.st.state === "off" && !Cloud.st.firm){
    S.signedOutWhy = ""; Cloud.st.error = ""; Cloud.st.busy = ""; S.cloudForm = null;
    startCloudSync(); loadAccount(true).then(() => render(), () => render()); render();
  }
});
Cloud.authApi = async function(path, method, body, retry){
  if (!retry) await this.fresh().catch(() => {});
  const c = this.cfg(), s = this.sess();
  const r = await fetch(c.url.replace(/\/+$/, "") + "/auth/v1/" + path, {method: method || "GET",
    headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, body: body ? JSON.stringify(body) : undefined});
  if (r.status === 401 && !retry){ await this.refreshToken(s.access_token); return this.authApi(path, method, body, true); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.message || j.error_description || ("Request failed (" + r.status + ")"));
  return j;
};
Cloud.factors = async function(){
  const u = await this.authApi("user");
  return (u.factors || []).filter(f => f.factor_type === "totp");
};
// asks the server whether this sign-in still needs the code; sets st.mfa when it does
// next-speed-2 (the speed plan, #15): the server's "no code needed" for this sign-in is taken again for 15 s (the sign-in
// asks, and the sync it starts asked again at once); a code needed, or another sign-in, is always asked
Cloud.checkMfa = async function(){
  if (!this.on()) { this.st.mfa = null; return null; }
  const tok = (this.sess() || {}).access_token, kept = this._mfaNo;
  if (kept && kept.tok === tok && Date.now() - kept.at < 15000){ this.st.mfa = null; return null; }
  let st;
  try { st = await this.rpc("mfa_status"); this.st.mfaInfo = st || null; }
  catch (e){ if (/mfa_status|could not find|404/i.test(e.message)) { this.st.mfa = null; return null; } throw e; }   // a server without two-step yet
  if (!st || st.ok !== false){ this.st.mfa = null; this._mfaNo = {tok, at: Date.now()}; return null; }
  this._mfaNo = null;
  const list = await this.factors();
  const good = list.find(f => f.status === "verified");
  if (good){ this.st.mfa = {need: "code", factorId: good.id}; return this.st.mfa; }
  this.st.mfa = {need: "enrol", required: true};
  return this.st.mfa;
};
// the QR code as a safe image source. GoTrue sends qr_code as a raw, un-encoded SVG data URI
// ("data:image/svg+xml;utf-8,<?xml ...><svg ... fill=\"#000000\" ...>"): the '#' starts a URL fragment and '%' / '"'
// break it, so Safari (and others) show a blank image. Raw markup is re-encoded as base64; a bare "<svg" is wrapped;
// base64, already-encoded and PNG sources are kept. Anything else gives "" (never injected as HTML).
function mfaQrSrc(qr){
  qr = String(qr || "").trim();
  if (!qr) return "";
  const b64 = svg => "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
  if (/^<(\?xml|svg)/i.test(qr)) return b64(qr);
  if (/^data:image\/png;base64,/i.test(qr)) return qr;
  if (/^data:image\/svg\+xml/i.test(qr)){
    const at = qr.indexOf(","), head = qr.slice(0, at), body = qr.slice(at + 1);
    if (at < 0) return "";
    if (/;base64$/i.test(head)) return qr;
    if (/^\s*</.test(body)) return b64(body);
    try { return b64(decodeURIComponent(body)); } catch (e){ return qr; }   // percent-encoded already
  }
  return "";
}
// a new authenticator entry: the QR code and the key to type in by hand
Cloud.enrolStart = async function(){
  // an earlier half-finished set-up is dropped first
  for (const f of await this.factors()) if (f.status !== "verified") { try { await this.authApi("factors/" + f.id, "DELETE"); } catch (e){} }
  const j = await this.authApi("factors", "POST", {factor_type: "totp", friendly_name: "FinCom " + new Date().toISOString().slice(0, 16)});
  this.st.mfa = Object.assign({}, this.st.mfa || {need: "enrol"}, {factorId: j.id, qr: (j.totp || {}).qr_code || "", secret: (j.totp || {}).secret || ""});
  return this.st.mfa;
};
Cloud.mfaVerify = async function(code){
  const m = this.st.mfa || {};
  if (!m.factorId) throw new Error("Start again: no authenticator entry is waiting.");
  const ch = await this.authApi("factors/" + m.factorId + "/challenge", "POST", {});
  const j = await this.authApi("factors/" + m.factorId + "/verify", "POST", {challenge_id: ch.id, code: String(code).replace(/\s+/g, "")});
  const s = this.sess();
  this.setSess(Object.assign({}, s, {access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token, at: Date.now(), expires_in: j.expires_in || 3600}));
  this.st.mfa = null;
  await this.whoAmI();
  return true;
};
async function mfaAction(act){
  const done = () => { Cloud.st.busy = ""; render(); };
  if (act === "mfaStart"){
    // one set-up at a time: a second press while the first is on its way does nothing
    if (Cloud.st.busy || mfaAction.starting) return;
    mfaAction.starting = true; Cloud.st.busy = "1"; Cloud.st.error = ""; render();
    try { await Cloud.enrolStart(); } catch (e){ Cloud.st.error = e.message; }
    mfaAction.starting = false; done(); const c = document.getElementById("mfaCode"); if (c) c.focus();
  } else if (act === "mfaVerify"){
    const code = ((document.getElementById("mfaCode") || {}).value || "").trim();
    if (!/^\d{6}$/.test(code.replace(/\s+/g, ""))){ toast("Type the 6-digit code from the app."); return; }
    Cloud.st.busy = "1"; Cloud.st.error = ""; render();
    try { await Cloud.mfaVerify(code); toast("Two-step sign-in done."); auditEvent("signin.mfa", ""); setTimeout(flushAuditLater, 2500); startCloudSync(); loadAccount(true).then(() => render()); }
    catch (e){ Cloud.st.error = /invalid|expired/i.test(e.message) ? "That code did not match. Check the phone’s clock is right and try the newest code." : e.message; }
    done();
  } else if (act === "mfaCopyKey"){
    const k = ((Cloud.st.mfa || {}).secret || "").replace(/\s+/g, "");
    try { await navigator.clipboard.writeText(k); toast("Key copied."); } catch (e){ toast("Could not copy: select the key and copy it.", {sticky: false}); }
  } else if (act === "mfaCancel"){ Cloud.st.mfa = null; Cloud.st.error = ""; render(); }
  else if (act === "mfaSignOut"){ signOutHere("Signed out."); }
  else if (act === "mfaOptIn"){ Cloud.st.mfa = {need: "enrol", required: false}; render(); }
}
document.addEventListener("click", ev => {
  const t = ev.target.closest && ev.target.closest("[data-act]");
  if (!t || !/^mfa(Start|Verify|Cancel|SignOut|OptIn|CopyKey)$/.test(t.dataset.act)) return;
  ev.preventDefault(); ev.stopImmediatePropagation(); mfaAction(t.dataset.act);
}, true);
document.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target && ev.target.id === "mfaCode"){ ev.preventDefault(); mfaAction("mfaVerify"); } }, true);

/* ---------- the audit trail: what people did, kept by the server, never changed ---------- */
function auditEvent(what, detail, cid){
  if (!Cloud.on() || !Cloud.st.firm || Cloud.st.mfa) return;
  Cloud.api("activity", {method: "POST", headers: {Prefer: "return=minimal"},
    body: {firm_id: Cloud.st.firm, client_id: String(cid || ""), what: String(what).slice(0, 60), detail: String(detail || "").slice(0, 500)}}).catch(() => {});
}

/* ---------- signing out: everywhere it happens, always with its reason ---------- */
// msg: the reason, as written to the activity log; why: what the sign-in page says (empty when the person chose to
// sign out); local: another tab already told the server (the storage listener above)
function signOutHere(msg, clearLocal, why, local){
  const s = Cloud.sess();
  if (!local) auditSignOut(msg || "Signed out.", s);
  // tell the server too, so the refresh token cannot be used again
  if (!local && s && s.access_token){ const c = Cloud.cfg(); fetch(c.url.replace(/\/+$/, "") + "/auth/v1/logout", {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token}}).catch(() => {}); }
  if (!local) try { Bridge.forget(); } catch (e){}   // bridge 2.5.16: this browser's own key forgotten
  Cloud.signOut(); clearInterval(cloudTimer); S.account = null; S.backups = null; FirmGate.st = null; FirmGate.co = {}; S.settingsTab = null;
  Cloud.setCfg({gate: true});
  S.signedOutWhy = why || "";
  S.view = "home"; S.coId = null;
  // whose copy stays here, in plain words (owner, 21-Oct-2026): the next person to sign in here gets their own
  const fn = S.firm && S.firm.firmName;
  const kept = clearLocal ? "" : " This browser\u2019s copy of " + (fn || "your firm") + " is kept for you only.";
  const after = () => { toast((msg || "Signed out.") + kept); render(); };
  // the page is reloaded after clearing, so nothing of the firm stays in memory either
  // clearLocalCopy refuses (false) when anything is not proven sent: the copy is kept, and said so
  if (clearLocal) clearLocalCopy().then(done => { if (done) location.reload(); else { toast((msg || "Signed out.") + " Not everything was sent, so " + (fn || "your firm") + "\u2019s work is kept on this computer, for you only."); render(); } }, () => location.reload()); else after();
}
// Sign out (the firm menu). Changes not sent yet are said first, with Send now; they are never dropped: "Sign out, keep
// them here" keeps them on this computer for this person only (LocalOwner), sent at their next sign-in here. "This is a
// shared computer" ticked at sign-in (Cloud.keep() false) ticks "Also remove this firm's work" already (shell audit SHELL-11).
async function signOutAsk(){
  let left = await unsentWork(true);
  if (left.length){
    const a = await askConfirm({title: "Work not sent yet", ok: "Send now", alt: "Sign out, keep it here",
      body: "<p><b>" + left.map(esc).join("<br>") + "</b></p>" +
        '<p class="note">Send now sends it, then asks to sign out. Or sign out and keep it on this computer, for you only: it is sent the next time you sign in here. Nothing of it is removed.</p>'});
    if (!a) return;
    if (a.alt) return signOutHere("Signed out.", false);
    await sendAllNow();
    left = await unsentWork(true);
    if (left.length){ toast("Not everything could be sent (" + left[0] + "), so you are still signed in. The top bar says why; try again, or sign out and keep it here."); return; }
  }
  // only here, with everything proven sent, is the remove box offered ticked (a shared computer)
  const shared = !Cloud.keep();
  const a = await askConfirm({title: "Sign out of FinCom?", ok: "Sign out", checked: shared,
    body: '<p class="note">Everything made here is in your firm account. You will need your email, password' + (Cloud.st.firm ? " and, if set up, the code from your phone" : "") + " to come back in." +
      (shared ? " You said this is a shared computer when you signed in, so removing this firm\u2019s work from it is ticked." : "") + "</p>",
    check: "Also remove this firm\u2019s work from this computer (for a shared or office computer)"});
  if (a) signOutHere("Signed out.", !!a.check);
}
// What of this computer's work is not proven sent, in plain words ([] when everything is). The review of 5cbc3dfb1 (H1):
// cloudChanges() sees only the records held now (the open client's bank and sales), so the books' items (BookItems),
// another client's bank or sales changed here (unsentList, src/js/27), the sync's own state and the Tally files waiting
// to go (tcup:, tus:) are asked too. push: BookItems' waiting work is sent first (never after the session is gone).
async function unsentWork(push){
  try { flushBillSaves(); } catch (e){}
  try { bankFlush(); } catch (e){}
  if (push){ try { await BookItems.flush(); } catch (e){} }
  const out = [];
  let n = 0; try { n = cloudChanges().changes.length; } catch (e){ out.push("the changes made here could not be counted"); }
  if (n) out.push(n + (n === 1 ? " change made on this computer is" : " changes made on this computer are") + " not in the firm account yet.");
  const st = (Live.sv || {}).state;
  if (st === "offline" || st === "error" || st === "saving") out.push(st === "saving" ? "Changes are still being sent." : "The last changes did not reach the firm account (" + (st === "offline" ? "no internet" : "an error") + ").");
  if (st === "readonly") out.push("Changes made here were not saved for the firm (look-only access).");
  const bi = Object.keys(BookItems.st || {}).filter(c => BookItems.st[c] && (BookItems.st[c].timer || BookItems.st[c].error));
  if (bi.length) out.push("The books of " + bi.length + (bi.length === 1 ? " client are" : " clients are") + " not sent yet.");
  const other = unsentList();
  if (other.length) out.push("Bank or sales changes of " + new Set(other.map(k => k.split(":").slice(1).join(":"))).size + " client(s) are not sent yet.");
  let up = 0; try { up = (await IDBStore.prefix("tcup:")).length + (await IDBStore.prefix("tus:")).length; } catch (e){}
  if (up) out.push(up + (up === 1 ? " Tally file is" : " Tally files are") + " waiting to be sent.");
  return out;
}
// Send now: the sync, the books' items, then each other client's bank and sales held here (opened in turn, quietly, and sent)
async function sendAllNow(){
  const wait = async () => { for (let i = 0; cloudBusy && i < 50; i++) await new Promise(r => setTimeout(r, 200)); };   // a sync already running ends first
  await wait(); await cloudSync(true);
  try { await BookItems.flush(); } catch (e){}
  const was = S.bank && S.bank.cid;
  for (const k of unsentList()){
    const [kind, cid] = [k.split(":")[0], k.split(":").slice(1).join(":")];
    if (!CO(cid)) continue;
    try { if (kind === "sales") await loadSales(cid); else await loadBank(cid, true); } catch (e){ continue; }
    await wait(); await cloudSync(true);
  }
  if (was && S.bank && S.bank.cid !== was) try { await loadBank(was, true); } catch (e){}
  await wait(); await cloudPushNow();   // the sync's own state (Live: offline, error) said again from this send
}
// The sign-out goes to the activity log with the token in hand, before the session is cleared (auditEvent would read
// the session after it is gone and send nothing: the log showed sign-ins and never a sign-out). When the server will
// not take it now (the token is dead), it is kept and sent after the next sign-in.
function auditSignOut(detail, s){
  const firm = Cloud.st.firm;
  if (!s || !s.access_token || !firm) return;
  const row = {firm_id: firm, client_id: "", what: "signout", detail: String(detail || "").slice(0, 500)};
  const keep = () => { try { const q = JSON.parse(lsGet("tdsdesk:auditlater") || "[]"); q.push(row); lsSet("tdsdesk:auditlater", JSON.stringify(q.slice(-20))); } catch (e){} };
  const c = Cloud.cfg();
  try {
    fetch(c.url.replace(/\/+$/, "") + "/rest/v1/activity", {method: "POST", keepalive: true, headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json", Prefer: "return=minimal"}, body: JSON.stringify(row)})
      .then(r => { if (!r.ok) keep(); }, keep);
  } catch (e){ keep(); }
}
function flushAuditLater(){
  if (!Cloud.on() || !Cloud.st.firm || Cloud.st.mfa) return;
  let q = []; try { q = JSON.parse(lsGet("tdsdesk:auditlater") || "[]"); } catch (e){}
  if (!q.length) return;
  lsDel("tdsdesk:auditlater");
  q.forEach(row => auditEvent(row.what, row.detail + " (recorded after signing in again)"));
}
// removes this firm's copy from this browser (only after everything has reached the firm account)
async function clearLocalCopy(){
  // never what is not proven sent (the review of 5cbc3dfb1, H1): asked again right before anything is deleted
  if ((await unsentWork(false)).length) return false;
  LocalOwner.clearing = true;   // nothing opens this browser's databases again until the page is reloaded (idbOk, src/js/00)
  // (and the engine's worker ends: a save it was writing is given up with it; review of the full stack)
  try { if (typeof Engine === "object") Engine.clear("this browser's copy cleared", true); } catch (e){}
  try { const d = IDBStore.dbp && await IDBStore.wait(3000); if (d && d.close) d.close(); IDBStore.dbp = null; IDBStore.db = null; } catch (e){}
  try { const b = BankDB.dbp && await BankDB.dbp; if (b && b.close) b.close(); BankDB.dbp = null; BankDB.db = null; } catch (e){}
  // this copy (LocalOwner), the databases of builds before 21-Oct-2026 (tdsdesk, -files, -docs) and older copies put aside
  // as nobody's ("?": no sign-in opens them again); the copies of other people put aside in this browser are theirs
  const s = LocalOwner.read(), held = s.parked.filter(p => p.uid !== "?").map(p => p.slot), gone = s.parked.filter(p => p.uid === "?").map(p => p.slot);
  const B = ["tdsdesk-bank", "tdsdesk-work"], names = ["tdsdesk", "tdsdesk-files", "tdsdesk-docs"].concat(B.map(b => LocalOwner.db(b)));
  gone.forEach(g => B.forEach(b => names.push(g ? b + "~" + g : b)));
  // and any other copy of these databases that is not one put aside for a person
  try { (await indexedDB.databases()).forEach(d => { const n = d.name || "", i = n.indexOf("~"); if (B.includes(i < 0 ? n : n.slice(0, i)) && !held.includes(i < 0 ? "" : n.slice(i + 1))) names.push(n); }); } catch (e){}
  await Promise.all(names.map(n => new Promise(r => { try { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch (e){ r(); } })));
  try { Object.keys(localStorage).filter(k => LocalOwner.firmKey(k) || gone.some(g => !k.indexOf(LocalOwner.P + "@" + g + ":"))).forEach(k => localStorage.removeItem(k)); } catch (e){}
  // the firm account's "pulled up to" time goes too (the next sign-in fetches everything again), and the copy is nobody's
  Cloud.setCfg({lastPull: ""});
  s.cur = {slot: s.cur.slot}; s.parked = s.parked.filter(p => p.uid !== "?"); LocalOwner.write(s);
  S.companies = {}; S.data = {}; S.inbox = {}; S.docq = {};
  return true;
}
// There is no automatic sign-out (section D, 03-Oct-2026): the idle timer of earlier builds (30 minutes without a
// click, Settings 5-240) signed out every tab of the browser from a tab left in the background, and the person at
// the keyboard landed on the sign-in page at their next click without a word of why.

/* ---------- last sign-in: shown after signing in, so a sign-in you did not make stands out ---------- */
function deviceName(ua){
  ua = String(ua || "");
  const b = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "a browser";
  const o = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return b + (o ? " on " + o : "");
}
async function loadLastSignIn(){
  const s = Cloud.sess();
  if (!s || !s.user_id || !Cloud.st.firm) return;
  try {
    const rows = await Cloud.api("activity?select=at,detail&user_id=eq." + encodeURIComponent(s.user_id) + "&what=eq.signin&order=at.desc&limit=2");
    const prev = (rows || [])[1];
    S.lastSignIn = prev ? {at: prev.at, device: deviceName(prev.detail)} : null;
    if (prev) toast("Your last sign-in: " + fmtDateTime(prev.at) + ", " + S.lastSignIn.device + ". Not you? Change your password in Settings.");
  } catch (e){}
}
