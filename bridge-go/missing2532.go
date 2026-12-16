package main

// Bridge 2.5.32 (next-fix-postfails; the owner's decision of 16-Dec-2026: "don't ask to build it.. whatever is
// necessary.. should be done automatically...there should be minimum to nil that should be done in tally"): Tally
// excepts an entry naming a master it does not have ("Ledger 'X' does not exist!") and makes the rest of the request.
// When the entries naming such a master account for every exception of the reply, the part is read back as after any
// partly made reply (readBackPart, 2.5.20 P2): found = in Tally, so the rest of the request is no longer held for
// review. Not found: never "refused, may go again". Tally holds that entry in its Import Exceptions ("Referenced master
// is missing"), and a person can create the master and accept the held copy there; so it is parked exactly as 2.5.31's
// exception with no word: kept on this computer's record (never sent again by itself), the voucher number the bridge
// gave it kept held (never given again), and Tally's own words naming the missing master on it. Nothing new is asked
// of Tally; no AI.

import (
	"html"
	"regexp"
	"strings"
)

var (
	// the name runs to the first quote followed by "does not exist", so a name with an apostrophe in it (O'Brien) is whole
	reMissingMaster = regexp.MustCompile(`(?i)\b(?:ledger|cost centre|cost category|stock item|godown|unit|group|voucher type)\s*'([^\r\n]+?)'\s*does\s*not\s*exist`)
	reNotExist      = regexp.MustCompile(`(?i)does\s*not\s*exist`)
	reTagText       = regexp.MustCompile(`>([^<>]+)<`)
)

// missingMasters: for each entry of the request, Tally's words naming a master it said does not exist that the entry's
// XML names (matched as nameFold); nil when the reply names no such master, or when any of Tally's words cannot be read
// whole as such (a line that is not a missing master, a "does not exist" whose name cannot be parsed, a name no entry of
// the request carries): then nothing is judged by this rule (fail safe: needs review, as before 2.5.32)
func missingMasters(items []M, lineErr []string) [][]string {
	if len(lineErr) == 0 {
		return nil
	}
	said := map[string][]string{} // folded name -> Tally's words naming it
	for _, e := range lineErr {
		u := html.UnescapeString(e)
		ms := reMissingMaster.FindAllStringSubmatch(u, -1)
		if len(ms) == 0 || len(ms) != len(reNotExist.FindAllString(u, -1)) {
			return nil
		}
		for _, m := range ms {
			k := nameFold(m[1])
			if k == "" {
				return nil
			}
			if w := strings.TrimSpace(u); !hasStr(said[k], w) {
				said[k] = append(said[k], w) // Tally says it once per entry excepted: kept once
			}
		}
	}
	out := make([][]string, len(items))
	used := map[string]bool{}
	for i, it := range items {
		seen := map[string]bool{}
		for _, m := range reTagText.FindAllStringSubmatch(str(it["xml"]), -1) {
			k := nameFold(html.UnescapeString(m[1]))
			if w, ok := said[k]; ok && !seen[k] {
				seen[k], used[k] = true, true
				out[i] = append(out[i], w...)
			}
		}
	}
	if len(used) != len(said) {
		return nil // a name Tally gave that no entry of the request carries: not read as it was meant
	}
	return out
}

// for each entry of the request, whether its XML names a master Tally said does not exist; nil as missingMasters
func missingNamed(items []M, lineErr []string) []bool {
	mm := missingMasters(items, lineErr)
	if mm == nil {
		return nil
	}
	out := make([]bool, len(items))
	for i, w := range mm {
		out[i] = len(w) > 0
	}
	return out
}

// the reply's exceptions are all the entries naming a missing master, and Tally made every other entry of the request
func exceptionsNamed(items []M, lineErr []string, made, exc, errs, ign int) bool {
	if exc == 0 || errs != 0 || ign != 0 {
		return false
	}
	nm := missingNamed(items, lineErr)
	if nm == nil {
		return false
	}
	k := 0
	for _, b := range nm {
		if b {
			k++
		}
	}
	return k == exc && made+k == len(items)
}

// after the read back of such a reply (whole: it ran, was answered, and found exactly as many entries as Tally made):
// each entry it did not find, when that is exactly the entries naming a missing master, is parked (2.5.31's parked
// state) with Tally's words naming its master; else nothing is parked by this rule (needs review, on the record). The
// entries parked, by index (nil: none)
func parkMissing(items []M, out []M, lineErr []string, s int, rr M) []bool {
	mm := missingMasters(items, lineErr)
	if mm == nil {
		return nil
	}
	for i := range items {
		named, notFound := len(mm[i]) > 0, out[i]["readBackNotFound"] == true
		if named != notFound {
			return nil // a named entry found (or held as an older one's mark), or one not found that names none: not judged
		}
	}
	park := make([]bool, len(items))
	for i, b := range out {
		if len(mm[i]) == 0 {
			continue
		}
		park[i] = true
		b["parked"], b["needsReview"], b["accepted"], b["ok"] = true, true, true, false
		delete(b, "refusedByTally")
		b["lineError"] = toAny(lineErrorKept(mm[i]))
		b["message"] = replyLine(s, rr, mm[i]) + " " + missingParkedTail
		if w := str(b["numberWhy"]); w != "" {
			b["message"] = str(b["message"]) + " " + w
		}
	}
	return park
}

const missingParkedTail = "Tally holds it in its Import Exceptions list (Referenced master is missing), so it is not in the books; it stays on this computer's record and is not sent again by itself."

func hasStr(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}
