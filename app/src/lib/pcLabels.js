// The computers that send Tally's books, named without their names (the owner's standing rule: no computer's name and no
// other person's Windows login on any page but Help & support). The labels are app/src/lib/pcName.js's PcName (there from
// the page's first line): each computer key its own code from its id ("Computer K7R"), the same in every browser for ever,
// nothing remembered and nothing numbered. Here, for the React parts:
//   This computer      only a bridge FOUND on this machine: this browser's paired bridge proven a moment ago
//                      (TCloud.localRow) or the bridge in this browser's own Windows session (ownBridge: how "found")
//   Your Tally computer  this person's own bridge known otherwise (linked, remembered, paired but not answering)
//   Computer K7R       the others (its key's code)
// scrubPc / scrubAll: the cloud's own sentences (migration 221's "Start FinCom Bridge on <computer>.") as a page shows them
// (lib/pcName.js PcName.scrub: the bridge's and the cloud's sentences in fixed words by kind; never a name taken out of text).
import { ownBridge } from "./ownBridge.js";

/* global PcName, pcScrub */
const core = () => (typeof PcName === "object" ? PcName.get() : null);
// device id -> its key's code ("K7R"; lib/pcName.js PcName)
export function pcNumbers() { const m = core(); return m ? new Map([...m.pc].map(([id, g]) => [id, g.n])) : new Map(); }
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
  const c = ctx || pcCtx(), n = c.nums.get(id) || 0, w = typeof PcName === "object" ? PcName.label(id) : "a computer";
  return { word: w.charAt(0).toUpperCase() + w.slice(1), here: w === "this computer", own: w === "this computer" || w === "your Tally computer", n };
}
// what every label of one drawing needs, read once
export const pcCtx = () => ({ nums: pcNumbers(), here: hereDev(), own: ownDev() });
export const pcWord = (id, ctx) => pcLabel(id, ctx).word;
// the same in a sentence: "this computer", "your Tally computer", "Computer 2"
const mid = (w) => (/^(This|Your|A) /.test(w) ? w[0].toLowerCase() + w.slice(1) : w);
export const pcSay = (id, ctx) => mid(pcWord(id, ctx));
export const scrubAll = (t) => (typeof pcScrub === "function" ? pcScrub(t) : String(t == null ? "" : t));
export const scrubPc = (t) => scrubAll(t);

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
// the login a computer key was paired with ("HOST · login", else its first bridge's), as this person may know it:
// "your login", "Windows login 2"; "" when its computer has only this key (nothing to tell apart). Every login's key of a
// shared server is one computer, so the Computers table and the Remove box say which login's key a row is (fix round 2 of
// check round 1, finding 6)
// (fix round 2 of check round 1, finding 7: two keys of this computer that would still read the same, a login's old key
// and its new one, add the key's own code: "this computer (your login, key K7R)", so two Remove boxes never read alike)
const loginOf = (d) => { const u = String(d.name || "").split(" · ")[1] || PcName.users(d)[0] || ""; return u ? PcName.login(d.id, u) : ""; };
export function keyLogin(d) {
  const m = core(), g = m && d ? m.pc.get(d.id) : null; if (!g || g.keys.length < 2 || typeof PcName !== "object") return "";
  const l = loginOf(d); if (!l) return "";
  const twin = g.keys.some((k) => { const x = k !== d.id && m.byId ? m.byId.get(k) : null; return !!x && loginOf(x) === l; });
  return twin ? l + ", key " + g.code : l;
}
// Remove: the box says which computer and when it was last heard ("Remove Computer 2? Last heard today 14:05"); a key of a
// computer with several logins' keys says whose ("Remove this computer (Windows login 2)?")
export function removePc(d, ctx) {
  if (!d || typeof TCloud !== "object") return;
  const w = pcWord(d.id, ctx), l = keyLogin(d), name = (/^(This|Your) /.test(w) ? w[0].toLowerCase() + w.slice(1) : w) + (l ? " (" + l + ")" : "");
  return TCloud.revoke(d.id, name, "Last heard " + heardWords(d.last_seen));
}

// Help & support's map: each computer's label with its real names (the one place they are shown), its logins with their
// numbers, a removed key marked so: [{id, word, n, pcs, users: [{login, as}], removed, note}], one row a label (as the
// tables and the filters say it: one machine one label, its keys proven here or not)
export function pcMap(ctx) {
  const c = ctx || pcCtx(), P = typeof PcName === "object" ? PcName : null, m = core();
  if (!P || !m) return [];
  const by = new Map();
  P.all().forEach((d) => { const g = m.pc.get(d.id); if (!g) return; const u = m.unit(d.id), i = d.info || {}, bt = i.beat || {}, br = Object.values(i.bridges || {}), parts = String(d.name || "").split(" · ");
    const x = by.get(u) || { id: d.id, ids: [], word: pcWord(d.id, c), n: g.n, here: m.H.has(d.id), pcs: [], users: [], removed: true, note: "" };
    x.ids.push(d.id); if (!d.revoked) { x.removed = false; x.id = d.id; }
    [i.computer, bt.computer].concat(br.map((b) => b && b.computer), parts.length > 1 ? [parts[0]] : []).forEach((h) => { h = String(h || "").trim(); if (h && !x.pcs.includes(h)) x.pcs.push(h); });
    P.users(d).forEach((u) => { if (!x.users.some((y) => y.login.toLowerCase() === u.toLowerCase())) x.users.push({ login: u, as: P.login(d.id, u), id: d.id }); });
    by.set(u, x); });
  // (a key with this computer's Windows name that FinCom could not prove is this one: said so, for the owner only)
  const hp = new Set([...by.values()].filter((x) => x.here).flatMap((x) => x.pcs.map((h) => h.toLowerCase())));
  by.forEach((x) => { if (!x.here && x.pcs.some((h) => hp.has(h.toLowerCase()))) x.note = "Same Windows name as this computer; FinCom could not tell that it is this one."; });
  return [...by.values()].map((x) => Object.assign(x, { users: x.users.some((u) => /[\\@]/.test(u.login)) ? x.users.filter((u) => /[\\@]/.test(u.login)) : x.users }))
    .sort((a, b) => (b.here - a.here) || String(a.word).localeCompare(String(b.word)));
}
// a label clicked ("Computer 2", "Which computer is this?"): a small box with what this person may know of it. The owner:
// the computer's name and its logins (Help & support's map, for that one computer; with no one computer named, every
// computer); a member of staff: who to ask. Escape or Close shuts it (focus back on the label), nothing under it
const isOwner = () => !!(typeof S === "object" && S.account && S.account.me && S.account.me.role === "owner");
// the key a "Which computer is this?" stands for: its own, else the bridge picked beside it (the Post screen's "Post through
// another bridge")
function whichKey(btn) {
  const id = btn.getAttribute("data-pc-label") || ""; if (id) return id;
  const sel = btn.parentElement && btn.parentElement.querySelector("select[data-post-target-pick]");
  try { const r = sel && typeof TCloud === "object" ? TCloud.bridgesHeard().find((x) => x.id === sel.value) : null; return (r && r.device && r.device.id) || ""; } catch (e) { return ""; }
}
export function pcWho(btn) {
  const old = document.getElementById("pcWho"); if (old) old.remove();
  const id = whichKey(btn), map = pcMap(), row = id ? map.find((x) => x.ids.includes(id)) : null, own = isOwner();
  const box = document.createElement("div"); box.id = "pcWho"; box.className = "pc-who"; box.setAttribute("data-pc-who", id); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Which computer");
  const p = (t) => { const e = document.createElement("p"); e.textContent = t; e.style.margin = "0 0 6px"; box.appendChild(e); };
  // (for one computer key: its own login marked "this key", finding 6)
  const kd = id && typeof PcName === "object" ? PcName.all().find((d) => d.id === id) : null, kl = kd && keyLogin(kd) ? sh(String(kd.name || "").split(" · ")[1] || PcName.users(kd)[0]) : "";
  const one = (r) => { p(r.word + " is " + (r.pcs[0] || "a computer with no name") + (r.removed ? " (removed)" : "") + "."); r.users.forEach((u) => p(u.as.charAt(0).toUpperCase() + u.as.slice(1) + " = " + u.login + (kl && sh(u.login) === kl ? " (this key)" : ""))); if (r.note) p(r.note); };
  if (own && row) one(row);
  else if (own) { if (map.length) map.forEach(one); else p("FinCom has no computer of the firm on record yet."); }
  else p((row ? row.word : "This label") + " is how FinCom names a computer of the firm. Which one it is: ask the firm’s owner, or see Help & support on the Tally page.");
  const close = document.createElement("button"); close.type = "button"; close.className = "linkbtn"; close.textContent = "Close"; box.appendChild(close);
  const r = btn.getBoundingClientRect();
  Object.assign(box.style, { position: "fixed", zIndex: 10000, left: Math.max(8, Math.min(r.left, innerWidth - 320)) + "px", top: Math.min(r.bottom + 6, innerHeight - 160) + "px", maxWidth: "300px", maxHeight: "60vh", overflow: "auto",
    background: "var(--bg, #fff)", color: "var(--ink, #111)", border: "1px solid var(--rule, #ccc)", borderRadius: "8px", padding: "10px 12px", boxShadow: "0 6px 24px rgba(0,0,0,.18)", fontSize: "13px" });
  const shut = (back) => { box.remove(); document.removeEventListener("click", off); window.removeEventListener("keydown", key, true); if (back && btn.isConnected) try { btn.focus(); } catch (e) { /* gone */ } };
  function off(e) { if (!box.contains(e.target)) shut(false); }
  function key(e) { if (e.key === "Escape" && box.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); shut(true); } }
  close.onclick = () => shut(true);
  document.body.appendChild(box);
  window.addEventListener("keydown", key, true);
  try { close.focus(); } catch (e) { /* no focus */ }
  setTimeout(() => document.addEventListener("click", off), 0);
}
// Help & support for a member of staff: labels (the owner: the names, as written). A computer by its label ("This
// computer", "Computer 2"), another login of this computer by its number ("Windows login 2"), their own login (without
// the computer's name),
// the bridge's log lines: a line that names someone said so (PcName.logLine)
const myLogin = () => { try { return (globalThis.FCOwn && (FCOwn.bridge() || {}).user) || (typeof Bridge === "object" && Bridge.st && Bridge.st.user) || ""; } catch (e) { return ""; } };
const sh = (u) => String(u || "").split("\\").pop().split("@")[0].trim().toLowerCase();
export function isMine(d) {
  if (!d) return false; const c = pcCtx(), me = sh(myLogin());
  return d.id === c.here || d.id === c.own || (!!me && typeof PcName === "object" && PcName.users(d).some((u) => sh(u) === me));
}
export const supportPc = (d, name) => (isOwner() ? name : d ? pcWord(d.id) : "A computer");
export function supportUser(u, mine, peers) {
  if (isOwner()) return u;
  if (mine) return sh(u) || u;
  const c = pcCtx(), id = c.here || c.own, w = id && typeof PcName === "object" ? PcName.login(id, u, peers) : "";
  return w && w !== "your login" ? w : "another login";
}
export const supportLog = (t) => (isOwner() ? t : typeof PcName === "object" && PcName.logLine ? PcName.logLine(t) : "");
if (typeof globalThis === "object") globalThis.FCPcs = { keyLogin, pcNumbers, pcLabel, pcWord, pcSay, hereDev, ownDev, scrubPc, scrubAll, pcMap, pcWho, heardWords, isMine, supportPc, supportUser, supportLog };
