package main

// bridge 2.5.22 (the owner's approval of 30-Nov-2026: "Yes, it should keep net amount"): a payroll entry keeps each
// employee's net (fastvch.go, liveKeepPayNet2522). Made-up entries only: no real company, employee or figure.
import (
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

type pn2522Emp struct {
	name  string // as Tally writes it in the XML (escaped)
	heads [][3]string
}

// a pay slip as Tally's object export holds it: pay heads under each employee, the employee's net as its AMOUNT; with
// payable: the payable as a ledger line of its own (as TallyPrime keeps it on the 7.1 captures); without: the party only
func pn2522Voucher(emps []pn2522Emp, payable bool) string {
	var b strings.Builder
	net := 0.0
	b.WriteString(`<VOUCHER REMOTEID="pn-guid-1" VCHKEY="k" VCHTYPE="Payroll" OBJVIEW="PaySlip Voucher View">` + "\n")
	b.WriteString("<DATE>20261130</DATE>\n<GUID>pn-guid-1</GUID>\n<NARRATION>made-up payroll</NARRATION>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n")
	b.WriteString("<PARTYLEDGERNAME>Staff Salary Payable</PARTYLEDGERNAME>\n<VOUCHERNUMBER>7</VOUCHERNUMBER>\n<PERSISTEDVIEW>PaySlip Voucher View</PERSISTEDVIEW>\n")
	b.WriteString("<ISCANCELLED>No</ISCANCELLED>\n<ISOPTIONAL>No</ISOPTIONAL>\n<ALTERID> 9</ALTERID>\n<MASTERID> 9</MASTERID>\n")
	var cat strings.Builder
	cat.WriteString("<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n")
	for _, e := range emps {
		en := 0.0
		for _, h := range e.heads {
			v, _ := strconv.ParseFloat(h[2], 64)
			en += v
		}
		en = math.Round(en*100) / 100
		net += en
		fmt.Fprintf(&cat, "<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>%s</EMPLOYEENAME>\n<EMPLOYEESORTORDER>0</EMPLOYEESORTORDER>\n<AMOUNT>%.2f</AMOUNT>\n", e.name, en)
		for _, h := range e.heads {
			fmt.Fprintf(&cat, "<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>%s</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>%s</ISDEEMEDPOSITIVE>\n<AMOUNT>%s</AMOUNT>\n<PAYHEADSORTORDER>1</PAYHEADSORTORDER>\n</PAYHEADALLOCATIONS.LIST>\n", h[0], h[1], h[2])
		}
		// what is never kept: the employee's own details Tally may write beside
		cat.WriteString("<EMPLOYEEPAN>ABCDE1234F</EMPLOYEEPAN>\n<BANKACCOUNTNO>000111222333</BANKACCOUNTNO>\n<ADDRESS.LIST>\n<ADDRESS>1 Made Up Lane</ADDRESS>\n</ADDRESS.LIST>\n")
		cat.WriteString("</EMPLOYEEENTRIES.LIST>\n")
	}
	cat.WriteString("</CATEGORYENTRY.LIST>\n")
	if payable {
		fmt.Fprintf(&b, "<LEDGERENTRIES.LIST>\n<LEDGERNAME>Staff Salary Payable</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>%.2f</AMOUNT>\n</LEDGERENTRIES.LIST>\n", -net)
	}
	b.WriteString(cat.String())
	b.WriteString("</VOUCHER>")
	return b.String()
}

func pn2522Three() []pn2522Emp {
	return []pn2522Emp{
		{"Asha Rao", [][3]string{{"Basic Pay", "Yes", "-30000.55"}, {"HRA", "Yes", "-12000.20"}, {"Provident Fund", "No", "1800.00"}, {"Professional Tax", "No", "200.00"}}},
		// a name with XML's special characters, as Tally writes it
		{"D&apos;Souza &amp; Sons &lt;Contract&gt; &quot;R&quot;", [][3]string{{"Basic Pay", "Yes", "-15000.33"}, {"Provident Fund", "No", "1800.00"}}},
		// a net of zero: earnings and recoveries the same
		{"Zero Net", [][3]string{{"Basic Pay", "Yes", "-5000.00"}, {"Salary Advance", "No", "5000.00"}}},
	}
}

// the kept lines (ALLLEDGERENTRIES.LIST at the entry's level): their amounts' total, to the paisa, and how many
func pn2522Lines(t *testing.T, s string) (float64, int) {
	t.Helper()
	root := fastTree(s)
	if root == nil {
		t.Fatalf("not a voucher: %s", s)
	}
	sum, n := 0.0, 0
	for _, k := range root.kids {
		if k.name != "ALLLEDGERENTRIES.LIST" {
			continue
		}
		n++
		for _, q := range k.kids {
			if q.name == "AMOUNT" && !q.hasKids {
				v, err := strconv.ParseFloat(strings.TrimSpace(q.text), 64)
				if err != nil {
					t.Fatalf("amount %q", q.text)
				}
				sum += math.Round(v*100) / 100
				break
			}
		}
	}
	return math.Round(sum*100) / 100, n
}

func TestPayNet2522PartyOnlyBalances(t *testing.T) {
	v := pn2522Voucher(pn2522Three(), false)
	s, why := fastStripWhy(cleanXML(v))
	if why != "" || s == "" {
		t.Fatalf("held: %q", why)
	}
	sum, n := pn2522Lines(t, s)
	if sum != 0 {
		t.Fatalf("the kept entry does not total zero: %.2f\n%s", sum, s)
	}
	// 5 pay heads written (Basic Pay, HRA, Provident Fund, Professional Tax, Salary Advance) and the party's line
	if n != 6 {
		t.Fatalf("%d lines: %s", n, s)
	}
	want := "<ALLLEDGERENTRIES.LIST><LEDGERNAME>Staff Salary Payable</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>53201.08</AMOUNT></ALLLEDGERENTRIES.LIST>"
	if strings.Count(s, want) != 1 || strings.Count(s, "<LEDGERNAME>Staff Salary Payable</LEDGERNAME>") != 1 {
		t.Fatalf("the party's line: %s", s)
	}
	for _, e := range []string{"<EMPLOYEENAME>Asha Rao</EMPLOYEENAME><AMOUNT>-40000.75</AMOUNT>",
		"<EMPLOYEENAME>D&apos;Souza &amp; Sons &lt;Contract&gt; &quot;R&quot;</EMPLOYEENAME><AMOUNT>-13200.33</AMOUNT>",
		"<EMPLOYEENAME>Zero Net</EMPLOYEENAME><AMOUNT>0.00</AMOUNT>"} {
		if strings.Count(s, e) != 1 {
			t.Errorf("not kept once: %s\n%s", e, s)
		}
	}
	if strings.Count(s, "<EMPLOYEEENTRIES.LIST>") != 3 || strings.Count(s, "<CATEGORYENTRY.LIST>") != 1 || !strings.Contains(s, "<CATEGORYENTRY.LIST><CATEGORY>Primary Cost Category</CATEGORY><EMPLOYEEENTRIES.LIST>") {
		t.Fatalf("the employees' list: %s", s)
	}
	// only the name and the net: never a pay head under an employee (those are the lines), PAN, bank or address
	for _, never := range []string{"PAYHEADALLOCATIONS", "PAYHEADNAME", "ABCDE1234F", "000111222333", "Made Up Lane", "EMPLOYEESORTORDER", "PERSISTEDVIEW", "OBJVIEW"} {
		if strings.Contains(s, never) {
			t.Errorf("%s kept", never)
		}
	}
	// every leaf is an approved field, or one of the employees' nets (2.5.22)
	ok := fastApprovedPaths()
	for _, f := range liveKeepPayNet2522 {
		ok[f] = true
	}
	for _, p := range fastLeafPaths(s) {
		if !fastPathOK(ok, p) {
			t.Errorf("%s kept (not an approved field)", p)
		}
	}
	// each employee's amount per pay head as before (the cost centres of the pay heads' lines)
	if !strings.Contains(s, "<COSTCENTREALLOCATIONS.LIST><NAME>Asha Rao</NAME><AMOUNT>-30000.55</AMOUNT></COSTCENTREALLOCATIONS.LIST>") {
		t.Errorf("the pay head's cost centres: %s", s)
	}
}

func TestPayNet2522PayableLineKeptAsTally(t *testing.T) {
	v := pn2522Voucher(pn2522Three(), true)
	s, why := fastStripWhy(cleanXML(v))
	if why != "" || s == "" {
		t.Fatalf("held: %q", why)
	}
	sum, n := pn2522Lines(t, s)
	if sum != 0 || n != 6 {
		t.Fatalf("%.2f over %d lines: %s", sum, n, s)
	}
	// Tally's own payable line, never a second one
	if strings.Count(s, "<LEDGERNAME>Staff Salary Payable</LEDGERNAME>") != 1 || !strings.Contains(s, "<ALLLEDGERENTRIES.LIST><LEDGERNAME>Staff Salary Payable</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>53201.08</AMOUNT></ALLLEDGERENTRIES.LIST><CATEGORYENTRY.LIST>") {
		t.Fatalf("the payable line: %s", s)
	}
	if strings.Count(s, "<EMPLOYEEENTRIES.LIST>") != 3 {
		t.Fatalf("the nets: %s", s)
	}
}

// the nets are what is missing, to the paisa, or no party line is written (the entry strips as in 2.5.21's lines)
func TestPayNet2522NoPartyLineWhenNetsDoNotExplain(t *testing.T) {
	v := pn2522Voucher(pn2522Three(), false)
	// an employee's net Tally stores otherwise than its pay heads: not what the lines miss
	bad := strings.Replace(v, "<AMOUNT>-40000.75</AMOUNT>", "<AMOUNT>-40000.76</AMOUNT>", 1)
	s := fastStripVoucher(cleanXML(bad))
	if strings.Contains(s, "<LEDGERNAME>Staff Salary Payable</LEDGERNAME>") {
		t.Fatalf("a party line on nets that do not explain the lines: %s", s)
	}
	// no party named: nothing to name the line by
	s = fastStripVoucher(cleanXML(strings.Replace(v, "<PARTYLEDGERNAME>Staff Salary Payable</PARTYLEDGERNAME>", "<PARTYLEDGERNAME></PARTYLEDGERNAME>", 1)))
	if _, n := pn2522Lines(t, s); n != 5 {
		t.Fatalf("%d lines: %s", n, s)
	}
	// a net Tally wrote that is not a number: no net kept, no party line
	s = fastStripVoucher(cleanXML(strings.Replace(v, "<AMOUNT>0.00</AMOUNT>", "<AMOUNT>zero</AMOUNT>", 1)))
	if strings.Contains(s, "EMPLOYEEENTRIES") || strings.Contains(s, "Staff Salary Payable</LEDGERNAME><ISDEEMEDPOSITIVE>") {
		t.Fatalf("kept on an unreadable net: %s", s)
	}
}

// 250 employees: kept whole, balanced to the paisa, each net once, in well under the time a request may take
func TestPayNet2522ManyEmployees(t *testing.T) {
	var emps []pn2522Emp
	for i := 1; i <= 250; i++ {
		emps = append(emps, pn2522Emp{fmt.Sprintf("Employee %03d", i), [][3]string{
			{"Basic Pay", "Yes", fmt.Sprintf("-%d.%02d", 10000+i*37, i%100)}, {"HRA", "Yes", fmt.Sprintf("-%d.00", 4000+i)},
			{"Provident Fund", "No", "1800.00"}, {"Income Tax", "No", fmt.Sprintf("%d.%02d", i*11, (i*7)%100)}}})
	}
	v := cleanXML(pn2522Voucher(emps, false))
	t0 := time.Now()
	s, why := fastStripWhy(v)
	took := time.Since(t0)
	if why != "" || s == "" {
		t.Fatalf("held: %q", why)
	}
	if sum, n := pn2522Lines(t, s); sum != 0 || n != 5 {
		t.Fatalf("%.2f over %d lines", sum, n)
	}
	if c := strings.Count(s, "<EMPLOYEEENTRIES.LIST>"); c != 250 {
		t.Fatalf("%d nets", c)
	}
	for i := 1; i <= 250; i++ {
		if c := strings.Count(s, fmt.Sprintf("<EMPLOYEENAME>Employee %03d</EMPLOYEENAME><AMOUNT>", i)); c != 1 {
			t.Fatalf("employee %d kept %d times", i, c)
		}
	}
	if took > 500*time.Millisecond {
		t.Fatalf("the strip took %v", took)
	}
	t.Logf("250 employees: %d bytes in, %d kept, %v", len(v), len(s), took)
}

// the real TallyPrime captures (payroll244): the payable is Tally's own line; the nets are added, nothing else changes,
// and the kept entry totals zero; a payment, a TDS deposit (no pay heads) strip byte for byte as before
func TestPayNet2522RealCaptures(t *testing.T) {
	for _, rel := range []string{"7.1", "3.0", "5.1"} {
		vs := reVchBlock.FindAllString(gz242(t, filepath.Join("testdata", "payroll244", rel, "obj-PR-NOV.xml.gz")), -1)
		s := fastStripVoucher(cleanXML(vs[0]))
		if sum, _ := pn2522Lines(t, s); sum != 0 {
			t.Errorf("%s: %.2f", rel, sum)
		}
		if strings.Count(s, "<EMPLOYEEENTRIES.LIST>") != 3 || strings.Count(s, "<LEDGERNAME>FC Salary Payable</LEDGERNAME>") != 1 {
			t.Errorf("%s: %s", rel, s)
		}
		// without the nets it is 2.5.21's body
		cut := regexp.MustCompile(`<CATEGORYENTRY\.LIST>.*?</CATEGORYENTRY\.LIST>`).ReplaceAllString(s, "")
		if strings.Contains(cut, "EMPLOYEE") {
			t.Errorf("%s: %s", rel, cut)
		}
	}
	// the 500-employee payroll: 500 nets
	vs := reVchBlock.FindAllString(gz242(t, filepath.Join("testdata", "payroll244", "7.1", "obj-PR-BULK-500.xml.gz")), -1)
	s := fastStripVoucher(cleanXML(vs[0]))
	if strings.Count(s, "<EMPLOYEEENTRIES.LIST>") != 500 {
		t.Fatalf("%d nets", strings.Count(s, "<EMPLOYEEENTRIES.LIST>"))
	}
	if sum, _ := pn2522Lines(t, s); sum != 0 {
		t.Fatalf("the 500-employee payroll: %.2f", sum)
	}
}

// an entry with no pay heads under employees keeps nothing new: every capture of the other kinds strips with no
// employee's net and no payroll shape (their bytes are pinned by the golden tests of 2.3.4 .. 2.5.19)
func TestPayNet2522OthersUnchanged(t *testing.T) {
	var files []string
	for _, g := range []string{"testdata/fast234/*/*.xml", "testdata/fast234kinds/*/*.xml.gz", "testdata/gsttype242/*/*.xml.gz", "testdata/tdsfields243/*/*.xml.gz",
		"testdata/payroll244/7.1/obj-SAL-PAY-NOV.xml.gz", "testdata/payroll244/7.1/obj-TDS-SAL-NOV.xml.gz"} {
		m, _ := filepath.Glob(g)
		files = append(files, m...)
	}
	n := 0
	for _, f := range files {
		if strings.Contains(f, "stripped") {
			continue
		}
		var x string
		if strings.HasSuffix(f, ".gz") {
			x = gz242(t, f)
		} else {
			b, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			x = string(b)
		}
		for _, v := range reVchBlock.FindAllString(x, -1) {
			if strings.Contains(v, "PAYHEADALLOCATIONS") {
				continue
			}
			s := fastStripVoucher(cleanXML(v))
			n++
			if strings.Contains(s, "EMPLOYEEENTRIES") || strings.Contains(s, "CATEGORYENTRY") || fastPayrollShape(s) != "" {
				t.Errorf("%s: %s", f, s)
			}
		}
	}
	if n < 20 {
		t.Fatalf("only %d entries looked at", n)
	}
	// a non-payroll entry's bytes, as 2.5.21 kept them
	v := `<VOUCHER REMOTEID="g" VCHTYPE="Journal"><DATE>20261001</DATE><PARTYLEDGERNAME>A</PARTYLEDGERNAME><LEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>-100.00</AMOUNT></LEDGERENTRIES.LIST><LEDGERENTRIES.LIST><LEDGERNAME>B</LEDGERNAME><AMOUNT>99.00</AMOUNT></LEDGERENTRIES.LIST></VOUCHER>`
	want := `<VOUCHER REMOTEID="g" VCHTYPE="Journal"><DATE>20261001</DATE><PARTYLEDGERNAME>A</PARTYLEDGERNAME><ALLLEDGERENTRIES.LIST><LEDGERNAME>A</LEDGERNAME><AMOUNT>-100.00</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>B</LEDGERNAME><AMOUNT>99.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>`
	if got := fastStripVoucher(v); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

// no request changes: the entry request's shape, the group request's FETCH, the allow-list's table and hash; the
// 2-second rule and the payroll entry's 3 s as before
func TestPayNet2522NoRequestChange(t *testing.T) {
	if shapeOf(allowListSamples2535()[vchObjectID]) != "ce0e72f74e72" /* 2.5.36: 2.5.35's request (expalloc2536_test.go) */ {
		t.Fatal("the entry request changed")
	}
	if !batchFetchOK() || !batchFetch2518OK() {
		t.Fatal("FinComVoucherBatch's FETCH changed")
	}
	for _, f := range liveKeepPayNet2522 {
		if !strings.Contains(batchFetchText, f) {
			t.Errorf("%s is not in the group request's FETCH already", f)
		}
		if strings.Contains(voucherObjectRequest("ZZ Co", "5"), f) || fastApprovedPaths()[f] {
			t.Errorf("%s added to the entry request or the generic kept list", f)
		}
	}
	if requestsBefore2525() != r2521Requests || allowListHash(allowListRows2524()) != r2522TableHash || r2522TableHash[:8] != "86bfeef4" {
		t.Fatal("the allow-list changed")
	}
	if recorderLimitMs() > 2000 || payrollLimitMs() != 3000 {
		t.Fatalf("the limits moved: %d, %d", recorderLimitMs(), payrollLimitMs())
	}
}

// the log line says the entry's shape only: tags and counts, never a name or an amount
func TestPayNet2522LogShapeOnly(t *testing.T) {
	s := fastStripVoucher(cleanXML(pn2522Voucher(pn2522Three(), false)))
	sh := fastPayrollShape(s)
	if sh != "ALLLEDGERENTRIES.LIST 6, CATEGORYENTRY.LIST 1, EMPLOYEEENTRIES.LIST 3, PARTYLEDGERNAME 1; lines total zero: yes" {
		t.Fatalf("%q", sh)
	}
	for _, never := range []string{"Asha", "Souza", "Zero Net", "Salary", "Basic", "40000", "53201", "Primary"} {
		if strings.Contains(sh, never) {
			t.Errorf("%s in the log line", never)
		}
	}
}

// the made-up pay slips as the bridge keeps them (golden: tests/run_parse_payroll_net.mjs reads them as FinCom's cloud
// does; PAYNET2522_GOLDEN=1 rewrites them)
func TestPayNet2522StrippedGolden(t *testing.T) {
	for name, payable := range map[string]bool{"party-only": false, "payable-line": true} {
		s := fastStripVoucher(cleanXML(pn2522Voucher(pn2522Three(), payable)))
		out := filepath.Join("testdata", "paynet2522", name+"-stripped.xml")
		if os.Getenv("PAYNET2522_GOLDEN") != "" {
			if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(out, []byte(s), 0o644); err != nil {
				t.Fatal(err)
			}
		} else if readText(out) != s {
			t.Errorf("%s: not what the strip makes now (PAYNET2522_GOLDEN=1 rewrites it)", out)
		}
	}
}
