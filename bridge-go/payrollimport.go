// Bridge 2.5.18 (owner approved the payroll request on 22-Nov-2026; docs/PAYROLL.md section 4); 2.5.26 the shape of Tally's own Payroll export;
// 2.5.30 the party's ledger line, as in the voucher Tally took by XML import.
package main

// Bridge 2.5.18 (next-payroll, docs/PAYROLL.md section 4, signed off by the owner on 22-Nov-2026): FinComPayrollImport, the
// one new request: a month's salary posted as Tally's own payroll voucher, each employee with their pay-head allocations.
// It is an Import Data request like every posting (the Vouchers report, the company, one TALLYMESSAGE), with its own id on
// the allow-list so that it is held to its own exact shape and to nothing wider:
//
//   - exactly ONE VOUCHER, ACTION="Create", OBJVIEW="PaySlip Voucher View", in the order and elements of the spec (date,
//     effective date, type, the salary payable ledger as the voucher's party, view, the pay slip flags, narration, the
//     party's one ledger line (2.5.30: LEDGERENTRIES.LIST of the salary payable with the net, ISPARTYLEDGER Yes, as in
//     the voucher Tally took by XML import), one cost category with its employees and their pay heads, each with its
//     sort order); no other element, attribute, CDATA, comment or markup in a text;
//   - each employee once, at most payrollMaxEmployees (100) of them: one voucher a request, sized for the 2-second rule
//     (FinCom splits a larger month into several vouchers, each its own posting);
//   - the figures add up to the paisa: earnings negative (ISDEEMEDPOSITIVE Yes), deductions positive (No), an employee's
//     AMOUNT the sum of their pay heads and below zero, the month's net at most 10 digits of rupees.
//
// Nothing else changes: it goes through invokeImport / the posting job like any posting (the typing gate, postings
// first, one request in flight, the linked company, this computer's own Tally, the record before the send). No master is
// ever created by it: an employee or a pay head Tally does not have is the owner's to create (FinCom asks). No AI.

import (
	"html"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	payrollImportID     = "FinComPayrollImport"
	payrollMaxEmployees = 100
	payrollMaxPayHeads  = 50 // per employee (B2)
	payrollView         = "PaySlip Voucher View"
	payrollMode         = "Payslip"    // VCHENTRYMODE of Tally's own export of a Payroll voucher (2.5.26)
	payrollMaxNet       = 999999999999 // paise: the month's net, at most 10 digits of rupees (2.5.30: the party line carries it, equal to the paisa)
	payrollMaxName      = 200          // characters of a name: the voucher type, the category, an employee, a pay head, the ledger, the company
	payrollMaxNarration = 2000         // characters of the narration
	payrollMaxBytes     = 1 << 20      // the whole request (100 employees of 50 pay heads each, with names of some 20 characters: some 850 KB)
)

var (
	// the markers of a payroll voucher's body: an Import carrying any of them is this id's, never the plain Import's
	// any letter case and spacing, either quote (review of 9b30a5702, B1): such a body is never the plain Import's
	rePayrollMarks = regexp.MustCompile(`(?i)<\s*/?\s*(EMPLOYEEENTRIES\.LIST|PAYHEADALLOCATIONS\.LIST|CATEGORYENTRY\.LIST)\b|OBJVIEW\s*=\s*["']\s*PAYSLIP\s+VOUCHER\s+VIEW`)
	prText         = `((?:[^<>&]|&(?:amp|lt|gt|quot|apos);)*)`
	// 2.5.27 (exactnames2527.go): a master's name as Tally holds it may carry a line break, a tab or Tally's reserved-name
	// marker or a no-break space, sent as references (&#13;&#10;, &#9;, &#4;, &#160;): in a name only, never elsewhere
	prName   = `((?:[^<>&]|&(?:amp|lt|gt|quot|apos|#(?:4|9|10|13|160));)*)`
	prAmt    = `(-?\d{1,10}\.\d{2})`                                                                                                                                  // at most 10 digits of rupees (B2: no sum can overflow)
	rePrOpen = regexp.MustCompile(`^<VOUCHER VCHTYPE="((?:[^"<>&]|&(?:amp|lt|gt|quot|apos|#(?:4|9|10|13|160));)*)" ACTION="Create" OBJVIEW="` + payrollView + `">\n`) // no REMOTEID (M1: Create only, never an existing object)
	// 2.5.26 (next-fix-payroll-xml): the salary payable ledger the voucher's party (PARTYLEDGERNAME), the pay slip flags,
	// each employee's and pay head's sort order. 2.5.30 (next-payroll-xml): exactly the voucher TallyPrime 3.0, 5.1 and 7.1
	// took by XML import (.github/tally-spike/payrollv.ps1 PayslipXml on tally-versions, captured as payroll244 PR-NOV):
	// the header in its order (PERSISTEDVIEW, ASPAYSLIP, VCHENTRYMODE, NARRATION; no ISCOSTCENTRE), and ONE party line,
	// LEDGERENTRIES.LIST of the salary payable (its name as PARTYLEDGERNAME's, ISDEEMEDPOSITIVE No, ISPARTYLEDGER Yes, the
	// net to the paisa) before the category: 2.5.26's voucher with no ledger line was refused by Tally ("exceptions 1")
	prSort   = `([1-9]\d{0,2})`
	rePrHead = regexp.MustCompile(`^<DATE>(\d{8})</DATE>\n<EFFECTIVEDATE>(\d{8})</EFFECTIVEDATE>\n<VOUCHERTYPENAME>` + prName + `</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>` + prName +
		`</PARTYLEDGERNAME>\n<PERSISTEDVIEW>` + payrollView + `</PERSISTEDVIEW>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<VCHENTRYMODE>` + payrollMode + `</VCHENTRYMODE>\n<NARRATION>` + prText +
		`</NARRATION>\n<LEDGERENTRIES\.LIST>\n<LEDGERNAME>` + prName + `</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>Yes</ISPARTYLEDGER>\n<AMOUNT>` + prAmt +
		`</AMOUNT>\n</LEDGERENTRIES\.LIST>\n<CATEGORYENTRY\.LIST>\n<CATEGORY>` + prName + `</CATEGORY>\n`)
	rePrEmp  = regexp.MustCompile(`^<EMPLOYEEENTRIES\.LIST>\n<EMPLOYEENAME>` + prName + `</EMPLOYEENAME>\n<EMPLOYEESORTORDER>` + prSort + `</EMPLOYEESORTORDER>\n<AMOUNT>` + prAmt + `</AMOUNT>\n`)
	rePrPay  = regexp.MustCompile(`^<PAYHEADALLOCATIONS\.LIST>\n<PAYHEADNAME>` + prName + `</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>(Yes|No)</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>` + prSort + `</PAYHEADSORTORDER>\n<AMOUNT>` + prAmt + `</AMOUNT>\n</PAYHEADALLOCATIONS\.LIST>\n`)
	rePrEnd  = regexp.MustCompile(`^</EMPLOYEEENTRIES\.LIST>\n`)
	rePrTail = regexp.MustCompile(`^</CATEGORYENTRY\.LIST>\n</VOUCHER>\n?$`)
	// 2.5.31 (the owner's Tally, 16-Dec-2026: 154 imports in Tally's Import Exceptions, "Voucher No. is missing", the
	// voucher types numbered by hand): an optional VOUCHERNUMBER, where Tally's own export puts it (payroll244 PR-NOV:
	// right after PARTYLEDGERNAME): plain text, escaped, 1 to 50 letters, no line break or other control character
	rePrNo = regexp.MustCompile(`^(<DATE>\d{8}</DATE>\n<EFFECTIVEDATE>\d{8}</EFFECTIVEDATE>\n<VOUCHERTYPENAME>` + prName + `</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>` + prName +
		`</PARTYLEDGERNAME>\n)<VOUCHERNUMBER>` + prText + `</VOUCHERNUMBER>\n`)
)

// payrollMaxNumber: a voucher number's letters at most (2.5.31)
const payrollMaxNumber = 50

// 2.5.31: the head without its VOUCHERNUMBER line (when it has one in its place), and why the number is refused ("" when
// none, or a good one)
func prTakeNumber(s string) (string, string) {
	m := rePrNo.FindStringSubmatch(s)
	if m == nil {
		return s, ""
	}
	no := m[len(m)-1]
	u := html.UnescapeString(no)
	if strings.TrimSpace(u) == "" || !prTextOK(no, payrollMaxNumber) || strings.IndexFunc(u, func(r rune) bool { return r < 0x20 || r == 0x7f }) >= 0 {
		return s, "the voucher number is empty, longer than 50 letters, or carries a line break or another control character"
	}
	return m[1] + s[len(m[0]):], ""
}

// an Import Data request that carries a payroll voucher (its id is payrollImportID)
func isPayrollImport(x string) bool { return isImportRequest(x) && hasPayrollMark(x) }

// an item of a posting that is a payroll voucher (it goes in a request of its own)
func isPayrollItem(v M) bool { return hasPayrollMark(str(v["xml"])) }

// review L2 of 7db75b73c: the payroll marker is looked for in the markup only (the tags and their attributes), never in
// the text between them, so a plain voucher whose narration names the payslip view is a plain Import. Fails closed: when
// the markup cannot be told apart from the text for certain (prMarkup), the whole text is looked at, as before
func hasPayrollMark(x string) bool {
	if m, ok := prMarkup(x); ok {
		return rePayrollMarks.MatchString(m)
	}
	return rePayrollMarks.MatchString(x)
}

// the markup of x: every tag whole, its attributes and quoted values with it, the text between tags left out. ok is false
// (not certain) on a tag or quote left open, a '<' inside a tag, a '>' in a text, or a comment, CDATA, declaration or
// processing instruction ("<!", "<?"), whose ends a quote cannot be tracked through
func prMarkup(x string) (string, bool) {
	var b strings.Builder
	in, q, start := false, byte(0), 0
	for i := 0; i < len(x); i++ {
		c := x[i]
		switch {
		case !in:
			if c == '>' {
				return "", false
			}
			if c == '<' {
				if i+1 < len(x) && (x[i+1] == '!' || x[i+1] == '?') {
					return "", false
				}
				in, start = true, i
			}
		case q != 0:
			if c == q {
				q = 0
			}
		case c == '"' || c == '\'':
			q = c
		case c == '<':
			return "", false
		case c == '>':
			b.WriteString(x[start : i+1])
			in = false
		}
	}
	if in {
		return "", false
	}
	return b.String(), true
}

// security review L2 / code review L1 of 7db75b73c: a payroll text (raw, as in the voucher) is valid UTF-8 of printable
// characters only (no control character, NUL, tab, line break, format or bidi character), at most max characters
func prTextOK(raw string, max int) bool {
	u := html.UnescapeString(raw)
	if !utf8.ValidString(u) || utf8.RuneCountInString(u) > max {
		return false
	}
	for _, r := range u {
		if !unicode.IsPrint(r) {
			return false
		}
	}
	return true
}

// 2.5.27: a master's name (raw, as in the voucher): as prTextOK, and also a line break, a tab, Tally's reserved-name
// marker (U+0004) or a no-break space, as Tally may hold them in a name (exactnames2527.go), each only written as a
// reference (&#13;, &#160;: a no-break space typed into FinCom stays refused, as before); something shown in it
func prNameOK(raw string, max int) bool {
	if strings.IndexFunc(raw, func(r rune) bool { return r < 0x20 || r == 0x7f || r == 0xa0 }) >= 0 {
		return false // a control character or a no-break space only as a reference (&#13;, &#160;)
	}
	u := html.UnescapeString(raw)
	if !utf8.ValidString(u) || utf8.RuneCountInString(u) > max || exactShown(u) == "" {
		return false
	}
	for _, r := range u {
		if !unicode.IsPrint(r) && r != '\r' && r != '\n' && r != '\t' && r != 0x04 && r != 0xa0 {
			return false
		}
	}
	return true
}

// a request id that is a posting: the plain Import or the payroll import
func isImportID(id string) bool {
	return id == "Import" || id == payrollImportID || id == fixVoucherID || id == fixLedgerID || id == employeeImportID
}

// paise of an amount the spec allows (two decimals)
func prPaise(s string) int64 {
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	i := strings.IndexByte(s, '.')
	a, _ := strconv.ParseInt(s[:i], 10, 64)
	b, _ := strconv.ParseInt(s[i+1:], 10, 64)
	p := a*100 + b
	if neg {
		return -p
	}
	return p
}

func prRealDate(d string) bool {
	y, _ := strconv.Atoi(d[:4])
	m, _ := strconv.Atoi(d[4:6])
	dd, _ := strconv.Atoi(d[6:8])
	if y < 1900 || y >= 2100 || m < 1 || m > 12 || dd < 1 {
		return false
	}
	days := []int{31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31}[m-1]
	if m == 2 && (y%4 == 0 && (y%100 != 0 || y%400 == 0)) {
		days = 29
	}
	return dd <= days
}

// "" when x is one payroll voucher exactly as the spec has it (FinCom's builder, app/src/lib/tallyPayroll.js); else why not
func payrollVoucherShape(x string) string {
	m := rePrOpen.FindStringSubmatch(x)
	if m == nil {
		return "not a payroll voucher's opening"
	}
	vt := m[1]
	s := x[len(m[0]):]
	s, why := prTakeNumber(s)
	if why != "" {
		return why
	}
	if m = rePrHead.FindStringSubmatch(s); m == nil {
		return "the date, type, salary payable ledger, narration, pay slip flags or category is not as the spec has it"
	}
	if m[1] != m[2] || !prRealDate(m[1]) {
		return "the date is not a real date, or the effective date differs"
	}
	if m[3] != vt {
		return "the voucher type differs from VCHTYPE"
	}
	if strings.TrimSpace(m[4]) == "" || !prNameOK(m[4], payrollMaxName) {
		return "the salary payable ledger (PARTYLEDGERNAME) is missing, or not printable text of a sensible length"
	}
	if !prNameOK(vt, payrollMaxName) || !prTextOK(m[5], payrollMaxNarration) || !prNameOK(m[8], payrollMaxName) {
		return "the voucher type, narration or category is not printable text of a sensible length"
	}
	if strings.TrimSpace(m[8]) == "" {
		return "no cost category"
	}
	// 2.5.30: the one ledger line is the party's, the salary payable exactly as PARTYLEDGERNAME names it
	if m[6] != m[4] {
		return "the ledger line is not the salary payable named as the voucher's party"
	}
	party := prPaise(m[7])
	s = s[len(m[0]):]
	seen := map[string]bool{}
	var total int64
	n := 0
	for {
		e := rePrEmp.FindStringSubmatch(s)
		if e == nil {
			break
		}
		name, ea := e[1], prPaise(e[3])
		s = s[len(e[0]):]
		key := foldName(name)
		if strings.TrimSpace(name) == "" || seen[key] {
			return "an employee with no name, or twice"
		}
		if !prNameOK(name, payrollMaxName) {
			return "an employee's name is not printable text of a sensible length"
		}
		seen[key] = true
		n++
		if n > payrollMaxEmployees {
			return "more than " + strconv.Itoa(payrollMaxEmployees) + " employees in one voucher"
		}
		if e[2] != strconv.Itoa(n) {
			return "an employee's sort order is not their place in the voucher"
		}
		var sum int64
		k := 0
		heads := map[string]bool{}
		for {
			p := rePrPay.FindStringSubmatch(s)
			if p == nil {
				break
			}
			a := prPaise(p[4])
			s = s[len(p[0]):]
			k++
			if k > payrollMaxPayHeads {
				return "more than " + strconv.Itoa(payrollMaxPayHeads) + " pay heads for one employee"
			}
			if p[3] != strconv.Itoa(k) {
				return "a pay head's sort order is not its place for the employee"
			}
			if strings.TrimSpace(p[1]) == "" || a == 0 || (p[2] == "Yes") != (a < 0) {
				return "a pay head with no name, no amount, or the wrong sign"
			}
			if !prNameOK(p[1], payrollMaxName) {
				return "a pay head's name is not printable text of a sensible length"
			}
			if hk := foldName(p[1]); heads[hk] {
				return "the same pay head twice for one employee"
			} else {
				heads[hk] = true
			}
			sum += a
		}
		if k == 0 {
			return "an employee with no pay head"
		}
		if sum != ea {
			return "an employee's amount is not the sum of their pay heads"
		}
		if ea >= 0 {
			return "an employee's net pay is not above zero"
		}
		end := rePrEnd.FindString(s)
		if end == "" {
			return "something else inside an employee's entry"
		}
		s = s[len(end):]
		total += ea
	}
	if n == 0 {
		return "no employee"
	}
	if -total > payrollMaxNet {
		return "the net of the employees is more than 10 digits of rupees"
	}
	if party != -total {
		return "the salary payable's line is not the net of the employees to the paisa"
	}
	if !rePrTail.MatchString(s) {
		return "something after the employees (a payroll voucher has one ledger line, the salary payable's, before them)"
	}
	return ""
}

// the pin (pinned.go): the request is the Import envelope of the Vouchers report with ONE TALLYMESSAGE holding exactly one
// payroll voucher of the spec's shape (white space around it as FinCom sends it); rebuilt from its own company and voucher
func payrollImportRebuild(x string) []string {
	head := importHead + "Vouchers</REPORTNAME>"
	if len(x) > payrollMaxBytes || !strings.HasPrefix(x, head) || !prTextOK(pinCo(x), payrollMaxName) {
		return nil // the request's size capped, the company printable text of a sensible length (review L2 of 7db75b73c)
	}
	a := strings.Index(x, "<REQUESTDATA>")
	z := strings.LastIndex(x, "</REQUESTDATA>")
	if a < 0 || z < a {
		return nil
	}
	body := x[a+len("<REQUESTDATA>") : z]
	const open, close = `<TALLYMESSAGE xmlns:UDF="TallyUDF">`, "</TALLYMESSAGE>"
	if !strings.HasPrefix(body, open) || !strings.HasSuffix(body, close) {
		return nil
	}
	obj := strings.Trim(body[len(open):len(body)-len(close)], " \t\r\n")
	if strings.Count(obj, "<VOUCHER ") != 1 || reImportNever.MatchString(obj) || cannotSend(obj) != "" || payrollVoucherShape(obj+"\n") != "" {
		return nil
	}
	return []string{importEnvelope("Vouchers", pinCo(x), body)}
}

// the allow-list's sample (allowListSamples): the shape fingerprinted in docs/tally-allowlist.md, a made-up month
func payrollImportSample(company string) string {
	v := `<VOUCHER VCHTYPE="Payroll" ACTION="Create" OBJVIEW="` + payrollView + `">` + "\n" +
		"<DATE>20260430</DATE>\n<EFFECTIVEDATE>20260430</EFFECTIVEDATE>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>\n" +
		"<PERSISTEDVIEW>" + payrollView + "</PERSISTEDVIEW>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<VCHENTRYMODE>" + payrollMode + "</VCHENTRYMODE>\n<NARRATION>TDSDesk:sample | Salary for Apr 2026</NARRATION>\n" +
		"<LEDGERENTRIES.LIST>\n<LEDGERNAME>Salary Payable</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>Yes</ISPARTYLEDGER>\n<AMOUNT>9800.00</AMOUNT>\n</LEDGERENTRIES.LIST>\n" +
		"<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n" +
		"<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>SAMPLE EMPLOYEE</EMPLOYEENAME>\n<EMPLOYEESORTORDER>1</EMPLOYEESORTORDER>\n<AMOUNT>-9800.00</AMOUNT>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Basic Pay</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>1</PAYHEADSORTORDER>\n<AMOUNT>-10000.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Professional Tax</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>2</PAYHEADSORTORDER>\n<AMOUNT>200.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n</VOUCHER>\n"
	return importEnvelope("Vouchers", company, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+v+"</TALLYMESSAGE>")
}
