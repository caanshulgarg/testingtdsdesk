package main

// 2.5.41 (Tally-connect, the owner's final design of 22-Dec-2026, F2 and F9): the setup links this computer to FinCom by
// itself. FinCom's Tally page makes a one-time token (10 minutes, one use) and names the download after it:
// FinComBridge-Setup-<version>-<32 hex>.exe (a browser's " (1)" for a second download is fine). The setup hands its own
// file name to the install (--pairtoken, installer/FinComBridge.nsi); the install keeps the token in the install's record
// (pairopen.go's store: the registry, never a file in the bridge's folder); the bridge, at its start, trades it once with
// FinCom's cloud (tally-ingest, kind claim_install, no computer key yet) for this computer's key, links itself
// (setCloudLink) and tells FinCom its companies at once (updateCloudLinks), which links the firm's clients automatically.
//
// Never when this computer is connected to FinCom already (the token is dropped, said in the log). The token is removed
// after FinCom's final answer; a cloud not reached is asked again for 10 minutes. Anything else (used, expired, refused,
// not reached): the 6-digit code as before (the install's first-start ask, which waits while a token is held, F9). The
// token and the key are never written to a log. Nothing is asked of Tally.

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const pairTokenVal = "PairToken" // the setup's one-time token, until FinCom's final answer

var reBareToken = re(`^[0-9a-f]{32}$`)

// the token at the end of the setup's file name: -<32 hex>.exe, a browser's " (1)" or "(1)" allowed before .exe
var reSetupToken = re(`-([0-9a-f]{32})(?: ?\([0-9]+\))?\.(?i:exe)$`)

// the token in --pairtoken: the setup's file name (or the token itself); "" when it carries none
func pairTokenOf(v string) string {
	v = strings.TrimSpace(v)
	if reBareToken.MatchString(v) {
		return v
	}
	if m := reSetupToken.FindStringSubmatch(v); m != nil {
		return m[1]
	}
	return ""
}

// the install's start (installCmd, installUserCmd), before the bridge starts: the setup's token kept, an earlier one gone
func notePairToken(st pairStore, args []string, logf func(string)) {
	t := pairTokenOf(flagValue(args, "pairtoken"))
	if t == "" {
		_ = st.del(pairTokenVal)
		return
	}
	if err := st.set(pairTokenVal, t+"|"+fmt.Sprint(time.Now().Unix())); err != nil { // the token and when it was noted
		logf("Install: the setup's one-time link to FinCom could not be noted (" + err.Error() + "); connect with the code instead")
		return
	}
	logf("Install: the setup carries a one-time link to FinCom; the bridge links this computer by itself when it starts")
}

// FinCom's cloud for this build: the live build the live database, any other the staging one (keyorigin.go buildSite)
var claimURLFn = func() string {
	if buildSite == "production" {
		return "https://nrtczucrlgalvtojwoes.supabase.co/functions/v1/tally-ingest"
	}
	return "https://qbocskaiewaxqcvaunzc.supabase.co/functions/v1/tally-ingest"
}

// one claim: the HTTP status and FinCom's answer; status 0 when FinCom was not reached
var claimPostFn = func(u string, body M) (int, M) {
	req, err := http.NewRequest("POST", u, strings.NewReader(jsonText(body)))
	if err != nil {
		return 0, nil
	}
	req.Header.Set("Content-Type", "application/json")
	// review: a redirect is never followed (the token goes to FinCom's own address only); it is a final answer
	c := &http.Client{Transport: cloudHTTP.Transport, Timeout: 20 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := c.Do(req)
	if err != nil {
		return 0, nil
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
	return resp.StatusCode, parseObj(string(b))
}

// review S1: this computer holds a link to FinCom in any form: a usable key, a key the service cannot open yet (an
// upgrade before the tray hands it over: pairOpenConnected), any cloud address or key at all, or a link carried over
// and still waiting for FinCom's word (cloudpending.go). The setup's link never replaces any of them
func claimLinkedAlready() bool {
	return cloudOn() || pairOpenConnected() || cfgS("CloudUrl") != "" || cfgS("CloudKeyGo") != "" || cfgS("CloudKey") != "" ||
		cfgS("PendingCloudUrl") != "" || cfgS("PendingCloudKey") != ""
}

// the token as noted ("<32 hex>|<unix time>") while under 10 minutes old (FinCom's own life for it); "" otherwise
func pairTokenLive(v string) (string, bool) {
	t, at, ok := strings.Cut(v, "|")
	sec := toInt(at)
	if !ok || !reBareToken.MatchString(t) || sec <= 0 {
		return "", false
	}
	age := time.Since(time.Unix(int64(sec), 0))
	return t, age >= -time.Hour && age < pairTokenLife
}

var claimSleep = sleepOrStop // the tests: no waiting
var claimFor = 10 * time.Minute

const pairTokenLife = 10 * time.Minute // FinCom's own life for the token (tally_install_tokens.expires_at)

// the bridge's start: polls the install's record for a while (the setup may note the token as the bridge starts)
func claimInstallLoop() {
	defer func() {
		if r := recover(); r != nil {
			writeLog("Setup link: " + str(r))
			crashReport("claim_install", r)
		}
	}()
	for i := 0; i < 24 && !stopping(); i++ { // two minutes
		if claimInstall(pairStoreFor()) != "" {
			return
		}
		claimSleep(5 * time.Second)
	}
}

// the setup's token traded for this computer's key: "" (no token), "connected" (already linked: dropped), "linked",
// "refused" (FinCom's final no) or "unreached" (10 minutes without an answer); the 6-digit code follows the last two
func claimInstall(st pairStore) string {
	tok := st.get(pairTokenVal)
	if tok == "" {
		return ""
	}
	drop := func() { _ = st.del(pairTokenVal) }
	raw := tok
	tok, live := pairTokenLive(raw)
	if !live {
		drop()
		writeLog("Setup link: the noted token is over 10 minutes old or not one FinCom makes; dropped (connect with the code instead)")
		return "refused"
	}
	if claimLinkedAlready() {
		drop()
		writeLog("Setup link: this computer is connected to FinCom already; the setup's one-time link was not used")
		return "connected"
	}
	body := M{"kind": "claim_install", "token": tok, "computer": computerName(), "user": ownerName(), "bridgeId": "go-" + instanceID()}
	until := time.Now().Add(claimFor)
	wait := 5 * time.Second
	var key, u string // FinCom's answer, kept in memory only until the link is made
	for {
		if key == "" {
			code, j := claimPostFn(claimURLFn(), body)
			switch {
			case code == 200 && j != nil && j["ok"] == true:
				drop() // FinCom's final answer: the token is used up
				key, u = str(j["key"]), str(j["url"])
				writeLog("Setup link: FinCom accepted the setup's one-time link; linking this computer")
			case code == 0 || code == 429 || code >= 500:
				// not reached, or busy: asked again below
			default:
				drop()
				why := str(j["reason"])
				switch why {
				case "used":
					why = "it was used already"
				case "expired":
					why = "it is over 10 minutes old"
				default:
					why = or(str(j["error"]), fmt.Sprint("HTTP ", code))
				}
				writeLog("Setup link: FinCom did not accept the setup's one-time link (" + why + "); connect with the code instead (Connect FinCom on this computer... in the tray icon)")
				return "refused"
			}
		}
		if key != "" {
			if claimLinkedAlready() { // review S1: looked at again right before the link (FinCom's page or a carried link meanwhile)
				writeLog("Setup link: this computer was connected to FinCom meanwhile; the key from the setup's link was not used")
				return "connected"
			}
			_, err := setCloudLink(M{"url": u, "key": key})
			if err == nil {
				cloudMu.Lock()
				updateCloudLinks() // FinCom hears this computer's companies now: its clients link by themselves
				cloudMu.Unlock()
				return "linked"
			}
			// FinCom's refusal (keyNotTaken) or a wrong address or key is final; no answer or a busy cloud is asked again
			he, isHE := err.(*httpErr)
			if isHE && truthy(obj(he.body)["notTaken"]) || !strings.HasPrefix(err.Error(), "FinCom's cloud did not accept") {
				writeLog("Setup link: this computer could not be linked (" + err.Error() + "); connect with the code instead")
				return "refused"
			}
		}
		if stopping() {
			if _, still := pairTokenLive(raw); !still || key != "" {
				drop() // review: never kept past its 10 minutes
			}
			return "" // the token kept for the next start while still in its life (FinCom then says whether it is good)
		}
		if !time.Now().Before(until) {
			drop()
			writeLog("Setup link: FinCom's cloud was not reached for 10 minutes; connect with the code instead (Connect FinCom on this computer... in the tray icon)")
			return "unreached"
		}
		claimSleep(wait)
		wait = min(wait*2, time.Minute)
	}
}
