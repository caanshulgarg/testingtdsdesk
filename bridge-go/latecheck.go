package main

// next-bridge-late-recheck-1229: since migration 302 a posting can wait days for a bridge with the company open, and the
// bridge keeps only its own record (posted-ids.json, round 15), so an entry keyed into Tally by hand while its posting
// waited would go in twice. A posting queued more than lateAfter ago (FinCom's queuedAt, else when this computer took it;
// a posting of FinCom's queue that does not say when it was queued counts as older) looks in Tally before each part for
// what it still has to send: TDSDeskDupCheck (2.1.4's duplicate check, already on the allow-list and pinned: one date's
// entries with their ledger lines), one date a request, under the 2 s stop, one request in flight (the posting's own
// turn); a date Tally does not answer whole is asked party by party (the same request with its party filter). An entry
// found there (its FinCom id, or the same party, date, amount and bill number: sameVoucher, 2.1.4's rule) is not sent and
// is reported "Already in Tally (voucher no. X, dd-mm-yyyy)" with Tally's GUID, as 2.1.4's check said it; one entry in
// Tally answers for one entry to send only. Tally not answering the look: nothing is sent, the posting waits and asks
// again (never posted blind). A fresh posting asks nothing (round 15 unchanged).

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

const lateAfter = 30 * time.Minute

const lateWaitWords = "Waiting: this posting is older than 30 minutes, so FinCom first looks in Tally for entries keyed in meanwhile; Tally did not answer that look"

// when the posting was queued: FinCom's queuedAt or this computer's start, the earlier; a posting of FinCom's queue
// without a readable queuedAt counts as older (looked at, never sent blind)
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

// one date's entries in Tally as looked at, and which of them already answered for an entry to send
type lateRead struct {
	rows []vchKey
	used map[int]bool
	at   time.Time
}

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
// or a quote in its name) leaves the look failed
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

// the entries to send (items) looked for in Tally: those found there (results) and the rest (left). A date looked at
// within lateAfter is not asked again (seen: this worker run's looks). err: Tally could not be looked at for a date,
// nothing of the part is to be sent
func lateLook(port int, company string, items []M, seen map[string]*lateRead) (left, results []M, err error) {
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
		if r := seen[k.date]; r != nil && time.Since(r.at) < lateAfter {
			continue
		}
		if party := nt(vs[0], "PARTYLEDGERNAME"); !contains(need[k.date], party) {
			need[k.date] = append(need[k.date], party)
		}
	}
	var dates []string
	for d := range need {
		dates = append(dates, d)
	}
	sort.Strings(dates)
	for _, d := range dates {
		rows, e := lateReadDay(port, company, d, need[d])
		if e != nil {
			writeLog("  older posting: Tally could not be looked at for " + ddmmyyyy(d) + " (" + tallyTrouble(e.Error()) + "); nothing sent, waiting")
			return nil, nil, fmt.Errorf("%s: %s", ddmmyyyy(d), tallyTrouble(e.Error()))
		}
		seen[d] = &lateRead{rows: rows, used: map[int]bool{}, at: time.Now()}
	}
	for _, it := range items {
		id, x := str(it["id"]), str(it["xml"])
		k, ok := keys[id]
		r := seen[k.date]
		if !ok || r == nil {
			left = append(left, it)
			continue
		}
		selfOpt := entryOptional(x)
		hit, byTag := -1, false
		for i, e := range r.rows {
			// an Optional voucher is not in the books (unless the entry is itself Optional); a cancelled one never
			if r.used[i] || e.cancelled || (e.optional && !selfOpt) {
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
			left = append(left, it)
			continue
		}
		r.used[hit] = true
		e := r.rows[hit]
		writeLog("  entry " + id + ": NOT SENT: the posting is older than 30 minutes and the entry is in Tally already: " + e.vtype + " no. " + e.number + " of " + ddmmyyyy(e.date) + " (GUID " + e.guid + ")")
		res := alreadyResult(id, company, port, e, byTag)
		res["late"] = true
		results = append(results, res)
	}
	return left, results, nil
}
