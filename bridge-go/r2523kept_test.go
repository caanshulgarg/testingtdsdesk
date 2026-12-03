package main

// FinCom Bridge 2.5.23, the independent review of the posted read back (F1, F5). FinCom names a posted day ONCE (its
// hand-out stamps handed_at; its next beats leave the day out while its own hold stands). FinCom counts the computer idle
// after about 5 s of quiet, this bridge reads a held day only after a minute of quiet (the heavy tier), so a person who
// touched Tally a few seconds before that one hand-out made the bridge wait ("typing"), the next beat left the day out, and
// the day was let go before it began: the posted entry came back only when FinCom's hold was over.
// Now (posted2523.go postedKeepListed): an item with a posted mark not spent, not begun, is KEPT for up to 10 minutes
// from when it was first listed when a later non-empty answer leaves it out; it is dropped on an empty list (paused in
// FinCom, periodFetch off), on Pause from the tray, when the company's GUID or the link to FinCom changes, once its mark
// is spent, and after the 10 minutes. It passes every gate as before (typing, postings first, one request in flight, the
// 2 s stop); the mark is spent at its first request only. Not kept across a restart (the day then comes when FinCom lists
// it again). F5: a day's hold (or the brake) is passed for a posted mark at most once every 10 minutes, so a cloud that
// sent a new mark every beat could not make the bridge ask Tally every beat.

import (
	"testing"
	"time"
)

const r2523Other = "20250830" // another day FinCom lists at the next beats (not held)

var r2523Url string

func r2523HeadsOf(m *pullModel, day string) int {
	n := 0
	for _, h := range m.heads {
		if str(h["day"]) == day {
			n++
		}
	}
	return n
}

func r2523Listed(day string) bool {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	for _, it := range pull.items {
		if it.Day == day {
			return true
		}
	}
	return false
}

// the day held (stopped at 2 s at t0), made quick again; at ta FinCom hands it ONCE, marked posted, while the person
// touched Tally 20 s ago: nothing asked (typing); returns what the tests go on with
func r2523TypingAtHandOut(t *testing.T) (*standTally, *pullModel, time.Time, string) {
	t.Helper()
	f, _, m, t0 := r2523Held(t)
	pullDay(f, r2523Other, 1100, "Sales")
	ta := t0.Add(2 * time.Hour)
	r2516At(t, ta)
	r2523Quick(f)
	chosen := t0.UTC().Format(time.RFC3339)
	r2516Person(t, 20)
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 5)
	if n := r2523HeadsOf(m, r2523Day); n != 0 {
		t.Fatalf("the posted day was read 20 s after typing: %d", n)
	}
	if !r2523Refused("typing") {
		t.Fatalf("the typing wait was not said: %v", r2510Acks())
	}
	if postedSpent(r2523Item()) != "" {
		t.Fatal("the mark was spent though nothing was asked")
	}
	return f, m, ta, chosen
}

// F1: the next beats leave the day out (FinCom's hold stands again): it is kept, and read ONCE when Tally is left alone
// a minute (+70 s); never again for the same mark
func TestR2523PostedKeptWhenTheNextBeatsLeaveItOut(t *testing.T) {
	f, m, ta, chosen := r2523TypingAtHandOut(t)
	n0 := len(f.ids())
	// +30 s: someone typed again at +10 s; FinCom lists another day, not the posted one
	r2516At(t, ta.Add(30*time.Second))
	r2516Idle(20)
	applyPeriodDays(r2523Posted(chosen, "", r2523Other))
	if !r2523Listed(r2523Day) {
		t.Fatal("the posted day not begun was let go when FinCom's next list left it out")
	}
	pullRun(t, 5)
	// +60 s: 50 s of quiet: a held day still waits (the heavy tier)
	r2516At(t, ta.Add(60*time.Second))
	r2516Idle(50)
	applyPeriodDays(r2523Posted(chosen, "", r2523Other))
	pullRun(t, 5)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("asked before Tally was left alone a minute: %v", got)
	}
	// +70 s: a minute of quiet: the posted day is read once, the mark spent at its first request
	r2516At(t, ta.Add(70*time.Second))
	r2516Idle(60)
	pullRun(t, 10)
	if n := r2523HeadsOf(m, r2523Day); n != 1 {
		t.Fatalf("the posted day was not read once at +70 s: %d (asked %v)", n, f.ids()[n0:])
	}
	if postedSpent(r2523Item()) != r2523M1 || pullRetryOnce(r2523Item()) {
		t.Fatalf("read whole: the mark not spent or the hold kept: %q %v", postedSpent(r2523Item()), r2523Hold())
	}
	for _, id := range f.ids()[n0:] {
		if id != dayHeadsID && id != dayPartID && id != vchObjectID && id != vchBatchID && id != "TDSDeskCompanies" {
			t.Fatalf("a request other than the day read went: %s", id)
		}
	}
	// the beats after: never read twice
	for i := 1; i <= 12; i++ {
		r2516At(t, ta.Add(70*time.Second+time.Duration(i)*time.Minute))
		applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		pullRun(t, 5)
	}
	if n := r2523HeadsOf(m, r2523Day); n != 1 {
		t.Fatalf("the posted day was read %d times", n)
	}
}

// F1: kept at most 10 minutes from when it was first listed: someone works in Tally for 11 minutes, the day is dropped
func TestR2523PostedKeptTenMinutesAtMost(t *testing.T) {
	f, m, ta, chosen := r2523TypingAtHandOut(t)
	for s := 30; s <= 11*60; s += 30 {
		r2516At(t, ta.Add(time.Duration(s)*time.Second))
		r2516Idle(10)
		applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		pullRun(t, 3)
	}
	if r2523Listed(r2523Day) {
		t.Fatal("the posted day was still kept after 10 minutes")
	}
	r2516Idle(70)
	pullRun(t, 10)
	if n := r2523HeadsOf(m, r2523Day); n != 0 {
		t.Fatalf("the posted day was read after its 10 minutes: %d", n)
	}
	if r2523HeadsOf(m, r2523Other) != 1 {
		t.Fatalf("the other day was not read: %v", f.ids())
	}
	if postedSpent(r2523Item()) != "" || !pullRetryHeld(r2523Item()) {
		t.Fatal("a mark never used was spent, or the hold dropped")
	}
}

// F1: dropped on an empty list, on Pause from the tray, with periodFetch off, when the company's GUID or the link changes
func TestR2523PostedKeptDroppedOnEmptyPauseLink(t *testing.T) {
	for _, c := range []struct {
		name string
		do   func(t *testing.T, chosen string)
		undo func()
	}{
		{"empty list", func(t *testing.T, chosen string) { applyPeriodDays(M{"periodDays": []any{}}) }, func() {}},
		{"periodFetch off", func(t *testing.T, chosen string) {
			l := r2523Posted(chosen, "", r2523Other)
			l["periodFetch"] = false
			applyPeriodDays(l)
		}, func() {}},
		{"Pause", func(t *testing.T, chosen string) {
			setPaused(true)
			applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		}, func() { setPaused(false) }},
		{"another link", func(t *testing.T, chosen string) {
			r2523Url = cfgS("CloudUrl")
			setCfg("CloudUrl", r2523Url+"/x")
			applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		}, func() { setCfg("CloudUrl", r2523Url) }},
		{"another company GUID", func(t *testing.T, chosen string) {
			guidMu.Lock()
			o := readObjFile(guidFile())
			o[companyKey(zz)] = M{"guid": "a0000000-0000-4000-8000-0000000002523"}
			_ = saveFile(guidFile(), jsonText(o))
			guidMu.Unlock()
			applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		}, func() {}},
	} {
		t.Run(c.name, func(t *testing.T) {
			_, m, ta, chosen := r2523TypingAtHandOut(t)
			r2516At(t, ta.Add(30*time.Second))
			c.do(t, chosen)
			c.undo()
			if r2523Listed(r2523Day) {
				t.Fatalf("%s: the posted day was kept", c.name)
			}
			// the next beat (another day) does not bring it back
			r2516At(t, ta.Add(60*time.Second))
			if c.name == "another company GUID" {
				guidMu.Lock()
				o := readObjFile(guidFile())
				o[companyKey(zz)] = M{"guid": b220CoGUID}
				_ = saveFile(guidFile(), jsonText(o))
				guidMu.Unlock()
			}
			applyPeriodDays(r2523Posted(chosen, "", r2523Other))
			r2516Idle(70)
			pullRun(t, 10)
			if n := r2523HeadsOf(m, r2523Day); n != 0 {
				t.Fatalf("%s: the posted day was read after it was dropped: %d", c.name, n)
			}
			if postedSpent(r2523Item()) != "" {
				t.Fatalf("%s: the mark was spent", c.name)
			}
		})
	}
}

// F1: an unmarked day not begun is let go exactly as before when FinCom's next list leaves it out (2.5.14)
func TestR2523UnmarkedNotBegunStillLetGo(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250915", 700, "Sales")
	pullDay(f, r2523Other, 1100, "Sales")
	r2516Person(t, 10)
	chosen := nowFn().Add(-time.Minute).UTC().Format(time.RFC3339)
	applyPeriodDays(r2510List(chosen, "check", "20250915"))
	pullRun(t, 3)
	if w := pullCurrent(); w == nil || w.it.Day != "20250915" || w.began {
		t.Fatal("the day is not the current one, not begun")
	}
	applyPeriodDays(r2510List(chosen, "check", r2523Other))
	if r2523Listed("20250915") {
		t.Fatal("an unmarked day not begun was kept")
	}
	if w := pullCurrent(); w == nil || w.it.Day != r2523Other {
		t.Fatalf("the next listed day is not taken: %v", w)
	}
	// a marked day already spent (read once) is not kept either: only an unspent mark is
	pull.mu.Lock()
	pull.posted[r2523Item().key()] = M{"mark": r2523M1, "atN": nowFn().UnixNano()}
	pull.mu.Unlock()
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	applyPeriodDays(r2510List(chosen, "check", r2523Other))
	if r2523Listed(r2523Day) {
		t.Fatal("a day whose mark is spent was kept")
	}
}

// F5: a cloud that sent a new mark at every beat: the day's hold is passed at most once every 10 minutes
func TestR2523PostedBypassAtMostEveryTenMinutes(t *testing.T) {
	f, _, _, t0 := r2523Held(t)
	t1 := t0.Add(3 * time.Hour)
	r2516At(t, t1)
	r2516Person(t, 70)
	n0 := f.n(dayHeadsID)
	chosen := t0.UTC().Format(time.RFC3339)
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 10) // still slow: stopped at 2 s, held 24 hours afresh, the mark spent
	retryReset()
	if f.n(dayHeadsID) != n0+1 || !pullRetryHeld(r2523Item()) {
		t.Fatalf("the first posted read: asked %d", f.n(dayHeadsID)-n0)
	}
	// a new mark every 30 s for 9.5 minutes: refused (dayRetry), nothing asked
	for i := 1; i <= 19; i++ {
		r2516At(t, t1.Add(time.Duration(i)*30*time.Second))
		pickReset()
		applyPeriodDays(r2523Posted(chosen, "2026-10-21T09:"+string(rune('0'+i/10))+string(rune('0'+i%10))+":00.000001Z", r2523Day))
		pullRun(t, 5)
		retryReset()
		if f.n(dayHeadsID) != n0+1 || !r2523Refused("dayRetry") {
			t.Fatalf("a new mark %d s after the last read: asked %d, acks %v", i*30, f.n(dayHeadsID)-n0, r2510Acks())
		}
		if i == 6 {
			r2516At(t, t1.Add(190*time.Second))
			applyPeriodDays(r2523Posted(chosen, "", r2523Other))
			if r2523Listed(r2523Day) {
				t.Fatal("a held day's mark refused within the 10 minutes was kept")
			}
		}
	}
	// 10 minutes after the last: one more read
	r2516At(t, t1.Add(10*time.Minute))
	pickReset()
	applyPeriodDays(r2523Posted(chosen, "2026-10-21T09:59:00.000001Z", r2523Day))
	pullRun(t, 10)
	retryReset()
	if f.n(dayHeadsID) != n0+2 {
		t.Fatalf("a new mark 10 minutes on: asked %d", f.n(dayHeadsID)-n0)
	}
	// the brake too: a fresh mark within 10 minutes gives it no way
	it := r2523Item()
	pull.mu.Lock()
	delete(pull.retry, it.key())
	pull.mu.Unlock()
	for i := 0; i < pullBrakeStops; i++ {
		pullBrakeNote(it)
	}
	r2516At(t, t1.Add(12*time.Minute))
	pickReset()
	applyPeriodDays(r2523Posted(chosen, "2026-10-21T10:01:00.000001Z", r2523Day))
	pullRun(t, 5)
	if f.n(dayHeadsID) != n0+2 || !r2523Refused("dayRetry") {
		t.Fatalf("the brake gave way to a mark 2 minutes after the last read: asked %d", f.n(dayHeadsID)-n0)
	}
}

// second review (finding 2): on a day this bridge is NOT holding, a second post's hand-out (the first post's mark spent
// 3 minutes ago, read whole) that arrives while the person types is kept like any unspent mark when the next beats leave
// it out, and read once after the quiet: the 10-minute gap is only for passing a hold or the brake
func TestR2523PostedKeptNotHeldMarkSpentLately(t *testing.T) {
	f, _, m := pullBridge(t)
	pullDay(f, r2523Day, 1000, "Sales", "Receipt")
	pullDay(f, r2523Other, 1100, "Sales")
	setCfg("DayPullSplit", false)
	t0 := nowFn()
	chosen := t0.Add(-time.Hour).UTC().Format(time.RFC3339)
	r2516Person(t, 70)
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 10)
	retryReset()
	if r2523HeadsOf(m, r2523Day) != 1 || postedSpent(r2523Item()) != r2523M1 || pullRetryOnce(r2523Item()) {
		t.Fatalf("the first post's read: heads %d, mark %q, hold %v", r2523HeadsOf(m, r2523Day), postedSpent(r2523Item()), r2523Hold())
	}
	// +3 min: the second post's mark is handed while the person types
	ta := t0.Add(3 * time.Minute)
	r2516At(t, ta)
	r2516Person(t, 1)
	applyPeriodDays(r2523Posted(chosen, r2523M2, r2523Day))
	pullRun(t, 5)
	if n := r2523HeadsOf(m, r2523Day); n != 1 {
		t.Fatalf("the second mark was read while the person typed: %d", n)
	}
	// the next beats leave it out (FinCom's hold stands)
	r2516At(t, ta.Add(30*time.Second))
	r2516Idle(5)
	applyPeriodDays(r2523Posted(chosen, "", r2523Other))
	if !r2523Listed(r2523Day) {
		t.Fatal("the second post's day (not held, its mark not spent) was let go when the next beat left it out")
	}
	r2516At(t, ta.Add(110*time.Second))
	r2516Idle(80)
	applyPeriodDays(r2523Posted(chosen, "", r2523Other))
	pullRun(t, 10)
	if n := r2523HeadsOf(m, r2523Day); n != 2 || postedSpent(r2523Item()) != r2523M2 {
		t.Fatalf("the second post's day was not read once after the quiet: heads %d, mark %q", n, postedSpent(r2523Item()))
	}
	for i := 1; i <= 6; i++ {
		r2516At(t, ta.Add(110*time.Second+time.Duration(i)*time.Minute))
		applyPeriodDays(r2523Posted(chosen, "", r2523Other))
		pullRun(t, 5)
	}
	if n := r2523HeadsOf(m, r2523Day); n != 2 {
		t.Fatalf("the second post's day was read %d times", n)
	}
}
