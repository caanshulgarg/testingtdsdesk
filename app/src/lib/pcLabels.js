// The computers that send Tally's books, named without their names (the owner's standing rule: no computer's name and no
// other person's Windows login on any page but Help & support). The labels and the ONE numbering are src/js/49's PcName
// (there from the page's first line): every computer key the firm ever made, removed ones too, by when it was made
// (created_at, then its id), so a number never moves. Here, for the React parts:
//   This computer      only a bridge FOUND on this machine: this browser's paired bridge proven a moment ago
//                      (TCloud.localRow) or the bridge in this browser's own Windows session (ownBridge: how "found")
//   Your Tally computer  this person's own bridge known otherwise (linked, remembered, paired but not answering)
//   Computer N         the others
// scrubPc / scrubAll: the cloud's own sentences (migration 221's "Start FinCom Bridge on <computer>.") as a page shows them
// (src/js/49 pcScrub: full logins, a login in a Users path, a computer's name as a whole word; never anyone's name).
import { ownBridge } from "./ownBridge.js";

/* global PcName, pcScrub */
const core = () => (typeof PcName === "object" ? PcName.get() : null);
// device id -> its number (1, 2, 3 …), the one numbering
export function pcNumbers() { const m = core(); return m ? m.nums : new Map(); }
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
// Remove: the box says which computer and when it was last heard ("Remove Computer 2? Last heard today 14:05")
export function removePc(d, ctx) {
  if (!d || typeof TCloud !== "object") return;
  const w = pcWord(d.id, ctx), name = /^(This|Your) /.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
  return TCloud.revoke(d.id, name, "Last heard " + heardWords(d.last_seen));
}

// Help & support's map: each computer's label with its real names (the one place they are shown): {id, word, n, pcs, users}
export function pcMap(ctx) {
  const c = ctx || pcCtx(), all = (typeof PcName === "object" ? PcName.all() : []).filter((d) => !d.revoked);
  const uniq = (xs) => [...new Set(xs.map((x) => String(x || "").trim()).filter(Boolean))];
  return all.map((d) => { const i = d.info || {}, bt = i.beat || {}, br = Object.values(i.bridges || {}), parts = String(d.name || "").split(" · ");
    return { id: d.id, word: pcWord(d.id, c), n: c.nums.get(d.id) || 0,
      pcs: uniq([i.computer, bt.computer].concat(br.map((b) => b && b.computer), parts.length > 1 ? [parts[0]] : [])),
      users: uniq([i.user, bt.windowsUser].concat(br.map((b) => b && (b.user || b.windowsUser)), parts.slice(1))) }; })
    .sort((a, b) => a.n - b.n);
}
if (typeof globalThis === "object") globalThis.FCPcs = { pcNumbers, pcLabel, pcWord, pcSay, hereDev, ownDev, scrubPc, scrubAll, pcMap, heardWords };
