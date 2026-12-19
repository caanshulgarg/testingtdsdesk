package main

// bridge 2.5.39 (next-parked-read): FinComParked, Tally's parked entries (ErrorVouchers), read only. Made-up companies,
// marks and entries only.
import (
	"encoding/xml"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

// a made-up answer of TallyPrime's ErrorVouchers: two entries FinCom sent (their marks), one a person typed (no mark)
const parkedSample = `<ENVELOPE><BODY><DATA><COLLECTION>` +
	`<VOUCHER REMOTEID="g-1" VCHTYPE="Receipt"><GUID>g-1</GUID><DATE>20261205</DATE><VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME><VOUCHERNUMBER></VOUCHERNUMBER>` +
	`<NARRATION>TDSDesk:bk7Ab12 | ZZ Customer receipt</NARRATION><ERRORTYPE>Voucher No. is missing</ERRORTYPE></VOUCHER>` +
	`<VOUCHER><GUID>g-2</GUID><DATE>20261206</DATE><VOUCHERTYPENAME>Payment</VOUCHERTYPENAME><VOUCHERNUMBER>17</VOUCHERNUMBER>` +
	`<NARRATION>Rent TDSDesk:pay-99.x</NARRATION><ERRORTYPE>Referenced master is missing</ERRORTYPE></VOUCHER>` +
	`<VOUCHER><GUID>g-3</GUID><DATE>20261207</DATE><VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>3</VOUCHERNUMBER>` +
	`<NARRATION>typed by hand</NARRATION><ERRORTYPE>Referenced master is missing</ERRORTYPE></VOUCHER>` +
	`</COLLECTION></DATA></BODY></ENVELOPE>`

// a made-up refusal: Tally does not know the collection
const parkedNoSuch = `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not find description 'ErrorVouchers'</LINEERROR></DATA></BODY></ENVELOPE>`

func TestParked2539RequestWellFormedAndGate(t *testing.T) {
	for f := 0; f < parkedForms; f++ {
		x := parkedRequest(zz, f)
		d := xml.NewDecoder(strings.NewReader(x))
		for {
			_, err := d.Token()
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatalf("form %d is not well-formed XML: %v\n%s", f, err, x)
			}
		}
		for _, w := range []string{"<ID>FinComParked</ID>", "<SVCURRENTCOMPANY>ZZ TEST</SVCURRENTCOMPANY>", `<COLLECTION NAME="FinComParked" ISMODIFY="No">`,
			"<FETCH>GUID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, NARRATION, ERRORTYPE</FETCH>"} {
			if !strings.Contains(x, w) {
				t.Errorf("form %d does not carry %q", f, w)
			}
		}
		if strings.Contains(x, "SVFROMDATE") || strings.Contains(x, "<FILTERS>") || strings.Count(x, "<COLLECTION ") != 1 {
			t.Errorf("form %d: %s", f, x)
		}
		if checkAllowed(x) != nil || !hasStr(parkedRebuild(x), x) {
			t.Fatalf("form %d is not on the allow-list as built: %v", f, checkAllowed(x))
		}
	}
	for f, w := range []string{"<TYPE>ErrorVouchers</TYPE><CHILDOF>Import</CHILDOF><FETCH>", "<TYPE>ErrorVouchers : Import</TYPE><FETCH>"} {
		if !strings.Contains(parkedRequest(zz, f), w) {
			t.Errorf("form %d: not %q", f, w)
		}
	}
	// the independent review: plain TYPE ErrorVouchers (every voucher error of every activity) is neither built nor allowed
	plain := strings.Replace(parkedRequest(zz, 0), "<CHILDOF>Import</CHILDOF>", "", 1)
	if parkedRequest("", 0) != "" || parkedRequest(zz, 2) != "" || parkedForms != 2 || checkAllowed(plain) == nil {
		t.Fatal("built with no company, or a third form (plain ErrorVouchers)")
	}
	// a changed request (another field, a delete) is not one the bridge builds
	x := parkedRequest(zz, 0)
	if checkAllowed(strings.Replace(x, "ERRORTYPE", "ERRORTYPE, AMOUNT", 1)) == nil {
		t.Fatal("a changed request is allowed")
	}
	// the gate: only the form being asked now, under the 2 s stop
	tc := &TC{limitMs: 2000, copier: true}
	if datedRefused(tc, x) == nil {
		t.Fatal("a form not being asked now went")
	}
	parkedNow.Lock()
	parkedNow.x = x
	parkedNow.Unlock()
	defer func() { parkedNow.Lock(); parkedNow.x = ""; parkedNow.Unlock() }()
	if datedRefused(tc, x) != nil {
		t.Fatal("the form being asked was refused")
	}
	if datedRefused(&TC{limitMs: 5000, copier: true}, x) == nil || datedRefused(&TC{copier: true}, x) == nil || datedRefused(tc, parkedRequest(zz, 1)) == nil {
		t.Fatal("over the 2 s stop, no stop, or another form went")
	}
	// no figure Tally works out: the CHILDOF exemption is exactly this request as built
	if computedFigure(x) != "" || computedFigure(strings.Replace(x, "<CHILDOF>Import</CHILDOF>", "<CHILDOF>ZZ Ledger</CHILDOF>", 1)) == "" ||
		computedFigure(strings.Replace(x, "ERRORTYPE", "ERRORTYPE, CLOSINGBALANCE", 1)) == "" {
		t.Fatal("the computed-figure exemption is not exactly this request")
	}
	if requestClass[parkedID] != "exception" {
		t.Fatal("class")
	}
}

func TestParked2539Rows(t *testing.T) {
	rows, un, ok := parkedRowsOf(parkedSample)
	want := `[["bk7Ab12","Voucher No. is missing","20261205","Receipt","","g-1"],["pay-99.x","Referenced master is missing","20261206","Payment","17","g-2"]]`
	if got := jsonText(rows); !ok || got != want || un != 1 {
		t.Fatalf("rows %s (%d without a mark)\nwant %s", got, un, want)
	}
	// a person's own entry (no FinCom mark): a count only, nothing of it kept
	if j := jsonText(rows); strings.Contains(j, "Customer") || strings.Contains(j, "Rent") || strings.Contains(j, "typed by hand") || strings.Contains(j, "g-3") || strings.Contains(j, "Journal") || strings.Contains(j, "20261207") {
		t.Fatal("narration text other than the mark, or anything of an unmarked entry, kept")
	}
	for _, raw := range []string{parkedNoSuch, `<RESPONSE>Unknown Request, cannot be processed</RESPONSE>`, `<ENVELOPE><BODY><DATA><COLLECTION><VOUCHER>`} {
		if r, _, ok := parkedRowsOf(raw); ok || len(r) != 0 {
			t.Fatalf("not a list, taken as one: %s", raw)
		}
	}
	// Tally's own words in an entry ("Could not find ...") are an entry's, not a refusal
	if r, _, ok := parkedRowsOf(strings.Replace(parkedSample, "Referenced master is missing", "Could not find Ledger ZZ Rent", 1)); !ok || len(r) != 2 {
		t.Fatal("an error type that says could not find taken as a refusal")
	}
	if r, _, ok := parkedRowsOf(`<ENVELOPE><BODY><DATA>Could not find Collection</DATA></BODY></ENVELOPE>`); ok || len(r) != 0 {
		t.Fatal("no rows and Tally's could not find: a list")
	}
	if r, _, ok := parkedRowsOf(`<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>`); !ok || len(r) != 0 {
		t.Fatal("an empty list")
	}
}

// the stand answers FinComParked by form: ans[form] (a refusal by default); slow: each answer takes that long
func parkedTally(f *standTally, ans map[int]string, slow time.Duration) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id != parkedID {
			return false
		}
		time.Sleep(slow)
		for form := 0; form < parkedForms; form++ {
			if body == parkedRequest(zz, form) {
				a, ok := ans[form]
				if !ok {
					a = parkedNoSuch
				}
				_, _ = w.Write([]byte(a))
				return true
			}
		}
		_, _ = w.Write([]byte(parkedNoSuch))
		return true
	}
}

func parkedSends(t *testing.T) func() []M {
	var mu sync.Mutex
	var got []M
	old := parkedSend
	parkedSend = func(b M) cloudResp {
		mu.Lock()
		got = append(got, b)
		mu.Unlock()
		return cloudResp{code: 200, json: M{"ok": true}}
	}
	t.Cleanup(func() { parkedSend = old })
	return func() []M { mu.Lock(); defer mu.Unlock(); return append([]M{}, got...) }
}

func parkedSetup(t *testing.T, ans map[int]string, slow time.Duration) (*standTally, func() []M) {
	f := newStandTally(t)
	c := newStandCloud(t)
	f.addLed("Customer A", "Sundry Debtors", "0.00")
	parkedTally(f, ans, slow)
	got := parkedSends(t)
	standBridge(t, f, `,"KeepBudgetSec":600`+c.cfg())
	liveFrom(today())
	parkedAskFromBeat([]string{zz})
	t.Cleanup(func() { parkedAskFromBeat(nil) })
	return f, got
}

// a new day for the company (its day noted on this computer moved back)
func parkedNewDay(company string) { parkedNote(company, M{"day": "20000101"}) }

// first look: forms tried in order, the one with rows kept; once a day; the kept form only after that; the cloud's ask
// gone: nothing asked
func TestParked2539FormsOnceADay(t *testing.T) {
	f, got := parkedSetup(t, map[int]string{1: parkedSample}, 0)
	r2519DayRun(t)
	b := r2516Bodies(f, parkedID)
	if len(b) != 2 || b[0] != parkedRequest(zz, 0) || b[1] != parkedRequest(zz, 1) {
		t.Fatalf("asked %d: %v", len(b), b)
	}
	s := got()
	if len(s) != 1 || str(s[0]["kind"]) != "parked_list" || s[0]["ok"] != true || toInt(s[0]["form"]) != 1 || len(arr(s[0]["rows"])) != 2 || toInt(s[0]["unmarked"]) != 1 || str(s[0]["company"]) != zz || str(s[0]["at"]) != today() {
		t.Fatalf("sent %v", s)
	}
	for k := range s[0] {
		if !hasStr([]string{"kind", "company", "company_guid", "at", "read_at", "ok", "form", "rows", "more", "unmarked"}, k) {
			t.Errorf("a field of its own the list should not carry: %s", k)
		}
	}
	// when Tally was read (the app says nothing of an entry that changed after it)
	if ra, err := time.Parse(time.RFC3339, str(s[0]["read_at"])); err != nil || time.Since(ra) > time.Minute || time.Since(ra) < -time.Minute {
		t.Fatalf("read_at %v", s[0]["read_at"])
	}
	if st := parkedState(zz); toInt(st["form"]) != 1 || str(st["day"]) != today() {
		t.Fatalf("kept %v", st)
	}
	// once a day: the daily run and Update now again the same day ask nothing
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	runNow(t, "now")
	if f.n(parkedID) != 2 || len(got()) != 1 {
		t.Fatalf("asked again the same day: %d", f.n(parkedID))
	}
	// the next day: the kept form only (an empty list from it is a list)
	parkedTally(f, map[int]string{1: `<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>`}, 0)
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if b := r2516Bodies(f, parkedID); len(b) != 3 || b[2] != parkedRequest(zz, 1) {
		t.Fatalf("the next day: %d asked", len(b))
	}
	if s := got(); len(s) != 2 || s[1]["ok"] != true || len(arr(s[1]["rows"])) != 0 {
		t.Fatalf("the next day sent %v", s)
	}
	// the cloud names no company: nothing asked
	parkedAskFromBeat(nil)
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(parkedID) != 3 {
		t.Fatal("asked for a company the cloud did not name")
	}
}

// no form answers: "can't list here" sent, and not asked again for 7 days; every form empty: the same
func TestParked2539CantListSevenDays(t *testing.T) {
	f, got := parkedSetup(t, nil, 0)
	r2519DayRun(t)
	if f.n(parkedID) != 2 {
		t.Fatalf("%d forms tried", f.n(parkedID))
	}
	s := got()
	if len(s) != 1 || s[0]["ok"] != false || !strings.HasPrefix(str(s[0]["why"]), parkedCantWords) || s[0]["rows"] != nil {
		t.Fatalf("sent %v", s)
	}
	// the next days within 7: nothing asked
	for i := 0; i < 3; i++ {
		parkedNewDay(zz)
		_ = saveFile(dayCheckFile(), "{}")
		r2519DayRun(t)
	}
	if f.n(parkedID) != 2 || len(got()) != 1 {
		t.Fatalf("asked again within 7 days: %d", f.n(parkedID))
	}
	// after 7 days: asked again (every form: none was kept); every form empty this time is "can't list" too
	old := parkedClock
	parkedClock = func() time.Time { return time.Now().Add(parkedRest + time.Hour) }
	defer func() { parkedClock = old }()
	empty := `<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>`
	parkedTally(f, map[int]string{0: empty, 1: empty}, 0)
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(parkedID) != 4 {
		t.Fatalf("after 7 days: %d asked", f.n(parkedID))
	}
	if s := got(); len(s) != 2 || s[1]["ok"] != false || !strings.Contains(str(s[1]["why"]), "every form answered with an empty list") {
		t.Fatalf("every form empty: %v", s)
	}
}

// the 2 s stop: a form that takes longer is stopped, nothing sent, the company tried tomorrow (not the 7 days' rest)
func TestParked2539TwoSecondStop(t *testing.T) {
	f, got := parkedSetup(t, map[int]string{0: parkedSample}, 2500*time.Millisecond)
	t0 := time.Now()
	r2519DayRun(t)
	if f.n(parkedID) != 1 || len(got()) != 0 || !logHas("Parked entries of "+zz+": Tally was slow or not reached (Tally took longer than 2 s); tried tomorrow, nothing sent") {
		t.Fatalf("stopped at 2 s: %d asked, %d sent", f.n(parkedID), len(got()))
	}
	if time.Since(t0) > 20*time.Second {
		t.Fatal("the run waited for Tally")
	}
	if st := parkedState(zz); str(st["day"]) != today() || str(st["restUntil"]) != "" || st["form"] != nil || toInt(st["stops"]) != 1 {
		t.Fatalf("kept %v", st)
	}
	// the independent review: the stop ends the bridge's wait, not Tally's work. A second stop in a row (the next day):
	// 7 days' rest, nothing sent
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(parkedID) != 2 || len(got()) != 0 || !logHas("Parked entries of "+zz+": Tally was slow twice in a row (Tally took longer than 2 s); not asked again until") {
		t.Fatalf("a second stop: %d asked, %d sent", f.n(parkedID), len(got()))
	}
	st := parkedState(zz)
	if ru, err := time.Parse(time.RFC3339, str(st["restUntil"])); err != nil || time.Until(ru) < parkedRest-time.Hour {
		t.Fatalf("no 7 days' rest: %v", st)
	}
	for i := 0; i < 3; i++ {
		parkedNewDay(zz)
		_ = saveFile(dayCheckFile(), "{}")
		r2519DayRun(t)
	}
	if f.n(parkedID) != 2 {
		t.Fatalf("asked within the 7 days: %d", f.n(parkedID))
	}
}

// a stop, then an answer, then a stop: not in a row, no rest
func TestParked2539StopsNotInARow(t *testing.T) {
	f, got := parkedSetup(t, map[int]string{0: parkedSample}, 2500*time.Millisecond)
	r2519DayRun(t)
	parkedTally(f, map[int]string{0: parkedSample}, 0)
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if len(got()) != 1 || toInt(parkedState(zz)["stops"]) != 0 {
		t.Fatalf("an answer after a stop: %d sent, %v", len(got()), parkedState(zz))
	}
	parkedTally(f, map[int]string{0: parkedSample}, 2500*time.Millisecond)
	parkedNewDay(zz)
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if st := parkedState(zz); toInt(st["stops"]) != 1 || str(st["restUntil"]) != "" || f.n(parkedID) != 3 {
		t.Fatalf("a stop after an answer rests the company: %v (%d asked)", st, f.n(parkedID))
	}
}

// nothing asked or sent while someone types in Tally or a posting goes
func TestParked2539NotWhileTypingOrPosting(t *testing.T) {
	f, got := parkedSetup(t, map[int]string{0: parkedSample}, 0)
	r2516Person(t, 10)
	r2519DayRun(t)
	if f.n(parkedID) != 0 || len(got()) != 0 || str(parkedState(zz)["day"]) != "" {
		t.Fatal("asked while someone works in Tally")
	}
	r2516Idle(3600)
	importsInFlight.Add(1)
	k := &keepRun{tc: &TC{copier: true}}
	k.parkedList(zz, f.port)
	importsInFlight.Add(-1)
	if f.n(parkedID) != 0 || len(got()) != 0 {
		t.Fatal("asked while a posting goes")
	}
	_ = saveFile(dayCheckFile(), "{}")
	r2519DayRun(t)
	if f.n(parkedID) != 1 || len(got()) != 1 {
		t.Fatalf("idle again: %d asked", f.n(parkedID))
	}
}
