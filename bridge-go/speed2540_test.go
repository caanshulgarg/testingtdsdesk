package main

// bridge 2.5.40 (the owner, 20-Dec-2026: "Speed of posting must improve..it should not hamper at all", "Try to improve the
// timing"): 500 bank lines and 500 bills posted to the stand-in Tally with a made-up time a request (Import 150 ms + 25
// ms a voucher; every other request 60 ms), nobody at the computer. Logs the requests by kind, the time and the entries a
// minute; asserts the clean run asks Tally nothing a part beyond the import and the company look (no company check a part).
// The same file runs on 2.5.39's code for the comparison (it uses nothing new). Made-up names only.
import (
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"
)

func speedStand(t *testing.T, bad map[string]bool) *standTally {
	t.Helper()
	f := newStandTally(t)
	f.slow = func(id, body string) time.Duration {
		if id == "Import" {
			return 150*time.Millisecond + time.Duration(strings.Count(body, "<VOUCHER "))*25*time.Millisecond
		}
		return 60 * time.Millisecond
	}
	if bad != nil {
		f.importSkip = func(x string) bool {
			for id := range bad {
				if strings.Contains(x, "TDSDesk:"+id+"<") || strings.Contains(x, "TDSDesk:"+id+" ") {
					return true
				}
			}
			return false
		}
	}
	standBridge(t, f, "")
	// the company's voucher types as a kept company has them (Tally numbers bank lines and journals itself)
	vnKeptAt(t, fyStartOf(today()), map[string]string{"Payment": "Automatic", "Receipt": "Automatic", "Journal": "Automatic"}, f.alter)
	old := postQuietFn
	postQuietFn = func() bool { return true }
	t.Cleanup(func() { postQuietFn = old })
	return f
}

// n entries over a month's dates (as a bank statement or a month's bills), within this financial year
func speedEntries(t *testing.T, prefix string, n int, bank bool) []any {
	t.Helper()
	td := today()
	var o []any
	for i := 0; i < n; i++ {
		d := addDays(td, -(i * 31 / n))
		if fyStartOf(d) != fyStartOf(td) {
			t.Skip("too near the year's start for this made-up batch")
		}
		id := prefix + strconv.Itoa(i)
		x := finVoucher(id, fgParty, strings.ToUpper(prefix)+"-"+strconv.Itoa(i), d, "1.00")
		if bank {
			x = bankVoucher(id, d, "1.00")
		}
		o = append(o, M{"id": id, "xml": x})
	}
	return o
}

func speedRun(t *testing.T, f *standTally, job string, vs []any) (secs float64, reqs map[string]int, okN int) {
	t.Helper()
	n0 := len(f.ids())
	t0 := time.Now()
	p := r15Job(t, job, vs)
	secs = time.Since(t0).Seconds()
	reqs = map[string]int{}
	for _, id := range f.ids()[n0:] {
		reqs[id]++
	}
	for _, r := range r15Results(p) {
		if r["ok"] == true {
			okN++
		}
	}
	return
}

func speedLine(what string, n int, secs float64, reqs map[string]int, okN int) string {
	var ks []string
	tot := 0
	for k, v := range reqs {
		ks = append(ks, fmt.Sprintf("%s=%d", k, v))
		tot += v
	}
	sort.Strings(ks)
	return fmt.Sprintf("SPEED %s %s: %d entries, %d ok, %.1f s, %.0f entries/min, %d requests (%s)", BridgeVersion, what, n, okN, secs, float64(n)/secs*60, tot, strings.Join(ks, " "))
}

func TestSpeed2540Posting(t *testing.T) {
	if os.Getenv("SPEED2540") == "" {
		t.Skip("the speed run (about 2 minutes): SPEED2540=1")
	}
	for _, c := range []struct {
		name string
		bank bool
		bad  int
	}{{"bank", true, 0}, {"bills", false, 0}, {"bank-4-bad", true, 4}, {"bills-4-bad", false, 4}} {
		t.Run(c.name, func(t *testing.T) {
			bad := map[string]bool{}
			for i := 0; i < c.bad; i++ {
				bad["sb"+strconv.Itoa(37+i*113)] = true
			}
			f := speedStand(t, bad)
			// a first run of 500 learns the company's pace, the second is the measured one (both logged)
			s1, r1, ok1 := speedRun(t, f, "job-speed-a-"+c.name, speedEntries(t, "sa", 500, c.bank))
			t.Log(speedLine(c.name+" first", 500, s1, r1, ok1))
			s2, r2, ok2 := speedRun(t, f, "job-speed-b-"+c.name, speedEntries(t, "sb", 500, c.bank))
			t.Log(speedLine(c.name+" second", 500, s2, r2, ok2))
			if ok2 != 500-c.bad {
				t.Errorf("%d of 500 posted (%d bad)", ok2, c.bad)
			}
			if c.bad == 0 && !newerVersion("2.5.40", BridgeVersion) && r2["FinComCompany"] > 3 { // the job's own look, the first part's, the posting window after the run
				t.Errorf("a company check a part on the clean path: %d", r2["FinComCompany"])
			}
		})
	}
}
