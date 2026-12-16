package main

// bridge 2.5.32 (next-fix-postfails; the owner, 16-Dec-2026: "check every held.. remove any problem.. find the ways and
// make every post to tally done"): Tally excepted the entries naming a master it does not have ("Ledger 'X' does not
// exist!") and made the rest of the request. Before, every entry of such a request was held "needs review" (166 bank
// lines of one client held for a renamed ledger, 83 of another for two ledgers). Now, when every exception is accounted
// for by the entries naming a master Tally said does not exist, the part is read back (2.5.20 P2): the entries found are
// in Tally; the others are parked exactly as 2.5.31's exception with no word (Tally holds them in its Import Exceptions,
// "Referenced master is missing", and a person may accept them there once the master is made): kept on this computer's
// record, their numbers held, Tally's words naming the master on them; never "refused, may go again" (the independent
// review: that could put a voucher into the books twice). An exception the named masters do not account for, a read
// back not answered, or fewer found than made: never judged (as before).
import (
	"net/http"
	"strconv"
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

// made 2 of 3, the third excepted for a ledger Tally lacks: the two in Tally; the third parked as 2.5.31's (Tally holds it
// in its Import Exceptions, "Referenced master is missing", and a person may accept it there once the ledger is made):
// never "refused, may go again", kept on this computer's record, so it is never sent a second time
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
	if r["ok"] == true || r["parked"] != true || r["refusedByTally"] == true || r["accepted"] != true || r["needsReview"] != true {
		t.Fatalf("ga2, excepted for the missing ledger: parked as 2.5.31's, never refused: %v", r)
	}
	if m := str(r["message"]); !strings.HasPrefix(m, "Tally's reply: created 2 of 3, exceptions 1: Ledger '"+r2532Ghost+"' does not exist!") || !strings.Contains(m, "Import Exceptions") {
		t.Fatalf("Tally's words naming the missing master: %q", m)
	}
	if le := arr(r["lineError"]); len(le) != 1 || str(le[0]) != "Ledger '"+r2532Ghost+"' does not exist!" {
		t.Fatalf("its line error: %v", r["lineError"])
	}
	if acceptedInfo("ga2") == nil {
		t.Fatal("an entry Tally may hold in its Import Exceptions left this computer's record (it could go into the books twice)")
	}
	// the ledger made in Tally, the retry: ga2 is not sent again (Tally's held copy is the one to settle)
	f.mu.Lock()
	f.importExcept = nil
	f.mu.Unlock()
	p = r15Job(t, "job-r2532-a2", r2532Batch("ga", today(), map[int]bool{2: true}))
	if r := r15Results(p)["ga2"]; r["ok"] == true || r["alreadySent"] != true || f.n("Import") != 1 {
		t.Fatalf("the retry sent it again: ga2 %v, %d imports", r, f.n("Import"))
	}
}

// nothing made: every entry excepted for the missing ledger: all parked, all kept on the record, none refused
func TestR2532MissingLedgerNoneMade(t *testing.T) {
	_ = r2532Stand(t, r2532Says)
	p := r15Job(t, "job-r2532-b", r2532Batch("gb", today(), map[int]bool{1: true, 2: true, 3: true}))
	for id, r := range r15Results(p) {
		if r["parked"] != true || r["refusedByTally"] == true || r["accepted"] != true || acceptedInfo(id) == nil {
			t.Fatalf("%s, excepted for the missing ledger: %v", id, r)
		}
	}
}

// the number the bridge gave an entry Tally excepted for a missing master is held, never given again: Tally may hold
// that entry, with that number, in its Import Exceptions
func TestR2532MissingLedgerNumberHeld(t *testing.T) {
	td := today()
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true`)
	f.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Manual"}, f.alter)
	f.mu.Lock()
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(string) string { return r2532Says }
	f.mu.Unlock()
	for _, n := range []int{3, 1} { // all 3 named (made 0), then 1 of 3 named (made 2)
		var vs []any
		for i := 1; i <= 3; i++ {
			id := "nh" + strconv.Itoa(n) + strconv.Itoa(i)
			party := fgParty
			if i == 2 || n == 3 {
				party = r2532Ghost
			}
			x := strings.Replace(finVoucher(id, party, "NH-"+id, td, "1.00"), "<VOUCHERNUMBER>NH-"+id+"</VOUCHERNUMBER>", "", 1)
			vs = append(vs, M{"id": id, "xml": x})
		}
		res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": vs})
		if err != nil {
			t.Fatal(err)
		}
		fl, _ := vnFilledRead()
		mine := obj(fl[companyKey(zz)])
		for _, x := range arr(res["results"]) {
			r := obj(x)
			id := str(r["id"])
			if r["ok"] == true {
				continue
			}
			if r["parked"] != true || r["numberGiven"] != true || str(r["vchNumber"]) == "" || obj(mine[id]) == nil || str(obj(mine[id])["no"]) != str(r["vchNumber"]) || acceptedInfo(id) == nil {
				t.Fatalf("%s: parked with its number held and on the record: %v (held %v)", id, r, mine[id])
			}
		}
	}
}

// the read back not answered: nothing is judged; every entry stays on the record, needs review, never parked or refused
func TestR2532ReadErrorNotJudged(t *testing.T) {
	f := newStandTally(t)
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(string) string { return r2532Says }
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id != "FinComTag" {
			return false
		}
		_, _ = w.Write([]byte("<ENVELOPE>not an answer"))
		return true
	}
	standBridge(t, f, `,"PostPaceOff":true`)
	p := r15Job(t, "job-r2532-e", r2532Batch("ge", today(), map[int]bool{2: true}))
	for id, r := range r15Results(p) {
		if r["needsReview"] != true || r["accepted"] != true || r["refusedByTally"] == true || r["parked"] == true || r["readBackNotFound"] == true || acceptedInfo(id) == nil {
			t.Fatalf("%s with no read back: %v", id, r)
		}
	}
}

// fewer found than Tally made: not judged (needs review, on the record, not parked)
func TestR2532FewerFoundNotJudged(t *testing.T) {
	f := newStandTally(t)
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(string) string { return r2532Says }
	f.storeNarr = func(n string) string { return strings.ReplaceAll(n, "TDSDesk:gf1", "changed") }
	standBridge(t, f, `,"PostPaceOff":true`)
	p := r15Job(t, "job-r2532-f", r2532Batch("gf", today(), map[int]bool{2: true}))
	r := r15Results(p)["gf2"]
	if r["needsReview"] != true || r["accepted"] != true || r["parked"] == true || r["refusedByTally"] == true || acceptedInfo("gf2") == nil {
		t.Fatalf("gf2 (2 made, 1 found): %v", r)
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
	// a name with an apostrophe in it is read whole (Tally's words as readImportResult gives them, unescaped)
	ob := []M{{"xml": "<LEDGERNAME>O&apos;Brien &amp; Co</LEDGERNAME>"}, {"xml": "<LEDGERNAME>O</LEDGERNAME>"}}
	if g := missingNamed(ob, []string{"Ledger 'O'Brien & Co' does not exist!"}); len(g) != 2 || !g[0] || g[1] {
		t.Fatalf("an apostrophe: %v", g)
	}
	// fail safe: a name that cannot be parsed, a name no entry carries, a line that is not a missing master: nothing named
	for _, said := range [][]string{{"Ledger 'A & B does not exist!"}, {"Ledger 'Nobody Here' does not exist!"},
		{"Ledger 'A & B' does not exist!", "Voucher totals do not match!"}, {"Ledger 'A & B' is wrong, Group 'C' does not exist!"}} {
		if g := missingNamed(items, said); g != nil {
			t.Fatalf("not parsed whole %q: %v", said, g)
		}
	}
	cc := missingNamed([]M{{"xml": "<COSTCENTREALLOCATIONS.LIST><NAME>Made Up E6</NAME>"}}, []string{"Cost Centre 'Made Up E6' does not exist!"})
	if len(cc) != 1 || !cc[0] {
		t.Fatalf("a cost centre: %v", cc)
	}
}

// the re-review (F1, F2): with exceptions, a number the bridge gave an entry not found in Tally is never given back,
// whatever Tally's words (or none): Tally may hold that entry, with that number, in its Import Exceptions, and a person
// may accept it there; only a gap in numbering can result
func r2532HeldCheck(t *testing.T, f *standTally, vs []any, want map[string]bool) {
	t.Helper()
	res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": vs})
	if err != nil {
		t.Fatal(err)
	}
	fl, _ := vnFilledRead()
	mine := obj(fl[companyKey(zz)])
	for _, x := range arr(res["results"]) {
		r := obj(x)
		id := str(r["id"])
		if r["ok"] == true {
			continue
		}
		if !want[id] {
			continue
		}
		if r["numberGiven"] != true || str(r["vchNumber"]) == "" || obj(mine[id]) == nil || str(obj(mine[id])["no"]) != str(r["vchNumber"]) {
			t.Fatalf("%s: its number held: %v (held %v)", id, r, mine[id])
		}
		delete(want, id)
	}
	if len(want) != 0 {
		t.Fatalf("not seen, or made: %v in %v", want, res)
	}
}

func r2532NumberStand(t *testing.T) *standTally {
	t.Helper()
	td := today()
	f := newStandTally(t)
	standBridge(t, f, `,"PostPaceOff":true`)
	f.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Manual"}, f.alter)
	return f
}

func r2532NoNumber(id, party string) M {
	x := strings.Replace(finVoucher(id, party, "NH-"+id, today(), "1.00"), "<VOUCHERNUMBER>NH-"+id+"</VOUCHERNUMBER>", "", 1)
	return M{"id": id, "xml": x}
}

// F1: A excepted for a missing ledger, B refused with other words ("Voucher totals do not match!"), C made: the words
// cannot be read whole as missing masters, yet A's number is held
func TestR2532MixedReplyNumberHeld(t *testing.T) {
	f := r2532NumberStand(t)
	f.mu.Lock()
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(string) string { return r2532Says }
	f.importSkip = func(x string) bool { return strings.Contains(x, "TDSDesk:mxB") }
	f.skipSays = func(string) string { return "Voucher totals do not match!" }
	f.mu.Unlock()
	r2532HeldCheck(t, f, []any{r2532NoNumber("mxA", r2532Ghost), r2532NoNumber("mxB", fgParty), r2532NoNumber("mxC", fgParty)}, map[string]bool{"mxA": true})
}

// a "does not exist" line whose name cannot be parsed: the number is held, both when Tally made none of the request
// and when it made part of it
func TestR2532UnparsedLineNumberHeld(t *testing.T) {
	f := r2532NumberStand(t)
	f.mu.Lock()
	f.importExcept = func(x string) bool { return strings.Contains(x, r2532Ghost) }
	f.exceptSays = func(string) string { return "Ledger &apos;" + r2532Ghost + " does not exist!" }
	f.mu.Unlock()
	r2532HeldCheck(t, f, []any{r2532NoNumber("uq1", r2532Ghost)}, map[string]bool{"uq1": true})
	r2532HeldCheck(t, f, []any{r2532NoNumber("up1", fgParty), r2532NoNumber("up2", r2532Ghost), r2532NoNumber("up3", fgParty)}, map[string]bool{"up2": true})
}
