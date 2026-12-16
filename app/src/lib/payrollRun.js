// next-payroll-easy (the owner, 15-Dec-2026: "Can you make more arrangement that payroll entries be posted easily"): the
// steps FinCom runs by itself when Post <Month> to Tally is pressed on the Payroll page, before the posting itself
// (lib/payrollPost.js). No new kind of Tally request: the computer's state is FinCom's own record of the bridge's
// heartbeat (legacy tallyLine), and the read is the very one Update from Tally asks (legacy tallyUpdateNow), then FinCom's
// cloud copy brought in (LK.cloudFresh) and Tally's payroll read again from it (payrollPost.rereadEmployees).
//   computerNow(co, br, g)   {ok, wait, bad, words}: is the Tally computer on, with Tally and the company open (the
//                            computer only by its role, "the Tally computer": never its name or a login)
//   readLatest(co, o, g)     asks Tally's latest (Update now) and waits for it, saying how it goes (o.say), then brings it
//                            into the page: {ok, late, words}
// Loaded only with the Payroll page (its lazy chunk).
import { rereadEmployees } from "./payrollPost.js";
/* global tallyLine, tallyUpdateNow, LK, TCloud, S */
const G = {
  get tallyLine() { return typeof tallyLine === "function" ? tallyLine : undefined; },
  get tallyUpdateNow() { return typeof tallyUpdateNow === "function" ? tallyUpdateNow : undefined; },
  get LK() { return typeof LK === "object" ? LK : undefined; },
  get S() { return typeof S === "object" ? S : undefined; },
  get TCloud() { return typeof TCloud === "object" ? TCloud : undefined; },
  now: () => Date.now(), pause: (ms) => new Promise((r) => setTimeout(r, ms)),
};
export const POLL_MS = 3000, READ_MS = 180000;
// (review of d43c2619a) Tally's refusal still holding FinCom's id for a voucher: Approve posts the others as a new entry only
// once Tally's copy of the day was read 5 minutes after the send (payrollPost.FRESH_MS); the press waits that long, then
// reads Tally's day again. An object, so a test may shorten it (window.FinComPayroll.retire)
export const RETIRE = { ms: 5 * 60000 + 30000 };
const companyOf = (co, g) => { try { return (g.TCloud && g.TCloud.companyOf && g.TCloud.companyOf(co.id)) || co.postTo || co.tallyName || co.name || "the company"; } catch (e) { return (co && co.name) || "the company"; } };
const AGAIN = " FinCom looks again every few seconds and carries on by itself.";
// br: payrollPost.bridgeState(co, …) as the page has it
export function computerNow(co, br, g = G) {
  const b = br || {}, company = companyOf(co, g);
  if (b.state === "old") return { bad: true, words: String(b.words || "").replace(/\(.*? has /, "(the Tally computer has ") + "." };
  if (b.state === "none" && !b.retry) return { bad: true, words: String(b.words || "No Tally computer posts for " + company + " yet.") };
  if (b.state !== "ok") return { wait: true, words: "Finding the Tally computer that posts " + company + "…" };
  let l = null; try { l = g.tallyLine ? g.tallyLine(co) : null; } catch (e) { l = null; }
  const st = l && l.state;
  if (!l || st === "open") return { ok: true, words: "The Tally computer is on and Tally has " + company + " open." };
  if (st === "offline") return { wait: true, words: "The Tally computer is offline. Switch it on and open FinCom Bridge there." + AGAIN };
  if (st === "closed") return { wait: true, words: "Tally is not open on the Tally computer. Open Tally there with " + company + "." + AGAIN };
  if (st === "notopen") return { wait: true, words: company + " is not open in Tally on the Tally computer. Open it there." + AGAIN };
  if (st === "notanswering") return { wait: true, words: "Tally is not answering on the Tally computer (a window may be open in Tally). Close it there." + AGAIN };
  if (st === "paused") return { wait: true, words: "Reading from Tally is paused on the Tally computer. Resume it in FinCom Bridge there." + AGAIN };
  if (st === "stopped") return { wait: true, words: "Reading from Tally is stopped from FinCom for the Tally computer. Resume it on the Tally page." + AGAIN };
  return { ok: true, words: "The Tally computer is on and Tally has " + company + " open." };
}
export const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
// o: {say(words), label ("November 2026"), maxMs, stop() -> true to stop waiting}
export async function readLatest(co, o = {}, g = G) {
  const say = typeof o.say === "function" ? o.say : () => {}, label = o.label || "the month", max = Number(o.maxMs) || READ_MS;
  const line = () => { try { return g.tallyLine ? g.tallyLine(co) : null; } catch (e) { return null; } };
  const l0 = line(), before = Date.parse((l0 && l0.read) || "") || 0, t0 = g.now();
  try { if (g.tallyUpdateNow) g.tallyUpdateNow(co.id); } catch (e) { /* said below: the copy as it is */ }
  let late = false;
  if (l0) {
    say("Asked Tally for its latest employees and " + label + "’s day book…");
    for (;;) {
      await g.pause(POLL_MS);
      if (o.stop && o.stop()) return { ok: false, stopped: true, words: "Stopped." };
      const l = line(), at = Date.parse((l && l.read) || "") || 0;
      // next-fix-readwait: THIS company's last read newer than at the press is enough. l.reading is the bridge's "updating"
      // for its whole cycle (every company open on that computer, the full-year day book, then the upload): with two
      // companies open it stayed on long after this one was read (staging: read 11:37:19, updating until 11:54:48)
      if (l && at > before) break;
      if (g.now() - t0 >= max) { late = true; break; }
      say("Tally is reading its latest employees and " + label + "’s day book… " + mmss(g.now() - t0));
    }
  }
  say("Bringing Tally’s latest into FinCom…");
  try { if (g.LK && typeof g.LK.cloudFresh === "function") await g.LK.cloudFresh(true, true); } catch (e) { /* the copy as it is */ }
  if (o.stop && o.stop()) return { ok: false, stopped: true, words: "Stopped." };
  const e = await (g.reread || rereadEmployees)().catch(() => ({ ok: false }));
  if (o.stop && o.stop()) return { ok: false, stopped: true, words: "Stopped." };
  const n = e && e.ok ? e.employees.length : 0;
  if (late) return { ok: true, late: true, words: "FinCom Bridge was still busy after " + Math.round(max / 60000) + " minutes (it reads every company open on that computer); FinCom goes on with the books as last read" + (n ? " (" + n + " employees in Tally’s payroll)" : "") + "." };
  return { ok: true, words: "Read Tally’s latest" + (n ? ": " + n + " employees in Tally’s payroll" : "") + ", and " + label + "’s day book." };
}
