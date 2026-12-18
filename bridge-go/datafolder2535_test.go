package main

// bridge 2.5.35 (next-bridge-datafolder): the beat's dataFolder is Tally's real data folder (datafolder2535.go). Made-up
// paths and ini files only.
import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// the install folders that "hold a Tally company folder" in these tests (Windows paths, any letter case)
func fakeDataDirs(t *testing.T, dirs ...string) {
	old := dataFolderDir
	t.Cleanup(func() { dataFolderDir = old })
	dataFolderDir = func(d string) bool {
		for _, x := range dirs {
			if strings.EqualFold(d, x) {
				return true
			}
		}
		return false
	}
}

func TestR2535ResolveDataFolder(t *testing.T) {
	fakeDataDirs(t, `C:\Program Files\TallyPrime\Data`, `C:\Program Files\TallyPrime\Books`, `C:\Program Files\TallyData`, `\\zzfiler\tally\TallyPrime\Data`)
	exe := `C:\Program Files\TallyPrime\tally.exe`
	cases := []struct{ name, raw, exe, want string }{
		// absolute: as written, cleaned
		{"absolute", `C:\Users\Public\TallyPrime\data`, exe, `C:\Users\Public\TallyPrime\data`},
		{"absolute, spaces and quotes", `  "D:\ZZ Books\Tally Data\"  `, exe, `D:\ZZ Books\Tally Data`},
		{"absolute, / and doubled \\", `d:/TallyData//ZZTest/`, exe, `d:\TallyData\ZZTest`},
		{"absolute, . and ..", `E:\Tally\.\old\..\Data`, exe, `E:\Tally\Data`},
		{"absolute, .. past the root", `E:\..\Data`, exe, "Data:" /* keep: see below */},
		{"mapped drive stays a drive", `Z:\TallyData`, exe, `Z:\TallyData`},
		{"drive root", `F:\`, exe, `F:\`},
		// UNC
		{"UNC", `\\ZZFILER\Tally\Data\`, exe, `\\ZZFILER\Tally\Data`},
		{"UNC, / and doubled", `//zzfiler//tally/data`, exe, `\\zzfiler\tally\data`},
		{"UNC, server only (no folder to the cloud either)", `\\zzfiler`, exe, `\\zzfiler`},
		{"long form drive", `\\?\C:\TallyData\ZZ`, exe, `C:\TallyData\ZZ`},
		{"long form UNC", `\\?\UNC\zzfiler\tally\Data`, exe, `\\zzfiler\tally\Data`},
		{"device path", `\\.\PhysicalDrive0`, exe, ""},
		// "Data:" and relative: from the running tally.exe's folder, only when it holds a company folder
		{"Data:", `Data:`, exe, `C:\Program Files\TallyPrime\Data`},
		{"data: any case, trailing \\", `data:\`, exe, `C:\Program Files\TallyPrime\Data`},
		{"Data: on a share", `Data:`, `\\zzfiler\tally\TallyPrime\tally.exe`, `\\zzfiler\tally\TallyPrime\Data`},
		{"Data: with no company folder there", `Data:`, `D:\TallyPrime\tally.exe`, `Data:`},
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
		got := resolveDataFolder(c.raw, c.exe)
		if c.name == "absolute, .. past the root" {
			c.want = `E:\..\Data` // not cleaned to a folder: kept as written (127 normalises it; never made up)
			if got != "" && got != c.want {
				t.Errorf("%s: %q", c.name, got)
			}
			continue
		}
		if got != c.want {
			t.Errorf("%s: resolveDataFolder(%q, %q) = %q, want %q", c.name, c.raw, c.exe, got, c.want)
		}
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

// the look at the install folder: there and holding a folder named by digits only; read, nothing written
func TestR2535DataDirHere(t *testing.T) {
	d := t.TempDir()
	if tallyDataDirHere(filepath.Join(d, "missing")) {
		t.Fatal("missing folder")
	}
	if tallyDataDirHere(d) {
		t.Fatal("empty folder")
	}
	_ = os.MkdirAll(filepath.Join(d, "Config"), 0o755)
	_ = os.WriteFile(filepath.Join(d, "10000"), []byte("a file, not a company"), 0o644)
	if tallyDataDirHere(d) {
		t.Fatal("no company folder")
	}
	_ = os.MkdirAll(filepath.Join(d, "100001"), 0o755)
	if !tallyDataDirHere(d) {
		t.Fatal("a company folder is there")
	}
}

// the beat: the tally.ini of this login's Tally (made up), its Data line worked out, "Data:" kept when not certain
func TestR2535BeatDataFolder(t *testing.T) {
	mine, _ := twoUsersServer(t)
	_ = mine
	ini := func(data string) {
		_ = os.WriteFile(filepath.Join(filepath.Dir(fakeTallyExe(t)), "tally.ini"), []byte("[Tally]\r\nClient Server = Both\r\nServer Port = 9000\r\nData = "+data+"\r\n"), 0o644)
	}
	beatFolder := func() string {
		open, ports, tally, cos := beatParts(openCompanies(true))
		return str(beatBody(tally, "open", "", open, ports, cos)["dataFolder"])
	}
	ini(`d:/ZZTallyData//ZZTest/`)
	if g := beatFolder(); g != `d:\ZZTallyData\ZZTest` {
		t.Fatalf("absolute: %q", g)
	}
	ini(`\\zzfiler\tally\data\`)
	if g := beatFolder(); g != `\\zzfiler\tally\data` {
		t.Fatalf("UNC: %q", g)
	}
	ini(`Data:`) // the made-up exe's folder is no Windows path: not certain, kept
	if g := beatFolder(); g != "Data:" {
		t.Fatalf("Data: not certain: %q", g)
	}
}

// the path of this login's made-up tally.exe in twoUsersServer's fake process list
func fakeTallyExe(t *testing.T) string {
	b, err := os.ReadFile(os.Getenv("TDSBRIDGE_FAKE"))
	if err != nil {
		t.Fatal(err)
	}
	p := group(`"path": "([^"]*anshul/tally\.exe)"`, string(b), 1)
	if p == "" {
		t.Fatal("no exe in the fake list")
	}
	return filepath.FromSlash(p)
}
