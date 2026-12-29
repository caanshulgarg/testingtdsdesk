// Connect Tally in six live steps (next-tally-connect-steps, 06-Nov-2026; the owner: "still it is very cumbersome to
// connect tally.. pls give a clear flow.. instructions to connect the tally and their reliability is still a problem").
// ONE source of the steps and their words, for THIS browser's own Windows login (a shared server: each login runs its
// own TallyPrime on its own port and its own FinCom Bridge):
//   1. FinCom Bridge running in this Windows login     (the look on 127.0.0.1, its beat; an old one: update)
//   2. TallyPrime running in this login                 (the bridge's tallyWhy and ports)
//   3. Tally's connection on, with this login's port    (tallyWhy "connection off" + tallyConnectSay: mode off, the port
//                                                         held by another Tally (whose, and a free port), set but not on)
//   4. A company open in your Tally                     (this login's own companies only)
//   5. Company linked to a client                       (the Tally page's rows: Link / Connect; first time only)
//   6. Reading from Tally                               (the linked row's ledgers and entries)
// Each step is done ✓, "now" (the first one not done: its one instruction and one button) or "later". The Tally page's
// checklist (parts/TallySimple.jsx), the client's Tally box (TallyCompanies.jsx stallWhy, lib/linkStatus.js, the Tally
// icon's popover) and the top bar's Tally icon (parts/TallyIcon.jsx: globalThis.FCConnectNow) say the SAME step's words.
// A browser with no bridge (a laptop): "Do these steps on the computer or server where TallyPrime runs", with the firm's
// state, and no per-login steps. Nothing new is asked of the bridge or Tally: what ownState() (lib/tallySimple.js), the
// beats and the rows already hold. Never another login's company, and never the firm's state shown as this login's.
import { ownState, ownBridge, localBridges, LOCALB, placeOf, bridgeSay, ownConnOff, NEED_V, BRIDGE, NO_CO, NO_CO_HELP, YES, UNPAIRED, CLOUD_OFF, bridgesOf, upBeat } from "./tallySimple.js";
import { tallyDevs } from "./tallyState.js";
import { keptWords, known, ownKnown } from "./ownBridge.js";
import { freePort, portHowWords } from "./tallyPort.js";
import { NotAfter } from "./pcName.js";   // (no look-behind: Safari before 16.4)

const lc = (s) => String(s || "").trim().toLowerCase();
const shown = (n) => String(n || "").replace(/\s+/g, " ").trim();
const short = (u) => String(u || "").split("\\").pop().trim();
const vk = (v) => String(v || "").split(".").map((n) => String(Number(n) || 0).padStart(3, "0")).join(".");
const nOf = (n, one, many) => n + " " + (n === 1 ? one : many);
const fresh = (at) => !!at && Date.now() - Date.parse(at) < 3 * 60000;

// ux wave 1 (first-time audit): plain words on the page; ports and Windows logins are said only where a step needs the fix
export const TITLES = ["FinCom Bridge running on this computer", "Tally is open", "Tally lets FinCom connect",
  "A company open in your Tally", "Company linked to a client", "Reading from Tally"];
export const LAPTOP = "Do these steps on the computer or server where TallyPrime runs: open FinCom there, signed in to Windows as the person who uses TallyPrime.";
// (no bridge answered here: this may still be the Tally computer, with the bridge stopped or the browser not let in)
export const LAPTOP_HERE = "If TallyPrime runs on this computer, FinCom Bridge is not running here: start it, or install it; if the browser asks to let this site reach apps on this computer, choose Allow.";
export const ALLOW_HEAD = "Allow this site to reach apps on this computer, so this browser can reach FinCom Bridge.";
export const WORDS = {
  checking: "Looking for FinCom Bridge on this computer…",
  none: "Download FinCom Bridge and run it on this computer. It installs just for you: no administrator is needed.",
  first: "On the computer or server where TallyPrime runs, download FinCom Bridge and run it, signed in to Windows as the person who uses TallyPrime. It installs just for you: no administrator is needed.",
  away: "FinCom Bridge is installed on this computer but is not running now. Start it from the Start menu (FinCom Bridge); if it is not there, download it and run it again: it keeps its settings.",
  // (the old and not-running words are bridgeSay's, lib/tallySimple.js, as the table's rows say them; the step adds the how)
  update: "Download it and run it: it updates in place and keeps its settings.",
  install: "Download installs it just for you: no administrator is needed.",
  tally: (login, other) => "Open TallyPrime on this computer." + (other ? " The Tally FinCom sees on this computer is another Windows user’s, not yours." : "") + " This step ticks by itself.",
  admin: "TallyPrime seems to run as administrator, so FinCom Bridge can’t tell it is yours. Close TallyPrime and open it again normally (not “Run as administrator”).",
  mode: (free) => "Your Tally’s connection is off. " + portHowWords(free),
  clash: (port, who, free) => "Your Tally’s port " + port + " is taken by " + (who ? "another login’s Tally" : "another program (on a shared server, usually another login’s Tally)") +
    ", so your Tally takes no connection. Give it a port of its own, " + free + ". " + portHowWords(free),
  maybeOff: (free) => "If TallyPrime is already open here, its connection may be off: " + portHowWords(free),
  // the owner, 03-Dec-2026 ("it should give the clear instruction for error"): the port held by another login's Tally while
  // every login shares one TallyPrime's settings. Changing the port here would change it for all of them, so the one
  // thing that works is said, in order: whose Tally holds it, why, and what to do (this login's own folder and port)
  sharedClash: (port, who, own) => "Your Tally cannot connect yet. Why: another login’s Tally is using port " + port +
    ", and every Windows login on this computer runs the same TallyPrime folder, so all of them get the same port and only one can connect. " +
    "What to do: 1. Ask the computer’s administrator to give your Windows login its own TallyPrime folder (TallyPrime installed again, or its folder copied, into a folder only you use). " +
    "2. Open TallyPrime from that folder. 3. " + portHowWords(own) + " This step then ticks by itself. Changing the port in the shared TallyPrime does not help: it changes it for everyone.",
  // bridge 2.5.43 (the owner's "Ok" of 29-Dec-2026): every login shares one TallyPrime's settings, and the bridge's own
  // "Tally (FinCom)" starts this login's Tally on its own port: the one thing to do, no port to type (tallyOff.launch)
  launch: "Close Tally and open it again with ‘Tally (FinCom)’ — it will connect on its own.",
  // (the bridge's tally.ini says every login of this computer shares these settings, or this login may not change them)
  shared: "Careful: every Windows login that runs this TallyPrime shares these settings, so changing the port here changes it for all of them. If another login’s Tally then stops connecting, give each login its own TallyPrime folder.",
  cantWrite: "If TallyPrime does not keep the change, this Windows login may not change TallyPrime’s settings: make the change once as a user who may.",
  reopen: "Your Tally’s connection is set but not on yet. Close TallyPrime and open it again once.",
  notanswering: "TallyPrime is open but does not answer FinCom. Close any message or report open in Tally; if it stays, close TallyPrime and open it again once.",
  // bridge 2.5.8: its port's last answer (askedAt, list "empty"): "Tally answered at 07:16 with no company; checking again…"
  // (review 5: "checking again…" only while the bridge asks again: list "empty"; "emptyHeld": held, backed off or long ago)
  noco: (at, again) => NO_CO + (at ? " Tally answered at " + at + " with no company" + (again ? "; checking again…" : ".") : "") + " " + NO_CO_HELP,
  link: (co, client) => "“" + shown(co) + "” is open in your Tally. " + (client ? "Link it to client “" + client + "”." : "Choose which client it is."),
  rowsWait: "Reading your clients…",
  linkAny: "Link the company open in your Tally to its client in the list below.",
  reading: (co, what, todo) => "Reading “" + shown(co) + "”: " + what + ". " + todo,
};

// bridge 2.5.11: step 3's hook by the bridge's reason (tallyOff.reason)
const OFF_HOOK = { reopen: "reopen", lost: "lost", mode: "mode", clash: "clash", program: "clash", closed: "closed" };
// this login's Windows user ("made-up-a"): its own bridge's, else what the bridge answering in this session says
function loginOf(o) {
  const list = localBridges() || [], x = list.find((y) => y && y.sameSession === true) || list.find((y) => y && !Object.prototype.hasOwnProperty.call(y, "sameSession") && y.yours !== false);
  return short((o && o.own && o.own.user) || (x && x.windowsUser) || "");
}
// the computer a device's beats come from
const pcOfDev = (d) => { const i = (d && d.info) || {}, b = i.beat || {}; return lc(i.computer || b.computer || Object.values(i.bridges || {}).map((x) => x && x.computer).find(Boolean) || ""); };
// this login's computer's devices (every Windows login's key on it), and every port seen on it in their beats
function onThisPc(own) {
  const pc = lc(own && own.pc), devs = tallyDevs();
  return pc ? devs.filter((d) => pcOfDev(d) === pc) : devs.filter((d) => own && own.dev && d.id === own.dev.id);
}
// next-tally-basics (the port problem, option A, the page's part): THIS login's own port, the same number every time. Counted
// from the login's name (freePort), skipping only the ports another login of this computer uses (their beats' ports,
// Tally ports and bridges, and a port this login's bridge saw held by another login's Tally): never this login's own
// earlier tries, so the number does not move from one look to the next, and never one another login uses
// (the login's name not known yet: this login's own computer key, devId, is its own all the same)
export function ownPort(devs, login, held, devId) {
  const me = lc(login), used = new Set([].concat(held || []).map(Number).filter((p) => p > 0));
  const mine = (u) => !!me && lc(short(u)) === me;
  devs.forEach((d) => { const i = d.info || {}, b = i.beat || {}, own = mine(b.windowsUser || i.user) || (!me && !!devId && d.id === devId);
    [].concat(b.ports || []).forEach((p) => { if (p && Number(p.port) > 0 && (!own || p.skipped)) used.add(Number(p.port)); });
    if (!own && Number(b.tallyPort) > 0) used.add(Number(b.tallyPort));
    Object.values(i.bridges || {}).forEach((x) => { if (x && Number(x.tallyPort) > 0 && !mine(x.user) && !(own && !me)) used.add(Number(x.tallyPort)); }); });
  return freePort(used, login);
}
// whose Tally holds port n on this computer: a beat's "Tally of <user>" for that port, else another login's bridge on it
function holderOf(devs, n, me) {
  let who = "";
  devs.forEach((d) => { const i = d.info || {}, b = i.beat || {};
    [].concat(b.ports || []).forEach((p) => { const m = p && Number(p.port) === n && /^tally of (.+)$/i.exec(String(p.error || "").trim());
      if (!who && m && !/windows session|another windows user/i.test(m[1])) who = short(m[1]); });
    // (another login's bridge heard in the last 3 minutes with this port now; a record left from before is not a holder)
    Object.values(i.bridges || {}).forEach((x) => { if (!who && x && Number(x.tallyPort) === n && x.user && lc(short(x.user)) !== lc(me) && fresh(x.at)) who = short(x.user); }); });
  return lc(who) === lc(me) ? "" : who;
}
// another login's Tally the bridge sees ("Tally of <user>", skipped): for step 2's words
function otherTally(ports) {
  const p = [].concat(ports || []).find((x) => x && x.skipped && /^tally of (.+)$/i.test(String(x.error || "")) && !/windows session|another windows user/i.test(String(x.error)));
  return p ? short(String(p.error).replace(/^tally of /i, "")) : "";
}

// next-fix-steps-exact (03-Dec-2026; the owner: "it should go to another step and tell the exact problem"): this browser
// cannot reach a bridge of its own (the browser's leave refused, or none answers), but FinCom's cloud heard the firm's
// bridges in the last 3 minutes: what each Windows login's bridge said, by computer, in the steps' own terms (step 3's
// tallyOff, step 2's tallyWhy), for a shared computer only. Never which login is this browser's, never a company's name, and no step is done by it.
// [{pc, lines: [{user, say}]}]
export function heardOf() {
  const by = new Map();
  // (review: a bridge that names no computer is left out, never grouped with another's; the computer's name is only the
  // grouping here, never shown: the owner's rule of 29-Oct-2026, no computer's name on a page)
  bridgesOf().filter((b) => fresh(b.at) && b.user && shown(b.pc)).forEach((b) => {
    const pc = shown(b.pc), k = lc(pc), g = by.get(k) || { pc, lines: [] };
    if (!g.lines.some((x) => lc(x.user) === lc(short(b.user)))) g.lines.push({ user: short(b.user), b });
    by.set(k, g);
  });
  // next-fix-no-names (the owner: no other person's Windows login on a page): each login is "Windows login <code>" (lib/
  // pcName.js PcName.loginCode, the same on every page), and a port held by one of them says which
  const said = (g) => { const P = typeof PcName === "object" && PcName.loginCode ? PcName : null;
    const who = new Map(g.lines.map((x) => [lc(x.user), (P && P.loginCode(x.user, x.b && x.b.dev && x.b.dev.id)) || "another login"]));
    g.lines.forEach((x) => { x.who = who.get(lc(x.user)); x.say = heardSay(x.b, (u) => who.get(lc(short(u))) || "another login"); delete x.b; }); return g; };
  // (only a shared computer, two or more Windows logins heard: the case where this browser can't tell which is its own. A
  // computer of one login is the office's Tally, never told to a browser that has no bridge of its own: next-tally-own-status)
  return [...by.values()].filter((g) => g.lines.length > 1).map((g) => said(Object.assign(g, { lines: g.lines.sort((a, b) => a.user.localeCompare(b.user)) }))).sort((a, b) => a.pc.localeCompare(b.pc));
}
function heardSay(b, whoOf) {
  const t = b.beat || {}, why = lc(t.tallyWhy), off = t.tallyOff && typeof t.tallyOff === "object" ? t.tallyOff : null, r = off ? String(off.reason || "") : "";
  const up = upBeat(t);
  if (up && b.open.length) return "connected";
  if (off || why === "connection off") {
    const want = off && Number(off.want), own = off && Number(off.ownPort), mine = own > 0 ? " (own port " + own + ")" : "";
    if (off && off.launch === true) return "Tally’s port is taken: close Tally and open it again with ‘Tally (FinCom)’";
    if ((r === "clash" || r === "program") && want > 0) return "Tally’s port " + want + " is used by " + (off.heldUser ? whoOf(off.heldUser) + "’s Tally" : "another program") + mine;
    if (r === "reopen") return "Tally’s connection is set but not on yet: close TallyPrime and open it again";
    return "Tally’s connection is off" + mine;
  }
  if (why === "not answering") return "TallyPrime is open but does not answer";
  if (why === "owner unknown") return "TallyPrime runs as administrator";
  if (up) return "TallyPrime is open, no company open in it";
  if (/^no tally running/.test(why) || t.tallyState === "closed") return "TallyPrime is not open";
  return "FinCom Bridge is running";
}

// the bridge's own words with the login that holds the port (its tallyOff.heldUser, whatever FinCom knows of it) said as
// "another login", then as any bridge's words (lib/pcName.js PcName.scrub): next-fix-no-names
function noWho(say, off) {
  let w = String(say || ""); const u = off && typeof off === "object" ? String(off.heldUser || "").trim() : "";
  [u, u.split("\\").pop().split("@")[0]].filter((x) => x.length > 1).forEach((x) => { w = w.replace(new NotAfter(new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=['’]s Tally)", "giu"), /[\p{L}\p{N}_.-]$/u), "another login"); });
  return typeof pcScrub === "function" ? pcScrub(w) : w;
}
// the six steps: {mode: login | laptop, login, steps: [{n, key, title, state: done | now | later, say, act, hook}], now, firm}
// opts: {latest (the setup's version), rows, extra (the Tally page's rows and their extra: rowsFor)}
export function connectSteps(opts) {
  const o0 = opts || {}, place = placeOf();
  if (o0.latest && /^\d+(\.\d+)+$/.test(String(o0.latest)) && vk(o0.latest) > vk(BRIDGE.latest)) BRIDGE.latest = String(o0.latest);
  // (a browser with no bridge while the firm has none heard either: the first time, maybe on the Tally computer itself:
  // step 1 with where to do it, never "do these steps elsewhere" alone)
  const week = (at) => !!at && Date.now() - Date.parse(at) < 7 * 864e5;
  const first = place === "laptop" && !tallyDevs().some((d) => week(((d.info || {}).beat || {}).at || d.last_seen));
  if (place === "laptop" && !first) return { mode: "laptop", login: "", steps: TITLES.map((title, i) => ({ n: i + 1, title, state: "later", say: "" })), now: null, firm: null };
  let own; try { own = ownState(); } catch (e) { own = { state: "none" }; }
  const login = loginOf(own), steps = [];
  const put = (key, done, say, act, hook, doneSay) => steps.push({ n: steps.length + 1, key, title: TITLES[steps.length], done: !!done, say: say || "", doneSay: doneSay || "", act: act || null, hook: hook || "" });
  // 1. the bridge
  const b = own.own || null, ver = String((b && (b.version || (b.local && b.local.version))) || "");
  // (this login's own bridge, found and heard: done, whatever its version; an older one is said, never a block: one that
  // cannot tell whose Tally it reads on a shared computer is never taken as this login's, ownBridge)
  // (audit 22-Nov-2026: running here but FinCom's cloud refuses its key or does not hear it: step 1 with Connect this computer)
  if (own.state === "ok" && own.cloud) put("bridge", false, CLOUD_OFF[own.cloud], { kind: "rekey" }, own.cloud);
  else if (own.state === "ok") put("bridge", true, "", null, ver && o0.latest && vk(ver) < vk(o0.latest) ? "older" : "", "FinCom Bridge" + (ver ? " " + ver : "") + " is running on this computer" + (ver && o0.latest && vk(ver) < vk(o0.latest) ? " (" + o0.latest + " is ready: Download it to update)" : ""));
  else if (own.state === "checking" || (localBridges() === null && !LOCALB.cut)) put("bridge", false, WORDS.checking, null, "checking");
  else {
    const s = own.say || bridgeSay() || { kind: "nothing" };
    // next-fix-local-allow: the browser's leave, said once: this line, and the card's numbered steps (parts/LocalAllow.jsx)
    // (review of round 0, H1: a bridge kept from before sign-out is said for what it is, in this line, never as this login's)
    if (s.kind === "blocked") put("bridge", false, own.kept ? keptWords(own.kept, false) : ALLOW_HEAD, { kind: "check" }, "blocked");
    else if (s.kind === "ask") put("bridge", false, own.kept ? keptWords(own.kept, true) : s.words, { kind: "allow" }, "ask");
    else if (s.kind === "old") put("bridge", false, s.words + " " + WORDS.update, { kind: "download" }, "old");
    else if (own.state === "away" && own.unpaired) put("bridge", false, UNPAIRED, null, "code");
    else if (own.state === "away") put("bridge", false, WORDS.away, { kind: "check" }, "away");
    else if (first) put("bridge", false, WORDS.first, { kind: "download" }, "first");
    else put("bridge", false, (s.words ? s.words + " " + WORDS.install : WORDS.none), { kind: "download" }, s.kind || "none");
    // (no bridge of this login known here: what FinCom's cloud hears from the firm's bridges, never as this login's)
    if (!b && ["blocked", "ask", "nothing", "notrunning", "none"].includes(steps[0].hook)) { let h = []; try { h = heardOf(); } catch (e) { h = []; } if (h.length) steps[0].heard = h; }
    // (the browser's leave to ask while FinCom's cloud hears the firm's bridges now: installed, so no Download meanwhile)
    // (L2: a kept bridge was installed here: no Download either, one cause and one action)
    // (review of round 3, 2 and 3: this browser's own facts too, whether or not FinCom's cloud lists the bridge: a key held,
    // a bridge found here before, a kept record of this FinCom user). Review of round 4: those facts are ownBridge.js known(),
    // the same that Bridge.leaveOff (blocked) asks, so the page and every other surface decide from one place
    // Review of round 5 (causes low 1, states 2 and low 4): known() alone, which also holds a bridge of the firm heard now;
    // otherwise the Download is a line of its own under "If FinCom Bridge is not installed", never a second action
    // Check round 1 (causes low 1, regression low 7): on "denied" a browser with no fact of its own of a bridge here (a
    // laptop, ownKnown) keeps base's Download line, whatever FinCom's cloud hears of the firm's bridges
    if (["blocked", "ask"].includes(steps[0].hook)) { steps[0].noDl = known() && (steps[0].hook !== "blocked" || ownKnown()); steps[0].kept = !!own.kept; }
  }
  // 2 and 3: TallyPrime in this login and its connection, from this login's own bridge only
  const here = own.from === "here" && typeof Bridge === "object" ? Bridge.st || {} : null;
  const src = (here && here.tallyWhy != null ? here : (b && b.beat)) || {}, ports = [].concat((here && here.sessions && here.sessions.length ? here.sessions : src.ports) || []);
  const mineP = ports.filter((p) => p && !p.skipped && p.mine !== false), okP = mineP.find((p) => p.ok);
  const names = own.names || new Map();
  const up = names.size > 0 || !!okP || (!ports.length && (!!src.tallyUp || src.tally === true || src.tallyState === "open" || src.tallyState === "busy"));
  const why = lc(src.tallyWhy), say = String(src.tallyConnectSay || "");
  const connOff = why === "connection off" || (!why && !up && !!ownConnOff(own));
  // bridge 2.5.16: this login's Tally listens on a port its tally.ini does not name (lost when Tally restarts): {port, words}
  const nsx = (b && b.beat && b.beat.tallyPortNotSaved) || src.tallyPortNotSaved, notSaved = up && nsx && typeof nsx === "object" && Number(nsx.port) > 0 ? { port: Number(nsx.port), words: String(nsx.words || "") } : null;
  const ok1 = steps[0].done;
  if (!ok1) { put("tally", false); put("connect", false); }
  else if (up) { put("tally", true, "", null, "", "Tally is open"); put("connect", true, "", null, "", "Tally lets FinCom connect" + (okP && okP.port && holderOf(onThisPc(b), Number(okP.port), login) ? ", but another Windows user’s Tally uses the same setting" : "") + (notSaved ? ", until Tally is closed (the setting is not saved in Tally)" : "")); }
  else if (connOff || why === "not answering") {
    put("tally", true, "", null, "", "Tally is open");
    if (why === "not answering") put("connect", false, WORDS.notanswering, { kind: "check" }, "notanswering");
    else {
      // bridge 2.5.11: what the bridge read (tallyOff: why, tally.ini's mode and port, who holds the port): its own words
      const off = src.tallyOff && typeof src.tallyOff === "object" ? src.tallyOff : null, r = off ? String(off.reason || "") : "";
      const devs = onThisPc(b), m = /port (\d+) is used/i.exec(say), held = off ? (off.heldBy ? Number(off.want) || 0 : 0) : m ? Number(m[1]) : 0;
      const free = ownPort(devs, login, [held].concat(ports.filter((p) => p && p.skipped).map((p) => p.port)), b && b.dev && b.dev.id);
      const ini = [].concat(src.tallyIni || (b && b.beat && b.beat.tallyIni) || []).map((x) => lc(x && x.connect));
      // (this login's own VirtualStore copy of tally.ini is its own: no other login shares it. 2.5.11 review 2: the bridge
      // says the computer's logins share the file (off.shared) or this login may not write it (off.unwritable) whether
      // or not it ever tried to change it: the warning then too, and this login's own port to give the administrator)
      const admin = !!off && r !== "reopen" && off.iniKind !== "virtualStore" && (off.shared === true || off.unwritable === true);
      const warn = off && (r === "reopen" || off.iniKind === "virtualStore") ? ""
        : (off && off.shared === true) || /every user of this computer shares/i.test(say) || ini.some((c) => c.startsWith("off; shared")) ? " " + WORDS.shared
        : (off && off.unwritable === true) || /may not change tallyprime|cannot write/i.test(say) || ini.includes("cannot write") ? " " + WORDS.cantWrite : "";
      if (off && off.launch === true && off.iniKind !== "virtualStore") put("connect", false, WORDS.launch, { kind: "check" }, "launch");
      else if (off) {
        const fr = r === "reopen" ? 0 : admin || r === "clash" || r === "program" ? Number(off.ownPort) || free : r === "lost" ? Number(off.lastPort) : Number(off.port) || 0;
        const both = (r === "clash" || r === "program") && off.shared === true && off.iniKind !== "virtualStore" && Number(off.want) > 0 && fr > 0;
        put("connect", false, both ? WORDS.sharedClash(Number(off.want), off.heldBy && off.heldUser ? short(off.heldUser) : "", fr) : (noWho(shown(say), off) || WORDS.mode(free)) + warn, fr > 0 ? { kind: "check", free: fr } : { kind: "check" }, OFF_HOOK[r] || "mode");
      } else if (held) put("connect", false, WORDS.clash(held, holderOf(devs, held, login), free) + warn, { kind: "check", free }, "clash");
      else if (/set but not on yet/i.test(say)) put("connect", false, WORDS.reopen, { kind: "check" }, "reopen");
      else put("connect", false, WORDS.mode(free) + warn, { kind: "check", free }, warn ? (warn === " " + WORDS.shared ? "shared" : "cantwrite") : "mode");
    }
  } else if (say && /close and reopen|reopen tally/i.test(say) && ver && vk(ver) < vk("2.5.4") && (!why || /^no tally running/.test(why))) {
    // bridge 2.5.3 only: it switched Tally's connection on (its tally.ini) and Tally runs without it until reopened; it says
    // "no Tally running in this login" meanwhile: its own words, as step 3 (2.5.4 tells a closed Tally apart, and an
    // "owner unknown" Tally is the administrator's words; the bridge keeps this say for a day)
    put("tally", true, "", null, "", "Tally is open");
    put("connect", false, noWho(shown(say), src.tallyOff), { kind: "check" }, "reopen");
  } else {
    // (a bridge before 2.5.4 cannot tell a closed Tally from one whose connection is off: both, with the menu path)
    const pre254 = !!ver && vk(ver) < vk("2.5.4") && (!why || /^no tally running/.test(why) || why === "another user");
    const free = pre254 ? ownPort(onThisPc(b), login, ports.filter((p) => p && p.skipped).map((p) => p.port), b && b.dev && b.dev.id) : 0;
    put("tally", false, why === "owner unknown" ? WORDS.admin : WORDS.tally(login, otherTally(ports)) + (pre254 ? " " + WORDS.maybeOff(free) : ""), { kind: "check" }, why === "owner unknown" ? "admin" : "notrunning");
    put("connect", false);
  }
  // 4. a company open in this login's own Tally
  const ok3 = steps[2].done;
  if (ok3 && names.size) put("company", true, "", null, "", nOf(names.size, "company", "companies") + " open in your Tally");
  // (next-fix-tally-audit, TALLY-02) a busy Tally names no company until it answers: not "no company open"
  else if (ok3 && src.tallyState === "busy") put("company", true, "", null, "", "Tally is busy; its companies show when it answers");
  else {
    const e = mineP.find((p) => (p.list === "empty" || p.list === "emptyHeld") && /T\d\d:\d\d/.test(p.askedAt || ""));
    put("company", false, ok3 ? WORDS.noco(e ? e.askedAt.split("T")[1].slice(0, 5) : "", !!e && e.list === "empty") : "", ok3 ? { kind: "check" } : null, ok3 ? "noco" : "");
  }
  // 5 and 6: the Tally page's rows (this login's own open companies only: the row's "Open in Tally right now?" is Yes)
  if (o0.rowsWait) { put("link", false, steps[3].done ? WORDS.rowsWait : "", null, "checking"); put("reading", false); }
  else if (o0.rows) {
    const rows = o0.rows, x = o0.extra || {}, linked = rows.filter((r) => r.kind === "client" && r.o && r.o.w === YES);
    const ok4 = steps[3].done;
    const conn = rows.find((r) => r.kind === "client" && r.c && r.c.connect && r.r);
    if (!ok4) put("link", false);
    else if (linked.length) put("link", true, "", null, "", "“" + shown(linked[0].company) + "” is linked to client “" + linked[0].client + "”");
    else if (x.open) put("link", false, WORDS.link(x.open.company, x.best && x.best.name), { kind: "link", r: x.open, co: x.best || null }, "link");
    else if (conn) put("link", false, WORDS.link(conn.r.company, conn.client), { kind: "link", r: conn.r, co: conn.co }, "connect");
    else put("link", false, WORDS.linkAny, null, "linkany");
    const r6 = steps[4].done ? linked[0] : null;
    if (!r6) put("reading", false);
    else {
      const done = r6.l.w === YES && r6.e.w === YES;
      const what = done ? "up to date" + (r6.e.note ? " (" + lcFirst(r6.e.note) + ")" : "")
        : ["ledgers " + (r6.l.note ? lcFirst(r6.l.note) : lcFirst(r6.l.w)), "entries " + (r6.e.note ? lcFirst(r6.e.note) : lcFirst(r6.e.w))].join(" · ");
      const todo = r6.todo && !/^Nothing\b/.test(r6.todo) ? r6.todo : "Nothing to do: it comes in by itself.";
      put("reading", done, WORDS.reading(r6.company, what, done ? "" : todo).trim(), null, done ? "" : "reading", WORDS.reading(r6.company, what, "").trim());
    }
  }
  // the states: done up to the first not done; that one now; the rest later
  let seen = false;
  steps.forEach((s) => { s.state = !seen && s.done ? "done" : !seen ? ((seen = true), "now") : "later"; });
  const now = steps.find((s) => s.state === "now") || null;
  return { mode: "login", login, steps, now, firm: null, notSaved };
}
const lcFirst = (s) => { const t = String(s || ""); return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t; };
// the first step not done of the four a login needs before any client (the client's box and the top bar say it): null
// when they are done, on a laptop, or while the bridge is still being looked for
export function connectNow(latest) {
  let r; try { r = connectSteps({ latest }); } catch (e) { return null; }
  const s = r.mode === "login" ? r.now : null;
  // (only where this browser is on a Tally computer: a laptop whose browser did not let FinCom look, or whose look was
  // cut, says the firm's state as before; the first time anywhere, step 1)
  // (the coordinator, 13-Nov-2026: a firm with no bridge at all: its step 1 is said on the Tally page and on the client's
  // Tally tab only, never in a client's box on every page)
  if (s && placeOf() !== "pc" && (s.hook !== "first" || !((S.view === "home" && S.homeTab === "tally") || (S.view === "company" && S.tab === "cotally")))) return null;
  return s && s.hook !== "checking" ? { n: s.n, title: s.title, say: s.say, hook: s.hook, login: r.login } : null;
}
// next-fix-pop-match (06-Dec-2026; the owner: the Tally page said "Step 1: Allow this site to reach apps on this computer"
// while the top Tally sign's pop-up said "No Tally on this computer / Download"): the Tally page's own step 1 when it is
// the browser's leave refused ("blocked", from bridgeSay: the page's one decision) in a browser with no bridge of its own
// (connectNow says nothing there, and Bridge.leaveOff stays false: the client's signs keep what FinCom's cloud knows).
// The top Tally sign on the firm's pages says this step, so the two agree; null in every other state
export function leaveStep(latest) {
  let r; try { r = connectSteps({ latest }); } catch (e) { return null; }
  const s = r.mode === "login" ? r.now : null;
  return s && s.n === 1 && s.hook === "blocked" && !s.kept ? { n: s.n, title: s.title, say: s.say, hook: s.hook, login: r.login } : null;
}
// "Step 3 of 6 · Tally’s connection on…": the same words everywhere a box points to the checklist
// (ux wave 2: in the new look the Tally page has ONE card, "Connect Tally in 3 steps", and the six steps are under its
// Advanced: the boxes elsewhere say the step's words and lead to that page, never "step 3 of 6")
const nlOn = () => { try { return typeof window === "object" && !!window.FCNewLook && window.FCNewLook.on(); } catch (e) { return false; } };
export const stepsLabel = () => (nlOn() ? "Open the Tally page" : "See the 6 steps");
export const stepLine = (s) => s ? (nlOn() ? "Tally: " : "Step " + s.n + " of 6: ") + s.say : "";
// the boxes outside the Tally page point here: the Tally page, its six steps at the top
export const goSteps = () => { S.tallyPanel = false; S.tallyGuide = {}; S.tallyFocus = ""; S.tallyTab = "computers"; if (typeof navHome === "function") navHome("tally"); if (typeof window === "object") window.scrollTo(0, 0); };
// a client's box with no step of its own: this login's step instead (Waiting for Tally, the port), its words and the way here
export function withStep(w) {
  if (!w || !(w.kind === "waiting" || w.port) || w.state === "offline") return w;
  // (step 4, no company open: the client's own words name its company, "Open <company> in Tally": kept; another
  // computer key's Tally, or one offline, keeps its own words too)
  const c = connectNow();
  if (!c || c.n > 3 || (w.port && c.n !== 3) || !ownOrNone(w.device)) return w;
  const line = stepLine(c);
  return Object.assign({}, w, { line, text: w.word + " — " + line, step: c, port: null, button: { label: stepsLabel(), act: goSteps } });
}
// a computer key that is this login's own bridge's, or none known
export function ownOrNone(devId) {
  if (!devId) return true;
  let o = null; try { o = ownBridge(); } catch (e) { o = null; }
  return !!(o && o.dev && o.dev.id === devId);
}
if (typeof globalThis === "object") Object.assign(globalThis, { FCConnectNow: connectNow, FCLeaveStep: leaveStep, FCConnectSteps: connectSteps, FCWithStep: withStep, FCStepLine: stepLine, FCGoSteps: goSteps, FCStepsLabel: stepsLabel, FCOwnOrNone: ownOrNone });
