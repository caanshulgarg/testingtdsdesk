package main

// 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now as a person presses it (quick2531.go).
//   (a) only the company it was pressed for (the cloud's updateNow:{companies}, the local /keep's company);
//   (b) a press ends the back-off (never the typing gate), wakes a run sleeping it out and the upload after a run; the
//       beat says why a run waits (backoff with until, upload);
//   (c) its day-book pass reads the days changed since the last read and the last 7 days, not the whole year.
// Made-up companies and entries only.

import (
	"strings"
	"testing"
	"time"
)

// the Day Book periods asked since request i, as "from-to"
func dayBookSince(f *standTally, i int) []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var o []string
	for j := i; j < len(f.reqs); j++ {
		if f.reqs[j] == "Day Book" {
			o = append(o, group(`<SVFROMDATE>(\d{8})`, f.bodies[j], 1)+"-"+group(`<SVTODATE>(\d{8})`, f.bodies[j], 1))
		}
	}
	return o
}

func bodiesSince(f *standTally, i int, id string) []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var o []string
	for j := i; j < len(f.reqs); j++ {
		if f.reqs[j] == id {
			o = append(o, f.bodies[j])
		}
	}
	return o
}

func pressAndWait(t *testing.T, company string) {
	t.Helper()
	wakeUpdate(company)
	time.Sleep(50 * time.Millisecond)
	waitIdle(t)
}

// a stand Tally with entries every 3 days for 3 months, its year read once in full (an Update now nobody pressed)
func quickStand(t *testing.T) (*standTally, string, string) {
	td := today()
	from := fromTallyDate(td).AddDate(0, -3, 0).Format("200601") + "01"
	f := newStandTally(t)
	for d := from; d <= td; d = addDays(d, 3) {
		f.add(d, "Party Q", "", "sale", "-100.00")
	}
	standBridge(t, f, "")
	setCfg("ReadDays", nil) // 2.5.20's default: the background Day Book rounds on (under the 2 s stop), FinCom's direct reads off
	liveFrom(from)
	runNow(t, "now") // not pressed: the whole year
	st := readKeepState(syncFolder(zz))
	if str(st["roundAt"]) == "" || toI64(st["readAlter"]) != f.alter {
		t.Fatalf("the whole year's read: roundAt %q readAlter %v (Tally's %d)", str(st["roundAt"]), st["readAlter"], f.alter)
	}
	return f, from, td
}

// (c) a press reads the last 7 days and the days changed since the last read, with one change list (above the last
// read's change number, no period); nothing else of the year
func TestR2531QuickPassReadsChangedAndRecentDays(t *testing.T) {
	f, from, td := quickStand(t)
	read := toI64(readKeepState(syncFolder(zz))["readAlter"])
	roundAt := str(readKeepState(syncFolder(zz))["roundAt"])
	// an old entry altered in Tally (40 days back), and a new one today
	old := addDays(td, -40)
	f.mu.Lock()
	var hit *tVch
	for _, v := range f.vch {
		if v.date <= old && v.date >= addDays(old, -2) {
			hit = v
		}
	}
	f.alter++
	hit.alter = f.alter
	f.mu.Unlock()
	f.add(td, "Party Q", "", "sale", "-5.00")
	i0 := len(f.ids())
	pressAndWait(t, "")
	got := dayBookSince(f, i0)
	recent := addDays(td, -6)
	want := []string{hit.date + "-" + hit.date}
	if recent[:6] != td[:6] {
		want = append(want, recent+"-"+monthEnd(recent[:6]), td[:6]+"01-"+td)
	} else {
		want = append(want, recent+"-"+td)
	}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Fatalf("Day Book asked %v, want %v (never the year from %s)", got, want, from)
	}
	lists := bodiesSince(f, i0, "TDSDeskKeepList")
	if len(lists) != 1 || lists[0] != keepListAboveRequest(zz, read) || requestDated(lists[0]) {
		t.Fatalf("the change list: %d request(s) %v", len(lists), lists)
	}
	for _, id := range f.ids()[i0:] {
		switch id {
		case "Day Book", "TDSDeskKeepList", "FinComCompany", "TDSDeskCompanies", "TDSDeskCompanyInfo", ledListID, grpListID, natListID, ledIdsID, // 2.5.37: the count
			vchTypesID, costCentresID, costCatsID, billOpenID, gstRegsID, cnReportID:
		default:
			t.Errorf("a pressed Update now sent %q", id)
		}
	}
	st := readKeepState(syncFolder(zz))
	if toI64(st["readAlter"]) != f.alter || st["quick"] != nil || str(st["quickAt"]) == "" || str(st["roundAt"]) != roundAt {
		t.Fatalf("after the quick pass: readAlter %v (Tally %d), quick %v, quickAt %q, roundAt %q (was %q)", st["readAlter"], f.alter, st["quick"], str(st["quickAt"]), str(st["roundAt"]), roundAt)
	}
	if logLines("Update now reads 8 day(s): the last 7 day(s), and 1 more changed in Tally since change number") != 1 {
		t.Fatalf("the plan not said:\n%s", readText(logFile()))
	}
	if logLines("Update now read the changed and recent days") != 1 {
		t.Fatalf("the quick pass's end not said:\n%s", readText(logFile()))
	}
	// pressed again with nothing changed: no change list and (next-oss-tallysync: ALTVCHID where the last read left
	// it) no Day Book either
	i1 := len(f.ids())
	pressAndWait(t, "")
	if n := len(bodiesSince(f, i1, "TDSDeskKeepList")); n != 0 {
		t.Fatalf("nothing changed, yet %d change list(s) asked", n)
	}
	if g := dayBookSince(f, i1); len(g) != 0 {
		t.Fatalf("nothing changed, yet the Day Book asked for %v", g)
	}
	// the change number not given by this check: the last 7 days as before (a held number is never taken as unchanged)
	f.mu.Lock()
	f.cnMode = "none"
	f.mu.Unlock()
	i1 = len(f.ids())
	pressAndWait(t, "")
	f.mu.Lock()
	f.cnMode = ""
	f.mu.Unlock()
	for _, s := range dayBookSince(f, i1) {
		if s[:8] < recent {
			t.Fatalf("nothing changed, yet %s asked", s)
		}
	}
	// the nightly / an Update now nobody pressed: still the whole year
	i2 := len(f.ids())
	runNow(t, "now")
	if g := dayBookSince(f, i2); len(g) == 0 || !strings.HasPrefix(g[0], from+"-") {
		t.Fatalf("the whole year's pass: %v", g)
	}
}

// (c) the whole year instead when the last read's change number is not known, went back, the year was read more than 7
// days ago, or Tally's change list does not come
func TestR2531QuickPassFallsBackToYear(t *testing.T) {
	f, from, _ := quickStand(t)
	dir := syncFolder(zz)
	year := func(t *testing.T, why string) {
		t.Helper()
		i := len(f.ids())
		pressAndWait(t, "")
		if g := dayBookSince(f, i); len(g) == 0 || !strings.HasPrefix(g[0], from+"-") {
			t.Fatalf("%s: Day Book asked %v, want the whole year from %s", why, g, from)
		}
		if logLines("Update now reads the whole year this time ("+why) == 0 {
			t.Fatalf("not said: %q\n%s", why, readText(logFile()))
		}
	}
	st := readKeepState(dir)
	delete(st, "readAlter")
	saveKeepState(dir, st)
	year(t, "no read of the whole year noted")
	st = readKeepState(dir)
	st["readAlter"] = f.alter + 5
	saveKeepState(dir, st)
	year(t, "Tally's change number went back")
	st = readKeepState(dir)
	st["roundAt"] = time.Now().AddDate(0, 0, -9).Format("2006-01-02T15:04:05")
	saveKeepState(dir, st)
	year(t, "the whole year was last read on")
	// a change list over the limit of changes
	setCfg("KeepQuickMaxSpan", 1)
	f.add(today(), "Party Q", "", "sale", "-1.00")
	f.add(today(), "Party Q", "", "sale", "-2.00")
	year(t, "2 changes since the last read")
}

// (b) a press ends the back-off (it was said in the beat with until), and the count starts again; the typing gate is
// never ended by it: someone working in Tally is still waited for
func TestR2531PressEndsBackoffNotTyping(t *testing.T) {
	f := newStandTally(t)
	f.add(today(), "Party Q", "", "sale", "-1.00")
	standBridge(t, f, `,"KeepBackoffSec":600,"KeepNowWaitSec":600`)
	liveFrom(today())
	until := setBgBackoff(f.port)
	setBgBackoff(f.port)
	kw := obj(beatBody(true, "open", "", nil, nil, nil)["keepWait"])
	if str(kw["reason"]) != "backoff" || str(kw["until"]) == "" || !strings.Contains(str(kw["words"]), "Press Update now") {
		t.Fatalf("the back-off in the beat: %v", kw)
	}
	if u, err := time.Parse(time.RFC3339, str(kw["until"])); err != nil || u.Before(until.Add(-time.Second)) {
		t.Fatalf("until %q (the back-off ends %s)", str(kw["until"]), until)
	}
	busy, _ := keepNowFake(t)
	busy.Store(true)
	// FinCom's own read (no person's press, e.g. before a posting): the back-off stands
	wakeUpdate(zz)
	time.Sleep(300 * time.Millisecond)
	if anyBackoff().IsZero() {
		t.Fatal("a press no person made ended the back-off")
	}
	wakeUpdatePress(zz, true)
	if !anyBackoff().IsZero() || logLines("Update now pressed: Tally is no longer left alone") != 1 {
		t.Fatalf("the press did not end the back-off: %v\n%s", anyBackoff(), readText(logFile()))
	}
	bgMu.Lock()
	n := bgBack[f.port].n
	bgMu.Unlock()
	if n != 2 {
		t.Fatalf("the failures' count not kept: %d", n)
	}
	time.Sleep(1500 * time.Millisecond)
	if f.n("Day Book") != 0 || f.n("FinComCompany") != 0 {
		t.Fatalf("the press read while someone worked in Tally: %v", f.ids())
	}
	if kw := obj(beatBody(true, "open", "", nil, nil, nil)["keepWait"]); str(kw["reason"]) != "userInTally" {
		t.Fatalf("the typing gate in the beat: %v", kw)
	}
	busy.Store(false)
	waitIdle(t)
	if f.n("FinComCompany") == 0 {
		t.Fatal("nothing read once Tally was free")
	}
	// a second press within 5 minutes: a new back-off stands (the read above went well: the count started again, as before)
	setBgBackoff(f.port)
	busy.Store(true)
	wakeUpdatePress(zz, true)
	if anyBackoff().IsZero() || logLines("Update now pressed: Tally is no longer left alone") != 1 {
		t.Fatal("a second press within 5 minutes ended the back-off")
	}
	clearBgBackoff(f.port)
	pressGen.Add(1)
	busy.Store(false)
	waitIdle(t)
}

// (b) a run sleeping out a back-off is woken by a press at once (before 2.5.31 it slept to the end), and the beat says it
// waits with until
func TestR2531PressWakesBackoffSleep(t *testing.T) {
	f := newStandTally(t)
	f.add(today(), "Party Q", "", "sale", "-1.00")
	standBridge(t, f, `,"KeepBackoffSec":600`)
	liveFrom(today())
	setBgBackoff(f.port)
	if !startKeepRun(runReq{kind: "now", why: "test"}) {
		t.Fatal("no run")
	}
	var kw M
	for i := 0; i < 50; i++ {
		if kw = obj(beatBody(true, "open", "", nil, nil, nil)["keepWait"]); str(kw["reason"]) == "backoff" {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if str(kw["reason"]) != "backoff" || str(kw["until"]) == "" || str(kw["since"]) == "" {
		t.Fatalf("the run's wait in the beat: %v", kw)
	}
	if f.n("") != 0 {
		t.Fatalf("Tally asked while left alone: %v", f.ids())
	}
	t0 := time.Now()
	wakeUpdatePress(zz, true)
	waitIdle(t)
	if f.n("FinComCompany") == 0 || time.Since(t0) > 30*time.Second {
		t.Fatalf("the run read %d checks after %s", f.n("FinComCompany"), time.Since(t0))
	}
}

// (b) after a run, the upload goes on while there is something to send, looking for a queued press at each pass
func TestR2531UploadGivesWayToPress(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	pushes := 0
	keepPushFn = func() int { pushes++; return 1 }
	t.Cleanup(func() { keepPushFn = nil })
	kwMu.Lock()
	kwRunning = true
	kwMu.Unlock()
	t.Cleanup(func() { kwMu.Lock(); kwRunning, kwPending = false, nil; kwMu.Unlock() })
	go func() {
		time.Sleep(1500 * time.Millisecond)
		kwMu.Lock()
		kwPending = &runReq{kind: "now", why: "test"}
		kwMu.Unlock()
	}()
	seen := ""
	go func() {
		time.Sleep(700 * time.Millisecond)
		seen = str(obj(keepWaitBeat())["reason"])
	}()
	t0 := time.Now()
	keepUploadAfter(10 * time.Minute)
	if took := time.Since(t0); took > 4*time.Second {
		t.Fatalf("the upload went on %s after the press", took)
	}
	if pushes < 2 || seen != "upload" {
		t.Fatalf("pushes %d, the beat said %q", pushes, seen)
	}
	if kw := keepWaitBeat(); kw != nil && str(obj(kw)["reason"]) == "upload" {
		t.Fatalf("still said after: %v", kw)
	}
}

// (a) the cloud's updateNow:{companies} reads that company only; plain true every company, as before
func TestR2531BeatUpdateNowCompanies(t *testing.T) {
	f := newStandTally(t)
	c := newStandCloud(t)
	standBridge(t, f, c.cfg())
	liveFrom(today())
	c.mu.Lock()
	c.beatReply = M{"updateNow": M{"companies": []any{zz}}}
	c.mu.Unlock()
	beatOnce()
	time.Sleep(300 * time.Millisecond)
	waitIdle(t)
	if logLines("Update from Tally: asked for now, for "+zz+" only") != 1 {
		t.Fatalf("not for the company pressed:\n%s", readText(logFile()))
	}
	// a person's press (press): its Tally no longer left alone
	setBgBackoff(f.port)
	c.mu.Lock()
	c.beatReply = M{"updateNow": M{"companies": []any{zz}, "press": []any{zz}}}
	c.mu.Unlock()
	beatOnce()
	time.Sleep(300 * time.Millisecond)
	waitIdle(t)
	if logLines("Update now pressed: Tally is no longer left alone") != 1 {
		t.Fatalf("a person's press from the cloud did not end the back-off:\n%s", readText(logFile()))
	}
	c.mu.Lock()
	c.beatReply = M{"updateNow": true}
	c.mu.Unlock()
	beatOnce()
	time.Sleep(300 * time.Millisecond)
	waitIdle(t)
	if logLines("Update from Tally: asked for now") < 3 || logLines("Update from Tally: asked for now, for") != 2 {
		t.Fatalf("plain true: every company, as before:\n%s", readText(logFile()))
	}
}

// (a) a press for one company queued behind a held run that reads every company: the press keeps its one company, and
// the held run is started again after it; merged runs read the whole year when any part wants it
func TestR2531QueuedPressKeepsItsCompany(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	kwMu.Lock()
	kwRunning, kwRun, kwPending = true, &keepRun{kind: "nightly"}, nil
	kwMu.Unlock()
	t.Cleanup(func() { kwMu.Lock(); kwRunning, kwRun, kwPending = false, nil, nil; kwMu.Unlock() })
	startKeepRun(runReq{kind: "now", only: []string{zz}, why: "press", quick: true})
	if !kwNowQueued(false, runReq{kind: "nightly", night: "n1", why: "night"}) {
		t.Fatal("the press not queued")
	}
	kwMu.Lock()
	p := *kwPending
	kwMu.Unlock()
	if strings.Join(p.only, ",") != zz || !p.quick || p.then == nil || p.then.kind != "nightly" || p.then.night != "n1" {
		t.Fatalf("the queued press: only %v quick %v then %+v", p.only, p.quick, p.then)
	}
	// a nightly merged into a quick press: the whole year
	startKeepRun(runReq{kind: "nightly", why: "night"})
	kwMu.Lock()
	q := *kwPending
	kwMu.Unlock()
	if q.quick || q.kind != "now" {
		t.Fatalf("merged with the nightly: kind %s quick %v", q.kind, q.quick)
	}
	// a light update merged into a quick press: still quick
	kwMu.Lock()
	kwPending = &runReq{kind: "now", only: []string{zz}, quick: true}
	kwMu.Unlock()
	startKeepRun(runReq{kind: "light", only: []string{zz}, why: "posted"})
	kwMu.Lock()
	q = *kwPending
	kwMu.Unlock()
	if !q.quick {
		t.Fatal("a light update made the press read the whole year")
	}
}

// (a) the local /keep: the company FinCom puts in the address is the one read (an older FinCom sends it there too)
func TestR2531LocalKeepNowCompany(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"Key":"tray-test-key"`)
	liveFrom(today())
	if code, res := callLocal(t, "POST", "/keep?company="+strings.ReplaceAll(zz, " ", "%20"), "", `{"now":true,"press":true}`); code != 200 {
		t.Fatalf("/keep: %d %v", code, res)
	}
	time.Sleep(100 * time.Millisecond)
	waitIdle(t)
	if logLines("Update from Tally: asked for now, for "+zz+" only") != 1 {
		t.Fatalf("not for the company asked:\n%s", readText(logFile()))
	}
}
