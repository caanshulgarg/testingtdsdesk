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
    if (!r || typeof r !== "object" || r.kind === "master" || n0(r.batchN) < 2 || n0(r.exceptions) + n0(r.errors) < 1) continue;
    const k = [r.sentAt, r.batchEnd, n0(r.batchN), n0(r.created), n0(r.altered), n0(r.exceptions), n0(r.errors), n0(r.ignored)].join("|");
    (parts.get(k) || parts.set(k, []).get(k)).push(r);
  }
  let n = 0;
  for (const rs of parts.values()) {
    const ex = n0(rs[0].exceptions), parked = rs.filter((r) => r.parked === true && r.ok !== true);
    if (parked.length <= ex) { n += pinPart(rs); continue; }
    for (const r of parked) {
      delete r.parked;
      r.batchUnsure = true;
      r.needsReview = true;
      if (!String(r.message || "").includes(BATCH_UNSURE)) r.message = (String(r.message || "").trim() + " " + BATCH_UNSURE).trim().slice(0, 1000);
      if (r.reason) r.reason = r.message;   // (next-post-autoheal: the page reads reason first)
      n++;
    }
    n += pinPart(rs);
  }
  return n;
}

// next-post-autoheal (05-Dec-2026, a bank posting: "created 9 of 10, exceptions 1: Ledger 'X' does not exist!" copied onto all
// ten rows, all ten "needs review" as a missing ledger for two weeks): one reply of Tally is never every entry's reason.
//   - The bridge pinned it (its read back by FinCom tag after the part, 2.5.20 / 2.5.32: the entries found are ok with
//     Tally's ids; the one not found carries its own line error): that entry's words name only its own error ("Tally's reply
//     for this entry: ..."), so it is not read as a batch-mate's.
//   - The bridge could not pin it (an older bridge, no read back, or a read back that did not run): no entry of the part
//     carries Tally's master words as its own; each not-ok one says the part was made only partly and that FinCom looks for
//     it by its FinCom tag (partial_batch); Tally's line kept aside (batchLineError) for the record.
export const BATCH_CHECK = "FinCom looks for this entry in Tally's books by its FinCom tag: found, it is marked In Tally; not found, it is sent again once by itself.";
const PART_RE = /^Tally's reply: created \d+ of \d+[^:]*/;
function pinPart(rs) {
  const n0 = (v) => Math.max(0, Math.floor(Number(v) || 0)), r0 = rs[0];
  if (n0(r0.created) + n0(r0.altered) < 1) return 0;
  const bad = rs.filter((r) => r.ok !== true), lines = (r) => (Array.isArray(r.lineError) ? r.lineError.filter(Boolean) : []);
  const pinned = rs.some((r) => r.readBack === true || r.readBackNotFound === true);
  let k = 0;
  if (pinned) {
    // the bridge's read back ran: the entry not found with its own line error is the one Tally set aside, in its own words
    for (const r of bad) {
      const le = lines(r), m = String(r.message || "");
      if (r.readBackNotFound !== true || !le.length || !PART_RE.test(m)) continue;
      let rest = m.replace(PART_RE, "");
      for (const e of le) { const at = rest.indexOf(e); if (at >= 0) rest = rest.slice(0, at) + rest.slice(at + e.length); }
      rest = rest.replace(/^[\s:|]*(and \d+ more)?[\s|]*/, "");
      r.message = ("Tally's reply for this entry: " + le.join(" | ") + (rest ? " " + rest : "")).replace(/\s+/g, " ").trim().slice(0, 1000);
      if (r.reason) r.reason = r.message;
      k++;
    }
    return k;
  }
  // nothing pinned: more entries not made than Tally's own count of exceptions and errors means it did not say which
  if (bad.length <= n0(r0.exceptions) + n0(r0.errors) + n0(r0.ignored)) return 0;
  for (const r of bad) {
    const le = lines(r), was = r.batchUnsure === true;   // (was: parked by a bridge that could not tell which, said above)
    if (le.length) { r.batchLineError = le; delete r.lineError; }
    r.batchUnsure = true;
    r.needsReview = true;
    r.message = ("Tally's reply: created " + n0(r0.created) + " of " + n0(r0.batchN) + ", exceptions " + n0(r0.exceptions) + (n0(r0.errors) ? ", errors " + n0(r0.errors) : "")
      + ". Tally set aside " + (n0(r0.exceptions) + n0(r0.errors) === 1 ? "one entry" : "some entries") + " sent together with this one and did not say which. " + (was ? BATCH_UNSURE : BATCH_CHECK)).slice(0, 1000);
    if (r.reason) r.reason = r.message;   // (the page reads reason first: never the batch's words)
    if (!was) k++;
  }
  return k;
}
