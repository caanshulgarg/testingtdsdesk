package main

// FVU 1.2 (Protean, 17-Aug-2026) for the forms of the Income-tax Act, 2025 (138, 140, 143, 144; tax year 2026-27 on),
// beside the older FVU (9.5 or 8.7) for 24Q/26Q/27Q/27EQ: each its own setting and confirmation, picked by the
// statement itself; FVU 1.2 called the way its main method takes it (7 arguments), from an explicit class path (its
// manifest names pdfbox-app-1.8.8.jar, which Protean's zip does not have and FVU 1.2 never loads), from its own folder
// (e-mudhra.cer); its online version check said in plain words; its window thread, left running after the answer, never
// holds the run; and Tally's requests are answered while it runs. Made-up names only; a stand-in java (a shell script).
import (
	"archive/zip"
	"bytes"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const fvu12BH = "1^FH^NS1^R^26122026^1^D^BLRF02329F^1^FinCom^^^^^^^^\r\n" +
	"2^BH^1^2^140^^^^^^^^BLRF02329F^^AAAFF1234F^202728^202627^Q1^Fixture Traders^INDIA^^^^^^\r\n3^CD^1^1\r\n"

// a stand-in FVU 1.2 folder (its manifest as Protean ships it, pdfbox missing) and java that records what it was given;
// what the stand-in does is set by the file MODE
func fvu12Here(t *testing.T, logHere bool) (dir, javaLog, mode string) {
	if os.PathSeparator == '\\' {
		t.Skip("the stand-in java is a shell script")
	}
	dir = t.TempDir()
	if logHere {
		r2515LogHere(t, dir)
	}
	fv := filepath.Join(dir, "FVU12")
	_ = os.MkdirAll(fv, 0o755)
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	w, _ := z.Create("META-INF/MANIFEST.MF")
	_, _ = w.Write([]byte("Manifest-Version: 1.0\r\nClass-Path: bcprov-jdk15to18-1.80.jar barbecue-1.5.jar pd4ml.jar ss_cs\r\n s2.jar VersionValidator.jar pdfbox-app-1.8.8.jar sun.misc.base64decod\r\n er.jar\r\nMain-Class: com.tin.FVU.FVU\r\n"))
	_ = z.Close()
	jar := filepath.Join(fv, "TDS_STANDALONE_FVU_1.2.jar")
	_ = os.WriteFile(jar, b.Bytes(), 0o644)
	for _, n := range []string{"bcprov-jdk15to18-1.80.jar", "barbecue-1.5.jar", "pd4ml.jar", "ss_css2.jar", "VersionValidator.jar", "sun.misc.base64decoder.jar", "e-mudhra.cer"} {
		_ = os.WriteFile(filepath.Join(fv, n), []byte("stand-in "+n), 0o644)
	}
	javaLog = filepath.Join(dir, "java-args.txt")
	mode = filepath.Join(dir, "MODE")
	java := filepath.Join(dir, "jre", "bin", "java")
	_ = os.MkdirAll(filepath.Dir(java), 0o755)
	// $1 -cp, $2 the class path, $3 the main class, $4 the statement, $5 the error file, $6 the upload file, $7 0, $8 1.2,
	// $9 0, ${10} the challan file; FVU 1.2 writes its version check to ./fvu.log and its run to <upload>.log
	_ = os.WriteFile(java, []byte(`#!/bin/sh
L='`+javaLog+`'
for a in "$@"; do printf '%s|' "$a" >> "$L"; done; echo >> "$L"
ls >> "$L.cwd"
m=$(cat '`+mode+`' 2>/dev/null)
case "$m" in
 offline) echo "the proxy validator is false" > fvu.log ;;
 newer) printf 'the proxy validator is true\n--result--9.5^2.191^2.1321^1.3\n' > fvu.log ;;
 dialog) echo "the proxy validator is true" > fvu.log; exec sleep 30 ;;
 nothing) echo "Inside RPU func" > "$6.log"; exit 0 ;;
 hang) echo made > "$6"; echo p > "$(dirname "$6")/rp.png"; exec sleep 30 ;;
 slow) sleep 2 ;;
 quit) exit 0 ;;
esac
d=$(dirname "$6"); b=$(basename "$6" .fvu)
if [ "$m" = errors ]; then printf '1^NA^NA^^^T-FV-1041^Challan Input File (CSI File) is Mandatory\r\n' > "$5"; echo e > "$d/${b}err.html"
else echo made > "$6"; echo pdf > "$d/BLRF02329F_140_Q1_202627.pdf"; echo s > "$d/$b.html"; echo p > "$d/rp.png"; echo j > "$d/barcode.jpeg"; echo w > "$d/${b}_PAN_Statistics.html"; fi
echo "END TIME : now" >> "$6.log"
exec sleep 30
`), 0o755)
	setCfg("FvuJar12", jar)
	setCfg("FvuJar", filepath.Join(dir, "FVU", "FVU_STANDALONE.jar"))
	setCfg("FvuOut", filepath.Join(dir, "out"))
	setCfg("JavaExe", java)
	setCfg("FvuJarSha256", "")
	setCfg("FvuJar12Sha256", "")
	was, wait := runMode, fvuWait
	runMode = "window"
	t.Cleanup(func() { runMode, fvuWait = was, wait })
	return
}

func fvu12Confirm(t *testing.T) {
	g, _ := trayFvuRoute("GET", nil)
	v := obj(g["v12"])
	if v["ok"] != true || str(v["sha256"]) == "" || v["confirmed"] == true {
		t.Fatalf("the tray's look at FVU 1.2: %v", g)
	}
	p, _ := trayFvuRoute("POST", M{"sha256": v["sha256"], "regime": "12"})
	if p["ok"] != true || cfgS("FvuJar12Sha256") != str(v["sha256"]) || cfgS("FvuJarSha256") != "" {
		t.Fatalf("confirm FVU 1.2: %v", p)
	}
}

// the statement says which FVU: a form of the 2025 Act (tax year 2026-27 on) FVU 1.2, any other the older FVU
func TestFvu12StatementOf(t *testing.T) {
	for _, c := range []struct {
		text, form, q string
		v12           bool
	}{
		{fvu12BH, "140", "Q1", true},
		{strings.Replace(fvu12BH, "^140^", "^138^", 1), "138", "Q1", true},
		{strings.Replace(strings.Replace(fvu12BH, "^140^", "^143^", 1), "^Q1^", "^Q3^", 1), "143", "Q3", true},
		{strings.Replace(fvu12BH, "^140^", "^144^", 1), "144", "Q1", true},
		{"1^FH^NS1^C^15012026^1^D^DELZ12345A^1^TRACES^^^^^^^\r\n2^BH^1^1^26Q^^^^^123456789012345^^^^DELZ12345A^^AAGCL4827M^202526^202627^Q3^ZZ\r\n", "26Q", "Q3", false},
		{"FH^NS^R", "", "", false},
		{"", "", "", false},
	} {
		v12, form, q := fvuStatementOf(c.text)
		if v12 != c.v12 || form != c.form || q != c.q {
			t.Errorf("%q: %v %q %q", cutRunes(c.text, 60), v12, form, q)
		}
	}
}

// FVU 1.2 as its main method takes it: an explicit class path (the jar, then each Class-Path jar that is there; never
// the missing pdfbox), its Main-Class, then the statement, error file and upload file under a short plain name, 0, 1.2,
// 0 and the challan file; from its own folder's copy (e-mudhra.cer beside it); its window left running does not hold
// the answer
func TestFvu12RunsAsShipped(t *testing.T) {
	dir, javaLog, _ := fvu12Here(t, true)
	// the older FVU's confirmation is not FVU 1.2's
	if r := invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627_DRAFT.txt"}); r["ok"] == true || r["needConfirm"] != true || !strings.Contains(str(r["errors"]), "FVU 1.2") || exists(javaLog) {
		t.Fatalf("not confirmed yet: %v", r)
	}
	fvu12Confirm(t)
	t0 := time.Now()
	r := invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627.txt"})
	if took := time.Since(t0); took > 8*time.Second {
		t.Fatalf("the run waited for the FVU's window (%v)", took)
	}
	if r["ok"] != true || r["accepted"] != true || !strings.HasSuffix(str(r["fvu"]), string(os.PathSeparator)+"140Q1.fvu") {
		t.Fatalf("the run: %v", r)
	}
	a := strings.Split(strings.TrimSpace(readText(javaLog)), "|")
	if len(a) < 10 || a[0] != "-cp" || a[2] != "com.tin.FVU.FVU" || !strings.HasSuffix(a[3], string(os.PathSeparator)+"140Q1.txt") || !strings.HasSuffix(a[4], "140Q1.err") ||
		!strings.HasSuffix(a[5], "140Q1.fvu") || a[6] != "0" || a[7] != "1.2" || a[8] != "0" || a[9] != "" {
		t.Fatalf("java was given %q", a)
	}
	cp := strings.Split(a[1], string(os.PathListSeparator))
	if len(cp) != 7 || filepath.Base(cp[0]) != "TDS_STANDALONE_FVU_1.2.jar" || strings.Contains(a[1], "pdfbox") || strings.Contains(a[1], filepath.Join(dir, "FVU12")) || !strings.Contains(a[1], "fincom-fvu-") {
		t.Fatalf("the class path %q", cp)
	}
	if !strings.Contains(readText(javaLog+".cwd"), "e-mudhra.cer") {
		t.Fatalf("FVU 1.2 ran away from its e-mudhra.cer: %q", readText(javaLog+".cwd"))
	}
	if m, _ := filepath.Glob(filepath.Join(os.TempDir(), "fincom-fvu-*")); len(m) != 0 {
		t.Fatalf("the run's copy was left: %v", m)
	}
	// e-mudhra.cer is part of what was confirmed
	_ = os.WriteFile(filepath.Join(dir, "FVU12", "e-mudhra.cer"), []byte("another certificate"), 0o644)
	if r := invokeFvu(M{"text": fvu12BH, "name": "a.txt"}); r["ok"] == true || r["changed"] != true {
		t.Fatalf("a changed e-mudhra.cer: %v", r)
	}
	_ = os.Remove(filepath.Join(dir, "FVU12", "e-mudhra.cer"))
	if r := invokeFvu(M{"text": fvu12BH, "name": "a.txt"}); r["ok"] == true || !strings.Contains(str(r["errors"]), "e-mudhra.cer") {
		t.Fatalf("no e-mudhra.cer: %v", r)
	}
}

// a 26Q (FY up to 2025-26) still goes to the older FVU, with its own confirmation, called as before
func TestFvu12OldFormsKeepTheirFvu(t *testing.T) {
	dir, javaLog, mode := fvu12Here(t, true)
	fvu12Confirm(t)
	_ = os.WriteFile(mode, []byte("quit"), 0o644)
	old := filepath.Join(dir, "FVU", "FVU_STANDALONE.jar")
	_ = os.MkdirAll(filepath.Dir(old), 0o755)
	_ = os.WriteFile(old, []byte("stand-in FVU 9.5"), 0o644)
	text := "1^FH^NS1^R^15072025^1^D^DELZ12345A^1^X\r\n2^BH^1^1^26Q^^^^^123456789012345^^^^DELZ12345A^^AAGCL4827M^202526^202627^Q1^ZZ\r\n"
	if r := invokeFvu(M{"text": text, "name": "26Q_Q1.txt"}); r["needConfirm"] != true || strings.Contains(str(r["errors"]), "FVU 1.2") {
		t.Fatalf("the older FVU is confirmed on its own: %v", r)
	}
	g, _ := trayFvuRoute("GET", nil)
	if p, _ := trayFvuRoute("POST", M{"sha256": g["sha256"]}); p["ok"] != true || cfgS("FvuJarSha256") == "" {
		t.Fatalf("confirm the older FVU: %v", p)
	}
	_ = invokeFvu(M{"text": text, "name": "26Q_Q1.txt"})
	a := strings.Split(strings.TrimSpace(readText(javaLog)), "|")
	if len(a) < 4 || a[0] != "-jar" || filepath.Base(a[1]) != "FVU_STANDALONE.jar" || !strings.HasSuffix(a[2], "26Q_Q1.txt") {
		t.Fatalf("the older FVU was given %q", a)
	}
}

// the FVU's answers in plain words: its errors; offline, that the version check was skipped; a newer FVU on Protean's
// site; a message on the screen that holds it; no answer at all
func TestFvu12Answers(t *testing.T) {
	dir, _, mode := fvu12Here(t, true)
	fvu12Confirm(t)
	run := func(m string, extra M) M {
		_ = os.WriteFile(mode, []byte(m), 0o644)
		o := M{"text": fvu12BH, "name": "a.txt"}
		for k, v := range extra {
			o[k] = v
		}
		return invokeFvu(o)
	}
	if r := run("errors", nil); r["ok"] != true || r["accepted"] == true || !strings.Contains(str(r["errors"]), "T-FV-1041") {
		t.Fatalf("errors: %v", r)
	}
	if r := run("offline", nil); r["accepted"] != true || !strings.Contains(str(r["note"]), "could not reach Protean") {
		t.Fatalf("offline: %v", r)
	}
	if r := run("newer", nil); r["accepted"] != true || !strings.Contains(str(r["note"]), "FVU 1.3") {
		t.Fatalf("a newer FVU on Protean's site: %v", r)
	}
	if r := run("nothing", nil); r["ok"] == true || !strings.Contains(str(r["error"]), "without an answer") || !strings.Contains(str(r["error"]), "Inside RPU func") {
		t.Fatalf("no answer: %v", r)
	}
	fvuWait = 2 * time.Second
	if r := run("dialog", nil); r["ok"] == true || !strings.Contains(str(r["error"]), "This FVU version is old") {
		t.Fatalf("held by a message on the screen: %v", r)
	}
	fvuWait = time.Minute
	// a challan file is copied beside the statement under a name FVU 1.2 takes (at most 25 characters, no _ or space)
	for name, want := range map[string]string{"BLRF02329F2026.csi": "BLRF02329F2026.csi", "my challan_file.csi": "challan.csi"} {
		c := filepath.Join(dir, name)
		_ = os.WriteFile(c, []byte("csi"), 0o644)
		r := run("", M{"csi": c})
		a := strings.Split(strings.TrimSpace(readText(filepath.Join(dir, "java-args.txt"))), "\n")
		last := strings.Split(a[len(a)-1], "|")
		if r["accepted"] != true || len(last) < 10 || filepath.Base(last[9]) != want || filepath.Dir(last[9]) != str(r["folder"]) {
			t.Fatalf("csi %s: %v, given %q", name, r, last)
		}
	}
}

// FVU 1.2 runs as a process of its own: while it runs, a request to Tally is answered at once
func TestFvu12NotInTallyPath(t *testing.T) {
	f, _ := r258Stand(t)
	_, _, mode := fvu12Here(t, false)
	fvu12Confirm(t)
	_ = os.WriteFile(mode, []byte("slow"), 0o644)
	done := make(chan M, 1)
	go func() { done <- invokeFvu(M{"text": fvu12BH, "name": "a.txt"}) }()
	time.Sleep(300 * time.Millisecond)
	n0 := f.n("TDSDeskCompanies")
	t0 := time.Now()
	if _, err := route(httptest.NewRecorder(), httptest.NewRequest("GET", "/status?fresh=1", nil), "/status", url.Values{"fresh": {"1"}}, "", ""); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(t0); took > 1500*time.Millisecond || f.n("TDSDeskCompanies") != n0+1 {
		t.Fatalf("Tally's request waited for the FVU (%v) or did not reach Tally", took)
	}
	select {
	case r := <-done:
		t.Fatalf("the FVU answered before the Tally request was asked: %v", r)
	default:
	}
	if r := <-done; r["accepted"] != true {
		t.Fatalf("the FVU run: %v", r)
	}
}

// Protean's own FVU 1.2 through the bridge's run, when it is here (never committed: TDSDESK_FVU12 names its unzipped
// folder, TDSDESK_FVU12_FILES the statements run_tds_forms_2025.js writes, tests/out/forms2025). Run with no network and
// a display: TDSDESK_FVU12=... TDSDESK_FVU12_FILES=... unshare -n xvfb-run -a go test -run Fvu12Real .
// A book-adjustment statement (V140) is accepted with its .fvu; a challan one (F140) answers only T-FV-1041 (no .csi);
// offline, the note says the version check was skipped
func TestFvu12RealJar(t *testing.T) {
	fv, files := os.Getenv("TDSDESK_FVU12"), os.Getenv("TDSDESK_FVU12_FILES")
	java, _ := exec.LookPath("java")
	if fv == "" || files == "" || java == "" || os.Getenv("DISPLAY") == "" {
		t.Skip("Protean's FVU 1.2, the statements, java or a display is not here")
	}
	if real, err := filepath.EvalSymlinks(java); err == nil {
		java = real
	}
	dir := t.TempDir()
	r2515LogHere(t, dir)
	setCfg("FvuJar12", filepath.Join(fv, "TDS_STANDALONE_FVU_1.2.jar"))
	setCfg("FvuOut", filepath.Join(dir, "out"))
	setCfg("JavaExe", java)
	was := runMode
	runMode = "window"
	t.Cleanup(func() { runMode = was })
	g, _ := trayFvuRoute("GET", nil)
	if p, _ := trayFvuRoute("POST", M{"sha256": obj(g["v12"])["sha256"], "regime": "12"}); p["ok"] != true {
		t.Fatalf("confirm: %v %v", g, p)
	}
	name := "BLRF02329F_Form140_Q1_202627.txt"
	run := func(f string) M {
		b, err := os.ReadFile(filepath.Join(files, f))
		if err != nil {
			t.Fatal(err)
		}
		return invokeFvu(M{"text": string(b), "name": name})
	}
	t0 := time.Now()
	r := run("V140.txt")
	if r["accepted"] != true || !exists(str(r["fvu"])) || time.Since(t0) > time.Minute {
		t.Fatalf("V140: %v (%v)", r, time.Since(t0))
	}
	// the same as a draft: valid, and nothing left that could be uploaded (no .fvu, no Form 27A)
	name = "BLRF02329F_Form140_Q1_202627_DRAFT.txt"
	r = run("V140.txt")
	m, _ := filepath.Glob(filepath.Join(str(r["folder"]), "*"))
	for _, f := range m {
		if e := strings.ToLower(filepath.Ext(f)); e == ".fvu" || e == ".pdf" || e == ".html" || e == ".png" || e == ".jpeg" {
			t.Errorf("the draft left %s", f)
		}
	}
	if r["accepted"] != true || str(r["fvu"]) != "" || r["draft"] != true {
		t.Fatalf("V140 as a draft: %v", r)
	}
	if !strings.Contains(str(r["note"]), "could not reach Protean") {
		t.Logf("the note (online?): %q", r["note"])
	}
	r = run("F140.txt")
	if r["ok"] != true || r["accepted"] == true || !strings.Contains(str(r["errors"]), "T-FV-1041") {
		t.Fatalf("F140: %v", r)
	}
	t.Logf("V140 accepted (%s); F140: %s", filepath.Base(str(r["folder"])), strings.TrimSpace(str(r["errors"])))
}

// a _DRAFT statement (a form FinCom has not marked validated) leaves nothing that could be uploaded: its .fvu and Form
// 27A (PDF, statistics HTML, pictures) are removed and no upload file is named; its errors stay. A statement that is
// not a draft keeps them
func TestFvu12DraftLeavesNoUpload(t *testing.T) {
	_, _, mode := fvu12Here(t, true)
	fvu12Confirm(t)
	left := func(r M) []string {
		var n []string
		m, _ := filepath.Glob(filepath.Join(str(r["folder"]), "*"))
		for _, f := range m {
			n = append(n, filepath.Base(f))
		}
		return n
	}
	r := invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627_DRAFT.txt"})
	n := strings.Join(left(r), " ")
	if r["accepted"] != true || r["draft"] != true || str(r["fvu"]) != "" || strings.Contains(n, ".fvu ") || strings.HasSuffix(n, ".fvu") ||
		strings.Contains(n, ".pdf") || strings.Contains(n, ".png") || strings.Contains(n, ".jpeg") || strings.Contains(n, ".html") || !strings.Contains(n, "140Q1.txt") {
		t.Fatalf("a valid draft: %v, left %q", r, n)
	}
	_ = os.WriteFile(mode, []byte("errors"), 0o644)
	r = invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627_DRAFT.txt"})
	n = strings.Join(left(r), " ")
	if r["accepted"] == true || !strings.Contains(str(r["errors"]), "T-FV-1041") || !strings.Contains(n, "140Q1.err") || !strings.Contains(n, "140Q1err.html") {
		t.Fatalf("a draft with errors keeps them: %v, left %q", r, n)
	}
	_ = os.WriteFile(mode, []byte(""), 0o644)
	r = invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627.txt"})
	n = strings.Join(left(r), " ")
	if r["accepted"] != true || r["draft"] == true || !exists(str(r["fvu"])) || !strings.Contains(n, ".pdf") || !strings.Contains(n, "140Q1.html") {
		t.Fatalf("not a draft: %v, left %q", r, n)
	}
}

// a challan file over 20 MB is refused before it is read; java is not started
func TestFvu12CsiTooLarge(t *testing.T) {
	dir, javaLog, _ := fvu12Here(t, true)
	fvu12Confirm(t)
	c := filepath.Join(dir, "BIG.csi")
	f, _ := os.Create(c)
	_ = f.Truncate(fvuMaxText + 1)
	_ = f.Close()
	if r := invokeFvu(M{"text": fvu12BH, "name": "a.txt", "csi": c}); r["ok"] == true || !strings.Contains(str(r["error"]), "20 MB") || exists(javaLog) {
		t.Fatalf("a CSI file over 20 MB: %v", r)
	}
}

// a draft whose FVU writes its upload file and then never says END TIME (the time runs out) still leaves no .fvu
func TestFvu12DraftTimeoutLeavesNoUpload(t *testing.T) {
	_, _, mode := fvu12Here(t, true)
	fvu12Confirm(t)
	_ = os.WriteFile(mode, []byte("hang"), 0o644)
	fvuWait = 2 * time.Second
	r := invokeFvu(M{"text": fvu12BH, "name": "BLRF02329F_Form140_Q1_202627_DRAFT.txt"})
	if r["ok"] == true || !strings.Contains(str(r["error"]), "did not finish") || str(r["folder"]) == "" {
		t.Fatalf("a draft that runs out of time: %v", r)
	}
	if m, _ := filepath.Glob(filepath.Join(str(r["folder"]), "*.fvu")); len(m) != 0 {
		t.Fatalf("a draft's upload file stayed after a timeout: %q", m)
	}
	if m, _ := filepath.Glob(filepath.Join(str(r["folder"]), "*.png")); len(m) != 0 {
		t.Fatalf("a draft's Form 27A picture stayed after a timeout: %q", m)
	}
}
