// FinCom Bridge 2.5.36 (the owner's decision of 19-Dec-2026: "Approved, read stock positions too"): each stock item's
// closing quantity and value at a day, read from Tally in the background.
//
// The one request, "FinComStockPositions": Tally's StockItem collection, GUID, MASTERID, NAME, BASEUNITS, CLOSINGBALANCE
// (the quantity) and CLOSINGVALUE (the value), SVFROMDATE the first day of D's financial year and SVTODATE the day D
// (yyyymmdd TYPE="Date"; FinComGroupClosing's form), in slices of 500 MasterIDs ($MasterID > a AND $MasterID <= a+500) up
// to the company's highest master AlterID and one last open slice, so no request holds Tally long on a company with many
// items. Figures Tally works out (as FinComStockInHand and FinComGroupClosing): the narrow exception is this request as
// built only (stockPosAsking). Per item, all godowns together: no request that gives a godown's closing is proven on
// real Tally (shortcut: per item only, add the godown split once a per-godown request is measured on TallyPrime 3.0-7.1).
//
// When (the cadence): at most once a day per company in the daily idle catch-up (runReq.day), after the company's other
// reads (Tally warm) and the day's tie-out, and on Update now (a person asking); only once Tally has been left alone for
// the heavy tier's wait (60 s), never while a posting goes or someone types in Tally (k.holdNow), one request in flight
// (invokeTally's lock), each slice stopped at 2 s. A slice stopped at 2 s, Tally's window held 2 s, or no answer: that
// company's read stops for the day ("Tally was slow, tried tomorrow"); what was read is not sent (never half a list).
// Only this Windows user's own Tally (the run's ports); nothing written to Tally; no AI.
//
// The cloud's switch (OFF by default: a new kind of Tally request, not yet
// timed on real Tally): nothing of it is built or sent unless the last heartbeat answer said stockPos: true for this
// computer (tally_stock_positions_on, migration 254, set by service_role only). Leave it off until it is timed on ZZ BIG
// TEST.
//
// The rows go to FinCom's cloud ({kind:"stock_positions"}, 2,000 a call: tally_stock_positions, migration 254).
package main

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	stockPosID    = "FinComStockPositions"
	stockPosFetch = "GUID, MASTERID, NAME, BASEUNITS, CLOSINGBALANCE, CLOSINGVALUE"
	stockPosChunk = 500  // MasterIDs a slice
	stockPosPart  = 2000 // rows a cloud call
)

var errStockPosRefused = errors.New("FinCom Bridge asks Tally for the stock positions only in its daily read or Update now, as built, under the 2-second stop; nothing was sent to Tally")

// the cloud's switch: off until a heartbeat answer says stockPos: true (and off again when one does not)
var stockPosOn atomic.Bool

func stockPosSwitch(on bool) {
	if stockPosOn.Swap(on) != on {
		writeLog(fmt.Sprintf("Stock positions: switched %s by FinCom's cloud", map[bool]string{true: "on", false: "off"}[on]))
	}
}

// the slice to send: "" while the cloud's switch is off (nothing is built)
func stockPosRequest(company, d string, after, upto int64) string {
	if !stockPosOn.Load() {
		return ""
	}
	return stockPosRequestBuilt(company, d, after, upto)
}

// the slice (after, upto] at day d (upto 0: the last, open slice), as it would be built; "" for a day that is not one
// (the allow-list's sample and the pinned rebuild)
func stockPosRequestBuilt(company, d string, after, upto int64) string {
	f := fyStartOf(d)
	if !isTallyDate(d) || f == "" || after < 0 || (upto != 0 && upto <= after) {
		return ""
	}
	return fcCollection(stockPosID, company, dateVars(formPlainT, f, d), "StockItem", stockPosFetch, masterRange(after, upto))
}

func stockPosRebuild(x string) string {
	a, z := pinDates(x)
	lo, hi := pinMasterRange(x)
	if a == "" || a != fyStartOf(z) || lo < 0 {
		return ""
	}
	return stockPosRequestBuilt(pinCo(x), z, lo, hi)
}

// the gate: exactly the slice being asked now, as built, under the 2 s stop
var stockPosNow struct {
	sync.Mutex
	x string
}

func stockPosAsking(tc *TC, x string) bool {
	if !stockPosOn.Load() || tc == nil || tc.limitMs <= 0 || tc.limitMs > 2000 || x != stockPosRebuild(x) {
		return false
	}
	stockPosNow.Lock()
	defer stockPosNow.Unlock()
	return stockPosNow.x != "" && stockPosNow.x == x
}

func init() {
	requestRebuild[stockPosID] = pinOne(stockPosRebuild)
	requestClass[stockPosID] = "exception"
	tallyAllowList[stockPosID] = allowedReq{purpose: "the stock positions (2.5.36): Tally's StockItem collection, GUID, MASTERID, NAME, BASEUNITS, CLOSINGBALANCE and CLOSINGVALUE " +
		"at a day D (SVFROMDATE the first day of D's financial year, SVTODATE D, yyyymmdd TYPE=\"Date\"), figures Tally works out, in slices of 500 MasterIDs " +
		"and one last open slice; at most once a day per company in the daily idle catch-up, and on Update now, only after Tally was left alone a minute, " +
		"postings first, one in flight, each slice stopped at 2 s (a stop ends that company's read for the day); per item, all godowns together; " +
		"allowed for 2.5.36 by the owner's decision of 2026-12-19 (read stock positions), the owner's words \"Approved, read stock positions too\"; allowed but switched off until timed on ZZ BIG TEST (the cloud's stockPos switch, off by default), NOT yet measured"}
}

// one item's row: [guid, MasterID, name, unit, quantity, value] (quantity and value as Tally gives them, signs kept)
func stockPosRowsOf(raw string) ([]any, int64) {
	out := []any{}
	var top int64
	for _, s := range xmlDoc(raw).All("STOCKITEM") {
		n := strings.TrimSpace(nameOf(s))
		if n == "" {
			continue
		}
		mid := toI64(strings.TrimSpace(nt(s, "MASTERID")))
		if mid > top {
			top = mid
		}
		q := strings.TrimSpace(strings.SplitN(strings.TrimSpace(nt(s, "CLOSINGBALANCE")), "=", 2)[0])
		qty, unit := "0", strings.TrimSpace(nt(s, "BASEUNITS"))
		if f := strings.Fields(q); len(f) > 0 {
			qty = amtText(f[0])
			if unit == "" && len(f) > 1 {
				unit = f[1]
			}
		}
		out = append(out, []any{cleanGUID(nt(s, "GUID")), mid, tdsText(n, 200), tdsText(unit, 40), qty, amtText(nt(s, "CLOSINGVALUE"))})
	}
	return out, top
}

// --- the read: once a day per company (stockpos.json {company: {day, ok, why, n}}), and on Update now
func stockPosFile() string { return sp("stockpos.json") }

var stockPosMu sync.Mutex

func stockPosDone(company, day string) bool {
	stockPosMu.Lock()
	defer stockPosMu.Unlock()
	return str(obj(readObjFile(stockPosFile())[companyKey(company)])["day"]) == day
}

func stockPosNote(company, day string, ok bool, n int, why string) {
	stockPosMu.Lock()
	defer stockPosMu.Unlock()
	all := readObjFile(stockPosFile())
	if all == nil {
		all = M{}
	}
	all[companyKey(company)] = M{"company": company, "day": day, "ok": ok, "n": n, "why": cutRunes(why, 200), "at": nowS()}
	_ = saveFile(stockPosFile(), jsonText(all))
}

// stockPosSend: the cloud call (tests replace it)
var stockPosSend = func(b M) cloudResp { return invokeCloud(b, 30) }

func (k *keepRun) stockPositions(company string, port int, asked bool) {
	if !stockPosOn.Load() || port <= 0 || (!k.day && !asked) || !readDaysOn() { // a figure at a day: only while reading days is on, as every dated read
		return
	}
	d := tallyDate(nowFn())
	if (!asked && stockPosDone(company, d)) || postingGoing() || k.holdNow() != "" {
		return
	}
	if pullQuietSec(pullItem{Company: company, CGUID: heldGUID(company)}) < float64(pullIdleSec()) {
		return // the heavy tier: Tally left alone a minute (tried at the next catch-up)
	}
	bound := companyAlterM(company)
	var rows []any
	var took float64
	reqs := 0
	for after := int64(0); ; {
		if postingGoing() || k.holdNow() != "" {
			return // a posting or a person first: tried at the next catch-up, nothing sent
		}
		upto := after + stockPosChunk
		tail := bound <= 0 || after >= bound
		if tail {
			upto = 0
		}
		x := stockPosRequest(company, d, after, upto)
		if x == "" {
			return
		}
		stockPosNow.Lock()
		stockPosNow.x = x
		stockPosNow.Unlock()
		held := windowHoldFn()
		var t float64
		tc := ledgerTC(k.tc)
		tc.timed = func(sec float64) { t += sec }
		tc.yield = func() bool { return postingGoing() || importsInFlight.Load() > 0 }
		raw, err := invokeTally(tc, port, x, ledChunkSec())
		stockPosNow.Lock()
		stockPosNow.x = ""
		stockPosNow.Unlock()
		took += t
		reqs++
		holdMs := 0
		if t > 0 {
			holdMs = held(time.Now().Add(-time.Duration(t * float64(time.Second))))
		}
		if gaveWay(err) {
			return // nothing reached Tally: tried at the next catch-up
		}
		if err == nil && (!wholeEnvelope(raw) || reTallyLineErr.MatchString(raw)) {
			err = errors.New("Tally's answer could not be read")
		}
		if err == nil && holdMs >= 2000 {
			err = fmt.Errorf("Tally's window did not answer for %.1f s", float64(holdMs)/1000)
		}
		if err != nil {
			why := cut(err.Error(), 160)
			if errors.Is(err, errRecorderStop) {
				why = "Tally took longer than 2 s"
			}
			stockPosNote(company, d, false, 0, why)
			writeLog(fmt.Sprintf("Stock positions of %s: Tally was slow (%s); tried tomorrow, nothing sent", company, why))
			return
		}
		r, top := stockPosRowsOf(raw)
		rows = append(rows, r...)
		if tail {
			break
		}
		if top > bound {
			bound = top
		}
		after = upto
		keepRest(time.Duration(maxI(200, int(t*500))) * time.Millisecond)
	}
	parts := (len(rows) + stockPosPart - 1) / stockPosPart
	if parts == 0 {
		parts = 1
	}
	why := ""
	for p := 0; p < parts && why == ""; p++ {
		chunk := rows[p*stockPosPart : minI(len(rows), (p+1)*stockPosPart)]
		r := stockPosSend(M{"kind": "stock_positions", "company": company, "company_guid": heldGUID(company), "at": d, "part": p, "parts": parts, "items": chunk})
		if !(r.code == 200 && r.json != nil && truthy(r.json["ok"])) {
			why = or(r.err, fmt.Sprint("HTTP ", r.code))
		}
	}
	stockPosNote(company, d, why == "", len(rows), why)
	writeLog(fmt.Sprintf("Stock positions of %s at %s: %d items in %d requests (%.1fs)%s", company, liveDay(d), len(rows), reqs, took,
		map[bool]string{true: "", false: "; FinCom did not take them (" + why + "), asked again tomorrow"}[why == ""]))
}
