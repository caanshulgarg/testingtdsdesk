// The computers that send Tally's books, named without their names (the owner's standing rule: no computer's name and no
// other person's Windows login on any page but Help & support). ONE numbering for every table that lists them (the new
// look's computers, Tally > Settings' "Computers that send", the computers' lines of Tally tell) and the Remove box:
//   Computer N   every computer key of the firm not removed (TCloud.pane.devices), numbered by when it was made (created_at,
//                oldest first, then its id): a number never moves when another computer is heard first or a newer one comes
//   This computer      only a bridge FOUND on this machine: this browser's paired bridge proven a moment ago
//                      (TCloud.localRow) or the bridge in this browser's own Windows session (ownBridge: how "found")
//   Your Tally computer  this person's own bridge known otherwise (linked, remembered, paired but not answering): it may be
//                      another machine (the owner's laptop and the office computer)
// scrubPc(words, id): the cloud's words of a computer (migration 221 writes "Start FinCom Bridge on <computer>.") with the
// computer's name and its Windows logins said as the label ("this computer", "Computer 2", "another login").
import { ownBridge, sameUser } from "./ownBridge.js";

const lc = (s) => String(s || "").trim().toLowerCase();
const devices = () => ((typeof TCloud === "object" && TCloud && TCloud.pane && TCloud.pane.devices) || []).filter((d) => d && d.id && !d.revoked);

// device id -> its number (1, 2, 3 …)
export function pcNumbers() {
  const ds = devices().slice().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)));
  return new Map(ds.map((d, i) => [d.id, i + 1]));
}
// the computer key this browser's bridge is on, when it was found here; "" otherwise
export function hereDev() {
  try { const r = typeof TCloud === "object" && TCloud.localRow ? TCloud.localRow() : null; if (r && r.device && r.device.id) return r.device.id; } catch (e) { /* not paired */ }
  try { const o = ownBridge(); if (o && o.how === "found" && o.dev && o.dev.id) return o.dev.id; } catch (e) { /* not looked yet */ }
  return "";
}
// this person's own bridge's computer key, however known ("" when none)
export function ownDev() {
  try { const o = ownBridge(); return (o && o.dev && o.dev.id) || ""; } catch (e) { return ""; }
}
// the label of a computer key: {word, here, own, n}
export function pcLabel(id, ctx) {
  const c = ctx || pcCtx(), n = c.nums.get(id) || 0;
  if (id && id === c.here) return { word: "This computer", here: true, own: true, n };
  if (id && id === c.own) return { word: "Your Tally computer", here: false, own: true, n };
  return { word: n ? "Computer " + n : "A computer", here: false, own: false, n };
}
// what every label of one drawing needs, read once
export const pcCtx = () => ({ nums: pcNumbers(), here: hereDev(), own: ownDev() });
export const pcWord = (id, ctx) => pcLabel(id, ctx).word;

// "today 14:05", "yesterday 14:05", "01-Dec-2026 14:05" (India's time); "never"
export function heardWords(at) {
  const ms = Date.parse(String(at || ""));
  if (!isFinite(ms)) return "never";
  const day = (v) => new Date(v + 330 * 60000).toISOString().slice(0, 10), x = new Date(ms + 330 * 60000), hm = x.toISOString().slice(11, 16);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (day(ms) === day(Date.now())) return "today " + hm;
  if (day(ms) === day(Date.now() - 864e5)) return "yesterday " + hm;
  return String(x.getUTCDate()).padStart(2, "0") + "-" + MON[x.getUTCMonth()] + "-" + x.getUTCFullYear() + " " + hm;
}
// Remove: the box says which computer and when it was last heard ("Remove Computer 2? Last heard today 14:05")
export function removePc(d, ctx) {
  if (!d || typeof TCloud !== "object") return;
  const w = pcWord(d.id, ctx), name = /^(This|Your) /.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
  return TCloud.revoke(d.id, name, "Last heard " + heardWords(d.last_seen));
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// the names a computer goes by: its computer name (as the cloud says it, the key's name, the beats'), and its logins
function namesOf(d, tellName) {
  const info = (d && d.info) || {}, beat = info.beat || {}, br = info.bridges || {};
  const pcs = [tellName, d && d.name, info.computer, beat.computer], users = [info.user, beat.windowsUser];
  Object.keys(br).forEach((k) => { const b = br[k] || {}; pcs.push(b.computer); users.push(b.user, b.windowsUser); });
  // (the cloud's own short form: after the last "\", before the first ".")
  pcs.slice().forEach((p) => { const s = String(p || "").replace(/^.*\\/, "").split(".")[0]; pcs.push(s); });
  const u2 = []; users.forEach((u) => { if (u) { u2.push(String(u)); u2.push(String(u).split("\\").pop()); } });
  return { pcs: pcs.map((s) => String(s || "").trim()), users: u2.map((s) => s.trim()) };
}
// (a login's short form, "ravi", only as written and never one of the cloud's own words: a Windows user named "tally"
// leaves "Open Tally" alone; its full form, "PC7\ravi", in any case)
const WORDS = new Set(["tally", "fincom", "bridge", "computer", "open", "start", "update", "load", "reading", "the", "on", "in"]);
export function scrubPc(words, id, tellName, ctx) {
  const t = String(words || "");
  if (!t) return t;
  const d = devices().find((x) => x.id === id) || null, w = pcWord(id, ctx), { pcs, users } = namesOf(d, tellName);
  let me = ""; try { const o = ownBridge(); me = (o && o.user) || ""; } catch (e) { me = ""; }
  const subs = new Map(), put = (from, to, exact) => { const k = (exact ? "=" : "~") + (exact ? from : lc(from)); if (!subs.has(k)) subs.set(k, { from, to, exact }); };
  users.forEach((u) => { if (u.length < 2) return; const full = u.includes("\\"); if (!full && WORDS.has(lc(u))) return; put(u, sameUser(u, me) === true ? "your Windows login" : "another login", !full); });
  pcs.forEach((p) => { if (p.length > 1 && lc(p) !== "this computer" && !WORDS.has(lc(p))) put(p, w, false); });
  const list = [...subs.values()].sort((a, b) => b.from.length - a.from.length);
  if (!list.length) return t;
  // one pass, the longest name first, so a label put in is never read again ("your Tally computer" keeps its "Tally")
  const re = new RegExp("(^|[^\\w])(" + list.map((x) => esc(x.from)).join("|") + ")(?![\\w])", "gi");
  return t.replace(re, (m, pre, name, at) => {
    const x = list.find((y) => (y.exact ? y.from === name : lc(y.from) === lc(name)));
    if (!x) return m;
    const to = at + pre.length > 0 && /^(This|Your) /.test(x.to) ? x.to[0].toLowerCase() + x.to.slice(1) : x.to;
    return pre + to;
  });
}
if (typeof globalThis === "object") globalThis.FCPcs = { pcNumbers, pcLabel, pcWord, hereDev, ownDev, scrubPc, heardWords };
