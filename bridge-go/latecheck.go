package main

// next-bridge-late-recheck-1229: since migration 302 a posting can wait days for a bridge with the company open, and the
// bridge keeps only its own record (posted-ids.json, round 15), so an entry keyed into Tally by hand while its posting
// waited would go in twice. A posting queued more than lateAfter ago (by FinCom's age of it at the take, else when this
// computer took it; a posting of FinCom's queue that does not say counts as older) looks in Tally right before each part
// for that part's entries: TDSDeskDupCheck (2.1.4's duplicate check, already on the allow-list and pinned: one date's
// entries with their ledger lines), one date a request, under the 2 s stop, one request in flight (the posting's own
// turn); a date Tally does not answer whole is asked party by party (the same request with its party filter). An entry
// found there (its FinCom id, or the same party, date, amount and bill number: sameVoucher, 2.1.4's rule) is not sent and
// is reported "Already in Tally (voucher no. X, dd-mm-yyyy)" with Tally's GUID, as 2.1.4's check said it; one entry in
// Tally answers for one entry to send only. Tally not answering the look: nothing is sent, the posting waits and asks
// again; after lateTries failed looks of a date its entries are held for a person with words (2.5.19's held result),
// never posted blind, and that date is not asked again. A fresh posting asks nothing (round 15 unchanged).

import (
	"errors"
	"fmt"
	"html"
	"sort"
	"strings"
	"sync"
	"time"
)

const lateAfter = 30 * time.Minute

const lateWaitWords = "Waiting: this posting is older than 30 minutes, so FinCom first looks in Tally for entries keyed in meanwhile; Tally did not answer that look"

// when the posting was queued: queuedAt (FinCom's age of it at the take, ageSec, put on this computer's clock: a clock
// that is wrong never makes an older posting look fresh) or this computer's start, the earlier; a posting of FinCom's
// queue without one counts as older (looked at, never sent blind)
func lateJob(pl, p M, fromCloud bool) bool {
	q, err := time.Parse(time.RFC3339Nano, str(pl["queuedAt"]))
	if fromCloud && err != nil {
		return true
	}
	t0 := q
	if s, e := time.Parse(time.RFC3339Nano, str(p["startedAt"])); e == nil && (t0.IsZero() || s.Before(t0)) {
		t0 = s
	}
	return t0.IsZero() || time.Since(t0) >= lateAfter
}

// this worker run's looks: the Tally entries that already answered for an entry to send (by GUID, so a later look at the
// same date never lets one entry in Tally answer for two), and the looks of each date that failed in a row
type lateState struct {
	used  map[string]bool
	fails map[string]int
}

func newLateState() *lateState { return &lateState{used: map[string]bool{}, fails: map[string]int{}} }

// the looks of one date that may fail in a row before its entries are held for a person (asked again 15, 15, 30 and
// 45 s apart: about 2 minutes); never asked again after that in this run
const lateTries = 5

const lateHeldWords = "Not posted: this posting waited more than 30 minutes, and FinCom could not look in Tally for an entry keyed in meanwhile (Tally did not answer for that date). Look for it in Tally. If it is there, choose \"It is in Tally: mark posted (Tally id)\" in FinCom; if it is not, choose \"Not in Tally – post again\" once Tally is free."

// the looks going now (the dated gate lets exactly these through: tally.go)
var lateAsk sync.Map

func lateAsking(tc *TC, x string) bool {
	if tc == nil || !tc.lateLook || tc.limitMs <= 0 || tc.limitMs > 2000 {
		return false
	}
	a, z := pinDates(x)
	_, on := lateAsk.Load(x)
	return on && a != "" && a == z && x == dupCheckRequest(pinCo(x), a, pinQuoted(x, "$PartyLedgerName"))
}

// TDSDeskDupCheck for one date (and party), under the 2 s stop with the posting's priority; an error unless the answer
// is whole and of that date only
func lateAskTally(port int, company, date, party string) ([]vchKey, error) {
	tc := *fin
	tc.limitMs, tc.lateLook = resentLimitMs(), true
	x := dupCheckRequest(company, date, party)
	lateAsk.Store(x, true)
	raw, err := invokeTally(&tc, port, x, 5)
	lateAsk.Delete(x)
	if err != nil {
		return nil, err
	}
	if !wholeEnvelope(raw) || !goodDupAnswer(raw) {
		return nil, errors.New("Tally's answer could not be read whole: " + cut(flat(raw), 120))
	}
	var out []vchKey
	for _, v := range xmlDoc(raw).All("VOUCHER") {
		k := keyOfVoucher(v)
		if k.date != date {
			return nil, fmt.Errorf("Tally answered an entry of another date (%s) for %s", or(k.date, "none"), ddmmyyyy(date))
		}
		out = append(out, k)
	}
	return out, nil
}

// the date whole; not answered: party by party (each party's own request); a party that cannot be filtered on (none,
// or a quote in its name) leaves the look failed. shortcut: the party filter ($PartyLedgerName) does not return an
// entry keyed in with the party only among its ledger lines, which the whole date would (2.1.4's vouchersOnDate has the
// same limit); only after the whole date did not answer in 2 s

func lateReadDay(port int, company, date string, parties []string) ([]vchKey, error) {
	rows, err := lateAskTally(port, company, date, "")
	if err == nil {
		return rows, nil
	}
	var out []vchKey
	for _, party := range parties {
		if party == "" || strings.Contains(party, `"`) {
			return nil, err
		}
		r, e := lateAskTally(port, company, date, party)
		if e != nil {
			return nil, e
		}
		out = append(out, r...)
	}
	return out, nil
}

// the part about to go (items) looked for in Tally, one request a date (each date asked afresh: the part goes right
// after): the results of the entries not to send (found in Tally already, or held for a person after lateTries failed
// looks of their date). wait: a date's look failed (fewer than lateTries times): nothing of the part is to be sent, the
// posting waits and asks again
func lateLook(port int, company string, items []M, st *lateState) (results []M, wait error) {
	keys := map[string]vchKey{}
	need := map[string][]string{}
	for _, it := range items {
		vs := xmlDoc(str(it["xml"])).All("VOUCHER")
		if len(vs) == 0 {
			continue
		}
		k := keyOfVoucher(vs[0])
		if k.date == "" {
			continue // no date: cannotSend refused it already
		}
		keys[str(it["id"])] = k
		if party := html.UnescapeString(nt(vs[0], "PARTYLEDGERNAME")); !contains(need[k.date], party) { // (as vouchersOnDate)
			need[k.date] = append(need[k.date], party)
		}
	}
	var dates []string
	for d := range need {
		dates = append(dates, d)
	}
	sort.Strings(dates)
	rows := map[string][]vchKey{}
	held := map[string]string{}
	for _, d := range dates {
		if st.fails[d] >= lateTries {
			held[d] = "Tally did not answer for this date " + fmt.Sprint(st.fails[d]) + " times" // never asked again in this run
			continue
		}
		r, e := lateReadDay(port, company, d, need[d])
		if e == nil {
			st.fails[d] = 0
			rows[d] = r
			continue
		}
		st.fails[d]++
		why := tallyTrouble(e.Error())
		if st.fails[d] < lateTries {
			writeLog(fmt.Sprintf("  older posting: Tally could not be looked at for %s (%s; %d of %d); nothing sent, waiting", ddmmyyyy(d), why, st.fails[d], lateTries))
			return nil, fmt.Errorf("%s: %s", ddmmyyyy(d), why)
		}
		writeLog(fmt.Sprintf("  older posting: Tally could not be looked at for %s %d times (%s); its entries are held for a person, not sent", ddmmyyyy(d), st.fails[d], why))
		held[d] = why
	}
	for _, it := range items {
		id, x := str(it["id"]), str(it["xml"])
		k, ok := keys[id]
		if !ok {
			continue
		}
		if why, h := held[k.date]; h {
			results = append(results, resentHeld(id, company, port, lateHeldWords, ddmmyyyy(k.date)+": "+why))
			continue
		}
		selfOpt := entryOptional(x)
		hit, byTag := -1, false
		for i, e := range rows[k.date] {
			// an Optional voucher is not in the books (unless the entry is itself Optional); a cancelled one never
			if st.used[lateKey(e, k.date, i)] || e.cancelled || (e.optional && !selfOpt) {
				continue
			}
			if k.tag != "" && e.tag == k.tag {
				hit, byTag = i, true
				break
			}
			if hit < 0 && sameVoucher(k, e) {
				hit = i
			}
		}
		if hit < 0 {
			continue
		}
		e := rows[k.date][hit]
		st.used[lateKey(e, k.date, hit)] = true
		writeLog("  entry " + id + ": NOT SENT: the posting is older than 30 minutes and the entry is in Tally already: " + e.vtype + " no. " + e.number + " of " + ddmmyyyy(e.date) + " (GUID " + e.guid + ")")
		res := alreadyResult(id, company, port, e, byTag)
		res["late"] = true
		results = append(results, res)
	}
	return results, nil
}

// a Tally entry's key for lateState.used: its GUID, else its MasterID, else its place in the date's answer
func lateKey(e vchKey, date string, i int) string {
	if e.guid != "" {
		return e.guid
	}
	if e.masterID != "" {
		return "m:" + e.masterID
	}
	return fmt.Sprintf("%s#%d", date, i)
}

// every entry of the part was in the look made just before it
func lateCovers(looked map[string]bool, items []M) bool {
	for _, it := range items {
		if !looked[str(it["id"])] {
			return false
		}
	}
	return true
}
