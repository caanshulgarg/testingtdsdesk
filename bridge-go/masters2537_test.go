// 2.5.37 (next-bridge-masters): Tally's masters read 100% automatically while the company is open in this user's own
// Tally (made-up companies only)
//
//	A. a read that ends with 0 ledgers is a failure (mastersFailed), never a complete round; ledAt not set
//	B. at most 3 automatic reads a company a day, 30 minutes apart, idle only, counted on disk; then one line for staff
//	C. masters are read only when the company check found the company ("not open in this Tally" otherwise, no failure)
//	D. FinComLedgerIds on every full read; only the ledgers the read missed read again by MasterID (bounded);
//	   Tally's count goes to FinCom as the round's tallyOf
//	E. the reason says which list was empty and the head of Tally's answer
//	F. a full refresh by day when the last full read is over 24 h old
package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// A, E: the group list given, the ledgers empty, nothing held: a failure with the list and the answer's head
func TestM2537ZeroLedgersIsFailure(t *testing.T) {
	c := newStandCloud(t)
	prog := mrProg(c)
	f := ledgerTally(t, 0, c.cfg())
	noteCompanyGUID(zz, f.guid)
	// the step goes on to the entries (one go): the failure is kept on the company, its why naming the list
	if err := newRun("now", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	why := str(obj(keepStateOf(zz)["mastersFail"])["why"])
	if !strings.HasPrefix(why, errNoMasters.Error()) || !strings.Contains(why, "ledger list") || !strings.Contains(why, "<ENVELOPE>") {
		t.Fatalf("0 ledgers: %q", why)
	}
	st := keepStateOf(zz)
	if str(st["ledAt"]) != "" || obj(st["mastersFail"]) == nil {
		t.Fatalf("a round of 0 ledgers taken as read: ledAt %v, mastersFail %v", st["ledAt"], st["mastersFail"])
	}
	dir := syncFolder(zz)
	if exists(ledOutFile(dir)) || mastersHeld(dir, st) {
		t.Fatal("0 ledgers sent to FinCom as a complete round")
	}
	ps := mrProgs(c, prog)
	if p := ps[len(ps)-1]; p["done"] != true || toInt(p["read"]) != 0 || !strings.Contains(str(p["why"]), "ledger list") {
		t.Fatalf("the end: %v", ps)
	}
	// a bridge before 2.5.37 left ledAt set over an empty list (bug A): that is not masters held
	st["ledAt"] = nowS()
	saveLedList(dir, map[string]ledRow{})
	if mastersHeld(dir, st) {
		t.Fatal("an empty list held counts as masters held")
	}
}

// E: no group at all: the reason names the group list and Tally's answer
func TestM2537NoGroupsReason(t *testing.T) {
	c := newStandCloud(t)
	f := ledgerTally(t, 5, c.cfg())
	noteCompanyGUID(zz, f.guid)
	f.mu.Lock()
	f.grp = [][2]string{}
	f.mu.Unlock()
	_ = newRun("now", "r1").step(zz, f.port, "")
	why := str(obj(keepStateOf(zz)["mastersFail"])["why"])
	if !strings.HasPrefix(why, errNoMasters.Error()) || !strings.Contains(why, "group list") || !strings.Contains(why, "<ENVELOPE>") {
		t.Fatalf("no groups: %q", why)
	}
	if f.n(ledListID) != 0 {
		t.Fatal("ledgers read after no group")
	}
}

// B: at most 3 automatic reads a day, 30 minutes apart; the count survives a restart; then one plain line for staff
func TestM2537RetryBoundedAndKeptOnDisk(t *testing.T) {
	_, f := mrSetup(t)
	var asked []runReq
	mrStart = func(r runReq) bool { // (the run's own count: keepRun.mastersAutoGate)
		asked = append(asked, r)
		(&keepRun{kind: r.kind, short: r.short, told: map[string]bool{}}).mastersAutoGate(zz)
		return true
	}
	f.mu.Lock()
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id == ledListID {
			_, _ = w.Write([]byte("<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>"))
			return true
		}
		return false
	}
	f.mu.Unlock()
	nowWas := nowFn
	t.Cleanup(func() { nowFn = nowWas })
	// the day after the real clock's (the failed read below is timed by the real clock, before day): a fixed date here
	// failed once the real date passed it
	tm := time.Now().AddDate(0, 0, 1)
	day := time.Date(tm.Year(), tm.Month(), tm.Day(), 9, 0, 0, 0, time.Local)
	nowFn = func() time.Time { return day }
	// the failed read (its time on the real clock, before day)
	if _ = newRun("now", "r0").step(zz, f.port, ""); obj(keepStateOf(zz)["mastersFail"]) == nil {
		t.Fatal("the failed read not kept")
	}
	keepReleaseLeases()
	at := day
	for i := 1; i <= 3; i++ {
		nowFn = func() time.Time { return at.Add(29 * time.Minute) }
		if i > 1 && mastersRetryAfterLightCheck(zz, f.port) {
			t.Fatalf("try %d: asked 29 minutes after the last", i)
		}
		at = at.Add(31 * time.Minute)
		nowFn = func() time.Time { return at }
		if !mastersRetryAfterLightCheck(zz, f.port) || len(asked) != i {
			t.Fatalf("try %d not asked: %q", i, mastersRetryWhyNot(zz, f.port))
		}
	}
	// a restart: nothing in memory, the day's count on disk
	mrMu.Lock()
	mrTold, mrAt = map[string]string{}, map[string]time.Time{}
	mrMu.Unlock()
	for h := 1; h <= 10; h++ {
		nowFn = func() time.Time { return at.Add(time.Duration(h) * time.Hour) }
		if mastersRetryAfterLightCheck(zz, f.port) {
			t.Fatalf("a 4th read the same day (%d h on)", h)
		}
	}
	if len(asked) != 3 {
		t.Fatalf("reads started: %d", len(asked))
	}
	why := str(obj(keepStateOf(zz)["trouble"])["why"])
	if !strings.HasPrefix(why, "Tally gave no ledgers for "+zz+" on this computer (groups came, ledgers empty).") || strings.Contains(why, computerName()) || !strings.Contains(why, "Update from Tally") {
		t.Fatalf("the line for staff: %q", why)
	}
	// the next day: tried again
	nowFn = func() time.Time { return day.AddDate(0, 0, 1) }
	if !mastersRetryAfterLightCheck(zz, f.port) || len(asked) != 4 {
		t.Fatalf("not tried the next day: %q", mastersRetryWhyNot(zz, f.port))
	}
	// typing in Tally or a posting: never
	nowFn = func() time.Time { return day.AddDate(0, 0, 2) }
	typing := keepTypingFn
	keepTypingFn = func() bool { return true }
	t.Cleanup(func() { keepTypingFn = typing })
	if mastersRetryAfterLightCheck(zz, f.port) {
		t.Fatal("asked while someone types")
	}
}

// D: only the ledgers Tally lists that the read missed, by MasterID; at most 10 requests; never past the run's budget
func TestM2537FollowUpPreciseAndBounded(t *testing.T) {
	c := newStandCloud(t)
	f := ledgerTally(t, 300, c.cfg())
	noteCompanyGUID(zz, f.guid)
	if err := newRun("now", "r0").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	keepReleaseLeases()
	bf, err := booksFromForRead(fin, zz)
	if err != nil {
		t.Fatal(err)
	}
	dir := syncFolder(zz)
	all := loadLedList(dir)
	var ids strings.Builder
	for _, r := range all {
		fmt.Fprintf(&ids, "<LEDGER><MASTERID>%d</MASTERID></LEDGER>", r.mid)
	}
	ledIdsNote(zz, "rf", "<ENVELOPE>"+ids.String()+"</ENVELOPE>")
	without := func(mids ...int64) map[string]ledRow {
		m := map[string]ledRow{}
		drop := map[int64]bool{}
		for _, x := range mids {
			drop[x] = true
		}
		for g, r := range all {
			if !drop[r.mid] {
				m[g] = r
			}
		}
		return m
	}
	ls := M{"round": "rf"}
	k := newRun("now", "rf")
	// three missing, two of them together: 2 requests, all three back
	before := f.n(ledListID)
	read := without(7, 8, 150)
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{}, ls, read, nil); n != 2 || len(read) != 300 || f.n(ledListID)-before != 2 {
		t.Fatalf("precise: %d requests, %d read", n, len(read))
	}
	// 15 apart: 10 requests at most (the run's limit), the rest left
	var spread []int64
	for i := int64(1); i <= 15; i++ {
		spread = append(spread, i*10)
	}
	read = without(spread...)
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{}, ls, read, nil); n != ledFollowMaxReqs || len(read) != 300-5 {
		t.Fatalf("bounded: %d requests, %d read", n, len(read))
	}
	// the run's budget spent: nothing asked
	before = f.n(ledListID)
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{}, ls, without(5), func() bool { return false }); n != 0 || f.n(ledListID) != before {
		t.Fatal("asked past the run's budget")
	}
	// more than 200 missing: never a whole-list re-read
	var many []int64
	for i := int64(1); i <= 250; i++ {
		many = append(many, i)
	}
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{}, ls, without(many...), nil); n != 0 {
		t.Fatalf("a mass re-read: %d requests", n)
	}
	// a ledger known to hang Tally: never asked again here
	before = f.n(ledListID)
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{"ledPoison": []any{[]any{42, "", "x"}}}, ls, without(42), nil); n != 0 || f.n(ledListID) != before {
		t.Fatal("a hanging ledger asked again")
	}
	// another round's MasterIDs: nothing
	if n := k.ledFollowUp(zz, bf, f.port, dir, M{}, M{"round": "other"}, without(9), nil); n != 0 {
		t.Fatal("followed up on another round's count")
	}
}

// C: Tally does not list the company: nothing of its masters is asked, no masters failure, "not open in this Tally"
func TestM2537NotListedNoMastersRead(t *testing.T) {
	c := newStandCloud(t)
	f := ledgerTally(t, 5, c.cfg())
	noteCompanyGUID(zz, f.guid)
	f.mu.Lock()
	f.coName = "ANOTHER CO"
	f.mu.Unlock()
	k := newRun("now", "r1")
	k.full = map[string]bool{}
	if err := k.step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	if f.n(grpListID) != 0 || f.n(ledListID) != 0 || f.n(ledIdsID) != 0 {
		t.Fatalf("masters asked of a Tally that does not list the company: %v", f.ids())
	}
	st := keepStateOf(zz)
	if st["mastersFail"] != nil || k.full[zz] {
		t.Fatalf("counted: %v %v", st["mastersFail"], k.full)
	}
	if !strings.Contains(str(obj(st["trouble"])["why"]), "not open in this Tally") {
		t.Fatalf("trouble: %v", st["trouble"])
	}
	// listed again: read in full
	f.mu.Lock()
	f.coName = ""
	f.mu.Unlock()
	if err := newRun("now", "r2").step(zz, f.port, ""); err != nil || len(loadLedList(syncFolder(zz))) != 5 {
		t.Fatalf("read once listed: %v", err)
	}
}

// D: the count on every full read (Update now too), sent with the round's end as tallyOf
func TestM2537CountEveryRead(t *testing.T) {
	c := newStandCloud(t)
	prog := mrProg(c)
	f := ledgerTally(t, 7, c.cfg())
	noteCompanyGUID(zz, f.guid)
	if err := newRun("now", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	if f.n(ledIdsID) != 1 {
		t.Fatalf("Update now: the count asked %d times", f.n(ledIdsID))
	}
	ps := mrProgs(c, prog)
	if p := ps[len(ps)-1]; p["done"] != true || toInt(p["read"]) != 7 || toInt(p["of"]) != 7 || toInt(p["tallyOf"]) != 7 {
		t.Fatalf("the end: %v", p)
	}
	// a round whose count is not known says no tallyOf
	ledProgressSay(zz, "rx", 3, 0, true, "", 0)
	ps = mrProgs(c, prog)
	if p := ps[len(ps)-1]; p["tallyOf"] != nil || toInt(p["of"]) != 3 {
		t.Fatalf("no count: %v", p)
	}
	// Tally lists more than were read: of stays Tally's count
	ledProgressSay(zz, "ry", 3, 9, true, "", 9)
	ps = mrProgs(c, prog)
	if p := ps[len(ps)-1]; toInt(p["of"]) != 9 || toInt(p["tallyOf"]) != 9 {
		t.Fatalf("Tally's count kept: %v", p)
	}
}

// F: no failure, read in full over 24 h ago, by day: a full read once more; not under 24 h, not at night
func TestM2537DayRefresh(t *testing.T) {
	_, f := mrSetup(t)
	var asked []runReq
	mrStart = func(r runReq) bool { asked = append(asked, r); return true }
	if err := newRun("now", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	keepReleaseLeases()
	nowWas := nowFn
	t.Cleanup(func() { nowFn = nowWas })
	noon := time.Now()
	noon = time.Date(noon.Year(), noon.Month(), noon.Day(), 12, 0, 0, 0, time.Local).AddDate(0, 0, 7)
	for noon.Weekday() == time.Sunday || noon.Weekday() == time.Saturday {
		noon = noon.AddDate(0, 0, 1)
	}
	nowFn = func() time.Time { return noon }
	st := keepStateOf(zz)
	dir := syncFolder(zz)
	st["ledAt"] = noon.Add(-23 * time.Hour).Format(time.RFC3339)
	saveKeepState(dir, st)
	if why := mastersRetryWhyNot(zz, f.port); why == "" {
		t.Fatal("a full read asked under 24 h after the last")
	}
	st["ledAt"] = noon.Add(-25 * time.Hour).Format(time.RFC3339)
	saveKeepState(dir, st)
	if in, _ := nightWindow(noon); in {
		t.Skip("noon is in the night's window in this configuration")
	}
	if !mastersRetryAfterLightCheck(zz, f.port) || len(asked) != 1 || asked[0].kind != "now" || !asked[0].short {
		t.Fatalf("no refresh after 24 h: %q %v", mastersRetryWhyNot(zz, f.port), asked)
	}
	// typing in Tally: not now (the next day, so the count and spacing allow it)
	nowFn = func() time.Time { return noon.AddDate(0, 0, 1) }
	typing := keepTypingFn
	keepTypingFn = func() bool { return true }
	t.Cleanup(func() { keepTypingFn = typing })
	if mastersRetryAfterLightCheck(zz, f.port) {
		t.Fatal("refreshed while someone types")
	}
}

// review B1: no reason the bridge sends names this computer
func TestM2537NoComputerNameSent(t *testing.T) {
	for _, why := range []string{
		mastersStopWords("ZZ CO", "Tally gave no masters for this company: the ledger list came back empty (Tally's answer: <ENVELOPE></ENVELOPE>)"),
		mastersStopWords("ZZ CO", "Tally gave no masters for this company: the group list came back empty (Tally's answer: none)"),
		mastersStopWords("ZZ CO", "Tally answered with an error for the group list: Could not set 'SVCurrentCompany'"),
		notOpenHereWords, mastersFreshWords, ledEmptyErr("ZZ CO").Error(),
	} {
		if n := computerName(); n != "" && strings.Contains(strings.ToLower(why), strings.ToLower(n)) {
			t.Fatalf("the computer's name in a reason sent: %q", why)
		}
	}
}

// review B2: an empty answer on a company that holds a ledger known to hang Tally fails; nothing is said gone
func TestM2537EmptyWithHeldPoisonFails(t *testing.T) {
	c := newStandCloud(t)
	f := ledgerTally(t, 20, c.cfg())
	noteCompanyGUID(zz, f.guid)
	if err := newRun("now", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	keepReleaseLeases()
	dir := syncFolder(zz)
	st := keepStateOf(zz)
	addPoisonWhy(dir, st, 7, "Party 00007", ledSlowWhy())
	ledAt := str(st["ledAt"])
	saveKeepState(dir, st)
	list := readText(ledListFile(dir))
	out := readText(ledOutFile(dir))
	f.mu.Lock()
	f.led = nil
	f.mu.Unlock()
	if err := newRun("now", "r2").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	st = keepStateOf(zz)
	if obj(st["mastersFail"]) == nil || str(st["ledAt"]) != ledAt || readText(ledListFile(dir)) != list || readText(ledOutFile(dir)) != out {
		t.Fatalf("an empty answer with a held slow ledger taken as a round: fail %v, ledAt %v -> %v", st["mastersFail"], ledAt, st["ledAt"])
	}
}

// review C: the day's automatic reads used up after a failure: no wake and no automatic run reads the masters; a
// person's Update from Tally does
func TestM2537WakesCountAgainstTheDay(t *testing.T) {
	_, f := mrSetup(t)
	f.mu.Lock()
	f.grp = [][2]string{}
	f.mu.Unlock()
	_ = newRun("now", "r0").step(zz, f.port, "") // a person's read: it fails (no group)
	keepReleaseLeases()
	if obj(keepStateOf(zz)["mastersFail"]) == nil {
		t.Fatal("no failure kept")
	}
	for i := 0; i < mastersAutoDayMax(); i++ {
		k := newRun("ledgers", "w"+string(rune('a'+i)))
		_ = k.step(zz, f.port, "")
		keepReleaseLeases()
	}
	if n, _ := mastersAutoToday(zz); n != mastersAutoDayMax() {
		t.Fatalf("the wakes' reads not counted: %d", n)
	}
	before := f.n(grpListID)
	for i := 0; i < 5; i++ {
		if r := wakeLedgers(zz, "the ledger chooser opened in FinCom", false); r["started"] == true || !isMastersStop(str(r["why"])) {
			t.Fatalf("a wake after the day's tries: %v", r)
		}
	}
	for _, k := range []*keepRun{newRun("ledgers", "w9"), newRun("nightly", "n9"), {tc: &TC{copier: true}, kind: "now", short: true, told: map[string]bool{}, id: "s9", alter: map[string]int64{}}} {
		_ = k.step(zz, f.port, "")
		keepReleaseLeases()
	}
	if f.n(grpListID) != before {
		t.Fatalf("masters asked by itself after the day's tries: %d", f.n(grpListID)-before)
	}
	_ = newRun("now", "p1").step(zz, f.port, "") // a person's Update from Tally
	if f.n(grpListID) != before+1 {
		t.Fatal("a person's Update from Tally did not read the masters")
	}
}
