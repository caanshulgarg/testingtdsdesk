/* ================================================================== */
/* Transactions: everything filed for this client, in one register    */
/* ================================================================== */
function txnTab(){ return S.txnTab || "bills"; }
// the voucher type a client's purchase bills post as: its own (Client setup → Tally: Journal, Purchase, or its own name
// for one), unless "Post as" on a purchase sheet chose the other of Journal / Purchase over that very setting (co.postAs)
function billVt(co){ const own = co.voucherType || "Journal", p = co.postAs; return p && p.of === own ? p.v : own; }
function vchTypeOf(e, co){
  if (e.noteKind === "credit") return co.debitNoteType || "Debit Note";
  if (e.noteKind === "debit") return "Purchase";
  // an approved bill keeps the type it was approved with (stamped by approve, src/js/01: a change of the client's type
  // after that is for the bills approved after it); one sent back to To review takes the client's type again. (A few
  // sheet bills were stamped before the choice was kept on the client, and bills approved before 13-Nov-2026 carry no
  // stamp: both stay as they are)
  return (e.vchStamp && e.status !== "approved" ? "" : e.vchType) || billVt(co);
}
// in Tally: posted and confirmed there (or found there already), and not since missing from Tally's own entries in
// FinCom's cloud copy (review of 02-Oct-2026: FA/ELEC/013 posted on 29-Sep was deleted in Tally and still counted).
// A bill in a Tally file that no one has confirmed is not counted. Round 17a (owner, 04-Oct-2026): a bill FinCom Bridge
// 2.1.8 posted by Tally's reply (it never reads back: postByReply) is in Tally too.
function billInTally(e){ return !!(e && e.exportedAt && (e.postVerified === true || e.postByReply === true || e.postNote === "Already in Tally") && !e.goneFromTally); }
// the owner (23-Nov-2026): an entry Tally confirmed more than 24 hours ago leaves Purchase, Bank and Sales (their lists,
// tabs and counts) and is listed in Transactions only; with no time kept (older data) it counts as older. A view only:
// nothing kept changes, and every check, return and report still reads them all. Not Tally's confirmation (a Tally
// file, gone from Tally, held, to review): always listed. The time: the posting's; a person's mark (posted), when it was
// marked; one found already in Tally, when FinCom found it (matchedAt, 23-Nov-2026: older matches have none)
// (POSTED_KEEP_MS: 24 hours; the tests of older made-up postings, whose lists are what they check, widen it)
// Only the posted list: a bill deleted, held or marked no entry is always listed. The owner (24-Nov-2026): anything that
// still needs the person never leaves, whatever its age: one rule per kind (salesNeedsAction, billNeedsAction,
// bankNeedsAction), true whenever the entry's page or panel offers an action or a warning the person can act on there,
// read from what those panels show: a sales invoice's alerts and its e-invoice part (EINV.offers, src/js/55), a bill's
// warnings (billDocWarns) and its row on Post to Tally, a bank line's row there (postNeeds)
let POSTED_KEEP_MS = 864e5;
function postedOld(at){ return !(Date.parse(at || "") > Date.now() - POSTED_KEEP_MS); }
// the keys ("bill:id", "bank:id") of the Post to Tally rows with something to do (Correct the Tally id, a posting queued
// or going on, Errors), as that page draws them (postStatus, src/js/62); worked out once a drawing, or once a task outside one
let POST_NEEDS = null;
function postNeeds(cid){
  // (a row the person hid or removed from the page, or of a posting a person dismissed, is not one to act on)
  const f = () => new Set((typeof postEntryRows === "function" && postEntryRows(cid) || []).filter(x => (x.st.action || x.st.tab !== "posted") && !(x.job && x.job.dismissed_at && !x.job.dismiss_auto)
    && !(typeof PostFlags === "object" && (PostFlags.isHidden(x.key) || PostFlags.removedNow(x)))).map(x => x.kind + ":" + x.id));
  if (typeof postRev !== "function") return f();
  reactScope(); if (IN_RENDER) return perRender(postNeeds, postRev(cid), f);
  const k = cid + "|" + postRev(cid) + (typeof PostFlags === "object" ? "|" + PostFlags.hide.size + ":" + PostFlags.removed.size : "");
  if (!POST_NEEDS) setTimeout(() => { POST_NEEDS = null; }, 0);
  if (!POST_NEEDS || POST_NEEDS.k !== k) POST_NEEDS = {k, v: f()};
  return POST_NEEDS.v;
}
// the Sales panel (app/src/screens/Sales.jsx Detail): its alerts (problems, Tally's error, Optional voucher, checked on
// FinCom's copy, IRN cancelled while in Tally), Try again (refused, to check), a posting queued, and the e-invoice part:
// Make the IRN while the person can press it there (EINV.irnBlocked: only the client's PIN, set in Sales settings, may be
// missing) and the IRP's time limit is not past (irnLate: turnover of Rs 10 crore and above);
// Make the e-way bill when one is needed (ewbNeeded); Cancel the IRN (within 24 hours of it)
function salesNeedsAction(v){ const x = v.x || {}, o = typeof EINV === "object" && EINV.offers(v), s = SL();
  return !!(x.irnCancelInTally || v.postJob || v.postError || v.refused || v.needsCheck || v.postedOptional || v.copyCheck || (v.problems || []).length || (v.ledgerIssues || []).length
    || (o && ((o.irn && !EINV.irnLate(v, CO(s.cid)) && !EINV.irnBlocked(v, CO(s.cid), s.cfg || {}).length) || (o.ewb && EINV.ewbNeeded(v)) || o.cancel))); }
// the bill's own warnings, each with its button (app/src/screens/Bill.jsx DocWarnings): not a tax invoice; billed to
// another GSTIN than the client's own
function billDocWarns(e, co){ const x = e.x || {}, bill = String(x.buyerGstin || "").toUpperCase();
  return {notBill: !!(e.docKind && !e.docOverride), elsewhere: !!(co && co.gstin && bill && !ownGstins(co).includes(bill) && !e.buyerOverride)}; }
// a bill: its owner's release (asked or held), Optional voucher, gone from Tally, Tally's error or a check that failed,
// sent and not confirmed, its warnings (billDocWarns), and its row on Post to Tally
function billNeedsAction(e, cid){ const w = billDocWarns(e, CO(cid || S.coId));
  return !!(e.ownerRelease || e.postedOptional || e.goneFromTally || e.postError || e.postCheckFailed || e.postUnconfirmed || w.notBill || w.elsewhere || postNeeds(cid || S.coId).has("bill:" + e.id)); }
// a bank line: Optional voucher, a posting queued or to review, Tally's error, being checked in Tally, gone from Tally,
// and its row on Post to Tally
function bankNeedsAction(r){ const b = S.bank; return !!(r.postedOptional || r.postJob || r.postError || r.postReview || r.checking || r.pendingCheck || r.goneFromTally || (b && postNeeds(b.cid).has("bank:" + r.id))); }
function billOld(e, cid){ const t = e.tally || {}; return e.status === "approved" && billInTally(e) && postedOld((t.byOwner && t.byOwnerAt) || t.at || e.exportedAt) && !billNeedsAction(e, cid); }
function bankOld(r){ return bankMatched(r) && postedOld(r.state === "intally" ? r.matchedAt : (r.tally && r.tally.at) || r.sentAt) && !bankNeedsAction(r); }
// (asked of each invoice several times in a drawing, by the list, its counts, the ticks and the totals: once a drawing,
// keyed on every save of the invoices, SALES_REV, so a drawing reused after a save (memoKeep) never reads old answers)
function salesOld(v){
  reactScope(); const m = IN_RENDER ? perRender(salesOld, "m:" + (typeof SALES_REV === "number" ? SALES_REV : 0), () => new WeakMap()) : null;
  if (m && m.has(v)) return m.get(v);
  const r = (v.status === "intally" || (v.status === "posted" && v.postedVia !== "file")) && postedOld(v.status === "intally" ? v.matchedAt : v.postedAt) && !salesNeedsAction(v);
  if (m) m.set(v, r);
  return r;
}
function tallyStateOf(e){
  if (e.goneFromTally) return ["bad", "Not in Tally any more (deleted there?)"];
  if (e.exportedAt) return billInTally(e) ? ["ok", "In Tally"] : ["sent", e.postedVia === "bridge" ? "In Tally, not confirmed" : "In a Tally file, not confirmed"];
  if (e.postError) return ["bad", "Tally refused: " + e.postError];
  if (e.status === "approved") return ["warn", "Post to Tally"];
  if (e.status === "rejected") return ["no", "No entry needed"];
  if (e.status === "duplicate") return ["warn", "Held as duplicate"];
  if (e.status === "deleted") return ["no", "Deleted"];
  return ["no", "To review"];
}
function txnRowsBills(){
  const co = CO(), d = D();
  // deleted bills are listed too, shown only under the "Deleted" filter (review of 02-Oct-2026)
  return Object.values(d.entries).map(e => {
    const x = e.x || {}, gst = num(x.cgst) + num(x.sgst) + num(x.igst) + num(x.cess);
    const [cls, label0] = tallyStateOf(e), label = e.goneFromTally ? "Gone from Tally" : label0;
    // a purchase bill is posted as the voucher type chosen in Client setup (Testing AAD: Journal); said so beside it
    // (review of 02-Oct-2026: "Journal" on purchase bills looked like a mistake)
    return {id: e.id, kind: "bill", date: x.invoiceDate || "", up: (e.createdAt || "").slice(0, 10), vch: vchTypeOf(e, co), vchNote: e.noteKind === "credit" || e.vchType ? "" : "the voucher type chosen for this client’s purchase bills (Client setup → Tally, or “Post as” on a purchase sheet)", no: x.invoiceNo || "",
      party: x.vendorName || e.fileName || "", taxable: num(x.taxable), gst, total: num(x.total), cls, label,
      file: e.fileName || "", docPath: e.docPath || "", hasFile: !!(S.files[e.id] || e.docPath || (S.fileIndex && S.fileIndex.has(e.id))), e};
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.up).localeCompare(String(a.up)));
}
function txnRowsSales(){
  const s = SL();
  if (!s || s.cid !== S.coId) return null;
  return s.list.map(v => {
    const x = v.x || {}, gst = num(x.cgst) + num(x.sgst) + num(x.igst) + num(x.cess);
    // (an invoice found already in Tally is In Tally too)
    const cls = v.status === "posted" || v.status === "intally" ? "ok" : v.status === "ready" ? "warn" : "no";
    const label = v.status === "posted" || v.status === "intally" ? "In Tally" : v.status === "ready" ? "Post to Tally" : v.status === "ignored" ? "Set aside" : "To review";
    return {id: v.id, kind: "sale", date: x.date || "", up: (v.addedAt || "").slice(0, 10), vch: salesVt(x),
      no: x.number || "", party: x.customerName || "", taxable: num(x.taxable), gst, total: num(x.total), cls, label, file: v.fileName || "", docPath: v.docPath || "", hasFile: !!(S.files["sv:" + v.id] || v.docPath || (S.fileIndex && S.fileIndex.has("sv:" + (v.docOf || v.id)))), v};
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function txnRowsBank(){
  const b = S.bank;
  if (!b || b.cid !== S.coId) return null;
  const stName = {};
  (b.stmts || []).forEach(st => { stName[st.id] = st; });
  return b.rows.map(r => {
    const st = stName[(r.id || "").split("-")[0]] || curStmt() || {};
    // (a line sent, or in a Tally file, that Tally has not shown: Not found in Tally; one deleted there since: Gone from Tally)
    const lost = bankInTally(r) && !bankMatched(r), gone = lost && r.goneFromTally, chk = !r.goneFromTally && r.goneCheck && bankInTally(r);
    const cls = gone ? "bad" : lost || chk ? "warn" : r.state === "sent" || r.state === "intally" ? "ok" : r.state === "ready" ? "warn" : "no";
    const label = gone ? "Gone from Tally" : chk ? "Checking with Tally" : lost ? "Not found in Tally" : r.state === "sent" ? "In Tally" : r.state === "intally" ? "Already in Tally" : r.state === "ready" ? "Post to Tally" : r.state === "ignored" ? "Left out" : "To review";
    return {id: r.id, kind: "bank", date: r.date, up: (st.uploadedAt || "").slice(0, 10), vch: r.credit ? (CO().receiptType || "Receipt") : (CO().paymentType || "Payment"),
      no: (r.dec && (r.dec.utr || r.dec.chq)) || "", party: (r.dec && r.dec.name) || r.narr.slice(0, 40), taxable: 0, gst: 0,
      total: num(r.debit) || num(r.credit), dr: num(r.debit), cr: num(r.credit), cls, label, file: st.fileName || "", docPath: st.docPath || "", hasFile: !!(S.files["st:" + st.id] || st.docPath || (S.fileIndex && S.fileIndex.has("st:" + st.id))), stId: st.id, r};
  }).sort((a, b2) => String(b2.date).localeCompare(String(a.date)));
}
function txnF(){ S.txnF = S.txnF || {}; S.txnF[txnTab()] = S.txnF[txnTab()] || {}; return S.txnF[txnTab()]; }
function txnColPass(r){
  const f = txnF();
  if (f.from && (r.date || "") < f.from) return false;
  if (f.to && (r.date || "") > f.to) return false;
  if (f.vchs && f.vchs.length && !f.vchs.includes(r.vch)) return false;
  if (f.no && !String(r.no || "").toLowerCase().includes(f.no.toLowerCase())) return false;
  if (f.party && !String(r.party || "").toLowerCase().includes(f.party.toLowerCase())) return false;
  if (f.parties && f.parties.length && !f.parties.includes(r.party)) return false;
  if (f.min && num(r.total) < num(f.min)) return false;
  if (f.max && num(r.total) > num(f.max)) return false;
  if (f.states && f.states.length && !f.states.includes(r.label)) return false;
  if (f.doc === "yes" && !r.file) return false;
  if (f.doc === "no" && r.file) return false;
  return true;
}
function txnFiltered(rows){
  const q = String(S.txnQ || "").trim().toLowerCase();
  const st = S.txnStatus || "";
  const stOf = r => r.e && r.e.status === "deleted" ? "del" : r.e && r.e.status === "duplicate" ? "dup" : "";
  return rows.filter(r => txnColPass(r) && (!q || [r.no, r.party, r.file, r.vch, String(r.total)].join(" ").toLowerCase().includes(q))
    && (st === "dup" || st === "del" ? stOf(r) === st : stOf(r) !== "del" && (!st || r.cls === st)));
}
function txnColShown(k){ return !(S.txnHide && S.txnHide[k]); }
function txnColToggle(k){ S.txnHide = Object.assign({}, S.txnHide, {[k]: txnColShown(k)}); render(); }
function txnCsv(){
  const tab = txnTab(), co = CO();
  const rows = txnFiltered(tab === "bills" ? txnRowsBills() : tab === "sales" ? txnRowsSales() : txnRowsBank());
  const head = ["S. no.", "Date", "Uploaded", "Voucher", tab === "bank" ? "Reference" : "Invoice no.", tab === "sales" ? "Customer" : "Party",
    tab === "bank" ? "Withdrawal" : "Taxable", tab === "bank" ? "Deposit" : "GST", tab === "bank" ? "Amount" : "Invoice value", "In Tally", "Document"];
  const body = rows.map((r, i) => [i + 1, r.date, r.up, r.vch, r.no, r.party, tab === "bank" ? r.dr : r.taxable, tab === "bank" ? r.cr : r.gst, r.total, r.label, r.file]);
  const csv = [head].concat(body).map(line => line.map(v => '"' + csvTxt(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
  saveFile(co.name.replace(/[^A-Za-z0-9]+/g, "-") + "-" + tab + "-" + new Date().toISOString().slice(0, 10) + ".csv", new Blob(["\ufeff" + csv], {type: "text/csv"}));
}

