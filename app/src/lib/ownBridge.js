// This person's OWN FinCom Bridge and their own Tally (next-tally-own-status, 13-Nov-2026; the owner: "Tally open" is only
// ever about the person's own Tally, never another login's or another computer's). The own-bridge rules of 03/05/09-Nov
// (they were in lib/tallySimple.js, which only the Tally page loads) in a small file of their own, loaded once at the
// app's start (parts/TallyIcon.jsx), so every page's Tally words come from the same answer: the top bar's icon, the old
// panel, tallyStatus (src/js/49), a client's words (lib/tallyState.js, lib/linkStatus.js) and the bell (src/js/63).
// window.FCOwn: {state: mineState, bridge: their own bridge or null, place: placeOf, has(company), icon()}. Before this file has
// arrived, and before this computer is looked at, nothing is said of anyone's Tally ("Not connected on this computer", grey).
// Reading and posting are not decided here (src/js/98 tallyServe, postTargetFor: unchanged).
import { coKey, tallyDevs, lastEntry, farLine } from "./tallyState.js";
import { soonDraw } from "./soonDraw.js";
import { TOO_OLD } from "./bridgeVer.js";

const shown = (n) => String(n || "").replace(/\s+/g, " ").trim();
const OWNKEY = () => ((typeof LocalOwner === "object" && LocalOwner && LocalOwner.P) || "tdsdesk:") + "ownbridge";
// (from lib/tallyConnect.js, which reads them from here: the one-click card's look and this one share them)
// next-tally-connectfix (04-Nov-2026): what this browser knows of THIS Windows login's own bridge, without asking it: the
// bridge a 2.5.3 look found in this login's session before (rememberOwn: its id, port and Windows user; each Windows
// login has its own browser profile), and the paired bridge's line in FinCom's cloud (its beat's Windows user and
// bridgePort). {id, user, ports}; empty when nothing is known
export function ownHint() {
  const out = { id: "", user: "", ports: [] }, add = (p) => { p = Number(p) || 0; if (p >= 1 && p <= 65535 && !out.ports.includes(p)) out.ports.push(p); };
  let m = null;
  try { m = JSON.parse(localStorage.getItem(OWNKEY()) || "null"); } catch (e) { m = null; }
  if (m && typeof m === "object") { out.id = String(m.id || ""); out.user = String(m.user || ""); add(m.port); }
  try {
    const c = (typeof Bridge === "object" && Bridge.cfg && Bridge.cfg()) || {};
    const id = out.id || (c.key ? String(c.bridgeId || "") : "");
    const r = id && typeof TCloud === "object" && TCloud.bridgesHeard ? TCloud.bridgesHeard().find((x) => x && x.id === id) : null;
    if (r) { out.id = out.id || id; out.user = out.user || String(r.user || ""); add(r.port); }
  } catch (e) { /* the cloud's list not read yet */ }
  return out;
}
// next-tally-connectfix (finding 4: on a shared server each port that answers is another login's bridge reading the
// computer's TCP table for its /ping): what this tab asked of 127.0.0.1. The look is one at a time (busy); the whole range
// 9100-9199 is asked at most once in this tab by itself, and again only on a person's ask (Connect this computer, I have
// opened it: full)
// next-tally-other-login (05-Nov-2026): gen, a new start (resetHere): a look begun before it never goes on to the range
// (refused: this browser's bridge holds a key FinCom's cloud does not know, as keyRefused last found: lib/tallyConnect.js)
export const HERE = { busy: null, busyFull: false, fullAt: 0, n: 0, gen: 0, refused: false };
// the last look's answer, when it found this login's bridge at this browser's address, in this start, a moment ago: every
// caller takes it (no port asked again)
export const baseNow = () => String((Bridge.cfg() || {}).url || "").replace(/\/+$/, "");
export const lastMine = () => { const L = HERE.last; return L && L.gen === HERE.gen && L.base === baseNow() && Date.now() - L.at < 5000 && L.h.mine ? L.h : null; };

export const NOT_MINE = "Not open in your Tally", AWAY = "Your FinCom Bridge is not connected now", NOT_SET = "Your FinCom Bridge is not set up.";
export const lc = (s) => String(s || "").trim().toLowerCase();
// "PC1\usera" and "usera" are the same login (one side may say no computer); two computers' are not
export const sameUser = (a, b) => { const x = lc(a), y = lc(b); if (!x || !y) return null; if (x.includes("\\") && y.includes("\\")) return x === y; return x.split("\\").pop() === y.split("\\").pop(); };
export const fresh = (at) => !!at && Date.now() - Date.parse(at) < 3 * 60000;
// every bridge on the firm's computers (revoked ones left out by tallyDevs): {dev, id, user, open, at, port, beat}
export function bridgesOf() {
  const out = [];
  tallyDevs().forEach((d) => {
    const info = d.info || {}, beat = info.beat || {}, br = info.bridges || {}, ids = Object.keys(br);
    ids.forEach((id) => {
      const b = br[id] || {}, user = b.user || (ids.length === 1 ? info.user || beat.windowsUser : "") || "";
      // the computer's beat is this bridge's when it is the only one there, the main one, or of the same Windows user
      const beatMine = ids.length === 1 || d.main_bridge === id || sameUser(beat.windowsUser, user) === true;
      const at = [b.at || "", beatMine ? beat.at || "" : ""].sort().pop();
      const open = Array.isArray(b.open) ? b.open : beatMine ? [].concat(beat.open || []) : [];
      // bridge 2.5.3: each Windows login's bridge has its own port of 9100..9199, said in its beat (bridgePort)
      const port = Number(b.bridgePort || (beatMine ? beat.bridgePort : 0)) || 0;
      out.push({ dev: d, id, user, open: open.map((n) => String((n && n.name) || n || "")).filter(Boolean), at, port, beat: beatMine ? beat : b,
        version: String(b.version || (beatMine ? beat.version : "") || ""), pc: String(b.computer || info.computer || beat.computer || "") });
    });
  });
  return out;
}
export const cfgOf = () => { try { return (typeof Bridge === "object" && Bridge.cfg && Bridge.cfg()) || {}; } catch (e) { return {}; } };

// ---------- bridge 2.5.3 (next-tally-samesession; the owner, 03-Nov-2026: one FinCom login for everyone on the shared
// server, each Windows login its own bridge): the browser finds its OWN Windows login's bridge by itself. /ping (nothing
// secret sent) on 127.0.0.1 at the firm's bridges' ports (their beats' bridgePort), 9103 and 9100..9110, all at once,
// short waits. The bridge says sameSession: true (this browser runs in its owner's Windows session), false (another
// session: never this user's), "unknown" (Windows did not say). 2.5.2 and older say nothing: as before.
// next-fix-probe-loop (03-Nov-2026; build mw0mxsrv-dd8f8d at review/: "Site is crashing.. not working properly", rolled
// back): drawing the page NEVER asks the network. The look was started from inside ownState(), i.e. from every drawing of
// the Tally page, and its answer drew the whole app again (render), so a drawing could start a look whose answer drew the
// page, which looked again (2-minute clock, a beat with another port) and drew again. Now: localBridges() only reads; the
// look runs once per tab (lookOnce, from the Tally page once its computers are read) and on an explicit ask (rescanLocal:
// Connect, I have opened it), one at a time; its answer draws the page only when it changed and the Tally page is shown.
export const LOCALB = { list: null, busy: false, at: 0, ports: "", sig: "", n: 0 };
const PROBE_MS = 900;
const isNew = (b) => !!b && Object.prototype.hasOwnProperty.call(b, "sameSession");
function portsToTry() {
  const ps = new Set([9103]);
  for (let p = 9100; p <= 9110; p++) ps.add(p);
  bridgesOf().forEach((b) => { if (b.port >= 9100 && b.port <= 9199) ps.add(b.port); });
  return [...ps].sort((a, b) => a - b);
}
// what the last look found (null: not looked yet); reads only, whoever calls it, as often as the page is drawn
export const localBridges = () => LOCALB.list;
const sigOf = (xs) => JSON.stringify(xs.map((x) => [Number(x.bridgePort || x.port) || 0, x.bridgeId || "", x.sameSession, x.windowsUser || "", x.version || ""]));
// one: a person's Allow while the browser may not look yet: one address (the browser's box needs one request); the whole
// range once it is allowed (onPerm)
function look(one) {
  if (typeof Bridge !== "object" || !Bridge.probe || (Bridge.blocked && Bridge.blocked())) { LOCALB.blocked = true; if (LOCALB.list === null) LOCALB.list = []; return; }
  LOCALB.blocked = false;
  if (LOCALB.busy) return;            // an ask while asking is that same look
  LOCALB.busy = true;
  const gen = ++LOCALB.n, ports = portsToTry(); LOCALB.ports = ports.join(",");
  // next-hang-watch: Chrome's own leave for a site to reach this computer's apps (Local Network Access; Chrome 142+): a
  // page that may not reach 127.0.0.1 finds no bridge, and says so in those words (bridgeSay)
  permOf().then((v) => { LOCALB.perm = v; }, () => {});
  // next-tally-table: the look never holds the page. Each /ping stops at PROBE_MS; whatever has not settled after 5 s (a
  // browser that holds a request to this computer while it asks the person) counts as nothing found, and the page says so
  setTimeout(() => { if (gen === LOCALB.n && LOCALB.busy) { LOCALB.busy = false; LOCALB.cut = true; if (LOCALB.list === null) { LOCALB.list = []; soonDraw(); } } }, 5000);
  // next-tally-other-login (05-Nov-2026): the remembered address first: this browser's address and this login's own bridge's
  // port; the firm's other ports only when neither answers as this login's bridge (sameSession true)
  const ask = (ps) => Promise.all(ps.map((p) => Promise.resolve().then(() => Bridge.probe(p, PROBE_MS)).catch(() => null)));
  const sure = (xs) => xs.some((x) => x && x.sameSession === true);
  // the one-click card's look in flight (lib/tallyConnect.js lookHere, the same remembered address first) is waited for
  // and its answers used: no port asked twice. A new start meanwhile (resetHere) or another address: asked again from
  // that address, never the other ports for the old one
  const g = HERE.gen, u0 = String(cfgOf().url || ""), asked = new Set();
  // (waited for at most a second: a card's look gone on to the range, or a Tally that never answers, never holds this one)
  const stage1 = Promise.race([Promise.resolve(HERE.busy || lastMine()).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 1000))]).then((h) => {
    if (HERE.gen !== g) return null;   // (a new start while waiting: asked again, from the new start)
    const had = h && !h.stale && h.gen === HERE.gen ? [].concat(h.all || []).filter(Boolean) : [];
    if (h && !h.stale && h.gen === HERE.gen) [].concat(h.asked || [], had.map((x) => Number(x.port) || 0)).forEach((p) => asked.add(p));
    if (sure(had)) return had;
    let hint = []; try { hint = ownHint().ports; } catch (e) { hint = []; }
    let first = [...new Set([Bridge.urlPort ? Bridge.urlPort(cfgOf().url || "") : 0].concat(hint))].filter((p) => p >= 1 && !asked.has(p));
    if (one) first = (first.length ? first : [9100]).slice(0, 1);
    first.forEach((p) => asked.add(p));
    return ask(first).then((ys) => had.concat(ys.filter(Boolean)));
  });
  // its answer is every caller's a moment later (HERE.last), and the card's look waits for it (HERE.lookP)
  const lp = HERE.lookP = stage1.then((xs) => { const m = (xs || []).find((x) => x && x.sameSession === true);
    if (m && HERE.gen === g) HERE.last = { at: Date.now(), gen: g, base: u0.replace(/\/+$/, ""), h: { mine: m, other: null, old: null, known: false, hint: { id: "", user: "", ports: [] }, all: xs, asked: [...asked], gen: g } }; }, () => {})
    .finally(() => { if (HERE.lookP === lp) HERE.lookP = null; });
  stage1.then(async (xs) => (!xs ? null : sure(xs) || one ? xs : HERE.gen !== g || String(cfgOf().url || "") !== u0 ? null : xs.concat(await ask(ports.filter((p) => !asked.has(p))))))
    .then((xs) => xs && xs.filter((x) => x && (x.bridge || x.version)), () => [])
    .then((list) => {
      if (gen !== LOCALB.n) return;    // (a look started over meanwhile: its answer counts, not this one)
      if (!list) { LOCALB.busy = false; look(); return; }
      fixRemembered(list, one ? [...asked] : ports);
      const sig = sigOf(list), changed = LOCALB.list === null || sig !== LOCALB.sig;
      Object.assign(LOCALB, { list, sig, at: Date.now(), busy: false, cut: false });
      // (a later task: never inside the drawing that asked; only when it changes what the Tally page or a picker shows)
      if (changed && typeof document === "object" && document.querySelector("[data-tally-icon]")) soonDraw();
    }, () => { LOCALB.busy = false; if (LOCALB.list === null) LOCALB.list = []; });
}
// next-tally-connectfix (finding 3; staging: after another login's bridge took this login's old port 9102, this browser's
// remembered bridge address pointed at that login's bridge until a full scan): the look found this login's own bridge
// (sameSession true) and the remembered address (Bridge.cfg().url) is another login's now, or silent on a port just asked:
// the own bridge's address is remembered instead, at once
function fixRemembered(list, ports) {
  try {
    const pk = localPick(list);
    if (!pk || !pk.sure || typeof Bridge !== "object" || !Bridge.setCfg) return;
    const norm = (u) => String(u || "").replace(/\/+$/, ""), u = norm(cfgOf().url), mineU = norm(pk.x.url || "http://127.0.0.1:" + Number(pk.x.bridgePort || pk.x.port));
    // (localhost and 127.0.0.1 at the same port are the same address: kept as saved)
    if (!mineU || u === mineU || (Bridge.localUrl && !Bridge.localUrl(u)) || (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u) && Bridge.urlPort(u) === Bridge.urlPort(mineU))) return;
    const at = list.find((x) => norm(x.url) === u), port = Bridge.urlPort ? Bridge.urlPort(u) : 0;
    const otherNow = at ? at.sameSession === false || (!!at.windowsUser && !!pk.x.windowsUser && sameUser(at.windowsUser, pk.x.windowsUser) === false) : ports.includes(port);
    if (otherNow) { Bridge.setCfg({ url: mineU }); Bridge.foundAt = 0; }
  } catch (e) { /* kept as it was */ }
}
// next-fix-steps-exact (03-Dec-2026; staging: the person allowed it in Chrome and the page still said "blocked"): the
// permission's change is followed (its status object's change event: Chrome's own advice), so Allow in the address bar's
// menu or in Site settings moves the steps on at once, without a reload or Check again. Chrome 145+ splits the leave in two:
// "loopback-network" (127.0.0.1, FinCom Bridge: Site settings "Apps on device") and "local-network" (other devices: "Local
// network"); 142-144 had one, "local-network-access", asked only where the first is unknown
function permOf() {
  try {
    if (typeof navigator !== "object" || !navigator.permissions || !navigator.permissions.query) return Promise.resolve("");
    const q = (name) => navigator.permissions.query({ name }).then((r) => { follow(r); return r.state; }, () => "");
    return q("loopback-network").then((a) => a || q("local-network-access"));
  } catch (e) { return Promise.resolve(""); }
}
// (one status object followed at a time: the newest look's)
function follow(r) {
  try {
    if (!r || typeof r.addEventListener !== "function" || LOCALB.permSt === r) return;
    if (LOCALB.permSt && LOCALB.permSt.removeEventListener) LOCALB.permSt.removeEventListener("change", onPerm);
    LOCALB.permSt = r; r.addEventListener("change", onPerm);
  } catch (e) { /* read again at the next look */ }
}
function onPerm() {
  const r = LOCALB.permSt, v = r ? String(r.state || "") : "", was = LOCALB.perm;
  LOCALB.perm = v;
  if (v === was) return;
  // (allowed now: looked again as a person's ask; refused now: the page says so)
  // (review: only when allowed; a permission reset to "ask" never starts a look by itself: the browser would ask unasked)
  // (fix round 2 of the check round, causes 2 / states 7: the answer of an earlier press (Connect this computer, Find
  // Tally) was given before the change: it goes with it, never left beside the new state's words)
  // (and the support card's own copy of the permission, lib/tallyConnect.js LNA, says the same at once)
  try { const OC = typeof window === "object" && window.FCOneClick && window.FCOneClick.OC; if (OC) Object.assign(OC, { c: null, f: null, g: null });
    const T = typeof window === "object" && window.FCTallyConnect; if (T && T.LNA && v) T.LNA.st = v; } catch (e) { /* none drawn */ }
  if (v === "granted") { HERE.last = null; LOCALB.busy = false; LOCALB.n++; look();
    // (and this browser's bridge asked again at once: its error from while it was blocked is not kept until the next poll)
    try { if (typeof Bridge === "object" && Bridge.st) { if (Bridge.st.error === Bridge.BLOCKED) Bridge.st = Object.assign({}, Bridge.st, { error: "" }); if (Bridge.on() && Bridge.refresh) Promise.resolve(Bridge.refresh(true)).catch(() => {}).then(soonDraw); } } catch (e) { /* drawn below */ } }
  // (review of round 4, 9: refused now: what was found here before cannot be reached any more, so the page's step and its
  // Allow line follow at once, not at the next look; this browser's bridge is asked again, which ends in the leave)
  else if (cannotLook()) { HERE.last = null; LOCALB.list = []; try { if (typeof Bridge === "object" && Bridge.on() && Bridge.refresh) Promise.resolve(Bridge.refresh(true)).catch(() => {}).then(soonDraw); } catch (e) { /* drawn below */ } }
  soonDraw();
}
// next-fix-local-allow: step 1's Allow (a person's press): a request to 127.0.0.1 now, which is what makes Chrome (142+)
// show its own "reach apps on this computer" question while the permission is "prompt"; its answer moves the steps on
// (onPerm); a browser that does not ask: the look's answer as for Check again. Review of round 0 (M1): one look at a time
// (the button waits while it looks), and still "prompt" 1.5 s after the press (the browser showed no box): noBox, and
// step 1 shows the steps to allow it by hand
export function askAllow() {
  if (LOCALB.busy) return;
  HERE.last = null; HERE.askAt = Date.now(); LOCALB.noBox = false; LOCALB.n++; look(LOCALB.perm !== "granted"); soonDraw();
  // (review of round 3, L3: a browser that fires no change event: "granted" read here starts the full look, as onPerm)
  setTimeout(() => { permOf().then((v) => { const was = LOCALB.perm; if (v) LOCALB.perm = v; if (v === "prompt") LOCALB.noBox = true;
    if (v === "granted" && was !== "granted") { HERE.last = null; LOCALB.busy = false; LOCALB.n++; look(); } soonDraw(); }, () => {}); }, 1500);
}
// once for this tab at its start (below), and once more the first time the Tally page or the icon's popover asks (a bridge
// started since the app was opened is found there without Check again)
export const lookOnce = () => { if (!LOCALB.n || !LOCALB.page) look(); LOCALB.page = 1; };
// Connect / I have opened it: asked again now
// next-tally-connectfix (finding 4): and the one-click card's look of the whole range 9100-9199 (lib/tallyConnect.js
// lookHere, otherwise once a tab) asked again with it
export const rescanLocal = () => { HERE.again = true; HERE.askAt = Date.now(); HERE.last = null; look(); };   // (a person's ask: never a moment-old answer)
// the firm's bridge (bridgesOf) a local /ping answer is: its id (given with "yours"), its port, else its Windows user
function cloudOf(x, all) {
  return (x.bridgeId && all.find((b) => b.id === x.bridgeId)) || (Number(x.bridgePort || x.port) && all.find((b) => b.port && b.port === Number(x.bridgePort || x.port)))
    || (x.windowsUser && all.find((b) => sameUser(b.user, x.windowsUser) === true)) || null;
}
// the local answer that is this firm's bridge b (or null)
function localOf(b, list) {
  return (list || []).find((x) => (x.bridgeId && x.bridgeId === b.id) || (b.port && Number(x.bridgePort || x.port) === b.port) || (x.windowsUser && sameUser(b.user, x.windowsUser) === true)) || null;
}
// this browser's own bridge among the local answers: {x, sure} | null
export function localPick(list) {
  const xs = list || [], t = xs.filter((x) => x.sameSession === true);
  if (t.length) return { x: t[0], sure: true };
  if (xs.length === 1 && xs[0].sameSession === "unknown") return { x: xs[0], sure: false };
  return null;
}
// next-hang-watch (04-Nov-2026; the owner, in one Windows login of the shared server: "while tally is open still system is not
// recognising the tally"): the own bridge a 2.5.3 look found (sameSession true) is remembered in this browser. Each Windows
// login has its own browser profile, so its own storage: when a later look finds nothing (the bridge stopped, or the
// browser did not let the page reach 127.0.0.1), the page still knows which bridge is this login's and shows its beat
// from FinCom's cloud, saying so (ownState: from "beat", how "remembered")
function rememberOwn(x) {
  try { const v = JSON.stringify({ id: x.bridgeId || "", port: Number(x.bridgePort || x.port) || 0, user: x.windowsUser || "" });
    if (localStorage.getItem(OWNKEY()) !== v) localStorage.setItem(OWNKEY(), v); } catch (e) { /* storage blocked: looked for each time */ }
}
export function rememberedOwn() { try { const v = JSON.parse(localStorage.getItem(OWNKEY()) || "null"); return v && (v.id || v.port) ? v : null; } catch (e) { return null; } }
// next-fix-local-allow (04-Dec-2026; staging, a shared server: this login's bridge beat every 30 s with its Tally open and
// the page said "Not connected yet: step 1 of 6", the browser not let in to 127.0.0.1). Bridge 2.5.16 forgets this browser's
// key at sign-out (src/js/43); Bridge.forget keeps which bridge it was, for this FinCom user only (LocalOwner.P keptbridge:
// {id, url, at, uid}; a firm key, put aside with the copy for another sign-in; Settings › bridgeOff clears it). Review of
// round 0 (H1, H2, L1, M3): nothing ties it to this Windows login, so it is NEVER this browser's own bridge (ownBridge):
// no "Open", no chips, no posting rank, no Tally sign; only words that say what it is (ownState kept, connectSteps), and
// only while the browser may not look on 127.0.0.1 (a browser that can look and finds nothing: the record means nothing)
const KEPTKEY = () => ((typeof LocalOwner === "object" && LocalOwner && LocalOwner.P) || "tdsdesk:") + "keptbridge";
const curUid = () => { try { return String((LocalOwner.sessUid && LocalOwner.sessUid()) || (LocalOwner.cur && LocalOwner.cur().uid) || ""); } catch (e) { return ""; } };
export const cannotLook = () => LOCALB.perm === "denied" || askable();
export function keptOwn() {
  if (cfgOf().key || !cannotLook()) return null;
  let m = null; try { m = JSON.parse(localStorage.getItem(KEPTKEY()) || "null"); } catch (e) { m = null; }
  if (!m || !m.id || String(m.uid || "") !== curUid()) return null;
  const k = bridgesOf().find((b) => b.id === m.id), kp = typeof Bridge === "object" && Bridge.urlPort ? Bridge.urlPort(m.url || "") : 0, x = k && localOf(k, localBridges());
  return k && !(x && x.sameSession === false) && (!k.port || !kp || k.port === kp) ? Object.assign({ how: "kept", keptAt: String(m.at || "") }, k) : null;
}
// review of round 3 (2, 3): the kept record of this FinCom user alone, whether or not FinCom's cloud lists its bridge: a
// fact of this browser that the bridge was installed here (step 1: no Download while the browser may not look)
export function keptRec() {
  if (cfgOf().key || !cannotLook()) return null;
  let m = null; try { m = JSON.parse(localStorage.getItem(KEPTKEY()) || "null"); } catch (e) { m = null; }
  return m && m.id && String(m.uid || "") === curUid() ? m : null;
}
// review of round 4 (the root of verify:causes:r2 1-4 and verify:states:r2 5-7): THE one decision of "only the browser's
// leave is missing", for every surface (Bridge.leaveOff asks it: the Tally page's step 1, the client's Tally sign, the top
// Tally sign and its panel, the Post to Tally line, every press that goes to the bridge, the support page).
//   known()    this browser's own facts that FinCom Bridge is installed here: a key held, its own bridge found here before
//              (rememberedOwn), a bridge kept from before sign-out (keptRec), or FinCom's cloud's own / kept bridge;
//              whether or not FinCom's cloud lists it; or (review of round 5) a bridge of the firm heard now: installed,
//              as step 1 said since round 0. It decides step 1's Download line alone, never blocked()
//   blocked()  the browser may not look on 127.0.0.1 (denied, or "prompt" on a public site) and nothing answers here
//              (fix round 2: on "prompt", only with this browser's own fact of a bridge here, ownKnown below).
//              Review of round 5 (states 2): whatever this browser knows; nothing can be known until Allow is pressed, so
//              the page leads with Allow and every surface says that one cause (known() only drops step 1's Download)
export function known() {
  try {
    if ((typeof Bridge === "object" && Bridge.on && Bridge.on()) || rememberedOwn() || keptRec() || bridgesOf().some((x) => fresh(x.at))) return true;
    const o = mineState(); return !!(o.own || o.kept);
  } catch (e) { return false; }
}
// fix round 2 of the check round (regression 8): "prompt" is the leave only when this browser has its OWN fact of a bridge
// here (a key, found here before, kept from before sign-out, FinCom's cloud's own one); a laptop with none keeps what
// FinCom's cloud knows of the firm's bridges elsewhere (silent, Tally closed), as on base. A bridge of the firm heard now
// is not this browser's fact (it decides step 1's Download line only, known above)
export function ownKnown() {
  try {
    if ((typeof Bridge === "object" && Bridge.on && Bridge.on()) || rememberedOwn() || keptRec()) return true;
    const o = mineState(); return !!(o.own || o.kept);
  } catch (e) { return false; }
}
// fix round 1 of the check run (causes 1, regression 2): "denied" as "prompt": the leave only with this browser's own fact
// of a bridge here; a laptop with none keeps FinCom's cloud's facts and actions, as on base (its Tally page's step 1 still
// says the leave: base's step)
export function blocked() {
  try { return cannotLook() && !(typeof Bridge === "object" && Bridge.up && Bridge.up()) && ownKnown(); } catch (e) { return false; }
}
// (the same own facts without asking ownState: bridgeSay and placeOf run inside it)
const ownFact = () => !!(cfgOf().key || rememberedOwn() || keptRec());
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayW = (t) => { const d = new Date(t); return isNaN(d) ? "" : String(d.getDate()).padStart(2, "0") + "-" + MON[d.getMonth()] + "-" + d.getFullYear(); };
const timeW = (t) => { const d = new Date(t); return isNaN(d) ? "" : dayW(t) + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
// the kept bridge's words (step 1, and its Tally sign): what it is, what FinCom's cloud hears of it, and the one thing to do
export function keptWords(k, ask) {
  const on = dayW(k.keptAt), names = [].concat(k.names || []);
  const heard = k.heard ? "FinCom’s cloud hears it: " + (names.length ? "Tally open · " + names.join(", ") : k.up ? "Tally open, no company open in it" : "Tally not open") + "."
    : k.heardAt ? "FinCom’s cloud has not heard from it since " + timeW(k.heardAt) + "." : "";
  return ["FinCom Bridge on this computer was last connected from this browser" + (on ? " on " + on : "") + ".", heard,
    ask ? "To confirm it is yours, press Allow, then choose Allow in the box the browser shows." : "Allow this site to reach apps on this computer to confirm it is yours."].filter(Boolean).join(" ");
}
// next-tally-other-login (05-Nov-2026): a bridge older than 2.5.3 cannot tell whose Tally it reads (no sameSession; 2.5.1
// takes every Tally for Windows session 0's), so on a computer where another Windows login has a bridge of the firm its
// companies are never this login's: the page says it is old (bridgeSay), with the Download
export const day = (at) => !!at && Date.now() - Date.parse(at) < 864e5;
const shared = (b, all) => !!b.pc && all.some((x) => x !== b && day(x.at) && lc(x.pc) === lc(b.pc) && sameUser(x.user, b.user) === false);
const unproven = (b, all) => !!b && (!b.version || vk(b.version) < vk(NEED_V)) && shared(b, all);
export function ownBridge() {
  const all = bridgesOf();
  const b = ownBridgeAny(all);
  return b && !b.local && unproven(b, all) ? null : b;
}
function ownBridgeAny(all) {
  const c = cfgOf(), list = localBridges() || [];
  // (0) bridge 2.5.3: the local bridge in this browser's own Windows session (beats the pairing and the member link)
  const pk = localPick(list);
  if (pk) {
    if (pk.sure) rememberOwn(pk.x);
    const b = cloudOf(pk.x, all);
    const base = b || { dev: null, id: pk.x.bridgeId || "", user: pk.x.windowsUser || "", open: [], at: "", port: Number(pk.x.bridgePort || pk.x.port) || 0, beat: {} };
    return Object.assign({}, base, { how: pk.sure ? "found" : "unsure", local: pk.x });
  }
  // a bridge saying sameSession false is never this user's
  const notMine = (b) => { const x = localOf(b, list); return !!x && x.sameSession === false; };
  // (0b) the bridge found here before (rememberOwn), while no local bridge says it is this session's
  const m = rememberedOwn();
  const rb = m ? all.find((b) => (m.id && b.id === m.id) || (!m.id && m.port && b.port === m.port && sameUser(b.user, m.user) !== false)) : null;
  if (rb && !notMine(rb)) return Object.assign({ how: "remembered" }, rb);
  // (a) paired in this browser
  const a = c.key && c.bridgeId ? all.find((b) => b.id === c.bridgeId) : null;
  if (a && !notMine(a)) return Object.assign({ how: "paired" }, a);
  // (b) linked to the signed-in member: only when no 2.5.3 bridge answers here (the owner's laptop; older bridges: as before)
  if (list.some(isNew)) return null;
  const me = typeof TCloud === "object" && TCloud.me ? TCloud.me() : "";
  const l = me && ((typeof TCloud === "object" && TCloud.pane && TCloud.pane.links) || []).find((x) => x && x.user_id === me && x.bridge_id);
  const b = l ? all.find((x) => x.id === l.bridge_id && (!l.device_id || x.dev.id === l.device_id)) : null;
  // next-tally-other-login (staging, 05-Nov-2026: one FinCom login for every Windows login, linked to one login's bridge;
  // a browser in another login that did not find its own bridge showed that login's Tally): never on a computer where
  // another Windows login has a bridge of the firm (the link names one login of many); a laptop keeps it
  const pl = placeOf();
  return b && !notMine(b) && pl !== "unknown" && !(pl === "pc" && shared(b, all)) ? Object.assign({ how: "linked" }, b) : null;
}
// what this browser's look on 127.0.0.1 says when it found no bridge of this Windows login (null when it found one, or has
// not looked yet): an older bridge that is this Windows user's (2.5.2 and older say nothing of the session, so FinCom can't
// tell which login's Tally it serves) | none of this login's answering (other logins' bridges did) | nothing answered at all
export const NEED_V = TOO_OLD;   // (lib/bridgeVer.js: the one rule, with the page's "Too old to work")
// the newest FinCom Bridge (this site's latest.json, as the Tally page reads it; lib/connectSteps.js keeps it), named
// when a bridge here is too old
export const BRIDGE = { latest: "2.5.4" };
// next-fix-steps-exact: the labels Chrome shows (chromium components/site_settings_strings.grdp: loopback-network is
// "Apps on device", local-network is "Local network"; before Chrome 145 one "Local network access"). Allowing "Local network"
// alone does not let the page reach FinCom Bridge on 127.0.0.1
export const BLOCKED = "Allow this site to reach apps on this computer: click the icon left of the address › Site settings › Apps on device › Allow (not “Local network”; older Chrome calls it Local network access). Until then this browser cannot reach FinCom Bridge on this computer.";
const pubPage = () => { try { return !/^(localhost|127\.|\[::1\]$)/.test(location.hostname); } catch (e) { return false; } };
const askable = () => LOCALB.perm === "prompt" && (LOCALB.pubPage != null ? !!LOCALB.pubPage : pubPage());
export const ASK = "Let this browser reach FinCom Bridge on this computer: press Allow, then choose Allow in the box the browser shows (only on the computer where TallyPrime runs).";
export function bridgeSay(list0) {
  const list = list0 === undefined ? localBridges() : list0;
  if (!list || localPick(list)) return null;
  // next-tally-connectfix (audit item 8): the browser's leave to reach this computer refused: that, never "not running"
  if (LOCALB.perm === "denied") return { kind: "blocked", words: BLOCKED };
  const old = list.find((x) => !isNew(x) && x.yours !== false);
  if (old) return { kind: "old", version: String(old.version || ""), words: "Your FinCom Bridge is old (" + (old.version || "before " + NEED_V) + "). Install " + BRIDGE.latest + " to connect this login’s Tally." };
  if (!list.length && LOCALB.perm === "denied") return { kind: "blocked", words: BLOCKED };
  // next-fix-local-allow: the browser has not let the page in yet (Chrome 142+ "prompt", on a site that is not itself on
  // this computer: Chrome asks before such a site reaches 127.0.0.1): step 1's Allow asks it (LOCALB.pubPage: tests)
  // (fix round 1 of the check run, states 3 / regression 1: only with this browser's own fact of a bridge here; a laptop
  // with none: base's words and its laptop page, with the Download)
  if (!list.length && askable() && ownFact()) return { kind: "ask", words: ASK };
  return { kind: list.length ? "notrunning" : "nothing", words: "FinCom Bridge is not running on this computer: start it, or install it." +
    (list.length ? "" : " If it is running, choose Allow when the browser asks to let this site reach apps on this computer.") };
}
// (c) the bridge answering this browser, when it is the own bridge (else null)
function hereIfOwn(own) {
  try {
    if (typeof Bridge !== "object" || Bridge.blocked() || !Bridge.on()) return null;
    const st = Bridge.st || {};
    if (st.state !== "ok") return null;
    // found by its session (2.5.3): the bridge this browser reads is it when it is at its address
    if (own.local) { const p = Bridge.urlPort ? Bridge.urlPort(cfgOf().url || "") : 0; return p && p === Number(own.local.port) && st.sameSession !== false ? st : null; }
    const u = sameUser(st.user, own.user), id = !!cfgOf().bridgeId && cfgOf().bridgeId === own.id;
    return u === true || (u === null && id) ? st : null;
  } catch (e) { return null; }
}
// bridge 2.5.3's plain reasons: why none of this user's Tallys answers (tallyWhy, each port's reason), and Tally's
// connection switched on (tallyConnectSay)
function whyOf(src) {
  const s = src || {}, why = shown(s.tallyWhy), say = shown(s.tallyConnectSay);
  let words = "";
  if (why) {
    if (/^no tally running/i.test(why)) words = "Tally is not open in your Windows login.";
    else {
      const per = [...new Set([].concat(s.ports || s.sessions || []).filter((p) => p && (p.reason || p.error) && lc(p.reason || "") === lc(why))
        .map((p) => shown(p.error && lc(p.error).startsWith(lc(p.reason || why)) ? p.error : p.reason || p.error)).filter(Boolean))];
      words = "Tally is open but FinCom can’t use it: " + (per.length ? per.join("; ") : why);
    }
  }
  return { why: words, say };
}
// next-tally-other-login: this login's own Tally open with no company loaded: said plainly (never another login's company)
export const NO_CO = "Tally is open, but no company is open in it. Open your company in TallyPrime: it shows here within a minute.";
// bridge 2.5.8 (asks again within 30 s while Tally names no company): step 4's help when it stays
export const NO_CO_HELP = "If the company is already open and this stays more than a minute: in TallyPrime press Alt+F3, then F3 to make sure it is loaded (enter its password or TallyVault if asked), then press Check again.";
const noCo = (o, up) => (up && !o.names.size && !o.why ? Object.assign(o, { noCo: true, why: NO_CO }) : o);
// the final review of next-fix-linkedguid: ONE rule with the bridge's reads and postings (bridge-go linkguid.go
// tallyToPost over ownersUntold): a Tally Windows says is this user's; one whose owner Windows cannot tell only while it
// tells the owner of no Tally in the list (a plain PC: as before); another user's never
export const ownRule = (list) => { const told = [].concat(list || []).some((x) => x && typeof x.mine === "boolean"); return (x) => !!x && (x.mine === true || (typeof x.mine !== "boolean" && !told)); };
const ruleOf = (st) => ownRule((st.sessions || []).length ? st.sessions : st.open);
// the companies open in this login's own Tally, by the bridge's /status (each with its Tally's mine)
export const hereNames = (st) => { const r = ruleOf(st); return new Map([].concat(st.open || []).filter((x) => x && x.name && r(x)).map((x) => [coKey(x.name), String(x.name)])); };
// the companies open only in a Tally whose owner Windows cannot tell, left out by the rule: coKey -> its ports (the
// /status sessions that answered now; else the beat's openElsewhere, the bridge's own words)
export function untoldOf(st) {
  const out = new Map(), add = (n, p) => { const k = coKey(n), l = out.get(k) || []; if (!l.includes(String(p))) l.push(String(p)); out.set(k, l); };
  const ss = [].concat(st.sessions || []), r = ruleOf(st);
  if (ss.length) ss.forEach((x) => { if (x && x.ok && !x.skipped && typeof x.mine !== "boolean" && !r(x)) [].concat(x.companies || []).forEach((c) => c && c.name && add(c.name, x.port)); });
  else [].concat((st.beat || {}).companies || []).forEach((c) => { const e = c && c.openElsewhere; if (e && e.why === "owner unknown" && Number(e.port) > 0) add(c.name, Number(e.port)); });
  const mine = hereNames(st); mine.forEach((_, k) => out.delete(k));
  return out;
}
// the beat's companies open only in a Tally the bridge's rule leaves out (openElsewhere): never this user's own
const elsewhereB = (b) => new Set([].concat((b || {}).companies || []).filter((c) => c && c.name && c.open === false && c.openElsewhere).map((c) => coKey(c.name)));
export const untoldWords = (ports) => "Tally on port " + [].concat(ports || []).join(", ") + " has it open, but Windows cannot tell whose Tally that is (it may be running as administrator), so nothing is sent to it; run Tally normally as your own Windows user";
// this login's own Tally answers: its bridge's own sessions (another user's never), else (an older answer) Tally up
const upHere = (st) => { const r = ruleOf(st), s = [].concat(st.sessions || []).filter((x) => x && !x.skipped && r(x)); return (st.sessions || []).length ? s.some((x) => x.ok) : !!st.tallyUp; };
// (the beat's ports say owner "unknown" when Windows cannot tell; another user's are skipped: the same rule as upHere)
export const upBeat = (b) => { const p = [].concat(b.ports || []).filter(Boolean).map((x) => Object.assign({}, x, { mine: x.owner === "unknown" ? null : !x.skipped })), r = ownRule(p); return p.length ? p.some((x) => x.ok && !x.skipped && r(x)) : b.tally === true || b.tallyState === "open"; };
// where this browser is: "pc" a Tally computer (a bridge answers here, one is paired here, or this login's own bridge was
// found here before: rememberedOwn, next-tally-own-status), "laptop" (the look found
// none), "unknown" (not looked yet, the look cut at 5 s, or the browser does not let the page reach this computer)
export function placeOf() {
  if (cfgOf().key || (LOCALB.list || []).length || rememberedOwn()) return "pc";
  // (next-fix-local-allow: "prompt" on a public site: the browser has not let the look reach this computer yet either)
  return LOCALB.list === null || LOCALB.cut || LOCALB.blocked || LOCALB.perm === "denied" || (askable() && ownFact()) ? "unknown" : "laptop";
}
export const onTallyPc = () => placeOf() === "pc";
// (words only: never names for "Open", never this login's)
const keptOf = (k) => { const eb = elsewhereB(k.beat); return { id: k.id, keptAt: k.keptAt, heard: fresh(k.at), heardAt: k.at, up: upBeat(k.beat || {}), names: k.open.filter((n) => !eb.has(coKey(n))) }; };
export function ownState() {
  const list = localBridges();
  // the first look on this computer not done yet (at most a second)
  if (list === null && LOCALB.busy) return { state: "checking" };
  const own = ownBridge(), say = bridgeSay(list);
  if (!own) { const k = keptOwn(); return k ? { state: "none", say, kept: keptOf(k) } : { state: "none", say }; }
  const st = hereIfOwn(own), unsure = own.how === "unsure";
  // (another Windows user's Tally on this computer, when the bridge says so, is not this user's)
  const by = (ns) => new Map(ns.filter(Boolean).map((n) => [coKey(n), String(n)]));
  // audit 22-Nov-2026 (tally-pages 1): the bridge answers here, but FinCom's cloud refuses its key or has not heard its
  // heartbeat for over 3 minutes: said (cloud), never a plain "Connected" (nothing it reads reaches FinCom, and postings
  // queued on other computers never come to it)
  if (st) return noCo(Object.assign({ state: "ok", from: "here", own, unsure, names: hereNames(st), untold: untoldOf(st), cloud: cloudOff(st.beat, 0, fresh(own.at)), since: (st.beat || {}).missedSince || "" }, whyOf(st.tallyWhy != null ? st : own.beat)), upHere(st));
  const eb = elsewhereB(own.beat);   // (the beat's companies open only in a Tally the rule leaves out: worked out once)
  // (next-fix-local-allow: a bridge paired or found here that the browser may not reach: "blocked"; review of round 1: one
  // test for that everywhere, cannotLook (denied, or "prompt" on a public site, as Bridge.cut) with nothing answering here:
  // bridgeSay "blocked" or "ask")
  const far = (own.how === "remembered" || own.how === "paired") && say && (say.kind === "blocked" || say.kind === "ask") ? "blocked" : own.how === "remembered" && !!say ? "far" : false;
  if (fresh(own.at)) return noCo(Object.assign({ state: "ok", from: "beat", own, unsure, names: by(own.open.filter((n) => !eb.has(coKey(n)))), untold: untoldOf({ beat: own.beat || {} }), far }, whyOf(own.beat)),
    upBeat(own.beat || {}));
  // this browser holds the own bridge's key, its first answer not read yet
  const c = cfgOf(), b = typeof Bridge === "object" ? Bridge.st || {} : {};
  if (!own.local && c.key && c.bridgeId === own.id && b.state === "off" && !b.error) return { state: "checking", own };
  // audit 22-Nov-2026 (tally-pages 2): this login's bridge answers here, but this browser holds no key for it yet: it
  // is running, only not connected to this browser (the code box), never "not running"
  return { state: "away", own, unsure, say, unpaired: !!own.local && typeof Bridge === "object" && !Bridge.on() };
}
// audit 22-Nov-2026 (tally-pages 4): the whole range (100 ports; on a shared server each other login's bridge reads its
// TCP table for each /ping) was asked every 30 s for as long as the panel (parts/TallyFirstLink.jsx) stayed open. Now every 30 s for the first 2
// minutes of the watch (or of a person's Check again: HERE.askAt), every 2 minutes until 10 minutes, then no more by
// itself; the light look (this browser's address and this login's own port) goes on every 5 s, and nothing while the
// tab is hidden
export function fullDue(now, from, fullAt) {
  const age = now - (from || now), gap = now - (fullAt || 0);
  return age < 120000 ? gap > 30000 : age < 600000 ? gap > 120000 : false;
}
// ux wave 1 (the first-time audit: failed requests to 127.0.0.1:9100-9199 every few seconds on a computer where no FinCom
// Bridge was ever installed): until a bridge has answered once in this browser (Bridge.everSeen, src/js/24: kept in this
// browser, or a key held), the watch looks when the Tally page opens and for 2 minutes after it, or after a person's ask
// (Check again, Connect, Download FinCom Bridge: HERE.askAt), the whole range only once at each of those; then at most
// every 5 minutes. Once a bridge has answered here: as before (fullDue)
export const QUIET_MS = 300000, QUIET_WINDOW = 120000;
export const neverSeen = () => typeof Bridge === "object" && typeof Bridge.everSeen === "function" && !Bridge.everSeen();
// skip this look? from: when the page opened or a person asked; last: the last look
export function quietSkip(now, from, last) { return neverSeen() && now - (from || now) > QUIET_WINDOW && now - (last || 0) < QUIET_MS; }
// the whole range now? (never seen: once at each start, then with the 5-minute look)
export function quietFull(now, from, fullAt) { return (fullAt || 0) < (from || 0) || now - (fullAt || 0) >= QUIET_MS; }
// Download FinCom Bridge pressed anywhere: a person's ask (they are installing it now)
if (typeof document === "object") document.addEventListener("click", (e) => { try { const a = e.target && e.target.closest && e.target.closest("a[download], [data-tsm-download], [data-tpg-download], [data-bridge-download]"); if (a && /bridge/i.test((a.getAttribute("download") || "") + (a.getAttribute("href") || "") + a.textContent)) HERE.askAt = Date.now(); } catch (x) { /* only a hint */ } }, true);
// FinCom's cloud and this browser's bridge: "refused" (its key not known: keyRefused), "nobeat" (its heartbeat not heard
// for over 3 minutes, by the bridge's own /status beat), else ""
export function cloudOff(beat, now, heard) {
  const b = beat || {}, since = Date.parse(b.missedSince || ""), last = Date.parse(b.last || "");
  // (a refusal found before is over once FinCom answers the bridge's heartbeat again, or FinCom's cloud has heard the
  // bridge in the last 3 minutes (heard): a new key taken meanwhile)
  if (HERE.refused === true && !heard && !(b.on && last && !b.missedSince && (now || Date.now()) - last < 120000)) return "refused";
  return b.on && since && (now || Date.now()) - since > 3 * 60000 ? "nobeat" : "";
}
// the company's Tally status (tallyHereNow): the same "refusal is over" checks as the icon (re-review 22-Nov-2026)
function refusedNow() {
  if (HERE.refused !== true) return false;
  let heard = false; try { const o = ownBridge(); heard = !!o && fresh(o.at); } catch (e) { heard = false; }
  return cloudOff(((typeof Bridge === "object" && Bridge.st) || {}).beat, 0, heard) === "refused";
}
// "yes" | "no" | "checking" | "away" | "none" for a company (own: ownState(), read once for the whole table)
const LOCAL_IX = new WeakMap();
export function localOpen(company, own) {
  const o = own || ownState();
  if (o.state !== "ok") return o.state;
  const k = coKey(company);
  if (o.names.has(k)) return "yes";
  // next-fix-freezes-6: the same state's names asked again (the table's every company): LinkRec.sameIn, the names worked
  // out once (98-link-record.js sameIndex); the first ask of a state as before
  const ix = LOCAL_IX.get(o.names), vals = () => [...o.names.values()];
  if (ix === undefined || !globalThis.LinkRec) { LOCAL_IX.set(o.names, null); return vals().some((n) => !!(globalThis.LinkRec && LinkRec.same(n, company))) ? "yes" : "no"; }
  if (!ix || ix.size !== o.names.size) LOCAL_IX.set(o.names, Object.assign(LinkRec.sameIndex(vals()), { size: o.names.size }));
  return LinkRec.sameIn(LOCAL_IX.get(o.names), company) ? "yes" : "no";
}
export const vk = (v) => String(v || "").split(".").map((n) => String(Number(n) || 0).padStart(3, "0")).join(".");

// ---------- every page's words (next-tally-own-status)
// this person's own state for those words: ownState(), but a bridge they are only linked to as a member (how "linked":
// an office bridge seen from a computer with none) is not their own Tally (the owner's decision 2: grey, never another's)
// (asked for every client, company and line a page shows: worked out once for the task that asks, afresh in the next)
let KEPT = null;
export function mineState() {
  if (KEPT) return KEPT;
  // (an error in the rules: "Not connected on this computer", never a "Checking" that stays)
  let o; try { o = ownState(); } catch (e) { o = { state: "none" }; }
  KEPT = o.own && o.own.how === "linked" ? { state: "none" } : o;
  setTimeout(() => { KEPT = null; }, 0);
  return KEPT;
}
const mineBridge = () => { const o = mineState(); return o.own || null; };
// a company open in this person's own Tally now
export const has = (company) => { try { return localOpen(company, mineState()) === "yes"; } catch (e) { return false; } };
// the top bar's icon on the firm's pages, from this person's own bridge only: {icon, word, line}
//   green  Connected: a company is open in their own Tally        amber  their bridge answers, Tally closed or no company
//   grey   their bridge is not connected now · No Tally on this computer (no bridge of theirs: never another's) · Checking
export const NO_TALLY = "No Tally on this computer", NOT_HERE = "Not connected on this computer";
export const UNPAIRED = "FinCom Bridge is running on this computer. Connect this browser to it: type the 6-digit code it shows (right-click the FinCom icon near the clock → Connect FinCom on this computer…).";
export const CLOUD_OFF = {
  refused: "FinCom Bridge runs here, but FinCom’s cloud does not accept its computer key any more (for example after the firm’s data was reset), so nothing it reads reaches FinCom. Press Connect this computer: FinCom gives it a new key.",
  nobeat: "FinCom Bridge runs here, but FinCom’s cloud has not heard from it for over 3 minutes, so what it reads does not reach FinCom and postings from other computers do not come to it. Check this computer’s internet; if it stays, press Connect this computer.",
};
// next-fix-tally-mine-1229 (the owner: "if monu has opened fincom and tally and connected it then it should show green ..
// if zeeshan has opened fincom but he has not opened tally then it should show red"): this person's own bridge known
// and their Tally not open, or their bridge not heard: red (was amber / grey); Tally open with no company: amber
export const NOT_OPEN = "Tally is not open in your Windows login.";
export function icon() {
  const o = mineState();
  if (o.state === "ok" && o.cloud) return { icon: "needs", word: "Needs you", line: CLOUD_OFF[o.cloud] };   // (FinCom does not hear it: not connected)
  if (o.state === "away" && o.unpaired) return { icon: "needs", word: "Not connected", line: UNPAIRED };
  if (o.state === "ok") return o.names.size ? { icon: "linked", word: "Connected", line: "Connected to Tally" }
    : o.noCo ? { icon: "waiting", word: "Waiting for Tally", line: "Open a company in your Tally." } : notUp(o);
  if (o.state === "away") return { icon: "needs", word: "Not connected", line: AWAY + "." };
  return noOwn(o);
}
// their Tally not answering FinCom: not open, or open and not usable (the bridge's reason, with its ports, is on the Tally
// page: never a port on the sign)
export const UNUSABLE = "Tally is open but FinCom can’t use it. The Tally page says why.";
const notUp = (o) => (/^Tally is open but/.test(o.why || "") ? { icon: "needs", word: "Needs you", line: UNUSABLE } : { icon: "needs", word: "Tally not open", line: NOT_OPEN });
// a client's sign from this person's own Tally (null: no own bridge known here, or FinCom's cloud does not hear it: the
// client's own words as before): open in their Tally green; their Tally open, this company not: the top bar's sign
// (icon()) with the line to open it; else red
export function forCo(company) {
  const o = mineState();
  if (!o.own || (o.state !== "ok" && o.state !== "away") || (o.state === "ok" && o.cloud)) return null;
  // (a bridge that cannot tell whose Windows session asks, how "unsure", on a computer other logins' bridges share: never
  // green for a client: review 1; a plain PC as before)
  if (o.state === "ok" && localOpen(company, o) === "yes") return o.unsure && shared(o.own, bridgesOf()) ? { icon: "waiting", word: "Waiting for Tally", line: "FinCom can’t tell whether this Tally is in your Windows login: open it in your own login’s Tally." } : { icon: "linked", word: "Linked", line: "Connected to Tally" };
  // (the owner, 30-Dec-2026: "why orange if it is connected.. check above is green and below it is not connected"): the
  // sign's colour is this person's connection, the top bar's on every page (icon()); the company not open is its line only
  if (o.state === "ok" && (o.names.size || o.noCo)) return Object.assign({}, icon(), { notOpen: true, line: (o.names.size ? "Your Tally is connected. " : "") + "Open " + company + " in your Tally to read or post." });
  return icon();
}
function noOwn(o) {
  // (this computer not looked at yet: "Not connected on this computer", not "no Tally" yet; "Checking" only while it looks)
  // (review of round 1, L1: the browser not let in, or a bridge kept from before sign-out: not "No Tally", which step 1 belies)
  return o.state === "checking" ? { icon: "none", word: "Checking", line: "Checking your Tally…" } : { icon: "none", word: LOCALB.list !== null && !o.kept && !blocked() ? NO_TALLY : NOT_HERE, line: "" };
}
// next-fix-local-allow: a client's Tally sign (src/js/49 tallyHereNow) when this browser does not reach its own bridge on
// 127.0.0.1 but FinCom's cloud heard it in the last 3 minutes: the bridge's own beat, never "Bridge stopped"; null otherwise
export function hereCloud(co, want) {
  const o = mineState();
  // (a bridge kept from before sign-out: never "Tally ready", only what it is: review of round 0, H1)
  if (o.state === "none" && o.kept) return { code: "none", level: "idle", label: "Tally not confirmed", short: "Not confirmed", hint: keptWords(o.kept, o.say && o.say.kind === "ask"), next: [{ act: "tallyGuide", label: "Tally page" }] };
  // (a browser holding the bridge's key whose look is allowed: "Bridge stopped" stays its own words, as before)
  // (review of round 3, L5: only while the browser may not look; a browser that may look keeps base's words)
  if (o.state !== "ok" || o.from !== "beat" || !o.own || (o.far !== "blocked" && (!cannotLook() || (typeof Bridge === "object" && Bridge.on())))) return null;
  const company = co ? [...o.names.values()].find((n) => coKey(n) === coKey(want) || (globalThis.LinkRec && LinkRec.same(n, want))) || "" : [...o.names.values()].join(", ");
  if (!o.names.size && !o.noCo) return { code: "closed", level: "warn", label: "Tally closed", hint: o.why || "Open TallyPrime" + (want ? " and load " + want : "") + "." };
  if (co && !company) return { code: "nocompany", level: "warn", label: "Company not open", hint: "Open " + want + " in TallyPrime." };
  if (!co && !o.names.size) return { code: "nocompany", level: "warn", label: "Company not open", hint: o.why || NO_CO };
  return { code: "ready", level: "ok", label: "Tally ready", company };
}
// who may be told a computer's own state (its bridge stopped, its Tally closed, its key refused): the owner, and the person
// whose own bridge's computer it is; anyone else is told the data's line only (review of 1d3bce162, M3)
export const sees = (devId) => { try { if (S.account && S.account.me && S.account.me.role === "owner") return true; const b = mineBridge(); return !!devId && !!b && !!b.dev && b.dev.id === devId; } catch (e) { return false; } };
// the data's line of a client (lib/tallyState.js farLine)
// (k: the link as its asker already has it; tallyLine, src/js/49, gives its own: tallyLinkOf asks tallyLine)
export const line = (co, k) => { try { return farLine(lastEntry(co, k || (typeof tallyLinkOf === "function" ? tallyLinkOf(co) : null))); } catch (e) { return farLine(""); } };
if (typeof window === "object") {
  window.FCOwn = { state: mineState, bridge: mineBridge, place: placeOf, has, icon, forCo, sees, line, LOCALB, refused: refusedNow, hereCloud, cannotLook, known, ownKnown, blocked, pub:() => (LOCALB.pubPage != null ? !!LOCALB.pubPage : pubPage()) };
  // the look on this computer, once for this tab: after the firm's computers are first read (their bridges' ports are
  // asked too), or 6 s; the page is drawn with the answer (look), and now with what is remembered
  let n = 0;
  // (the coordinator, 13-Nov-2026: Chrome asks the person before a page may reach this computer, so the look never runs
  // by itself in a browser that has not been here before: only where this browser holds a bridge's key (paired before),
  // found its own bridge here before, or was already allowed to reach this computer. Otherwise it waits for the Tally
  // page, the icon's popover or Connect (lookOnce, rescanLocal); until then: grey "Not connected on this computer")
  const go = () => { if (LOCALB.n) return;
    if (!((typeof TLight === "object" && TLight.st.loaded) || ++n > 12)) { setTimeout(go, 500); return; }
    if (cfgOf().key || rememberedOwn()) look(); else permOf().then((v) => { if (v === "granted" && !LOCALB.n) look(); }, () => {}); };
  go(); soonDraw();
}
