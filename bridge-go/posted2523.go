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
// The independent review of this change (F1, F5):
//   - F1: FinCom names a posted day ONCE (its hand-out stamps handed_at; the next beats leave the day out while FinCom's
//     own hold stands). FinCom counts the computer idle after about 5 s of quiet; this bridge reads a held day only after a
//     minute of quiet (the heavy tier) and also counts saves in Tally. So a person who touched Tally a few seconds before
//     that hand-out made the bridge wait ("typing"), the next beat left the day out, and the day was let go before it
//     began (2.5.14's rule): the posted entry came back only when FinCom's hold was over. Now an item with a posted mark
//     NOT spent and not begun is kept (postedKeepListed) when a later NON-EMPTY answer leaves it out, for up to 10 minutes
//     from when it was first listed; it is dropped on an empty list (paused in FinCom, the period done, periodFetch off),
//     on Pause from the tray, when the company's GUID held here or the link to FinCom changes, when FinCom stopped the
//     company, once its mark is spent, and after the 10 minutes. It goes through every gate as any listed day (typing,
//     postings first, one request in flight, the 2 s stop); its mark is spent only at its first request (pullBegin). It
//     lives in memory only: after a restart it is gone, and the day comes back when FinCom lists it again (its own hold
//     over, or a new post) - as before 2.5.23, never a read the person did not get otherwise.
//   - F5: a day's hold (or the company's brake) is passed for a posted mark at most once every 10 minutes (postedGap,
//     from the last mark spent for the day), so a cloud that sent a new mark at every beat could not make this bridge ask
//     Tally every beat; within the 10 minutes the day is refused (dayRetry) as an unmarked one.
//   - second review (finding 2): the keep-list (F1) asks only "this mark not spent"; the 10-minute gap is asked only where
//     the day is held here now or its company braked (postedKeepableLocked). Before, a second post's hand-out on a day
//     NOT held (the first post's mark spent under 10 minutes ago), arriving while the person typed, was let go.
// No AI, no new request, nothing written to tally.ini.

import (
	"fmt"
	"hash/fnv"
	"sort"
	"strings"
	"time"
)

const (
	postedListFor = 10 * time.Minute // F1: a posted day not begun kept this long from when FinCom first listed it
	postedGap     = 10 * time.Minute // F5: at most one pass of a day's hold for a posted mark in this time
)

// F1: a posted item FinCom listed, not begun: kept while a later answer leaves it out (pull.postedList, under pull.mu)
type postedListed struct {
	it     pullItem
	firstN int64  // when FinCom first listed it with this mark (this computer's clock)
	link   string // the link to FinCom it was listed under (postedLink)
}

// the link to FinCom as configured (its address and key as stored): another link, another value
func postedLink() string {
	h := fnv.New64a()
	h.Write([]byte(cfgS("CloudUrl") + "\x00" + cfgS("CloudKeyGo") + "\x00" + cfgS("CloudKey")))
	return fmt.Sprintf("%x", h.Sum64())
}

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

// the hand-out carries a mark not spent yet: it may pass this bridge's own hold and the brake (F5: not within 10
// minutes of the last mark spent for the day)
func postedFresh(it pullItem) bool {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return postedFreshLocked(it)
}

func postedFreshLocked(it pullItem) bool {
	if it.Posted == "" {
		return false
	}
	e := pull.posted[it.key()]
	if str(e["mark"]) == it.Posted {
		return false
	}
	at, now := toI64(e["atN"]), nowFn().UnixNano()
	return at == 0 || now-at >= int64(postedGap) || at > now+int64(time.Hour) // (a clock put back an hour: as postedTrimLocked)
}

// under pull.mu (postedKeepListed): the item may be kept: its mark not spent; and where the day is held here now or its
// company braked, also fresh (the 10-minute gap is only for passing a hold or the brake, F5; second review, finding 2)
func postedKeepableLocked(it pullItem) bool {
	if it.Posted == "" || str(pull.posted[it.key()]["mark"]) == it.Posted {
		return false
	}
	if pullRetryHeldLocked(it) || pullBrakedLocked(it) {
		return postedFreshLocked(it)
	}
	return true
}

// the brake gives way: a fresh mark, or the read its mark was spent on, going now
func postedGoing(it pullItem) bool {
	if it.Posted == "" {
		return false
	}
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if postedFreshLocked(it) {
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

// F1 (applyPeriodDays, after its own filter, before pull.mu is taken there): the items listed, plus each posted item
// listed earlier, not begun, its mark not spent, that this answer leaves out, for up to 10 minutes from when it was first
// listed. empty: FinCom listed nothing (paused in FinCom, the period done, periodFetch off): every kept item is dropped
func postedKeepListed(items []pullItem, empty bool) []pullItem {
	link, now, stop := postedLink(), nowFn().UnixNano(), empty || paused()
	pull.mu.Lock()
	if pull.postedList == nil {
		pull.postedList = map[string]postedListed{}
	}
	if stop {
		pull.postedList = map[string]postedListed{}
		pull.mu.Unlock()
		return items
	}
	listed := map[string]bool{}
	for _, it := range items {
		k := it.key()
		listed[k] = true
		if !postedKeepableLocked(it) {
			delete(pull.postedList, k)
			continue
		}
		if e, ok := pull.postedList[k]; ok && e.it.Posted == it.Posted && e.link == link {
			e.it = it // (its types and choice time as FinCom gave them last)
			pull.postedList[k] = e
		} else {
			pull.postedList[k] = postedListed{it: it, firstN: now, link: link}
		}
	}
	var cand []postedListed
	for k, e := range pull.postedList {
		if listed[k] {
			continue
		}
		_, done := pull.done[k]
		begun := pull.work != nil && pull.work.began && pull.work.it.key() == k
		if e.link != link || now-e.firstN >= int64(postedListFor) || now < e.firstN || done || begun || !postedKeepableLocked(e.it) {
			delete(pull.postedList, k) // (a day begun goes on by 2.5.14's own rule)
			continue
		}
		cand = append(cand, e)
	}
	pull.mu.Unlock()
	sort.Slice(cand, func(a, b int) bool {
		return cand[a].firstN < cand[b].firstN || (cand[a].firstN == cand[b].firstN && cand[a].it.key() < cand[b].it.key())
	})
	var add []pullItem
	for _, e := range cand {
		held := heldGUID(e.it.Company)
		if held == "" || !strings.EqualFold(held, e.it.CGUID) || pullStoppedFor(e.it.Company, e.it.ChosenAt) {
			pull.mu.Lock()
			delete(pull.postedList, e.it.key())
			pull.mu.Unlock()
			continue
		}
		add = append(add, e.it)
	}
	var kept []pullItem
	pull.mu.Lock()
	for _, it := range add {
		if _, ok := pull.postedList[it.key()]; ok && postedKeepableLocked(it) {
			items = append(items, it)
			kept = append(kept, it)
		}
	}
	pull.mu.Unlock()
	for _, it := range kept {
		liveSayOnce("pull|posted|"+it.key()+"|"+it.Posted, "Older entries of "+it.Company+": "+liveDay(it.Day)+" is kept to be read once for an entry posted on it, once Tally is left alone (FinCom listed it a moment ago)")
	}
	return items
}
