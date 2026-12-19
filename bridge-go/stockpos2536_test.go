package main

// bridge 2.5.36 (the owner's decision of 19-Dec-2026: "Approved, read stock positions too"): FinComStockPositions, each
// stock item's closing quantity and value at a day. Made-up items and companies only.
import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// a made-up company's items: n items, their MasterIDs every third number from 10 (the other masters between them)
func sp2536Items(n int) []int64 {
	o := make([]int64, n)
	for i := range o {
		o[i] = 10 + int64(3*i)
	}
	return o
}

// the stand answers each slice with exactly the items in its MasterID range; slow: every slice takes that long
func sp2536Tally(f *standTally, mids []int64, slow time.Duration) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id != stockPosID {
			return false
		}
		time.Sleep(slow)
		a, z := pinMasterRange(body)
		var b strings.Builder
		b.WriteString("<ENVELOPE><BODY><DATA><COLLECTION>")
		for _, m := range mids {
			if m > a && (z == 0 || m <= z) {
				fmt.Fprintf(&b, `<STOCKITEM NAME="ZZ Item %d"><GUID>si-%d</GUID><MASTERID> %d</MASTERID><BASEUNITS>Nos</BASEUNITS>`+
					`<CLOSINGBALANCE> %d Nos</CLOSINGBALANCE><CLOSINGVALUE>-%d.50</CLOSINGVALUE></STOCKITEM>`, m, m, m, m%7, m)
			}
		}
		b.WriteString("</COLLECTION></DATA></BODY></ENVELOPE>")
		_, _ = w.Write([]byte(b.String()))
		return true
	}
}

// the cloud's switch on for the test (the heartbeat answer says so, and so does this computer now)
func sp2536On(t *testing.T, c *standCloud) {
	t.Helper()
	c.mu.Lock()
	if c.beatReply == nil {
		c.beatReply = M{}
	}
	c.beatReply["stockPos"] = true
	c.mu.Unlock()
	stockPosSwitch(true)
	t.Cleanup(func() { stockPosOn.Store(false) })
}

func sp2536Cloud(c *standCloud) *[]M {
	var got []M
	c.mu.Lock()
	prev := c.other
	c.other = func(k string, b M) (int, M) {
		if k == "stock_positions" {
			got = append(got, b)
			return 200, M{"ok": true}
		}
		if prev != nil {
			return prev(k, b)
		}
		return 200, M{"ok": true}
	}
	c.mu.Unlock()
	return &got
}

// the request: as built for the day and slice; the gate passes it only while it is being asked, under the 2 s stop;
// the one exemption from "no figure Tally works out" is this request as built
func TestStockPos2536RequestAndGate(t *testing.T) {
	stockPosOn.Store(true)
	defer stockPosOn.Store(false)
	x := stockPosRequest(zz, "20261219", 500, 1000)
	for _, w := range []string{"<ID>FinComStockPositions</ID>", "<TYPE>StockItem</TYPE>", "<FETCH>GUID, MASTERID, NAME, BASEUNITS, CLOSINGBALANCE, CLOSINGVALUE</FETCH>",
		`<SVFROMDATE TYPE="Date">20260401</SVFROMDATE><SVTODATE TYPE="Date">20261219</SVTODATE>`, "$MasterID &gt; 500 AND $MasterID &lt;= 1000"} {
		if !strings.Contains(x, w) {
			t.Errorf("the request does not carry %q: %s", w, x)
		}
	}
	if stockPosRebuild(x) != x || stockPosRequest(zz, "20261219", 1000, 500) != "" || stockPosRequest(zz, "2026-12-19", 0, 0) != "" {
		t.Fatal("the builder")
	}
	tc := &TC{limitMs: 2000, copier: true}
	if datedRefused(tc, x) == nil {
		t.Fatal("a slice not being asked now went")
	}
	stockPosNow.Lock()
	stockPosNow.x = x
	stockPosNow.Unlock()
	defer func() { stockPosNow.Lock(); stockPosNow.x = ""; stockPosNow.Unlock() }()
	if datedRefused(tc, x) != nil {
		t.Fatal("the slice being asked was refused")
	}
	if datedRefused(&TC{limitMs: 5000, copier: true}, x) == nil || datedRefused(tc, strings.Replace(x, "20261219", "20261218", 1)) == nil {
		t.Fatal("a slice over the 2 s stop, or another day, went")
	}
	if computedFigure(x) != "" || computedFigure(strings.Replace(x, "StockItem", "Ledger", 1)) == "" {
		t.Fatal("the exemption is not exactly this request")
	}
	if requestClass[stockPosID] != "exception" || !strings.Contains(tallyAllowList[stockPosID].purpose, "allowed for 2.5.36 by the owner's decision of 2026-12-19 (read stock positions)") {
		t.Fatal("the allow-list row")
	}
}

// the rows: [guid, MasterID, name, unit, quantity, value], signs as Tally gives them
func TestStockPos2536Rows(t *testing.T) {
	raw := `<ENVELOPE><BODY><DATA><COLLECTION><STOCKITEM NAME="ZZ Rice &amp; Dal 5 kg"><GUID>si-1</GUID><MASTERID> 41</MASTERID><BASEUNITS>Bag</BASEUNITS>` +
		`<CLOSINGBALANCE> 1,250 Bag</CLOSINGBALANCE><CLOSINGVALUE>-312500.00</CLOSINGVALUE></STOCKITEM>` +
		`<STOCKITEM NAME="ZZ Oil 1 L"><GUID>si-2</GUID><MASTERID> 77</MASTERID><BASEUNITS>Btl</BASEUNITS><CLOSINGBALANCE>-4 Btl</CLOSINGBALANCE><CLOSINGVALUE>520.00</CLOSINGVALUE></STOCKITEM>` +
		`<STOCKITEM NAME="ZZ Empty"><GUID>si-3</GUID><MASTERID> 78</MASTERID><BASEUNITS>Nos</BASEUNITS><CLOSINGBALANCE/><CLOSINGVALUE/></STOCKITEM>` +
		`</COLLECTION></DATA></BODY></ENVELOPE>`
	rows, top := stockPosRowsOf(raw)
	want := `[["si-1",41,"ZZ Rice & Dal 5 kg","Bag","1250.00","-312500.00"],["si-2",77,"ZZ Oil 1 L","Btl","-4.00","520.00"],["si-3",78,"ZZ Empty","Nos","0","0"]]`
	if got := jsonText(rows); got != want || top != 78 {
		t.Fatalf("rows %s (top %d)\nwant %s", got, top, want)
	}
}

// a large company is read in slices of 500 MasterIDs (each under the 2 s stop), once a day, every item once, sent in
// parts of 2,000; Update now reads again
func TestStockPos2536LargeCompanySliced(t *testing.T) {
	f := newStandTally(t)
	c := newStandCloud(t)
	f.addLed("Customer A", "Sundry Debtors", "0.00")
	mids := sp2536Items(4500) // MasterIDs 10 .. 13,507
	f.mu.Lock()
	f.alter = 13600
	f.mu.Unlock()
	sp2536Tally(f, mids, 0)
	got := sp2536Cloud(c)
	standBridge(t, f, `,"KeepBudgetSec":600`+c.cfg())
	liveFrom(today())
	oldDaysOn()
	sp2536On(t, c) // reading days on (the default on a computer; the stand's settings say ReadDays false)
	r2519DayRun(t)
	n := f.n(stockPosID)
	if n != 13600/stockPosChunk+1+1 { // 28 slices to the bound, and the last open one
		t.Fatalf("%d slices", n)
	}
	for i, b := range r2516Bodies(f, stockPosID) {
		a, z := pinMasterRange(b)
		if a != int64(i*stockPosChunk) || (z != 0 && z-a != stockPosChunk) || b != stockPosRequest(zz, today(), a, z) {
			t.Fatalf("slice %d not as built: %d..%d", i, a, z)
		}
	}
	if len(*got) != 3 {
		t.Fatalf("%d parts sent", len(*got))
	}
	seen := map[string]bool{}
	for i, p := range *got {
		if toInt(p["part"]) != i || toInt(p["parts"]) != 3 || str(p["at"]) != today() || str(p["company"]) != zz {
			t.Fatalf("part %d: %v", i, p["part"])
		}
		for _, r := range arr(p["items"]) {
			seen[str(at(arr(r), 0))] = true
		}
	}
	if len(seen) != 4500 {
		t.Fatalf("%d items sent, want 4500", len(seen))
	}
	if !stockPosDone(zz, today()) {
		t.Fatal("not kept as read today")
	}
	// once a day
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(stockPosID) != n {
		t.Fatal("asked twice in a day")
	}
	// on demand: Update now reads again
	runNow(t, "now")
	if f.n(stockPosID) != 2*n {
		t.Fatalf("Update now: %d slices", f.n(stockPosID)-n)
	}
}

// the typing gate and the 2 s stop: nothing asked while someone works in Tally; a slice stopped at 2 s ends the read
// for the day with nothing sent
func TestStockPos2536TypingAndStop(t *testing.T) {
	f := newStandTally(t)
	c := newStandCloud(t)
	f.addLed("Customer A", "Sundry Debtors", "0.00")
	sp2536Tally(f, sp2536Items(20), 0)
	got := sp2536Cloud(c)
	standBridge(t, f, `,"KeepBudgetSec":600`+c.cfg())
	liveFrom(today())
	oldDaysOn()
	sp2536On(t, c) // reading days on (the default on a computer; the stand's settings say ReadDays false)
	r2516Person(t, 10)
	r2519DayRun(t)
	if f.n(stockPosID) != 0 || stockPosDone(zz, today()) {
		t.Fatal("asked while someone works in Tally")
	}
	// reading days off: never asked
	r2516Idle(3600)
	setCfg("ReadDays", false)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	runNow(t, "now")
	if f.n(stockPosID) != 0 {
		t.Fatal("asked with ReadDays off")
	}
	oldDaysOn()
	r2516Idle(3600)
	sp2536Tally(f, sp2536Items(20), 2500*time.Millisecond)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(stockPosID) != 1 || len(*got) != 0 || !stockPosDone(zz, today()) || !logHas("Stock positions of "+zz+": Tally was slow (Tally took longer than 2 s); tried tomorrow, nothing sent") {
		t.Fatalf("a slice stopped at 2 s: %d asked, %d sent", f.n(stockPosID), len(*got))
	}
}

// the cloud's switch off (the default, and whenever a heartbeat answer does not say stockPos: true): no
// FinComStockPositions request is built or sent, by the daily read, Update now or anyone else
func TestStockPos2536SwitchOffNothingBuiltOrSent(t *testing.T) {
	if stockPosOn.Load() {
		t.Fatal("the switch is on by default")
	}
	if stockPosRequest(zz, today(), 0, stockPosChunk) != "" || stockPosRequest(zz, today(), 0, 0) != "" {
		t.Fatal("a request built with the switch off")
	}
	x := stockPosRequestBuilt(zz, today(), 0, stockPosChunk)
	stockPosNow.Lock()
	stockPosNow.x = x
	stockPosNow.Unlock()
	defer func() { stockPosNow.Lock(); stockPosNow.x = ""; stockPosNow.Unlock() }()
	if datedRefused(&TC{limitMs: 2000, copier: true}, x) == nil {
		t.Fatal("the gate let a slice through with the switch off")
	}
	f := newStandTally(t)
	c := newStandCloud(t)
	f.addLed("Customer A", "Sundry Debtors", "0.00")
	sp2536Tally(f, sp2536Items(600), 0)
	got := sp2536Cloud(c)
	standBridge(t, f, `,"KeepBudgetSec":600`+c.cfg())
	liveFrom(today())
	oldDaysOn()
	r2519DayRun(t)
	runNow(t, "now")
	if f.n(stockPosID) != 0 || len(*got) != 0 || stockPosDone(zz, today()) {
		t.Fatalf("with the switch off: %d asked of Tally, %d sent", f.n(stockPosID), len(*got))
	}
	// a heartbeat answer that says stockPos: true switches it on; one that does not, off again
	stockPosSwitch(truthy(M{"stockPos": true}["stockPos"]))
	if !stockPosOn.Load() || stockPosRequest(zz, today(), 0, 0) == "" {
		t.Fatal("the cloud's stockPos: true does not switch it on")
	}
	stockPosSwitch(truthy(M{}["stockPos"]))
	if stockPosOn.Load() {
		t.Fatal("a heartbeat answer without stockPos leaves it on")
	}
}
