// The zero-exceptions gate (next-zero-exceptions, 18-Dec-2026; the owner: "I don't want held-for-exception type of
// mistakes in the system"). An entry must never end up in Tally's Import Exceptions: every reason Tally can set an entry
// aside is looked at here, before sending, against FinCom's copy of the client's Tally (masters, numbers, the books'
// period, the linked company), and each one is fixed by FinCom by itself or held back with plain words. Nothing here asks
// Tally or the bridge; the copy is read once a posting by the glue (zeroExcGlue.js), never once an entry.
//
// It runs after preSend (the ledgers: Tally's exact names, a missing ledger created first or asked), on its output:
//   fixed by itself   an unescaped "&", "<" or a control character in a text; a state written another way ("Tamilnadu":
//                     Tally's "Tamil Nadu"); a missing state / place of supply on a GST entry taken from the party's GSTIN
//   held (refused)    the entry does not add up to the paisa; a bill allocation of no known kind, without a name, or not
//                     adding up to its line; a voucher type Tally lacks or has switched off; a voucher number already used
//                     in its type this year (in Tally, or twice in this posting); a date not real, before the books begin,
//                     or in a closed period; an invalid GSTIN; a cost centre, employee, pay head, stock item, godown or unit
//                     Tally lacks (when FinCom's copy has the full list); the company not the linked one
//   routed / waiting  an entry with no voucher number whose type Tally may number by hand (Manual, or not proven otherwise)
//                     needs FinCom Bridge 2.5.34 (it gives the next number, or holds the entry itself): never sent to an
//                     older bridge (route(), below)
// What FinCom's copy does not hold is never guessed: that check is "not judged" (the entry's `unknown` list says which),
// and the list of facts FinCom lacks is lacks() below.
//
// gate(payload, facts) -> {payload, results: [{id, ok: false, held: true, sub, message}], fixed: [{id, what}],
//                          needs: Map(id -> {cap, version, why}), unknown: Map(id -> [check]), ms}
// facts: {company, guid?, linkedGuid?, booksFrom? (yyyymmdd), locks?: [{from, to}] (yyyymmdd), ledgers?: [{name, group,
//   chain?, gstin?}], employees?: [names] | null, payHeads?: [names] | null, costCentres?: [names] | null, costCategories?,
//   stockItems?, godowns?, units?, voucherTypes?: Map(lower name -> {name, method, active}) | null, numbering?(type) ->
//   "tally" | "manual" | "", taken?: Map("type|number" lower -> {date, party, tag}) | null (null: not read), companyState?}

const S = (v) => (v == null ? "" : String(v));
const ASCII = /^[\x20-\x7e]*$/;
const lc = (s) => { const t = S(s); return (ASCII.test(t) ? t : t.normalize("NFC")).toLowerCase().replace(/\s+/g, " ").trim(); };
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unxml = (s) => (S(s).indexOf("&") < 0 ? S(s) : S(s).replace(/&(?:amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, d, h) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[m.toLowerCase()])));
const q = (n) => "“" + n + "”";
const RX1 = new Map(), RXG = new Map();
const rx1 = (t) => RX1.get(t) || RX1.set(t, new RegExp("<" + t + ">([^<]*)</" + t + ">")).get(t);
const tag1 = (x, t) => { if (x.indexOf("<" + t + ">") < 0) return null; const m = rx1(t).exec(x); return m ? unxml(m[1]).trim() : null; };
const paise = (a) => Math.round(Number(S(a).replace(/[,\s]/g, "")) * 100);
const rupees = (p) => "₹" + (Math.abs(p) / 100).toFixed(2);
const dmy = (d) => (/^\d{8}$/.test(d) ? d.slice(6, 8) + "-" + d.slice(4, 6) + "-" + d.slice(0, 4) : d);
export const MANUAL_NEEDS = "2.5.34";

// ---------------------------------------------------------------- the voucher, read once
// nested *.LIST blocks taken out of a block, so a line's own AMOUNT is never a bill's or a cost centre's
const RE_NEST = /<([A-Z][A-Z0-9.]*\.LIST)>[\s\S]*?<\/\1>/g;
const own = (b) => { if (b.indexOf(".LIST>") < 0) return b; let t = b, p; for (let i = 0; i < 4 && t !== p; i++) { p = t; t = t.replace(RE_NEST, ""); } return t; };
const RE_LINE = /<((?:ALL)?LEDGERENTRIES\.LIST)>([\s\S]*?)<\/\1>/g, RE_INV = /<((?:ALL)?INVENTORYENTRIES\.LIST)>([\s\S]*?)<\/\1>/g;
const RE_BILL = /<BILLALLOCATIONS\.LIST>([\s\S]*?)<\/BILLALLOCATIONS\.LIST>/g, RE_CAT = /<CATEGORYALLOCATIONS\.LIST>([\s\S]*?)<\/CATEGORYALLOCATIONS\.LIST>/g;
const RE_HEAD = /<(DATE|VOUCHERTYPENAME|VOUCHERNUMBER|PARTYLEDGERNAME|PARTYGSTIN|STATENAME|PLACEOFSUPPLY|GSTREGISTRATIONTYPE)>([^<]*)<\//g;
const RE_EMPE = /<EMPLOYEEENTRIES\.LIST>([\s\S]*?)<\/EMPLOYEEENTRIES\.LIST>/g, RE_PH = /<PAYHEADALLOCATIONS\.LIST>([\s\S]*?)<\/PAYHEADALLOCATIONS\.LIST>/g;
const RE_CC = /<COSTCENTREALLOCATIONS\.LIST>([\s\S]*?)<\/COSTCENTREALLOCATIONS\.LIST>/g;
const all = (x, re, f, mark) => { const o = []; if (mark && x.indexOf(mark) < 0) return o; re.lastIndex = 0; let m; while ((m = re.exec(x))) o.push(f(m)); return o; };
const names = (x, t) => (x.indexOf("<" + t + ">") < 0 ? [] : Array.from(x.matchAll(RXG.get(t) || RXG.set(t, new RegExp("<" + t + ">([^<]*)</" + t + ">", "g")).get(t)), (m) => unxml(m[1]).trim()).filter(Boolean));
export function readVoucher(xml) {
  const x = S(xml), head = x.slice(0, 400);
  const type = unxml((/^\s*<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"/.exec(head) || [])[1] || "");
  const lines = all(x, RE_LINE, (m) => {
    const b = m[2], o = own(b);
    return { name: tag1(o, "LEDGERNAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), bank: b.includes("<BANKALLOCATIONS.LIST>"),
      bills: all(b, RE_BILL, (k) => ({ name: tag1(k[1], "NAME"), type: tag1(k[1], "BILLTYPE"), amt: paise(tag1(k[1], "AMOUNT") || 0), hasAmt: k[1].indexOf("<AMOUNT>") >= 0 }), "<BILLALLOCATIONS.LIST>"),
      cats: all(b, RE_CAT, (k) => ({ cat: tag1(k[1], "CATEGORY") || "", cc: all(k[1], RE_CC, (c) => tag1(c[1], "NAME") || "") }), "<CATEGORYALLOCATIONS.LIST>") };
  });
  const inv = x.indexOf("INVENTORYENTRIES.LIST>") < 0 ? [] : all(x.replace(RE_LINE, ""), RE_INV, (m) => { const o = own(m[2]); return { item: tag1(o, "STOCKITEMNAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), qty: tag1(o, "BILLEDQTY") || tag1(o, "ACTUALQTY") || "", godowns: names(m[2], "GODOWNNAME") }; });
  // a payroll voucher's employees outside its ledger lines (PaySlip view: CATEGORYENTRY at the voucher's top): each
  // employee's own amount and its pay heads' (a ledger line's own employees are in that line's amount already)
  const pay = x.indexOf("<EMPLOYEEENTRIES.LIST>") < 0 ? [] : all(x.replace(RE_LINE, ""), RE_EMPE, (m) => { const o = own(m[1]); return { name: tag1(o, "EMPLOYEENAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), heads: all(m[1], RE_PH, (k) => paise(tag1(k[1], "AMOUNT") || 0)) }; });
  // the voucher's own head tags in one pass (the first of each: a bank allocation's DATE comes after the voucher's)
  const h = {};
  RE_HEAD.lastIndex = 0; let m; while ((m = RE_HEAD.exec(x))) if (!(m[1] in h)) h[m[1]] = unxml(m[2]).trim();
  const date = h.DATE || "";
  return { type: type || h.VOUCHERTYPENAME || "", date, no: h.VOUCHERNUMBER == null ? null : h.VOUCHERNUMBER, party: h.PARTYLEDGERNAME || "", lines, inv, pay,
    employees: names(x, "EMPLOYEENAME"), payHeads: names(x, "PAYHEADNAME"), categories: names(x, "CATEGORY"),
    gstin: h.PARTYGSTIN == null ? null : h.PARTYGSTIN, state: h.STATENAME == null ? null : h.STATENAME, pos: h.PLACEOFSUPPLY == null ? null : h.PLACEOFSUPPLY, regType: h.GSTREGISTRATIONTYPE || null,
    tag: (/TDSDesk:([A-Za-z0-9._-]+)/.exec(x) || [])[1] || "", optional: /<ISOPTIONAL>Yes<\/ISOPTIONAL>/.test(x) };
}

// ---------------------------------------------------------------- GST: the GSTIN's checksum, Tally's state names
const GSTC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function gstinOk(g) {
  const s = S(g).trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]Z[0-9A-Z]$/.test(s) && !/^[0-9]{4}[A-Z]{3}[0-9]{5}[A-Z0-9]{3}$/.test(s)) return false;   // a regular GSTIN, or a UN / embassy / OIDAR one
  let sum = 0;
  for (let i = 0; i < 14; i++) { const p = GSTC.indexOf(s[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36); }
  return GSTC[(36 - (sum % 36)) % 36] === s[14];
}
const STATES = { "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory" };
const fold = (s) => S(s).toLowerCase().replace(/\band\b/g, "&").replace(/[^a-z&]/g, "");
const STATE_BY = new Map(Object.values(STATES).map((n) => [fold(n), n]).concat([["orissa", "Odisha"], ["pondicherry", "Puducherry"], ["uttaranchal", "Uttarakhand"], ["newdelhi", "Delhi"],
  ["nctofdelhi", "Delhi"], ["damandiu", "Dadra & Nagar Haveli and Daman & Diu"], ["dadranagarhaveli", "Dadra & Nagar Haveli and Daman & Diu"], ["j&k", "Jammu & Kashmir"], ["andhrapradeshnew", "Andhra Pradesh"],
  ["tamilnadu", "Tamil Nadu"], ["andaman&nicobar", "Andaman & Nicobar Islands"], ["andaman&nicobarisland", "Andaman & Nicobar Islands"]]));
const NON_STATE = /^(not applicable|other countr(y|ies)|outside india)$/i;
// Tally's spelling of a state ("" when it is none FinCom knows)
export const stateName = (s) => (NON_STATE.test(S(s).trim()) ? S(s).trim() : STATE_BY.get(fold(s)) || "");
export const stateOf = (g) => (gstinOk(g) ? STATES[S(g).trim().slice(0, 2)] || "" : "");

// ---------------------------------------------------------------- the XML's own text
// a raw "&" that starts no entity, a raw "<" inside a text, a control character XML forbids: Tally's import stops on them
const RE_AMP = /&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g, RE_CTL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
export function cleanXml(x) {
  let y = S(x).replace(RE_CTL, "").replace(RE_AMP, "&amp;");
  // a "<" that starts no tag (followed by a space, a digit, "=" or another "<")
  y = y.replace(/<(?=[\s\d=<])/g, "&lt;");
  return y;
}

// a yyyymmdd that is a day of the calendar
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const realDay = (d) => { if (!/^\d{8}$/.test(d)) return false; const y = +d.slice(0, 4), m = +d.slice(4, 6), dd = +d.slice(6, 8); return m >= 1 && m <= 12 && dd >= 1 && dd <= (m === 2 && (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : DIM[m - 1]); };
// ---------------------------------------------------------------- one entry
const BILL_TYPES = new Set(["new ref", "agst ref", "advance", "on account"]);
const UNIT_OF = (qty) => (/^\s*-?[\d.,]+\s*(.+?)\s*$/.exec(S(qty)) || [])[1] || "";
const setOf = (l) => (Array.isArray(l) ? new Set(l.map(lc)) : null);
// a voucher type of a kind that numbers entries itself whatever: none here; the type's method is the client's Tally's
export function checkEntry(v, f, ctx) {
  const holds = [], fixes = [], unknown = [];
  let needs = null;
  const hold = (sub, message) => holds.push({ sub, message: "Not sent: " + message });
  // the books' period, the closed period, a real date
  if (!realDay(v.date))
    hold("date_out_of_period", "the entry has no real date (" + (v.date || "none") + "), so Tally would set it aside. Correct the date, then send again.");
  else {
    if (f.booksFrom && v.date < f.booksFrom) hold("before_books", "dated " + dmy(v.date) + ", before " + (f.company || "the company") + "'s books begin (" + dmy(f.booksFrom) + "). Open the company that holds this period in Tally.");
    const lk = (f.locks || []).find((p) => p && v.date >= S(p.from) && v.date <= S(p.to || "99999999"));
    if (lk) hold("closed_period", "dated " + dmy(v.date) + ", in a closed period (" + dmy(S(lk.from)) + " to " + dmy(S(lk.to)) + "). Open the period first if the entry belongs there.");
  }
  // balanced to the paisa: the ledger lines and the stock lines
  const sum = v.lines.reduce((a, l) => a + l.amt, 0) + v.inv.reduce((a, i) => a + i.amt, 0) + v.pay.reduce((a, e) => a + e.amt, 0);
  const off = v.pay.find((e) => e.heads.length && e.heads.reduce((a, b) => a + b, 0) !== e.amt);
  if (off) hold("unbalanced", "the pay heads of employee " + q(off.name) + " add up to " + rupees(off.heads.reduce((a, b) => a + b, 0)) + ", not the employee's " + rupees(off.amt) + ". Correct the payroll amounts, then send again.");
  else if (v.lines.length && sum !== 0) hold("unbalanced", "the entry does not add up: its debits and credits differ by " + rupees(sum) + ". Correct the amounts (or the TDS / GST split), then send again.");
  // bill allocations: a kind Tally knows, a name, and adding up to their line
  for (const l of v.lines) {
    if (!l.bills.length) continue;
    const bad = l.bills.find((b) => !BILL_TYPES.has(lc(b.type)));
    if (bad) { hold("bill_allocation", "the bill of " + q(l.name) + " is of a kind Tally does not know (" + q(bad.type || "none") + "). Use New Ref, Agst Ref, Advance or On Account, then send again."); continue; }
    const noName = l.bills.find((b) => lc(b.type) !== "on account" && !S(b.name).trim());
    if (noName) { hold("bill_allocation", "a bill of " + q(l.name) + " (" + noName.type + ") has no bill name. Give it its invoice number, then send again."); continue; }
    if (l.bills.every((b) => b.hasAmt)) { const bs = l.bills.reduce((a, b) => a + b.amt, 0); if (bs !== l.amt) hold("bill_allocation", "the bills of " + q(l.name) + " add up to " + rupees(bs) + ", not the line's " + rupees(l.amt) + ". Correct the bill amounts, then send again."); }
    if (f.taken && f.bills) { /* Agst Ref names against the copy's open bills: the copy's bills are read only for the ledger pages (not judged) */ }
  }
  // the voucher type: there, active, and how Tally numbers it
  const vt = f.voucherTypes ? f.voucherTypes.get(lc(v.type)) : undefined;
  if (f.voucherTypes && !vt) hold("missing_voucher_type", "Tally has no voucher type " + q(v.type) + " in " + (f.company || "the company") + ". Choose the voucher type in FinCom, then send again.");
  else if (vt && vt.active === false) hold("voucher_type_inactive", "voucher type " + q(v.type) + " is switched off (inactive) in Tally. Activate it in Tally (Alter › Voucher Type), or choose another type, then send again.");
  if (!f.voucherTypes) unknown.push("voucher type");
  const method = lc((vt && vt.method) || (typeof f.numbering === "function" ? f.numbering(v.type) : ""));
  const isManual = /^manual$/.test(method), isTally = /^(tally|automatic|multi-user auto|none|automatic \(manual override\))$/.test(method);
  if (v.no == null || !S(v.no).trim()) {
    if (isManual && ctx && ctx.noNumber) hold("voucher_no_missing", "voucher type " + q(v.type) + " is numbered by hand in Tally, but this client is set to let Tally number its entries. Give it a number (or change the setting in Client setup), then send again.");
    // (the client's own setting "Leave voucher numbers to Tally": the bridge gives none, whatever its version; a type not
    // known to be numbered by hand goes on that word)
    else if (!isTally && !(ctx && ctx.noNumber)) needs = { cap: "vchno", version: MANUAL_NEEDS, why: isManual ? "voucher type " + q(v.type) + " is numbered by hand in Tally" : "FinCom does not know yet how Tally numbers voucher type " + q(v.type) };
  } else {
    // the number: once in this posting, and not on another entry of the type this year
    const k = lc(v.type) + "|" + lc(v.no);
    if (ctx && ctx.seen) { if (ctx.seen.has(k)) hold("number_twice", "another entry of this posting already carries voucher no. " + v.no + " (" + v.type + "). Give one of them its own number, then send again."); ctx.seen.add(k); }
    const t = f.taken ? f.taken.get(k) : undefined;
    if (!f.taken) unknown.push("voucher number");
    else if (t && !(ctx && ctx.sendAnyway)) {
      if (v.tag && t.tag && lc(t.tag) === lc(v.tag)) hold("already_in_tally", "Tally already has this same entry as no. " + v.no + " (" + v.type + ", " + dmy(t.date) + ", FinCom's mark " + v.tag + "), so it was not sent again.");
      else hold("number_taken", "Tally already has an entry numbered " + v.no + " (" + [v.type, t.party, dmy(t.date)].filter(Boolean).join(", ") + "); FinCom held this one so it isn't set aside — renumber, or press Send anyway.");
    }
  }
  // the masters other than ledgers (preSend's): judged only when FinCom's copy holds the full list
  const own2 = (ctx && ctx.made) || new Set();
  const miss = (kind, list, sub, what, fix) => {
    const have = f.sets ? f.sets.get(list) : setOf(list);
    if (!have) { if (what.length) unknown.push(kind); return; }
    const m = Array.from(new Set(what.filter((n) => n && !have.has(lc(n)) && !own2.has(lc(n)))));
    if (m.length) hold(sub, "Tally doesn't have " + kind + " " + m.map(q).join(", ") + " in " + (f.company || "the company") + ". " + fix);
  };
  const ccs = [].concat(...v.lines.map((l) => [].concat(...l.cats.map((c) => c.cc))));
  const cats = v.lines.flatMap((l) => l.cats.map((c) => c.cat)).filter(Boolean);
  miss("employee", f.employees, "missing_employee", v.employees, "Create the employee first (Payroll › Create employees), then send again.");
  miss("pay head", f.payHeads, "missing_pay_head", v.payHeads, "Choose the pay head on the Payroll page (or create it in Tally), then send again.");
  miss("cost centre", f.costCentres, "missing_cost_centre", ccs, "Create it in Tally (or choose an existing one in FinCom), then send again.");
  miss("cost category", f.costCategories, "missing_cost_category", cats, "Create it in Tally (or choose an existing one), then send again.");
  miss("stock item", f.stockItems, "missing_stock_item", v.inv.map((i) => i.item), "Create the item in Tally (or map it in FinCom), then send again.");
  miss("godown", f.godowns, "missing_godown", v.inv.flatMap((i) => i.godowns), "Create the godown in Tally (or choose an existing one), then send again.");
  miss("unit", f.units, "missing_unit", v.inv.map((i) => UNIT_OF(i.qty)), "Create the unit in Tally (or use one Tally has), then send again.");
  // GST: a GSTIN that is one; the state and place of supply Tally knows, else from the GSTIN
  const L = (n) => (f.ix ? f.ix.get(lc(n)) : null);
  const taxLine = v.lines.some((l) => /\b(c|s|i|ut)gst\b|\bcess\b/i.test(l.name) || (L(l.name) && /duties & taxes/i.test(S(L(l.name).group))));
  const pl = L(v.party), pg = v.gstin || (pl && pl.gstin) || "";
  if (v.gstin && !gstinOk(v.gstin)) hold("gst_details", "the party's GSTIN " + v.gstin + " is not a valid GSTIN (its check digit or form is wrong), so Tally would set the entry aside. Correct it in FinCom, then send again.");
  if (/^regular$/i.test(S(v.regType)) && !S(pg).trim()) hold("gst_details", "the party " + q(v.party) + " is a regular GST registration with no GSTIN. Add the GSTIN (or mark it unregistered), then send again.");
  for (const [t, val] of [["STATENAME", v.state], ["PLACEOFSUPPLY", v.pos]]) {
    if (val == null || !S(val).trim()) continue;
    const n = stateName(val);
    if (n && n !== val) fixes.push({ what: t, from: val, to: n });
    else if (!n) { const g = stateOf(pg); if (g) fixes.push({ what: t, from: val, to: g }); else hold("gst_details", (t === "STATENAME" ? "the party's state " : "the place of supply ") + q(val) + " is not a state Tally knows. Correct it, then send again."); }
  }
  if (taxLine && (v.pos == null || !S(v.pos).trim()) && (v.state == null || !S(v.state).trim())) { const g = stateOf(pg); if (g) fixes.push({ what: "PLACEOFSUPPLY", from: "", to: g, add: true }); }
  if (!f.ledgers || !f.ledgers.length) unknown.push("ledgers");
  return { holds, fixes, needs, unknown };
}

// the fixes put in the XML (by tag, only the voucher's own head tags)
function applyFixes(x, fixes) {
  let y = x;
  for (const fx of fixes) {
    const esc = (s) => S(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    if (fx.add) y = y.replace(/(<VOUCHERTYPENAME>[^<]*<\/VOUCHERTYPENAME>\n?)/, "$1<PLACEOFSUPPLY>" + esc(fx.to) + "</PLACEOFSUPPLY>\n");
    else y = y.replace(new RegExp("<" + fx.what + ">[^<]*</" + fx.what + ">", "g"), "<" + fx.what + ">" + esc(fx.to) + "</" + fx.what + ">");
  }
  return y;
}

export function gate(payload, facts = {}) {
  const t0 = typeof performance === "object" ? performance.now() : Date.now();
  const vouchers = [].concat(payload.vouchers || []), masters = [].concat(payload.masters || []);
  const results = [], fixed = [], needs = new Map(), unknown = new Map(), out = [];
  const f = Object.assign({}, facts);
  // each list made a set once a posting, never once an entry
  f.sets = new Map(); for (const k of ["employees", "payHeads", "costCentres", "costCategories", "stockItems", "godowns", "units"]) if (Array.isArray(f[k])) f.sets.set(f[k], setOf(f[k]));
  if (Array.isArray(f.ledgers) && !f.ix) { f.ix = new Map(); for (const l of f.ledgers) if (l && l.name) f.ix.set(lc(l.name), l); }
  // the masters this posting creates first: their names count as Tally's
  const made = new Set();
  for (const m of masters) { const n = /^\s*<[A-Z]+\b[^>]*\bNAME="([^"]*)"/.exec(S(m.xml)); if (n) made.add(lc(unxml(n[1]))); }
  // the company: only the linked one
  if (f.linkedGuid && f.guid && lc(f.linkedGuid) !== lc(f.guid)) {
    const msg = "Not sent: the Tally company open is not the one linked to this client (its GUID differs: another company, or a copy of it), so nothing was sent. Open the linked company in Tally, or link this one in Client setup › Tally.";
    return { payload: Object.assign({}, payload, { vouchers: [] }), results: vouchers.map((v) => ({ id: v.id, ok: false, held: true, sub: "company_not_linked", message: msg })), fixed, needs, unknown, ms: 0 };
  }
  const seen = new Set();
  for (const v0 of vouchers) {
    let x = S(v0.xml);
    const c = cleanXml(x);
    if (c !== x) { fixed.push({ id: v0.id, what: "text" }); x = c; }
    const v = readVoucher(x);
    const r = checkEntry(v, f, { seen, made, noNumber: !!(v0.noNumber || f.noNumberAll), sendAnyway: !!(v0.sendAnyway || (v0.dupNoOk && lc(v0.dupNoOk) === lc(v.no))) });
    if (r.unknown.length) unknown.set(v0.id, r.unknown);
    if (r.holds.length) { results.push({ id: v0.id, ok: false, held: true, sub: r.holds[0].sub, message: r.holds.map((h, i) => (i ? h.message.replace(/^Not sent: /, "Also: ") : h.message)).join(" ") }); continue; }
    if (r.fixes.length) { x = applyFixes(x, r.fixes); fixed.push(...r.fixes.map((fx) => ({ id: v0.id, what: fx.what, from: fx.from, to: fx.to }))); }
    if (r.needs) needs.set(v0.id, r.needs);
    out.push(x === v0.xml ? v0 : Object.assign({}, v0, { xml: x }));
  }
  const ms = Math.round(((typeof performance === "object" ? performance.now() : Date.now()) - t0) * 100) / 100;
  return { payload: Object.assign({}, payload, { vouchers: out }), results, fixed, needs, unknown, ms };
}

// ---------------------------------------------------------------- which bridge may take entries that need a capability
const ver = (s) => S(s).split(".").map((n) => parseInt(n, 10) || 0);
export const atLeast = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return true; };
// o: {need: "2.5.34", current: {id, version, label} | null, others: [{id, version, label, online, open (has the company),
// may (the poster may post through it)}], href (the setup's link), why}
//   -> {via: "current"} | {via: id, label} (another computer of the firm) | {wait: words}
export function route(o) {
  const need = o.need || MANUAL_NEEDS, cur = o.current;
  if (cur && cur.version && atLeast(cur.version, need)) return { via: "current" };
  const alt = (o.others || []).filter((r) => r && r.id && (!cur || r.id !== cur.id) && r.online && r.open && r.may && r.version && atLeast(r.version, need))
    .sort((a, b) => (ver(b.version).join(".") > ver(a.version).join(".") ? 1 : -1))[0];
  if (alt) return { via: alt.id, label: alt.label || "" };
  const where = (cur && cur.label) || "the posting computer";
  return { wait: "Waiting: needs FinCom Bridge " + need + " on " + where + (cur && cur.version ? " (it has " + cur.version + ")" : "") + (o.why ? ": " + o.why : "") + ". Install it" +
    (o.href ? " from " + o.href : " from the Tally page") + "; the entry stays in Ready to post and posts after the update. Nothing was sent, so nothing went to Tally's Import Exceptions." };
}

// ---------------------------------------------------------------- the numbering FinCom has seen, from what it already keeps
// rows: the posting register's records ({vch_type, vch_no, state, sub_code, kind, changed_at}); results: postings' results
// ({vchType, numberMethod, ok, at}). The latest word wins: the bridge's own read (numberMethod), else an entry FinCom sent
// with no number that Tally made (a bank entry, or one with no number on record: Tally numbered it), else one Tally set
// aside with no word and no number (most likely numbered by hand)
export function numberingSeen(rows, results) {
  const by = new Map(), put = (t, m, at, strong) => { const k = lc(t); if (!k) return; const o = by.get(k); if (!o || (strong && !o.strong) || (strong === o.strong && at >= o.at)) by.set(k, { m, at, strong }); };
  for (const r of [].concat(results || [])) {
    if (!r || !r.vchType || !r.numberMethod) continue;
    const m = lc(r.numberMethod); put(r.vchType, m === "manual" ? "manual" : /^(automatic|multi-user auto|none|automatic \(manual override\))$/.test(m) ? "tally" : "", S(r.at), true);
  }
  for (const g of [].concat(rows || [])) {
    if (!g || !g.vch_type) continue;
    const at = S(g.changed_at || g.queued_at);
    if (/^(in_tally|posted|confirmed)$/.test(S(g.state)) && (g.kind === "bank" || !S(g.vch_no).trim())) put(g.vch_type, "tally", at, false);
    else if (/^(needs_review|refused)$/.test(S(g.state)) && /^(exception_no_reason|voucher_no_missing)$/.test(S(g.sub_code)) && !S(g.vch_no).trim()) put(g.vch_type, "manual", at, false);
  }
  return (t) => { const o = by.get(lc(t)); return o ? o.m : ""; };
}

// the facts FinCom does not hold in its copy of the client's Tally (each check that needs one is "not judged" without it)
export function lacks() {
  return [
    { fact: "voucher types: their numbering method, active or not, prevent-duplicates, parent", now: "read by the bridge (FinComVoucherTypes, kept in vchtypes.json on the Tally computer), not sent to FinCom's cloud", how: "the bridge sends what it already reads with its beat (no new kind of Tally request)" },
    { fact: "cost centres and cost categories (the full list)", now: "only those that appear on entries (tally_cost_allocs)", how: "FinComCostCentres / FinComCostCategories are already read by 2.5.19 (requests2519.go): send them with the masters" },
    { fact: "stock items, godowns, units (the full lists)", now: "stock read for reports only", how: "a masters read the owner approves (a new Tally request: listed for the owner, not added)" },
    { fact: "closed periods in Tally itself (Tally's own lock)", now: "FinCom's own closed periods only", how: "Tally keeps no import lock; a period closed in FinCom covers it" },
    { fact: "Tally's books-begin date for a posting queued in the cloud", now: "checked only when the bridge is on this computer (its company list's BOOKSFROM); tally_books.from_date is FinCom's own book start, not Tally's", how: "the bridge sends the BOOKSFROM it already reads (TDSDeskCompanies) with its beat" },
  ];
}
