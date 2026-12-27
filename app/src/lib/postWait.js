// Why a posting of FinCom's cloud still waits, for the Post page's words (src/js/62-post-reasons postStatus codes 4 and 5;
// next-posting-never-stuck). Read from what the posting's own bridge said in its last beat (tally_devices.info.bridges, as
// TLight and the Tally page read them): Tally closed, the company not open in its Tally, the Tally computer off (the bridge
// not heard from for three of its own beats, as devState says offline) or Tally busy. "" when the beat explains nothing: the posting's own words then. The owner
// (23-Nov-2026): "warnings say just 'Tally is closed'", plain and short, no computer and no Windows user named, and no new
// warnings in posting (an old bridge is allowed and not said). The cloud's 2-hour "restart FinCom Bridge" is never shown while
// the bridge says Tally is closed. Its own file, with the Post page's (nothing of it in legacy.js).
import { tallyDevs } from "./tallyState.js";

const norm = (x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase();

// the posting's bridge as its computer last told the cloud: {online, tally, open} or null
function bridgeOf(job, devs, now) {
  const id = (job && (job.taken_by || job.target_bridge)) || "";
  if (!id) return null;
  for (const d of devs) {
    const b = (((d && d.info) || {}).bridges || {})[id];
    if (!b) continue;
    // (as src/js/49 devState: the bridge's own beat interval, 10 s to 10 minutes, 60 s when not said; its time from the
    // cloud's clock, corrected for this computer's (TallyClock); off after three beats missed and 30 s more)
    const at = Date.parse(b.at || "") || 0, every = Math.max(10, Math.min(600, Number(b.every || ((d.info || {}).beat || {}).every) || 60));
    const skew = typeof TallyClock === "object" && TallyClock && TallyClock.skew ? TallyClock.skew() : 0, seen = Math.min(now, at + skew);
    return { online: !!at && now - seen <= (3 * every + 30) * 1000, tally: b.tallyState || (b.tally ? "open" : "closed"), open: [].concat(b.open || []) };
  }
  return null;
}
// next-handover (the owner's "Yes" of 17-Dec-2026): a posting another computer of the firm took over (the cloud keeps
// timing.handedOver once that computer proved in its Tally that it holds the same books) says so, naming neither computer
export const POST_MOVED = "Moved to another computer of the firm that has the same books open";
const movedOf = (job) => !!(job && job.timing && typeof job.timing === "object" && job.timing.handedOver);
// next-zero-exceptions: a posting whose entries need a newer bridge (a voucher type Tally numbers by hand) says so, whatever
// its bridge's beat says (tally-ingest writes it: server/tally-cloud/handover.js needsWords): any computer that has that
// bridge posts it
export const NEEDS_RX = /^Needs FinCom Bridge \d+\.\d+\.\d+ or later \u2014 /;
const verN = (v) => String(v || "").split(".").map((n) => parseInt(n, 10) || 0);
const atLeast = (a, b) => { const x = verN(a), y = verN(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return true; };
// the posting's own bridge, as its computer last told the cloud, of the version the words name
function bridgeCan(job, devs) {
  const id = (job && (job.taken_by || job.target_bridge)) || "", need = (/^Needs FinCom Bridge (\d+\.\d+\.\d+)/.exec(String(job.message || "")) || [])[1];
  if (!id || !need) return false;
  for (const d of devs || []) { const b = (((d && d.info) || {}).bridges || {})[id]; if (b) return !!b.version && atLeast(b.version, need); }
  return false;
}
function waitWhy(job, devs, now) {
  if (!job || !["waiting", "taken", "running"].includes(job.status)) return "";
  // sub-users (migration 289): its maker lost the client; it waits for an Admin, whatever the computers do
  if (job.status === "waiting" && (job.access_held_at || /^Held for an Admin\b/.test(String(job.message || "")))) return "Held for an Admin: nothing of it was sent to Tally. An Admin sends it on or cancels it.";
  // (third review L2) only while the posting's own bridge cannot take it: a bridge that can says its real reason (Tally closed...)
  if (job.status === "waiting" && NEEDS_RX.test(String(job.message || "")) && !bridgeCan(job, devs || tallyDevs())) return String(job.message);
  const b = bridgeOf(job, devs || tallyDevs(), now), co = String(job.company || "the company").trim();
  if (!b) return "";
  // next-any-computer (the owner, 18-Dec-2026: "Anyone opening Tally and FinCom can post that entry"; the review's rule): the
  // computer that started it on, but Tally closed or the company not open there: any other computer of the firm whose FinCom
  // Bridge has the company open takes it over at once. That computer off: the firm's owner is asked once (Post page), as it
  // could post its own copy if it comes back without the internet
  const any = job.status === "waiting" ? ", on that computer or any other computer of the firm with FinCom Bridge (it takes it over at once)" : "";
  if (!b.online) return "The Tally computer is off. Turn it on, then open Tally and " + co + "." + (job.status === "waiting" ? " Or the firm's owner can move it to another computer of the firm that has " + co + " open (Post page)." : "");
  if (b.tally === "closed") return "Tally is closed. Open Tally and " + co + any + ".";
  if (b.tally === "busy") return "Tally is busy. Close any report or pop-up in Tally.";
  if (job.company && !b.open.some((o) => norm(o) === norm(job.company))) return co + " is not open in Tally. Open Tally and " + co + any + ".";
  return "";
}
export function postWaitWhy(job, devs, now = Date.now()) {
  const w = waitWhy(job, devs, now);
  // (Tally busy keeps its own words first: the Post page reads them as "still being taken")
  return w && movedOf(job) && !/^Tally is busy/.test(w) ? POST_MOVED + ". " + w : w;
}
// The posting's own words, for when its beat explains nothing (review of 76d6c030e): never a computer or Windows user named
// in them. The cloud writes those in through tally_bridge_words (migration 174's 4a "Still waiting after 6 hours (since …)
// for <computer · user>, which started it …", "Started on <…>", "Moved to <…>", "Held: <…> was posting this"); those are
// put in plain words with no names, and any other words naming a computer, a Windows user or a computer key's name the
// app knows (tally_devices) are left out: "" (the page's own words then)
const NAMED = [
  // (next-any-computer: 174's words, still on a posting until migration 239's cron rewrites them: put as 239 says them)
  [/^Still waiting after 6 hours \(since ([^)]*)\) for .+?, which started it .*?Open (.+) in Tally there\.?$/s, (m) => "Still waiting after 6 hours (since " + m[1] + "). Open " + m[2] + " in Tally on any computer of the firm with FinCom Bridge 2.5.33 or later: it finishes this posting there, looking in Tally first, so nothing is sent twice"],
  [/^No word from the FinCom Bridge on this posting for 2 hours, though the bridge is running: put back for the same bridge \(it is never posted from another computer\)\.\s*/s, () => "No word from the FinCom Bridge on this posting for 2 hours: put back in the queue; any computer of the firm with FinCom Bridge and the company open in Tally takes it. If it stays so, restart FinCom Bridge on that computer"],
  [/^Started on .+?, and that FinCom Bridge can no longer post/s, () => "The FinCom Bridge that started it can no longer post. Check in Tally: Mark posted what is there, then post the rest again"],
  [/^Moved to .+? \(the same Windows user, the same computer\)/s, () => "Moved to another FinCom Bridge on the same computer: the bridge it was for can no longer post"],
  [/^Queued: posts by itself when (.+) is opened in Tally on .+? with FinCom Bridge\.?$/s, (m) => "Queued: posts by itself when " + m[1] + " is opened in Tally on a computer with FinCom Bridge"],
  [/^Held: .+? was posting this and can no longer post/s, () => "Held: the FinCom Bridge that was posting this can no longer post; how far it got is not known. Check in Tally: Mark posted what is there, release the rest (Not in Tally)"],
];
function waitMsg(job, devs) {
  const m = String((job && job.message) || "");
  for (const [re, f] of NAMED) { const x = m.match(re); if (x) return f(x); }
  // (any other words: the names left out, the rest kept: src/js/62 postNameScrub, which every page loads; the company's
  // own name never cut, even when a computer key is called so; review of bb00ebcee)
  return postNameScrub(m, [job && job.company], devs || tallyDevs());
}
export function postWaitMsg(job, devs) {
  const m = waitMsg(job, devs);
  if (!movedOf(job) || /^Moved to another computer of the firm/.test(m)) return m;
  return POST_MOVED + (m && !/^(Taken by|Posting|Starting)\b/i.test(m) ? ": " + m : "");
}
if (typeof window === "object") window.postWaitMsg = (job) => { try { return postWaitMsg(job); } catch (e) { return ""; } };
if (typeof window === "object") window.postWaitWhy = (job) => { try { return postWaitWhy(job); } catch (e) { return ""; } };
