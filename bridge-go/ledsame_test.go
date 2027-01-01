package main

// next-oss-tallysync: the full masters read is skipped when Tally's master change number (ALTMSTID, the company check's)
// has not moved since the last complete round started (tally-database-loader's "no change found"); made-up data only.

import (
	"strings"
	"testing"
	"time"
)

func setAltM(company string, m int64) {
	altMu.Lock()
	companyAltsM[companyKey(company)] = m
	companyAlts[companyKey(company)] = 50
	companyAltsV[companyKey(company)] = true
	altMu.Unlock()
}

func fullRound(t *testing.T, port int, kind, id string) {
	t.Helper()
	k := newRun(kind, id)
	for i := 0; i < 50; i++ {
		if err := ledRound(t, k, port); err != nil {
			t.Fatal(err)
		}
		if str(readKeepState(syncFolder(zz))["ledRun"]) == id {
			return
		}
	}
	t.Fatal("the round did not end")
}

func TestLedgerListSkippedWhenMastersSame(t *testing.T) {
	f := ledgerTally(t, 30, `,"LedgerChunk":8,"LedgerSameDays":7`)
	dir := syncFolder(zz)
	st0 := readKeepState(dir)
	st0["guid"] = "co-guid-a" // the company check's, as a run's step sets it
	saveKeepState(dir, st0)
	setAltM(zz, 40)
	fullRound(t, f.port, "now", "r1")
	if st := readKeepState(dir); toI64(st["ledAltM"]) != 40 || str(st["ledFullAt"]) == "" {
		t.Fatalf("the round's master number not kept: %v %v", st["ledAltM"], st["ledFullAt"])
	}
	n := f.n(ledListID)

	// nothing changed in Tally's masters: no ledger request at all, the round counts as read
	fullRound(t, f.port, "now", "r2")
	if f.n(ledListID) != n || f.n(grpListID) != 1 {
		t.Fatalf("masters unchanged: %d more ledger request(s), %d group request(s)", f.n(ledListID)-n, f.n(grpListID))
	}
	if str(readKeepState(dir)["ledAt"]) == "" {
		t.Fatal("a skipped round is not noted as current")
	}

	// a master changed: read again
	setAltM(zz, 41)
	fullRound(t, f.port, "now", "r3")
	if f.n(ledListID) == n {
		t.Fatal("ALTMSTID moved but the ledger list was not read")
	}
	n = f.n(ledListID)

	// the same number, but the last real read is older than LedgerSameDays: read again
	st := readKeepState(dir)
	st["ledFullAt"] = time.Now().AddDate(0, 0, -8).Format("2006-01-02T15:04:05")
	saveKeepState(dir, st)
	fullRound(t, f.port, "now", "r4")
	if f.n(ledListID) == n {
		t.Fatal("a read over 7 days old was skipped")
	}
	n = f.n(ledListID)

	// Tally gave no change numbers this time: never skipped on a number held from before
	altUnknown(zz)
	fullRound(t, f.port, "now", "r5")
	if f.n(ledListID) == n {
		t.Fatal("skipped without Tally's numbers from this check")
	}
	n = f.n(ledListID)

	// the setting at 0: always read
	setAltM(zz, 41)
	setCfg("LedgerSameDays", 0)
	fullRound(t, f.port, "now", "r6")
	if f.n(ledListID) == n {
		t.Fatal("LedgerSameDays 0 still skipped")
	}

	// Connect Tally's "Import ledgers" (kind ledgers) always reads
	setCfg("LedgerSameDays", 7)
	n = f.n(ledListID)
	fullRound(t, f.port, "ledgers", "r7")
	if f.n(ledListID) == n {
		t.Fatal("the ledgers-only read was skipped")
	}
}

// review of bbc49bd14 (3): a restored backup or a company whose GUID was accepted anew can land on the same ALTMSTID:
// the skip needs the company GUID of the last full read too
func TestLedgerListSameNeedsSameCompanyGUID(t *testing.T) {
	f := ledgerTally(t, 20, `,"LedgerChunk":8,"LedgerSameDays":7`)
	dir := syncFolder(zz)
	setGUID := func(g string) {
		st := readKeepState(dir)
		st["guid"] = g
		saveKeepState(dir, st)
	}
	setAltM(zz, 30)
	setGUID("co-guid-a")
	fullRound(t, f.port, "now", "g1")
	if str(readKeepState(dir)["ledGuid"]) != "co-guid-a" {
		t.Fatalf("the round's company GUID not kept: %v", readKeepState(dir)["ledGuid"])
	}
	n := f.n(ledListID)
	fullRound(t, f.port, "now", "g2")
	if f.n(ledListID) != n {
		t.Fatal("same GUID and master number: read again")
	}
	setGUID("co-guid-b")
	fullRound(t, f.port, "now", "g3")
	if f.n(ledListID) == n {
		t.Fatal("another company GUID with the same ALTMSTID was skipped")
	}
	n = f.n(ledListID)
	setGUID("")
	fullRound(t, f.port, "now", "g4")
	if f.n(ledListID) == n {
		t.Fatal("skipped with no company GUID known")
	}
}

func setAltV(company string, v int64, given bool) {
	altMu.Lock()
	companyAlts[companyKey(company)] = v
	companyAltsV[companyKey(company)] = given
	altMu.Unlock()
}

// review of bbc49bd14 (1, 2): with ALTVCHID unchanged, a pressed Update now still reads the days from the last read's
// "today + 1" up to today (an entry saved then, dated later, was left out by that read), and unchanged needs the live
// number and the round's to agree
func TestQuickPlanUnchangedReadsDaysSinceLastRead(t *testing.T) {
	ledgerTally(t, 1, "")
	k := newRun("now", "q1")
	k.quick = true
	st := M{"from": "20260401", "readAlter": 100, "roundAt": time.Now().Add(-time.Hour).Format("2006-01-02T15:04:05"), "next": "20261230"}
	k.alter[zz] = 100
	setAltV(zz, 100, true)
	days, why, err := k.quickPlan(zz, 0, st, "20270101")
	if err != nil || why != "" || strings.Join(days, " ") != "20261230 20261231 20270101" {
		t.Fatalf("unchanged: days %v, why %q, err %v (want the days since the last read only)", days, why, err)
	}
	st["next"] = "20270102" // read today already: nothing
	if days, _, _ := k.quickPlan(zz, 0, st, "20270101"); days == nil || len(days) != 0 {
		t.Fatalf("unchanged, read today already: %v", days)
	}
	// the live number moved past the round's: not unchanged, the last 7 days as before
	setAltV(zz, 101, true)
	if days, _, _ := k.quickPlan(zz, 0, st, "20270101"); len(days) != 7 {
		t.Fatalf("live %d vs round %d: %v (want the last 7 days)", 101, 100, days)
	}
}
