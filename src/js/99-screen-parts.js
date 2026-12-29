/* @react-lazy: begin 99-screen-parts.js (the React app loads this file with the screens that use it: build.py react_parts) */
/* Moved out of legacy.js as they were (its size budget, tests/run_legacy_room.py): the parts of the program only the
   React app's own screens call, each from a screen that imports this file first (next-speed). The file each came from is
   named above its part. next-shrink-legacy (legacy.js's headroom, tests/run_legacy_room.py): more of them the same way,
   from TDSReg, Rec, ASST, Ledgers, GSTAPI, TaxLed, LedPage, ClosedP, TCloud, Payroll, TDS and the TDS files' objects, and
   15 functions; what legacy.js itself calls stays there. */
// ---- from src/js/00-core.js
const DB_LIMIT = 5000;
// ---- from src/js/01-documents-in-the-firm-account.js
// num, r2, INR, MONTHS3, toDateObj, fmtDate: server/_shared/gst3b.js (shared with the gst-run function)
const INR0 = new Intl.NumberFormat("en-IN", {maximumFractionDigits:0});
// a negative amount reads "-₹1,234.00" (the minus before the rupee sign; colour scheme of 02-Oct-2026), shown in red by negAmounts
// a Tally narration as shown on the screen: without FinCom's matching mark (" | TDSDesk:<id>", kept in Tally so FinCom can
// find its own entries; never shown, owner's spec K1)
function shownNarr(s){ return String(s == null ? "" : s).replace(/\s*\|?\s*TDSDesk:[A-Za-z0-9]+/gi, "").trim(); }
// the plain words alone, for a message built into a sentence
function plainText(s){ const p = plainMessage(s); return p ? p.text.replace(/\.$/, "") : String(s == null ? "" : s); }
// ---- from src/js/03-transactions.js
function txnColOn(){ const f = txnF(); return Object.keys(f).some(k => Array.isArray(f[k]) ? f[k].length : f[k]); }
// the register: React (app/src/screens/Txn.jsx)
// the register as an Excel file (review item 30), the same rows and columns as the CSV, amounts as numbers
function txnTable(){
  const tab = txnTab();
  const rows = txnFiltered(tab === "bills" ? txnRowsBills() : tab === "sales" ? txnRowsSales() : txnRowsBank());
  const head = ["S. no.", "Date", "Uploaded", "Voucher", tab === "bank" ? "Reference" : "Invoice no.", tab === "sales" ? "Customer" : "Party",
    tab === "bank" ? "Withdrawal (₹)" : "Taxable (₹)", tab === "bank" ? "Deposit (₹)" : "GST (₹)", tab === "bank" ? "Amount (₹)" : "Invoice value (₹)", "In Tally", "Document"];
  const body = rows.map((r, i) => [i + 1, r.date ? fmtDate(r.date) : "", r.up ? fmtDate(r.up) : "", r.vch, r.no, r.party,
    num(tab === "bank" ? r.dr : r.taxable) || "", num(tab === "bank" ? r.cr : r.gst) || "", num(r.total) || "", r.label, r.file]);
  return {tab, head, body};
}
function txnExcel(){
  const t = txnTable();
  FC.excel("transactions-" + t.tab + "-" + new Date().toISOString().slice(0, 10), [[{bills: "Purchase", sales: "Sales", bank: "Bank"}[t.tab] || t.tab, [t.head].concat(t.body)]]);
}
// columns that can be hidden (the chooser on the Transactions page)
const TXN_COLS = [["date", "Date"], ["vch", "Voucher"], ["no", "Invoice no. / Reference"], ["party", "Party"], ["amts", "Taxable and GST / Withdrawal and deposit"], ["val", "Invoice value / Amount"], ["status", "In Tally"], ["doc", "Document"]];
// ---- from src/js/09-tds.js
Object.assign(TDS, {
  // a return FinCom may call fileable: an old form always; a form of the Act of 2025 once NEW_FORMS_VALIDATED (src/js/16)
  // marks it, else its file is a draft
  validated(kind, fy){ return !this.isNew(fy) || (typeof NEW_FORMS_VALIDATED === "object" && NEW_FORMS_VALIDATED[this.formNo(kind, fy)] === true); },
  certName(fy){ return this.isNew(fy) ? "Form 130" : "Form 16"; },
  // names only, for the return pages (redesign of 09-Oct-2026, app/src/screens/Books.jsx and TdsReturn.jsx): nothing here
  // is used by a figure or a file. From tax year 2026-27 a form is shown as the Income Tax Department's own PDFs head it,
  // "Form No. 140 (Earlier Form No. 26Q)": Form 140 (earlier 26Q); earlier years keep the old name alone
  FORM_ABOUT: {"24Q": "Salary", "26Q": "Non-salary, residents", "27Q": "Non-residents", "27EQ": "TCS"},
  // Protean's RPU and FVU 1.2 say "Tax Year" for the years of the Act of 2025
  yearWord(fy){ return this.isNew(fy) ? "Tax Year" : "Financial Year"; },
  // a section as the return pages show it: from tax year 2026-27 the new provision of section 393 with the old section
  // beside it, "393(1) Sl. 6(i) [old 194C]", taken only from the mapping FinCom already holds (RULE_DEFAULTS: ref and old);
  // a section that mapping does not cover is shown under its old number alone. Earlier years: the old number alone.
  secNew(section, fy){
    const old = String(section || ""), k = this.sec(old);
    if (!this.isNew(fy) || !k || typeof RULE_DEFAULTS === "undefined") return {old, ref: "", label: "", text: old};
    const hits = RULE_DEFAULTS.filter(r => r.old && r.ref && /^39/.test(r.ref) && this.sec(r.old) === k);
    if (!hits.length) return {old, ref: "", label: "", text: old};
    // one old section can be several entries of the table (194J: professional, technical, director): the part they share
    const refs = Array.from(new Set(hits.map(r => r.ref)));
    let ref = refs[0];
    refs.slice(1).forEach(x => { let i = 0; while (i < ref.length && ref[i] === x[i]) i++; ref = ref.slice(0, i); });
    if (refs.length > 1) ref = ref.slice(0, ref.lastIndexOf(")") + 1);
    const label = Array.from(new Set(hits.map(r => r.label))).slice(0, 3).join(" / ");
    return {old, ref, label, text: ref + " [old " + old + "]"};
  },
  // a section's plain name (t70, the owner: "section name is not there"): the words of the table FinCom holds for it
  // (RULE_DEFAULTS' label, found by the old section), for any year; "" for a section it does not cover
  secName(section){ return this.secNew(section, "2026-27").label || ""; },
  // what a section can be found by in a search: its old number and, from 2026-27, its new provision and table entry
  secFind(section, fy){ const x = this.secNew(section, fy); return [x.old, x.ref, x.label].join(" "); },
  // Tally and FinCom's PAN book disagree on a party, and no one has chosen: {tally, fincom}, else null
  panConflict(party, tally){
    const t = String(tally == null ? this.panTally(party) : tally).toUpperCase().trim(), f = this.panRec(party);
    if (!f || !f.pan || !/^[A-Z]{5}\d{4}[A-Z]$/.test(t) || t === f.pan || f.keep === t || (f.keep == null && f.was === t)) return null;
    return {tally: t, fincom: f.pan};
  },
  // review M1 of 2.4.0 part 2 (08-Oct-2026): a TDS line of Tally's entry (tally_tds_details_marked, migration 62) in words:
  // the rate and, where it is not Tally's own, why: worked out by FinCom where Tally stored 0 (the owner's decision of
  // 07-Oct-2026, option A), or none worked out where Tally marked the line exempt (review L2). Tally's own rate: the rate alone
  tallyRateWords(l){
    const has = l && l.rate != null && l.rate !== "", pct = (has ? r2(num(l.rate)) : 0) + "%";
    // round 86: exempt only with no tax booked; with tax, the rate booked (TDS / assessable)
    if (l && l.exempt && !(Math.abs(num(l.amount)) > 0.005)) return pct + " \u00b7 exempt in Tally: no rate worked out";
    if (l && l.exempt && num(l.assessable) > 0) return r2(Math.abs(num(l.amount)) / num(l.assessable) * 100) + "%";
    if (l && l.rate_worked_out) return pct + " \u00b7 rate worked out: Tally stored 0 (TDS \u00f7 assessable amount)";
    return has ? pct : "";
  },
  // those deductions, listed apart (To fix of 26Q: "file in 26QB / 26QC / 26QD on the portal")
  portalRows(){ const f = () => this.allRows().filter(r => this.portalForm(r.section)).map(r => Object.assign({}, r, {portalForm: this.portalForm(r.section)})); return typeof perRender === "function" ? perRender(this, "portalRows", f) : f(); },
  // the source of a year's Form 138 rows: "payroll", "sheet" or "books"
  salarySource(fy){
    if (typeof Payroll === "object" && Payroll.tdsRows().some(x => x.fy === fy)) return "payroll";
    if (typeof TDS24Q === "object" && TDS24Q.dedRows && TDS24Q.dedRows().some(x => x.fy === fy)) return "sheet";
    return "books";
  },
  reversals(){ this.allRows(); return this._rev || []; },
  // the due date in words, as the pages say it ("31 Jul"): from returnDue, so the screen and the late fee agree
  dueWords(fy, q, form){ const d = this.returnDue(fy, q, form || "26Q"); return num(d.slice(6, 8)) + " " + MONTHS3[num(d.slice(4, 6)) - 1]; },
  summary(fy, q, form){
    const rows = (typeof TDS_FORMS === "object" && TDS_FORMS[form] ? TDS_FORMS[form].rows() : this.rows()).filter(r => (!fy || r.fy === fy) && (!q || r.q === q));
    const bySec = {};
    rows.forEach(r => {
      const s = bySec[r.section] = bySec[r.section] || {section: r.section, count: 0, paid: 0, tds: 0, unallocated: 0, noPan: 0};
      s.count++; s.paid = r2(s.paid + r.paid); s.tds = r2(s.tds + r.tds);
      if (!r.challan) s.unallocated = r2(s.unallocated + r.tds);
      if (!r.pan) s.noPan++;
    });
    return Object.values(bySec).sort((a, b) => a.section.localeCompare(b.section));
  },
});
// ---- from src/js/11-section.js
Object.assign(GST2B, {
  dmy(s){ const p = String(s || "").split("-"); return p.length === 3 ? p[2] + p[1] + p[0] : String(s || "").replace(/\D/g, "").slice(0, 8); },
  // what to send a supplier whose invoices are not in 2B
  followUp(s){
    const co = CO();
    return "Dear " + (s.party || "Sir/Madam") + ",\n\nThe following invoices issued to " + co.name + (co.gstin ? " (GSTIN " + co.gstin + ")" : "") +
      " are in our books but do not appear in our GSTR-2B. Please report them in your GSTR-1 / IFF, or let us know if any detail differs:\n\n" +
      s.pbk.map((d, i) => (i + 1) + ". Invoice " + d.no + " dated " + GSTAmend.dmy(d.date) + ", taxable " + INR.format(d.taxable) + ", tax " + INR.format(r2(d.igst + d.cgst + d.sgst + d.cess))).join("\n") +
      "\n\nRegards";
  },
});
// ---- from src/js/16-the-26q-text-file-as-the-fvu-expects-it-.js
Object.assign(TCS27EQ, {
  // what is missing before a 27EQ can be filed
  checks(fy, q){
    const out = [];
    TDS.tcsRows().filter(r => r.fy === fy && r.q === q).forEach(r => {
      if (!r.code){ out.push({row: r, why: "No collection code for the ledger " + r.ledger + ". Choose one."}); return; }
      // the rate that applies on the collection's date (overseas tours before April 2026: 5%, or 20% above ₹10 lakh); with no
      // valid PAN the higher rate (TDS-01, 26-Dec-2026: noPanRate; for a tour before April 2026, 10% or 20%)
      const noPan = !Certs.validPan(r.pan) || Certs.inoperative(r.pan), tour = r.code === "6CO" && TDS.ymd(r.date) < "20260401";
      const want = TDS.tcsRate(r.code, r.date), alt = want == null ? [] : noPan ? (tour ? [TCS27EQ.noPanRate(r.code, r.date), 20] : [TCS27EQ.noPanRate(r.code, r.date)]) : tour ? [5, 20] : [want];
      if (want != null && r.rate != null && !alt.some(a => Math.abs(a - r.rate) < 0.05))
        out.push({row: r, why: r.party + " (" + fmtDate(tallyDate(r.date)) + "): TCS at " + r.rate + "%, but " + alt.join("% or ") + "% applies to " + r.code + " on that date" + (noPan ? " with no valid PAN (206CC)." : ".")});
    });
    return out;
  },
});
// ---- from src/js/16-the-26q-text-file-as-the-fvu-expects-it-.js
Object.assign(TDS26Q, {
  // next-challan-match (the owner, 17-Oct-2026): no deduction is left out of a file silently; next-tds-validate-short (25-Oct-
  // 2026): a deduction the file cannot carry is left out and said (TDS26Q.leftOut, src/js/92), never a refusal. A nil
  // deduction on no challan (a nil challan FinCom does not make) is counted in the file's answer (nilOut)
  // the deductee's name as the file writes it: the name corrected in FinCom (Deductees (PAN), b.panFix), else the books'
  fileName(r){ const f = (TDS.panRec ? TDS.panRec(r.party || r.employee) : ((S.books || {}).panFix || {})[r.party || r.employee]) || {}; return f.name || r.party || r.employee || ""; },
  nilOut(rows){ return (rows || []).filter(r => !r.challan && !(num(r.tds) > 0.005)).length; },
  // the file builders (build, the old forms' oldBuild / oldText and their helpers) and nrChecks: src/js/92 (TDS26QFile),
  // with the TDS screens (legacy.js's size; the TDS check of 22-Oct-2026)
  // the payment code of the Act of 2025 for a deduction or collection (new forms); "" until the table has it
  payCode(r, form){ return this.payCodeOf(r, form).code; },
  // the section code as the 26Q / 27Q file carries it (FVU 8.7's list): 194C is 94C, 194EE 4EE, 194LC 4LC; 193, 194 and 195
  // stay as they are; 196D is 96D
  code(section){
    const s = TDS.sec(section);
    if (/^19[345]$/.test(s)) return s;
    if (/^196[A-D]$/.test(s)) return s.slice(1);
    if (/^194[A-Z]{2}$/.test(s)) return "4" + s.slice(3);
    return "9" + s.replace(/^19/, "");
  },
  // a deduction's code, from the one table (TDS_SEC_CODES); "" when its section is split and what was paid for is not known
  codeFor(r){
    const s = TDS.sec(r.section), t = TDS_SEC_CODES[s];
    if (!t) return this.code(r.section);
    if (t.code) return t.code;
    return (t.by && t.by[r.pay || this.payGuess(r)]) || "";
  },
  // 27Q: the deductee's details a non-resident return asks for, kept per party in S.books.nrInfo
  nrInfo(party){ return ((S.books || {}).nrInfo || {})[party] || {}; },
  nrTail(r){
    const i = this.nrInfo(r.party), t = v => String(v == null ? "" : v).replace(/[\^\r\n]/g, " ").replace(/[^\x20-\x7E]/g, "").trim();
    // rate under the Act (A) or the treaty (B); the nature of the remittance; the Form 15CA acknowledgement; the country;
    // e-mail, phone, address and tax identification number in the country of residence
    return [i.dtaa ? "B" : "A", t(i.nature).slice(0, 2), t(i.ack15ca).slice(0, 15), t(i.country).slice(0, 3), t(i.email).slice(0, 75),
      t(i.phone).slice(0, 15), t(i.address).slice(0, 150), t(i.tin).slice(0, 25)];
  },
  // 27EQ: the collectee's PAN status and whether the buyer is a non-resident
  tcsTail(r){ return [r.nonResident ? "Y" : "N", ""]; },
});
// ---- from src/js/17-24q.js
Object.assign(TDS24Q, {
  checks(fy, q){
    const a = this.annexI(fy, q), out = [];
    const noPan = a.filter(e => !/^[A-Z]{5}\d{4}[A-Z]$/.test(e.pan));
    if (noPan.length) out.push({what: "Employees without a valid PAN", n: noPan.length, how: "Tax is 20% under section 206AA without one.", who: noPan.slice(0, 4).map(e => e.name)});
    // the 24Q challans only (the TDS audit of 26-Dec-2026, TDS-05): those the quarter's salary rows are on, by their tag
    // (March's TDS paid in April too), and the quarter's challans for salary (section 192) by date
    const tagged = new Set(this.dedRows().filter(r => r.fy === fy && r.q === q && r.challan).map(r => r.challan));
    const chs = TDS.challans().filter(c => tagged.has(c.id) || (TDSCH.secNorm(c.section) === "192" && TDS.fyOf(c.date) === fy && TDS.qOf(c.date) === q));
    const paid = chs.reduce((s, c) => s + num(c.tax), 0), ded = a.reduce((s, e) => s + e.tds, 0);
    if (Math.abs(paid - ded) > 1) out.push({what: "Salary TDS deducted and the challans do not agree", n: 1,
      how: "Deducted " + INR.format(ded) + ", salary challans " + INR.format(paid) + ". Tag each salary row to its challan, or check the challans' section (192).", who: []});
    return out;
  },
});
// ---- from src/js/18-certificates-under-197-and-206aa-where-t.js
// a TDS return's pages are React (app/src/screens/TdsReturn.jsx); these work out what they show
function tdsSorted(tab, list, get){
  const s = ((S.tdsSort || {})[tab]) || {};
  if (!s.k) return list;
  return list.slice().sort((a, c) => { const x = get(a, s.k), y = get(c, s.k); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * (s.d || 1); });
}
function tdsMonths(fy, q){
  const y = num(fy.slice(0, 4)), start = {Q1: 4, Q2: 7, Q3: 10, Q4: 1}[q], yy = q === "Q4" ? y + 1 : y;
  return [0, 1, 2].map(i => String(yy) + String(start + i).padStart(2, "0"));
}
// the challans a quarter uses: deposited in it, or paying one of its deductions
function tdsQuarterChallans(fy, q, rows){
  const used = new Set(rows.map(r => r.challan).filter(Boolean));
  return TDS.challans().filter(c => (TDS.fyOf(c.date) === fy && TDS.qOf(c.date) === q) || used.has(c.id));
}
// the GST tab: React (app/src/screens/Gst.jsx); GSTR-1 and 3B are app/src/screens/gst/Returns.jsx, the input register gst/InputRegister.jsx, 2B gst/TwoB.jsx, amendments, advances and reversal gst/Workings.jsx, GSTR-9 and 9C gst/Annual.jsx, ITC follow-up gst/ItcFollow.jsx, returns filed gst/ReturnsFiled.jsx, QRMP, CMP-08 and GSTR-4 gst/Periodic.jsx; the other parts are still the old pages below
// the parts of the GST tab for the GSTIN and month chosen, following its filing type
// the From Tally tab: React (app/src/screens/books/FromTally.jsx). What it asks:
// the bridge's own view of this client's company (it asks Tally nothing), asked at most once a minute
function setupKeepFor(co){
  const ks = (S.setupKeep || {})[co.id];
  if (Bridge.on() && (!ks || Date.now() - ks.at > 60000) && !S.setupKeepBusy){
    S.setupKeepBusy = true;
    Bridge.call("/keep?company=" + encodeURIComponent(BridgeSeed.company()) + Bridge.pinQ(), null, 20000).then(j => ({at: Date.now(), st: j}), e => ({at: Date.now(), error: (e && e.message) || String(e)}))
      .then(x => { S.setupKeep = S.setupKeep || {}; S.setupKeep[co.id] = x; S.setupKeepBusy = false; render(); });
  }
  return ks;
}
// the time of the bridge's daily update from Tally (build 188: Tally is read once a day, or on Update from Tally)
function keepAtSet(v){ if (/^\d{2}:\d{2}$/.test(v)) LK.keepSet({dailyAt: v}, "Tally will be updated every day at " + v + "."); }
function gstSetYm(ym){ S.gstYm = ym; Smart.keep("gst", {ym}); S.books.reco = null; render(); }
function gstSetReg(reg){ S.gstReg = reg; S.books.reco = null; render(); }
/* ---------- Today: what needs doing, across every client ---------- */
/* ---------- Inbox: every waiting document, and uploads that matched no client ---------- */
// Today, Inbox and Clients are drawn by React (app/src/screens/Today.jsx, InboxAll.jsx, Clients.jsx)
/* ---------- Tally: the connection, and everything sent ---------- */
// Settings, TDS rates and limits and reading bills (app/src/screens/SettingsMore.jsx)
function rateSet(id, k, v){ const r = S.firm.rules[id] = S.firm.rules[id] || {}; r[k] = num(v); Store.saveFirm(); render(); }
function readingToggle(which, on){
  if (which === "askClaudeNew"){ S.askClaudeNewSupplier = on; lsSet("tdsdesk:askClaudeNew", on ? "1" : ""); }
  else { S.freeFirst = on; lsSet("tdsdesk:freeFirst", on ? "1" : "0"); }
  render();
}
// ---- from src/js/20-bank-statements.js
const BANK_LEDGER_LABELS = {charges:"Bank charges", interest:"Interest received", gstCash:"GST payment (cash ledger)", tds:"TDS payment", advanceTax:"Advance / self-assessment tax",
  pf:"PF payment", esi:"ESI payment", salary:"Salary payment", cash:"Cash withdrawal / deposit"};
// ---- from src/js/22-written-rules.js
/* ---------- the rules screen ---------- */
function ruleWhenText(r){
  const w = r.when || {}, bits = [];
  (w.text || []).forEach(c => { if (String(c.v || "").trim()) bits.push({has: "contains", not: "does not contain", starts: "starts with", is: "is"}[c.op] + " \u201c" + c.v + "\u201d"); });
  if (w.dir === "out") bits.push("money out");
  if (w.dir === "in") bits.push("money in");
  if ((w.modes || []).length) bits.push(w.modes.join("/"));
  if (w.amtMin !== "" && w.amtMin != null) bits.push("at least " + INR.format(num(w.amtMin)));
  if (w.amtMax !== "" && w.amtMax != null) bits.push("at most " + INR.format(num(w.amtMax)));
  if (w.acNo) bits.push("account ending " + String(w.acNo).slice(-4));
  if (w.account && w.account !== "any") bits.push("one bank account only");
  if (w.from || w.to) bits.push("between " + (w.from ? fmtDate(w.from) : "start") + " and " + (w.to ? fmtDate(w.to) : "end"));
  return bits.join(" \u00b7 ") || "no conditions yet";
}
function bankToggle(cb, shift){
  const b = B(); if (!b) return;
  const id = cb.dataset.bsel;
  if (shift && bankLastClicked && bankLastClicked !== id){
    const vis = bankVisibleRows().slice(0, b.limit).map(r => r.id);
    const i = vis.indexOf(bankLastClicked), j = vis.indexOf(id);
    if (i >= 0 && j >= 0){ const [lo, hi] = i < j ? [i, j] : [j, i]; vis.slice(lo, hi + 1).forEach(x => { if (cb.checked) b.sel.add(x); else b.sel.delete(x); }); }
  } else if (cb.checked) b.sel.add(id); else b.sel.delete(id);
  bankLastClicked = id;
  bankLightRefresh();
}
function bkAmt(n){ return n ? INR.format(r2(n)) : ""; }
function stmtLabel(st){
  const acc = accountFor(st);
  return (exactLedger(acc.ledger) || (st.bank + (acc.last4 ? " \u00b7\u00b7" + acc.last4 : ""))) + " \u2014 " + shortDate(st.from) + " to " + shortDate(st.to);
}
// ---- from src/js/23-column-filters.js
function applyGroup(key, ledger){
  const b = B();
  const l = exactLedger(ledger);
  if (!l){ toast(ledger ? "\u201c" + ledger + "\u201d is not a Tally ledger. Choose one from the list, or create it." : "Choose a ledger first."); return; }
  const rows = b.rows.filter(r => r.dec.key === key && ["attention", "suggested", "ready"].includes(r.state));
  if (!rows.length) return;
  setLedgerFor(rows, l, "set");
  if (b.undo) b.undo.label = rows[0].dec.name || key;
  render();
}
Object.assign(Trash, {
  // the line under a Restore item: what, when, by whom, why
  say(x){ return x.label + " \u00b7 removed " + fmtDateTime(x.at) + (x.by ? " by " + x.by : "") + (x.reason ? " \u00b7 " + x.reason : "") + (x.server ? "" : " \u00b7 kept in this browser only"); },
});
// next-fix-page-blocked (FINCOM-APP-STAGING-17: the Bank page blocked 2.8 s on a key typed in the search box): the lines are
// filtered once typing pauses (250 ms), not at every key. Each key redrew the whole page at once, every line shown, as
// many as the statement has after scrolling to its end; the box keeps what is typed itself (parts/bank/SmartBar.jsx)
function bankSearch(q){ const b = B(); b.q = q; b.sticky.clear(); later("bq", render, 250); }
// tick a line; with Shift, every line between it and the one ticked before
function bankToggleRow(id, on, shift){ bankToggle({dataset: {bsel: id}, checked: on}, shift); }
// a client's bank settings and rules (app/src/parts/BankSettings.jsx): the settings shown or not, a standard entry's
// ledger, an automation choice, and a rule changed, paused, deleted (asked first), moved or copied to other clients
// the checks over a statement (app/src/parts/BankChecks.jsx): show only some lines, tick an entry to delete from Tally
function bankFocusGo(title, ids, note){ bankFocus(title, [].concat(ids || []), note || ""); render(); window.scrollTo({top: 0, behavior: "smooth"}); }
function reconPick(i, on){ if (!S.recon) return; if (on) S.recon.pick.add(i); else S.recon.pick.delete(i); render(); }
function bankSettingsShow(on){ B().showSettings = on; render(); }
function bankStdLedger(k, v){ const b = B(), co = CO(); co.bankLedgerNames = co.bankLedgerNames || {}; co.bankLedgerNames[k] = v; Store.saveCompany(co); suggestAll(b.rows, true); saveBank({rows: true}); render(); }
// bank entries as Optional ticked on purpose: when (bankOptionalAt; src/js/27 clientOptKeep)
function bankOptSet(k, on){
  // (lib/mlShow.js) FinCom filling in lines by itself is the firm's owner's choice alone; so is it fixing GST mistakes by
  // itself (gstAutofix: app/src/screens/gst/BulkFix.jsx)
  if ((k === "mlAutofill" || k === "gstAutofix") && !(S.account && S.account.me && S.account.me.role === "owner")){ toast("Only the firm\u2019s owner can change this."); render(); return; }
  const co = CO(); co[k] = on; if (k === "bankOptional") co.bankOptionalAt = optStamp(co.bankOptionalAt); Store.saveCompany(co); render(); }
// a figure typed into GSTR-3B (4(B)(2), 4(D)(1)), from app/src/screens/gst/Returns.jsx: what = "rev2.igst", …; kept for the GSTIN and month
function gst3bSet(what, val){
  const b = S.books, k = (S.gstReg || "") + "|" + S.gstYm, [grp, hd] = what.split(".");
  b.gst3b = Object.assign({}, b.gst3b); b.gst3b[k] = Object.assign({}, b.gst3b[k]); b.gst3b[k][grp] = Object.assign({}, b.gst3b[k][grp], {[hd]: val === "" ? "" : num(val)});
  saveBooks(); render();
}
// amendments (app/src/screens/gst/Workings.jsx): how an earlier month's document is reported now, and a filed copy
// marked as never filed
function amendSetAct(id, act){ const b = S.books; b.amendFix = Object.assign({}, b.amendFix, {[id]: act}); saveBooks(); render(); }
function filedSetNotFiled(key, on){ const f = (S.books.filed || {})[key]; if (f){ f.notFiled = !!on; saveBooks(); render(); } }
// rule 43: a capital good's name, date put to use, credit, use, registration, date sold
function assetSet(id, k, v){ const a = (S.books.assets || []).find(x => x.id === id); if (a){ a[k] = /^(igst|cgst|sgst|cess)$/.test(k) ? r2(num(v)) : v; saveBooks(); render(); } }
function assetRemove(id){ S.books.assets = (S.books.assets || []).filter(a => a.id !== id); saveBooks(); render(); }
// the Audit tab (app/src/screens/books/Audit.jsx): the period, how often it runs by itself, and a finding's status
// or note (kept with the books)
// Financial statements (app/src/screens/books/FinStatements.jsx, its Details): the format (a format chosen by hand stays
// chosen; otherwise it follows the client's entity type, FS.cfg), the year, the stock typed when Tally does not keep it
function fsKindSet(v){ const b = S.books; b.fs = Object.assign({}, FS.cfg(b), {kind: v, kindSet: true}); S.fsRun = null; saveBooks(); render(); }
function fsFyGo(v){ S.fsFy = v; S.fsRun = null; render(); }
function fsStockSet(which, v){ const b = S.books, c = FS.cfg(b); c.stock = Object.assign({}, c.stock, {[which]: v === "" ? "" : num(v)}); b.fs = c; saveBooks(); }
// MIS (app/src/screens/books/Mis.jsx): its period and quick picks, the tab, how often it runs by itself, a supplier
// marked MSME (the run is worked out again), a month of the budget
// the period chosen is kept for the client in this browser (smart moves round 1)
function misRangeSet(key, v){ const x = misRangeQuick("ytd", S.books); S.misRange = Object.assign({from: Audit.iso(x.from), to: Audit.iso(x.to)}, S.misRange, {[key]: v}); Smart.keep("mis", S.misRange); render(); }
function misQuickGo(k){ const x = misRangeQuick(k, S.books); S.misRange = {from: Audit.iso(x.from), to: Audit.iso(x.to)}; Smart.keep("mis", S.misRange); render(); }
// (the run on its own looked at again with the new setting: MIS.maybeRun, next-fix-mis-rework)
function misFreqSet(v){ const b = S.books; b.misCfg = Object.assign({}, b.misCfg, {freq: v}); saveBooks(); MIS.maybeRun(); render(); }
function misBudSet(h2, mm, v){ const b = S.books, fy = Audit.fyStart(mm + "01").slice(0, 4); b.budget = b.budget || {}; b.budget[fy] = b.budget[fy] || {}; b.budget[fy][h2] = Object.assign({}, b.budget[fy][h2], {[mm]: v === "" ? "" : num(v)}); saveBooks(); render(); }
function auditRangeSet(key, v){ const dr = Audit.defaultRange(S.books); S.auditRange = Object.assign({from: Audit.iso(dr.from), to: Audit.iso(dr.to)}, S.auditRange, {[key]: v}); }
function auditFreqSet(v){ const b = S.books; b.auditCfg = Object.assign({}, b.auditCfg, {freq: v}); saveBooks(); render(); }
function auditFindingSet(id, key, v){
  const au = S.books.audit = S.books.audit || {st: {}};
  au.st = au.st || {}; const cur = Object.assign({s: "open"}, au.st[id]);
  if (key === "s") cur.s = v; else cur.note = v;
  cur.at = new Date().toISOString(); au.st[id] = cur; if (typeof Audit === "object" && Audit.quietSave) Audit.quietSave(); else saveBooks(); render();
}
// related parties: a ledger added (from the list or a guess), its relation, removed
function relAdd(name){ const b = S.books; if (!(b.auditRel || []).some(x => x.name === name)) b.auditRel = (b.auditRel || []).concat([{name, relation: ""}]); saveBooks(); render(); }
function relSet(name, relation){ const x = (S.books.auditRel || []).find(z => z.name === name); if (x){ x.relation = relation; saveBooks(); render(); } }
function relRemove(name){ const b = S.books; b.auditRel = (b.auditRel || []).filter(x => x.name !== name); saveBooks(); render(); }
// Send again (Books > From Tally): the file this page still holds (or this browser's own copy of it); else it is chosen again
async function tallySendAgain(i){
  const b = S.books, p = b && ((b.meta || {}).parts || [])[i];
  if (!p) return;
  const cid = b.cid || S.coId, k = p.wait || ("tcup:" + cid + ":" + p.from + "-" + p.to);
  if (!TCloudUp.on()){ toast("Sign in to the firm account first: then Send again."); return; }
  if (TCloudUp.live.has(k)){ toast((p.file || "This day book") + " is being sent now."); return; }
  let x = null; try { x = await IDBStore.get(k); } catch (e){}
  const f = TCloudUp.files[k] || (x && x.blob);
  if (!f){
    p.cloud = "not sent: this page no longer holds " + (p.file || "the file") + " (it was reloaded); choose it again";
    p.again = false; render();
    toast("Choose " + (p.file || "the Day Book") + " again: this page no longer holds it.");
    tallyPickFor(tallyDate(p.from), tallyDate(p.to));
    return;
  }
  const who = (x && x.who) || {client: cid, company: BridgeSeed.company()};
  TCloudUp.keep(cid, f, {from: p.from, to: p.to});
  const held = !(x && x.blob) && f.size <= DayCut.PIECE ? TCloudUp.hold(cid, f, {from: p.from, to: p.to}, who).catch(() => {}) : null;
  p.wait = k; b.busy = "Sending " + (p.file || "the day book") + " to FinCom’s cloud…"; render();
  await tallyCloudSend(b, p, f, k, who, m => { b.busy = m; softRender(); }, held);
  b.busy = ""; await saveBooks(null, b); render();
}
// the trial balance asked about on the page: as opening balances, or to check the books against
async function tbAskUse(how){
  const a = S.tbAsk; if (!a || a.cid !== S.coId) return;
  const on = String(a.on || "").replace(/-/g, "");
  const r = how === "open" ? await bringTbFile(a.f, on, {toast: false}) : await checkTbFile(a.f, on, {toast: false});
  if (r.refused && /date/.test(r.refused) && !/^\d{8}$/.test(on)){ toast(r.refused); return; }
  S.tbAsk = null;
  S.tallyUp = {cid: S.coId, at: Date.now(), busy: false, lines: [{kind: "tb", name: a.name, ok: !r.refused, text: r.refused ? "The trial balance was not taken: " + r.refused : r.text}]};
  render();
}
// a day (or the dates between two files) that needs its Day Book: the one file box, for those dates only (yyyy-mm-dd)
function tallyPickFor(from, to){ S.dbFrom = from || ""; S.dbTo = to || from || ""; render(); const i = document.getElementById("tallyIn"); if (i){ i.value = ""; i.click(); } }
function colChips(t){
  const chips = [];
  const money = v => INR.format(num(v));
  const rng = (a, b2) => a && b2 ? money(a) + "\u2013" + money(b2) : a ? "\u2265 " + money(a) : "\u2264 " + money(b2);
  const d = v => fmtDate(v);
  if (t === "bank"){ const b = B(), f = b.f || {};
    if (b.from || b.to) chips.push(["date", "Date " + (b.from && b.to ? d(b.from) + " \u2013 " + d(b.to) : b.from ? "from " + d(b.from) : "to " + d(b.to))]);
    if (f.narr) chips.push(["narr", "Particulars " + (f.narrNot ? "does not have" : "has") + " \u201c" + f.narr + "\u201d"]);
    if (f.modes && f.modes.length) chips.push(["narr", "Mode: " + f.modes.map(m => MODE_NAMES[m] || m).join(", ")]);
    if (f.wmin || f.wmax) chips.push(["wd", "Withdrawal " + rng(f.wmin, f.wmax)]);
    if (f.dmin || f.dmax) chips.push(["dep", "Deposit " + rng(f.dmin, f.dmax)]);
    if (f.led) chips.push(["led", f.led === "none" ? "No ledger yet" : "Ledger chosen"]);
    if (f.leds && f.leds.length) chips.push(["led", "Ledger: " + f.leds.slice(0, 2).join(", ") + (f.leds.length > 2 ? " +" + (f.leds.length - 2) : "")]);
  } else if (t === "txn"){ const f = txnF();
    if (f.from || f.to) chips.push(["date", "Date " + (f.from && f.to ? d(f.from) + " \u2013 " + d(f.to) : f.from ? "from " + d(f.from) : "to " + d(f.to))]);
    if (f.vchs && f.vchs.length) chips.push(["vch", "Voucher: " + f.vchs.join(", ")]);
    if (f.no) chips.push(["no", "Number has \u201c" + f.no + "\u201d"]);
    if (f.party) chips.push(["party", "Party has \u201c" + f.party + "\u201d"]);
    if (f.parties && f.parties.length) chips.push(["party", "Party: " + f.parties.slice(0, 2).join(", ") + (f.parties.length > 2 ? " +" + (f.parties.length - 2) : "")]);
    if (f.min || f.max) chips.push(["val", "Amount " + rng(f.min, f.max)]);
    if (f.states && f.states.length) chips.push(["status", f.states.join(", ")]);
    if (f.doc) chips.push(["doc", f.doc === "yes" ? "Document attached" : "No document"]);
  } else if (t === "sales"){ const f = (SL() || {}).f || {};
    if (f.from || f.to) chips.push(["date", "Date " + (f.from && f.to ? d(f.from) + " \u2013 " + d(f.to) : f.from ? "from " + d(f.from) : "to " + d(f.to))]);
    if (f.no) chips.push(["no", "Invoice has \u201c" + f.no + "\u201d"]);
    if (f.cust) chips.push(["cust", "Customer has \u201c" + f.cust + "\u201d"]);
    if (f.custs && f.custs.length) chips.push(["cust", "Customer: " + f.custs.slice(0, 2).join(", ") + (f.custs.length > 2 ? " +" + (f.custs.length - 2) : "")]);
    if (f.min || f.max) chips.push(["val", "Total " + rng(f.min, f.max)]);
    if (f.leds && f.leds.length) chips.push(["led", "Ledger: " + f.leds.slice(0, 2).join(", ")]);
  } else { const f = S.revF || {}, lab = Object.fromEntries(rules().map(r => [r.id, r.id === "none" ? "No TDS" : r.label]));
    if (f.from || f.to) chips.push(["date", "Date " + (f.from && f.to ? d(f.from) + " \u2013 " + d(f.to) : f.from ? "from " + d(f.from) : "to " + d(f.to))]);
    if (f.sup) chips.push(["sup", "Supplier has \u201c" + f.sup + "\u201d"]);
    if (f.sups && f.sups.length) chips.push(["sup", "Supplier: " + f.sups.slice(0, 2).join(", ") + (f.sups.length > 2 ? " +" + (f.sups.length - 2) : "")]);
    if (f.no) chips.push(["no", "Bill no. has \u201c" + f.no + "\u201d"]);
    if (f.min || f.max) chips.push(["val", "Value " + rng(f.min, f.max)]);
    if (f.natures && f.natures.length) chips.push(["nature", "Type: " + f.natures.map(n => lab[n] || n).join(", ")]);
    if (f.tds) chips.push(["tds", f.tds === "yes" ? "TDS booked" : "No TDS"]);
    if (f.look) chips.push(["look", f.look === "yes" ? "Check" : "Ready to approve"]);
  }
  return chips;
}
// ---- from src/js/24-tally-bridge.js
/* ---------- settings ---------- */
// the Tally Bridge settings (app/src/screens/Tally.jsx): an address, key or following typed; a Tally company linked to a
// client; one Tally chosen (a port) or back to automatic
function bridgeSet(k, v){ Bridge.setCfg({[k]: typeof v === "string" ? v.trim() : v}); if (k !== "follow"){ Bridge.lastOpenKey = null; startBridgePolling(); } render(); }
function bridgePin(port){
  port = num(port); Bridge.setCfg({port: port || 0}); Bridge.lastOpenKey = null;
  if (S.bank){ S.bank.syncedAt = {}; S.bank.ledgers.importedAt = ""; }
  Bridge.refresh().then(() => { toast(port ? "FinCom now uses only the Tally on port " + port + "." : "FinCom picks your Tally automatically."); bridgeTick(false); render(); });
}
// ---- from src/js/25-sales.js
// the states in code order (01 … 38, then 96, 97): an object's number-like keys ("10") come before "01" in JavaScript
function gstStateList(){ return Object.keys(GST_STATES).sort((a, b) => num(a) - num(b)).map(c => [c, GST_STATES[c]]); }
// From 22-09-2025 (GST rate rationalisation) most goods and services moved from 12% to 5% and from 28% to 18%;
// 12% and 28% remain only for a few items. Kept in the list, with a warning on later invoices (review item 10).
const GST_RATE_CHANGE = "2025-09-22";
// next-tax-use: with the live rules (TaxRates, app/src/lib/taxRates.js) on the invoice's date: the HSN/SAC's one rate that
// day when the item has another (none said where the rate depends on the item), no 12% / 28% warning where it is the
// HSN's own rate (bricks 12%), and a rate not in force that day (28% after 31-01-2026, 40% before 22-09-2025)
function salesRateWarnings(x){
  const out = [], TR = typeof TaxRates === "object" ? TaxRates : null;
  if (!x || !x.date) return out;
  const slabs = TR ? TR.gstSlabsOn(x.date) : null;
  (x.items || []).forEach((it, i) => {
    const r = num(it.gstRate), head = "Item " + (i + 1) + (it.hsn ? " (HSN/SAC " + it.hsn + ")" : "") + ": ";
    if (!(String(it.desc || "").trim() || num(it.rate))) return;
    const live = TR && it.hsn ? TR.hsnRateWarning(it.hsn, r, x.date) : "", own = TR && it.hsn && (TR.gstRateFor(it.hsn, x.date) || {}).rate === r;
    if (live) out.push(head + live);
    else if (x.date >= GST_RATE_CHANGE && (r === 12 || r === 28) && !own)
      out.push(head + r + "% applies after 22-09-2025 only to a few items; most moved to " + (r === 12 ? "5%" : "18%") + ". Check the rate for this HSN/SAC.");
    else if (slabs && !own && !slabs.includes(r)) out.push(head + r + "% is not a GST rate in force on " + fmtDate(x.date) + ".");
  });
  return out;
}
const SALES_UNITS = ["Nos", "Pcs", "Kg", "Gm", "Ltr", "Mtr", "Sq Ft", "Box", "Set", "Hrs", "Days", "Month", "Job"];
// output tax ledgers (optionally rate-wise, e.g. "Output CGST 9%" or "Output IGST 18"); v: the invoice, for the state of
// the client's own registration it is issued from (next-fix-igst-pick, 16-Nov-2026: taxLedgerPick, below)
function taxLedgerFor(kind, rate, v){ return taxLedgerPick(kind, rate, v).ledger; }
// the person's answer when the books use several sales types: kept for the client
function salesVtAnswer(t){ const s = SL(); if (!s || !t) return; s.cfg.voucherType = t; s.cfg.vtBy = "asked"; s.cfg.vtFrom = "books"; delete s.cfg.vtNotice; s.vtAsk = null; saveSales({cfg: true}); s.list.forEach(v => mapInvoice(v)); render(); }
// the notice of a type learnt from the books, shown until the person closes it or presses Change
function salesVtNoticeDone(open){ const s = SL(); if (!s) return; if (s.cfg.vtNotice) s.cfg.vtNotice.seen = new Date().toISOString(); if (open) s.showSettings = true; saveSales({cfg: true}); render(); }
// ---- from src/js/26-sales-from-a-marketplace.js
function salesSearch(q){ const s = SL(); s.q = q; s.sticky.clear(); FinComReact.redraw(); later("sq", render, 250); }
function salesToggle(id, on, shift){
  const s = SL();
  if (shift && salesLastClicked){ const vis = salesVisible().map(v => v.id); const i = vis.indexOf(salesLastClicked), j = vis.indexOf(id); if (i >= 0 && j >= 0) vis.slice(Math.min(i, j), Math.max(i, j) + 1).forEach(x => on ? s.sel.add(x) : s.sel.delete(x)); }
  else if (on) s.sel.add(id); else s.sel.delete(id);
  salesLastClicked = id; salesLightRefresh();
}
// an invoice's customer ledger; false when it is not a Tally ledger (the box goes back)
function salesSetCust(id, val){
  const s = SL(), v = inv(id); if (!v) return true;
  val = String(val || "").trim();
  if (!val){ v.customerLedger = ""; v.userLedger = false; salesPartyFill(v); mapInvoice(v); saveSales(); render(); return true; }
  if (!exactLedger(val)){ toast("“" + val + "” is not a Tally ledger. Choose one from the list, or create it."); return false; }
  if (s.sel.has(v.id) && s.sel.size > 1){ salesBulk("ledger", exactLedger(val)); return true; }
  if (setCustomerLedger(v, val)) render();
  return true;
}
// the invoice being created
function draftSet(k, val){
  const s = SL(), x = s.draft.x;
  x[k] = k === "dueDays" ? num(val) : k === "customerGstin" ? String(val).trim().toUpperCase() : val;
  if (k === "customerGstin" && gstinValid(x.customerGstin)) x.pos = stateOfGstin(x.customerGstin);
  if (k === "date" && !s.draft.editId){ const nn = nextInvoiceNumber(x.date); if (normInvNo(x.number) !== normInvNo(nn.number) && /\{FY\}/.test(s.cfg.series)){ x.number = nn.number; s.draft.seriesN = nn.n; } }
  recalcDraft(); render();
}
function draftItemRemove(i){ const s = SL(); s.draft.x.items.splice(i, 1); if (!s.draft.x.items.length) s.draft.x.items.push(blankItem()); recalcDraft(); render(); }
// the customer of the invoice being created; false when it is not a Tally ledger
function draftCust(val){
  const s = SL(); val = String(val || "").trim();
  if (!val){ s.draft.customerLedger = ""; render(); return true; }
  const l = exactLedger(val);
  if (!l){ toast("“" + val + "” is not a Tally ledger. Choose one, or create it from the list."); return false; }
  applyDraftCustomer(l); return true;
}
function salesCfgCheck(k, on){ const s = SL(); s.cfg[k] = on; saveSales({cfg: true}); s.list.forEach(v => mapInvoice(v)); render(); }
// ---- from src/js/27-firm-account.js
/* ---------- plan, balance and charging ---------- */
const MODULE_ICON = {bills: "\u{1F9FE}", bank: "\u{1F3E6}", sales: "\u{1F4C4}", claude: "\u2728", vision: "\u{1F441}", tally: "\u{1F4D2}", cloud: "\u2601", clients: "\u{1F465}"};
function moduleIncluded(code){
  const inc = S.account && S.account.firm && S.account.firm.plan && S.account.firm.plan.includes;
  return !!(inc && inc[code]);
}
// an approved bill, not yet in Tally, back to To review (staying on the page it was sent back from)
function billBack(id){ const e = D().entries[id]; if (e){ const keep = S.tab; undoApproval(e); S.tab = keep; render(); } }
// a ledger Tally does not have, in the bills waiting to be posted: use the Tally ledger chosen instead
function billFixPick(old, role, to){
  if (!to){ toast("Choose the Tally ledger first."); return; }
  const n = replaceLedgerInWaiting(S.coId, old, to, role);
  toast("\u201c" + to + "\u201d used in " + n + " bill" + (n === 1 ? "" : "s") + " and saved for future bills.");
  refreshStats(S.coId); render();
}
// open a kind of document (bills, bank, sales) at a step; the step the client is on when none is given
function goDocType(type, step){
  step = step || curStep();
  if (type === "bank" && (!S.bank || S.bank.cid !== S.coId)) loadBank(S.coId).then(() => { if (S.pendingBankFilter && S.bank){ S.bank.filter = S.pendingBankFilter; S.pendingBankFilter = null; } render(); });
  goStep(step === "post" && type === "sales" ? "review" : step, type);
}
function txnGo(kind, id){
  if (kind === "bill"){ const e = D().entries[id]; if (e){ S.tab = "invoices"; S.filter = e.status === "duplicate" ? "duplicate" : e.status; S.reviewTable = e.status === "draft"; S.selected = id; S.drawerOpen = e.status === "draft"; render(); window.scrollTo(0, 0); } return; }
  if (kind === "sale"){ S.tab = "sales"; if (SL()) SL().openId = id; render(); window.scrollTo(0, 0); return; }
  S.tab = "bank"; if (S.bank){ S.bank.filter = "all"; S.bank.sticky.add(id); } render(); window.scrollTo(0, 0);
}
// 2B reconciliation (app/src/screens/gst/TwoB.jsx): its tab, span, filters, and what the user settles about a document
// 27Q: a non-resident deductee's details for the file; 27EQ: a TCS ledger's collection code
function tdsNrSet(party, k, v){ const b = S.books; b.nrInfo = Object.assign({}, b.nrInfo); b.nrInfo[party] = Object.assign({}, b.nrInfo[party], {[k]: typeof v === "string" ? v.trim() : v}); saveBooks(); render(); }
function tdsTcsCode(ledger, code){ const b = S.books; b.tcsCodes = Object.assign({}, b.tcsCodes, {[ledger]: code}); saveBooks(); render(); }
function tdsFilter(tab, key, val, typed){ S.tdsFl = Object.assign({}, S.tdsFl, {[tab]: Object.assign({}, (S.tdsFl || {})[tab], {[key]: val})}); if (typed){ FinComReact.redraw(); later("tdsf", render, 250); } else render(); }
// one row opened under a table (a challan's deductions, a deductee's, an employee's months); a second click closes it
function tdsToggle(which, key){ S[which] = S[which] === key ? "" : key; render(); }
// a challan taken out (tds-layout): a soft delete with its reason, the one dialog; TDSReg.canDelete says when it cannot be
// (read from Tally, or anything allocated to it); Undo brings it back
async function challanDelete(id){
  const c = TDS.challans().find(z => z.id === id), no = TDSReg.canDelete(c);
  if (no){ toast(no); return false; }
  const ok = await askConfirm({title: "Delete challan " + TDSCH.label(c) + "?", ok: "Delete", danger: true,
    body: "It leaves the register; the register keeps it, with your reason, under Deleted.<br><label>Why <input type=\"text\" id=\"chDelWhy\" style=\"width:100%\"></label>",
    read: () => (document.getElementById("chDelWhy") || {}).value || "", validate: (v) => String(v || "").trim().length < 3 ? "Say why the challan is deleted." : ""});
  if (!ok || !ok.ok) return false;
  const r = TDSReg.deleteHand(id, ok.data);
  if (r.ok) toast("Challan " + TDSCH.label(c) + " deleted.", {actions: [{label: "Undo", run: () => { TDSReg.restore(id); render(); }}]}); else toast(r.why);
  render(); return r.ok;
}
function certAdd(c){
  const party = String(c.party || "").trim();
  if (!party){ toast("Name the deductee as it appears in Tally."); return false; }
  S.books.certs = (S.books.certs || []).concat([{id: uid("ct"), party, pan: String(c.pan || "").toUpperCase().trim(), section: String(c.section || "").toUpperCase().trim(),
    certNo: String(c.certNo || "").trim(), rate: num(c.rate), from: c.from || "", to: c.to || "", limit: num(c.limit)}]);
  saveBooks(); toast("Certificate added."); render(); return true;
}
function certDelete(id){ S.books.certs = (S.books.certs || []).filter(c => c.id !== id); saveBooks(); render(); }
function gstViewGo(v){ S.gstView = v; render(); }
function acctPerson(what, email){
  // a reset link by email: they choose the new password; "makepw" is the fallback where email is not set up
  if (what === "reset") Cloud.fn("admin", {action: "send_reset", email, redirect: appUrl()}).then(r => { S.newPerson = null; toast(r.note || "Reset link sent."); render(); },
    e => toast(adminNotYet(e) ? "Reset links by email start once the firm account\u2019s update is done. For now, use \u201cMake a password\u201d." : e.message));
  else if (what === "makepw") Cloud.fn("admin", {action: "reset_password", email}).then(r => { S.newPerson = {email: r.email, password: r.password}; toast("New password made."); render(); }, e => toast(e.message));
  else if (what === "unlock") Cloud.fn("admin", {action: "unlock", email}).then(r => toast(r.note || "Unlocked."),
    e => toast(adminNotYet(e) ? "The lockout starts once the firm account\u2019s update is done: nobody is locked out until then." : e.message));
  else if (what === "mfa") askConfirm({title: "Reset two-step sign-in for " + email + "?", ok: "Reset", body: '<p class="note">Their authenticator entry is removed. At the next sign-in they set it up again with their phone. Do this only when you are sure it is them asking.</p>'})
    .then(a => { if (a) Cloud.fn("admin", {action: "reset_two_step", email}).then(() => toast("Two-step sign-in reset for " + email + "."), e => toast(e.message)); });
  else Cloud.fn("admin", {action: "set_person", email, active: what === "on"}).then(() => { toast(what === "on" ? "Switched on." : "Switched off."); loadAccount(); }, e => toast(e.message));
}
function acctBackup(id){
  // (the firm's whole backup: the server may take long to start its answer; the answer itself is waited for while it comes)
  Cloud.api("rpc/backup_data", {method: "POST", body: {p_id: num(id)}, timeout: 180000}).then(d => {
    saveFile("tds-desk-backup-" + new Date().toISOString().slice(0, 10) + ".json", new Blob([JSON.stringify(d, null, 1)], {type: "application/json"}));
    toast("Downloaded. Keep it somewhere outside this system.");
  }, e => toast(e.message));
}
function acctDropOff(id){
  askConfirm({title: "Switch this key off?", ok: "Switch it off", body: '<p class="note">Anything using this key will no longer be able to send files in.</p>'}).then(a => {
    if (!a) return;
    Cloud.rpc("revoke_drop_key", {p_id: id}).then(() => Cloud.rpc("my_drop_keys")).then(k => { S.dropKeys = [].concat(k || []); render(); }, e => toast(e.message));
  });
}
function cloudAuto(on){ Cloud.setCfg({auto: on}); startCloudSync(); render(); }
function docsKeep(on){ S.firm.cloudDocs = on; Store.saveFirm(); toast(on ? "Documents will be kept in the firm account." : "Documents stay on this computer only."); render(); }
function docYearsSet(v){ S.firm.docYears = num(v); Store.saveFirm(); render(); }
// per payment type: the TDS ledger (kind "tds") or the default expense ledger (kind "exp")
function coSetRuleLedger(kind, ruleId, v){ const co = CO(); const m = kind === "tds" ? co.tdsLedgers : co.expenseLedgers; if (!((co.id + kind + ruleId) in SETUP_PREV)) SETUP_PREV[co.id + kind + ruleId] = m[ruleId] || ""; m[ruleId] = v; later("c" + co.id, () => Store.saveCompany(co), 600); }
// a TDS ledger of another section, or an income ledger as the expense default, is refused when the box is left
function coCommitRuleLedger(kind, ruleId){
  const co = CO(); if (!co) return;
  const m = kind === "tds" ? co.tdsLedgers : co.expenseLedgers, val = String(m[ruleId] || "").trim(), pk = co.id + kind + ruleId, prev = pk in SETUP_PREV ? SETUP_PREV[pk] : val;
  delete SETUP_PREV[pk];
  if (!val) return;
  const r = ruleOf(ruleId), listed = Ledgers.cid() === co.id && hasLedgerList();
  let msg = "";
  if (kind === "tds"){ const c = tdsLedgerCheck(co.id, val, Ledgers.sec(r.old)); if (!c.ok && (listed || c.sec)) msg = c.msg; else if (c.ok) m[ruleId] = c.name; }
  else if (listed){ const ex = exactLedger(val); if (ex && Ledgers.cls(co.id, ex) === "income") msg = "\u201c" + ex + "\u201d is an income ledger, not for purchase bills"; }
  if (msg){ m[ruleId] = prev; toast(msg + ". Not taken: " + (prev ? "\u201c" + prev + "\u201d kept." : "left empty.")); }
  Store.saveCompany(co); render();
}
function coSetBlockRule(catId, v){ const co = CO(); co.gstBlock = co.gstBlock || {}; co.gstBlock[catId] = v; Store.saveCompany(co); render(); }
function firmSetupSave(d){
  const name = String(d.name || "").trim();
  if (!name){ toast("The firm\u2019s name is needed."); return false; }
  S.firm.firmName = name.slice(0, 120); firmNameToAccount(S.firm.firmName);
  S.firm.firmAddress = String(d.address || "").trim().slice(0, 400);
  if (d.logo !== undefined) S.firm.firmLogo = d.logo || "";
  Store.saveFirm(); toast("Saved."); render();
  return true;
}
// a logo picked from the computer, kept small (a data URL of at most about 150 KB)
function firmLogoRead(file){
  return new Promise((ok, no) => {
    if (!file || !/^image\//.test(file.type)){ no(new Error("Choose a picture (PNG or JPG).")); return; }
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 320 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const out = c.toDataURL("image/png");
      out.length > 200000 ? no(new Error("The logo is too large; use a smaller picture.")) : ok(out);
    };
    img.onerror = () => no(new Error("That picture could not be read."));
    img.src = url;
  });
}
function firmSetName(v){ S.firm.firmName = v; later("firm", () => { if (typeof Drafts === "object" && Drafts.hold("firm")) return; Store.saveFirm(); firmNameToAccount(v); }, 600); const el = document.getElementById("firmLine"); if (el) el.textContent = v; }
// an owner clears a client's wrong GSTIN or PAN, with a reason (review of 02-Oct-2026): on the server through
// client_clear_ids (migration-25; a sync alone can never empty them), then here
async function coClearIds(what){
  const co = CO(), label = what.map(w => w === "gstin" ? "GSTIN " + (co.gstin || "") : "PAN " + (co.pan || "")).join(" and ");
  const ok = await askConfirm({title: "Clear the " + label + "?", ok: "Clear it", danger: true,
    body: "<p>" + esc(co.name) + " will have no " + what.map(w => w.toUpperCase()).join(" or ") + " in FinCom until one is typed again. Returns and checks that need it will say so.</p>" +
      '<label class="f" style="margin-top:12px"><span>Reason (kept with the change)</span><input type="text" id="cbxWhy" autocomplete="off" aria-label="Reason"></label>',
    read: () => ({reason: ((document.getElementById("cbxWhy") || {}).value || "").trim()}),
    validate: v => v.reason ? "" : "Give the reason."});
  if (!ok) return;
  const reason = (ok.data && ok.data.reason) || "";
  if (Cloud.on() && Cloud.st.state !== "off"){
    try { await Cloud.rpc("client_clear_ids", {p_client: co.id, p_what: what, p_reason: reason}); }
    catch (e){ const m = String((e && e.message) || e); toast(/client_clear_ids|does not exist|schema cache/i.test(m) ? "FinCom's cloud is not ready for this yet (migration-25)." : m); return; }
  }
  what.forEach(w => { co[w] = ""; });
  co.idsCleared = (co.idsCleared || []).concat([{what, reason, at: new Date().toISOString(), by: (Cloud.st && Cloud.st.email) || ""}]).slice(-20);
  Store.saveCompany(co); toast("Cleared. Type the right " + what.map(w => w.toUpperCase()).join(" and ") + " when you have it."); render();
}
// a TDS payment voucher in Tally becomes a challan, once its BSR code and serial are given, or its CIN (tds-challans:
// the CIN's own date of deposit then; the voucher's section when it pays one section only)
function challanFromBooks(vid, bsr, ser){
  const p = TDS.paymentsFromBooks().find(x => x.vid === vid); if (!p) return false;
  const k = TDSCH.cin(bsr);
  if (!k && (!String(bsr || "").trim() || !String(ser || "").trim())){ toast("Fill the BSR code and the challan serial number, or the 20-digit CIN, first."); return false; }
  const secs = (p.sections || []).filter(Boolean);
  // the TDS check of 22-Oct-2026, H3: a payment of several sections, a challan a section (whole rupees, adding up to what the
  // bank paid); the serial given goes on the largest, the others are drafts that ask for their own (Challans)
  S.books.challans = (S.books.challans || []).concat((p.parts || [{section: secs.length === 1 ? secs[0] : "", tax: p.tax}]).map((x, i) => {
    const c = {id: uid("ch"), bsr: k ? k.bsr : bsr.trim(), serial: i ? "" : k ? k.serial : ser.trim(), date: k ? k.date : p.date, tax: x.tax, interest: i ? 0 : num(p.interest), fromVoucher: p.vid,
      section: TDS.sec(x.section), minorHead: "200", from: "books", autoPlace: "pending"};
    if (i) c.draft = "serial";
    if (k && !i) c.cin = k.cin;
    if (num(p.fee) && !i) c.fee = num(p.fee);              // bridge 2.4.3 (review 243 R2): the interest and fee Tally marks on the payment
    if (num(p.others) && !i) c.others = num(p.others);
    return c; }));
  const pl = typeof TDSReg === "object" ? TDSReg.placeNew().filter(x => x.suggested) : [];
  saveBooks(); toast("Challan added from the books." + (pl.length ? " What it pays is suggested on " + pl[0].form + " " + pl[0].q + " " + pl[0].fy + ": confirm it on Challans." : "")); render(); return true;
}
// a ledger not in Tally: use a suggested one (to) or create it; the same fix goes to every bill waiting with it
function billFixLedger(role, old, to){
  const cid = S.coId;
  const apply = name => {
    const e0 = curEntry();
    if (e0 && !e0.snapshot){
      if (role === "party"){ e0.partyLedger = name; e0.partyUserSet = true; e0.partyAuto = false; e0.partyFrom = ""; }
      else if (role === "expense"){ e0.expenseLedger = name; e0.expenseUserSet = true; e0.expenseAuto = false; e0.expenseFrom = ""; }
      Store.saveEntry(cid, e0);
    }
    const n = replaceLedgerInWaiting(cid, old, name, role);
    toast("\u201c" + name + "\u201d used" + (n > 1 ? " in " + n + " bills" : "") + (["gst", "tds", "roundoff", "rcm-in", "rcm-out"].includes(role) ? ", and saved in Client setup" : "") + ".");
    refreshStats(cid); render();
  };
  if (to) apply(to);
  else openCreateLedger(old, null, null, {group: role === "party" ? "Sundry Creditors" : role === "expense" ? "Indirect Expenses" : role === "roundoff" ? "Indirect Expenses" : "Duties & Taxes", onCreated: name => apply(name)});
}
// C1 (the bulk buttons): why no bill is ready, counted from the drafts' missing lists: "No bill is ready: 2 need an invoice
// date, 1 a party ledger"
function noneReadyWords(rows){
  const counts = new Map();
  (rows || []).forEach(r => { const c = r.c || compute(r.e), seen = new Set(); (c.missing || []).forEach(m => { if (seen.has(m)) return; seen.add(m); counts.set(m, (counts.get(m) || 0) + 1); }); });
  if (!counts.size) return "";
  const art = m => /^(your |a |an |confirmation)/.test(m) ? m : /^[aeiou]/i.test(m) ? "an " + m : "a " + m;
  const parts = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([m, n], i) => n + " " + (i === 0 ? (n === 1 ? "needs " : "need ") : "") + art(m));
  return "No bill is ready: " + parts.join(", ") + ".";
}
// (a new tolerance re-matches every month: one that moves the credit of a filed 3B is asked first, with a reason)
function r2SetTol(v){
  const tol = Math.max(0, num(v)), reg = (typeof r2Reg === "function" ? r2Reg(S.books) : "") || S.gstReg || "";
  if (typeof GSTLock === "object" && !GSTLock.now(reg)){ render(); return; }
  const go = () => { const st = GST2B.state(); st.opt = Object.assign({}, st.opt, {tol}); saveBooks(); render(); };
  const w = typeof GSTLock === "object" && GSTLock.pair ? GSTLock.pair(reg, null, null, st => { st.opt = Object.assign({}, st.opt, {tol}); }) : "";
  if (!w) return go();
  GSTLock.ask(reg, GSTLock.moved || [], ["r3b"], "2B tolerance " + tol, w).then(y => { if (y) go(); else render(); });
}
function revTds(id, on){
  const e = D().entries[id]; if (!e) return;
  // one bill ticked below the limits: "Deduct anyway", recorded with who and why
  if (on && compute(e).tdsWould <= 0) return billDeductAnyway(e, true);
  if (!on && compute(e).anyway) return billDeductAnyway(e, false);
  revSet(e, on); render();
}
// only the rows the filters show (the column filters too), looked up in one Set
function revPickAll(on){ const sh = typeof listShownSet === "function" ? listShownSet("rev") : null; S.revSel = new Set(on ? revFiltered().filter(r => !sh || sh.has(r.e.id)).map(r => r.e.id) : []); render(); }
// tds-layout (14-Oct-2026): a return opened on one of its tabs (the old TDS tabs' addresses lead here: Salary, TRACES files,
// Checks), with the To fix list or the salary part chosen (S.tdsFix, S.paySub)
function tdsGoTab(fy, q, form, tab, extra){
  S.tdsFy = fy; S.tdsQ = q; S.tdsForm = form || "26Q"; S.tdsPickForm = S.tdsForm; S.tdsView = "return"; S.tdsTab = tab || ""; S.tdsOpen = ""; S.chOpen = ""; S.tdsFix = "";
  Object.assign(S, extra || {}); render(); window.scrollTo(0, 0);
}
// ---- from src/js/33-customer-ims.js
/* ================================================================== */
/* Our invoices and credit notes rejected by the customer in IMS      */
/* ================================================================== */
// The customer's IMS is theirs: nothing about their action comes to us in a file, so the rejections are marked
// here by hand, document by document, from the books' own sales. What each one does:
//  - an invoice rejected: our tax stays as reported. If the invoice is right, the customer accepts it (before their 3B)
//    or we send it again by amending it; if it is wrong, it is corrected in Tally (reported as an amendment) or cancelled
//    by a credit note.
//  - a credit note rejected: the portal adds its tax back to our liability, in the 3B of the month after the customer
//    rejected it. That add-back is put into 3.1(a) here in the same month, and taken out again if the customer later
//    accepts it (usually after we amend and send it again).
// CustIMS: the whole object is in server/_shared/gst3b.js (the GSTR-3B engine, shared with the gst-run function)
// the "Rejected by customers in IMS" card under GSTR-1: React (app/src/screens/gst/CustIms.jsx)
// a document marked as rejected by the customer, or not after all
function custImsAdd(id){ CustIMS.add(S.gstReg || "", id); S.custImsQ = ""; GSTR._carry = null; saveBooks(); render(); }
function custImsRemove(id){ delete CustIMS.store(S.gstReg || "")[id]; GSTR._carry = null; saveBooks(); render(); }
// what is kept for one: rejYm, addYm, doneYm, act, remark
function custImsSet(id, key, val){
  const s = CustIMS.store(S.gstReg || "")[id]; if (!s) return;
  s[key] = val; if (key === "act" && val === "accepted" && !s.doneYm) s.doneYm = s.addYm;
  GSTR._carry = null; saveBooks(); if (key !== "remark") render();
}
function custImsLetter(gstin){
  const reg = S.gstReg || "", c = CustIMS.customers(reg).find(z => z.gstin === gstin); if (!c) return;
  (navigator.clipboard ? navigator.clipboard.writeText(CustIMS.letter(reg, c.gstin, c.party, c.items)) : Promise.reject()).then(() => toast("Letter copied."), () => toast("Could not copy.", {sticky: false}));
}
// ---- from src/js/35-gst-filing.js
Object.assign(GSTMark, {
  set(ym, reg, k, on, arn, via){
    const r = GSTF.rec(ym, reg);
    r[k] = on || r[k] || GSTF.today();
    if (arn){ r[k + "Arn"] = arn; if (via) r[k + "Via"] = via; else delete r[k + "Via"]; }
    // (marked by this version: rule 37 reverses a bill whose day 180 falls in this period in the next one, GSTF.revOf)
    if (k === "r3b") GSTF.stamp37(r, on);
    if (k === "r3b" && !r.snap && typeof GSTR === "object"){ r.snap = GSTF.snapOf(GSTR.threeB(ym, reg)); r.snapAt = new Date().toISOString(); }
    if (k === "iff"){ delete r.iffSkip; if (typeof GSTQ === "object") GSTQ.iffSnap(ym, reg); }
    GSTR._carry = null; return r;
  },
});
function gstfJournal(){
  const ym = S.gstYm || "", reg = S.gstReg || "", J = GSTF.journal(ym, reg); if (!J.lines.length){ toast("Nothing to set off this month."); return; }
  if (!J.balanced){ toast("A ledger is missing in Tally (" + J.missing.join(", ") + "); the journal would not balance."); return; }
  const co = CO() || {}; saveFile(String(co.name || "client").replace(/[^A-Za-z0-9]+/g, "-") + "-GST-setoff-" + reg + "-" + ym + ".xml", new Blob([Audit.jeXml([{date: J.date, narr: J.narr, lines: J.lines}])], {type: "application/xml"}));
}
// the GSTR-1A file; a copy is kept so the next GSTR-1 does not report these again
function gst1aJson(){
  const ym = S.gstYm || "", reg = S.gstReg || "", r = GSTAmend.json1a(ym, reg); if (!r || !r.rows.length) return;
  const out = Object.assign({version: "GST3.2.1", hash: "hash"}, r.json);
  GSTAmend.keep1a(out); saveBooks();
  saveFile("GSTR1A_" + out.gstin + "_" + out.fp + ".json", new Blob([JSON.stringify(out)], {type: "application/json"}));
  render(); toast("GSTR-1A for " + GSTR.label(ym) + " downloaded and kept.");
}
// the kept copy removed (to keep it again from the books as they are now): the month stays filed, its date as it is. One
// filed with an ARN keeps its copy (take the date off to take the whole mark off)
// The next month's 3B carries its credit from this copy: with that one filed, asked first, and the audit trail records it
function gstfUnsnap(){
  const ym = S.gstYm || "", reg = S.gstReg || "", r = GSTF.rec(ym, reg);
  if (r.r3bArn){ toast("GSTR-3B for " + GSTR.label(ym) + " was filed with ARN " + r.r3bArn + ": its kept copy stays."); return; }
  const go = () => { delete r.snap; delete r.snapAt; GSTR._carry = null; saveBooks(); render(); };
  const nx = GSTR.nextYm(ym), w = typeof GSTLock === "object" ? GSTLock.why(reg, [nx]) : "";
  if (!w) return go();
  askConfirm({title: "Remove the kept copy?", ok: "Remove it", danger: true,
    body: esc(w) + " Its credit carried forward came from this kept copy of " + esc(GSTR.label(ym)) + "; without it the carry is worked out from the books as they are now."})
    .then(a => { if (!a || !a.ok) return; try { auditEvent("gst_kept_copy_removed", {reg, ym, nextFiled: nx}, S.coId); } catch (e){} go(); });
}
// after filing: keep the 3B as filed (or remove the kept copy), and the set-off journal for Tally
function gstfSnap(){ const ym = S.gstYm || "", r = GSTF.rec(ym, S.gstReg || ""); r.snap = GSTF.snapOf(GSTR.threeB(ym, S.gstReg || "")); r.snapAt = new Date().toISOString(); GSTF.stamp37(r, ""); if (!r.r3b) r.r3b = GSTF.today(); GSTR._carry = null; saveBooks(); render(); toast("3B for " + GSTR.label(ym) + " kept as filed."); }
// ---- from src/js/36-gst-settings.js
Object.assign(GSTRegs, {
  source(g, b){ b = b || S.books || {}; const co = CO() || {};
    const t = [];
    if (((b.meta || {}).gstins || []).map(x => String(x).toUpperCase()).includes(g)) t.push("from Tally");
    if ((b.gstRegs || []).some(r => r.gstin === g)) t.push("added here");
    if (String(co.gstin || "").toUpperCase().trim() === g) t.push("Client setup");
    return t; },
  // why a GSTIN cannot be added, or "" when it can
  refuse(g, b){ g = String(g || "").toUpperCase().trim(); b = b || S.books || {};
    if (!/^\d{2}[A-Z0-9]{13}$/.test(g)) return "A GSTIN has 15 characters: 2-digit state code, PAN, entity number, Z and a check character.";
    if (!gstinValid(g)) return g + " is not a valid GSTIN: its last character (the check character) does not agree with the rest.";
    if (!this.STATES[g.slice(0, 2)]) return g + " starts with " + g.slice(0, 2) + ", which is not a state code.";
    const pan = clientPan();
    if (!pan) return "Type the client’s PAN in Client setup first; every GSTIN added must carry it.";
    if (g.slice(2, 12) !== pan) return g + " is for PAN " + g.slice(2, 12) + ", not this client’s PAN " + pan + ".";
    if (GSTR.gstins(b).includes(g)) return g + " is already here.";
    if (GSTR.gstins(b).some(x => x.slice(0, 2) === g.slice(0, 2))) return "This client already has a GSTIN in " + this.state(g) + "; FinCom keeps one GSTIN for each state.";
    return ""; },
  remove(g){ const b = S.books; b.gstRegs = (b.gstRegs || []).filter(r => r.gstin !== g); GSTR._carry = null; },
});
// a setting changed for one GSTIN: with more than one, ask whether it is for this GSTIN only (the default), all of them, or those ticked
async function gsetApply(reg, what, fn){
  const regs = GSTR.gstins(S.books), others = regs.filter(g => g.slice(0, 2) !== reg), me = regs.find(g => g.slice(0, 2) === reg) || reg;
  if (!others.length || typeof document === "undefined"){ fn(reg); return true; }
  const r = await askConfirm({title: "Apply to which GSTINs?", ok: "Save",
    body: "<p>" + esc(what) + " for " + esc(me) + ".</p>" +
      '<label class="chk" style="display:block"><input type="radio" name="gapto" value="one" checked> Only ' + esc(me) + "</label>" +
      '<label class="chk" style="display:block"><input type="radio" name="gapto" value="all"> All ' + regs.length + " GSTINs of the client</label>" +
      '<label class="chk" style="display:block"><input type="radio" name="gapto" value="some"> ' + esc(me) + " and the GSTINs ticked:</label>" +
      '<div style="margin-left:24px">' + others.map(g => '<label class="chk" style="display:block"><input type="checkbox" data-gapto="' + g.slice(0, 2) + '"> ' + esc(g) + " · " + esc(GSTRegs.state(g)) + "</label>").join("") + "</div>",
    onReady: box => box.querySelectorAll("[data-gapto]").forEach(c => c.addEventListener("change", () => { if (c.checked){ const s = box.querySelector('input[name="gapto"][value="some"]'); if (s) s.checked = true; } })),
    read: () => { const box = document.getElementById("confirmBox"), mode = (box.querySelector('input[name="gapto"]:checked') || {}).value || "one";
      return {mode, ticked: Array.from(box.querySelectorAll("[data-gapto]:checked")).map(c => c.dataset.gapto)}; },
    validate: d => d.mode === "some" && !d.ticked.length ? "Tick the other GSTINs, or choose “Only " + me + "”." : ""});
  if (!r){ render(); return false; }
  const to = r.data.mode === "all" ? regs.map(g => g.slice(0, 2)) : r.data.mode === "some" ? [reg].concat(r.data.ticked) : [reg];
  Array.from(new Set(to)).forEach(x => fn(x));
  if (to.length > 1) toast(what + ": saved for " + to.length + " GSTINs.");
  return true;
}
// the GST settings page: React (app/src/screens/gst/GstSettings.jsx). What it changes:
// a filing type from a quarter: chosen here, set with "Set" (asked for which GSTINs when there are more)
function gsetPick(reg, key, v){ const k = key === "from" ? "gsetFrom" : "gsetType"; S[k] = Object.assign({}, S[k], {[reg]: v}); }
function gsetFilingAdd(reg, shownType){
  const months = GSTR.months(), from = (S.gsetFrom || {})[reg] || GSTSet.qStart(months[0] || GSTF.today().slice(0, 7).replace("-", "")), type = (S.gsetType || {})[reg] || shownType || "monthly";
  gsetApply(reg, GSTSet.typeLabel(type) + " from " + GSTSet.qLabel(from), x => { const st = GSTSet.store(x); st.filing = (st.filing || []).filter(y => y.from !== from).concat([{type, from}]); })
    .then(done => { if (!done) return; GSTR._carry = null; saveBooks(); render(); toast(GSTSet.typeLabel(type) + " from " + GSTSet.qLabel(from) + "."); });
}
function gsetFilingDel(reg, from){ const st = GSTSet.store(reg); st.filing = (st.filing || []).filter(x => x.from !== from); saveBooks(); render(); }
// a setting that can be shared with the client's other GSTINs, if the user says so
function gsetShared(reg, key, val){
  const b = S.books, share = {basis: ["Credit in 3B table 4", x => { b.itcBasis = Object.assign({}, b.itcBasis, {[x]: val}); }],
    r37: ["Rule 37 " + (val ? "on" : "off"), x => { b.rule37On = Object.assign({}, b.rule37On, {[x]: !!val}); }],
    einv: ["E-invoicing", x => { GSTSet.store(x).einv = val; }],
    pmt: ["PMT-06 method", x => { GSTSet.store(x).pmt = val; }],
    comp: ["Composition rate", x => { GSTSet.store(x).comp = val; }]}[key];
  // cancelled: the control shows the saved value again (a new S.gsetNonce draws it afresh)
  gsetApply(reg, share[0], share[1]).then(done => { if (done){ GSTR._carry = null; saveBooks(); } else S.gsetNonce = (S.gsetNonce || 0) + 1; render(); });
}
// a setting of one GSTIN or of the client: open (with head), puser, api, est, cash, aato (with the year), d2
function gsetSet(key, val, reg, sub){
  const b = S.books;
  if (key === "open"){ b.gstOpen = Object.assign({}, b.gstOpen); b.gstOpen[reg] = Object.assign({}, b.gstOpen[reg], {[sub]: val === "" ? "" : num(val)}); }
  if (key === "puser") GSTSet.store(reg).portalUser = String(val).trim();
  if (key === "api") b.gstApi = val;
  if (key === "est") b.gstEst = !!val;
  if (key === "cash") b.gstCashLedger = Object.assign({}, b.gstCashLedger, {[reg]: val});
  if (key === "aato") b.gstAato = Object.assign({}, b.gstAato, {[sub]: num(val)});
  if (key === "d2") b.rev = Object.assign({}, b.rev, {d2: !!val});
  GSTR._carry = null; saveBooks(); render();
}
// a GSTIN added (it must carry the client's PAN) or removed
function gregAdd(g){
  g = String(g || "").toUpperCase().trim(); const why = GSTRegs.refuse(g, S.books);
  if (why){ toast(why); return false; }
  GSTRegs.add(g); S.gsetReg = g.slice(0, 2); S.gstReg = g.slice(0, 2); saveBooks(); render(); toast(g + " added (" + GSTRegs.state(g) + ")."); return true;
}
function gregRemove(g){
  // no question first (spec K9, round 2): nothing is lost, adding it again brings everything back
  GSTRegs.remove(g); saveBooks(); toast(g + " removed. Its settings, 2B and returns filed stay with the books and come back if it is added again."); render();
}
// a party's email or phone for GST letters
function gcontSet(gstin, key, val){ const b = S.books; b.gstContacts = Object.assign({}, b.gstContacts); b.gstContacts[gstin] = Object.assign({}, b.gstContacts[gstin], {[key]: String(val).trim()}); saveBooks(); }
function booksHasAny(b){ return !!b && BOOKS_WIPE.some(k => { const v = b[k]; return Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : !!v; }); }
// next-gst-isd (the owner, 12-Nov-2026): a ledger's switch "ISD (Input Service Distributor)" (b.map[name].isd, GSTR.isISD):
// the credit of every entry on it goes in 3B 4(A)(4). FinCom's own, saved with the books (synced), never written to Tally;
// kept over a refresh of the ledger list (Books.mapLedgers). A name not in the ledger list is refused
// (a switch that moves credit between 4(A)(4) and 4(A)(5) of a filed 3B: asked first, with a reason, GSTLock.isdMoves in
// src/js/47-gst-lock-checks.js; false while it is checked or asked, the switch made once that is done)
function gsetIsd(name, on, sure){
  const b = S.books; name = String(name || "").trim(); if (!b || !name) return false;
  if (on && !(b.map || {})[name]){ toast(name + " is not a ledger of these books: pick it from the list."); return false; }
  // (the check after the click is drawn, with a line saying so; refused, never made unchecked, when it cannot be worked out yet)
  if (!sure && typeof GSTLock === "object" && (GSTR.gstins(b) || []).some(g => GSTLock.any(g.slice(0, 2)))){
    toast("Checking filed 3Bs…");
    setTimeout(() => GSTLock.ready().then(y => {
      if (!y){ toast(GSTLock.NOT); return; }
      const x = GSTLock.isdMoves(name);
      if (!x) return gsetIsd(name, on, true);
      GSTLock.ask(x.reg, x.months, ["r3b"], "ISD switch for " + name, x.w).then(ok => { if (ok) gsetIsd(name, on, true); else render(); });
    }), 30);
    return false;
  }
  b.map = Object.assign({}, b.map || {});
  const m = b.map[name] = Object.assign({n: 0}, b.map[name] || {});
  if (on) m.isd = {by: typeof whoAmI === "function" ? whoAmI() : "", at: new Date().toISOString()}; else delete m.isd;
  b.mapV = (b.mapV || 0) + 1; GSTR._carry = null; saveBooks(); render(); return true;
}
// ---- from src/js/37-gst-periodic.js
/* ================================================================== */
/* Returns for GSTINs that are not monthly filers                     */
/*  QRMP: IFF (months 1-2, optional), PMT-06 (months 1-2), GSTR-1 and */
/*        GSTR-3B for the quarter                                     */
/*  Composition: CMP-08 each quarter, GSTR-4 for the year             */
/* ================================================================== */
// GSTQ: the whole object is in server/_shared/gst3b.js (the GSTR-3B engine, shared with the gst-run function)
// the QRMP, CMP-08 and GSTR-4 pages: React (app/src/screens/gst/Periodic.jsx)
// a date or choice kept for a month (or quarter end) and GSTIN: IFF filed on, PMT-06 method, CMP-08 filed on
function gqSetField(k, v, ym){ const r = GSTF.rec(ym || S.gstYm || "", S.gstReg || ""); if (v === "") delete r[k]; else r[k] = v; GSTR._carry = null; saveBooks(); render(); }
// PMT-06 paid, head by head
function gqSetPaid(k, v){ const r = GSTF.rec(S.gstYm || "", S.gstReg || ""); r.pmt06 = Object.assign({}, r.pmt06, {[k]: v === "" ? 0 : num(v)}); GSTR._carry = null; saveBooks(); render(); }
// the IFF file for the month; a copy is kept so the quarter's GSTR-1 leaves these invoices out once filed
function gqIffJson(){
  const ym = S.gstYm || "", reg = S.gstReg || "";
  if (typeof ledgersReady === "function" && !ledgersReady("gst")) return;
  const f = GSTQ.iff(ym, reg); GSTF.rec(ym, reg).iffKeys = f.keys;
  try { GSTAmend.keep(JSON.parse(JSON.stringify(f.json)), "downloaded", {iff: true}); } catch (e2){}
  saveBooks(); saveFile("IFF_" + f.json.gstin + "_" + f.json.fp + ".json", new Blob([JSON.stringify(f.json)], {type: "application/json"}));
}
function gqQuarterType(type){ GSTQ.setQuarterType(S.gstYm || "", S.gstReg || "", type); saveBooks(); render(); }
// IFF: filed (a date or ARN: its documents are recorded then), or not filed on purpose (they go in the quarter's GSTR-1)
// (the date taken off takes the whole mark off: its ARN and the documents recorded, GSTMark in src/js/35)
function gqIffFiled(ym, k, v){ const reg = S.gstReg || "", r = GSTF.rec(ym, reg); if (v === "" && k === "iff") return GSTMark.ask(ym, reg, "iff", () => { saveBooks(); render(); }); if (v === "") delete r[k]; else { r[k] = v; delete r.iffSkip; GSTQ.iffSnap(ym, reg); } GSTR._carry = null; saveBooks(); render(); }
function gqIffSkip(ym, on){ const reg = S.gstReg || "", r = GSTF.rec(ym, reg); if (on){ GSTMark.clear(ym, reg, "iff"); r.iffSkip = new Date().toISOString(); } else delete r.iffSkip; GSTR._carry = null; saveBooks(); render(); }
// ---- from src/js/39-gst-api.js
Object.assign(GSTAPI, {
  ready(ym){ const nx = GSTR.nextYm(ym), t = GSTF.today(); return t.slice(0, 7).replace("-", "") > nx || (t.slice(0, 7).replace("-", "") === nx && +t.slice(8, 10) >= 14); },
  // what the server keeps for this GSTIN: asked again at most every 10 minutes (the server renews in the background)
  async status(gstin){
    this.seen[gstin] = Date.now();
    const j = await this.call({action: "status", gstins: [gstin]}), x = (j.sessions || [])[0];
    // nothing kept: the entry goes (an undefined entry broke Settings' GST API line, FINCOM-APP-STAGING-6)
    if (x) this.sess[gstin] = Object.assign(this.sess[gstin] || {}, this.sessOf(x));
    else if (this.sess[gstin] && this.sess[gstin].sentAt) this.sess[gstin] = {sentAt: this.sess[gstin].sentAt};
    else delete this.sess[gstin];
  },
  sessOf(x){ return {until: Date.parse(x.until), connectedAt: x.connectedAt, error: x.error || "", accessUntil: x.accessUntil || "", accessDays: x.accessDays || 0, endedAt: x.endedAt || "", refreshedAt: x.refreshedAt || ""}; },
  // every client's GSTIN at once (Settings → GST API): sessions, the returns kept on the server, the e-invoice users
  async firmStatus(gstins){
    const list = Array.from(new Set(gstins.filter(g => /^\d{2}[A-Z0-9]{13}$/.test(g))));
    if (!list.length) return {sessions: [], returns: [], accounts: []};
    const [a, b, c] = await Promise.all([this.call({action: "status", gstins: list}), this.call({action: "returns", gstins: list}), this.call({action: "einv-status", gstins: list}).catch(() => ({accounts: []}))]);
    (a.sessions || []).forEach(x => { this.sess[x.gstin] = Object.assign(this.sess[x.gstin] || {}, this.sessOf(x)); this.seen[x.gstin] = Date.now(); });
    return {sessions: a.sessions || [], returns: b.returns || [], accounts: c.accounts || [], host: c.host || ""};
  },
  stale(gstin){ return !this.seen[gstin] || Date.now() - this.seen[gstin] > 10 * 60000; },
  async otp(reg){
    const gstin = this.gstinOf(reg), username = this.user(reg);
    const j = await this.call({action: "otp", gstin, username});
    this.sess[gstin] = {sentAt: Date.now()};
    return j;
  },
  async auth(reg, otp, days){
    const gstin = this.gstinOf(reg), username = this.user(reg);
    if (!this.sess[gstin]) throw new Error("Send the OTP first.");
    const j = await this.call({action: "auth", gstin, username, otp, days: days || 30});
    this.sess[gstin] = {until: Date.parse(j.until), connectedAt: new Date().toISOString(), error: "", accessUntil: j.accessUntil || "", accessDays: j.accessDays || 0, endedAt: ""}; this.seen[gstin] = Date.now();
    return this.sess[gstin];
  },
  // 2B for a month (YYYYMM), in the same place as a 2B file brought in
  async twoB(reg, ym){
    const gstin = this.gstinOf(reg), x = this.live(gstin);
    if (!x) throw new Error("Connect with the taxpayer’s OTP first.");
    const j = await this.call({action: "2b", gstin, username: this.user(reg), period: ym.slice(4, 6) + ym.slice(0, 4)});
    const t = GST2B.fromJson({data: j.data});
    if (!t.gstin || !t.ym) throw new Error("The 2B for " + GSTR.label(ym) + " came back without its GSTIN or period.");
    // a 2B (first or again) that would change the table 4 of a filed 3B: asked, with a reason (GSTLock, src/js/47)
    if (typeof GSTLock === "object" && GSTLock.any(t.gstin.slice(0, 2)) && !(await GSTLock.ready())) throw new Error(GSTLock.NOT);
    const lk = typeof GSTLock === "object" && GSTLock.twoB ? GSTLock.twoB(t) : null;
    if (lk && !(await GSTLock.ask(lk.reg, lk.months, ["r3b"], "2B for " + GSTR.label(t.ym) + " fetched", lk.w))) throw new Error("Not brought in: " + lk.w);
    const b = S.books; b.twoBs = b.twoBs || {}; b.twoBs[t.gstin + "|" + t.period] = Object.assign(t, {source: "api", fetchedAt: new Date().toISOString()});
    delete b.twoB; if (!(typeof GSTLock === "object" && GSTLock.kept === t)) GST2B._memo = null; GSTR._carry = null;
    if (typeof M2B === "object") M2B.next = "fetched";          // matched by itself (src/js/85; the server ran it too)
    return t;
  },
  formOf: {"2B": "2B", "R1": "GSTR-1", "3B": "GSTR-3B"},
  async fetch(gstin, form, ym){
    const j = await this.call({action: "fetch", gstin, form, period: ym.slice(4, 6) + ym.slice(0, 4)});
    if (j.status === "none") return {none: true, error: j.error};
    if (typeof GSTLock === "object") await GSTLock.ready();
    const k = await this.call({action: "return", gstin, form, period: ym.slice(4, 6) + ym.slice(0, 4)});
    const held = k.ret && k.ret.status === "ok" ? this.take(k.ret) : "";
    return {ok: true, ret: k.ret, held: held || ""};
  },
  // put one kept return into the books. Returns the words when a 2B was not put in (it would replace the 2B of a month whose
  // 3B is filed), else ""; the return is counted as taken either way, so it is not brought in again and again
  take(r){
    const b = S.books; if (!b || !r || !r.data) return;
    // another client's GSTIN (the all-clients page fetches for every client): never put into the books open, whatever the return
    if (!(GSTR.gstins(b) || []).map(g => String(g).toUpperCase()).includes(String(r.gstin).toUpperCase())) return "not put in: " + r.gstin + " is not a GSTIN of " + ((CO() || {}).name || "the client open") + "; open that client and fetch it there.";
    const ym = /^\d{6}$/.test(r.period) ? r.period.slice(2, 6) + r.period.slice(0, 2) : r.period, at = r.fetched_at || new Date().toISOString();
    if (r.form === "2B"){
      const t = GST2B.fromJson({data: r.data});
      if (!t.gstin || !t.ym) return;
      // fetched on the server: a 2B that would change the table 4 of a filed 3B is held (Fetch 2B on the GST API card brings
      // it in, asked first); one that changes nothing filed goes in
      // the checks not here yet (nothing filed: none needed): held, fetched again next time
      if (typeof GSTLock === "object" && GSTLock.any(t.gstin.slice(0, 2)) && !GSTLock.twoB) return "held: the check of filed GST months is not loaded yet. It comes in by itself within 10 minutes; Fetch now spends a credit.";
      const lk = typeof GSTLock === "object" && GSTLock.twoB ? GSTLock.twoB(t) : null;
      if (lk){ b.apiTaken = Object.assign({}, b.apiTaken, {[r.gstin + "|" + r.form + "|" + r.period]: at}); return "not put in: it would change table 4 of the filed 3B of " + lk.months.map(m => GSTR.label(m)).join(", ") + ". Fetch 2B on the GST API card brings it in (it asks first)."; }
      b.twoBs = b.twoBs || {}; b.twoBs[t.gstin + "|" + t.period] = Object.assign(t, {source: "api", fetchedAt: at});
      delete b.twoB; if (!(typeof GSTLock === "object" && GSTLock.kept === t)) GST2B._memo = null; GSTR._carry = null;
      if (typeof M2B === "object") M2B.next = "fetched";
    } else if (r.form === "R1"){
      GSTAmend.keep(Object.assign({}, r.data, {gstin: r.gstin, fp: r.period}), "portal", {via: "api", fetchedAt: at});
    } else if (r.form === "TRACK"){
      // the portal's return status list: each filed return marked with its ARN and date (request of 02-Oct-2026)
      if (typeof GSTX === "object") GSTX.takePortal(String(r.gstin).slice(0, 2), (r.data || {}).EFiledlist || []);
    } else if (r.form === "3B"){
      b.filed3b = Object.assign({}, b.filed3b, {[r.gstin + "|" + ym]: {gstin: r.gstin, ym, json: r.data, fetchedAt: at}});
    }
    b.apiTaken = Object.assign({}, b.apiTaken, {[r.gstin + "|" + r.form + "|" + r.period]: at});
    return "";
  },
  // what the server has for this client's GSTINs and the books do not yet: brought in (at most every 10 minutes)
  async syncKept(){
    const b = S.books; if (!b || !this.on()) return 0;
    const gstins = GSTR.gstins(b) || []; if (!gstins.length) return 0;
    const key = gstins.join(","); if (this._sync && this._sync.key === key && Date.now() - this._sync.at < 10 * 60000) return 0;
    this._sync = {key, at: Date.now()};
    const j = await this.call({action: "returns", gstins});
    this.kept = j.returns || [];
    if (typeof GSTLock === "object") await GSTLock.ready();
    let n = 0; const held = [];
    for (const r of this.kept){
      if (r.status !== "ok") continue;
      const had = (b.apiTaken || {})[r.gstin + "|" + r.form + "|" + r.period];
      if (had && had >= r.fetched_at) continue;
      const k = await this.call({action: "return", gstin: r.gstin, form: r.form, period: r.period});
      if (k.ret && k.ret.status === "ok"){ const h = this.take(k.ret); if (h) held.push((this.formOf[k.ret.form] || k.ret.form) + " " + h); n++; }
    }
    if (n) saveBooks();
    if (held.length) toast(held.join(" "));
    return n;
  },
  // the portal's list of returns filed in a year: each one marked filed here with its ARN and date
  async track(reg, fy){
    const gstin = this.gstinOf(reg), j = await this.call({action: "fetch", gstin, form: "TRACK", period: fy});
    if (j.status === "none") return 0;
    const k = await this.call({action: "return", gstin, form: "TRACK", period: fy});
    const n = k.ret && k.ret.status === "ok" ? GSTX.takePortal(reg, (k.ret.data || {}).EFiledlist || []) : 0;
    if (k.ret) this.take(k.ret);
    saveBooks(); return n;
  },
  keptFor(gstin, form, ym){ if (!ym) return null; return (this.kept || []).find(r => r.gstin === gstin && r.form === form && r.period === ym.slice(4, 6) + ym.slice(0, 4)) || null; },
});
// the card is drawn by React (app/src/screens/GstApiCard.jsx) in this place
function viewGstApiCard(b){ return GSTAPI.gstinOf(S.gstReg || ((GSTR.gstins(b) || [])[0] || "").slice(0, 2)) ? '<div data-react="GstApiCard"></div>' : ""; }
// ---- from src/js/40-support.js
Object.assign(SUP, {
  MODULES: ["Purchase bills", "Bank", "Sales", "Inbox", "TDS", "GST", "GST API", "Tally connection", "Accounts, MIS, audit", "Firm account and billing", "Other"],
  CATS: [["question", "Question / how to"], ["problem", "Something is wrong"], ["request", "New feature or change"], ["data", "Data or figures look wrong"], ["billing", "Plan, credit, billing"]],
  PRI: [["low", "Low", "a question, no hurry"], ["medium", "Medium", "work slowed"], ["high", "High", "work stopped for a client"], ["urgent", "Urgent", "a due date today or tomorrow"]],
  ST: {new: "New", open: "Open", waiting: "Awaiting firm", resolved: "Resolved", closed: "Closed"},
  code(t){ return t.code || ("T-" + t.num); },
  moduleOf(c){
    if (!c) return "Other";
    if (c.view === "company"){
      if (c.tab === "books") return /gst/.test(c.screen) ? "GST" : /tds/.test(c.screen) ? "TDS" : "Accounts, MIS, audit";
      return ({bank: "Bank", bankset: "Bank", bankrules: "Bank", sales: "Sales", invoices: "Purchase bills", export: "Tally connection", done: "Purchase bills", clientInbox: "Inbox", gstset: "GST", settings: "Other"})[c.tab] || "Other";
    }
    return /tally/.test(c.screen) ? "Tally connection" : /inbox/.test(c.screen) ? "Inbox" : "Other";
  },
  ago(iso){ const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? m + "m" : m < 48 * 60 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; },
  when(iso){ return fmtDateTime(iso); },
  async open(id){
    const s = this.st(); if (s.open !== id){ s.rtext = ""; s.rfiles = []; } s.open = id; s.detail = null; render();
    try { s.detail = await Cloud.rpc("support_get", {p_ticket: id}); } catch (e){ toast(e.message); s.open = null; }
    render();
  },
  // files go under the firm's folder: for support answering, the ticket's firm
  async upload(files, firm){
    const c = Cloud.cfg(), out = [];
    for (const f of files){
      if (f.size > 10 * 1024 * 1024){ toast(f.name + " is over 10 MB and was left out."); continue; }
      const safe = String(f.name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80), path = firm + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + "-" + safe;
      const url = c.url.replace(/\/+$/, "") + "/storage/v1/object/support-files/" + path.split("/").map(encodeURIComponent).join("/");
      const put = () => fetch(url, {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + Cloud.sess().access_token, "Content-Type": f.type || "application/octet-stream"}, body: f});
      await Cloud.fresh().catch(() => {});
      let r = await put(); if (r.status === 401){ await Cloud.refreshToken(); r = await put(); }
      if (!r.ok) throw new Error("Could not upload " + f.name + " (" + r.status + ").");
      out.push({path, name: f.name, size: f.size, type: f.type || ""});
    }
    return out;
  },
  async download(path, name){
    const c = Cloud.cfg(), url = c.url.replace(/\/+$/, "") + "/storage/v1/object/support-files/" + path.split("/").map(encodeURIComponent).join("/");
    const get = () => fetch(url, {headers: {apikey: c.key, Authorization: "Bearer " + Cloud.sess().access_token}});
    await Cloud.fresh().catch(() => {});
    let r = await get(); if (r.status === 401){ await Cloud.refreshToken(); r = await get(); }
    if (!r.ok) throw new Error("The file could not be fetched (" + r.status + ").");
    const blob = await r.blob(), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name || "file"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
  mail(ticket, event){ Cloud.fn("support-mail", {ticket, event}).then(r => { const s = this.st(); s.mailNote = r && r.sent ? "" : (r && r.reason) || ""; }).catch(() => {}); },
  async create(d){
    const s = this.st();
    const files = await this.upload(s.files || [], Cloud.st.firm);
    const t = await Cloud.rpc("support_new", {p_subject: d.subject, p_module: d.module, p_category: d.category, p_priority: d.priority, p_body: d.body, p_context: d.withCtx ? S.helpCtx || this.context() : {}, p_files: files});
    this.mail(t.id, "new");
    return t;
  },
  async reply(body, internal){
    const s = this.st(), t = s.detail;
    const files = await this.upload(s.rfiles || [], t.firm_id);
    await Cloud.rpc("support_reply", {p_ticket: t.id, p_body: body, p_files: files, p_internal: !!internal});
    if (!internal) this.mail(t.id, "reply");
  },
  async set(p){ const t = this.st().detail; await Cloud.rpc("support_set", Object.assign({p_ticket: t.id, p_status: null, p_priority: null, p_assignee: null}, p)); },
});
/* ---------- the screen is app/src/screens/Help.jsx; what its buttons and boxes do ---------- */
// typed or chosen: the guide's search (the best article opens), the ticket searches, the reply, the desk's filters
function supType(k, v, now){
  const s = SUP.st(); s[k] = v;
  if (k === "gq"){ const r = GUIDE.search(v); if (r[0]) s.art = r[0].k; }
  if (k === "rtext" && !now){ FinComReact.redraw(); return; }
  render();
}
function supDraft(k, v, now){ const s = SUP.st(); (s.draft = s.draft || {})[k] = v; if (now) render(); else FinComReact.redraw(); }
function supTab(id){ const s = SUP.st(); s.tab = id; s.open = null; s.newOpen = false; render(); if (id !== "guide" && SUP.on()) SUP.load(true); }
function supArt(k, go){ const s = SUP.st(); s.art = k; if (go){ s.newOpen = false; s.tab = "guide"; } render(); }
function supFilter(f){ SUP.st().filter = f; render(); }
function supDstat(k){ SUP.st().dstat = k; render(); }
function supFiles(which, files){ const s = SUP.st(); s[which] = (s[which] || []).concat(files).slice(0, 8); render(); }
function supFdel(which, i){ SUP.st()[which].splice(i, 1); render(); }
function supDl(path, name){ SUP.download(path, name).catch(err => toast(err.message)); }
async function supSet(k, v){ const s = SUP.st(); try { await SUP.set({[k]: v}); await SUP.open(s.open); SUP.load(true); toast("Saved."); } catch (err){ toast(err.message); render(); } }
async function supAct(a){
  const s = SUP.st();
  if (a === "new"){ s.newOpen = true; s.open = null; s.draft = null; s.files = []; if (!S.helpCtx) S.helpCtx = SUP.context(); render(); return; }
  if (a === "cancel"){ s.newOpen = false; s.draft = null; s.files = []; render(); return; }
  if (a === "back"){ s.open = null; s.detail = null; render(); return; }
  if (a === "reload"){ SUP.load(false); return; }
  if (a === "submit"){
    const dr = s.draft || {};
    if (String(dr.subject || "").trim().length < 3){ toast("Give the ticket a subject."); return; }
    if (String(dr.body || "").trim().length < 5){ toast("Describe what happened."); return; }
    s.busy = true; render();
    try { const tk = await SUP.create(dr); s.newOpen = false; s.draft = null; s.files = []; s.tab = "tickets"; s.busy = false; S.helpCtx = null; toast("Ticket " + SUP.code(tk) + " raised. FinCom support will answer here."); await SUP.load(true); SUP.open(tk.id); }
    catch (err){ s.busy = false; toast("Not raised: " + err.message); render(); }
    return;
  }
  if (a === "send"){
    const body = String(s.rtext || "").trim(), internal = !!s.rint;
    if (!body && !(s.rfiles || []).length){ toast("Write a reply or attach a file."); return; }
    s.busy = true; render();
    try { await SUP.reply(body, internal); s.rfiles = []; s.rtext = ""; s.rint = false; s.busy = false; await SUP.open(s.open); SUP.load(true); toast(internal ? "Note added." : "Sent."); }
    catch (err){ s.busy = false; toast("Not sent: " + err.message); render(); }
    return;
  }
  if (a === "resolve" || a === "reopen"){ try { await SUP.set({p_status: a === "resolve" ? "resolved" : "open"}); await SUP.open(s.open); SUP.load(true); } catch (err){ toast(err.message); } }
}
// ---- from src/js/43-two-step.js
// grouped for typing by hand: JBSW Y3DP EHPK 3PXP
function mfaKeyGroups(k){ return String(k || "").replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 "); }
// Settings → Firm account, the owner: every computer and phone signed in to this account is signed out (Settings
// screen: app/src/screens/Account.jsx)
async function signOutAll(){
  const a = await askConfirm({title: "Sign out of all devices?", ok: "Sign out everywhere", body: '<p class="note">Every computer and phone signed in to your account is signed out, this one too. Work already synced stays in the firm account.</p>'});
  if (!a) return;
  try { await Cloud.authApi("logout?scope=global", "POST"); }
  catch (e){ toast("Could not reach the firm account: " + e.message); return; }
  signOutHere("Signed out of all devices.", false, "");
}
// ---- from src/js/44-lookup.js
Object.assign(FC, {
  PRESETS: [["month", "This month"], ["lastmonth", "Last month"], ["quarter", "This quarter"], ["lastquarter", "Last quarter"], ["ytd", "Year to date"], ["fy", "This year"], ["lastfy", "Last year"]],
  fyLabel(from){ const y = num(String(from).slice(0, 4)); return y + "-" + String(y + 1).slice(2); },
  amt(x){ return Math.abs(r2(x || 0)) < 0.005 ? "" : INR.format(r2(x)); },
  shortMonth(ym){ const m = num(String(ym).slice(4, 6)); return ["", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"][((m + 8) % 12) + 1]; },
});
// Look up (app/src/screens/books/Lookup.jsx): what its buttons and boxes do
function lkType(k, v){ const x = LK.st(); x[k] = k === "from" || k === "to" || k === "asOn" ? FC.d8(v) : v; FinComReact.redraw(); }
function lkSrc(src){ LK.st().src = src; render(); }
function lkKind(k){ const x = LK.st(); x.kind = k; x.res = null; x.heard = ""; if (x.typ && !LK.types().includes(x.typ)) x.typ = ""; if (x.kind === "bills" && x.led && !(Audit.isDebtor(x.led) || Audit.isCreditor(x.led))) x.led = ""; render(); }
function lkPer(k){ const x = LK.st(), p = FC.period(k); x.from = p.from; x.to = p.to; LK.run("auto"); }
function lkRec(i){ const x = LK.st(), r = LK.recent()[i]; if (r){ Object.assign(x, r); x.heard = ""; LK.run("auto"); } }
function lkMonth(ym){ const x = LK.st(), y = num(ym.slice(0, 4)), m = num(ym.slice(4, 6)); Object.assign(x, {kind: x.led ? "ledger" : "group", from: ym + "01", to: FC.monthEnd(y, m)}); LK.run("auto"); }
// the books end before the dates asked: their last year instead ("Show 2025-26")
function lkShowFy(fyStart){ const x = LK.st(); x.from = fyStart; x.to = (num(fyStart.slice(0, 4)) + 1) + "0331"; x.asOn = x.to; LK.run("auto"); }
function lkOpen(id){ const x = LK.st(); x.open[id] = !x.open[id]; render(); }
// ---- from src/js/47-closed-periods.js
Object.assign(ClosedP, {
  quarters(){
    const t = Audit.today(), out = []; let fy = num(Audit.fyStart(t).slice(0, 4));
    for (let i = 0; i < 3; i++, fy--) ["Q4", "Q3", "Q2", "Q1"].forEach(q => { const k = fy + "-" + String(fy + 1).slice(2) + "|" + q, first = {Q1: fy + "0401", Q2: fy + "0701", Q3: fy + "1001", Q4: (fy + 1) + "0101"}[q]; if (first <= t) out.push(k); });
    return out;
  },
  // the same, for a screen, with the books already open
  note(d, hasTds){ const co = CO(); if (!co) return []; const b = S.books && S.books.cid === co.id ? S.books : null; return this.why(co, b, FC.d8(d), hasTds); },
  tag(d, hasTds){ const w = this.note(d, hasTds); return w.length ? ' <span class="tag warn cp-tag" title="' + esc("Closed period: " + w.join("; ")) + '">closed period</span>' : ""; },
});
// Client setup, closed periods (app/src/screens/SettingsMore.jsx): the closing date, a warning on or off, a TDS return filed
function closedSet(co, k, v){
  if (k === "to"){ ClosedP.set(co, "to", v); toast(v ? "Books closed up to " + fmtDate(v) + " for " + co.name + "." : "No closing date."); }
  else if (k.indexOf("q:") === 0){ const q = k.slice(2), f = Object.assign({}, ClosedP.cfg(co).tdsFiled); if (v) f[q] = v; else delete f[q]; ClosedP.set(co, "tdsFiled", f); }
  else ClosedP.set(co, k, v);
  render();
}
// ---- from src/js/49-tally-cloud.js
Object.assign(TCloud, {
  big(cid){ const b = this.book(cid); return !!(b && b.entries > this.BIG); },
  // fast-sync (migration-14): MIS and the TDS and GST summaries worked out by the database from the cloud copy's ready
  // totals, so a computer without the books loaded (a new one, or one still bringing them in) shows them in a moment.
  // One answer per client, report and period, kept for the page's life; asked again after a minute
  srv: {},
  report(kind, cid, from, to){
    const fn = {mis: "tally_mis", tds: "tally_tds_summary", gst: "tally_gst_summary"}[kind];
    const k = kind + "|" + cid + "|" + from + "|" + to, x = this.srv[k] = this.srv[k] || {};
    if (!fn || !this.on() || x.busy || (x.at && Date.now() - x.at < 60000)) return x;
    x.busy = true; x.err = ""; const t0 = Date.now();
    this.rpc(fn, {p_client: cid, p_from: this.iso(from), p_to: this.iso(to)}).then(j => { x.res = j; x.ms = Date.now() - t0; }, e => { x.err = (e && e.message) || String(e); if (/tally_mis|tally_tds_summary|tally_gst_summary|does not exist|PGRST202|schema cache/i.test(x.err)) x.missing = true; })
      .finally(() => { x.busy = false; x.at = Date.now(); render(); });
    return x;
  },
  tdsLines(cid){
    const bk = this.book(cid), x = this.tdsl[cid] = this.tdsl[cid] || {};
    if (!bk || !bk.book || !this.on() || x.busy || (x.at && Date.now() - x.at < 60000)) return x;
    x.busy = true; x.err = "";
    this.rpc("tally_tds_details_marked", {p_book: bk.book}).then(j => { x.rows = [].concat(j || []); }, e => { x.err = (e && e.message) || String(e); if (/tally_tds_details_marked|does not exist|PGRST202|schema cache/i.test(x.err)) x.missing = true; })
      .finally(() => { x.busy = false; x.at = Date.now(); render(); });
    return x;
  },
  jobLine(j){
    // round 20 (d.2): a Day Book that went through Storage, split into days by FinCom's server
    if (j.kind === "upload"){
      const per = typeof TCloudUp === "object" ? TCloudUp.periodOf(j) : "", head = "Day Book" + (per ? " " + per : "");
      if (j.status === "failed") return head + ": stopped. " + (j.message || "");
      if (!num(j.total) && j.status !== "done") return head + ": in FinCom’s cloud, being split into days. It carries on if this page is closed.";
      return head + ": " + num(j.done) + " of " + num(j.total) + " days read" + (j.bad && j.bad.length ? " (" + j.bad.length + " could not be read)" : "") + (j.status === "done" ? ", " + fmtTime(Date.parse(j.updated_at)) + "." : "");
    }
    const unit = j.kind === "reparse" ? "month" : "day", n = j.total, pl = x => x + " " + unit + (x === 1 ? "" : "s");
    const what = j.kind === "reparse" ? "Reading the kept day books again" : "Reading the day book" + (j.message && j.status !== "failed" ? " " + j.message : "");
    if (j.status === "done") return what + ": done, " + pl(j.done) + (j.bad && j.bad.length ? " (" + j.bad.length + " could not be read)" : "") + ", " + fmtTime(Date.parse(j.updated_at)) + ".";
    if (j.status === "failed") return what + ": stopped. " + (j.message || "");
    return what + " on FinCom’s server: " + j.done + " of " + pl(n) + (j.sealed ? "" : " handed over so far") + ". It carries on if this page is closed.";
  },
  async copyInto(b, bk, copy){ return this.copyPut(b, bk, copy, await this.copyRows(b, bk, copy)); },
  // ---------- Settings: computers and companies
  // speed round: the page's reads in three paces. o.auto (the page by itself, every 5 minutes while seen): the computers,
  // companies, stops, alerts and books' states; the releases, the rollback, the prefs, the member links, the self-checks
  // and the computers' apart columns once a page open (paneOpen) and on demand. No o (a person's Refresh, Check again, or
  // after an action here): all of it. Between, the computers' beats come from TLight's 30-second read (paneDevs) and the
  // beat channel
  paneOpen(){ const p = this.pane; p.onceAt = 0; if (!p.busy){ p.at = 0; this.paneTick(); } },
  paneTick(){
    if (!this.on() || !pollOk()) return;
    if (typeof TLight === "object") TLight.refresh();
    const p = this.pane;
    if (!p.busy && (p.devices === null || Date.now() - (p.at || 0) >= SLOW_MS)){ p.at = Date.now(); setTimeout(() => this.refreshPane({auto: true}), 0); }
  },
  stoppedAll(){ return Array.isArray(this.pane.stops) && !this.pane.noControl && this.pane.stops.some(s => !s.device_id && !s.cleared_at); },
  // the latest resume that holds for a computer (its own, or one for all computers, whichever is later): {by, at}, or null
  resumeFor(devId){
    const r = this.pane.resumes || {}, own = r[devId], all = r.all;
    if (own && all) return String(own.at || "") >= String(all.at || "") ? own : all;
    return own || all || null;
  },
  // item 10: the books of a computer's companies whose reading needs a fresh baseline (tally_sync_cursor.state), and the
  // ones cleared in the last week (who, when, the note): [{book, company, cur}]
  baselines(devId){
    const p = this.pane;
    if (!Array.isArray(p.cursors) || !p.cursors.length) return [];
    const cos = (p.companies || []).filter(c => c.device_id === devId), week = Date.now() - 7 * 86400000, out = [];
    (p.books || []).forEach(b => {
      if (!cos.some(c => c.company === b.company && (!c.client_id || !b.client_id || String(c.client_id) === String(b.client_id)))) return;
      const cur = p.cursors.find(x => x.book_id === b.book_id);
      if (!cur) return;
      if (cur.state === "needs_baseline" || (cur.cleared_at && Date.parse(cur.cleared_at) > week)) out.push({book: b.book_id, company: b.company, cur});
    });
    return out;
  },
  // next release (item e): under a computer, each of its companies' latest nightly self-check (tally_selfchecks):
  // [{book, company, row, old}], old when it ran more than two nights ago (Tally closed at night, or the bridge off). On a
  // shared computer key (2.3.0, one bridge per Windows user) each bridge's line shows the checks that bridge made
  selfChecks(devId, bridgeId){
    const rows = Array.isArray(this.pane.selfchecks) ? this.pane.selfchecks : [], seen = new Set(), out = [];
    rows.filter(r => r && r.device_id === devId && (!bridgeId || !r.bridge || r.bridge === bridgeId)).sort((a, b) => String(b.ran_at || "").localeCompare(String(a.ran_at || ""))).forEach(r => {
      const k = r.book_id || r.company || "";
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push({book: r.book_id || "", company: String(r.company || ""), row: r, old: !!r.ran_at && Date.now() - Date.parse(r.ran_at) > 2 * 86400000});
    });
    return out.sort((a, b) => a.company.localeCompare(b.company));
  },
  // a request's line: "vouchers 1.2 s at 15:34"
  reqSay(q){ if (!q || !q.kind) return ""; const ms = Number(q.ms) || 0; return q.kind + " " + (ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s") + (q.at ? " at " + tallyHm(q.at) : ""); },
  // (audit 22-Nov-2026: changesOnly, releaseIdentity, linkMember, postSettings, trialTools and recorderSource, called
  // by the Tally page only, are app/src/lib/tallyActs.js's, to keep legacy.js within its budget)
  async readStop(r){
    const all = !r, where = all ? "every computer" : "the Tally computer";
    const a = await askConfirm({title: all ? "Stop reading Tally on all computers?" : "Stop reading Tally on the Tally computer?", ok: "Stop reading",
      body: "<p>FinCom Bridge on " + esc(where) + " stops reading Tally at its next heartbeat (within 30 seconds). Posting to Tally goes on. Reading starts again only when an owner presses Resume reading.</p>" +
        '<div class="bk-form one"><label><span>Why (shown on the Tally page and by the bridge)</span><input id="readStopWhy" maxlength="300" placeholder="Stopped from FinCom"></label></div>',
      read: () => ({why: ((document.getElementById("readStopWhy") || {}).value || "").trim()})});
    if (!a || !a.ok) return;
    await this.control("tally_read_stop", {p_device: all ? null : r.device.id, p_reason: (a.data && a.data.why) || ""}, "Reading stopped on " + where + "; it stops within 30 seconds.");
  },
  // review of 01-Oct-2026: the day books kept in the cloud, read again by FinCom's cloud with today's reading (the party's
  // GSTIN, the place of supply, HSN and rate on lines were not kept before). One month a call; owners only. Nothing is
  // asked of the computer with Tally
  async reparse(cid){
    // review of 01-Oct-2026: what happened stays on the screen (p.rp), not only in a toast. "Read again" is said only
    // when FinCom's cloud answered for each month with the days it read; an answer of another shape, no months kept, or
    // no day read at all is an error on the screen. The line names the cloud asked, so a wrong address shows
    const co = S.companies[cid] || {name: "This client"};
    const p = this.pane; p.rp = p.rp || {};
    let host = ""; try { host = new URL(this.ingestUrl()).host.split(".")[0]; } catch (e){}
    if (p.rp[cid] && p.rp[cid].busy){ toast("Already reading " + co.name + "’s kept day books again."); return; }
    // fast-sync: handed to the server's queue (a month a piece); it carries on if this page is closed
    try {
      const j = await TCloudUp.post({kind: "reparse_queue"}, {client: cid});
      if (j && j.job){ p.rp[cid] = {job: j.job, months: j.months, host, at: new Date().toISOString()}; this.done[j.job] = "queued"; await this.jobsLoad(cid); toast(co.name + ": the server reads the " + j.months + " months of kept day books again; it carries on if this page is closed."); render(); return; }
    } catch (e){ if (/not allowed|owner/i.test(String(e && e.message))){ p.rp[cid] = {err: (e && e.message) || String(e), n: 0, host}; render(); return; } }   // no queue yet: read again as before
    let month = null, n = 0, bad = 0, total = 0, calls = 0;
    const seen = new Set();
    try {
      do {
        p.busy = "Reading " + co.name + "’s kept day books again" + (month ? " (" + FC.monthLabel(month) + ")" : "") + "…"; p.rp[cid] = {busy: true, n, months: calls, host}; render();
        const j = await TCloudUp.post({kind: "reparse", month}, {client: cid});
        calls++;
        if (!j || j.ok !== true || !Array.isArray(j.done) || !("next" in j)) throw new Error("FinCom's cloud (" + host + ") gave an answer that is not a re-read; nothing was read. Its function may be out of date.");
        if (!j.months) throw new Error("FinCom's cloud (" + host + ") keeps no day books for this client; nothing was read.");
        if (j.month){ if (seen.has(j.month)) throw new Error("FinCom's cloud answered " + j.month + " twice; stopped."); seen.add(j.month); }
        n += j.done.length; bad += (j.bad || []).length; total = j.months || total; month = j.next;
        if (calls > 240) throw new Error("More than 240 months; stopped.");
      } while (month);
      if (!n) throw new Error("No day was read (" + total + " months kept" + (bad ? ", " + bad + " days could not be read" : "") + ").");
      p.busy = ""; p.rp[cid] = {n, bad, months: total, at: new Date().toISOString(), host};
      toast(co.name + ": " + n + " days of " + total + " months read again" + (bad ? ", " + bad + " could not be read" : "") + ". Open the client again to see them.");
      const s = this.st[cid]; if (s) s.at = 0;
    } catch (e){ p.busy = ""; p.rp[cid] = {err: (e && e.message) || String(e), n, host}; toast("Could not read the kept day books again: " + ((e && e.message) || e)); }
    render();
  },
  // review of 01-Oct-2026: "Send ledgers and groups now": the Tally computer reads every ledger and group and sends
  // them (bridge 1.14.8), asked the way Update from Tally is: through the bridge here, or through the cloud's heartbeat
  async sendLedgers(cid){
    const here = typeof Bridge === "object" && Bridge.on() && Bridge.up();
    try {
      // review of 01-Oct-2026: asked through the cloud too, always: the bridge here may keep another company, or this
      // may not be the computer that keeps this client's books
      if (here){ try { await LK.keepSet({now: true}, "Asked the bridge here to read every ledger and group from Tally and send them."); } catch (e){} }
      const j = await this.rpc("tally_want_update", {p_client: cid});
      toast(j && j.ok ? "The Tally computer is asked to send every ledger and group; it starts within a minute (Tally must be open there). Press What is in the cloud? after two minutes." : here ? "Asked the bridge here. No other Tally computer is linked to this client." : "No Tally computer is linked to this client yet.");
    } catch (e){ toast("Could not ask the Tally computer: " + ((e && e.message) || e)); }
    setTimeout(() => this.groupStatus(cid), 1500);
  },
  // what of the client's ledgers is in the cloud: groups, and ledgers with a group
  async groupStatus(cid){
    const p = this.pane; p.gs = p.gs || {};
    try {
      const bk = (await this.status(cid, true) || []).find(b => b.from); if (!bk){ p.gs[cid] = {none: true}; render(); return; }
      // a twin kept from a trial balance file (merged_into, migration-9) is not a ledger of its own; Profit & Loss A/c has
      // no group in Tally either
      const [g, led] = await Promise.all([this.restAll("tally_groups?select=name&book_id=eq." + bk.book).catch(() => []), this.restAll("tally_ledgers?select=name,parent&merged_into=is.null&book_id=eq." + bk.book).catch(() => [])]);
      const own = led.filter(l => l.name !== "Profit & Loss A/c");
      p.gs[cid] = {groups: g.length, ledgers: own.length, grouped: own.filter(l => l.parent).length, pl: own.length < led.length, at: new Date().toISOString()};
    } catch (e){ p.gs[cid] = {err: (e && e.message) || String(e)}; }
    render();
  },
});
// ---- from src/js/52-routes.js
function detailOpen(k){ return S.detail && S.detail.k === k && S.detail.at === Route.of() ? S.detail.id : null; }
// ---- from src/js/57-ledger-check.js
Object.assign(LedPage, {
  exampleSay(x){ if (!x) return ""; const d = /^\d{8}$/.test(String(x.date || "")) ? fmtDate(tallyDate(x.date)) : fmtDate(String(x.date || "").slice(0, 10));
    return [x.type, x.no].filter(Boolean).join(" ") + " · " + d + " · " + money(x.amt); },
  // the other ledgers (not tax), most used first: one can be marked as tax with Change
  others(b){
    const main = new Set(this.main(b).map(r => r.n));
    return Object.entries(b.map || {}).filter(([n]) => !main.has(n)).sort((x, y) => (y[1].n || 0) - (x[1].n || 0) || x[0].localeCompare(y[0])).map(([n]) => this.line(b, n));
  },
  // "Please check": a confirmed ledger the check reads otherwise; a confirmed name-guess no entry uses yet, which would
  // count as tax once used (confirmed before 2.4.1 in a batch, not on its own row, and Tally's master does not say GST or
  // TDS). "Keep mine" puts one away (m.kept) until the check reads it otherwise again
  review(b){
    const out = [], info = b.ledInfo || {};
    Object.entries(b.map || {}).sort((x, y) => x[0].localeCompare(y[0])).forEach(([n, m]) => {
      if (!m.ok) return;
      const s = this.checkOf(b, n), mine = this.says(this.ans(m)), k = m.kept || {};
      if (s && m.what && !this.same(s, m)){ const cs = this.says(s); if (k.check !== cs) out.push({n, kind: "differs", m, mine, check: s, checkSays: cs, ex: this.example(b, n)}); return; }
      if (this.taxW(m.what) && !((m.n || 0) > 0) && !/^(row|change|check|agree)$/.test(m.okHow || "") && !/^(GST|TDS|TCS)$/i.test(String((info[n] || {}).taxType || "")) && !m.kept)
        out.push({n, kind: "unused", m, mine, check: s, checkSays: s ? this.says(s) : "", ex: null});
    });
    return out;
  },
  // each its own step, saved at once (never a draft), with Undo
  step(b, text, names, fn){
    const was = this.before(b, names);
    Drafts.direct(() => { b.map = b.map || {}; fn(was); this.dirty(b); saveBooks(); }, {bypass: true});
    S.ledUndo = {cid: b.cid, text, list: was};
    render();
  },
  keepMine(b, n){
    const m = (b.map || {})[n]; if (!m) return;
    const s = this.checkOf(b, n), cs = s && !this.same(s, m) ? this.says(s) : "unused";
    this.step(b, "Kept as you confirmed: " + n + ".", [n], (was) => { m.kept = {by: whoAmI(), at: new Date().toISOString(), check: cs}; m.prev = was[0][1]; });
  },
  useCheck(b, n){
    const s = this.checkOf(b, n); if (!s) return;
    this.step(b, "Changed to the check’s answer: " + n + ".", [n], (was) => {
      const m = b.map[n] = b.map[n] || {n: 0};
      LedMaster.applyWhat(m, s.what);
      if (LedMaster.isGst(s.what)){ m.tax = s.tax || m.tax; m.side = s.side || m.side; if (s.rate) m.gstRate = s.rate; }
      if (LedMaster.isTds(s.what)){ m.section = s.section || ""; if (s.rate) m.rate = s.rate; }
      m.why = (s.ev || []).map(e => LedCheck.SRC[e.src] + ": " + e.say).join("; ");
      LedMaster.confirm(b, [n], true); m.okHow = "check"; delete m.kept; m.prev = was[0][1];
      const it = ((b.ledCheck || {}).items || {})[n]; if (it){ it.okSig = LedCheck.sig(LedCheck.usage(b, [n])[n]); it.okAt = m.okAt; it.okBy = m.okBy; }
    });
  },
  // put ledgers back as they were (Undo); a ledger that was not in the map is taken out of it again
  restore(b, list){
    Drafts.direct(() => {
      const items = (b.ledCheck || {}).items || {};
      list.forEach(([n, prev]) => {
        // (next-gst-fixhere: the HSN/SAC typed on GST › What to fix is not part of the ledger's Undo: the one now is kept)
        const cur = (b.map || {})[n] || {}, used = cur.n || 0, hf = cur.hsnFix ? {hsnFix: cur.hsnFix} : {};
        if (prev){ const o = b.map[n] = Object.assign(JSON.parse(JSON.stringify(prev)), {n: used}); delete o.hsnFix; Object.assign(o, hf); } else if (hf.hsnFix) b.map[n] = Object.assign({n: used}, hf); else delete b.map[n];
        if (items[n]) items[n].state = prev && prev.ok ? "confirmed" : "pending";
      });
      this.dirty(b); saveBooks();
    }, {bypass: true});
  },
  // a confirmed row's own Undo: what it was before it was confirmed or changed (kept on the ledger); one confirmed before
  // 2.4.1 is only not confirmed any more
  undoRow(b, n){
    const m = (b.map || {})[n]; if (!m) return;
    const prev = m.prev !== undefined ? m.prev : Object.assign(this.bare(m), {ok: false, okAt: undefined, okBy: undefined, okHow: undefined, prev: undefined});
    this.restore(b, [[n, prev]]);
    if (S.ledUndo && (S.ledUndo.list || []).some(x => x[0] === n)) S.ledUndo = null;
    render();
  },
  undoLast(b){ const u = S.ledUndo; if (!u || u.cid !== b.cid) return; S.ledUndo = null; this.restore(b, u.list || []); toast("Undone."); render(); },
  // two ledgers with one GSTIN; a PAN that is not the one inside the ledger's GSTIN. From the masters read and the
  // bridge's ledger list; "Fine as it is" (b.ledOk) puts one away
  conflicts(b, cid){
    const all = {}, ok = b.ledOk || {}, out = [];
    const add = (n, g, p) => { if (!n) return; const x = all[n] = all[n] || {n, gstin: "", pan: ""}; g = String(g || "").toUpperCase().trim(); p = String(p || "").toUpperCase().trim(); if (g && !x.gstin) x.gstin = g; if (p && !x.pan) x.pan = p; };
    Object.entries(b.ledInfo || {}).forEach(([n, i]) => add(n, i && i.gstin, i && i.pan));
    Object.entries(b.gstins || {}).forEach(([n, g]) => add(n, g, ""));
    Object.entries(b.pans || {}).forEach(([n, p]) => add(n, "", p));
    if (typeof Ledgers === "object" && cid) Ledgers.list(cid).forEach(l => { if (l) add(l.name, l.gstin, l.pan); });
    const own = new Set([].concat((typeof GSTR === "object" && GSTR.gstins ? GSTR.gstins(b) : []) || [], [((CO(cid) || {}).gstin || "")]).map(g => String(g || "").toUpperCase()));
    const by = {};
    Object.values(all).forEach(x => { if (GSTIN_RE.test(x.gstin) && !own.has(x.gstin)) (by[x.gstin] = by[x.gstin] || []).push(x.n); });
    Object.keys(by).sort().forEach(g => { const ns = by[g].sort((x, y) => x.localeCompare(y)); if (ns.length < 2 || ok["gstin:" + g]) return;
      out.push({key: "gstin:" + g, kind: "gstin", names: ns, text: "GSTIN " + g + " is on " + ns.length + " ledgers: " + ns.join(", ") + ". If they are one party, merge them in Tally; if not, correct the GSTIN in Tally."}); });
    Object.values(all).sort((x, y) => x.n.localeCompare(y.n)).forEach(x => {
      if (!GSTIN_RE.test(x.gstin) || !PAN_RE.test(x.pan) || x.gstin.slice(2, 12) === x.pan || ok["pan:" + x.n]) return;
      out.push({key: "pan:" + x.n, kind: "pan", names: [x.n], text: x.n + ": PAN " + x.pan + " is not the PAN inside its GSTIN " + x.gstin + " (" + x.gstin.slice(2, 12) + "). Correct it in Tally; the TDS returns use the PAN."}); });
    return out;
  },
  fine(b, key){ Drafts.direct(() => { (b.ledOk = b.ledOk || {})[key] = {by: whoAmI(), at: new Date().toISOString()}; saveBooks(); }, {bypass: true}); render(); },
  // "2 min ago", "3 h ago", "on 07-Oct-2026 10:05"
  ago(at){
    const t = Date.parse(String(at || "")); if (!t) return "";
    const min = Math.max(0, Math.round((Date.now() - t) / 60000));
    return min < 1 ? "just now" : min < 60 ? min + " min ago" : min < 24 * 60 ? Math.floor(min / 60) + " h ago" : "on " + fmtDateTime(t);
  },
  rows(b){
    const c = this.ensure(b), info = b.ledInfo || {}, names = new Set();
    Object.entries(b.map || {}).forEach(([n, m]) => { if (LedMaster.taxLike(n, m, info[n])) names.add(n); });
    (c.names || []).forEach(n => names.add(n));
    return Array.from(names).sort((x, y) => x.localeCompare(y)).map(n => this.row(b, n));
  },
  row(b, n){
    const has = !!(b.map && b.map[n]), m = has ? b.map[n] : {}, it = ((b.ledCheck || {}).items || {})[n], ok = !!m.ok, cp = it ? LedCheck.pick(it) : null;
    // the ledger master's answer (what the returns use) wherever it has one; the check's for a ledger it alone found, or
    // one the master has no answer for
    const fromCheck = !!(cp && (!has || (!m.what && !ok)));
    const p = fromCheck ? cp : {what: m.what || "", side: m.side || "", tax: m.tax || "", rate: LedMaster.isGst(m.what) ? m.gstRate : m.rate, section: m.section || "",
      conf: ok ? "high" : cp && this.same(cp, m) ? cp.conf : "medium", ev: cp ? cp.ev : [], fromAi: false};
    // the check reads it otherwise: said under Why (its answer is taken only with "Confirm the check's sure answers")
    const alt = cp && has && !ok && !this.same(cp, m) ? this.says(cp) : "";
    const kind = LedMaster.isGst(p.what) ? "gst" : LedMaster.isTds(p.what) ? "tds" : "none";
    let unclear = "";
    if (!ok){
      if (!p.what || (p.what === "none" && LedMaster.taxLike(n, null, (b.ledInfo || {})[n]) && !(cp && cp.what === "none" && cp.conf !== "low")) || (fromCheck && p.conf === "low" && !p.fromAi)) unclear = "FinCom could not tell what this ledger is";
      else if ((p.what === "tds_payable" || p.what === "tcs_payable") && !p.section) unclear = "a TDS ledger without its section";
      else if (/^(gst|gst_rcm|gst_import)$/.test(p.what) && (!p.tax || !p.side)) unclear = "a GST ledger whose head (CGST, SGST, IGST) or side (input, output) is not known";
    }
    return {n, m, it, ok, fromCheck, p, alt, kind, unclear, group: ((b.ledInfo || {})[n] || {}).group || (b.under || {})[n] || "", why: m.why || ""};
  },
  // Confirm on a row: the ledger confirmed as the row says (the master's answer, as its Confirm did); a ledger only the
  // check found goes into the master with the check's answer. A confirm is its own step: saved at once. The check's
  // "only confirmed ledgers count" switch is still set only by "Confirm the check's sure answers" (lcConfirm)
  confirm(b, names, how){
    const rows = [].concat(names || []).map(n => this.row(b, n)).filter(r => !r.ok && (r.fromCheck || (b.map && b.map[r.n])));
    if (!rows.length) return 0;
    const was = this.before(b, rows.map(r => r.n));
    Drafts.direct(() => {
      b.map = b.map || {};
      rows.filter(r => r.fromCheck).forEach(r => { const p = r.p, m = b.map[r.n] = b.map[r.n] || {n: 0};
        LedMaster.applyWhat(m, p.what || "none");
        if (LedMaster.isGst(p.what)){ m.tax = p.tax || m.tax; m.side = p.side || m.side; if (p.rate) m.gstRate = p.rate; }
        if (LedMaster.isTds(p.what)){ m.section = p.section || ""; if (p.rate) m.rate = p.rate; }
        m.why = (p.ev || []).map(e => LedCheck.SRC[e.src] + ": " + e.say).join("; "); });
      const names2 = rows.map(r => r.n), u = LedCheck.usage(b, names2);
      LedMaster.confirm(b, names2, true);
      names2.forEach(n => { const it = ((b.ledCheck || {}).items || {})[n]; if (it){ it.okSig = LedCheck.sig(u[n]); it.okAt = new Date().toISOString(); it.okBy = whoAmI(); it.state = "confirmed"; } });
      // 2.4.1: how it was confirmed, and what it was before (a row's Undo puts that back)
      was.forEach(([n, prev]) => { const m = b.map[n]; if (m){ m.okHow = how || "row"; m.prev = prev; } });
      this.dirty(b); saveBooks();
    }, {bypass: true});
    S.ledUndo = {cid: b.cid, text: rows.length === 1 ? "Confirmed: " + rows[0].n + "." : rows.length + " ledgers confirmed.", list: was};
    render();
    return rows.length;
  },
  // "Confirm all": the ledgers used in entries (n > 0), not confirmed, whose answer is the check's too
  agreeing(b){ return this.main(b).filter(r => r.has && !r.ok && r.used > 0 && r.agree).map(r => r.n); },
  confirmAgree(b){
    const names = this.agreeing(b); if (!names.length) return 0;
    this.confirm(b, names, "agree");
    S.ledUndo = Object.assign({}, S.ledUndo, {text: names.length === 1 ? "1 ledger confirmed." : names.length + " ledgers confirmed."});
    return names.length;
  },
  // a confirmed ledger now used differently: kept as confirmed, with its use now (the warning goes)
  // release-240 review M5: saved at once, as fine() (its own confirm step, not a draft)
  keepUse(b, n){ const it = ((b.ledCheck || {}).items || {})[n]; if (it) Drafts.direct(() => { it.okSig = LedCheck.sig(LedCheck.usage(b, [n])[n]); it.okAt = new Date().toISOString(); it.okBy = whoAmI(); saveBooks(); }, {bypass: true}); render(); },
});
// ---- from src/js/58-ledgers.js
Object.assign(Ledgers, {
  status(cid){
    cid = cid || S.coId;
    const h = this.cur(cid);
    // masters: the list is the ledger masters uploaded on Books (books()), not one held: the status line says the file
    const n = this.list(cid).length, masters = n > 0 && !this.held(cid).length;
    return {n, masters, at: h ? h.at || h.importedAt : "", src: h ? h.src : "", busy: !!this.busy[cid], err: this.err[cid] || ""};
  },
  // round 63 (the owner, 16-Oct-2026: "for a big company, upload the masters file"): Tally's List of Accounts exported as
  // XML (masters), read with the books' own reader (Books.importMasters). The list is this client's ledger list at once
  // (src "file"), and goes to FinCom's cloud through the existing upload_ledgers declared complete with its count
  // (migration-34: only then may the cloud mark a ledger missing from it; its guard keeps one with entries or an
  // opening). No figure moves: the book's own start and openings date are sent back as they are, and each ledger's
  // opening is the one the cloud holds (a ledger new to the cloud: none), never the masters' books-beginning opening.
  // Without a book in the cloud yet the list stays here, and the Tally computer's own read brings it later.
  async fromMasters(cid, file){
    const co = CO(cid);
    if (!co || !file) return {ok: false, err: "no client"};
    let fc = null; try { fc = await Books.fileCompany(file); } catch (e){}
    const linked = typeof tallyLinkOf === "function" ? (tallyLinkOf(co) || {}).company || "" : "";
    if (fc && fc.name && linked && ledNm(fc.name).toLowerCase() !== ledNm(linked).toLowerCase())
      return {ok: false, err: file.name + " is " + fc.name + "'s, not " + linked + "'s. Export List of Accounts from " + linked + "."};
    let res;
    try { res = await Books.importMasters(file); } catch (e){ return {ok: false, err: "Could not read " + file.name + ": " + ((e && e.message) || e)}; }
    const by = new Map();
    Object.entries(res.info || {}).forEach(([name, i]) => { const n = ledNm(name); if (!n || by.has(n.toLowerCase())) return;
      by.set(n.toLowerCase(), {name: n, group: ledNm((i && i.group) || ""), gstin: String((i && i.gstin) || "").toUpperCase(), pan: String((i && i.pan) || "").toUpperCase(),
        taxType: (i && i.taxType) || "", dutyHead: (i && i.dutyHead) || "", tdsNature: (i && i.tdsNature) || ""}); });
    const list = Array.from(by.values());
    if (!list.length) return {ok: false, err: file.name + " has no ledgers. In Tally: Gateway → Display More Reports → List of Accounts, then Alt+E → XML (masters)."};
    const parents = {}; Object.entries(res.groups || {}).forEach(([g, p]) => { if (g) parents[ledNm(g)] = ledNm(p || ""); });
    const now = new Date().toISOString();
    this.take(cid, {list, parents, at: now, srcAt: now, src: "file", file: file.name});
    let cloud = "";
    if (typeof TCloud === "object" && TCloud.on()){
      try { await TCloud.status(cid, true); } catch (e){}
      const bk = TCloud.has(cid) ? TCloud.book(cid) : null, d8 = (x) => String(x || "").replace(/-/g, "").slice(0, 8);
      if (bk && bk.book && /^\d{8}$/.test(d8(bk.from)) && /^\d{8}$/.test(d8(bk.openAsOn))){
        const open = new Map();
        try { (await TCloud.restAll("tally_ledgers?select=name,open&merged_into=is.null&book_id=eq." + encodeURIComponent(bk.book)) || []).forEach((r) => { if (r && r.name) open.set(ledNm(r.name).toLowerCase(), String(r.open == null ? 0 : r.open)); }); } catch (e){}
        const rows = list.map((l) => [l.name, l.group, open.get(l.name.toLowerCase()) || "0", l.gstin, l.pan]);
        const groups = Object.entries(parents).map(([g, p]) => [g, p]);
        try { await TCloudUp.post({kind: "upload_ledgers", from: d8(bk.from), openAsOn: d8(bk.openAsOn), complete: true, count: rows.length, ledgers: rows, groups, file: file.name}, {client: cid, company: linked || bk.company || tallyCoName(co)});
          cloud = "sent"; } catch (e){ cloud = "not sent: " + ((e && e.message) || String(e)); }
      } else cloud = "later";
    }
    render();
    return {ok: true, n: list.length, cloud};
  },
  // "1,110 ledgers from Tally · 02-Oct 10:56"
  when(at){ if (!at) return ""; const s = fmtDateTime(at); return s === "—" ? "" : s; },
  renamed(cid){ return this.list(cid || this.cid()).filter(l => l && l.renamed); },
  renamedOf(cid, name){ const k = String(name || "").toLowerCase(); return this.list(cid || this.cid()).find(l => l && l.renamed && l.name.toLowerCase() === k) || null; },
  // "Renamed in Tally from X on 02-Oct-2026: its saved choices were carried; confirm" (and the clash, when both names had one)
  CLASH_KEY: {map: "map", ledInfo: "ledger-info", gstins: "GSTIN", pans: "PAN"},
  renameLine(rn){
    if (!rn) return "";
    const day = rn.at ? (typeof fmtDate === "function" ? fmtDate(String(rn.at).slice(0, 10)) : String(rn.at).slice(0, 10)) : "";
    let s = (rn.merged ? "Merged in Tally with " : "Renamed in Tally from ") + (rn.from || "another name") + (day ? " on " + day : "") + ": its saved choices were carried; confirm";
    if (rn.clash.length) s += " (the new name already had a " + rn.clash.map(k => this.CLASH_KEY[k] || k).join(" and ") + " choice; the new name's stands)";
    return s;
  },
  // only an owner of the firm may confirm (the RPC refuses anyone else)
  // owners only, as tally_ledger_rename_confirm itself (a superadmin who is not an owner of the firm would be refused)
  canConfirmRename(){ return !!(S.account && ((S.account.me || {}).role === "owner")); },
  async confirmRename(cid, name){
    cid = cid || this.cid();
    const bk = typeof TCloud === "object" && TCloud.on() && TCloud.has(cid) ? TCloud.book(cid) : null;
    if (!bk || !bk.book){ toast("This client's ledgers are not in FinCom's cloud."); return null; }
    const key = cid + "|" + name;
    if (this.confirming && this.confirming[key]) return null;
    (this.confirming = this.confirming || {})[key] = true; render();
    try {
      const r = await TCloud.rpc("tally_ledger_rename_confirm", {p_book: bk.book, p_name: name});
      toast(name + ": the rename is confirmed.");
      // the list read again: the flag is cleared in the cloud, so the line goes
      await this.load(cid, {force: true});
      return r;
    } catch (e){ toast("Could not confirm: " + ((e && e.message) || String(e))); return null; }
    finally { delete this.confirming[key]; render(); }
  },
  groupOf(cid, name){ const ch = this.chain(cid || this.cid(), name); return ch.length ? ch[ch.length - 1] : ""; },
  // ---------- GST and TDS ledgers ----------
  // which tax a ledger is for: from the confirmed GST ledger check (S.books.map) first, Tally's own duty head next,
  // and its name only when neither says
  HEADS: {cgst: "CGST", sgst: "SGST", igst: "IGST", cess: "CESS"},
});
// ---- from src/js/59-post-preview.js
// a bill's ledgers on one line, the party first; a Round Off of nothing is left out
function postLedgerLine(e){
  const ls = (e.snapshot ? e.snapshot.lines : []).filter(l => l.ledger && !((l.role === "roundoff" || /^round\s*(ed\s*)?off\b/i.test(l.ledger)) && Math.abs(num(l.amt)) < 0.005));
  const order = {party: 0, expense: 1, gst: 2, "rcm-in": 2, "rcm-out": 2, tds: 3, roundoff: 4};
  return [...new Set(ls.slice().sort((a, b) => (order[a.role] ?? 1) - (order[b.role] ?? 1)).map(l => l.ledger))].join(" · ");
}
function goSetupFor(msg){ Smart.setReturn(); S.postStop = null; S.step = null; S.tab = /TDS/.test(msg) || /expense/.test(msg) ? "cotds" : "cotally"; render(); window.scrollTo(0, 0); }
// a failed posting of the cloud: one of the entries still to send is held live
function postJobHeld(j){
  if (typeof CloudJobs !== "object") return false;
  const ids = (CloudJobs.idsOf(j) || []).filter(id => !CloudJobs.inTally(j, id));
  return ids.some(id => postIdReleased(id, j.client_id) === false);
}
// what the row of a posting says beside Retry: the refusal of the last press, or the standing one (a deleted bill)
function postRetryWhy(j){ return (j && typeof CloudJobs === "object" && CloudJobs.refused && CloudJobs.refused[j.id]) || postRetryRefusal(j) || ""; }
// B4: the timing the bridge wrote on the job (tally_post_jobs.timing = {reqs: [{n, seconds, …}], secondsTotal}): "K requests, T s"
function postTimingWords(j){
  const t = j && j.timing;
  if (!t || typeof t !== "object") return "";
  const k = Array.isArray(t.reqs) ? t.reqs.length : num(t.reqs), s = t.secondsTotal != null ? num(t.secondsTotal) : (Array.isArray(t.reqs) ? t.reqs.reduce((a, q) => a + num(q.seconds), 0) : 0);
  if (!k && !s) return "";
  return k + (k === 1 ? " request, " : " requests, ") + (Math.round(s * 10) / 10) + " s";
}
// the owner's decision B (05-Oct-2026, migration 55): any member of the firm who may post (owner or staff: the cloud's
// can_write) settles a posting whose result is uncertain: "Mark posted" (a Tally id) and "Not in Tally - post again"
// (the FinCom Bridge looks in Tally first; nothing is sent until it finds the entry is not there). A reason is required;
// the name and time are kept. A superadmin who is not a member, or a viewer, does not
function postCanSettle(){ const r = S.account && (S.account.me || {}).role; return r === "owner" || r === "staff"; }
// a bill of the last run that Tally did not take: opened to be put right (the Errors tab's "Fix in bill →")
function postFixBill(id){
  const e = D().entries[id]; if (!e) return;
  S.step = null; S.tab = "invoices"; S.reviewTable = false; S.drawerOpen = false; S.filter = e.status; S.selected = id;
  render(); window.scrollTo(0, 0);
}
function postPreviewOne(kind, id){
  const co = CO(), row = postRows(co).find(r => r.kind === kind && r.id === id);
  if (row) postPreview(co, [row], {view: true});
}
// Back to review from the Post to Tally page, for any kind
function postBackToReview(kind, id){
  if (kind === "bill"){ billBack(id); return; }
  if (kind === "bank" && S.bank){ const r = S.bank.rows.find(x => x.id === id); if (r){ r.state = "attention"; r.userSet = false; saveBank({rows: true}); toast("Back in To review in Bank."); render(); } return; }
  if (kind === "sale" && S.sales){ const v = S.sales.list.find(x => x.id === id); if (v){ v.status = "review"; saveSales(); toast("Back in To review in Sales."); render(); } }
}
// ---- from src/js/62-post-reasons.js
// what "Show Tally's reply" opens: Tally's words and counts as they came
function postReplyRaw(r, it){
  if (!r && !it) return "";
  const parts = [];
  if (r){
    const c = ["created", "altered", "ignored", "exceptions", "errors"].filter(k => r[k] != null && r[k] !== "").map(k => k.toUpperCase() + " " + num(r[k]));
    if (c.length) parts.push(c.join(", "));
    if (r.lastVchId != null && r.lastVchId !== "") parts.push("LASTVCHID " + r.lastVchId);
    if (postLineWords(r)) parts.push(postLineWords(r));
    if (r.message) parts.push(postReasonText(r.message));
  }
  if (it && it.reason && !parts.includes(postReasonText(it.reason))) parts.push(postReasonText(it.reason));
  return parts.join("\n");
}
function postIsoOf(d){ const s = String(d || ""); return /^\d{8}$/.test(s) ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""; }
Object.assign(PostFlags, {
  // review M2: an owner restores any removal; another member only their own
  mayRestore(k){ const f = this.removed.get(k), me = (S.account && S.account.me) || {}; return !!f && (me.role === "owner" || (!!me.user_id && f.by === me.user_id)); },
  removeRows(keys, why){ return this.batches("tally_post_row_remove", keys, {p_why: why || ""}, keys.length + (keys.length === 1 ? " row moved" : " rows moved") + " to Removed. The entries in Tally are not affected."); },
});
// G. search: bill no., party, amount, Tally id (and FinCom's id)
function postRowHit(x, q){
  const n = String(q || "").trim().toLowerCase();
  if (!n) return true;
  const tid = x.st && x.st.id ? [x.st.id.vch, x.st.id.batchEnd].concat(x.st.id.ids || []) : [];
  const amt = x.d.amount ? [String(x.d.amount), typeof INR === "object" ? INR.format(x.d.amount) : ""] : [];
  const n2 = n.replace(/[₹,\s]/g, "");
  return [x.id, x.d.no, x.d.party].concat(tid, amt).some(v => v != null && v !== "" && String(v).toLowerCase().includes(n))
    || (!!n2 && /^\d+(\.\d+)?$/.test(n2) && amt.some(v => String(v).replace(/,/g, "").includes(n2)));
}
// ---- from src/js/60-choices.js
// a person takes a confirmation back (the owner, 14-Oct-2026: "if we want to unconfirm that, we can do that"): the value
// stays as a guess to confirm again, with who unconfirmed it and when; posting waits for a new Confirm (choiceUsable)
function choiceUnconfirm(co, key, opts){
  if (!co) return null;
  const was = choiceGet(co, key);
  if (!was || was.state !== "confirmed") return null;
  const now = new Date().toISOString(), who = (opts && opts.by) || choiceWho();
  const rec = {value: was.value || "", state: "guessed", by: who, at: now, why: "unconfirmed by " + who, unok: {by: who, at: now}, prev: {value: was.value || "", state: was.state, by: was.by || "", at: was.at || ""}};
  Drafts.direct(() => { choiceWrite(co, key, rec); if (!(opts && opts.nosave)) Store.saveCompany(co); }, {bypass: true});
  return rec;
}
// a person picked and confirmed the ledger of a bank account (the bank page, Bank accounts in Client setup)
function bankConfirmAccLedger(accId, v){
  const b = B(), co = CO(b ? b.cid : S.coId), a = choiceAcc(co, accId);
  if (!a) return false;
  const ex = exactLedger(v) || (hasLedgerList() ? "" : String(v || "").trim());
  if (!ex){ toast("“" + v + "” is not a Tally ledger. Choose one from the list."); return false; }
  // (the second review) checked when it is given: a ledger confirmed meanwhile for another account (another tab) is refused
  const used = typeof bankLedUsedWhy === "function" ? bankLedUsedWhy(co, accId, ex) : "";
  if (used){ toast(used); return false; }
  choiceConfirm(co, "bank:" + accId, ex);
  if (b && b.cid === co.id){ suggestAll(b.rows, true); saveBank({rows: true}); }
  toast("Tally ledger confirmed: " + ex + ".");
  render();
  return true;
}
// the ledger is confirmed for another bank account of the client: the words why it cannot be this one's, or ""
function bankLedUsedWhy(co, accId, name){
  const o = co && name ? bankLedOwner(co, {id: accId}, name, false) : null;
  return o ? name + " is already used for " + (o.bank || "Bank") + " ··" + (o.last4 || bankDigits(o.acct).slice(-4) || "?") + ": choose another ledger for this account." : "";
}
// ---- from src/js/61-recorder.js
Object.assign(Rec, {
  owner(){ return this.role() === "owner"; },
  // Save (tick null), Tick (true), Untick (false): tally_tieout_save(p_client, p_month, p_figures, p_fincom, p_tick)
  async tieSave(cid, month, vals, tick){
    const t = this.tieOf(cid), figs = {};
    for (const [k, label] of this.FIGS){
      const n = this.parse(vals[k]);
      if (Number.isNaN(n)){ t.msg[month] = {err: label + " must be a number."}; render(); return false; }
      figs[k] = n == null ? null : r2(n);
    }
    figs.note = String(vals.note || "").trim().slice(0, 300);
    const f = this.fincom(cid, month), fc = {};
    this.FIGS.forEach(([k]) => { fc[k] = f[k] == null ? null : f[k]; });
    t.msg[month] = {busy: true}; render();
    try {
      const r = await TCloud.rpc("tally_tieout_save", {p_client: cid, p_month: month, p_figures: figs, p_fincom: fc, p_tick: tick === undefined ? null : tick});
      if (r && r.ok === false) throw new Error(r.error || "It was not saved.");
      if (r && r.month) t.rows[String(r.month).slice(0, 10)] = r;
      t.msg[month] = {ok: tick === true ? "Saved and ticked." : tick === false ? "Saved; the tick is taken off." : "Saved."};
    } catch (e){
      t.msg[month] = {err: this.missing(e) ? "Tie-out: " + REC_NOT44 + "." : this.say(e)};
    }
    render();
    return true;
  },
  async lock(cid, month){
    const a = await askConfirm({title: "Lock " + GSTR.label(month.slice(0, 4) + month.slice(5, 7)) + "?", ok: "Lock the month",
      body: "<p>Changes made in Tally to entries of this month are held, not applied to FinCom’s copy, until you approve each one (Tally page → Sync activity → Apply now) or unlock the month.</p>" +
        '<div class="bk-form one"><label><span>Note (kept with the lock)</span><input id="lockNote" maxlength="300" placeholder="Why the month is locked"></label></div>',
      read: () => ({note: ((document.getElementById("lockNote") || {}).value || "").trim()})});
    if (!a || !a.ok) return;
    await this.lockCall(cid, month, "tally_month_lock", {p_client: cid, p_month: month, p_note: (a.data && a.data.note) || ""});
  },
  async unlock(cid, month){
    const a = await askConfirm({title: "Unlock " + GSTR.label(month.slice(0, 4) + month.slice(5, 7)) + "?", ok: "Unlock",
      body: "<p>Changes made in Tally to this month are applied to FinCom’s copy again as they come. Lines already held stay held until you apply them.</p>" +
        '<div class="bk-form one"><label><span>Note (optional)</span><input id="unlockNote" maxlength="300"></label></div>',
      read: () => ({note: ((document.getElementById("unlockNote") || {}).value || "").trim()})});
    if (!a || !a.ok) return;
    await this.lockCall(cid, month, "tally_month_unlock", {p_client: cid, p_month: month, p_note: (a.data && a.data.note) || ""});
  },
  // ---------------------------------------------------------------- H49-H51: Sync activity
  // 05-Oct-2026 (the owner's words): what was done in Tally, and what it means for the books. Never "synced": a line not
  // entered in the books says so, with the cloud's reason
  ACTS: {created: "Created", altered: "Altered", deleted: "Deleted", cancelled: "Cancelled", imported: "Imported", ledger_created: "Ledger created",
    ledger_altered: "Ledger altered", ledger_renamed: "Ledger renamed", ledger_deleted: "Ledger deleted"},
  // FinCom's own entry coming back from Tally: a line with a FinCom id (fid) or a short line (migration 45; read as fid / short
  // with the lines, or in the whole row a live line brings), or the cloud's words for it. Only its creation is FinCom's: a
  // later change to it in Tally is a person's (Altered)
  fromFincom(r){
    if (!r || !["created", "imported"].includes(String(r.event || ""))) return false;
    const p = (r.payload && typeof r.payload === "object") ? r.payload : {};
    const fid = r.fid || p.fid, short = r.short != null ? r.short : p.short;
    return !!fid || short === true || short === "true" || /^FinCom (posting|id) /.test(String(r.held_why || ""));
  },
  actWords(r){ return this.fromFincom(r) ? "Posted from FinCom" : (this.ACTS[r.event] || String(r.event || "")); },
  actOf(){
    const a = this.act, cid = S.syncClient || "";
    if (typeof Live === "object" && Live.want){ Live.want("rec"); Live.want("sync"); }    // next-db-load-2: Sync activity is on screen
    if (!a.rows && !("at" in a)) Object.assign(a, {rows: null, at: 0, busy: false, no44: false, err: "", cid: ""});
    if (typeof TCloud === "object" && TCloud.on() && !a.busy && (a.cid !== cid || !a.at || (Date.now() - a.at > (Live.recorderLive ? SLOW_MS : 60000) && pollOk()))){ a.at = Date.now(); a.cid = cid; setTimeout(() => this.actLoad(), 0); }
    return a;
  },
  filtered(f){
    const rows = this.sorted(), today = new Date().toDateString();
    if (f === "waiting") return rows.filter(r => r.state === "held" || r.state === "received" || r.state === "fetching");
    if (f === "held") return rows.filter(r => r.state === "held");
    if (f === "mismatch") return rows.filter(r => r.check && r.check.ok === false);        // the ledger check (F37-40): none yet
    if (f === "today") return rows.filter(r => r.received_at && new Date(r.received_at).toDateString() === today);
    return rows;
  },
  entry(r){
    if (/^ledger_/.test(String(r.event || ""))){ const l = [].concat(r.ledgers || [])[0]; return (l && (l.name || l.to || l.from)) || "a ledger"; }
    const head = [r.vch_type, r.vch_no].filter(Boolean).join(" ");
    return (head || "an entry") + (r.vch_date ? " · " + fmtDate(String(r.vch_date).slice(0, 10)) : "");
  },
  // bridge 2.3.1 (the owner's rule after review, 06-Oct-2026): an entry is held only when its lines do not total zero; any
  // other mismatch is entered with plain words for a person (tally-ingest's payload checkNotes, read as checks; a live row
  // carries its payload): "; to check: ..." after "Entered in the books"
  notesWords(r){
    const n = [].concat((r && (r.checks || (r.payload && r.payload.checkNotes))) || []).map(x => String(x || "").trim()).filter(Boolean);
    return n.length ? "; to check: " + n.join("; ") : "";
  },
  // a line's state in the owner's words (05-Oct-2026): "Entered in the books" for an applied line alone
  stateWords(r){
    const why = r.held_why ? ": " + pcScrub(r.held_why, "held") : "";
    switch (r.state){
      case "applied": return "Entered in the books" + this.notesWords(r);
      case "held": return "Received, not yet entered in the books" + why;
      case "received": return "Received, not yet entered in the books";
      // migration 196 (the owner, 13-Nov-2026: no entry is ever held): FinCom is bringing the entry from Tally by itself
      case "fetching": return "Being brought from Tally" + why;
      case "replaced": return "Replaced by a later line";
      case "duplicate": return "Already in the books";
      case "stale": return "An older change, not applied";
      case "failed": return "Not entered" + why;
      case "queued": return "Received, waiting in FinCom's queue";
      default: return "Not entered: " + String(r.state || "unknown state");
    }
  },
  // the Day Book upload for one day: Books -> From Tally with that day (Rec.uploadDays does it from a day to today)
  async uploadDay(cid, day){
    if (!cid || !day) return;
    S.dbFrom = day; S.dbTo = day;
    if (S.view !== "company" || S.coId !== cid) await openCompany(cid);
    S.dbFrom = day; S.dbTo = day;
    goClient("books:import");
  },
  resumeOn(g){ if (typeof TCloud === "object" && g && g.deviceId) TCloud.readResume({device: {id: g.deviceId}, computer: g.pc}); },
  // Apply now on every line of a group, one after another (the list's own Apply now, line by line)
  async releaseAll(lines){ for (const r of [].concat(lines || [])) if (r.state === "held") await this.release(r); },
  async release(r){
    const a = this.act;
    a.msg = {busy: true, id: r.id}; render();
    try {
      const j = await TCloud.rpc("tally_recorder_release_held", {p_line: num(r.id)});
      if (j && j.ok === false) a.msg = {err: "Line " + (j.line_id || r.id) + " is still held" + (j.why ? ": " + j.why : ".")};
      else a.msg = {ok: "Line " + ((j && j.line_id) || r.line_id || r.id) + ": " + this.stateWords({state: (j && j.state) || "applied"}) + (j && j.why ? " (" + pcScrub(j.why, "held") + ")" : "") + "."};
    } catch (e){ a.msg = {err: this.missing(e) ? "Apply now: " + REC_NOT44 + "." : this.say(e)}; }
    await this.actLoad();
  },
  // "Sales GBTS2627-09 · 12-Oct-2026"
  unkEntry(r){ return ([r.vtype, r.vno].map(x => String(x || "").trim()).filter(Boolean).join(" ") || "An entry") + (r.day ? " · " + fmtDate(String(r.day).slice(0, 10)) : ""); },
  // "9 ledgers used in Tally are not in FinCom yet (INPUT IGST, INPUT CGST, … · 327 entries)"
  unkHead(g){
    const n = g.ledgers.length, names = g.ledgers.slice(0, 2).map(x => x.n).join(", ") + (n > 2 ? ", …" : "");
    return (n === 1 ? "1 ledger used in Tally is" : n + " ledgers used in Tally are") + " not in FinCom yet (" + names + " \u00b7 " + this.unkN(g.entries) + ")";
  },
  unkN(k){ return k + (k === 1 ? " entry" : " entries"); },
  // can Tally's ledger list be read for this client now, and what to say beside the way to From Tally: {ok, kind, pc, text}
  unkCan(cid){
    const co = S.companies && S.companies[cid], name = (co && (co.tallyName || co.name)) || "this client's company";
    const l = co && typeof tallyLine === "function" ? tallyLine(co) : null, pc = (l && l.computer) || "the Tally computer";
    if (!l) return {ok: false, kind: "none", pc, text: "No Tally computer keeps this client's books yet: link one in Client setup → Tally."};
    if (l.state === "offline") return {ok: false, kind: "offline", pc, text: "Tally can't be read now: " + pc + " is offline. Once FinCom Bridge runs there again, use Books › From Tally."};
    if (l.state === "stopped") return {ok: false, kind: "stopped", pc, text: "Tally can't be read now: reading is stopped from FinCom on " + pc + (l.stop && l.stop.reason ? " (" + l.stop.reason + ")" : "") + ". An owner resumes it on the Tally page; then the ledgers come in and this line goes by itself."};
    if (l.state === "closed") return {ok: false, kind: "closed", pc, text: "Tally can't be read now: it is not open on " + pc + ". Open " + name + " in Tally there, then use Books › From Tally."};
    if (l.state === "paused") return {ok: true, kind: "paused", pc, text: "Background reading is paused on " + pc + ", so new ledgers do not come in by themselves. Update from Tally reads them once. To keep them coming: right-click the FinCom icon near the clock → Resume background reading."};
    if (l.state === "notanswering") return {ok: true, kind: "notanswering", pc, text: l.text + "; Update from Tally goes once Tally answers."};
    return {ok: true, kind: "open", pc, text: "Update from Tally on Books › From Tally reads Tally's ledger list on " + pc + "."};
  },
  clientAlerts(cid){ return this.alertsOf().filter(x => !x.read_at && cid && String(x.client_id || "") === String(cid)); },
  // the months of the copy's period ("YYYY-MM-01"), newest first: the cloud copy's dates, else the books read here
  months(cid){
    const bk = typeof TCloud === "object" ? TCloud.book(cid) : null, b = S.books && S.books.cid === cid ? S.books : null;
    const d8 = x => String(x || "").replace(/-/g, "").slice(0, 8);
    const from = [bk && d8(bk.from), b && d8((b.meta || {}).from)].filter(Boolean).sort()[0] || "";
    const to = [bk && d8(bk.to), b && d8((b.meta || {}).to)].filter(Boolean).sort().pop() || "";
    if (!from || !to || to < from) return [];
    return MIS.monthsOf(from, to).map(ym => ym.slice(0, 4) + "-" + ym.slice(4, 6) + "-01").reverse();
  },
  // the lines received or held more than 2 minutes ago, each with why it waits: the PC offline, Tally closed there, or
  // the cloud's own words (held_why)
  waiting(){
    const now = Date.now(), c = PcName.get().cache;
    return this.sorted().filter(r => (r.state === "received" || r.state === "held" || r.state === "fetching") && r.received_at && now - Date.parse(r.received_at) > 120000).map(r => {
      const d = this.devOf(r.device_id), x = this.rowWords(r, d, c), pc = x.pc;
      let why = x.why;
      if (!why && d){ const ds = devState(d, now); why = ds.bridge === "offline" || ds.bridge === "none" ? pcCap(pc) + " is offline" : ds.tally === "closed" ? "Tally not open on " + pc : ""; }
      else if (d && r.state === "received"){ const ds = devState(d, now); if (ds.bridge === "offline" || ds.bridge === "none") why = pcCap(pc) + " is offline"; else if (ds.tally === "closed") why = "Tally not open on " + pc; }
      return {r, why: why || "not yet entered in the books"};
    });
  },
  // {needs: [{key, kind, cid, company, day (yyyy-mm-dd), lines, text}], fetching: [{r, why}]}
  flow(){
    const needs = new Map(), fetching = [], c = PcName.get().cache;
    this.waiting().forEach(w => {
      const r = w.r, kind = this.needKind(r);
      if (!kind){ fetching.push(w); return; }
      const company = r.company || (((S.companies || {})[r.client_id] || {}).name) || "a company";
      const day = /^\d{4}-\d{2}-\d{2}/.test(String(r.vch_date || "")) ? String(r.vch_date).slice(0, 10) : istDay(r.received_at) || "";
      const dev = this.devOf(r.device_id), pc = this.rowWords(r, dev, c).pc;
      const key = kind + "|" + company + "|" + (kind === "readstop" ? pc : kind === "masters" || kind === "baseline" ? "" : day) + (kind === "other" ? "|" + (globalThis.pcHash || String)(r.held_why || "") : "");
      if (!needs.has(key)) needs.set(key, {key, kind, cid: r.client_id || "", company, day: kind === "readstop" || kind === "masters" || kind === "baseline" ? "" : day, pc, deviceId: r.device_id || "", lines: []});
      needs.get(key).lines.push(r);
    });
    const n = (k) => k + (k === 1 ? " entry" : " entries"), out = [...needs.values()].sort((a, b) => a.company.localeCompare(b.company) || b.day.localeCompare(a.day));
    out.forEach(g => {
      const k = g.lines.length, d = g.day ? fmtDate(g.day) : "", head = g.company + (d ? " · " + d : "") + ": ";
      const w = pcScrub(String(g.lines[0].held_why || ""), "held"), m = /^FinCom id (\S+)/.exec(w);
      g.text = head + (g.kind === "daybook" ? n(k) + " could not be read from Tally yet \u2014 FinCom brings " + (d || "that day") + " from Tally by itself"
        : g.kind === "dupid" ? n(k) + " carry FinCom id " + (m ? m[1] : "") + ", which is on another Tally entry already \u2014 check Tally for a double posting; FinCom then brings " + (d || "that day") + " by itself"
        : g.kind === "readstop" ? n(k) + " waiting: reading from Tally is stopped on " + g.pc + " \u2014 " + (this.role() === "owner" ? "Resume reading" : "an owner of the firm resumes it on the Tally page")
        : g.kind === "baseline" ? n(k) + " waiting: the company's starting point is not recorded \u2014 see the Tally page (the computer's More)"
        : g.kind === "masters" ? n(k) + " of a ledger with no GUID \u2014 read the ledgers again: From Tally \u2192 Tally ledgers"
        : g.kind === "locked" ? n(k) + (k === 1 ? " falls" : " fall") + " in a month locked in FinCom (" + w + ") \u2014 unlock the month in Tie-out; " + (k === 1 ? "it applies" : "they apply") + " then"
        : n(k) + " not yet entered in the books (" + (w || "held") + ") \u2014 Apply now once it is settled");
    });
    // bridge 2.4.0 (next-outbox; the coordinator, 08-Oct-2026: "nothing lost", shown): saves FinCom answered 'failed' again
    // and again; the bridge keeps them and sends them every 30 minutes, its beat says how many, since when and the oldest's
    // day. Through the one classifier (a held row in the bridge's words: daybook), one group per computer and company
    this.stuck().forEach(x => {
      const kind = this.needKind(this.stuckRow(x));
      if (!kind) return;
      const d = x.day ? fmtDate(x.day) : "", hm = /T(\d{2}:\d{2})/.exec(String(x.since || "")), k = num(x.n);
      out.push({key: kind + "|" + x.company + "|" + (x.day || "") + "|stuck|" + x.deviceId, kind, cid: this.clientOf(x.company), company: x.company, day: x.day || "", pc: x.pc, deviceId: x.deviceId, lines: [], stuck: true,
        text: x.company + (d ? " \u00b7 " + d : "") + ": " + k + (k === 1 ? " save" : " saves") + " from " + x.pc + " could not be stored in FinCom" + (hm ? " since " + hm[1] : "") +
          "; FinCom keeps trying by itself"});
    });
    // 2.4.0 review MEDIUM (next-renumber): the bridges' renumbering alerts are "Needs you" too (kind renumber), first
    const rn = this.renumberNeeds().filter(g => !S.syncClient || g.cid === S.syncClient);
    return {needs: rn.concat(out), fetching};
  },
  // the Day Book upload from a day to today: Books -> From Tally
  async uploadFrom(cid, day){
    if (!cid || !day) return;
    if (S.view !== "company" || S.coId !== cid) await openCompany(cid);
    S.dbFrom = day; S.dbTo = this.ymdLocal(Date.now());
    goClient("books:import");
  },
  // the lines a computer's bridge keeps because FinCom could not store them (its beat's recorderStuck), each
  // {company, n, since, day, pc, deviceId}
  stuck(){
    const seen = new Set(), out = [];
    [].concat((typeof TCloud === "object" && TCloud.pane.devices) || [], (typeof TLight === "object" && TLight.st.devs) || []).forEach(d => {
      if (!d || d.revoked || seen.has(d.id)) return;
      seen.add(d.id);
      const info = d.info || {}, b = info.beat || {};
      [].concat(b.recorderStuck || []).forEach(x => { if (x && x.company && num(x.n) > 0) out.push({company: String(x.company), n: num(x.n), since: x.since || "", day: x.day || "", pc: this.pcOf(d), deviceId: d.id}); });
    });
    return out;
  },
  // a stuck group as a held row in the bridge's words, so the one classifier (needKind) decides it
  stuckRow(x){ return {state: "held", object_guid: "", stuck: x, held_why: "could not be stored in FinCom; FinCom Bridge keeps it and sends it again every 30 minutes"}; },
  // the FinCom client a Tally company is linked to (its Tally name, else its name), "" when none here
  clientOf(company){
    const k = String(company || "").trim().toLowerCase(), c = Object.values(S.companies || {}).find(x => x && String(x.tallyName || "").trim().toLowerCase() === k)
      || Object.values(S.companies || {}).find(x => x && String(x.name || "").trim().toLowerCase() === k);
    return c ? c.id : "";
  },
  openTallyPage(){ tallyBasic(); S.tallyFocus = ""; S.tallyAdv = null; navHome("tally"); },
  // a client's own lines: the Tally page's Sync activity, for that client
  // filter: the list shown first ("held": the lines held, from the books' "not yet in these books" line)
  openActivity(cid, filter){ S.syncClient = cid || ""; S.syncFilter = filter || "all"; S.tallyTab = "activity"; this.act.at = 0; navHome("tally"); },
  // a client's books in FinCom's cloud (TCloud.st[cid].books[].book): its Books page asks for these books only (the
  // firm-wide list stops at 500 entries)
  unkBooks(cid){
    const st = cid && typeof TCloud === "object" && TCloud.st && TCloud.st[cid];
    return [...new Set([].concat((st && st.books) || []).map(b => b && b.book).filter(Boolean).map(String))].sort();
  },
  openOf(dev){
    const info = (dev && dev.info) || {}, s = new Set([].concat((info.beat || {}).open || []));
    Object.values(info.bridges || {}).forEach(b => [].concat((b && b.open) || []).forEach(n => s.add(n)));
    return [...s].filter(Boolean);
  },
  // a computer in words: its label ("Computer 2", "this computer"), never its name (next-fix-no-names); a line's own pc
  // (the cloud's) said with the label too
  // a line's computer and reason as shown (its label, the reason's names said as labels), kept with the line while the
  // computers stay the same (next-fix-no-names: thousands of held lines, every drawing)
  rowMemo: new WeakMap(),
  rowWords(r, d, c = PcName.get().cache){
    const h = this.rowMemo.get(r);
    if (h && h.c === c && h.d === d && h.w === r.held_why) return h;
    const x = {c, d, w: r.held_why, pc: this.pcOf(d, r.pc), why: pcScrub(r.held_why || "", "held")}; this.rowMemo.set(r, x); return x;
  },
  // Upload the Day Book for these days: Books -> From Tally with the Day Book's dates from gap.since (182: older.from) to today
  async uploadDays(cid, gap){
    S.dbFrom = this.ymdLocal(gap && ((gap.older || {}).from || gap.since || gap.last_match_at || gap.at) || Date.now()) || ""; S.dbTo = this.ymdLocal(Date.now());
    if (S.view !== "company" || S.coId !== cid) await openCompany(cid);
    goClient("books:import");
  },
  // ---------------------------------------------------------------- H54: the tie-out of a month
  FIGS: [["receivables", "Receivables"], ["payables", "Payables"], ["cash_bank", "Cash and bank"], ["profit", "Profit"], ["tb_total", "Trial balance total"]],
  tieOf(cid){
    const t = this.tie[cid] = this.tie[cid] || {rows: {}, locks: {}, msg: {}, at: 0, busy: false};
    if (typeof Live === "object" && Live.want) Live.want("sync");     // next-db-load-2: the tie-out is on screen
    if (typeof TCloud === "object" && TCloud.on() && !t.busy && !t.no44 && Date.now() - t.at > 60000){ t.at = Date.now(); setTimeout(() => this.tieLoad(cid), 0); }
    return t;
  },
  monthEnd(m){ const y = num(m.slice(0, 4)), mo = num(m.slice(5, 7)), last = new Date(y, mo, 0).getDate(); return m.slice(0, 4) + m.slice(5, 7) + String(last).padStart(2, "0"); },
  // FinCom's five figures at a month-end, from the books read here, by the helpers the books screens use (no working of
  // its own): receivables and payables Parties.position (customers in debit, suppliers in credit, as MIS, Reports and
  // Letters show them); cash and bank Audit.balances on the cash and bank ledgers (Audit.isCash, Audit.isBankL), as MIS's
  // run does; profit MIS.pl from the year's start (the profit after tax, as Tally's P&L shows the year so far); the trial
  // balance total LK.tbBooks (Look up's trial balance, its debit total; one that does not total is not given).
  // {receivables, payables, cash_bank, profit, tb_total, why: {figure: words when not available}}
  _fc: null,
  fincom(cid, month){ const it = this.fincomSteps(cid, month); let r; while (!(r = it.next()).done); return r.value; },
  // the same in steps (the tie-out works them out behind the page, app/src/screens/books/Tieout.jsx)
  *fincomSteps(cid, month){
    const b = S.books && S.books.cid === cid ? S.books : null, out = {why: {}};
    const na = (k, w) => { out[k] = null; out.why[k] = w; };
    if (!b || !(b.vouchers || []).length){ this.FIGS.forEach(([k]) => na(k, "the books are not open here")); return out; }
    const end = this.monthEnd(month), key = [cid, end, (b.vouchers || []).length, (b.tb || {}).at || "", b.mapV || 0, Object.keys(b.under || {}).length, typeof BOOKS_REV === "number" ? BOOKS_REV : 0].join("|");
    const memo = this._fc && this._fc.b === b ? this._fc.m : new Map();
    this._fc = {b, m: memo};
    if (memo.has(key)) return memo.get(key);
    const tryIt = (k, f) => { try { const v = f(); if (v && v.na) na(k, v.na); else out[k] = r2(v); } catch (e){ na(k, (e && e.message) || String(e)); } };
    let P = null;
    try { P = Parties.position(end); } catch (e){ P = {ok: false, why: (e && e.message) || String(e)}; }
    tryIt("receivables", () => P.ok ? P.owed : {na: P.why});
    tryIt("payables", () => P.ok ? P.youOwe : {na: P.why});
    yield;
    tryIt("cash_bank", () => {
      const tb = b.tb, fs = Audit.fyStart(end), base = tb && tb.from > fs && tb.from <= end ? tb.from : fs;
      const B = Audit.balances(base, end);
      if (!B.ok) return {na: B.why};
      const at = B.at(end);
      return Object.keys(at).filter(l => Audit.isCash(l) || Audit.isBankL(l)).reduce((s, l) => s + r2(-at[l]), 0);
    });
    yield;
    tryIt("profit", () => {
      const fs = Audit.fyStart(end);
      if (!MIS.covered(fs)) return {na: "the books here begin after " + fmtDate(tallyDate(fs))};
      return MIS.pl(fs, end).pat.t;
    });
    yield;
    tryIt("tb_total", () => {
      const T = LK.tbBooks(end);
      if (T.none) return {na: T.none};
      if (T.refused) return {na: "the trial balance here does not total (off by " + INR.format(T.off) + ")"};
      return T.dr;
    });
    memo.set(key, out);
    return out;
  },
  // a figure typed from Tally: "" -> null; "1,23,456.50", "-2,000", "(2,000)" -> numbers; anything else -> NaN
  parse(s){
    let t = String(s == null ? "" : s).replace(/[\s,₹]/g, "");
    if (!t) return null;
    let neg = false;
    if (/^\(.*\)$/.test(t)){ neg = true; t = t.slice(1, -1); }
    if (!/^[-+]?\d*\.?\d+$/.test(t)) return NaN;
    const n = Number(t);
    return neg ? -n : n;
  },
  async lockCall(cid, month, fn, args){
    const t = this.tieOf(cid);
    t.msg[month] = {busy: true}; render();
    try {
      const r = await TCloud.rpc(fn, args);
      if (r && r.ok === false) throw new Error(r.error || "It was not done.");
      t.msg[month] = {ok: fn === "tally_month_lock" ? (r && r.already ? "The month was locked already." : "Locked.") : "Unlocked."};
    } catch (e){ t.msg[month] = {err: this.missing(e) ? "Month locks: " + REC_NOT44 + "." : this.say(e)}; }
    await this.tieLoad(cid);
  },
  async actLoad(){
    const a = this.act, cid = S.syncClient || "";
    a.busy = true; a.cid = cid;
    try {
      const rows = await Cloud.api("tally_recorder_lines?select=id,client_id,book_id,device_id,pc,company,line_id,event,object_guid,alter_id,vch_type,vch_no,vch_date,saved_at,received_at,applied_at,state,held_why,ledgers,fid:payload->>fid,short:payload->>short,checks:payload->checkNotes" +
        "&firm_id=eq." + encodeURIComponent(this.firm()) + (cid ? "&client_id=eq." + encodeURIComponent(cid) : "") + "&order=received_at.desc&limit=200");
      a.rows = [].concat(rows || []); a.no44 = false; a.err = "";
    } catch (e){ if (this.missing(e)){ a.no44 = true; a.rows = []; } else a.err = this.say(e); }
    a.busy = false; a.at = Date.now(); render();
  },
  sorted(){ return [].concat(this.act.rows || []).sort((x, y) => String(y.received_at || "").localeCompare(String(x.received_at || "")) || num(y.id) - num(x.id)); },
});
// ---- from src/js/65-tds-challans.js
Object.assign(TDSCH, {
  /* ---------- Tally bill-wise ---------- */
  // the deductions a payment voucher pays bill-wise: its TDS-ledger lines' Agst Ref names, met with the New Ref the
  // deduction put on the same ledger
  billIndex(){
    const b = S.books || {}, idx = {};
    (b.vouchers || []).forEach(v => (v.ent || []).forEach(e => {
      if (!(e.a > 0) || !e.b || Books.ledgerOf(e.l).kind !== "tds_payable") return;
      e.b.forEach(([name, type]) => { if (/new/i.test(type || "") && name) (idx[e.l + "\u0001" + String(name).trim().toUpperCase()] = idx[e.l + "\u0001" + String(name).trim().toUpperCase()] || []).push(v.id + "|" + e.l); });
    }));
    return idx;
  },
  billLinks(v, idx){
    const out = [];
    if (!v) return out;
    (v.ent || []).forEach(e => {
      if (!(e.a < 0) || !e.b || Books.ledgerOf(e.l).kind !== "tds_payable") return;
      e.b.forEach(([name, type]) => { if (/agst/i.test(type || "") && name) (idx[e.l + "\u0001" + String(name).trim().toUpperCase()] || []).forEach(id => { if (!out.includes(id)) out.push(id); }); });
    });
    return out;
  },
  // how many deductions a Tally payment voucher pays bill-wise (shown beside it before it is a challan)
  billCount(vid){ const v = ((S.books || {}).vouchers || []).find(x => x.id === vid); return this.billLinks(v, this.billIndex()).length; },
  // the Payment History table (CSV or Excel), as rows of cells
  fromTable(aoa){
    const H = [["cin", /^cin\b|challan identification/i], ["bsr", /bsr/i], ["serial", /challan\s*(serial|no|number)|^serial/i], ["date", /date\s*of\s*deposit|deposit\s*date|tender\s*date|payment\s*date|paid\s*on|^date/i],
      ["minor", /minor\s*head|type\s*of\s*payment/i], ["section", /nature\s*of\s*payment|section|^nature/i], ["surcharge", /surcharge/i], ["cess", /cess/i],
      ["interest", /interest/i], ["penalty", /penalty/i], ["fee", /fee|234e/i], ["others", /^others?$/i], ["total", /total/i], ["tax", /^(basic\s*)?(income\s*)?tax(\s*amount)?(\s*\(.*\))?$/i]];
    const at = aoa.findIndex(r => (r || []).some(x => /bsr|^cin\b/i.test(String(x || "").trim())));
    if (at < 0) return [];
    const head = aoa[at].map(x => String(x || "").trim()), col = {};
    head.forEach((h, i) => { const hit = H.find(([k, re]) => !(k in col) && re.test(h)); if (hit) col[hit[0]] = i; });
    return aoa.slice(at + 1).map(r => {
      const x = {};
      Object.keys(col).forEach(k => { x[k] = (r || [])[col[k]]; });
      return this.make(x);
    }).filter(Boolean);
  },
  // a challan receipt PDF's text (the e-filing portal's e-Pay Tax receipt, or a bank's counterfoil)
  fromText(text){
    const t = String(text || "").replace(/₹/g, "Rs. ");
    const get = (re) => { const m = t.match(re); return m ? m[1].trim() : ""; };
    const amt = (label) => get(new RegExp("(?:^|\\n)\\s*(?:[A-F]\\s+)?" + label + "[^\\n\\d]*?([\\d,]+\\.\\d{2}|[\\d,]+)", "i"));
    const x = {
      cin: get(/\bCIN\s*(?:No\.?)?\s*[:\-]?\s*([0-9 ]{20,24})/i), bsr: get(/BSR\s*code\s*[:\-]?\s*(\d{7})/i),
      serial: get(/Challan\s*(?:Serial\s*)?(?:No\.?|Number)\s*[:\-]?\s*(\d{1,6})\b/i),
      date: get(/(?:Date\s*of\s*Deposit|Tender\s*Date|Deposit\s*Date)\s*[:\-]?\s*([0-9]{1,2}[-\/. ][A-Za-z0-9]{2,9}[-\/. ,]+\d{4})/i),
      minor: get(/Minor\s*Head\s*[:\-]?\s*([^\n]*)/i), section: get(/(?:Nature\s*of\s*Payment|Section)\s*[:\-]?\s*([^\n]*)/i),
      tax: amt("Tax(?!\\s*Breakup)(?!\\s*Applicable)"), surcharge: amt("Surcharge"), cess: amt("(?:Education\\s*)?Cess"), interest: amt("Interest"),
      penalty: amt("Penalty"), fee: amt("Fee(?:\\s*under\\s*section\\s*234E)?"), total: amt("Total(?:\\s*\\([^)]*\\))?")
    };
    if (x.cin) x.cin = x.cin.replace(/\s/g, "").slice(0, 20);
    const c = this.make(x);
    return c ? [c] : [];
  },
  async readFile(f){
    const name = String(f.name || "").toLowerCase();
    if (/\.pdf$/.test(name) || f.type === "application/pdf"){
      const pdf = await getPdf(f); let text = "";
      for (let i = 1; i <= Math.min(pdf.numPages, 6); i++){ try { text += pageTextLines(await (await pdf.getPage(i)).getTextContent()) + "\n"; } catch (e){} }
      // a PDF of many receipts: each page on its own
      const pages = text.split(/(?=Challan\s*Receipt|ITNS\s*No)/i).filter(s => /BSR|CIN/i.test(s));
      return [].concat(...(pages.length ? pages : [text]).map(s => this.fromText(s)));
    }
    if (/\.csv$|\.txt$/.test(name) && !/\.xlsx?$/.test(name)){
      const text = await f.text();
      return this.fromTable(this.csv(text));
    }
    await ensureXlsx();
    const wb = xlsxBook(await f.arrayBuffer());
    return [].concat(...wb.SheetNames.map(s => this.fromTable(xlsxRows(wb.Sheets[s]))));
  },
  async upload(files){
    const list = Array.from(files || []);
    if (!list.length || !S.books) return null;
    let read = [], bad = [];
    for (const f of list){
      try { const got = await this.readFile(f); if (got.length) read = read.concat(got); else bad.push(f.name); } catch (e){ bad.push(f.name); }
    }
    const r = this.add(read);
    const props = typeof TDSMatch === "object" && S.tdsFy && S.tdsQ ? TDSMatch.suggestNow(S.tdsView === "return" ? S.tdsForm || "26Q" : "26Q", S.tdsFy, S.tdsQ) : [], exact = props.filter(p => /exact/.test(p.words)).length;
    toast((r.added ? r.added + " challan" + (r.added === 1 ? "" : "s") + " added" : "No new challan") + (r.updated ? ", " + r.updated + " filled in" : "") +
      (r.linked ? ", " + r.linked + " matched to Tally payments" : "") + (r.placed ? ", " + r.placed + " with matches suggested on " + (r.placed === 1 ? "its return" : "their returns") : "") + "." + (props.length ? " " + props.length + " suggestion" + (props.length === 1 ? "" : "s") + " to confirm on Challans" + (exact ? " (" + exact + " exact)" : "") + "." : "") +
      (bad.length ? " Nothing read from " + bad.slice(0, 3).join(", ") + (bad.length > 3 ? " and " + (bad.length - 3) + " more" : "") + "." : ""));
    render();
    return Object.assign({read: read.length, bad}, r);
  },
  // the deductions of one return: 26Q (Form 140), 27Q (144), 27EQ (143), or the 192 the books carry for 24Q (138)
  formRows(form){ return form === "24Q" ? TDS.salaryRows() : form === "27Q" ? TDS.nrRows() : form === "27EQ" ? TDS.tcsRows() : form ? TDS.rows() : this.rowsAll(); },
  ym(d){ return TDS.ymd(d).slice(0, 6); },
  // the tax left on a challan: the one balance (TDSReg.balance); use: the tax used, where the caller has it already
  left(c, use){ return use ? r2(num(c.tax) - (use[c.id] || 0)) : TDSReg.balance(c).tax; },
  untag(ids, opt){
    opt = opt || {};
    const b = S.books; if (!b) return {ok: true, n: 0};
    const cx = opt.cx || TDSReg.ctx(), on = (ids || []).filter(id => b.alloc && b.alloc[id]);
    const lock = TDSReg.lockedOf(on, cx);
    if (lock) return {ok: false, n: 0, locked: true, why: lock};
    const chs = TDS.challans(), gone = [];
    // a deduction a person takes off the challan Tally linked it to stays off ("off": the sync lists it, never tags it back) (review 243 T2)
    on.forEach(id => {
      const x = cx.byRow[id], chId = b.alloc[id];
      if (x){ gone.push({r: x.r, ch: chs.find(c => c.id === chId) || null}); TDSReg.track(cx, x.r, x.form, chId, -1); x.r.challan = ""; }
      delete b.alloc[id];
      if (b.allocFrom && (b.allocFrom[id] === "tally" || b.allocFrom[id] === "off")) b.allocFrom[id] = "off"; else if (b.allocFrom) delete b.allocFrom[id];
    });
    if (gone.length) TDSReg.logUntag(gone, cx);
    TDSReg.kept(cx);
    if (on.length && !opt.nosave){ TDSReg.done(); saveBooks(); }
    return {ok: true, n: on.length};
  },
  /* ---------- reading challans ---------- */
  // add what was read: one challan per BSR, date and serial (one already there gets what was missing: CIN, section, minor
  // head, the parts of the tax); each new one linked to the Tally TDS payment of the same amount, the same date first
  add(list){
    const b = S.books;
    b.challans = b.challans || [];
    const key = c => this.chKey(c);
    const have = {};
    b.challans.forEach(c => { have[key(c)] = c; });
    const linked = new Set(b.challans.map(c => c.fromVoucher).filter(Boolean));
    const pays = TDS.paymentsFromBooks();
    let added = 0, updated = 0, linkedN = 0;
    list.forEach(x => {
      const old = have[key(x)];
      if (old){
        let ch = false;
        ["cin", "section", "minorHead", "surcharge", "cess", "incomeTax", "fee", "others"].forEach(k => { if (x[k] && !old[k]){ old[k] = x[k]; ch = true; } });
        if (ch) updated++;
        return;
      }
      const c = Object.assign({id: uid("ch"), from: "upload", autoPlace: "pending"}, x);   // next-challan-match: what it pays is suggested (TDSReg.placeNew)
      const near = (d) => pays.find(p => !linked.has(p.vid) && this.p(p.tax) === this.p(c.tax) && Math.abs(this.days(p.date, c.date)) <= d);
      const p = c.tax > 0 ? near(0) || near(3) : null;
      if (p){ c.fromVoucher = p.vid; linked.add(p.vid); linkedN++; }
      b.challans.push(c); have[key(c)] = c; added++;
    });
    const placed = added && typeof TDSReg === "object" ? TDSReg.placeNew().filter(x => x.suggested).length : 0;
    if (added || updated) saveBooks();
    return {added, updated, linked: linkedN, placed};
  },
  days(a, b){
    const d = s => { const t = TDS.ymd(s); return Date.UTC(num(t.slice(0, 4)), num(t.slice(4, 6)) - 1, num(t.slice(6, 8))); };
    return Math.round((d(a) - d(b)) / 86400000);
  },
});
// ---- from src/js/66-tds-smart.js
Object.assign(TDSLdc, {
  // a certificate's state, for its list: used, left, and a warning at 80% and near or past its last day
  state(c){
    const u = this.use()[c.id] || {used: 0}, lim = num(c.limit), used = r2(u.used), today = TDSFiled.todayIst(), to = TDS.ymd(c.to);
    const days = to ? Math.round((new Date(to.slice(0, 4) + "-" + to.slice(4, 6) + "-" + to.slice(6, 8)) - new Date(today.slice(0, 4) + "-" + today.slice(4, 6) + "-" + today.slice(6, 8))) / 86400000) : null;
    let st = "ok", words = "In force";
    if (days != null && days < 0){ st = "ended"; words = "Ended " + fmtDate(tallyDate(to)); }
    else if (lim && used >= lim - 0.5){ st = "full"; words = "Amount used up: the usual rate applies"; }
    else if (lim && used >= lim * 0.8){ st = "warn"; words = Math.floor(used / lim * 100) + "% of the amount used"; }
    else if (days != null && days <= 30){ st = "warn"; words = "Ends in " + days + " day" + (days === 1 ? "" : "s"); }
    return {used, left: lim ? r2(Math.max(0, lim - used)) : null, st, words, days};
  },
});
// ---- from src/js/66-tds-smart.js
Object.assign(TDSTie, {
  quarters(fy){ return ["Q1", "Q2", "Q3", "Q4"].map(q => this.quarter(fy, q)); },
  quarter(fy, q){
    const inQ = d => TDS.fyOf(d) === fy && TDS.qOf(d) === q;
    const tcsCh = new Set(TDS.tcsRows().filter(r => r.challan).map(r => r.challan));
    const deducted = r2(TDS.allRows().filter(r => r.fy === fy && r.q === q).reduce((a, r) => a + r.tds, 0));
    const ch = TDS.challans().filter(c => inQ(c.date) && !tcsCh.has(c.id)), challans = r2(ch.reduce((a, c) => a + num(c.tax), 0));
    const paidBooks = r2(TDS.paymentsFromBooks().filter(p => inQ(p.date)).reduce((a, p) => a + p.tax, 0));
    let moved = 0, n = 0;
    ((S.books || {}).vouchers || []).forEach(v => {
      if (v.opt || v.cancel || !inQ(v.date)) return;
      v.ent.forEach(e => { const k = Books.ledgerOf(e.l).kind; if (k === "tds_payable" || k === "tds_clearing"){ moved += e.a; n++; } });
    });
    moved = r2(moved);
    const should = r2(deducted - challans), gap = r2(moved - should), chGap = r2(challans - paidBooks);
    return {fy, q, deducted, challans, paidBooks, should, moved, gap, chGap, entries: n, ok: Math.abs(gap) < 1 && Math.abs(chGap) < 1};
  },
  // the difference in words
  why(x){
    const out = [];
    if (Math.abs(x.gap) >= 1) out.push((x.gap > 0 ? "The TDS ledgers in Tally rose by " : "The TDS ledgers in Tally fell by ") + "₹" + INR.format(Math.abs(x.gap)) +
      " more than TDS deducted less challans: an entry to a TDS ledger that is neither a deduction nor a payment (a journal adjusting it), a payment not entered as a challan here, or a challan here not paid in Tally.");
    if (Math.abs(x.chGap) >= 1) out.push(x.chGap > 0 ? "Challans here are ₹" + INR.format(x.chGap) + " more than the TDS payments in Tally: a payment is missing in Tally, or a challan is entered twice."
      : "TDS payments in Tally are ₹" + INR.format(-x.chGap) + " more than the challans here: make a challan of each payment (Challans tab).");
    return out;
  },
});
// ---- from src/js/66-tds-smart.js
Object.assign(TDSDrift, {
  check(fy, q, form){
    const s = ((S.books || {}).tdsSnap || {})[TDSFiled.key(fy, q, form)];
    if (!s || !s.rows) return null;
    const now = {}, out = [];
    TDS.formRows(form).filter(r => r.fy === fy && r.q === q).forEach(r => { now[r.id] = this.rowOf(r); });
    const money = v => "₹" + INR.format(v);
    Object.keys(now).forEach(id => {
      const n = now[id], w = s.rows[id];
      if (!w){ out.push({id, what: "added", type: "C3", party: n[1], tds: n[5], words: "added in Tally: " + money(n[5]) + " TDS on " + fmtDate(tallyDate(n[0]))}); return; }
      const ch = [];
      if (w[0] !== n[0]) ch.push("date " + fmtDate(tallyDate(w[0])) + " → " + fmtDate(tallyDate(n[0])));
      if (w[1] !== n[1]) ch.push("deductee " + w[1] + " → " + n[1]);
      if (w[3] !== n[3]) ch.push("section " + w[3] + " → " + n[3]);
      if (Math.abs(w[4] - n[4]) >= 0.5) ch.push("amount " + money(w[4]) + " → " + money(n[4]));
      if (Math.abs(w[5] - n[5]) >= 0.5) ch.push("TDS " + money(w[5]) + " → " + money(n[5]));
      const pan = w[2] !== n[2];
      if (!ch.length && !pan) return;
      out.push({id, what: "changed", type: ch.length ? "C3" : "C5", party: n[1], tds: n[5], words: ch.concat(pan ? ["PAN " + (w[2] || "none") + " → " + (n[2] || "none")] : []).join("; ")});
    });
    Object.keys(s.rows).forEach(id => { if (!now[id]){ const w = s.rows[id]; out.push({id, what: "deleted", type: "C3", party: w[1], tds: w[5], words: "deleted in Tally: " + money(w[5]) + " TDS of " + fmtDate(tallyDate(w[0])) + " (set it to nil in the correction)"}); } });
    return {at: s.at, rows: out};
  },
  async corrected(fy, q, form){
    const d = this.check(fy, q, form); if (!d || !d.rows.length) return false;
    const ok = await askConfirm({title: "Correction filed?", body: "The copy of " + esc(TDS.formShort(form, fy) + ", " + q + " " + fy) + " is taken again from the books as they are now, and the " + d.rows.length + " change" + (d.rows.length === 1 ? "" : "s") + " listed stop showing. Do this once the correction statement is filed.", ok: "Correction filed"});
    if (!ok || !ok.ok) return false;
    this.keep(fy, q, form);
    const k = TDSFiled.key(fy, q, form), f = (S.books.tdsFiled || {})[k];
    if (f){ S.books.tdsFiled = Object.assign({}, S.books.tdsFiled); S.books.tdsFiled[k] = Object.assign({}, f, {corrected: (f.corrected || []).concat([new Date().toISOString()])}); }
    try { auditEvent("tds_correction_filed", {form, fy, q, changes: d.rows.length}, S.coId); } catch (e){}
    saveBooks(); render(); return true;
  },
});
// ---- from src/js/66-tds-smart.js
Object.assign(TDSFiled, {
  async mark(fy, q, form, on, token){
    const why = this.problem(fy, q, on, token);
    if (why){ toast(why); return false; }
    const d = TDS.ymd(on), iso = d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8), t = String(token || "").replace(/\s/g, "");
    const name = TDS.formShort(form, fy) + ", " + q + " " + fy, fee = TDS.lateFee(fy, q, d, form), corr = typeof TDSReg === "object" && TDSReg.corrOpen(fy, q, form);
    const ok = await askConfirm({title: "Mark " + name + " filed?",
      body: "Filed on <b>" + esc(fmtDate(iso)) + "</b>" + (t ? ", token " + esc(t) : ", no token number given") + ".<br>" +
        "The year's grid shows it filed, and the late fee is worked out to this date" + (fee && fee.days > 0 ? " (<b>₹" + INR.format(fee.fee) + "</b>, " + fee.days + " days late)" : " (none: filed by the due date)") + "." +
        (this.closedOf(fy, q) ? "" : "<br>Settings › Closed periods gets this date for " + q + " " + fy + ", so FinCom warns before an entry of the quarter is posted.") +
        (typeof TDSDrift === "object" ? "<br>A copy of the quarter's entries is kept, so a change made in Tally later is spotted." : "") +
        (corr ? "<br><b>A correction is open for this return.</b> Marking it filed closes the correction (the trail records it), and its challan allocations are locked again." : ""),
      ok: corr ? "Mark filed and close the correction" : "Mark filed"});
    if (!ok || !ok.ok) return false;
    // the quarter's date is FinCom's to fill: none yet, or the one this return's earlier mark filled (marked again)
    const b = S.books, cp0 = this.closedOf(fy, q), prev = (b.tdsFiled || {})[this.key(fy, q, form)], fill = !cp0 || !!(prev && prev.closedFilled && TDS.ymd(prev.on) === TDS.ymd(cp0)); b.tdsFiled = Object.assign({}, b.tdsFiled);
    b.tdsFiled[this.key(fy, q, form)] = Object.assign({on: iso, token: t, at: new Date().toISOString(), by: typeof whoAmI === "function" ? whoAmI() : ""}, fill ? {closedFilled: true} : {});
    if (typeof TDSDrift === "object") TDSDrift.keep(fy, q, form);
    // tds-layout (14-Oct-2026): its challan allocations are locked from now (TDSReg, src/js/79); a correction open for it was
    // asked about above and is closed by filing it (closeCorrection: the trail says so, and each allocation is locked)
    if (typeof TDSReg === "object"){ if (corr) TDSReg.closeCorrection(fy, q, form); else TDSReg.lockReturn(fy, q, form); }
    try { auditEvent("tds_return_filed", Object.assign({form, fy, q, on: iso, token: t}, corr ? {correctionClosed: true} : {}), S.coId); } catch (e){}
    saveBooks(); if (fill) this.quarterDate(fy, q, true); toast(name + " marked filed on " + fmtDate(iso) + "."); render();
    return true;
  },
  async unmark(fy, q, form){
    const name = TDS.formShort(form, fy) + ", " + q + " " + fy;
    const b = S.books, r = (b.tdsFiled || {})[this.key(fy, q, form)] || {}, cp = this.closedOf(fy, q);
    const clear = r.closedFilled && cp && TDS.ymd(cp) === TDS.ymd(r.on);
    // another form of the quarter still marked filed keeps the quarter closed (its date in its place)
    const other = Object.keys(b.tdsFiled || {}).filter(k => k !== this.key(fy, q, form) && k.indexOf(fy + "|" + q + "|") === 0 && (b.tdsFiled[k] || {}).on).map(k => k.split("|")[2]);
    const corr = typeof TDSReg === "object" && TDSReg.corrOpen(fy, q, form);
    const ok = await askConfirm({title: "Take off the filed mark?", body: esc(name) + " goes back to not filed: the late fee is again worked out as if it were filed today." +
      (clear ? (other.length ? " The date under Settings › Closed periods stays: " + esc(other.join(", ")) + " of " + q + " " + fy + " is still marked filed." : " The date under Settings › Closed periods, filled when it was marked, is cleared too.") : cp ? " The date under Settings › Closed periods is not changed." : "") +
      (corr ? " The correction open for it is closed too: a return not filed has nothing to correct." : ""), ok: "Take it off", danger: true});
    if (!ok || !ok.ok) return false;
    b.tdsFiled = Object.assign({}, b.tdsFiled); delete b.tdsFiled[this.key(fy, q, form)];
    if (b.tdsSnap){ b.tdsSnap = Object.assign({}, b.tdsSnap); delete b.tdsSnap[this.key(fy, q, form)]; }
    if (corr){ b.tdsCorr = Object.assign({}, b.tdsCorr); delete b.tdsCorr[TDSReg.corrKey(fy, q, form)]; TDSReg.log({act: "correction", form, fy, q, note: "correction closed: the return's filed mark was taken off"}); TDSReg.done(); }
    try { auditEvent("tds_return_unfiled", {form, fy, q, on: r.on || "", token: r.token || "", correctionClosed: !!corr}, S.coId); } catch (e){}
    saveBooks(); if (clear) this.quarterDate(fy, q, true); render(); return true;
  },
  // the last day of the quarter: a return cannot be filed before it ends
  qEnd(fy, q){ const y = num(String(fy).slice(0, 4)); return {Q1: y + "0630", Q2: y + "0930", Q3: y + "1231", Q4: (y + 1) + "0331"}[q] || ""; },
  // what is wrong with what was typed, in words ("" when it can be kept)
  problem(fy, q, on, token){
    const d = TDS.ymd(on);
    if (d.length !== 8) return "Give the date the return was filed.";
    if (d <= this.qEnd(fy, q)) return "The date is before the quarter ended (" + fmtDate(tallyDate(this.qEnd(fy, q))) + "): a return is filed after its quarter.";
    if (d > this.todayIst()) return "The date is after today.";
    const t = String(token || "").replace(/\s/g, "");
    if (t && !/^\d{15}$/.test(t)) return "The token (or RRR) number is 15 digits, as on the acknowledgement.";
    return "";
  },
  // the quarter's date under Settings › Closed periods (one for every form of the quarter; ClosedP.why reads it): one FinCom
  // filled follows the returns of the quarter still marked filed (another form's date when this one's mark is taken off;
  // cleared when none is left); one typed there by a person is never changed. The company record is written once, after
  // the books (two stores: the books with the client's books, the date with the company)
  quarterDate(fy, q, ours){
    let co = null; try { co = CO(); } catch (e){}
    if (!co || typeof ClosedP !== "object") return;
    const b = S.books || {}, cp = this.closedOf(fy, q), mine = Object.keys(b.tdsFiled || {}).filter(k => k.indexOf(fy + "|" + q + "|") === 0 && b.tdsFiled[k] && b.tdsFiled[k].on).map(k => b.tdsFiled[k]);
    if (cp && !ours && !mine.some(x => x.closedFilled && TDS.ymd(x.on) === TDS.ymd(cp))) return;
    const pick = mine.slice().sort((a, c) => String(a.on).localeCompare(String(c.on)))[0], f = Object.assign({}, ClosedP.cfg(co).tdsFiled);
    let ch = false; mine.forEach(x => { const want = x === pick; if (!!x.closedFilled !== want){ ch = true; if (want) x.closedFilled = true; else delete x.closedFilled; } });
    if (pick) f[fy + "|" + q] = pick.on; else delete f[fy + "|" + q];
    if (ch) saveBooks();
    if ((f[fy + "|" + q] || "") !== cp) try { ClosedP.set(co, "tdsFiled", f); } catch (e){}
  },
});
// ---- from src/js/72-tds-tally.js
Object.assign(TDSTally, {
  // a TDS payment in the books not yet a challan: no challan names it, and none without a payment has its date and tax
  // (review 243 R3)
  notChallan(p, challans){
    const cs = challans || [];
    // next-tds-excel: a challan a person removed (removedByUser, kept deleted) still names its payment: not proposed again
    if (cs.concat(((S.books || {}).challans || []).filter(c => c.removedByUser)).some(c => c.fromVoucher === p.vid)) return false;
    return !cs.some(c => !c.fromVoucher && TDS.ymd(c.date) === TDS.ymd(p.date) && Math.abs(num(c.tax) - num(p.tax)) < 1);
  },
  // what is shown on the pages (the last sync)
  disagreements(){ return ((this.books().tallyTds || {}).disagree || []); },
  bad(){ return ((this.books().tallyTds || {}).bad || []); },
  conflicts(kind){ return ((this.books().tallyTds || {}).conflicts || []).filter(c => !kind || c.kind === kind); },
});
// ---- from src/js/73-payroll.js
Object.assign(Payroll, {
  has(fy){ const d = this.data(); return (d.allocs || []).some(a => !fy || TDS.fyOf(a.day) === fy); },
  tdsHeads(){ return Object.keys(this.data().heads || {}).filter(h => this.isTds(h)).sort(); },
  // the heads a person may mark as TDS: the employee's deductions (and heads Tally gave no type)
  dedHeads(){ return Object.keys(this.data().heads || {}).filter(h => { const t = String(this.head(h).type || ""); return /deduction/i.test(t) || !t.trim() && (this.data().allocs || []).some(a => a.head === h); }).sort(); },
  isPT(name){ return /professional\s*tax/i.test(String(this.head(name).stat || "")); },
  // an earning's part of salary for the forms: basic, HRA, or other
  part(name){ const c = String(this.head(name).it || ""); return /^basic/i.test(c) ? "basic" : /house\s*rent/i.test(c) ? "hra" : /dearness/i.test(c) ? "da" : "other"; },
  groups(){ return this.data().employees.filter(e => e.group); },
  detail(e){
    const id = "emp:" + (e && e.guid || ""), list = this.books().payDetails || [];
    return list.find(x => x && x.id === id) || {id};
  },
  months(fy){ return Array.from(new Set(this.data().allocs.filter(a => TDS.fyOf(a.day) === fy).map(a => this.ym(a.day)))).sort(); },
  // the pay register of a month: one row per employee, each pay head's amount as Tally keeps it (an earning as a positive
  // figure), gross (earnings), the employee's deductions, net pay, the employer's contributions, the TDS (Income Tax head)
  register(ym){
    const by = {}, heads = new Set();
    this.data().allocs.filter(a => this.ym(a.day) === ym).forEach(a => {
      const k = normName(a.employee), r = by[k] = by[k] || {employee: a.employee, heads: {}, gross: 0, ded: 0, employer: 0, reimb: 0, loan: 0, tds: 0, pt: 0, vouchers: new Set()};
      const kind = this.kind(a.head), v = kind === "ded" || kind === "loan" ? r2(a.amt) : r2(-a.amt);
      heads.add(a.head); r.heads[a.head] = r2((r.heads[a.head] || 0) + v); r.vouchers.add(a.guid);
      if (kind === "earn") r.gross = r2(r.gross + v);
      else if (kind === "ded") r.ded = r2(r.ded + v);
      else if (kind !== "other") r[kind] = r2(r[kind] + v);
      if (this.isTds(a.head)) r.tds = r2(r.tds + v);
      if (this.isPT(a.head)) r.pt = r2(r.pt + v);
    });
    const rows = Object.values(by).map(r => { const e = this.empByName(r.employee); return Object.assign(r, {pan: e ? e.pan : "", guid: e ? e.guid : "", net: r2(r.gross + r.reimb - r.ded - r.loan), vouchers: Array.from(r.vouchers)}); })
      .sort((a, c) => a.employee.localeCompare(c.employee));
    const order = ["earn", "reimb", "ded", "loan", "employer"];
    return {rows, heads: Array.from(heads).sort((a, c) => order.indexOf(this.kind(a)) - order.indexOf(this.kind(c)) || a.localeCompare(c))};
  },
  // ---------- 24Q Annexure I: per employee per month, the amount paid or credited, the TDS, the dates and the challan
  annexI(fy, q){
    const ch = {}; (this.books().challans || []).forEach(c => { ch[c.id] = c; });
    // round 92 (C): with the books' salary entries of the year (months kept without payroll), as TDS.salaryRows has them
    return TDS.salaryRows().filter(r => r.fy === fy && r.q === q).map(r => {
      const c = ch[r.challan] || null;
      return Object.assign({}, r, {deducted: r.tds > 0.005 ? r.date : "", challanBsr: c ? c.bsr : "", challanNo: c ? c.serial : "", challanDate: c ? c.date : ""});
    });
  },
  // ---------- 24Q Annexure II and Form 16 Part B: the year, per employee
  yearOf(e, fy){
    const rows = this.data().allocs.filter(a => normName(a.employee) === normName(e.name) && TDS.fyOf(a.day) === fy);
    const s = {basic: 0, da: 0, hra: 0, other: 0, gross: 0, pt: 0, tds: 0, employerNps: 0, months: new Set()};
    rows.forEach(a => {
      const kind = this.kind(a.head);
      if (kind === "earn"){ const p = this.part(a.head), v = r2(-a.amt); s[p] = r2(s[p] + v); s.gross = r2(s.gross + v); }
      if (this.isPT(a.head)) s.pt = r2(s.pt + a.amt);
      if (this.isTds(a.head)) s.tds = r2(s.tds + a.amt);
      s.months.add(this.ym(a.day));
    });
    // round 92 (C): a month the books carry for this employee without payroll (a salary journal): its salary and TDS
    TDS.salaryRows().filter(r => r.from === "books" && r.fy === fy && normName(r.employee) === normName(e.name)).forEach(r => {
      s.other = r2(s.other + r.paid); s.gross = r2(s.gross + r.paid); s.tds = r2(s.tds + r.tds); s.months.add(this.ym(r.date));
    });
    s.months = s.months.size;
    return s;
  },
  annexII(fy){ return this.employees().filter(e => this.yearOf(e, fy).months > 0 || num(this.detail(e).prevSalary) > 0 && this.yearOf(e, fy).months > 0).map(e => this.form16(e, fy)); },
  form16(e, fy){
    const y = this.yearOf(e, fy), d = this.detail(e);
    const old = d.regime === "old";
    const c = PayTax.compute({fy, regime: old ? "old" : "new", senior: d.senior === "yes", parentsSenior: d.parentsSenior === "yes", hraMetro: d.hraMetro === "yes",
      basic: y.basic, da: y.da, hra: y.hra, other: y.other, pt: y.pt, nps: num(d.d80CCD2), rent: num(d.rent), hlInterest: num(d.hlInterest),
      prevSalary: num(d.prevSalary), prevTds: num(d.prevTds), tdsHere: y.tds, pan: e.pan,
      ded: {c80C: num(d.d80C), c80CCD1B: num(d.d80CCD1B), c80D: num(d.d80D), c80DParents: num(d.d80DParents), c80E: num(d.d80E), c80G: num(d.d80G), c80TTA: num(d.d80TTA), c80CCD2: num(d.d80CCD2), other: num(d.dOther)}});
    return Object.assign({name: e.name, pan: e.pan, guid: e.guid, designation: e.designation, joined: e.joined, left: e.left, address: d.address || "",
      landlordPan: d.landlordPan || "", lenderPan: d.lenderPan || "", landlordName: d.landlordName || "", lenderName: d.lenderName || "", regimeChosen: d.regime ? true : false, months: y.months,
      senior: old && d.senior === "yes", category: old && d.senior === "yes" ? "S" : "G"}, c);
  },
  // ---------- before filing
  checks(fy, q){
    const out = [], rows = this.annexI(fy, q), emp = this.employees();
    const noPan = Array.from(new Set(rows.filter(r => !Certs.validPan(r.pan)).map(r => r.employee)));
    if (noPan.length) out.push({what: "Employees without a valid PAN", n: noPan.length, how: "Tax is at least 20% without one (section 206AA). Add the PAN on the employee in Tally (Payroll Info, Employee).", who: noPan.slice(0, 4)});
    // round 92 (B): TDS of a salary entry not split by employee
    const uns = rows.filter(r => r.unsplit || r.unsplitBooks);
    if (uns.length) out.push({what: "Salary TDS not split by employee", n: uns.length, how: "The books carry ₹" + INR.format(r2(uns.reduce((a, r) => a + r.tds, 0))) + " of TDS under 192 that is not on any employee. Mark the TDS pay head (Employees & declarations), or check the payroll in Tally.", who: uns.slice(0, 4).map(r => fmtDate(tallyDate(r.date)) + " ₹" + INR.format(r.tds))});
    const untagged = rows.filter(r => r.tds > 0.005 && !r.challan);
    if (untagged.length) out.push({what: "Salary TDS not tagged to a challan", n: untagged.length, how: "Pay it with Tally's Stat Payment of Income Tax and its challan (Challan Reconciliation), or tag it under Challans.", who: untagged.slice(0, 4).map(r => r.employee + " " + fmtDate(tallyDate(r.date)))});
    if (q === "Q4"){
      const noReg = emp.filter(e => this.yearOf(e, fy).months > 0 && !this.detail(e).regime);
      if (noReg.length) out.push({what: "Employees without a tax regime chosen", n: noReg.length, how: "The new regime is taken until one is chosen (Salary, Employees).", who: noReg.slice(0, 4).map(e => e.name)});
      const rentNoPan = emp.filter(e => this.detail(e).regime === "old" && num(this.detail(e).rent) > 100000 && !Certs.validPan(this.detail(e).landlordPan));
      if (rentNoPan.length) out.push({what: "Rent over ₹1,00,000 a year without the landlord's PAN", n: rentNoPan.length, how: "The landlord's PAN is needed for the HRA exemption on rent over ₹1,00,000 a year.", who: rentNoPan.slice(0, 4).map(e => e.name)});
      // 24Q's salary record asks the landlord's and the lender's name with the PAN (FVU 8.7, T_FV_6073 / T_FV_6083)
      const noName = emp.filter(e => this.detail(e).regime === "old" && (num(this.detail(e).rent) > 100000 && !String(this.detail(e).landlordName || "").trim() || num(this.detail(e).hlInterest) > 0 && !String(this.detail(e).lenderName || "").trim()));
      if (noName.length) out.push({what: "Landlord's or lender's name missing", n: noName.length, how: "24Q's salary record asks the name with the PAN (Salary, Employees).", who: noName.slice(0, 4).map(e => e.name)});
      const hlNoPan = emp.filter(e => this.detail(e).regime === "old" && num(this.detail(e).hlInterest) > 0 && !this.detail(e).lenderPan);
      if (hlNoPan.length) out.push({what: "Housing-loan interest without the lender's PAN", n: hlNoPan.length, how: "Annexure II asks the lender's PAN with the interest.", who: hlNoPan.slice(0, 4).map(e => e.name)});
      const short = this.annexII(fy).filter(x => x.shortfall > 1);
      if (short.length) out.push({what: "TDS for the year less than due", n: short.length, how: "The year's tax (at least 20% of the income where there is tax and no PAN, section 206AA) is more than the TDS here and with the previous employer; deduct the rest before the year ends.", who: short.slice(0, 4).map(x => x.name + " " + INR.format(x.shortfall))});
      const noRules = this.annexII(fy).filter(x => !x.rulesKnown);
      if (noRules.length) out.push({what: "Tax rules of " + fy + " not in FinCom", n: noRules.length, how: "FinCom works out salary tax for " + PayTax.YEARS.join(" and ") + " only; work out this year's by hand.", who: noRules.slice(0, 4).map(x => x.name)});
    }
    return out;
  },
});
/* ---------- the page's actions (app/src/screens/tds/Payroll.jsx) ---------- */
function payDetailSet(guid, k, v){
  const e = Payroll.employees().find(x => x.guid === guid);
  if (!Payroll.setDetail(e, k, v)) return;
  saveBooks(); render();
}
// F: pay heads read before Bridge 2.4.4 (no type): the ledgers read from Tally again, the existing ledgers-only wake
async function payAskLedgers(){
  try { const r = await Ledgers.askTally(S.coId); toast(r && r.via ? "Tally was asked for the ledgers; the pay heads' types come with them." : "FinCom Bridge or FinCom's cloud is not reaching the Tally computer now."); }
  catch (e){ toast("Could not ask Tally: " + (e && e.message || e)); }
}
// ---- from src/js/74-zoho-books.js
Object.assign(ZohoB, {
  owner(){ return !!(S.account && S.account.me && S.account.me.role === "owner"); },
  // is the function set up (the owner's Zoho client id and secret in place)? {configured, redirectUri, scopes}; never the values
  async config(force){
    if (this.st.cfg && !force) return this.st.cfg;
    try { this.st.cfg = await this.call({kind: "config"}); } catch (e){ this.st.cfg = {ok: false, configured: false, error: (e && e.message) || String(e)}; }
    return this.st.cfg;
  },
  // the firm's Integrations card: "Connected: 2 organisations" / "Not set up" / "Needs you"
  summary(){
    const cs = this.conns().filter(c => c.status !== "disconnected"), bad = cs.filter(c => c.status === "needs_sign_in" || c.error);
    if (!cs.length) return {state: this.st.cfg && this.st.cfg.configured === false ? "off" : "none", line: this.st.cfg && this.st.cfg.configured === false ? "Not set up" : "No organisation connected"};
    return {state: bad.length ? "warn" : "ok", line: "Connected: " + cs.length + " organisation" + (cs.length === 1 ? "" : "s") + (bad.length ? " · " + bad.length + " needs you" : "")};
  },
  async connect(){
    if (!this.owner()) { toast("Only the firm's owner can connect Zoho Books."); return; }
    const j = await this.call({kind: "connect_start", back: location.origin + location.pathname});
    if (!j.ok){ toast(j.error || "Zoho Books could not be started."); return; }
    location.href = j.url;
  },
  async link(grant, org, cid){
    const j = await this.call({kind: "link", grant, org, client: cid});
    if (!j.ok){ toast(j.error || "The organisation could not be linked."); return j; }
    await this.load(true);
    if (typeof TCloud === "object"){ TCloud.st[cid] = {}; try { await TCloud.status(cid, true); } catch (e){} }
    toast("Linked. " + ((j.first && j.first.counts && j.first.counts.entries) || 0) + " entries read from Zoho Books so far; the rest follow every few minutes.");
    render();
    return j;
  },
  async disconnect(c){
    if (!this.owner()) { toast("Only the firm's owner can disconnect Zoho Books."); return; }
    if (!(await askConfirm({title: "Disconnect " + (c.orgName || "this organisation") + "?", ok: "Disconnect",
      body: "<p>FinCom stops reading and posting to this Zoho organisation and gives up its access (the sign-in is revoked at Zoho). Nothing is deleted: the entries already read stay in FinCom, and nothing in Zoho is touched.</p>"}))) return;
    const j = await this.call({kind: "disconnect", connection: c.id});
    toast(j.ok ? (j.message || "Disconnected.") : (j.error || "Could not disconnect."));
    await this.load(true); render();
  },
  async syncNow(c){
    toast("Reading " + (c.orgName || "the organisation") + " from Zoho Books…");
    const j = await this.call({kind: "sync_now", connection: c.id});
    toast(j.ok ? "Read from Zoho Books: " + ((j.counts && j.counts.entries) || 0) + " entries new or changed." : (j.error || "The read stopped."));
    await this.load(true); render();
  },
  async hookNew(c){
    const j = await this.call({kind: "hook_new", connection: c.id});
    if (!j.ok){ toast(j.error || "Could not make the address."); return ""; }
    return j.url;
  },
  // a person's words for the time Zoho's access token is good until (never the token)
  tokenWords(c){
    if (!c) return "";
    if (c.status === "needs_sign_in") return "Sign in to Zoho again (Reconnect)";
    if (c.status === "disconnected") return "Disconnected";
    return "Connected" + (c.tokenUntil ? " · token valid until " + fmtDateTime(c.tokenUntil) : "") + " (renewed by itself)";
  },
});
// the integrations a firm can use, one entry each (the Integrations page draws a card per entry; a new one is one line)
//   status(): {state: ok | warn | none | off | soon, line}
const INTEGRATIONS = [
  {id: "tally", name: "Tally (FinCom Bridge)", icon: "tally", page: "tally", status: () => typeof tallyIntegrationLine === "function" ? tallyIntegrationLine() : {state: "none", line: ""}},
  {id: "zoho", name: "Zoho Books", icon: "zoho", page: "zoho", status: () => ZohoB.summary()},
  {id: "busy", name: "Busy", icon: "busy", page: "", soon: true, status: () => ({state: "soon", line: "Coming soon"}), note: "Waiting on the route through a Busy partner."}
];
// the Tally card's line: "2 computers · 5 companies linked · 1 needs you" (the cloud's own lists, as the Tally page reads them)
function tallyIntegrationLine(){
  if (typeof TLight !== "object" || !TCloud.on()) return {state: "none", line: "Sign in to the firm account to see Tally"};
  try { TLight.refresh(); } catch (e){}
  const st = TLight.st || {}, devs = (st.devs || []).length, linked = (st.cos || []).filter(c => c.client_id).length;
  const need = Object.values(st.by || {}).filter(x => x && x.level === "bad").length;
  if (!st.loaded) return {state: "none", line: "Reading…"};
  if (!devs) return {state: "none", line: "No computer connected yet"};
  return {state: need ? "warn" : "ok", line: devs + " computer" + (devs === 1 ? "" : "s") + " · " + linked + " compan" + (linked === 1 ? "y" : "ies") + " linked" + (need ? " · " + need + " need" + (need === 1 ? "s" : "") + " you" : "")};
}
// which integration feeds a client's books, in words (Client setup's Books source card)
function booksSourceOf(co){
  if (!co) return {kind: "none"};
  const z = ZohoB.connFor(co.id);
  if (z) return {kind: "zoho", name: z.orgName || z.org, conn: z};
  const bk = typeof TCloud === "object" && TCloud.book ? TCloud.book(co.id) : null;
  if (bk && /^Zoho Books · /.test(String(bk.company || ""))) return {kind: "zoho", name: String(bk.company).replace(/^Zoho Books · /, ""), conn: null};
  const l = typeof tallyLinkOf === "function" ? tallyLinkOf(co) : null;
  const company = (l && (l.company || l.name)) || (bk && bk.company) || "";
  return company ? {kind: "tally", name: company} : {kind: "none"};
}
// ---- from src/js/75-assistant.js
Object.assign(ASST, {
  // the short notice on first use (the owner's decision of 14-Oct-2026: on by default, no consent tick; the notice instead)
  noticeSeen(){ try { return lsGet("tdsdesk:asst-notice") === "1"; } catch (e){ return false; } },
  noticeOk(){ try { lsSet("tdsdesk:asst-notice", "1"); } catch (e){} this.st().noticeOk = true; this.draw(); },
  setScope(s){ this.st().scope = s; this.draw(); },
  async setSettings(enabled){
    try { this.st().settings = await Cloud.rpc("asst_set_settings", {p_enabled: !!enabled, p_consent: true}); toast(enabled ? "FinCom Assistant is on for the firm." : "FinCom Assistant is off for the firm."); }
    catch (e){ toast("Could not change it: " + (e && e.message)); }
    this.draw();
  },
  // ---------- what the answer's buttons do
  copy(t){
    const lines = [t.q, "", this.plain(t.text)];
    t.results.forEach(r => { lines.push("", r.title || r.tool); lines.push(r.columns.map(c => c.label).join("\t")); r.rows.forEach(row => lines.push(r.columns.map(c => this.cell(c, row[c.k])).join("\t"))); });
    const txt = lines.join("\n");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast("Copied."), () => toast("Could not copy here.", {sticky: false}));
  },
  cell(c, v){ if (v == null) return ""; if (c.t === "amount") return INR.format(r2(num(v))); if (c.t === "date") return this.dmy(v); return String(v); },
  dmy(v){ const s = String(v || ""); return /^\d{4}-\d{2}-\d{2}/.test(s) ? fmtDate(s.slice(0, 10)) : s; },
  excel(t, r){
    const list = r ? [r] : t.results;
    if (!list.length){ toast("No table to export."); return; }
    FC.excel(r ? (r.title || r.tool) : "Assistant", list.map(x => [String(x.title || x.tool).slice(0, 31), [x.columns.map(c => c.label)].concat(x.rows.map(row => x.columns.map(c => c.t === "amount" || c.t === "int" || c.t === "pct" ? (row[c.k] == null ? "" : num(row[c.k])) : c.t === "date" ? this.dmy(row[c.k]) : row[c.k] == null ? "" : String(row[c.k]))))]))
      .catch(er => toast("Could not build the file: " + (er && er.message)));
  },
  // an entry of a table: Look up's "Find entries" on its number and date, in the client's books
  openEntry(row, cid){
    const id = cid || S.coId, d8 = String(row.day || row.date || "").replace(/-/g, "").slice(0, 8);
    const go = () => {
      const x = LK.st();
      Object.assign(x, {kind: "find", q: String(row.vno || row.no || ""), typ: "", from: d8 || x.from, to: d8 || x.to, heard: "", led: ""});
      FC.go("lookup"); LK.run("auto");
    };
    this.close();
    if (S.view !== "company" || S.coId !== id) openCompany(id).then(go); else go();
  },
  screen(s){
    const cid = this.cid();          // the open client: the Tally page opens on it (its link card)
    this.close();
    const m = {post_to_tally: () => goClient("post"), bills: () => goClient("bills"), bank: () => goClient("bank"), sales: () => goClient("sales"), gst_filing: () => goClient("books:gst"),
      gst_settings: () => goGstSettings ? goGstSettings() : goClient("books:gst"), tds_returns: () => goClient("books:tds"), tds_challans: () => goClient("books:tds"), tally_ledgers: () => goClient("books:ledgers"),
      tally_sync: () => openTallyFor(cid || ""), closed_periods: () => goSettings("closed"), due_list: () => navHome("today")};
    try { (m[s] || (() => navHome("today")))(); } catch (e){ navHome("today"); }
  },
  async download(f){
    try {
      await Cloud.fresh().catch(() => {});
      const c = Cloud.cfg(), s = Cloud.sess();
      const r = await fetch(String(c.url).replace(/\/+$/, "") + "/storage/v1/object/authenticated/assistant-files/" + f.path.split("/").map(encodeURIComponent).join("/"), {headers: {apikey: c.key, Authorization: "Bearer " + s.access_token}});
      if (!r.ok) throw new Error("the file is not there any more (" + r.status + ")");
      saveFile(f.name, await r.blob());
    } catch (e){ toast("Could not download: " + (e && e.message)); }
  },
  // the files themselves are chosen, dropped or pasted into the question box (app/src/parts/asst-upload.js, ASST.upload/prep)
  // the notice's reply date on the client's due list: only when the user clicks
  async addTask(t){
    const n = t.notice || {};
    if (!n.reply_by || !t.cid){ toast("This notice has no reply date to add."); return; }
    try {
      await Cloud.api("client_due_tasks", {method: "POST", body: {client_id: t.cid, title: "Reply to " + (n.form || "notice") + (n.reference ? " " + n.reference : ""), due: n.reply_by, source: "notice", ref: String(n.reference || "")}});
      t.taskAdded = true; toast("Added to the due list: reply by " + fmtDate(n.reply_by) + "."); this.draw();
    } catch (e){ toast("Could not add it: " + (e && e.message)); }
  },
  // "Wrong answer?": the owner sees it under Settings › Assistant, and the developers are told (no figures leave FinCom)
  async report(t, note){
    try {
      await Cloud.fresh().catch(() => {});
      const c = Cloud.cfg(), s = Cloud.sess();
      const entries = t.results.flatMap(r => (r.rows || []).map(x => x.guid).filter(Boolean)).concat((t.citations.ok || []).map(x => x.guid)).slice(0, 50);
      const r = await fetch(this.url(), {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"},
        body: JSON.stringify({action: "report", client_id: t.cid, question: t.q, note: String(note || "").slice(0, 300), tools: t.tools.map(x => x.name), entries})});
      const j = await r.json().catch(() => ({}));
      if (!j.ok) throw new Error(j.error || r.status);
      t.reported = true; toast("Thank you. The firm's owner sees it, and FinCom's developers look into it."); this.draw();
    } catch (e){ toast("Could not send it: " + (e && e.message)); }
  },
  async listSaved(){
    const a = this.st(), cid = this.cid();
    try { a.saved = await Cloud.api("assistant_chats?select=id,title,updated_at,client_id&order=updated_at.desc&limit=20&client_id=" + (cid ? "eq." + encodeURIComponent(cid) : "is.null")); }
    catch (e){ a.saved = []; }
    this.draw();
  },
  async loadSaved(id){
    const a = this.st();
    try {
      const r = await Cloud.api("assistant_chats?select=id,turns&id=eq." + encodeURIComponent(id));
      const row = r && r[0]; if (!row) return;
      const k = this.key();
      a.by[k] = (row.turns || []).map((t, i) => Object.assign({id: "s" + i, cid: this.cid(), live: "", tools: [], slices: [], done: true, results: [], files: [], drafts: [], screens: [], verdicts: [], links: [], unchecked: [], citations: {ok: [], dropped: []}}, t));
      a.chatIds[k] = id; a.saveOn = true; a.saved = null; this.draw();
    } catch (e){ toast("Could not open it: " + (e && e.message)); }
  },
  newChat(){ const a = this.st(), k = this.key(); a.by[k] = []; delete a.chatIds[k]; if (a.upsBy) delete a.upsBy[k]; a.saveOn = false; this.draw(); },
  // ---------- Settings › Assistant (the owner): this month's use, the monthly cap, the days, the questions, the mismatches
  async loadUsage(){
    const a = this.st();
    try { a.usage = await Cloud.rpc("asst_usage", {p_days: 30}); } catch (e){ a.usage = {error: e.message}; }
    try { a.mismatches = await Cloud.rpc("asst_mismatches", {p_limit: 200}); } catch (e){ a.mismatches = null; }
    this.draw();
  },
  // the firm's monthly cap in rupees (a calendar month, India's date; migration 96), and the rupees to a dollar (null keeps it)
  async setCap(inr, rate){
    const p = {p_inr: inr === "" || inr == null ? null : Math.max(0, Math.min(10000000, r2(num(inr)))), p_rate: rate === "" || rate == null ? null : Math.max(1, Math.min(1000, r2(num(rate))))};
    try { const r = await Cloud.rpc("asst_set_cap", p); toast("Monthly limit ₹" + INR.format(r.cap_inr) + " at ₹" + r.rate + " to the dollar."); this.loadUsage(); }
    catch (e){ toast("Could not set it: " + (e && e.message)); }
  },
  // a notice's documents: ticked as they are attached; its status, filed with the acknowledgement number (FinCom files nothing)
  async tick(t, item, done){
    if (!t.noticeId) return;
    try { const r = await Cloud.rpc("asst_notice_tick", {p_id: t.noticeId, p_item: item, p_done: !!done}); t.checklist = (r && r.checklist) || t.checklist; this.draw(); }
    catch (e){ toast("Could not change it: " + (e && e.message)); }
  },
  async noticeStatus(t, status, ack){
    if (!t.noticeId) return;
    if (status === "filed" && !String(ack || "").trim()){ toast("Type the acknowledgement number of the reply filed."); return; }
    try { const r = await Cloud.rpc("asst_notice_status", {p_id: t.noticeId, p_status: status, p_ack: ack || null}); t.noticeStatus = r.status; t.noticeAck = r.ack_no; toast(status === "filed" ? "Marked filed (" + r.ack_no + ")." : "Status: " + status + "."); this.draw(); }
    catch (e){ toast("Could not change it: " + (e && e.message)); }
  },
});
// ---- from src/js/76-prefiling.js
Object.assign(PreFile, {
  close(){ S.prefile = null; render(); },
  excel(res){
    const head = [["Check before filing: " + this.title(res) + " · " + res.client], ["Run " + new Date(res.at).toLocaleString("en-GB") + ". FinCom's own checks, no AI."], [],
      ["Check", "Result", "Items", "Amount", "Note"]].concat(res.lines.map(l => [l.title, l.status === "ok" ? "ok" : l.status === "fix" ? "fix this" : l.status === "na" ? "does not apply" : "could not check", l.count || 0, l.amount || 0, l.note || ""]));
    const items = [["Check", "Date", "Voucher", "Party or ledger", "Section or type", "Amount", "Note"]].concat(res.lines.flatMap(l => (l.findings || []).flatMap(f => (f.rows || []).map(x =>
      [l.title, x.date ? fmtDate(tallyDate(x.date)) : "", x.no || "", x.party || "", x.type || "", r2(num(x.amount)), x.note || ""]))));
    return FC.excel("check-before-filing-" + this.title(res), [["Checklist", head], ["Entries", items]]);
  },
  openEntry(x){
    const d8 = String(x.date || "").slice(0, 8);
    S.prefile = null;
    const lk = LK.st();
    Object.assign(lk, {kind: "find", q: String(x.no || x.party || ""), typ: "", from: d8 || lk.from, to: d8 || lk.to, heard: "", led: ""});
    FC.go("lookup"); LK.run("auto");
  },
});
// ---- from src/js/79-challan-register.js
Object.assign(TDSReg, {
  // what a return uses of every challan: its own share (the return's Challans figure; the TDS review, M6)
  usedBy(fy, q, form, cx){ const k = this.key(form, fy, q); return r2(Object.values((cx || this.ctx()).uses).reduce((a, m) => a + num((m[k] || {}).tax), 0)); },
  openCorrection(fy, q, form){
    const b = S.books; if (!b) return false;
    b.tdsCorr = Object.assign({}, b.tdsCorr || {}, {[this.corrKey(fy, q, form)]: {at: new Date().toISOString(), by: this.who()}});
    this.log({act: "correction", form, fy, q, note: "correction opened: allocations may change"});
    this.done(); saveBooks(); return true;
  },
  trail(chId){ return (this.books().allocLog || []).filter(x => !chId || x.ch === chId).slice().reverse(); },
  // next-challan-match: the "Auto-allocate N" button (autoAllocate) and the one-click suggestions of other forms' and
  // earlier periods' balances (suggestions) are gone: the one matcher (TDSMatch, src/js/86) suggests, a person confirms.
  // ---------------- one rule, one function: a challan's balance used by a return ----------------
  // the open returns a challan may be used by: every form and quarter with deductions, of any year (a challan may pay a
  // later return from its unused balance, or an earlier one paid late), not marked filed (or under correction); its own
  // return first. [{form, fy, q, open (₹ still on no challan), own}]
  openReturns(c, cx){
    cx = cx || this.ctx();
    const seen = {}, out = [], own = this.ownReturn(c);
    Object.values(cx.byRow).forEach(({r, form}) => {
      const k = this.key(form, r.fy, r.q);
      if (seen[k]) return;
      seen[k] = 1;
      if (!this.locked(r.fy, r.q, form)) out.push({form, fy: r.fy, q: r.q, open: this.openTotal(r.fy, r.q, form, cx), own: !!own && own === k});
    });
    return out.sort((a, b) => (b.own - a.own) || b.fy.localeCompare(a.fy) || a.q.localeCompare(b.q) || this.FORMS.indexOf(a.form) - this.FORMS.indexOf(b.form));
  },
  // ---------------- a new challan goes in by itself (the owner, 14-Oct-2026) ----------------
  // A challan made from now on (typed by hand, uploaded, made from a Tally payment, or read from Tally) is marked autoPlace
  // "pending" where it is made; one already in the books never is, so nothing already allocated moves. Once Tally's own
  // tags are in (TDSTally.sync runs first), each pending challan with nothing used yet goes to the draft return of its own
  // type (homeForm) and quarter: the quarter it was deposited in, else the one before (the last month's TDS is paid in the
  // next quarter). Only that return's open deductions of the challan's section, dated on or before the deposit, oldest
  // first, each whole, up to the challan's tax (useBalance, the one rule). A return marked filed is never changed. A
  // challan whose type cannot be told is not placed: To fix of its quarter's returns asks which return.
  ownReturn(c){
    const d = TDS.ymd(c.date), form = this.homeForm(c);
    if (!form || !d) return "";
    if (c.placedIn) return c.placedIn;
    return this.key(form, TDS.fyOf(d), TDS.qOf(d));
  },
  // the words and the way to the return whose Challans tab suggests what a new challan pays: "Matches suggested on 26Q Q2 →"
  placedToast(p, lead){
    if (!p || !p.suggested) return toast(lead);
    toast(lead + " What it can pay is suggested on " + p.form + " " + p.q + " " + p.fy + ": confirm it there.", {actions: [{label: p.form + " " + p.q + " →", run: () => tdsGoTab(p.fy, p.q, p.form, "challans")}]});
  },
  // the challans whose type could not be told, deposited in this quarter or the next (To fix asks which return)
  unknownType(fy, q){
    return this.memo("unk" + fy + q, () => {
      const nq = q === "Q4" ? {fy: (num(fy.slice(0, 4)) + 1) + "-" + String(num(fy.slice(0, 4)) + 2).slice(2), q: "Q1"} : {fy, q: "Q" + (num(q.slice(1)) + 1)}, cx = this.ctx();
      return TDS.challans().filter(c => c.autoPlace === "unknown" && this.usedTax(c, cx) < 0.005 && ((TDS.fyOf(c.date) === fy && TDS.qOf(c.date) === q) || (TDS.fyOf(c.date) === nq.fy && TDS.qOf(c.date) === nq.q)));
    });
  },
  // ---------------- the register ----------------
  // every challan of the client's TAN: {c, uses: [{form, fy, q, tax, n, ids, locked, notes, portion}], bal}
  register(){
    return this.memo("register", () => {
      const cx = this.ctx();
      return TDS.challans().map(c => ({c, bal: this.balance(c, cx),
        uses: Object.values(cx.uses[c.id] || {}).sort((a, b) => (a.fy + a.q + a.form).localeCompare(b.fy + b.q + b.form))
          .map(u => Object.assign({}, u, {locked: this.locked(u.fy, u.q, u.form), notes: this.notes(c, u.form, u.fy, u.q), portion: this.portionFor(c, u.form, u.fy, u.q, cx)}))}));
    });
  },
  // the split of a challan's amount by head (the register's row shows the total; the split on hover)
  split(c){ return {tax: num(c.tax), interest: num(c.interest), fee: num(c.fee), others: num(c.others), total: r2(num(c.tax) + num(c.interest) + num(c.fee) + num(c.others))}; },
  // ---------------- challans entered by hand (the owner's request of 14-Oct-2026) ----------------
  // The same rules as every other challan once in (never overbooked, other form and earlier year with a note, filed returns
  // locked). Checked here, without TRACES: the TAN is the client's, the BSR code 7 digits, the date a real day not after
  // today, the serial 5 digits, the minor head 200 or 400, the nature of payment one FinCom knows, amounts not below nil
  // and not all nil, mode bank or online. The year is the date's (financial year). The challan itself is made by TDSCH.make,
  // as an uploaded one is.
  MODES: [["online", "Online (e-Pay Tax)"], ["bank", "Over the bank counter"]],
  realDay(d){ if (!/^\d{8}$/.test(d)) return false; const x = new Date(tallyDate(d) + "T00:00:00Z"); return !isNaN(x) && x.toISOString().slice(0, 10) === tallyDate(d); },
  srcWords(c){ return {tally: "From Tally", hand: "Entered by hand", upload: "Uploaded from the portal", books: "From a Tally payment"}[this.srcOf(c)] || ""; },
  // the register's row (round 3 B, the owner 14-Oct-2026): the source in two words beside the BSR code / serial
  srcShort(c){ return {tally: "Tally", hand: "by hand", upload: "portal", books: "Tally payment"}[this.srcOf(c)] || ""; },
  // "Set type" (round 3 B): a challan that gives no nature of payment (or a wrong one) gets one. Kept with the challan as
  // FinCom's own note (Tally is not changed), in the trail, and a challan of unknown type is then placed in its own draft
  // return as a new one is (autoPlace). Not while a filed return uses it.
  setNature(chId, code){
    const c = this.chOf(chId);
    if (!c) return {ok: false, why: "No such challan."};
    const fw = this.filedWords(c);
    if (fw) return {ok: false, why: fw};
    const raw = String(code || "").trim().toUpperCase(), section = /^6C[A-Z]{1,2}$/.test(raw) ? "20" + raw : raw;
    if (!TDSCH.secNorm(section)) return {ok: false, why: "Give the nature of payment (section code), e.g. 94C or 194C, 92B for salary."};
    const was = this.natureCode(c) || "none";
    c.section = section; c.natureCode = /^(9[2-6][A-Z]{0,3}|6C[A-Z]{1,2})$/.test(raw) ? raw : "";
    c.natureSet = {at: new Date().toISOString(), by: this.who(), was};
    this.log({act: "challan-edit", ch: c, tax: c.tax, note: "type set: " + was + " to " + (this.natureCode(c) || section)});
    let placed = null;
    if (c.autoPlace === "unknown"){ c.autoPlace = "pending"; this.forget(); placed = this.autoPlace(c, this.tallyLinked(), true); }
    this.forget(); this.done(); saveBooks();
    return {ok: true, placed};
  },
  // {ok, errors: {field: words}, c (the challan as it would be kept), dup, dupTally}
  check(x, editId){
    const e = {}, t = (v) => String(v == null ? "" : v).trim();
    let co = null; try { co = CO(); } catch (err){}
    const ctan = String((co && co.tan) || "").toUpperCase(), tan = t(x.tan || ctan).toUpperCase();
    if (!/^[A-Z]{4}\d{5}[A-Z]$/.test(tan)) e.tan = "The TAN is 10 characters: 4 letters, 5 digits, a letter.";
    else if (ctan && tan !== ctan) e.tan = "This client's TAN is " + ctan + ": a challan of another TAN belongs to that deductor.";
    if (!/^\d{7}$/.test(t(x.bsr))) e.bsr = "The BSR code is 7 digits.";
    const date = TDSCH.date8(t(x.date));
    if (!this.realDay(date)) e.date = "Give the date of deposit.";
    else if (date > istToday()) e.date = "The date of deposit cannot be after today.";
    else if (date < "20040401") e.date = "A challan of before April 2004 is not one TRACES holds.";
    if (!/^\d{5}$/.test(t(x.serial))) e.serial = "The challan serial number is 5 digits (as printed, with leading zeros).";
    const minor = t(x.minorHead || "200");
    if (minor !== "200" && minor !== "400") e.minorHead = "The minor head is 200 (TDS payable by taxpayer) or 400 (regular assessment).";
    // a TCS nature as the challan writes it (6CE, 6CR, ...) is section 206C and its letters
    const secIn = t(x.section).toUpperCase(), section = /^6C[A-Z]{1,2}$/.test(secIn) ? "20" + secIn : secIn;
    if (!TDSCH.secNorm(section)) e.section = "Give the nature of payment (section code), e.g. 94C or 194C, 92B for salary.";
    const AM = ["tax", "surcharge", "cess", "interest", "fee", "others"];
    AM.forEach(k => { const raw = t(x[k]).replace(/[₹\s]/g, ""); if (raw && !/^\d[\d,]*(\.\d{0,2})?$/.test(raw)) e[k] = /^-/.test(raw) ? "Not below nil." : "An amount in rupees."; });
    if (!AM.some(k => TDSCH.money2(x[k]) > 0) && !AM.some(k => e[k])) e.tax = "Give the amounts paid: they are all nil.";
    const mode = !x.mode || x.mode === "online" ? "online" : x.mode === "bank" ? "bank" : "";
    if (!mode) e.mode = "Online or over the bank counter.";
    // the challan, made as an uploaded one is (TDSCH.make), then what only a hand entry has
    const c = Object.keys(e).length ? null : Object.assign(TDSCH.make({bsr: t(x.bsr), serial: t(x.serial), date: tallyDate(date), section, minor, tax: x.tax, surcharge: x.surcharge, cess: x.cess,
      interest: x.interest, fee: x.fee, others: x.others}) || {}, {natureCode: /^(9[2-6][A-Z]{0,3}|6C[A-Z]{1,2})$/.test(secIn) ? secIn : "", year: TDS.fyOf(date), yearKind: "FY", mode, tan},
      t(x.note) ? {note: t(x.note).slice(0, 500)} : {});
    // the same BSR code, date and serial, of this TAN: never twice
    const dup = c ? TDS.challans().find(z => z.id !== editId && TDSCH.chKey(z) === TDSCH.chKey(c)) || null : null;
    const dupTally = dup && this.srcOf(dup) === "tally" ? dup : null;
    if (dup && !dupTally) e.dup = "Challan " + TDSCH.label(dup) + " is already in the register (" + this.srcWords(dup).toLowerCase() + "): the same BSR code, date and serial cannot be added twice.";
    if (dupTally) e.dup = "This challan was read from Tally already (" + TDSCH.label(dupTally) + "). Link your details to it rather than add a second copy.";
    return {ok: !Object.keys(e).length, errors: e, c, dup, dupTally};
  },
  filedWords(c){ const f = this.filedUsing(c); return f.length ? "A filed return uses this challan (" + f.map(u => u.form + " " + u.q + " " + u.fy).join(", ") + "): open a correction for it first." : ""; },
  canEdit(c){
    if (!c) return "No such challan.";
    if (this.srcOf(c) === "tally") return "This challan was read from Tally: change it in Tally, and it comes in again with the books.";
    return this.filedWords(c);
  },
  async keepReceipt(id, file){
    if (!file) return null;
    let co = null; try { co = CO(); } catch (e){}
    if (!co) return null;
    try { await FileStore.put(co.id, id, file); S.files[id] = file; } catch (e){}
    if (typeof CloudDocs === "object" && CloudDocs.on()) CloudDocs.add(co.id, id, file, "challan");
    return {name: file.name, size: file.size};
  },
  // add a challan typed in: {ok, why, errors, dupTally, c, placed}; it goes to its own draft return by itself (autoPlace)
  async addHand(x, file){
    const b = S.books; if (!b) return {ok: false, why: "Open the client's books first."};
    const r = this.check(x);
    if (!r.ok) return {ok: false, errors: r.errors, dupTally: r.dupTally, why: Object.values(r.errors)[0]};
    const c = Object.assign({id: uid("ch"), from: "hand", madeBy: "hand", autoPlace: "pending", enteredBy: this.who() || (typeof whoAmI === "function" ? whoAmI() : ""), enteredAt: new Date().toISOString()}, r.c);
    if (file){ const k = await this.keepReceipt(c.id, file); if (k) c.receipt = k; }
    b.challans = (b.challans || []).concat([c]);
    this.log({act: "challan-add", ch: c, tax: c.tax, interest: c.interest, fee: this.feeOf(c), note: "entered by hand" + (c.note ? ": " + c.note : "")});
    const placed = this.autoPlace(c);
    this.done(); saveBooks();
    return {ok: true, c, placed};
  },
  // a hand-typed challan that Tally already has: the person's note and receipt kept on Tally's challan (its figures stay Tally's)
  async linkToTally(chId, x, file){
    const c = this.chOf(chId);
    if (!c || this.srcOf(c) !== "tally") return {ok: false, why: "That challan is not one read from Tally."};
    const note = String((x && x.note) || "").trim();
    if (note) c.note = note.slice(0, 500);
    if (file){ const k = await this.keepReceipt(c.id, file); if (k) c.receipt = k; }
    c.linkedBy = this.who(); c.linkedAt = new Date().toISOString();
    this.log({act: "challan-link", ch: c, note: "details typed by hand linked to Tally's challan" + (note ? ": " + note : "")});
    this.done(); saveBooks();
    return {ok: true, c};
  },
  async editHand(chId, x, file){
    const c = this.chOf(chId);
    const no = this.canEdit(c); if (no) return {ok: false, why: no};
    const r = this.check(x, chId);
    if (!r.ok) return {ok: false, errors: r.errors, why: Object.values(r.errors)[0]};
    const used = this.usedTax(c);
    if (TDSCH.p(r.c.tax) < TDSCH.p(used)) { const why = money(used) + " of this challan's tax is used by returns: the tax cannot be less."; return {ok: false, errors: {tax: why}, why}; }
    const was = TDSCH.label(c) + ", tax " + money(c.tax);
    ["incomeTax", "surcharge", "cess", "fee", "others", "note", "cin"].forEach(k => { delete c[k]; });
    Object.assign(c, r.c, {editedBy: this.who(), editedAt: new Date().toISOString()});
    if (file){ const k = await this.keepReceipt(c.id, file); if (k) c.receipt = k; }
    this.log({act: "challan-edit", ch: c, tax: c.tax, interest: c.interest, fee: this.feeOf(c), note: "edited; was " + was});
    this.done(); saveBooks();
    return {ok: true, c};
  },
  deletedList(){ return ((this.books().challans) || []).filter(c => c.deleted); },
  async receipt(chId){
    const c = ((this.books().challans) || []).find(z => z.id === chId), r = c && c.receipt;
    if (!r) return;
    try { const f = await FileStore.get((CO() || {}).id, chId, r.docPath, r.name); if (!f) throw new Error("missing"); saveFile(r.name, f); }
    catch (e){ toast("The receipt is not on this computer" + (r.docPath ? " and could not be fetched from the firm's documents." : ". Attach it again.")); }
  },
  chOf(id){ return TDS.challans().find(z => z.id === id); },
  closeCorrection(fy, q, form){
    const b = S.books; if (!b || !b.tdsCorr) return false;
    const t = Object.assign({}, b.tdsCorr); delete t[this.corrKey(fy, q, form)]; b.tdsCorr = t;
    this.lockReturn(fy, q, form, "correction closed");
    this.done(); saveBooks(); return true;
  },
  // a return marked filed (TDSFiled.mark), or a correction closed: each of its allocations goes to the trail as locked
  lockReturn(fy, q, form, why){
    Object.entries(this.ctx().uses).forEach(([chId, m]) => { const u = m[this.key(form, fy, q)]; if (u) this.log({act: "lock", ch: this.chOf(chId), form, fy, q, tax: u.tax, locked: true, note: why || "return marked filed"}); });
  },
  // ---------------- auto-allocation ----------------
  // (TDSReg.sameYear, called by nothing, taken out with next-fix-tds-party for legacy.js's budget)
  // the return's deductions on no challan, oldest first (the smaller first on one day)
  openRows(fy, q, form, cx){
    return Object.values(this.byRow(cx)).filter(x => x.form === form && x.r.fy === fy && x.r.q === q && !x.r.challan && x.r.tds > 0).map(x => x.r)
      .sort((a, b) => String(TDS.ymd(a.date)).localeCompare(String(TDS.ymd(b.date))) || TDSCH.p(a.tds) - TDSCH.p(b.tds));
  },
  // challans this return uses beyond their amount (two browsers at once; an old tagging): To fix says so
  overUsed(fy, q, form){ const cx = this.ctx(); return TDS.challans().filter(c => (cx.uses[c.id] || {})[this.key(form, fy, q)] && this.balance(c, cx).tax < -0.005); },
  hasAlloc(c){ return Object.keys(this.uses()[c.id] || {}).length > 0 || this.explicit(c); },
  // why a challan cannot be deleted ("" when it can): one read from Tally, or one anything is allocated to
  canDelete(c){
    if (!c) return "No such challan.";
    if (this.srcOf(c) === "tally") return "This challan was read from Tally: remove it in Tally.";
    if (this.hasAlloc(c)) return "Deductions or an interest or fee portion are allocated to this challan: take them off first.";
    return "";
  },
  // a soft delete, with its reason (canDelete says when it cannot); restore brings it back
  deleteHand(chId, reason){
    const c = this.chOf(chId), no = this.canDelete(c);
    if (no) return {ok: false, why: no};
    const why = String(reason || "").trim();
    if (why.length < 3) return {ok: false, why: "Say why the challan is deleted."};
    c.deleted = {at: new Date().toISOString(), by: this.who(), reason: why.slice(0, 300)};
    this.log({act: "challan-delete", ch: c, tax: c.tax, note: "deleted: " + why.slice(0, 300)});
    this.done(); saveBooks();
    return {ok: true};
  },
  restore(chId){
    const c = ((this.books().challans) || []).find(z => z.id === chId && z.deleted);
    if (!c) return {ok: false, why: "No such deleted challan."};
    const dup = TDS.challans().find(z => TDSCH.chKey(z) === TDSCH.chKey(c));
    if (dup) return {ok: false, why: "Challan " + TDSCH.label(dup) + " is in the register again: this one cannot come back beside it."};
    delete c.deleted;
    this.log({act: "challan-add", ch: c, tax: c.tax, note: "restored"});
    this.done(); saveBooks(); return {ok: true};
  },
});
// ---- from src/js/81-tax-ledgers.js
Object.assign(TaxLed, {
  // the opening balance and Tally's nature of payment, from FinCom's cloud copy (read once a book; the ledger list itself
  // does not carry them). Nothing is asked of Tally
  async loadExt(cid){
    const bk = typeof TCloud === "object" && TCloud.on() && TCloud.has(cid) ? TCloud.book(cid) : null, cur = this.ext[cid];
    if (!bk || (cur && cur.book === bk.book && (cur.at || cur.busy))) return;
    this.ext[cid] = {book: bk.book, busy: true, by: (cur && cur.by) || {}};
    const q = sel => "tally_ledgers?select=" + sel + "&merged_into=is.null&book_id=eq." + encodeURIComponent(bk.book) + "&order=name.asc";
    let rows = null;
    for (const sel of ["name,open,tds_nature,tds_deductee_type", "name,open"]){ try { rows = await TCloud.restAll(q(sel)); break; } catch (e){ this.ext[cid].err = (e && e.message) || String(e); } }
    const by = {};
    [].concat(rows || []).forEach(r => { if (r && r.name) by[ledNm(r.name).toLowerCase()] = {open: r.open == null || r.open === "" ? null : num(r.open), nature: r.tds_nature || "", dtype: r.tds_deductee_type || ""}; });
    this.ext[cid] = {book: bk.book, at: new Date().toISOString(), by};
    if (typeof render === "function") render();
  },
  // the count for the notice line ("19 ledgers to confirm"): the same as LedMaster.pending, by kind
  pending(b, kind){
    return LedMaster.pending(b).filter(([n, m]) => { if (!kind || kind === "all") return true; const k = this.kindOfWhat(m.what) || this.kindOfName(n, (b.ledInfo || {})[n]); return !k || k === kind; });
  },
  // the ledgers to ask about: not confirmed, no answer from the rules or the master, not asked before with the same facts
  toAsk(b, rows){ return rows.filter(r => !r.ok && r.src !== "rule" && r.src !== "confirmed" && !(r.it && r.it.ai && r.it.ai.key === this.aiKey(b, r))); },
  aiKey(b, r){ const it = r.it || {}; return [r.n, r.group, (it.use || {}).n || 0].join("|"); },
  // what goes to the server for one ledger: name, group, opening, Tally's tax type and nature, the use, 3 sample entries
  // (the server masks identifiers and the parties named in them)
  payload(b, r, tl){
    const t = tl[r.n] || {}, it = r.it || ((b.ledCheck || {}).items || {})[r.n] || {}, use = it.use || {};
    return {name: r.n, group: r.group || t.group || "", chain: (t.chain || []).slice(0, 6), open: r.open, taxType: t.taxType || "", nature: t.nature || "",
      use: use.say || "not used in the day book", samples: (use.samples || []).slice(0, 3).map(s => s.date + " " + s.type + " " + s.side + " " + s.amt + " | " + (s.lines || []).join(", "))};
  },
  parties(b){ const set = new Set(); Object.keys(b.gstins || {}).concat(Object.keys(b.pans || {})).forEach(n => set.add(n));
    Object.entries(b.under || {}).forEach(([n, g]) => { if (/sundry (debtors|creditors)/i.test(g || "")) set.add(n); }); return Array.from(set).slice(0, 2000); },
  MAPK: {gst_output: ["gst", "output"], gst_input: ["gst", "input"], gst_rcm: ["gst_rcm", "output"], gst_ineligible: ["ineligible", "input"], tds_payable: ["tds_payable", ""], tds_receivable: ["tds_receivable", ""],
    tcs_payable: ["tcs_payable", ""], tcs_receivable: ["tcs_receivable", ""], tax_interest: ["", ""], not_tax: ["none", ""]},
  // one batch for the client (at most 100), kept with the books as the check's "ai" (src/js/57's shape): a guess, pending
  async ask(b, opts){
    opts = opts || {};
    const cid = b.cid;
    if (this.ai.busy[cid]) return 0;
    if (!this.aiOn() && !opts.force){ this.ai.err[cid] = "off"; return 0; }
    const a = this.all(b), rows = this.toAsk(b, a.rows.concat(a.more)).slice(0, 100);
    if (!rows.length) return 0;
    this.ai.busy[cid] = true; this.ai.asked[cid] = Date.now(); render();
    let j = null;
    try { j = await this.fetchGuess({action: "ledger_guess", client_id: cid, ledgers: rows.map(r => this.payload(b, r, a.tally)), parties: this.parties(b)}); this.ai.err[cid] = ""; }
    catch (e){ this.ai.err[cid] = (e && e.kind) === "off" || (e && e.kind) === "consent" ? "off" : (e && e.message) || "AI could not be asked"; }
    this.ai.busy[cid] = false;
    const c = LedCheck.st(b), at = new Date().toISOString(), byName = new Map(rows.map(r => [r.n, r]));
    let n = 0;
    ((j && j.guesses) || []).forEach(g => { const r = byName.get(g.name), k = this.MAPK[g.kind]; if (!r || !k) return;
      const it = c.items[g.name] = c.items[g.name] || {s: {what: "", conf: "low", ev: []}, use: {n: 0, say: "not used in the day book"}, state: "pending", tallyOnly: !r.inBooks};
      const what = g.kind === "tax_interest" ? (/TDS|TCS|19\d|206C/i.test(g.name) || /^tds/.test(g.section || "") ? "tds_interest" : "gst_interest") : k[0];
      it.ai = {what, side: k[1], tax: g.head || "", rate: g.rate == null ? null : num(g.rate), section: LedCheck.section(g.section || ""), conf: ["high", "medium", "low"].includes(g.confidence) ? g.confidence : "low",
        reason: String(g.reason || "").slice(0, 200), at, key: this.aiKey(b, r), model: (j && j.model) || ""};
      n++; });
    this.ai.last[cid] = {at, n, asked: rows.length, cached: (j && j.cached) || 0, usd: (j && j.usd) || 0};
    if (n){ Drafts.direct(() => saveBooks(), {bypass: true}); }
    render();
    return n;
  },
  // drawn with the page: the AI guess asked once by itself where the rules cannot tell (the owner: "a default guess from
  // AI reading every ledger should be there"); again only when a ledger's facts change
  auto(b, rows){
    const cid = b.cid;
    if (!cid || this.ai.busy[cid] || Date.now() - (this.ai.asked[cid] || 0) < 60000 || !this.aiOn()) return;
    if (!this.toAsk(b, rows).length) return;
    setTimeout(() => { if (S.books === b) this.ask(b); }, 0);
  },
  // the posting choices of each page
  postKeys(kind){
    if (kind === "gst") return [["gst:cgst", "Input CGST"], ["gst:sgst", "Input SGST"], ["gst:igst", "Input IGST"]];
    return rules().filter(r => r.basis !== "never").map(r => ["tds:" + r.id, r.label, r]);
  },
  // a person's choice from the list: checked (a TDS ledger of another section is refused), then confirmed
  postSet(co, key, value){
    value = String(value || "").trim();
    if (!co || !value) return false;
    const [k, sub] = choiceSplit(key);
    if (k === "tds"){ const r = ruleOf(sub), c = tdsLedgerCheck(co.id, value, Ledgers.sec(r.old)); if (!c.ok && c.msg){ toast(c.msg + "."); return false; } if (c.name) value = c.name; }
    if (k === "rcm"){ Drafts.direct(() => { co.gst = co.gst || {}; co.gst[sub] = value; Store.saveCompany(co); }, {bypass: true}); toast("Saved: " + value + "."); render(); return true; }
    choiceConfirm(co, key, value); toast("Confirmed: " + value + "."); render(); return true;
  },
  postUnconfirm(co, key){ const r = choiceUnconfirm(co, key); if (r) toast("Unconfirmed: " + r.value + ". Posting waits until it is confirmed again."); render(); return r; },
  // the rows for one page: TDS, GST, or all; a ledger no one can place yet is shown on both pages
  forKind(b, kind){
    const a = this.all(b), pick = r => kind === "all" || r.kind === kind || !r.kind;
    return {rows: a.rows.filter(pick), more: a.more.filter(pick), tally: a.tally};
  },
  // ---------- confirm, unconfirm ----------
  who(){ return typeof whoAmI === "function" ? whoAmI() : "this computer"; },
  write(m, a){
    LedMaster.applyWhat(m, a.what || "none");
    if (LedMaster.isGst(a.what)){ m.tax = a.tax || m.tax; m.side = a.side || m.side; if (a.rate != null && a.rate !== "") m.gstRate = num(a.rate); }
    if (LedMaster.isTds(a.what)){ m.section = a.section || ""; if (a.rate != null && a.rate !== "") m.rate = num(a.rate); }
  },
  // each row keeps its answer and is confirmed by this person; an AI guess or a rule guess not yet in the ledger master is
  // written into it first (the person's own choice, made by this click). Saved at once, with Undo
  confirm(b, names, how){
    const want = new Set([].concat(names || [])), a = this.all(b), rows = a.rows.concat(a.more).filter(r => want.has(r.n) && !r.ok && r.ans && r.ans.what);
    if (!rows.length) return 0;
    const was = LedPage.before(b, rows.map(r => r.n)), at = new Date().toISOString(), who = this.who();
    Drafts.direct(() => {
      b.map = b.map || {};
      rows.forEach(r => { const m = b.map[r.n] = b.map[r.n] || {n: 0};
        if (r.src === "ai" || !m.what){ this.write(m, r.ans); m.why = r.src === "ai" ? "AI guess, confirmed by " + who + ": " + (r.why || "") : r.why || m.why || ""; m.src = r.src === "ai" ? ["ai"] : m.src; } });
      const ns = rows.map(r => r.n), u = LedCheck.usage(b, ns);
      LedMaster.confirm(b, ns, true);
      rows.forEach(r => { const m = b.map[r.n], it = ((b.ledCheck || {}).items || {})[r.n];
        m.okHow = how || "row"; m.okFrom = r.src; delete m.unok; delete m.kept;
        m.hist = (m.hist || []).concat([{act: "confirm", by: who, at, says: r.says, from: r.src}]).slice(-12);
        m.prev = (was.find(x => x[0] === r.n) || [])[1] || null;
        if (it){ it.okSig = LedCheck.sig(u[r.n]); it.okAt = at; it.okBy = who; it.state = "confirmed"; } });
      LedPage.dirty(b); saveBooks();
    }, {bypass: true});
    S.ledUndo = {cid: b.cid, text: rows.length === 1 ? "Confirmed: " + rows[0].n + "." : rows.length + " ledgers confirmed.", list: was};
    render();
    return rows.length;
  },
  // back to "to confirm" with its last answer: the figures do not move (the returns read the same answer, now flagged in
  // To fix as unconfirmed); who and when are kept on the ledger. Filed returns are not touched: they are named
  unconfirm(b, n){
    const m = (b.map || {})[n]; if (!m || !m.ok) return null;
    const was = LedPage.before(b, [n]), at = new Date().toISOString(), who = this.who(), says = this.says(LedPage.ans(m)), filed = this.filedUsing(b, n);
    Drafts.direct(() => {
      const prevOk = {by: m.okBy || "", at: m.okAt || ""};
      LedMaster.confirm(b, [n], false);
      m.unok = {by: who, at, was: prevOk, says, filed};
      m.hist = (m.hist || []).concat([{act: "unconfirm", by: who, at, says}]).slice(-12);
      delete m.okHow; delete m.okFrom; delete m.kept; m.prev = was[0][1];
      const it = ((b.ledCheck || {}).items || {})[n]; if (it){ it.state = "pending"; delete it.okSig; }
      LedPage.dirty(b); saveBooks();
    }, {bypass: true});
    S.ledUndo = {cid: b.cid, text: "Unconfirmed: " + n + ". It is back to confirm, as " + says + "." + (filed.length ? " " + this.filedSay(filed) : ""), list: was};
    render();
    return {filed};
  },
  filedSay(f){ return (f.length === 1 ? "The filed return " + f[0] + " used" : f.length + " filed returns (" + f.slice(0, 3).join(", ") + (f.length > 3 ? ", …" : "") + ") used") + " the earlier choice; " + (f.length === 1 ? "it is" : "they are") + " not changed."; },
  // the returns marked filed that have entries on this ledger: TDS (b.tdsFiled, "fy|q|form") and GST (b.gstFiled[reg][ym])
  filedUsing(b, n){
    const out = [], qs = new Set(), yms = new Set();
    (b.vouchers || []).forEach(v => { if (v.cancel || !(v.ent || []).some(e => e.l === n)) return; const d = String(v.date || ""); if (!/^\d{8}$/.test(d)) return;
      try { qs.add(TDS.fyOf(d) + "|" + TDS.qOf(d)); } catch (e){} yms.add(d.slice(0, 6)); });
    Object.entries(b.tdsFiled || {}).forEach(([k, f]) => { const p = k.split("|"); if (f && qs.has(p[0] + "|" + p[1])) out.push((typeof TDS === "object" && TDS.formShort ? TDS.formShort(p[2], p[0]) : p[2]) + " " + p[1] + " " + p[0]); });
    Object.entries(b.gstFiled || {}).forEach(([reg, recs]) => Object.entries(recs || {}).forEach(([ym, r]) => { if (!r || !yms.has(ym)) return;
      const lab = typeof GSTR === "object" && GSTR.label ? GSTR.label(ym) : ym; if (r.r1) out.push("GSTR-1 " + lab); if (r.r3b) out.push("GSTR-3B " + lab); }));
    return out;
  },
  // ---------- the ledgers FinCom posts to (were Client setup's boxes) ----------
  // a search over the client's Tally ledgers: every word of the question that is not a filler word ("which ledger is")
  // counts; a TDS section in it ("194C", "94C") matches the ledger's section; the ledgers of a preferred group first
  find(cid, q, opts){
    opts = opts || {};
    const list = typeof Ledgers === "object" ? Ledgers.list(cid) : [], b = S.books && S.books.cid === cid ? S.books : null;
    const words = String(q || "").toLowerCase().replace(/[^a-z0-9%()&]+/g, " ").split(" ").filter(w => w && !/^(which|what|is|the|a|an|for|of|ledger|ledgers|in|tally|to|my|our)$/.test(w));
    const sec = typeof LedCheck === "object" ? LedCheck.section(q || "") : "";
    const out = [];
    list.forEach(l => {
      if (!l || !l.name) return;
      const hay = (l.name + " " + (l.group || "") + " " + (l.tdsNature || "") + " " + (l.taxType || "") + " " + (l.dutyHead || "")).toLowerCase();
      let score = 0;
      words.forEach(w => { if (hay.includes(w)) score += 2; else if (w === "payable" && /duties|tax/.test(hay)) score += 1; else if (w === "input" && /itc|input/.test(hay)) score += 1; });
      const ls = sec ? LedCheck.section(l.name) || LedCheck.section(l.tdsNature || "") : "";
      if (sec && ls === sec) score += 4; else if (sec && ls && ls !== sec) score -= 4;
      if (opts.prefer && opts.prefer.test(l.group || "")) score += 1;
      if (!words.length || score > 0) out.push({l, score, used: b && b.map && b.map[l.name] ? b.map[l.name].n || 0 : 0});
    });
    return out.sort((x, y) => y.score - x.score || y.used - x.used || x.l.name.localeCompare(y.l.name)).slice(0, opts.max || 30).map(x => x.l);
  },
  ai: {asked: {}, busy: {}, err: {}, last: {}},
  // ---------- what a ledger is for ----------
  kindOfWhat(w){ return !w || w === "none" ? "" : LedMaster.isTds(w) ? "tds" : LedMaster.isGst(w) ? "gst" : ""; },
  kindOfName(n, t){
    const tt = String((t && t.taxType) || "").toUpperCase();
    if (tt === "TDS" || tt === "TCS" || (t && t.nature)) return "tds";
    if (tt === "GST") return "gst";
    if (/\bTDS\b|\bTCS\b|\b19[2-9]\s*-?\s*[A-Z]{0,2}\b|\b206\s*C/i.test(n)) return "tds";
    if (/\bGST\b|\b(C|S|I|UT)\s*\.?\s*GST\b|\bCESS\b|\bRCM\b|REVERSE\s*CHARGE|\bITC\b/i.test(n)) return "gst";
    return "";
  },
  // ---------- the client's Tally ledgers (FinCom's cloud copy, the bridge's list, the masters file) ----------
  // {name -> {name, group, chain, open, taxType, nature, dutyHead, dtype}}
  tally(b){
    const cid = b.cid, out = {}, info = b.ledInfo || {}, ex = (this.ext[cid] || {}).by || {};
    const add = (n, x) => { if (!n) return; const o = out[n] = out[n] || {name: n, group: "", chain: [], open: null, taxType: "", nature: "", dutyHead: "", dtype: ""};
      ["group", "taxType", "dutyHead"].forEach(k => { if (!o[k] && x[k]) o[k] = x[k]; }); if (!o.nature && (x.tdsNature || x.nature)) o.nature = x.tdsNature || x.nature;
      if ((!o.chain || !o.chain.length) && Array.isArray(x.chain)) o.chain = x.chain.slice(); };
    (typeof Ledgers === "object" ? Ledgers.list(cid) : []).forEach(l => l && add(l.name, l));
    Object.entries(info).forEach(([n, i]) => add(n, i || {}));
    Object.values(out).forEach(o => { const e = ex[o.name.toLowerCase()]; if (e){ if (e.open != null) o.open = e.open; if (!o.nature && e.nature) o.nature = e.nature; if (e.dtype) o.dtype = e.dtype; }
      if (!o.group) o.group = (b.under || {})[o.name] || ""; if (!o.chain.length && o.group) o.chain = LedCheck.chain(b, o.name).length ? LedCheck.chain(b, o.name) : [o.group]; });
    return out;
  },
  // a Tally ledger that is about TDS or GST by what Tally says of it, or by its name
  taxLikeTally(t){ return !!(t && (/^(GST|TDS|TCS)$/i.test(t.taxType || "") || t.nature || LedMaster.taxLike(t.name, null, t))); },
  // ---------- the rows ----------
  says(a){ return a && a.what ? LedPage.says(a) : "Not known yet"; },
  // one ledger: its answer, where it came from, and what the page shows of it
  row(b, n, tl){
    const m = (b.map || {})[n] || null, it = ((b.ledCheck || {}).items || {})[n] || null, ai = it && it.ai && it.ai.what ? it.ai : null, t = (tl || this.tally(b))[n] || {};
    const s = LedPage.checkOf(b, n) || (!m && t.name ? this.ruleOfTally(b, t) : null);
    let ans = null, src = "none", why = "";
    if (m && m.ok){ ans = LedPage.ans(m); src = "confirmed"; why = m.why || ""; }
    else if (m && m.what){ ans = LedPage.ans(m); src = "rule"; why = m.why || ""; }
    else if (s && s.what){ ans = {what: s.what, side: s.side || "", tax: s.tax || "", rate: s.rate, section: s.section || ""}; src = "rule"; why = (s.ev || []).map(e => LedCheck.SRC[e.src] + ": " + e.say).join("; "); }
    else if (ai){ ans = {what: ai.what, side: ai.side || "", tax: ai.tax || "", rate: ai.rate, section: ai.section || ""}; src = "ai"; why = ai.reason || ""; }
    const kind = this.kindOfWhat(ans && ans.what) || this.kindOfName(n, t) || (ai ? this.kindOfWhat(ai.what) : "");
    const sec = ans && LedMaster.isTds(ans.what) ? ans.section || "" : "";
    return {n, m, it, ok: !!(m && m.ok), src, ans, says: this.says(ans), why, ai, aiSays: ai ? this.says(ai) : "", kind,
      group: t.group || (it && it.group) || (b.under || {})[n] || "", open: t.open == null ? null : t.open, tally: !!(t && t.name), inBooks: !!m,
      nature: kind === "tds" ? (t.nature || LedPage.nature(b, n, sec)) : "", dtype: t.dtype || "",
      itc: ans && LedMaster.isGst(ans.what) ? this.itc(ans) : "", used: m ? (m.n || 0) : 0, ex: LedPage.example(b, n),
      unok: m && !m.ok && m.unok ? m.unok : null, okBy: m && m.ok ? m.okBy || "" : "", okAt: m && m.ok ? m.okAt || "" : ""};
  },
  // the rules' answer for a ledger of Tally's list that no entry uses and the masters file did not bring (the check only
  // reads the books' ledgers): LedCheck.suggest on what Tally's list says of it (group, tax type, nature of payment, name);
  // kept for the list's version. Nothing is written: it counts in nothing until a person confirms it
  ruleOfTally(b, t){
    const k = t.name + "|" + t.group + "|" + t.taxType + "|" + t.nature, c = this._rt = this._rt && this._rt.b === b ? this._rt : {b, by: {}};
    if (k in c.by) return c.by[k];
    let s = null;
    try { const bb = Object.create(b); bb.ledInfo = Object.assign({}, b.ledInfo, {[t.name]: {group: t.group, taxType: t.taxType, tdsNature: t.nature, dutyHead: t.dutyHead}});
      s = LedCheck.suggest(bb, t.name, null, typeof LedMaster.tplFor === "function" ? LedMaster.tplFor(b, t.name) : null); } catch (e){ s = null; }
    return c.by[k] = s && s.what && s.conf !== "low" ? s : null;
  },
  itc(a){ return a.what === "ineligible" ? "ITC not to be taken" : a.what === "gst_common" ? "common credit (rule 42)" : /^gst_(setoff|interest|control)$/.test(a.what) ? "" : a.side === "input" ? "ITC eligible" : ""; },
  // every row: the ledger master's tax ledgers, the check's, Tally's tax ledgers, and those AI was asked about; "unclear":
  // the check's candidates (every ledger under Duties & Taxes, …) that neither the rules nor the master can tell
  all(b){
    const c = LedPage.ensure(b), tl = this.tally(b), map = b.map || {}, info = b.ledInfo || {}, main = new Set(), unclear = new Set();
    LedPage.main(b).forEach(r => main.add(r.n));
    Object.values(tl).forEach(t => { const m = map[t.name]; if (m && (m.ok || m.what === "none" || m.what === "bank" || m.what === "roundoff")) return; if (!m && this.taxLikeTally(t)) main.add(t.name); });
    (c.names || []).forEach(n => { const m = map[n];
      if (main.has(n) || (m && m.ok) || (m && m.byHand && m.what) || (m && /^(bank|roundoff)$/.test(m.what || "")) || LedPage.checkOf(b, n)) return;
      unclear.add(n); });
    const rows = Array.from(main).sort((x, y) => x.localeCompare(y)).map(n => this.row(b, n, tl));
    const more = Array.from(unclear).sort((x, y) => x.localeCompare(y)).map(n => Object.assign(this.row(b, n, tl), {unclear: true})).filter(r => r.src !== "confirmed");
    return {rows, more, tally: tl, info};
  },
  // ---------- the AI guess, for what the rules cannot tell ----------
  // on while the firm's assistant is on (on by default, the owner's decision of 14-Oct-2026; Settings › AI help); tests replace
  // fetchGuess with a fake
  aiOn(){
    if (typeof Cloud !== "object" || !Cloud.on() || typeof ASST !== "object") return false;
    const st = ASST.st().settings; if (!st && !ASST.st().settingsBusy) ASST.loadSettings(); return !!(st && !st.error && st.enabled);   // on by default since 14-Oct-2026 (the owner's decision); no consent tick
  },
  async fetchGuess(body){
    await Cloud.fresh().catch(() => {});
    const c = Cloud.cfg(), s = Cloud.sess();
    const r = await fetch(ASST.url(), {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, body: JSON.stringify(body)});
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !(j && j.guesses)) throw Object.assign(new Error(j.error || ("AI could not be asked (" + r.status + ").")), {kind: j.kind || "other"});
    return j;
  },
});
// ---- from src/js/82-registers.js
function vrExcel(){ vendorReconExcel().catch(e => toast("Could not make the file: " + (e.message || e))); }
function reconExcelGo(){ bankReconExcel().catch(e => toast("Could not make the file: " + (e.message || e))); }
// ---- from src/js/85-twob-auto.js
function m2bAgain(reg){ M2B.sync(reg, "match again", true); }
// (each name only when declared: a test's harness loads a file's names one by one, tests/harness.js)
if (typeof DB_LIMIT !== "undefined") globalThis.DB_LIMIT = DB_LIMIT;
if (typeof INR0 !== "undefined") globalThis.INR0 = INR0;
if (typeof shownNarr !== "undefined") globalThis.shownNarr = shownNarr;
if (typeof plainText !== "undefined") globalThis.plainText = plainText;
if (typeof txnColOn !== "undefined") globalThis.txnColOn = txnColOn;
if (typeof txnTable !== "undefined") globalThis.txnTable = txnTable;
if (typeof txnExcel !== "undefined") globalThis.txnExcel = txnExcel;
if (typeof TXN_COLS !== "undefined") globalThis.TXN_COLS = TXN_COLS;
if (typeof tdsSorted !== "undefined") globalThis.tdsSorted = tdsSorted;
if (typeof tdsMonths !== "undefined") globalThis.tdsMonths = tdsMonths;
if (typeof tdsQuarterChallans !== "undefined") globalThis.tdsQuarterChallans = tdsQuarterChallans;
if (typeof setupKeepFor !== "undefined") globalThis.setupKeepFor = setupKeepFor;
if (typeof keepAtSet !== "undefined") globalThis.keepAtSet = keepAtSet;
if (typeof gstSetYm !== "undefined") globalThis.gstSetYm = gstSetYm;
if (typeof gstSetReg !== "undefined") globalThis.gstSetReg = gstSetReg;
if (typeof rateSet !== "undefined") globalThis.rateSet = rateSet;
if (typeof readingToggle !== "undefined") globalThis.readingToggle = readingToggle;
if (typeof BANK_LEDGER_LABELS !== "undefined") globalThis.BANK_LEDGER_LABELS = BANK_LEDGER_LABELS;
if (typeof ruleWhenText !== "undefined") globalThis.ruleWhenText = ruleWhenText;
if (typeof bankToggle !== "undefined") globalThis.bankToggle = bankToggle;
if (typeof bkAmt !== "undefined") globalThis.bkAmt = bkAmt;
if (typeof stmtLabel !== "undefined") globalThis.stmtLabel = stmtLabel;
if (typeof applyGroup !== "undefined") globalThis.applyGroup = applyGroup;
if (typeof bankSearch !== "undefined") globalThis.bankSearch = bankSearch;
if (typeof bankToggleRow !== "undefined") globalThis.bankToggleRow = bankToggleRow;
if (typeof bankFocusGo !== "undefined") globalThis.bankFocusGo = bankFocusGo;
if (typeof reconPick !== "undefined") globalThis.reconPick = reconPick;
if (typeof bankSettingsShow !== "undefined") globalThis.bankSettingsShow = bankSettingsShow;
if (typeof bankStdLedger !== "undefined") globalThis.bankStdLedger = bankStdLedger;
if (typeof bankOptSet !== "undefined") globalThis.bankOptSet = bankOptSet;
if (typeof gst3bSet !== "undefined") globalThis.gst3bSet = gst3bSet;
if (typeof amendSetAct !== "undefined") globalThis.amendSetAct = amendSetAct;
if (typeof filedSetNotFiled !== "undefined") globalThis.filedSetNotFiled = filedSetNotFiled;
if (typeof assetSet !== "undefined") globalThis.assetSet = assetSet;
if (typeof assetRemove !== "undefined") globalThis.assetRemove = assetRemove;
if (typeof fsKindSet !== "undefined") globalThis.fsKindSet = fsKindSet;
if (typeof fsFyGo !== "undefined") globalThis.fsFyGo = fsFyGo;
if (typeof fsStockSet !== "undefined") globalThis.fsStockSet = fsStockSet;
if (typeof misRangeSet !== "undefined") globalThis.misRangeSet = misRangeSet;
if (typeof misQuickGo !== "undefined") globalThis.misQuickGo = misQuickGo;
if (typeof misFreqSet !== "undefined") globalThis.misFreqSet = misFreqSet;
if (typeof misBudSet !== "undefined") globalThis.misBudSet = misBudSet;
if (typeof auditRangeSet !== "undefined") globalThis.auditRangeSet = auditRangeSet;
if (typeof auditFreqSet !== "undefined") globalThis.auditFreqSet = auditFreqSet;
if (typeof auditFindingSet !== "undefined") globalThis.auditFindingSet = auditFindingSet;
if (typeof relAdd !== "undefined") globalThis.relAdd = relAdd;
if (typeof relSet !== "undefined") globalThis.relSet = relSet;
if (typeof relRemove !== "undefined") globalThis.relRemove = relRemove;
if (typeof tallySendAgain !== "undefined") globalThis.tallySendAgain = tallySendAgain;
if (typeof tbAskUse !== "undefined") globalThis.tbAskUse = tbAskUse;
if (typeof tallyPickFor !== "undefined") globalThis.tallyPickFor = tallyPickFor;
if (typeof bridgeSet !== "undefined") globalThis.bridgeSet = bridgeSet;
if (typeof bridgePin !== "undefined") globalThis.bridgePin = bridgePin;
if (typeof gstStateList !== "undefined") globalThis.gstStateList = gstStateList;
if (typeof GST_RATE_CHANGE !== "undefined") globalThis.GST_RATE_CHANGE = GST_RATE_CHANGE;
if (typeof salesRateWarnings !== "undefined") globalThis.salesRateWarnings = salesRateWarnings;
if (typeof SALES_UNITS !== "undefined") globalThis.SALES_UNITS = SALES_UNITS;
if (typeof taxLedgerFor !== "undefined") globalThis.taxLedgerFor = taxLedgerFor;
if (typeof salesVtAnswer !== "undefined") globalThis.salesVtAnswer = salesVtAnswer;
if (typeof salesVtNoticeDone !== "undefined") globalThis.salesVtNoticeDone = salesVtNoticeDone;
if (typeof salesSearch !== "undefined") globalThis.salesSearch = salesSearch;
if (typeof salesToggle !== "undefined") globalThis.salesToggle = salesToggle;
if (typeof salesSetCust !== "undefined") globalThis.salesSetCust = salesSetCust;
if (typeof draftSet !== "undefined") globalThis.draftSet = draftSet;
if (typeof draftItemRemove !== "undefined") globalThis.draftItemRemove = draftItemRemove;
if (typeof draftCust !== "undefined") globalThis.draftCust = draftCust;
if (typeof salesCfgCheck !== "undefined") globalThis.salesCfgCheck = salesCfgCheck;
if (typeof MODULE_ICON !== "undefined") globalThis.MODULE_ICON = MODULE_ICON;
if (typeof moduleIncluded !== "undefined") globalThis.moduleIncluded = moduleIncluded;
if (typeof billBack !== "undefined") globalThis.billBack = billBack;
if (typeof billFixPick !== "undefined") globalThis.billFixPick = billFixPick;
if (typeof goDocType !== "undefined") globalThis.goDocType = goDocType;
if (typeof txnGo !== "undefined") globalThis.txnGo = txnGo;
if (typeof tdsNrSet !== "undefined") globalThis.tdsNrSet = tdsNrSet;
if (typeof tdsTcsCode !== "undefined") globalThis.tdsTcsCode = tdsTcsCode;
if (typeof tdsFilter !== "undefined") globalThis.tdsFilter = tdsFilter;
if (typeof tdsToggle !== "undefined") globalThis.tdsToggle = tdsToggle;
if (typeof challanDelete !== "undefined") globalThis.challanDelete = challanDelete;
if (typeof certAdd !== "undefined") globalThis.certAdd = certAdd;
if (typeof certDelete !== "undefined") globalThis.certDelete = certDelete;
if (typeof gstViewGo !== "undefined") globalThis.gstViewGo = gstViewGo;
if (typeof acctPerson !== "undefined") globalThis.acctPerson = acctPerson;
if (typeof acctBackup !== "undefined") globalThis.acctBackup = acctBackup;
if (typeof acctDropOff !== "undefined") globalThis.acctDropOff = acctDropOff;
if (typeof cloudAuto !== "undefined") globalThis.cloudAuto = cloudAuto;
if (typeof docsKeep !== "undefined") globalThis.docsKeep = docsKeep;
if (typeof docYearsSet !== "undefined") globalThis.docYearsSet = docYearsSet;
if (typeof coSetRuleLedger !== "undefined") globalThis.coSetRuleLedger = coSetRuleLedger;
if (typeof coCommitRuleLedger !== "undefined") globalThis.coCommitRuleLedger = coCommitRuleLedger;
if (typeof coSetBlockRule !== "undefined") globalThis.coSetBlockRule = coSetBlockRule;
if (typeof firmSetupSave !== "undefined") globalThis.firmSetupSave = firmSetupSave;
if (typeof firmLogoRead !== "undefined") globalThis.firmLogoRead = firmLogoRead;
if (typeof firmSetName !== "undefined") globalThis.firmSetName = firmSetName;
if (typeof coClearIds !== "undefined") globalThis.coClearIds = coClearIds;
if (typeof custImsAdd !== "undefined") globalThis.custImsAdd = custImsAdd;
if (typeof custImsRemove !== "undefined") globalThis.custImsRemove = custImsRemove;
if (typeof custImsSet !== "undefined") globalThis.custImsSet = custImsSet;
if (typeof gstfJournal !== "undefined") globalThis.gstfJournal = gstfJournal;
if (typeof gst1aJson !== "undefined") globalThis.gst1aJson = gst1aJson;
if (typeof gsetApply !== "undefined") globalThis.gsetApply = gsetApply;
if (typeof gsetPick !== "undefined") globalThis.gsetPick = gsetPick;
if (typeof gsetFilingAdd !== "undefined") globalThis.gsetFilingAdd = gsetFilingAdd;
if (typeof gsetFilingDel !== "undefined") globalThis.gsetFilingDel = gsetFilingDel;
if (typeof gsetShared !== "undefined") globalThis.gsetShared = gsetShared;
if (typeof gsetSet !== "undefined") globalThis.gsetSet = gsetSet;
if (typeof gregAdd !== "undefined") globalThis.gregAdd = gregAdd;
if (typeof gregRemove !== "undefined") globalThis.gregRemove = gregRemove;
if (typeof gcontSet !== "undefined") globalThis.gcontSet = gcontSet;
if (typeof booksHasAny !== "undefined") globalThis.booksHasAny = booksHasAny;
if (typeof gqSetField !== "undefined") globalThis.gqSetField = gqSetField;
if (typeof gqSetPaid !== "undefined") globalThis.gqSetPaid = gqSetPaid;
if (typeof gqIffJson !== "undefined") globalThis.gqIffJson = gqIffJson;
if (typeof gqQuarterType !== "undefined") globalThis.gqQuarterType = gqQuarterType;
if (typeof viewGstApiCard !== "undefined") globalThis.viewGstApiCard = viewGstApiCard;
if (typeof supType !== "undefined") globalThis.supType = supType;
if (typeof supDraft !== "undefined") globalThis.supDraft = supDraft;
if (typeof supTab !== "undefined") globalThis.supTab = supTab;
if (typeof supArt !== "undefined") globalThis.supArt = supArt;
if (typeof supFilter !== "undefined") globalThis.supFilter = supFilter;
if (typeof supDstat !== "undefined") globalThis.supDstat = supDstat;
if (typeof supFiles !== "undefined") globalThis.supFiles = supFiles;
if (typeof supFdel !== "undefined") globalThis.supFdel = supFdel;
if (typeof supDl !== "undefined") globalThis.supDl = supDl;
if (typeof supSet !== "undefined") globalThis.supSet = supSet;
if (typeof supAct !== "undefined") globalThis.supAct = supAct;
if (typeof mfaKeyGroups !== "undefined") globalThis.mfaKeyGroups = mfaKeyGroups;
if (typeof signOutAll !== "undefined") globalThis.signOutAll = signOutAll;
if (typeof lkType !== "undefined") globalThis.lkType = lkType;
if (typeof lkSrc !== "undefined") globalThis.lkSrc = lkSrc;
if (typeof lkKind !== "undefined") globalThis.lkKind = lkKind;
if (typeof lkPer !== "undefined") globalThis.lkPer = lkPer;
if (typeof lkRec !== "undefined") globalThis.lkRec = lkRec;
if (typeof lkMonth !== "undefined") globalThis.lkMonth = lkMonth;
if (typeof lkShowFy !== "undefined") globalThis.lkShowFy = lkShowFy;
if (typeof lkOpen !== "undefined") globalThis.lkOpen = lkOpen;
if (typeof closedSet !== "undefined") globalThis.closedSet = closedSet;
if (typeof detailOpen !== "undefined") globalThis.detailOpen = detailOpen;
if (typeof postLedgerLine !== "undefined") globalThis.postLedgerLine = postLedgerLine;
if (typeof goSetupFor !== "undefined") globalThis.goSetupFor = goSetupFor;
if (typeof postJobHeld !== "undefined") globalThis.postJobHeld = postJobHeld;
if (typeof postRetryWhy !== "undefined") globalThis.postRetryWhy = postRetryWhy;
if (typeof postTimingWords !== "undefined") globalThis.postTimingWords = postTimingWords;
if (typeof postCanSettle !== "undefined") globalThis.postCanSettle = postCanSettle;
if (typeof postFixBill !== "undefined") globalThis.postFixBill = postFixBill;
if (typeof postPreviewOne !== "undefined") globalThis.postPreviewOne = postPreviewOne;
if (typeof postBackToReview !== "undefined") globalThis.postBackToReview = postBackToReview;
if (typeof postReplyRaw !== "undefined") globalThis.postReplyRaw = postReplyRaw;
if (typeof postIsoOf !== "undefined") globalThis.postIsoOf = postIsoOf;
if (typeof postRowHit !== "undefined") globalThis.postRowHit = postRowHit;
if (typeof choiceUnconfirm !== "undefined") globalThis.choiceUnconfirm = choiceUnconfirm;
if (typeof bankConfirmAccLedger !== "undefined") globalThis.bankConfirmAccLedger = bankConfirmAccLedger;
if (typeof payDetailSet !== "undefined") globalThis.payDetailSet = payDetailSet;
if (typeof payAskLedgers !== "undefined") globalThis.payAskLedgers = payAskLedgers;
if (typeof INTEGRATIONS !== "undefined") globalThis.INTEGRATIONS = INTEGRATIONS;
if (typeof tallyIntegrationLine !== "undefined") globalThis.tallyIntegrationLine = tallyIntegrationLine;
if (typeof booksSourceOf !== "undefined") globalThis.booksSourceOf = booksSourceOf;
if (typeof vrExcel !== "undefined") globalThis.vrExcel = vrExcel;
if (typeof reconExcelGo !== "undefined") globalThis.reconExcelGo = reconExcelGo;
if (typeof m2bAgain !== "undefined") globalThis.m2bAgain = m2bAgain;
if (typeof colChips !== "undefined") globalThis.colChips = colChips;
if (typeof challanFromBooks !== "undefined") globalThis.challanFromBooks = challanFromBooks;
if (typeof gsetIsd !== "undefined") globalThis.gsetIsd = gsetIsd;
if (typeof gstfUnsnap !== "undefined") globalThis.gstfUnsnap = gstfUnsnap;
if (typeof billFixLedger !== "undefined") globalThis.billFixLedger = billFixLedger;
if (typeof noneReadyWords !== "undefined") globalThis.noneReadyWords = noneReadyWords;
if (typeof r2SetTol !== "undefined") globalThis.r2SetTol = r2SetTol;
if (typeof gstfSnap !== "undefined") globalThis.gstfSnap = gstfSnap;
if (typeof gqIffFiled !== "undefined") globalThis.gqIffFiled = gqIffFiled;
if (typeof gqIffSkip !== "undefined") globalThis.gqIffSkip = gqIffSkip;
if (typeof revTds !== "undefined") globalThis.revTds = revTds;
if (typeof revPickAll !== "undefined") globalThis.revPickAll = revPickAll;
if (typeof custImsLetter !== "undefined") globalThis.custImsLetter = custImsLetter;
if (typeof bankLedUsedWhy !== "undefined") globalThis.bankLedUsedWhy = bankLedUsedWhy;
if (typeof tdsGoTab !== "undefined") globalThis.tdsGoTab = tdsGoTab;
/* @react-lazy: end */
