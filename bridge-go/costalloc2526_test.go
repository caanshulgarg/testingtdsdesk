package main

// 2.5.26 (next-fix-payroll-xml): a journal's lines to Tally's payroll ledgers split by employee. The bridge takes FinCom's
// payroll journal with its employees exactly as the app builds it (tests/fixtures/payroll_journal_centres.xml, made by
// tests/run_payroll_journal_xml.js from app/src/lib/asstEntries.js) and refuses a split that is not a whole break-up of
// its line, in plain words, before anything is sent. Made-up names only.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCostAllocJournal(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "tests", "fixtures", "payroll_journal_centres.xml"))
	if err != nil {
		t.Fatal(err)
	}
	x := string(b)
	if why := cannotSend(x); why != "" {
		t.Fatalf("the payroll journal with its employees refused: %s", why)
	}
	env := importEnvelope("Vouchers", zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+x+"</TALLYMESSAGE>")
	if err := checkAllowed(env); err != nil || tallyRequestID(env) != "Import" {
		t.Fatalf("the plain Import refuses it: %v (%s)", err, tallyRequestID(env))
	}
	// a journal with no split at all: untouched
	plain := reCaCat.ReplaceAllString(x, "")
	if strings.Contains(plain, "COSTCENTRE") || costAllocShape(plain) != "" || cannotSend(plain) != "" {
		t.Fatalf("a journal with no split is not untouched: %q", cut(plain, 200))
	}
	bad := map[string]string{
		"a share a paisa short":            strings.Replace(x, "<AMOUNT>-18000.11</AMOUNT>", "<AMOUNT>-18000.10</AMOUNT>", 1),
		"a share of the other sign":        strings.Replace(x, "<AMOUNT>1800.00</AMOUNT>", "<AMOUNT>-1800.00</AMOUNT>", 1),
		"a share of nought":                strings.Replace(x, "<AMOUNT>-30000.00</AMOUNT>", "<AMOUNT>0.00</AMOUNT>", 1),
		"an employee with no name":         strings.Replace(x, "<NAME>Made Up One</NAME>", "<NAME> </NAME>", 1),
		"no category":                      strings.Replace(x, "<CATEGORY>Primary Cost Category</CATEGORY>", "<CATEGORY></CATEGORY>", 1),
		"the category's sign not the line": strings.Replace(x, "<CATEGORY>Primary Cost Category</CATEGORY>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>", "<CATEGORY>Primary Cost Category</CATEGORY>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>", 1),
		"a split outside a ledger line":    strings.Replace(x, "</VOUCHER>", "<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n</CATEGORYALLOCATIONS.LIST>\n</VOUCHER>", 1),
		"a centre outside its category":    strings.Replace(x, "</CATEGORYALLOCATIONS.LIST>\n</ALLLEDGERENTRIES.LIST>", "</CATEGORYALLOCATIONS.LIST>\n<COSTCENTREALLOCATIONS.LIST>\n<NAME>X</NAME>\n<AMOUNT>-1.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n</ALLLEDGERENTRIES.LIST>", 1),
		"a centre with another field":      strings.Replace(x, "<NAME>Made Up One</NAME>\n", "<NAME>Made Up One</NAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n", 1),
		"an employee twice in a category":  strings.Replace(x, "<NAME>Made Up Two</NAME>", "<NAME>made up  ONE</NAME>", 1),
		"lower-case tags":                  strings.Replace(x, "<COSTCENTREALLOCATIONS.LIST>", "<costcentreallocations.list>", 1),
	}
	for why, y := range bad {
		if costAllocShape(y) == "" || cannotSend(y) == "" {
			t.Errorf("%s: accepted", why)
		}
		e := importEnvelope("Vouchers", zz, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+y+"</TALLYMESSAGE>")
		if checkAllowed(e) == nil {
			t.Errorf("%s: accepted by the plain Import's pin", why)
		}
	}
	if !strings.Contains(cannotSend(bad["a share a paisa short"]), "does not add up to its ledger line") {
		t.Error("the refusal is not in plain words")
	}
}
