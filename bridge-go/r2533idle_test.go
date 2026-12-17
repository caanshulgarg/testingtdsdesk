package main

// next-handover, re-review 2 (written before the cloud's change): FinCom's post_ok says stop to the bridge that took a
// posting when that posting waited in FinCom's queue for it, unchanged, for 30 minutes or more (the time after which
// another computer of the firm may take it over): the bridge must never go ahead from what it holds, but end its job
// "stopped" (nothing more sent), report it, and take the posting again from the queue (posts_take moves the posting's
// version on, so a take-over read before that is never written). The same code answers in 2.5.18 and 2.5.21 (cloudPostOK,
// checkCloudBeforeSend and newPostJob's "stopped" retry are unchanged since 2.5.15 / 2.5.20). Made-up entries only.
import (
	"strings"
	"sync"
	"testing"
)

// tally-ingest's POST_OK_IDLE
const r2533Idle = "This posting waited in FinCom's queue for 30 minutes or more, so this FinCom Bridge takes it from the queue again before it sends any more of it; nothing more is sent until then."

func TestR2533IdleRetake(t *testing.T) {
	r2533Both(t, func(t *testing.T, noLease bool) {
		for _, stopAt := range []int{1, 2} {
			f, c := r2515QueueBridge(t)
			c.mu.Lock()
			c.noLease = noLease
			c.mu.Unlock()
			var mu sync.Mutex
			asked, round := 0, 1
			c.mu.Lock()
			c.other = func(k string, b M) (int, M) {
				if k == "post_ok" {
					mu.Lock()
					defer mu.Unlock()
					asked++
					if round == 1 && asked >= stopAt {
						return 200, M{"ok": true, "post": false, "stop": "retake", "error": r2533Idle}
					}
					return 200, M{"ok": true, "post": true}
				}
				return 200, M{"ok": true}
			}
			c.mu.Unlock()
			id := "job-r2515-idle" + string(rune('a'+stopAt))
			r2515Take(t, c, id, 3)
			p := r2515JobEnd(t, id)
			want := "before part " + string(rune('0'+stopAt)) + " of 3"
			if str(p["status"]) != "stopped" || f.n("Import") != stopAt-1 || !strings.Contains(str(p["message"]), want) || !strings.Contains(str(p["message"]), "takes it from the queue again") {
				t.Fatalf("stop at %d: never goes ahead: %s %q, %d imports", stopAt, p["status"], p["message"], f.n("Import"))
			}
			mu.Lock()
			n0 := asked
			mu.Unlock()
			if n0 != stopAt {
				t.Fatalf("stop at %d: asked %d times (a stop is not asked again)", stopAt, n0)
			}
			postsDirty.Store(true)
			syncCloudPosts()
			c.mu.Lock()
			last := c.posts[len(c.posts)-1]
			c.mu.Unlock()
			if str(last["status"]) != "taken" || !strings.HasPrefix(str(last["message"]), "Stopped by FinCom "+want+" was sent: ") || !strings.Contains(str(last["message"]), "takes it from the queue again") {
				t.Fatalf("stop at %d: the report FinCom keeps it waiting by: %s %q", stopAt, last["status"], last["message"])
			}
			// taken again from the queue (posts_take): carried on, what was sent never sent again
			mu.Lock()
			round = 2
			mu.Unlock()
			r2515Take(t, c, id, 3)
			p = r2515JobEnd(t, id)
			rs := r15Results(p)
			if str(p["status"]) != "done" || f.n("Import") != 3 || len(rs) != 3 {
				t.Fatalf("stop at %d, taken again: %s %q, %d imports, %d results", stopAt, p["status"], p["message"], f.n("Import"), len(rs))
			}
			for k, r := range rs {
				if n := prSent(f, k); n != 1 || r["ok"] != true {
					t.Fatalf("stop at %d: entry %s went to Tally %d times (%v)", stopAt, k, n, r)
				}
			}
		}
	})
}
