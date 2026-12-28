package main

// next-fix-tally-1228: the owner's rule "bank posts go 50 at a time": with pacing on (the default) a fast company's
// bank parts grew past PostBatchBank (to 500, maxBatch) when the setting was not in the file. Stand-ins only.
import "testing"

func TestBankPartsNeverOver50PacingOn(t *testing.T) {
	reviewPaceStart(t, "")
	postQuietFn = func() bool { return true } // nobody at the computer: the bigger parts would go
	t.Cleanup(func() { postQuietFn = postQuiet })
	vs := reviewVch("bk", 600, 200)
	for _, v := range vs {
		v["bank"] = true
	}
	q := newPostQueueFor(zz, "co-guid-1", nil, vs)
	sizes := []int{}
	for i := 0; i < 40 && q.left(); i++ {
		r := q.next()
		sizes = append(sizes, len(r.items))
		if len(r.items) > 50 {
			t.Fatalf("a bank part of %d (over 50): %v", len(r.items), sizes)
		}
		q.done(r, 0.002*float64(len(r.items)), nil) // 2 ms a line: the pace alone would allow far more
	}
	if sizes[len(sizes)-1] != 50 && q.left() {
		t.Fatalf("the parts do not reach 50: %v", sizes)
	}
}
