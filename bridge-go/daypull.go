// FinCom Bridge 2.4.5 (ROUND 102; the owner's decisions of 21-Oct-2026): older entries brought in from Tally for a
// period the PERSON chooses in FinCom (a financial year, or Apr-Sep / Oct-Mar when the year holds more than 20,000
// vouchers), one day at a time, only while Tally is idle. Never a blanket fetch, never the Day Book report.
//
// The cloud holds the queue (tally-ingest, migration 98): the beat answer names at most 3 days (periodDays: company,
// company GUID, day, fetch, types). For each day the bridge:
//  1. asks that day's entry heads, FinComDayHeads (F1, the owner's approved form: GUID, MASTERID, ALTERID, DATE of the
//     Vouchers of ONE day, SVFROMDATE = SVTODATE, yyyymmdd TYPE="Date"), under the 2 s hard stop;
//  2. stopped at 2 s: the day asked again one voucher type at a time (F2: the same id, d-MMM-yyyy TYPE="Date", the filter
//     $Date >= $$Date:"d" AND $Date <= $$Date:"d" AND $VoucherTypeName = "<type>"), the types the cloud names (else
//     Tally's six standard accounting types); a type still over 2 s: the day is marked "upload" and the person sees ONE
//     quiet line ("Tally took too long to give 31-Aug-2026. FinCom tries that day again by itself."), once; it is never asked
//     again. A late answer after a stop is thrown away (the next-inflight wait, tally.go), never used;
//  3. checks every row is dated the day asked (the round 18 rule): one row of another date and the whole answer is
//     dropped, the day marked "upload", and day reading stops on that Tally until the bridge restarts (one log line names
//     the form);
//  4. sends the heads to FinCom (period_heads: its count of the day, by type); while the period is being counted that is
//     all. In the fetch phase FinCom answers the MasterIDs it lacks (or holds at a lower AlterID), and each is asked with
//     the existing FinComVoucherObject (unchanged, one entry a request, after the company list as 2.3.4 asks it), its date
//     checked, and sent (period_entries, through the cloud's entry path). A day is done when FinCom holds every entry Tally
//     lists for it.
//
// Before EVERY request all six conditions of plan section 3.2 hold, each looked at without sending anything to Tally:
// Tally running, its window answering and its port open; Tally not busy (no request at it, no stop or no-answer spell);
// background reading not paused and not stopped from FinCom; no posting queued or running (postings first) and no save
// waiting to go; idle (no recorder line for the company and no typing in Tally in the last 60 s); the shared retry
// schedule clear. Any one false: the bridge waits for the next round and shows nothing. One request in flight per Tally
// (the one gate, tally.go). Nothing else is added to any Tally request. No AI.
package main

import (
	"errors"
	"fmt"
	"html"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	dayHeadsID    = "FinComDayHeads"
	dayHeadsFetch = "GUID, MASTERID, ALTERID, DATE"
)

// Tally's six standard accounting voucher types: the split's types when the cloud names none
var pullStdTypes = []string{"Sales", "Purchase", "Receipt", "Payment", "Journal", "Contra"}

// F1: one day's entry heads (the owner's approval of 21-Oct-2026; collection form 3, formPlainT)
func dayHeadsRequest(company, day string) string {
	return formCollection(dayHeadsID, company, formPlainT, day, day, dayHeadsFetch, "")
}

// F2: the same day, one voucher type (the owner's approval of 21-Oct-2026; measured as S3-5)
func dayHeadsTypeRequest(company, day, vtype string) string {
	return formCollection(dayHeadsID, company, collFilterGE, day, day, dayHeadsFetch, `$VoucherTypeName = "`+vtype+`"`)
}

// a voucher type name that may be asked (no quote mark, no control character, not empty, 60 characters at most). "&",
// "<" and ">" are allowed (review 245 R1: "Sales & Returns"): fcCollection escapes the formula for XML, and inside the
// formula's quotes they are plain characters; a quote mark could end the string, so a type with one is never asked
func pullTypeOK(t string) bool {
	if t == "" || len([]rune(t)) > 60 || strings.ContainsAny(t, "\"") || strings.TrimSpace(t) != t {
		return false
	}
	for _, r := range t {
		if r < 0x20 || r == 0x7f {
			return false
		}
	}
	return true
}

func pullIdleSec() int      { return keepNum("DayPullIdleSec", 60) }
func pullSplitOn() bool     { v := cfg("DayPullSplit"); return v == nil || truthy(v) } // 2.5.16: the by-type split (on unless set false)
func pullPerTurnDay() int   { return maxI(1, keepNum("DayPullPerTurn", 40)) }
func pullFlushAtDay() int   { return maxI(1, minI(keepNum("DayPullBatch", 50), 200)) }
func pullNightDays() int    { return maxI(1, minI(keepNum("DayPullNightDays", 30), 30)) }
func pullNightBeatSec() int { return maxI(5, keepNum("DayPullNightBeatSec", 10)) }

// ROUND 103 (the owner's decision of 21-Oct-2026, evening): outside office hours (FinCom's beat answer says periodNight;
// the hours are the owner's, per computer, on FinCom's Tally page: 20:00-08:00 IST and Sunday unless he changes them) the
// period is read day after day while Tally is idle: more requests a turn, no rest between them (the conditions are still looked at before each), bigger batches to
// FinCom. Every request keeps its own 2 s stop (a payroll entry its 3 s), one in flight, the six conditions before each,
// postings first and the freeze safety; the per-computer switch (periodFetch) wins
func pullPerTurn() int {
	if pullNight() {
		return maxI(1, keepNum("DayPullNightPerTurn", 400))
	}
	return pullPerTurnDay()
}
func pullFlushAt() int {
	if pullNight() {
		return maxI(1, minI(keepNum("DayPullNightBatch", 200), 200))
	}
	return pullFlushAtDay()
}
func pullGapMs() int {
	if pullNight() {
		return keepNumZero("DayPullNightGapMs", 0)
	}
	return keepNumZero("DayPullGapMs", 100)
}

// the night pace holds only while FinCom's answers keep saying so (an answer older than three beats: the day pace)
func pullNight() bool {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return pull.night && nowFn().Sub(pull.nightAt) < time.Duration(3*beatEvery()+60)*time.Second && !nowFn().Before(pull.nightAt)
}
func pullHeadsMax() int { return keepNum("DayPullHeadsMax", 30000) }
func pullWait() time.Duration {
	return time.Duration(keepNum("DayPullCloudWaitSec", 60)) * time.Second
}

// one day the cloud listed
type pullItem struct {
	Company, CGUID, Day string
	ChosenAt            string // FinCom's time of the person's choice (ROUND 103: a stop holds until another choice)
	Fetch               bool
	Types               []string
	Check               bool   // next-fast-entries: a "Check for changes" day (FinCom marks it "check" only for a fast bridge)
	Kind                string // 2.5.10 (pickack.go): what FinCom handed it out for: period, check or fill
	Posted              string // 2.5.23 (posted2523.go): FinCom's mark of a posted day's read back (the post's time), or ""
}

func (it pullItem) key() string {
	return companyKey(it.Company) + "|" + strings.ToLower(it.CGUID) + "|" + it.Day
}

func (it pullItem) types() []string {
	if len(it.Types) > 0 {
		return it.Types
	}
	return pullStdTypes
}

// one head of Tally's list of a day
type pullHead struct {
	GUID, Mid, Type, Date string
	Alter                 int64
}

// the work on the day being read
type pullWork struct {
	it        pullItem
	heads     map[string]pullHead // by MasterID
	split     bool
	typeIdx   int
	headsDone bool
	sentHeads bool
	want      []string
	got       []string // the entries read, as kept (fastvch.go), not yet sent
	gone      []string // MasterIDs Tally no longer has
	stops     map[string]int
	asked     int
	cloudWait time.Time
	fails     int
	// review 245 R15 (M1): the payroll's employees waited for: tries that did not get them, since when, the next try, and
	// the payroll entries left out when the wait ended (the day is then marked "upload")
	empTries int
	empSince time.Time
	empNext  time.Time
	paySkip  int
	// 2.5.12: the day's entries held alone (pullHoldEntry), told with the next period_entries: [{guid, masterId, alterId,
	// type, why}]
	held []M
	// ROUND 104 (a): Tally's company list named the company for this day at coAt (the bridge's clock) / coReal (the
	// wall clock), on coPort; zero: to be asked before the next entry
	coAt   time.Time
	coReal time.Time
	coPort int
	// 2.4.9 (the owner's approval of 29-Oct-2026): the group size of FinComVoucherBatch for this day (0: not set yet; halved
	// after a group stopped at 2 s), one by one from here (a half-size group stopped, an inexact answer, an entry held),
	// and the groups asked
	batchN   int
	oneByOne bool
	batches  int
	single   map[string]bool // entries a group's answer left for FinComVoucherObject
	warmAt   time.Time       // review R1-5: the day's heads, or its last group, answered (the bridge's clock)
	noRange  bool            // 2.5.12: this day's list is asked for this day alone (a range answer was not used)
	// 2.5.14: a request for the day reached the gate to Tally (or the fast window read it); since when the company's own
	// reason (not open here, no starting point ...) has kept a day already begun waiting (zero: it does not)
	began    bool
	ownSince time.Time
	// 2.5.19 (B1, the owner's approval of 23-Nov-2026; daybands2519.go): the day read in MasterID bands after its one-day
	// list was stopped at 2 s: the next band's first MasterID and width, whether it is the last (open-ended) band, and the
	// span (the company check's AltVchId when the bands began)
	bands    bool
	bandA    int64
	bandN    int64
	bandOpen bool
	bandSpan int64
	bandsN   int
	// 2.5.22 (migration 222's partial-list guard): the bands read and kept, in order, each [from, to] (to 0: the last,
	// open-ended); sent with the day's list (period_heads "bands"), so FinCom takes the list as whole only when they
	// start at 1 and join with no hole
	bandsRead [][2]int64
}

// review 245 R15 (M1): a payroll entry waits for its employees at most EmployeeWaitTries tries (a minute apart) and
// EmployeeWaitMin minutes a day; then the day's other entries are read and sent, its payroll entries are left out and the
// day is marked "upload" (one quiet line), and the other days and companies go on
func pullEmpTries() int { return maxI(1, keepNum("EmployeeWaitTries", 3)) }
func pullEmpWait() time.Duration {
	return time.Duration(maxI(1, keepNum("EmployeeWaitMin", 10))) * time.Minute
}

var pull = struct {
	mu      sync.Mutex
	items   []pullItem
	work    *pullWork
	stopped map[int]string       // a Tally whose answer carried another date: no day asked of it until the bridge restarts
	upload  map[string]M         // the days marked "upload" (said once): key -> {company, day, words, at}
	tell    map[string]M         // the "upload" days FinCom has not taken yet: key -> {body, at}
	stopCo  map[string]M         // ROUND 103 (1b): companies whose older entries are stopped: company key -> {company, day, why, words, at, atN}
	done    map[string]time.Time // days finished in this run: not asked again for 2 minutes
	state   map[string]M         // per company, for the beat: {day, phase, heads, asked, at, waiting}
	said    map[string]string    // the last "waiting" reason said per company (said once)
	lastAsk time.Time
	night   bool                 // FinCom's last answer said: outside office hours (periodNight)
	nightAt time.Time            // when it said so
	beatAt  time.Time            // the last early beat asked (at night; 2.5.41: by day too while a first read runs)
	listed  bool                 // 2.5.41: FinCom's last list named days this bridge reads (a first read is running)
	empAt   map[string]time.Time // payroll: the employees found read and taken by FinCom (per company and GUID), looked at again after 10 minutes
	// ROUND 104 (b): the last period request answered with Tally's window watched to its end (wall clock) and its hold
	lookAt   time.Time
	lookHold int
	// 2.4.9: the FinComVoucherBatch request being asked now (the dated guard lets only it through; batch249.go)
	batchAsk string
	batchCo  map[string]int // review R1-4: the group size a company's slow days came down to (batch249.go pullBatchCo)
	// 2.5.12 (range2512.go): the range of days being asked now, each company's range size, and the days' lists a range
	// answer gave (by day key), each taken by its own day's turn
	rangeAsk   string
	rangeN     map[string]int
	rangeHeads map[string]pullRangeDay
	// 2.5.13: the days whose local "upload" mark was dropped in this run because FinCom listed them again (pullUploadRelease)
	released map[string]int
	logs     []string // 2.5.13: log lines noted under the lock (pullLogFlush)
	// 2.5.14: the listed days set aside in this pass because their own company cannot be asked now (closed in Tally, no
	// starting point ...): the other companies' days go first; looked at again once the pass is through, or at the next list
	aside map[string]bool
	// 2.5.16 (daystop2516.go): the days stopped here for 24 hours after Tally was too slow for them: key -> {company, day,
	// why, words, fails, atN, untilN}
	retry map[string]M
	brake map[string][]time.Time // 2.5.16 (the code review's L2): each company's day stops in the last hour
	// 2.5.23 (posted2523.go): the posted marks spent, each read once despite the hold: key -> {mark, atN}
	posted map[string]M
	// 2.5.23 (posted2523.go, the review's F1): the posted items not begun, kept a while when FinCom's next list leaves them out
	postedList map[string]postedListed
}{posted: map[string]M{}, brake: map[string][]time.Time{}, retry: map[string]M{}, aside: map[string]bool{}, released: map[string]int{}, empAt: map[string]time.Time{}, stopped: map[int]string{}, upload: map[string]M{}, tell: map[string]M{}, stopCo: map[string]M{}, done: map[string]time.Time{}, state: map[string]M{}, said: map[string]string{}}

// --- the beat answer: periodDays [{company, company_guid, day, fetch, types}], at most 3
func applyPeriodDays(j M) {
	// an empty list (paused in FinCom, the period done, reading stopped): nothing listed, and the day being read is left at
	// once (review 245 R1: Pause stops the reads). No list at all (the cloud could not work it out this time, or a cloud
	// without migration 98): nothing changes (review 245 R2: a passing fault never throws away what was read)
	v, has := j["periodDays"]
	if pf, ok := j["periodFetch"]; ok && !truthy(pf) {
		v, has = []any{}, true // ROUND 103 (1c): this computer's switch is off in FinCom: nothing is read
	}
	if !has {
		return
	}
	nightAns := truthy(j["periodNight"]) && len(arr(v)) > 0
	max := 3
	if nightAns || fastOn() {
		// next-fast-entries: with FastEntries on FinCom hands out up to 30 days by day too (periodpace.js), read as windows;
		// the night pace itself (more requests a turn, no rest) still follows periodNight only
		max = pullNightDays()
	}
	var items []pullItem
	// 2.5.10 (pickack.go): the days listed that this bridge will not read, with why (said in the beat)
	refused, refusedWhy := map[string]pullItem{}, map[string]string{}
	refuse := func(it pullItem, code string) {
		if k := pickKey(it.Company, it.CGUID, it.Kind); refusedWhy[k] == "" {
			refused[k], refusedWhy[k] = it, code
		}
	}
	for _, x := range arr(v) {
		e := obj(x)
		co, cg, d := cutRunes(strings.TrimSpace(str(e["company"])), 200), cut(cleanGUID(str(e["company_guid"])), 100), normDate(str(e["day"]))
		if co == "" || cg == "" || len(d) != 8 || !isTallyDate(d) || d > nowFn().Format("20060102") || d < "19900101" {
			continue
		}
		it := pullItem{Company: co, CGUID: cg, Day: d, Fetch: truthy(e["fetch"]), ChosenAt: cutRunes(str(e["chosenAt"]), 60), Check: e["check"] == true, Kind: pickKindOf(e), Posted: postedMarkOf(e)}
		if held := heldGUID(co); held == "" || !strings.EqualFold(held, cg) {
			liveSayOnce("pull|notown|"+companyKey(co), "Older entries: "+co+": not asked (FinCom names another company GUID than this bridge holds)")
			if held == "" {
				refuse(it, "notOpen")
			} else {
				refuse(it, "otherCompany")
			}
			continue
		}
		if (pullRetryHeld(it) || pullBraked(it)) && !postedFresh(it) {
			refuse(it, "dayRetry")
			continue // 2.5.16 (daystop2516.go): Tally was slow for this day: asked again after its 24 hours (2.5.23: once for a new post's mark)
		}
		if pullStoppedFor(co, str(e["chosenAt"])) {
			refuse(it, "stopped")
			continue // ROUND 103 (1b): stopped for this company; only a newer choice in FinCom starts it again
		}
		for _, t := range arr(e["types"]) {
			if s := str(t); pullTypeOK(s) && len(it.Types) < 40 && !contains(it.Types, s) {
				it.Types = append(it.Types, s)
			}
		}
		items = append(items, it)
		if len(items) >= max {
			break
		}
	}
	pickTake(items, refused, refusedWhy)
	// 2.5.23 (the review's F1): a posted day not begun is kept a while when this answer leaves it out (posted2523.go)
	items = postedKeepListed(items, len(arr(v)) == 0)
	defer pullLogFlush() // 2.5.13: the lines noted under the lock, written once it is let go (runs after the unlock below)
	pull.mu.Lock()
	defer pull.mu.Unlock()
	keep := map[string]bool{}
	for _, it := range items {
		keep[it.key()] = true
	}
	pull.aside = map[string]bool{} // 2.5.14: a new list: every listed day is looked at again, in FinCom's order
	if pull.work != nil && !keep[pull.work.it.key()] {
		if len(items) == 0 {
			pull.work = nil // FinCom lists nothing (paused, done, stopped): nothing more is asked of it
		} else if !pull.work.began {
			// 2.5.14: FinCom no longer names the day and nothing was asked of Tally for it yet: it is let go (it held every
			// other company's days behind it while its own company could not be asked); FinCom lists it again if wanted
			pull.work = nil
		} else {
			// FinCom lists other days first (the day being read was handed out a moment ago): it is finished here; FinCom
			// refuses it in words if it is no longer wanted (pullCloudOK), and nothing more is asked then
			items = append(items, pull.work.it)
		}
	}
	// a day finished here is not asked again for 2 minutes (review 245 R2: a day FinCom still lists is not read again at
	// every beat; other days go first)
	var fresh []pullItem
	for _, it := range items {
		if _, up := pull.upload[it.key()]; up && !pullUploadReleaseLocked(it) {
			continue // marked "upload": not asked again while FinCom keeps its own mark
		}
		fresh = append(fresh, it)
	}
	for k, t := range pull.done {
		if nowFn().Sub(t) >= 2*time.Minute {
			delete(pull.done, k)
		}
	}
	pull.items = fresh
	// 2.5.41 (review C1): a day left to read here, as for the night flag: one finished a moment ago (pull.done) that
	// FinCom still lists does not keep the 10 s beat going
	pull.listed = false
	for _, it := range fresh {
		if _, d := pull.done[it.key()]; !d {
			pull.listed = true
			break
		}
	}
	// review 245 R15 (L1): the night pace (and its early beats) only while a listed day is left to read here once the list
	// is filtered (another company GUID, stopped, marked "upload", finished a moment ago): else the beat keeps its own time
	night := false
	if nightAns {
		for _, it := range fresh {
			if _, d := pull.done[it.key()]; !d {
				night = true
				break
			}
		}
	}
	pull.night, pull.nightAt = night, nowFn()
}

// the dated guard's FinComDayHeads exception (tally.go): exactly F1 or F2 as built, one day (SVFROMDATE = SVTODATE),
// a day the cloud listed now for that company, a type of that day's list, under the 2 s hard stop
func dayHeadsExact(tc *TC, x string) bool {
	if tallyRequestID(x) != dayHeadsID || tc == nil || tc.limitMs <= 0 || tc.limitMs > 2000 {
		return false
	}
	co := pinCo(x)
	a, z := pinDates(x)
	if a != "" && z > a {
		return dayHeadsRangeExact(x, pinCo(x), a, z) // 2.5.12: a range of the days FinCom listed (range2512.go)
	}
	if a == "" || a != z {
		return false
	}
	// ROUND 103 (1d): the tray's old-days test (a person's, read only): F1 exactly, one of its three days, its company
	if x == dayHeadsRequest(co, a) && oldTestAllows(co, a) {
		return true
	}
	pull.mu.Lock()
	defer pull.mu.Unlock()
	for _, it := range pull.items {
		if companyKey(it.Company) != companyKey(co) || it.Day != a {
			continue
		}
		if x == dayHeadsRequest(co, a) {
			return true // ROUND 103: F1 only; the by-type form is no longer sent (the gate refuses it)
		}
		// 2.5.16 (the owner's YES of 13-Nov-2026): F2, the same day one voucher type at a time, only for the day being read
		// by type (its one-day list was stopped at 2 s), for a type of that day's list
		if w := pull.work; w != nil && w.split && w.it.key() == it.key() && pullSplitOn() {
			for _, t := range it.types() {
				if x == dayHeadsTypeRequest(co, a, t) {
					return true
				}
			}
		}
	}
	return false
}

// the tests: Tally's window "not answering"
var tallyNotResponding atomic.Bool

var errDayHeadsRefused = errors.New("FinCom Bridge asks Tally for one day's entries only as built, for a day FinCom listed, under the 2-second stop; nothing was sent to Tally")

// --- the rows of a heads answer: each <VOUCHER> of the collection (Tally's own CMPINFO counters never taken); bad: a row
// dated another day (the date was not applied)
var reCmpInfo = regexp.MustCompile(`(?s)<CMPINFO\b.*?</CMPINFO\s*>`)

func pullRowsOf(raw, day string) ([]pullHead, string) {
	raw = reCmpInfo.ReplaceAllString(raw, "")
	var out []pullHead
	for _, b := range reVchBlock.FindAllString(raw, -1) {
		h := pullHead{GUID: cut(strings.TrimSpace(tagValue(b, "GUID")), 100), Mid: strings.TrimLeft(tagNum(b, "MASTERID"), "0"), Alter: toI64(tagNum(b, "ALTERID")),
			Date: normDate(tagValue(b, "DATE")), Type: html.UnescapeString(group(`<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"`, b, 1))}
		if h.Type == "" {
			h.Type = tagValue(b, "VOUCHERTYPENAME")
		}
		if h.Date != day {
			return nil, or(h.Date, "no date")
		}
		if h.Mid == "" || h.GUID == "" {
			continue
		}
		out = append(out, h)
	}
	return out, ""
}

// --- the six conditions (plan section 3.2), nothing sent to Tally; why the day waits ("" when it may be asked now)
func pullMayAsk(it pullItem) (int, string) {
	port, _, why := pullMayAskWhy(it)
	return port, why
}

// 2.5.10 (pickack.go): the same, with the reason's code (pickWords) for the beat's acknowledgement
func pullMayAskWhy(it pullItem) (int, string, string) {
	if !tallyRunning() {
		return 0, "tallyClosed", "Tally is not open"
	}
	if paused() {
		return 0, "paused", "background reading is paused"
	}
	if readStop() != nil {
		return 0, "readingStopped", "reading is stopped from FinCom"
	}
	if postingGoing() || importsInFlight.Load() > 0 {
		return 0, "posting", "a posting goes first"
	}
	if liveQueueReady() {
		return 0, "saving", "a save in Tally goes to FinCom first"
	}
	if pullBusyPerson(it) {
		return 0, "typing", "someone is working in Tally"
	}
	if retryWaiting() != nil {
		return 0, "retryWait", "Tally did not answer in time lately; the shared retry schedule waits"
	}
	if _, ok := startPointOf(it.Company); !ok {
		return 0, "noStart", "the company's starting point is not recorded yet"
	}
	if pullBraked(it) && !postedGoing(it) { // 2.5.23 (posted2523.go): a posted day's one read gives way to no brake
		return 0, "dayRetry", "Tally was slow for 3 days of this company within an hour: its older days wait an hour"
	}
	if slowMarked(it.Company, it.CGUID) {
		return 0, "slow", "this company's entries are not asked (finding one took longer than 2 s)"
	}
	port, code, why := pullPortWhy(it)
	if why != "" {
		return 0, code, why
	}
	if !tallyPortOpen(port) {
		return 0, "tallyClosed", "Tally's port is closed"
	}
	if busy, _ := tallyBusy(port); busy {
		return 0, "tallyBusy", "Tally is busy"
	}
	// the holds every background read keeps (review 245 R1): FinCom's own reading, Tally just opened and still loading
	if c, h := keepHoldWhy(); h != "" {
		switch c {
		case "stopped":
			return 0, "readingStopped", h
		case "userInTally":
			// 2.5.16 (daypace2516.go): the copier's 15 s typing hold gives way to the request's own tier, looked at
			// just above (pullBusyPerson: 5 s for a small request, 60 s for a heavy one)
			if isFake() {
				return 0, "typing", h
			}
		default:
			return 0, "held", h
		}
	}
	if !pullWindowOK() {
		return 0, "notAnswering", "Tally's window is not answering"
	}
	if earlierRefusal(port) != nil {
		return 0, "earlier", "Tally is still on an earlier request"
	}
	pull.mu.Lock()
	stop := pull.stopped[port]
	pull.mu.Unlock()
	if stop != "" {
		return 0, "stoppedHere", "single days are not read from this Tally until the bridge restarts (" + stop + ")"
	}
	return port, "", ""
}

// the port of this bridge's own Tally with the company open, from the list as last seen (nothing asked of Tally here:
// the beat and the light check keep that list)
func pullPort(it pullItem) (int, string) {
	p, _, why := pullPortWhy(it)
	return p, why
}

func pullPortWhy(it pullItem) (int, string, string) {
	live.mu.Lock()
	liveFresh()
	open := liveOwnOpenNow(it.CGUID, it.Company)
	live.mu.Unlock()
	if !open {
		return 0, "notOpen", "the company is not open in this bridge's own Tally"
	}
	cached := openCompaniesCached()
	p, _, err := findCompanyWith(it.Company, 0, []bool{false}, func(bool) []M { return cached })
	if err != nil {
		return 0, "notOpen", "the company is not open in Tally (" + cutRunes(err.Error(), 120) + ")"
	}
	for _, s := range cached {
		if toInt(s["port"]) == p && s["mine"] == false {
			return 0, "otherLogin", fmt.Sprintf("the Tally on port %d is another Windows user's", p)
		}
	}
	return p, "", ""
}

// the person at Tally comes first: a recorder line for the company (a save in Tally), or typing in Tally (Tally the
// window in front, the keyboard or mouse used), within the wait of the next request's tier (2.5.16, daypace2516.go: 5 s
// for a request measured at 0.3 s or less for the company, else 60 s)
func pullBusyPerson(it pullItem) bool {
	return !pullTierOK(it, pullFormOf(it))
}

// said once per company while the reason lasts (no notice: only the log)
func pullSayWait(it pullItem, why string) {
	pull.mu.Lock()
	same := pull.said[companyKey(it.Company)] == why
	pull.said[companyKey(it.Company)] = why
	st := pull.state[companyKey(it.Company)]
	if st == nil {
		st = M{}
		pull.state[companyKey(it.Company)] = st
	}
	st["waiting"], st["day"] = why, it.Day
	pull.mu.Unlock()
	if !same {
		writeLog("Older entries of " + it.Company + ": " + liveDay(it.Day) + " waits (" + why + "); nothing was sent to Tally")
	}
}

func pullNote(it pullItem, phase string, w *pullWork) {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	delete(pull.said, companyKey(it.Company))
	st := M{"day": it.Day, "phase": phase, "at": nowFn().Format(time.RFC3339)}
	if w != nil {
		st["heads"], st["asked"], st["left"] = len(w.heads), w.asked, len(w.want)
	}
	pull.state[companyKey(it.Company)] = st
}

// --- the loop: one request at a time, at most DayPullPerTurn a turn, the conditions looked at before every one
func dayPullLoop() {
	pullLoad()
	fastLoad() // next-fast-entries: the window and group sizes reached before a restart
	sleepOrStop(20 * time.Second)
	for !stopping() {
		n := 0
		func() {
			defer func() {
				if r := recover(); r != nil {
					writeLog(fmt.Sprint("Older entries: ", r))
					crashReport("day_pull", r)
				}
			}()
			n = pullTurn()
			pullAfterTurn(n)
		}()
		if n == 0 {
			sleepOrStop(2 * time.Second)
		} else {
			sleepOrStop(500 * time.Millisecond)
		}
	}
}

// the listed days done: FinCom is asked for the next ones now (an early beat, at most one every DayPullNightBeatSec,
// 10 s), so the period is read day after day. At night as before; 2.5.41: by day too while FinCom's last list named days
// (a first read running). FinCom's list empty (the period read, paused): the beat keeps its own time again
func pullAfterTurn(sent int) {
	if sent > 0 || pullCurrent() != nil {
		return
	}
	pull.mu.Lock()
	listed := pull.listed
	pull.mu.Unlock()
	night := pullNight()
	if !listed && !night {
		return
	}
	if !night && (postingGoing() || typingInTally()) {
		return // review C1: by day nothing was read for a person or a posting: the beat keeps its own time
	}
	pull.mu.Lock()
	due := nowFn().Sub(pull.beatAt) >= time.Duration(pullNightBeatSec())*time.Second || nowFn().Before(pull.beatAt)
	if due {
		pull.beatAt = nowFn()
	}
	pull.mu.Unlock()
	if !due {
		return
	}
	select {
	case beatNow <- struct{}{}:
	default:
	}
}

// one turn: the requests sent to Tally
func pullTurn() int {
	if !cloudOn() {
		return 0
	}
	pullTellAgain()
	sent := 0
	for i := 0; i < pullPerTurn()*2 && sent < pullPerTurn(); i++ {
		s, more := pullStep()
		if s {
			sent++
			if g := pullGapMs(); g > 0 {
				keepRest(time.Duration(g) * time.Millisecond)
			}
		}
		if !more {
			break
		}
	}
	return sent
}

// the day being read now (the first listed not finished here), or nil
func pullCurrent() *pullWork {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if pull.work != nil {
		return pull.work
	}
	for _, it := range pull.items {
		if _, d := pull.done[it.key()]; d {
			continue
		}
		if _, up := pull.upload[it.key()]; up {
			continue
		}
		if pull.aside[it.key()] {
			continue // 2.5.14: its own company cannot be asked now: the other days first
		}
		pull.work = &pullWork{it: it, heads: map[string]pullHead{}, stops: map[string]int{}}
		return pull.work
	}
	if len(pull.aside) > 0 {
		pull.aside = map[string]bool{} // the pass is through: the days set aside are looked at again at the next turn
	}
	return nil
}

// 2.5.14 (head-of-line): the reasons that are one company's own, for which its day gives way to the other companies'
// days (pickack.go pickOwnCompany's, less the two applyPeriodDays already filters)
var pullOwnRefusal = map[string]bool{"noStart": true, "slow": true, "notOpen": true, "otherLogin": true, "dayRetry": true}

// the current day cannot be asked for its own company's reason (said and reported as always, by the caller). Nothing
// asked of Tally for it yet: set aside for this pass, and the next listed day is taken. Already begun: what was read goes
// to FinCom, and once the reason has lasted a minute the day is left (FinCom lists it again; its list is then asked
// once more, as after a restart). True when the day was let go (another step may follow now)
func pullGiveWay(w *pullWork, code string) bool {
	if !pullOwnRefusal[code] {
		w.ownSince = time.Time{}
		return false
	}
	pull.mu.Lock()
	if !w.began {
		if pull.work == w {
			pull.work = nil
		}
		pull.aside[w.it.key()] = true
		pull.mu.Unlock()
		return true
	}
	pull.mu.Unlock()
	if w.ownSince.IsZero() || nowFn().Before(w.ownSince) {
		w.ownSince = nowFn()
	}
	if nowFn().Sub(w.ownSince) < time.Minute {
		return false
	}
	if len(w.got)+len(w.gone) > 0 && !pullFlush(w) {
		return false // FinCom did not take what was read: kept, sent again later (pullCloudOK)
	}
	pull.mu.Lock()
	still := pull.work == w
	pull.mu.Unlock()
	if !still {
		return true
	}
	writeLog("Older entries of " + w.it.Company + ": " + liveDay(w.it.Day) + " is left for now (its company cannot be asked); the other companies' days go on, and FinCom lists it again")
	pullDrop(w)
	return true
}

// 2.5.14 (the independent review of 9d546dcb1): the day is begun BEFORE its first request goes, under pull.mu, and only
// while it is still the day being read: the heartbeat (applyPeriodDays) lets go of a day not begun, under the same lock,
// so a day is never let go while its first request is at Tally, and no request goes for a day already let go. false: let
// go meanwhile (nothing is sent; the loop takes the next day)
func pullBegin(w *pullWork) bool {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if pull.work != w {
		return false
	}
	w.began = true
	postedSpendLocked(w.it) // 2.5.23: a posted mark is spent by the day's first request
	return true
}

// one step: sent (a request reached the gate to Tally), more (another step may follow now)
func pullStep() (sent bool, more bool) {
	w := pullCurrent()
	if w == nil {
		return false, false
	}
	// 2.5.10 (pickack.go): a request for the day reached the gate to Tally: its hand-out started
	defer func() {
		if sent {
			w.ownSince = time.Time{} // 2.5.14 (began: pullBegin, before the send)
			pickStarted(w.it)
		}
	}()
	if nowFn().Before(w.cloudWait) {
		return false, false
	}
	switch {
	case !w.headsDone:
		// next-fast-entries (FastEntries, off by default; fastentries.go): a day the window read already is taken as read
		if fastTake(w) {
			pullBegin(w)
			pickStarted(w.it) // (read by the fast window already)
			return false, true
		}
		port, code, why := pullMayAskWhy(w.it)
		if why != "" {
			fastWaited() // review (5): the window's company list is asked again after any wait, as the per-day path's
			pullSayWait(w.it, why)
			pickRefused(w.it, code)
			// 2.5.14: the company's own reason: its day gives way, the next listed day (another company's) is taken now
			return false, pullGiveWay(w, code)
		}
		w.ownSince = time.Time{}
		if !pullBegin(w) {
			return false, true // FinCom no longer lists it (the heartbeat let it go a moment ago): nothing sent
		}
		pickQueued(w.it)
		if handled, sent, more := fastStep(w, port); handled {
			return sent, more
		}
		if handled, sent, more := pullRangeStep(w, port); handled {
			return sent, more // 2.5.12: the days' lists for a range of days (range2512.go)
		}
		return pullHeadsStep(w, port)
	case !w.sentHeads:
		return false, pullSendHeads(w)
	case len(w.want) > 0:
		if len(w.got)+len(w.gone) >= pullFlushAt() || pullGotBytes(w) >= 4<<20 {
			return false, pullFlush(w)
		}
		port, code, why := pullMayAskWhy(w.it)
		if why != "" {
			pickRefused(w.it, code)
			w.coAt = time.Time{} // ROUND 104 (a): after any wait the company list is asked again before the next entry
			pullSayWait(w.it, why)
			if len(w.got)+len(w.gone) > 0 {
				if !pullFlush(w) { // what was read goes now (the cloud only)
					return false, false
				}
			}
			return false, pullGiveWay(w, code) // 2.5.14: the company's own reason for a minute: the day is left
		}
		w.ownSince = time.Time{}
		return pullFetchStep(w, port)
	case len(w.got)+len(w.gone)+len(w.held) > 0:
		return false, pullFlush(w)
	case w.paySkip > 0:
		// review 245 R15 (M1): what was read is sent; the payroll entries left out: the day to be uploaded (one quiet line)
		pullMarkUpload(w, "payroll", "")
		return false, true
	}
	if w.split {
		// 2.5.16 (the code review's H1): a day read type by type may lack entries of a type not asked: it is not done;
		// held 24 hours, then its one-day list is asked again (FinCom closes it only on a whole list)
		pullStopDay(w, "split", "read one voucher type at a time")
		return false, true
	}
	pullFinish(w, "")
	return false, true
}

// F1, else (after a stop) F2 for the next type
func pullHeadsStep(w *pullWork, port int) (bool, bool) {
	if w.bands {
		return pullBandStep(w, port) // 2.5.19 (B1): the day's next band
	}
	it := w.it
	x, form := dayHeadsRequest(it.Company, it.Day), "one day (yyyymmdd TYPE=Date)"
	typ := ""
	if w.split {
		typ = it.types()[w.typeIdx]
		x, form = dayHeadsTypeRequest(it.Company, it.Day, typ), "one day, the voucher type "+typ+" (d-MMM-yyyy TYPE=Date and the date filter)"
	}
	pull.mu.Lock()
	pull.lastAsk = nowFn()
	pull.mu.Unlock()
	// ROUND 103 (1b): Tally's window watched while the request is at Tally (from its send: the wait for the lock not counted)
	held := windowHoldFn()
	var took float64
	htc := recorderTC(func(sec float64) { took += sec })
	htc.gentleMs = pullGentleMs()                 // ROUND 104 (b): the night's shorter rest before the send
	htc.sendYield = pullYield(it, pullFormOf(it)) // 2.5.16: looked at again right before the send
	raw, err := invokeTally(htc, port, x, 5)
	holdMs := held(time.Now().Add(-time.Duration(took * float64(time.Second))))
	if took == 0 {
		holdMs = 0 // nothing reached Tally
	}
	pullNoteWatched(holdMs)
	pullNoteLook(err == nil && took > 0, holdMs)
	if took > 0 {
		pf := paceHeads
		if typ != "" {
			pf = paceSplit
		}
		paceNote(it.Company, it.CGUID, pf, int(took*1000), holdMs, err == nil) // 2.5.16: the form's tier for the company
	}
	switch {
	case gaveWay(err) || errors.Is(err, errRetryWait) || errors.Is(err, errReadStopped) || errors.Is(err, errDayHeadsRefused):
		return false, false // nothing reached Tally; the day waits
	case errors.Is(err, errRecorderStop) && holdMs < 2000 && !w.split && pullBandsBegin(w):
		// 2.5.19 (B1, the owner's approval of 23-Nov-2026): the day's list over 2 s: the same day is read in bands of
		// MasterIDs (FinComDayHeadsPart, daybands2519.go), in the heavy tier, each under its own 2 s stop, instead of one
		// voucher type at a time
		pullRangeNoteFail(it)
		return true, false
	case errors.Is(err, errRecorderStop) && holdMs < 2000 && !w.split && pullSplitOn() && len(it.types()) > 0:
		// 2.5.16 (the owner's YES of 13-Nov-2026: the voucher-type split back on for very big days): the day's list over
		// 2 s: the same day is asked one voucher type at a time (F2, measured at 1.08 s at worst), in the heavy tier, each
		// under its own 2 s stop; a type over 2 s stops the day (below)
		pullRangeNoteFail(it)
		w.split, w.typeIdx, w.heads = true, 0, map[string]pullHead{}
		writeLog(fmt.Sprintf("Older entries of %s: %s: the day's list took Tally over 2 s; asked again one voucher type at a time (%d types)", it.Company, liveDay(it.Day), len(it.types())))
		return true, false
	case errors.Is(err, errRecorderStop):
		pullRangeNoteFail(it) // 2.5.12: the sparse evidence starts again (range2512.go)
		// ROUND 103 (1b, the owner's freeze safety): a day's list over 2 s stops reading older entries of this company;
		// the days still missing are to be uploaded by hand (one quiet line); never asked again by itself
		pullStopDay(w, "over2s", form)
		return true, false
	case holdMs >= 2000:
		pullStopDay(w, "window", fmt.Sprintf("Tally's window did not answer for %.1f s", float64(holdMs)/1000))
		return true, false
	case err == nil:
	default:
		// not answered (Tally closed, reset), refused or an answer that could not be read: the day stays pending and is
		// asked again after the shared retry schedule; nothing is shown
		w.fails++
		liveSayOnce("pull|err|"+it.key(), fmt.Sprintf("Older entries of %s: %s was not read (%s); asked again later", it.Company, liveDay(it.Day), cutRunes(err.Error(), 160)))
		if w.fails >= 5 {
			pullDrop(w)
		}
		return true, false
	}
	// review of 0de692f49 (2), the per-day path too: an answer that is a Tally error (LINEERROR) is a failure, never a day
	// of no entries (the same handling as an answer that cannot be read)
	// 2.5.15 item 2: and an answer cut short (its envelope not closed) is a day not read, never a day of fewer or no entries
	if !wholeEnvelope(raw) || reTallyLineErr.MatchString(raw) {
		w.fails++
		liveSayOnce("pull|unread|"+it.key(), "Older entries of "+it.Company+": Tally's answer for "+liveDay(it.Day)+" could not be read; asked again later")
		if w.fails >= 5 {
			pullDrop(w)
		}
		return true, false
	}
	// 2.5.16 (daystop2516.go; the owner's YES of 13-Nov-2026): a row of another date is skipped and the day's own rows are
	// taken; an answer with no row of the day asked (the date was not applied) is a day not read, asked again later (5
	// such answers: left for FinCom to list again); single days are never stopped on this Tally for it
	rows, skipped, bad := pullRowsSkip(raw, it.Day)
	raw = ""
	if skipped > 0 && len(rows) == 0 {
		// (the code review's M2): the date was not applied: the day is held 24 hours as a slow day is (one look a day,
		// counted toward the 3 days before the person is asked to upload it), never asked again at once
		writeLog(fmt.Sprintf("Older entries of %s: Tally answered the request for %s (%s, FinComDayHeads) with entries of another date only (%s): the date was not applied. Nothing is stored or sent", it.Company, liveDay(it.Day), form, liveDay(bad)))
		pullStopDay(w, "dates", form+": entries of another date only")
		return true, false
	}
	if skipped > 0 {
		writeLog(fmt.Sprintf("Older entries of %s: %s: %d entr%s of another date (%s) in Tally's list skipped; the day's own %d taken", it.Company, liveDay(it.Day), skipped, map[bool]string{true: "y", false: "ies"}[skipped == 1], liveDay(bad), len(rows)))
	}
	vchMidNote(it.Company, rows) // 2.5.19 (N4): the highest entry number seen, for the first band of a heavy day
	for _, h := range rows {
		if len(w.heads) >= pullHeadsMax() {
			pullMarkUpload(w, "toomany", "")
			return true, false
		}
		w.heads[h.Mid] = h
	}
	w.fails = 0
	if !w.split {
		w.headsDone = true
	} else if w.typeIdx++; w.typeIdx >= len(it.types()) {
		w.headsDone = true
	}
	if w.headsDone {
		w.warmAt = nowFn()
		if !w.split {
			pullRangeNoteDay(it, len(rows), int(took*1000), w.heads) // 2.5.12 (range2512.go): sparse evidence, the run's check
		}
	}
	pullNote(it, "heads", w)
	return true, w.headsDone
}

// the heads to FinCom: its count of the day; in the fetch phase it answers the MasterIDs it lacks
func pullSendHeads(w *pullWork) bool {
	it := w.it
	mids := make([]string, 0, len(w.heads))
	for m := range w.heads {
		mids = append(mids, m)
	}
	sort.Slice(mids, func(a, b int) bool { return toI64(mids[a]) < toI64(mids[b]) })
	rows := make([]any, 0, len(mids))
	for _, m := range mids {
		h := w.heads[m]
		rows = append(rows, []any{h.GUID, toI64(h.Mid), h.Alter, h.Type})
	}
	via := "day"
	if w.split {
		via = "split"
	} else if w.bands {
		via = "bands" // 2.5.19 (B1): the day's whole list, read in bands end to end (tally-ingest takes it as a whole day)
	}
	body := M{"kind": "period_heads", "company": it.Company, "company_guid": it.CGUID, "day": it.Day, "via": via, "n": len(rows), "heads": rows, "fetch": it.Fetch}
	if w.bands {
		body["bands"] = bandsBody(w.bandsRead) // 2.5.22: [[from, to], ...], the last to null
	}
	if w.split {
		body["partial"] = true // 2.5.16 (the code review's H1): only the types asked: never the day's whole count
	}
	r := invokeCloud(body, 60)
	if !pullCloudOK(w, r, "the day's list") {
		return false
	}
	w.sentHeads = true
	if it.Fetch {
		for _, x := range arr(r.json["want"]) {
			m := onlyDigits(str(x))
			if _, ok := w.heads[m]; ok && !contains(w.want, m) {
				w.want = append(w.want, m)
			}
		}
	}
	writeLog(fmt.Sprintf("Older entries of %s: %s: Tally lists %d entr%s (%s); FinCom lacks %d", it.Company, liveDay(it.Day), len(rows), map[bool]string{true: "y", false: "ies"}[len(rows) == 1], via, len(w.want)))
	pullNote(it, "fetch", w)
	return true
}

// a cloud answer taken; else the day waits (the cloud's queue keeps it)
var rePullRefusedRead = regexp.MustCompile(`another date|larger than FinCom takes`)

func pullCloudOK(w *pullWork, r cloudResp, what string) bool {
	if r.code == 200 && r.json != nil && truthy(r.json["ok"]) {
		return true
	}
	w.cloudWait = nowFn().Add(pullWait())
	why := or(r.err, fmt.Sprint("HTTP ", r.code))
	if r.json != nil && str(r.json["error"]) != "" {
		why += ": " + str(r.json["error"])
	}
	liveSayOnce("pull|cloud|"+w.it.key(), "Older entries of "+w.it.Company+": FinCom did not take "+what+" of "+liveDay(w.it.Day)+" ("+cutRunes(why, 160)+"); sent again later")
	if r.code == 413 || (r.code == 400 && r.json != nil && rePullRefusedRead.MatchString(str(r.json["error"]))) {
		// refused for what was read (an entry too large, another date): the same would be read again; to be uploaded
		pullMarkUpload(w, "shape", "")
		return false
	}
	if (r.code >= 400 && r.code < 500 && r.code != 429) || (r.code == 200 && r.json != nil) {
		// refused (no longer wanted, paused, another choice, too large, not linked): left, nothing more asked of Tally for
		// it; FinCom lists it again if it still wants it (review 245 R3: never the same refused body for ever)
		pullDrop(w)
	}
	return false
}

// one entry FinCom lacks, by FinComVoucherObject (unchanged; after the company list, as 2.3.4 asks it)
func pullFetchStep(w *pullWork, port int) (bool, bool) {
	it := w.it
	// 2.4.9 (the owner's approval of 29-Oct-2026): up to 100 of the day's wanted entries in one request (batch249.go);
	// payroll entries, a day read by type, and a day gone one by one: one entry a request as below. 2.5.16
	// (daypace2516.go): a group is the heavy tier: only once Tally has been left alone 60 s; before that the entries go
	// one by one (the small tier)
	if pullTierOK(it, paceBatch) && !slowProbing(it.Company) { // (2.5.16, L3: a slow company's daily probe is one entry)
		if handled, sent, more := pullBatchStep(w, port); handled {
			return sent, more
		}
	}
	mid := w.want[0]
	// ROUND 103 (B, the owner's decision of 12-Oct-2026 kept for older days): a payroll voucher (its type as Tally's list of
	// the day names it: Tally's own Payroll, or a type this bridge has seen carrying employees' pay heads) goes through the
	// payroll path: its employees read and taken by FinCom first, its entry request stopped at 3 s and its window watched
	// against 3 s; every other entry 2 s
	pay := payrollEntry(it.Company, w.heads[mid].Type)
	if pay {
		// 2.5.16: the payroll's requests are the heavy tier: the day's other entries first, then the payroll once Tally
		// has been left alone 60 s
		for i := 1; i < len(w.want); i++ {
			if !payrollEntry(it.Company, w.heads[w.want[i]].Type) {
				w.want[0], w.want[i] = w.want[i], w.want[0]
				return false, true
			}
		}
		if !pullTierOK(it, pacePayroll) {
			pullSayWait(it, "someone is working in Tally")
			pickRefused(it, "typing")
			return false, false
		}
	}
	if pay && !pullEmpReady(it) {
		// review 245 R15 (M1): the day's other entries first, while the payroll's employees are not in FinCom yet
		for i := 1; i < len(w.want); i++ {
			if !payrollEntry(it.Company, w.heads[w.want[i]].Type) {
				w.want[0], w.want[i] = w.want[i], w.want[0]
				return false, true
			}
		}
		sent, more := pullEmployeesStep(w, port)
		pull.mu.Lock()
		still := pull.work == w
		pull.mu.Unlock()
		if !more && still && len(w.got)+len(w.gone) > 0 {
			pullFlush(w) // the day waits for the employees: what was read goes now (the cloud only)
		}
		return sent, more
	}
	tc := recorderTC(nil)
	var took float64
	tc.timed = func(sec float64) { took += sec }
	tc = entryTC(tc, it.Company, w.heads[mid].Type)
	tc.gentleMs = pullGentleMs()                 // ROUND 104 (b): the night's shorter rest before the send (entryTC gives a copy or tc)
	tc.sendYield = pullYield(it, pullFormOf(it)) // 2.5.16: looked at again right before the send
	limit := recorderLimitMs()
	if pay {
		limit = tc.limitMs
	}
	// ROUND 104 (a): Tally's company list asked once for the day (and again after any error, wait, use of the computer,
	// save in Tally or 10 minutes), not before every entry
	listed := pullCoListed(w, port)
	held := windowHoldFn()
	got, notFound, err := fetchVouchersByMasterProof(tc, it.Company, port, it.Day, []string{mid}, liveBodySec(), listed)
	if err == nil && !notFound && got[mid] == "" {
		// 2.5.15 item 2: only Tally's exact "Could not find Voucher" says an entry is gone; a whole answer that does not hold
		// the entry asked is an answer not read, asked again (never sent as no longer in Tally)
		err = errors.New("Tally's answer did not hold the entry asked (MasterID " + mid + "); read again, never taken as gone")
	}
	holdMs := held(time.Now().Add(-time.Duration(took * float64(time.Second))))
	if took == 0 {
		holdMs = 0
	}
	pullNoteWatched(holdMs)
	pullNoteLook(err == nil && took > 0, holdMs)
	if took > 0 && !pay && (err == nil || errors.Is(err, errRecorderStop)) {
		paceNote(it.Company, it.CGUID, paceObject, int(took*1000), holdMs, err == nil) // 2.5.16: the form's tier for the company
	}
	if err != nil || holdMs >= limit {
		w.coAt = time.Time{}
	} else if !listed {
		w.coAt, w.coReal, w.coPort = nowFn(), time.Now(), port // the list named the company just now (asked in the call)
	}
	switch {
	case errors.Is(err, errRetryWait) || gaveWay(err) || errors.Is(err, errReadStopped):
		return false, false
	case errors.Is(err, errSlowCompany):
		pullDrop(w) // marked slow meanwhile: not asked (the company's rule, slowco.go)
		return true, false
	case errors.Is(err, errRecorderStop):
		// ROUND 103 (1b, review): an entry's request over 2 s stops the period too (the freeze safety covers every
		// request of it, not only the day's list)
		pullStopDay(w, "over2s", "the entry with MasterID "+mid)
		return true, false
	case holdMs >= limit:
		pullStopDay(w, "window", fmt.Sprintf("Tally's window did not answer for %.1f s while the entry with MasterID %s was read", float64(holdMs)/1000, mid))
		return true, false
	case err == nil:
	case errors.Is(err, errFastShape):
		// 2.5.12: one entry never sinks a day: only that entry is held (its reason kept), the day's others go on
		if pullHoldEntry(w, mid, err.Error()) {
			w.asked++ // (asked once: pullHoldEntry does not count it)
			pullNote(it, "fetch", w)
			return true, true
		}
		pullMarkUpload(w, "shape", "")
		return true, false
	default:
		w.fails++
		liveSayOnce("pull|fetch|"+it.key(), fmt.Sprintf("Older entries of %s: an entry of %s was not read (%s); asked again later", it.Company, liveDay(it.Day), cutRunes(err.Error(), 160)))
		if w.fails >= 5 {
			pullDrop(w)
		}
		return true, false
	}
	w.asked++
	w.fails = 0
	w.want = w.want[1:]
	x := got[mid]
	h := w.heads[mid]
	switch {
	case x == "":
		w.gone = append(w.gone, mid) // Tally no longer has it
	case normDate(tagValue(x, "DATE")) != it.Day || !strings.EqualFold(strings.TrimSpace(tagValue(x, "GUID")), h.GUID):
		// moved to another day, or not the entry the day's list named: not sent; the day is counted again on its next turn
		writeLog(fmt.Sprintf("Older entries of %s: the entry with MasterID %s is no longer of %s in Tally; not sent (the day is counted again)", it.Company, mid, liveDay(it.Day)))
	default:
		pullKeep(w, mid, x)
	}
	pullNote(it, "fetch", w)
	return true, true
}

// 2.5.12: the largest entry FinCom takes in a day's call (tally-ingest MAX_RECORDER_XML, 2 MB; it refuses the whole call
// for one larger entry, which marked the whole day to be uploaded): a larger one is held alone (pullHoldEntry)
const pullEntryMax = 2 * 1024 * 1024

// 2.5.12: an entry read, as kept, goes with the day's others; one larger than FinCom takes is held alone
func pullKeep(w *pullWork, mid, x string) {
	if len(x) > pullEntryMax && pullHoldEntry(w, mid, fmt.Sprintf("the entry is larger than FinCom takes (%d characters); FinCom brings that day from Tally by itself to settle it", len(x))) {
		return
	}
	w.got = append(w.got, x)
}

// 2.5.12 (the owner's approval of 09-Nov-2026; the independent review's point 3): an entry of the day FinCom cannot take
// as Tally keeps it (an errFastShape, or larger than FinCom takes) is HELD ALONE; the day's other entries are read and
// sent as on any day. The day stays OPEN for that entry: nothing of it is sent as an entry (never a head taken as "seen":
// the voucher is missing or stale in FinCom, and the day must not look done); the entry and its reason go to FinCom with
// the day's last period_entries as "held": [{guid, masterId, alterId, type, why}]. tally-ingest (migration 154,
// tally_period_hold) keeps them on the day, keeps the day unfinished and lists it again by itself: every later pull and
// the night's catch-up ask Tally for that entry again (FinComVoucherObject, the one-entry request; no new request), and
// again after each bridge update; a read that takes it clears the mark and ends the day. After 3 tries that fail on one
// bridge version FinCom shows the manual step (the day's Day Book exported from Tally). Its reason is in the bridge's
// log and once in the tray's activity. false: not held (no GUID in the day's list for it: the caller marks the day as
// before). The caller counts the entry as asked
func pullHoldEntry(w *pullWork, mid, why string) bool {
	it, h := w.it, w.heads[mid]
	g := cleanGUID(h.GUID)
	if g == "" || !isTallyDate(it.Day) || !batchMidOK(mid) {
		return false
	}
	typ := strings.TrimSpace(h.Type)
	words := cutRunes(fmt.Sprintf("%s entry (MasterID %s) of %s held: %s", or(typ, "An"), mid, liveDay(it.Day), why), 300)
	if typ == "" {
		words = cutRunes(fmt.Sprintf("An entry (MasterID %s) of %s held: %s", mid, liveDay(it.Day), why), 300)
	}
	var rest []string
	for _, m := range w.want {
		if m != mid {
			rest = append(rest, m)
		}
	}
	w.want = rest
	w.fails = 0
	w.held = append(w.held, M{"guid": g, "masterId": mid, "alterId": h.Alter, "type": typ, "why": words})
	writeLog("Older entries of " + it.Company + ": " + words + " (the day's other entries are sent; the day stays open for this entry and FinCom asks for it again by itself)")
	liveSayOnce("pull|held|"+it.key()+"|"+mid, "Older entries of "+it.Company+": "+words)
	return true
}

// payroll (ROUND 103, B): the company's employees (FinComEmployees, 2.4.4's read) read and taken by FinCom before the first
// payroll entry of the period, so the entry's employee rows link. Taken for the day's own company GUID (review 245 R15,
// L2), looked at again after 10 minutes (the master counter may have moved)
func pullEmpKey(it pullItem) string { return companyKey(it.Company) + "|" + strings.ToLower(it.CGUID) }

func pullEmpReady(it pullItem) bool {
	pull.mu.Lock()
	at, ok := pull.empAt[pullEmpKey(it)]
	pull.mu.Unlock()
	return ok && nowFn().Sub(at) < 10*time.Minute && !nowFn().Before(at)
}

// review 245 R15 (M2): one step of the employees' read inside the period fetch: at most ONE request to Tally (the six
// conditions, pause and read-stop were looked at just before, by pullStep), Tally's window watched; a request over its
// 2 s stop or a window held 2 s or more stops the company (never asked again by itself). (M1): the wait is bounded: a try
// that does not get them (FinCom did not take them, nothing could be asked, a request not answered) counts; after
// EmployeeWaitTries tries or EmployeeWaitMin minutes the day's payroll entries are left out (pullPayrollGiveUp)
func pullEmployeesStep(w *pullWork, port int) (bool, bool) {
	it := w.it
	if w.empSince.IsZero() {
		w.empSince = nowFn()
	}
	if nowFn().Sub(w.empSince) >= pullEmpWait() {
		pullPayrollGiveUp(w, fmt.Sprintf("waited %d minutes", int(pullEmpWait().Minutes())))
		return false, true
	}
	if nowFn().Before(w.empNext) {
		pullSayWait(it, "the payroll's employees are read first (FinComEmployees), then its payroll entries")
		return false, false
	}
	var holdMs int
	ask := func(port int, x string) (string, error) {
		held := windowHoldFn()
		var took float64
		etc := recorderTC(func(sec float64) { took += sec })
		etc.sendYield = pullYield(it, pacePayroll) // 2.5.16: looked at again right before the send
		raw, err := invokeTally(etc, port, x, empSec())
		holdMs = held(time.Now().Add(-time.Duration(took * float64(time.Second))))
		if took == 0 {
			holdMs = 0
		}
		pullNoteWatched(holdMs)
		return raw, err
	}
	_, reqs, err := employeesCheckWith(it.Company, port, empOpt{guid: it.CGUID, port: port, maxReqs: 1, ask: ask})
	switch {
	case errors.Is(err, errRecorderStop):
		pullStopDay(w, "over2s", "the payroll's employees")
		return true, false
	case holdMs >= recorderLimitMs():
		pullStopDay(w, "window", fmt.Sprintf("Tally's window did not answer for %.1f s while the payroll's employees were read", float64(holdMs)/1000))
		return true, false
	case reqs == 0 && (gaveWay(err) || errors.Is(err, errRetryWait) || errors.Is(err, errReadStopped)):
		return false, false // nothing reached Tally; the day waits
	case err != nil && !gaveWay(err):
		writeLog("Older entries of " + it.Company + ": the payroll's employees: " + cutRunes(err.Error(), 200))
	}
	if employeesTakenFor(it.Company, it.CGUID) {
		pull.mu.Lock()
		pull.empAt[pullEmpKey(it)] = nowFn()
		pull.mu.Unlock()
		w.empTries, w.empSince, w.empNext = 0, time.Time{}, time.Time{}
		return reqs > 0, true
	}
	if reqs > 0 && err == nil && empReading(it.Company, it.CGUID) {
		pullNote(it, "employees", w)
		return true, true // read on at the next step (its conditions looked at again)
	}
	w.empTries++
	if w.empTries >= pullEmpTries() {
		pullPayrollGiveUp(w, fmt.Sprintf("%d tries", w.empTries))
		return reqs > 0, true
	}
	w.empNext = nowFn().Add(time.Minute)
	pullSayWait(it, "the payroll's employees are read first (FinComEmployees), then its payroll entries")
	return reqs > 0, false
}

// the employees' read of the company (that GUID) is under way (read in part)
func empReading(company, guid string) bool {
	_, g := empGUIDFor(company, guid)
	if g == "" {
		return false
	}
	empReadMu.Lock()
	defer empReadMu.Unlock()
	return empReads[companyKey(company)+"|"+g] != nil
}

// review 245 R15 (M1): the payroll entries of the day are left out (their employees did not reach FinCom); the rest of the
// day goes on, and the day is then marked "upload" with words naming the payroll
func pullPayrollGiveUp(w *pullWork, how string) {
	var keep []string
	for _, m := range w.want {
		if payrollEntry(w.it.Company, w.heads[m].Type) {
			w.paySkip++
		} else {
			keep = append(keep, m)
		}
	}
	w.want = keep
	writeLog(fmt.Sprintf("Older entries of %s: %s: the payroll's employees did not reach FinCom (%s): %d payroll entr%s of the day not asked; FinCom reads that day again by itself", w.it.Company, liveDay(w.it.Day), how, w.paySkip, map[bool]string{true: "y", false: "ies"}[w.paySkip == 1]))
}

// the size of the entries read and not sent (review 245 R3: a batch stays far below the cloud's body limit)
func pullGotBytes(w *pullWork) int {
	n := 0
	for _, x := range w.got {
		n += len(x)
	}
	return n
}

// the entries read go to FinCom (period_entries); taken: they are not sent again
func pullFlush(w *pullWork) bool {
	if len(w.got) == 0 && len(w.gone) == 0 && len(w.held) == 0 {
		return true
	}
	it := w.it
	// 2.4.9 review R1-3: a body of at most DayPullBatch entries and 4 MB (one entry over it at most), the rest in the next
	// (a group adds up to 100 entries at once)
	n, size := 0, 0
	for n < len(w.got) && n < pullFlushAt() && (n == 0 || size+len(w.got[n]) <= 4<<20) {
		size += len(w.got[n])
		n++
	}
	vs := make([]any, 0, n)
	for _, x := range w.got[:n] {
		vs = append(vs, x)
	}
	body := M{"kind": "period_entries", "company": it.Company, "company_guid": it.CGUID, "day": it.Day, "vouchers": vs, "gone": toAny(w.gone), "full": true}
	// 2.5.12 (pullHoldEntry): the day's LAST call says which of its entries are held, [] when none (so FinCom clears an
	// earlier mark when a retry took the entry); a call with more of the day's entries still to come says nothing of it
	last := n == len(w.got) && len(w.want) == 0
	held := 0
	if last {
		hs := make([]any, 0, len(w.held))
		for _, h := range w.held {
			hs = append(hs, h)
		}
		body["held"], held = hs, len(hs)
	}
	r := invokeCloud(body, 120)
	if !pullCloudOK(w, r, "the entries") {
		return false
	}
	if last {
		w.held = nil
	}
	writeLog(fmt.Sprintf("Older entries of %s: %s: %d entr%s sent to FinCom%s%s", it.Company, liveDay(it.Day), n, map[bool]string{true: "y", false: "ies"}[n == 1],
		map[bool]string{true: fmt.Sprintf(" (%d no longer in Tally)", len(w.gone)), false: ""}[len(w.gone) > 0],
		map[bool]string{true: fmt.Sprintf("; %d held (the day stays open for %s)", held, map[bool]string{true: "it", false: "them"}[held == 1]), false: ""}[held > 0]))
	w.got, w.gone = append([]string(nil), w.got[n:]...), nil
	fastRateNote(it, n) // next-fast-entries: the speed told in the beat, FastEntries on only (entries FinCom took, a minute)
	// an entry whose lines did not total zero was not taken: FinCom marked the day to be uploaded by hand (its words)
	if words := str(r.json["upload"]); words != "" {
		pullNoteUpload(it, "entries", words)
		pullFinish(w, "upload")
		return false
	}
	return true
}

// a day FinCom marked to be uploaded by hand: kept here for the tray's one quiet line (FinCom was told already)
func pullNoteUpload(it pullItem, why, words string) {
	pull.mu.Lock()
	pull.upload[it.key()] = M{"company": it.Company, "day": it.Day, "words": cutRunes(words, 300), "why": why, "at": nowFn().Format(time.RFC3339), "atN": nowFn().UnixNano(), "ver": BridgeVersion}
	// at most 500 kept (the oldest dropped from the tray's list first; FinCom keeps every one)
	for len(pull.upload) > 500 {
		ok, oldest := "", int64(-1)
		for k, v := range pull.upload {
			if a := toI64(v["atN"]); oldest < 0 || a < oldest {
				ok, oldest = k, a
			}
		}
		delete(pull.upload, ok)
	}
	pullSaveLocked()
	pull.mu.Unlock()
	writeLog("Older entries of " + it.Company + ": " + liveDay(it.Day) + " is not asked again (" + why + "): " + words)
}

// ROUND 103 (1b): reading older entries of the company stops: FinCom is told (period_stop: no day of the period is listed
// again until the person chooses again) and keeps one quiet line; here, no day of the company is asked again unless
// FinCom lists it under a newer choice (chosenAt after the stop). Told again until FinCom takes it (pullTell)
func pullStopCompany(w *pullWork, why, what string) {
	it := w.it
	words := "Tally took too long to give " + liveDay(it.Day) + ", so FinCom stopped reading older entries of " + it.Company + ". FinCom tries the days still missing again by itself."
	if why == "window" {
		words = "Tally stopped answering while FinCom read " + liveDay(it.Day) + ", so FinCom stopped reading older entries of " + it.Company + ". FinCom tries the days still missing again by itself."
	}
	writeLog(fmt.Sprintf("Older entries of %s: stopped at %s (%s): nothing more is asked of Tally for the period; FinCom tries the days still missing again by itself", it.Company, liveDay(it.Day), what))
	pull.mu.Lock()
	pull.stopCo[companyKey(it.Company)] = M{"company": it.Company, "day": it.Day, "why": why, "words": words, "at": nowFn().Format(time.RFC3339), "atN": nowFn().UnixNano(), "chosenAt": it.ChosenAt}
	var keep []pullItem
	for _, x := range pull.items {
		if companyKey(x.Company) != companyKey(it.Company) {
			keep = append(keep, x)
		}
	}
	pull.items = keep
	pullSaveLocked()
	pull.mu.Unlock()
	pullFinish(w, "stopped")
	pullTell("stop|"+companyKey(it.Company), M{"kind": "period_stop", "company": it.Company, "company_guid": it.CGUID, "day": it.Day, "why": why, "words": words, "chosenAt": it.ChosenAt})
}

// the day's turn ends: the cloud's next answer says whether it is done
func pullFinish(w *pullWork, how string) {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if pull.work == w {
		pull.work = nil
	}
	pull.done[w.it.key()] = nowFn()
	if _, ok := pull.retry[w.it.key()]; ok && how == "" {
		delete(pull.retry, w.it.key()) // 2.5.16: read whole after its hold: no longer held
		pullSaveLocked()
	}
	st := pull.state[companyKey(w.it.Company)]
	if st != nil {
		st["phase"] = or(how, "sent")
	}
}

// the day left for now (the cloud lists it again)
func pullDrop(w *pullWork) { pullFinish(w, "waiting") }

// the day marked "upload": FinCom is told (it never lists the day again) and the person sees one quiet line, once
func pullMarkUpload(w *pullWork, why, typ string) {
	it := w.it
	words := "Tally took too long to give " + liveDay(it.Day) + ". FinCom tries that day again by itself."
	if why == "payroll" {
		words = "FinCom could not read the payroll entries of " + liveDay(it.Day) + " from Tally (the payroll's employees did not reach FinCom). FinCom tries that day again by itself."
	} else if why != "over2s" {
		words = "FinCom could not read " + liveDay(it.Day) + " from Tally. FinCom tries that day again by itself."
	}
	body := M{"kind": "period_heads", "company": it.Company, "company_guid": it.CGUID, "day": it.Day, "upload": true, "why": why, "type": typ, "words": words}
	pullNoteUpload(it, why+map[bool]string{true: ", type " + typ, false: ""}[typ != ""], words)
	pullFinish(w, "upload")
	pullTell(it.key(), body)
}

// FinCom told that a day is to be uploaded: until it takes it (an answer 200 with ok), told again at most once a minute
// from the loop (review 245 R1: else FinCom kept listing the day and the year's count never ended). Nothing is asked of Tally.
func pullTell(key string, body M) {
	r := invokeCloud(body, 10)
	if r.code == 200 && r.json != nil && truthy(r.json["ok"]) {
		pull.mu.Lock()
		delete(pull.tell, key)
		if e := pull.upload[key]; e != nil {
			e["toldN"] = nowFn().UnixNano() // 2.5.13: FinCom took the mark now (pullUploadRelease)
		}
		pullSaveLocked()
		pull.mu.Unlock()
		return
	}
	pull.mu.Lock()
	pull.tell[key] = M{"body": body, "at": nowFn()}
	pullSaveLocked()
	pull.mu.Unlock()
	liveSayOnce("pull|upcloud|"+key, "Older entries of "+str(body["company"])+": FinCom was not told that "+liveDay(str(body["day"]))+" is to be uploaded; it is told again later")
}

// in the background, one at a time (review 245 R2: an unreachable cloud never holds the day reads)
var pullTelling atomic.Bool

func pullTellAgain() {
	if !pullTelling.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer pullTelling.Store(false)
		pullTellDue()
	}()
}

func pullTellDue() {
	pull.mu.Lock()
	var due []string
	var bodies []M
	for k, v := range pull.tell {
		if t, ok := v["at"].(time.Time); !ok || nowFn().Sub(t) >= time.Minute {
			due, bodies = append(due, k), append(bodies, obj(v["body"]))
		}
	}
	pull.mu.Unlock()
	for i, k := range due {
		pullTell(k, bodies[i])
	}
}

// the days to upload and those FinCom has not taken yet, kept on disk (review 245 R2: a restart never asks such a day of
// Tally again)
func pullFile() string { return sp("period-upload.json") }

// a snapshot taken under the lock; written to disk after it is let go (review 245 R3: no disk write while holding the lock
// the request gate reads), in order (pullSaveMu)
// stopped for this company, unless FinCom lists the day under a choice made after the stop (the person chose again)
func pullStoppedFor(company, chosenAt string) bool {
	pull.mu.Lock()
	st := pull.stopCo[companyKey(company)]
	pull.mu.Unlock()
	if st == nil {
		return false
	}
	// 2.5.16 (daystop2516.go; the owner's YES of 13-Nov-2026): a stop lifts here by itself after 24 hours (made by an
	// earlier bridge, or with a cloud without migration 197)
	if a := toI64(st["atN"]); a > 0 && nowFn().UnixNano()-a >= int64(pullRetryHold) {
		pull.mu.Lock()
		delete(pull.stopCo, companyKey(company))
		delete(pull.tell, "stop|"+companyKey(company))
		pullSaveLocked()
		pull.mu.Unlock()
		writeLog("Older entries of " + company + ": the stop of " + liveDay(str(st["day"])) + " is over 24 hours old: lifted; read again, one day at a time")
		return false
	}
	// a different choice than the one stopped (FinCom's own time of the choice, compared as FinCom gives it: no clock of
	// this computer is involved); the stop of the old choice is not told again
	if chosenAt != "" && chosenAt != str(st["chosenAt"]) {
		pull.mu.Lock()
		delete(pull.stopCo, companyKey(company))
		delete(pull.tell, "stop|"+companyKey(company))
		pullSaveLocked()
		pull.mu.Unlock()
		writeLog("Older entries of " + company + ": chosen again in FinCom after the stop; read again, one day at a time")
		return false
	}
	return true
}

func pullSaveLocked() {
	tell := M{}
	for k, v := range pull.tell {
		tell[k] = obj(v["body"])
	}
	up := M{}
	for k, v := range pull.upload {
		up[k] = v
	}
	stop := M{}
	for k, v := range pull.stopCo {
		stop[k] = v
	}
	pullRetryTrimLocked()
	retry := M{}
	for k, v := range pull.retry {
		retry[k] = v
	}
	postedTrimLocked()
	posted := M{}
	for k, v := range pull.posted {
		posted[k] = v
	}
	pullSaveText.Store(jsonText(M{"upload": up, "tell": tell, "stop": stop, "retry": retry, "posted": posted}))
	go pullSaveNow()
}

var (
	pullSaveText atomic.Value
	pullSaveMu   sync.Mutex
)

func pullSaveNow() {
	pullSaveMu.Lock()
	defer pullSaveMu.Unlock()
	if t, ok := pullSaveText.Load().(string); ok && t != "" {
		_ = saveFileBak(pullFile(), t, wholeJSON) // 2.5.15 (safefile.go)
		pullSaveText.CompareAndSwap(t, "")        // a newer snapshot stored meanwhile stays, for its own write
	}
}

func pullLoad() {
	j := readObjFileBak(pullFile())
	if j == nil {
		return
	}
	defer pullLogFlush() // 2.5.13 (after the unlock below)
	pull.mu.Lock()
	defer pull.mu.Unlock()
	// 2.5.13: the marks of an older bridge (made before an update) are dropped, with what was left to tell FinCom of them:
	// FinCom's own marks decide (a day it still marks is not listed; one it lists is read again)
	older := map[string]bool{}
	for k, v := range obj(j["upload"]) {
		if e := obj(v); e != nil {
			if str(e["ver"]) != BridgeVersion {
				older[k] = true
				continue
			}
			pull.upload[k] = e
		}
	}
	for k, v := range obj(j["tell"]) {
		if b := obj(v); b != nil && !older[k] {
			pull.tell[k] = M{"body": b, "at": time.Time{}}
		}
	}
	for k, v := range obj(j["stop"]) {
		if e := obj(v); e != nil {
			pull.stopCo[k] = e
		}
	}
	for k, v := range obj(j["retry"]) {
		if e := obj(v); e != nil && toI64(e["untilN"]) > 0 {
			pull.retry[k] = e // 2.5.16: kept across a restart and an update (FinCom keeps its own hold too)
		}
	}
	for k, v := range obj(j["posted"]) {
		if e := obj(v); e != nil && str(e["mark"]) != "" && toI64(e["atN"]) > 0 {
			pull.posted[k] = M{"mark": cutRunes(str(e["mark"]), 60), "atN": toI64(e["atN"])} // 2.5.23: a spent mark stays spent
		}
	}
	if len(older) > 0 {
		pullSaveLocked()
		pull.logs = append(pull.logs, fmt.Sprintf("Older entries: %d day%s marked to upload by an earlier bridge version: the marks dropped here (FinCom's own marks decide)", len(older), map[bool]string{true: "", false: "s"}[len(older) == 1]))
	}
}

// 2.5.13: FinCom's period list hands out only the days it does not mark to upload (tally_period_next_paced: upload_at is
// null; a check or fill day only when FinCom asks for it again), so a day listed that this bridge marked "upload" here
// means FinCom cleared its mark (the day reset in FinCom): the local mark is dropped and the day read again. Not while
// FinCom has not taken the mark yet (it is still to be told: FinCom's list does not know of it), nor within
// pullUploadGrace of FinCom taking it (a beat answered meanwhile may be older than the mark), nor more than
// pullUploadReleaseMax times a day in one run (never a loop of reads). Called with pull.mu held.

const (
	pullUploadGrace      = 2 * time.Minute
	pullUploadReleaseMax = 3
)

func pullUploadReleaseLocked(it pullItem) bool {
	k := it.key()
	e := pull.upload[k]
	if e == nil {
		return true
	}
	if _, pending := pull.tell[k]; pending {
		return false
	}
	at := toI64(e["toldN"])
	if a := toI64(e["atN"]); a > at {
		at = a
	}
	if at > 0 && nowFn().Sub(time.Unix(0, at)) < pullUploadGrace {
		return false
	}
	if pull.released == nil {
		pull.released = map[string]int{}
	}
	if pull.released[k] >= pullUploadReleaseMax {
		return false
	}
	pull.released[k]++
	delete(pull.upload, k)
	pullSaveLocked()
	pull.logs = append(pull.logs, "Older entries of "+it.Company+": "+liveDay(it.Day)+" is listed again by FinCom (its mark to upload cleared there): read again")
	return true
}

// 2.5.13: the log lines noted while pull.mu is held, written after it is let go (no disk write under the lock)
func pullLogFlush() {
	pull.mu.Lock()
	ls := pull.logs
	pull.logs = nil
	pull.mu.Unlock()
	for _, l := range ls {
		writeLog(l)
	}
}

// --- for the beat and the tray
func pullBeat() M {
	b := pullBeatLocked()
	// next-fast-entries (review of 0de692f49, 1 and 9): only with FastEntries on, the fast read's switch, sizes and each
	// company's speed (periodPull.fast); with it off the beat is exactly staging-next's
	if fastOn() {
		b["fast"] = fastBeat()
	}
	return b
}

func pullBeatLocked() M {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	cos := M{}
	for k, v := range pull.state {
		cos[k] = v
	}
	stopped := []any{}
	for p, why := range pull.stopped {
		stopped = append(stopped, M{"port": p, "why": why})
	}
	stopCo := []any{}
	for _, v := range pull.stopCo {
		stopCo = append(stopCo, v)
	}
	return M{"companies": cos, "uploadDays": pullUploadListLocked(), "stopped": stopped, "stoppedCompanies": stopCo, "retryDays": pullRetryBeatLocked()}
}

func pullUploadList() []any {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return pullUploadListLocked()
}

func pullUploadListLocked() []any {
	var ks []string
	for k := range pull.upload {
		ks = append(ks, k)
	}
	// the newest last (review 245 R1: the 50 kept are the latest marked, of every company)
	sort.Slice(ks, func(a, b int) bool {
		x, y := toI64(pull.upload[ks[a]]["atN"]), toI64(pull.upload[ks[b]]["atN"])
		if x != y {
			return x < y
		}
		return ks[a] < ks[b]
	})
	out := []any{}
	for _, k := range ks {
		out = append(out, pull.upload[k])
	}
	if len(out) > 50 {
		out = out[len(out)-50:]
	}
	return out
}

// ROUND 103 (1b): started just before a request goes to Tally; the function it gives back stops the probe and says how
// long, at most, Tally's window did not answer (ms) while the request was at Tally. Windows: WM_NULL sent to each visible
// window of this user's tally.exe every 200 ms with a 250 ms limit (SendMessageTimeout, SMTO_ABORTIFHUNG); nothing is
// sent to Tally's port. Elsewhere: the tests' stand-in
var windowHoldFn = platWindowHold

// a spell of Tally's window not answering
type spell struct{ a, z time.Time }

// the longest spell (ms) after from (the moment the request was sent: the wait for Tally's lock is not counted)
func worstSpellFrom(sp []spell, from time.Time) int {
	worst := 0
	for _, x := range sp {
		a := x.a
		if a.Before(from) {
			a = from
		}
		if ms := int(x.z.Sub(a).Milliseconds()); ms > worst {
			worst = ms
		}
	}
	return worst
}

// ROUND 103 (1b): the companies whose older entries are stopped, for the tray's one quiet notice each
func pullStoppedList() []any {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	out := []any{}
	for _, v := range pull.stopCo {
		out = append(out, v)
	}
	return out
}

// --- ROUND 104 (the owner's choice (a) of 22-Oct-2026: g10 of the real-Tally gate 39647340380, about 165 entries a
// minute). No request added or changed; one in flight, postings first, the 2 s stop (3 s a payroll entry) and the
// freeze safety as before
var (
	pullIdleFn     = platIdleSec       // seconds since the person last used this computer (the tests replace it)
	pullRespondsFn = platTallyResponds // a fresh look at Tally's window (the tests replace it)
	pullSavedFn    = pullLastSave      // the last save in Tally for the company (its recorder file), zero when none
)

func pullCoListSec() int { return maxI(60, minI(keepNum("DayPullCompanyListSec", 600), 600)) }

func pullLastSave(it pullItem) time.Time {
	if _, last := recorderHolding(it.Company, it.CGUID); last != "" {
		if t, err := time.ParseInLocation("2006-01-02T15:04:05", last, time.Local); err == nil {
			return t
		}
	}
	return time.Time{}
}

// (a) Tally's company list on this port named the company for the day being read and still stands: asked under 10
// minutes ago (DayPullCompanyListSec, never more), on the same port, with no error and no wait since (both clear coAt),
// nobody using the computer since and no save in Tally for the company since. Anything else: asked again before the
// entry (the crash guard of 2.3.4: an object export naming a company that is not open stops Tally)
func pullCoListed(w *pullWork, port int) bool {
	if w == nil || w.coAt.IsZero() || w.coReal.IsZero() || w.coPort != port {
		return false
	}
	lim := time.Duration(pullCoListSec()) * time.Second
	if d := nowFn().Sub(w.coAt); d < 0 || d >= lim {
		return false
	}
	since := time.Since(w.coReal)
	if since < 0 || since >= lim {
		return false
	}
	if idle := pullIdleFn(); idle >= 99999 || idle < since.Seconds() {
		// the keyboard or mouse used since the list was asked (a company may have been closed), or not known here (the
		// bridge as a service with no tray to tell it): asked again
		return false
	}
	if s := pullSavedFn(w.it); !s.IsZero() && !s.Before(w.coReal.Add(-time.Second)) {
		return false // a save in Tally for the company since (its file's time is to the second)
	}
	return true
}

// (b) at night (FinCom's periodNight) the period's requests rest DayPullNightGentleMs (100 ms, at least 50) before the
// send instead of GentleMs; 0 (the setting's) by day or when GentleMs is not longer
func pullGentleMs() int {
	if !pullNight() {
		return 0
	}
	g := maxI(50, keepNum("DayPullNightGentleMs", 100))
	if g >= toInt(cfg("GentleMs")) {
		return 0
	}
	return g
}

// (b) the window look before a step: at night, the probe of the period request just answered (Tally's window watched to
// that request's end, never 250 ms without answering) stands for it for 2 s; else a fresh look
func pullWindowOK() bool {
	if tallyNotResponding.Load() {
		return false
	}
	if pullNight() {
		pull.mu.Lock()
		at, hold := pull.lookAt, pull.lookHold
		pull.mu.Unlock()
		if !at.IsZero() && hold >= 0 && hold < 250 && time.Since(at) >= 0 && time.Since(at) < 2*time.Second {
			return true
		}
	}
	return pullRespondsFn()
}

func pullNoteLook(ok bool, holdMs int) {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	if ok && holdMs >= 0 && holdMs < 250 {
		pull.lookAt, pull.lookHold = time.Now(), holdMs
		return
	}
	pull.lookAt, pull.lookHold = time.Time{}, -1
}

// ROUND 103 (review): Tally's window could not be watched (no window of Tally seen: the bridge as a Windows service, in
// session 0): said once in the log; the 2 s stop of every request still holds
func pullNoteWatched(holdMs int) {
	if holdMs < 0 {
		liveSayOnce("pull|nowatch", "Older entries: Tally's window cannot be watched from here (no window of Tally seen, e.g. the bridge runs as a Windows service); the 2 s stop of every request still applies")
	}
}
