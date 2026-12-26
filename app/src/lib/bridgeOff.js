// UX wave 2 (the first-time audit: postings sat "waiting" for days while the FinCom Bridge that posts them was off, and
// nothing told the person). Two things, page-side only, from what FinCom already reads:
//   1. before a posting is queued in FinCom's cloud (src/js/24 Bridge.post, its cloud branch, asks globalThis.FCOffAsk):
//      the bridge that will post it (TCloud.postThrough, the posting's own rule) not heard for more than 3 minutes ->
//      "FinCom Bridge is off on Office computer: your entries will wait until it's back", with "Post anyway (they'll wait)"
//      or Cancel. The computer is said by its label only (PcName.label: "this computer", "Computer 2", the name a person gave
//      it), never its Windows name or a login. A bridge answering this browser with the company open: nothing asked.
//      The answer is kept for the client a little while, so one press that sends several postings asks once;
//   2. Home's line for postings still waiting for Tally after an hour (CloudJobs, the Post page's own list):
//      "N entries waiting for Tally since …" (waitingLine).
//   3. (next-fix-stuck-postings) a posting FinCom's cloud failed after waiting over 6 hours for a bridge that never took it
//      (assistant-night's postings sweep, server/assistant-night/postsweep.js: "FinCom Bridge was off for over 6 hours, so
//      this was not posted. Send it again when the bridge is on."): its reason on Post to Tally is those words, never
//      "Tally said", and its button is Send again (the existing Retry, CloudJobs.retry: the same posting queued again
//      under its id, FinCom's own checks first); Home names the clients with such postings (offFailedLines).
// Nothing new is asked of the bridge, of Tally or of FinCom's cloud.
import { ledgersLacking, groupGuess, lacksAsk, lacksWords } from "./tallyLacks.js";
/* global TCloud, Bridge, PcName, askConfirm, esc, bridgeLive, CloudJobs, fmtDateTime, POST_REASONS */
export const OFF_MS = 3 * 60000;
const said = {};
const pending = {};   // cid -> {yes, at}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// the bridge that will post this client's entries, when it has not been heard for over 3 minutes: {label, at} | null
export function bridgeOffFor(co, now = Date.now()) {
  try {
    if (!co || typeof TCloud !== "object" || !TCloud.on() || typeof TCloud.postThrough !== "function") return null;
    if (typeof bridgeLive === "function" && bridgeLive(co)) return null;
    const r = TCloud.postThrough(co);
    if (!r || !r.device) return null;
    const at = Date.parse(r.at || "") || 0;
    if (!at || now - at <= OFF_MS) return null;   // (never heard at all: nothing known to say; the Post page says it)
    const label = typeof PcName === "object" && PcName.label ? PcName.label(r.device.id) : "the Tally computer";
    return { label: label || "the Tally computer", at };
  } catch (e) { return null; }
}
export const offWords = (x) => "FinCom Bridge is off on " + x.label + ": your entries will wait until it's back";
// true: go on (on, or the person chose Post anyway); false: the person chose Cancel
export async function offAsk(co) {
  const x = bridgeOffFor(co);
  if (!x || typeof askConfirm !== "function") return true;
  const k = co.id, s = said[k];
  if (s && Date.now() - s.at < (s.yes ? 10 * 60000 : 15000)) return s.yes;
  // (review) one question per client at a time: a second posting at the same moment waits for the same answer (two
  // questions in the one confirm box would leave the first unanswered for ever)
  if (pending[k]) return pending[k];
  const e = typeof esc === "function" ? esc : (t) => String(t);
  const heard = x.at && typeof fmtDateTime === "function" ? " It was last heard " + fmtDateTime(x.at) + "." : "";
  const p = pending[k] = askConfirm({ title: cap(offWords(x)), ok: "Post anyway (they'll wait)",
    body: '<p data-bridge-off="">' + e(heard.trim()) + " Turn that computer on and start FinCom Bridge there. Or post now: the entries go to Tally by themselves once it is back.</p>" });
  let yes = false;
  try { yes = !!(await p); } finally { delete pending[k]; }
  said[k] = { yes, at: Date.now() };
  return yes;
}
// ---------- 3. failed by the postings sweep: the words and Send again
// (next-fix-tally-audit, TALLY-01) and the sweep's real reasons: not linked yet, paused, the company not open, the computer off
export const OFF_FAILED = /^(FinCom Bridge was off|Tally could not be reached) for over 6 hours|^Not posted: for over 6 hours |^Posting into Tally is not allowed for this posting now: (the company isn't linked to a Tally company yet|posting into .+ is paused on the Tally page)/;
// (TALLY-04) a posting once taken and quiet for a week, failed by the sweep: look in Tally first (part of it is there)
export const STUCK_FAILED = /^Stopped waiting on .+?: \d+ of \d+ entr(y is|ies are) in Tally/;
const cutAt = (s, re) => { const i = s.search(re); return i < 0 ? s : s.slice(0, i); };
export const offFailed = (j) => !!j && j.status === "failed" && OFF_FAILED.test(String(j.message || ""));
// the reason Post to Tally gives (src/js/62's table, POST_REASONS: a message it does not know reads "Tally said: …" with no
// button); "stopped", again: the entries go again with Send again
export function offReason() {
  try {
    if (typeof POST_REASONS === "undefined" || !Array.isArray(POST_REASONS) || POST_REASONS.some((r) => r && r.id === "bridgeoff")) return;
    // the reason is the sweep's own first sentence, the fix its last (the old words: as before)
    POST_REASONS.unshift({ id: "bridgeoff", kind: "stopped", again: true, re: OFF_FAILED, seen: "Tally could not be reached for over 6 hours (…), so this was not posted. … · Not posted: for over 6 hours … · Posting into Tally is not allowed for this posting now: the company isn't linked …",
      reason: (m) => cutAt(String(m.input), /\.\s+(Send |Nothing was posted)/), fix: (m) => { const f = String(m.input).match(/(Nothing was posted; s|S)end it again.*$/); return f ? f[0].replace(/^Nothing was posted; s/, "S") : "Send it again."; } },
      { id: "stuckstop", kind: "stopped", again: false, re: STUCK_FAILED, seen: "Stopped waiting on …: 2 of 4 entries are in Tally; the other 2 were not finished: …",
        reason: (m) => cutAt(String(m.input), /\.\s+Look in Tally/), fix: "Look in Tally before you send it again: mark posted what is there, then send the rest again." });
  } catch (e) { /* the reasons come later: Post asks again */ }
}
offReason();
// Home's reason for such a posting (TALLY-01): the sweep's reason without its lead-in and its fix
export function offWhy(msg) {
  const m = String(msg || "");
  if (/^(FinCom Bridge was off|Tally could not be reached) for over 6 hours/.test(m)) return "Tally could not be reached for over 6 hours";
  return cutAt(m.replace(/^Not posted: |^Posting into Tally is not allowed for this posting now: /, ""), /\.\s+(Send |Nothing was posted)/);
}
// Home: one line a client with such postings, newest client first: [{cid, n, jobs}] (a posting dismissed, or finished by a
// later posting, is not counted)
export function offFailedLines(list) {
  const by = new Map();
  for (const j of [].concat(list || [])) {
    if (!offFailed(j) || j.dismissed_at) continue;
    try { if (typeof CloudJobs === "object" && CloudJobs.absorber && CloudJobs.absorber(j)) continue; } catch (e) { /* counted */ }
    const g = by.get(j.client_id) || { cid: j.client_id, n: 0, jobs: 0, at: "", why: "" };
    g.n += Math.max(1, (Number(j.n) || 0) - (Number(j.done) || 0)); g.jobs++; if (String(j.updated_at || "") >= g.at) { g.at = String(j.updated_at || ""); g.why = offWhy(j.message); }
    by.set(j.client_id, g);
  }
  return [...by.values()].sort((a, b) => b.at.localeCompare(a.at));
}
export function offFailedNow() { try { return typeof CloudJobs === "object" ? offFailedLines(CloudJobs.list) : []; } catch (e) { return []; } }
if (typeof globalThis === "object") Object.assign(globalThis, { FCOffFailed: offFailed });
// next-no-exceptions: every posting's masters checked before it goes (lib/preSendGlue.js, loaded on the first posting);
// the check not there or failing: the posting goes as it was
const preSendRun = async (payload, co, refused) => { try { return await (await import("./preSendGlue.js")).run(payload, co, refused); } catch (e) { return payload; } };
// next-zero-exceptions: then every other reason Tally sets an entry aside (lib/zeroExcGlue.js, loaded on the first posting)
const zeroRun = async (payload, co, refused, viaCloud) => { try { return await (await import("./zeroExcGlue.js")).run(payload, co, refused, viaCloud); } catch (e) { return payload; } };
// next-accuracy-checks: then the accuracy checks (GST rate and heads, TDS, a bill again; lib/accCheckGlue.js)
// (failing open: the posting goes as it was, and the console says the check was skipped)
const accRun = async (payload, co, refused) => { try { return await (await import("./accCheckGlue.js")).run(payload, co, refused); } catch (e) { try { console.warn("FinCom: the check before posting was skipped:", e); } catch (x) { /* */ } return payload; } };
if (typeof globalThis === "object") Object.assign(globalThis, { FCAccCheck: accRun, FCZeroExc: zeroRun, FCPreSend: preSendRun, FCOffAsk: offAsk, FCBridgeOff: bridgeOffFor, FCTallyLacks: { ledgersLacking, groupGuess, lacksAsk, lacksWords } });

// ---------- Home: postings waiting for Tally for more than an hour
export const WAIT_MS = 60 * 60000;
export function waitingLong(list, now = Date.now()) {
  const js = [].concat(list || []).filter((j) => j && j.status === "waiting" && !j.dismissed_at && now - (Date.parse(j.created_at || "") || now) > WAIT_MS);
  if (!js.length) return null;
  const n = js.reduce((a, j) => a + Math.max(1, (Number(j.n) || 0) - (Number(j.done) || 0)), 0);
  const since = js.map((j) => Date.parse(j.created_at)).sort((a, b) => a - b)[0];
  return { n, since, jobs: js.length };
}
export function waitingLine(now = Date.now()) {
  try {
    if (typeof CloudJobs !== "object") return null;
    // (the list as FinCom last read it: a client opened, the Post page, the bell; Home reads nothing of its own)
    return waitingLong(CloudJobs.list, now);
  } catch (e) { return null; }
}
