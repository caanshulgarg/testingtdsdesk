/* @react-lazy: begin 26-sales-invoice.js (the React app loads this file with its Sales screen (app/src/screens/Sales.jsx): build.py react_parts) */
/* Sales: the printed invoice (was in src/js/26) */
/* ---------- the printed invoice ---------- */
function invoiceHtml(x, co, cfg){
  const inter = isInterState(x, co);
  // (next-fix-audit-sales-einv) the registration the invoice is issued from (as the voucher's and the e-invoice's), with its
  // own address when it is not the main GSTIN; under LUT to an SEZ no IGST on any line (IGST Act s.16(3)(a))
  const own = salesCmpGstin({x}, co), home = stateOfGstin(own), lut = x.supply === "SEZWOP";
  if (own && own.toUpperCase() !== String(co.gstin || "").toUpperCase()) cfg = Object.assign({}, cfg, {address: cfg["address_" + own] || ""});
  const items = (x.items || []).filter(it => it.desc || num(it.taxable));
  const hsn = new Map();
  items.forEach(it => { const k = (it.hsn || "\u2014") + "|" + num(it.gstRate); const e = hsn.get(k) || {hsn: it.hsn || "\u2014", rate: num(it.gstRate), taxable: 0}; e.taxable = r2(e.taxable + num(it.taxable)); hsn.set(k, e); });
  const f = n => INR.format(r2(n));
  const e = esc;
  const lines = items.length ? items : [{desc: "As per details", hsn: "", qty: "", unit: "", rate: "", taxable: x.taxable, gstRate: num(x.taxable) ? r2((num(x.cgst) + num(x.sgst) + num(x.igst)) / num(x.taxable) * 100) : 0}];
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tax Invoice ' + e(x.number) + "</title><style>" +
    "@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#111;margin:0}" +
    ".inv{max-width:780px;margin:0 auto;border:1px solid #333}.row{display:flex}.cell{padding:6px 8px}.b{border-bottom:1px solid #333}.r{border-right:1px solid #333}" +
    "h1{font-size:18px;margin:0}h2{font-size:14px;margin:0;letter-spacing:.08em}table{width:100%;border-collapse:collapse}th,td{border:1px solid #333;padding:4px 5px;vertical-align:top}" +
    "th{background:#f0f0f0;font-size:10px}.n{text-align:right;white-space:nowrap}.muted{color:#555}.w50{width:50%}.tot td{font-weight:bold}.sign{height:70px}" +
    "@media print{.noprint{display:none}}</style></head><body>" +
    '<p class="noprint" style="text-align:center"><button onclick="window.print()">Print / Save as PDF</button></p>' +
    '<div class="inv"><div class="cell b" style="text-align:center"><h2>TAX INVOICE</h2>' + (x.irn ? '<div class="muted">IRN: ' + e(x.irn) + "</div>" : "") +
      (x.ackNo ? '<div class="muted">Ack. No.: ' + e(x.ackNo) + (x.ackDt ? " · Ack. Date: " + e(fmtDateTime(x.ackDt)) : "") + "</div>" : "") +
      (x.irnStatus === "cancelled" ? '<div><b>IRN CANCELLED</b></div>' : "") +
      // (the endorsement a supply to an SEZ carries, CGST Rules r.46, proviso)
      (/^SEZ/.test(x.supply || "") ? "<div><b>SUPPLY MEANT FOR SEZ UNIT OR SEZ DEVELOPER FOR AUTHORISED OPERATIONS " + (lut ? "UNDER BOND OR LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX" : "ON PAYMENT OF INTEGRATED TAX") + "</b></div>" : "") +
      // the signed QR code of the e-invoice (rule 48(4)), drawn in the printed page from the IRP's signed text
      (x.signedQr && x.irnStatus !== "cancelled" ? '<div id="einvqr" style="display:inline-block;margin-top:6px"></div><scr' + 'ipt src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></scr' + 'ipt>' +
        "<scr" + "ipt>try{new QRCode(document.getElementById('einvqr'),{text:" + JSON.stringify(String(x.signedQr)).replace(/</g, "\\u003c") + ",width:150,height:150,correctLevel:QRCode.CorrectLevel.L})}catch(e){}</scr" + "ipt>" : "") + "</div>" +
    '<div class="row b"><div class="cell r w50"><h1>' + e(co.name) + "</h1>" + (cfg.address ? "<div>" + e(cfg.address).replace(/\n/g, "<br>") + "</div>" : "") +
      (own ? "<div><b>GSTIN:</b> " + e(own) + "</div>" : "") + (co.pan || co.gstin ? "<div><b>PAN:</b> " + e(co.pan || String(co.gstin).slice(2, 12)) + "</div>" : "") +
      (home ? "<div><b>State:</b> " + e(GST_STATES[home] || "") + " (" + home + ")</div>" : "") + (cfg.phone ? "<div>Phone: " + e(cfg.phone) + "</div>" : "") + (cfg.email ? "<div>Email: " + e(cfg.email) + "</div>" : "") + "</div>" +
      '<div class="cell w50"><table style="border:0"><tbody>' +
      [["Invoice No.", x.number], ["Invoice Date", fmtDate(x.date)], ["Place of Supply", x.pos ? (GST_STATES[x.pos] || "") + " (" + e(x.pos) + ")" : ""], ["Reverse Charge", "No"], ["Order / PO Ref.", x.poNo], ["E-way Bill No.", x.ewayNo], ["Credit period", x.dueDays ? x.dueDays + " days" : ""]]
        .filter(r => r[1]).map(r => '<tr><td style="border:0;padding:2px 0" class="muted">' + r[0] + '</td><td style="border:0;padding:2px 0"><b>' + e(r[1]) + "</b></td></tr>").join("") + "</tbody></table></div></div>" +
    '<div class="cell b"><div class="muted">Bill to</div><div style="font-size:13px"><b>' + e(x.customerName) + "</b></div>" + (x.address ? "<div>" + e(x.address).replace(/\n/g, "<br>") + "</div>" : "") +
      "<div><b>GSTIN:</b> " + (x.customerGstin ? e(x.customerGstin) : "Unregistered") + (x.pos ? " &nbsp; <b>State:</b> " + e(GST_STATES[x.pos] || "") + " (" + e(x.pos) + ")" : "") + "</div></div>" +
    "<table><thead><tr><th>#</th><th>Description of goods / services</th><th>HSN/SAC</th><th class=\"n\">Qty</th><th>Unit</th><th class=\"n\">Rate</th><th class=\"n\">Disc %</th><th class=\"n\">Taxable value</th><th class=\"n\">GST %</th>" +
      (inter ? '<th class="n">IGST</th>' : '<th class="n">CGST</th><th class="n">SGST</th>') + '<th class="n">Amount</th></tr></thead><tbody>' +
      lines.map((it, i) => { const t = lut ? 0 : r2(num(it.taxable) * num(it.gstRate) / 100), c = r2(t / 2);
        return "<tr><td>" + (i + 1) + "</td><td>" + e(it.desc) + "</td><td>" + e(it.hsn || "") + '</td><td class="n">' + e(it.qty) + "</td><td>" + e(it.unit || "") + '</td><td class="n">' + (it.rate !== "" ? f(it.rate) : "") + '</td><td class="n">' + (num(it.disc) ? num(it.disc) : "") + '</td><td class="n">' + f(it.taxable) + '</td><td class="n">' + num(it.gstRate) + "%</td>" +
          (inter ? '<td class="n">' + f(t) + "</td>" : '<td class="n">' + f(c) + '</td><td class="n">' + f(t - c) + "</td>") + '<td class="n">' + f(num(it.taxable) + t) + "</td></tr>"; }).join("") +
      '<tr class="tot"><td colspan="7" class="n">Total</td><td class="n">' + f(x.taxable) + "</td><td></td>" + (inter ? '<td class="n">' + f(x.igst) + "</td>" : '<td class="n">' + f(x.cgst) + '</td><td class="n">' + f(x.sgst) + "</td>") + '<td class="n">' + f(num(x.taxable) + num(x.cgst) + num(x.sgst) + num(x.igst)) + "</td></tr></tbody></table>" +
    '<div class="row b"><div class="cell r w50"><div class="muted">Amount in words</div><div><b>' + e(rupeesInWords(x.total)) + "</b></div>" +
      (x.notes ? '<div style="margin-top:6px" class="muted">Notes</div><div>' + e(x.notes).replace(/\n/g, "<br>") + "</div>" : "") + "</div>" +
      '<div class="cell w50"><table><tbody><tr><td>Taxable value</td><td class="n">' + f(x.taxable) + "</td></tr>" +
      (inter ? '<tr><td>IGST</td><td class="n">' + f(x.igst) + "</td></tr>" : '<tr><td>CGST</td><td class="n">' + f(x.cgst) + '</td></tr><tr><td>SGST</td><td class="n">' + f(x.sgst) + "</td></tr>") +
      (num(x.cess) ? '<tr><td>Cess</td><td class="n">' + f(x.cess) + "</td></tr>" : "") + (num(x.roundOff) ? '<tr><td>Round off</td><td class="n">' + f(x.roundOff) + "</td></tr>" : "") +
      '<tr class="tot"><td>Invoice total</td><td class="n">\u20b9 ' + f(x.total) + "</td></tr></tbody></table></div></div>" +
    (hsn.size ? '<table><thead><tr><th>HSN/SAC</th><th class="n">Taxable value</th><th class="n">Rate</th>' + (inter ? '<th class="n">IGST</th>' : '<th class="n">CGST</th><th class="n">SGST</th>') + '<th class="n">Total tax</th></tr></thead><tbody>' +
      Array.from(hsn.values()).map(hh => { const t = r2(hh.taxable * hh.rate / 100), c = r2(t / 2); return "<tr><td>" + e(hh.hsn) + '</td><td class="n">' + f(hh.taxable) + '</td><td class="n">' + hh.rate + "%</td>" + (inter ? '<td class="n">' + f(t) + "</td>" : '<td class="n">' + f(c) + '</td><td class="n">' + f(t - c) + "</td>") + '<td class="n">' + f(t) + "</td></tr>"; }).join("") + "</tbody></table>" : "") +
    '<div class="row"><div class="cell r w50">' + (cfg.bankAc ? '<div class="muted">Bank details</div><div>' + e(cfg.bankName) + (cfg.bankBranch ? ", " + e(cfg.bankBranch) : "") + "<br>A/c No.: <b>" + e(cfg.bankAc) + "</b><br>IFSC: <b>" + e(cfg.bankIfsc) + "</b></div>" : "") +
      (cfg.terms ? '<div class="muted" style="margin-top:6px">Terms and conditions</div><div>' + e(cfg.terms).replace(/\n/g, "<br>") + "</div>" : "") + "</div>" +
      '<div class="cell w50" style="text-align:right"><div>For <b>' + e(co.name) + '</b></div><div class="sign"></div><div>' + e(cfg.signatory || "Authorised Signatory") + "</div></div></div>" +
    '<div class="cell" style="border-top:1px solid #333;text-align:center" class="muted">This is a computer-generated invoice.</div></div></body></html>';
}
// an invoice read again (was in src/js/25: used on this screen only)
async function rereadSales(v, force){
  const s = SL(); if (!s || salesIrnLocked(v)) return;
  const file = S.files["sv:" + v.id];
  if (!file){ toast("The file for this invoice is not on this computer any more. Upload it again."); return; }
  if (force === "claude" && !claudeReady()){ toast("Claude is not available on this plan or in this view."); return; }
  if (force === "google" && !googleReady()){ toast("Google OCR is not set up."); return; }
  s.busy = force === "claude" ? "Reading again with Claude\u2026" : force === "google" ? "Reading again with Google OCR\u2026" : "Reading again\u2026"; render();
  try {
    // an invoice out of a PDF of several: its own pages (next-fix-zoho-sales-pdf: it was read from page 1 again; older
    // ones by the pages in their file name)
    const pm = /pages? (\d+)(?:\u2013(\d+))?$/.exec(v.fileName || ""), pages = v.pages || (pm ? Array.from({length: (+pm[2] || +pm[1]) - +pm[1] + 1}, (x, i) => +pm[1] + i) : null);
    const r = await readSalesFile(file, s.cid, m => { s.busy = m + "\u2026"; render(); }, pages, force);
    Object.assign(v.x, r.x || {});
    v.method = r.method; v.problems = []; mapInvoice(v); saveSales();
    toast("Read again: " + (r.method || "") + ". Check the invoice.");
  } catch (e){ toast("Could not read it that way: " + errCopy(e && e.code)); }
  s.busy = ""; render();
}
// Why nothing can be posted (next-fix-sheet-import, 13-Nov-2026: "Post to Tally" was disabled, or did nothing, with no
// reason said): what the invoices under To review wait for, each invoice counted once by the first thing it needs, with
// where that is set. {text, btn, act} for the bar (app/src/screens/Sales.jsx), or null when nothing waits
function salesWhy(){
  const s = SL(), n = {};
  ((s && s.list) || []).filter(v => v.status === "review").forEach(v => {
    const p = (v.problems || [])[0], L = v.ledgerIssues || [], has = re => L.some(x => re.test(x));
    const k = p ? "fix" : has(/^sales ledger/) ? "sales" : has(/output ledger/) ? "tax" : has(/round-off/) ? "round" : has(/^customer ledger/) ? "cust" : L.length ? "tally" : "ok";
    n[k] = (n[k] || 0) + 1;
  });
  // (next-fix-sales-sync) the first correction named, whole: the bar showed the words before a colon only
  const fix1 = (((s && s.list) || []).find(v => v.status === "review" && (v.problems || []).length) || {problems: [""]}).problems[0];
  const W = {sales: "the sales ledger", tax: "the output GST ledgers", round: "the round-off ledger", cust: "a customer ledger", tally: "a ledger that is in Tally", fix: "a correction" + (fix1 ? " (" + fix1 + ")" : ""), ok: "only your Confirm"};
  const parts = Object.keys(W).filter(k => n[k]).map(k => n[k] + " invoice" + (n[k] === 1 ? " needs " : "s need ") + W[k]);
  if (!parts.length) return null;
  // next-fix-igst-pick: the output GST ledgers a person must choose (several fit, none by its state), each choice once
  // with its candidates, and how many waiting invoices it sets
  const ch = new Map();
  // (an invoice whose registration is not known, with several: chosen on its own row, never for the client: review of
  // 2f8b825a7; the bar says how many, and that the sheet's "Our GSTIN" column tells it)
  let unknown = 0;
  ((s && s.list) || []).filter(v => v.status === "review").forEach(v => { if ((v.taxAsk || []).some(a => !a.ck)) unknown++; (v.taxAsk || []).filter(a => a.ck).forEach(a => {
    const c = ch.get(a.ck) || {ck: a.ck, kind: a.kind, reg: a.reg, cands: a.cands, n: 0}; c.n++; ch.set(a.ck, c); }); });
  const set = n.sales || n.tax || n.round;
  return {text: parts.join("; ") + (set ? ": set it here" : ": see To review"), btn: set ? "Set it here" : "Open To review",
    act: () => { if (set) s.showSettings = true; else s.filter = "review"; render(); }, choices: Array.from(ch.values()), unknown};
}
// a credit note's number from its invoice's: "<number>-CN<n>", at most 16 of letters, digits, - and / (GSTR-1's note
// number): the invoice's end kept, cut at a / or - when it must be cut
function cnNumber(base, n){
  const suf = "-CN" + n, keep = 16 - suf.length, b = String(base).replace(/[^A-Za-z0-9\/-]/g, "");
  let t = b.slice(-keep); if (t.length < b.length && !/[\/-]/.test(b[b.length - keep - 1])) t = t.replace(/^[^\/-]*/, "") || b.slice(-keep);
  return t.replace(/^[\/-]+/, "") + suf;
}
// "Edit type" on an invoice held for a person (a sheet's negative amount, or "Purchase Return" on Sales): they say what
// it is; its amounts are taken positive, a credit note's number marked as a sheet's is, and it is held no more
function salesSetKind(id, k){
  const v = inv(id); if (!v || !k || !v.hold || v.status !== "review" || salesIrnLocked(v)) return;   // only a held invoice still in To review
  const x = v.x;
  ["taxable", "cgst", "sgst", "igst", "cess", "total"].forEach(f => { x[f] = Math.abs(num(x[f])); });
  (x.items || []).forEach(it => ["taxable", "igst", "cgst", "sgst", "tax"].forEach(f => { if (it[f] != null && it[f] !== "") it[f] = Math.abs(num(it[f])); }));
  x.noteKind = k === "invoice" ? "" : k;
  // (decided after the review of ad4be74c3) a credit note's number GSTR-1 takes: <number>-CN<n>, never one already here
  // (only when an invoice of that number is here: a number of its own is kept)
  if (k === "credit" && !/^cn|\(CN\)$|-CN\d+$/i.test(x.number) && SL().list.some(w => w !== v && !w.hold && (w.x.noteKind || "") !== "credit" && w.x.number === x.number)){ const b = String(x.number).replace(/[^A-Za-z0-9\/-]/g, ""), have = new Set(SL().list.map(w => String(w.x.number || "").toUpperCase()));
    let n = 0, c; do c = cnNumber(b, ++n); while (have.has(c.toUpperCase())); x.cnOf = x.number; x.number = c; }
  delete v.hold; mapInvoice(v); saveSales(); render();
}
// next-dup-cloud-only (the owner, 23-Nov-2026, "it should flow"; was next-fix-sales-readsoff): FinCom never reads Tally
// before posting. The duplicate check reads FinCom's cloud copy only (dupCopy: CloudTally.call, tally_vouchers_in, as
// from any other computer; no new Tally request). The same entry there (number, type, year, amount, customer: salesSameEntry): In Tally, quietly, with
// Tally's number (salesCheckTally), not posted; everything else goes. No data for the day, the copy not there or not
// answering (any error of the check): posted, no note and no warning in the result; only the invoice's own panel keeps
// one small line (v.copyCheck: DUP_NOT_CHECKED, or the old copy's time). Post to Tally and Post one by one both check so
const SALES_COPY_OLD = 10 * 60000;
// the cloud copy's last read from Tally: the latest of the bridge's read, its check of the copy against Tally, the last
// days read in
function salesCopyAt(cid){
  const bk = TCloud.book(cid), st = (bk && bk.state) || {};
  return [st.readAt, st.seen, bk && bk.daysAt].filter(x => x && Date.parse(x)).sort((a, b) => Date.parse(b) - Date.parse(a))[0] || "";
}
// (review 3: kept on the run's client and sales list while the copy answers: PostRun.keep)
const salesCheckSafe = PostRun.keep(function* (list){
  const co = CO(SL().cid);
  list.forEach(v => { delete v.copyCheck; });
  // (the same entry FinCom posted itself, salesDupOf: In Tally quietly, never posted twice; it needs no copy)
  list.forEach(v => { const o = v.status !== "intally" && salesDupOf(v); if (!o) return;
    v.status = "intally"; v.matchedAt = new Date().toISOString(); v.postNote = "Already in Tally"; v.postError = ""; v.tallyMatch = {key: "fincom:" + o.id, date: String(o.date || "").replace(/-/g, ""), number: o.number, type: o.type, party: o.party, amount: o.amount}; });
  SL().copySeen = null;   // (the review of d022969f8: only this run's read of the copy holds an invoice by its number)
  try { yield salesCheckTally(list, dupCopy); }
  catch (e){ SL().copySeen = null; list.forEach(v => { v.copyCheck = {note: DUP_NOT_CHECKED, off: true}; }); return; }
  salesNumberTaken(list);
  const at = salesCopyAt(co.id);
  if (at && Date.now() - Date.parse(at) <= SALES_COPY_OLD) return;
  const note = "Checked against FinCom's copy of Tally, last updated " + (at ? tallyHm(at) : "at a time not known") + ". Invoices entered in Tally after that were not checked.";
  list.filter(v => v.status !== "intally").forEach(v => { v.copyCheck = {at, note}; });
});
// next-no-exceptions (staging, 7-Dec-2026: 19 invoices numbered INV/2026-27/0439 to 0459 sent while Tally already had
// those numbers on other invoices of FinCom's earlier posting; 13-Nov-2026: 16 invoices sent again dated a day later,
// Tally holding them by number): an invoice whose number Tally already has on ANOTHER entry of the same voucher type is
// held before sending, so Tally does not set it aside. Only by this run's read of FinCom's copy (salesCheckTally's
// vouchers; none read: nothing held), never an entry a person said is not this invoice's (salesNotOf), the numbers
// compared as Tally compares them (the whole number, its zeros and separators kept; letter case aside). FinCom does not
// know whether the type prevents duplicates, so the words say "held so it is not set aside"; Send anyway (v.dupNoOk set
// to the number) sends it as it is
function salesNumberTaken(list){
  const seen = (SL() && SL().copySeen) || [], lc = s => String(s || "").toLowerCase().trim();
  if (!seen.length) return 0;
  const by = new Map(); seen.forEach(x => { const k = lc(x.number); if (k) (by.get(k) || by.set(k, []).get(k)).push(x); });
  let n = 0;
  list.forEach(v => { if (v.status !== "ready" || (v.dupNoOk && v.dupNoOk === v.x.number)) return;
    const not = salesNotOf(v), no = lc(v.x.number);
    if (not.includes("num:" + normInvNo(v.x.number))) return;
    const x = (by.get(no) || []).find(t => (!t.type || lc(t.type) === lc(salesVt(v.x))) && !not.includes(salesTallyKey(t)));
    if (!x) return;
    v.status = "review"; v.dupNo = {number: String(x.number || ""), date: String(x.date || ""), party: String(x.party || ""), type: String(x.type || "")};
    v.postError = "Not sent: Tally already has an entry numbered " + (x.number || v.x.number) + (x.type ? " (" + x.type + (x.party ? ", " + x.party : "") + (x.date ? ", " + fmtDate(String(x.date).replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3")) : "") + ")" : "") +
      "; FinCom held this one so it isn't set aside \u2014 renumber, or press Send anyway.";
    mapInvoice(v); n++; });
  return n;
}
// next-fix-sales-upload (item 4): Tally's answer "created 0 of N" with exceptions and no line error (the bridge's words,
// bridge-go/post.go replyLine; its own fallback "Tally reported an exception" is lost when the request held several):
// a definite refusal of the whole request. Returns {n, exceptions} or null
function salesRefusal(r){
  if (!r || r.ok !== false || r.held || r.outcomeUnknown || r.notAllowed || r.pendingCheck) return null;
  const said = String(r.message || ""), m = said.match(/created\s+0\s+of\s+(\d+)/i);
  const has = k => r[k] != null && r[k] !== "";
  const created = has("created") ? num(r.created) : m ? 0 : NaN;
  if (created !== 0 || num(r.altered) > 0 || r.accepted === true) return null;
  if ([].concat(r.lineError || []).filter(x => String(x || "").trim()).length) return null;
  const exc = has("exceptions") ? num(r.exceptions) : num((said.match(/exceptions\s+(\d+)/i) || [])[1]);
  if (!(exc > 0)) return null;
  return {n: num(r.batchN) || (m ? num(m[1]) : 1), exceptions: exc};
}
function salesRefusalHint(no, single){
  return single ? "Tally would not take this voucher and gave no reason (an exception, no line error). Open it in Tally\u2019s import (or check its customer and sales ledgers, the voucher type, the GST details and the date), put it right here, then post it again."
    : "Tally created none of the " + no.n + " vouchers sent together and gave no reason (" + no.exceptions + " exception" + (no.exceptions === 1 ? "" : "s") + ", no line error). One voucher Tally will not take can stop all of them: post them one by one to find which.";
}
function salesMarkRefused(v, r, no, single, hint){
  v.refused = {at: new Date().toISOString(), n: no.n, exceptions: no.exceptions, single: !!single, said: plainMsg(r && r.message) || "", hint: hint || salesRefusalHint(no, single)};
  v.postError = "Refused by Tally: " + v.refused.hint + (v.refused.said ? " [" + v.refused.said + "]" : "");
  delete v.postJob; v.status = "review"; mapInvoice(v);
}
// (review 5) an invoice's result from Tally while the posting runs (postSalesRun), the mapping it always had, kept in one
// place: refused (Tally's definite refusal), unconfirmed (Tally took it, not confirmed), posted, held (queued in FinCom's
// cloud), or error (Tally's words)
function salesAnswer(v, r, co, c){
  const no = salesRefusal(r);
  if (no){ salesMarkRefused(v, r, no); return "refused"; }
  if (r && r.ok && !postTaken(r)){ v.postError = salesUnconfirmed(r); return "unconfirmed"; }
  if (r && r.ok){ v.status = "posted"; v.postedAt = c.now; v.postError = ""; v.postedInto = r.company || ""; v.postedOptional = salesOptional(r, co); v.sentOptional = salesSentOptional(co, c.since); learnCustomer(v); return "posted"; }
  if (r && r.held){ v.postError = plainMsg(r.message); v.postJob = r.job; return "held"; }
  v.postError = plainMsg(r && r.message) || "Tally did not confirm this invoice."; return "error";
}
// "Post one by one to find the cause": each invoice Tally refused in a batch is sent again on its own, through the same
// posting path (Bridge.post: the same voucher XML, one voucher a request). Allowed because "created 0" is a definite
// refusal: Tally made nothing of the request (the bridge forgets such a request, the cloud's id is not live). Each one's
// own answer is kept on it and listed (s.oneByOne). With ids (an invoice's own "Try again"): those invoices, refused on
// their own too, or held as not confirmed. The duplicate check runs first, every time
// (review 3, H2) a posting run like Post to Tally: bound to its client, its sales list and bank data to the end, and one
// posting at a time (PostRun, src/js/00-core.js)
// Send anyway (next-zero-exceptions): an invoice held because Tally already has its number goes as it is, on its own,
// through the same path (Tally takes a duplicate number unless the type prevents duplicates; the duplicate check skips it)
function salesSendAnyway(id){
  const s = SL(), v = s && s.list.find(x => x.id === id);
  if (!v || !v.x || !v.x.number){ toast("This invoice is not held for its number."); return Promise.resolve(); }
  v.dupNoOk = v.x.number; delete v.dupNo; v.refused = v.refused || {single: true, at: new Date().toISOString(), anyway: true}; saveSales();
  return salesPostOneByOne([id]);
}
function salesPostOneByOne(ids){
  const s = SL();
  if (!s) return Promise.resolve();
  return PostRun.run({cid: s.cid, sales: s, b: S.bank && S.bank.cid === s.cid ? S.bank : null, what: "sales invoices"}, salesOneByOneRun(ids)).catch(salesPostFailed);
}
function* salesOneByOneRun(ids){
  const s = SL(), co = CO(s.cid);
  let list = s.list.filter(v => v.status === "review" && !(window.postRegHeld && postRegHeld(s.cid, v)) && (ids ? ids.includes(v.id) && (v.refused || v.needsCheck) : v.refused && !v.refused.single));
  if (!list.length){ toast(ids ? "This invoice is not waiting to be tried again." : "No invoice refused in a batch is waiting."); return; }
  if (!(yield ensureTallyCompany(co))) return;
  const tn = tallyCoName(co), out = [];
  s.oneByOne = {at: new Date().toISOString(), rows: out};
  try {
    s.busy = "Checking FinCom\u2019s copy of Tally for invoices already booked\u2026"; render();
    yield salesCheckSafe(list);
    list.filter(v => v.status === "intally").forEach(v => { delete v.refused; out.push({id: v.id, number: v.x.number, ok: true, word: "Already in Tally: not posted again"}); });
    list = list.filter(v => v.status !== "intally");
    for (let i = 0; i < list.length; i++){
      const v = list[i];
      s.busy = "Posting one by one: " + (i + 1) + " of " + list.length + " (" + v.x.number + ")\u2026"; render();
      const masters = mastersFor([v]), now = new Date().toISOString();
      let r = null;
      try {
        const j = yield Bridge.post({company: tn, client: co.id, masters: masters.map(l => ({id: "led:" + l.name, xml: (/sundry/i.test(l.group || "sundry") ? customerMasterXml : ledgerMasterXml)(l)})), vouchers: [{id: v.id, xml: salesVoucherXml(v, co), dupNoOk: v.dupNoOk || ""}]});
        const by = new Map([].concat(j.results || []).map(x => [x.id, x]));
        masters.forEach(l => { const m = by.get("led:" + l.name); if (m && m.ok){ l.sent = true; l.sentAt = now; } });
        r = by.get(v.id) || null;
      } catch (e){ r = {ok: false, outcomeUnknown: true, message: (e && e.message) || String(e)}; }
      const no = salesRefusal(r), tallySaid = plainMsg(r && r.message) || "";
      // Tally said why and made nothing (a line error with created 0): its words, the invoice put right and posted again
      const told = r && r.ok === false && !r.outcomeUnknown && !r.held && r.created != null && r.created !== "" && num(r.created) === 0 && !num(r.altered) && [].concat(r.lineError || []).some(x => String(x || "").trim());
      let word;
      delete v.refused; delete v.needsCheck;
      if (postTaken(r)){ v.status = "posted"; v.postedAt = now; v.postError = ""; v.postedInto = r.company || ""; v.postedOptional = salesOptional(r, co); v.sentOptional = salesSentOptional(co, now); learnCustomer(v); word = "Posted"; }
      // (third review, L5) an invoice sent on its own through another computer's bridge: those words alone
      else if (r && r.held){ v.status = "ready"; v.postError = tallySaid; v.postJob = r.job; word = r.routed ? tallySaid : "Queued: " + tallySaid; }
      // (next-zero-exceptions) held by the check before sending (app/src/lib/zeroExc.js; Send anyway goes this way too): nothing
      // went to Tally, so never "not confirmed": the check's own words, and the invoice stays unsent until put right
      // (third review, L5) the place named is where the invoice is now (To review or Ready to post), never another
      else if (r && r.gate){ mapInvoice(v); v.postError = tallySaid.replace(/(stays|waits) in Ready to post/, "$1 in " + (v.status === "review" ? "To review" : "Ready to post")); word = "Not sent: " + v.postError.replace(/^(Not sent|Waiting): /, ""); }
      else if (no){ salesMarkRefused(v, r, {n: 1, exceptions: no.exceptions}, true); word = "Refused by Tally on its own, with no reason given: this voucher is one that stops the batch"; }
      else if (told){ v.postError = tallySaid; mapInvoice(v); word = "Not posted: " + tallySaid; }
      // (no answer, a timeout, an answer not read back, anything else: it may be in Tally; held until the check runs again)
      else { v.needsCheck = true; v.postError = "Not confirmed: check Tally before posting again" + (tallySaid ? " [" + tallySaid + "]" : ""); mapInvoice(v); word = "Not confirmed: check Tally before posting again"; }
      out.push({id: v.id, number: v.x.number, ok: v.status === "posted", word});
      saveSales();
    }
  } finally { s.busy = ""; saveBank({newLed: true}); saveSales(); render(); }
  const okN = out.filter(x => x.ok).length;
  toast("One by one: " + okN + " of " + out.length + " posted" + (okN < out.length ? "; the rest say why under To review" : "") + ".");
  render();
}
// The owner (16-Nov-2026): every ledger FinCom set on an invoice can be changed by a person, on the invoice (a searchable
// box of the client's exact Tally ledger names) and on several at once; what a person picks is kept ("set by you"),
// never worked out again, until they press "undo, let FinCom pick". Posted invoices are not changed.
//   role: "party" | "sales" | "igst" | "cgst" | "sgst" | "cess"; rate: the GST rate of the line ("all" in bulk)
// Returns whether the invoice had such a line (false: nothing changed)
function salesLineSet(v, role, rate, ledger){
  const l = exactLedger(ledger); if (!l || !v || !["review", "ready"].includes(v.status)) return false;
  const lines = salesLines(v), all = rate === "all" || rate == null || rate === "";
  if (role === "party"){
    if (v.custSource !== "Set by you") v.custWas = {ledger: v.customerLedger || "", source: v.custSource || "", user: !!v.userLedger, sure: !!v.custSure};
    v.customerLedger = l; v.userLedger = true; v.custSource = "Set by you";
  } else if (role === "sales"){
    const rates = lines.filter(x => x.role === "sales" && (all || num(x.rate) === num(rate))).map(x => num(x.rate));
    if (!rates.length) return false;
    v.salesLedgers = Object.assign({}, v.salesLedgers); v.salesBy = Object.assign({}, v.salesBy);
    const was = (lines.find(x => x.role === "sales" && (all || num(x.rate) === num(rate))) || {}).ledger || "";   // the ledger it replaces
    rates.forEach(r => { if (!v.salesBy[r]) v.salesBy[r] = {was: (v.salesLedgers || {})[r] || ""}; v.salesLedgers[r] = l; });
    salesLearnLedger(v, l, was);
  } else {
    const keys = [].concat(...lines.filter(x => x.role === "tax" && x.kind === role).map(x => x.keys || [])).filter(k => role === "cess" || all || k === salesTaxKey(role, rate));
    if (!keys.length) return false;
    v.taxLedgers = Object.assign({}, v.taxLedgers); keys.forEach(k => { v.taxLedgers[k] = l; });
  }
  delete v.refused;   // (changed: not the voucher Tally refused)
  mapInvoice(v);
  return true;
}
// the sales ledger a person picked on an invoice: one labelled example (ml_examples 'sales_ledger', migration 256; item_ref
// as the nightly job's open invoices, sales:<id>), sent by the bank's sender (lib/learnLoop.js, through window.mlRecord)
function salesLearnLedger(v, l, was){
  try {
    const x = v.x || {}, cid = SL() && SL().cid, susp = globalThis.__learnLoop ? globalThis.__learnLoop.isSuspense(l) : /suspense/i.test(l);
    if (!cid || typeof window.mlRecord !== "function") return;
    const eid = "sl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    v.mlSales = {eid, l};   // (its Undo names this example: salesUndo, src/js/26-sales-from-a-marketplace.js)
    window.mlRecord([{eid, client_id: String(cid), task: "sales_ledger", item_ref: "sales:" + v.id,
      event: was && was !== l ? "correct" : "confirm", label: l, suggested: was || null, suggested_by: was ? "sales" : "none", is_human: true, decided_at: new Date().toISOString(),
      features: Object.assign({narr: (x.items || []).map(i => (i && i.desc) || "").filter(Boolean).join(" | ").slice(0, 160), party: x.customerName || "", gstin: x.customerGstin || "",
        amt: num(x.taxable) || 0, vtype: "Sales", date: x.date || ""}, susp ? {suspense: true} : {})}]);
  } catch (e){ /* never in the way */ }
}
// "undo, let FinCom pick": the person's choice on that line is let go, the ledger worked out as for any invoice
function salesLineUnset(id, role, keys){
  const s = SL(), v = inv(id); if (!v || !["review", "ready"].includes(v.status)) return;
  const before = [salesSnapshot(v)];
  if (role === "party"){
    const w = v.custWas; delete v.custWas;
    if (w && exactLedger(w.ledger)){ v.customerLedger = w.ledger; v.custSource = w.source; v.userLedger = w.user; v.custSure = w.sure; }
    else { v.customerLedger = ""; v.userLedger = false; v.custSource = ""; }
  } else if (role === "sales"){
    [].concat(keys).forEach(r => { const b = (v.salesBy || {})[r]; if (!b) return; if (b.was) v.salesLedgers[r] = b.was; else delete v.salesLedgers[r]; delete v.salesBy[r]; });
  } else [].concat(keys || []).forEach(k => { if (v.taxLedgers) delete v.taxLedgers[k]; });
  mapInvoice(v); salesSetUndo("Invoice " + esc(v.x.number || "") + ": FinCom picks the ledger again", before); saveSales(); render();
}
// one line of the invoice that is open (or any invoice by id), from its box
function salesLinePick(id, role, rate, ledger){
  const s = SL(), v = inv(id);
  if (!exactLedger(ledger)){ toast("\u201c" + ledger + "\u201d is not a Tally ledger. Choose one from the list."); return false; }
  if (!v || !["review", "ready"].includes(v.status)){ toast("A posted invoice is not changed."); return false; }
  if (role === "party"){ setCustomerLedger(v, ledger); render(); return true; }
  const before = [salesSnapshot(v)];
  if (!salesLineSet(v, role, rate, ledger)) return false;
  salesSetUndo("Invoice " + esc(v.x.number || "") + ": " + esc(role) + " \u2192 <b>" + esc(exactLedger(ledger)) + "</b>", before); saveSales(); render();
  return true;
}
// "Change ledger" on the invoices ticked: one line (sales, party, IGST, CGST, SGST or cess; a rate, or all) on each that
// is not posted; undone with Undo
function salesBulkLine(role, rate, ledger){
  const s = SL(), l = exactLedger(ledger);
  if (!l){ toast("\u201c" + ledger + "\u201d is not a Tally ledger. Choose one from the list."); return null; }
  const rows = salesSel(), before = [];
  let changed = 0, skipped = 0;
  rows.forEach(v => {
    if (!["review", "ready"].includes(v.status)){ skipped++; return; }
    const snap = salesSnapshot(v);
    if (salesLineSet(v, role, rate, l)){ changed++; before.push(snap); s.sticky.add(v.id); } else skipped++;
  });
  if (before.length) salesSetUndo("Changed the " + esc(role) + " ledger on " + changed + " invoice" + (changed === 1 ? "" : "s") + " \u2192 <b>" + esc(l) + "</b>", before);
  saveSales();
  const msg = "Changed on " + changed + " invoice" + (changed === 1 ? "" : "s") + "; " + skipped + " skipped (posted / no such line)";
  s.bulkLineMsg = msg; toast(msg + "."); render();
  return {changed, skipped};
}
if (typeof salesLinePick !== "undefined") globalThis.salesLinePick = salesLinePick;
if (typeof salesLineUnset !== "undefined") globalThis.salesLineUnset = salesLineUnset;
if (typeof salesBulkLine !== "undefined") globalThis.salesBulkLine = salesBulkLine;
if (typeof salesSetKind !== "undefined") globalThis.salesSetKind = salesSetKind;
if (typeof salesPostOneByOne !== "undefined") globalThis.salesPostOneByOne = salesPostOneByOne;
if (typeof salesSendAnyway !== "undefined") globalThis.salesSendAnyway = salesSendAnyway;
if (typeof salesCheckSafe !== "undefined") globalThis.salesCheckSafe = salesCheckSafe;
if (typeof salesAnswer !== "undefined") Object.assign(globalThis, {salesAnswer, salesRefusal, salesRefusalHint, salesMarkRefused});
if (typeof rereadSales !== "undefined") globalThis.rereadSales = rereadSales;
if (typeof salesWhy !== "undefined") globalThis.salesWhy = salesWhy;
/* ---------- reading an uploaded sales invoice (was in src/js/25; readSalesFile there loads this file first) ---------- */
function salesPrompt(text, fileName, nImages, co){
  return "You read an Indian GST sales (tax) invoice issued by " + co.name + (co.gstin ? " (GSTIN " + co.gstin + ")" : "") + ". The customer is the buyer / bill-to party.\n" +
    (text ? "Text found in the file (may be incomplete):\n" + String(text).slice(0, 6000) + "\n" : "") +
    (nImages ? "The invoice pages are attached as " + nImages + " image(s).\n" : "") +
    "File name: " + fileName + "\n" +
    'Reply with only JSON: {"invoiceNo":"","invoiceDate":"YYYY-MM-DD","sellerGstin":"","customerName":"","customerGstin":"","customerAddress":"","placeOfSupply":"state name or 2-digit code",' +
    '"items":[{"description":"","hsn":"","qty":0,"unit":"","rate":0,"taxable":0,"gstRate":0}],"taxableValue":0,"cgst":0,"sgst":0,"igst":0,"cess":0,"roundOff":0,"totalAmount":0,"irn":"","dueDays":0}. ' +
    "Use 0 or empty when a value is not on the invoice. Amounts are plain numbers without commas.";
}
function salesFromClaude(j, co){
  const g = s => fixGstin(s).value || "";
  const cust = g(j.customerGstin);
  const items = (j.items || []).filter(it => it && (num(it.taxable) || num(it.qty))).map(it => ({desc: String(it.description || "").slice(0, 200), hsn: String(it.hsn || ""), qty: num(it.qty), unit: String(it.unit || ""), rate: num(it.rate), disc: 0, taxable: num(it.taxable) || r2(num(it.qty) * num(it.rate)), gstRate: num(it.gstRate)}));
  return {number: String(j.invoiceNo || "").trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(j.invoiceDate || "") ? j.invoiceDate : "", sellerGstin: g(j.sellerGstin),
    customerName: String(j.customerName || "").trim(), customerGstin: cust && cust !== co.gstin ? cust : "", address: String(j.customerAddress || ""),
    pos: stateCodeFrom(j.placeOfSupply) || stateOfGstin(cust), taxable: num(j.taxableValue), cgst: num(j.cgst), sgst: num(j.sgst), igst: num(j.igst), cess: num(j.cess),
    total: num(j.totalAmount), irn: String(j.irn || ""), dueDays: num(j.dueDays), items};
}
// next-fix-zoho-sales-pdf: the figures as Zoho Books (and others) print them: "Sub Total", then "Discount(12.70%) (-)
// 292.00", the GST on what is left, an "Adjustment" added or taken off ("(-) 5.00"), "Rounding -0.44", "Total". The
// taxable value is the sub total less the discount (the reader took the sub total, so taxable plus GST was not the total
// and every such invoice was held, or sent to Claude); the adjustment and the rounding are the invoice's round off
function salesDiscountFix(x, text){
  const ls = String(text || "").split(/\n/).map(l => l.replace(/\s+/g, " ").trim());
  const find = re => { for (const l of ls){ const m = re.exec(l); if (m) return m; } return null; }, val = m => m ? num(String(m[2]).replace(/,/g, "")) : 0;
  const gst = num(x.cgst) + num(x.sgst) + num(x.igst), A = "(?:\\u20b9|rs\\.?|inr)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*$";
  const dm = find(new RegExp("^(?:less\\s*:?\\s*)?(?:trade\\s+)?discount\\b\\s*(?:\\(\\s*[\\d.]+\\s*%\\s*\\))?\\s*(\\(-\\)\\s*|-\\s*)?" + A, "i"));
  const am = find(new RegExp("^adjustment\\b\\s*(\\(-\\)\\s*|-\\s*)?" + A, "i")), sm = find(new RegExp("^sub\\s*-?\\s*total\\b\\s*()" + A, "i"));
  const d = val(dm), adj = (am && am[1] ? -1 : 1) * val(am), t = r2((val(sm) || num(x.taxable)) - d);
  const off = v => Math.abs(v + gst + adj - num(x.total));
  if (!(num(x.total) > 0 && gst > 0) || (Math.abs(num(x.taxable) + gst - num(x.total)) <= 1) || !(d > 0 || adj)) return false;
  if (!(t > 0 && off(t) <= 1 && FREE_GST_RATES.some(r => Math.abs(gst / t * 100 - r) <= 0.15))) return false;
  x.taxable = t; return true;
}
// the invoice's own round off as it states it: its Adjustment (added, or "(-)" taken off) and its Rounding ("Rounding
// -0.44", "Round off (-) 0.20"), 0 when it states neither (the owner, 24-Nov-2026: these go to Round Off and post)
function salesStatedRound(text){
  let t = 0;
  String(text || "").split(/\n/).forEach(l => { const m = /^(adjustment|round(?:ing|ed)?(?:\s*-?\s*off)?)\b\s*(\(-\)\s*|-\s*)?(?:\u20b9|rs\.?|inr)?\s*(-?)\s*([\d,]+(?:\.\d{1,2})?)\s*$/i.exec(l.replace(/\s+/g, " ").trim());
    if (m) t += (m[2] || m[3] ? -1 : 1) * num(m[4].replace(/,/g, "")); });
  return r2(t);
}
// the text of an invoice's pages, without drawing them (most PDFs are read from their text alone)
async function salesPdfText(file, pages){
  const pdf = await getPdf(file); let text = "";
  for (const i of pages.filter(n => n >= 1 && n <= pdf.numPages)) text += pageTextLines(await (await pdf.getPage(i)).getTextContent()) + "\n";
  return text.trim().slice(0, 14000);
}
async function salesReadFile(file, cid, progress, pageList, force){
  const co = CO(cid), trace = [];
  let text = "", canvases = [], kind;
  const draw = async () => { if (!canvases.length && isPdf(file)) canvases = (await pdfPages(file, pageList || [1, 2])).canvases; return canvases; };
  if (isPdf(file)){ text = await salesPdfText(file, pageList || [1, 2]); kind = text.replace(/\s/g, "").length >= 80 ? "pdf_text" : "pdf_scan"; if (kind !== "pdf_text" || force) await draw(); }
  else if (isImage(file)){ canvases = [await imageToCanvas(file)]; kind = "photo"; }
  else throw {code: "sales_type"};
  await readerLoad();   // freeParse: the bill reader, the first time (src/js/82)
  let best = null;
  const tryText = (t, label) => {
    const fp = freeParse(t, cid, file.name, {ocr: kind !== "pdf_text"});
    const x = salesFromFree(fp, co, t);
    const fixed = salesDiscountFix(x, t), stated = salesStatedRound(t);
    if (stated && Math.abs(num(x.taxable) + num(x.cgst) + num(x.sgst) + num(x.igst) + stated - num(x.total)) < 0.01) x.roundOff = stated;
    const why = fp.why.filter(w => !/supplier GSTIN not found|client's own sales invoice|not a standard rate/.test(w) && !(fixed && /taxable value plus GST does not equal the total/.test(w)));
    const ok = why.length === 0 && x.number && x.date && x.total > 0;
    trace.push({step: label, ok, note: ok ? "all checks passed" : why.join("; ")});
    if (!best || ok) best = {x, ok, why};
    return ok;
  };
  if (kind === "pdf_text") tryText(text, "PDF\u2019s own text");
  if (!(best && best.ok)) await draw();
  if (!(best && best.ok) && canvases.length){
    if (progress) progress("reading the scan");
    for (const psm of ["3", "11"]){
      const o = await ocrCanvas(canvases[0], psm).catch(() => null);
      if (!o) break;
      if (tryText(o.text, "Built-in OCR")) break;
    }
  }
  if (force === "google" && googleReady()){
    try { const o = await googleOcr(canvases[0] || (await imageToCanvas(file)), true); if (tryText(o.text, "Google OCR")) { /* best updated inside */ } } catch (e){ trace.push({step: "Google OCR", ok: false, note: (e && e.code) || "failed"}); }
  }
  if (best && best.ok && force !== "claude"){ best.x.noteKind = best.x.noteKind || noteKindOf(String(text || "").split("\n")); return {x: best.x, method: force === "google" ? "google-ocr" : "free", trace}; }
  // Claude reads the rest (items included)
  if (S.engine){
    if (progress) progress("asking Claude");
    let images = [];
    if (S.imgMax && canvases.length){ for (const c of canvases.slice(0, Math.min(2, S.imgMax))) images.push(await imgBlob(c, kind === "pdf_text" ? "page" : "photo")); images = images.filter(Boolean); }
    try {
      const j = await claudeRead(salesPrompt(kind === "pdf_text" ? text : "", file.name, images.length, co), images, false);
      const x = salesFromClaude(j, co);
      trace.push({step: images.length ? "Claude (images)" : "Claude (text)", ok: !!(x.number && x.total), note: x.number ? "read" : "incomplete"});
      if (x.number || x.total) return {x, method: "claude", trace};
    } catch (e){ trace.push({step: "Claude", ok: false, note: errCopy(e && e.code)}); }
  }
  if (best && (best.x.number || best.x.total)) return {x: best.x, method: "free-partial", trace};
  throw {code: "sales_unreadable", trace};
}
if (typeof invoiceHtml !== "undefined") globalThis.invoiceHtml = invoiceHtml;
if (typeof salesReadFile !== "undefined") globalThis.salesReadFile = salesReadFile;
// (each name only when declared: a test's harness loads a file's names one by one, tests/harness.js)
// next-fix-sales-sync: the invoices waiting, looked at again on this computer (src/js/25, salesSynced). True when it ran
const salesFilled = new Set();
function salesRemapWaiting(){
  const s = SL(), b = B(), L = b && b.cid === (s && s.cid) && b.ledgers.list;
  if (!s || s.loading || s.busy || !(L && L.length) || (s.remapKey && s.remapKey === L)) return false;
  let filled = 0;
  salesNoIdx = Ledgers.keyed(s.list, v => normInvNo(v.x.number));
  try {
    Ledgers.run(() => s.list.forEach(v => {
      if (!["review", "ready"].includes(v.status) || v.postJob || v.needsMap) return;
      const k = v.__vw, before = k && JSON.stringify(v) === k.after ? k.before : JSON.stringify(v), blank = !v.customerLedger;
      mapInvoice(v, true);
      const after = JSON.stringify(v), key = s.cid + "|" + v.id + "|" + v.customerLedger;
      if (blank && v.customerLedger && !salesFilled.has(key)){ salesFilled.add(key); filled++; delete v.__vw; }
      else if (after !== before) Object.defineProperty(v, "__vw", {value: {before, after}, configurable: true, writable: true, enumerable: false});
      else delete v.__vw;
    }));
  } finally { salesNoIdx = null; }
  s.remapKey = L;
  if (filled) saveSales();
  return true;
}
if (typeof salesRemapWaiting !== "undefined") globalThis.salesRemapWaiting = salesRemapWaiting;
// next-fix-sales-hang (FINCOM-APP-STAGING-K, staging 18-Nov-2026: 2,063 ms in React's click handler on Sales, last_ui
// side-client): the client card opens the switcher, which draws the page again in the click's task, Sales with it. Each
// invoice waiting showed its duplicate check (SalesAsk), and with no index by number each check went through every
// invoice of the client (salesOfNo: the whole list): the drawing, and the problems worked out again on opening
// (loadSales), went as the square of the invoices. f is run with the invoices listed by number once: within a drawing
// the one list for the whole drawing (perRender, src/js/01), else made for f. tests/run_hang_sales_open.py
function salesByNo(f){
  const s = SL(), was = salesNoIdx;
  if (was || !s || !s.list) return f();
  // keyed on every save of the invoices (SALES_REV) and the list itself, so a draw reused after a save never checks old invoices
  const list = s.list, make = () => ({list, i: Ledgers.keyed(list, v => normInvNo(v.x.number))});
  let got = typeof perRender === "function" ? perRender(s, "salesByNo:" + (typeof SALES_REV === "number" ? SALES_REV : 0), make) : make();
  if (got.list !== list) got = make();
  salesNoIdx = got.i;
  try { return f(); } finally { salesNoIdx = was; }
}
if (typeof salesByNo !== "undefined") globalThis.salesByNo = salesByNo;
// (this file comes with the Sales screen: what is open is looked at now)
setTimeout(() => { try { if (salesRemapWaiting()) render(); } catch (e){} }, 0);
/* @react-lazy: end */
