package main

// bridge 2.5.40 (next-batch-isolate; the owner, 20-Dec-2026: "1 bad entry should not hold complete batch"): a part
// never spans more than readBackMaxDays dates; a part whose voucher counter is not known sends its first entry alone;
// a read back not answered is asked once more at the end of the same posting run; nothing is ever sent again when the
// read back cannot prove an entry is not in Tally; the run's own counter spares a company check a part. Made-up names only.
import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// the distinct dates of one import request's body
func b2540Dates(body string) int {
	seen := map[string]bool{}
	for _, m := range re(`<DATE>(\d{8})</DATE>`).FindAllStringSubmatch(body, -1) {
		seen[m[1]] = true
	}
	return len(seen)
}

// n bills (or bank lines), one a day back from today, within this financial year
func b2540Days(t *testing.T, prefix string, n int, bank bool) []any {
	t.Helper()
	td := today()
	var o []any
	for i := 0; i < n; i++ {
		d := addDays(td, -i)
		if fyStartOf(d) != fyStartOf(td) {
			t.Skip("too near the year's start for this made-up batch")
		}
		id := prefix + strconv.Itoa(i)
		x := finVoucher(id, fgParty, strings.ToUpper(prefix)+"-"+strconv.Itoa(i), d, "1.00")
		if bank {
			x = bankVoucher(id, d, "1.00")
		}
		o = append(o, M{"id": id, "xml": x})
	}
	return o
}

// FinComTag not answered (Tally busy) for the first n asks (n < 0: never answered); counts every ask
func b2540TagBusy(f *standTally, n int) func() int {
	var mu sync.Mutex
	asked := 0
	f.mu.Lock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id != "FinComTag" {
			return false
		}
		mu.Lock()
		asked++
		busy := n < 0 || asked <= n
		mu.Unlock()
		if busy {
			w.WriteHeader(http.StatusServiceUnavailable)
			return true
		}
		return false
	}
	f.mu.Unlock()
	return func() int { mu.Lock(); defer mu.Unlock(); return asked }
}

func b2540Skip(f *standTally, id string) {
	f.mu.Lock()
	f.importSkip = func(x string) bool {
		return strings.Contains(x, "TDSDesk:"+id+"<") || strings.Contains(x, "TDSDesk:"+id+" ")
	}
	f.mu.Unlock()
}

// (1) a part never spans more than readBackMaxDays dates, bills and bank lines alike; one date: by count only
func TestR2540PartsCutAtReadBackDays(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":50,"PostBatchBank":50`)
	p := r15Job(t, "job-r2540-days", b2540Days(t, "cd", 25, false))
	for id, r := range r15Results(p) {
		if r["ok"] != true {
			t.Fatalf("%s: %v", id, r)
		}
	}
	sizes, _ := r15Imports(f)
	if len(sizes) != 3 || sizes[0] != readBackMaxDays || sizes[1] != readBackMaxDays || sizes[2] != 5 {
		t.Fatalf("25 bills over 25 dates in parts of 50: %v (want 10, 10, 5)", sizes)
	}
	for _, b := range f.bodiesOf("Import") {
		if n := b2540Dates(b); n > readBackMaxDays {
			t.Fatalf("a part of %d dates", n)
		}
	}
	var items []M
	for _, x := range b2540Days(t, "bk", 23, true) {
		items = append(items, obj(x))
	}
	if reqs := planImports(nil, items); len(reqs) != 3 || len(reqs[0].items) != 10 || len(reqs[2].items) != 3 || !reqs[0].bank {
		t.Fatalf("planImports, 23 bank lines over 23 dates: %d parts", len(reqs))
	}
	if r := newPostQueue(nil, items).next(); len(r.items) != 10 || !r.bank {
		t.Fatalf("postQueue.next, bank lines: %d", len(r.items))
	}
	var same []M
	for _, x := range r15Bills("sm", today(), 30) {
		same = append(same, obj(x))
	}
	if reqs := planImports(nil, same); len(reqs) != 1 || len(reqs[0].items) != 30 {
		t.Fatalf("30 bills of one date in parts of 50: %d parts", len(reqs))
	}
	if dateCut(same, 0) != 0 || dateCut(items, 23) != 10 {
		t.Fatal("dateCut")
	}
}

// (2) Tally's voucher counter not known: each entry goes alone, so a failure names its own entry; every entry sent once
func TestR2540CounterUnknownEachAlone(t *testing.T) {
	f := newStandTally(t)
	f.add(today(), fgParty, "X-1", "x", "1.00")
	standBridge(t, f, `,"PostPaceOff":true`)
	if _, err := companyCheck(fin, zz, f.port); err != nil {
		t.Fatal(err)
	}
	f.mu.Lock()
	f.cnMode = "none"
	f.mu.Unlock()
	b2540Skip(f, "cu2")
	p := r15Job(t, "job-r2540-cu", r15Bills("cu", today(), 4))
	rs := r15Results(p)
	for _, id := range []string{"cu1", "cu3", "cu4"} {
		if r := rs[id]; r["ok"] != true || r["needsReview"] == true || str(r["vchId"]) == "" {
			t.Fatalf("%s, sent alone: %v", id, r)
		}
	}
	if r := rs["cu2"]; r["refusedByTally"] != true || r["accepted"] == true || r["needsReview"] == true || acceptedInfo("cu2") != nil {
		t.Fatalf("cu2, refused by Tally, its own reply: %v", r)
	}
	if sizes, _ := r15Imports(f); len(sizes) != 4 {
		t.Fatalf("each entry alone: %v", sizes)
	}
	all := strings.Join(f.bodiesOf("Import"), "\n")
	for i := 1; i <= 4; i++ {
		if n := strings.Count(all, "<VOUCHERNUMBER>CU-"+strconv.Itoa(i)+"<"); n != 1 {
			t.Fatalf("cu%d sent %d times", i, n)
		}
	}
}

// speed: a clean run asks the company check once, not before every part (the run's own counter)
func TestR2540CleanRunOneCounterCheck(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":2`)
	n0 := f.n("FinComCompany")
	p := r15Job(t, "job-r2540-one", r15Bills("oc", today(), 10))
	for id, r := range r15Results(p) {
		if r["ok"] != true {
			t.Fatalf("%s: %v", id, r)
		}
	}
	if sizes, _ := r15Imports(f); len(sizes) != 5 {
		t.Fatalf("parts: %v", sizes)
	}
	// between the first part and the last, no company check (2.5.39: one before every part)
	ids := f.ids()[n0:]
	first, last := -1, -1
	for i, id := range ids {
		if id == "Import" {
			if first < 0 {
				first = i
			}
			last = i
		}
	}
	for _, id := range ids[first:last] {
		if id == "FinComCompany" {
			t.Fatalf("a company check between the parts of a clean run: %v", ids)
		}
	}
	// a part Tally makes only partly after clean ones is still read back and pinned on the run's counter
	b2540Skip(f, "od3")
	p = r15Job(t, "job-r2540-one2", r15Bills("od", today(), 6))
	rs := r15Results(p)
	for id, r := range rs {
		if id == "od3" {
			if r["refusedByTally"] != true || acceptedInfo(id) != nil {
				t.Fatalf("od3: %v", r)
			}
		} else if r["ok"] != true || r["needsReview"] == true {
			t.Fatalf("%s: %v", id, r)
		}
	}
}

// (3) + the owner's rule: a part with one bad entry leaves exactly that entry out and the rest In Tally; the read back
// not answered is asked ONCE more at the end of the same run, after the other parts; a later part is never held
func TestR2540ReadBackAgainAtRunEnd(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":3`)
	b2540Skip(f, "ra2")
	asked := b2540TagBusy(f, 1)
	p := r15Job(t, "job-r2540-ra", r15Bills("ra", today(), 6))
	rs := r15Results(p)
	for _, id := range []string{"ra1", "ra3"} {
		if r := rs[id]; r["ok"] != true || r["verified"] != true || r["readBack"] != true || r["needsReview"] == true || str(r["guid"]) == "" {
			t.Fatalf("%s, found by the read back at the run's end: %v", id, r)
		}
	}
	for _, id := range []string{"ra4", "ra5", "ra6"} {
		if r := rs[id]; r["ok"] != true || r["needsReview"] == true {
			t.Fatalf("%s, a later part: never held: %v", id, r)
		}
	}
	if r := rs["ra2"]; r["refusedByTally"] != true || r["accepted"] == true || r["needsReview"] == true || acceptedInfo("ra2") != nil {
		t.Fatalf("ra2, the bad entry, proven not in Tally: %v", r)
	}
	if asked() != 2 {
		t.Fatalf("FinComTag asked %d times (want 2: the read back, then once more)", asked())
	}
	lastImport, lastTag := -1, -1
	for i, id := range f.ids() {
		switch id {
		case "Import":
			lastImport = i
		case "FinComTag":
			lastTag = i
		}
	}
	if lastTag < lastImport {
		t.Fatal("the read back asked again before the run's other parts were sent")
	}
	if sizes, _ := r15Imports(f); len(sizes) != 2 {
		t.Fatalf("nothing sent again: %v", sizes)
	}
}

// (3) bound + never resent: a read back never answered is asked at most once more a part; its entries stay for review
// on this computer's record (Tally may have made them) and a later posting of them sends nothing
func TestR2540ReadBackNeverAnsweredNeverResent(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":3`)
	b2540Skip(f, "rn2")
	asked := b2540TagBusy(f, -1)
	vs := r15Bills("rn", today(), 6)
	p := r15Job(t, "job-r2540-rn", vs)
	rs := r15Results(p)
	for _, id := range []string{"rn1", "rn2", "rn3"} {
		if r := rs[id]; r["ok"] == true || r["needsReview"] != true || r["accepted"] != true || r["refusedByTally"] == true || acceptedInfo(id) == nil {
			t.Fatalf("%s, not proven either way: needs review, on the record: %v", id, r)
		}
	}
	for _, id := range []string{"rn4", "rn5", "rn6"} {
		if r := rs[id]; r["ok"] != true {
			t.Fatalf("%s, a later part: never held: %v", id, r)
		}
	}
	if asked() != 2 {
		t.Fatalf("FinComTag asked %d times for one part of one date (want 2: at most one more)", asked())
	}
	n := f.n("Import")
	p = r15Job(t, "job-r2540-rn2", vs[:3])
	for id, r := range r15Results(p) {
		if r["ok"] == true || r["alreadySent"] != true {
			t.Fatalf("%s posted again: %v", id, r)
		}
	}
	if f.n("Import") != n {
		t.Fatal("an entry Tally may have made was sent again")
	}
}

// the browser's /import (invokeImport): the same read back asked once more at the end
func TestR2540ImportPathReadBackAgain(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":3`)
	b2540Skip(f, "ib2")
	asked := b2540TagBusy(f, 1)
	res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": r15Bills("ib", today(), 4)})
	if err != nil {
		t.Fatal(err)
	}
	rs := map[string]M{}
	for _, x := range arr(res["results"]) {
		rs[str(obj(x)["id"])] = obj(x)
	}
	for _, id := range []string{"ib1", "ib3", "ib4"} {
		if rs[id]["ok"] != true {
			t.Fatalf("%s: %v", id, rs[id])
		}
	}
	if r := rs["ib2"]; r["refusedByTally"] != true || acceptedInfo("ib2") != nil {
		t.Fatalf("ib2: %v", r)
	}
	if asked() != 2 {
		t.Fatalf("FinComTag asked %d times", asked())
	}
}

// independent review, item 4: entries sent alone (no counter) that Tally takes and never answers are never sent one after
// another: after the first lost one the bridge holds Tally as busy and sends nothing until it answers (tally.go), and the
// job loop waits on Tally after singlesLost in a row besides; each entry sent at most once
func TestR2540LostSinglesNotSentOneAfterAnother(t *testing.T) {
	f := newStandTally(t)
	f.add(today(), fgParty, "X-1", "x", "1.00")
	standBridge(t, f, `,"PostPaceOff":true,"PostTimeoutSec":1,"PostTimeoutBaseSec":1,"PostWaitMs":500`)
	if _, err := companyCheck(fin, zz, f.port); err != nil {
		t.Fatal(err)
	}
	f.mu.Lock()
	f.cnMode = "none"
	f.behave = silentFor(isID("Import"), nil)
	f.mu.Unlock()
	if _, err := newPostJob(M{"jobId": "job-r2540-lost", "company": zz, "guid": "co-guid-1", "vouchers": r15Bills("ls", today(), 4)}); err != nil {
		t.Fatal(err)
	}
	time.Sleep(6 * time.Second)
	if n := f.n("Import"); n != 1 {
		t.Fatalf("%d entries sent alone into a Tally that answered none (want 1, then a wait on Tally)", n)
	}
	if _, err := cancelJob("job-r2540-lost", "test"); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 100 && jobAlive("job-r2540-lost"); i++ {
		time.Sleep(100 * time.Millisecond)
	}
	if singlesLost != 3 {
		t.Fatal("singlesLost")
	}
}

// independent review, item 3: the bridge stopping at the run's end (before the read back asked again): the last part's
// settled results are written first, none left in flight
func TestR2540StopAtRunEndSaves(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true,"PostBatchBills":3`)
	b2540Skip(f, "st2")
	_ = b2540TagBusy(f, -1)
	old := runEndStopFn
	runEndStopFn = func() bool { return true }
	t.Cleanup(func() { runEndStopFn = old })
	if _, err := newPostJob(M{"jobId": "job-r2540-stop", "company": zz, "guid": "co-guid-1", "vouchers": r15Bills("st", today(), 3)}); err != nil {
		t.Fatal(err)
	}
	dir, _ := jobDir("job-r2540-stop")
	deadline := time.Now().Add(20 * time.Second)
	for jobAlive("job-r2540-stop") || readProgress(dir) == nil {
		if time.Now().After(deadline) {
			t.Fatal("the job did not end")
		}
		time.Sleep(50 * time.Millisecond)
	}
	p := readProgress(dir)
	if len(arr(p["inflight"])) != 0 || len(r15Results(p)) != 3 {
		t.Fatalf("stopped at the run's end: inflight %v, %d results", p["inflight"], len(r15Results(p)))
	}
}
