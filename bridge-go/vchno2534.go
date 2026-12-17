package main

// 2.5.34 (next-bridge-2534-vchno; the owner's standing approval of necessary bridge changes): an entry FinCom posts to a
// voucher type Tally numbers by hand always carries a safe voucher number, or the result says plainly why not.
//
// Staging, Leads Nextech's November 2026 payroll, part 4 (job a7c4061e, bridge 2.5.33): the payroll voucher went with no
// VOUCHERNUMBER, Tally set it aside ("Voucher No. is missing"; reply "created 0 of 1, exceptions 1", no line error), and
// the result said nothing: no number given, no numberWhy. 2.5.31 gave a number only to a type read as exactly "Manual",
// silently passing over any other word (and a type read before its numbering changed in Tally).
//
// From 2.5.34:
//   - the method rule (vnMethodOf): a number for Manual and Automatic (Manual Override), whatever the letter case; none for
//     Automatic and Multi-user Auto (Tally numbers it) and None (Tally keeps no number); anything else, or nothing read
//     yet: not known. A type not known is read again once (FinComVoucherTypes as built, no new request kind: that type
//     alone by its MasterID when it is known, else the 2,000-MasterID requests up to the company's highest master, at most
//     vnRereadMaxReqs), in the posting's own turn (postings first), one request in flight, each stopped at 2 s, never while
//     someone works in Tally (the typing gate); still not known: numberWhy says so, never silent. Asked again for the same
//     type only after vnRereadEvery;
//   - the method seen goes with every result that wanted a number (numberMethod), and numberWhy goes to FinCom too
//     (cloud.go);
//   - Tally set aside an entry sent with no number (exceptions, no line error): that type's numbering is forgotten and
//     read again at once, in the posting's turn; the result says which method the bridge used and what Tally gives now,
//     so the next posting of it carries a number;
//   - the year's numbers jump (the latest more than vnOutlierGap above the one before it: 1 to 11, then 132313 typed by
//     hand): FinCom does not count on from the outlier, nor guess; the owner is asked which series to follow (numberWhy).

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	vnUnknown = iota
	vnByTally
	vnByHand

	vnRereadMaxReqs = 4
	vnRereadEvery   = 10 * time.Minute
	vnOutlierGap    = 1000
	vnOutlierLead   = "the numbers this year go "
	vnNotSentTail   = "FinCom did not send it to Tally, so Tally holds no copy of it."
)

type vnFillOut struct {
	items  []M
	given  map[string]vnGiven
	why    map[string]string
	method map[string]string // id -> the numbering method seen ("" not known)
	// (the review of 3287e9cbf) id -> held back, never sent: Tally numbers its type by hand and no read of Tally's books
	// gives it a number (why[id] says so); Tally would only set aside a copy of it
	hold map[string]bool
}

// words a read of Tally's books settles (payrollPost.js SOLVABLE; migration 237 and the bank page the same): FinCom sends
// such an entry again after the read
var reVnSolvable = regexp.MustCompile(`(?i)not known on this computer yet|Update now|nightly read|change number|has not read yet|has changes the copy`)

func vnSolvable(w string) bool { return reVnSolvable.MatchString(w) }

// how Tally numbers a voucher type, by the word FinComVoucherTypes gave (exact, any letter case, spaces as one)
func vnMethodOf(m string) int {
	switch strings.ToLower(strings.Join(strings.Fields(m), " ")) {
	case "manual":
		return vnByHand
	case "automatic", "automatic (manual override)", "multi-user auto", "none":
		// (the review of 3287e9cbf) Automatic (Manual Override) stays Tally's, as 2.5.31: a number FinCom gives could meet
		// Tally's own counter
		return vnByTally
	}
	return vnUnknown
}

// --- the outlier

type vnSerial struct {
	n  int64
	no string
}

// the year's serials jump: the highest more than vnOutlierGap above the next one down; "" when they do not
func vnOutlier(ss []vnSerial) string {
	sort.SliceStable(ss, func(i, j int) bool { return ss[i].n < ss[j].n })
	var u []vnSerial
	for _, s := range ss {
		if len(u) == 0 || u[len(u)-1].n != s.n {
			u = append(u, s)
		}
	}
	if len(u) < 2 {
		return ""
	}
	top, sec := u[len(u)-1], u[len(u)-2]
	if top.n-sec.n <= vnOutlierGap {
		return ""
	}
	run := sec.no
	if u[0].n != sec.n {
		run = u[0].no + "–" + sec.no
	}
	return vnOutlierLead + run + " and then " + top.no + "; FinCom does not guess the next number, so it did not send this entry: set the next number in Tally"
}

// --- reading the voucher types again

type vnReread struct {
	tried    bool  // asked (now or within vnRereadEvery)
	answered bool  // Tally answered every request where the type could be
	err      error // the read did not finish (Tally slow, busy, someone working in it)
	listed   bool  // Tally listed the type (with no numbering method, when none is known now)
}

var (
	vnRereadMu   sync.Mutex
	vnRereadLast = map[string]vnRereadNote{} // company|type -> the last read again
)

type vnRereadNote struct {
	at time.Time
	r  vnReread
}

// the types of a request whose numbering is not known here, read again once (port 0: never asked); type key -> outcome
func vnRereadUnknown(port int, company string, items []M) map[string]vnReread {
	out := map[string]vnReread{}
	if port <= 0 {
		return out
	}
	vnMu.Lock()
	types := readObjFile(vnTypesFile(company))
	vnMu.Unlock()
	var ask []string
	seen := map[string]bool{}
	for _, it := range items {
		x := str(it["xml"])
		if truthy(it["noNumber"]) || vnWants(x) == "" {
			continue
		}
		_, vt := voucherDateType(x)
		tk := vnTypeKey(vt)
		if seen[tk] || vnMethodOf(str(obj(types[tk])["method"])) != vnUnknown {
			continue
		}
		seen[tk] = true
		if n, ok := vnRereadRecent(company, tk); ok {
			out[tk] = n // read again a short while ago: not asked again yet
			continue
		}
		ask = append(ask, vt)
	}
	if len(ask) == 0 {
		return out
	}
	answered, found, err := vnTypesReread(port, company, ask)
	for _, vt := range ask {
		r := vnReread{tried: true, answered: answered && err == nil, err: err, listed: found[vnTypeKey(vt)]}
		out[vnTypeKey(vt)] = r
		if err == nil {
			vnRereadKeep(company, vnTypeKey(vt), r) // (the review) only a read Tally answered is remembered
		}
	}
	return out
}

func vnRereadRecent(company, tk string) (vnReread, bool) {
	vnRereadMu.Lock()
	defer vnRereadMu.Unlock()
	n, ok := vnRereadLast[companyKey(company)+"|"+tk]
	if !ok || time.Since(n.at) >= vnRereadEvery {
		return vnReread{}, false
	}
	return n.r, true
}

func vnRereadKeep(company, tk string, r vnReread) {
	vnRereadMu.Lock()
	vnRereadLast[companyKey(company)+"|"+tk] = vnRereadNote{time.Now(), r}
	vnRereadMu.Unlock()
}

// the voucher types of a company read again (vnTypesNote): what was said of them before no longer holds
func vnRereadForget(company string) {
	ck := companyKey(company) + "|"
	vnRereadMu.Lock()
	for k := range vnRereadLast {
		if strings.HasPrefix(k, ck) {
			delete(vnRereadLast, k)
		}
	}
	vnRereadMu.Unlock()
}

// why a type whose numbering is not known gets no number (after the read again, if any)
func vnUnknownWhy(method string, r vnReread) string {
	switch {
	case method != "":
		return "Tally gives its numbering as \"" + cut(method, 60) + "\", which FinCom does not know, so it gives no number"
	case r.tried && r.listed:
		return "Tally lists that voucher type with no numbering method, so FinCom gives no number"
	case r.tried && r.answered:
		return "Tally did not list a voucher type of that name when FinCom read its voucher types just now"
	}
	return "how Tally numbers this voucher type is not known on this computer yet (its masters are read at the next Update now)"
}

var errVnTyping = errors.New("someone is working in Tally now")

// FinComVoucherTypes as built (requests2519.go), in the posting's own turn: each type alone by its MasterID when this
// computer knows it, else the 2,000-MasterID requests up to the company's highest master (the last one open-ended) until
// every type named is found, at most vnRereadMaxReqs; one request at a time, each stopped at 2 s, none while someone
// works in Tally. answered: every request where the types could be was answered whole
func vnTypesReread(port int, company string, names []string) (bool, map[string]bool, error) {
	found := map[string]bool{}
	if port <= 0 || company == "" || len(names) == 0 {
		return false, found, errors.New("no Tally to ask")
	}
	want := map[string]bool{}
	for _, n := range names {
		want[vnTypeKey(n)] = true
	}
	vnMu.Lock()
	types := readObjFile(vnTypesFile(company))
	vnMu.Unlock()
	var mids []int64
	byMid := true
	for k := range want {
		if m := toI64(obj(types[k])["mid"]); m > 0 {
			mids = append(mids, m)
		} else {
			byMid = false
		}
	}
	var ranges [][2]int64 // (after, upto]; upto 0: open-ended
	whole := true         // the ranges cover every MasterID the types could have
	if byMid {
		sort.Slice(mids, func(i, j int) bool { return mids[i] < mids[j] })
		for _, m := range mids {
			if l := len(ranges); l > 0 && m-ranges[l-1][0] <= 2000 {
				ranges[l-1][1] = m
				continue
			}
			ranges = append(ranges, [2]int64{m - 1, m})
		}
	} else {
		bound := companyAlterM(company)
		for a := int64(0); ; a += 2000 {
			if len(ranges) == vnRereadMaxReqs {
				whole = false
				break
			}
			if bound <= 0 || a+2000 >= bound {
				ranges = append(ranges, [2]int64{a, 0})
				break
			}
			ranges = append(ranges, [2]int64{a, a + 2000})
		}
	}
	if len(ranges) > vnRereadMaxReqs {
		ranges, whole = ranges[:vnRereadMaxReqs], false
	}
	for _, rg := range ranges {
		if typingInTally() {
			writeLog("Posting: the voucher types were not read again: someone is working in Tally now")
			return false, found, errVnTyping
		}
		x := vchTypesRequest(company, rg[0], rg[1])
		tc := *fin
		tc.limitMs, tc.vnTypesLook = resentLimitMs(), true
		t0 := time.Now()
		raw, err := invokeTally(&tc, port, x, 5)
		if err == nil && !wholeEnvelope(raw) {
			err = errors.New("Tally's answer could not be read whole")
		}
		if err == nil && reTallyLineErr.MatchString(raw) {
			err = fmt.Errorf("Tally answered with an error: %s", cut(flat(raw), 160))
		}
		if err != nil {
			why := cut(err.Error(), 160)
			if errors.Is(err, errRecorderStop) {
				why = "Tally took longer than 2 s"
			}
			writeLog("Posting: the voucher types were not read again (" + why + ")")
			return false, found, err
		}
		rows, _ := vchTypeRowsOf(raw)
		vnTypesNote(company, rows)
		for _, r := range rows {
			if a := arr(r); len(a) > 3 {
				delete(want, vnTypeKey(str(a[3])))
				found[vnTypeKey(str(a[3]))] = true
			}
		}
		writeLog(fmt.Sprintf("Posting: the voucher types read again for %s: %d (%.1fs)", strings.Join(names, ", "), len(rows), time.Since(t0).Seconds()))
		if len(want) == 0 {
			return true, found, nil
		}
	}
	return whole, found, nil
}

// --- Tally set aside an entry sent with no number

// after a reply with exceptions and no line error (r.items as sent): each entry not made that went with no number (and
// FinCom did not leave numbering to Tally) has its type's numbering forgotten and read again at once; the result says the
// method the bridge used and what Tally gives now
func vnAfterSetAside(port int, company string, items []M, out []M, given map[string]vnGiven, methods map[string]string) {
	type one struct {
		b      M
		vt, tk string
	}
	var ones []one
	var names []string
	seen := map[string]bool{}
	for i, b := range out {
		if i >= len(items) || b["ok"] == true || b["parked"] != true {
			continue
		}
		x, id := str(items[i]["xml"]), str(b["id"])
		if _, ok := given[id]; ok || truthy(items[i]["noNumber"]) || vnWants(x) == "" {
			continue
		}
		_, vt := voucherDateType(x)
		tk := vnTypeKey(vt)
		ones = append(ones, one{b, vt, tk})
		if !seen[tk] {
			seen[tk] = true
			names = append(names, vt)
		}
	}
	if len(ones) == 0 {
		return
	}
	for _, vt := range names {
		writeLog("Posting: Tally set aside an entry of " + vt + " sent without a voucher number; how Tally numbers " + vt + " is read again now")
		vnTypeForget(company, vt)
	}
	answered, found, err := vnTypesReread(port, company, names)
	for _, vt := range names {
		if err == nil { // (the review) only a read Tally answered is remembered
			vnRereadKeep(company, vnTypeKey(vt), vnReread{tried: true, answered: answered, listed: found[vnTypeKey(vt)]})
		}
	}
	vnMu.Lock()
	types := readObjFile(vnTypesFile(company))
	vnMu.Unlock()
	for _, o := range ones {
		id := str(o.b["id"])
		writeLog("Posting: Tally set aside entry " + id + " (" + o.vt + ") sent without a voucher number")
		used, ok := methods[id]
		if !ok {
			used = ""
		}
		o.b["numberMethod"] = or(used, "not known")
		if str(o.b["numberWhy"]) != "" {
			continue // the bridge knew Tally numbers it by hand and said why it gave none
		}
		now := strings.TrimSpace(str(obj(types[o.tk])["method"]))
		taken := or(used, "not read yet")
		w := ""
		switch {
		case vnMethodOf(now) == vnByHand:
			w = fmt.Sprintf("FinCom sent no voucher number for %s: how Tally numbers it was not known on this computer yet (taken as %s). Tally set the entry aside; read again just now it is %s, so posting it again gives it a number.", o.vt, taken, now)
		case vnMethodOf(now) == vnByTally:
			writeLog("Posting: " + o.vt + " read again: Tally numbers it itself (" + now + "); a voucher number is not what it lacked")
		case err == nil && now == "" && found[o.tk]:
			w = "FinCom sent no voucher number for " + o.vt + ": Tally set the entry aside, and Tally lists that voucher type with no numbering method."
		case err == nil && answered && now == "":
			w = "FinCom sent no voucher number for " + o.vt + ": Tally set the entry aside, and Tally did not list a voucher type of that name when FinCom read its voucher types just now."
		case now != "":
			w = "FinCom sent no voucher number for " + o.vt + ": Tally set the entry aside, and Tally gives its numbering as \"" + cut(now, 60) + "\", which FinCom does not know, so it gives no number."
		default:
			w = fmt.Sprintf("FinCom sent no voucher number for %s: how Tally numbers it was not known on this computer yet (taken as %s). Tally set the entry aside, and reading its voucher types again just now did not finish; they are read again at the next Update now.", o.vt, taken)
		}
		if w != "" {
			o.b["numberWhy"] = w
			o.b["message"] = strings.TrimSpace(str(o.b["message"]) + " " + w)
		}
	}
}
