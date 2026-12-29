package main

// FinCom Bridge 2.5.43 (next-fix-conn-guarantee-1229; the owner: "connect it instantly"). A Tally that has just started
// (Windows shows a port the list held as closed, or another program on it) often answers the company list before its
// company is loaded: an empty list. Before 2.5.43 the next look was the empty-list re-ask at the next 30 s turn
// (nocompany258.go), so green came 30-35 s after the company opened. Now, only after such a start, the same light list
// (TDSDeskCompanies, on the allow-list, 2 s at most, one in flight, giving way to a posting and to typing in Tally:
// bgListTC) is asked again at 3, 6, 10, 15 and 20 s while this login's own open Tally names no company; it stops at the
// first answer that names one, and the beat goes at once. At most five extra light requests per Tally start; nothing
// is asked while Tally stays open.

import "time"

// the waits between the quick asks (3, 6, 10, 15 and 20 s after the first answer); a hook for the tests
var quickAskWaits = []time.Duration{3 * time.Second, 3 * time.Second, 4 * time.Second, 5 * time.Second, 5 * time.Second}

// this login's own open Tally answered, and names no company (a Tally just started, its company not loaded yet)
func ownOpenEmpty(l []M) bool { open, named := ownOpenNamed(l); return open && !named }

// whether this login's own Tally is open in the list, and whether it names a company
func ownOpenNamed(l []M) (open, named bool) {
	own := ownRule(l)
	for _, s := range l {
		if s["ok"] == true && own(s) {
			open = true
			named = named || len(sessCompanies(s)) > 0
		}
	}
	return
}

// the list asked again while it stays empty; wait returns false when the bridge stops. Returns the last list and
// whether a quick ask found a company
func quickAsksWhileEmpty(l []M, ask func() []M, wait func(time.Duration) bool) ([]M, bool) {
	if !ownOpenEmpty(l) {
		return l, false
	}
	for _, d := range quickAskWaits {
		if !wait(d) {
			return l, false
		}
		l = ask()
		if open, named := ownOpenNamed(l); !open || named {
			return l, named
		}
	}
	return l, false
}

// 2.5.43: the tray's and /status's line while a posting is being sent: the company stays open until it finishes, else
// the rest waits (nothing is lost; what was sent without Tally's answer is checked in Tally first, never sent twice)
func keepOpenWords(msg, company string) string {
	return "Keep Tally and " + company + " open until it finishes - " + msg // (the review, 6: the words a cut tooltip keeps)
}
