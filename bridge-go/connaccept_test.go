package main

// The owner's acceptance checklist for the Tally connection (next-fix-conn-guarantee-1229; docs/TALLY-ACCEPTANCE.md maps
// each requirement to its tests): R1 connect instantly, R2 stays connected until closed, R3 reconnects by itself after
// the internet comes back, R4 never stops posting. Made-up company names; a stand-in Tally and a stand-in FinCom cloud.

import (
	"strings"
	"testing"
	"time"
)

// R1: a Tally that has just started answers the list before its company is loaded; the company is seen at the next
// quick ask (3 s later at the real pace), not at the next 30 s turn, and only the light company list is asked
func TestAccR1TallyJustStartedSeenFast(t *testing.T) {
	f, empty := r258Stand(t)
	old := quickAskWaits
	quickAskWaits = []time.Duration{time.Millisecond, time.Millisecond, time.Millisecond, time.Millisecond, time.Millisecond}
	t.Cleanup(func() { quickAskWaits = old })
	empty.Store(true)
	n0 := f.n("TDSDeskCompanies")
	l, _ := openCompaniesAsk(bgListTC(nil), true)
	if !ownOpenEmpty(l) {
		t.Fatalf("the first answer should be empty: %v", r258Names(l))
	}
	asks := 0
	got, found := quickAsksWhileEmpty(l, func() []M {
		asks++
		if asks == 2 {
			empty.Store(false) // the company finished loading between the first and the second quick ask
		}
		x, _ := openCompaniesAsk(bgListTC(nil), true)
		return x
	}, func(time.Duration) bool { return true })
	if !found || len(r258Names(got)) != 1 || asks != 2 || f.n("TDSDeskCompanies") != n0+3 {
		t.Fatalf("found %v %v after %d quick asks (%d lists asked)", found, r258Names(got), asks, f.n("TDSDeskCompanies")-n0)
	}
	for _, id := range f.ids() {
		if id != "TDSDeskCompanies" && id != "TDSDeskCompanyInfo" {
			t.Fatalf("another request went to Tally: %v", f.ids())
		}
	}
	// at the real pace the second quick ask is 6 s after the first answer: the target is 10 s
	if d := quickAskWaits[0]; old[0]+old[1] > 10*time.Second || d <= 0 {
		t.Fatalf("the quick asks are not within 10 s: %v", old)
	}
}

// R1 (the rule: no polling): at most five quick asks per Tally start; none when the first answer names a company, none
// when Tally is closed, and none once the bridge stops
func TestAccR1QuickAsksBounded(t *testing.T) {
	f, empty := r258Stand(t)
	empty.Store(true)
	l, _ := openCompaniesAsk(bgListTC(nil), true)
	n := 0
	ask := func() []M { n++; x, _ := openCompaniesAsk(bgListTC(nil), true); return x }
	if _, found := quickAsksWhileEmpty(l, ask, func(time.Duration) bool { return true }); found || n != 5 {
		t.Fatalf("an empty Tally: found %v after %d asks (want 5)", found, n)
	}
	n = 0
	if _, _ = quickAsksWhileEmpty(l, ask, func(time.Duration) bool { return false }); n != 0 {
		t.Fatalf("asked after the bridge stopped: %d", n)
	}
	empty.Store(false)
	named, _ := openCompaniesAsk(bgListTC(nil), true)
	if _, _ = quickAsksWhileEmpty(named, ask, func(time.Duration) bool { return true }); n != 0 {
		t.Fatalf("asked although Tally named the company: %d", n)
	}
	if _, _ = quickAsksWhileEmpty([]M{{"port": f.port, "ok": false}}, ask, func(time.Duration) bool { return true }); n != 0 {
		t.Fatalf("asked a closed Tally: %d", n)
	}
}

// R2: the heartbeat never waits for Tally: a Tally that holds every request (a long report, a message box) does not
// delay the beat, and the beat still says Tally is open (busy is open, never "closed")
func TestAccR2BeatNotHeldByHungTally(t *testing.T) {
	c := newStandCloud(t)
	f := newStandTally(t)
	standBridge(t, f, c.cfg())
	f.mu.Lock()
	f.behave = silentFor(func(id, body string) bool { return true }, nil)
	f.mu.Unlock()
	go func() { _, _ = openCompaniesAsk(personCompaniesTC(), true) }() // a request at Tally, never answered
	time.Sleep(100 * time.Millisecond)
	t0 := time.Now()
	beatOnce()
	if d := time.Since(t0); d > 1500*time.Millisecond {
		t.Fatalf("the beat waited %v for a hung Tally", d)
	}
	c.mu.Lock()
	b := c.lastBeat
	c.mu.Unlock()
	if b == nil || str(b["tallyState"]) == "closed" {
		t.Fatalf("the beat during a hung request: %v", b["tallyState"])
	}
}

// R3: the internet (or FinCom's cloud) gone for a minute, half an hour or a night: the heartbeat is tried again at
// most every 30 s for as long as it takes, comes back by itself with the first answer, and a posting queued meanwhile
// is taken at that first beat (nothing to touch on the computer)
func TestAccR3BackByItselfAfterInternetLoss(t *testing.T) {
	for _, fails := range []int{2, 60, 1000} { // about 1 minute, 30 minutes, a night of failed tries
		if d := beatPause(false, fails, 30*time.Second); d > 30*time.Second {
			t.Fatalf("after %d failed beats the next try waits %v (more than 30 s)", fails, d)
		}
	}
	c := newStandCloud(t)
	f := newStandTally(t)
	standBridge(t, f, c.cfg())
	setCfg("AllowImport", true)
	good := cfgS("CloudUrl")
	setCfg("CloudUrl", "http://127.0.0.1:1/") // the internet gone
	beatOnce()
	if _, fail := beatTimes(); fail.IsZero() {
		t.Fatal("a beat with no internet was not noted as failed")
	}
	setCfg("CloudUrl", good) // back
	c.mu.Lock()
	c.beatReply = M{"posts": 1}
	c.mu.Unlock()
	beatOnce()
	if ok, fail := beatTimes(); ok.IsZero() || !fail.IsZero() {
		t.Fatalf("the beat did not come back by itself: ok %v, failing since %v", ok, fail)
	}
	if logLines("Heartbeat: FinCom reached again") < 1 {
		t.Fatal("the log does not say FinCom was reached again")
	}
	deadline := time.Now().Add(5 * time.Second)
	for c.count("posts_take") == 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if c.count("posts_take") == 0 {
		t.Fatal("the posting queued while offline was not asked for at the first beat back")
	}
	for postTaking.Load() && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
}

// R4 (the owner, 29-Dec-2026: a posting stopped at 96 of 100 when its company was closed in Tally): while a posting is
// sent, the tray and /status say to keep Tally and the company open, in one tooltip line of at most 127 characters
func TestAccR4PostingSaysKeepOpen(t *testing.T) {
	co := "LEADS INSURANCE BROKERS PRIVATE LIMITED (FROM 1-APR-2026)"
	w := keepOpenWords(sendingLine(12, 100), co)
	if w != "Keep Tally and "+co+" open until it finishes - Sending 12 of 100 to Tally" {
		t.Fatalf("%q", w)
	}
	tip := trayTip(M{"version": BridgeVersion, "tallyOpen": true, "cloudConnected": true, "online": true, "posting": w})
	if len([]rune(tip)) > 127 || !strings.Contains(tip, "Keep Tally and LEADS") || !strings.HasPrefix(tip, "FinCom Bridge ") {
		t.Fatalf("the tooltip: %q (%d)", tip, len([]rune(tip)))
	}
}

// R4: a beat that carries posts > 0 starts the take only once at a time
// (one in flight), so two beats close together never take the same postings twice
func TestAccR4OneTakeAtATime(t *testing.T) {
	c := newStandCloud(t)
	f := newStandTally(t)
	standBridge(t, f, c.cfg())
	setCfg("AllowImport", true)
	c.mu.Lock()
	c.beatReply = M{"posts": 1}
	c.mu.Unlock()
	postTaking.Store(true) // a take going on
	beatOnce()
	beatOnce()
	if n := c.count("posts_take"); n != 0 {
		t.Fatalf("a second take started beside the one going: %d", n)
	}
	postTaking.Store(false)
}
