// The copy goes to FinCom's cloud (cloud.ps1 of bridge 1.15.0): each day's day book that changed (gzip), the ledgers
// with their opening balances and groups, and the copy's state; a heartbeat; the posting queue; and the wake-up channel
// (Supabase Realtime) where FinCom's database wakes this computer the moment a posting is queued or an update asked for.
// Days waiting to go are kept in a queue on disk (cloud-out.txt in the company's folder): without internet, or with
// FinCom's cloud down, nothing is lost; it goes when it can, a little at a time.
//
// Test mode (beside bridge 1.15.0): every call says "shadow". FinCom's cloud then never hands this bridge a posting, keeps
// its heartbeat apart, and compares the days it sends with the copy bridge 1.15.0 sent instead of keeping them.
package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

// --- the computer's key (made in FinCom): kept protected for this Windows user (dpapi:) or, for the service, for this
// computer (dpapim:); never in the log
func cloudKey() string {
	for _, k := range []string{"CloudKeyGo", "CloudKey"} {
		v := cfgS(k)
		if v == "" {
			continue
		}
		if s := unprotectKey(v); s != "" {
			return s
		}
	}
	return ""
}
func cloudOn() bool { return cfgS("CloudUrl") != "" && cloudKey() != "" }

type cloudResp struct {
	code int
	json M
	err  string
}

var cloudHTTP = &http.Client{Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, MaxIdleConns: 4, IdleConnTimeout: 60 * time.Second}}

// test mode: nothing but the heartbeat goes until FinCom's cloud has answered that it keeps a test bridge's calls apart
// (an older cloud would take them as bridge 1.15.0's): shadowOK, set by the heartbeat; hello, make_main and support carry
// no books and go at once
// one call to the cloud; every call says which bridge it is (body.bridge): FinCom tells the bridges on one key apart by it
func invokeCloud(body M, timeoutSec int) cloudResp {
	body["version"] = BridgeVersion
	body["bridge"] = bridgeIdentity()
	if testMode() {
		body["shadow"] = true
		if k := str(body["kind"]); !shadowOK.Load() && k != "beat" && k != "hello" && k != "make_main" && k != "support" {
			return cloudResp{0, nil, "FinCom's cloud has not confirmed test mode yet; nothing is sent"}
		}
	}
	// 2.5.14: FinCom's cloud said it is busy (503) a moment ago: nothing is sent to it until its wait is over, but the
	// heartbeat (its own loop waits at most 30 s while the cloud is busy: beatLoop), so FinCom never shows this computer
	// offline for a busy moment and the first answer ends the wait for every call
	if left := cloudBusyLeft(); left > 0 && str(body["kind"]) != "beat" {
		return cloudResp{503, nil, cloudBusyWords}
	}
	req, _ := http.NewRequest("POST", cfgS("CloudUrl"), strings.NewReader(jsonText(cloudNames(body))))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-fincom-device", cloudKey())
	ctxC := &http.Client{Transport: cloudHTTP.Transport, Timeout: time.Duration(timeoutSec) * time.Second}
	resp, err := ctxC.Do(req)
	if err != nil {
		return cloudResp{0, nil, plainNetErr(err).Error()}
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	o := parseObj(string(b))
	if resp.StatusCode == 503 && (o == nil || truthy(o["busy"])) {
		// busy (tally-ingest: {busy: true, retry: true} with Retry-After; or no answer of its own, a gateway's 503),
		// never "this computer's key is not valid": the words are the bridge's own, the pairing is untouched, and the
		// call is made again by its caller after the wait (nothing is lost). A 503 that says something else (notReady:
		// a cloud without a migration yet) is an answer like any other: its caller's own rule, as before 2.5.14
		cloudBusyNote(resp.Header.Get("Retry-After"))
		return cloudResp{503, o, cloudBusyWords}
	}
	cloudBusyClear()
	e := ""
	if o != nil && str(o["error"]) != "" {
		e = str(o["error"])
	} else if resp.StatusCode >= 400 {
		e = fmt.Sprintf("HTTP %d", resp.StatusCode)
	}
	return cloudResp{resp.StatusCode, o, e}
}

// --- 2.5.14: FinCom's cloud busy (HTTP 503: its database could not be read just now). Every call waits: 5 s after the
// first 503, doubling to 60 s while it goes on, or the cloud's own Retry-After (seconds, 120 at most) when it is longer;
// the first answer that is not a 503 ends it. A call made meanwhile is not sent and is answered as a 503 here, so every
// caller keeps what it had to send and tries again as after any answer that did not come
const cloudBusyWords = "FinCom's cloud is busy for a moment (HTTP 503); tried again shortly by itself, nothing is lost"

var cloudBusy = struct {
	mu    sync.Mutex
	until time.Time
	n     int
}{}

func cloudBusyNote(retryAfter string) {
	cloudBusy.mu.Lock()
	if now := nowFn(); !cloudBusy.until.IsZero() && now.Before(cloudBusy.until) && cloudBusy.until.Sub(now) <= 3*time.Minute {
		// already waiting: a call that went before the wait began answers 503 too; one step per wait, never one per
		// call (calls made side by side would otherwise grow the wait at once)
		cloudBusy.mu.Unlock()
		return
	}
	d := 5 * time.Second
	for i := 0; i < cloudBusy.n && d < time.Minute; i++ {
		d *= 2
	}
	if d > time.Minute {
		d = time.Minute
	}
	if s, err := strconv.Atoi(strings.TrimSpace(retryAfter)); err == nil && s > 0 {
		if ra := time.Duration(minI(s, 120)) * time.Second; ra > d {
			d = ra
		}
	}
	first := cloudBusy.n == 0
	cloudBusy.n++
	cloudBusy.until = nowFn().Add(d)
	cloudBusy.mu.Unlock()
	if first {
		writeLog("Cloud: " + cloudBusyWords)
	}
}

func cloudBusyClear() {
	cloudBusy.mu.Lock()
	was := cloudBusy.n > 0
	cloudBusy.n, cloudBusy.until = 0, time.Time{}
	cloudBusy.mu.Unlock()
	if was {
		writeLog("Cloud: FinCom's cloud answers again")
	}
}

// how long the wait still lasts (0: none; a clock set back ends it)
func cloudBusyLeft() time.Duration {
	cloudBusy.mu.Lock()
	defer cloudBusy.mu.Unlock()
	now := nowFn()
	if cloudBusy.until.IsZero() || !now.Before(cloudBusy.until) || cloudBusy.until.Sub(now) > 3*time.Minute {
		return 0
	}
	return cloudBusy.until.Sub(now)
}

// the heartbeat's own last answer was "busy": its loop waits at most 30 s before the next (beatLoop), so FinCom (which
// shows a computer offline after 2 minutes without a beat) never shows it offline for a busy moment
var beatBusy atomic.Bool

func beatBusyPause(d time.Duration) time.Duration {
	if beatBusy.Load() && d > 30*time.Second {
		return 30 * time.Second
	}
	return d
}

// 2.5.14 (the independent review of 9d546dcb1): every company name sent to FinCom's cloud as the cloud keeps it (coTrim,
// its own rule character for character); what goes to Tally keeps Tally's own spelling (tallyCo). The body's "company",
// the names of its "companies" and its "open" list; the caller's body is not changed (a copy is sent)
func cloudNames(body M) M {
	out := M{}
	for k, v := range body {
		out[k] = v
	}
	if s, ok := body["company"].(string); ok {
		out["company"] = coTrim(s)
	}
	if l, ok := body["open"].([]any); ok {
		o := make([]any, len(l))
		for i, x := range l {
			if s, ok := x.(string); ok {
				x = coTrim(s)
			}
			o[i] = x
		}
		out["open"] = o
	}
	if l, ok := body["companies"].([]any); ok {
		o := make([]any, len(l))
		for i, x := range l {
			if m, ok := x.(M); ok {
				if s, ok := m["name"].(string); ok {
					c := M{}
					for k, v := range m {
						c[k] = v
					}
					c["name"] = coTrim(s)
					x = c
				}
			}
			o[i] = x
		}
		out["companies"] = o
	}
	return out
}

func gzipB64(t string) string {
	var b bytes.Buffer
	w := gzip.NewWriter(&b)
	_, _ = w.Write([]byte(t))
	_ = w.Close()
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

// --- the queue: days waiting to go, one a line; and a mark that the ledgers are to go
var outMu sync.Mutex

func addCloudDays(dir string, days []string) {
	if !cloudOn() || len(days) == 0 {
		return
	}
	var ok []string
	for _, d := range days {
		if d != "" {
			ok = append(ok, d)
		}
	}
	outMu.Lock()
	_ = appendText(filepath.Join(dir, "cloud-out.txt"), strings.Join(ok, "\n")+"\n")
	outMu.Unlock()
}
func setCloudLedgers(dir string) {
	if cloudOn() {
		_ = saveFile(filepath.Join(dir, "cloud-ledgers.flag"), nowS())
	}
}
func cloudQueue(dir string) []string {
	outMu.Lock()
	defer outMu.Unlock()
	var o []string
	for _, l := range strings.Split(readText(filepath.Join(dir, "cloud-out.txt")), "\n") {
		if l = strings.TrimSpace(l); re(`^\d{8}$`).MatchString(l) {
			o = append(o, l)
		}
	}
	return uniqSorted(o)
}
func removeCloudDays(dir string, sent []string) {
	left := []string{}
	for _, d := range cloudQueue(dir) {
		if !contains(sent, d) {
			left = append(left, d)
		}
	}
	outMu.Lock()
	defer outMu.Unlock()
	t := ""
	if len(left) > 0 {
		t = strings.Join(left, "\n") + "\n"
	}
	_ = saveFile(filepath.Join(dir, "cloud-out.txt"), t)
}

var (
	cloudMu      sync.Mutex // one push at a time
	cloudLinks   = map[string]bool{}
	cloudLinksAt time.Time
	cloudBack    = map[string]keepBack{}
	cloudStateAt = map[string]time.Time{}
	cloudLast    = M{"at": "", "error": "", "sentDays": 0}
	shadowStats  = M{"same": 0, "differ": 0, "new": 0, "at": ""}
)

func keptDirs() []string {
	ents, _ := os.ReadDir(syncDir())
	var o []string
	for _, e := range ents {
		if e.IsDir() {
			o = append(o, filepath.Join(syncDir(), e.Name()))
		}
	}
	return o
}

// next-bridge-248 (28-Oct-2026, staging): a company linked in FinCom a moment ago waited up to CloudLinksSec before
// anything of it went (its ledger list included). A company asked for by name (Update now: FinCom sends it right after a
// link) that is not held as linked here makes the next push ask the cloud's links again, once
var cloudLinksAgain atomic.Bool

// what the last answer of the cloud's links said, readable without cloudMu (held for a whole push)
var (
	cloudLinksMu   sync.Mutex
	cloudLinksHeld = map[string]bool{}
)

func holdLinks(m map[string]bool) {
	c := map[string]bool{}
	for k, v := range m {
		c[k] = v
	}
	cloudLinksMu.Lock()
	cloudLinksHeld = c
	cloudLinksMu.Unlock()
}

// review 2.4.8 (R1-9, R2-5): one company makes the links be asked again at most once in 15 seconds (FinCom's Update now
// after each posting to a company never linked does not re-ask the cloud at every push; a link a little later still is)
var linksAskedFor = map[string]time.Time{}

const linksAskEvery = 15 * time.Second

func resetLinksAsked() {
	cloudLinksMu.Lock()
	linksAskedFor = map[string]time.Time{}
	cloudLinksMu.Unlock()
}

func askLinksFor(company string) {
	if strings.TrimSpace(company) == "" {
		return
	}
	cloudLinksMu.Lock()
	on := cloudLinksHeld[company]
	again := !on && time.Since(linksAskedFor[company]) >= linksAskEvery
	if again {
		linksAskedFor[company] = time.Now()
		for k, at := range linksAskedFor {
			if time.Since(at) >= linksAskEvery {
				delete(linksAskedFor, k)
			}
		}
	}
	cloudLinksMu.Unlock()
	if again {
		cloudLinksAgain.Store(true)
	}
}

// under cloudMu (invokeCloudPush): the links are due when asked again, or every `every` seconds as before
func cloudLinksDue(every float64) bool {
	if cloudLinksAgain.Swap(false) {
		return true
	}
	return time.Since(cloudLinksAt).Seconds() >= every
}

func updateCloudLinks() {
	cos := []any{}
	names := map[string]bool{}
	for _, s := range openCompaniesCached() { // 2.1.3: what Tally named after the last event; Tally is not asked
		if s["skipped"] != true && s["ok"] == true {
			for _, c := range sessCompanies(s) {
				// rebuilt 2.1.4: the company's Tally GUID, as held here
				cos = append(cos, M{"name": str(c["name"]), "gstin": str(c["gstin"]), "guid": heldGUID(str(c["name"]))})
				names[str(c["name"])] = true
			}
		}
	}
	// companies kept here but not open now are asked about too
	for _, d := range keptDirs() {
		if st := readKeepState(d); st != nil && str(st["company"]) != "" && !names[str(st["company"])] {
			cos = append(cos, M{"name": str(st["company"]), "gstin": "", "guid": heldGUID(str(st["company"]))})
			names[str(st["company"])] = true
		}
	}
	if len(cos) == 0 {
		return
	}
	r := invokeCloud(M{"kind": "companies", "companies": cos}, 60)
	if r.code != 200 || r.json == nil {
		cloudLast["error"] = r.err
		return
	}
	was := map[string]bool{}
	for k, v := range cloudLinks {
		was[k] = v
	}
	for k, v := range obj(r.json["links"]) {
		cloudLinks[k] = truthy(v)
	}
	// 2.5.14: the names went cleaned (cloudNames); each is held here under the name Tally gave too
	for _, x := range cos {
		if raw := str(obj(x)["name"]); raw != "" {
			if v, ok := obj(r.json["links"])[coTrim(raw)]; ok {
				cloudLinks[raw] = truthy(v)
			}
		}
	}
	cloudLinksAt = time.Now()
	holdLinks(cloudLinks)
	// a company linked just now: everything kept for it goes
	for k, on := range cloudLinks {
		if on && !was[k] {
			dir, err := companyDir(k)
			if err != nil {
				continue
			}
			mark := filepath.Join(dir, "cloud-all.done")
			// 2.5.14: its masters are read now too (the ledgers-only run, the request as always; wakeLedgers' own rules:
			// paused, Tally closed, the debounce), so a book just linked does not wait for the night or a person's click.
			// Only for a link made while this bridge runs (FinCom said "not linked" before in this run) or one never seen
			// here before: a restart does not read every linked company's masters again
			if _, seen := was[k]; seen || !exists(mark) {
				linkedWake(k)
			}
			if exists(dir) && !exists(mark) {
				var days []string
				for _, f := range dayFiles(dir, "") {
					days = append(days, strings.TrimSuffix(filepath.Base(f), ".xml"))
				}
				addCloudDays(dir, days)
				setCloudLedgers(dir)
				_ = saveFile(mark, nowS())
				writeLog(fmt.Sprintf("Cloud: %s is linked in FinCom; sending its copy (%d days)", k, len(days)))
			}
		}
	}
}

// 2.5.14: the masters read of a company just linked, started apart from the cloud push that learnt of the link
var linkedWakeSeen func(company string) // tests: the companies woken

func linkedWake(company string) {
	if linkedWakeSeen != nil {
		linkedWakeSeen(company)
		return
	}
	go func() {
		defer func() { _ = recover() }()
		if mastersConnect(company, "linked in FinCom") {
			return // E: the masters read in full (the ledger list with them)
		}
		if r := wakeLedgers(company, "linked in FinCom", false); r["started"] != true {
			writeLog("Cloud: " + company + " is linked in FinCom; its ledger list is not read at once (" + or(str(r["why"]), "a read is going") + ")")
		}
	}()
}

func rows2(v any) []any {
	o := []any{}
	for _, x := range arr(v) {
		a := arr(x)
		if len(a) >= 2 {
			o = append(o, []any{str(a[0]), str(a[1])})
		}
	}
	return o
}

// one company's queue: ledgers first, then days, a batch at a time (a few MB at most), within a time budget
func pushCloudCompany(company, dir string, budget time.Duration) error {
	t0 := time.Now()
	lf, bf := filepath.Join(dir, "cloud-ledgers.flag"), filepath.Join(dir, "balances.json")
	notLinked := errors.New("not linked")
	// no opening balances yet: the ledgers and their groups go on their own
	if exists(lf) && !exists(bf) {
		kj, gj := readObjFile(filepath.Join(dir, "ledgers.json")), readJSONFile(filepath.Join(dir, "groups.json"))
		if kj != nil && gj != nil {
			led := []any{}
			for _, v := range kj {
				a := arr(v)
				if len(a) > 0 && str(a[0]) != "" {
					led = append(led, []any{str(a[0]), str(at(a, 1))})
				}
			}
			grp := rows2(gj)
			r := invokeCloud(M{"kind": "groups", "company": company, "ledgers": led, "groups": grp}, 120)
			if r.code == 409 {
				cloudLinks[company] = false
				return notLinked
			}
			if r.code != 200 {
				return errors.New("the ledger groups did not go: " + r.err)
			}
			_ = os.Remove(lf)
			writeLog(fmt.Sprintf("Cloud: %s: %d ledgers with their groups and %d groups sent%s", company, len(led), len(grp), shadowNote(r)))
		}
	}
	if exists(lf) && exists(bf) {
		bal := readObjFile(bf)
		if bal != nil && str(bal["from"]) != "" && str(bal["openAsOn"]) != "" {
			// every ledger in Tally goes, with its group; the opening from the balances (0 when a ledger has none)
			type row struct{ n, p, o, g, pan string }
			rows := map[string]*row{}
			var order []string
			for _, x := range arr(bal["ledgers"]) {
				l := obj(x)
				if n := str(l["name"]); n != "" {
					if rows[n] == nil {
						order = append(order, n)
					}
					rows[n] = &row{n, str(l["parent"]), str(l["open"]), "", ""}
				}
			}
			if kj := readObjFile(filepath.Join(dir, "ledgers.json")); kj != nil {
				var ks []string
				for k := range kj {
					ks = append(ks, k)
				}
				sort.Strings(ks)
				for _, k := range ks {
					a := arr(kj[k])
					n, par := str(at(a, 0)), str(at(a, 1))
					if n == "" {
						continue
					}
					if r := rows[n]; r != nil {
						if r.p == "" {
							r.p = par
						}
						r.g, r.pan = str(at(a, 3)), str(at(a, 4))
					} else {
						rows[n] = &row{n, par, "0", str(at(a, 3)), str(at(a, 4))}
						order = append(order, n)
					}
				}
			}
			led := []any{}
			for _, n := range order {
				r := rows[n]
				// name, group, opening, and (2.1.2) the ledger's GSTIN and PAN when Tally has them
				if r.g != "" || r.pan != "" {
					led = append(led, []any{r.n, r.p, r.o, r.g, r.pan})
				} else {
					led = append(led, []any{r.n, r.p, r.o})
				}
			}
			grp := rows2(readJSONFile(filepath.Join(dir, "groups.json")))
			r := invokeCloud(M{"kind": "ledgers", "company": company, "from": str(bal["from"]), "openAsOn": str(bal["openAsOn"]), "ledgers": led, "groups": grp}, 120)
			if r.code == 200 && r.json != nil && str(r.json["kept"]) != "" {
				writeLog("Cloud: " + company + ": " + str(r.json["kept"]))
			}
			if r.code == 409 {
				cloudLinks[company] = false
				return notLinked
			}
			if r.code != 200 {
				return errors.New("the ledgers did not go: " + r.err)
			}
			_ = os.Remove(lf)
		}
	}
	// 2.1.4: the ledger list (new, changed, renamed and deleted ledgers, and the groups), before the days
	if err := pushLedgerList(company, dir); err != nil {
		return err
	}
	q := cloudQueue(dir)
	pf := filepath.Join(dir, "cloud-plain.txt")
	var plain []string
	for _, l := range strings.Split(readText(pf), "\n") {
		if l = strings.TrimSpace(l); re(`^\d{8}$`).MatchString(l) {
			plain = append(plain, l)
		}
	}
	maxB := keepNum("CloudBatchKB", 3000) * 1024
	for i := 0; i < len(q) && time.Since(t0) < budget; {
		var batch []any
		var bdays []string
		size := 0
		for i < len(q) && len(batch) < 31 {
			d := q[i]
			// 2.5.15 item 2: a day file that is there but cannot be read now (another program holding it, a disk error) is
			// not an empty day: it is not sent now and stays queued, sent at the next turn (never as empty:true)
			raw, rerr := os.ReadFile(filepath.Join(dir, "days", d+".xml"))
			if rerr != nil && !os.IsNotExist(rerr) {
				writeLog("Cloud: " + company + " " + d + ": its day file could not be read (" + rerr.Error() + "); not sent now, never as an empty day")
				i++
				continue
			}
			t := dropBankDetails(strings.TrimPrefix(string(raw), "\ufeff")) // 2.4.4: a day file an older bridge wrote
			var one M
			var n int
			// packed here (gzip); a day the cloud could not open that way is sent again as plain text
			if contains(plain, d) {
				b := base64.StdEncoding.EncodeToString([]byte(t))
				one, n = M{"day": d, "b64": b}, len(b)
			} else {
				g := gzipB64(t)
				one, n = M{"day": d, "gz": g}, len(g)
			}
			// round 10: n = the vouchers read; empty:true ONLY for a day whose answer came in full and listed none (the
			// cloud marks a day's entries deleted on empty === true alone); a day file with no mark of a full read goes
			// as readFailed:true, empty:false (the cloud marks nothing)
			one["n"] = countVouchers(t)
			if t == "" {
				// 2.5.15 (review M2): empty:true only for a day file that is there and empty; a missing one is not read
				if rerr == nil && exists(dayFullMark(dir, d)) {
					one["empty"] = true
				} else {
					one["empty"], one["readFailed"] = false, true
				}
			}
			if len(batch) > 0 && size+n > maxB {
				break
			}
			batch, bdays = append(batch, one), append(bdays, d)
			size += n
			i++
		}
		if len(batch) == 0 {
			break // 2.5.15: only days whose files could not be read were left (sent at the next turn)
		}
		r := invokeCloud(M{"kind": "days", "company": company, "days": batch}, 180)
		if r.code == 409 {
			cloudLinks[company] = false
			return notLinked
		}
		if r.code != 200 {
			return errors.New("days did not go: " + r.err)
		}
		done := strs(r.json["done"])
		if testMode() {
			noteShadowDays(company, dir, r.json)
		}
		// a day the cloud could not open (gzip): sent again as plain text; any other refusal is logged and left out
		var again, dropped []string
		for _, x := range arr(r.json["bad"]) {
			b := obj(x)
			if b == nil {
				continue
			}
			d := str(b["day"])
			if re(`gzip|checksum|corrupt|invalid`).MatchString(str(b["error"])) && !contains(plain, d) {
				again = append(again, d)
			} else {
				dropped = append(dropped, d)
				writeLog("Cloud: " + company + " " + d + " was not taken: " + str(b["error"]))
			}
		}
		if len(again) > 0 {
			plain = uniqSorted(append(plain, again...))
			_ = saveFile(pf, strings.Join(plain, "\r\n")+"\r\n")
			writeLog(fmt.Sprintf("Cloud: %s: %d day(s) go again as plain text", company, len(again)))
		}
		removeCloudDays(dir, append(append([]string{}, done...), dropped...))
		all := append(append(append([]string{}, done...), dropped...), again...)
		if len(again) > 0 {
			i = len(q)
		}
		cloudLast["sentDays"] = toInt(cloudLast["sentDays"]) + len(all)
		if len(all) < len(batch) {
			return fmt.Errorf("only %d of %d days were taken", len(all), len(batch))
		}
	}
	return nil
}
func at(a []any, i int) any {
	if i < len(a) {
		return a[i]
	}
	return nil
}

// test mode: what FinCom's cloud found comparing the days sent here with bridge 1.15.0's copy. A day that differs is
// compared again a little later (bridge 1.15.0 may not have sent the same change yet), three times, before it is reported
func noteShadowDays(company, dir string, j M) {
	same, differ, nw := strs(j["same"]), strs(j["differ"]), len(strs(j["new"]))
	rf := filepath.Join(dir, "shadow-recheck.json")
	rc := readObjFile(rf)
	if rc == nil {
		rc = M{}
	}
	for _, d := range same {
		delete(rc, d)
	}
	var still, again []string
	for _, d := range differ {
		n := toInt(obj(rc[d])["n"]) + 1
		if n >= 3 {
			still = append(still, d)
			delete(rc, d)
		} else {
			rc[d] = M{"n": n, "at": time.Now().Add(time.Duration(keepNum("ShadowRecheckSec", 120)) * time.Second).Format("2006-01-02T15:04:05")}
			again = append(again, d)
		}
	}
	_ = saveFile(rf, jsonText(rc))
	shadowStats["same"] = toInt(shadowStats["same"]) + len(same)
	shadowStats["differ"] = toInt(shadowStats["differ"]) + len(still)
	shadowStats["new"] = toInt(shadowStats["new"]) + nw
	shadowStats["at"] = nowS()
	msg := fmt.Sprintf("Shadow check: %s: %d day(s) the same as bridge 1.15.0's copy in the cloud", company, len(same))
	if len(again) > 0 {
		msg += fmt.Sprintf(", %d not the same yet (compared again in a moment: bridge 1.15.0 may not have sent it yet)", len(again))
	}
	if len(still) > 0 {
		msg += fmt.Sprintf(", %d STILL DIFFERENT after 3 checks (%s)", len(still), strings.Join(still[:minI(10, len(still))], ", "))
		shadowStats["lastDifferent"] = strings.Join(still[:minI(10, len(still))], ", ")
	}
	if nw > 0 {
		msg += fmt.Sprintf(", %d not in the cloud yet", nw)
	}
	writeLog(msg)
	_ = saveFile(sp("shadow-check.json"), jsonText(shadowStats))
}

// the days to compare again, when their time has come
func shadowRecheckDue(dir string) {
	rf := filepath.Join(dir, "shadow-recheck.json")
	rc := readObjFile(rf)
	var due []string
	for d, v := range rc {
		if t, ok := parseTime(str(obj(v)["at"])); ok && time.Now().After(t) {
			due = append(due, d)
		}
	}
	if len(due) > 0 {
		addCloudDays(dir, due)
		for _, d := range due {
			obj(rc[d])["at"] = time.Now().Add(time.Hour).Format("2006-01-02T15:04:05")
		}
		_ = saveFile(rf, jsonText(rc))
	}
}
func shadowNote(r cloudResp) string {
	if testMode() {
		return " (test mode: compared, not kept)"
	}
	return ""
}

// next-fix-company-check: the companies this user's own Tally named open since their state last went to FinCom. A
// bridge whose Tally has not the company open never sends its copy's state: an old copy (another login's on a shared
// computer) overwrote the state, and the trouble, of the bridge that reads the company
var (
	stateOpenMu sync.Mutex
	stateOpen   = map[string]bool{}
)

func stateSeenOpen(company string) {
	stateOpenMu.Lock()
	stateOpen[companyKey(company)] = true
	stateOpenMu.Unlock()
}

// the copy's state for FinCom, once a minute at most, only when this user's Tally named the company open since the last
func pushCloudState(company, dir string) {
	if t, ok := cloudStateAt[company]; ok && time.Since(t).Seconds() < float64(keepNum("CloudStateSec", 60)) {
		return
	}
	stateOpenMu.Lock()
	seen := stateOpen[companyKey(company)]
	stateOpenMu.Unlock()
	if !seen {
		return
	}
	m := readObjFileBak(filepath.Join(dir, "manifest.json"))
	if m == nil {
		return
	}
	st := M{"phase": m["phase"], "from": m["from"], "to": m["to"], "doneTo": m["doneTo"], "seen": m["seen"], "skipped": arr(m["skipped"]), "trouble": m["trouble"], "bridge": BridgeVersion,
		"queue": len(cloudQueue(dir)), "computer": computerName()}
	if r := invokeCloud(M{"kind": "state", "company": company, "state": st}, 30); r.code == 200 {
		cloudStateAt[company] = time.Now()
		stateOpenMu.Lock()
		delete(stateOpen, companyKey(company))
		stateOpenMu.Unlock()
	}
}

// every turn: all companies kept here, whether open in Tally or not (sending needs no Tally); returns the days waiting
func invokeCloudPush() int {
	for _, d := range keptDirs() {
		bankCleanOnce(d) // 2.4.4 (review 244 R2-L1): once per company folder
	}
	if !cloudOn() {
		return 0
	}
	cloudMu.Lock()
	defer cloudMu.Unlock()
	if cloudLinksDue(float64(keepNum("CloudLinksSec", 300))) {
		updateCloudLinks()
	}
	left := 0
	for _, d := range keptDirs() {
		st := readKeepState(d)
		if st == nil || str(st["company"]) == "" {
			continue
		}
		co := str(st["company"])
		if !cloudLinks[co] {
			continue
		}
		if testMode() {
			shadowRecheckDue(d)
		}
		bk, had := cloudBack[co]
		if had && time.Now().Before(bk.until) {
			left += len(cloudQueue(d))
			continue
		}
		err := pushCloudCompany(co, d, time.Duration(keepNum("CloudBudgetSec", 30))*time.Second)
		if err == nil {
			pushCloudState(co, d)
			delete(cloudBack, co)
			cloudLast["error"], cloudLast["at"] = "", nowS()
		} else if err.Error() != "not linked" {
			n := 1
			if had {
				n = bk.n + 1
			}
			w := math.Min(1800, 30*math.Pow(2, float64(n)))
			cloudBack[co] = keepBack{n, time.Now().Add(time.Duration(w) * time.Second)}
			cloudLast["error"] = err.Error()
			writeLog(fmt.Sprintf("Cloud: %s: %s - trying again in %ds; nothing is lost", co, err.Error(), int(w)))
		}
		left += len(cloudQueue(d))
	}
	links := M{}
	for k, v := range cloudLinks {
		links[k] = v
	}
	_ = saveFile(sp("cloud-status.json"), jsonText(M{"at": nowS(), "lastSent": cloudLast["at"], "error": cloudLast["error"], "sentDays": cloudLast["sentDays"], "waiting": left, "links": links}))
	return left
}

// from FinCom: connect this computer (the key made in FinCom) or disconnect it
func setCloudLink(o M) (M, error) {
	// round 22 (the 2.1.10 reviews' Medium 1 / S1): unlinked or linked anew, the trial tools are off until the (new)
	// cloud's answer says on
	if truthy(o["off"]) {
		trialToolsOff("this computer was disconnected from FinCom")
	} else {
		trialToolsOff("the link to FinCom's cloud is being changed")
	}
	if truthy(o["off"]) {
		setCfg("CloudKey", "")
		setCfg("CloudKeyGo", "")
		saveConfig()
		writeLog("Cloud: this computer was disconnected from FinCom")
		return M{"ok": true, "connected": false}, nil
	}
	u, key := str(o["url"]), str(o["key"])
	// only FinCom's own cloud (the live database, and the test site's): the books go nowhere else
	if !re(`^https://(nrtczucrlgalvtojwoes|qbocskaiewaxqcvaunzc)\.supabase\.co/functions/v1/tally-ingest$`).MatchString(u) && !(isFake() && re(`^http://127\.0\.0\.1:\d+/`).MatchString(u)) {
		return nil, errors.New("That is not FinCom's cloud address.")
	}
	if !re(`^fcd_[0-9a-f]{48}$`).MatchString(key) {
		return nil, errors.New("That is not a FinCom computer key.")
	}
	// next-fix-bridge-rekey (for 2.5.28; staging 14-Dec-2026): a key is taken only when it can be kept. Settings that cannot
	// be saved (this login may not write the file, or it could not be read and is not written over) lost the key and the
	// bridge's id at the next start of the bridge, which came back as a new bridge the page gave yet another key. Asked
	// before FinCom hears of the key, so it is never bound to a bridge that would lose it (the settings saved as they are)
	if err := saveConfigErr(); err != nil {
		writeLog("Cloud: a new computer key was not taken: the settings cannot be saved (" + err.Error() + ")")
		return nil, keyNotTaken("FinCom Bridge cannot save its settings (" + err.Error() + "), so it would lose this computer key when it next starts. Check that this Windows login may change the file, then connect again.")
	}
	oldU, oldK, oldG := cfg("CloudUrl"), cfg("CloudKey"), cfg("CloudKeyGo")
	oldPlain := cloudKey()
	pk, err := protectKey(key)
	if err != nil {
		return nil, err
	}
	setCfg("CloudUrl", u)
	setCfg("CloudKey", "")
	setCfg("CloudKeyGo", pk)
	// final review M3: a NEW key for this bridge (its member's FinCom page made it, e.g. to give the bridge a key of its own
	// on a computer key shared with another Windows user): the bridge, holding both keys, asks FinCom first, with the new
	// key and the old one in the body, to move its identity to the new key (FinCom's cloud only: the old key goes nowhere
	// else; never written to the log). Refused (an older cloud, or nothing to move): the hello below decides as before
	moved := false
	if oldPlain != "" && oldPlain != key && str(oldU) == u {
		m := invokeCloud(M{"kind": "own_key", "oldKey": oldPlain}, 60)
		said := "moved"
		if moved = m.code == 200 && truthy(obj(m.json)["moved"]); !moved {
			said = "not moved (" + or(m.err, fmt.Sprint("nothing to move, HTTP ", m.code)) + ")"
		}
		writeLog("Cloud: this bridge asked to move to its new computer key: " + said)
	}
	back := func() { setCfg("CloudUrl", oldU); setCfg("CloudKey", oldK); setCfg("CloudKeyGo", oldG) }
	r := invokeCloud(M{"kind": "hello", "info": M{"computer": computerName(), "user": ownerName()}}, 60)
	if r.code != 200 && !moved {
		back()
		// next-fix-bridge-rekey (review): only FinCom's own refusal (the key or this bridge refused) tells the page the key was
		// not taken (it then removes it); no answer, or a busy or failing cloud, says nothing of the kind: the key may be in use
		if r.code == 401 || r.code == 403 || (r.code == 409 && r.json != nil && truthy(r.json["idRefused"])) {
			return nil, keyNotTaken("FinCom's cloud did not accept this computer: " + r.err)
		}
		return nil, errors.New("FinCom's cloud did not accept this computer: " + r.err)
	}
	// (review) FinCom moved this bridge to the new key (own_key: moved): the old key is not its key any more, so the new
	// one is kept whatever the hello answered; FinCom confirms it at the next heartbeat
	if err := saveConfigErr(); err != nil {
		writeLog("Could not save the settings: " + err.Error())
		if !moved {
			back()
			return nil, keyNotTaken("FinCom Bridge cannot save its settings (" + err.Error() + "), so it would lose this computer key when it next starts. Check that this Windows login may change the file, then connect again.")
		}
	}
	cloudLinksAt = time.Time{}
	if r.code != 200 {
		writeLog("Cloud: moved to the new computer key; FinCom's answer to its hello did not come (" + or(r.err, fmt.Sprint("HTTP ", r.code)) + "): it confirms it at the next heartbeat")
		for _, d := range keptDirs() {
			_ = os.Remove(filepath.Join(d, "cloud-all.done"))
		}
		return M{"ok": true, "connected": true, "moved": true, "note": "Moved to the new computer key; FinCom confirms it at the next heartbeat."}, nil
	}
	// everything kept so far is queued for when its company is linked
	for _, d := range keptDirs() {
		_ = os.Remove(filepath.Join(d, "cloud-all.done"))
	}
	writeLog("Cloud: this computer is connected to " + str(r.json["firm"]) + " as \"" + str(r.json["device"]) + "\"")
	return M{"ok": true, "connected": true, "firm": r.json["firm"], "device": r.json["device"]}, nil
}

// next-fix-bridge-rekey (review): the page's key not taken, and nothing bound to it: the answer says so (notTaken), so the
// page removes the key it just made. Any other failure (no answer, a busy cloud) leaves the key alone
func keyNotTaken(msg string) error {
	writeLog("ERROR /cloudlink: " + msg)
	return &httpErr{status: 409, body: M{"ok": false, "notTaken": true, "error": msg}}
}
func cloudLinkStatus() M {
	return M{"ok": true, "connected": cloudOn(), "url": cfgS("CloudUrl"), "status": readJSONFile(sp("cloud-status.json"))}
}

// --- the heartbeat: every 30 seconds (CloudBeatSec), on its own, so FinCom always knows the bridge is there. It is made
// only from what the bridge already knows (Tally is asked nothing), and nothing it does waits for Tally or a posting:
// a slow Tally shows as "busy", not as a bridge gone. A beat that does not reach FinCom is tried again at the next tick
var (
	beatMu     sync.Mutex
	beatOK     time.Time // the last heartbeat the cloud answered (for the tray: "Bridge offline")
	beatFailAt time.Time // since when the heartbeat has not reached FinCom (zero: it does)
	shadowOK   atomic.Bool
	postTaking atomic.Bool
	beatNow    = make(chan struct{}, 1)
)

func beatTimes() (time.Time, time.Time) {
	beatMu.Lock()
	defer beatMu.Unlock()
	return beatOK, beatFailAt
}
func beatEvery() int { return keepNum("CloudBeatSec", 30) }

// the state of the owner's Tally overall: open, busy (open, slow to answer), or closed
func tallyOverall(sessions []M) (string, string) {
	st, since := "closed", ""
	for _, s := range sessions {
		if s["skipped"] == true {
			continue
		}
		switch str(s["tallyState"]) {
		case "open":
			st = "open"
		case "busy":
			if st != "open" {
				st = "busy"
				if b, t := tallyBusy(toInt(s["port"])); b {
					since = t.Format("2006-01-02T15:04:05")
				}
			}
		}
	}
	return st, since
}

func beatLoop() {
	sleepOrStop(3 * time.Second)
	fails := 0
	for !stopping() {
		noteBeat() // 2.5.10: the loop's progress, for the watchdogs (selfheal.go)
		before, _ := beatTimes()
		func() {
			defer func() {
				if r := recover(); r != nil {
					writeLog(fmt.Sprint("Heartbeat: ", r))
					crashReport("heartbeat", r)
				}
			}()
			if !cloudOn() && checkPendingCloud() == "taken" { // 2.5.16: a link carried over, once FinCom confirms it (cloudpending.go)
				writeLog("Cloud: connected to FinCom again with the link kept from before")
			}
			if cloudOn() {
				beatOnce()
				claimMainOnce()
			} else {
				trialToolsOff("this computer is not connected to FinCom") // round 22 (S1)
			}
		}()
		runAlive()
		// 2.5.10: a heartbeat that did not reach FinCom (no network, DNS, TLS, FinCom not answering) is tried again after
		// 5 s growing to 1 minute, for as long as it takes; after a sleep or a network change at once
		ok := true
		if cloudOn() {
			if after, _ := beatTimes(); !after.After(before) {
				ok = false
			}
		}
		d := beatPause(ok, fails, time.Duration(beatEvery())*time.Second)
		if ok {
			fails = 0
		} else {
			d = beatJitter(d) // review of 2.5.10 (7)
			if fails == 0 {
				beatFresh() // a connection of a network gone only times out
			}
			fails++
			d = beatBusyPause(d)
		}
		switch beatWait(d, beatNow, stopCh) {
		case "stop":
			return
		case "sleep", "network":
			fails = 0
			beatFresh()
		}
	}
}

func beatOnce() {
	sessions := openCompaniesCached()
	open, ports, tally, cos := beatParts(sessions)
	tstate, tsince := tallyOverall(sessions)
	// round 18 (the owner's addition of 04-Oct-2026): each company seen open gets the light FinComCompany request, once
	// on first sight in this run and at most every 10 minutes while it stays open (startpoint.go); nothing else is read
	startLightCheck(sessions)
	go tallyIniSeen()       // 2.4.5: a TallyPrime folder not looked at before (at most once in 10 minutes; no request to Tally)
	go tallyIniRecheckDue() // ROUND 103 (1a): every known tally.ini looked at again, read only, at the start and every 6 h
	r := invokeCloud(beatBody(tally, tstate, tsince, open, ports, cos), 10)
	beatBusy.Store(r.code == 503 && r.err == cloudBusyWords) // 2.5.14
	// the owner's condition (Fix 2c): FinCom refused this computer key the bridge's id: its words in the tray and the log
	if r.code == 409 && r.json != nil && truthy(r.json["idRefused"]) {
		setIdRefused(str(r.json["error"]))
	} else if r.code == 200 {
		setIdRefused("")
	}
	if r.code != 200 || r.json == nil {
		// round 22 (the 2.1.10 reviews' Medium 1 / S1): no current "on" from FinCom: the trial tools are off at once
		trialToolsOff("FinCom's answer to the heartbeat did not come: " + or(r.err, fmt.Sprint("HTTP ", r.code)))
	}
	if r.code == 200 && r.json != nil {
		applyTrialTools(r.json) // round 21: the owner's "Trial tools on this computer" (absent: off)
		if testMode() && !truthy(r.json["shadow"]) {
			if shadowOK.Swap(false) || beatMissedSince().IsZero() {
				writeLog("Test mode: FinCom's cloud does not keep a test bridge apart yet, so nothing is sent to it (only the heartbeat)")
			}
			beatMu.Lock()
			if beatFailAt.IsZero() {
				beatFailAt = time.Now()
			}
			beatMu.Unlock()
			return
		}
		shadowOK.Store(true)
		applyReadControl(r.json)    // FinCom's stop or resume of reading on this computer
		noteTellNamed(r.json)       // 2.5.22: the linked companies FinCom named (tell2522.go: the only names skip and numbersWhy carry)
		applyBooksFrom(r.json)      // 2.5.1: FinCom's first day of its book of each open company, the ledger requests' period (booksfrom.go)
		applyRelease(r.json)        // the version this computer may take (update.go)
		applyCloudSettings(r.json)  // round 15: PostOnly and the batch sizes set in FinCom
		applyAutoUpdateOn(r.json)   // review S4: the owner turns automatic updates on again
		applyRecorderSource(r.json) // 2.2.0: where the recorder's changes come from (the owner's choice; absent: the setting)
		applyHeldLines(r.json)      // 2.2.2: the lines FinCom holds without their entry, asked of Tally again
		applyRefetch(r.json)        // after 2.3.0: this bridge's own held lines FinCom asks for again (body missing, placeholder GUID)
		applyLedgersWanted(r.json)  // 2.3.1: the ledgers FinCom holds an entry for, asked of the own Tally by name (ledchanges.go)
		applyFastEntries(r.json)    // 2.5.41: FinCom switches the fast read (30 days at once) for this computer (fastentries.go)
		applyPeriodDays(r.json)     // 2.4.5: the days of the period the person chose that FinCom still lacks (daypull.go)
		// made the main bridge on FinCom's Tally page: this test bridge switches itself to main, once
		if testMode() && truthy(r.json["makeMain"]) && makeMainSeen.CompareAndSwap(false, true) {
			writeLog("FinCom made this the main bridge")
			if err := switchToMain(false); err != nil {
				writeLog("Switching to the main bridge: " + err.Error())
			}
		}
		// another bridge is the main one on this computer: this one reads only (said once in the log)
		if !testMode() {
			// L2: FinCom's "Changes only" for this bridge, kept in the settings until FinCom answers without it
			if on := truthy(r.json["changesOnly"]); on != cfgB("ChangesOnly") {
				setCfg("ChangesOnly", on)
				saveConfig()
				if on {
					writeLog("FinCom: " + changesOnlyText + " Kept in the settings.")
				} else {
					writeLog("FinCom: changes only is off; this bridge may post again")
				}
			}
			if truthy(r.json["notMain"]) {
				noteNotMain(str(r.json["error"]), true)
			} else {
				clearNotMainByBeat()
			}
		}
		beatMu.Lock()
		was := beatFailAt
		beatOK, beatFailAt = time.Now(), time.Time{}
		beatMu.Unlock()
		if !was.IsZero() {
			writeLog(fmt.Sprintf("Heartbeat: FinCom reached again (not reached for %s)", time.Since(was).Round(time.Second)))
		}
		setCloudWake(obj(r.json["wake"]))
		// FinCom's last-activity signal (for the nightly catch-up), and clients opened in FinCom (the fallback for the
		// wake-up channel)
		if a := str(r.json["activityAt"]); a != "" {
			noteCloudUse(a)
		}
		if o := obj(r.json["opened"]); len(o) > 0 {
			go openedFromBeat(o)
		}
		if o := obj(r.json["ledgers"]); len(o) > 0 {
			go ledgersFromBeat(o)
		}
		// 2.5.2: a person's click for the stock (the fallback for the wake-up channel; each click taken once, stock.go)
		if o := obj(r.json["stock"]); len(o) > 0 {
			stockFromBeat(o)
		}
		// 2.5.36: the stock positions, only while FinCom's cloud switches them on for this computer (off by default)
		stockPosSwitch(truthy(r.json["stockPos"]))
		// 2.5.39: the companies whose held entries Tally may keep in its Import Exceptions (none: nothing asked)
		parkedAskFromBeat(strs(r.json["parkedAsk"]))
		// Update now pressed in FinCom on another computer; postings waiting: started, never waited for here. Neither is
		// stopped by "Pause background reading"
		// 2.5.31 (the owner's "Ok" of 16-Dec-2026): {companies:[…]} from a cloud that knows what was pressed: those only;
		// plain true (an older cloud, or a press from an older FinCom): every company open, as before
		if un := r.json["updateNow"]; truthy(un) {
			cos, press := strs(obj(un)["companies"]), strs(obj(un)["press"])
			go wakeUpdateFor(cos, press)
		}
		if toInt(r.json["posts"]) > 0 && cfgB("AllowImport") && readOnlyWhy() == "" && postTaking.CompareAndSwap(false, true) {
			go func() { defer postTaking.Store(false); cloudPostTake() }()
		}
		return
	}
	beatMu.Lock()
	first := beatFailAt.IsZero()
	if first {
		beatFailAt = time.Now()
	}
	beatMu.Unlock()
	if first { // said once; tried again quietly every 30 seconds
		writeLog("Heartbeat: FinCom could not be reached (" + r.err + "); tried again every " + fmt.Sprint(beatEvery()) + " s, nothing is lost")
	}
}

// round 21 (2.1.10): one light check at a time (the heartbeat turns every 30 s; a check waiting on a slow Tally is not
// joined by another); lightWG lets a stop (and a test) wait for the one going
var (
	lightBusy atomic.Bool
	lightWG   sync.WaitGroup
)

func startLightCheck(sessions []M) {
	if !lightBusy.CompareAndSwap(false, true) {
		return
	}
	lightWG.Add(1)
	go func() {
		defer func() {
			if r := recover(); r != nil {
				writeLog(fmt.Sprint("Light check: ", r))
				crashReport("light_check", r)
			}
			lightBusy.Store(false)
			lightWG.Done()
		}()
		lightCheckOpen(sessions)
	}()
}

// the heartbeat's open companies, ports, whether Tally is open, and its companies[]
func beatParts(sessions []M) (open, ports []any, tally bool, cos []any) {
	open, ports = []any{}, []any{}
	for _, s := range sessions {
		// 2.5.3: why each port stands as it does (reason), and whether its owner is unknown
		pe := M{"port": toInt(s["port"]), "ok": s["ok"] == true, "skipped": s["skipped"] == true, "n": len(sessCompanies(s)), "error": cut(str(s["error"]), 120), "state": str(s["tallyState"]), "reason": portReason(s), "owner": str(s["owner"])}
		// 2.5.8: when Tally last answered the company list on this port, and what it named (nocompany258.go, 4)
		if at, l := askFields(s); l != "" {
			pe["askedAt"], pe["list"] = at, l
		}
		ports = append(ports, pe)
		if s["skipped"] == true {
			continue
		}
		if s["ok"] == true {
			tally = true
			for _, c := range sessCompanies(s) {
				open = append(open, str(c["name"]))
			}
		}
	}
	return open, ports, tally, beatCompanies(sessions, open)
}

// round 21 (2.1.10): the heartbeat's companies[]: every company open in Tally (kept or not), then each kept company
// not open now. Each with {name, open, at, phase, waiting, lastRead} (the kept copy's; empty when not kept), its guid,
// altvchid and altmstid from its last light check in this run (null when not known), and recorderSeen (the add-on's
// holding file written in the last 7 days). FinCom's cloud reads the starting point and the gap from these
func beatCompanies(sessions []M, open []any) []any {
	kept := map[string]string{} // companyKey -> its kept folder
	var keptNames []string
	for _, d := range keptDirs() {
		if st := readKeepState(d); st != nil && str(st["company"]) != "" {
			k := companyKey(str(st["company"]))
			if _, had := kept[k]; !had {
				kept[k] = d
				keptNames = append(keptNames, str(st["company"]))
			}
		}
	}
	guidOf := map[string]string{}
	liveOf := map[string][]string{} // linkguid.go: every GUID an open company of that name has in Tally's list now
	ownOpen := map[string]bool{}    // linkguid.go: open in a Tally a posting would use (with a GUID or none)
	listedNoBF := map[string]bool{} // 2.5.13: listed by this user's Tally without a BOOKSFROM
	blind := ownersUntold(sessions)
	for _, s := range sessions {
		for _, c := range sessCompanies(s) {
			if s["ok"] == true && s["skipped"] != true && tallyToPost(s, blind) {
				ownOpen[companyKey(str(c["name"]))] = true
			}
			if g := str(c["guid"]); g != "" && tallyToPost(s, blind) {
				guidOf[companyKey(str(c["name"]))] = g // (only from a Tally a posting would use)
				// only from a Tally a posting would use (this user's own; linkguid.go tallyToPost)
				if s["ok"] == true && s["skipped"] != true && tallyToPost(s, blind) && !contains(liveOf[companyKey(str(c["name"]))], g) {
					liveOf[companyKey(str(c["name"]))] = append(liveOf[companyKey(str(c["name"]))], g)
				}
			}
			if s["skipped"] != true && tallyToPost(s, blind) && !isTallyDate(normDate(str(c["booksFrom"]))) {
				listedNoBF[companyKey(str(c["name"]))] = true
			}
		}
	}
	row := func(name string, isOpen bool) M {
		e := M{"name": name, "open": isOpen, "at": "", "phase": "", "waiting": 0, "lastRead": "", "altvchid": nil, "altmstid": nil}
		if d := kept[companyKey(name)]; d != "" {
			if st := readKeepState(d); st != nil {
				e["at"], e["phase"], e["waiting"], e["lastRead"] = str(st["at"]), str(st["phase"]), len(cloudQueue(d)), str(st["readAt"])
			}
		}
		cur, latestGUID := latestNumbers(name)
		g := heldGUID(name)
		if g == "" {
			g = latestGUID
		}
		if g == "" {
			g = guidOf[companyKey(name)]
		}
		e["guid"] = g
		if cur != nil {
			e["altvchid"], e["altmstid"] = toI64(cur["altvchid"]), toI64(cur["altmstid"])
		}
		seen, _ := recorderHolding(name, g)
		e["recorderSeen"] = seen
		// 2.5.13: an open company whose books' first day nobody has said (FinCom has none, Tally's list gives no BOOKSFROM):
		// said plainly, so FinCom's page shows it (the ledgers come without their openings; booksfrom.go)
		if isOpen && listedNoBF[companyKey(name)] && booksFromOf(name) == "" {
			e["booksFromWhy"] = booksFromUnknownWords
		}
		return e
	}
	cos := []any{}
	done := map[string]bool{}
	for _, o := range open {
		name := str(o)
		if name == "" || done[companyKey(name)] {
			continue
		}
		done[companyKey(name)] = true
		// linkguid.go: an open company says the GUID Tally gives it now; two open companies of one name are two rows
		// (each its GUID), so FinCom never takes one for the other
		// none: open only in a Tally a posting would not use (another Windows user's, or one whose owner Windows cannot
		// tell), or this user's Tally gives it no GUID: said with no GUID (never the one held here or another Tally's),
		// and not open unless this user's Tally has it
		gs := liveOf[companyKey(name)]
		if len(gs) == 0 {
			e := row(name, ownOpen[companyKey(name)])
			e["guid"] = ""
			// open only elsewhere: where and why (never its GUID), so FinCom's reason matches the bridge's own words
			// (the same port and why as the posting's words, elsewhereWords: the owner-unknown Tally first)
			if !ownOpen[companyKey(name)] {
				if why, ports := elsewhereOf(sessions, blind, func(c M) bool { return companyKey(str(c["name"])) == companyKey(name) }); why != "" {
					e["openElsewhere"] = M{"port": toInt(ports[0]), "why": why}
				}
			}
			cos = append(cos, e)
		}
		for _, g := range gs {
			e := row(name, true)
			e["guid"] = g
			cos = append(cos, e)
		}
	}
	for _, name := range keptNames {
		if !done[companyKey(name)] {
			done[companyKey(name)] = true
			cos = append(cos, row(name, false))
		}
	}
	return cos
}

// 2.3.3: the beat's recorderWaitWords: why this computer's changes wait for a look at its own Tally, and the lines
// waiting to go to FinCom (one line for the Tally page; FinCom keeps 300 characters)
func liveWaitWordsAll() string {
	var ws []string
	for _, w := range []string{earlierPageWords(), liveOwnWaitWords(), liveQueueWaitWords()} {
		if w != "" {
			ws = append(ws, w)
		}
	}
	return cutRunes(strings.Join(ws, "; "), 300)
}

// release-240 re-review M2-r: each reason the changes wait has its own start, the same for every browser (the "changes
// wait on one computer" notice joins them into its fingerprint, as a book alert joins its lines): an earlier request Tally
// is still finishing ("earlier": when it was sent), no complete look at the own Tally ("blind": when that began, kept on
// disk), a company's lines waiting ("queue": when its oldest line first passed RecorderWaitWordsSec, 30 s; kept on disk,
// reset only when that company's queue drops below the threshold, so a draining backlog keeps its start and a line
// FinCom keeps answering 'failed' does not hide a different wait). Read at each beat.
var waitQ struct {
	mu  sync.Mutex
	dir string
	m   map[string]time.Time // company -> its queue's start
}

func waitStartsFile() string { return sp("recorder-wait-starts.json") }

// a restart: the starts read again from disk (the tests)
func waitForget() {
	waitQ.mu.Lock()
	waitQ.m = nil
	waitQ.mu.Unlock()
}

func liveWaitStarts() []any {
	out := []any{}
	add := func(reason, company string, at time.Time) {
		if at.IsZero() || len(out) >= 50 {
			return
		}
		e := M{"reason": reason, "since": at.UTC().Format(time.RFC3339)}
		if company != "" {
			e["company"] = cutRunes(company, 200)
		}
		out = append(out, e)
	}
	if earlierPageWords() != "" {
		add("earlier", "", earlierOldestAt())
	}
	if liveOwnWaitWords() != "" {
		live.mu.Lock()
		at := live.ownBlindAt
		if at.IsZero() {
			at = live.ownWaitAt
		}
		live.mu.Unlock()
		add("blind", "", at)
	}
	// each company's lines: over the threshold now (its oldest line older than it), or not
	live.mu.Lock()
	liveFresh()
	after := time.Duration(keepNumZero("RecorderWaitWordsSec", 30)) * time.Second
	oldest := map[string]time.Time{}
	for _, c := range live.queue {
		if o, had := oldest[c.company]; !had || c.readAt.Before(o) {
			oldest[c.company] = c.readAt
		}
	}
	live.mu.Unlock()
	now := nowFn()
	waitQ.mu.Lock()
	if d := syncDir(); waitQ.m == nil || waitQ.dir != d {
		waitQ.dir, waitQ.m = d, map[string]time.Time{}
		for k, v := range obj(readObjFile(waitStartsFile())["queue"]) {
			if t, err := time.Parse(time.RFC3339, str(v)); err == nil {
				waitQ.m[k] = t
			}
		}
	}
	changed := false
	var cos []string
	for co, o := range oldest {
		if now.Sub(o) < after {
			continue
		}
		cos = append(cos, co)
		if _, had := waitQ.m[co]; !had {
			waitQ.m[co] = o.Add(after) // when its oldest line passed the threshold
			changed = true
		}
	}
	for co := range waitQ.m {
		if o, had := oldest[co]; !had || now.Sub(o) < after {
			delete(waitQ.m, co) // below the threshold (or empty): its next wait is a new one
			changed = true
		}
	}
	sort.Strings(cos)
	starts := map[string]time.Time{}
	for _, co := range cos {
		starts[co] = waitQ.m[co]
	}
	if changed {
		o := M{}
		for k, v := range waitQ.m {
			o[k] = v.UTC().Format(time.RFC3339)
		}
		if err := saveFile(waitStartsFile(), jsonText(M{"queue": o})); err != nil {
			writeLog("Recorder: " + waitStartsFile() + " could not be written: " + err.Error())
		}
	}
	waitQ.mu.Unlock()
	for _, co := range cos {
		add("queue", co, starts[co])
	}
	return out
}

// release-240 re-review M2: the earliest of those starts (RFC3339; "" when nothing waits), kept for the beat's readers
func liveWaitSinceAll() string { return waitSinceOf(liveWaitStarts()) }

func waitSinceOf(starts []any) string {
	first := ""
	for _, x := range starts {
		if s := str(obj(x)["since"]); first == "" || s < first {
			first = s
		}
	}
	return first
}

func beatMissedSince() time.Time { _, f := beatTimes(); return f }

// the heartbeat (2.1.3): also whether background reading is paused, since when Tally has not answered, the hour of the
// nightly catch-up, the last read of each company, and that this bridge reads Tally only after an event
func beatBody(tally bool, tstate, tsince string, open, ports, cos []any) M {
	au, rb := autoUpdateBeat()
	tport, tdata := myTallyFor(ports)
	why := tallyWhy(ports)                                                                                          // 2.5.11 (review 9): once per beat (the connection-off look reads Windows' lists and tally.ini)
	skip, numbersWhy := tellBeat()                                                                                  // 2.5.22 (tell2522.go): from what the bridge holds; nothing asked of Tally
	waitStarts := liveWaitStarts()                                                                                  // release-240 re-review M2-r: each reason's start, and the earliest
	return M{"windowsUser": ownerName(), "bridgePort": toInt(cfg("Port")), "tallyPort": tport, "dataFolder": tdata, // 2.3.0: one bridge per Windows user
		"reqs": beatReqs(), "readStopped": readStopAny(), "kind": "beat", "tally": tally, "tallyState": tstate, "busySince": tsince, "every": beatEvery(), "open": open, "ports": ports, "companies": cos,
		"tallyWhy": why, // 2.5.3: why no Tally of this user answers ("" when one does)
		// 2.5.3: the person's words while FinCom just switched on Tally's connection in tally.ini ("" otherwise)
		"tallyConnectSay": tallyConnectSay(why, tallyIniBeat()),
		// 2.5.11: why this login's Tally takes no connection, its details (owntally2511.go; null otherwise)
		"tallyOff": tallyOffBeat(why),
		"updating": keepRunning(), "dailyAt": keepDailyAt(), "nightlyAt": keepDailyAt(), "lastRun": keepLastRun(), "paused": paused(), "notAnsweringSince": notAnsweringSince(),
		"lastRead": lastReadAt(), "events": true, "computer": computerName(), "allowlist": allowListBeat(),
		"postOnly": toAny(postOnlyList()), // round 11: the companies this computer may post to (empty: any)
		"caps":     bridgeCaps(),          // 2.5.25: what this bridge takes beyond the usual ("payrollEmployees", employees2525.go)
		// 2.5.27: names in Tally that carry a hidden character, for the page's warning ([company, kind, shown, exact],
		// at most 100; exactnames2527.go exactBeat)
		"hiddenNames": exactBeat(),
		// round 15: the batch sizes applied (the file's, or FinCom's), and when FinCom last set them
		"postBatchBills": postBatchBills(), "postBatchBank": postBatchBank(), "settingsAt": cfgS("SettingsAt"),
		// round 18 (prospective only): each company's starting point, and its latest FinComCompany numbers; whether old
		// days are read at all (off by the owner's rule of 04-Oct-2026)
		"startPoint": startPointBeat(), "changeNumbers": changeNumbersBeat(), "readDays": readDaysOn(),
		// round 21 (2.1.10): whether the owner's trial tools are on here (as FinCom's last answer said)
		"trialTools": trialTools(),
		// 2.2.0: the live recorder per company (lines read, sent, waiting, the oldest waiting, the source) and its source
		"recorderState": liveBeat(), "recorderSource": recorderSource(),
		// 2.3.1 (the owner's last change): nothing is switched off by the 2-second rule any more: always {} (an older cloud
		// and page read these per company), and tallyRetry says when a request was not answered in time and when the
		// bridge tries again by itself (retry.go; null when the background requests go as normal). 2.3.2 (issue 232):
		// recorderBodyFetch carries the companies marked "entry fetch stopped: over 2 s" (slowco.go), per company
		// {off, seconds, at, why} (FinCom keeps it as recorderOff.bodies) and {company, since, timesOver, lastMs}; {} when none
		"recorderSourceB": M{}, "recorderSourceC": M{}, "recorderBodyFetch": slowBeat(), "tallyRetry": retryBeat(),
		// review M8: the add-on's file names read; review S4: whether automatic updates are on, and the last rollback
		"recorderFiles": liveFilesSeen(), "autoUpdate": au, "rolledBack": rb,
		// 2.5.4: why this bridge did or did not update: the last look (when, its words, the version offered), whether a
		// look is going on, and NoAutoUpdate (update.go updateBeat; a few short fields)
		"update": updateBeat(),
		// next-fix-read-any-bridge: why a run waits before reading, in plain words, and an Update now queued behind it (nil: none)
		"keepWait": keepWaitBeat(),
		// review H1 (2.3.1): why this computer's changes wait for a complete look at its own Tally, in plain words ("" when none)
		"recorderWaitWords": liveWaitWordsAll(), "recorderWaitSince": waitSinceOf(waitStarts), "recorderWaitStarts": waitStarts,
		// next-renumber: entries Tally may have renumbered that the bridge did not read again, in plain words (renumber.go)
		"renumberAlerts": renumBeat(),
		// next-bankdate: bank dates set in Tally that may not have reached FinCom, in plain words (bankdate.go)
		"bankAlerts": bankBeat(),
		// 2.4.5: the older entries being read for the period the person chose (per company: the day, its phase), the days to
		// upload by hand, and the ledger read's progress ("312 of 1,240"); the tally.ini step's result per file (tallyini.go)
		"periodPull": pullBeat(), "ledgerProgress": ledProgressBeat(), "tallyIni": tallyIniBeat(), "oldDaysTest": oldTestBeat(),
		// 2.5.10: each book's days as taken from FinCom's answer: started (when, the first day) or why not (pickack.go)
		"pickups": pickBeat(),
		// 2.5.10: why the last run ended and when it ran again, for 6 hours (selfheal.go; null when nothing to say)
		"lastStop": lastStopBeat(),
		// 2.5.15 item 4: this computer's record of what it sent cannot be read: posting paused, in plain words ("" when it can)
		"postedRecord": map[bool]string{true: postedUnreadableWords, false: ""}[postedRecordErr() != nil],
		// 2.5.16: postings whose progress.json cannot be read (their ids and since when)
		"postsUnreadable": progressUnreadableBeat(),
		// 2.5.16 (daypace2516.go): seconds since a key or click was last seen in Tally, on this computer's own running
		// clock (null when none in this run)
		"lastKeySec": lastKeyBeat(),
		// 2.5.16 (portwatch2516.go): this login's Tally listens on a port its tally.ini does not name ({port, iniPort,
		// words}; null when it does, or when Windows cannot tell)
		"tallyPortNotSaved": portNotSavedBeat(),
		// 2.5.22 (the owner's decision of 24-Nov-2026; tell2522.go, addonsilent2522.go): per company FinCom linked, why it
		// is not read (skip), why it has no change numbers (numbersWhy), and its add-on not heard (addonSilent); codes only
		"skip": skip, "numbersWhy": numbersWhy, "addonSilent": addonSilentBeat()}
}

// --- the posting queue (build 199): postings queued in FinCom on any computer, taken one at a time
var (
	cpMu        sync.Mutex
	cloudPosts  map[string]string
	cloudPostAt time.Time
)

func cloudPostsFile() string { return sp("cloud-posts.txt") }

// a posting's view as syncCloudPosts reads it (a hook for the tests)
var jobViewFn = jobView

// 2.5.16: postings whose progress.json is there but not read: since when
var unreadableProg = struct {
	sync.Mutex
	since map[string]time.Time
}{since: map[string]time.Time{}}

var unreadableNow = time.Now

// a posting's progress.json not read this turn: true once it has not been read for 24 hours and was moved aside
// (progress.json.bad and progress.json.bak.bad, kept), so the posting is let go; false: tried again at a later turn
func progressUnreadable(id, dir string) bool {
	now := unreadableNow()
	unreadableProg.Lock()
	t, seen := unreadableProg.since[id]
	if !seen {
		unreadableProg.since[id] = now
		t = now
	}
	unreadableProg.Unlock()
	if !seen {
		writeLog("Posting " + id + ": its progress.json could not be read (held by another program, or damaged); kept and tried again; moved aside as .bad after 24 hours if it stays so")
	}
	if now.Sub(t) < 24*time.Hour {
		return false
	}
	p := filepath.Join(dir, "progress.json")
	for _, f := range []string{p, bakOf(p)} {
		if exists(f) {
			bad := f + ".bad"
			for i := 2; exists(bad); i++ {
				bad = fmt.Sprintf("%s.bad%d", f, i)
			}
			if err := os.Rename(f, bad); err != nil {
				writeLog("Posting " + id + ": " + filepath.Base(f) + " could not be moved aside (" + err.Error() + "); tried again later")
				return false
			}
		}
	}
	writeLog("Posting " + id + ": its progress.json could not be read for 24 hours: moved aside as progress.json.bad (kept); the posting is no longer followed here (posted-ids.json still guards every entry)")
	unreadableProg.Lock()
	delete(unreadableProg.since, id)
	unreadableProg.Unlock()
	return true
}

// for the beat: [{id, since}]
func progressUnreadableBeat() []any {
	unreadableProg.Lock()
	defer unreadableProg.Unlock()
	out := []any{}
	for id, t := range unreadableProg.since {
		out = append(out, M{"id": id, "since": t.Format(time.RFC3339)})
	}
	return out
}

func getCloudPosts() map[string]string {
	if cloudPosts == nil {
		cloudPosts = map[string]string{}
		for _, l := range strings.Split(readTextBak(cloudPostsFile(), nil), "\n") { // 2.5.15: its .bak when missing
			if l = strings.TrimSpace(l); l != "" {
				cloudPosts[l] = ""
			}
		}
	}
	return cloudPosts
}
func saveCloudPosts() {
	var ks []string
	for k := range cloudPosts {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	t := ""
	if len(ks) > 0 {
		t = strings.Join(ks, "\r\n") + "\r\n"
	}
	_ = saveFileMirror(cloudPostsFile(), t) // 2.5.15 (safefile.go): the postings taken, never lost
}

func cloudPostTake() {
	if readOnlyWhy() != "" { // only the one bridge that posts takes postings
		return
	}
	// decision B (migration 55): the checks "Not in Tally - post again" asks of this bridge come with posts_take; each is
	// looked in Tally (postcheck.go) after the postings are taken; one found not there is handed back: taken again here
	if checks := cloudPostTakeJobs(); len(checks) > 0 && runPostChecks(checks) {
		cloudPostTakeJobs()
	}
}

// the postings waiting for this bridge, taken (five at most a turn); the checks the first answer carried
func cloudPostTakeJobs() (checks []any) {
	cpMu.Lock()
	defer cpMu.Unlock()
	cp := getCloudPosts()
	for i := 0; i < 5; i++ {
		// 2.5.33 (handover2533.go): asks for a stuck posting of another computer of the firm too, when it has none of its own
		r := invokeCloud(M{"kind": "posts_take", "handover": true}, 30)
		if r.code == 403 && r.json != nil && truthy(r.json["notMain"]) {
			noteNotMain(r.err, false)
			return
		}
		if i == 0 && r.code == 200 && r.json != nil {
			checks = arr(r.json["checks"])
		}
		if r.code == 200 && r.json != nil && obj(r.json["job"]) == nil && obj(r.json["handover"]) != nil {
			// the proof (Tally looks, up to two calls to FinCom) runs without the postings' lock: the reports of the
			// postings already here go on meanwhile; the lock taken again to start it, the list read afresh
			cpMu.Unlock()
			j := handoverTry(obj(r.json["handover"]))
			cpMu.Lock()
			if j != nil {
				// (re-checked under the lock: a job of it started here meanwhile is never started twice)
				cp = getCloudPosts()
				if dir, err := jobDir(str(j["id"])); err == nil && exists(filepath.Join(dir, "progress.json")) {
					writeLog("Posting " + str(j["id"]) + " taken over: already started on this computer; not started twice")
				} else {
					takeCloudJob(cp, j)
				}
			}
			return
		}
		if r.code != 200 || r.json == nil || obj(r.json["job"]) == nil {
			return
		}
		takeCloudJob(cp, obj(r.json["job"]))
	}
	return
}

// a posting FinCom's queue handed to this bridge, started (its own, or one taken over from another computer: handover)
func takeCloudJob(cp map[string]string, j M) {
	{
		pl := obj(j["payload"])
		id := str(j["id"])
		// round 7 (F2): the owner's releases ("Not in Tally — release") for the job's ids come with it
		// review M1 / L2: a posting handed back after the bridge's "not found" names the entries to send again (resendOnly):
		// only those go, never the whole posting
		// linkguid.go: the linked company's Tally GUID (migration 203); none: the posting waits ("Waiting for FinCom to
		// name the linked company"), nothing is sent
		// audit fix: on this computer's list of postings taken (cloud-posts.txt) BEFORE its worker starts: a bridge that
		// stops right after the start still reports it (refused to start: let go again below, as before)
		_, had := cp[id]
		if !had && id != "" {
			cp[id] = ""
			saveCloudPosts()
		}
		job := M{"jobId": id, "company": str(j["company"]), "guid": str(j["guid"]), "masters": arr(pl["masters"]), "vouchers": arr(pl["vouchers"]), "released": arr(j["released"]), "resendOnly": arr(j["resendOnly"]),
			"fromCloud": true}
		if age, isNum := j["ageSec"].(float64); isNum && age >= 0 {
			// next-bridge-late-recheck (latecheck.go): when FinCom queued it, on this computer's clock (FinCom's age of it)
			job["queuedAt"] = time.Now().Add(-time.Duration(age * float64(time.Second))).Format(time.RFC3339Nano)
		} // 2.5.15 item 1: FinCom is asked before each part is sent
		if ho := obj(j["handover"]); ho != nil {
			job["handover"] = ho // 2.5.33: taken over from another computer: only what FinCom names is sent, each looked for first
		}
		v, err := newPostJobFn(job)
		if err != nil {
			// linkguid.go: refused for another GUID than the one it was started for or posted into: what this computer
			// already sent of it goes with the refusal (never told "nothing reached Tally" for entries that did)
			res, done := []any{}, 0
			if err.Error() == linkedElsewhere {
				if dir, e := jobDir(id); e == nil {
					if v := jobView(dir); v != nil {
						res, done = arr(v["results"]), toInt(v["done"])
						if res == nil {
							res = []any{}
						}
					}
				}
			}
			invokeCloud(M{"kind": "posts_update", "id": id, "status": "failed", "done": done, "message": "The Tally computer could not start this posting: " + err.Error(), "results": res}, 30)
			if !had {
				delete(cp, id)
				saveCloudPosts()
			}
			return
		}
		cp[id] = "" // reported afresh, as before
		saveCloudPosts()
		writeLog(fmt.Sprintf("Posting from FinCom's queue: %v item(s) for %s (job %s)", v["total"], str(j["company"]), id))
	}
}

// the hand-out of a posting taken (the tests look at what is on the disk when it starts)
var newPostJobFn = newPostJob

// 2.5.15 item 1: how many parts sent without FinCom's answer each posting's reports have told FinCom of
var offlineTold sync.Map

// the job's status as FinCom's queue knows it (taken, running, done, failed): a posting waiting for Tally is "taken",
// with its "Waiting for Tally: ..." message
func cloudPostStatus(st string) string {
	switch st {
	case "done", "failed":
		return st
	case "waiting", "queued", "interrupted":
		return "taken"
	case "stopped":
		// 2.5.15 item 1: FinCom said stop before a part was sent: reported as taken; FinCom judges by the results and
		// items (failed when nothing reached Tally, else held for checking) and answers cancelled
		return "taken"
	}
	return "running"
}

// audit fix: a posting stopped on this computer, as FinCom's queue knows an end (the worker's own rule, jobs.go): done
// when anything of it reached Tally, else failed
func cancelledEnd(v M) string {
	for _, x := range arr(v["results"]) {
		if r := obj(x); r != nil && (r["ok"] == true || r["accepted"] == true || r["outcomeUnknown"] == true || (r["sent"] == true && r["alreadySent"] != true)) {
			return "done"
		}
	}
	return "failed"
}

// review of the audit fix: a posting stopped on this computer: an entry plainly never sent goes up as failed, "not
// sent: stopped on this computer", so FinCom frees it for posting again; what was sent stays as it was. Re-check: an
// entry is "not sent" ONLY when it was not in flight (p["inflight"]: a part that may have reached Tally before a
// restart), its state is "waiting" (not "sending") and this computer's record has no note of it; any other entry with
// no result goes up as sent with no answer (outcome unknown), so its id stays locked in FinCom and the posting ends
// done. A copy: this computer's progress.json is not changed (a retry here still sends what was not sent)
const stoppedNotSentWords = "not sent: stopped on this computer"

func cancelledNotSent(v M, dir string) M {
	had := map[string]bool{}
	for _, x := range arr(v["results"]) {
		if r := obj(x); r != nil {
			had[str(r["id"])] = true
		}
	}
	inflight := map[string]bool{}
	for _, x := range arr(v["inflight"]) {
		inflight[str(x)] = true
	}
	xmlOf := map[string]string{}
	if pay := readObjFileBak(filepath.Join(dir, "payload.json")); pay != nil {
		for _, x := range arr(pay["items"]) {
			if it := obj(x); it != nil {
				xmlOf[str(it["id"])] = str(it["xml"])
			}
		}
	}
	out := M{}
	for k, x := range v {
		out[k] = x
	}
	res := append([]any{}, arr(v["results"])...)
	var items []any
	for _, x := range arr(v["items"]) {
		e := obj(x)
		if e == nil {
			items = append(items, x)
			continue
		}
		k := str(e["id"])
		if k == "" || had[k] {
			items = append(items, e)
			continue
		}
		c := M{}
		for f, y := range e {
			c[f] = y
		}
		if !inflight[k] && str(e["state"]) == "waiting" && acceptedInfo(acceptedKey(k, xmlOf[k])) == nil {
			c["state"], c["reason"], c["notSent"] = "failed", stoppedNotSentWords, true
			res = append(res, M{"id": k, "kind": str(e["kind"]), "ok": false, "notSent": true, "state": "failed", "message": stoppedNotSentWords})
		} else {
			c["state"], c["reason"], c["outcomeUnknown"], c["sent"] = "unknown", unknownLine, true, true
			res = append(res, M{"id": k, "kind": str(e["kind"]), "ok": false, "outcomeUnknown": true, "sent": true, "state": "unknown", "message": unknownLine,
				"detail": "the posting was stopped on this computer while this entry may have been at Tally"})
		}
		items = append(items, c)
	}
	out["results"], out["items"] = res, items
	return out
}

// postings taken from the queue are followed and reported every few seconds while they run, and at once when they change
// 2.5.20 P3: a posting from FinCom's queue still waiting here for Tally is reported again this often with nothing changed
var postStillEvery = 20 * time.Minute

// when each posting of FinCom's queue was last reported (under cpMu)
var cloudPostToldAt = map[string]time.Time{}

// 2.5.20 P3: a posting waiting here for Tally is told to FinCom as taken with the bridge's own "Waiting for Tally: ..."
// words (the link's wait, "Open <company> in Tally to post ...", is said after them); any other line as it is
func cloudPostWords(st string, v M) string {
	m := str(v["message"])
	if st == "taken" && str(v["status"]) == "waiting" && m != "" && !strings.HasPrefix(m, "Waiting for ") {
		return "Waiting for Tally: " + m
	}
	return m
}

// one entry's result as FinCom keeps it (posts_update)
func cloudResultOf(r M) M {
	e := M{"id": str(r["id"]), "kind": str(r["kind"]), "ok": r["ok"] == true, "verified": r["verified"], "message": str(r["message"]), "vchNumber": str(r["vchNumber"]), "vchType": str(r["vchType"]),
		"guid": str(r["guid"]), "masterId": str(r["masterId"]), "vchDate": str(r["vchDate"]), "optional": truthy(r["optional"]), "alreadyThere": truthy(r["alreadyThere"]),
		"already": truthy(r["already"]), "checkFailed": truthy(r["checkFailed"]), "vchNo": str(r["vchNo"]),
		// rebuilt 2.1.4: sent when Tally stopped answering, being looked for by its FinCom id (state "unknown"); the
		// FinCom id found in Tally already (sameId); the company's GUID not the one held (guidMismatch)
		"outcomeUnknown": truthy(r["outcomeUnknown"]), "sameId": truthy(r["sameId"]), "guidMismatch": truthy(r["guidMismatch"]),
		// 2.5.31: Tally set it aside in its Import Exceptions (no word in its reply); the number the bridge gave it
		"parked": truthy(r["parked"]), "numberGiven": truthy(r["numberGiven"]),
		// fault 1: accepted by Tally (CREATED/ALTERED with a voucher id), not confirmed yet: never failed, never sent again
		"accepted": truthy(r["accepted"]), "lastVchId": str(r["lastVchId"]), "acceptedAt": str(r["acceptedAt"]), "held": truthy(r["held"]),
		// round 15 (03-Oct-2026): posted by Tally's reply (byReply, batchN, batchEnd, vchId only when the request held one
		// voucher), needs review (Tally's counts and words), sent without an answer, or refused on this computer's record
		"byReply": truthy(r["byReply"]), "batchN": toInt(r["batchN"]), "batchEnd": str(r["batchEnd"]), "vchId": str(r["vchId"]), "sentAt": str(r["sentAt"]), "secondsReq": num(r["secondsReq"]),
		"needsReview": truthy(r["needsReview"]), "created": toInt(r["created"]), "altered": toInt(r["altered"]), "errors": toInt(r["errors"]), "exceptions": toInt(r["exceptions"]), "ignored": toInt(r["ignored"]),
		"lineError": arr(r["lineError"]), "sent": truthy(r["sent"]), "alreadySent": truthy(r["alreadySent"]), "sentOn": str(r["sentOn"]),
		"state": itemState(r, false), "reason": map[bool]string{true: "", false: failedLine(str(r["message"]))}[r["ok"] == true],
		// linkguid.go (19-Nov-2026): where it went, the port and the company's name in Tally (the job's, for a
		// result that names none), to FinCom too, not only this computer's progress.json
		"port": toInt(r["port"]), "company": str(r["company"]), "refusedByTally": truthy(r["refusedByTally"]),
		// review: never sent (a posting stopped on this computer, or refused before any request): FinCom may free it
		"notSent": truthy(r["notSent"])}
	// 2.5.34 (vchno2534.go): why no voucher number was given, and how Tally numbers the entry's type as the bridge read it
	// for that send: only when there is one (tally-ingest keeps them only when sent)
	if w := str(r["numberWhy"]); w != "" {
		e["numberWhy"] = w
	}
	if m := str(r["numberMethod"]); m != "" {
		e["numberMethod"] = m
	}
	return e
}

func syncCloudPosts() {
	cpMu.Lock()
	defer cpMu.Unlock()
	cp := getCloudPosts()
	dirty := postsDirty.Swap(false) // a job changed (an entry finished, a wait began): reported now
	if len(cp) == 0 || (!dirty && time.Since(cloudPostAt).Seconds() < float64(keepNum("CloudPostSyncSec", 3))) {
		return
	}
	cloudPostAt = time.Now()
	for id := range cloudPostToldAt { // (2.5.20 P3: only the postings still on this computer's list)
		if _, ok := cp[id]; !ok {
			delete(cloudPostToldAt, id)
		}
	}
	for id, last := range cp {
		dir, err := jobDir(id)
		if err != nil {
			delete(cp, id)
			offlineTold.Delete(id) // review L7
			saveCloudPosts()
			continue
		}
		v := jobViewFn(dir)
		if v == nil && (exists(filepath.Join(dir, "progress.json")) || exists(bakOf(filepath.Join(dir, "progress.json")))) {
			// 2.5.16: there but not read (held by another program, or damaged): reported at a later turn, never dropped;
			// said once and in the beat; after 24 hours moved aside as .bad (kept, never deleted) and let go
			if !progressUnreadable(id, dir) {
				continue
			}
		}
		if v == nil {
			delete(cp, id)
			offlineTold.Delete(id) // review L7
			saveCloudPosts()
			continue
		}
		if str(v["status"]) == "interrupted" && readOnlyWhy() == "" {
			if r, err := resumePostJob(id); err == nil {
				v = r
			}
		}
		st := cloudPostStatus(str(v["status"]))
		if str(v["status"]) == "cancelled" {
			// audit fix: stopped on this computer (FinCom's page asked the bridge only): its last results go to FinCom
			// first, and it is let go only once FinCom took them (200), as for done and failed. Its worker still ending:
			// at the next turn. Reported as FinCom's queue knows an end: done when anything reached Tally (posted, accepted
			// or sent with no answer: never freed for posting again), else failed
			if jobAlive(id) {
				continue
			}
			v = cancelledNotSent(v, dir)
			st = cancelledEnd(v)
		}
		sig := fmt.Sprint(st, "|", v["done"], "|", v["message"], "|", v["checking"], "|", jsonText(v["items"]))
		// 2.5.20 P3: still waiting here for Tally (Tally closed, the company not open) with nothing changed: told again every
		// postStillEvery, so FinCom never puts it back as "no word for 2 hours" and shows this bridge's own words
		again := sig == last && st == "taken" && str(v["status"]) == "waiting" && jobAlive(id) && time.Since(cloudPostToldAt[id]) >= postStillEvery
		if sig == last && !again {
			continue
		}
		res := []any{}
		for _, x := range arr(v["results"]) {
			r := obj(x)
			if r == nil {
				continue
			}
			res = append(res, cloudResultOf(r))
			if e := res[len(res)-1].(M); toInt(e["port"]) == 0 || str(e["company"]) == "" {
				if toInt(e["port"]) == 0 {
					e["port"] = toInt(v["port"])
				}
				if str(e["company"]) == "" {
					e["company"] = str(v["tallyCompany"])
				}
			}
		}
		// items: every entry's state (waiting, sending, sent, in_tally, failed with its reason), for FinCom to show live
		// round 7 (F4): seq (per job, from progress.json, growing with every change) and updatedAt: the cloud ignores an
		// update whose seq is lower than the one it holds
		up := M{"kind": "posts_update", "id": id, "status": st, "done": toInt(v["done"]), "message": cloudPostWords(st, v), "results": res, "items": arr(v["items"]), "checking": v["checking"] == true,
			"seq": toInt(v["seq"]), "updatedAt": str(v["updatedAt"]),
			// round 15: every request's timing ({n, seconds, created, altered, exceptions, ignored, lastVchId}) and the total
			"reqs": arr(v["reqs"]), "secondsTotal": num(v["secondsTotal"]),
			// linkguid.go: the port and the company (its name in Tally, its GUID, and where the GUID came from) it posts to
			"port": toInt(v["port"]), "tallyCompany": str(v["tallyCompany"]), "companyGuid": str(v["companyGuid"]), "guidFrom": str(v["guidFrom"])}
		// 2.5.15 item 1: the parts sent while FinCom could not be reached (the owner's "Then go ahead"), said once it answers
		if n := toInt(v["offlineSends"]); n > 0 {
			up["offlineSends"] = n
		}
		// 2.2.0: the posting window with the job's last update (index.ts postWindow: {a0, a1, vouchersCreated,
		// mastersCreated, guid})
		if w := obj(v["window"]); w != nil && (st == "done" || st == "failed") {
			up["window"] = w
		}
		n0 := toInt(up["offlineSends"])
		if was, ok := offlineTold.Load(id); ok && was.(int) >= n0 {
			n0 = 0 // told already
		}
		r := invokeCloud(up, 30)
		if r.json != nil && (truthy(r.json["cancelled"]) || truthy(r.json["gone"])) {
			// cancelled in FinCom (or no longer there): it stops, also while it waits for Tally
			_, _ = cancelJob(id, "cancelled in FinCom")
			delete(cp, id)
			offlineTold.Delete(id) // review L7
			saveCloudPosts()
			continue
		}
		if r.code == 403 && r.json != nil && truthy(r.json["notMain"]) {
			// FinCom no longer takes this bridge's reports: another bridge is the main one now
			noteNotMain(r.err, false)
			delete(cp, id)
			offlineTold.Delete(id) // review L7
			saveCloudPosts()
			continue
		}
		if str(v["status"]) == "stopped" && r.code >= 400 && r.code < 500 && r.code != 409 && r.code != 429 {
			// 2.5.15 item 1: stopped, and FinCom does not take this bridge's report of it (another bridge's posting): ended here
			_, _ = cancelJob(id, "stopped by FinCom")
			delete(cp, id)
			offlineTold.Delete(id) // review L7
			saveCloudPosts()
			continue
		}
		if str(v["status"]) == "cancelled" && r.code >= 400 && r.code < 500 && r.code != 409 && r.code != 429 {
			// review of the audit fix: stopped on this computer, and FinCom does not take its last report (not this bridge's
			// posting any more, or no longer there): let go and said, never asked again for ever
			writeLog(fmt.Sprintf("Posting from FinCom's queue %s: stopped on this computer; FinCom did not take its last report (%d); let go", id, r.code))
			delete(cp, id)
			offlineTold.Delete(id)
			saveCloudPosts()
			continue
		}
		if r.code == 200 && n0 > 0 {
			offlineTold.Store(id, n0)
			writeLog(fmt.Sprintf("Posting from FinCom's queue %s: FinCom told of %d part(s) sent while it could not be reached", id, n0))
		}
		if r.code == 200 {
			cp[id] = sig
			cloudPostToldAt[id] = time.Now()
			if (st == "done" || st == "failed") && v["checking"] != true {
				delete(cp, id)
				offlineTold.Delete(id) // review L7
				saveCloudPosts()
				writeLog("Posting from FinCom's queue " + id + ": " + str(v["message"]))
			}
		}
	}
}

// --- the wake-up channel (1.15.0): the computer's own Realtime channel; the heartbeat's answer names it
type wakeState struct {
	mu      sync.Mutex
	info    string
	url     string
	key     string
	topic   string
	joined  bool
	kick    chan struct{}
	started bool
}

var wake = &wakeState{kick: make(chan struct{}, 1)}

func setCloudWake(w M) {
	if w == nil || str(w["topic"]) == "" || str(w["url"]) == "" {
		return
	}
	n := str(w["url"]) + "|" + str(w["topic"])
	wake.mu.Lock()
	if n == wake.info {
		wake.mu.Unlock()
		return
	}
	wake.info, wake.url, wake.key, wake.topic = n, str(w["url"]), str(w["key"]), str(w["topic"])
	start := !wake.started
	wake.started = true
	wake.mu.Unlock()
	select {
	case wake.kick <- struct{}{}:
	default:
	}
	if start {
		go wakeLoop()
	}
}
func wakeStatus() M {
	wake.mu.Lock()
	defer wake.mu.Unlock()
	return M{"on": wake.topic != "", "joined": wake.joined}
}

func wakeLoop() {
	wait := 5 * time.Second
	for !stopping() {
		wake.mu.Lock()
		u, key, topic := wake.url, wake.key, wake.topic
		wake.mu.Unlock()
		if topic == "" || !cloudOn() || cfgS("CloudWake") == "off" {
			sleepOrStop(10 * time.Second)
			continue
		}
		err := wakeSession(u, key, topic)
		wake.mu.Lock()
		wake.joined = false
		wake.mu.Unlock()
		if stopping() {
			return
		}
		if err != nil && wait <= 10*time.Second {
			writeLog("Wake-up channel: could not connect (" + err.Error() + "); the heartbeat carries on meanwhile")
		}
		if err == nil {
			wait = 5 * time.Second
		}
		select {
		case <-wake.kick:
			wait = 5 * time.Second
		case <-time.After(wait):
			wait = time.Duration(math.Min(300, wait.Seconds()*2)) * time.Second
		case <-stopCh:
			return
		}
	}
}

// one connection: join the channel, answer its heartbeat, act on each wake-up; returns when it drops or the channel changes
func wakeSession(u, key, topic string) error {
	d := websocket.Dialer{HandshakeTimeout: 10 * time.Second, Proxy: http.ProxyFromEnvironment}
	conn, _, err := d.Dial(u+"?apikey="+url.QueryEscape(key)+"&vsn=1.0.0", nil)
	if err != nil {
		return errors.New(plainNetErr(err).Error())
	}
	defer conn.Close()
	var wmu sync.Mutex
	ref := 0
	send := func(t, ev string, payload any) (string, error) {
		wmu.Lock()
		defer wmu.Unlock()
		ref++
		r := fmt.Sprint(ref)
		_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
		return r, conn.WriteMessage(websocket.TextMessage, []byte(jsonText(M{"topic": t, "event": ev, "payload": payload, "ref": r})))
	}
	joinRef, err := send("realtime:"+topic, "phx_join", M{"config": M{"broadcast": M{"self": false, "ack": false}, "presence": M{"key": ""}, "postgres_changes": []any{}, "private": false}})
	if err != nil {
		return err
	}
	done := make(chan struct{})
	defer close(done)
	go func() {
		t := time.NewTicker(25 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-done:
				return
			case <-t.C:
				if _, err := send("phoenix", "heartbeat", M{}); err != nil {
					conn.Close()
					return
				}
			case <-wake.kick:
				conn.Close() // the channel changed
				return
			case <-stopCh:
				conn.Close()
				return
			}
		}
	}()
	for {
		_ = conn.SetReadDeadline(time.Now().Add(70 * time.Second))
		_, data, err := conn.ReadMessage()
		if err != nil {
			wake.mu.Lock()
			j := wake.joined
			wake.mu.Unlock()
			if j {
				return nil
			}
			return err
		}
		m := parseObj(string(data))
		if m == nil {
			continue
		}
		if str(m["event"]) == "phx_reply" && str(m["ref"]) == joinRef {
			ok := str(obj(m["payload"])["status"]) == "ok"
			wake.mu.Lock()
			wake.joined = ok
			wake.mu.Unlock()
			if ok {
				writeLog("Wake-up channel: connected (postings and Update now reach this computer at once)")
			} else {
				writeLog("Wake-up channel: not taken by FinCom's cloud; the heartbeat carries on")
			}
			continue
		}
		if str(m["event"]) != "broadcast" || obj(m["payload"]) == nil {
			continue
		}
		wakeEvent(str(obj(m["payload"])["event"]), obj(obj(m["payload"])["payload"]))
	}
}

// one wake-up from FinCom's cloud: a posting waiting, Update now, a client opened, FinCom in use, or (2.1.4) the ledger
// list wanted ("ledgers", {company, at}: a bill's ledger chooser opened with a list older than the last posting)
func wakeEvent(ev string, inner M) {
	switch ev {
	case "post":
		writeLog("Woken by FinCom: a posting is waiting")
		noteUse()
		if why := readOnlyWhy(); why != "" {
			writeLog("Not taken here: " + why)
		} else if cfgB("AllowImport") && postTaking.CompareAndSwap(false, true) {
			go func() { defer postTaking.Store(false); cloudPostTake() }()
		}
	case "update":
		writeLog("Woken by FinCom: Update now")
		go wakeUpdate(str(inner["company"]))
	case "open":
		// a client opened in FinCom: one light update of its company (at most one every few minutes), then idle
		co := str(inner["company"])
		if a := str(inner["at"]); a != "" {
			noteCloudUse(a)
		} else {
			noteUse()
		}
		go wakeOpen(co, "opened in FinCom")
	case "active":
		if a := str(inner["at"]); a != "" {
			noteCloudUse(a)
		}
	case "ledgers":
		co := str(inner["company"])
		writeLog("Woken by FinCom: the ledger list of " + co + " wanted (the ledger chooser)")
		if a := str(inner["at"]); a != "" {
			noteCloudUse(a)
			evMu.Lock()
			if a > ledFromBeat[co] {
				ledFromBeat[co] = a // the heartbeat's copy of the same wake-up is not taken again
			}
			evMu.Unlock()
		}
		go wakeLedgers(co, "the ledger chooser opened in FinCom", false)
	case "stock":
		// 2.5.2 (the owner's decision of 30-Oct-2026): "Bring stock from Tally" clicked in FinCom (stock.go)
		co := str(inner["company"])
		writeLog("Woken by FinCom: the stock of " + co + " asked (a click on the Financial statements)")
		go stockTake(stockClickOf(co, inner))
	}
}

var (
	idRefusedMu  sync.Mutex
	idRefusedWhy string
)

func setIdRefused(why string) {
	idRefusedMu.Lock()
	defer idRefusedMu.Unlock()
	if why != idRefusedWhy && why != "" {
		writeLog("FinCom: " + why)
	}
	idRefusedWhy = why
}
func idRefused() string {
	idRefusedMu.Lock()
	defer idRefusedMu.Unlock()
	return idRefusedWhy
}
