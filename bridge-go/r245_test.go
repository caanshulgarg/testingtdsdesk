package main

// FinCom Bridge 2.4.5 (ROUND 102; the owner's decisions of 21-Oct-2026). Tests written before the code:
//   1. the three approved requests byte for byte as docs/bridge-2.4.5-forms-for-owner.md shows them (F1 FinComDayHeads, F2
//      its per-voucher-type form, F3 FinComLedgerIds), on the allow-list, pinned, no computed figure; a changed one refused;
//   2. FinComDayHeads goes only for a day the cloud listed, one day, as built, under the 2 s stop (ReadDays off or on);
//   3. the rows of real TallyPrime answers (testdata/r245: tally-versions dbm run 38790555479): CMPINFO never counted.

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// the owner's exact forms (the three ```xml blocks of the forms doc, in order F1, F2, F3)
func r245Forms(t *testing.T) []string {
	t.Helper()
	doc := readText(filepath.Join("..", "docs", "bridge-2.4.5-forms-for-owner.md"))
	var out []string
	for _, m := range regexp.MustCompile("(?s)```xml\n(.*?)\n```").FindAllStringSubmatch(doc, -1) {
		out = append(out, strings.TrimSpace(m[1]))
	}
	if len(out) != 3 {
		t.Fatalf("the forms doc holds %d xml blocks, want 3", len(out))
	}
	return out
}

func TestR245RequestsAsApproved(t *testing.T) {
	f := r245Forms(t)
	if got := dayHeadsRequest("@@CO@@", "20260831"); got != f[0] {
		t.Fatalf("F1 FinComDayHeads:\n%s\nwant (the owner's form)\n%s", got, f[0])
	}
	if got := dayHeadsTypeRequest("@@CO@@", "20260831", "Sales"); got != f[1] {
		t.Fatalf("F2 FinComDayHeads by type:\n%s\nwant (the owner's form)\n%s", got, f[1])
	}
	if got := ledgerIdsRequest("@@CO@@", 0, 0); got != f[2] {
		t.Fatalf("F3 FinComLedgerIds:\n%s\nwant (the owner's form)\n%s", got, f[2])
	}
	for _, id := range []string{dayHeadsID, ledIdsID} {
		a, ok := tallyAllowList[id]
		if !ok || a.measureOnly || a.maxSec <= 0 || a.maxSec >= 2 || !strings.Contains(a.measuredOn, "39542962661") {
			t.Fatalf("%s on the allow-list: %+v %v", id, a, ok)
		}
		if computedFigure(allowListSamples()[id]) != "" {
			t.Fatalf("%s asks a computed figure", id)
		}
	}
	if requestClass[dayHeadsID] != "exception" || requestClass[ledIdsID] != "undated" {
		t.Fatalf("classes: %q %q", requestClass[dayHeadsID], requestClass[ledIdsID])
	}
	// the Day Book report is not used for old days, and no other id was added
	for _, id := range []string{"FinComLedgerCount", "FinComVchPeriod", "Voucher Register"} {
		if _, ok := tallyAllowList[id]; ok {
			t.Fatalf("%s on the allow-list", id)
		}
	}
	// F3 is pinned: the count and its 2,000-MasterID chunks pass; anything else is refused
	for _, x := range []string{ledgerIdsRequest(zz, 0, 0), ledgerIdsRequest(zz, 2000, 4000), ledgerIdsRequest(zz, 4000, 0)} {
		if err := checkAllowed(x); err != nil {
			t.Fatalf("refused: %v\n%s", err, x)
		}
	}
	x := ledgerIdsRequest(zz, 0, 0)
	for _, bad := range []string{
		strings.Replace(x, "<FETCH>MASTERID</FETCH>", "<FETCH>MASTERID, NAME</FETCH>", 1),
		strings.Replace(x, "<FETCH>MASTERID</FETCH>", "<FETCH>MASTERID</FETCH><COMPUTE>N:$$NumItems:Ledger</COMPUTE>", 1),
		strings.Replace(x, "<TYPE>Ledger</TYPE>", "<TYPE>Voucher</TYPE>", 1),
		strings.Replace(x, "$MasterID &gt; 0", "$MasterID &gt; 0 AND $MasterID &lt;= 9000", 1),
		strings.Replace(x, "</STATICVARIABLES>", "<SVFROMDATE>20260401</SVFROMDATE></STATICVARIABLES>", 1),
		ledgerIdsRequest(zz, 0, 5000),
	} {
		if err := checkAllowed(bad); err == nil {
			t.Fatalf("a changed FinComLedgerIds passes: %s", bad)
		}
	}
}

// FinComDayHeads: only a day the cloud listed now, one day, exactly F1 or F2 for a listed type, under the 2 s stop; refused
// otherwise whatever ReadDays says (nothing sent)
func TestR245DayHeadsOnlyListedDays(t *testing.T) {
	f, _, _ := pullBridge(t)
	g := b220CoGUID
	d := "20250831"
	f1, f2 := dayHeadsRequest(zz, d), dayHeadsTypeRequest(zz, d, "Sales")
	tc := recorderTC(nil)
	// not listed: refused, by its id, nothing sent
	n0 := f.n("")
	if _, err := invokeTally(tc, f.port, f1, 5); err == nil {
		t.Fatal("FinComDayHeads went for a day FinCom did not list")
	}
	applyPeriodDays(M{"periodDays": []any{M{"company": zz, "company_guid": g, "day": d, "fetch": true, "types": []any{"Sales", "Receipt"}}}})
	if !dayHeadsExact(tc, f1) || checkAllowed(f1) != nil {
		t.Fatal("a listed day refused")
	}
	// ROUND 103: the by-type form is no longer sent: refused at the gate though the day is listed
	for _, x := range []string{f2, dayHeadsTypeRequest(zz, d, "Receipt")} {
		if dayHeadsExact(tc, x) {
			t.Fatalf("the by-type form passes: %s", x)
		}
	}
	for name, x := range map[string]string{
		"another day":            dayHeadsRequest(zz, "20250830"),
		"a period":               formCollection(dayHeadsID, zz, formPlainT, d, "20250901", dayHeadsFetch, ""),
		"an unlisted type":       dayHeadsTypeRequest(zz, d, "Payment"),
		"another company":        dayHeadsRequest("OTHER CO", d),
		"another date form":      formCollection(dayHeadsID, zz, formPlain, d, d, dayHeadsFetch, ""),
		"another field":          strings.Replace(f1, "GUID, MASTERID, ALTERID, DATE", "GUID, MASTERID, ALTERID, DATE, NARRATION", 1),
		"the Day Book for a day": dayBookRequestForm(zz, formPlainT, d, d),
	} {
		if dayHeadsExact(tc, x) {
			t.Fatalf("%s passes the exception", name)
		}
		if _, err := invokeTally(tc, f.port, x, 5); err == nil {
			t.Fatalf("%s went to Tally", name)
		}
	}
	// no 2 s stop (a person's or FinCom's request): refused, ReadDays on or off
	oldDaysOn()
	for _, t2 := range []*TC{fin, {copier: true}, {copier: true, limitMs: 2500}} {
		if _, err := invokeTally(t2, f.port, f1, 5); err == nil {
			t.Fatalf("FinComDayHeads went without the 2 s stop (%+v)", t2)
		}
	}
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("sent to Tally: %v", got)
	}
	// listed: it goes
	setCfg("ReadDays", false)
	if _, err := invokeTally(tc, f.port, f1, 5); err != nil {
		t.Fatalf("a listed day: %v", err)
	}
	if got := f.ids()[n0:]; len(got) != 1 || got[0] != dayHeadsID {
		t.Fatalf("sent: %v", got)
	}
	// the cloud no longer lists it: refused again
	applyPeriodDays(M{"periodDays": []any{}})
	if dayHeadsExact(tc, f1) {
		t.Fatal("a day no longer listed passes")
	}
}

// the rows of real answers: F2 for Sales of 31-Aug-2026 (340 entries on 3.0 and 7.1) and F3's 1,240 ledgers; Tally's
// CMPINFO counters (8,025 "ledgers", 2,402 "vouchers") never counted
func TestR245RowsOfRealAnswers(t *testing.T) {
	for _, rel := range []string{"3.0", "7.1"} {
		raw := gz242(t, filepath.Join("testdata", "r245", rel, "split-S3-5-20260831-Sales.xml.gz"))
		rows, bad := pullRowsOf(raw, "20260831")
		if bad != "" || len(rows) != 340 {
			t.Fatalf("%s: %d rows, bad %q", rel, len(rows), bad)
		}
		for _, r := range rows {
			if r.Type != "Sales" || r.Mid == "" || r.Alter <= 0 || len(r.GUID) < 30 || r.Date != "20260831" {
				t.Fatalf("%s: %+v", rel, r)
			}
		}
		if _, bad := pullRowsOf(raw, "20260830"); bad != "20260831" {
			t.Fatalf("%s: another day's rows not caught (%q)", rel, bad)
		}
		n, top := ledIdsCount(gz242(t, filepath.Join("testdata", "r245", rel, "ledcount-L3-1240.xml.gz")))
		if n != 1240 || top <= 0 {
			t.Fatalf("%s: %d ledgers (top %d)", rel, n, top)
		}
	}
}

// --- the day pull against the stand Tally and a model of the cloud (tally-ingest period_heads / period_entries)
type pullModel struct {
	held    map[string]int64 // GUID -> AlterID FinCom holds
	heads   []M              // every period_heads body
	entries []M              // every period_entries body
	n       map[string]int   // day -> Tally's count as told
	upload  map[string]M     // day -> the upload mark
}

// 2.4.9: the 2.4.5 tests read the entries one by one (DayPullBatchMax 1: the path payroll entries, a day gone one by one
// and the setting keep); r249batch_test.go reads them in groups (pullBridgeWith with no setting)
func pullBridge(t *testing.T) (*standTally, *standCloud, *pullModel) {
	t.Helper()
	return pullBridgeWith(t, `,"DayPullBatchMax":1`)
}

func pullBridgeWith(t *testing.T, extra string) (*standTally, *standCloud, *pullModel) {
	t.Helper()
	// 2.5.16: the by-type split after a slow day's list is off here (r2516split_test.go turns it on)
	_, f, c := liveBridge(t, `,"DayPullGapMs":0,"KeepRestMs":1,"DayPullSplit":false`+extra)
	at := time.Date(2026, 10, 21, 10, 0, 0, 0, liveZone)
	nowFn = func() time.Time { return at }
	t.Cleanup(func() { nowFn = time.Now })
	f.mu.Lock()
	f.guid = b220CoGUID
	f.mu.Unlock()
	noteCompanyGUID(zz, b220CoGUID)
	noteStartPoint(zz, b220CoGUID, 90000, 500) // the company's starting point (FinComVoucherObject asks only a company with one)
	pullReset()
	t.Cleanup(pullReset)
	if _, err := findCompanyPort(zz, 0); err != nil { // the company list as the beat keeps it (asked before any test counts)
		t.Fatal(err)
	}
	m := &pullModel{held: map[string]int64{}, n: map[string]int{}, upload: map[string]M{}}
	c.mu.Lock()
	c.other = func(k string, b M) (int, M) {
		switch k {
		case "period_heads":
			m.heads = append(m.heads, b)
			d := str(b["day"])
			if truthy(b["upload"]) {
				m.upload[d] = b
				return 200, M{"ok": true}
			}
			m.n[d] = toInt(b["n"])
			want := []any{}
			for _, h := range arr(b["heads"]) {
				a := arr(h)
				if alt, ok := m.held[str(a[0])]; !ok || alt < toI64(a[2]) {
					want = append(want, a[1])
				}
			}
			return 200, M{"ok": true, "want": want}
		case "period_entries":
			m.entries = append(m.entries, b)
			for _, x := range arr(b["vouchers"]) {
				m.held[tagValue(str(x), "GUID")] = toI64(tagNum(str(x), "ALTERID"))
			}
			return 200, M{"ok": true}
		}
		return 200, M{"ok": true}
	}
	c.mu.Unlock()
	return f, c, m
}

func pullReset() {
	pull.mu.Lock()
	pull.items, pull.work = nil, nil
	pull.stopped, pull.upload, pull.tell, pull.done, pull.state, pull.said = map[int]string{}, map[string]M{}, map[string]M{}, map[string]time.Time{}, map[string]M{}, map[string]string{}
	pull.stopCo = map[string]M{}
	pull.batchCo = map[string]int{}
	pull.rangeAsk, pull.rangeN, pull.rangeHeads = "", map[string]int{}, map[string]pullRangeDay{} // 2.5.12 (range2512.go)
	pullRangeReset()
	pull.released = map[string]int{} // 2.5.13
	pull.aside = map[string]bool{}   // 2.5.14
	pull.empAt, pull.night, pull.nightAt, pull.beatAt, pull.listed = map[string]time.Time{}, false, time.Time{}, time.Time{}, false
	pickReset()                  // 2.5.10 (pickack.go)
	paceReset()                  // 2.5.16 (daypace2516.go)
	pull.retry = map[string]M{}  // 2.5.16 (daystop2516.go)
	pull.posted = map[string]M{} // 2.5.23 (posted2523.go)
	pull.postedList = map[string]postedListed{}
	vchTop.Lock()
	vchTop.m = map[string]int64{} // 2.5.19 (daybands2519.go)
	vchTop.Unlock()
	pull.brake = map[string][]time.Time{}
	pullSaveMu.Lock()
	pullSaveText.Store("")
	_ = os.Remove(pullFile())
	pullSaveMu.Unlock()
	pull.mu.Unlock()
}

// a day of the stand's Tally: n entries of each type, MasterIDs from mid
func pullDay(f *standTally, day string, mid int64, types ...string) []*tVch {
	var o []*tVch
	for i, typ := range types {
		v := r222Vch(f, mid+int64(i), typ, fmt.Sprint(mid+int64(i)), day, 5000+mid+int64(i))
		v.guid = fmt.Sprintf("%s-%08x", b220CoGUID, mid+int64(i))
		o = append(o, v)
	}
	return o
}

func pullList(days ...string) M {
	var l []any
	for _, d := range days {
		l = append(l, M{"company": zz, "company_guid": b220CoGUID, "day": d, "fetch": true})
	}
	return M{"periodDays": l}
}

// turns until nothing more goes (at most n)
func pullRun(t *testing.T, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		if pullTurn() == 0 {
			if w := pullCurrent(); w == nil {
				return
			}
			if pullTurn() == 0 {
				return
			}
		}
	}
}

func TestR245PullOneDayHeadsThenMissingEntries(t *testing.T) {
	f, _, m := pullBridge(t)
	vs := pullDay(f, "20250915", 700, "Sales", "Sales", "Receipt", "Payment", "Journal")
	pullDay(f, "20250916", 800, "Sales", "Sales")
	m.held[vs[0].guid] = vs[0].alter     // held as Tally has it
	m.held[vs[1].guid] = vs[1].alter - 1 // held at an older AlterID: asked again
	applyPeriodDays(pullList("20250915"))
	n0 := len(f.ids())
	pullRun(t, 20)
	ids := f.ids()[n0:]
	heads, objs := 0, 0
	for _, id := range ids {
		switch id {
		case dayHeadsID:
			heads++
		case vchObjectID:
			objs++
		case "TDSDeskCompanies":
		default:
			t.Fatalf("another request went to Tally: %s (%v)", id, ids)
		}
	}
	if heads != 1 || objs != 4 {
		t.Fatalf("%d heads, %d entries asked (want 1, 4): %v", heads, objs, ids)
	}
	if len(m.heads) != 1 || m.n["20250915"] != 5 || str(m.heads[0]["via"]) != "day" || len(arr(m.heads[0]["heads"])) != 5 {
		t.Fatalf("the heads told: %v", m.heads)
	}
	got := 0
	for _, e := range m.entries {
		for _, x := range arr(e["vouchers"]) {
			got++
			if normDate(tagValue(str(x), "DATE")) != "20250915" || !strings.Contains(str(x), "<ALLLEDGERENTRIES.LIST>") {
				t.Fatalf("an entry sent: %s", str(x))
			}
		}
		if str(e["day"]) != "20250915" || e["full"] != true {
			t.Fatalf("period_entries: %v", e)
		}
	}
	if got != 4 || len(m.held) != 5 {
		t.Fatalf("%d entries sent, FinCom holds %d", got, len(m.held))
	}
	// the day's turn is over; nothing more goes until the cloud lists a day again
	n1 := len(f.ids())
	pullRun(t, 3)
	if len(f.ids()) != n1 {
		t.Fatalf("asked again: %v", f.ids()[n1:])
	}
	// listed again 2 minutes later (FinCom holds every entry now): the heads only, nothing fetched
	at2 := nowFn().Add(3 * time.Minute)
	nowFn = func() time.Time { return at2 }
	applyPeriodDays(pullList("20250915"))
	pullRun(t, 5)
	if f.n(vchObjectID) != objs || f.n(dayHeadsID) != 2 {
		t.Fatalf("a done day: %v", f.ids()[n1:])
	}
}

func TestR245PullCountingOnlyAndThreeDaysAnAnswer(t *testing.T) {
	f, _, m := pullBridge(t)
	pullDay(f, "20250401", 900, "Sales", "Receipt")
	l := pullList("20250401", "20250402", "20250403", "20250404", "20250405")
	for _, x := range arr(l["periodDays"]) {
		obj(x)["fetch"] = false
	}
	applyPeriodDays(l)
	pull.mu.Lock()
	n := len(pull.items)
	pull.mu.Unlock()
	if n != 3 {
		t.Fatalf("%d days taken from one answer, want 3", n)
	}
	pullRun(t, 20)
	if f.n(vchObjectID) != 0 || f.n(dayHeadsID) != 3 || len(m.heads) != 3 || m.n["20250401"] != 2 || m.n["20250402"] != 0 {
		t.Fatalf("counting: %v %v", f.ids(), m.n)
	}
}

// ROUND 103 (1b, the owner's freeze safety; replaces the split of 2.4.5's first build): a day's list over 2 s stops
// reading older entries of that company: FinCom told (period_stop, its words), no by-type request, no later day of the
// company asked, the tray's one quiet notice, kept across a restart; only a newer choice in FinCom starts it again
func TestR103PullOver2sStopsCompany(t *testing.T) {
	f, c, _ := pullBridge(t)
	var stops []M
	c.mu.Lock()
	prev := c.other
	c.other = func(k string, b M) (int, M) {
		if k == "period_day_stop" { // 2.5.16: a cloud without migration 197 (the period stops as before)
			return 503, M{"ok": false, "notReady": true}
		}
		if k == "period_stop" {
			stops = append(stops, b)
			return 200, M{"ok": true}
		}
		return prev(k, b)
	}
	c.mu.Unlock()
	pullDay(f, "20250831", 1000, "Sales", "Receipt")
	pullDay(f, "20250830", 1100, "Sales")
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == dayHeadsID && strings.Contains(body, "20250831") {
			return 2500 * time.Millisecond
		}
		return 0
	}
	f.mu.Unlock()
	chosen := nowFn().Add(-time.Hour).Format(time.RFC3339Nano)
	l := pullList("20250831", "20250830")
	for _, x := range arr(l["periodDays"]) {
		obj(x)["chosenAt"] = chosen
	}
	applyPeriodDays(l)
	pullRun(t, 10)
	f.mu.Lock()
	var heads []string
	for i, id := range f.reqs {
		if id == dayHeadsID {
			heads = append(heads, f.bodies[i])
		}
	}
	f.mu.Unlock()
	if len(heads) != 1 || strings.Contains(heads[0], "$VoucherTypeName") {
		t.Fatalf("asked after the stop, or by type: %d requests", len(heads))
	}
	c.mu.Lock()
	ns := len(stops)
	c.mu.Unlock()
	if ns != 1 || str(stops[0]["why"]) != "over2s" || str(stops[0]["day"]) != "20250831" || str(stops[0]["chosenAt"]) != chosen ||
		str(stops[0]["words"]) != "Tally took too long to give 31-Aug-2025, so FinCom stopped reading older entries of "+zz+". FinCom tries the days still missing again by itself." {
		t.Fatalf("FinCom told: %v", stops)
	}
	// the same choice listed again: never asked
	applyPeriodDays(l)
	pullRun(t, 5)
	if f.n(dayHeadsID) != 1 {
		t.Fatalf("asked again under the same choice: %d", f.n(dayHeadsID))
	}
	// the tray: one quiet notice for the company
	ps := trayProblems(trayFacts{St: M{"tallyOpen": true, "online": true, "cloudConnected": true, "stoppedCompanies": pullStoppedList()}, Up: time.Hour})
	found := 0
	for _, p := range ps {
		if strings.HasPrefix(p.Kind, "periodstop|") {
			found++
			if p.Text != str(stops[0]["words"]) || !p.Cond {
				t.Fatalf("the notice: %+v", p)
			}
		}
	}
	if found != 1 {
		t.Fatalf("%d stop notices", found)
	}
	// a restart keeps the stop
	pullSaveNow()
	pull.mu.Lock()
	pull.stopCo = map[string]M{}
	pull.mu.Unlock()
	pullLoad()
	applyPeriodDays(l)
	pullRun(t, 5)
	if f.n(dayHeadsID) != 1 {
		t.Fatal("asked after a restart")
	}
	// the person chooses again in FinCom: read again
	f.mu.Lock()
	f.slow = nil
	f.mu.Unlock()
	at := nowFn().Add(time.Minute)
	nowFn = func() time.Time { return at }
	l2 := pullList("20250830")
	obj(arr(l2["periodDays"])[0])["chosenAt"] = at.Format(time.RFC3339Nano)
	applyPeriodDays(l2)
	pullRun(t, 5)
	if f.n(dayHeadsID) != 2 {
		t.Fatalf("not read after a fresh choice: %d", f.n(dayHeadsID))
	}
}

// ROUND 103 (1b): Tally's window not answering for 2 s or more while the day's list was at Tally stops it the same way
func TestR103PullWindowHoldStopsCompany(t *testing.T) {
	f, c, _ := pullBridge(t)
	var stops []M
	c.mu.Lock()
	prev := c.other
	c.other = func(k string, b M) (int, M) {
		if k == "period_day_stop" { // 2.5.16: a cloud without migration 197 (the period stops as before)
			return 503, M{"ok": false, "notReady": true}
		}
		if k == "period_stop" {
			stops = append(stops, b)
			return 200, M{"ok": true}
		}
		return prev(k, b)
	}
	c.mu.Unlock()
	old := windowHoldFn
	windowHoldFn = func() func(time.Time) int { return func(time.Time) int { return 2300 } }
	t.Cleanup(func() { windowHoldFn = old })
	pullDay(f, "20250701", 1000, "Sales")
	pullDay(f, "20250702", 1100, "Sales")
	applyPeriodDays(pullList("20250702", "20250701"))
	pullRun(t, 10)
	c.mu.Lock()
	ns := len(stops)
	c.mu.Unlock()
	if f.n(dayHeadsID) != 1 || ns != 1 || str(stops[0]["why"]) != "window" || f.n(vchObjectID) != 0 {
		t.Fatalf("a window held 2.3 s: %d lists asked, %d entries, told %v", f.n(dayHeadsID), f.n(vchObjectID), stops)
	}
}

// ROUND 103 (1c): this computer's switch off in FinCom (periodFetch false): nothing read, the day being read left
func TestR103PullSwitchOff(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250601", 1000, "Sales")
	l := pullList("20250601")
	l["periodFetch"] = false
	applyPeriodDays(l)
	pullRun(t, 5)
	if f.n(dayHeadsID) != 0 {
		t.Fatal("read with the switch off")
	}
	l["periodFetch"] = true
	applyPeriodDays(l)
	pullRun(t, 5)
	if f.n(dayHeadsID) != 1 {
		t.Fatal("not read with the switch on")
	}
}

// the date not applied (Tally's list holds other days' entries too). 2.5.16 (daystop2516.go; the owner's YES of
// 13-Nov-2026): the rows of another date are skipped and the day's own rows taken; the day is not marked "upload" and
// single days go on being read from that Tally (before: the answer dropped and day reading stopped until a restart)
func TestR245PullDateNotAppliedRowsSkipped(t *testing.T) {
	f, _, m := pullBridge(t)
	pullDay(f, "20250510", 1200, "Sales")
	pullDay(f, "20250511", 1300, "Sales")
	f.mu.Lock()
	f.headsAllDays = true
	f.mu.Unlock()
	applyPeriodDays(pullList("20250510", "20250511"))
	pullRun(t, 10)
	if m.n["20250510"] != 1 || m.n["20250511"] != 1 || f.n(vchObjectID) != 2 || len(m.upload) != 0 {
		t.Fatalf("after other dates in the list: %v %v %v", f.ids(), m.n, m.upload)
	}
	if !strings.Contains(readText(logFile()), "of another date") {
		t.Fatal("no log line names the skipped rows")
	}
	pull.mu.Lock()
	n := len(pull.stopped)
	pull.mu.Unlock()
	if n != 0 {
		t.Fatal("single days stopped on this Tally")
	}
}

// the six conditions: each one false and nothing is sent to Tally (nothing shown either)
func TestR245PullSixConditions(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250701", 1400, "Sales", "Receipt")
	try := func(name string, set, unset func()) {
		t.Helper()
		applyPeriodDays(pullList("20250701"))
		set()
		openMu.Lock()
		runSeen = time.Time{} // tallyRunning's 5 s memory
		openMu.Unlock()
		n := len(f.ids())
		pullRun(t, 3)
		if got := f.ids()[n:]; len(got) != 0 {
			t.Fatalf("%s: sent %v", name, got)
		}
		unset()
		openMu.Lock()
		runSeen = time.Time{}
		openMu.Unlock()
		pullReset()
	}
	try("Tally not open", func() { tallyStandInClosed = true }, func() { tallyStandInClosed = false })
	try("paused", func() { pausedB = true }, func() { pausedB = false })
	try("reading stopped from FinCom", func() { setReadStop("fincom", "test") }, func() { clearReadStop("test") })
	try("a posting going", func() { importsInFlight.Add(1) }, func() { importsInFlight.Add(-1) })
	try("the retry schedule", func() { retryNote(f.port, "x", errRecorderStop) }, func() { retryReset() })
	try("Tally's window not answering", func() { tallyNotResponding.Store(true) }, func() { tallyNotResponding.Store(false) })
	try("someone saved in Tally a moment ago", func() {
		_ = os.WriteFile(filepath.Join(recorderDirFn(), b220CoGUID+".txt"), []byte("FCR1|ev=create\n"), 0o644)
		recorderWatchReset()
	}, func() {
		old := time.Now().Add(-10 * time.Minute)
		_ = os.Chtimes(filepath.Join(recorderDirFn(), b220CoGUID+".txt"), old, old)
		recorderWatchReset()
	})
	try("the company not open", func() {
		live.mu.Lock()
		liveFresh()
		live.own, live.ownCur = map[string]*liveOwnSt{}, map[string]bool{}
		live.mu.Unlock()
		_ = os.Remove(liveOwnTallyFile())
	}, func() { liveSeedOwnOpen(b220CoGUID, zz) })
	// all clear: it goes
	applyPeriodDays(pullList("20250701"))
	pullRun(t, 10)
	if f.n(dayHeadsID) != 1 {
		t.Fatalf("all clear: %v", f.ids())
	}
}

// postings first: a posting that starts during a day's fetch stops it before the next request
func TestR245PullPostingFirst(t *testing.T) {
	f, _, m := pullBridge(t)
	pullDay(f, "20250620", 1500, "Sales", "Sales", "Sales", "Sales", "Sales", "Sales")
	applyPeriodDays(pullList("20250620"))
	s1, _ := pullStep() // the heads
	_, _ = pullStep()   // told to FinCom
	s2, _ := pullStep() // one entry
	if !s1 || !s2 || f.n(vchObjectID) != 1 {
		t.Fatalf("the start: %v %v %v", s1, s2, f.ids())
	}
	importsInFlight.Add(1)
	n := len(f.ids())
	pullRun(t, 5)
	if got := f.ids()[n:]; len(got) != 0 {
		t.Fatalf("sent during a posting: %v", got)
	}
	importsInFlight.Add(-1)
	pullRun(t, 30)
	if f.n(vchObjectID) != 6 || len(m.held) != 6 {
		t.Fatalf("after the posting: %d asked, %d held", f.n(vchObjectID), len(m.held))
	}
}

// --- the ledger count and the step-5 progress: the count first (FinComLedgerIds, rows counted, CMPINFO's number never
// used), then "read of N" to FinCom after the chunks, never going back, the round's end the final count
func TestR245LedgerCountAndProgress(t *testing.T) {
	standTyped.Store(true) // Tally's CMPINFO counters in every answer, as a real TallyPrime writes them
	t.Cleanup(func() { standTyped.Store(false) })
	c := newStandCloud(t)
	var prog []M
	c.other = func(k string, b M) (int, M) {
		if k == "ledger_progress" {
			prog = append(prog, b)
		}
		return 200, M{"ok": true}
	}
	f := ledgerTally(t, 5000, c.cfg())
	noteCompanyGUID(zz, f.guid)
	// Update now counts too (2.5.37: every full read, masters2537.go)
	if err := newRun("now", "r0").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	if f.n(ledIdsID) != 1 {
		t.Fatalf("Update now did not ask the count: %v", f.ids())
	}
	f.mu.Lock()
	f.reqs = nil
	f.mu.Unlock()
	ledProgFlush() // (the first run's progress still on its way to the stand cloud: it would land after prog is cleared)
	c.mu.Lock()
	prog = nil
	c.mu.Unlock()
	ledProg.mu.Lock()
	ledProg.last, ledProg.sent = map[string]M{}, map[string]time.Time{}
	ledProg.mu.Unlock()
	// the ledgers-only read (Connect Tally step 5, the cloud's "ledgers" wake)
	if err := newRun("ledgers", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	ids := f.ids()
	first := -1
	for i, id := range ids {
		if id == ledListID && first < 0 {
			first = i
		}
	}
	if f.n(ledIdsID) != 1 || first < 0 {
		t.Fatalf("the count: %v", ids)
	}
	for i, id := range ids {
		if id == ledIdsID && i > first {
			t.Fatal("the count asked after the read began")
		}
	}
	ledProgFlush()
	c.mu.Lock()
	ps := append([]M{}, prog...)
	c.mu.Unlock()
	if len(ps) < 2 {
		t.Fatalf("progress sent: %v", ps)
	}
	last := ps[len(ps)-1]
	if toInt(last["read"]) != 5000 || toInt(last["of"]) != 5000 || last["done"] != true || str(last["company_guid"]) != f.guid {
		t.Fatalf("the end: %v", last)
	}
	prev := 0
	for _, p := range ps {
		if toInt(p["of"]) != 5000 || toInt(p["read"]) < prev {
			t.Fatalf("progress %v (before %d)", p, prev)
		}
		prev = toInt(p["read"])
	}
	if b := ledProgressBeat(); len(b) != 1 || toInt(obj(b[0])["of"]) != 5000 {
		t.Fatalf("the beat: %v", b)
	}
}

// the count stopped at 2 s: the same id 2,000 MasterIDs a request; a chunk stopped too: no count this round, nothing shown
func TestR245LedgerCountChunkedWhenStopped(t *testing.T) {
	f := ledgerTally(t, 4500, "")
	noteCompanyGUID(zz, f.guid)
	if _, err := companyCheck(fin, zz, f.port); err != nil {
		t.Fatal(err)
	}
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == ledIdsID && !strings.Contains(body, "&lt;=") && strings.Contains(body, "$MasterID &gt; 0<") {
			return 2500 * time.Millisecond
		}
		return 0
	}
	f.mu.Unlock()
	ls := M{}
	ledCountFor(zz, f.port, ls, func() {}, nil, false)
	retryReset()
	resetEarlier()
	ledCountFor(zz, f.port, ls, func() {}, nil, false)
	if toInt(ls["of"]) != 4500 || !truthy(ls["countChunked"]) {
		t.Fatalf("chunked count: %v (%v)", ls, f.ids())
	}
	f.mu.Lock()
	var rs []string
	for i, id := range f.reqs {
		if id == ledIdsID {
			m := reMidRange.FindStringSubmatch(f.bodies[i])
			rs = append(rs, m[1]+"-"+m[2])
		}
	}
	f.mu.Unlock()
	for _, r := range rs[1:] {
		a, b, _ := strings.Cut(r, "-")
		if b != "" && toI64(b)-toI64(a) > 2000 {
			t.Fatalf("a chunk over 2,000: %v", rs)
		}
	}
}

// 2.4.5's state between tests (standBridge)
func r245Reset() {
	pullReset()
	ledProg.mu.Lock()
	ledProg.last, ledProg.sent = map[string]M{}, map[string]time.Time{}
	ledProg.mu.Unlock()
	iniSt.mu.Lock()
	iniSt.files, iniSt.seen, iniSt.rechecked = map[string]M{}, time.Time{}, time.Time{}
	iniSt.mu.Unlock()
	oldTest.mu.Lock()
	oldTest.last, oldTest.allowed = nil, map[string]bool{}
	oldTest.mu.Unlock()
}

// --- review 245 round 1
// R1-1: an answer with no list (paused in FinCom, done, a cloud without 98) leaves the day being read at once
func TestR245ReviewAnswerWithoutListStops(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250401", 900, "Sales", "Receipt", "Sales")
	applyPeriodDays(pullList("20250401"))
	if w := pullCurrent(); w == nil {
		t.Fatal("no day taken")
	}
	// R2: no list at all (the cloud could not work it out this time): nothing changes
	applyPeriodDays(M{"ok": true})
	pull.mu.Lock()
	n, w := len(pull.items), pull.work
	pull.mu.Unlock()
	if n != 1 || w == nil {
		t.Fatalf("an answer without periodDays dropped the day (%d days, work %v)", n, w != nil)
	}
	applyPeriodDays(M{"ok": true, "periodDays": []any{}})
	pull.mu.Lock()
	n, w = len(pull.items), pull.work
	pull.mu.Unlock()
	if n != 0 || w != nil {
		t.Fatalf("an empty list kept %d days (work %v)", n, w != nil)
	}
	n0 := f.n("")
	pullRun(t, 5)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("asked after the list went: %v", got)
	}
}

// R1-2: a type with "&", "<" or ">" is asked (escaped in the request); a type with a quote mark never
func TestR245ReviewTypeNamesWithAmpersand(t *testing.T) {
	if !pullTypeOK("Sales & Returns") || !pullTypeOK("Purchase <GST>") || pullTypeOK(`Sales "A"`) || pullTypeOK("") {
		t.Fatal("pullTypeOK")
	}
	x := dayHeadsTypeRequest(zz, "20250831", "Sales & Returns")
	if !strings.Contains(x, "$VoucherTypeName = &#34;Sales &amp; Returns&#34;") && !strings.Contains(x, "$VoucherTypeName = &quot;Sales &amp; Returns&quot;") {
		t.Fatalf("not escaped: %s", x)
	}
	// ROUND 103: the by-type form is no longer sent (dayHeadsExact refuses it): see TestR245DayHeadsOnlyListedDays
}

// R1-5: a day marked "upload" that FinCom did not take is told again (once a minute), never asked of Tally again
func TestR245ReviewUploadToldAgain(t *testing.T) {
	f, c, _ := pullBridge(t)
	fail := true
	var told []M
	c.mu.Lock()
	prev := c.other
	c.other = func(k string, b M) (int, M) {
		if k == "period_heads" && truthy(b["upload"]) {
			told = append(told, b)
			if fail {
				return 500, M{"ok": false}
			}
		}
		return prev(k, b)
	}
	c.mu.Unlock()
	pullDay(f, "20250402", 900, "Sales")
	applyPeriodDays(pullList("20250402"))
	w := pullCurrent()
	pullMarkUpload(w, "over2s", "Sales")
	pull.mu.Lock()
	n := len(pull.tell)
	pull.mu.Unlock()
	if n != 1 || len(told) != 1 {
		t.Fatalf("not kept to tell again: %d, told %d", n, len(told))
	}
	pullTellAgain() // within the minute: not told
	c.mu.Lock()
	fail = false
	c.mu.Unlock()
	at := nowFn().Add(61 * time.Second)
	nowFn = func() time.Time { return at }
	n0 := f.n("")
	pullTurn()
	for i := 0; i < 100 && pullTelling.Load(); i++ { // told in the background
		time.Sleep(20 * time.Millisecond)
	}
	time.Sleep(50 * time.Millisecond)
	pull.mu.Lock()
	n = len(pull.tell)
	pull.mu.Unlock()
	if n != 0 || len(told) != 2 {
		t.Fatalf("told again: %d left, told %d", n, len(told))
	}
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("asked of Tally: %v", got)
	}
}

// R1-15: FinCom's own reading (the marker) holds the day reads as every background read
func TestR245ReviewKeepHoldWaits(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250403", 900, "Sales")
	applyPeriodDays(pullList("20250403"))
	setFinComReading()
	t.Cleanup(func() { _ = os.Remove(sp("fincom-reading.txt")) })
	n0 := f.n("")
	pullRun(t, 5)
	if got := f.ids()[n0:]; len(got) != 0 {
		t.Fatalf("asked while FinCom reads: %v", got)
	}
	_ = os.Remove(sp("fincom-reading.txt"))
	pullRun(t, 5)
	if f.n(dayHeadsID) != 1 {
		t.Fatalf("not asked after: %v", f.ids())
	}
}

// R1-8/11/12: the count keeps the read's holds; nothing reached Tally: not given up; a poisoned company not counted
func TestR245ReviewCountHolds(t *testing.T) {
	f := ledgerTally(t, 3000, "")
	noteCompanyGUID(zz, f.guid)
	if _, err := companyCheck(fin, zz, f.port); err != nil {
		t.Fatal(err)
	}
	ls := M{}
	ledCountFor(zz, f.port, ls, func() {}, func() bool { return false }, false)
	if f.n(ledIdsID) != 0 || truthy(ls["countGaveUp"]) {
		t.Fatalf("out of budget: asked %d, gave up %v", f.n(ledIdsID), ls["countGaveUp"])
	}
	ledCountFor(zz, f.port, ls, func() {}, nil, true)
	if f.n(ledIdsID) != 0 || !truthy(ls["countGaveUp"]) {
		t.Fatalf("poisoned: asked %d, gave up %v", f.n(ledIdsID), ls["countGaveUp"])
	}
	ls = M{}
	ledCountFor(zz, f.port, ls, func() {}, nil, false)
	if toInt(ls["of"]) != 3000 {
		t.Fatalf("the count: %v", ls)
	}
}

// review 245 R2: a day finished is not asked again for 2 minutes though FinCom lists it again; the days to upload survive a
// restart (never asked of Tally again)
func TestR245ReviewDoneSpacedAndUploadKept(t *testing.T) {
	f, _, _ := pullBridge(t)
	pullDay(f, "20250404", 900, "Sales")
	applyPeriodDays(pullList("20250404"))
	pullRun(t, 10)
	n1 := f.n(dayHeadsID)
	applyPeriodDays(pullList("20250404"))
	pullRun(t, 10)
	if f.n(dayHeadsID) != n1 {
		t.Fatalf("asked again at once: %v", f.ids())
	}
	at := nowFn().Add(3 * time.Minute)
	nowFn = func() time.Time { return at }
	applyPeriodDays(pullList("20250404"))
	pullRun(t, 10)
	if f.n(dayHeadsID) != n1+1 {
		t.Fatalf("not asked after 2 minutes: %v", f.ids())
	}
	// upload kept on disk
	applyPeriodDays(pullList("20250405"))
	pullMarkUpload(pullCurrent(), "over2s", "")
	pullSaveNow()
	pull.mu.Lock()
	pull.upload, pull.tell = map[string]M{}, map[string]M{}
	pull.mu.Unlock()
	pullLoad()
	applyPeriodDays(pullList("20250405"))
	pull.mu.Lock()
	n := len(pull.items)
	pull.mu.Unlock()
	if n != 0 {
		t.Fatal("a day to upload asked again after a restart")
	}
}
