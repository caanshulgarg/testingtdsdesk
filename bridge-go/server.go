// The small web server FinCom talks to, on this computer only (127.0.0.1:9100): the same addresses, answers, key and
// connect code as bridge 1.15.0, so FinCom works with either bridge.
package main

import (
	"crypto/hmac"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

var (
	pairMu    sync.Mutex
	pairCode  string
	pairUntil time.Time
	pairTries int
	// 2.4.7 (pairspake.go): the window's 128-bit secret (FinCom opened by the bridge carries it: #pair=<code>-<secret>),
	// its salt for SPAKE2, and the SPAKE2 runs answered and not yet finished (X -> the confirmation expected)
	pairSecret  string
	pairSalt    string
	pairPending map[string]string
)

func randHex16() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func newPairCode() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%06d", binary.LittleEndian.Uint32(b)%1000000)
}
func openPairWindow(min int) (string, string, time.Time) {
	pairMu.Lock()
	defer pairMu.Unlock()
	pairCode, pairUntil, pairTries = newPairCode(), time.Now().Add(time.Duration(min)*time.Minute), 0
	pairSecret, pairSalt, pairPending = randHex16(), randHex16(), map[string]string{}
	return pairCode, pairSecret, pairUntil // 2.4.6: read under the same lock (freshPairCode)
}

// a test or developer's page ("null", http://localhost or 127.0.0.1 on any port): allowed only with the settings' switch
// DevOrigins (2.4.7: off by default; until 2.4.6 both were in the default AllowedOrigins, so any website's sandboxed
// frame or any local web server was taken for FinCom's page)
func devOrigin(o string) bool {
	return o == "null" || o == "http://localhost" || re(`^http://(localhost|127\.0\.0\.1)(:\d+)?$`).MatchString(o)
}

// the pages allowed to talk to the bridge: FinCom's own addresses (settings: AllowedOrigins); with DevOrigins on,
// 'http://localhost' any port and 'null' when the settings name them
func allowedOrigin(o string) bool {
	if o == "" {
		return true
	}
	for _, a := range trustedSites() { // pairopen.go: also the only sites the tray opens (2.5.16: by build, keyorigin.go)
		if o == a {
			return true
		}
	}
	// 2.5.16: the settings add development pages only (with DevOrigins; never in the live build), never another site
	dev := truthy(cfg("DevOrigins")) && buildSite != "production"
	for _, a := range strs(cfg("AllowedOrigins")) {
		if !dev || !devOrigin(a) {
			continue
		}
		if o == a {
			return true
		}
		if a == "http://localhost" && re(`^http://(localhost|127\.0\.0\.1)(:\d+)?$`).MatchString(o) {
			return true
		}
	}
	return false
}

func writeResp(w http.ResponseWriter, status int, body, origin, ctype string, maxAge bool) {
	h := w.Header()
	if ctype == "" {
		ctype = "application/json; charset=utf-8"
	}
	h.Set("Content-Type", ctype)
	h.Set("Content-Length", fmt.Sprint(len(body)))
	if origin != "" {
		h.Set("Access-Control-Allow-Origin", origin)
	}
	h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Content-Type, X-Bridge-Key")
	h.Set("Access-Control-Allow-Private-Network", "true")
	if maxAge {
		h.Set("Access-Control-Max-Age", "600")
	}
	h.Set("Cache-Control", "no-store")
	h.Set("Vary", "Origin")
	h.Set("Connection", "close")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}
func sendJSON(w http.ResponseWriter, status int, v any, origin string) {
	writeResp(w, status, jsonText(v), origin, "", true)
}

type httpErr struct {
	status int
	body   any
}

func (e *httpErr) Error() string {
	// round 19: an error the bridge gives itself (the reads-off refusal of invokeTally) reads as its words
	if m, ok := e.body.(M); ok {
		if s, ok := m["error"].(string); ok && s != "" {
			return s
		}
	}
	return fmt.Sprint(e.body)
}

func qint(q url.Values, k string) int { return toInt(q.Get(k)) }

// review M1 (2.3.0, DNS rebinding): the Host a request names must be this bridge's own address, exactly 127.0.0.1:<port>
// or localhost:<port> (the bridge listens on 127.0.0.1 only, never on [::1]); a page under any other name that resolves
// to 127.0.0.1 is refused before anything is answered
func hostAllowed(r *http.Request) bool {
	local, _ := connPorts(r)
	h, p, err := net.SplitHostPort(r.Host)
	if err != nil || local <= 0 || p != fmt.Sprint(local) {
		return false
	}
	return h == "127.0.0.1" || strings.EqualFold(h, "localhost")
}

// the bridge key as the request carries it (X-Bridge-Key), compared in constant time; false when either is empty
func keyGiven(r *http.Request) bool {
	_, ok := webKey(r.Header.Get("X-Bridge-Key")) // 2.5.16: a paired browser's key, or the earlier single key (browserkeys.go)
	return ok
}

func handle(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 50*1024*1024)
	if !hostAllowed(r) {
		liveSayOnce("host|"+cutRunes(r.Host, 100), "Refused a request for another address (Host "+cutRunes(r.Host, 100)+"): this bridge answers 127.0.0.1 and localhost on its own port only.")
		sendJSON(w, 403, M{"ok": false, "error": "This bridge answers 127.0.0.1 and localhost on its own port only."}, "")
		return
	}
	sentOrigin := r.Header.Get("Origin")
	originOK := allowedOrigin(sentOrigin)
	origin := ""
	if sentOrigin != "" && originOK {
		origin = sentOrigin
	}
	path, qs := r.URL.Path, r.URL.Query()
	if r.Method == "OPTIONS" {
		sendJSONRaw(w, 204, "", origin)
		return
	}
	// 2.3.0: only programs of this bridge's own Windows user (ownuser.go); /ping answers all and says whether it is theirs
	mine, why := fromOwnUser(r)
	if path == "/ping" {
		// pid and loopSec: the per-user supervisor checks that its own worker answers and that its main loop still turns
		p := M{"ok": true, "bridge": "FinCom Tally Bridge", "version": BridgeVersion, "impl": "go", "testMode": testMode(), "runMode": runMode, "pid": os.Getpid(), "loopSec": loopSec(), "yours": mine,
			"beatSec": beatSec(), "beatN": beatLoopN.Load(), "busy": watchBusy()} // 2.5.10: the heartbeat loop's progress too (selfheal.go)
		// 2.5.3: the Tallys this bridge uses (its own, and those it found with the owner unknown), so the other users'
		// bridges of this computer leave them alone; the Windows user, to name it in their words
		own, unknown := claimedPorts()
		p["tallyPorts"], p["tallyPortsUnknown"], p["windowsUser"] = own, unknown, ownerName()
		// 2.5.43 (opentally1229.go): this login's saved Tally port, so another login's "Open Tally (FinCom)" never takes it
		p["savedTallyPort"], _ = lastTallyPort()
		// 2.5.4 review S2: how this bridge breaks the last tie over an owner-unknown Tally ("user"; a bridge before 2.5.4
		// sends none and breaks it by the bridge port), so two bridges of different versions decide alike
		p["claimRule"] = claimRuleUser
		// 2.5.3 (one FinCom login on a shared server): whether the asking browser runs in this bridge's owner's Windows
		// session (true / false / "unknown"), and this bridge's own port, so FinCom picks its own login's bridge
		p["sameSession"], p["bridgePort"] = sameSessionOf(r), toInt(cfg("Port"))
		if mine {
			p["bridgeId"], p["port"] = "go-"+instanceID(), toInt(cfg("Port"))
			// review M1: the proof FinCom checks before it uses this bridge (its key), or pairs with it (the code shown now).
			// Review M1 of 2.3.0: only to FinCom's own page (an allowed, non-empty Origin) or to the tray (a program of this
			// computer holding the key: X-Bridge-Key); never to an empty Origin (a page's same-origin request after DNS
			// rebinding sends none). Both proofs are bound to the bridge's id and port
			// 2.4.7: the tray (a program: no Origin, no Sec-Fetch headers, X-FinCom-Tray: 1, a header no page can send here
			// without the bridge's leave) gets the key's proof too and a one-use challenge: it never sends the key, only a
			// proof per request to a bridge that proved it holds the key (pairopen.go trayRequest); the window's facts go to
			// FinCom's page and key holders only
			page := (sentOrigin != "" && originOK) || keyGiven(r)
			program := sentOrigin == "" && r.Header.Get("X-FinCom-Tray") == "1" && r.Header.Get("Sec-Fetch-Site") == "" && r.Header.Get("Sec-Fetch-Mode") == ""
			if n := qs.Get("n"); n != "" && (page || program) {
				bound := "go-" + instanceID() + fmt.Sprint(toInt(cfg("Port")))
				// the owner's condition: HMAC-SHA256(bridge key, nonce || bridge id || port)
				// 2.5.16 (browserkeys.go): the single key's proof to the tray, and to pages only while that key is still taken
				// from them; to pages, one proof per paired browser over its key's SHA-256
				if pr := proofFor(cfgS("Key"), n, bound); pr != "" && (program || legacyKeyOpen()) {
					p["proof"] = pr
				}
				if page {
					p["proofs"] = browserProofs(n, bound)
				}
				if program && qs.Get("challenge") == "1" {
					p["challenge"] = issueTrayChallenge() // 2.4.7: the tray proves the key per request, never sends it
				}
				pairMu.Lock()
				if page && time.Now().Before(pairUntil) && pairSecret != "" {
					// 2.4.7: no proof over the 6-digit code (an offline test for it); the window's secret's proof (128 bits, in
					// the address FinCom is opened with) and the salt for SPAKE2 (pairspake.go)
					if pr := proofFor(pairSecret, n, bound); pr != "" {
						p["pairProofS"], p["pairWindow"], p["pairV"], p["pairSalt"] = pr, true, 2, pairSalt
					}
				}
				pairMu.Unlock()
			}
		}
		sendJSON(w, 200, p, origin)
		return
	}
	if !mine {
		logRefused("user|"+why, "Refused a request from a program of another Windows user ("+cutRunes(path, 80)+"): "+why)
		nb := M{"ok": false, "error": notYours, "notYours": true}
		if path == "/jobs/cancel" {
			nb["code"], nb["words"] = "otherLogin", cancelWords["otherLogin"] // 2.5.10: Stop posting says why (jobs.go)
		}
		sendJSON(w, 403, nb, origin)
		return
	}
	if sentOrigin != "" && !originOK {
		logRefused("origin|"+logOrigin(sentOrigin), "Refused a request from the web page "+logOrigin(sentOrigin)+" (not FinCom).")
		sendJSON(w, 403, M{"ok": false, "error": "This bridge answers FinCom only."}, origin)
		return
	}
	if strings.HasPrefix(path, "/tray/") && (sentOrigin != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "") {
		// the tray's own addresses are for the tray icon (a program on this computer, which sends no Origin), never for
		// a web page, FinCom's own included: pausing, resuming, restarting, quitting are done in the tray
		logRefused("tray|"+logOrigin(sentOrigin), "Refused a tray request from a web page ("+cutRunes(path, 80)+", "+logOrigin(sentOrigin)+").")
		sendJSON(w, 403, M{"ok": false, "error": "This is for the FinCom Bridge tray icon only."}, origin)
		return
	}
	closedMsg := fmt.Sprintf("The connect window has closed. In the FinCom Bridge tray icon choose Connect FinCom, then type the code shown within %d minutes.", toInt(cfg("PairWindowMin")))
	if (path == "/pair" || path == "/pair2") && !(sentOrigin != "" && originOK) {
		// 2.4.7: connecting is for FinCom's page only (a CORS request names its Origin); a request with none (another site's
		// image or link, which sends none) never uses up one of the window's tries
		sendJSON(w, 403, M{"ok": false, "error": "This is for FinCom's page only."}, origin)
		return
	}
	if path == "/pair2" {
		// 2.4.7 (pairspake.go): a typed code, one SPAKE2 run; every run counts against the window's five tries (runs and
		// wrong codes together)
		pairMu.Lock()
		if !time.Now().Before(pairUntil) {
			pairMu.Unlock()
			sendJSON(w, 403, M{"ok": false, "error": closedMsg, "closed": true}, origin)
			return
		}
		pairMu.Unlock()
		Xs := qs.Get("X")
		X, err := spakeElement(Xs)
		if err != nil {
			sendJSON(w, 400, M{"ok": false, "error": "That is not a connect request from FinCom."}, origin)
			return
		}
		pairMu.Lock()
		if !time.Now().Before(pairUntil) || pairTries >= 5 {
			pairUntil, pairPending = time.Now().Add(-time.Minute), map[string]string{}
			pairMu.Unlock()
			writeLog("Five connect attempts: connecting is closed until the bridge is started again (or Connect FinCom on this computer... in the tray).")
			sendJSON(w, 403, M{"ok": false, "error": closedMsg, "closed": true}, origin)
			return
		}
		pairTries++
		n := pairTries
		code, salt := pairCode, pairSalt
		pairMu.Unlock()
		ctx := "go-" + instanceID() + fmt.Sprint(toInt(cfg("Port"))) + "|" + salt
		Y, confirmB, confirmA, err := spakeServerStepElem(X, Xs, spakeW(code, ctx), ctx, nil)
		if err != nil {
			sendJSON(w, 400, M{"ok": false, "error": "That is not a connect request from FinCom."}, origin)
			return
		}
		pairMu.Lock()
		if pairSalt == salt && time.Now().Before(pairUntil) {
			if pairPending == nil {
				pairPending = map[string]string{}
			}
			pairPending[Xs] = confirmA
		}
		pairMu.Unlock()
		writeLog(fmt.Sprintf("FinCom asked to connect with the code (%d of 5).", n))
		sendJSON(w, 200, M{"ok": true, "Y": Y, "confirm": confirmB}, origin)
		return
	}
	if path == "/pair" {
		code := qs.Get("code")
		pairMu.Lock()
		open := time.Now().Before(pairUntil)
		if Xs := qs.Get("X"); open && Xs != "" {
			// 2.4.7: the end of a SPAKE2 run: the page's confirmation that it holds the same code
			want, has := pairPending[Xs]
			delete(pairPending, Xs)
			if !has || !hmac.Equal([]byte(want), []byte(strings.ToLower(qs.Get("confirm")))) {
				pairMu.Unlock()
				writeLog("A connect attempt did not confirm the code.")
				sendJSON(w, 403, M{"ok": false, "error": "That is not the code shown in the bridge window.", "needCode": true}, origin)
				return
			}
		} else if open && (pairTries >= 5 || !(pairSecret != "" && len(code) == 32 && hmac.Equal([]byte(code), []byte(pairSecret)))) {
			// 2.4.7: only the window's secret (FinCom opened by the bridge) or a finished SPAKE2 run; the 6 digits alone are
			// no longer taken here (the page checks them by SPAKE2), and nothing is taken once the five tries are used
			pairTries++
			n := pairTries
			if n >= 5 {
				pairUntil = time.Now().Add(-time.Minute)
			}
			pairMu.Unlock()
			writeLog(fmt.Sprintf("A wrong connect code was typed (%d of 5).", n))
			if n >= 5 {
				writeLog("Five wrong codes: connecting is closed until the bridge is started again.")
			}
			msg := "Type the 6-digit code shown in the bridge window."
			if code != "" {
				msg = "That is not the code shown in the bridge window."
			}
			sendJSON(w, 403, M{"ok": false, "error": msg, "needCode": true, "closed": n >= 5}, origin)
			return
		}
		if open {
			pairUntil, pairPending = time.Now().Add(-time.Minute), map[string]string{} // one connection per code
			pairMu.Unlock()
			writeLog("FinCom connected with the code (" + sentOrigin + ").")
			clearPairOpenDue("Connected with the code: the install's first-start opening of FinCom is not needed.") // 2.4.6
			key := addBrowserKey(browserName(r.UserAgent()))                                                        // 2.5.16: this browser's own key (browserkeys.go)
			sendJSON(w, 200, M{"ok": true, "key": key, "computer": computerName(), "user": ownerName(), "version": BridgeVersion, "bridgeId": "go-" + instanceID(), "port": toInt(cfg("Port"))}, origin)
			return
		}
		pairMu.Unlock()
		sendJSON(w, 403, M{"ok": false, "error": closedMsg, "closed": true}, origin)
		return
	}
	// 2.4.7: the key compared in constant time (as before, an install's settings always hold one), or the tray's one-use
	// proof with its sealed body (pairopen.go trayRequest)
	// 2.5.16: a paired browser's own key, or the earlier single key until the first pairing (browserkeys.go)
	keyID, keyOK := webKey(r.Header.Get("X-Bridge-Key"))
	if keyOK && strings.HasPrefix(path, "/tray/") {
		keyOK = false // 2.5.16 (the security review's L4): the tray's routes take the tray's own one-use proof only, never a browser's key
	}
	if keyOK {
		noteBrowserUsed(keyID)
	}
	if keyOK && path == "/forget" {
		// 2.5.16: the paired page forgets itself (FinCom's sign-out): this browser's key removed, no other
		if err := needPost(r, "Use POST."); err != nil {
			sendJSON(w, 405, M{"ok": false, "error": "Use POST."}, origin)
			return
		}
		if keyID == "legacy" {
			// the single key of earlier versions is one key for every browser paired before 2.5.16: it goes for all of them
			removeBrowserKey(keyID, "a page signed out: every browser paired before 2.5.16 is disconnected with it")
			sendJSON(w, 200, M{"ok": true, "allOldKey": true, "words": "Every browser connected before FinCom Bridge 2.5.16 is disconnected (they shared one key); each connects again on its own."}, origin)
			return
		}
		removeBrowserKey(keyID, "the page signed out")
		sendJSON(w, 200, M{"ok": true}, origin)
		return
	}
	trayCh, trayOK := "", false
	if !keyOK {
		trayCh, trayOK = trayAuth(r)
	}
	if trayOK {
		tw := &trayReplyWriter{ResponseWriter: w, key: cfgS("Key"), ch: trayCh}
		defer tw.flush()
		w = tw
	}
	if !keyOK && !trayOK {
		sendJSON(w, 401, M{"ok": false, "error": "Wrong bridge key: this browser is not connected to this bridge (it was disconnected, or connected before on another key). In the FinCom Bridge icon near the clock choose Connect FinCom on this computer..."}, origin)
		return
	}
	bodyB, err := io.ReadAll(r.Body)
	if err != nil {
		sendJSON(w, 400, M{"ok": false, "error": "Request too large."}, origin)
		return
	}
	if r.Header.Get("X-Bridge-Seal") == "1" {
		plain, err := trayUnseal(cfgS("Key"), trayCh, string(bodyB))
		if !trayOK || err != nil {
			sendJSON(w, 400, M{"ok": false, "error": "The request's body could not be opened."}, origin)
			return
		}
		bodyB = plain
	}
	body := string(bodyB)
	// FinCom in use on this computer (for the nightly catch-up, when the cloud has no signal): a person's request, not
	// the status checks the page and the tray make every minute
	if !strings.HasPrefix(path, "/tray/") && path != "/status" && path != "/logtail" && path != "/synced" && path != "/diagnose" && path != "/paircode" {
		noteUse()
	}
	res, err := route(w, r, path, qs, body, origin)
	if err == errSent {
		return
	}
	if err != nil {
		var he *httpErr
		if errors.As(err, &he) {
			sendJSON(w, he.status, he.body, origin)
			return
		}
		msg := err.Error()
		if re(`Unable to connect|actively refused|No connection could be made|Connection refused`).MatchString(msg) {
			msg = `Tally is not answering on this computer. In TallyPrime: F1 Help > Settings > Connectivity > set "TallyPrime acts as" to Both (or Server); any port works (FinCom finds it, or type it in FinCom: Use this port).`
		}
		writeLog("ERROR " + path + ": " + msg)
		sendJSON(w, 502, M{"ok": false, "error": msg}, origin)
		return
	}
	sendJSON(w, 200, res, origin)
}

func sendJSONRaw(w http.ResponseWriter, status int, body, origin string) {
	writeResp(w, status, body, origin, "", true)
}

var errSent = errors.New("sent")

func bodyObj(body string) (M, error) {
	o := parseObj(body)
	if o == nil {
		return nil, errors.New("The request is not JSON.")
	}
	return o, nil
}
func needPost(r *http.Request, msg string) error {
	if r.Method != "POST" {
		return errors.New(msg)
	}
	return nil
}

func route(w http.ResponseWriter, r *http.Request, path string, qs url.Values, body, origin string) (any, error) {
	co := qs.Get("company")
	switch path {
	case "/status":
		jobsNow := []any{}
		for _, j := range activeJobs() {
			if str(obj(j)["status"]) != "interrupted" {
				jobsNow = append(jobsNow, j)
			}
		}
		var sessions []M
		if qs.Get("fresh") != "" {
			sessions = personCheckNow() // 2.5.8: a person's Check again / Connect asks Tally now (nocompany258.go, 3)
		} else {
			sessions = openCompaniesCached() // Tally is not asked on a status check, unless a person's action asks
		}
		why := readOnlyWhy()
		_, beatPorts, _, _ := beatParts(sessions)
		for _, s := range sessions { // 2.5.8: when Tally last answered the list, and what it named (nocompany258.go, 4)
			if at, l := askFields(s); l != "" {
				s["askedAt"], s["list"] = at, l
			}
		}
		why253 := tallyWhy(beatPorts) // 2.5.3: why no Tally of this user answers ("" when one does)
		coMu.Lock()
		pm := planMode
		coMu.Unlock()
		return M{"ok": true, "version": BridgeVersion, "computer": computerName(), "user": ownerName(), "mySession": mySession(), "mode": pm, "onlyMySession": onlyMySession(), "time": nowS(),
			"sessions": sessions, "allowImport": cfgB("AllowImport") && why == "", "readOnly": why, "impl": "go", "testMode": testMode(), "paused": paused(),
			"tallyStuck": getTallyStuck(), "wake": wakeStatus(), "jobs": jobsNow, "posting": postingNow(), "tally": tallyStatus(sessions), "beat": beatStatus(),
			"tallyWhy": why253, "tallyConnectSay": tallyConnectSay(why253, tallyIniBeat()), "sameSession": sameSessionOf(r),
			"tallyOff": tallyOffBeat(why253),
			// linkguid.go: this bridge posts and deletes only by the linked company's GUID; FinCom sends a posting or a
			// deletion straight to a bridge only when it says so (an older one ignores the GUID)
			"linkGuid": true,
			// 2.5.25: what this bridge takes beyond the usual ("payrollEmployees": a payroll employee created; employees2525.go)
			"caps": bridgeCaps(),
			// 2.5.27: names in Tally that carry a hidden character, for the page's warning (exactnames2527.go exactBeat)
			"hiddenNames": exactBeat()}, nil // 2.5.3; 2.5.11: tallyOff
	case "/companies":
		list := []any{}
		for _, s := range openCompanies(false) {
			if s["skipped"] == true {
				continue
			}
			for _, c := range sessCompanies(s) {
				list = append(list, M{"name": c["name"], "port": s["port"], "mine": s["mine"], "from": c["from"], "to": c["to"]})
			}
		}
		return M{"ok": true, "companies": list}, nil
	case "/diagnose":
		return diagnosis(), nil
	case "/ports/use":
		// 2.4.8 (anyport.go): FinCom's "Use this port": the typed port tried once, kept only when it is this user's Tally
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		p, isNum := o["port"].(float64)
		if !isNum || p < 0 || p > 65535 || p != float64(int(p)) {
			p = -1 // not a whole number: refused in words, never taken as 0 (automatic)
		}
		return usePort(int(p))
	case "/readtest":
		// round 19 (review finding 1): the older reading test reads the last 30 days: refused with ReadDays off
		if err := readsOffErr(); err != nil {
			return nil, err
		}
		return readTest(co, qint(qs, "port"))
	case "/ledgers":
		return getLedgers(co, qint(qs, "port"))
	case "/ledgervouchers":
		return getLedgerVouchers(co, qs.Get("ledger"), qs.Get("from"), qs.Get("to"), qint(qs, "port"))
	case "/vouchers":
		if err := readsOffErr(); err != nil {
			return nil, err
		}
		return getVouchers(co, qs.Get("from"), qs.Get("to"), qs.Get("ledger"), qs.Get("types"), qint(qs, "port"))
	case "/fix":
		// fix in place (the owner's approval of 23-Nov-2026; fixalter.go): one change of an existing entry or ledger,
		// asked by a person's Save in FinCom; the answer says done, held (Tally closed or in use: FinCom keeps it and asks
		// again), changed since (nothing sent), or Tally's own words
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return runFix(o), nil
	case "/unpost":
		if why := readOnlyWhy(); why != "" {
			return nil, errors.New(why)
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		company := str(o["company"])
		if why := postOnlyUnpostRefusal(company); why != "" { // security M1 (round 11): PostOnly covers removing too
			writeLog("Unpost from '" + company + "': " + why)
			return nil, errors.New(why)
		}
		// linkguid.go: only in the company with the linked GUID (companyGuid; none named: refused, nothing asked of
		// Tally, never the one held for the name), looked at afresh before each try and once after a deletion
		want := M{"company": company, "guid": o["companyGuid"]}
		look, coGUID, err := findLinkedNow(want)
		if err != nil {
			return nil, err
		}
		port := look.port
		vtype, vdate, vnum := str(o["vchType"]), str(o["vchDate"]), str(o["vchNumber"])
		first := true
		rv, err := removeTallyVoucherWith(port, look.name, str(o["guid"]), str(o["masterId"]), vtype, vdate, vnum, func() (int, string, error) {
			if first { // just looked at
				first = false
				return look.port, look.name, nil
			}
			h, _, err := findLinkedNow(M{"company": company, "guid": coGUID})
			look = h
			return h.port, h.name, err
		})
		if err != nil {
			return M{"ok": false, "error": "Tally did not answer: " + err.Error()}, nil
		}
		if rv["ok"] == true {
			if ok, wrong, why := confirmLinked(postListFn(), coGUID, look); !ok {
				rv["ok"], rv["unconfirmed"] = false, true
				rv["message"] = "Tally answered that it deleted the entry, but the company could not be confirmed right after (" + why + "); check it in Tally"
				if wrong != "" {
					rv["wrongCompany"] = wrong
				}
			}
		}
		port = look.port
		st := "FAILED " + str(rv["message"])
		if rv["ok"] == true {
			st = "removed (" + str(rv["how"]) + ")"
		}
		writeLog("Unpost " + vtype + " " + vnum + " of " + vdate + " from '" + company + "': " + st)
		e := ""
		if rv["ok"] != true {
			e = str(rv["message"])
		}
		return M{"ok": rv["ok"] == true, "company": company, "port": port, "message": rv["message"], "error": e, "how": rv["how"]}, nil
	case "/import":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return invokeImport(o)
	case "/seed":
		if err := needPost(r, "Send the day book with POST."); err != nil {
			return nil, err
		}
		return importKeepSeed(co, qs.Get("from"), qs.Get("to"), body)
	case "/keepmode":
		if err := needPost(r, "POST only."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return setKeepMode(str(o["company"]), str(o["mode"]))
	case "/seedbal":
		if err := needPost(r, "Send the balances with POST."); err != nil {
			return nil, err
		}
		return importKeepOpening(co, body)
	case "/logtail":
		n := qint(qs, "n")
		if n <= 0 {
			n = 200
		}
		n = minI(2000, n)
		lines := []any{}
		all := strings.Split(strings.TrimRight(strings.ReplaceAll(readText(logFile()), "\r\n", "\n"), "\n"), "\n")
		for _, l := range all[maxI(0, len(all)-n):] {
			if l != "" {
				lines = append(lines, l)
			}
		}
		return M{"ok": true, "file": logFile(), "lines": lines}, nil
	case "/daybook":
		if err := readsOffErr(); err != nil {
			return nil, err
		}
		setFinComReading()
		x, err := getDayBookXML(fin, co, qs.Get("from"), qs.Get("to"), qint(qs, "port"))
		if err != nil {
			return nil, err
		}
		writeResp(w, 200, x, origin, "text/xml; charset=utf-8", false)
		return nil, errSent
	case "/balances":
		// 2.1.5: worked out from the copy kept here; Tally is not asked for a balance
		return heldBalances(co, qs.Get("from"), qs.Get("to"), qs.Get("open") == "1")
	case "/synced":
		dir, err := companyDir(co)
		if err != nil {
			return nil, &httpErr{400, M{"ok": false, "error": err.Error()}}
		}
		mf := filepath.Join(dir, "manifest.json")
		if exists(mf) {
			writeResp(w, 200, readText(mf), origin, "application/json; charset=utf-8", false)
			return nil, errSent
		}
		return M{"ok": true, "none": true}, nil
	case "/syncfile":
		name := qs.Get("file")
		if !re(`^(daybook-\d{6}\.xml|balances\.json|ledgers\.json)$`).MatchString(name) {
			return nil, errors.New("Not a file of the nightly copy.")
		}
		dir, err := companyDir(co)
		if err != nil {
			return nil, &httpErr{400, M{"ok": false, "error": err.Error()}}
		}
		fp := filepath.Join(dir, name)
		if !exists(fp) {
			return nil, errors.New("That is not in the nightly copy.")
		}
		ct := "text/xml; charset=utf-8"
		if strings.HasSuffix(name, ".json") {
			ct = "application/json; charset=utf-8"
		}
		writeResp(w, 200, readText(fp), origin, ct, false)
		return nil, errSent
	case "/schedule":
		if r.Method == "POST" {
			o, err := bodyObj(body)
			if err != nil {
				return nil, err
			}
			return setSchedule(truthy(o["on"]), str(o["time"]))
		}
		return getSchedule(), nil
	case "/syncnow":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return companySync(str(o["company"]), toInt(o["port"]))
	case "/fvu":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return invokeFvu(o), nil
	case "/jobs":
		if r.Method == "POST" {
			o, err := bodyObj(body)
			if err != nil {
				return nil, err
			}
			return newPostJob(o)
		}
		if id := qs.Get("id"); id != "" {
			dir, err := jobDir(id)
			if err != nil {
				return nil, err
			}
			v := jobView(dir)
			if v == nil {
				return nil, errors.New("No such job.")
			}
			return v, nil
		}
		return M{"ok": true, "jobs": activeJobs()}, nil
	case "/jobs/cancel":
		// FinCom cancels a posting (one waiting for Tally, or between batches): nothing more of it is sent
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return cancelAsked(str(o["id"]), "asked by FinCom on this computer") // 2.5.10: a refusal says why (jobs.go)
	case "/jobs/resume":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return resumePostJob(str(o["id"]))
	case "/ledgerlines":
		return getLedgerLines(co, qs.Get("ledger"), qs.Get("from"), qs.Get("to"), qint(qs, "port"))
	case "/ledgerbalance":
		// 2.1.5: from the copy kept here (opening the day before from, closing on to); Tally is not asked for a balance
		return heldLedgerBalance(co, qs.Get("ledger"), qs.Get("from"), qs.Get("to"), qs.Get("only") == "close")
	case "/tags":
		if err := readsOffErr(); err != nil {
			return nil, err
		}
		port, err := findCompanyPort(co, qint(qs, "port"))
		if err != nil {
			return nil, err
		}
		heads, err := voucherHeads(fin, port, co, qs.Get("from"), qs.Get("to"))
		if err != nil {
			return nil, err
		}
		tagged := []any{}
		for _, h := range heads {
			if strings.Contains(str(h["narration"]), "TDSDesk:") {
				tagged = append(tagged, h)
			}
		}
		return M{"ok": true, "port": port, "vouchers": tagged}, nil
	case "/ledgernames":
		return getLedgerNames(fin, co, qint(qs, "port"))
	case "/tb":
		return heldTB(co, qs.Get("to"))
	case "/paircode":
		// the tray (or the FinCom Connector), which holds the key, opens a fresh connect code for FinCom on this computer
		if r.Method == "POST" {
			code, secret, until := freshPairCode(10) // pairopen.go: the same as the first start's
			writeLog("A new connect code was opened for 10 minutes.")
			return M{"ok": true, "open": true, "code": code, "secret": secret, "until": until}, nil
		}
		pairMu.Lock()
		defer pairMu.Unlock()
		open := time.Now().Before(pairUntil)
		code, until := "", ""
		if open {
			code, until = pairCode, pairUntil.Format("2006-01-02T15:04:05")
		}
		return M{"ok": true, "open": open, "code": code, "until": until}, nil
	case "/shutdown":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		go func() { time.Sleep(300 * time.Millisecond); writeLog("Stopping: asked to"); requestStop(1) }()
		return M{"ok": true, "stopping": true}, nil
	case "/cloudlink":
		if r.Method == "POST" {
			o, err := bodyObj(body)
			if err != nil {
				return nil, err
			}
			return setCloudLink(o)
		}
		return cloudLinkStatus(), nil
	case "/keep":
		if r.Method == "POST" {
			o, err := bodyObj(body)
			if err != nil {
				return nil, err
			}
			if v, ok := o["on"]; ok && v != nil {
				setCfg("KeepInStep", truthy(v))
			}
			if d := str(o["dailyAt"]); re(`^([01]?\d|2[0-3]):[0-5]\d$`).MatchString(d) {
				setCfg("KeepDailyAt", d)
			}
			if s := str(o["schedule"]); s == "daily" || s == "continuous" {
				setCfg("KeepSchedule", s)
			}
			saveConfig()
			if truthy(o["now"]) {
				// Update now pressed in FinCom on this computer (b): read now, also while background reading is paused
				setCfg("KeepInStep", true)
				saveConfig()
				// 2.5.31: the company asked for (FinCom puts it in the address; an older FinCom too): that company only
				wakeUpdatePress(or(str(o["company"]), co), truthy(o["press"])) // press: a person's (FinCom's Update now button)
			}
		}
		return keepStatus(co), nil
	case "/wake":
		// FinCom on this computer: a client was opened (a), the same as the cloud's wake-up; at most one light update
		// of the company every few minutes
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		started := false
		if str(o["what"]) == "open" {
			started = wakeOpen(str(o["company"]), "opened in FinCom on this computer")
		}
		return M{"ok": true, "started": started, "paused": paused()}, nil
	case "/ledgers/refresh":
		// 2.1.4: FinCom's bill screen opened its ledger chooser and the list it has is older than the last posting: the
		// ledger list of the company read now (at most once per company every few minutes). {company} -> {started,
		// debounced, paused, why, listAt, nextAt}
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		c := str(o["company"])
		if c == "" {
			c = co
		}
		return wakeLedgers(c, "the ledger chooser opened in FinCom on this computer", false), nil
	case "/measure", "/tray/measure":
		// "Measure Tally (for FinCom support)": POST starts it (one request at a time, through the queue), GET says how far.
		// Round 4 (03-Oct-2026): started by a person only. Both addresses are for the tray icon (/tray/measure) and the
		// measure command typed in a console (/measure): programs on this computer, which send no Origin and no Sec-Fetch
		// header. A web page, FinCom's own included, is refused. The run mode does not matter (round 5, C4): under the
		// Windows service the tray is a program of its own calling this server, and the service itself never starts a
		// measure (nothing in its loops calls runMeasure)
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a measure request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "Measure Tally is started from the FinCom Bridge tray icon or the measure command only, never from a web page."}}
		}
		if r.Method == "POST" {
			o, _ := bodyObj(body)
			// M3 (round 7): no report path from a caller (the service would write it as SYSTEM): always Home, the safe name
			m := measureOpts{company: str(o["company"]), ledgers: str(o["ledgers"]), snapshot: str(o["snapshot"]), month: str(o["month"])}
			if m.company == "" {
				m.company = trayMeasureCompany()
			}
			if m.company == "" {
				return M{"ok": false, "error": "No company is open in Tally: open the company to measure, then try again."}, nil
			}
			return startMeasure(m), nil
		}
		return measureStatus(), nil
	case "/tray/fastmeasure":
		// next-fast-measure: "Measure the fast read on the company open in Tally" (fastmeasure.go). Started by a person only,
		// as Measure Tally is: a web page, FinCom's own included, is refused; started only with the tray's confirm, sent
		// after the yes/no naming the company (as the recorder trial's time saving)
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a fast-read measurement request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "Measure the fast read is started from the FinCom Bridge tray icon only, never from a web page."}}
		}
		if r.Method == "POST" {
			o, _ := bodyObj(body)
			if truthy(o["preview"]) {
				return fastMeasurePreview(), nil
			}
			return startFastMeasure(str(o["company"]), o["confirm"] == true), nil
		}
		return fastMeasureStatus(), nil
	case "/tray/oldtest":
		// ROUND 103 (1d): "Test reading old days (read-only)": three days' lists, one at a time, nothing kept (oldtest.go).
		// Started by a person only, as Measure Tally is: a web page, FinCom's own included, is refused
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused an old-days test request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "Test reading old days is started from the FinCom Bridge tray icon only, never from a web page."}}
		}
		if r.Method == "POST" {
			o, _ := bodyObj(body)
			if truthy(o["preview"]) {
				return oldTestPreview(), nil
			}
			return startOldTest(str(o["company"])), nil
		}
		return oldTestStatus(), nil
	case "/tray/readtest":
		// round 13 (03-Oct-2026): "Test reading from Tally": three requests for one day of the open company, their
		// counts and heads logged (readtest.go). Started by a person only, as the measuring tool is: a web page, FinCom's
		// own included, is refused; the tray icon (a program on this computer) sends no Origin and no Sec-Fetch header
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a read test request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "Test reading from Tally is started from the FinCom Bridge tray icon only, never from a web page."}}
		}
		// round 21 (2.1.10): owner only, while FinCom's "Trial tools on this computer" is on
		if err := trialToolsErr(); err != nil {
			return nil, err
		}
		// 13b: as the measuring tool: POST starts it in the bridge and answers at once, GET says how far (the tray polls)
		if r.Method == "POST" {
			o, _ := bodyObj(body)
			// round 19 (review finding 13): the tray asks a yes/no naming the company first; the preview starts nothing
			if truthy(o["preview"]) {
				return readTestPreview(str(o["company"])), nil
			}
			return startReadTest(str(o["company"])), nil
		}
		return readTestStatus(), nil
	case "/tray/fetchtest":
		// 2.2.3 (the owner's request): "Test fetching an entry": the forms of the fetch check (2.3.4: B, D, E and F) for one voucher, one at
		// a time (fetchtest.go). Started by a person only, as Test reading from Tally is: a web page, FinCom's own
		// included, is refused; the tray icon sends no Origin and no Sec-Fetch header
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a fetch test request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "Test fetching an entry is started from the FinCom Bridge tray icon only, never from a web page."}}
		}
		if err := trialToolsErr(); err != nil { // owner only, as the read test
			return nil, err
		}
		if r.Method == "POST" {
			o, _ := bodyObj(body)
			switch {
			case truthy(o["preview"]):
				return fetchTestPreview(str(o["company"])), nil
			case o["masterId"] != nil || truthy(o["skip"]):
				return answerFetchTest(o), nil
			}
			return startFetchTest(fetchTestInputs(o)), nil
		}
		return fetchTestStatus(), nil
	case "/tray/recorder-lock", "/tray/recorder-bench":
		// round 19 (the owner's question, "can the add-on hang Tally"): the lock of the open company's holding file for
		// 30 s and the time saving (trial.go; round 21: any company, the one open in Tally). Started by a person only, as
		// the other trial items
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a recorder trial request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "The recorder trial is run from the FinCom Bridge tray icon only, never from a web page."}}
		}
		if err := trialToolsErr(); err != nil { // round 21: owner only (FinCom's switch for this computer)
			return nil, err
		}
		if path == "/tray/recorder-bench" && r.Method != "POST" {
			return benchStatus(), nil
		}
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, _ := bodyObj(body)
		if path == "/tray/recorder-bench" {
			co := or(str(o["company"]), trayMeasureCompany())
			if truthy(o["preview"]) {
				if err := benchCheck(co); err != nil {
					return M{"ok": false, "error": err.Error()}, nil
				}
				return M{"ok": true, "company": co, "confirm": benchConfirmText(co)}, nil
			}
			// round 22 (the 2.1.10 code review's Low 8 / S6): the bridge starts it only with the tray's confirm, sent after
			// the yes/no naming the company
			if o["confirm"] != true {
				return M{"ok": false, "error": "The bridge asks first: choose Recorder trial: time saving in the FinCom tray icon, which names the company. Nothing was started."}, nil
			}
			return startBench(co), nil
		}
		res, err := recorderLockHolding(str(o["company"]))
		if err != nil {
			return M{"ok": false, "error": err.Error()}, nil
		}
		return res, nil
	case "/tray/recorder-send", "/tray/recorder-note":
		// round 18 (2.1.9): the recorder trial's two tray items (recorder.go). Started by a person only, as Test reading
		// from Tally is: a web page, FinCom's own included, is refused
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a recorder trial request from a web page (" + path + ", " + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "The recorder trial is run from the FinCom Bridge tray icon only, never from a web page."}}
		}
		if err := trialToolsErr(); err != nil { // round 21: owner only (FinCom's switch for this computer)
			return nil, err
		}
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		var res M
		var err error
		if path == "/tray/recorder-send" {
			// round 22 (the 2.1.10 reviews' Medium 3 / S3): the preview names the companies whose lines would go and
			// sends nothing; the send goes only with the tray's confirm (after its yes/no)
			o, _ := bodyObj(body)
			switch {
			case truthy(o["preview"]):
				res, err = recorderSendPreview()
			case o["confirm"] == true:
				res, err = recorderSendResults()
			default:
				err = errors.New("The bridge asks first: choose Recorder trial: send results in the FinCom tray icon, which names the companies whose lines would be sent. Nothing was sent.")
			}
		} else {
			res, err = recorderNoteChangeNumbers()
		}
		if err != nil {
			return M{"ok": false, "error": err.Error()}, nil
		}
		return res, nil
	case "/tray/rollback":
		// 2.2.0: "Roll back to the previous version" (update.go): the tray item, for whoever is at the computer, always
		// shown; it asks yes/no first ({preview: true} gives the question, {confirm: true} does it). A web page is refused
		if r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Sec-Fetch-Mode") != "" || r.Header.Get("Sec-Fetch-Dest") != "" {
			writeLog("Refused a rollback request from a web page (" + r.Header.Get("Origin") + ").")
			return nil, &httpErr{403, M{"ok": false, "error": "The rollback is chosen in the FinCom Bridge tray icon only, never from a web page."}}
		}
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, _ := bodyObj(body)
		switch {
		case truthy(o["preview"]):
			return rollbackPreview()
		case o["confirm"] == true:
			return rollBackBridge()
		}
		return nil, &httpErr{400, M{"ok": false, "error": "The bridge asks first: choose Roll back to the previous version in the FinCom tray icon. Nothing was changed."}}
	case "/companyguid":
		// a company whose Tally GUID changed (restored, re-created): confirmed on this computer, its new GUID is held
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		if !truthy(o["accept"]) {
			return M{"ok": true, "company": str(o["company"]), "guid": heldGUID(str(o["company"]))}, nil
		}
		return acceptCompanyGUID(str(o["company"]))
	case "/keepcheck":
		if err := readsOffErr(); err != nil {
			return nil, err
		}
		return testKeepMonth(co, qs.Get("ym"), qint(qs, "port"))
	// --- the tray icon's own questions
	case "/tray/status":
		return trayStatus(), nil
	case "/tray/browsers":
		return trayBrowsersRoute(r.Method, parseObj(body)) // 2.5.16: the paired browsers, one removed (browserkeys.go)
	case "/tray/newkey":
		return trayNewKeyRoute(r.Method) // 2.5.16: the owner disconnects FinCom's pages (keyorigin.go)
	case "/tray/fvu":
		return trayFvuRoute(r.Method, parseObj(body)) // 2.5.16: the owner confirms the FVU on this computer (fvu.go)
	case "/tray/pairopen":
		// 2.4.6 (pairopen.go): the install's first-start opening of FinCom: the setup's Finish page, the owner's tray
		return pairOpenRoute(r.Method, parseObj(body))
	case "/tray/pause":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, _ := bodyObj(body)
		setPaused(truthy(o["on"]))
		return trayStatus(), nil
	case "/tray/resume-reading":
		// the tray's "Resume reading": clears a stop the bridge made itself; a stop made from FinCom is lifted in FinCom
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		res, err := trayResumeReading()
		if err != nil {
			return nil, err
		}
		st := trayStatus()
		st["resumed"], st["byFinCom"] = res["resumed"], truthy(res["byFinCom"])
		return st, nil
	case "/tray/restart":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		go func() {
			time.Sleep(300 * time.Millisecond)
			writeLog("Restarting: asked from the tray icon")
			requestStop(3)
		}()
		return M{"ok": true, "restarting": true}, nil
	case "/tray/update":
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		return checkForUpdateTray(), nil // 2.5.4: the tray never waits for a download
	case "/tray/idle":
		// the tray, in the owner's Windows session, says how long the keyboard and mouse have been idle and whether Tally
		// is in front: a service cannot see that itself
		o, _ := bodyObj(body)
		setTrayIdle(toInt(o["session"]), num(o["idleSec"]), truthy(o["tallyFront"])) // audit fix: per session
		trayAlive(toInt(o["session"]))
		return M{"ok": true}, nil
	case "/tray/quit":
		// Quit in the tray: as a service, the icon is started again in this session 10 minutes later (2.5.19, the owner's
		// decision A of 23-Nov-2026; trayquit2519.go); until it reports, background reads wait (the typing gate)
		o, _ := bodyObj(body)
		trayQuitSession(toInt(o["session"]))
		if runMode == "service" {
			writeLog("The tray icon was closed (Quit); the bridge keeps running. Background reading waits until the icon is back: it is started again in 10 minutes")
		} else {
			writeLog("The tray icon was closed (Quit); the bridge keeps running")
		}
		return M{"ok": true}, nil
	case "/tray/check":
		// "Test connection" in the tray: Tally asked now, and a hello to FinCom's cloud with this computer's key
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		return trayCheck(), nil
	case "/tray/makemain":
		// "Switch to main bridge..." in the tray (the person said Yes): FinCom is told, then the bridge installs itself again
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		if err := switchToMain(true); err != nil {
			return nil, &httpErr{409, M{"ok": false, "error": err.Error()}}
		}
		writeLog("Switch to main bridge: asked from the tray icon")
		return M{"ok": true, "switching": true}, nil
	case "/tray/cloudkey":
		// the tray hands over bridge 1.15.0's key (protected for the Windows user, which the service cannot open)
		if err := needPost(r, "Use POST."); err != nil {
			return nil, err
		}
		o, err := bodyObj(body)
		if err != nil {
			return nil, err
		}
		return adoptCloudKey(str(o["key"]))
	}
	return nil, &httpErr{404, M{"ok": false, "error": "Unknown address " + path}}
}

// for "Test connection": which Tallys answer and with which companies; whether FinCom's cloud answers this computer's key
func trayCheck() M {
	t := M{"ok": false, "ports": []any{}, "companies": []any{}, "error": ""}
	var errs []string
	for _, s := range openCompanies(true) {
		if s["skipped"] == true {
			continue
		}
		if s["ok"] == true {
			t["ok"] = true
			t["ports"] = append(arr(t["ports"]), fmt.Sprint(toInt(s["port"])))
			for _, c := range sessCompanies(s) {
				t["companies"] = append(arr(t["companies"]), str(c["name"]))
			}
		} else if e := str(s["error"]); e != "" {
			errs = append(errs, fmt.Sprintf("port %d: %s", toInt(s["port"]), cut(e, 120)))
		}
	}
	if t["ok"] != true {
		t["error"] = strings.Join(errs, "; ")
	}
	c := M{"url": cfgS("CloudUrl") != "", "key": cloudKey() != "", "code": 0, "error": "", "firm": ""}
	if cloudOn() {
		r := invokeCloud(M{"kind": "hello", "info": M{"computer": computerName(), "user": ownerName()}}, 20)
		c["code"], c["error"] = r.code, r.err
		if r.json != nil {
			c["firm"] = str(r.json["firm"])
		}
	}
	return M{"ok": true, "tally": t, "cloud": c}
}

// this computer's bridge on a port: its /ping (no key needed), or nil when nothing answers there as a FinCom Bridge
func pingLocal(port int, timeout time.Duration) M {
	c := &http.Client{Timeout: timeout, Transport: &http.Transport{Proxy: nil}}
	r, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/ping", port))
	if err != nil {
		return nil
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 1<<16))
	if o := parseObj(string(b)); o != nil && str(o["impl"]) == "go" {
		return o
	}
	return nil
}

// the web server, on this computer only, on the port bound for it (bridgeport.go)
func serve(ln net.Listener) {
	// 2.5.4: each connection's accept time, so /ping's user and session checks share one TCP table taken after it
	srv := &http.Server{Handler: http.HandlerFunc(handle), ReadHeaderTimeout: 30 * time.Second, ConnContext: withAcceptTime}
	serving.Store(true)
	srv.SetKeepAlivesEnabled(false)
	go func() { _ = srv.Serve(ln) }()
	go func() { <-stopCh; _ = srv.Close() }()
}

func computerName() string {
	if n := os.Getenv("COMPUTERNAME"); n != "" {
		return n
	}
	h, _ := os.Hostname()
	return h
}

// for FinCom: Tally open / busy / closed (a busy Tally is open, only slow to answer)
func tallyStatus(sessions []M) M {
	st, since := tallyOverall(sessions)
	return M{"state": st, "since": since}
}

// for FinCom: the heartbeat to the cloud (every 30 s), and since when it has not got through
func beatStatus() M {
	ok, fail := beatTimes()
	return M{"every": beatEvery(), "last": fmtTime(ok), "missedSince": fmtTime(fail), "on": cloudOn()}
}
