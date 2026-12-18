// The check before anything goes to Tally (next-no-exceptions, 18-Dec-2026; the owner: "There should not be any exception
// entries. We take ledgers automatically from Tally and can create ledgers too, so there should never be a 'ledger does
// not exist' problem.. speed must not suffer while posting").
//
// Every posting passes through Bridge.post (src/js/24-tally-bridge.js), for every area: Bank, Sales, Purchase, Journal,
// Payroll and Credit card. Right there, before the posting is sent, each ledger (LEDGERNAME, PARTYLEDGERNAME) and each
// payroll employee (EMPLOYEENAME, Tally's cost centre for payroll) an entry names is looked up in FinCom's copy of the
// client's Tally masters, in memory (one index a list, Map lookups: O(n) in the posting's XML):
//   - the same name: sent as it is;
//   - the same name but for case, spaces, punctuation, "&"/"and", "M/s", "Pvt Ltd"/"Private Limited", a renamed or merged
//     ledger's old name: the entry is sent with Tally's exact name (never a second, near-same ledger);
//   - two of Tally's ledgers that both match: nothing guessed, the entry is held back with both names (said, not sent);
//   - not in Tally at all: the ledger is created first, in the same posting (masters ahead of the vouchers: the LEDGER
//     master FinCom already sends, ledgerMasterXml), under a group chosen by its name and its place in the entry:
//     Suspense A/c for a suspense ledger, the group its name tells (tallyLacks groupGuess), Sundry Debtors / Creditors
//     for the party of a sale / purchase (receipt / payment), and only as a last resort Indirect Expenses, said so;
//   - a payroll employee written differently from Tally's (case, spaces, punctuation): sent with Tally's exact name. One
//     Tally's payroll lacks is the payroll page's own check (Create employees, before Approve).
// When something is missing, FinCom's copy is read again first (ctx.refresh: the cloud's ledger list, only when it
// changed) and looked at once more: a ledger made in Tally since the last read is used, not created again. Nothing is
// asked of Tally when every master is there: no extra request, no wait.
//
// preSend(payload, ctx) -> {payload, results, mapped: [{from, to}], created: [{name, group, lastResort}], ms}
//   results: [{id, ok: false, message, held: true}] for the entries held back (answered here, never sent)
//   ctx: {ledgers: [{name, group?, was?}], employees?: [names] | null, refresh?: async () => [{name...}] | null,
//         masterXml?: ({name, group}) => xml, groupGuess?: name => group}

const S = (v) => (v == null ? "" : String(v));
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
export const unxml = (s) => S(s).replace(/&(?:amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, d, h) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[m.toLowerCase()]));
// as xesc (src/js/01) writes a name into Tally's XML: the five, and anything past ASCII as a character reference
export const toxml = (s) => S(s).replace(/[&<>"']|[^\x00-\x7e]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" }[c] || "&#" + c.codePointAt(0) + ";"));

// the safe key of a name: two names with the same key are the same ledger written differently. Case, spaces,
// punctuation, "&"/"and", a leading "M/s" or "Messrs", "Pvt"/"Private", "Ltd"/"Limited", "Co."/"Company" (at the end),
// "(P)"/"Private". Nothing else: "Sales 5%" and "Sales 12%" stay two names
export function nameKey(s) {
  let t = S(s).normalize("NFC").toLowerCase().trim();
  t = t.replace(/^(?:m\s*\/\s*s\.?|messrs\.?)\s+/, "").replace(/&/g, " and ");
  t = t.replace(/\(\s*p\s*\)/g, " private ").replace(/\bpvt\b\.?/g, " private ").replace(/\bltd\b\.?/g, " limited ").replace(/\bco\b\.?\s*$/g, " company ");
  t = t.replace(/\bprivate\s+limited\b/g, "privatelimited");
  return t.replace(/[^\p{L}\p{N}%]+/gu, "");
}

const IDX = new WeakMap();
// one index a list (kept while the list is the same array): exact, any case, key (null when two of Tally's names share it), old names
export function masterIndex(list) {
  const a = Array.isArray(list) ? list : [];
  const hit = IDX.get(a);
  if (hit && hit.n === a.length) return hit;
  const exact = new Set(), lower = new Map(), key = new Map(), was = new Map();
  for (const l of a) {
    const n = S(l && (l.name != null ? l.name : l)); if (!n) continue;
    exact.add(n);
    const lo = n.normalize("NFC").toLowerCase(); lower.set(lo, lower.has(lo) && lower.get(lo) !== n ? null : n);
    const k = nameKey(n); if (k) key.set(k, key.has(k) && key.get(k) !== n ? null : n);
  }
  for (const l of a) for (const o of (l && Array.isArray(l.was) ? l.was : [])) { const lo = S(o).normalize("NFC").toLowerCase(); if (lo && !lower.has(lo)) was.set(lo, was.has(lo) && was.get(lo) !== l.name ? null : l.name); }
  const out = { n: a.length, exact, lower, key, was, size: exact.size };
  IDX.set(a, out);
  return out;
}
// -> {name, how: "exact" | "case" | "renamed" | "alike"} | {ambiguous: true} | null (not in the list)
export function resolveName(ix, name) {
  const n = S(name);
  if (ix.exact.has(n)) return { name: n, how: "exact" };
  const lo = n.normalize("NFC").toLowerCase().trim(), t = ix.lower.get(lo);
  if (t) return { name: t, how: "case" };
  if (t === null) return { ambiguous: true };
  const w = ix.was.get(lo);
  if (w) return { name: w, how: "renamed" };
  const k = nameKey(n);
  if (k && ix.key.has(k)) { const m = ix.key.get(k); return m ? { name: m, how: "alike" } : { ambiguous: true }; }
  return null;
}
// a suspense ledger written short ("SUSPENS", "Suspence"): Tally's one suspense ledger, never a second one
const SUSP = /^\s*suspen[cs]e?\s*(?:a\/?c|account)?\s*$/i, SUSP_T = /^\s*suspense(?:\s*(?:a\/?c|account))?\s*$/i;
function suspenseOf(ix) { if (ix.susp !== undefined) return ix.susp; let one = null, n = 0; for (const x of ix.exact) if (SUSP_T.test(x)) { one = x; n++; } return (ix.susp = n === 1 ? one : null); }
export function resolveMaster(ix, name) { const r = resolveName(ix, name); if (r || !SUSP.test(S(name))) return r; const s = suspenseOf(ix); return s ? { name: s, how: "alike" } : null; }
const alikeOf = (ix, name) => { const k = nameKey(name), out = []; if (!k) return out; for (const n of ix.exact) { if (nameKey(n) === k) out.push(n); if (out.length > 2) break; } return out; };

const SALE = /^(sales?|credit\s*note|receipt)\b/i, BUY = /^(purchase|debit\s*note|payment)\b/i;
// the group a new ledger goes under: {group, lastResort}
export function groupFor(name, role, guess) {
  const n = S(name);
  if (SUSP.test(n)) return { group: "Suspense A/c", lastResort: false };
  const g = typeof guess === "function" ? guess(n) : "";
  if (g) return { group: g, lastResort: false };
  if (role.party && SALE.test(role.type)) return { group: "Sundry Debtors", lastResort: false };
  if (role.party && BUY.test(role.type)) return { group: "Sundry Creditors", lastResort: false };
  return { group: "Indirect Expenses", lastResort: true };
}

const RE_LED = /<(LEDGERNAME|PARTYLEDGERNAME)>([^<]*)<\/\1>/g, RE_EMP = /<EMPLOYEENAME>([^<]*)<\/EMPLOYEENAME>/g;
const typeOf = (x) => (S(x).match(/^\s*<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"/) || S(x).match(/<VOUCHERTYPENAME>([^<]*)</) || [])[1] || "";
const nameOfMaster = (x) => unxml((S(x).match(/^\s*<(?:LEDGER|COSTCENTRE)\b[^>]*\bNAME="([^"]*)"/) || [])[1] || "");

// one pass over the vouchers: what each names, and what is missing
function look(vouchers, ix, emp) {
  const missing = new Map(), empMiss = new Map(), amb = new Map();
  for (const v of vouchers) {
    const x = S(v.xml), type = unxml(typeOf(x)), pay = x.includes("<EMPLOYEEENTRIES.LIST>");
    let m; RE_LED.lastIndex = 0;
    while ((m = RE_LED.exec(x))) {
      const n = unxml(m[2]).trim(); if (!n) continue;
      const r = resolveMaster(ix, n);
      if (r && r.ambiguous) { const a = amb.get(v.id) || amb.set(v.id, []).get(v.id); if (!a.includes(n)) a.push(n); continue; }
      // (a payroll voucher's ledgers are its pay heads: never created as plain ledgers here; the payroll page checks them)
      if (!r && pay) continue;
      if (!r && !missing.has(n)) missing.set(n, { party: m[1] === "PARTYLEDGERNAME", type, id: v.id });
      else if (!r && m[1] === "PARTYLEDGERNAME") missing.get(n).party = true;
    }
    if (emp) { RE_EMP.lastIndex = 0; while ((m = RE_EMP.exec(x))) { const n = unxml(m[1]).trim(), r = n && resolveName(emp, n); if (n && (!r || r.ambiguous)) (empMiss.get(v.id) || empMiss.set(v.id, []).get(v.id)).push(n); } }
  }
  return { missing, empMiss, amb };
}

export async function preSend(payload, ctx = {}) {
  const t0 = typeof performance === "object" ? performance.now() : Date.now();
  const vouchers = [].concat(payload.vouchers || []), masters = [].concat(payload.masters || []);
  const done = (p, extra) => Object.assign({ payload: p, results: [], mapped: [], created: [], ms: Math.round(((typeof performance === "object" ? performance.now() : Date.now()) - t0) * 100) / 100 }, extra || {});
  if (!vouchers.length || !Array.isArray(ctx.ledgers) || !ctx.ledgers.length) return done(payload);      // the copy empty or unknown: Tally decides, as before
  let ix = masterIndex(ctx.ledgers);
  const emp = Array.isArray(ctx.employees) && ctx.employees.length ? masterIndex(ctx.employees) : null;
  // masters the posting itself creates count as there
  const own = new Set(masters.map((m) => nameOfMaster(m.xml).normalize("NFC").toLowerCase()).filter(Boolean));
  let seen = look(vouchers, ix, emp);
  for (const n of Array.from(seen.missing.keys())) if (own.has(n.normalize("NFC").toLowerCase())) seen.missing.delete(n);
  // something missing: FinCom's copy read again once (only when it changed), then looked at again
  if (seen.missing.size && typeof ctx.refresh === "function") {
    let fresh = null; try { fresh = await ctx.refresh(); } catch (e) { fresh = null; }
    if (Array.isArray(fresh) && fresh.length && fresh !== ctx.ledgers) { ix = masterIndex(fresh); seen = look(vouchers, ix, emp); for (const n of Array.from(seen.missing.keys())) if (own.has(n.normalize("NFC").toLowerCase())) seen.missing.delete(n); }
  }
  const results = [], mapped = [], created = [], mappedSet = new Set();
  // held back: two ledgers of Tally alike (never guessed), or an employee Tally's payroll lacks
  const held = new Set();
  seen.amb.forEach((ns, id) => { held.add(id); results.push({ id, ok: false, held: true, sub: "ambiguous_ledger", message: "Not sent: Tally has more than one ledger matching " + ns.map((n) => "“" + n + "” (" + alikeOf(ix, n).join(", ") + ")").join(", ") + ". Choose the right one in FinCom, then send again." }); });
  // (an employee FinCom's copy lacks is not held here: the payroll page checks its employees with Tally itself before
  // Approve, and offers Create employees; this copy of the employees may be older than Tally's)
  // the masters to create, first in the same posting
  const mk = typeof ctx.masterXml === "function" ? ctx.masterXml : null, add = [];
  seen.missing.forEach((role, n) => {
    if (!mk) return;
    const g = groupFor(n, role, ctx.groupGuess);
    add.push({ id: "led:" + n, xml: mk({ name: n, group: g.group }), auto: true });
    created.push({ name: n, group: g.group, lastResort: g.lastResort });
  });
  // each entry with Tally's exact names
  const out = [];
  for (const v of vouchers) {
    if (held.has(v.id)) continue;
    const x = S(v.xml);
    const y = x.replace(RE_LED, (all, tag, raw) => {
      const n = unxml(raw).trim(), r = n && resolveMaster(ix, n);
      if (!r || r.ambiguous || r.how === "exact" || r.name === raw) return all;
      const k = n + "\u0000" + r.name; if (!mappedSet.has(k)) { mappedSet.add(k); mapped.push({ from: n, to: r.name, how: r.how }); }
      return "<" + tag + ">" + toxml(r.name) + "</" + tag + ">";
    }).replace(RE_EMP, (all, raw) => { const n = unxml(raw).trim(), r = emp && n && resolveName(emp, n); return r && !r.ambiguous && r.how !== "exact" ? "<EMPLOYEENAME>" + toxml(r.name) + "</EMPLOYEENAME>" : all; });
    out.push(y === x ? v : Object.assign({}, v, { xml: y }));
  }
  return done(Object.assign({}, payload, { masters: masters.concat(add), vouchers: out }), { results, mapped, created });
}
// the words for a posting's note: "Ledgers created in Tally first: X (Sundry Creditors); Y under Indirect Expenses (check its group)"
export function createdWords(created) {
  if (!created || !created.length) return "";
  return "Created in Tally first: " + created.map((c) => c.name + " (" + c.group + (c.lastResort ? ": check its group in Tally" : "") + ")").join("; ") + ".";
}
