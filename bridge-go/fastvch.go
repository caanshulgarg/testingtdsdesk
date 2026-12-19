// next-fastfetch (the owner's approval of 07-Oct-2026 and decision of 08-Oct-2026, "Allow, strip in bridge"): the entry
// request is Tally's object export of ONE voucher by its MasterID ("ID:<MasterID>"), keyed: 7-57 ms at 4,003 vouchers on
// TallyPrime 3.0, 4.1, 5.1, 6.2 and 7.1 (push-design run 37657679690), where FinComVoucherByMaster (a Voucher collection
// filtered by $MasterID) read every voucher of the company (0.13-0.17 ms each: 3.5-4.2 s at 25,000). It replaces
// FinComVoucherByMaster everywhere (the entry fetch, the held lines, the cancel / delete check, the posting check, the
// trial form C); there is no fallback.
//
// Its FETCHLIST names the approved fields (it documents the intent; Tally ignores it and sends the whole stored voucher:
// 1,000-1,500 fields, 3-7 times the bytes). So the bridge keeps EXACTLY the approved fields (liveFetchFields: today's
// FinComVoucherByMaster FETCH, every field approved by the owner: the last 13 on 08-Oct-2026) and turns the voucher's
// LEDGERENTRIES.LIST into ALLLEDGERENTRIES.LIST (an item invoice's object holds its party and tax lines there, the
// collection answer held them in ALLLEDGERENTRIES); every other field, list, attribute and user-defined field is dropped
// in fetchVouchersByMasterIn, before the answer is logged, stored or sent (fastStripVoucher). FinCom's reader (parse.js)
// reads the stripped voucher exactly as it read today's answer: tests/run_parse_fast234.mjs on the five releases' captures.
package main

import (
	"errors"
	"fmt"
	"html"
	"math"
	"regexp"
	"strconv"
	"strings"
)

const vchObjectID = "FinComVoucherObject" // the allow-list's id of the object export of one voucher (tallyRequestID)

// never sent (checkAllowed refuses anything but voucherObjectRequest exactly): on every release (run 37657679690) these
// two got no answer and Tally answered nothing more until it was restarted
const fastNeverForms = "the object export with no FETCHLIST, and a TDL report whose part's object is the voucher: both froze Tally on 3.0 .. 7.1"

// the 13 fields of the entry request the owner approved on 08-Oct-2026 ("13 fields: all approved. They are read only, inside
// requests already made, and needed for GST, TDS and bank accuracy."; docs/tally-allowlist.md). Kept here as the record of
// that approval; the one place the request's fields (and so the strip's) change is liveFetchField (recorder_live.go)
var liveFetchApproved0810 = []string{"PARTYGSTIN", "PLACEOFSUPPLY", "CMPGSTIN", "IRNACKDATE", "ALLLEDGERENTRIES.GSTHSNNAME",
	"ALLLEDGERENTRIES.RATEDETAILS.GSTRATEDUTYHEAD", "ALLLEDGERENTRIES.RATEDETAILS.GSTRATEVALUATIONTYPE", "ALLLEDGERENTRIES.RATEDETAILS.GSTRATE",
	"ALLLEDGERENTRIES.BANKALLOCATIONS.DATE", "ALLLEDGERENTRIES.TAXOBJECTALLOCATIONS.TAXTYPE", "ALLLEDGERENTRIES.TAXOBJECTALLOCATIONS.PARTYLEDGER",
	"ALLLEDGERENTRIES.TAXOBJECTALLOCATIONS.SUBCATEGORYALLOCATION.ASSESSABLEAMOUNT", "ALLINVENTORYENTRIES.RATEDETAILS.GSTRATEVALUATIONTYPE"}

// the approved fields, in today's order (liveFetchField, the FETCH of FinComVoucherByMaster at 2.3.3): the request's
// FETCHLIST and the fields the strip keeps. release-240 (next-tds, the owner's decision of 07-Oct-2026, option A): the
// whole TDS list and its sub-list ("LIST.*", liveFetchWild) are kept by the strip, but are not written into the object
// export's FETCHLIST: Tally ignores that list and sends the whole voucher anyway, and the request's bytes stay the ones
// measured and proven on real TallyPrime 3.0-7.1 (shape ce0e72f74e72, TestFast234ApprovedFields0810)
func liveFetchFields() []string {
	var o []string
	for _, f := range strings.Split(liveFetchField, ",") {
		if f = strings.TrimSpace(f); f != "" && !strings.HasSuffix(f, ".*") {
			o = append(o, f)
		}
	}
	return o
}

// the "LIST.*" items of liveFetchField (every field directly in that list)
func liveFetchWild() []string {
	var o []string
	for _, f := range strings.Split(liveFetchField, ",") {
		if f = strings.TrimSpace(f); strings.HasSuffix(f, ".*") {
			o = append(o, f)
		}
	}
	return o
}

// 2.4.2 (round 44 part B; the owner's approval of 11-Oct-2026: "the bridge sends each entry's GST type"; the decision line
// "allowed for 2.4.2 by the owner's decision of 2026-10-11" in docs/tally-allowlist.md): the fields of Tally's
// whole-voucher answer that carry an entry's GST type, measured on real TallyPrime 3.0, 4.1, 5.1, 6.2 and 7.1
// (tally-versions mode gsttype, runs 38099393603 and 38100635902; the same tags on every release; an item's and the
// ledger line's under it as every release writes them in push-design run 37741662830's item invoices, testdata/fast234kinds): the party's GST
// registration type, the buyer's country and the entry's reverse-charge mark; on each ledger line (and on an item and the
// ledger line under it) the nature of the transaction (SEZ with or without payment, exports with payment or under LUT /
// bond, ...), the taxability (Taxable, Nil Rated, Exempt, Non-GST), goods or services, the ineligible (blocked, 17(5))
// input credit mark (Tally writes it on the line, from the ledger's own GST details or the line's override) and the
// line's reverse-charge override. Kept by the strip only: NOT written into the FETCHLIST (Tally sends the whole voucher
// anyway; the request's bytes and shape ce0e72f74e72 stay the ones measured), so the request is unchanged; the place of
// supply (PLACEOFSUPPLY) and the party GSTIN were already kept. Stored values only; nothing else added
var liveKeepGST242 = []string{
	"GSTREGISTRATIONTYPE", "COUNTRYOFRESIDENCE", "ISREVERSECHARGEAPPLICABLE",
	"ALLLEDGERENTRIES.GSTOVRDNNATURE", "ALLLEDGERENTRIES.GSTOVRDNTAXABILITY", "ALLLEDGERENTRIES.GSTOVRDNTYPEOFSUPPLY",
	"ALLLEDGERENTRIES.GSTOVRDNINELIGIBLEITC", "ALLLEDGERENTRIES.GSTOVRDNISREVCHARGEAPPL",
	"ALLINVENTORYENTRIES.GSTOVRDNNATURE", "ALLINVENTORYENTRIES.GSTOVRDNTAXABILITY", "ALLINVENTORYENTRIES.GSTOVRDNTYPEOFSUPPLY",
	"ALLINVENTORYENTRIES.GSTOVRDNINELIGIBLEITC", "ALLINVENTORYENTRIES.GSTOVRDNISREVCHARGEAPPL",
	"ALLINVENTORYENTRIES.ACCOUNTINGALLOCATIONS.GSTOVRDNNATURE", "ALLINVENTORYENTRIES.ACCOUNTINGALLOCATIONS.GSTOVRDNTAXABILITY",
	"ALLINVENTORYENTRIES.ACCOUNTINGALLOCATIONS.GSTOVRDNTYPEOFSUPPLY", "ALLINVENTORYENTRIES.ACCOUNTINGALLOCATIONS.GSTOVRDNINELIGIBLEITC",
	"ALLINVENTORYENTRIES.ACCOUNTINGALLOCATIONS.GSTOVRDNISREVCHARGEAPPL",
}

// 2.4.3 (the owner's approval of 11-Oct-2026, (a): "keeping the challan fields that are already in FinComVoucherObject's
// answer"; the decision line "allowed for 2.4.3 by the owner's decision of 2026-10-11" in docs/tally-allowlist.md): the
// fields of Tally's whole-voucher answer that carry a TDS payment's challan, measured on real TallyPrime 7.1 (tally-versions
// mode tdsch, run 38155837948; testdata/tdsfields243): the Stat Payment's duty and period; the challan's BSR code, number
// and date, the cheque's number and date, the bank and branch (on the payment, and per nature on its SUMMARYALLOCS.LIST,
// where Tally's Challan Reconciliation writes them); the nature and section; on each ledger line of the payment whether it
// pays tax, interest or a late fee (TYPEOFTAXPAYMENT) and its nature; per nature the period, the return (FORMTYPE), the
// deductee's status and the amount paid. The link from a payment to the deductions it pays is TAXOBJECTALLOCATIONS, kept
// whole since 2.4.0. Kept by the strip only: NOT written into the FETCHLIST (the request's bytes and shape ce0e72f74e72
// stay the ones measured). Stored values only; nothing else added
var liveKeepTDS243 = []string{
	"STATPAYMENTTYPE", "TAXPAYPERIODFROMDATE", "TAXPAYPERIODTODATE",
	"TAXCHALLANBSRCODE", "TAXBANKCHALLANNUMBER", "TAXCHALLANDATE", "TAXCHEQUENUMBER", "TAXCHEQUEDATE", "TAXBANKNAME", "TAXBANKBRANCHNAME",
	"TDSNATUREOFPAYMENT", "TDSSECTIONNO",
	"ALLLEDGERENTRIES.TYPEOFTAXPAYMENT", "ALLLEDGERENTRIES.STATNATURENAME",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.NAME", "ALLLEDGERENTRIES.SUMMARYALLOCS.FROMDATE", "ALLLEDGERENTRIES.SUMMARYALLOCS.TODATE",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TDSNATUREOFPAYMENT", "ALLLEDGERENTRIES.SUMMARYALLOCS.TDSSECTIONNO",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TDSDEDNSTATUS", "ALLLEDGERENTRIES.SUMMARYALLOCS.TDSRESIDENTIALSTATUS",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.FORMTYPE", "ALLLEDGERENTRIES.SUMMARYALLOCS.PAIDAMOUNT",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TAXCHALLANBSRCODE", "ALLLEDGERENTRIES.SUMMARYALLOCS.TAXBANKCHALLANNUMBER",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TAXCHALLANDATE", "ALLLEDGERENTRIES.SUMMARYALLOCS.TAXCHEQUENUMBER",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TAXCHEQUEDATE", "ALLLEDGERENTRIES.SUMMARYALLOCS.TAXBANKNAME",
	"ALLLEDGERENTRIES.SUMMARYALLOCS.TAXBANKBRANCHNAME",
}

// 2.4.4 (the owner's decision of 12-Oct-2026, item 3: "kept list only, no request change"): the salary paid to each
// employee, from a salary payment's bank allocations (Tally writes one a employee, BANKALLOCATIONS.LIST under the bank's
// ledger line): the employee's name and the amount paid. Kept by the strip only, and only in a bank allocation that names
// an employee (BANKEMPLOYEENAME filled), so every other entry strips exactly as in 2.4.3. Never ACCOUNTNUMBER, IFSCODE or
// PAYMENTFAVOURING (bank details: fastNeverPay244)
var liveKeepPay244 = []string{"ALLLEDGERENTRIES.BANKALLOCATIONS.BANKEMPLOYEENAME", "ALLLEDGERENTRIES.BANKALLOCATIONS.AMOUNT"}

// 2.5.12 (the owner's approval of 09-Nov-2026): a sale entered in voucher mode (Accounting Invoice) keeps its stock items
// under the sales ledger's line (ALLLEDGERENTRIES.LIST > INVENTORYALLOCATIONS.LIST), not in ALLINVENTORYENTRIES. Before
// 2.5.12 the strip held every such entry (a stock item at a place it did not keep) and the older-entries read marked its
// whole day to be uploaded by hand (on one book 62 days of 223). The item lines are kept now, as the items of an item
// invoice are (ALLINVENTORYENTRIES: the stock item, billed quantity, rate and amount; no godown or batch, which no list
// keeps), each inside its ledger line and written after that line's own fields (fastEmit), so the line's own AMOUNT stays
// the first one a reader meets in it (parse.js one(e, "AMOUNT")). Kept by the strip of FinComVoucherObject's answer only
// (Tally sends the whole voucher whatever its FETCHLIST names): NO request changes for it. FinComVoucherObject's FETCHLIST
// stays byte for byte as measured (shape ce0e72f74e72), and FinComVoucherBatch's FETCH is 2.5.11's (the independent
// review: a group gains nothing from them; a group's voucher-mode entry, which Tally gives with its items listed and the
// stock item still under the sales line, is held by the strip and left for FinComVoucherObject, which reads it). An entry
// without such lines strips exactly as before (the strip drops an empty list)
var liveKeepInv2512 = []string{
	"ALLLEDGERENTRIES.INVENTORYALLOCATIONS.STOCKITEMNAME", "ALLLEDGERENTRIES.INVENTORYALLOCATIONS.BILLEDQTY",
	"ALLLEDGERENTRIES.INVENTORYALLOCATIONS.RATE", "ALLLEDGERENTRIES.INVENTORYALLOCATIONS.AMOUNT",
}

// 2.5.19 (C5, the owner's approval of 23-Nov-2026): the entry's post-dated mark (Tally's stored Yes/No), so FinCom keeps a
// post-dated entry out of the totals until its date. Kept by the strip of FinComVoucherObject's answer (Tally sends the
// whole voucher; its FETCHLIST is unchanged) and asked by FinComVoucherBatch's FETCH, at its end
var liveKeepPost2519 = []string{"ISPOSTDATED"}

// 2.5.22 (the owner's approval of 30-Nov-2026: "Yes, it should keep net amount"): a payroll entry's net per employee.
// Tally keeps a pay slip's pay heads under each employee (CATEGORYENTRY.LIST > EMPLOYEEENTRIES.LIST >
// PAYHEADALLOCATIONS.LIST) and each employee's net as the AMOUNT of that employee's EMPLOYEEENTRIES.LIST (minus: what
// the pay heads come to). The strip writes the pay heads as ledger lines (their totals, each employee as a cost centre)
// and, before 2.5.22, dropped the employees' nets. Where Tally keeps no ledger line for the payable (the entry's party,
// PARTYLEDGERNAME, takes the net), the kept entry was the pay heads alone and did not total zero. Kept now, only in an
// entry whose pay heads the strip writes as lines: the cost category, and per employee the name and the net exactly as
// Tally gives them (one CATEGORYENTRY.LIST of EMPLOYEEENTRIES.LIST, no pay heads under them: those are the lines). When
// the lines then do not total zero and the employees' nets are exactly what is missing, the party takes the net as a
// ledger line of its own (as FinCom's Day Book reader, parse.js, does for such an entry). Nothing else of an employee
// (no PAN, bank, address, attendance). Kept by the strip only, from the answer Tally already gives: NO request changes
// (FinComVoucherObject's FETCHLIST and FinComVoucherBatch's FETCH, which already names these three, are unchanged).
// Not part of fastApprovedPaths: the strip writes them itself, never through the generic field walk
var liveKeepPayNet2522 = []string{"CATEGORYENTRY.CATEGORY", "CATEGORYENTRY.EMPLOYEEENTRIES.EMPLOYEENAME", "CATEGORYENTRY.EMPLOYEEENTRIES.AMOUNT"}

// 2.5.36 (the owner's decision of 19-Dec-2026: "Approved, read expense allocation lines too"): an item invoice whose
// lines Tally keeps under an item's expense allocations (ALLINVENTORYENTRIES.LIST > EXPENSEALLOCATIONS.LIST: a ledger and
// its amount per item, as an additional cost) was held whole before 2.5.36 ("its lines in
// ALLINVENTORYENTRIES.EXPENSEALLOCATIONS, which FinCom's entry request does not read"). These three fields are added to
// FinComVoucherObject's FETCHLIST (the one request change; Tally sends the whole voucher whatever it names) and read by
// the strip only to write the entry's ledger lines: per ledger, the allocations' total as one ALLLEDGERENTRIES line
// (fastExpLines). Never kept under the item, and NOT in FinComVoucherBatch's or FinComVoucherByNumber's FETCH
var liveKeepExp2536 = []string{"ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.LEDGERNAME", "ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.AMOUNT",
	"ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.ISDEEMEDPOSITIVE"}

// never kept, whatever list approves (the owner's decision of 12-Oct-2026, items 3 and 5)
var fastNeverPay244 = map[string]bool{"ALLLEDGERENTRIES.BANKALLOCATIONS.ACCOUNTNUMBER": true, "ALLLEDGERENTRIES.BANKALLOCATIONS.IFSCODE": true,
	"ALLLEDGERENTRIES.BANKALLOCATIONS.PAYMENTFAVOURING": true}

var fastKeepTDS243Set = func() map[string]bool {
	m := map[string]bool{}
	for _, f := range liveKeepTDS243 {
		m[f] = true
	}
	return m
}()

func fastApprovedPaths() map[string]bool {
	m := map[string]bool{}
	for _, f := range liveFetchFields() {
		m[f] = true
	}
	for _, f := range liveFetchWild() {
		m[f] = true
	}
	for _, f := range liveKeepGST242 {
		m[f] = true
	}
	for _, f := range liveKeepTDS243 {
		m[f] = true
	}
	for _, f := range liveKeepPay244 {
		m[f] = true
	}
	for _, f := range liveKeepInv2512 {
		m[f] = true
	}
	for _, f := range liveKeepPost2519 {
		m[f] = true
	}
	return m
}

// a field's path is approved: named, or directly in a list approved whole ("LIST.*")
func fastPathOK(ok map[string]bool, p string) bool {
	if fastNeverPay244[p] {
		return false
	}
	if ok[p] {
		return true
	}
	i := strings.LastIndex(p, ".")
	return i > 0 && ok[p[:i]+".*"]
}

// the request: one voucher by its MasterID (a number, 1 to 18 digits, no leading zero: Tally's MasterIDs have none, and
// "Could not find Voucher:ID:007" must never prove MasterID 7 gone, re-review 2 L-b); "" for anything else
func voucherObjectRequest(company, mid string) string {
	if mid == "" || len(mid) > 18 || onlyDigits(mid) != mid || mid[0] == '0' {
		return ""
	}
	var fl strings.Builder
	for _, f := range liveFetchFields() {
		fl.WriteString("<FETCH>" + f + "</FETCH>")
	}
	for _, f := range liveKeepExp2536 { // 2.5.36: at the end, so the fields before stay byte for byte 2.5.35's
		fl.WriteString("<FETCH>" + f + "</FETCH>")
	}
	return `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Object</TYPE><SUBTYPE>Voucher</SUBTYPE>` +
		`<ID TYPE="Name">ID:` + mid + `</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>` +
		`<SVCURRENTCOMPANY>` + esc(tallyCo(company)) + `</SVCURRENTCOMPANY></STATICVARIABLES><FETCHLIST>` + fl.String() + `</FETCHLIST></DESC></BODY></ENVELOPE>`
}

var reObjMid = regexp.MustCompile(`<ID TYPE="Name">ID:(\d+)</ID>`)

// the request's id: the object export of a voucher is vchObjectID; another object type "Object:<type>" (on no list)
func objectRequestID(x string) (string, bool) {
	if !strings.Contains(x, "<TYPE>Object</TYPE>") {
		return "", false
	}
	if st := strings.TrimSpace(group(`<SUBTYPE>([^<]*)</SUBTYPE>`, x, 1)); st != "Voucher" {
		return "Object:" + st, true
	}
	return vchObjectID, true
}

func voucherObjectRebuild(x string) string {
	return voucherObjectRequest(html.UnescapeString(group(`<SVCURRENTCOMPANY>([^<]*)</SVCURRENTCOMPANY>`, x, 1)), group(reObjMid.String(), x, 1))
}

// the entry request goes (whatever ReadDays says) only exactly as built, for a company whose starting point is recorded
// (as FinComVoucherByMaster did: Tally's ALTERID above the starting point is the guard on what is taken)
func voucherObjectExact(x string) bool {
	if tallyRequestID(x) != vchObjectID || x != voucherObjectRebuild(x) {
		return false
	}
	_, ok := startPointOf(html.UnescapeString(group(`<SVCURRENTCOMPANY>([^<]*)</SVCURRENTCOMPANY>`, x, 1)))
	return ok
}

// --- the strip
type fastEl struct {
	name, attrs, text string
	kids              []*fastEl
	hasKids           bool
}

var reFastTag = regexp.MustCompile(`<(/?)([A-Za-z_][\w.:\-]*)((?:\s(?:[^>"']|"[^"]*"|'[^']*')*?)?)(/?)>`)

// 2.3.4 (the independent review, M3: a 500-item invoice's object is about 13 MB; the regular expression above took 2 s
// on it): the same tags as reFastTag finds, by a plain scan (TestFast234TagScanMatchesRegexp): at each "<", an optional
// "/", a name, then either nothing or white space and attributes (quoted values may hold ">") up to ">" or "/>"
func fastScan(v string, each func(start, end int, closing bool, name, attrs string, self bool) bool) {
	word := func(c byte) bool {
		return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_'
	}
	space := func(c byte) bool { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' }
	for i := 0; i < len(v); {
		j := strings.IndexByte(v[i:], '<')
		if j < 0 {
			return
		}
		p := i + j
		k := p + 1
		closing := k < len(v) && v[k] == '/'
		if closing {
			k++
		}
		if k >= len(v) || !(word(v[k]) && (v[k] < '0' || v[k] > '9')) {
			i = p + 1
			continue
		}
		ns := k
		for k++; k < len(v) && (word(v[k]) || v[k] == '.' || v[k] == ':' || v[k] == '-'); k++ {
		}
		name, attrs, self, end := v[ns:k], "", false, -1
		switch {
		case k < len(v) && space(v[k]):
			q := k + 1
			for q < len(v) && v[q] != '>' {
				if c := v[q]; c == '"' || c == '\'' {
					e := strings.IndexByte(v[q+1:], c)
					if e < 0 {
						q = len(v)
						break
					}
					q += e + 2
					continue
				}
				q++
			}
			if q < len(v) {
				ae := q
				if v[q-1] == '/' && q-1 > k {
					ae, self = q-1, true
				}
				attrs, end = v[k:ae], q+1
			}
		case k+1 < len(v) && v[k] == '/' && v[k+1] == '>':
			self, end = true, k+2
		case k < len(v) && v[k] == '>':
			end = k + 1
		}
		if end < 0 {
			i = p + 1
			continue
		}
		if !each(p, end, closing, name, attrs, self) {
			return
		}
		i = end
	}
}

// one <VOUCHER ...>...</VOUCHER> as a tree (its text kept as Tally wrote it); nil when it is not one
func fastTree(v string) *fastEl {
	var root *fastEl
	var st []*fastEl
	last := 0
	fastScan(v, func(start, end int, closing bool, name, attrs string, self bool) bool {
		text := v[last:start]
		last = end
		if len(st) > 0 && !st[len(st)-1].hasKids {
			st[len(st)-1].text += text
		}
		if closing {
			if len(st) > 0 && st[len(st)-1].name == name {
				st = st[:len(st)-1]
			}
			return true
		}
		e := &fastEl{name: name, attrs: attrs}
		if len(st) == 0 {
			if root != nil {
				return false
			}
			root = e
		} else {
			p := st[len(st)-1]
			p.kids = append(p.kids, e)
			p.hasKids, p.text = true, ""
		}
		if !self {
			st = append(st, e)
		}
		return true
	})
	if root == nil || root.name != "VOUCHER" {
		return nil
	}
	return root
}

var reFastAttr = regexp.MustCompile(`\s(REMOTEID|VCHTYPE)="([^"]*)"`)

// Tally's whole voucher -> only the approved fields, LEDGERENTRIES.LIST as ALLLEDGERENTRIES.LIST, the VOUCHER element's
// REMOTEID and VCHTYPE (its GUID and type, both approved fields) and nothing else; "" when it is not a voucher, or when
// its lines cannot be kept whole (fastStripWhy)
func fastStripVoucher(v string) string {
	x, _ := fastStripWhy(v)
	return x
}

// 2.3.4 (the independent review, L1 and L2): the names of a voucher's lines FinCom stores (a ledger line, an item, a pay
// head). One of them, filled, at a place the strip does not keep (2.5.12: a stock item under a ledger line, voucher mode,
// is kept now: liveKeepInv2512; a stock journal's lines in and out are the exception below; items in INVENTORYENTRIES;
// pay heads by employee; ledger lines in
// both LEDGERENTRIES and ALLLEDGERENTRIES) would be dropped, the body sent short and its stored rows marked gone (migration 57): such a voucher
// is held instead ("" and the place, in plain words)
var fastLineNames = map[string]bool{"LEDGERNAME": true, "STOCKITEMNAME": true, "PAYHEADNAME": true}

func fastStripWhy(v string) (string, string) { return fastStrip(v, true) }

// 2.3.4 (the independent review, M2): a Voucher collection's answer (FinComVoucherByNumber) to the same approved fields.
// Not held: the collection gives what its FETCH names (its ALLLEDGERENTRIES the entry's every ledger line, the items'
// sales lines with their INVENTORYALLOCATIONS among them, and LEDGERENTRIES beside: parse.js reads ALLLEDGERENTRIES), so
// only the extra fields Tally adds go
func fastStripCollection(v string) string {
	x, _ := fastStrip(v, false)
	return x
}

func fastStrip(v string, hold bool) (string, string) {
	root := fastTree(v)
	if root == nil {
		return "", ""
	}
	ok := fastApprovedPaths()
	// 2.5.12: a ledger line's stock items are kept only in an entry with no item of its own (voucher mode); an entry with
	// items (an item invoice, a collection's answer that lists them) strips exactly as in 2.5.11 (a collection's sales
	// line repeats the items there: never kept twice; a stock item under a ledger line beside items: held, as before)
	withItems := fastHasItems(root)
	if withItems {
		ok = fastOKNoInv(ok)
	}
	hasAll := false
	for _, k := range root.kids {
		if k.name == "ALLLEDGERENTRIES.LIST" {
			for _, q := range k.kids {
				if q.name == "LEDGERNAME" && strings.TrimSpace(q.text) != "" {
					hasAll = true
				}
			}
		}
	}
	// 2.3.4 (re-review L1; push-design run 37770938549: a payroll voucher typed on Tally's Payroll screen, 3.0 and 7.1):
	// its pay heads sit under each employee (CATEGORYENTRY / EMPLOYEEENTRIES / PAYHEADALLOCATIONS), where today's request
	// read them as ledger lines of their totals (ALLLEDGERENTRIES: the pay head, its total). The same lines are written
	// here, one a pay head (approved fields only: LEDGERNAME, ISDEEMEDPOSITIVE, AMOUNT); a pay head already a ledger line
	// is not written again
	have := map[string]bool{}
	for _, k := range root.kids {
		if k.name == "ALLLEDGERENTRIES.LIST" || k.name == "LEDGERENTRIES.LIST" {
			for _, q := range k.kids {
				if q.name == "LEDGERNAME" {
					have[strings.ToLower(strings.TrimSpace(html.UnescapeString(q.text)))] = true
				}
			}
		}
	}
	type payCC struct {
		cat, emp string
		amt      float64
	}
	type payHead struct {
		name, pos string
		amt       float64
		ccs       []payCC
	}
	var heads []*payHead
	byHead := map[string]*payHead{}
	payBad := false
	// 2.5.22: each employee's net as Tally gives it (liveKeepPayNet2522)
	type payEmp struct{ cat, name, amt string }
	var emps []payEmp
	netBad := false
	netSum := 0.0
	childText := func(e *fastEl, name string) string {
		for _, q := range e.kids {
			if q.name == name {
				return q.text
			}
		}
		return ""
	}
	var pay func(e *fastEl, cat, emp string)
	pay = func(e *fastEl, cat, emp string) {
		switch e.name {
		case "CATEGORYENTRY.LIST":
			cat = childText(e, "CATEGORY")
		case "EMPLOYEEENTRIES.LIST":
			emp = childText(e, "EMPLOYEENAME")
			a := ""
			for _, q := range e.kids {
				if q.name == "AMOUNT" && !q.hasKids {
					a = q.text
					break
				}
			}
			if t := strings.TrimSpace(a); t != "" {
				if v, err := strconv.ParseFloat(strings.ReplaceAll(t, ",", ""), 64); err == nil {
					netSum += v
				} else {
					netBad = true
				}
			}
			if strings.TrimSpace(emp) != "" && strings.TrimSpace(a) != "" {
				emps = append(emps, payEmp{strings.TrimSpace(cat), emp, a})
			}
		}
		if e.name == "PAYHEADALLOCATIONS.LIST" {
			var n, pos, a string
			for _, q := range e.kids {
				switch q.name {
				case "PAYHEADNAME":
					n = q.text
				case "ISDEEMEDPOSITIVE":
					pos = q.text
				case "AMOUNT":
					a = q.text
				}
			}
			key := strings.ToLower(strings.TrimSpace(html.UnescapeString(n)))
			if key == "" {
				return
			}
			v, err := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(a), ",", ""), 64)
			if err != nil && strings.TrimSpace(a) != "" {
				payBad = true
				return
			}
			h := byHead[key]
			if h == nil {
				h = &payHead{name: strings.TrimSpace(n), pos: strings.TrimSpace(pos)}
				byHead[key] = h
				heads = append(heads, h)
			}
			h.amt += v
			// the employee as the pay head's cost centre, as today's request read it (the payroll's cost category)
			if strings.TrimSpace(emp) != "" {
				h.ccs = append(h.ccs, payCC{strings.TrimSpace(cat), strings.TrimSpace(emp), v})
			}
			return
		}
		for _, k := range e.kids {
			pay(k, cat, emp)
		}
	}
	for _, k := range root.kids {
		if k.name == "CATEGORYENTRY.LIST" {
			pay(k, "", "")
		}
	}
	payOK := len(heads) > 0 && !payBad
	exps, expOK := fastExpLines(root, hasAll, childText) // 2.5.36
	ok0 := ok
	var lost string
	var walk func(e *fastEl, prefix string)
	walk = func(e *fastEl, prefix string) {
		seg := strings.TrimSuffix(e.name, ".LIST")
		if prefix == "" && seg == "LEDGERENTRIES" && !hasAll {
			seg = "ALLLEDGERENTRIES"
		}
		p := seg
		if prefix != "" {
			p = prefix + "." + seg
		}
		if expOK && p == "ALLINVENTORYENTRIES.EXPENSEALLOCATIONS" {
			return // 2.5.36: read as the entry's ledger lines (fastExpLines)
		}
		if !e.hasKids {
			if lost == "" && fastLineNames[seg] && strings.TrimSpace(e.text) != "" && !fastPathOK(ok0, p) {
				lost = strings.TrimSuffix(p, "."+seg)
			}
			return
		}
		for _, k := range e.kids {
			walk(k, p)
		}
	}
	for _, k := range root.kids {
		// a stock journal's lines in and out: FinCom stores nothing of them from either request (parse.js reads no entry
		// from them; run 37741662830, 3.0 .. 7.1): dropped as any other field, not held
		if k.name == "INVENTORYENTRIESIN.LIST" || k.name == "INVENTORYENTRIESOUT.LIST" {
			continue
		}
		if k.name == "CATEGORYENTRY.LIST" && payOK {
			continue // its pay heads are written as ledger lines below
		}
		walk(k, "")
	}
	if lost != "" && hold {
		return "", "its lines in " + lost + ", which FinCom's entry request does not read"
	}
	var b strings.Builder
	b.WriteString("<VOUCHER")
	for _, a := range reFastAttr.FindAllStringSubmatch(root.attrs, -1) {
		b.WriteString(" " + a[1] + `="` + a[2] + `"`)
	}
	b.WriteString(">")
	wrote := 0      // 2.5.22: the pay heads written here as ledger lines
	linesSum := 0.0 // 2.5.22: and what they come to
	if payOK {
		for _, h := range heads {
			if have[strings.ToLower(strings.TrimSpace(html.UnescapeString(h.name)))] || h.amt > -0.005 && h.amt < 0.005 {
				continue
			}
			wrote++
			linesSum += math.Round(h.amt*100) / 100
			b.WriteString("<ALLLEDGERENTRIES.LIST><LEDGERNAME>" + h.name + "</LEDGERNAME>")
			if h.pos != "" {
				b.WriteString("<ISDEEMEDPOSITIVE>" + h.pos + "</ISDEEMEDPOSITIVE>")
			}
			b.WriteString("<AMOUNT>" + strconv.FormatFloat(math.Round(h.amt*100)/100, 'f', 2, 64) + "</AMOUNT>")
			for i := 0; i < len(h.ccs); {
				cat := h.ccs[i].cat
				b.WriteString("<CATEGORYALLOCATIONS.LIST><CATEGORY>" + cat + "</CATEGORY>")
				for ; i < len(h.ccs) && h.ccs[i].cat == cat; i++ {
					b.WriteString("<COSTCENTREALLOCATIONS.LIST><NAME>" + h.ccs[i].emp + "</NAME><AMOUNT>" + strconv.FormatFloat(math.Round(h.ccs[i].amt*100)/100, 'f', 2, 64) + "</AMOUNT></COSTCENTREALLOCATIONS.LIST>")
				}
				b.WriteString("</CATEGORYALLOCATIONS.LIST>")
			}
			b.WriteString("</ALLLEDGERENTRIES.LIST>")
		}
	}
	// 2.5.22: the employees' nets, only beside pay heads written here (an entry whose pay heads are all ledger lines of its
	// own already, a group's answer among them, strips exactly as in 2.5.21: FinComVoucherBatch's gate is unchanged)
	keepNets := wrote > 0 && !netBad && len(emps) > 0
	if keepNets && !withItems {
		fastPayParty(&b, root, hasAll, have, childText, linesSum, netSum)
	}
	for _, k := range root.kids {
		name := k.name
		if name == "LEDGERENTRIES.LIST" && !hasAll {
			name = "ALLLEDGERENTRIES.LIST"
		}
		fastEmit(&b, k, name, "", ok)
	}
	for _, e := range exps {
		pos := "No"
		if e.amt < 0 {
			pos = "Yes"
		}
		b.WriteString("<ALLLEDGERENTRIES.LIST><LEDGERNAME>" + e.name + "</LEDGERNAME><ISDEEMEDPOSITIVE>" + pos + "</ISDEEMEDPOSITIVE><AMOUNT>" +
			strconv.FormatFloat(e.amt+0, 'f', 2, 64) + "</AMOUNT>")
		if e.rate != "" {
			b.WriteString("<RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>" + e.vt + "</GSTRATEVALUATIONTYPE><GSTRATE>" + e.rate + "</GSTRATE></RATEDETAILS.LIST>")
		}
		b.WriteString("</ALLLEDGERENTRIES.LIST>")
	}
	if keepNets {
		for i := 0; i < len(emps); {
			cat := emps[i].cat
			b.WriteString("<CATEGORYENTRY.LIST>")
			if cat != "" {
				b.WriteString("<CATEGORY>" + cat + "</CATEGORY>")
			}
			for ; i < len(emps) && emps[i].cat == cat; i++ {
				b.WriteString("<EMPLOYEEENTRIES.LIST><EMPLOYEENAME>" + emps[i].name + "</EMPLOYEENAME><AMOUNT>" + emps[i].amt + "</AMOUNT></EMPLOYEEENTRIES.LIST>")
			}
			b.WriteString("</CATEGORYENTRY.LIST>")
		}
	}
	if !withItems {
		fastVoucherModeItems(&b, root, hasAll, childText)
	}
	b.WriteString("</VOUCHER>")
	return b.String(), ""
}

// 2.5.12: a voucher-mode entry's stock items (a ledger line's INVENTORYALLOCATIONS) also written as the entry's items,
// as Tally's own Voucher collection gives them (FinComVoucherByMaster, the entry request up to 2.3.3, and
// FinComVoucherBatch: testdata/fast234kinds/*/sales-voucher-mode-items-bymaster.xml.gz): one ALLINVENTORYENTRIES.LIST
// a stock item, its name, rate, amount and billed quantity, and under it the ledger line it sits in
// (ACCOUNTINGALLOCATIONS: the ledger's name, its ISDEEMEDPOSITIVE, the item's amount). So FinCom stores the entry's
// items exactly as it stored them from that request (tests/run_parse_fast234_kinds.mjs: parse.js's output the same,
// field by field, on 3.0 .. 7.1). Only approved fields; only for an entry with no item of its own (a group's answer
// already carries Tally's: never twice); every other entry is written exactly as before
func fastVoucherModeItems(b *strings.Builder, root *fastEl, hasAll bool, childText func(*fastEl, string) string) {
	keep := map[string]bool{"STOCKITEMNAME": true, "RATE": true, "AMOUNT": true, "BILLEDQTY": true}
	for _, k := range root.kids {
		if k.name != "ALLLEDGERENTRIES.LIST" && !(k.name == "LEDGERENTRIES.LIST" && !hasAll) {
			continue
		}
		led, pos := childText(k, "LEDGERNAME"), childText(k, "ISDEEMEDPOSITIVE")
		if strings.TrimSpace(led) == "" {
			continue
		}
		for _, a := range k.kids {
			if a.name != "INVENTORYALLOCATIONS.LIST" || strings.TrimSpace(childText(a, "STOCKITEMNAME")) == "" {
				continue
			}
			b.WriteString("<ALLINVENTORYENTRIES.LIST>")
			amt := ""
			for _, f := range a.kids {
				if !f.hasKids && keep[f.name] {
					b.WriteString("<" + f.name + ">" + f.text + "</" + f.name + ">")
					if f.name == "AMOUNT" && amt == "" {
						amt = f.text
					}
				}
			}
			b.WriteString("<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>" + led + "</LEDGERNAME>")
			if pos != "" {
				b.WriteString("<ISDEEMEDPOSITIVE>" + pos + "</ISDEEMEDPOSITIVE>")
			}
			if amt != "" {
				b.WriteString("<AMOUNT>" + amt + "</AMOUNT>")
			}
			b.WriteString("</ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>")
		}
	}
}

// 2.5.22: a pay slip whose payable Tally keeps as the entry's party only (PARTYLEDGERNAME, no ledger line of it): the
// party's line, the employees' nets (what the pay heads come to) the other way, so the kept entry totals zero as Tally's
// does. Written only when the lines kept (the pay heads written by the strip and the entry's own ledger lines) do not
// total zero and the employees' nets are exactly what they come to, to the paisa; the party named, not a line already,
// and every ledger line's amount readable. Anything else: nothing written (the entry strips as in 2.5.21)
func fastPayParty(b *strings.Builder, root *fastEl, hasAll bool, have map[string]bool, childText func(*fastEl, string) string, linesSum, netSum float64) {
	party := strings.TrimSpace(childText(root, "PARTYLEDGERNAME"))
	if party == "" || have[strings.ToLower(html.UnescapeString(party))] {
		return
	}
	sum := linesSum
	for _, k := range root.kids {
		if k.name != "ALLLEDGERENTRIES.LIST" && !(k.name == "LEDGERENTRIES.LIST" && !hasAll) {
			continue
		}
		if strings.TrimSpace(childText(k, "LEDGERNAME")) == "" {
			continue
		}
		a := strings.TrimSpace(childText(k, "AMOUNT"))
		if a == "" {
			continue
		}
		v, err := strconv.ParseFloat(strings.ReplaceAll(a, ",", ""), 64)
		if err != nil {
			return
		}
		sum += math.Round(v*100) / 100
	}
	sum, net := math.Round(sum*100)/100, math.Round(netSum*100)/100
	if math.Abs(sum) < 0.005 || math.Abs(sum-net) >= 0.005 {
		return
	}
	pos := "No"
	if -net < 0 {
		pos = "Yes"
	}
	b.WriteString("<ALLLEDGERENTRIES.LIST><LEDGERNAME>" + party + "</LEDGERNAME><ISDEEMEDPOSITIVE>" + pos + "</ISDEEMEDPOSITIVE><AMOUNT>" +
		strconv.FormatFloat(-net+0, 'f', 2, 64) + "</AMOUNT></ALLLEDGERENTRIES.LIST>")
}

// 2.5.22: a kept payroll entry's shape for the log (support): its lists by tag and count, whether its lines total zero;
// never a name or an amount. "" for an entry that keeps no employee's net
func fastPayrollShape(v string) string {
	if !strings.Contains(v, "<EMPLOYEEENTRIES.LIST>") {
		return ""
	}
	root := fastTree(v)
	if root == nil {
		return ""
	}
	lines, cats, emps, party := 0, 0, 0, 0
	sum := 0.0
	for _, k := range root.kids {
		switch k.name {
		case "ALLLEDGERENTRIES.LIST":
			lines++
			for _, q := range k.kids {
				if q.name == "AMOUNT" && !q.hasKids {
					f, _ := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(q.text), ",", ""), 64)
					sum += math.Round(f*100) / 100
					break
				}
			}
		case "CATEGORYENTRY.LIST":
			cats++
			for _, q := range k.kids {
				if q.name == "EMPLOYEEENTRIES.LIST" {
					emps++
				}
			}
		case "PARTYLEDGERNAME":
			party++
		}
	}
	zero := "yes"
	if math.Abs(math.Round(sum*100)/100) >= 0.005 {
		zero = "no"
	}
	return fmt.Sprintf("ALLLEDGERENTRIES.LIST %d, CATEGORYENTRY.LIST %d, EMPLOYEEENTRIES.LIST %d, PARTYLEDGERNAME %d; lines total zero: %s", lines, cats, emps, party, zero)
}

// 2.5.36: an item invoice's expense allocations (liveKeepExp2536) as ledger lines: per ledger and the GST rate of the
// items they are on (first seen first), the allocations' total, with that rate. ok when the entry is whole with them: its kept lines (the ledger lines and the lines under the items)
// already total zero (the allocations repeat lines the entry has: nothing written), or total zero with them added (the
// lines returned). Anything else (an amount that cannot be read, lines that total zero neither way): not ok, and the
// entry is held exactly as before 2.5.36
type fastExpLine struct {
	name, vt, rate string // vt, rate: the item's IGST valuation type and rate (Tally's own RATEDETAILS on the item)
	amt            float64
}

func fastExpLines(root *fastEl, hasAll bool, childText func(*fastEl, string) string) ([]fastExpLine, bool) {
	num := func(e *fastEl) (float64, bool) {
		a := strings.ReplaceAll(strings.TrimSpace(childText(e, "AMOUNT")), ",", "")
		if a == "" {
			return 0, true
		}
		v, err := strconv.ParseFloat(a, 64)
		return math.Round(v*100) / 100, err == nil
	}
	var out []fastExpLine
	at := map[string]int{}
	sum, add := 0.0, 0.0
	for _, k := range root.kids {
		if k.name == "ALLLEDGERENTRIES.LIST" || k.name == "LEDGERENTRIES.LIST" && !hasAll {
			if strings.TrimSpace(childText(k, "LEDGERNAME")) == "" {
				continue
			}
			v, ok := num(k)
			if !ok {
				return nil, false
			}
			sum += v
			continue
		}
		if k.name != "ALLINVENTORYENTRIES.LIST" {
			continue
		}
		// the item's GST rate goes with its allocations: Tally apportions them into the item's value (FinCom's cloud works
		// the GST of a ledger line out from its IGST rate, parse.js igstRate)
		vt, rate := "", ""
		for _, r := range k.kids {
			if r.name == "RATEDETAILS.LIST" && strings.TrimSpace(childText(r, "GSTRATEDUTYHEAD")) == "IGST" {
				vt, rate = strings.TrimSpace(childText(r, "GSTRATEVALUATIONTYPE")), strings.TrimSpace(childText(r, "GSTRATE"))
			}
		}
		for _, a := range k.kids {
			n := strings.TrimSpace(childText(a, "LEDGERNAME"))
			if n == "" || a.name != "ACCOUNTINGALLOCATIONS.LIST" && a.name != "EXPENSEALLOCATIONS.LIST" {
				continue
			}
			v, ok := num(a)
			if !ok {
				return nil, false
			}
			if a.name == "ACCOUNTINGALLOCATIONS.LIST" {
				sum += v
				continue
			}
			add += v
			key := strings.ToLower(html.UnescapeString(n)) + "|" + vt + "|" + rate
			if i, seen := at[key]; seen {
				out[i].amt = math.Round((out[i].amt+v)*100) / 100
				continue
			}
			at[key] = len(out)
			out = append(out, fastExpLine{n, vt, rate, v})
		}
	}
	if len(out) == 0 {
		return nil, false
	}
	zero := func(x float64) bool { return math.Abs(math.Round(x*100)/100) < 0.005 }
	switch {
	case zero(sum):
		return nil, true
	case zero(sum + add):
		var o []fastExpLine
		for _, e := range out {
			if !zero(e.amt) {
				o = append(o, e)
			}
		}
		return o, true
	}
	return nil, false
}

// 2.5.12: the entry has an item of its own (an ALLINVENTORYENTRIES list naming a stock item)
func fastHasItems(root *fastEl) bool {
	for _, k := range root.kids {
		if k.name != "ALLINVENTORYENTRIES.LIST" {
			continue
		}
		for _, q := range k.kids {
			if q.name == "STOCKITEMNAME" && !q.hasKids && strings.TrimSpace(q.text) != "" {
				return true
			}
		}
	}
	return false
}

// the approved paths without 2.5.12's (an entry with items of its own)
func fastOKNoInv(ok map[string]bool) map[string]bool {
	m := make(map[string]bool, len(ok))
	for k, v := range ok {
		m[k] = v
	}
	for _, f := range liveKeepInv2512 {
		delete(m, f)
	}
	return m
}

// 2.3.4: an entry Tally keeps in a form the strip cannot keep whole (fastStripWhy): held, never sent short, never taken
// as not found or deleted; the same answer would come again, so it is not asked again
var errFastShape = errors.New("Tally keeps this entry in a form FinCom does not read")

type fastShapeError struct{ why string }

func (e fastShapeError) Error() string {
	return "Tally keeps this entry with " + e.why + "; FinCom brings that day from Tally by itself to settle it"
}
func (e fastShapeError) Is(t error) bool { return t == errFastShape }

func fastEmit(b *strings.Builder, e *fastEl, name, prefix string, ok map[string]bool) bool {
	seg := strings.TrimSuffix(name, ".LIST")
	p := seg
	if prefix != "" {
		p = prefix + "." + seg
	}
	if e.hasKids || strings.HasSuffix(name, ".LIST") {
		var kb strings.Builder
		any := false
		// 2.4.4: a bank allocation's employee and amount only where it names an employee (a salary payment)
		ok2 := ok
		if p == "ALLLEDGERENTRIES.BANKALLOCATIONS" && !fastNamesEmployee(e) {
			ok2 = fastOKNoPay(ok)
		}
		// 2.5.12: a ledger line's stock items (voucher mode) after the line's own fields (liveKeepInv2512)
		var late []*fastEl
		for _, k := range e.kids {
			if p == "ALLLEDGERENTRIES" && k.name == "INVENTORYALLOCATIONS.LIST" {
				late = append(late, k)
				continue
			}
			if fastEmit(&kb, k, k.name, p, ok2) {
				any = true
			}
		}
		for _, k := range late {
			if fastEmit(&kb, k, k.name, p, ok2) {
				any = true
			}
		}
		if any {
			b.WriteString("<" + name + ">" + kb.String() + "</" + name + ">")
		}
		return any
	}
	if !fastPathOK(ok, p) {
		return false
	}
	// 2.4.3: a challan field Tally leaves blank (every entry that is not a TDS payment carries them empty) is not kept, so
	// every other entry strips exactly as in 2.4.2
	if fastKeepTDS243Set[p] && strings.TrimSpace(e.text) == "" {
		return false
	}
	b.WriteString("<" + name + ">" + e.text + "</" + name + ">")
	return true
}

// a bank allocation that names an employee (BANKEMPLOYEENAME filled)
func fastNamesEmployee(e *fastEl) bool {
	for _, k := range e.kids {
		if k.name == "BANKEMPLOYEENAME" && !k.hasKids && strings.TrimSpace(k.text) != "" {
			return true
		}
	}
	return false
}

// the approved paths without 2.4.4's salary-payment fields (a bank allocation that names no employee)
func fastOKNoPay(ok map[string]bool) map[string]bool {
	m := make(map[string]bool, len(ok))
	for k, v := range ok {
		m[k] = v
	}
	for _, f := range liveKeepPay244 {
		delete(m, f)
	}
	return m
}

// the fields a stripped voucher holds, as fetch paths (ALLLEDGERENTRIES.BILLALLOCATIONS.NAME)
func fastLeafPaths(s string) []string {
	root := fastTree(s)
	if root == nil {
		return nil
	}
	var o []string
	var walk func(e *fastEl, prefix string)
	walk = func(e *fastEl, prefix string) {
		seg := strings.TrimSuffix(e.name, ".LIST")
		p := seg
		if prefix != "" {
			p = prefix + "." + seg
		}
		if !e.hasKids {
			o = append(o, p)
			return
		}
		for _, k := range e.kids {
			walk(k, p)
		}
	}
	for _, k := range root.kids {
		walk(k, "")
	}
	return o
}
