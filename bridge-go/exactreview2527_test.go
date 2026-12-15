package main

// 2.5.27, the review of 82b041be4 ("ship with fixes", F1-F7): the exact names kept and used safely. Made-up names only.
import (
	"os"
	"strings"
	"testing"
	"time"
)

// F1: the first check after the update reads the payroll list at once (no gap), the counter moved or not; F2 (a): the
// counter moved and a kept name carries something hidden: read again without the gap
func TestExactReviewEmployeesRead(t *testing.T) {
	_, f, _ := led231Bridge(t)
	clock := time.Date(2026, 12, 12, 10, 0, 0, 0, time.Local)
	nowFn = func() time.Time { return clock }
	t.Cleanup(func() { nowFn = time.Now })
	pay244AddEmp(f, "Made Up Asha ", "", true, false, "ABCPR1234K") // a space at the end, as pasted
	pay244AddEmp(f, "Made Up Rohan", "", true, false, "ABCPK4321L")
	led231Numbers(t, f)
	if _, err := employeesCheck(zz); err != nil || f.n(empListID) != 2 {
		t.Fatalf("first read: %v, %d requests", err, f.n(empListID))
	}
	if !exactHasKind(zz, exEmployee) || !exactKindHidden(zz, exEmployee) {
		t.Fatal("the payroll list's exact names not kept")
	}
	// as a bridge before 2.5.27 left it: the list read and sent, no exact names kept; within the gap, counter unmoved
	key := companyKey(zz) + "|" + heldGUID(zz)
	e := empGet(key)
	delete(e, "exact")
	empPut(key, e)
	dir, _ := companyDir(zz)
	_ = os.Remove(exactFile(dir))
	_ = os.Remove(bakOf(exactFile(dir)))
	clock = clock.Add(time.Minute)
	if _, err := employeesCheck(zz); err != nil || f.n(empListID) != 4 {
		t.Fatalf("F1: the first check after the update did not read at once: %v, %d requests", err, f.n(empListID))
	}
	if !exactHasKind(zz, exEmployee) || !truthy(empGet(key)["exact"]) {
		t.Fatal("F1: read, yet nothing kept")
	}
	// the counter did not move: nothing asked
	clock = clock.Add(time.Minute)
	if _, _ = employeesCheck(zz); f.n(empListID) != 4 {
		t.Fatalf("asked with the counter unmoved: %d", f.n(empListID))
	}
	// F2 (a): the counter moves (the name retyped in Tally) within the gap: read at once while a kept name is hidden
	f.mu.Lock()
	f.emp[0].name = "Made Up Asha"
	f.alter++
	f.emp[0].alter = f.alter
	f.mu.Unlock()
	f.addLed("New Made Up Ledger", "Sundry Debtors", "0.00")
	led231Numbers(t, f)
	clock = clock.Add(2 * time.Minute)
	if _, err := employeesCheck(zz); err != nil || f.n(empListID) != 6 {
		t.Fatalf("F2 a: the retyped name not read again within the gap: %v, %d requests", err, f.n(empListID))
	}
	if exactKindHidden(zz, exEmployee) {
		t.Fatal("F2 a: the old hidden name still kept")
	}
	// nothing hidden kept now: the gap holds as before
	f.addLed("Another Made Up Ledger", "Sundry Debtors", "0.00")
	led231Numbers(t, f)
	clock = clock.Add(2 * time.Minute)
	if _, _ = employeesCheck(zz); f.n(empListID) != 6 {
		t.Fatalf("asked within the gap with nothing hidden: %d", f.n(empListID))
	}
}

// F2 (b): a voucher type or cost centre deleted in Tally is not kept: each kind replaced whole at a completed round only
func TestExactReviewBooksRound(t *testing.T) {
	exactHome(t)
	vt := func(names map[string]string) (string, []any) {
		b := "<ENVELOPE><COLLECTION>"
		for g, n := range names {
			b += `<VOUCHERTYPE NAME="` + n + `"><GUID>` + g + `</GUID><MASTERID>3</MASTERID></VOUCHERTYPE>`
		}
		a := b + "</COLLECTION></ENVELOPE>"
		rows, _ := vchTypeRowsOf(a)
		return a, rows
	}
	round := func(chunks ...map[string]string) M {
		ls := M{}
		for _, c := range chunks {
			a, rows := vt(c)
			ls["bm_voucherTypes"] = append(arr(ls["bm_voucherTypes"]), rows...)
			exactNoteBooks(ls, "voucherTypes", a, rows)
		}
		return ls
	}
	ls := round(map[string]string{"v-1": "Made Up Payroll&#13;&#10;"}, map[string]string{"v-2": "Made Up Journal"})
	exactNoteRound(exCo, ls) // not Done: nothing kept
	if exactHasKind(exCo, exVchType) {
		t.Fatal("a round not read whole was kept")
	}
	ls["bm_voucherTypesDone"] = true
	exactNoteRound(exCo, ls)
	o := exactOf(exCo, exGUID)
	if k := exactKind(o, exVchType); len(k) != 2 || str(k["v-1"]) != "Made Up Payroll\r\n" {
		t.Fatalf("the round's voucher types: %v", k)
	}
	// the next round: v-1 deleted in Tally: gone from the kept names (never merged chunk by chunk)
	ls = round(map[string]string{"v-2": "Made Up Journal"})
	ls["bm_voucherTypesDone"] = true
	exactNoteRound(exCo, ls)
	if k := exactKind(exactOf(exCo, exGUID), exVchType); len(k) != 1 || k["v-1"] != nil {
		t.Fatalf("a deleted voucher type kept: %v", k)
	}
	// a round that skipped the kind keeps what was there
	ls = M{"bm_voucherTypesDone": true, "bm_voucherTypesSkip": true}
	exactNoteRound(exCo, ls)
	if len(exactKind(exactOf(exCo, exGUID), exVchType)) != 1 {
		t.Fatal("a skipped kind replaced")
	}
}

// F2 (c): Tally says a rewritten name does not exist: the payroll list kept is dropped and read again
func TestExactReviewForgetOnRefusal(t *testing.T) {
	exactHome(t)
	exactSeed(t)
	key := companyKey(exCo) + "|" + exGUID
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	// a refusal for an entry not rewritten, or another reason: kept
	exactAfterReply(exCo, map[string]bool{"v-1": true}, []M{{"id": "v-2", "ok": false, "message": "Cost Centre 'X' does not exist!"}, {"id": "v-1", "ok": false, "message": "Voucher date is missing"}})
	if !exactHasKind(exCo, exEmployee) || !truthy(empGet(key)["exact"]) {
		t.Fatal("dropped for a refusal that was not about a rewritten name")
	}
	exactAfterReply(exCo, map[string]bool{"v-1": true}, []M{{"id": "v-1", "ok": false, "message": "", "lineErrors": []any{"Cost Centre 'Made Up One' does not exist!"}}})
	// next-fix-exact-rewrite: the name Tally named dropped and the list read again at the next check; the others kept
	if k := exactKind(exactOf(exCo, exGUID), exEmployee); k["g-crlf"] != nil || k["g-tab"] == nil || truthy(empGet(key)["exact"]) {
		t.Fatal("F2 c: the stale payroll list kept after Tally said the name does not exist")
	}
	// Tally's words name no kept employee: the whole list dropped, as before
	empPut(key, M{"sent": true, "exact": true, "after": 5})
	exactAfterReply(exCo, map[string]bool{"v-1": true}, []M{{"id": "v-1", "ok": false, "message": "Ledger does not exist!"}})
	if exactHasKind(exCo, exEmployee) || truthy(empGet(key)["exact"]) {
		t.Fatal("F2 c: the payroll list kept after a rewritten entry was refused")
	}
	if !exactHasKind(exCo, exCategory) {
		t.Fatal("F2 c: other kinds dropped too")
	}
}

// F3: a file that is there but cannot be read is never written over; it is written with its copy
func TestExactReviewDamagedFile(t *testing.T) {
	exactHome(t)
	exactSeed(t)
	dir, _ := companyDir(exCo)
	durableWaitAll() // the copy is written in the background
	if _, err := os.Stat(bakOf(exactFile(dir))); err != nil {
		t.Fatal("F3: no copy kept")
	}
	_ = os.WriteFile(exactFile(dir), []byte(`{"employee": {"g-1": "Made`), 0o644)
	_ = os.WriteFile(bakOf(exactFile(dir)), []byte(`not json`), 0o644)
	durableWaitAll()
	exactNoteWhole(exCo, exEmployee, map[string]string{"g-9": "Made Up Nine"})
	if b, _ := os.ReadFile(exactFile(dir)); string(b) != `{"employee": {"g-1": "Made` {
		t.Fatalf("F3: a damaged file written over: %s", b)
	}
	if exactIndexOf(exCo, exGUID) != nil || exactHasKind(exCo, exEmployee) {
		t.Fatal("F3: a damaged file used")
	}
}

// F4, F5, F6, F7: the marker alone as before; a master of exactly the posted name; another company's file; a centre's
// NAME anywhere in its allocation, a category only where a category is named
func TestExactReviewRewriteRules(t *testing.T) {
	exactHome(t)
	exactSeed(t)
	ix := exactIndexOf(exCo, exGUID)
	// F4: Tally's reserved-name marker alone: byte for byte as FinCom wrote it
	if e, w := ix.exact(lkCentre, "Made Up Four"); e != "Made Up Four" || w != "" {
		t.Errorf("F4: %q %q", e, w)
	}
	// F5: two that match once cleaned, one of them exactly the posted name: sent as posted, not refused
	if e, w := ix.exact(lkCentre, "Twin  Made Up"); e != "Twin  Made Up" || w != "" {
		t.Errorf("F5: %q %q", e, w)
	}
	if _, w := ix.exact(lkCentre, "Twin Made Up"); w == "" {
		t.Error("F5: the ambiguous name no longer refused")
	}
	// F6: the file of another company of the same name (another GUID): not used
	if exactIndexOf(exCo, "zz-other-guid") != nil {
		t.Error("F6: another company's exact names used")
	}
	// a file kept for another GUID (another company once held under this name): not used, and started afresh when the
	// company held now is read
	dir, _ := companyDir(exCo)
	o := exactOf(exCo, exGUID)
	o["guid"] = "zz-other-guid"
	_ = saveJSONBak(exactFile(dir), o)
	durableWaitAll()
	if exactIndexOf(exCo, exGUID) != nil {
		t.Error("F6: a file of another GUID used")
	}
	exactNoteWhole(exCo, exGroup, map[string]string{"gr-1": "Made Up Group"})
	if n := exactOf(exCo, exGUID); n == nil || n[exEmployee] != nil || len(exactKind(n, exGroup)) != 1 {
		t.Errorf("F6: the file not started afresh for the company held: %v", n)
	}
	// F7: a centre's NAME wherever in its allocation; a CATEGORY outside a category entry or allocation untouched
	x := "<VOUCHER VCHTYPE=\"Journal\" ACTION=\"Create\">\n<DATE>20261130</DATE>\n<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>Rent Made Up</LEDGERNAME>\n<AMOUNT>-10.00</AMOUNT>\n" +
		"<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Made Up Category</CATEGORY>\n<COSTCENTREALLOCATIONS.LIST>\n<AMOUNT>-10.00</AMOUNT>\n<NAME>Made Up One</NAME>\n</COSTCENTREALLOCATIONS.LIST>\n</CATEGORYALLOCATIONS.LIST>\n" +
		"</ALLLEDGERENTRIES.LIST>\n<UDF:MADEUP.LIST><CATEGORY>Made Up Category</CATEGORY></UDF:MADEUP.LIST>\n<NAME>Made Up One</NAME>\n</VOUCHER>\n"
	y, _, why := exactRewrite(exactIndexOfFresh(t), x)
	if why != "" || !strings.Contains(y, "<AMOUNT>-10.00</AMOUNT>\n<NAME>Made Up One&#13;&#10;</NAME>") || !strings.Contains(y, "<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Made Up Category&#9;</CATEGORY>") ||
		!strings.Contains(y, "<UDF:MADEUP.LIST><CATEGORY>Made Up Category</CATEGORY>") || !strings.Contains(y, "\n<NAME>Made Up One</NAME>\n</VOUCHER>") {
		t.Errorf("F7: %q\n%s", why, y)
	}
}

// the index read again after F6 started the file afresh
func exactIndexOfFresh(t *testing.T) *exactIndex {
	t.Helper()
	exactSeed(t)
	ix := exactIndexOf(exCo, exGUID)
	if ix == nil {
		t.Fatal("no index")
	}
	return ix
}
