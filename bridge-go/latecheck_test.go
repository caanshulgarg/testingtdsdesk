package main

import (
	"strings"
	"testing"
	"time"
)

// next-bridge-late-recheck: a posting older than 30 minutes looks in Tally (TDSDeskDupCheck, one date a request) for
// entries keyed in by hand while it waited; a fresh one asks nothing

// a posting FinCom's queue hands out, age old (FinCom's ageSec)
func lateTake(t *testing.T, c *standCloud, job string, age time.Duration, vs ...M) {
	t.Helper()
	va := []any{}
	for _, v := range vs {
		va = append(va, v)
	}
	j := M{"id": job, "company": zz, "payload": M{"vouchers": va}, "ageSec": age.Seconds()}
	c.mu.Lock()
	c.takeJobs = []M{j}
	c.mu.Unlock()
	cloudPostTake()
	time.Sleep(300 * time.Millisecond)
}

func lateRes(p M, id string) M {
	for _, r := range arr(p["results"]) {
		if o := obj(r); str(o["id"]) == id {
			return o
		}
	}
	return nil
}

func lateStand(t *testing.T) (*standTally, *standCloud) {
	f := newStandTally(t)
	c := newStandCloud(t)
	standBridge(t, f, `,"PostWaitMs":200`+c.cfg())
	return f, c
}

// present: not sent, reported already in Tally; absent (mixed batch): posted once, not held by the one found
func TestLateFoundSkippedOthersPosted(t *testing.T) {
	td := today()
	f, c := lateStand(t)
	f.add(td, fgParty, "L-1", "typed in Tally by hand", "-71.00") // keyed in while the posting waited
	n0 := f.n(dupCheckID)
	lateTake(t, c, "job-late-00001", 3*24*time.Hour,
		M{"id": "l1", "xml": finVoucher("l1", fgParty, "L-1", td, "71.00")}, M{"id": "l2", "xml": finVoucher("l2", fgParty, "L-2", td, "72.00")})
	p := waitJob(t, "job-late-00001")
	if f.tagged("TDSDesk:l1") != 0 {
		t.Fatal("l1 posted although it was keyed into Tally meanwhile")
	}
	if f.tagged("TDSDesk:l2") != 1 {
		t.Fatalf("l2 (not in Tally) posted %d times", f.tagged("TDSDesk:l2"))
	}
	r := lateRes(p, "l1")
	if r == nil || r["already"] != true || str(r["guid"]) == "" || !strings.HasPrefix(str(r["message"]), "Already in Tally (voucher no. L-1, ") {
		t.Fatalf("l1's result: %v", r)
	}
	if q := lateRes(p, "l2"); q == nil || q["ok"] != true {
		t.Fatalf("l2's result: %v", q)
	}
	// one request a date a look, as built; the part looked at again after l1 was taken off it
	bodies := r2516Bodies(f, dupCheckID)[n0:]
	if len(bodies) != 2 || bodies[0] != dupCheckRequest(zz, td, "") || bodies[1] != bodies[0] {
		t.Fatalf("the look: %d requests %v", len(bodies), bodies)
	}
}

// a fresh posting asks Tally nothing before it posts (round 15 unchanged)
func TestLateFreshAsksNothing(t *testing.T) {
	td := today()
	f, c := lateStand(t)
	lateTake(t, c, "job-late-00002", time.Minute, M{"id": "l3", "xml": finVoucher("l3", fgParty, "L-3", td, "73.00")})
	waitJob(t, "job-late-00002")
	if f.n(dupCheckID) != 0 || f.tagged("TDSDesk:l3") != 1 {
		t.Fatalf("fresh posting: %d looks, l3 %d in Tally", f.n(dupCheckID), f.tagged("TDSDesk:l3"))
	}
}

// a posting of FinCom's queue that does not say how old it is is looked at (never sent blind)
func TestLateNoQueueTimeLooks(t *testing.T) {
	td := today()
	f, c := lateStand(t)
	c.mu.Lock()
	c.takeJobs = []M{{"id": "job-late-00003", "company": zz, "ageSec": "", "payload": M{"vouchers": []any{M{"id": "l4", "xml": finVoucher("l4", fgParty, "L-4", td, "74.00")}}}}}
	c.mu.Unlock()
	cloudPostTake()
	time.Sleep(300 * time.Millisecond)
	waitJob(t, "job-late-00003")
	if f.n(dupCheckID) != 1 || f.tagged("TDSDesk:l4") != 1 {
		t.Fatalf("no queue time: %d looks, l4 %d in Tally", f.n(dupCheckID), f.tagged("TDSDesk:l4"))
	}
}

// Tally busy (the look stopped at 2 s): nothing sent, the posting waits; Tally free again: posted once
func TestLateTallyBusyWaits(t *testing.T) {
	td := today()
	f, c := lateStand(t)
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == dupCheckID {
			return 2600 * time.Millisecond
		}
		return 0
	}
	f.mu.Unlock()
	lateTake(t, c, "job-late-00004", 2*time.Hour, M{"id": "l5", "xml": finVoucher("l5", fgParty, "L-5", td, "75.00")})
	dir, _ := jobDir("job-late-00004")
	var p M
	for i := 0; i < 100; i++ {
		p = readProgress(dir)
		if p != nil && str(p["status"]) == "waiting" && strings.HasPrefix(str(p["message"]), lateWaitWords) {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if str(p["status"]) != "waiting" || !strings.HasPrefix(str(p["message"]), lateWaitWords) {
		t.Fatalf("not waiting with words: %v %v", p["status"], p["message"])
	}
	if f.tagged("TDSDesk:l5") != 0 || f.n("Import") != 0 {
		t.Fatal("sent while Tally could not be looked at")
	}
	f.mu.Lock()
	f.slow = nil
	f.mu.Unlock()
	waitJob(t, "job-late-00004")
	if f.tagged("TDSDesk:l5") != 1 {
		t.Fatalf("l5 posted %d times after Tally answered", f.tagged("TDSDesk:l5"))
	}
}

// one entry in Tally answers for one entry to send: two alike (no bill number), one keyed in: the other goes; and an
// entry in Tally with ANOTHER FinCom id is never taken for this one
func TestLateOneForOne(t *testing.T) {
	td := today()
	f, c := lateStand(t)
	f.add(td, fgParty, "", "typed in Tally by hand", "-76.00")
	f.add(td, fgParty, "", "Rent | TDSDesk:zz9", "-77.00") // another FinCom entry, same party, date and amount as l8
	// a bank line: no bill number
	x := func(id, amt string) string {
		return strings.NewReplacer("<VOUCHERNUMBER></VOUCHERNUMBER>", "", "<REFERENCE></REFERENCE>", "", "<BILLALLOCATIONS.LIST><NAME></NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>"+amt+"</AMOUNT></BILLALLOCATIONS.LIST>", "").Replace(finVoucher(id, fgParty, "", td, amt))
	}
	lateTake(t, c, "job-late-00005", time.Hour, M{"id": "l6", "xml": x("l6", "76.00")}, M{"id": "l7", "xml": x("l7", "76.00")}, M{"id": "l8", "xml": x("l8", "77.00")})
	p := waitJob(t, "job-late-00005")
	if n := f.tagged("TDSDesk:l6") + f.tagged("TDSDesk:l7"); n != 1 {
		t.Fatalf("two alike, one in Tally: %d posted (want 1)", n)
	}
	if f.tagged("TDSDesk:l8") != 1 {
		t.Fatalf("l8 taken for another FinCom entry: %v", lateRes(p, "l8"))
	}
}

// the look goes only as built, for the date being looked at now, under the 2 s stop; any other TDSDeskDupCheck stays
// refused with ReadDays off
func TestLateGate(t *testing.T) {
	_, _ = lateStand(t)
	x := dupCheckRequest(zz, today(), "")
	tc := *fin
	tc.limitMs, tc.lateLook = 2000, true
	if datedRefused(&tc, x) == nil {
		t.Fatal("let through while no look is going")
	}
	lateAsk.Store(x, true)
	defer lateAsk.Delete(x)
	if datedRefused(&tc, x) != nil {
		t.Fatal("the look refused")
	}
	plain := *fin
	if datedRefused(&plain, x) == nil {
		t.Fatal("let through without the look's 2 s stop")
	}
}

// the age is FinCom's, put on this computer's clock: a wrong clock never makes an older posting look fresh
func TestLateAgeOnOwnClock(t *testing.T) {
	now := time.Now()
	if lateJob(M{"queuedAt": now.Add(-20 * time.Minute).Format(time.RFC3339Nano)}, M{"startedAt": now.Format(time.RFC3339Nano)}, true) {
		t.Fatal("20 minutes old taken for older")
	}
	if !lateJob(M{"queuedAt": now.Add(-31 * time.Minute).Format(time.RFC3339Nano)}, M{"startedAt": now.Format(time.RFC3339Nano)}, true) {
		t.Fatal("31 minutes old taken for fresh")
	}
	if !lateJob(M{}, M{"startedAt": now.Format(time.RFC3339Nano)}, true) || lateJob(M{}, M{"startedAt": now.Format(time.RFC3339Nano)}, false) {
		t.Fatal("no age: FinCom's posting looks, this computer's own fresh one does not")
	}
	if !lateJob(M{}, M{"startedAt": now.Add(-time.Hour).Format(time.RFC3339Nano)}, false) {
		t.Fatal("waited an hour on this computer, taken for fresh")
	}
}

// a date Tally never answers in 2 s: after lateTries looks its entries are held for a person with words (never posted,
// never asked again), and the entries of another date go
func TestLateFailingDateHeldOthersGo(t *testing.T) {
	td := today()
	other := tallyDate(time.Now().AddDate(0, 0, -1))
	f := newStandTally(t)
	c := newStandCloud(t)
	standBridge(t, f, `,"PostWaitMs":50,"PostBatchBills":1`+c.cfg())
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == dupCheckID && strings.Contains(body, td) {
			return 2600 * time.Millisecond
		}
		return 0
	}
	f.mu.Unlock()
	lateTake(t, c, "job-late-00006", 2*time.Hour, M{"id": "l9", "xml": finVoucher("l9", fgParty, "L-9", other, "79.00")}, M{"id": "l10", "xml": finVoucher("l10", fgParty, "L-10", td, "80.00")},
		M{"id": "l15", "xml": finVoucher("l15", fgParty, "L-15", td, "85.00")})
	p := waitJob(t, "job-late-00006")
	if f.tagged("TDSDesk:l10") != 0 {
		t.Fatal("l10 posted although its date could not be looked at")
	}
	if f.tagged("TDSDesk:l9") != 1 {
		t.Fatalf("l9 (another date, looked at) posted %d times", f.tagged("TDSDesk:l9"))
	}
	for _, id := range []string{"l10", "l15"} {
		if f.tagged("TDSDesk:"+id) != 0 || !r2519Result(p, id, "needsReview", "notSent") || str(lateRes(p, id)["message"]) != lateHeldWords {
			t.Fatalf("%s's result: %v", id, lateRes(p, id))
		}
	}
	asked := 0
	for _, b := range r2516Bodies(f, dupCheckID) {
		if strings.Contains(b, td) {
			asked++
		}
	}
	if asked != lateTries*2 { // the whole date, then its one party, each try
		t.Fatalf("the failing date asked %d times (want %d)", asked, lateTries*2)
	}
}

// each part is looked at afresh: a second part of the same date sees the first part's entries (FinCom's own, another
// FinCom id: never this one), and an Optional or cancelled entry in Tally is not in the books
func TestLateEachPartAfresh(t *testing.T) {
	td := today()
	f := newStandTally(t)
	c := newStandCloud(t)
	standBridge(t, f, `,"PostWaitMs":200,"PostBatchBills":1`+c.cfg())
	f.add(td, fgParty, "L-12", "typed by hand, Optional", "-82.00").optional = true
	f.add(td, fgParty, "L-13", "typed by hand, cancelled", "-83.00").cancelled = true
	n0 := f.n(dupCheckID)
	lateTake(t, c, "job-late-00007", time.Hour, M{"id": "l11", "xml": finVoucher("l11", fgParty, "", td, "81.00")}, M{"id": "l14", "xml": finVoucher("l14", fgParty, "", td, "81.00")},
		M{"id": "l12", "xml": finVoucher("l12", fgParty, "L-12", td, "82.00")}, M{"id": "l13", "xml": finVoucher("l13", fgParty, "L-13", td, "83.00")})
	waitJob(t, "job-late-00007")
	for _, id := range []string{"l11", "l14", "l12", "l13"} {
		if f.tagged("TDSDesk:"+id) != 1 {
			t.Fatalf("%s posted %d times", id, f.tagged("TDSDesk:"+id))
		}
	}
	if f.n(dupCheckID)-n0 < 4 {
		t.Fatalf("%d looks for four parts", f.n(dupCheckID)-n0)
	}
}
