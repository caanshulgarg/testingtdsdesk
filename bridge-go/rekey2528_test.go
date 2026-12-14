package main

// next-fix-bridge-rekey (for bridge 2.5.28; staging 14-Dec-2026, a shared Windows server): one Windows login's bridge came
// back after each restart of its worker (every ~30 minutes) as a NEW bridge (a new id, go-…) with no link to FinCom, and
// the page made it a new computer key each time: four tally_devices rows for one login, three of them silent. Its id,
// its link and its port live in the settings file; a run that could not keep them started afresh. Here:
//   1. a settings file that is there but cannot be read now is never written over: its .bak is used, else the standard
//      settings for this run only, and saving is refused (the file keeps the bridge's id, its key and its link);
//   2. a computer key from FinCom is taken only when the settings can be saved: else it is refused before FinCom is
//      asked anything (the key never bound to a bridge that would lose it at its next start), in plain words.
// Nothing here asks anything of Tally. Made-up names and keys only.
import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func r2528Settings(t *testing.T, text string) string {
	dir := t.TempDir()
	oldC, oldH, oldR, oldRn := ConfigPath, Home, readSettingsFn, renameFn
	t.Cleanup(func() {
		durableWaitAll()
		readSettingsFn, renameFn = oldR, oldRn
		ConfigPath, Home = oldC, oldH
		loadConfigRO()
	})
	ConfigPath, Home = filepath.Join(dir, "tds-bridge.config.json"), dir
	text = strings.Replace(text, "{", `{"LogFile":"`+filepath.ToSlash(filepath.Join(dir, "b.log"))+`",`, 1)
	if err := os.WriteFile(ConfigPath, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	return text
}

func TestR2528UnreadableSettingsNotWrittenOver(t *testing.T) {
	text := r2528Settings(t, `{"Port":9106,"InstanceId":"abcdef012345","Key":"madeupkey","CloudUrl":"https://qbocskaiewaxqcvaunzc.supabase.co/functions/v1/tally-ingest","CloudKeyGo":"madeup-protected"}`)
	// Windows: another program holds the file, or this login may not read it (a shared server)
	readSettingsFn = func(string) ([]byte, error) { return nil, errors.New("Access is denied.") }
	loadConfig()
	durableWaitAll()
	if got := readText(ConfigPath); got != text {
		t.Fatalf("the settings were written over:\n%s", got)
	}
	if cfgS("InstanceId") == "abcdef012345" || cfgS("CloudKeyGo") != "" {
		t.Fatalf("settings it could not read: %q %q", cfgS("InstanceId"), cfgS("CloudKeyGo"))
	}
	if err := saveConfigErr(); err == nil || !strings.Contains(err.Error(), "could not be read") {
		t.Fatalf("saving allowed over a file it could not read: %v", err)
	}
	saveConfig()
	durableWaitAll()
	if got := readText(ConfigPath); got != text {
		t.Fatalf("saveConfig wrote over it:\n%s", got)
	}
	// its backup readable: the bridge's id, key and link from it (still not written over)
	_ = os.WriteFile(bakOf(ConfigPath), []byte(text), 0o644)
	loadConfig()
	durableWaitAll()
	if cfgS("InstanceId") != "abcdef012345" || cfgS("CloudKeyGo") != "madeup-protected" || toInt(cfg("Port")) != 9106 {
		t.Fatalf("not from its backup: %q %q %v", cfgS("InstanceId"), cfgS("CloudKeyGo"), cfg("Port"))
	}
	if readText(ConfigPath) != text {
		t.Fatal("written over after reading its backup")
	}
	// readable again (the next start): as always, and saved
	readSettingsFn = readFileRetry
	loadConfig()
	if cfgS("InstanceId") != "abcdef012345" || saveConfigErr() != nil {
		t.Fatalf("the readable file: %q %v", cfgS("InstanceId"), saveConfigErr())
	}
}

// a file that is not there is the first start, as before: made and saved
func TestR2528NoSettingsFileIsAFirstStart(t *testing.T) {
	r2528Settings(t, `{}`)
	_ = os.Remove(ConfigPath)
	loadConfig()
	durableWaitAll()
	o := newOrdered()
	if o.UnmarshalText(readText(ConfigPath)) != nil || !validInstanceID(str(o.Get("InstanceId"))) || str(o.Get("InstanceId")) != cfgS("InstanceId") {
		t.Fatalf("the first start's settings not saved: %s", readText(ConfigPath))
	}
}

func TestR2528KeyRefusedWhenSettingsCannotBeSaved(t *testing.T) {
	f := newStandTally(t)
	c := newStandCloud(t)
	standBridge(t, f, c.cfg())
	ff := filepath.Join(t.TempDir(), "fake.json")
	_ = os.WriteFile(ff, []byte("{}"), 0o644)
	t.Setenv("TDSBRIDGE_FAKE", ff)
	oldKey, newKey := cloudKey(), "fcd_"+strings.Repeat("1", 48)
	oldRn := renameFn
	t.Cleanup(func() { durableWaitAll(); renameFn = oldRn })
	renameFn = func(a, b string) error {
		if filepath.Clean(b) == filepath.Clean(ConfigPath) {
			return errors.New("Access is denied.")
		}
		return oldRn(a, b)
	}
	c.mu.Lock()
	n := len(c.kinds)
	c.mu.Unlock()
	_, err := setCloudLink(M{"url": c.srv.URL + "/", "key": newKey})
	if err == nil || !strings.Contains(err.Error(), "cannot save its settings") {
		t.Fatalf("a key it could not keep was taken: %v", err)
	}
	c.mu.Lock()
	asked := append([]string{}, c.kinds[n:]...)
	c.mu.Unlock()
	if len(asked) != 0 {
		t.Fatalf("FinCom was asked with a key the bridge could not keep: %v", asked)
	}
	if cloudKey() != oldKey {
		t.Fatal("the link changed")
	}
	// saving works again: taken as before
	renameFn = oldRn
	if _, err := setCloudLink(M{"url": c.srv.URL + "/", "key": newKey}); err != nil {
		t.Fatal(err)
	}
	if cloudKey() != newKey {
		t.Fatal("the new key is not kept")
	}
}
