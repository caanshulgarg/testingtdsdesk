// The check before anything goes to Tally (next-no-exceptions, 18-Dec-2026; the owner: "There should not be any exception
// entries. We take ledgers automatically from Tally and can create ledgers too, so there should never be a 'ledger does
// not exist' problem.. speed must not suffer while posting"; the review of d022969f8: "no ledger-does-not-exist problem,
// not wrong ledger: a wrong group is worse than one question").
//
// Every posting passes through Bridge.post (src/js/24-tally-bridge.js), for every area: Bank, Sales, Purchase, Journal,
// Payroll and Credit card. Right there, before the posting is sent, each ledger (LEDGERNAME, PARTYLEDGERNAME) and each
// payroll employee (EMPLOYEENAME) an entry names is looked up in FinCom's copy of the client's Tally masters, in memory
// (one index a list, kept by the list's content: Map lookups, O(n) in the posting's XML):
//   - a ledger the same posting creates (its masters): that name wins, never moved to a look-alike Tally already has;
//   - the same name, or only the case differs, or a renamed ledger's old name: Tally's exact name;
//   - the same name written differently (spaces, punctuation, accents, "&"/"and", "M/s", "Pvt"/"Private", "Ltd"/"Limited",
//     "(P)", "Co"/"Company"; a separator between digits is kept: "GST 1.5%" is not "GST 15%"): Tally's exact name, only
//     when that ledger is of the kind the line needs (a bank or cash ledger only on the bank side or in a Contra, a party
//     of a sale or purchase only a Sundry Debtor / Creditor, never a bank ledger as a party); two that fit: held back;
//   - a suspense name written short ("SUSPENS", "Suspence"): the one ledger under Suspense A/c, whatever its name; none,
//     or two: held back, said. A ledger named SUSPENS is never made;
//   - not in Tally: FinCom's copy read again once (ctx.refresh, the cloud's list, only when it changed). Still not there:
//       created first in the same posting, with no question, only when its group is certain: the party of a sale or a
//       receipt (by the voucher type's base kind) under Sundry Debtors, of a purchase or a payment under Sundry
//       Creditors, with the GSTIN and state the entry carries; a ledger whose name plainly says an expense under Indirect
//       Expenses (said so on the entry). Anything else (a name of a bank, cash, loan, capital, receivable, advance,
//       deposit, refund, interest, income, sales, purchase or tax ledger; a voucher whose kind is not known; a Contra or
//       a Journal's line) is asked once at the press, FinCom's suggested group preselected (ask: [{name, group, why}]);
//       never sent for Tally to set aside;
//   - a payroll voucher's ledgers are its pay heads: never created as plain ledgers (the payroll page checks them);
//   - a payroll employee written differently from Tally's: Tally's exact name. One Tally lacks is the payroll page's check.
//
// preSend(payload, ctx) -> {payload, results, mapped, created: [{name, group, note?}], ask: [{name, group, why, ids, gstin, state}], ms}
//   results: [{id, ok: false, held: true, message, sub}] for the entries held back (answered here, never sent)
//   ctx: {ledgers: [{name, group?, chain?, was?}], employees?, refresh?, masterXml?, groupGuess?, baseOf?(type) -> base kind}

const S = (v) => (v == null ? "" : String(v));
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
export const unxml = (s) => S(s).replace(/&(?:amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, d, h) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[m.toLowerCase()]));
// as xesc (src/js/01) writes a name into Tally's XML: the five, and anything past ASCII as a character reference
export const toxml = (s) => S(s).replace(/[&<>"']|[^\x00-\x7e]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" }[c] || "&#" + c.codePointAt(0) + ";"));
const ASCII = /^[\x20-\x7e]*$/;
const low = (s) => { const t = S(s); return (ASCII.test(t) ? t : t.normalize("NFC")).toLowerCase().trim(); };

// the key of a name written differently: accents folded, case, spaces and punctuation, "&"/"and", a leading "M/s" or
// "Messrs", "Pvt"/"(P)"/"Private", "Ltd"/"Limited", "Co"/"Company" at the end. A separator between two digits is kept
// ("1.5" and "15", "1-2" and "12" stay apart); "%" is kept
// (final review 6, speed: the index of 5,000 ledgers built cold) a name of plain ASCII, as nearly every Tally name is, takes
// the same steps without Unicode: NFKD and the accents are nothing there, and its letters and digits are [a-z0-9] once
// lowered (tests/run_presend.mjs checks both ways give the same key)
const ASCII_NAME = /^[\x00-\x7f]*$/;
export function nameKey(s) {
  const a = S(s), plain = ASCII_NAME.test(a);
  let t = (plain ? a : a.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")).toLowerCase().trim();
  t = t.replace(/^(?:m\s*\/\s*s\.?|messrs\.?)\s+/, "").replace(/&/g, " and ");
  t = t.replace(/\(\s*p\s*\)/g, " private ").replace(/\bpvt\b\.?/g, " private ").replace(/\bltd\b\.?/g, " limited ").replace(/\bco\b\.?\s*$/g, " company ");
  if (plain) return t.replace(/(\d)\s*[^a-z0-9%]+\s*(?=\d)/g, "$1_").replace(/[^a-z0-9%_]+/g, "");
  t = t.replace(/(\d)\s*[^\p{L}\p{N}%]+\s*(?=\d)/gu, "$1_");
  return t.replace(/[^\p{L}\p{N}%_]+/gu, "");
}
// the old way, for the test that the ASCII way gives the same key
export function nameKeyFull(s) {
  let t = S(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  t = t.replace(/^(?:m\s*\/\s*s\.?|messrs\.?)\s+/, "").replace(/&/g, " and ");
  t = t.replace(/\(\s*p\s*\)/g, " private ").replace(/\bpvt\b\.?/g, " private ").replace(/\bltd\b\.?/g, " limited ").replace(/\bco\b\.?\s*$/g, " company ");
  t = t.replace(/(\d)\s*[^\p{L}\p{N}%]+\s*(?=\d)/gu, "$1_");
  return t.replace(/[^\p{L}\p{N}%_]+/gu, "");
}

// the kind of a Tally ledger, by its group and the groups above it
const KIND = [["bank", /^(bank accounts|bank od a\/c|bank occ a\/c|cash-in-hand)$/i], ["debtor", /^sundry debtors$/i], ["creditor", /^sundry creditors$/i], ["tax", /^duties & taxes$/i],
  ["sales", /^sales accounts$/i], ["purchase", /^purchase accounts$/i], ["suspense", /^suspense a\/c$/i], ["expense", /^(indirect expenses|direct expenses)$/i], ["income", /^(indirect incomes|direct incomes)$/i]];
export function kindOf(l) {
  const ch = [].concat(Array.isArray(l && l.chain) ? l.chain : [], l && l.group ? [l.group] : []).map(S);
  for (const [k, re] of KIND) if (ch.some((g) => re.test(g.trim()))) return k;
  return "other";
}

// one index a list, kept by its content (names, groups, old names): the same list read again is not indexed again
const IDX = new Map();
// (final review 6, speed) each name, group and old name hashed where it is, not first joined into a new string
function mixIn(h, s) { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
function hashOf(a) { let h = 2166136261 >>> 0; for (const l of a) { h = mixIn(h, S(l && l.name != null ? l.name : l)); h = Math.imul(h ^ 1, 16777619) >>> 0; h = mixIn(h, S(l && l.group)); h = Math.imul(h ^ 1, 16777619) >>> 0;
  if (l && Array.isArray(l.was)) l.was.forEach((w, k) => { if (k) h = Math.imul(h ^ 2, 16777619) >>> 0; h = mixIn(h, S(w)); }); h = Math.imul(h ^ 3, 16777619) >>> 0; } return a.length + ":" + h; }
// (next-zero-exceptions, speed) the same list object read again within a second: its hash is not worked out again
const SEEN = new WeakMap();
export function masterIndex(list) {
  const a = (Array.isArray(list) ? list : []).filter((l) => l && !l.deleted && !l.gone);
  const sv = Array.isArray(list) ? SEEN.get(list) : null, now = Date.now();
  const hk = sv && sv.n === list.length && now - sv.at < 1000 ? sv.hk : hashOf(a), hit = IDX.get(hk);
  if (Array.isArray(list) && !(sv && sv.hk === hk && now - sv.at < 1000)) SEEN.set(list, { n: list.length, hk, at: now });
  if (hit) return hit;
  const exact = new Map(), lower = new Map(), key = new Map(), was = new Map();
  const all = a.map((l0) => (typeof l0 === "object" ? l0 : { name: S(l0) }));
  for (const l of all) {
    const n = S(l.name); if (!n) continue;
    exact.set(n, l);
    const lo = low(n); lower.set(lo, lower.has(lo) && lower.get(lo) !== l ? null : l);
    const k = nameKey(n); if (k) (key.get(k) || key.set(k, []).get(k)).push(l);
  }
  for (const l of all) for (const o of (Array.isArray(l.was) ? l.was : [])) { const lo = low(o); if (lo && !lower.has(lo)) was.set(lo, was.has(lo) && was.get(lo) !== l ? null : l); }
  // (final review 6, speed) a suspense ledger has "suspense" in its group or the groups above it: only those asked kindOf
  const mayS = (l) => /suspense/i.test(S(l.group)) || (Array.isArray(l.chain) && l.chain.some((c) => /suspense/i.test(S(c))));
  const out = { exact, lower, key, was, susp: all.filter((l) => mayS(l) && kindOf(l) === "suspense"), size: exact.size };
  if (IDX.size > 8) IDX.delete(IDX.keys().next().value);
  IDX.set(hk, out);
  return out;
}

// a line's place in its entry: {party, bank (the bank side), base: "sale" | "purchase" | "receipt" | "payment" | "contra" | "journal" | "payroll" | ""}
const SUSP = /^\s*suspen[cs]e?\s*(?:a\/?c|account)?\s*$/i;
function fits(l, role) {
  if (!S(l.group).trim() && !(Array.isArray(l.chain) && l.chain.length)) return false;      // its kind not known: asked, never assumed
  const k = kindOf(l);
  if (role.bank || role.base === "contra") return k === "bank";
  if (k === "bank") return false;
  if (role.party && role.base === "sale") return k === "debtor";
  if (role.party && role.base === "purchase") return k === "creditor";
  if (role.party) return !["expense", "income", "sales", "purchase"].includes(k);
  return true;
}
// -> {name, how: "exact" | "case" | "renamed" | "alike" | "own" | "suspense"} | {ambiguous: [names]} | {hold: words} | null
export function resolveName(ix, name, role = {}, own) {
  const n = S(name), lo = low(n);
  if (own && own.lower.has(lo)) return { name: own.lower.get(lo), how: "own" };
  if (ix.exact.has(n)) return { name: n, how: "exact" };
  const t = ix.lower.get(lo);
  if (t) return { name: t.name, how: t.name === n ? "exact" : "case" };
  if (t === null) return { ambiguous: [n] };
  const w = ix.was.get(lo);
  if (w) return { name: w.name, how: "renamed" };
  const k = nameKey(n);
  if (own && k && own.key.has(k)) return { name: own.key.get(k), how: "own" };
  if (SUSP.test(n)) {
    if (ix.susp.length === 1) return { name: ix.susp[0].name, how: "suspense" };
    return { hold: ix.susp.length ? "Tally has " + ix.susp.length + " ledgers under Suspense A/c (" + ix.susp.map((l) => l.name).join(", ") + "), so FinCom did not choose for “" + n + "”. Choose one in FinCom, then send again."
      : "“" + n + "” is a suspense ledger, and Tally has no ledger under Suspense A/c. Create one in Tally (or choose the ledger in FinCom), then send again." };
  }
  const all = k ? ix.key.get(k) || [] : [], c = all.filter((l) => fits(l, role));
  if (c.length === 1) return { name: c[0].name, how: "alike" };
  if (c.length > 1) return { ambiguous: c.map((l) => l.name) };
  // (the re-review) a look-alike of another kind (or of no group known): never a new ledger beside it without a question
  if (all.length) return { lookalike: all.map((l) => ({ name: l.name, group: S(l.group) })) };
  return null;
}

// the base kind of a voucher type: FinCom's own word for it (ctx.baseOf: the client's sales, purchase, note and bank
// types), else Tally's standard names, else what the entry itself shows (a bank allocation: receipt or payment by the
// bank's side; a sales or purchase ledger). FinCom's cloud keeps no copy of the voucher types' parents (the bridge reads
// them for numbering only), so a type of no known kind is "" and nothing is created for it without a question
const STD = { sales: "sale", sale: "sale", "credit note": "sale", purchase: "purchase", "debit note": "purchase", receipt: "receipt", payment: "payment", contra: "contra", journal: "journal", payroll: "payroll" };
function baseOf(type, x, ix, ctx) {
  const b = typeof ctx.baseOf === "function" ? ctx.baseOf(type) : "";
  if (b) return b;
  const s = STD[low(type)];
  if (s) return s;
  if (x.includes("<EMPLOYEEENTRIES.LIST>")) return "payroll";
  const bankDr = /<(?:ALL)?LEDGERENTRIES\.LIST>(?:(?!<\/(?:ALL)?LEDGERENTRIES\.LIST>)[\s\S])*?<ISDEEMEDPOSITIVE>(Yes|No)<\/ISDEEMEDPOSITIVE>(?:(?!<\/(?:ALL)?LEDGERENTRIES\.LIST>)[\s\S])*?<BANKALLOCATIONS\.LIST>/.exec(x);
  if (bankDr) return bankDr[1] === "Yes" ? "receipt" : "payment";
  const kinds = Array.from(x.matchAll(/<LEDGERNAME>([^<]*)<\/LEDGERNAME>/g)).map((m) => { const l = ix.lower.get(low(unxml(m[1]))); return l ? kindOf(l) : ""; });
  if (kinds.includes("sales")) return "sale";
  if (kinds.includes("purchase")) return "purchase";
  return "";
}
// each ledger line of an entry: {name, bank}; and the party
// (next-zero-exceptions, speed) each block from its opening tag to the first closing tag of the same name, by indexOf
// (as /<((?:ALL)?LEDGERENTRIES\.LIST)>([\s\S]*?)<\/\1>/g finds them, in order): the blocks' bodies
const LN_A = "<ALLLEDGERENTRIES.LIST>", LN_L = "<LEDGERENTRIES.LIST>";
function lineBodies(x) {
  const o = [];
  if (x.indexOf("LEDGERENTRIES.LIST>") < 0) return o;
  for (let p = 0; ;) {
    const a = x.indexOf(LN_A, p), l = x.indexOf(LN_L, p);
    if (a < 0 && l < 0) return o;
    const t = a >= 0 && (l < 0 || a < l) ? LN_A : LN_L, i = t === LN_A ? a : l, end = "</" + t.slice(1), j = x.indexOf(end, i + t.length);
    if (j < 0) return o;
    o.push(x.slice(i + t.length, j));
    p = j + end.length;
  }
}
function linesOf(x) {
  const out = [], party = (x.match(/<PARTYLEDGERNAME>([^<]*)<\/PARTYLEDGERNAME>/) || [])[1];
  for (const b of lineBodies(x)) {
    const n = (b.match(/<LEDGERNAME>([^<]*)<\/LEDGERNAME>/) || [])[1];
    if (n != null) out.push({ name: unxml(n).trim(), bank: b.includes("<BANKALLOCATIONS.LIST>") });
  }
  return { lines: out, party: party == null ? "" : unxml(party).trim() };
}

// the group a missing ledger goes under: {group, sure, why}. sure: created with no question. What its name says first
// (an expense, an income, a bank, a tax...), only then its place in the entry (a sale's or purchase's party)
const RISKY = /\b(bank|cash|loan|capital|drawings?|suspense|receivables?|advances?|prepaid|deposits?|claims?|refund|sales?|purchases?|gst|cgst|sgst|igst|utgst|cess|tds|tcs|duty|duties|tax|taxes|od|cc|payable)\b/i;
const INCOME = /\b(income|received|receipts?|earned|discount received|commission received|interest received|rent received|dividend|gain|profit on)\b/i;
const EXPENSE = /\b(expenses?|exp|charges?|salary|salaries|wages|bonus|rent|electricity|telephone|mobile|internet|courier|freight|cartage|postage|repairs?|maintenance|conveyance|travel(l?ing)?|printing|stationery|insurance|depreciation|fees|commission|staff welfare|office|advertisement|advertising|legal|audit)\b/i;
// a name that reads like a business (a party), not an account head: never made silently under an expense group
const BUSINESS = /\b(pvt|private|ltd|limited|llp|associates|co|company|corporation|corp|enterprises?|press|services|traders?|trading|industries|agency|agencies|solutions|consultants?|india|international|works|stores?|mart|studio|labs?|group|bros|brothers|sons|inc)\b|&\s*co\b/i;
// a name about borrowing or interest: always asked (a loan, its interest or EMI is never guessed)
const LOANISH = /\b(interest|emi|finance|financiers?|loan|loans)\b/i;
export const nameSays = (n) => (LOANISH.test(S(n)) ? "" : INCOME.test(S(n)) ? "income" : EXPENSE.test(S(n)) && !RISKY.test(S(n)) && !BUSINESS.test(S(n)) ? "expense" : "");
export function groupFor(name, role, guess) {
  const n = S(name), g = typeof guess === "function" ? guess(n) : "", says = nameSays(n);
  if (LOANISH.test(n)) return { group: g || (role.base === "receipt" && /\binterest\b/i.test(n) ? "Indirect Incomes" : "Loans (Liability)"), sure: false, why: "its name reads like a loan, finance, EMI or interest ledger" };
  if (role.party && (role.base === "sale" || role.base === "purchase")) return RISKY.test(n) ? { group: role.base === "sale" ? "Sundry Debtors" : "Sundry Creditors", sure: false, why: "its name reads like a bank, cash, loan, tax or similar ledger" }
    : { group: role.base === "sale" ? "Sundry Debtors" : "Sundry Creditors", sure: true };
  if (says === "income") return { group: "Indirect Incomes", sure: false, why: "its name reads like an income" };
  if (BUSINESS.test(n) && !(role.party && role.base !== "journal" && role.base)) return { group: g || "Indirect Expenses", sure: false, why: "its name reads like a business, not an expense head" };
  // a business named party of a bank receipt or payment is a customer or supplier, even when its name has an expense word
  if (BUSINESS.test(n) && !RISKY.test(n) && role.party && (role.base === "receipt" || role.base === "payment")) return { group: role.base === "receipt" ? "Sundry Debtors" : "Sundry Creditors", sure: true };
  if (g === "Indirect Expenses" || (says === "expense" && !g)) return { group: "Indirect Expenses", sure: true, expense: true };
  if (RISKY.test(n) || g) return { group: g || (role.party && (role.base === "sale" || role.base === "receipt") ? "Sundry Debtors" : role.party && (role.base === "purchase" || role.base === "payment") ? "Sundry Creditors" : "Suspense A/c"), sure: false,
    why: "its name reads like a bank, cash, loan, tax or similar ledger" };
  if (role.party && (role.base === "sale" || role.base === "receipt")) return { group: "Sundry Debtors", sure: true };
  if (role.party && (role.base === "purchase" || role.base === "payment")) return { group: "Sundry Creditors", sure: true };
  return { group: "Indirect Expenses", sure: false, why: role.base ? "FinCom cannot tell its group from the entry" : "the voucher type's kind is not known to FinCom" };
}
// a registered party's state: the first two digits of its GSTIN
export const GST_STATE = { "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "25": "Daman & Diu", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "28": "Andhra Pradesh", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory" };
// (99, the Centre's jurisdiction, has no state: the state is left blank on purpose)
export const stateOfGstin = (g) => (/^\d{2}[A-Z0-9]{13}$/i.test(S(g).trim()) ? GST_STATE[S(g).trim().slice(0, 2)] || "" : "");
const tagOf = (x, t) => unxml((S(x).match(new RegExp("<" + t + ">([^<]*)</" + t + ">")) || [])[1] || "").trim();
const typeOf = (x) => unxml((S(x).match(/^\s*<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"/) || S(x).match(/<VOUCHERTYPENAME>([^<]*)</) || [])[1] || "");
const nameOfMaster = (x) => unxml((S(x).match(/^\s*<(?:LEDGER|COSTCENTRE)\b[^>]*\bNAME="([^"]*)"/) || [])[1] || "");
const RE_LED = /<(LEDGERNAME|PARTYLEDGERNAME)>([^<]*)<\/\1>/g, RE_EMP = /<EMPLOYEENAME>([^<]*)<\/EMPLOYEENAME>/g;
export const indirectWord = (n) => "FinCom made ledger " + n + " under Indirect Expenses; move it if needed.";

// one pass: each entry's names resolved by their place in it; what is missing, held
function look(vouchers, ix, own, ctx, bankLedger) {
  const plan = new Map(), missing = new Map(), held = new Map();
  for (const v of vouchers) {
    const x = S(v.xml), { lines, party } = linesOf(x), base = baseOf(typeOf(x), x, ix, ctx), pay = base === "payroll", per = new Map();
    // (the re-review) a bank voucher's counter ledger is its party tag: "Electricity Charges" in a Payment is an expense,
    // not a creditor. The party of a sale or purchase invoice stays the party whatever its name
    const roleOf = (n) => ({ base, party: !!party && low(n) === low(party) && (base === "sale" || base === "purchase" || !nameSays(n)), bank: lines.some((l) => l.bank && low(l.name) === low(n)) || (!!bankLedger && low(n) === low(bankLedger)) });
    const names = new Set(lines.map((l) => l.name).concat(party ? [party] : []).filter(Boolean));
    for (const n of names) {
      const role = roleOf(n), r = resolveName(ix, n, role, own);
      if (r && r.hold) { (held.get(v.id) || held.set(v.id, []).get(v.id)).push(r.hold); continue; }
      if (r && r.lookalike) { const m = missing.get(n) || { name: n, role, ids: [], gstin: "", state: "" }; m.alike = r.lookalike; m.ids.push(v.id); missing.set(n, m); continue; }
      if (r && r.ambiguous) { (held.get(v.id) || held.set(v.id, []).get(v.id)).push("Tally has more than one ledger matching “" + n + "” (" + r.ambiguous.join(", ") + "). Choose the right one in FinCom, then send again."); continue; }
      if (r) { per.set(n, r); continue; }
      if (pay) continue;      // a pay head: the payroll page's check
      const m = missing.get(n) || { name: n, role, ids: [], gstin: "", state: "" };
      if (role.party) {
        const info = typeof ctx.partyOf === "function" ? ctx.partyOf(v.id) || {} : {};
        m.role = role; m.gstin = m.gstin || tagOf(x, "PARTYGSTIN") || S(info.gstin).trim().toUpperCase();
        m.state = stateOfGstin(m.gstin) || m.state || S(info.state) || tagOf(x, "STATENAME") || tagOf(x, "PLACEOFSUPPLY");
      }
      m.ids.push(v.id); missing.set(n, m);
    }
    plan.set(v.id, per);
  }
  return { plan, missing, held };
}

export async function preSend(payload, ctx = {}) {
  const t0 = typeof performance === "object" ? performance.now() : Date.now();
  const vouchers = [].concat(payload.vouchers || []), masters = [].concat(payload.masters || []);
  const done = (p, extra) => Object.assign({ payload: p, results: [], mapped: [], created: [], ask: [], ms: Math.round(((typeof performance === "object" ? performance.now() : Date.now()) - t0) * 100) / 100 }, extra || {});
  if (!vouchers.length || !Array.isArray(ctx.ledgers) || !ctx.ledgers.length) return done(payload);      // the copy empty or unknown: Tally decides, as before
  let ix = masterIndex(ctx.ledgers);
  const emp = Array.isArray(ctx.employees) && ctx.employees.length ? masterIndex(ctx.employees) : null;
  // the masters this posting itself creates: their names win
  const own = { lower: new Map(), key: new Map() };
  masters.forEach((m) => { const n = nameOfMaster(m.xml); if (n) { own.lower.set(low(n), n); const k = nameKey(n); if (k && !own.key.has(k)) own.key.set(k, n); } });
  let seen = look(vouchers, ix, own, ctx, payload.ledger);
  // something missing: FinCom's copy read again once (only when it changed), then looked at again
  if (seen.missing.size && typeof ctx.refresh === "function") {
    let fresh = null; try { fresh = await ctx.refresh(); } catch (e) { fresh = null; }
    if (Array.isArray(fresh) && fresh.length) { const ix2 = masterIndex(fresh); if (ix2 !== ix) { ix = ix2; seen = look(vouchers, ix, own, ctx, payload.ledger); } }
  }
  const results = [], mapped = [], created = [], ask = [], mappedSet = new Set(), held = new Set();
  seen.held.forEach((ws, id) => { held.add(id); results.push({ id, ok: false, held: true, sub: /Suspense A\/c|suspense ledger/.test(ws.join(" ")) ? "suspense_unclear" : "ambiguous_ledger", message: "Not sent: " + Array.from(new Set(ws)).join(" ") }); });
  // the masters to create first in the same posting (sure), or to ask about once at the press
  const mk = typeof ctx.masterXml === "function" ? ctx.masterXml : null, add = [];
  const xmlOf = (m, group) => { let xml = mk({ name: m.name, group, gstin: m.gstin }); if (m.state && !/<LEDSTATENAME>/.test(xml)) xml = xml.replace(/<\/LEDGER>\s*$/, "<LEDSTATENAME>" + toxml(m.state) + "</LEDSTATENAME>\n</LEDGER>\n"); return xml; };
  seen.missing.forEach((m) => {
    if (!mk) return;
    const g = groupFor(m.name, m.role, ctx.groupGuess);
    if (m.alike) { ask.push({ name: m.name, group: g.group, why: "Tally has a ledger with a name like it: " + m.alike.map((l) => l.name + (l.group ? " (" + l.group + ")" : "")).join(", "), alike: m.alike.map((l) => l.name), useFirst: m.alike.find((l) => !l.group) ? m.alike.find((l) => !l.group).name : "", ids: m.ids.slice(), gstin: m.gstin, state: m.state, xml: (group) => xmlOf(m, group) }); return; }
    if (g.sure) { add.push({ id: "led:" + m.name, xml: xmlOf(m, g.group), auto: true }); created.push(Object.assign({ name: m.name, group: g.group }, g.expense ? { note: indirectWord(m.name) } : {})); }
    else ask.push({ name: m.name, group: g.group, why: g.why, ids: m.ids.slice(), gstin: m.gstin, state: m.state, xml: (group) => xmlOf(m, group) });
  });
  // each entry with Tally's exact names (one waiting for an answer about a ledger is held by the caller until then)
  const out = [];
  for (const v of vouchers) {
    if (held.has(v.id)) continue;
    const per = seen.plan.get(v.id) || new Map(), x = S(v.xml);
    // (speed) an entry whose names are all Tally's exact ones, with no employee to look at: not rewritten
    let change = !!emp && x.indexOf("<EMPLOYEENAME>") >= 0;
    if (!change) for (const [n, r] of per) if (r && r.how !== "exact" && r.name !== n) { change = true; break; }
    const y = !change ? x : x.replace(RE_LED, (all, tag, raw) => {
      const n = unxml(raw).trim(), r = per.get(n);
      if (!r || r.how === "exact" || r.name === n) return all;
      const k = n + "\u0000" + r.name; if (!mappedSet.has(k)) { mappedSet.add(k); mapped.push({ from: n, to: r.name, how: r.how }); }
      return "<" + tag + ">" + toxml(r.name) + "</" + tag + ">";
    }).replace(RE_EMP, (all, raw) => { const n = unxml(raw).trim(), r0 = emp && n && resolveName(emp, n);
      // (an employee has no ledger group: one look-alike only is Tally's spelling of the same name)
      const r = r0 && r0.lookalike ? (r0.lookalike.length === 1 ? { name: r0.lookalike[0].name, how: "alike" } : null) : r0;
      return r && r.name && r.how !== "exact" ? "<EMPLOYEENAME>" + toxml(r.name) + "</EMPLOYEENAME>" : all; });
    const notes = created.filter((c) => c.note && x.includes(">" + toxml(c.name) + "<")).map((c) => c.note);
    out.push(y === x && !notes.length ? v : Object.assign({}, v, { xml: y }, notes.length ? { note: notes.join(" ") } : {}));
  }
  return done(Object.assign({}, payload, { masters: masters.concat(add), vouchers: out }), { results, mapped, created, ask });
}
// the words for a posting's note: "Created in Tally first: X (Sundry Creditors)."
export function createdWords(created) {
  if (!created || !created.length) return "";
  return "Created in Tally first: " + created.map((c) => c.name + " (" + c.group + ")").join("; ") + ".";
}
