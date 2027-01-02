package main

import (
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// --- 2.4.4 (the owner's decisions of 12-Oct-2026: payroll and salary TDS from Tally): the version; the allow-list's
// decision line ("allowed for 2.4.4 by the owner's decision of 2026-10-12") naming the new request, its twelve fields, the
// ledger requests' four fields, the two salary-payment fields kept, the fields never kept and the payroll voucher's 3 s,
// 2.4.3's decision kept as history; a dated "re-measured" line for 2.4.4; the table and its hash; the add-on unchanged
// from 2.4.3 (the data locations are not in 2.4.4); migration 74 add-only; the notes and the test sheet
func TestRelease244VersionAndDecisionLine(t *testing.T) {
	if BridgeVersion != "2.5.48" { // 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.41 (r2541version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go); 2.5.23 (r2523version_test.go); 2.5.22 (r2522version_test.go); 2.5.21 (r2521version_test.go); 2.5.20 (r2520version_test.go); 2.5.19 (r2519_test.go); 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go); 2.5.16 (r2516_test.go); 2.5.15 (r2515_test.go); 2.5.14 (r2514_test.go); 2.5.13 (r2513_test.go); 2.5.12 (r2512_test.go); 2.5.11 (r2511_test.go); 2.5.10 (r2510pick_test.go); 2.5.9 (fastmeasure_test.go); 2.5.8 (nocompany258_test.go); 2.5.7 (fastentries_test.go); 2.5.6 (firstread_test.go); 2.5.5 (ledgers255_test.go, loginport255_test.go); 2.5.4 (r254_test.go); 2.5.3 (r253owntally_test.go); 2.5.2 (stock251_test.go); 2.5.1 (r251openings_test.go); 2.5.0 (r250dated_test.go); 2.4.9 (r249batch_test.go); 2.4.8 (r248anyport_test.go); 2.4.7 (r247pair_test.go); 2.4.6 (r246pair_test.go); 2.4.5 (r245_test.go): kept as history
		t.Fatalf("BridgeVersion %s", BridgeVersion)
	}
	al := readText(filepath.Join("..", "docs", "tally-allowlist.md"))
	line := group(`(?m)^(First table: .*)$`, al, 1)
	want := []string{
		"as for 2.4.4: the owner's decision of 2026-10-12",
		empListID, "GUID, MASTERID, ALTERID, NAME, PARENT, CATEGORY, FORPAYROLL, ISEMPLOYEEGROUP, PANNUMBER, DATEOFJOIN, DEACTIVATIONDATE, DESIGNATION",
		"2,000 MasterIDs a request at most", "only payroll rows", "before anything is logged, stored or sent", "FinComEmployeeChanges not approved",
		"FinComLedgers", "FinComLedgerChanges", "FinComLedgerByName", "PAYTYPE, PAYSTATTYPE, ITCOMPONENT and FORPAYROLL",
		"ALLLEDGERENTRIES.BANKALLOCATIONS.BANKEMPLOYEENAME", "ALLLEDGERENTRIES.BANKALLOCATIONS.AMOUNT", "never ACCOUNTNUMBER, IFSCODE or PAYMENTFAVOURING",
		"FinComVoucherObject", "the request itself is unchanged byte for byte", "shape ce0e72f74e72", "up to 3 s", "payroll voucher",
		"every other request keeps 2 s", "one request in flight", "no date of birth, Aadhaar, bank or other personal field",
		"real TallyPrime 3.0, 4.1, 5.1, 6.2 and 7.1", "no AI",
		"as for 2.4.3: the owner's decision of 2026-10-11",
		"as for 2.4.2: the owner's decision of 2026-10-11",
		"as for 2.4.1: the owner's standing decision of 2026-10-06",
		"as for 2.4.0: the owner's decision of 2026-10-07"}
	for _, w := range want {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	for _, id := range []string{empListID, ledListID, ledChangesID, ledByNameID} {
		if !strings.Contains(line, shapeOf(allowListSamples()[id])) {
			t.Errorf("the decision line does not give %s's shape %s", id, shapeOf(allowListSamples()[id]))
		}
	}
	if !strings.Contains(al, "Table hash (SHA-256): "+allowListHash(allowListRows())) {
		t.Error("the table hash in the doc is not the table's")
	}
	if !regexp.MustCompile(`re-measured on 2026-10-12 for 2\.4\.4[^\n]*2\.4\.4 allowed by`).MatchString(al) {
		t.Error("no dated re-measured line for 2.4.4")
	}
	// every row the bridge sends measured (release-check step 5): the new one among them
	if a := tallyAllowList[empListID]; a.maxSec <= 0 || a.measuredOn == "" {
		t.Error("FinComEmployees is not measured")
	}
	tdl := readText(filepath.Join("addon", "FinComRecorder.tdl"))
	if strings.Contains(tdl, "|dp=") || strings.Contains(tdl, "vDP") {
		t.Error("the add-on writes the data folder (the data locations are not in 2.4.4)")
	}
	notes := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.4-notes.md"))), " ")
	for _, w := range []string{"2.4.4", empListID, "FORPAYROLL", "PAYTYPE", "PAYSTATTYPE", "ITCOMPONENT", "BANKEMPLOYEENAME", "3 s", "migration 74",
		"No AI in the bridge", "add-on unchanged from 2.4.3", "Annexure I", "Annexure II", "Form 16", "check before filing", "senior citizen", "date of birth"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.4.4 notes do not say %q", w)
		}
	}
	sheet := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.4-test-sheet.txt"))), " ")
	for _, w := range []string{"2.4.4", "FinComBridge-Setup-2.4.4.exe", "HOW TO ROLL BACK (go back to 2.4.3)", "TRIAL 244", "migration 74", "Payroll", "Employees"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.4.4 test sheet does not say %q", w)
		}
	}
}

// migration 74: add-only (no drop, no delete, no truncate), one transaction, the lock timeout, the one call added to 73's
// tally_ingest_details and nothing else of it changed
func TestRelease244Migration74AddOnly(t *testing.T) {
	m := readText(filepath.Join("..", "server", "tally-cloud", "migration-74-payroll.sql"))
	code := regexp.MustCompile(`(?m)--.*$`).ReplaceAllString(strings.ToLower(m), "")
	for _, bad := range []string{"drop ", "delete from", "truncate", "alter column", "birth", "aadha", "ifsc", "account_n"} {
		if strings.Contains(code, bad) {
			t.Errorf("migration 74 has %q", bad)
		}
	}
	if !strings.Contains(m, "begin;\nset local lock_timeout = '10s';") || !strings.HasSuffix(strings.TrimSpace(m), "commit;") {
		t.Error("migration 74 is not one transaction with the lock timeout")
	}
	fn := func(src string) string {
		return group(`(?s)create or replace function public\.tally_ingest_details\(p_book uuid, p_vouchers jsonb, p_keep boolean\).*?\$function\$(.*?)\$function\$`, src, 1)
	}
	m73 := fn(readText(filepath.Join("..", "server", "tally-cloud", "migration-73-tds-fields.sql")))
	m74 := fn(m)
	a73 := "  perform tally_ingest_tdstally(p_book, p_vouchers);     -- 73: each TDS payment's challan and the TDS references (bridge 2.4.3, the Day Book)\n"
	a74 := "  perform tally_ingest_salpay(p_book, p_vouchers);     -- 74: the salary paid to each employee (bridge 2.4.4, the Day Book)\n"
	if m73 == "" || m74 != strings.Replace(m73, a73, a73+a74, 1) {
		t.Error("migration 74's tally_ingest_details is not 73's text with the one line added")
	}
}
