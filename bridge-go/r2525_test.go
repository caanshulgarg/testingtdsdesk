package main

// bridge 2.5.25 (the owner's approval of 09-Dec-2026; employees2525.go): FinCom creates a missing payroll employee in
// Tally, ONE COSTCENTRE master exactly as app/src/lib/tallyPayroll.js employeeMasterXml builds it (Create only; its name,
// an optional employee group, the cost category, For payroll Yes), under its own allow-list id FinComEmployeeMaster.
// Made-up names only.

import (
	"strings"
	"testing"
)

// employeeMasterXml's own output (node, app/src/lib/tallyPayroll.js), byte for byte: with a group, with "&" and "'" in
// the name and no group, with another cost category
var empJS = []string{
	"<COSTCENTRE NAME=\"Rohan Madeup\" ACTION=\"Create\">\n<NAME.LIST>\n<NAME>Rohan Madeup</NAME>\n</NAME.LIST>\n<PARENT>Office Staff</PARENT>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n",
	"<COSTCENTRE NAME=\"Asha D&apos;Souza &amp; Co\" ACTION=\"Create\">\n<NAME.LIST>\n<NAME>Asha D&apos;Souza &amp; Co</NAME>\n</NAME.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n",
	"<COSTCENTRE NAME=\"Meena Iyer\" ACTION=\"Create\">\n<NAME.LIST>\n<NAME>Meena Iyer</NAME>\n</NAME.LIST>\n<CATEGORY>Payroll Staff</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n",
}

func empEnv(report, body string) string {
	return importEnvelope(report, zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+body+"</TALLYMESSAGE>")
}

// --- the shape FinCom builds passes the posting rule and its own pin; never the plain Import's
func TestR2525EmployeeShapeAllowed(t *testing.T) {
	for _, x := range empJS {
		if why := cannotSend(x); why != "" {
			t.Fatalf("FinCom's employee master is refused: %s\n%s", why, x)
		}
		e := empEnv("All Masters", x)
		if id := tallyRequestID(e); id != employeeImportID {
			t.Fatalf("routed as %q", id)
		}
		if err := checkAllowed(e); err != nil {
			t.Fatalf("FinCom's employee master import is not allowed: %v", err)
		}
		if pinnedToBuilder("Import", e) {
			t.Fatal("a cost centre passes the plain Import's pin")
		}
	}
	if err := checkAllowed(employeeImportSample(zz)); err != nil {
		t.Fatal(err)
	}
	if requestClass[employeeImportID] != "import" || !readStopExempt(employeeImportID) || !isImportID(employeeImportID) {
		t.Fatal("the employee master is not classed as a posting")
	}
	// a voucher with cost centre allocations stays a plain voucher Import
	v := strings.Replace(finVoucher("cc1", fgParty, "CC-1", fgDate, fgAmt), "</VOUCHER>", "<COSTCENTREALLOCATIONS.LIST><NAME>Rohan Madeup</NAME><AMOUNT>1.00</AMOUNT></COSTCENTREALLOCATIONS.LIST></VOUCHER>", 1)
	if id := tallyRequestID(empEnv("Vouchers", v)); id != "Import" {
		t.Fatalf("a voucher with cost centre allocations is routed as %q", id)
	}
}

// --- Alter, Delete, other fields, other objects: refused in plain words, and never past the pin
func TestR2525EmployeeOthersRefused(t *testing.T) {
	base := empJS[0]
	one := map[string]string{
		"Alter":             strings.Replace(base, `ACTION="Create"`, `ACTION="Alter"`, 1),
		"Delete":            strings.Replace(base, `ACTION="Create"`, `ACTION="Delete"`, 1),
		"no action":         strings.Replace(base, ` ACTION="Create"`, "", 1),
		"lower-case alter":  strings.Replace(base, `ACTION="Create"`, `action="alter"`, 1),
		"an & in ACTION":    strings.Replace(base, `ACTION="Create"`, `ACTION="&#65;lter"`, 1),
		"Create and Alter":  strings.Replace(base, `ACTION="Create"`, `ACTION="Create" ACTION="Alter"`, 1),
		"REMOTEID":          strings.Replace(base, `ACTION="Create"`, `REMOTEID="x-1" ACTION="Create"`, 1),
		"a PAN":             strings.Replace(base, "<FORPAYROLL>", "<PANNUMBER>ABCDE1234F</PANNUMBER>\n<FORPAYROLL>", 1),
		"an employee group": strings.Replace(base, "<FORPAYROLL>", "<ISEMPLOYEEGROUP>Yes</ISEMPLOYEEGROUP>\n<FORPAYROLL>", 1),
		"For payroll No":    strings.Replace(base, "<FORPAYROLL>Yes", "<FORPAYROLL>No", 1),
		"no For payroll":    strings.Replace(base, "<FORPAYROLL>Yes</FORPAYROLL>\n", "", 1),
		"no category":       strings.Replace(base, "<CATEGORY>Primary Cost Category</CATEGORY>\n", "", 1),
		"another name":      strings.Replace(base, "<NAME>Rohan Madeup</NAME>", "<NAME>Ravi K</NAME>", 1),
		"two names":         strings.Replace(base, "<NAME>Rohan Madeup</NAME>", "<NAME>Rohan Madeup</NAME>\n<NAME>Ravi K</NAME>", 1),
		"no name":           strings.ReplaceAll(base, "Rohan Madeup", ""),
		"fields reordered":  strings.Replace(strings.Replace(base, "<PARENT>Office Staff</PARENT>\n", "", 1), "<FORPAYROLL>Yes</FORPAYROLL>\n", "<FORPAYROLL>Yes</FORPAYROLL>\n<PARENT>Office Staff</PARENT>\n", 1),
		"a TDL inside":      strings.Replace(base, "<FORPAYROLL>", "<TDL><TDLMESSAGE></TDLMESSAGE></TDL>\n<FORPAYROLL>", 1),
		"CDATA":             strings.Replace(base, "Office Staff", "<![CDATA[Office]]>", 1),
		"a control char":    strings.Replace(base, "Office Staff", "Office&#7;Staff", 1),
		"lower-case tag":    strings.Replace(strings.Replace(base, "<COSTCENTRE ", "<costcentre ", 1), "</COSTCENTRE>", "</costcentre>", 1),
		"cost category":     `<COSTCATEGORY NAME="Payroll Staff" ACTION="Create"><NAME>Payroll Staff</NAME></COSTCATEGORY>`,
		"stock item":        `<STOCKITEM NAME="Widget" ACTION="Create"><NAME>Widget</NAME></STOCKITEM>`,
		"employee object":   `<EMPLOYEE NAME="Rohan Madeup" ACTION="Create"><NAME>Rohan Madeup</NAME></EMPLOYEE>`,
	}
	for what, x := range one {
		why := cannotSend(x)
		e := empEnv("All Masters", x)
		if err := checkAllowed(e); err == nil {
			t.Errorf("%s: the import is allowed", what)
		}
		if why == "" {
			t.Errorf("%s: the posting rule lets it through", what)
		} else if strings.ContainsAny(why, "<>") {
			t.Errorf("%s: the words are not plain: %s", what, why)
		}
	}
	if w := cannotSend(one["Alter"]); !strings.Contains(w, "never changed or deleted") {
		t.Errorf("Alter: %q", w)
	}
	if w := cannotSend(one["a PAN"]); !strings.Contains(w, "nothing else") {
		t.Errorf("an extra field: %q", w)
	}
	// the request: one master only, in the All Masters report only, never beside anything else
	for what, e := range map[string]string{
		"two employees":             empEnv("All Masters", empJS[0]+empJS[2]),
		"an employee and a ledger":  empEnv("All Masters", empJS[0]+`<LEDGER NAME="Rent" ACTION="Create"><NAME>Rent</NAME><PARENT>Indirect Expenses</PARENT></LEDGER>`),
		"a voucher and an employee": empEnv("Vouchers", finVoucher("ev1", fgParty, "EV-1", fgDate, fgAmt)+empJS[0]),
		"the Vouchers report":       empEnv("Vouchers", empJS[0]),
		"another company sign":      strings.Replace(empEnv("All Masters", empJS[0]), "<SVCURRENTCOMPANY>", "<SVCURRENTCOMPANY>&#7;", 1),
	} {
		if tallyRequestID(e) != employeeImportID {
			t.Errorf("%s: routed as %q", what, tallyRequestID(e))
		}
		if err := checkAllowed(e); err == nil {
			t.Errorf("%s: allowed", what)
		} else if !strings.Contains(err.Error(), "employee master") {
			t.Errorf("%s: %v", what, err)
		}
	}
}

// --- each employee its own master import, before the vouchers of the same posting
func TestR2525EmployeeOwnRequest(t *testing.T) {
	ms := []M{{"id": "e1", "xml": empJS[0]}, {"id": "e2", "xml": empJS[2]}}
	reqs := planImports(ms, []M{{"id": "v1", "xml": finVoucher("v1", fgParty, "V-1", fgDate, fgAmt)}})
	if len(reqs) != 3 || reqs[0].report != "All Masters" || reqs[1].report != "All Masters" || len(reqs[0].items) != 1 || len(reqs[1].items) != 1 || reqs[2].kind != "voucher" {
		t.Fatalf("requests: %+v", reqs)
	}
	q := newPostQueue(ms, []M{{"id": "v1", "xml": finVoucher("v1", fgParty, "V-1", fgDate, fgAmt)}})
	if r := q.next(); r.kind != "master" || r.report != "All Masters" || len(r.items) != 1 {
		t.Fatalf("the job's first part: %+v", r)
	}
}

// --- the caps: the heartbeat (body.caps, as server/tally-cloud capsOf reads it) and the local status reply
// (Bridge.st.caps)
func TestR2525Caps(t *testing.T) {
	lgSetup(t)
	has := func(v any) bool {
		for _, c := range arr(v) {
			if str(c) == "payrollEmployees" {
				return true
			}
		}
		return false
	}
	if b := beatBody(true, "open", "", nil, nil, nil); !has(b["caps"]) {
		t.Fatalf("the heartbeat's caps: %v", b["caps"])
	}
	if code, res := callLocal(t, "GET", "/status", "", ""); code != 200 || !has(res["caps"]) {
		t.Fatalf("/status caps: %d %v", code, res["caps"])
	}
}

// --- end to end on the stand Tally: created; the same again is Tally's line error ("already exists"), reported per
// master as a ledger's is; an Alter never reaches Tally
func TestR2525EmployeeCreated(t *testing.T) {
	f, _ := lgSetup(t)
	res, err := invokeImport(M{"company": zz, "guid": lgGUID, "masters": []any{M{"id": "dc-te-1", "xml": empJS[0]}, M{"id": "dc-te-2", "xml": empJS[1]}}})
	if err != nil {
		t.Fatal(err)
	}
	rs := arr(res["results"])
	if len(rs) != 2 {
		t.Fatalf("results: %v", rs)
	}
	for _, x := range rs {
		r := obj(x)
		if r["ok"] != true || str(r["kind"]) != "master" || toInt(r["created"]) != 1 {
			t.Fatalf("not created: %v", r)
		}
	}
	f.mu.Lock()
	n := 0
	for _, e := range f.emp {
		if (e.name == "Rohan Madeup" && e.parent == "Office Staff" || e.name == "Asha D'Souza & Co") && e.payroll && e.category == "Primary Cost Category" {
			n++
		}
	}
	f.mu.Unlock()
	if n != 2 || f.n("Import") != 2 {
		t.Fatalf("employees made %d, imports %d", n, f.n("Import"))
	}
	// again: Tally's own line error, said per master
	res, err = invokeImport(M{"company": zz, "guid": lgGUID, "masters": []any{M{"id": "dc-te-1", "xml": empJS[0]}}})
	if err != nil {
		t.Fatal(err)
	}
	r := obj(arr(res["results"])[0])
	if r["ok"] != false || r["refusedByTally"] != true || !strings.Contains(str(r["message"]), "already exists") {
		t.Fatalf("an employee Tally has: %v", r)
	}
	// an Alter: refused here, nothing sent
	before := f.n("Import")
	res, err = invokeImport(M{"company": zz, "guid": lgGUID, "masters": []any{M{"id": "dc-te-3", "xml": strings.Replace(empJS[2], `ACTION="Create"`, `ACTION="Alter"`, 1)}}})
	if err != nil {
		t.Fatal(err)
	}
	if r := obj(arr(res["results"])[0]); r["ok"] != false || !strings.Contains(str(r["message"]), "never changed or deleted") || f.n("Import") != before {
		t.Fatalf("an Alter: %v, imports %d", r, f.n("Import")-before)
	}
}

// --- the posting job (the cloud-relayed path): the employee first, then the voucher; each reported
func TestR2525EmployeeJob(t *testing.T) {
	f, _ := lgSetup(t)
	j, err := newPostJob(M{"jobId": "job-emp-1", "company": zz, "guid": lgGUID, "masters": []any{M{"id": "dc-te-9", "xml": empJS[2]}},
		"vouchers": []any{M{"id": "jv1", "xml": finVoucher("jv1", fgParty, "JV-1", today(), "10.00")}}})
	if err != nil {
		t.Fatal(err)
	}
	p := waitJob(t, str(j["id"]))
	got := map[string]M{}
	for _, x := range arr(p["results"]) {
		got[str(obj(x)["id"])] = obj(x)
	}
	if got["dc-te-9"]["ok"] != true || got["jv1"]["ok"] != true {
		t.Fatalf("the job: %v %v", p["status"], p["results"])
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.emp) == 0 || f.emp[len(f.emp)-1].name != "Meena Iyer" || !f.emp[len(f.emp)-1].payroll {
		t.Fatal("the employee was not made")
	}
	first := -1
	for i, b := range f.bodies {
		if strings.Contains(b, "Import Data") {
			if first < 0 && !strings.Contains(b, "<COSTCENTRE ") {
				t.Fatal("the voucher went before the employee master")
			}
			first = i
		}
	}
}
