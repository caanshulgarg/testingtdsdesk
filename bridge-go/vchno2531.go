package main

// 2.5.31 (the owner's decision of 16-Dec-2026: "Ok", then "make adjustment in our system to allow any kind of entry"):
// a company whose voucher types are numbered by hand (NUMBERINGMETHOD Manual) parks every import without a
// VOUCHERNUMBER in Tally's Import Exceptions ("Voucher No. is missing"; 154 on the owner's Tally). A voucher the bridge
// posts with no number (or an empty one) is given the next number of its type, only when all of these hold (else it goes
// as sent, the reason logged and said in the result, numberWhy):
//   - the type's numbering method, as the bridge last read it (FinComVoucherTypes, kept in vchtypes.json), is Manual
//     (Automatic, Automatic (Manual Override), Multi-user Auto: Tally numbers it; not known yet: not numbered; 2.5.34,
//     vchno2534.go: Automatic (Manual Override) is numbered too, a type not known is read again once and said);
//   - FinCom did not leave numbering to Tally for the company (the voucher's noNumber: "Leave voucher numbers to Tally");
//   - this computer keeps the company's copy (its day files) and the copy is not older than its last read; so a second
//     computer posting into the same company, which keeps no copy, never numbers;
//   - the number is certain: the latest number of that type in the voucher's financial year (or "1" when the copy covers
//     the whole year and holds no entry of that type in it); its serial the one run of digits that changes, never a
//     year-looking run (24-25, 2526, 26 in FY 2026-27, 2026); anything unsure (two runs that could be the serial, a
//     letter serial like 12A/12B, more than 18 digits): not numbered.
// One more for each voucher of a request; never a number seen for that type in that year (the copy's, the bridge's own
// numbers given before); the same FinCom entry sent again gets its own number again. A number is kept (vchno-filled.json)
// only once Tally made the entry or may have (a refused or set-aside entry gives its number back). Nothing is asked of
// Tally for it (no new request): the number goes inside the voucher of the import request, where Tally's own export
// puts it (payroll: after PARTYLEDGERNAME, payroll244 PR-NOV; any other voucher: after VOUCHERTYPENAME).

import (
	"encoding/json"
	"fmt"
	"html"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	vchNoMax     = 50 // a voucher number's letters at most
	vnMaxDigits  = 18 // a serial longer than this: not numbered
	vnFilledKeep = 2000
)

var (
	vnMu       sync.Mutex
	reVnBlock  = regexp.MustCompile(`(?s)<VOUCHER\b.*?</VOUCHER\s*>`)
	reVnRun    = regexp.MustCompile(`\d+`)
	reVnOpen   = regexp.MustCompile(`^\s*<VOUCHER\b[^>]*>`)
	reVnAction = regexp.MustCompile(`(?i)\bACTION\s*=\s*["']\s*([^"']*?)\s*["']`)
	reVnTag    = regexp.MustCompile(`<VOUCHERNUMBER\b[^>]*?(/>|>([\s\S]*?)</VOUCHERNUMBER\s*>)`)
)

func vnTypeKey(t string) string { return foldName(strings.TrimSpace(t)) }

// --- the voucher types' numbering methods, as the masters read gave them (requests2519.go booksMasters)

func vnTypesFile(company string) string {
	dir, err := companyDir(company)
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "vchtypes.json")
}

// rows of FinComVoucherTypes ([guid, MasterID, AlterID, name, parent, numbering method, ...]) kept by name
func vnTypesNote(company string, rows []any) {
	f := vnTypesFile(company)
	if f == "" || len(rows) == 0 {
		return
	}
	vnMu.Lock()
	defer vnMu.Unlock()
	all := readObjFile(f)
	if all == nil {
		all = M{}
	}
	for _, r := range rows {
		a := arr(r)
		if len(a) < 6 || str(a[3]) == "" {
			continue
		}
		all[vnTypeKey(str(a[3]))] = M{"name": str(a[3]), "parent": str(a[4]), "method": str(a[5]), "mid": toI64(a[1]), "at": nowS()} // 2.5.34: its MasterID, to read it alone again
	}
	_ = os.MkdirAll(filepath.Dir(f), 0o755)
	_ = saveFile(f, jsonText(all))
	vnRereadForget(company) // 2.5.34: the types read just now: a type still not known may be asked again (vchno2534.go)
}

// --- the copy's entries, each day file read once while it does not change

type vnEnt struct {
	tk, date, no string
	alter        int64
}
type vnFile struct {
	mod  time.Time
	size int64
	ents []vnEnt
}

var vnFiles = map[string]vnFile{}

func vnCopyEnts(dir string) []vnEnt {
	var out []vnEnt
	seen := map[string]bool{}
	for _, f := range dayFiles(dir, "") {
		seen[f] = true
		fi, err := os.Stat(f)
		if err != nil {
			continue
		}
		c, ok := vnFiles[f]
		if !ok || !c.mod.Equal(fi.ModTime()) || c.size != fi.Size() {
			b, err := os.ReadFile(f)
			if err != nil {
				continue
			}
			c = vnFile{mod: fi.ModTime(), size: fi.Size()}
			for _, v := range reVnBlock.FindAllString(string(b), -1) {
				d, vt := voucherDateType(v)
				c.ents = append(c.ents, vnEnt{vnTypeKey(vt), d, strings.TrimSpace(html.UnescapeString(tagRaw(v, "VOUCHERNUMBER"))), toI64(tagNum(v, "ALTERID"))})
			}
			vnFiles[f] = c
		}
		out = append(out, c.ents...)
	}
	for f := range vnFiles {
		if strings.HasPrefix(f, dir+string(os.PathSeparator)) && !seen[f] {
			delete(vnFiles, f)
		}
	}
	return out
}

// why this computer's copy cannot tell the next number ("" when it can): no copy, not kept in step, or older than its
// last read (the masters read without the day book)
func vnCopyWhy(company string) (string, M) {
	st := keepStateOf(company)
	if st == nil || str(st["phase"]) != "live" {
		return "this computer keeps no copy of the company's entries", nil
	}
	pass := str(st["roundAt"])
	if q := str(st["quickAt"]); q > pass {
		pass = q
	}
	if pass == "" {
		return "the copy of the company's entries on this computer was never read in full", nil
	}
	if ra, err := time.ParseInLocation("2006-01-02T15:04:05", str(st["readAt"]), time.Local); err == nil {
		if p, err := time.ParseInLocation("2006-01-02T15:04:05", pass, time.Local); err == nil && p.Before(ra.Add(-10*time.Minute)) {
			return "the copy of the company's entries is older than its last read from Tally", nil
		}
	}
	return "", st
}

// --- the numbers this bridge gave (vchno-filled.json): {company: {id: {no, type, date, at}}}

func vnFilledFile() string { return sp("vchno-filled.json") }

// the record, or an error when the file is there and cannot be read (then nothing is numbered: never started over)
func vnFilledRead() (M, error) {
	b, err := os.ReadFile(vnFilledFile())
	if os.IsNotExist(err) {
		return M{}, nil
	}
	if err != nil {
		return nil, err
	}
	var m M
	if err := json.Unmarshal(b, &m); err != nil || m == nil {
		return nil, fmt.Errorf("vchno-filled.json cannot be read")
	}
	return m, nil
}

// --- the next number

// the financial year's first day, and its two years as yy
func vnFY(d string) (string, string, string) {
	s := fyStartOf(d)
	if s == "" {
		return "", "", ""
	}
	y := toInt(s[:4])
	return s, fmt.Sprintf("%02d", y%100), fmt.Sprintf("%02d", (y+1)%100)
}

// the runs of digits of a number that read as the voucher's own financial year: 2026, 2027, 2627 for FY 2026-27, the
// pair 26-27 or 26/27, and 26 or 27 beside another run (the re-review of 2.5.31: only the voucher's own year, so a serial
// like 1212 or 0505 is never taken for a year)
func vnYearRuns(no, ys, ye string) map[int]bool {
	locs := reVnRun.FindAllStringIndex(no, -1)
	out := map[int]bool{}
	for i, l := range locs {
		r := no[l[0]:l[1]]
		switch {
		case len(r) == 4 && (r == "20"+ys || r == "20"+ye || r == ys+ye):
			out[i] = true
		case len(r) == 2 && len(locs) > 1 && (r == ys || r == ye):
			out[i] = true
		}
		if i+1 < len(locs) && r == ys && no[locs[i+1][0]:locs[i+1][1]] == ye && locs[i+1][0] == l[1]+1 && strings.ContainsAny(no[l[1]:l[1]+1], "-/") {
			out[i], out[i+1] = true, true
		}
	}
	return out
}

func vnSkel(no string) (string, []string) {
	return reVnRun.ReplaceAllString(no, "\x00"), reVnRun.FindAllString(no, -1)
}

// the next number after the year's numbers seen (sorted by date and change number in place), or why not
func nextVchNo(seen []vnEnt, ys, ye string, taken map[string]bool) (string, string) {
	sort.SliceStable(seen, func(i, j int) bool {
		if seen[i].date != seen[j].date {
			return seen[i].date < seen[j].date
		}
		return seen[i].alter < seen[j].alter
	})
	var nos []string
	for _, s := range seen {
		if s.no != "" {
			nos = append(nos, s.no)
		}
	}
	if len(nos) == 0 {
		for n := int64(1); ; n++ {
			if c := strconv.FormatInt(n, 10); !taken[strings.ToLower(c)] {
				return c, ""
			}
		}
	}
	latest := nos[len(nos)-1]
	sk, runs := vnSkel(latest)
	if len(runs) == 0 {
		return "", "the latest number of this type (" + latest + ") has no digits to count on"
	}
	var group [][]string
	var groupNo []string // 2.5.34: each one's number as written, for the words of an outlier
	for _, n := range nos {
		k, r := vnSkel(n)
		if k == sk && len(r) == len(runs) {
			group = append(group, r)
			groupNo = append(groupNo, n)
		} else if strings.Join(r, ",") == strings.Join(runs, ",") {
			return "", "the numbers of this type differ by letters (" + n + ", " + latest + "), so the next one is not certain"
		}
	}
	year := vnYearRuns(latest, ys, ye)
	var cand, vary []int
	yearVaries := false
	for i := range runs {
		vals := map[string]bool{}
		for _, r := range group {
			vals[strings.TrimLeft(r[i], "0")] = true
		}
		if year[i] {
			yearVaries = yearVaries || len(vals) > 1
			continue
		}
		cand = append(cand, i)
		if len(vals) > 1 {
			vary = append(vary, i)
		}
	}
	idx := -1
	switch {
	case len(vary) == 1:
		idx = vary[0]
	case len(vary) == 0 && !yearVaries && len(cand) == 1:
		idx = cand[0] // one number of this pattern so far, or none changes: the one run not a year
	}
	if idx < 0 {
		return "", "which part of the number counts up is not certain (" + latest + ")"
	}
	if len(runs[idx]) > vnMaxDigits {
		return "", "the number is too long to count on (" + latest + ")"
	}
	var top int64
	var serials []vnSerial
	for gi, r := range group {
		same := true
		for i := range runs {
			if i != idx && r[i] != runs[i] {
				same = false
			}
		}
		if n, err := strconv.ParseInt(r[idx], 10, 64); err == nil && same && len(r[idx]) <= vnMaxDigits {
			serials = append(serials, vnSerial{n, groupNo[gi]})
			if n > top {
				top = n
			}
		}
	}
	// 2.5.34: the year's numbers jump (1 to 11, then 132313 typed by hand): which series comes next is the owner's call
	if w := vnOutlier(serials); w != "" {
		return "", w
	}
	parts := strings.Split(sk, "\x00")
	for n := top + 1; n < top+100000; n++ {
		d := strconv.FormatInt(n, 10)
		if len(d) < len(runs[idx]) {
			d = strings.Repeat("0", len(runs[idx])-len(d)) + d
		}
		var b strings.Builder
		for k, p := range parts {
			b.WriteString(p)
			if k < len(runs) {
				if k == idx {
					b.WriteString(d)
				} else {
					b.WriteString(runs[k])
				}
			}
		}
		c := b.String()
		if len([]rune(c)) > vchNoMax {
			return "", "the next number would be longer than 50 letters"
		}
		if !taken[strings.ToLower(c)] {
			return c, ""
		}
	}
	return "", "no free number found"
}

// --- the voucher

// what the voucher needs: "add" (no VOUCHERNUMBER), "fill" (an empty one), "" (a new voucher with its number, or not a
// new voucher: Alter, Delete, Cancel)
func vnWants(x string) string {
	h := reVnOpen.FindString(x)
	if h == "" {
		return ""
	}
	if m := reVnAction.FindStringSubmatch(h); m != nil && m[1] != "" && !strings.EqualFold(m[1], "Create") {
		return ""
	}
	m := reVnTag.FindStringSubmatch(x)
	switch {
	case m == nil:
		return "add"
	case m[1] == "/>" || strings.TrimSpace(m[2]) == "":
		return "fill"
	}
	return ""
}

// the voucher with its number, where Tally's own export puts it; false when it could not be put
func vnPut(x, no string) (string, bool) {
	line := "<VOUCHERNUMBER>" + esc(no) + "</VOUCHERNUMBER>"
	if loc := reVnTag.FindStringIndex(x); loc != nil {
		return x[:loc[0]] + line + x[loc[1]:], true // an empty one, in its own place
	}
	after := "</VOUCHERTYPENAME>"
	if strings.Contains(x, `OBJVIEW="`+payrollView+`"`) {
		after = "</PARTYLEDGERNAME>"
	}
	i := strings.Index(x, after)
	if i < 0 {
		return x, false
	}
	i += len(after)
	if strings.HasPrefix(x[i:], "\n") {
		return x[:i+1] + line + "\n" + x[i+1:], true
	}
	return x[:i] + line + x[i:], true
}

// a number given to a request's voucher: kept or given back once Tally answered (vnSettle)
type vnGiven struct {
	no, tk, date, key string
}

// the request's vouchers with a number where FinCom sent none and the rules allow it (a copy of the items: FinCom's own
// XML is kept as it is); id -> the number given; id -> why none was given (a type Tally numbers by hand)
// preAlt, preKnown: Tally's voucher counter read right before the request (partCounter): numbered only when it is not
// above what this computer's copy and its own postings since account for (a change made in Tally meanwhile could hold
// a number the copy does not know)
func fillVchNumbers(company string, items []M, preAlt int64, preKnown bool) ([]M, map[string]vnGiven, map[string]string) {
	o := vnFill(0, company, items, preAlt, preKnown)
	return o.items, o.given, o.why
}

// an entry of these the bridge gives a number (FinCom sent none and the entry may carry one)
func vnNeedsNumber(items []M) bool {
	for _, it := range items {
		if !truthy(it["noNumber"]) && vnWants(str(it["xml"])) != "" {
			return true
		}
	}
	return false
}

// 2.5.40: an entry of these the bridge numbers from its copy (its type not numbered by Tally itself, or not known here),
// so it wants Tally's change number read right before the part
func vnNeedsCounter(company string, items []M) bool {
	if !vnNeedsNumber(items) {
		return false
	}
	types := readObjFile(vnTypesFile(company))
	for _, it := range items {
		if x := str(it["xml"]); !truthy(it["noNumber"]) && vnWants(x) != "" {
			_, vt := voucherDateType(x)
			if vnMethodOf(strings.TrimSpace(str(obj(types[vnTypeKey(vt)])["method"]))) != vnByTally {
				return true
			}
		}
	}
	return false
}

// 2.5.34: fillVchNumbers with Tally's port (a type whose numbering is not known here is read again once, in the posting's
// turn: vchno2534.go), and the numbering method seen for every voucher that wanted a number (id -> method, "" not known)
func vnFill(port int, company string, items []M, preAlt int64, preKnown bool) vnFillOut {
	given, why, methods, hold := map[string]vnGiven{}, map[string]string{}, map[string]string{}, map[string]bool{}
	if !vnNeedsNumber(items) {
		return vnFillOut{items, given, why, methods, hold}
	}
	// before the lock (the read notes the types under it); (the review) not when this computer's copy rules numbering out
	reread := map[string]vnReread{}
	if cw, _ := vnCopyWhy(company); cw == "" && preKnown {
		reread = vnRereadUnknown(port, company, items)
	}
	vnMu.Lock()
	defer vnMu.Unlock()
	out := append([]M{}, items...)
	copyWhy, st := vnCopyWhy(company)
	var ents []vnEnt
	if copyWhy == "" {
		if dir, err := companyDir(company); err == nil {
			ents = vnCopyEnts(dir)
		}
	}
	filled, ferr := vnFilledRead()
	ck0 := companyKey(company)
	mine := obj(filled[ck0])
	if mine == nil && filled != nil {
		mine = M{}
		filled[ck0] = mine
	}
	if copyWhy == "" {
		switch top := vnAccounted(company, st); {
		case top <= 0:
			copyWhy = "the copy on this computer has no change number of a completed read yet (the next Update now or nightly read gives it)"
		case !preKnown:
			copyWhy = "Tally's change number right before the posting is not known"
		case preAlt > top:
			copyWhy = fmt.Sprintf("Tally has changes the copy on this computer has not read yet (change number %d, the copy %d); the next Update now reads them", preAlt, top)
		}
	}
	types := readObjFile(vnTypesFile(company))
	ck := companyKey(company)
	batch := map[string][]vnEnt{} // type|fy -> numbers given in this request
	for i, it := range items {
		x, id := str(it["xml"]), str(it["id"])
		if truthy(it["noNumber"]) || vnWants(x) == "" {
			continue
		}
		d, vt := voucherDateType(x)
		tk := vnTypeKey(vt)
		method := strings.TrimSpace(str(obj(types[tk])["method"]))
		methods[id] = method
		no, w := "", ""
		fs, ys, ye := vnFY(d)
		switch {
		case vnMethodOf(method) == vnByTally:
			continue // 2.5.34: Tally numbers it (Automatic, Multi-user Auto) or keeps no number (None): sent as it is, no word
		case vnMethodOf(method) == vnUnknown:
			w = vnUnknownWhy(method, reread[tk]) // 2.5.34: never silent (read again once first: vnRereadUnknown)
		case fs == "":
			w = "the entry has no date to find its financial year"
		case copyWhy != "":
			w = copyWhy
		case ferr != nil:
			w = "this computer's record of the numbers it gave (vchno-filled.json) cannot be read"
		}
		if w == "" {
			// the same FinCom entry sent again: its own number again
			if e := obj(mine[id]); e != nil && !truthy(e["taken"]) && str(e["type"]) == tk && fyStartOf(str(e["date"])) == fs {
				no = str(e["no"])
			}
		}
		if w == "" && no == "" {
			var year []vnEnt
			taken := map[string]bool{}
			anyOfType := false
			for _, e := range ents {
				if e.tk == tk && fyStartOf(e.date) == fs {
					anyOfType = true
					year = append(year, e)
					if e.no != "" {
						taken[strings.ToLower(e.no)] = true
					}
				}
			}
			// the bridge's own numbers kept, held (out with a request, written before it went) or found taken in Tally
			for _, v := range mine {
				e := obj(v)
				if str(e["type"]) == tk && fyStartOf(str(e["date"])) == fs {
					year = append(year, vnEnt{tk, str(e["date"]), str(e["no"]), 0})
					taken[strings.ToLower(str(e["no"]))] = true
				}
			}
			for _, e := range batch[tk+"|"+fs] {
				year = append(year, e)
				taken[strings.ToLower(e.no)] = true
			}
			numbered := false
			for _, e := range year {
				if e.no != "" {
					numbered = true
				}
			}
			switch {
			case !numbered && anyOfType:
				w = "the copy holds entries of this type in this financial year but none with a number"
			case !numbered && str(st["from"]) > fs:
				w = "the copy does not cover the whole financial year and holds no number of this type in it"
			default:
				no, w = nextVchNo(year, ys, ye, taken)
			}
		}
		if w != "" {
			why[id] = "Tally numbers " + vt + " by hand; FinCom could not work out the next number: " + w + "."
			if vnMethodOf(method) == vnUnknown {
				why[id] = "FinCom sent no voucher number for " + vt + ", and " + w + "."
			} else if strings.HasPrefix(w, vnOutlierLead) {
				why[id] = "Tally numbers " + vt + " by hand; FinCom could not work out the next number: Tally's " + vt + " numbers this year go " + strings.TrimPrefix(w, vnOutlierLead) + "."
			}
			if vnMethodOf(method) == vnByHand && !vnSolvable(why[id]) {
				// (the review of 3287e9cbf) no read of Tally gives it a number: not sent, so Tally holds no copy of it
				hold[id] = true
				writeLog("Posting: entry " + id + " (" + vt + ", " + d + ") NOT SENT: " + why[id])
				continue
			}
			writeLog("Posting: entry " + id + " (" + vt + ", " + d + ") sent without a voucher number: " + why[id])
			continue
		}
		nx, ok := vnPut(x, no)
		if !ok {
			why[id] = "Tally numbers " + vt + " by hand; FinCom could not place the number in the entry."
			hold[id] = true // (the review) not sent: Tally would only set it aside
			writeLog("Posting: entry " + id + " NOT SENT: " + why[id])
			continue
		}
		c := M{}
		for kk, v := range it {
			c[kk] = v
		}
		c["xml"] = nx
		out[i] = c
		key := ck + "|" + tk + "|" + fs + "|" + no
		h := M{"no": no, "type": tk, "date": d, "held": true, "at": time.Now().Format(time.RFC3339Nano)}
		if e := obj(mine[id]); e != nil && !truthy(e["held"]) {
			h["was"] = e // a record kept before (the same entry sent again): back in place if this number goes back
		} else if e != nil && e["was"] != nil {
			h["was"] = e["was"]
		}
		mine[id] = h
		given[id] = vnGiven{no, tk, d, key}
		batch[tk+"|"+fs] = append(batch[tk+"|"+fs], vnEnt{tk, "99999999", no, 1 << 62})
		writeLog(fmt.Sprintf("Posting: entry %s (%s, %s) sent with voucher number %s: Tally numbers this type by hand and FinCom sent none", id, vt, d, no))
	}
	// the numbers held are on the disk before the request goes (as posted-ids.json): a restart never gives them again;
	// not written: nothing numbered
	if len(given) > 0 {
		if err := saveFile(vnFilledFile(), jsonText(filled)); err != nil {
			for id := range given {
				why[id] = "Tally numbers " + or(str(obj(types[given[id].tk])["name"]), "this voucher type") + " by hand; FinCom could not keep the voucher number on this computer (" + err.Error() + ")"
				hold[id] = true // (the review) not sent: Tally would only set it aside
			}
			writeLog("Posting: vchno-filled.json could not be written; the entries go without voucher numbers")
			return vnFillOut{items, map[string]vnGiven{}, why, methods, hold}
		}
	}
	return vnFillOut{out, given, why, methods, hold}
}

// own postings since the copy's last read: Tally's voucher counter right after them (the counter before a request
// the copy accounted for, and the entries Tally made of it)
var (
	vnOwnMu  sync.Mutex
	vnOwnTop = map[string]int64{}
)

// the highest change number this computer's copy accounts for: its last completed read's (readAlter) and the bridge's own
// postings since. Never a round still going (roundAlter), never the highest entry in the copy: FinCom's own entries are
// put in the copy with their read-back AlterID, so an entry typed in Tally between the read and that posting would be
// taken as read (the re-check of 8c6d155c6). 0: the copy has no completed read's change number: nothing numbered
func vnAccounted(company string, st M) int64 {
	top := toI64(st["readAlter"])
	if top <= 0 {
		return 0
	}
	vnOwnMu.Lock()
	if a := vnOwnTop[companyKey(company)]; a > top {
		top = a
	}
	vnOwnMu.Unlock()
	return top
}

// after a request whose counter the copy accounted for (else nothing): Tally's counter now, the entries it made on top
func vnOwnPosted(company string, preAlt int64, made int) {
	if made <= 0 {
		return
	}
	top := int64(0)
	if st := keepStateOf(company); st != nil {
		top = toI64(st["readAlter"])
	}
	if top <= 0 {
		return // no completed read's change number: nothing accounted for
	}
	vnOwnMu.Lock()
	if t := vnOwnTop[companyKey(company)]; t > top {
		top = t
	}
	if preAlt > top {
		vnOwnMu.Unlock()
		return // Tally changed meanwhile by someone else: the copy does not account for it
	}
	if a := preAlt + int64(made); a > vnOwnTop[companyKey(company)] {
		vnOwnTop[companyKey(company)] = a
	}
	vnOwnMu.Unlock()
}

// a voucher type altered by a posting (its numbering may have changed): its method is not known until the masters are
// read again
func vnTypeForget(company, name string) {
	f := vnTypesFile(company)
	if f == "" {
		return
	}
	vnMu.Lock()
	defer vnMu.Unlock()
	all := readObjFile(f)
	if all == nil {
		return
	}
	if e, ok := all[vnTypeKey(name)]; ok {
		// 2.5.34: its MasterID kept (no method: not known), so it alone is read again (vchno2534.go)
		if mid := toI64(obj(e)["mid"]); mid > 0 {
			all[vnTypeKey(name)] = M{"name": str(obj(e)["name"]), "mid": mid, "forgotAt": nowS()}
		} else {
			delete(all, vnTypeKey(name))
		}
		_ = saveFile(f, jsonText(all))
		writeLog("Posting: how Tally numbers the voucher type " + name + " is not known any more: it is read again")
	}
}

// once Tally answered: id -> the number kept (Tally's own when the read back found it; "" : given back, Tally did not make
// it); taken: numbers Tally said already exist (marked taken, never given again)
func vnSettle(company string, given map[string]vnGiven, keep map[string]string, taken map[string]bool) {
	if len(given) == 0 {
		return
	}
	vnMu.Lock()
	defer vnMu.Unlock()
	filled, err := vnFilledRead()
	if err != nil {
		return
	}
	ck := companyKey(company)
	mine := obj(filled[ck])
	if mine == nil {
		mine = M{}
		filled[ck] = mine
	}
	now := time.Now().Format(time.RFC3339Nano)
	for id, g := range given {
		if taken[id] {
			mine["taken|"+g.tk+"|"+g.no] = M{"no": g.no, "type": g.tk, "date": g.date, "taken": true, "at": now}
		}
		if no := keep[id]; no != "" {
			mine[id] = M{"no": no, "type": g.tk, "date": g.date, "at": now}
		} else if w := obj(obj(mine[id])["was"]); w != nil {
			mine[id] = w // given back: the record kept before for this entry stays
		} else {
			delete(mine, id)
		}
	}
	if len(mine) > vnFilledKeep {
		type kv struct{ k, at string }
		var l []kv
		for k, v := range mine {
			l = append(l, kv{k, str(obj(v)["at"])})
		}
		sort.Slice(l, func(i, j int) bool { return l[i].at < l[j].at })
		for _, x := range l[:len(l)-vnFilledKeep] {
			delete(mine, x.k)
		}
	}
	_ = saveFile(vnFilledFile(), jsonText(filled))
}
