package main

// bridge 2.5.33 (next-handover; the owner's "Yes" of 17-Dec-2026 to "Should another computer of the firm be allowed to post
// those 879 entries when it has the same Tally company open?"): a posting stuck on the computer that took it is taken over
// by this bridge only with the same company (GUID) and the same books, proven in its own Tally by FinCom's mark; then only
// what FinCom names goes, each entry looked for in Tally first. Written before handover2533.go. Made-up names only.
import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const r2533Job = "job-ho-000001"

// a stand Tally with what the first computer posted (h1 on d1, h9 on d2), a stand FinCom that keeps the company's lease, or
// (noLease) keeps none (review of 8880c3ee6, B1: every test runs both ways; a posting taken over looks for the entries
// still to send in Tally again before every part either way)
func r2533Stand(t *testing.T, extra string, noLease bool) (*standTally, *standCloud, string, string, *tVch, *tVch) {
	t.Helper()
	f := newStandTally(t)
	c := newStandCloud(t)
	c.noLease = noLease
	standBridge(t, f, `,"PostWaitMs":200,"PostPaceOff":true`+extra+c.cfg())
	cpMu.Lock()
	cloudPosts = nil
	cpMu.Unlock()
	t.Cleanup(func() { postOKOffline.Range(func(k, _ any) bool { postOKOffline.Delete(k); return true }) })
	d1, d2 := tallyDate(time.Now().AddDate(0, 0, -2)), tallyDate(time.Now().AddDate(0, 0, -1))
	f.mu.Lock()
	h1 := f.add(d1, fgParty, "H-1", "TDSDesk:h1 | posted from the first computer", "-1.00")
	h9 := f.add(d2, fgParty, "H-9", "TDSDesk:h9 | posted from the first computer", "-9.00")
	f.mu.Unlock()
	return f, c, d1, d2, h1, h9
}

// the posting as FinCom holds it: h1 and h9 posted by the first computer, h2 parked there, h5 accepted there (not
// confirmed), h6 needing review there; h3, h4, h7 never sent by it (h4 is in Tally already: the first computer sent it
// before it went off, without telling FinCom)
func r2533Vouchers(d1, d2 string) []any {
	o := []any{}
	for _, x := range [][2]string{{"h1", d1}, {"h9", d2}, {"h2", d1}, {"h5", d1}, {"h6", d2}, {"h3", d1}, {"h4", d2}, {"h7", d2}} {
		o = append(o, M{"id": x[0], "xml": finVoucher(x[0], fgParty, "H-"+x[0][1:], x[1], "1.00")})
	}
	return o
}
func r2533Keep() []any {
	return []any{
		M{"id": "h3", "ok": false, "state": "notfound", "message": "Not in Tally (released by the owner to go again; made up)"}, // (sent again: never held back by it)
		M{"id": "h1", "ok": true, "byReply": true, "state": "posted", "vchId": "1"},
		M{"id": "h9", "ok": true, "byReply": true, "state": "posted"},
		M{"id": "h2", "ok": false, "accepted": true, "parked": true, "needsReview": true, "message": "Tally holds it in its Import Exceptions (made up)"},
		M{"id": "h5", "ok": false, "accepted": true, "outcomeUnknown": true, "state": "unknown"},
		M{"id": "h6", "ok": false, "accepted": true, "needsReview": true},
	}
}
func r2533Ask(guid, d1, d2 string, h1, h9 *tVch) M {
	return M{"id": r2533Job, "company": zz, "guid": guid, "proof": M{"dates": []any{d2, d1},
		"present": []any{M{"id": "h9", "date": d2, "tag": "TDSDesk:h9", "guid": h9.guid}, M{"id": "h1", "date": d1, "tag": "TDSDesk:h1", "masterId": h1.master}}, "absent": []any{}}}
}

// FinCom's answer to handover_take as the cloud gives it once it judged the same books (the stand: whatever it is sent)
func r2533Moved(d1, d2 string) func(b M) M {
	return func(b M) M {
		return M{"ok": true, "job": M{"id": r2533Job, "company": zz, "guid": "co-guid-1", "payload": M{"vouchers": r2533Vouchers(d1, d2)}, "released": []any{},
			"handover": M{"send": []any{"h3", "h4", "h7"}, "keep": r2533Keep()}}}
	}
}

// each test with leases on (the cloud keeps the company's lease) and with none
func r2533Both(t *testing.T, body func(t *testing.T, noLease bool)) {
	for _, nl := range []bool{false, true} {
		name := "leases on"
		if nl {
			name = "no lease"
		}
		t.Run(name, func(t *testing.T) { body(t, nl) })
	}
}

func r2533NoJob(t *testing.T) {
	t.Helper()
	dir, _ := jobDir(r2533Job)
	if _, err := os.Stat(filepath.Join(dir, "progress.json")); err == nil {
		t.Fatal("a job was started on this computer")
	}
}

// the same GUID, the same books: taken over; only the entries the first computer never sent go, an entry already in Tally
// (its mark found) is not sent again; parked, accepted and needing review on the first computer: never sent
func TestR2533SameBooksHandedOver(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		f, c, d1, d2, h1, h9 := r2533Stand(t, "", noLease)
		f.mu.Lock()
		f.add(d2, fgParty, "H-4", "TDSDesk:h4 | sent by the first computer before it went off", "-1.00")
		f.mu.Unlock()
		c.mu.Lock()
		c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
		c.handoverReply = r2533Moved(d1, d2)
		c.mu.Unlock()
		n0 := f.n(tagCheckID)
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		p := waitJob(t, r2533Job)
		c.mu.Lock()
		takes := append([]M{}, c.handoverTakes...)
		c.mu.Unlock()
		if len(takes) != 1 || takes[0]["same"] != true || len(arr(takes[0]["found"])) != 2 || len(strs(takes[0]["looked"])) != 2 {
			t.Fatalf("FinCom told what was found: %v", takes)
		}
		for _, x := range arr(takes[0]["found"]) {
			if o := obj(x); (str(o["id"]) == "h1" && midDigits(str(o["masterId"])) != h1.master) || (str(o["id"]) == "h9" && str(o["guid"]) != h9.guid) {
				t.Fatalf("found as Tally has it: %v", o)
			}
		}
		for tag, want := range map[string]int{"TDSDesk:h3": 1, "TDSDesk:h7": 1, "TDSDesk:h4": 1, "TDSDesk:h1": 1, "TDSDesk:h9": 1, "TDSDesk:h2": 0, "TDSDesk:h5": 0, "TDSDesk:h6": 0} {
			if got := f.tagged(tag); got != want {
				t.Fatalf("%s: %d in Tally, want %d", tag, got, want)
			}
		}
		rs := r15Results(p)
		if r := rs["h4"]; r["already"] != true || r["sameId"] != true {
			t.Fatalf("h4 (its mark in Tally): not sent, said so: %v", r)
		}
		if r := rs["h2"]; r["parked"] != true || r["ok"] == true {
			t.Fatalf("h2, parked on the first computer: its result kept as it was: %v", r)
		}
		if r := rs["h1"]; r["ok"] != true || str(r["vchId"]) != "1" {
			t.Fatalf("h1, posted by the first computer: its result kept: %v", r)
		}
		if str(p["status"]) != "done" {
			t.Fatalf("the posting: %v %q", p["status"], p["message"])
		}
		// one FinComTag a date: the proof's two dates, then the entries to send (their two dates), one request at a time
		if n := f.n(tagCheckID) - n0; n < 4 {
			t.Fatalf("looks in Tally: %d", n)
		}
		f.mu.Lock()
		mx := f.maxFlight
		f.mu.Unlock()
		if mx > 1 {
			t.Fatalf("%d requests at Tally at once", mx)
		}
	})
}

// the same name, another GUID (another company called so): never taken over; nothing is looked for in Tally, FinCom is
// told it was refused here
func TestR2533SameNameOtherGUIDRefused(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		f, c, d1, d2, h1, h9 := r2533Stand(t, "", noLease)
		c.mu.Lock()
		c.handoverAsk = r2533Ask("co-guid-9", d1, d2, h1, h9)
		c.handoverReply = r2533Moved(d1, d2)
		c.mu.Unlock()
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		if f.n("Import") != 0 || f.n(tagCheckID) != 0 {
			t.Fatalf("another GUID: %d imports, %d looks", f.n("Import"), f.n(tagCheckID))
		}
		// (review of 8880c3ee6, M1) its own refusal is told to FinCom (kept on the posting there: not offered again)
		c.mu.Lock()
		takes := append([]M{}, c.handoverTakes...)
		c.mu.Unlock()
		if len(takes) != 1 || takes[0]["same"] != false || takes[0]["local"] != true || takes[0]["found"] != nil {
			t.Fatalf("FinCom told of the refusal, nothing found sent: %v", takes)
		}
		r2533NoJob(t)
	})
}

// the same GUID, another set of books (a copy): the entries the first computer posted are not here as it posted them
// (missing, or another master id), or an entry deleted there is still here: never taken over, whatever FinCom answers
func TestR2533SameGUIDOtherBooksRefused(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		for _, how := range []string{"missing", "other id", "older copy"} {
			t.Run(how, func(t *testing.T) {
				f, c, d1, d2, h1, h9 := r2533Stand(t, "", noLease)
				ask := r2533Ask("co-guid-1", d1, d2, h1, h9)
				switch how {
				case "missing":
					f.mu.Lock()
					h9.narr = "made up, no mark"
					f.mu.Unlock()
				case "other id":
					obj(arr(obj(ask["proof"])["present"])[1])["masterId"] = "99999"
				case "older copy":
					f.mu.Lock()
					f.add(d1, fgParty, "H-8", "TDSDesk:h8 | deleted in Tally on the first computer", "-8.00")
					f.mu.Unlock()
					obj(ask["proof"])["absent"] = []any{M{"id": "h8", "date": d1, "tag": "TDSDesk:h8"}}
				}
				c.mu.Lock()
				c.handoverAsk = ask
				c.handoverReply = r2533Moved(d1, d2) // (even a FinCom that said yes: this bridge's own judgement holds)
				c.mu.Unlock()
				cloudPostTake()
				time.Sleep(300 * time.Millisecond)
				c.mu.Lock()
				takes := append([]M{}, c.handoverTakes...)
				c.mu.Unlock()
				if len(takes) != 1 || takes[0]["same"] != false {
					t.Fatalf("FinCom told (it says so on the posting): %v", takes)
				}
				if f.n("Import") != 0 {
					t.Fatalf("%d imports into another set of books", f.n("Import"))
				}
				r2533NoJob(t)
			})
		}
	})
}

// an entry the first computer posted, had accepted, parked or that needs review is never sent: only the entries FinCom
// names (send) go; every other entry keeps the first computer's result as it was
func TestR2533AcceptedParkedNotSent(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		f, c, d1, d2, h1, h9 := r2533Stand(t, "", noLease)
		c.mu.Lock()
		c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
		c.handoverReply = func(b M) M {
			return M{"ok": true, "job": M{"id": r2533Job, "company": zz, "guid": "co-guid-1", "payload": M{"vouchers": r2533Vouchers(d1, d2)}, "released": []any{},
				"handover": M{"send": []any{"h7"}, "keep": r2533Keep()}}}
		}
		c.mu.Unlock()
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		p := waitJob(t, r2533Job)
		for _, id := range []string{"h2", "h5", "h6", "h3", "h4"} {
			if f.tagged("TDSDesk:"+id) != 0 {
				t.Fatalf("%s sent: only what FinCom names goes", id)
			}
		}
		if f.tagged("TDSDesk:h7") != 1 {
			t.Fatalf("h7 not sent: %v", p["results"])
		}
		rs := r15Results(p)
		if rs["h5"]["accepted"] != true || rs["h6"]["needsReview"] != true || rs["h2"]["parked"] != true {
			t.Fatalf("the first computer's results kept as they were: %v", p["results"])
		}
	})
}

// the first computer comes back mid-way and posts an entry of the posting (sent while FinCom could not be reached): the
// next part looks for it first, so it is not sent twice; and the first computer's own copy, asked before each part, is
// told the posting moved and sends nothing
func TestR2533FirstComputerBackNoDoubleSend(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		f, c, d1, d2, h1, h9 := r2533Stand(t, `,"PostBatchBills":1`, noLease)
		var mu sync.Mutex
		asked := 0
		c.mu.Lock()
		c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
		c.handoverReply = r2533Moved(d1, d2)
		c.other = func(k string, b M) (int, M) {
			if k == "post_ok" {
				mu.Lock()
				asked++
				first := asked == 1
				mu.Unlock()
				if first { // before the first part goes: the first computer, back, posts h7 into the same books
					f.mu.Lock()
					f.add(d2, fgParty, "H-7", "TDSDesk:h7 | posted by the first computer, back", "-1.00")
					f.mu.Unlock()
				}
				return 200, M{"ok": true, "post": true}
			}
			return 200, M{"ok": true}
		}
		c.mu.Unlock()
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		p := waitJob(t, r2533Job)
		if f.tagged("TDSDesk:h7") != 1 || f.tagged("TDSDesk:h3") != 1 {
			t.Fatalf("h7 %d, h3 %d in Tally (%v)", f.tagged("TDSDesk:h7"), f.tagged("TDSDesk:h3"), p["results"])
		}
		if r := r15Results(p)["h7"]; r["already"] != true {
			t.Fatalf("h7: %v", r)
		}
		// the first computer's own copy of the posting (2.5.15 and later ask FinCom before each part): FinCom answers it moved
		f2 := newStandTally(t)
		c2 := newStandCloud(t)
		standBridge(t, f2, `,"PostWaitMs":200,"PostPaceOff":true`+c2.cfg())
		cpMu.Lock()
		cloudPosts = nil
		cpMu.Unlock()
		c2.mu.Lock()
		c2.other = func(k string, b M) (int, M) {
			if k == "post_ok" {
				return 200, M{"ok": true, "post": false, "stop": "gone", "error": "This posting moved to another computer of the firm; nothing more is sent from this one."}
			}
			return 200, M{"ok": true}
		}
		c2.takeJobs = []M{{"id": "job-ho-000002", "company": zz, "payload": M{"vouchers": []any{M{"id": "h3", "xml": finVoucher("h3", fgParty, "H-3", d1, "1.00")}}}}}
		c2.mu.Unlock()
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		if p2 := r2515JobEnd(t, "job-ho-000002"); f2.n("Import") != 0 || str(p2["status"]) == "done" {
			t.Fatalf("the first computer's copy: %v %q", p2["status"], p2["message"])
		}
		if f2.n("Import") != 0 {
			t.Fatalf("the first computer sent %d parts of a posting that moved", f2.n("Import"))
		}
	})
}

// review of 8880c3ee6 (L2): a posting taken over looks for up to 400 dates; the words say its own limit
func TestR2533DatesWords(t *testing.T) {
	if w := resentDatesSay(400); !strings.Contains(w, "more than 400 dates") || strings.Contains(w, "more than 7 dates") {
		t.Fatalf("%q", w)
	}
	if resentDatesSay(resentMaxDates) != resentDatesWords {
		t.Fatal("2.5.19's words changed")
	}
}

// re-review 7b: before each part of a posting taken over, only the dates of that part are looked at again (one FinComTag
// a date), not every date still to send (up to 400 each time)
func TestR2533LookOnlyNextPart(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		f, c, d1, d2, h1, h9 := r2533Stand(t, `,"PostBatchBills":1`, noLease)
		var send []any
		vs := []any{M{"id": "h1", "xml": finVoucher("h1", fgParty, "H-1", d1, "1.00")}, M{"id": "h9", "xml": finVoucher("h9", fgParty, "H-9", d2, "1.00")}}
		dates := map[string]string{}
		for k := 3; k <= 7; k++ {
			id, d := "s"+string(rune('0'+k)), tallyDate(time.Now().AddDate(0, 0, -k))
			vs = append(vs, M{"id": id, "xml": finVoucher(id, fgParty, "S-"+id[1:], d, "1.00")})
			send = append(send, id)
			dates[id] = d
		}
		c.mu.Lock()
		c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
		c.handoverReply = func(b M) M {
			return M{"ok": true, "job": M{"id": r2533Job, "company": zz, "guid": "co-guid-1", "payload": M{"vouchers": vs}, "released": []any{},
				"handover": M{"send": send, "keep": []any{M{"id": "h1", "ok": true, "byReply": true, "state": "posted", "vchId": "1"}, M{"id": "h9", "ok": true, "byReply": true, "state": "posted"}}}}}
		}
		c.mu.Unlock()
		n0 := f.n(tagCheckID)
		cloudPostTake()
		time.Sleep(300 * time.Millisecond)
		p := waitJob(t, r2533Job)
		if str(p["status"]) != "done" {
			t.Fatalf("the posting: %v %q", p["status"], p["message"])
		}
		for _, id := range send {
			if f.tagged("TDSDesk:"+str(id)) != 1 {
				t.Fatalf("%s: %d in Tally", id, f.tagged("TDSDesk:"+str(id)))
			}
		}
		// the proof's 2 dates, the first look's 5, then one date before each of the 5 parts (every date again: 5+4+3+2+1)
		if n := f.n(tagCheckID) - n0; n != 2+5+5 {
			t.Fatalf("looks in Tally: %d, want %d", n, 2+5+5)
		}
	})
}
