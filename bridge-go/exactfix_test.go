package main

// next-fix-exact-rewrite (after bridge 2.5.28): a payroll voucher of 20 employees WITHOUT one employee (here the made-up
// "Made Up E6", whose name in Tally once ended with a hidden line break) was refused by Tally with "Cost Centre '…E6'
// does not exist!". Each way the exact-name rewrite (exactnames2527.go) could have put that employee into the voucher
// is tried here against the code, and the rules it must keep: a name is rewritten only one to one into the exact form of
// that same name (never a name the outgoing XML does not carry), and a kept name Tally no longer has is read again.
// Made-up names only.
import (
	"fmt"
	"html"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
)

const e6 = "Made Up E6"

// Tally's payroll list: twenty-one employees, E6 among them with a line break at its end; others with names that come
// close to E6's once case, spaces, punctuation or a prefix are left out; one more with a hidden tab
func fixEmployees() map[string]string {
	m := map[string]string{}
	for i := 1; i <= 21; i++ {
		m[fmt.Sprintf("g-e%d", i)] = fmt.Sprintf("Made Up E%d", i)
	}
	m["g-e6"] = e6 + "\r\n"
	m["g-e9"] = "Made Up\tE9"
	m["g-e61"] = "Made Up E61"          // E6 as a prefix
	m["g-e6k"] = "Made Up E6 Kumar"     // E6 and more
	m["g-e-6"] = "Made Up E-6"          // E6 with punctuation
	m["g-e_6"] = "Made Up E 6"          // E6 with a space inside
	m["g-mue"] = "MadeUp E6"            // E6 with a space taken out
	m["g-grp"] = "Made Up E6 Group\r\n" // an employee group
	return m
}

// the twenty posted (E6 left out), with the near names among them
func fixPosted() []string {
	var o []string
	for i := 1; i <= 21; i++ {
		if i == 6 {
			continue
		}
		o = append(o, fmt.Sprintf("Made Up E%d", i))
	}
	return append(o[:16], "Made Up E61", "Made Up E6 Kumar", "Made Up E-6", "Made Up E 6")
}

func fixSeed(t *testing.T, emps map[string]string) *exactIndex {
	t.Helper()
	exactNoteWhole(exCo, exEmployee, emps)
	// ledgers and a category whose names come close to E6's: a pay head, the payable, the category
	ans := exLedAnswer([][3]string{{"l-basic", "Basic Made Up&#13;&#10;", "Earnings for Employees"}, {"l-e6", "Made Up E6 &#13;&#10;", ""}, {"l-pay", "Salary Made Up Payable", ""}})
	lr, _ := ledRowsOf(ans)
	exactNoteLedgers(exCo, ans, lr)
	dir, _ := companyDir(exCo)
	held := map[string]ledRow{}
	for _, r := range lr {
		held[r.guid] = r
	}
	saveLedList(dir, held)
	exactNoteWhole(exCo, exCategory, map[string]string{"c-1": "Made Up Category\t", "c-e6": "Made Up E6\t"})
	ix := exactIndexOf(exCo, exGUID)
	if ix == nil {
		t.Fatal("no exact names kept")
	}
	return ix
}

var reFixEmp = regexp.MustCompile(`<EMPLOYEENAME>([^<]*)</EMPLOYEENAME>`)

func fixEmpNames(x string) []string {
	var o []string
	for _, m := range reFixEmp.FindAllStringSubmatch(x, -1) {
		o = append(o, html.UnescapeString(m[1]))
	}
	return o
}

// (a) keys that collide once cleaned, (b) a category, pay head or payable ledger near E6's name, (c) E6 absent: no
// posted name becomes E6, every name stays itself (one to one), and E6 is in no part of what goes
func TestExactFixNoNameBecomesAbsentEmployee(t *testing.T) {
	exactHome(t)
	ix := fixSeed(t, fixEmployees())
	posted := fixPosted()
	if len(posted) != 20 {
		t.Fatalf("posted %d", len(posted))
	}
	for _, cat := range []string{"Made Up Category", "Made Up E6"} {
		for _, head := range []string{"Basic Made Up", "Made Up E6"} {
			v := exVoucher("Salary Made Up Payable", cat, posted, head)
			if why := payrollVoucherShape(v); why != "" {
				t.Fatalf("FinCom's voucher refused: %s", why)
			}
			y, n, why := exactRewrite(ix, v)
			if why != "" {
				t.Fatal(why)
			}
			got := fixEmpNames(y)
			if len(got) != 20 {
				t.Fatalf("employees sent: %d", len(got))
			}
			for i, g := range got {
				want := posted[i]
				if want == "Made Up E9" {
					want = "Made Up\tE9"
				}
				if g != want {
					t.Errorf("employee %d: posted %q, sent %q", i+1, posted[i], g)
				}
				if exactKey(g) == exactKey(e6) {
					t.Errorf("E6 put into the voucher at %d (posted %q)", i+1, posted[i])
				}
			}
			if strings.Contains(y, "<EMPLOYEENAME>Made Up E6&#13;&#10;") {
				t.Error("E6's exact name in the voucher")
			}
			// the category and pay head named like E6 are their own kinds' (a category, a ledger): never the employee's name
			if cat == "Made Up E6" && !strings.Contains(y, "<CATEGORY>Made Up E6&#9;</CATEGORY>") {
				t.Errorf("the category: %s", cut(y, 900))
			}
			if head == "Made Up E6" && !strings.Contains(y, "<PAYHEADNAME>Made Up E6 &#13;&#10;</PAYHEADNAME>") {
				t.Errorf("the pay head: %s", cut(y, 900))
			}
			wantN := 1 + 20 // E9, and the pay head twenty times
			if cat == "Made Up Category" || cat == "Made Up E6" {
				wantN++ // the category
			}
			if n != wantN {
				t.Errorf("names changed: %d, want %d", n, wantN)
			}
		}
	}
}

// (c) the payroll list kept holds E6 with its old line break; in Tally it was retyped plain. E6 posted: sent with the
// stale line break (Tally refuses), the kept list dropped on that refusal and read again; E6 not posted: nothing of E6
func TestExactFixStaleNameAfterRetype(t *testing.T) {
	exactHome(t)
	ix := fixSeed(t, fixEmployees())
	with := append(fixPosted()[:19], e6)
	y, _, _ := exactRewrite(ix, exVoucher("Salary Made Up Payable", "Made Up Category", with, "Basic Made Up"))
	if !strings.Contains(y, "<EMPLOYEENAME>Made Up E6&#13;&#10;</EMPLOYEENAME>") {
		t.Fatal("the kept name not used")
	}
	key := companyKey(exCo) + "|" + exGUID
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	exactAfterReply(exCo, map[string]bool{"v-1": true}, []M{{"id": "v-1", "ok": false, "lineErrors": []any{"Cost Centre 'Made Up E6\r\n' does not exist!"}}})
	if truthy(empGet(key)["exact"]) || exactKind(exactOf(exCo, exGUID), exEmployee)["g-e6"] != nil {
		t.Fatal("the stale name kept after Tally said E6 does not exist")
	}
	// until the list is read again: E6 goes as FinCom wrote it; the other hidden names keep their exact form
	z, _, _ := exactRewrite(exactIndexOf(exCo, exGUID), exVoucher("Salary Made Up Payable", "Made Up Category", with, "Basic Made Up"))
	if !strings.Contains(z, "<EMPLOYEENAME>Made Up E6</EMPLOYEENAME>") || !strings.Contains(z, "<EMPLOYEENAME>Made Up&#9;E9</EMPLOYEENAME>") {
		t.Fatal("the stale name still used, or the others dropped with it")
	}
}

// (c, the reverse) the payroll list kept holds E6 plain; in Tally its name carries a line break again. E6 is sent as
// FinCom wrote it (nothing rewritten) and Tally refuses: the kept list must be read again, else every later posting of
// E6 is refused the same way until the gap runs out
func TestExactFixPlainKeptHiddenInTally(t *testing.T) {
	exactHome(t)
	emps := fixEmployees()
	emps["g-e6"] = e6
	fixSeed(t, emps)
	key := companyKey(exCo) + "|" + exGUID
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	// not rewritten, refused as a cost centre that does not exist, the name one of the kept list: read again
	exactAfterReply(exCo, map[string]bool{}, []M{{"id": "v-1", "ok": false, "message": "Cost Centre 'Made Up E6' does not exist!"}})
	if truthy(empGet(key)["exact"]) || exactKind(exactOf(exCo, exGUID), exEmployee)["g-e6"] != nil {
		t.Fatal("the payroll list not read again although Tally said a kept employee does not exist")
	}
	// a name the list never had (an employee FinCom has and Tally not): the list is not read again for it
	exactSeedEmployees(t, emps)
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	exactAfterReply(exCo, map[string]bool{}, []M{{"id": "v-1", "ok": false, "message": "Cost Centre 'Made Up Nobody' does not exist!"}, {"id": "v-2", "ok": false, "message": "Voucher date is missing"}})
	if !exactHasKind(exCo, exEmployee) || !truthy(empGet(key)["exact"]) {
		t.Fatal("the payroll list dropped for a name it never had")
	}
}

func exactSeedEmployees(t *testing.T, emps map[string]string) {
	t.Helper()
	exactNoteWhole(exCo, exEmployee, emps)
}

// the same GUID kept as an employee and as another cost centre (read at different times, under different names): the
// index holds one name for it, the payroll list's, every time (never the map's order)
func TestExactFixOneNamePerMaster(t *testing.T) {
	exactHome(t)
	fixSeed(t, fixEmployees())
	exactNoteWhole(exCo, exCentre, map[string]string{"g-e6": "Made Up E6 Old\r\n", "cc-1": "Made Up Branch"})
	for i := 0; i < 40; i++ {
		ix := exactIndexOf(exCo, exGUID)
		if e, w := ix.exact(lkCentre, "Made Up E6 Old"); w != "" || e != "Made Up E6 Old" {
			t.Fatalf("round %d: an old name of the employee still kept for it: %q %q", i, e, w)
		}
		if e, _ := ix.exact(lkCentre, e6); e != "Made Up E6&#13;&#10;" {
			t.Fatalf("round %d: E6: %q", i, e)
		}
	}
}

// never a name the outgoing XML does not carry. The same master named two ways in one entry (case, spaces) goes as
// Tally's one name (Tally takes both as it): not refused (review of 9a2342770), said in the log
func TestExactFixOneToOne(t *testing.T) {
	exactHome(t)
	logAt := fixLogSize()
	ix := fixSeed(t, fixEmployees())
	x := "<VOUCHER VCHTYPE=\"Journal\" ACTION=\"Create\">\n<DATE>20261130</DATE>\n<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>Salary Made Up Payable</LEDGERNAME>\n<AMOUNT>-20.00</AMOUNT>\n" +
		"<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Made Up Category</CATEGORY>\n" +
		"<COSTCENTREALLOCATIONS.LIST>\n<NAME>Made Up E6</NAME>\n<AMOUNT>-10.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n" +
		"<COSTCENTREALLOCATIONS.LIST>\n<NAME>made up  e6</NAME>\n<AMOUNT>-10.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n" +
		"</CATEGORYALLOCATIONS.LIST>\n</ALLLEDGERENTRIES.LIST>\n</VOUCHER>\n"
	y0, n0, why0 := exactRewrite(ix, x)
	if why0 != "" || n0 != 3 || strings.Count(y0, "<NAME>Made Up E6&#13;&#10;</NAME>") != 2 {
		t.Fatalf("the same master named two ways: %q %d %s", why0, n0, y0)
	}
	if l := fixLogSince(logAt); !strings.Contains(l, `exact names: "Made Up E6" and "made up  e6" in one entry are one employee or cost centre in Tally, sent as "Made Up E6\r\n"`) {
		t.Errorf("not said in the log:\n%s", l)
	}
	// each changed name, from and to, with the hidden characters shown
	y, ch, why := exactRewriteNames(ix, exVoucher("Salary Made Up Payable", "Made Up Category", []string{"Made Up E9", e6, "Made Up E1"}, "Basic Made Up"))
	if why != "" || !strings.Contains(y, "Made Up E6&#13;&#10;") {
		t.Fatal(why)
	}
	line := exactChangesLine(ch)
	for _, w := range []string{`"Made Up E6" → "Made Up E6\r\n"`, `"Made Up E9" → "Made Up\tE9"`, `"Basic Made Up" → "Basic Made Up\r\n" (3 times)`, `"Made Up Category" → "Made Up Category\t"`} {
		if !strings.Contains(line, w) {
			t.Errorf("the log line lacks %s: %s", w, line)
		}
	}
	if strings.Contains(line, "Made Up E1\"") {
		t.Errorf("an unchanged name listed: %s", line)
	}
}

// end to end: a posting of the twenty to a Tally that matches names exactly (as a real one does); what Tally gets
// is the twenty, and the log says which names were rewritten, or that none was
func TestExactFixPostEndToEnd(t *testing.T) {
	_, f, _ := led231Bridge(t)
	tally := map[string]bool{}
	for _, n := range fixEmployees() {
		tally[n] = true
	}
	tally["Made Up E6"] = true // retyped in Tally: plain now
	delete(tally, "Made Up E6\r\n")
	var sent []string
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if !strings.Contains(body, "EMPLOYEEENTRIES.LIST") {
			return false
		}
		f.mu.Lock()
		sent = append(sent, body)
		f.mu.Unlock()
		for _, n := range fixEmpNames(body) {
			if !tally[n] {
				_, _ = w.Write([]byte("<ENVELOPE><BODY><DATA><IMPORTRESULT><CREATED>0</CREATED><ALTERED>0</ALTERED><ERRORS>1</ERRORS><EXCEPTIONS>0</EXCEPTIONS></IMPORTRESULT><LINEERROR>Cost Centre &apos;" + esc(n) + "&apos; does not exist!</LINEERROR></DATA></BODY></ENVELOPE>"))
				return true
			}
		}
		return false
	}
	// the kept list: E6 with its old line break (stale)
	noteCompanyGUID(zz, b220CoGUID)
	exactNoteWhole(zz, exEmployee, fixEmployees())
	key := companyKey(zz) + "|" + heldGUID(zz)
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	logAt := fixLogSize()
	v := fixVch("pay-1", fixPosted())
	res, err := invokeImport(M{"company": zz, "guid": b220CoGUID, "vouchers": []any{M{"id": "pay-1", "xml": v}}})
	if err != nil {
		t.Fatal(err)
	}
	if r := obj(arr(res["results"])[0]); r["ok"] != true {
		t.Fatalf("the twenty without E6 refused: %v", r)
	}
	if len(sent) != 1 || strings.Contains(sent[0], "Made Up E6<") || strings.Contains(sent[0], "Made Up E6&#13;") {
		t.Fatalf("E6 sent to Tally: %d", len(sent))
	}
	if got := fixEmpNames(sent[0]); len(got) != 20 {
		t.Fatalf("Tally got %d employees", len(got))
	}
	log := fixLogSince(logAt)
	if !strings.Contains(log, `pay-1: names sent as Tally has them: "Made Up E9" → "Made Up\tE9"`) {
		t.Errorf("the log does not list the rewritten names:\n%s", log)
	}
	// E6 posted: sent with the stale line break, Tally refuses, the kept list dropped; the next posting sends it plain
	with := append(fixPosted()[:19], e6)
	res, _ = invokeImport(M{"company": zz, "guid": b220CoGUID, "vouchers": []any{M{"id": "pay-2", "xml": fixVch("pay-2", with)}}})
	if r := obj(arr(res["results"])[0]); r["ok"] == true || !strings.Contains(jsonText(r), "does not exist") {
		t.Fatalf("the stale name: %v", r)
	}
	if l := fixLogSince(logAt); !regexp.MustCompile(`pay-2: names sent as Tally has them: .*"Made Up E6" → "Made Up E6\\r\\n"`).MatchString(l) {
		t.Errorf("the log does not show E6's hidden line break:\n%s", l)
	}
	if exactKind(exactOf(zz, b220CoGUID), exEmployee)["g-e6"] != nil || truthy(empGet(key)["exact"]) {
		t.Fatal("the stale name kept")
	}
	res, _ = invokeImport(M{"company": zz, "guid": b220CoGUID, "vouchers": []any{M{"id": "pay-3", "xml": fixVch("pay-3", with)}}})
	if r := obj(arr(res["results"])[0]); r["ok"] != true {
		t.Fatalf("E6 after the list was dropped: %v", r)
	}
	l := fixLogSince(logAt)
	l = l[strings.Index(l, "voucher pay-3"):]
	if !strings.Contains(l, `pay-3: names sent as Tally has them: "Made Up E9" → "Made Up\tE9"`+"\n") && !strings.Contains(l, `pay-3: names sent as Tally has them: "Made Up E9" → "Made Up\tE9"`+"\r\n") {
		t.Errorf("pay-3's names:\n%s", l)
	}
	// nothing hidden kept at all: the posting's line says no name was rewritten
	dir, _ := companyDir(zz)
	_ = os.Remove(exactFile(dir))
	_ = os.Remove(bakOf(exactFile(dir)))
	logAt = fixLogSize()
	if res, _ = invokeImport(M{"company": zz, "guid": b220CoGUID, "vouchers": []any{M{"id": "pay-4", "xml": fixVch("pay-4", fixPosted()[:3])}}}); obj(arr(res["results"])[0])["ok"] != true {
		t.Fatalf("pay-4: %v", res)
	}
	if l := fixLogSince(logAt); !strings.Contains(l, "no hidden name kept; no name rewritten") || strings.Contains(l, "names sent as Tally has them") {
		t.Errorf("pay-4's log:\n%s", l)
	}
}

// a payroll voucher of these employees with its own FinCom id
func fixVch(id string, emps []string) string {
	return strings.Replace(exVoucher("Salary Made Up Payable", "Made Up Category", emps, "Basic Made Up"), "TDSDesk:zz-exact", "TDSDesk:zz-"+id, 1)
}

func fixLogSize() int64 {
	if fi, err := os.Stat(logFile()); err == nil {
		return fi.Size()
	}
	return 0
}

func fixLogSince(at int64) string {
	b, _ := os.ReadFile(logFile())
	if int64(len(b)) < at {
		return string(b)
	}
	return string(b[at:])
}
