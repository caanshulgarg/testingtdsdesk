// Bridge 2.5.25 (the owner's approval of 09-Dec-2026): FinComEmployeeMaster, the one new request: a payroll employee
// FinCom's Payroll page found missing in Tally, created as Tally's own employee master (a Cost Centre "for payroll").
// It is an Import Data request like every posting (the All Masters report, the company, one TALLYMESSAGE), with its own
// id on the allow-list so that it is held to its own exact shape and to nothing wider:
//
//   - exactly ONE COSTCENTRE, ACTION="Create" (never Alter, never Delete), its NAME attribute and nothing else on it;
//   - inside it only, in this order: NAME.LIST with its one NAME (the same name), an optional PARENT (the employee
//     group), CATEGORY (the cost category) and FORPAYROLL Yes; no other element, attribute, CDATA, comment or markup in
//     a text; each text printable, at most payrollMaxName characters (FinCom's builder: app/src/lib/tallyPayroll.js
//     employeeMasterXml).
//
// Nothing else changes: it goes as a master through invokeImport / the posting job like a ledger master (postings first
// in the job's queue, one request at a time, one Tally request in flight, the typing gate, the 2 s rule, the linked
// company, this computer's own Tally, never tally.ini), and its result is reported per master as a ledger's is. No other
// cost centre, no change to an existing one, no other master type.
package main

import (
	"regexp"
	"strings"
)

const (
	employeeImportID = "FinComEmployeeMaster"
	// the heartbeat's and the local status reply's caps word: this bridge creates payroll employees (FinCom's cloud reads
	// it from a fixed list, server/tally-cloud/index.ts capsOf; the page from Bridge.st.caps)
	capPayrollEmployees = "payrollEmployees"
	employeeMaxBytes    = 8 << 10 // the whole request: one master of four short names
)

// what this bridge takes beyond the usual, as FinCom's cloud and page read it (body.caps / body.bridge.caps, status.caps)
// (only while this bridge may post: posting on and not read-only, so the page never offers what the bridge would refuse)
func bridgeCaps() []any {
	if !cfgB("AllowImport") || readOnlyWhy() != "" {
		return []any{}
	}
	return []any{capPayrollEmployees}
}

var (
	// an Import that carries a cost centre master (its id is employeeImportID; never the plain Import's). The tag only:
	// a voucher's COSTCENTREALLOCATIONS.LIST is not it (the name runs on), nor the words in a text (no "<" before them)
	reEmpMark = regexp.MustCompile(`(?i)<\s*/?\s*COSTCENTRE[\s/>]`)
	empText   = `((?:[^<>&"]|&(?:amp|lt|gt|quot|apos);)*)`
	empText1  = `((?:[^<>&"]|&(?:amp|lt|gt|quot|apos);)*?(?:[^<>&"\s]|&(?:amp|lt|gt|quot|apos);)(?:[^<>&"]|&(?:amp|lt|gt|quot|apos);)*)` // the same, with something in it
	// 2.5.27 (exactnames2527.go): the employee group and the cost category are existing masters, named as Tally holds them
	// (a line break, a tab or the reserved-name marker as &#13;&#10;, &#9;, &#4;); the new employee's own name is FinCom's
	empName1 = `((?:[^<>&"]|&(?:amp|lt|gt|quot|apos|#(?:4|9|10|13|160));)*?(?:[^<>&"\s]|&(?:amp|lt|gt|quot|apos);)(?:[^<>&"]|&(?:amp|lt|gt|quot|apos|#(?:4|9|10|13|160));)*)`
	empName  = `((?:[^<>&"]|&(?:amp|lt|gt|quot|apos|#(?:4|9|10|13|160));)*)`
	reEmp    = regexp.MustCompile(`^<COSTCENTRE NAME="` + empText + `" ACTION="Create">\s*<NAME\.LIST>\s*<NAME>` + empText + `</NAME>\s*</NAME\.LIST>\s*` +
		`(?:<PARENT>` + empName1 + `</PARENT>\s*)?<CATEGORY>` + empName + `</CATEGORY>\s*<FORPAYROLL>Yes</FORPAYROLL>\s*</COSTCENTRE>\s*$`)
)

// an Import Data request that carries a cost centre master
func isEmployeeImport(x string) bool { return isImportRequest(x) && reEmpMark.MatchString(x) }

// "" when x is one employee master exactly as FinCom builds it; else why not, in plain words
func employeeMasterShape(x string) string {
	s := strings.TrimLeft(x, " \t\r\n")
	if !strings.HasPrefix(s, "<COSTCENTRE ") && !strings.HasPrefix(s, "<COSTCENTRE>") {
		return "This is not a payroll employee."
	}
	head := group(`^<COSTCENTRE\b[^>]*>`, s, 0)
	if !strings.Contains(head, ` ACTION="Create"`) {
		return "A payroll employee can only be created in Tally by FinCom, never changed or deleted."
	}
	m := reEmp.FindStringSubmatch(s)
	if m == nil {
		return "A payroll employee is sent only with its name, employee group, cost category and For payroll, nothing else."
	}
	name, inner, parent, cat := m[1], m[2], m[3], m[4]
	if strings.TrimSpace(name) == "" || name != inner {
		return "The payroll employee has no name, or two different names."
	}
	if strings.TrimSpace(cat) == "" {
		return "The payroll employee has no cost category."
	}
	if !prTextOK(name, payrollMaxName) || parent != "" && !prNameOK(parent, payrollMaxName) || !prNameOK(cat, payrollMaxName) {
		return "The payroll employee's name, group or category is not plain text of a sensible length."
	}
	return ""
}

// the pin (pinned.go): the request is the Import envelope of the All Masters report with ONE TALLYMESSAGE holding exactly
// one employee master of FinCom's shape (white space around it as FinCom sends it); rebuilt from its own company and master
func employeeImportRebuild(x string) []string {
	head := importHead + "All Masters</REPORTNAME>"
	if len(x) > employeeMaxBytes || !strings.HasPrefix(x, head) || !prTextOK(pinCo(x), payrollMaxName) {
		return nil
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
	if len(reEmpMark.FindAllString(obj, -1)) != 2 || reImportNever.MatchString(obj) || hasPayrollMark(obj) || cannotSend(obj) != "" || employeeMasterShape(obj) != "" {
		return nil
	}
	return []string{importEnvelope("All Masters", pinCo(x), body)}
}

// the allow-list's sample (allowListSamples): the shape fingerprinted in docs/tally-allowlist.md, a made-up employee
func employeeImportSample(company string) string {
	m := `<COSTCENTRE NAME="SAMPLE EMPLOYEE" ACTION="Create">` + "\n<NAME.LIST>\n<NAME>SAMPLE EMPLOYEE</NAME>\n</NAME.LIST>\n<PARENT>SAMPLE GROUP</PARENT>\n" +
		"<CATEGORY>Primary Cost Category</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n"
	return importEnvelope("All Masters", company, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+m+"</TALLYMESSAGE>")
}
