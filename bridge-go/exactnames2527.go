// Bridge 2.5.27 (next-fix-exact-names; the owner's decision of 12-Dec-2026: "go ahead with the bridge fix for hidden
// names"): every master name posted EXACTLY as Tally holds it.
package main

// Tally matches a name exactly. A name pasted into Tally from a spreadsheet can carry characters no one sees: a line
// break at its end (Tally's own export writes "Akash Singh&#13;&#10;"), a tab, two spaces together, a space at either
// end, a no-break space, or Tally's own reserved-name marker (&#4;). The bridge reads masters cleaned (payroll.go
// payText, ledgers.go ledRowsOf: control characters out, trimmed), so FinCom keeps and matches "Akash Singh" and posted
// that, and Tally answered "Cost Centre 'Akash Singh' does not exist!".
//
//  1. Kept. When the bridge reads masters it also keeps each one's name exactly as Tally gave it, in this computer's own
//     file of the company (sync\<company>\exact-names.json), by GUID: the employees (the payroll list, whole), the other
//     cost centres, the cost categories, the voucher types and the groups (each name), and the ledgers and pay heads
//     (only those whose name differs from the cleaned one; the held ledger list, ledger-list.json, has the rest). No
//     request is added or changed: the names come from the answers the bridge already reads. Nothing new goes to
//     FinCom's cloud but the short list of hidden names for the page's warning (exactBeat); every copy, match and
//     display stays on the cleaned name.
//  2. Used. Before a posting is checked and sent (invokeImport), each master named in it (EMPLOYEENAME, PAYHEADNAME,
//     LEDGERNAME, PARTYLEDGERNAME, CATEGORY, a cost centre allocation's NAME, VOUCHERTYPENAME and VCHTYPE, a new master's
//     PARENT) is written as Tally's exact name when the cleaned names match (case, white space and control characters
//     folded) and only one master of that kind matches. Two that match once cleaned: the entry is refused in plain words
//     and nothing is guessed. A name with no hidden characters in Tally is sent byte for byte as before. Control
//     characters go as Tally exports them (&#13;&#10;, &#9;, &#4;); the payroll and cost allocation checks take such
//     references inside a name and nowhere else (payrollimport.go prName).
//
// The same Import, the same requests, the 2 s rule, one request in flight, this computer's own Tally, never tally.ini.
// No AI.

import (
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

const exactFileName = "exact-names.json"

// the kinds kept, and the kinds a posted name is looked up in
const (
	exLedger   = "ledger"       // a ledger that is not a pay head (only names that differ from the cleaned one)
	exPayHead  = "payHead"      // a ledger that is a pay head (the same)
	exEmployee = "employee"     // a payroll cost centre (the payroll list, whole)
	exCentre   = "costCentre"   // any other cost centre
	exCategory = "costCategory" // the cost categories, whole
	exVchType  = "voucherType"
	exGroup    = "group" // the groups, whole
)

// the reserved-name marker, kept through the XML reader (cleanXML drops it) as a private-use character and put back
const exMarkHold = ""

var (
	reExact4    = regexp.MustCompile(`(?i)&#(?:0*4|x0*4);`)
	reExactHint = regexp.MustCompile(`(?i)&#(?:0*(?:4|9|10|13|160)|x0*(?:4|9|a|d|a0));|\x{a0}|\x04|<NAME>\s|\s</NAME>|NAME="\s|\S\s"[\s>/]|\S {2,}\S`)
	exactMu     sync.Mutex
)

func exactFile(dir string) string { return filepath.Join(dir, exactFileName) }

// a name as FinCom shows it: control characters and no-break spaces as spaces, runs of white space as one, trimmed
func exactShown(s string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f || r == 0xa0 || r == 0xE004 {
			return ' '
		}
		return r
	}, s)), " ")
}

// a name's matching key: the shown name, folded as FinCom matches names (nameFold)
func exactKey(s string) string { return nameFold(exactShown(s)) }

// the name carries something hidden: it differs from the name as shown
func exactHidden(s string) bool { return s != exactShown(s) }

// a name exactly as Tally gave it, in XML: &, <, >, the quotes as entities (payrollimport.go prText's), control
// characters as numeric references, as Tally's own export writes them (a line break "&#13;&#10;")
func exactEsc(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '&':
			b.WriteString("&amp;")
		case r == '<':
			b.WriteString("&lt;")
		case r == '>':
			b.WriteString("&gt;")
		case r == '"':
			b.WriteString("&quot;")
		case r == '\'':
			b.WriteString("&apos;")
		case r < 0x20 || r == 0x7f || r == 0xa0:
			b.WriteString("&#" + strconv.Itoa(int(r)) + ";")
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

// each <elem>'s GUID and its name exactly as Tally wrote it (the NAME attribute, else its NAME, untrimmed; the
// reserved-name marker kept). hint: only when the answer shows a sign of a hidden character (else nil: every name is
// as shown)
func exactNamesOf(answer, elem string, hint bool) map[string]string {
	if hint && !reExactHint.MatchString(answer) {
		return nil
	}
	t := reExact4.ReplaceAllString(answer, exMarkHold)
	t = strings.ReplaceAll(t, "\x04", exMarkHold)
	out := map[string]string{}
	for _, n := range xmlDoc(t).All(elem) {
		g := cleanGUID(nt(n, "GUID"))
		raw := n.A("NAME")
		if raw == "" {
			raw = n.One("NAME").InnerText()
		}
		raw = strings.ReplaceAll(raw, exMarkHold, "\x04")
		if g == "" || exactShown(raw) == "" {
			continue
		}
		out[g] = raw
	}
	return out
}

// --- the company's file: {company, guid, kind: {guid: name}}. ok false: the file is there but cannot be read (busy
// or damaged, and its copy too): nothing is written over it (review F3)
func exactLoad(dir string) (M, bool) {
	o, found, err := readObjFileBakErr(exactFile(dir))
	if found && err != nil {
		return nil, false
	}
	if o == nil {
		o = M{}
	}
	return o, true
}

// the company's file as this company's: nil when there is none, it cannot be read, or it was kept for another company
// of the same name (its Tally GUID differs: review F6)
func exactOf(company, guid string) M {
	dir, err := companyDir(company)
	if err != nil {
		return nil
	}
	exactMu.Lock()
	o, ok := exactLoad(dir)
	exactMu.Unlock()
	if !ok || len(o) == 0 || normGUID(str(o["guid"])) != normGUID(guid) {
		return nil
	}
	return o
}

// the change applied to the company's file (the company's Tally GUID as held: a file of another GUID starts afresh),
// written with its copy only when something changed
func exactUpdate(company string, change func(o M) bool) {
	dir, err := companyDir(company)
	if err != nil {
		return
	}
	guid := normGUID(heldGUID(company))
	exactMu.Lock()
	defer exactMu.Unlock()
	o, ok := exactLoad(dir)
	if !ok {
		liveSayOnce("exact|"+dir, "Exact names of "+company+": "+exactFile(dir)+" cannot be read; it is left as it is")
		return
	}
	if normGUID(str(o["guid"])) != guid {
		o = M{}
	}
	if !change(o) {
		return
	}
	o["company"], o["guid"] = company, guid
	if _, err := os.Stat(dir); err != nil {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return
		}
	}
	if err := saveJSONBak(exactFile(dir), o); err != nil {
		writeLog("Exact names of " + company + ": " + exactFile(dir) + " could not be written: " + err.Error())
	}
	exactBeatAt = time.Time{}
}

func exactKind(o M, kind string) M {
	k := obj(o[kind])
	if k == nil {
		k = M{}
	}
	return k
}

// a whole list of a kind (the payroll list, the cost categories, the groups; the voucher types and other cost centres
// of a completed round): the kind replaced, kept even when empty (the payroll list known to have been read)
func exactNoteWhole(company, kind string, names map[string]string) {
	exactUpdate(company, func(o M) bool {
		_, had := o[kind]
		was := exactKind(o, kind)
		k := M{}
		for g, n := range names {
			k[g] = n
		}
		if had && jsonText(k) == jsonText(was) {
			return false
		}
		o[kind] = k
		return true
	})
}

// the company's kept list of a kind is there (the payroll list read since 2.5.27, for this company's GUID)
func exactHasKind(company, kind string) bool {
	o := exactOf(company, heldGUID(company))
	_, has := o[kind]
	return o != nil && has
}

// the company's kept list of a kind holds a name with something hidden
func exactKindHidden(company, kind string) bool {
	for _, v := range exactKind(exactOf(company, heldGUID(company)), kind) {
		if exactWarn(str(v)) {
			return true
		}
	}
	return false
}

// review F2 (c): Tally said a master "does not exist" for a posting whose names were rewritten: the payroll list kept
// here may be stale (renamed in Tally since). It is read again at the next check (the same request). next-fix-exact-
// rewrite: only the employees Tally named are dropped from it now (each then goes as FinCom wrote it until the list is
// read again); the others keep their exact names meanwhile, so one stale name does not refuse every other employee whose
// name carries something hidden. Tally's words naming none of them: the whole list is dropped, as before
func exactForget(company string, named ...string) {
	keys := map[string]bool{}
	for _, n := range named {
		if k := exactKey(n); k != "" {
			keys[k] = true
		}
	}
	dropped := 0
	exactUpdate(company, func(o M) bool {
		if _, had := o[exEmployee]; !had {
			return false
		}
		k := exactKind(o, exEmployee)
		for g, v := range k {
			if keys[exactKey(str(v))] {
				delete(k, g)
				dropped++
			}
		}
		if dropped > 0 {
			o[exEmployee] = k
		} else {
			delete(o, exEmployee)
		}
		return true
	})
	empMu.Lock()
	defer empMu.Unlock()
	o := readObjFile(empFile())
	changed := false
	for k, v := range o {
		if strings.HasPrefix(k, companyKey(company)+"|") {
			if e := obj(v); e != nil && truthy(e["exact"]) {
				delete(e, "exact")
				o[k], changed = e, true
			}
		}
	}
	if changed {
		_ = saveFile(empFile(), jsonText(o))
	}
	if dropped > 0 {
		var shown []string
		for _, n := range named {
			shown = append(shown, exactLogName(n))
		}
		writeLog("Exact names of " + company + ": Tally said " + strings.Join(shown, ", ") + " does not exist; that name is sent as FinCom has it and the payroll list is read again at the next check")
		return
	}
	writeLog("Exact names of " + company + ": Tally said a name does not exist; the payroll list is read again at the next check")
}

// the answers to a posting: an entry whose names were rewritten that Tally refused with "does not exist"; or
// (next-fix-exact-rewrite) any entry Tally refused because a master named as one of the kept payroll list "does not
// exist" (the list kept says the name is plain, and Tally's name carries something hidden again, or the reverse): the
// payroll list is read again at the next check, so a name changed in Tally is not posted stale until the gap runs out
var reExNotExist = regexp.MustCompile(`(?i)'([^']*)'\s*does not exist`)

func exactAfterReply(company string, rewritten map[string]bool, res []M) {
	var kept map[string]bool
	for _, r := range res {
		if r["ok"] == true {
			continue
		}
		words := str(r["message"])
		for _, l := range arr(r["lineErrors"]) {
			words += " " + str(l)
		}
		if !strings.Contains(strings.ToLower(words), "does not exist") {
			continue
		}
		if kept == nil {
			kept = map[string]bool{}
			for _, v := range exactKind(exactOf(company, heldGUID(company)), exEmployee) {
				kept[exactKey(str(v))] = true
			}
		}
		var named []string
		for _, m := range reExNotExist.FindAllStringSubmatch(html.UnescapeString(words), -1) {
			if k := exactKey(m[1]); k != "" && kept[k] {
				named = append(named, m[1])
			}
		}
		if len(named) > 0 || rewritten[str(r["id"])] {
			exactForget(company, named...)
			return
		}
	}
}

// ledgers read (a chunk of the list, the changes, one by name): a ledger whose name in Tally carries something hidden
// is kept by its GUID (a pay head apart), any other is dropped from both. Cheap when no name of the answer can carry
// anything hidden and none is kept
func exactNoteLedgers(company, answer string, rows []ledRow) {
	if len(rows) == 0 {
		return
	}
	names := exactNamesOf(answer, "LEDGER", true)
	if names == nil {
		dir, err := companyDir(company)
		if err != nil {
			return
		}
		if _, err := os.Stat(exactFile(dir)); err != nil {
			return // nothing kept and nothing to keep
		}
	}
	exactUpdate(company, func(o M) bool {
		led, pay, changed := exactKind(o, exLedger), exactKind(o, exPayHead), false
		for _, r := range rows {
			n := names[r.guid]
			isPay := r.payType != "" || r.forPay == "Yes"
			want, other := led, pay
			if isPay {
				want, other = pay, led
			}
			if _, had := other[r.guid]; had {
				delete(other, r.guid)
				changed = true
			}
			if n != "" && exactHidden(n) && exactKey(n) == exactKey(r.name) {
				if str(want[r.guid]) != n {
					want[r.guid], changed = n, true
				}
			} else if _, had := want[r.guid]; had {
				delete(want, r.guid)
				changed = true
			}
		}
		for kind, k := range map[string]M{exLedger: led, exPayHead: pay} {
			if len(k) == 0 {
				delete(o, kind)
			} else {
				o[kind] = k
			}
		}
		return changed
	})
}

// --- at post time: each master named, as Tally holds it
type exactIndex struct {
	by map[string]map[string]map[string]string // lookup kind -> key -> GUID -> exact name
}

// the lookup kinds: what a posted tag names
const (
	lkLedger   = "ledger"   // a ledger or a pay head
	lkCentre   = "centre"   // an employee or another cost centre (one list in Tally)
	lkCategory = "category" // a cost category
	lkVchType  = "voucherType"
	lkGroup    = "group"
)

func (ix *exactIndex) add(lk, guid, name string) {
	k := exactKey(name)
	if k == "" || guid == "" {
		return
	}
	if ix.by[lk] == nil {
		ix.by[lk] = map[string]map[string]string{}
	}
	if ix.by[lk][k] == nil {
		ix.by[lk][k] = map[string]string{}
	}
	ix.by[lk][k][guid] = name
}

// the company's exact names; nil when none of its masters' names carries anything hidden (then nothing is rewritten)
func exactIndexOf(company, guid string) *exactIndex {
	dir, err := companyDir(company)
	if err != nil {
		return nil
	}
	o := exactOf(company, guid)
	if o == nil {
		return nil
	}
	ix := &exactIndex{by: map[string]map[string]map[string]string{}}
	has := false
	// next-fix-exact-rewrite: one name per master, in a fixed order: the payroll list first, and a GUID it holds is never
	// taken again from another kind of the same lookup (another cost centre list read at another time may still hold an
	// old name of it, which Tally no longer has)
	seen := map[string]bool{}
	for _, p := range [][2]string{{exEmployee, lkCentre}, {exCentre, lkCentre}, {exCategory, lkCategory}, {exVchType, lkVchType}, {exGroup, lkGroup}} {
		kind, lk := p[0], p[1]
		k := exactKind(o, kind)
		gs := make([]string, 0, len(k))
		for g := range k {
			gs = append(gs, g)
		}
		sort.Strings(gs)
		for _, g := range gs {
			if seen[lk+"|"+g] {
				continue
			}
			seen[lk+"|"+g] = true
			n := str(k[g])
			ix.add(lk, g, n)
			has = has || exactWarn(n)
		}
	}
	// the ledgers: those kept here differ from the cleaned name; every other is in the held list (ledger-list.json) as read
	hid := map[string]string{}
	keys := map[string]bool{}
	for _, kind := range []string{exLedger, exPayHead} {
		for g, v := range exactKind(o, kind) {
			hid[g] = str(v)
			keys[exactKey(str(v))] = true
		}
	}
	if len(hid) > 0 {
		held := loadLedList(dir)
		for g, r := range held {
			k := exactKey(r.name)
			if !keys[k] {
				continue
			}
			if n, ok := hid[g]; ok && exactKey(n) == k {
				ix.add(lkLedger, g, n)
				has = has || exactWarn(n)
			} else {
				ix.add(lkLedger, g, r.name)
			}
		}
	}
	if !has {
		return nil
	}
	return ix
}

var exKindWords = map[string]string{lkLedger: "ledger", lkCentre: "employee or cost centre", lkCategory: "cost category", lkVchType: "voucher type", lkGroup: "group"}

// Tally's exact name for a name posted: (name, "") when there is nothing to change; ("", why) when two masters match once
// cleaned and one of them carries a hidden character (never guessed)
func (ix *exactIndex) exact(lk, posted string) (string, string) {
	shown := html.UnescapeString(posted)
	m := ix.by[lk][exactKey(shown)]
	if len(m) == 0 {
		return posted, ""
	}
	hidden := false
	var only string
	for _, n := range m {
		hidden = hidden || exactWarn(n) // Tally's reserved-name marker alone: as FinCom wrote it, as before (review F4)
		only = n
	}
	if !hidden {
		return posted, "" // no hidden character: sent as FinCom wrote it, as before
	}
	for _, n := range m {
		if strings.EqualFold(n, shown) {
			return posted, "" // a master of exactly the name posted: Tally finds it so (review F5)
		}
	}
	if len(m) > 1 {
		return "", "In Tally, " + strconv.Itoa(len(m)) + " " + exKindWords[lk] + "s are named “" + exactShown(shown) + "” once hidden characters (a line break, a tab or extra spaces) are left out, so FinCom cannot tell which one is meant and did not send this entry. Rename one of them in Tally, then post again."
	}
	if only == shown {
		return posted, ""
	}
	return exactEsc(only), ""
}

var (
	reExTag  = map[string]*regexp.Regexp{}
	reExCCA  = regexp.MustCompile(`(?s)<COSTCENTREALLOCATIONS\.LIST>.*?</COSTCENTREALLOCATIONS\.LIST>`)
	reExCat  = regexp.MustCompile(`(<(?:CATEGORYENTRY|CATEGORYALLOCATIONS)\.LIST>\s*<CATEGORY>)([^<]*)(</CATEGORY>)`)
	reExVT   = regexp.MustCompile(`^(\s*<VOUCHER\b[^>]*?\bVCHTYPE=")([^"]*)(")`)
	reExRoot = regexp.MustCompile(`^\s*<([A-Z]+)\b`)
	reExVTN  = regexp.MustCompile(`^(\s*<VOUCHERTYPE\b[^>]*?\bNAME=")([^"]*)(")`)
)

func exTagRe(tag string) *regexp.Regexp {
	if r := reExTag[tag]; r != nil {
		return r
	}
	r := regexp.MustCompile(`(<` + regexp.QuoteMeta(tag) + `>)([^<]*)(</` + regexp.QuoteMeta(tag) + `>)`)
	reExTag[tag] = r
	return r
}

func init() {
	for _, t := range []string{"LEDGERNAME", "PARTYLEDGERNAME", "PAYHEADNAME", "EMPLOYEENAME", "CATEGORY", "VOUCHERTYPENAME", "PARENT", "NAME"} {
		exTagRe(t)
	}
}

// one posting's object with each master it names as Tally holds it; how many names changed; why it is not sent ("" when
// it may be). A master the object itself creates keeps the name FinCom gave it
func exactRewrite(ix *exactIndex, x string) (string, int, string) {
	y, ch, why := exactRewriteNames(ix, x)
	return y, len(ch), why
}

// one name changed by the rewrite: the lookup kind, the name as posted (its XML text) and as sent (Tally's, escaped)
type exactChange struct{ lk, from, to string }

// exactRewrite with each name it changed, in the order met (next-fix-exact-rewrite: listed in the log, one line an entry).
// Only one to one: a name becomes Tally's exact form of that same name (the same once hidden characters, spaces and
// letter case are left out), never another; two names posted differently that go as one master are said in the log
func exactRewriteNames(ix *exactIndex, x string) (string, []exactChange, string) {
	if ix == nil {
		return x, nil, ""
	}
	var ch []exactChange
	why := ""
	sentAs := map[string]string{} // lookup kind + the name as sent -> the name as posted (unescaped)
	twice := map[string]bool{}
	sub := func(re *regexp.Regexp, lk string, s string) string {
		return re.ReplaceAllStringFunc(s, func(m string) string {
			if why != "" {
				return m
			}
			p := re.FindStringSubmatch(m)
			e, w := ix.exact(lk, p[2])
			if w != "" {
				why = w
				return m
			}
			posted, sent := html.UnescapeString(p[2]), html.UnescapeString(e)
			if exactKey(sent) != exactKey(posted) {
				// never: a name the entry does not carry (fails closed)
				why = "FinCom did not send this entry: the name “" + exactShown(posted) + "” would have gone to Tally as another name."
				return m
			}
			// the same master named two ways in one entry (letter case, spaces): both go as Tally's one name, as Tally itself
			// would take them; said in the log only (review of 9a2342770: such entries post fine, refusing them adds no safety)
			if was, had := sentAs[lk+"\x00"+sent]; had && !strings.EqualFold(was, posted) && !twice[lk+"\x00"+sent] {
				twice[lk+"\x00"+sent] = true
				writeLog("  exact names: " + exactLogName(was) + " and " + exactLogName(posted) + " in one entry are one " + exKindWords[lk] + " in Tally, sent as " + exactLogName(e))
			}
			sentAs[lk+"\x00"+sent] = posted
			if e == p[2] {
				return m
			}
			ch = append(ch, exactChange{lk, p[2], e})
			return p[1] + e + p[3]
		})
	}
	root := ""
	if m := reExRoot.FindStringSubmatch(x); m != nil {
		root = m[1]
	}
	switch root {
	case "VOUCHER":
		x = sub(reExVT, lkVchType, x)
		x = sub(exTagRe("VOUCHERTYPENAME"), lkVchType, x)
		for _, t := range []string{"LEDGERNAME", "PARTYLEDGERNAME", "PAYHEADNAME"} {
			x = sub(exTagRe(t), lkLedger, x)
		}
		x = sub(exTagRe("EMPLOYEENAME"), lkCentre, x)
		x = reExCCA.ReplaceAllStringFunc(x, func(b string) string { return sub(exTagRe("NAME"), lkCentre, b) }) // its NAME, wherever in it (F7)
		x = sub(reExCat, lkCategory, x)                                                                         // a category only where a category entry or allocation names it (F7)
	case "LEDGER", "GROUP":
		x = sub(exTagRe("PARENT"), lkGroup, x)
	case "COSTCENTRE":
		x = sub(exTagRe("PARENT"), lkCentre, x)
		x = sub(exTagRe("CATEGORY"), lkCategory, x)
	case "VOUCHERTYPE": // only its numbering, of an existing type: named as Tally has it
		x = sub(reExVTN, lkVchType, x)
		x = sub(exTagRe("NAME"), lkVchType, x)
	}
	if why != "" {
		return "", nil, why
	}
	return x, ch, ""
}

// a name for the log: in quotes, a hidden character shown as Go writes it (a line break "\r\n", a tab "\t", Tally's
// reserved-name marker "\x04", a no-break space "\u00a0")
func exactLogName(xmlText string) string {
	return strconv.Quote(strings.ReplaceAll(html.UnescapeString(xmlText), exMarkHold, "\x04"))
}

// the log's list of the names an entry's rewrite changed: "from" → "to", each pair once with how many times
func exactChangesLine(ch []exactChange) string {
	var order []string
	count := map[string]int{}
	for _, c := range ch {
		k := exactLogName(c.from) + " → " + exactLogName(c.to)
		if count[k] == 0 {
			order = append(order, k)
		}
		count[k]++
	}
	for i, k := range order {
		if count[k] > 1 {
			order[i] = k + " (" + strconv.Itoa(count[k]) + " times)"
		}
	}
	return strings.Join(order, ", ")
}

// the log's line for one entry's names (next-fix-exact-rewrite): every name rewritten, from and to, hidden characters
// shown; "" when none was
func exactEntryLog(kind, id string, ch []exactChange) string {
	if len(ch) == 0 {
		return ""
	}
	return "  " + kind + " " + id + ": names sent as Tally has them: " + exactChangesLine(ch)
}

// the log's line for a whole posting: whether any name was rewritten in it
func exactPostLog(company string, ix *exactIndex, entries, changed int) string {
	switch {
	case ix == nil:
		return "  exact names (" + company + "): no hidden name kept; no name rewritten"
	case changed == 0:
		return "  exact names (" + company + "): no name rewritten in this posting (" + strconv.Itoa(entries) + " entr" + map[bool]string{true: "y", false: "ies"}[entries == 1] + ")"
	}
	return "  exact names (" + company + "): names rewritten in " + strconv.Itoa(changed) + " of " + strconv.Itoa(entries) + " entr" + map[bool]string{true: "y", false: "ies"}[entries == 1] + " (listed above)"
}

// --- the page's warning: the names in Tally that carry something hidden (at most 100), each [company, kind, name as
// shown, name as in Tally]; Tally's own reserved-name marker alone is not one (a reserved name cannot be retyped).
// In the heartbeat and the local status reply; read from this computer's files at most once a minute
var (
	exactBeatAt   time.Time
	exactBeatList []any
)

func exactBeat() []any {
	exactMu.Lock()
	defer exactMu.Unlock()
	if !exactBeatAt.IsZero() && time.Since(exactBeatAt) < time.Minute {
		return exactBeatList
	}
	exactBeatAt = time.Now()
	out := []any{}
	ds, _ := os.ReadDir(syncDir())
	for _, d := range ds {
		if !d.IsDir() {
			continue
		}
		o := readObjFile(filepath.Join(syncDir(), d.Name(), exactFileName))
		co := str(o["company"])
		if o == nil || co == "" {
			continue
		}
		var rows [][4]string
		for _, kind := range []string{exEmployee, exPayHead, exLedger, exCategory, exVchType, exCentre, exGroup} {
			for _, v := range exactKind(o, kind) {
				n := str(v)
				if exactWarn(n) {
					rows = append(rows, [4]string{co, kind, exactShown(n), n})
				}
			}
		}
		sort.Slice(rows, func(i, j int) bool {
			if rows[i][1] != rows[j][1] {
				return rows[i][1] < rows[j][1]
			}
			return rows[i][2] < rows[j][2]
		})
		for _, r := range rows {
			if len(out) >= 100 {
				break
			}
			out = append(out, []any{r[0], r[1], cutRunes(r[2], 200), cutRunes(r[3], 200)})
		}
	}
	exactBeatList = out
	return out
}

// a name worth a warning: something hidden besides Tally's own reserved-name marker ("\x04 " at its start: a reserved
// name, which cannot be retyped)
func exactWarn(n string) bool {
	if strings.HasPrefix(n, "\x04") {
		n = strings.TrimPrefix(strings.TrimPrefix(n, "\x04"), " ")
	}
	return exactHidden(n)
}

// the books' masters read in the ledger round (requests2519.go booksMasters): each chunk's names kept in the round
// (ls, "ex_<kind>", by GUID); the company's file takes each kind whole only when the round read it whole (exactNoteRound),
// so a master deleted in Tally is not kept (review F2 b)
func exactNoteBooks(ls M, key, answer string, rows []any) {
	elem := map[string]string{"voucherTypes": "VOUCHERTYPE", "costCentres": "COSTCENTRE", "costCategories": "COSTCATEGORY"}[key]
	if elem == "" || ls == nil {
		return
	}
	all := exactNamesOf(answer, elem, false)
	k := obj(ls["ex_"+key])
	if k == nil {
		k = M{}
	}
	for _, r := range rows {
		if g := str(at(arr(r), 0)); all[g] != "" {
			k[g] = all[g]
		}
	}
	ls["ex_"+key] = k
}

// the round's end (ledgers.go): each books kind read whole in it replaces the company's kept names of that kind (only the
// masters the round keeps: never a payroll centre)
func exactNoteRound(company string, ls M) {
	books := booksOfRound(ls)
	for key, kind := range map[string]string{"voucherTypes": exVchType, "costCentres": exCentre, "costCategories": exCategory} {
		dk := "bm_" + key
		if !truthy(ls[dk+"Done"]) || truthy(ls[dk+"Skip"]) || books == nil {
			continue
		}
		got, names := obj(ls["ex_"+key]), map[string]string{}
		for _, r := range arr(books[key]) {
			if g := str(at(arr(r), 0)); str(got[g]) != "" {
				names[g] = str(got[g])
			}
		}
		exactNoteWhole(company, kind, names)
	}
}
