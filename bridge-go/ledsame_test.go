package main

// next-oss-tallysync: the full masters read is skipped when Tally's master change number (ALTMSTID, the company check's)
// has not moved since the last complete round started (tally-database-loader's "no change found"); made-up data only.

import (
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
