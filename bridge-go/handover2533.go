package main

// FinCom Bridge 2.5.33 (next-handover; the owner's "Yes" of 17-Dec-2026 to "Should another computer of the firm be allowed
// to post those 879 entries when it has the same Tally company open?"). A posting FinCom's queue pinned to the computer
// that took it, stuck there (that computer off, Tally closed, or the company not open), may be taken over by this bridge
// on another computer of the SAME firm, only when
//   - this bridge's own Tally (this Windows user's: linkedIn's rule, never another user's Tally, never tally.ini) has the
//     SAME company open: the linked GUID FinCom names, under the same name, once;
//   - it is the SAME set of books, not a separate copy: the entries the first computer posted are found here by FinCom's
//     mark with the very Tally GUID or master id FinCom knows for them, and the entries deleted in that Tally (released by
//     the owner) are not here (an older copy still has them). Looked for with FinComTag (already on the allow-list, a
//     posting's read, one request at a time, under the 2 s stop), one date at a time, at most 7 dates. Nothing to compare:
//     not proven, never taken over.
// FinCom judges the same way (server/tally-cloud/handover.js handoverJudge) and moves the posting to this bridge in one
// step; then only the entries FinCom names (send) go, each looked for in Tally first (2.5.19's route, every date of them),
// and the first computer's results stay as they are (an entry it posted, had accepted, parked or that needs review is
// never sent). The first computer, back, is told the posting moved (FinCom answers it "gone") and sends nothing more.
// No request added, none of a new kind.

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"
)

const handoverMaxDates = 7

// someone is typing or clicking in Tally: the look waits (the typing gate), FinCom told "unable" in plain words
var errHandoverTyping = errors.New("someone is working in Tally now")

// the look in this Tally for the proof's entries: found [{id, guid, masterId}] (FinCom's mark, not cancelled, not Optional)
// and the dates looked at; an error: a look that failed (nothing decided)
func handoverLook(port int, company string, proof M) (found []any, looked []string, err error) {
	type ent struct{ id, tag, date string }
	var es []ent
	for _, k := range []string{"present", "absent"} {
		for _, x := range arr(proof[k]) {
			o := obj(x)
			if e := (ent{str(o["id"]), str(o["tag"]), str(o["date"])}); e.id != "" && reTag.MatchString(e.tag) && isTallyDate(e.date) {
				es = append(es, e)
			}
		}
	}
	found, looked = []any{}, []string{}
	for _, d := range strs(proof["dates"]) {
		if len(looked) >= handoverMaxDates {
			break
		}
		if !isTallyDate(d) || contains(looked, d) {
			continue
		}
		// the typing gate: someone working in Tally now: no more looks (nothing decided, asked again later)
		if typingInTally() {
			return found, looked, errHandoverTyping
		}
		there, e := resentLook(port, company, d)
		if e != nil {
			return found, looked, e
		}
		looked = append(looked, d)
		for _, x := range es {
			if x.date != d {
				continue
			}
			for _, v := range there {
				if hasTag(v.narration, x.tag) && !v.cancelled && !v.optional {
					found = append(found, M{"id": x.id, "guid": v.guid, "masterId": strings.TrimSpace(v.masterID)})
					break
				}
			}
		}
	}
	return found, looked, nil
}

// the master id as Tally writes it (" 41", "0041"): its digits, no leading zeros
func midDigits(s string) string {
	d := re(`\D`).ReplaceAllString(s, "")
	for len(d) > 1 && d[0] == '0' {
		d = d[1:]
	}
	return d
}

// the same judgement as FinCom's (handover.js handoverJudge): "same", else unable / unproven / notsame / oldcopy
func handoverJudge(proof M, found []any, looked []string) (bool, string) {
	ds, pres := strs(proof["dates"]), arr(proof["present"])
	if len(ds) == 0 || len(pres) == 0 {
		return false, "unproven"
	}
	for _, d := range ds {
		if !contains(looked, d) {
			return false, "unable"
		}
	}
	an := func(s string) string { return re(`[^A-Za-z0-9]`).ReplaceAllString(s, "") }
	by := map[string]M{}
	for _, f := range found {
		if o := obj(f); o != nil && an(str(o["id"])) != "" {
			by[an(str(o["id"]))] = o
		}
	}
	for _, x := range pres {
		e := obj(x)
		f := by[an(str(e["id"]))]
		if f == nil {
			return false, "notsame"
		}
		if g := normGUID(str(e["guid"])); g != "" && normGUID(str(f["guid"])) != g {
			return false, "notsame"
		}
		if m := midDigits(str(e["masterId"])); m != "" && midDigits(str(f["masterId"])) != m {
			return false, "notsame"
		}
	}
	for _, x := range arr(proof["absent"]) {
		if by[an(str(obj(x)["id"]))] != nil {
			return false, "oldcopy"
		}
	}
	return true, "same"
}

var handoverWhy = map[string]string{
	"unable":   "Tally could not be looked at for every date; asked again later",
	"unproven": "FinCom cannot prove this Tally holds the same books, not a separate copy",
	"notsame":  "this Tally does not have the entries that posting already put into the books: not the same books",
	"oldcopy":  "this Tally is an older copy: an entry deleted in Tally is still in it",
}

// FinCom asked this bridge to prove the books for a posting stuck on another computer of the firm (posts_take's
// "handover": {id, company, guid, proof}); the posting FinCom then moved to this bridge (to start as any other), or nil
func handoverTry(ask M) M {
	id, company, guid := str(ask["id"]), str(ask["company"]), normGUID(str(ask["guid"]))
	proof := obj(ask["proof"])
	if id == "" || company == "" || guid == "" || proof == nil {
		return nil
	}
	say := func(w string) {
		writeLog("Posting " + id + " of another computer of the firm (" + company + "): not taken over here: " + w)
	}
	// review of 8880c3ee6 (M1): a refusal of this bridge's own, before it looked or while looking, is told to FinCom
	// (handover_take, same false, local), which keeps it on the posting, so the same posting is not offered again and again
	// (no Tally request: one call to FinCom)
	refuse := func(why, w string) M {
		say(w)
		invokeCloud(M{"kind": "handover_take", "id": id, "same": false, "local": true, "why": why}, 30)
		return nil
	}
	if w := readOnlyWhy(); w != "" {
		return refuse("local", "this FinCom Bridge only reads Tally")
	}
	if postingAllowed() != nil {
		return refuse("local", "posting is not allowed on this computer")
	}
	if dir, err := jobDir(id); err != nil || exists(filepath.Join(dir, "progress.json")) {
		return refuse("local", "this computer has its own record of it")
	}
	// this Windows user's own Tally only (linkedIn: the GUID open once, the owner's rule for other users' Tally)
	h, err := linkedIn(postListFn(), guid, company)
	if err != nil {
		return refuse("local", err.Error())
	}
	if companyKey(h.name) != companyKey(company) {
		return refuse("local", "the company with that GUID is open here under another name ("+h.name+")")
	}
	// the typing gate: someone working in Tally now: nothing looked at, asked again later
	if typingInTally() {
		return refuse("unable", "someone is working in Tally now; asked again later")
	}
	found, looked, err := handoverLook(h.port, h.name, proof)
	if errors.Is(err, errHandoverTyping) {
		return refuse("unable", "someone is working in Tally now; asked again later")
	}
	if err != nil {
		return refuse("unable", "Tally could not be looked at ("+tallyTrouble(err.Error())+"); asked again later")
	}
	same, why := handoverJudge(proof, found, looked)
	// FinCom is told what was found either way (it judges again, and says so on the posting when not the same books)
	r := invokeCloud(M{"kind": "handover_take", "id": id, "found": found, "looked": looked, "same": same}, 30)
	if !same {
		say(handoverWhy[why])
		return nil
	}
	if r.code != 200 || r.json == nil || !truthy(r.json["ok"]) || obj(r.json["job"]) == nil {
		w := "FinCom did not hand it over"
		if r.json != nil && str(r.json["error"]) != "" {
			w = str(r.json["error"])
		}
		say(w)
		return nil
	}
	j := obj(r.json["job"])
	writeLog(fmt.Sprintf("Posting %s of another computer of the firm (%s): the same books here (%d entr%s found in Tally as that computer posted them); taken over: only what it never sent goes, each looked for in Tally first",
		id, company, len(found), map[bool]string{true: "y", false: "ies"}[len(found) == 1]))
	return j
}

// --- the job taken over (jobs.go): only the entries FinCom names go

// the ids FinCom names to send (nil: not a posting taken over)
func handoverSendOf(pl M) map[string]bool {
	ho := obj(pl["handover"])
	if ho == nil {
		return nil
	}
	out := map[string]bool{}
	for _, x := range arr(ho["send"]) {
		if k := strings.TrimSpace(str(x)); k != "" {
			out[k] = true
		}
	}
	return out
}

// the items of a posting taken over that may go: those FinCom named only (every other entry is the first computer's)
func handoverOnly(pl M, todo []M) []M {
	send := handoverSendOf(pl)
	if send == nil {
		return todo
	}
	var o []M
	for _, it := range todo {
		if send[str(it["id"])] {
			o = append(o, it)
		}
	}
	return o
}

// how many dates of entries handed out before one job looks for (resent2519.go): every date of a posting taken over
// (each entry is looked for first, one date at a time), else 2.5.19's 7
func resentDatesFor(pl M) int {
	if obj(pl["handover"]) != nil {
		return 400
	}
	return resentMaxDates
}

// re-review 7b: the entries of the part about to go (the queue's next part, not taken off), as the look takes them: a
// posting taken over looks before every part, so only that part's dates are looked at again, never every date still to
// send (up to 400 each time). A master part: none
func handoverNextPart(pq *postQueue) []M {
	if !pq.left() {
		return nil
	}
	r := pq.next()
	if r.kind != "voucher" {
		return nil
	}
	var o []M
	for _, it := range r.items {
		o = append(o, M{"id": str(it["id"]), "kind": "voucher", "xml": str(it["xml"])})
	}
	return o
}
