package main

// next-fix-read-any-bridge (07-Nov-2026, staging): a run of the copier that waits before reading (someone working in
// Tally, Tally just opened, FinCom reading from Tally, a posting going, reading stopped) is said in the beat
// (keepWait: {reason, words, since, queued}), so FinCom can show it beside Update now. An Update now (or another run)
// that came in meanwhile and waits behind it is said as queued. Nothing here asks Tally anything.

import (
	"fmt"
	"sync"
	"time"
)

var (
	keepWaitMu    sync.Mutex
	keepWaitCode  string
	keepWaitLog   string
	keepWaitSince time.Time
	keepWaitUntil time.Time // 2.5.31: when the wait ends by itself (a back-off); zero when not known
)

// under the run (keepWorker): the reason code and the log's words ("" , "": not waiting)
func setKeepWait(code, words string) {
	keepWaitMu.Lock()
	defer keepWaitMu.Unlock()
	if code != keepWaitCode {
		keepWaitSince = time.Now()
	}
	if code == "" {
		keepWaitSince = time.Time{}
	}
	keepWaitCode, keepWaitLog, keepWaitUntil = code, words, time.Time{}
}

// 2.5.31: a wait that ends by itself at until (the back-off after a failure)
func setKeepWaitUntil(code, words string, until time.Time) {
	setKeepWait(code, words)
	keepWaitMu.Lock()
	keepWaitUntil = until
	keepWaitMu.Unlock()
}

// the reason code of the run's wait now ("" when no run waits)
func keepWaitWhy() string {
	keepWaitMu.Lock()
	defer keepWaitMu.Unlock()
	return keepWaitCode
}

// the person's words for a wait
func keepWaitWords(code, logWords string) string {
	switch code {
	case "userInTally":
		return "Waiting: someone is working in Tally on this computer. Reading starts once Tally has had no typing or clicks for 15 s."
	case "tallyYoung":
		return "Waiting: Tally has just opened. Reading starts once it has finished loading (about 3 minutes)."
	case "fincomReading":
		return "Waiting: FinCom is reading from Tally on this computer. Reading starts when that is done."
	case "posting":
		return "Waiting: a posting into Tally is going on. Reading starts after it."
	case "backoff":
		// 2.5.31: Tally did not answer a request in time; the bridge leaves it alone a few minutes (1 to 30, longer after
		// each failure). A press of Update now ends this wait at once (never the wait while someone types in Tally)
		if logWords == "" {
			logWords = "for a few minutes"
		}
		return "Waiting: Tally did not answer in time, so the bridge leaves it alone " + logWords + ". Press Update now to try again at once."
	case "upload":
		return "Sending what was read from Tally to FinCom's cloud. An Update now pressed meanwhile starts at once."
	case "stopped":
		if logWords == "" {
			logWords = "reading from Tally is stopped on this computer"
		}
		return "Waiting: " + logWords + "."
	}
	if logWords != "" {
		return "Waiting: " + logWords + "."
	}
	return "Waiting."
}

// the beat's keepWait: nil when no run waits and nothing is queued
func keepWaitBeat() any {
	keepWaitMu.Lock()
	code, lw, since, until := keepWaitCode, keepWaitLog, keepWaitSince, keepWaitUntil
	keepWaitMu.Unlock()
	kwMu.Lock()
	running, pending := kwRunning, kwPending
	pk := ""
	if pending != nil {
		pk = pending.kind
	}
	kwMu.Unlock()
	if !running || code == "" {
		// 2.5.31: no run, but Tally left alone after a failure: said too (an event in that time reads nothing)
		if u := anyBackoff(); !running && !u.IsZero() {
			return M{"reason": "backoff", "words": keepWaitWords("backoff", "until "+u.Format("15:04")), "since": "", "until": u.UTC().Format(time.RFC3339)}
		}
		return nil
	}
	words := keepWaitWords(code, lw)
	kwMu.Lock()
	nowRun := kwRun != nil && kwRun.kind == "now"
	kwMu.Unlock()
	if code == "userInTally" && nowRun {
		words += " An Update now reads on after " + keepNowWaitWords() + " at most, in short parts, giving way while you type."
	}
	out := M{"reason": code, "words": words, "since": since.UTC().Format(time.RFC3339)}
	if !until.IsZero() {
		out["until"] = until.UTC().Format(time.RFC3339) // 2.5.31
	}
	if pk != "" {
		what := map[string]string{"now": "Update now", "nightly": "The nightly catch-up", "ledgers": "A ledger list", "light": "A light update"}[pk]
		if what == "" {
			what = "An update"
		}
		out["queued"] = what + " is queued: " + words
	}
	return out
}

// third review T8: the Update now's wait as KeepNowWaitSec says it ("2 minutes", "90 seconds")
func keepNowWaitWords() string {
	sec := keepNum("KeepNowWaitSec", 120)
	if sec%60 == 0 {
		if sec == 60 {
			return "1 minute"
		}
		return fmt.Sprintf("%d minutes", sec/60)
	}
	return fmt.Sprintf("%d seconds", sec)
}
