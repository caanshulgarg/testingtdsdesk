package main

// FinCom Bridge next-fix-tally-stable: Tally stability fixes (research_notes/Tally stabilisation: bridge-audit.md G1-G8,
// github.md A-D) and the owner's item E. No new kind of request to Tally, no Tally setting touched, one request in
// flight as before:
//   - G2: open/closed from the port test no longer flaps: a request in flight (or one Tally is still on) is open without a
//     test; an open port is called closed only after two failed tests 5 s apart, or when the Tally program is gone
//     (ports.go tallyPortOpen)
//   - G3: a Tally that opens again, or another Tally program on the port, owes no small check and carries no "not
//     answering since" mark: a new Tally process cannot still be on the old request (ports.go openCompaniesCachedOnce)
//   - G4: one log line for each open <-> closed change, with why (noteFlip); only port numbers, no computer or login name
//   - G5: at a wake the port results and the small checks owed go; a timeout across a sleep marks nothing (sleptSince)
//   - G1: the words only: a background read "told to stop" (Tally finishes what it is on first); a posting's status says
//     what Tally is finishing and since when. The hold's length is unchanged
//   - G6: one reply read at most 256 MB
//   - G8: a posting in flight is not "busy" within its own time
//   - C: the not-answering state says to look for a message box in Tally (nothing is closed by the bridge)
//   - E: Tally connecting to a company (first seen open, opened again, linked in FinCom) queues one full masters round of
//     the existing masters-only kind (ledgers, short: no day book; background rules, postings first, 2 s stop) with ledSame
//     bypassed, at most once per company per ConnectMastersMin (60) minutes, never while a posting goes

import (
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"
)

var portFailAt = map[int]time.Time{} // G2: port -> the first failed port test of an open Tally (openMu)

// --- G4: each change said once, with why
var (
	flipMu   sync.Mutex
	flipSeen = map[string]bool{}
	procGone = map[int]bool{} // G3: port -> the Tally program was seen not running since the port last opened
)

// the first look only notes the state; a change after it is one log line
func noteFlip(key string, open bool, line string) {
	flipMu.Lock()
	was, had := flipSeen[key]
	flipSeen[key] = open
	flipMu.Unlock()
	if had && was != open {
		writeLog(line)
	}
}

func noteTallyGone(port int) {
	flipMu.Lock()
	procGone[port] = true
	flipMu.Unlock()
}

func noteTallyFlip(port int, open bool, why string) {
	to := map[bool]string{true: "closed -> open", false: "open -> closed"}[open]
	noteFlip(fmt.Sprintf("tally:%d", port), open, fmt.Sprintf("Tally %d: %s (%s)", port, to, why))
}

// --- G3
// only a new Tally process (another PID on the port, or the Tally program not running in between: procGone); the same
// process whose port test failed and came back may still be on the old request
func reopenedPort(port int, newProc bool) {
	flipMu.Lock()
	gone := procGone[port]
	delete(procGone, port)
	flipMu.Unlock()
	if !newProc && !gone {
		return
	}
	if needProbe(port) || readObjFile(stuckFile()) != nil {
		writeLog(fmt.Sprintf("Tally %d opened again (or another Tally program holds its port): no small check owed, no 'not answering' mark kept", port))
	}
	clearProbe(port)
	clearTallyStuck(port)
}

// --- G5
// (a small check owed from before the sleep stays owed: that Tally may be stuck on a message box; a timeout across the
// sleep owes none: sleptSince)
func tallyAfterWake(to time.Time) {
	forgetTallyOpen()
}

// whether the computer slept while a request sent at t0 waited, by the heartbeat's own signs (beatWait): the wall clock
// ran 5 s ahead of the monotonic one, or moved 30 s past the request's longest wait (a timer that fired at the wake)
func sleptSince(t0 time.Time, x string, timeoutSec int) bool {
	wall := wallNow().Sub(t0.Round(0))
	lim := timeoutSec
	if lim <= 0 {
		lim = 120
	}
	if m := tallyMaxSec(); lim > m && !isImportRequest(x) {
		lim = m
	}
	return wall-monoNow().Sub(t0) > 5*time.Second || wall > time.Duration(lim+30)*time.Second
}

// --- G1
const giveWayWords = "a background read was told to stop so FinCom's request goes next; Tally finishes what it is on first (one request at a time), and the read resumes afterwards from where it was"

// "Waiting for Tally to finish <request> since hh:mm" for the oldest request Tally is still on ("" when none)
func earlierWaitLine() string {
	earlierMu.Lock()
	defer earlierMu.Unlock()
	var o *abandonSlot
	for _, s := range earlier {
		if o == nil || s.at.Before(o.at) {
			o = s
		}
	}
	if o == nil {
		return ""
	}
	return fmt.Sprintf("Waiting for Tally to finish %s (since %s)", waitWhat(o.id), o.at.Format("15:04"))
}

// next-fix-wait-words: what Tally is finishing, in staff's words (no id->words map existed; the allow-list's purposes
// are long sentences); any request not named here is "an earlier request"
var waitWhatOf = func() map[string]string {
	m := map[string]string{}
	for w, ids := range map[string][]string{
		"reading the ledger list": {ledListID, ledChangesID, ledByNameID, ledIdsID, "TDSDeskLedgers", "TDSDeskNames"},
		"reading entries": {"Day Book", "TDSDeskVchHeads", dayHeadsID, dayPartID, vchBatchID, vchObjectID, vchByNumberID, "TDSDeskKeepList",
			sliceID, masterCheckID, tagCheckID, dupCheckID, fastHeadsID, fastBatchID, parkedID},
		"reading masters": {grpListID, "TDSDeskGroups", "TDSDeskGroupNames", natListID, empListID, vchTypesID, costCentresID, costCatsID,
			billOpenID, gstRegsID, groupClosingID, stockID, stockPosID},
		"checking the company": {"TDSDeskCompanies", "TDSDeskCompanyInfo", "FinComCompany", "FinComFree", cnReportID},
		"an earlier posting":   {"Import", payrollImportID, employeeImportID, fixVoucherID, fixLedgerID},
	} {
		for _, id := range ids {
			m[id] = w
		}
	}
	return m
}()

func waitWhat(id string) string { return or(waitWhatOf[id], "an earlier request") }

// --- G6
var tallyReplyMax int64 = 256 << 20
var errReplyTooBig = errors.New("Tally's answer is over 256 MB, too large to read; nothing of it was used")

// --- G8: port -> a posting's own wait (seconds), while it is in flight (busyMu)
var inflightPost = map[int]int{}

func setInflightPost(port, sec int) {
	if sec <= 0 {
		sec = 120
	}
	busyMu.Lock()
	inflightPost[port] = sec
	busyMu.Unlock()
}
func inflightAt(port int) bool {
	busyMu.Lock()
	defer busyMu.Unlock()
	_, at := inflight[port]
	return at
}

// a request this run sent is still at Tally (a hold read from disk after a restart is not: that Tally may be gone)
func earlierLive(port int) bool {
	earlierMu.Lock()
	defer earlierMu.Unlock()
	s := earlier[port]
	return s != nil && s.until.IsZero()
}

// how long a request may be at Tally before it reads "busy": TallyBusySec (8); a posting 60 s (TallyPostBusySec: a
// normal 50-line posting answers well within it, one stuck on a message box shows busy after it)
func busyAfter(port int) time.Duration {
	d := time.Duration(keepNum("TallyBusySec", 8)) * time.Second
	busyMu.Lock()
	_, post := inflightPost[port]
	busyMu.Unlock()
	if pd := time.Duration(keepNum("TallyPostBusySec", 60)) * time.Second; post && pd > d {
		return pd
	}
	return d
}

// --- C
const notRespondingWords = "Tally not responding — check the Tally window for an open message box"

// --- E: masters read in full when Tally connects to a company
var (
	connMu     sync.Mutex
	connAt     = map[string]time.Time{} // companyKey -> when a connect last forced the read
	connForce  = map[string]bool{}      // companyKey -> ledSame bypassed until the full read is done
	connOpen   = map[string]bool{}      // companyKey -> open at the last company list
	connLoaded bool                     // connect-masters.json read into connAt (once a run)
	// the run's start (tests set it); nil: startKeepRun, and under go test nothing (as askAfreshBg: no run a test did
	// not ask for)
	connStart func(runReq) bool
)

var connRun func(runReq) bool

func init() { connRun = startKeepRun } // (set here: startKeepRun reaches the company list, which reaches connNote)

func connReset() {
	connMu.Lock()
	connAt, connForce, connOpen, connLoaded = map[string]time.Time{}, map[string]bool{}, map[string]bool{}, false
	connMu.Unlock()
	if syncDir() != "" {
		_ = os.Remove(sp("connect-masters.json"))
	}
}

// (under connMu)
func connSave() {
	if syncDir() == "" {
		return
	}
	o := M{}
	for k, t := range connAt {
		o[k] = t.Format("2006-01-02T15:04:05")
	}
	_ = saveFile(sp("connect-masters.json"), jsonText(o))
}
func connEvery() time.Duration { return time.Duration(keepNum("ConnectMastersMin", 60)) * time.Minute }

func connForced(company string) bool {
	connMu.Lock()
	defer connMu.Unlock()
	return connForce[companyKey(company)]
}
func connForceDone(company string) {
	connMu.Lock()
	delete(connForce, companyKey(company))
	connMu.Unlock()
}

// a fresh company list: each company open now that was not at the last list (the bridge's first list too) is a connect
func connNote(l []M, partial bool) {
	if postingGoing() {
		return // postings first: the next list looks again
	}
	cur := map[string]string{}
	for _, s := range l {
		if s["skipped"] != true && s["ok"] == true {
			for _, c := range sessCompanies(s) {
				if n := str(c["name"]); n != "" {
					cur[companyKey(n)] = n
				}
			}
		}
	}
	var fresh []string
	connMu.Lock()
	for k, n := range cur {
		if !connOpen[k] {
			fresh = append(fresh, n)
		}
	}
	if !partial {
		connOpen = map[string]bool{}
	}
	for k := range cur {
		connOpen[k] = true
	}
	connMu.Unlock()
	for _, n := range fresh {
		mastersConnect(n, "Tally connected to the company")
	}
}

// one full masters round for a company Tally connected to; false when none was queued (why: the rules below)
func mastersConnect(company, why string) bool {
	// (a company never read here is left to its first read, as before: wakeLedgers' "now" run; the masters-only run has
	// nothing to compare with and would read nothing, keep.go kind "ledgers")
	if !keepOn() || paused() || postingGoing() || keepStateOf(company) == nil || mastersAutoSpent(company) {
		return false
	}
	k := companyKey(company)
	connMu.Lock()
	if !connLoaded && syncDir() != "" { // the last ones across a restart too (connect-masters.json): a restart loop is no storm
		connLoaded = true
		for fk, v := range readObjFile(sp("connect-masters.json")) {
			if t, ok := parseTime(str(v)); ok {
				if _, had := connAt[fk]; !had {
					connAt[fk] = t
				}
			}
		}
	}
	at, ok := connAt[k]
	if ok && nowFn().Sub(at) < connEvery() {
		connMu.Unlock()
		return false
	}
	connAt[k], connForce[k] = nowFn(), true
	connSave()
	connMu.Unlock()
	start := connStart
	if start == nil {
		start = connRun
		if testing.Testing() {
			start = func(runReq) bool { return false }
		}
	}
	// next-fix-connect-masters-only: the masters-only run (kind "ledgers": groups, natures, the books' masters, the ledger
	// count and list; it stops before the day book, keep.go), each request under the 2 s stop (short)
	if !start(runReq{kind: "ledgers", only: []string{company}, why: why + ": its masters read in full", short: true}) {
		connMu.Lock()
		delete(connAt, k)
		delete(connForce, k)
		connSave()
		connMu.Unlock()
		return false
	}
	writeLog(fmt.Sprintf("Keeping %s: %s; its masters are read in full once (not again for %d minutes)", company, why, int(connEvery().Minutes())))
	return true
}
