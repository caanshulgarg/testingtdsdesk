
"use strict";
/* TDS rules: Income-tax Act, 2025 (section 393), tax year 2026-27. Editable under Rates and limits. */
const RULE_DEFAULTS = [
  {id:"contractor", label:"Contractor / job work / manpower", ref:"393(1) Sl. 6(i)", old:"194C", rateInd:1, rateOth:2, single:30000, limit:100000, basis:"single_or_annual",
   hint:"works contracts, job work, labour or manpower supply, transport/carriage, catering, advertising, repair and maintenance contracts"},
  // 6(iii)(a)/(b)/(c): the nature of payment, column B of the Table (Gazette of India, Act 30 of 2025, s.393(1) Sl. 6(iii):
  // (a) professional services, (b) technical services, (c) a director). Column D's (a) 2% / (b) 10% is the rate, not the
  // entry: tax_rates (seed-272) keys these rows by column D's letter (TDS audit of 26-Dec-2026, TDS-04; seed-284 notes it)
  {id:"professional", label:"Professional fees", ref:"393(1) Sl. 6(iii)(a)", old:"194J", rateInd:10, rateOth:10, single:0, limit:50000, basis:"annual",
   hint:"legal, audit, accounting, medical, engineering, architectural, consultancy, interior decoration and similar professional services"},
  {id:"technical", label:"Technical services", ref:"393(1) Sl. 6(iii)(b)", old:"194J", rateInd:2, rateOth:2, single:0, limit:50000, basis:"annual",
   hint:"fees for technical services: managerial, technical or consultancy services that are not professional services, e.g. IT support, software implementation"},
  {id:"director", label:"Director fees / commission", ref:"393(1) Sl. 6(iii)(c)", old:"194J", rateInd:10, rateOth:10, single:0, limit:0, basis:"always",
   hint:"sitting fees, commission or remuneration to a company director (not salary)"},
  {id:"commission", label:"Commission / brokerage", ref:"393(1) Sl. 1(ii)", old:"194H", rateInd:2, rateOth:2, single:0, limit:20000, basis:"annual",
   hint:"commission or brokerage other than insurance commission"},
  {id:"rent_building", label:"Rent: land, building, furniture", ref:"393(1) Sl. 2(ii)", old:"194-I", rateInd:10, rateOth:10, single:0, limit:50000, basis:"monthly",
   hint:"rent or lease of land, building, office, warehouse, furniture or fittings"},
  {id:"rent_machinery", label:"Rent: plant and machinery", ref:"393(1) Sl. 2(ii)", old:"194-I", rateInd:2, rateOth:2, single:0, limit:50000, basis:"monthly",
   hint:"hire or rent of plant, machinery or equipment without operator"},
  {id:"interest", label:"Interest (non-bank)", ref:"393(1) Sl. 5(iii)", old:"194A", rateInd:10, rateOth:10, single:0, limit:10000, basis:"annual",
   hint:"interest on loans or deposits payable to a non-bank party, other than interest on securities"},
  {id:"goods", label:"Purchase of goods", ref:"393(1) Sl. 8(ii)", old:"194Q", rateInd:0.1, rateOth:0.1, single:0, limit:5000000, basis:"excess", turnoverTest:true, noPanRate:5,
   hint:"purchase of goods, raw material, stock-in-trade, capital goods (supply of goods rather than a service)"},
  // tax-accuracy (stage 5): the other payments a client may make. form: the return or challan-cum-statement it goes in
  {id:"rent_individual", label:"Rent paid by an individual / HUF (not audited)", ref:"393(1) Sl. 2(i)", old:"194-IB", rateInd:2, rateOth:2, single:0, limit:50000, basis:"monthly", form:"26QC",
   payer:"an individual or HUF not liable to tax audit", hint:"rent of land, building or furniture paid by an individual or HUF that is not liable to tax audit (Form 26QC, no TAN needed)"},
  {id:"property", label:"Purchase of immovable property", ref:"393(1) Sl. 3(i)", old:"194-IA", rateInd:1, rateOth:1, single:5000000, limit:0, basis:"single", form:"26QB",
   hint:"buying land (other than agricultural land) or a building from a resident for ₹50 lakh or more (Form 26QB, no TAN needed)"},
  {id:"contract_individual", label:"Contract / professional fees paid by an individual / HUF (not audited)", ref:"393(1) Sl. 6(ii)", old:"194M", rateInd:2, rateOth:2, single:0, limit:5000000, basis:"annual", form:"26QD",
   payer:"an individual or HUF not liable to tax audit", hint:"contract work, commission or professional fees paid by an individual or HUF not liable to tax audit, above ₹50 lakh in the year (Form 26QD)"},
  {id:"perquisite", label:"Benefit or perquisite of a business", ref:"393(1) Sl. 8(iv)", old:"194R", rateInd:10, rateOth:10, single:0, limit:20000, basis:"annual",
   hint:"a benefit or perquisite given to a resident from a business or profession: free goods, sponsored trips, gifts to dealers or doctors"},
  {id:"ecommerce", label:"E-commerce operator to a seller", ref:"393(1) Sl. 8(v)", old:"194-O", rateInd:0.1, rateOth:0.1, single:0, limit:500000, basis:"annual", noPanRate:5,
   payer:"an e-commerce operator", hint:"gross sales of goods or services of a seller made through the client's e-commerce platform (the ₹5 lakh limit is only for an individual or HUF seller with a PAN)"},
  {id:"cash_withdrawal", label:"Cash withdrawal (bank, co-operative, post office)", ref:"393(3)", old:"194N", rateInd:2, rateOth:2, single:0, limit:10000000, basis:"excess",
   payer:"a bank, co-operative bank or post office", hint:"cash paid out to an account holder above ₹1 crore in the year (₹3 crore for a co-operative society); TDS on the amount above the limit"},
  {id:"partner", label:"Partner's salary, commission, bonus or interest", ref:"393(3)", old:"194T", rateInd:10, rateOth:10, single:0, limit:20000, basis:"annual",
   payer:"a partnership firm or LLP", hint:"salary, remuneration, commission, bonus or interest a firm or LLP pays or credits to a partner (not drawings or capital)"},
  {id:"nonresident", label:"Payment to a non-resident", ref:"393(2)", old:"195", rateInd:20.8, rateOth:20.8, single:0, limit:0, basis:"always", form:"27Q", nonResident:true,
   hint:"interest, royalty, fees for technical services or other sums chargeable to tax paid to a non-resident or foreign company; 20% + 4% cess unless a lower treaty (DTAA) rate is set on the deductee with a tax residency certificate"},
  {id:"none", label:"Not covered by TDS", ref:"—", old:"—", rateInd:0, rateOth:0, single:0, limit:0, basis:"never",
   hint:"payments with no TDS: utilities, government fees, bank charges, insurance premium, reimbursements, travel tickets, and similar"}
];
const EXPENSE_DEFAULTS = {contractor:"Contract Charges", professional:"Professional Fees", technical:"Technical Service Charges", director:"Director Sitting Fees",
  commission:"Commission Paid", rent_building:"Rent", rent_machinery:"Machinery Hire Charges", interest:"Interest Paid", goods:"Purchases", none:"General Expenses",
  rent_individual:"Rent", property:"Land and Building", contract_individual:"Contract Charges", perquisite:"Business Promotion", ecommerce:"Payable to Sellers",
  cash_withdrawal:"Cash Withdrawals", partner:"Partners' Remuneration", nonresident:"Foreign Services"};
const TDS_LEDGER_DEFAULTS = {contractor:"TDS Payable - Contractor", professional:"TDS Payable - Professional", technical:"TDS Payable - Technical",
  director:"TDS Payable - Director", commission:"TDS Payable - Commission", rent_building:"TDS Payable - Rent", rent_machinery:"TDS Payable - Rent",
  interest:"TDS Payable - Interest", goods:"TDS Payable - Purchase of Goods", none:"",
  rent_individual:"TDS Payable - Rent", property:"TDS Payable - Property", contract_individual:"TDS Payable - Contract", perquisite:"TDS Payable - Perquisite",
  ecommerce:"TDS Payable - E-commerce", cash_withdrawal:"TDS Payable - Cash Withdrawal", partner:"TDS Payable - Partners", nonresident:"TDS Payable - Non-resident"};
const GST_DEFAULTS = {cgst:"Input CGST", sgst:"Input SGST", igst:"Input IGST"};
const DEFAULT_FIRM = {firmName:"", rules:{}};
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/;
const APP_VERSION = "30 Sep 2026 · build 199 (posting queue: post from any computer, the Tally computer posts when Tally is free; posted entries go to the cloud without reading Tally again)";
// the bridge setup file's fingerprint, put in by build.py: a new setup file is never served from an old cache
const BRIDGE_SETUP_SHA = "{{BRIDGE_SETUP_SHA}}";
// the bridge Setup handed out: assets/bridge-setup.txt on the live site; the testing builds (build.py to_test) hand out
// assets/bridge-setup-test.txt, so a new bridge is tried on staging without changing what live users download
const BRIDGE_SETUP_ID = "bridge-setup";
const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function gstinCheckChar(g){
  let sum = 0;
  for (let i = 0; i < 14; i++){ const v = GST_CHARS.indexOf(g[i]); if (v < 0) return ""; const p = v * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + p % 36; }
  return GST_CHARS[(36 - sum % 36) % 36];
}
// a government office registered only to deduct GST TDS (section 51): its GSTIN is built on its TAN, D as the 14th character
// (no PAN in it: gstinOnTan)
function gstinValid(g){ g = String(g || "").toUpperCase(); return (GSTIN_RE.test(g) || /^\d\d[A-Z]{4}\d{5}[A-Z][1-9A-Z]D[0-9A-Z]$/.test(g)) && gstinCheckChar(g) === g[14]; }
function gstinOnTan(g){ return /^[A-Z]{4}\d{5}[A-Z]$/.test(String(g || "").toUpperCase().slice(2, 12)); }
// Handwritten GSTINs: try swapping look-alike characters until the check digit agrees.
const LOOKALIKE = {S:"5", "5":"S", O:"0", "0":"O", D:"0", I:"1", "1":"I", L:"1", B:"8", "8":"B", Z:"2", "2":"Z", G:"6", "6":"G", Q:"0", T:"7", "7":"T", U:"V", V:"U", A:"4", "4":"A"};
function fixGstin(raw){
  const g = String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!g) return {value:"", status:"empty"};
  if (gstinValid(g)) return {value:g, status:"ok"};
  const found = new Set();
  if (g.length === 15){
    for (let i = 0; i < 15; i++){
      const alt = LOOKALIKE[g[i]];
      if (!alt) continue;
      const c = g.slice(0, i) + alt + g.slice(i + 1);
      if (gstinValid(c)) found.add(c);
    }
  }
  if (found.size === 1) return {value:[...found][0], status:"fixed", from:g};
  if (!found.size && g.length === 15){
    const two = new Set();
    for (let i = 0; i < 15; i++){
      const a = LOOKALIKE[g[i]]; if (!a) continue;
      for (let k = i + 1; k < 15; k++){
        const b = LOOKALIKE[g[k]]; if (!b) continue;
        const c = g.slice(0, i) + a + g.slice(i + 1, k) + b + g.slice(k + 1);
        if (gstinValid(c)) two.add(c);
      }
    }
    if (two.size === 1) return {value:[...two][0], status:"fixed", from:g};
  }
  return {value:g, status:"invalid"};
}


/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
const S = {
  firm:null, companies:{}, inbox:{}, data:{},          // data[cid] = {parties, entries, loaded}
  coId:null, view:"home", homeTab:"today", tab:"invoices", filter:"draft", step:null, colAuto: lsGet("tdsdesk:colauto") !== "0", selected:null,
  reading:{}, sample:null, sampleReady:false, imgMax:0, storeKind:"memory",
  partySel:null, partyFy:null, arm:null, homeQuery:"", addingCo:false, switcher:null, loadingCo:false,
  files:{}, previews:{}, filePages:{}, jobs:[], pendingHashes:{}, batchSize:0, readBlocked:null,
  splitPdf: false, pasteOpen: false, freeFirst: true, ocrState: "idle", ocrError: "", ocrCount: 0, ocrTest: null, googleTest: null, selfTest: null, bank: null, readStats: {free:0, google:0, claudeText:0, claudeImages:0},
  engine: null, samplePerm: null, perms: null, testResult: null, apiKeyShown: false
};

// a Tally ledger's name as its entries name it: a name ending in (or holding) line breaks, as Tally sometimes keeps it in
// the master, is the same ledger without them
// only the line breaks go (Tally keeps names such as "Arktos  Control & Instruments" with two spaces, and a posting must
// use Tally's exact name); the same rule as tally_nm on the server
function ledNm(n){ return namesBreaks(n); }
// (next-fix-tally-accents) a name for comparing only: NFC, any case ("E" + a combining accent meets Tally's "É"); what is
// written is always Tally's own spelling, never this (NFC would rewrite U+095B or the ohm sign that Tally may hold)
function ledCmp(n){ return namesBreaks(n).normalize("NFC").toLowerCase(); }
// ledEnt, ledClean, ledKey, LED_IDX, ledIdx, ledLook, ledUnder, ledGroupPath: server/_shared/gst3b.js (shared with the gst-run function)
function newCompany(f){
  // Optional vouchers: off for every new client (owner, 23-Nov-2026); on only when ticked in Client setup
  f = f || {};
  const gstin = String(f.gstin || "").toUpperCase().trim();
  return {
    id: uid("c"), name: String(f.name || "").trim(), gstin,
    pan: String(f.pan || (GSTIN_RE.test(gstin) ? gstin.slice(2, 12) : "")).toUpperCase().trim(),
    tallyName: String(f.tallyName || f.name || "").trim(),
    turnover10cr: !!f.turnover10cr, voucherType: f.voucherType || "Journal",
    createOptional: f.createOptional === true, billwise: f.billwise !== false,
    gst: Object.assign({}, GST_DEFAULTS, f.gst || {}), roundOff: f.roundOff || "Round Off",
    tdsLedgers: Object.assign({}, TDS_LEDGER_DEFAULTS, f.tdsLedgers || {}),
    expenseLedgers: Object.assign({}, EXPENSE_DEFAULTS, f.expenseLedgers || {}),
    stats: {}, hashes: {}, keys: {}, createdAt: new Date().toISOString()
  };
}
function fixCompany(c){
  c.gst = Object.assign({}, GST_DEFAULTS, c.gst || {});
  c.tdsLedgers = Object.assign({}, TDS_LEDGER_DEFAULTS, c.tdsLedgers || {});
  c.expenseLedgers = Object.assign({}, EXPENSE_DEFAULTS, c.expenseLedgers || {});
  c.stats = c.stats || {};
  c.hashes = c.hashes || {};
  c.keys = c.keys || {};
  // the choices a person confirmed (src/js/60): a copy coming in never takes back a newer or confirmed one held here
  if (typeof choiceMigrate === "function") choiceMigrate(c, typeof S === "object" && S.companies ? S.companies[c.id] : null);
  return c;
}
/* ---------- the rate a deduction is made at: shared by bills (compute) and the check of the books (Certs) ---------- */
// No PAN, or a PAN made inoperative (not linked with Aadhaar): the higher of the rate and 20% (old section 206AA); 5% for
// purchase of goods and e-commerce (the section's own proviso). Section 206AB (non-filers) is gone from 1 April 2025.
const NO_PAN_RATE = 20;
function noPanRate(rule, rate){ return rule && rule.noPanRate != null && rule.noPanRate !== "" ? num(rule.noPanRate) : Math.max(num(rate), NO_PAN_RATE); }
function panInoperative(party){ return !!(party && party.panInoperative); }
// a deductee's lower deduction certificates (old section 197): [{no, rule, rate, from, to, limit}]; the older single rate
// and valid-to date kept on a deductee count as one certificate for every payment type, with no amount limit
function ldcList(party){
  if (!party) return [];
  const out = (Array.isArray(party.ldc) ? party.ldc : []).filter(c => c && c.rate !== "" && c.rate != null && !c.deleted);
  if (party.ldcRate !== undefined && party.ldcRate !== "" && party.ldcValidTo) out.push({no: "", rule: "", rate: party.ldcRate, from: "", to: party.ldcValidTo, limit: 0, old: true});
  return out;
}
function ldcFor(party, ruleId, date){
  const d = String(date || "").slice(0, 10);
  return ldcList(party).find(c => (!c.rule || c.rule === ruleId) && (!c.from || !d || d >= c.from) && (!c.to || !d || d <= c.to)) || null;
}
// how much of a certificate's amount approved bills have used
function ldcUsed(party, cert, cid, skip){
  if (!party || !cert || !num(cert.limit)) return 0;
  let used = 0;
  Object.values(D(cid).entries || {}).forEach(e => {
    if (e === skip || e.status !== "approved" || !e.snapshot || !e.snapshot.cert) return;
    if (e.snapshot.cert !== (cert.no || "-") || !e.applied || e.applied.partyId !== party.id) return;
    used = r2(used + num(e.snapshot.certBase));
  });
  return used;
}
function rules(){ return RULE_DEFAULTS.map(r => Object.assign({}, r, (S.firm.rules || {})[r.id] || {})); }
// next-fix-freezes-2: the one rule asked for, not every rule copied (twice) for it: every draft asks several times a drawing
// (Purchase with 2,500 bills). The same copy as before; an override naming another id: as before
function ruleOf(id){
  const ov = S.firm.rules || {}, d = RULE_DEFAULTS.find(r => r.id === id);
  if (d && !Object.values(ov).some(o => o && typeof o === "object" && "id" in o)) return Object.assign({}, d, ov[d.id] || {});
  return rules().find(r => r.id === id) || rules().find(r => r.id === "none");
}
// a bill dated before the limits and rates in force now (audit of 22-Nov-2026: a bill of 10-Mar-2025 was tested against
// FY 2025-26's limits). Finance Act 2025, from 1-Apr-2025: 194J ₹30,000 → ₹50,000, 194H ₹15,000 → ₹20,000, 194A (others)
// ₹5,000 → ₹10,000, 194-I ₹2,40,000 a year → ₹50,000 a month, 194T new (none before). Finance (No. 2) Act 2024, from
// 1-Oct-2024: 194H 5% → 2%, 194-IB 5% → 2%, 194M 5% → 2%, 194-O 1% → 0.1%. Only a limit or rate left at its default is changed (one set
// under Rates and limits is the firm's own)
const RULE_OLD = [["20241001", {commission: {rateInd: 5, rateOth: 5}, rent_individual: {rateInd: 5, rateOth: 5}, contract_individual: {rateInd: 5, rateOth: 5}, ecommerce: {rateInd: 1, rateOth: 1}}],
  ["20250401", {professional: {limit: 30000}, technical: {limit: 30000}, commission: {limit: 15000}, interest: {limit: 5000},
    rent_building: {limit: 240000, basis: "annual"}, rent_machinery: {limit: 240000, basis: "annual"}, partner: {basis: "never"}}]];
function ruleOn(r, d){
  const t = String(d || "").replace(/-/g, "").slice(0, 8), def = RULE_DEFAULTS.find(z => z.id === r.id) || {};
  let o = r;
  RULE_OLD.forEach(([to, m]) => { const c = /^\d{8}$/.test(t) && t < to && m[r.id];
    if (c) Object.keys(c).forEach(k => { if (r[k] === def[k] && o[k] !== c[k]){ if (o === r) o = Object.assign({}, r, {dated: "Limits and rates as they were on the bill's date (" + fmtDate(d) + ")."}); o[k] = c[k]; } }); });
  return o;
}
// A posting run's own client (next-fix-basics-2, the second review: a run went on after another client was opened, checked
// its lines against that client's ledger list and saved the open bank, so lines Tally took were Ready again). A run is
// bound at its start (PostRun.run): while one of its steps runs, CO(), D(), B(), SL() and Ledgers.cid() answer for the
// run's client, its bank data and its sales list, whatever is open; a drawing asked for meanwhile waits for the step.
// One posting at a time, whatever starts it: active (runs going on), press (a press settling its company or ledger first;
// handed: its own run may start). A run started from inside another's step is part of it.
// (review 3, M3; review 6) one posting at a time in this tab. The refusal names what is posting; one waiting in FinCom's
// cloud for its company to be opened in Tally says so, with Cancel that posting (the cancel the Post page has) and the
// new press goes on once it has ended; one the Tally computer took and holds: open the company in Tally there
const PostRun = {cur: null, active: 0, press: "", handed: false, now: null, pressCo: "", starts: 0, seen: 0, ep: 0,
  busy(){ return this.active > 0 || (!!this.press && !this.handed); },
  // what is posting, in words: "ZZ Traders: bank lines"
  say(){ const n = this.now || {}, co = S.companies && S.companies[n.cid || this.pressCo]; return co ? co.name + (n.what ? ": " + n.what : "") : ""; },
  refuse(again){
    // (a cloud posting waiting for its company to be opened in Tally: said with Cancel that posting, src/js/96-bank-decide.js)
    if (typeof postWaitSay === "function" && postWaitSay(again)) return {busy: true};
    // (19-Dec-2026) one that has shown no progress for 2 minutes offers Post anyway; for 10 minutes, the press goes on by
    // itself: either only once FinCom's cloud has no posting going on for that client (anyway)
    const w = this.say(), idle = Date.now() - this.seen, cid = (this.now && this.now.cid) || this.pressCo;
    // (review) never by itself while the bridge on this computer is still being handed entries: a person may still choose Post anyway
    if (idle > 600000 && !(typeof Bridge === "object" && Bridge.posting)){ this.anyway(cid, again); return {busy: true}; }
    if (typeof toast === "function") toast("A posting is going on" + (w ? " (" + w + ")" : "") + ": wait for it to finish, then press Post again." + (idle > 120000 ? " It has shown no progress for " + Math.floor(idle / 60000) + " minutes." : ""),
      idle > 120000 ? {actions: [{label: "Post anyway", run: () => this.anyway(cid, again)}]} : undefined);
    return {busy: true};
  },
  // a posting that stopped answering (a step that never came back) let go, and the refused press goes on: only when FinCom's
  // cloud has no posting waiting, taken, running or being checked for the client; it cannot be asked: nothing let go
  async anyway(cid, again){
    let job = null;
    try { if (typeof TCloud === "object" && TCloud.on && TCloud.on() && cid) job = ((await Cloud.api("tally_post_jobs?select=id&client_id=eq." + encodeURIComponent(cid) + "&or=(status.in.(waiting,taken,running),checking.is.true)&limit=1")) || [])[0] || null; }
    catch (e){ toast("FinCom\u2019s cloud could not be asked whether a posting is going on, so nothing was changed. Try again in a minute."); return; }
    if (job){ toast("FinCom\u2019s cloud has a posting going on for this client: wait for it to finish (the Post page shows it)."); return; }
    this.release();
    if (again) again();
  },
  // every posting of this tab let go: a run let go never changes the count of a later one (ep)
  release(){ [this.now && this.now.b, this.now && this.now.sales].forEach(x => { if (x) x.busy = ""; });
    this.ep++; this.active = 0; this.now = null; this.press = ""; this.pressCo = ""; this.handed = false; this.seen = 0; if (typeof render === "function") render(); },
  // ctx: {cid, b, sales, what}; gen: the run as a generator (yield where it waits)
  run(ctx, gen){
    if (!this.cur && this.busy()){ const again = () => { const c = this.fresh(ctx); return c ? this.run(c, gen) : {moved: true}; }; again.cid = ctx.cid; return Promise.resolve(this.refuse(again)); }
    this.handed = false; this.active++; this.seen = Date.now();
    const outer = !this.cur, ep = this.ep; if (outer){ this.now = ctx; this.starts++; }
    const end = (x) => { if (ep === this.ep && !--this.active) this.now = null; return x; };
    // (review 13, low 6) a run that breaks off is said once, by its outermost run, and leaves no progress words behind
    return this.with(ctx, gen).then(end, (e) => { end(); if (outer && !(e && e.said)){ [ctx.b, ctx.sales].forEach(x => { if (x) x.busy = ""; });
      toast("Posting stopped: " + plainMsg((e && (e.message || e.code)) || String(e || "unknown error")) + ". Press Post again."); try { e.said = true; } catch (z){} render(); } throw e; });
  },
  // (review 12, finding 3) a refused run going on later (Cancel that posting) goes on with what is open NOW, never with the
  // bank data or sales list captured at the press (a line moved back to review meanwhile was posted): the same client, its
  // statement and its sales list open; else said, and nothing is posted (+ New's run, bound to its form, is checked by its press)
  // (review 13, finding 7) the statement as a plain value kept at the press (ctx.sid, bank lines only): b is the open bank
  // object itself, whose cur another statement opened changes
  fresh(ctx){
    const nm = id => (S.companies[id] || {}).name || "another client", b = S.bank, s = S.sales;
    const same = (!("b" in ctx || "sales" in ctx) || S.coId === ctx.cid) && (!ctx.b || (b && b.cid === ctx.cid)) && (!ctx.sid || (b && b.cur === ctx.sid)) && (!ctx.sales || (s && s.cid === ctx.cid));
    if (!same){ toast("Post was pressed for " + nm(ctx.cid) + ", but " + (S.coId && S.coId !== ctx.cid ? nm(S.coId) : "something else") + " is open now, so nothing was posted. Press Post again."); return null; }
    const c = Object.assign({}, ctx);
    if ("b" in ctx) c.b = b && b.cid === ctx.cid ? b : null;
    if ("sales" in ctx) c.sales = s;
    return c;
  },
  // a part of a run that waits (a generator function), kept on the run's client to its end; called outside a run, kept on
  // what was open at the call (review 4)
  keep(gf){ return function(){ return PostRun.with(PostRun.cur || {cid: S.coId, b: S.bank || null, sales: S.sales || null}, gf.apply(this, arguments)); }; },
  // a generator driven with ctx as the client of each of its steps (null: what is open); a part of a run that waits
  // (bankSentHeal) keeps the run's client this way: PostRun.with(PostRun.cur, …)
  with(ctx, gen){
    return new Promise((done, fail) => {
      const step = (how, v) => {
        const was = this.cur; let r;
        this.cur = ctx; this.seen = Date.now();
        try { r = gen[how](v); } catch (e){ fail(e); return; } finally { this.cur = was; }
        if (r.done) done(r.value);
        else Promise.resolve(r.value).then(x => step("next", x), e => step("throw", e));
      };
      step("next");
    });
  }
};
// (review 6) a part of the program a posting needs (src/js/96-bank-decide.js, 26-sales-invoice.js), loaded first with
// progress said; when it cannot come (offline, an old page), said plainly and nothing is posted
function* needPart(k, has, busy){
  if (has()) return true;
  if (busy) busy("Loading a part of the page\u2026");
  try { yield window.loadPart(k, true); } catch (e){}
  if (busy) busy("");
  if (has()) return true;
  toast("FinCom could not load a part of the page. Check the internet connection and press Post again."); render(); return false;
}
// next-size-room: the parts of the program seldom used (src/js/22-rare-parts.js: the built-in OCR's engine, a ledger list's and
// a Tally bank book's file, the bills' zip and register, the Excel of 2B reconciliation and of 24Q), out of legacy.js: loaded
// the first time one is used (window.loadRare, app/src/lib/rareParts.js); rejected with plain words when it cannot come,
// which each caller says on the page (the next use asks again)
function needRare(){
  if (typeof rarePartsIn === "function") return Promise.resolve();
  const none = () => { const e = new Error("Something went wrong in FinCom"); e.partLoad = false; return e; };
  if (typeof window !== "object" || typeof window.loadRare !== "function") return Promise.reject(none());
  return window.loadRare().then(() => { if (typeof rarePartsIn !== "function") throw none(); });
}
// the words for a part that could not be had (needRare): its file did not come (e.partLoad: the line), or something else went
// wrong (its code: told to Sentry by app/src/lib/rareParts.js). again: what to do then ("choose the file again")
function rareSay(e, again){
  return e && e.partLoad ? "FinCom couldn't load a part of itself. Check the connection and " + again + "."
    : "Something went wrong. Please " + again + "; if it happens again, tell support.";
}
function D(cid){ return S.data[cid || (PostRun.cur && PostRun.cur.cid) || S.coId] || {parties:{}, entries:{}, loaded:false}; }
function CO(cid){ return S.companies[cid || (PostRun.cur && PostRun.cur.cid) || S.coId]; }

/* ------------------------------------------------------------------ */
/* Whose copy this browser holds (owner, 21-Oct-2026)                  */
/* ------------------------------------------------------------------ */
// Signed in as support@ (firm "Garg Shekhar & Company"), signed out, signed in as test@ (firm "ABC") in the same
// browser: test@ saw support's clients. Everything FinCom keeps in the browser (the databases tdsdesk-work and
// tdsdesk-bank: the firm record, clients, bills, suppliers, books, the books' sync marks, bank and sales; and the
// tdsdesk:* keys: the cloud sync marks, removals not sent yet, the client open last, Tally jobs, the firm account's
// "pulled up to" time) was one copy for whoever signed in next, and the next firm's sync laid its rows over it.
// Now each copy belongs to one person in one firm (a "slot"): its databases are named for the slot (tdsdesk-work~<slot>;
// the first one keeps the plain names), and its keys are put aside (tdsdesk:@<slot>:<key>) when another person signs in.
// Signing in as someone else puts the copy here aside, untouched, and opens that person's own copy (or a new, empty one
// that fills from their firm account); the page is opened again so nothing of the first copy stays in memory. Their
// changes not sent yet stay in their copy and are sent when they sign in here again. Nothing of firm A is ever sent
// while signed in to firm B (guard(), mayPush()).
//   tdsdesk:slots = {cur: {slot, uid, firm, email, firmName}, parked: [{slot, uid, firm, email, firmName, at, lastPull}]}
const LocalOwner = {
  KEY: "tdsdesk:slots", P: "tdsdesk:",
  // this browser's keys that are not a firm's (the sign-in, its settings, the bridge address, preferences)
  DEVICE: /^tdsdesk:(cloud|cloudsess|keep|bridge|bridgenudge|refreshing|slots|probe|splitPdf|freeFirst|askClaudeNew|api|bank:test|asst-voice-.*)$/,
  bound: null,        // the copy this page opened (its databases are open): never changes while the page is open
  stale: false,       // another sign-in took this browser over: this page writes nothing more and is opened again
  // sessionStorage, quietly: ss(k) reads, ss(k, v) writes, ss(k, null) removes
  ss(k, v){ try { k = this.P + k; if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e){} return null; },
  keys(){ const o = []; try { for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); } catch (e){} return o; },
  read(){
    let s = null; try { s = JSON.parse(localStorage.getItem(this.KEY)); } catch (e){}
    s = s || {}; s.cur = s.cur || {slot: "", uid: "", firm: ""}; s.parked = s.parked || [];
    return s;
  },
  write(s){ try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e){} },
  cur(){ return this.read().cur; },
  // a database's name for the copy this page opened
  db(base){ const b = this.bound || this.cur(); return b.slot ? base + "~" + b.slot : base; },
  // a key that belongs to a firm's copy (put aside with it), not to the browser
  firmKey(k){ k = String(k); return (!k.indexOf(this.P) && k.indexOf(this.P + "@") && !this.DEVICE.test(k)) || k === "tcup-periods"; },
  sessUid(){ let s = null; try { s = JSON.parse(this.ss("cloudsess") || localStorage.getItem(this.P + "cloudsess")); } catch (e){} return (s && s.access_token && s.user_id) || ""; },
  // on opening the page, before any database is opened: a sign-in kept here that is not the owner of the copy
  // here (another tab signed in as someone else, or the page was closed signed in as them) opens that person's copy
  boot(){
    let s = this.read();
    const uid = this.sessUid(), displaced = this.ss("displaced"), own = this.ss("cloudsess");
    this.ss("displaced", null);
    if (uid && s.cur.uid && s.cur.uid !== uid){
      // this tab was opened again because someone else signed in in another tab (or it moved the browser a moment ago),
      // and its own sign-in is this tab's only ("Keep me signed in" unticked): the later sign-in keeps the browser and this
      // tab is signed out, never the two tabs taking the browser back and forth
      if ((displaced || Date.now() - Number(this.ss("bootmove") || 0) < 15000) && own){ this.ss("cloudsess", null); this.displaced = true; }
      else { s = this.move(s, uid, "", ""); this.ss("bootmove", String(Date.now())); }
    }
    this.bound = Object.assign({}, s.cur);
    try { this.after = JSON.parse(this.ss("afterswitch")); } catch (e){}
    this.ss("afterswitch", null);
    if (this.after) this.restored = this.after.restored;
    // another tab put this copy aside: this page is opened again (it would otherwise show and send the other copy)
    addEventListener("storage", ev => { if (ev.key === this.KEY && this.cur().slot !== this.bound.slot) this.leave(); });
  },
  leave(){ if (this.stale) return; this.stale = true; try { if (typeof Engine === "object") Engine.clear("another person's copy", true); } catch (e){} this.ss("displaced", "1"); try { Live.stop(); } catch (e){} setTimeout(() => location.reload(), 50); },
  // puts the copy here aside and opens the one of (uid, firm): synchronous, so two tabs cannot do it at once
  move(s, uid, firm, email, unknown){
    // (next-speed-worker, review of part 1: the engine's worker ends with the copy it read from)
    try { if (typeof Engine === "object") Engine.clear("another person's copy", true); } catch (e){}
    const P = this.P, old = s.cur, pre = slot => P + "@" + slot + ":", mv = (a, b) => { try { localStorage.setItem(b, localStorage.getItem(a)); localStorage.removeItem(a); } catch (e){} };
    let raw = {}; try { raw = JSON.parse(localStorage.getItem(P + "cloud")) || {}; } catch (e){}
    const lastPull = raw.lastPull || ""; delete raw.lastPull;
    // the copy here, put aside with its keys; the oldest copies put aside, beyond six, removed from this browser
    this.keys().forEach(k => { if (this.firmKey(k)) mv(k, pre(old.slot) + (k.indexOf(P) ? "~" + k : k.slice(P.length))); });
    s.parked = s.parked.filter(p => p.slot !== old.slot).concat([{slot: old.slot, uid: unknown ? "?" : old.uid, firm: unknown ? "?" : old.firm, email: old.email, firmName: old.firmName || (S.firm && S.firm.firmName) || "", at: Date.now(), lastPull}]);
    while (s.parked.length > 6){
      const p = s.parked.shift();
      this.keys().forEach(k => { if (!k.indexOf(pre(p.slot))) localStorage.removeItem(k); });
      ["tdsdesk-work", "tdsdesk-bank"].forEach(b => { try { indexedDB.deleteDatabase(p.slot ? b + "~" + p.slot : b); } catch (e){} });
    }
    // this person's own copy, if they had one here, else a new one
    const mine = s.parked.filter(p => p.uid === uid && (!firm || !p.firm || p.firm === firm)).pop();
    this.restored = null;
    if (mine){
      s.parked = s.parked.filter(p => p !== mine);
      this.keys().forEach(k => { if (!k.indexOf(pre(mine.slot))){ const r = k.slice(pre(mine.slot).length); mv(k, r[0] === "~" ? r.slice(1) : P + r); } });
      if (mine.lastPull) raw.lastPull = mine.lastPull;
      this.restored = {firmName: mine.firmName};
    }
    try { localStorage.setItem(P + "cloud", JSON.stringify(raw)); } catch (e){}
    s.cur = {slot: mine ? mine.slot : Math.random().toString(36).slice(2, 10), uid, firm: firm || (mine && mine.firm) || "", email, firmName: mine && mine.firmName};
    this.write(s);
    return s;
  },
  // signed in as someone else in this page: their copy is opened, in a fresh page (not on the last person's page)
  switchTo(uid, firm, email, unknown){
    this.move(this.read(), uid, firm, email, unknown);
    this.ss("afterswitch", JSON.stringify({email, restored: this.restored}));
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e){}
    this.leave(); this.ss("displaced", null);
  },
  // Cloud.signIn, as soon as the session is known: another person than the owner of the copy open here
  other(uid){ const b = this.bound; return !!(b && b.uid && uid && b.uid !== uid); },
  // Cloud.whoAmI, once the firm is known: true when this page may go on with the copy it has open
  async ensure(uid, firm, email){
    const s = this.read(), c = s.cur;
    if (!uid || !firm || (c.uid === uid && c.firm === firm)) return true;
    if (this.bound && this.bound.slot !== c.slot){ this.leave(); return false; }
    // nobody's yet (a copy from before 21-Oct-2026, or FinCom used without an account): it becomes this person's, unless
    // it holds clients this browser sent to a firm account that are not this firm's (the copy of another firm)
    if ((c.uid === uid && !c.firm) || (!c.uid && !(await this.foreign()))){
      Object.assign(c, {uid, firm, email}); this.write(s); this.bound = Object.assign({}, c); return true;
    }
    this.switchTo(uid, firm, email, !c.uid); return false;
  },
  async foreign(){
    const marks = Cloud.marks(), sent = Object.keys(S.companies).filter(id => (marks["client|" + id + "|" + id] || "gone") !== "gone");
    for (let i = 0; i < sent.length; i += 40){
      const part = sent.slice(i, i + 40), have = ((await Cloud.api("clients?select=id&id=in.(" + part.join(",") + ")")) || []).map(r => r.id);
      // (a firm account with no clients at all cannot say whose they are: a stand-in server keeps none)
      if (part.some(id => have.indexOf(id) < 0)) return !!((await Cloud.api("clients?select=id&limit=1")) || []).length;
    }
    return false;
  },
  warn(why){ if (!this.warned) console.warn("FinCom: " + why); this.warned = true; },
  // before every request to the firm account (Cloud.api, Cloud.fn): "" when it may go; else why not
  guard(method, sess){
    const b = this.bound, uid = sess && sess.user_id;
    if (this.stale || (b && b.uid && uid && uid !== b.uid)){ this.leave(); return "Signed in as someone else; this page opens again."; }
    if (method !== "GET" && b && b.firm && Cloud.st.firm && Cloud.st.firm !== b.firm){ this.warn("not sent: copy of firm " + b.firm + ", signed in to " + Cloud.st.firm); return "Not sent: this page holds another firm's copy."; }
    return "";
  },
  // the sync's own check before sending this browser's records (cloudPush): the copy's firm is the signed-in firm
  mayPush(firm){
    const b = this.bound || {}, uid = (Cloud.sess() || {}).user_id;
    const ok = !this.stale && !!firm && (!b.firm || b.firm === firm) && (!b.uid || !uid || b.uid === uid);
    if (!ok) this.warn("sync held: copy of firm " + b.firm + ", signed in to " + firm);
    return ok;
  }
};
/* ------------------------------------------------------------------ */
/* Storage: shared database when available, else this browser         */
/*   config/firm                      firm name + rates               */
/*   companies/<cid>                  one client                      */
/*   companies/<cid>/parties/<pid>    deductees of that client        */
/*   companies/<cid>/entries/<eid>    invoices of that client         */
/*   inbox/<id>                       uploads not yet matched         */
/* ------------------------------------------------------------------ */
// books-speed (the owner's Mac Safari, 24-Oct-2026 10:14 UTC: all 560 day files of Leads and every client's work fetched
// again from the start right after signing in): the database's opening was given up after 5 s for good (the page's
// promise kept null), and the page then ran with no copy at all: the books, the days and the work's sync marks all came
// from the server again, and nothing could be kept. Safari can take longer than that to open it (several tabs opening at
// once, right after a publish). Now the opening is never given up: open() is the real opening (null only on an error);
// wait(ms) is it or null after ms, for a caller that cannot wait longer (Store.init), and the next call still gets the
// database once it is open. Each read and write waits for it up to WAIT (then fails as before, so a page is never held)
// idb-closing (FINCOM-APP-STAGING-N, staging 6-Nov-2026: a save of the books failed with "InvalidStateError: Failed to
// execute 'transaction' on 'IDBDatabase': The database connection is closing"): the connection kept here was closed under
// the page (by the browser, or for another tab's upgrade or removal of the database), and every read and write after it
// failed until a reload. Now a connection closed so is let go (versionchange: closed here so the other tab is not held;
// close: closed by the browser), and a read or write that met it opens the database again and is done once more (once:
// a database that keeps closing fails as before). A connection this page closed itself (clearLocalCopy) is not opened again.
// Review: never opened again once the copy is not this page's any more (idbOk): another tab removing the database (its
// versionchange: "clear this browser's copy" there), this page clearing it (LocalOwner.clearing, until its reload), the
// copy put aside or its owner gone (LocalOwner.stale, the slot or the sign-in not the one this page opened); a write
// then would make the copy again, nobody's, for the next sign-in to take over
function idbOk(o){ const b = LocalOwner.bound, c = LocalOwner.cur(); return !o.vc && !LocalOwner.stale && !LocalOwner.clearing && (!b || (c.slot === b.slot && (!b.uid || c.uid === b.uid))); }
function idbWatch(o, d){ d.onversionchange = () => { d.close(); o.vc = 1; idbDrop(o, d); }; d.onclose = () => idbDrop(o, d); return d; }
function idbDrop(o, d){ d.lost = 1; if (o.db === d){ o.db = null; o.dbp = null; } }
// the connection met by e was closed under the page (let go here: the next call opens the database again, if idbOk)
function idbGone(o, d, e){ if (!d || !(d.lost || e && e.name === "InvalidStateError" && o.db === d)) return false; idbDrop(o, d); return idbOk(o); }
const IDBStore = {
  dbp: null, db: null, WAIT: 20000,
  open(){
    if (this.dbp) return this.dbp;
    if (!idbOk(this)) return Promise.resolve(null);
    this.dbp = new Promise(ok => {
      let done = false; const fin = v => { if (!done){ done = true; this.db = v; ok(v); } };
      try {
        const r = indexedDB.open(LocalOwner.db("tdsdesk-work"), 1);
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("docs")) r.result.createObjectStore("docs"); };
        r.onsuccess = () => fin(idbWatch(this, r.result)); r.onerror = () => fin(null);
        // blocked: another tab holds an older version open; its versionchange closes it and this opening goes on
        r.onblocked = () => {};
      } catch (e){ fin(null); }
    });
    return this.dbp;
  },
  wait(ms){ if (this.db) return Promise.resolve(this.db); const p = this.open(); return Promise.race([p, new Promise(ok => setTimeout(() => ok(null), ms))]); },
  async ready(){ const db = await this.wait(this.WAIT); if (!db) throw new Error("This browser's database did not open."); return db; },
  // f(db): the read or write; done once more on a database opened again when the connection was closed under it (a
  // transaction cut short by the browser's closing: its close event comes after the abort, so it is waited for); the
  // answer is the second try's
  async run(f){
    const db = await this.ready();
    try { return await f(db); }
    catch (e){ await new Promise(r => setTimeout(r, 0)); if (!idbGone(this, db, e)) throw e; return f(await this.ready()); }
  },
  get(key){ return this.gets([key]).then(r => r[0]); },
  // split-save: several records read in one transaction (what one moment holds: no write comes between them)
  gets(keys){
    return this.run(db => new Promise((ok, no) => {
      const st = db.transaction("docs").objectStore("docs"), out = []; let n = keys.length;
      keys.forEach((k, i) => { const q = st.get(k); q.onsuccess = () => { out[i] = q.result; --n || ok(out); }; q.onerror = () => no(q.error); });
    }));
  },
  prefix(p){
    return this.run(db => new Promise((ok, no) => {
      const out = [], q = db.transaction("docs").objectStore("docs").openCursor(IDBKeyRange.bound(p, p + "\uffff"));
      q.onsuccess = () => { const c = q.result; if (c){ out.push([c.key, c.value]); c.continue(); } else ok(out); };
      q.onerror = () => no(q.error);
    }));
  },
  write(pairs){ return this.tx(st => pairs.forEach(([k, v]) => { if (v == null) st.delete(k); else st.put(v, k); })); },
  // f(store, g): puts and deletes (and reads before them) in one transaction: all of them kept, or none. A throw in f, or
  // in a read's callback run through g, gives the whole transaction up (split-save: before, a put that threw left the
  // puts before it to be kept)
  tx(f){
    return this.run(db => new Promise((ok, no) => {
      const tx = db.transaction("docs", "readwrite"), st = tx.objectStore("docs");
      let x; const g = h => { try { h(); } catch (e){ x = e; tx.abort(); } };
      g(() => f(st, g));
      // (an error ends in the abort: answered there, once the transaction is over)
      tx.oncomplete = () => ok(); tx.onabort = () => no(x || tx.error || {name: "AbortError"});
    }));
  }
};
// The uploaded file is kept in this browser's database, so the document can be opened later, not just in this session.
const FileStore = {
  max: 20 * 1024 * 1024,
  key(cid, id){ return "file:" + cid + ":" + id; },
  async put(cid, id, file){
    if (!file || S.storeKind !== "idb" || file.size > this.max) return false;
    try { await IDBStore.write([[this.key(cid, id), {name: file.name, type: file.type, at: new Date().toISOString(), blob: file}]]); S.fileIndex && S.fileIndex.add(id); return true; }
    catch (e){ return false; }
  },
  async get(cid, id, cloudPath, name){
    if (S.files[id]) return S.files[id];
    if (S.storeKind === "idb"){
      try {
        const rec = await IDBStore.get(this.key(cid, id));
        if (rec && rec.blob){ const f = new File([rec.blob], rec.name || "document", {type: rec.type || "application/octet-stream"}); S.files[id] = f; return f; }
      } catch (e){}
    }
    if (cloudPath && CloudDocs.on()){
      try { const f = await CloudDocs.fetchFile(cloudPath, name); S.files[id] = f; FileStore.put(cid, id, f); return f; } catch (e){ return null; }
    }
    return null;
  },
  async index(cid){
    S.fileIndex = new Set(Object.keys(S.files));
    if (S.storeKind !== "idb") return S.fileIndex;
    try { (await IDBStore.prefix("file:" + cid + ":")).forEach(([k]) => S.fileIndex.add(k.split(":").slice(2).join(":"))); } catch (e){}
    return S.fileIndex;
  },
  async drop(cid, id){ if (S.storeKind === "idb"){ try { await IDBStore.write([[this.key(cid, id), null]]); } catch (e){} } S.fileIndex && S.fileIndex.delete(id); delete S.files[id]; }
};
