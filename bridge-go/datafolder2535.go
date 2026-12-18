package main

// 2.5.35 (next-bridge-datafolder): the beat's dataFolder is Tally's real data folder, an absolute Windows path, in place of
// the Data line of tally.ini as it is written. Migration 248 hands a posting that needs bridge 2.5.31+ (a voucher type
// numbered by hand) only to a bridge that reads the linked data place (tally_post_place); a bridge that reports
// TallyPrime's "Data:" cannot be confirmed as that place (127's tally_folder_norm takes only a complete absolute path),
// so such postings would wait.
//
// The tally.ini read is the one the bridge already locates for this login's Tally (ownIniOf: the file next to tally.exe,
// or this login's VirtualStore copy when Windows redirects that program's files). Its Data value:
//   - an absolute path (C:\..., \\server\share\..., a mapped drive Z:\...): that path, cleaned (one \ between names, no
//     trailing \, "." and ".." worked out), its letters as written. A mapped drive stays a drive (never turned into the
//     share: a link made earlier with the drive's path still matches; the cloud keeps a mapped drive unconfirmed on
//     another computer). \\?\C:\... and \\?\UNC\server\share\... are those paths.
//   - "Data:" (TallyPrime's word for the Data folder beside this TallyPrime, migration 127) or a relative path (Data,
//     .\Data, ..\TallyData): taken from the folder of the tally.exe that is running (\\?\ unwrapped), and only when
//     the same tally.ini's Load line names company numbers and every one of them is a folder there. No Load line: not
//     resolved (FinCom is not certain of the name of Tally's company data file, so a digits-only folder alone is no proof).
//     Not resolved either when the ini is this login's VirtualStore copy, or tally.exe is under Program Files and Windows
//     may redirect its files (vsRule not triNo; a \\?\ path unwrapped first).
//   - tally.ini changed after this Tally started (its modAt after the program's start), or either time not known: Tally
//     works from what it read at its start, so nothing is resolved, an absolute path included: "Data:".
//   - anything else (blank, %VARIABLE%, a drive without a path "D:", a path from the root of no named drive "\Data",
//     \\.\..., another word with a colon): not resolved.
// Not resolved: the value as tally.ini writes it ("Data:" stays "Data:": unconfirmed, which is safe), or "" when that
// text would read as a real folder to the cloud (a "\Data" from the root of a drive FinCom cannot name).
//
// No request to Tally, no new kind of request; tally.ini is only read (never written, another user's never); no AI. Worked
// out at every beat (no cache of its own: a switched or reinstalled Tally reports its own folder at the next beat; Windows'
// program and port lists are the platform's own cached ones); the install folder is looked at only for "Data:" or a
// relative path, one stat per Load number.

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var (
	reDrivePath   = regexp.MustCompile(`^[A-Za-z]:\\`)
	reUNCPath     = regexp.MustCompile(`^\\\\[^\\]+\\[^\\]+`)
	reIniLoad     = regexp.MustCompile(`(?im)^\s*load\s*=\s*(.+?)\s*$`)
	reCompanyNo   = regexp.MustCompile(`^[0-9]{1,9}$`)
	reCloudReal   = regexp.MustCompile(`^([a-z]:\\[^\\]|\\\\[^\\]+\\[^\\]+|\\[^\\])`) // 127's tally_folder_norm, after its cleaning
	dataFolderDir = tallyDataDirHere                                                  // tests swap it
)

// what the resolver may rely on, from the tally.ini read and the running program
type dfOpts struct {
	loads []string // the Load line's company numbers
	relOK bool     // "Data:" or a relative value may be worked out (not VirtualStore, no redirect possible, start known)
	stale bool     // tally.ini changed after this Tally started
}

// the beat's data folder for this login's Tally program p and the tally.ini ownIniOf found for it (ini)
func dataFolderFor(ini M, p proc) string {
	raw := str(ini["data"])
	if ini["found"] != true || strings.TrimSpace(raw) == "" {
		return ""
	}
	at, _ := ini["modAt"].(time.Time)
	o := dfOpts{loads: iniLoads(str(ini["load"]))}
	// not known when Tally started or when its tally.ini was saved: which folder Tally works from is not certain
	o.stale = at.IsZero() || p.Started.IsZero() || at.After(p.Started)
	exe := plainLongPath(p.Path)
	b, _ := underProgramFiles(exe)
	o.relOK = str(ini["kind"]) != "virtualStore" && (b == "" || vsRule(p) == triNo)
	return resolveDataFolderWith(raw, exe, o)
}

// the company numbers of tally.ini's Load line(s) (digits only; anything else left out)
func iniLoads(v string) []string {
	var out []string
	for _, s := range strings.FieldsFunc(v, func(r rune) bool { return r == ',' || r == ';' || r == ' ' || r == '\t' || r == '\n' }) {
		if reCompanyNo.MatchString(s) {
			out = append(out, s)
		}
	}
	return out
}

// Tally's data folder from tally.ini's Data value (raw) and the path of the running tally.exe (exe); see above
func resolveDataFolderWith(raw, exe string, o dfOpts) string {
	if o.stale {
		if strings.TrimSpace(raw) == "" {
			return ""
		}
		return "Data:" // Tally works from the ini it read at its start: which folder is not certain
	}
	v := strings.TrimSpace(raw)
	if len(v) >= 2 && v[0] == '"' && v[len(v)-1] == '"' {
		v = strings.TrimSpace(v[1 : len(v)-1])
	}
	v = strings.ReplaceAll(v, "/", `\`)
	if v == "" {
		return ""
	}
	if strings.HasPrefix(v, `\\`) { // \\server\\share: one \ between names after the first two
		v = `\\` + strings.Join(strings.FieldsFunc(v[2:], func(r rune) bool { return r == '\\' }), `\`)
	}
	keep := func() string {
		if reCloudReal.MatchString(strings.ToLower(cleanWin(strings.ReplaceAll(raw, "/", `\`), true))) {
			return "" // would read as a folder FinCom cannot name for certain
		}
		return strings.TrimSpace(raw)
	}
	if strings.Contains(v, "%") {
		return keep()
	}
	// \\?\ (Windows' long-path form): the same path
	if strings.HasPrefix(v, `\\?\`) {
		rest := v[4:]
		if len(rest) >= 4 && strings.EqualFold(rest[:4], `UNC\`) {
			v = `\\` + rest[4:]
		} else {
			v = rest
		}
		if !reDrivePath.MatchString(v) && !reUNCPath.MatchString(v) {
			return keep()
		}
	}
	if strings.HasPrefix(v, `\\.\`) {
		return keep()
	}
	if reDrivePath.MatchString(v) || reUNCPath.MatchString(v) {
		if c := cleanWin(v, false); c != "" {
			return c
		}
		return keep()
	}
	// relative to the folder of the running tally.exe: "Data:" or a plain relative path
	rel := ""
	switch {
	case strings.EqualFold(strings.TrimRight(v, `\`), "Data:"):
		rel = "Data"
	case strings.HasPrefix(v, `\`), strings.Contains(v, ":"):
		return keep() // "\Data" (which drive?), "D:" or "D:Data" (that drive's current folder), another word with a colon
	default:
		rel = v
	}
	if !o.relOK || len(o.loads) == 0 {
		return keep()
	}
	base := strings.ReplaceAll(strings.TrimSpace(exe), "/", `\`)
	if strings.HasPrefix(base, `\\?\`) { // \\?\C:\... and \\?\UNC\server\share\...: the plain form
		if r := base[4:]; len(r) >= 4 && strings.EqualFold(r[:4], `UNC\`) {
			base = `\\` + r[4:]
		} else {
			base = r
		}
	}
	if i := strings.LastIndex(base, `\`); i > 0 {
		base = base[:i]
	} else {
		return keep()
	}
	if !reDrivePath.MatchString(base+`\`) && !reUNCPath.MatchString(base) {
		return keep()
	}
	c := cleanWin(base+`\`+rel, false)
	if c == "" || !dataFolderDir(c, o.loads) {
		return keep()
	}
	return c
}

// a Windows path cleaned: one \ between names, "." dropped, ".." takes the name before it (never past C:\ or
// \\server\share: "" then), no trailing \. loose: no checks, for keep()'s look only
func cleanWin(p string, loose bool) string {
	p = strings.TrimSpace(p)
	unc := strings.HasPrefix(p, `\\`)
	var parts []string
	for _, s := range strings.Split(p, `\`) {
		if s != "" {
			parts = append(parts, s)
		}
	}
	if loose {
		if unc {
			return `\\` + strings.Join(parts, `\`)
		}
		if strings.HasPrefix(p, `\`) {
			return `\` + strings.Join(parts, `\`)
		}
		return strings.Join(parts, `\`)
	}
	root := 1 // C:
	if unc {
		root = 2 // server, share
	}
	if len(parts) < root {
		return ""
	}
	for _, s := range parts[:root] {
		if s == "." || s == ".." {
			return ""
		}
	}
	out := append([]string{}, parts[:root]...)
	for _, s := range parts[root:] {
		switch s {
		case ".":
		case "..":
			if len(out) == root {
				return ""
			}
			out = out[:len(out)-1]
		default:
			out = append(out, s)
		}
	}
	if unc {
		return `\\` + strings.Join(out, `\`)
	}
	if len(out) == 1 {
		return out[0] + `\` // C:\ itself
	}
	return strings.Join(out, `\`)
}

// every company number of the Load line is a folder in dir; read, never written
func tallyDataDirHere(dir string, loads []string) bool {
	if len(loads) == 0 {
		return false
	}
	for _, n := range loads {
		fi, err := os.Stat(filepath.Join(winPath(dir), n))
		if err != nil || !fi.IsDir() {
			return false
		}
	}
	return true
}
