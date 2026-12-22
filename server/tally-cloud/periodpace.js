// next-fast-entries (the owner's "Yes to both", 07-Nov-2026): how many days of the period FinCom hands a bridge in one
// beat answer, and the bridge's own speed kept from its beat for the page's "about N min left". Pure functions here; the
// database call (tally_period_next_paced, migration 98, unchanged) is in index.ts.
//   - by day 3 days an answer, outside the computer's office hours 30 (ROUND 103, unchanged);
//   - a bridge whose beat says its fast read is on (periodPull.fast.on === true: FastEntries, off by default) is handed
//     up to 30 by day too: it reads them as one window, each request still stopped at 2 s, postings first, idle only;
//   - the pace said to the database (p_night, the status line's "night"/"day") stays the computer's own hours: a fast
//     bridge by day is not called "night".

export const DAY_MAX = 3;
export const WIDE_MAX = 30;

// the beat says the bridge reads windows of days (its FastEntries switch)
export function fastOn(beat) {
  const f = beat && typeof beat === "object" && beat.periodPull && typeof beat.periodPull === "object" ? beat.periodPull.fast : null;
  return !!(f && typeof f === "object" && f.on === true);
}

// next-speed (the speed plan, #1): Tally left alone this long (the beat's typing gate quiet, lightIdle in index.ts). A bridge
// reads at most 3 by day unless the answer says night or its FastEntries is on (bridge-go/daypull.go applyPeriodDays), so
// a wide list by day goes only with periodNight in the answer (index.ts, catchUp below)
export const QUIET_WIDE_MS = 60000;

// {max, night, catchUp}: the days an answer, and the pace said to the database. quietMs: how long Tally has been left alone (a
// number; anything else, as from an older beat, is not quiet). next-auto-read (the owner, 19-Dec-2026: "I want 100%
// reading"): by day, Tally left alone a minute and no posting waiting for the computer (posting), the answer takes the
// night's size and says catchUp: the beat answer then says periodNight while it lists days, so today's bridge reads them
// at its night pace (its own rules before every request unchanged: 2 s stop, one in flight, postings first, the typing
// gate). The next beat that sees typing or a posting goes back to 3 days by day. The database's pace stays the hours'
export function periodPace(night, beat, quietMs, posting = false) {
  const n = night === true, quiet = typeof quietMs === "number" && quietMs >= QUIET_WIDE_MS;
  const catchUp = !n && quiet && posting !== true;
  return { max: n || fastOn(beat) || catchUp ? WIDE_MAX : DAY_MAX, night: n, catchUp };
}

// the bridge's speed per company from its beat, only while its fast read is on (review of 0de692f49, 1 and 7):
// periodPull.fast.speed [{company, guid, perMin}] -> [{company, guid, perMin}], at most 5, whole numbers 1..100000, a
// company name and a GUID each; anything else dropped (a bridge with the switch off reports none and none is kept)
export function speedOf(beat) {
  if (!fastOn(beat)) return [];
  const l = beat.periodPull.fast.speed;
  if (!Array.isArray(l)) return [];
  const out = [];
  for (const v of l) {
    if (out.length >= 5) break;
    const n = Math.floor(Number(v && v.perMin));
    const company = typeof (v && v.company) === "string" ? v.company.trim() : "", guid = typeof (v && v.guid) === "string" ? v.guid.trim().toLowerCase() : "";
    if (company && company.length <= 200 && guid && guid.length <= 100 && n >= 1 && n <= 100000) out.push({ company, guid, perMin: n });
  }
  return out;
}

// each speed as the book it is for: the book FinCom keeps under that company name (bookOf) whose recorded company GUID
// (guidOf) is the bridge's; a book with no GUID recorded, another GUID, or a lookup that fails: left out. [{book, perMin}]
export async function speedBooks(speeds, bookOf, guidOf) {
  const out = [];
  for (const s of speeds) {
    try {
      const book = await bookOf(s.company);
      if (!book || out.some((x) => x.book === book)) continue;
      const g = String((await guidOf(book)) || "").trim().toLowerCase();
      if (g && g === s.guid) out.push({ book: String(book), perMin: s.perMin });
    } catch { /* left out */ }
  }
  return out;
}

// review (6): a database without tally_period_next_paced: the older tally_period_next takes its pace from p_max (more
// than 3 is "night"), so by day it is asked at most 3 (a fast bridge's day is never recorded as night), at night only
// the room left (never more than fits)
export function olderNextMax(room, night) {
  const r = Math.max(0, Math.floor(Number(room) || 0));
  return night === true ? r : Math.min(3, r);
}

// fast-entries-on (22-Dec-2026, the limit check): a bridge reading windows joins the consecutive days ONE answer lists
// for a book into one FinComWindowHeads request (bridge-go/fastentries.go fastPlan), so the days handed out per book
// per answer bound the window. Kept at about FAST_ROWS heads by the book's busiest known day (Tally answered a
// 2,216-entry day's heads in 376 ms: 3,000 is about 0.5 s, the bridge's own FastEntriesWindowRows), never under the
// 3 a default bridge gets by day; a book with no count known yet: FAST_UNKNOWN_DAYS, the same 3 (a 2,216-entry day
// book's first window about 1.1 s, not 7 days' 2.6 s): wider windows only once a real count is known
export const FAST_ROWS = 3000;
export const FAST_UNKNOWN_DAYS = 3;
export function fastDays(busiest) {
  const b = Math.floor(Number(busiest));
  if (!Number.isFinite(b) || b <= 0) return FAST_UNKNOWN_DAYS;
  return Math.max(DAY_MAX, Math.min(WIDE_MAX, Math.floor(FAST_ROWS / b)));
}
