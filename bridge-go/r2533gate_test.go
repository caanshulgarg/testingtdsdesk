package main

// bridge 2.5.33, final review: the take-over's look in Tally keeps the typing gate (someone working in Tally: nothing
// looked at, or no more dates; FinCom told "unable" in plain words, nothing decided), and the postings' lock (cpMu) is
// not held through the proof (Tally looks and up to two calls to FinCom). Made-up names only.
import (
	"testing"
	"time"
)

func r2533GateTakes(t *testing.T, c *standCloud) []M {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]M{}, c.handoverTakes...)
}

// typing before the look: nothing asked of Tally, FinCom told "unable" (its own refusal), no job
func TestR2533HandoverTypingBeforeLook(t *testing.T) {
	f, c, d1, d2, h1, h9 := r2533Stand(t, "", false)
	old := keepTypingFn
	t.Cleanup(func() { keepTypingFn = old })
	keepTypingFn = func() bool { return true }
	c.mu.Lock()
	c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
	c.handoverReply = r2533Moved(d1, d2)
	c.mu.Unlock()
	cloudPostTake()
	time.Sleep(300 * time.Millisecond)
	if n := f.n(tagCheckID); n != 0 {
		t.Fatalf("someone typing in Tally: %d looks", n)
	}
	takes := r2533GateTakes(t, c)
	if len(takes) != 1 || takes[0]["same"] != false || takes[0]["local"] != true || str(takes[0]["why"]) != "unable" || takes[0]["found"] != nil {
		t.Fatalf("FinCom told unable, nothing found sent: %v", takes)
	}
	r2533NoJob(t)
}

// typing starts after the first date's look: no second look, "unable", no job
func TestR2533HandoverTypingBetweenDates(t *testing.T) {
	f, c, d1, d2, h1, h9 := r2533Stand(t, "", false)
	old := keepTypingFn
	t.Cleanup(func() { keepTypingFn = old })
	keepTypingFn = func() bool { return f.n(tagCheckID) >= 1 }
	c.mu.Lock()
	c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
	c.handoverReply = r2533Moved(d1, d2)
	c.mu.Unlock()
	cloudPostTake()
	time.Sleep(300 * time.Millisecond)
	if n := f.n(tagCheckID); n != 1 {
		t.Fatalf("typing after the first date: %d looks, want 1", n)
	}
	takes := r2533GateTakes(t, c)
	if len(takes) != 1 || takes[0]["same"] != false || str(takes[0]["why"]) != "unable" {
		t.Fatalf("FinCom told unable: %v", takes)
	}
	r2533NoJob(t)
}

// the postings' lock is free while the bridge waits on FinCom's answer to handover_take (the proof runs without it); the
// posting moved is then started as before
func TestR2533HandoverNoLockDuringProof(t *testing.T) {
	_, c, d1, d2, h1, h9 := r2533Stand(t, "", false)
	free := make(chan bool, 4)
	reply := r2533Moved(d1, d2)
	c.mu.Lock()
	c.handoverAsk = r2533Ask("co-guid-1", d1, d2, h1, h9)
	c.handoverReply = func(b M) M {
		ok := cpMu.TryLock()
		if ok {
			cpMu.Unlock()
		}
		free <- ok
		return reply(b)
	}
	c.mu.Unlock()
	cloudPostTake()
	select {
	case ok := <-free:
		if !ok {
			t.Fatal("the postings' lock held while FinCom was asked to take the posting over")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("handover_take never asked")
	}
	waitJob(t, r2533Job)
}
