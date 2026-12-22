package main

// bridge 2.5.41 (the owner's "Ok", 22-Dec-2026, to switch on the "read 30 days at once" requests): FinCom switches the
// window read (FinComWindowHeads, FinComVoucherWindow; fastentries.go) per computer with the beat answer's fastEntries
// (absent: off). Its results must equal the day-by-day path's: the same entries, each once and kept the same way, the
// same day counts and marks. Made-up entries on the stand Tally only.

import (
	"fmt"
	"testing"
)

// one read of the period on a fresh stand: by window (FinCom's flag on) or day by day; what FinCom was sent and told
func fast2541Run(t *testing.T, window bool, extra string, per map[string]int, days []string) (map[string]string, map[string]int, map[string]bool, *standTally) {
	t.Helper()
	f, _, m := pullBridgeWith(t, extra)
	fastReset()
	t.Cleanup(fastReset)
	if window {
		applyFastEntries(M{"fastEntries": true})
		if !fastOn() {
			t.Fatal("FinCom's flag did not switch the fast read on")
		}
	}
	vs := fastDays(f, 7000, per)
	applyPeriodDays(fastList(days...))
	pullRun(t, 400)
	sent, times := fastSent(m)
	for mid, n := range times {
		if n != 1 {
			t.Fatalf("window %v: MasterID %s sent %d times", window, mid, n)
		}
	}
	if extra == "" && len(sent) != len(vs) { // (a day over DayPullHeadsMax is marked, not sent, on both paths)
		t.Fatalf("window %v: %d entries sent, Tally has %d", window, len(sent), len(vs))
	}
	up := map[string]bool{}
	for d := range m.upload {
		up[d] = true
	}
	counts := map[string]int{}
	for d, n := range m.n {
		counts[d] = n
	}
	return sent, counts, up, f
}

func fast2541Same(t *testing.T, name, extra string, per map[string]int, days []string) *standTally {
	t.Helper()
	s1, n1, u1, _ := fast2541Run(t, false, extra, per, days)
	s2, n2, u2, f := fast2541Run(t, true, extra, per, days)
	if fmt.Sprint(n1) != fmt.Sprint(n2) || fmt.Sprint(u1) != fmt.Sprint(u2) {
		t.Fatalf("%s: counts or marks differ:\nday by day %v %v\nby window  %v %v", name, n1, u1, n2, u2)
	}
	if len(s1) != len(s2) {
		t.Fatalf("%s: %d entries day by day, %d by window", name, len(s1), len(s2))
	}
	for mid, x := range s1 {
		if s2[mid] != x {
			t.Fatalf("%s: MasterID %s kept differently by window", name, mid) // never the voucher itself in the output
		}
	}
	return f
}

func TestR2541FastSameAsDayByDay(t *testing.T) {
	days := daysFrom("20250901", 12)
	per := map[string]int{}
	for i, d := range days {
		if i%4 != 1 {
			per[d] = i%5 + 1
		}
	}
	if f := fast2541Same(t, "a period", "", per, days); f.n(fastHeadsID) == 0 {
		t.Fatal("no window asked with FinCom's flag on")
	}
}

func TestR2541FastEmptyWindowSame(t *testing.T) {
	days := daysFrom("20250801", 9)
	fast2541Same(t, "an empty window", "", map[string]int{}, days)
}

// a window over a day with more entries than a day may hold (DayPullHeadsMax): that day is read as the day path reads it
func TestR2541FastOverLimitDaySame(t *testing.T) {
	days := daysFrom("20250701", 6)
	per := map[string]int{days[0]: 2, days[2]: 9, days[3]: 1, days[5]: 3}
	f := fast2541Same(t, "a day over the limit", `,"DayPullHeadsMax":5`, per, days)
	if !fastBookOffToday(pullItem{Company: zz, CGUID: b220CoGUID}) {
		t.Fatal("the book not read day by day for the rest of the day after the window could not be used")
	}
	_ = f
}

// the flag: absent or not true is off; the setting by hand still works
func TestR2541FastFlagFromFinCom(t *testing.T) {
	pullBridgeWith(t, "")
	fastReset()
	t.Cleanup(fastReset)
	for _, j := range []M{{}, {"fastEntries": "true"}, {"fastEntries": 1}, {"fastEntries": false}} {
		applyFastEntries(M{"fastEntries": true})
		applyFastEntries(j)
		if fastOn() {
			t.Fatalf("%v: on", j)
		}
	}
	applyFastEntries(M{"fastEntries": true})
	if !fastOn() || !fastBeat()["on"].(bool) {
		t.Fatal("not on")
	}
	if _, ok := allowListNow()[fastHeadsID]; !ok {
		t.Fatal("the window request not allowed while on")
	}
	applyFastEntries(M{})
	if _, ok := allowListNow()[fastHeadsID]; ok || fastOn() {
		t.Fatal("still allowed after FinCom's answer left the flag out")
	}
}
