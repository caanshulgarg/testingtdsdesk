// node tests/run_tally_accents.js - a ledger name with a non-ASCII letter is refused by Tally (staging, 04-Dec-2026: a bank
// Payment, "Ledger 'PLY & DÉCOR' does not exist!", while FinCom's copy of that Tally's ledgers holds exactly that name).
// Tally reads a UTF-8 request body in its Windows code page, so "É" (C3 89) arrives as "Ã‰"; XML numeric character
// references (&#201;) are plain ASCII on the wire and Tally decodes them (it already takes FinCom's &#34; and &#39;).
// The app's own code (src/js, read by name as tests/harness.js does; app/src/lib/asstEntries.js read the same way), made-up
// ledgers only:
//   1. a bank payment, a purchase bill, a sales invoice, a payroll journal (Ask FinCom's / Daily Check's one builder) and
//      a new ledger master, each naming made-up ledgers with É, é, ü, ñ, ₹, Devanagari, an emoji, a no-break space, "&"
//      and quotes: the XML is pure ASCII, each such character is &#N;, a standard XML parser (Python's ElementTree) gives
//      back exactly Tally's own spellings (never rewritten to NFC: U+095B, U+2126 stay), and the TDSDesk tag, amounts, dates and sides are those of the same voucher with plain
//      names
//   2. FinCom's own readers of that XML (the Post preview, the posting gate, Zoho Books) read the names back
//   3. a name typed or uploaded in NFD ("E" + combining accent) is Tally's precomposed one: matched to the Tally list
//      (exactLedger, ledgerKey, Ask FinCom's ledger index) and written as Tally's spelling
//   4. the bridge (bridge-go, its own Go code through an overlay test, never changed): each voucher in its posting
//      envelope is allowed, and the body it sends Tally is that envelope byte for byte (no re-encoding); a Tally Payroll
//      voucher (bridge 2.5.18's FinComPayrollImport pin) does not take references, so its builder is left as it is
//      (skipped, said so, when Go is not on this computer)
const fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm");
const {spawnSync} = require("child_process");
const {load} = require("./harness");
const ROOT = path.join(__dirname, ".."), SRC = path.join(ROOT, "src", "js");
const ORDER = JSON.parse(fs.readFileSync(path.join(SRC, "ORDER.json"), "utf8"));
const shared = ["server/_shared/names.js", "server/_shared/gst3b.js"].map(f => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/^export .*$/m, ""));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "accents-"));
const html = path.join(TMP, "index.html");
fs.writeFileSync(html, '<script id="app-main">\n' + shared.concat(ORDER.map(f => fs.readFileSync(path.join(SRC, f), "utf8"))).join("\n") + "\n</script>");
const {ctx, x} = load(html, ["uid", "GSTIN_RE", "xesc", "r2", "num", "amt", "toTallyDate", "fmtDate", "MONTHS", "voucherXml", "vchNoFor", "remoteIdFor", "remoteIdTrial",
  "salesVoucherXml", "GST_STATES", "stateOfGstin", "fpHash", "vchTypeOf", "billVt", "salesVt", "salesAgainstOf", "bankSalaryCc", "bankVoucherXml", "OWN_BANK", "ledgerMasterXml", "customerMasterXml",
  "ledCmp", "knownLedgersCache", "knownLedgers", "ledgerKey", "exactLedger", "tallyLedgerName", "pvText", "voucherPreview", "masterPreview"]);
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// the made-up Tally company's ledgers, as FinCom's copy of them holds them (read FROM Tally: NFC)
const NB = " ";
const L = {decor: "PLY & DÉCOR", cafe: "Café Müller", senor: "Señor Ñandú Traders", rupee: "₹ Round Off", hindi: "कंपनी सामान", emoji: "Party 🙂 Emoji", nbsp: "Nbsp" + NB + "Co",
  quote: `Quote "Q" & 'A' Ltd`, jose: "José Núñez Salary A/c", nukta: "कंपनी \u095B", ohm: "\u2126 Ohm Works"};
const PLAIN = ["HDFC Bank", "TDS Payable", "Purchase 18%", "Input CGST 9%", "Input SGST 9%", "Output CGST 9%", "Output SGST 9%", "Sales 18%", "Salary"];
const LIST = Object.values(L).concat(PLAIN).map(n => ({name: n, group: /Bank/.test(n) ? "Bank Accounts" : "Sundry Creditors"}));
const nfd = s => s.normalize("NFD");
ok(nfd(L.decor) !== L.decor && nfd(L.decor).length === L.decor.length + 1, "the made-up NFD spelling differs from Tally's (\"E\" + U+0301, not U+00C9)");
// names Tally may hold exactly that NFC would rewrite (a composition exclusion, a singleton): never rewritten
ok(L.nukta.normalize("NFC") !== L.nukta && L.ohm.normalize("NFC") !== L.ohm, "the made-up U+095B (ज़) and U+2126 (ohm sign) names are not NFC, as Tally may keep them");

const b = {cid: "c1", ledgers: {list: LIST, importedAt: 1}, newLed: [], salesRef: []};
const co = {id: "c1", name: "ZZ Made Up Traders", gstin: "27AAACZ1234Z1Z5", voucherType: "Purchase", billwise: false, bankAccounts: [{id: "a1", ledger: "HDFC Bank"}], tdsLedgers: {}};
Object.assign(ctx, {Ledgers: {memo: (k, f) => f(), cid: () => "c1", list: () => LIST, ver: 1}, B: () => b, hasLedgerList: () => true, narrationFor: e => e.narr,
  SL: () => ({cfg: {voucherType: "Sales"}}), salesCmpGstin: (v, c) => c.gstin || "", salesOwnStates: () => ["27"], salesRegOf: () => ({code: "27", gstin: co.gstin}), salesLines: v => v.lines,
  bankLedgers: () => ({tds: "TDS Payable"}), bankSalesOf: () => [], bankSalesAlloc: () => [], isOwnBank: () => false, CO: () => co});
ctx.S = {bank: b, sales: {cfg: {voucherType: "Sales"}}, companies: {c1: co}};

// Ask FinCom's / Daily Check's one voucher builder (app/src/lib/asstEntries.js), read as the module it is, without its
// imports (the page's own scripts; this builder needs only the globals given here)
const asstSrc = fs.readFileSync(path.join(ROOT, "app", "src", "lib", "asstEntries.js"), "utf8").replace(/^import .*$/mg, "").replace(/^export (?=(async )?function|const|let)/mg, "")
  .replace(/^if \(typeof globalThis[^\n]*$/m, "");
const actx = {console, Math, JSON, Date, Map, Set, Array, Object, String, Number, RegExp, parseFloat, crypto: require("crypto").webcrypto,
  xesc: x.xesc, toTallyDate: x.toTallyDate, num: x.num, r2: x.r2, ledNm: ctx.ledNm, remoteIdFor: () => ""};
vm.createContext(actx);
vm.runInContext(asstSrc + "\n;globalThis.__a = {draftVoucherXml, ledgerIndex, ledKey, voucherProblems, groupsOf};", actx);
const A = actx.__a;

// --- the vouchers, each built twice: with the accented ledgers, and with the same voucher's names made plain
const plainOf = s => "Plain" + Math.abs([...String(s)].reduce((h, c) => (h * 31 + c.codePointAt(0)) | 0, 7));
const NARR = "Paid ₹5,000 to कंपनी 🙂" + NB + "for décor & \"fittings\"";
function vouchers(names, typed){
  const N = k => names[k];
  const bank = x.bankVoucherXml({id: "st1-0", fp: "fp-accents-1", date: "2026-11-20", debit: 5000, credit: 0, narr: NARR, dec: {mode: "NEFT", utr: "UTR123"}, ledger: typed ? nfd(N("decor")) : N("decor"), splits: [], tdsAtPay: 0},
    {ledger: "HDFC Bank"}, co);
  const bill = x.voucherXml({id: "bill-acc-1", narr: "Bill CM/7 from " + N("cafe") + NB + "(ü)", x: {invoiceDate: "2026-11-21", invoiceNo: "CM/7", vendorName: N("cafe")}, partyLedger: N("cafe"),
    snapshot: {lines: [{ledger: N("hindi"), side: "Dr", amt: 1000}, {ledger: "Input CGST 9%", side: "Dr", amt: 90}, {ledger: "Input SGST 9%", side: "Dr", amt: 90}, {ledger: N("rupee"), side: "Dr", amt: 0.4}, {ledger: N("nukta"), side: "Dr", amt: 1}, {ledger: N("ohm"), side: "Cr", amt: 1},
      {ledger: N("cafe"), side: "Cr", amt: 1180.4, role: "party"}]}}, co);
  const sale = x.salesVoucherXml({id: "sale-acc-1", customerLedger: N("senor"), source: "created", x: {date: "2026-11-22", number: "INV-ñ-21", customerName: N("quote"), customerGstin: "27AABCA1234A1Z5", total: 1180, noteKind: ""},
    lines: [{side: "Dr", ledger: N("senor"), amt: 1180, role: "party"}, {side: "Cr", ledger: "Sales 18%", amt: 1000}, {side: "Cr", ledger: "Output CGST 9%", amt: 90}, {side: "Cr", ledger: "Output SGST 9%", amt: 90}]}, co);
  const pay = A.draftVoucherXml({id: "dc-pay-acc-202611", type: "Journal", date: "2026-11-30", narration: "Salary for Nov 2026 – " + N("emoji"),
    lines: [{ledger: "Salary", dr: "25000", cr: ""}, {ledger: typed ? nfd(N("jose")) : N("jose"), dr: "", cr: "24800"}, {ledger: N("nbsp"), dr: "", cr: "200"}]}, co, A.groupsOf(LIST));
  const master = x.ledgerMasterXml({name: N("decor") + " Ñ", group: "Sundry Creditors"});
  return {"bank payment": bank, "purchase bill": bill, "sales invoice": sale, "payroll journal": pay, "new ledger master": master};
}
const V = vouchers(L, true);
const plainNames = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, plainOf(v)]));
// the plain build's ledgers are in the list too (so the same lines map the same way)
LIST.push(...Object.values(plainNames).map(n => ({name: n, group: "Sundry Creditors"})));
const P = vouchers(plainNames, false);
const want = {"bank payment": [L.decor, "HDFC Bank"], "purchase bill": [L.cafe, L.hindi, L.rupee, L.nukta, L.ohm], "sales invoice": [L.senor], "payroll journal": [L.jose, L.nbsp, "Salary"], "new ledger master": [L.decor + " Ñ"]};
const fields = xml => ["AMOUNT", "DATE", "ISDEEMEDPOSITIVE", "EFFECTIVEDATE", "ISOPTIONAL"].map(t => t + ":" + (xml.match(new RegExp("<" + t + ">[^<]*</" + t + ">", "g")) || []).join(",")).join("|");
const tagOf = xml => (xml.match(/TDSDesk:[A-Za-z0-9_.:-]+/) || [""])[0];
const refs = s => [...s].filter(c => c.codePointAt(0) > 0x7e).map(c => "&#" + c.codePointAt(0) + ";");

// a standard XML parser: Python's xml.etree.ElementTree (every element's text and every attribute value)
const pyIn = path.join(TMP, "in.json"), pyOut = path.join(TMP, "out.json");
fs.writeFileSync(pyIn, JSON.stringify(V));
const py = spawnSync("python3", ["-I", "-c", `
import json, sys, xml.etree.ElementTree as ET
src = json.load(open(sys.argv[1], encoding="utf-8")); out = {}
for k, x in src.items():
    try:
        r = ET.fromstring(x.encode("ascii"))
        out[k] = {"text": {e.tag: [] for e in r.iter()}, "attrs": []}
        for e in r.iter():
            out[k]["text"].setdefault(e.tag, []).append(e.text or "")
            out[k]["attrs"] += list(e.attrib.values())
    except Exception as e:
        out[k] = {"error": str(e)}
json.dump(out, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False)
`, pyIn, pyOut], {encoding: "utf8"});
const parsed = py.status === 0 ? JSON.parse(fs.readFileSync(pyOut, "utf8")) : {};
ok(py.status === 0, "Python's XML parser ran" + (py.status === 0 ? "" : ": " + py.stderr.slice(-300)));

console.log("1. the XML each builder makes");
for (const [k, xml] of Object.entries(V)){
  ok(/^[\x00-\x7e]*$/.test(xml), k + ": pure ASCII" + (/^[\x00-\x7e]*$/.test(xml) ? "" : " (not: " + JSON.stringify([...new Set(xml.match(/[^\x00-\x7e]/gu))].join("")) + ")"));
  const names = want[k].filter(n => /[^\x00-\x7e]/.test(n));
  const miss = names.flatMap(refs).filter(r => !xml.includes(r));
  ok(names.length && !miss.length, k + ": each non-ASCII character of its ledgers is a numeric reference (" + names.flatMap(refs).slice(0, 4).join(" ") + " …)" + (miss.length ? " missing " + miss.join(" ") : ""));
  const p = parsed[k] || {};
  const got = new Set([].concat((p.text || {}).LEDGERNAME || [], (p.text || {}).PARTYLEDGERNAME || [], (p.text || {}).NAME || [], p.attrs || []));
  ok(!p.error && want[k].every(n => got.has(n)), k + ": the XML parser gives back exactly the names as Tally holds them" + (p.error ? " (parse error: " + p.error + ")" : " (" + want[k].filter(n => !got.has(n)).map(n => JSON.stringify(n)).join(", ") + ")"));
  ok(fields(xml) === fields(P[k]), k + ": amounts, dates, sides and Optional as with plain names");
  if (k !== "new ledger master") ok(tagOf(xml) && tagOf(xml) === tagOf(P[k]), k + ": the TDSDesk tag unchanged (" + tagOf(xml) + ")");
}
{
  const narr = ((parsed["bank payment"] || {}).text || {}).NARRATION || [];
  ok(narr.length === 1 && narr[0].startsWith(NARR) && narr[0].endsWith("TDSDesk:" + x.fpHash("fp-accents-1")), "bank payment: the narration (₹, Devanagari, emoji, no-break space, & and quotes) reads back exactly, its tag last");
  const sale = (parsed["sales invoice"] || {}).text || {};
  ok((sale.PARTYNAME || [])[0] === L.quote && (sale.VOUCHERNUMBER || [])[0] === "INV-ñ-21", "sales invoice: the buyer's name with & and quotes, and the number INV-ñ-21, read back exactly");
  ok(/<LEDGER NAME="PLY &amp; D&#201;COR &#209;" ACTION="Create">/.test(V["new ledger master"]), "a new ledger's name as references (NAME=\"PLY &amp; D&#201;COR &#209;\")");
  ok(V["purchase bill"].includes("<LEDGERNAME>&#2325;&#2306;&#2346;&#2344;&#2368; &#2395;</LEDGERNAME>") && V["purchase bill"].includes("<LEDGERNAME>&#8486; Ohm Works</LEDGERNAME>"),
    "Tally's \"कंपनी ज़\" (U+095B) and \"Ω Ohm Works\" (U+2126) go out as &#2395; and &#8486;: code points unchanged, never NFC's &#2332;&#2364; / &#937;");
  ok(x.exactLedger(L.nukta.normalize("NFC")) === L.nukta && x.exactLedger(L.ohm.normalize("NFC")) === L.ohm, "typed in their NFC forms, they still resolve to Tally's stored spellings");
  ok(V["payroll journal"].includes("<LEDGERNAME>Nbsp&#160;Co</LEDGERNAME>"), "a no-break space in a name goes as &#160;, never as a plain space");
  ok(V["bank payment"].includes("&#128578;") && !/&#5535[67];/.test(V["bank payment"]), "an emoji is one reference of its code point (&#128578;), never two halves of a UTF-16 pair");
}

console.log("2. FinCom's own readers of that XML (the Post preview, the posting gate, Zoho Books)");
{
  const pv = x.voucherPreview(V["bank payment"]);
  ok(pv.party === L.decor && pv.lines.map(l => l.ledger).join("|") === L.decor + "|HDFC Bank" && pv.dr === 5000 && pv.cr === 5000, "the bank payment's preview: party and ledgers " + JSON.stringify(pv.lines.map(l => l.ledger)) + ", Dr = Cr = 5000");
  ok(pv.narration.startsWith(NARR.replace(NB, NB)), "its narration as written (" + JSON.stringify(pv.narration.slice(0, 30)) + "…)");
  const pb = x.voucherPreview(V["purchase bill"]), ps = x.voucherPreview(V["sales invoice"]), pj = x.voucherPreview(V["payroll journal"]);
  ok(pb.party === L.cafe && pb.lines.map(l => l.ledger).includes(L.hindi) && pb.lines.map(l => l.ledger).includes(L.rupee), "the purchase bill's preview: " + JSON.stringify([pb.party].concat(pb.lines.map(l => l.ledger))));
  ok(ps.party === L.senor && ps.number === "INV-ñ-21", "the sales invoice's preview: " + JSON.stringify([ps.party, ps.number]));
  ok(pj.lines.map(l => l.ledger).join("|") === ["Salary", L.jose, L.nbsp].join("|"), "the payroll journal's preview: " + JSON.stringify(pj.lines.map(l => l.ledger)));
  const mp = x.masterPreview(V["new ledger master"]);
  ok(mp && mp.name === L.decor + " Ñ" && mp.group === "Sundry Creditors", "the new ledger's preview: " + JSON.stringify(mp && mp.name));
  ok(x.pvText("Quote &#34;Q&#34; &amp; &#39;A&#39; &amp;#201;") === "Quote \"Q\" & 'A' &#201;", "the preview reads &#34; and &#39; as quotes, and leaves an escaped \"&amp;#201;\" as the text it is");
}

console.log("3. a name typed or uploaded in NFD is Tally's precomposed one");
{
  ok(x.exactLedger(nfd(L.decor)) === L.decor, "exactLedger(\"PLY & DÉCOR\") is Tally's \"PLY & DÉCOR\" (" + JSON.stringify(x.exactLedger(nfd(L.decor))) + ")");
  ok(x.exactLedger(nfd(L.senor).toLowerCase()) === L.senor && x.exactLedger(nfd(L.cafe).toUpperCase()) === L.cafe, "the same in another case (señor, CAFÉ MÜLLER)");
  ok(x.ledgerKey(nfd(L.decor)) === x.ledgerKey(L.decor), "ledgerKey: the same key for both spellings (" + x.ledgerKey(L.decor) + " / " + x.ledgerKey(nfd(L.decor)) + ")");
  ok(x.tallyLedgerName(nfd(L.cafe)) === L.cafe, "tallyLedgerName (what a bill or a sale writes): Tally's spelling");
  ok(V["bank payment"].includes("<PARTYLEDGERNAME>PLY &amp; D&#201;COR</PARTYLEDGERNAME>") && !V["bank payment"].includes("&#769;"), "the bank payment typed in NFD names Tally's PLY &amp; D&#201;COR, never E + &#769;");
  const idx = A.ledgerIndex(LIST);
  ok(idx.has(A.ledKey(nfd(L.jose))) && idx.get(A.ledKey(nfd(L.jose))).name === L.jose, "Ask FinCom's ledger check: \"José Núñez\" typed in NFD is the Tally ledger");
  ok(!A.voucherProblems({type: "Journal", date: "2026-11-30", lines: [{ledger: "Salary", dr: "100"}, {ledger: nfd(L.jose), cr: "100"}]}, idx, null).length, "so its voucher has no \"not a ledger in the client's Tally\" problem");
  ok(V["payroll journal"].includes("<LEDGERNAME>Jos&#233; N&#250;&#241;ez Salary A/c</LEDGERNAME>"), "and the journal names it as Tally spells it (Jos&#233; N&#250;&#241;ez)");
}

console.log("4. the bridge passes such a body through unchanged (bridge-go, its own code; never changed)");
{
  const tp = fs.readFileSync(path.join(ROOT, "app", "src", "lib", "tallyPayroll.js"), "utf8");
  ok(/export const xesc = \(s\) => String\(s == null \? "" : s\)\.replace\(\/&\/g, "&amp;"\)\.replace\(\/<\/g, "&lt;"\)\.replace\(\/>\/g, "&gt;"\)\.replace\(\/"\/g, "&quot;"\)\.replace\(\/'\/g, "&apos;"\);/.test(tp),
    "the Tally Payroll voucher's own escaping is left as it is (bridge 2.5.18-2.5.23's FinComPayrollImport pin takes the five named entities only)");
  const go = spawnSync("go", ["version"], {encoding: "utf8"});
  if (go.error || go.status !== 0) console.log("  (skipped: Go is not on this computer)");
  else {
    const cases = Object.entries(V).filter(([k]) => k !== "new ledger master").map(([k, xml]) => ({id: k, xml, kind: "voucher"})).concat([{id: "new ledger master", xml: V["new ledger master"], kind: "master"},
      {id: "payroll voucher with a reference", kind: "voucher", xml: fs.readFileSync(path.join(__dirname, "fixtures", "payroll_voucher.xml"), "utf8").replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Ravi K&#252;mar</EMPLOYEENAME>")}]);
    fs.writeFileSync(path.join(TMP, "cases.json"), JSON.stringify(cases));
    const src = `package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// written by tests/run_tally_accents.js (an overlay; never in the tree): FinCom's vouchers in the bridge's posting envelope
// (importReq.envelope), its checks (checkAllowed), and the body it sends Tally (tallyBody, UTF-8 as every bridge sends)
func TestAppAccentCases(t *testing.T) {
	dir := os.Getenv("FINCOM_ACCENT_CASES")
	b, err := os.ReadFile(filepath.Join(dir, "cases.json"))
	if err != nil {
		t.Fatal(err)
	}
	var cs []struct{ ID, XML, Kind string }
	if err := json.Unmarshal(b, &cs); err != nil {
		t.Fatal(err)
	}
	var out []M
	for _, c := range cs {
		report := "Vouchers"
		if c.Kind == "master" {
			report = "All Masters"
		}
		env := importReq{kind: c.Kind, report: report, items: []M{{"id": c.ID, "xml": c.XML}}}.envelope("ZZ Made Up Traders")
		err := checkAllowed(env)
		body, ctype := tallyBody(env, false)
		why := ""
		if err != nil {
			why = err.Error()
		}
		out = append(out, M{"id": c.ID, "allowed": err == nil, "why": why, "same": string(body) == env, "ctype": ctype, "cannot": cannotSend(c.XML), "env": env})
	}
	j, _ := json.Marshal(out)
	if err := os.WriteFile(filepath.Join(dir, "results.json"), j, 0o644); err != nil {
		t.Fatal(err)
	}
}
`;
    const bridge = path.join(ROOT, "bridge-go"), goFile = path.join(TMP, "zz_app_accents_test.go");
    fs.writeFileSync(goFile, src);
    fs.writeFileSync(path.join(TMP, "overlay.json"), JSON.stringify({Replace: {[path.join(path.resolve(bridge), "zz_app_accents_test.go")]: goFile}}));
    const r = spawnSync("go", ["test", "-count=1", "-run", "^TestAppAccentCases$", "-overlay", path.join(TMP, "overlay.json"), "."], {cwd: bridge, encoding: "utf8", env: Object.assign({}, process.env, {FINCOM_ACCENT_CASES: TMP}), timeout: 600000});
    ok(r.status === 0, "go test ran (bridge-go, the overlay only)" + (r.status === 0 ? "" : ": " + (r.stdout + r.stderr).slice(-600)));
    const res = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(TMP, "results.json"), "utf8")) : [];
    const by = new Map(res.map(g => [g.id, g]));
    cases.forEach(c => {
      const g = by.get(c.id) || {};
      if (/^payroll voucher/.test(c.id)) ok(g.allowed === false, "a Tally Payroll voucher with &#252; is refused by the bridge's payroll pin (" + String(g.why).slice(0, 80) + "): its builder keeps its own escaping");
      else ok(g.allowed === true && g.same === true && g.ctype === "text/xml;charset=utf-8" && g.cannot === "" && /^[\x00-\x7e]*$/.test(g.env || "") && (g.env || "").includes(c.xml),
        c.id + ": allowed by the bridge, and the body it sends Tally is its envelope byte for byte, ASCII, holding FinCom's XML unchanged" + (g.allowed === false ? " (refused: " + g.why + ")" : ""));
    });
  }
}
fs.rmSync(TMP, {recursive: true, force: true});
console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
