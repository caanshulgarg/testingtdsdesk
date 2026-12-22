//go:build !windows

package main

// bridge 2.5.41 (pairtoken.go): the setup's one-time link. The token comes from the download's name, is kept in the
// install's record, traded once with FinCom's cloud (claim_install) for this computer's key, and removed after FinCom's
// final answer; the 6-digit code follows any failure. Made-up tokens and keys only; nothing goes to Tally.

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const tok2541 = "0123456789abcdef0123456789abcdef"

func TestR2541TokenFromSetupName(t *testing.T) {
	for in, want := range map[string]string{
		"FinComBridge-Setup-2.5.41-" + tok2541 + ".exe":     tok2541,
		"FinComBridge-Setup-2.5.41-" + tok2541 + " (1).exe": tok2541, // Chrome, Edge: a second download
		"FinComBridge-Setup-2.5.41-" + tok2541 + "(12).EXE": tok2541, // Firefox; Windows' case
		tok2541:                         tok2541,
		"FinComBridge-Setup-2.5.41.exe": "",
		"FinComBridge-Setup-2.5.41-" + tok2541[:31] + ".exe":             "",
		"FinComBridge-Setup-2.5.41-" + strings.ToUpper(tok2541) + ".exe": "",
		"FinComBridge-Setup-2.5.41-" + tok2541 + ".exe.txt":              "",
		"FinComBridge-Setup-2.5.41-" + tok2541 + " (1) (2).exe":          "",
		"": "",
	} {
		if got := pairTokenOf(in); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
	}
}

func TestR2541InstallNotesToken(t *testing.T) {
	newPairStand(t, "")
	st := filePairStore{Home}
	var said []string
	logf := func(s string) { said = append(said, s) }
	notePairToken(st, []string{"--mode", "sole", "--pairtoken=FinComBridge-Setup-2.5.41-" + tok2541 + " (1).exe"}, logf)
	if tk, live := pairTokenLive(st.get(pairTokenVal)); tk != tok2541 || !live {
		t.Fatalf("not noted: %q", st.get(pairTokenVal))
	}
	notePairToken(st, []string{"--pairtoken=FinComBridge-Setup-2.5.41.exe"}, logf) // the next setup carries none
	if st.get(pairTokenVal) != "" {
		t.Fatal("an earlier install's token kept")
	}
	for _, s := range said {
		if strings.Contains(s, tok2541) {
			t.Fatalf("the token in the install log: %s", s)
		}
	}
	nsi := readText(filepath.Join("installer", "FinComBridge.nsi"))
	for _, w := range []string{`StrCpy $PairToken ' --pairtoken="$EXEFILE"'`, "${Log} \"Running: $R0\"\n  ClearErrors\n  ExecWait '$R0$PairToken' $0"} {
		if !strings.Contains(nsi, w) {
			t.Errorf("the installer does not have %s", w)
		}
	}
	for _, f := range []string{"win_service.go", "win_user.go"} {
		if !strings.Contains(readText(f), "notePairToken(regPairStore{registry.") {
			t.Errorf("%s does not note the token", f)
		}
	}
}

// a stand-in FinCom cloud: claim_install answers from reply (code, body); hello and companies as FinCom does
type claimCloud struct {
	mu    sync.Mutex
	srv   *httptest.Server
	kinds []string
	raw   []string
	keys  []string
	reply func(n int) (int, string)
	n     int
}

func newClaimCloud(t *testing.T, reply func(n int) (int, string)) *claimCloud {
	c := &claimCloud{reply: reply}
	c.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		o := parseObj(string(b))
		c.mu.Lock()
		defer c.mu.Unlock()
		c.kinds = append(c.kinds, str(o["kind"]))
		c.raw = append(c.raw, string(b))
		c.keys = append(c.keys, r.Header.Get("x-fincom-device"))
		w.Header().Set("Content-Type", "application/json")
		switch str(o["kind"]) {
		case "claim_install":
			c.n++
			code, body := c.reply(c.n)
			w.WriteHeader(code)
			_, _ = w.Write([]byte(strings.ReplaceAll(body, "URL", c.srv.URL+"/")))
		case "hello":
			_, _ = w.Write([]byte(`{"ok":true,"firm":"Made-up & Co","device":"PC-1"}`))
		default:
			_, _ = w.Write([]byte(`{"ok":true,"links":{}}`))
		}
	}))
	t.Cleanup(c.srv.Close)
	return c
}

func claimStand(t *testing.T, reply func(n int) (int, string)) (*claimCloud, filePairStore) {
	newPairStand(t, "")
	ff := filepath.Join(t.TempDir(), "fake.json")
	_ = os.WriteFile(ff, []byte("{}"), 0o644)
	t.Setenv("TDSBRIDGE_FAKE", ff)
	c := newClaimCloud(t, reply)
	oldU, oldS, oldF := claimURLFn, claimSleep, claimFor
	t.Cleanup(func() { claimURLFn, claimSleep, claimFor = oldU, oldS, oldF; durableWaitAll() })
	claimURLFn = func() string { return c.srv.URL + "/" }
	claimSleep = func(time.Duration) {}
	st := filePairStore{Home}
	_ = st.set(pairTokenVal, tok2541+"|"+fmt.Sprint(time.Now().Unix()))
	return c, st
}

const key2541 = "fcd_" + "abcdef0123456789abcdef0123456789abcdef0123456789"

func noSecretsLogged(t *testing.T) {
	t.Helper()
	l := readText(logFile())
	if strings.Contains(l, tok2541) || strings.Contains(l, key2541) {
		t.Fatal("the token or the key in the log")
	}
}

func TestR2541ClaimLinksThisComputer(t *testing.T) {
	c, st := claimStand(t, func(int) (int, string) { return 200, `{"ok":true,"key":"` + key2541 + `","url":"URL"}` })
	sent := tallySent.Load()
	if cloudOn() {
		t.Fatal("connected before the claim")
	}
	dueAt(t, pairOpenGrace+time.Second, false) // the install's ask for the code waits while the token is held
	if pairOpenReady() {
		t.Fatal("the 6-digit code offered while the setup's link is held")
	}
	if got := claimInstall(st); got != "linked" {
		t.Fatalf("claim: %s", got)
	}
	if !cloudOn() || cloudKey() != key2541 || st.get(pairTokenVal) != "" {
		t.Fatalf("not linked, or the token kept: %v %q", cloudOn(), st.get(pairTokenVal))
	}
	c.mu.Lock()
	first, firstKey, kinds := parseObj(c.raw[0]), c.keys[0], strings.Join(c.kinds, ",")
	c.mu.Unlock()
	if !strings.HasPrefix(kinds, "claim_install,hello") {
		t.Fatalf("calls: %s", kinds)
	}
	if firstKey != "" || str(first["token"]) != tok2541 || str(first["computer"]) != computerName() || str(first["user"]) != ownerName() ||
		str(first["bridgeId"]) != "go-"+instanceID() || len(first) != 5 {
		t.Fatalf("the claim: %v (device key %q)", first, firstKey)
	}
	// linked: the install's ask opens no code (a computer connected already)
	if r, _ := pairOpenRoute("POST", M{"action": "take", "session": 1}); truthy(r["take"]) {
		t.Fatalf("the code offered after the link: %v", r)
	}
	noSecretsLogged(t)
	if tallySent.Load() != sent {
		t.Fatal("a request went to Tally")
	}
}

func TestR2541ClaimRefusedFallsBackToCode(t *testing.T) {
	for _, reason := range []string{"used", "expired"} {
		_, st := claimStand(t, func(int) (int, string) { return 410, `{"ok":false,"reason":"` + reason + `"}` })
		dueAt(t, pairOpenGrace+time.Second, false)
		if got := claimInstall(st); got != "refused" || cloudOn() || st.get(pairTokenVal) != "" {
			t.Fatalf("%s: %s, connected %v, token %q", reason, got, cloudOn(), st.get(pairTokenVal))
		}
		if !pairOpenReady() {
			t.Fatalf("%s: the 6-digit code not offered after the refusal", reason)
		}
		if claimInstall(st) != "" {
			t.Fatal("asked twice")
		}
		noSecretsLogged(t)
	}
}

func TestR2541ClaimRetriesThenGivesUp(t *testing.T) {
	c, st := claimStand(t, func(n int) (int, string) {
		if n < 3 {
			return 503, `{"busy":true}`
		}
		return 200, `{"ok":true,"key":"` + key2541 + `","url":"URL"}`
	})
	if got := claimInstall(st); got != "linked" || c.n != 3 {
		t.Fatalf("after two busy answers: %s (%d claims)", got, c.n)
	}
	// FinCom never reached: given up after claimFor, the token dropped, the code next
	_, st = claimStand(t, func(int) (int, string) { return 502, `` })
	claimFor = 0
	if got := claimInstall(st); got != "unreached" || st.get(pairTokenVal) != "" || cloudOn() {
		t.Fatalf("not reached: %s %q", got, st.get(pairTokenVal))
	}
}

func TestR2541AlreadyConnectedIgnoresToken(t *testing.T) {
	c, st := claimStand(t, func(int) (int, string) { return 200, `{"ok":true}` })
	setCfg("CloudUrl", c.srv.URL+"/")
	setCfg("CloudKeyGo", "plain:fcd_"+strings.Repeat("0", 48))
	if got := claimInstall(st); got != "connected" || st.get(pairTokenVal) != "" || len(c.kinds) != 0 {
		t.Fatalf("already connected: %s, token %q, calls %v", got, st.get(pairTokenVal), c.kinds)
	}
	if logLines("the setup's one-time link was not used") != 1 {
		t.Error("not said in the log")
	}
	noSecretsLogged(t)
}

func TestR2541WhatsAppHelp(t *testing.T) {
	u, ok := supportWhatsAppURL()
	if supportWhatsAppNumber == "" && (ok || u != "") {
		t.Fatal("an address with no number")
	}
	if ok && u != "https://wa.me/"+supportWhatsAppNumber {
		t.Fatalf("address %s", u)
	}
	tray := readText("win_tray.go")
	if !strings.Contains(tray, `add(30, "Get help on WhatsApp", mfString)`) || !strings.Contains(tray, "case 30:") {
		t.Error("win_tray.go: the WhatsApp item")
	}
}

// review S1: an upgrade of a computer linked before, downloaded from the Tally page (always a token in its name), whose
// service holds a key it cannot open yet (cloudOn false): never linked again, nothing asked of FinCom
func TestR2541ClaimNotOverAnUpgrade(t *testing.T) {
	for name, set := range map[string][2]string{
		"key not opened yet": {"CloudKeyGo", "dpapi:made-up-protected"},
		"old key":            {"CloudKey", "made-up-old"},
		"address only":       {"CloudUrl", "https://qbocskaiewaxqcvaunzc.supabase.co/functions/v1/tally-ingest"},
		"carried link":       {"PendingCloudUrl", "https://qbocskaiewaxqcvaunzc.supabase.co/functions/v1/tally-ingest"},
	} {
		c, st := claimStand(t, func(int) (int, string) { return 200, `{"ok":true,"key":"` + key2541 + `","url":"URL"}` })
		setCfg(set[0], set[1])
		if cloudOn() && name == "key not opened yet" {
			t.Fatal("the stand opened a protected key")
		}
		if got := claimInstall(st); got != "connected" || len(c.kinds) != 0 || st.get(pairTokenVal) != "" || cfgS(set[0]) != set[1] {
			t.Fatalf("%s: %s, calls %v, token %q", name, got, c.kinds, st.get(pairTokenVal))
		}
	}
	// linked meanwhile (FinCom's page) while the claim was answered: the claimed key is not used
	var c *claimCloud
	c, st := claimStand(t, func(int) (int, string) {
		setCfg("CloudUrl", "https://qbocskaiewaxqcvaunzc.supabase.co/functions/v1/tally-ingest")
		setCfg("CloudKeyGo", "dpapi:made-up-protected")
		return 200, `{"ok":true,"key":"` + key2541 + `","url":"URL"}`
	})
	if got := claimInstall(st); got != "connected" || cfgS("CloudKeyGo") != "dpapi:made-up-protected" || strings.Contains(strings.Join(c.kinds, ","), "hello") {
		t.Fatalf("linked meanwhile: %s %v", got, c.kinds)
	}
	noSecretsLogged(t)
}

// review: a token over 10 minutes old is dropped unasked; a redirect is a final answer, never followed
func TestR2541ClaimStaleTokenAndRedirect(t *testing.T) {
	c, st := claimStand(t, func(int) (int, string) { return 200, `{"ok":true}` })
	_ = st.set(pairTokenVal, tok2541+"|"+fmt.Sprint(time.Now().Add(-11*time.Minute).Unix()))
	if got := claimInstall(st); got != "refused" || st.get(pairTokenVal) != "" || len(c.kinds) != 0 {
		t.Fatalf("stale: %s %v", got, c.kinds)
	}
	_ = st.set(pairTokenVal, tok2541) // no time: not one the install noted
	if got := claimInstall(st); got != "refused" || len(c.kinds) != 0 {
		t.Fatalf("no time: %s", got)
	}
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("the redirect was followed")
	}))
	t.Cleanup(other.Close)
	redir := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL, http.StatusTemporaryRedirect)
	}))
	t.Cleanup(redir.Close)
	claimURLFn = func() string { return redir.URL + "/" }
	_ = st.set(pairTokenVal, tok2541+"|"+fmt.Sprint(time.Now().Unix()))
	if got := claimInstall(st); got != "refused" || st.get(pairTokenVal) != "" || cloudOn() {
		t.Fatalf("redirect: %s", got)
	}
}
