// One entry's exception never marks its batch-mates as set aside (next-zero-exceptions, item 3). Plain JavaScript, no
// imports; used by tally-ingest (server/tally-cloud/index.ts, posts_update) on every posting's results before they are
// kept, whatever the posting bridge's version.
//
// Tally answers an import request of N entries with counts only (CREATED, ALTERED, EXCEPTIONS; a LINEERROR names a
// master, never an entry). FinCom Bridge 2.5.20 and later reads back which entries Tally made (by FinCom's mark) and
// 2.5.32 parks only the entries not found when the read back found exactly as many as Tally made. But a bridge of 2.5.31
// or later also parks EVERY entry not confirmed when Tally excepted some with no word (post.go: exc > 0, no LINEERROR,
// not ok -> parked), including when the read back could not run (Tally's counter not known, too many dates, no answer):
// then all N are called "set aside in Import Exceptions" although Tally set aside only E of them.
//
// The rule here, per request (part: the same sentAt, batchEnd, batchN and counts): more entries parked than Tally's own
// count of exceptions means the bridge could not tell which ones Tally set aside, so NONE of them is kept as parked: each
// stays "needs review" (on the bridge's record, never sent again by itself) with words that say so, and FinCom's usual
// look in Tally's books by the FinCom mark settles each. An entry alone in its request, or a part whose parked entries
// are no more than Tally's count, is left exactly as the bridge said.
// attributeBatch(results) -> the number of results changed (in place)
export const BATCH_UNSURE = "Tally set aside some of the entries sent with this one and did not say which; FinCom does not count this one as set aside: it looks for it in Tally's books by its FinCom mark and marks it In Tally when found.";
export function attributeBatch(results) {
  const parts = new Map(), n0 = (v) => Math.max(0, Math.floor(Number(v) || 0));
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || typeof r !== "object" || r.kind === "master" || n0(r.batchN) < 2 || n0(r.exceptions) < 1) continue;
    const k = [r.sentAt, r.batchEnd, n0(r.batchN), n0(r.created), n0(r.altered), n0(r.exceptions), n0(r.errors), n0(r.ignored)].join("|");
    (parts.get(k) || parts.set(k, []).get(k)).push(r);
  }
  let n = 0;
  for (const rs of parts.values()) {
    const ex = n0(rs[0].exceptions), parked = rs.filter((r) => r.parked === true && r.ok !== true);
    if (parked.length <= ex) continue;
    for (const r of parked) {
      delete r.parked;
      r.batchUnsure = true;
      r.needsReview = true;
      if (!String(r.message || "").includes(BATCH_UNSURE)) r.message = (String(r.message || "").trim() + " " + BATCH_UNSURE).trim().slice(0, 1000);
      n++;
    }
  }
  return n;
}
