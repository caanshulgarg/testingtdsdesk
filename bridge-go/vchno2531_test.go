package main

// 2.5.31 (the owner's decision of 16-Dec-2026: "make adjustment in our system to allow any kind of entry"): a voucher
// FinCom sends without a number goes with the next number of its type (vchno2531.go); the payroll shape takes an optional
// VOUCHERNUMBER where Tally's export puts it; an import Tally sets aside with no word is marked parked. Made-up data only.

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestR2531NextVchNoPatterns(t *testing.T) {
	s := func(d, no string) vnSeen { return vnSeen{d, 0, no} }
	cases := []struct {
		seen []vnSeen
		want string
	}{
		{[]vnSeen{s("20261201", "9"), s("20261202", "11"), s("20261203", "10")}, "12"},
		{[]vnSeen{s("20261201", "PAY/0098"), s("20261202", "PAY/0099")}, "PAY/0100"},
		{[]vnSeen{s("20261201", "IX2500636"), s("20261202", "IX2500637")}, "IX2500638"},
		{nil, "1"},
		{[]vnSeen{s("20261201", "ABC")}, "1"},
		{[]vnSeen{s("20261201", "A-7/26"), s("20261202", "A-8/26")}, "A-9/26"},
		// the latest entry's pattern; the highest of that pattern
		{[]vnSeen{s("20261101", "50"), s("20261201", "SAL-03"), s("20261130", "SAL-05")}, "SAL-06"},
		{[]vnSeen{s("20261201", "0009")}, "0010"},
		{[]vnSeen{s("20261201", "INV#12")}, "INV#13"},
	}
	for _, c := range cases {
		if got := nextVchNo(append([]vnSeen{}, c.seen...), map[string]bool{}); got != c.want {
			t.Errorf("%v: %q, want %q", c.seen, got, c.want)
		}
	}
	if got := nextVchNo([]vnSeen{s("20261201", "11")}, map[string]bool{"12": true, "13": true}); got != "14" {
		t.Fatalf("a number seen is never used again: %q", got)
	}
}

// the copy's day files: two types numbered, one not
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

func TestR2531FillVchNumbers(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnCopy(t, map[string]string{
		"20261201": "<ENVELOPE>" + vnHead("Payment", "20261201", "PAY/0098", 5) + vnHead("Receipt", "20261201", "", 6) + "</ENVELOPE>",
		"20261210": "<ENVELOPE>" + vnHead("Payment", "20261210", "PAY/0099", 9) + vnHead("Payroll", "20261130", "IX2500637", 10) + "</ENVELOPE>",
	})
	pr := strings.Replace(payrollFixture(t), "TDSDesk:", "TDSDesk:x", 1)
	items := []M{
		{"id": "p1", "xml": vnVoucher("Payment", "p1", "")},
		{"id": "p2", "xml": vnVoucher("Payment", "p2", "")},
		{"id": "p3", "xml": vnVoucher("Payment", "p3", "MINE/7")},
		{"id": "r1", "xml": vnVoucher("Receipt", "r1", "")},
		{"id": "pr", "xml": pr},
		{"id": "alt", "xml": strings.Replace(vnVoucher("Payment", "alt", ""), `ACTION="Create"`, `ACTION="Alter"`, 1)},
	}
	out, given := fillVchNumbers(zz, items)
	want := map[string]string{"p1": "PAY/0100", "p2": "PAY/0101", "r1": "1", "pr": "IX2500638"}
	for id, n := range want {
		if given[id] != n {
			t.Errorf("%s: %q, want %q", id, given[id], n)
		}
	}
	if _, ok := given["p3"]; ok || str(out[2]["xml"]) != str(items[2]["xml"]) {
		t.Fatal("a number FinCom sent was changed")
	}
	if _, ok := given["alt"]; ok || strings.Contains(str(out[5]["xml"]), "VOUCHERNUMBER") {
		t.Fatal("an Alter was numbered")
	}
	if strings.Contains(str(items[0]["xml"]), "VOUCHERNUMBER") {
		t.Fatal("FinCom's own XML was changed (a copy is sent)")
	}
	if !strings.Contains(str(out[0]["xml"]), "<VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>\n<VOUCHERNUMBER>PAY/0100</VOUCHERNUMBER>\n<PARTYLEDGERNAME>") {
		t.Fatalf("the number's place in a voucher: %s", str(out[0]["xml"]))
	}
	px := str(out[4]["xml"])
	if !strings.Contains(px, "</PARTYLEDGERNAME>\n<VOUCHERNUMBER>IX2500638</VOUCHERNUMBER>\n<PERSISTEDVIEW>") || payrollVoucherShape(px) != "" || checkAllowed(payrollEnv(px)) != nil {
		t.Fatalf("the payroll voucher with its number: %q\n%s", payrollVoucherShape(px), px)
	}
	if checkAllowed(importEnvelope("Vouchers", zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+str(out[0]["xml"])+"</TALLYMESSAGE>")) != nil {
		t.Fatal("a voucher with the number given is refused")
	}
	if logLines("sent with voucher number PAY/0100, the next of this type in this company's copy (PAY/0099)") != 1 || logLines("sent with voucher number 1, no number of this type") != 1 {
		t.Fatalf("the log:\n%s", readText(logFile()))
	}
	// the next request: the numbers given before are never given again (the copy does not have them yet)
	_, g2 := fillVchNumbers(zz, []M{{"id": "p4", "xml": vnVoucher("Payment", "p4", "")}, {"id": "r2", "xml": vnVoucher("Receipt", "r2", "")}})
	if g2["p4"] != "PAY/0102" || g2["r2"] != "2" {
		t.Fatalf("the next request: %v", g2)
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
func TestR2531PostGivesNumberAndParked(t *testing.T) {
	td := today()
	f := newStandTally(t)
	standBridge(t, f, "")
	x := strings.Replace(finVoucher("vn1", fgParty, "EV-1", td, "3.00"), "<VOUCHERNUMBER>EV-1</VOUCHERNUMBER>", "", 1)
	r := postOne(t, "vn1", x)
	if r["ok"] != true || str(r["vchNumber"]) != "1" || r["numberGiven"] != true {
		t.Fatalf("the posting: %v", r)
	}
	if b := bodiesSince(f, 0, "Import"); len(b) != 1 || !strings.Contains(b[0], "<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>1</VOUCHERNUMBER><REFERENCE>") {
		t.Fatalf("what Tally got: %v", b)
	}
	// FinCom's own number: as sent
	r = postOne(t, "vn2", finVoucher("vn2", fgParty, "EV-2", td, "4.00"))
	if r["ok"] != true || r["numberGiven"] == true {
		t.Fatalf("a number FinCom sent: %v", r)
	}
	// Tally sets it aside (EXCEPTIONS 1, no LINEERROR): parked, said so, not ok
	f.mu.Lock()
	f.importExcept = func(string) bool { return true }
	f.mu.Unlock()
	r = postOne(t, "vn3", strings.Replace(finVoucher("vn3", fgParty, "EV-3", td, "5.00"), "<VOUCHERNUMBER>EV-3</VOUCHERNUMBER>", "", 1))
	if r["ok"] == true || r["parked"] != true || str(r["vchNumber"]) != "2" || !strings.Contains(str(r["message"]), "exceptions 1") {
		t.Fatalf("set aside by Tally: %v", r)
	}
	if rr := readImportResult("<RESPONSE><CREATED>0</CREATED><EXCEPTIONS>1</EXCEPTIONS></RESPONSE>"); !strings.Contains(str(rr["message"]), "Import Exceptions") || !strings.HasPrefix(str(rr["message"]), "Tally reported an exception") {
		t.Fatalf("the words: %v", rr["message"])
	}
}
