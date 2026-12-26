// FinCom Bridge 2.5.16: the FVU (Protean's File Validation Utility) run on this computer, from this computer's own
// settings only.
//
//   - Where the FVU is and where its output goes come only from the bridge's settings on this computer (FvuJar, FvuOut;
//     standard: <the owner's profile>\TDS-Desk\FVU\FVU_STANDALONE.jar and ...\FVU\out). A request names only the return
//     file's text and name (and, as before, the CSI file the person chose); any other path in a request is not used.
//   - The FVU file's SHA-256 is recorded on this computer when the owner confirms it in the tray icon (Confirm the
//     FVU...); a file that is not confirmed, or that changed since, is not run, and the words say what to do.
//   - Every path is a local one (never a network or \\?\ path, nor one that leads to one), looked at after its links are
//     resolved.
//   - 2.5.42: FVU 1.2 (Protean, 17-Aug-2026) checks the forms of the Income-tax Act, 2025 (Forms 138, 140, 143, 144;
//     tax year 2026-27 on), the older FVU (9.5, or 8.7) the forms up to FY 2025-26 (24Q, 26Q, 27Q, 27EQ). Each is its own
//     setting and confirmation (FvuJar12 / FvuJar12Sha256, FvuJar / FvuJarSha256), picked by the statement's year
//     (fvuStatementOf), and FVU 1.2 is called as its main method takes it (fvu12Run).
//   - Java runs as the Windows user the bridge works for, never as Windows itself (SYSTEM): under the service the run is
//     handed to a program of the bridge's own started in the owner's signed-in session with the owner's rights
//     (FinComBridge.exe fvu-run, the request on its input, the answer on its output); with no one signed in, the run is
//     refused with the reason.
package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// the setting that names the FVU: FvuJar12 for FVU 1.2, FvuJar for the older one (its confirmation: the same + "Sha256")
func fvuSet(v12 bool) string {
	if v12 {
		return "FvuJar12"
	}
	return "FvuJar"
}

// the FVU's name in the words shown
func fvuLabel(v12 bool) string {
	if v12 {
		return "FVU 1.2"
	}
	return "FVU"
}

// the settings' FVU file, else the standard place (FVU 1.2: its folder as Protean's zip unpacks, under TDS-Desk)
func fvuJarPath(v12 bool) string {
	if p := strings.TrimSpace(cfgS(fvuSet(v12))); p != "" {
		return p
	}
	if v12 {
		return filepath.Join(ownerProfile(), "TDS-Desk", "TDS_STANDALONE_FVU_1.2", "TDS_STANDALONE_FVU_1.2.jar")
	}
	return filepath.Join(ownerProfile(), "TDS-Desk", "FVU", "FVU_STANDALONE.jar")
}

// the statement's year picks the FVU: its BH record's 17th field is the financial year in the old forms (24Q, 26Q, 27Q,
// 27EQ: "202526" for 2025-26) and the tax year in the forms of the Income-tax Act, 2025 (138, 140, 143, 144: "202627"),
// so 2026-27 on is FVU 1.2 and earlier years the older FVU. Also its form (5th field) and quarter (the new forms' 18th
// field, the old forms' 19th), for FVU 1.2's short file name
func fvuStatementOf(text string) (v12 bool, form, q string) {
	for i, l := range strings.SplitN(text, "\n", 6) {
		f := strings.Split(strings.TrimRight(l, "\r"), "^")
		if i < 5 && len(f) > 18 && f[1] == "BH" && re(`^\d{6}$`).MatchString(f[16]) {
			v12 = f[16] >= "202627"
			if v12 {
				return true, f[4], f[17]
			}
			return false, f[4], f[18]
		}
	}
	return false, "", ""
}

// the settings' output folder, else the standard place
func fvuOutPath() string {
	if p := strings.TrimSpace(cfgS("FvuOut")); p != "" {
		return p
	}
	return filepath.Join(ownerProfile(), "TDS-Desk", "FVU", "out")
}

// a network path by its spelling: \\server\share, //server/share, \\?\ and \\.\ (Windows' own prefixes)
func netSpelling(p string) bool {
	p = strings.TrimSpace(p)
	return strings.HasPrefix(p, `\\`) || strings.HasPrefix(p, "//") || strings.HasPrefix(p, `\/`) || strings.HasPrefix(p, `/\`)
}

// a path on this computer: absolute, not a network path by its spelling nor once its links are resolved (on Windows also
// not on a network drive: platRemotePath). The resolved path is given back; a path that does not exist yet is resolved
// by its nearest folder that does
func localPath(p string) (string, error) {
	p = strings.TrimSpace(p)
	if p == "" {
		return "", errors.New("no path")
	}
	if netSpelling(p) || platRemotePath(p) {
		return "", errors.New(p + " is a network location; only a folder on this computer is used")
	}
	if !filepath.IsAbs(p) {
		return "", errors.New(p + " is not a full path on this computer")
	}
	p = filepath.Clean(p)
	rest := ""
	cur := p
	for i := 0; i < 64; i++ {
		if r, err := filepath.EvalSymlinks(cur); err == nil {
			full := r
			if rest != "" {
				full = filepath.Join(r, rest)
			}
			if netSpelling(full) || platRemotePath(full) {
				return "", errors.New(p + " leads to a network location; only a folder on this computer is used")
			}
			return full, nil
		}
		up := filepath.Dir(cur)
		if up == cur {
			break
		}
		rest = filepath.Join(filepath.Base(cur), rest)
		cur = up
	}
	return "", errors.New(p + " could not be looked at")
}

// the SHA-256 of a regular file (lower-case hex)
func fvuFileSHA256(p string) (string, error) {
	fi, err := os.Stat(p)
	if err != nil {
		return "", err
	}
	if !fi.Mode().IsRegular() {
		return "", errors.New(p + " is not a file")
	}
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, io.LimitReader(f, 512<<20)); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// the FVU file as this computer's settings name it: its resolved path and fingerprint, or why it cannot be used
func fvuJarLooked(v12 bool) (path, sha string, err error) {
	raw, fv := fvuJarPath(v12), fvuLabel(v12)
	if !strings.HasSuffix(strings.ToLower(raw), ".jar") {
		return raw, "", errors.New("The " + fv + " set on this computer (" + raw + ") is not a .jar file.")
	}
	p, lerr := localPath(raw)
	if lerr != nil {
		return raw, "", errors.New("The " + fv + " is not used from " + raw + ": " + lerr.Error() + ".")
	}
	// (the security review's L2) looked at and fingerprinted with the rights of the Windows user the bridge works for
	// (the service: impersonated), never with the service's own
	found, s := false, ""
	var herr error
	if aerr := fvuAsOwnerFn(func() {
		if found = exists(p); found {
			s, herr = fvuFingerprint(p, v12)
		}
	}); aerr != nil {
		return p, "", errors.New("The " + fv + " is read with the rights of " + ownerName() + ", who is not signed in to this computer now. Sign in to Windows as " + ownerName() + ", then try again.")
	}
	if !found {
		return p, "", errors.New("The " + fv + " was not found at " + p + ". Unzip Protean's " + fv + " there (or set " + fvuSet(v12) + " in the bridge's settings on this computer), then confirm it in the FinCom Bridge icon near the clock (Confirm the FVU...).")
	}
	if herr != nil {
		return p, "", errors.New("The " + fv + " at " + p + " could not be read: " + herr.Error())
	}
	return p, s, nil
}

// the largest return file checked (a quarter's 26Q is a few MB)
const fvuMaxText = 20 << 20

// the request handed to the run (here, or to fvu-run in the owner's session)
type fvuReq struct {
	Jar  string `json:"jar"`
	Sha  string `json:"sha"`
	Out  string `json:"out"`
	Java string `json:"java"`
	Csi  string `json:"csi"`
	Name string `json:"name"`
	Text string `json:"text"`
	V12  bool   `json:"v12"`  // 2.5.42: FVU 1.2 (fvu12Run)
	Stem string `json:"stem"` // FVU 1.2: the statement's short file name (140Q1), as FVU 1.2 takes names of 12 characters at most
}

// POST /fvu {text, name, csi}: the return file checked by the FVU set and confirmed on this computer. FinCom shows the
// FVU's errors: the reason a file was not run is given there too
func invokeFvu(o M) M {
	res := fvuAsked(o)
	if res["ok"] != true && str(res["errors"]) == "" {
		res["errors"] = res["error"]
	}
	return res
}

func fvuAsked(o M) M {
	text := str(o["text"])
	if text == "" {
		return M{"ok": false, "error": "The return file is empty."}
	}
	if len(text) > fvuMaxText {
		return M{"ok": false, "error": "The return file is larger than 20 MB; it is not checked here."}
	}
	name := filepath.Base(str(o["name"]))
	if !re(`^[\w .()-]{1,120}\.txt$`).MatchString(name) || winDeviceName(name) {
		name = "return.txt"
	}
	v12, form, q := fvuStatementOf(text)
	fv := fvuLabel(v12)
	jar, sha, err := fvuJarLooked(v12)
	if err != nil {
		return M{"ok": false, "error": err.Error()}
	}
	pin := strings.ToLower(strings.TrimSpace(cfgS(fvuSet(v12) + "Sha256")))
	if pin == "" {
		return M{"ok": false, "needConfirm": true, "error": "One step first: right-click the FinCom Bridge icon near the clock, choose Confirm the FVU..., and say Yes for the " + fv + " at " + jar + ". Then try again."}
	}
	if pin != sha {
		writeLog("FVU: " + logPath(jar) + " is not the file confirmed on this computer (fingerprint " + sha[:12] + "..., confirmed " + cutRunes(pin, 12) + "...): not run")
		return M{"ok": false, "changed": true, "error": "The " + fv + " file " + jar + " has changed since it was allowed (a new FVU version?). Right-click the FinCom Bridge icon near the clock, choose Confirm the FVU..., say Yes, then try again."}
	}
	out, err := localPath(fvuOutPath())
	if err != nil {
		return M{"ok": false, "error": "The FVU's output folder is not used: " + err.Error() + "."}
	}
	csi := ""
	if c := strings.TrimSpace(str(o["csi"])); c != "" {
		lc, cerr := localPath(c)
		if cerr != nil || !strings.HasSuffix(strings.ToLower(lc), ".csi") {
			return M{"ok": false, "error": "The CSI file is not used: it must be a .csi file on this computer (" + c + ")."}
		}
		if fi, serr := os.Stat(lc); serr != nil || !fi.Mode().IsRegular() {
			return M{"ok": false, "error": "The CSI file was not found on this computer (" + c + ")."}
		}
		csi = lc
	}
	stem := "return"
	if re(`^\d{3}$`).MatchString(form) && re(`^Q[1-4]$`).MatchString(q) {
		stem = form + q
	}
	req := fvuReq{Jar: jar, Sha: sha, Out: out, Java: strings.TrimSpace(cfgS("JavaExe")), Csi: csi, Name: name, Text: text, V12: v12, Stem: stem}
	var res M
	if runMode == "service" {
		res = fvuRunAsOwnerFn(req)
	} else {
		res = fvuRun(req)
	}
	st := "errors"
	if truthy(res["accepted"]) {
		st = "accepted"
	} else if res["ok"] != true {
		st = "not run: " + str(res["error"])
	}
	writeLog("FVU run on " + name + ": " + cutRunes(logPath(st), 300))
	return res
}

// java: the settings' JavaExe, else the one on this user's PATH. Either way a program on this computer, its links
// resolved: java.exe (or javaw.exe) in a "bin" folder, and on Windows under Program Files (where only administrators
// install programs)
func fvuJava(set string) (string, error) {
	j := set
	if j == "" {
		lp, err := exec.LookPath("java")
		if err != nil {
			return "", errors.New("Java is not installed on this computer. The FVU needs Java to run.")
		}
		j = lp
	}
	p, err := localPath(j)
	if err != nil || !filepath.IsAbs(p) {
		return "", errors.New("Java is not used from " + j + " (a program on this computer only).")
	}
	b := strings.ToLower(filepath.Base(p))
	if (b != "java" && b != "java.exe" && b != "javaw.exe") || !strings.EqualFold(filepath.Base(filepath.Dir(p)), "bin") {
		return "", errors.New("Java is not used from " + j + ": it must be java.exe in a Java's bin folder.")
	}
	if fi, err := os.Stat(p); err != nil || !fi.Mode().IsRegular() {
		return "", errors.New("Java was not found at " + j + ".")
	}
	if !platProgramPath(p) {
		return "", errors.New("Java is not used from " + j + ": the FVU runs only with a Java installed under Program Files.")
	}
	return p, nil
}

// the run as the owner for the look at the FVU (the service: impersonated; elsewhere: as it is); a hook for the tests
var fvuAsOwnerFn = platFvuAsOwner

// the jars the FVU loads besides itself: its manifest's Class-Path, each a relative path inside the FVU's folder (the
// security review's L3: percent-encoding decoded before the check, as Java reads the entries as URLs); a jar it loads
// that names other files of its own is refused
// 2.5.42: an entry that is not there is left out, as Java leaves it out (FVU 1.2's manifest names pdfbox-app-1.8.8.jar,
// which Protean's zip does not have and FVU 1.2 never loads); one that appears later changes the fingerprint
func fvuClassPath(jar string) ([]string, error) {
	all, err := fvuClassPathOf(jar)
	if err != nil {
		return nil, err
	}
	var cp []string
	for _, rel := range all {
		if fi, err := os.Stat(filepath.Join(filepath.Dir(jar), rel)); err == nil && fi.Mode().IsRegular() {
			cp = append(cp, rel)
		}
	}
	for _, rel := range cp {
		more, err := fvuClassPathOf(filepath.Join(filepath.Dir(jar), rel))
		if err != nil {
			return nil, err
		}
		// 2.5.42: what it names may be one of the FVU's own jars (FVU 1.2's pd4ml.jar names ss_css2.jar) or a file that is
		// not there (its VersionValidator.jar names bcprov-jdk15to18-172.jar): the run is from a copy holding only the
		// fingerprinted files, so neither loads anything unchecked. Any other file is refused
		for _, m := range more {
			full := filepath.Join(filepath.Dir(filepath.Join(filepath.Dir(jar), rel)), m)
			in := false
			for _, c := range cp {
				in = in || filepath.Clean(filepath.Join(filepath.Dir(jar), c)) == filepath.Clean(full)
			}
			if _, err := os.Lstat(full); !in && !os.IsNotExist(err) {
				return nil, errors.New("a jar the FVU loads (" + cutRunes(filepath.ToSlash(rel), 80) + ") names further jars; it is not run")
			}
		}
	}
	return cp, nil
}

// a jar's manifest, its continued lines joined (a manifest line goes on in the next line when that starts with a space);
// "" when it is not read as a jar here (Java says so when it runs)
func fvuManifest(jar string) (string, error) {
	z, err := zip.OpenReader(jar)
	if err != nil {
		return "", nil
	}
	defer z.Close()
	for _, f := range z.File {
		if !strings.EqualFold(f.Name, "META-INF/MANIFEST.MF") {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return "", err
		}
		b, _ := io.ReadAll(io.LimitReader(rc, 1<<20))
		rc.Close()
		return strings.ReplaceAll(strings.ReplaceAll(string(b), "\r\n", "\n"), "\n ", ""), nil
	}
	return "", nil
}

// the class FVU 1.2 starts from (its manifest's Main-Class: com.tin.FVU.FVU in Protean's 1.2), a plain Java class name
func fvuMainClass(jar string) (string, error) {
	text, err := fvuManifest(jar)
	if err != nil {
		return "", err
	}
	for _, l := range strings.Split(text, "\n") {
		if k, v, ok := strings.Cut(l, ":"); ok && strings.EqualFold(strings.TrimSpace(k), "Main-Class") {
			if v = strings.TrimSpace(v); re(`^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$`).MatchString(v) {
				return v, nil
			}
		}
	}
	return "", errors.New("the FVU names no class to start from")
}

func fvuClassPathOf(jar string) ([]string, error) {
	text, err := fvuManifest(jar)
	if err != nil {
		return nil, err
	}
	var cp []string
	for _, l := range strings.Split(text, "\n") {
		if k, v, ok := strings.Cut(l, ":"); ok && strings.EqualFold(strings.TrimSpace(k), "Class-Path") {
			for _, e0 := range strings.Fields(v) {
				e, uerr := url.PathUnescape(e0)
				if uerr != nil || strings.ContainsAny(e, "\x00%?#") {
					return nil, errors.New("the FVU names a jar that cannot be read plainly (" + cutRunes(e0, 80) + ")")
				}
				if strings.Contains(e, ":") || strings.HasPrefix(e, "/") || strings.HasPrefix(e, "\\") || strings.Contains(e, "..") || winDeviceName(filepath.Base(e)) {
					return nil, errors.New("the FVU names a jar outside its folder (" + cutRunes(e, 80) + ")")
				}
				cp = append(cp, filepath.FromSlash(e))
			}
		}
	}
	if len(cp) > 50 {
		return nil, errors.New("the FVU names more than 50 jars")
	}
	return cp, nil
}

// the files the FVU needs beside its jar: its Class-Path jars that are there and, for FVU 1.2, e-mudhra.cer (its
// encryption certificate, read from the folder it runs in)
func fvuFiles(jar string, v12 bool) ([]string, error) {
	cp, err := fvuClassPath(jar)
	if err != nil || !v12 {
		return cp, err
	}
	if fi, err := os.Stat(filepath.Join(filepath.Dir(jar), "e-mudhra.cer")); err != nil || !fi.Mode().IsRegular() {
		return nil, errors.New("e-mudhra.cer, which FVU 1.2 needs beside its jar, is not there; unzip Protean's whole FVU 1.2 folder")
	}
	return append(cp, "e-mudhra.cer"), nil
}

// the FVU's fingerprint: the jar's SHA-256 when it needs no other file, else the SHA-256 over each file's name and SHA-256
// (the jar first, then the others in order, fvuFiles)
func fvuFingerprint(jar string, v12 bool) (string, error) {
	main, err := fvuFileSHA256(jar)
	if err != nil {
		return "", err
	}
	cp, err := fvuFiles(jar, v12)
	if err != nil {
		return "", err
	}
	if len(cp) == 0 {
		return main, nil
	}
	h := sha256.New()
	io.WriteString(h, filepath.Base(jar)+"\n"+main+"\n")
	for _, rel := range cp {
		s, err := fvuFileSHA256(filepath.Join(filepath.Dir(jar), rel))
		if err != nil {
			return "", errors.New("the jar " + rel + " the FVU needs was not found beside it")
		}
		io.WriteString(h, filepath.ToSlash(rel)+"\n"+s+"\n")
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// the FVU and the jars it loads copied into a folder of this run's own (the user's temporary folder); the copy's jar
func fvuCopy(jar, dir string, v12 bool) (string, error) {
	cp, err := fvuFiles(jar, v12)
	if err != nil {
		return "", err
	}
	for _, rel := range append([]string{filepath.Base(jar)}, cp...) {
		src := filepath.Join(filepath.Dir(jar), rel)
		dst := filepath.Join(dir, rel)
		if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
			return "", err
		}
		b, err := os.ReadFile(src)
		if err != nil {
			return "", err
		}
		if err := writeFresh(dst, b); err != nil {
			return "", err
		}
	}
	return filepath.Join(dir, filepath.Base(jar)), nil
}

// the run itself, as the Windows user the bridge works for: the FVU file checked again, a new folder for this run
// under the output folder, the return file in it, Java for three minutes at most
func fvuRun(q fvuReq) M {
	java, err := fvuJava(q.Java)
	if err != nil {
		return M{"ok": false, "error": err.Error()}
	}
	// the FVU (and the jars it loads) copied into this run's own folder; the copy is checked and the copy is run
	priv, err := os.MkdirTemp("", "fincom-fvu-")
	if err != nil {
		return M{"ok": false, "error": "The FVU could not be prepared: " + err.Error()}
	}
	defer os.RemoveAll(priv)
	jar, err := fvuCopy(q.Jar, priv, q.V12)
	if err != nil {
		return M{"ok": false, "error": "The FVU could not be prepared: " + err.Error()}
	}
	if s, err := fvuFingerprint(jar, q.V12); err != nil || s != q.Sha {
		return M{"ok": false, "changed": true, "error": "The FVU file " + q.Jar + " has changed since it was allowed; not run."}
	}
	if err := os.MkdirAll(q.Out, 0o755); err != nil {
		return M{"ok": false, "error": "The FVU's output folder " + q.Out + " could not be made: " + err.Error()}
	}
	if out, err := localPath(q.Out); err != nil || !strings.EqualFold(filepath.Clean(out), filepath.Clean(q.Out)) {
		return M{"ok": false, "error": "The FVU's output folder " + q.Out + " changed while it was being made; not run."}
	}
	runDir := filepath.Join(q.Out, time.Now().Format("20060102-150405.000")+"-"+newUUID()[:6])
	if err := os.Mkdir(runDir, 0o755); err != nil {
		return M{"ok": false, "error": "The FVU's folder for this run could not be made: " + err.Error()}
	}
	if q.V12 {
		return fvu12Run(q, java, jar, runDir)
	}
	in := filepath.Join(runDir, q.Name)
	if err := writeFresh(in, []byte(q.Text)); err != nil {
		return M{"ok": false, "error": "The return file could not be written for the FVU: " + err.Error()}
	}
	errFile := strings.TrimSuffix(in, filepath.Ext(in)) + ".err"
	args := []string{"-jar", jar, in, errFile, runDir}
	if q.Csi != "" {
		args = append(args, q.Csi)
	}
	ctx, cancel := context.WithTimeout(context.Background(), fvuWait)
	defer cancel()
	cmd := exec.CommandContext(ctx, java, args...)
	cmd.Dir = runDir
	var so bytes.Buffer
	cmd.Stdout, cmd.Stderr = &so, &so
	hideWindow(cmd)
	_ = cmd.Run()
	if ctx.Err() != nil {
		return M{"ok": false, "error": "The FVU did not finish in three minutes."}
	}
	fvus, _ := filepath.Glob(filepath.Join(runDir, "*.fvu"))
	sort.Strings(fvus)
	fvu := ""
	if len(fvus) > 0 {
		fvu = fvus[len(fvus)-1]
	}
	outText := so.String()
	if len(outText) > 1<<20 {
		outText = outText[len(outText)-1<<20:]
	}
	return M{"ok": true, "accepted": fvu != "", "fvu": fvu, "errors": readText(errFile), "output": outText, "folder": runDir, "input": in}
}

// the longest an FVU run takes (a hook for the tests)
var fvuWait = 3 * time.Minute

// FVU 1.2 run the way Protean's own programs call it. Its main method (com.tin.FVU.FVU, read with javap) takes 6, 7 or 8
// arguments and refuses others ("Invalid Number of arguments passed in Main()"); with 7: the statement, the error file,
// the upload file (.fvu, its run's log beside it as <upload>.log), 0 (check a statement), its version "1.2" (else "Incorrect
// FVU Version of JAR"), 0, and the challan file (.csi) or "" (with 6 the challan file is left unset and it stops). Its names
// are kept short and plain, as FVU 1.2 wants them (a statement of at most 12 characters, a challan file of at most 25
// without _ or spaces; otherwise it stops at a message on the screen); the statement, error and upload file share one
// name (its Form 27A is made from it). It runs from the copy's folder, where it reads e-mudhra.cer and writes fvu.log.
// It starts by asking Protean's site which FVU is current (fvu12Note); then it checks the file. It leaves its window's
// thread running after it has written its answer, so the run ends when its log says END TIME, or Java ends, or the time
// is up; it is always a process of its own (never inside a Tally request)
func fvu12Run(q fvuReq, java, jar, runDir string) M {
	main, err := fvuMainClass(jar)
	if err != nil {
		return M{"ok": false, "error": "FVU 1.2 could not be prepared: " + err.Error()}
	}
	files, err := fvuFiles(jar, true)
	if err != nil {
		return M{"ok": false, "error": "FVU 1.2 could not be prepared: " + err.Error()}
	}
	cp := []string{jar}
	for _, f := range files {
		if strings.HasSuffix(strings.ToLower(f), ".jar") {
			cp = append(cp, filepath.Join(filepath.Dir(jar), f))
		}
	}
	stem := q.Stem
	if !re(`^[A-Za-z0-9]{1,8}$`).MatchString(stem) {
		stem = "return"
	}
	// a draft's upload file and Form 27A go on every return, a timeout's too, after java has ended (the deferred job below)
	draft := strings.Contains(q.Name, "_DRAFT")
	if draft {
		defer fvu12Unupload(runDir, stem)
	}
	in, errFile, upload := filepath.Join(runDir, stem+".txt"), filepath.Join(runDir, stem+".err"), filepath.Join(runDir, stem+".fvu")
	if err := writeFresh(in, []byte(q.Text)); err != nil {
		return M{"ok": false, "error": "The return file could not be written for the FVU: " + err.Error()}
	}
	csi := ""
	if q.Csi != "" {
		name := filepath.Base(q.Csi)
		if !re(`^[A-Za-z0-9.-]{1,21}\.csi$`).MatchString(name) {
			name = "challan.csi"
		}
		err := fvuCopyCsi(q.Csi, filepath.Join(runDir, name))
		if err != nil {
			return M{"ok": false, "error": "The CSI file could not be copied for the FVU: " + err.Error()}
		}
		csi = filepath.Join(runDir, name)
	}
	ctx, cancel := context.WithTimeout(context.Background(), fvuWait)
	defer cancel()
	cmd := exec.CommandContext(ctx, java, "-cp", strings.Join(cp, string(os.PathListSeparator)), main, in, errFile, upload, "0", "1.2", "0", csi)
	cmd.Dir = filepath.Dir(jar)
	cmd.WaitDelay = 2 * time.Second
	var so bytes.Buffer
	cmd.Stdout, cmd.Stderr = &so, &so
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return M{"ok": false, "error": "Java could not be started for FVU 1.2: " + err.Error()}
	}
	defer fvuJob(cmd.Process)() // Windows: java ends with the bridge, even mid-run (fvujob_windows.go)
	done := make(chan struct{})
	go func() { _ = cmd.Wait(); close(done) }()
	finished := false
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
wait:
	for {
		select {
		case <-done:
			break wait
		case <-tick.C:
			if strings.Contains(readText(upload+".log"), "END TIME") {
				finished = true
				time.Sleep(300 * time.Millisecond) // its last write closed
				cancel()
				<-done
				break wait
			}
		}
	}
	vlog := readText(filepath.Join(filepath.Dir(jar), "fvu.log"))
	note := fvu12Note(vlog)
	if !finished && errors.Is(ctx.Err(), context.DeadlineExceeded) {
		msg := "FVU 1.2 did not finish in " + strings.TrimSuffix(fvuWait.String(), "0s") + "."
		if strings.Contains(vlog, "the proxy validator is true") && !strings.Contains(vlog, "FVU path:") {
			msg += " It reached Protean's site and stopped at a message on the Tally computer's screen before checking the file, most likely \"This FVU version is old\". Download the latest FVU from Protean's site (tinpan.proteantech.in, e-TDS downloads), unzip it in place of FVU 1.2, confirm it in the FinCom Bridge icon near the clock (Confirm the FVU...), then try again."
		} else {
			msg += " It may be waiting at a message on the Tally computer's screen: close it there and try again."
		}
		return M{"ok": false, "error": msg, "note": note, "folder": runDir}
	}
	fvu := ""
	if fi, err := os.Stat(upload); err == nil && fi.Size() > 0 {
		fvu = upload
	}
	errs := readText(errFile)
	if fvu == "" && strings.TrimSpace(errs) == "" {
		l := strings.TrimSpace(readText(upload + ".log"))
		if len(l) > 600 {
			l = "..." + l[len(l)-600:]
		}
		return M{"ok": false, "error": "FVU 1.2 stopped without an answer (no upload file and no error file). The end of its log: " + or(l, "(empty)"), "note": note, "folder": runDir}
	}
	outText := so.String()
	if len(outText) > 1<<20 {
		outText = outText[len(outText)-1<<20:]
	}
	res := M{"ok": true, "accepted": fvu != "" && strings.TrimSpace(errs) == "", "fvu": fvu, "errors": errs, "note": note, "output": outText, "folder": runDir, "input": in, "fvuVersion": "1.2"}
	if draft {
		res["fvu"], res["draft"] = "", true
	}
	return res
}

// a _DRAFT statement (a form FinCom has not marked validated, "do not file") leaves nothing that could be uploaded:
// FVU 1.2's upload file and its Form 27A (PDF, the statistics and warning pages, the barcode pictures) are removed; the
// statement, its errors (.err, <stem>err.html) and the run's log stay
func fvu12Unupload(runDir, stem string) {
	m, _ := filepath.Glob(filepath.Join(runDir, "*"))
	for _, f := range m {
		b := strings.ToLower(filepath.Base(f))
		switch ext := filepath.Ext(b); {
		case b == strings.ToLower(stem)+"err.html":
		case ext == ".fvu" || ext == ".pdf" || ext == ".png" || ext == ".jpeg" || ext == ".jpg" || ext == ".gif" || ext == ".html":
			if err := os.Remove(f); err != nil {
				writeLog("FVU 1.2: the draft's " + logPath(f) + " could not be removed: " + err.Error())
			}
		}
	}
}

// the challan file copied for FVU 1.2, its size looked at first (at most 20 MB) and the copy itself capped
func fvuCopyCsi(src, dst string) error {
	fi, err := os.Stat(src)
	if err != nil {
		return err
	}
	if fi.Size() > fvuMaxText {
		return errors.New("it is larger than 20 MB")
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.Remove(dst); err != nil && !os.IsNotExist(err) {
		return err
	}
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	n, err := io.Copy(out, io.LimitReader(in, fvuMaxText+1))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil && n > fvuMaxText {
		err = errors.New("it is larger than 20 MB")
	}
	return err
}

// FVU 1.2's online version check in plain words. Before it checks a file it asks Protean's site
// (onlineservices.tin.egov.proteantech.in/TIN/checkfvuversion.do, VersionValidator.jar) which FVU is current: when the
// site is not reached it goes on and checks the file, saying nothing (Protean's own FVU on Windows does the same; its
// fvu.log says "the proxy validator is false"); when the site names a newer version it shows "This FVU version is old"
// on the screen and then checks the file. FinCom says either in words
func fvu12Note(vlog string) string {
	if strings.Contains(vlog, "the proxy validator is false") || strings.Contains(vlog, "--result--null") {
		return "FVU 1.2 could not reach Protean's site (onlineservices.tin.egov.proteantech.in) to check that it is the latest version, so it checked the file without that step, as Protean's FVU does. Before you upload, check on tinpan.proteantech.in (e-TDS downloads) that FVU 1.2 is still the latest."
	}
	if m := re(`--result--([^\r\n]*)`).FindStringSubmatch(vlog); m != nil {
		if t := strings.Split(m[1], "^"); len(t) > 3 && strings.TrimSpace(t[3]) != "" && strings.TrimSpace(t[3]) != "1.2" {
			return "Protean's site lists FVU " + cutRunes(strings.TrimSpace(t[3]), 10) + " as the latest for these forms; this computer has FVU 1.2. Download the latest from tinpan.proteantech.in (e-TDS downloads) before you upload."
		}
	}
	return ""
}

// FinComBridge.exe fvu-run: started by the service in the owner's session with the owner's rights; the request on its
// input, the answer (JSON) on its output. Nothing else is read or written by it
func fvuRunCmd() int {
	var q fvuReq
	b, err := io.ReadAll(io.LimitReader(os.Stdin, 64<<20))
	if err == nil {
		err = json.Unmarshal(b, &q)
	}
	var res M
	if err != nil || q.Jar == "" || q.Out == "" || q.Name == "" {
		res = M{"ok": false, "error": "The FVU run was not asked properly."}
	} else {
		res = fvuRun(q)
	}
	_, _ = os.Stdout.WriteString(jsonText(res))
	return 0
}

// the run under the service: handed to the owner's session (platform: fvu_windows.go); a hook for the tests
var fvuRunAsOwnerFn = platFvuRunAsOwner

// GET /tray/fvu: the FVU this computer's settings name, its fingerprint and whether it is the confirmed one;
// POST /tray/fvu {sha256}: the owner confirms that file (the fingerprint shown must still be the file's)
// 2.5.42: the older FVU as before, FVU 1.2 under "v12"; POST {sha256, regime: "12"} confirms FVU 1.2
func trayFvuRoute(method string, body M) (M, error) {
	v12 := method == "POST" && str(body["regime"]) == "12"
	jar, sha, err := fvuJarLooked(v12)
	pinKey := fvuSet(v12) + "Sha256"
	if method != "POST" {
		look := func(v12 bool) M {
			jar, sha, err := fvuJarLooked(v12)
			pin := strings.ToLower(strings.TrimSpace(cfgS(fvuSet(v12) + "Sha256")))
			r := M{"ok": err == nil, "path": jar, "sha256": sha, "confirmed": pin != "" && pin == sha, "pinned": pin != "", "label": fvuLabel(v12)}
			if err != nil {
				r["error"] = err.Error()
			}
			return r
		}
		r := look(false)
		r["v12"] = look(true)
		return r, nil
	}
	if err != nil {
		return M{"ok": false, "error": err.Error()}, nil
	}
	want := strings.ToLower(strings.TrimSpace(str(body["sha256"])))
	if want == "" || want != sha {
		return M{"ok": false, "error": "The FVU file changed while it was being confirmed; choose Confirm the FVU... again."}, nil
	}
	setCfg(pinKey, sha)
	setCfg(fvuSet(v12)+"ConfirmedAt", nowS())
	saveConfig()
	writeLog(fvuLabel(v12) + ": " + logPath(jar) + " confirmed by the owner on this computer (fingerprint " + sha + ")")
	return M{"ok": true, "path": jar, "sha256": sha, "confirmed": true}, nil
}
