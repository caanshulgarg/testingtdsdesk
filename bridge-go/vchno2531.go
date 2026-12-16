package main

// 2.5.31 (the owner's decision of 16-Dec-2026: "Ok", then "make adjustment in our system to allow any kind of entry"):
// a company whose voucher types are numbered by hand (Manual numbering) parks every import without a VOUCHERNUMBER in
// Tally's Import Exceptions ("Voucher No. is missing"; 154 on the owner's Tally). Every voucher the bridge posts with no
// VOUCHERNUMBER is given the next number of its voucher type in that company, worked out from the bridge's own copy of
// the company's entries (the day files it already keeps) and the numbers it gave before (vchno-filled.json): the latest
// number's pattern kept (prefix, suffix, zero padding: "11" -> "12", "PAY/0099" -> "PAY/0100", "IX2500637" ->
// "IX2500638"), "1" for a type with no number seen; one more for each voucher of a request; never a number already seen
// for that type. A number FinCom sent is kept as it is. Nothing is asked of Tally for it (no new request): the number goes
// in the voucher of the import request, where Tally's own export puts it (payroll: after PARTYLEDGERNAME, payroll244
// PR-NOV; any other voucher: after VOUCHERTYPENAME, as FinCom's own builder puts it).

import (
	"fmt"
	"html"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
)

const vchNoMax = 50 // a voucher number's letters at most

var (
	vnMu         sync.Mutex
	reVnBlock    = regexp.MustCompile(`(?s)<VOUCHER\b.*?</VOUCHER\s*>`)
	reVnCreateOK = regexp.MustCompile(`^\s*<VOUCHER\b[^>]*>`)
)

// a number in the copy: its date and change number (the latest one's pattern is kept)
type vnSeen struct {
	date  string
	alter int64
	no    string
}

func vnTypeKey(t string) string { return foldName(strings.TrimSpace(t)) }

// the numbers of each voucher type in the company's copy (type key -> the numbers seen)
func copyNumbersOf(company string) map[string][]vnSeen {
	out := map[string][]vnSeen{}
	dir, err := companyDir(company)
	if err != nil {
		return out
	}
	for _, f := range dayFiles(dir, "") {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		for _, v := range reVnBlock.FindAllString(string(b), -1) {
			no := strings.TrimSpace(html.UnescapeString(tagRaw(v, "VOUCHERNUMBER")))
			if no == "" {
				continue
			}
			d, vt := voucherDateType(v)
			k := vnTypeKey(vt)
			out[k] = append(out[k], vnSeen{d, toI64(tagNum(v, "ALTERID")), no})
		}
	}
	return out
}

// the numbers this bridge gave before, per company and type (kept: the copy may not have them yet)
func vnFilledFile() string { return sp("vchno-filled.json") }

func vnFilledOf(company, vt string) []string {
	return strs(obj(readObjFile(vnFilledFile())[companyKey(company)])[vnTypeKey(vt)])
}

func vnFilledAdd(company string, got map[string][]string) {
	all := readObjFile(vnFilledFile())
	if all == nil {
		all = M{}
	}
	co := obj(all[companyKey(company)])
	if co == nil {
		co = M{}
	}
	for k, ns := range got {
		l := append(strs(co[k]), ns...)
		if len(l) > 200 {
			l = l[len(l)-200:]
		}
		co[k] = toAny(l)
	}
	all[companyKey(company)] = co
	_ = saveFile(vnFilledFile(), jsonText(all))
}

// a number's parts: the text between its runs of digits (the skeleton) and the runs themselves
var reVnRun = regexp.MustCompile(`\d+`)

func vnParts(no string) (string, []string) {
	return reVnRun.ReplaceAllString(no, "\x00"), reVnRun.FindAllString(no, -1)
}

// the next number after the numbers seen: the latest one's pattern (its text and padding kept), its serial one more than
// the highest of that pattern; the serial is the run of digits that changes between the numbers of that pattern ("A-8/26"
// after "A-7/26": the 8, not the year), the last run when none changes; "1" when none has digits; never one in seen
func nextVchNo(seen []vnSeen, taken map[string]bool) string {
	sort.SliceStable(seen, func(i, j int) bool {
		if seen[i].date != seen[j].date {
			return seen[i].date < seen[j].date
		}
		return seen[i].alter < seen[j].alter
	})
	var sk string
	var runs []string
	for i := len(seen) - 1; i >= 0; i-- {
		if k, r := vnParts(seen[i].no); len(r) > 0 {
			sk, runs = k, r
			break
		}
	}
	build := func(idx int, n int64, width int) string {
		d := strconv.FormatInt(n, 10)
		if len(d) < width {
			d = strings.Repeat("0", width-len(d)) + d
		}
		var b strings.Builder
		for k, part := range strings.Split(sk, "\x00") {
			b.WriteString(part)
			if k < len(runs) {
				if k == idx {
					b.WriteString(d)
				} else {
					b.WriteString(runs[k])
				}
			}
		}
		return b.String()
	}
	if len(runs) == 0 {
		for n := int64(1); ; n++ {
			if c := strconv.FormatInt(n, 10); !taken[strings.ToLower(c)] {
				return c
			}
		}
	}
	var group [][]string
	for _, s := range seen {
		if k, r := vnParts(s.no); k == sk && len(r) == len(runs) {
			group = append(group, r)
		}
	}
	idx, most := len(runs)-1, 1
	for i := range runs {
		vals := map[string]bool{}
		for _, r := range group {
			vals[strings.TrimLeft(r[i], "0")] = true
		}
		if len(vals) > most || (len(vals) == most && most > 1) {
			idx, most = i, len(vals)
		}
	}
	var top int64
	for _, r := range group {
		same := true
		for i := range runs {
			if i != idx && r[i] != runs[i] {
				same = false
			}
		}
		if n, err := strconv.ParseInt(r[idx], 10, 64); err == nil && same && len(r[idx]) <= 15 && n > top {
			top = n
		}
	}
	for n := top + 1; ; n++ {
		c := build(idx, n, len(runs[idx]))
		if len([]rune(c)) > vchNoMax {
			c = strconv.FormatInt(n, 10)
		}
		if !taken[strings.ToLower(c)] {
			return c
		}
	}
}

// a voucher this fills: a new one (Create, or no action), with no VOUCHERNUMBER
func vnWants(x string) bool {
	h := reVnCreateOK.FindString(x)
	if h == "" || strings.Contains(x, "<VOUCHERNUMBER>") || strings.Contains(x, "<VOUCHERNUMBER ") {
		return false
	}
	a := group(`ACTION="([^"]*)"`, h, 1)
	return a == "" || strings.EqualFold(a, "Create")
}

// the voucher with its number, where Tally's own export puts it
func vnPut(x, no string) string {
	line := "<VOUCHERNUMBER>" + esc(no) + "</VOUCHERNUMBER>"
	after := "</VOUCHERTYPENAME>"
	if strings.Contains(x, `OBJVIEW="`+payrollView+`"`) {
		after = "</PARTYLEDGERNAME>"
	}
	i := strings.Index(x, after)
	if i < 0 {
		return x
	}
	i += len(after)
	if strings.HasPrefix(x[i:], "\n") {
		return x[:i+1] + line + "\n" + x[i+1:]
	}
	return x[:i] + line + x[i:]
}

// the request's vouchers with a number each where FinCom sent none (a copy of the items: FinCom's own XML is kept as
// it is); id -> the number given
func fillVchNumbers(company string, items []M) ([]M, map[string]string) {
	given := map[string]string{}
	var need bool
	for _, it := range items {
		if vnWants(str(it["xml"])) {
			need = true
		}
	}
	if !need {
		return items, given
	}
	vnMu.Lock()
	defer vnMu.Unlock()
	copyNos := copyNumbersOf(company)
	taken := map[string]map[string]bool{}
	seenOf := map[string][]vnSeen{}
	got := map[string][]string{}
	out := make([]M, len(items))
	for i, it := range items {
		out[i] = it
		x := str(it["xml"])
		if !vnWants(x) {
			continue
		}
		d, vt := voucherDateType(x)
		k := vnTypeKey(vt)
		if _, ok := taken[k]; !ok {
			taken[k] = map[string]bool{}
			seenOf[k] = append([]vnSeen{}, copyNos[k]...)
			for _, n := range vnFilledOf(company, vt) {
				seenOf[k] = append(seenOf[k], vnSeen{"", 0, n})
			}
			for _, s := range seenOf[k] {
				taken[k][strings.ToLower(s.no)] = true
			}
		}
		no := nextVchNo(seenOf[k], taken[k]) // (sorts the numbers seen: the latest last)
		latest := ""
		if l := seenOf[k]; len(l) > 0 {
			latest = l[len(l)-1].no
		}
		taken[k][strings.ToLower(no)] = true
		seenOf[k] = append(seenOf[k], vnSeen{"99999999", 1 << 62, no}) // the next of this request follows it
		got[k] = append(got[k], no)
		c := M{}
		for kk, v := range it {
			c[kk] = v
		}
		c["xml"] = vnPut(x, no)
		out[i] = c
		id := str(it["id"])
		given[id] = no
		w := "no number of this type in this company's copy: the first"
		if latest != "" {
			w = "the next of this type in this company's copy (" + latest + ")"
		}
		writeLog(fmt.Sprintf("Posting: entry %s (%s, %s) sent with voucher number %s, %s; FinCom sent none and Tally may number this type by hand", id, vt, d, no, w))
	}
	vnFilledAdd(company, got)
	return out, given
}
