package main

// bridge 2.5.36 (next-bridge-expalloc; the owner's decision of 19-Dec-2026: "Approved, read expense allocation lines
// too"): an item invoice whose lines Tally keeps under an item's expense allocations (ALLINVENTORYENTRIES.LIST >
// EXPENSEALLOCATIONS.LIST) is read whole, its allocations as the entry's ledger lines, where 2.5.35 held it. Made-up
// entries only.
import (
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// a made-up sale as Tally's object export gives it: two items, freight and packing allocated to them as expenses, GST
// on the value with them (10,000 + 500 + 300 = 10,800; CGST and SGST 2.5% each, 270.00), the party 11,340.00 Dr.
// freight: the amount under the first item's allocation (the second item's freight share is the last argument)
func ea2536Sale(freight1, freight2, packing string, freightLine bool) string {
	exp := func(led, a string) string {
		if a == "" {
			return "<EXPENSEALLOCATIONS.LIST>      </EXPENSEALLOCATIONS.LIST>"
		}
		return `<EXPENSEALLOCATIONS.LIST><LEDGERNAME TYPE="String">` + led + `</LEDGERNAME><ISDEEMEDPOSITIVE TYPE="Logical">No</ISDEEMEDPOSITIVE><APPORTIONMENTTYPE TYPE="String">Value</APPORTIONMENTTYPE><AMOUNT TYPE="Amount">` + a + `</AMOUNT></EXPENSEALLOCATIONS.LIST>`
	}
	item := func(name, amt, e1, e2 string) string {
		return `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME TYPE="String">` + name + `</STOCKITEMNAME><ISDEEMEDPOSITIVE TYPE="Logical">No</ISDEEMEDPOSITIVE>` +
			`<RATE TYPE="Rate">100.00/Nos</RATE><AMOUNT TYPE="Amount">` + amt + `</AMOUNT><BILLEDQTY TYPE="Quantity"> 50 Nos</BILLEDQTY>` +
			`<GODOWNNAME TYPE="String">ZZ Main Store</GODOWNNAME><GSTHSNNAME TYPE="String">99999999</GSTHSNNAME>` +
			`<RATEDETAILS.LIST><GSTRATEDUTYHEAD TYPE="String">CGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE TYPE="String">Based on Value</GSTRATEVALUATIONTYPE><GSTRATE TYPE="Number"> 2.5</GSTRATE></RATEDETAILS.LIST>` +
			`<RATEDETAILS.LIST><GSTRATEDUTYHEAD TYPE="String">SGST/UTGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE TYPE="String">Based on Value</GSTRATEVALUATIONTYPE><GSTRATE TYPE="Number"> 2.5</GSTRATE></RATEDETAILS.LIST>` +
			`<RATEDETAILS.LIST><GSTRATEDUTYHEAD TYPE="String">IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE TYPE="String">Based on Value</GSTRATEVALUATIONTYPE><GSTRATE TYPE="Number"> 5</GSTRATE></RATEDETAILS.LIST>` +
			`<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME TYPE="String">ZZ Sales 5%</LEDGERNAME><ISDEEMEDPOSITIVE TYPE="Logical">No</ISDEEMEDPOSITIVE><AMOUNT TYPE="Amount">` + amt + `</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>` +
			e1 + e2 + `</ALLINVENTORYENTRIES.LIST>`
	}
	led := func(name, pos, amt string) string {
		return `<LEDGERENTRIES.LIST><LEDGERNAME TYPE="String">` + name + `</LEDGERNAME><ISDEEMEDPOSITIVE TYPE="Logical">` + pos + `</ISDEEMEDPOSITIVE><AMOUNT TYPE="Amount">` + amt + `</AMOUNT></LEDGERENTRIES.LIST>`
	}
	fl := ""
	if freightLine {
		// Tally's own freight line, with the rate it is taxed at
		fl = strings.Replace(led("ZZ Freight Outward", "No", "500.00"), "</LEDGERENTRIES.LIST>", `<RATEDETAILS.LIST><GSTRATEDUTYHEAD TYPE="String">IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE TYPE="String">Based on Value</GSTRATEVALUATIONTYPE><GSTRATE TYPE="Number"> 5</GSTRATE></RATEDETAILS.LIST></LEDGERENTRIES.LIST>`, 1)
	}
	return `<VOUCHER REMOTEID="zz-guid-2536-0001" VCHTYPE="Sales" ACTION="Create"><DATE TYPE="Date">20260609</DATE>` +
		`<GUID TYPE="String">zz-guid-2536-0001</GUID><MASTERID TYPE="Number"> 2536</MASTERID><ALTERID TYPE="Number"> 9001</ALTERID>` +
		`<VOUCHERTYPENAME TYPE="String">Sales</VOUCHERTYPENAME><VOUCHERNUMBER TYPE="String">ZZ/2536/1</VOUCHERNUMBER>` +
		`<PARTYLEDGERNAME TYPE="String">ZZ Trading Co</PARTYLEDGERNAME><PLACEOFSUPPLY TYPE="String">Uttar Pradesh</PLACEOFSUPPLY>` +
		`<NARRATION TYPE="String">made-up</NARRATION><ISCANCELLED TYPE="Logical">No</ISCANCELLED><ISOPTIONAL TYPE="Logical">No</ISOPTIONAL>` +
		item("ZZ Item One", "6000.00", exp("ZZ Freight Outward", freight1), exp("ZZ Packing", packing)) +
		item("ZZ Item Two", "4000.00", exp("ZZ Freight Outward", freight2), "") +
		led("ZZ Trading Co", "Yes", "-11340.00") + fl + led("ZZ Output CGST 2.5%", "No", "270.00") + led("ZZ Output SGST 2.5%", "No", "270.00") +
		`</VOUCHER>`
}

// the freight a ledger line of its own too, no packing: 10,500 taxed, CGST and SGST 262.50 each, the party 11,025.00
func ea2536Repeat() string {
	return strings.NewReplacer("-11340.00", "-11025.00", ">270.00<", ">262.50<").Replace(ea2536Sale("300.00", "200.00", "", true))
}

// the kept entry's ledger lines (top level and under the items), and what they total
func ea2536Lines(t *testing.T, s string) (map[string]float64, float64) {
	t.Helper()
	root := fastTree(s)
	if root == nil {
		t.Fatalf("not a voucher: %s", s)
	}
	m, sum := map[string]float64{}, 0.0
	var walk func(e *fastEl)
	walk = func(e *fastEl) {
		if e.name == "ALLLEDGERENTRIES.LIST" || e.name == "ACCOUNTINGALLOCATIONS.LIST" {
			n, a := "", 0.0
			for _, k := range e.kids {
				switch k.name {
				case "LEDGERNAME":
					n = k.text
				case "AMOUNT":
					a, _ = strconv.ParseFloat(strings.TrimSpace(k.text), 64)
				}
			}
			m[n] = math.Round((m[n]+a)*100) / 100
			sum += a
		}
		for _, k := range e.kids {
			walk(k)
		}
	}
	walk(root)
	return m, math.Round(sum*100) / 100
}

// 1. a sale with items and expense allocations: read, not held; each expense ledger once, its total over the items; the
// lines total zero; nothing kept under the items but their own approved fields
func TestExpAlloc2536SaleRead(t *testing.T) {
	s, why := fastStripWhy(cleanXML(ea2536Sale("300.00", "200.00", "300.00", false)))
	if why != "" || s == "" {
		t.Fatalf("held: %q", why)
	}
	m, sum := ea2536Lines(t, s)
	if sum != 0 || m["ZZ Freight Outward"] != 500 || m["ZZ Packing"] != 300 || m["ZZ Sales 5%"] != 10000 || m["ZZ Trading Co"] != -11340 || m["ZZ Output CGST 2.5%"] != 270 {
		t.Fatalf("lines %v, total %v\n%s", m, sum, s)
	}
	if strings.Count(s, "<LEDGERNAME>ZZ Freight Outward</LEDGERNAME>") != 1 || strings.Contains(s, "EXPENSEALLOCATIONS") || strings.Contains(s, "APPORTIONMENTTYPE") || strings.Contains(s, "GODOWNNAME") {
		t.Fatalf("the allocations kept as more than one line each, or under the items:\n%s", s)
	}
	if !strings.Contains(s, "<ALLLEDGERENTRIES.LIST><LEDGERNAME>ZZ Freight Outward</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>500.00</AMOUNT><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>5</GSTRATE></RATEDETAILS.LIST></ALLLEDGERENTRIES.LIST>") {
		t.Fatalf("the freight line:\n%s", s)
	}
}

// 2. the totals must balance: allocations that repeat a ledger line the entry has (the lines already total zero) are not
// written again; allocations with which the lines total zero neither way keep the entry held as 2.5.35 did
func TestExpAlloc2536TotalsBalance(t *testing.T) {
	rep := ea2536Repeat()
	s, why := fastStripWhy(rep)
	m, sum := ea2536Lines(t, s)
	if why != "" || sum != 0 || m["ZZ Freight Outward"] != 500 || strings.Count(s, "ZZ Freight Outward") != 1 {
		t.Fatalf("repeated allocations: held %q, lines %v total %v\n%s", why, m, sum, s)
	}
	for _, bad := range []string{
		ea2536Sale("300.00", "100.00", "300.00", false), // 100 short either way
		ea2536Sale("300.00", "2O0.00", "300.00", false), // an amount that cannot be read
		ea2536Sale("-300.00", "-200.00", "-300.00", false),
	} {
		if s, why := fastStripWhy(bad); s != "" || why != "its lines in ALLINVENTORYENTRIES.EXPENSEALLOCATIONS, which FinCom's entry request does not read" {
			t.Errorf("not held as before: %q %q", why, s)
		}
	}
	// the collection's strip (never held) keeps the same lines
	if s := fastStripCollection(ea2536Sale("300.00", "200.00", "300.00", false)); !strings.Contains(s, "<LEDGERNAME>ZZ Packing</LEDGERNAME>") {
		t.Errorf("the collection's strip: %s", s)
	}
}

// 3. an entry without allocations (an empty list, as every release writes it, or none): byte for byte as 2.5.35 kept it
func TestExpAlloc2536NoAllocationsUnchanged(t *testing.T) {
	v := strings.Replace(ea2536Sale("", "", "", false), "-11340.00", "-10540.00", 1)
	got, why := fastStripWhy(v)
	// 2.5.35's strip of this entry, byte for byte (run on 2.5.35's fastvch.go)
	want := `<VOUCHER REMOTEID="zz-guid-2536-0001" VCHTYPE="Sales"><DATE>20260609</DATE><GUID>zz-guid-2536-0001</GUID><MASTERID> 2536</MASTERID><ALTERID> 9001</ALTERID><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>ZZ/2536/1</VOUCHERNUMBER><PARTYLEDGERNAME>ZZ Trading Co</PARTYLEDGERNAME><PLACEOFSUPPLY>Uttar Pradesh</PLACEOFSUPPLY><NARRATION>made-up</NARRATION><ISCANCELLED>No</ISCANCELLED><ISOPTIONAL>No</ISOPTIONAL><ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>ZZ Item One</STOCKITEMNAME><RATE>100.00/Nos</RATE><AMOUNT>6000.00</AMOUNT><BILLEDQTY> 50 Nos</BILLEDQTY><GSTHSNNAME>99999999</GSTHSNNAME><RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 2.5</GSTRATE></RATEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 2.5</GSTRATE></RATEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 5</GSTRATE></RATEDETAILS.LIST><ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>ZZ Sales 5%</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>6000.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST><ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>ZZ Item Two</STOCKITEMNAME><RATE>100.00/Nos</RATE><AMOUNT>4000.00</AMOUNT><BILLEDQTY> 50 Nos</BILLEDQTY><GSTHSNNAME>99999999</GSTHSNNAME><RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 2.5</GSTRATE></RATEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 2.5</GSTRATE></RATEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 5</GSTRATE></RATEDETAILS.LIST><ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>ZZ Sales 5%</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>4000.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>ZZ Trading Co</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-10540.00</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>ZZ Output CGST 2.5%</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>270.00</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>ZZ Output SGST 2.5%</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>270.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>`
	if why != "" || got != want {
		t.Fatalf("held %q or changed:\ngot  %s\nwant %s", why, got, want)
	}
	if exps, ok := fastExpLines(fastTree(v), false, func(e *fastEl, n string) string {
		for _, q := range e.kids {
			if q.name == n {
				return q.text
			}
		}
		return ""
	}); exps != nil || ok {
		t.Fatal("an entry with no allocation reads as one")
	}
}

// the request: 2.5.35's FinComVoucherObject with the three fields at the end of its FETCHLIST, nothing else; the group
// and by-number requests unchanged; the strip keeps nothing of them under an item
func TestExpAlloc2536RequestShape(t *testing.T) {
	x := voucherObjectRequest("SAMPLE CO", "1")
	if shapeOf(voucherObject2535(x)) != "ce0e72f74e72" || shapeOf(x) != vchObjectShape2536 || shapeOf(allowListSamples()[vchObjectID]) != vchObjectShape2536 {
		t.Fatalf("the entry request: %s (2.5.35's part %s)", shapeOf(x), shapeOf(voucherObject2535(x)))
	}
	if !strings.HasSuffix(strings.SplitN(x, "</FETCHLIST>", 2)[0], "<FETCH>ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.LEDGERNAME</FETCH><FETCH>ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.AMOUNT</FETCH><FETCH>ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.ISDEEMEDPOSITIVE</FETCH>") {
		t.Fatal("the three fields are not at the FETCHLIST's end")
	}
	if !voucherObjectExact(x) && tallyRequestID(x) != vchObjectID {
		t.Fatal("not the entry request")
	}
	if !batchFetchOK() || !batchFetch2518OK() || shapeOf(allowListSamples()[vchByNumberID]) != "2167477221dc" || strings.Contains(batchFetchText, "EXPENSEALLOCATIONS") {
		t.Fatal("another entry request changed")
	}
	for _, f := range liveKeepExp2536 {
		if fastApprovedPaths()[f] {
			t.Errorf("%s kept under the item", f)
		}
	}
	if recorderLimitMs() > 2000 {
		t.Fatalf("the 2 s stop moved: %d", recorderLimitMs())
	}
}

// the size and time of the change on the largest made-up entry here: the request grows by its three FETCH tags; the strip of
// a 500-item invoice (every item with two allocations) stays far under the 2 s stop
func TestExpAlloc2536SizeAndTime(t *testing.T) {
	d := len(voucherObjectRequest("SAMPLE CO", "1")) - len(voucherObject2535(voucherObjectRequest("SAMPLE CO", "1")))
	if d != 194 {
		t.Errorf("the request grew by %d bytes", d)
	}
	var b strings.Builder
	b.WriteString(`<VOUCHER REMOTEID="zz-big" VCHTYPE="Sales"><DATE>20260609</DATE><PARTYLEDGERNAME>ZZ Big Party</PARTYLEDGERNAME>`)
	for i := 0; i < 500; i++ {
		b.WriteString(`<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>ZZ Item ` + strconv.Itoa(i) + `</STOCKITEMNAME><AMOUNT>100.00</AMOUNT>` +
			`<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>ZZ Sales</LEDGERNAME><AMOUNT>100.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>` +
			`<EXPENSEALLOCATIONS.LIST><LEDGERNAME>ZZ Freight</LEDGERNAME><AMOUNT>2.00</AMOUNT></EXPENSEALLOCATIONS.LIST>` +
			`<EXPENSEALLOCATIONS.LIST><LEDGERNAME>ZZ Packing</LEDGERNAME><AMOUNT>1.00</AMOUNT></EXPENSEALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>`)
	}
	b.WriteString(`<LEDGERENTRIES.LIST><LEDGERNAME>ZZ Big Party</LEDGERNAME><AMOUNT>-51500.00</AMOUNT></LEDGERENTRIES.LIST></VOUCHER>`)
	v := b.String()
	res := testing.Benchmark(func(bb *testing.B) {
		for i := 0; i < bb.N; i++ {
			fastStripWhy(v)
		}
	})
	s, why := fastStripWhy(v)
	m, sum := ea2536Lines(t, s)
	t.Logf("500-item invoice: %d bytes in, %d kept, strip %v an entry", len(v), len(s), res.T/time.Duration(res.N))
	if why != "" || sum != 0 || m["ZZ Freight"] != 1000 || m["ZZ Packing"] != 500 || res.T/time.Duration(res.N) > 200*time.Millisecond {
		t.Fatalf("held %q, lines %v, total %v", why, m, sum)
	}
}

// the made-up sales as the bridge keeps them (golden: tests/run_parse_expalloc.mjs reads them as FinCom's cloud does;
// EXPALLOC2536_GOLDEN=1 rewrites them)
func TestExpAlloc2536StrippedGolden(t *testing.T) {
	for name, v := range map[string]string{
		"sale-alloc":  ea2536Sale("300.00", "200.00", "300.00", false),
		"sale-repeat": ea2536Repeat(),
	} {
		s := fastStripVoucher(v)
		out := filepath.Join("testdata", "expalloc2536", name+"-stripped.xml")
		if os.Getenv("EXPALLOC2536_GOLDEN") != "" {
			if err := os.WriteFile(out, []byte(s), 0o644); err != nil {
				t.Fatal(err)
			}
		} else if readText(out) != s {
			t.Errorf("%s: not what the strip makes now (EXPALLOC2536_GOLDEN=1 rewrites it)", out)
		}
	}
}

// --- the history: 2.5.35's entry request (2.5.36's three FETCH tags out), for the tests of earlier versions
const vchObjectShape2536 = "d9c4ab5f0a83"

func voucherObject2535(x string) string {
	for _, f := range liveKeepExp2536 {
		x = strings.Replace(x, "<FETCH>"+f+"</FETCH>", "", 1)
	}
	return x
}

func allowListSamples2535() map[string]string {
	s := allowListSamples()
	s[vchObjectID] = voucherObject2535(s[vchObjectID])
	return s
}

// the requests 2.5.36 adds (none for the expense allocations)
var added2536 = []string{stockPosID} // the stock positions (stockpos2536_test.go)

func requestsBefore2536() int { return len(tallyAllowList) - len(added2536) - len(added2539) } // 2.5.39's too (r2539version_test.go)

// the list in force without 2.5.36's requests
func allowListNow2535() map[string]allowedReq {
	m := map[string]allowedReq{}
	for k, v := range allowListNow() {
		m[k] = v
	}
	for _, id := range append(append([]string{}, added2536...), added2539...) { // 2.5.39's too (r2539version_test.go)
		delete(m, id)
	}
	a := m[vchObjectID]
	a.purpose = strings.TrimSuffix(a.purpose, vchObjectWords2536)
	m[vchObjectID] = a
	d := m[dayHeadsID]
	d.purpose = strings.TrimSuffix(d.purpose, dayHeadsRangeWords2541) // 2.5.41 (readspeed2541_test.go)
	m[dayHeadsID] = d
	return m
}

// the allow-list's table as 2.5.35 had it
func allowListRows2535() string { return allowListRowsOf(allowListSamples2535(), allowListNow2535()) }
