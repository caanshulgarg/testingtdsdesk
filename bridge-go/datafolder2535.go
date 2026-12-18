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
//     .\Data, ..\TallyData): taken from the folder of the tally.exe that is running, and only when that folder is there
//     and holds at least one Tally company folder (a folder named by digits only, as 10000). Otherwise not resolved.
//   - anything else (blank, %VARIABLE%, a drive without a path "D:", a path from the root of no named drive "\Data",
//     \\.\..., another word with a colon): not resolved.
// Not resolved: the value as tally.ini writes it ("Data:" stays "Data:": unconfirmed, which is safe), or "" when that
// text would read as a real folder to the cloud (a "\Data" from the root of a drive FinCom cannot name).
//
// No request to Tally, no new kind of request; tally.ini is only read (never written, another user's never); no AI. At
// most one look at the install folder per 5 minutes per Tally (myTallyFor's cache), only for "Data:" or a relative path.

import (
	"os"
	"regexp"
	"strings"
)

var (
	reDrivePath   = regexp.MustCompile(`^[A-Za-z]:\\`)
	reUNCPath     = regexp.MustCompile(`^\\\\[^\\]+\\[^\\]+`)
	reCompanyDir  = regexp.MustCompile(`^[0-9]+$`)
	reCloudReal   = regexp.MustCompile(`^([a-z]:\\[^\\]|\\\\[^\\]+\\[^\\]+|\\[^\\])`) // 127's tally_folder_norm, after its cleaning
	dataFolderDir = tallyDataDirHere                                                  // tests swap it
)

// Tally's data folder from tally.ini's Data value (raw) and the path of the running tally.exe (exe); see above
func resolveDataFolder(raw, exe string) string {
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
	base := strings.ReplaceAll(strings.TrimSpace(exe), "/", `\`)
	if i := strings.LastIndex(base, `\`); i > 0 {
		base = base[:i]
	} else {
		return keep()
	}
	if !reDrivePath.MatchString(base+`\`) && !reUNCPath.MatchString(base) {
		return keep()
	}
	c := cleanWin(base+`\`+rel, false)
	if c == "" || !dataFolderDir(c) {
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

// the folder is there and holds at least one Tally company folder (named by digits only); read, never written
func tallyDataDirHere(dir string) bool {
	f, err := os.Open(winPath(dir))
	if err != nil {
		return false
	}
	defer f.Close()
	for {
		es, err := f.ReadDir(64)
		for _, e := range es {
			if e.IsDir() && reCompanyDir.MatchString(e.Name()) {
				return true
			}
		}
		if err != nil || len(es) == 0 {
			return false
		}
	}
}
