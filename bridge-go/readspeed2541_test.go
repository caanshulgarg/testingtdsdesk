package main

// bridge 2.5.41: the read-speed changes. Nothing new is asked of Tally: the same requests, only when they go (an early beat
// by day), how many days one FinComDayHeads range carries (7 first, cut under 0.8 s as before) and when the daily
// catch-up starts. Made-up companies and days only.

import (
	"strings"
	"testing"
	"time"
)

// 1. by day, the listed days done: FinCom is asked for more at once, at most every 10 s, only while it lists days
func TestR2541EarlyBeatByDayWhileListed(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250930", 1000, "Sales")
	drain := func() bool {
		select {
		case <-beatNow:
			return true
		default:
			return false
		}
	}
	drain()
	at := time.Date(2026, 12, 22, 11, 0, 0, 0, time.Local)
	nowWas := nowFn
	nowFn = func() time.Time { return at }
	t.Cleanup(func() { nowFn = nowWas })
	pullAfterTurn(0)
	if drain() {
		t.Fatal("an early beat with nothing listed")
	}
	applyPeriodDays(nightList(1, false)) // by day
	drain()
	pullRun(t, 10)
	drain() // (a beat the run itself asked for, telling FinCom)
	pull.mu.Lock()
	pull.listed = true // FinCom's next list names a day left to read (as its answer to that beat would)
	pull.mu.Unlock()
	pullAfterTurn(0)
	if !drain() {
		t.Fatal("no early beat by day after the listed days were done")
	}
	at = at.Add(5 * time.Second)
	pullAfterTurn(0)
	if drain() {
		t.Fatal("a second early beat within 10 s")
	}
	at = at.Add(6 * time.Second)
	pullAfterTurn(0)
	if !drain() {
		t.Fatal("no early beat after 10 s")
	}
	pullAfterTurn(1) // a turn that sent something: no beat
	if drain() {
		t.Fatal("an early beat while reading")
	}
	applyPeriodDays(M{"periodDays": []any{}}) // the period read: the beat's own time again
	at = at.Add(time.Minute)
	pullAfterTurn(0)
	if drain() {
		t.Fatal("an early beat with FinCom's list empty")
	}
}

// 2. ranges: 2 sparse days are enough, 7 days first (still cut under 0.8 s); a passed check is kept for later runs
func TestR2541RangeCheckKept(t *testing.T) {
	f, _, _, days := r2512Sparse(t, 12)
	applyPeriodDays(r2512List(days...))
	pullRun(t, 120)
	rs := r2512Ranges(f)
	if len(rs) < 1 || rs[0] != [2]string{days[2], days[8]} {
		t.Fatalf("ranges: %v", rs)
	}
	k := pullRangeCoKey(pullItem{Company: zz, CGUID: b220CoGUID})
	if o := obj(readObjFile(pullRangeOffFile())[pullRangeOkKey(k)]); o == nil || str(o["company"]) != zz {
		t.Fatalf("the passed check not kept: %s", readText(pullRangeOffFile()))
	}
	// the next run (the bridge restarted): no check again, the ranges' companies not off
	rng.mu.Lock()
	rng.verified, rng.offSaved = map[string]bool{}, nil
	checked, off := pullRangeCheckedLocked(k), pullRangeOffLocked(k)
	rng.mu.Unlock()
	if !checked || off {
		t.Fatalf("after a restart: checked %v, off %v", checked, off)
	}
	// a difference later still turns ranges off for good (off comes first)
	pullRangeOffForGood(pullItem{Company: zz, CGUID: b220CoGUID}, "made-up difference")
	rng.mu.Lock()
	off = pullRangeOffLocked(k)
	rng.mu.Unlock()
	if !off {
		t.Fatal("ranges not off after a difference")
	}
	if pullRangeCap(pullRangeStart, 200) != 4 || pullRangeStart != 7 || pullRangeSparseN != 2 {
		t.Fatal("7 days first, cut so the prediction stays under 0.8 s; 2 sparse days")
	}
	if !strings.Contains(dayHeadsRangeWords2541, "7 days first") || !strings.Contains(readText("../docs/tally-allowlist.md"), dayHeadsRangeWords+dayHeadsRangeWords2541) {
		t.Fatal("the allow-list row's words")
	}
}

// 3. the daily catch-up from the first idle moment (FinCom in use no longer waits, unless set); more tries a day only
// while the company's first read is unfinished
func TestR2541DailyCatchUpIdleAndFirstRead(t *testing.T) {
	_, _ = mrSetup(t)
	var asked []runReq
	dcStart = func(r runReq) bool { asked = append(asked, r); return true }
	open := dcOwnOpen
	dcOwnOpen = func() []string { return []string{zz} }
	t.Cleanup(func() { dcStart, dcOwnOpen = func(r runReq) bool { return startKeepRun(r) }, open })
	dcMu.Lock()
	dcAt = time.Time{}
	dcMu.Unlock()
	day := time.Date(2026, 12, 23, 11, 0, 0, 0, time.Local)
	nowWas := nowFn
	nowFn = func() time.Time { return day }
	t.Cleanup(func() { nowFn = nowWas })
	pull.mu.Lock()
	pull.listed = false // no older days listed by FinCom (another test's list gone)
	pull.mu.Unlock()
	noteUse() // FinCom used a moment ago
	if !dayCatchCheck() || len(asked) != 1 {
		t.Fatalf("not started at the first idle moment: %v", asked)
	}
	// never read in full: more than 4 tries a day (30 minutes apart), up to DayCatchMaxFirst
	for i := 0; i < 11; i++ {
		day = day.Add(31 * time.Minute)
		if !dayCatchCheck() {
			t.Fatalf("first read: try %d not started", i+2)
		}
	}
	day = day.Add(31 * time.Minute)
	if dayCatchCheck() || len(asked) != 12 {
		t.Fatalf("first read: tries %d, want 12", len(asked))
	}
	// FinCom still listing older days counts as a first read too
	pull.mu.Lock()
	pull.listed = true
	pull.mu.Unlock()
	if dayCatchMaxFor(M{"everOk": true}) != 12 {
		t.Fatal("not more tries while FinCom lists older days")
	}
	pull.mu.Lock()
	pull.listed = false
	pull.mu.Unlock()
	// read in full once: the next day 4 a day as before
	dayCheckNote(zz, true, "")
	day = time.Date(2026, 12, 24, 11, 0, 0, 0, time.Local)
	for i := 0; i < 4; i++ {
		day = day.Add(31 * time.Minute)
		if !dayCatchCheck() {
			t.Fatalf("try %d not started", i+1)
		}
	}
	day = day.Add(31 * time.Minute)
	if dayCatchCheck() || len(asked) != 16 {
		t.Fatalf("a fifth try after the first read: %d", len(asked))
	}
}

// review C1: a day FinCom keeps listing after this bridge finished it (pull.done) does not keep the 10 s beat going; by
// day no early beat while a person types in Tally or a posting goes
func TestR2541EarlyBeatNotForDoneDaysOrPerson(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250930", 1000, "Sales")
	drain := func() bool {
		select {
		case <-beatNow:
			return true
		default:
			return false
		}
	}
	drain()
	at := time.Date(2026, 12, 22, 11, 0, 0, 0, time.Local)
	nowWas := nowFn
	nowFn = func() time.Time { return at }
	t.Cleanup(func() { nowFn = nowWas })
	applyPeriodDays(nightList(1, false))
	pullRun(t, 10)
	applyPeriodDays(nightList(1, false)) // FinCom lists the day it was just told (its answer a moment behind)
	drain()                              // (a beat the run itself asked for, telling FinCom)
	pull.mu.Lock()
	listed := pull.listed
	pull.mu.Unlock()
	at = at.Add(time.Minute)
	pullAfterTurn(0)
	if listed || drain() {
		t.Fatal("the 10 s beat kept going for a day finished here")
	}
	// a new day listed, a person typing in Tally: the beat keeps its own time
	pullDay(f, "20250929", 1100, "Sales")
	l := pullList("20250929")
	applyPeriodDays(l)
	pull.mu.Lock()
	pull.done["x"] = time.Time{}
	pull.work = nil
	pull.mu.Unlock()
	drain()
	typing := keepTypingFn
	keepTypingFn = func() bool { return true }
	t.Cleanup(func() { keepTypingFn = typing })
	at = at.Add(time.Minute)
	pullAfterTurn(0)
	if drain() {
		t.Fatal("an early beat by day while someone types in Tally")
	}
}
