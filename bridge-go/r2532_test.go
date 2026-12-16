package main

// bridge 2.5.32 (next-fix-postfails; the owner, 16-Dec-2026: "check every held.. remove any problem.. find the ways and
// make every post to tally done"): Tally excepted the entries naming a master it does not have ("Ledger 'X' does not
// exist!") and made the rest of the request. Before, every entry of such a request was held "needs review" (166 bank
// lines of one client held for a renamed ledger, 83 of another for two ledgers). Now, when every exception is accounted
// for by the entries naming a master Tally said does not exist, the part is read back as for an error (2.5.20 P2): the
// entries found are in Tally, the others were refused by Tally, off this computer's record, and may go again once the
// master is there. An exception the named masters do not account for is never judged (as before).
import (
	"strings"
	"testing"
)

const r2532Ghost = "Made Up Ghost Ledger"

func r2532Batch(prefix, date string, ghosts map[int]bool) []any {
	var o []any
	for i := 1; i <= 3; i++ {
		id := prefix + string(rune('0'+i))
		party := fgParty
		if ghosts[i] {
			party = r2532Ghost
		}
		o = append(o, M{"id": id, "xml": finVoucher(id, party, strings.ToUpper(prefix)+"-"+string(rune('0'+i)), date, "1.00")})
	}
	return o
}

func r2532Stand(t *testing.T, says string) *standTally {
	t.Helper()
	f := newStandTally(t)
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(x string) string { return says }
	standBridge(t, f, `,"PostPaceOff":true`)
	return f
}

const r2532Says = "Ledger &apos;" + r2532Ghost + "&apos; does not exist!"

// made 2 of 3, the third excepted for a ledger Tally lacks: the two in Tally, the third refused (may go again)
func TestR2532MissingLedgerExceptionJudged(t *testing.T) {
	f := r2532Stand(t, r2532Says)
	p := r15Job(t, "job-r2532-a", r2532Batch("ga", today(), map[int]bool{2: true}))
	rs := r15Results(p)
	for _, id := range []string{"ga1", "ga3"} {
		if r := rs[id]; r["ok"] != true || r["verified"] != true || r["needsReview"] == true || itemState(r, false) != "in_tally" {
			t.Fatalf("%s, made and found: %v", id, r)
		}
	}
	r := rs["ga2"]
	if r["ok"] != false || r["needsReview"] == true || r["refusedByTally"] != true || r["accepted"] != false || itemState(r, false) != "failed" {
		t.Fatalf("ga2, excepted for the missing ledger: %v", r)
	}
	if !strings.Contains(str(r["message"]), "Ledger '"+r2532Ghost+"' does not exist!") {
		t.Fatalf("Tally's words are kept: %q", r["message"])
	}
	if acceptedInfo("ga2") != nil {
		t.Fatal("an entry Tally refused stays on this computer's record (it could never go again)")
	}
	// the ledger made in Tally, the retry: only ga2 goes, and is made
	f.mu.Lock()
	f.importExcept = nil
	f.mu.Unlock()
	p = r15Job(t, "job-r2532-a2", r2532Batch("ga", today(), map[int]bool{2: true}))
	if r := r15Results(p)["ga2"]; r["ok"] != true || f.n("Import") != 2 {
		t.Fatalf("the retry: ga2 %v, %d imports", r, f.n("Import"))
	}
}

// nothing made: every entry excepted for the missing ledger: all refused, none held
func TestR2532MissingLedgerNoneMade(t *testing.T) {
	_ = r2532Stand(t, r2532Says)
	p := r15Job(t, "job-r2532-b", r2532Batch("gb", today(), map[int]bool{1: true, 2: true, 3: true}))
	for id, r := range r15Results(p) {
		if r["needsReview"] == true || r["refusedByTally"] != true || acceptedInfo(id) != nil {
			t.Fatalf("%s, excepted for the missing ledger: %v", id, r)
		}
	}
}

// an exception the named master does not account for (Tally named a ledger no entry of the request carries): as before
func TestR2532UnaccountedExceptionNotJudged(t *testing.T) {
	_ = r2532Stand(t, "Ledger &apos;Some Other Ledger&apos; does not exist!")
	p := r15Job(t, "job-r2532-c", r2532Batch("gc", today(), map[int]bool{2: true}))
	if r := r15Results(p)["gc2"]; r["needsReview"] != true || r["accepted"] != true || r["refusedByTally"] == true {
		t.Fatalf("gc2, an exception not accounted for: %v", r)
	}
}

// an exception with no words (Import Exceptions, 2.5.31's parked case): untouched by this
func TestR2532ParkedUntouched(t *testing.T) {
	_ = r2532Stand(t, "")
	p := r15Job(t, "job-r2532-d", r2532Batch("gd", today(), map[int]bool{2: true}))
	if r := r15Results(p)["gd2"]; r["refusedByTally"] == true || r["parked"] != true {
		t.Fatalf("gd2, parked with no words: %v", r)
	}
}

// the rule alone: which entries name a master Tally said does not exist
func TestR2532NamedMissing(t *testing.T) {
	items := []M{{"xml": "<LEDGERNAME>A &amp; B</LEDGERNAME>"}, {"xml": "<LEDGERNAME>C</LEDGERNAME>"}, {"xml": "<PARTYLEDGERNAME>a &amp; b</PARTYLEDGERNAME>"}}
	got := missingNamed(items, []string{"Ledger 'A & B' does not exist!"})
	if len(got) != 3 || !got[0] || got[1] || !got[2] {
		t.Fatalf("named: %v", got)
	}
	if g := missingNamed(items, []string{"Voucher totals do not match!"}); g != nil {
		t.Fatalf("no master named: %v", g)
	}
	cc := missingNamed([]M{{"xml": "<COSTCENTREALLOCATIONS.LIST><NAME>Made Up E6</NAME>"}}, []string{"Cost Centre 'Made Up E6' does not exist!"})
	if len(cc) != 1 || !cc[0] {
		t.Fatalf("a cost centre: %v", cc)
	}
}
