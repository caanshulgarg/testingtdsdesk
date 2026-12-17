// next-payroll-easy (the owner, 15-Dec-2026: "Can you make more arrangement that payroll entries be posted easily"): the
// steps FinCom runs by itself when Post <Month> to Tally is pressed on the Payroll page, before the posting itself
// (lib/payrollPost.js). No new kind of Tally request: the computer's state is FinCom's own record of the bridge's
// heartbeat (legacy tallyLine), and the read is the very one Update from Tally asks (legacy tallyUpdateNow), then FinCom's
// cloud copy brought in (LK.cloudFresh) and Tally's payroll read again from it (payrollPost.rereadEmployees).
//   computerNow(co, br, g)   {ok, wait, bad, words}: is the Tally computer on, with Tally and the company open (the
//                            computer only by its role, "the Tally computer": never its name or a login)
//   readLatest(co, o, g)     asks Tally's latest (Update now) and waits for it, saying how it goes (o.say), then brings it
//                            into the page: {ok, late, words}; o.quick (the one press): waits o.maxMs (QUICK_MS) at most,
//                            then goes on with the books as last read, said with when (old: before today)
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
// next-auto-finish (the owner, 16-Dec-2026: "payroll entry should not wait for tally update.. both are separate process.. it
// should go at any cost"): the one press asks Tally's latest (Update now) and waits for it a few seconds at most; the checks
// and the duplicate guard then run on the books as last read, and the step says plainly when those are older than today
export const QUICK_MS = 6000;
// how long the one press keeps checking an earlier send in Tally's day by itself before it says where it stands
export const FINISH_MS = 20 * 60000;
// next-fix-payroll-stuck: the words when this page stops checking after FINISH_MS with Tally's day still not read: where it
// stands, that nothing went twice, and what to press (Post again is safe: nothing is sent until that day is read)
export const stopWaitWords = (wait, mon) => String(wait || "").replace(/\s*FinCom goes on by itself[^.]*\.\s*$/, "").replace(/\s*and will send it again by itself \(about \d+ minutes\)\./, ": not read yet.").trim()
  + " This page stopped waiting after " + Math.round(FINISH_MS / 60000) + " minutes; nothing was sent to Tally twice. Press Post " + (mon || "") + " to Tally again later: FinCom checks that day first, then posts.";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// when the books were last read from Tally, as the person reads it, in India time whatever the computer's clock zone ("today
// at 14:05 IST", "on 15-Dec-2026 at 09:30 IST"), and whether they are too old to trust without saying so (old): read more
// than an hour ago, before today, or before the month's last posting (lastSend, ms). "" when FinCom has no time for it
const IST = 5.5 * 3600000;
export function readWhen(readIso, nowMs, lastSend) {
  const t = Date.parse(String(readIso || ""));
  if (!Number.isFinite(t)) return { words: "", old: true };
  const d = new Date(t + IST), n = new Date(nowMs + IST), p = (x) => String(x).padStart(2, "0"), hm = p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " IST";
  const same = d.toISOString().slice(0, 10) === n.toISOString().slice(0, 10);
  const before = Number(lastSend) > 0 && t < Number(lastSend);
  return { words: same ? "today at " + hm : "on " + p(d.getUTCDate()) + "-" + MON[d.getUTCMonth()] + "-" + d.getUTCFullYear() + " at " + hm, old: !same || nowMs - t > 3600000 || before, before };
}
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
  if (late && o.quick) {
    // next-auto-finish: never waited for; the books as last read, said with when, plainly older than today when they are
    const l1 = line(), w = readWhen((l1 && l1.read) || (l0 && l0.read), g.now(), o.lastSend);
    return { ok: true, late: true, old: w.old, words: "Asked Tally for its latest; it reads it on its own while FinCom goes on. Checked and posted on the books as last read" + (w.words ? " (" + w.words + ")" : "") + (n ? ", " + n + " employees in Tally’s payroll" : "") + "." +
      (w.old ? " Those books were read " + (w.before ? "before this month’s last posting" : w.words ? "over an hour ago" : "at a time FinCom does not know") + ": anything entered in Tally since is not in them." : "") };
  }
  if (late) return { ok: true, late: true, words: "FinCom Bridge was still busy after " + Math.round(max / 60000) + " minutes (it reads every company open on that computer); FinCom goes on with the books as last read" + (n ? " (" + n + " employees in Tally’s payroll)" : "") + "." };
  return { ok: true, words: "Read Tally’s latest" + (n ? ": " + n + " employees in Tally’s payroll" : "") + ", and " + label + "’s day book." };
}
