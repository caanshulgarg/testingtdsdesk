// The settings (tds-bridge.config.json, as the PowerShell bridge keeps them) and the log.
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var reMu sync.Mutex

// Ordered is a JSON object that keeps its keys in order, so the settings file reads as before
type Ordered struct {
	keys []string
	vals map[string]any
}

func newOrdered() *Ordered          { return &Ordered{vals: map[string]any{}} }
func (o *Ordered) Get(k string) any { return o.vals[k] }
func (o *Ordered) Has(k string) bool {
	_, ok := o.vals[k]
	return ok
}
func (o *Ordered) Set(k string, v any) {
	if _, ok := o.vals[k]; !ok {
		o.keys = append(o.keys, k)
	}
	o.vals[k] = v
}

// a name taken off (2.5.16)
func (o *Ordered) Delete(k string) {
	if _, ok := o.vals[k]; !ok {
		return
	}
	delete(o.vals, k)
	for i, x := range o.keys {
		if x == k {
			o.keys = append(o.keys[:i:i], o.keys[i+1:]...)
			break
		}
	}
}
func (o *Ordered) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteString("{\n")
	for i, k := range o.keys {
		kb, _ := json.Marshal(k)
		vb, err := json.MarshalIndent(o.vals[k], "  ", "  ")
		if err != nil {
			return nil, err
		}
		b.WriteString("  ")
		b.Write(kb)
		b.WriteString(": ")
		b.Write(vb)
		if i < len(o.keys)-1 {
			b.WriteString(",")
		}
		b.WriteString("\n")
	}
	b.WriteString("}")
	return b.Bytes(), nil
}
func (o *Ordered) UnmarshalText(s string) error {
	d := json.NewDecoder(strings.NewReader(strings.TrimPrefix(s, "\ufeff")))
	d.UseNumber()
	t, err := d.Token()
	if err != nil {
		return err
	}
	if t != json.Delim('{') {
		return fmt.Errorf("not an object")
	}
	for d.More() {
		kt, err := d.Token()
		if err != nil {
			return err
		}
		var v any
		if err := d.Decode(&v); err != nil {
			return err
		}
		o.Set(kt.(string), normNumbers(v))
	}
	// 2.5.15: a file cut short (no closing brace: a power cut, a full disk) is not whole: never read as fewer settings
	// (the computer's key would be lost when the settings are written again); its .bak is read instead (loadConfig)
	if t, err := d.Token(); err != nil || t != json.Delim('}') {
		return fmt.Errorf("the settings stop part-way (not a whole file)")
	}
	return nil
}

// --- the running bridge's settings
var (
	cfgMu      sync.Mutex
	Cfg        = newOrdered()
	ConfigPath string
	Home       string // the bridge's folder (the PowerShell bridge's $PSScriptRoot)
)

func cfg(k string) any {
	cfgMu.Lock()
	defer cfgMu.Unlock()
	return Cfg.Get(k)
}
func cfgS(k string) string { return str(cfg(k)) }
func cfgB(k string) bool   { return truthy(cfg(k)) }
func setCfg(k string, v any) {
	cfgMu.Lock()
	Cfg.Set(k, v)
	cfgMu.Unlock()
}

// Get-KeepNum: a whole number above 0 from the settings, else the default
func keepNum(k string, def int) int {
	v := toInt(cfg(k))
	if v > 0 {
		return v
	}
	return def
}

// a number setting that may be 0 (2.2.1: the recorder's waits); def when it is not set or below 0
func keepNumZero(k string, def int) int {
	v := cfg(k)
	if v == nil || strings.TrimSpace(str(v)) == "" {
		return def
	}
	if n := toInt(v); n >= 0 {
		return n
	}
	return def
}

func newBridgeKey() string {
	chars := "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	out := make([]byte, 24)
	for i, x := range b {
		out[i] = chars[int(x)%len(chars)]
	}
	return string(out)
}

func defaultSettings() *Ordered {
	d := newOrdered()
	d.Set("Port", float64(9100))
	d.Set("TallyHost", "127.0.0.1")
	d.Set("TallyPorts", "auto")
	d.Set("OnlyMySession", true)
	d.Set("PairWindowMin", float64(15))
	d.Set("GentleMs", float64(150))
	d.Set("StatusCacheSec", float64(30))
	d.Set("FallbackPorts", []any{float64(9000), float64(9001), float64(9002), float64(9003), float64(9004), float64(9005)})
	d.Set("TallyTimeoutSec", float64(120))
	d.Set("Key", "")
	d.Set("LogFile", filepath.Join(Home, "tds-bridge.log"))
	d.Set("AllowImport", true)
	d.Set("SyncDir", "")
	d.Set("SyncCompanies", []any{})
	d.Set("AllowedOrigins", []any{"https://app.fincom.live", "https://staging.fincom.live"}) // 2.4.7: FinCom's sites only (DevOrigins: tests and development only); 2.5.16: the sites come from the build (keyorigin.go)
	d.Set("KeepInStep", nil)
	d.Set("CloudUrl", "")
	d.Set("CloudKey", "")
	d.Set("KeepSchedule", "")
	d.Set("KeepDailyAt", "")
	return d
}

// next-fix-bridge-rekey (for 2.5.28; staging 14-Dec-2026, a shared server: one login's bridge came back after each restart
// as a new bridge with no link to FinCom, and the page made it a new computer key each time): the settings file read with
// the short retries of a held file (safefile.go readFileRetry). One that is there but cannot be read even so (another
// program holds it, or this login may not read it) is never written over: its .bak, else the standard settings for this
// run, and saving refused (settingsNoSave) until a start reads it again, so the bridge's id, key and link stay in it
var (
	readSettingsFn = readFileRetry
	settingsNoSave string // why the settings may not be saved this run ("" when they may)
)

// loadConfig reads the settings; settings added in a newer version are written into an older file
func loadConfig() {
	d := defaultSettings()
	need := false
	settingsNoSave = ""
	if exists(ConfigPath) {
		o := newOrdered()
		raw, rerr := readSettingsFn(ConfigPath)
		err := rerr
		if rerr == nil {
			err = o.UnmarshalText(strings.TrimPrefix(string(raw), "\ufeff"))
		} else if !os.IsNotExist(rerr) {
			settingsNoSave = "the settings file " + ConfigPath + " could not be read (" + rerr.Error() + "), so it is not written over"
		}
		if err != nil {
			// 2.5.15 (safefile.go): the copy kept before the last change (.bak), when whole: the computer's key, port and
			// choices kept; only when neither can be read the standard settings
			if b := newOrdered(); exists(bakOf(ConfigPath)) && b.UnmarshalText(readText(bakOf(ConfigPath))) == nil {
				fmt.Println("  The settings file could not be read (" + err.Error() + "). Its backup (" + filepath.Base(bakOf(ConfigPath)) + ") is used.")
				o, err, need = b, nil, true
			}
		}
		if err != nil {
			fmt.Println("  The settings file could not be read (" + err.Error() + "). Starting with the standard settings.")
			need = true
		} else {
			for _, k := range d.keys {
				if !o.Has(k) {
					need = true
				}
			}
			for _, k := range o.keys {
				d.Set(k, o.Get(k))
			}
		}
	} else {
		need = true
	}
	// 2.5.16 (servicestate.go): the service's fixed settings, whatever the file says
	before0, _ := d.MarshalJSON()
	applyServicePolicy(d)
	if after0, _ := d.MarshalJSON(); string(after0) != string(before0) {
		need = true
	}
	if str(d.Get("Key")) == "" {
		d.Set("Key", newBridgeKey())
		need = true
	}
	// never a port 0 in the settings (0 means "find it"; an old file or a hand edit may hold one)
	before, _ := d.MarshalJSON()
	guardPorts(d)
	if after, _ := d.MarshalJSON(); string(after) != string(before) {
		need = true
	}
	// this install's id for FinCom (body.bridge.id): made once, then kept
	if !validInstanceID(str(d.Get("InstanceId"))) {
		d.Set("InstanceId", newInstanceID())
		need = true
	}
	cfgMu.Lock()
	Cfg = d
	cfgMu.Unlock()
	if settingsNoSave != "" {
		// (said once Cfg is these settings: the log is the one they name)
		writeLog("Settings: " + settingsNoSave + "; FinCom Bridge runs on " + map[bool]string{true: "its backup", false: "the standard settings"}[exists(bakOf(ConfigPath))] + " until it can read it, and takes no new computer key from FinCom meanwhile")
	} else if need {
		saveConfig()
	}
}

// loadConfigRO: the settings read for the tray and the compare tool, which never write them (the service does)
func loadConfigRO() {
	d := defaultSettings()
	o := newOrdered()
	if o.UnmarshalText(readText(ConfigPath)) == nil {
		for _, k := range o.keys {
			d.Set(k, o.Get(k))
		}
	}
	guardPorts(d)
	cfgMu.Lock()
	Cfg = d
	cfgMu.Unlock()
}

var cfgStamp time.Time

func saveConfig() {
	if err := saveConfigErr(); err != nil {
		writeLog("Could not save the settings: " + err.Error())
	}
}

// saveConfig, with its failure said to the caller (next-fix-bridge-rekey: a computer key is taken only when it can be kept)
func saveConfigErr() error {
	if settingsNoSave != "" {
		return errors.New(settingsNoSave)
	}
	cfgMu.Lock()
	guardPorts(Cfg)
	b, err := json.Marshal(Cfg)
	cfgMu.Unlock()
	if err != nil {
		return err
	}
	// 2.5.15 (safefile.go): flushed and put in place by one rename; the settings before (when whole) kept as .bak
	if err := saveFileBak(ConfigPath, string(b), func(x []byte) bool { return newOrdered().UnmarshalText(string(x)) == nil }); err != nil {
		return err
	}
	if t, ok := mtime(ConfigPath); ok {
		cfgStamp = t
	}
	return nil
}

// settings changed by hand (or by FinCom's setup) while the bridge runs are read again (Sync-WorkerConfig)
func syncConfig() {
	t, ok := mtime(ConfigPath)
	if !ok || t.Equal(cfgStamp) {
		return
	}
	cfgStamp = t
	o := newOrdered()
	if err := o.UnmarshalText(readText(ConfigPath)); err != nil {
		return
	}
	guardPorts(o)
	applyServicePolicy(o) // 2.5.16: never a fixed setting of the service from the file
	cfgMu.Lock()
	for _, k := range o.keys {
		Cfg.Set(k, o.Get(k))
	}
	cfgMu.Unlock()
	// next-fix-bridge-rekey (review): the file could not be read at the start and is read now: its values taken (above),
	// and it may be saved again
	if settingsNoSave != "" {
		settingsNoSave = ""
		writeLog("Settings: the settings file can be read again; FinCom Bridge uses it and saves its changes again")
	}
}

// --- the log: never holds keys, codes or passwords. 2.2.0: kept 30 days: at the first line of a new day the log is
// renamed to <log>.<yyyy-mm-dd> (its last day), and at 5 MB within a day to <log>.<yyyy-mm-dd>-2, -3...; at each such
// rotation the bridge's own date-named copies (and its old numbered ones, <log>.1 to .5) older than 30 days are deleted.
// Nothing else in the folder is touched
var logMu sync.Mutex

func protectLogText(msg string) string {
	m := re(`(?i)\bBearer\s+[A-Za-z0-9._~+/=-]+`).ReplaceAllString(msg, "Bearer ***")
	m = re(`(?i)\b(key|token|password|passwd|secret|code|authorization|x-tds-key)("?\s*[:=]\s*"?)[^\s",;&<]+`).ReplaceAllString(m, "${1}${2}***")
	m = re(`\btdsd_[0-9a-f]{16,}\b`).ReplaceAllString(m, "tdsd_***")
	m = re(`\bfcd_[0-9a-f]{16,}\b`).ReplaceAllString(m, "fcd_***")
	if k := cfgS("Key"); len(k) >= 8 {
		m = strings.ReplaceAll(m, k, "***")
	}
	return m
}

// 2.5.16: the tray icon of the service install writes its own log (the service's folder is not the user's to change)
var logFileOverride string

func logFile() string {
	if logFileOverride != "" {
		return logFileOverride
	}
	f := cfgS("LogFile")
	if f == "" {
		f = filepath.Join(Home, "tds-bridge.log")
	}
	return f
}

var logEcho = true

// 2.5.16: no log file at all (the service until its own folder is ready)
var logOff atomic.Bool

func writeLog(msg string) {
	line := time.Now().Format("2006-01-02 15:04:05") + "  " + protectLogText(msg)
	lastLogText.Store(line) // 2.5.10: its kind (never its words) is said after a stall (selfheal.go)
	logMu.Lock()
	defer logMu.Unlock()
	if logEcho {
		fmt.Println(line)
	}
	if logOff.Load() {
		return // 2.5.16: the service before its own folder is ready writes no file (servicestate.go)
	}
	f := logFile()
	if fi, err := os.Stat(f); err == nil && fi.Mode().IsRegular() {
		day := fi.ModTime().Format("2006-01-02")
		if day != time.Now().Format("2006-01-02") || fi.Size() > 5*1024*1024 {
			rotateLog(f, day)
		}
	}
	_ = appendText(f, line+"\r\n")
}

// the log renamed to its date (a second one that day: -2, -3...), then the bridge's own old copies pruned
func rotateLog(f, day string) {
	to := f + "." + day
	for i := 2; exists(to) && i < 1000; i++ {
		to = fmt.Sprintf("%s.%s-%d", f, day, i)
	}
	_ = os.Rename(f, to)
	pruneLogs(f, 30*24*time.Hour)
}

// the bridge's own copies of its log older than keep: <log>.<yyyy-mm-dd>[-n] and <log>.1 to .9, regular files only
func pruneLogs(f string, keep time.Duration) {
	base := filepath.Base(f)
	m, _ := filepath.Glob(filepath.Join(filepath.Dir(f), base+".*"))
	own := regexp.MustCompile(`^` + regexp.QuoteMeta(base) + `\.(\d{4}-\d{2}-\d{2}(-\d+)?|[1-9])$`)
	for _, p := range m {
		fi, err := os.Lstat(p)
		if err != nil || !fi.Mode().IsRegular() || !own.MatchString(filepath.Base(p)) {
			continue
		}
		if time.Since(fi.ModTime()) > keep {
			_ = os.Remove(p)
		}
	}
}

// --- PostOnly (round 11, 03-Oct-2026): the companies this computer may post to. The setting is a JSON array of company
// names ("PostOnly": ["ZZ TEST"]); missing or empty means no restriction. The names are compared folded (case and
// spacing aside), as everywhere else

// the list as set (trimmed, empties dropped); nil when there is no restriction
func postOnlyList() []string {
	var o []string
	for _, n := range strs(cfg("PostOnly")) {
		if n = strings.TrimSpace(n); n != "" {
			o = append(o, n)
		}
	}
	return o
}

// why a posting to this company is refused by PostOnly ("" when it may go)
func postOnlyRefusal(company string) string {
	list := postOnlyList()
	if len(list) == 0 {
		return ""
	}
	want := foldName(company)
	for _, n := range list {
		if foldName(n) == want {
			return ""
		}
	}
	return "This computer posts only to " + strings.Join(list, ", ") + " (PostOnly); posting to " + company + " refused"
}

// why removing an entry from this company (/unpost) is refused by PostOnly ("" when it may go)
func postOnlyUnpostRefusal(company string) string {
	if why := postOnlyRefusal(company); why != "" {
		return strings.Replace(why, "; posting to "+company+" refused", "; removing from "+company+" refused", 1)
	}
	return ""
}

// the installer's -DPOSTONLY (one name, or names separated by ';'): written into the settings when given, never over a
// PostOnly set by hand
var installPostOnly string

func setPostOnly(c *Ordered, v string) {
	// round 12 (03-Oct-2026, the owner's decision): POSTONLY="any" clears an installer-set list (an empty list: any
	// company) and marks it the owner's, so a later installer never puts a list back; a list set by hand, or one
	// already marked the owner's, is left as it is
	if strings.EqualFold(strings.TrimSpace(v), "any") {
		if c.Has("PostOnly") && str(c.Get("PostOnlyBy")) != "installer" {
			return
		}
		c.Set("PostOnly", []any{})
		c.Set("PostOnlyBy", "owner")
		return
	}
	var names []any
	for _, n := range strings.Split(v, ";") {
		if n = strings.TrimSpace(n); n != "" {
			names = append(names, n)
		}
	}
	if len(names) == 0 {
		return
	}
	// a list set by hand (no PostOnlyBy, or one that is not "installer") is never replaced; an installer-set one is
	if c.Has("PostOnly") && str(c.Get("PostOnlyBy")) != "installer" {
		return
	}
	c.Set("PostOnly", names)
	c.Set("PostOnlyBy", "installer")
}

// --- settings from FinCom (round 15, 03-Oct-2026): the beat's answer may carry settings: {postOnly: array|null,
// postBatchBills: n|null, postBatchBank: n|null, at}. A non-null value is applied at once over the file's value, kept in
// the file (PostOnlyBy / PostBatchBy "fincom", SettingsAt) so it survives a restart, and logged once per change
func applyCloudSettings(j M) {
	st := obj(j["settings"])
	if st == nil {
		return
	}
	at := str(st["at"])
	changed := false
	if v, ok := st["postOnly"]; ok && v != nil {
		var names []string
		for _, n := range strs(v) {
			if len(names) >= 20 { // review finding 9: the same bounds as the cloud's function (20 names, 200 characters)
				break
			}
			if n = strings.TrimSpace(n); n != "" {
				if len(n) > 200 {
					n = n[:200]
				}
				names = append(names, n)
			}
		}
		if strings.Join(names, "|") != strings.Join(postOnlyList(), "|") || cfgS("PostOnlyBy") != "fincom" {
			setCfg("PostOnly", toAny(names))
			setCfg("PostOnlyBy", "fincom")
			changed = true
		}
	}
	for key, k := range map[string]string{"postBatchBills": "PostBatchBills", "postBatchBank": "PostBatchBank"} {
		if v, ok := st[key]; ok && v != nil {
			n := clampBatch(toInt(v)) // bounds 1..500
			if toInt(cfg(k)) != n || cfgS("PostBatchBy") != "fincom" {
				setCfg(k, float64(n))
				setCfg("PostBatchBy", "fincom")
				changed = true
			}
		}
	}
	if at != "" && cfgS("SettingsAt") != at {
		setCfg("SettingsAt", at)
		changed = true
	}
	if !changed {
		return
	}
	saveConfig()
	writeLog(fmt.Sprintf("Settings from FinCom: posts only to %s; bills per request %d; bank lines per request %d (set at %s)",
		or(strings.Join(postOnlyList(), ", "), "any company"), postBatchBills(), postBatchBank(), or(at, "-")))
}
