package main

// Bridge 2.5.38 (next-post-autoheal; the owner, 19-Dec-2026: "I dont want this type of error at all"; "make every post to
// tally done"; "It should not check every few minutes..checking every few minutes would hang tally"). Two things, no new
// request to Tally (FinComLedgers and FinComTag, both on the allow-list, each exactly as built):
//
//  1. A ledger Tally says "does not exist" while this computer's held ledger list has it (healMissingLedgers). Only inside
//     the posting run that hit it, once, never on a timer: after the part's read back has pinned the exception on the one
//     entry that names the ledger (2.5.32's parkMissing), that ledger is read again from Tally by its MasterID (one
//     FinComLedgers chunk (m-1, m], under the 2 s stop, in the posting's own turn), so its name is kept exactly as Tally
//     holds it (2.5.27's exact names: a hidden line break, tab or double space). The review (B2): only an entry Tally
//     REJECTED ("errors": nothing of it kept) is sent again, rewritten with Tally's exact name, at most healTries sends
//     in all. An entry Tally KEPT in its Import Exceptions ("exceptions") is never sent again: its words tell a person to
//     accept it there; the exact name is kept for later postings. One read of a ledger a posting run (healReadOnce). The
//     read is under the 2 s stop (ledgerTC), its wait 1 s past it, as every ledger chunk. Tally gives no ledger of that MasterID (deleted there since
//     the last read): the entry says so in plain words; FinCom's existing create-ledger path makes it (never this bridge).
//     Tally's name the very one sent: not sent again (nothing would change), said in plain words.
//  2. The cloud's daily recheck of an entry that needs review (postcheck.go checkPostedEntry): the entry is looked for by
//     its FinCom tag on its date (FinComTag, any year Tally's company holds: an entry of an earlier financial year too),
//     ONE request per company and date for every entry of that date, answers kept for the day; at most tagLooksPerDay
//     new looks a company a day; none while a posting is going on or while a person is typing in Tally.
import (
	"fmt"
	"html"
	"regexp"
	"strings"
	"sync"
	"time"
)

const healTries = 2 // sends of one entry by this rule, in all (the first send not counted)

var reHealLedger = regexp.MustCompile(`(?i)\bledger\s*'([^\r\n]+?)'\s*does\s*not\s*exist`)

// the ledger names Tally said do not exist in this result's own line errors; nil when it names none, or any master that
// is not a ledger (cost centres, items, groups: not this rule's)
func healLedgerNames(b M) []string {
	var out []string
	for _, e := range strs(b["lineError"]) {
		u := html.UnescapeString(e)
		all := reMissingMaster.FindAllStringSubmatch(u, -1)
		led := reHealLedger.FindAllStringSubmatch(u, -1)
		if len(all) != len(led) {
			return nil
		}
		for _, m := range led {
			if n := strings.TrimSpace(m[1]); n != "" && !hasStr(out, n) {
				out = append(out, n)
			}
		}
	}
	return out
}

// the one ledger of the held list whose cleaned name is n (exactKey: case, white space and control characters folded);
// false when none, or more than one
func healHeld(company, n string) (ledRow, bool) {
	dir, err := companyDir(company)
	if err != nil {
		return ledRow{}, false
	}
	var hit []ledRow
	for _, r := range loadLedList(dir) {
		if exactKey(r.name) == exactKey(n) {
			hit = append(hit, r)
		}
	}
	if len(hit) != 1 || hit[0].mid <= 0 {
		return ledRow{}, false
	}
	return hit[0], true
}

// for tests: the re-read and the send (the real ones by default)
var (
	healReadFn = func(company string, port int, mid int64) ([]ledRow, error) {
		rows, _, err := readLedgerChunk(fin, company, port, mid-1, mid)
		return rows, err
	}
	healSendFn = sendImport
)

const healGoneWords = "Tally does not have ledger '%s' any more (FinCom read Tally's ledger list for it by its id %d: not there). FinCom creates it (Create the ledger, under its group in FinCom's list), then the entry is sent again once."

// healMissingLedgers: res, the results of request r (in its order), with each entry this rule sent again replaced by the
// new send's result. Called inside the posting's turn at Tally (invokeImport), right after the request's own reply
func healMissingLedgers(port int, company, job, guid string, r importReq, res []M) []M {
	if r.kind != "voucher" || len(res) != len(r.items) {
		return res
	}
	for i, b := range res {
		if b["ok"] == true {
			continue
		}
		// next-post-autoheal review B2: Tally's own reply tells the two apart. "exceptions": Tally KEPT the voucher in its
		// Import Exceptions (parked, 2.5.32) - never sent again (accepting the kept copy there would book it twice); the
		// ledger's exact name is still read and kept for later postings, and the entry says what a person does. "errors":
		// Tally REJECTED it (refusedByTally: made nothing of it, or the read back proved it was not made) - sent again with
		// Tally's exact name. Anything else (a batch-mate, nothing pinned): untouched
		kept := b["parked"] == true && b["readBackNotFound"] == true
		rejected := b["refusedByTally"] == true && b["accepted"] != true && b["parked"] != true
		if !kept && !rejected {
			continue
		}
		it := r.items[i]
		names := healNamedBy(healLedgerNames(b), str(it["xml"]))
		if len(names) == 0 {
			continue
		}
		var gone []string
		read := true
		for _, n := range names {
			h, ok := healHeld(company, n)
			if !ok {
				read = false // FinCom's own list does not have it (or has two): FinCom's create-ledger path, as before
				break
			}
			rows, err := healReadOnce(job, company, port, h.mid)
			if err != nil {
				writeLog(fmt.Sprintf("Posting job %s: ledger '%s' (Tally id %d) could not be read again (%s); entry %s stays as Tally said", job, n, h.mid, tallyTrouble(err.Error()), str(it["id"])))
				read = false
				break
			}
			if len(rows) == 0 {
				gone = append(gone, fmt.Sprintf(healGoneWords, n, h.mid))
			}
		}
		switch {
		case kept:
			// Tally's own words first (the register reads its reason from them), then what a person does
			w := strings.TrimSpace(strings.Replace(str(b["message"]), missingParkedTail, "", 1))
			if len(gone) > 0 {
				w += " " + strings.Join(gone, " ")
				b["ledgerGone"] = names
			}
			w = strings.TrimSpace(w + " " + healKeptWords)
			b["message"] = w
			if b["reason"] != nil {
				b["reason"] = w
			}
		case !read:
		case len(gone) > 0:
			b["message"], b["ledgerGone"] = strings.Join(gone, " "), names
			if b["reason"] != nil {
				b["reason"] = b["message"]
			}
		default:
			res[i] = healSend(port, company, job, guid, it, b, names)
		}
	}
	return res
}

// the words of an entry Tally kept in its Import Exceptions (the owner's review B2): never sent again by FinCom
const healKeptWords = "Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it there. FinCom will not send it again."

// the names of ns that the entry's own XML names (folded as 2.5.32's missingMasters): a rejected batch's line errors
// name every entry's missing ledgers, only this entry's own count
func healNamedBy(ns []string, x string) []string {
	has := map[string]bool{}
	for _, m := range reTagText.FindAllStringSubmatch(x, -1) {
		has[nameFold(html.UnescapeString(m[1]))] = true
	}
	var out []string
	for _, n := range ns {
		if has[nameFold(n)] {
			out = append(out, n)
		}
	}
	return out
}

// one read of a ledger by its MasterID a posting run (job): the batch's entries naming it share it
var healReads = struct {
	sync.Mutex
	by map[string]healRead
}{by: map[string]healRead{}}

type healRead struct {
	rows []ledRow
	err  error
}

func healReadOnce(job, company string, port int, mid int64) ([]ledRow, error) {
	k := fmt.Sprintf("%s|%d|%s|%d", job, port, strings.ToLower(company), mid)
	healReads.Lock()
	if r, ok := healReads.by[k]; ok {
		healReads.Unlock()
		return r.rows, r.err
	}
	healReads.Unlock()
	rows, err := healReadFn(company, port, mid)
	healReads.Lock()
	if len(healReads.by) > 500 {
		healReads.by = map[string]healRead{} // shortcut: a small memory, cleared when full; a run never holds 500 ledgers' reads
	}
	healReads.by[k] = healRead{rows, err}
	healReads.Unlock()
	return rows, err
}

// the entry sent again with Tally's exact names (read just now), at most healTries times; the last result
func healSend(port int, company, job, guid string, it, b M, names []string) M {
	x := str(it["xml"])
	for try := 1; try <= healTries; try++ {
		y, ch, why := exactRewriteNames(exactIndexOf(company, guid), x)
		if why != "" || len(ch) == 0 {
			if why == "" {
				why = "FinCom read ledger '" + strings.Join(names, "', '") + "' again from Tally and Tally holds it by the very name sent"
			}
			b["message"] = str(b["message"]) + " Not sent again: " + why + "."
			if b["reason"] != nil {
				b["reason"] = b["message"]
			}
			return b
		}
		writeLog(exactEntryLog("voucher", str(it["id"]), ch))
		// the record of the first send goes (Tally made nothing of it in its books), the new send notes it again before it goes
		acceptedForgetMany([]string{acceptedKey(str(it["id"]), x)})
		n := M{}
		for k, v := range it {
			n[k] = v
		}
		n["xml"] = y
		o := healSendFn(port, company, job, importReq{kind: "voucher", report: "Vouchers", bank: isBankItem(it), items: []M{n}})
		if o.err != nil || len(o.results) != 1 {
			if o.err != nil && !tallyNoAnswer(o.err) {
				// nothing reached Tally (Tally rejected the first send too: nothing of it is kept there); may go again
				b["message"] = str(b["message"]) + " Not sent again with Tally's exact name: Tally could not be reached (" + tallyTrouble(o.err.Error()) + "); Send again posts it."
				return b
			}
			if o.err != nil {
				return unknownResults(port, company, job, importReq{kind: "voucher", items: []M{n}}, o.err, o.seconds)[0]
			}
			return b
		}
		nb := o.results[0]
		nb["healed"] = try
		if nb["ok"] == true {
			nb["message"] = "Sent again with Tally's exact ledger name ('" + strings.Join(names, "', '") + "' carries a character Tally keeps hidden): in Tally. (Tally had rejected the first send: nothing of it was kept.)"
			writeLog(fmt.Sprintf("Posting job %s: entry %s sent again with Tally's exact ledger name (try %d): in Tally", job, str(it["id"]), try))
			return nb
		}
		b, x = nb, y
		// another reason now (Tally's own words for it), or Tally kept it this time: never sent again by this rule; the same
		// ledger rejected again: the next try (the run's one read of it, never read again)
		if len(healLedgerNames(nb)) == 0 || nb["refusedByTally"] != true || nb["accepted"] == true || nb["parked"] == true {
			return nb
		}
	}
	return b
}

// --- 2. the daily look by FinCom tag (postcheck.go): one FinComTag per company and date, kept for the day
const tagLooksPerDay = 7 // new FinComTag looks a company a day (resentMaxDates' bound), each under the 2 s stop

type tagAnswer struct {
	keys []vchKey
	err  error
}

var tagDay = struct {
	sync.Mutex
	day  string
	ans  map[string]tagAnswer // company|date -> the answer
	used map[string]int       // company -> new looks today
}{}

// for tests
var (
	tagLookFn = resentLook
	tagToday  = func() string { return time.Now().Format("20060102") }
)

// the entries carrying FinCom's marks on that date in that company: asked once a day (cached), at most tagLooksPerDay
// new looks a company a day; asked reports whether Tally was asked now; budget: the day's looks are used up
func tagLookDay(port int, company, date string) (keys []vchKey, err error, asked, budget bool) {
	tagDay.Lock()
	if d := tagToday(); tagDay.day != d {
		tagDay.day, tagDay.ans, tagDay.used = d, map[string]tagAnswer{}, map[string]int{}
	}
	co := fmt.Sprint(port) + "|" + strings.ToLower(company) // (the Tally on that port: its own answers and its own bound)
	k := co + "|" + date
	if a, ok := tagDay.ans[k]; ok {
		tagDay.Unlock()
		return a.keys, a.err, false, false
	}
	if tagDay.used[co] >= tagLooksPerDay {
		tagDay.Unlock()
		return nil, nil, false, true
	}
	tagDay.used[co]++
	tagDay.Unlock()
	keys, err = tagLookFn(port, company, date)
	tagDay.Lock()
	if err == nil {
		tagDay.ans[k] = tagAnswer{keys, nil} // an answer kept for the day; a failed look is not (it may be asked tomorrow)
	} else if _, rd := err.(*resentDateErr); rd {
		tagDay.ans[k] = tagAnswer{keys, err}
	}
	tagDay.Unlock()
	return keys, err, true, false
}

// the words a "not seen" by FinCom tag starts with (migration 258 reads them: proven not in Tally on that date)
const tagAbsentWords = "Not in Tally by its FinCom mark:"

// "not seen" proven by the FinCom tag look: Tally answered for that exact company and date, whole, and no entry of the date
// carries the mark (the cloud may then send it again once, migration 258)
func tagNotSeen(rep M, name, date, tag string) M {
	rep["result"] = "notseen"
	rep["words"] = cut(fmt.Sprintf("%s Tally's entries of %s in %s carry no %s (looked for by its FinCom mark, Tally's whole answer for that date).", tagAbsentWords, ddmmyyyy(date), name, tag), 480)
	return rep
}

// an import into that company: the day's answers of its dates are no longer the truth (looked again when asked)
func tagDayForget(port int, company string) {
	tagDay.Lock()
	defer tagDay.Unlock()
	pre := fmt.Sprint(port) + "|" + strings.ToLower(company) + "|"
	for k := range tagDay.ans {
		if strings.HasPrefix(k, pre) {
			delete(tagDay.ans, k)
		}
	}
}
