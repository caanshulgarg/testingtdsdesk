// Posting to Tally: masters first (one request each), then the vouchers in batched requests; Tally's import reply is
// trusted (round 15, 03-Oct-2026: no read-back, no duplicate check against Tally). As bridge 1.15.0 (Invoke-Import,
// Read-ImportResult, Remove-TallyVoucher).
package main

import (
	"errors"
	"fmt"
	"html"
	"regexp"
	"strings"
	"sync/atomic"
	"time"
)

var reTag = regexp.MustCompile(`TDSDesk:[A-Za-z0-9._-]+`)

// what Tally answered to an import
func readImportResult(text string) M {
	n := func(tag string) int { return toInt(group(tagOpenRe(tag)+`\s*(-?\d+)\s*</`+tag+`\s*>`, text, 1)) }
	var errs []string
	for _, m := range re(tagOpenRe("LINEERROR")+`([\s\S]*?)</LINEERROR\s*>`).FindAllStringSubmatch(text, -1) {
		errs = append(errs, html.UnescapeString(html.UnescapeString(strings.TrimSpace(m[1]))))
	}
	created, altered, errors_, exceptions, ignored := n("CREATED"), n("ALTERED"), n("ERRORS"), n("EXCEPTIONS"), n("IGNORED")
	ok := created+altered > 0 && errors_ == 0 && exceptions == 0
	msg := strings.Join(errs, " ")
	if !ok && msg == "" {
		switch {
		case ignored > 0:
			msg = "Tally ignored it (it may already exist)."
		case exceptions > 0:
			// 2.5.31: Tally's reply carries only the count (EXCEPTIONS, no LINEERROR); the reason is only in Tally's own
			// Import Exceptions list. On the owner's Tally (16-Dec-2026): mostly "Voucher No. is missing" (a voucher type
			// numbered by hand, Manual numbering, and no VOUCHERNUMBER sent), a few "Referenced master is missing"
			msg = "Tally reported an exception. Check the ledger names and the voucher type. Tally keeps it in its Import Exceptions list (its reply does not say why): usually a voucher number missing where the voucher type is numbered by hand, or a ledger or other master not in Tally."
		default:
			msg = "Tally did not create it."
		}
	}
	return M{"ok": ok, "created": created, "altered": altered, "errors": errors_, "exceptions": exceptions, "ignored": ignored, "message": msg, "lastVchId": group(tagOpenRe("LASTVCHID")+`\s*(\d+)\s*</LASTVCHID\s*>`, text, 1),
		"lineErrors": toAny(errs)} // round 15: the LINEERROR texts themselves
}

// the fixed start of every Import Data request (importEnvelope): the allow-list's Import fast path matches only this,
// at the very start of the request, never '<TALLYREQUEST>Import' somewhere inside another request
const importHead = "<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>"

func importEnvelope(report, company, body string) string {
	return importHead + report + "</REPORTNAME>" +
		"<STATICVARIABLES><SVCURRENTCOMPANY>" + esc(tallyCo(company)) + "</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA>" + body + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"
}

func flat(s string) string { return re(`\s+`).ReplaceAllString(s, " ") }

// posting may happen only from the one bridge that posts: never in test mode (beside bridge 1.15.0)
func postingAllowed() error {
	if !cfgB("AllowImport") {
		return errors.New("Posting to Tally is switched off in tds-bridge.config.json (AllowImport).")
	}
	if why := readOnlyWhy(); why != "" {
		return errors.New(why)
	}
	return nil
}

// posting to this company: allowed at all, and the company within PostOnly (security M1, round 11: every import path,
// the local /import route included, refuses here before anything is asked of Tally)
func postingAllowedFor(company string) error {
	if err := postingAllowed(); err != nil {
		return err
	}
	if why := postOnlyRefusal(company); why != "" {
		return errors.New(why)
	}
	// 2.5.15 item 4: never a posting while this computer's record of what it sent cannot be read
	if err := postedRecordErr(); err != nil {
		return err
	}
	return nil
}

// --- round 15 (03-Oct-2026, the owner's decision): posting is fast and never held by a read-back; Tally's import
// reply is trusted; no voucher id is ever inferred. Nothing in the posting path asks Tally anything but the one
// company check and the imports: no duplicate check against Tally (TDSDeskDupCheck), no tag read-back (FinComTag), no
// voucher-id lookup (FinComByMaster), no "checking" cycle. Those requests stay in the code for the read test and the
// owner-started Check Tally only. The duplicate check is this computer's own record (sync\posted-ids.json).

const (
	defaultBatchBills = 10
	defaultBatchBank  = 50
	maxBatch          = 500
)

// a batch size within 1..500
func clampBatch(n int) int {
	if n < 1 {
		return 1
	}
	if n > maxBatch {
		return maxBatch
	}
	return n
}

// bills (vouchers that are not bank lines) per import request: PostBatchBills (the file, or FinCom's beat), default 10
func postBatchBills() int { return clampBatch(keepNum("PostBatchBills", defaultBatchBills)) }

// bank lines per import request: PostBatchBank, default 50
func postBatchBank() int { return clampBatch(keepNum("PostBatchBank", defaultBatchBank)) }

// a bank line: marked so by FinCom (bank: true), else a Payment, Receipt or Contra voucher. 2.5.18 (review M1 / L1 of
// 7db75b73c): a payroll voucher never is, whatever it is marked or its type is named: payroll is decided before bank, so it
// is always a bill posted alone (planImports, postQueue.next) and its time is never learned into either pace
func isBankItem(it M) bool {
	if isPayrollItem(it) {
		return false
	}
	if truthy(it["bank"]) {
		return true
	}
	x := str(it["xml"])
	vt := tagRaw(x, "VOUCHERTYPENAME")
	if strings.TrimSpace(vt) == "" {
		vt = group(`VCHTYPE="([^"]*)"`, x, 1)
	}
	switch strings.ToLower(strings.TrimSpace(html.UnescapeString(vt))) {
	case "payment", "receipt", "contra":
		return true
	}
	return false
}

// why an entry cannot be sent at all ("" when it can): no valid date, or not a VOUCHER, LEDGER or GROUP (a voucher type
// may only have its numbering changed: no other field, and only an Alter; 2.5.25: a COSTCENTRE only as a new payroll
// employee exactly as FinCom builds it, employees2525.go)
func cannotSend(x string) string {
	// fix in place (decision 7 of 23-Nov-2026): an existing voucher, ledger or group is never altered by a posting; the
	// two approved fix forms (fixalter.go) are the only way
	if reFixMark.MatchString(re(`^\s*<[^>]*>`).FindString(x)) {
		return "An existing voucher, ledger or group is changed only by FinCom's fix in place, never by a posting."
	}
	// review of 595554fbe: an ACTION written with a character reference (Tally reads "&#65;lter" as Alter) is never sent
	if reActionAmp.MatchString(x) {
		return "An entry's ACTION is written as FinCom writes it (Create or Delete), never with & in it."
	}
	vtOnly := false
	if re(`^\s*<VOUCHERTYPE\b`).MatchString(x) {
		inner := re(`(?s)^\s*<VOUCHERTYPE[^>]*>|</VOUCHERTYPE>\s*$`).ReplaceAllString(x, "")
		tags := re(`<([A-Z.]+)>`).FindAllStringSubmatch(inner, -1)
		other := false
		for _, t := range tags {
			if t[1] != "NAME" && t[1] != "NUMBERINGMETHOD" && t[1] != "PREVENTDUPLICATES" {
				other = true
			}
		}
		vtOnly = strings.Contains(x, `ACTION="Alter"`) && len(tags) > 0 && !other
	}
	// a voucher without a proper date never reaches Tally (Tally answers "Voucher date is missing" but may still make it)
	if re(`^\s*<VOUCHER\b`).MatchString(x) && !re(tagOpenRe("DATE")+`(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])</DATE\s*>`).MatchString(x) {
		return "The entry has no valid date, so it was not sent to Tally."
	}
	// 2.5.25 (the owner's approval of 09-Dec-2026; employees2525.go): a payroll employee created, ONE COSTCENTRE exactly as
	// FinCom builds it (Create only; its name, an optional employee group, the cost category, For payroll Yes); any other
	// cost centre, an Alter or a Delete of one, or one with another field, is refused in plain words
	if re(`(?i)^\s*<\s*COSTCENTRE\b`).MatchString(x) {
		return employeeMasterShape(x)
	}
	// 2.5.26 (costalloc2526.go): a voucher's split by employee (cost centres) is a whole break-up of its ledger line
	if why := costAllocShape(x); why != "" && re(`^\s*<VOUCHER\b`).MatchString(x) {
		return why
	}
	if !re(`^\s*<(VOUCHER|LEDGER|GROUP)\b`).MatchString(x) && !vtOnly {
		return "Only VOUCHER, LEDGER or GROUP objects or a new payroll employee can be posted, or a voucher type's numbering changed."
	}
	return ""
}

// one import request: its kind, Tally's report, and the entries ({id, xml}) it carries in one TALLYMESSAGE
type importReq struct {
	kind, report string
	bank         bool
	items        []M
	// 2.5.34 (re-review F3): told the entries held back (never sent) before the request goes, so a job takes them out of
	// its in-flight ids on the disk first (a restart mid-request never takes them for sent)
	onHold func(unsent []M)
	// 2.5.40: the posting run's voucher counter (nil: asked before the part, as before)
	ctr *runCounter
}

// 2.5.40 (the owner, 20-Dec-2026: "Speed of posting must improve..it should not hamper at all"): Tally's voucher counter
// through one posting run. After a part Tally made whole (its reply's CREATED + ALTERED), the counter before the next part
// is taken as the one before it plus what Tally made: never above Tally's own (each entry Tally makes takes a new AlterID),
// so the read back can only count MORE entries found and so judge fewer refused (nothing is ever sent again on it). The
// company check (FinComCompany) is asked again before a part only when this run has no such counter, the part carries an
// entry the bridge numbers from its copy (vnNeedsCounter: Tally's own figure wanted), or a person is typing in Tally. Not known: each entry
// goes alone (its reply names it), the check asked again after runSingles of them
type runCounter struct {
	alt     int64
	known   bool
	singles int // entries still to go alone before the check is asked again
}

const runSingles = 10

// the request without the entries of these results (2.5.34: held back, never sent)
func (r importReq) without(res []M) importReq {
	gone := map[string]bool{}
	for _, x := range res {
		gone[str(x["id"])] = true
	}
	o := r
	o.items = nil
	for _, it := range r.items {
		if !gone[str(it["id"])] {
			o.items = append(o.items, it)
		}
	}
	return o
}

// the record keys of the request's entries
func (r importReq) keys() []string {
	var o []string
	for _, it := range r.items {
		o = append(o, acceptedKey(str(it["id"]), str(it["xml"])))
	}
	return o
}

// the record (posted-ids.json) could not be written before a send: nothing is sent (never tallyNoAnswer: the job waits)
var errRecordNotWritten = errors.New("the record of what was sent (posted-ids.json) could not be written: record not written; nothing sent")

// 2.5.15 (review M1 of 68308695f): the record written but not on the disk before the send: nothing is sent, as above
var errRecordNotFlushed = fmt.Errorf("Could not save the posting record on this computer; nothing was sent to Tally (%w)", errRecordNotWritten)

func (r importReq) envelope(company string) string {
	var b strings.Builder
	b.WriteString(`<TALLYMESSAGE xmlns:UDF="TallyUDF">`)
	for _, it := range r.items {
		b.WriteString(str(it["xml"]))
	}
	b.WriteString("</TALLYMESSAGE>")
	return importEnvelope(r.report, company, b.String())
}

// the requests for these entries: each master on its own (as always), then the bills in requests of PostBatchBills,
// then the bank lines in requests of PostBatchBank
func planImports(masters, vouchers []M) []importReq {
	var o []importReq
	for _, m := range masters {
		o = append(o, importReq{kind: "master", report: "All Masters", items: []M{m}})
	}
	var bills, bank []M
	for _, v := range vouchers {
		if isBankItem(v) {
			bank = append(bank, v)
		} else {
			bills = append(bills, v)
		}
	}
	chunk := func(a []M, n int, isBank bool) {
		for len(a) > 0 {
			k := dateCut(a, minI(n, len(a))) // 2.5.40: a part never spans more dates than one read back takes
			o = append(o, importReq{kind: "voucher", report: "Vouchers", bank: isBank, items: a[:k]})
			a = a[k:]
		}
	}
	// 2.5.18: a payroll voucher always goes alone (its own allow-list id holds exactly one voucher)
	var plain []M
	for _, v := range bills {
		if isPayrollItem(v) {
			o = append(o, importReq{kind: "voucher", report: "Vouchers", items: []M{v}})
		} else {
			plain = append(plain, v)
		}
	}
	bills = plain
	chunk(bills, postBatchBills(), false)
	chunk(bank, postBatchBank(), true)
	return o
}

// 2.5.40 (the owner, 20-Dec-2026: "1 bad entry should not hold complete batch"): how many of the first k entries go in
// one part so that it carries at most readBackMaxDays dates, so a part Tally makes only partly is always read back whole
// (planImports, postQueue.next). The read back off (readBackMaxDays < 1, tests): by count only, as before
func dateCut(items []M, k int) int {
	if readBackMaxDays < 1 {
		return k
	}
	seen := map[string]bool{}
	for i := 0; i < k; i++ {
		if d := tagDate(str(items[i]["xml"]), "DATE"); d != "" && !seen[d] {
			if len(seen) == readBackMaxDays {
				return i
			}
			seen[d] = true
		}
	}
	return k
}

// the caps on Tally's words (review of 2.1.8, finding 6: a request of 500 with 500 line errors must not grow
// progress.json and every posts_update with the square of the batch)
const (
	replyLineErrors = 3   // LINEERROR texts in the message
	replyLineCut    = 200 // characters of each
	lineErrorKeep   = 5   // LINEERROR texts kept per entry (lineError)
)

// Tally's reply in one line: "Tally's reply: created 3 of 5, errors 2: <LINEERROR> | <LINEERROR> | <LINEERROR> and N more"
func replyLine(s int, rr M, lineErr []string) string {
	l := fmt.Sprintf("Tally's reply: created %d of %d", toInt(rr["created"]), s)
	for _, k := range []string{"altered", "errors", "exceptions", "ignored"} {
		if n := toInt(rr[k]); n > 0 {
			l += fmt.Sprintf(", %s %d", k, n)
		}
	}
	if len(lineErr) > 0 {
		var parts []string
		for i, e := range lineErr {
			if i >= replyLineErrors {
				parts = append(parts, fmt.Sprintf("and %d more", len(lineErr)-replyLineErrors))
				break
			}
			if len(e) > replyLineCut {
				e = e[:replyLineCut] + "..."
			}
			parts = append(parts, e)
		}
		l += ": " + strings.Join(parts, " | ")
	}
	return l
}

// the LINEERROR texts kept on an entry: the first few, each cut
func lineErrorKept(lineErr []string) []string {
	var o []string
	for i, e := range lineErr {
		if i >= lineErrorKeep {
			break
		}
		if len(e) > replyLineCut {
			e = e[:replyLineCut] + "..."
		}
		o = append(o, e)
	}
	return o
}

// an import request's own timeout (review of 2.1.8, finding 7): PostTimeoutSec (default 120 s) or 20 s + 0.5 s per
// voucher, whichever is larger, capped at 300 s; not the 20 s read cap (TallyMaxSec), so the owner's batch bounds can be used
func importTimeoutSec(n int) int {
	t := keepNum("PostTimeoutSec", 120)
	if byN := keepNum("PostTimeoutBaseSec", 20) + n/2; byN > t { // the 20 s base is a setting only so the tests can shorten it
		t = byN
	}
	if t > 300 {
		t = 300
	}
	return t
}

func round3(f float64) float64 { return float64(int64(f*1000+0.5)) / 1000 }

// the voucher's date (yyyymmdd) and type, from the XML sent
func voucherDateType(x string) (string, string) {
	vt := strings.TrimSpace(tagRaw(x, "VOUCHERTYPENAME"))
	if vt == "" {
		vt = strings.TrimSpace(group(`VCHTYPE="([^"]*)"`, x, 1))
	}
	return tagDate(x, "DATE"), html.UnescapeString(vt)
}

// what one import request came to
type importOutcome struct {
	results []M     // one per entry (nil when err is set)
	unsent  []M     // 2.5.34: entries held back before the request, never sent (their results), whatever err says
	note    M       // {n, kind, seconds, created, altered, exceptions, ignored, errors, lastVchId} for the job view
	err     error   // Tally not reached, or it did not answer (tallyNoAnswer tells which)
	seconds float64 // how long the request took
	// 2.5.40: entries of the part NOT sent (Tally's voucher counter not known before it): they stay first in the queue for
	// the next part; the request carried the part's first entry alone, so its outcome names that entry
	rest []M
	// 2.5.40: the part's read back was not answered: asked once more at the end of the same posting run (readBackLater);
	// nil when nothing is left to read back
	readBackAgain func() bool
	// 2.5.40 (independent review, item 4): sent without the run's counter (one entry alone): a job waits on Tally after
	// singlesLost of these in a row went unanswered
	alone bool
}

// one import request to Tally, and the rule on its reply (A2): CREATED + ALTERED == S, ERRORS 0, EXCEPTIONS 0 and no
// LINEERROR -> every entry is posted (ok, byReply, verified false; vchId only when S == 1); anything else -> every entry
// needs review with Tally's counts and words, accepted when Tally made any. Every voucher Tally accepted is recorded
// as sent on this computer, so no later job sends it again
func sendImport(port int, company, job string, r importReq) (o importOutcome) {
	var rest []M
	alone := false
	defer func() { o.rest, o.alone = rest, alone }()
	// 2.2.0: an import at Tally (a job's too): the recorder's uploader never starts a send meanwhile; each one ended is
	// a new gap between imports (one group of lines may go in it while a posting is going)
	importsInFlight.Add(1)
	defer func() { importsInFlight.Add(-1); importGaps.Add(1) }()
	// review of 2.1.8, finding 1: every voucher is on the record as sent (no answer yet) BEFORE the request goes, so a
	// bridge that dies while the request is in flight never sends them again; the reply rewrites the note. The record
	// not written (F1): nothing is sent (a "not reached" error: the job waits and tries later)
	keys := r.keys()
	if r.kind == "voucher" {
		if err := noteSentMany(keys, company, job, "", len(r.items), "", "", sentRemotes(r.items)); err != nil {
			return importOutcome{err: errRecordNotWritten}
		}
	}
	// 2.5.15 (safefile.go; the owner's decision of 13-Nov-2026; review H1 of b41667d51): posted-ids.json on the disk, this
	// request's own note with every earlier one, before the request goes (a power cut mid-request never loses the note,
	// so nothing is sent twice): one flush a request to Tally; the saves themselves never wait for it
	if err := postedDurableWait(); err != nil {
		// review M1/M2 of 68308695f: the record not on the disk (twice, or not in 1.5 s): nothing goes to Tally
		if r.kind == "voucher" {
			acceptedForgetMany(keys)
		}
		writeLog("Posting: posted-ids.json could not be saved to the disk (" + err.Error() + "); nothing was sent to Tally")
		return importOutcome{err: errRecordNotFlushed}
	}
	// 2.5.20 review (P2): Tally's voucher counter right before this request: an entry this request made or altered has
	// an AlterID above it; an older one carrying the same mark does not. Final review of ee9ab40d3: read again for each
	// part (FinComCompany, the approved company check, under the 2 s stop with the posting's priority), so an entry a
	// person altered since the job's own check is older than the part too; no answer or no numbers: not known (the
	// part, if Tally makes it only partly, then needs review whole); the send itself never waits on it
	var preAlt int64
	var preKnown bool
	switch c := r.ctr; {
	case r.kind != "voucher":
	case c != nil && c.singles > 0:
		c.singles-- // 2.5.40: not known in this run: not asked again yet, the entry goes alone (below)
	case c != nil && c.known && !vnNeedsCounter(company, r.items) && !typingInTally():
		preAlt, preKnown = c.alt, true // 2.5.40: the run's own counter (runCounter), no request
	default:
		preAlt, preKnown = partCounter(port, company, r.kind)
		if c != nil {
			c.alt, c.known = preAlt, preKnown
			if !preKnown {
				c.singles = runSingles - 1
			}
		}
	}
	if c := r.ctr; c != nil && r.kind == "voucher" {
		c.known = false // known again only from a reply Tally made whole (below)
		alone = !preKnown
	}
	// 2.5.40 (the owner, 20-Dec-2026): the counter not known, a part Tally made only partly could not be read back and
	// every entry of it would wait for review: the part's first entry goes alone (its reply names it), the rest is not sent
	// now (off this computer's record and its in-flight ids again) and goes in the next part
	if r.kind == "voucher" && !preKnown && len(r.items) > 1 {
		rest = r.items[1:]
		acceptedForgetMany(keys[1:])
		if r.onHold != nil {
			r.onHold(rest)
		}
		r.items, keys = r.items[:1], keys[:1]
		writeLog(fmt.Sprintf("Posting job %s: Tally's voucher counter not known before the part: 1 entry sent alone, %d go in the next part", job, len(rest)))
	}
	// 2.5.31 (the owner's decision of 16-Dec-2026, vchno2531.go): a voucher FinCom sent without a number goes with the
	// next number of its type in this company (a type numbered by hand parks it in Tally's Import Exceptions otherwise)
	given, noNumberWhy, vnMethods := map[string]vnGiven{}, map[string]string{}, map[string]string{}
	var unsent []M
	if r.kind == "voucher" {
		// 2.5.34 (vchno2534.go): a type whose numbering is not known here is read again once first, in this posting's turn
		fo := vnFill(port, company, r.items, preAlt, preKnown)
		r.items, given, noNumberWhy, vnMethods = fo.items, fo.given, fo.why, fo.method
		// (the review of 3287e9cbf) a type Tally numbers by hand that no read of Tally gives a number: not sent (Tally would
		// only set a copy aside); off this computer's record again, its own result
		if len(fo.hold) > 0 {
			var heldKeys []string
			for _, it := range r.items {
				id := str(it["id"])
				if !fo.hold[id] {
					continue
				}
				heldKeys = append(heldKeys, acceptedKey(id, str(it["xml"])))
				d, vt := voucherDateType(str(it["xml"]))
				unsent = append(unsent, M{"id": it["id"], "kind": r.kind, "company": company, "port": port, "ok": false, "notSent": true, "vchDate": d, "vchType": vt,
					"numberWhy": fo.why[id], "numberMethod": or(fo.method[id], "not known"), "message": fo.why[id] + " " + vnNotSentTail})
			}
			acceptedForgetMany(heldKeys)
			if r.onHold != nil {
				r.onHold(unsent)
			}
			r = r.without(unsent)
			keys = r.keys()
			if len(r.items) == 0 {
				return importOutcome{unsent: unsent, note: M{"n": 0, "kind": r.kind, "seconds": 0, "created": 0, "altered": 0, "exceptions": 0, "ignored": 0, "errors": 0, "lastVchId": ""}}
			}
		}
	} else {
		// a voucher type altered by a posting (its numbering method may change): not numbered until the masters are read
		for _, it := range r.items {
			if m := re(`^\s*<VOUCHERTYPE\s+NAME="([^"]*)"`).FindStringSubmatch(str(it["xml"])); m != nil {
				vnTypeForget(company, html.UnescapeString(m[1]))
			}
		}
	}
	t0 := time.Now()
	sentAt := t0.Format(time.RFC3339)
	tagDayForget(port, company) // 2.5.38: the day's look by FinCom mark is not the truth after an import (heal2538.go)
	raw, err := invokeTally(fin, port, r.envelope(company), importTimeoutSec(len(r.items)))
	secs := round3(time.Since(t0).Seconds())
	if err != nil {
		if !tallyNoAnswer(err) && r.kind == "voucher" {
			acceptedForgetMany(keys) // nothing reached Tally (F2): the notes made before the send go, on every route
		}
		// 2.5.31: nothing reached Tally: the numbers go back; Tally may have made them (no answer): kept
		keep := map[string]string{}
		for id, g := range given {
			if tallyNoAnswer(err) {
				keep[id] = g.no
			}
		}
		vnSettle(company, given, keep, nil)
		return importOutcome{err: err, seconds: secs, unsent: unsent}
	}
	rr := readImportResult(raw)
	shown := re(`^.*?(<IMPORTRESULT>|<RESPONSE>)`).ReplaceAllString(flat(raw), "$1")
	writeLog("    Tally replied: " + cut(shown, 400))
	s := len(r.items)
	created, altered, errs, exc, ign, lv := toInt(rr["created"]), toInt(rr["altered"]), toInt(rr["errors"]), toInt(rr["exceptions"]), toInt(rr["ignored"]), str(rr["lastVchId"])
	lineErr := strs(rr["lineErrors"])
	trusted := created+altered == s && errs == 0 && exc == 0 && len(lineErr) == 0
	refused := !trusted && created == 0 && altered == 0 && exc == 0 && ign == 0 && (errs > 0 || len(lineErr) > 0)
	note := M{"n": s, "kind": r.kind, "seconds": secs, "created": created, "altered": altered, "exceptions": exc, "ignored": ign, "errors": errs, "lastVchId": lv}
	var out []M
	for _, it := range r.items {
		id, x := it["id"], str(it["xml"])
		b := M{"id": id, "kind": r.kind, "company": company, "port": port, "lastVchId": lv, "created": created, "altered": altered, "errors": errs, "exceptions": exc, "ignored": ign,
			"sentAt": sentAt, "secondsReq": secs, "batchN": s, "batchEnd": lv}
		vchID := ""
		if s == 1 && lv != "" {
			vchID = lv // one entry in the request: Tally's last voucher id is its own; never inferred for more
		}
		if r.kind == "voucher" {
			b["vchDate"], b["vchType"] = voucherDateType(x)
		}
		if g, ok := given[str(id)]; ok {
			b["vchNumber"] = g.no // 2.5.31: the number the bridge gave it (FinCom sent none)
		}
		if w := noNumberWhy[str(id)]; w != "" {
			b["numberWhy"] = w // 2.5.31: a type Tally numbers by hand, and why no number was given
		}
		if m, ok := vnMethods[str(id)]; ok {
			b["numberMethod"] = or(m, "not known") // 2.5.34: how Tally numbers its type, as the bridge read it for this send
		}
		if trusted {
			b["ok"], b["verified"], b["byReply"], b["message"] = true, false, true, ""
			if vchID != "" {
				b["vchId"] = vchID
			}
			if altered > 0 && created == 0 {
				b["altered1"] = true
				if r.kind != "voucher" {
					b["message"] = "Altered in Tally: it existed already"
				}
			}
		} else if !refused {
			// Tally made something of the request (or excepted or ignored some of it), not all of it as asked: needs review
			// (Tally's counts and words), and on this computer's record (never sent again by itself)
			b["ok"], b["needsReview"], b["accepted"] = false, true, true
			b["lineError"] = toAny(lineErrorKept(lineErr))
			b["message"] = replyLine(s, rr, lineErr)
		} else {
			// (19-Nov-2026) Tally created, altered and excepted nothing of it, and said errors: plainly failed in Tally's
			// own words (never "needs review"); not on this computer's record, so it may go again (Retry)
			b["ok"], b["accepted"], b["refusedByTally"] = false, false, true
			b["lineError"] = toAny(lineErrorKept(lineErr))
			b["message"] = replyLine(s, rr, lineErr)
		}
		out = append(out, b)
	}
	// 2.5.20 P2 (the owner's decision of 23-Nov-2026): Tally made the request only partly: that part alone is read back
	var forget []string
	var readBackAgain func() bool
	if r.kind == "voucher" && !trusted && !refused {
		judge := (errs > 0 || len(lineErr) > 0) && exc == 0 && ign == 0
		var whole, unanswered bool
		forget, whole, unanswered = readBackPart(port, company, job, r, out, created+altered, judge, preAlt, preKnown)
		if unanswered {
			// 2.5.40: asked once more at the end of this posting run; nothing is sent again whatever it finds
			readBackAgain = func() bool {
				fg, wh, un := readBackPart(port, company, job, r, out, created+altered, judge, preAlt, preKnown)
				if un {
					return false
				}
				if wh && exceptionsNamed(r.items, lineErr, created+altered, exc, errs, ign) {
					parkMissing(r.items, out, lineErr, s, rr)
				}
				if len(fg) > 0 {
					acceptedForgetMany(fg)
				}
				return true
			}
		}
		// 2.5.32 (missing2532.go): every exception names a master Tally does not have, and the read back found exactly
		// what Tally made: the entries not found are parked as 2.5.31's (Tally holds them in its Import Exceptions), never
		// refused: on this computer's record, their numbers held
		if whole && exceptionsNamed(r.items, lineErr, created+altered, exc, errs, ign) {
			if pk := parkMissing(r.items, out, lineErr, s, rr); pk != nil {
				n := 0
				for _, b := range pk {
					if b {
						n++
					}
				}
				writeLog(fmt.Sprintf("Posting job %s: %d entr(ies) Tally excepted for a master it does not have, not found by the read back: parked (Tally's Import Exceptions), kept on this computer's record, their numbers held", job, n))
			}
		}
	}
	// 2.5.31: an entry still not confirmed after the read back, in a request Tally excepted with no word (its reply carries
	// only the count): Tally set it aside in its Import Exceptions list; not in the books (the settle and retire rules as
	// before). A number the bridge gave goes back only when Tally made nothing of the request, refused the entry, or a
	// read back ran and did not find it; else it stays held (Tally may have made the entry); found: Tally's own number.
	// 2.5.32 (the re-review): with exceptions, a number is never given back: an entry not found may be held in Tally's
	// Import Exceptions with that number, whatever Tally's words (or none), and a person may accept it there; only a gap
	// in numbering can result
	keep, taken := map[string]string{}, map[string]bool{}
	for _, b := range out {
		id := str(b["id"])
		if exc > 0 && len(lineErr) == 0 && b["ok"] != true {
			b["parked"] = true
			if w := str(b["numberWhy"]); w != "" {
				b["message"] = str(b["message"]) + " " + w
			}
		}
		g, ok := given[id]
		if !ok {
			continue
		}
		back := created+altered == 0 || b["refusedByTally"] == true || b["readBackNotFound"] == true
		if exc > 0 && b["ok"] != true {
			back = false // 2.5.32: Tally may hold it in its Import Exceptions with this number
		}
		for _, e := range lineErr {
			if strings.Contains(strings.ToLower(e), "already exists") && (strings.Contains(e, "'"+g.no+"'") || strings.Contains(e, "'"+esc(g.no)+"'") || strings.Contains(html.UnescapeString(e), "'"+g.no+"'")) {
				taken[id] = true // Tally has this number already: never given again
			}
		}
		if !back {
			keep[id] = g.no
			if b["readBack"] == true && str(b["vchNumber"]) != "" {
				keep[id] = str(b["vchNumber"])
			}
			b["numberGiven"] = true
		}
	}
	vnSettle(company, given, keep, taken)
	// 2.5.34: Tally set aside an entry sent with no number: its type's numbering read again now, the result says so
	if r.kind == "voucher" && exc > 0 && len(lineErr) == 0 {
		vnAfterSetAside(port, company, r.items, out, given, vnMethods)
	}
	if r.kind == "voucher" && trusted && preKnown {
		vnOwnPosted(company, preAlt, created+altered) // this computer's own entries since its copy's read (vchno2531.go)
		if c := r.ctr; c != nil {
			c.alt, c.known = preAlt+int64(created+altered), true // 2.5.40: the next part's counter, no request
		}
	}
	if r.kind == "voucher" {
		if !refused {
			vchID := ""
			if s == 1 && lv != "" {
				vchID = lv
			}
			_ = noteSentMany(keys, company, job, lv, s, lv, vchID) // one write for the request
			if len(forget) > 0 {
				acceptedForgetMany(forget) // read back: not in Tally, with Tally's error: may go again
			}
		} else {
			acceptedForgetMany(keys) // Tally made nothing of the request: not on the record, may go again
		}
	}
	return importOutcome{results: out, note: note, seconds: secs, unsent: unsent, readBackAgain: readBackAgain}
}

// 2.5.20 P2: the part's entries found by their FinCom tag: resentLook (resent2519.go, 2.5.19's look before a re-sent
// entry), FinComTag as built for one date at a time, under the 2 s stop with the posting's priority, whatever ReadDays
// says, its answer taken only when whole and of that date. Any look that fails: nil (no answer), so nothing is called
// "not in Tally" on a guess. Cancelled and optional entries are skipped (review A2). Review of 383aef7c9: only an
// entry whose AlterID is above pre (Tally's voucher counter before the request) is one this request made or altered
// (found); an entry carrying the mark with an AlterID at or below it, or none, is an older one (old), never taken for
// the entry sent
func readBackTags(port int, company string, items []M, pre int64) (found, old map[string]M) {
	var heads []M
	var dates []string
	for _, it := range items {
		if d := tagDate(str(it["xml"]), "DATE"); d != "" {
			dates = append(dates, d)
		}
	}
	for _, d := range uniqSorted(dates) {
		ks, err := resentLook(port, company, d)
		if err != nil {
			return nil, nil
		}
		for _, k := range ks {
			// 2.5.20 review A2: a cancelled or optional entry carrying the mark is not the entry sent (as resentLookFirst):
			// left out of the matching and so of the count, never "posted" by it. The review of 24-Nov-2026 (B1): an
			// Optional one is kept for an entry sent Optional itself (matched below); a cancelled one never
			if k.cancelled {
				continue
			}
			heads = append(heads, headOfKey(k))
		}
	}
	found, old = map[string]M{}, map[string]M{}
	for _, it := range items {
		if tag := reTag.FindString(str(it["xml"])); tag != "" {
			id := str(it["id"])
			selfOpt := entryOptional(str(it["xml"]))
			for _, h := range heads {
				if !hasTag(str(h["narration"]), tag) || (str(h["optional"]) == "Yes" && !selfOpt) {
					continue
				}
				if a := re(`\D`).ReplaceAllString(str(h["alter"]), ""); a != "" && toI64(a) > pre {
					found[id] = h
					delete(old, id)
					break
				}
				if _, had := old[id]; !had {
					old[id] = h
				}
			}
		}
	}
	return found, old
}

// final review of ee9ab40d3: Tally's voucher counter read right before a part of vouchers goes (one FinComCompany
// request, at most 2 s); known only when this very check gave the numbers
func partCounter(port int, company, kind string) (int64, bool) {
	if kind != "voucher" {
		return 0, false
	}
	tc := *fin
	tc.limitMs, tc.resentLook = resentLimitMs(), true
	_, given, err := companyCheckNumbers(&tc, company, port)
	if err != nil || !given {
		writeLog("Posting: Tally's voucher counter could not be read before the part (" + or(errText(err), "no numbers") + "); a part Tally makes only partly needs review whole")
		return 0, false
	}
	return companyAlterKnown(company)
}

// 2.5.20 P2: the most dates of one part read back (one FinComTag request a date; a part over it stays for review)
var readBackMaxDays = 10

// 2.5.20 P2 (the owner's decision of 23-Nov-2026): after a reply Tally made only partly (some created, altered or excepted,
// with errors, exceptions or line errors), the part's own entries are looked for by their FinCom tag: FinComTag, the
// request the posting check already uses, as built (no new request XML), once for each date the part carries, under the
// same rules (the 2 s stop, one request in flight, inside the posting's own turn at Tally: readBackTags). Found: posted, in Tally (its
// GUID and number). Not found, when Tally's reply gave errors or line errors and no exception or ignored entry (errs), and
// every entry Tally says it made (made: CREATED + ALTERED) was found: refused by Tally, taken off this computer's record
// so it may go again (the keys returned). Anything else (an exception or an ignored entry, fewer found than Tally made,
// an entry without a mark or a date, a part over readBackMaxDays dates, the read not answered): as before for those not
// found (needs review, on the record, never sent again by itself).
// Review of 383aef7c9: "found" counts only entries newer than Tally's voucher counter before the request (preAlt, the
// company check's ALTVCHID): an older entry carrying the same mark is neither posted by this request nor counted as
// one Tally made, so it never hides an entry Tally made without its mark; that item needs review. The counter not
// known (preKnown false): nothing is judged (every entry of the part needs review, as before)
// 2.5.40: unanswered: only the read itself was not answered (asked again later, readBackLater)
func readBackPart(port int, company, job string, r importReq, out []M, made int, errs bool, preAlt int64, preKnown bool) (forget []string, whole, unanswered bool) {
	var dates []string
	for _, it := range r.items {
		if d := tagDate(str(it["xml"]), "DATE"); d != "" {
			dates = append(dates, d)
		}
	}
	if n := len(uniqSorted(dates)); n == 0 || n > readBackMaxDays {
		writeLog(fmt.Sprintf("Posting job %s: a reply Tally made only partly; not read back (%d dates in the part, at most %d): every entry of it needs review", job, n, readBackMaxDays))
		return nil, false, false
	}
	if !preKnown {
		writeLog(fmt.Sprintf("Posting job %s: a reply Tally made only partly; not read back (Tally's voucher counter before the request is not known): every entry of it needs review", job))
		return nil, false, false
	}
	found, old := readBackTags(port, company, r.items, preAlt)
	if found == nil {
		writeLog(fmt.Sprintf("Posting job %s: a reply Tally made only partly; Tally did not answer the read back: every entry of it needs review for now (asked again at the end of the run)", job))
		return nil, false, true
	}
	nf, nn := 0, 0
	for _, it := range r.items {
		if _, ok := found[str(it["id"])]; ok {
			nf++
		}
	}
	whole = nf == made        // 2.5.32: the read back ran, was answered, and found exactly as many as Tally made
	errs = errs && nf == made // every entry Tally made is accounted for: the others were not made
	nf = 0
	for i, it := range r.items {
		b, x := out[i], str(it["xml"])
		if _, ok := old[str(it["id"])]; ok {
			continue // only an older entry carries its mark: not this request's; needs review, on the record
		}
		if h, ok := found[str(it["id"])]; ok {
			delete(b, "needsReview")
			delete(b, "parked") // 2.5.40: found by a later read back (readBackLater): in Tally, not set aside
			b["ok"], b["verified"], b["accepted"], b["readBack"], b["message"] = true, true, true, true, ""
			b["guid"], b["masterId"], b["vchNumber"] = str(h["guid"]), str(h["masterId"]), str(h["number"])
			nf++
			continue
		}
		b["readBackNotFound"] = true // 2.5.31: the read back ran and did not find it (a number given goes back)
		if !errs || reTag.FindString(x) == "" || tagDate(x, "DATE") == "" {
			continue
		}
		delete(b, "needsReview")
		b["ok"], b["accepted"], b["refusedByTally"], b["readBack"] = false, false, true, true
		forget = append(forget, acceptedKey(str(it["id"]), x))
		nn++
	}
	if no := len(old); no > 0 {
		writeLog(fmt.Sprintf("Posting job %s: read back: %d entr(ies) of the part carry the mark of an older entry in Tally (AlterID not above %d): not counted, they need review", job, no, preAlt))
	}
	writeLog(fmt.Sprintf("Posting job %s: read back by FinComTag after a reply Tally made only partly: %d found, %d not found and refused by Tally (may go again), %d not settled here (need review, unless parked below)", job, nf, nn, len(r.items)-nf-nn))
	return forget, whole, false
}

// Tally took the request and did not answer: the outcome of every entry is unknown. Each is recorded as sent (never
// sent again by this bridge); no "checking" starts: the owner's Check Tally, or the next comparison of the books,
// settles it
const unknownLine = "Sent to Tally, but no answer came; not sent again by this bridge. Check Tally in FinCom (or the next comparison of the books) settles whether it is there"

func unknownResults(port int, company, job string, r importReq, err error, secs float64) []M {
	sentAt := time.Now().Add(-time.Duration(secs * float64(time.Second))).Format(time.RFC3339)
	var out []M
	for _, it := range r.items {
		id, x := it["id"], str(it["xml"])
		b := M{"id": id, "kind": r.kind, "company": company, "port": port, "ok": false, "outcomeUnknown": true, "sent": true, "state": "unknown", "message": unknownLine,
			"detail": tallyTrouble(err.Error()), "sentAt": sentAt, "secondsReq": secs, "batchN": len(r.items)}
		if r.kind == "voucher" {
			b["vchDate"], b["vchType"] = voucherDateType(x)
			_ = noteSent(acceptedKey(str(id), x), company, job, "", len(r.items), "", "")
		}
		out = append(out, b)
	}
	return out
}

// A5: the FinCom-side duplicate check, before sending: an id this computer already sent (posted-ids.json) is refused
// with the date and Tally's id when known; nil when it may go. Nothing is asked of Tally
func sentBeforeRefusal(id any, xml string) M {
	key := acceptedKey(str(id), xml)
	a := acceptedInfo(key)
	if a == nil {
		return nil
	}
	when := str(a["sentAt"])
	if when == "" {
		when = str(a["acceptedAt"])
	}
	if when == "" {
		when = str(a["at"])
	}
	day := when
	if t, ok := parseTime(when); ok {
		day = t.Format("02-01-2006")
	}
	tid := ""
	switch {
	case str(a["vchId"]) != "":
		tid = "(Tally id " + str(a["vchId"]) + ")"
	case str(a["masterId"]) != "":
		tid = "(Tally id " + str(a["masterId"]) + ")"
	case str(a["batchEnd"]) != "" && toInt(a["batchN"]) > 1:
		tid = fmt.Sprintf("(Tally ids up to %s, sent in a batch of %d)", str(a["batchEnd"]), toInt(a["batchN"]))
	case str(a["lastVchId"]) != "":
		tid = "(Tally id " + str(a["lastVchId"]) + ")"
	default:
		tid = "(Tally id not given)"
	}
	msg := "already sent from this computer on " + day + " " + tid
	if j := str(a["job"]); j != "" {
		msg += ", job " + j
	}
	// (review finding 5) the result says sent, and carries a Tally id only when it is the entry's own: a batch end is never
	// handed on as an entry's id
	r := M{"id": id, "kind": "voucher", "ok": false, "alreadySent": true, "refused": true, "sent": true, "state": "failed", "message": msg,
		"sentOn": when, "vchId": str(a["vchId"]), "sentJob": str(a["job"]), "batchN": toInt(a["batchN"]), "batchEnd": str(a["batchEnd"])}
	if str(a["vchId"]) != "" {
		r["lastVchId"] = str(a["vchId"])
	} else if str(a["masterId"]) != "" {
		r["lastVchId"] = str(a["masterId"])
	}
	return r
}

// POST /import (the browser's one-request way): masters first, one each; then the vouchers in batched requests. The
// company's GUID is checked once (unless the caller did); each voucher is checked against this computer's record; the
// reply decides (sendImport). Tally not answering a request: its entries are unknown (recorded as sent); Tally not
// reached at all: nothing was sent, said so
// round 19 (review finding 8): imports going now (a browser /import is not a job and takes no lease); the light check
// gives way to them
var importsInFlight atomic.Int64

// a caller inside this bridge that checked the company's GUID already passes this as guidChecked (no such caller now);
// a "guidChecked" from an HTTP caller (any JSON value) is never it: the check is always made
type guidCheckedMark struct{}

var guidCheckedHere any = guidCheckedMark{}

func invokeImport(p M) (M, error) {
	importsInFlight.Add(1)
	defer importsInFlight.Add(-1)
	company, job := str(p["company"]), str(p["job"])
	if err := postingAllowedFor(company); err != nil {
		return nil, err
	}
	if company == "" {
		return nil, errors.New("No company given.")
	}
	// linkguid.go: only into the company with the linked GUID, found in Tally's list asked now, under its name there
	look, guid, err := findLinkedNow(p)
	if err != nil {
		return nil, err
	}
	asked := company
	port, company := look.port, look.name
	// the company's GUID (a job checked it already): another company of the same name is never posted to; Tally not
	// answering the check: nothing is posted (each entry says so)
	var stopAll M
	if p["guidChecked"] != guidCheckedHere {
		g, said, err := companyCheckSaid(fin, company, port)
		switch {
		case err == nil && normGUID(g) == "":
			// linkguid.go, fail closed: no such company in Tally's answer, or no GUID: nothing compared, nothing sent
			writeLog("  NOT POSTED: " + company + ": Tally's company check gave no company or no GUID" + map[bool]string{true: " (" + said + ")", false: ""}[said != ""])
			stopAll = M{"ok": false, "notSent": true, "message": checkWait(asked, said).text}
		case err == nil && normGUID(g) != guid:
			writeLog("  NOT POSTED: " + company + " in Tally is not the linked company (Tally GUID " + g + ")")
			stopAll = M{"ok": false, "notSent": true, "message": openToPost(asked)}
		case err != nil:
			writeLog("  company check of " + company + ": NOT POSTED, could not check Tally: " + tallyTrouble(err.Error()))
			stopAll = M{"ok": false, "checkFailed": true, "message": "Could not check Tally, not posted. Try again.", "detail": tallyTrouble(err.Error())}
		}
	}
	results := []M{}
	onItem, _ := p["onItem"].(func(M))
	add := func(r M) {
		results = append(results, r)
		if onItem != nil {
			onItem(r)
		}
	}
	var masters, vouchers []M
	// one posting at a time per Tally from the record check to the end of its imports: two tabs posting the same voucher
	// at once cannot both pass the check before either is recorded
	gate := postGate(port)
	gate.Lock()
	defer gate.Unlock()
	// 2.5.27 (exactnames2527.go): each master named as Tally holds it (a hidden line break, tab or extra space kept)
	exact := exactIndexOf(company, guid)
	rewritten := map[string]bool{} // the entries whose names were rewritten (review F2 c)
	exEntries := 0
	for _, g := range []struct {
		kind  string
		items []any
	}{{"master", arr(p["masters"])}, {"voucher", arr(p["vouchers"])}} {
		for _, itv := range g.items {
			it := obj(itv)
			if it == nil {
				continue
			}
			x, id := str(it["xml"]), it["id"]
			if g.kind == "voucher" {
				x, _ = stampFinComID(x, id) // its FinCom id at the end of its narration, when FinCom did not write one
			}
			exEntries++
			if y, ch, why := exactRewriteNames(exact, x); why != "" {
				writeLog("  " + g.kind + " " + str(id) + ": NOT SENT: " + why)
				add(M{"id": id, "kind": g.kind, "ok": false, "message": why})
				continue
			} else if len(ch) > 0 {
				writeLog(exactEntryLog(g.kind, str(id), ch)) // next-fix-exact-rewrite: every name rewritten, from and to
				x = y
				rewritten[str(id)] = true
			}
			if why := cannotSend(x); why != "" {
				add(M{"id": id, "kind": g.kind, "ok": false, "message": why})
				continue
			}
			// this computer's record first: it needs nothing of Tally, so a known duplicate is refused even while Tally
			// is not answering
			if g.kind == "voucher" {
				if r := sentBeforeRefusal(id, x); r != nil {
					r["company"], r["port"] = company, port
					writeLog("  voucher " + str(id) + ": NOT SENT: " + str(r["message"]))
					add(r)
					continue
				}
			}
			if stopAll != nil {
				r := M{"id": id, "kind": g.kind, "company": company, "port": port}
				for k, v := range stopAll {
					r[k] = v
				}
				add(r)
				continue
			}
			if g.kind == "voucher" {
				vouchers = append(vouchers, M{"id": id, "xml": x, "bank": it["bank"], "noNumber": it["noNumber"]})
			} else {
				masters = append(masters, M{"id": id, "xml": x})
			}
		}
	}
	if exEntries > 0 {
		writeLog(exactPostLog(company, exact, exEntries, len(rewritten)))
	}
	reqs := planImports(masters, vouchers)
	// linkguid.go: the part sent last, held until the next look at Tally's list confirms it went into the linked company
	var held []M
	confirm := func() bool {
		if held == nil {
			return true
		}
		sess := postListFn()
		ok, wrong, why := confirmLinked(sess, guid, look)
		if !ok {
			held = unconfirmResults(held, why, wrong)
			writeLog("  the part just sent could not be confirmed in " + company + " (" + why + "); unconfirmed, never sent again")
		}
		for _, x := range held {
			add(x)
		}
		held = nil
		return ok
	}
	stopped := ""
	var again []func() bool // 2.5.40: parts whose read back was not answered, asked once more at the end
	ctr := &runCounter{}
	for i := 0; i < len(reqs); i++ {
		r := reqs[i]
		r.ctr = ctr
		if stopped == "" && i > 0 && !confirm() {
			stopped = openToPost(asked)
		}
		if stopped != "" {
			for _, it := range r.items {
				add(M{"id": it["id"], "kind": r.kind, "ok": false, "notSent": true, "company": company, "port": port, "message": stopped})
			}
			continue
		}
		o := sendImport(port, company, job, r)
		if len(o.rest) > 0 { // 2.5.40: not sent (the counter not known): the next part
			r = r.without(o.rest)
			reqs = append(reqs[:i+1], append([]importReq{{kind: r.kind, report: r.report, bank: r.bank, items: o.rest}}, reqs[i+1:]...)...)
		}
		if o.readBackAgain != nil {
			again = append(again, o.readBackAgain)
		}
		// 2.5.34 (the review of 3287e9cbf): entries held back (no read of Tally gives them a number): their own result
		if len(o.unsent) > 0 {
			for _, x := range o.unsent {
				add(x)
			}
			if r = r.without(o.unsent); len(r.items) == 0 {
				continue
			}
		}
		var res []M
		switch {
		case o.err != nil && !tallyNoAnswer(o.err):
			// nothing reached Tally (refused here, or Tally not reachable): not sent, said so; the browser may try again
			msg := "Tally did not answer: " + tallyTrouble(o.err.Error())
			for _, it := range r.items {
				res = append(res, M{"id": it["id"], "kind": r.kind, "ok": false, "notSent": true, "company": company, "port": port, "message": msg})
			}
			writeLog(fmt.Sprintf("  request %d of %d (%d %s): not sent: %s", i+1, len(reqs), len(r.items), r.kind, tallyTrouble(o.err.Error())))
		case o.err != nil:
			res = unknownResults(port, company, job, r, o.err, o.seconds)
			writeLog(fmt.Sprintf("  request %d of %d (%d %s): no answer in %.1f s; outcome unknown, recorded as sent, not sent again", i+1, len(reqs), len(r.items), r.kind, o.seconds))
		default:
			res = healMissingLedgers(port, company, job, guid, r, o.results) // 2.5.38 (heal2538.go): Tally's exact ledger name, once, in this run
			writeLog(fmt.Sprintf("  request %d of %d: %d %s in %.1f s (created %d, altered %d, exceptions %d, ignored %d, last Tally id %s)", i+1, len(reqs), len(r.items), r.kind, o.seconds,
				toInt(o.note["created"]), toInt(o.note["altered"]), toInt(o.note["exceptions"]), toInt(o.note["ignored"]), or(str(o.note["lastVchId"]), "none")))
		}
		if o.err == nil || tallyNoAnswer(o.err) {
			held = res
		} else {
			for _, x := range res {
				add(x)
			}
		}
	}
	// 2.5.40: the read backs not answered, asked once more now (only when every part went into the linked company)
	if confirm() && stopped == "" {
		readBackLater(job, again)
	}
	exactAfterReply(company, rewritten, results) // a rewritten name Tally says does not exist: the payroll list read again
	okN := 0
	for _, r := range results {
		if r["ok"] == true {
			okN++
		}
	}
	writeLog(fmt.Sprintf("Import into '%s': %d of %d posted by Tally's reply", company, okN, len(results)))
	out := make([]any, len(results))
	for i, r := range results {
		out[i] = r
	}
	return M{"ok": true, "company": company, "port": port, "results": out}, nil
}

// 2.5.40 (the owner, 20-Dec-2026: "1 bad entry should not hold complete batch"): the parts of a posting run whose read back
// was not answered (Tally busy past the 2 s stop) are read back once more at the end of the same run, after its other
// parts, in the posting's own turn (the caller holds postGate): at most one more read back a part (one FinComTag request
// a date of it, at most readBackMaxDays). What it pins is changed in place in the part's results; nothing is ever sent
// again by it. Still not answered: the entries stay for review as before (FinCom's daily look by FinCom mark)
func readBackLater(job string, again []func() bool) {
	if len(again) == 0 {
		return
	}
	importsInFlight.Add(1)
	defer importsInFlight.Add(-1)
	n := 0
	for _, f := range again {
		if f() {
			n++
		}
	}
	writeLog(fmt.Sprintf("Posting job %s: read back asked again at the end of the run for %d part(s): %d answered", job, len(again), n))
}

// round 6: a deletion as removeTallyVoucher builds it: one VOUCHER with ACTION="Delete", identified by REMOTEID,
// TAGNAME/TAGVALUE or DATE, holding only its date, type and number (the pin, pinned.go, takes these beside the posting
// rule's objects)
var (
	reDeleteHead  = regexp.MustCompile(`^<VOUCHER(?: (?:REMOTEID|TAGNAME|TAGVALUE|DATE|VCHTYPE)="[^"<>]*")* ACTION="Delete">`)
	reDeleteInner = regexp.MustCompile(`^(?:<DATE>[^<]*</DATE>)?<VOUCHERTYPENAME>[^<]*</VOUCHERTYPENAME>(?:<VOUCHERNUMBER>[^<]*</VOUCHERNUMBER>)?$`)
)

func deletionShape(x string) bool {
	h := reDeleteHead.FindString(x)
	return h != "" && strings.HasSuffix(x, "</VOUCHER>") && reDeleteInner.MatchString(x[len(h):len(x)-len("</VOUCHER>")])
}

// delete one voucher from Tally, trying each way Tally identifies a voucher, and saying what Tally answered
func removeTallyVoucher(port int, company, guid, masterID, vtype, vdate, vnum string) (M, error) {
	return removeTallyVoucherWith(port, company, guid, masterID, vtype, vdate, vnum, nil)
}

// linkguid.go: before (when given) is asked before each try: the port and the company's name in Tally now, or why
// nothing may be sent (then nothing is)
func removeTallyVoucherWith(port int, company, guid, masterID, vtype, vdate, vnum string, before func() (int, string, error)) (M, error) {
	var d time.Time
	if isTallyDate(vdate) {
		d = fromTallyDate(vdate)
	}
	type try struct{ name, x string }
	var tries []try
	vt := esc(vtype)
	if guid != "" {
		tries = append(tries, try{"GUID", `<VOUCHER REMOTEID="` + esc(guid) + `" VCHTYPE="` + vt + `" ACTION="Delete"><DATE>` + esc(vdate) + "</DATE><VOUCHERTYPENAME>" + vt + "</VOUCHERTYPENAME></VOUCHER>"})
	}
	if masterID != "" {
		tries = append(tries, try{"MasterID", `<VOUCHER TAGNAME="MASTERID" TAGVALUE="` + esc(masterID) + `" VCHTYPE="` + vt + `" ACTION="Delete"><VOUCHERTYPENAME>` + vt + "</VOUCHERTYPENAME></VOUCHER>"})
	}
	if vnum != "" && !d.IsZero() {
		for _, ds := range []string{d.Format("2-Jan-2006"), vdate} {
			tries = append(tries, try{"number " + ds, `<VOUCHER DATE="` + esc(ds) + `" TAGNAME="Voucher Number" TAGVALUE="` + esc(vnum) + `" VCHTYPE="` + vt + `" ACTION="Delete"><DATE>` + esc(vdate) + "</DATE><VOUCHERTYPENAME>" + vt + "</VOUCHERTYPENAME><VOUCHERNUMBER>" + esc(vnum) + "</VOUCHERNUMBER></VOUCHER>"})
		}
	}
	if len(tries) == 0 {
		return M{"ok": false, "message": "This entry has no Tally identity (GUID, master ID or voucher number), so it cannot be removed automatically."}, nil
	}
	var said []string
	for _, t := range tries {
		if before != nil {
			pt, name, err := before()
			if err != nil {
				return M{"ok": false, "notSent": true, "message": err.Error()}, nil
			}
			port, company = pt, name
		}
		raw, err := invokeTally(fin, port, importEnvelope("Vouchers", company, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+t.x+"</TALLYMESSAGE>"), 0)
		if err != nil {
			return nil, err
		}
		res := readImportResult(raw)
		writeLog("  delete by " + t.name + ": " + cut(flat(raw), 300))
		if dl := tagNum(raw, "DELETED"); dl != "" && toInt(dl) > 0 {
			return M{"ok": true, "how": t.name, "message": ""}, nil
		}
		if m := str(res["message"]); m != "" && !strings.Contains(m, "did not create") && !contains(said, m) {
			said = append(said, m)
		}
	}
	why := strings.Join(said, " ")
	if why == "" {
		why = "Tally did not delete it (it may already be gone, or its voucher number or type has changed)."
	}
	return M{"ok": false, "message": why}, nil
}

// the FinCom tags of these items already in Tally, found by FinComTag alone: one request per date the items carry, that
// date's entries (heads and narration) only. nil when Tally did not answer a read, so nothing is sent again on a guess.
// The ledger is no longer used: Tally's per-ledger list ("Vouchers : Ledger") is not asked (2.1.5)
func findPostedTags(port int, company string, items []M, ledger string) map[string]M {
	_ = ledger
	found := map[string]M{}
	var dates []string
	for _, it := range items {
		if d := tagDate(str(it["xml"]), "DATE"); d != "" {
			dates = append(dates, d)
		}
	}
	heads, err := tagHeadsOn(port, company, uniqSorted(dates))
	if err != nil {
		return nil
	}
	for _, it := range items {
		tag := reTag.FindString(str(it["xml"]))
		if tag == "" {
			continue
		}
		for _, h := range heads {
			if hasTag(str(h["narration"]), tag) {
				found[str(it["id"])] = h
				break
			}
		}
	}
	return found
}

// the entries on these dates, as heads (FinComTag, one request per date)
func tagHeadsOn(port int, company string, dates []string) ([]M, error) {
	var heads []M
	for _, d := range dates {
		ks, err := tagsOnDate(port, company, d)
		if err != nil {
			return nil, err
		}
		for _, k := range ks {
			heads = append(heads, headOfKey(k))
		}
	}
	return heads, nil
}

func headOfKey(k vchKey) M {
	yn := func(b bool) string {
		if b {
			return "Yes"
		}
		return "No"
	}
	return M{"guid": k.guid, "masterId": k.masterID, "alter": k.alter, "date": k.rawDate, "type": k.vtype, "number": k.number, "narration": k.narration, "party": k.party,
		"optional": yn(k.optional), "cancelled": yn(k.cancelled)}
}

// a failure in words
func tallyTrouble(msg string) string {
	if strings.Contains(msg, "record not written") {
		return msg
	}
	if re(`timed out|timeout|operation has timed`).MatchString(msg) {
		return "Tally is busy and did not answer in time (a report, a pop-up or another user may be holding it)."
	}
	if re(`refused|actively refused|Unable to connect|No connection|could not be made`).MatchString(msg) {
		return "Tally is not answering on its port: is TallyPrime open, with the company loaded?"
	}
	return msg
}
