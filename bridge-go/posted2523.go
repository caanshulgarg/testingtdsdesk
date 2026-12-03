package main

// FinCom Bridge 2.5.23 (next-fix-post-readback; the owner's "fix bridge hold" of 03-Dec-2026). An entry posted to Tally
// comes back to FinCom by a read of its day (182's read back). When this bridge had stopped that day at 2 s, it held the
// day here for 24 hours (daystop2516.go) and refused every hand-out of it (dayRetry), so the posted entry did not come
// back until the hold was over, though FinCom's own hold is 1 hour, then 3 hours (migration 222).
// Now FinCom marks the hand-out of a posted day ("posted": the post's own time, migration 227; an older cloud sends no
// mark). A day so marked is read ONCE despite this bridge's own hold, and despite the company's hour brake:
//   - once per mark: the mark is spent when the day's first request goes (pullBegin), not when it is listed, and kept in
//     period-upload.json ("posted") across restarts; the same mark again (no new post) is refused as before, so there is
//     never a loop: one read per post, and FinCom hands a posted day once per post;
//   - the same day read as always (FinComDayHeads and the entries it lacks): no new request, nothing else asked of
//     Tally; every request under its 2 s stop; the heavy tier (Tally left alone a minute) as for any held day; postings
//     first, one request in flight, Pause, the typing gate and every other condition of pullMayAsk as before;
//   - a 2 s stop of that read holds the day 24 hours afresh (pullStopDay as before); a read whole drops the hold (pullFinish);
//   - the brake (3 days of the company stopped within an hour) gives way to it: the posting a moment ago showed Tally
//     answering for the company, the cost is one read bounded by the 2 s stop, and a Tally that does not answer at all is
//     still held by the conditions that are about that (retryWait, tallyBusy, notAnswering, the holds of keepHoldWhy).
// No AI, no new request, nothing written to tally.ini.

import (
	"strings"
	"time"
)

// the hand-out's mark: a string of at most 60 letters; anything else (none, a boolean, a number) is no mark. A boolean
// would not do: it cannot tell a new post from the same hand-out given again
func postedMarkOf(e M) string {
	s, ok := e["posted"].(string)
	if !ok {
		return ""
	}
	return cutRunes(strings.TrimSpace(s), 60)
}

const postedKeep = 7 * 24 * time.Hour // a spent mark is kept a week (FinCom's hold is 24 hours at most)

// the mark spent for the day ("" none)
func postedSpent(it pullItem) string {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return str(pull.posted[it.key()]["mark"])
}

// the hand-out carries a mark not spent yet: it may pass this bridge's own hold and the brake
func postedFresh(it pullItem) bool {
	if it.Posted == "" {
		return false
	}
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return str(pull.posted[it.key()]["mark"]) != it.Posted
}

// the brake gives way: a fresh mark, or the read its mark was spent on, going now
func postedGoing(it pullItem) bool {
	if it.Posted == "" {
		return false
	}
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if str(pull.posted[it.key()]["mark"]) != it.Posted {
		return true
	}
	w := pull.work
	return w != nil && w.began && w.it.key() == it.key() && w.it.Posted == it.Posted
}

// under pull.mu (pullBegin): the day's first request goes: its mark is spent
func postedSpendLocked(it pullItem) {
	if it.Posted == "" || str(pull.posted[it.key()]["mark"]) == it.Posted {
		return
	}
	pull.posted[it.key()] = M{"mark": it.Posted, "atN": nowFn().UnixNano()}
	pull.logs = append(pull.logs, "Older entries of "+it.Company+": "+liveDay(it.Day)+" is read once for an entry posted on it (FinCom marked it posted), though Tally was slow for it lately")
	pullSaveLocked()
}

// under pull.mu: spent marks kept a week, at most 500 (the oldest go first)
func postedTrimLocked() {
	now := nowFn().UnixNano()
	for k, e := range pull.posted {
		if now-toI64(e["atN"]) > int64(postedKeep) || toI64(e["atN"]) > now+int64(time.Hour) {
			delete(pull.posted, k)
		}
	}
	for len(pull.posted) > 500 {
		old, at := "", int64(0)
		for k, e := range pull.posted {
			if old == "" || toI64(e["atN"]) < at {
				old, at = k, toI64(e["atN"])
			}
		}
		delete(pull.posted, old)
	}
}
