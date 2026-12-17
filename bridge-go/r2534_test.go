package main

// bridge 2.5.34 (next-bridge-2534-vchno): an entry FinCom posts to a voucher type Tally numbers by hand always carries a
// safe voucher number, or says plainly why not. Staging, Leads Nextech's November 2026 payroll part 4: sent by 2.5.33 with
// no VOUCHERNUMBER, Tally set it aside ("Voucher No. is missing"), and the result said nothing (no number given, no
// numberWhy): 2.5.31 numbered only a type read as exactly "Manual", silently skipping anything else. Written before
// vchno2534.go. Made-up data only.
import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// the stand Tally answers FinComVoucherTypes with these rows (name -> [MasterID, numbering method]); nil: not answered here
func r2534Types(f *standTally, rows func() map[string][2]string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id != vchTypesID || rows == nil {
			return false
		}
		x := ""
		for n, v := range rows() {
			x += `<VOUCHERTYPE NAME="` + esc(n) + `"><GUID>vt-` + v[0] + `</GUID><MASTERID> ` + v[0] + `</MASTERID><ALTERID> ` + v[0] + `</ALTERID><PARENT>` + esc(n) +
				`</PARENT><NUMBERINGMETHOD>` + esc(v[1]) + `</NUMBERINGMETHOD><ISACTIVE>Yes</ISACTIVE><AFFECTSSTOCK>No</AFFECTSSTOCK><ISOPTIONAL>No</ISOPTIONAL><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE></VOUCHERTYPE>`
		}
		_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><COLLECTION>` + x + `</COLLECTION></DATA></BODY></ENVELOPE>`))
		return true
	}
}

func r2534Method(tk string) string {
	return str(obj(readObjFile(vnTypesFile(zz))[vnTypeKey(tk)])["method"])
}

// 1. the method rule: a number for Manual, whatever the letter case; none for Automatic, Automatic (Manual Override) (the
// review of 3287e9cbf: a number FinCom gives could meet Tally's own counter), Multi-user Auto and None; the method seen kept
// for every entry
func TestR2534MethodRule(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKept(t, "20260401", map[string]string{"Payment": "Manual", "Receipt": "Automatic (Manual Override)", "Purchase": "MANUAL", "Journal": "Automatic",
		"Contra": "Multi-user Auto", "Sales": "None", "Debit Note": "automatic"})
	vnCopy(t, map[string]string{"20261201": "<ENVELOPE>" + vnHead("Payment", "20261201", "PAY/0098", 5) + vnHead("Receipt", "20261202", "41", 6) + "</ENVELOPE>"})
	var items []M
	for _, x := range [][2]string{{"p1", "Payment"}, {"r1", "Receipt"}, {"u1", "Purchase"}, {"j1", "Journal"}, {"c1", "Contra"}, {"s1", "Sales"}, {"d1", "Debit Note"}} {
		items = append(items, M{"id": x[0], "xml": vnVoucher(x[1], x[0], "")})
	}
	o := vnFill(0, zz, items, 10, true)
	for id, n := range map[string]string{"p1": "PAY/0099", "u1": "1"} {
		if o.given[id].no != n {
			t.Errorf("%s: %q, want %q (%s)", id, o.given[id].no, n, o.why[id])
		}
	}
	for _, id := range []string{"r1", "j1", "c1", "s1", "d1"} {
		if o.given[id].no != "" || o.why[id] != "" {
			t.Errorf("%s: Tally numbers it, yet %q / %q", id, o.given[id].no, o.why[id])
		}
	}
	for id, m := range map[string]string{"p1": "Manual", "r1": "Automatic (Manual Override)", "j1": "Automatic", "c1": "Multi-user Auto", "s1": "None"} {
		if o.method[id] != m {
			t.Errorf("%s: the method kept %q, want %q", id, o.method[id], m)
		}
	}
	// the old entry point stays as it was
	if _, g, _ := fillVchNumbers(zz, []M{{"id": "p2", "xml": vnVoucher("Payment", "p2", "")}}, 10, true); g["p2"].no != "PAY/0100" {
		t.Fatalf("fillVchNumbers: %v", g)
	}
}

// 2. a method not known: the voucher types read once again (FinComVoucherTypes as built, under the 2 s stop); still not
// known: said (numberWhy), never silent; asked again only after a while
func TestR2534UnknownRereadThenWhy(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKept(t, "20260401", map[string]string{"Payment": "Manual"})
	var mu sync.Mutex
	rows := map[string][2]string{"Payment": {"3", "Manual"}, "Payroll": {"7", "Manual"}, "Odd Type": {"9", "Weird"}, "Blank Type": {"11", ""}}
	r2534Types(f, func() map[string][2]string { mu.Lock(); defer mu.Unlock(); return rows })
	// Payroll not known here: read again, Manual: numbered
	o := vnFill(f.port, zz, []M{{"id": "pr1", "xml": vnVoucher("Payroll", "pr1", "")}}, 10, true)
	if o.given["pr1"].no != "1" || o.method["pr1"] != "Manual" || f.n(vchTypesID) != 1 || r2534Method("Payroll") != "Manual" {
		t.Fatalf("read again: %v %q %q, %d asked", o.given, o.why["pr1"], o.method["pr1"], f.n(vchTypesID))
	}
	for _, b := range r2516Bodies(f, vchTypesID) {
		if !pinnedToBuilder(vchTypesID, b) || checkAllowed(b) != nil {
			t.Fatalf("not as built: %s", b)
		}
	}
	vnSettle(zz, o.given, map[string]string{}, nil)
	// a type Tally does not list: said, and not asked again within the while
	o = vnFill(f.port, zz, []M{{"id": "x1", "xml": vnVoucher("Made Up Type", "x1", "")}}, 10, true)
	if o.given["x1"].no != "" || !strings.Contains(o.why["x1"], "did not list a voucher type of that name") || !strings.HasPrefix(o.why["x1"], "FinCom sent no voucher number for Made Up Type") || o.method["x1"] != "" {
		t.Fatalf("not listed: %v %q", o.given, o.why["x1"])
	}
	n := f.n(vchTypesID)
	o = vnFill(f.port, zz, []M{{"id": "x2", "xml": vnVoucher("Made Up Type", "x2", "")}}, 10, true)
	if f.n(vchTypesID) != n || !strings.Contains(o.why["x2"], "did not list") {
		t.Fatalf("asked again at once: %d then %d, %q", n, f.n(vchTypesID), o.why["x2"])
	}
	// a method FinCom does not know: read again, still not known: said with Tally's word
	o = vnFill(f.port, zz, []M{{"id": "w1", "xml": vnVoucher("Odd Type", "w1", "")}}, 10, true)
	if o.given["w1"].no != "" || !strings.Contains(o.why["w1"], "Weird") || o.method["w1"] != "Weird" {
		t.Fatalf("an unknown method: %v %q", o.given, o.why["w1"])
	}
	// (the review) a type Tally lists with no numbering method: said so, never "did not list"
	if o := vnFill(f.port, zz, []M{{"id": "b1", "xml": vnVoucher("Blank Type", "b1", "")}}, 10, true); !strings.Contains(o.why["b1"], "lists that voucher type with no numbering method") || o.hold["b1"] {
		t.Fatalf("listed with no method: %q", o.why["b1"])
	}
	// Tally slow: the read stopped at 2 s, said as not known yet (read at the next Update now)
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == vchTypesID {
			return 4 * time.Second
		}
		return 0
	}
	f.mu.Unlock()
	t0 := time.Now()
	o = vnFill(f.port, zz, []M{{"id": "q1", "xml": vnVoucher("Quick Type", "q1", "")}}, 10, true)
	if el := time.Since(t0); el > 3500*time.Millisecond || o.given["q1"].no != "" || !strings.Contains(o.why["q1"], "not known on this computer yet") || o.hold["q1"] {
		t.Fatalf("Tally slow: %v, %q", el, o.why["q1"])
	}
	// (the review) a read that did not finish is not remembered: asked again at the next posting
	f.mu.Lock()
	f.slow = nil
	f.mu.Unlock()
	time.Sleep(2500 * time.Millisecond) // the stopped request finished at the stand
	n = f.n(vchTypesID)
	if o := vnFill(f.port, zz, []M{{"id": "q2", "xml": vnVoucher("Quick Type", "q2", "")}}, 10, true); f.n(vchTypesID) != n+1 || !strings.Contains(o.why["q2"], "did not list") {
		t.Fatalf("a failed read remembered: %d then %d, %q", n, f.n(vchTypesID), o.why["q2"])
	}
	// no Tally to ask (port 0): as 2.5.31, said
	if o := vnFill(0, zz, []M{{"id": "z1", "xml": vnVoucher("Other Type", "z1", "")}}, 10, true); !strings.Contains(o.why["z1"], "not known on this computer yet") {
		t.Fatalf("no Tally: %q", o.why["z1"])
	}
}

// 3. the year's numbers jump (1 to 11, then 132313 typed by hand): FinCom does not continue from the outlier, nor guess
func TestR2534OutlierSeries(t *testing.T) {
	e := func(d, no string) vnEnt { return vnEnt{"t", d, no, 0} }
	var seen []vnEnt
	for i := 1; i <= 11; i++ {
		seen = append(seen, e("20261101", strconv.Itoa(i)))
	}
	seen = append(seen, e("20261130", "132313"))
	if got, why := nextVchNo(seen, "26", "27", map[string]bool{}); got != "" || !strings.Contains(why, "1–11 and then 132313") || !strings.Contains(why, "does not guess") {
		t.Fatalf("an outlier: %q (%s)", got, why)
	}
	// a jump of 1,000 or less: counted on as before; a prefix kept in the words
	if got, _ := nextVchNo([]vnEnt{e("20261101", "PAY/0011"), e("20261102", "PAY/1011")}, "26", "27", map[string]bool{}); got != "PAY/1012" {
		t.Fatalf("a jump of 1,000: %q", got)
	}
	if _, why := nextVchNo([]vnEnt{e("20261101", "PAY/0010"), e("20261102", "PAY/0011"), e("20261103", "PAY/5000")}, "26", "27", map[string]bool{}); !strings.Contains(why, "PAY/0010–PAY/0011 and then PAY/5000") {
		t.Fatalf("the words: %s", why)
	}
	// through the fill: no number, the owner asked which series
	f := newStandTally(t)
	standBridge(t, f, "")
	vnKept(t, "20260401", map[string]string{"Payroll": "Manual"})
	days := "<ENVELOPE>"
	for i := 1; i <= 11; i++ {
		days += vnHead("Payroll", "20260430", strconv.Itoa(i), i)
	}
	vnCopy(t, map[string]string{"20260430": days + "</ENVELOPE>", "20261130": "<ENVELOPE>" + vnHead("Payroll", "20261130", "132313", 12) + "</ENVELOPE>"})
	o := vnFill(0, zz, []M{{"id": "p4", "xml": vnVoucher("Payroll", "p4", "")}}, 10, true)
	w := o.why["p4"]
	if o.given["p4"].no != "" || !strings.HasPrefix(w, "Tally numbers Payroll by hand; FinCom could not work out the next number: ") ||
		!strings.Contains(w, "Tally's Payroll numbers this year go 1–11 and then 132313") || !strings.Contains(w, "set the next number in Tally") || strings.Contains(w, "tell FinCom") || len(w) > 300 || !o.hold["p4"] {
		t.Fatalf("the outlier through the fill: %v %q", o.given, w)
	}
	for _, s := range []string{"Update now", "nightly read", "change number", "has not read yet", "has changes the copy", "not known on this computer yet"} {
		if strings.Contains(w, s) {
			t.Fatalf("the page would take %q as settled by a books read: %s", s, w)
		}
	}
}

// 4. Tally set aside an entry sent with no number (exceptions, no line error): the type's numbering forgotten and read again
// at once, in the posting's own turn; the result says which method the bridge used and what Tally gives now; the next
// posting carries a number
func TestR2534SetAsideRereads(t *testing.T) {
	td := today()
	f := newStandTally(t)
	standBridge(t, f, "")
	f.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Automatic"}, f.alter) // stale: Tally numbers it by hand now
	r2534Types(f, func() map[string][2]string { return map[string][2]string{"Journal": {"5", "Manual"}} })
	f.mu.Lock()
	f.importExcept = func(string) bool { return true }
	f.mu.Unlock()
	strip := func(id string) string {
		return strings.Replace(finVoucher(id, fgParty, "SA-"+id, td, "3.00"), "<VOUCHERNUMBER>SA-"+id+"</VOUCHERNUMBER>", "", 1)
	}
	r := postOne(t, "sa1", strip("sa1"))
	if r["parked"] != true || r["numberGiven"] == true || str(r["numberMethod"]) != "Automatic" {
		t.Fatalf("set aside: %v", r)
	}
	w := str(r["numberWhy"])
	if !strings.HasPrefix(w, "FinCom sent no voucher number for Journal") || !strings.Contains(w, "Manual") || !strings.Contains(w, "Automatic") || !strings.Contains(str(r["message"]), w) {
		t.Fatalf("the words: %q / %q", w, r["message"])
	}
	ids := strings.Join(f.ids(), " ")
	if f.n(vchTypesID) != 1 || !strings.Contains(ids, "Import FinComTag FinComVoucherTypes") || r2534Method("Journal") != "Manual" {
		t.Fatalf("read again after the reply: %v, method %q", ids, r2534Method("Journal"))
	}
	if logLines("Posting: Tally set aside entry sa1") != 1 {
		t.Fatalf("not logged:\n%s", readText(logFile()))
	}
	// the next posting carries a number
	f.mu.Lock()
	f.importExcept = nil
	f.mu.Unlock()
	r = postOne(t, "sa2", strip("sa2"))
	if r["ok"] != true || str(r["vchNumber"]) != "1" || r["numberGiven"] != true || str(r["numberMethod"]) != "Manual" {
		t.Fatalf("the next posting: %v", r)
	}
	// Tally truly numbers it: read again, still Automatic: no numberWhy (a number is not what it lacked), the method said
	f2 := newStandTally(t)
	standBridge(t, f2, "")
	f2.add(fyStartOf(td), "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fyStartOf(td), map[string]string{"Journal": "Automatic"}, f2.alter)
	r2534Types(f2, func() map[string][2]string { return map[string][2]string{"Journal": {"5", "Automatic"}} })
	f2.mu.Lock()
	f2.importExcept = func(string) bool { return true }
	f2.mu.Unlock()
	r = postOne(t, "sa3", strip("sa3"))
	if r["parked"] != true || str(r["numberWhy"]) != "" || str(r["numberMethod"]) != "Automatic" || f2.n(vchTypesID) != 1 || r2534Method("Journal") != "Automatic" {
		t.Fatalf("Tally numbers it: %v (%d asked)", r, f2.n(vchTypesID))
	}
	// a voucher FinCom sent with its own number: nothing read again
	n := f2.n(vchTypesID)
	if r = postOne(t, "sa4", finVoucher("sa4", fgParty, "SA-4", td, "3.00")); r["parked"] != true || f2.n(vchTypesID) != n || str(r["numberMethod"]) != "" {
		t.Fatalf("a number FinCom sent: %v", r)
	}
}

// 5. numberWhy and the method go to FinCom with the result (only when there is one)
func TestR2534ResultFieldsUploaded(t *testing.T) {
	e := cloudResultOf(M{"id": "a", "parked": true, "numberWhy": "Tally numbers Payroll by hand; made up.", "numberMethod": "Manual"})
	if str(e["numberWhy"]) != "Tally numbers Payroll by hand; made up." || str(e["numberMethod"]) != "Manual" || e["parked"] != true {
		t.Fatalf("sent: %v", e)
	}
	if e := cloudResultOf(M{"id": "b", "ok": true}); e["numberWhy"] != nil || e["numberMethod"] != nil {
		t.Fatalf("not sent when there is none: %v", e)
	}
}

// 6. (the review of 3287e9cbf) a type Tally numbers by hand that no read of Tally gives a number (the outlier): never sent,
// so Tally holds no copy; off this computer's record; the rest of the part goes
func TestR2534HeldNotSent(t *testing.T) {
	td := today()
	fs := fyStartOf(td)
	f := newStandTally(t)
	standBridge(t, f, "")
	f.add(fs, "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fs, map[string]string{"Journal": "Manual"}, f.alter)
	days := "<ENVELOPE>"
	for i := 1; i <= 3; i++ {
		days += vnHead("Journal", fs, strconv.Itoa(i), i)
	}
	vnCopy(t, map[string]string{fs: days + vnHead("Journal", fs, "50000", 4) + "</ENVELOPE>"})
	strip := func(id string) string {
		return strings.Replace(finVoucher(id, fgParty, "HN-"+id, td, "3.00"), "<VOUCHERNUMBER>HN-"+id+"</VOUCHERNUMBER>", "", 1)
	}
	r := postOne(t, "hn1", strip("hn1"))
	if r["ok"] == true || r["notSent"] != true || !strings.Contains(str(r["numberWhy"]), "does not guess the next number") || !strings.Contains(str(r["message"]), "Tally holds no copy") ||
		str(r["numberMethod"]) != "Manual" || f.n("Import") != 0 || acceptedInfo("hn1") != nil {
		t.Fatalf("held back: %v, %d imports", r, f.n("Import"))
	}
	// a part with one held back and one FinCom numbered itself: only that one goes
	res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "vouchers": []any{M{"id": "hn2", "xml": strip("hn2")}, M{"id": "hn3", "xml": finVoucher("hn3", fgParty, "HN-3", td, "4.00")}}})
	if err != nil {
		t.Fatal(err)
	}
	rs := r15Results(res)
	b := bodiesSince(f, 0, "Import")
	if rs["hn2"]["notSent"] != true || rs["hn3"]["ok"] != true || len(b) != 1 || strings.Contains(b[0], "TDSDesk:hn2") || !strings.Contains(b[0], "TDSDesk:hn3") || acceptedInfo("hn2") != nil {
		t.Fatalf("a mixed part: %v; %d imports", rs, len(b))
	}
	// through a job: the held one ends with its own result, the job goes on
	p := r15Job(t, "job-r2534-held", []any{M{"id": "hn4", "xml": strip("hn4")}, M{"id": "hn5", "xml": finVoucher("hn5", fgParty, "HN-5", td, "5.00")}})
	jr := r15Results(p)
	if jr["hn4"]["notSent"] != true || jr["hn5"]["ok"] != true || !strings.Contains(str(jr["hn4"]["numberWhy"]), "does not guess") {
		t.Fatalf("a job: %v", jr)
	}
	for _, x := range bodiesSince(f, 0, "Import") {
		if strings.Contains(x, "TDSDesk:hn4") {
			t.Fatal("hn4 went to Tally")
		}
	}
}

// 7. (the review) this computer keeps no copy: numbering is ruled out, so the voucher types are not read again for it
func TestR2534NoRereadWithoutCopy(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	vnTypesNote(zz, []any{[]any{"g", 1, 1, "Payment", "Payment", "Manual"}})
	r2534Types(f, func() map[string][2]string { return map[string][2]string{"New Type": {"5", "Manual"}} })
	o := vnFill(f.port, zz, []M{{"id": "n1", "xml": vnVoucher("New Type", "n1", "")}}, 10, true)
	if f.n(vchTypesID) != 0 || o.given["n1"].no != "" || o.hold["n1"] || !strings.Contains(o.why["n1"], "not known on this computer yet") {
		t.Fatalf("no copy: %d asked, %q", f.n(vchTypesID), o.why["n1"])
	}
}

// 8. (re-review F1) Tally not reached on a part with an entry held back: the held one is taken off the queue at once, said
// once (never again at each wait), and the rest of the part goes once Tally answers
func TestR2534HeldNotReached(t *testing.T) {
	td := today()
	fs := fyStartOf(td)
	f := newStandTally(t)
	standBridge(t, f, `,"PostWaitMs":200`)
	f.add(fs, "Party Q", "Q-1", "made up, read", "-1.00")
	vnKeptAt(t, fs, map[string]string{"Journal": "Manual"}, f.alter)
	days := "<ENVELOPE>"
	for i := 1; i <= 3; i++ {
		days += vnHead("Journal", fs, strconv.Itoa(i), i)
	}
	vnCopy(t, map[string]string{fs: days + vnHead("Journal", fs, "50000", 4) + "</ENVELOPE>"})
	var mu sync.Mutex
	fails, inflightHeld := 3, false
	f.mu.Lock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		mu.Lock()
		defer mu.Unlock()
		if id == "Import" {
			// (re-review F3) the held entry is out of the job's in-flight ids on the disk before the request goes
			if d, err := jobDir("job-r2534-unreached"); err == nil {
				for _, x := range arr(readProgressNow(d)["inflight"]) {
					if str(x) == "hr1" {
						inflightHeld = true
					}
				}
			}
		}
		if id == "Import" && fails > 0 {
			fails--
			// not an answer of Tally's at all (the request never reached a Tally that took it): "not reached", waited for
			if hj, ok := w.(http.Hijacker); ok {
				if c, _, err := hj.Hijack(); err == nil {
					_, _ = c.Write([]byte("NOT-HTTP\r\n\r\n"))
					_ = c.Close()
				}
			}
			return true
		}
		return false
	}
	f.mu.Unlock()
	x := strings.Replace(finVoucher("hr1", fgParty, "HR-1", td, "3.00"), "<VOUCHERNUMBER>HR-1</VOUCHERNUMBER>", "", 1)
	p := r15Job(t, "job-r2534-unreached", []any{M{"id": "hr1", "xml": x}, M{"id": "hr2", "xml": finVoucher("hr2", fgParty, "HR-2", td, "4.00")}})
	n1 := 0
	for _, y := range arr(p["results"]) {
		if str(obj(y)["id"]) == "hr1" {
			n1++
		}
	}
	rs := r15Results(p)
	if n1 != 1 || rs["hr1"]["notSent"] != true || rs["hr2"]["ok"] != true || len(arr(p["results"])) != 2 {
		t.Fatalf("held once, the rest posted: %d results for hr1, %v", n1, p["results"])
	}
	if inflightHeld {
		t.Fatal("hr1 still in flight on the disk while the request went")
	}
	if logLines("hr1 (Journal, "+td+") NOT SENT") != 1 {
		t.Fatalf("held again at each wait:\n%s", readText(logFile()))
	}
	for _, b := range bodiesSince(f, 0, "Import") {
		if strings.Contains(b, "TDSDesk:hr1") {
			t.Fatal("hr1 went to Tally")
		}
	}
}
