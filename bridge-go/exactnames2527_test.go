package main

// 2.5.27 (exactnames2527.go): master names posted exactly as Tally holds them. Made-up names only.
import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

const (
	exCo   = "ZZ Exact Names Co"
	exGUID = "zz-exact-guid-0001"
)

func exactHome(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	oldC, oldH := ConfigPath, Home
	t.Cleanup(func() { durableWaitAll(); ConfigPath, Home = oldC, oldH; loadConfigRO(); exactBeatAt = time.Time{} })
	ConfigPath, Home = filepath.Join(dir, "tds-bridge.config.json"), dir
	exactBeatAt = time.Time{}
	_ = os.MkdirAll(filepath.Join(dir, "sync"), 0o755)
	_ = os.WriteFile(ConfigPath, []byte(`{}`), 0o644)
	loadConfig() // the log in the test's own folder, never the package's
	noteCompanyGUID(exCo, exGUID) // the company's Tally GUID, as the company check holds it
}

// Tally's answers, as its export writes them (names with &#13;&#10;, &#9;, &#4;, &#160;)
func exEmpAnswer(names map[string]string) string {
	b := "<ENVELOPE><COLLECTION>"
	i := 0
	for g, n := range names {
		i++
		b += `<COSTCENTRE NAME="` + n + `"><GUID>` + g + `</GUID><MASTERID>` + strings.Repeat("1", i) + `</MASTERID><ALTERID>1</ALTERID><PARENT>&#4; Primary</PARENT>` +
			`<CATEGORY>&#4; Primary Cost Category</CATEGORY><FORPAYROLL>Yes</FORPAYROLL></COSTCENTRE>`
	}
	return b + "</COLLECTION></ENVELOPE>"
}

func exLedAnswer(rows [][3]string) string {
	b := "<ENVELOPE><COLLECTION>"
	for _, r := range rows {
		b += `<LEDGER NAME="` + r[1] + `"><GUID>` + r[0] + `</GUID><MASTERID>5</MASTERID><ALTERID>5</ALTERID><PARENT>Indirect Expenses</PARENT><PAYTYPE>` + r[2] + `</PAYTYPE></LEDGER>`
	}
	return b + "</COLLECTION></ENVELOPE>"
}

// a payroll voucher in FinCom's shape (cleaned names), one pay head an employee
func exVoucher(payable, cat string, emps []string, head string) string {
	v := `<VOUCHER VCHTYPE="Payroll" ACTION="Create" OBJVIEW="` + payrollView + `">` + "\n" +
		"<DATE>20261130</DATE>\n<EFFECTIVEDATE>20261130</EFFECTIVEDATE>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>" + payable + "</PARTYLEDGERNAME>\n" +
		"<PERSISTEDVIEW>" + payrollView + "</PERSISTEDVIEW>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<VCHENTRYMODE>" + payrollMode + "</VCHENTRYMODE>\n<NARRATION>TDSDesk:zz-exact | Salary for Nov 2026</NARRATION>\n" +
		"<LEDGERENTRIES.LIST>\n<LEDGERNAME>" + payable + "</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>Yes</ISPARTYLEDGER>\n<AMOUNT>" + strconv.Itoa(1000*len(emps)) + ".00</AMOUNT>\n</LEDGERENTRIES.LIST>\n" +
		"<CATEGORYENTRY.LIST>\n<CATEGORY>" + cat + "</CATEGORY>\n"
	for i, e := range emps {
		v += "<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>" + e + "</EMPLOYEENAME>\n<EMPLOYEESORTORDER>" + strconv.Itoa(i+1) + "</EMPLOYEESORTORDER>\n<AMOUNT>-1000.00</AMOUNT>\n" +
			"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>" + head + "</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>1</PAYHEADSORTORDER>\n<AMOUNT>-1000.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n</EMPLOYEEENTRIES.LIST>\n"
	}
	return v + "</CATEGORYENTRY.LIST>\n</VOUCHER>\n"
}

// the bridge's reads: the payroll list, the ledgers (a pay head among them) and the cost categories, as the keep run
// and the employees' read keep them
func exactSeed(t *testing.T) {
	t.Helper()
	emps := map[string]string{
		"g-crlf":  "Made Up One&#13;&#10;",  // a line break at the end, as Tally's export shows it
		"g-tab":   "Made&#9;Up Two",         // a tab
		"g-two":   "Made  Up Three",         // two spaces
		"g-mark":  "&#4; Made Up Four",      // the reserved-name marker
		"g-nbsp":  "Made Up&#160;Five",      // a no-break space
		"g-plain": "Made Up Six",            // nothing hidden
		"g-tw1":   "Twin Made Up&#13;&#10;", // two that match once cleaned
		"g-tw2":   "Twin  Made Up",
	}
	rows, _, _ := empRowsOf(exEmpAnswer(emps))
	if len(rows) != len(emps) {
		t.Fatalf("employees read: %d", len(rows))
	}
	ex := map[string]string{}
	for _, r := range rows {
		if strings.ContainsAny(r.name, "\r\n\t\x04") || r.name != strings.TrimSpace(r.name) {
			t.Fatalf("the cleaned name carries a hidden character: %q", r.name)
		}
		for _, f := range r.arr() {
			if s, ok := f.(string); ok && strings.ContainsAny(s, "\r\n\x04") {
				t.Fatalf("the cloud's row carries Tally's raw name: %q", s)
			}
		}
		ex[r.guid] = or(r.raw, r.name)
	}
	if ex["g-crlf"] != "Made Up One\r\n" || ex["g-mark"] != "\x04 Made Up Four" || ex["g-nbsp"] != "Made Up\u00a0Five" || ex["g-tab"] != "Made\tUp Two" {
		t.Fatalf("Tally's exact names not kept: %q", ex)
	}
	exactNoteWhole(exCo, exEmployee, ex)
	ans := exLedAnswer([][3]string{{"l-basic", "Basic Made Up&#13;&#10;", "Earnings for Employees"}, {"l-pay", "Salary Made Up Payable ", ""}, {"l-rent", "Rent Made Up", ""}})
	lr, _ := ledRowsOf(ans)
	exactNoteLedgers(exCo, ans, lr)
	dir, _ := companyDir(exCo)
	held := map[string]ledRow{}
	for _, r := range lr {
		held[r.guid] = r
	}
	saveLedList(dir, held)
	cats := `<ENVELOPE><COLLECTION><COSTCATEGORY NAME="Made Up Category&#9;"><GUID>c-1</GUID><MASTERID>9</MASTERID></COSTCATEGORY></COLLECTION></ENVELOPE>`
	cr, _ := costCatRowsOf(cats)
	ls := M{"bm_costCategories": cr, "bm_costCategoriesDone": true}
	exactNoteBooks(ls, "costCategories", cats, cr)
	exactNoteRound(exCo, ls)
}

func TestExactNamesPayroll(t *testing.T) {
	exactHome(t)
	exactSeed(t)
	ix := exactIndexOf(exCo, exGUID)
	if ix == nil {
		t.Fatal("no exact names kept")
	}
	v := exVoucher("Salary Made Up Payable", "Made Up Category", []string{"Made Up One", "Made Up Two", "Made Up Three", "Made Up Four", "Made Up Five", "Made Up Six"}, "Basic Made Up")
	if why := payrollVoucherShape(v); why != "" {
		t.Fatalf("FinCom's voucher refused before: %s", why)
	}
	y, n, why := exactRewrite(ix, v)
	if why != "" {
		t.Fatal(why)
	}
	for _, w := range []string{"<EMPLOYEENAME>Made Up One&#13;&#10;</EMPLOYEENAME>", "<EMPLOYEENAME>Made&#9;Up Two</EMPLOYEENAME>", "<EMPLOYEENAME>Made  Up Three</EMPLOYEENAME>",
		"<EMPLOYEENAME>Made Up Four</EMPLOYEENAME>" /* the reserved-name marker alone: as FinCom wrote it (F4) */, "<EMPLOYEENAME>Made Up&#160;Five</EMPLOYEENAME>", "<EMPLOYEENAME>Made Up Six</EMPLOYEENAME>",
		"<PAYHEADNAME>Basic Made Up&#13;&#10;</PAYHEADNAME>", "<PARTYLEDGERNAME>Salary Made Up Payable </PARTYLEDGERNAME>", "<CATEGORY>Made Up Category&#9;</CATEGORY>",
		"<LEDGERNAME>Salary Made Up Payable </LEDGERNAME>" /* 2.5.30: the party line's ledger, rewritten as the party */, "<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>", "<NARRATION>TDSDesk:zz-exact | Salary for Nov 2026</NARRATION>"} {
		if !strings.Contains(y, w) {
			t.Errorf("not as Tally holds it: %q", w)
		}
	}
	if n != 4+6+2+1 { // four employees, the pay head six times, the payable twice (the party and its line, 2.5.30) and the category
		t.Errorf("names changed: %d", n)
	}
	if why := payrollVoucherShape(y); why != "" {
		t.Fatalf("the voucher with Tally's exact names refused: %s", why)
	}
	env := payrollEnv(y)
	if err := checkAllowed(env); err != nil {
		t.Fatalf("the request refused: %v", err)
	}
	if w := tallyASCII(y); !strings.Contains(w, "Made Up&#160;Five") || !strings.Contains(w, "Made Up One&#13;&#10;") {
		t.Error("the no-break space or the line break not sent as Tally exports it")
	}
	// nothing hidden anywhere: sent byte for byte as before
	if z, n, why := exactRewrite(ix, exVoucher("Rent Made Up", "Made Up Category", []string{"Made Up Six"}, "Rent Made Up")); why != "" || n != 1 || !strings.Contains(z, "<PARTYLEDGERNAME>Rent Made Up</PARTYLEDGERNAME>") {
		t.Errorf("a plain name changed: %d %q", n, why)
	}
	// two masters that match once cleaned: never guessed, refused plainly
	_, _, why = exactRewrite(ix, exVoucher("Salary Made Up Payable", "Made Up Category", []string{"Twin Made Up"}, "Basic Made Up"))
	if !strings.Contains(why, "2 employee or cost centres are named “Twin Made Up”") || !strings.Contains(why, "cannot tell which one is meant") {
		t.Errorf("an ambiguous name: %q", why)
	}
	// no file: nothing changes
	if exactIndexOf("ZZ No Such Co", exGUID) != nil {
		t.Error("an index for a company with nothing kept")
	}
	if z, n, why := exactRewrite(nil, v); z != v || n != 0 || why != "" {
		t.Error("no index changed the voucher")
	}
}

func TestExactNamesJournalAndMasters(t *testing.T) {
	exactHome(t)
	exactSeed(t)
	ix := exactIndexOf(exCo, exGUID)
	b, err := os.ReadFile(filepath.Join("..", "tests", "fixtures", "payroll_journal_centres.xml"))
	if err != nil {
		t.Fatal(err)
	}
	x := strings.ReplaceAll(strings.ReplaceAll(string(b), "<NAME>Made Up Two</NAME>", "<NAME>Made Up Three</NAME>"), "<LEDGERNAME>Basic Salary</LEDGERNAME>", "<LEDGERNAME>Basic Made Up</LEDGERNAME>")
	y, _, why := exactRewrite(ix, x)
	if why != "" {
		t.Fatal(why)
	}
	if !strings.Contains(y, "<NAME>Made Up One&#13;&#10;</NAME>") || !strings.Contains(y, "<NAME>Made  Up Three</NAME>") || !strings.Contains(y, "<LEDGERNAME>Basic Made Up&#13;&#10;</LEDGERNAME>") {
		t.Fatalf("the journal's names not as Tally holds them: %s", cut(y, 900))
	}
	if why := cannotSend(y); why != "" {
		t.Fatalf("the journal refused: %s", why)
	}
	if err := checkAllowed(importEnvelope("Vouchers", zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+y+"</TALLYMESSAGE>")); err != nil {
		t.Fatalf("the plain Import refused: %v", err)
	}
	// a new employee: its own name FinCom's, its category as Tally holds it
	m := `<COSTCENTRE NAME="Made Up Seven" ACTION="Create">` + "\n<NAME.LIST>\n<NAME>Made Up Seven</NAME>\n</NAME.LIST>\n<CATEGORY>Made Up Category</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n"
	my, n, why := exactRewrite(ix, m)
	if why != "" || n != 1 || !strings.Contains(my, `<COSTCENTRE NAME="Made Up Seven"`) || !strings.Contains(my, "<CATEGORY>Made Up Category&#9;</CATEGORY>") || employeeMasterShape(my) != "" {
		t.Fatalf("the new employee: %d %q %q %s", n, why, employeeMasterShape(my), my)
	}
	// a ledger renamed clean in Tally: no longer rewritten
	ans := exLedAnswer([][3]string{{"l-basic", "Basic Made Up", "Earnings for Employees"}})
	lr, _ := ledRowsOf(ans)
	exactNoteLedgers(exCo, ans, lr)
	if z, _, _ := exactRewrite(exactIndexOf(exCo, exGUID), x); !strings.Contains(z, "<LEDGERNAME>Basic Made Up</LEDGERNAME>") {
		t.Error("a ledger tidied in Tally still sent with its old hidden line break")
	}
	// the page's warning: the hidden names, never one with only Tally's reserved-name marker
	exactBeatAt = time.Time{}
	got := jsonText(exactBeat())
	if !strings.Contains(got, `"Made Up One\r\n"`) || !strings.Contains(got, `"employee"`) || strings.Contains(got, "Made Up Four") || strings.Contains(got, "Made Up Six") {
		t.Errorf("the beat's hidden names: %s", got)
	}
}

// the checks take an escaped line break, tab or marker inside a master's name, and nowhere else
func TestExactNamesValidators(t *testing.T) {
	v := exVoucher("Salary Payable&#13;&#10;", "Primary Cost Category&#9;", []string{"Made Up One&#13;&#10;", "&#4; Made Up Two", "Made Up&#160;Three"}, "Basic&#13;&#10;")
	if why := payrollVoucherShape(v); why != "" {
		t.Fatalf("escaped control characters in names refused: %s", why)
	}
	bad := map[string]string{
		"a line break in the narration": strings.Replace(v, "Salary for Nov 2026</NARRATION>", "Salary for&#13;&#10;Nov 2026</NARRATION>", 1),
		"a bell in a name":              strings.Replace(v, "Made Up One&#13;&#10;", "Made Up One&#7;", 1),
		"a NUL in a name":               strings.Replace(v, "Made Up One&#13;&#10;", "Made Up One&#0;", 1),
		"a name of a line break only":   strings.Replace(v, "Made Up One&#13;&#10;", "&#13;&#10;", 1),
		"a hex reference":               strings.Replace(v, "Made Up One&#13;&#10;", "Made Up One&#xD;&#xA;", 1),
		"a reference in an amount":      strings.Replace(v, "<AMOUNT>-1000.00</AMOUNT>", "<AMOUNT>-1000.00&#13;</AMOUNT>", 1),
		"a reference in the date":       strings.Replace(v, "<DATE>20261130</DATE>", "<DATE>20261130&#10;</DATE>", 1),
		"a raw line break in a name":    strings.Replace(v, "Made Up One&#13;&#10;", "Made Up One\r\n", 1),
		"twice once cleaned":            strings.Replace(v, "&#4; Made Up Two", "Made Up One", 1),
		"a no-break space typed in":     strings.Replace(v, "&#4; Made Up Two", "Made Up\u00a0Two", 1),
	}
	for w, x := range bad {
		if x == v {
			t.Fatalf("%s: the case did not change the voucher", w)
		}
		if payrollVoucherShape(x) == "" {
			t.Errorf("%s: taken", w)
		}
	}
	// the employee master: its group and category may carry them; its own new name may not
	m := `<COSTCENTRE NAME="Made Up Eight" ACTION="Create">` + "\n<NAME.LIST>\n<NAME>Made Up Eight</NAME>\n</NAME.LIST>\n<PARENT>Made Up Group&#13;&#10;</PARENT>\n<CATEGORY>&#4; Primary Cost Category</CATEGORY>\n<FORPAYROLL>Yes</FORPAYROLL>\n</COSTCENTRE>\n"
	if why := employeeMasterShape(m); why != "" {
		t.Fatalf("the employee master with Tally's exact group refused: %s", why)
	}
	if employeeMasterShape(strings.ReplaceAll(m, "Made Up Eight", "Made Up Eight&#13;&#10;")) == "" {
		t.Error("a new employee's own name with a line break taken")
	}
}
