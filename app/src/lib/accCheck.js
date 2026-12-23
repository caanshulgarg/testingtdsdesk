// The accuracy checks before an entry goes to Tally (next-accuracy-checks, 20-Dec-2026; the owner approved "Ok" two accuracy
// features: checks before posting, and the corrections made in Tally after posting). Every area posts through Bridge.post
// (src/js/24), which asks this after the ledger check (preSend.js) and the zero-exceptions gate (zeroExc.js); what those
// and ClosedP (src/js/47: books closed in FinCom; filed returns no longer asked, the owner 20-Dec-2026) and the bill's own reading already check is not checked
// again here. Pure: the facts are what the page already holds (accCheckGlue.js); a fact FinCom does not hold is never
// guessed and never holds an entry. No Tally request.
//
//   check               hold (changes money or a return)                    warning (worth a look; never blocks)
//   a. GST rate         an item's rate outside every rate GST has had         the HSN's usual rate in this client's own
//                       (GST_RATES)                                          books differs; GST over taxable not a rate; the live
//                                                                            rules (taxRates.js): the HSN's one rate that
//                                                                            day, a rate not in force on the entry's date
//   b. IGST / CGST+SGST a sale to a Regular party whose place of supply is    any other mismatch of the heads and the states;
//                       the client's own state, charged IGST (never SEZ or    a purchase only ever warns: the recipient books
//                       export)                                              what the supplier charged (as itcCheck, src/js/01)
//   c. TDS              the TDS ledger's section is not the one the entry's   deducted below the section's rate (194C labour,
//                       payment is set as (only TDS FinCom did not work out)   lower-deduction certificates: never held); under
//                                                                            the limits; an expense reading like another section
//   d. duplicate bill   the supplier's bill number again in the same year      -
//                       (this posting, FinCom's other entries, Tally's copy;
//                       never a debit or credit note, never a bill marked
//                       "not a duplicate")
// (the owner, 20-Dec-2026: "Dont use higher rate of pan check and entries dated in a period whose return is filed..it should
// go": no 206AA higher-rate check here, and nothing here looks at filed periods)
//
// check(vouchers, facts) -> {holds: [{id, sub, words, todo}], warns: [{id, sub, words}], ms}
// facts: {clientGstin?, baseOf?(type), entryOf?(id) -> {items?: [{hsn, rate}], partyGstin?, natureSection?, tdsByFinCom?,
//   panKind?: "ind" | "oth" | ""}, ledgerInfo?(name) -> {gstin, dutyHead, taxType, tdsNature}, sectionOfNature?(nature),
//   rule?(section) -> {rateInd, rateOth, single, limit}, yearPaid?(party, date) -> paise | null, hsnRate?: Map(hsn4 -> {rate, n}),
//   billsSeen?: Map(key -> words), secOf?(ledger) -> section (Ledgers.secOf: Tally's nature, LedCheck.section)}
//   entryOf's more: hasLdc? (a lower-deduction certificate FinCom knows), notDuplicate? (the bill marked not a duplicate)
import { readVoucher, unxml } from "./zeroExc.js";
import { GST_STATE, nameKey } from "./preSend.js";
import { gstSlabsOn, hsnRateWarning, isoDay } from "./taxRates.js";

const S = (v) => (v == null ? "" : String(v));
// every rate GST has had (FinCom's FREE_GST_RATES, src/js/01, and the special ones: 0.1 merchant export, 1 and 7.5 for
// housing and some services); a rate outside them is a typing slip, held; a rate inside them but unusual only warns
export const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
const legal = (r) => GST_RATES.some((x) => Math.abs(x - r) < 0.001);
const rupees = (p) => "₹" + (Math.abs(p) / 100).toFixed(2);
const pct = (r) => String(Math.round(r * 100) / 100) + "%";
const tag = (x, t) => unxml((S(x).match(new RegExp("<" + t + ">([^<]*)</" + t + ">")) || [])[1] || "").trim();
const CODE = new Map(Object.entries(GST_STATE).map(([c, n]) => [n.toLowerCase().replace(/[^a-z&]/g, ""), c]));
export const stateCode = (s) => { const t = S(s).trim(); if (/^\d{2}$/.test(t)) return t; if (/^\d{2}[A-Z0-9]{13}$/i.test(t)) return t.slice(0, 2); return CODE.get(t.toLowerCase().replace(/\band\b/g, "&").replace(/[^a-z&]/g, "")) || ""; };
// the financial year an entry's date (yyyymmdd) falls in: "2026-27"
export const fyOf = (d) => { const y = +S(d).slice(0, 4), m = +S(d).slice(4, 6); if (!y || !m) return ""; const f = m >= 4 ? y : y - 1; return f + "-" + String(f + 1).slice(2); };
// a bill number compared by case and spaces only ("inv / 77" is "INV/77"; "INV/77" is not "INV-77" nor "INV77")
export const refKey = (r) => S(r).toUpperCase().replace(/\s+/g, "");

// the kind of a tax ledger: Tally's duty head (FinCom's copy) first, else its name
export function taxKind(name, info) {
  const h = S(info && info.dutyHead).toLowerCase(), t = S(info && info.taxType).toLowerCase(), n = S(name);
  if (/integrated/.test(h)) return "igst";
  if (/central/.test(h)) return "cgst";
  if (/state|union/.test(h)) return "sgst";
  if (/\bcess\b/.test(h)) return "cess";
  if (t === "tds" || (/\bTDS\b/i.test(n) && !/\bTCS\b/i.test(n))) return "tds";
  if (/\bIGST\b|integrated tax/i.test(n)) return "igst";
  if (/\bCGST\b|central tax/i.test(n)) return "cgst";
  if (/\b[SU]T?GST\b|state tax|\bUTGST\b/i.test(n)) return "sgst";
  if (/\bcess\b/i.test(n)) return "cess";
  return "";
}
// LedCheck.section (src/js/57), the house parser, as it is: "194C", "194 C", "u/s 194-J", "TDS 194Jprof", "92 ON SALARY" is 192
const SUF = "LBA|LBB|LBC|BA|BB|DA|EE|IA|IB|IC|LA|LB|LC|LD|A|B|C|D|E|G|H|I|J|K|M|N|O|P|Q|R|S|T";
export function ledSection(s) {
  const u = S(s).toUpperCase(), suf = "(?:([A-Z]{1,3})\\b|\\s*-?\\s*(" + SUF + ")(?![\\w\\/])|\\b)";
  const m = u.match(new RegExp("\\b(19[2-9])" + suf + "|\\b206\\s*-?\\s*C\\s*([A-Z]{0,2})\\b"));
  if (m) return m[1] ? m[1] + (m[2] || m[3] || "") : "206C" + (m[4] || "");
  const s2 = u.match(new RegExp("(?:^|[^0-9])9\\s*([2-9])" + suf));
  return s2 && (s2[2] || s2[3] || /9\s*[2-9]\b/.test(u)) ? "19" + s2[1] + (s2[2] || s2[3] || "") : "";
}
// a TDS ledger's section: the page's own parser when given (Ledgers.secOf), else the code in its name ("TDS 194C Payable",
// "TDS u/s 194-J", "194 C"), else its nature of payment's
export function sectionOf(name, info, sectionOfNature, secOf) {
  const own = typeof secOf === "function" ? S(secOf(name)).toUpperCase().replace(/[^0-9A-Z]/g, "") : "";
  if (own) return own;
  const m = ledSection(name);
  if (m) return m;
  const n = info && info.tdsNature && typeof sectionOfNature === "function" ? S(sectionOfNature(info.tdsNature)).toUpperCase().replace(/[\s-]/g, "") : "";
  return n;
}
const OLD = (s) => S(s).toUpperCase().replace(/[\s-]/g, "");
// what an expense ledger's name says it is paid for (only clear words; else "")
const NATURE_WORDS = [["194I", /\b(rent|lease|hire charges)\b/i], ["194J", /\b(professional|legal|audit|consultan\w*|technical fees?)\b/i], ["194H", /\b(commission|brokerage)\b/i],
  ["194C", /\b(contract\w*|labour|job ?work|freight|transport\w*|carriage|cartage)\b/i], ["194A", /\binterest\b/i]];
const saysSection = (n) => { const hit = NATURE_WORDS.filter(([, re]) => re.test(S(n))); return hit.length === 1 ? hit[0][0] : ""; };

const BASE = [["note", /debit note|credit note/i], ["purchase", /purchase/i], ["sale", /sales?\b/i], ["payment", /payment/i], ["receipt", /receipt/i], ["journal", /journal/i], ["payroll", /payroll/i], ["contra", /contra/i]];
const baseOf = (type, f) => (typeof f.baseOf === "function" && f.baseOf(type)) || (BASE.find(([, re]) => re.test(S(type))) || [""])[0];

// one entry's facts from its XML and FinCom's own data
export function readEntry(v0, f = {}) {
  const x = S(v0.xml), v = readVoucher(x), info = (n) => (typeof f.ledgerInfo === "function" ? f.ledgerInfo(n) : null) || null;
  const e = (typeof f.entryOf === "function" && f.entryOf(v0.id)) || {};
  const base = baseOf(v.type, f), party = v.party, tax = { igst: 0, cgst: 0, sgst: 0, cess: 0 }, tds = [], other = [];
  let partyAmt = 0;
  for (const l of v.lines) {
    if (!l.name || l.bank) continue;
    const k = taxKind(l.name, info(l.name));
    if (k === "tds") tds.push({ ledger: l.name, amt: Math.abs(l.amt), section: sectionOf(l.name, info(l.name), f.sectionOfNature, f.secOf) });
    else if (k) tax[k] += Math.abs(l.amt);
    else if (!(party && l.name.toLowerCase() === party.toLowerCase())) other.push(l);
    else partyAmt += Math.abs(l.amt);
  }
  // the value before tax: the lines other than the party, tax and bank; a bank voucher to one ledger: that ledger's line
  const taxable = other.reduce((a, l) => a + Math.abs(l.amt), 0) || (tds.length ? partyAmt : 0);
  return { id: v0.id, date: v.date, type: v.type, base, party, ref: tag(x, "REFERENCE"), tag: v.tag,
    partyGstin: S(v.gstin || e.partyGstin || (info(party) || {}).gstin).toUpperCase(), clientGstin: S(tag(x, "CMPGSTIN") || f.clientGstin).toUpperCase(),
    pos: S(v.pos || ""), regType: S(v.regType || ""), nature: tag(x, "GSTOVRDNNATURE"), country: tag(x, "COUNTRYOFRESIDENCE"),
    tax, taxable, expense: other.map((l) => l.name), tds, items: Array.isArray(e.items) ? e.items : [],
    natureSection: OLD(e.natureSection), tdsByFinCom: !!e.tdsByFinCom, panKind: e.panKind || "", hasLdc: !!e.hasLdc, notDuplicate: !!e.notDuplicate };
}

// b. which heads the states call for: "igst" | "local" | "" (not known: not judged)
export function headsDue(r) {
  const out = /\b(sez|export|import|overseas)\b/i.test(r.regType + " " + r.nature) || (r.country && !/^india$/i.test(r.country)) || /^(foreign|other countries)$/i.test(r.pos.trim());
  if (out) return "igst";
  const me = stateCode(r.clientGstin);
  const them = r.base === "sale" ? stateCode(r.pos) || stateCode(r.partyGstin) : r.base === "purchase" ? stateCode(r.partyGstin) : "";
  if (!me || !them) return "";
  return me === them ? "local" : "igst";
}

export function check(vouchers, f = {}) {
  const t0 = typeof performance === "object" ? performance.now() : Date.now();
  const holds = [], warns = [], seen = new Map();
  for (const v0 of [].concat(vouchers || [])) {
    let r;
    try { r = readEntry(v0, f); } catch (e) { continue; }
    const hold = (sub, words, todo) => holds.push({ id: r.id, sub, words, todo });
    const warn = (sub, words) => warns.push({ id: r.id, sub, words });
    const gst = r.tax.igst + r.tax.cgst + r.tax.sgst;
    // a. the GST rate
    const odd = r.items.filter((i) => i && i.rate !== "" && i.rate != null && isFinite(+i.rate) && !legal(+i.rate));
    if (odd.length) hold("acc_gst_rate", "GST rate " + odd.map((i) => pct(+i.rate) + (i.hsn ? " (HSN/SAC " + i.hsn + ")" : "")).join(", ") + " is not a GST rate (" + GST_RATES.join(", ") + "%).", "Correct the rate on the entry, then post again.");
    else if (f.hsnRate) {
      for (const i of r.items) {
        const h = S(i && i.hsn).replace(/\D/g, "").slice(0, 4), u = h && f.hsnRate.get(h);
        if (u && u.n >= 3 && i.rate !== "" && i.rate != null && Math.abs(+i.rate - u.rate) > 0.001) { warn("acc_gst_rate_usual", "HSN/SAC " + i.hsn + " is at " + pct(+i.rate) + " here; this client's books have it at " + pct(u.rate) + " (" + u.n + " entries)."); break; }
      }
    }
    // next-tax-use (warnings only): the live rules on the entry's date (taxRates.js; the built-in list until they are in)
    const slabs = gstSlabsOn(r.date), bill = r.base === "purchase" || r.base === "sale";
    if (!odd.length && bill) {
      const live = r.items.map((i) => (i && i.hsn ? hsnRateWarning(i.hsn, i.rate, r.date) : ""));
      if (live.some(Boolean)) warn("acc_gst_rate_live", live.filter(Boolean).join(" "));
      // (an item the live rate was said for: not said twice)
      const off = r.items.filter((i, k) => !live[k] && i && i.rate !== "" && i.rate != null && isFinite(+i.rate) && !slabs.some((x) => Math.abs(x - +i.rate) < 0.001));
      if (off.length) warn("acc_gst_rate_date", "GST rate " + off.map((i) => pct(+i.rate) + (i.hsn ? " (HSN/SAC " + i.hsn + ")" : "")).join(", ") + " is not in force on " + isoDay(r.date).split("-").reverse().join("-") + " (" + slabs.join(", ") + "%).");
    }
    if (!r.items.length && gst > 0 && r.taxable > 0 && bill) {
      const eff = (gst / r.taxable) * 100;
      if (!slabs.some((x) => Math.abs(x - eff) <= 0.15)) warn("acc_gst_rate_usual", "GST is " + pct(eff) + " of the taxable value, not a GST rate (several rates on one bill can do this).");
    }
    // b. IGST or CGST + SGST. A sale is held only when FinCom knows it all: the buyer Regular, the place of supply the client's
    // own state, never SEZ or export; a purchase never (the supplier's place of supply, its other registrations, a hotel or
    // an event in another state, bill-to / ship-to: FinCom does not hold them; the recipient books what was charged)
    if (gst > 0 && (r.base === "sale" || r.base === "purchase")) {
      const due = headsDue(r), local = r.tax.cgst + r.tax.sgst > 0, inter = r.tax.igst > 0;
      const why = due === "igst" ? (/\bsez\b/i.test(r.regType + r.nature) ? "a supply to or from an SEZ takes IGST" : /export|import|overseas/i.test(r.regType + r.nature) || r.country ? "an export or import takes IGST" : "the party is in another state (" + (r.base === "sale" ? "place of supply " : "GSTIN ") + (GST_STATE[stateCode(r.base === "sale" && r.pos ? r.pos : r.partyGstin)] || "") + ") than the client") : "the party is in the client's own state";
      const sure = r.base === "sale" && /^regular$/i.test(r.regType.trim()) && !!stateCode(r.pos) && stateCode(r.pos) === stateCode(r.clientGstin) && !/\b(sez|export|overseas)\b/i.test(r.nature) && !(r.country && !/^india$/i.test(r.country));
      const say = (w, todo) => (r.base === "purchase" ? warn("acc_gst_type", w + " Check the supplier's bill (place of supply, the registration billed).") : warn("acc_gst_type", w + " " + todo));
      if (sure && inter && !local) hold("acc_gst_type", "IGST is charged on a sale to a regular buyer whose place of supply is the client's own state.", "Use CGST + SGST (or correct the place of supply), then post again.");
      else if (due === "igst" && local && !inter) say("CGST + SGST is charged, but " + why + ".", "Use IGST if so.");
      else if (due === "local" && inter && !local) say("IGST is charged, but " + why + ".", "Use CGST + SGST if so.");
      else if (inter && local) say("both IGST and CGST + SGST are charged on one entry.", "Keep the one the states call for.");
    }
    // c. TDS (the 206AA higher rate is not checked here: the owner, 20-Dec-2026)
    for (const t of r.tds) {
      if (r.tdsByFinCom) continue;   // FinCom worked it out on the bill (its limits, certificates, section): not checked again
      if (r.natureSection && t.section && OLD(t.section) !== r.natureSection) { hold("acc_tds_section", "TDS goes to " + t.ledger + " (" + t.section + "), but the payment is set as " + r.natureSection + ".", "Choose the TDS ledger of " + r.natureSection + " (or the right payment type), then post again."); continue; }
      const sec = OLD(t.section || r.natureSection), rule = sec && typeof f.rule === "function" ? f.rule(sec) : null, base = r.taxable;
      if (!sec || !rule || !base) continue;
      if (!r.natureSection) { const said = r.expense.map(saysSection).find(Boolean); if (said && said !== sec && !(said === "194I" && /^194I/.test(sec))) warn("acc_tds_nature", "TDS is under " + sec + ", but " + r.expense.find((n) => saysSection(n) === said) + " reads like " + said + "."); }
      // below the rate: a warning only (194C on labour only, a certificate FinCom does not hold, a rate set by the firm);
      // the base is the value before GST (the tax lines are never in it)
      if (r.panKind && !r.hasLdc) {
        const want = +(r.panKind === "ind" ? rule.rateInd : rule.rateOth) || 0, got = (t.amt / base) * 100;
        if (want > 0 && got < want - 0.05 && Math.round((base * want) / 100) - t.amt > 100) warn("acc_tds_rate", "TDS of " + rupees(t.amt) + " is " + pct(got) + " of " + rupees(base) + " (before GST); " + sec + " is usually " + pct(want) + " (" + rupees(Math.round((base * want) / 100)) + ").");
      }
      const single = Math.round((+rule.single || 0) * 100), limit = Math.round((+rule.limit || 0) * 100), year = typeof f.yearPaid === "function" ? f.yearPaid(r.party, r.date) : null;
      if (limit && year != null && (!single || base < single) && year + base <= limit) warn("acc_tds_threshold", "TDS deducted, but " + rupees(base) + " (" + rupees(year + base) + " this year with " + r.party + ") is under " + sec + "'s limits" + (single ? " (" + rupees(single) + " a bill, " : " (") + rupees(limit) + " a year).");
    }
    // d. the supplier's bill number again in the year
    if (r.base === "purchase" && refKey(r.ref) && !r.notDuplicate) {
      const k = (r.partyGstin || nameKey(r.party)) + "|" + fyOf(r.date) + "|" + refKey(r.ref);
      const was = seen.get(k) || (f.billsSeen && f.billsSeen.get(k));
      if (was && was.id !== r.id && !(was.tag && r.tag && was.tag === r.tag)) hold("acc_dup_bill", "bill " + r.ref + " of " + r.party + " is already " + (was.words || "in this posting") + " (" + fyOf(r.date) + ").", "If it is a different bill, post anyway; if it is the same bill, delete this one.");
      if (!seen.has(k)) seen.set(k, { id: r.id, tag: r.tag });
    }
  }
  return { holds, warns, ms: Math.round(((typeof performance === "object" ? performance.now() : Date.now()) - t0) * 100) / 100 };
}
