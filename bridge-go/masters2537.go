package main

// 2.5.37 (next-bridge-masters; the owner's standing approval of 16-Dec-2026): Tally's masters (groups and ledgers) read
// automatically while the company is open in this user's own Tally; the owner, 19-Dec-2026: "should not result in
// hanging the system .. it should be precise .. done in one go". No new kind of request to Tally: only FinComCompany,
// FinComGroups, FinComLedgers and FinComLedgerIds, each under the 2 s stop, one in flight, postings first, the typing
// gate kept. No AI.
//   A. a read that ends with 0 ledgers is a failure (mastersFailed), never a complete round: ledAt is not set, nothing
//      goes to FinCom as the company's list (a real company always has ledgers: Cash, Profit & Loss A/c). An empty list
//      left held by a bridge before 2.5.37 is not "masters held"
//   B. the automatic reads (a retry after a failure, F's refresh) are at most 3 a company a day, 30 minutes apart, only
//      while Tally is idle; counted on disk (masters-auto.json). The day's tries used up after a failure: one plain line
//      for staff (the company's trouble) says why and what to do; tried again the next day (mastersretry.go)
//   C. masters are read only when the company check found the company in Tally's answer; otherwise "not open in this
//      Tally" (the company's trouble; not a masters failure, nothing counted) and nothing of the company is read
//   D. one go: FinComLedgerIds on every full read, in the same pass as the list; at the round's end Tally's MasterIDs
//      are compared with the ones read, and only the missing ones are read again by MasterID (FinComLedgers, the same
//      request over a narrower range), at most 10 requests of at most 200 ledgers in all, inside the run's own budget
//      and typing gate; never a whole-list re-read. The round's end tells FinCom Tally's count (of, tallyOf)
//   E. the reason of an empty answer says which list was empty and the head of Tally's answer (its tags, no values)
//   F. by day, a company open here whose last full read is over 24 h old is read in full once more (B's gate)

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

// E: an answer that named no group (or, a round through, no ledger)
type noMastersErr struct{ list, head string }

func (e *noMastersErr) Error() string {
	return errNoMasters.Error() + ": " + e.list + " came back empty (Tally's answer: " + or(e.head, "none") + ")"
}
func (e *noMastersErr) Unwrap() error { return errNoMasters }

func noMastersIn(list, raw string) error { return &noMastersErr{list, cutRunes(answerHead(raw), 160)} }

var (
	m37Mu    sync.Mutex
	ledEmpty = map[string]string{} // company key -> the head of the last ledger answer that named no ledger
	coListed = map[string]bool{}   // company key -> the last company check found the company in Tally's answer
	ledIds   = map[string]M{}      // company key -> {round, mids: map[int64]bool}: Tally's MasterIDs of the round (D)
	maFileMu sync.Mutex
)

func ledEmptyNote(company, raw string) {
	m37Mu.Lock()
	ledEmpty[companyKey(company)] = cutRunes(answerHead(raw), 160)
	m37Mu.Unlock()
}

func ledEmptyErr(company string) error {
	m37Mu.Lock()
	defer m37Mu.Unlock()
	return &noMastersErr{"the ledger list", ledEmpty[companyKey(company)]}
}

// C: what the company check found (safety.go)
func noteCoListed(company string, listed bool) {
	m37Mu.Lock()
	coListed[companyKey(company)] = listed
	m37Mu.Unlock()
}

func coCheckListed(company string) bool {
	m37Mu.Lock()
	defer m37Mu.Unlock()
	return coListed[companyKey(company)]
}

const notOpenHereWords = "not open in this Tally: Tally's company list does not name it now, so nothing of it is read (not a failed masters read)"

// --- B: the automatic reads of the day, on disk
func mastersAutoDayMax() int { return keepNum("MastersAutoDayMax", 3) }
func mastersAutoEvery() time.Duration {
	return time.Duration(keepNum("MastersAutoMin", 30)) * time.Minute
}
func mastersAutoFile() string { return sp("masters-auto.json") }

// today's automatic reads of the company (by the bridge's clock) and when the last one started
func mastersAutoToday(company string) (int, time.Time) {
	maFileMu.Lock()
	defer maFileMu.Unlock()
	e := obj(readObjFile(mastersAutoFile())[companyKey(company)])
	at, _ := parseTime(str(e["at"]))
	if str(e["day"]) != dcToday() {
		return 0, at
	}
	return toInt(e["n"]), at
}

func mastersAutoTried(company string) {
	maFileMu.Lock()
	defer maFileMu.Unlock()
	all := readObjFile(mastersAutoFile())
	if all == nil {
		all = M{}
	}
	k := companyKey(company)
	e := obj(all[k])
	n := 0
	if str(e["day"]) == dcToday() {
		n = toInt(e["n"])
	}
	all[k] = M{"company": company, "day": dcToday(), "n": n + 1, "at": nowFn().Format(time.RFC3339)}
	_ = saveFile(mastersAutoFile(), jsonText(all))
}

const mastersStopHead = "Tally gave no ledgers for "

// the plain line for staff once the day's tries are used up after a failure
func mastersStopWords(company, why string) string {
	what := "Tally said: " + cutRunes(why, 120)
	switch {
	case strings.Contains(why, "the ledger list came back empty"):
		what = "groups came, ledgers empty"
	case strings.Contains(why, "the group list came back empty"):
		what = "no groups came either"
	}
	// review B1: never the computer's own name in what goes to FinCom
	return fmt.Sprintf("%s%s on this computer (%s). Open the company in Tally and press Update from Tally; FinCom tries again by itself tomorrow.",
		mastersStopHead, company, what)
}

func isMastersStop(why string) bool { return strings.HasPrefix(why, mastersStopHead) }

// review C: the day's automatic masters reads used up after a failure (no read by itself until tomorrow)
func mastersAutoSpent(company string) bool {
	if obj(keepStateOf(company)["mastersFail"]) == nil {
		return false
	}
	n, _ := mastersAutoToday(company)
	return n >= mastersAutoDayMax()
}

// review C: every masters read a run nobody pressed makes (the retry, the "ledgers" wake, the nightly and daily
// catch-ups) counts against the same day's budget, once a run; after a failure with the budget used up it is not made
// (the entries are read all the same). A person's Update from Tally always reads them
func (k *keepRun) mastersAutoGate(company string) {
	if k.told["mfail:"+company] || k.told["mauto:"+company] || (k.kind == "now" && !k.short) {
		return
	}
	if mastersAutoSpent(company) {
		k.told["mfail:"+company] = true
		writeLog("Keeping " + company + ": its masters are not read by itself again today (" + mastersStopWords(company, str(obj(keepStateOf(company)["mastersFail"])["why"])) + ")")
		return
	}
	k.told["mauto:"+company] = true
	mastersAutoTried(company)
}

const mastersFreshWords = "its masters were read in full in the last 24 h"

// F: "" when a company with no failed read is due its full refresh by day (its last full read over 24 h old); else why not
func mastersRefreshWhyNot(st M) string {
	at, ok := parseTime(str(st["ledAt"]))
	switch {
	case !ok:
		return "no failed masters read" // never read here: the first read is the "ledgers" wake's or a person's
	case nowFn().Sub(at) < 24*time.Hour:
		return mastersFreshWords
	}
	if in, _ := nightWindow(nowFn()); in {
		return "the night's catch-up reads it"
	}
	return ""
}

// --- D: Tally's MasterIDs of the round (from FinComLedgerIds' answers, ledcount.go), kept in memory for the round's end
func ledIdsNote(company, round, raw string) {
	k := companyKey(company)
	m37Mu.Lock()
	defer m37Mu.Unlock()
	e := ledIds[k]
	if e == nil || str(e["round"]) != round {
		e = M{"round": round, "mids": map[int64]bool{}}
		ledIds[k] = e
	}
	mids := e["mids"].(map[int64]bool)
	for _, b := range reLedIDRow.FindAllString(reCmpInfo.ReplaceAllString(raw, ""), -1) {
		if m := toI64(tagNum(b, "MASTERID")); m > 0 {
			mids[m] = true
		}
	}
}

func ledIdsOf(company, round string) map[int64]bool {
	m37Mu.Lock()
	defer m37Mu.Unlock()
	if e := ledIds[companyKey(company)]; e != nil && str(e["round"]) == round {
		return e["mids"].(map[int64]bool)
	}
	return nil
}

const (
	ledFollowMaxMissing = 200 // more missing than this: not "a few missed", left to the next full read
	ledFollowMaxReqs    = 10
)

// D: the ledgers Tally listed (FinComLedgerIds) that the round's read did not bring (the ones known to hang Tally, st's
// ledPoison, left out), read again by MasterID in this same run; read (by GUID) gets what came. Never more than ledFollowMaxReqs requests, never past the run's budget or while
// someone types (holdNow); what is left stays for the next full read. Returns the requests made
func (k *keepRun) ledFollowUp(company, bf string, port int, dir string, st, ls M, read map[string]ledRow, inBudget func() bool) int {
	ids := ledIdsOf(company, str(ls["round"]))
	if len(ids) <= len(read) {
		return 0
	}
	have := map[int64]bool{}
	for _, r := range read {
		have[r.mid] = true
	}
	for _, m := range poisonMids(st) {
		have[m] = true // a ledger known to hang Tally (or over 2 s) is never asked again here: its own weekly retry does
	}
	var miss []int64
	for m := range ids {
		if !have[m] {
			miss = append(miss, m)
		}
	}
	if len(miss) == 0 {
		return 0
	}
	if len(miss) > ledFollowMaxMissing {
		writeLog(fmt.Sprintf("Keeping %s: Tally lists %d ledger(s) this read did not bring; too many to read one by one, left for the next full read", company, len(miss)))
		return 0
	}
	sort.Slice(miss, func(i, j int) bool { return miss[i] < miss[j] })
	var ranges [][2]int64 // runs of consecutive missing MasterIDs
	for _, m := range miss {
		if n := len(ranges); n > 0 && ranges[n-1][1] == m-1 {
			ranges[n-1][1] = m
		} else {
			ranges = append(ranges, [2]int64{m, m})
		}
	}
	reqs, got := 0, 0
	for _, rg := range ranges {
		if reqs >= ledFollowMaxReqs || (inBudget != nil && !inBudget()) || k.holdNow() != "" {
			writeLog(fmt.Sprintf("Keeping %s: %d of the missing ledger range(s) left for the next full read (one go: the run's limit)", company, len(ranges)-reqs))
			break
		}
		reqs++
		rows, _, err := readLedgerChunkAt(k.tc, company, bf, port, rg[0]-1, rg[1])
		if err != nil {
			if errors.Is(err, errRecorderStop) && rg[0] == rg[1] {
				// review: one ledger stopped at 2 s is recorded like any ledger that holds Tally (skipped, asked again
				// at a later night's run)
				addPoisonWhy(dir, st, rg[0], ledNameOf(dir, rg[0]), ledSlowWhy())
			}
			writeLog("Keeping " + company + ": reading the missing ledgers again stopped: " + err.Error())
			break
		}
		appendLedRead(dir, rows)
		for _, r := range rows {
			read[r.guid] = r
		}
		got += len(rows)
	}
	writeLog(fmt.Sprintf("Keeping %s: Tally lists %d ledger(s) the read missed; %d read again by MasterID (%d request(s))", company, len(miss), got, reqs))
	return reqs
}

// D: the round's end with Tally's own count (0: not counted this round)
func ledProgressEnd(company, round string, read, tallyOf int) {
	ledProgressSay(company, round, read, tallyOf, true, "", tallyOf)
}
