// FinCom Bridge 2.5.39 (branch next-parked-read; the owner, 19-Dec-2026, offered a separate test script for his test company:
// "Rather than this give me something in my own client or dont give just make it live and will check there only"):
// FinCom sees Tally's parked entries.
//
// TallyPrime 3.0 and later keep an entry it set aside on import (its reply said "exceptions") outside the books, as an
// "error voucher" (Alt+O (Import) > Exceptions). FinCom's other reads (Day Book, FinComTag, the voucher collections) never
// see those. The ONE request added, "FinComParked": an Export Collection whose inline TDL (inside the request only; nothing
// is loaded into Tally and no setting changed) asks Tally's ErrorVouchers collection of ONE company for GUID, DATE,
// VOUCHERTYPENAME, VOUCHERNUMBER, NARRATION and ERRORTYPE. Tally's help names the collection (TDL Error Object
// Framework, Release 3); whether it answers over XML is not known until the first real run, so two documented forms are
// tried in order on a company's first look, and the one that gave rows is kept for that company (parked.json):
//
//	0: TYPE ErrorVouchers, CHILDOF Import   1: TYPE "ErrorVouchers : Import"
//
// (The independent review: plain TYPE ErrorVouchers, every voucher error of every activity, is not asked: it is not shown
// to be narrower than form 0, and Tally's work for it is not bounded by the bridge's 2 s stop.)
//
// No form answers (an error, no such collection, a pre-3.0 Tally), or every form answers empty while the cloud says
// entries are held: "Tally can't list parked entries here", sent to the cloud, and the company not asked again for 7 days.
//
// When: only for a company FinCom's cloud names in the heartbeat answer (parkedAsk: entries held with an exceptions reply),
// at most once a company a day, in the daily catch-up (and Update now) after the company's other reads, only after Tally
// was left alone a minute, never while a posting goes or someone types in Tally (k.holdNow), one request in flight
// (invokeTally's lock), each stopped at 2 s (a stop: tried tomorrow, nothing sent). The 2 s stop only ends the bridge's wait,
// not Tally's work, so two stops in a row (any form, any days) rest the company 7 days. Only the FinCom mark
// (TDSDesk:<id>) is kept from the narration; the rest is dropped before anything is logged, stored or sent. An entry
// without a FinCom mark (one a person made in Tally) is sent as a count only: no GUID, number, date or type of it. The
// bridge sends when it read Tally (read_at), so FinCom says nothing of an entry that changed after that read. The list goes to FinCom's cloud
// ({kind:"parked_list"}, migration 259), which shows it beside each held entry. NOTHING is deleted, altered or sent again.
package main

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	parkedID    = "FinComParked"
	parkedFetch = "GUID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, NARRATION, ERRORTYPE"
	parkedForms = 2                  // CHILDOF Import; "ErrorVouchers : Import" (plain ErrorVouchers dropped: the independent review)
	parkedRest  = 7 * 24 * time.Hour // after "can't list here"
	parkedMax   = 2000               // rows sent at most (a list longer than that is cut, and says so)
)

var errParkedRefused = errors.New("FinCom Bridge asks Tally for its parked entries only in its daily read, for a company FinCom's cloud names, as built, under the 2-second stop; nothing was sent to Tally")

// the request in form f (0..2) for one company; "" for no company or no such form
func parkedRequest(company string, f int) string {
	if strings.TrimSpace(company) == "" {
		return ""
	}
	typ, child := "ErrorVouchers", ""
	switch f {
	case 0:
		child = "<CHILDOF>Import</CHILDOF>"
	case 1:
		typ = "ErrorVouchers : Import"
	default:
		return ""
	}
	return strings.Replace(fcCollection(parkedID, company, "", typ, parkedFetch, ""), "</TYPE><FETCH>", "</TYPE>"+child+"<FETCH>", 1)
}

func parkedRebuild(x string) []string {
	out := make([]string, parkedForms)
	for f := range out {
		out[f] = parkedRequest(pinCo(x), f)
	}
	return out
}

// the gate: exactly the form being asked now, as built, under the 2 s stop
var parkedNow struct {
	sync.Mutex
	x string
}

func parkedAsking(tc *TC, x string) bool {
	if tc == nil || tc.limitMs <= 0 || tc.limitMs > 2000 || !hasStr(parkedRebuild(x), x) {
		return false
	}
	parkedNow.Lock()
	defer parkedNow.Unlock()
	return parkedNow.x != "" && parkedNow.x == x
}

func init() {
	requestRebuild[parkedID] = parkedRebuild
	requestClass[parkedID] = "exception"
	tallyAllowList[parkedID] = allowedReq{purpose: "Tally's parked entries (2.5.39): an Export Collection with inline TDL (inside the request only, nothing loaded into Tally, no setting changed) " +
		"of Tally's ErrorVouchers (the entries TallyPrime 3.0+ kept in Import Exceptions), ONE company (SVCURRENTCOMPANY), GUID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, NARRATION and ERRORTYPE, " +
		"in one of two forms (CHILDOF Import; TYPE \"ErrorVouchers : Import\"), tried in that order on a company's first look and the one that answers kept; " +
		"only for a company FinCom's cloud names (entries held with an exceptions reply), at most once a company a day in the daily idle catch-up, only after Tally was left alone a minute, " +
		"postings first, never while someone types, one in flight, each stopped at 2 s, two stops in a row rest the company 7 days; no form answers: not asked again for 7 days; only the FinCom mark kept of the narration, entries without one sent as a count only; read only " +
		"(no delete, alter or resend); allowed for 2.5.39 by the owner's decision of 2026-12-19 (read Tally's parked entries), NOT yet measured"}
}

// --- the cloud's ask: the companies the last heartbeat answer named (parkedAsk), by companyKey
var parkedAsk atomic.Value // map[string]bool

func parkedAskFromBeat(names []string) {
	m := map[string]bool{}
	for _, n := range names {
		if k := companyKey(n); k != "" {
			m[k] = true
		}
	}
	parkedAsk.Store(m)
}

func parkedAsked(company string) bool {
	m, _ := parkedAsk.Load().(map[string]bool)
	return m[companyKey(company)]
}

// --- one row a parked entry: [mark, error type, date, voucher type, number, GUID]; the narration's FinCom mark only
var (
	reParkedErrTag = regexp.MustCompile(`(?i)<LINEERROR[\s>]|<ERRORMSG[\s>]`)
	reParkedNoList = regexp.MustCompile(`(?i)unknown request|could not find|no such|not a valid`) // only an answer with no rows: an entry's own words may say so
)

// the rows of entries carrying a FinCom mark, the count of those without one (a person's own entries in Tally: a count
// only, nothing of them is sent), and whether the answer is a list at all (false: an error, no such collection, an answer
// cut short)
func parkedRowsOf(raw string) ([]any, int, bool) {
	if !wholeEnvelope(raw) || reParkedErrTag.MatchString(raw) {
		return nil, 0, false
	}
	unmarked := 0
	out := []any{}
	var walk func(n *Node)
	walk = func(n *Node) {
		for _, k := range n.Kids {
			if k.One("NARRATION") != nil && (k.One("ERRORTYPE") != nil || k.One("VOUCHERTYPENAME") != nil || k.One("GUID") != nil) {
				m := reLiveFid.FindStringSubmatch(k.One("NARRATION").InnerText())
				if m == nil {
					unmarked++
					continue
				}
				mark := m[1]
				out = append(out, []any{mark, tdsText(nt(k, "ERRORTYPE"), 120), normDate(nt(k, "DATE")), tdsText(nt(k, "VOUCHERTYPENAME"), 60),
					tdsText(nt(k, "VOUCHERNUMBER"), 60), cleanGUID(nt(k, "GUID"))})
				continue
			}
			walk(k)
		}
	}
	walk(xmlDoc(raw))
	if len(out) == 0 && unmarked == 0 && reParkedNoList.MatchString(raw) {
		return nil, 0, false
	}
	return out, unmarked, true
}

// --- what this computer keeps a company (parked.json {company: {day, form, restUntil, ok, n, why, at}})
func parkedFile() string { return sp("parked.json") }

var parkedMu sync.Mutex

func parkedState(company string) M {
	parkedMu.Lock()
	defer parkedMu.Unlock()
	return obj(readObjFile(parkedFile())[companyKey(company)])
}

func parkedNote(company string, set M) {
	parkedMu.Lock()
	defer parkedMu.Unlock()
	all := readObjFile(parkedFile())
	if all == nil {
		all = M{}
	}
	o := obj(all[companyKey(company)])
	if o == nil {
		o = M{}
	}
	for k, v := range set {
		o[k] = v
	}
	o["company"], o["at"] = company, nowS()
	all[companyKey(company)] = o
	_ = saveFile(parkedFile(), jsonText(all))
}

// parkedSend: the cloud call (tests replace it)
var parkedSend = func(b M) cloudResp { return invokeCloud(b, 30) }

// for tests: the clock of the 7 days' rest
var parkedClock = time.Now

const parkedCantWords = "Tally can't list parked entries here"

func (k *keepRun) parkedList(company string, port int) {
	if port <= 0 || !parkedAsked(company) {
		return
	}
	d := tallyDate(nowFn())
	st := parkedState(company)
	if str(st["day"]) == d || postingGoing() || k.holdNow() != "" {
		return
	}
	if t, err := time.Parse(time.RFC3339, str(st["restUntil"])); err == nil && parkedClock().Before(t) {
		return
	}
	if pullQuietSec(pullItem{Company: company, CGUID: heldGUID(company)}) < float64(pullIdleSec()) {
		return // Tally left alone a minute first (tried at the next catch-up)
	}
	forms, kept := []int{0, 1}, false
	if f, ok := st["form"]; ok && f != nil && toInt(f) >= 0 && toInt(f) < parkedForms {
		forms, kept = []int{toInt(f)}, true
	}
	var rows []any
	got, why, empty, unmarked, readAt := -1, "", false, 0, ""
	stops := toInt(st["stops"]) // 2 s stops in a row, kept across days
	for i, f := range forms {
		if postingGoing() || k.holdNow() != "" {
			return // a posting or a person first: tried at the next catch-up, nothing noted
		}
		if i > 0 {
			keepRest(300 * time.Millisecond)
		}
		x := parkedRequest(company, f)
		parkedNow.Lock()
		parkedNow.x = x
		parkedNow.Unlock()
		held := windowHoldFn()
		var t float64
		tc := ledgerTC(k.tc)
		tc.timed = func(sec float64) { t += sec }
		tc.yield = func() bool { return postingGoing() || importsInFlight.Load() > 0 }
		raw, err := invokeTally(tc, port, x, ledChunkSec())
		parkedNow.Lock()
		parkedNow.x = ""
		parkedNow.Unlock()
		if gaveWay(err) {
			return // nothing reached Tally: tried at the next catch-up
		}
		if err == nil && t > 0 && held(time.Now().Add(-time.Duration(t*float64(time.Second)))) >= 2000 {
			err = errors.New("Tally's window did not answer for 2 s")
		}
		if err != nil {
			w, stopped := cut(err.Error(), 160), strings.HasPrefix(err.Error(), "Tally's window did not answer")
			if errors.Is(err, errRecorderStop) {
				w, stopped = "Tally took longer than 2 s", true
			}
			// the independent review: the 2 s stop ends the bridge's wait, not Tally's work. Two stops in a row (any form,
			// any days): the company rests 7 days
			if stopped {
				stops++
			}
			set := M{"day": d, "ok": false, "why": w, "stops": stops}
			if stops >= 2 {
				until := parkedClock().Add(parkedRest).UTC().Format(time.RFC3339)
				set["restUntil"], set["stops"] = until, 0
				writeLog(fmt.Sprintf("Parked entries of %s: Tally was slow twice in a row (%s); not asked again until %s, nothing sent", company, w, until[:10]))
			} else {
				writeLog(fmt.Sprintf("Parked entries of %s: Tally was slow or not reached (%s); tried tomorrow, nothing sent", company, w))
			}
			parkedNote(company, set)
			return
		}
		readAt = time.Now().UTC().Format(time.RFC3339)
		stops = 0 // Tally answered: the stops are no longer in a row
		r, u, ok := parkedRowsOf(raw)
		if !ok {
			why = fmt.Sprintf("form %d: Tally gave no such list", f)
			continue
		}
		if len(r) == 0 && u == 0 && !kept {
			empty = true // an empty list proves nothing about the form: the next one
			continue
		}
		rows, unmarked, got = r, u, f
		break
	}
	b := M{"kind": "parked_list", "company": company, "company_guid": heldGUID(company), "at": d, "read_at": readAt}
	if got < 0 {
		if kept {
			parkedNote(company, M{"form": nil}) // the kept form stopped answering: every form again on the next look
		}
		if empty && why == "" {
			why = "every form answered with an empty list"
		}
		until := parkedClock().Add(parkedRest).UTC().Format(time.RFC3339)
		parkedNote(company, M{"day": d, "ok": false, "why": cut(parkedCantWords+": "+why, 200), "restUntil": until, "stops": 0})
		b["ok"], b["why"] = false, cut(parkedCantWords+": "+why, 200)
		writeLog(fmt.Sprintf("Parked entries of %s: %s (%s); not asked again until %s", company, parkedCantWords, why, until[:10]))
	} else {
		more := len(rows) > parkedMax
		if more {
			rows = rows[:parkedMax]
		}
		parkedNote(company, M{"day": d, "ok": true, "form": got, "n": len(rows), "unmarked": unmarked, "why": "", "stops": 0})
		b["ok"], b["form"], b["rows"], b["more"], b["unmarked"] = true, got, rows, more, unmarked
		writeLog(fmt.Sprintf("Parked entries of %s: %d of FinCom's and %d others in Tally's Import Exceptions (form %d)", company, len(rows), unmarked, got))
	}
	if r := parkedSend(b); !(r.code == 200 && r.json != nil && truthy(r.json["ok"])) {
		writeLog(fmt.Sprintf("Parked entries of %s: FinCom did not take the list (%s); asked again tomorrow", company, or(r.err, fmt.Sprint("HTTP ", r.code))))
	}
}
