package main

// bridge 2.5.35 (next-bridge-datafolder): the beat's dataFolder is Tally's real data folder (datafolder2535.go). Made-up
// paths and ini files only.
import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// the install folders whose Load companies are there in these tests (Windows paths, any letter case)
func fakeDataDirs(t *testing.T, dirs ...string) {
	old := dataFolderDir
	t.Cleanup(func() { dataFolderDir = old })
	dataFolderDir = func(d string, loads []string) bool {
		if len(loads) == 0 {
			return false
		}
		for _, x := range dirs {
			if strings.EqualFold(d, x) {
				return true
			}
		}
		return false
	}
}

var dfSure = dfOpts{loads: []string{"10000"}, relOK: true}

func resolveDataFolder(raw, exe string) string { return resolveDataFolderWith(raw, exe, dfSure) }

func TestR2535ResolveDataFolder(t *testing.T) {
	fakeDataDirs(t, `C:\Program Files\TallyPrime\Data`, `C:\Program Files\TallyPrime\Books`, `C:\Program Files\TallyData`, `\\zzfiler\tally\TallyPrime\Data`)
	exe := `C:\Program Files\TallyPrime\tally.exe`
	cases := []struct{ name, raw, exe, want string }{
		// absolute: as written, cleaned
		{"absolute", `C:\Users\Public\TallyPrime\data`, exe, `C:\Users\Public\TallyPrime\data`},
		{"absolute, spaces and quotes", `  "D:\ZZ Books\Tally Data\"  `, exe, `D:\ZZ Books\Tally Data`},
		{"absolute, / and doubled \\", `d:/TallyData//ZZTest/`, exe, `d:\TallyData\ZZTest`},
		{"absolute, . and ..", `E:\Tally\.\old\..\Data`, exe, `E:\Tally\Data`},
		{"absolute, .. past the root: not a folder, sent as nothing", `E:\..\Data`, exe, ""},
		{"mapped drive stays a drive", `Z:\TallyData`, exe, `Z:\TallyData`},
		{"drive root", `F:\`, exe, `F:\`},
		// UNC
		{"UNC", `\\ZZFILER\Tally\Data\`, exe, `\\ZZFILER\Tally\Data`},
		{"UNC, / and doubled", `//zzfiler//tally/data`, exe, `\\zzfiler\tally\data`},
		{"UNC, server only (no folder to the cloud either)", `\\zzfiler`, exe, `\\zzfiler`},
		{"long form drive", `\\?\C:\TallyData\ZZ`, exe, `C:\TallyData\ZZ`},
		{"long form UNC", `\\?\UNC\zzfiler\tally\Data`, exe, `\\zzfiler\tally\Data`},
		{"device path", `\\.\PhysicalDrive0`, exe, ""},
		// "Data:" and relative: from the running tally.exe's folder, only when the Load companies are there
		{"Data:", `Data:`, exe, `C:\Program Files\TallyPrime\Data`},
		{"data: any case, trailing \\", `data:\`, exe, `C:\Program Files\TallyPrime\Data`},
		{"Data: on a share", `Data:`, `\\zzfiler\tally\TallyPrime\tally.exe`, `\\zzfiler\tally\TallyPrime\Data`},
		{"Data: with a long-form exe", `Data:`, `\\?\C:\Program Files\TallyPrime\tally.exe`, `C:\Program Files\TallyPrime\Data`},
		{"Data: with a long-form UNC exe", `Data:`, `\\?\UNC\zzfiler\tally\TallyPrime\tally.exe`, `\\zzfiler\tally\TallyPrime\Data`},
		{"Data: with the Load companies not there", `Data:`, `D:\TallyPrime\tally.exe`, `Data:`},
		{"Data: with no exe", `Data:`, "", `Data:`},
		{"Data: with an exe not absolute", `Data:`, `tally.exe`, `Data:`},
		{"relative", `Books`, exe, `C:\Program Files\TallyPrime\Books`},
		{"relative .\\", `.\Data`, exe, `C:\Program Files\TallyPrime\Data`},
		{"relative ..\\", `..\TallyData`, exe, `C:\Program Files\TallyData`},
		{"relative, missing", `NoSuchData`, exe, `NoSuchData`},
		// not certain
		{"missing (no Data line)", "", exe, ""},
		{"variable", `%USERPROFILE%\TallyData`, exe, `%USERPROFILE%\TallyData`},
		{"drive with no path", `D:`, exe, `D:`},
		{"drive-relative", `D:Data`, exe, `D:Data`},
		{"root of no named drive", `\TallyData`, exe, ""},
		{"another word with a colon", `Books:`, exe, `Books:`},
	}
	for _, c := range cases {
		if got := resolveDataFolder(c.raw, c.exe); got != c.want {
			t.Errorf("%s: resolveDataFolder(%q, %q) = %q, want %q", c.name, c.raw, c.exe, got, c.want)
		}
	}
	// no Load line: a company folder alone is no proof; VirtualStore / a possible redirect / start not known: not worked out
	for name, o := range map[string]dfOpts{"no Load line": {relOK: true}, "not certain of the ini (VirtualStore, redirect, start)": {loads: []string{"10000"}}} {
		for _, raw := range []string{"Data:", "Books"} {
			if got := resolveDataFolderWith(raw, exe, o); got != raw {
				t.Errorf("%s: %q gave %q", name, raw, got)
			}
		}
		if got := resolveDataFolderWith(`D:\ZZData`, exe, o); got != `D:\ZZData` {
			t.Errorf("%s: an absolute path is still sent: %q", name, got)
		}
	}
	// tally.ini changed after Tally started: Tally works from what it read at its start: "Data:", an absolute path too
	st := dfOpts{loads: []string{"10000"}, relOK: true, stale: true}
	for _, raw := range []string{"Data:", "Books", `D:\ZZData`, `\\zzfiler\tally\data`} {
		if got := resolveDataFolderWith(raw, exe, st); got != "Data:" {
			t.Errorf("ini changed after start: %q gave %q", raw, got)
		}
	}
	if iniLoads(" 10000, 10002 ;abc,Yes 99999") == nil || strings.Join(iniLoads(" 10000, 10002 ;abc,Yes 99999"), "|") != "10000|10002|99999" {
		t.Errorf("Load numbers: %v", iniLoads(" 10000, 10002 ;abc,Yes 99999"))
	}
}

// the program and its ini as dataFolderFor sees them: VirtualStore, Program Files with a possible redirect, start times
func TestR2535DataFolderFor(t *testing.T) {
	fakeDataDirs(t, `D:\ZZTally\Data`)
	start := time.Now().Add(-time.Hour)
	p := proc{Path: `D:\ZZTally\tally.exe`, Started: start, Wow64: triNo, Elevated: triNo}
	ini := func(kind string, at time.Time, data, load string) M {
		return M{"found": true, "data": data, "load": load, "kind": kind, "modAt": at}
	}
	if g := dataFolderFor(ini("exeFolder", start.Add(-time.Hour), "Data:", "10000"), p); g != `D:\ZZTally\Data` {
		t.Fatalf("Data: with Load: %q", g)
	}
	if g := dataFolderFor(ini("exeFolder", start.Add(-time.Hour), "Data:", ""), p); g != "Data:" {
		t.Fatalf("no Load: %q", g)
	}
	if g := dataFolderFor(ini("virtualStore", start.Add(-time.Hour), "Data:", "10000"), p); g != "Data:" {
		t.Fatalf("VirtualStore copy: %q", g)
	}
	if g := dataFolderFor(ini("exeFolder", start.Add(time.Minute), "Data:", "10000"), p); g != "Data:" {
		t.Fatalf("ini changed after start (Data:): %q", g)
	}
	if g := dataFolderFor(ini("exeFolder", start.Add(time.Minute), `E:\ZZBooks`, "10000"), p); g != "Data:" {
		t.Fatalf("ini changed after start (absolute): %q", g)
	}
	q := p
	q.Started = time.Time{}
	if g := dataFolderFor(ini("exeFolder", start.Add(-time.Hour), "Data:", "10000"), q); g != "Data:" {
		t.Fatalf("start not known: %q", g)
	}
	// under Program Files: only a program Windows never redirects (vsRule triNo)
	old := programFilesFn
	t.Cleanup(func() { programFilesFn = old })
	programFilesFn = func() []string { return []string{`D:\`} }
	if g := dataFolderFor(ini("programFiles", start.Add(-time.Hour), "Data:", "10000"), p); g != `D:\ZZTally\Data` {
		t.Fatalf("64-bit under Program Files: %q", g)
	}
	r := p
	r.Wow64 = triUnknown
	if g := dataFolderFor(ini("programFiles", start.Add(-time.Hour), "Data:", "10000"), r); g != "Data:" {
		t.Fatalf("redirect possible: %q", g)
	}
}

// the form sent compares as the cloud (127's tally_folder_norm) and the page (LinkRec.folderKey) compare: a link made
// with the real folder spelled another way is the same place
func TestR2535SameFormAsLinks(t *testing.T) {
	fakeDataDirs(t, `C:\Program Files\TallyPrime\Data`)
	norm := func(s string) string { // tally_folder_norm, as written in migration 127 (the page's folderKey is the same)
		a := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(s), "/", `\`))
		var b string
		if reUNCPath.MatchString(a) {
			b = `\\` + strings.Join(strings.FieldsFunc(a[2:], func(r rune) bool { return r == '\\' }), `\`)
		} else {
			b = cleanWin(a, true)
		}
		if strings.HasPrefix(a, `\\`) && !reUNCPath.MatchString(b) || !reCloudReal.MatchString(b) {
			return ""
		}
		return strings.TrimRight(b, `\`)
	}
	link := `c:/program files/TALLYPRIME/data/`
	if got := resolveDataFolder("Data:", `C:\Program Files\TallyPrime\tally.exe`); norm(got) == "" || norm(got) != norm(link) {
		t.Fatalf("sent %q (%q) does not match the link's %q (%q)", got, norm(got), link, norm(link))
	}
	if norm("Data:") != "" {
		t.Fatal(`"Data:" must stay no folder`)
	}
	for _, raw := range []string{`\TallyData`, `\\.\x`, `%APPDATA%\x`} {
		if g := resolveDataFolder(raw, `C:\Program Files\TallyPrime\tally.exe`); norm(g) != "" {
			t.Errorf("%q sent as a real folder: %q", raw, g)
		}
	}
}

// the look at the install folder: every Load company is a folder there; read, nothing written
func TestR2535DataDirHere(t *testing.T) {
	d := t.TempDir()
	if tallyDataDirHere(filepath.Join(d, "missing"), []string{"10000"}) || tallyDataDirHere(d, nil) {
		t.Fatal("missing folder / no Load")
	}
	_ = os.MkdirAll(filepath.Join(d, "99999"), 0o755) // a leftover company folder: no proof
	_ = os.WriteFile(filepath.Join(d, "10000"), []byte("a file, not a company"), 0o644)
	if tallyDataDirHere(d, []string{"10000"}) || tallyDataDirHere(d, nil) {
		t.Fatal("no Load company folder")
	}
	_ = os.MkdirAll(filepath.Join(d, "10001"), 0o755)
	if !tallyDataDirHere(d, []string{"10001"}) || tallyDataDirHere(d, []string{"10001", "10002"}) {
		t.Fatal("every Load company must be there")
	}
}

// the review's probe (d033cc112): \\?\ exe paths before the Program Files look, and either time not known
func TestR2535LongPathAndTimes(t *testing.T) {
	oldPF := programFilesFn
	t.Cleanup(func() { programFilesFn = oldPF })
	programFilesFn = func() []string { return []string{`C:\Program Files`, `C:\Program Files (x86)`} }
	fakeDataDirs(t, `C:\Program Files (x86)\Tally\Data`, `C:\Program Files\Tally\Data`, `E:\Tally\Data`, `E:\TD`, `\\zzsrv\sh\Tally\Data`)
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	ini := func(data, kind string, mod time.Time) M {
		return M{"found": true, "data": data, "load": "10000", "kind": kind, "modAt": mod}
	}
	vsYes := proc{Wow64: triYes, Elevated: triNo, Started: start}
	with := func(p proc, path string) proc { p.Path = path; return p }
	cases := []struct {
		name string
		ini  M
		p    proc
		want string
	}{
		{"Program Files, redirect", ini("Data:", "programFiles", start.Add(-time.Hour)), with(vsYes, `C:\Program Files (x86)\Tally\tally.exe`), "Data:"},
		{"Program Files as long path, redirect", ini("Data:", "exeFolder", start.Add(-time.Hour)), with(vsYes, `\\?\C:\Program Files (x86)\Tally\tally.exe`), "Data:"},
		{"Program Files as long path, 32-bit not known", ini("Data:", "exeFolder", start.Add(-time.Hour)), proc{Started: start, Path: `\\?\C:\Program Files\Tally\tally.exe`}, "Data:"},
		{"absolute, start not known", ini(`D:\Books`, "exeFolder", start.Add(time.Hour)), proc{Path: `E:\Tally\tally.exe`}, "Data:"},
		{"absolute, modAt not known", ini(`D:\Books`, "exeFolder", time.Time{}), proc{Started: start, Path: `E:\Tally\tally.exe`}, "Data:"},
		{"absolute, ini after start", ini(`D:\Books`, "exeFolder", start.Add(time.Hour)), proc{Started: start, Path: `E:\Tally\tally.exe`}, "Data:"},
		{"absolute, ini before start", ini(`D:\Books`, "exeFolder", start.Add(-time.Hour)), proc{Started: start, Path: `E:\Tally\tally.exe`}, `D:\Books`},
		{"Data:, no Load line", M{"found": true, "data": "Data:", "load": "", "kind": "exeFolder", "modAt": start.Add(-time.Hour)}, proc{Started: start, Path: `E:\Tally\tally.exe`}, "Data:"},
		{"Data:, VirtualStore ini", ini("Data:", "virtualStore", start.Add(-time.Hour)), proc{Started: start, Path: `E:\Tally\tally.exe`}, "Data:"},
		{"relative", ini(`..\TD`, "exeFolder", start.Add(-time.Hour)), proc{Started: start, Path: `E:\Tally\tally.exe`}, `E:\TD`},
		{"Data:, long-path UNC exe", ini("Data:", "exeFolder", start.Add(-time.Hour)), proc{Started: start, Path: `\\?\UNC\zzsrv\sh\Tally\tally.exe`}, `\\zzsrv\sh\Tally\Data`},
	}
	for _, c := range cases {
		if g := dataFolderFor(c.ini, c.p); g != c.want {
			t.Errorf("%s: %q, want %q", c.name, g, c.want)
		}
	}
	if b, _ := underProgramFiles(`\\?\C:\Program Files\Tally\tally.exe`); b == "" {
		t.Error("a long path under Program Files")
	}
	if plainLongPath(`\\?\UNC\zzsrv\sh\x`) != `\\zzsrv\sh\x` || plainLongPath(`C:\x`) != `C:\x` {
		t.Error("plainLongPath")
	}
}

// ownIniOf with a \\?\ exe path still finds this login's VirtualStore copy
func TestR2535LongPathVirtualStore(t *testing.T) {
	r254Bridge(t)
	pf, vs := r2511Dirs(t)
	dir := filepath.Join(pf, "TallyPrime")
	exe := filepath.Join(dir, "tally.exe")
	old := time.Now().Add(-48 * time.Hour)
	r2511Ini(t, dir, "[Tally]\r\nClient Server = Both\r\nServer Port = 9114\r\n", old)
	r2511Ini(t, filepath.Join(vs, "Program Files", "TallyPrime"), "[Tally]\r\nClient Server = Both\r\nServer Port = 9039\r\nData = Data:\r\n", old)
	if i := ownIniOf(`\\?\`+exe, triYes); i["kind"] != "virtualStore" || toInt(i["port"]) != 9039 {
		t.Fatalf("long-path exe: %v", i)
	}
}

// the beat, end to end: this login's made-up Tally at a Windows-form path (made relative to a temp folder), its tally.ini
// read at every beat (no stale folder after a change), "Data:" worked out from the Load company
func TestR2535BeatDataFolder(t *testing.T) {
	twoUsersServer(t)
	old := dataFolderDir
	t.Cleanup(func() { dataFolderDir = old })
	dataFolderDir = tallyDataDirHere
	root := t.TempDir()
	t.Chdir(root) // C:\ZZTally\tally.exe is the folder C:/ZZTally here (winPath)
	exe := `C:\ZZTally\tally.exe`
	_ = os.MkdirAll(filepath.Join(root, "C:", "ZZTally", "Data", "10000"), 0o755)
	started := time.Now().Add(-time.Hour)
	setProc := func(path string, at time.Time) {
		f := os.Getenv("TDSBRIDGE_FAKE")
		d := readObjFile(f)
		for _, x := range arr(d["processes"]) {
			if o := obj(x); toInt(o["pid"]) == 10 {
				o["path"], o["started"], o["wow64"], o["elevated"] = path, at.Format(time.RFC3339), false, false
			}
		}
		b, _ := json.Marshal(d)
		_ = os.WriteFile(f, b, 0o644)
	}
	ini := func(dir, body string, at time.Time) {
		p := filepath.Join(root, "C:", dir, "tally.ini")
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte("[Tally]\r\nClient Server = Both\r\nServer Port = 9000\r\n"+body), 0o644)
		_ = os.Chtimes(p, at, at)
	}
	beatFolder := func() string {
		open, ports, tally, cos := beatParts(openCompanies(true))
		return str(beatBody(tally, "open", "", open, ports, cos)["dataFolder"])
	}
	setProc(exe, started)
	ini("ZZTally", "Data = Data:\r\nLoad = 10000\r\n", started.Add(-time.Hour))
	if g := beatFolder(); g != `C:\ZZTally\Data` {
		t.Fatalf("Data: worked out: %q", g)
	}
	ini("ZZTally", "Data = Data:\r\nLoad = 10007\r\n", started.Add(-time.Hour))
	if g := beatFolder(); g != "Data:" {
		t.Fatalf("the Load company not there: %q (and never a stale folder)", g)
	}
	ini("ZZTally", "Data = d:/ZZTallyData//ZZTest/\r\n", started.Add(-time.Hour))
	if g := beatFolder(); g != `d:\ZZTallyData\ZZTest` {
		t.Fatalf("absolute: %q", g)
	}
	ini("ZZTally", "Data = \\\\zzfiler\\tally\\data\\\r\n", time.Now())
	if g := beatFolder(); g != "Data:" {
		t.Fatalf("ini changed after Tally started: %q", g)
	}
	// another Tally (switched or reinstalled) on the same port: its own folder at the next beat
	_ = os.MkdirAll(filepath.Join(root, "C:", "ZZTally2", "Data", "20000"), 0o755)
	ini("ZZTally2", "Data = Data:\r\nLoad = 20000\r\n", started.Add(-time.Hour))
	setProc(`C:\ZZTally2\tally.exe`, started)
	if g := beatFolder(); g != `C:\ZZTally2\Data` {
		t.Fatalf("switched Tally: %q", g)
	}
}
