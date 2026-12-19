package main

// bridge 2.5.38 (next-post-autoheal): heal2538.go. Made-up names only.
//  1. a batch of three, one excepted for a ledger whose name in Tally carries a hidden line break (the held list has it
//     cleaned): the two made are In Tally with Tally's ids; the third is read again by its MasterID and sent again with
//     Tally's exact name, once, and is made; this computer's record holds it once, so a later posting never sends it again;
//  2. a ledger Tally no longer has (the read by MasterID gives none): not sent again, the words say so (FinCom's
//     create-ledger path makes it); at most healTries sends whatever Tally answers;
//  3. the daily look by FinCom tag: 50 entries needing review over a simulated day, on 3 dates of one company and 1 date
//     of another: one FinComTag a company and date, never more that day (the same checks asked again: nothing asked);
//     found is "found" with Tally's id (an entry of an earlier financial year too); not there is "notseen" in the words
//     migration 258 reads; at most tagLooksPerDay new looks a company a day; none while a person types in Tally.
import (
	"errors"
	"strings"
	"testing"
)

const healGhost = "Made Up Hidden Ledger"

func healStand(t *testing.T) *standTally {
	t.Helper()
	f := newStandTally(t)
	// Tally holds the ledger as "Made Up Hidden Ledger\r\n": the cleaned name is excepted, the exact one is made
	f.importExcept = func(x string) bool { return strings.Contains(x, healGhost) && !strings.Contains(x, healGhost+"&#13;&#10;") }
	f.exceptSays = func(x string) string { return "Ledger &apos;" + healGhost + "&apos; does not exist!" }
	standBridge(t, f, `,"PostPaceOff":true`)
	dir, err := companyDir(zz)
	if err != nil {
		t.Fatal(err)
	}
	saveLedList(dir, map[string]ledRow{"g-hidden": {guid: "g-hidden", mid: 2288, alter: 2288, name: healGhost, parent: "Sundry Debtors"}})
	return f
}

func healBatch(prefix string) []any {
	var o []any
	for i := 1; i <= 3; i++ {
		id := prefix + string(rune('0'+i))
		party := fgParty
		if i == 2 {
			party = healGhost
		}
		o = append(o, M{"id": id, "xml": finVoucher(id, party, strings.ToUpper(prefix)+"-"+string(rune('0'+i)), today(), "1.00")})
	}
	return o
}

func TestR2538HiddenLedgerReadAgainAndSent(t *testing.T) {
	f := healStand(t)
	reads := 0
	old := healReadFn
	t.Cleanup(func() { healReadFn = old })
	healReadFn = func(company string, port int, mid int64) ([]ledRow, error) {
		reads++
		if mid != 2288 {
			t.Errorf("read by MasterID %d, want 2288", mid)
		}
		ans := strings.Replace(exLedAnswer([][3]string{{"g-hidden", healGhost + "&#13;&#10;", ""}}), "<MASTERID>5</MASTERID>", "<MASTERID>2288</MASTERID>", 1)
		rows, _ := ledRowsOf(ans)
		exactNoteLedgers(company, ans, rows)
		return rows, nil
	}
	p := r15Job(t, "job-r2538-a", healBatch("ha"))
	rs := r15Results(p)
	for _, id := range []string{"ha1", "ha3"} {
		if r := rs[id]; r["ok"] != true || str(r["masterId"]) == "" || itemState(r, false) != "in_tally" {
			t.Fatalf("%s, made: In Tally with Tally's id: %v", id, r)
		}
	}
	r := rs["ha2"]
	if r["ok"] != true || toInt(r["healed"]) != 1 || !strings.Contains(str(r["message"]), "exact ledger name") {
		t.Fatalf("ha2: read again and sent with Tally's exact name, made: %v", r)
	}
	if reads != 1 || f.n("Import") != 2 {
		t.Fatalf("one read of the ledger, two imports (the batch, the one entry again): %d reads, %d imports", reads, f.n("Import"))
	}
	if b := f.bodiesOf("Import"); !strings.Contains(b[1], healGhost+"&#13;&#10;") || strings.Count(b[1], "<VOUCHER ") != 1 {
		t.Fatalf("the second import: the one entry, with Tally's exact name: %s", cut(b[1], 300))
	}
	// never twice: a later posting of the same three sends nothing
	p = r15Job(t, "job-r2538-a2", healBatch("ha"))
	for id, r := range r15Results(p) {
		if r["ok"] == true && r["alreadySent"] != true {
			t.Fatalf("%s sent again by a later posting: %v", id, r)
		}
	}
	if f.n("Import") != 2 {
		t.Fatalf("a later posting reached Tally: %d imports", f.n("Import"))
	}
}

func TestR2538LedgerGoneNotSent(t *testing.T) {
	f := healStand(t)
	old := healReadFn
	t.Cleanup(func() { healReadFn = old })
	healReadFn = func(string, int, int64) ([]ledRow, error) { return nil, nil } // Tally has no ledger of that id now
	r := r15Results(r15Job(t, "job-r2538-b", healBatch("hb")))["hb2"]
	if r["ok"] == true || !strings.Contains(str(r["message"]), "does not have ledger '"+healGhost+"' any more") || f.n("Import") != 1 {
		t.Fatalf("a ledger gone from Tally: said, not sent again: %v (%d imports)", r, f.n("Import"))
	}
	if acceptedInfo("hb2") == nil {
		t.Fatal("an entry Tally holds in its Import Exceptions left this computer's record")
	}
}

func TestR2538AtMostTwoSends(t *testing.T) {
	f := healStand(t)
	f.importExcept = func(x string) bool { return strings.Contains(x, healGhost) } // Tally excepts it whatever the name
	old := healReadFn
	t.Cleanup(func() { healReadFn = old })
	healReadFn = func(company string, port int, mid int64) ([]ledRow, error) {
		ans := strings.Replace(exLedAnswer([][3]string{{"g-hidden", healGhost + "&#13;&#10;", ""}}), "<MASTERID>5</MASTERID>", "<MASTERID>2288</MASTERID>", 1)
		rows, _ := ledRowsOf(ans)
		exactNoteLedgers(company, ans, rows)
		return rows, nil
	}
	r := r15Results(r15Job(t, "job-r2538-c", healBatch("hc")))["hc2"]
	if n := f.n("Import"); n > 1+healTries || r["ok"] == true {
		t.Fatalf("at most %d sends again: %d imports; %v", healTries, n-1, r)
	}
}

// --- 3. the daily look by FinCom tag
func TestR2538TagLookOncePerCompanyDate(t *testing.T) {
	oldL, oldD := tagLookFn, tagToday
	t.Cleanup(func() { tagLookFn, tagToday = oldL, oldD })
	day := "20261219"
	tagToday = func() string { return day }
	asks := map[string]int{}
	tagLookFn = func(port int, company, date string) ([]vchKey, error) {
		asks[company+"|"+date]++
		if date == "20260208" { // an earlier financial year: Tally's company holds it, the look answers it as any date
			return []vchKey{{date: date, narration: "Receipt | TDSDesk:old-1", masterID: "2290", number: "R-9", vtype: "Receipt"}}, nil
		}
		return nil, nil
	}
	dates := []string{"20261201", "20261202", "20260208"}
	ask := func() {
		for i := 0; i < 50; i++ {
			co, d := "Made Up Co A", dates[i%3]
			if i%10 == 9 {
				co, d = "Made Up Co B", "20261203"
			}
			if _, err, _, budget := tagLookDay(0, co, d); err != nil || budget {
				t.Fatalf("look %d: %v %v", i, err, budget)
			}
		}
	}
	for turn := 0; turn < 24; turn++ { // a turn an hour for the day: the same 50 asked again each turn
		ask()
	}
	total := 0
	for k, n := range asks {
		total += n
		if n != 1 {
			t.Fatalf("%s asked %d times in a day", k, n)
		}
	}
	if total != 4 {
		t.Fatalf("one look a company and date: %d looks for 50 entries over a day (%v)", total, asks)
	}
	keys, _, asked, _ := tagLookDay(0, "Made Up Co A", "20260208")
	if asked || len(keys) != 1 || !hasTag(keys[0].narration, "TDSDesk:old-1") {
		t.Fatalf("an earlier year's entry found by its mark, from the day's answer: %v %v", keys, asked)
	}
	// the next day: asked again, once
	day = "20261220"
	ask()
	if asks["Made Up Co A|20261201"] != 2 || len(asks) != 4 {
		t.Fatalf("the next day: once more each (%v)", asks)
	}
	// the day's bound: at most tagLooksPerDay new dates a company
	day = "20261221"
	used := 0
	for i := 1; i <= 20; i++ {
		_, _, asked, budget := tagLookDay(0, "Made Up Co C", "202611"+string(rune('0'+i/10))+string(rune('0'+i%10)))
		if asked {
			used++
		}
		if i > tagLooksPerDay && !budget {
			t.Fatalf("look %d of one company in a day not bounded", i)
		}
	}
	if used != tagLooksPerDay {
		t.Fatalf("%d looks, want %d", used, tagLooksPerDay)
	}
	// a failed look is not kept (asked again next time, within the bound)
	day = "20261222"
	tagLookFn = func(int, string, string) ([]vchKey, error) { return nil, errors.New("made-up: Tally busy") }
	if _, err, asked, _ := tagLookDay(0, "Made Up Co A", "20261201"); err == nil || !asked {
		t.Fatal("a failed look said so")
	}
	if _, _, asked, _ := tagLookDay(0, "Made Up Co A", "20261201"); !asked {
		t.Fatal("a failed look is asked again")
	}
}

// the check's words: not there by the tag look is "notseen" with the words migration 258 reads; found is "found"
func TestR2538CheckWords(t *testing.T) {
	rep := tagNotSeen(M{"kind": "post_check"}, "Made Up Co", "20260208", "TDSDesk:zz-1")
	if rep["result"] != "notseen" || !strings.HasPrefix(str(rep["words"]), tagAbsentWords) {
		t.Fatalf("%v", rep)
	}
	if !strings.HasPrefix(str(rep["words"]), "Not in Tally by its FinCom mark:") {
		t.Fatal("migration 258 reads these exact words")
	}
}

// no check asks Tally while a person types in Tally
func TestR2538ChecksWaitForTyping(t *testing.T) {
	old := checkTypingFn
	t.Cleanup(func() { checkTypingFn = old })
	checkTypingFn = func() bool { return true }
	oldL := tagLookFn
	t.Cleanup(func() { tagLookFn = oldL })
	tagLookFn = func(int, string, string) ([]vchKey, error) { t.Fatal("Tally asked while a person types"); return nil, nil }
	if runPostChecks([]any{M{"check": 1, "job": "j", "entry": "e", "company": "Made Up Co", "xml": "<VOUCHER/>"}}) {
		t.Fatal("nothing handed back")
	}
}
