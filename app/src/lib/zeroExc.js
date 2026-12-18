// The zero-exceptions gate (next-zero-exceptions, 18-Dec-2026; the owner: "I don't want held-for-exception type of
// mistakes in the system", and posting must flow). The rule: hold only what is CERTAIN to be set aside by Tally;
// everything else is sent as before. Nothing here asks Tally or the bridge, and nothing waits: the facts are what the page
// already holds (zeroExcGlue.js); a fact FinCom does not hold is never guessed and never holds an entry.
//
// It runs after preSend (the ledgers) on its output:
//   fixed by itself   a raw "&", a stray "<" or a control character in a text (never inside CDATA); a state or place of
//                     supply written another way that is plainly the same state ("Tamilnadu", "Chattisgarh",
//                     "Telengana"): Tally's spelling, in that one tag only
//   held (certain)    the entry does not add up to the paisa; a bill allocation of no kind Tally knows, without a name, or
//                     not adding up to its line; a voucher type Tally lacks or has switched off (full list known); a date
//                     that is no day, or in a closed period; an employee, pay head, cost centre / category, stock item,
//                     godown or unit Tally lacks (full list known); a GSTIN that is no GSTIN; a place of supply / state
//                     Tally does not know (never replaced by a guess); a voucher number its type already has this year,
//                     or twice in the posting, ONLY when the type is known to prevent duplicates (else a warning)
//   routed            a voucher type known to be numbered by hand (Manual: the bridge's own report, the client's setting,
//                     or Tally's "Voucher No. is missing") with no number goes only through a bridge that numbers it
//                     (2.5.31 or later, 2.5.34 preferred); none: held. A type of no known numbering is sent as before,
//                     unless the firm runs 2.5.34 somewhere (strict): then it goes through that bridge when one can take
//                     it, else as before. Bank entries are Tally-numbered unless known Manual.
//
// gate(payload, facts) -> {payload, results: [{id, ok: false, gate: true, sub, message}], warnings: [{id, sub, message}],
//                          fixed: [{id, what}], needs: Map(id -> {version, prefer, why, soft}), unknown: Map(id -> [check]), ms}
// facts: {company, locks?, ledgers?, employees?, payHeads?, costCentres?, costCategories?, stockItems?, godowns?, units?,
//   voucherTypes?: Map(lower name -> {method, active, unique}) | null, numbering?(type) -> "tally" | "manual" | "",
//   unique?(type) -> true when the type is known to prevent duplicate numbers, strict?: boolean, billNumbers?: boolean,
//   taken?: Map("type|number" lower -> {date, party, tag}) | null (null: not read)}

const S = (v) => (v == null ? "" : String(v));
const ASCII = /^[\x20-\x7e]*$/;
const lc = (s) => { const t = S(s); return (ASCII.test(t) ? t : t.normalize("NFC")).toLowerCase().replace(/\s+/g, " ").trim(); };
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
// every XML entity Tally's text may carry: the five named ones and any character reference
export const unxml = (s) => (S(s).indexOf("&") < 0 ? S(s) : S(s).replace(/&(?:amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, d, h) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[m.toLowerCase()])));
const q = (n) => "“" + n + "”";
const RX1 = new Map(), RXG = new Map();
const rx1 = (t) => RX1.get(t) || RX1.set(t, new RegExp("<" + t + ">([^<]*)</" + t + ">")).get(t);
// (speed) the first <t>text</t> by indexOf; the pattern only when that first one is not plain text
const tag1 = (x, t) => {
  const o = "<" + t + ">", i = x.indexOf(o);
  if (i < 0) return null;
  const a = i + o.length, j = x.indexOf("<", a);
  if (j >= 0 && x.charCodeAt(j + 1) === 47 && x.startsWith(t + ">", j + 2)) return unxml(x.slice(a, j)).trim();
  const m = rx1(t).exec(x); return m ? unxml(m[1]).trim() : null;
};
// to the paisa, a half paisa away from zero on either side (-0.005 is -1 paisa as 0.005 is 1); the float's own error aside
export const paise = (a) => { const n = Number(S(a).replace(/[,\s]/g, "")) * 100; return isFinite(n) ? Math.sign(n) * Math.round(Math.abs(n) + 1e-7) : NaN; };
const rupees = (p) => "₹" + (Math.abs(p) / 100).toFixed(2);
const dmy = (d) => (/^\d{8}$/.test(d) ? d.slice(6, 8) + "-" + d.slice(4, 6) + "-" + d.slice(0, 4) : d);
export const MANUAL_NEEDS = "2.5.34", MANUAL_MIN = "2.5.31";

// ---------------------------------------------------------------- the voucher, read once
// nested *.LIST blocks taken out of a block, so a line's own AMOUNT is never a bill's or a cost centre's
const RE_NEST = /<([A-Z][A-Z0-9.]*\.LIST)>[\s\S]*?<\/\1>/g;
const own = (b) => { if (b.indexOf(".LIST>") < 0) return b; let t = b, p; for (let i = 0; i < 4 && t !== p; i++) { p = t; t = t.replace(RE_NEST, ""); } return t; };
// a block's own tags when they come before its first nested list (as FinCom writes them): that head alone, else own()
const RE_LIST1 = /<[A-Z][A-Z0-9.]*\.LIST>/;
// (speed) where the first nested list opens: the first ".LIST>" of a block is an opening tag (a list closes after it
// opens), found by indexOf; the pattern's own search only when that is not so
const list1 = (b) => { const e = b.indexOf(".LIST>"); if (e < 0) return -1; const k = b.lastIndexOf("<", e); return k >= 0 && b.charCodeAt(k + 1) !== 47 && /^<[A-Z][A-Z0-9.]*$/.test(b.slice(k, e)) ? k : b.search(RE_LIST1); };
const ownHead = (b, need) => { const k = list1(b); if (k < 0) return b; const h = b.slice(0, k); return need.every((t) => h.indexOf("<" + t + ">") >= 0) ? h : own(b); };
// (speed) a voucher's ledger lines in order, as RE_LINE finds them (each from its opening tag to the first closing tag of
// the same name), by indexOf: [whole, tag, body]
const LN_A = "<ALLLEDGERENTRIES.LIST>", LN_L = "<LEDGERENTRIES.LIST>";
function ledgerLines(x) {
  const o = [];
  if (x.indexOf("LEDGERENTRIES.LIST>") < 0) return o;
  for (let p = 0; ;) {
    const a = x.indexOf(LN_A, p), l = x.indexOf(LN_L, p);
    if (a < 0 && l < 0) return o;
    const t = a >= 0 && (l < 0 || a < l) ? LN_A : LN_L, i = t === LN_A ? a : l, end = "</" + t.slice(1), j = x.indexOf(end, i + t.length);
    if (j < 0) return o;
    o.push([x.slice(i, j + end.length), t.slice(1, -1), x.slice(i + t.length, j)]);
    p = j + end.length;
  }
}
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
  const lines = ledgerLines(x).map((m) => {
    const b = m[2], o = ownHead(b, ["LEDGERNAME", "AMOUNT"]);
    return { name: tag1(o, "LEDGERNAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), bank: b.includes("<BANKALLOCATIONS.LIST>"),
      bills: all(b, RE_BILL, (k) => ({ name: tag1(k[1], "NAME"), type: tag1(k[1], "BILLTYPE"), amt: paise(tag1(k[1], "AMOUNT") || 0), hasAmt: k[1].indexOf("<AMOUNT>") >= 0 }), "<BILLALLOCATIONS.LIST>"),
      cats: all(b, RE_CAT, (k) => ({ cat: tag1(k[1], "CATEGORY") || "", cc: all(k[1], RE_CC, (c) => tag1(c[1], "NAME") || "") }), "<CATEGORYALLOCATIONS.LIST>") };
  });
  const inv = x.indexOf("INVENTORYENTRIES.LIST>") < 0 ? [] : all(x.replace(RE_LINE, ""), RE_INV, (m) => { const o = own(m[2]); return { item: tag1(o, "STOCKITEMNAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), qty: tag1(o, "BILLEDQTY") || tag1(o, "ACTUALQTY") || "", godowns: names(m[2], "GODOWNNAME") }; });
  // a payroll voucher's employees outside its ledger lines (PaySlip view: CATEGORYENTRY at the voucher's top): each
  // employee's own amount and its pay heads' (a ledger line's own employees are in that line's amount already)
  const pay = x.indexOf("<EMPLOYEEENTRIES.LIST>") < 0 ? [] : all(x.replace(RE_LINE, ""), RE_EMPE, (m) => { const o = own(m[1]); return { name: tag1(o, "EMPLOYEENAME") || "", amt: paise(tag1(o, "AMOUNT") || 0), heads: all(m[1], RE_PH, (k) => paise(tag1(k[1], "AMOUNT") || 0)) }; });
  // the voucher's own head tags in one pass (the first of each: a bank allocation's DATE comes after the voucher's)
  // (read from the voucher's head, before its first list, as FinCom writes it; the whole text when the head has no DATE)
  const h = {}, k1 = list1(x), hd = k1 > 0 ? x.slice(0, k1) : x;
  const scan = (t) => { RE_HEAD.lastIndex = 0; let m; while ((m = RE_HEAD.exec(t))) if (!(m[1] in h)) h[m[1]] = unxml(m[2]).trim(); };
  scan(hd); if (!("DATE" in h) && hd !== x) scan(x);
  const date = h.DATE || "";
  return { type: type || h.VOUCHERTYPENAME || "", date, no: h.VOUCHERNUMBER == null ? null : h.VOUCHERNUMBER, party: h.PARTYLEDGERNAME || "", lines, inv, pay,
    employees: names(x, "EMPLOYEENAME"), payHeads: names(x, "PAYHEADNAME"), categories: names(x, "CATEGORY"),
    gstin: h.PARTYGSTIN == null ? null : h.PARTYGSTIN, state: h.STATENAME == null ? null : h.STATENAME, pos: h.PLACEOFSUPPLY == null ? null : h.PLACEOFSUPPLY, regType: h.GSTREGISTRATIONTYPE || null,
    tag: (/TDSDesk:([A-Za-z0-9._-]+)/.exec(hd) || /TDSDesk:([A-Za-z0-9._-]+)/.exec(x) || [])[1] || "", optional: /<ISOPTIONAL>Yes<\/ISOPTIONAL>/.test(x) };
}

// ---------------------------------------------------------------- GST: the GSTIN's checksum, Tally's state names
// ---------------------------------------------------------------- GST: the GSTIN's checksum, Tally's state names
const GSTC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// a GSTIN: a regular one (14th character Z), a TDS deductor's (D) or a TCS collector's (C), a UN body / embassy / OIDAR
// one; "URP" (unregistered) is not a GSTIN but is valid where Tally takes a party's GSTIN
export function gstinOk(g) {
  const s = S(g).trim().toUpperCase();
  if (s === "URP") return true;
  if (!/^[0-9]{2}[A-Z0-9]{10}[0-9A-Z][ZDC][0-9A-Z]$/.test(s) && !/^[0-9]{4}[A-Z]{3}[0-9]{5}[A-Z0-9]{3}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) { const p = GSTC.indexOf(s[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36); }
  return GSTC[(36 - (sum % 36)) % 36] === s[14];
}
// Tally's state names (its list carries the older names too: Daman & Diu, Dadra & Nagar Haveli), and the names that are
// no state (exports, other territory, foreign)
const TALLY_STATES = ["Jammu & Kashmir", "Himachal Pradesh", "Punjab", "Chandigarh", "Uttarakhand", "Haryana", "Delhi", "Rajasthan", "Uttar Pradesh", "Bihar", "Sikkim",
  "Arunachal Pradesh", "Nagaland", "Manipur", "Mizoram", "Tripura", "Meghalaya", "Assam", "West Bengal", "Jharkhand", "Odisha", "Chhattisgarh", "Madhya Pradesh", "Gujarat",
  "Daman & Diu", "Dadra & Nagar Haveli", "Dadra & Nagar Haveli and Daman & Diu", "Maharashtra", "Karnataka", "Goa", "Lakshadweep", "Kerala", "Tamil Nadu", "Puducherry",
  "Andaman & Nicobar Islands", "Telangana", "Andhra Pradesh", "Ladakh", "Other Territory", "Not Applicable", "Foreign", "Other Countries"];
const fold = (s) => S(s).toLowerCase().replace(/\band\b/g, "&").replace(/[^a-z&]/g, "");
const STATE_BY = new Map(TALLY_STATES.map((n) => [fold(n), n]).concat([["orissa", "Odisha"], ["pondicherry", "Puducherry"], ["uttaranchal", "Uttarakhand"], ["newdelhi", "Delhi"],
  ["nctofdelhi", "Delhi"], ["j&k", "Jammu & Kashmir"], ["andhrapradeshnew", "Andhra Pradesh"], ["chattisgarh", "Chhattisgarh"], ["chhatisgarh", "Chhattisgarh"],
  ["telengana", "Telangana"], ["andaman&nicobar", "Andaman & Nicobar Islands"], ["andaman&nicobarisland", "Andaman & Nicobar Islands"], ["othercountry", "Other Countries"]]));
// Tally's spelling of a state ("" when it is none FinCom knows)
export const stateName = (s) => STATE_BY.get(fold(s)) || "";

// ---------------------------------------------------------------- the XML's own text
// a raw "&" that starts no entity, a raw "<" that starts no tag, a control character XML forbids: Tally's import stops on
// them. A CDATA section is left exactly as it is
const RE_AMP = /&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g, RE_CTL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
const clean1 = (t) => t.replace(RE_CTL, "").replace(RE_AMP, "&amp;").replace(/<(?=[\s\d=<])/g, "&lt;");
const RE_ANY = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]|&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});)|<(?=[\s\d=<])/;
export function cleanXml(x) {
  const s = S(x);
  if (!RE_ANY.test(s)) return s;
  if (s.indexOf("<![CDATA[") < 0) return clean1(s);
  return s.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/).map((p) => (p.startsWith("<![CDATA[") ? p : clean1(p))).join("");
}

// a yyyymmdd that is a day of the calendar
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const realDay = (d) => { if (!/^\d{8}$/.test(d)) return false; const y = +d.slice(0, 4), m = +d.slice(4, 6), dd = +d.slice(6, 8); return m >= 1 && m <= 12 && dd >= 1 && dd <= (m === 2 && (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : DIM[m - 1]); };
// ---------------------------------------------------------------- one entry
const BILL_TYPES = new Set(["new ref", "agst ref", "advance", "on account"]);
const UNIT_OF = (qty) => (/^\s*-?[\d.,]+\s*(.+?)\s*$/.exec(S(qty)) || [])[1] || "";
const setOf = (l) => (Array.isArray(l) ? new Set(l.map(lc)) : null);
const TALLY_NUMBERS = /^(tally|automatic|multi-user auto|none|automatic \(manual override\))$/;
export function checkEntry(v, f, ctx) {
  const holds = [], warns = [], fixes = [], unknown = [];
  let needs = null;
  const hold = (sub, message) => holds.push({ sub, message: "Not sent: " + message });
  // a real date; a closed period (Tally's books-begin is Bridge.post's own check)
  if (!realDay(v.date)) hold("date_out_of_period", "the entry has no real date (" + (v.date || "none") + "), so Tally would set it aside. Correct the date, then send again.");
  else { const lk = (f.locks || []).find((p) => p && v.date >= S(p.from) && v.date <= S(p.to || "99999999")); if (lk) hold("closed_period", "dated " + dmy(v.date) + ", in a closed period (" + dmy(S(lk.from)) + " to " + dmy(S(lk.to)) + "). Open the period first if the entry belongs there."); }
  // balanced to the paisa: the ledger lines, the stock lines, a payroll voucher's employees
  const sum = v.lines.reduce((a, l) => a + l.amt, 0) + v.inv.reduce((a, i) => a + i.amt, 0) + v.pay.reduce((a, e) => a + e.amt, 0);
  const off = v.pay.find((e) => e.heads.length && e.heads.reduce((a, b) => a + b, 0) !== e.amt);
  if (off) hold("unbalanced", "the pay heads of employee " + q(off.name) + " add up to " + rupees(off.heads.reduce((a, b) => a + b, 0)) + ", not the employee's " + rupees(off.amt) + ". Correct the payroll amounts, then send again.");
  else if (v.lines.length && isFinite(sum) && sum !== 0) hold("unbalanced", "the entry does not add up: its debits and credits differ by " + rupees(sum) + ". Correct the amounts (or the TDS / GST split), then send again.");
  // bill allocations: a kind Tally knows, a name, and adding up to their line
  for (const l of v.lines) {
    if (!l.bills.length) continue;
    const bad = l.bills.find((b) => !BILL_TYPES.has(lc(b.type)));
    if (bad) { hold("bill_allocation", "the bill of " + q(l.name) + " is of a kind Tally does not know (" + q(bad.type || "none") + "). Use New Ref, Agst Ref, Advance or On Account, then send again."); continue; }
    const noName = l.bills.find((b) => lc(b.type) !== "on account" && !S(b.name).trim());
    if (noName) { hold("bill_allocation", "a bill of " + q(l.name) + " (" + noName.type + ") has no bill name. Give it its invoice number, then send again."); continue; }
    if (l.bills.every((b) => b.hasAmt)) { const bs = l.bills.reduce((a, b) => a + b.amt, 0); if (bs !== l.amt) hold("bill_allocation", "the bills of " + q(l.name) + " add up to " + rupees(bs) + ", not the line's " + rupees(l.amt) + ". Correct the bill amounts, then send again."); }
  }
  // the voucher type: there, active, and how Tally numbers it
  const vt = f.voucherTypes ? f.voucherTypes.get(lc(v.type)) : undefined;
  if (f.voucherTypes && !vt) hold("missing_voucher_type", "Tally has no voucher type " + q(v.type) + " in " + (f.company || "the company") + ". Choose the voucher type in FinCom, then send again.");
  else if (vt && vt.active === false) hold("voucher_type_inactive", "voucher type " + q(v.type) + " is switched off (inactive) in Tally. Activate it in Tally (Alter › Voucher Type), or choose another type, then send again.");
  const method = lc((vt && vt.method) || (typeof f.numbering === "function" ? f.numbering(v.type) : ""));
  const isManual = method === "manual", bank = v.lines.some((l) => l.bank) || !!(ctx && ctx.bank);
  const isTally = TALLY_NUMBERS.test(method) || (!isManual && bank);
  if (v.no == null || !S(v.no).trim()) {
    if (isManual && ctx && ctx.noNumber) hold("voucher_no_missing", "voucher type " + q(v.type) + " is numbered by hand in Tally, but this client is set to let Tally number its entries. Give it a number (or change the setting in Client setup), then send again.");
    else if (isManual) needs = { version: MANUAL_MIN, prefer: MANUAL_NEEDS, why: "voucher type " + q(v.type) + " is numbered by hand in Tally" };
    else if (!isTally && f.strict && !(ctx && ctx.noNumber)) needs = { version: MANUAL_NEEDS, prefer: MANUAL_NEEDS, why: "FinCom does not know yet how Tally numbers voucher type " + q(v.type), soft: true };
  } else {
    // the number: once in this posting, and not on another entry of the type this year. A hold only where the type is
    // known to prevent duplicates (Tally takes a duplicate otherwise), and never two bills of different suppliers sharing a
    // supplier's bill number (the client sends supplier bill numbers): else a warning
    const k = lc(v.type) + "|" + lc(v.no), uniq = !!((vt && vt.unique) || (typeof f.unique === "function" && f.unique(v.type)));
    const say = (sub, m) => (uniq && !(ctx && ctx.sendAnyway) ? hold(sub, m) : warns.push({ sub, message: m.replace(/; FinCom held[\s\S]*$|\. Give one[\s\S]*$/, ".") }));
    if (ctx && ctx.seen) {
      const was = ctx.seen.get(k);
      if (was !== undefined && !(f.billNumbers && lc(was) !== lc(v.party))) say("number_twice", "another entry of this posting already carries voucher no. " + v.no + " (" + v.type + "). Give one of them its own number, then send again.");
      if (was === undefined) ctx.seen.set(k, v.party);
    }
    const t = f.taken ? f.taken.get(k) : undefined;
    if (!f.taken) { if (uniq) unknown.push("voucher number"); }
    // FinCom's own entry by its mark: the bridge looks in Tally for that mark before it sends, so it is never doubled
    else if (t && !(v.tag && t.tag && lc(t.tag) === lc(v.tag))) say("number_taken", "Tally already has an entry numbered " + v.no + " (" + [v.type, t.party, dmy(t.date)].filter(Boolean).join(", ") + "); FinCom held this one so it isn't set aside — renumber, or press Send anyway.");
  }
  // the masters other than ledgers (preSend's): judged only when FinCom's copy holds the full list
  const own2 = (ctx && ctx.made) || new Set();
  // (speed) what an entry names is gathered only when it names any (most name none of these)
  const miss = (kind, list, sub, what, fix) => {
    if (!what.length) return;
    const have = f.sets ? f.sets.get(list) : setOf(list);
    if (!have) { if (what.length) unknown.push(kind); return; }
    const m = Array.from(new Set(what.filter((n) => n && !have.has(lc(n)) && !own2.has(lc(n)))));
    if (m.length) hold(sub, "Tally doesn't have " + kind + " " + m.map(q).join(", ") + " in " + (f.company || "the company") + ". " + fix);
  };
  miss("employee", f.employees, "missing_employee", v.employees, "Create the employee first (Payroll › Create employees), then send again.");
  miss("pay head", f.payHeads, "missing_pay_head", v.payHeads, "Choose the pay head on the Payroll page (or create it in Tally), then send again.");
  const cats = v.lines.some((l) => l.cats.length);
  if (cats) miss("cost centre", f.costCentres, "missing_cost_centre", [].concat(...v.lines.map((l) => [].concat(...l.cats.map((c) => c.cc)))), "Create it in Tally (or choose an existing one in FinCom), then send again.");
  if (cats) miss("cost category", f.costCategories, "missing_cost_category", v.lines.flatMap((l) => l.cats.map((c) => c.cat)).filter(Boolean), "Create it in Tally (or choose an existing one), then send again.");
  if (v.inv.length) {
    miss("stock item", f.stockItems, "missing_stock_item", v.inv.map((i) => i.item), "Create the item in Tally (or map it in FinCom), then send again.");
    miss("godown", f.godowns, "missing_godown", v.inv.flatMap((i) => i.godowns), "Create the godown in Tally (or choose an existing one), then send again.");
    miss("unit", f.units, "missing_unit", v.inv.map((i) => UNIT_OF(i.qty)), "Create the unit in Tally (or use one Tally has), then send again.");
  }
  // GST: a GSTIN that is one; the state and place of supply in Tally's spelling (only a plain misspelling is fixed; one
  // Tally does not know is held, never replaced by a guess; nothing is ever added)
  if (v.gstin && !gstinOk(v.gstin)) hold("gst_details", "the party's GSTIN " + v.gstin + " is not a valid GSTIN (its check digit or form is wrong), so Tally would set the entry aside. Correct it in FinCom, then send again.");
  for (const [t, val] of [["STATENAME", v.state], ["PLACEOFSUPPLY", v.pos]]) {
    if (val == null || !S(val).trim()) continue;
    const n = stateName(val);
    if (n && n !== S(val).trim()) fixes.push({ what: t, from: val, to: n });
    else if (!n) hold("gst_details", (t === "STATENAME" ? "the party's state " : "the place of supply ") + q(val) + " is not a state Tally knows. Correct it in FinCom, then send again.");
  }
  if (!f.ledgers || !f.ledgers.length) unknown.push("ledgers");
  return { holds, warns, fixes, needs, unknown };
}

// a fix put in the XML: the voucher head's own tag only (the first of that tag, holding exactly the old text)
const xe = (s) => S(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
function applyFixes(x, fixes) {
  let y = x;
  for (const fx of fixes) {
    const re = new RegExp("<" + fx.what + ">([^<]*)</" + fx.what + ">"), m = re.exec(y);
    if (!m || unxml(m[1]).trim() !== S(fx.from).trim()) continue;
    y = y.slice(0, m.index) + "<" + fx.what + ">" + xe(fx.to) + "</" + fx.what + ">" + y.slice(m.index + m[0].length);
  }
  return y;
}

export function gate(payload, facts = {}) {
  const t0 = typeof performance === "object" ? performance.now() : Date.now();
  const vouchers = [].concat(payload.vouchers || []), masters = [].concat(payload.masters || []);
  const results = [], warnings = [], fixed = [], needs = new Map(), unknown = new Map(), out = [];
  const f = Object.assign({}, facts);
  // each list made a set once a posting, never once an entry
  f.sets = new Map(); for (const k of ["employees", "payHeads", "costCentres", "costCategories", "stockItems", "godowns", "units"]) if (Array.isArray(f[k])) f.sets.set(f[k], setOf(f[k]));
  // the masters this posting creates first: their names count as Tally's
  const made = new Set();
  for (const m of masters) { const n = /^\s*<[A-Z]+\b[^>]*\bNAME="([^"]*)"/.exec(S(m.xml)); if (n) made.add(lc(unxml(n[1]))); }
  const seen = new Map();
  for (const v0 of vouchers) {
    let x = S(v0.xml);
    const c = cleanXml(x);
    if (c !== x) { fixed.push({ id: v0.id, what: "text" }); x = c; }
    const v = readVoucher(x);
    const r = checkEntry(v, f, { seen, made, bank: !!v0.bank, noNumber: !!(v0.noNumber || f.noNumberAll), sendAnyway: !!(v0.sendAnyway || (v0.dupNoOk && lc(v0.dupNoOk) === lc(v.no))) });
    if (r.unknown.length) unknown.set(v0.id, r.unknown);
    r.warns.forEach((w) => warnings.push(Object.assign({ id: v0.id }, w)));
    if (r.holds.length) { results.push({ id: v0.id, ok: false, gate: true, sub: r.holds[0].sub, message: r.holds.map((h, i) => (i ? h.message.replace(/^Not sent: /, "Also: ") : h.message)).join(" ") }); continue; }
    if (r.fixes.length) { x = applyFixes(x, r.fixes); fixed.push(...r.fixes.map((fx) => ({ id: v0.id, what: fx.what, from: fx.from, to: fx.to }))); }
    if (r.needs) needs.set(v0.id, r.needs);
    out.push(x === v0.xml ? v0 : Object.assign({}, v0, { xml: x }));
  }
  const ms = Math.round(((typeof performance === "object" ? performance.now() : Date.now()) - t0) * 100) / 100;
  return { payload: Object.assign({}, payload, { vouchers: out }), results, warnings, fixed, needs, unknown, ms };
}

// ---------------------------------------------------------------- which bridge may take entries that need a capability
const ver = (s) => S(s).split(".").map((n) => parseInt(n, 10) || 0);
// a >= b, numerically ("2.5.100" is newer than "2.5.34")
export const atLeast = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < Math.max(x.length, y.length, 3); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return true; };
const newer = (a, b) => (atLeast(a, b) && !atLeast(b, a) ? -1 : atLeast(b, a) && !atLeast(a, b) ? 1 : 0);
// o: {need: {version, prefer, soft}, current: {id, version, label} | null, others: [{id, version, label, online, open, may}],
// href, why} -> {via: "current"} | {via: id, label} | {send: true} (no capable bridge, and the need is soft: as before) |
// {wait: words} (a type numbered by hand and no bridge that numbers it: certain to be set aside, so held)
export function route(o) {
  const need = o.need || { version: MANUAL_NEEDS, prefer: MANUAL_NEEDS }, cur = o.current;
  const ok = (r, v) => r && r.version && atLeast(r.version, v);
  const alts = (o.others || []).filter((r) => r && r.id && (!cur || r.id !== cur.id) && r.online && r.open && r.may && ok(r, need.version)).sort((a, b) => newer(a.version, b.version));
  if (ok(cur, need.prefer || need.version)) return { via: "current" };
  const best = alts.find((r) => ok(r, need.prefer || need.version));
  if (best) return { via: best.id, label: best.label || "" };
  if (ok(cur, need.version)) return { via: "current" };
  if (alts[0]) return { via: alts[0].id, label: alts[0].label || "" };
  if (need.soft) return { send: true };
  const where = (cur && cur.label) || "the posting computer";
  return { wait: "Waiting: needs FinCom Bridge " + (need.prefer || need.version) + " on " + where + (cur && cur.version ? " (it has " + cur.version + ")" : "") + (o.why ? ": " + o.why : "") + ". Install it" +
    (o.href ? " from " + o.href : " from the Tally page") + "; the entry stays in Ready to post and posts after the update. Nothing was sent, so nothing went to Tally's Import Exceptions." };
}

// ---------------------------------------------------------------- how a voucher type is numbered, from what FinCom already keeps
// results: postings' results ({vchType, numberMethod, at}): the bridge's own read (2.5.34) wins; rows: the posting
// register's records: Tally's own "Voucher No. is missing" (sub voucher_no_missing) says Manual. Nothing else is taken
// as proof (a register's vch_no is Tally's number, not what was sent). The latest word wins
export function numberingSeen(rows, results) {
  const by = new Map(), put = (t, m, at, strong) => { const k = lc(t); if (!k || !m) return; const o = by.get(k); if (!o || (strong && !o.strong) || (strong === o.strong && at >= o.at)) by.set(k, { m, at, strong }); };
  for (const r of [].concat(results || [])) {
    if (!r || !r.vchType || !r.numberMethod) continue;
    const m = lc(r.numberMethod); put(r.vchType, m === "manual" ? "manual" : TALLY_NUMBERS.test(m) ? "tally" : "", S(r.at), true);
  }
  for (const g of [].concat(rows || [])) if (g && g.vch_type && S(g.sub_code) === "voucher_no_missing" && /^(needs_review|refused)$/.test(S(g.state))) put(g.vch_type, "manual", S(g.changed_at || g.queued_at), false);
  return (t) => { const o = by.get(lc(t)); return o ? o.m : ""; };
}

// the facts FinCom does not hold in its copy of the client's Tally (each check that needs one is "not judged" without it)
export function lacks() {
  return [
    { fact: "voucher types: their numbering method, active or not, prevent-duplicates", now: "read by the bridge (FinComVoucherTypes, kept in vchtypes.json on the Tally computer); 2.5.34 reports the method on each result; the client's own setting (Client setup › Tally numbering)", how: "the bridge sends what it already reads with its beat (no new kind of Tally request)" },
    { fact: "cost centres and cost categories (the full list)", now: "only those that appear on entries (tally_cost_allocs)", how: "FinComCostCentres / FinComCostCategories are already read by 2.5.19 (requests2519.go): send them with the masters" },
    { fact: "stock items, godowns, units (the full lists)", now: "stock read for reports only", how: "a masters read the owner approves (a new Tally request: listed for the owner, not added)" },
    { fact: "Tally's books-begin date for a posting queued in the cloud", now: "checked only when the bridge is on this computer (its company list's BOOKSFROM); tally_books.from_date is FinCom's own book start, not Tally's", how: "the bridge sends the BOOKSFROM it already reads (TDSDeskCompanies) with its beat" },
  ];
}
