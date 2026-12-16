package main

// Bridge 2.5.32 (next-fix-postfails; the owner's decision of 16-Dec-2026: "don't ask to build it.. whatever is
// necessary.. should be done automatically...there should be minimum to nil that should be done in tally"): Tally
// excepts an entry naming a master it does not have ("Ledger 'X' does not exist!") and makes the rest of the request.
// Those entries are not in its books. When the entries naming such a master account for every exception of the reply,
// the part is read back as for an error (readBackPart, 2.5.20 P2): found = in Tally; not found = refused by Tally, off
// this computer's record, may go again once the master is there. Nothing new is asked of Tally; no AI.

import (
	"html"
	"regexp"
)

var (
	reMissingMaster = regexp.MustCompile(`(?i)\b(?:ledger|cost centre|cost category|stock item|godown|unit|group|voucher type)\s*'([^']+)'\s*does\s*not\s*exist`)
	reTagText       = regexp.MustCompile(`>([^<>]+)<`)
)

// for each entry of the request, whether its XML names a master Tally said does not exist (matched as nameFold does);
// nil when Tally's words name no such master
func missingNamed(items []M, lineErr []string) []bool {
	want := map[string]bool{}
	for _, e := range lineErr {
		for _, m := range reMissingMaster.FindAllStringSubmatch(html.UnescapeString(e), -1) {
			if k := nameFold(m[1]); k != "" {
				want[k] = true
			}
		}
	}
	if len(want) == 0 {
		return nil
	}
	out := make([]bool, len(items))
	for i, it := range items {
		for _, m := range reTagText.FindAllStringSubmatch(str(it["xml"]), -1) {
			if want[nameFold(html.UnescapeString(m[1]))] {
				out[i] = true
				break
			}
		}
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
