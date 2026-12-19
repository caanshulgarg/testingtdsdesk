// next-fix-mastersread (staging, a shared Windows server: the first read of a linked company's masters ended 3 s after
// it began with "Tally gave no masters for this company", and nothing asked again though the company stayed open for 30
// more minutes): while a linked company is open in this user's own Tally and FinCom holds no masters of it after a failed
// read (mastersFail, ledgers.go), the light check (every 10 minutes per open company, startpoint.go) asks for one more
// read of it: an Update from Tally of that company alone, as a run nobody pressed (runReq.short: each request under the
// 2 s stop, the company list and check too; not while someone works in Tally, giving up after 2 minutes held; not while
// reading is paused). Only the requests every read makes (no new request to Tally). Never while another read or a
// posting goes (a posting goes first).
// 2.5.37 (next-bridge-masters; the owner, 19-Dec-2026: "retries ... should not result in hanging the system .. it should
// be precise .. done in one go"): these automatic reads (the retry after a failed read, and by day the full read of a
// company whose last one is over 24 h old) are at most MastersAutoDayMax (3) a company a day, at least MastersAutoMin
// (30) minutes apart and after the last failure, only while Tally is idle (nobody typing, no posting or read going, Tally
// not backed off, not busy with a person's request, within the background's share of Tally's time). The count is kept in
// masters-auto.json, so a restart does not start it again. The day's last retry failed: one plain line for staff on
// FinCom's masters line (the company's trouble) says why and what to do; tried again the next day (masters2537.go)
package main

import (
	"fmt"
	"sync"
	"time"
)

var (
	mrMu    sync.Mutex
	mrTold  = map[string]string{}    // company key -> the last reason a retry was not asked (said once)
	mrAt    = map[string]time.Time{} // company key -> when its last retry was started (its run counts the read, review C)
	mrStart = func(r runReq) bool { return startKeepRun(r) }
	// the port of this bridge's own Tally with the company open ("" : yes; else why not; tests replace it)
	mrOwnTally = func(company string, port int) string {
		_, why := ledOwnPort(company, heldGUID(company), port)
		return why
	}
)

// the cloud's links as last answered (cloudLinksHeld), readable without cloudMu
func linkedHeld(company string) bool {
	cloudLinksMu.Lock()
	defer cloudLinksMu.Unlock()
	return cloudLinksHeld[company] || cloudLinksHeld[coTrim(company)]
}

// "" when one more read of the company's masters is due now; else why not
func mastersRetryWhyNot(company string, port int) string {
	st := keepStateOf(company)
	switch {
	case !keepOn():
		return "keeping the books in step is off"
	case paused():
		return "background reading is paused"
	case readStopped():
		return "reading from Tally is stopped on this computer"
	case !cloudOn():
		return "FinCom's cloud is not set"
	case !linkedHeld(company):
		return "not linked in FinCom"
	}
	f := obj(st["mastersFail"])
	if f == nil {
		if why := mastersRefreshWhyNot(st); why != "" {
			return why
		}
	} else if dir, err := companyDir(company); err == nil && mastersHeld(dir, st) {
		return "its masters are held"
	}
	n, last := mastersAutoToday(company)
	mrMu.Lock()
	if t := mrAt[companyKey(company)]; t.After(last) {
		last = t
	}
	mrMu.Unlock()
	if f != nil {
		if t, ok := parseTime(str(f["at"])); ok && t.After(last) {
			last = t
		}
	}
	switch {
	case n >= mastersAutoDayMax() && f != nil:
		return mastersStopWords(company, str(f["why"]))
	case n >= mastersAutoDayMax():
		return fmt.Sprintf("read %d times by itself today", n)
	case !last.IsZero() && nowFn().Sub(last) < mastersAutoEvery() && !last.After(nowFn()):
		return "asked again " + last.Format("15:04")
	case keepRunning():
		return "a read is going"
	case postingGoing():
		return "a posting goes first"
	case typingInTally():
		return "someone is typing in Tally"
	case leaseHeldHere(company):
		return "this bridge holds the company for a posting"
	case !anyBackoff().IsZero():
		return "Tally is left alone for now after it did not answer"
	case userWaiting(port) || !keepRoom(port):
		return "Tally is busy"
	}
	return mrOwnTally(company, port)
}

// after the light check of a company open in Tally (startpoint.go): one more masters read when due; true when started
func mastersRetryAfterLightCheck(company string, port int) bool {
	key := companyKey(company)
	if why := mastersRetryWhyNot(company, port); why != "" {
		mrMu.Lock()
		say := mrTold[key] != why && why != "no failed masters read" && why != mastersFreshWords && why != "its masters are held" && why != "not linked in FinCom"
		mrTold[key] = why
		mrMu.Unlock()
		if say {
			writeLog("Masters of " + company + ": not read again now (" + why + ")")
			if isMastersStop(why) {
				setKeepTrouble(company, why) // the plain line on FinCom's masters line, until the next day's try
			}
		}
		return false
	}
	f := obj(keepStateOf(company)["mastersFail"])
	mrMu.Lock()
	mrTold[key], mrAt[key] = "", nowFn() // (the run counts its masters read in masters-auto.json: keepRun.mastersAutoGate)
	mrMu.Unlock()
	if f == nil {
		writeLog("Masters of " + company + ": the last full read is over 24 h old; the company is open in this user's own Tally and Tally is idle, so they are read in full once more")
		return mrStart(runReq{kind: "now", only: []string{company}, why: "masters' last full read over 24 h old", short: true})
	}
	writeLog(fmt.Sprintf("Masters of %s: FinCom holds none and the last read failed (%s); the company is open in this user's own Tally, so they are read once more", company, str(f["why"])))
	return mrStart(runReq{kind: "now", only: []string{company}, why: "masters not in FinCom after a failed read", short: true})
}
