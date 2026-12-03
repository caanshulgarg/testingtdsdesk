package main

// FinCom Bridge 2.5.23 (posted2523.go; the owner's "fix bridge hold" of 03-Dec-2026): a day FinCom hands out marked
// "posted" (an entry was just posted to Tally on that date; migration 227 puts the post's own time there) is read ONCE
// despite this bridge's own 24-hour hold after a 2 s stop, with the same day read as always: no new request, every
// request under its 2 s stop, the heavy tier's minute of quiet, postings first, one request in flight. A mark is spent
// when the day's first request goes (not when it is listed), and kept in period-upload.json across restarts. A 2 s stop
// of that read holds the day 24 hours afresh; a read whole drops the hold. A day handed without a mark, or with a mark
// already spent, is refused as before (dayRetry). Against the stand-in Tally and a model of tally-ingest.

import (
	"strings"
	"testing"
	"time"
)

const r2523Day = "20250831"

func r2523Posted(chosen, mark string, days ...string) M {
	l := r2510List(chosen, "check", days...)
	for _, x := range arr(l["periodDays"]) {
		obj(x)["check"], obj(x)["gap"] = true, true
		if mark != "" {
			obj(x)["posted"] = mark
		}
	}
	return l
}

func r2523Item() pullItem { return pullItem{Company: zz, CGUID: b220CoGUID, Day: r2523Day} }

func r2523Hold() M {
	pull.mu.Lock()
	defer pull.mu.Unlock()
	return pull.retry[r2523Item().key()]
}

func r2523Refused(code string) bool {
	for _, a := range r2510Acks() {
		if str(a["state"]) == "refused" && str(a["code"]) == code {
			return true
		}
	}
	return false
}

func r2523Quick(f *standTally) {
	f.mu.Lock()
	f.slow = nil
	f.mu.Unlock()
}

// the day stopped at 2 s at t0: held here 24 hours; returns the stand, the cloud model, the day stops told and t0
func r2523Held(t *testing.T) (*standTally, *r2516Cloud, *pullModel, time.Time) {
	t.Helper()
	f, c, m := pullBridge(t)
	x := r2516Stops(t, c)
	pullDay(f, r2523Day, 1000, "Sales", "Receipt")
	r2516SlowDay(f, r2523Day)
	setCfg("DayPullSplit", false)
	t0 := nowFn()
	applyPeriodDays(r2510List(t0.Add(-time.Hour).UTC().Format(time.RFC3339), "check", r2523Day))
	pullRun(t, 10)
	retryReset()
	if len(x.dayStops) != 1 || !pullRetryHeld(r2523Item()) {
		t.Fatalf("the day was not stopped and held: %v", x.dayStops)
	}
	return f, x, m, t0
}

const r2523M1, r2523M2 = "2026-10-21T07:30:00.000001Z", "2026-10-21T08:15:00.000002Z"

// the mark lets the day be read once inside the hold; read whole, the hold is dropped
func TestR2523PostedReadsOnceInsideTheHold(t *testing.T) {
	f, x, m, t0 := r2523Held(t)
	r2516At(t, t0.Add(70*time.Minute)) // FinCom's own hold (1 hour) over; the bridge's 24 hours not
	pickReset()
	n0 := f.n(dayHeadsID)
	// unmarked (an older cloud, or a day not posted on): refused as before, nothing asked
	applyPeriodDays(r2510List(t0.UTC().Format(time.RFC3339), "check", r2523Day))
	pullRun(t, 5)
	if f.n(dayHeadsID) != n0 || !r2523Refused("dayRetry") {
		t.Fatalf("an unmarked hand-out inside the hold: asked %d, acks %v", f.n(dayHeadsID)-n0, r2510Acks())
	}
	// marked posted: taken, read in the heavy tier (Tally left alone a minute), the same request as always
	pickReset()
	r2516Person(t, 70)
	r2523Quick(f)
	applyPeriodDays(r2523Posted(t0.UTC().Format(time.RFC3339), r2523M1, r2523Day))
	if r2523Refused("dayRetry") {
		t.Fatalf("a posted hand-out refused: %v", r2510Acks())
	}
	pullRun(t, 10)
	if f.n(dayHeadsID) != n0+1 || m.n[r2523Day] != 2 {
		t.Fatalf("the posted day was not read once: asked %d, read %v", f.n(dayHeadsID)-n0, m.n)
	}
	for _, id := range f.ids()[len(f.ids())-2:] {
		if id != dayHeadsID && id != dayPartID && id != vchObjectID && id != vchBatchID {
			t.Fatalf("a request other than the day read went: %s", id)
		}
	}
	if pullRetryOnce(r2523Item()) {
		t.Fatal("read whole, but the hold was kept")
	}
	if len(x.dayStops) != 1 {
		t.Fatalf("another day stop told: %v", x.dayStops)
	}
}

// a 2 s stop of the posted read: held 24 hours afresh; the same mark again, or none, is refused; a new post's mark
// earns one more read
func TestR2523PostedStopRearmsAndOnlyOnce(t *testing.T) {
	f, x, _, t0 := r2523Held(t)
	t1 := t0.Add(3 * time.Hour)
	r2516At(t, t1)
	r2516Person(t, 70)
	n0 := f.n(dayHeadsID)
	chosen := t0.UTC().Format(time.RFC3339)
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 10)
	retryReset()
	if f.n(dayHeadsID) != n0+1 {
		t.Fatalf("the posted read was not asked once (still slow): %d", f.n(dayHeadsID)-n0)
	}
	if len(x.dayStops) != 2 || str(x.dayStops[1]["why"]) != "over2s" {
		t.Fatalf("its 2 s stop was not told: %v", x.dayStops)
	}
	h := r2523Hold()
	if h == nil || toI64(h["untilN"]) != t1.Add(pullRetryHold).UnixNano() || postedSpent(r2523Item()) != r2523M1 {
		t.Fatalf("not held 24 hours afresh with the mark spent: %v (%q)", h, postedSpent(r2523Item()))
	}
	// a restart keeps the spent mark
	pullSaveNow()
	pull.mu.Lock()
	pull.retry, pull.posted = map[string]M{}, map[string]M{}
	pull.mu.Unlock()
	pullLoad()
	if postedSpent(r2523Item()) != r2523M1 || !pullRetryHeld(r2523Item()) {
		t.Fatalf("the spent mark or the hold was lost at a restart: %q %v", postedSpent(r2523Item()), r2523Hold())
	}
	// the same mark handed again (no new post), and an unmarked hand-out: refused, nothing asked
	for i, l := range []M{r2523Posted(chosen, r2523M1, r2523Day), r2510List(chosen, "check", r2523Day), pullList(r2523Day)} {
		r2516At(t, t1.Add(time.Duration(i+1)*10*time.Minute))
		pickReset()
		applyPeriodDays(l)
		pullRun(t, 5)
		if f.n(dayHeadsID) != n0+1 || !r2523Refused("dayRetry") {
			t.Fatalf("hand-out %d inside the fresh hold: asked %d, acks %v", i, f.n(dayHeadsID)-n0, r2510Acks())
		}
	}
	// a new post (a new mark): one more read, here whole
	r2523Quick(f)
	pickReset()
	applyPeriodDays(r2523Posted(chosen, r2523M2, r2523Day))
	pullRun(t, 10)
	if f.n(dayHeadsID) != n0+2 || pullRetryOnce(r2523Item()) {
		t.Fatalf("a new post's mark: asked %d, hold %v", f.n(dayHeadsID)-n0, r2523Hold())
	}
}

// the typing gate, postings first and one request in flight hold the posted read like any other; the mark is spent
// only once the day's first request goes, so a hand-out left before it began is not spent
func TestR2523PostedKeepsTheGates(t *testing.T) {
	f, _, _, t0 := r2523Held(t)
	r2516At(t, t0.Add(2*time.Hour))
	r2523Quick(f)
	n0 := len(f.ids())
	chosen := t0.UTC().Format(time.RFC3339)
	// someone typed in Tally 20 s ago: a held day goes only in the heavy tier (a minute of quiet)
	r2516Person(t, 20)
	paceNote(zz, b220CoGUID, paceHeads, 50, 0, true) // the list measured small: still heavy for a held day
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 5)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("the posted read went 20 s after typing: %v", got)
	}
	if m := postedSpent(r2523Item()); m != "" {
		t.Fatalf("the mark was spent though nothing was asked: %q", m)
	}
	// FinCom names a posted day ONCE: its next list names another day only (the review's F1). The posted day, not begun,
	// its mark not spent, is kept (no second hand-out needed) and stays the day being read
	pullDay(f, r2523Other, 1100, "Sales")
	applyPeriodDays(r2523Posted(chosen, "", r2523Other))
	if w := pullCurrent(); w == nil || w.it.Day != r2523Day || w.began || !r2523Listed(r2523Day) {
		t.Fatalf("the posted day not begun was let go when FinCom's next list left it out: %v", w)
	}
	// a posting going (an import at Tally: one request in flight, postings first): nothing asked
	r2516Idle(70)
	importsInFlight.Add(1)
	pullRun(t, 5)
	importsInFlight.Store(0)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("the posted read went while a posting was at Tally: %v", got)
	}
	// paused from the tray: nothing either
	setPaused(true)
	pullRun(t, 5)
	setPaused(false)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("the posted read went while paused: %v", got)
	}
	// left alone a minute, nothing else at Tally: read once, the mark spent, the hold dropped
	retryReset()
	pullRun(t, 10)
	if f.n(dayHeadsID) == 0 || pullRetryOnce(r2523Item()) {
		t.Fatalf("not read once Tally was left alone: %v", f.ids()[n0:])
	}
	for _, id := range f.ids()[n0:] { // (the company list the bridge keeps for its beat is not the day read's)
		if id != dayHeadsID && id != dayPartID && id != vchObjectID && id != vchBatchID && id != "TDSDeskCompanies" {
			t.Fatalf("a request other than the day read went: %s", id)
		}
	}
}

// the company's hour brake (3 days stopped within an hour) gives way to a posted day once; never an unmarked one
func TestR2523PostedPassesTheBrakeOnce(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, r2523Day, 1000, "Sales")
	t0 := nowFn()
	it := r2523Item()
	for i := 0; i < pullBrakeStops; i++ {
		pullBrakeNote(it)
	}
	if !pullBraked(it) {
		t.Fatal("the brake is not on")
	}
	chosen := t0.UTC().Format(time.RFC3339)
	n0 := f.n(dayHeadsID)
	r2516Person(t, 70)
	applyPeriodDays(r2510List(chosen, "check", r2523Day))
	pullRun(t, 5)
	if f.n(dayHeadsID) != n0 || !r2523Refused("dayRetry") {
		t.Fatalf("an unmarked day under the brake: asked %d", f.n(dayHeadsID)-n0)
	}
	pickReset()
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 10)
	if f.n(dayHeadsID) != n0+1 {
		t.Fatalf("the posted day did not pass the brake once: asked %d (%v)", f.n(dayHeadsID)-n0, r2510Acks())
	}
	// read whole: nothing held; the same mark again under the brake (no hold to pass): the brake holds it
	pull.mu.Lock()
	delete(pull.done, it.key())
	pull.mu.Unlock()
	pickReset()
	applyPeriodDays(r2523Posted(chosen, r2523M1, r2523Day))
	pullRun(t, 5)
	if f.n(dayHeadsID) != n0+1 || !r2523Refused("dayRetry") {
		t.Fatalf("the same mark passed the brake twice: asked %d", f.n(dayHeadsID)-n0)
	}
}

// what a mark is: a string (the post's time) of at most 60 letters; anything else is no mark; an item of the old shape
// (no kind, no mark) is taken as before
func TestR2523MarkShape(t *testing.T) {
	for _, c := range []struct {
		v    any
		want string
	}{{r2523M1, r2523M1}, {"", ""}, {true, ""}, {1.0, ""}, {nil, ""}, {"  " + r2523M1 + " ", r2523M1}, {strings.Repeat("9", 80), strings.Repeat("9", 60)}} {
		if g := postedMarkOf(M{"posted": c.v}); g != c.want {
			t.Errorf("%v: %q", c.v, g)
		}
	}
	f, _, _ := pullBridge(t)
	pullDay(f, r2523Day, 1000, "Sales")
	r2516Person(t, 70)
	n0 := f.n(dayHeadsID)
	applyPeriodDays(pullList(r2523Day)) // the old shape: no hold, read as always
	pullRun(t, 10)
	if f.n(dayHeadsID) != n0+1 {
		t.Fatal("an old-shape item not read as before")
	}
}
