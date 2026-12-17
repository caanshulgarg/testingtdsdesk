// node tests/run_payroll_stuck_read.mjs - next-fix-payroll-stuck (staging 17-Dec-2026 ~13:45 IST, a client's November
// payroll): Post to Tally said for over 10 minutes "Part 1: FinCom is checking Tally's 30-Nov and will send it again by
// itself (about 2 minutes)" and never moved on. The Tally computer had read 30-Nov (migration 234's read back, handed and
// listed within two seconds, Tally's day the same as FinCom's copy), but a day read that finds Tally the same uploads
// nothing, so tally_days.at (all the page read) kept the day's last upload, older than the send. Made-up ids only.
//   1. readMonth: the day's read time is the latest of its upload and a read that found it the same (migration 235's
//      tally_days_read_at); a cloud without 235: tally_days alone, as before; a failed ask never fails the read
//   2. never silent: a day still not read 10 minutes after FinCom began waiting for it says so plainly (what FinCom waits
//      for, that nothing is sent twice, what to check on the Tally computer), and FinCom keeps checking by itself
// AUDIT_POST: another payrollPost.js (the code before the fix: parts 1 and 2 fail there).
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TPost = await import(pathToFileURL(process.env.AUDIT_POST || path.join(HERE, "..", "app", "src", "lib", "payrollPost.js")).href);
let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const CID = "cmadeup0042", BOOK = "b0000000-0000-0000-0000-000000000235", OLD = "2026-12-16T08:31:44.362Z", READ = "2026-12-17T08:27:44.365Z";
const gOf = (rpc) => {
  const asked = [];
  return { asked, TCloud: { st: { [CID]: { books: [{ book: BOOK, from: "2026-04-01" }] } }, rpc: rpc && (async (fn, a) => { asked.push(fn + " " + JSON.stringify(a)); return rpc(fn, a); }) },
    Cloud: { api: async (p) => (/^tally_days\?/.test(p) ? [{ day: "2026-11-30", at: OLD }] : []) } };
};
console.log("1. readMonth: a read that found the day the same counts as read");
{
  const g = gOf(async (fn) => (fn === "tally_days_read_at" ? [{ book_id: BOOK, day: "2026-11-30", at: READ }] : null));
  const m = await TPost.readMonth(CID, "202611", ["2026-11-30"], g);
  ok(m && m.dayAt["2026-11-30"] === READ, "30-Nov read at " + READ + " (Tally's day the same as FinCom's copy, nothing uploaded): " + (m && m.dayAt["2026-11-30"]));
  ok(g.asked.some((x) => x.startsWith("tally_days_read_at ") && x.includes(BOOK) && x.includes("2026-11-30")), "asked of the cloud for that book and day: " + g.asked.join(" | "));
  const g2 = gOf(async () => [{ book_id: BOOK, day: "2026-11-30", at: "2026-12-01T00:00:00.000Z" }]);
  ok((await TPost.readMonth(CID, "202611", ["2026-11-30"], g2)).dayAt["2026-11-30"] === OLD, "an older answer never makes the day older than its upload");
  const g3 = gOf(async () => { throw new Error("PGRST202 Could not find the function public.tally_days_read_at"); });
  const m3 = await TPost.readMonth(CID, "202611", ["2026-11-30"], g3);
  ok(m3 && m3.dayAt["2026-11-30"] === OLD, "a cloud without migration 235: tally_days alone, the read not failed");
  const g4 = gOf(async () => [{ book_id: "b-other", day: "2026-11-30", at: READ }, { book_id: BOOK, day: "2026-11-29", at: READ }]);
  ok((await TPost.readMonth(CID, "202611", ["2026-11-30"], g4)).dayAt["2026-11-30"] === OLD, "another book's or another day's read never counts for this day");
}

console.log("2. never silent: a day not read 10 minutes into the wait says so plainly, and FinCom keeps checking");
{
  const ID = "dc-tp-202611-" + CID + "-p3", SENT = "2026-12-16T11:59:39.000Z";
  const draft = () => ({ id: ID, dedupe: "payroll:202611", part: 3, parts: 3, vouchers: [{ id: ID, date: "2026-11-30" }], state: "failed", job: "j-madeup-0003",
    sent: { at: SENT, answered: "refused" }, results: { [ID]: { ok: false, state: "failed", said: "Tally's reply: created 0 of 1, exceptions 1", at: "2026-12-16T11:59:51.000Z" } } });
  const e = { id: "n1", dedupe: "payroll:202611", voucher: { period: "202611" } };
  const A = { Drafts: { save: async () => true } }, g = { Cloud: { api: async () => [{ id: "j-madeup-0003", status: "done" }] } };
  const asks = [];
  const o = (now) => ({ now, readMonth: async () => ({ dayAt: { "2026-11-30": OLD }, parts: {} }), askDay: async (c, ds) => { asks.push(ds.join()); return {}; } });
  const t0 = Date.parse("2026-12-17T08:17:00.000Z");
  let st = await TPost.settleParts({ id: CID }, e, [draft()], {}, A, g, o(t0));
  ok(st.checking && /^Part 3: FinCom is checking Tally’s 30-Nov and will send it again by itself/.test(st.waits[0] || ""), "at first: checking, the day asked: " + st.waits[0]);
  st = await TPost.settleParts({ id: CID }, e, [draft()], {}, A, g, o(t0 + 9 * 60000));
  ok(st.checking && /will send it again by itself/.test(st.waits[0] || ""), "9 minutes on: still the checking words");
  st = await TPost.settleParts({ id: CID }, e, [draft()], {}, A, g, o(t0 + 11 * 60000));
  const w = st.waits[0] || "";
  ok(st.checking && st.retryAt > 0 && !/about \d+ minutes/.test(w) && /30-Nov/.test(w) && /not (come in|in) yet/.test(w) && /twice/.test(w) && /FinCom Bridge/.test(w) && /open in Tally/.test(w) && /by itself/.test(w),
    "11 minutes on, no read: said plainly (what it waits for, nothing sent twice, what to check), still checking by itself: " + w);
  ok(asks.length >= 2 && asks.every((x) => x === "2026-11-30"), "the day asked again while waiting: " + asks.join(" | "));
  const st2 = await TPost.settleParts({ id: CID }, e, [draft()], {}, A, g, Object.assign(o(t0 + 12 * 60000), { readMonth: async () => ({ dayAt: { "2026-11-30": READ }, parts: {} }) }));
  ok(!st2.waits.length && st2.drafts[0].sent.answered === "gone", "once the day is read (the same as FinCom's copy, part 3 not there): settled, nothing waits");
}

console.log("3. the page stops checking after its limit: where it stands and what to press, never a promise it no longer keeps");
{
  const PR = await import(pathToFileURL(path.join(HERE, "..", "app", "src", "lib", "payrollRun.js")).href);
  const a = typeof PR.stopWaitWords === "function" ? PR.stopWaitWords(TPost.stallWords(3, "2026-11-30"), "Nov") : "";
  const b = typeof PR.stopWaitWords === "function" ? PR.stopWaitWords("Part 3: FinCom is checking Tally’s 30-Nov and will send it again by itself (about 2 minutes).", "Nov") : "";
  ok(/has not come in yet/.test(a) && !/goes on by itself/.test(a) && /stopped waiting after 20 minutes/.test(a) && /twice/.test(a) && /Press Post Nov to Tally again later/.test(a), "the long wait: " + a);
  ok(/^Part 3: FinCom is checking Tally’s 30-Nov: not read yet\. This page stopped waiting/.test(b) && !/by itself \(about/.test(b), "the short wait: " + b);
}

console.log((fails ? fails + " FAILED" : "all " + n + " passed"));
process.exit(fails ? 1 : 0);
