package main

// next-fix-tally-stable: Tally stability fixes from research_notes/Tally stabilisation (bridge-audit.md G1-G8, github.md
// A-D) and the owner's "masters read in full whenever Tally connects to a company" (E)

import (
	"context"
	"errors"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

func tsBridge(t *testing.T) *standTally {
	t.Helper()
	f := newStandTally(t)
	standBridge(t, f, "")
	forgetTallyOpen()
	t.Cleanup(forgetTallyOpen)
	return f
}

// a company kept in step here (its keep.json), as after its first read
func tsKept(t *testing.T, company string) {
	t.Helper()
	dir := syncFolder(company)
	_ = os.MkdirAll(dir, 0o755)
	if keepStateOf(company) == nil {
		saveKeepState(dir, M{"company": company, "from": "20260401", "next": "20260401", "phase": "live"})
	}
	if keepStateOf(company) == nil {
		t.Fatalf("no keep state for %s", company)
	}
}

// the port test's last result made older (its 5 s cache over), and the first failed test with it
func tsAgePort(port int, by time.Duration) {
	openMu.Lock()
	if v, ok := portSeen[port]; ok {
		portSeen[port] = [2]any{v[0].(time.Time).Add(-by), v[1]}
	}
	if f, ok := portFailAt[port]; ok {
		portFailAt[port] = f.Add(-by)
	}
	openMu.Unlock()
}

// G2: one failed port test of an open Tally is not "closed"; two failed tests at least 5 s apart are
func TestTallyStableG2PortDebounce(t *testing.T) {
	tsBridge(t)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	if !tallyPortOpen(port) {
		t.Fatal("listening: open")
	}
	ln.Close()
	tsAgePort(port, 6*time.Second)
	if !tallyPortOpen(port) {
		t.Fatal("one failed port test of an open Tally: still open")
	}
	// a second failed test 2 s after the first: still open
	openMu.Lock()
	portSeen[port] = [2]any{time.Now().Add(-6 * time.Second), true}
	portFailAt[port] = time.Now().Add(-2 * time.Second)
	openMu.Unlock()
	if !tallyPortOpen(port) {
		t.Fatal("a second failed test under 5 s after the first: still open")
	}
	tsAgePort(port, 6*time.Second)
	if tallyPortOpen(port) {
		t.Fatal("two failed tests 5 s apart: closed")
	}
	// never seen open: one failed test is closed at once (as before)
	forgetTallyOpen()
	if tallyPortOpen(port) {
		t.Fatal("never open: closed at once")
	}
}

// G2: a request in flight at the port, or one Tally is still on: open, no port test
func TestTallyStableG2InflightIsOpen(t *testing.T) {
	tsBridge(t)
	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	port := ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	if tallyPortOpen(port) {
		t.Fatal("nothing listening: closed")
	}
	setInflight(port, true)
	defer setInflight(port, false)
	tsAgePort(port, 6*time.Second)
	if !tallyPortOpen(port) {
		t.Fatal("a request in flight at the port: open")
	}
	setInflight(port, false)
	earlierMu.Lock()
	earlier[port] = &abandonSlot{id: "X", at: time.Now()}
	earlierMu.Unlock()
	defer resetEarlier()
	if !tallyPortOpen(port) {
		t.Fatal("a request Tally is still on: open")
	}
}

// G3: a Tally that opens again (closed -> open) owes no small check and has no "not answering since" mark: asked at once
func TestTallyStableG3ReopenClearsProbe(t *testing.T) {
	f, _ := r258Stand(t)
	_, _ = openCompaniesAsk(bgCompaniesTC(), true)
	shared := filepath.Join(syncDir(), "open-companies.json")
	held := sessionsFromFile(shared)
	for _, e := range held {
		if toInt(e["port"]) == f.port {
			e["ok"], e["companies"], e["tallyState"], e["reason"] = false, []any{}, "closed", "closed"
		}
	}
	_ = saveFile(shared, jsonText(held))
	coMu.Lock()
	coCache = nil
	coMu.Unlock()
	setProbeAfterTimeout(f.port)
	setTallyStuck(f.port)
	// the same Tally program closed -> open (only its port test failed): the owed check and the mark stay (review 3)
	_ = openCompaniesCached()
	if !needProbe(f.port) || readObjFile(stuckFile()) == nil {
		t.Fatal("a same-process closed -> open cleared the owed small check or the mark")
	}
	// the Tally program really gone in between: cleared
	_ = saveFile(shared, jsonText(held))
	coMu.Lock()
	coCache = nil
	coMu.Unlock()
	tallyStandInClosed = true
	forgetTallyOpen()
	_ = tallyState(f.port)
	tallyStandInClosed = false
	forgetTallyOpen()
	askAfreshAt.Store(0)
	n0 := f.n("TDSDeskCompanies")
	_ = openCompaniesCached()
	if needProbe(f.port) || readObjFile(stuckFile()) != nil {
		t.Fatalf("a Tally opened again still owes the small check (%v) or is 'not answering' (%v)", needProbe(f.port), readObjFile(stuckFile()))
	}
	if f.n("TDSDeskCompanies") != n0+1 {
		t.Fatalf("the company list not asked at once: %d", f.n("TDSDeskCompanies")-n0)
	}
}

// G4: one log line per open <-> closed change, with why
func TestTallyStableG4FlipLogged(t *testing.T) {
	f := tsBridge(t)
	_ = tallyState(f.port)
	tallyStandInClosed = true
	defer func() { tallyStandInClosed = false }()
	forgetTallyOpen()
	for i := 0; i < 3; i++ {
		_ = tallyState(f.port)
	}
	if n := logLines("open -> closed (the Tally program is not running)"); n != 1 {
		t.Fatalf("one line for the change: %d", n)
	}
	tallyStandInClosed = false
	forgetTallyOpen()
	_ = tallyState(f.port)
	_ = tallyState(f.port)
	if logLines("closed -> open") != 1 {
		t.Fatal("one line when it opens again")
	}
	noteFlip("cloud", true, "Tray: FinCom's cloud reachable again")
	noteFlip("cloud", false, "Tray: FinCom's cloud not reachable (internet or FinCom offline)")
	noteFlip("cloud", false, "Tray: FinCom's cloud not reachable (internet or FinCom offline)")
	if logLines("FinCom's cloud not reachable") != 1 {
		t.Fatal("the internet change said once")
	}
}

// G5: at a wake the open/closed cache goes; a small check owed from before the sleep (a Tally stuck on a message box
// overnight) stays owed (review of 39578c499, 1)
func TestTallyStableG5WakeClears(t *testing.T) {
	f := tsBridge(t)
	_ = tallyPortOpen(f.port)
	setProbeAfterTimeout(f.port)
	noteSleep(time.Now().Add(-time.Hour), time.Now())
	openMu.Lock()
	n := len(portSeen)
	openMu.Unlock()
	if n != 0 || !needProbe(f.port) {
		t.Fatalf("after a wake: port results %d (want 0), small check owed %v (want kept)", n, needProbe(f.port))
	}
}

// G5: a request that timed out across a sleep does not mark Tally not answering
func TestTallyStableG5TimeoutAcrossSleep(t *testing.T) {
	f := tsBridge(t)
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == "FinComCompany" {
			return 3 * time.Second
		}
		return 0
	}
	f.mu.Unlock()
	old := wallNow
	start := time.Now()
	wallNow = func() time.Time {
		if time.Since(start) > 300*time.Millisecond {
			return time.Now().Round(0).Add(time.Hour) // the computer slept an hour meanwhile
		}
		return time.Now().Round(0)
	}
	defer func() { wallNow = old }()
	_, err := invokeTallyNow(&TC{person: true}, f.port, companyCheckRequest("ZZ TEST"), 1)
	if !errors.Is(err, errTimeout) {
		t.Fatalf("a timeout: %v", err)
	}
	if needProbe(f.port) || readObjFile(stuckFile()) != nil {
		t.Fatal("a timeout across a sleep marked Tally not answering")
	}
	// the same without a sleep: marked as before
	wallNow = old
	time.Sleep(3 * time.Second)
	_, _ = invokeTallyNow(&TC{person: true}, f.port, companyCheckRequest("ZZ TEST"), 1)
	if !needProbe(f.port) || readObjFile(stuckFile()) == nil {
		t.Fatal("a plain timeout: the small check owed and the mark set, as before")
	}
}

// G1: the words of a posting waiting behind a request Tally is still on: what, and since when; the log's words
func TestTallyStableG1WaitWords(t *testing.T) {
	tsBridge(t)
	defer resetEarlier()
	if earlierWaitLine() != "" {
		t.Fatal("nothing held: no words")
	}
	at := time.Date(2027, 1, 2, 14, 5, 0, 0, time.Local)
	earlierMu.Lock()
	earlier[9000] = &abandonSlot{id: "FinComDayHeads", at: at}
	earlierMu.Unlock()
	if w := earlierWaitLine(); w != "Waiting for Tally to finish reading entries (since 14:05)" {
		t.Fatalf("words: %q", w)
	}
	// next-fix-wait-words: plain words for staff, never the request's id
	for id, want := range map[string]string{
		ledListID: "reading the ledger list", "TDSDeskLedgers": "reading the ledger list", ledChangesID: "reading the ledger list",
		"Day Book": "reading entries", "TDSDeskVchHeads": "reading entries", vchBatchID: "reading entries", vchObjectID: "reading entries",
		grpListID: "reading masters", natListID: "reading masters", vchTypesID: "reading masters", billOpenID: "reading masters",
		"TDSDeskCompanies": "checking the company", "FinComCompany": "checking the company", cnReportID: "checking the company",
		"Import": "an earlier posting", payrollImportID: "an earlier posting",
		"SomethingNew": "an earlier request", "": "an earlier request",
	} {
		if got := waitWhat(id); got != want {
			t.Errorf("%q: %q (want %q)", id, got, want)
		}
	}
	earlierMu.Lock()
	earlier[9000] = &abandonSlot{id: "Import", at: at}
	earlierMu.Unlock()
	if w := earlierWaitLine(); w != "Waiting for Tally to finish an earlier posting (since 14:05)" {
		t.Fatalf("words: %q", w)
	}
	if strings.Contains(giveWayWords, "stopped at once") {
		t.Fatal("the log still says the read stopped at once")
	}
}

// G6: a Tally reply over the cap is not read whole: a clear error
func TestTallyStableG6ReplyCap(t *testing.T) {
	f := tsBridge(t)
	old := tallyReplyMax
	tallyReplyMax = 1000
	defer func() { tallyReplyMax = old }()
	f.mu.Lock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		_, _ = w.Write([]byte("<ENVELOPE>" + strings.Repeat("x", 5000) + "</ENVELOPE>"))
		return true
	}
	f.mu.Unlock()
	_, err := tallyRaw(context.Background(), f.port, companiesRequest(), 2)
	if !errors.Is(err, errReplyTooBig) || !strings.Contains(err.Error(), "256 MB") {
		t.Fatalf("over the cap: %v", err)
	}
	tallyReplyMax = 1 << 20
	if _, err := tallyRaw(context.Background(), f.port, companiesRequest(), 2); err != nil {
		t.Fatalf("under the cap: %v", err)
	}
}

// G8: a posting in flight reads "busy" after 60 s (not 8 s, not its whole 120-300 s; review 4); a read after 8 s, as before
func TestTallyStableG8PostingNotBusy(t *testing.T) {
	tsBridge(t)
	const port = 4343
	busyMu.Lock()
	inflight[port] = time.Now().Add(-30 * time.Second)
	inflightPost[port] = 120
	busyMu.Unlock()
	defer setInflight(port, false)
	if b, _ := tallyBusy(port); b {
		t.Fatal("a posting 30 s in flight: not busy")
	}
	busyMu.Lock()
	inflight[port] = time.Now().Add(-70 * time.Second)
	busyMu.Unlock()
	if b, _ := tallyBusy(port); !b {
		t.Fatal("a posting 70 s in flight (a message box?): busy")
	}
	setInflight(port, false)
	busyMu.Lock()
	inflight[port] = time.Now().Add(-10 * time.Second)
	busyMu.Unlock()
	if b, _ := tallyBusy(port); !b {
		t.Fatal("a read 10 s in flight: busy, as before")
	}
}

// A: a request that timed out is never sent again at once: nothing more reaches Tally until the small check may go
// (a person's read, a background read, a FinCom request), and never two at Tally at once
func TestTallyStableNoRetryAfterTimeout(t *testing.T) {
	f := tsBridge(t)
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration {
		if id == "TDSDeskCompanies" {
			return 3 * time.Second
		}
		return 0
	}
	f.mu.Unlock()
	if _, err := invokeTally(&TC{person: true}, f.port, companiesRequest(), 1); err == nil {
		t.Fatal("a timeout")
	}
	n0 := f.n("")
	for _, tc := range []*TC{{person: true}, {copier: true, bg: true}, {}} {
		if _, err := invokeTally(tc, f.port, companiesRequest(), 1); err == nil {
			t.Fatalf("%+v: sent again after the timeout", tc)
		}
	}
	if f.n("") != n0 {
		t.Fatalf("sent again after a timeout: %v", f.ids()[n0:])
	}
	f.mu.Lock()
	mf := f.maxFlight
	f.mu.Unlock()
	if mf > 1 {
		t.Fatalf("%d requests at Tally at once", mf)
	}
}

// B: Tally's illegal control characters (&#4; and the raw byte) do not stop the XML read
func TestTallyStableControlChars(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "tests", "fixtures", "tally-control-chars.xml"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), "&#4;") || !strings.Contains(string(b), "\x04") {
		t.Fatal("the fixture lost its control characters")
	}
	var names []string
	for _, n := range xmlDoc(textFromBytes(b)).All("LEDGER") {
		names = append(names, strings.TrimSpace(n.One("NAME").InnerText()))
	}
	if strings.Join(names, "|") != "Cash|Bank A/c|Sales" {
		t.Fatalf("ledgers read: %q", names)
	}
}

// C: the not-answering state in plain words: look for a message box in Tally
func TestTallyStableNotRespondingWords(t *testing.T) {
	f := tsBridge(t)
	f.mu.Lock()
	f.slow = func(id, body string) time.Duration { return 3 * time.Second }
	f.mu.Unlock()
	_, _ = invokeTally(&TC{person: true}, f.port, companiesRequest(), 1)
	if logLines("Tally not responding — check the Tally window for an open message box") != 1 {
		t.Fatal("the log does not say to look for a message box")
	}
	got := trayTip(M{"version": "2.5.47", "tallyOpen": true, "cloudConnected": true, "online": true, "notAnsweringSince": "2026-10-02T12:28:00"})
	if !strings.HasSuffix(got, "Tally not responding — check the Tally window for an open message box") {
		t.Fatalf("tray: %q", got)
	}
}

// D: no fixed request the bridge builds has a shape known to freeze or stop Tally (github.md #8). The XML is never
// changed here: a shape found is reported to the owner and listed below with why it stays
var tallyHazardKnown = map[string]string{
	// FinComVoucherObject (fastvch.go): the owner-approved, measured one-voucher object export; reported 02-Jan-2027
	vchObjectID: "<TYPE>Object</TYPE> export",
	// keepListAboveRequest (keep.go): the recorder's source B, selfcheck, bankdate, quick2531 read, undated by design;
	// reported 02-Jan-2027
	"keepListAbove": "$AlterID filter without a date window",
}

func tallyHazards(x string) []string {
	var out []string
	if regexp.MustCompile(`(?i)<TYPE>\s*Object\s*</TYPE>`).MatchString(x) {
		out = append(out, "<TYPE>Object</TYPE> export")
	}
	for _, m := range regexp.MustCompile(`<(\w+)((?:\s+[\w.]+="[^"]*")*)\s+ACTION="Delete"`).FindAllStringSubmatch(x, -1) {
		if !regexp.MustCompile(`\b(NAME|REMOTEID|TAGVALUE)="[^"]+"`).MatchString(m[2]) {
			out = append(out, `empty ACTION="Delete" on `+m[1])
		}
	}
	if regexp.MustCompile(`(?i)\$AlterID`).MatchString(x) && !strings.Contains(x, "<SVFROMDATE") {
		out = append(out, "$AlterID filter without a date window")
	}
	return out
}

func TestTallyStableRequestHazards(t *testing.T) {
	if len(tallyHazards(`<TYPE>Object</TYPE><LEDGER NAME="" ACTION="Delete"></LEDGER>$AlterID &gt; 5`)) != 3 {
		t.Fatal("the scan misses a known shape")
	}
	samples := allowListSamples()
	samples["keepListAbove"] = keepListAboveRequest("SAMPLE CO", 5)
	samples["keepListDated"] = keepListRequest("SAMPLE CO", "20260401", "20260430", 5)
	for id, x := range samples {
		for _, h := range tallyHazards(x) {
			if tallyHazardKnown[id] == h {
				t.Logf("known, reported to the owner: %s: %s", id, h)
				continue
			}
			t.Errorf("%s: %s (do not change the XML here: report it to the owner)", id, h)
		}
	}
	// a deletion: built only with an identity, never an empty one
	f := tsBridge(t)
	n0 := f.n("")
	if m, err := removeTallyVoucher(f.port, "ZZ TEST", "", "", "Journal", "", ""); err != nil || m["ok"] != false {
		t.Fatalf("no identity: %v %v", m, err)
	}
	if f.n("") != n0 {
		t.Fatal("a deletion with no identity was sent")
	}
	_, _ = removeTallyVoucher(f.port, "ZZ TEST", "g-1", "7", "Journal", "20260410", "3")
	f.mu.Lock()
	bodies := append([]string{}, f.bodies...)
	f.mu.Unlock()
	for _, b := range bodies {
		if h := tallyHazards(b); len(h) > 0 {
			t.Errorf("a deletion sent: %v", h)
		}
	}
}

// E: Tally connecting to a company (first seen open, opened again, linked) queues a full masters round with ledSame
// bypassed, at most once per company an hour, never while a posting goes
func TestTallyStableConnectMasters(t *testing.T) {
	tsBridge(t)
	var got []runReq
	old := connStart
	connStart = func(r runReq) bool { got = append(got, r); return true }
	defer func() { connStart = old }()
	connReset()
	cloudLinksMu.Lock()
	cloudLinksHeld = map[string]bool{"ZZ TEST": true, "NEW CO": true}
	cloudLinksMu.Unlock()
	tsKept(t, "ZZ TEST") // kept here (a company never read is left to its first read: below)
	open := []M{{"port": 9000, "ok": true, "companies": []any{M{"name": "ZZ TEST"}}}}
	closed := []M{{"port": 9000, "ok": false, "companies": []any{}}}
	connNote(open, false)
	if len(got) != 1 || got[0].kind != "ledgers" || !got[0].short || len(got[0].only) != 1 || got[0].only[0] != "ZZ TEST" || !connForced("ZZ TEST") {
		t.Fatalf("connect: %+v forced %v", got, connForced("ZZ TEST"))
	}
	connNote(open, false) // still open: nothing more
	connNote(closed, false)
	connNote(open, false) // opened again within the hour: not forced again
	if len(got) != 1 {
		t.Fatalf("a second connect within 60 min: %d runs", len(got))
	}
	connMu.Lock() // the bridge started again (its memory gone, the file kept): not forced again within the hour
	connAt, connOpen, connLoaded = map[string]time.Time{}, map[string]bool{}, false
	connMu.Unlock()
	connNote(open, false)
	if len(got) != 1 {
		t.Fatal("a restart within 60 min forced the read again")
	}
	oldNow := nowFn
	nowFn = func() time.Time { return time.Now().Add(61 * time.Minute) }
	defer func() { nowFn = oldNow }()
	connNote(closed, false)
	importsInFlight.Add(1) // a posting going: it goes first, nothing queued (looked at again at the next list)
	connNote(open, false)
	if len(got) != 1 {
		t.Fatal("queued while a posting goes")
	}
	importsInFlight.Add(-1)
	connNote(open, false)
	if len(got) != 2 {
		t.Fatalf("after the posting, over an hour on: %d runs", len(got))
	}
	// a linked company never read on this computer: not this run (its first read stays wakeLedgers' "now" run)
	if mastersConnect("NEW CO", "linked in FinCom") || len(got) != 2 {
		t.Fatal("a never-read company queued a masters-only run")
	}
	// linked in FinCom: the same rule (within the hour now: not again)
	if mastersConnect("ZZ TEST", "linked in FinCom") {
		t.Fatal("linked again within the hour: forced again")
	}
}

// E: the guard read back from connect-masters.json after a restart keeps every company's entry (review 2)
func TestTallyStableConnectGuardFileKept(t *testing.T) {
	tsBridge(t)
	var got []runReq
	old := connStart
	connStart = func(r runReq) bool { got = append(got, r); return true }
	defer func() { connStart = old }()
	connReset()
	cloudLinksMu.Lock()
	cloudLinksHeld = map[string]bool{"ZZ TEST": true, "CO B": true}
	cloudLinksMu.Unlock()
	tsKept(t, "ZZ TEST")
	tsKept(t, "CO B")
	f := "2006-01-02T15:04:05"
	_ = saveFile(sp("connect-masters.json"), jsonText(M{companyKey("ZZ TEST"): time.Now().Add(-2 * time.Hour).Format(f), companyKey("CO B"): time.Now().Add(-10 * time.Minute).Format(f)}))
	connMu.Lock() // a restart: nothing in memory
	connAt, connOpen, connLoaded = map[string]time.Time{}, map[string]bool{}, false
	connMu.Unlock()
	if !mastersConnect("ZZ TEST", "Tally connected to the company") {
		t.Fatal("over an hour since the last: forced")
	}
	if str(readObjFile(sp("connect-masters.json"))[companyKey("CO B")]) == "" {
		t.Fatal("the other company's guard lost from the file")
	}
	if mastersConnect("CO B", "Tally connected to the company") || len(got) != 1 {
		t.Fatal("the other company forced again within its hour")
	}
}

// E: the forced round reads the masters although ALTMSTID has not moved; the next round follows ledSame again
func TestTallyStableConnectBypassesLedSame(t *testing.T) {
	f := ledgerTally(t, 30, `,"LedgerChunk":8,"LedgerSameDays":7`)
	connReset()
	dir := syncFolder(zz)
	st0 := readKeepState(dir)
	st0["guid"] = "co-guid-a"
	saveKeepState(dir, st0)
	setAltM(zz, 40)
	fullRound(t, f.port, "now", "r1")
	n := f.n(ledListID)
	connMu.Lock()
	connForce[companyKey(zz)] = true
	connMu.Unlock()
	fullRound(t, f.port, "now", "r2")
	if f.n(ledListID) == n {
		t.Fatal("a connect's round skipped the masters (ledSame)")
	}
	if connForced(zz) {
		t.Fatal("the force stays after the full read")
	}
	n = f.n(ledListID)
	fullRound(t, f.port, "now", "r3")
	if f.n(ledListID) != n {
		t.Fatal("after the forced round, ledSame rules again")
	}
}

// next-fix-connect-masters-only: a connect's run reads the masters in full and never the day book
func TestConnectMastersOnlyNoDayBook(t *testing.T) {
	f := ledgerTally(t, 30, `,"LedgerChunk":8,"LedgerSameDays":7`)
	setCfg("ReadDays", true)
	connReset()
	old := connStart
	connStart = func(r runReq) bool { return startKeepRun(r) }
	defer func() { connStart = old }()
	tsKept(t, zz)
	if !mastersConnect(zz, "Tally connected to the company") {
		t.Fatal("not queued")
	}
	for i := 0; i < 100 && f.n(ledListID) == 0; i++ {
		time.Sleep(100 * time.Millisecond)
	}
	waitIdle(t)
	if f.n(ledListID) == 0 || f.n(grpListID) == 0 {
		t.Fatalf("the masters not read: %v", f.ids())
	}
	for _, id := range []string{"Day Book", "TDSDeskVchHeads", dayHeadsID, vchBatchID, "TDSDeskKeepList", sliceID, vchObjectID} {
		if f.n(id) != 0 {
			t.Fatalf("a connect's run read the day book (%s): %v", id, f.ids())
		}
	}
}
