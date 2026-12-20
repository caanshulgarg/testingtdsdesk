package main

// 2.5.31 (the owner's decision of 16-Dec-2026: "make adjustment in our system to allow any kind of entry"; the
// independent review of 2.5.31): a voucher FinCom sends without a number goes with the next number of its type only when
// Tally numbers that type by hand (Manual), FinCom did not leave numbering to Tally, this computer's copy is current and
// the number is certain (vchno2531.go); the payroll shape takes an optional VOUCHERNUMBER where Tally's export puts it;
// an import Tally sets aside with no word is marked parked. Made-up data only.

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestR2531NextVchNoPatterns(t *testing.T) {
	e := func(d, no string) vnEnt { return vnEnt{"t", d, no, 0} }
	cases := []struct {
		seen []vnEnt
		want string // "" : not numbered
	}{
		{[]vnEnt{e("20261201", "9"), e("20261202", "11"), e("20261203", "10")}, "12"},
		{[]vnEnt{e("20261201", "PAY/0098"), e("20261202", "PAY/0099")}, "PAY/0100"},
		{[]vnEnt{e("20261201", "IX2500636"), e("20261202", "IX2500637")}, "IX2500638"},
		{nil, "1"},
		{[]vnEnt{e("20261201", "ABC")}, ""},
		{[]vnEnt{e("20261201", "A-7/26")}, "A-8/26"}, // alone: 26 is FY 2026-27's year
		{[]vnEnt{e("20261201", "A-7/26"), e("20261202", "A-8/26")}, "A-9/26"},          // the run that changes
		{[]vnEnt{e("20261201", "001/26-27"), e("20261202", "002/26-27")}, "003/26-27"}, // never the year pair
		{[]vnEnt{e("20261201", "001/26-27")}, "002/26-27"},
		{[]vnEnt{e("20261201", "SAL/2627/0007")}, "SAL/2627/0008"},
		{[]vnEnt{e("20261201", "INV-2026-41")}, "INV-2026-42"},
		{[]vnEnt{e("20261201", "0009")}, "0010"},
		{[]vnEnt{e("20261201", "INV#12")}, "INV#13"},
		{[]vnEnt{e("20261201", "12A"), e("20261202", "12B")}, ""},   // a letter serial: unsure
		{[]vnEnt{e("20261201", "5/77"), e("20261202", "6/78")}, ""}, // two runs change: unsure
		{[]vnEnt{e("20261201", "3-41")}, ""},                        // two runs, neither a year: unsure
		{[]vnEnt{e("20261201", "123456789012345678901")}, ""},       // 21 digits
		// the re-review: a serial that looks like a year is never skipped for a constant run, and a 4-digit run is a
		// year only as the voucher's own (2026, 2027, 2627)
		{[]vnEnt{e("20261201", "PV1-25"), e("20261202", "PV1-26")}, ""}, // only a year-looking run changes: unsure
		{[]vnEnt{e("20261201", "B2/1212"), e("20261202", "B2/1213")}, "B2/1214"},
		{[]vnEnt{e("20261201", "INV/0505/03"), e("20261202", "INV/0506/03")}, "INV/0507/03"},
		{[]vnEnt{e("20261201", "S/2627/9")}, "S/2627/10"},
	}
	for _, c := range cases {
		got, why := nextVchNo(append([]vnEnt{}, c.seen...), "26", "27", map[string]bool{})
		if got != c.want || (got == "" && why == "") {
			t.Errorf("%v: %q (%s), want %q", c.seen, got, why, c.want)
		}
	}
	if got, _ := nextVchNo([]vnEnt{e("20261201", "11")}, "26", "27", map[string]bool{"12": true, "13": true}); got != "14" {
		t.Fatalf("a number seen is never used again: %q", got)
	}
}

func vnCopy(t *testing.T, days map[string]string) {
	t.Helper()
	dir := syncFolder(zz)
	_ = os.MkdirAll(filepath.Join(dir, "days"), 0o755)
	for d, x := range days {
		if err := os.WriteFile(filepath.Join(dir, "days", d+".xml"), []byte(x), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func vnHead(vt, date, no string, alter int) string {
	n := ""
	if no != "" {
		n = "<VOUCHERNUMBER>" + no + "</VOUCHERNUMBER>"
	}
	return `<VOUCHER VCHTYPE="` + vt + `"><DATE>` + date + `</DATE><VOUCHERTYPENAME>` + vt + `</VOUCHERTYPENAME>` + n + `<ALTERID> ` + strconv.Itoa(alter) + `</ALTERID></VOUCHER>`
}

func vnVoucher(vt, id, no string) string {
	n := ""
	if no != "" {
		n = "<VOUCHERNUMBER>" + no + "</VOUCHERNUMBER>\n"
	}
	return `<VOUCHER VCHTYPE="` + vt + `" ACTION="Create" OBJVIEW="Accounting Voucher View">` + "\n<DATE>20261216</DATE>\n<EFFECTIVEDATE>20261216</EFFECTIVEDATE>\n<VOUCHERTYPENAME>" + vt + "</VOUCHERTYPENAME>\n" + n +
		"<PARTYLEDGERNAME>Bank Made Up</PARTYLEDGERNAME>\n<NARRATION>made up | TDSDesk:" + id + "</NARRATION>\n</VOUCHER>\n"
}

// the company kept here, its day book read just now, its voucher types' numbering methods as the masters read gave them
func vnKept(t *testing.T, from string, methods map[string]string) { vnKeptAt(t, from, methods, 10) }

func vnKeptAt(t *testing.T, from string, methods map[string]string, readAlter int64) {
	t.Helper()
	dir := syncFolder(zz)
	_ = os.MkdirAll(filepath.Join(dir, "days"), 0o755)
	saveKeepState(dir, M{"company": zz, "from": from, "next": from, "slice": 31, "phase": "live", "months": M{}, "skipped": []any{}, "roundAt": nowS(), "readAt": nowS(), "readAlter": readAlter})
	var rows []any
	for n, m := range methods {
		rows = append(rows, []any{"g-" + n, 1, 1, n, n, m})
	}
	vnTypesNote(zz, rows)
}

func TestR2531FillVchNumbers(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKept(t, "20260401", map[string]string{"Payment": "Manual", "Receipt": "Manual", "Payroll": "Manual", "Journal": "Automatic", "Contra": "Automatic (Manual Override)"})
	vnCopy(t, map[string]string{
		"20260320": "<ENVELOPE>" + vnHead("Payment", "20260320", "PAY/0500", 2) + "</ENVELOPE>", // last year's: not counted
		"20261201": "<ENVELOPE>" + vnHead("Payment", "20261201", "PAY/0098", 5) + "</ENVELOPE>",
		"20261210": "<ENVELOPE>" + vnHead("Payment", "20261210", "PAY/0099", 9) + vnHead("Payroll", "20261130", "IX2500637", 10) + "</ENVELOPE>",
	})
	pr := strings.Replace(payrollFixture(t), "<DATE>20261031</DATE>\n<EFFECTIVEDATE>20261031</EFFECTIVEDATE>", "<DATE>20261216</DATE>\n<EFFECTIVEDATE>20261216</EFFECTIVEDATE>", 1)
	items := []M{
		{"id": "p1", "xml": vnVoucher("Payment", "p1", "")},
		{"id": "p2", "xml": vnVoucher("Payment", "p2", "")},
		{"id": "p3", "xml": vnVoucher("Payment", "p3", "MINE/7")},
		{"id": "r1", "xml": vnVoucher("Receipt", "r1", "")},
		{"id": "pr", "xml": pr},
		{"id": "alt", "xml": strings.Replace(vnVoucher("Payment", "alt", ""), `ACTION="Create"`, `ACTION = 'Alter'`, 1)},
		{"id": "j1", "xml": vnVoucher("Journal", "j1", "")},
		{"id": "c1", "xml": vnVoucher("Contra", "c1", "")},
		{"id": "nn", "xml": vnVoucher("Payment", "nn", ""), "noNumber": true},
		{"id": "e1", "xml": strings.Replace(vnVoucher("Payment", "e1", ""), "<PARTYLEDGERNAME>", "<VOUCHERNUMBER/>\n<PARTYLEDGERNAME>", 1)},
		{"id": "u1", "xml": vnVoucher("Sales", "u1", "")},
	}
	out, given, why := fillVchNumbers(zz, items, 10, true)
	want := map[string]string{"p1": "PAY/0100", "p2": "PAY/0101", "e1": "PAY/0102", "r1": "1", "pr": "IX2500638"}
	for id, n := range want {
		if given[id].no != n {
			t.Errorf("%s: %q, want %q (%s)", id, given[id].no, n, why[id])
		}
	}
	for _, id := range []string{"p3", "alt", "j1", "c1", "nn", "u1"} {
		if _, ok := given[id]; ok {
			t.Errorf("%s numbered", id)
		}
	}
	if !strings.Contains(why["u1"], "not known on this computer yet") || why["j1"] != "" || why["nn"] != "" {
		t.Fatalf("the reasons: %v", why)
	}
	if str(out[2]["xml"]) != str(items[2]["xml"]) || strings.Contains(str(out[5]["xml"]), "VOUCHERNUMBER") || strings.Contains(str(items[0]["xml"]), "VOUCHERNUMBER") {
		t.Fatal("FinCom's number, an Alter, or FinCom's own XML changed")
	}
	if x := str(out[9]["xml"]); strings.Count(x, "VOUCHERNUMBER") != 2 || !strings.Contains(x, "<VOUCHERNUMBER>PAY/0102</VOUCHERNUMBER>\n<PARTYLEDGERNAME>") {
		t.Fatalf("the empty number filled in its place: %s", x)
	}
	if !strings.Contains(str(out[0]["xml"]), "<VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>\n<VOUCHERNUMBER>PAY/0100</VOUCHERNUMBER>\n<PARTYLEDGERNAME>") {
		t.Fatalf("the number's place: %s", str(out[0]["xml"]))
	}
	px := str(out[4]["xml"])
	if !strings.Contains(px, "</PARTYLEDGERNAME>\n<VOUCHERNUMBER>IX2500638</VOUCHERNUMBER>\n<PERSISTEDVIEW>") || payrollVoucherShape(px) != "" || checkAllowed(payrollEnv(px)) != nil {
		t.Fatalf("the payroll voucher with its number: %q\n%s", payrollVoucherShape(px), px)
	}
	if checkAllowed(importEnvelope("Vouchers", zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+str(out[0]["xml"])+"</TALLYMESSAGE>")) != nil {
		t.Fatal("a voucher with the number given is refused")
	}
	// while out with a request, a number is never given twice
	_, g2, _ := fillVchNumbers(zz, []M{{"id": "p4", "xml": vnVoucher("Payment", "p4", "")}}, 10, true)
	if g2["p4"].no != "PAY/0103" {
		t.Fatalf("while the first request is out: %v", g2)
	}
	vnSettle(zz, g2, map[string]string{}, nil) // refused or set aside: given back
	// Tally made p1, p2, e1, pr; r1 was refused: its number given back
	vnSettle(zz, given, map[string]string{"p1": "PAY/0100", "p2": "PAY/0101", "e1": "PAY/0102", "pr": "IX2500638"}, nil)
	_, g3, _ := fillVchNumbers(zz, []M{{"id": "p5", "xml": vnVoucher("Payment", "p5", "")}, {"id": "r2", "xml": vnVoucher("Receipt", "r2", "")},
		{"id": "p1", "xml": vnVoucher("Payment", "p1", "")}}, 10, true)
	if g3["p5"].no != "PAY/0103" || g3["r2"].no != "1" || g3["p1"].no != "PAY/0100" {
		t.Fatalf("after Tally answered: %v (p5 the next after those kept, r1's 1 given back, p1 sent again: its own)", g3)
	}
	vnSettle(zz, g3, map[string]string{}, map[string]bool{"p5": true}) // p5: Tally said PAY/0103 already exists
	if _, g5, _ := fillVchNumbers(zz, []M{{"id": "p7", "xml": vnVoucher("Payment", "p7", "")}}, 10, true); g5["p7"].no != "PAY/0104" {
		t.Fatalf("a number Tally said exists is never given again: %v", g5)
	} else {
		vnSettle(zz, g5, map[string]string{}, nil)
	}
	// Tally changed meanwhile (its counter above what the copy accounts for): not numbered
	if _, g6, w6 := fillVchNumbers(zz, []M{{"id": "p8", "xml": vnVoucher("Payment", "p8", "")}}, 11, true); len(g6) != 0 || !strings.Contains(w6["p8"], "has not read yet") {
		t.Fatalf("a change in Tally the copy has not read: %v %v", g6, w6)
	}
	if _, g7, w7 := fillVchNumbers(zz, []M{{"id": "p8", "xml": vnVoucher("Payment", "p8", "")}}, 0, false); len(g7) != 0 || !strings.Contains(w7["p8"], "not known") {
		t.Fatalf("Tally's counter not known: %v %v", g7, w7)
	}
	// the record unreadable: nothing numbered, never started over
	_ = os.WriteFile(vnFilledFile(), []byte("{not json"), 0o644)
	if _, g4, w4 := fillVchNumbers(zz, []M{{"id": "p6", "xml": vnVoucher("Payment", "p6", "")}}, 10, true); len(g4) != 0 || !strings.Contains(w4["p6"], "cannot be read") {
		t.Fatalf("an unreadable record: %v %v", g4, w4)
	}
	if logLines("entry p2 (Payment, 20261216) sent with voucher number PAY/0101") != 1 || logLines("sent without a voucher number") < 2 {
		t.Fatalf("the log:\n%s", readText(logFile()))
	}
}

// B2: no copy, a copy older than its last read, entries of the type with no number, a year the copy does not cover
func TestR2531NoNumberWithoutACurrentCopy(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	one := func(vt string) (vnGiven, string) {
		_, g, w := fillVchNumbers(zz, []M{{"id": "x1", "xml": vnVoucher(vt, "x1", "")}}, 0, true)
		vnSettle(zz, g, map[string]string{}, nil)
		return g["x1"], w["x1"]
	}
	vnTypesNote(zz, []any{[]any{"g", 1, 1, "Payment", "Payment", "Manual"}, []any{"g2", 2, 2, "Receipt", "Receipt", "Manual"}})
	if g, w := one("Payment"); g.no != "" || !strings.Contains(w, "keeps no copy") {
		t.Fatalf("no copy: %v %q", g, w)
	}
	vnKept(t, "20260401", map[string]string{"Payment": "Manual", "Receipt": "Manual"})
	dir := syncFolder(zz)
	st := readKeepState(dir)
	st["roundAt"] = time.Now().Add(-2 * time.Hour).Format("2006-01-02T15:04:05")
	saveKeepState(dir, st)
	if g, w := one("Payment"); g.no != "" || !strings.Contains(w, "older than its last read") {
		t.Fatalf("a stale copy: %v %q", g, w)
	}
	vnKept(t, "20260401", map[string]string{"Payment": "Manual", "Receipt": "Manual"})
	vnCopy(t, map[string]string{"20261201": "<ENVELOPE>" + vnHead("Payment", "20261201", "", 3) + "</ENVELOPE>"})
	if g, w := one("Payment"); g.no != "" || !strings.Contains(w, "none with a number") {
		t.Fatalf("entries with no number: %v %q", g, w)
	}
	vnKept(t, "20261101", map[string]string{"Payment": "Manual", "Receipt": "Manual"})
	if g, w := one("Receipt"); g.no != "" || !strings.Contains(w, "does not cover the whole financial year") {
		t.Fatalf("a copy from November: %v %q", g, w)
	}
}

// the payroll voucher's optional VOUCHERNUMBER: where Tally's export puts it, plain text of 1 to 50 letters
func TestR2531PayrollShapeNumber(t *testing.T) {
	x := payrollFixture(t)
	if !strings.HasSuffix(x, "\n") {
		x += "\n"
	}
	at := func(no string) string {
		return strings.Replace(x, "</PARTYLEDGERNAME>\n", "</PARTYLEDGERNAME>\n<VOUCHERNUMBER>"+no+"</VOUCHERNUMBER>\n", 1)
	}
	for _, no := range []string{"1", "PAY/0100", "SAL &amp; WAGES-12", strings.Repeat("9", 50)} {
		if why := payrollVoucherShape(at(no)); why != "" || checkAllowed(payrollEnv(at(no))) != nil {
			t.Errorf("%q refused: %s", no, why)
		}
	}
	for name, v := range map[string]string{
		"empty":                   at(""),
		"blank":                   at("  "),
		"51 letters":              at(strings.Repeat("9", 51)),
		"a line break":            at("1&#10;2"),
		"a raw line break":        at("1\n2"),
		"markup":                  at("<B>1</B>"),
		"twice":                   strings.Replace(at("1"), "<VOUCHERNUMBER>1</VOUCHERNUMBER>\n", "<VOUCHERNUMBER>1</VOUCHERNUMBER>\n<VOUCHERNUMBER>2</VOUCHERNUMBER>\n", 1),
		"after the narration too": strings.Replace(x, "</NARRATION>\n", "</NARRATION>\n<VOUCHERNUMBER>1</VOUCHERNUMBER>\n", 1),
	} {
		if payrollVoucherShape(v) == "" {
			t.Errorf("%s: taken", name)
		}
	}
}

// through the posting itself: the number reaches Tally and comes back in the result; one Tally sets aside is parked
// (only once the read back did not find it) and keeps its number held (2.5.32: Tally may hold it with that number)
func TestR2531PostGivesNumberAndParked(t *testing.T) {
	td := today()
	f := newStandTally(t)
	standBridge(t, f, "")
	f.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00") // read by the copy: its change number 1
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Manual"}, f.alter)
	x := strings.Replace(finVoucher("vn1", fgParty, "EV-1", td, "3.00"), "<VOUCHERNUMBER>EV-1</VOUCHERNUMBER>", "", 1)
	r := postOne(t, "vn1", x)
	if r["ok"] != true || str(r["vchNumber"]) != "1" || r["numberGiven"] != true {
		t.Fatalf("the posting: %v", r)
	}
	if b := bodiesSince(f, 0, "Import"); len(b) != 1 || !strings.Contains(b[0], "<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>1</VOUCHERNUMBER><REFERENCE>") {
		t.Fatalf("what Tally got: %v", b)
	}
	r = postOne(t, "vn2", finVoucher("vn2", fgParty, "EV-2", td, "4.00"))
	if r["ok"] != true || r["numberGiven"] == true {
		t.Fatalf("a number FinCom sent: %v", r)
	}
	f.mu.Lock()
	f.importExcept = func(string) bool { return true }
	f.mu.Unlock()
	r = postOne(t, "vn3", strings.Replace(finVoucher("vn3", fgParty, "EV-3", td, "5.00"), "<VOUCHERNUMBER>EV-3</VOUCHERNUMBER>", "", 1))
	if r["ok"] == true || r["parked"] != true || str(r["vchNumber"]) != "2" || r["numberGiven"] != true || !strings.Contains(str(r["message"]), "exceptions 1") {
		t.Fatalf("set aside by Tally: %v", r)
	}
	// 2.5.32 (the re-review, F2): Tally may hold vn3 in its Import Exceptions with number 2: held, never given back
	if fl, _ := vnFilledRead(); str(obj(obj(fl[companyKey(zz)])["vn3"])["no"]) != "2" || obj(obj(fl[companyKey(zz)])["vn1"]) == nil {
		t.Fatalf("the numbers kept: %v", fl)
	}
	if rr := readImportResult("<RESPONSE><CREATED>0</CREATED><EXCEPTIONS>1</EXCEPTIONS></RESPONSE>"); !strings.Contains(str(rr["message"]), "Import Exceptions") || !strings.HasPrefix(str(rr["message"]), "Tally reported an exception") {
		t.Fatalf("the words: %v", rr["message"])
	}
	// FinCom leaves numbering to Tally for the company (noNumber): sent as it is
	f.mu.Lock()
	f.importExcept = nil
	f.mu.Unlock()
	res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": []any{M{"id": "vn4", "noNumber": true, "xml": strings.Replace(finVoucher("vn4", fgParty, "EV-4", td, "6.00"), "<VOUCHERNUMBER>EV-4</VOUCHERNUMBER>", "", 1)}}})
	if err != nil || obj(arr(res["results"])[0])["numberGiven"] == true || strings.Contains(bodiesSince(f, 0, "Import")[3], "<VOUCHERNUMBER>") {
		t.Fatalf("left to Tally: %v %v", res, err)
	}
}

// the re-review (B2): a number goes back only when Tally made nothing of the request, refused the entry, or a read back
// ran and did not find it; a part not read back (the read back off: 2.5.40 cuts every part at readBackMaxDays dates) keeps every number held
func TestR2531NumbersHeldWhenNotReadBack(t *testing.T) {
	td := today()
	f := newStandTally(t)
	standBridge(t, f, `,"PostBatchBills":50`)
	f.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00") // read by the copy: its change number 1
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Manual"}, f.alter)
	noReadBack(t) // 2.5.40: a part is cut at readBackMaxDays dates (always read back); off here for a part not read back
	var vs []any
	for i := 0; i < 11; i++ {
		d := addDays(td, -i)
		if fyStartOf(d) != fyStartOf(td) {
			t.Skip("too near the year's start for this made-up batch")
		}
		id := "hb" + strconv.Itoa(i)
		vs = append(vs, M{"id": id, "xml": strings.Replace(finVoucher(id, fgParty, "HB-"+strconv.Itoa(i), d, "1.00"), "<VOUCHERNUMBER>HB-"+strconv.Itoa(i)+"</VOUCHERNUMBER>", "", 1)})
	}
	f.mu.Lock()
	f.importExcept = func(x string) bool { return strings.Contains(x, "TDSDesk:hb0<") || strings.Contains(x, "TDSDesk:hb0 ") }
	f.mu.Unlock()
	res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": vs})
	if err != nil {
		t.Fatal(err)
	}
	fl, _ := vnFilledRead()
	mine := obj(fl[companyKey(zz)])
	if r0 := obj(arr(res["results"])[0]); r0["parked"] != true || !strings.Contains(str(r0["message"]), "created 10 of 11") {
		t.Fatalf("hb0 set aside in a request of 11 (not read back): %v", r0)
	}
	for _, x := range arr(res["results"]) {
		r := obj(x)
		if str(r["vchNumber"]) == "" || obj(mine[str(r["id"])]) == nil {
			t.Fatalf("%s: its number not held though Tally may have made it (not read back): %v", str(r["id"]), r)
		}
	}
	// a voucher type altered by a posting: its numbering method is read again with the masters
	_, _ = invokeImport(M{"company": zz, "guid": "co-guid-1", "masters": []any{M{"id": "vt1", "xml": `<VOUCHERTYPE NAME="Journal" ACTION="Alter"><NAME>Journal</NAME><NUMBERINGMETHOD>Automatic</NUMBERINGMETHOD></VOUCHERTYPE>`}}})
	if e := obj(readObjFile(vnTypesFile(zz))[vnTypeKey("Journal")]); str(e["method"]) != "" { // 2.5.34: its MasterID kept, no method
		t.Fatal("the altered voucher type's numbering method still kept")
	}
}

// the re-check of 8c6d155c6: the copy accounts only for its last completed read (readAlter) and this computer's own
// postings since; never the highest AlterID in the copy (FinCom's own entries are put in it with their read-back AlterID)
func TestR2531AccountedOnlyByReadAlter(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKeptAt(t, "20260401", map[string]string{"Payment": "Manual"}, 100)
	// read up to 100; a Payment typed in Tally gets 101 (not read); FinCom's own posting, put in the copy, carries 102
	vnCopy(t, map[string]string{"20261210": "<ENVELOPE>" + vnHead("Payment", "20261210", "PAY/0050", 90) + vnHead("Payment", "20261211", "PAY/0052", 102) + "</ENVELOPE>"})
	one := func(id string, pre int64) (vnGiven, string) {
		_, g, w := fillVchNumbers(zz, []M{{"id": id, "xml": vnVoucher("Payment", id, "")}}, pre, true)
		vnSettle(zz, g, map[string]string{}, nil)
		return g[id], w[id]
	}
	if g, w := one("q1", 102); g.no != "" || !strings.Contains(w, "has not read yet") {
		t.Fatalf("Tally at 102, the copy read to 100 (102 is FinCom's own entry put in the copy): %v %q", g, w)
	}
	vnOwnPosted(zz, 105, 1) // a posting that did not start from what the copy accounts for: not counted
	if g, _ := one("q2", 102); g.no != "" {
		t.Fatalf("an own posting from 105 counted: %v", g)
	}
	vnOwnPosted(zz, 100, 2) // own postings right after the read: 101, 102 are FinCom's
	if g, w := one("q3", 102); g.no != "PAY/0053" {
		t.Fatalf("after own postings from the read's 100: %v %q", g, w)
	}
	// a copy with no completed read's change number: nothing numbered
	st := readKeepState(syncFolder(zz))
	delete(st, "readAlter")
	st["roundAlter"] = 500
	saveKeepState(syncFolder(zz), st)
	if g, w := one("q4", 1); g.no != "" || !strings.Contains(w, "no change number of a completed read") {
		t.Fatalf("no readAlter (a round still going): %v %q", g, w)
	}
}

// a number given back for an entry sent again keeps the record kept before for it
func TestR2531GiveBackKeepsEarlierRecord(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKept(t, "20260401", map[string]string{"Payment": "Manual"})
	_, g, _ := fillVchNumbers(zz, []M{{"id": "k1", "xml": vnVoucher("Payment", "k1", "")}}, 10, true)
	vnSettle(zz, g, map[string]string{"k1": "1"}, nil)
	_, g2, _ := fillVchNumbers(zz, []M{{"id": "k1", "xml": vnVoucher("Payment", "k1", "")}}, 10, true)
	if g2["k1"].no != "1" {
		t.Fatalf("sent again: %v", g2)
	}
	vnSettle(zz, g2, map[string]string{}, nil) // refused this time
	fl, _ := vnFilledRead()
	if e := obj(obj(fl[companyKey(zz)])["k1"]); str(e["no"]) != "1" || truthy(e["held"]) {
		t.Fatalf("the earlier record of k1: %v", e)
	}
}
