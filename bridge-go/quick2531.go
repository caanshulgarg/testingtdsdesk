package main

// 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now as a person presses it.
//
//	(a) it reads only the company it was pressed for: FinCom's cloud answers the heartbeat with updateNow:{companies:[…]}
//	    (plain true from an older cloud or app: every company open, as before), the local /keep with the company asked;
//	(b) a press ends the bridge's "leave Tally alone" back-off for that company's Tally (never the typing gate: someone
//	    typing in Tally is still given way to), a run waiting out a back-off or uploading what it read starts the pressed
//	    Update now at once, and the beat says why a run waits (keepWait: userInTally, posting, backoff with until, upload);
//	(c) its day-book pass reads the days changed since the last read (Tally's change list above the change number the
//	    last read saw: TDSDeskKeepList as keepListAboveRequest builds it, one request under the 2 s stop) and the last
//	    KeepQuickDays (7) days; the whole year stays for the nightly and daily catch-ups.
//
// No new kind of request: TDSDeskKeepList (undated, above an AlterID) and the Day Book are the requests the bridge already
// sends, fewer of them. One request in flight, postings first and the 2 s stop are as before.

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// --- (a) and (b): the press

// a press of Update now, for these companies (none: every company open in this user's Tally, as before 2.5.31); press:
// the companies a person pressed it for (the Update now button, payroll's press), whose Tally is no longer left alone
func wakeUpdateFor(cos, press []string) {
	noteUse()
	var only []string
	for _, c := range cos {
		if c = strings.TrimSpace(c); c != "" {
			only = append(only, c)
		}
	}
	only = uniqSorted(only)
	for _, c := range only {
		askLinksFor(c) // next-bridge-248: a company just linked in FinCom goes at the next push, not 5 minutes later
	}
	requestKeepNow()
	pressClearBackoff(press)
	r := runReq{kind: "now", why: "Update now", quick: true}
	if len(only) > 0 {
		r.only = only
	}
	startKeepRun(r)
}

// pressed: counted, so a run sleeping out a back-off (sleepBackoff) wakes at once
var pressGen atomic.Int64

// a person's press ends the back-off at most once every 5 minutes for a company (PressClearMin)
var (
	pressMu    sync.Mutex
	pressClear = map[string]time.Time{}
)

// (b) a person's press ends the back-off of the Tally its company is open in (every Tally when the company is not in the
// last list of open companies). The count of failures is kept (the next failure waits longer, as before); the typing gate
// is not touched. Only for a press a person made (never FinCom's own read before a posting), at most once every 5 minutes
// for a company
func pressClearBackoff(cos []string) {
	if len(cos) == 0 {
		return
	}
	every := time.Duration(keepNum("PressClearMin", 5)) * time.Minute
	pressMu.Lock()
	var due []string
	for _, c := range cos {
		k := companyKey(c)
		if t, ok := pressClear[k]; ok && time.Since(t) < every {
			continue
		}
		pressClear[k] = time.Now()
		due = append(due, c)
	}
	pressMu.Unlock()
	if len(due) == 0 {
		return
	}
	pressGen.Add(1)
	ports := pressPorts(due)
	bgMu.Lock()
	var was []string
	for p, b := range bgBack {
		if ports != nil && !ports[p] {
			continue
		}
		if nowFn().Before(b.until) {
			was = append(was, b.until.Format("15:04"))
			bgBack[p] = keepBack{b.n, time.Time{}}
		}
	}
	bgMu.Unlock()
	if len(was) > 0 {
		sort.Strings(was)
		writeLog("Update now pressed: Tally is no longer left alone (it was until " + strings.Join(was, ", ") + "); someone typing in Tally is still given way to")
	}
}

// the ports of the Tallys these companies are open in, from the last list of open companies (Tally is not asked); nil:
// every port (no company named, or none of them in the list)
func pressPorts(cos []string) map[int]bool {
	if len(cos) == 0 {
		return nil
	}
	want := map[string]bool{}
	for _, c := range cos {
		want[companyKey(c)] = true
	}
	coMu.Lock()
	l := copySessions(coCache)
	coMu.Unlock()
	out := map[int]bool{}
	for _, s := range l {
		for _, c := range sessCompanies(s) {
			if want[companyKey(str(c["name"]))] {
				out[toInt(s["port"])] = true
			}
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// sleeps out a back-off until t; a press of Update now (pressGen) or the bridge stopping ends it at once
func sleepBackoff(t time.Time) {
	g := pressGen.Load()
	for !stopping() && nowFn().Before(t) && pressGen.Load() == g {
		sleepOrStop(minDur(time.Second, t.Sub(nowFn())))
	}
}

// (b) after a run: what came in goes on to FinCom's cloud for d at most (Tally is not asked); a pressed Update now queued
// behind the run is looked for at each pass and starts at once (one push first: it pushes as it goes). Said in the beat
var keepPushFn func() int // the tests' hook (nil: invokeCloudPush)

func keepPush() int {
	if f := keepPushFn; f != nil {
		return f()
	}
	return invokeCloudPush()
}

func keepUploadAfter(d time.Duration) {
	defer setKeepWait("", "")
	until := time.Now().Add(d)
	for !stopping() {
		if kwNowNext() {
			keepPush()
			return
		}
		if !time.Now().Before(until) {
			return
		}
		setKeepWait("upload", "")
		if keepPush() == 0 {
			return
		}
		for end := time.Now().Add(10 * time.Second); time.Now().Before(end) && !stopping() && !kwNowNext(); {
			sleepOrStop(time.Second)
		}
	}
}

// a run whose day-book pass is the whole year: the nightly catch-up and the daily one, and an Update now nobody pressed
// (a company's first read, the masters read again, one asked before the bridge started again)
func runWantsYear(r runReq) bool {
	return r.kind == "nightly" || (r.kind == "now" && !r.quick)
}

// --- (c) the day-book pass of a pressed Update now

// KeepQuickDays: the last days a pressed Update now always reads (default 7: a week covers entries keyed in a few days
// late, a weekend, and an entry deleted in that week, which Tally's change list cannot show; 7 days fit one Day Book
// request of a slice, and never more than two when a month ends among them)
func quickDays() int { return maxI(1, minI(31, keepNum("KeepQuickDays", 7))) }

// KeepQuickFullDays: a quick pass only while the whole year was read within these days (default 7), so an older day's
// deletion or a date moved back waits a week at most even where the nightly catch-up never runs
func quickFullDays() int { return maxI(1, keepNum("KeepQuickFullDays", 7)) }

// KeepQuickMaxSpan: more changes than this since the last read and the whole year is read (Tally's change list of so
// many would not come in 2 s; the recorder's own limit, RecorderBMaxSpan, is 500)
func quickMaxSpan() int64 { return int64(maxI(1, keepNum("KeepQuickMaxSpan", 500))) }

// the days a pressed Update now reads (sorted; never nil for a quick pass), or nil and why the whole year is read; an
// error only when the change list gave way (a posting first, Tally left alone): the plan is made again
func (k *keepRun) quickPlan(company string, port int, st M, td string) ([]string, string, error) {
	if !k.quick || k.kind != "now" {
		return nil, "", nil
	}
	from := str(st["from"])
	if !isTallyDate(from) {
		return nil, "the copy's first day is not known", nil
	}
	read := toI64(st["readAlter"])
	if read <= 0 {
		return nil, "no read of the whole year noted with Tally's change number yet", nil
	}
	at, err := time.ParseInLocation("2006-01-02T15:04:05", str(st["roundAt"]), time.Local)
	if err != nil {
		return nil, "the whole year was never read here", nil
	}
	if nowFn().Sub(at) > time.Duration(quickFullDays())*24*time.Hour {
		return nil, fmt.Sprintf("the whole year was last read on %s, more than %d days ago", at.Format("02-Jan-2006"), quickFullDays()), nil
	}
	cur := k.alter[company]
	switch {
	case cur <= 0:
		return nil, "Tally did not say its change number", nil
	case cur < read:
		return nil, fmt.Sprintf("Tally's change number went back (%d, the last read saw %d)", cur, read), nil
	case cur-read > quickMaxSpan():
		return nil, fmt.Sprintf("%d changes since the last read", cur-read), nil
	}
	set := map[string]bool{}
	add := func(d string) {
		if isTallyDate(d) && d >= from && d <= td {
			set[d] = true
		}
	}
	// next-oss-tallysync (tally-database-loader's "no change found"): Tally's change number where the last read left it
	// means nothing was saved, altered, cancelled or deleted since (each moves ALTVCHID), so the recent days are not
	// read again; only when this check gave the number, the same as the round's (a stale one never counts as unchanged)
	live, given := companyAlterKnown(company)
	unchanged := given && live == cur && cur == read
	for i := 0; i < quickDays() && !unchanged; i++ {
		add(addDays(td, -i))
	}
	// the days since the last read's today: an entry saved then but dated later was left out by it (d <= td), and its
	// AlterID is below read now (bounded: the whole year is read at least every KeepQuickFullDays, which sets next)
	if nx := str(st["next"]); isTallyDate(nx) {
		for d := nx; d <= td; d = addDays(d, 1) {
			add(d)
		}
	}
	for _, d := range strs(st["skipped"]) {
		add(d) // a day Tally could not give: tried again at the next Update now (as the whole year's pass does)
	}
	changed := 0
	if cur > read {
		// the entries changed since the last read, as GUID, MasterID, AlterID and date: one request under the 2 s stop
		if k.pressOn {
			k.holdNow()
		}
		raw, err := invokeTally(k.checkTC(), port, keepListAboveRequest(company, read), 60)
		if err != nil {
			if gaveWay(err) {
				return nil, "", err
			}
			return nil, "Tally's list of changes did not come (" + cut(err.Error(), 120) + ")", nil
		}
		if !wholeEnvelope(raw) {
			return nil, "Tally's list of changes was cut short", nil
		}
		for _, m := range reVchBlock.FindAllString(raw, -1) {
			if toI64(tagNum(m, "ALTERID")) <= read {
				continue
			}
			d := normDate(tagValue(m, "DATE"))
			if d == "" {
				return nil, "an entry in Tally's list of changes has no date", nil
			}
			if !set[d] && d >= from && d <= td {
				changed++
			}
			add(d)
		}
	}
	days := make([]string, 0, len(set))
	for d := range set {
		days = append(days, d)
	}
	sort.Strings(days)
	writeLog(fmt.Sprintf("Keeping %s: Update now reads %d day(s): the last %d day(s), and %d more changed in Tally since change number %d (not the whole year)", company, len(days), quickDays(), changed, read))
	return days, "", nil
}

// the round's next slice: the whole year's from roundNext, or a quick pass's next run of consecutive days (one month at
// most, sl days at most); more false when nothing is left
func roundSlice(st M, sl int, td string) (f, t string, more bool) {
	if st["quick"] != nil {
		ds := strs(st["quick"])
		if len(ds) == 0 {
			return "", "", false
		}
		f, t = ds[0], ds[0]
		for _, d := range ds[1:] {
			if d != addDays(t, 1) || d[:6] != f[:6] || len(dayRange(f, d)) > sl {
				break
			}
			t = d
		}
		return f, t, true
	}
	f = str(st["roundNext"])
	if f > td {
		return "", "", false
	}
	t = addDays(f, sl-1)
	if e := monthEnd(f[:6]); t > e {
		t = e // a slice never crosses a month's end
	}
	if t > td {
		t = td
	}
	return f, t, true
}

// the round is past day d (read, or given up after three tries)
func roundPast(st M, d string) {
	if st["quick"] != nil {
		var left []string
		for _, x := range strs(st["quick"]) {
			if x > d {
				left = append(left, x)
			}
		}
		st["quick"] = toAny(left)
		return
	}
	st["roundNext"] = addDays(d, 1)
}
