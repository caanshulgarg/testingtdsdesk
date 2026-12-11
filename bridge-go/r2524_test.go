package main

// bridge 2.5.24 (next-fix-bridge4, the owner's approval): four fixes, no request added (made-up names and data only)
//  1. a voucher FinCom posted comes back with Tally's GUID = its REMOTEID "FinCom-<id>": not read again from Tally when
//     this bridge itself sent that REMOTEID with that FinCom id to that company (posted-ids.json), read as before when not
//  2. every character above U+007E in a UTF-8 request goes as &#N; (Tally reads the body in its Windows code page), the
//     payroll voucher's employees and pay heads included; an ASCII body byte for byte as before; never NFC on output
//  3. company names matched with entities decoded, NFC, case-folded, spaces collapsed; Tally's own spelling sent
//  4. the duplicate check's fallback (no FinCom tag found) matches on the party too, by the same rule

import (
	"fmt"
	"strings"
	"testing"
)

// --- 1. a GUID "FinCom-..." the bridge posted vs one it did not
func TestR2524OwnRemoteIDNotReadAgain(t *testing.T) {
	p, f, c := r222bBridge(t, "")
	mine := r222Vch(f, 26500, "Journal", "J-501", "20261005", 54700)
	mine.guid, mine.narr = "FinCom-fp501", "Rent | TDSDesk:fp501"
	other := r222Vch(f, 26501, "Journal", "J-502", "20261005", 54701)
	other.guid, other.narr = "FinCom-fp502", "Rent | TDSDesk:fp502" // a GUID of FinCom's form this bridge never sent
	moved := r222Vch(f, 26502, "Journal", "J-503", "20261005", 54702)
	moved.guid, moved.narr = "FinCom-zz999", "Rent | TDSDesk:fp503" // its FinCom id was sent, with another REMOTEID
	// what this bridge sent: fp501 with REMOTEID FinCom-fp501 and fp503 with FinCom-fp503, to the NWS company
	sent := []M{{"id": "fp501", "xml": `<VOUCHER REMOTEID="FinCom-fp501" VCHTYPE="Journal" ACTION="Create"><NARRATION>Rent | TDSDesk:fp501</NARRATION></VOUCHER>`},
		{"id": "fp503", "xml": `<VOUCHER REMOTEID="FinCom-fp503" VCHTYPE="Journal" ACTION="Create"><NARRATION>Rent | TDSDesk:fp503</NARRATION></VOUCHER>`}}
	if err := noteSentMany(importReq{items: sent}.keys(), nwsCo, "job1", "", 2, "", "", sentRemotes(sent)); err != nil {
		t.Fatal(err)
	}
	noteCompanyGUID(nwsCo, nwsGUID)
	if !sentRemoteIs("fp501", nwsCo, nwsGUID, "FinCom-fp501") || sentRemoteIs("fp501", "ANOTHER COMPANY", nwsGUID, "FinCom-fp501") || sentRemoteIs("fp502", nwsCo, nwsGUID, "FinCom-fp502") ||
		sentRemoteIs("fp503", nwsCo, nwsGUID, "FinCom-zz999") || sentRemoteIs("fp501", nwsCo, nwsGUID, r222GUID(26500)) {
		t.Fatal("sentRemoteIs: only the REMOTEID this bridge sent with that FinCom id, to that company")
	}
	// review of 2.5.24: a same-named copy of the company (another Tally GUID) is not this bridge's posting
	if sentRemoteIs("fp501", nwsCo, "00000000-0000-0000-0000-00000000c0py", "FinCom-fp501") || sentRemoteIs("fp501", nwsCo, "", "FinCom-fp501") {
		t.Fatal("sentRemoteIs: another company GUID under the same name must be read from Tally")
	}
	line := func(v *tVch, tm string) []string {
		return []string{r222Line("import_object", tm, v.guid, v.master, fmt.Sprint(v.alter), v.typ, v.no, "5-Oct-2026", v.narr),
			r222Line("after_import_object", tm, v.guid, v.master, fmt.Sprint(v.alter), v.typ, v.no, "5-Oct-2026", v.narr)}
	}
	liveAppend(t, p, line(mine, "12:00")...)
	readAndUploadAll(t)
	s := r222bSent(c, "J-501")
	if len(s) != 1 || str(s[0]["event"]) != "imported" || str(s[0]["fid"]) != "fp501" || str(s[0]["xml"]) != "" || str(s[0]["object_guid"]) != "FinCom-fp501" || f.n(vchObjectID) != 0 {
		t.Fatalf("the bridge's own posting (GUID FinCom-fp501) was asked of Tally: %v (%v)", s, f.ids())
	}
	liveAppend(t, p, line(other, "12:01")...)
	readAndUploadAll(t)
	if n := f.n(vchObjectID); n != 1 {
		t.Fatalf("a FinCom- GUID this bridge did not send was not read from Tally: %d (%v)", n, f.ids())
	}
	liveAppend(t, p, line(moved, "12:02")...)
	readAndUploadAll(t)
	if n := f.n(vchObjectID); n != 2 {
		t.Fatalf("a FinCom- GUID other than the one sent with its FinCom id was not read from Tally: %d (%v)", n, f.ids())
	}
	if f.maxFlight > 1 {
		t.Fatalf("more than one request in flight: %d", f.maxFlight)
	}
}

func TestR2524SentRemoteOf(t *testing.T) {
	for x, want := range map[string]string{
		`<VOUCHER REMOTEID="FinCom-ab12" VCHTYPE="Purchase" ACTION="Create"><DATE>20261001</DATE></VOUCHER>`:      "FinCom-ab12",
		`<VOUCHER VCHTYPE="Payment" REMOTEID="FinCom-b7-3" ACTION="Create"><DATE>20261001</DATE></VOUCHER>`:       "FinCom-b7-3",
		`<VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>20261001</DATE></VOUCHER>`:                              "",
		`<VOUCHER REMOTEID="co-guid-1-0000001a" VCHTYPE="Journal" ACTION="Alter"><DATE>20261001</DATE></VOUCHER>`: "",
	} {
		if got := sentRemoteOf(x); got != want {
			t.Errorf("%s: %q, want %q", x, got, want)
		}
	}
}

// --- 2. text above U+007E as &#N; in every UTF-8 request
func TestR2524TallyASCII(t *testing.T) {
	for in, want := range map[string]string{
		"<A>Ramésh Kumar</A>":          "<A>Ram&#233;sh Kumar</A>",
		"<A>Ñandú Traders</A>":         "<A>&#209;and&#250; Traders</A>",
		"<A>Rame\u0301sh</A>":          "<A>Rame&#769;sh</A>", // NFD stays NFD: Tally's own spelling, never NFC on output
		"<A>Party 🙂</A>":               "<A>Party &#128578;</A>",
		"<A>Nbsp\u00a0Co</A>":          "<A>Nbsp&#160;Co</A>",
		"<A>D\xffcor</A>":              "<A>D&#65533;cor</A>",
		`<A N="Décor &amp; Co.">x</A>`: `<A N="D&#233;cor &amp; Co.">x</A>`,
	} {
		if got := tallyASCII(in); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
		b, ct := tallyBody(in, false)
		if string(b) != want || ct != "text/xml;charset=utf-8" {
			t.Errorf("tallyBody(%q): %q %q", in, b, ct)
		}
	}
	plain := `<ENVELOPE><A>Plain &amp; ASCII ~</A></ENVELOPE>`
	if b, _ := tallyBody(plain, false); string(b) != plain {
		t.Fatal("an ASCII body is not sent byte for byte")
	}
	// a standard XML reader gives back exactly the name as written
	if got := nt(xmlDoc(tallyASCII("<X><N>Ramésh Kumar &amp; Décor</N></X>")).All("X")[0], "N"); got != "Ramésh Kumar & Décor" {
		t.Fatalf("read back: %q", got)
	}
}

// the payroll voucher (bridge-go/payrollimport.go's pin, unchanged) naming an employee, a pay head and the payable ledger
// with special letters: allowed as FinCom builds it, and what reaches Tally is ASCII with each letter as &#N;
func TestR2524PayrollSpecialLetters(t *testing.T) {
	x := payrollFixture(t)
	x = strings.Replace(x, "<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Ramésh Kumar</EMPLOYEENAME>", 1)
	x = strings.Replace(x, "<EMPLOYEENAME>Asha Verma</EMPLOYEENAME>", "<EMPLOYEENAME>Ñandú Gómez</EMPLOYEENAME>", 1)
	if payrollVoucherShape(x) != "" {
		t.Fatalf("the payroll voucher with special letters: %s", payrollVoucherShape(x))
	}
	env := payrollEnv(x)
	if err := checkAllowed(env); err != nil || tallyRequestID(env) != payrollImportID {
		t.Fatalf("refused: %v (%s)", err, tallyRequestID(env))
	}
	b, _ := tallyBody(env, false)
	body := string(b)
	for i := 0; i < len(body); i++ {
		if body[i] > 0x7e {
			t.Fatalf("a byte above 0x7E reaches Tally at %d: %q", i, body[max(0, i-20):min(len(body), i+20)])
		}
	}
	if !strings.Contains(body, "<EMPLOYEENAME>Ram&#233;sh Kumar</EMPLOYEENAME>") || !strings.Contains(body, "<EMPLOYEENAME>&#209;and&#250; G&#243;mez</EMPLOYEENAME>") {
		t.Fatal("the employees' names are not sent as references")
	}
	// end to end through the posting: the stand Tally receives the references and keeps the names as spelt
	f := newStandTally(t)
	standBridge(t, f, "")
	oldDaysOn()
	r := postOne(t, "pr1", x)
	f.mu.Lock()
	var imp string
	for i, id := range f.reqs {
		if id == "Import" {
			imp = f.bodies[i]
		}
	}
	f.mu.Unlock()
	if imp == "" {
		t.Fatalf("no import reached the stand: %v", r)
	}
	if !strings.Contains(imp, "Ram&#233;sh Kumar") || strings.Contains(imp, "Ramésh") {
		t.Fatalf("the payroll import as Tally got it: %v %s", r, cut(imp, 400))
	}
}

// --- 3. company names with special letters
func TestR2524CompanyNames(t *testing.T) {
	tally := "Décor & Co."
	for _, asked := range []string{"Décor & Co.", "D&#233;cor &amp; Co.", "De\u0301cor  &  co.", " DÉCOR &amp;  CO. ", "d&#xE9;cor\u00a0& Co."} {
		if !sameCompany(asked, tally) {
			t.Errorf("%q is not %q", asked, tally)
		}
		if name, n := matchCompany(asked, []string{"Other Co", tally}); name != tally || n != 1 {
			t.Errorf("%q: matched %q (%d)", asked, name, n)
		}
	}
	if !sameCompany("ñandú traders", "Ñandú Traders") || !sameCompany("Ramésh Kumar", "RAME\u0301SH KUMAR") {
		t.Error("case and Unicode form")
	}
	for _, other := range []string{"Decor & Co.", "Décor Co.", "Décor & Co. Ltd"} {
		if sameCompany(other, tally) {
			t.Errorf("%q matched %q", other, tally)
		}
	}
	// two companies Tally lists that are one name by the rule: nothing chosen
	if _, n := matchCompany("Décor & Co.", []string{"Décor & Co.", "De\u0301cor & Co."}); n != 2 {
		t.Errorf("an ambiguous pair: %d", n)
	}
	// plain names keep their key exactly (keys kept on disk do not change)
	if companyKey("  ZZ   Test  Co ") != "zz test co" {
		t.Error("a plain name's key changed")
	}
	// what is sent to Tally is Tally's own spelling (never the key), each special letter as a reference
	f := newStandTally(t)
	f.coName = "Décor & Co."
	standBridge(t, f, "")
	oldDaysOn()
	tallyNames.Store(&[]string{"Décor & Co."})
	t.Cleanup(func() { tallyNames.Store(nil) })
	if got := tallyCo("D&#233;cor &amp;  co."); got != "Décor & Co." {
		t.Fatalf("tallyCo: %q", got)
	}
	if got := tallyCo("Some Other Co"); got != "Some Other Co" {
		t.Fatalf("tallyCo changed a name it does not know: %q", got)
	}
	open := []M{{"port": f.port, "mine": true, "ok": true, "companies": []any{M{"name": "Décor & Co.", "guid": "co-guid-1"}}}}
	port, name, err := findCompanyWith("De\u0301cor &amp; CO.", 0, []bool{false}, func(bool) []M { return open })
	if err != nil || port != f.port || name != "Décor & Co." {
		t.Fatalf("the company open in Tally, asked in another form: %d %q %v", port, name, err)
	}
	b, _ := tallyBody(importEnvelope("Vouchers", name, "<TALLYMESSAGE/>"), false)
	if !strings.Contains(string(b), "<SVCURRENTCOMPANY>D&#233;cor &amp; Co.</SVCURRENTCOMPANY>") {
		t.Fatalf("not Tally's spelling as references: %s", b)
	}
}

// --- 4. the duplicate check's fallback matches on the party
func TestR2524DupCheckParty(t *testing.T) {
	k := func(x string) vchKey { return keyOfVoucher(xmlDoc(x).All("VOUCHER")[0]) }
	td := "20261010"
	// two parties, the same amount, date and bill number: not one entry
	a, b := k(finVoucher("a1", "Ramésh Kumar", "INV-7", td, "1500.00")), k(finVoucher("b1", "Ñandú Traders", "INV-7", td, "1500.00"))
	b.tag = ""
	if sameVoucher(a, b) {
		t.Fatal("two parties with the same amount and date are one entry")
	}
	// one party, written another way in Tally (NFD, a reference, other case, two spaces): the same entry
	e := k(strings.ReplaceAll(finVoucher("zz", "RAME\u0301SH  KUMAR", "INV-7", td, "1500.00"), "TDSDesk:zz", ""))
	if !sameVoucher(a, e) {
		t.Fatalf("the same party in another spelling is not found: %+v / %+v", a.party, e.party)
	}
	e2 := k(strings.ReplaceAll(finVoucher("zz", "Ram&#233;sh Kumar", "INV-7", td, "1500.00"), "TDSDesk:zz", ""))
	if !sameVoucher(a, e2) {
		t.Fatal("the party written with a reference is not found")
	}
	// bank entries FinCom sends without PARTYLEDGERNAME, no bill number: the party is their ledgers
	bank := func(party string) string {
		return `<VOUCHER><DATE>` + td + `</DATE><ALLLEDGERENTRIES.LIST><LEDGERNAME>` + party + `</LEDGERNAME><AMOUNT>-500.00</AMOUNT></ALLLEDGERENTRIES.LIST>` +
			`<ALLLEDGERENTRIES.LIST><LEDGERNAME>Made Up Bank</LEDGERNAME><AMOUNT>500.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>`
	}
	if sameVoucher(k(bank("Décor & Co.")), k(bank("Ñandú Traders"))) {
		t.Fatal("two parties' bank entries of the same amount and date are one entry")
	}
	if !sameVoucher(k(bank("Décor &amp; Co.")), k(bank("De\u0301cor & Co."))) {
		t.Fatal("one party's bank entry, spelt another way, is not found")
	}
	// a Tally entry with a party ledger vs FinCom's without: that party among FinCom's lines
	withParty := strings.Replace(bank("Décor & Co."), "<DATE>"+td+"</DATE>", "<DATE>"+td+"</DATE><PARTYLEDGERNAME>Décor &amp; Co.</PARTYLEDGERNAME>", 1)
	if !sameVoucher(k(bank("Décor & Co.")), k(withParty)) || sameVoucher(k(bank("Ñandú Traders")), k(withParty)) {
		t.Fatal("a party ledger on one side only")
	}
	// the tag first, unchanged: the same FinCom tag is the same entry (party aside, as before in dupCheckWith)
	f := newStandTally(t)
	standBridge(t, f, "")
	oldDaysOn()
	f.mu.Lock()
	f.alter++
	f.vch = append(f.vch, &tVch{guid: "FinCom-b2", master: "901", date: td, typ: "Journal", no: "INV-7", narr: "Electricity | TDSDesk:b2", party: "Ñandú Traders", alter: f.alter,
		lines: [][2]string{{"Ñandú Traders", "1500.00"}, {"Electricity Charges", "-1500.00"}}})
	f.mu.Unlock()
	if r := dupCheck(f.port, zz, "a2", finVoucher("a2", "Ramésh Kumar", "INV-7", td, "1500.00")); r != nil {
		t.Fatalf("another party's entry of the same amount and date stopped the posting: %v", r)
	}
	if r := dupCheck(f.port, zz, "b2", finVoucher("b2", "Ñandú Traders", "INV-7", td, "1500.00")); r == nil || r["already"] != true || r["sameId"] != true {
		t.Fatalf("the tag match: %v", r)
	}
	if r := dupCheck(f.port, zz, "b3", finVoucher("b3", "N\u0303andu\u0301 Traders", "INV-7", td, "1500.00")); r == nil || r["already"] != true || r["sameId"] == true {
		t.Fatalf("the same party (another form), amount, date and bill: not found by the fallback: %v", r)
	}
}

// 1. the REMOTEID goes on this computer's record before the request goes (sendImport), through the real posting
func TestR2524RemoteIDOnRecord(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	oldDaysOn()
	x := strings.Replace(finVoucher("rid7", "Décor & Co.", "R-7", today(), "70.00"), `<VOUCHER VCHTYPE=`, `<VOUCHER REMOTEID="FinCom-rid7" VCHTYPE=`, 1)
	if r := postOne(t, "rid7", x); r["ok"] != true {
		t.Fatalf("posting: %v", r)
	}
	if e := acceptedInfo(acceptedKey("rid7", x)); e == nil || str(e["remoteId"]) != "FinCom-rid7" || e["sent"] != true {
		t.Fatalf("the record: %v", e)
	}
	if g := heldGUID(zz); g == "" || !sentRemoteIs("rid7", zz, g, "FinCom-rid7") || sentRemoteIs("rid7", zz, g, "FinCom-rid8") {
		t.Fatal("sentRemoteIs after a real posting")
	}
}

// review of 2.5.24: a company GUID held under the key before 2.5.24 is still found, and moved to the new key
func TestR2524HeldGUIDOldKey(t *testing.T) {
	standBridge(t, newStandTally(t), "")
	co := "Straße Décor Traders" // ß: the new key folds it to "ss", the old one kept it
	if companyKey(co) == companyKeyOld(co) {
		t.Fatal("the test name must have a different key under the two rules")
	}
	all := M{companyKeyOld(co): M{"name": co, "guid": "aaaa-old", "at": nowS()}}
	if err := saveFile(guidFile(), jsonText(all)); err != nil {
		t.Fatal(err)
	}
	if g := heldGUID(co); g != "aaaa-old" {
		t.Fatalf("held GUID under the old key not found: %q", g)
	}
	noteCompanyGUID(co, "bbbb-other") // another GUID: noted, never taken
	got := readObjFile(guidFile())
	if obj(got[companyKeyOld(co)]) != nil || str(obj(got[companyKey(co)])["guid"]) != "aaaa-old" || str(obj(got[companyKey(co)])["seen"]) != "bbbb-other" {
		t.Fatalf("the old entry was not moved, or the other GUID was taken: %v", got)
	}
}
