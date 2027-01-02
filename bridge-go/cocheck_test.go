// next-fix-company-check: a company whose name Tally holds with a hidden line break at its end (pasted from a
// spreadsheet; Tally's own export writes "ZZ TEST&#13;&#10;"). The company list named it open, but the one-company
// check (FinComCompany, by $Name) came back empty: the name went into the request's XML with a raw CR LF, which an XML
// reader turns into a single LF (XML's line-end rule), so Tally looked for another name. Made-up company only.
package main

import (
	"encoding/xml"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// what Tally reads from a request's element: its text after XML decoding (raw CR LF becomes LF; &#13; stays CR)
func tallyReads(body, tag string) (string, bool) {
	d := xml.NewDecoder(strings.NewReader(body))
	d.Strict = false
	in, found := false, false
	var b strings.Builder
	for {
		tok, err := d.Token()
		if err != nil {
			return b.String(), found
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == tag && !found {
				in, found = true, true
			}
		case xml.EndElement:
			if t.Name.Local == tag && in {
				return b.String(), true
			}
		case xml.CharData:
			if in {
				b.Write(t)
			}
		}
	}
}

// a stand-in Tally holding the company as exact; the company list written as Tally exports it, and the company
// check and every request naming the company matched as Tally matches (the name exactly, case aside)
func hiddenCoTally(t *testing.T, exact string) (*standTally, *[]string) {
	f := ledgerTally(t, 5, "")
	var mu sync.Mutex
	missed := &[]string{}
	xmlName := strings.NewReplacer("\r", "&#13;", "\n", "&#10;", "\t", "&#9;").Replace(esc(exact))
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if id == "TDSDeskCompanies" {
			_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><COLLECTION><COMPANY NAME="` + xmlName + `" RESERVEDNAME=""><NAME>` + xmlName +
				`</NAME><GUID>` + f.guid + `</GUID><STARTINGFROM>20260401</STARTINGFROM><BOOKSFROM>20260401</BOOKSFROM></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>`))
			return true
		}
		co, named := tallyReads(body, "SVCURRENTCOMPANY")
		ok := !named || strings.EqualFold(co, exact)
		if id == "FinComCompany" || id == cnReportID {
			sys, _ := tallyReads(body, "SYSTEM")
			if i, j := strings.Index(sys, `"`), strings.LastIndex(sys, `"`); i < 0 || j <= i || !strings.EqualFold(sys[i+1:j], exact) {
				ok = false
			}
			if !ok {
				_, _ = w.Write([]byte(`<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>`))
				return true
			}
		}
		if !ok {
			mu.Lock()
			*missed = append(*missed, id)
			mu.Unlock()
		}
		return false
	}
	return f, missed
}

func TestCoCheckHiddenLineBreakName(t *testing.T) {
	old := tallyNames.Load()
	t.Cleanup(func() { tallyNames.Store(old) })
	tallyNames.Store(nil) // an earlier test's list ("ZZ TEST" as it is) would map the exact name back to it (tallyCo)
	f, missed := hiddenCoTally(t, zz+"\r\n")
	noteCompanyGUID(zz, f.guid)
	openCompanies(true) // the list: Tally's own spelling kept for the requests (tallyCo)
	if n := tallyCo(zz); n != zz+"\r\n" {
		t.Fatalf("the list's exact name not kept: %q", n)
	}
	g, err := companyCheck(fin, zz, f.port)
	if err != nil || g != f.guid || !coCheckListed(zz) {
		t.Fatalf("the company check did not find the company Tally lists open: guid %q, err %v, listed %v", g, err, coCheckListed(zz))
	}
	// the copier reads its masters, every request naming the company as Tally holds it
	if err := newRun("now", "r1").step(zz, f.port, ""); err != nil {
		t.Fatal(err)
	}
	if st := keepStateOf(zz); st["trouble"] != nil || len(loadLedList(syncFolder(zz))) != 5 {
		t.Fatalf("not read: trouble %v, ledgers %d", st["trouble"], len(loadLedList(syncFolder(zz))))
	}
	if len(*missed) > 0 {
		t.Fatalf("requests that named another company: %v", *missed)
	}
	// a posting's Import names it the same way (the check and the posting never name two companies)
	if x := importEnvelope("Vouchers", zz, "<TALLYMESSAGE/>"); !strings.Contains(x, "<SVCURRENTCOMPANY>"+esc(zz)+"&#13;&#10;</SVCURRENTCOMPANY>") {
		t.Fatalf("the posting's company: %s", x)
	}
}

// a clean name: every request byte for byte as before (no reference added)
func TestCoCheckCleanNameUnchanged(t *testing.T) {
	old := tallyNames.Load()
	t.Cleanup(func() { tallyNames.Store(old) })
	tallyNames.Store(&[]string{"Décor & Co's \"Best\""})
	c := "Décor & Co's \"Best\""
	if got, want := coXML(c), esc(c); got != want {
		t.Fatalf("clean name changed: %q, was %q", got, want)
	}
	if x := companyCheckRequest(c); strings.Contains(x, "&#1") || !strings.Contains(x, esc(`$Name = "Décor & Co's Best"`)) {
		t.Fatalf("clean check changed: %s", x)
	}
}

// the light check answered without the company Tally's list names open: the beat's skip says notOpen (FinCom's own
// words: "the company is not open in this login's Tally"), its numbersWhy stays lightFailed; listed again: no skip
func TestCoCheckNotListedSaysNotOpen(t *testing.T) {
	tellSetup(t)
	noteCoListed("ZZ FINE", false)
	noteTellLight("ZZ FINE", nil, false)
	if s, n := tellBeat(); s["ZZ FINE"] != tellNotOpen || n["ZZ FINE"] != tellLightFailed {
		t.Fatalf("not listed: skip %v, numbersWhy %v", s["ZZ FINE"], n["ZZ FINE"])
	}
	noteCoListed("ZZ FINE", true)
	noteTellLight("ZZ FINE", nil, false) // listed, no numbers
	if s, _ := tellBeat(); s["ZZ FINE"] != nil {
		t.Fatalf("listed: skip %v", s["ZZ FINE"])
	}
}

// a bridge whose own Tally has not named the company open since its last state never sends its copy's state (an old
// copy overwrote the reading bridge's state and trouble); named open: sent, once, then again only after it is named again
func TestCoCheckStateOnlyWhenOpenHere(t *testing.T) {
	c := newStandCloud(t)
	standBridge(t, newStandTally(t), c.cfg())
	dir := t.TempDir()
	_ = saveFile(filepath.Join(dir, "manifest.json"), jsonText(M{"phase": "live", "from": "20260401", "to": "20261121"}))
	stateOpenMu.Lock()
	stateOpen = map[string]bool{}
	stateOpenMu.Unlock()
	cloudStateAt = map[string]time.Time{}
	pushCloudState(zz, dir)
	if c.count("state") != 0 {
		t.Fatal("state sent for a company this Tally never named open")
	}
	stateSeenOpen(zz)
	pushCloudState(zz, dir)
	if c.count("state") != 1 {
		t.Fatalf("named open: state sent %d times", c.count("state"))
	}
	cloudStateAt = map[string]time.Time{} // the minute gone
	pushCloudState(zz, dir)
	if c.count("state") != 1 {
		t.Fatal("state sent again without the company named open since")
	}
}
