// Posting as a background job (bridge 1.12, jobs.ps1). FinCom hands a batch to POST /jobs and gets a job number at once.
// The job sends it in batched import requests, one writer per Tally at a time, and writes its progress to
// jobs\<id>\progress.json after every request. The browser may close, the network may drop, the bridge may restart:
// the job goes on, or is resumed, and nothing is posted twice: every voucher sent is recorded on this computer
// (sync\posted-ids.json) and never sent again by this bridge. The same job number sent again returns the same job.
// Round 15 (03-Oct-2026, the owner's decision): Tally's import reply is trusted; nothing is read back; no voucher id is
// inferred; the queue is never held by a check.
package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var (
	jobsMu      sync.Mutex
	jobsRunning = map[string]bool{}
	tallyWriter sync.Map // port -> *sync.Mutex: one writer per Tally
)

func jobsDir() string {
	if d := cfgS("JobsDir"); d != "" {
		return d
	}
	return filepath.Join(Home, "jobs")
}
func jobDir(id string) (string, error) {
	if !re(`^[A-Za-z0-9-]{8,64}$`).MatchString(id) {
		return "", errors.New("Not a job number.")
	}
	return filepath.Join(jobsDir(), id), nil
}

// 2.4.5: the newest update, the file read sharing delete, a locked or missing file tried again (jobfile.go)
func readProgress(dir string) M { return jobFileRead(filepath.Join(dir, "progress.json")) }

// postingGoing's read: a missing progress.json is not waited for
func readProgressNow(dir string) M { return jobFileReadNow(filepath.Join(dir, "progress.json")) }

var progMu sync.Mutex

func writeProgress(dir string, p M) error {
	progMu.Lock()
	defer progMu.Unlock()
	p["updatedAt"] = time.Now().Format(time.RFC3339Nano)
	p["seq"] = toInt(p["seq"]) + 1                                       // round 7 (F4): grows with every change of the job, kept across restarts
	return jobFileSave(filepath.Join(dir, "progress.json"), jsonText(p)) // 2.4.5: never an update lost (jobfile.go)
}
func jobAlive(id string) bool {
	jobsMu.Lock()
	defer jobsMu.Unlock()
	return jobsRunning[id]
}

// a job as FinCom sees it; a running job whose worker has gone (the bridge restarted) is "interrupted": FinCom resumes it
func jobView(dir string) M {
	p := readProgress(dir)
	if p == nil {
		return nil
	}
	id := str(p["id"])
	st := str(p["status"])
	age := 99.0
	if t, ok := parseTime(str(p["updatedAt"])); ok {
		age = time.Since(t).Seconds()
	}
	if (st == "queued" || st == "waiting" || st == "running") && !jobAlive(id) && age > 5 {
		p["status"] = "interrupted"
		p["message"] = "The posting stopped part-way (the computer or the bridge was restarted). Resume to finish it; nothing already in Tally is sent again."
	}
	p["checking"] = false // round 15: there is no checking cycle any more
	return p
}

func activeJobs() []any {
	out := []any{}
	ents, err := os.ReadDir(jobsDir())
	if err != nil {
		return out
	}
	since := time.Now().Add(-12 * time.Hour)
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		if fi, err := e.Info(); err != nil || fi.ModTime().Before(since) {
			continue
		}
		p := jobView(filepath.Join(jobsDir(), e.Name()))
		if p == nil {
			continue
		}
		switch str(p["status"]) {
		case "queued", "waiting", "running", "interrupted":
			out = append(out, M{"id": p["id"], "status": p["status"], "company": p["company"], "done": p["done"], "total": p["total"], "message": p["message"], "updatedAt": p["updatedAt"]})
		}
	}
	return out
}

// one hand-out of a posting at a time; the lock is let go (and forgotten) once no hand-out holds or waits for it
type jobLockT struct {
	mu sync.Mutex
	n  int // hand-outs holding or waiting for it (under jobLocksMu)
}

var (
	jobLocks   sync.Map // job id -> *jobLockT
	jobLocksMu sync.Mutex
)

func jobLock(id string) func() {
	jobLocksMu.Lock()
	v, _ := jobLocks.LoadOrStore(id, &jobLockT{})
	l := v.(*jobLockT)
	l.n++
	jobLocksMu.Unlock()
	l.mu.Lock()
	return func() {
		l.mu.Unlock()
		jobLocksMu.Lock()
		if l.n--; l.n == 0 {
			jobLocks.CompareAndDelete(id, l)
		}
		jobLocksMu.Unlock()
	}
}

// test seam: called between reading a handed-again posting's payload and writing the GUID into it
var jobPayHook = func() {}

// POST /jobs: {jobId, company, port, masters, vouchers: [{id, xml, bank?}], released}
func newPostJob(pl M) (M, error) {
	if err := postingAllowed(); err != nil {
		return nil, err
	}
	id := str(pl["jobId"])
	if id == "" {
		id = newUUID()
	}
	dir, err := jobDir(id)
	if err != nil {
		return nil, err
	}
	// one hand-out of a posting at a time: its payload read and written again by one only (two hand-outs at the same
	// moment naming two GUIDs: the first one's is taken, the other refused)
	defer jobLock(id)()
	ho := obj(pl["handover"]) // 2.5.33 (handover2533.go): a posting taken over from another computer of the firm
	if ho != nil && exists(filepath.Join(dir, "progress.json")) {
		return nil, errors.New("This computer already has its own record of this posting; it is not taken over here.")
	}
	if exists(filepath.Join(dir, "progress.json")) {
		// linkguid.go: a posting this computer has (a browser's, or an earlier hand-out) handed out again names the linked
		// GUID: the payload takes it when it has none (also while the posting waits for it: its worker reads it each
		// round); another GUID than the one it was started for, or the one it was posted into (its progress), is never
		// followed and never written over (the client linked to another company since: a person looks)
		if g := normGUID(str(pl["guid"])); g != "" {
			pr := readProgress(dir)
			if pay := readObjFileBak(filepath.Join(dir, "payload.json")); pay != nil {
				jobPayHook()
				had := normGUID(str(pay["guid"]))
				for _, w := range []string{had, normGUID(str(pr["companyGuid"])), normGUID(str(pr["windowGuid"]))} {
					if w != "" && w != g {
						return nil, errors.New(linkedElsewhere)
					}
				}
				if had == "" {
					pay["guid"] = g
					if truthy(pl["fromCloud"]) {
						pay["fromCloud"] = true
					}
					_ = saveJSONBak(filepath.Join(dir, "payload.json"), pay)
				}
			}
		}
		v := jobView(dir)
		// Retry (the same job sent again after it failed or was cancelled): the entries not posted go again; whatever
		// was sent to Tally (posted by its reply, accepted by it, or sent without an answer) is kept and never sent twice
		var rs []M
		for _, r := range arr(v["results"]) {
			if o := obj(r); o != nil {
				rs = append(rs, o)
			}
		}
		st := str(v["status"])
		if rel := arr(pl["released"]); len(rel) > 0 && !jobAlive(id) {
			// round 7 (F2): the owner's releases that came with this hand-back, for the worker to see
			if pay := readObjFileBak(filepath.Join(dir, "payload.json")); pay != nil {
				pay["released"] = rel
				_ = saveJSONBak(filepath.Join(dir, "payload.json"), pay)
			}
		}
		byItem := map[string]string{}
		if pay := readObjFileBak(filepath.Join(dir, "payload.json")); pay != nil {
			for _, x := range arr(pay["items"]) {
				if o := obj(x); o != nil {
					byItem[str(o["id"])] = str(o["xml"])
				}
			}
		}
		// decision B (migration 55): a posting that ended "done" comes back from the cloud with an entry's release only after
		// this bridge looked in Tally and did not find it ("Not in Tally - post again": its outcome was unknown, or it was
		// deleted in Tally by hand since): that entry (and only it) is sent once more, the release honoured once; everything
		// else of the job is kept as it was
		releasedHere := func(r M) bool {
			k := str(r["id"])
			return releaseFor(arr(pl["released"]), acceptedKey(k, byItem[k]), k, or2(acceptedInfo(acceptedKey(k, byItem[k])), M{})) != nil
		}
		// review M1 / L2: the cloud names the entries to send again (resendOnly, after the bridge's "not found"): only
		// those go, in a done or a failed job alike; every other entry keeps its result and is never sent
		only := resendOnlyOf(pl)
		if len(only) > 0 && (st == "done" || st == "failed" || st == "cancelled" || st == "stopped") && !jobAlive(id) {
			var kept []any
			keep := map[string]bool{}
			for _, r := range rs {
				if k := str(r["id"]); !only[k] {
					kept = append(kept, r)
					keep[k] = true
				}
			}
			if kept == nil {
				kept = []any{}
			}
			if pay := readObjFileBak(filepath.Join(dir, "payload.json")); pay != nil {
				var its []any
				for _, x := range arr(pay["items"]) {
					if o := obj(x); o != nil && (keep[str(o["id"])] || only[str(o["id"])]) {
						its = append(its, o)
					}
				}
				if its == nil {
					its = []any{}
				}
				pay["items"] = its
				pay["checkFirst"] = arr(pl["resendOnly"]) // 2.5.19 (E): looked for in Tally before the first part
				_ = saveJSONBak(filepath.Join(dir, "payload.json"), pay)
			}
			_ = os.Remove(filepath.Join(dir, "cancel"))
			v["results"], v["done"], v["resumed"], v["status"], v["message"], v["finishedAt"] = kept, len(kept), true, "queued", "Sending again only what FinCom released", ""
			if !startJob(id, dir, v) {
				return jobView(dir), nil // audit fix: its worker runs already
			}
			writeLog(fmt.Sprintf("Posting job %s: only %d released entr%s sent again (%d kept, never sent again)", id, len(only), map[bool]string{true: "y", false: "ies"}[len(only) == 1], len(kept)))
			return jobView(dir), nil
		}
		doneRelease := false
		if st == "done" && !jobAlive(id) {
			for _, r := range rs {
				if releasedHere(r) {
					doneRelease = true
				}
			}
		}
		// 2.5.15 item 1: a posting FinCom stopped ("stopped") is taken again the same way once FinCom hands it back
		if (st == "failed" || st == "cancelled" || st == "stopped" || doneRelease) && !jobAlive(id) {
			var kept []any
			for _, r := range rs {
				if doneRelease {
					if !releasedHere(r) {
						kept = append(kept, r)
					}
					continue
				}
				if !confirmedResult(r) {
					continue
				}
				// round 8 (R5): a release the cloud handed with this job, not honoured yet, for an entry sent before: the
				// worker sees the entry again (and sends it once)
				if k := str(r["id"]); r["verified"] != true && releaseFor(arr(pl["released"]), acceptedKey(k, byItem[k]), k, or2(acceptedInfo(acceptedKey(k, byItem[k])), M{})) != nil {
					continue
				}
				kept = append(kept, r)
			}
			if kept == nil {
				kept = []any{}
			}
			_ = os.Remove(filepath.Join(dir, "cancel"))
			delete(v, "stoppedBy")
			v["results"], v["done"], v["resumed"], v["status"], v["message"], v["finishedAt"] = kept, len(kept), true, "queued", "Retrying", ""
			if !startJob(id, dir, v) {
				return jobView(dir), nil // audit fix: its worker runs already
			}
			writeLog(fmt.Sprintf("Posting job %s: retried (%d already sent to Tally kept, never sent again)", id, len(kept)))
			return jobView(dir), nil
		}
		return v, nil
	}
	if str(pl["company"]) == "" {
		return nil, errors.New("No company given.")
	}
	_ = os.MkdirAll(dir, 0o755)
	items := []any{}
	send := handoverSendOf(pl) // 2.5.33: a master of a posting taken over only when FinCom names it (nothing known of it)
	for _, m := range arr(pl["masters"]) {
		if o := obj(m); o != nil && (send == nil || send[str(o["id"])]) {
			items = append(items, M{"id": str(o["id"]), "kind": "master", "xml": str(o["xml"])})
		}
	}
	// review M1 / L2: handed back with resendOnly and no record of the job here: only those entries, no masters
	only := resendOnlyOf(pl)
	if len(only) > 0 {
		items = []any{}
	}
	for _, v := range arr(pl["vouchers"]) {
		if o := obj(v); o != nil {
			if len(only) > 0 && !only[str(o["id"])] {
				continue
			}
			// every voucher carries its FinCom id ("TDSDesk:<id>" first in its narration): FinCom's, else the entry's id
			x, _ := stampFinComID(str(o["xml"]), str(o["id"]))
			it := M{"id": str(o["id"]), "kind": "voucher", "xml": x}
			if truthy(o["bank"]) {
				it["bank"] = true // round 15: FinCom marks a bank line; else its voucher type tells (isBankItem)
			}
			if truthy(o["noNumber"]) {
				it["noNumber"] = true // 2.5.31: FinCom leaves voucher numbers to Tally for this company (vchno2531.go)
			}
			items = append(items, it)
		}
	}
	// the port FinCom chose is kept only as a hint, and never as 0 (0 means "find it", which happens on every try anyway)
	payload := M{"company": str(pl["company"]), "items": items, "released": arr(pl["released"])}
	if len(only) > 0 {
		payload["checkFirst"] = arr(pl["resendOnly"]) // 2.5.19 (E): looked for in Tally before the first part (resent2519.go)
	}
	if truthy(pl["fromCloud"]) {
		payload["fromCloud"] = true // 2.5.15 item 1: FinCom is asked before each part is sent
	}
	if q := str(pl["queuedAt"]); q != "" {
		payload["queuedAt"] = q // next-bridge-late-recheck: when FinCom queued it (latecheck.go)
	}
	// 2.5.33: taken over from another computer: only the entries FinCom names go (handoverOnly), each looked for in Tally
	// first (2.5.19's route, every date of them: resentDatesFor); the first computer's results kept as they are
	var kept []any
	if ho != nil {
		sendIDs := arr(ho["send"])
		if sendIDs == nil {
			sendIDs = []any{}
		}
		payload["handover"] = M{"send": sendIDs}
		payload["checkFirst"] = sendIDs
		sending := handoverSendOf(M{"handover": ho})
		for _, r := range arr(ho["keep"]) {
			// (an entry to send keeps no result of the first computer: a result would hold it back for good)
			if o := obj(r); o != nil && str(o["id"]) != "" && !sending[str(o["id"])] {
				kept = append(kept, o)
			}
		}
	}
	if kept == nil {
		kept = []any{}
	}
	if g := normGUID(str(pl["guid"])); g != "" {
		payload["guid"] = g // the linked company's Tally GUID (linkguid.go): posted only into the company with it
	}
	if pt := toInt(pl["port"]); pt > 0 {
		payload["port"] = pt
	}
	_ = saveJSONBak(filepath.Join(dir, "payload.json"), payload)
	p := M{"ok": true, "id": id, "status": "queued", "company": str(pl["company"]), "total": len(items), "done": len(kept), "results": kept, "message": "Starting", "pid": os.Getpid(), "resumed": false,
		"startedAt": time.Now().Format(time.RFC3339Nano), "updatedAt": "", "finishedAt": "", "checking": false, "checkFailed": false, "reqs": []any{}, "secondsTotal": 0.0}
	if ho != nil {
		p["message"] = "Moved here from another computer of the firm: each entry is looked for in Tally first"
	}
	startJob(id, dir, p)
	writeLog(fmt.Sprintf("Posting job %s: %d item(s) for %s", id, len(items), p["company"]))
	if ho != nil {
		writeLog(fmt.Sprintf("Posting job %s: taken over from another computer of the firm; %d to send (each looked for in Tally first), %d kept as that computer left them", id, len(arr(ho["send"])), len(kept)))
	}
	return p, nil
}

// the entries the cloud asks to be sent again, by id (resendOnly); none: nil
func resendOnlyOf(pl M) map[string]bool {
	var out map[string]bool
	for _, x := range arr(pl["resendOnly"]) {
		if k := strings.TrimSpace(str(x)); k != "" {
			if out == nil {
				out = map[string]bool{}
			}
			out[k] = true
		}
	}
	return out
}

// the job's worker (the tests replace it)
var jobWorkerFn = jobWorker

// audit fix: one worker per job. A second start while one runs (two resumes at the same moment) is refused: false, and
// nothing is written over the running one's progress
func startJob(id, dir string, p M) bool {
	jobsMu.Lock()
	if jobsRunning[id] {
		jobsMu.Unlock()
		return false
	}
	jobsRunning[id] = true
	jobsMu.Unlock()
	writeProgress(dir, p)
	go func() {
		defer func() {
			if r := recover(); r != nil {
				writeLog(fmt.Sprint("Posting job stopped: ", r))
				crashReport("posting_job", r)
			}
			jobsMu.Lock()
			delete(jobsRunning, id)
			jobsMu.Unlock()
		}()
		jobWorkerFn(dir)
	}()
	return true
}

func resumePostJob(id string) (M, error) {
	dir, err := jobDir(id)
	if err != nil {
		return nil, err
	}
	// audit fix: one resume (or hand-out) of a job at a time; the view read under the lock
	defer jobLock(id)()
	p := jobView(dir)
	if p == nil {
		return nil, errors.New("No such job.")
	}
	if str(p["status"]) != "interrupted" {
		return p, nil
	}
	if err := postingAllowed(); err != nil {
		return nil, err
	}
	p["status"], p["message"] = "queued", "Resuming"
	if !startJob(id, dir, p) {
		return jobView(dir), nil // its worker runs already: never a second one
	}
	writeLog("Posting job " + id + " resumed")
	return p, nil
}

// the pause before asking Tally again while a posting waits: 15 s, growing to 60 s; no deadline
func waitPause(round int) time.Duration {
	if ms := keepNum("PostWaitMs", 0); ms > 0 {
		return time.Duration(ms) * time.Millisecond
	}
	steps := []int{15, 15, 30, 45, 60}
	if round >= len(steps) {
		round = len(steps) - 1
	}
	return time.Duration(steps[round]) * time.Second
}

// a job cancelled in FinCom (or by POST /jobs/cancel): a mark in its folder, seen while it waits and between batches
func jobCancelled(dir string) bool { return exists(filepath.Join(dir, "cancel")) }
func cancelJob(id, why string) (M, error) {
	dir, err := jobDir(id)
	if err != nil {
		return nil, err
	}
	if !exists(filepath.Join(dir, "progress.json")) {
		return nil, errors.New("No such job.")
	}
	_ = saveFile(filepath.Join(dir, "cancel"), why)
	p := jobView(dir)
	if p != nil && !jobAlive(id) && str(p["status"]) != "done" {
		// not running now (stopped part-way, or failed): marked cancelled here
		p["status"], p["message"], p["finishedAt"] = "cancelled", "Cancelled in FinCom; nothing more is sent to Tally", time.Now().Format(time.RFC3339Nano)
		writeProgress(dir, p)
	}
	writeLog("Posting job " + id + " cancelled (" + why + ")")
	return jobView(dir), nil
}

// 2.5.10 (the owner's request of 08-Nov-2026): Stop posting from FinCom's page (POST /jobs/cancel). What may be stopped is
// as before (cancelJob: a mark seen while the posting waits and between its requests); a stop that cannot do what the
// person asked is answered with a reason's code and plain words (the page says "FinCom Bridge said: <words>"):
//
//	notHere      no posting of that number on this computer (another computer's, or never here)
//	notFound     its folder is here but nothing of it is left to stop (already finished)
//	alreadySent  it finished: sent to Tally; nothing is stopped (it may be in Tally)
//	postingNow   a request of it is at Tally now: that request finishes, nothing after it goes (the mark is set, as before;
//	             answered 200 with these words: the stop is taken)
//	otherLogin   asked by a program of another Windows login (server.go, before anything is looked at)
var cancelWords = map[string]string{
	"notHere":     "not this computer's posting — FinCom Bridge here has no posting with that number",
	"notFound":    "not found (already finished) — nothing of it is left to stop here",
	"alreadySent": "already sent to Tally — it may be in Tally; check Tally before posting it again",
	"postingNow":  "being posted right now — the part at Tally now finishes first and nothing after it is sent; wait for it to finish, then check Tally",
	"otherLogin":  "not allowed from this login — this FinCom Bridge is another Windows login's; stop the posting from that login",
}

func cancelRefusal(status int, code string, more M) error {
	b := M{"ok": false, "code": code, "error": cancelWords[code], "words": cancelWords[code]}
	for k, v := range more {
		b[k] = v
	}
	return &httpErr{status, b}
}

func cancelAsked(id, why string) (M, error) {
	dir, err := jobDir(id)
	if err != nil || !exists(dir) {
		return nil, cancelRefusal(404, "notHere", nil)
	}
	if !exists(filepath.Join(dir, "progress.json")) {
		return nil, cancelRefusal(404, "notFound", nil)
	}
	v := jobView(dir)
	if v == nil {
		return nil, cancelRefusal(404, "notFound", nil)
	}
	if str(v["status"]) == "done" {
		return nil, cancelRefusal(409, "alreadySent", nil)
	}
	atTally := jobAlive(id) && len(arr(v["inflight"])) > 0
	r, err := cancelJob(id, why)
	if err != nil {
		return nil, err
	}
	if atTally {
		// review of 2.5.10 (4): the stop is set (nothing after the request at Tally goes): answered as done, with its words
		writeLog("Posting job " + id + ": stop asked while a request of it is at Tally; that request finishes, nothing after it is sent")
		if r == nil {
			r = M{}
		}
		r["ok"], r["code"], r["words"], r["stopAsked"] = true, "postingNow", cancelWords["postingNow"], true
	}
	return r, nil
}

// the posting going on now, in its one line (the tray, /status); "" when none. 2.5.15 item 4: while this computer's
// record of what it sent cannot be read, that is said (posting paused), with or without a posting waiting
func postingNow() string {
	if postedRecordErr() != nil {
		return postedUnreadableWords
	}
	if w := postStopNow(); w != "" {
		return w // review L5
	}
	for _, j := range activeJobs() {
		o := obj(j)
		if st := str(o["status"]); st == "waiting" || st == "running" || st == "queued" {
			// 2.5.43 (the owner, 29-Dec-2026: a posting stopped at 96 of 100 when its company was closed in Tally mid-way)
			if co := str(o["company"]); st == "running" && co != "" {
				return keepOpenWords(str(o["message"]), co)
			}
			return str(o["message"])
		}
	}
	return ""
}

// a job changed: FinCom's queue hears it at once, not at the next few-second turn
var postsDirty atomic.Bool

// The worker. A posting never fails because Tally is closed, busy or the company is not open: it waits ("Waiting for
// Tally: ..."), asking again every 15 s up to every 60 s, with no deadline, until it can post or is cancelled. Only
// Tally's reply fails an entry (needs review, with Tally's words), at once; the others go on. Nothing is posted twice:
// every voucher sent is recorded on this computer before the next request goes, and whatever has a result is never
// sent again (the results are kept in progress.json across restarts). The port is found again on every try.
// Round 15 (03-Oct-2026): Tally sees one company check per job, the master imports and the voucher imports (bills in
// requests of PostBatchBills, bank lines of PostBatchBank); nothing is read back; the queue is never held.
func jobWorker(dir string) {
	p := readProgress(dir)
	pl := readObjFileBak(filepath.Join(dir, "payload.json"))
	if p == nil || pl == nil {
		return
	}
	asked := str(pl["company"])
	jobID := str(p["id"])
	fromCloud := truthy(pl["fromCloud"]) || cloudPostsHas(jobID) // 2.5.15 item 1: taken from FinCom's queue
	defer postOKOffline.Delete(jobID)                            // review L7: nothing kept for a job that ended
	p["pid"] = os.Getpid()
	p["checking"] = false
	var results []M
	for _, r := range arr(p["results"]) {
		if o := obj(r); o != nil {
			results = append(results, o)
		}
	}
	var all []M
	for _, x := range arr(pl["items"]) {
		if o := obj(x); o != nil {
			all = append(all, o)
		}
	}
	sending := map[string]bool{}
	// review of 2.1.8, finding 1: a request in flight when the bridge died (its ids in progress.json as inflight, no
	// result): every such entry is unknown (sent, no answer), never sent again
	if ids := strs(p["inflight"]); len(ids) > 0 {
		have := map[string]bool{}
		for _, r := range results {
			have[str(r["id"])] = true
		}
		byID := map[string]M{}
		for _, it := range all {
			byID[str(it["id"])] = it
		}
		for _, k := range ids {
			it := byID[k]
			if have[k] || it == nil {
				continue
			}
			x := str(it["xml"])
			r := M{"id": k, "kind": str(it["kind"]), "company": str(p["tallyCompany"]), "port": toInt(p["port"]), "ok": false, "outcomeUnknown": true, "sent": true, "state": "unknown",
				"message": unknownLine, "detail": "the bridge stopped while this request was at Tally", "batchN": len(ids)}
			if str(it["kind"]) == "voucher" {
				r["vchDate"], r["vchType"] = voucherDateType(x)
				_ = noteSent(acceptedKey(k, x), str(p["tallyCompany"]), jobID, "", len(ids), "", "")
			}
			results = append(results, r)
			writeLog("  entry " + k + ": was at Tally when the bridge stopped; outcome unknown, recorded as sent, not sent again")
		}
		p["inflight"] = []any{}
	}
	setRes := func() {
		a := make([]any, len(results))
		byID := map[string]M{}
		for i, r := range results {
			a[i] = r
			byID[str(r["id"])] = r
		}
		p["results"] = a
		p["done"] = len(results)
		items := make([]any, 0, len(all))
		for _, it := range all {
			k := str(it["id"])
			r := byID[k]
			e := M{"id": k, "kind": str(it["kind"]), "state": itemState(r, sending[k])}
			if r != nil {
				// round 15: what the cloud shows per entry: posted by Tally's reply (byReply, batchN, batchEnd, vchId when the
				// request held one voucher), needs review (Tally's counts and words), sent without an answer, or refused
				for _, f := range []string{"byReply", "vchId", "batchN", "batchEnd", "lastVchId", "needsReview", "accepted", "alreadySent", "sentAt", "secondsReq",
					"created", "altered", "errors", "exceptions", "ignored", "lineError", "vchDate", "vchType", "verified", "outcomeUnknown", "sent", "sentOn"} {
					if v, has := r[f]; has {
						e[f] = v
					}
				}
				if r["outcomeUnknown"] == true {
					e["reason"] = str(r["message"])
					if r["acceptedBefore"] == true || r["held"] == true {
						e["reason"] = str(r["message"]) // older notes: names the earlier job
					}
				} else if r["ok"] != true {
					e["reason"] = failedLine(str(r["message"]))
					if r["already"] == true {
						e["already"], e["guid"], e["vchNo"], e["vchDate"] = true, str(r["guid"]), str(r["vchNo"]), str(r["vchDate"])
					}
					if r["checkFailed"] == true {
						e["checkFailed"] = true
					}
				}
			}
			items = append(items, e)
		}
		p["items"] = items
	}
	save := func() error {
		setRes()
		err := writeProgress(dir, p)
		postsDirty.Store(true)
		return err
	}
	setStatus := func(st, msg string) {
		changed := str(p["status"]) != st || str(p["message"]) != msg
		p["status"], p["message"] = st, msg
		if changed {
			save()
			if st == "waiting" {
				writeLog("Posting job " + jobID + ": " + msg)
			}
		}
	}
	// linkguid.go: the part sent last, held until the next look at Tally's list confirms it was the linked company
	var held []M
	var heldAt linkLook
	// the part held made unconfirmed (sent, on the record, never sent again)
	settleHeld := func(why string) {
		if held == nil {
			return
		}
		for _, x := range unconfirmResults(held, why, "") {
			delete(sending, str(x["id"]))
			results = append(results, x)
		}
		held = nil
		p["inflight"] = []any{}
	}
	finish := func(st, msg string) {
		settleHeld("the posting ended before the company was looked at again")
		p["status"], p["message"], p["finishedAt"] = st, msg, time.Now().Format(time.RFC3339Nano)
		save()
		writeLog("Posting job " + jobID + " " + st + ": " + msg)
	}
	cancelled := func() bool {
		if jobCancelled(dir) {
			finish("cancelled", "Cancelled in FinCom; nothing more is sent to Tally")
			return true
		}
		return false
	}
	// sleeps, seeing a cancel or the bridge stopping within a second; false: stop here
	pause := func(d time.Duration) bool {
		for t := time.Duration(0); t < d; t += time.Second {
			if jobCancelled(dir) || stopping() {
				return false
			}
			time.Sleep(time.Second)
		}
		return true
	}
	// Tally with the company open, found now: its port and the company's name in Tally; false when the job is to stop
	// (cancelled, or the bridge stops: it is resumed after the restart). why: a reason to wait already known
	round := 0
	var port int
	var company string
	// linkguid.go: the linked company's GUID; the part sent last, held until the next look at Tally's list confirms it
	if fromCloud {
		pl["fromCloud"] = true // linkguid.go: a posting of FinCom's queue is posted only by the GUID FinCom names
	}
	guid := linkedGuidOf(pl)
	heldDirty := false
	commitHeld := func(sess []M) {
		if held == nil {
			return
		}
		var lw *linkWait
		if _, err := linkedIn(sess, guid, heldAt.name); errors.As(err, &lw) && lw.kind == "stale" {
			return // no fresh answer from Tally: not decided yet (asked again; the posting ending first: unconfirmed)
		}
		if ok, wrong, why := confirmLinked(sess, guid, heldAt); !ok {
			held = unconfirmResults(held, why, wrong)
			writeLog("Posting job " + jobID + ": the part just sent could not be confirmed in " + heldAt.name + " (" + why + "); its entries are unconfirmed, never sent again")
			if wrong != "" {
				p["wrongCompany"] = cut(wrong, 200)
			}
		}
		for _, x := range held {
			delete(sending, str(x["id"]))
			results = append(results, x)
		}
		held = nil
		p["inflight"] = []any{}
		heldDirty = true // written with the next save (the next part's, or the wait's below)
	}
	stale := 0 // linkguid.go: company-list rounds in a row with a Tally not answering it
	waitTally := func(why error) bool {
		for {
			if cancelled() || stopping() {
				return false
			}
			if guid == "" {
				// linkguid.go: the GUID handed with the posting again while it waits (newPostJob writes it in the payload)
				if g := normGUID(str(readObjFileBak(filepath.Join(dir, "payload.json"))["guid"])); g != "" {
					guid, pl["guid"] = g, g
				}
			}
			if why == nil && guid == "" {
				if !fromCloud {
					// linkguid.go: a browser's posting naming no GUID ends here: each entry not sent (Retry is safe),
					// nothing asked of Tally, nothing left active (the browser's page is from before the rule)
					for _, it := range itemsToSend(all, results) {
						results = append(results, M{"id": it["id"], "kind": it["kind"], "ok": false, "notSent": true, "state": "failed", "message": noBrowserGUID})
					}
					finish("failed", noBrowserGUID)
					return false
				}
				why = noGUIDWait(fromCloud) // linkguid.go: never posted, nothing asked of Tally
			}
			if why == nil {
				sess := postListFn()
				commitHeld(sess)
				h, err := linkedIn(sess, guid, asked)
				if err == nil {
					stale = 0
					port, company = h.port, h.name
					p["port"], p["tallyCompany"], p["companyGuid"], p["guidFrom"] = h.port, h.name, guid, guidFromOf(pl, guid)
					return true
				}
				why = err
			}
			if heldDirty {
				heldDirty = false
				save()
			}
			var lw *linkWait
			if errors.As(why, &lw) {
				if lw.kind == "stale" {
					stale++
				} else {
					stale = 0
				}
				if lw.kind == "stale" && stale >= 3 && len(lw.ports) > 0 {
					setStatus("waiting", staleWords(asked, lw))
				} else {
					setStatus("waiting", lw.text)
				}
			} else {
				setStatus("waiting", waitingLine(asked, why))
			}
			if !pause(waitPause(round)) {
				cancelled()
				return false
			}
			round++
			why = nil
		}
	}
	// 2.5.15 item 4: this computer's record of what it sent (posted-ids.json) cannot be read: the posting waits ("posting
	// paused", said to FinCom and in the tray), asking again as for Tally, and nothing is sent; never taken as empty
	waitRecord := func() bool {
		for r := 0; ; r++ {
			if cancelled() || stopping() {
				return false
			}
			if postedRecordErr() == nil {
				return true
			}
			setStatus("waiting", postedUnreadableWords)
			if !pause(waitPause(r)) {
				cancelled()
				return false
			}
		}
	}
	setRes()
	if err := postingAllowed(); err != nil {
		finish("failed", "Failed: "+err.Error())
		return
	}
	// round 11: PostOnly: a posting aimed at a company this computer may not post to is refused here, before one request
	// goes to Tally
	if why := postOnlyRefusal(asked); why != "" {
		for _, it := range handoverOnly(pl, itemsToSend(all, results)) {
			results = append(results, M{"id": it["id"], "kind": it["kind"], "ok": false, "refused": true, "postOnly": true, "state": "failed", "message": why})
		}
		writeLog("Posting job " + jobID + ": " + why)
		finish("failed", why)
		return
	}
	// 2.5.15 item 4: before Tally or FinCom's lease is asked for anything (the lease is never held while the record waits)
	if !waitRecord() {
		return
	}
	// 2.3.1 (inflight.go): a Tally still on an earlier request the bridge stopped waiting for is waited for, in plain words
	if earlierBusyAny() {
		setStatus("waiting", or(earlierWaitLine(), "Waiting for Tally to finish an earlier request")+"; this posting follows by itself") // G1
	}
	if !waitTally(nil) {
		return
	}
	// only one bridge posts or reads a company at a time (the lease in FinCom's cloud)
	defer leaseRelease(asked)
	if !waitLease(asked, setStatus, pause) {
		cancelled()
		return
	}
	// the company's GUID: one light request before anything is sent; the one held for it, or the whole job is refused
	// with words and nothing is sent (a restored, re-created or other company of the same name); Tally not answering
	// the check is waited for
	coGUID := ""
	for {
		g, said, err := companyCheckSaid(fin, company, port)
		switch {
		case err == nil && normGUID(g) == "":
			// linkguid.go, fail closed (the staging incident of 19-Nov-2026): Tally named no such company, or gave it no
			// GUID: nothing is compared, so nothing is sent; waited for, with Tally's own words
			err = checkWait(asked, said)
		case err == nil && normGUID(g) != guid:
			// linkguid.go: the company Tally names so is not the linked one (it changed since the list): waited for
			err = &linkWait{kind: "notopen", text: openToPost(asked)}
		}
		if err == nil {
			// the GUID Tally gave is the linked one (just compared): held here for the name when none is (as before)
			coGUID = g
			noteCompanyGUID(company, g)
			break
		}
		if !waitTally(err) {
			return
		}
	}
	// 2.2.0: the posting window's a0, Tally's ALTVCHID from the company check before the job (a resumed job keeps the
	// first one), and the company GUID it gave
	if _, had := p["a0"]; !had {
		p["a0"], p["windowGuid"] = companyAlter(company), coGUID
	}
	// one writer per Tally: wait for another posting to the same Tally to finish
	lk, _ := tallyWriter.LoadOrStore(port, &sync.Mutex{})
	wl := lk.(*sync.Mutex)
	if !wl.TryLock() {
		setStatus("waiting", "Waiting for Tally: another posting to this Tally is going on — this one follows by itself")
		wl.Lock()
	}
	defer wl.Unlock()
	keepAwake(true)
	defer keepAwake(false)
	if !waitRecord() {
		return
	}
	todo := handoverOnly(pl, itemsToSend(all, results)) // 2.5.33: a posting taken over: only what FinCom names
	// A5: this computer's record (sync\posted-ids.json): a voucher this computer already sent is refused, with the date
	// and Tally's id when known; nothing is asked of Tally. An owner's release handed with the job (the cloud is the
	// judge) lets an entry go once more
	// audit fix: the record of each voucher as this check saw it; looked at again under postGate right before its part
	// goes (a browser's /import may have sent it meanwhile: postGate is taken only around each part)
	seenRec := map[string]string{}
	{
		var left []M
		for _, it := range todo {
			k := str(it["id"])
			if str(it["kind"]) != "voucher" {
				left = append(left, it)
				continue
			}
			key := acceptedKey(k, str(it["xml"]))
			a := acceptedInfo(key)
			if a == nil {
				seenRec[key] = recSig(nil)
				left = append(left, it)
				continue
			}
			if rel := releaseFor(arr(pl["released"]), key, k, a); rel != nil {
				writeLog("  entry " + k + ": released by " + or(str(rel["by"]), "the owner") + " at " + str(rel["at"]) + " (" + str(rel["why"]) + "); sent once more")
				acceptedHonour(key, rel)
				seenRec[key] = recSig(acceptedInfo(key))
				left = append(left, it)
				continue
			}
			r := sentBeforeRefusal(k, str(it["xml"]))
			r["company"], r["port"] = company, port
			results = append(results, r)
			writeLog("  voucher " + k + ": NOT SENT: " + str(r["message"]))
		}
		todo = left
	}
	// 2.5.19 (E, the owner's option a): an entry FinCom had handed out before is looked for in Tally (FinComTag, its
	// date) before the first part; an ordinary posting asks nothing more (resent2519.go)
	// review B1: the look is this worker run's only (never kept in progress.json): a job resumed after a stop, or handed
	// back, looks again; and again in the part loop below whenever FinCom's lease had to be taken anew
	delete(p, "resentLooked") // (a progress.json of an earlier build of this branch)
	resent := resentIDs(pl)
	if len(resent) > 0 {
		left, rs := resentLookFirstN(port, company, todo, resent, resentDatesFor(pl))
		results = append(results, rs...)
		todo = left
	}
	// what cannot be sent at all (no valid date, not a voucher or master) is said now
	var masters, vouchers []M
	exact := exactIndexOf(company, guid) // 2.5.27 (exactnames2527.go): each master named as Tally holds it
	exRewritten := map[string]bool{}     // the entries whose names were rewritten (review F2 c)
	for _, it := range todo {
		x := str(it["xml"])
		y, ch, why := exactRewriteNames(exact, x)
		if why == "" {
			if len(ch) > 0 {
				writeLog(exactEntryLog(str(it["kind"]), str(it["id"]), ch)) // next-fix-exact-rewrite: every name rewritten, from and to
				exRewritten[str(it["id"])] = true
			}
			x = y
			why = cannotSend(x)
		} else {
			writeLog("  " + str(it["kind"]) + " " + str(it["id"]) + ": NOT SENT: " + why)
		}
		if why == "" && str(it["kind"]) != "master" && reEmpMark.MatchString(x) {
			// an employee master filed among the vouchers would refuse the whole batch it joins: kept apart, said now
			why = "A payroll employee is sent to Tally on its own, as a master, never among vouchers."
		}
		if why != "" {
			results = append(results, M{"id": it["id"], "kind": it["kind"], "ok": false, "message": why})
			continue
		}
		if str(it["kind"]) == "master" {
			masters = append(masters, M{"id": it["id"], "xml": x})
		} else {
			vouchers = append(vouchers, M{"id": it["id"], "xml": x, "bank": it["bank"], "noNumber": it["noNumber"]})
		}
	}
	if len(todo) > 0 {
		writeLog(exactPostLog(company, exact, len(todo), len(exRewritten)))
	}
	p["resumed"] = true
	save()
	// A3: each master on its own, then the bills, then the bank lines; linkguid speed round: each part sized by how long
	// Tally took for the one before (postpace.go), from PostBatchBills / PostBatchBank
	pq := newPostQueueFor(company, guid, masters, vouchers) // speed audit: sized by the company's own time a voucher
	defer postPaceFlush()
	K := pq.parts()
	notes := arr(p["reqs"]) // a resumed job keeps the notes of the requests it sent before
	secondsTotal := num(p["secondsTotal"])
	nVouchers := 0
	total := toInt(p["total"])
	round = 0
	partsTried := 0         // 2.5.19 (R3): the part loop's turns (the first follows the job's own look)
	var again []func() bool // 2.5.40: parts whose read back was not answered, asked once more at the run's end
	ctr := &runCounter{}    // 2.5.40: Tally's voucher counter through this run (post.go)
	lost, lostRound := 0, 0 // 2.5.40 (independent review, item 4): entries sent alone in a row with no answer
	// next-bridge-late-recheck (latecheck.go): this run's looks; the entries the look before this part covered
	lateSt := newLateState()
	var lateLooked map[string]bool
	for i := 0; pq.left(); {
		K = i + pq.parts()
		if cancelled() || stopping() {
			return
		}
		if err := postingAllowed(); err != nil {
			finish("failed", "Failed: "+err.Error())
			return
		}
		// the port found again on every try; Tally gone meanwhile: waited for
		if !waitTally(nil) {
			return
		}
		if !waitRecord() { // 2.5.15 item 4
			return
		}
		hadLease := leaseHeldPost(asked)
		if !waitLease(asked, setStatus, pause) {
			cancelled()
			return
		}
		// 2.5.19 (E, review B1): the lease was let go and taken anew: another computer may have posted meanwhile, so the
		// re-sent entries not sent yet are looked for in Tally again before anything more goes. R3: a cloud that keeps no
		// lease (or did not answer the lease) shows no lapse at all, so then they are looked for again before every part
		// after the first
		noLease := !leaseHeldPost(asked)
		lookAgain := (!hadLease && !noLease) || (noLease && partsTried > 0)
		// 2.5.33 (review of 8880c3ee6, B1): a posting taken over from another computer: that computer may still post (one
		// that cannot reach FinCom posts what it holds), whether or not a lease was held, so the entries still to send are
		// looked for in Tally again before every part
		if obj(pl["handover"]) != nil {
			lookAgain = true
		}
		partsTried++
		if len(resent) > 0 && lookAgain {
			pending := pq.pending()
			if obj(pl["handover"]) != nil {
				pending = handoverNextPart(pq) // 2.5.33 (re-review 7b): the dates of the part about to go only
			}
			left, rs := resentLookFirstN(port, company, pending, resent, resentDatesFor(pl))
			if len(rs) > 0 {
				keep := map[string]bool{}
				for _, it := range left {
					keep[str(it["id"])] = true
				}
				var gone []M
				for _, it := range pending {
					if !keep[str(it["id"])] {
						gone = append(gone, it)
					}
				}
				pq.drop(gone)
				results = append(results, rs...)
				save()
				continue
			}
		}
		// next-bridge-late-recheck (latecheck.go): a posting older than 30 minutes looks in Tally for the part about to go
		// (entries keyed in by hand while it waited); found: reported already in Tally, not sent; Tally not answering the
		// look: nothing is sent, the posting waits and asks again (held for a person after lateTries failed looks)
		lateLooked = nil
		if lateJob(pl, p, fromCloud) {
			part := handoverNextPart(pq)
			rs, err := lateLook(port, company, part, lateSt)
			if err != nil {
				setStatus("waiting", lateWaitWords+" ("+err.Error()+"); asked again shortly")
				if !pause(waitPause(round)) {
					cancelled()
					return
				}
				round++
				continue
			}
			if len(rs) > 0 {
				var gone []M
				for _, x := range rs {
					gone = append(gone, M{"id": str(x["id"])})
				}
				pq.drop(gone)
				results = append(results, rs...)
				save()
				continue
			}
			lateLooked = map[string]bool{}
			for _, it := range part {
				lateLooked[str(it["id"])] = true
			}
		}
		// 2.5.15 item 1 (the owner's approval of 13-Nov-2026): a posting taken from FinCom's queue asks FinCom, before each
		// part goes to Tally, whether it is still this bridge's and not stopped, cancelled or settled (post_ok, read only,
		// 3 s at most; never while Tally is asked anything). Told to stop: nothing more is sent, the job ends "stopped" and
		// is reported as usual (FinCom stores it, then tells it to stop). No answer: what is on this computer is posted (the
		// owner's decision: "Then go ahead"), counted, and said with the report when FinCom answers again
		offline := false
		if fromCloud {
			why, unheard, waited := checkCloudBeforeSend(jobID, i+1, K, func() bool { return jobCancelled(dir) || stopping() })
			offline = unheard
			if why == "" && waited {
				// 2.5.20 review: after the wait for FinCom's answer (about 30 s) a cancel or the bridge stopping is looked at
				// again, and the company's lease (taken again when it ran low), before the part goes
				if cancelled() || stopping() {
					return
				}
				if !waitLease(asked, setStatus, pause) {
					cancelled()
					return
				}
			}
			if why != "" {
				p["stoppedBy"] = why
				finish("stopped", "Stopped by FinCom before part "+fmt.Sprint(i+1)+" of "+fmt.Sprint(K)+" was sent: "+why)
				return
			}
		}
		r := pq.next()
		if lateLooked != nil && r.kind == "voucher" && !lateCovers(lateLooked, r.items) {
			continue // the part changed since the look (its size): looked at again first, never sent unlooked
		}
		r.ctr = ctr
		for _, it := range r.items {
			sending[str(it["id"])] = true
		}
		// linkguid speed round: the status goes to the disk (and FinCom) with the in-flight ids just below: one write, not three
		p["status"], p["message"] = "running", sendingLine(len(results)+1, total)
		// the request's ids on disk before it goes (finding 1): a restart mid-request finds them as inflight
		var inflight []any
		for _, it := range r.items {
			inflight = append(inflight, str(it["id"]))
		}
		p["inflight"] = inflight
		var o importOutcome
		if err := save(); err != nil {
			// F1: the job's progress (its in-flight ids) could not be written: nothing is sent; waited for like Tally
			o = importOutcome{err: fmt.Errorf("%w (progress.json: %v)", errRecordNotWritten, err)}
		} else if err := durableFlushNow(filepath.Join(dir, "progress.json")); err != nil {
			// 2.5.15 (review H1 of b41667d51, M1/M2 of 68308695f): the in-flight ids on the disk before the request goes
			// (a restart after a power cut finds them); not on the disk: nothing is sent, waited for like Tally
			writeLog("Posting: progress.json could not be saved to the disk (" + err.Error() + "); nothing was sent to Tally")
			o = importOutcome{err: errRecordNotFlushed}
		} else {
			gate := postGate(port) // the browser's /import and this job never interleave a record check and a send
			gate.Lock()
			// audit fix: the record looked at again under the gate: a voucher sent from this computer since the job's
			// check (a browser's /import between two parts) is refused on the record and never sent a second time
			// (review: only the entries that got a refusal are taken off; one whose note changed without a refusal goes on
			// in this part, its note as seen now)
			if refused, refusals := recheckRefusals(r, seenRec, sentBeforeRefusal); len(refused) > 0 {
				gate.Unlock()
				for i, it := range refused {
					k, rr := str(it["id"]), refusals[i]
					rr["company"], rr["port"] = company, port
					results = append(results, rr)
					delete(sending, k)
					writeLog("  voucher " + k + ": NOT SENT: " + str(rr["message"]))
				}
				pq.drop(refused)
				p["inflight"] = []any{}
				save()
				continue
			}
			r.onHold = func(unsent []M) {
				gone := map[string]bool{}
				for _, x := range unsent {
					gone[str(x["id"])] = true
				}
				keep := []any{}
				for _, x := range arr(p["inflight"]) {
					if !gone[str(x)] {
						keep = append(keep, x)
					}
				}
				p["inflight"] = keep
				if save() == nil {
					_ = durableFlushNow(filepath.Join(dir, "progress.json"))
				}
			}
			o = sendImport(port, company, jobID, r)
			if len(o.rest) > 0 { // 2.5.40: not sent (the counter not known): first in the queue for the next part
				r = r.without(o.rest)
				for _, x := range o.rest {
					delete(sending, str(x["id"]))
				}
			}
			if o.readBackAgain != nil {
				again = append(again, o.readBackAgain)
			}
			if o.err == nil {
				o.results = healMissingLedgers(port, company, jobID, guid, r.without(o.unsent), o.results) // 2.5.38 (heal2538.go): in this run, once
			}
			r.onHold = nil
			gate.Unlock()
		}
		// 2.5.34 (the review of 3287e9cbf; vchno2534.go): entries of a type Tally numbers by hand that no read of Tally gives
		// a number were not sent (Tally would only set a copy aside): their own result now; the rest of the part as sent
		// (re-review F1) taken off the queue at once, as a refusal: never held again (nor asked again) while Tally is not
		// reached, and the part's pace learned from what went
		if len(o.unsent) > 0 {
			pq.drop(o.unsent)
			r = r.without(o.unsent)
			var inflight []any
			for _, it := range r.items {
				inflight = append(inflight, str(it["id"]))
			}
			p["inflight"] = inflight
			for _, x := range o.unsent {
				delete(sending, str(x["id"]))
				results = append(results, x)
				writeLog("  voucher " + str(x["id"]) + ": NOT SENT: " + str(x["message"]))
			}
			if len(r.items) == 0 {
				p["message"] = sendingLine(minI(len(results)+1, total), total)
				save()
				continue
			}
		}
		reached := o.err == nil || tallyNoAnswer(o.err)
		if !reached {
			p["inflight"] = []any{}
		} // linkguid.go: a part that reached Tally keeps its ids in flight until the next look confirms the company
		what := fmt.Sprintf("%d vouchers", len(r.items))
		if r.kind == "master" {
			what = "1 master"
		}
		var res []M
		var note M
		var pinErr *pinRefusedError
		switch {
		case errors.As(o.err, &pinErr):
			// round 6: the bridge refused the request itself (not a request FinCom builds): nothing reached Tally; its
			// entries fail with the words, never waited on
			for _, it := range r.items {
				res = append(res, M{"id": it["id"], "kind": r.kind, "ok": false, "refused": true, "state": "failed", "message": o.err.Error()})
			}
			note = M{"n": len(r.items), "kind": r.kind, "seconds": 0, "refused": true, "created": 0, "altered": 0, "exceptions": 0, "ignored": 0, "errors": 0, "lastVchId": ""}
			writeLog(fmt.Sprintf("Posting job %s: request %d of %d (%s) refused by the bridge: %s", jobID, i+1, K, what, o.err.Error()))
		case o.err != nil && !tallyNoAnswer(o.err):
			// nothing reached Tally (refused here, Tally not reachable, or held after a timeout): the same request goes
			// again after a wait; nothing is recorded
			writeLog(fmt.Sprintf("Posting job %s: request %d of %d (%s) not sent: %s; waiting for Tally", jobID, i+1, K, what, tallyTrouble(o.err.Error())))
			setStatus("waiting", waitingLine(asked, o.err))
			if !pause(waitPause(round)) {
				cancelled()
				return
			}
			round++
			continue
		case o.err != nil:
			// Tally took the request and did not answer: every entry of it is unknown, recorded as sent, never sent again;
			// no checking starts (the owner's Check Tally or the next comparison settles it)
			res = unknownResults(port, company, jobID, r, o.err, o.seconds)
			note = M{"n": len(r.items), "kind": r.kind, "seconds": o.seconds, "noAnswer": true, "created": 0, "altered": 0, "exceptions": 0, "ignored": 0, "errors": 0, "lastVchId": ""}
			writeLog(fmt.Sprintf("Posting job %s: request %d of %d: %s, no answer in %.1f s (%s); outcome unknown, recorded as sent, not sent again", jobID, i+1, K, what, o.seconds, tallyTrouble(o.err.Error())))
		default:
			res, note = o.results, o.note
			exactAfterReply(company, exRewritten, res) // 2.5.27 (review F2 c)
			writeLog(fmt.Sprintf("Posting job %s: request %d of %d: %s in %.1f s (created %d, altered %d, exceptions %d, ignored %d, last Tally id %s)", jobID, i+1, K, what, o.seconds,
				toInt(note["created"]), toInt(note["altered"]), toInt(note["exceptions"]), toInt(note["ignored"]), or(str(note["lastVchId"]), "none")))
		}
		round = 0
		if offline && (o.err == nil || tallyNoAnswer(o.err)) {
			p["offlineSends"] = toInt(p["offlineSends"]) + 1 // 2.5.15 item 1: a part that reached Tally without FinCom's answer
		}
		pq.done(r, o.seconds, o.err)
		if reached && !errors.As(o.err, &pinErr) {
			held, heldAt = res, linkLook{port, company}
		} else {
			for _, x := range res {
				delete(sending, str(x["id"]))
				results = append(results, x)
			}
		}
		if r.kind == "voucher" {
			nVouchers += len(r.items)
		}
		notes = append(notes, note)
		secondsTotal += o.seconds
		p["reqs"], p["secondsTotal"] = notes, round3(secondsTotal)
		p["message"] = sendingLine(minI(len(results)+1, total), total)
		save() // the cloud hears every request as it is answered (posts_update with seq)
		i++
		// 2.5.40 (independent review, item 4): Tally took singlesLost entries sent alone in a row and answered none: the run
		// waits on Tally as for a Tally not reached, so a Tally gone quiet is never sent one entry after another
		if o.alone && tallyNoAnswer(o.err) {
			lost++
		} else if o.err == nil {
			lost, lostRound = 0, 0
		}
		if lost >= singlesLost {
			lost = 0
			writeLog(fmt.Sprintf("Posting job %s: %d entries sent alone in a row with no answer from Tally; waiting for Tally", jobID, singlesLost))
			setStatus("waiting", waitingLine(asked, o.err))
			if !pause(waitPause(lostRound)) {
				cancelled()
				return
			}
			lostRound++
		}
	}
	// linkguid.go: the last part confirmed by one more look at Tally's list (a busy Tally asked again a few times; no
	// fresh answer: the part is unconfirmed, never sent again)
	for r := 0; held != nil; r++ {
		if stopping() {
			return // in flight on the disk: unknown after the restart, never sent again
		}
		if r >= 4 || (r > 0 && !pause(time.Second)) {
			settleHeld("Tally did not give its company list right after the last part")
			save()
			break
		}
		commitHeld(postListFn())
	}
	// 2.5.40: the read backs not answered, asked once more now, after the other parts, in the posting's own turn; only
	// when every part was confirmed in the linked company (an unconfirmed part is never judged)
	if len(again) > 0 {
		if cancelled() {
			return // finish saved the results
		}
		if runEndStopFn() {
			if heldDirty {
				save() // (independent review, item 3) the last part's settled results written before the bridge stops
			}
			return
		}
		sure := true
		for _, x := range results {
			if x["unconfirmed"] == true {
				sure = false
			}
		}
		if sure {
			gate := postGate(port)
			gate.Lock()
			readBackLater(jobID, again)
			gate.Unlock()
			heldDirty = true
		}
	}
	if heldDirty {
		save()
	}
	writeLog(fmt.Sprintf("Posting job %s: %d requests, %d vouchers, %.1f s total", jobID, K, nVouchers, secondsTotal))
	// 2.2.0: the posting window, after the last request (never during the job): a1 by one FinComCompany read now, the
	// counts from Tally's replies; sent with the job's last posts_update (cloud.go)
	if K > 0 {
		jobWindow(p, notes, company, port)
	}
	// the end: "done" when anything was posted, or Tally created something of a request that needs review (neither
	// posted nor failed: "Posted N of M; K need review"); "failed" only when nothing was posted and nothing accepted (a
	// "failed" from the bridge stands in the cloud)
	okN, unknownN, reviewN, failN, acceptedN, first := 0, 0, 0, 0, 0, ""
	for _, r := range results {
		switch {
		case r["ok"] == true:
			okN++
		case r["outcomeUnknown"] == true:
			unknownN++ // sent, no answer: neither posted nor failed
		case r["needsReview"] == true:
			reviewN++
			if r["accepted"] == true {
				acceptedN++
			}
			if first == "" {
				first = str(r["message"])
			}
		default:
			failN++ // refused on the record, PostOnly, the GUID, or not sendable
			if first == "" {
				first = str(r["message"])
			}
		}
	}
	p["checking"] = false
	// (review finding 2) a no-answer entry makes the job done too: on a failed row the cloud would free its id
	if okN > 0 || acceptedN > 0 || unknownN > 0 {
		finish("done", postedLine(okN, total, reviewN, unknownN))
	} else if failN+reviewN > 0 {
		finish("failed", jobFailedLine(failN+reviewN, total, first))
	} else {
		finish("done", postedLine(okN, total, reviewN, unknownN))
	}
}

// 2.5.40: entries sent alone (no counter) in a row with no answer before a job waits on Tally
const singlesLost = 3

// 2.5.40: the bridge stopping, as the run's end sees it (the tests' hook)
var runEndStopFn = stopping

// the lease on the company (FinCom's cloud): taken or renewed; while another bridge holds it the posting waits.
// false: the job is to stop (cancelled, or the bridge stops)
// Decision D (05-Oct-2026): the lease is taken for a posting; another bridge's READ gives way to it at its next request
// (the want is recorded in the cloud; asked again soon, LeaseWantMs); another POSTING is waited for (they serialize)
func waitLease(company string, setStatus func(string, string), pause func(time.Duration) bool) bool {
	for r := 0; ; r++ {
		ok, h := leaseTakeFor(company, "post")
		if ok {
			return true
		}
		d := waitPause(r)
		switch {
		case h.wanted:
			setStatus("waiting", "Waiting: another FinCom Bridge ("+h.who+") is reading "+company+"; it gives way to this posting at its next request — this one follows by itself")
			if w := time.Duration(keepNum("LeaseWantMs", 2000)) * time.Millisecond; w < d {
				d = w
			}
		case h.purpose == "post":
			setStatus("waiting", "Waiting: another FinCom Bridge ("+h.who+") is posting to "+company+" now — this one follows after it, by itself")
		default:
			setStatus("waiting", "Waiting: another FinCom Bridge ("+h.who+") is posting to or reading "+company+" now — this one follows by itself")
		}
		if !pause(d) {
			return false
		}
	}
}

// round 21 (2.1.10): a posting actually going on this bridge: a job whose worker is alive and is starting or sending
// (queued, running), an import request in flight, or a posting being taken from FinCom's queue. A job stopped
// part-way (interrupted) or waiting for Tally is not one: the light check is never held back by it. The postings
// themselves still go by activeJobs
func postingGoing() bool {
	if importsInFlight.Load() > 0 || postTaking.Load() || benchRunning.Load() { // round 22: the time saving too
		return true
	}
	jobsMu.Lock()
	var ids []string
	for id, alive := range jobsRunning {
		if alive {
			ids = append(ids, id)
		}
	}
	jobsMu.Unlock()
	for _, id := range ids {
		dir, err := jobDir(id)
		if err != nil {
			continue
		}
		p := readProgressNow(dir)
		if p == nil {
			return true // just started: its progress not written yet
		}
		if st := str(p["status"]); st == "queued" || st == "running" {
			return true
		}
	}
	return false
}

// 2.2.0 (plan round 20, b.4): the posting window {a0, a1, vouchersCreated, mastersCreated, guid}: a0 the ALTVCHID of the
// company check before the job, a1 the ALTVCHID of one FinComCompany read after its last request, the counts the sum
// of CREATED in Tally's replies by kind. The cloud's gap check counts FinCom's own postings by it (index.ts postWindow).
// a1 not read (Tally did not answer): no window
func jobWindow(p M, notes []any, company string, port int) {
	if _, err := companyCheck(fin, company, port); err != nil {
		writeLog("Posting job " + str(p["id"]) + ": the change numbers after the job could not be read (" + err.Error() + "); no posting window")
		return
	}
	if n := len(notes); n > 0 && truthy(obj(notes[n-1])["noAnswer"]) {
		// review Low 16: Tally may still be importing the last request: its numbers now are not the job's
		writeLog("Posting job " + str(p["id"]) + ": the last request had no answer from Tally; no posting window")
		return
	}
	a0, a1 := toI64(p["a0"]), companyAlter(company)
	vc, mc := 0, 0
	for _, x := range notes {
		n := obj(x)
		if str(n["kind"]) == "master" {
			mc += toInt(n["created"])
		} else {
			vc += toInt(n["created"])
		}
	}
	if a1 < a0 {
		writeLog(fmt.Sprintf("Posting job %s: ALTVCHID went from %d to %d during the job; no posting window", str(p["id"]), a0, a1))
		return
	}
	p["window"] = M{"a0": a0, "a1": a1, "vouchersCreated": vc, "mastersCreated": mc, "guid": str(p["windowGuid"])}
	liveAfterWindow(company, str(p["windowGuid"]), a0, a1, vc) // review M4: sources B and C skip FinCom's own entries
	writeLog(fmt.Sprintf("Posting job %s: posting window ALTVCHID %d to %d, %d voucher(s) and %d master(s) created", str(p["id"]), a0, a1, vc, mc))
}

// --- 2.5.15 item 1: FinCom asked before each part of a posting taken from its queue goes to Tally
var postOKFn = cloudPostOK

// what FinCom says of the posting now: stop ("" to go on: also when FinCom gave no clear "stop") and whether FinCom
// answered at all (reached false: no answer in 3 s, not reached, or busy)
func cloudPostOK(id string) (stop string, reached bool) {
	if !cloudOn() {
		return "", false
	}
	r := invokeCloud(M{"kind": "post_ok", "id": id}, 3)
	// review L5 (the owner's decision): 401 / 403 is FinCom refusing this bridge (its key revoked, test mode, not the main
	// bridge): a stop, said in the tray. Only no answer (a timeout, the network, FinCom busy or failing: 5xx) goes ahead
	switch {
	case r.code == 401:
		return notePostStop("FinCom refused this computer's key (it may have been removed in FinCom), so nothing more is posted. Connect FinCom Bridge to FinCom again from the tray icon, then post again from FinCom."), true
	case r.code == 403:
		why := "FinCom does not let this FinCom Bridge post (it is in test mode, or another bridge is the main one on this computer)"
		if r.json != nil && str(r.json["error"]) != "" {
			why = str(r.json["error"])
		}
		return notePostStop(strings.TrimRight(why, ". ") + ", so nothing more is posted from here."), true
	case r.code == 0 || r.code >= 500:
		return "", false
	}
	if r.code == 200 && r.json != nil {
		if v, ok := r.json["post"].(bool); ok && !v {
			return or(str(r.json["error"]), "FinCom says this posting is not to be sent"), true
		}
	}
	// an older cloud (no post_ok: 400), or any other answer: FinCom did not say stop
	return "", true
}

// review L5: a posting FinCom refused this bridge for (401 / 403), said in the tray for 10 minutes
var postStopSaid struct {
	mu    sync.Mutex
	words string
	at    time.Time
}

func notePostStop(words string) string {
	postStopSaid.mu.Lock()
	postStopSaid.words, postStopSaid.at = words, time.Now()
	postStopSaid.mu.Unlock()
	return words
}

func postStopNow() string {
	postStopSaid.mu.Lock()
	defer postStopSaid.mu.Unlock()
	if postStopSaid.words != "" && time.Since(postStopSaid.at) < 10*time.Minute {
		return "Posting stopped: " + postStopSaid.words
	}
	return ""
}

// after FinCom could not be reached, it is asked again only after this pause (each part waiting 3 s for no answer
// would hold a long posting back); the parts meanwhile go as the owner decided
var postOKOfflineGap = 15 * time.Second

// 2.5.20 P1: the wait between the asks again after FinCom could not confirm in time (tests shorten it)
var postOKUnsureWait = 10 * time.Second

// 2.5.20 P1: how many times FinCom is asked again after "could not confirm in time"
const postOKUnsureTries = 3

// FinCom's words when it could not confirm in time (tally-ingest's POST_OK_UNSURE): a pause, not a decision
func postOKUnsure(stop string) bool { return strings.Contains(stop, "could not confirm in time") }

var postOKOffline sync.Map // job id -> time.Time of the last check with no answer

// "" to send part i of n now; else why FinCom said stop. unheard: no answer from FinCom (the part, once it reaches
// Tally, is counted in the job: offlineSends, reported with posts_update, so FinCom knows once it answers again)
// waited: FinCom was asked again after "could not confirm in time" (the caller looks again at a cancel, the bridge
// stopping and the lease before sending); halt (a cancel or the bridge stopping) ends the asking again at once
func checkCloudBeforeSend(jobID string, i, n int, halt func() bool) (stop string, unheard, waited bool) {
	if v, ok := postOKOffline.Load(jobID); ok && time.Since(v.(time.Time)) < postOKOfflineGap {
		return "", true, false
	}
	stop, reached := postOKFn(jobID)
	// 2.5.20 P1 (the owner's decision of 23-Nov-2026): FinCom could not confirm in time (its database slow): asked again
	// up to 3 times, postOKUnsureWait apart (about 30 s in all), nothing sent meanwhile; a yes goes on, any other stop or
	// still unsure stops as before; no answer at all goes ahead as before (the owner's "Then go ahead")
	for try := 1; try <= postOKUnsureTries && stop != "" && postOKUnsure(stop); try++ {
		if try == 1 {
			writeLog(fmt.Sprintf("Posting job %s: FinCom could not confirm in time before part %d of %d; asked again (up to %d times, %s apart), nothing sent meanwhile", jobID, i, n, postOKUnsureTries, postOKUnsureWait))
		}
		waited = true
		for end := time.Now().Add(postOKUnsureWait); time.Now().Before(end); {
			if halt != nil && halt() {
				return "", false, true // the caller sees the cancel or the stop
			}
			time.Sleep(minDur(100*time.Millisecond, time.Until(end)))
		}
		if halt != nil && halt() {
			return "", false, true
		}
		stop, reached = postOKFn(jobID)
	}
	if stop != "" {
		postOKOffline.Delete(jobID)
		writeLog(fmt.Sprintf("Posting job %s: FinCom said to stop before part %d of %d: %s; nothing more is sent to Tally", jobID, i, n, stop))
		return stop, false, waited
	}
	if !reached {
		if _, was := postOKOffline.Load(jobID); !was {
			writeLog(fmt.Sprintf("Posting job %s: FinCom's cloud could not be reached before part %d of %d; what is on this computer is posted (the owner's decision), and FinCom is told when it answers again", jobID, i, n))
		}
		postOKOffline.Store(jobID, time.Now())
		return "", true, waited
	}
	if _, was := postOKOffline.LoadAndDelete(jobID); was {
		writeLog(fmt.Sprintf("Posting job %s: FinCom's cloud answers again (before part %d of %d)", jobID, i, n))
	}
	return "", false, waited
}

// the posting is one taken from FinCom's queue (the list of them on this computer: an older payload has no mark)
func cloudPostsHas(id string) bool {
	for _, l := range strings.Split(readTextBak(cloudPostsFile(), nil), "\n") {
		if strings.TrimSpace(l) == id {
			return true
		}
	}
	return false
}

// the part's vouchers refused on the record now (sent from this computer since the job's check), with their refusals.
// Review: only those; one whose note changed but gives no refusal now (its note gone again) stays in the part, its note
// as seen now
func recheckRefusals(r importReq, seen map[string]string, refuse func(id any, xml string) M) (refused, refusals []M) {
	for _, it := range sentSinceCheck(r, seen) {
		k := str(it["id"])
		if rr := refuse(k, str(it["xml"])); rr != nil {
			refused, refusals = append(refused, it), append(refusals, rr)
		} else {
			key := acceptedKey(k, str(it["xml"]))
			seen[key] = recSig(acceptedInfo(key))
		}
	}
	return
}

// audit fix: a record note as the job's check saw it ("" when there was none)
func recSig(a M) string {
	if a == nil {
		return ""
	}
	return jsonText(a)
}

// the vouchers of the part whose record changed since the job's check (sent from this computer meanwhile); masters and
// vouchers the check did not see are never refused here
func sentSinceCheck(r importReq, seen map[string]string) []M {
	if r.kind != "voucher" {
		return nil
	}
	var out []M
	for _, it := range r.items {
		key := acceptedKey(str(it["id"]), str(it["xml"]))
		was, had := seen[key]
		if !had {
			continue
		}
		if a := acceptedInfo(key); a != nil && recSig(a) != was {
			out = append(out, it)
		}
	}
	return out
}
